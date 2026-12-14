// The score screen: the number, why it is what it is, and everything behind it.

import { h, icon, ring, stars, fmt } from "./dom.js";
import { Native } from "../native.js";
import { Store } from "../store.js";
import { score, saveScored, alternatives, askClaudeText, lookup } from "../flows.js";
import { shareCard } from "./sharecard.js";
import { ADDITIVES, GOALS, ALLERGENS } from "../engine/index.js";

const CAT_STYLE = {
  whole_grain: "good", legume: "good", nut_seed: "good", fruit_veg: "good", dairy: "good", culture: "good",
  sugar: "bad", refined_flour: "bad", refined_grain: "bad", refined_starch: "bad", hydrogenated: "bad", interesterified: "bad",
  palm: "bad", veg_fat: "bad", refined_oil: "bad", protein_isolate: "bad",
};
const CAT_NAME = {
  whole_grain: "Whole grain", legume: "Pulse / legume", nut_seed: "Nut or seed", fruit_veg: "Fruit or vegetable", dairy: "Dairy",
  culture: "Live culture", sugar: "Sugar or syrup", refined_flour: "Refined flour", refined_grain: "Refined grain",
  refined_starch: "Refined starch", hydrogenated: "Hydrogenated fat", interesterified: "Interesterified fat", palm: "Palm oil",
  veg_fat: "Vegetable fat", refined_oil: "Refined oil", good_oil: "Oil or fat", protein_isolate: "Protein isolate",
  salt: "Salt", spice: "Spice or herb", water: "Water", cocoa: "Cocoa / coffee / tea", tuber: "Potato or tuber",
  flavour: "Flavouring", colour: "Colour", egg: "Egg", meat: "Meat or fish", other: "Other",
};
const CAT_WHY = {
  whole_grain: "Whole grains keep their fibre, vitamins and minerals. They are linked to lower risk of diabetes and heart disease.",
  legume: "Pulses add protein and fibre and count towards Nutri-Score's fruit, vegetables and legumes.",
  nut_seed: "Nuts and seeds bring healthy fats, protein and fibre.",
  fruit_veg: "Fruit and vegetables add fibre, vitamins and plant compounds.",
  sugar: "Added sugar in any form: sugar, glucose, syrups, jaggery, honey, maltodextrin. ICMR-NIN advises keeping it low.",
  refined_flour: "Maida has had its bran and germ removed, so it digests fast and raises blood sugar quickly.",
  refined_grain: "Refined grains like white rice, sooji and rice flour have less fibre than whole grains.",
  refined_starch: "Pure starch adds calories with little else.",
  hydrogenated: "Hydrogenated fats (vanaspati, shortening) are the main source of trans fat, which raises heart-disease risk.",
  interesterified: "A chemically rearranged fat used to replace trans fat. Its long-term effects are less studied.",
  palm: "Palm oil is about half saturated fat.",
  veg_fat: "An industrial fat blend, often palm-based.",
  refined_oil: "Refined vegetable oil. It adds fat and calories.",
  protein_isolate: "An industrially extracted protein, a sign of ultra-processing.",
};
const PART_TEXT = {
  nutrition: "Nutri-Score 2023 (energy, sugar, saturated fat and salt against fibre, protein and fruit, vegetables and legumes), plus trans fat, added sugar and the carb-to-fibre ratio.",
  ingredients: "Half on what the food is made of, weighted by how much of each ingredient there is; half on the risk of its additives.",
  processing: "NOVA: how industrially processed the food is. Ultra-processed foods (group 4) are linked to many health problems.",
};

