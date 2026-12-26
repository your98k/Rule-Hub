/**
 * 京东与京东外卖 Stash 原生覆写与原创脚本（Script/JingDongPure.js）单元测试
 * 用法：node scripts/test-jingdong.cjs
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT_PATH = path.join(ROOT, 'Script', 'JingDongPure.js');
const OVERRIDE_PATH = path.join(ROOT, 'Stash', 'JingDong.stoverride');

const scriptSrc = fs.readFileSync(SCRIPT_PATH, 'utf8').replace(/\r\n/g, '\n');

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

const DROP_HEADERS = [
  'Content-Length',
  'Content-Encoding',
  'Transfer-Encoding',
  'Connection',
  'ETag',
  'Digest',
  'Content-MD5',
];

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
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

function defaultScriptArgs(overrides = {}) {
  const keys = [
    'show_inapp_panel',
    'clean_jd_ads',
    'top_keep_tejia',
    'top_keep_new',
    'keep_wallet',
    'ms_keep_top_grid',
    'ms_keep_subsidy',
    'jd_live_layer',
    'jd_splash_clean',
  ];
  const base = {};
  for (const k of keys) {
    base[k] = overrideDoc.arguments[k].default;
  }
  return Object.assign(base, overrides);
}

function makeArgJson(overrides = {}) {
  return JSON.stringify(defaultScriptArgs(overrides));
}

function runScript({
  url,
  method = 'GET',
  headers = {},
  response,
  argument = makeArgJson(),
  store,
}) {
  const activeStore = store || createStore();
  const doneCalls = [];
  const logs = [];
  const sandbox = {
    $request: { url, method, headers },
    $argument: argument,
    $persistentStore: activeStore.api,
    $done: (payload) => doneCalls.push(payload),
    console: { log: (msg) => logs.push(String(msg)) },
  };
  if (response !== undefined) sandbox.$response = response;

  vm.runInNewContext(scriptSrc, sandbox, { timeout: 2000, filename: 'JingDongPure.js' });
  assert.equal(doneCalls.length, 1, `$done must be called exactly once for ${url}`);
  assert.equal(logs.length, 0, `unexpected error logs: ${logs.join(' | ')}`);
  return { out: doneCalls[0], store: activeStore };
}

function runApi({
  url,
  bodyObj,
  rawBody,
  headers = {},
  argOverrides = {},
  store,
  withEntityHeaders = false,
}) {
  const respHeaders = { 'Content-Type': 'application/json; charset=utf-8' };
  if (withEntityHeaders) {
    respHeaders['Content-Length'] = '9999';
    respHeaders['Content-Encoding'] = 'gzip';
    respHeaders['Transfer-Encoding'] = 'chunked';
    respHeaders.Connection = 'keep-alive';
    respHeaders.ETag = '"etag-v1"';
    respHeaders.Digest = 'sha-256=old';
    respHeaders['Content-MD5'] = 'oldmd5';
    respHeaders['X-Custom-Keep'] = 'ok';
  }
  const body = rawBody !== undefined ? rawBody : JSON.stringify(bodyObj);
  return runScript({
    url,
    headers,
    argument: makeArgJson(argOverrides),
    store,
    response: { status: 200, headers: respHeaders, body },
  });
}

function assertEmpty(obj, msg) {
  assert.equal(typeof obj, 'object', msg);
  assert.notEqual(obj, null, msg);
  assert.equal(Object.keys(obj).length, 0, msg || `expected {}, got ${JSON.stringify(obj)}`);
}

/* ── 1. 内嵌 payload 与 Script/JingDongPure.js 逐字节一致性 ────────────── */
check('1. payload matches Script/JingDongPure.js byte-for-byte', () => {
  const embedded = overrideDoc['script-providers']['jd-pure'].payload;
  assert.equal(typeof embedded, 'string');
  assert.equal(
    Buffer.from(embedded, 'utf8').equals(Buffer.from(scriptSrc, 'utf8')),
    true,
    'script-providers.jd-pure.payload drifted from Script/JingDongPure.js'
  );
});

