/* Utilidades compartidas por index.html e informes.html */
"use strict";
const $ = id => document.getElementById(id);
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k === "html") e.innerHTML = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  kids.flat(Infinity).forEach(c => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c)); });
  return e;
}
const pct = (a, b) => b ? Math.round(a * 100 / b) : 0;
const dec = (n, d = 1) => n.toFixed(d).replace(".", ",");
const plural = (n, one, many) => n.toLocaleString("es-ES") + " " + (n === 1 ? one : many);
const fmtDate = d => { const [y, m, dd] = d.split("-"); return dd + "/" + m + "/" + y; };
const dayNum = d => Math.floor(Date.parse(d + "T00:00:00Z") / 86400000);
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESL = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
};
async function getJSON(url) {
  // no-cache: el navegador pregunta si hay versión nueva y, si no la hay, usa la guardada (304)
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(url + ": " + r.status);
  return r.json();
}

/* Orden y nombres cortos de los locales. Para cambiarlos, edita esta lista:
   "buscar" son palabras del id o del nombre del local en config.json. */
const ORDEN = [
  { nombre: "Manacor", buscar: ["manacor"] },
  { nombre: "Balmes", buscar: ["balmes"] },
  { nombre: "Inca", buscar: ["inca", "llompart", "bisbe"] },
  { nombre: "Medico", buscar: ["medico", "médico", "darder"] },
  { nombre: "Forti", buscar: ["forti", "marti", "martí", "mora"] }
];
function ordenarLocales(locs) {
  const usados = new Set(), out = [];
  ORDEN.forEach(o => {
    const l = locs.find(x => !usados.has(x.id) && o.buscar.some(k => (x.id + " " + x.name).toLowerCase().includes(k)));
    if (l) { usados.add(l.id); out.push({ id: l.id, name: o.nombre, full: l.name }); }
  });
  locs.forEach(l => { if (!usados.has(l.id)) out.push({ id: l.id, name: l.name, full: l.name }); });
  return out;
}

/* ---------- navegación ----------
   m: sale en la barra de abajo (móvil, 4 accesos)   d: sale en las pestañas de arriba (escritorio)
   Todas salen en el menú hamburguesa. */
const ICO = {
  resumen: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  locales: '<path d="M3 21h18M5 21V10l7-6 7 6v11"/><path d="M9 21v-6h6v6"/>',
  temas: '<path d="M12 4v16M4 8h6M4 12h8M14 16h6M12 12h8"/>',
  evolucion: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  valoraciones: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
  revisar: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  resenas: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  informes: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  acerca: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  luna: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>', auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'
};
const PAGINAS = [
  { id: "resumen", nombre: "Resumen", desc: "Lo importante y los indicadores", m: 1, d: 1 },
  { id: "locales", nombre: "Locales", desc: "Comparativa entre locales", m: 1 },
  { id: "temas", nombre: "Temas", desc: "De qué hablan los clientes", d: 1 },
  { id: "evolucion", nombre: "Evolución", desc: "Cómo cambia la opinión", m: 1, d: 1 },
  { id: "valoraciones", nombre: "Valoraciones", desc: "Reseñas por estrellas" },
  { id: "revisar", nombre: "Para revisar", desc: "Últimas reseñas negativas" },
  { id: "resenas", nombre: "Reseñas", desc: "Todas, con búsqueda y filtros", m: 1, d: 1 },
  { id: "informes", nombre: "Informes", desc: "Equipo, con contraseña", d: 1 },
  { id: "acerca", nombre: "Cómo funciona", desc: "De dónde salen los datos" }
];
const svgI = p => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + p + "</svg>";
let EN_INICIO = true;
const hrefDe = id => id === "informes" ? "informes.html" : (EN_INICIO ? "#" + id : "./#" + id);