export function renderResult(App, params) {
  const entry = Store.get(params.id);
  if (!entry) {
    App.bar("Not found");
    App.main.append(h("div", { class: "glass card" }, "This product is no longer saved."));
    return;
  }
  const p = entry.product;
  const a = score(p);
  // Keep the list's badge in step with the current engine and profile.
  if (a.status === "ok" && (!entry.summary || entry.summary.score !== a.score)) saveScored(p, a);
  App.bar(p.name || "Result", [
    a.status === "ok" ? h("button", { class: "icon-btn", "aria-label": "Share", id: "shareBtn", onclick: () => doShare(App, p, a) }, icon("share")) : null,
  ], { small: true });
  const m = App.main;
  m.append(headCard(p, a));
  if (a.status !== "ok") {
    m.append(h("div", { class: "glass card stack", style: { marginTop: "12px" } },
      h("h2", { class: "h2" }, "Not enough to score yet"),
      h("p", { class: "muted small" }, a.message),
      h("button", { class: "btn primary block", onclick: () => App.go("label", { prefill: p, reason: a.message }) }, icon("camera"), "Photograph the label"),
    ));
    m.append(actions(App, p, a, entry));
    return;
  }
  m.append(scoreCard(App, a));
  m.append(reasonsCard(App, a));
  if (a.personal.length) m.append(personalCard(App, a));
  else m.append(h("button", { class: "link", style: { margin: "6px 4px" }, onclick: () => App.go("profile") }, "Add your goals and allergies for personal flags"));
  m.append(partsCard(App, a));
  m.append(details(App, p, a));
  m.append(actions(App, p, a, entry));
  if (params.fresh && Store.settings().shopMode) App.toast("Added to this trip's ranked list.");
}

function headCard(p, a) {
  const img = p.image ? h("img", { src: p.image, alt: "", onload: () => console.log("IMG ok"), onerror: (e) => {
    console.log(`IMG failed ${p.image}`);
    e.target.remove();
  } }) : null;
  const conf = a.confidence ? h("span", { class: `conf ${a.confidence.level}` }, icon(a.confidence.level === "high" ? "check" : "info", 14), `${a.confidence.level[0].toUpperCase()}${a.confidence.level.slice(1)} confidence`) : null;
  return h("div", { class: "glass card result-head" }, img,
    h("div", { class: "grow stack", style: { gap: "6px" } },
      h("div", { class: "h2" }, p.name || "Unnamed product"),
      h("div", { class: "small muted" }, [p.brand, p.quantity, p.barcode].filter(Boolean).join(" · ")),
      h("div", { class: "chips" },
        h("span", { class: "chip" }, p.source === "label" ? "Read from label photo" : p.source === "manual" ? "Typed in" : "Open Food Facts"),
        conf,
        a.status === "ok" && a.confidence.level === "low" ? h("span", { class: "chip bad" }, "Provisional score") : null,
      ),
    ),
  );
}

function scoreCard(App, a) {
  const card = h("section", { class: "glass score-card", style: { marginTop: "12px" }, id: "scoreCard" },
    ring(a.score, a.verdictKey),
    h("div", { class: `verdict t-${a.verdictKey}`, id: "verdict" }, a.verdict),
    stars(a.stars),
    h("div", { class: "small muted" }, `Scored per ${a.per} · ${a.kind === "drink" ? "drink" : a.kind === "fat" ? "oils, ghee, nuts & seeds" : a.kind === "cheese" ? "cheese & paneer" : a.kind === "water" ? "water" : "food"} rules`),
  );
  if (a.capApplied) {
    const txt = a.capApplied.key === "anchor" ? `Held at ${a.capApplied.max}: nutrition is the anchor, and the rest can lift it by 20 points at most.` : `Capped at ${a.capApplied.max}: ${a.capApplied.text}.`;
    card.append(h("div", { class: "cap-note" }, txt));
  }
  if (a.warnings.length) {
    card.append(h("div", { class: "label", style: { marginTop: "6px" } }, "FSSAI proposed front-of-pack warnings"));
    card.append(h("div", { class: "hexes" }, a.warnings.map((w) => h("div", { class: "hex", title: w.basis }, h("i", {}, "HIGH"), `${w.label.replace("High ", "").replace(/^./, (c) => c.toUpperCase())} ${fmt(w.value, w.unit === "mg" ? 0 : 1)} ${w.unit}`))));
    card.append(h("div", { class: "tiny muted" }, `Limits per ${a.per}: ${a.warnings.map((w) => `${w.key} ${w.limit} ${w.unit}`).join(", ")}. Proposed, not final.`));
  }
  return card;
}

function reasonRow(r) {
  const pts = Math.round(r.impact);
  return h("div", { class: "reason" },
    h("span", { class: "dot " + (r.type === "bad" ? "bad" : r.type === "good" ? "good" : "info") }),
    h("div", { class: "grow" }, h("div", { class: "what" }, r.text), r.detail ? h("div", { class: "why" }, r.detail) : null),
    pts ? h("span", { class: "pts " + (pts < 0 ? "neg" : "pos") }, `${pts > 0 ? "+" : ""}${pts}`) : null,
  );
}

