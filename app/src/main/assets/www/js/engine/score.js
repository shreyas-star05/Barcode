// Puts it all together: the 0-100 score, its three parts, the caps, and the reasons behind each.

import { CONFIG, ENGINE_VERSION } from "./config.js";
import { parseIngredients } from "./ingredients.js";
import { nutriScore, nutritionPoints, slopeAt, nextLowerThreshold } from "./nutriscore.js";
import { nova, recognised } from "./nova.js";
import { fssaiWarnings, checkClaims, detectClaims, energyDense, estimateAdded } from "./india.js";
import { personalFlags } from "./personal.js";
import { sanityChecks, confidence, repairNutrition } from "./checks.js";
import { FVL_CATEGORIES, NOT_FVL } from "./lexicon.js";
import { clamp, has, fmt, norm, round1 } from "./util.js";

const CAT_TEXT = {
  whole_grain: ["Whole grains", "good"], legume: ["Pulses and legumes", "good"], nut_seed: ["Nuts and seeds", "good"],
  fruit_veg: ["Fruit and vegetables", "good"], dairy: ["Milk and dairy", "good"], culture: ["Live cultures", "good"],
  sugar: ["Sugar and syrups", "bad"], refined_flour: ["Refined flour (maida)", "bad"], refined_grain: ["Refined grains", "bad"],
  refined_starch: ["Refined starch", "bad"], hydrogenated: ["Hydrogenated fat (trans fat source)", "bad"],
  interesterified: ["Interesterified fat", "bad"], palm: ["Palm oil", "bad"], veg_fat: ["Vegetable fat", "bad"],
  refined_oil: ["Refined oil", "bad"], salt: ["Salt", "bad"], protein_isolate: ["Protein isolates", "bad"],
};

/** Food, drink, water, fat (oils, ghee, nuts, seeds) or cheese, from what we know. */
export function inferKind(p) {
  if (p.kind) return p.kind;
  const cats = (p.categories || []).join(" ");
  const name = norm(p.name || "");
  if (/en:waters\b|en:mineral-waters|en:spring-waters/.test(cats) || /\b(packaged drinking|mineral) water\b/.test(name)) return "water";
  if (/en:cheeses|en:paneer/.test(cats) || /\b(cheese|paneer)\b/.test(name)) return "cheese";
  if (/en:(fats|vegetable-oils|butters|ghee|margarines|nuts|seeds|nut-butters|peanut-butters|oilseed)/.test(cats) ||
      /\b(oil|ghee|vanaspati|butter|peanuts?|almonds?|cashews?|walnuts?|pistachios?|nuts|seeds|makhana)\b/.test(name) && !/\b(biscuit|cookie|cake|chips|bhujia|namkeen|bar)\b/.test(name)) return "fat";
  if (/en:(beverages|drinks|milks|plant-based-milks|juices|sodas|energy-drinks|teas|coffees)\b/.test(cats) && !/en:(milk-powders|dried|instant)/.test(cats)) return "drink";
  if (p.unit === "ml" || /\b(drink|juice|cola|soda|beverage|shake|lassi|buttermilk|chaas|smoothie|nectar|squash|sharbat|sherbet|energy drink|soft drink|milk)\b/.test(name) && !/\b(powder|biscuit|chocolate bar|cake)\b/.test(name)) return "drink";
  return "food";
}

function verdictFor(score) {
  return CONFIG.bands.find((b) => score >= b.min) || CONFIG.bands[CONFIG.bands.length - 1];
}

function level(points, max) {
  const r = max ? points / max : 0;
  return r >= 0.66 ? "very high" : r >= 0.33 ? "high" : "some";
}

const NUTRIENT_TEXT = {
  energy: (v, per) => `${fmt(v / 4.184, 0)} kcal per ${per}`,
  energy_from_saturated_fat: (v, per) => `${fmt(v / 4.184, 0)} kcal from saturated fat per ${per}`,
  sugars: (v, per) => `${fmt(v)} g sugar per ${per}`,
  saturated_fat: (v, per) => `${fmt(v)} g saturated fat per ${per}`,
  saturated_fat_ratio: (v) => `${fmt(v, 0)}% of the fat is saturated`,
  salt: (v, per) => `${fmt(v, 2)} g salt per ${per}`,
  non_nutritive_sweeteners: () => "Contains artificial sweeteners",
  proteins: (v, per) => `${fmt(v)} g protein per ${per}`,
  fiber: (v, per) => `${fmt(v)} g fibre per ${per}`,
  fruits_vegetables_legumes: (v) => `About ${fmt(v, 0)}% fruit, vegetables and legumes`,
};

