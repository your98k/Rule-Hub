/**
 * YoukuPure.js — Rule-Hub 优酷视频 Stash 原生净化脚本
 * 作者：your98k（https://github.com/your98k/Rule-Hub）
 * 说明：纯 Stash 原生运行时实现（无跨客户端适配层），负责：
 *   1. Orange 云控索引接管与本地虚拟配置下发（含 RFC 1321 MD5 校验）
 *   2. 47 项 Stash 原生参数与 App 内 H5 开关面板双向持久化同步
 *   3. 各 MTOP 界面响应的按需精细净化与面板入口幂等注入
 */
(function () {
  'use strict';

  const YOUKU_APP_KEY = '23569910';
  const STORAGE_PREFS = 'RuleHub.YoukuPure.Prefs.v1';
  const STORAGE_STASH_ARGS = 'RuleHub.YoukuPure.StashArgs.v1';
  const STORAGE_ORANGE_META = 'RuleHub.YoukuPure.OrangeMeta.v1';

  const PANEL_ORIGIN_PATH = 'https://activity.youku.com/yk-pure-panel';
  const PANEL_LAUNCH_URL =
    PANEL_ORIGIN_PATH +
    '?unic_co=h5&shouldHideNavigationBar=1&hideNavigatorBar=true&hideTitleBar=true';
  const PANEL_ENTRY_ID = 998601;

  const DEFAULT_ORANGE_VERSION = '2120261220120000000';
  const DEFAULT_ORANGE_CREATED = '1797741000000';

  const DROP_RESPONSE_HEADERS = new Set([
    'content-length',
    'content-encoding',
    'transfer-encoding',
    'connection',
    'etag',
    'digest',
    'content-md5',
  ]);

  /* ── 8 组 46 项界面净化开关定义 ───────────────────────────────────────── */
  const SWITCH_GROUPS = [
    {
      label: '底栏',
      items: [
        { key: 'hide_tab_short_drama', title: '底栏「短剧」Tab', desc: '隐藏底部导航栏中的短剧标签' },
        { key: 'hide_tab_vip', title: '底栏「会员」Tab', desc: '隐藏底部导航栏中的会员标签' },
        { key: 'hide_tab_find_movie', title: '底栏「淘好片」Tab', desc: '隐藏底部导航栏中的淘好片标签' },
      ],
    },
    {
      label: '首页',
      items: [
        { key: 'hide_home_study_icon', title: '顶栏「学习时刻」图标', desc: '隐藏首页搜索栏右侧学习时刻运营图标' },
        { key: 'hide_home_float_ball', title: '首页活动悬浮球', desc: '隐藏首页边缘浮动活动入口球' },
        { key: 'hide_home_promo', title: '「老朋友限时特惠」横幅', desc: '隐藏首页顶部会员特惠横幅卡片' },
      ],
    },
    {
      label: '首页侧边栏',
      items: [
        { key: 'hide_sidebar_coin', title: '「酷金币兑好礼」', desc: '隐藏首页左侧边栏酷金币签到与任务模块' },
        { key: 'hide_sidebar_merch', title: '「周边好物」', desc: '隐藏首页左侧边栏优酷购、小卡与周边模块' },
        { key: 'hide_sidebar_game', title: '「即点即玩」', desc: '隐藏首页左侧边栏小游戏与抽奖模块' },
      ],
    },
    {
      label: '搜索页',
      items: [
        { key: 'hide_search_preset', title: '搜索框预设热词', desc: '隐藏首页与搜索框默认填充推荐词' },
        { key: 'hide_search_ai_icon', title: '搜索主页左上角 AI 图标', desc: '隐藏搜索主页顶部左侧 AI 入口图标' },
        { key: 'hide_search_ai_bubble', title: '「欢迎使用 AI 搜索」气泡', desc: '隐藏搜索主页 AI 引导气泡与提问推荐词' },
        { key: 'hide_search_result_ai', title: '搜索结果「问 AI」入口', desc: '隐藏搜索结果页右上角问 AI 按钮' },
        { key: 'hide_search_discover', title: '「搜索发现」', desc: '隐藏搜索主页搜索发现热词区' },
        { key: 'hide_search_rank', title: '「榜单」', desc: '隐藏搜索主页热搜、电视剧与动漫榜单区' },
        { key: 'hide_search_filter', title: '「筛选找片」', desc: '隐藏搜索主页筛选找片入口块' },
        { key: 'hide_search_short_video_tab', title: '搜索结果「短视频」Tab', desc: '隐藏搜索结果顶部短视频分类标签' },
        { key: 'hide_search_rel_search', title: '搜索结果「相关搜索」', desc: '隐藏搜索结果信息流中的相关搜索词卡' },
        { key: 'hide_search_rel_works', title: '搜索结果「相关作品」', desc: '隐藏搜索结果中的相关作品推荐块' },
        { key: 'hide_search_rel_short_video', title: '搜索结果「相关短视频」', desc: '隐藏搜索结果中的相关短视频横滑块' },
        { key: 'hide_search_more_works', title: '搜索结果「更多影视作品」', desc: '隐藏搜索结果底部更多影视作品推荐流' },
      ],
    },
    {
      label: '我的页',
      items: [
        { key: 'hide_mine_hot', title: '「畅享热播好内容」', desc: '隐藏我的页热播剧集横滑卡片' },
        { key: 'hide_mine_promo', title: '「会员特惠」横条', desc: '隐藏我的页会员特惠与红包引导条' },
        { key: 'hide_mine_vip_benefit', title: '「会员权益」', desc: '隐藏我的页九宫格中的会员权益列' },
        { key: 'hide_mine_activity', title: '「兴趣活动」', desc: '隐藏我的页九宫格中的兴趣活动列' },
        { key: 'hide_mine_welfare', title: '「福利中心」', desc: '隐藏我的页九宫格中的福利中心列' },
        { key: 'hide_mine_exclusive_rec', title: '「今日给您的专属推荐」', desc: '隐藏我的页今日专属推荐剧集区' },
        { key: 'hide_mine_guess_like', title: '「猜你喜欢」', desc: '隐藏我的页底部猜你喜欢分页信息流' },
      ],
    },
    {
      label: '会员页',
      items: [
        { key: 'hide_vip_coin', title: '「酷金币兑好物」', desc: '隐藏会员页中的酷金币兑好物与任务模块' },
      ],
    },
    {
      label: '播放页',
      items: [
        { key: 'hide_play_free_flow', title: '「我要免流量」提示', desc: '隐藏移动网络播放时的免流量推广条' },
        { key: 'hide_play_vip_banner', title: '「88VIP 开通横幅与按钮」', desc: '隐藏播放器下方 88VIP 大黑卡与折叠开通按钮' },
        { key: 'hide_play_highlights_tab', title: '播放页「看点」Tab', desc: '隐藏播放页顶部看点标签' },
        { key: 'hide_play_direct_card', title: '播放页「直通卡」Tab', desc: '隐藏播放页顶部直通卡标签' },
        { key: 'hide_play_bookmark', title: '播放页「抽书签」Tab', desc: '隐藏播放页顶部抽书签标签' },
        { key: 'hide_play_role_wall', title: '播放页「角色墙」Tab', desc: '隐藏播放页顶部角色墙标签' },
        { key: 'hide_play_cloud_merch', title: '播放页「云周边」Tab', desc: '隐藏播放页顶部云周边标签' },
        { key: 'hide_play_match_game', title: '播放页「对对碰」Tab', desc: '隐藏播放页顶部对对碰标签' },
        { key: 'hide_play_club', title: '播放页「剧乐部」Tab', desc: '隐藏播放页顶部剧乐部标签' },
        { key: 'hide_play_star_card', title: '播放页「星星卡」Tab', desc: '隐藏播放页顶部星星卡标签' },
        { key: 'hide_play_other_tabs', title: '播放页其他运营活动 Tab', desc: '隐藏其余非核心跳转类运营活动标签' },
        { key: 'hide_play_behind_scenes', title: '花絮与精彩片段', desc: '隐藏选集下方花絮、专访与精彩片段卡' },
        { key: 'hide_play_extra_clips', title: '周边与专题视频', desc: '隐藏选集下方衍生周边与专题视频卡' },
        { key: 'hide_play_rank', title: '播放页榜单', desc: '隐藏播放页下方热度与分类排行榜单' },
        { key: 'hide_play_rec', title: '「为你推荐」', desc: '隐藏播放页底部为你推荐剧集流' },
      ],
    },
    {
      label: '讨论区',
      items: [
        { key: 'hide_cmt_notice', title: '讨论区顶部滚动公告', desc: '隐藏讨论区顶部新剧与活动横幅公告' },
        { key: 'hide_cmt_topic', title: '「主创团建 / 热聊」', desc: '隐藏讨论区主创团建及话题互动横卡' },
      ],
    },
  ];

  const UI_SWITCH_KEYS = [];
  const DEFAULT_PREFS = { show_inapp_panel: true };
  for (let i = 0; i < SWITCH_GROUPS.length; i += 1) {
    const groupItems = SWITCH_GROUPS[i].items;
    for (let j = 0; j < groupItems.length; j += 1) {
      const k = groupItems[j].key;
      UI_SWITCH_KEYS.push(k);
      DEFAULT_PREFS[k] = true;
    }
  }
  const ALL_PREF_KEYS = Object.keys(DEFAULT_PREFS);

  /* ── 通用工具与单次 $done 保护 ─────────────────────────────────────────── */
  let doneInvoked = false;

  function finishOnce(payload) {
    if (doneInvoked) return;
    doneInvoked = true;
    $done(payload === undefined ? {} : payload);
  }

  function replySynthetic(status, contentType, body) {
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

  function replyModifiedBody(origText, nextText) {
    if (typeof nextText !== 'string' || nextText === origText) {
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

  function readStorageJson(key) {
    try {
      const raw = $persistentStore.read(key);
      if (typeof raw !== 'string' || !raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function writeStorageJson(key, value) {
    try {
      return $persistentStore.write(JSON.stringify(value), key);
    } catch (_) {
      return false;
    }
  }

  function toBool(raw, fallback) {
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'number') return raw !== 0;
    if (typeof raw === 'string') {
      const token = raw.trim().toLowerCase();
      if (token === 'true' || token === '1' || token === 'on' || token === 'yes') return true;
      if (token === 'false' || token === '0' || token === 'off' || token === 'no') return false;
    }
    return fallback;
  }

  function getHeaderCaseInsensitive(headers, targetName) {
    if (!headers || typeof headers !== 'object') return '';
    const lower = targetName.toLowerCase();
    const keys = Object.keys(headers);
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i].toLowerCase() === lower) {
        return headers[keys[i]] == null ? '' : String(headers[keys[i]]);
      }
    }
    return '';
  }

  function parseQueryParams(url) {
    const out = {};
    const qIdx = url.indexOf('?');
    if (qIdx < 0) return out;
    const hashIdx = url.indexOf('#', qIdx);
    const query = hashIdx >= 0 ? url.slice(qIdx + 1, hashIdx) : url.slice(qIdx + 1);
    if (!query) return out;
    const pairs = query.split('&');
    for (let i = 0; i < pairs.length; i += 1) {
      const part = pairs[i];
      if (!part) continue;
      const eq = part.indexOf('=');
      const rawKey = eq >= 0 ? part.slice(0, eq) : part;
      const rawVal = eq >= 0 ? part.slice(eq + 1) : '';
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

  /* ── 双向同步配置管理器（Stash 参数表单 ↔ App 内面板） ────────────────── */
  function readIncomingStashArgs() {
    const result = {};
    if (typeof $argument !== 'string' || !$argument.trim()) return result;
    const trimmed = $argument.trim();
    let parsed = null;
    try {
      parsed = JSON.parse(trimmed);
    } catch (_) {
      return result;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return result;
    for (let i = 0; i < ALL_PREF_KEYS.length; i += 1) {
      const k = ALL_PREF_KEYS[i];
      if (Object.prototype.hasOwnProperty.call(parsed, k)) {
        result[k] = toBool(parsed[k], DEFAULT_PREFS[k]);
      }
    }
    return result;
  }

  const PreferenceStore = {
    resolve() {
      const incoming = readIncomingStashArgs();
      const prevArgs = readStorageJson(STORAGE_STASH_ARGS) || {};
      const storedPrefs = readStorageJson(STORAGE_PREFS) || {};

      const nextArgs = Object.assign({}, prevArgs);
      const nextPrefs = Object.assign({}, storedPrefs);
      let argsDirty = false;
      let prefsDirty = false;

      const incomingKeys = Object.keys(incoming);
      for (let i = 0; i < incomingKeys.length; i += 1) {
        const k = incomingKeys[i];
        const v = incoming[k];
        if (Object.prototype.hasOwnProperty.call(prevArgs, k)) {
          if (prevArgs[k] !== v) {
            nextArgs[k] = v;
            nextPrefs[k] = v;
            argsDirty = true;
            prefsDirty = true;
          }
        } else {
          nextArgs[k] = v;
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
      return effective;
    },

    updateKey(key, value) {
      if (UI_SWITCH_KEYS.indexOf(key) < 0) return null;
      const current = this.resolve();
      const storedPrefs = readStorageJson(STORAGE_PREFS) || {};
      const nextVal = toBool(value, DEFAULT_PREFS[key]);
      storedPrefs[key] = nextVal;
      writeStorageJson(STORAGE_PREFS, storedPrefs);
      current[key] = nextVal;
      return current;
    },

    updateAll(value) {
      const current = this.resolve();
      const storedPrefs = readStorageJson(STORAGE_PREFS) || {};
      const nextVal = toBool(value, true);
      for (let i = 0; i < UI_SWITCH_KEYS.length; i += 1) {
        const k = UI_SWITCH_KEYS[i];
        storedPrefs[k] = nextVal;
        current[k] = nextVal;
      }
      writeStorageJson(STORAGE_PREFS, storedPrefs);
      return current;
    },

    resetToStash() {
      const incoming = readIncomingStashArgs();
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

  /* ── 原创 App 内 H5 配置面板 ──────────────────────────────────────────── */
  function buildPanelHtml(prefs) {
    const groupsJson = JSON.stringify(SWITCH_GROUPS).replace(/</g, '\\u003c');
    const prefsJson = JSON.stringify(prefs).replace(/</g, '\\u003c');
    const totalCount = UI_SWITCH_KEYS.length;

    return (
      '<!doctype html>' +
      '<html lang="zh-CN">' +
      '<head>' +
      '<meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">' +
      '<meta name="color-scheme" content="light dark">' +
      '<title>Youku</title>' +
      '<style>' +
      ':root{' +
      '--surface-canvas:#f4f5f8;--surface-card:#ffffff;--surface-muted:#e9ebf1;' +
      '--ink-primary:#121318;--ink-secondary:#686d7a;--line-hairline:rgba(18,19,24,.09);' +
      '--accent:#1c7ef6;--track-off:#d4d8e2;--pill-bg:rgba(28,126,246,.12);--pill-ink:#1468d4;' +
      '--toast-bg:rgba(22,24,30,.92);--toast-ink:#f6f7fa;--card-shadow:0 1px 2px rgba(16,24,40,.04);' +
      '}' +
      '@media(prefers-color-scheme:dark){:root{' +
      '--surface-canvas:#090a0d;--surface-card:#15171c;--surface-muted:#22262f;' +
      '--ink-primary:#f2f4f8;--ink-secondary:#9298a6;--line-hairline:rgba(255,255,255,.08);' +
      '--accent:#2e8dff;--track-off:#303540;--pill-bg:rgba(46,141,255,.18);--pill-ink:#76b4ff;' +
      '--toast-bg:rgba(42,46,56,.94);--toast-ink:#f5f7fb;--card-shadow:none;' +
      '}}' +
      '*,*::before,*::after{box-sizing:border-box;-webkit-tap-highlight-color:transparent}' +
      'html,body{margin:0;padding:0;background:var(--surface-canvas);color:var(--ink-primary);' +
      'font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC",sans-serif;' +
      '-webkit-font-smoothing:antialiased}' +
      '.topbar{position:sticky;top:0;z-index:20;padding-top:env(safe-area-inset-top);' +
      'background:color-mix(in srgb,var(--surface-canvas) 88%,transparent);' +
      '-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);' +
      'border-bottom:.5px solid var(--line-hairline)}' +
      '.topbar-inner{height:46px;padding:0 10px;display:grid;grid-template-columns:64px 1fr 64px;align-items:center}' +
      '.nav-back{justify-self:start;width:38px;height:38px;border:0;border-radius:10px;background:transparent;' +
      'color:var(--ink-primary);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}' +
      '.nav-back:active{background:var(--surface-muted)}' +
      '.nav-title{justify-self:center;font-size:17px;font-weight:650;letter-spacing:.15px}' +
      '.nav-badge{justify-self:end;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;' +
      'padding:4px 8px;border-radius:999px;background:var(--pill-bg);color:var(--pill-ink);white-space:nowrap}' +
      '.page{max-width:680px;margin:0 auto;padding:12px 14px calc(38px + env(safe-area-inset-bottom))}' +
      '.hint{margin:2px 4px 14px;text-align:center;font-size:12px;color:var(--ink-secondary);line-height:1.45}' +
      '.actions{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:18px}' +
      '.act-btn{border:0;border-radius:12px;padding:10px 6px;font-size:13px;font-weight:600;' +
      'background:var(--surface-muted);color:var(--ink-primary);cursor:pointer;transition:transform .12s,opacity .12s}' +
      '.act-btn:active{transform:scale(.97);opacity:.78}' +
      '.group{margin-bottom:18px}' +
      '.group-hd{margin:0 8px 7px;display:flex;align-items:center;justify-content:space-between;' +
      'font-size:12px;font-weight:650;color:var(--ink-secondary);letter-spacing:.2px}' +
      '.group-cnt{font-variant-numeric:tabular-nums;font-weight:500;opacity:.85}' +
      '.sheet{background:var(--surface-card);border-radius:16px;overflow:hidden;box-shadow:var(--card-shadow)}' +
      '.item{display:flex;align-items:center;justify-content:space-between;gap:14px;' +
      'padding:13px 15px;border-bottom:.5px solid var(--line-hairline)}' +
      '.item:last-child{border-bottom:0}' +
      '.item-meta{min-width:0;flex:1}' +
      '.item-name{font-size:15px;font-weight:550;line-height:1.3}' +
      '.item-desc{margin-top:3px;font-size:12px;color:var(--ink-secondary);line-height:1.38}' +
      '.toggle{position:relative;flex:0 0 50px;width:50px;height:30px;display:inline-block}' +
      '.toggle input{position:absolute;opacity:0;width:0;height:0}' +
      '.track{position:absolute;inset:0;border-radius:999px;background:var(--track-off);transition:background .18s ease}' +
      '.track::after{content:"";position:absolute;left:2px;top:2px;width:26px;height:26px;border-radius:50%;' +
      'background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.22);transition:transform .18s ease}' +
      '.toggle input:checked+.track{background:var(--accent)}' +
      '.toggle input:checked+.track::after{transform:translateX(20px)}' +
      '.footer{margin:26px 8px 0;text-align:center;color:var(--ink-secondary);font-size:12px;line-height:1.65}' +
      '.footer-brand{font-weight:600;color:var(--ink-primary);opacity:.85}' +
      '.footer-link{display:inline-block;margin-top:4px;color:var(--accent);text-decoration:none;font-weight:550}' +
      '.toast{position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));' +
      'transform:translate(-50%,14px);opacity:0;pointer-events:none;z-index:40;' +
      'padding:9px 16px;border-radius:999px;background:var(--toast-bg);color:var(--toast-ink);' +
      'font-size:13px;font-weight:500;transition:opacity .18s ease,transform .18s ease}' +
      '.toast.visible{opacity:1;transform:translate(-50%,0)}' +
      '</style>' +
      '</head>' +
      '<body>' +
      '<header class="topbar">' +
      '<div class="topbar-inner">' +
      '<button type="button" class="nav-back" id="btnBack" aria-label="返回">' +
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M15 18l-6-6 6-6"/>' +
      '</svg>' +
      '</button>' +
      '<div class="nav-title">Youku</div>' +
      '<div class="nav-badge" id="activeBadge">0/' +
      totalCount +
      '</div>' +
      '</div>' +
      '</header>' +
      '<main class="page">' +
      '<p class="hint">修改配置后请重启优酷 App 以确保全部生效</p>' +
      '<section class="actions">' +
      '<button type="button" class="act-btn" id="btnHideAll">全部隐藏</button>' +
      '<button type="button" class="act-btn" id="btnShowAll">全部恢复</button>' +
      '<button type="button" class="act-btn" id="btnReset">恢复默认</button>' +
      '</section>' +
      '<div id="groupsRoot"></div>' +
      '<footer class="footer">' +
      '<div class="footer-brand">Rule-Hub · Stash 原生优酷净化</div>' +
      '<div>维护者：your98k</div>' +
      '<a class="footer-link" href="https://github.com/your98k/Rule-Hub" target="_blank" rel="noopener noreferrer">github.com/your98k/Rule-Hub</a>' +
      '</footer>' +
      '</main>' +
      '<div class="toast" id="toast" role="status" aria-live="polite"></div>' +
      '<script>' +
      '(function(){' +
      'var GROUP_DATA=' +
      groupsJson +
      ';' +
      'var state=' +
      prefsJson +
      ';' +
      'var TOTAL=' +
      totalCount +
      ';' +
      'var root=document.getElementById("groupsRoot");' +
      'var badge=document.getElementById("activeBadge");' +
      'var toastEl=document.getElementById("toast");' +
      'var toastTimer=null;' +
      'var inputs={};' +
      'var groupCounters=[];' +
      'function notify(msg){' +
      'toastEl.textContent=msg;' +
      'toastEl.classList.add("visible");' +
      'clearTimeout(toastTimer);' +
      'toastTimer=setTimeout(function(){toastEl.classList.remove("visible");},1700);' +
      '}' +
      'function closePage(){' +
      'var methods=["Base.close","WVBase.close","WVNavigation.pop","WVNavigator.pop","DYKWebView.close"];' +
      'try{' +
      'if(window.__windvane__&&typeof window.__windvane__.call==="function"){' +
      'for(var i=0;i<methods.length;i++){try{window.__windvane__.call(methods[i],{});}catch(_){}}' +
      '}else if(window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.WindVaneCallNative){' +
      'var handler=window.webkit.messageHandlers.WindVaneCallNative;' +
      'for(var j=0;j<methods.length;j++){try{handler.postMessage({name:methods[j],params:"{}"});}catch(_){}}' +
      '}' +
      'if(window.WindVane&&typeof window.WindVane.call==="function"){' +
      'try{window.WindVane.call("Base","close",{});}catch(_){}' +
      'try{window.WindVane.call("WVBase","close",{});}catch(_){}' +
      '}' +
      '}catch(_){}' +
      'try{if(history.length>1)history.back();}catch(_){}' +
      'try{window.close();}catch(_){}' +
      '}' +
      'function refreshCounters(){' +
      'var totalOn=0;' +
      'for(var i=0;i<GROUP_DATA.length;i++){' +
      'var items=GROUP_DATA[i].items;' +
      'var on=0;' +
      'for(var j=0;j<items.length;j++){if(state[items[j].key])on++;}' +
      'totalOn+=on;' +
      'groupCounters[i].textContent=on+"/"+items.length;' +
      '}' +
      'badge.textContent=totalOn+"/"+TOTAL;' +
      '}' +
      'function syncInputs(){' +
      'var keys=Object.keys(inputs);' +
      'for(var i=0;i<keys.length;i++){inputs[keys[i]].checked=!!state[keys[i]];}' +
      'refreshCounters();' +
      '}' +
      'function buildDom(){' +
      'var frag=document.createDocumentFragment();' +
      'for(var i=0;i<GROUP_DATA.length;i++){' +
      'var g=GROUP_DATA[i];' +
      'var sec=document.createElement("section");sec.className="group";' +
      'var hd=document.createElement("div");hd.className="group-hd";' +
      'var gt=document.createElement("span");gt.textContent=g.label;' +
      'var gc=document.createElement("span");gc.className="group-cnt";' +
      'groupCounters.push(gc);hd.appendChild(gt);hd.appendChild(gc);' +
      'var sheet=document.createElement("div");sheet.className="sheet";' +
      'for(var j=0;j<g.items.length;j++){' +
      '(function(it){' +
      'var row=document.createElement("div");row.className="item";' +
      'var meta=document.createElement("div");meta.className="item-meta";' +
      'var nm=document.createElement("div");nm.className="item-name";nm.textContent=it.title;' +
      'var ds=document.createElement("div");ds.className="item-desc";ds.textContent=it.desc;' +
      'meta.appendChild(nm);meta.appendChild(ds);' +
      'var label=document.createElement("label");label.className="toggle";' +
      'var inp=document.createElement("input");inp.type="checkbox";inp.checked=!!state[it.key];' +
      'inp.setAttribute("aria-label",it.title);' +
      'inp.addEventListener("change",function(){toggleSwitch(it.key,inp.checked);});' +
      'inputs[it.key]=inp;' +
      'var trk=document.createElement("span");trk.className="track";' +
      'label.appendChild(inp);label.appendChild(trk);' +
      'row.appendChild(meta);row.appendChild(label);sheet.appendChild(row);' +
      '})(g.items[j]);' +
      '}' +
      'sec.appendChild(hd);sec.appendChild(sheet);frag.appendChild(sec);' +
      '}' +
      'root.appendChild(frag);refreshCounters();' +
      '}' +
      'function toggleSwitch(key,checked){' +
      'var prev=!!state[key];state[key]=!!checked;refreshCounters();' +
      'fetch("/yk-pure-panel/api/set?k="+encodeURIComponent(key)+"&v="+(checked?"1":"0"))' +
      '.then(function(r){if(!r.ok)throw new Error("http");return r.json();})' +
      '.then(function(j){if(j&&j.prefs){state=j.prefs;syncInputs();}notify("已保存");})' +
      '.catch(function(){state[key]=prev;syncInputs();notify("保存失败");});' +
      '}' +
      'function applyBatch(on){' +
      'fetch("/yk-pure-panel/api/batch?v="+(on?"1":"0"))' +
      '.then(function(r){if(!r.ok)throw new Error("http");return r.json();})' +
      '.then(function(j){if(j&&j.prefs){state=j.prefs;syncInputs();}notify(on?"已全部隐藏":"已全部恢复");})' +
      '.catch(function(){notify("操作失败");});' +
      '}' +
      'function applyReset(){' +
      'fetch("/yk-pure-panel/api/reset")' +
      '.then(function(r){if(!r.ok)throw new Error("http");return r.json();})' +
      '.then(function(j){if(j&&j.prefs){state=j.prefs;syncInputs();}notify("已恢复默认");})' +
      '.catch(function(){notify("重置失败");});' +
      '}' +
      'document.getElementById("btnBack").addEventListener("click",closePage);' +
      'document.getElementById("btnHideAll").addEventListener("click",function(){applyBatch(true);});' +
      'document.getElementById("btnShowAll").addEventListener("click",function(){applyBatch(false);});' +
      'document.getElementById("btnReset").addEventListener("click",applyReset);' +
      'buildDom();' +
      '})();' +
      '</script>' +
      '</body>' +
      '</html>'
    );
  }

  function handlePanelRequest(url) {
    if (url.indexOf('/yk-pure-panel/api/set') >= 0) {
      const qs = parseQueryParams(url);
      const key = qs.k || '';
      const rawVal = qs.v;
      const updated = PreferenceStore.updateKey(key, rawVal === '1' || rawVal === 'true');
      if (!updated) {
        replySynthetic(
          400,
          'application/json; charset=utf-8',
          JSON.stringify({ ok: false, error: 'unknown_key' })
        );
        return;
      }
      replySynthetic(
        200,
        'application/json; charset=utf-8',
        JSON.stringify({ ok: true, key: key, value: updated[key], prefs: updated })
      );
      return;
    }

    if (url.indexOf('/yk-pure-panel/api/batch') >= 0) {
      const qs = parseQueryParams(url);
      const flag = qs.v === '1' || qs.v === 'true';
      const updated = PreferenceStore.updateAll(flag);
      replySynthetic(
        200,
        'application/json; charset=utf-8',
        JSON.stringify({ ok: true, prefs: updated })
      );
      return;
    }

    if (url.indexOf('/yk-pure-panel/api/reset') >= 0) {
      const resetPrefs = PreferenceStore.resetToStash();
      replySynthetic(
        200,
        'application/json; charset=utf-8',
        JSON.stringify({ ok: true, prefs: resetPrefs })
      );
      return;
    }

    const prefs = PreferenceStore.resolve();
    replySynthetic(200, 'text/html; charset=utf-8', buildPanelHtml(prefs));
  }

  /* ── 原创纯 JS RFC 1321 MD5（用于 Orange 索引校验） ───────────────────── */
  const MD5_SHIFTS = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const MD5_K = new Uint32Array(64);
  for (let i = 0; i < 64; i += 1) {
    MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  function utf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i += 1) {
      let cp = str.charCodeAt(i);
      if (cp < 0x80) {
        out.push(cp);
      } else if (cp < 0x800) {
        out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      } else if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
        const low = str.charCodeAt(i + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          cp = 0x10000 + (((cp & 0x3ff) << 10) | (low & 0x3ff));
          i += 1;
          out.push(
            0xf0 | (cp >> 18),
            0x80 | ((cp >> 12) & 0x3f),
            0x80 | ((cp >> 6) & 0x3f),
            0x80 | (cp & 0x3f)
          );
        } else {
          out.push(0xef, 0xbf, 0xbd);
        }
      } else if (cp >= 0xdc00 && cp <= 0xdfff) {
        out.push(0xef, 0xbf, 0xbd);
      } else {
        out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      }
    }
    return out;
  }

  function wordToHexLE(word) {
    let hex = '';
    for (let shift = 0; shift < 32; shift += 8) {
      const byte = (word >>> shift) & 0xff;
      hex += (byte < 16 ? '0' : '') + byte.toString(16);
    }
    return hex;
  }

  function md5Hex(input) {
    const bytes = utf8Bytes(String(input));
    const bitLenLow = (bytes.length * 8) >>> 0;
    const bitLenHigh = Math.floor((bytes.length * 8) / 0x100000000) >>> 0;

    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0x00);

    for (let i = 0; i < 4; i += 1) bytes.push((bitLenLow >>> (i * 8)) & 0xff);
    for (let i = 0; i < 4; i += 1) bytes.push((bitLenHigh >>> (i * 8)) & 0xff);

    let h0 = 0x67452301;
    let h1 = 0xefcdab89;
    let h2 = 0x98badcfe;
    let h3 = 0x10325476;
    const words = new Uint32Array(16);

    for (let offset = 0; offset < bytes.length; offset += 64) {
      for (let w = 0; w < 16; w += 1) {
        const idx = offset + w * 4;
        words[w] =
          (bytes[idx] |
            (bytes[idx + 1] << 8) |
            (bytes[idx + 2] << 16) |
            (bytes[idx + 3] << 24)) >>>
          0;
      }

      let a = h0;
      let b = h1;
      let c = h2;
      let d = h3;

      for (let round = 0; round < 64; round += 1) {
        let mix;
        let slot;
        if (round < 16) {
          mix = (b & c) | (~b & d);
          slot = round;
        } else if (round < 32) {
          mix = (d & b) | (~d & c);
          slot = (5 * round + 1) % 16;
        } else if (round < 48) {
          mix = b ^ c ^ d;
          slot = (3 * round + 5) % 16;
        } else {
          mix = c ^ (b | ~d);
          slot = (7 * round) % 16;
        }
        const sum = (a + mix + MD5_K[round] + words[slot]) >>> 0;
        const rot = MD5_SHIFTS[round];
        const nextB = (b + (((sum << rot) | (sum >>> (32 - rot))) >>> 0)) >>> 0;
        a = d;
        d = c;
        c = b;
        b = nextB;
      }

      h0 = (h0 + a) >>> 0;
      h1 = (h1 + b) >>> 0;
      h2 = (h2 + c) >>> 0;
      h3 = (h3 + d) >>> 0;
    }

    return wordToHexLE(h0) + wordToHexLE(h1) + wordToHexLE(h2) + wordToHexLE(h3);
  }

  /* ── Alibaba Orange 云控索引接管与本地下发 ────────────────────────────── */
  const ORANGE_FILE_MAP = {
    orange: 'ykcfgorange.json',
    accs: 'ykcfgaccs.json',
    mtop_ios: 'ykcfgmtop.json',
    youku_network_config: 'ykcfgnet.json',
    YKAdUcConfig: 'ykcfgucad.json',
    soku_ios_orange: 'ykcfgsoku.json',
    youku_ad_config: 'ykcfgad.json',
    paster_ad_config: 'ykcfgpaster.json',
    'NovelAdSDK-iOS': 'ykcfgnoveli.json',
    NovelAdSDK: 'ykcfgnovel.json',
  };

  const ORANGE_PRIORITY_NS = new Set([
    'orange',
    'accs',
    'mtop_ios',
    'youku_network_config',
    'YKAdUcConfig',
    'soku_ios_orange',
  ]);

  const FILE_TO_ORANGE_NS = {};
  const nsNames = Object.keys(ORANGE_FILE_MAP);
  for (let i = 0; i < nsNames.length; i += 1) {
    FILE_TO_ORANGE_NS[ORANGE_FILE_MAP[nsNames[i]]] = nsNames[i];
  }

  const GATEWAY_HOSTS =
    'youku-acs.m.taobao.com,acs.youku.com,acs.youkuplay.com,acs.m.taobao.com,un-acs.youku.com';

  const ORANGE_CONTENT = {
    orange: {
      domain: '["acs.youku.com"]',
      enableArrivalRateMonitor: 'YES',
      enableChangeVersion: '1',
      httpEnableMD5Verify: '0',
      indexDiff: '2',
      indexEnvCheck: 'true',
      isNeedReport: '0',
      zhangliang: '0',
    },
    accs: {
      disable_http3_AB_switch: 'true',
      network_amdc_security_switch: 'false',
      network_fix_session_status_no_update: 'true',
      network_h3_black_list: GATEWAY_HOSTS,
      network_http_session_connect_multi_switch: 'true',
      network_https_proxy_switch: 'true',
      network_idle_callback_opti: 'true',
      network_ipv6_black_list_switch: 'false',
      network_localdns_switch: 'true',
      network_mp_biz_white_list: 'acs.youku.com,acs.m.taobao.com',
      network_multi_tnet_switch: 'false',
      network_off: 'true',
      network_switch_flow_opti: 'true',
      network_urlsession_domains:
        GATEWAY_HOSTS +
        ',heic.acs.youku.com,msgacs.youku.com,liangcang-material.alicdn.com,' +
        'ups.youku.com,dorangesource.alicdn.com,ykimg.alicdn.com,' +
        'vthumb.ykimg.com,activity.youku.com,m.ykimg.com',
    },
    mtop_ios: {
      directSendByNW: '0',
    },
    youku_network_config: {
      BlackHosts: GATEWAY_HOSTS,
      ExtendWhiteHostsEnable: '0',
      WhiteHosts: '',
      extendBlackHostsEnable: '1',
    },
    YKAdUcConfig: {
      disableLowTierDeviceDrawerAd: '1',
      disableLowTierDeviceWebPreload: '1',
      enableCoverPreload: '0',
      enableUrlUseWKWebView: '1',
      enableWebPreload: '0',
      needRequestUcAd: '0',
      ucAdAppCallWhiteList: 'youku://',
      ucAdFeedbackReportEnabled: '0',
      ucAdPlayReportEnabled: '0',
      ucAdTabPreloadReportEnabled: '0',
    },
    soku_ios_orange: {
      classicGaia: 'hd-classic-special-search-newarch',
      defaultPageBottomAdSwitch: '0',
      gaiaAdapter_Swift_Switch: '1',
      historyLines: '1',
      historyLines_lite: '3',
      historyNewLines: '3',
      launchNewArch: 'true',
      multi_search_show: '1',
      native2gaia_switch: '1',
      newVoice: '100,0,99',
      open_CacheNotification: '1',
      open_PlaySHisory: '1',
      open_PursueTeleplay: '1',
      open_search_smart_pay: '0',
      publicityGaia: 'publicity-search-newarch',
      sceneOfWeex2Gaia: 'search-kol-account-display,search-kol-account-display-new',
      searchNewArchDefaultPageDefinition: '1000,0,999',
      searchNewArchDefinition: '1000,0,999',
      searchViewAB: '100,0,79',
      search_Performance_Monitor_Switch: '1',
      search_UPassWord_Switch: '0',
      search_breakup_container: '1',
      search_dataCapture_Switch: '1',
      search_dataCapture_Switch2: '1',
      search_dataCapture_autoCompletion_Switch: '1',
      search_defaultStopAnimation_Switch: '1',
      search_default_ad: '0',
      search_default_atmosphere: '0',
      search_default_cache: '0',
      search_default_effective_time: '259200',
      search_feed_columAverage_switch: '0',
      search_instantRecommend_switch: '1',
      search_monitor_report_control_count: '0',
      search_multithread_new_plugins: '1',
      search_need_hide_voice: '1',
      search_new_result_loadPlugin_optimize: '1',
      search_noResult_bigWordsCard_Switch: '1',
      search_pagesmanager_active_switch: '1',
      search_playvv_switch: '1',
      search_result_cache: '1',
      search_result_cache2: '1',
      search_result_channel_page_optimization_switch: '1',
      search_result_double_column: '1',
      search_result_preload: '1',
      search_reulst_expiry_date: '172800',
      search_series_use_flutter: '1',
      search_voice_aliyun_sdk: '1',
      soku_default_onearch2: '1',
      soku_result_onearch2: '1',
      soku_simple_default_onearch2: '1',
      soku_simple_result_onearch2: '1',
      standardgaia_switch: '1',
      statisticsPageLoadTime: '100,0,10',
      use_new_feedback_url: '1',
      use_search_alarm: '1',
      use_search_card_blacklist: '0',
      use_search_detailed_infomation_monitor: '1',
      use_search_monitor: '0',
      use_search_monitor_report_control: '0',
      use_statistics_important_info: '1',
      voice_parsing_time_interval: '1',
      voice_waver_density: '10',
      voice_waver_line_count: '5',
      weex2Gaia: '100,0,99',
    },
    youku_ad_config: {
      enableCacheCsjToken: '0',
      enableHomeReplaceAdJson: '0',
      enableRquestCsjAd: '0',
      forbidHomeSwichControl: '0',
      initCsjTiming: '2',
    },
    paster_ad_config: {
      cache_pre_ad_csj: '0',
      enable_csj_shake: '0',
      mid_ad_csj: '0',
      post_ad_csj: '0',
    },
    'NovelAdSDK-iOS': {
      NovelAdSDKEnable: '0',
      WhitelistEnable: '0',
      enableBUnionSDK: '0',
    },
    NovelAdSDK: {
      NovelAdSDKEnable: '0',
      enableBUnionSDK: '0',
    },
  };

  const OrangeManager = {
    buildNamespacePayload(nsName, fileName, version, loadLevel) {
      const content = ORANGE_CONTENT[nsName];
      if (!content) return null;
      return JSON.stringify({
        appKey: YOUKU_APP_KEY,
        appVersion: '*',
        content: content,
        createTime: DEFAULT_ORANGE_CREATED,
        id: fileName.replace(/\.json$/i, ''),
        loadLevel: loadLevel || 'HIGH_INIT',
        name: nsName,
        resourceId: fileName,
        type: 'STANDARD',
        version: String(version || DEFAULT_ORANGE_VERSION),
      });
    },

    patchIndex(doc) {
      if (
        !doc ||
        typeof doc !== 'object' ||
        String(doc.appKey || '') !== YOUKU_APP_KEY ||
        !Array.isArray(doc.mergedNamespaces)
      ) {
        return null;
      }

      const metaMap = {};
      let modified = false;

      for (let i = 0; i < doc.mergedNamespaces.length; i += 1) {
        const entry = doc.mergedNamespaces[i];
        if (!entry || typeof entry !== 'object') continue;
        const fileName = ORANGE_FILE_MAP[entry.name];
        if (!fileName) continue;

        if (ORANGE_PRIORITY_NS.has(entry.name)) {
          entry.loadLevel = 'HIGH_INIT';
          entry.highLazy = 0;
        }
        const loadLevel = entry.loadLevel || 'HIGH_INIT';
        const version = String(entry.version || DEFAULT_ORANGE_VERSION);
        const bodyText = this.buildNamespacePayload(entry.name, fileName, version, loadLevel);
        if (!bodyText) continue;

        const digest = md5Hex(bodyText);
        entry.resourceId = fileName;
        entry.md5 = digest;
        metaMap[fileName] = {
          name: entry.name,
          version: version,
          loadLevel: loadLevel,
        };

        if (Array.isArray(entry.candidates)) {
          for (let j = 0; j < entry.candidates.length; j += 1) {
            const cand = entry.candidates[j];
            if (!cand || typeof cand !== 'object') continue;
            cand.resourceId = fileName;
            cand.version = version;
            cand.md5 = digest;
          }
        }
        modified = true;
      }

      if (!modified) return null;
      writeStorageJson(STORAGE_ORANGE_META, metaMap);
      return JSON.stringify(doc);
    },

    serveNamespace(url) {
      const m = url.match(/\/(ykcfg[a-z]+\.json)(?:\?|$)/i);
      if (!m || !m[1]) return false;
      const fileName = m[1].toLowerCase();
      const metaMap = readStorageJson(STORAGE_ORANGE_META) || {};
      const meta = metaMap[fileName];

      let nsName = FILE_TO_ORANGE_NS[fileName] || '';
      let version = DEFAULT_ORANGE_VERSION;
      let loadLevel = 'HIGH_INIT';
      if (meta && typeof meta === 'object') {
        if (typeof meta.name === 'string' && meta.name) nsName = meta.name;
        if (meta.version != null && String(meta.version)) version = String(meta.version);
        if (typeof meta.loadLevel === 'string' && meta.loadLevel) loadLevel = meta.loadLevel;
      }
      if (!nsName) return false;

      const bodyText = this.buildNamespacePayload(nsName, fileName, version, loadLevel);
      if (!bodyText) return false;
      replySynthetic(200, 'application/json; charset=utf-8', bodyText);
      return true;
    },
  };

  /* ── MTOP 界面响应净化管线 ────────────────────────────────────────────── */
  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  function forEachDataBucket(doc, visitor) {
    if (!isPlainObject(doc.data)) return false;
    let changed = false;
    const keys = Object.keys(doc.data);
    for (let i = 0; i < keys.length; i += 1) {
      const slot = doc.data[keys[i]];
      const bucket = slot && slot.data;
      if (!isPlainObject(bucket)) continue;
      if (visitor(bucket)) changed = true;
    }
    return changed;
  }

  function isYoukuGatewayRequest() {
    if (typeof $request === 'undefined' || !$request) return false;
    const headers = $request.headers || {};
    const appKey = getHeaderCaseInsensitive(headers, 'x-appkey');
    if (appKey) return appKey === YOUKU_APP_KEY;
    const ua = getHeaderCaseInsensitive(headers, 'user-agent');
    if (ua) return /Youku|KuFlix/i.test(ua);
    return false;
  }

  function shouldDropBottomTab(tab, prefs) {
    if (!isPlainObject(tab)) return false;
    const name = String(tab.typeName || '');
    const arg1 = String(tab.arg1 || '');
    const skin = String(tab.skinIdentityAssociated || '');
    const route = String(tab.clickRouteClassName || '');

    if (
      prefs.hide_tab_short_drama &&
      (name === '短剧' ||
        arg1 === 'dongtai0704_1' ||
        skin === 'MESSAGE' ||
        route.indexOf('YKNewDiscoveryViewController') >= 0)
    ) {
      return true;
    }
    if (
      prefs.hide_tab_vip &&
      (name === '会员' ||
        arg1 === 'vipswift_1' ||
        skin === 'VIP_MEMBER' ||
        route.indexOf('VIP_Main_ViewController') >= 0)
    ) {
      return true;
    }
    if (
      prefs.hide_tab_find_movie &&
      (name === '淘好片' ||
        arg1 === 'search_1' ||
        skin === 'DONGTAI' ||
        route.indexOf('YKFindMovieViewController') >= 0)
    ) {
      return true;
    }
    return false;
  }

  function cleanBottomNav(doc, prefs) {
    const navData =
      doc.data &&
      doc.data.model &&
      doc.data.model.configInfo &&
      doc.data.model.configInfo.bottomNavigate &&
      doc.data.model.configInfo.bottomNavigate.data;
    if (!navData || !Array.isArray(navData.bottomTabList)) return false;
    const kept = navData.bottomTabList.filter((tab) => !shouldDropBottomTab(tab, prefs));
    if (kept.length === navData.bottomTabList.length || kept.length < 2) return false;
    navData.bottomTabList = kept;
    return true;
  }

  function cleanHome(doc, prefs) {
    return forEachDataBucket(doc, (bucket) => {
      let changed = false;

      if (bucket.data && Array.isArray(bucket.data.indexPositionResult)) {
        const list = bucket.data.indexPositionResult;
        const kept = list.filter((entry) => {
          if (!isPlainObject(entry)) return true;
          const raw = JSON.stringify(entry);
          if (prefs.hide_home_study_icon && raw.indexOf('from=search_icon') >= 0) return false;
          if (prefs.hide_home_float_ball && raw.indexOf('from=home_ball') >= 0) return false;
          return true;
        });
        if (kept.length !== list.length) {
          bucket.data.indexPositionResult = kept;
          changed = true;
        }
      }

      if (Array.isArray(bucket.nodes)) {
        for (let i = 0; i < bucket.nodes.length; i += 1) {
          const section = bucket.nodes[i];
          if (!section || !Array.isArray(section.nodes)) continue;
          const list = section.nodes;
          const kept = list.filter((card) => {
            if (!isPlainObject(card)) return true;
            const grp = String((card.config && card.config.group) || '');
            const tName = String(card.typeName || '');
            if (
              tName.indexOf('广告') >= 0 ||
              tName.indexOf('AD_COMPONENT') >= 0 ||
              tName.indexOf('ADVIP') >= 0
            ) {
              return false;
            }
            if (card.data && (card.data.adParam || card.data.adAction)) return false;
            if (
              prefs.hide_home_promo &&
              (card.id === 53015 || card.type === 15048 || grp === 'HOMEVIPCARD')
            ) {
              return false;
            }
            return true;
          });
          if (kept.length !== list.length) {
            section.nodes = kept;
            changed = true;
          }
        }
      }
      return changed;
    });
  }

  function injectPanelShortcut(serviceSection) {
    if (!serviceSection || !Array.isArray(serviceSection.nodes) || !serviceSection.nodes[0]) {
      return false;
    }
    const items = serviceSection.nodes[0].nodes;
    if (!Array.isArray(items)) return false;
    if (items.some((n) => n && n.id === PANEL_ENTRY_ID)) return false;

    const settingsIdx = items.findIndex((n) => n && n.data && n.data.title === '设置');
    const refData = (settingsIdx >= 0 && items[settingsIdx] && items[settingsIdx].data) || {};

    const entryNode = {
      id: PANEL_ENTRY_ID,
      level: 3,
      type: 18051,
      data: {
        title: 'Youku',
        img:
          refData.img ||
          'http://liangcang-material.alicdn.com/prod/upload/a6e1c361b73449d8b3fffc25df1190f9.webp.png',
        darkImg:
          refData.darkImg ||
          'http://ykimg.alicdn.com/develop/image/2024-09-26/33b2e7d63843613771c69160406743b3.png',
        iconfont: refData.iconfont || '\uE743',
        extraExtend: { width: 72, height: 72 },
        loginOnJump: 0,
        turnImgPriority: '0',
        action: {
          type: 'JUMP_TO_URL',
          value: PANEL_LAUNCH_URL,
          reportDisabled: true,
          report: { index: 1 },
          extra: {
            enableAppendReport: 0,
            value: PANEL_LAUNCH_URL,
          },
        },
      },
    };

    items.unshift(entryNode);
    if (settingsIdx >= 3) {
      const moved = items.splice(settingsIdx + 1, 1)[0];
      if (moved) items.splice(3, 0, moved);
    }
    return true;
  }

  function cleanMineAndDrawer(doc, prefs) {
    return forEachDataBucket(doc, (bucket) => {
      if (!Array.isArray(bucket.nodes)) return false;
      let changed = false;

      for (let i = 0; i < bucket.nodes.length; i += 1) {
        const container = bucket.nodes[i];
        if (!container || !Array.isArray(container.nodes)) continue;
        const origLen = container.nodes.length;

        container.nodes = container.nodes.filter((card) => {
          if (!isPlainObject(card)) return true;
          const id = card.id;
          const type = card.type;
          const grp = String((card.config && card.config.group) || '');
          const headTitle = String(
            (card.nodes && card.nodes[0] && card.nodes[0].data && card.nodes[0].data.title) || ''
          );

          // 无条件横幅广告
          if (id === 22570 || type === 15054 || grp === 'GRBANNER') return false;

          // 首页侧边栏三模块
          if (prefs.hide_sidebar_coin && (id === 53757 || type === 18754)) return false;
          if (prefs.hide_sidebar_merch && (id === 53758 || type === 15055)) return false;
          if (prefs.hide_sidebar_game && (id === 53762 || type === 15056)) return false;

          // 我的页推广与剧集横条
          if (prefs.hide_mine_hot && (id === 52596 || headTitle === '畅享热播好内容')) return false;
          if (prefs.hide_mine_promo && (id === 50148 || grp === 'gghyhc')) return false;

          // 我的页九宫格列（会员权益 / 兴趣活动 / 福利中心）
          if (id === 48201 || type === 15051 || grp === '15051') {
            if (Array.isArray(card.nodes)) {
              const keptCols = card.nodes.filter((col) => {
                if (!isPlainObject(col)) return true;
                const colTitle = String((col.data && col.data.title) || '');
                if (prefs.hide_mine_vip_benefit && (col.id === 298329 || colTitle === '会员权益')) {
                  return false;
                }
                if (prefs.hide_mine_activity && (col.id === 298330 || colTitle === '兴趣活动')) {
                  return false;
                }
                if (prefs.hide_mine_welfare && (col.id === 298331 || colTitle === '福利中心')) {
                  return false;
                }
                return true;
              });
              if (keptCols.length !== card.nodes.length) {
                card.nodes = keptCols;
                changed = true;
              }
              if (card.nodes.length === 0) return false;
            } else if (
              prefs.hide_mine_vip_benefit &&
              prefs.hide_mine_activity &&
              prefs.hide_mine_welfare
            ) {
              return false;
            }
          }

          if (
            prefs.hide_mine_exclusive_rec &&
            (id === 51115 || headTitle === '今日给您的专属推荐')
          ) {
            return false;
          }
          if (prefs.hide_mine_guess_like && (type === 14400 || type === 14407)) return false;

          // 资产 · 服务卡片内注入 App 内配置面板入口
          if (prefs.show_inapp_panel && (id === 47765 || headTitle === '资产 · 服务')) {
            if (injectPanelShortcut(card)) changed = true;
          }
          return true;
        });

        if (container.nodes.length !== origLen) changed = true;
      }

      return changed;
    });
  }

  function isSearchAdCard(item) {
    if (!isPlainObject(item) || !isPlainObject(item.data)) return false;
    const d = item.data;
    return !!(
      d.defaultAdItem ||
      d.adAction ||
      d.ADSOURCE ||
      d.adParam ||
      String(d.feedShowAd || '') === '1' ||
      String(d.DSPNAME || '') === '广告'
    );
  }

  function cleanSearch(doc, prefs) {
    const payload = doc.data;
    if (!isPlainObject(payload)) return false;
    let changed = false;

    const meta = payload.data;
    if (isPlainObject(meta)) {
      if (isPlainObject(meta.globalControlParam) && meta.globalControlParam.closeAdvertisement !== true) {
        meta.globalControlParam.closeAdvertisement = true;
        changed = true;
      }
      if (
        prefs.hide_search_preset &&
        Array.isArray(meta.preloadKeywords) &&
        meta.preloadKeywords.length > 0
      ) {
        meta.preloadKeywords = [];
        changed = true;
      }
      if (prefs.hide_search_ai_icon && Object.prototype.hasOwnProperty.call(meta, 'agentEntrance')) {
        delete meta.agentEntrance;
        changed = true;
      }
      if (prefs.hide_search_ai_bubble) {
        if (Object.prototype.hasOwnProperty.call(meta, 'aiHintKeywords')) {
          delete meta.aiHintKeywords;
          changed = true;
        }
        if (isPlainObject(meta.agentEntrance)) {
          const guideFields = ['agentGuideWords', 'agentGuideBg', 'agentGuideBgLight'];
          for (let i = 0; i < guideFields.length; i += 1) {
            const field = guideFields[i];
            if (Object.prototype.hasOwnProperty.call(meta.agentEntrance, field)) {
              delete meta.agentEntrance[field];
              changed = true;
            }
          }
        }
      }
      if (
        prefs.hide_search_result_ai &&
        Object.prototype.hasOwnProperty.call(meta, 'agentTabEntranceDTO')
      ) {
        delete meta.agentTabEntranceDTO;
        changed = true;
      }
      if (prefs.hide_search_short_video_tab && Array.isArray(meta.tabs)) {
        const keptTabs = meta.tabs.filter((tab) => {
          if (!isPlainObject(tab)) return true;
          return String(tab.title || tab.objectTitle || '') !== '短视频';
        });
        if (keptTabs.length !== meta.tabs.length) {
          meta.tabs = keptTabs;
          changed = true;
        }
      }
    }

    if (Array.isArray(payload.nodes)) {
      const keptSections = [];
      for (let i = 0; i < payload.nodes.length; i += 1) {
        const section = payload.nodes[i];
        if (!isPlainObject(section)) {
          keptSections.push(section);
          continue;
        }
        const children = Array.isArray(section.nodes) ? section.nodes : [];
        const childTypes = new Set();
        for (let j = 0; j < children.length; j += 1) {
          if (children[j] && typeof children[j].type === 'number') {
            childTypes.add(children[j].type);
          }
        }
        const title = String(
          (children[0] && children[0].data && (children[0].data.areaTitle || children[0].data.title)) ||
            (section.data && section.data.areaTitle) ||
            ''
        );

        if (childTypes.has(1064) || childTypes.has(1042)) {
          changed = true;
          continue;
        }
        if (prefs.hide_search_discover && (childTypes.has(9063) || title === '搜索发现')) {
          changed = true;
          continue;
        }
        if (prefs.hide_search_filter && childTypes.has(9147)) {
          changed = true;
          continue;
        }
        if (prefs.hide_search_rank && childTypes.has(9119)) {
          changed = true;
          continue;
        }
        if (prefs.hide_search_rel_works && (childTypes.has(9006) || title === '相关作品')) {
          changed = true;
          continue;
        }
        if (prefs.hide_search_rel_short_video && (childTypes.has(9144) || title === '相关短视频')) {
          changed = true;
          continue;
        }
        if (
          prefs.hide_search_more_works &&
          (childTypes.has(9104) || childTypes.has(9145) || title === '更多影视作品')
        ) {
          changed = true;
          continue;
        }

        for (let j = 0; j < children.length; j += 1) {
          const child = children[j];
          if (!child || !Array.isArray(child.nodes)) continue;
          const keptCards = child.nodes.filter((card) => {
            if (isSearchAdCard(card)) return false;
            if (
              prefs.hide_search_rel_search &&
              card &&
              card.data &&
              String(card.data.titleName || '') === '相关搜索'
            ) {
              return false;
            }
            return true;
          });
          if (keptCards.length !== child.nodes.length) {
            child.nodes = keptCards;
            changed = true;
          }
        }

        keptSections.push(section);
      }

      if (keptSections.length !== payload.nodes.length) {
        payload.nodes = keptSections;
        changed = true;
      }
    }

    return changed;
  }

  function cleanSearchAiGate(doc, prefs) {
    if (!prefs.hide_search_ai_icon && !prefs.hide_search_ai_bubble) return false;
    if (!isPlainObject(doc.data) || doc.data.hitABTest === false) return false;
    doc.data.hitABTest = false;
    return true;
  }

  function cleanPlayerPreload(doc, prefs) {
    if (!prefs.hide_play_free_flow) return false;
    const model = doc.data && doc.data.modelData;
    if (!isPlainObject(model)) return false;
    const keys = [
      'monet-breaking-toast',
      'monet-breaking',
      'monet-breaking-page-enable',
      'playing-tip',
    ];
    let changed = false;
    for (let i = 0; i < keys.length; i += 1) {
      if (Object.prototype.hasOwnProperty.call(model, keys[i])) {
        delete model[keys[i]];
        changed = true;
      }
    }
    return changed;
  }

  function shouldDropPlayerTab(tab, prefs) {
    if (!isPlainObject(tab)) return false;
    const code = String(tab.code || '');
    const title = String(tab.title || '');
    if (code === 'detail' || code === 'planet') return false;
    if (code === 'list' || title === '看点') return !!prefs.hide_play_highlights_tab;
    if (title === '直通卡' || code.indexOf('ztk') === 0) return !!prefs.hide_play_direct_card;
    if (title === '抽书签' || code.indexOf('csq') === 0) return !!prefs.hide_play_bookmark;
    if (title === '角色墙' || code === 'role') return !!prefs.hide_play_role_wall;
    if (title === '云周边' || code.indexOf('yzb') === 0) return !!prefs.hide_play_cloud_merch;
    if (title === '对对碰' || code.indexOf('ddp') === 0) return !!prefs.hide_play_match_game;
    if (title === '剧乐部' || code.indexOf('jlb') === 0) return !!prefs.hide_play_club;
    if (title === '星星卡' || code.indexOf('xxk') === 0) return !!prefs.hide_play_star_card;
    return !!prefs.hide_play_other_tabs;
  }

  function cleanPlayerAndVip(doc, prefs) {
    return forEachDataBucket(doc, (bucket) => {
      let changed = false;

      const globalCfg = bucket.data && bucket.data.global;
      if (isPlainObject(globalCfg)) {
        if (Object.prototype.hasOwnProperty.call(globalCfg, 'SMALL_WINDOW_BACK_PLAY_AD')) {
          delete globalCfg.SMALL_WINDOW_BACK_PLAY_AD;
          changed = true;
        }
        const topTab = globalCfg.PHONE_DETAIL_TOP_TAB;
        if (topTab && Array.isArray(topTab.pageTabs)) {
          const kept = topTab.pageTabs.filter((tab) => !shouldDropPlayerTab(tab, prefs));
          if (kept.length !== topTab.pageTabs.length) {
            topTab.pageTabs = kept;
            changed = true;
          }
        }
      }

      if (!Array.isArray(bucket.nodes)) return changed;

      const keptBlocks = bucket.nodes.filter((block) => {
        if (!isPlainObject(block)) return true;
        const title = String((block.data && block.data.title) || '');
        if (
          prefs.hide_play_rec &&
          (block.id === 51803 || block.type === 100016 || title === '为你推荐')
        ) {
          return false;
        }
        return true;
      });
      if (keptBlocks.length !== bucket.nodes.length) {
        bucket.nodes = keptBlocks;
        changed = true;
      }

      for (let i = 0; i < bucket.nodes.length; i += 1) {
        const block = bucket.nodes[i];
        if (!block || !Array.isArray(block.nodes)) continue;
        let clipOrdinal = 0;
        const keptCards = block.nodes.filter((card) => {
          if (!isPlainObject(card)) return true;
          const tName = String(card.typeName || '');

          if (card.type === 10029 || card.id === 300136 || tName === '播放页广告组件') {
            return false;
          }
          if (
            prefs.hide_play_vip_banner &&
            (card.type === 10314 || card.id === 299758 || tName.indexOf('CRM大黑卡') >= 0)
          ) {
            return false;
          }
          if (card.type === 10046) {
            clipOrdinal += 1;
            const cTitle = String((card.data && card.data.title) || '');
            const isSecondary =
              card.id === 304833 || cTitle.indexOf('多tab2') >= 0 || clipOrdinal >= 2;
            if (!isSecondary && prefs.hide_play_behind_scenes) return false;
            if (isSecondary && prefs.hide_play_extra_clips) return false;
          }
          if (
            prefs.hide_play_rank &&
            (card.type === 10347 || card.id === 305081 || tName.indexOf('榜单组件') >= 0)
          ) {
            return false;
          }
          if (prefs.hide_play_rec && card.type === 10295) return false;

          const serialized = JSON.stringify(card);
          if (
            serialized.indexOf('KUFLIX_VIP_GROUP_ADVIP_COMPONENT') >= 0 ||
            serialized.indexOf('ADVIP_COMPONENT') >= 0
          ) {
            return false;
          }
          if (prefs.hide_vip_coin) {
            const sessionId = card.data && card.data.session && card.data.session.id;
            if (
              sessionId === 50600 ||
              serialized.indexOf('酷金币兑好物') >= 0 ||
              (serialized.indexOf('酷金币') >= 0 && serialized.indexOf('totalAssetNumber') >= 0)
            ) {
              return false;
            }
          }
          return true;
        });

        if (keptCards.length !== block.nodes.length) {
          block.nodes = keptCards;
          changed = true;
        }
      }

      return changed;
    });
  }

  function cleanComments(doc, prefs) {
    return forEachDataBucket(doc, (bucket) => {
      if (!Array.isArray(bucket.nodes)) return false;
      let changed = false;

      for (let i = 0; i < bucket.nodes.length; i += 1) {
        const layer1 = bucket.nodes[i];
        if (!layer1 || !Array.isArray(layer1.nodes)) continue;
        for (let j = 0; j < layer1.nodes.length; j += 1) {
          const layer2 = layer1.nodes[j];
          if (!layer2 || !Array.isArray(layer2.nodes)) continue;
          const kept = layer2.nodes.filter((item) => {
            if (!isPlainObject(item)) return true;
            if (item.id === -1002 || item.type === 3216) return false;
            if (
              Array.isArray(item.nodes) &&
              item.nodes[0] &&
              item.nodes[0].data &&
              item.nodes[0].data.adParam
            ) {
              return false;
            }
            if (
              prefs.hide_cmt_notice &&
              (item.id === 303016 ||
                item.type === 3102 ||
                item.typeName === 'COMPONENT_YCP_NOTICE')
            ) {
              return false;
            }
            if (prefs.hide_cmt_topic && (item.id === 303017 || item.type === 3300)) {
              return false;
            }
            return true;
          });
          if (kept.length !== layer2.nodes.length) {
            layer2.nodes = kept;
            changed = true;
          }
        }
      }

      return changed;
    });
  }

  function cleanWirelessRecommend(doc, prefs) {
    if (!prefs.hide_search_preset || !isYoukuGatewayRequest()) return false;
    if (!doc.data || !Array.isArray(doc.data.result)) return false;
    const isSearchPreset = doc.data.result.some(
      (entry) =>
        entry &&
        isPlainObject(entry.extData) &&
        (Object.prototype.hasOwnProperty.call(entry.extData, 'search_id') ||
          Object.prototype.hasOwnProperty.call(entry.extData, 'search_word'))
    );
    if (!isSearchPreset || doc.data.result.length === 0) return false;
    doc.data.result = [];
    if (Array.isArray(doc.data.q)) doc.data.q = [];
    return true;
  }

  const MTOP_HANDLERS = [
    { pattern: /\/gw\/mtop\.youku\.haidai\.lantern\.appconfig\.get\//, run: cleanBottomNav },
    { pattern: /\/gw\/mtop\.youku\.columbus\.home\.(?:query|feed|module)\//, run: cleanHome },
    { pattern: /\/gw\/mtop\.youku\.columbus\.uc\.query\//, run: cleanMineAndDrawer },
    { pattern: /\/gw\/mtop\.youku\.soku\.yksearch\//, run: cleanSearch },
    { pattern: /\/gw\/mtop\.youku\.soku\.common\.homeaientrance\.gethit\//, run: cleanSearchAiGate },
    { pattern: /\/gw\/mtop\.youku\.xspace\.play\.position\.preload\.query\//, run: cleanPlayerPreload },
    { pattern: /\/gw\/mtop\.youku\.columbus\.gateway\.new\.execute\//, run: cleanPlayerAndVip },
    { pattern: /\/gw\/mtop\.youku\.columbus\.ycp\.query\//, run: cleanComments },
    {
      pattern: /\/gw\/mtop\.relationrecommend\.wirelessrecommend\.recommend\//,
      run: cleanWirelessRecommend,
    },
  ];

  /* ── 请求 / 响应主调度入口 ────────────────────────────────────────────── */
  function main() {
    const url = typeof $request !== 'undefined' && $request && $request.url ? $request.url : '';
    if (!url) {
      finishOnce({});
      return;
    }

    // App 内配置面板（请求阶段）
    if (url.indexOf(PANEL_ORIGIN_PATH) === 0) {
      handlePanelRequest(url);
      return;
    }

    // 请求阶段：Orange 虚拟配置本地下发
    if (typeof $response === 'undefined') {
      if (!OrangeManager.serveNamespace(url)) finishOnce({});
      return;
    }

    // 响应阶段：Orange 索引接管与 MTOP 净化
    const rawBody = $response && typeof $response.body === 'string' ? $response.body : '';
    if (!rawBody) {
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

    if (/^https?:\/\/dorangesource\.alicdn\.com\/im[a-z0-9]+\.json(?:\?|$)/i.test(url)) {
      const patched = OrangeManager.patchIndex(doc);
      replyModifiedBody(rawBody, patched);
      return;
    }

    const prefs = PreferenceStore.resolve();
    for (let i = 0; i < MTOP_HANDLERS.length; i += 1) {
      const handler = MTOP_HANDLERS[i];
      if (!handler.pattern.test(url)) continue;
      const mutated = handler.run(doc, prefs);
      replyModifiedBody(rawBody, mutated ? JSON.stringify(doc) : null);
      return;
    }

    finishOnce({});
  }

  try {
    main();
  } catch (err) {
    console.log('[YoukuPure] error: ' + (err && err.stack ? err.stack : String(err)));
    finishOnce({});
  }
})();
