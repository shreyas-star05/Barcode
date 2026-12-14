// Turns an Open Food Facts product (API v2) into Barcode's product shape.
// Data © Open Food Facts contributors, Open Database License (ODbL).

import { has } from "./util.js";

export const OFF_FIELDS = [
  "code", "product_name", "product_name_en", "generic_name_en", "brands", "quantity", "serving_size", "serving_quantity",
  "nutriments", "nutrition_data_per", "ingredients_text", "ingredients_text_en", "allergens_tags", "traces_tags",
  "labels_tags", "categories_tags", "categories_hierarchy", "image_front_small_url", "image_front_url",
  "image_nutrition_url", "image_ingredients_url", "nova_group", "nutriscore_grade", "countries_tags", "completeness",
  "product_quantity", "product_quantity_unit", "states_tags", "ingredients_lc", "lang", "ingredients",
].join(",");

/** For searches (many products at once): the same, without the bulky parsed ingredient list. */
export const OFF_SEARCH_FIELDS = OFF_FIELDS.split(",").filter((f) => f !== "ingredients").join(",");

const LABEL_CLAIMS = {
  "en:no-added-sugar": "no_added_sugar", "en:sugar-free": "sugar_free", "en:low-sugar": "low_sugar",
  "en:high-proteins": "high_protein", "en:source-of-proteins": "source_protein", "en:high-fibres": "high_fibre",
  "en:source-of-fibre": "source_fibre", "en:low-fat": "low_fat", "en:fat-free": "fat_free",
  "en:no-preservatives": "no_preservatives", "en:no-colorings": "no_artificial_colours", "en:no-artificial-colors": "no_artificial_colours",
  "en:no-msg": "no_msg", "en:no-added-msg": "no_msg", "en:gluten-free": "gluten_free", "en:no-palm-oil": "no_palm_oil",
  "en:low-salt": "low_sodium", "en:low-sodium": "low_sodium", "en:multigrain": "multigrain", "en:whole-grain": "whole_grain",
  "en:trans-fat-free": "trans_fat_free", "en:no-trans-fat": "trans_fat_free", "en:natural": "natural",
};

const num = (v) => (v === "" || v == null ? null : Number.isFinite(+v) ? +v : null);

/**
 * Open Food Facts' parsed ingredient list uses English ids ("en:palm-oil", "en:e322") whatever
 * language the pack is in, so a French or German list can still be read in English.
 */
export function ingredientsFromIds(list, depth = 0) {
  if (!Array.isArray(list) || !list.length || depth > 3) return "";
  return list
    .map((i) => {
      const id = String(i.id || "");
      let name = id.startsWith("en:") ? id.slice(3).replace(/-/g, " ") : String(i.text || "").trim();
      if (!name) return "";
      if (/^e\d{3,4}[a-z]*$/i.test(name)) name = "E" + name.slice(1);
      const pct = num(i.percent);
      const sub = ingredientsFromIds(i.ingredients, depth + 1);
      return `${name}${pct != null ? ` (${pct}%)` : ""}${sub ? ` (${sub})` : ""}`;
    })
    .filter(Boolean)
    .join(", ");
}

/** The ingredient list in English if there is one: English text, else rebuilt from the parsed ids, else whatever text exists. */
function englishIngredients(p) {
  if (p.ingredients_text_en) return { text: p.ingredients_text_en, from: "en" };
  const lc = p.ingredients_lc || p.lang || "";
  if (p.ingredients_text && lc === "en") return { text: p.ingredients_text, from: "en" };
  const ids = ingredientsFromIds(p.ingredients);
  if (ids) return { text: ids, from: "ids" };
  return { text: p.ingredients_text || "", from: lc || "unknown" };
}

