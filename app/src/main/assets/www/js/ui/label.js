// Reading a label: take photos, read them on the phone (ML Kit, Mirage or both), then check the numbers.

import { h, icon, fmt } from "./dom.js";
import { Native } from "../native.js";
import { Store } from "../store.js";
import { readPhoto, mergeReads, mirageToOcr, score, saveScored } from "../flows.js";
import { sanityChecks, detectClaims, inferKind } from "../engine/index.js";

let draft = null;

const SLOTS = [
  { key: "nutrition", title: "Nutrition table", hint: "Required", icon: "scan" },
  { key: "ingredients", title: "Ingredients", hint: "Recommended", icon: "leaf" },
  { key: "front", title: "Front of pack", hint: "Optional: claims", icon: "image" },
];

export function renderLabel(App, params) {
  if (!draft || params.prefill !== draft.prefillRef || params.fresh) {
    draft = { prefillRef: params.prefill, product: JSON.parse(JSON.stringify(params.prefill || {})), shots: {}, reads: {} };
  }
  App.bar("Read the label");
  const m = App.main;
  if (params.reason) m.append(h("div", { class: "glass card small", style: { marginBottom: "12px" } }, icon("info", 18), " ", params.reason));
  const settings = Store.settings();
  const mirage = Native.mirageStatus();
  const engineSeg = h("div", { class: "seg", role: "tablist", id: "engineSeg" },
    [["mlkit", "ML Kit"], ["mirage", "Mirage"], ["both", "Compare both"]].map(([k, label]) => h("button", {
      class: settings.ocr === k ? "on" : "", disabled: k !== "mlkit" && !mirage.installed,
      onclick: () => {
        Store.setSetting("ocr", k);
        App.render();
      },
    }, label)),
  );
  m.append(h("div", { class: "glass card stack" },
    h("div", { class: "row between" }, h("div", { class: "h3" }, "Read text with"), !mirage.installed ? h("button", { class: "link", onclick: () => App.go("settings") }, "Get Mirage") : null),
    engineSeg,
    h("p", { class: "tiny muted", style: { margin: 0 } }, settings.ocr === "mlkit" || !mirage.installed ? "Google ML Kit reads English, Hindi and Marathi, on your phone." : settings.ocr === "mirage" ? "Mirage (22 MB, experimental) reads English text on your phone." : "Both read the same photo, side by side, so you can see which does better."),
  ));
  const grid = h("div", { class: "shots", style: { marginTop: "12px" } });
  for (const s of SLOTS) {
    const done = draft.reads[s.key];
    const tile = h("button", { class: "shot" + (done ? " done" : ""), id: `shot-${s.key}`, onclick: () => shoot(App, s.key) },
      draft.shots[s.key] ? h("img", { src: draft.shots[s.key], alt: "" }) : icon(s.icon, 26),
      h("div", {}, s.title),
      h("div", { class: "tiny muted" }, done ? summaryOf(s.key, done) : s.hint),
    );
    grid.append(tile);
  }
  m.append(grid);
  m.append(h("p", { class: "small muted", style: { margin: "12px 4px" } }, "Tip: fill the frame with the table, hold the phone flat, and avoid glare. Everything is read on your phone; photos aren't uploaded or kept."));
  const merged = mergeReads(Object.values(draft.reads));
  const can = Object.keys(merged.n).length > 0 || Object.keys(draft.product.n || {}).length > 0;
  m.append(h("button", { class: "btn primary block", id: "toReview", style: { marginTop: "6px" }, onclick: () => App.go("review", { product: buildProduct() }) }, can ? "Next: check the numbers" : "Skip photos and type it in"));
}

function summaryOf(key, r) {
  if (key === "nutrition") return r.nutritionFound ? `${r.nutritionFound} values read` : "No table found, try again";
  if (key === "ingredients") return r.ingredients ? "List read" : "No list found, try again";
  return r.claims.length ? `${r.claims.length} claim${r.claims.length > 1 ? "s" : ""} found` : "No claims found";
}

