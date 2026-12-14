// Everything is kept on the phone (WebView storage). Nothing is uploaded.

const K = {
  history: "bc.history",
  profiles: "bc.profiles",
  active: "bc.activeProfile",
  settings: "bc.settings",
  basket: "bc.basket",
};

function read(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : JSON.parse(v);
  } catch (e) {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

export const DEFAULT_SETTINGS = { ocr: "mlkit", theme: "system", shopMode: false };

export const Store = {
  history() {
    return read(K.history, []);
  },
  saveProduct(entry) {
    const list = this.history().filter((e) => e.id !== entry.id);
    list.unshift({ ...entry, savedAt: Date.now() });
    write(K.history, list.slice(0, 300));
  },
  get(id) {
    return this.history().find((e) => e.id === id) || null;
  },
  remove(id) {
    write(K.history, this.history().filter((e) => e.id !== id));
    write(K.basket, this.basket().filter((x) => x !== id));
  },
  clearHistory() {
    write(K.history, []);
    write(K.basket, []);
  },
  profiles() {
    const p = read(K.profiles, null);
    if (p && p.length) return p;
    return [{ id: "me", name: "Me", goals: [], allergies: [], diet: "" }];
  },
  saveProfiles(list) {
    write(K.profiles, list);
  },
  activeProfile() {
    const list = this.profiles();
    const id = read(K.active, list[0].id);
    return list.find((p) => p.id === id) || list[0];
  },
  setActive(id) {
    write(K.active, id);
  },
  settings() {
    return { ...DEFAULT_SETTINGS, ...read(K.settings, {}) };
  },
  setSetting(key, value) {
    const s = this.settings();
    s[key] = value;
    write(K.settings, s);
    return s;
  },
  basket() {
    return read(K.basket, []);
  },
  addToBasket(id) {
    const b = this.basket().filter((x) => x !== id);
    b.unshift(id);
    write(K.basket, b.slice(0, 60));
  },
  clearBasket() {
    write(K.basket, []);
  },
};
