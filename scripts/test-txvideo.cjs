const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const zlib = require("node:zlib");

const SCRIPT = path.join(__dirname, "..", "Stash", "txvideo-ad.stash.js");
const payload = fs.readFileSync(SCRIPT, "utf8");
let tests = 0;

function run(url, body, response = true, argument = "", headers = {}) {
  const output = [];
  const logs = [];
  const box = {
    $request: { url, method: "POST", headers },
    $argument: argument,
    $done: (value) => output.push(value),
    console: { log: (message) => logs.push(String(message)) },
  };
  const input = body instanceof Uint8Array ? new Uint8Array(body) : body;
  if (response) box.$response = { body: input, status: 200, headers: {} };
  else box.$request.body = input;
  vm.runInNewContext(payload, box, { timeout: 1000 });
  assert.equal(output.length, 1, "$done must be called once");
  assert.equal(logs.length, 0, "unexpected script error: " + logs.join(" | "));
  tests++;
  return output[0];
}

const concat = (...parts) => Buffer.concat(parts);
const ev = (value) => {
  const bytes = [];
  do {
    bytes.push((value & 127) | (value > 127 ? 128 : 0));
    value = Math.floor(value / 128);
  } while (value);
  return Buffer.from(bytes);
};
const field = (number, data) => concat(ev(number * 8 + 2), ev(data.length), data);
const empty = Buffer.alloc(0);

function frame(header, body = empty) {
  const out = Buffer.alloc(16 + header.length + body.length);
  out[0] = 9;
  out[1] = 48;
  out.writeUInt32BE(out.length, 4);
  out.writeUInt16BE(header.length, 8);
  header.copy(out, 16);
  body.copy(out, 16 + header.length);
  return out;
}

const url = "https://i.video.qq.com/?test=1";

// 1-2. Request-side blocking: GetSplashPreload must pass through (scrubbed on response),
// while realtime poll & newly added reward/activity/task funcs are renamed on i.video / (t)pbaccess.
const splashPreloadFunc = "/trpc.business_splash.ad_ssp_splash.splashService/GetSplashPreload";
assert.equal(Object.keys(run(url, frame(field(7, Buffer.from(splashPreloadFunc))), false)).length, 0, "GetSplashPreload request must pass through");
const blockedRequestFuncs = [
  "/trpc.business_splash.ad_ssp_splash.splashService/GetSplashRealtimePoll",
  "/trpc.reward_ad_ssp.reward_ad_ssp_service.adService/GetFollowHeartRewardAdInfo",
  "/trpc.promotion.adapter.adapter/GetFloatActivity",
  "/trpc.growth_raptor.generic_task.GenericTask/BatchQueryBizAdInfos",
];
for (const reqHost of ["i.video.qq.com", "pbaccess.video.qq.com", "tpbaccess.video.qq.com"]) {
  const reqUrl = "https://" + reqHost + "/?test=1";
  for (const funcName of blockedRequestFuncs) {
    const reqFrame = frame(field(7, Buffer.from(funcName)));
    const leaf = funcName.slice(funcName.lastIndexOf("/") + 1);
    const renamed = "X" + leaf.slice(1);
    for (const zip of [false, true]) {
      const raw = zip ? zlib.gzipSync(reqFrame) : reqFrame;
      const result = run(reqUrl, raw, false);
      let out = Buffer.from(result.body);
      if (zip) out = zlib.gunzipSync(out);
      assert.equal(out.length, reqFrame.length);
      assert.ok(out.includes(Buffer.from(renamed)), "expected renamed " + renamed);
      assert.ok(!out.includes(Buffer.from(funcName)));
    }
  }
}
assert.equal(Object.keys(run(url, frame(field(7, Buffer.from("/service/Normal"))), false)).length, 0);

// 3-4. Feed ad response cleaning, plain and gzip.
const adType = Buffer.from("type.googleapis.com/test.AdResponseInfo");
const cleanBody = concat(field(1, field(1, field(1, adType))), field(2, Buffer.from("keep")));
for (const zip of [false, true]) {
  const raw = zip ? zlib.gzipSync(frame(empty, cleanBody)) : frame(empty, cleanBody);
  const result = run(url, raw, true);
  let out = Buffer.from(result.body);
  if (zip) out = zlib.gunzipSync(out);
  assert.equal(out.subarray(16).toString(), field(2, Buffer.from("keep")).toString());
}

