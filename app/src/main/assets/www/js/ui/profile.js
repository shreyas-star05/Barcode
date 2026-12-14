// Profiles: goals, allergies and diet. Several profiles (for family members); one is active.

import { h, icon } from "./dom.js";
import { Store } from "../store.js";
import { GOALS, DIETS, ALLERGENS } from "../engine/index.js";

export function renderProfile(App) {
  const list = Store.profiles();
  const active = Store.activeProfile();
  const p = JSON.parse(JSON.stringify(active));
  App.bar("Profile");
  const m = App.main;
  m.append(h("div", { class: "glass card stack" },
    h("div", { class: "label" }, "Who is shopping?"),
    h("div", { class: "chips", id: "profileChips" },
      list.map((x) => h("button", { class: "chip" + (x.id === active.id ? " on" : ""), onclick: () => {
        Store.setActive(x.id);
        App.render();
      } }, x.name)),
      h("button", { class: "chip", id: "addProfile", onclick: () => {
        const id = `p${Date.now()}`;
        list.push({ id, name: `Person ${list.length + 1}`, goals: [], allergies: [], diet: "" });
        Store.saveProfiles(list);
        Store.setActive(id);
        App.render();
      } }, icon("plus", 16), "Add"),
    ),
    h("p", { class: "tiny muted", style: { margin: 0 } }, "Personal flags follow the active profile. Scores don't change."),
  ));

  const name = h("input", { class: "input", id: "pName", value: p.name, oninput: (e) => (p.name = e.target.value) });
  const toggles = (opts, key) => h("div", { class: "chips" }, Object.entries(opts).map(([k, label]) => h("button", { class: "chip" + (p[key].includes(k) ? " on" : ""), "data-k": k, onclick: (e) => {
    p[key] = p[key].includes(k) ? p[key].filter((x) => x !== k) : [...p[key], k];
    e.currentTarget.classList.toggle("on");
  } }, label)));
  const allergyOpts = Object.fromEntries(Object.entries(ALLERGENS).map(([k, v]) => [k, v.label]));
  const dietSeg = h("div", { class: "seg", id: "dietSeg" }, [["", "Any"], ...Object.entries(DIETS)].map(([k, l]) => h("button", { class: p.diet === k ? "on" : "", onclick: (e) => {
    p.diet = k;
    for (const b of e.target.parentNode.children) b.classList.toggle("on", b === e.target);
  } }, l)));
  m.append(h("div", { class: "glass card stack", style: { marginTop: "12px" } },
    h("div", { class: "field" }, h("label", { for: "pName" }, "Name"), name),
    h("div", { class: "label" }, "Goals"), toggles(GOALS, "goals"),
    h("div", { class: "label" }, "Allergies and intolerances"), toggles(allergyOpts, "allergies"),
    h("div", { class: "label" }, "Diet"), dietSeg,
  ));
  m.append(h("button", { class: "btn primary block", id: "saveProfile", style: { marginTop: "16px" }, onclick: () => {
    const all = Store.profiles().map((x) => (x.id === p.id ? { ...p, name: p.name.trim() || "Me" } : x));
    Store.saveProfiles(all);
    App.toast("Saved.");
    App.back();
  } }, "Save"));
  if (list.length > 1) m.append(h("button", { class: "btn danger block", style: { marginTop: "10px" }, onclick: () => {
    const rest = Store.profiles().filter((x) => x.id !== p.id);
    Store.saveProfiles(rest);
    Store.setActive(rest[0].id);
    App.render();
  } }, icon("trash"), `Remove ${p.name}`));
}
