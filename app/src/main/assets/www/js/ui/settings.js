// Settings, the Mirage experiment, and "How the score works".

import { h, icon } from "./dom.js";
import { Native, on } from "../native.js";
import { Store } from "../store.js";
import { CONFIG, ENGINE_VERSION } from "../engine/index.js";

let mirageProgress = null;
on("mirage", (d) => {
  mirageProgress = d;
  const el = document.getElementById("mirageState");
  if (el && d.state === "downloading") el.textContent = `Downloading… ${d.pct ?? 0}%`;
});

export function renderSettings(App) {
  App.bar("Settings");
  const m = App.main;
  const s = Store.settings();
  const ms = Native.mirageStatus();
  console.log(`MIRAGE supported=${ms.supported} installed=${ms.installed} reason=${ms.reason || ""}`);

  // Reading labels
  m.append(h("div", { class: "glass card stack" },
    h("div", { class: "h3" }, "Reading labels"),
    h("div", { class: "seg", id: "ocrSeg" }, [["mlkit", "ML Kit"], ["mirage", "Mirage"], ["both", "Compare both"]].map(([k, l]) => h("button", { class: s.ocr === k ? "on" : "", disabled: k !== "mlkit" && !ms.installed, onclick: () => {
      Store.setSetting("ocr", k);
      App.render();
    } }, l))),
    h("p", { class: "small muted", style: { margin: 0 } }, "ML Kit (Google) is the default. It reads English, Hindi and Marathi, fast and offline."),
  ));

  // Mirage experiment
  const state = h("div", { class: "small", id: "mirageState" }, !ms.supported ? `Not available: ${ms.reason || "this phone or build can't run it"}.` : ms.installed ? `Installed (${ms.sizeMB || 22} MB).` : "Not downloaded.");
  const card = h("div", { class: "glass card stack", style: { marginTop: "12px" }, id: "mirageCard" },
    h("div", { class: "row" }, icon("flask"), h("div", { class: "h3 grow" }, "Experiment: Mirage on-device vision"), h("span", { class: "chip ok" }, "Beta")),
    h("p", { class: "small muted", style: { margin: 0 } }, "Cactus Compute's 22 MB vision model (51M parameters, Apache 2.0). It reads Latin-script text only, so Hindi and Marathi labels still need ML Kit. Turn on 'Compare both' to see how it does on your labels."),
    state,
  );
  if (ms.supported && !ms.installed) {
    card.append(h("button", { class: "btn primary block", id: "mirageGet", onclick: async (e) => {
      e.currentTarget.disabled = true;
      state.textContent = "Downloading…";
      const r = await Native.mirageDownload();
      if (r.ok) {
        App.toast("Mirage is ready.");
        Store.setSetting("ocr", "both");
      } else App.toast(`Download failed: ${r.error || "unknown"}`);
      App.render();
    } }, icon("download"), "Download Mirage (22 MB)"));
  }
  if (ms.installed) {
    card.append(h("button", { class: "btn danger block", id: "mirageRemove", onclick: () => {
      Native.mirageRemove();
      Store.setSetting("ocr", "mlkit");
      App.toast("Mirage removed.");
      App.render();
    } }, icon("trash"), "Remove Mirage"));
  }
  m.append(card);

  // Look
  m.append(h("div", { class: "glass card stack", style: { marginTop: "12px" } },
    h("div", { class: "h3" }, "Look"),
    h("div", { class: "seg", id: "themeSeg" }, [["system", "Phone setting"], ["light", "Light"], ["dark", "Night"]].map(([k, l]) => h("button", { class: s.theme === k ? "on" : "", onclick: () => {
      Store.setSetting("theme", k);
      App.applyTheme();
      App.render();
    } }, l))),
  ));

  m.append(h("div", { class: "glass card stack", style: { marginTop: "12px" } },
    h("button", { class: "btn block", id: "howBtn", onclick: () => App.go("how") }, icon("info"), "How the score works"),
    h("button", { class: "btn danger block", onclick: () => {
      App.sheet((panel, close) => panel.append(h("h2", { class: "h2" }, "Clear all scanned products?"), h("p", { class: "small muted" }, "Profiles and settings stay."), h("button", { class: "btn danger block", onclick: () => {
        Store.clearHistory();
        close();
        App.toast("History cleared.");
      } }, "Clear history")));
    } }, icon("trash"), "Clear history"),
  ));

  m.append(h("div", { class: "glass card small muted stack", style: { marginTop: "12px" } },
    h("div", {}, `Barcode ${App.info.version || "web"} · scoring engine ${ENGINE_VERSION}`),
    h("div", {}, "Product data: Open Food Facts contributors (Open Database License). Additive names: Open Food Facts taxonomy."),
    h("div", {}, "Methods: Nutri-Score 2023 (Santé publique France), NOVA (Monteiro et al.), EFSA, IARC, FSSAI and ICMR-NIN. Text reading: Google ML Kit; Mirage by Cactus Compute (Apache 2.0). Fonts: Inter and Space Grotesk (SIL OFL)."),
    h("div", {}, "Barcode gives general information, not medical advice. Labels can change; the pack in your hand wins."),
  ));
}

