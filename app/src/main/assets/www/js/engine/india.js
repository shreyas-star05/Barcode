// India-specific checks: FSSAI's proposed "High in" front-of-pack warnings, and whether the front-of-pack
// claims hold up against FSSAI's Advertising and Claims Regulations (2018, as amended).

import { CONFIG } from "./config.js";
import { CLAIM_PATTERNS } from "./lexicon.js";
import { has, fmt, norm } from "./util.js";

const ADDED_FAT_CATS = new Set(["refined_oil", "good_oil", "palm", "hydrogenated", "interesterified", "veg_fat"]);

/**
 * Added sugar and added fat. Indian labels declare added sugar; when they don't, it is estimated from the
 * share of sugary ingredients. Labels never declare "added fat", so it is estimated from the share of oils
 * and fats in the recipe (oil is close to 100% fat), never more than the total fat.
 */
export function estimateAdded(n, parsed) {
  const flat = parsed?.flat || [];
  const shareOf = (pred) => flat.filter(pred).reduce((a, i) => a + (i.share || 0), 0);
  let addedSugar = has(n.addedSugars) ? n.addedSugars : null;
  let sugarEst = false;
  if (addedSugar == null && flat.length) {
    const s = shareOf((i) => i.category === "sugar");
    if (s > 0 && has(n.sugars)) {
      addedSugar = Math.min(n.sugars, s);
      sugarEst = true;
    } else if (s === 0) addedSugar = 0;
  }
  let addedFat = null;
  if (flat.length && has(n.fat)) {
    addedFat = Math.min(n.fat, shareOf((i) => ADDED_FAT_CATS.has(i.category)));
  }
  return { addedSugar, sugarEst, addedFat };
}

/** FSSAI's proposed red-hexagon warnings. Returns [{ key, label, value, limit, unit, basis, estimated }]. */
export function fssaiWarnings(n, parsed, liquid) {
  const t = liquid ? CONFIG.fssai.liquid : CONFIG.fssai.solid;
  const per = liquid ? "100 ml" : "100 g";
  const out = [];
  const est = estimateAdded(n, parsed);
  if (has(est.addedSugar) && est.addedSugar > t.addedSugar) {
    out.push({ key: "sugar", label: "High sugar", value: Math.round(est.addedSugar * 10) / 10, limit: t.addedSugar, unit: "g", per,
      basis: est.sugarEst ? "added sugar, estimated from the recipe" : "added sugar", estimated: est.sugarEst });
  }
  if (has(est.addedFat) && est.addedFat > t.addedFat) {
    out.push({ key: "fat", label: "High fat", value: Math.round(est.addedFat * 10) / 10, limit: t.addedFat, unit: "g", per,
      basis: "added fat, estimated from the oil and fat in the recipe", estimated: true });
  }
  if (has(n.sodiumMg)) {
    const saltMg = n.sodiumMg * 2.5;
    if (saltMg > t.saltMg) out.push({ key: "salt", label: "High salt", value: Math.round(saltMg), limit: t.saltMg, unit: "mg", per, basis: "salt (sodium × 2.5)", estimated: false });
  }
  return out;
}

export function energyDense(n, liquid) {
  const t = liquid ? CONFIG.fssai.liquid : CONFIG.fssai.solid;
  return has(n.energyKcal) && n.energyKcal > t.energyKcal;
}

/** Finds claims in front-of-pack text (or database labels). */
export function detectClaims(text) {
  const found = [];
  const s = String(text || "");
  for (const [key, re] of CLAIM_PATTERNS) if (re.test(s)) found.push(key);
  // A specific claim makes the generic one redundant.
  const drop = new Set();
  if (found.includes("high_protein")) drop.add("source_protein");
  if (found.includes("high_fibre")) drop.add("source_fibre");
  if (found.includes("fat_free")) drop.add("low_fat");
  if (found.includes("sugar_free")) drop.add("low_sugar");
  return found.filter((k) => !drop.has(k));
}

const CLAIM_LABEL = {
  high_protein: "High protein", source_protein: "Source of protein", high_fibre: "High fibre",
  source_fibre: "Source of fibre", no_added_sugar: "No added sugar", sugar_free: "Sugar free", low_sugar: "Low sugar",
  low_fat: "Low fat", fat_free: "Fat free", trans_fat_free: "Zero trans fat", low_sodium: "Low sodium",
  no_preservatives: "No preservatives", no_artificial_colours: "No artificial colours", no_msg: "No MSG",
  multigrain: "Multigrain", whole_grain: "Whole grain / whole wheat", baked: "Baked, not fried", real_fruit: "Real fruit",
  natural: "Natural", millet: "Millet", jaggery: "Jaggery", gluten_free: "Gluten free", low_calorie: "Low calorie / diet",
  healthy: "Healthy", no_maida: "No maida", no_palm_oil: "No palm oil",
};