function buildProduct() {
  const p = draft.product;
  const merged = mergeReads([draft.reads.nutrition, draft.reads.ingredients, draft.reads.front].filter(Boolean));
  const out = JSON.parse(JSON.stringify(p));
  out.n = { ...(p.n || {}), ...merged.n };
  if (merged.ingredients) out.ingredientsText = merged.ingredients;
  if (merged.serving && !out.serving) out.serving = merged.serving;
  if (merged.unit) out.unit = merged.unit;
  // Claims come from the front of the pack only: a nutrition table or ingredient list mentions
  // "protein" or "diet" without the pack claiming anything.
  const claims = [...new Set([...(p.claims || []), ...(draft.reads.front ? draft.reads.front.claims : [])])];
  out.claims = claims;
  out.readHow = merged.how;
  return out;
}

function shoot(App, slot) {
  App.sheet((panel, close) => {
    const go = async (source) => {
      close();
      await capture(App, slot, source);
    };
    panel.append(
      h("h2", { class: "h2" }, SLOTS.find((s) => s.key === slot).title),
      h("div", { class: "stack", style: { marginTop: "12px" } },
        h("button", { class: "btn primary block", id: "srcCamera", onclick: () => go("camera") }, icon("camera"), "Take a photo"),
        h("button", { class: "btn block", id: "srcGallery", onclick: () => go("gallery") }, icon("image"), "Choose from gallery"),
      ),
    );
  });
}

async function capture(App, slot, source) {
  const engines = Native.mirageStatus().installed ? Store.settings().ocr : "mlkit";
  if (!Native.available) {
    pasteText(App, slot);
    return;
  }
  const done = App.busy("Reading the label on your phone…");
  const r = await Native.capture(source, engines);
  done();
  if (!r.ok) {
    if (r.error !== "cancelled") App.toast(`Couldn't read the photo: ${r.error}`);
    return;
  }
  const outs = (r.results || []).map((x) => ({ ...x, ocr: x.engine === "mirage" && x.ok ? mirageToOcr(x.json, x.w || r.w, x.h || r.h) : x.ocr }));
  const okOuts = outs.filter((x) => x.ok && x.ocr);
  if (!okOuts.length) {
    App.toast(`No text found. ${outs.map((x) => x.error).filter(Boolean).join(" ")}`);
    return;
  }
  const use = (o) => {
    draft.shots[slot] = r.preview || null;
    draft.reads[slot] = { ...readPhoto(o.ocr), engine: o.engine, ms: o.ms };
    console.log(`OCR slot=${slot} engine=${o.engine} ms=${o.ms} values=${draft.reads[slot].nutritionFound}`);
    App.render();
  };
  if (okOuts.length === 1 && outs.length === 1) {
    use(okOuts[0]);
    return;
  }
  compareSheet(App, outs, use);
}

function compareSheet(App, outs, use) {
  App.sheet((panel, close) => {
    panel.append(h("h2", { class: "h2" }, "ML Kit vs Mirage"), h("p", { class: "small muted" }, "Same photo, read by each. Pick the one to use."));
    const cols = h("div", { class: "ocr-cmp" });
    for (const o of outs) {
      const read = o.ok && o.ocr ? readPhoto(o.ocr) : null;
      cols.append(h("div", {},
        h("div", { class: "h3" }, o.engine === "mlkit" ? "ML Kit" : "Mirage"),
        h("div", { class: "tiny muted" }, o.ok ? `${o.ms} ms · ${read.nutritionFound} values${read.ingredients ? " · ingredients" : ""}` : `Failed: ${o.error}`),
        o.ok ? h("pre", {}, (o.ocr.text || "").slice(0, 1500)) : null,
        o.ok ? h("button", { class: "btn sm block", style: { marginTop: "8px" }, onclick: () => {
          close();
          use(o);
        } }, `Use ${o.engine === "mlkit" ? "ML Kit" : "Mirage"}`) : null,
      ));
    }
    panel.append(cols);
  });
}

/** Browser preview only: paste label text instead of taking a photo. */
function pasteText(App, slot) {
  App.sheet((panel, close) => {
    const ta = h("textarea", { class: "input", id: "pasteText", placeholder: "Paste the label text here" });
    panel.append(h("h2", { class: "h2" }, "Paste label text"), h("p", { class: "small muted" }, "Photos need the Android app. Here you can paste the text."), ta,
      h("button", { class: "btn primary block", style: { marginTop: "10px" }, id: "pasteGo", onclick: () => {
        const text = ta.value;
        const lines = text.split(/\n+/).map((t, i) => ({ text: t, box: [0, i * 24, 1000, i * 24 + 20], words: [] }));
        draft.reads[slot] = { ...readPhoto({ text, blocks: [{ lines }] }), engine: "paste", ms: 0 };
        close();
        App.render();
      } }, "Read it"));
  });
}