// 5-6. AB config patching: disable QUIC/NAC without injecting simple_mode_config.
const abEntry = (key, json) => field(3, concat(field(1, Buffer.from(key)), field(2, field(1, Buffer.from(json)))));
const abBody = concat(ev(8), ev(100), field(3, field(1, Buffer.from("other_config"))));
for (const zip of [false, true]) {
  const raw = zip ? zlib.gzipSync(abBody) : abBody;
  assert.equal(Object.keys(run("https://config.ab.qq.com/tab/GetTabRemoteConfig", raw, true, "drop_more=true")).length, 0);
}
{
  const abWithNetQuic = concat(
    ev(8),
    ev(100),
    abEntry("network_resolve_config", JSON.stringify({ enablePreResolve: true, enableNac: true, enableHdns: true })),
    abEntry("ios_nx_netframework_compatible", JSON.stringify({ quic: { enabled: true, allPbReqEnabled: true, allJceReqEnabled: true } }))
  );
  for (const zip of [false, true]) {
    const raw = zip ? zlib.gzipSync(abWithNetQuic) : abWithNetQuic;
    const res = run("https://config.ab.qq.com/tab/GetTabRemoteConfig", raw, true, "drop_more=true");
    let out = Buffer.from(res.body);
    if (zip) out = zlib.gunzipSync(out);
    assert.ok(!out.includes(Buffer.from("simple_mode_config")), "must not inject simple_mode_config");
    assert.ok(out.includes(Buffer.from('"enableNac":false')), "network_resolve_config must be patched");
    assert.ok(out.includes(Buffer.from('"enabled":false')), "ios_nx_netframework_compatible must disable quic");
  }
}

// 7. rdelivery text rewrite.
{
  const result = run("https://rdelivery.qq.com/v1/sdkconfig/get", JSON.stringify({ tab_gray: true, keep: 1 }), true);
  assert.equal(result.body, JSON.stringify({ tab_gray: false, keep: 1 }));
}
assert.equal(Object.keys(run("https://rdelivery.qq.com/v1/sdkconfig/get", JSON.stringify({ tab_gray: false }), true)).length, 0);

// JCE helpers.
const ji = (tag, value) => value === 0
  ? Buffer.from([(tag << 4) | 12])
  : value < 128
    ? Buffer.from([(tag << 4), value])
    : Buffer.from([(tag << 4) | 1, value >> 8, value & 255]);
const str = (tag, value) => concat(Buffer.from([(tag << 4) | 6, Buffer.byteLength(value)]), Buffer.from(value));
const simple = (tag, data) => concat(Buffer.from([(tag << 4) | 13, 0]), ji(0, data.length), data);

function jce(cmd, body) {
  const inner = concat(Buffer.alloc(16), simple(1, body), Buffer.from([40]));
  inner[0] = 38;
  inner.writeUInt32BE(inner.length, 1);
  const head = Buffer.alloc(68);
  head[0] = 19;
  head[8] = cmd >> 16;
  head[9] = (cmd >> 8) & 255;
  head[10] = cmd & 255;
  head.writeUInt32BE(inner.length, 64);
  const out = concat(head, zlib.gzipSync(inner), Buffer.from([3]));
  out.writeUInt32BE(out.length, 1);
  return out;
}

function jrun(cmd, body) {
  const result = run("https://iacc.qq.com/", jce(cmd, body), true);
  const out = Buffer.from(result.body);
  assert.equal(out.readUInt32BE(1), out.length);
  const inner = zlib.gunzipSync(out.subarray(68, -1));
  assert.equal(out.readUInt32BE(64), inner.length);
  assert.equal(inner.readUInt32BE(1), inner.length);
  return inner;
}

// 8. Teen config.
const teen = concat(ji(4, 1), str(9, "0123456789ABCDEF0123456789ABCDEF"), Buffer.from([106]), str(0, "popup"), Buffer.from([11]));
const teenOut = jrun(89738, teen);
assert.ok(teenOut.includes(ji(4, 0)));
assert.ok(!teenOut.includes(Buffer.from("popup")));

