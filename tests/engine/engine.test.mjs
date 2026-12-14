import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, parseIngredients, readNutrition, readIngredients, readServing, fromOff, checkClaims, detectClaims, nutriScore, ingredientsFromIds } from "../../app/src/main/assets/www/js/engine/index.js";
import { PRODUCTS } from "./fixtures.mjs";

const score = (k, profile) => analyze(PRODUCTS[k], profile);

test("simple whole foods score Excellent", () => {
  for (const k of ["oats", "atta", "peanutsPlain", "curd", "milk", "water"]) {
    const a = score(k);
    assert.equal(a.status, "ok", k);
    assert.ok(a.score >= 80, `${k} scored ${a.score}`);
  }
});

test("junk scores low and in a sensible order", () => {
  for (const k of ["cola", "noodles", "glucoBiscuit", "chips", "maltDrink", "sugar"]) {
    const a = score(k);
    assert.ok(a.score < 30, `${k} scored ${a.score}`);
    assert.equal(a.verdict, "Avoid", k);
  }
  assert.ok(score("curd").score > score("bhujia").score);
  assert.ok(score("peanutsPlain").score > score("peanutButter").score);
  assert.ok(score("bhujia").score > score("noodles").score);
});

test("caps: high-risk additive (aspartame) and hydrogenated fat", () => {
  const diet = score("dietCola");
  assert.ok(diet.score <= 49);
  assert.ok(diet.caps.some((c) => c.key === "additive"));
  const pb = score("peanutButter");
  assert.equal(pb.capApplied.key, "trans");
  assert.equal(pb.score, 39);
});

test("score parts add up and reasons explain the score", () => {
  const a = score("noodles");
  assert.equal(a.parts.processing.nova, 4);
  assert.ok(a.top.bad.length >= 3);
  assert.ok(a.top.bad.some((r) => /salt/i.test(r.text)), "salt should be a top reason");
  assert.ok(a.warnings.some((w) => w.key === "salt"));
  assert.ok(a.parts.ingredients.additiveList.some((x) => x.code === "150d" && x.risk === "moderate"));
});

test("same product, same score (deterministic)", () => {
  assert.equal(score("chips").score, score("chips").score);
  assert.deepEqual(score("bhujia").parts, score("bhujia").parts);
});

test("profile flags never change the score", () => {
  const plain = score("noodles");
  const flagged = score("noodles", { goals: ["low_salt", "blood_sugar", "heart"], allergies: ["gluten", "peanut", "milk"], diet: "jain" });
  assert.equal(plain.score, flagged.score);
  const keys = flagged.personal.map((f) => f.title);
  assert.ok(keys.includes("High salt"));
  assert.ok(keys.includes("Contains gluten"));
  assert.ok(keys.includes("Contains peanut"), "the 'Contains: nut' line plus hydrolysed groundnut protein");
  assert.ok(keys.includes("May contain milk"));
  assert.ok(keys.includes("Not Jain"));
});

test("claims are checked against FSSAI rules", () => {
  const bar = score("proteinBar");
  const byKey = Object.fromEntries(bar.claims.map((c) => [c.key, c]));
  assert.equal(byKey.high_protein.status, "ok");
  assert.equal(byKey.no_added_sugar.status, "fail");
  const n = { energyKcal: 450, fat: 22, protein: 6, sugars: 18, sodiumMg: 300 };
  const parsed = parseIngredients("Ingredients: Refined Wheat Flour (Maida), Multigrain Flour (5%) (Oats, Ragi, Jowar), Sugar, Palm Oil, Preservative (282)");
  const r = Object.fromEntries(checkClaims(["multigrain", "no_preservatives", "low_fat", "no_palm_oil", "millet"], n, parsed, false).map((c) => [c.key, c.status]));
  assert.deepEqual(r, { multigrain: "fail", no_preservatives: "fail", low_fat: "fail", no_palm_oil: "fail", millet: "fail" });
  assert.deepEqual(detectClaims("NO ADDED SUGAR • HIGH PROTEIN • Baked not fried").sort(), ["baked", "high_protein", "no_added_sugar"]);
});

test("Nutri-Score 2023 matches known cases", () => {
  // Plain toned milk is B as a drink; cola is E.
  assert.equal(nutriScore({ kind: "drink", energyKcal: 58, sugars: 4.7, satFat: 1.9, sodiumMg: 45, protein: 3.1 }).grade, "b");
  assert.equal(nutriScore({ kind: "drink", energyKcal: 44, sugars: 10.9, satFat: 0, sodiumMg: 10, protein: 0 }).grade, "e");
  assert.equal(nutriScore({ kind: "food", energyKcal: 389, sugars: 1, satFat: 1.2, sodiumMg: 2, fibre: 10, protein: 13 }).grade, "a");
});