export function fromOff(p) {
  if (!p) return null;
  const nm = p.nutriments || {};
  const perServing = p.nutrition_data_per === "serving";
  const sq = num(p.serving_quantity);
  const pick = (key) => {
    const v100 = num(nm[`${key}_100g`]);
    if (v100 != null) return v100;
    if (perServing && sq) {
      const vs = num(nm[`${key}_serving`]);
      if (vs != null) return (vs * 100) / sq;
    }
    return null;
  };
  let kcal = pick("energy-kcal");
  if (kcal == null) {
    const kj = pick("energy-kj") ?? pick("energy");
    if (kj != null) kcal = kj / 4.184;
  }
  const sodiumG = pick("sodium");
  const saltG = pick("salt");
  const n = {
    energyKcal: kcal,
    fat: pick("fat"),
    satFat: pick("saturated-fat"),
    transFat: pick("trans-fat"),
    carbs: pick("carbohydrates"),
    sugars: pick("sugars"),
    addedSugars: pick("added-sugars"),
    fibre: pick("fiber"),
    protein: pick("proteins"),
    sodiumMg: sodiumG != null ? sodiumG * 1000 : saltG != null ? saltG * 400 : null,
    cholesterolMg: pick("cholesterol") != null ? pick("cholesterol") * 1000 : null,
  };
  for (const k of Object.keys(n)) if (n[k] == null) delete n[k];
  const unit = /ml|l\b|cl/i.test(p.product_quantity_unit || "") || /\d\s*(ml|l|litre|liter)\b/i.test(p.quantity || "") ? "ml" : "g";
  const tagKey = (t) => String(t).replace(/^en:/, "").replace(/-/g, "_");
  const allergenMap = { gluten: "gluten", milk: "milk", eggs: "egg", peanuts: "peanut", nuts: "tree_nut", soybeans: "soy",
    sesame_seeds: "sesame", mustard: "mustard", fish: "fish", crustaceans: "crustacean", sulphur_dioxide_and_sulphites: "sulphite" };
  const fvl = num(nm["fruits-vegetables-legumes-estimate-from-ingredients_100g"]) ?? num(nm["fruits-vegetables-nuts-estimate-from-ingredients_100g"]);
  const name = p.product_name_en || p.product_name || p.generic_name_en || "";
  const ing = englishIngredients(p);
  return {
    barcode: p.code,
    name: name.trim(),
    brand: (p.brands || "").split(",")[0].trim(),
    quantity: p.quantity || "",
    unit,
    serving: sq ? { size: sq, unit } : null,
    n,
    ingredientsText: ing.text,
    ingredientsFrom: ing.from,
    claims: (p.labels_tags || []).map((t) => LABEL_CLAIMS[t]).filter(Boolean),
    categories: p.categories_tags || [],
    category: (p.categories_hierarchy || p.categories_tags || []).slice(-1)[0] || null,
    allergensDeclared: (p.allergens_tags || []).map((t) => allergenMap[tagKey(t)]).filter(Boolean),
    tracesDeclared: (p.traces_tags || []).map((t) => allergenMap[tagKey(t)]).filter(Boolean),
    image: p.image_front_small_url || p.image_front_url || null,
    images: { nutrition: p.image_nutrition_url || null, ingredients: p.image_ingredients_url || null },
    fvl: fvl != null && fvl > 0 ? fvl : undefined,
    offNova: num(p.nova_group),
    offNutriscore: p.nutriscore_grade && /^[a-e]$/.test(p.nutriscore_grade) ? p.nutriscore_grade : null,
    source: "off",
    offComplete: num(p.completeness),
    vegLabel: (p.labels_tags || []).includes("en:vegetarian") ? "veg" : (p.labels_tags || []).includes("en:non-vegetarian") ? "nonveg" : null,
  };
}

/** True when the entry has enough to score without a photo. */
export function offUsable(prod) {
  if (!prod) return false;
  const n = prod.n || {};
  const core = ["energyKcal", "sugars", "satFat", "sodiumMg", "fat", "protein"].filter((k) => has(n[k])).length;
  return core >= 3;
}