/* ── 2. 脚本不含 $request.body 及第三方/跨客户端字样 ────────────────────── */
check('2. script purity ($request.body & zero cross-client shims)', () => {
  assert.equal(/\$request\s*(?:\.\s*body|\[\s*['"]body['"]\s*\])/.test(scriptSrc), false);
  assert.equal(
    /Hey-sayiwanna|\$loon|\$prefs|\$task|\bSurge\b|\bLoon\b|Quantumult/i.test(scriptSrc),
    false
  );
  assert.equal(/\bJDPure\b/.test(scriptSrc), false);
});

/* ── 3. 覆写结构、原生语法与规则合规性 ──────────────────────────────────── */
check('3. override metadata, 14 args, 32 native rules, 28 mitm hosts, 3 url-rewrites', () => {
  assert.equal(overrideDoc.author, 'your98k');
  assert.equal(overrideDoc.version, '3.1.1');
  assert.equal(overrideDoc.date, '2026-12-26');
  assert.equal(overrideDoc.category, '去广告');
  assert.ok(overrideDoc.desc.length <= 80 && !overrideDoc.desc.includes('\n'));
  assert.equal(overrideDoc['arguments-version'], 1);
  assert.equal(Object.keys(overrideDoc.arguments).length, 14);
  assert.equal('jdprice_title_embed' in overrideDoc.arguments, false);
  for (const [k, spec] of Object.entries(overrideDoc.arguments)) {
    assert.ok(spec.description && spec.description.trim().length > 0, `${k} needs description`);
    if (spec.type === 'switch') {
      assert.equal('required' in spec, false, `${k} switch must not set required`);
      assert.equal(typeof spec.default, 'boolean');
    }
  }
  assert.equal(overrideDoc.rules.length, 32);
  assert.equal(overrideDoc.http.mitm.length, 28);
  assert.equal(overrideDoc.http['url-rewrite'].length, 3);
  assert.equal(overrideDoc.http['header-rewrite'].length, 7);
  assert.equal(overrideDoc.http.mock.length, 13);
  assert.equal(overrideDoc.http['body-rewrite'].length, 2);
  assert.equal(overrideDoc.http.script.length, 6);
  assert.equal('jd-remove-ads' in overrideDoc['script-providers'], false);
  assert.equal('jd-price-title-embed' in overrideDoc['script-providers'], false);
  assert.deepEqual(
    Object.keys(overrideDoc['script-providers']),
    ['jd-pure', 'jd-price-cookie', 'jd-price-detail-notify', 'jd-price-detail-embed-table']
  );

  let tlsFallbackCount = 0;
  let quicCount = 0;
  let httpdnsCount = 0;
  for (const r of overrideDoc.rules) {
    assert.equal(
      /DEST-PORT|extended-matching|PROTOCOL,HTTPS|,DIRECT\b/.test(r),
      false,
      `non-native or broad rule found: ${r}`
    );
    assert.equal(
      r.includes('NOT,((OR,((PROTOCOL,TLS)'),
      false,
      `inverted PROTOCOL rule must not exist: ${r}`
    );
    if (r.includes('(PROTOCOL,TLS)')) {
      assert.ok(r.includes(',REJECT-NO-DROP,no-track'), `TLS rule must use REJECT-NO-DROP,no-track: ${r}`);
      assert.ok(
        /(?:DOMAIN,api\.m\.jd\.com|DOMAIN,beta-api\.m\.jd\.com)/.test(r),
        `unexpected PROTOCOL,TLS host: ${r}`
      );
      assert.equal(
        /(?:api-ai\.jd\.com|squnit-api-ai\.jd\.com|squnit-api\.m\.jd\.com)/.test(r),
        false,
        `streaming search gateway must not be rejected over PROTOCOL,TLS: ${r}`
      );
      tlsFallbackCount += 1;
    } else if (r.includes('(PROTOCOL,QUIC)')) {
      assert.ok(r.includes(',REJECT-NO-DROP,no-track'), `QUIC rule must use REJECT-NO-DROP,no-track: ${r}`);
      quicCount += 1;
    } else if (/(?:dns\.jd\.com|httpdns\.jdcloud\.com|101\.124\.19\.122|103\.224\.222\.208|106\.39\.206\.|2402:db40:5100:1011::5)/.test(r)) {
      assert.ok(r.includes(',REJECT-NO-DROP,'), `HTTPDNS rule must use REJECT-NO-DROP: ${r}`);
      httpdnsCount += 1;
    }
    if (/IP-CIDR6?|GEOIP|IP-ASN/.test(r)) {
      assert.ok(r.includes('no-resolve'), `IP rule missing no-resolve: ${r}`);
    }
  }
  assert.equal(tlsFallbackCount, 2, 'expected 2 PROTOCOL,TLS fallback rules');
  assert.equal(quicCount, 6, 'expected 6 QUIC rules');
  assert.equal(httpdnsCount, 8, 'expected 8 HTTPDNS rules');
  assert.ok(overrideDoc.rules.includes('DOMAIN-SUFFIX,ccc-wt.jd.com,REJECT,pre-matching'));
  assert.ok(overrideDoc.http.mitm.includes('squnit-api.m.jd.com'));
  assert.equal(overrideDoc.http.mitm.includes('api-ai.jd.com'), false);
  assert.equal(overrideDoc.http.mitm.includes('squnit-api-ai.jd.com'), false);

  // 回归：mock 正则覆盖 stationPullServiceV1008、widgetV2 及 squnit-api 网关
  const widgetMock = overrideDoc.http.mock.find((m) => m.match.includes('stationPullService'));
  assert.ok(widgetMock, 'missing widget/stationPullService mock');
  const widgetRe = new RegExp(widgetMock.match);
  assert.ok(widgetRe.test('https://api.m.jd.com/client.action?functionId=stationPullServiceV1008'));
  assert.ok(widgetRe.test('https://api.m.jd.com/client.action?functionId=widgetV2'));
  assert.ok(widgetRe.test('https://squnit-api.m.jd.com/client.action?functionId=getWidgetV1'));

  const jdPureScript = overrideDoc.http.script.find((s) => s.name === 'jd-pure' && s.type === 'response' && s.match.includes('basicConfig'));
  const jdPureRe = new RegExp(jdPureScript.match);
  assert.ok(jdPureRe.test('https://squnit-api.m.jd.com/client.action?functionId=uniformRecommend9'));
  assert.ok(jdPureRe.test('https://squnit-api.m.jd.com/client.action?functionId=startup'));
  assert.equal(jdPureRe.test('https://api-ai.jd.com/client.action?functionId=search'), false);

  // uniformRecommend 不得出现在 mock 中
  for (const m of overrideDoc.http.mock) {
    assert.equal(/uniformRecommend/i.test(m.match), false, `uniformRecommend must not be mocked: ${m.match}`);
    if ('text' in m) {
      JSON.parse(m.text);
    }
  }
});

/* ── 4. 双向同步配置闭环 ────────────────────────────────────────────────── */
check('4. PreferenceStore bidirectional sync with Stash args', () => {
  const store = createStore();
  // 首次用默认参数访问面板
  const initialHtml = runScript({
    url: 'https://pro.m.jd.com/rulehub-jd-panel',
    argument: makeArgJson({ keep_wallet: false, top_keep_tejia: true }),
    store,
  }).out.response.body;
  assert.ok(initialHtml.includes('跟随 Stash 参数'));

  // 面板保存：开启 keep_wallet、关闭 top_keep_tejia
  const saveRes = JSON.parse(
    runScript({
      url: 'https://pro.m.jd.com/rulehub-jd-panel/api/save?keep_wallet=1&top_keep_tejia=0',
      argument: makeArgJson({ keep_wallet: false, top_keep_tejia: true }),
      store,
    }).out.response.body
  );
  assert.equal(saveRes.ok, true);
  assert.equal(saveRes.prefs.keep_wallet, true);
  assert.equal(saveRes.prefs.top_keep_tejia, false);

  // Stash 参数未变，面板值继续生效
  const homeKeep = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=welcomeHome',
      bodyObj: {
        multipleTabs: {
          content: {
            data: [
              { tabName: '首页', tabType: '0' },
              { tabName: '秒送', tabType: '1' },
              { tabName: '特价', tabType: '2' },
            ],
          },
        },
      },
      argOverrides: { keep_wallet: false, top_keep_tejia: true },
      store,
    }).out.body
  );
  assert.deepEqual(homeKeep.multipleTabs.content.data.map((t) => t.tabName), ['首页', '秒送']);

  // Stash 参数变更（top_keep_tejia: true -> false -> true）覆盖面板值
  runScript({
    url: 'https://pro.m.jd.com/rulehub-jd-panel',
    argument: makeArgJson({ keep_wallet: false, top_keep_tejia: false }),
    store,
  });
  const afterStashChange = runScript({
    url: 'https://pro.m.jd.com/rulehub-jd-panel/api/reset',
    argument: makeArgJson({ keep_wallet: false, top_keep_tejia: true }),
    store,
  });
  const resetJson = JSON.parse(afterStashChange.out.response.body);
  assert.equal(resetJson.ok, true);
  assert.equal(resetJson.prefs.keep_wallet, false);
  assert.equal(resetJson.prefs.top_keep_tejia, true);
});

/* ── 5. 面板 HTML、非法保存校验与 myjdSetBusiness 入口注入 ──────────────── */
check('5. panel HTML, 400 validation, and myjdSetBusiness injection/idempotency', () => {
  const store = createStore();
  const panelRes = runScript({
    url: 'https://pro.m.jd.com/rulehub-jd-panel/settings',
    store,
  }).out;
  assert.equal(panelRes.response.status, 200);
  assert.equal(panelRes.response.headers['Content-Type'], 'text/html; charset=utf-8');
  assert.ok(panelRes.response.body.includes('Rule-Hub · Stash 原生京东净化'));
  assert.ok(panelRes.response.body.includes('https://github.com/your98k/Rule-Hub'));
  assert.ok(panelRes.response.body.includes('APP底部AI入口'));

  const badSave = runScript({
    url: 'https://pro.m.jd.com/rulehub-jd-panel/api/save?show_inapp_panel=0&evil=1',
    store,
  }).out;
  assert.equal(badSave.response.status, 400);
  assert.equal(JSON.parse(badSave.response.body).ok, false);

  const settingsSample = () => ({
    floors: [
      {
        data: {
          nodes: [
            { functionId: 'profile', lifeInfo: { text: '我的生活' } },
            {
              functionId: 'tongyong',
              icon: 'https://img/icon.png',
              title: { color: '#111111', value: '通用' },
              subtitle: { color: '#888888', value: '' },
            },
          ],
        },
      },
    ],
  });

  const injected = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=myjdSetBusiness',
      bodyObj: settingsSample(),
    }).out.body
  );
  const nodes = injected.floors[0].data.nodes;
  assert.equal(nodes[0].functionId, 'rulehubJdPurePanel');
  assert.equal(nodes[0].jumpInfo.jumpUrl, 'https://pro.m.jd.com/rulehub-jd-panel');
  assert.equal('lifeInfo' in nodes[1], false);

  // 幂等性
  assertEmpty(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=myjdSetBusiness',
      bodyObj: injected,
    }).out
  );

  // 关闭面板入口时仍清理 lifeInfo
  const noEntry = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=myjdSetBusiness',
      bodyObj: settingsSample(),
      argOverrides: { show_inapp_panel: false },
    }).out.body
  );
  assert.equal(noEntry.floors[0].data.nodes.some((n) => n.functionId === 'rulehubJdPurePanel'), false);
  assert.equal('lifeInfo' in noEntry.floors[0].data.nodes[0], false);
});

