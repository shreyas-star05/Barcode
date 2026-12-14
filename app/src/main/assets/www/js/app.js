// Barcode app shell: screens, back button, sheets, toasts, theme, and the hand-off from Android.

import { Native, onNative, on } from "./native.js";
import { Store } from "./store.js";
import { h, $, clear, icon } from "./ui/dom.js";
import { renderHome } from "./ui/home.js";
import { renderResult } from "./ui/result.js";
import { renderLabel, renderReview } from "./ui/label.js";
import { renderCompare, renderBasket } from "./ui/compare.js";
import { renderProfile } from "./ui/profile.js";
import { renderSettings, renderHow } from "./ui/settings.js";

const SCREENS = {
  home: renderHome,
  result: renderResult,
  label: renderLabel,
  review: renderReview,
  compare: renderCompare,
  basket: renderBasket,
  profile: renderProfile,
  settings: renderSettings,
  how: renderHow,
};

export const App = {
  info: {},
  stack: [],
  sheetOpen: null,
  main: null,
  top: null,

  go(name, params = {}, { replace = false } = {}) {
    if (replace) this.stack.pop();
    this.stack.push({ name, params });
    this.render();
  },
  home() {
    this.stack = [{ name: "home", params: {} }];
    this.render();
  },
  back() {
    if (this.sheetOpen) {
      this.closeSheet();
      return true;
    }
    if (this.stack.length > 1) {
      this.stack.pop();
      this.render();
      return true;
    }
    return false;
  },
  current() {
    return this.stack[this.stack.length - 1];
  },
  render() {
    const cur = this.current();
    clear(this.main);
    clear(this.top);
    this.main.scrollTop = 0;
    try {
      SCREENS[cur.name](this, cur.params);
    } catch (e) {
      console.error(e);
      this.main.append(h("div", { class: "glass card" }, h("p", {}, "Something went wrong on this screen."), h("pre", { class: "tiny" }, String(e && e.stack ? e.stack : e))));
    }
    console.log(`SCREEN ${cur.name}`);
  },
  /** Top bar: back button (when there is somewhere to go back to), title, and right-side buttons. */
  bar(title, right = [], { small = false } = {}) {
    const kids = [];
    if (this.stack.length > 1) kids.push(h("button", { class: "icon-btn plain", "aria-label": "Back", onclick: () => this.back() }, icon("back")));
    kids.push(h("div", { class: "title" + (small ? " sm" : "") }, title));
    kids.push(...right);
    this.top.append(...kids);
  },
  toast(msg, ms = 2600) {
    const t = h("div", { class: "toast", role: "status" }, msg);
    document.body.append(t);
    setTimeout(() => t.remove(), ms);
  },
  busy(msg) {
    const b = h("div", { class: "busy" }, h("div", { class: "box" }, h("div", { class: "spin" }), h("div", {}, msg)));
    document.body.append(b);
    return () => b.remove();
  },
  sheet(build) {
    this.closeSheet();
    const panel = h("div", { class: "sheet-panel", role: "dialog" }, h("div", { class: "grab" }));
    const wrap = h("div", { class: "sheet" }, h("div", { class: "sheet-scrim", onclick: () => this.closeSheet() }), panel);
    build(panel, () => this.closeSheet());
    $("#layer").append(wrap);
    this.sheetOpen = wrap;
    return panel;
  },
  closeSheet() {
    if (this.sheetOpen) this.sheetOpen.remove();
    this.sheetOpen = null;
  },
  applyTheme() {
    const pref = Store.settings().theme;
    const night = pref === "dark" || (pref === "system" && (this.info.night ?? window.matchMedia("(prefers-color-scheme: dark)").matches));
    document.documentElement.dataset.theme = night ? "dark" : "light";
    try {
      window.BarcodeNative?.setBars?.(!night);
    } catch (e) {
      /* browser preview */
    }
    console.log(`THEME ${night ? "dark" : "light"}`);
  },
  setInsets(top, bottom) {
    document.documentElement.style.setProperty("--it", `${top || 0}px`);
    document.documentElement.style.setProperty("--ib", `${bottom || 0}px`);
    if (top || bottom) console.log(`INSETS top=${Math.round(top || 0)} bottom=${Math.round(bottom || 0)}`);
  },
};

window.Barcode = {
  onNative,
  back: () => App.back(),
  app: App,
};

function boot() {
  App.main = $("#main");
  App.top = $("#top");
  App.info = Native.ready();
  if (App.info.lite) document.documentElement.dataset.lite = "1";
  App.setInsets(App.info.insetTop, App.info.insetBottom);
  App.applyTheme();
  on("insets", (d) => App.setInsets(d.top, d.bottom));
  on("night", (d) => {
    App.info.night = d.night;
    App.applyTheme();
  });
  on("open", (d) => route(d));
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => App.applyTheme());
  App.home();
  route(App.info);
  console.log("READY");
}

/** Launch actions: app shortcuts ("scan", "label") and test hooks from the debug build. */
function route(d) {
  if (!d) return;
  if (d.action === "scan") import("./ui/home.js").then((m) => m.startScan(App));
  if (d.action === "label") App.go("label", {});
  if (d.demo) import("./demo.js").then((m) => m.runDemo(App, d)).catch((e) => console.error(e));
  if (d.lookup) import("./ui/home.js").then((m) => m.handleBarcode(App, String(d.lookup)));
  if (d.ocrtest) import("./demo.js").then((m) => m.ocrTest(App, d.ocrtest));
}

window.addEventListener("error", (e) => console.error(`JSERROR ${e.message} at ${e.filename}:${e.lineno}`));
window.addEventListener("unhandledrejection", (e) => console.error(`JSERROR ${e.reason}`));
boot();