function reasonsCard(App, a) {
  const card = h("section", { class: "glass card", style: { marginTop: "12px" }, id: "reasons" },
    h("div", { class: "row between" }, h("h2", { class: "h2" }, "Why this score"), h("button", { class: "link", onclick: () => App.go("how") }, "How it works")),
  );
  if (a.top.bad.length) card.append(h("div", { class: "label", style: { marginTop: "10px" } }, "Pulling it down"), h("div", { class: "reasons" }, a.top.bad.map(reasonRow)));
  if (a.top.good.length) card.append(h("div", { class: "label", style: { marginTop: "12px" } }, "In its favour"), h("div", { class: "reasons" }, a.top.good.map(reasonRow)));
  if (a.hints.length) card.append(h("p", { class: "small muted", style: { marginTop: "10px" } }, a.hints[0]));
  card.append(h("p", { class: "tiny muted", style: { marginTop: "8px" } }, "Numbers show about how many of the 100 points each item costs or adds."));
  return card;
}

function personalCard(App, a) {
  const prof = Store.activeProfile();
  return h("section", { class: "glass card", style: { marginTop: "12px" }, id: "personal" },
    h("div", { class: "row between" }, h("h2", { class: "h2" }, `For ${prof.name}`), h("button", { class: "link", onclick: () => App.go("profile") }, "Edit")),
    h("div", {}, a.personal.map((f) => h("div", { class: "flag" }, h("span", { class: `lv ${f.level}` }), h("div", {}, h("div", { class: "h3" }, f.title), h("div", { class: "small muted" }, f.detail, f.goal && GOALS[f.goal] ? ` (${GOALS[f.goal]})` : ""))))),
    h("p", { class: "tiny muted" }, "These flags are personal. They don't change the score."),
  );
}

function partsCard(App, a) {
  const P = a.parts;
  const part = (key, title, pts, weight, extra, note) => h("div", { class: "part" },
    h("div", { class: "row between" }, h("div", { class: "h3 row", style: { gap: "6px" } }, title, extra || ""), h("div", { class: "small", style: { whiteSpace: "nowrap" } }, h("b", {}, String(Math.round(pts))), "/100 · ", `${weight}%`)),
    h("div", { class: "bar" }, h("i", { style: { width: `${Math.max(2, pts)}%`, background: pts >= 65 ? "var(--v-good)" : pts >= 50 ? "var(--v-okay)" : pts >= 30 ? "var(--v-poor)" : "var(--v-avoid)" } })),
    note ? h("div", { class: "small", style: { marginTop: "5px" } }, note) : null,
    h("div", { class: "tiny muted", style: { marginTop: "4px" } }, PART_TEXT[key]),
  );
  return h("section", { class: "glass card", style: { marginTop: "12px" }, id: "parts" },
    h("h2", { class: "h2" }, "Score breakdown"),
    part("nutrition", "Nutrition", P.nutrition.points, P.nutrition.weight, h("span", { class: `grade g-${P.nutrition.grade}`, title: "Nutri-Score" }, P.nutrition.grade)),
    part("ingredients", "Ingredients", P.ingredients.points, P.ingredients.weight, null, P.ingredients.known ? `What it's made of: ${Math.round(P.ingredients.quality)}/100 · Additives: ${Math.round(P.ingredients.additives)}/100` : "No ingredient list, so this part is neutral."),
    part("processing", "Processing", P.processing.points, P.processing.weight, P.processing.nova ? h("span", { class: "chip" }, `NOVA ${P.processing.nova}`) : null),
  );
}

function sec(title, body, { open = false, id } = {}) {
  return h("details", { class: "glass sec", style: { marginTop: "12px" }, open, id }, h("summary", {}, title, icon("chevron", 18)), h("div", { class: "body" }, body));
}

