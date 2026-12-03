/*
 * DJ多多 配置响应净化脚本（Stash 原生纯 JS 实现，无 WASM / 外部依赖）
 * 说明：使用纯 ES6 实现的标准 FIPS-197 AES-128-CBC（PKCS#7）对配置密文解密，
 *       移除 ConfigList / Extra 节点内的 AdConfig 字段后重新加密写回。
 */
(() => {
  'use strict';

  const AES_KEY = Uint8Array.from([
    0xe4, 0xfd, 0x09, 0x4d, 0xfc, 0xae, 0x98, 0xf3,
    0x52, 0xdd, 0xf8, 0x1e, 0xe7, 0x60, 0xd8, 0x91,
  ]);
  const AES_IV = Uint8Array.from([
    0x93, 0x2e, 0xa4, 0x9c, 0xff, 0xf6, 0x83, 0x82,
    0xf0, 0x51, 0x6c, 0xcc, 0x63, 0xa5, 0x21, 0x23,
  ]);

  const DROP_HEADERS = new Set([
    'content-length',
    'content-encoding',
    'transfer-encoding',
    'connection',
    'etag',
    'digest',
    'content-md5',
  ]);

  const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const B64_LOOKUP = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_ALPHABET.length; i++) B64_LOOKUP[B64_ALPHABET.charCodeAt(i)] = i;

  function decodeBase64(input) {
    const clean = input.replace(/\s+/g, '');
    if (!clean || clean.length % 4 !== 0) throw new Error('Base64 长度非法');
    const pad = clean.endsWith('==') ? 2 : (clean.endsWith('=') ? 1 : 0);
    const out = new Uint8Array((clean.length / 4) * 3 - pad);
    let p = 0;
    for (let i = 0; i < clean.length; i += 4) {
      const c0 = clean.charCodeAt(i);
      const c1 = clean.charCodeAt(i + 1);
      const c2 = clean.charCodeAt(i + 2);
      const c3 = clean.charCodeAt(i + 3);
      const a = c0 < 128 ? B64_LOOKUP[c0] : -1;
      const b = c1 < 128 ? B64_LOOKUP[c1] : -1;
      const c = c2 === 61 ? 0 : (c2 < 128 ? B64_LOOKUP[c2] : -1);
      const d = c3 === 61 ? 0 : (c3 < 128 ? B64_LOOKUP[c3] : -1);
      if (a < 0 || b < 0 || c < 0 || d < 0) throw new Error('Base64 字符非法');
      const n = (a << 18) | (b << 12) | (c << 6) | d;
      out[p++] = (n >>> 16) & 0xff;
      if (c2 !== 61) out[p++] = (n >>> 8) & 0xff;
      if (c3 !== 61) out[p++] = n & 0xff;
    }
    return out;
  }

  function encodeBase64(bytes) {
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 3) {
      const b0 = bytes[i];
      const hasB1 = i + 1 < bytes.length;
      const hasB2 = i + 2 < bytes.length;
      const b1 = hasB1 ? bytes[i + 1] : 0;
      const b2 = hasB2 ? bytes[i + 2] : 0;
      const n = (b0 << 16) | (b1 << 8) | b2;
      chunks.push(
        B64_ALPHABET[(n >>> 18) & 0x3f] +
        B64_ALPHABET[(n >>> 12) & 0x3f] +
        (hasB1 ? B64_ALPHABET[(n >>> 6) & 0x3f] : '=') +
        (hasB2 ? B64_ALPHABET[n & 0x3f] : '=')
      );
    }
    return chunks.join('');
  }

  function encodeUtf8(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let cp = str.charCodeAt(i);
      if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
        const lo = str.charCodeAt(i + 1);
        if (lo >= 0xdc00 && lo <= 0xdfff) {
          cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
          i++;
        }
      }
      if (cp < 0x80) {
        out.push(cp);
      } else if (cp < 0x800) {
        out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      } else if (cp < 0x10000) {
        out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      }
    }
    return Uint8Array.from(out);
  }

  function decodeUtf8(bytes) {
    const chars = [];
    for (let i = 0; i < bytes.length;) {
      const b0 = bytes[i++];
      if (b0 < 0x80) {
        chars.push(String.fromCharCode(b0));
      } else if ((b0 & 0xe0) === 0xc0) {
        if (i >= bytes.length) throw new Error('UTF-8 序列截断');
        const b1 = bytes[i++];
        if ((b1 & 0xc0) !== 0x80) throw new Error('UTF-8 续字节非法');
        chars.push(String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f)));
      } else if ((b0 & 0xf0) === 0xe0) {
        if (i + 1 >= bytes.length) throw new Error('UTF-8 序列截断');
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) throw new Error('UTF-8 续字节非法');
        chars.push(String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f)));
      } else if ((b0 & 0xf8) === 0xf0) {
        if (i + 2 >= bytes.length) throw new Error('UTF-8 序列截断');
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        const b3 = bytes[i++];
        if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) {
          throw new Error('UTF-8 续字节非法');
        }
        const cp = (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
        chars.push(String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)));
      } else {
        throw new Error('UTF-8 首字节非法');
      }
    }
    return chars.join('');
  }

  // 生成 FIPS-197 AES S-Box、逆 S-Box 与 GF(2^8) 乘法辅助函数
  const SBOX = new Uint8Array(256);
  const INV_SBOX = new Uint8Array(256);
  (() => {
    const rotl8 = (x, s) => ((x << s) | (x >>> (8 - s))) & 0xff;
    let p = 1;
    let q = 1;
    do {
      p = p ^ (p << 1) ^ (p & 0x80 ? 0x1b : 0);
      p &= 0xff;
      q ^= (q << 1);
      q ^= (q << 2);
      q ^= (q << 4);
      if (q & 0x80) q ^= 0x09;
      q &= 0xff;
      const xformed = q ^ rotl8(q, 1) ^ rotl8(q, 2) ^ rotl8(q, 3) ^ rotl8(q, 4) ^ 0x63;
      SBOX[p] = xformed;
      INV_SBOX[xformed] = p;
    } while (p !== 1);
    SBOX[0] = 0x63;
    INV_SBOX[0x63] = 0;
  })();

  function xtime(x) {
    return ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff;
  }

  function gfMul(a, b) {
    let res = 0;
    let x = a;
    let y = b;
    for (let i = 0; i < 8; i++) {
      if (y & 1) res ^= x;
      x = xtime(x);
      y >>>= 1;
    }
    return res;
  }

  function expandKey128(key) {
    const rk = new Uint8Array(176);
    rk.set(key);
    let rcon = 1;
    for (let offset = 16; offset < 176; offset += 4) {
      let t0 = rk[offset - 4];
      let t1 = rk[offset - 3];
      let t2 = rk[offset - 2];
      let t3 = rk[offset - 1];
      if (offset % 16 === 0) {
        const tmp = t0;
        t0 = SBOX[t1] ^ rcon;
        t1 = SBOX[t2];
        t2 = SBOX[t3];
        t3 = SBOX[tmp];
        rcon = xtime(rcon);
      }
      rk[offset] = rk[offset - 16] ^ t0;
      rk[offset + 1] = rk[offset - 15] ^ t1;
      rk[offset + 2] = rk[offset - 14] ^ t2;
      rk[offset + 3] = rk[offset - 13] ^ t3;
    }
    return rk;
  }

  function addRoundKey(state, rk, round) {
    const base = round * 16;
    for (let i = 0; i < 16; i++) state[i] ^= rk[base + i];
  }

  function encryptBlock(block, rk) {
    const s = Uint8Array.from(block);
    addRoundKey(s, rk, 0);
    for (let r = 1; r <= 10; r++) {
      for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
      // ShiftRows
      let t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
      t = s[2]; s[2] = s[10]; s[10] = t;
      t = s[6]; s[6] = s[14]; s[14] = t;
      t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
      if (r < 10) {
        for (let c = 0; c < 4; c++) {
          const i = c * 4;
          const a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
          const mix = a0 ^ a1 ^ a2 ^ a3;
          s[i] = a0 ^ mix ^ xtime(a0 ^ a1);
          s[i + 1] = a1 ^ mix ^ xtime(a1 ^ a2);
          s[i + 2] = a2 ^ mix ^ xtime(a2 ^ a3);
          s[i + 3] = a3 ^ mix ^ xtime(a3 ^ a0);
        }
      }
      addRoundKey(s, rk, r);
    }
    return s;
  }

  function decryptBlock(block, rk) {
    const s = Uint8Array.from(block);
    addRoundKey(s, rk, 10);
    for (let r = 9; r >= 0; r--) {
      // InvShiftRows
      let t = s[13]; s[13] = s[9]; s[9] = s[5]; s[5] = s[1]; s[1] = t;
      t = s[2]; s[2] = s[10]; s[10] = t;
      t = s[6]; s[6] = s[14]; s[14] = t;
      t = s[3]; s[3] = s[7]; s[7] = s[11]; s[11] = s[15]; s[15] = t;
      for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]];
      addRoundKey(s, rk, r);
      if (r > 0) {
        for (let c = 0; c < 4; c++) {
          const i = c * 4;
          const a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
          s[i] = gfMul(a0, 14) ^ gfMul(a1, 11) ^ gfMul(a2, 13) ^ gfMul(a3, 9);
          s[i + 1] = gfMul(a0, 9) ^ gfMul(a1, 14) ^ gfMul(a2, 11) ^ gfMul(a3, 13);
          s[i + 2] = gfMul(a0, 13) ^ gfMul(a1, 9) ^ gfMul(a2, 14) ^ gfMul(a3, 11);
          s[i + 3] = gfMul(a0, 11) ^ gfMul(a1, 13) ^ gfMul(a2, 9) ^ gfMul(a3, 14);
        }
      }
    }
    return s;
  }

  const ROUND_KEYS = expandKey128(AES_KEY);

  function decryptCbc(cipherBytes) {
    if (cipherBytes.length === 0 || cipherBytes.length % 16 !== 0) {
      throw new Error('密文块长度非法');
    }
    const plain = new Uint8Array(cipherBytes.length);
    let prev = AES_IV;
    for (let off = 0; off < cipherBytes.length; off += 16) {
      const blk = cipherBytes.subarray(off, off + 16);
      const dec = decryptBlock(blk, ROUND_KEYS);
      for (let j = 0; j < 16; j++) plain[off + j] = dec[j] ^ prev[j];
      prev = blk;
    }
    const pad = plain[plain.length - 1];
    if (pad < 1 || pad > 16) throw new Error('PKCS#7 填充值非法');
    for (let i = plain.length - pad; i < plain.length; i++) {
      if (plain[i] !== pad) throw new Error('PKCS#7 填充校验失败');
    }
    return plain.subarray(0, plain.length - pad);
  }

  function encryptCbc(plainBytes) {
    const pad = 16 - (plainBytes.length % 16);
    const padded = new Uint8Array(plainBytes.length + pad);
    padded.set(plainBytes);
    padded.fill(pad, plainBytes.length);
    const cipher = new Uint8Array(padded.length);
    let prev = AES_IV;
    for (let off = 0; off < padded.length; off += 16) {
      const xored = new Uint8Array(16);
      for (let j = 0; j < 16; j++) xored[j] = padded[off + j] ^ prev[j];
      const enc = encryptBlock(xored, ROUND_KEYS);
      cipher.set(enc, off);
      prev = enc;
    }
    return cipher;
  }

  function isPlainObject(val) {
    return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
  }

  function stripKeyFromField(root, fieldName, keyToRemove) {
    const val = root[fieldName];
    if (isPlainObject(val)) {
      if (!Object.prototype.hasOwnProperty.call(val, keyToRemove)) return false;
      delete val[keyToRemove];
      return true;
    }
    if (typeof val === 'string') {
      try {
        const inner = JSON.parse(val);
        if (isPlainObject(inner) && Object.prototype.hasOwnProperty.call(inner, keyToRemove)) {
          delete inner[keyToRemove];
          root[fieldName] = JSON.stringify(inner);
          return true;
        }
      } catch (_) {
        return false;
      }
    }
    return false;
  }

  function parseOptions(raw) {
    const opts = { stripConfig: true, stripExtra: true };
    if (typeof raw !== 'string' || !raw.trim()) return opts;
    try {
      const parsed = JSON.parse(raw);
      if (isPlainObject(parsed)) {
        if (typeof parsed.stripConfig === 'boolean') opts.stripConfig = parsed.stripConfig;
        if (typeof parsed.stripExtra === 'boolean') opts.stripExtra = parsed.stripExtra;
      }
    } catch (_) {
      // 忽略异常参数格式，保留默认选项
    }
    return opts;
  }

  function cleanHeaders(rawHeaders) {
    if (!rawHeaders || typeof rawHeaders !== 'object') return {};
    const out = {};
    for (const [k, v] of Object.entries(rawHeaders)) {
      if (!DROP_HEADERS.has(k.toLowerCase())) out[k] = v;
    }
    return out;
  }

  function main() {
    if (typeof $response === 'undefined' || !$response || typeof $response.body !== 'string') {
      return $done({});
    }
    const opts = parseOptions(typeof $argument === 'string' ? $argument : '');
    if (!opts.stripConfig && !opts.stripExtra) return $done({});

    try {
      const plainBytes = decryptCbc(decodeBase64($response.body));
      const doc = JSON.parse(decodeUtf8(plainBytes));
      if (!isPlainObject(doc)) return $done({});

      let modified = false;
      if (opts.stripConfig && stripKeyFromField(doc, 'ConfigList', 'AdConfig')) modified = true;
      if (opts.stripExtra && stripKeyFromField(doc, 'Extra', 'AdConfig')) modified = true;
      if (!modified) return $done({});

      const nextBody = encodeBase64(encryptCbc(encodeUtf8(JSON.stringify(doc))));
      return $done({ body: nextBody, headers: cleanHeaders($response.headers) });
    } catch (err) {
      console.log('[DjDuoDuo] 跳过处理: ' + (err && err.message ? err.message : String(err)));
      return $done({});
    }
  }

  main();
})();
