
/*
 * 腾讯视频净化 · Stash 脚本（your98k/Rule-Hub，v2.2.0）
 * 处理范围：
 *   i.video.qq.com          tRPC 帧：请求侧改名屏蔽广告接口；响应侧清理信息流/个人中心/频道栏，并把开屏排期改成空排期
 *   (t)pbaccess.video.qq.com 同上，另支持按 URL 路径直出的裸 PB 响应
 *   iacc.qq.com             JCE 信封（贴片/暂停/青少年弹窗/开屏/QAD 配置）与信封里套着的 tRPC 开屏帧
 *   config.ab.qq.com        GetTabRemoteConfig 关 QUIC/NAC/HTTPDNS 与 QAD 开屏超时；GetTabToggle 打开「禁止开屏」总开关
 *   rdelivery.qq.com        tab_gray 置 false，让远程开关回落到上面的明文通道
 */
(() => {
  /* 参数：drop_more 隐藏个人中心「更多功能」（默认 1） */
  function readOpts(raw) {
    const o = { more: true };
    if (typeof raw !== "string" || !raw) return o;
    for (const kv of raw.split("&")) {
      const eq = kv.indexOf("=");
      if (eq < 1) continue;
      const k = decodeURIComponent(kv.slice(0, eq).trim());
      const v = decodeURIComponent(kv.slice(eq + 1).trim()).toLowerCase();
      if (k === "drop_more") o.more = !(v === "0" || v === "false");
    }
    return o;
  }
  const OPT = readOpts(typeof $argument !== "undefined" ? $argument : "");

  const AD_ANY = ["AdResponseInfo", "InnerAdPromotionEventList", "InnerAdCommonPromotionEventActivityList", "LoadingConfig", "PreloadResourceInfo", "AdFeedInfo"];
  const DROP_MODULES = OPT.more ? ["user_center_more_function"] : [];
  const AD_MODULE_IDS = ["outerPaster"];
  const FEED_MODULE_TAGS = ["waterfall_feeds_module_mergeid"];
  const MARKERS = ["AdFeedInfo", "AdResponseInfo", "InnerAd", "LoadingConfig", "PreloadResourceInfo", "_ad", "teenager_popup_ctrl"].concat(DROP_MODULES);
  // GetSplashPreload 不在这里：请求被改名后服务端报错，App 会继续用磁盘里的旧排期；改由响应侧写入空排期覆盖本地缓存
  const BLOCK_FUNCS = [
    "/trpc.business_splash.ad_ssp_splash.splashService/GetSplashRealtimePoll",
    "/trpc.business_inside_video.ad_ssp_time_point.push_ad_point/GetPushAd",
    "/trpc.business_inside_video.ad_ssp_time_point.push_ad_point/GetPushAdPoint",
    "/trpc.business_inside_video.ad_ssp_widget.Widget/GetSpeedPanelAd",
    "/trpc.business_feeds.video_ad_ssp_feeds.ServerAdFeedsVideo/GetSlotAdData",
    "/trpc.business_feeds.video_ad_ssp_feeds.ServerAdFeedsVideo/GetSearchAdData",
    "/trpc.business_feeds.video_ad_ssp_feeds.ServerAdFeedsVideo/GetDownloadAdData",
    "/trpc.business_feeds.video_ad_ssp_feeds.Independent/GetAds",
    "/trpc.business_feeds.video_ad_ssp_feeds.Independent/GetUnifiedRefreshAds",
    "/trpc.vipcontent.promotional_slot.PromotionalSlot/InPlayTouchpoints",
    "/trpc.vip_ad_promotion.promotion.PromotionHub/GetPromotionHub",
    "/trpc.video_pay_ffgn.vipcenter.VCUpgradeDialogService/getUpgradeDialogData",
    "/trpc.activity.memberExperience.ActivityTcp/getHomeGrowPopupUrl",
    "/trpc.reward_ad_ssp.reward_judgment.pendant/GetRewardPendant",
    "/trpc.reward_ad_ssp.reward_ad_ssp_service.adService/GetFollowHeartRewardAdInfo",
    "/trpc.reward_ad_ssp.reward_judgment.reward_free_mode/GetRewardEntranceInfo",
    "/trpc.promotion.adapter.adapter/GetFloatActivity",
    "/trpc.growth_raptor.generic_task.GenericTask/BatchQueryBizAdInfos",
    "/trpc.growth_raptor.generic_task.GenericTask/BatchPullDynamicVideoAdInfos",
    "/trpc.growth_raptor.generic_task.GenericTask/BatchPullBizAdInfosForWeb",
    "/trpc.business_feeds.video_ad_ssp_feeds.ServerAdFeedsVideo/GetPersonalCenterAdData"
  ];
  const JCE_TEEN_CONFIG = 89738;
  const JCE_PLAY_TIPS = 126577;
  // 播放器贴片广告(前贴/中插)，body tag2 为广告单列表
  const JCE_ROLL_ADS = [129278, 130273];
  // 暂停广告，body tag1.tag1 为包着广告单列表的 simple list
  const JCE_PAUSE_AD = 129196;
  const JCE_SPLASH = 129279;
  // QAD 广告 SDK 配置，body tag1 为 JSON 字符串（控制开屏开关、本地缓存选单与 QUIC）
  const JCE_AD_CONFIG = 129513;
  const DROP = {};

  function utf8(s) {
    const e = encodeURIComponent(s), a = [];
    for (let i = 0; i < e.length; i++) {
      if (e[i] === "%") { a.push(parseInt(e.substr(i + 1, 2), 16)); i += 2; }
      else a.push(e.charCodeAt(i));
    }
    return new Uint8Array(a);
  }
  function text(b, s, e) {
    let r = "";
    for (let i = s; i < e; i++) r += "%" + (b[i] < 16 ? "0" : "") + b[i].toString(16);
    try { return decodeURIComponent(r); } catch (x) { return null; }
  }
  function ascii(b, s, e) {
    let r = "";
    for (let i = s; i < e; i++) { if (b[i] < 32 || b[i] > 126) return null; r += String.fromCharCode(b[i]); }
    return r;
  }
  function concat(parts) {
    let n = 0;
    for (const p of parts) n += p.length;
    const o = new Uint8Array(n);
    let k = 0;
    for (const p of parts) { o.set(p, k); k += p.length; }
    return o;
  }
  function find(h, n, s, e) {
    const f = n[0], m = n.length;
    outer: for (let i = s; i <= e - m; i++) {
      if (h[i] !== f) continue;
      for (let j = 1; j < m; j++) if (h[i + j] !== n[j]) continue outer;
      return i;
    }
    return -1;
  }
  function u32(b, p) { return ((b[p] << 24) >>> 0) + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3]; }
  function put32(b, p, v) { b[p] = (v >>> 24) & 255; b[p + 1] = (v >>> 16) & 255; b[p + 2] = (v >>> 8) & 255; b[p + 3] = v & 255; }
  function toU8(x) {
    if (!x) return null;
    const tag = Object.prototype.toString.call(x);
    if (tag === "[object Uint8Array]") return x;
    if (tag === "[object ArrayBuffer]") return new Uint8Array(x);
    if (ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
    return null;
  }

  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const CLO = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  function huff(len, n) {
    const count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(n);
    for (let i = 0; i < n; i++) count[len[i]]++;
    count[0] = 0;
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
    for (let i = 0; i < n; i++) if (len[i]) sym[offs[len[i]]++] = i;
    return { count: count, sym: sym };
  }
  function inflate(src, start) {
    let ip = start, bb = 0, bc = 0, op = 0, out = new Uint8Array(src.length * 4 + 4096);
    function room(n) {
      if (op + n <= out.length) return;
      let l = out.length * 2;
      while (l < op + n) l *= 2;
      const o = new Uint8Array(l);
      o.set(out.subarray(0, op));
      out = o;
    }
    function bits(n) {
      while (bc < n) { if (ip >= src.length) throw new Error("inflate eof"); bb |= src[ip++] << bc; bc += 8; }
      const v = bb & ((1 << n) - 1);
      bb >>>= n; bc -= n;
      return v;
    }
    function dec(h) {
      let code = 0, first = 0, index = 0;
      for (let l = 1; l < 16; l++) {
        code |= bits(1);
        const c = h.count[l];
        if (code - c < first) return h.sym[index + (code - first)];
        index += c; first += c; first <<= 1; code <<= 1;
      }
      throw new Error("inflate code");
    }
    let fl = null, fd = null;
    for (;;) {
      const last = bits(1), type = bits(2);
      if (type === 0) {
        bb = 0; bc = 0;
        const n = src[ip] | (src[ip + 1] << 8);
        ip += 4;
        if (ip + n > src.length) throw new Error("inflate stored");
        room(n); out.set(src.subarray(ip, ip + n), op); op += n; ip += n;
      } else if (type === 1 || type === 2) {
        let hl, hd;
        if (type === 1) {
          if (!fl) {
            const l = new Uint8Array(288);
            for (let i = 0; i < 288; i++) l[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
            fl = huff(l, 288);
            const d = new Uint8Array(30).fill(5);
            fd = huff(d, 30);
          }
          hl = fl; hd = fd;
        } else {
          const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4;
          const cl = new Uint8Array(19);
          for (let i = 0; i < nc; i++) cl[CLO[i]] = bits(3);
          const ch = huff(cl, 19), ls = new Uint8Array(nl + nd);
          for (let i = 0; i < nl + nd;) {
            const s = dec(ch);
            if (s < 16) ls[i++] = s;
            else {
              let r, v = 0;
              if (s === 16) { if (!i) throw new Error("inflate rep"); v = ls[i - 1]; r = 3 + bits(2); }
              else if (s === 17) r = 3 + bits(3);
              else r = 11 + bits(7);
              if (i + r > nl + nd) throw new Error("inflate rep");
              while (r--) ls[i++] = v;
            }
          }
          hl = huff(ls.subarray(0, nl), nl); hd = huff(ls.subarray(nl), nd);
        }
        for (;;) {
          let s = dec(hl);
          if (s < 256) { room(1); out[op++] = s; }
          else if (s === 256) break;
          else {
            s -= 257;
            if (s >= 29) throw new Error("inflate len");
            const len = LB[s] + bits(LE[s]), ds = dec(hd);
            if (ds >= 30) throw new Error("inflate dist");
            const dist = DB[ds] + bits(DE[ds]);
            if (dist > op) throw new Error("inflate back");
            room(len);
            for (let i = 0; i < len; i++, op++) out[op] = out[op - dist];
          }
        }
      } else throw new Error("inflate type");
      if (last) break;
    }
    return { data: out.subarray(0, op), end: ip };
  }
  function gunzip(b) {
    if (b[0] !== 0x1f || b[1] !== 0x8b || b[2] !== 8) throw new Error("not gzip");
    const f = b[3];
    let p = 10;
    if (f & 4) p += 2 + (b[p] | (b[p + 1] << 8));
    if (f & 8) { while (b[p]) p++; p++; }
    if (f & 16) { while (b[p]) p++; p++; }
    if (f & 2) p += 2;
    const r = inflate(b, p);
    if (r.end + 8 > b.length) throw new Error("gzip trailer");
    const isize = (b[r.end + 4] | (b[r.end + 5] << 8) | (b[r.end + 6] << 16) | (b[r.end + 7] << 24)) >>> 0;
    if (isize !== (r.data.length >>> 0)) throw new Error("gzip size");
    return r.data;
  }
  let CRC = null;
  function crc32(b) {
    if (!CRC) {
      CRC = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
    }
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function gzip(d) {
    const blocks = Math.max(1, Math.ceil(d.length / 65535));
    const o = new Uint8Array(10 + blocks * 5 + d.length + 8);
    o.set([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255]);
    let p = 10;
    for (let i = 0; i < blocks; i++) {
      const s = i * 65535, n = Math.min(65535, d.length - s);
      o[p++] = i === blocks - 1 ? 1 : 0;
      o[p++] = n & 255; o[p++] = n >> 8; o[p++] = ~n & 255; o[p++] = (~n >> 8) & 255;
      o.set(d.subarray(s, s + n), p); p += n;
    }
    const c = crc32(d), z = d.length >>> 0;
    o[p++] = c & 255; o[p++] = (c >>> 8) & 255; o[p++] = (c >>> 16) & 255; o[p++] = c >>> 24;
    o[p++] = z & 255; o[p++] = (z >>> 8) & 255; o[p++] = (z >>> 16) & 255; o[p++] = z >>> 24;
    return o;
  }

  let VP = 0;
  function rv(b, p, e) {
    let x = 0, m = 1, c;
    do {
      if (p >= e || m > 72057594037927936) return -1;
      c = b[p++];
      x += (c & 127) * m;
      m *= 128;
    } while (c & 128);
    VP = p;
    return x;
  }
  function ev(v) {
    const a = [];
    while (v >= 128) { a.push((v % 128) | 128); v = Math.floor(v / 128); }
    a.push(v);
    return new Uint8Array(a);
  }
  function lenField(f, d) { return concat([ev(f * 8 + 2), ev(d.length), d]); }
  function parse(b, s, e) {
    const out = [];
    let p = s;
    while (p < e) {
      const ts = p, k = rv(b, p, e);
      if (k < 8) return null;
      p = VP;
      const f = Math.floor(k / 8), w = k % 8;
      if (w === 0) {
        const v = rv(b, p, e);
        if (v < 0) return null;
        out.push({ f: f, w: w, s: ts, vs: p, e: VP, v: v });
        p = VP;
      } else if (w === 1 || w === 5) {
        const n = w === 1 ? 8 : 4;
        if (p + n > e) return null;
        out.push({ f: f, w: w, s: ts, vs: p, e: p + n });
        p += n;
      } else if (w === 2) {
        const l = rv(b, p, e);
        if (l < 0) return null;
        p = VP;
        if (p + l > e) return null;
        out.push({ f: f, w: w, s: ts, vs: p, e: p + l });
        p += l;
      } else return null;
    }
    return out;
  }
  function rebuild(b, s, e, fields, edits) {
    const parts = [];
    let last = s, changed = false;
    for (const x of fields) {
      if (!edits.has(x)) continue;
      const r = edits.get(x);
      parts.push(b.subarray(last, x.s));
      if (r !== DROP) parts.push(r);
      last = x.e;
      changed = true;
    }
    if (!changed) return null;
    parts.push(b.subarray(last, e));
    return concat(parts);
  }

  const TYPE = utf8("type.googleapis.com/");
  let ANYV = 0;
  function anyName(b, s, e) {
    if (b[s] !== 0x0a) return null;
    const l = rv(b, s + 1, e);
    if (l < 21 || VP + l > e) return null;
    const p = VP;
    if (find(b, TYPE, p, p + TYPE.length) !== p) return null;
    const t = ascii(b, p, p + l);
    if (!t) return null;
    ANYV = p + l;
    return t.slice(Math.max(t.lastIndexOf("."), t.lastIndexOf("/")) + 1);
  }

  let MARK = {}, ALL = [];
  function indexMarkers(b, s, e) {
    MARK = {}; ALL = [];
    for (const m of MARKERS) {
      const nb = utf8(m), arr = [];
      for (let p = s; (p = find(b, nb, p, e)) >= 0; p += nb.length) arr.push(p);
      MARK[m] = arr;
      ALL = ALL.concat(arr);
    }
    ALL.sort((x, y) => x - y);
  }
  function inRange(arr, s, e) {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < s) lo = mid + 1; else hi = mid; }
    return lo < arr.length && arr[lo] < e;
  }
  function has(m, s, e) { return inRange(m ? MARK[m] || [] : ALL, s, e); }

  function kidsOf(b, recs, f) {
    const r = [];
    for (const x of recs) if (x.f === f && x.w === 2) { const k = parse(b, x.vs, x.e); if (k) r.push(k); }
    return r;
  }
  function blocksAt(b, kids) {
    let level = [kids];
    for (const f of [2, 5, 1]) {
      const next = [];
      for (const k of level) for (const c of kidsOf(b, k, f)) next.push(c);
      level = next;
      if (!level.length) break;
    }
    return level;
  }
  // 一个块里只要 3/4 号字段装着广告类 Any，就把这个块算作广告块
  function adBlock(b, k) {
    for (const x of k) {
      if ((x.f !== 3 && x.f !== 4) || x.w !== 2) continue;
      if (AD_ANY.indexOf(anyName(b, x.vs, x.e)) >= 0) return true;
    }
    return false;
  }
  function adAtPath(b, kids) { return blocksAt(b, kids).some(k => adBlock(b, k)); }
  function adOnlyAtPath(b, kids) {
    const l = blocksAt(b, kids);
    return l.length > 0 && l.every(k => adBlock(b, k));
  }
  function wrapsAny(b, k) {
    if (anyName(b, k.vs, k.e)) return true;
    const w = parse(b, k.vs, k.e);
    return !!w && w.some(z => z.f === 2 && z.w === 2 && anyName(b, z.vs, z.e));
  }
  function isAdElement(b, x, kids) {
    for (const k of kids) {
      if (k.w !== 2 || (k.f !== 1 && k.f !== 2 && k.f !== 10)) continue;
      if (k.f === 10 && has("AdFeedInfo", k.vs, k.e) && wrapsAny(b, k)) return true;
      const t = anyName(b, k.vs, k.e);
      if (t && AD_ANY.indexOf(t) >= 0) return true;
    }
    const f1 = kids.find(k => k.f === 1 && k.w === 2), f2 = kids.find(k => k.f === 2 && k.w === 2);
    if (f1 && f2 && f2.e - f2.vs > 3 && f2.e - f2.vs < 64) {
      const t = ascii(b, f2.vs, f2.e), id = ascii(b, f1.vs, f1.e);
      if (t && id && DROP_MODULES.indexOf(t) >= 0 && /\.\d+\.\d+$/.test(id)) return true;
      if (t && id !== null && adModuleName(t) && adModuleId(id)) return true;
      if (id && /^(?:ad_block_\d+|mod_adfeed)$/.test(id) && has("AdFeedInfo", x.vs, x.e)) return true;
    }
    if (x.f === 1 && adBlock(b, kids)) return true;
    if ((!f1 || f1.e === f1.vs || AD_MODULE_IDS.indexOf(ascii(b, f1.vs, f1.e)) >= 0) && has("AdFeedInfo", x.vs, x.e) && adAtPath(b, kids)) return true;
    const f6 = kids.find(k => k.f === 6 && k.w === 2);
    if (f6 && FEED_MODULE_TAGS.indexOf(ascii(b, f6.vs, f6.e)) >= 0 && has("AdFeedInfo", x.vs, x.e) && adOnlyAtPath(b, kids)) return true;
    return false;
  }
  // 模块名：ad_xxx / xxx_ad_xxx / xxx_ad / mod_adxxx / xxxadfeed
  function adModuleName(t) {
    if (!/^[a-z0-9_]+$/.test(t)) return false;
    return t.startsWith("ad_") || t.endsWith("_ad") || t.indexOf("_ad_") >= 0 || t.startsWith("mod_ad") || t.endsWith("adfeed");
  }
  // 模块 ID：空、带 .数字.数字 尾巴、或者本身就是 ad_block_ / mod_ad 开头
  function adModuleId(id) {
    return id === "" || /\.\d+\.\d+$/.test(id) || id.startsWith("ad_block_") || id.startsWith("mod_ad");
  }
  function clean(b, s, e, depth) {
    if (depth > 48 || !has(null, s, e)) return null;
    const fs = parse(b, s, e);
    if (!fs) return null;
    const edits = new Map();
    for (const x of fs) {
      if (x.w !== 2 || x.e - x.vs < 2 || !has(null, x.vs, x.e)) continue;
      const kids = parse(b, x.vs, x.e);
      if (!kids || !kids.length) continue;
      if (isAdElement(b, x, kids)) { edits.set(x, DROP); continue; }
      const r = clean(b, x.vs, x.e, depth + 1);
      if (r) edits.set(x, lenField(x.f, r));
    }
    return rebuild(b, s, e, fs, edits);
  }
  const PC_PAGE = utf8("personal_center_page"), AD_FEED = utf8("pb.AdFeed");
  function transform(b, s, e) {
    const top = parse(b, s, e);
    if (!top) return null;
    if (has("teenager_popup_ctrl", s, e)) {
      const isCtrl = top.some(x => {
        if (x.f !== 7 || x.w !== 2) return false;
        const k = parse(b, x.vs, x.e), v = k && k.find(z => z.f === 2 && z.w === 2);
        return !!v && ascii(b, v.vs, v.e) === "teenager_popup_ctrl";
      });
      if (isCtrl) {
        const edits = new Map();
        for (const x of top) if (x.f === 1) edits.set(x, DROP);
        return rebuild(b, s, e, top, edits);
      }
    }
    if (find(b, PC_PAGE, s, e) >= 0) {
      const f5 = top.find(x => x.f === 5 && x.w === 2 && find(b, PC_PAGE, x.vs, x.e) >= 0);
      if (f5) {
        const edits = new Map();
        for (const x of top) if (x.w === 2 && x !== f5 && find(b, AD_FEED, x.vs, x.e) >= 0) edits.set(x, DROP);
        if (edits.size) return rebuild(b, s, e, top, edits);
      }
    }
    return clean(b, s, e, 0);
  }
  /* ── 顶部频道栏「强推专题标签」清理 ─────────────────────────────
     服务器会把新剧 / 活动专题频道标成「默认放入标签栏 + 网页频道」，
     App 启动时据此自动塞进用户自己的频道栏。这里在 GetChannelList 响应里
     把这些条目摘掉。判定要三个条件同时成立，任一条件解析不出来就整段放行：

       1. 该条目里带 navi_addchan_btn_ 标记（说明它是服务器推的频道按钮）；
       2. 字段 5 = 1（默认放进标签栏）且字段 7 = 2（网页型频道）；
       3. 字段 13 是 UrlInfo，其字段 2 的地址落在 /s/topic/ 或 /magic-act/ 专题页下。

     只处理外层帧为 0x09 0x30、且总长与声明一致的数据；递归深度限 4 层。 */

  const CHAN_BTN = utf8("navi_addchan_btn_");
  const CHAN_ACT = utf8("EditChannelListActivity");
  const CHAN_TOPIC_RE = /^https?:\/\/[^\/]+\/(?:s\/topic\/|magic-act\/)/;

  function holdsBytes(b, s, e, needle) {
    const last = e - needle.length;
    for (let p = s; (p = b.indexOf(needle[0], p)) >= 0 && p <= last; p++) {
      let same = true;
      for (let q = 1; q < needle.length; q++) {
        if (b[p + q] !== needle[q]) { same = false; break; }
      }
      if (same) return true;
    }
    return false;
  }

  /* 判断单个频道条目是否属于「被强推的专题标签」。任何一步读不出来就返回 false（放行）。 */
  function isPushedTopic(b, s, e) {
    const flds = parse(b, s, e);
    if (!flds) return false;
    let dft = -1, kind = -1, url = "", hasBtn = false;
    for (const f of flds) {
      if (f.w === 0 && f.f === 5) dft = f.v;
      else if (f.w === 0 && f.f === 7) kind = f.v;
      else if (f.w === 2 && f.f === 17 && holdsBytes(b, f.vs, f.e, CHAN_BTN)) hasBtn = true;
      else if (f.w === 2 && f.f === 13) {
        const inner = parse(b, f.vs, f.e);
        const u = inner && inner.filter(function (x) { return x.f === 2 && x.w === 2; })[0];
        if (u) url = ascii(b, u.vs, u.e) || "";
      }
    }
    return hasBtn && dft === 1 && kind === 2 && CHAN_TOPIC_RE.test(url);
  }

  /* 递归去掉被强推的条目：只动 length-delimited 字段，非目标字段原样拷贝。 */
  function sweepChan(b, s, e, depth) {
    if (depth > 5) return null;
    const flds = parse(b, s, e);
    if (!flds) return null;
    const out = [];
    let tail = s, touched = false;
    for (const f of flds) {
      if (f.w !== 2) continue;
      if (!holdsBytes(b, f.vs, f.e, CHAN_BTN)) continue;
      let piece = null;
      /* 先当成条目判断：命中强推专题就整条摘掉 */
      if (isPushedTopic(b, f.vs, f.e)) {
        piece = new Uint8Array(0);
      } else {
        const sub = sweepChan(b, f.vs, f.e, depth + 1);
        if (sub) piece = concat([ev(f.f * 8 + 2), ev(sub.length), sub]);
      }
      if (piece === null) continue;
      out.push(b.subarray(tail, f.s), piece);
      tail = f.e;
      touched = true;
    }
    if (!touched) return null;
    out.push(b.subarray(tail, e));
    return concat(out);
  }

  function onChannelList(u8) {
    if (u8.length < 200 || u8[0] !== 0x09 || u8[1] !== 0x30) return null;
    const total = u32(u8, 4), hl = (u8[8] << 8) | u8[9];
    if (total !== u8.length || 16 + hl >= total) return null;
    const body = sweepChan(u8, 16 + hl, total, 0);
    if (!body) return null;
    const out = new Uint8Array(16 + hl + body.length);
    out.set(u8.subarray(0, 16 + hl), 0);
    out.set(body, 16 + hl);
    const n = out.length;
    out[4] = (n >>> 24) & 255; out[5] = (n >>> 16) & 255; out[6] = (n >>> 8) & 255; out[7] = n & 255;
    return out;
  }

  function trpcFrame(u8) {
    if (u8.length < 16 || u8[0] !== 0x09 || u8[1] !== 0x30) return null;
    const total = u32(u8, 4), hl = (u8[8] << 8) | u8[9];
    if (total !== u8.length || 16 + hl > total) return null;
    return { hs: 16, he: 16 + hl };
  }
  function onTrpcResponse(raw) {
    let u8 = raw, gz = false;
    if (u8[0] === 0x1f && u8[1] === 0x8b) { u8 = gunzip(u8); gz = true; }
    const fr = trpcFrame(u8);
    if (!fr) return null;

    const sp = scrubSplashFrame(u8);
    if (sp) return gz ? gzip(sp) : sp;

    /* 频道列表响应先走专用通道：命中强推专题就整体重写，没命中再走常规清理。
       这类响应通常较大，先用长度与 EditChannelListActivity 标记筛一遍，避免白跑一趟。 */
    if (u8.length > 4500 && holdsBytes(u8, fr.he, u8.length, CHAN_BTN) && holdsBytes(u8, 16, fr.he, CHAN_ACT)) {
      const swept = onChannelList(u8);
      if (swept) return gz ? gzip(swept) : swept;
    }

    indexMarkers(u8, fr.he, u8.length);
    const body = transform(u8, fr.he, u8.length);
    if (!body) return null;
    const out = concat([u8.subarray(0, fr.he), body]);
    put32(out, 4, out.length);
    return gz ? gzip(out) : out;
  }
  function onTrpcRequest(raw) {
    let u8 = raw, gz = false;
    if (u8[0] === 0x1f && u8[1] === 0x8b) { u8 = gunzip(u8); gz = true; }
    const fr = trpcFrame(u8);
    if (!fr) return null;
    const hd = parse(u8, fr.hs, fr.he), fn = hd && hd.find(x => x.f === 7 && x.w === 2);
    const func = fn ? ascii(u8, fn.vs, fn.e) : null;
    if (!func || BLOCK_FUNCS.indexOf(func) < 0) return null;
    const nb = utf8(func.slice(func.lastIndexOf("/") + 1)), out = u8.slice();
    for (let p = fr.hs; (p = find(out, nb, p, fr.he)) >= 0; p += nb.length) out[p] = out[p] === 0x58 ? 0x59 : 0x58;
    return gz ? gzip(out) : out;
  }

  /* ── 开屏：响应侧改写 ─────────────────────────────────────────────
     种类 1 = 预载排期（GetSplashPreload）：保留每一天的日期，但当天不挂任何素材和订单，
              顺手删掉缓存订单号（2.4），App 拿到后用这份空排期覆盖本地磁盘缓存；
     种类 2 = 实时选单（GetSplashRealtimePoll）：删掉主/备订单（2.5、2.6、2.7），保留追踪字段；
     种类 3 = 随心看激励挂件：整个 2 号字段清空（在所有 tRPC 帧与 pbaccess 裸 PB 中统一识别）。
     判断顺序：URL 路径 → 帧头里的方法名 → 正文特征串；都对不上就原样放行。 */
  function hasStr(b, s, e, str) { return e > s && find(b, utf8(str), s, e) >= 0; }
  function splashKind(b, hs, he, bs, be, path) {
    const tail = path ? path.slice(path.lastIndexOf("/") + 1) : "";
    if (tail === "GetSplashPreload" || hasStr(b, hs, he, "GetSplashPreload")) return 1;
    if (tail === "GetSplashRealtimePoll" || hasStr(b, hs, he, "GetSplashRealtimePoll")) return 2;
    if (be - bs > 200 && hasStr(b, bs, Math.min(be, bs + 6000), "ad_report_params") &&
        (hasStr(b, bs, be, "0-1440") || hasStr(b, bs, be, "#aid:"))) return 1;
    if (hasStr(b, bs, Math.min(be, bs + 1200), "lv_material_group=") &&
        (hasStr(b, bs, be, "AdOpenAppAction") || hasStr(b, bs, be, "pgdt.gtimg.cn") || hasStr(b, bs, be, "adsmind."))) return 2;
    if (hasStr(b, bs, be, "follow-heart/center.html") || hasStr(b, bs, be, "pendant_animation_frequency_exposure")) return 3;
    return 0;
  }
  // 北京时间的 YYYY-MM-DD，offset 为相对今天的天数
  function cnDate(offset) {
    return new Date(Date.now() + 8 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
  }
  // 生成 6 号字段：原排期里出现过的日期 + 昨天到往后 5 天，每天只剩一个日期字段
  function blankSchedule(b, l2) {
    const dates = [], mark = {};
    const keep = (d) => { if (d && !mark[d]) { mark[d] = 1; dates.push(d); } };
    const sched = l2.find(x => x.f === 6 && x.w === 2);
    const days = sched ? parse(b, sched.vs, sched.e) : null;
    for (const d of days || []) {
      if (d.f !== 1 || d.w !== 2) continue;
      const df = parse(b, d.vs, d.e), dt = df && df.find(z => z.f === 1 && z.w === 2);
      if (dt && dt.e - dt.vs <= 32) keep(ascii(b, dt.vs, dt.e));
    }
    for (let i = -1; i <= 5; i++) keep(cnDate(i));
    return lenField(6, concat(dates.map(d => lenField(1, lenField(1, utf8(d))))));
  }
  // 改写 bs..be 这段正文（顶层 2 号字段是真正的回包），返回新正文；不需要改时返回 null
  function scrubSplashBody(b, bs, be, kind) {
    const top = parse(b, bs, be);
    const box = top && top.find(x => x.f === 2 && x.w === 2);
    if (!box) return null;
    const l2 = kind === 3 ? null : parse(b, box.vs, box.e);
    let inner;
    if (!l2) {
      inner = new Uint8Array(0);
    } else if (kind === 1) {
      const rest = l2.filter(x => x.f !== 4 && x.f !== 6).map(x => b.subarray(x.s, x.e));
      inner = concat(rest.concat([blankSchedule(b, l2)]));
    } else {
      if (!l2.some(x => x.f >= 5 && x.f <= 7 && x.e > x.vs)) return null;
      inner = concat(l2.filter(x => x.f < 5 || x.f > 7).map(x => b.subarray(x.s, x.e)));
    }
    const edits = new Map();
    edits.set(box, lenField(2, inner));
    return rebuild(b, bs, be, top, edits);
  }
  // 0x09 0x30 帧（i.video / pbaccess 直出，或 iacc 信封里套着的）
  function scrubSplashFrame(u8) {
    const fr = trpcFrame(u8);
    if (!fr || u8.length < 60 || fr.he >= u8.length) return null;
    const kind = splashKind(u8, fr.hs, fr.he, fr.he, u8.length, "");
    if (!kind) return null;
    const body = scrubSplashBody(u8, fr.he, u8.length, kind);
    if (!body) return null;
    const out = concat([u8.subarray(0, fr.he), body]);
    put32(out, 4, out.length);
    return out;
  }
  // pbaccess 按路径直出的裸 PB：可能带一层外壳（顶层 2 号字段），也可能直接就是回包本体
  function scrubSplashRaw(u8, path) {
    const kind = splashKind(u8, 0, 0, 0, u8.length, path);
    if (!kind) return null;
    const top = parse(u8, 0, u8.length);
    if (!top) return kind === 1 ? null : new Uint8Array(0);
    const shelled = top.length <= 4 && top.some(x => x.f === 2 && x.w === 2) && !top.some(x => x.f === 6 && x.w === 2);
    if (shelled) return scrubSplashBody(u8, 0, u8.length, kind);
    const wrap = lenField(2, u8);
    const r = scrubSplashBody(wrap, 0, wrap.length, kind);
    if (!r) return null;
    const rt = parse(r, 0, r.length), box = rt && rt.find(x => x.f === 2 && x.w === 2);
    return box ? r.subarray(box.vs, box.e) : new Uint8Array(0);
  }
  function onPbAccess(raw, path) {
    let u8 = raw, gz = false;
    if (u8[0] === 0x1f && u8[1] === 0x8b) { u8 = gunzip(u8); gz = true; }
    if (trpcFrame(u8)) return onTrpcResponse(raw);
    let r = scrubSplashRaw(u8, path);
    if (!r && BLOCK_FUNCS.indexOf(path) >= 0) r = new Uint8Array(0);
    if (!r && u8.length >= 64) {
      indexMarkers(u8, 0, u8.length);
      r = transform(u8, 0, u8.length);
    }
    return r ? (gz ? gzip(r) : r) : null;
  }

  function jHead(b, p) {
    const c = b[p];
    let tag = c >> 4;
    const t = c & 15;
    p++;
    if (tag === 15) tag = b[p++];
    VP = p;
    return [tag, t];
  }
  function jInt(b, p) {
    const h = jHead(b, p);
    p = VP;
    let v;
    if (h[1] === 12) v = 0;
    else if (h[1] === 0) { v = (b[p] << 24) >> 24; p += 1; }
    else if (h[1] === 1) { v = ((b[p] << 24) >> 16) | b[p + 1]; p += 2; }
    else if (h[1] === 2) { v = u32(b, p) | 0; p += 4; }
    else if (h[1] === 3) { v = u32(b, p) * 4294967296 + u32(b, p + 4); p += 8; }
    else throw new Error("jce int");
    VP = p;
    return v;
  }
  function jSkip(b, p, t, e) {
    let q;
    switch (t) {
      case 0: q = p + 1; break;
      case 1: q = p + 2; break;
      case 2: case 4: q = p + 4; break;
      case 3: case 5: q = p + 8; break;
      case 6: q = p + 1 + b[p]; break;
      case 7: q = p + 4 + u32(b, p); break;
      case 8: case 9: {
        const n = jInt(b, p) * (t === 8 ? 2 : 1);
        q = VP;
        if (n < 0) throw new Error("jce count");
        for (let i = 0; i < n; i++) { const h = jHead(b, q); q = jSkip(b, VP, h[1], e); }
        break;
      }
      case 10: {
        q = p;
        for (;;) {
          const h = jHead(b, q);
          q = VP;
          if (h[1] === 11) break;
          q = jSkip(b, q, h[1], e);
        }
        break;
      }
      case 11: case 12: q = p; break;
      case 13: {
        jHead(b, p);
        const n = jInt(b, VP);
        q = VP + n;
        break;
      }
      default: throw new Error("jce type " + t);
    }
    if (q > e) throw new Error("jce overflow");
    return q;
  }
  function jFields(b, s, e) {
    const out = [];
    let p = s;
    while (p < e) {
      const h = jHead(b, p), vs = VP;
      if (h[1] === 11) throw new Error("jce end");
      const q = jSkip(b, vs, h[1], e);
      out.push({ tag: h[0], t: h[1], s: p, vs: vs, e: q });
      p = q;
    }
    if (p !== e) throw new Error("jce tail");
    return out;
  }
  function jHeadEnc(tag, t) { return tag < 15 ? [(tag << 4) | t] : [0xf0 | t, tag]; }
  function jIntEnc(tag, v) {
    if (v === 0) return new Uint8Array(jHeadEnc(tag, 12));
    if (v >= -128 && v <= 127) return new Uint8Array(jHeadEnc(tag, 0).concat([v & 255]));
    if (v >= -32768 && v <= 32767) return new Uint8Array(jHeadEnc(tag, 1).concat([(v >> 8) & 255, v & 255]));
    return new Uint8Array(jHeadEnc(tag, 2).concat([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]));
  }
  function jSimpleList(tag, d) { return concat([new Uint8Array(jHeadEnc(tag, 13).concat([0])), jIntEnc(0, d.length), d]); }
  function jStr(b, x) {
    if (x.t === 6) return ascii(b, x.vs + 1, x.e);
    if (x.t === 7) return ascii(b, x.vs + 4, x.e);
    return null;
  }
  function jRebuild(b, s, e, fields, edits) {
    const parts = [];
    let last = s, changed = false;
    for (const x of fields) {
      if (!edits.has(x)) continue;
      parts.push(b.subarray(last, x.s));
      const r = edits.get(x);
      if (r !== DROP) parts.push(r);
      last = x.e;
      changed = true;
    }
    if (!changed) return null;
    parts.push(b.subarray(last, e));
    return concat(parts);
  }
  function fixTeenConfig(b, s, e) {
    const fs = jFields(b, s, e);
    const code = fs.find(x => x.tag === 9);
    const sc = code ? jStr(b, code) : null;
    if (!sc || !/^[0-9A-F]{32,}$/.test(sc)) return null;
    const edits = new Map();
    for (const x of fs) {
      if (x.tag === 4 && x.t !== 12) edits.set(x, jIntEnc(4, 0));
      if ((x.tag === 6 || x.tag === 10) && x.t === 10) edits.set(x, DROP);
    }
    return jRebuild(b, s, e, fs, edits);
  }
  function fixPlayTips(b, s, e) {
    const fs = jFields(b, s, e), m = fs.find(x => x.tag === 1 && x.t === 8);
    if (!m) return null;
    const n = jInt(b, m.vs);
    let q = VP;
    const keep = [];
    let dropped = 0;
    for (let i = 0; i < n; i++) {
      const st = q;
      const hk = jHead(b, q), kvs = VP, ke = jSkip(b, kvs, hk[1], e);
      const key = jStr(b, { t: hk[1], vs: kvs, e: ke });
      const hv = jHead(b, ke), ve = jSkip(b, VP, hv[1], e);
      if (key === "4_operator_info") dropped++;
      else keep.push(b.subarray(st, ve));
      q = ve;
    }
    if (q !== m.e || !dropped) return null;
    const enc = concat([new Uint8Array(jHeadEnc(1, 8)), jIntEnc(0, keep.length)].concat(keep));
    const edits = new Map();
    edits.set(m, enc);
    return jRebuild(b, s, e, fs, edits);
  }
  function fixRollAds(b, s, e) {
    const fs = jFields(b, s, e), l = fs.find(x => x.tag === 2 && x.t === 9);
    if (!l || jInt(b, l.vs) <= 0 || find(b, utf8("livemsg"), l.vs, l.e) < 0) return null;
    const edits = new Map();
    edits.set(l, concat([new Uint8Array(jHeadEnc(2, 9)), jIntEnc(0, 0)]));
    return jRebuild(b, s, e, fs, edits);
  }
  function fixPauseAd(b, s, e) {
    const fs = jFields(b, s, e), w = fs.find(x => x.tag === 1 && x.t === 10);
    if (!w || b[w.e - 1] !== 0x0b) return null;
    const ws = jFields(b, w.vs, w.e - 1), l = ws.find(x => x.tag === 1 && x.t === 13);
    if (!l) return null;
    jHead(b, l.vs);
    const n = jInt(b, VP), ds = VP;
    if (ds + n !== l.e) return null;
    const inner = jFields(b, ds, l.e), list = inner.find(x => x.tag === 0 && x.t === 9);
    if (!list || jInt(b, list.vs) <= 0 || find(b, utf8("livemsg"), list.vs, list.e) < 0) return null;
    const le = new Map();
    le.set(l, jSimpleList(1, concat([new Uint8Array(jHeadEnc(0, 9)), jIntEnc(0, 0)])));
    const nw = concat([b.subarray(w.s, w.vs), jRebuild(b, w.vs, w.e - 1, ws, le), new Uint8Array([0x0b])]);
    const edits = new Map();
    edits.set(w, nw);
    return jRebuild(b, s, e, fs, edits);
  }
  function fixSplash(b, s, e) {
    if (find(b, utf8("ad_splash"), s, e) < 0 && find(b, utf8("SpaServerData"), s, e) < 0) return null;
    const fs = jFields(b, s, e), edits = new Map();
    for (const x of fs) {
      if ((x.tag === 2 || x.tag === 3 || x.tag === 4) && x.t === 9 && jInt(b, x.vs) > 0) edits.set(x, concat([new Uint8Array(jHeadEnc(x.tag, 9)), jIntEnc(0, 0)]));
    }
    return edits.size ? jRebuild(b, s, e, fs, edits) : null;
  }
  function jStrEnc(tag, bytes) {
    if (bytes.length < 256) return concat([new Uint8Array(jHeadEnc(tag, 6).concat([bytes.length])), bytes]);
    const len = new Uint8Array(4);
    put32(len, 0, bytes.length);
    return concat([new Uint8Array(jHeadEnc(tag, 7)), len, bytes]);
  }
  function jStrUtf8(b, f) {
    if (f.t === 6) return text(b, f.vs + 1, f.e);
    if (f.t === 7) return text(b, f.vs + 4, f.e);
    return null;
  }
  // QAD SDK 配置补丁表（JCE cmd=129513）：preloadTimeout/Interval 保留 15，避免阻断响应侧写入空排期来覆盖磁盘旧缓存
  const SDK_CONFIG_PATCHES = {
    splashConfig: {
      splashAdClose: true,
      disableLocalOrderSelection: true,
      coldLaunchAdTotalTimeoutIntervalMS: 0,
      hotLaunchAdTotalTimeoutIntervalMS: 0,
      splashRealtimePollTimeout: 0,
      hotSplashRealtimePollTimeout: 0,
      splashPreloadTimeout: 15,
      splashPreloadDelay: 0,
      splashPreloadInterval: 15,
      splashShakeFactorX: "999",
      splashShakeFactorY: "999",
      splashShakeFactorZ: "999",
      splashCpmMaxRetrytimes: 0,
      splashRealtimePollMaxRetryTimes: 0,
      splashPreloadRetryTimes: 0,
      enableLocalSelectionOptimize: false,
      isLocalOptimizing: false,
      isRealTimeLocalOptimizing: false,
      videoDownloadStrategy: 0,
      enableColdLaunchContinueSelectSpa: false,
      enableHotLaunchContinueSelectSpa: false,
      enableHotLaunchSplashAd: false,
      isLandscapeHotStartSplashOpen: false,
      enableParallelSelectLocalCPM: false,
      isRealtimeBestOrderEnable: false,
      enableNoCacheOnlineSelect: false,
      isSupportOnlineSelectCPD: false,
      isSupportMergeLongTermSplashAd: false,
      mergeLongTermSplashAdMaxSize: 0,
      enableSplashUseDiffvMindServer: false,
      isQuicNetworkFrame: false,
      splashQuicStrategy: 0
    },
    richMediaConfig: {
      splashRichAdTimeoutInterval: 0
    },
    pendantAdConfig: {
      openStatus: false,
      showTimesPerDay: 0,
      openPage: []
    },
    feedAdConfig: {
      enableFilterCachedFeedsAd: true,
      enableImmersiveAdFloatButton: false
    },
    focusAdConfig: {
      focusShakeFactorX: 999,
      focusShakeFactorY: 999,
      focusShakeFactorZ: 999
    },
    insideVideoAdConfig: {
      enableVideoCache: false,
      maxVideoCacheCount: 0,
      maxRewardAdCacheCount: 0,
      insideShakeFactorX: "999",
      insideShakeFactorY: "999",
      insideShakeFactorZ: "999"
    },
    wvpConfig: {
      enableLandingPagePreload: false
    },
    templateConfig: {
      enableSplashTemplate: false
    }
  };
  function mergeObj(target, patch) {
    let dirty = false;
    for (const k of Object.keys(patch)) {
      const want = patch[k];
      if (Array.isArray(want)) {
        if (!(Array.isArray(target[k]) && target[k].length === 0)) {
          target[k] = [];
          dirty = true;
        }
      } else if (target[k] !== want) {
        target[k] = want;
        dirty = true;
      }
    }
    return dirty;
  }
  function fixAdSdkConfig(b, s, e) {
    const fs = jFields(b, s, e);
    const cfg = fs.find(x => x.tag === 1 && (x.t === 6 || x.t === 7));
    if (!cfg) return null;
    const raw = jStrUtf8(b, cfg);
    if (!raw) return null;
    let doc;
    try { doc = JSON.parse(raw); } catch (x) { return null; }
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) return null;
    let dirty = false;
    for (const sec of Object.keys(SDK_CONFIG_PATCHES)) {
      const sub = doc[sec];
      if (sub && typeof sub === "object" && !Array.isArray(sub)) {
        if (mergeObj(sub, SDK_CONFIG_PATCHES[sec])) dirty = true;
      }
    }
    if (!dirty) return null;
    const edits = new Map();
    edits.set(cfg, jStrEnc(1, utf8(JSON.stringify(doc))));
    return jRebuild(b, s, e, fs, edits);
  }
  const JCE_HANDLERS = {
    [JCE_TEEN_CONFIG]: fixTeenConfig,
    [JCE_PLAY_TIPS]: fixPlayTips,
    [JCE_PAUSE_AD]: fixPauseAd,
    [JCE_SPLASH]: fixSplash,
    [JCE_AD_CONFIG]: fixAdSdkConfig
  };
  for (const rc of JCE_ROLL_ADS) JCE_HANDLERS[rc] = fixRollAds;
  function packIacc(raw, gzPos, innerBytes) {
    const head = raw.slice(0, gzPos);
    put32(head, gzPos - 4, innerBytes.length);
    const out = concat([head, gzip(innerBytes), new Uint8Array([0x03])]);
    put32(out, 1, out.length);
    return out;
  }
  function onJce(raw) {
    const b = raw, n = b.length;
    if (n < 100 || b[0] !== 0x13 || u32(b, 1) !== n || b[n - 1] !== 0x03) return null;
    const gz = find(b, new Uint8Array([0x1f, 0x8b, 0x08]), 60, Math.min(n, 140));
    if (gz < 4) return null;
    const inner = gunzip(b.subarray(gz, n - 1));
    const m = inner.length;
    if (u32(b, gz - 4) !== m || m < 18) return null;
    // 分支一：新版 QAdSDK 220269+ 在 iacc 0x13..0x03 信封里隧道承载的 tRPC 开屏帧（如 cmd=0x01626c）
    if (trpcFrame(inner)) {
      const next = scrubSplashFrame(inner);
      return next ? packIacc(b, gz, next) : null;
    }
    // 分支二：经典 0x26..0x28 JCE 信封
    const cmd = (b[8] << 16) | (b[9] << 8) | b[10];
    const fix = JCE_HANDLERS[cmd];
    if (!fix || inner[0] !== 0x26 || u32(inner, 1) !== m || inner[m - 1] !== 0x28) return null;
    const top = jFields(inner, 16, m - 1), body = top.find(x => x.tag === 1 && x.t === 13);
    if (!body) return null;
    jHead(inner, body.vs);
    const bl = jInt(inner, VP), bs = VP;
    if (bs + bl !== body.e) return null;
    const nb = fix(inner, bs, bs + bl);
    if (!nb) return null;
    const ni = concat([inner.subarray(0, body.s), jSimpleList(1, nb), inner.subarray(body.e, m)]);
    put32(ni, 1, ni.length);
    return packIacc(b, gz, ni);
  }

  function patchNoQuic(js) {
    let o;
    try { o = JSON.parse(js); } catch (x) { return null; }
    const q = o && o.quic;
    if (!q || typeof q !== "object" || (q.enabled === false && q.allPbReqEnabled === false && q.allJceReqEnabled === false)) return null;
    q.enabled = false;
    q.allPbReqEnabled = false;
    q.allJceReqEnabled = false;
    return JSON.stringify(o);
  }
  function patchNoPreResolve(js) {
    let o;
    try { o = JSON.parse(js); } catch (x) { return null; }
    if (!o || typeof o !== "object" || Array.isArray(o) || (o.enablePreResolve === false && o.enableNac === false && o.enableHdns === false)) return null;
    o.enablePreResolve = false;
    o.enableNac = false;
    o.enableHdns = false;
    return JSON.stringify(o);
  }
  const AB_JSON_PATCHES = {
    ios_nx_netframework_compatible: patchNoQuic,
    ios_nx_netframework_compatible_bbtf: patchNoQuic,
    network_resolve_config: patchNoPreResolve
  };
  // GetTabRemoteConfig 明文键值覆写：关掉开屏超时、Mosaic 互动引擎、QUIC 裸 IP 缓存与摇一摇灵敏度
  const AB_LITERAL_VALS = {
    iqad_splash_cold_launch_total_timeout_interval_ms: "0",
    iqad_splash_hot_launch_total_timeout_interval_ms: "0",
    iqad_splash_real_time_pull_cold_hold_time: "0",
    iqad_splash_real_time_pull_hot_hold_time: "0",
    iqad_splash_local_logic_cold_reserve_time: "0",
    iqad_splash_local_logic_hot_reserve_time: "0",
    iqad_splash_enable_mosaic_engine: "0",
    iqad_splash_dynamic_native_render_template_id_list: '{"cold":[],"hot":[]}',
    iqad_splash_out_launch_from_match_rules: "[]",
    iqad_splash_pip_hot_splash_config: '{"forbid_pip_hot_splash":1,"min_background_time":99999999}',
    iqad_splash_best_order_download: "0",
    iqad_splash_longterm_order_max_size_normal: "0",
    iqad_splash_longterm_order_max_size_lower: "0",
    iqad_common_try_to_use_quic: "0",
    iqad_splash_enable_save_quic_cert: "0",
    iqad_splash_quic_default_ip: "",
    iqad_splash_quic_connect_timeout: "0",
    iqad_splash_quic_total_timeout: "0",
    iqad_splash_quic_idle_timeout: "0",
    iqad_common_can_use_quic_with_302_redirect_domains: "[]",
    iqad_common_can_use_quic_without_302_redirect_domains: "[]",
    qad_feed_focus_shake_factor_config: '{"shakeFactorX":999,"shakeFactorY":999,"shakeFactorZ":999}',
    iqad_feed_immersive_pendant_show_times_per_day: "0",
    iqad_feed_immersive_pendant_open_page: "[]"
  };
  function replaceAbValue(u8, entry, ef, valField, vf, jField, nextStr) {
    const nextBytes = utf8(nextStr);
    let nextVal;
    if (jField && vf) {
      const vm = new Map();
      vm.set(jField, lenField(1, nextBytes));
      nextVal = rebuild(u8, valField.vs, valField.e, vf, vm);
    } else {
      nextVal = concat([lenField(1, nextBytes), u8.subarray(valField.vs, valField.e)]);
    }
    const em = new Map();
    em.set(valField, lenField(2, nextVal));
    return lenField(3, rebuild(u8, entry.vs, entry.e, ef, em));
  }
  function onAbConfig(raw) {
    let u8 = raw, gz = false;
    if (u8[0] === 0x1f && u8[1] === 0x8b) { u8 = gunzip(u8); gz = true; }
    const top = parse(u8, 0, u8.length);
    if (!top) return null;
    const edits = new Map();
    for (const x of top) {
      if (x.f !== 3 || x.w !== 2) continue;
      const ef = parse(u8, x.vs, x.e);
      const k = ef && ef.find(z => z.f === 1 && z.w === 2);
      const v = ef && ef.find(z => z.f === 2 && z.w === 2);
      const key = k && v ? ascii(u8, k.vs, k.e) : null;
      if (!key) continue;
      const patchFn = Object.prototype.hasOwnProperty.call(AB_JSON_PATCHES, key) ? AB_JSON_PATCHES[key] : null;
      const hasLiteral = !patchFn && Object.prototype.hasOwnProperty.call(AB_LITERAL_VALS, key);
      if (!patchFn && !hasLiteral) continue;
      const vf = parse(u8, v.vs, v.e);
      const j = vf && vf.find(z => z.f === 1 && z.w === 2);
      if (patchFn) {
        if (!j) continue;
        const js = text(u8, j.vs, j.e);
        const nextJs = js ? patchFn(js) : null;
        if (nextJs) edits.set(x, replaceAbValue(u8, x, ef, v, vf, j, nextJs));
      } else {
        const want = AB_LITERAL_VALS[key];
        const cur = j ? text(u8, j.vs, j.e) : null;
        if (cur !== want) edits.set(x, replaceAbValue(u8, x, ef, v, vf, j, want));
      }
    }
    const out = rebuild(u8, 0, u8.length, top, edits);
    if (!out) return null;
    return gz ? gzip(out) : out;
  }

  // GetTabToggle 布尔枚举开关（2=开启，1=关闭）
  function varintField(f, v) { return concat([ev(f * 8), ev(v)]); }
  const AB_TOGGLE_STATES = {
    iqad_splash_forbid_splash: 2,
    iqad_common_enable_clean_ad_cache: 2,
    iqad_splash_use_pb_request: 1,
    iqad_splash_pb_request_force_quic: 1,
    iqad_splash_pb_quic_use_cached_ip: 1,
    iqad_splash_use_pb_quic_default_ip: 1,
    iqad_splash_enable_quic_preconnect: 1,
    iqad_common_delay_cgi_quic_register_after_splash: 1,
    iqad_splash_enable_use_mosaic_custom_player: 1,
    iqad_splash_enable_preload_splash_container_view: 1,
    iqad_splash_enable_pre_set_splash_window_level: 1,
    iqad_splash_hot_splash_show_when_enter_foreground: 1,
    iqad_reward_enable_show_pendant_in_immersive_list: 1,
    iqad_feed_detail_page_enable_kmm_ad: 1,
    iqad_feed_detail_page_enable_kmm_pad_ad: 1
  };
  function makeToggleRecord(keyBytes, state) {
    const inner = concat([lenField(1, keyBytes), varintField(2, state), varintField(4, 48)]);
    return lenField(3, concat([lenField(1, keyBytes), lenField(2, inner)]));
  }
  function onAbToggle(raw) {
    let u8 = raw, gz = false;
    if (u8[0] === 0x1f && u8[1] === 0x8b) { u8 = gunzip(u8); gz = true; }
    if (!hasStr(u8, 0, u8.length, "iqad_")) return null;
    const top = parse(u8, 0, u8.length);
    if (!top || !top.some(x => x.f === 1 && x.w === 0 && x.v === 100)) return null;
    const edits = new Map();
    let hasForbid = false;
    for (const x of top) {
      if (x.f !== 3 || x.w !== 2) continue;
      const ef = parse(u8, x.vs, x.e);
      const k = ef && ef.find(z => z.f === 1 && z.w === 2);
      const v = ef && ef.find(z => z.f === 2 && z.w === 2);
      const key = k && v ? ascii(u8, k.vs, k.e) : null;
      if (!key || !Object.prototype.hasOwnProperty.call(AB_TOGGLE_STATES, key)) continue;
      if (key === "iqad_splash_forbid_splash") hasForbid = true;
      const state = AB_TOGGLE_STATES[key];
      const vf = parse(u8, v.vs, v.e);
      const curState = vf && vf.find(z => z.f === 2 && z.w === 0);
      const extra = vf && vf.find(z => z.f === 3 && z.w === 2);
      if (curState && curState.v === state && !extra) continue;
      edits.set(x, makeToggleRecord(u8.subarray(k.vs, k.e), state));
    }
    let out = rebuild(u8, 0, u8.length, top, edits);
    if (!hasForbid) {
      out = concat([out || u8, makeToggleRecord(utf8("iqad_splash_forbid_splash"), 2)]);
    }
    return out ? (gz ? gzip(out) : out) : null;
  }

  function headerVal(headers, name) {
    if (!headers || typeof headers !== "object") return "";
    const target = name.toLowerCase();
    for (const k of Object.keys(headers)) {
      if (k.toLowerCase() === target) return String(headers[k] || "");
    }
    return "";
  }
  function main() {
    const url = ($request && $request.url) || "";
    const host = (url.split("/")[2] || "").split(":")[0];
    const path = url.replace(/^https?:\/\/[^/?#]+/, "").split(/[?#]/)[0] || "/";
    const isPbHost = host === "pbaccess.video.qq.com" || host === "tpbaccess.video.qq.com";
    const isResp = typeof $response !== "undefined" && $response !== null;
    try {
      if (!isResp) {
        const b = (host === "i.video.qq.com" || isPbHost) ? toU8($request.body) : null;
        const r = b && b.length ? onTrpcRequest(b) : null;
        $done(r ? { body: r } : {});
        return;
      }
      if (host === "rdelivery.qq.com") {
        const s = typeof $response.body === "string" ? $response.body : "";
        const o = /"tab_gray"\s*:\s*true/.test(s) ? s.replace(/("tab_gray"\s*:\s*)true/, "$1false") : null;
        $done(o ? { body: o } : {});
        return;
      }
      const b = toU8($response.body);
      let r = null;
      if (b && b.length) {
        if (host === "i.video.qq.com") r = onTrpcResponse(b);
        else if (isPbHost) r = onPbAccess(b, path);
        else if (host === "iacc.qq.com") r = onJce(b);
        else if (host === "config.ab.qq.com") {
          const ua = headerVal($request && $request.headers, "user-agent");
          if (!ua || /live4iphone|qqlive/i.test(ua)) {
            if (path.endsWith("/tab/GetTabRemoteConfig")) r = onAbConfig(b);
            else if (path.endsWith("/tab/GetTabToggle")) r = onAbToggle(b);
          }
        }
      }
      $done(r ? { body: r } : {});
    } catch (e) {
      console.log("txvideo-ad-clean: " + e);
      $done({});
    }
  }
  main();
})();
