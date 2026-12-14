// Compare 2-3 products side by side, and the shop-mode ranked list.

import { h, icon, fmt } from "./dom.js";
import { Store } from "../store.js";
import { score } from "../flows.js";

export function renderCompare(App, params) {
  App.bar("Compare");
  const items = (params.ids || []).map((id) => Store.get(id)).filter(Boolean).map((e) => ({ e, a: score(e.product) })).filter((x) => x.a.status === "ok");
  if (items.length < 2) {
    App.main.append(h("div", { class: "glass card" }, "Pick at least two scored products to compare."));
    return;
  }
  const best = Math.max(...items.map((x) => x.a.score));
  const winner = items.find((x) => x.a.score === best);
  App.main.append(h("div", { class: "glass card", id: "cmpWinner" },
    h("div", { class: "label" }, "Better pick"),
    h("div", { class: "h2", style: { marginTop: "4px" } }, winner.e.product.name),
    h("div", { class: "small muted" }, items.length === 2 && Math.abs(items[0].a.score - items[1].a.score) < 5 ? "They're close. Check the rows below for what matters to you." : `Scores ${best}/100, ${best - Math.min(...items.map((x) => x.a.score))} points ahead.`),
  ));
  const rows = [
    ["Score", (x) => x.a.score, "high", (v) => `${v}`],
    ["Verdict", (x) => x.a.verdict, null],
    ["Nutri-Score", (x) => x.a.parts.nutrition.grade, null],
    ["NOVA", (x) => x.a.parts.processing.nova ?? "?", "low"],
    ["Energy", (x) => x.a.n.energyKcal, "low", (v) => `${fmt(v, 0)} kcal`],
    ["Sugar", (x) => x.a.n.sugars, "low", (v) => `${fmt(v)} g`],
    ["Added sugar", (x) => x.a.n.addedSugars, "low", (v) => `${fmt(v)} g`],
    ["Sat. fat", (x) => x.a.n.satFat, "low", (v) => `${fmt(v)} g`],
    ["Salt", (x) => (x.a.n.sodiumMg != null ? (x.a.n.sodiumMg * 2.5) / 1000 : null), "low", (v) => `${fmt(v, 2)} g`],
    ["Protein", (x) => x.a.n.protein, "high", (v) => `${fmt(v)} g`],
    ["Fibre", (x) => x.a.n.fibre, "high", (v) => `${fmt(v)} g`],
    ["Additives", (x) => x.a.parts.ingredients.additiveList.filter((a) => a.risk !== "none").length, "low", (v) => `${v} of concern`],
    ["FSSAI warnings", (x) => x.a.warnings.length, "low", (v) => (v ? `${v}` : "none")],
  ];
  const table = h("table", { class: "cmp" },
    h("tr", {}, h("th", {}, ""), items.map((x) => h("th", {}, h("button", { class: "link", style: { padding: 0, textAlign: "center" }, onclick: () => App.go("result", { id: x.e.id }) }, x.e.product.name || "Unnamed")))),
    rows.map(([label, get, better, show]) => {
      const vals = items.map(get);
      const nums = vals.filter((v) => typeof v === "number" && Number.isFinite(v));
      const target = better === "high" ? Math.max(...nums) : better === "low" ? Math.min(...nums) : null;
      return h("tr", {}, h("td", {}, label), vals.map((v) => h("td", { class: target != null && v === target && nums.length > 1 && new Set(nums).size > 1 ? "best" : "" }, v == null ? "–" : show ? show(v) : String(v))));
    }),
  );
  App.main.append(h("div", { class: "glass card", style: { marginTop: "12px", overflowX: "auto" } }, table, h("p", { class: "tiny muted" }, `Per ${items[0].a.per}. Green marks the better value in each row.`)));
}

export function renderBasket(App) {
  App.bar("This trip, ranked", [h("button", { class: "link", onclick: () => {
    Store.clearBasket();
    App.toast("List cleared.");
    App.back();
  } }, "Clear")]);
  const items = Store.basket().map((id) => Store.get(id)).filter(Boolean).map((e) => ({ e, a: score(e.product) })).filter((x) => x.a.status === "ok");
  items.sort((x, y) => y.a.score - x.a.score);
  if (!items.length) {
    App.main.append(h("div", { class: "glass card empty" }, "Scan products with Shop mode on, and they'll be ranked here."));
    return;
  }
  const list = h("div", { class: "plist" });
  items.forEach((x, i) => {
    list.append(h("button", { class: "pitem glass", onclick: () => App.go("result", { id: x.e.id }) },
      h("div", { class: "thumb" }, `#${i + 1}`),
      h("div", { class: "grow" }, h("div", { class: "name" }, x.e.product.name || "Unnamed"), h("div", { class: "sub" }, [x.e.product.brand, x.a.warnings.length ? `${x.a.warnings.length} FSSAI warning${x.a.warnings.length > 1 ? "s" : ""}` : null].filter(Boolean).join(" · "))),
      h("div", { class: `badge bg-${x.a.verdictKey}` }, String(x.a.score), h("small", {}, x.a.verdict))));
  });
  App.main.append(list);
  if (items.length >= 2) App.main.append(h("button", { class: "btn block", style: { marginTop: "12px" }, onclick: () => App.go("compare", { ids: items.slice(0, 3).map((x) => x.e.id) }) }, icon("compare"), "Compare the top 3"));
}
