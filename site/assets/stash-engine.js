(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StashEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BUILTIN_POLICIES = new Set([
    'DIRECT', 'REJECT', 'REJECT-DROP', 'REJECT-TINYGIF', 'PASS', 'COMPATIBLE'
  ]);

  const UNSUPPORTED_IOS_RULE_TYPES = new Set([
    'PROCESS-NAME', 'PROCESS-PATH', 'PROCESS-PATH-REGEX', 'URL-REGEX'
  ]);

  const IP_RULE_TYPES = new Set([
    'IP-CIDR', 'IP-CIDR6', 'IP6-CIDR', 'GEOIP', 'IP-ASN'
  ]);

  const REGION_RULES = [
    { code: 'HK', flag: '🇭🇰', name: '香港', regex: /香港|港|hk|hong\s*kong|hongkong|hkg/i },
    { code: 'TW', flag: '🇹🇼', name: '台湾', regex: /台湾|台灣|台|tw|taiwan|taipei|新北|彰化|hinet/i },
    { code: 'JP', flag: '🇯🇵', name: '日本', regex: /日本|日|东京|東京|大阪|埼玉|沪日|深日|川日|泉日|jp|japan|tokyo|osaka/i },
    { code: 'SG', flag: '🇸🇬', name: '新加坡', regex: /新加坡|狮城|獅城|坡|sg|singapore/i },
    { code: 'US', flag: '🇺🇸', name: '美国', regex: /美国|美國|美|洛杉矶|圣何塞|硅谷|西雅图|芝加哥|纽约|达拉斯|凤凰城|波特兰|俄勒冈|费利蒙|拉斯维加斯|圣克拉拉|us|usa|united\s*states|america/i },
    { code: 'KR', flag: '🇰🇷', name: '韩国', regex: /韩国|韓國|韩|韓|首尔|kr|korea|kor|seoul/i },
    { code: 'GB', flag: '🇬🇧', name: '英国', regex: /英国|英國|英|伦敦|倫敦|uk|gb|united\s*kingdom|britain|london/i },
    { code: 'DE', flag: '🇩🇪', name: '德国', regex: /德国|德國|德|法兰克福|法蘭克福|de|germany|frankfurt/i },
    { code: 'FR', flag: '🇫🇷', name: '法国', regex: /法国|法國|法|巴黎|fr|france|paris/i },
    { code: 'NL', flag: '🇳🇱', name: '荷兰', regex: /荷兰|荷蘭|阿姆斯特丹|nl|netherlands|amsterdam/i },
    { code: 'AU', flag: '🇦🇺', name: '澳大利亚', regex: /澳大利亚|澳洲|澳|悉尼|墨尔本|au|australia|sydney/i },
    { code: 'CA', flag: '🇨🇦', name: '加拿大', regex: /加拿大|多伦多|温哥华|ca|canada|toronto|vancouver/i },
    { code: 'RU', flag: '🇷🇺', name: '俄罗斯', regex: /俄罗斯|俄羅斯|俄|莫斯科|ru|russia|moscow/i },
    { code: 'IN', flag: '🇮🇳', name: '印度', regex: /印度|孟买|新德里|in|india|mumbai/i },
    { code: 'TR', flag: '🇹🇷', name: '土耳其', regex: /土耳其|伊斯坦布尔|tr|turkey|türkiye|istanbul/i },
    { code: 'AR', flag: '🇦🇷', name: '阿根廷', regex: /阿根廷|ar|argentina/i },
    { code: 'MY', flag: '🇲🇾', name: '马来西亚', regex: /马来西亚|馬來西亞|马来|吉隆坡|my|malaysia/i },
    { code: 'TH', flag: '🇹🇭', name: '泰国', regex: /泰国|泰國|曼谷|th|thailand|bangkok/i },
    { code: 'VN', flag: '🇻🇳', name: '越南', regex: /越南|河内|胡志明|vn|vietnam/i },
    { code: 'PH', flag: '🇵🇭', name: '菲律宾', regex: /菲律宾|菲律賓|马尼拉|ph|philippines/i },
    { code: 'ID', flag: '🇮🇩', name: '印尼', regex: /印尼|印度尼西亚|雅加达|id|indonesia/i },
    { code: 'BR', flag: '🇧🇷', name: '巴西', regex: /巴西|圣保罗|br|brazil/i },
    { code: 'CH', flag: '🇨🇭', name: '瑞士', regex: /瑞士|苏黎世|ch|switzerland/i },
    { code: 'SE', flag: '🇸🇪', name: '瑞典', regex: /瑞典|斯德哥尔摩|se|sweden/i },
    { code: 'IT', flag: '🇮🇹', name: '意大利', regex: /意大利|米兰|罗马|it|italy/i },
    { code: 'IE', flag: '🇮🇪', name: '爱尔兰', regex: /爱尔兰|都柏林|ie|ireland/i },
    { code: 'PL', flag: '🇵🇱', name: '波兰', regex: /波兰|华沙|pl|poland/i },
    { code: 'AE', flag: '🇦🇪', name: '阿联酋', regex: /阿联酋|迪拜|ae|uae|dubai/i },
  ];

  // -------------------------------------------------------------------------
  // Base64 与 UTF-8 工具（浏览器 / Node 通用）
  // -------------------------------------------------------------------------

  function decodeBase64Utf8(str) {
    if (!str) return '';
    let cleaned = String(str).trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (cleaned.length % 4 !== 0) cleaned += '=';
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(cleaned, 'base64').toString('utf8');
    }
    const bin = atob(cleaned);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }

  function encodeBase64Utf8(str) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(String(str), 'utf8').toString('base64');
    }
    const bytes = new TextEncoder().encode(String(str));
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function safeDecodeURIComponent(s) {
    try {
      return decodeURIComponent(String(s).replace(/\+/g, '%20'));
    } catch (_) {
      return String(s);
    }
  }

  // -------------------------------------------------------------------------
  // 轻量 YAML 解析器（支持 anchors/aliases/merge << / flow / block scalars）
  // -------------------------------------------------------------------------

  function stripYamlComment(line) {
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === "'" && !inDouble) {
        if (inSingle && line[i + 1] === "'") {
          i++;
          continue;
        }
        inSingle = !inSingle;
      } else if (ch === '"' && !inSingle) {
        if (inDouble && line[i - 1] === '\\') continue;
        inDouble = !inDouble;
      } else if (ch === '#' && !inSingle && !inDouble) {
        if (i === 0 || /\s/.test(line[i - 1])) {
          return line.slice(0, i);
        }
      }
    }
    return line;
  }

  function splitFlowTopLevel(inner, sep) {
    const out = [];
    let cur = '';
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (ch === "'" && !inDouble) {
        if (inSingle && inner[i + 1] === "'") {
          cur += "''";
          i++;
          continue;
        }
        inSingle = !inSingle;
        cur += ch;
      } else if (ch === '"' && !inSingle) {
        if (inDouble && inner[i - 1] === '\\') {
          cur += ch;
          continue;
        }
        inDouble = !inDouble;
        cur += ch;
      } else if (!inSingle && !inDouble) {
        if (ch === '[' || ch === '{') depth++;
        else if (ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
        if (ch === sep && depth === 0) {
          out.push(cur);
          cur = '';
          continue;
        }
        cur += ch;
      } else {
        cur += ch;
      }
    }
    if (cur.trim() !== '') out.push(cur);
    return out;
  }

  function parseYamlScalar(raw, anchors) {
    let s = String(raw || '').trim();
    if (!s) return null;

    // 剥离行首锚点 &anchor
    let anchorName = null;
    if (s.startsWith('&')) {
      const sp = s.match(/^&([A-Za-z0-9_-]+)(?:\s+(.*))?$/);
      if (sp) {
        anchorName = sp[1];
        s = (sp[2] || '').trim();
        if (!s) return { __anchorOnly: anchorName };
      }
    }

    // 别名 *alias
    if (s.startsWith('*') && !s.includes(' ')) {
      const refName = s.slice(1).trim();
      const target = anchors && anchors[refName];
      const val = target !== undefined ? deepClone(target) : s;
      if (anchorName && anchors) anchors[anchorName] = val;
      return val;
    }

    let val;
    if ((s.startsWith("'") && s.endsWith("'") && s.length >= 2)) {
      val = s.slice(1, -1).replace(/''/g, "'");
    } else if ((s.startsWith('"') && s.endsWith('"') && s.length >= 2)) {
      val = s.slice(1, -1)
        .replace(/\\"/g, '"')
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t')
        .replace(/\\\\/g, '\\');
    } else if (s.startsWith('[') && s.endsWith(']')) {
      const inner = s.slice(1, -1).trim();
      val = inner ? splitFlowTopLevel(inner, ',').map((x) => parseYamlScalar(x, anchors)) : [];
    } else if (s.startsWith('{') && s.endsWith('}')) {
      const inner = s.slice(1, -1).trim();
      const obj = {};
      if (inner) {
        for (const item of splitFlowTopLevel(inner, ',')) {
          const kv = splitKeyValue(item);
          if (kv) {
            const k = stripYamlQuotes(kv.key);
            if (k === '<<') {
              const merged = parseYamlScalar(kv.value, anchors);
              mergeYamlObject(obj, merged);
            } else {
              obj[k] = parseYamlScalar(kv.value, anchors);
            }
          }
        }
      }
      val = obj;
    } else if (s === 'true' || s === 'True' || s === 'TRUE') {
      val = true;
    } else if (s === 'false' || s === 'False' || s === 'FALSE') {
      val = false;
    } else if (s === 'null' || s === 'Null' || s === 'NULL' || s === '~') {
      val = null;
    } else if (/^-?(?:0|[1-9][0-9]*)$/.test(s)) {
      const n = Number(s);
      val = Number.isSafeInteger(n) ? n : s;
    } else if (/^-?(?:0|[1-9][0-9]*)\.[0-9]+$/.test(s)) {
      val = Number(s);
    } else {
      val = s;
    }

    if (anchorName && anchors) anchors[anchorName] = deepClone(val);
    return val;
  }

  function stripYamlQuotes(s) {
    const t = String(s || '').trim();
    if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) {
      return parseYamlScalar(t, null);
    }
    return t;
  }

  function splitKeyValue(text) {
    let inSingle = false;
    let inDouble = false;
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === "'" && !inDouble) {
        if (inSingle && text[i + 1] === "'") { i++; continue; }
        inSingle = !inSingle;
      } else if (ch === '"' && !inSingle) {
        if (inDouble && text[i - 1] === '\\') continue;
        inDouble = !inDouble;
      } else if (!inSingle && !inDouble) {
        if (ch === '[' || ch === '{') depth++;
        else if (ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
        else if (ch === ':' && depth === 0 && (i === text.length - 1 || /\s/.test(text[i + 1]))) {
          return {
            key: text.slice(0, i).trim(),
            value: text.slice(i + 1).trim(),
          };
        }
      }
    }
    return null;
  }

  function mergeYamlObject(target, src) {
    if (!src) return;
    if (Array.isArray(src)) {
      for (const item of src) mergeYamlObject(target, item);
      return;
    }
    if (typeof src === 'object') {
      for (const [k, v] of Object.entries(src)) {
        if (!(k in target)) target[k] = deepClone(v);
      }
    }
  }

  function deepClone(v) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(deepClone);
    const out = {};
    for (const [k, val] of Object.entries(v)) out[k] = deepClone(val);
    return out;
  }

  function parseYAML(text) {
    const rawLines = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const tokens = [];
    for (let i = 0; i < rawLines.length; i++) {
      const cleaned = stripYamlComment(rawLines[i]);
      if (!cleaned.trim() || cleaned.trim() === '---' || cleaned.trim() === '...') continue;
      const indent = cleaned.match(/^ */)[0].length;
      tokens.push({ indent, text: cleaned.slice(indent), raw: rawLines[i] });
    }

    const anchors = {};
    let pos = 0;

    function parseBlockScalar(baseIndent, indicator) {
      const isFold = indicator.startsWith('>');
      const chomp = indicator.includes('-') ? 'strip' : indicator.includes('+') ? 'keep' : 'clip';
      const lines = [];
      let blockIndent = null;
      // 回溯原始行无法直接对应 tokens，这里仅处理简化块标量：从当前 token 起按缩进收集
      while (pos < tokens.length && tokens[pos].indent > baseIndent) {
        if (blockIndent === null) blockIndent = tokens[pos].indent;
        const pad = ' '.repeat(Math.max(0, tokens[pos].indent - blockIndent));
        lines.push(pad + tokens[pos].text);
        pos++;
      }
      let out = isFold ? lines.join(' ') : lines.join('\n');
      if (chomp === 'clip' && out) out += '\n';
      return out;
    }

    function parseNode(minIndent) {
      if (pos >= tokens.length || tokens[pos].indent < minIndent) return null;
      const first = tokens[pos];
      if (first.text === '-' || first.text.startsWith('- ')) {
        return parseSeq(first.indent);
      }
      if (splitKeyValue(first.text)) {
        return parseMap(first.indent);
      }
      pos++;
      return parseYamlScalar(first.text, anchors);
    }

    function parseSeq(seqIndent) {
      const arr = [];
      while (pos < tokens.length) {
        const tok = tokens[pos];
        if (tok.indent < seqIndent) break;
        if (tok.indent > seqIndent) break;
        if (!(tok.text === '-' || tok.text.startsWith('- '))) break;

        let rest = tok.text === '-' ? '' : tok.text.slice(2).trim();
        let itemAnchor = null;
        if (rest.startsWith('&')) {
          const am = rest.match(/^&([A-Za-z0-9_-]+)(?:\s+(.*))?$/);
          if (am) {
            itemAnchor = am[1];
            rest = (am[2] || '').trim();
          }
        }
        pos++;

        let itemVal;
        if (!rest) {
          if (pos < tokens.length && tokens[pos].indent > seqIndent) {
            itemVal = parseNode(tokens[pos].indent);
          } else {
            itemVal = null;
          }
        } else {
          const kv = splitKeyValue(rest);
          if (kv) {
            // `- key: val` 构成映射对象，后续同级缩进键归属该对象
            const obj = {};
            const key = stripYamlQuotes(kv.key);
            const firstValRaw = kv.value;
            const childMinIndent = seqIndent + 2;
            let firstVal;
            if (!firstValRaw) {
              if (pos < tokens.length && tokens[pos].indent > seqIndent + 1) {
                firstVal = parseNode(tokens[pos].indent);
              } else {
                firstVal = null;
              }
            } else if (/^[|>][+-]?$/.test(firstValRaw)) {
              firstVal = parseBlockScalar(seqIndent + 1, firstValRaw);
            } else {
              const sc = parseYamlScalar(firstValRaw, anchors);
              if (sc && sc.__anchorOnly) {
                firstVal = pos < tokens.length && tokens[pos].indent > seqIndent + 1 ? parseNode(tokens[pos].indent) : null;
                anchors[sc.__anchorOnly] = deepClone(firstVal);
              } else {
                firstVal = sc;
              }
            }
            if (key === '<<') mergeYamlObject(obj, firstVal);
            else obj[key] = firstVal;

            // 继续读取该序列项内的后续键值对（缩进需大于 seqIndent 且不以 `- ` 开头）
            if (pos < tokens.length && tokens[pos].indent > seqIndent && !(tokens[pos].text === '-' || tokens[pos].text.startsWith('- '))) {
              const extraMap = parseMap(tokens[pos].indent);
              if (extraMap && typeof extraMap === 'object' && !Array.isArray(extraMap)) {
                for (const [ek, ev] of Object.entries(extraMap)) {
                  if (!(ek in obj)) obj[ek] = ev;
                }
              }
            }
            itemVal = obj;
          } else if (/^[|>][+-]?$/.test(rest)) {
            itemVal = parseBlockScalar(seqIndent, rest);
          } else {
            itemVal = parseYamlScalar(rest, anchors);
          }
        }
        if (itemAnchor) anchors[itemAnchor] = deepClone(itemVal);
        arr.push(itemVal);
      }
      return arr;
    }

    function parseMap(mapIndent) {
      const obj = {};
      while (pos < tokens.length) {
        const tok = tokens[pos];
        if (tok.indent < mapIndent) break;
        if (tok.indent > mapIndent) {
          pos++;
          continue;
        }
        if (tok.text === '-' || tok.text.startsWith('- ')) break;
        const kv = splitKeyValue(tok.text);
        if (!kv) {
          pos++;
          continue;
        }
        const key = stripYamlQuotes(kv.key);
        const rawVal = kv.value;
        pos++;

        let val;
        if (!rawVal) {
          if (pos < tokens.length && (tokens[pos].indent > mapIndent || (tokens[pos].indent === mapIndent && (tokens[pos].text === '-' || tokens[pos].text.startsWith('- '))))) {
            val = parseNode(tokens[pos].indent);
          } else {
            val = null;
          }
        } else if (/^[|>][+-]?$/.test(rawVal)) {
          val = parseBlockScalar(mapIndent, rawVal);
        } else {
          const parsed = parseYamlScalar(rawVal, anchors);
          if (parsed && parsed.__anchorOnly) {
            if (pos < tokens.length && (tokens[pos].indent > mapIndent || (tokens[pos].indent === mapIndent && (tokens[pos].text === '-' || tokens[pos].text.startsWith('- '))))) {
              val = parseNode(tokens[pos].indent);
            } else {
              val = null;
            }
            anchors[parsed.__anchorOnly] = deepClone(val);
          } else {
            val = parsed;
          }
        }

        if (key === '<<') {
          mergeYamlObject(obj, val);
        } else {
          obj[key] = val;
        }
      }
      return obj;
    }

    const result = parseNode(0);
    return result && typeof result === 'object' ? result : {};
  }

  // -------------------------------------------------------------------------
  // 安全 YAML 输出序列化
  // -------------------------------------------------------------------------

  function yamlQuote(str) {
    const s = String(str);
    if (/[\x00-\x1f\x7f]/.test(s)) {
      return JSON.stringify(s);
    }
    return "'" + s.replace(/'/g, "''") + "'";
  }

  function yamlScalar(val) {
    if (val === null || val === undefined) return 'null';
    if (typeof val === 'boolean') return val ? 'true' : 'false';
    if (typeof val === 'number') return Number.isFinite(val) ? String(val) : yamlQuote(String(val));
    const s = String(val);
    if (s === '') return "''";
    if (/^(true|false|yes|no|on|off|null|~)$/i.test(s)) return yamlQuote(s);
    if (/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(s)) return yamlQuote(s);
    if (/^\s|\s$/.test(s)) return yamlQuote(s);
    if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(s)) return yamlQuote(s);
    if (/[:]{1}(?:\s|$)|(?:\s|^)#|[`[\]{}]/.test(s)) return yamlQuote(s);
    if (/[\x00-\x1f\x7f]/.test(s)) return JSON.stringify(s);
    return s;
  }

  function yamlKey(k) {
    const s = String(k);
    if (/^[A-Za-z0-9_-]+$/.test(s)) return s;
    return yamlQuote(s);
  }

  function formatInlineYamlObject(obj, indent) {
    const pad = ' '.repeat(indent);
    const lines = [];
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) {
        lines.push(`${pad}${yamlKey(k)}:`);
        for (const item of v) {
          lines.push(`${pad}  - ${yamlScalar(item)}`);
        }
      } else if (v && typeof v === 'object') {
        const subKeys = Object.keys(v);
        if (subKeys.length === 0) {
          lines.push(`${pad}${yamlKey(k)}: {}`);
        } else {
          lines.push(`${pad}${yamlKey(k)}:`);
          lines.push(formatInlineYamlObject(v, indent + 2));
        }
      } else {
        lines.push(`${pad}${yamlKey(k)}: ${yamlScalar(v)}`);
      }
    }
    return lines.join('\n');
  }

  // -------------------------------------------------------------------------
  // 节点地区识别 & 多协议 URI / Base64 / YAML 解析
  // -------------------------------------------------------------------------

  function detectRegion(name) {
    const raw = String(name || '');
    for (const rule of REGION_RULES) {
      if (rule.regex.test(raw)) {
        return { code: rule.code, flag: rule.flag, name: rule.name };
      }
    }
    return { code: '', flag: '🌐', name: '其他' };
  }

  function parseQueryParams(queryStr) {
    const params = {};
    if (!queryStr) return params;
    for (const pair of queryStr.replace(/^\?/, '').split('&')) {
      if (!pair) continue;
      const idx = pair.indexOf('=');
      if (idx === -1) {
        params[safeDecodeURIComponent(pair)] = '';
      } else {
        const k = safeDecodeURIComponent(pair.slice(0, idx));
        const v = safeDecodeURIComponent(pair.slice(idx + 1));
        params[k] = v;
      }
    }
    return params;
  }

  function splitHostPort(hostPort) {
    const s = String(hostPort || '').trim();
    if (s.startsWith('[')) {
      const end = s.indexOf(']');
      if (end !== -1) {
        const host = s.slice(1, end);
        const portPart = s.slice(end + 1).replace(/^:/, '');
        return { host, port: Number(portPart) || 0 };
      }
    }
    const lastColon = s.lastIndexOf(':');
    if (lastColon === -1) return { host: s, port: 0 };
    return { host: s.slice(0, lastColon), port: Number(s.slice(lastColon + 1)) || 0 };
  }

  function parseSSUri(uri) {
    const withoutScheme = uri.slice(5);
    const hashIdx = withoutScheme.indexOf('#');
    const frag = hashIdx !== -1 ? safeDecodeURIComponent(withoutScheme.slice(hashIdx + 1)) : '';
    const beforeHash = hashIdx !== -1 ? withoutScheme.slice(0, hashIdx) : withoutScheme;
    const qIdx = beforeHash.indexOf('?');
    const queryStr = qIdx !== -1 ? beforeHash.slice(qIdx + 1) : '';
    const main = qIdx !== -1 ? beforeHash.slice(0, qIdx) : beforeHash;
    const params = parseQueryParams(queryStr);

    let cipher, password, server, port;
    const atIdx = main.lastIndexOf('@');
    if (atIdx !== -1) {
      const userPart = main.slice(0, atIdx);
      const hp = splitHostPort(main.slice(atIdx + 1));
      server = hp.host;
      port = hp.port;
      const decodedUser = userPart.includes(':') ? safeDecodeURIComponent(userPart) : decodeBase64Utf8(userPart);
      const col = decodedUser.indexOf(':');
      if (col === -1) return null;
      cipher = decodedUser.slice(0, col);
      password = decodedUser.slice(col + 1);
    } else {
      const decoded = decodeBase64Utf8(main);
      const at2 = decoded.lastIndexOf('@');
      if (at2 === -1) return null;
      const cred = decoded.slice(0, at2);
      const hp = splitHostPort(decoded.slice(at2 + 1));
      server = hp.host;
      port = hp.port;
      const col = cred.indexOf(':');
      if (col === -1) return null;
      cipher = cred.slice(0, col);
      password = cred.slice(col + 1);
    }
    if (!server || !port) return null;
    const node = {
      name: frag.trim() || `SS ${server}:${port}`,
      type: 'ss',
      server,
      port,
      cipher,
      password,
      udp: true,
    };
    if (params.plugin) {
      const segs = params.plugin.split(';');
      const pname = segs[0].trim();
      const opts = {};
      for (const seg of segs.slice(1)) {
        const eq = seg.indexOf('=');
        if (eq !== -1) opts[seg.slice(0, eq).trim()] = seg.slice(eq + 1).trim();
        else if (seg.trim()) opts[seg.trim()] = true;
      }
      if (pname.includes('obfs')) {
        node.plugin = 'obfs';
        node['plugin-opts'] = {
          mode: opts.obfs || 'http',
          host: opts['obfs-host'] || '',
        };
      } else if (pname.includes('v2ray-plugin')) {
        node.plugin = 'v2ray-plugin';
        node['plugin-opts'] = {
          mode: opts.mode || 'websocket',
          tls: Boolean(opts.tls),
          host: opts.host || '',
          path: opts.path || '/',
        };
      }
    }
    return node;
  }

  function parseVMessUri(uri) {
    const raw = uri.slice(8).trim();
    let cfg;
    try {
      cfg = JSON.parse(decodeBase64Utf8(raw));
    } catch (_) {
      return null;
    }
    if (!cfg || !cfg.add || !cfg.port || !cfg.id) return null;
    const node = {
      name: String(cfg.ps || `VMess ${cfg.add}:${cfg.port}`).trim(),
      type: 'vmess',
      server: String(cfg.add).trim(),
      port: Number(cfg.port),
      uuid: String(cfg.id).trim(),
      alterId: Number(cfg.aid || 0),
      cipher: String(cfg.scy || 'auto'),
      udp: true,
    };
    if (cfg.tls === 'tls' || cfg.tls === true) {
      node.tls = true;
      if (cfg.sni || cfg.host) node.servername = String(cfg.sni || cfg.host);
      if (cfg.fp) node['client-fingerprint'] = String(cfg.fp);
    }
    if (cfg.net && cfg.net !== 'tcp') {
      node.network = String(cfg.net);
      if (cfg.net === 'ws') {
        node['ws-opts'] = {
          path: String(cfg.path || '/'),
          ...(cfg.host ? { headers: { Host: String(cfg.host) } } : {}),
        };
      } else if (cfg.net === 'grpc') {
        node['grpc-opts'] = { 'grpc-service-name': String(cfg.path || '') };
      } else if (cfg.net === 'h2') {
        node['h2-opts'] = {
          path: String(cfg.path || '/'),
          ...(cfg.host ? { host: String(cfg.host).split(',').map((s) => s.trim()).filter(Boolean) } : {}),
        };
      }
    }
    return node;
  }

  function parseVLessUri(uri) {
    const body = uri.slice(8);
    const hashIdx = body.indexOf('#');
    const frag = hashIdx !== -1 ? safeDecodeURIComponent(body.slice(hashIdx + 1)) : '';
    const beforeHash = hashIdx !== -1 ? body.slice(0, hashIdx) : body;
    const qIdx = beforeHash.indexOf('?');
    const params = parseQueryParams(qIdx !== -1 ? beforeHash.slice(qIdx + 1) : '');
    const main = qIdx !== -1 ? beforeHash.slice(0, qIdx) : beforeHash;
    const atIdx = main.indexOf('@');
    if (atIdx === -1) return null;
    const uuid = safeDecodeURIComponent(main.slice(0, atIdx));
    const { host, port } = splitHostPort(main.slice(atIdx + 1));
    if (!uuid || !host || !port) return null;

    const node = {
      name: frag.trim() || `VLESS ${host}:${port}`,
      type: 'vless',
      server: host,
      port,
      uuid,
      udp: true,
    };
    if (params.flow) node.flow = params.flow;
    const sec = (params.security || '').toLowerCase();
    if (sec === 'tls' || sec === 'reality') {
      node.tls = true;
      if (params.sni) node.servername = params.sni;
      if (params.fp) node['client-fingerprint'] = params.fp;
      if (params.allowInsecure === '1' || params.allowInsecure === 'true') node['skip-cert-verify'] = true;
      if (params.alpn) node.alpn = params.alpn.split(',').map((s) => s.trim()).filter(Boolean);
      if (sec === 'reality' && params.pbk) {
        node['reality-opts'] = {
          'public-key': params.pbk,
          ...(params.sid ? { 'short-id': params.sid } : {}),
        };
      }
    }
    const net = (params.type || 'tcp').toLowerCase();
    if (net !== 'tcp') {
      node.network = net;
      if (net === 'ws') {
        node['ws-opts'] = {
          path: params.path || '/',
          ...(params.host ? { headers: { Host: params.host } } : {}),
        };
      } else if (net === 'grpc') {
        node['grpc-opts'] = { 'grpc-service-name': params.serviceName || '' };
      }
    }
    return node;
  }

  function parseTrojanUri(uri) {
    const body = uri.slice(9);
    const hashIdx = body.indexOf('#');
    const frag = hashIdx !== -1 ? safeDecodeURIComponent(body.slice(hashIdx + 1)) : '';
    const beforeHash = hashIdx !== -1 ? body.slice(0, hashIdx) : body;
    const qIdx = beforeHash.indexOf('?');
    const params = parseQueryParams(qIdx !== -1 ? beforeHash.slice(qIdx + 1) : '');
    const main = qIdx !== -1 ? beforeHash.slice(0, qIdx) : beforeHash;
    const atIdx = main.indexOf('@');
    if (atIdx === -1) return null;
    const password = safeDecodeURIComponent(main.slice(0, atIdx));
    const { host, port } = splitHostPort(main.slice(atIdx + 1));
    if (!password || !host || !port) return null;

    const node = {
      name: frag.trim() || `Trojan ${host}:${port}`,
      type: 'trojan',
      server: host,
      port,
      password,
      udp: true,
    };
    if (params.sni) node.sni = params.sni;
    if (params.allowInsecure === '1' || params.allowInsecure === 'true') node['skip-cert-verify'] = true;
    if (params.alpn) node.alpn = params.alpn.split(',').map((s) => s.trim()).filter(Boolean);
    if (params.fp) node['client-fingerprint'] = params.fp;
    const net = (params.type || 'tcp').toLowerCase();
    if (net === 'ws') {
      node.network = 'ws';
      node['ws-opts'] = {
        path: params.path || '/',
        ...(params.host ? { headers: { Host: params.host } } : {}),
      };
    } else if (net === 'grpc') {
      node.network = 'grpc';
      node['grpc-opts'] = { 'grpc-service-name': params.serviceName || '' };
    }
    return node;
  }

  function parseHysteria2Uri(uri) {
    const body = uri.replace(/^(?:hysteria2|hy2):\/\//i, '');
    const hashIdx = body.indexOf('#');
    const frag = hashIdx !== -1 ? safeDecodeURIComponent(body.slice(hashIdx + 1)) : '';
    const beforeHash = hashIdx !== -1 ? body.slice(0, hashIdx) : body;
    const qIdx = beforeHash.indexOf('?');
    const params = parseQueryParams(qIdx !== -1 ? beforeHash.slice(qIdx + 1) : '');
    const main = qIdx !== -1 ? beforeHash.slice(0, qIdx) : beforeHash;
    const atIdx = main.lastIndexOf('@');
    if (atIdx === -1) return null;
    const password = safeDecodeURIComponent(main.slice(0, atIdx));
    const { host, port } = splitHostPort(main.slice(atIdx + 1));
    if (!host || !port) return null;

    const node = {
      name: frag.trim() || `Hysteria2 ${host}:${port}`,
      type: 'hysteria2',
      server: host,
      port,
      password,
    };
    if (params.sni) node.sni = params.sni;
    if (params.insecure === '1' || params.insecure === 'true' || params.allowInsecure === '1') {
      node['skip-cert-verify'] = true;
    }
    if (params.obfs) node.obfs = params.obfs;
    if (params['obfs-password']) node['obfs-password'] = params['obfs-password'];
    if (params.mport) node.ports = params.mport;
    if (params.upmbps) node.up = Number(params.upmbps) || params.upmbps;
    if (params.downmbps) node.down = Number(params.downmbps) || params.downmbps;
    return node;
  }

  function parseTuicUri(uri) {
    const body = uri.slice(7);
    const hashIdx = body.indexOf('#');
    const frag = hashIdx !== -1 ? safeDecodeURIComponent(body.slice(hashIdx + 1)) : '';
    const beforeHash = hashIdx !== -1 ? body.slice(0, hashIdx) : body;
    const qIdx = beforeHash.indexOf('?');
    const params = parseQueryParams(qIdx !== -1 ? beforeHash.slice(qIdx + 1) : '');
    const main = qIdx !== -1 ? beforeHash.slice(0, qIdx) : beforeHash;
    const atIdx = main.lastIndexOf('@');
    if (atIdx === -1) return null;
    const cred = safeDecodeURIComponent(main.slice(0, atIdx));
    const col = cred.indexOf(':');
    if (col === -1) return null;
    const uuid = cred.slice(0, col);
    const password = cred.slice(col + 1);
    const { host, port } = splitHostPort(main.slice(atIdx + 1));
    if (!uuid || !host || !port) return null;

    const node = {
      name: frag.trim() || `TUIC ${host}:${port}`,
      type: 'tuic',
      server: host,
      port,
      uuid,
      password,
    };
    if (params.sni) node.sni = params.sni;
    if (params.congestion_control) node['congestion-controller'] = params.congestion_control;
    if (params.udp_relay_mode) node['udp-relay-mode'] = params.udp_relay_mode;
    if (params.alpn) node.alpn = params.alpn.split(',').map((s) => s.trim()).filter(Boolean);
    if (params.allow_insecure === '1' || params.insecure === '1') node['skip-cert-verify'] = true;
    return node;
  }

  function parseSocksOrHttpUri(uri) {
    const isHttps = /^https:\/\//i.test(uri);
    const isHttp = /^http:\/\//i.test(uri);
    const isSocks = /^socks5?:\/\//i.test(uri);
    const body = uri.replace(/^(?:socks5?|https?):\/\//i, '');
    const hashIdx = body.indexOf('#');
    const frag = hashIdx !== -1 ? safeDecodeURIComponent(body.slice(hashIdx + 1)) : '';
    const beforeHash = hashIdx !== -1 ? body.slice(0, hashIdx) : body;
    // 防止把纯订阅 URL 误判为 HTTP 节点
    if ((isHttp || isHttps) && !beforeHash.includes('@') && !hashIdx && /\/./.test(beforeHash)) {
      return null;
    }
    const cleanMain = beforeHash.split('/')[0];
    const atIdx = cleanMain.lastIndexOf('@');
    let username = '';
    let password = '';
    let hpStr = cleanMain;
    if (atIdx !== -1) {
      let cred = cleanMain.slice(0, atIdx);
      if (!cred.includes(':') && isSocks) {
        try { cred = decodeBase64Utf8(cred); } catch (_) {}
      }
      const col = cred.indexOf(':');
      if (col !== -1) {
        username = safeDecodeURIComponent(cred.slice(0, col));
        password = safeDecodeURIComponent(cred.slice(col + 1));
      } else {
        username = safeDecodeURIComponent(cred);
      }
      hpStr = cleanMain.slice(atIdx + 1);
    }
    const { host, port } = splitHostPort(hpStr);
    if (!host || !port) return null;
    const node = {
      name: frag.trim() || `${isSocks ? 'SOCKS5' : 'HTTP'} ${host}:${port}`,
      type: isSocks ? 'socks5' : 'http',
      server: host,
      port,
    };
    if (username) node.username = username;
    if (password) node.password = password;
    if (isHttps) node.tls = true;
    return node;
  }

  function parseSingleProxyUri(line) {
    const s = String(line || '').trim();
    if (!s) return null;
    if (/^ss:\/\//i.test(s)) return parseSSUri(s);
    if (/^vmess:\/\//i.test(s)) return parseVMessUri(s);
    if (/^vless:\/\//i.test(s)) return parseVLessUri(s);
    if (/^trojan:\/\//i.test(s)) return parseTrojanUri(s);
    if (/^(?:hysteria2|hy2):\/\//i.test(s)) return parseHysteria2Uri(s);
    if (/^tuic:\/\//i.test(s)) return parseTuicUri(s);
    if (/^socks5?:\/\//i.test(s) || /^https?:\/\//i.test(s)) return parseSocksOrHttpUri(s);
    return null;
  }

  function uniquedProxyName(rawName, used) {
    const base = String(rawName || 'Node').trim() || 'Node';
    if (!used.has(base)) {
      used.add(base);
      return base;
    }
    let n = 2;
    while (used.has(`${base} ${n}`)) n++;
    const finalName = `${base} ${n}`;
    used.add(finalName);
    return finalName;
  }

  function parseProxyInput(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return { nodes: [], skipped: [], warnings: [] };

    const rawNodes = [];
    const skipped = [];
    const warnings = [];

    // 1) Clash/Stash YAML proxies 段
    if (/^proxies\s*:/m.test(text) || (/^\s*-\s*name\s*:/m.test(text) && /^\s*type\s*:/m.test(text))) {
      const yamlInput = /^proxies\s*:/m.test(text) ? text : `proxies:\n${text}`;
      const doc = parseYAML(yamlInput);
      if (Array.isArray(doc.proxies)) {
        for (const p of doc.proxies) {
          if (p && typeof p === 'object' && p.name && p.type && p.server && p.port) {
            rawNodes.push(deepClone(p));
          } else if (p) {
            skipped.push({ raw: JSON.stringify(p).slice(0, 80), reason: '缺少必要字段(name/type/server/port)' });
          }
        }
      }
    } else {
      // 2) 多行 URI 或 Base64 订阅内容
      let content = text;
      if (!content.includes('://') && /^[A-Za-z0-9+/=_\-\r\n]+$/.test(content)) {
        try {
          const decoded = decodeBase64Utf8(content);
          if (decoded.includes('://')) content = decoded;
        } catch (_) {}
      }
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith(';')) continue;
        const parsed = parseSingleProxyUri(trimmed);
        if (parsed) {
          rawNodes.push(parsed);
        } else {
          if (/^https?:\/\//i.test(trimmed) && !trimmed.includes('@')) {
            warnings.push('检测到普通 HTTP(S) 链接，若为机场订阅请添加到「远程代理集」');
          }
          skipped.push({ raw: trimmed.slice(0, 80), reason: '不支持的协议或格式不完整' });
        }
      }
    }

    const usedNames = new Set();
    const nodes = rawNodes.map((n, idx) => {
      const uniq = uniquedProxyName(n.name, usedNames);
      const region = detectRegion(uniq);
      return {
        id: `node_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
        regionCode: region.code,
        flag: region.flag,
        regionName: region.name,
        raw: { ...n, name: uniq },
        name: uniq,
        type: String(n.type || '').toLowerCase(),
        server: String(n.server || ''),
        port: Number(n.port || 0),
      };
    });

    return { nodes, skipped, warnings };
  }

  // -------------------------------------------------------------------------
  // 安全正则编译（支持 Go/PCRE (?i) 前缀，导出 YAML 时保持原文）
  // -------------------------------------------------------------------------

  function compileFilterRegex(pattern) {
    let raw = String(pattern || '').trim();
    if (!raw) return null;
    let flags = '';
    if (raw.includes('(?i)')) {
      flags = 'i';
      raw = raw.replace(/\(\?i\)/g, '');
    }
    try {
      const re = new RegExp(raw, flags);
      return (text) => re.test(text);
    } catch (_) {
      const tokens = raw.split(/\|+/).map((t) => t.replace(/[()^$.*+?\\[\]{}]/g, '').trim().toLowerCase()).filter(Boolean);
      if (!tokens.length) return () => false;
      return (text) => {
        const low = String(text || '').toLowerCase();
        return tokens.some((tok) => low.includes(tok));
      };
    }
  }

  function joinStashFilterPatterns(patterns) {
    const clean = (patterns || []).map((p) => String(p || '').trim()).filter(Boolean);
    if (!clean.length) return '';
    return clean.join('`');
  }

  function matchNodeByPatterns(nodeName, filterStr, excludeFilterStr) {
    if (excludeFilterStr) {
      for (const pat of String(excludeFilterStr).split('`')) {
        const fn = compileFilterRegex(pat);
        if (fn && fn(nodeName)) return false;
      }
    }
    if (!filterStr) return true;
    for (const pat of String(filterStr).split('`')) {
      const fn = compileFilterRegex(pat);
      if (fn && fn(nodeName)) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // 策略组 Emoji 与图标解析（对齐 Tower PolicyGroupEmoji.swift）
  // -------------------------------------------------------------------------

  const GROUP_EMOJI_TABLE = [
    { emoji: '🍃', words: [], phrases: ['应用净化'] },
    { emoji: '🛑', words: ['reject', 'adblock', 'ad block', 'ads', 'advertising', 'advertisement', 'blocklist'], phrases: ['广告拦截', '全球拦截', '拦截', '广告', '去广告'], exact: ['block'] },
    { emoji: '🐟', words: ['final', 'match', 'fallback rule'], phrases: ['漏网之鱼', '兜底', '其他流量', '其它流量', '剩余流量'], exact: ['others'] },
    { emoji: '🛡️', words: ['privacy', 'tracking', 'tracker', 'antitracking'], phrases: ['隐私', '追踪', '跟踪', '泄漏', '泄露'] },
    { emoji: '🌏', words: ['china media', 'asia media'], phrases: ['国内媒体', '国内视频', '国内影视', '港台媒体', '日韩媒体', '港澳台媒体', '亚洲媒体'] },
    { emoji: '🌍', words: ['global media', 'streaming', 'foreign media', 'international media'], phrases: ['国外媒体', '国际媒体', '海外媒体', '流媒体'] },
    { emoji: '🏠', words: ['lan', 'local area network', 'private network', 'intranet'], phrases: ['局域网', '内网', '私有网络'] },
    { emoji: '🌐', words: ['dns', 'httpdns', 'doh'], phrases: ['域名解析'] },
    { emoji: '📶', words: ['speedtest', 'speed test', 'network test'], phrases: ['测速工具', '测速网站', '网络测试'] },
    { emoji: '🔀', words: ['non standard port'], phrases: ['非标端口', '非标准端口'] },
    { emoji: '📢', words: ['fcm', 'google fcm'], phrases: ['谷歌fcm', '谷歌 fcm', '谷歌推送'] },
    { emoji: '📹', words: ['youtube', 'youtube music'], phrases: ['油管'] },
    { emoji: '🎥', words: ['netflix'], phrases: ['奈飞', '网飞'] },
    { emoji: '🧸', words: ['disney', 'disney plus', 'disneyplus'], phrases: ['迪士尼'] },
    { emoji: '🎬', words: ['hbo', 'hbo max', 'prime video', 'amazon prime', 'hulu', 'apple tv', 'appletv', 'paramount', 'peacock'], phrases: ['亚马逊视频'], exact: ['max'] },
    { emoji: '🍿', words: ['emby', 'jellyfin', 'plex'], phrases: [] },
    { emoji: '⚽', words: ['dazn', 'espn'], phrases: [] },
    { emoji: '📺', words: ['bilibili', 'bahamut', 'abema', 'abematv', 'iqiyi', 'youku', 'tvb', 'anime', 'twitch', 'niconico', 'viu', 'mytvsuper'], phrases: ['哔哩', '巴哈姆特', '爱奇艺', '优酷', '动漫', '番剧', '动画', '直播'] },
    { emoji: '🎵', words: ['tiktok', 'douyin', 'bytedance'], phrases: ['抖音', '字节跳动', '抖快'] },
    { emoji: '🎧', words: ['spotify', 'apple music', 'deezer', 'tidal', 'soundcloud', 'qobuz'], phrases: [] },
    { emoji: '🎶', words: ['netease music', 'music', 'kkbox', 'joox'], phrases: ['网易音乐', '网易云音乐', '音乐'] },
    { emoji: '📲', words: ['telegram'], phrases: ['电报'] },
    { emoji: '🤖', words: ['ai', 'aigc', 'openai', 'chatgpt', 'claude', 'anthropic', 'copilot', 'perplexity', 'grok', 'deepseek', 'midjourney'], phrases: ['ai平台', 'ai 平台', 'ai服务', '人工智能'] },
    { emoji: '🔷', words: ['gemini', 'bard'], phrases: [] },
    { emoji: '🐦', words: ['twitter'], phrases: ['推特'], exact: ['x', 'twitter x'] },
    { emoji: '♾️', words: ['facebook', 'instagram', 'meta', 'whatsapp', 'threads'], phrases: ['脸书'] },
    { emoji: '📣', words: ['weibo'], phrases: ['微博'] },
    { emoji: '🎙️', words: ['discord'], phrases: [] },
    { emoji: '👽', words: ['reddit'], phrases: [] },
    { emoji: '📕', words: ['xiaohongshu', 'rednote'], phrases: ['小红书'] },
    { emoji: '💬', words: ['wechat', 'line', 'signal', 'kakaotalk', 'messenger', 'im'], phrases: ['微信', '即时通讯', '通讯', '聊天'] },
    { emoji: '🐙', words: ['github', 'gitlab'], phrases: [] },
    { emoji: '🐳', words: ['docker'], phrases: [] },
    { emoji: '📝', words: ['notion', 'evernote', 'obsidian'], phrases: [] },
    { emoji: '💳', words: ['paypal', 'stripe', 'visa', 'wise'], phrases: ['支付'] },
    { emoji: '🪙', words: ['binance', 'okx', 'crypto', 'coinbase', 'bybit'], phrases: ['加密货币', '货币', '币安'] },
    { emoji: '🛒', words: ['amazon', 'ebay', 'shopee', 'shopping', 'shop'], phrases: ['购物', '电商', '亚马逊', '淘宝', '京东', '阿里巴巴'] },
    { emoji: 'Ⓜ️', words: ['microsoft', 'bing', 'onedrive', 'office', 'outlook', 'office365', 'windows', 'teams'], phrases: ['微软'] },
    { emoji: '🍎', words: ['apple', 'icloud', 'app store', 'appstore', 'testflight', 'itunes'], phrases: ['苹果'] },
    { emoji: '🔍', words: ['google', 'gmail'], phrases: ['谷歌'] },
    { emoji: '☁️', words: ['cloudflare', 'aws', 'azure', 'google cloud', 'oracle cloud', 'pikpak', 'dropbox', 'mega'], phrases: ['网盘', '云盘'] },
    { emoji: '🎮', words: ['game', 'games', 'gaming', 'steam', 'epic', 'playstation', 'xbox', 'nintendo', 'blizzard', 'videogame'], phrases: ['游戏'] },
    { emoji: '🎯', words: ['direct', 'global direct', 'domestic'], phrases: ['全球直连', '直连', '直接连接', '国内', '大陆'], exact: ['mainland'] },
  ];

  const GROUP_ROLE_TABLE = [
    { emoji: '🔁', words: ['fallback', 'failover', 'backup'], phrases: ['故障转移', '故障切换', '故转', '备用', '容灾'] },
    { emoji: '⚖️', words: ['load balance', 'loadbalance', 'balance', 'round robin'], phrases: ['负载均衡', '均衡', '轮询'] },
    { emoji: '♻️', words: ['auto', 'auto select', 'url test', 'automatic', 'best', 'lowest latency'], phrases: ['自动', '优选', '延迟最低', '最低延迟', '低延迟'] },
    { emoji: '📶', words: [], phrases: ['测速'] },
    { emoji: '🎛️', words: ['manual', 'manual select', 'manual switch'], phrases: ['手动', '手选', '自选', '策略选择', '选择地区'], exact: ['select', 'selector'] },
    { emoji: '🌍', words: ['foreign', 'overseas', 'international', 'outside'], phrases: ['国外', '国际', '海外', '境外'] },
    { emoji: '🗺️', words: ['other', 'others', 'other regions'], phrases: ['其他', '其它'] },
    { emoji: '🚀', words: ['proxy', 'proxy select', 'node select', 'node selection', 'nodes', 'node', 'default'], phrases: ['节点选择', '代理', '节点', '加速', '默认'] },
    { emoji: '🌐', words: ['global'], phrases: ['全球'] },
  ];

  function tokenizeName(name) {
    const words = [];
    let cur = '';
    const chars = Array.from(String(name || ''));
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (/^[A-Za-z0-9]$/.test(ch)) {
        if (cur) {
          const prev = cur[cur.length - 1];
          const nxt = chars[i + 1] || '';
          const lowerToUpper = /[a-z]/.test(prev) && /[A-Z]/.test(ch);
          const acronymEnd = /[A-Z]/.test(prev) && /[A-Z]/.test(ch) && /[a-z]/.test(nxt);
          const letterToDigit = /[A-Za-z]/.test(prev) && /[0-9]/.test(ch);
          if (lowerToUpper || acronymEnd || letterToDigit) {
            words.push(cur.toLowerCase());
            cur = '';
          }
        }
        cur += ch;
      } else {
        if (cur) { words.push(cur.toLowerCase()); cur = ''; }
      }
    }
    if (cur) words.push(cur.toLowerCase());
    return words;
  }

  function matchEmojiEntry(entry, words, lowered) {
    if (entry.phrases && entry.phrases.some((p) => lowered.includes(p))) return true;
    if (entry.exact && entry.exact.includes(words.join(' '))) return true;
    const spellings = new Set(words);
    for (const len of [2, 3]) {
      if (words.length >= len) {
        for (let i = 0; i <= words.length - len; i++) {
          spellings.add(words.slice(i, i + len).join(''));
        }
      }
    }
    return entry.words.some((kw) => {
      const parts = kw.split(' ');
      if (spellings.has(parts.join(''))) return true;
      if (parts.length > 1 && parts.length <= words.length) {
        for (let i = 0; i <= words.length - parts.length; i++) {
          let ok = true;
          for (let j = 0; j < parts.length; j++) {
            if (words[i + j] !== parts[j]) { ok = false; break; }
          }
          if (ok) return true;
        }
      }
      return false;
    });
  }

  function leadingEmoji(name) {
    const trimmed = String(name || '').trim();
    if (!trimmed) return null;
    const segs = Array.from(trimmed);
    const first = segs[0];
    if (!first || /^[\x00-\x7F]$/.test(first)) return null;
    // 检测国旗两字符对（regional indicator symbols U+1F1E6..U+1F1FF）
    const cp0 = first.codePointAt(0);
    if (cp0 >= 0x1F1E6 && cp0 <= 0x1F1FF && segs[1]) {
      const cp1 = segs[1].codePointAt(0);
      if (cp1 >= 0x1F1E6 && cp1 <= 0x1F1FF) return first + segs[1];
    }
    // 处理 Emoji + Variation Selector (FE0F)
    if (/\p{Extended_Pictographic}|\p{Emoji_Presentation}/u.test(first)) {
      let out = first;
      if (segs[1] && (segs[1] === '\uFE0F' || segs[1] === '\u200D')) {
        out += segs[1];
        if (segs[1] === '\u200D' && segs[2]) out += segs[2];
      }
      return out;
    }
    return null;
  }

  function stripLeadingEmoji(name) {
    const trimmed = String(name || '').trim();
    const lead = leadingEmoji(trimmed);
    if (!lead) return trimmed;
    return trimmed.slice(lead.length).replace(/^[\uFE0F\uFE0E\s]+/, '').trim();
  }

  function countryCodeOfFlag(emoji) {
    if (!emoji) return null;
    const cps = Array.from(emoji).map((c) => c.codePointAt(0)).filter((c) => c !== 0xFE0F && c !== 0xFE0E);
    if (cps.length === 2 && cps.every((c) => c >= 0x1F1E6 && c <= 0x1F1FF)) {
      return String.fromCharCode(cps[0] - 0x1F1E6 + 65, cps[1] - 0x1F1E6 + 65);
    }
    return null;
  }

  function kindFallbackEmoji(kind) {
    switch (kind) {
      case 'url-test': return '⚡️';
      case 'fallback': return '🔁';
      case 'load-balance': return '⚖️';
      case 'smart': return '✨';
      default: return '🌐';
    }
  }

  function resolveGroupEmoji(group) {
    const lead = leadingEmoji(group.name);
    if (lead) return lead;
    const words = tokenizeName(group.name);
    const lowered = String(group.name || '').toLowerCase();
    for (const entry of GROUP_EMOJI_TABLE) {
      if (matchEmojiEntry(entry, words, lowered)) return entry.emoji;
    }
    const region = detectRegion(group.name);
    if (region.code) return region.flag;
    for (const entry of GROUP_ROLE_TABLE) {
      if (matchEmojiEntry(entry, words, lowered)) return entry.emoji;
    }
    return kindFallbackEmoji(group.kind);
  }

  function resolveGroupIconUrl(emoji, iconsData) {
    if (!iconsData) return '';
    let code = countryCodeOfFlag(emoji);
    if (code) {
      if (iconsData.flagAliases && iconsData.flagAliases[code]) code = iconsData.flagAliases[code];
      if (iconsData.flagBase && Array.isArray(iconsData.flagCodes) && iconsData.flagCodes.includes(code)) {
        return `${iconsData.flagBase}${code.toLowerCase()}.png`;
      }
      return '';
    }
    const key = String(emoji || '').replace(/\uFE0F|\uFE0E/g, '');
    const rel = iconsData.emojiPaths && iconsData.emojiPaths[key];
    if (rel && iconsData.fluentBase) {
      return `${iconsData.fluentBase}${rel}`;
    }
    return '';
  }

  // -------------------------------------------------------------------------
  // 方案解析器（ACL4SSR INI + Clash/Stash YAML）
  // -------------------------------------------------------------------------

  function parseIniScheme(rawText, options) {
    const opts = options || {};
    const groups = [];
    const rulesets = [];
    for (const rawLine of String(rawText || '').replace(/\r\n?/g, '\n').split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';') || line.startsWith('#') || line.startsWith('[')) continue;
      if (line.startsWith('ruleset=')) {
        const rest = line.slice('ruleset='.length);
        const comma = rest.indexOf(',');
        if (comma === -1) continue;
        const groupName = rest.slice(0, comma).trim();
        const target = rest.slice(comma + 1).trim();
        if (target.startsWith('[]')) {
          rulesets.push({ groupName, kind: 'inline', rule: target.slice(2).trim() });
        } else {
          rulesets.push({ groupName, kind: 'remote', url: target });
        }
      } else if (line.startsWith('custom_proxy_group=')) {
        const fields = line.slice('custom_proxy_group='.length).split('`');
        if (fields.length < 3) continue;
        const name = fields[0].trim();
        const kind = fields[1].trim();
        let memberFields = fields.slice(2);
        let testUrl = 'http://www.gstatic.com/generate_204';
        let interval = 300;
        let tolerance = 50;
        if (kind !== 'select') {
          const urlIdx = memberFields.findIndex((v) => /^https?:\/\//i.test(v.trim()));
          if (urlIdx !== -1) {
            testUrl = memberFields[urlIdx].trim();
            const tail = memberFields[urlIdx + 1] ? memberFields[urlIdx + 1].trim() : '';
            const nums = tail.split(',').map((s) => s.trim());
            if (/^\d+$/.test(nums[0] || '')) interval = Number(nums[0]);
            if (/^\d+$/.test(nums[2] || '')) tolerance = Number(nums[2]);
            memberFields = memberFields.slice(0, urlIdx);
          }
        }
        const members = [];
        for (const mf of memberFields) {
          const t = mf.trim();
          if (!t) continue;
          if (t.startsWith('[]')) members.push({ type: 'ref', value: t.slice(2).trim() });
          else members.push({ type: 'pattern', value: t });
        }
        groups.push({ name, kind, members, testUrl, interval, tolerance });
      }
    }
    return {
      id: opts.id || `imported_${Date.now().toString(36)}`,
      name: opts.name || '导入的 INI 规则方案',
      summary: opts.summary || '从 ACL4SSR INI 格式导入',
      sourceUrl: opts.sourceUrl || '',
      isBundled: Boolean(opts.isBundled),
      groups,
      rulesets,
    };
  }

  function parseClashYamlScheme(rawText, options) {
    const opts = options || {};
    const doc = parseYAML(rawText);
    const providers = (doc['rule-providers'] && typeof doc['rule-providers'] === 'object') ? doc['rule-providers'] : {};
    const rawGroups = Array.isArray(doc['proxy-groups']) ? doc['proxy-groups'] : [];
    const rawRules = Array.isArray(doc.rules) ? doc.rules : [];

    const groups = rawGroups.filter((g) => g && g.name).map((g) => {
      const kind = String(g.type || 'select').toLowerCase();
      const members = [];
      if (Array.isArray(g.proxies)) {
        for (const p of g.proxies) {
          if (p) members.push({ type: 'ref', value: String(p).trim() });
        }
      }
      if (g.filter) {
        for (const pat of String(g.filter).split('`')) {
          const p = pat.trim();
          if (p) members.push({ type: 'pattern', value: p });
        }
      } else if ((Array.isArray(g.use) && g.use.length > 0) || g['include-all'] || g['include-all-providers']) {
        if (!members.some((m) => m.type === 'pattern')) {
          members.push({ type: 'pattern', value: '.*' });
        }
      }
      return {
        name: String(g.name).trim(),
        kind: ['select', 'url-test', 'fallback', 'load-balance', 'smart'].includes(kind) ? kind : 'select',
        members,
        excludeFilter: g['exclude-filter'] ? String(g['exclude-filter']) : '',
        testUrl: g.url ? String(g.url) : 'http://www.gstatic.com/generate_204',
        interval: Number(g.interval) || 300,
        tolerance: Number(g.tolerance) || 50,
        strategy: g.strategy ? String(g.strategy) : 'consistent-hashing',
        policyPriority: g['policy-priority'] ? String(g['policy-priority']) : '',
        iconUrl: g.icon ? String(g.icon) : '',
      };
    });

    const rulesets = [];
    for (const r of rawRules) {
      const line = String(r || '').trim();
      if (!line) continue;
      const parts = line.split(',').map((s) => s.trim());
      const type = (parts[0] || '').toUpperCase();
      if (type === 'RULE-SET' && parts.length >= 3) {
        const pname = parts[1];
        const groupName = parts[2];
        const pdef = providers[pname];
        const extraOpts = parts.slice(3).filter(Boolean);
        if (pdef && pdef.url) {
          rulesets.push({
            groupName,
            kind: 'remote',
            url: String(pdef.url),
            behavior: pdef.behavior ? String(pdef.behavior) : 'classical',
            format: pdef.format ? String(pdef.format) : '',
            interval: Number(pdef.interval) || 86400,
            options: extraOpts,
          });
        } else if (pdef && pdef.type === 'inline' && Array.isArray(pdef.payload)) {
          for (const item of pdef.payload) {
            const s = String(item || '').trim();
            if (!s) continue;
            if (pdef.behavior === 'domain') {
              rulesets.push({
                groupName,
                kind: 'inline',
                rule: s.startsWith('+') ? `DOMAIN-SUFFIX,${s.slice(2)}` : `DOMAIN,${s}`,
              });
            } else if (pdef.behavior === 'ipcidr') {
              rulesets.push({
                groupName,
                kind: 'inline',
                rule: `${s.includes(':') ? 'IP-CIDR6' : 'IP-CIDR'},${s},no-resolve`,
              });
            } else {
              rulesets.push({ groupName, kind: 'inline', rule: s });
            }
          }
        }
      } else if (type === 'MATCH' || type === 'FINAL') {
        const groupName = parts[1] || 'DIRECT';
        rulesets.push({ groupName, kind: 'inline', rule: 'FINAL' });
      } else if (parts.length >= 3) {
        // 标准规则 TYPE,value,POLICY[,options]
        // 处理逻辑规则 AND / OR / NOT 暂不切逗号，简单找出末尾策略
        let groupName = '';
        let ruleBody = '';
        if (/^(AND|OR|NOT)$/i.test(type)) {
          const lastComma = line.lastIndexOf(',');
          if (lastComma !== -1) {
            ruleBody = line.slice(0, lastComma).trim();
            groupName = line.slice(lastComma + 1).trim();
          }
        } else {
          const ruleOpts = parts.slice(3);
          groupName = parts[2];
          ruleBody = [parts[0], parts[1], ...ruleOpts].join(',');
        }
        if (groupName && ruleBody) {
          rulesets.push({ groupName, kind: 'inline', rule: ruleBody });
        }
      }
    }

    return {
      id: opts.id || `imported_${Date.now().toString(36)}`,
      name: opts.name || '导入的 Clash/Stash 方案',
      summary: opts.summary || (opts.sourceUrl ? `从 ${opts.sourceUrl.replace(/^https?:\/\//, '').split('/')[0]} 导入` : '从 YAML 配置导入'),
      sourceUrl: opts.sourceUrl || '',
      isBundled: Boolean(opts.isBundled),
      groups,
      rulesets,
    };
  }

  function parseRuleSchemeText(rawText, options) {
    const text = String(rawText || '');
    if (/^\s*(?:ruleset|custom_proxy_group)\s*=/m.test(text)) {
      return parseIniScheme(text, options);
    }
    return parseClashYamlScheme(text, options);
  }

  // -------------------------------------------------------------------------
  // 分组补充规则与本地分流探测
  // -------------------------------------------------------------------------

  function isValidIPv4(ip) {
    const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!m) return false;
    return m.slice(1).every((n) => Number(n) <= 255);
  }

  function parseIPRange(raw) {
    const parts = String(raw || '').trim().split('/');
    if (parts.length > 2) return null;
    const addr = parts[0];
    let isV4 = isValidIPv4(addr);
    let isV6 = !isV4 && /^[0-9a-fA-F:]+$/.test(addr) && addr.includes(':');
    if (!isV4 && !isV6) return null;
    const maxBits = isV4 ? 32 : 128;
    const prefix = parts.length === 2 ? Number(parts[1]) : maxBits;
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > maxBits) return null;
    return { addr, prefix, isV6, normalized: `${addr}/${prefix}` };
  }

  function isValidDomain(text) {
    if (!text || text.length > 253 || text.startsWith('.') || text.endsWith('.') || text.includes('..')) return false;
    return text.split('.').every((label) => (
      label.length > 0 && !label.startsWith('-') && !label.endsWith('-') && /^[A-Za-z0-9_-]+$/.test(label)
    ));
  }

  function parseSupplementRule(input, kind) {
    let text = String(input || '').trim();
    if (!text) return { error: '请输入要匹配的域名、关键词或 IP' };

    const ipRange = parseIPRange(text);
    if (ipRange) {
      return {
        kind: 'ipRange',
        type: ipRange.isV6 ? 'IP-CIDR6' : 'IP-CIDR',
        value: ipRange.normalized,
        line: `${ipRange.isV6 ? 'IP-CIDR6' : 'IP-CIDR'},${ipRange.normalized}`,
      };
    }
    if (kind === 'ipRange') {
      return { error: 'IP 段格式不正确，例如 203.0.113.0/24' };
    }
    if (kind === 'keyword') {
      if (/\s|,/.test(text)) return { error: '关键词不能包含空格或逗号' };
      const v = text.toLowerCase();
      return { kind: 'keyword', type: 'DOMAIN-KEYWORD', value: v, line: `DOMAIN-KEYWORD,${v}` };
    }

    const urlMatch = text.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#]+)/);
    if (urlMatch) text = urlMatch[1];
    else if (text.includes('/')) text = text.split('/')[0];
    text = text.replace(/:\d+$/, '');

    let resolvedKind = kind === 'domain' ? 'domain' : 'domainSuffix';
    if (text.startsWith('*.')) {
      text = text.slice(2);
      resolvedKind = 'domainSuffix';
    } else if (text.startsWith('+.')) {
      text = text.slice(2);
      resolvedKind = 'domainSuffix';
    } else if (text.startsWith('.')) {
      text = text.slice(1);
      resolvedKind = 'domainSuffix';
    }
    text = text.toLowerCase();
    if (!isValidDomain(text)) return { error: '域名格式不正确，例如 example.com' };

    const type = resolvedKind === 'domain' ? 'DOMAIN' : 'DOMAIN-SUFFIX';
    return { kind: resolvedKind, type, value: text, line: `${type},${text}` };
  }

  function sortSupplementRules(list) {
    function rank(r) {
      if (r.type === 'DOMAIN') return [0, 0];
      if (r.type === 'DOMAIN-SUFFIX') return [1, -(r.value.split('.').length)];
      if (r.type === 'DOMAIN-KEYWORD') return [2, -r.value.length];
      const p = parseIPRange(r.value);
      return [3, -(p ? p.prefix : 0)];
    }
    return [...(list || [])].sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      return ra[0] !== rb[0] ? ra[0] - rb[0] : ra[1] - rb[1];
    });
  }

  function ipv4ToInt(ip) {
    const parts = ip.split('.').map(Number);
    return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
  }

  function ipContains(cidr, ip) {
    const r = parseIPRange(cidr);
    if (!r || r.isV6 || !isValidIPv4(ip)) return false;
    const mask = r.prefix === 0 ? 0 : (~0 << (32 - r.prefix)) >>> 0;
    return (ipv4ToInt(r.addr) & mask) === (ipv4ToInt(ip) & mask);
  }

  function wildcardMatch(pattern, host) {
    const esc = String(pattern).toLowerCase().replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*').replace(/\?/g, '.');
    try {
      return new RegExp(`^${esc}$`).test(host);
    } catch (_) {
      return false;
    }
  }

  function probeHost(input, effectiveScheme, rulesetMeta) {
    let host = String(input || '').trim();
    const urlMatch = host.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#]+)/);
    if (urlMatch) host = urlMatch[1];
    else if (host.includes('/') && !parseIPRange(host)) host = host.split('/')[0];
    host = host.replace(/:\d+$/, '').toLowerCase();
    if (!host) return { error: '请输入有效域名或 IPv4 地址' };

    const isIP = isValidIPv4(host);
    const metaMap = rulesetMeta || {};
    const remoteHints = [];
    let unresolvedIPRule = null;

    function testInlineRule(ruleStr, groupName, sourceLabel) {
      const parts = String(ruleStr).split(',').map((s) => s.trim());
      const type = (parts[0] || '').toUpperCase();
      const val = (parts[1] || '').toLowerCase();
      const hasNoResolve = parts.slice(2).some((o) => o.toLowerCase() === 'no-resolve');

      if (type === 'FINAL' || type === 'MATCH') {
        return { matched: true, groupName, rule: ruleStr, sourceLabel };
      }
      if (!isIP) {
        if (type === 'DOMAIN' && host === val) return { matched: true, groupName, rule: ruleStr, sourceLabel };
        if (type === 'DOMAIN-SUFFIX' && (host === val || host.endsWith('.' + val))) return { matched: true, groupName, rule: ruleStr, sourceLabel };
        if (type === 'DOMAIN-KEYWORD' && val && host.includes(val)) return { matched: true, groupName, rule: ruleStr, sourceLabel };
        if (type === 'DOMAIN-WILDCARD' && wildcardMatch(val, host)) return { matched: true, groupName, rule: ruleStr, sourceLabel };
        if (IP_RULE_TYPES.has(type) && !hasNoResolve && !unresolvedIPRule) {
          unresolvedIPRule = { groupName, rule: ruleStr };
        }
      } else {
        if ((type === 'IP-CIDR' || type === 'IP-CIDR6') && ipContains(val, host)) {
          return { matched: true, groupName, rule: ruleStr, sourceLabel };
        }
      }
      return null;
    }

    for (const rs of effectiveScheme.rulesets || []) {
      if (rs.kind === 'inline') {
        const hit = testInlineRule(rs.rule, rs.groupName, rs.originLabel || '方案规则');
        if (hit) return { host, hit, unresolvedIPRule, remoteHints };
      } else if (rs.kind === 'remote') {
        const tailIdx = (rs.url || '').indexOf('/Clash/');
        const meta = metaMap[rs.url] || (tailIdx !== -1 ? metaMap[rs.url.slice(tailIdx)] : null);
        if (meta && Array.isArray(meta.residualRules)) {
          for (const rr of meta.residualRules) {
            const hit = testInlineRule(rr, rs.groupName, `${meta.filename || '规则集'} 残余规则`);
            if (hit) return { host, hit, unresolvedIPRule, remoteHints };
          }
        }
        remoteHints.push({ groupName: rs.groupName, url: rs.url });
      }
    }

    return { host, hit: null, unresolvedIPRule, remoteHints };
  }

  // -------------------------------------------------------------------------
  // 定制层合并引擎（无损覆盖、级联重命名、规则库接入、DNS 覆盖）
  // -------------------------------------------------------------------------

  function normalizePolicyKey(name) {
    return stripLeadingEmoji(name).toLowerCase();
  }

  function createCatalogFlowForScheme(entry, effectiveGroups) {
    const desiredName = String(entry.name || '').trim();
    const desiredKey = normalizePolicyKey(desiredName);
    const existing = (effectiveGroups || []).find((g) => normalizePolicyKey(g.name) === desiredKey);

    let policyName;
    let generatedGroup = null;
    if (existing) {
      policyName = existing.name;
    } else if (entry.defaultRoute === 'direct') {
      const directGrp = (effectiveGroups || []).find((g) => /全球直连|直连|direct/i.test(g.name));
      policyName = directGrp ? directGrp.name : '🎯 全球直连';
      if (!directGrp) {
        generatedGroup = { name: policyName, kind: 'select', members: [{ type: 'ref', value: 'DIRECT' }], testUrl: 'http://www.gstatic.com/generate_204', interval: 300, tolerance: 50 };
      }
    } else if (entry.defaultRoute === 'reject') {
      const rejectGrp = (effectiveGroups || []).find((g) => /全球拦截|广告拦截|reject|adblock/i.test(g.name));
      policyName = rejectGrp ? rejectGrp.name : '🛑 全球拦截';
      if (!rejectGrp) {
        generatedGroup = { name: policyName, kind: 'select', members: [{ type: 'ref', value: 'REJECT' }, { type: 'ref', value: 'DIRECT' }], testUrl: 'http://www.gstatic.com/generate_204', interval: 300, tolerance: 50 };
      }
    } else {
      const decorated = leadingEmoji(desiredName) ? desiredName : `${entry.emoji || '🧩'} ${desiredName}`;
      policyName = decorated;
      const proxyGrp = (effectiveGroups || []).find((g) => {
        const k = normalizePolicyKey(g.name);
        return k.includes('节点选择') || k === 'proxy' || k === 'select proxy';
      });
      const autoGrp = (effectiveGroups || []).find((g) => /自动选择|auto/i.test(g.name));
      const members = [];
      if (proxyGrp) members.push({ type: 'ref', value: proxyGrp.name });
      if (autoGrp && (!proxyGrp || autoGrp.name !== proxyGrp.name)) members.push({ type: 'ref', value: autoGrp.name });
      if (!members.length) members.push({ type: 'pattern', value: '.*' });
      members.push({ type: 'ref', value: 'DIRECT' });
      generatedGroup = {
        name: decorated,
        kind: 'select',
        members,
        testUrl: 'http://www.gstatic.com/generate_204',
        interval: 300,
        tolerance: 50,
      };
    }

    return {
      id: `cf_${entry.id}_${Date.now().toString(36)}`,
      catalogId: entry.id,
      name: entry.name,
      policyName,
      url: entry.url,
      emoji: entry.emoji || '🧩',
      provider: entry.provider,
      defaultRoute: entry.defaultRoute,
      generatedGroup,
    };
  }

  function defaultNetworkSettings() {
    return {
      overrideDns: false,
      mode: 'rule',
      logLevel: 'warning',
      ipv6: true,
      dnsMode: 'fake-ip',
      defaultNameservers: ['223.5.5.5', '119.29.29.29'],
      proxyServerNameservers: ['https://dns.alidns.com/dns-query', 'https://doh.pub/dns-query'],
      nameservers: ['https://dns.alidns.com/dns-query', 'https://1.1.1.1/dns-query'],
      fakeIpFilter: ['*.lan', '+.local', '+.msftconnecttest.com', '+.msftncsi.com'],
    };
  }

  function buildEffectiveScheme(baseScheme, customization, localRuleSets) {
    const cust = customization || {};
    const deleted = new Set(cust.deletedGroups || []);
    const renames = cust.renames || {};
    const patches = cust.patches || {};

    function resolveRenamed(name) {
      let cur = name;
      const seen = new Set();
      while (renames[cur] && !seen.has(cur)) {
        seen.add(cur);
        cur = renames[cur];
      }
      return cur;
    }

    let groups = [];
    for (const g of baseScheme.groups || []) {
      if (deleted.has(g.name)) continue;
      const targetName = resolveRenamed(g.name);
      const p = patches[g.name] || patches[targetName] || {};
      const merged = {
        ...deepClone(g),
        ...deepClone(p),
        name: p.name || targetName,
        sourceName: g.name,
      };
      merged.members = (merged.members || []).map((m) => (
        m.type === 'ref' ? { ...m, value: resolveRenamed(m.value) } : { ...m }
      ));
      groups.push(merged);
    }

    // 追加用户新建策略组
    for (const ag of cust.addedGroups || []) {
      if (deleted.has(ag.name)) continue;
      const p = patches[ag.name] || {};
      const merged = { ...deepClone(ag), ...deepClone(p), sourceName: ag.name };
      merged.members = (merged.members || []).map((m) => (
        m.type === 'ref' ? { ...m, value: resolveRenamed(m.value) } : { ...m }
      ));
      if (!groups.some((x) => x.name === merged.name)) groups.push(merged);
    }

    // 在线规则库带来的策略组
    const catalogFlows = cust.catalogFlows || [];
    for (const cf of catalogFlows) {
      const desiredGroup = resolveRenamed(cf.policyName);
      if (cf.generatedGroup && !groups.some((g) => g.name === desiredGroup)) {
        const gCopy = deepClone(cf.generatedGroup);
        gCopy.name = desiredGroup;
        const p = patches[gCopy.name] || {};
        const merged = { ...gCopy, ...deepClone(p), sourceName: cf.generatedGroup.name, fromCatalogId: cf.catalogId };
        // 插入到直连/拦截/兜底之前
        const insertAt = groups.findIndex((g) => /全球直连|全球拦截|漏网之鱼/.test(g.name));
        if (insertAt !== -1) groups.splice(insertAt, 0, merged);
        else groups.push(merged);
      }
    }

    // 用户启用的自建规则集默认新建同名 select 策略组（若不存在）
    const activeLocalSets = (localRuleSets || []).filter((ls) => (cust.enabledLocalIds || []).includes(ls.id));
    for (const ls of activeLocalSets) {
      const pName = resolveRenamed(ls.policyName || ls.name);
      if (!BUILTIN_POLICIES.has(pName) && !groups.some((g) => g.name === pName)) {
        const proxyGrp = groups.find((g) => /节点选择|proxy/i.test(g.name));
        const gObj = {
          name: pName,
          sourceName: pName,
          kind: 'select',
          members: proxyGrp
            ? [{ type: 'ref', value: proxyGrp.name }, { type: 'ref', value: 'DIRECT' }]
            : [{ type: 'pattern', value: '.*' }, { type: 'ref', value: 'DIRECT' }],
          testUrl: 'http://www.gstatic.com/generate_204',
          interval: 300,
          tolerance: 50,
          fromLocalId: ls.id,
        };
        const p = patches[pName] || {};
        const merged = { ...gObj, ...deepClone(p) };
        const insertAt = groups.findIndex((g) => /全球直连|全球拦截|漏网之鱼/.test(g.name));
        if (insertAt !== -1) groups.splice(insertAt, 0, merged);
        else groups.push(merged);
      }
    }

    // 按 groupOrder 排序策略组
    if (Array.isArray(cust.groupOrder) && cust.groupOrder.length) {
      const orderIdx = new Map(cust.groupOrder.map((n, i) => [resolveRenamed(n), i]));
      groups.sort((a, b) => {
        const ia = orderIdx.has(a.name) ? orderIdx.get(a.name) : 9999;
        const ib = orderIdx.has(b.name) ? orderIdx.get(b.name) : 9999;
        return ia - ib;
      });
    }

    const groupNameSet = new Set(groups.map((g) => g.name));

    // 构造规则集序列（补充规则 > 自建规则集 > 在线规则库 > 方案原有非兜底规则 > 方案兜底规则）
    const supplementRulesets = [];
    const supplements = cust.supplements || {};
    for (const [rawGName, items] of Object.entries(supplements)) {
      const targetG = resolveRenamed(rawGName);
      if (!BUILTIN_POLICIES.has(targetG) && !groupNameSet.has(targetG)) continue;
      for (const item of sortSupplementRules(items)) {
        supplementRulesets.push({
          groupName: targetG,
          kind: 'inline',
          rule: item.type.startsWith('IP-') ? `${item.line},no-resolve` : item.line,
          originLabel: '补充规则',
        });
      }
    }

    const localRulesets = [];
    for (const ls of activeLocalSets) {
      const targetG = resolveRenamed(ls.policyName || ls.name);
      if (ls.remoteUrl) {
        localRulesets.push({
          groupName: targetG,
          kind: 'remote',
          url: ls.remoteUrl,
          localSetName: ls.name,
          originLabel: `自建: ${ls.name}`,
        });
      } else {
        for (const rawLine of String(ls.rulesText || '').split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line || line.startsWith('#') || line.startsWith(';') || line.startsWith('//')) continue;
          localRulesets.push({
            groupName: targetG,
            kind: 'inline',
            rule: line,
            localSetId: ls.id,
            localSetName: ls.name,
            originLabel: `自建: ${ls.name}`,
          });
        }
      }
    }

    const catalogRulesets = catalogFlows.map((cf) => ({
      groupName: resolveRenamed(cf.policyName),
      kind: 'remote',
      url: cf.url,
      catalogId: cf.catalogId,
      originLabel: `在线库: ${cf.name}`,
    }));

    const baseNormal = [];
    const baseTail = [];
    for (const rs of baseScheme.rulesets || []) {
      const gName = resolveRenamed(rs.groupName);
      const mapped = { ...deepClone(rs), groupName: gName };
      const isTail = (rs.kind === 'inline' && /^(GEOIP,(?:CN|LAN)|FINAL|MATCH)/i.test(rs.rule))
        || (rs.kind === 'remote' && /(?:ChinaDomain|ChinaCompanyIp|ChinaIp|ProxyGFWlist|ProxyLite)\.list$/i.test(rs.url || ''));
      if (isTail) baseTail.push(mapped);
      else baseNormal.push(mapped);
    }

    // 把在线规则库和自建规则集放在兜底类规则之前
    const rulesets = [
      ...supplementRulesets,
      ...localRulesets,
      ...catalogRulesets,
      ...baseNormal,
      ...baseTail,
    ];

    return {
      ...baseScheme,
      groups,
      rulesets,
      networkSettings: { ...defaultNetworkSettings(), ...(cust.networkSettings || {}) },
    };
  }

  // -------------------------------------------------------------------------
  // Stash 专属配置与覆写生成器
  // -------------------------------------------------------------------------

  function sanitizeRuleForStash(line, enforceNoResolve) {
    let s = String(line || '').trim();
    if (!s) return null;
    const upper = s.toUpperCase();
    const head = upper.split(',')[0].trim();
    if (UNSUPPORTED_IOS_RULE_TYPES.has(head)) {
      return { skipped: true, reason: `iOS/tvOS Stash 不支持 ${head}` };
    }
    if (!enforceNoResolve) return { rule: s };

    if (IP_RULE_TYPES.has(head)) {
      const toks = s.split(',').map((t) => t.trim());
      if (!toks.some((t) => t.toLowerCase() === 'no-resolve')) {
        toks.push('no-resolve');
      }
      s = toks.join(',');
    } else if (/^(AND|OR|NOT),/i.test(s)) {
      s = s.replace(/\((IP-CIDR6?|GEOIP|IP-ASN),([^()]+)\)/gi, (full, t, rest) => {
        const toks = rest.split(',').map((x) => x.trim());
        if (toks.some((x) => x.toLowerCase() === 'no-resolve')) return full;
        return `(${t},${rest},no-resolve)`;
      });
    }
    return { rule: s };
  }

  function makeProviderId(url, idx, suffix) {
    const clean = String(url || '').split('?')[0].split('#')[0];
    const base = (clean.split('/').pop() || 'ruleset').replace(/\.[^.]+$/, '').toLowerCase();
    const slug = base.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'ruleset';
    return `tower-${slug}${suffix ? '-' + suffix : ''}-${idx}`;
  }

  function formatInlineRuleWithPolicy(ruleBody, policyName, enforceNoResolve) {
    const clean = sanitizeRuleForStash(ruleBody, enforceNoResolve);
    if (!clean || clean.skipped) return clean;
    const raw = clean.rule;
    const upperRaw = raw.trim().toUpperCase();
    if (upperRaw === 'FINAL' || upperRaw === 'MATCH') {
      return { rule: `MATCH,${policyName}` };
    }
    const firstComma = raw.indexOf(',');
    if (firstComma === -1) return { rule: `${raw},${policyName}` };
    const type = raw.slice(0, firstComma).trim().toUpperCase();
    if (type === 'FINAL' || type === 'MATCH') {
      return { rule: `MATCH,${policyName}` };
    }
    if (/^(AND|OR|NOT)$/i.test(type)) {
      return { rule: `${raw},${policyName}` };
    }
    if (type === 'URL-REGEX' || type === 'DOMAIN-REGEX' || type === 'USER-AGENT') {
      const rest = raw.slice(firstComma + 1).trim();
      return { rule: `${type},${rest},${policyName}` };
    }
    const parts = raw.split(',').map((s) => s.trim());
    const knownOpts = new Set(['no-resolve', 'no-track', 'pre-matching']);
    const opts = [];
    const core = [];
    for (let i = 0; i < parts.length; i++) {
      if (i >= 2 && knownOpts.has(parts[i].toLowerCase())) opts.push(parts[i].toLowerCase());
      else core.push(parts[i]);
    }
    const baseParts = core.slice(0, 2);
    return { rule: [...baseParts, policyName, ...opts].join(',') };
  }

  function generateStashOutput(options) {
    const opts = options || {};
    const effectiveScheme = opts.effectiveScheme;
    const subscriptions = (opts.subscriptions || []).filter((s) => s.enabled !== false && s.url);
    const localNodes = (opts.localNodes || []).filter((n) => n.enabled !== false);
    const rulesetMeta = opts.rulesetMeta || {};
    const iconsData = opts.iconsData || null;
    const outputMode = opts.outputMode === 'override' ? 'override' : 'config';
    const preferMrs = opts.preferMrs !== false;
    const useGroupIcons = opts.useGroupIcons !== false;
    const hideEmojiWhenIcon = opts.hideEmojiWhenIcon !== false;
    const useInlineProviders = opts.useInlineProviders !== false;
    const enforceNoResolve = opts.enforceNoResolve !== false;
    const includeDns = opts.includeDns !== false;
    const includePlaceholderProvider = Boolean(opts.includePlaceholderProvider);

    const warnings = [];
    const skippedRules = [];

    // 1. 深拷贝策略组并按需处理图标与去 Emoji 改名
    let workingGroups = deepClone(effectiveScheme.groups || []);
    const groupRenameMap = {};
    const groupIconMap = {};

    if (useGroupIcons) {
      for (const g of workingGroups) {
        const emoji = g.emoji || resolveGroupEmoji(g);
        const iconUrl = g.iconUrl || resolveGroupIconUrl(emoji, iconsData);
        if (iconUrl) {
          groupIconMap[g.name] = iconUrl;
          const isFlag = Boolean(countryCodeOfFlag(emoji));
          if (hideEmojiWhenIcon && !isFlag) {
            const stripped = stripLeadingEmoji(g.name);
            if (stripped && stripped !== g.name && !workingGroups.some((x) => x !== g && x.name === stripped)) {
              groupRenameMap[g.name] = stripped;
            }
          }
        }
      }
      if (Object.keys(groupRenameMap).length) {
        workingGroups = workingGroups.map((g) => {
          const newName = groupRenameMap[g.name] || g.name;
          if (groupIconMap[g.name] && newName !== g.name) {
            groupIconMap[newName] = groupIconMap[g.name];
          }
          return {
            ...g,
            name: newName,
            members: (g.members || []).map((m) => (
              m.type === 'ref' && groupRenameMap[m.value] ? { ...m, value: groupRenameMap[m.value] } : m
            )),
          };
        });
      }
    }

    const validTargets = new Set([...BUILTIN_POLICIES, ...workingGroups.map((g) => g.name), ...localNodes.map((n) => n.name)]);
    const mapTarget = (name) => groupRenameMap[name] || name;

    // 2. 组装 proxy-providers（订阅）
    const activeSubs = subscriptions.map((s, i) => ({
      ...s,
      identifier: `sub-${i + 1}-${String(s.name || 'provider').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'airport'}`,
    }));

    // 3. 规划 rule-providers 与 rules
    const ruleProviders = {};
    const ruleLines = [];
    const inlineGroups = new Map();
    let providerIdx = 0;

    function flushInlineRun(run) {
      if (!run || !run.rules.length) return;
      if (useInlineProviders && run.rules.length >= 2 && run.allPlain) {
        providerIdx++;
        const id = `tower-local-${providerIdx}`;
        const behavior = run.types.every((t) => t === 'DOMAIN' || t === 'DOMAIN-SUFFIX')
          ? 'domain'
          : run.types.every((t) => t === 'IP-CIDR' || t === 'IP-CIDR6')
          ? 'ipcidr'
          : 'classical';
        const payload = run.rules.map((r) => {
          const parts = r.split(',').map((s) => s.trim());
          if (behavior === 'domain') return parts[0].toUpperCase() === 'DOMAIN-SUFFIX' ? `+.${parts[1]}` : parts[1];
          if (behavior === 'ipcidr') return parts[1];
          return `${parts[0].toUpperCase()},${parts[1]}`;
        });
        ruleProviders[id] = { type: 'inline', behavior, payload };
        const nr = behavior === 'ipcidr' && (enforceNoResolve || run.noResolve) ? ',no-resolve' : '';
        ruleLines.push(`RULE-SET,${id},${run.policy}${nr}`);
      } else {
        for (const r of run.rules) {
          const formatted = formatInlineRuleWithPolicy(r, run.policy, enforceNoResolve);
          if (formatted && formatted.skipped) skippedRules.push(r);
          else if (formatted) ruleLines.push(formatted.rule);
        }
      }
    }

    let currentInlineRun = null;

    for (const rs of effectiveScheme.rulesets || []) {
      const policy = mapTarget(rs.groupName);
      const targetPolicy = validTargets.has(policy) ? policy : 'DIRECT';

      if (rs.kind === 'inline' && rs.localSetId) {
        const parts = String(rs.rule || '').split(',').map((s) => s.trim());
        const rtype = (parts[0] || '').toUpperCase();
        const isPlain = (parts.length === 2 || (parts.length === 3 && parts[2].toLowerCase() === 'no-resolve'))
          && ['DOMAIN', 'DOMAIN-SUFFIX', 'DOMAIN-KEYWORD', 'IP-CIDR', 'IP-CIDR6'].includes(rtype);
        const runKey = `${rs.localSetId}::${targetPolicy}`;
        if (currentInlineRun && currentInlineRun.key !== runKey) {
          flushInlineRun(currentInlineRun);
          currentInlineRun = null;
        }
        if (!currentInlineRun) {
          currentInlineRun = { key: runKey, policy: targetPolicy, rules: [], types: [], allPlain: true, noResolve: false };
        }
        currentInlineRun.rules.push(rs.rule);
        currentInlineRun.types.push(rtype);
        if (!isPlain) currentInlineRun.allPlain = false;
        if (parts[2] && parts[2].toLowerCase() === 'no-resolve') currentInlineRun.noResolve = true;
        continue;
      }

      if (currentInlineRun) {
        flushInlineRun(currentInlineRun);
        currentInlineRun = null;
      }

      if (rs.kind === 'inline') {
        const formatted = formatInlineRuleWithPolicy(rs.rule, targetPolicy, enforceNoResolve);
        if (formatted && formatted.skipped) skippedRules.push(rs.rule);
        else if (formatted) ruleLines.push(formatted.rule);
      } else if (rs.kind === 'remote') {
        const tailIdx = (rs.url || '').indexOf('/Clash/');
        const meta = rulesetMeta[rs.url] || (tailIdx !== -1 ? rulesetMeta[rs.url.slice(tailIdx)] : null);

        if (preferMrs && meta && meta.mrs && (meta.mrs.domain || meta.mrs.ipcidr)) {
          if (meta.mrs.domain) {
            providerIdx++;
            const id = makeProviderId(rs.url, providerIdx, 'domain');
            ruleProviders[id] = {
              type: 'http',
              behavior: 'domain',
              format: 'mrs',
              url: meta.mrs.domain,
              path: `./ruleset/${id}.mrs`,
              interval: 86400,
            };
            ruleLines.push(`RULE-SET,${id},${targetPolicy}`);
          }
          if (meta.mrs.ipcidr) {
            providerIdx++;
            const id = makeProviderId(rs.url, providerIdx, 'ip');
            ruleProviders[id] = {
              type: 'http',
              behavior: 'ipcidr',
              format: 'mrs',
              url: meta.mrs.ipcidr,
              path: `./ruleset/${id}.mrs`,
              interval: 86400,
            };
            ruleLines.push(`RULE-SET,${id},${targetPolicy},no-resolve`);
          }
          // 保留 MRS 未覆盖的残余规则（如 DOMAIN-KEYWORD），做到无损分流
          for (const resLine of meta.residualRules || []) {
            const formatted = formatInlineRuleWithPolicy(resLine, targetPolicy, enforceNoResolve);
            if (formatted && formatted.skipped) skippedRules.push(resLine);
            else if (formatted) ruleLines.push(formatted.rule);
          }
          if (meta.skippedProcessCount) {
            skippedRules.push(`${meta.filename} 中 ${meta.skippedProcessCount} 条 Stash 不支持规则 (PROCESS-*/URL-REGEX)`);
          }
        } else {
          providerIdx++;
          const id = makeProviderId(rs.url, providerIdx);
          const isYaml = rs.format === 'yaml' || /\.ya?ml(?:$|\?)/i.test(rs.url || '');
          const behavior = rs.behavior || 'classical';
          ruleProviders[id] = {
            type: 'http',
            behavior,
            format: rs.format || (isYaml ? 'yaml' : 'text'),
            url: rs.url,
            path: `./ruleset/${id}.${isYaml ? 'yaml' : 'list'}`,
            interval: rs.interval || 86400,
          };
          const extra = behavior === 'ipcidr' && enforceNoResolve ? ',no-resolve' : '';
          ruleLines.push(`RULE-SET,${id},${targetPolicy}${extra}`);
        }
      }
    }
    if (currentInlineRun) flushInlineRun(currentInlineRun);

    // 4. 构建 proxy-groups YAML 结构
    const hasProviders = activeSubs.length > 0 || (outputMode === 'config' && includePlaceholderProvider);
    const providerIds = activeSubs.length
      ? activeSubs.map((s) => s.identifier)
      : (includePlaceholderProvider ? ['airport-subscription'] : []);

    const builtGroups = workingGroups.map((g) => {
      const refMembers = [];
      const patternMembers = [];
      const seen = new Set();
      for (const m of g.members || []) {
        if (m.type === 'ref') {
          if (!seen.has(m.value)) { seen.add(m.value); refMembers.push(m.value); }
        } else if (m.type === 'pattern') {
          patternMembers.push(m.value);
        }
      }

      const matchedLocalNames = [];
      if (patternMembers.length && localNodes.length) {
        const joinedPat = joinStashFilterPatterns(patternMembers);
        for (const n of localNodes) {
          if (matchNodeByPatterns(n.name, joinedPat, g.excludeFilter || '') && !seen.has(n.name)) {
            seen.add(n.name);
            matchedLocalNames.push(n.name);
          }
        }
      }

      const obj = { name: g.name, type: g.kind || 'select' };
      if (useGroupIcons && groupIconMap[g.name]) obj.icon = groupIconMap[g.name];
      if (obj.type === 'load-balance') obj.strategy = g.strategy || 'consistent-hashing';
      if (obj.type === 'smart' && g.policyPriority) obj['policy-priority'] = g.policyPriority;
      if (obj.type === 'url-test' || obj.type === 'fallback' || obj.type === 'load-balance') {
        obj.url = g.testUrl || 'http://www.gstatic.com/generate_204';
        obj.interval = Number(g.interval) || 300;
        if (obj.type === 'url-test') obj.tolerance = Number(g.tolerance) || 50;
      }

      const proxiesList = [...refMembers, ...matchedLocalNames];
      if (proxiesList.length) obj.proxies = proxiesList;

      if (patternMembers.length) {
        if (outputMode === 'override') {
          obj['include-all'] = true;
          const f = joinStashFilterPatterns(patternMembers);
          if (f && f !== '.*') obj.filter = f;
        } else if (hasProviders) {
          obj.use = providerIds;
          const f = joinStashFilterPatterns(patternMembers);
          if (f && f !== '.*') obj.filter = f;
        } else if (!proxiesList.length) {
          obj['include-all'] = true;
          const f = joinStashFilterPatterns(patternMembers);
          if (f && f !== '.*') obj.filter = f;
        }
      }
      if (g.excludeFilter) obj['exclude-filter'] = g.excludeFilter;
      if (!obj.proxies && !obj.use && !obj['include-all']) {
        obj.proxies = ['DIRECT'];
      }
      return obj;
    });

    // 5. 渲染最终 YAML
    const net = effectiveScheme.networkSettings || defaultNetworkSettings();
    const lines = [];

    if (outputMode === 'override') {
      const ovName = (opts.overrideName || `${effectiveScheme.name} · 自定义分流`).trim();
      const rawDesc = (opts.overrideDesc || `基于 ${effectiveScheme.name} 生成的 Stash 专属分流规则与策略组覆写`).replace(/\r?\n/g, '，').slice(0, 78);
      const today = new Date().toISOString().slice(0, 10);
      lines.push(`name: ${yamlScalar(ovName)}`);
      lines.push(`desc: ${yamlScalar(rawDesc)}`);
      lines.push(`author: 'your98k'`);
      lines.push(`category: '功能增强'`);
      lines.push(`icon: 'https://raw.githubusercontent.com/your98k/Icon-Hub/main/icons/Rule-Hub.png'`);
      lines.push(`date: '${today}'`);
      lines.push('');
      if (includeDns) {
        lines.push('dns: #!replace');
        lines.push('  enable: true');
        if (net.dnsMode !== 'normal') {
          lines.push('  enhanced-mode: fake-ip');
          lines.push('  fake-ip-range: 198.18.0.1/16');
          lines.push('  fake-ip-filter:');
          for (const f of net.fakeIpFilter) lines.push(`    - ${yamlScalar(f)}`);
        }
        lines.push('  default-nameserver:');
        for (const d of net.defaultNameservers) lines.push(`    - ${yamlScalar(d)}`);
        lines.push('  proxy-server-nameserver:');
        for (const d of net.proxyServerNameservers) lines.push(`    - ${yamlScalar(d)}`);
        lines.push('  nameserver:');
        for (const d of net.nameservers) lines.push(`    - ${yamlScalar(d)}`);
        lines.push('');
      }
      lines.push('proxy-groups: #!replace');
      for (const g of builtGroups) {
        lines.push(renderProxyGroupBlock(g));
      }
      if (Object.keys(ruleProviders).length) {
        lines.push('');
        lines.push('rule-providers: #!replace');
        for (const [id, def] of Object.entries(ruleProviders)) {
          lines.push(`  ${yamlKey(id)}:`);
          lines.push(formatInlineYamlObject(def, 4));
        }
      }
      lines.push('');
      lines.push('rules: #!replace');
      for (const r of ruleLines) {
        lines.push(`  - ${yamlScalar(r)}`);
      }
    } else {
      // 完整 Stash 配置 (.yaml)
      lines.push('# 由 Rule-Hub Stash 在线配置工坊生成');
      lines.push(`# 方案: ${effectiveScheme.name}`);
      lines.push('');
      lines.push('mixed-port: 7890');
      lines.push('allow-lan: false');
      lines.push(`mode: ${net.mode || 'rule'}`);
      lines.push(`log-level: ${net.logLevel || 'warning'}`);
      lines.push(`ipv6: ${net.ipv6 !== false}`);
      lines.push('');

      if (includeDns) {
        lines.push('dns:');
        lines.push('  enable: true');
        if (net.dnsMode !== 'normal') {
          lines.push('  enhanced-mode: fake-ip');
          lines.push('  fake-ip-range: 198.18.0.1/16');
          lines.push('  fake-ip-filter:');
          for (const f of net.fakeIpFilter) lines.push(`    - ${yamlScalar(f)}`);
        }
        lines.push('  default-nameserver:');
        for (const d of net.defaultNameservers) lines.push(`    - ${yamlScalar(d)}`);
        lines.push('  proxy-server-nameserver:');
        for (const d of net.proxyServerNameservers) lines.push(`    - ${yamlScalar(d)}`);
        lines.push('  nameserver:');
        for (const d of net.nameservers) lines.push(`    - ${yamlScalar(d)}`);
        lines.push('');
      }

      if (localNodes.length) {
        lines.push('proxies:');
        for (const n of localNodes) {
          lines.push(renderProxyBlock(n.raw));
        }
      } else {
        lines.push('proxies: []');
      }
      lines.push('');

      if (activeSubs.length) {
        lines.push('proxy-providers:');
        for (const s of activeSubs) {
          lines.push(`  ${yamlKey(s.identifier)}:`);
          lines.push('    type: http');
          lines.push(`    url: ${yamlScalar(s.url)}`);
          lines.push(`    path: ./providers/${s.identifier}.yaml`);
          lines.push(`    interval: ${Number(s.interval) || 86400}`);
          if (s.userAgent) {
            lines.push('    headers:');
            lines.push(`      User-Agent: ${yamlScalar(s.userAgent)}`);
          }
          if (s.filter) lines.push(`    filter: ${yamlScalar(s.filter)}`);
          if (s.excludeFilter) lines.push(`    exclude-filter: ${yamlScalar(s.excludeFilter)}`);
          lines.push('    health-check:');
          lines.push('      enable: true');
          lines.push('      url: http://www.gstatic.com/generate_204');
          lines.push('      interval: 600');
        }
        lines.push('');
      } else if (includePlaceholderProvider) {
        lines.push('proxy-providers:');
        lines.push('  airport-subscription:');
        lines.push('    type: http');
        lines.push("    url: 'https://example.com/your-subscription-url'");
        lines.push('    path: ./providers/airport-subscription.yaml');
        lines.push('    interval: 86400');
        lines.push('    health-check:');
        lines.push('      enable: true');
        lines.push('      url: http://www.gstatic.com/generate_204');
        lines.push('      interval: 600');
        lines.push('');
      }

      lines.push('proxy-groups:');
      for (const g of builtGroups) {
        lines.push(renderProxyGroupBlock(g));
      }
      lines.push('');

      if (Object.keys(ruleProviders).length) {
        lines.push('rule-providers:');
        for (const [id, def] of Object.entries(ruleProviders)) {
          lines.push(`  ${yamlKey(id)}:`);
          lines.push(formatInlineYamlObject(def, 4));
        }
        lines.push('');
      }

      lines.push('rules:');
      for (const r of ruleLines) {
        lines.push(`  - ${yamlScalar(r)}`);
      }
    }

    if (!activeSubs.length && !localNodes.length && outputMode === 'config') {
      warnings.push(includePlaceholderProvider
        ? '当前未添加机场订阅或自有节点，已生成示例 proxy-providers 占位，导入 Stash 后请替换为你的订阅链接'
        : '当前未添加机场订阅或自有节点，策略组已启用 include-all，导入后需补充 proxies 或 proxy-providers');
    }
    if (skippedRules.length) {
      warnings.push(`已跳过 ${skippedRules.length} 条 Stash 规则引擎不支持的规则（如 PROCESS-* / URL-REGEX）`);
    }

    const yamlText = lines.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
    const validation = validateStashYaml(yamlText, { outputMode });

    return {
      yamlText,
      stats: {
        groupCount: builtGroups.length,
        ruleProviderCount: Object.keys(ruleProviders).length,
        ruleCount: ruleLines.length,
        nodeCount: localNodes.length,
        subscriptionCount: activeSubs.length,
        skippedCount: skippedRules.length,
      },
      warnings,
      validation,
    };
  }

  function renderProxyBlock(raw) {
    const entries = Object.entries(raw || {}).filter(([, v]) => v !== undefined);
    const out = [];
    const nameEntry = entries.find(([k]) => k === 'name');
    const rest = entries.filter(([k]) => k !== 'name');
    if (nameEntry) out.push(`  - name: ${yamlScalar(nameEntry[1])}`);
    for (const [k, v] of rest) {
      if (Array.isArray(v)) {
        out.push(`    ${yamlKey(k)}:`);
        for (const item of v) out.push(`      - ${yamlScalar(item)}`);
      } else if (v && typeof v === 'object') {
        out.push(`    ${yamlKey(k)}:`);
        out.push(formatInlineYamlObject(v, 6));
      } else {
        out.push(`    ${yamlKey(k)}: ${yamlScalar(v)}`);
      }
    }
    return out.join('\n');
  }

  function renderProxyGroupBlock(g) {
    const out = [`  - name: ${yamlScalar(g.name)}`];
    for (const [k, v] of Object.entries(g)) {
      if (k === 'name' || v === undefined || v === '') continue;
      if (Array.isArray(v)) {
        out.push(`    ${yamlKey(k)}:`);
        for (const item of v) out.push(`      - ${yamlScalar(item)}`);
      } else {
        out.push(`    ${yamlKey(k)}: ${yamlScalar(v)}`);
      }
    }
    return out.join('\n');
  }

  // -------------------------------------------------------------------------
  // Stash 静态校验器
  // -------------------------------------------------------------------------

  function validateStashYaml(yamlText, opts) {
    const errors = [];
    const warnings = [];
    const doc = parseYAML(yamlText);
    const isOverride = opts && opts.outputMode === 'override';

    if (isOverride) {
      if (!doc.name) errors.push('覆写缺少 name 字段');
      if (!doc.desc) errors.push('覆写缺少 desc 字段');
      if (String(doc.desc || '').includes('\n')) errors.push('覆写 desc 必须单行');
      if (doc.author !== 'your98k') errors.push('覆写 author 应为 your98k');
    }

    const groups = Array.isArray(doc['proxy-groups']) ? doc['proxy-groups'] : [];
    const proxies = Array.isArray(doc.proxies) ? doc.proxies : [];
    const ruleProviders = (doc['rule-providers'] && typeof doc['rule-providers'] === 'object') ? doc['rule-providers'] : {};
    const rules = Array.isArray(doc.rules) ? doc.rules : [];

    const definedTargets = new Set([...BUILTIN_POLICIES]);
    for (const p of proxies) { if (p && p.name) definedTargets.add(String(p.name)); }
    for (const g of groups) { if (g && g.name) definedTargets.add(String(g.name)); }

    // 检查自环引用
    for (const g of groups) {
      if (!g || !g.name) continue;
      if (Array.isArray(g.proxies) && g.proxies.includes(g.name)) {
        errors.push(`策略组「${g.name}」不能引用自身`);
      }
    }

    // 检查规则目标、RULE-SET 定义与 IP 规则 no-resolve
    for (const rawRule of rules) {
      const rule = String(rawRule || '').trim();
      if (!rule) continue;
      const parts = rule.split(',').map((s) => s.trim());
      const type = (parts[0] || '').toUpperCase();
      if (UNSUPPORTED_IOS_RULE_TYPES.has(type)) {
        errors.push(`存在 iOS Stash 不支持的规则类型: ${rule}`);
      }
      if (type === 'FINAL') {
        errors.push(`Stash 兜底规则应写为 MATCH 而不是 FINAL: ${rule}`);
      } else if (type === 'RULE-SET') {
        const providerName = parts[1];
        const target = parts[2];
        if (!ruleProviders[providerName]) errors.push(`RULE-SET 引用了未定义的规则集: ${providerName}`);
        if (target && !definedTargets.has(target)) errors.push(`规则目标策略不存在: ${target}`);
        const pdef = ruleProviders[providerName];
        if (pdef && pdef.behavior === 'ipcidr' && !parts.slice(3).some((x) => x.toLowerCase() === 'no-resolve')) {
          errors.push(`ipcidr 规则集 ${providerName} 缺少 no-resolve`);
        }
      } else if (type === 'MATCH') {
        const target = parts[1];
        if (target && !definedTargets.has(target)) errors.push(`MATCH 目标策略不存在: ${target}`);
      } else if (/^(AND|OR|NOT)$/i.test(type)) {
        const lastComma = rule.lastIndexOf(',');
        const target = lastComma !== -1 ? rule.slice(lastComma + 1).trim() : '';
        if (target && !definedTargets.has(target)) errors.push(`逻辑规则目标策略不存在: ${target}`);
        const subMatches = rule.matchAll(/\((IP-CIDR6?|GEOIP|IP-ASN),([^()]+)\)/gi);
        for (const sm of subMatches) {
          if (!sm[2].split(',').some((x) => x.trim().toLowerCase() === 'no-resolve')) {
            errors.push(`逻辑规则内 IP 子规则缺少 no-resolve: ${sm[0]}`);
          }
        }
      } else if (parts.length >= 3) {
        const target = parts[2];
        if (!definedTargets.has(target)) errors.push(`规则目标策略不存在: ${target}`);
        if (IP_RULE_TYPES.has(type) && !parts.slice(3).some((x) => x.toLowerCase() === 'no-resolve')) {
          errors.push(`IP 规则缺少 no-resolve: ${rule}`);
        }
      }
    }

    return {
      ok: errors.length === 0,
      errors,
      warnings,
    };
  }

  return {
    BUILTIN_POLICIES,
    REGION_RULES,
    parseYAML,
    yamlScalar,
    yamlQuote,
    detectRegion,
    parseProxyInput,
    compileFilterRegex,
    matchNodeByPatterns,
    leadingEmoji,
    stripLeadingEmoji,
    countryCodeOfFlag,
    resolveGroupEmoji,
    resolveGroupIconUrl,
    parseIniScheme,
    parseClashYamlScheme,
    parseRuleSchemeText,
    parseSupplementRule,
    sortSupplementRules,
    probeHost,
    normalizePolicyKey,
    createCatalogFlowForScheme,
    defaultNetworkSettings,
    buildEffectiveScheme,
    generateStashOutput,
    validateStashYaml,
    decodeBase64Utf8,
    encodeBase64Utf8,
  };
}));