// ---------------- Review ----------------

const FIELDS = [
  ["energyKcal", "Energy", "kcal"], ["protein", "Protein", "g"], ["carbs", "Carbohydrate", "g"], ["sugars", "Total sugars", "g"],
  ["addedSugars", "Added sugars", "g"], ["fat", "Total fat", "g"], ["satFat", "Saturated fat", "g"], ["transFat", "Trans fat", "g"],
  ["fibre", "Fibre", "g"], ["sodiumMg", "Sodium", "mg"],
];
const KINDS = [["food", "Food"], ["drink", "Drink"], ["fat", "Oil, ghee, nuts"], ["cheese", "Cheese, paneer"], ["water", "Water"]];
const CLAIM_CHOICES = ["high_protein", "high_fibre", "no_added_sugar", "sugar_free", "low_fat", "trans_fat_free", "no_preservatives", "no_artificial_colours", "no_msg", "multigrain", "whole_grain", "millet", "natural", "baked", "real_fruit", "gluten_free", "no_maida", "no_palm_oil"];
const CLAIM_TEXT = { high_protein: "High protein", high_fibre: "High fibre", no_added_sugar: "No added sugar", sugar_free: "Sugar free", low_fat: "Low fat", trans_fat_free: "Zero trans fat", no_preservatives: "No preservatives", no_artificial_colours: "No artificial colours", no_msg: "No MSG", multigrain: "Multigrain", whole_grain: "Whole grain", millet: "Millet", natural: "Natural", baked: "Baked, not fried", real_fruit: "Real fruit", gluten_free: "Gluten free", no_maida: "No maida", no_palm_oil: "No palm oil" };

