/* Informes trimestrales cifrados.
   - Se descifran en el navegador con Web Crypto: AES-GCM (formato nuevo) o AES-CBC
     (informes antiguos), con clave PBKDF2-SHA256.
   - La contraseña no se guarda nunca. Para no pedirla en cada recarga, se guardan
     en sessionStorage las claves ya derivadas, que desaparecen al cerrar la pestaña
     o al pulsar «Cerrar sesión». */
"use strict";
const SESION = "pulso-informes-sesion";
const MARCA = "PULSO1\n";
let INFS = [];             // entradas de informes.json (cifradas)
const DATA = new Map();    // id -> informe descifrado (objeto) o {html}
let PERSONAS = [];         // personas agregadas de todos los trimestres
let selId = null;

const ub64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u)));
const algOf = inf => inf.alg === "AES-GCM" ? "AES-GCM" : "AES-CBC";

async function derivar(pass, inf) {
  const km = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: ub64(inf.salt), iterations: inf.iter, hash: "SHA-256" }, km,
    { name: algOf(inf), length: 256 }, true, ["decrypt"]);
}
async function abrir(inf, key) {
  const buf = await crypto.subtle.decrypt({ name: algOf(inf), iv: ub64(inf.iv) }, key, ub64(inf.datos));
  const txt = new TextDecoder().decode(buf);
  if (!txt.startsWith(MARCA)) throw new Error("clave");
  const body = txt.slice(MARCA.length);
  try { return JSON.parse(body); } catch (e) { return { html: body }; }
}

/* ---------- sesión ---------- */
function guardarSesion(keys) {
  try { sessionStorage.setItem(SESION, JSON.stringify(keys)); } catch (e) { }
}
function borrarSesion() { try { sessionStorage.removeItem(SESION); } catch (e) { } }
async function restaurarSesion() {
  let s; try { s = JSON.parse(sessionStorage.getItem(SESION) || "null"); } catch (e) { s = null; }
  if (!s) return false;
  try {
    for (const inf of INFS) {
      if (!s[inf.id]) continue;
      const key = await crypto.subtle.importKey("raw", ub64(s[inf.id]), { name: algOf(inf) }, false, ["decrypt"]);
      DATA.set(inf.id, await abrir(inf, key));
    }
    return DATA.size > 0;
  } catch (e) { DATA.clear(); borrarSesion(); return false; }
}
async function desbloquear(pass) {
  const keys = {};
  const res = await Promise.allSettled(INFS.map(async inf => {
    const key = await derivar(pass, inf);
    DATA.set(inf.id, await abrir(inf, key));
    keys[inf.id] = b64(await crypto.subtle.exportKey("raw", key));
  }));
  if (!DATA.size) return false;
  guardarSesion(keys);
  return res;
}

/* ---------- agregación por persona ---------- */
function agregar() {
  const m = new Map();
  INFS.forEach(inf => {
    const d = DATA.get(inf.id); if (!d || !d.locales) return;
    d.locales.forEach(l => l.personas.forEach(p => {
      const k = norm(l.nombre) + "|" + norm(p.nombre).replace(/[^a-z ]/g, "").trim();
      const o = m.get(k) || { nombre: p.nombre, local: l.nombre, trims: [], resenas: [] };
      o.trims.push({ id: inf.id, titulo: inf.titulo, pos: p.pos, neu: p.neu, neg: p.neg, media: p.media });
      p.resenas.forEach(r => o.resenas.push(Object.assign({ trim: inf.titulo }, r)));
      m.set(k, o);
    }));
  });
  PERSONAS = [...m.values()].map(o => Object.assign(o, {
    pos: o.trims.reduce((a, t) => a + t.pos, 0), neu: o.trims.reduce((a, t) => a + t.neu, 0), neg: o.trims.reduce((a, t) => a + t.neg, 0)
  })).sort((a, b) => (b.pos + b.neu + b.neg) - (a.pos + a.neu + a.neg) || a.nombre.localeCompare(b.nombre));
}
const menc = p => p.pos + p.neu + p.neg;
function toneBar(p, label) {
  const n = menc(p), bar = el("div", { class: "bar", role: "img", "aria-label": label });
  [["pos", "pos"], ["neu", "neu"], ["neg", "neg"]].forEach(([k, cl]) => { if (p[k]) bar.append(el("div", { class: "b " + cl, style: "flex:" + p[k] + " 1 0", "aria-hidden": "true", text: pct(p[k], n) >= 15 ? pct(p[k], n) + "%" : "" })); });
  return bar;
}
const toneTxt = p => p.pos + " buenas · " + p.neg + " malas" + (p.neu ? " · " + p.neu + " neutras" : "");