/* ── 6. basicConfig 原位词法切片（14 模块 + 云控开关分离 + metadata 隔离 + 头清理） ── */
check('6. basicConfig surgical patch (14 sections + Orange-style splash guard + metadata isolation)', () => {
  const mkDoc = (perfVal) => ({
    code: '0',
    data: {
      JDHttpToolKit: {
        httpdns: { httpdns: '1', safeIPOpt: '1', socketopt: '1', socketBestIpOpt: '1', dnV: '1', dnsvip: '101.1.1.1' },
        JDImageHttpDnsConfig: { httpDnsEnable: '1', sniEnable: '1', ipv6Enable: '1' },
        dnsvipV6: { dnsvip_v6: '::1' },
        network: { apiAdvancedMode: '1', privacyEnable: '1' },
      },
      JDFoundationConfig: {
        NetworkConfig: { encryptTransmission: '1', encryptFailedThreshold: 5, encryptDomainList: 'api.m.jd.com', apiAdvancedMode: '1' },
        PhcEngineConfig: { phcEngineConfig: '1' },
        brUpdateConfig: { appDcbEnable: '1', dcbEnable: '1', dcbWhiteList: ['wareBusiness'], coldStartWhitelist: ['welcomeHome'] },
        NetSafeConfig: { serviceUnitEnable: 1, serviceUnitFunctionIds: ['search'] },
      },
      JDReact: { JDReactDNS: { switch: '1' } },
      JDCart: { requestEncryption: { isRequestBodyEncrypt: '1' } },
      JDSearch: {
        couponEncryptBodySwitcher: { shouldOpenEncrypt: '1' },
        searchRequest: { isEncryptBody: '1' },
      },
      JDUniformRecommend: { cacheCardCount: { value: { '101': '20', '9': '10' } } },
      JDMyJd: { recommendPreloadSwitchV15110: { value: '1' } },
      JDPersonalTN: { TNOtherFloorPerfOptKeys: perfVal },
      JDMessage: {
        socketmonitor: { isSocketEstablishedAhead: 1, isSocketReport: 1 },
        pushguide: { popUpTimes: '3', requestTimes: '2', pushDialogStyle4: '1' },
      },
      JDXView: {
        TejiaTabTip: { config: { disable: false } },
        xviewLaunchReqOptA2: { close: 0 },
        '15310-preDownload': { value: true },
        xviewLaunchiosReqOpt: { '8060hit': '1', delayTime: '1.8', close: '0' },
      },
      JDCronet: { enc_switch: '1', enc_businessTask: ['a'], wloginConfig: { enable: '1' }, lbsConfig: { enable: '1' }, keepKey: 'yes' },
      JDAdsCore: { adDegradationConfig: { degraded: '0' } },
      JDAD: { chainOptimization: { enable: '1' }, customsOptimization: { enable: '1' }, netConfig: { timeout: '10' } },
      JDDetentionShow: { JDDetentionSwitch: { switch: '1' } },
      keepUnchanged: { hello: 'world' },
    },
    metadata: {
      JDHttpToolKit: { httpdns: { httpdns: 'KEEP_META' } },
      JDCronet: { enc_switch: 'KEEP_META' },
      JDAdsCore: { adDegradationConfig: { degraded: 'KEEP_META' } },
    },
  });

  // 字符串形态 TNOtherFloorPerfOptKeys
  const res1 = runApi({
    url: 'https://api.m.jd.com/client.action?functionId=basicConfig',
    rawBody: JSON.stringify(mkDoc(JSON.stringify({ threeInOneFloorCacheOpt: '1', other: 'ok' }))),
    withEntityHeaders: true,
  }).out;
  for (const h of DROP_HEADERS) assert.equal(h in res1.headers, false, `header ${h} should be dropped`);
  assert.equal(res1.headers['X-Custom-Keep'], 'ok');

  const p1 = JSON.parse(res1.body);
  assert.equal(p1.data.JDHttpToolKit.httpdns.httpdns, '0');
  assert.equal(p1.data.JDHttpToolKit.httpdns.safeIPOpt, '0');
  assert.equal(p1.data.JDHttpToolKit.httpdns.socketopt, '0');
  assert.equal(p1.data.JDHttpToolKit.httpdns.socketBestIpOpt, '0');
  assert.equal(p1.data.JDHttpToolKit.httpdns.dnV, '0');
  assert.equal(p1.data.JDHttpToolKit.httpdns.dnsvip, '');
  assert.equal(p1.data.JDHttpToolKit.JDImageHttpDnsConfig.httpDnsEnable, '0');
  assert.equal(p1.data.JDHttpToolKit.dnsvipV6.dnsvip_v6, '');
  assert.equal(p1.data.JDHttpToolKit.network.apiAdvancedMode, '0');
  assert.equal(p1.data.JDFoundationConfig.NetworkConfig.encryptTransmission, '0');
  assert.equal(p1.data.JDFoundationConfig.NetworkConfig.encryptFailedThreshold, 1);
  assert.equal(p1.data.JDFoundationConfig.NetworkConfig.encryptDomainList, '');
  assert.equal(p1.data.JDFoundationConfig.NetworkConfig.apiAdvancedMode, '0');
  assert.equal(p1.data.JDFoundationConfig.PhcEngineConfig.phcEngineConfig, '0');
  assert.equal(p1.data.JDFoundationConfig.brUpdateConfig.appDcbEnable, '0');
  assert.equal(p1.data.JDFoundationConfig.brUpdateConfig.dcbEnable, '0');
  assert.deepEqual(p1.data.JDFoundationConfig.brUpdateConfig.dcbWhiteList, []);
  assert.deepEqual(p1.data.JDFoundationConfig.brUpdateConfig.coldStartWhitelist, []);
  assert.equal(p1.data.JDFoundationConfig.NetSafeConfig.serviceUnitEnable, 0);
  assert.equal(p1.data.JDReact.JDReactDNS.switch, '0');
  assert.equal(p1.data.JDCart.requestEncryption.isRequestBodyEncrypt, '0');
  assert.equal(p1.data.JDSearch.couponEncryptBodySwitcher.shouldOpenEncrypt, '0');
  assert.equal(p1.data.JDSearch.searchRequest.isEncryptBody, '0');
  assert.equal(p1.data.JDUniformRecommend.cacheCardCount.value['101'], '0');
  assert.equal(p1.data.JDUniformRecommend.cacheCardCount.value['9'], '10');
  assert.equal(p1.data.JDMyJd.recommendPreloadSwitchV15110.value, '0');
  assert.deepEqual(JSON.parse(p1.data.JDPersonalTN.TNOtherFloorPerfOptKeys), {
    threeInOneFloorCacheOpt: '0',
    other: 'ok',
  });
  assert.equal(p1.data.JDMessage.socketmonitor.isSocketEstablishedAhead, 0);
  assert.equal(p1.data.JDMessage.socketmonitor.isSocketReport, 0);
  assert.equal(p1.data.JDMessage.pushguide.popUpTimes, '0');
  assert.equal(p1.data.JDMessage.pushguide.requestTimes, '0');
  assert.equal(p1.data.JDMessage.pushguide.pushDialogStyle4, '0');
  assert.equal(p1.data.JDXView.TejiaTabTip.config.disable, true);
  assert.equal(p1.data.JDXView.xviewLaunchReqOptA2.close, 1);
  assert.equal(p1.data.JDXView['15310-preDownload'].value, false);
  assert.equal(p1.data.JDXView.xviewLaunchiosReqOpt.close, '1');
  assert.equal('enc_switch' in p1.data.JDCronet, false);
  assert.equal('enc_businessTask' in p1.data.JDCronet, false);
  assert.equal(p1.data.JDCronet.wloginConfig.enable, '0');
  assert.equal(p1.data.JDCronet.lbsConfig.enable, '0');
  assert.equal(p1.data.JDCronet.keepKey, 'yes');
  assert.equal(p1.data.JDAdsCore.adDegradationConfig.degraded, '1');
  assert.equal(p1.data.JDAD.chainOptimization.enable, '0');
  assert.equal(p1.data.JDAD.customsOptimization.enable, '0');
  assert.equal(p1.data.JDDetentionShow.JDDetentionSwitch.switch, '0');
  assert.equal(p1.metadata.JDHttpToolKit.httpdns.httpdns, 'KEEP_META');
  assert.equal(p1.metadata.JDCronet.enc_switch, 'KEEP_META');
  assert.equal(p1.metadata.JDAdsCore.adDegradationConfig.degraded, 'KEEP_META');

  // 对象形态 TNOtherFloorPerfOptKeys
  const p2 = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=basicConfig',
      rawBody: JSON.stringify(mkDoc({ threeInOneFloorCacheOpt: '1', keep: true })),
    }).out.body
  );
  assert.deepEqual(p2.data.JDPersonalTN.TNOtherFloorPerfOptKeys, {
    threeInOneFloorCacheOpt: '0',
    keep: true,
  });

  // 仅开启 jd_splash_clean（clean_jd_ads: false）时，仍执行传输防绕行 + JDAdsCore/JDAD 降级，不碰界面净化段
  const splashOnly = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=basicConfig',
      rawBody: JSON.stringify(mkDoc({ threeInOneFloorCacheOpt: '1' })),
      argOverrides: { clean_jd_ads: false, jd_splash_clean: true },
    }).out.body
  );
  assert.equal(splashOnly.data.JDHttpToolKit.httpdns.httpdns, '0');
  assert.equal(splashOnly.data.JDAdsCore.adDegradationConfig.degraded, '1');
  assert.equal(splashOnly.data.JDAD.chainOptimization.enable, '0');
  assert.equal(splashOnly.data.JDDetentionShow.JDDetentionSwitch.switch, '1');
  assert.equal(splashOnly.data.JDMyJd.recommendPreloadSwitchV15110.value, '1');
  assert.equal(splashOnly.data.JDXView['15310-preDownload'].value, true);

  // 两个开关都关闭时原样放行
  assertEmpty(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=basicConfig',
      rawBody: JSON.stringify(mkDoc({ threeInOneFloorCacheOpt: '1' })),
      argOverrides: { clean_jd_ads: false, jd_splash_clean: false },
    }).out
  );
});