// 9. Play tips.
const tipsOut = jrun(126577, concat(Buffer.from([24]), ji(0, 2), str(0, "4_operator_info"), str(1, "drop"), str(0, "keep_key"), str(1, "keep_value")));
assert.ok(!tipsOut.includes(Buffer.from("4_operator_info")));
assert.ok(tipsOut.includes(Buffer.from("keep_value")));

// 10. Roll ads.
for (const cmd of [129278, 130273]) {
  const rollOut = jrun(cmd, concat(Buffer.from([41]), ji(0, 1), str(0, "livemsg")));
  assert.ok(!rollOut.includes(Buffer.from("livemsg")));
  assert.ok(rollOut.includes(Buffer.from([41, 12])));
}

// 11. Pause ad (JCE 129196).
const pauseItem = concat(Buffer.from([0x06, 7]), Buffer.from("livemsg"));
const pauseList = concat(Buffer.from([0x09]), ji(0, 1), pauseItem);
const pauseMap = concat(Buffer.from([0x1a]), simple(1, pauseList), Buffer.from([0x0b]));
const pauseOut = jrun(129196, pauseMap);
assert.ok(!pauseOut.includes(Buffer.from("livemsg")), "pause ad list must be cleared");

// 12. Pause ad control: unrelated list must pass through.
const otherItem = concat(Buffer.from([0x06, 8]), Buffer.from("othermsg"));
const otherList = concat(Buffer.from([0x09]), ji(0, 1), otherItem);
const otherMap = concat(Buffer.from([0x1a]), simple(1, otherList), Buffer.from([0x0b]));
assert.equal(Object.keys(run("https://iacc.qq.com/", jce(129196, otherMap), true)).length, 0);

// 13-14. Waterfall feed ad removal, nested ad sub-block removal, and truly unrelated control.
function feedBody(tag, typeName = "type.googleapis.com/test.AdFeedInfo") {
  const block = concat(field(1, Buffer.from("inner_module_id")), field(4, field(1, Buffer.from(typeName))));
  const level1 = field(1, block);
  const level2 = field(5, level1);
  const element = concat(field(1, Buffer.from("some_module_id")), field(6, Buffer.from(tag)), field(2, level2));
  return field(1, element);
}
const feedResult = run(url, frame(empty, feedBody("waterfall_feeds_module_mergeid")), true);
assert.equal(Buffer.from(feedResult.body).length, 16, "waterfall feed element must be removed");
const mixedOut = Buffer.from(run(url, frame(empty, feedBody("normal_module")), true).body);
assert.ok(mixedOut.length > 16 && mixedOut.includes(Buffer.from("some_module_id")), "mixed module shell must be preserved");
assert.ok(!mixedOut.includes(Buffer.from("AdFeedInfo")) && !mixedOut.includes(Buffer.from("inner_module_id")), "nested AdFeedInfo block must be removed");
assert.equal(Object.keys(run(url, frame(empty, feedBody("normal_module", "type.googleapis.com/test.NormalCard")), true)).length, 0, "unrelated module must pass through");