/* ---------- pintar ---------- */
function mostrar() {
  $("lock").hidden = true; $("box").hidden = false; $("logout").hidden = false;
  const [v, a] = location.hash.slice(1).split("/");
  if (v === "p" && PERSONAS[+a]) pintarPersona(+a);
  else { if (v === "t" && DATA.has(a)) selId = a; pintarTrimestre(); }
}
function pintarTrimestre() {
  const box = $("box"); box.textContent = "";
  if (!selId || !DATA.has(selId)) selId = INFS.find(i => DATA.has(i.id)).id;
  const inf = INFS.find(i => i.id === selId), d = DATA.get(selId);
  const sel = el("select", { id: "trim" }, INFS.map(i => el("option", { value: i.id, selected: i.id === selId ? "" : null, disabled: DATA.has(i.id) ? null : "" }, i.titulo + " (" + i.periodo + ")" + (DATA.has(i.id) ? "" : " · no se pudo abrir"))));
  sel.onchange = () => { location.hash = "t/" + sel.value; };
  box.append(el("label", { class: "ctl", style: "max-width:420px" }, "Trimestre", sel));
  if (d.html) { // informes muy antiguos guardados como HTML
    box.append(el("iframe", { title: "Informe " + inf.titulo, sandbox: "", srcdoc: d.html, style: "width:100%;height:75vh;border:0;border-radius:12px;background:#fff;margin-top:12px" }));
    return;
  }
  const todas = d.locales.flatMap(l => l.personas.map(p => ({ l, p })));
  const total = todas.reduce((a, x) => a + menc(x.p), 0);
  box.append(el("div", { class: "kpis k3", style: "margin-top:12px" },
    el("div", { class: "kpi" }, el("span", { class: "l", text: "Reseñas analizadas" }), el("span", { class: "v", text: String(d.total) })),
    el("div", { class: "kpi" }, el("span", { class: "l", text: "Personas nombradas" }), el("span", { class: "v", text: String(new Set(todas.map(x => norm(x.l.nombre + x.p.nombre))).size) })),
    el("div", { class: "kpi" }, el("span", { class: "l", text: "Menciones" }), el("span", { class: "v", text: String(total) }))));
  if (!todas.length) { box.append(el("p", { class: "empty", text: "En este trimestre ninguna reseña nombra a una persona del equipo." })); return; }
  d.locales.forEach(l => {
    const sec = el("section", { class: "card", style: "margin-top:14px" }, el("h2", { text: l.nombre }));
    const list = el("div", { class: "plist" });
    l.personas.forEach(p => {
      const idx = PERSONAS.findIndex(x => norm(x.local) === norm(l.nombre) && norm(x.nombre).replace(/[^a-z ]/g, "").trim() === norm(p.nombre).replace(/[^a-z ]/g, "").trim());
      list.append(el("a", { class: "pcard", href: "#p/" + idx },
        el("div", { class: "prow" }, el("b", { text: p.nombre }), el("small", { text: plural(menc(p), "mención", "menciones") + (p.media ? " · " + dec(p.media) + " ★" : "") })),
        toneBar(p, p.nombre + ": " + toneTxt(p)),
        el("div", { class: "prow" }, el("small", { text: toneTxt(p) }), el("small", { "aria-hidden": "true", text: "Ver →" }))));
    });
    sec.append(list); box.append(sec);
  });
}
let pTono = "all", pOrden = "new";
function pintarPersona(i) {
  const p = PERSONAS[i], box = $("box"); box.textContent = "";
  box.append(el("a", { class: "btn", href: "#t/" + (selId || "") }, "← Volver al informe"));
  const h = el("h2", { tabindex: "-1", style: "margin-top:12px;font-size:1.3rem", text: p.nombre + " · " + p.local });
  box.append(h);
  box.append(el("div", { class: "kpis", style: "margin-top:10px" },
    el("div", { class: "kpi" }, el("span", { class: "l", text: "Menciones" }), el("span", { class: "v", text: String(menc(p)) }), el("span", { class: "s", text: "en " + plural(p.trims.length, "trimestre", "trimestres") })),
    el("div", { class: "kpi" }, el("span", { class: "l", text: "Buenas" }), el("span", { class: "v", text: pct(p.pos, menc(p)) + "%" }), el("span", { class: "s", text: toneTxt(p) }))));
  box.append(el("section", { class: "card", style: "margin-top:14px" }, el("h3", { text: "Tono de las menciones" }), toneBar(p, toneTxt(p)),
    el("div", { class: "legend", "aria-hidden": "true" }, el("span", {}, el("i", { class: "sw pos" }), "Buenas"), el("span", {}, el("i", { class: "sw neu" }), "Neutras"), el("span", {}, el("i", { class: "sw neg" }), "Malas"))));
  // evolución por trimestre (del más antiguo al más reciente)
  const tb = el("tbody");
  [...p.trims].sort((a, b) => a.id.localeCompare(b.id)).forEach(t => tb.append(el("tr", {},
    el("td", { class: "name", "data-label": "Trimestre" }, el("b", { text: t.titulo })),
    el("td", { class: "n", "data-label": "Menciones", text: String(menc(t)) }),
    el("td", { class: "n", "data-label": "Buenas", text: pct(t.pos, menc(t)) + "%" }),
    el("td", { class: "n", "data-label": "Nota", text: t.media ? dec(t.media) + " ★" : "–" }),
    el("td", { class: "barc", "data-label": "Tono" }, toneBar(t, t.titulo + ": " + toneTxt(t))))));
  box.append(el("section", { class: "card", style: "margin-top:14px" }, el("h3", { text: "Evolución por trimestre" }),
    el("table", { class: "cmp" },
      el("thead", {}, el("tr", {}, ["Trimestre", "Menciones", "Buenas", "Nota", "Tono"].map((t, i) => el("th", { scope: "col", class: i && i < 4 ? "n" : null, text: t })))), tb)));
  // reseñas
  const sT = el("select", {}, [["all", "Todas"], ["1", "Buenas"], ["-1", "Malas"], ["0", "Neutras"]].map(([v, t]) => el("option", { value: v, selected: pTono === v ? "" : null }, t)));
  const sO = el("select", {}, [["new", "Más recientes"], ["old", "Más antiguas"]].map(([v, t]) => el("option", { value: v, selected: pOrden === v ? "" : null }, t)));
  const list = el("div", { class: "rlist" }), cnt = el("p", { class: "rcount", role: "status" });
  const sec = el("section", { class: "card", style: "margin-top:14px" }, el("h3", { text: "Sus reseñas" }),
    el("div", { class: "rbar" }, el("label", { class: "ctl" }, "Tipo de mención", sT), el("label", { class: "ctl" }, "Ordenar", sO)), cnt, list);
  box.append(sec);
  const pintar = () => {
    pTono = sT.value; pOrden = sO.value; list.textContent = "";
    const rs = p.resenas.filter(r => pTono === "all" || String(r.v) === pTono).sort((a, b) => pOrden === "old" ? a.fecha.localeCompare(b.fecha) : b.fecha.localeCompare(a.fecha));
    cnt.textContent = plural(rs.length, "reseña", "reseñas");
    if (!rs.length) list.append(el("p", { class: "empty", text: "No hay reseñas de este tipo." }));
    rs.forEach(r => {
      const lab = r.v > 0 ? "positiva" : r.v < 0 ? "negativa" : "neutra";
      list.append(el("article", { class: "rev" },
        el("div", { class: "rmeta" },
          el("span", { class: "pill " + lab, text: r.v > 0 ? "Buena" : r.v < 0 ? "Mala" : "Neutra" }),
          r.rating ? el("span", { class: "rstars", role: "img", "aria-label": r.rating + " estrellas", text: "★".repeat(r.rating) + "☆".repeat(5 - r.rating) }) : null,
          el("time", { datetime: r.fecha, text: fmtDate(r.fecha) }), el("span", { text: r.trim })),
        el("p", { class: "rtext" }, resaltar(r.texto, p.nombre))));
    });
  };
  sT.onchange = pintar; sO.onchange = pintar; pintar();
  window.scrollTo(0, 0); h.focus({ preventScroll: true });
}
function resaltar(texto, nombre) {
  const frag = document.createDocumentFragment();
  const ws = [...new Set([nombre, ...nombre.split(/\s+/)])].filter(w => w.length > 1).sort((a, b) => b.length - a.length);
  if (!ws.length) { frag.append(texto); return frag; }
  const re = new RegExp("(" + ws.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
  texto.split(re).forEach((t, i) => { if (t) frag.append(i % 2 ? el("mark", { text: t }) : t); });
  return frag;
}

/* ---------- eventos ---------- */
$("lock").addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $("unlock"), err = $("lockErr"), pass = $("pass").value;
  err.textContent = ""; btn.disabled = true; btn.textContent = "Comprobando…";
  let ok = false;
  try { ok = await desbloquear(pass); } catch (x) { ok = false; }
  btn.disabled = false; btn.textContent = "Ver informes";
  $("pass").value = "";
  if (!ok) { err.textContent = "Contraseña incorrecta."; $("pass").focus(); return; }
  agregar(); mostrar(); $("h-inf").focus();
});
$("logout").onclick = () => {
  borrarSesion(); DATA.clear(); PERSONAS = []; selId = null;
  $("box").textContent = ""; $("box").hidden = true; $("logout").hidden = true; $("lock").hidden = false;
  history.replaceState(null, "", location.pathname); $("pass").focus();
};
window.addEventListener("hashchange", () => { if (DATA.size) mostrar(); });

(async function init() {
  pintarPestanas("informes", false);
  getJSON("data/summary.json").then(s => pintarActualizado(s.comprobado || s.updated)).catch(() => pintarActualizado(null));
  try { INFS = (await getJSON("data/informes.json")).informes || []; } catch (e) { INFS = []; }
  if (!INFS.length) { $("infNote").textContent = "Todavía no hay informes. El primero se publica al terminar el trimestre."; return; }
  if (!window.crypto || !crypto.subtle) { $("infNote").textContent = "Este navegador no puede descifrar los informes. Ábrelos desde la dirección https de la página."; return; }
  if (await restaurarSesion()) { agregar(); mostrar(); }
  else $("lock").hidden = false;
})();