test("ingredient reader: sections, percentages, INS numbers and allergen lines", () => {
  const p = parseIngredients(PRODUCTS.noodles.ingredientsText);
  assert.ok(p.items[0].section && p.items[1].section, "Noodles and Tastemaker sections");
  const flour = p.flat.find((i) => /refined wheat flour/i.test(i.name));
  assert.equal(flour.category, "refined_flour");
  const codes = p.additives.map((a) => a.code);
  for (const c of ["508", "412", "501i", "500i", "451i", "635", "150d", "330"]) assert.ok(codes.includes(c), c);
  assert.deepEqual(p.contains.sort(), ["gluten", "tree_nut"]);
  assert.ok(p.mayContain.includes("milk") && p.mayContain.includes("mustard"));
  const total = p.items.reduce((a, i) => a + i.share, 0);
  assert.ok(Math.abs(total - 100) < 1, `shares add to ${total}`);
});

test("label reader picks the per-100 g column", () => {
  const L = (text, x0, x1, y) => ({ text, box: [x0, y, x1, y + 22], words: text.split(" ").map((w, i, a) => ({ text: w, box: [x0 + ((x1 - x0) * i) / a.length, y, x0 + ((x1 - x0) * (i + 1)) / a.length, y + 22] })) });
  const rows = [["Energy (kcal)", "451", "135", "6.8"], ["Protein (g)", "7.0", "2.1", ""], ["Carbohydrate (g)", "77.0", "23.1", ""], ["Total Sugars (g)", "25.0", "7.5", ""], ["Added Sugars (g)", "24.0", "7.2", "14.4%"], ["Total Fat (g)", "13.0", "3.9", ""], ["Saturated Fat (g)", "6.4", "1.9", ""], ["Trans Fat (g)", "0.1", "0.03", ""], ["Sodium (mg)", "260", "78", ""]];
  const blocks = [{ lines: [L("Nutritional Information", 20, 300, 10), L("Per 100 g", 380, 470, 10), L("Per serve (30 g)", 560, 690, 10), L("%RDA*", 780, 840, 10)] }];
  rows.forEach(([lab, a, b, c], i) => {
    const y = 50 + i * 40;
    blocks.push({ lines: [L(lab, 20, 300, y)] });
    blocks.push({ lines: [L(a, 400, 450, y + 2)] });
    blocks.push({ lines: [L(b, 600, 650, y + 1)] });
    if (c) blocks.push({ lines: [L(c, 790, 840, y)] });
  });
  const r = readNutrition({ blocks });
  assert.deepEqual(r.n, { energyKcal: 451, protein: 7, carbs: 77, sugars: 25, addedSugars: 24, fat: 13, satFat: 6.4, transFat: 0.1, sodiumMg: 260 });
  assert.equal(r.header, true);
  assert.deepEqual(readServing("Per serve (30 g)"), { size: 30, unit: "g" });
});

test("label reader converts kJ and salt", () => {
  const L = (text, y) => ({ text, box: [0, y, 600, y + 20], words: [] });
  const r = readNutrition({ blocks: [{ lines: [L("Typical values per 100g", 0), L("Energy 1850 kJ", 30), L("Fat 20.5 g", 60), L("of which saturates 9.8 g", 90), L("Salt 1.2 g", 120)] }] });
  assert.ok(Math.abs(r.n.energyKcal - 442.16) < 1);
  assert.equal(r.n.satFat, 9.8);
  assert.equal(r.n.fat, 20.5);
  assert.equal(r.n.sodiumMg, 480);
});

