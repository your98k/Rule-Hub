/**
 * 优酷视频 Stash 原生覆写与原创脚本（Script/YoukuPure.js）全面单元测试
 * 用法：node scripts/test-youku.cjs
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT_PATH = path.join(ROOT, 'Script', 'YoukuPure.js');
const OVERRIDE_PATH = path.join(ROOT, 'Stash', 'YoukuVideo.stoverride');

const scriptSrc = fs.readFileSync(SCRIPT_PATH, 'utf8').replace(/\r\n/g, '\n');

// 通过 Python PyYAML 解析覆写文件（仓库标准依赖，不新增 npm 包）
const overrideDoc = JSON.parse(
  execFileSync(
    'python',
    [
      '-c',
      'import json, sys, yaml; print(json.dumps(yaml.safe_load(open(sys.argv[1], encoding="utf-8")), ensure_ascii=False))',
      OVERRIDE_PATH,
    ],
    { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }
  )
);

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
}

function createStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    api: {
      read(key) {
        return map.has(key) ? map.get(key) : null;
      },
      write(value, key) {
        assert.equal(typeof value, 'string', '$persistentStore.write value must be string');
        map.set(key, value);
        return true;
      },
    },
  };
}

function runScript({
  url,
  method = 'GET',
  headers = {},
  response,
  argument = undefined,
  store,
}) {
  const activeStore = store || createStore();
  const doneCalls = [];
  const logs = [];
  const sandbox = {
    $request: { url, method, headers },
    $argument: argument,
    $persistentStore: activeStore.api,
    $done: (val) => doneCalls.push(val),
    console: { log: (msg) => logs.push(String(msg)) },
  };
  if (response !== undefined) sandbox.$response = response;

  vm.runInNewContext(scriptSrc, sandbox, { timeout: 2000, filename: 'YoukuPure.js' });
  assert.equal(doneCalls.length, 1, `$done must be called exactly once for ${url}`);
  assert.equal(logs.length, 0, `unexpected script error logs: ${logs.join(' | ')}`);
  return { out: doneCalls[0], store: activeStore };
}

function allDefaultArgs(overrides = {}) {
  const base = {};
  for (const key of Object.keys(overrideDoc.arguments)) {
    base[key] = overrideDoc.arguments[key].default;
  }
  return Object.assign(base, overrides);
}

function makeArgJson(overrides = {}) {
  return JSON.stringify(allDefaultArgs(overrides));
}

function md5(str) {
  return crypto.createHash('md5').update(str, 'utf8').digest('hex');
}

function assertEmpty(obj, msg) {
  assert.equal(typeof obj, 'object', msg);
  assert.notEqual(obj, null, msg);
  assert.equal(Object.keys(obj).length, 0, msg || `expected empty object, got ${JSON.stringify(obj)}`);
}

/* ── 1. 内嵌 payload 与 Script/YoukuPure.js 逐字节一致性 ──────────────── */
check('payload matches Script/YoukuPure.js byte-for-byte', () => {
  const embedded = overrideDoc['script-providers']['youku-pure'].payload;
  assert.equal(typeof embedded, 'string');
  assert.equal(
    Buffer.from(embedded, 'utf8').equals(Buffer.from(scriptSrc, 'utf8')),
    true,
    'script-providers.youku-pure.payload drifted from Script/YoukuPure.js'
  );
});

