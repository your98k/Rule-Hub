#!/usr/bin/env node
/**
 * test-stash-engine.cjs - Stash 在线配置工坊核心引擎单元测试
 * 用法：node scripts/test-stash-engine.cjs [--dump-dir <temp_dir>]
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Engine = require('./stash-engine.js');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(__dirname, 'builder-data');
const presets = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'presets.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'rule-catalog.json'), 'utf8'));
const icons = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'group-icons.json'), 'utf8'));

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    console.error(`  FAIL: ${name}\n   -> ${err.stack || err.message}`);
    process.exitCode = 1;
  }
}

test('1. 多协议 URI、Base64 与 YAML 节点解析与地区识别', () => {
  const ssCred = Engine.encodeBase64Utf8('aes-256-gcm:myPass123');
  const vmessObj = {
    v: '2', ps: '新加坡 SG 01', add: 'sg.example.com', port: 443,
    id: '22222222-2222-2222-2222-222222222222', aid: 0, net: 'ws', path: '/ws', tls: 'tls', sni: 'sg.example.com'
  };
  const uris = [
    `ss://${ssCred}@hk1.example.com:8388#${encodeURIComponent('香港 HK 节点')}`,
    `vmess://${Engine.encodeBase64Utf8(JSON.stringify(vmessObj))}`,
    'vless://33333333-3333-3333-3333-333333333333@jp.example.com:443?security=reality&sni=apple.com&pbk=pubKey&sid=ab12&fp=chrome&flow=xtls-rprx-vision#%E6%97%A5%E6%9C%AC%20JP',
    'trojan://pw@us.example.com:443?sni=us.example.com#%E7%BE%8E%E5%9B%BD%20US',
    'hysteria2://hy2pw@tw.example.com:443?sni=tw.example.com&obfs=salamander&obfs-password=op#%E5%8F%B0%E6%B9%BE%20TW',
    'tuic://44444444-4444-4444-4444-444444444444:tpw@kr.example.com:443?sni=kr.example.com#%E9%9F%A9%E5%9B%BD%20KR',
    'socks5://user:pass@127.0.0.1:1080#LocalSocks',
    'trojan://pw@us2.example.com:443?sni=us2.example.com#%E7%BE%8E%E5%9B%BD%20US',
  ];

  const r1 = Engine.parseProxyInput(uris.join('\n'));
  assert.strictEqual(r1.nodes.length, 8);
  assert.strictEqual(r1.nodes[0].flag, '🇭🇰');
  assert.strictEqual(r1.nodes[1].type, 'vmess');
  assert.strictEqual(r1.nodes[1].flag, '🇸🇬');
  assert.strictEqual(r1.nodes[2].raw['reality-opts']['public-key'], 'pubKey');
  assert.strictEqual(r1.nodes[4].type, 'hysteria2');
  assert.strictEqual(r1.nodes[5].type, 'tuic');
  assert.strictEqual(r1.nodes[7].name, '美国 US 2');

  // Base64 批量订阅解析
  const b64 = Engine.encodeBase64Utf8(uris.slice(0, 3).join('\n'));
  const r2 = Engine.parseProxyInput(b64);
  assert.strictEqual(r2.nodes.length, 3);

  // Clash YAML proxies 解析
  const r3 = Engine.parseProxyInput(`proxies:\n  - name: '德国法兰克福'\n    type: ss\n    server: de.example.com\n    port: 443\n    cipher: aes-128-gcm\n    password: 'p'`);
  assert.strictEqual(r3.nodes.length, 1);
  assert.strictEqual(r3.nodes[0].flag, '🇩🇪');
});

test('2. YAML 解析器支持锚点、别名、合并键与特殊字符还原', () => {
  const sample = `
base: &base_opts
  type: http
  interval: 86400
rule-providers:
  OpenAI:
    <<: *base_opts
    behavior: classical
    url: 'https://example.com/openai.yaml#v1'
proxy-groups:
  - name: "🇭🇰 Hong Kong"
    type: url-test
    filter: "(?i)港|HK|Hong Kong"
    use: [sub1]
rules:
  - RULE-SET,OpenAI,🇭🇰 Hong Kong
  - MATCH,DIRECT
`;
  const doc = Engine.parseYAML(sample);
  assert.strictEqual(doc['rule-providers'].OpenAI.interval, 86400);
  assert.strictEqual(doc['rule-providers'].OpenAI.url, 'https://example.com/openai.yaml#v1');
  assert.strictEqual(doc['proxy-groups'][0].filter, '(?i)港|HK|Hong Kong');
});

test('3. (?i) Go 正则安全转换不崩溃且匹配准确', () => {
  assert.strictEqual(Engine.matchNodeByPatterns('香港 HK 01', '(?i)港|HK|Hong Kong', ''), true);
  assert.strictEqual(Engine.matchNodeByPatterns('香港 官网到期', '(?i)港|HK', '官网|到期'), false);
  // 非法正则降级也不抛异常
  assert.doesNotThrow(() => Engine.matchNodeByPatterns('Japan 01', '([broken', ''));
});

test('4. 三套内置 ACL4SSR 方案与 871 项在线规则库完整加载', () => {
  assert.strictEqual(presets.schemes.length, 3);
  assert.strictEqual(catalog.entries.length, 871);
  const full = presets.schemes.find((s) => s.id === 'acl4ssr-full');
  assert.strictEqual(full.groups.length, 29);
  const openaiEntry = catalog.entries.find((e) => e.id === 'acl4ssr-openai');
  assert.ok(openaiEntry);
  const flow = Engine.createCatalogFlowForScheme(openaiEntry, full.groups);
  assert.strictEqual(flow.policyName, '🤖 OpenAI');
  assert.ok(flow.generatedGroup);
});

test('5. 定制层合并、级联改名、补充规则排序与分流探测', () => {
  const full = presets.schemes.find((s) => s.id === 'acl4ssr-full');
  const openaiEntry = catalog.entries.find((e) => e.id === 'acl4ssr-openai');
  const flow = Engine.createCatalogFlowForScheme(openaiEntry, full.groups);

  const s1 = Engine.parseSupplementRule('https://api.claude.ai/v1/chat', 'domainSuffix');
  const s2 = Engine.parseSupplementRule('exact.claude.ai', 'domain');
  const s3 = Engine.parseSupplementRule('198.51.100.0/24', 'ipRange');
  const sorted = Engine.sortSupplementRules([s1, s3, s2]);
  assert.strictEqual(sorted[0].type, 'DOMAIN');
  assert.strictEqual(sorted[1].type, 'DOMAIN-SUFFIX');
  assert.strictEqual(sorted[2].type, 'IP-CIDR');

  const customization = {
    deletedGroups: [],
    addedGroups: [{ name: '🧠 智能分组', kind: 'smart', members: [{ type: 'pattern', value: '.*' }], policyPriority: 'HK:0.8' }],
    renames: { '📲 电报消息': '✈️ Telegram' },
    patches: {},
    catalogFlows: [flow],
    enabledLocalIds: ['local_1'],
    supplements: { '🤖 OpenAI': sorted },
  };
  const localSets = [
    { id: 'local_1', name: '公司内网', policyName: '🎯 全球直连', rulesText: 'DOMAIN-SUFFIX,corp.internal\nDOMAIN-KEYWORD,intranet\nIP-CIDR,10.0.0.0/8', remoteUrl: '' }
  ];
  const eff = Engine.buildEffectiveScheme(full, customization, localSets);
  assert.ok(eff.groups.some((g) => g.name === '✈️ Telegram'));
  assert.ok(eff.groups.some((g) => g.name === '🧠 智能分组' && g.kind === 'smart'));

  const probe1 = Engine.probeHost('https://api.claude.ai', eff, presets.rulesetMeta);
  assert.strictEqual(probe1.hit.groupName, '🤖 OpenAI');

  const probe2 = Engine.probeHost('10.0.0.55', eff, presets.rulesetMeta);
  assert.strictEqual(probe2.hit.groupName, '🎯 全球直连');
});

test('6. Stash 完整配置 (.yaml) 与分流覆写 (.stoverride) 生成与静态校验', () => {
  const full = presets.schemes.find((s) => s.id === 'acl4ssr-full');
  const openaiEntry = catalog.entries.find((e) => e.id === 'acl4ssr-openai');
  const flow = Engine.createCatalogFlowForScheme(openaiEntry, full.groups);
  const s1 = Engine.parseSupplementRule('*.anthropic.com', 'domainSuffix');
  const cust = {
    deletedGroups: [],
    addedGroups: [{ name: '✨ 智能优选', kind: 'smart', members: [{ type: 'pattern', value: '.*' }], policyPriority: 'Premium:0.7;HK:0.8' }],
    renames: {},
    patches: {},
    catalogFlows: [flow],
    enabledLocalIds: ['local_1'],
    supplements: { '🤖 OpenAI': [s1] },
  };
  const localSets = [
    { id: 'local_1', name: '内网测试', policyName: '🎯 全球直连', rulesText: 'DOMAIN-SUFFIX,corp.local\nIP-CIDR,10.0.0.0/8', remoteUrl: '' }
  ];
  const eff = Engine.buildEffectiveScheme(full, cust, localSets);
  const subs = [{ name: '主力机场', url: 'https://sub.example.com/clash.yaml', userAgent: 'Stash', interval: 86400, enabled: true }];
  const nodes = Engine.parseProxyInput('trojan://pw@hk.example.com:443?sni=hk.example.com#%E9%A6%99%E6%B8%AF%2001').nodes;

  const cfgOut = Engine.generateStashOutput({
    effectiveScheme: eff,
    subscriptions: subs,
    localNodes: nodes,
    rulesetMeta: presets.rulesetMeta,
    iconsData: icons,
    outputMode: 'config',
    preferMrs: true,
    useGroupIcons: true,
    hideEmojiWhenIcon: true,
    useInlineProviders: true,
    enforceNoResolve: true,
    includeDns: true,
  });
  assert.strictEqual(cfgOut.validation.ok, true, cfgOut.validation.errors.join('; '));
  assert.ok(cfgOut.yamlText.includes('headers:\n      User-Agent: Stash'), 'Stash proxy-providers 应使用 headers 而不是 mihomo header');
  assert.ok(cfgOut.yamlText.includes('format: mrs'), '应输出 MRS 规则集');
  assert.ok(cfgOut.yamlText.includes('DOMAIN-KEYWORD,youtube'), '应保留残余 DOMAIN-KEYWORD 规则实现无损');
  assert.ok(cfgOut.yamlText.includes('type: inline'), '应生成 inline 自建规则集');
  assert.ok(!cfgOut.yamlText.includes('PROCESS-NAME'), '不应输出 iOS 不支持的 PROCESS-NAME');
  assert.ok(!cfgOut.yamlText.includes('URL-REGEX,'), '不应输出真机 Stash 不兼容的 URL-REGEX');
  assert.ok(cfgOut.yamlText.includes('icon: https://'), '策略组应写入 Stash icon URL');
  assert.ok(cfgOut.yamlText.includes('🇭🇰 香港节点'), '地区组名应保留国旗 Emoji');
  assert.ok(cfgOut.yamlText.includes('name: 节点选择'), '非地区组开启图标隐藏 Emoji 后应去掉前置 Emoji');
  assert.ok(cfgOut.yamlText.includes('MATCH,漏网之鱼'), '兜底规则必须写为 Stash MATCH');
  assert.ok(!cfgOut.yamlText.includes('FINAL,'), '不应残留 Surge FINAL 语法');

  const ovOut = Engine.generateStashOutput({
    effectiveScheme: eff,
    subscriptions: [],
    localNodes: [],
    rulesetMeta: presets.rulesetMeta,
    iconsData: icons,
    outputMode: 'override',
    preferMrs: true,
    useGroupIcons: true,
    hideEmojiWhenIcon: true,
    useInlineProviders: true,
    enforceNoResolve: true,
    includeDns: true,
  });
  assert.strictEqual(ovOut.validation.ok, true, ovOut.validation.errors.join('; '));
  assert.ok(ovOut.yamlText.includes("author: 'your98k'"));
  assert.ok(ovOut.yamlText.includes('icon: '));
  assert.ok(ovOut.yamlText.includes('proxy-groups: #!replace'));
  assert.ok(ovOut.yamlText.includes('rules: #!replace'));
  assert.ok(ovOut.yamlText.includes('include-all: true'));
  assert.ok(!ovOut.yamlText.includes('URL-REGEX,'), '覆写不应输出真机 Stash 不兼容的 URL-REGEX');

  // 如传了 --dump-dir，则落盘供 PyYAML 与 check-overrides.py 跨语言验证
  const dumpIdx = process.argv.indexOf('--dump-dir');
  if (dumpIdx !== -1 && process.argv[dumpIdx + 1]) {
    const outDir = process.argv[dumpIdx + 1];
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'stash-config.yaml'), cfgOut.yamlText, 'utf8');
    fs.writeFileSync(path.join(outDir, 'stash-rules.stoverride'), ovOut.yamlText, 'utf8');
  }
});

test('7. Stash 校验器拦截错误样本（缺 no-resolve / 未定义目标 / 自环 / 不支持类型）', () => {
  const bad = `
proxy-groups:
  - name: SelfLoop
    type: select
    proxies:
      - SelfLoop
rules:
  - IP-CIDR,1.2.3.4/32,DIRECT
  - DOMAIN,example.com,MissingGroup
  - URL-REGEX,(Subject|HELO),DIRECT
`;
  const v = Engine.validateStashYaml(bad, { outputMode: 'config' });
  assert.strictEqual(v.ok, false);
  assert.ok(v.errors.some((e) => e.includes('自环') || e.includes('引用自身')));
  assert.ok(v.errors.some((e) => e.includes('no-resolve')));
  assert.ok(v.errors.some((e) => e.includes('MissingGroup')));
  assert.ok(v.errors.some((e) => e.includes('URL-REGEX')));
});

console.log(`\n共通过 ${passed} 项 Stash 配置工坊引擎测试`);