/* ── 7. wareBusiness / asyncWare 原位切片 ──────────────────────────────── */
check('7. wareBusiness & asyncWare lexical excision (BottomTipBar + liveInfo)', () => {
  const sample =
    '{"tnOverlayDataMap":{"BottomTipBar":{"text":"您有1个红包即将过期"},"liveInfo":{"label":"直播讲解","id":1},"keepLive":{"liveInfo":{"label":"普通回放","id":2}}},"note":"\\"BottomTipBar\\":{\\"fake\\":1}","normal":123}';
  const patched = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=wareBusiness',
      rawBody: sample,
    }).out.body
  );
  assert.equal('BottomTipBar' in patched.tnOverlayDataMap, false);
  assert.equal('liveInfo' in patched.tnOverlayDataMap, false);
  assert.equal(patched.tnOverlayDataMap.keepLive.liveInfo.label, '普通回放');
  assert.equal(patched.note, '"BottomTipBar":{"fake":1}');
  assert.equal(patched.normal, 123);

  // Unicode 转义形式直播讲解在 asyncWare 中同样剔除
  const asyncSample = '{"node":{"liveInfo":{"label":"\\u76f4\\u64ad\\u8bb2\\u89e3"},"ok":true}}';
  const asyncOut = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?foo=1&functionId=asyncWare',
      rawBody: asyncSample,
    }).out.body
  );
  assert.equal('liveInfo' in asyncOut.node, false);
  assert.equal(asyncOut.node.ok, true);

  // 关闭 jd_live_layer 时保留 liveInfo
  const keepLive = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=wareBusiness',
      rawBody: sample,
      argOverrides: { jd_live_layer: false },
    }).out.body
  );
  assert.equal('BottomTipBar' in keepLive.tnOverlayDataMap, false);
  assert.equal(keepLive.tnOverlayDataMap.liveInfo.label, '直播讲解');
});