/**
 * product: { name, brand, kind?, unit ("g"|"ml"), n: {energyKcal, fat, satFat, transFat, carbs, sugars,
 *   addedSugars, fibre, protein, sodiumMg}, ingredientsText, claimsText, claims: [], categories: [], fvl?,
 *   serving: {size, unit}, source: "off"|"label"|"manual", confirmed, offComplete }
 * profile: { goals: [], allergies: [], diet }
 */
export function analyze(product, profile = null) {
  const kind = inferKind(product);
  const liquid = kind === "drink" || kind === "water";
  const per = liquid ? "100 ml" : "100 g";
  const n = normalizeNutrition(product.n || {});
  const parsed = product.ingredientsText ? parseIngredients(product.ingredientsText) : null;
  const hasIngredients = !!(parsed && parsed.flat.length);
  const W = CONFIG.weights;
  // Obvious unit slips in the data (salt in mg typed as g, kJ typed as kcal) are fixed first, and listed.
  const fixes = repairNutrition(n, parsed, liquid);

  // ---------- Enough data? ----------
  const core = ["energyKcal", "sugars", "satFat", "sodiumMg", "fat", "protein"].filter((k) => has(n[k])).length;
  if (core < 3) {
    return { status: "incomplete", kind, n, parsed, version: ENGINE_VERSION, need: "nutrition",
      message: "Not enough nutrition information to score this product. Add the nutrition table from the pack." };
  }

  // ---------- Nutrition (Nutri-Score 2023, plus trans fat and carb:fibre) ----------
  let fvl = product.fvl;
  if (!has(fvl) && hasIngredients) {
    fvl = parsed.flat.filter((i) => FVL_CATEGORIES.has(i.category) && !NOT_FVL.test(" " + norm(i.name) + " ")).reduce((a, i) => a + (i.share || 0), 0);
  }
  const sweeteners = hasIngredients && parsed.additives.some((a) => a.info && a.info.nns);
  const isWater = kind === "water" && !sweeteners && !(has(n.sugars) && n.sugars > 0.5);
  const ns = nutriScore({ kind: isWater ? "water" : kind === "water" ? "drink" : kind, energyKcal: n.energyKcal, sugars: n.sugars,
    satFat: n.satFat, fat: n.fat, sodiumMg: n.sodiumMg, fibre: n.fibre, protein: n.protein, fvl, sweeteners,
    redMeat: product.redMeat });
  const nsKind = isWater ? "water" : kind === "water" ? "drink" : kind;
  let N = nutritionPoints(ns.score, nsKind);
  const slope = slopeAt(ns.score, nsKind);
  const nutritionItems = [];
  const wN = W.nutrition / 100;
  for (const c of ns.negative) {
    if (c.points > 0) nutritionItems.push({ type: "bad", key: c.id, text: NUTRIENT_TEXT[c.id](c.value, per), detail: `${level(c.points, c.max)} (${c.points} of ${c.max} Nutri-Score points)`, impact: -c.points * slope * wN });
  }
  for (const c of ns.positive) {
    if (c.points > 0) nutritionItems.push({ type: "good", key: c.id, text: NUTRIENT_TEXT[c.id](c.value, per), detail: `${c.points} of ${c.max} Nutri-Score points in its favour`, impact: c.points * slope * wN });
    else if (c.id === "proteins" && !c.counted && has(c.value) && c.value > 2.4) nutritionItems.push({ type: "info", key: c.id, text: NUTRIENT_TEXT[c.id](c.value, per), detail: "Protein doesn't earn points when sugar, salt or fat are this high (Nutri-Score rule).", impact: 0 });
  }
  const T = CONFIG.transFat;
  if (has(n.transFat) && n.transFat > T.threshold) {
    const pen = Math.min(T.max, T.base + T.perGram * n.transFat);
    N -= pen;
    nutritionItems.push({ type: "bad", key: "trans", text: `${fmt(n.transFat, 2)} g trans fat per ${per}`, detail: "Trans fat raises heart-disease risk. WHO wants it eliminated; Nutri-Score ignores it, we don't.", impact: -pen * wN });
  }
  const CF = CONFIG.carbFibre;
  if (!liquid && has(n.carbs) && n.carbs >= CF.minCarbs && has(n.fibre)) {
    const ratio = n.fibre > 0 ? n.carbs / n.fibre : 999;
    if (ratio <= CF.goodRatio) {
      N += CF.bonus;
      nutritionItems.push({ type: "good", key: "carbfibre", text: `Carb-to-fibre ratio ${fmt(ratio, 0)}:1`, detail: "10:1 or better is the mark of whole-grain quality (Harvard School of Public Health).", impact: CF.bonus * wN });
    } else if (ratio > CF.badRatio) {
      N -= CF.penalty;
      nutritionItems.push({ type: "bad", key: "carbfibre", text: `Carb-to-fibre ratio ${ratio >= 999 ? "with no fibre" : fmt(ratio, 0) + ":1"}`, detail: "Mostly refined carbohydrate. Whole-grain foods are 10:1 or better.", impact: -CF.penalty * wN });
    }
  }
  const added = estimateAdded(n, parsed);
  if (has(added.addedSugar) && added.addedSugar > 0 && has(n.energyKcal) && n.energyKcal > 0) {
    const pctEnergy = (added.addedSugar * 4 * 100) / n.energyKcal;
    const tier = CONFIG.addedSugarTiers.find(([lim]) => pctEnergy > lim);
    if (tier) {
      N -= tier[1];
      nutritionItems.push({ type: "bad", key: "addedsugar", text: `Added sugar is ${Math.round(Math.min(100, pctEnergy))}% of the calories`, detail: `${added.sugarEst ? "Estimated from the recipe. " : ""}ICMR-NIN (2024) advises about ${liquid ? 10 : 5}% or less for packaged ${liquid ? "drinks" : "foods"}.`, impact: -tier[1] * wN });
    }
  }
  N = clamp(N, 0, 100);

  // ---------- Ingredients: quality + additives ----------
  const S = CONFIG.ingredientSplit;
  const qualityItems = [];
  const additiveItems = [];
  let Q = null;
  let A = null;
  if (hasIngredients) {
    const byCat = {};
    for (const it of parsed.flat) {
      if (it.statement) continue;
      const w = CONFIG.qualityWeights[it.category] ?? 0;
      if (!w) continue;
      byCat[it.category] = byCat[it.category] || { share: 0, names: [], points: 0 };
      byCat[it.category].share += it.share || 0;
      byCat[it.category].points += ((it.share || 0) / 100) * w;
      byCat[it.category].names.push(it.name);
    }
    Q = CONFIG.qualityBase;
    for (const [cat, v] of Object.entries(byCat)) {
      Q += v.points;
      const [label, kindTxt] = CAT_TEXT[cat] || [cat, v.points >= 0 ? "good" : "bad"];
      const names = [...new Set(v.names.map((x) => x.toLowerCase()))].slice(0, 4).join(", ");
      qualityItems.push({ type: v.points >= 0 ? "good" : "bad", key: cat, text: `${label}: about ${Math.max(1, Math.round(v.share))}% of the recipe`, detail: names, impact: clamp(v.points, -100, 100) * S.quality * (W.ingredients / 100) });
    }
    if (parsed.flat.some((i) => i.category === "culture")) {
      Q += CONFIG.cultureBonus;
      qualityItems.push({ type: "good", key: "culture", text: "Live cultures (probiotic)", detail: "Fermented with live bacteria.", impact: CONFIG.cultureBonus * S.quality * (W.ingredients / 100) });
    }
    Q = clamp(Q, 0, 100);
    A = 100;
    for (const a of parsed.additives) {
      const risk = a.info ? a.info.r : "unknown";
      const pen = CONFIG.additivePenalty[risk] ?? 3;
      A -= pen;
      additiveItems.push({ type: risk === "none" ? "info" : "bad", risk, code: a.code, name: a.info ? a.info.n : `INS ${a.code}`, why: a.info ? a.info.w : "Not in our additive list yet.", source: a.info ? a.info.s : "", classes: a.info?.c || (a.cls ? [a.cls] : []), impact: -pen * S.additives * (W.ingredients / 100), via: a.via });
    }
    A = clamp(A, 0, 100);
  }
  const I = hasIngredients ? Q * S.quality + A * S.additives : 60;

  // ---------- Processing (NOVA) ----------
  const nv = nova(parsed, { kind, categories: product.categories, offNova: product.offNova });
  const PC = CONFIG.processing;
  let P = PC.unknown;
  if (nv.known) {
    P = nv.group === 1 ? PC.nova1 : nv.group === 2 ? PC.nova2 : nv.group === 3 ? PC.nova3 : Math.max(PC.nova4Floor, PC.nova4 - PC.nova4PerMarker * Math.max(0, nv.markers.length - 1));
  }
  const NOVA_TEXT = { 1: "Unprocessed or minimally processed (NOVA 1)", 2: "Culinary ingredient (NOVA 2)", 3: "Processed (NOVA 3)", 4: "Ultra-processed (NOVA 4)" };
  const processingItems = nv.known ? [{ type: nv.group >= 4 ? "bad" : nv.group === 3 ? "info" : "good", key: "nova", text: NOVA_TEXT[nv.group], detail: nv.source === "off" ? "Group from Open Food Facts (the ingredient list couldn't be read here)." : nv.markers.length ? `Signs: ${nv.markers.slice(0, 6).join(", ")}${nv.markers.length > 6 ? ` and ${nv.markers.length - 6} more` : ""}` : nv.group <= 2 ? "No industrial ingredients or additives." : "", impact: -(100 - P) * (W.processing / 100) }] : [];

  // ---------- Combine ----------
  const raw = (N * W.nutrition + I * W.ingredients + P * W.processing) / 100;
  const caps = [];
  const C = CONFIG.caps;
  const highRisk = additiveItems.filter((a) => a.risk === "high");
  if (highRisk.length) caps.push({ max: C.highRiskAdditive, key: "additive", text: `Contains a high-risk additive: ${highRisk.map((a) => `${a.name} (${a.code})`).join(", ")}` });
  const hydro = hasIngredients && parsed.flat.some((i) => i.category === "hydrogenated");
  if ((has(n.transFat) && n.transFat > T.capAbove) || (hydro && !(has(n.transFat) && n.transFat < 0.2))) {
    caps.push({ max: C.transFat, key: "trans", text: has(n.transFat) && n.transFat > T.capAbove ? `Trans fat ${fmt(n.transFat, 2)} g per ${per}` : "Hydrogenated fat, with trans fat not shown as below 0.2 g" });
  }
  const warnings = fssaiWarnings(n, parsed, liquid);
  if (warnings.length >= 2) caps.push({ max: C.fssaiTwoOrMore, key: "fssai", text: `High in ${warnings.map((w) => w.key).join(" and ")} by FSSAI's proposed limits` });
  caps.push({ max: Math.round(N + C.aboveNutrition), key: "anchor", text: "Nutrition is the anchor: other parts can lift the score by 20 at most", silent: true });
  const binding = caps.reduce((m, c) => (c.max < m.max ? c : m), { max: 101 });
  const score = Math.round(clamp(Math.min(raw, binding.max), 0, 100));
  const capApplied = binding.max < raw ? binding : null;

  // ---------- Reasons ----------
  const all = [
    ...nutritionItems.map((r) => ({ ...r, part: "nutrition" })),
    ...qualityItems.map((r) => ({ ...r, part: "ingredients" })),
    ...additiveItems.filter((a) => a.risk !== "none").map((a) => ({ type: "bad", key: a.code, text: `${a.name} (${a.code})`, detail: `${a.risk === "unknown" ? "Unrated" : a.risk[0].toUpperCase() + a.risk.slice(1) + " risk"}: ${a.why}`, impact: a.impact, part: "ingredients", risk: a.risk })),
    ...processingItems.map((r) => ({ ...r, part: "processing" })),
  ];
  const top = {
    bad: all.filter((r) => r.type === "bad").sort((a, b) => a.impact - b.impact).slice(0, 5),
    good: all.filter((r) => r.type === "good").sort((a, b) => b.impact - a.impact).slice(0, 4),
  };
  // What would help most: the biggest Nutri-Score drag, one step down.
  const hints = [];
  const worst = [...ns.negative].filter((c) => c.points > 0 && c.id !== "non_nutritive_sweeteners").sort((a, b) => b.points - a.points)[0];
  if (worst) {
    const lower = nextLowerThreshold(worst, nsKind);
    if (lower != null) {
      const what = { energy: ["energy", fmt(lower / 4.184, 0) + " kcal"], energy_from_saturated_fat: ["energy from saturated fat", fmt(lower / 4.184, 0) + " kcal"],
        sugars: ["sugar", fmt(lower) + " g"], saturated_fat: ["saturated fat", fmt(lower) + " g"], saturated_fat_ratio: ["the saturated share of fat", fmt(lower, 0) + "%"],
        salt: ["salt", fmt(lower) + " g"] }[worst.id];
      if (what) hints.push(`If ${what[0]} were ${what[1]} or less per ${per}, the nutrition part would gain about ${Math.max(1, Math.round(slope))} points.`);
    }
  }

  const issues = [...fixes, ...sanityChecks(n, liquid)];
  const rec = hasIngredients ? recognised(parsed) : 1;
  if (hasIngredients && parsed.count >= 2 && rec < 0.5) {
    issues.push({ key: "ingredients", level: "warn", text: `Only ${Math.round(rec * 100)}% of the ingredient list was recognised (it may be in another language), so the ingredient part is less certain.${nv.source === "off" ? " Processing uses Open Food Facts' NOVA group." : ""}` });
  }
  const conf = confidence({ n, parsed, issues, source: product.source, confirmed: product.confirmed, offComplete: product.offComplete });
  const claimKeys = [...new Set([...(product.claims || []), ...detectClaims(product.claimsText || "")])];
  const claims = checkClaims(claimKeys, n, parsed, liquid);
  const personal = personalFlags(profile, { ...product, kind, n }, parsed, null);

  const serving = product.serving && has(product.serving.size) && product.serving.size > 0 ? product.serving : null;
  const perServing = serving ? Object.fromEntries(Object.entries(n).filter(([, v]) => has(v)).map(([k, v]) => [k, round1((v * serving.size) / 100)])) : null;

  const verdict = verdictFor(score);
  return {
    status: "ok",
    version: ENGINE_VERSION,
    score,
    raw: round1(raw),
    stars: Math.max(0.5, Math.round((score / 20) * 2) / 2),
    verdict: verdict.label,
    verdictKey: verdict.key,
    kind,
    per,
    parts: {
      nutrition: { points: round1(N), weight: W.nutrition, grade: ns.grade.toUpperCase(), nutriScore: ns.score, items: nutritionItems },
      ingredients: { points: round1(I), weight: W.ingredients, quality: Q == null ? null : round1(Q), additives: A == null ? null : round1(A), items: qualityItems, additiveList: additiveItems, known: hasIngredients },
      processing: { points: round1(P), weight: W.processing, nova: nv.group, markers: nv.markers, items: processingItems, known: nv.known, source: nv.source || null },
    },
    caps: caps.filter((c) => !c.silent || c === capApplied),
    capApplied,
    top,
    hints,
    warnings,
    energyDense: energyDense(n, liquid),
    claims,
    personal,
    issues,
    confidence: conf,
    nutriscore: ns,
    n,
    perServing,
    serving,
    parsed,
    fvl: has(fvl) ? round1(fvl) : null,
  };
}

/** Fills sodium from salt, kcal from kJ, and drops impossible negatives. */
export function normalizeNutrition(src) {
  const n = { ...src };
  for (const k of Object.keys(n)) if (!has(n[k]) || n[k] < 0) delete n[k];
  if (!has(n.energyKcal) && has(n.energyKj)) n.energyKcal = n.energyKj / 4.184;
  if (!has(n.sodiumMg) && has(n.saltG)) n.sodiumMg = n.saltG * 400;
  delete n.energyKj;
  delete n.saltG;
  return n;
}
