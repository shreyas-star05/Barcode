// Small helpers shared by the engine.

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const round1 = (v) => Math.round(v * 10) / 10;
export const isNum = (v) => typeof v === "number" && Number.isFinite(v);
export const has = (v) => isNum(v);

/** Lower-case, strip accents and punctuation, collapse spaces. */
export function norm(s) {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[^a-z0-9ऀ-ॿ%.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parses "12.5", "12,5", "< 0.5", "NIL", "O.5" (OCR) into a number, or null. */
export function parseNumber(raw) {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  if (/^(nil|none|n\/?a|-+|—)$/i.test(s)) return /^nil|none$/i.test(s) ? 0 : null;
  s = s.replace(/[Oo](?=[.,]?\d)/g, "0").replace(/(?<=\d)[Oo]/g, "0").replace(/(?<=\d)[lI]/g, "1");
  const m = s.match(/(<|less than)?\s*(\d+(?:[.,]\d+)?)/i);
  if (!m) return null;
  const v = parseFloat(m[2].replace(",", "."));
  return Number.isFinite(v) ? v : null;
}

export function fmt(v, digits = 1) {
  if (!isNum(v)) return "–";
  const r = Math.round(v * 10 ** digits) / 10 ** digits;
  return String(r);
}

/** Linear interpolation through sorted [x, y] points, flat outside. */
export function interp(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return points[points.length - 1][1];
}

export function uniq(arr) {
  return [...new Set(arr)];
}