function details(App, p, a) {
  const frag = h("div", {});
  const n = a.n;
  const ps = a.perServing;
  const rows = [["Energy", "energyKcal", "kcal", 0], ["Protein", "protein", "g"], ["Carbohydrate", "carbs", "g"], ["  Sugars", "sugars", "g"], ["  Added sugars", "addedSugars", "g"], ["Fat", "fat", "g"], ["  Saturated fat", "satFat", "g"], ["  Trans fat", "transFat", "g", 2], ["Fibre", "fibre", "g"], ["Sodium", "sodiumMg", "mg", 0], ["Salt (sodium × 2.5)", "salt", "g", 2]];
  const val = (src, k) => (k === "salt" ? (src.sodiumMg != null ? (src.sodiumMg * 2.5) / 1000 : null) : src[k]);
  frag.append(sec("Nutrition facts", h("table", { class: "nut" },
    h("tr", {}, h("th", {}, ""), h("th", {}, `Per ${a.per}`), ps ? h("th", {}, `Per serving (${a.serving.size} ${a.serving.unit})`) : null),
    rows.map(([label, k, u, d = 1]) => h("tr", {}, h("td", {}, label), h("td", {}, val(n, k) != null ? `${fmt(val(n, k), d)} ${u}` : "–"), ps ? h("td", {}, val(ps, k) != null ? `${fmt(val(ps, k), d)} ${u}` : "–") : null)),
  ), { id: "secNutrition" }));

  const parsed = a.parsed;
  if (parsed && parsed.flat.length) {
    const chips = parsed.flat.filter((i) => !i.statement).map((i) => {
      const st = i.codes?.length || i.cls ? "add" : CAT_STYLE[i.category] || "";
      return h("button", { class: `ing ${st}`, onclick: () => ingredientSheet(App, i) }, i.name, h("small", {}, i.shareKnown ? `${fmt(i.share, 1)}%` : `~${Math.max(1, Math.round(i.share))}%`));
    });
    frag.append(sec(`Ingredients (${parsed.count})`, h("div", {},
      h("p", { class: "tiny muted" }, "Green helps, red hurts, orange is an additive. Percentages with ~ are estimated from the order on the label (heaviest first)."),
      p.ingredientsFrom === "ids" ? h("p", { class: "tiny muted" }, "The pack's list isn't in English; this is Open Food Facts' English reading of it.") : null,
      h("div", {}, chips),
      parsed.contains.length ? h("p", { class: "small" }, h("b", {}, "Contains: "), parsed.contains.map((k) => ALLERGENS[k]?.label || k).join(", ")) : null,
      parsed.mayContain.length ? h("p", { class: "small" }, h("b", {}, "May contain: "), parsed.mayContain.map((k) => ALLERGENS[k]?.label || k).join(", ")) : null,
    ), { id: "secIngredients" }));
    const adds = a.parts.ingredients.additiveList;
    frag.append(sec(`Additives (${adds.length})`, adds.length ? h("div", {}, adds.map((x) => h("button", { class: "add-row", onclick: () => additiveSheet(App, x.code) },
      h("span", { class: `risk ${x.risk}` }, x.risk === "none" ? "No risk" : x.risk === "unknown" ? "Unrated" : x.risk[0].toUpperCase() + x.risk.slice(1)),
      h("div", { class: "grow" }, h("div", { class: "h3" }, `${x.name}${/^\d/.test(x.code) ? ` (INS ${x.code})` : ""}`), h("div", { class: "small muted" }, x.why)),
    ))) : h("p", { class: "small muted" }, "No additives found."), { id: "secAdditives" }));
    const P = a.parts.processing;
    frag.append(sec(`Processing: NOVA ${P.nova ?? "?"}`, h("div", { class: "small" },
      h("p", {}, { 1: "Unprocessed or minimally processed.", 2: "A culinary ingredient (oil, ghee, sugar, salt) meant for cooking.", 3: "Processed: made by adding salt, sugar or oil to whole foods.", 4: "Ultra-processed: made with industrial ingredients and additives you wouldn't use at home." }[P.nova] || ""),
      P.markers.length ? h("p", { class: "muted" }, "Signs: ", P.markers.join(", ")) : null,
    ), { id: "secNova" }));
  }

  if (a.claims.length) {
    frag.append(sec(`Claims check (${a.claims.length})`, h("div", {},
      a.claims.map((c) => h("div", { class: "claim" }, h("span", { class: `st ${c.status}` }, { ok: "Holds up", fail: "Misleading", check: "Doubtful", info: "Note" }[c.status]), h("div", {}, h("div", { class: "h3" }, `“${c.claim}”`), h("div", { class: "small muted" }, c.text)))),
      h("p", { class: "tiny muted" }, "Checked against FSSAI's Advertising and Claims Regulations."),
    ), { open: a.claims.some((c) => c.status === "fail"), id: "secClaims" }));
  }

  const issues = a.issues;
  frag.append(sec("Data quality", h("div", {},
    h("p", { class: "small" }, `Confidence: ${a.confidence.level} (${a.confidence.value}/100).`),
    issues.map((i) => h("div", { class: `issue ${i.level}` }, icon("warn", 16), i.text)),
    a.confidence.notes.map((t) => h("p", { class: "small muted" }, t)),
    h("p", { class: "tiny muted" }, `Nutri-Score ${a.nutriscore.score} (${a.parts.nutrition.grade}). Raw total ${a.raw}. Engine ${a.version}.`),
    p.source === "off" ? h("p", { class: "tiny muted" }, "Product data from Open Food Facts contributors (Open Database License).") : null,
  ), { id: "secData" }));
  return frag;
}

