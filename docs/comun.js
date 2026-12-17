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

/* ---------- pestañas: abajo en móvil, arriba en escritorio ---------- */
const VIEWS = [
  ["resumen", "Resumen", '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'],
  ["temas", "Temas", '<path d="M12 4v16M4 8h6M4 12h8M14 16h6M12 12h8"/>'],
  ["evolucion", "Evolución", '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'],
  ["resenas", "Reseñas", '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'],
  ["informes", "Informes", '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>']
];
function pintarPestanas(activa, enInicio) {
  const nav = $("tabs"); nav.textContent = "";
  VIEWS.forEach(([id, nombre, icono]) => {
    const href = id === "informes" ? "informes.html" : (enInicio ? "#" + id : "./#" + id);
    const a = el("a", { class: "tab", href, "aria-current": id === activa ? "page" : null });
    a.innerHTML = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + icono + "</svg>";
    a.append(el("span", { text: nombre }));
    nav.append(a);
  });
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
}