/* ── 8. start / startup 与 welcomeHome ──────────────────────────────────── */
check('8. start/startup & welcomeHome (cooldown lock, tabs, mTabId strip, babelChannel persist)', () => {
  const startOn = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=start',
      bodyObj: {
        images: [[{ url: 'https://m.360buyimg.com/a.jpg' }]],
        data: ['b'],
        showTimesDaily: 4,
        countdown: 1,
        fixedDisplayTime: 5,
        isNewCarousel: 1,
        dynamicDisplay: 1,
        firework: 1,
        showStartMins: '45',
        requestStartMins: '60',
        callback: '{"adMaterialId":"123"}',
        controlMaterials: [{ id: 1 }],
      },
    }).out.body
  );
  assert.deepEqual(startOn, {
    images: [],
    data: [],
    showTimesDaily: 0,
    countdown: 0,
    fixedDisplayTime: 0,
    isNewCarousel: 0,
    dynamicDisplay: 0,
    firework: 0,
    showStartMins: '999999',
    requestStartMins: '999999',
    callback: '',
    controlMaterials: 'null',
  });

  const startupOn = JSON.parse(
    runApi({
      url: 'https://squnit-api.m.jd.com/client.action?functionId=startup',
      bodyObj: { images: [1], showStartMins: 30, requestStartMins: 60 },
    }).out.body
  );
  assert.deepEqual(startupOn, { images: [], showStartMins: 999999, requestStartMins: 999999 });

  assertEmpty(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=start',
      bodyObj: { images: ['a'], showTimesDaily: 3 },
      argOverrides: { jd_splash_clean: false },
    }).out
  );

  const store = createStore();
  const home = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=welcomeHome',
      bodyObj: {
        multipleTabs: {
          content: {
            data: [
              { tabName: '首页', tabType: '0' },
              { tabName: '秒送', tabType: '1' },
              { tabName: '特价', tabType: '2', url: 'https://pro.m.jd.com/?babelChannel=ttt99&mTabId=88' },
              { tabName: '新品', tabType: '3', url: 'https://pro.m.jd.com/?mTabId=77&x=1' },
              { tabName: '直播', tabType: '4' },
            ],
          },
        },
        promotionTabs: [1],
        calender: {},
        floatLayer: {},
        topBgImgBig: 'bg',
        pullDownFloor: {},
        skinConfig: {},
        searchIcon: {},
        webViewFloorList: [{}],
        futureFloorList: [{ type: 'fullload' }],
        floorList: [
          { type: 'searchBar' },
          { type: 'dynamicIcon' },
          { type: 'hybrid' },
          { type: 'recommend', isAd: 1 },
        ],
      },
      argOverrides: { top_keep_tejia: true, top_keep_new: true },
      store,
    }).out.body
  );
  assert.deepEqual(home.multipleTabs.content.data.map((t) => t.tabName), ['首页', '秒送', '特价', '新品']);
  assert.equal(home.multipleTabs.content.data[2].url.includes('mTabId='), false);
  assert.equal(home.multipleTabs.content.data[3].url.includes('mTabId='), false);
  assert.ok(store.map.get('RuleHub.JdPure.TejiaChannels.v1').includes('ttt99'));
  assert.deepEqual(home.webViewFloorList, []);
  assert.deepEqual(home.futureFloorList, []);
  assert.deepEqual(home.floorList.map((f) => f.type), ['searchBar']);
  assert.equal('promotionTabs' in home, false);

  // 已记住的 ttt99 通道可在 qryAppBabelFloors 与 queryUpgradeMultiTab 生效
  const babelOut = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=qryAppBabelFloors',
      bodyObj: {
        channelPoint: { babelChannel: 'ttt99' },
        floatLayerList: [{}],
        floorList: [{ template: 'banner' }, { template: 'feeds' }],
      },
      store,
    }).out.body
  );
  assert.deepEqual(babelOut.floatLayerList, []);
  assert.deepEqual(babelOut.floorList.map((f) => f.template), ['feeds']);

  const multiTab = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=queryUpgradeMultiTab',
      bodyObj: {
        channelPoint: { babelChannel: 'ttt99' },
        upgradeMultiTab: {
          topTabIndex: 2,
          topTabList: [{ name: '推荐' }, { name: '9.9' }],
          tabConfig: { beckonLayerConfig: {} },
        },
      },
      store,
    }).out.body
  );
  assert.equal(multiTab.upgradeMultiTab.topTabList.length, 1);
  assert.equal(multiTab.upgradeMultiTab.topTabIndex, 0);
  assert.equal('beckonLayerConfig' in multiTab.upgradeMultiTab.tabConfig, false);
});

/* ── 9. uniformRecommend* 全分支与防误伤 ────────────────────────────────── */
check('9. uniformRecommend* branches (safe passthrough + home/tejia/cart/message)', () => {
  // 普通商品/凑单流（uniformRecommend38 或无特征 uniformRecommend）严格放行
  assertEmpty(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=uniformRecommend38',
      bodyObj: { wareInfoList: [{ skuId: '1' }] },
    }).out
  );
  assertEmpty(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=uniformRecommend',
      bodyObj: { wareInfoList: [{ skuId: '1' }] },
    }).out
  );

  // MessageCenter 全清空
  const msgCenter = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?appid=MessageCenter&functionId=uniformRecommend99',
      bodyObj: { wareInfoList: [{ skuId: '1' }], extra: 1 },
    }).out.body
  );
  assert.deepEqual(msgCenter, { code: '0', hasNext: false, wareInfoList: [], floors: [], data: [], list: [] });

  // 消息抽屉
  const drawer = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=uniformRecommend',
      bodyObj: { userFlagInfo: {}, isRetry: 0, title: '猜你喜欢', wareInfoList: [1], tabs: [1], hasNext: true, interactiveTab: {} },
    }).out.body
  );
  assert.deepEqual(drawer.wareInfoList, []);
  assert.equal(drawer.hasNext, false);
  assert.equal('interactiveTab' in drawer, false);

  // 购物车推荐
  const cartRec = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=uniformRecommend6',
      bodyObj: { wareInfoList: [1], hasNext: true, title: '快点来看看', dmTitle: '副标题' },
    }).out.body
  );
  assert.deepEqual(cartRec.wareInfoList, []);
  assert.equal(cartRec.title, '');
  assert.equal(cartRec.dmTitle, '');

  // 首页 uniformRecommend9c
  const homeRec = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=uniformRecommend9c',
      bodyObj: {
        wareInfoList: [
          { skuId: 'ok', jumpUrlType: 'rec_mini', jumpDesUrl: 'mini', isJumpApp: 1 },
          { skuId: 'ad1', isAd: '1' },
          { skuId: 'ad2', isMonetized: 'True' },
          { skuId: 'live', itemType: 66 },
          { skuId: 'store', isStoreGoods: '1' },
        ],
      },
    }).out.body
  );
  assert.equal(homeRec.wareInfoList.length, 1);
  assert.equal(homeRec.wareInfoList[0].skuId, 'ok');
  assert.equal('jumpUrlType' in homeRec.wareInfoList[0], false);

  // 特价页 uniformRecommend93
  const tejiaRec = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=uniformRecommend93',
      bodyObj: {
        tabs: [{ name: '推荐' }, { name: '数码' }],
        tabTnInfo: {},
        wareInfoList: [{ skuId: 'ok' }, { skuId: 'ad', clickUrl: 'https://jzt.jd.com/x' }],
      },
    }).out.body
  );
  assert.deepEqual(tejiaRec.tabs, []);
  assert.equal('tabTnInfo' in tejiaRec, false);
  assert.deepEqual(tejiaRec.wareInfoList.map((i) => i.skuId), ['ok']);
});