/* ── 2. 不含 $request.body 字面量 ──────────────────────────────────────── */
check('script does not reference $request.body', () => {
  assert.equal(/\$request\s*(?:\.\s*body|\[\s*['"]body['"]\s*\])/.test(scriptSrc), false);
});

/* ── 3. 参数与结构校验 ─────────────────────────────────────────────────── */
check('override has 47 switch arguments and Stash-native syntax', () => {
  assert.equal(overrideDoc['arguments-version'], 1);
  assert.equal(Object.keys(overrideDoc.arguments).length, 47);
  for (const [k, spec] of Object.entries(overrideDoc.arguments)) {
    assert.equal(spec.type, 'switch', `${k} should be switch`);
    assert.equal(spec.default, true, `${k} default should be true`);
    assert.equal('required' in spec, false, `${k} switch must not set required`);
    assert.ok(spec.description && spec.description.trim().length > 0, `${k} needs description`);
  }
  assert.equal(overrideDoc.author, 'your98k');
  assert.equal(overrideDoc.version, '3.0.0');
  assert.equal(overrideDoc.http.script.length, 4);
  for (const r of overrideDoc.rules) {
    assert.equal(/DEST-PORT|PROTOCOL,UDP/.test(r), false, `Surge syntax left in rule: ${r}`);
  }
});

/* ── 4. RFC 1321 MD5 正确性校验 ────────────────────────────────────────── */
check('RFC 1321 MD5 matches node:crypto across edge cases', () => {
  const start = scriptSrc.indexOf('const MD5_SHIFTS =');
  const end = scriptSrc.indexOf('/* ── Alibaba Orange');
  assert.ok(start > 0 && end > start, 'cannot locate MD5 block');
  const snippet = scriptSrc.slice(start, end) + '\nmodule.exports = md5Hex;';
  const ctx = { module: { exports: null }, Uint32Array };
  vm.runInNewContext(snippet, ctx);
  const md5Hex = ctx.module.exports;

  const samples = [
    '',
    'abc',
    'message digest',
    'abcdefghijklmnopqrstuvwxyz',
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
    '{"name":"优酷","desc":"中文测试🚀","v":1}',
    'x'.repeat(55),
    'x'.repeat(56),
    'x'.repeat(63),
    'x'.repeat(64),
    'x'.repeat(200),
  ];
  for (const s of samples) {
    assert.equal(md5Hex(s), md5(s), `MD5 mismatch for length ${s.length}`);
  }
});

/* ── 5. Orange 云控索引接管与本地下发闭环 ──────────────────────────────── */
const ORANGE_NS = [
  ['orange', 'ykcfgorange.json', true],
  ['accs', 'ykcfgaccs.json', true],
  ['mtop_ios', 'ykcfgmtop.json', true],
  ['youku_network_config', 'ykcfgnet.json', true],
  ['YKAdUcConfig', 'ykcfgucad.json', true],
  ['soku_ios_orange', 'ykcfgsoku.json', true],
  ['youku_ad_config', 'ykcfgad.json', false],
  ['paster_ad_config', 'ykcfgpaster.json', false],
  ['NovelAdSDK-iOS', 'ykcfgnoveli.json', false],
  ['NovelAdSDK', 'ykcfgnovel.json', false],
];

check('Orange index rewrite + local serve MD5 closed loop', () => {
  const store = createStore();
  const indexDoc = {
    appKey: '23569910',
    mergedNamespaces: ORANGE_NS.map(([name], i) => ({
      name,
      version: String(20261220000 + i),
      loadLevel: 'DEFAULT',
      highLazy: 1,
      resourceId: `orig_${i}.json`,
      md5: '00000000000000000000000000000000',
      candidates: [{ resourceId: `cand_${i}.json`, version: '1', md5: 'deadbeef' }],
    })).concat([{ name: 'unrelated_ns', version: '9', loadLevel: 'LAZY', resourceId: 'keep.json', md5: 'abc' }]),
  };

  const res = runScript({
    url: 'https://dorangesource.alicdn.com/imyk1234.json?v=1',
    response: {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': '999',
        'Content-Encoding': 'gzip',
        'Transfer-Encoding': 'chunked',
        Connection: 'keep-alive',
        ETag: '"old"',
        Digest: 'sha-256=old',
        'Content-MD5': 'old',
        'X-Keep': 'yes',
      },
      body: JSON.stringify(indexDoc),
    },
    store,
  });

  // 响应头清理验证
  assert.equal(res.out.headers['Content-Type'], 'application/json; charset=utf-8');
  assert.equal(res.out.headers['X-Keep'], 'yes');
  for (const drop of ['Content-Length', 'Content-Encoding', 'Transfer-Encoding', 'Connection', 'ETag', 'Digest', 'Content-MD5']) {
    assert.equal(drop in res.out.headers, false, `header ${drop} should be removed`);
  }

  const patched = JSON.parse(res.out.body);
  for (const [name, expectedFile, isPriority] of ORANGE_NS) {
    const entry = patched.mergedNamespaces.find((x) => x.name === name);
    assert.ok(entry, `missing namespace ${name}`);
    assert.equal(entry.resourceId, expectedFile);
    assert.equal(entry.candidates[0].resourceId, expectedFile);
    assert.equal(entry.candidates[0].md5, entry.md5);
    assert.equal(entry.candidates[0].version, entry.version);
    if (isPriority) {
      assert.equal(entry.loadLevel, 'HIGH_INIT');
      assert.equal(entry.highLazy, 0);
    }

    // 紧接着请求本地虚拟文件，核对响应体 MD5 与索引完全一致
    const served = runScript({
      url: `https://dorangesource.alicdn.com/${expectedFile}?t=1`,
      store,
    });
    assert.equal(served.out.response.status, 200);
    assert.equal(served.out.response.headers['Content-Type'], 'application/json; charset=utf-8');
    assert.equal(md5(served.out.response.body), entry.md5, `MD5 mismatch for ${expectedFile}`);
    const bodyObj = JSON.parse(served.out.response.body);
    assert.equal(bodyObj.appKey, '23569910');
    assert.equal(bodyObj.name, name);
    assert.equal(bodyObj.resourceId, expectedFile);
    assert.equal(bodyObj.version, entry.version);
  }

  const untouched = patched.mergedNamespaces.find((x) => x.name === 'unrelated_ns');
  assert.equal(untouched.resourceId, 'keep.json');
  assert.equal(untouched.md5, 'abc');

  // 非优酷 appKey 应原样放行
  const otherApp = runScript({
    url: 'https://dorangesource.alicdn.com/imother.json',
    response: { status: 200, headers: {}, body: JSON.stringify({ appKey: '12345678', mergedNamespaces: indexDoc.mergedNamespaces }) },
    store,
  });
  assertEmpty(otherApp.out);
});

/* ── 6. App 内 H5 面板与双向同步 ───────────────────────────────────────── */
check('in-app panel HTML, API routes, and bidirectional sync with Stash args', () => {
  const store = createStore();
  const baseArgs = makeArgJson();

  // 初次打开面板
  const panelRes = runScript({
    url: 'https://activity.youku.com/yk-pure-panel?unic_co=h5',
    argument: baseArgs,
    store,
  });
  assert.equal(panelRes.out.response.status, 200);
  assert.equal(panelRes.out.response.headers['Content-Type'], 'text/html; charset=utf-8');
  const html = panelRes.out.response.body;
  assert.ok(html.includes('<title>Youku</title>'));
  assert.ok(html.includes('Rule-Hub · Stash 原生优酷净化'));
  assert.ok(html.includes('https://github.com/your98k/Rule-Hub'));
  assert.equal(/杏九|XinG9102|t\.me\//i.test(html), false, 'must not contain third-party credit or Telegram');
  for (const label of ['底栏', '首页', '首页侧边栏', '搜索页', '我的页', '会员页', '播放页', '讨论区']) {
    assert.ok(html.includes(`"${label}"`), `missing panel group ${label}`);
  }
  const matchKeys = html.match(/"key":"hide_[a-z_]+"/g) || [];
  assert.equal(matchKeys.length, 46, 'panel should expose 46 UI switches');

  // 面板关闭 hide_tab_vip
  const setRes = runScript({
    url: 'https://activity.youku.com/yk-pure-panel/api/set?k=hide_tab_vip&v=0',
    argument: baseArgs,
    store,
  });
  assert.equal(setRes.out.response.status, 200);
  const setJson = JSON.parse(setRes.out.response.body);
  assert.equal(setJson.ok, true);
  assert.equal(setJson.prefs.hide_tab_vip, false);

  // 非法 key 返回 400
  const badRes = runScript({
    url: 'https://activity.youku.com/yk-pure-panel/api/set?k=show_inapp_panel&v=0',
    argument: baseArgs,
    store,
  });
  assert.equal(badRes.out.response.status, 400);

  // Stash 参数未变动时，保持面板修改（hide_tab_vip = false）
  const navSample = () => JSON.stringify({
    data: {
      model: {
        configInfo: {
          bottomNavigate: {
            data: {
              bottomTabList: [
                { typeName: '首页' },
                { typeName: '短剧', arg1: 'dongtai0704_1' },
                { typeName: '会员', arg1: 'vipswift_1' },
                { typeName: '淘好片', arg1: 'search_1' },
                { typeName: '我的' },
              ],
            },
          },
        },
      },
    },
  });
  const keepVip = runScript({
    url: 'https://acs.youku.com/gw/mtop.youku.haidai.lantern.appconfig.get/1.0/',
    argument: baseArgs,
    response: { status: 200, headers: { 'Content-Type': 'application/json' }, body: navSample() },
    store,
  });
  const keptTabs = JSON.parse(keepVip.out.body).data.model.configInfo.bottomNavigate.data.bottomTabList.map((t) => t.typeName);
  assert.deepEqual(keptTabs, ['首页', '会员', '我的']);

  // Stash 参数把 hide_tab_vip 先设为 false 再改回 true → 覆盖面板
  runScript({
    url: 'https://activity.youku.com/yk-pure-panel',
    argument: makeArgJson({ hide_tab_vip: false }),
    store,
  });
  const overrideRes = runScript({
    url: 'https://acs.youku.com/gw/mtop.youku.haidai.lantern.appconfig.get/1.0/',
    argument: makeArgJson({ hide_tab_vip: true }),
    response: { status: 200, headers: { 'Content-Type': 'application/json' }, body: navSample() },
    store,
  });
  const tabsAfterStash = JSON.parse(overrideRes.out.body).data.model.configInfo.bottomNavigate.data.bottomTabList.map((t) => t.typeName);
  assert.deepEqual(tabsAfterStash, ['首页', '我的']);

  // 批量恢复全部 UI 开关，但不改变 show_inapp_panel
  const batchOff = JSON.parse(
    runScript({
      url: 'https://activity.youku.com/yk-pure-panel/api/batch?v=0',
      argument: baseArgs,
      store,
    }).out.response.body
  );
  assert.equal(batchOff.prefs.show_inapp_panel, true);
  assert.equal(batchOff.prefs.hide_tab_short_drama, false);
  assert.equal(batchOff.prefs.hide_cmt_topic, false);

  // reset 恢复到当前 Stash 参数
  const resetOut = JSON.parse(
    runScript({
      url: 'https://activity.youku.com/yk-pure-panel/api/reset',
      argument: makeArgJson({ hide_tab_vip: false, hide_cmt_topic: false }),
      store,
    }).out.response.body
  );
  assert.equal(resetOut.prefs.hide_tab_vip, false);
  assert.equal(resetOut.prefs.hide_cmt_topic, false);
  assert.equal(resetOut.prefs.hide_tab_short_drama, true);
});

/* ── 7. 全部 46 项开关正反双测 + show_inapp_panel + 无条件广告 ─────────── */
function runMtop(apiPath, bodyObj, argOverrides = {}, headers = {}) {
  const res = runScript({
    url: `https://acs.youku.com/gw/${apiPath}/1.0/?rnd=1`,
    headers,
    argument: makeArgJson(argOverrides),
    response: {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': '1234',
        ETag: '"v1"',
      },
      body: JSON.stringify(bodyObj),
    },
  });
  return res.out;
}

check('bottom nav switches (3 items) + min-2 safeguard', () => {
  const sample = () => ({
    data: {
      model: {
        configInfo: {
          bottomNavigate: {
            data: {
              bottomTabList: [
                { typeName: '首页' },
                { typeName: '短剧', skinIdentityAssociated: 'MESSAGE' },
                { typeName: '会员', clickRouteClassName: 'VIP_Main_ViewController' },
                { typeName: '淘好片', clickRouteClassName: 'YKFindMovieViewController' },
                { typeName: '我的' },
              ],
            },
          },
        },
      },
    },
  });
  const on = JSON.parse(runMtop('mtop.youku.haidai.lantern.appconfig.get', sample()).body);
  assert.deepEqual(on.data.model.configInfo.bottomNavigate.data.bottomTabList.map((x) => x.typeName), ['首页', '我的']);

  const off = runMtop('mtop.youku.haidai.lantern.appconfig.get', sample(), {
    hide_tab_short_drama: false,
    hide_tab_vip: false,
    hide_tab_find_movie: false,
  });
  assertEmpty(off);
});

check('home switches (3 items) + unconditional ad cards', () => {
  const sample = () => ({
    data: {
      b1: {
        data: {
          data: {
            indexPositionResult: [
              { url: 'https://h5.youku.com/?from=search_icon' },
              { url: 'https://h5.youku.com/?from=home_ball' },
              { url: 'https://h5.youku.com/?from=keep' },
            ],
          },
          nodes: [
            {
              nodes: [
                { id: 1, typeName: '正常卡片' },
                { id: 2, typeName: 'AD_COMPONENT' },
                { id: 3, data: { adParam: { a: 1 } } },
                { id: 53015, config: { group: 'HOMEVIPCARD' } },
              ],
            },
          ],
        },
      },
    },
  });

  const on = JSON.parse(runMtop('mtop.youku.columbus.home.query', sample()).body);
  assert.equal(on.data.b1.data.data.indexPositionResult.length, 1);
  assert.deepEqual(on.data.b1.data.nodes[0].nodes.map((x) => x.id), [1]);

  const off = JSON.parse(
    runMtop('mtop.youku.columbus.home.feed', sample(), {
      hide_home_study_icon: false,
      hide_home_float_ball: false,
      hide_home_promo: false,
    }).body
  );
  assert.equal(off.data.b1.data.data.indexPositionResult.length, 3);
  assert.deepEqual(off.data.b1.data.nodes[0].nodes.map((x) => x.id), [1, 53015]);
});

check('mine/sidebar switches (10 items) + panel shortcut injection & idempotency', () => {
  const sample = () => ({
    data: {
      uc: {
        data: {
          nodes: [
            {
              nodes: [
                { id: 22570, type: 15054, config: { group: 'GRBANNER' } },
                { id: 53757, type: 18754 },
                { id: 53758, type: 15055 },
                { id: 53762, type: 15056 },
                { id: 52596, nodes: [{ data: { title: '畅享热播好内容' } }] },
                { id: 50148, config: { group: 'gghyhc' } },
                {
                  id: 48201,
                  type: 15051,
                  nodes: [
                    { id: 298329, data: { title: '会员权益' } },
                    { id: 298330, data: { title: '兴趣活动' } },
                    { id: 298331, data: { title: '福利中心' } },
                  ],
                },
                { id: 51115, nodes: [{ data: { title: '今日给您的专属推荐' } }] },
                { id: 88, type: 14400 },
                {
                  id: 47765,
                  nodes: [
                    {
                      data: { title: '资产 · 服务' },
                      nodes: [
                        { id: 1, data: { title: '我的订单' } },
                        { id: 2, data: { title: '我的卡券' } },
                        { id: 3, data: { title: '客服' } },
                        { id: 4, data: { title: '设置', img: 'https://img/s.png', darkImg: 'https://img/sd.png', iconfont: '\uE743' } },
                        { id: 5, data: { title: '更多' } },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    },
  });

  const on = JSON.parse(runMtop('mtop.youku.columbus.uc.query', sample()).body);
  const cards = on.data.uc.data.nodes[0].nodes;
  assert.deepEqual(cards.map((c) => c.id), [47765]);
  const entries = cards[0].nodes[0].nodes;
  assert.equal(entries[0].id, 998601);
  assert.equal(entries[0].data.title, 'Youku');
  assert.ok(entries[0].data.action.value.startsWith('https://activity.youku.com/yk-pure-panel?'));
  assert.equal(entries[3].data.title, '设置');

  // 幂等性验证
  const twice = runMtop('mtop.youku.columbus.uc.query', on);
  assertEmpty(twice);

  // 全部关闭且关闭面板入口
  const off = JSON.parse(
    runMtop('mtop.youku.columbus.uc.query', sample(), {
      show_inapp_panel: false,
      hide_sidebar_coin: false,
      hide_sidebar_merch: false,
      hide_sidebar_game: false,
      hide_mine_hot: false,
      hide_mine_promo: false,
      hide_mine_vip_benefit: false,
      hide_mine_activity: false,
      hide_mine_welfare: false,
      hide_mine_exclusive_rec: false,
      hide_mine_guess_like: false,
    }).body
  );
  const offCards = off.data.uc.data.nodes[0].nodes;
  assert.equal(offCards.some((c) => c.id === 22570), false); // 无条件广告仍被移除
  assert.equal(offCards.length, 9);
  const svc = offCards.find((c) => c.id === 47765);
  assert.equal(svc.nodes[0].nodes.some((n) => n.id === 998601), false);
});

check('search switches (12 items) + AI gate + wirelessrecommend appkey guard', () => {
  const sample = () => ({
    data: {
      data: {
        globalControlParam: { closeAdvertisement: false },
        preloadKeywords: ['热词1'],
        agentEntrance: {
          title: 'AI',
          agentGuideWords: '欢迎使用AI搜索',
          agentGuideBg: 'bg',
          agentGuideBgLight: 'bgl',
        },
        aiHintKeywords: ['提示'],
        agentTabEntranceDTO: { enabled: true },
        tabs: [{ title: '综合' }, { title: '短视频' }],
      },
      nodes: [
        { nodes: [{ type: 1064 }] },
        { nodes: [{ type: 9063, data: { areaTitle: '搜索发现' } }] },
        { nodes: [{ type: 9147 }] },
        { nodes: [{ type: 9119 }] },
        { nodes: [{ type: 9006, data: { areaTitle: '相关作品' } }] },
        { nodes: [{ type: 9144, data: { areaTitle: '相关短视频' } }] },
        { nodes: [{ type: 9104, data: { areaTitle: '更多影视作品' } }] },
        {
          nodes: [
            {
              type: 2001,
              nodes: [
                { id: 'ad1', data: { DSPNAME: '广告' } },
                { id: 'rel', data: { titleName: '相关搜索' } },
                { id: 'ok', data: { titleName: '正片' } },
              ],
            },
          ],
        },
      ],
    },
  });

  const on = JSON.parse(runMtop('mtop.youku.soku.yksearch', sample()).body);
  assert.equal(on.data.data.globalControlParam.closeAdvertisement, true);
  assert.deepEqual(on.data.data.preloadKeywords, []);
  assert.equal('agentEntrance' in on.data.data, false);
  assert.equal('aiHintKeywords' in on.data.data, false);
  assert.equal('agentTabEntranceDTO' in on.data.data, false);
  assert.deepEqual(on.data.data.tabs.map((t) => t.title), ['综合']);
  assert.equal(on.data.nodes.length, 1);
  assert.deepEqual(on.data.nodes[0].nodes[0].nodes.map((c) => c.id), ['ok']);

  const keepIconDropBubble = JSON.parse(
    runMtop('mtop.youku.soku.yksearch', sample(), {
      hide_search_ai_icon: false,
      hide_search_ai_bubble: true,
      hide_search_preset: false,
      hide_search_result_ai: false,
      hide_search_discover: false,
      hide_search_rank: false,
      hide_search_filter: false,
      hide_search_short_video_tab: false,
      hide_search_rel_search: false,
      hide_search_rel_works: false,
      hide_search_rel_short_video: false,
      hide_search_more_works: false,
    }).body
  );
  assert.equal('agentEntrance' in keepIconDropBubble.data.data, true);
  assert.equal('agentGuideWords' in keepIconDropBubble.data.data.agentEntrance, false);
  assert.equal(keepIconDropBubble.data.data.preloadKeywords.length, 1);
  assert.equal(keepIconDropBubble.data.data.tabs.length, 2);
  assert.equal(keepIconDropBubble.data.nodes.length, 7); // 仅移除无条件 1064

  // homeaientrance.gethit
  const gateOn = JSON.parse(runMtop('mtop.youku.soku.common.homeaientrance.gethit', { data: { hitABTest: true } }).body);
  assert.equal(gateOn.data.hitABTest, false);
  const gateOff = runMtop('mtop.youku.soku.common.homeaientrance.gethit', { data: { hitABTest: true } }, {
    hide_search_ai_icon: false,
    hide_search_ai_bubble: false,
  });
  assertEmpty(gateOff);

  // wirelessrecommend 优酷放行过滤（含 data.q）vs 淘宝保护
  const wrBody = () => ({ data: { result: [{ extData: { search_word: '热剧' } }], q: ['热剧'] } });
  const wrYouku = JSON.parse(runMtop('mtop.relationrecommend.wirelessrecommend.recommend', wrBody(), {}, { 'x-appkey': '23569910' }).body);
  assert.deepEqual(wrYouku.data.result, []);
  assert.deepEqual(wrYouku.data.q, []);
  const wrTaobao = runMtop('mtop.relationrecommend.wirelessrecommend.recommend', wrBody(), {}, { 'x-appkey': '21646297' });
  assertEmpty(wrTaobao);
  const wrNoHdr = runMtop('mtop.relationrecommend.wirelessrecommend.recommend', wrBody(), {}, {});
  assertEmpty(wrNoHdr);
  const wrUa = JSON.parse(runMtop('mtop.relationrecommend.wirelessrecommend.recommend', wrBody(), {}, { 'User-Agent': 'Youku/11.1 iOS' }).body);
  assert.deepEqual(wrUa.data.result, []);
  assert.deepEqual(wrUa.data.q, []);
});

check('player/vip switches (16 items) + comments switches (2 items)', () => {
  // preload 免流量
  const preloadBody = () => ({
    data: {
      modelData: {
        'monet-breaking-toast': 1,
        'monet-breaking': 1,
        'monet-breaking-page-enable': 1,
        'playing-tip': 1,
        keep: true,
      },
    },
  });
  const preloadOn = JSON.parse(runMtop('mtop.youku.xspace.play.position.preload.query', preloadBody()).body);
  assert.deepEqual(preloadOn.data.modelData, { keep: true });
  assertEmpty(runMtop('mtop.youku.xspace.play.position.preload.query', preloadBody(), { hide_play_free_flow: false }));

  // gateway.new.execute
  const playerBody = () => ({
    data: {
      main: {
        data: {
          data: {
            global: {
              SMALL_WINDOW_BACK_PLAY_AD: { on: true },
              PHONE_DETAIL_TOP_TAB: {
                pageTabs: [
                  { code: 'detail', title: '详情' },
                  { code: 'planet', title: '讨论' },
                  { code: 'list', title: '看点' },
                  { code: 'ztk1', title: '直通卡' },
                  { code: 'csq1', title: '抽书签' },
                  { code: 'role', title: '角色墙' },
                  { code: 'yzb1', title: '云周边' },
                  { code: 'ddp1', title: '对对碰' },
                  { code: 'jlb1', title: '剧乐部' },
                  { code: 'xxk1', title: '星星卡' },
                  { code: 'promo_x', title: '活动' },
                ],
              },
            },
          },
          nodes: [
            { id: 51803, type: 100016, data: { title: '为你推荐' } },
            {
              id: 1,
              nodes: [
                { id: 10, type: 100 },
                { id: 300136, type: 10029, typeName: '播放页广告组件' },
                { id: 299758, type: 10314, typeName: 'CRM大黑卡' },
                { id: 304000, type: 10046, data: { title: '花絮' } },
                { id: 304833, type: 10046, data: { title: '多tab2' } },
                { id: 305081, type: 10347, typeName: '热度榜单组件' },
                { id: 306000, type: 10295 },
                { id: 307000, data: { session: { id: 50600 } } },
                { id: 308000, typeName: 'KUFLIX_VIP_GROUP_ADVIP_COMPONENT' },
              ],
            },
          ],
        },
      },
    },
  });

  const pOn = JSON.parse(runMtop('mtop.youku.columbus.gateway.new.execute', playerBody()).body);
  assert.equal('SMALL_WINDOW_BACK_PLAY_AD' in pOn.data.main.data.data.global, false);
  assert.deepEqual(
    pOn.data.main.data.data.global.PHONE_DETAIL_TOP_TAB.pageTabs.map((t) => t.code),
    ['detail', 'planet']
  );
  assert.deepEqual(pOn.data.main.data.nodes.map((n) => n.id), [1]);
  assert.deepEqual(pOn.data.main.data.nodes[0].nodes.map((c) => c.id), [10]);

  const pOff = JSON.parse(
    runMtop('mtop.youku.columbus.gateway.new.execute', playerBody(), {
      hide_vip_coin: false,
      hide_play_vip_banner: false,
      hide_play_highlights_tab: false,
      hide_play_direct_card: false,
      hide_play_bookmark: false,
      hide_play_role_wall: false,
      hide_play_cloud_merch: false,
      hide_play_match_game: false,
      hide_play_club: false,
      hide_play_star_card: false,
      hide_play_other_tabs: false,
      hide_play_behind_scenes: false,
      hide_play_extra_clips: false,
      hide_play_rank: false,
      hide_play_rec: false,
    }).body
  );
  assert.equal(pOff.data.main.data.data.global.PHONE_DETAIL_TOP_TAB.pageTabs.length, 11);
  assert.equal(pOff.data.main.data.nodes.length, 2);
  assert.deepEqual(pOff.data.main.data.nodes[1].nodes.map((c) => c.id), [10, 299758, 304000, 304833, 305081, 306000, 307000]);

  // 讨论区
  const cmtBody = () => ({
    data: {
      c: {
        data: {
          nodes: [
            {
              nodes: [
                {
                  nodes: [
                    { id: 1, type: 1 },
                    { id: -1002, type: 3216 },
                    { id: 2, nodes: [{ data: { adParam: {} } }] },
                    { id: 303016, type: 3102, typeName: 'COMPONENT_YCP_NOTICE' },
                    { id: 303017, type: 3300 },
                  ],
                },
              ],
            },
          ],
        },
      },
    },
  });
  const cOn = JSON.parse(runMtop('mtop.youku.columbus.ycp.query', cmtBody()).body);
  assert.deepEqual(cOn.data.c.data.nodes[0].nodes[0].nodes.map((x) => x.id), [1]);
  const cOff = JSON.parse(runMtop('mtop.youku.columbus.ycp.query', cmtBody(), { hide_cmt_notice: false, hide_cmt_topic: false }).body);
  assert.deepEqual(cOff.data.c.data.nodes[0].nodes[0].nodes.map((x) => x.id), [1, 303016, 303017]);
});

/* ── 8. body-rewrite jq 实跑验证 ───────────────────────────────────────── */
check('body-rewrite response-jq removes ad/ykad/watermark and preserves stream/video', () => {
  const rule = overrideDoc.http['body-rewrite'][0];
  const parts = rule.split(' ', 3);
  assert.equal(parts[1], 'response-jq');
  const expr = rule.slice(parts[0].length + parts[1].length + 2);

  const sample = JSON.stringify({
    data: {
      data: {
        ad: { list: [1] },
        ykad: { pre: true },
        watermark: { text: 'yk' },
        stream: [{ id: 'hd' }],
        video: { title: '正片' },
      },
    },
  });
  const out = JSON.parse(execFileSync('jq', ['-c', expr], { input: sample, encoding: 'utf8' }));
  assert.deepEqual(out, {
    data: {
      data: {
        stream: [{ id: 'hd' }],
        video: { title: '正片' },
      },
    },
  });

  // 非对象/缺字段原样放行
  assert.equal(execFileSync('jq', ['-c', expr], { input: '[1,2]', encoding: 'utf8' }).trim(), '[1,2]');
  assert.equal(execFileSync('jq', ['-c', expr], { input: '{"data":{}}', encoding: 'utf8' }).trim(), '{"data":{}}');
});

console.log(`ALL PASSED: ${passed} test suites`);
