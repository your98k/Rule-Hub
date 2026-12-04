#!/usr/bin/env python3
"""
sync-tower-catalog.py - 从 pengchujin/tower (MIT) 同步 ACL4SSR 方案、
871 项在线规则库索引及策略组图标清单到 scripts/builder-data/。

用法：python scripts/sync-tower-catalog.py
"""
from __future__ import annotations

import base64
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "scripts" / "builder-data"
TOWER_REPO = "pengchujin/tower"
TOWER_REF = "main"
ACL_REVISION = "06ff293e02565adceef9aa92321efa2603f68f32"

RAW_BASE = f"https://raw.githubusercontent.com/{TOWER_REPO}/{TOWER_REF}"
CDN_BASE = f"https://cdn.jsdelivr.net/gh/{TOWER_REPO}@{TOWER_REF}"

UNSUPPORTED_IOS_TYPES = {"PROCESS-NAME", "PROCESS-PATH", "PROCESS-PATH-REGEX", "URL-REGEX"}

# ---------------------------------------------------------------------------
# 网络抓取（支持 jsDelivr CDN 回退）
# ---------------------------------------------------------------------------

def fetch_text(rel_path: str, timeout: int = 25) -> str:
    encoded = urllib.parse.quote(rel_path.lstrip("/"), safe="/")
    urls = [f"{RAW_BASE}/{encoded}", f"{CDN_BASE}/{encoded}"]
    last_err = None
    for url in urls:
        req = urllib.request.Request(url, headers={"User-Agent": "Rule-Hub-Builder-Sync/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8-sig")
        except Exception as exc:  # noqa: BLE001
            last_err = exc
    raise RuntimeError(f"无法获取 {rel_path}: {last_err}")


def fetch_json(rel_path: str) -> dict:
    return json.loads(fetch_text(rel_path))


# ---------------------------------------------------------------------------
# INI 解析（对齐 Tower RuleSchemeParser.swift）
# ---------------------------------------------------------------------------

def parse_ini_scheme(scheme_id: str, name: str, summary: str, source_url: str, raw_ini: str, ruleset_meta: dict) -> dict:
    groups = []
    rulesets = []
    for raw_line in raw_ini.splitlines():
        line = raw_line.strip()
        if not line or line.startswith(";") or line.startswith("#") or line.startswith("["):
            continue
        if line.startswith("ruleset="):
            rest = line[len("ruleset="):]
            parts = rest.split(",", 1)
            if len(parts) != 2:
                continue
            group_name = parts[0].strip()
            target = parts[1].strip()
            if target.startswith("[]"):
                inline_rule = target[2:].strip()
                rulesets.append({
                    "groupName": group_name,
                    "kind": "inline",
                    "rule": inline_rule,
                })
            else:
                rulesets.append({
                    "groupName": group_name,
                    "kind": "remote",
                    "url": target,
                })
        elif line.startswith("custom_proxy_group="):
            rest = line[len("custom_proxy_group="):]
            fields = rest.split("`")
            if len(fields) < 3:
                continue
            g_name = fields[0].strip()
            g_type = fields[1].strip()
            members = []
            test_url = "http://www.gstatic.com/generate_204"
            interval = 300
            tolerance = 50

            if g_type == "select":
                member_fields = fields[2:]
            else:
                # url-test / fallback / load-balance: <members...> ` <testURL> ` <interval,timeout,tolerance>
                member_fields = []
                tail = []
                for idx, val in enumerate(fields[2:]):
                    if re.match(r"^https?://", val.strip()):
                        member_fields = fields[2:2 + idx]
                        tail = fields[2 + idx:]
                        break
                if not member_fields and not tail:
                    member_fields = fields[2:]
                if len(tail) >= 1 and tail[0].strip():
                    test_url = tail[0].strip()
                if len(tail) >= 2 and tail[1].strip():
                    nums = [n.strip() for n in tail[1].split(",")]
                    if nums[0].isdigit():
                        interval = int(nums[0])
                    if len(nums) >= 3 and nums[2].isdigit():
                        tolerance = int(nums[2])

            for mf in member_fields:
                mf = mf.strip()
                if not mf:
                    continue
                if mf.startswith("[]"):
                    members.append({"type": "ref", "value": mf[2:].strip()})
                else:
                    members.append({"type": "pattern", "value": mf})

            groups.append({
                "name": g_name,
                "kind": g_type,
                "members": members,
                "testUrl": test_url,
                "interval": interval,
                "tolerance": tolerance,
            })

    total_rules = 0
    for rs in rulesets:
        if rs["kind"] == "inline":
            if rs["rule"].upper() != "FINAL":
                total_rules += 1
        else:
            meta = ruleset_meta.get(rs["url"]) or ruleset_meta.get(_clash_tail_key(rs["url"]))
            total_rules += meta["ruleCount"] if meta else 1

    return {
        "id": scheme_id,
        "name": name,
        "summary": summary,
        "sourceUrl": source_url,
        "isBundled": True,
        "rawIni": raw_ini,
        "groups": groups,
        "rulesets": rulesets,
        "stats": {
            "groupCount": len(groups),
            "rulesetCount": len(rulesets),
            "ruleCount": total_rules,
        },
    }


def _clash_tail_key(url: str) -> str:
    idx = url.find("/Clash/")
    return url[idx:] if idx != -1 else url


# ---------------------------------------------------------------------------
# RuleCatalog 构建（严格对齐 Tower/Models/RuleCatalog.swift）
# ---------------------------------------------------------------------------

def tokenize(name: str) -> list[str]:
    words = []
    current = []
    chars = list(name)
    for i, ch in enumerate(chars):
        if ch.isascii() and ch.isalnum():
            if current:
                prev = current[-1]
                nxt = chars[i + 1] if i + 1 < len(chars) else None
                lower_to_upper = prev.islower() and ch.isupper()
                acronym_end = prev.isupper() and ch.isupper() and (nxt is not None and nxt.islower())
                letter_to_digit = prev.isalpha() and ch.isdigit()
                if lower_to_upper or acronym_end or letter_to_digit:
                    words.append("".join(current).lower())
                    current = []
            current.append(ch)
        else:
            if current:
                words.append("".join(current).lower())
                current = []
    if current:
        words.append("".join(current).lower())
    return words


def entry_matches(words_list: list[str], lowered: str, target_words: list[str], target_phrases: list[str]) -> bool:
    if any(p in lowered for p in target_phrases):
        return True
    spellings = set(words_list)
    for length in (2, 3):
        if len(words_list) >= length:
            for start in range(len(words_list) - length + 1):
                spellings.add("".join(words_list[start:start + length]))
    for kw in target_words:
        parts = kw.split(" ")
        if "".join(parts) in spellings:
            return True
        if len(parts) > 1 and len(parts) <= len(words_list):
            for start in range(len(words_list) - len(parts) + 1):
                if words_list[start:start + len(parts)] == parts:
                    return True
    return False


CATALOG_EMOJI_TABLE = [
    ("🤖", ["openai", "chatgpt"], []),
    ("🔷", ["gemini", "bard"], []),
    ("📹", ["youtube"], ["油管"]),
    ("🎞️", ["netflix"], ["奈飞"]),
    ("🧸", ["disney"], []),
    ("🎥", ["primevideo", "amazonprime", "amazon video"], []),
    ("🎦", ["hbo"], []),
    ("✈️", ["telegram"], []),
    ("🕊️", ["twitter"], []),
    ("♾️", ["facebook", "instagram", "meta"], []),
    ("🎵", ["tiktok"], []),
    ("🟢", ["spotify"], []),
    ("🍎", ["apple", "icloud", "testflight"], []),
    ("🪟", ["microsoft", "onedrive", "office365"], []),
    ("🔎", ["google", "firebase"], []),
    ("🎮", ["steam", "epic", "playstation", "xbox", "game", "games", "gaming"], []),
    ("🛑", ["advert", "advertising", "advertisement", "adblock", "reject"], ["广告"]),
    ("🏠", ["lan", "private", "local"], ["局域网"]),
]

CATEGORY_EMOJI_FALLBACK = {
    "ai": "✨",
    "streaming": "🎬",
    "social": "💬",
    "gaming": "🎮",
    "advertising": "🛑",
    "domestic": "🎯",
    "infrastructure": "🌐",
    "other": "🧩",
}


def resolve_catalog_emoji(name: str, aliases: list[str], category: str) -> str:
    for item in [name] + aliases:
        w = tokenize(item)
        low = item.lower()
        for emoji, t_words, t_phrases in CATALOG_EMOJI_TABLE:
            if entry_matches(w, low, t_words, t_phrases):
                pass
    # Match against each table entry across all name/alias variants (same order as Swift)
    variants = [(tokenize(s), s.lower()) for s in [name] + aliases]
    for emoji, t_words, t_phrases in CATALOG_EMOJI_TABLE:
        if any(entry_matches(w, low, t_words, t_phrases) for w, low in variants):
            return emoji
    return CATEGORY_EMOJI_FALLBACK.get(category, "🧩")


def catalog_components(path_str: str, provider: str) -> list[str]:
    parts = [p for p in path_str.split("/") if p]
    if provider == "acl4ssr" and parts and parts[0] == "Clash":
        parts = parts[1:]
    elif provider == "blackmatrix7" and parts[:2] == ["rule", "Clash"]:
        parts = parts[2:]
    if parts:
        parts[-1] = Path(parts[-1]).stem
    return parts


def inferred_route(path_str: str) -> str:
    key = path_str.lower()
    if any(k in key for k in ("advertising", "adblock", "zhihuads", "privacy")):
        return "reject"
    if any(k in key for k in ("/direct/", "china", "localareanetwork", "/lan/")):
        return "direct"
    return "proxy"


def inferred_category(path_str: str) -> str:
    key = path_str.lower()
    if any(k in key for k in ("openai", "anthropic", "claude", "gemini", "bardai", "copilot", "perplexity")):
        return "ai"
    if any(k in key for k in ("netflix", "youtube", "disney", "spotify", "twitch", "hbo", "media", "tv")):
        return "streaming"
    if any(k in key for k in ("telegram", "twitter", "facebook", "instagram", "reddit", "whatsapp", "discord")):
        return "social"
    if any(k in key for k in ("steam", "playstation", "nintendo", "xbox", "game", "epic")):
        return "gaming"
    if any(k in key for k in ("advertising", "adblock", "ads", "privacy")):
        return "advertising"
    if any(k in key for k in ("china", "localareanetwork", "/lan/", "/direct/")):
        return "domestic"
    return "other"


def generated_id(provider: str, path_str: str) -> str:
    encoded = base64.urlsafe_b64encode(path_str.encode("utf-8")).decode("ascii").rstrip("=")
    return f"{provider}-path-{encoded}"


def source_key(provider: str, url_str: str) -> str:
    parsed = urllib.parse.urlparse(url_str)
    decoded = urllib.parse.unquote(parsed.path)
    comps = [c for c in decoded.split("/") if c]
    marker = "Clash" if provider == "acl4ssr" else "rule"
    if marker in comps:
        idx = comps.index(marker)
        return f"{provider}:{'/'.join(comps[idx:])}"
    return f"{provider}:{parsed.path}"


def make_curated_entries() -> list[dict]:
    def acl(eid, name, path_rel, category, route, aliases=None, policy=None, count=None):
        return {
            "id": f"acl4ssr-{eid}",
            "name": name,
            "aliases": aliases or [],
            "category": category,
            "provider": "acl4ssr",
            "url": f"https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/{ACL_REVISION}/Clash/{path_rel}",
            "ruleCount": count,
            "defaultRoute": route,
            "suggestedPolicyName": policy,
        }

    def bm(eid, name, folder, category, route, aliases=None, policy=None):
        return {
            "id": f"blackmatrix7-{eid}",
            "name": name,
            "aliases": aliases or [],
            "category": category,
            "provider": "blackmatrix7",
            "url": f"https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Clash/{folder}/{folder}.list",
            "ruleCount": None,
            "defaultRoute": route,
            "suggestedPolicyName": policy,
        }

    entries = [
        acl("openai", "OpenAI", "Ruleset/OpenAi.list", "ai", "proxy", ["ChatGPT", "GPT", "人工智能"], "AI 服务", 17),
        acl("ai", "AI 服务", "Ruleset/AI.list", "ai", "proxy", ["Claude", "Gemini", "Copilot", "人工智能"], "AI 服务", 49),
        acl("netflix", "Netflix", "Ruleset/Netflix.list", "streaming", "proxy", ["奈飞", "网飞"], "奈飞视频", 40),
        acl("youtube", "YouTube", "Ruleset/YouTube.list", "streaming", "proxy", ["油管", "YouTube Music"], "YouTube", 14),
        acl("bahamut", "Bahamut", "Ruleset/Bahamut.list", "streaming", "proxy", ["巴哈姆特", "动画疯"], "巴哈姆特", 5),
        acl("bilibili-hmt", "Bilibili 港澳台", "Ruleset/BilibiliHMT.list", "streaming", "proxy", ["哔哩哔哩", "B站", "港澳台"], "哔哩哔哩", 21),
        acl("proxy-media", "国外媒体", "ProxyMedia.list", "streaming", "proxy", ["国际流媒体", "Global Media"], "国外媒体", 372),
        acl("telegram", "Telegram", "Telegram.list", "social", "proxy", ["电报", "TG"], "Telegram", 13),
        acl("apple", "Apple", "Apple.list", "infrastructure", "proxy", ["苹果服务", "iCloud", "App Store"], "苹果服务", 29),
        acl("microsoft", "Microsoft", "Microsoft.list", "infrastructure", "proxy", ["微软", "Windows", "Office"], "微软服务", 79),
        acl("onedrive", "OneDrive", "OneDrive.list", "infrastructure", "proxy", ["微软云盘"], "微软云盘", 17),
        acl("google-fcm", "Google FCM", "Ruleset/GoogleFCM.list", "infrastructure", "proxy", ["谷歌推送", "Firebase"], "谷歌服务", 44),
        acl("epic", "Epic Games", "Ruleset/Epic.list", "gaming", "proxy", ["Epic 商店"], "游戏平台", 6),
        acl("steam", "Steam", "Ruleset/Steam.list", "gaming", "proxy", ["蒸汽平台"], "游戏平台", 18),
        acl("nintendo", "Nintendo", "Ruleset/Nintendo.list", "gaming", "proxy", ["任天堂", "Switch"], "游戏平台", 15),
        acl("sony", "Sony", "Ruleset/Sony.list", "gaming", "proxy", ["索尼", "PlayStation", "PSN"], "游戏平台", 5),
        acl("ban-ad", "广告拦截", "BanAD.list", "advertising", "reject", ["广告", "AdBlock", "Advertising"], None, 588),
        acl("ban-program-ad", "应用净化", "BanProgramAD.list", "advertising", "reject", ["应用广告", "去广告"], None, 1016),
        acl("local-area-network", "局域网", "LocalAreaNetwork.list", "domestic", "direct", ["LAN", "本地网络"], None, 37),
        acl("china-domain", "中国域名", "ChinaDomain.list", "domestic", "direct", ["国内直连", "China Domain"], None, 635),
        acl("china-company-ip", "中国企业 IP", "ChinaCompanyIp.list", "domestic", "direct", ["国内 IP", "阿里云", "腾讯云"], None, 208),
        acl("china-media", "国内媒体", "ChinaMedia.list", "domestic", "direct", ["中国流媒体"], None, 38),
        acl("download", "下载服务", "Download.list", "domestic", "direct", ["BT", "PT", "下载直连"], None, 22),
        acl("proxy-lite", "精简代理", "ProxyLite.list", "other", "proxy", ["常用代理", "GFW Lite"], "节点选择", 430),
        acl("proxy-gfwlist", "GFWList", "ProxyGFWlist.list", "other", "proxy", ["国外流量", "代理列表"], "节点选择", 6986),
        bm("openai", "OpenAI", "OpenAI", "ai", "proxy", ["ChatGPT", "GPT", "人工智能"], "AI 服务"),
        bm("copilot", "Microsoft Copilot", "Copilot", "ai", "proxy", ["Bing AI", "微软 AI"], "AI 服务"),
        bm("gemini", "Google Gemini", "Gemini", "ai", "proxy", ["Bard", "谷歌 AI"], "AI 服务"),
        bm("netflix", "Netflix", "Netflix", "streaming", "proxy", ["奈飞", "网飞"], "奈飞视频"),
        bm("youtube", "YouTube", "YouTube", "streaming", "proxy", ["油管", "YouTube Video"], "YouTube"),
        bm("disney", "Disney+", "Disney", "streaming", "proxy", ["迪士尼", "Disney Plus"], "Disney+"),
        bm("spotify", "Spotify", "Spotify", "streaming", "proxy", ["声田", "音乐"], "Spotify"),
        bm("telegram", "Telegram", "Telegram", "social", "proxy", ["电报", "TG"], "Telegram"),
        bm("twitter", "X / Twitter", "Twitter", "social", "proxy", ["推特", "X"], "社交媒体"),
        bm("instagram", "Instagram", "Instagram", "social", "proxy", ["照片墙", "IG"], "社交媒体"),
        bm("facebook", "Facebook", "Facebook", "social", "proxy", ["脸书", "Meta"], "社交媒体"),
        bm("github", "GitHub", "GitHub", "infrastructure", "proxy", ["代码托管", "Git"], "开发服务"),
        bm("apple", "Apple", "Apple", "infrastructure", "proxy", ["苹果服务", "iCloud", "App Store"], "苹果服务"),
        bm("google", "Google", "Google", "infrastructure", "proxy", ["谷歌", "Google Search"], "谷歌服务"),
        bm("microsoft", "Microsoft", "Microsoft", "infrastructure", "proxy", ["微软", "Windows", "Office"], "微软服务"),
        bm("steam", "Steam", "Steam", "gaming", "proxy", ["游戏平台", "蒸汽平台"], "游戏平台"),
        bm("playstation", "PlayStation", "PlayStation", "gaming", "proxy", ["PSN", "索尼"], "游戏平台"),
        bm("nintendo", "Nintendo", "Nintendo", "gaming", "proxy", ["任天堂", "Switch"], "游戏平台"),
        bm("advertising", "Advertising", "Advertising", "advertising", "reject", ["广告拦截", "去广告"], None),
        bm("advertising-lite", "Advertising Lite", "AdvertisingLite", "advertising", "reject", ["轻量广告拦截"], None),
        bm("china-max", "China Max", "ChinaMax", "domestic", "direct", ["国内直连", "中国网站", "China IP"], None),
        bm("lan", "LAN", "Lan", "domestic", "direct", ["局域网", "本地网络"], None),
    ]
    for e in entries:
        e["emoji"] = resolve_catalog_emoji(e["name"], e["aliases"], e["category"])
    return entries


def build_generated_entries(paths: list[str], provider: str) -> list[dict]:
    base_names = [Path(p).stem for p in paths]
    dup_counts = {}
    for b in base_names:
        dup_counts[b] = dup_counts.get(b, 0) + 1

    out = []
    for p in paths:
        base = Path(p).stem
        comps = catalog_components(p, provider)
        if dup_counts.get(base, 0) > 1 and len(comps) > 1:
            name = " / ".join(comps[-2:])
        else:
            name = comps[-1] if comps else base
        aliases = sorted(set(comps), key=str.casefold)
        cat = inferred_category(p)
        route = inferred_route(p)
        escaped = "/".join(urllib.parse.quote(seg, safe="") for seg in p.split("/") if seg)
        if provider == "acl4ssr":
            url = f"https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/{escaped}"
        else:
            url = f"https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/{escaped}"
        out.append({
            "id": generated_id(provider, p),
            "name": name,
            "aliases": aliases,
            "category": cat,
            "provider": provider,
            "url": url,
            "ruleCount": None,
            "defaultRoute": route,
            "suggestedPolicyName": name if route == "proxy" else None,
            "emoji": resolve_catalog_emoji(name, aliases, cat),
        })
    return out


# ---------------------------------------------------------------------------
# 主同步流程
# ---------------------------------------------------------------------------

def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    print("正在拉取 Tower 清单与索引...")

    acl_manifest = fetch_json("Tower/Resources/ACL4SSR/ACL4SSR_manifest.json")
    icon_manifest = fetch_json("Tower/Resources/PolicyGroupIcons/PolicyGroupIcons_manifest.json")
    acl_index_lines = [l.strip() for l in fetch_text("Tower/Resources/RuleCatalog/ACL4SSR.list-index.txt").splitlines() if l.strip()]
    bm_index_lines = [l.strip() for l in fetch_text("Tower/Resources/RuleCatalog/blackmatrix7.list-index.txt").splitlines() if l.strip()]

    # 1. 拉取 32 份 ACL4SSR 列表并构建 MRS 元数据及无损残余规则
    ruleset_meta = {}
    for filename, entry in sorted(acl_manifest.get("rulesets", {}).items()):
        source_url = entry.get("source", "")
        if not source_url:
            continue
        list_text = fetch_text(f"Tower/Resources/ACL4SSR/{filename}")
        clean_lines = []
        for raw_line in list_text.splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or line.startswith(";") or line.startswith("//"):
                continue
            clean_lines.append(line)

        mrs = entry.get("mrs", {})
        covered_types = set()
        mrs_urls = {}
        if isinstance(mrs.get("domain"), dict) and mrs["domain"].get("url"):
            covered_types.update({"DOMAIN", "DOMAIN-SUFFIX"})
            mrs_urls["domain"] = mrs["domain"]["url"]
        if isinstance(mrs.get("ipcidr"), dict) and mrs["ipcidr"].get("url"):
            covered_types.update({"IP-CIDR", "IP-CIDR6", "IP6-CIDR"})
            mrs_urls["ipcidr"] = mrs["ipcidr"]["url"]

        residual_rules = []
        skipped_process_count = 0
        for line in clean_lines:
            rtype = line.split(",", 1)[0].strip().upper()
            if rtype in UNSUPPORTED_IOS_TYPES:
                skipped_process_count += 1
                continue
            if rtype not in covered_types:
                residual_rules.append(line)

        meta_obj = {
            "filename": filename,
            "sourceUrl": source_url,
            "ruleCount": entry.get("ruleCount", len(clean_lines)),
            "mrs": mrs_urls,
            "residualRules": residual_rules,
            "skippedProcessCount": skipped_process_count,
        }
        ruleset_meta[source_url] = meta_obj
        ruleset_meta[_clash_tail_key(source_url)] = meta_obj

    # 2. 解析 3 套内置 ACL4SSR 方案
    schemes = []
    for scheme_id in ("acl4ssr-default", "acl4ssr-full", "acl4ssr-mini"):
        cfg = acl_manifest["configs"][scheme_id]
        raw_ini = fetch_text(f"Tower/Resources/ACL4SSR/{cfg['file']}")
        schemes.append(parse_ini_scheme(
            scheme_id=scheme_id,
            name=cfg["name"],
            summary=cfg["summary"],
            source_url=cfg["source"],
            raw_ini=raw_ini,
            ruleset_meta=ruleset_meta,
        ))

    presets_payload = {
        "revision": acl_manifest.get("revision", ""),
        "artifactCommit": acl_manifest.get("artifactCommit", ""),
        "schemes": schemes,
        "rulesetMeta": ruleset_meta,
        "onlineTemplates": [
            {
                "id": "self-configuration",
                "name": "Self-Configuration",
                "summary": "AI、流媒体、广告和国内外流量精细分流（来自 GitHub ClashConnectRules）。",
                "url": "https://raw.githubusercontent.com/ClashConnectRules/Self-Configuration/main/Clash.yaml",
                "fallbackUrl": "https://cdn.jsdelivr.net/gh/ClashConnectRules/Self-Configuration@main/Clash.yaml",
                "projectUrl": "https://github.com/ClashConnectRules/Self-Configuration",
            }
        ],
    }

    # 3. 构建 871 项在线规则库
    curated = make_curated_entries()
    curated_keys = {source_key(e["provider"], e["url"]) for e in curated}
    generated = build_generated_entries(acl_index_lines, "acl4ssr") + build_generated_entries(bm_index_lines, "blackmatrix7")
    remaining = [e for e in generated if source_key(e["provider"], e["url"]) not in curated_keys]
    catalog_entries = curated + remaining

    catalog_payload = {
        "total": len(catalog_entries),
        "acl4ssrCount": sum(1 for e in catalog_entries if e["provider"] == "acl4ssr"),
        "blackmatrix7Count": sum(1 for e in catalog_entries if e["provider"] == "blackmatrix7"),
        "entries": catalog_entries,
    }

    # 4. 提取图标映射子集（覆盖策略组与规则库全部常用 Emoji + 完整国旗表）
    fluent = icon_manifest.get("fluent", {})
    fluent_emoji_map = fluent.get("emoji", {})
    flags = icon_manifest.get("flags", {})

    needed_emojis = {
        "🎛", "♻", "🍃", "🛑", "🐟", "🌏", "🌍", "🏠", "🌐", "📢", "📹", "🎥", "🎞", "🧸",
        "🎬", "🎦", "📺", "🎵", "🎧", "🟢", "🎶", "📲", "✈", "💬", "🤖", "🔷", "✨", "🐦",
        "🕊", "♾", "🎙", "🐙", "☁", "💳", "🪙", "📦", "Ⓜ", "🪟", "🍎", "🔍", "🔎", "🎮",
        "🎯", "🚀", "⚡", "🔁", "⚖", "🧩", "🎓", "📰", "📧", "🏦", "⚽", "👥", "📥", "🛡",
        "📶", "🍿", "👽", "📕", "📞", "🐳", "🎨", "🛒", "🏡", "💰", "⭐", "🛠", "🗺", "🔀",
        "📣", "📝", "📱", "🔞", "🚫", "📡", "🧭", "📌",
    }
    for e in catalog_entries:
        em = e["emoji"].replace("\ufe0f", "").replace("\ufe0e", "")
        needed_emojis.add(em)
    for sc in schemes:
        for g in sc["groups"]:
            if g["name"]:
                ch = g["name"][0].replace("\ufe0f", "").replace("\ufe0e", "")
                if ch in fluent_emoji_map:
                    needed_emojis.add(ch)

    emoji_paths = {}
    for em in sorted(needed_emojis):
        if em in fluent_emoji_map:
            emoji_paths[em] = fluent_emoji_map[em]

    icons_payload = {
        "fluentBase": fluent.get("base", ""),
        "flagBase": flags.get("base", ""),
        "flagAliases": {"UM": "US"},
        "flagCodes": sorted(flags.get("files", {}).keys()),
        "emojiPaths": emoji_paths,
    }

    (OUT_DIR / "presets.json").write_text(json.dumps(presets_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (OUT_DIR / "rule-catalog.json").write_text(json.dumps(catalog_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (OUT_DIR / "group-icons.json").write_text(json.dumps(icons_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"OK: presets.json -> {len(schemes)} 套方案, {len(ruleset_meta)//2} 份规则集元数据 ({(OUT_DIR/'presets.json').stat().st_size} bytes)")
    print(f"OK: rule-catalog.json -> {len(catalog_entries)} 项 ({catalog_payload['acl4ssrCount']} ACL4SSR + {catalog_payload['blackmatrix7Count']} blackmatrix7) ({(OUT_DIR/'rule-catalog.json').stat().st_size} bytes)")
    print(f"OK: group-icons.json -> {len(emoji_paths)} 个 Fluent Emoji + {len(icons_payload['flagCodes'])} 面国旗 ({(OUT_DIR/'group-icons.json').stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