/* ── 10. 消息页、权限按钮、抽屉配置与购物车 ────────────────────────────── */
check('10. queryMessages, accountButtonV714, msgConfig, cart', () => {
  const msgOut = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=queryMessagesV1326',
      bodyObj: {
        index: 0,
        topTabList: [
          { tabName: 'Promotion', bubblesCount: 5, oldBubblesCount: 2, redPoint: true, oldRedPoint: true, msgTitle: '优惠' },
          { tabName: 'Service', bubblesCount: 1, redPoint: true },
        ],
        msgEntityList: [{ id: 1 }],
        msgAccountList: [{ id: 2 }],
        cursor: 'abc',
        activityCard: { id: 3 },
        harmonyShowTabFeeds: true,
      },
    }).out.body
  );
  assert.equal(msgOut.topTabList[0].bubblesCount, 0);
  assert.equal(msgOut.topTabList[0].redPoint, false);
  assert.equal(msgOut.topTabList[1].bubblesCount, 1);
  assert.deepEqual(msgOut.msgEntityList, []);
  assert.equal(msgOut.activityCard, null);
  assert.equal(msgOut.harmonyShowTabFeeds, false);

  const btnOut = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=accountButtonV714',
      bodyObj: { button: [{ name: '权益中心', landPageUrl: 'https://rights.m.jd.com/a' }] },
    }).out.body
  );
  assert.equal(btnOut.button, null);

  const cfgOut = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=msgConfig',
      bodyObj: {
        abtestResultMap: {
          feedStickyBottom: { result: { hitFeedStickyBottom: '1' } },
          feedHeightTest: { result: { feedHeight: '120' } },
        },
      },
    }).out.body
  );
  assert.equal(cfgOut.abtestResultMap.feedStickyBottom.result.hitFeedStickyBottom, '0');
  assert.equal(cfgOut.abtestResultMap.feedHeightTest.result.feedHeight, '0');

  const cartOut = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=cart',
      bodyObj: {
        emptyCartRecommendFloor: {},
        cartLocationMap: { loc_emptyCartFloor2: {}, keep: 1 },
        coupon: { couponId: 'c1' },
        cartInfo: { isShieldBottomRecommFlag: false },
      },
    }).out.body
  );
  assert.equal('emptyCartRecommendFloor' in cartOut, false);
  assert.equal('loc_emptyCartFloor2' in cartOut.cartLocationMap, false);
  assert.equal(cartOut.cartLocationMap.keep, 1);
  assert.equal('coupon' in cartOut, false);
  assert.equal(cartOut.cartInfo.isShieldBottomRecommFlag, true);
});

/* ── 11. personinfoBusiness 双路径与钱包开关 ────────────────────────────── */
check('11. personinfoBusiness dual paths, wallet toggle, marketTNFloor, bubbles', () => {
  const mkMine = () => ({
    titleBarIconBubble: {},
    floors: [
      { mId: 'marketTNFloor' },
      { mId: 'threeInOneFloor_v26' },
      { mId: 'custom', data: { tnConfig: { templateId: 'my_walletFloor_v2' } } },
      {
        mId: 'orderIdFloor',
        data: {
          commonPopup: {},
          commonTips: [1],
          tnData: {
            commentRemindInfo: { infos: [{ id: 1 }] },
            bigSaleFloor: {},
            equityList: [{ functionId: 'couponMiaoSong' }, { functionId: 'jingdou' }],
            walletList: [1],
            nodes: [{ walletList: [1] }, { name: 'keepNode' }],
          },
          topNavigationBar: { settingInfos: [{ redDot: { bubbleText: '工具' } }, { redDot: {} }] },
        },
      },
    ],
    others: {
      floors: [{ mId: 'bigSaleFloor' }, { mId: 'newWalletIdFloor' }, { mId: 'userinfo' }],
    },
  });

  const hideWalletOut = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=personinfoBusiness',
      bodyObj: mkMine(),
      argOverrides: { keep_wallet: false },
    }).out.body
  );
  assert.equal('titleBarIconBubble' in hideWalletOut, false);
  assert.deepEqual(hideWalletOut.floors.map((f) => f.mId), ['orderIdFloor']);
  assert.deepEqual(hideWalletOut.others.floors.map((f) => f.mId), ['userinfo']);
  const td = hideWalletOut.floors[0].data.tnData;
  assert.deepEqual(td.commentRemindInfo.infos, []);
  assert.equal('bigSaleFloor' in td, false);
  assert.equal('walletList' in td, false);
  assert.deepEqual(td.nodes, [{ name: 'keepNode' }]);
  assert.deepEqual(td.equityList.map((e) => e.functionId), ['jingdou']);
  assert.equal('redDot' in hideWalletOut.floors[0].data.topNavigationBar.settingInfos[0], false);
  assert.equal('redDot' in hideWalletOut.floors[0].data.topNavigationBar.settingInfos[1], true);

  const keepWalletOut = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=personinfoBusiness',
      bodyObj: mkMine(),
      argOverrides: { keep_wallet: true },
    }).out.body
  );
  assert.deepEqual(keepWalletOut.floors.map((f) => f.mId), ['threeInOneFloor_v26', 'custom', 'orderIdFloor']);
  assert.deepEqual(keepWalletOut.others.floors.map((f) => f.mId), ['newWalletIdFloor', 'userinfo']);
  assert.ok('walletList' in keepWalletOut.floors[2].data.tnData);
});

