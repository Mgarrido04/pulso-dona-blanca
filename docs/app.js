/* Pulso Doña Blanca: página principal.
   Al abrir carga data/summary.json (ligero, sin textos). El detalle de las reseñas
   (data/reviews.json) solo se carga al abrir la pestaña Reseñas. */
"use strict";
const TOPIC_NAMES = { sabor: "Sabor y comida", servicio: "Servicio", precio: "Precio", espera: "Tiempo de espera", ambiente: "Ambiente", porciones: "Porciones" };
const TONO = { positiva: "Positiva", neutra: "Neutra", negativa: "Negativa" };
const TONO_ICO = { positiva: "＋", neutra: "＝", negativa: "－" };
const POCAS = 10; // meses con menos reseñas que esto se marcan como poco fiables

let LOCALS = [], LNAME = {}, ROWS = [], NEGS = [], SUMMARY = null, HOY = 0;
let REVIEWS = null, reviewsLoading = null;
let current = "resumen";
const S = { local: store.get("pulso-local") || "all" };
const EV = { local: "all", periodo: store.get("pulso-periodo") || "12" };
const F = { local: "all", stars: new Set(), tono: "all", fecha: "all", tema: "all", q: "", sort: "new" };
let shown = 20;

/* ---------- datos ---------- */
const LAB = { p: "positiva", u: "neutra", n: "negativa" };
function fromSummary(j) {
  const ts = j.topics;
  return j.rows.map(([li, r, d, l, t, c]) => ({
    local: j.locals[li].id, rating: r || null, date: d, day: dayNum(d), label: LAB[l],
    topics: (t.match(/\d[+=-]/g) || []).map(x => ({ t: ts[+x[0]], s: x[1] === "+" ? 1 : x[1] === "-" ? -1 : 0 })),
    by: c ? "claude" : "estimacion"
  }));
}
function fromReviews(j) {
  return j.reviews.map(r => Object.assign({}, r, { day: dayNum(r.date), label: r.label || "neutra", topics: r.topics || [] }));
}
async function load() {
  try {
    let j;
    try { j = await getJSON("data/summary.json"); SUMMARY = j; ROWS = fromSummary(j); NEGS = (j.negativas || []).map(r => Object.assign({ label: "negativa" }, r)); }
    catch (e) { // por si aún no existe summary.json: se usa el archivo completo
      j = await getJSON("data/reviews.json"); SUMMARY = { updated: j.updated, comprobado: j.updated, locals: j.locals };
      REVIEWS = fromReviews(j); ROWS = REVIEWS; NEGS = REVIEWS.filter(r => r.label === "negativa").sort(byNew).slice(0, 40);
    }
    LOCALS = ordenarLocales(SUMMARY.locals || j.locals);
    LNAME = Object.fromEntries(LOCALS.map(l => [l.id, l.name]));
    if (S.local !== "all" && !LNAME[S.local]) S.local = "all";
    HOY = dayNum((SUMMARY.comprobado || SUMMARY.updated || new Date().toISOString()).slice(0, 10));
    pintarActualizado(SUMMARY.comprobado || SUMMARY.updated);
  } catch (e) {
    $("updated").textContent = "No se pudieron cargar los datos. Prueba a recargar la página.";
  }
  renderView();
}
async function loadReviews() {
  if (REVIEWS) return REVIEWS;
  if (!reviewsLoading) reviewsLoading = getJSON("data/reviews.json").then(j => (REVIEWS = fromReviews(j)));
  return reviewsLoading;
}

/* ---------- utilidades de cálculo ---------- */
const byNew = (a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id));
const inLocal = (rs, l) => l === "all" ? rs : rs.filter(r => r.local === l);
const avg = rs => { const x = rs.filter(r => r.rating); return x.length ? x.reduce((a, r) => a + r.rating, 0) / x.length : null; };
const share = (rs, lab) => pct(rs.filter(r => r.label === lab).length, rs.length);
const lastDays = (rs, a, b = 0) => rs.filter(r => r.day > HOY - a && r.day <= HOY - b);
const starsTxt = n => "★".repeat(n) + "☆".repeat(5 - n);

/* ---------- navegación por pestañas (#resumen, #temas…) ---------- */
const TITLES = { resumen: "Resumen", locales: "Locales", temas: "Temas", evolucion: "Evolución", valoraciones: "Valoraciones", revisar: "Para revisar", resenas: "Reseñas", acerca: "Cómo funciona" };
function parseHash() {
  const [v, q] = location.hash.slice(1).split("?");
  return { v: TITLES[v] ? v : "resumen", p: new URLSearchParams(q || "") };
}
function route(initial) {
  const { v, p } = parseHash();
  const changed = v !== current;
  current = v;
  document.querySelectorAll("[data-view]").forEach(s => { s.hidden = s.dataset.view !== v; });
  document.title = TITLES[v] + " · Pulso Doña Blanca";
  pintarPestanas(v);
  if (v === "resenas" && p.toString()) applyParams(p);
  renderView();
  if (!initial && changed) { window.scrollTo(0, 0); const h = document.querySelector('[data-view="' + v + '"] h1'); if (h) h.focus({ preventScroll: true }); }
}
function go(v, params) { location.hash = v + (params ? "?" + new URLSearchParams(params) : ""); }
window.addEventListener("hashchange", () => route(false));

