#!/usr/bin/env python3
"""Stash 覆写静态检查（对齐 stash-override skill 规范）

检查项：
1. YAML 可解析，顶部 name/desc 存在
2. url-rewrite 必须是三段：pattern / target / action，无目标时 target 写 '-'
3. body-rewrite / header-rewrite 的 action 必须合法
4. mock 必须含 match 与 text|base64
5. script 的 name 必须在 script-providers 中定义
6. 每条 rewrite 命中的域名必须在 http.mitm 内（否则规则静默不生效）
7. IP 类规则（IP-CIDR / IP-CIDR6 / GEOIP / IP-ASN）必须带 no-resolve，
   含 AND / OR / NOT 子规则；缺了会让域名目标触发本地解析、Fake-IP 失效

用法：python3 scripts/check-overrides.py [目录，默认 Stash]
      python3 scripts/check-overrides.py --selftest   # 判据自检（含两条坏样本）
"""
import sys, os, re, glob, json, shutil, subprocess
import yaml

JQ = shutil.which('jq')
HAVE_JQ = JQ is not None

URL_ACT = {'reject','reject-200','reject-img','reject-dict','reject-array','302','307','transparent'}
BODY_ACT = {'request-replace-regex','response-replace-regex','request-jq','response-jq',
            'request-json-replace','response-json-replace','request-json-add','response-json-add',
            'request-json-del','response-json-del'}
HDR_ACT = {'request-add','request-del','request-replace','request-replace-regex',
           'response-add','response-del','response-replace','response-replace-regex'}


IP_RULE_SEG = re.compile(r'(?:^|\()((?:IP-CIDR6?|GEOIP|IP-ASN),[^()]+)', re.I)


def ip_rules_without_no_resolve(rule):
    """返回一条规则里缺 no-resolve 的 IP 类子规则（顶层与 AND/OR/NOT 嵌套都算）。"""
    out = []
    for m in IP_RULE_SEG.finditer(str(rule)):
        seg = m.group(1).strip().rstrip(',').strip()
        if not seg:
            continue
        toks = [t.strip() for t in seg.split(',')]
        if toks[0].upper() in ('IP-CIDR', 'IP-CIDR6', 'GEOIP', 'IP-ASN') and 'no-resolve' not in toks:
            out.append(seg)
    return out


def _selftest():
    """判据自检：两条坏样本必须被抓住，两条正样本必须放行（逐个隔离运行，避免互相干扰）。"""
    import tempfile, subprocess
    cases = [
        ("bad-flat.stoverride", "rules:\n  - 'IP-CIDR,203.0.113.9/32,REJECT'\n", True),
        ("bad-and.stoverride", "rules:\n  - 'AND,((DST-PORT,443),(IP-CIDR,203.0.113.9/32)),Proxy'\n", True),
        ("good-flat.stoverride", "rules:\n  - 'IP-CIDR,203.0.113.9/32,REJECT,no-resolve'\n", False),
        ("good-and.stoverride", "rules:\n  - 'AND,((DST-PORT,443),(IP-CIDR,203.0.113.9/32,no-resolve)),Proxy'\n", False),
    ]
    head = "name: '自检样本'\ndesc: 'IP 规则选项自检'\nauthor: 'your98k'\n"
    bad = 0
    for fn, body, should_flag in cases:
        tmp = tempfile.mkdtemp(prefix='no-resolve-selftest-')
        open(os.path.join(tmp, fn), 'w', encoding='utf-8').write(head + body)
        r = subprocess.run([sys.executable, os.path.abspath(__file__), tmp],
                           capture_output=True, text=True)
        flagged = any(fn in ln and 'no-resolve' in ln and ('[rules]' in ln or '[pre-matching]' in ln)
                      for ln in (r.stdout + r.stderr).splitlines())
        ok = flagged == should_flag
        print(f"  {'PASS' if ok else 'FAIL'} {fn}: 期望{'报错' if should_flag else '放行'}，实际{'报错' if flagged else '放行'}")
        bad += 0 if ok else 1
        shutil.rmtree(tmp, ignore_errors=True)
    print('判据自检：' + ('全部通过' if bad == 0 else f'{bad} 条不符'))
    return 0 if bad == 0 else 1