function actions(App, p, a, entry) {
  const wrap = h("div", { class: "actions", style: { marginTop: "16px" } });
  if (a.status === "ok") {
    wrap.append(
      h("button", { class: "btn", id: "askClaude", onclick: () => {
        const t = askClaudeText(p, a, Store.activeProfile());
        const where = Native.shareText(t, "claude");
        if (where === "chooser") App.toast("Claude app not found, so pick where to send it.");
      } }, icon("spark"), "Ask Claude"),
      h("button", { class: "btn", onclick: () => pickCompare(App, entry.id) }, icon("compare"), "Compare"),
    );
    if (p.category) wrap.append(h("button", { class: "btn", id: "altBtn", onclick: () => showAlternatives(App, p, a) }, icon("leaf"), "Healthier options"));
  }
  wrap.append(h("button", { class: "btn", id: "editBtn", onclick: () => App.go("review", { product: JSON.parse(JSON.stringify(p)), editing: true }) }, icon("edit"), "Edit values"));
  wrap.append(h("button", { class: "btn", onclick: () => App.go("label", { prefill: JSON.parse(JSON.stringify(p)), reason: "Add photos to fill gaps or correct the data." }) }, icon("camera"), "Add label photo"));
  if (p.barcode && p.source === "off") wrap.append(h("button", { class: "btn", onclick: () => refresh(App, p) }, icon("download"), "Refresh data"));
  if (p.barcode && p.source !== "off") wrap.append(h("button", { class: "btn", onclick: () => Native.openUrl(`https://world.openfoodfacts.org/cgi/product.pl?type=add&code=${p.barcode}`) }, icon("open"), "Add to Open Food Facts"));
  wrap.append(h("button", { class: "btn danger", onclick: () => {
    Store.remove(entry.id);
    App.toast("Deleted.");
    App.home();
  } }, icon("trash"), "Delete"));
  return wrap;
}

async function refresh(App, p) {
  const done = App.busy("Checking Open Food Facts…");
  const r = await lookup(p.barcode);
  done();
  if (r.status === "found") {
    saveScored(r.product, score(r.product));
    App.render();
    App.toast("Updated.");
  } else App.toast(r.status === "offline" ? "No internet." : "No newer data.");
}

async function showAlternatives(App, p, a) {
  const done = App.busy("Finding better options in the same category…");
  const r = await alternatives(p, a.score);
  done();
  App.sheet((panel) => {
    panel.append(h("h2", { class: "h2" }, "Healthier options"), h("p", { class: "small muted" }, `Products in “${String(p.category).replace(/^en:/, "").replace(/-/g, " ")}” sold in India that score at least 5 points higher, from Open Food Facts.`));
    if (!r.ok) {
      panel.append(h("p", {}, r.reason === "offline" ? "Couldn't reach Open Food Facts." : "This product has no category to compare within."));
      return;
    }
    if (!r.items.length) {
      panel.append(h("p", {}, "Nothing scored higher in this category yet. It may already be one of the better picks."));
      return;
    }
    const list = h("div", { class: "plist" });
    for (const it of r.items) {
      list.append(h("button", { class: "pitem glass", onclick: () => {
        const id = saveScored(it.product, score(it.product));
        App.closeSheet();
        App.go("result", { id });
      } }, it.product.image ? h("img", { class: "thumb", src: it.product.image, alt: "" }) : h("div", { class: "thumb" }, icon("leaf")),
      h("div", { class: "grow" }, h("div", { class: "name" }, it.product.name || "Unnamed"), h("div", { class: "sub" }, it.product.brand || "")),
      h("div", { class: `badge bg-${it.verdictKey}` }, String(it.score), h("small", {}, it.verdict))));
    }
    panel.append(list);
  });
}

