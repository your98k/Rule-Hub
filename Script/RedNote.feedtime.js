// 原始链接：https://raw.githubusercontent.com/meichiny/rednote-feed-time/rewrite-rule/modules/shadowrocket/rednote-feed-time.js
// 已适配 Stash：通过 $argument 读取 rednote_feedtime 开关，关闭时直接放行

(() => {
  function toBool(val) {
    if (val === true || val === 1) return true;
    if (typeof val === "string") {
      return /^(?:true|1|yes|on)$/i.test(val.trim());
    }
    return false;
  }

  function isEnabled() {
    if (typeof $argument === "undefined" || $argument === null) return false;
    if (typeof $argument === "boolean" || typeof $argument === "number") {
      return toBool($argument);
    }
    if (typeof $argument === "object") {
      return toBool($argument.rednote_feedtime);
    }
    if (typeof $argument === "string") {
      const raw = $argument.trim();
      if (!raw) return false;
      if (raw.startsWith("{")) {
        try {
          const parsed = JSON.parse(raw);
          return parsed && typeof parsed === "object"
            ? toBool(parsed.rednote_feedtime)
            : false;
        } catch {
          return false;
        }
      }
      const match = raw.match(/(?:^|[&;,\s])rednote_feedtime\s*=\s*([^&;,\s]+)/i);
      if (match) return toBool(match[1]);
      return toBool(raw);
    }
    return false;
  }

  if (!isEnabled()) {
    $done({});
    return;
  }

  const body = typeof $response !== "undefined" && $response ? $response.body : "";
  if (typeof body !== "string" || !body) {
    $done({});
    return;
  }

  let obj;
  try {
    obj = JSON.parse(body);
  } catch {
    $done({});
    return;
  }

  const now = new Date();
  const thisYear = now.getFullYear();

  function decodeTimestamp(noteId) {
    const hex = noteId.slice(0, 8);
    return new Date(parseInt(hex, 16) * 1000);
  }

  function formatTime(d) {
    const pad = (n) => String(n).padStart(2, "0");

    if (d.getFullYear() === thisYear) {
      return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function hasPrefix(str) {
    return /^\d{2}-\d{2} \d{2}:\d{2}(丨.*)?$/.test(str) ||
           /^\d{4}-\d{2}-\d{2}(丨.*)?$/.test(str);
  }

  function processItem(item) {
    if (item?.model_type !== "note") return false;
    if (!item?.id || !/^[a-f0-9]{24}$/i.test(item.id)) return false;

    let modified = false;
    try {
      const d = decodeTimestamp(item.id);
      if (isNaN(d.getTime())) return false;

      const time = formatTime(d);

      for (const field of ["display_title", "title", "name"]) {
        if (item[field] === undefined || item[field] === null) continue;

        const title = String(item[field]).trim();

        if (hasPrefix(title)) continue;

        const nextTitle = title ? `${time}丨${title}` : time;
        if (item[field] !== nextTitle) {
          item[field] = nextTitle;
          modified = true;
        }
      }
    } catch {
      // skip
    }
    return modified;
  }

  let changed = false;
  if (Array.isArray(obj?.data)) {
    for (const item of obj.data) {
      if (processItem(item)) changed = true;
    }
  }

  if (!changed) {
    $done({});
    return;
  }

  const srcHeaders = $response && $response.headers;
  if (srcHeaders && typeof srcHeaders === "object" && Object.keys(srcHeaders).length > 0) {
    const dropHeaders = new Set([
      "content-length",
      "content-encoding",
      "transfer-encoding",
      "connection",
      "keep-alive",
      "etag",
      "digest",
      "content-md5",
    ]);
    const outHeaders = {};
    for (const key of Object.keys(srcHeaders)) {
      if (!dropHeaders.has(key.toLowerCase())) {
        outHeaders[key] = srcHeaders[key];
      }
    }
    $done({ body: JSON.stringify(obj), headers: outHeaders });
    return;
  }

  $done({ body: JSON.stringify(obj) });
})();