test("label reader lines up rows on a tilted photo", () => {
  // A label photographed about 1.5 degrees off: rows rise to the right, values sit far right.
  const slope = -0.026;
  const W = (text, x0, x1, y) => ({ text, box: [x0, y + x0 * slope, x1, y + 24 + x1 * slope] });
  const L = (text, x0, x1, y) => {
    const parts = text.split(" ");
    const words = parts.map((w, i) => W(w, x0 + ((x1 - x0) * i) / parts.length, x0 + ((x1 - x0) * (i + 1)) / parts.length - 6, y));
    const ys = words.flatMap((w) => [w.box[1], w.box[3]]);
    return { text, box: [x0, Math.min(...ys), x1, Math.max(...ys)], words };
  };
  const rows = [["Energy", "1787 kJ / 427 kcal"], ["Fat", "15.3 g"], ["of which saturates", "7.5 g"], ["Carbohydrate", "63.5 g"], ["of which sugars", "2.6 g"], ["Fibre", "2.6 g"], ["Protein", "8.6 g"], ["Salt", "3.08 g"]];
  const blocks = [{ lines: [L("NUTRITION INFORMATION", 40, 480, 20), L("Typical values", 40, 300, 70), L("per 100 g", 900, 1060, 70)] }];
  rows.forEach(([lab, val], i) => {
    const y = 120 + i * 46;
    blocks.push({ lines: [L(lab, 40, 40 + lab.length * 16, y)] });
    blocks.push({ lines: [L(val, 1060 - val.length * 17, 1060, y)] });
  });
  blocks.push({ lines: [
    L("Ingredients: Noodles: Refined Wheat Flour (Maida) (60%), Edible Vegetable Oil", 40, 1060, 520),
    L("(Palmolein), Salt, Thickeners (508, 412), Acidity Regulators (501(i), 500(i)), Humectant", 40, 1060, 556),
  ] });
  const r = readNutrition({ blocks });
  assert.deepEqual(r.n, { energyKcal: 427, fat: 15.3, satFat: 7.5, carbs: 63.5, sugars: 2.6, fibre: 2.6, protein: 8.6, sodiumMg: 1232 });
});

test("a Hindi copy of the ingredient list is left out", () => {
  const r = readIngredients({ text: "INGREDIENTS: Refined Wheat Flour (Maida), Sugar, Palm Oil, Iodised Salt.\nसामग्री: मैदा, चीनी, पाम तेल, नमक" });
  assert.equal(r.found, true);
  assert.doesNotMatch(r.text, /सामग्री/);
  const hi = readIngredients({ text: "सामग्री: मैदा, चीनी, पाम तेल, नमक" });
  assert.equal(hi.found, true);
  assert.match(hi.text, /^सामग्री/);
});

test("ingredients are cut out of a full photo's text", () => {
  const r = readIngredients({ text: "BRAND\nIngredients: Wheat flour (atta), Salt, Edib-\nle vegetable oil. Nutritional Information per 100 g Energy 350" });
  assert.equal(r.found, true);
  assert.match(r.text, /Edible vegetable oil/);
  assert.doesNotMatch(r.text, /Energy 350/);
});

test("Open Food Facts entries map cleanly", () => {
  const p = fromOff({ code: "8901234567890", product_name: "Test Biscuit", brands: "Brand, Other", quantity: "100 g",
    nutriments: { "energy-kcal_100g": 480, fat_100g: 20, "saturated-fat_100g": 10, sugars_100g: 30, salt_100g: 1, proteins_100g: 6, fiber_100g: 2, carbohydrates_100g: 68 },
    ingredients_text_en: "Wheat flour, sugar, palm oil, salt", labels_tags: ["en:no-added-sugar"], categories_tags: ["en:snacks", "en:biscuits"] });
  assert.equal(p.n.sodiumMg, 400);
  assert.equal(p.brand, "Brand");
  assert.deepEqual(p.claims, ["no_added_sugar"]);
  const a = analyze(p);
  assert.equal(a.status, "ok");
  assert.equal(a.claims.find((c) => c.key === "no_added_sugar").status, "fail");
});

test("incomplete data asks for the nutrition table instead of guessing", () => {
  const a = analyze({ name: "Mystery", n: { energyKcal: 300 }, ingredientsText: "Ingredients: Rice" });
  assert.equal(a.status, "incomplete");
  assert.equal(a.need, "nutrition");
});

test("misread numbers lower confidence", () => {
  const a = analyze({ name: "Odd", n: { energyKcal: 150, fat: 30, satFat: 40, sugars: 10, carbs: 5, protein: 2, sodiumMg: 100 }, ingredientsText: "Ingredients: Corn, oil", source: "label" });
  assert.equal(a.confidence.level, "low");
  assert.ok(a.issues.some((i) => i.key === "satFat"));
  assert.ok(a.issues.some((i) => i.key === "energy"));
});