/* ── 12. 订单、物流、支付完成页与杂项接口 ───────────────────────────────── */
check('12. order/deliver/payFinish/discovery/newCustomerHb/hotSearch/shareBubble/tabHome/color', () => {
  const order = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=myOrderInfo',
      bodyObj: {
        floors: [
          { mId: 'plusFloor' },
          { mId: 'virtualServiceCenter', data: { virtualServiceCenters: [{ serviceList: [{ serviceTitle: '精选特惠' }, { serviceTitle: '客服' }] }] } },
          { mId: 'customerServiceFloor', data: { moreText: '点此获得更多服务', moreIcon: 'a', moreIcon_dark: 'b' } },
        ],
      },
    }).out.body
  );
  assert.equal(order.floors.length, 2);
  assert.deepEqual(order.floors[0].data.virtualServiceCenters[0].serviceList.map((x) => x.serviceTitle), ['客服']);
  assert.equal(order.floors[1].data.moreText, ' ');
  assert.equal('moreIcon' in order.floors[1].data, false);

  const deliver = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=orderTrackBusiness',
      bodyObj: { bannerInfo: {}, floors: [{ mId: 'jdDeliveryBanner' }, { mId: 'track' }] },
    }).out.body
  );
  assert.equal('bannerInfo' in deliver, false);
  assert.deepEqual(deliver.floors.map((f) => f.mId), ['track']);

  const guide = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=queryListAsyncInfo',
      bodyObj: { data: { guide: { order1: {} } } },
    }).out.body
  );
  assert.deepEqual(guide.data.guide, {});

  const pay = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=getPayFinishV2',
      bodyObj: {
        floors: [{ mId: 'pay_finish_waimai_rec_floor' }, { mId: 'realReceipt' }],
        data: { floors: [{ mId: 'bannerFloor' }, { mId: 'keep1' }] },
        result: { floors: [{ mId: 'x', isAd: true }, { mId: 'keep2' }] },
      },
    }).out.body
  );
  assert.deepEqual(pay.floors.map((f) => f.mId), ['realReceipt']);
  assert.deepEqual(pay.data.floors.map((f) => f.mId), ['keep1']);
  assert.deepEqual(pay.result.floors.map((f) => f.mId), ['keep2']);

  const disc = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=jdDiscoveryFloorWithList',
      bodyObj: {
        indexBanner: [
          { id: 10, title: '推荐' },
          { id: 20, title: '关注', redPointStatus: 1 },
        ],
        defaultTabId: '10',
        redShowTabId: '10',
      },
    }).out.body
  );
  assert.equal(disc.indexBanner.length, 1);
  assert.equal(disc.defaultTabId, '20');
  assert.equal(disc.redShowTabId, '');

  const hb = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=videoHb_newCustomerHbLayer',
      bodyObj: { data: { popAlertInfo: {}, popTipInfo: {}, isShow: 1, popHb: '1', floatType: 2, desktopWidgetFlag: true } },
    }).out.body
  );
  assert.equal(hb.data.isShow, 0);
  assert.equal(hb.data.popHb, '0');
  assert.equal(hb.data.desktopWidgetFlag, false);
  assert.equal('popAlertInfo' in hb.data, false);

  const hot = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=hotSearchTerms',
      bodyObj: { data: [{ rankName: '热搜' }] },
    }).out.body
  );
  assert.deepEqual(hot.data, []);

  const share = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=queryWechatDomainActivity_jsf',
      bodyObj: { data: { bubbleTextContent: '领福利', redDotStatus: 1, hitActivity: true, isHitActivity: true } },
    }).out.body
  );
  assert.equal(share.data.bubbleTextContent, '');
  assert.equal(share.data.hitActivity, false);

  const tabInfo = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=getTabHomeInfo',
      bodyObj: { result: { iconInfo: {}, roofTop: {}, ok: 1 } },
    }).out.body
  );
  assert.deepEqual(tabInfo.result, { ok: 1 });

  const colorRes = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=queryFloorDataForColor',
      bodyObj: { CHANNEL_FLOOR_RES: { itemDataMap: { a: 1 } } },
    }).out.body
  );
  assert.deepEqual(colorRes.CHANNEL_FLOOR_RES.itemDataMap, {});
});

/* ── 13. 秒送与京东外卖（含 UA 差异与 feedsTabDataSize 类型保持） ────────── */
check('13. hours_home, hours_feeds_*, hours_feeds_page, wmHome, dianping', () => {
  const hh = JSON.parse(
    runApi({
      url: 'https://color.jddj.com/client.action?functionId=hours_home',
      headers: { 'User-Agent': 'JD4iPhone/16.2.0' },
      bodyObj: {
        result: {
          config: {
            searchFloor: { data: [{ searchWords: ['奶茶'] }] },
            topTabFloor: {
              data: [
                { tabName: '常点', selectFlag: 1 },
                { tabName: '首页', selectFlag: 0 },
              ],
            },
          },
          data: [
            { floorStyle: '37' },
            { tnConfigVO: { businessCode: 'nearby_HourlyGo_Operation_Tags' } },
            { floorStyle: '10' },
          ],
        },
      },
    }).out.body
  );
  assert.equal('searchWords' in hh.result.config.searchFloor.data[0], false);
  assert.equal(hh.result.data.length, 1);
  assert.equal(hh.result.config.topTabFloor.data.length, 1);
  assert.equal(hh.result.config.topTabFloor.data[0].selectFlag, 1);

  const mkFeeds = () => ({
    result: {
      homeChannelFloorVOS: [
        { floorStyle: '92' },
        { tnConfigVO: { businessCode: 'HourlyGo_HotProductFloor' } },
        { floorStyle: '11' },
      ],
      feedsDataList: [
        {
          feedsTabDataSize: '3',
          feedsDataVOList: [
            { id: 'store1', tnConfigVO: { businessCode: 'HourlyGo_Store' } },
            { id: 'ad1', tnConfigVO: { businessCode: 'HourlyGo_CMS_Banner' } },
            { id: 'ad2', tnConfigVO: { businessCode: 'HourlyGo_Retail_Hot_Products_V2' } },
          ],
        },
      ],
    },
  });

  // 京东 App 默认移除 Operation_Tags(92) 与超级补贴，并移除插播
  const jdFeeds = JSON.parse(
    runApi({
      url: 'https://color.jddj.com/client.action?functionId=hours_feeds_1001',
      headers: { 'User-Agent': 'JD4iPhone/16.2.0' },
      bodyObj: mkFeeds(),
    }).out.body
  );
  assert.deepEqual(jdFeeds.result.homeChannelFloorVOS.map((f) => f.floorStyle), ['11']);
  assert.equal(jdFeeds.result.feedsDataList[0].feedsDataVOList.length, 1);
  assert.equal(jdFeeds.result.feedsDataList[0].feedsTabDataSize, '1');

  // 京东 App 开启保留按钮与超级补贴
  const jdFeedsKeep = JSON.parse(
    runApi({
      url: 'https://color.jddj.com/client.action?functionId=hours_feeds_1001',
      headers: { 'User-Agent': 'JD4iPhone/16.2.0' },
      bodyObj: mkFeeds(),
      argOverrides: { ms_keep_top_grid: true, ms_keep_subsidy: true },
    }).out.body
  );
  assert.equal(jdFeedsKeep.result.homeChannelFloorVOS.length, 3);

  // 独立京东外卖 App 始终保留 homeChannelFloorVOS，但仍去插播
  const wmFeeds = JSON.parse(
    runApi({
      url: 'https://color.jddj.com/client.action?functionId=hours_feeds_1001',
      headers: { 'User-Agent': 'JDWaimai/16.1.83' },
      bodyObj: mkFeeds(),
    }).out.body
  );
  assert.equal(wmFeeds.result.homeChannelFloorVOS.length, 3);
  assert.equal(wmFeeds.result.feedsDataList[0].feedsDataVOList.length, 1);

  // 翻页累计计数扣减（number 类型保持）
  const pageOut = JSON.parse(
    runApi({
      url: 'https://color.jddj.com/client.action?functionId=hours_feeds_page',
      bodyObj: {
        result: {
          feedsTabDataSize: 20,
          data: [
            { id: 's1', tnConfigVO: { businessCode: 'HourlyGo_Store' } },
            { id: 'b1', tnConfigVO: { businessCode: 'HourlyGo_CMS_Banner' } },
          ],
        },
      },
    }).out.body
  );
  assert.equal(pageOut.result.data.length, 1);
  assert.strictEqual(pageOut.result.feedsTabDataSize, 19);

  // wmHome
  const wmHide = JSON.parse(
    runApi({
      url: 'https://color.jddj.com/client.action?functionId=wmHome',
      bodyObj: {
        floors: [
          { mId: 'recommendfloor' },
          { refId: 'newIconfloorTN' },
          { mId: 'newWalletIdFloor' },
          { mId: 'order', data: { tnData: { newsInfo: {}, walletList: [1], keep: 1 } } },
        ],
      },
    }).out.body
  );
  assert.deepEqual(wmHide.floors.map((f) => f.mId), ['order']);
  assert.deepEqual(wmHide.floors[0].data.tnData, { keep: 1 });

  const wmKeep = JSON.parse(
    runApi({
      url: 'https://color.jddj.com/client.action?functionId=wmHome',
      bodyObj: { floors: [{ mId: 'newWalletIdFloor' }, { refId: 'newIconfloorTN' }] },
      argOverrides: { keep_wallet: true },
    }).out.body
  );
  assert.deepEqual(wmKeep.floors.map((f) => f.mId), ['newWalletIdFloor']);

  // dianping
  const dp = JSON.parse(
    runApi({
      url: 'https://api.m.jd.com/client.action?functionId=dpHomePage',
      bodyObj: {
        data: {
          searchDTO: { searchWords: ['火锅'] },
          wishlistDTO: { bubbleTip: '领券' },
          tabList: [
            { code: 'recommendation', dpHomeFeedTabResultDTOList: [1, 2, 3], dpHomeBannerResultDTOList: ['ad'] },
            { code: 'find_food', dpHomeBannerResultDTOList: ['ad'] },
            { code: 'other' },
          ],
        },
      },
    }).out.body
  );
  assert.equal('searchWords' in dp.data.searchDTO, false);
  assert.equal('bubbleTip' in dp.data.wishlistDTO, false);
  assert.deepEqual(dp.data.tabList.map((t) => t.code), ['recommendation', 'find_food']);
  assert.deepEqual(dp.data.tabList[0].dpHomeFeedTabResultDTOList, [1, 2]);
  assert.deepEqual(dp.data.tabList[0].dpHomeBannerResultDTOList, []);
});

