// Home: scan, photo of the label, type a barcode, shop mode, recent scans and compare.

import { h, icon, timeAgo } from "./dom.js";
import { Native } from "../native.js";
import { Store } from "../store.js";
import { cleanBarcode, validBarcode, lookup, score, saveScored, productId } from "../flows.js";

let selecting = false;
let picked = new Set();

export function renderHome(App) {
  const profile = Store.activeProfile();
  App.bar("Barcode", [
    h("button", { class: "icon-btn", "aria-label": `Profile: ${profile.name}`, onclick: () => App.go("profile") }, icon("user")),
    h("button", { class: "icon-btn", "aria-label": "Settings", onclick: () => App.go("settings") }, icon("gear")),
  ]);
  const m = App.main;
  const settings = Store.settings();

  m.append(
    h("section", { class: "glass hero" },
      h("div", {},
        h("h1", { class: "h1" }, "Is it good for you?"),
        h("p", { class: "muted small" }, "Scan a packaged food for a 0–100 score with the reasons behind it. Built on Nutri-Score, NOVA, additive research and FSSAI rules."),
      ),
      h("button", { class: "scan-btn", id: "scanBtn", onclick: () => startScan(App) }, icon("scan", 28), "Scan barcode"),
      h("div", { class: "alt-row" },
        h("button", { class: "btn", id: "labelBtn", onclick: () => App.go("label", {}) }, icon("camera"), "Photo of label"),
        h("button", { class: "btn", id: "typeBtn", onclick: () => typeBarcode(App) }, icon("keyboard"), "Type barcode"),
      ),
    ),
  );

  // Shop mode
  const basket = Store.basket();
  const sw = h("input", { type: "checkbox", id: "shopSwitch", checked: settings.shopMode, onchange: (e) => {
    Store.setSetting("shopMode", e.target.checked);
    App.toast(e.target.checked ? "Shop mode on: every scan joins a ranked list." : "Shop mode off.");
    App.render();
  } });
  m.append(
    h("div", { class: "glass toggle-card mt12", style: { marginTop: "12px" } },
      icon("cart"),
      h("div", { class: "grow" }, h("div", { class: "h3" }, "Shop mode"), h("div", { class: "small muted" }, settings.shopMode ? `${basket.length} item${basket.length === 1 ? "" : "s"} in this trip's list` : "Rank everything you scan in the shop")),
      settings.shopMode && basket.length ? h("button", { class: "btn sm", onclick: () => App.go("basket") }, "Ranked list") : null,
      h("label", { class: "switch", "aria-label": "Shop mode" }, sw, h("span")),
    ),
  );

  const hist = Store.history();
  const head = h("div", { class: "section-title" },
    h("span", { class: "label" }, "Recent"),
    hist.length >= 2 ? h("button", { class: "link", id: "cmpToggle", onclick: () => {
      selecting = !selecting;
      picked = new Set();
      App.render();
    } }, selecting ? "Cancel" : "Compare") : null,
  );
  m.append(head);
  if (selecting) {
    m.append(h("p", { class: "small muted", style: { margin: "0 4px 8px" } }, "Pick 2 or 3 products to compare."));
  }
  if (!hist.length) {
    m.append(h("div", { class: "glass card empty" }, h("p", {}, "Nothing scanned yet."), h("p", { class: "small" }, "Scan the barcode on any packaged food, or photograph its label if it isn't in the database.")));
  }
  const list = h("div", { class: "plist" });
  for (const e of hist.slice(0, 60)) list.append(productRow(App, e));
  m.append(list);
  if (selecting) {
    const go = h("button", { class: "btn primary block", style: { marginTop: "14px" }, disabled: picked.size < 2, id: "cmpGo", onclick: () => {
      const ids = [...picked];
      selecting = false;
      picked = new Set();
      App.go("compare", { ids });
    } }, `Compare ${picked.size || ""}`.trim());
    m.append(go);
  }
}

