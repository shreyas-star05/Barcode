// Talks to the Android side (MainActivity.Bridge) as window.BarcodeNative. Replies come back as events
// through window.Barcode.onNative(type, json), matched by request id.

const pending = new Map();
let seq = 0;
const listeners = {};

function bridge() {
  return window.BarcodeNative || null;
}

function call(method, args, timeoutMs) {
  const b = bridge();
  return new Promise((resolve) => {
    if (!b || typeof b[method] !== "function") {
      resolve({ ok: false, error: "unavailable" });
      return;
    }
    const id = `r${++seq}`;
    let timer = null;
    if (timeoutMs) timer = setTimeout(() => {
      pending.delete(id);
      resolve({ ok: false, error: "timeout" });
    }, timeoutMs);
    pending.set(id, (data) => {
      if (timer) clearTimeout(timer);
      resolve(data);
    });
    try {
      b[method](id, ...args);
    } catch (e) {
      pending.delete(id);
      if (timer) clearTimeout(timer);
      resolve({ ok: false, error: String(e && e.message ? e.message : e) });
    }
  });
}

export function onNative(type, json) {
  let data = {};
  try {
    data = typeof json === "string" ? JSON.parse(json) : json || {};
  } catch (e) {
    data = { raw: json };
  }
  if (data.reqId && pending.has(data.reqId)) {
    const fn = pending.get(data.reqId);
    if (!data.partial) pending.delete(data.reqId);
    fn(data);
    return;
  }
  for (const fn of listeners[type] || []) {
    try {
      fn(data);
    } catch (e) {
      console.error(e);
    }
  }
}

export function on(type, fn) {
  (listeners[type] = listeners[type] || []).push(fn);
}

export const Native = {
  get available() {
    return !!bridge();
  },
  ready() {
    const b = bridge();
    if (!b) return { inApp: false };
    try {
      return JSON.parse(b.ready());
    } catch (e) {
      return { inApp: true };
    }
  },
  scan: () => call("scanBarcode", []),
  /** source: "camera" | "gallery"; engines: "mlkit" | "mirage" | "both" */
  capture: (source, engines) => call("captureText", [source, engines]),
  getJson: async (url) => {
    const r = await call("fetchText", [url], 25000);
    if (!r.ok) return r;
    try {
      return { ok: true, status: r.status, json: JSON.parse(r.body) };
    } catch (e) {
      return { ok: false, status: r.status, error: "bad json" };
    }
  },
  shareText(text, target = "chooser") {
    const b = bridge();
    if (b) return b.shareText(text, target);
    if (navigator.share) navigator.share({ text }).catch(() => {});
    return "web";
  },
  shareImage(dataUrl, text) {
    const b = bridge();
    if (b) return b.shareImage(dataUrl, text || "");
    return "web";
  },
  openUrl(url) {
    const b = bridge();
    if (b) return b.openUrl(url);
    window.open(url, "_blank", "noopener");
    return true;
  },
  haptic() {
    try {
      bridge()?.haptic();
    } catch (e) {
      /* ignore */
    }
  },
  mirageStatus() {
    const b = bridge();
    if (!b || !b.mirageStatus) return { supported: false, installed: false, reason: "web" };
    try {
      return JSON.parse(b.mirageStatus());
    } catch (e) {
      return { supported: false, installed: false };
    }
  },
  mirageDownload: () => call("mirageDownload", []),
  mirageRemove() {
    try {
      return bridge()?.mirageRemove?.();
    } catch (e) {
      return false;
    }
  },
  log(msg) {
    try {
      bridge()?.log(String(msg));
    } catch (e) {
      /* ignore */
    }
  },
};
