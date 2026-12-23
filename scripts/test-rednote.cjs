'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const scriptPath = path.resolve(__dirname, '../Script/xiaohongshu-raw.js');
const scriptSource = fs.readFileSync(scriptPath, 'utf8');

function runScript(url, bodyObj, headers = { 'Content-Type': 'application/json', 'Content-Length': '999', 'Content-Encoding': 'gzip' }) {
  const store = new Map();
  let doneValue;
  let doneCalls = 0;

  const sandbox = {
    $request: { url },
    $response: {
      body: typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj),
      headers: { ...headers },
    },
    $persistentStore: {
      read: (k) => (store.has(k) ? store.get(k) : null),
      write: (v, k) => {
        store.set(k, String(v));
        return true;
      },
    },
    $environment: { 'stash-version': '5.2.0' },
    $httpClient: { get: () => {}, post: () => {} },
    $notification: { post: () => {} },
    $done: (val) => {
      doneCalls += 1;
      doneValue = val;
    },
    console: { log: () => {}, error: () => {} },
    JSON,
    Object,
    Array,
    Set,
    Map,
    RegExp,
    String,
    Number,
    Boolean,
    Date,
    Math,
  };

  vm.runInNewContext(scriptSource, sandbox, { filename: scriptPath });
  assert.strictEqual(doneCalls, 1, `$done should be called exactly once for ${url}`);
  return {
    raw: doneValue,
    body: doneValue && doneValue.body ? JSON.parse(doneValue.body) : null,
    headers: doneValue && doneValue.headers ? doneValue.headers : null,
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('splash_config clears ads_groups/bidding_ads/splash_groups and zeros per_day_max_show', () => {
  const res = runScript('https://edith.xiaohongshu.com/api/sns/v2/system_service/splash_config', {
    code: 0,
    success: true,
    data: {
      per_day_max_show: 12,
      bidding_ads: [{ id: 'b1', start_time: '1798041600000', end_time: '1798128000000' }],
      splash_groups: [{ id: 's1' }],
      ads_groups: [
        {
          start_time: '1798041600000',
          end_time: '1798128000000',
          ads: [{ id: 'a1', start_time: '1798041600000', end_time: '1798128000000' }],
        },
      ],
      layout: { skip_button: {} },
    },
  });
  assert.deepStrictEqual(res.body.data.ads_groups, []);
  assert.deepStrictEqual(res.body.data.bidding_ads, []);
  assert.deepStrictEqual(res.body.data.splash_groups, []);
  assert.strictEqual(res.body.data.per_day_max_show, 0);
  assert.ok(res.body.data.layout, 'keep layout');
  assert.strictEqual(res.headers['Content-Length'], undefined);
  assert.strictEqual(res.headers['Content-Encoding'], undefined);
});

test('homefeed filters ads, questionnaire_survey, live_v2, goods and nested note_card.ads_info', () => {
  const res = runScript('https://rec.xiaohongshu.com/api/sns/v6/homefeed?oid=1', {
    code: 0,
    data: [
      { id: 'normal', model_type: 'note', is_ads: false, ads_info: null, related_ques: { q: 1 } },
      { id: 'flag', model_type: 'note', is_ads: true },
      { id: 'isAd', model_type: 'note', is_ad: true },
      { id: 'adsInfo', model_type: 'note', ads_info: { bid_type: 3 } },
      { id: 'adInfo', model_type: 'note', ad_info: { x: 1 } },
      { id: 'survey', model_type: 'questionnaire_survey' },
      { id: 'live', model_type: 'live_v2' },
      { id: 'goods', model_type: 'note', note_attributes: ['goods'] },
      { id: 'cooperate', model_type: 'note', note_attributes: ['pgy'] },
      { id: 'cardIcon', model_type: 'note', card_icon: 'icon' },
      { id: 'nested', model_type: 'note', note_card: { ads_info: { id: 1 } } },
    ],
  });
  assert.deepStrictEqual(res.body.data.map((i) => i.id), ['normal']);
  assert.strictEqual(res.body.data[0].related_ques, undefined);
});

test('homefeed supports data.items container', () => {
  const res = runScript('https://edith.xiaohongshu.com/api/sns/v6/homefeed?refresh=1', {
    code: 0,
    data: {
      cursor: 'c1',
      items: [
        { id: 'keep', model_type: 'note', is_ads: false },
        { id: 'drop', model_type: 'note', is_ads: true },
      ],
    },
  });
  assert.deepStrictEqual(res.body.data.items.map((i) => i.id), ['keep']);
  assert.strictEqual(res.body.data.cursor, 'c1');
});

test('localfeed filters ads while /localfeed/header stays untouched', () => {
  const feedRes = runScript('https://rec.xiaohongshu.com/api/sns/v1/localfeed?oid=1', {
    code: 0,
    data: [
      { id: 'localNormal', model_type: 'note', is_ads: false },
      { id: 'localAd', model_type: 'note', is_ads: true },
    ],
  });
  assert.deepStrictEqual(feedRes.body.data.map((i) => i.id), ['localNormal']);

  const headerRes = runScript('https://rec.xiaohongshu.com/api/sns/v1/localfeed/header', {
    code: 0,
    data: [{ id: 'tab1', model_type: 'ads' }],
  });
  assert.deepStrictEqual(Object.keys(headerRes.raw), []);
});

test('user/followings/dualfeed keeps friend notes and drops recommend_user and ads', () => {
  const res = runScript('https://rec.xiaohongshu.com/api/sns/v2/user/followings/dualfeed?oid=1', {
    code: 0,
    data: {
      note_infos: [
        { id: 'friend', recommend_reason: 'friend_post', is_ads: false },
        { id: 'rec', recommend_reason: 'recommend_user', is_ads: false },
        { id: 'ad', recommend_reason: 'friend_post', is_ads: true },
      ],
    },
  });
  assert.deepStrictEqual(res.body.data.note_infos.map((i) => i.id), ['friend']);
});

test('search/notes keeps organic notes and drops promoted notes', () => {
  const res = runScript('https://so.xiaohongshu.com/api/sns/v10/search/notes?keyword=test', {
    code: 0,
    data: {
      items: [
        { id: 'n1', model_type: 'note', is_ads: false },
        { id: 'n2', model_type: 'note', is_ads: true },
        { id: 'n3', model_type: 'ads' },
      ],
    },
  });
  assert.deepStrictEqual(res.body.data.items.map((i) => i.id), ['n1']);
});

test('note/widgets removes extended commercial widget fields', () => {
  const res = runScript('https://edith.xiaohongshu.com/api/sns/v2/note/widgets?note_id=1', {
    code: 0,
    data: {
      keep: true,
      cooperate_binds: {},
      generic: {},
      note_next_step: {},
      widget_list: [],
      goods_card: {},
      goods_card_v2: {},
      cooperate_comment_component: {},
      widget_summary: {},
      widgets_nbb: {},
      widgets_ncb: {},
      goods_card_comment_guide: {},
      goods_comment_section_card: {},
    },
  });
  assert.deepStrictEqual(res.body.data, { keep: true });
});

test('note/imagefeed keeps watermark removal and download unlock intact', () => {
  const res = runScript('https://edith.xiaohongshu.com/api/sns/v1/note/imagefeed?note_id=1', {
    code: 0,
    data: [
      {
        note_list: [
          {
            media_save_config: { disable_save: true, disable_watermark: false, disable_weibo_cover: false },
            function_switch: [{ type: 'image_download', enable: false, reason: 'author_disable' }],
            note_text_press_options: [],
            images_list: [{ url: 'https://sns-na-i6.xhscdn.com/a?imageView2/2/w/1080/format/webp' }],
          },
        ],
      },
    ],
  });
  const note = res.body.data[0].note_list[0];
  assert.deepStrictEqual(note.media_save_config, {
    disable_save: false,
    disable_watermark: true,
    disable_weibo_cover: true,
  });
  assert.strictEqual(note.function_switch[0].enable, true);
  assert.strictEqual(note.function_switch[0].reason, undefined);
  assert.ok(note.note_text_press_options.some((o) => o.key === 'copy'));
  assert.ok(note.images_list[0].url.includes('imageView2/2/w/2160/format/webp'));
  assert.strictEqual(res.headers['Content-Length'], undefined);
  assert.strictEqual(res.headers['Content-Encoding'], undefined);
});

console.log(`All ${passed} RedNote tests passed.`);