// 15. QAD SDK config (JCE 129513): extended patches, UTF-8 preservation & idempotency.
const str4 = (tag, value) => {
  const buf = Buffer.from(value, "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(buf.length, 0);
  return concat(Buffer.from([(tag << 4) | 7]), len, buf);
};
{
  const sdkJson = {
    insideVideoAdConfig: {
      warnerAlertViewMessage: "跳过广告提示：当前内容包含赞助",
      enableVideoCache: true,
      maxVideoCacheCount: 5,
      maxRewardAdCacheCount: 3,
      insideShakeFactorX: "1.2",
      insideShakeFactorY: "1.3",
      insideShakeFactorZ: "1.4",
    },
    splashConfig: {
      splashAdClose: false,
      disableLocalOrderSelection: false,
      coldLaunchAdTotalTimeoutIntervalMS: 3000,
      hotLaunchAdTotalTimeoutIntervalMS: 2000,
      splashRealtimePollTimeout: 1500,
      hotSplashRealtimePollTimeout: 1500,
      splashPreloadTimeout: 0,
      splashPreloadDelay: 3,
      splashPreloadInterval: 0,
      splashShakeFactorX: "1.5",
      splashShakeFactorY: "1.5",
      splashShakeFactorZ: "1.5",
      splashCpmMaxRetrytimes: 2,
      splashRealtimePollMaxRetryTimes: 2,
      splashPreloadRetryTimes: 2,
      enableLocalSelectionOptimize: true,
      isLocalOptimizing: true,
      isRealTimeLocalOptimizing: true,
      videoDownloadStrategy: 2,
      enableColdLaunchContinueSelectSpa: true,
      enableHotLaunchContinueSelectSpa: true,
      enableHotLaunchSplashAd: true,
      isLandscapeHotStartSplashOpen: true,
      enableParallelSelectLocalCPM: true,
      isRealtimeBestOrderEnable: true,
      enableNoCacheOnlineSelect: true,
      isSupportOnlineSelectCPD: true,
      isSupportMergeLongTermSplashAd: true,
      mergeLongTermSplashAdMaxSize: 50,
      enableSplashUseDiffvMindServer: true,
      isQuicNetworkFrame: true,
      splashQuicStrategy: 1,
    },
    richMediaConfig: { splashRichAdTimeoutInterval: 5000 },
    pendantAdConfig: { openStatus: true, showTimesPerDay: 999999, openPage: ["home"] },
    feedAdConfig: { enableFilterCachedFeedsAd: false, enableImmersiveAdFloatButton: true },
    focusAdConfig: { focusShakeFactorX: 1, focusShakeFactorY: 2, focusShakeFactorZ: 3 },
    wvpConfig: { enableLandingPagePreload: true },
    templateConfig: { enableSplashTemplate: true },
  };
  const sdkOut = jrun(129513, concat(Buffer.from([0x0c]), str4(1, JSON.stringify(sdkJson))));
  const idx = sdkOut.indexOf(Buffer.from('{"insideVideoAdConfig"'));
  assert.ok(idx > 0, "patched SDK JSON must exist in output");
  const len = sdkOut.readUInt32BE(idx - 4);
  const patched = JSON.parse(sdkOut.subarray(idx, idx + len).toString("utf8"));
  assert.equal(patched.insideVideoAdConfig.warnerAlertViewMessage, "跳过广告提示：当前内容包含赞助");
  assert.equal(patched.insideVideoAdConfig.enableVideoCache, false);
  assert.equal(patched.insideVideoAdConfig.maxVideoCacheCount, 0);
  assert.equal(patched.insideVideoAdConfig.maxRewardAdCacheCount, 0);
  assert.equal(patched.insideVideoAdConfig.insideShakeFactorX, "999");
  assert.equal(patched.splashConfig.splashAdClose, true);
  assert.equal(patched.splashConfig.disableLocalOrderSelection, true);
  assert.equal(patched.splashConfig.coldLaunchAdTotalTimeoutIntervalMS, 0);
  assert.equal(patched.splashConfig.hotLaunchAdTotalTimeoutIntervalMS, 0);
  assert.equal(patched.splashConfig.splashPreloadTimeout, 15);
  assert.equal(patched.splashConfig.splashPreloadDelay, 0);
  assert.equal(patched.splashConfig.splashPreloadInterval, 15);
  assert.equal(patched.splashConfig.splashShakeFactorX, "999");
  assert.equal(patched.splashConfig.splashCpmMaxRetrytimes, 0);
  assert.equal(patched.splashConfig.isLocalOptimizing, false);
  assert.equal(patched.splashConfig.videoDownloadStrategy, 0);
  assert.equal(patched.splashConfig.enableColdLaunchContinueSelectSpa, false);
  assert.equal(patched.splashConfig.enableHotLaunchSplashAd, false);
  assert.equal(patched.splashConfig.isLandscapeHotStartSplashOpen, false);
  assert.equal(patched.splashConfig.enableNoCacheOnlineSelect, false);
  assert.equal(patched.splashConfig.enableParallelSelectLocalCPM, false);
  assert.equal(patched.splashConfig.isRealtimeBestOrderEnable, false);
  assert.equal(patched.splashConfig.isSupportOnlineSelectCPD, false);
  assert.equal(patched.splashConfig.isSupportMergeLongTermSplashAd, false);
  assert.equal(patched.splashConfig.mergeLongTermSplashAdMaxSize, 0);
  assert.equal(patched.splashConfig.enableLocalSelectionOptimize, false);
  assert.equal(patched.splashConfig.isRealTimeLocalOptimizing, false);
  assert.equal(patched.splashConfig.enableSplashUseDiffvMindServer, false);
  assert.equal(patched.splashConfig.isQuicNetworkFrame, false);
  assert.equal(patched.splashConfig.splashQuicStrategy, 0);
  assert.equal(patched.richMediaConfig.splashRichAdTimeoutInterval, 0);
  assert.equal(patched.pendantAdConfig.openStatus, false);
  assert.equal(patched.pendantAdConfig.showTimesPerDay, 0);
  assert.deepEqual(patched.pendantAdConfig.openPage, []);
  assert.equal(patched.feedAdConfig.enableFilterCachedFeedsAd, true);
  assert.equal(patched.feedAdConfig.enableImmersiveAdFloatButton, false);
  assert.equal(patched.focusAdConfig.focusShakeFactorX, 999);
  assert.equal(patched.wvpConfig.enableLandingPagePreload, false);
  assert.equal(patched.templateConfig.enableSplashTemplate, false);

  // Already patched payload should pass through unchanged.
  assert.equal(Object.keys(run("https://iacc.qq.com/", jce(129513, concat(Buffer.from([0x0c]), str4(1, JSON.stringify(patched)))), true)).length, 0);
}

// 16. GetSplashPreload response rewriting: i.video tRPC, iacc-tunnelled tRPC (cmd=0x01626c), and pbaccess raw PB (shelled & bare).
{
  const preloadL2 = concat(
    field(1, Buffer.from("trace_keep")),
    field(4, Buffer.from("cached_order_id_drop")),
    field(6, field(1, concat(field(1, Buffer.from("2026-12-20")), field(2, Buffer.from("order_slot_payload_drop")))))
  );
  const preloadBody = concat(ev(8), ev(0), field(2, preloadL2));
  const preloadFrame = frame(field(7, Buffer.from(splashPreloadFunc)), preloadBody);

  // 16a. i.video.qq.com tRPC frame (plain + gzip)
  for (const zip of [false, true]) {
    const res = run(url, zip ? zlib.gzipSync(preloadFrame) : preloadFrame, true);
    let out = Buffer.from(res.body);
    if (zip) out = zlib.gunzipSync(out);
    assert.equal(out.readUInt32BE(4), out.length);
    assert.ok(out.includes(Buffer.from("trace_keep")));
    assert.ok(out.includes(Buffer.from("2026-12-20")));
    assert.ok(!out.includes(Buffer.from("cached_order_id_drop")));
    assert.ok(!out.includes(Buffer.from("order_slot_payload_drop")));
    const todayCn = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    assert.ok(out.includes(Buffer.from(todayCn)), "today CN date must be present in empty schedule");
  }

  // 16b. iacc.qq.com tunnelled 0x09 0x30 frame inside 0x13...0x03 envelope
  const head = Buffer.alloc(68);
  head[0] = 19;
  head[8] = 0x01; head[9] = 0x62; head[10] = 0x6c;
  head.writeUInt32BE(preloadFrame.length, 64);
  const iaccTunnel = concat(head, zlib.gzipSync(preloadFrame), Buffer.from([3]));
  iaccTunnel.writeUInt32BE(iaccTunnel.length, 1);
  const iaccRes = run("https://iacc.qq.com/", iaccTunnel, true);
  const iaccOut = Buffer.from(iaccRes.body);
  assert.equal(iaccOut.readUInt32BE(1), iaccOut.length);
  const iaccInner = zlib.gunzipSync(iaccOut.subarray(68, -1));
  assert.equal(iaccOut.readUInt32BE(64), iaccInner.length);
  assert.ok(iaccInner.includes(Buffer.from("2026-12-20")));
  assert.ok(!iaccInner.includes(Buffer.from("order_slot_payload_drop")));

  // 16c. pbaccess raw PB (shelled with f=2 and bare L2)
  const pbUrl = "https://pbaccess.video.qq.com/trpc.business_splash.ad_ssp_splash.splashService/GetSplashPreload";
  const shelledOut = Buffer.from(run(pbUrl, field(2, preloadL2), true).body);
  assert.ok(shelledOut.includes(Buffer.from("trace_keep")));
  assert.ok(!shelledOut.includes(Buffer.from("cached_order_id_drop")));
  const bareOut = Buffer.from(run(pbUrl, preloadL2, true).body);
  assert.ok(bareOut.includes(Buffer.from("trace_keep")));
  assert.ok(!bareOut.includes(Buffer.from("order_slot_payload_drop")));
}

// 17. GetSplashRealtimePoll response rewriting: strip f=5/6/7, keep f=1/2/4, idempotent when clean.
{
  const rtFunc = "/trpc.business_splash.ad_ssp_splash.splashService/GetSplashRealtimePoll";
  const rtL2 = concat(
    field(1, Buffer.from("rt_trace")),
    field(4, Buffer.from("rt_cookie")),
    field(5, Buffer.from("primary_order_drop")),
    field(6, Buffer.from("backup_order_drop")),
    field(7, Buffer.from("extra_order_drop"))
  );
  const rtFrame = frame(field(7, Buffer.from(rtFunc)), field(2, rtL2));
  const rtOut = Buffer.from(run(url, rtFrame, true).body);
  assert.equal(rtOut.readUInt32BE(4), rtOut.length);
  assert.ok(rtOut.includes(Buffer.from("rt_trace")));
  assert.ok(rtOut.includes(Buffer.from("rt_cookie")));
  assert.ok(!rtOut.includes(Buffer.from("primary_order_drop")));
  assert.ok(!rtOut.includes(Buffer.from("backup_order_drop")));
  assert.ok(!rtOut.includes(Buffer.from("extra_order_drop")));

  const rtClean = frame(field(7, Buffer.from(rtFunc)), field(2, concat(field(1, Buffer.from("rt_trace")), field(4, Buffer.from("rt_cookie")))));
  assert.equal(Object.keys(run(url, rtClean, true)).length, 0);

  const pbRtUrl = "https://pbaccess.video.qq.com/trpc.business_splash.ad_ssp_splash.splashService/GetSplashRealtimePoll";
  const pbRtOut = Buffer.from(run(pbRtUrl, rtL2, true).body);
  assert.ok(pbRtOut.includes(Buffer.from("rt_trace")));
  assert.ok(!pbRtOut.includes(Buffer.from("primary_order_drop")));
}

// 18. Follow-heart reward pendant clearing (kind=3) on both i.video tRPC and pbaccess.
{
  const pendantBody = field(2, field(1, Buffer.from("https://v.qq.com/follow-heart/center.html?foo=1")));
  const pendantFrame = frame(field(7, Buffer.from("/service/Pendant")), pendantBody);
  const pOut = Buffer.from(run(url, pendantFrame, true).body);
  assert.equal(pOut.readUInt32BE(4), pOut.length);
  assert.ok(!pOut.includes(Buffer.from("follow-heart/center.html")));
}

// 19. pbaccess blocked path returns empty body; raw PB feed ad cleaning; adBlock f=3 & mod_ad detection.
{
  const blockedPb = "https://pbaccess.video.qq.com/trpc.promotion.adapter.adapter/GetFloatActivity";
  assert.equal(Buffer.from(run(blockedPb, Buffer.from("some_payload_bytes"), true).body).length, 0);
  assert.equal(Buffer.from(run("https://pbaccess.video.qq.com/trpc.test/Feed", feedBody("waterfall_feeds_module_mergeid"), true).body).length, 0);

  const f3AdBlock = field(1, concat(field(1, Buffer.from("inner")), field(3, field(1, Buffer.from("type.googleapis.com/test.AdResponseInfo")))));
  const f3Out = Buffer.from(run(url, frame(empty, f3AdBlock), true).body);
  assert.equal(f3Out.length, 16, "f=3 AdResponseInfo block must be dropped");

  const modAd = field(1, concat(field(1, Buffer.from("ad_block_1")), field(2, Buffer.from("mod_adfeed"))));
  const modAdOut = Buffer.from(run(url, frame(empty, modAd), true).body);
  assert.equal(modAdOut.length, 16, "mod_adfeed module must be dropped");
}

// 20. GetTabRemoteConfig literal overrides, idempotency & UA guard.
{
  const abExt = concat(
    ev(8),
    ev(100),
    abEntry("iqad_splash_enable_mosaic_engine", "1"),
    abEntry("iqad_splash_quic_default_ip", "113.108.28.233"),
    abEntry("iqad_splash_cold_launch_total_timeout_interval_ms", "3000")
  );
  const abUrl = "https://config.ab.qq.com/tab/GetTabRemoteConfig";
  const txUa = { "User-Agent": "live4iphoneRel/9.05.06" };
  const wxUa = { "User-Agent": "MicroMessenger/8.0" };
  assert.equal(Object.keys(run(abUrl, abExt, true, "drop_more=true", wxUa)).length, 0, "non-txvideo UA must pass through");
  const abOut = Buffer.from(run(abUrl, abExt, true, "drop_more=true", txUa).body);
  assert.ok(!abOut.includes(Buffer.from("113.108.28.233")));
  assert.ok(!abOut.includes(Buffer.from("3000")));
  assert.equal(Object.keys(run(abUrl, abOut, true, "drop_more=true", txUa)).length, 0, "GetTabRemoteConfig must be idempotent");
}

// 21. GetTabToggle boolean enum overrides, auto-append iqad_splash_forbid_splash, idempotency & guards.
{
  const toggleEntry = (key, val, extra = empty) =>
    field(3, concat(field(1, Buffer.from(key)), field(2, concat(field(1, Buffer.from(key)), ev(16), ev(val), ev(32), ev(48), extra))));
  const tgBody = concat(
    ev(8),
    ev(100),
    toggleEntry("iqad_splash_pb_request_force_quic", 2),
    toggleEntry("iqad_common_enable_clean_ad_cache", 1)
  );
  const tgUrl = "https://config.ab.qq.com/tab/GetTabToggle";
  const txUa = { "User-Agent": "qqlive4iphone/9.05.06" };
  const wxUa = { "User-Agent": "MicroMessenger/8.0" };

  assert.equal(Object.keys(run(tgUrl, tgBody, true, "", wxUa)).length, 0, "non-txvideo UA must pass through");
  assert.equal(Object.keys(run(tgUrl, concat(ev(8), ev(100), toggleEntry("other_flag", 1)), true, "", txUa)).length, 0, "non-iqad toggle response must pass through");

  const tgOut = Buffer.from(run(tgUrl, tgBody, true, "", txUa).body);
  assert.ok(tgOut.includes(Buffer.from("iqad_splash_forbid_splash")), "must append iqad_splash_forbid_splash");
  assert.ok(tgOut.includes(Buffer.concat([Buffer.from("iqad_splash_pb_request_force_quic"), ev(16), ev(1)])), "force_quic must be set to 1");
  assert.ok(tgOut.includes(Buffer.concat([Buffer.from("iqad_common_enable_clean_ad_cache"), ev(16), ev(2)])), "clean_ad_cache must be set to 2");
  assert.ok(tgOut.includes(Buffer.concat([Buffer.from("iqad_splash_forbid_splash"), ev(16), ev(2)])), "forbid_splash must be set to 2");
  assert.equal(Object.keys(run(tgUrl, tgOut, true, "", txUa)).length, 0, "GetTabToggle must be idempotent");
}

// 22. Invalid bodies pass through.
for (const host of ["i.video.qq.com", "iacc.qq.com", "pbaccess.video.qq.com"]) {
  assert.equal(Object.keys(run("https://" + host + "/", Buffer.from([0, 1, 2, 255]), true)).length, 0);
}

console.log("Tencent Video Stash 脚本回归测试通过：" + tests + " 项。");