export function renderReview(App, params) {
  const p = params.product || {};
  p.n = p.n || {};
  const kind = p.kind || inferKind(p);
  p.kind = kind;
  App.bar(params.editing ? "Edit values" : "Check the numbers", [], { small: true });
  const m = App.main;
  const per = () => (p.kind === "drink" || p.kind === "water" ? "100 ml" : "100 g");
  const issuesBox = h("div", { id: "issues" });
  const fieldEls = {};
  const refresh = () => {
    const issues = sanityChecks(p.n, p.kind === "drink" || p.kind === "water");
    issuesBox.replaceChildren(...issues.map((i) => h("div", { class: `issue ${i.level}` }, icon("warn", 16), i.text)));
    for (const [k, el] of Object.entries(fieldEls)) el.classList.toggle("warn", issues.some((i) => i.key === k || (k === "energyKcal" && i.key === "energy")));
  };
  const name = h("input", { class: "input", id: "fName", value: p.name || "", placeholder: "e.g. Masala oats", oninput: (e) => (p.name = e.target.value) });
  const brand = h("input", { class: "input", id: "fBrand", value: p.brand || "", placeholder: "Brand", oninput: (e) => (p.brand = e.target.value) });
  m.append(h("div", { class: "glass card stack" },
    h("p", { class: "small muted", style: { margin: 0 } }, params.editing ? "Fix anything that's wrong. The score updates when you save." : "Check what was read against the pack and fix anything that's wrong. Leave a box empty if the label doesn't show it."),
    h("div", { class: "field" }, h("label", { for: "fName" }, "Product name"), name),
    h("div", { class: "field" }, h("label", { for: "fBrand" }, "Brand"), brand),
    h("div", { class: "field" }, h("label", {}, "What is it?"), h("div", { class: "seg", id: "kindSeg" }, KINDS.map(([k, l]) => h("button", { class: p.kind === k ? "on" : "", onclick: (e) => {
      p.kind = k;
      for (const b of e.target.parentNode.children) b.classList.toggle("on", b === e.target);
      perLabel.textContent = `Nutrition per ${per()}`;
      refresh();
    } }, l)))),
  ));
  const perLabel = h("div", { class: "h3" }, `Nutrition per ${per()}`);
  const grid = h("div", { class: "grid2" });
  for (const [k, label, unit] of FIELDS) {
    const how = p.readHow && p.readHow[k];
    const input = h("input", { class: "input", id: `n-${k}`, inputmode: "decimal", value: p.n[k] != null ? String(Math.round(p.n[k] * 100) / 100) : "", placeholder: "–", oninput: (e) => {
      const v = parseFloat(String(e.target.value).replace(",", "."));
      if (Number.isFinite(v) && v >= 0) p.n[k] = v;
      else delete p.n[k];
      refresh();
    } });
    const box = h("div", { class: "nf" }, h("label", { for: `n-${k}` }, `${label} (${unit})`, how ? h("em", {}, how.includes("column") ? "read" : "read*") : null), input);
    fieldEls[k] = box;
    grid.append(box);
  }
  const saltInput = h("input", { class: "input", id: "n-salt", inputmode: "decimal", placeholder: "or salt in g", oninput: (e) => {
    const v = parseFloat(String(e.target.value).replace(",", "."));
    if (Number.isFinite(v) && v >= 0) {
      p.n.sodiumMg = Math.round(v * 400);
      document.getElementById("n-sodiumMg").value = String(p.n.sodiumMg);
      refresh();
    }
  } });
  grid.append(h("div", { class: "nf" }, h("label", { for: "n-salt" }, "Salt (g), if no sodium"), saltInput));
  const serving = h("input", { class: "input", id: "fServing", inputmode: "decimal", value: p.serving?.size ? String(p.serving.size) : "", placeholder: "e.g. 30", oninput: (e) => {
    const v = parseFloat(e.target.value);
    p.serving = Number.isFinite(v) && v > 0 ? { size: v, unit: p.kind === "drink" || p.kind === "water" ? "ml" : "g" } : null;
  } });
  grid.append(h("div", { class: "nf" }, h("label", { for: "fServing" }, "Serving size (g or ml)"), serving));
  m.append(h("div", { class: "glass card stack", style: { marginTop: "12px" } }, perLabel, grid, issuesBox));

  const ta = h("textarea", { class: "input", id: "fIngredients", placeholder: "Ingredients: …", oninput: (e) => (p.ingredientsText = e.target.value) });
  ta.value = p.ingredientsText || "";
  m.append(h("div", { class: "glass card stack", style: { marginTop: "12px" } }, h("div", { class: "h3" }, "Ingredients"), ta, h("p", { class: "tiny muted", style: { margin: 0 } }, "Include the 'Contains' and 'May contain' lines; they are used for allergy flags.")));

  const claims = new Set(p.claims || []);
  const claimChips = h("div", { class: "chips", id: "claimChips" }, CLAIM_CHOICES.map((c) => h("button", { class: "chip" + (claims.has(c) ? " on" : ""), onclick: (e) => {
    if (claims.has(c)) claims.delete(c);
    else claims.add(c);
    e.target.classList.toggle("on");
    p.claims = [...claims];
  } }, CLAIM_TEXT[c])));
  m.append(h("div", { class: "glass card stack", style: { marginTop: "12px" } }, h("div", { class: "h3" }, "Claims on the pack"), h("p", { class: "tiny muted", style: { margin: 0 } }, "Tap the ones printed on the front. Barcode checks them against FSSAI's rules."), claimChips));

  m.append(h("button", { class: "btn primary block", id: "scoreIt", style: { marginTop: "16px" }, onclick: () => {
    p.claims = [...claims];
    if (!p.source || p.source === "label" || !params.editing) p.source = p.source === "off" ? "off" : "label";
    p.confirmed = true;
    if (!p.name) p.name = "Unnamed product";
    if (!p.barcode && !p.id) p.id = `l${Date.now()}`;
    delete p.readHow;
    const a = score(p);
    if (a.status !== "ok") {
      App.toast(a.message, 4000);
      return;
    }
    const id = saveScored(p, a);
    draft = null;
    // Leave the photo and review screens out of the back stack.
    App.stack = App.stack.filter((s) => !["label", "review", "result"].includes(s.name) || (s.name === "result" && s.params.id !== id));
    App.go("result", { id, fresh: true });
  } }, params.editing ? "Save and rescore" : "Score it"));
  refresh();
}
