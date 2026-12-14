// NOVA processing groups, worked out from the ingredient list the way Open Food Facts does it:
// 1 unprocessed or minimally processed, 2 culinary ingredient, 3 processed, 4 ultra-processed.

import { NOVA4_INGREDIENTS, NOVA3_INGREDIENTS, NOVA4_ADDITIVE_CLASSES, NOVA3_ADDITIVES, NOVA2_SINGLE } from "./lexicon.js";
import { norm, uniq } from "./util.js";

const NOVA4_CODE_RANGES = [
  [100, 182], [322, 329], [400, 495], [551, 551], [620, 650], [900, 907], [938, 943], [950, 969], [1104, 1104],
  [1400, 1452], [1505, 1505], [1521, 1521], [290, 290],
];

function codeIsNova4(code) {
  const n = parseInt(String(code).replace(/\D.*$/, ""), 10);
  if (!Number.isFinite(n)) return false;
  return NOVA4_CODE_RANGES.some(([a, b]) => n >= a && n <= b);
}

// Open Food Facts' NOVA rules also use the product's category: a culinary ingredient (oil, sugar, honey,
// vinegar...) is group 2, and these categories are at least group 3 even if the list doesn't say why.
const CAT2 = new Set(["en:fats", "en:salts", "en:vinegars", "en:sugars", "en:honeys", "en:maple-syrups", "en:starches", "en:baking-powders"]);
const CAT3 = new Set(["en:salty-snacks", "en:sugary-snacks", "en:chocolates", "en:candies", "en:sodas", "en:ice-creams", "en:cheeses",
  "en:prepared-meats", "en:meals", "en:alcoholic-beverages", "en:wines", "en:beers", "en:tofu", "en:sausages", "en:baby-milks"]);
const NOVA3_CLASSES = new Set(["preservative", "anti-caking-agent", "raising-agent"]);

/** Share of the list (0..1) the engine understood: known foods, additive numbers or additive classes. */
export function recognised(parsed) {
  const real = (parsed?.flat || []).filter((i) => !i.statement);
  if (!real.length) return 0;
  return real.filter((i) => (i.category && i.category !== "other") || (i.codes && i.codes.length) || i.cls).length / real.length;
}

/**
 * parsed: result of parseIngredients(). opts: { kind, categories (Open Food Facts tags), offNova }.
 * Returns { group, markers, known, source }.
 */
export function nova(parsed, opts = {}) {
  const cats = new Set(opts.categories || []);
  const offNova = [1, 2, 3, 4].includes(opts.offNova) ? opts.offNova : null;
  if (!parsed || !parsed.flat || parsed.flat.length === 0) {
    if (offNova) return { group: offNova, markers: [], known: true, source: "off" };
    return { group: null, markers: [], known: false };
  }
  // A list we mostly couldn't read (another language, a garbled photo): use Open Food Facts' group if there is one.
  if (recognised(parsed) < 0.5 && offNova) return { group: offNova, markers: [], known: true, source: "off" };
  const markers4 = [];
  const markers3 = [];
  const hasFlavourAdditive = (parsed.additives || []).some((a) => /flavour/.test(a.code));
  const markerCode = (c) => codeIsNova4(c) || NOVA3_ADDITIVES.has(c);
  for (const it of parsed.flat) {
    if (it.codes && it.codes.length) {
      // "Thickener (508)": the class word counts when the number itself isn't a marker (as Open Food Facts does).
      if (it.cls && !it.codes.some(markerCode)) {
        if (NOVA4_ADDITIVE_CLASSES.has(it.cls)) markers4.push(`${it.name} (${it.codes.join(", ")})`);
        else if (NOVA3_CLASSES.has(it.cls)) markers3.push(`${it.name} (${it.codes.join(", ")})`);
      }
      continue; // the numbers themselves are checked below
    }
    if (it.cls) {
      // A class word with no number, e.g. "Emulsifier" or "Permitted synthetic colours".
      if (NOVA4_ADDITIVE_CLASSES.has(it.cls)) markers4.push(it.name);
      else if (NOVA3_CLASSES.has(it.cls)) markers3.push(it.name);
      continue;
    }
    const t = " " + norm([it.name, ...(it.notes || [])].join(" ")) + " ";
    if (/flavou?r|essence/.test(t) && hasFlavourAdditive) continue; // counted once, as the flavour additive
    if (NOVA4_INGREDIENTS.test(t)) markers4.push(it.name);
    else if (NOVA3_INGREDIENTS.test(t)) markers3.push(it.name);
  }
  // Additive numbers: Open Food Facts' list of ultra-processing markers (colours, emulsifiers and thickeners,
  // flavour enhancers, sweeteners, glazing agents, modified starches...).
  for (const a of parsed.additives || []) {
    const name = a.info ? a.info.n : a.code;
    const label = /^[0-9]/.test(a.code) ? `${name} (${a.code})` : name;
    if (/flavour/.test(a.code)) markers4.push(label);
    else if (a.code === "synthetic-colour") markers4.push(label);
    else if (NOVA3_ADDITIVES.has(a.code)) markers3.push(label);
    else if (codeIsNova4(a.code)) markers4.push(label);
    else if (a.info && (a.info.c || []).includes("preservative")) markers3.push(label);
  }
  const m4 = uniq(markers4);
  const m3 = uniq(markers3);
  let group = 1;
  if (m4.length) group = 4;
  else if (m3.length) group = 3;
  // A culinary ingredient sold on its own (oil, ghee, sugar, salt, honey) is group 2.
  const real = parsed.flat.filter((i) => !i.statement);
  const mainIsCulinary = real.length > 0 && NOVA2_SINGLE.test(" " + norm(real[0].name) + " ");
  if (group <= 3 && real.length === 1 && mainIsCulinary) group = 2;
  // An oil or ghee with one helper (e.g. an antioxidant) is still a culinary ingredient.
  if (group === 3 && opts.kind === "fat" && mainIsCulinary && real.length <= 2 && m3.length <= 1) group = 2;
  // Category rules, as Open Food Facts applies them.
  if (group < 4 && [...cats].some((c) => CAT2.has(c))) group = 2;
  else if (group < 3 && [...cats].some((c) => CAT3.has(c))) group = 3;
  return { group, markers: group === 4 ? m4 : group === 3 ? m3 : [], known: true, count4: m4.length, source: "ingredients" };
}