const PRESERVATIVE = (a) => {
  const n = parseInt(String(a.code).replace(/\D.*$/, ""), 10);
  const cls = (a.info && a.info.c) || (a.cls ? [a.cls] : []);
  return (n >= 200 && n <= 299) || cls.includes("preservative");
};
const SYNTH_COLOUR = new Set(["102", "104", "110", "122", "123", "124", "127", "129", "131", "132", "133", "142", "143", "151", "155", "180", "synthetic-colour"]);

/**
 * Checks each claim. status: "ok" (meets the rule), "fail" (misleading), "check" (can't verify), "info".
 * n: nutrition per 100 g/ml. parsed: ingredients. liquid: drink or not.
 */
export function checkClaims(claims, n, parsed, liquid) {
  const out = [];
  const flat = parsed?.flat || [];
  const cats = flat.map((i) => i.category);
  const adds = parsed?.additives || [];
  const per = liquid ? "100 ml" : "100 g";
  const kcalProt = has(n.energyKcal) && n.energyKcal > 0 && has(n.protein) ? (n.protein * 100) / n.energyKcal : null;
  const kcalFib = has(n.energyKcal) && n.energyKcal > 0 && has(n.fibre) ? (n.fibre * 100) / n.energyKcal : null;
  const first = flat.find((i) => !i.statement);
  const shareOf = (cat) => flat.filter((i) => i.category === cat).reduce((a, i) => a + (i.share || 0), 0);
  const add = (key, status, text) => out.push({ key, claim: CLAIM_LABEL[key] || key, status, text });
  const need = (key, v, what) => {
    if (!has(v)) {
      add(key, "check", `The label doesn't give ${what}, so this claim can't be checked.`);
      return false;
    }
    return true;
  };
  for (const key of claims) {
    switch (key) {
      case "high_protein": {
        // FSSAI: "high" = 20% of the RDA per 100 g (10% per 100 ml) or 10% per 100 kcal. We use a 50 g reference.
        const ok = (has(n.protein) && n.protein >= (liquid ? 5 : 10)) || (kcalProt != null && kcalProt >= 5);
        if (need(key, n.protein, "protein")) add(key, ok ? "ok" : "fail", ok ? `Protein ${fmt(n.protein)} g per ${per} meets FSSAI's "high protein" level.` : `Protein is ${fmt(n.protein)} g per ${per}. FSSAI's "high protein" needs about ${liquid ? 5 : 10} g per ${per} (or 5 g per 100 kcal).`);
        break;
      }
      case "source_protein": {
        const ok = (has(n.protein) && n.protein >= (liquid ? 2.5 : 5)) || (kcalProt != null && kcalProt >= 2.5);
        if (need(key, n.protein, "protein")) add(key, ok ? "ok" : "fail", ok ? `Protein ${fmt(n.protein)} g per ${per} meets "source of protein".` : `Protein is only ${fmt(n.protein)} g per ${per}; "source of protein" needs about ${liquid ? 2.5 : 5} g.`);
        break;
      }
      case "high_fibre": {
        const ok = (has(n.fibre) && n.fibre >= (liquid ? 3 : 6)) || (kcalFib != null && kcalFib >= 3);
        if (need(key, n.fibre, "fibre")) add(key, ok ? "ok" : "fail", ok ? `Fibre ${fmt(n.fibre)} g per ${per} meets "high fibre".` : `Fibre is ${fmt(n.fibre)} g per ${per}; FSSAI's "high fibre" needs ${liquid ? 3 : 6} g (or 3 g per 100 kcal).`);
        break;
      }
      case "source_fibre": {
        const ok = (has(n.fibre) && n.fibre >= (liquid ? 1.5 : 3)) || (kcalFib != null && kcalFib >= 1.5);
        if (need(key, n.fibre, "fibre")) add(key, ok ? "ok" : "fail", ok ? `Fibre ${fmt(n.fibre)} g per ${per} meets "source of fibre".` : `Fibre is ${fmt(n.fibre)} g per ${per}; "source of fibre" needs ${liquid ? 1.5 : 3} g.`);
        break;
      }
      case "no_added_sugar": {
        const sugary = flat.filter((i) => i.category === "sugar").map((i) => i.name);
        if (sugary.length) add(key, "fail", `Says no added sugar, but the ingredients include ${sugary.slice(0, 3).join(", ")}. FSSAI bans this claim when any sugar or sugary ingredient is added.`);
        else if (has(n.addedSugars) && n.addedSugars > 0.5) add(key, "fail", `The label itself declares ${fmt(n.addedSugars)} g added sugar per ${per}.`);
        else add(key, "ok", "No sugar or sugary ingredient found in the list.");
        break;
      }
      case "sugar_free":
        if (need(key, n.sugars, "sugar")) add(key, n.sugars <= 0.5 ? "ok" : "fail", n.sugars <= 0.5 ? `Sugar ${fmt(n.sugars)} g per ${per} meets "sugar free" (0.5 g or less).` : `Has ${fmt(n.sugars)} g sugar per ${per}; "sugar free" allows 0.5 g at most.`);
        break;
      case "low_sugar": {
        const lim = liquid ? 2.5 : 6;
        if (need(key, n.sugars, "sugar")) add(key, n.sugars <= lim ? "ok" : "fail", n.sugars <= lim ? `Sugar ${fmt(n.sugars)} g per ${per} meets "low sugar".` : `Has ${fmt(n.sugars)} g sugar per ${per}; "low sugar" allows ${lim} g at most.`);
        break;
      }
      case "low_fat": {
        const lim = liquid ? 1.5 : 3;
        if (need(key, n.fat, "fat")) add(key, n.fat <= lim ? "ok" : "fail", n.fat <= lim ? `Fat ${fmt(n.fat)} g per ${per} meets "low fat".` : `Has ${fmt(n.fat)} g fat per ${per}; "low fat" allows ${lim} g at most.`);
        break;
      }
      case "fat_free":
        if (need(key, n.fat, "fat")) add(key, n.fat <= 0.5 ? "ok" : "fail", n.fat <= 0.5 ? `Fat ${fmt(n.fat)} g per ${per} meets "fat free".` : `Has ${fmt(n.fat)} g fat per ${per}; "fat free" allows 0.5 g at most.`);
        break;
      case "trans_fat_free": {
        const pho = flat.some((i) => i.category === "hydrogenated");
        if (has(n.transFat) && n.transFat >= 0.2) add(key, "fail", `Declares ${fmt(n.transFat, 2)} g trans fat per ${per}; "trans fat free" needs under 0.2 g.`);
        else if (pho) add(key, "check", "Meets the number, but it lists hydrogenated fat, the main source of trans fat. Small amounts per pack can add up.");
        else if (!has(n.transFat)) add(key, "check", "The label doesn't give trans fat.");
        else add(key, "ok", `Trans fat ${fmt(n.transFat, 2)} g per ${per} meets "trans fat free".`);
        break;
      }
      case "low_sodium":
        if (need(key, n.sodiumMg, "sodium")) add(key, n.sodiumMg <= 120 ? "ok" : "fail", n.sodiumMg <= 120 ? `Sodium ${fmt(n.sodiumMg, 0)} mg per ${per} meets "low sodium" (120 mg or less).` : `Has ${fmt(n.sodiumMg, 0)} mg sodium per ${per}; "low sodium" allows 120 mg at most.`);
        break;
      case "no_preservatives": {
        const p = adds.filter(PRESERVATIVE);
        add(key, p.length ? "fail" : "ok", p.length ? `Lists ${p.map((a) => (a.info ? a.info.n : a.code) + " (" + a.code + ")").join(", ")}, which is a preservative.` : "No preservative found in the ingredient list.");
        break;
      }
      case "no_artificial_colours": {
        const c = adds.filter((a) => SYNTH_COLOUR.has(a.code));
        add(key, c.length ? "fail" : "ok", c.length ? `Lists synthetic colour: ${c.map((a) => (a.info ? a.info.n : a.code)).join(", ")}.` : "No synthetic colour found in the ingredient list.");
        break;
      }
      case "no_msg": {
        const msg = adds.find((a) => a.code === "621");
        const other = adds.filter((a) => ["627", "631", "635", "620", "622", "623", "624", "625"].includes(a.code));
        const hvp = flat.some((i) => /hydroly[sz]ed/.test(norm(i.name)));
        if (msg) add(key, "fail", "Lists MSG (621).");
        else if (other.length || hvp) add(key, "check", `No MSG itself, but it has ${[...other.map((a) => a.info?.n || a.code), ...(hvp ? ["hydrolysed protein (a natural source of glutamate)"] : [])].join(", ")}, which do a similar job.`);
        else add(key, "ok", "No MSG or similar flavour enhancer found.");
        break;
      }
      case "multigrain":
      case "whole_grain": {
        if (first && first.category === "refined_flour") add(key, "fail", `The first and biggest ingredient is ${first.name.toLowerCase()} (refined flour), not whole grain.`);
        else {
          const wg = shareOf("whole_grain");
          add(key, wg >= 50 ? "ok" : "check", wg >= 50 ? `Whole grains make up about ${Math.round(wg)}% of the recipe.` : `Whole grains are an estimated ${Math.round(wg)}% of the recipe.`);
        }
        break;
      }
      case "millet": {
        const m = flat.filter((i) => /millet|ragi|nachni|jowar|bajra|sorghum|foxtail|kodo|kutki|barnyard|proso|sanwa|varagu/.test(norm(i.name)));
        const share = m.reduce((a, i) => a + (i.share || 0), 0);
        if (!m.length) add(key, "check", "Millet is in the name, but the ingredient list doesn't show any.");
        else if (first && first.category === "refined_flour") add(key, "fail", `Millet is about ${Math.round(share)}% of the recipe; the biggest ingredient is ${first.name.toLowerCase()}.`);
        else add(key, share >= 30 ? "ok" : "check", `Millet makes up about ${Math.round(share)}% of the recipe.`);
        break;
      }
      case "jaggery": {
        const sug = flat.filter((i) => i.category === "sugar" && !/jaggery|gur/.test(norm(i.name)));
        add(key, sug.length ? "check" : "info", sug.length ? `Besides jaggery, it also has ${sug.map((i) => i.name.toLowerCase()).join(", ")}. Jaggery is still sugar for your body.` : "Jaggery is still added sugar. It counts towards the sugar score.");
        break;
      }
      case "baked":
        add(key, has(n.fat) && n.fat > 20 ? "check" : "info", has(n.fat) && n.fat > 20 ? `Baked, but still ${fmt(n.fat)} g fat per ${per}.` : "Baking avoids frying oil. The fat and salt numbers still matter.");
        break;
      case "real_fruit": {
        const f = flat.filter((i) => i.category === "fruit_veg");
        const share = f.reduce((a, i) => a + (i.share || 0), 0);
        const declared = f.some((i) => i.shareKnown);
        if (!f.length) add(key, "fail", "No fruit found in the ingredient list.");
        else add(key, share < 10 ? "check" : "ok", `Fruit is ${declared ? "" : "an estimated "}${Math.round(share)}% of the recipe.`);
        break;
      }
      case "natural": {
        const real = flat.filter((i) => !i.statement);
        add(key, real.length > 1 ? "fail" : "ok", real.length > 1 ? "FSSAI allows \"natural\" only for a single food with nothing added. Mixed foods may say \"made from natural ingredients\" instead." : "Single ingredient, so \"natural\" is allowed if nothing was added.");
        break;
      }
      case "gluten_free": {
        const g = flat.filter((i) => /wheat|maida|atta|sooji|suji|rava|semolina|barley|rye|malt|gluten/.test(norm(i.name)));
        add(key, g.length ? "fail" : "ok", g.length ? `Lists ${g.map((i) => i.name.toLowerCase()).join(", ")}, which contain gluten.` : "No gluten grains found in the list.");
        break;
      }
      case "no_maida": {
        const m = flat.filter((i) => i.category === "refined_flour");
        add(key, m.length ? "fail" : "ok", m.length ? `Lists ${m.map((i) => i.name.toLowerCase()).join(", ")}.` : "No refined flour found in the list.");
        break;
      }
      case "no_palm_oil": {
        const p = flat.filter((i) => i.category === "palm");
        add(key, p.length ? "fail" : "ok", p.length ? `Lists ${p.map((i) => i.name.toLowerCase()).join(", ")}.` : "No palm oil found in the list.");
        break;
      }
      case "low_calorie": {
        const lim = liquid ? 20 : 40;
        if (need(key, n.energyKcal, "energy")) add(key, n.energyKcal <= lim ? "ok" : "check", n.energyKcal <= lim ? `${fmt(n.energyKcal, 0)} kcal per ${per} meets "low calorie".` : `${fmt(n.energyKcal, 0)} kcal per ${per}. FSSAI's "low calorie" means ${lim} kcal or less; "diet" and "guilt-free" have no legal meaning.`);
        break;
      }
      case "healthy":
        add(key, "info", "\"Healthy\" has no legal definition. Go by the score instead.");
        break;
      default:
        break;
    }
  }
  return out;
}