function renderView() {
  if (!ROWS.length && !SUMMARY) return;
  if (current === "resumen") renderResumen();
  else if (current === "temas") renderTemas();
  else if (current === "evolucion") renderEvolucion();
  else if (current === "resenas") renderResenas();
  else if (current === "locales") renderCompare("cmpBodyM");
  else if (current === "valoraciones") { localChips($("locV"), S.local, setLocal); renderDist(inLocal(ROWS, S.local), "distM"); }
  else if (current === "revisar") { localChips($("locN"), S.local, setLocal); renderNegs("negsM", "seeNegM", 10); }
}

/* selector de local en forma de chips desplazables */
function localChips(box, value, onPick, counts) {
  box.textContent = "";
  box.setAttribute("role", "radiogroup");
  [{ id: "all", name: "Todos" }, ...LOCALS].forEach(l => {
    const on = value === l.id;
    box.append(el("button", { class: "chip", type: "button", role: "radio", "aria-checked": String(on), tabindex: on ? "0" : "-1", onclick: () => onPick(l.id) },
      l.name, counts ? el("small", { text: counts(l.id) }) : null));
  });
  box.onkeydown = e => { // flechas para moverse entre opciones, como un grupo de radio
    if (!["ArrowRight", "ArrowLeft"].includes(e.key)) return;
    const bs = [...box.querySelectorAll("button")]; const i = bs.indexOf(document.activeElement);
    const n = bs[(i + (e.key === "ArrowRight" ? 1 : bs.length - 1)) % bs.length]; n.focus(); n.click(); e.preventDefault();
  };
  const sel = box.querySelector('[aria-checked="true"]'); if (sel) sel.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function setLocal(id) { S.local = id; store.set("pulso-local", id); renderView(); const b = document.querySelector('[data-view="' + current + '"] .seg [aria-checked="true"]'); if (b) b.focus(); }

/* ---------- RESUMEN ---------- */
function renderResumen() {
  const rs = inLocal(ROWS, S.local);
  localChips($("locR"), S.local, setLocal, id => String(inLocal(ROWS, id).length));
  renderInsights(rs); renderKpis(rs);
  renderAtajos(rs);
  if (mqDesk.matches) { renderCompare("cmpBody"); renderDist(rs, "dist"); renderNegs("negs", "seeNeg", 3); }
}
let insAll = false;
function renderInsights(rs) {
  const box = $("insights"); box.textContent = "";
  if (!rs.length) { box.append(el("li", {}, el("span", { class: "ico", text: "–" }), el("div", {}, el("b", { text: "Sin reseñas todavía" })))); return; }
  const A = lastDays(rs, 30), B = lastDays(rs, 60, 30), out = [];
  const negA = A.filter(r => r.label === "negativa");
  out.push(negA.length
    ? { tone: "bad", t: plural(negA.length, "reseña negativa", "reseñas negativas") + " en 30 días", d: "Léelas para ver si se repite algo.", href: "#resenas?" + new URLSearchParams({ tono: "negativa", fecha: "30", local: S.local }) }
    : { tone: "good", t: "Ninguna reseña negativa en 30 días", d: "Buena señal." });
  if (A.length >= 5) {
    const pA = share(A, "positiva");
    if (B.length >= 5) {
      const diff = pA - share(B, "positiva");
      out.push({ tone: diff >= 3 ? "good" : diff <= -3 ? "bad" : "neu", t: pA + "% positivas en 30 días", d: Math.abs(diff) < 3 ? "Igual que en los 30 días anteriores." : (diff > 0 ? "Sube " : "Baja ") + Math.abs(diff) + " puntos frente a los 30 días anteriores." });
    } else out.push({ tone: "neu", t: pA + "% positivas en 30 días", d: "No hay datos suficientes de antes para comparar." });
  } else out.push({ tone: "neu", t: plural(A.length, "reseña", "reseñas") + " en 30 días", d: "Pocas para sacar conclusiones." });
  if (S.local === "all") {
    const by = LOCALS.map(l => { const x = lastDays(inLocal(ROWS, l.id), 60); return { l, n: x.length, p: share(x, "positiva") }; }).filter(x => x.n >= 8).sort((a, b) => a.p - b.p);
    if (by.length >= 2 && by[by.length - 1].p - by[0].p >= 5) out.push({ tone: "bad", t: "A vigilar: " + by[0].l.name, d: by[0].p + "% positivas en 60 días (" + by[0].n + " reseñas), el más bajo." });
  }
  const ts = topicStats(lastDays(rs, 90)).filter(a => a.p + a.n >= 5);
  if (ts.length) {
    const worst = [...ts].sort((a, b) => b.n / (b.p + b.n) - a.n / (a.p + a.n))[0];
    if (worst.n / (worst.p + worst.n) >= 0.15) out.push({ tone: "bad", t: "Lo más criticado: " + TOPIC_NAMES[worst.t].toLowerCase(), d: pct(worst.n, worst.p + worst.n) + "% de sus menciones son malas (90 días).", href: "#resenas?" + new URLSearchParams({ tema: worst.t, tono: "negativa", local: S.local }) });
    const best = [...ts].sort((a, b) => b.p / (b.p + b.n) - a.p / (a.p + a.n) || (b.p + b.n) - (a.p + a.n))[0];
    out.push({ tone: "good", t: "Lo mejor valorado: " + TOPIC_NAMES[best.t].toLowerCase(), d: pct(best.p, best.p + best.n) + "% de sus menciones son buenas (90 días)." });
  }
  const aA = avg(A), aAll = avg(rs);
  if (aA && aAll && A.length >= 5) out.push({ tone: aA - aAll >= .1 ? "good" : aA - aAll <= -.1 ? "bad" : "neu", t: "Nota de los últimos 30 días: " + dec(aA) + " ★", d: "Frente a " + dec(aAll) + " ★ en todo el histórico." });
  const MAX = mqDesk.matches ? 4 : 2, lista = insAll ? out : out.slice(0, MAX);
  lista.forEach(o => box.append(el("li", { class: o.tone },
    el("span", { class: "ico", "aria-hidden": "true", text: o.tone === "good" ? "✓" : o.tone === "bad" ? "!" : "i" }),
    el("div", {}, el("b", {}, el("span", { class: "sr", text: o.tone === "good" ? "Bien: " : o.tone === "bad" ? "Atención: " : "" }), o.t), el("p", { text: o.d })),
    o.href ? el("a", { class: "btn", href: o.href }, "Ver reseñas") : null)));
  const more = $("insMore");
  more.hidden = out.length <= MAX;
  more.textContent = insAll ? "Ver menos" : "Ver los " + out.length + " puntos";
  more.setAttribute("aria-expanded", String(insAll));
}
$("insMore").onclick = () => { insAll = !insAll; renderInsights(inLocal(ROWS, S.local)); };
function topicStats(rs) {
  const agg = Object.keys(TOPIC_NAMES).map(t => ({ t, p: 0, n: 0, u: 0 }));
  rs.forEach(r => r.topics.forEach(x => { const a = agg.find(q => q.t === x.t); if (a) { if (x.s > 0) a.p++; else if (x.s < 0) a.n++; else a.u++; } }));
  return agg;
}
function renderKpis(rs) {
  const box = $("kpis"); box.textContent = "";
  const n = rs.length; if (!n) return;
  const p = share(rs, "positiva"), neg = rs.filter(r => r.label === "negativa").length;
  const A = lastDays(rs, 60), B = lastDays(rs, 120, 60);
  let delta = null;
  if (A.length >= 10 && B.length >= 10) { const d = share(A, "positiva") - share(B, "positiva"); delta = { d, t: Math.abs(d) < 2 ? "Estable frente a 60 días antes" : (d > 0 ? "▲ " : "▼ ") + Math.abs(d) + " puntos en 60 días" }; }
  const a = avg(rs), r30 = lastDays(rs, 30), n30 = r30.filter(r => r.label === "negativa").length;
  const kpi = (l, v, subs, extra) => el("div", { class: "kpi" }, el("span", { class: "l", text: l }), el("span", { class: "v", text: v }), extra, subs.map(s => s && el("span", { class: "s " + (s.c || ""), text: s.t || s })));
  box.append(
    kpi("Opinión positiva", p + "%", [delta && { t: delta.t, c: Math.abs(delta.d) < 2 ? "" : delta.d > 0 ? "up" : "down" }, "de todas las reseñas"]),
    kpi("Nota media", a ? dec(a) : "–", ["sobre 5 estrellas"], a ? el("span", { class: "stars", style: "--p:" + (a / 5 * 100).toFixed(0) + "%", role: "img", "aria-label": dec(a) + " de 5 estrellas", text: "★★★★★" }) : null),
    kpi("Reseñas", n.toLocaleString("es-ES"), [r30.length ? "+" + r30.length + " en 30 días" : "Ninguna en 30 días"]),
    kpi("Negativas", pct(neg, n) + "%", [plural(neg, "reseña", "reseñas"), n30 ? n30 + " en 30 días" : "Ninguna en 30 días"]));
}
function toneBar(c, n, label, minPct = 12) {
  const bar = el("div", { class: "bar", role: "img", "aria-label": label });
  [["positiva", "pos"], ["neutra", "neu"], ["negativa", "neg"]].forEach(([k, cl]) => {
    if (!c[k]) return; const s = pct(c[k], n);
    bar.append(el("div", { class: "b " + cl, style: "flex:" + c[k] + " 1 0", "aria-hidden": "true", text: s >= minPct ? s + "%" : "" }));
  });
  return bar;
}
const counts = rs => { const c = { positiva: 0, neutra: 0, negativa: 0 }; rs.forEach(r => c[r.label]++); return c; };
/* En móvil el Resumen solo lleva lo importante y los indicadores; el resto tiene su propia página */
const mqDesk = matchMedia("(min-width:900px)");
mqDesk.addEventListener("change", () => { if (current === "resumen") renderView(); });
function renderAtajos(rs) {
  const box = $("atajos"); box.textContent = "";
  const negs = NEGS.filter(r => S.local === "all" || r.local === S.local).length;
  [["locales", "Comparar locales", LOCALS.length + " locales"],
   ["temas", "Temas", "De qué hablan"],
   ["valoraciones", "Valoraciones", "Por estrellas"],
   ["revisar", "Para revisar", negs ? plural(negs, "negativa reciente", "negativas recientes") : "Sin negativas"]]
    .forEach(([id, t, d]) => {
      const a = el("a", { class: "atajo", href: "#" + id });
      a.innerHTML = svgI(ICO[id]);
      a.append(el("span", {}, t, el("small", { text: d })));
      box.append(a);
    });
}
function renderCompare(tbId) {
  const tb = $(tbId); tb.textContent = "";
  LOCALS.forEach(l => {
    const rs = inLocal(ROWS, l.id); if (!rs.length) return;
    const c = counts(rs), a = avg(rs), r30 = lastDays(rs, 30);
    const tr = el("tr", { class: S.local === l.id ? "sel" : null },
      el("td", { class: "name", "data-label": "Local" }, el("button", { class: "rowlink", type: "button", "aria-pressed": String(S.local === l.id), onclick: () => { if (current === "locales") { S.local = l.id; store.set("pulso-local", l.id); go("resumen"); } else setLocal(S.local === l.id ? "all" : l.id); } }, l.name)),
      el("td", { class: "n", "data-label": "Reseñas", text: rs.length }),
      el("td", { class: "n", "data-label": "Nota", text: a ? dec(a) + " ★" : "–" }),
      el("td", { class: "n", "data-label": "Positivas", text: pct(c.positiva, rs.length) + "%" }),
      el("td", { class: "n", "data-label": "Negativas", text: c.negativa }),
      el("td", { class: "n", "data-label": "30 días", text: r30.length ? r30.length + " · " + share(r30, "positiva") + "%" : "0" }),
      el("td", { class: "barc", "data-label": "Tono" }, toneBar(c, rs.length, l.name + ": " + c.positiva + " positivas, " + c.neutra + " neutras, " + c.negativa + " negativas")));
    tb.append(tr);
  });
}
function renderDist(rs, boxId) {
  const box = $(boxId); box.textContent = "";
  const x = rs.filter(r => r.rating); if (!x.length) { box.append(el("p", { class: "empty", text: "Sin datos." })); return; }
  const cnt = [0, 0, 0, 0, 0, 0]; x.forEach(r => cnt[r.rating]++);
  const max = Math.max(...cnt);
  [5, 4, 3, 2, 1].forEach(n => box.append(el("a", { class: "drow", href: "#resenas?" + new URLSearchParams({ estrellas: n, local: S.local }), "aria-label": n + (n === 1 ? " estrella: " : " estrellas: ") + plural(cnt[n], "reseña", "reseñas") + ". Ver reseñas" },
    el("span", { "aria-hidden": "true", text: n + " ★" }), el("span", { class: "t", "aria-hidden": "true" }, el("i", { style: "width:" + (cnt[n] * 100 / max).toFixed(1) + "%" })),
    el("span", { class: "n", "aria-hidden": "true", text: cnt[n] + " · " + pct(cnt[n], x.length) + "%" }))));
}
function renderNegs(boxId, linkId, n) {
  const box = $(boxId); box.textContent = "";
  const ns = NEGS.filter(r => S.local === "all" || r.local === S.local).sort(byNew).slice(0, n);
  if (!ns.length) box.append(el("p", { class: "empty", text: "No hay reseñas negativas. Buena señal." }));
  ns.forEach(r => box.append(reviewCard(r, "")));
  $(linkId).href = "#resenas?" + new URLSearchParams({ tono: "negativa", local: S.local });
}

/* ---------- TEMAS: barras divergentes ---------- */
function renderTemas() {
  const rs = inLocal(ROWS, S.local);
  localChips($("locT"), S.local, setLocal);
  const box = $("topics"); box.textContent = "";
  const agg = topicStats(rs).sort((a, b) => (b.p + b.n + b.u) - (a.p + a.n + a.u));
  const max = Math.max(1, ...agg.map(a => Math.max(a.p, a.n)));
  agg.forEach(a => {
    const tot = a.p + a.n + a.u;
    const w = v => "calc((100% - 34px) * " + (v / max).toFixed(3) + ")"; // deja sitio para la cifra
    box.append(el("a", { class: "dv", href: "#resenas?" + new URLSearchParams({ tema: a.t, local: S.local }),
      "aria-label": TOPIC_NAMES[a.t] + ": " + plural(tot, "mención", "menciones") + ", " + a.p + " para bien, " + a.n + " para mal" + (a.u ? ", " + a.u + " neutras" : "") + ". Ver reseñas" },
      el("span", { class: "name", "aria-hidden": "true" }, TOPIC_NAMES[a.t], el("small", { text: tot ? plural(tot, "mención", "menciones") + (a.p + a.n ? " · " + pct(a.p, a.p + a.n) + "% buenas" : "") : "Sin menciones" })),
      el("span", { class: "sn", "aria-hidden": "true" }, a.n ? String(a.n) : "", el("i", { style: "width:" + w(a.n) })),
      el("span", { class: "sp", "aria-hidden": "true" }, el("i", { style: "width:" + w(a.p) }), a.p ? String(a.p) : "")));
  });
}

/* ---------- EVOLUCIÓN ---------- */
function renderEvolucion() {
  localChips($("locE"), EV.local, id => { EV.local = id; renderEvolucion(); $("locE").querySelector('[aria-checked="true"]').focus(); });
  const pbox = $("perE"); pbox.textContent = "";
  [["6", "6 meses"], ["12", "12 meses"], ["all", "Todo"]].forEach(([v, t]) => pbox.append(el("button", { class: "chip", type: "button", "aria-pressed": String(EV.periodo === v), onclick: () => { EV.periodo = v; store.set("pulso-periodo", v); renderEvolucion(); } }, t)));
  drawChart();
}
function monthsData() {
  const rs = inLocal(ROWS, EV.local);
  if (!rs.length) return [];
  const g = {};
  rs.forEach(r => { const k = r.date.slice(0, 7); (g[k] = g[k] || []).push(r); });
  const last = new Date(HOY * 86400000), lastKey = last.toISOString().slice(0, 7);
  let first = Object.keys(g).sort()[0];
  if (EV.periodo !== "all") { const d = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - (+EV.periodo - 1), 1)); const k = d.toISOString().slice(0, 7); if (k > first) first = k; }
  // Antes de la primera descarga, cada local solo tiene sus reseñas más recientes: esos meses están incompletos
  const locs = EV.local === "all" ? LOCALS.map(l => l.id) : [EV.local];
  const starts = locs.map(id => { const x = rs.filter(r => r.local === id); return x.length ? Math.min(...x.map(r => r.day)) : null; }).filter(x => x !== null);
  const cutoff = Math.max(...starts);
  const out = [];
  for (let [y, m] = first.split("-").map(Number); ; m++) {
    if (m > 12) { m = 1; y++; }
    const k = y + "-" + String(m).padStart(2, "0"); if (k > lastKey) break;
    const x = g[k] || [], c = counts(x), start = dayNum(k + "-01");
    out.push({ k, y, m, n: x.length, c, incompleto: cutoff > start + 7, pocas: x.length < POCAS, parcial: k === lastKey });
  }
  return out;
}
let chartRO = null, tipSel = -1;
function drawChart() {
  const box = $("chart"), note = $("chartNote");
  const data = monthsData();
  box.textContent = ""; note.textContent = ""; note.hidden = true;
  if (data.filter(d => d.n).length < 2) { box.append(el("p", { class: "empty", text: "Hacen falta reseñas de al menos dos meses para dibujar la evolución." })); return; }
  // en pantallas estrechas y periodos largos se agrupa por trimestres para que las columnas sean legibles
  const W = Math.max(280, box.clientWidth || 600);
  let pts = data, unit = "mes";
  if (W / data.length < 26) {
    const q = {};
    data.forEach(d => { const k = d.y + "-T" + Math.ceil(d.m / 3); const o = q[k] = q[k] || { k, y: d.y, q: Math.ceil(d.m / 3), n: 0, c: { positiva: 0, neutra: 0, negativa: 0 }, incompleto: false, parcial: false }; o.n += d.n; for (const t in d.c) o.c[t] += d.c[t]; o.incompleto = o.incompleto || d.incompleto; o.parcial = o.parcial || d.parcial; });
    pts = Object.values(q).map(o => Object.assign(o, { pocas: o.n < POCAS })); unit = "trimestre";
  }
  const label = d => unit === "mes" ? MES[d.m - 1] + (d.m === 1 || d === pts[0] ? " " + String(d.y).slice(2) : "") : "T" + d.q + " " + String(d.y).slice(2);
  const longLabel = d => unit === "mes" ? MESL[d.m - 1] + " de " + d.y : d.q + ".º trimestre de " + d.y;
  const H = W < 500 ? 240 : 300, m = { l: 40, r: 8, t: 22, b: 34 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b, step = iw / pts.length, bw = Math.min(56, step * .68);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("width", W); svg.setAttribute("height", H);
  svg.setAttribute("role", "group"); svg.setAttribute("aria-label", "Tono de las reseñas por " + unit + ". Usa Tab para recorrer cada " + unit + ".");
  const add = (p, tag, a, t) => { const e = document.createElementNS(ns, tag); for (const k in a) e.setAttribute(k, a[k]); if (t != null) e.textContent = t; p.append(e); return e; };
  const defs = add(svg, "defs", {});
  const pat = add(defs, "pattern", { id: "hNeg", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
  add(pat, "rect", { width: 6, height: 6, fill: "var(--neg)" }); add(pat, "rect", { width: 2, height: 6, fill: "var(--hatch)" });
  const pd = add(defs, "pattern", { id: "hNeu", width: 6, height: 6, patternUnits: "userSpaceOnUse" });
  add(pd, "rect", { width: 6, height: 6, fill: "var(--neu)" }); add(pd, "circle", { cx: 3, cy: 3, r: 1.2, fill: "var(--hatch)" });
  const y = v => m.t + (1 - v / 100) * ih;
  [0, 50, 100].forEach(v => { add(svg, "line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: "var(--line)" }); add(svg, "text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end" }, v + "%"); });
  const minGap = 44; let lastX = -1e9;
  pts.forEach((d, i) => {
    const cx = m.l + step * i + step / 2, x0 = cx - bw / 2;
    const weak = d.pocas || d.incompleto;
    const pp = pct(d.c.positiva, d.n), pu = pct(d.c.neutra, d.n), pn = d.n ? 100 - pp - pu : 0;
    const desc = longLabel(d) + ": " + (d.n ? plural(d.n, "reseña", "reseñas") + ", " + pp + "% positivas, " + pu + "% neutras, " + pn + "% negativas" : "sin reseñas") +
      (d.incompleto ? ". Mes incompleto: faltan reseñas anteriores a la primera descarga" : d.pocas && d.n ? ". Pocas reseñas, poco fiable" : "") + (d.parcial ? ". En curso" : "");
    const g = add(svg, "g", { class: "col" + (weak ? " weak" : ""), tabindex: 0, role: "img", "aria-label": desc });
    add(g, "rect", { x: cx - step / 2, y: m.t, width: step, height: ih, fill: "transparent" });
    if (d.n) {
      let top = m.t;
      [["positiva", "var(--pos)"], ["neutra", "url(#hNeu)"], ["negativa", "url(#hNeg)"]].forEach(([k, fill]) => {
        const h = d.c[k] / d.n * ih; if (!h) return;
        add(g, "rect", { x: x0, y: top, width: bw, height: Math.max(0, h - 1), fill }); top += h;
      });
      add(g, "rect", { class: "hl", x: x0 - 2, y: m.t - 2, width: bw + 4, height: ih + 4, fill: "none", rx: 4 });
      if (bw >= 26) add(g, "text", { x: cx, y: m.t - 7, "text-anchor": "middle", "font-weight": 600 }, (weak ? "≈" : "") + pp + "%");
    }
    if (cx - lastX >= minGap) { add(svg, "text", { x: cx, y: H - 12, "text-anchor": "middle" }, label(d)); lastX = cx; }
    const show = () => showTip(i, cx, desc, d);
    g.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") show(); });
    g.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") hideTip(); });
    g.addEventListener("click", show);
    g.addEventListener("focus", show); g.addEventListener("blur", hideTip);
  });
  // en pantallas estrechas las columnas son finas: un toque en cualquier punto elige la más cercana
  svg.addEventListener("click", e => {
    if (e.target.closest(".col")) return;
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(pts.length - 1, Math.floor((x - m.l) / step)));
    svg.querySelectorAll(".col")[i].dispatchEvent(new Event("click"));
  });
  box.append(svg, el("div", { class: "tip", id: "tip", hidden: true, role: "status" }));
  if (pts.some(d => d.incompleto || (d.pocas && d.n))) {
    note.hidden = false;
    note.textContent = "Las columnas claras (≈) son poco fiables: meses con menos de " + POCAS + " reseñas o anteriores a la primera descarga, cuando solo se guardaron las reseñas más recientes de cada local.";
  }
  if (!chartRO && window.ResizeObserver) { let w0 = box.clientWidth, t; chartRO = new ResizeObserver(() => { if (Math.abs(box.clientWidth - w0) < 2) return; w0 = box.clientWidth; clearTimeout(t); t = setTimeout(() => { if (current === "evolucion") drawChart(); }, 120); }); chartRO.observe(box); }
  function showTip(i, cx, desc, d) {
    tipSel = i;
    box.querySelectorAll(".col").forEach((c, j) => c.classList.toggle("sel", j === i));
    const tip = $("tip"); tip.hidden = false; tip.textContent = "";
    const L = longLabel(d);
    tip.append(...[el("b", { text: L[0].toUpperCase() + L.slice(1) }),
      el("div", { text: d.n ? plural(d.n, "reseña", "reseñas") : "Sin reseñas" }),
      d.n ? el("div", { text: pct(d.c.positiva, d.n) + "% positivas · " + d.c.neutra + " neutras · " + d.c.negativa + " negativas" }) : null,
      d.incompleto ? el("div", { text: "≈ Mes incompleto (poco fiable)" }) : d.pocas && d.n ? el("div", { text: "≈ Pocas reseñas (poco fiable)" }) : null].filter(Boolean));
    const scale = box.clientWidth / W;
    const left = Math.min(box.clientWidth - tip.offsetWidth / 2 - 4, Math.max(tip.offsetWidth / 2 + 4, cx * scale));
    tip.style.left = left + "px"; tip.style.top = (m.t * scale + 8) + "px";
  }
  function hideTip() { tipSel = -1; const t = $("tip"); if (t) t.hidden = true; box.querySelectorAll(".col.sel").forEach(c => c.classList.remove("sel")); }
}
document.addEventListener("pointerdown", e => { if (current === "evolucion" && !e.target.closest(".col")) { const t = $("tip"); if (t) t.hidden = true; tipSel = -1; } });

/* ---------- RESEÑAS ---------- */
function applyParams(p) {
  F.local = p.get("local") && (p.get("local") === "all" || LNAME[p.get("local")] || !LOCALS.length) ? p.get("local") : "all";
  F.stars = new Set((p.get("estrellas") || "").split(",").filter(x => /^[1-5]$/.test(x)));
  F.tono = TONO[p.get("tono")] ? p.get("tono") : "all";
  F.fecha = ["30", "90", "365"].includes(p.get("fecha")) ? p.get("fecha") : "all";
  F.tema = TOPIC_NAMES[p.get("tema")] ? p.get("tema") : "all";
  F.q = p.get("q") || ""; $("q").value = F.q;
  shown = 20;
}
function syncHash() {
  const p = {};
  if (F.local !== "all") p.local = F.local;
  if (F.stars.size) p.estrellas = [...F.stars].sort().join(",");
  if (F.tono !== "all") p.tono = F.tono;
  if (F.fecha !== "all") p.fecha = F.fecha;
  if (F.tema !== "all") p.tema = F.tema;
  if (F.q) p.q = F.q;
  const h = "#resenas" + (Object.keys(p).length ? "?" + new URLSearchParams(p) : "");
  if (location.hash !== h) history.replaceState(null, "", h);
}
const FECHAS = { all: "Todas las fechas", "30": "Últimos 30 días", "90": "Últimos 3 meses", "365": "Últimos 12 meses" };
function activeFilters() {
  const a = [];
  if (F.local !== "all") a.push(["Local: " + (LNAME[F.local] || F.local), () => F.local = "all"]);
  [...F.stars].sort().reverse().forEach(s => a.push([s + " ★", () => F.stars.delete(s)]));
  if (F.tono !== "all") a.push(["Tono: " + TONO[F.tono].toLowerCase(), () => F.tono = "all"]);
  if (F.fecha !== "all") a.push([FECHAS[F.fecha], () => F.fecha = "all"]);
  if (F.tema !== "all") a.push(["Tema: " + TOPIC_NAMES[F.tema].toLowerCase(), () => F.tema = "all"]);
  return a;
}
function matches(r, qn) {
  if (F.local !== "all" && r.local !== F.local) return false;
  if (F.stars.size && !F.stars.has(String(r.rating))) return false;
  if (F.tono !== "all" && r.label !== F.tono) return false;
  if (F.fecha !== "all" && r.day <= HOY - +F.fecha) return false;
  if (F.tema !== "all" && !r.topics.some(t => t.t === F.tema)) return false;
  if (qn && !norm(r.text).includes(qn)) return false;
  return true;
}
const SORTS = {
  new: byNew, old: (a, b) => -byNew(a, b),
  hi: (a, b) => (b.rating || 0) - (a.rating || 0) || byNew(a, b), lo: (a, b) => (a.rating || 9) - (b.rating || 9) || byNew(a, b)
};
function renderFilterPanel() {
  const P = $("fpanel"); P.textContent = "";
  const group = (legend, kids) => el("fieldset", {}, el("legend", { text: legend }), el("div", { class: "wrap" }, kids));
  let gi = 0;
  const opt = (on, txt, fn, extra) => el("button", Object.assign({ class: "chip", type: "button", "data-k": "f" + (gi++), "aria-pressed": String(on), onclick: () => { fn(); shown = 20; renderResenas(); } }, extra || {}), txt);
  P.append(
    group("Ordenar", [["new", "Más recientes"], ["old", "Más antiguas"], ["hi", "Mejor nota"], ["lo", "Peor nota"]].map(([v, t]) => opt(F.sort === v, t, () => F.sort = v))),
    group("Local", [{ id: "all", name: "Todos" }, ...LOCALS].map(l => opt(F.local === l.id, l.name, () => F.local = l.id))),
    group("Estrellas", [5, 4, 3, 2, 1].map(s => opt(F.stars.has(String(s)), s + " ★", () => F.stars.has(String(s)) ? F.stars.delete(String(s)) : F.stars.add(String(s)), { "aria-label": s + (s === 1 ? " estrella" : " estrellas") }))),
    group("Tono", [["all", "Todos"], ["positiva", "Positivas"], ["neutra", "Neutras"], ["negativa", "Negativas"]].map(([v, t]) => opt(F.tono === v, t, () => F.tono = v))),
    group("Fecha", Object.entries(FECHAS).map(([v, t]) => opt(F.fecha === v, v === "all" ? "Todas" : t, () => F.fecha = v))),
    group("Tema", [["all", "Todos"], ...Object.entries(TOPIC_NAMES)].map(([v, t]) => opt(F.tema === v, t, () => F.tema = v))));
}
async function renderResenas() {
  const list = $("rlist"), cnt = $("rcount");
  const act = activeFilters();
  $("fcount").textContent = act.length; $("fcount").hidden = !act.length;
  $("fbtn").setAttribute("aria-label", "Filtros" + (act.length ? ", " + act.length + " activos" : ""));
  const ab = $("actives"); ab.textContent = "";
  act.forEach(([t, clear]) => ab.append(el("button", { class: "chip", type: "button", "aria-label": "Quitar filtro " + t, onclick: () => { clear(); shown = 20; renderResenas(); $("q").focus(); } }, t, el("span", { "aria-hidden": "true", text: " ×" }))));
  if (act.length > 1) ab.append(el("button", { class: "btn link", type: "button", onclick: () => { clearFilters(); renderResenas(); } }, "Quitar todos"));
  const focoK = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
  renderFilterPanel();
  if (focoK) { const b = document.querySelector('#fpanel [data-k="' + focoK + '"]'); if (b) b.focus(); } // no perder el foco del teclado
  syncHash();
  if (!REVIEWS) {
    cnt.textContent = "Cargando reseñas…"; list.textContent = ""; $("more").hidden = true;
    try { await loadReviews(); } catch (e) { cnt.textContent = "No se pudieron cargar las reseñas. Prueba a recargar."; return; }
    if (current === "resenas") renderResenas();
    return;
  }
  const qn = norm(F.q.trim());
  const all = REVIEWS.filter(r => matches(r, qn)).sort(SORTS[F.sort]);
  cnt.textContent = all.length ? "Mostrando " + Math.min(shown, all.length) + " de " + plural(all.length, "reseña", "reseñas") : "";
  $("applyF").textContent = "Ver " + plural(all.length, "reseña", "reseñas");
  list.textContent = "";
  if (!all.length) list.append(el("p", { class: "empty", text: "No hay reseñas con estos filtros." }), act.length || F.q ? el("button", { class: "btn", type: "button", onclick: () => { clearFilters(); F.q = ""; $("q").value = ""; renderResenas(); } }, "Quitar filtros y búsqueda") : null);
  all.slice(0, shown).forEach(r => list.append(reviewCard(r, qn)));
  const rest = all.length - shown;
  $("more").hidden = rest <= 0;
  $("more").textContent = "Ver " + Math.min(20, rest) + " más (quedan " + Math.max(0, rest) + ")";
  requestAnimationFrame(markClamps);
}
function clearFilters() { F.local = "all"; F.stars.clear(); F.tono = "all"; F.fecha = "all"; F.tema = "all"; shown = 20; }
function highlight(text, qn) {
  const frag = document.createDocumentFragment();
  if (!qn) { frag.append(text); return frag; }
  const nt = norm(text); let i = 0, j;
  // norm() conserva la longitud de cada letra salvo casos raros, así que los índices coinciden
  if (nt.length !== text.length) { frag.append(text); return frag; }
  while ((j = nt.indexOf(qn, i)) !== -1) { frag.append(text.slice(i, j), el("mark", { text: text.slice(j, j + qn.length) })); i = j + qn.length; }
  frag.append(text.slice(i)); return frag;
}
function reviewCard(r, qn) {
  const lab = r.label || "neutra";
  const tx = el("p", { class: "rtext clamp" }, r.text ? highlight(r.text, qn) : el("i", { text: "(sin comentario)" }));
  return el("article", { class: "rev" },
    el("div", { class: "rmeta" },
      el("span", { class: "loc", text: LNAME[r.local] || r.local }),
      r.rating ? el("span", { class: "rstars", role: "img", "aria-label": r.rating + (r.rating === 1 ? " estrella" : " estrellas"), text: starsTxt(r.rating) }) : null,
      el("span", { class: "pill " + lab }, el("span", { "aria-hidden": "true", text: TONO_ICO[lab] }), TONO[lab]),
      el("time", { datetime: r.date, text: fmtDate(r.date) })),
    tx,
    el("button", { class: "btn link more-t", type: "button", hidden: true, "aria-expanded": "false", onclick: e => { const open = tx.classList.toggle("clamp"); e.currentTarget.textContent = open ? "Leer más" : "Leer menos"; e.currentTarget.setAttribute("aria-expanded", String(!open)); } }, "Leer más"),
    el("div", { class: "rfoot" },
      (r.topics || []).map(t => el("span", { class: "ttag " + (t.s > 0 ? "p" : t.s < 0 ? "n" : "") }, TOPIC_NAMES[t.t] || t.t, el("span", { "aria-hidden": "true", text: t.s > 0 ? " ＋" : t.s < 0 ? " －" : "" }), el("span", { class: "sr", text: t.s > 0 ? " (para bien)" : t.s < 0 ? " (para mal)" : " (neutro)" }))),
      el("span", { class: "by", text: r.by === "claude" ? "Clasificada por Claude" : "Estimada por estrellas" })));
}
function markClamps() {
  document.querySelectorAll(".rev .rtext.clamp").forEach(p => { const b = p.nextElementSibling; if (b) b.hidden = p.scrollHeight <= p.clientHeight + 2; });
}
let qt;
$("q").addEventListener("input", e => { clearTimeout(qt); qt = setTimeout(() => { F.q = e.target.value; shown = 20; renderResenas(); }, 200); });
$("more").onclick = () => { const first = shown; shown += 20; renderResenas().then(() => { const c = $("rlist").children[first]; if (c) { c.setAttribute("tabindex", "-1"); c.focus(); } }); };

/* filtros: en una hoja deslizable en móvil, en una columna fija en escritorio */
const mqWide = matchMedia("(min-width:1000px)");
function placePanel() {
  const P = $("fpanel");
  if (mqWide.matches) { $("fside").append(P); if ($("sheet").open) $("sheet").close(); }
  else $("sheetBody").append(P);
  $("fside").hidden = !mqWide.matches; // en móvil no se anuncia una zona de filtros vacía
}
mqWide.addEventListener("change", placePanel);
$("fbtn").onclick = () => { $("sheet").showModal(); };
$("closeF").onclick = () => $("sheet").close();
$("applyF").onclick = () => $("sheet").close();
$("clearF").onclick = () => { clearFilters(); renderResenas(); };
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) $("sheet").close(); });
$("sheet").addEventListener("close", () => $("fbtn").focus());

/* ---------- arranque ---------- */
placePanel();
montarCabecera(parseHash().v, true);
route(true);
load();
setInterval(() => { if (!document.hidden) load(); }, 30 * 60 * 1000);
