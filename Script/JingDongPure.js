/**
 * JingDongPure.js — Rule-Hub 京东与京东外卖 Stash 原生净化脚本
 * 作者：your98k（https://github.com/your98k/Rule-Hub）
 * 说明：纯 Stash 原生运行时原创实现，涵盖：
 *   1. Stash 原生参数与 App 内 H5 设置面板的双向持久化同步
 *   2. basicConfig / wareBusiness / asyncWare 原位词法切片改写（低内存占用）
 *   3. 京东与京东外卖全场景网关 JSON 净化及 SSR 活动页样式无损隐藏
 */
(function () {
  'use strict';

  const STORAGE_PREFS = 'RuleHub.JdPure.Prefs.v1';
  const STORAGE_STASH_ARGS = 'RuleHub.JdPure.StashArgs.v1';
  const STORAGE_TEJIA_CHANNELS = 'RuleHub.JdPure.TejiaChannels.v1';

  const PANEL_BASE_URL = 'https://pro.m.jd.com/rulehub-jd-panel';
  const SETTINGS_ENTRY_FID = 'rulehubJdPurePanel';
  const H5_STYLE_TAG_ID = 'rulehub-jd-h5-style';

  const H5_SHOP_TOKEN = '3qiRpDyYgnnYFbuzuTatBgbKdtFr';
  const H5_NEW_TOKEN = '3ejBfFZtaQMQ4RYpBxHekmm9vyrs';

  const DROP_RESPONSE_HEADERS = new Set([
    'content-length',
    'content-encoding',
    'transfer-encoding',
    'connection',
    'etag',
    'digest',
    'content-md5',
  ]);

  const DEFAULT_PREFS = {
    show_inapp_panel: true,
    clean_jd_ads: true,
    top_keep_tejia: true,
    top_keep_new: false,
    keep_wallet: false,
    ms_keep_top_grid: false,
    ms_keep_subsidy: false,
    jd_live_layer: true,
    jd_splash_clean: true,
  };

  const PANEL_GROUPS = [
    {
      label: '首页顶栏',
      items: [
        { key: 'top_keep_tejia', title: '保留「特价」标签页', desc: '关闭后从首页顶栏移除特价频道入口' },
        { key: 'top_keep_new', title: '保留「新品」标签页', desc: '开启后在首页顶栏显示新品频道入口' },
      ],
    },
    {
      label: '我的与秒送',
      items: [
        { key: 'keep_wallet', title: '「我的」页保留钱包栏', desc: '保留京东与京东外卖我的页的白条、金条、银行卡与钱包模块' },
        { key: 'ms_keep_top_grid', title: '秒送保留顶部两排按钮', desc: '保留京东 App 秒送页顶部快捷图标与运营横条，不影响京东外卖 App' },
        { key: 'ms_keep_subsidy', title: '秒送保留「超级补贴」楼层', desc: '保留京东 App 秒送页超级补贴商品楼层，不影响京东外卖 App' },
      ],
    },
    {
      label: '开屏、直播与总控',
      items: [
        { key: 'jd_splash_clean', title: '剥离启动页开屏广告素材', desc: '接管 basicConfig 广告核心降级与防绕行云控，清空开屏图文/视频素材并将冷却周期拉长至极大值' },
        { key: 'jd_live_layer', title: '隐藏商品页直播讲解挂件', desc: '原位剔除带「直播讲解」字样的 liveInfo 节点' },
        { key: 'clean_jd_ads', title: '启用核心接口响应净化', desc: '关闭后仅保留独立开关对应的最小处理，其余接口原样放行' },
      ],
    },
  ];

  const PANEL_SWITCH_KEYS = [];
  for (let gi = 0; gi < PANEL_GROUPS.length; gi += 1) {
    const list = PANEL_GROUPS[gi].items;
    for (let ii = 0; ii < list.length; ii += 1) {
      PANEL_SWITCH_KEYS.push(list[ii].key);
    }
  }
  const ALL_PREF_KEYS = Object.keys(DEFAULT_PREFS);

  const BASIC_CONFIG_SECTIONS = new Set([
    'JDHttpToolKit',
    'JDFoundationConfig',
    'JDReact',
    'JDCart',
    'JDSearch',
    'JDUniformRecommend',
    'JDMyJd',
    'JDPersonalTN',
    'JDMessage',
    'JDXView',
    'JDCronet',
    'JDAdsCore',
    'JDAD',
    'JDDetentionShow',
  ]);

  const SPONSORED_HOST_RE = /(?:jzt|img-x|c-nfa|cm|bdsp(?:-x)?|dsp-x)\.jd\.com|ad\.3\.cn/i;
  const SPONSORED_ID_RE = /^(?:recommend_surveyPositive|recommend_surveyProfile|recommend_JDUR_interactive|recommend_ad_\w+)$/i;
  const WALLET_FLOOR_IDS = new Set([
    'simpleCardFloorTN',
    'simpleCardFloor_v26',
    'threeInOneFloor',
    'threeInOneFloor_v26',
    'jdmine_threeInOneFloor_v26',
    'newWalletIdFloor',
    'walletFloor',
    'walletFloor_v26',
  ]);
  const WALLET_TPL_RE = /(?:threeInOneFloor|simpleCardFloor|walletFloor)/i;
  const FEED_BANNER_CODE_RE = /^HourlyGo_(?:CMS_Banner|Retail_Hot_Products\w*)$/;
  const LIVE_EXPLAIN_RE = /直播讲解|\\u76f4\\u64ad\\u8bb2\\u89e3/i;

  const HOME_DROP_FLOOR_TYPES = new Set([
    'hybrid',
    'dynamicIcon',
    'bottomXview',
    'float',
    'photoCeiling',
    'ruleFloat',
    'searchIcon',
    'topRotate',
    'tabBarAtmosphere',
    'xview',
    'popWindow',
    'appcenter',
    'kingkong',
    'categoryTab',
    'category',
    'subTab',
    'navTab',
    'topTab',
    'headTab',
    'multiTab',
  ]);

  const HOME_DROP_TOP_KEYS = [
    'promotionTabs',
    'calender',
    'floatLayer',
    'topBgImgBig',
    'pullDownFloor',
    'skinConfig',
    'searchIcon',
  ];

  const MINE_DROP_FLOOR_IDS = new Set([
    'bigSaleFloor',
    'conciseBigSaleFloor',
    'conciseBigSaleTNFloor',
    'conciseBigSaleFloorTNLarge',
    'newBigSaleFloor',
    'newBigSaleFloorTN',
    'behaviorFloor',
    'behaviorFloor_v26',
    'jdmine_behavior_move',
    'buyOften',
    'marketTNFloor',
    'newAttentionCard',
    'newStyleAttentionCard',
    'wmAttentionTN',
    'elder_attention',
    'newsFloor',
    'noticeFloor',
    'plusFloor',
    'recommendfloor',
    'recommendFloor',
    'recommendFloorTN',
    'iconToolFloor',
    'joyFloor',
    'gameFloor',
    'loanFloor',
    'financeFloor',
    'actionTNFloor',
  ]);

  const MINE_DROP_DATA_KEYS = [
    'commonPopup',
    'commonPopup_dynamic',
    'floatLayer',
    'equityTips',
    'equityWindows',
    'equityFloatLayer',
    'page_tips',
    'page_windows',
    'vpage_windows',
    'freqCardInfoList',
    'lottieFatigue',
    'lottieFatigueInfo',
    'sidebarXview',
    'dialogXview',
    'tipsXview',
    'newPlusBlackCard',
    'plusBlackCard',
    'studentCard',
    'titleBarIconBubble',
    'titleBarIconBubbleHeadGp',
    'serviceStripInfo',
  ];

  const MINE_DROP_TN_KEYS = [
    'bigSaleFloor',
    'newBigSaleFloor',
    'conciseBigSaleFloor',
    'cardList',
    'cardListStatic',
    'giftInfo',
    'lottieList',
    'lottieFatigue',
    'redDotList',
    'bannerList',
    'tipsInfo',
    'newsInfo',
    'concisePlusInfo',
  ];

  const MINE_DROP_ROOT_KEYS = [
    'titleBarIconBubble',
    'titleBarIconBubbleHeadGp',
    'equityTips',
    'equityWindows',
    'equityFloatLayer',
  ];

  const ORDER_DROP_FLOOR_IDS = new Set([
    'bannerFloor',
    'bpDynamicFloor',
    'plusFloor',
    'recommendfloor',
    'recommendFloor',
    'order_detail_plant_grass',
    'plantGrassFloor',
    'waimaiRecFloor',
  ]);

  const DELIVER_DROP_FLOOR_IDS = new Set([
    'banner',
    'jdDeliveryBanner',
    'recommendfloor',
    'recommendFloor',
    'order_detail_plant_grass',
    'plantGrassFloor',
  ]);

  const PAY_FINISH_DROP_IDS = new Set([
    'pay_finish_waimai_rec_floor',
    'pay_finish_plus_prize_floor',
    'pay_finish_three_gift_floor',
    'pay_finish_pull_weed_floor',
    'pay_finish_nine_box_floor',
    'pay_finish_compress_nineBox_floor',
    'pay_finish_channel_flow_floor',
    'pay_finish_share_growth_floor',
    'recommendfloor',
    'recommendFloor',
    'bannerFloor',
  ]);

  const NEW_CUSTOMER_HB_DROP_KEYS = [
    'popAlertInfo',
    'popSignInfo',
    'flipDownInfo',
    'layerConfigInfo',
    'layerGoldCoinCapsuleInfo',
    'newCustomerSignPopInfo',
    'popTipInfo',
    'guideDto',
    'interactiveInfoParam',
  ];

  const FAST_SKIP_PATTERNS = {
    queryWechatDomainActivity_jsf: /bubbleTextContent/,
    hotSearchTerms: /"rankName"/,
    hours_feeds_page: /CMS_Banner|Retail_Hot_Products/,
  };

  /* ── 通用基础工具与单次 $done 保护 ────────────────────────────────────── */
  let doneSettled = false;

  function finishOnce(result) {
    if (doneSettled) return;
    doneSettled = true;
    $done(result === undefined ? {} : result);
  }

  function replyLocal(status, contentType, body) {
    finishOnce({
      response: {
        status: status,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'no-store',
        },
        body: body,
      },
    });
  }

  function replyPatchedBody(originalText, nextText) {
    if (typeof nextText !== 'string' || nextText === originalText) {
      finishOnce({});
      return;
    }
    const headers = {};
    const srcHeaders = ($response && $response.headers) || {};
    const names = Object.keys(srcHeaders);
    for (let i = 0; i < names.length; i += 1) {
      const name = names[i];
      if (!DROP_RESPONSE_HEADERS.has(name.toLowerCase())) {
        headers[name] = srcHeaders[name];
      }
    }
    finishOnce({ body: nextText, headers: headers });
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function toBool(raw, fallback) {
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'number') return raw !== 0;
    if (typeof raw === 'string') {
      const token = raw.trim().toLowerCase();
      if (token === 'true' || token === '1' || token === 'yes' || token === 'on') return true;
      if (token === 'false' || token === '0' || token === 'no' || token === 'off') return false;
    }
    return fallback;
  }

  function getHeaderIgnoreCase(headers, targetName) {
    if (!isPlainObject(headers)) return '';
    const lower = targetName.toLowerCase();
    const keys = Object.keys(headers);
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i].toLowerCase() === lower) {
        return headers[keys[i]] == null ? '' : String(headers[keys[i]]);
      }
    }
    return '';
  }

  function parseQueryMap(url) {
    const out = {};
    const qPos = url.indexOf('?');
    if (qPos < 0) return out;
    const hPos = url.indexOf('#', qPos);
    const query = hPos >= 0 ? url.slice(qPos + 1, hPos) : url.slice(qPos + 1);
    if (!query) return out;
    const pairs = query.split('&');
    for (let i = 0; i < pairs.length; i += 1) {
      const seg = pairs[i];
      if (!seg) continue;
      const eq = seg.indexOf('=');
      const rawKey = eq >= 0 ? seg.slice(0, eq) : seg;
      const rawVal = eq >= 0 ? seg.slice(eq + 1) : '';
      try {
        out[decodeURIComponent(rawKey.replace(/\+/g, ' '))] = decodeURIComponent(
          rawVal.replace(/\+/g, ' ')
        );
      } catch (_) {
        out[rawKey] = rawVal;
      }
    }
    return out;
  }

  function extractFunctionId(url) {
    const matched = url.match(/[?&]functionId=([^&#]+)/);
    if (!matched) return '';
    try {
      return decodeURIComponent(matched[1]);
    } catch (_) {
      return matched[1];
    }
  }

  function removeKeys(target, keys) {
    if (!isPlainObject(target)) return false;
    let mutated = false;
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (Object.prototype.hasOwnProperty.call(target, key)) {
        delete target[key];
        mutated = true;
      }
    }
    return mutated;
  }

  function filterArrayField(target, field, predicate) {
    if (!isPlainObject(target) || !Array.isArray(target[field])) return false;
    const list = target[field];
    const next = list.filter(predicate);
    if (next.length === list.length) return false;
    target[field] = next;
    return true;
  }

  function readStorageJson(key) {
    try {
      const raw = $persistentStore.read(key);
      if (typeof raw !== 'string' || !raw) return null;
      const parsed = JSON.parse(raw);
      return isPlainObject(parsed) ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function writeStorageJson(key, obj) {
    try {
      return $persistentStore.write(JSON.stringify(obj), key) === true;
    } catch (_) {
      return false;
    }
  }

  function readTejiaChannelSet() {
    const set = new Set(['ttt49']);
    try {
      const raw = $persistentStore.read(STORAGE_TEJIA_CHANNELS);
      if (typeof raw === 'string' && raw) {
        const items = raw.split(',');
        for (let i = 0; i < items.length; i += 1) {
          const ch = items[i].trim();
          if (ch) set.add(ch);
        }
      }
    } catch (_) {}
    return set;
  }

  function rememberTejiaChannel(channel) {
    if (!channel || !/^[A-Za-z0-9_]+$/.test(channel)) return;
    const current = readTejiaChannelSet();
    if (current.has(channel)) return;
    current.add(channel);
    try {
      $persistentStore.write(Array.from(current).join(','), STORAGE_TEJIA_CHANNELS);
    } catch (_) {}
  }

  function isTejiaChannelDoc(doc) {
    const cp = doc && doc.channelPoint;
    if (!isPlainObject(cp) || !cp.babelChannel) return false;
    return readTejiaChannelSet().has(String(cp.babelChannel));
  }

  function isSponsoredCard(item) {
    if (!isPlainObject(item)) return false;
    if (
      item.isAd === 1 ||
      item.isAd === true ||
      item.isAd === '1' ||
      item.adFlag === 1 ||
      item.adFlag === true ||
      item.adFlag === '1'
    ) {
      return true;
    }
    if (item.ad_info || item.advertInfo || item.adInfo || item.adSource) {
      return true;
    }
    if (typeof item.clickUrl === 'string' && SPONSORED_HOST_RE.test(item.clickUrl)) {
      return true;
    }
    const idToken = String(
      item.templateId || item.mId || item.refId || item.floorType || item.moduleId || ''
    );
    return SPONSORED_ID_RE.test(idToken);
  }

  function isWalletFloorNode(floor) {
    if (!isPlainObject(floor)) return false;
    if (WALLET_FLOOR_IDS.has(String(floor.mId || '')) || WALLET_FLOOR_IDS.has(String(floor.refId || ''))) {
      return true;
    }
    const tc = (isPlainObject(floor.data) && isPlainObject(floor.data.tnConfig) && floor.data.tnConfig) ||
      (isPlainObject(floor.tnConfig) && floor.tnConfig) ||
      null;
    if (tc) {
      if (WALLET_TPL_RE.test(String(tc.templateId || '')) || WALLET_TPL_RE.test(String(tc.url || ''))) {
        return true;
      }
    }
    return false;
  }

  function isFeedInsertItem(entry) {
    if (!entry) return true;
    const code = String((entry.tnConfigVO && entry.tnConfigVO.businessCode) || '');
    return FEED_BANNER_CODE_RE.test(code);
  }

  /* ── 双向配置同步管理器（Stash 参数 ↔ App 内面板） ────────────────────── */
  function parseIncomingStashArgs() {
    const parsedOut = {};
    if (typeof $argument !== 'string' || !$argument.trim()) return parsedOut;
    let obj;
    try {
      obj = JSON.parse($argument.trim());
    } catch (_) {
      return parsedOut;
    }
    if (!isPlainObject(obj)) return parsedOut;
    for (let i = 0; i < ALL_PREF_KEYS.length; i += 1) {
      const k = ALL_PREF_KEYS[i];
      if (Object.prototype.hasOwnProperty.call(obj, k)) {
        parsedOut[k] = toBool(obj[k], DEFAULT_PREFS[k]);
      }
    }
    return parsedOut;
  }

  const PreferenceStore = {
    resolve() {
      const incoming = parseIncomingStashArgs();
      const prevArgs = readStorageJson(STORAGE_STASH_ARGS) || {};
      const storedPrefs = readStorageJson(STORAGE_PREFS) || {};

      const nextArgs = Object.assign({}, prevArgs);
      const nextPrefs = Object.assign({}, storedPrefs);
      let argsDirty = false;
      let prefsDirty = false;

      const incomingKeys = Object.keys(incoming);
      for (let i = 0; i < incomingKeys.length; i += 1) {
        const k = incomingKeys[i];
        const val = incoming[k];
        if (Object.prototype.hasOwnProperty.call(prevArgs, k)) {
          if (prevArgs[k] !== val) {
            nextArgs[k] = val;
            nextPrefs[k] = val;
            argsDirty = true;
            prefsDirty = true;
          }
        } else {
          nextArgs[k] = val;
          argsDirty = true;
        }
      }

      if (argsDirty) writeStorageJson(STORAGE_STASH_ARGS, nextArgs);
      if (prefsDirty) writeStorageJson(STORAGE_PREFS, nextPrefs);

      const effective = {};
      for (let i = 0; i < ALL_PREF_KEYS.length; i += 1) {
        const k = ALL_PREF_KEYS[i];
        if (Object.prototype.hasOwnProperty.call(nextPrefs, k)) {
          effective[k] = toBool(nextPrefs[k], DEFAULT_PREFS[k]);
        } else if (Object.prototype.hasOwnProperty.call(incoming, k)) {
          effective[k] = incoming[k];
        } else {
          effective[k] = DEFAULT_PREFS[k];
        }
      }

      const hasPanelOverride = PANEL_SWITCH_KEYS.some((k) =>
        Object.prototype.hasOwnProperty.call(nextPrefs, k)
      );
      return { prefs: effective, hasPanelOverride: hasPanelOverride };
    },

    saveFromPanel(partialMap) {
      const currentState = this.resolve();
      const storedPrefs = readStorageJson(STORAGE_PREFS) || {};
      const applied = {};
      let count = 0;

      for (let i = 0; i < PANEL_SWITCH_KEYS.length; i += 1) {
        const k = PANEL_SWITCH_KEYS[i];
        if (Object.prototype.hasOwnProperty.call(partialMap, k)) {
          const v = toBool(partialMap[k], DEFAULT_PREFS[k]);
          storedPrefs[k] = v;
          currentState.prefs[k] = v;
          applied[k] = v;
          count += 1;
        }
      }

      if (count === 0) return { ok: false, prefs: currentState.prefs };
      const wrote = writeStorageJson(STORAGE_PREFS, storedPrefs);
      if (!wrote) return { ok: false, prefs: currentState.prefs };

      const verified = readStorageJson(STORAGE_PREFS);
      const matched =
        !!verified &&
        Object.keys(applied).every((k) => toBool(verified[k], null) === applied[k]);
      return { ok: matched, prefs: currentState.prefs };
    },

    resetToStash() {
      const incoming = parseIncomingStashArgs();
      writeStorageJson(STORAGE_PREFS, {});
      writeStorageJson(STORAGE_STASH_ARGS, incoming);
      const effective = Object.assign({}, DEFAULT_PREFS);
      const keys = Object.keys(incoming);
      for (let i = 0; i < keys.length; i += 1) {
        effective[keys[i]] = incoming[keys[i]];
      }
      return effective;
    },
  };

  /* ── 原创 App 内 H5 开关面板 ──────────────────────────────────────────── */
  function buildPanelHtml(prefs, hasPanelOverride) {
    const groupsJson = JSON.stringify(PANEL_GROUPS).replace(/</g, '\\u003c');
    const prefsJson = JSON.stringify(prefs).replace(/</g, '\\u003c');
    const badgeText = hasPanelOverride ? '面板自定义' : '跟随 Stash 参数';

    return (
      '<!doctype html>' +
      '<html lang="zh-CN">' +
      '<head>' +
      '<meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">' +
      '<meta name="color-scheme" content="light dark">' +
      '<title>去广告设置</title>' +
      '<style>' +
      ':root{' +
      '--bg:#f4f5f7;--card:#ffffff;--ink:#16171a;--muted:#6d727e;--line:rgba(22,23,26,.09);' +
      '--brand:#e1251b;--brand-soft:rgba(225,37,27,.10);--track:#d3d7e0;--btn-alt:#eceef2;' +
      '--toast-bg:rgba(22,23,26,.92);--toast-ink:#f8f9fb;' +
      '}' +
      '@media(prefers-color-scheme:dark){:root{' +
      '--bg:#0b0c0f;--card:#17191f;--ink:#f2f4f7;--muted:#989fae;--line:rgba(255,255,255,.09);' +
      '--brand:#ff4d42;--brand-soft:rgba(255,77,66,.18);--track:#343844;--btn-alt:#242731;' +
      '--toast-bg:rgba(46,50,60,.95);--toast-ink:#f5f7fa;' +
      '}}' +
      '*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}' +
      'html,body{margin:0;padding:0;background:var(--bg);color:var(--ink);' +
      'font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC",sans-serif;' +
      '-webkit-font-smoothing:antialiased}' +
      '.wrap{max-width:640px;margin:0 auto;padding:16px 16px calc(110px + env(safe-area-inset-bottom))}' +
      '.hero{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px}' +
      '.hero h1{margin:0;font-size:21px;font-weight:700;letter-spacing:-.2px}' +
      '.hero p{margin:4px 0 0;font-size:13px;color:var(--muted)}' +
      '.pill{flex:none;padding:5px 10px;border-radius:999px;background:var(--brand-soft);' +
      'color:var(--brand);font-size:12px;font-weight:600;white-space:nowrap}' +
      '.group-title{margin:16px 4px 8px;font-size:12px;font-weight:600;color:var(--muted);letter-spacing:.3px}' +
      '.card{background:var(--card);border-radius:14px;overflow:hidden;border:.5px solid var(--line)}' +
      '.row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:13px 15px;' +
      'border-top:.5px solid var(--line)}' +
      '.row:first-child{border-top:0}' +
      '.row-title{font-size:15px;font-weight:500;line-height:1.3}' +
      '.row-desc{margin-top:3px;font-size:12px;line-height:1.45;color:var(--muted)}' +
      '.toggle{position:relative;flex:none;width:48px;height:28px;display:inline-block}' +
      '.toggle input{opacity:0;width:0;height:0;position:absolute}' +
      '.toggle span{position:absolute;inset:0;border-radius:999px;background:var(--track);transition:background .18s}' +
      '.toggle span::after{content:"";position:absolute;left:2px;top:2px;width:24px;height:24px;' +
      'border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.22);transition:transform .18s}' +
      '.toggle input:checked+span{background:var(--brand)}' +
      '.toggle input:checked+span::after{transform:translateX(20px)}' +
      '.tips{margin:16px 4px 0;font-size:12px;line-height:1.6;color:var(--muted)}' +
      '.tips a{color:var(--brand);text-decoration:none}' +
      '.footer-bar{position:fixed;left:0;right:0;bottom:0;z-index:20;' +
      'padding:10px 16px calc(12px + env(safe-area-inset-bottom));' +
      'background:color-mix(in srgb,var(--bg) 90%,transparent);' +
      '-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);' +
      'border-top:.5px solid var(--line)}' +
      '.footer-inner{max-width:640px;margin:0 auto;display:grid;grid-template-columns:1fr 1.2fr;gap:10px}' +
      '.btn{height:44px;border:0;border-radius:12px;font-size:15px;font-weight:600;cursor:pointer}' +
      '.btn-reset{background:var(--btn-alt);color:var(--ink)}' +
      '.btn-save{background:var(--brand);color:#fff}' +
      '.btn:active{opacity:.86}' +
      '#toast{position:fixed;left:50%;top:42%;transform:translate(-50%,-50%);z-index:40;' +
      'padding:10px 18px;border-radius:10px;background:var(--toast-bg);color:var(--toast-ink);' +
      'font-size:13px;font-weight:500;opacity:0;pointer-events:none;transition:opacity .16s}' +
      '#toast.show{opacity:1}' +
      '</style>' +
      '</head>' +
      '<body>' +
      '<main class="wrap">' +
      '<header class="hero">' +
      '<div><h1>去广告设置</h1><p>京东与京东外卖界面精简选项</p></div>' +
      '<div class="pill" id="source-pill">' + badgeText + '</div>' +
      '</header>' +
      '<section id="panel-root"></section>' +
      '<div class="tips">' +
      '• 修改并保存后，请上滑彻底退出并重新打开京东或京东外卖 App 生效。<br>' +
      '• 首页底栏 AI 助手「东东」需在京东「我的 → 设置 → 通用 → APP底部AI入口」内手动关闭。<br>' +
      '• 首次使用若消息抽屉或开屏有残留本地缓存，建议保持本覆写开启后卸载重装京东并冷启动一次。<br>' +
      '• Rule-Hub · Stash 原生京东净化 · <a href="https://github.com/your98k/Rule-Hub">https://github.com/your98k/Rule-Hub</a>' +
      '</div>' +
      '</main>' +
      '<div class="footer-bar"><div class="footer-inner">' +
      '<button type="button" class="btn btn-reset" id="btn-reset">恢复 Stash 参数</button>' +
      '<button type="button" class="btn btn-save" id="btn-save">保存设置</button>' +
      '</div></div>' +
      '<div id="toast"></div>' +
      '<script>' +
      '(function(){' +
      'var GROUPS=' + groupsJson + ';' +
      'var STATE=' + prefsJson + ';' +
      'var INPUTS={};' +
      'var root=document.getElementById("panel-root");' +
      'var pill=document.getElementById("source-pill");' +
      'var toastEl=document.getElementById("toast");' +
      'var timer=null;' +
      'function showToast(msg){toastEl.textContent=msg;toastEl.className="show";if(timer)clearTimeout(timer);timer=setTimeout(function(){toastEl.className="";},1800);}' +
      'GROUPS.forEach(function(g){' +
      'var h=document.createElement("div");h.className="group-title";h.textContent=g.label;root.appendChild(h);' +
      'var card=document.createElement("div");card.className="card";' +
      'g.items.forEach(function(it){' +
      'var row=document.createElement("div");row.className="row";' +
      'var meta=document.createElement("div");' +
      'var title=document.createElement("div");title.className="row-title";title.textContent=it.title;meta.appendChild(title);' +
      'if(it.desc){var desc=document.createElement("div");desc.className="row-desc";desc.textContent=it.desc;meta.appendChild(desc);}' +
      'var sw=document.createElement("label");sw.className="toggle";' +
      'var cb=document.createElement("input");cb.type="checkbox";cb.checked=!!STATE[it.key];' +
      'cb.onchange=function(){STATE[it.key]=cb.checked;};' +
      'INPUTS[it.key]=cb;' +
      'sw.appendChild(cb);sw.appendChild(document.createElement("span"));' +
      'row.appendChild(meta);row.appendChild(sw);card.appendChild(row);' +
      '});' +
      'root.appendChild(card);' +
      '});' +
      'function buildQuery(){' +
      'var parts=[];' +
      'Object.keys(INPUTS).forEach(function(k){STATE[k]=!!INPUTS[k].checked;parts.push(encodeURIComponent(k)+"="+(STATE[k]?"1":"0"));});' +
      'parts.push("_t="+Date.now());return parts.join("&");' +
      '}' +
      'document.getElementById("btn-save").onclick=function(){' +
      'fetch("/rulehub-jd-panel/api/save?"+buildQuery(),{method:"GET",cache:"no-store"})' +
      '.then(function(r){return r.json();})' +
      '.then(function(res){' +
      'if(!res||!res.ok){showToast("保存失败，请检查 Stash 脚本状态");return;}' +
      'if(res.prefs){Object.keys(INPUTS).forEach(function(k){if(k in res.prefs){STATE[k]=!!res.prefs[k];INPUTS[k].checked=STATE[k];}});}' +
      'pill.textContent="面板自定义";' +
      'showToast("已保存，重开 App 生效");' +
      '}).catch(function(){showToast("请求未命中 Stash 面板路由");});' +
      '};' +
      'var resetArmed=false;var armTimer=null;' +
      'document.getElementById("btn-reset").onclick=function(){' +
      'var btn=this;' +
      'if(!resetArmed){resetArmed=true;btn.textContent="再次点击确认恢复";if(armTimer)clearTimeout(armTimer);armTimer=setTimeout(function(){resetArmed=false;btn.textContent="恢复 Stash 参数";},2500);return;}' +
      'resetArmed=false;btn.textContent="恢复 Stash 参数";' +
      'fetch("/rulehub-jd-panel/api/reset?_t="+Date.now(),{method:"GET",cache:"no-store"})' +
      '.then(function(r){return r.json();})' +
      '.then(function(res){' +
      'if(!res||!res.ok){showToast("恢复失败");return;}' +
      'if(res.prefs){Object.keys(INPUTS).forEach(function(k){if(k in res.prefs){STATE[k]=!!res.prefs[k];INPUTS[k].checked=STATE[k];}});}' +
      'pill.textContent="跟随 Stash 参数";' +
      'showToast("已恢复 Stash 参数");' +
      '}).catch(function(){showToast("请求未命中 Stash 面板路由");});' +
      '};' +
      '})();' +
      '</script>' +
      '</body></html>'
    );
  }

  function handlePanelRequest(url) {
    if (/\/rulehub-jd-panel\/api\/save(?:\?|$)/.test(url)) {
      const q = parseQueryMap(url);
      const outcome = PreferenceStore.saveFromPanel(q);
      replyLocal(
        outcome.ok ? 200 : 400,
        'application/json; charset=utf-8',
        JSON.stringify({ ok: outcome.ok, prefs: outcome.prefs })
      );
      return;
    }
    if (/\/rulehub-jd-panel\/api\/reset(?:\?|$)/.test(url)) {
      const effective = PreferenceStore.resetToStash();
      replyLocal(
        200,
        'application/json; charset=utf-8',
        JSON.stringify({ ok: true, prefs: effective })
      );
      return;
    }
    const resolved = PreferenceStore.resolve();
    replyLocal(
      200,
      'text/html; charset=utf-8',
      buildPanelHtml(resolved.prefs, resolved.hasPanelOverride)
    );
  }

  /* ── 原位 JSON 词法扫描器（零整包 AST 分配） ───────────────────────────── */
  function skipWhitespace(text, pos) {
    while (pos < text.length) {
      const code = text.charCodeAt(pos);
      if (code === 32 || code === 9 || code === 10 || code === 13) pos += 1;
      else break;
    }
    return pos;
  }

  function scanStringEnd(text, quotePos) {
    let i = quotePos + 1;
    while (i < text.length) {
      const code = text.charCodeAt(i);
      if (code === 92) {
        i += 2;
      } else if (code === 34) {
        return i + 1;
      } else {
        i += 1;
      }
    }
    return -1;
  }

  function scanJsonValueEnd(text, startIdx) {
    const pos = skipWhitespace(text, startIdx);
    if (pos >= text.length) return -1;
    const first = text.charCodeAt(pos);
    if (first === 34) return scanStringEnd(text, pos);
    if (first === 123 || first === 91) {
      let depth = 1;
      let i = pos + 1;
      while (i < text.length && depth > 0) {
        const ch = text.charCodeAt(i);
        if (ch === 34) {
          const endStr = scanStringEnd(text, i);
          if (endStr < 0) return -1;
          i = endStr;
          continue;
        }
        if (ch === 123 || ch === 91) depth += 1;
        else if (ch === 125 || ch === 93) depth -= 1;
        i += 1;
      }
      return depth === 0 ? i : -1;
    }
    let i = pos;
    while (i < text.length) {
      const ch = text.charCodeAt(i);
      if (
        ch === 44 ||
        ch === 125 ||
        ch === 93 ||
        ch === 32 ||
        ch === 9 ||
        ch === 10 ||
        ch === 13
      ) {
        break;
      }
      i += 1;
    }
    return i > pos ? i : -1;
  }

  function readPrevNonSpace(text, pos) {
    let i = pos - 1;
    while (i >= 0) {
      const code = text.charCodeAt(i);
      if (code === 32 || code === 9 || code === 10 || code === 13) i -= 1;
      else return i;
    }
    return -1;
  }

  function readNextNonSpace(text, pos) {
    return skipWhitespace(text, pos);
  }

  function exciseJsonProperty(text, keyName, valuePredicate) {
    const matches = [];
    const expectedRawKey = '"' + keyName + '"';
    let i = 0;

    while (i < text.length) {
      const ch = text.charCodeAt(i);
      if (ch !== 34) {
        i += 1;
        continue;
      }
      const strEnd = scanStringEnd(text, i);
      if (strEnd < 0) return text;

      if (strEnd - i === expectedRawKey.length && text.slice(i, strEnd) === expectedRawKey) {
        const colonPos = readNextNonSpace(text, strEnd);
        if (colonPos < text.length && text.charCodeAt(colonPos) === 58) {
          const prevPos = readPrevNonSpace(text, i);
          const prevChar = prevPos >= 0 ? text.charCodeAt(prevPos) : 0;
          if (prevChar === 123 || prevChar === 44) {
            const valStart = readNextNonSpace(text, colonPos + 1);
            const valEnd = scanJsonValueEnd(text, valStart);
            if (valEnd < 0) return text;
            const rawVal = text.slice(valStart, valEnd);
            if (valuePredicate(rawVal)) {
              matches.push({ start: i, end: valEnd });
              i = valEnd;
              continue;
            }
          }
        }
      }
      i = strEnd;
    }

    if (matches.length === 0) return text;
    let out = text;
    for (let idx = matches.length - 1; idx >= 0; idx -= 1) {
      const span = matches[idx];
      let cutStart = span.start;
      let cutEnd = span.end;
      const rightPos = readNextNonSpace(out, cutEnd);
      const leftPos = readPrevNonSpace(out, cutStart);
      if (rightPos < out.length && out.charCodeAt(rightPos) === 44) {
        cutEnd = rightPos + 1;
      } else if (leftPos >= 0 && out.charCodeAt(leftPos) === 44) {
        cutStart = leftPos;
      } else if (
        !(
          leftPos >= 0 &&
          out.charCodeAt(leftPos) === 123 &&
          rightPos < out.length &&
          out.charCodeAt(rightPos) === 125
        )
      ) {
        return text;
      }
      out = out.slice(0, cutStart) + out.slice(cutEnd);
    }
    return out;
  }

  function scanTopObjectPropertyRanges(text, objStart, objEnd) {
    const entries = [];
    let i = skipWhitespace(text, objStart + 1);
    while (i < objEnd - 1) {
      const ch = text.charCodeAt(i);
      if (ch === 125) break;
      if (ch !== 34) return null;
      const keyEnd = scanStringEnd(text, i);
      if (keyEnd < 0 || keyEnd >= objEnd) return null;
      let key;
      try {
        key = JSON.parse(text.slice(i, keyEnd));
      } catch (_) {
        return null;
      }
      const colonPos = skipWhitespace(text, keyEnd);
      if (colonPos >= objEnd || text.charCodeAt(colonPos) !== 58) return null;
      const valStart = skipWhitespace(text, colonPos + 1);
      const valEnd = scanJsonValueEnd(text, valStart);
      if (valEnd < 0 || valEnd > objEnd - 1) return null;
      entries.push({ key: key, valStart: valStart, valEnd: valEnd });
      const afterPos = skipWhitespace(text, valEnd);
      if (afterPos >= objEnd) return null;
      const sep = text.charCodeAt(afterPos);
      if (sep === 44) {
        i = skipWhitespace(text, afterPos + 1);
      } else if (sep === 125) {
        break;
      } else {
        return null;
      }
    }
    return entries;
  }

  /* ── 商品详情与基本配置原位改写 ───────────────────────────────────────── */
  function patchWarePayload(rawText, functionId, prefs) {
    let out = rawText;
    if (functionId === 'wareBusiness' && prefs.clean_jd_ads && out.indexOf('"BottomTipBar"') >= 0) {
      out = exciseJsonProperty(out, 'BottomTipBar', (rawVal) => rawVal.charCodeAt(0) === 123);
    }
    if (
      (functionId === 'wareBusiness' || functionId === 'asyncWare') &&
      prefs.jd_live_layer &&
      out.indexOf('"liveInfo"') >= 0
    ) {
      out = exciseJsonProperty(out, 'liveInfo', (rawVal) => LIVE_EXPLAIN_RE.test(rawVal));
    }
    return out;
  }

  function mutateBasicConfigData(d, prefs) {
    if (!isPlainObject(d)) return false;
    const enableClean = !prefs || prefs.clean_jd_ads !== false;
    const enableSplash = !prefs || prefs.jd_splash_clean !== false;
    if (!enableClean && !enableSplash) return false;
    let changed = false;

    // 1. 传输防绕行总控（clean_jd_ads 或 jd_splash_clean 任一开启即生效）
    if (isPlainObject(d.JDHttpToolKit)) {
      if (isPlainObject(d.JDHttpToolKit.httpdns)) {
        const hd = d.JDHttpToolKit.httpdns;
        const zeroKeys = ['httpdns', 'safeIPOpt', 'socketopt', 'socketBestIpOpt', 'dnV'];
        for (let i = 0; i < zeroKeys.length; i += 1) {
          const zk = zeroKeys[i];
          if (Object.prototype.hasOwnProperty.call(hd, zk) && hd[zk] !== '0') {
            hd[zk] = '0';
            changed = true;
          }
        }
        if (hd.dnsvip !== '') {
          hd.dnsvip = '';
          changed = true;
        }
      }
      if (isPlainObject(d.JDHttpToolKit.JDImageHttpDnsConfig)) {
        if (d.JDHttpToolKit.JDImageHttpDnsConfig.httpDnsEnable !== '0') {
          d.JDHttpToolKit.JDImageHttpDnsConfig.httpDnsEnable = '0';
          changed = true;
        }
      }
      if (isPlainObject(d.JDHttpToolKit.dnsvipV6) && d.JDHttpToolKit.dnsvipV6.dnsvip_v6 !== '') {
        d.JDHttpToolKit.dnsvipV6.dnsvip_v6 = '';
        changed = true;
      }
      if (
        isPlainObject(d.JDHttpToolKit.network) &&
        Object.prototype.hasOwnProperty.call(d.JDHttpToolKit.network, 'apiAdvancedMode') &&
        d.JDHttpToolKit.network.apiAdvancedMode !== '0'
      ) {
        d.JDHttpToolKit.network.apiAdvancedMode = '0';
        changed = true;
      }
    }

    if (isPlainObject(d.JDFoundationConfig)) {
      if (isPlainObject(d.JDFoundationConfig.NetworkConfig)) {
        const nc = d.JDFoundationConfig.NetworkConfig;
        if (nc.encryptTransmission !== '0') {
          nc.encryptTransmission = '0';
          changed = true;
        }
        if (nc.encryptFailedThreshold !== 1) {
          nc.encryptFailedThreshold = 1;
          changed = true;
        }
        if (
          Object.prototype.hasOwnProperty.call(nc, 'encryptDomainList') &&
          nc.encryptDomainList !== ''
        ) {
          nc.encryptDomainList = '';
          changed = true;
        }
        if (
          Object.prototype.hasOwnProperty.call(nc, 'apiAdvancedMode') &&
          nc.apiAdvancedMode !== '0'
        ) {
          nc.apiAdvancedMode = '0';
          changed = true;
        }
      }
      if (isPlainObject(d.JDFoundationConfig.PhcEngineConfig)) {
        if (d.JDFoundationConfig.PhcEngineConfig.phcEngineConfig !== '0') {
          d.JDFoundationConfig.PhcEngineConfig.phcEngineConfig = '0';
          changed = true;
        }
      }
      if (isPlainObject(d.JDFoundationConfig.brUpdateConfig)) {
        const br = d.JDFoundationConfig.brUpdateConfig;
        if (Object.prototype.hasOwnProperty.call(br, 'appDcbEnable') && br.appDcbEnable !== '0') {
          br.appDcbEnable = '0';
          changed = true;
        }
        if (Object.prototype.hasOwnProperty.call(br, 'dcbEnable') && br.dcbEnable !== '0') {
          br.dcbEnable = '0';
          changed = true;
        }
        if (Array.isArray(br.dcbWhiteList) && br.dcbWhiteList.length > 0) {
          br.dcbWhiteList = [];
          changed = true;
        }
        if (Array.isArray(br.coldStartWhitelist) && br.coldStartWhitelist.length > 0) {
          br.coldStartWhitelist = [];
          changed = true;
        }
      }
      if (
        isPlainObject(d.JDFoundationConfig.NetSafeConfig) &&
        Object.prototype.hasOwnProperty.call(
          d.JDFoundationConfig.NetSafeConfig,
          'serviceUnitEnable'
        ) &&
        d.JDFoundationConfig.NetSafeConfig.serviceUnitEnable !== 0
      ) {
        d.JDFoundationConfig.NetSafeConfig.serviceUnitEnable = 0;
        changed = true;
      }
    }

    if (isPlainObject(d.JDCronet)) {
      if (removeKeys(d.JDCronet, ['enc_switch', 'enc_businessTask'])) {
        changed = true;
      }
      if (isPlainObject(d.JDCronet.wloginConfig) && d.JDCronet.wloginConfig.enable !== '0') {
        d.JDCronet.wloginConfig.enable = '0';
        changed = true;
      }
      if (isPlainObject(d.JDCronet.lbsConfig) && d.JDCronet.lbsConfig.enable !== '0') {
        d.JDCronet.lbsConfig.enable = '0';
        changed = true;
      }
    }

    // 2. 京东版类 Orange 广告/开屏核心云控总开关（jd_splash_clean 或 clean_jd_ads 任一开启即生效）
    if (isPlainObject(d.JDAdsCore) && isPlainObject(d.JDAdsCore.adDegradationConfig)) {
      if (d.JDAdsCore.adDegradationConfig.degraded !== '1') {
        d.JDAdsCore.adDegradationConfig.degraded = '1';
        changed = true;
      }
    }

    if (isPlainObject(d.JDAD)) {
      if (isPlainObject(d.JDAD.chainOptimization) && d.JDAD.chainOptimization.enable !== '0') {
        d.JDAD.chainOptimization.enable = '0';
        changed = true;
      }
      if (isPlainObject(d.JDAD.customsOptimization) && d.JDAD.customsOptimization.enable !== '0') {
        d.JDAD.customsOptimization.enable = '0';
        changed = true;
      }
    }

    // 3. 其余界面净化云控段（仅当 clean_jd_ads 为 true 时生效）
    if (!enableClean) return changed;

    if (isPlainObject(d.JDReact) && isPlainObject(d.JDReact.JDReactDNS)) {
      if (d.JDReact.JDReactDNS.switch !== '0') {
        d.JDReact.JDReactDNS.switch = '0';
        changed = true;
      }
    }

    if (isPlainObject(d.JDCart) && isPlainObject(d.JDCart.requestEncryption)) {
      if (d.JDCart.requestEncryption.isRequestBodyEncrypt !== '0') {
        d.JDCart.requestEncryption.isRequestBodyEncrypt = '0';
        changed = true;
      }
    }

    if (isPlainObject(d.JDSearch)) {
      if (isPlainObject(d.JDSearch.couponEncryptBodySwitcher)) {
        if (d.JDSearch.couponEncryptBodySwitcher.shouldOpenEncrypt !== '0') {
          d.JDSearch.couponEncryptBodySwitcher.shouldOpenEncrypt = '0';
          changed = true;
        }
      }
      if (isPlainObject(d.JDSearch.searchRequest)) {
        if (d.JDSearch.searchRequest.isEncryptBody !== '0') {
          d.JDSearch.searchRequest.isEncryptBody = '0';
          changed = true;
        }
      }
    }

    if (
      isPlainObject(d.JDUniformRecommend) &&
      isPlainObject(d.JDUniformRecommend.cacheCardCount) &&
      isPlainObject(d.JDUniformRecommend.cacheCardCount.value)
    ) {
      if (d.JDUniformRecommend.cacheCardCount.value['101'] !== '0') {
        d.JDUniformRecommend.cacheCardCount.value['101'] = '0';
        changed = true;
      }
    }

    if (isPlainObject(d.JDMyJd) && isPlainObject(d.JDMyJd.recommendPreloadSwitchV15110)) {
      if (d.JDMyJd.recommendPreloadSwitchV15110.value !== '0') {
        d.JDMyJd.recommendPreloadSwitchV15110.value = '0';
        changed = true;
      }
    }

    if (isPlainObject(d.JDPersonalTN) && Object.prototype.hasOwnProperty.call(d.JDPersonalTN, 'TNOtherFloorPerfOptKeys')) {
      const perf = d.JDPersonalTN.TNOtherFloorPerfOptKeys;
      if (isPlainObject(perf)) {
        if (perf.threeInOneFloorCacheOpt !== '0') {
          perf.threeInOneFloorCacheOpt = '0';
          changed = true;
        }
      } else if (typeof perf === 'string' && perf.indexOf('threeInOneFloorCacheOpt') >= 0) {
        try {
          const parsedPerf = JSON.parse(perf);
          if (isPlainObject(parsedPerf) && parsedPerf.threeInOneFloorCacheOpt !== '0') {
            parsedPerf.threeInOneFloorCacheOpt = '0';
            d.JDPersonalTN.TNOtherFloorPerfOptKeys = JSON.stringify(parsedPerf);
            changed = true;
          }
        } catch (_) {}
      }
    }

    if (isPlainObject(d.JDMessage)) {
      if (isPlainObject(d.JDMessage.socketmonitor)) {
        const sm = d.JDMessage.socketmonitor;
        if (sm.isSocketEstablishedAhead !== 0) {
          sm.isSocketEstablishedAhead = 0;
          changed = true;
        }
        if (sm.isSocketReport !== 0) {
          sm.isSocketReport = 0;
          changed = true;
        }
      }
      if (isPlainObject(d.JDMessage.pushguide)) {
        const pg = d.JDMessage.pushguide;
        if (pg.popUpTimes !== '0') {
          pg.popUpTimes = '0';
          changed = true;
        }
        if (pg.requestTimes !== '0') {
          pg.requestTimes = '0';
          changed = true;
        }
        if (pg.pushDialogStyle4 !== '0') {
          pg.pushDialogStyle4 = '0';
          changed = true;
        }
      }
    }

    if (isPlainObject(d.JDXView)) {
      if (isPlainObject(d.JDXView.TejiaTabTip) && isPlainObject(d.JDXView.TejiaTabTip.config)) {
        if (d.JDXView.TejiaTabTip.config.disable !== true) {
          d.JDXView.TejiaTabTip.config.disable = true;
          changed = true;
        }
      }
      if (isPlainObject(d.JDXView.xviewLaunchReqOptA2)) {
        if (d.JDXView.xviewLaunchReqOptA2.close !== 1) {
          d.JDXView.xviewLaunchReqOptA2.close = 1;
          changed = true;
        }
      }
      if (
        isPlainObject(d.JDXView['15310-preDownload']) &&
        d.JDXView['15310-preDownload'].value !== false
      ) {
        d.JDXView['15310-preDownload'].value = false;
        changed = true;
      }
      if (
        isPlainObject(d.JDXView.xviewLaunchiosReqOpt) &&
        d.JDXView.xviewLaunchiosReqOpt.close !== '1'
      ) {
        d.JDXView.xviewLaunchiosReqOpt.close = '1';
        changed = true;
      }
    }

    if (isPlainObject(d.JDDetentionShow) && isPlainObject(d.JDDetentionShow.JDDetentionSwitch)) {
      if (d.JDDetentionShow.JDDetentionSwitch.switch !== '0') {
        d.JDDetentionShow.JDDetentionSwitch.switch = '0';
        changed = true;
      }
    }

    return changed;
  }

  function patchBasicConfigFallback(rawText, prefs) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (_) {
      return rawText;
    }
    if (!isPlainObject(parsed) || !mutateBasicConfigData(parsed.data, prefs)) {
      return rawText;
    }
    return JSON.stringify(parsed);
  }

  function patchBasicConfigText(rawText, prefs) {
    if (!prefs.clean_jd_ads && !prefs.jd_splash_clean) return rawText;
    const rootStart = skipWhitespace(rawText, 0);
    if (rootStart >= rawText.length || rawText.charCodeAt(rootStart) !== 123) {
      return rawText;
    }
    const rootEnd = scanJsonValueEnd(rawText, rootStart);
    if (rootEnd < 0) return patchBasicConfigFallback(rawText, prefs);

    const topEntries = scanTopObjectPropertyRanges(rawText, rootStart, rootEnd);
    if (!topEntries) return patchBasicConfigFallback(rawText, prefs);

    let dataEntry = null;
    for (let i = 0; i < topEntries.length; i += 1) {
      if (topEntries[i].key === 'data') {
        dataEntry = topEntries[i];
        break;
      }
    }
    if (!dataEntry || rawText.charCodeAt(dataEntry.valStart) !== 123) {
      return rawText;
    }

    const dataEntries = scanTopObjectPropertyRanges(rawText, dataEntry.valStart, dataEntry.valEnd);
    if (!dataEntries) return patchBasicConfigFallback(rawText, prefs);

    const patches = [];
    const seenKeys = new Set();
    for (let i = 0; i < dataEntries.length; i += 1) {
      const entry = dataEntries[i];
      if (!BASIC_CONFIG_SECTIONS.has(entry.key)) continue;
      if (seenKeys.has(entry.key)) return patchBasicConfigFallback(rawText, prefs);
      seenKeys.add(entry.key);
      if (rawText.charCodeAt(entry.valStart) !== 123) continue;
      let parsedSection;
      try {
        parsedSection = JSON.parse(rawText.slice(entry.valStart, entry.valEnd));
      } catch (_) {
        return patchBasicConfigFallback(rawText, prefs);
      }
      const before = JSON.stringify(parsedSection);
      const wrap = {};
      wrap[entry.key] = parsedSection;
      if (mutateBasicConfigData(wrap, prefs)) {
        const after = JSON.stringify(wrap[entry.key]);
        if (after !== before) {
          patches.push({ start: entry.valStart, end: entry.valEnd, text: after });
        }
      }
    }

    if (patches.length === 0) return rawText;
    patches.sort((a, b) => b.start - a.start);
    let out = rawText;
    for (let i = 0; i < patches.length; i += 1) {
      out = out.slice(0, patches[i].start) + patches[i].text + out.slice(patches[i].end);
    }
    return out;
  }

  /* ── 网关 JSON 业务处理器 ─────────────────────────────────────────────── */
  function cleanStart(doc, ctx) {
    if (!ctx.prefs.jd_splash_clean) return false;
    let changed = false;
    const arrayKeys = [
      'images',
      'imagesV2',
      'splashImages',
      'startImages',
      'adImages',
      'adList',
      'splashAd',
      'data',
    ];
    for (let i = 0; i < arrayKeys.length; i += 1) {
      const ak = arrayKeys[i];
      if (Array.isArray(doc[ak]) && doc[ak].length > 0) {
        doc[ak] = [];
        changed = true;
      }
    }
    const zeroKeys = [
      'showTimesDaily',
      'countdown',
      'fixedDisplayTime',
      'isNewCarousel',
      'dynamicDisplay',
      'firework',
    ];
    for (let i = 0; i < zeroKeys.length; i += 1) {
      const zk = zeroKeys[i];
      if (Object.prototype.hasOwnProperty.call(doc, zk) && doc[zk] !== 0) {
        doc[zk] = 0;
        changed = true;
      }
    }
    const cooldownKeys = ['showStartMins', 'requestStartMins'];
    for (let i = 0; i < cooldownKeys.length; i += 1) {
      const ck = cooldownKeys[i];
      if (
        Object.prototype.hasOwnProperty.call(doc, ck) &&
        String(doc[ck]) !== '999999'
      ) {
        doc[ck] = typeof doc[ck] === 'number' ? 999999 : '999999';
        changed = true;
      }
    }
    if (Object.prototype.hasOwnProperty.call(doc, 'callback') && doc.callback !== '') {
      doc.callback = '';
      changed = true;
    }
    if (
      Object.prototype.hasOwnProperty.call(doc, 'controlMaterials') &&
      ((Array.isArray(doc.controlMaterials) && doc.controlMaterials.length > 0) ||
        (isPlainObject(doc.controlMaterials) && Object.keys(doc.controlMaterials).length > 0))
    ) {
      doc.controlMaterials = 'null';
      changed = true;
    }
    return changed;
  }

  function cleanWelcomeHome(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads) return false;
    let changed = false;

    const mt = isPlainObject(doc.multipleTabs) ? doc.multipleTabs.content : null;
    if (isPlainObject(mt) && Array.isArray(mt.data)) {
      const keepNames = new Set(['首页', '秒送']);
      if (ctx.prefs.top_keep_tejia) keepNames.add('特价');
      if (ctx.prefs.top_keep_new) keepNames.add('新品');

      for (let i = 0; i < mt.data.length; i += 1) {
        const tab = mt.data[i];
        if (tab && String(tab.tabName || '').trim() === '特价' && typeof tab.url === 'string') {
          const chMatch = tab.url.match(/[?&]babelChannel=([A-Za-z0-9_]+)/);
          if (chMatch) rememberTejiaChannel(chMatch[1]);
        }
      }

      const keptTabs = mt.data.filter(
        (tab) =>
          tab &&
          (keepNames.has(String(tab.tabName || '').trim()) || String(tab.tabType) === '0')
      );
      if (keptTabs.length > 0 && keptTabs.length !== mt.data.length) {
        mt.data = keptTabs;
        changed = true;
      }

      for (let i = 0; i < mt.data.length; i += 1) {
        const tab = mt.data[i];
        if (
          tab &&
          /^(?:特价|新品)$/.test(String(tab.tabName || '').trim()) &&
          typeof tab.url === 'string' &&
          /[?&]mTabId=/.test(tab.url)
        ) {
          tab.url = tab.url.replace(/([?&])mTabId=[^&#]*&?/, '$1').replace(/[?&]$/, '');
          changed = true;
        }
      }
    }

    if (removeKeys(doc, HOME_DROP_TOP_KEYS)) changed = true;
    if (Array.isArray(doc.webViewFloorList) && doc.webViewFloorList.length > 0) {
      doc.webViewFloorList = [];
      changed = true;
    }
    if (Array.isArray(doc.futureFloorList) && doc.futureFloorList.length > 0) {
      doc.futureFloorList = [];
      changed = true;
    }
    if (
      filterArrayField(
        doc,
        'floorList',
        (fl) => fl && !HOME_DROP_FLOOR_TYPES.has(String(fl.type || '')) && !isSponsoredCard(fl)
      )
    ) {
      changed = true;
    }
    return changed;
  }

  function cleanUniformRecommend(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads) return false;
    const fid = ctx.functionId;

    if (/[?&]appid=MessageCenter(?:&|$)/i.test(ctx.url)) {
      const existing = Object.keys(doc);
      for (let i = 0; i < existing.length; i += 1) {
        delete doc[existing[i]];
      }
      Object.assign(doc, {
        code: '0',
        hasNext: false,
        wareInfoList: [],
        floors: [],
        data: [],
        list: [],
      });
      return true;
    }

    if (fid === 'uniformRecommend') {
      const hasMsgTab =
        doc.tabTnInfo != null && JSON.stringify(doc.tabTnInfo).indexOf('recommend_message_tab') >= 0;
      const hasDrawerShape =
        Object.prototype.hasOwnProperty.call(doc, 'userFlagInfo') &&
        Object.prototype.hasOwnProperty.call(doc, 'isRetry') &&
        Object.prototype.hasOwnProperty.call(doc, 'title');
      if (!hasMsgTab && !hasDrawerShape) return false;
      doc.wareInfoList = [];
      doc.tabs = [];
      doc.hasNext = false;
      delete doc.interactiveTab;
      return true;
    }

    if (fid === 'uniformRecommend6') {
      if (!Array.isArray(doc.wareInfoList)) return false;
      doc.wareInfoList = [];
      doc.hasNext = false;
      if (Object.prototype.hasOwnProperty.call(doc, 'title')) doc.title = '';
      if (Object.prototype.hasOwnProperty.call(doc, 'dmTitle')) doc.dmTitle = '';
      return true;
    }

    const isTejia = fid === 'uniformRecommend93';
    const isHome = /^uniformRecommend9[a-z]?$/.test(fid);
    if (!isHome && !isTejia) return false;

    let changed = false;
    if (isTejia && Array.isArray(doc.tabs) && doc.tabs.length > 0) {
      doc.tabs = [];
      delete doc.tabTnInfo;
      changed = true;
    }

    if (Array.isArray(doc.wareInfoList) && doc.wareInfoList.length > 0) {
      const kept = doc.wareInfoList.filter((item) => {
        if (!item || isSponsoredCard(item)) return false;
        if (item.isMonetized === true || String(item.isMonetized).toLowerCase() === 'true') {
          return false;
        }
        if (String(item.itemType) === '66') return false;
        if (isHome && String(item.isStoreGoods) === '1') return false;
        return true;
      });
      if (kept.length > 0 && kept.length !== doc.wareInfoList.length) {
        doc.wareInfoList = kept;
        changed = true;
      }
      if (isHome) {
        for (let i = 0; i < doc.wareInfoList.length; i += 1) {
          const item = doc.wareInfoList[i];
          if (item && item.jumpUrlType === 'rec_mini') {
            delete item.jumpUrlType;
            delete item.jumpDesUrl;
            delete item.isJumpApp;
            changed = true;
          }
        }
      }
    }
    return changed;
  }

  function cleanQueryMessages(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads) return false;
    let changed = false;
    const isMarketingTab = (tab) =>
      tab &&
      (/^(?:Promotion|Interact)$/.test(String(tab.tabName || '')) ||
        String(tab.accountType) === '2' ||
        String(tab.accountType) === '12' ||
        tab.tabId === '1_2' ||
        tab.tabId === '1_12');

    if (Array.isArray(doc.topTabList)) {
      for (let i = 0; i < doc.topTabList.length; i += 1) {
        const tab = doc.topTabList[i];
        if (!isMarketingTab(tab)) continue;
        if (tab.bubblesCount || tab.oldBubblesCount || tab.redPoint || tab.oldRedPoint) {
          changed = true;
        }
        tab.bubblesCount = 0;
        tab.oldBubblesCount = 0;
        tab.redPoint = false;
        tab.oldRedPoint = false;
        if (Object.prototype.hasOwnProperty.call(tab, 'msgTitle') && tab.msgTitle !== '') {
          tab.msgTitle = '';
          changed = true;
        }
      }
      const activeTab = typeof doc.index === 'number' ? doc.topTabList[doc.index] : null;
      if (activeTab && isMarketingTab(activeTab)) {
        if (Array.isArray(doc.msgEntityList) && doc.msgEntityList.length > 0) {
          doc.msgEntityList = [];
          changed = true;
        }
        if (Array.isArray(doc.msgAccountList) && doc.msgAccountList.length > 0) {
          doc.msgAccountList = [];
          changed = true;
        }
        if (doc.cursor !== null) {
          doc.cursor = null;
          changed = true;
        }
      }
    }

    if (doc.activityCard) {
      doc.activityCard = null;
      changed = true;
    }
    if (doc.harmonyShowTabFeeds === true) {
      doc.harmonyShowTabFeeds = false;
      changed = true;
    }
    return changed;
  }

  function cleanAccountButton(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !Array.isArray(doc.button)) return false;
    const isRightsEntry = doc.button.some(
      (btn) =>
        btn &&
        (/rights\.m\.jd\.com/.test(String(btn.landPageUrl || '')) || btn.name === '权益中心')
    );
    if (!isRightsEntry) return false;
    doc.button = null;
    return true;
  }

  function cleanMsgConfig(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !isPlainObject(doc.abtestResultMap)) return false;
    const map = doc.abtestResultMap;
    let changed = false;
    if (
      isPlainObject(map.feedStickyBottom) &&
      isPlainObject(map.feedStickyBottom.result) &&
      map.feedStickyBottom.result.hitFeedStickyBottom === '1'
    ) {
      map.feedStickyBottom.result.hitFeedStickyBottom = '0';
      changed = true;
    }
    if (
      isPlainObject(map.feedHeightTest) &&
      isPlainObject(map.feedHeightTest.result) &&
      map.feedHeightTest.result.feedHeight !== '0'
    ) {
      map.feedHeightTest.result.feedHeight = '0';
      changed = true;
    }
    return changed;
  }

  function cleanCart(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads) return false;
    let changed = removeKeys(doc, ['emptyCartRecommendFloor']);
    if (isPlainObject(doc.cartLocationMap) && removeKeys(doc.cartLocationMap, ['loc_emptyCartFloor2'])) {
      changed = true;
    }
    if (isPlainObject(doc.cartInfo)) {
      if (isPlainObject(doc.coupon) && doc.coupon.couponId) {
        delete doc.coupon;
        changed = true;
      }
      if (doc.cartInfo.isShieldBottomRecommFlag === false) {
        doc.cartInfo.isShieldBottomRecommFlag = true;
        changed = true;
      }
    }
    return changed;
  }

  function cleanBabelFloors(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads) return false;
    let changed = false;
    if (Array.isArray(doc.floatLayerList) && doc.floatLayerList.length > 0) {
      doc.floatLayerList = [];
      changed = true;
    }
    if (isTejiaChannelDoc(doc) && Array.isArray(doc.floorList)) {
      const feedOnly = doc.floorList.filter((fl) => fl && fl.template === 'feeds');
      if (feedOnly.length > 0 && feedOnly.length !== doc.floorList.length) {
        doc.floorList = feedOnly;
        changed = true;
      }
    }
    return changed;
  }

  function cleanUpgradeMultiTab(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !isTejiaChannelDoc(doc)) return false;
    const mt = doc.upgradeMultiTab;
    if (!isPlainObject(mt) || !Array.isArray(mt.topTabList)) return false;
    let changed = false;
    if (mt.topTabList.length > 1) {
      mt.topTabList = mt.topTabList.slice(0, 1);
      mt.topTabIndex = 0;
      changed = true;
    }
    if (isPlainObject(mt.tabConfig) && removeKeys(mt.tabConfig, ['beckonLayerConfig'])) {
      changed = true;
    }
    return changed;
  }

  function cleanPersonInfo(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads) return false;
    const hideWallet = !ctx.prefs.keep_wallet;
    const tnDropKeys = hideWallet ? MINE_DROP_TN_KEYS.concat(['walletList']) : MINE_DROP_TN_KEYS;
    let changed = false;

    const sanitizeFloorList = (floors) => {
      if (!Array.isArray(floors)) return floors;
      const kept = [];
      for (let i = 0; i < floors.length; i += 1) {
        const fl = floors[i];
        if (!isPlainObject(fl)) continue;
        if (
          MINE_DROP_FLOOR_IDS.has(String(fl.mId || '')) ||
          MINE_DROP_FLOOR_IDS.has(String(fl.refId || ''))
        ) {
          changed = true;
          continue;
        }
        if (hideWallet && isWalletFloorNode(fl)) {
          changed = true;
          continue;
        }

        const data = fl.data;
        if (isPlainObject(data)) {
          if (removeKeys(data, MINE_DROP_DATA_KEYS)) changed = true;
          if (Array.isArray(data.commonTips) && data.commonTips.length > 0) {
            data.commonTips = [];
            changed = true;
          }
          if (Array.isArray(data.commonWindows) && data.commonWindows.length > 0) {
            data.commonWindows = [];
            changed = true;
          }
          if (
            isPlainObject(data.commentRemindInfo) &&
            Array.isArray(data.commentRemindInfo.infos) &&
            data.commentRemindInfo.infos.length > 0
          ) {
            data.commentRemindInfo.infos = [];
            changed = true;
          }
          if (isPlainObject(data.tnData)) {
            const td = data.tnData;
            if (
              isPlainObject(td.commentRemindInfo) &&
              Array.isArray(td.commentRemindInfo.infos) &&
              td.commentRemindInfo.infos.length > 0
            ) {
              td.commentRemindInfo.infos = [];
              changed = true;
            }
            if (removeKeys(td, tnDropKeys)) changed = true;
            if (
              hideWallet &&
              filterArrayField(td, 'nodes', (n) => !(n && Array.isArray(n.walletList)))
            ) {
              changed = true;
            }
            if (
              filterArrayField(td, 'equityList', (q) => !(q && q.functionId === 'couponMiaoSong'))
            ) {
              changed = true;
            }
          }
          if (isPlainObject(data.topNavigationBar) && Array.isArray(data.topNavigationBar.settingInfos)) {
            const infos = data.topNavigationBar.settingInfos;
            for (let j = 0; j < infos.length; j += 1) {
              const entry = infos[j];
              if (entry && isPlainObject(entry.redDot) && entry.redDot.bubbleText) {
                delete entry.redDot;
                changed = true;
              }
            }
          }
        }
        kept.push(fl);
      }
      return kept;
    };

    if (Array.isArray(doc.floors)) doc.floors = sanitizeFloorList(doc.floors);
    if (isPlainObject(doc.others) && Array.isArray(doc.others.floors)) {
      doc.others.floors = sanitizeFloorList(doc.others.floors);
    }
    if (removeKeys(doc, MINE_DROP_ROOT_KEYS)) changed = true;
    return changed;
  }

  function cleanMyJdSettings(doc, ctx) {
    if (!Array.isArray(doc.floors)) return false;
    let changed = false;

    if (ctx.prefs.show_inapp_panel) {
      let targetFloor = doc.floors.find(
        (fl) =>
          fl &&
          isPlainObject(fl.data) &&
          Array.isArray(fl.data.nodes) &&
          fl.data.nodes.some((n) => n && n.functionId === 'tongyong')
      );
      if (!targetFloor) {
        targetFloor = doc.floors.find(
          (fl) =>
            fl &&
            isPlainObject(fl.tnConfig) &&
            /setting_menu/.test(String(fl.tnConfig.templateId || '')) &&
            isPlainObject(fl.data) &&
            Array.isArray(fl.data.nodes)
        );
      }
      if (
        targetFloor &&
        !targetFloor.data.nodes.some((n) => n && n.functionId === SETTINGS_ENTRY_FID)
      ) {
        const ref =
          targetFloor.data.nodes.find((n) => n && n.functionId === 'tongyong') ||
          targetFloor.data.nodes[0] ||
          {};
        targetFloor.data.nodes.unshift({
          functionId: SETTINGS_ENTRY_FID,
          icon: ref.icon || '',
          iconDark: ref.iconDark || ref.icon || '',
          title: {
            color: (isPlainObject(ref.title) && ref.title.color) || '#2e2e2e',
            value: '去广告设置',
          },
          subtitle: {
            color: (isPlainObject(ref.subtitle) && ref.subtitle.color) || '#848484',
            value: 'Rule-Hub 净化开关',
          },
          showRedDot: 0,
          redDotType: 0,
          updateRedDotTime: 0,
          jumpStyle: 1,
          jumpInfo: {
            jumpType: 1,
            needLogin: 0,
            jumpUrl: PANEL_BASE_URL,
          },
        });
        changed = true;
      }
    }

    if (ctx.prefs.clean_jd_ads) {
      for (let i = 0; i < doc.floors.length; i += 1) {
        const nodes =
          doc.floors[i] && isPlainObject(doc.floors[i].data) && Array.isArray(doc.floors[i].data.nodes)
            ? doc.floors[i].data.nodes
            : [];
        for (let j = 0; j < nodes.length; j += 1) {
          const node = nodes[j];
          if (isPlainObject(node) && Object.prototype.hasOwnProperty.call(node, 'lifeInfo')) {
            delete node.lifeInfo;
            changed = true;
          }
        }
      }
    }

    return changed;
  }

  function cleanMyOrderInfo(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !Array.isArray(doc.floors)) return false;
    let changed = false;
    const kept = [];

    for (let i = 0; i < doc.floors.length; i += 1) {
      const fl = doc.floors[i];
      if (!fl) continue;
      if (
        ORDER_DROP_FLOOR_IDS.has(String(fl.mId || '')) ||
        ORDER_DROP_FLOOR_IDS.has(String(fl.refId || ''))
      ) {
        changed = true;
        continue;
      }
      if (
        fl.mId === 'virtualServiceCenter' &&
        isPlainObject(fl.data) &&
        Array.isArray(fl.data.virtualServiceCenters)
      ) {
        for (let j = 0; j < fl.data.virtualServiceCenters.length; j += 1) {
          const group = fl.data.virtualServiceCenters[j];
          if (
            filterArrayField(
              group,
              'serviceList',
              (card) => !(card && card.serviceTitle === '精选特惠')
            )
          ) {
            changed = true;
          }
        }
      }
      if (fl.mId === 'customerServiceFloor' && isPlainObject(fl.data) && fl.data.moreText) {
        if (removeKeys(fl.data, ['moreIcon', 'moreIcon_dark'])) changed = true;
        if (fl.data.moreText !== ' ') {
          fl.data.moreText = ' ';
          changed = true;
        }
      }
      kept.push(fl);
    }

    if (kept.length !== doc.floors.length) {
      doc.floors = kept;
      changed = true;
    }
    return changed;
  }

  function cleanDeliverLayer(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads) return false;
    const removedBanner = removeKeys(doc, ['bannerInfo']);
    const removedFloors = filterArrayField(
      doc,
      'floors',
      (fl) =>
        fl &&
        !DELIVER_DROP_FLOOR_IDS.has(String(fl.mId || '')) &&
        !DELIVER_DROP_FLOOR_IDS.has(String(fl.refId || ''))
    );
    return removedBanner || removedFloors;
  }

  function cleanOrderListGuide(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads) return false;
    const d = doc.data;
    if (!isPlainObject(d) || !isPlainObject(d.guide) || Object.keys(d.guide).length === 0) {
      return false;
    }
    d.guide = {};
    return true;
  }

  function cleanPayFinish(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads) return false;
    const keep = (fl) =>
      fl &&
      !PAY_FINISH_DROP_IDS.has(String(fl.mId || fl.refId || fl.moduleId || fl.floorId || '')) &&
      !isSponsoredCard(fl);
    let changed = filterArrayField(doc, 'floors', keep);
    if (isPlainObject(doc.data) && filterArrayField(doc.data, 'floors', keep)) changed = true;
    if (isPlainObject(doc.result) && filterArrayField(doc.result, 'floors', keep)) changed = true;
    return changed;
  }

  function cleanDiscovery(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !Array.isArray(doc.indexBanner)) return false;
    const followOnly = doc.indexBanner.filter((b) => b && String(b.title || '').trim() === '关注');
    if (followOnly.length === 0 || followOnly.length === doc.indexBanner.length) return false;
    followOnly[0].redPointStatus = 0;
    doc.indexBanner = followOnly;
    doc.defaultTabId = String(followOnly[0].id);
    doc.redShowTabId = '';
    return true;
  }

  function cleanNewCustomerHb(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !isPlainObject(doc.data)) return false;
    const d = doc.data;
    removeKeys(d, NEW_CUSTOMER_HB_DROP_KEYS);
    d.isShow = 0;
    d.popHb = '0';
    d.floatType = 0;
    d.desktopWidgetFlag = false;
    return true;
  }

  function cleanHotSearchTerms(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !Array.isArray(doc.data) || doc.data.length === 0) return false;
    doc.data = [];
    return true;
  }

  function cleanShareBubble(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !isPlainObject(doc.data) || !doc.data.bubbleTextContent) {
      return false;
    }
    doc.data.bubbleTextContent = '';
    doc.data.redDotStatus = 0;
    doc.data.hitActivity = false;
    doc.data.isHitActivity = false;
    return true;
  }

  function cleanTabHomeInfo(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !isPlainObject(doc.result)) return false;
    return removeKeys(doc.result, ['iconInfo', 'roofTop']);
  }

  function cleanFloorDataForColor(doc, ctx) {
    if (
      !ctx.prefs.clean_jd_ads ||
      !isPlainObject(doc.CHANNEL_FLOOR_RES) ||
      !isPlainObject(doc.CHANNEL_FLOOR_RES.itemDataMap)
    ) {
      return false;
    }
    doc.CHANNEL_FLOOR_RES.itemDataMap = {};
    return true;
  }

  function cleanHoursHome(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !isPlainObject(doc.result)) return false;
    const r = doc.result;
    let changed = false;

    const sf = isPlainObject(r.config) ? r.config.searchFloor : null;
    if (isPlainObject(sf) && Array.isArray(sf.data)) {
      for (let i = 0; i < sf.data.length; i += 1) {
        if (removeKeys(sf.data[i], ['searchWords'])) changed = true;
      }
    }

    const keepTopGrid = ctx.prefs.ms_keep_top_grid && !ctx.isWaimaiApp;
    if (
      filterArrayField(r, 'data', (item) => {
        if (!item || isSponsoredCard(item)) return false;
        if (keepTopGrid) return true;
        const isGrid = String(item.floorStyle) === '37';
        const isOpTags =
          isPlainObject(item.tnConfigVO) &&
          item.tnConfigVO.businessCode === 'nearby_HourlyGo_Operation_Tags';
        return !isGrid && !isOpTags;
      })
    ) {
      changed = true;
    }

    const tt = isPlainObject(r.config) ? r.config.topTabFloor : null;
    if (isPlainObject(tt) && Array.isArray(tt.data) && tt.data.length > 1) {
      const keptTabs = tt.data.filter(
        (t) => !(t && String(t.tabName || t.name || '').trim() === '常点')
      );
      if (keptTabs.length > 0 && keptTabs.length !== tt.data.length) {
        if (!keptTabs.some((t) => t && t.selectFlag)) {
          const homeTab = keptTabs.find((t) => t && String(t.tabName) === '首页');
          if (homeTab && Object.prototype.hasOwnProperty.call(homeTab, 'selectFlag')) {
            homeTab.selectFlag = 1;
          }
        }
        tt.data = keptTabs;
        changed = true;
      }
    }
    return changed;
  }

  function cleanHoursFeeds(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !isPlainObject(doc.result)) return false;
    const r = doc.result;
    let changed = false;

    if (!ctx.isWaimaiApp && Array.isArray(r.homeChannelFloorVOS)) {
      const isDropFloor = (floor) => {
        if (!floor) return true;
        const code = String((floor.tnConfigVO && floor.tnConfigVO.businessCode) || '');
        if (code === 'HourlyGo_HotProductFloor') return !ctx.prefs.ms_keep_subsidy;
        return (
          (String(floor.floorStyle) === '92' || code === 'nearby_HourlyGo_Operation_Tags') &&
          !ctx.prefs.ms_keep_top_grid
        );
      };
      if (r.homeChannelFloorVOS.some(isDropFloor)) {
        r.homeChannelFloorVOS = r.homeChannelFloorVOS.filter((floor) => floor && !isDropFloor(floor));
        changed = true;
      }
    }

    if (Array.isArray(r.feedsDataList)) {
      for (let i = 0; i < r.feedsDataList.length; i += 1) {
        const tab = r.feedsDataList[i];
        if (!tab || !Array.isArray(tab.feedsDataVOList)) continue;
        const kept = tab.feedsDataVOList.filter((item) => !isFeedInsertItem(item));
        if (kept.length > 0 && kept.length !== tab.feedsDataVOList.length) {
          tab.feedsDataVOList = kept;
          if (Object.prototype.hasOwnProperty.call(tab, 'feedsTabDataSize')) {
            tab.feedsTabDataSize =
              typeof tab.feedsTabDataSize === 'number' ? kept.length : String(kept.length);
          }
          changed = true;
        }
      }
    }
    return changed;
  }

  function cleanHoursFeedsPage(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !isPlainObject(doc.result) || !Array.isArray(doc.result.data)) {
      return false;
    }
    const r = doc.result;
    const kept = r.data.filter((item) => !isFeedInsertItem(item));
    const removedCount = r.data.length - kept.length;
    if (removedCount === 0 || kept.length === 0) return false;
    r.data = kept;
    if (r.feedsTabDataSize != null && !isNaN(Number(r.feedsTabDataSize))) {
      const nextSize = Math.max(0, Number(r.feedsTabDataSize) - removedCount);
      r.feedsTabDataSize = typeof r.feedsTabDataSize === 'number' ? nextSize : String(nextSize);
    }
    return true;
  }

  function cleanWmHome(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !Array.isArray(doc.floors)) return false;
    const hideWallet = !ctx.prefs.keep_wallet;
    let changed = filterArrayField(
      doc,
      'floors',
      (fl) =>
        fl &&
        fl.mId !== 'recommendfloor' &&
        fl.refId !== 'newIconfloorTN' &&
        (!hideWallet || !isWalletFloorNode(fl))
    );
    const tnDropKeys = hideWallet
      ? ['newsInfo', 'cardList', 'cardListStatic', 'walletList']
      : ['newsInfo', 'cardList', 'cardListStatic'];
    for (let i = 0; i < doc.floors.length; i += 1) {
      const fl = doc.floors[i];
      if (isPlainObject(fl.data) && isPlainObject(fl.data.tnData)) {
        if (removeKeys(fl.data.tnData, tnDropKeys)) changed = true;
      }
    }
    return changed;
  }

  function cleanDianping(doc, ctx) {
    if (!ctx.prefs.clean_jd_ads || !isPlainObject(doc.data)) return false;
    const d = doc.data;
    if (!(d.tabList || d.searchDTO || d.wishlistDTO)) return false;
    let changed = false;
    if (removeKeys(d.searchDTO, ['searchWords'])) changed = true;
    if (removeKeys(d.wishlistDTO, ['bubbleTip'])) changed = true;
    if (Array.isArray(d.tabList)) {
      d.tabList = d.tabList
        .filter((tab) => tab && (tab.code === 'recommendation' || tab.code === 'find_food'))
        .map((tab) => {
          if (tab.code === 'recommendation' && Array.isArray(tab.dpHomeFeedTabResultDTOList)) {
            tab.dpHomeFeedTabResultDTOList = tab.dpHomeFeedTabResultDTOList.slice(0, 2);
          }
          tab.dpHomeBannerResultDTOList = [];
          return tab;
        });
      changed = true;
    }
    return changed;
  }

  const ENDPOINT_DISPATCHERS = {
    start: cleanStart,
    startup: cleanStart,
    welcomeHome: cleanWelcomeHome,
    queryMessagesV1326: cleanQueryMessages,
    accountButtonV714: cleanAccountButton,
    msgConfig: cleanMsgConfig,
    cart: cleanCart,
    qryAppBabelFloors: cleanBabelFloors,
    queryUpgradeMultiTab: cleanUpgradeMultiTab,
    personinfoBusiness: cleanPersonInfo,
    myjdSetBusiness: cleanMyJdSettings,
    myOrderInfo: cleanMyOrderInfo,
    deliverLayer: cleanDeliverLayer,
    orderTrackBusiness: cleanDeliverLayer,
    queryListAsyncInfo: cleanOrderListGuide,
    payFinish: cleanPayFinish,
    getPayFinish: cleanPayFinish,
    jdDiscoveryFloorWithList: cleanDiscovery,
    videoHb_newCustomerHbLayer: cleanNewCustomerHb,
    hotSearchTerms: cleanHotSearchTerms,
    queryWechatDomainActivity_jsf: cleanShareBubble,
    getTabHomeInfo: cleanTabHomeInfo,
    queryFloorDataForColor: cleanFloorDataForColor,
    hours_home: cleanHoursHome,
    hours_feeds_page: cleanHoursFeedsPage,
    wmHome: cleanWmHome,
  };

  function resolveDispatcher(fid) {
    if (Object.prototype.hasOwnProperty.call(ENDPOINT_DISPATCHERS, fid)) {
      return ENDPOINT_DISPATCHERS[fid];
    }
    if (/^uniformRecommend/.test(fid)) return cleanUniformRecommend;
    if (/^hours_feeds_\d+$/.test(fid)) return cleanHoursFeeds;
    if (/^queryMessages/.test(fid)) return cleanQueryMessages;
    if (/^(?:payFinish|getPayFinish)\w*$/.test(fid)) return cleanPayFinish;
    if (/^(?:dp|dianping)/.test(fid)) return cleanDianping;
    return null;
  }

  /* ── H5 活动页净化（SSR 节点仅用样式隐藏，浮层安全剔除） ───────────────── */
  function patchActiveHtmlPage(rawHtml, url, prefs) {
    if (!prefs.clean_jd_ads || rawHtml.indexOf(H5_STYLE_TAG_ID) >= 0) {
      return rawHtml;
    }
    const isShopPage = url.indexOf(H5_SHOP_TOKEN) >= 0;
    const hideSelectors = isShopPage ? ['.quickLinks'] : [];
    let out = rawHtml;

    const marker = 'window.__react_data__ = ';
    const markerIdx = rawHtml.indexOf(marker);
    if (markerIdx >= 0) {
      const jsonStart = markerIdx + marker.length;
      const lineEnd = rawHtml.indexOf('\n', jsonStart);
      if (lineEnd > jsonStart) {
        let slice = rawHtml.slice(jsonStart, lineEnd).trimEnd();
        const hasSemi = slice.endsWith(';');
        if (hasSemi) slice = slice.slice(0, -1);

        let reactDoc = null;
        try {
          reactDoc = JSON.parse(slice);
        } catch (_) {
          reactDoc = null;
        }
        const activity = reactDoc && isPlainObject(reactDoc.activityData) ? reactDoc.activityData : null;
        if (activity && Array.isArray(activity.floorList)) {
          if (!isShopPage) {
            const feedFloor = activity.floorList.find(
              (f) => f && isPlainObject(f.providerData) && Array.isArray(f.providerData.tabList)
            );
            if (feedFloor) {
              const hiddenIds = new Set();
              for (let i = 0; i < activity.floorList.length; i += 1) {
                const fl = activity.floorList[i];
                if (fl && fl !== feedFloor && fl.moduleId != null) {
                  hiddenIds.add(String(fl.moduleId));
                }
              }
              try {
                const pageGroups = JSON.parse(activity.paginationFlrs || '[]');
                if (Array.isArray(pageGroups)) {
                  for (let i = 0; i < pageGroups.length; i += 1) {
                    const group = pageGroups[i];
                    if (!Array.isArray(group)) continue;
                    for (let j = 0; j < group.length; j += 1) {
                      hiddenIds.add(String(group[j]));
                    }
                  }
                }
              } catch (_) {}
              hiddenIds.delete(String(feedFloor.moduleId));
              hiddenIds.forEach((id) => {
                if (/^\d+$/.test(id)) hideSelectors.push('.module_' + id);
              });
            }
          }

          const isFloat = (f) => f && f.template === 'floatLayer';
          if (
            activity.floorList.some(isFloat) ||
            (Array.isArray(activity.floatLayerList) && activity.floatLayerList.length > 0)
          ) {
            activity.floorList = activity.floorList.filter((f) => !isFloat(f));
            if (Array.isArray(activity.orderedFloorList)) {
              activity.orderedFloorList = activity.orderedFloorList.filter((f) => !isFloat(f));
            }
            activity.floatLayerList = [];
            if (Object.prototype.hasOwnProperty.call(activity, 'haveFloatLayer')) {
              activity.haveFloatLayer = false;
            }
            const safeJson = JSON.stringify(reactDoc)
              .replace(/<\//g, '<\\/')
              .replace(/\u2028/g, '\\u2028')
              .replace(/\u2029/g, '\\u2029');
            out =
              rawHtml.slice(0, jsonStart) + safeJson + (hasSemi ? ';' : '') + rawHtml.slice(lineEnd);
          }
        }
      }
    }

    if (hideSelectors.length > 0) {
      const headClose = out.indexOf('</head>');
      if (headClose > 0) {
        out =
          out.slice(0, headClose) +
          '<style id="' +
          H5_STYLE_TAG_ID +
          '">' +
          hideSelectors.join(',') +
          '{display:none!important}</style>' +
          out.slice(headClose);
      }
    }
    return out;
  }

  /* ── 主入口调度 ───────────────────────────────────────────────────────── */
  function main() {
    const req = typeof $request !== 'undefined' && $request ? $request : null;
    const url = req && req.url ? String(req.url) : '';
    if (!url) {
      finishOnce({});
      return;
    }

    if (typeof $response === 'undefined') {
      if (/^https?:\/\/pro\.m\.jd\.com\/rulehub-jd-panel(?:\/|\?|$)/.test(url)) {
        handlePanelRequest(url);
      } else {
        finishOnce({});
      }
      return;
    }

    const rawBody = $response && typeof $response.body === 'string' ? $response.body : '';
    if (rawBody.length < 10) {
      finishOnce({});
      return;
    }

    const prefs = PreferenceStore.resolve().prefs;

    if (
      url.indexOf('/mall/active/' + H5_SHOP_TOKEN + '/') >= 0 ||
      url.indexOf('/mall/active/' + H5_NEW_TOKEN + '/') >= 0
    ) {
      replyPatchedBody(rawBody, patchActiveHtmlPage(rawBody, url, prefs));
      return;
    }

    const fid = extractFunctionId(url);
    if (!fid) {
      finishOnce({});
      return;
    }

    if (fid === 'wareBusiness' || fid === 'asyncWare') {
      replyPatchedBody(rawBody, patchWarePayload(rawBody, fid, prefs));
      return;
    }

    if (fid === 'basicConfig') {
      replyPatchedBody(rawBody, patchBasicConfigText(rawBody, prefs));
      return;
    }

    if (/^uniformRecommend/.test(fid) && !/[?&]appid=MessageCenter(?:&|$)/i.test(url)) {
      const targetFeed =
        /^uniformRecommend(?:6|93|9[a-z]?)$/.test(fid) ||
        (fid === 'uniformRecommend' &&
          (rawBody.indexOf('recommend_message_tab') >= 0 ||
            (rawBody.indexOf('"userFlagInfo"') >= 0 && rawBody.indexOf('"isRetry"') >= 0)));
      if (!targetFeed) {
        finishOnce({});
        return;
      }
    }

    const handler = resolveDispatcher(fid);
    if (!handler) {
      finishOnce({});
      return;
    }

    const fastRe =
      FAST_SKIP_PATTERNS[fid] ||
      (/^hours_feeds_\d+$/.test(fid)
        ? /Operation_Tags|HotProductFloor|CMS_Banner|Retail_Hot_Products|"floorStyle":"?92\b/
        : null);
    if (fastRe && !fastRe.test(rawBody)) {
      finishOnce({});
      return;
    }

    const firstChar = rawBody.charAt(0) === '{' ? '{' : rawBody.trimStart().charAt(0);
    if (firstChar !== '{') {
      finishOnce({});
      return;
    }

    let doc;
    try {
      doc = JSON.parse(rawBody);
    } catch (_) {
      finishOnce({});
      return;
    }
    if (!isPlainObject(doc)) {
      finishOnce({});
      return;
    }

    const ua = getHeaderIgnoreCase(req.headers, 'user-agent');
    const mutated = handler(doc, {
      url: url,
      functionId: fid,
      prefs: prefs,
      isWaimaiApp: /JDWaimai/i.test(ua),
    });

    replyPatchedBody(rawBody, mutated === true ? JSON.stringify(doc) : null);
  }

  try {
    main();
  } catch (err) {
    console.log('[JingDongPure] error: ' + (err && err.stack ? err.stack : String(err)));
    finishOnce({});
  }
})();