/* ── 14. H5 活动页净化与幂等 ────────────────────────────────────────────── */
check('14. H5 active pages (shop quickLinks + new paginationFlrs + floatLayer escape)', () => {
  const mkHtml = (doc) =>
    `<html><head></head><body><script>\nwindow.__react_data__ = ${JSON.stringify(doc)};\n</script></body></html>`;

  const shopHtml = mkHtml({
    activityData: {
      haveFloatLayer: true,
      floatLayerList: [{ id: 1 }],
      floorList: [{ template: 'floatLayer', moduleId: 1 }, { template: 'feed', moduleId: 2 }],
      orderedFloorList: [{ template: 'floatLayer', moduleId: 1 }, { template: 'feed', moduleId: 2 }],
    },
  });
  const shopOut = runApi({
    url: 'https://pro.m.jd.com/mall/active/3qiRpDyYgnnYFbuzuTatBgbKdtFr/index.html',
    rawBody: shopHtml,
    withEntityHeaders: true,
  }).out;
  assert.ok(shopOut.body.includes('<style id="rulehub-jd-h5-style">.quickLinks{display:none!important}</style>'));
  assert.ok(shopOut.body.includes('"haveFloatLayer":false'));
  assert.ok(shopOut.body.includes('"floatLayerList":[]'));
  for (const h of DROP_HEADERS) assert.equal(h in shopOut.headers, false);
  // 幂等
  assertEmpty(
    runApi({
      url: 'https://pro.m.jd.com/mall/active/3qiRpDyYgnnYFbuzuTatBgbKdtFr/index.html',
      rawBody: shopOut.body,
    }).out
  );

  const newHtml = mkHtml({
    activityData: {
      paginationFlrs: JSON.stringify([['101', '202']]),
      floatLayerList: [],
      floorList: [
        { moduleId: 100, template: 'banner', desc: '</script>\u2028\u2029' },
        { moduleId: 101, template: 'feeds', providerData: { tabList: [{ id: 1 }] } },
        { moduleId: 303, template: 'floatLayer' },
      ],
    },
  });
  const newOut = runApi({
    url: 'https://h5static.m.jd.com/mall/active/3ejBfFZtaQMQ4RYpBxHekmm9vyrs/index.html',
    rawBody: newHtml,
  }).out;
  assert.ok(newOut.body.includes('.module_100'));
  assert.ok(newOut.body.includes('.module_202'));
  assert.equal(newOut.body.includes('.module_101'), false);
  assert.ok(newOut.body.includes('<\\/script>'));
  assert.ok(newOut.body.includes('\\u2028\\u2029'));
});

/* ── 15. 声明式 body-rewrite jq 实跑校验 ────────────────────────────────── */
check('15. body-rewrite response-jq rules run cleanly on real jq', () => {
  const [liteRule, splashRule] = overrideDoc.http['body-rewrite'];
  const extractJq = (rule, argVal) => {
    const parts = rule.split(' ', 3);
    const expr = rule.slice(parts[0].length + parts[1].length + 2);
    return expr.replace(/\$\{args\.[A-Za-z0-9_]+\}/g, argVal);
  };

  const liteSample = JSON.stringify({ data: { jdLiteAdvertisingVO: { ad: 1 }, keep: 2 } });
  const liteOn = JSON.parse(execFileSync('jq', ['-c', extractJq(liteRule, 'true')], { input: liteSample, encoding: 'utf8' }));
  assert.deepEqual(liteOn, { data: { keep: 2 } });
  const liteOff = JSON.parse(execFileSync('jq', ['-c', extractJq(liteRule, 'false')], { input: liteSample, encoding: 'utf8' }));
  assert.deepEqual(liteOff, { data: { jdLiteAdvertisingVO: { ad: 1 }, keep: 2 } });

  const splashSample = JSON.stringify({
    data: {
      images: [1],
      splashAd: {},
      showTimesDaily: 5,
      fixedDisplayTime: 3,
      countdown: 1,
      isNewCarousel: 1,
      showStartMins: '45',
      requestStartMins: '60',
      keep: 'ok',
    },
  });
  const splashOn = JSON.parse(execFileSync('jq', ['-c', extractJq(splashRule, 'true')], { input: splashSample, encoding: 'utf8' }));
  assert.deepEqual(splashOn, {
    data: {
      showTimesDaily: 0,
      fixedDisplayTime: 0,
      countdown: 0,
      isNewCarousel: 0,
      showStartMins: '999999',
      requestStartMins: '999999',
      keep: 'ok',
    },
  });
  const splashOff = JSON.parse(execFileSync('jq', ['-c', extractJq(splashRule, 'false')], { input: splashSample, encoding: 'utf8' }));
  assert.equal(splashOff.data.showTimesDaily, 5);

  const nonSplashSample = JSON.stringify({ code: 200, message: '请求成功', data: { deviceLevel: 2 } });
  const nonSplashOut = JSON.parse(execFileSync('jq', ['-c', extractJq(splashRule, 'true')], { input: nonSplashSample, encoding: 'utf8' }));
  assert.deepEqual(nonSplashOut, { code: 200, message: '请求成功', data: { deviceLevel: 2 } });
});

console.log(`\n全部 ${passed} 组京东测试通过 ✅`);