def host_candidates(pat):
    """从 match 正则里提取可能的主机名（处理 (?:a|b) 分支）"""
    p = pat.replace('\\.', '.').replace('\\/', '/')
    m = re.match(r'\^https?://(.*)', p)
    if not m:
        return []
    cut = re.split(r'[/:?]', m.group(1))[0]
    alts = [cut]
    for _ in range(3):
        nxt = []
        for a in alts:
            mm = re.search(r'\(([^()]*)\)', a)
            if mm and '|' in mm.group(1):
                nxt += [a[:mm.start()] + o + a[mm.end():] for o in mm.group(1).split('|')]
            else:
                nxt.append(a)
        alts = nxt
    out = []
    for a in alts:
        a = a.strip('*')
        if re.fullmatch(r'[a-z0-9.-]+\.[a-z]{2,}', a) and '.' in a:
            out.append(a)
    return out


def main():
    if len(sys.argv) > 1 and sys.argv[1] == '--selftest':
        return _selftest()
    root = sys.argv[1] if len(sys.argv) > 1 else 'Stash'
    files = sorted(glob.glob(os.path.join(root, '*.stoverride')))
    issues = []
    for f in files:
        try:
            d = yaml.safe_load(open(f, encoding='utf-8'))
        except Exception as e:
            issues.append((f, 'YAML', str(e)[:90]))
            continue
        if not isinstance(d, dict):
            issues.append((f, '结构', '顶层必须是映射'))
            continue
        for k in ('name', 'desc'):
            if k not in d:
                issues.append((f, k, '缺失'))
        # 仓库约定：desc 单行、<= 80 字，只写功能
        desc = d.get('desc')
        if isinstance(desc, str):
            if '\n' in desc:
                issues.append((f, 'desc', '必须单行（多条用逗号，不要换行）'))
            if len(desc) > 80:
                issues.append((f, 'desc', f'过长 {len(desc)} 字（上限 80）'))
        # 仓库约定：author 统一为本仓库账号
        if 'author' not in d:
            issues.append((f, 'author', '缺失（应为 your98k）'))
        elif isinstance(d.get('author'), str) and d['author'] != 'your98k':
            issues.append((f, 'author', f"应统一为 your98k，实际 {d['author'][:30]}"))
        if 'icon' not in d:
            issues.append((f, 'icon', '缺失（应指向可访问的图片）'))
        # 展示字段必须是字符串：Stash 遇到非字符串会直接报 value must be a string
        for k in ('name', 'desc', 'author', 'category', 'date', 'version',
                  'icon', 'openUrl', 'homepage'):
            if k in d and not isinstance(d[k], str):
                issues.append((f, k, f'必须是字符串，实际是 {type(d[k]).__name__}'))
        h = d.get('http') or {}
        hosts = [str(x).lstrip('-').lower() for x in (h.get('mitm') or [])]
        http_engine_hosts = [str(x).lstrip('-').lower() for x in (h.get('force-http-engine') or [])]

        def covered(hh, pool=hosts):
            hh = hh.split(':')[0].lstrip('*.')
            for raw_x in pool:
                x = raw_x.split(':')[0]
                if x in ('*', '*.*'):
                    return True
                xl = x.lstrip('*.')
                if hh == xl or hh.endswith('.' + xl) or xl.endswith('.' + hh):
                    return True
            return False

        def check_pattern_mitm(pat, kind):
            pat_s = str(pat)
            is_plain_http = bool(re.match(r'^(?:\(\?[imsx]+\))?\^http://', pat_s))
            pool = (hosts + http_engine_hosts) if is_plain_http else hosts
            target_label = 'mitm/force-http-engine' if is_plain_http else 'mitm'
            for hh in host_candidates(pat_s):
                if not covered(hh, pool):
                    issues.append((f, kind, f'域名未入 {target_label}: {hh}'))

        for r in h.get('url-rewrite') or []:
            s = str(r).split(' ')
            if len(s) != 3:
                issues.append((f, 'url-rewrite', f'必须三段 pattern/target/action: {str(r)[:70]}'))
                continue
            if not (s[1] == '-' or s[1].startswith('http')):
                issues.append((f, 'url-rewrite', f'target 非法: {s[1][:40]}'))
            if s[2] not in URL_ACT:
                issues.append((f, 'url-rewrite', f'action 非法: {s[2]}'))
            check_pattern_mitm(s[0], 'url-rewrite')

        for key, acts in (('body-rewrite', BODY_ACT), ('header-rewrite', HDR_ACT)):
            for r in h.get(key) or []:
                s = str(r).split(' ')
                if len(s) < 3:
                    issues.append((f, key, f'段数不足: {str(r)[:70]}'))
                    continue
                if s[1] not in acts:
                    issues.append((f, key, f'action 非法: {s[1]}'))
                elif s[1] in ('response-json-replace', 'request-json-replace') and len(s) < 4:
                    issues.append((f, key, 'json-replace 需要 <路径> <值> 两个参数'))
                elif s[1] in ('response-json-add', 'request-json-add') and len(s) < 4:
                    issues.append((f, key, 'json-add 需要 <路径> <值> 两个参数'))
                elif s[1] in ('response-json-del', 'request-json-del') and len(s) < 3:
                    issues.append((f, key, 'json-del 需要至少一个路径'))
                check_pattern_mitm(s[0], key)

        for m in h.get('mock') or []:
            if not isinstance(m, dict) or 'match' not in m or not ('text' in m or 'base64' in m):
                issues.append((f, 'mock', '必须含 match 与 text/base64'))
            elif 'text' in m:
                # text 必须是合法 JSON；YAML 单引号里的 \" 会变成字面反斜杠，导致 JSON 非法
                try:
                    json.loads(m['text'])
                except Exception:
                    issues.append((f, 'mock', 'text 不是合法 JSON（检查是否残留 \\" 转义）'))

        # jq 表达式语法与嵌套深度校验（有 jq 才做语法校验；深度限制对齐 Stash 300 层上限）
        for r in h.get('body-rewrite') or []:
            parts = str(r).split(' ', 2)
            if len(parts) == 3 and parts[1] in ('request-jq', 'response-jq'):
                expr_no_str = re.sub(r'"(?:\\.|[^"\\])*"', '""', parts[2])
                comma_cnt = expr_no_str.count(',')
                pipe_cnt = expr_no_str.count('|')
                if comma_cnt >= 250 or pipe_cnt >= 250:
                    issues.append((f, parts[1],
                                   f'jq 逗号/管道过多（,={comma_cnt}, |={pipe_cnt}），可能超过 Stash 300 层嵌套上限，请改用 split()+delpaths()'))
                if HAVE_JQ:
                    # 参数占位符 ${args.xxx} 由 Stash 在应用覆写时展开，
                    # 静态校验前先替换成 true，否则 jq 会误报语法错
                    expr = re.sub(r'\$\{args\.[A-Za-z0-9_]+\}', 'true', parts[2])
                    pr = subprocess.run([JQ, '-n', expr],
                                        capture_output=True, text=True, timeout=10)
                    # 只把语法/编译错误算问题：jq -n 是空输入求值，
                    # 依赖具体结构的运行时错误（如 Cannot iterate over null）属正常
                    err = pr.stderr or ''
                    if pr.returncode != 0 and re.search(
                            r'syntax error|unexpected|Unterminated|Expected|unexpected end|is not defined|compile error',
                            err, re.I):
                        issues.append((f, parts[1], 'jq 编译/语法错误: ' + err.strip().split('\n')[0][:110]))

        for i, sc in enumerate(h.get('script') or []):
            for k in ('name', 'match', 'type', 'argument', 'engine'):
                if k in sc and not isinstance(sc[k], str):
                    issues.append((f, 'script', f'[{i}].{k} 必须是字符串'))
        # 顶层字段名校验：Loon 的 open-url 在 Stash 里叫 openUrl
        if 'open-url' in d:
            issues.append((f, 'open-url', '字段名应为 openUrl'))
        # 规则条目不能带 ", "（Loon 风格的空格会让策略名解析出错）
        for i, r in enumerate(d.get('rules') or []):
            if isinstance(r, str) and ', ' in r:
                issues.append((f, 'rules', f'[{i}] 逗号后不要留空格: {r[:40]}'))
        # 每个参数必须有说明：参数面板里只显示 title 会让用户不知道副作用
        for an, av in (d.get('arguments') or {}).items():
            if isinstance(av, dict):
                if not (av.get('description') or '').strip():
                    issues.append((f, 'arguments', f'{an} 缺少 description（需写明开启/关闭的影响与可能的异常）'))
        # arguments 的 label/value 必须是字符串，否则 YAML 会把 yes/no 解析成布尔；
        # select/带 options 参数的 default 也必须是字符串
        for an, spec in (d.get('arguments') or {}).items():
            if not isinstance(spec, dict):
                continue
            opts = spec.get('options') or []
            if (spec.get('type') == 'select' or opts) and 'default' in spec and not isinstance(spec['default'], str):
                issues.append((f, 'arguments', f'{an}.default 必须是字符串（实际是 {type(spec["default"]).__name__}）'))
            for oi, opt in enumerate(opts):
                if isinstance(opt, dict):
                    for k in ('label', 'value'):
                        if k in opt and not isinstance(opt[k], str):
                            issues.append((f, 'arguments', f'{an}.options[{oi}].{k} 必须是字符串（yes/no 要加引号）'))

        for i, mk in enumerate(h.get('mock') or []):
            for k in ('match', 'text', 'base64'):
                if k in mk and not isinstance(mk[k], str):
                    issues.append((f, 'mock', f'[{i}].{k} 必须是字符串'))
            if isinstance(mk, dict) and mk.get('match'):
                check_pattern_mitm(mk['match'], 'mock')

        providers = d.get('script-providers') or {}
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        for s in h.get('script') or []:
            if not s.get('name') or not s.get('match') or s.get('type') not in ('request', 'response'):
                issues.append((f, 'script', '缺 name/match/type'))
            elif s['name'] not in providers:
                issues.append((f, 'script', f"provider 未定义: {s['name']}"))
            else:
                check_pattern_mitm(s['match'], 'script')
                stype = s.get('type')
                if stype in ('request', 'response') and s.get('require-body') is not True:
                    purl = str((providers.get(s['name']) or {}).get('url') or '')
                    m_loc = re.search(r'/your98k/Rule-Hub/main/(Script/[^?#\s]+)$', purl)
                    if m_loc:
                        local_js = os.path.join(repo_root, m_loc.group(1))
                        if os.path.isfile(local_js):
                            js_txt = open(local_js, encoding='utf-8', errors='ignore').read()
                            body_pat = rf'\${stype}\s*(?:\.\s*body|\[\s*[\'"]body[\'"]\s*\])'
                            if re.search(body_pat, js_txt):
                                issues.append((f, 'script', f"{s['name']} 读取 ${stype}.body 但缺 require-body: true"))

        for r in d.get('rules') or []:
            toks = [t.strip() for t in str(r).split(',')]
            if toks[0].upper() == 'MATCH':
                if len(toks) < 2 or not toks[1]:
                    issues.append((f, 'rules', f'MATCH 规则缺少目标策略: {str(r)[:50]}'))
            elif len(toks) < 3:
                issues.append((f, 'rules', f'字段不足: {str(r)[:50]}'))

        # 仓库约定：IP 类规则必须带 no-resolve，否则域名目标会触发本地解析、Fake-IP 失效；
        # 端口规则用 Stash 原生 DST-PORT，不用 Loon 的 DEST-PORT
        for key in ('rules', 'pre-matching'):
            for r in d.get(key) or []:
                rs = str(r)
                if re.search(r'(?:^|\()DEST-PORT,', rs):
                    issues.append((f, key, f'应使用 Stash 原生 DST-PORT 而非 DEST-PORT: {rs[:60]}'))
                for seg in ip_rules_without_no_resolve(r):
                    issues.append((f, key, f'IP 类规则缺 no-resolve: {seg[:60]}'))

    print(f'检查 {len(files)} 个覆写，问题 {len(issues)} 条' + ('' if HAVE_JQ else '（未安装 jq，跳过 jq 语法校验）'))
    for f, k, msg in issues:
        print(f'  {os.path.basename(f)} [{k}] {msg}')
    return 1 if issues else 0


if __name__ == '__main__':
    sys.exit(main())