test("obvious unit slips in the data are fixed and listed", () => {
  const oats = analyze({ name: "Rolled oats", unit: "g", n: { energyKcal: 387, fat: 6.9, satFat: 1.7, carbs: 66, sugars: 1, fibre: 10, protein: 13, sodiumMg: 9500 }, ingredientsText: "Rolled Oats (100%)" });
  assert.equal(oats.n.sodiumMg, 9.5);
  assert.ok(oats.issues.some((i) => /nothing salty/.test(i.text)));
  assert.ok(oats.score >= 80, `oats ${oats.score}`);
  const noodles = analyze({ name: "Noodles", unit: "g", n: { energyKcal: 440, fat: 17, satFat: 8, carbs: 62, sugars: 3, fibre: 2, protein: 8, sodiumMg: 1698200 }, ingredientsText: "Refined wheat flour, palm oil, salt" });
  assert.equal(noodles.n.sodiumMg, 1698.2);
  const kj = analyze({ name: "Noodles", unit: "g", n: { energyKcal: 1787, fat: 15.3, satFat: 7.5, carbs: 63.5, sugars: 2.6, fibre: 2.6, protein: 8.6, sodiumMg: 1232 }, ingredientsText: "Refined wheat flour, palm oil, salt" });
  assert.equal(Math.round(kj.n.energyKcal), 427);
  const salty = analyze({ name: "Bhujia", unit: "g", n: { energyKcal: 560, fat: 35, satFat: 12, carbs: 45, sugars: 2, fibre: 5, protein: 12, sodiumMg: 1000 }, ingredientsText: "Gram flour, edible vegetable oil, salt, spices" });
  assert.equal(salty.n.sodiumMg, 1000);
  assert.ok(!salty.issues.some((i) => /Read as/.test(i.text)));
});

test("NOVA uses categories, additive classes and Open Food Facts when the list can't be read", () => {
  const P = (ingredientsText, extra = {}) => analyze({ name: "x", unit: "g", n: { energyKcal: 300, fat: 10, satFat: 5, carbs: 40, sugars: 5, fibre: 2, protein: 10, sodiumMg: 200 }, ingredientsText, ...extra }).parts.processing;
  assert.equal(P("Milk solids, citric acid", { categories: ["en:dairies", "en:cheeses"] }).nova, 3);
  assert.equal(P("Honey, cinnamon", { categories: ["en:sweeteners", "en:honeys"] }).nova, 2);
  const fr = P("Sucre, huile de palme, noisettes 13%, cacao maigre, lait écrémé en poudre, lactosérum en poudre, émulsifiants: lécithines [soja], vanilline", { offNova: 4 });
  assert.equal(fr.nova, 4);
  assert.equal(fr.source, "off");
  assert.equal(P("Orange juice, potassium metabisulphite (224)").nova, 3);
  assert.equal(P("Water, salt, thickener (508)").nova, 4);
  assert.equal(P("Moong dal, edible vegetable oil", { kind: "fat" }).nova, 3);
  assert.equal(P("Refined sunflower oil, antioxidant (319)", { kind: "fat" }).nova, 2);
});

test("foreign-language lists are read from Open Food Facts' English ids", () => {
  const ids = [{ id: "en:sugar" }, { id: "en:palm-oil" }, { id: "en:hazelnut", percent: 13 }, { id: "en:emulsifier", ingredients: [{ id: "en:e322" }] }];
  assert.equal(ingredientsFromIds(ids), "sugar, palm oil, hazelnut (13%), emulsifier (E322)");
  const p = fromOff({ code: "1", product_name: "Pâte", ingredients_text: "Sucre, huile de palme", ingredients_lc: "fr", ingredients: ids, nutriments: { "energy-kcal_100g": 539, fat_100g: 31, "saturated-fat_100g": 11, sugars_100g: 56, proteins_100g: 6, salt_100g: 0.1 } });
  assert.equal(p.ingredientsFrom, "ids");
  const a = analyze(p);
  assert.equal(a.parts.processing.nova, 4);
  assert.ok(a.parts.ingredients.items.some((i) => /Sugar/i.test(i.text)));
});

test("phone reading slips in ingredient lists are repaired", () => {
  const r = parseIngredients("Ingredients: Refined Wheat Flour (Maida), Sugar, Raising Agents (503(ii), 500(1)), lodised Salt, Humectant (451(i. Colour (150d).");
  assert.ok(r.additives.some((a) => a.code === "500i"), r.additives.map((a) => a.code).join());
  assert.ok(r.flat.some((i) => /^Iodised Salt$/i.test(i.name)));
  assert.ok(r.additives.some((a) => a.code === "150d"));
  assert.deepEqual(detectClaims("*%RDA per serve is based on a 2000 kcal diet."), []);
  assert.deepEqual(detectClaims("Diet chiwda"), ["low_calorie"]);
});