function productRow(App, e) {
  const p = e.product || {};
  const s = e.summary;
  const badge = s ? h("div", { class: `badge bg-${s.verdictKey}` }, String(s.score), h("small", {}, s.verdict)) : h("div", { class: "badge bg-none" }, "?", h("small", {}, "no data"));
  const thumb = p.image ? h("img", { class: "thumb", src: p.image, alt: "", loading: "lazy", onerror: (ev) => ev.target.replaceWith(h("div", { class: "thumb" }, icon("image"))) }) : h("div", { class: "thumb" }, icon(p.source === "label" ? "camera" : "scan"));
  const kids = [];
  if (selecting) kids.push(h("span", { class: "pick" + (picked.has(e.id) ? " on" : "") }, picked.has(e.id) ? icon("check", 16) : null));
  kids.push(thumb, h("div", { class: "grow" }, h("div", { class: "name" }, p.name || "Unnamed product"), h("div", { class: "sub" }, [p.brand, p.source === "label" ? "from label" : "Open Food Facts", timeAgo(e.savedAt)].filter(Boolean).join(" · "))), badge);
  return h("button", { class: "pitem glass", "data-id": e.id, onclick: () => {
    if (selecting) {
      if (picked.has(e.id)) picked.delete(e.id);
      else if (picked.size < 3) picked.add(e.id);
      App.render();
      return;
    }
    App.go("result", { id: e.id });
  } }, kids);
}

export async function startScan(App) {
  if (!Native.available) {
    typeBarcode(App);
    return;
  }
  const r = await Native.scan();
  if (!r.ok) {
    if (r.error === "cancelled") return;
    if (r.error === "unavailable" || r.error === "no-scanner") {
      App.toast("The scanner isn't available on this phone. Type the barcode instead.");
      typeBarcode(App);
      return;
    }
    App.toast(`Couldn't scan: ${r.error}`);
    return;
  }
  Native.haptic();
  await handleBarcode(App, cleanBarcode(r.code));
}

export function typeBarcode(App) {
  App.sheet((panel, close) => {
    const input = h("input", { class: "input", id: "codeInput", inputmode: "numeric", autocomplete: "off", placeholder: "e.g. 8901234567890", maxlength: "14" });
    const err = h("div", { class: "small", style: { color: "var(--bad)", minHeight: "18px" } });
    const submit = async () => {
      const code = cleanBarcode(input.value);
      if (!validBarcode(code)) {
        err.textContent = code.length < 8 ? "Barcodes have 8, 12, 13 or 14 digits." : "That doesn't look like a valid barcode. Check the digits.";
        return;
      }
      close();
      await handleBarcode(App, code);
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit();
    });
    panel.append(
      h("h2", { class: "h2" }, "Type the barcode"),
      h("p", { class: "small muted" }, "The digits under the bars, usually 13 starting with 890 for Indian products."),
      input, err,
      h("button", { class: "btn primary block", id: "codeGo", onclick: submit }, "Look it up"),
    );
    setTimeout(() => input.focus(), 50);
  });
}

export async function handleBarcode(App, code) {
  const saved = Store.get(`b${code}`);
  if (saved && saved.summary) {
    if (Store.settings().shopMode) Store.addToBasket(saved.id);
    App.go("result", { id: saved.id });
    return;
  }
  const done = App.busy("Looking it up in Open Food Facts…");
  const r = await lookup(code);
  done();
  console.log(`LOOKUP code=${code} status=${r.status}`);
  if (r.status === "found") {
    const a = score(r.product);
    console.log(`SCORED code=${code} score=${a.score} verdict=${a.verdict} name=${r.product.name || ""}`);
    const id = saveScored(r.product, a);
    App.go("result", { id, fresh: true });
    return;
  }
  if (r.status === "partial") {
    App.go("label", { prefill: r.product, reason: "Open Food Facts knows this product but not its full nutrition table. Photograph the label to score it." });
    return;
  }
  if (r.status === "missing") {
    App.go("label", { prefill: { barcode: code }, reason: "This product isn't in Open Food Facts yet. Photograph the label and Barcode will read it on your phone.", missing: true });
    return;
  }
  App.toast("No internet. You can still photograph the label.");
  App.go("label", { prefill: { barcode: code }, reason: "Couldn't reach Open Food Facts. Photograph the label instead; reading it works offline." });
}

export { productId };