function pickCompare(App, id) {
  const others = Store.history().filter((e) => e.id !== id && e.summary);
  if (!others.length) {
    App.toast("Scan another product first, then compare.");
    return;
  }
  const picked = new Set();
  App.sheet((panel, close) => {
    const go = h("button", { class: "btn primary block", disabled: true, style: { marginTop: "12px" }, onclick: () => {
      close();
      App.go("compare", { ids: [id, ...picked] });
    } }, "Compare");
    const list = h("div", { class: "plist" });
    for (const e of others.slice(0, 40)) {
      const b = h("button", { class: "pitem glass", onclick: () => {
        if (picked.has(e.id)) picked.delete(e.id);
        else if (picked.size < 2) picked.add(e.id);
        b.querySelector(".pick").className = "pick" + (picked.has(e.id) ? " on" : "");
        go.disabled = picked.size < 1;
      } }, h("span", { class: "pick" }), h("div", { class: "grow" }, h("div", { class: "name" }, e.product.name || "Unnamed"), h("div", { class: "sub" }, e.product.brand || "")), h("div", { class: `badge bg-${e.summary.verdictKey}` }, String(e.summary.score), h("small", {}, e.summary.verdict)));
      list.append(b);
    }
    panel.append(h("h2", { class: "h2" }, "Compare with"), h("p", { class: "small muted" }, "Pick one or two."), list, go);
  });
}

export function additiveSheet(App, code) {
  const info = ADDITIVES[code] || ADDITIVES[String(code).replace(/[ivx]+$/, "")] || null;
  App.sheet((panel) => {
    if (!info) {
      panel.append(h("h2", { class: "h2" }, `INS ${code}`), h("p", {}, "This additive isn't in our list yet, so it counts as a small unknown."));
      return;
    }
    const risk = info.r;
    panel.append(
      h("div", { class: "row" }, h("span", { class: `risk ${risk}` }, risk === "none" ? "No risk" : risk[0].toUpperCase() + risk.slice(1) + " risk"), /^\d/.test(code) ? h("span", { class: "chip" }, `INS ${code}`) : null),
      h("h2", { class: "h2", style: { marginTop: "10px" } }, info.n),
      info.c ? h("p", { class: "small muted" }, `Used as: ${info.c.map((c) => c.replace(/-/g, " ")).join(", ")}`) : null,
      h("p", {}, info.w),
      h("p", { class: "small muted" }, `Source: ${info.s || "EFSA"}.`),
      info.vt ? h("p", { class: "small muted" }, `Vegetarian: ${info.vt === "yes" ? "yes" : info.vt === "no" ? "no, it is animal-derived" : "depends on the source"}.`) : null,
      h("p", { class: "tiny muted" }, risk === "high" ? "A high-risk additive caps the score at 49." : risk === "moderate" ? "Moderate risk takes 15 points off the additives part." : risk === "low" ? "Low risk takes 5 points off the additives part." : "No penalty."),
    );
  });
}

function ingredientSheet(App, i) {
  if (i.codes && i.codes.length === 1 && !i.children?.length) {
    additiveSheet(App, i.codes[0]);
    return;
  }
  App.sheet((panel) => {
    panel.append(
      h("span", { class: `chip ${CAT_STYLE[i.category] || ""}` }, CAT_NAME[i.category] || "Ingredient"),
      h("h2", { class: "h2", style: { marginTop: "10px" } }, i.name),
      i.notes?.length ? h("p", { class: "small muted" }, i.notes.join(", ")) : null,
      h("p", {}, i.shareKnown ? `Declared as ${fmt(i.share, 1)}% of the recipe.` : `About ${Math.max(1, Math.round(i.share))}% of the recipe, estimated from its place in the list.`),
      CAT_WHY[i.category] ? h("p", { class: "small" }, CAT_WHY[i.category]) : null,
      i.codes?.length ? h("div", { class: "chips" }, i.codes.map((c) => h("button", { class: "chip", onclick: () => additiveSheet(App, c) }, `INS ${c}`))) : null,
    );
  });
}

async function doShare(App, p, a) {
  try {
    const url = await shareCard(p, a);
    Native.shareImage(url, `${p.name || "This product"} scored ${a.score}/100 (${a.verdict}) on Barcode.`);
  } catch (e) {
    Native.shareText(`${p.name || "This product"} scored ${a.score}/100 (${a.verdict}) on Barcode. ${a.top.bad.map((r) => r.text).slice(0, 3).join("; ")}`);
  }
}