function pintarPestanas(activa) {
  const nav = $("tabs"); nav.textContent = "";
  PAGINAS.filter(p => p.m || p.d).forEach(p => {
    const a = el("a", { class: "tab" + (p.m && !p.d ? " only-m" : !p.m && p.d ? " only-d" : ""), href: hrefDe(p.id), "aria-current": p.id === activa ? "page" : null });
    a.innerHTML = svgI(ICO[p.id]); a.append(el("span", { text: p.nombre }));
    nav.append(a);
  });
  const dn = $("drNav");
  if (dn) dn.querySelectorAll("a").forEach(a => { if (a.dataset.id === activa) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
}

/* ---------- tema claro / oscuro / automático ---------- */
const TEMAS = [["auto", "Automático", "auto"], ["light", "Claro", "sol"], ["dark", "Oscuro", "luna"]];
const temaGuardado = () => store.get("pulso-tema") || "auto";
const temaEfectivo = () => { const t = temaGuardado(); return t === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : t; };
function aplicarTema(t) {
  store.set("pulso-tema", t);
  if (t === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", t);
  document.querySelectorAll(".themes button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.t === t)));
  const tb = $("themeBtn");
  if (tb) { const osc = temaEfectivo() === "dark"; tb.innerHTML = svgI(osc ? ICO.sol : ICO.luna); tb.setAttribute("aria-label", osc ? "Cambiar a tema claro" : "Cambiar a tema oscuro"); tb.title = tb.getAttribute("aria-label"); }
  document.dispatchEvent(new Event("temacambiado"));
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => aplicarTema(temaGuardado()));

/* ---------- cabecera: menú hamburguesa (móvil), botón de tema (escritorio), menú lateral ---------- */
function montarCabecera(activa, enInicio) {
  EN_INICIO = enInicio;
  const top = document.querySelector(".top-in");
  const menuBtn = el("button", { class: "hbtn menu-m", id: "menuBtn", type: "button", "aria-label": "Abrir menú", "aria-haspopup": "dialog", "aria-controls": "menu" });
  menuBtn.innerHTML = svgI(ICO.menu);
  top.prepend(menuBtn);
  top.append(el("button", { class: "hbtn theme-d", id: "themeBtn", type: "button", onclick: () => aplicarTema(temaEfectivo() === "dark" ? "light" : "dark") }));

  const cerrar = el("button", { class: "hbtn", type: "button", "aria-label": "Cerrar menú" }); cerrar.innerHTML = svgI(ICO.cerrar);
  const nav = el("nav", { class: "dr-nav", id: "drNav", "aria-label": "Todas las páginas" }, PAGINAS.map(p => {
    const a = el("a", { href: hrefDe(p.id), "data-id": p.id });
    a.innerHTML = svgI(ICO[p.id]); a.append(el("span", {}, p.nombre, el("small", { text: p.desc })));
    return a;
  }));
  const temas = el("div", { class: "themes", role: "group", "aria-label": "Tema" }, TEMAS.map(([t, n, i]) => {
    const b = el("button", { type: "button", "data-t": t, "aria-pressed": "false", onclick: () => aplicarTema(t) });
    b.innerHTML = svgI(ICO[i]); b.append(el("span", { text: n })); return b;
  }));
  const dlg = el("dialog", { class: "drawer", id: "menu", "aria-label": "Menú" },
    el("div", { class: "dr-h" }, el("b", { text: "Pulso Doña Blanca" }), cerrar),
    el("div", { class: "dr-b" }, el("div", {}, el("p", { class: "dr-t", text: "Páginas" }), nav),
      el("div", {}, el("p", { class: "dr-t", text: "Tema" }), temas),
      el("p", { class: "dr-foot", id: "drUpd" })));
  document.body.append(dlg);
  menuBtn.onclick = () => { dlg.showModal(); const c = nav.querySelector("[aria-current]") || nav.querySelector("a"); c.focus(); };
  cerrar.onclick = () => dlg.close();
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); if (e.target.closest("a")) dlg.close(); });
  dlg.addEventListener("close", () => menuBtn.focus({ preventScroll: true }));
  matchMedia("(min-width:900px)").addEventListener("change", e => { if (e.matches && dlg.open) dlg.close(); });
  pintarPestanas(activa);
  aplicarTema(temaGuardado());
}

/* ---------- fecha de la última actualización, con aviso si es antigua ---------- */
const DIAS_AVISO = 4;
function pintarActualizado(iso) {
  const box = $("updated"); if (!box) return;
  if (!iso) { box.textContent = "Sin datos de actualización"; return; }
  const d = new Date(iso);
  const txt = d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) + ", " +
    d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  const dias = Math.floor((Date.now() - d.getTime()) / 86400000);
  box.className = "upd" + (dias > DIAS_AVISO ? " old" : "");
  box.textContent = "";
  box.append(el("time", { datetime: iso }, (dias > DIAS_AVISO ? "⚠ " : "") + "Actualizado: " + txt));
  if (dias > DIAS_AVISO) box.append(" · hace " + dias + " días; puede que la actualización automática esté fallando.");
  const du = $("drUpd"); if (du) du.textContent = "Datos actualizados el " + txt + ".";
}