export function renderHow(App) {
  App.bar("How the score works");
  const W = CONFIG.weights;
  const fs = CONFIG.fssai;
  const sec = (title, ...kids) => h("section", { class: "glass card prose", style: { marginTop: "12px" } }, h("h2", { class: "h2", style: { marginBottom: "8px" } }, title), ...kids);
  App.main.append(
    sec("The short version",
      h("p", {}, `Every product gets a score out of 100 from three parts: nutrition (${W.nutrition}%), ingredients (${W.ingredients}%) and processing (${W.processing}%). A few hard limits can cap it. The same product always gets the same score; your profile only adds flags.`),
      h("ul", {}, h("li", {}, "80–100 Excellent"), h("li", {}, "65–79 Good"), h("li", {}, "50–64 Okay"), h("li", {}, "30–49 Poor"), h("li", {}, "0–29 Avoid")),
      h("p", { class: "small muted" }, "This mirrors how Yuka (60% nutrition, 30% additives), EWG Food Scores (nutrition first, then ingredient concerns, then processing) and Truthin (nutrition, ingredients, processing) build theirs."),
    ),
    sec(`Nutrition · ${W.nutrition}%`,
      h("p", {}, "Starts from Nutri-Score 2023, the system used on packs in France and other EU countries: points against energy, sugar, saturated fat and salt, and points for fibre, protein and fruit, vegetables and legumes. Drinks, and oils, ghee, nuts and seeds, have their own rules."),
      h("p", {}, "The grade becomes 0–100: A 80–100, B 70–79, C 50–69, D 25–49, E 0–24. Then three things Nutri-Score leaves out:"),
      h("ul", {},
        h("li", {}, "Trans fat over 0.2 g per 100 g loses 10–30 points."),
        h("li", {}, "Added sugar over 10%, 25% or 50% of the calories loses 5, 10 or 15 points (ICMR-NIN 2024 advises about 5% for foods and 10% for drinks)."),
        h("li", {}, "For grain foods, a carb-to-fibre ratio of 10:1 or better gains 5 points (a sign of real whole grain); above 25:1 loses 5."),
      ),
    ),
    sec(`Ingredients · ${W.ingredients}%`,
      h("p", {}, h("b", {}, "Half is what it's made of. "), "Ingredients are listed heaviest first (an FSSAI rule), so each one's share of the recipe is estimated from its place in the list, or taken from the label when it shows a percentage. Good ingredients add points by share: whole grains and pulses +60, nuts and seeds +50, fruit and vegetables +50, dairy +15. Bad ones take points by share: sugar and syrups −80, maida −50, refined starch −40, palm oil −40, hydrogenated fat −150. A pinch counts for little; the main ingredient counts for a lot."),
      h("p", {}, h("b", {}, "Half is additives. "), "Each INS number has a risk level from EFSA, IARC and published research: high −40, moderate −15, low −5, none 0. Tap any additive in a result to see why."),
    ),
    sec(`Processing · ${W.processing}%`,
      h("p", {}, "NOVA group, worked out from the ingredients the way Open Food Facts does it: 1 unprocessed (100), 2 culinary ingredient (80), 3 processed (60), 4 ultra-processed (40, minus 5 for each extra sign such as emulsifiers, flavours or colours). A 2024 BMJ review linked ultra-processed food to 32 health problems."),
    ),
    sec("Hard limits",
      h("ul", {},
        h("li", {}, `A high-risk additive (e.g. aspartame, BHA, titanium dioxide, nitrites): capped at ${CONFIG.caps.highRiskAdditive}.`),
        h("li", {}, `Trans fat above 0.5 g per 100 g, or hydrogenated fat without trans fat shown under 0.2 g: capped at ${CONFIG.caps.transFat}.`),
        h("li", {}, `High in two or more of sugar, fat and salt by FSSAI's proposed limits: capped at ${CONFIG.caps.fssaiTwoOrMore}.`),
        h("li", {}, `Nutrition anchors the score: the other parts can lift it at most ${CONFIG.caps.aboveNutrition} points above the nutrition part (EWG's rule), so pure sugar can't look good just because it has no additives.`),
      ),
    ),
    sec("FSSAI warnings",
      h("p", {}, `FSSAI proposed red "High" warnings in August 2026, using ICMR-NIN thresholds. Per 100 g of food: added sugar over ${fs.solid.addedSugar} g, added fat over ${fs.solid.addedFat} g, salt over ${fs.solid.saltMg} mg. Per 100 ml of drink: ${fs.liquid.addedSugar} g, ${fs.liquid.addedFat} g and ${fs.liquid.saltMg} mg.`),
      h("p", { class: "small muted" }, "These aren't final. On 26 November 2026 the Supreme Court told FSSAI to base them on total sugar and saturated fat instead. Labels don't declare added fat, so Barcode estimates it from the oil and fat in the recipe."),
    ),
    sec("Claims and confidence",
      h("p", {}, "Front-of-pack claims like \"high protein\", \"no added sugar\", \"multigrain\" or \"natural\" are checked against FSSAI's Advertising and Claims Regulations."),
      h("p", {}, "The confidence badge drops when numbers are missing, when they don't add up (for example energy that doesn't match fat, carbs and protein), or when they were read from a photo and not yet checked by you. Low confidence marks the score as provisional."),
    ),
  );
}
