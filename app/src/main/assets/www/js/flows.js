// The app's logic without the screens: looking products up, scoring, saving, alternatives,
// and turning OCR output into fields.

import { analyze, fromOff, offUsable, OFF_FIELDS, OFF_SEARCH_FIELDS, readNutrition, readIngredients, readClaims, readServing, parseIngredients, ENGINE_VERSION } from "./engine/index.js";
import { Native } from "./native.js";
import { Store } from "./store.js";

const OFF = "https://world.openfoodfacts.org";

export function cleanBarcode(s) {
  return String(s || "").replace(/\D/g, "");
}

export function validBarcode(code) {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  // GS1 check digit
  const digits = code.split("").map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((a, d, i) => a + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Open Food Facts is sometimes busy (HTTP 503) or the network blips: try again a couple of times. */
async function getJsonRetry(url, tries = 3) {
  let r;
  for (let i = 0; i < tries; i++) {
    r = await Native.getJson(url);
    if (r.ok && !(r.status >= 500)) return r;
    if (r.status >= 400 && r.status < 500 && r.status !== 429) return r;
    if (i < tries - 1) await new Promise((res) => setTimeout(res, 1200 * (i + 1)));
  }
  return r;
}

/** Looks a barcode up in Open Food Facts. Returns { status: "found"|"partial"|"missing"|"offline", product }. */
export async function lookup(code) {
  const r = await getJsonRetry(`${OFF}/api/v2/product/${code}.json?fields=${OFF_FIELDS}`);
  if (!r.ok) {
    if (r.status === 404) return { status: "missing", product: null };
    return { status: "offline", product: null, error: r.error || r.status };
  }
  const j = r.json || {};
  if (j.status !== 1 || !j.product) return { status: "missing", product: null };
  const product = fromOff(j.product);
  product.barcode = product.barcode || code;
  return { status: offUsable(product) ? "found" : "partial", product };
}

export function productId(p) {
  return p.barcode ? `b${p.barcode}` : p.id || `l${Date.now()}`;
}

export function score(product) {
  return analyze(product, Store.activeProfile());
}

export function saveScored(product, a) {
  const id = productId(product);
  product.id = id;
  Store.saveProduct({ id, product, summary: a.status === "ok" ? { score: a.score, verdict: a.verdict, verdictKey: a.verdictKey, v: ENGINE_VERSION } : null });
  if (Store.settings().shopMode && a.status === "ok") Store.addToBasket(id);
  return id;
}

/** Better-scoring products in the same Open Food Facts category, sold in India. */
export async function alternatives(product, current) {
  if (!product.category) return { ok: false, reason: "no-category" };
  const url = `${OFF}/api/v2/search?categories_tags=${encodeURIComponent(product.category)}&countries_tags=en:india&fields=${OFF_SEARCH_FIELDS}&page_size=50&sort_by=unique_scans_n`;
  const r = await getJsonRetry(url);
  if (!r.ok) return { ok: false, reason: "offline" };
  const out = [];
  for (const p of r.json.products || []) {
    if (!p.code || p.code === product.barcode) continue;
    const prod = fromOff(p);
    if (!offUsable(prod)) continue;
    const a = analyze(prod, null);
    if (a.status !== "ok") continue;
    if (a.score >= (current ?? 0) + 5) out.push({ product: prod, score: a.score, verdict: a.verdict, verdictKey: a.verdictKey });
  }
  out.sort((x, y) => y.score - x.score);
  return { ok: true, items: out.slice(0, 6) };
}

/** Mirage returns JSON; this turns its "text" entries into the same lines-and-words shape as ML Kit. */
export function mirageToOcr(json, w, h) {
  const lines = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const text = typeof node.text === "string" ? node.text : typeof node.value === "string" && (node.bbox || node.box) ? node.value : null;
    const bb = node.bbox || node.box || node.rect || node.bounds;
    if (text && Array.isArray(bb) && bb.length >= 4) {
      let [x0, y0, x1, y1] = bb.map(Number);
      if (x1 <= 1.0001 && y1 <= 1.0001) {
        x0 *= w; x1 *= w; y0 *= h; y1 *= h;
      }
      if (x1 < x0) [x0, x1] = [x1, x0];
      if (y1 < y0) [y0, y1] = [y1, y0];
      lines.push({ text, box: [x0, y0, x1, y1], words: [] });
      return;
    }
    if (text && !bb) lines.push({ text, box: [0, lines.length * 20, w || 1000, lines.length * 20 + 18], words: [] });
    for (const v of Object.values(node)) if (v && typeof v === "object") visit(v);
  };
  visit(json && (json.text || json.ocr || json));
  lines.sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
  return { engine: "mirage", text: lines.map((l) => l.text).join("\n"), blocks: [{ lines }] };
}

/** Reads one OCR result into whatever the photo shows: a nutrition table, an ingredient list, claims. */
export function readPhoto(ocr) {
  const nut = readNutrition(ocr);
  const ing = readIngredients(ocr);
  const claims = readClaims(ocr);
  return {
    n: nut.n,
    nutritionFound: Object.keys(nut.n).length,
    header: nut.header,
    unit: nut.unit,
    serving: nut.serving || readServing(ocr.text || ""),
    ingredients: ing.found ? ing.text : "",
    claims: claims.claims,
    claimsText: claims.text,
    fullText: ocr.text || "",
    found: nut.found,
  };
}

/** Merges what several photos found. Later photos fill gaps; they don't overwrite. */
export function mergeReads(reads) {
  const out = { n: {}, ingredients: "", claims: [], claimsText: "", unit: null, serving: null, how: {} };
  for (const r of reads) {
    for (const [k, v] of Object.entries(r.n || {})) {
      if (out.n[k] == null) {
        out.n[k] = v;
        out.how[k] = r.found?.[k]?.how || "";
      }
    }
    if (!out.ingredients && r.ingredients) out.ingredients = r.ingredients;
    out.claims = [...new Set([...out.claims, ...(r.claims || [])])];
    out.claimsText += " " + (r.claimsText || "");
    if (!out.unit && r.header) out.unit = r.unit;
    if (!out.serving && r.serving) out.serving = r.serving;
  }
  return out;
}

export function askClaudeText(product, a, profile) {
  const n = a.n || {};
  const per = a.per;
  const lines = [];
  lines.push("I scanned this packaged food in India with my Barcode app. Please give me a deeper, evidence-based review.");
  lines.push("");
  lines.push(`Product: ${[product.brand, product.name].filter(Boolean).join(" ") || "Unnamed product"}${product.quantity ? " (" + product.quantity + ")" : ""}${product.barcode ? ", barcode " + product.barcode : ""}`);
  const nut = [["Energy", n.energyKcal, "kcal"], ["Protein", n.protein, "g"], ["Carbs", n.carbs, "g"], ["Sugar", n.sugars, "g"], ["Added sugar", n.addedSugars, "g"], ["Fat", n.fat, "g"], ["Saturated fat", n.satFat, "g"], ["Trans fat", n.transFat, "g"], ["Fibre", n.fibre, "g"], ["Sodium", n.sodiumMg, "mg"]]
    .filter(([, v]) => v != null).map(([k, v, u]) => `${k} ${Math.round(v * 10) / 10} ${u}`).join(", ");
  lines.push(`Nutrition per ${per}: ${nut}`);
  if (product.ingredientsText) lines.push(`Ingredients: ${product.ingredientsText.replace(/\s+/g, " ").slice(0, 1500)}`);
  if (a.status === "ok") {
    lines.push("");
    lines.push(`My app's score: ${a.score}/100 (${a.verdict}). Nutrition ${Math.round(a.parts.nutrition.points)}/100 (Nutri-Score ${a.parts.nutrition.grade}), ingredients ${Math.round(a.parts.ingredients.points)}/100, processing NOVA ${a.parts.processing.nova ?? "unknown"}.`);
    if (a.top.bad.length) lines.push(`Main concerns: ${a.top.bad.map((r) => r.text).join("; ")}.`);
    if (a.warnings.length) lines.push(`FSSAI proposed warnings: ${a.warnings.map((w) => w.label).join(", ")}.`);
  }
  if (profile && (profile.goals?.length || profile.allergies?.length || profile.diet)) {
    lines.push(`About me: goals ${profile.goals?.join(", ") || "none"}; allergies ${profile.allergies?.join(", ") || "none"}; diet ${profile.diet || "any"}.`);
  }
  lines.push("");
  lines.push("Questions: Is the score fair? How often is it OK to eat this, and in what portion? Which healthier Indian alternatives should I look for?");
  return lines.join("\n");
}

export { parseIngredients };
