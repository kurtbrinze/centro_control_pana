/* Walmart Análisis · Reportes (gráficas).
   1. Fill Rate por canal (CrossDock = CEDI, Directo = OC a tienda), Corporativo y por formato. Meta 95%.
      CrossDock por formato usa el detalle por tienda que publica Entregas a CEDI (rz.cedi.envios › t).
   2. Tiendas con OH 0 al CIERRE de la semana Walmart (último día con OH de cada semana): tendencia por
      canal y por formato, y por clave en la semana elegida.
   3. Desviaciones por canal: estado (rojo / amarillo / verde) y motivos.
   4. Ajuste a Forecast por canal: los motivos que elijas, combinaciones y ajuste neto (6 semanas).
   Colores: canal y formato con la paleta categórica fija (cada uno siempre el mismo color), el estado con
   los colores de estado y su texto. Cada gráfica lleva el botón de compartir (rz-tablas.js). */
window.ReportesWM = function (api) {
  'use strict';
  const { esc, tienda, frSemana, filasDia, conOH, semWM, deIso, iso, sumarIso, rangoWM, desvDatos, datosSemana, semanasConVenta } = api;
  const META = 0.95;
  const R = { n: 13, sem: null, mot: null, charts: [], desv: null, cargandoDesv: false, vista: (localStorage.getItem('wm.rpVista') || 'sem'), anCanal: 'Total', hist: null };
  const el = () => document.getElementById('v-reportes');
  const n0 = (v) => (v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('en-US'));
  const pc = (v, d = 1) => (v == null || !isFinite(v) ? '—' : (v * 100).toFixed(d) + '%');
  const SEMTX = (w) => 'S' + String(w).slice(4);

  /* ---------- colores ---------- */
  function tema() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n, d) => (cs.getPropertyValue(n) || '').trim() || d;
    const bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [20, 20, 20];
    const oscuro = (0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]) < 128;
    const S = oscuro ? ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'] : ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'];
    return { oscuro, serie: S, tx: v('--rz-tx2', oscuro ? '#9c9c9c' : '#666'), fuerte: v('--rz-tx', oscuro ? '#efefef' : '#1a1a1a'), grid: oscuro ? '#303030' : '#e7e7e7', base: oscuro ? '#474747' : '#c2c2c2', sup: oscuro ? '#191919' : '#ffffff',
      estado: { rojo: '#dc3c3d', amarillo: '#fbb315', verde: '#0aac23' } };
  }
  const CANALES = ['CrossDock', 'Directo'];
  const FORMATOS = ['Despensa', 'Maxi', 'Paiz', 'Walmart'];
  const DASH = [[], [6, 4], [2, 3], [10, 3, 2, 3]];
  const colCanal = (K, c) => K.serie[CANALES.indexOf(c) >= 0 ? CANALES.indexOf(c) : 2];
  const colFmt = (K, f) => K.serie[FORMATOS.indexOf(f) >= 0 ? FORMATOS.indexOf(f) : 4];
  const canalDe = (s) => { const t = tienda(s); return t.canal || (t.tipo === 33 ? 'CrossDock' : 'Directo'); };
  const fmtDe = (s) => { const f = tienda(s).formato || ''; return FORMATOS.includes(f) ? f : ''; };

  /* ---------- semanas ---------- */
  function semanas(n) {
    const fo = conOH(); const ult = fo[fo.length - 1] || iso(new Date());
    const out = []; let w = semWM(deIso(ult));
    for (let i = 0; i < n; i++) { out.unshift(w); w = semWM(deIso(sumarIso(rangoWM(w).desde, -1))); }
    return out;
  }
  const cierre = (w) => { const r = rangoWM(w), fo = conOH().filter((f) => f >= r.desde && f <= r.hasta); return fo[fo.length - 1] || null; };

  /* ---------- Fill Rate ---------- */
  function frFormato(F) {
    const m = {}; const acc = (f, p, ok) => { if (!f || !(p > 0)) return; const a = m[f] || (m[f] = { p: 0, ok: 0 }); a.p += p; a.ok += ok; };
    let cdSinDet = 0;
    F.cd.forEach((o) => { if (!o.t) { cdSinDet++; return; } Object.entries(o.t).forEach(([s, v]) => acc(fmtDe(s), v[0], v[1])); });
    F.di.forEach((o) => acc(fmtDe(o.tienda), o.ped, o.ok));
    const out = {}; Object.entries(m).forEach(([f, a]) => { out[f] = a.p ? a.ok / a.p : null; });
    return { fr: out, cdSinDet };
  }
  /* ---------- OH 0 al cierre ---------- */
  function oh0(w) {
    const d = cierre(w); if (!d) return null;
    const rows = filasDia(d);
    const g = () => ({ n: 0, cero: 0, tiendas: new Set(), tiendasCero: new Set() });
    const canal = {}, formato = {}, clave = {};
    rows.forEach((r) => {
      const z = r.oh <= 0;
      [[canal, r.canal], [formato, FORMATOS.includes(r.formato) ? r.formato : null]].forEach(([m, k]) => { if (!k) return; const a = m[k] || (m[k] = g()); a.n++; if (z) a.cero++; a.tiendas.add(r.s); if (z) a.tiendasCero.add(r.s); });
      const kc = r.clave + '|' + r.canal, a = clave[kc] || (clave[kc] = { clave: r.clave, canal: r.canal, n: 0, cero: 0 }); a.n++; if (z) a.cero++;
    });
    return { dia: d, canal, formato, clave };
  }

  /* ---------- pantalla ---------- */
  /* Selector arriba de Reportes: semanales (lo de siempre) o anuales (año en curso y 4 anteriores). */
  const selVista = () => `<div class="card"><div class="fila" style="gap:10px;flex-wrap:wrap"><div class="seg rp-vista" role="tablist" aria-label="Tipo de reporte">${[['sem', 'Semanales'], ['anual', 'Anuales']].map(([k, t]) => `<button type="button" role="tab" data-rpv="${k}" aria-selected="${R.vista === k}" class="${R.vista === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <span class="muted">${R.vista === 'anual' ? 'Venta y devolución por semana Walmart: año en curso contra los 4 anteriores.' : 'Fill Rate, OH 0, Desviaciones y Ajuste FCST por semana.'}</span></div></div>`;
  function enlazarVista() { el().querySelectorAll('[data-rpv]').forEach((b) => { b.onclick = () => { if (R.vista === b.dataset.rpv) return; R.vista = b.dataset.rpv; localStorage.setItem('wm.rpVista', R.vista); const y = window.scrollY; pintar(); window.scrollTo(0, y); }; }); }
  function pintar() {
    const e = el(); if (!e) return;
    R.charts.forEach((c) => { try { c.destroy(); } catch (_) {} }); R.charts = [];
    if (R.vista === 'anual') { pintarAnual(); return; }
    const W = semanas(R.n);
    if (!R.sem || !W.includes(R.sem)) R.sem = W[W.length - 1];
    const FRs = W.map((w) => frSemana(w)), fu = frSemana(R.sem);
    const O = W.map((w) => oh0(w)), ou = oh0(R.sem);
    const ff = frFormato(fu);
    const kpiFR = (t, v, sub) => `<div class="kpi"><small>${t}</small><b class="${v == null ? '' : v >= META ? 'pos' : 'neg'}">${pc(v)}</b><span>${sub}</span></div>`;
    const tieneOH = O.some(Boolean);
    e.innerHTML = selVista() + `
      <div class="card"><div class="fila" style="gap:14px;flex-wrap:wrap">
        <label>Semanas <select id="rpN">${[8, 13, 26].map((n) => `<option value="${n}"${n === R.n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Semana a detallar <select id="rpSem">${W.slice().reverse().map((w) => `<option value="${w}"${w === R.sem ? ' selected' : ''}>${SEMTX(w)} · ${String(w).slice(0, 4)}</option>`).join('')}</select></label>
        <span class="muted">Meta de Fill Rate: ${Math.round(META * 100)}% (los dos canales y el corporativo).</span></div></div>

      <h2 class="rp-h">Fill Rate</h2>
      <div class="kpis">${kpiFR('CrossDock (CEDI) · ' + SEMTX(R.sem), fu.frcd, fu.cd.length ? fu.cd.length + ' OC' : 'sin OC')}${kpiFR('Directo · ' + SEMTX(R.sem), fu.frdi, fu.di.length ? fu.di.length + ' OC a tienda' : 'sin OC')}${kpiFR('Corporativo · ' + SEMTX(R.sem), fu.corp, 'meta ' + Math.round(META * 100) + '%')}</div>
      <div class="rp-grid">
        <div class="card"><h2>Fill Rate por canal de distribución</h2><p class="sub">% de lo pedido en las OC que se entregó, por semana Walmart.</p>${leyenda([...CANALES.map((c, i) => ({ t: c === 'CrossDock' ? 'CrossDock (CEDI)' : 'Directo', c: c, dash: i })), { t: 'Meta 95%', meta: true }])}<div class="rp-c"><canvas id="rpFrCanal" role="img" aria-label="Fill Rate semanal por canal"></canvas></div></div>
        <div class="card"><h2>Fill Rate Corporativo</h2><p class="sub">Los dos canales juntos contra la meta. Resaltada la semana a detallar.</p>${leyenda([{ t: 'Corporativo', c: 'CrossDock' }, { t: 'Meta 95%', meta: true }])}<div class="rp-c"><canvas id="rpFrCorp" role="img" aria-label="Fill Rate corporativo semanal"></canvas></div></div>
        <div class="card"><h2>Fill Rate por formato</h2><p class="sub">CrossDock y Directo juntos, por formato de tienda.${FRs.some((F) => F.cd.some((o) => !o.t)) ? ' Las OC del CEDI sin detalle por tienda (anteriores al cierre en la app) no entran aquí.' : ''}</p>${leyenda([...FORMATOS.map((f, i) => ({ t: f, f, dash: i })), { t: 'Meta 95%', meta: true }])}<div class="rp-c"><canvas id="rpFrFmt" role="img" aria-label="Fill Rate semanal por formato"></canvas></div></div>
      </div>

      <h2 class="rp-h">Tiendas con OH 0 <span class="rp-nota">al cierre de la semana Walmart${ou ? ' · ' + SEMTX(R.sem) + ' cerró el ' + ou.dia.split('-').reverse().slice(0, 2).join('/') : ''}</span></h2>
      ${tieneOH ? `<div class="kpis">${CANALES.map((c) => { const a = ou && ou.canal[c]; return `<div class="kpi"><small>${c} · ${SEMTX(R.sem)}</small><b>${a ? n0(a.tiendasCero.size) : '—'} tiendas</b><span>${a ? pc(a.cero / a.n) + ' de las combinaciones tienda-clave en 0' : 'sin OH'}</span></div>`; }).join('')}</div>
      <div class="rp-grid">
        <div class="card"><h2>OH 0 por canal · tendencia</h2><p class="sub">% de las combinaciones tienda-clave con OH 0 (o negativo) el último día con OH de cada semana.</p>${leyenda(CANALES.map((c, i) => ({ t: c, c, dash: i })))}<div class="rp-c"><canvas id="rpOhCanal" role="img" aria-label="Porcentaje de combinaciones con OH cero por canal"></canvas></div></div>
        <div class="card"><h2>OH 0 por canal · ${SEMTX(R.sem)} por clave</h2><p class="sub">Tiendas con OH 0 de cada clave, al cierre de la semana.</p>${leyenda(CANALES.map((c, i) => ({ t: c, c, box: true, pat: i === 1 })))}<div class="rp-c"><canvas id="rpOhClave" role="img" aria-label="Tiendas con OH cero por clave y canal"></canvas></div></div>
        <div class="card"><h2>OH 0 por formato · tendencia</h2><p class="sub">% de las combinaciones tienda-clave con OH 0 al cierre de cada semana, por formato.</p>${leyenda(FORMATOS.map((f, i) => ({ t: f, f, dash: i })))}<div class="rp-c"><canvas id="rpOhFmt" role="img" aria-label="Porcentaje de combinaciones con OH cero por formato"></canvas></div></div>
      </div>` : '<div class="card"><p class="muted">Todavía no hay OH en la base para estas semanas.</p></div>'}

      <h2 class="rp-h">Desviaciones por canal de distribución</h2>
      <div id="rpDesv"><div class="card"><p class="muted">Cargando Desviaciones…</p></div></div>

      <h2 class="rp-h">Ajuste a Forecast por canal de distribución</h2>
      <div id="rpFc"></div>`;

    const K = tema();
    const base = (y) => ({ responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: {} },
      scales: { x: { grid: { display: false }, ticks: { color: K.tx, font: { size: 11 } } }, y: Object.assign({ grid: { color: K.grid }, border: { display: false }, ticks: { color: K.tx, font: { size: 11 } } }, y || {}) } });
    const lineaMeta = { label: 'Meta 95%', data: W.map(() => META * 100), borderColor: K.base, borderDash: [4, 4], borderWidth: 1, pointRadius: 0, type: 'line' };
    const pctTip = (c) => ' ' + c.dataset.label + ': ' + (c.parsed.y == null ? '—' : c.parsed.y.toFixed(1) + '%');
    const rango = (vals) => { const v = vals.flat().filter((x) => x != null); const mn = v.length ? Math.min(...v, 95) : 80; return { min: Math.max(0, Math.floor((mn - 3) / 5) * 5), max: 100 }; };
    const linea = (label, data, color, dash) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2, borderDash: dash, pointRadius: 0, pointHoverRadius: 5, spanGaps: true, tension: 0.2 });
    const lbl = W.map(SEMTX);
    const nueva = (id, cfg) => { const c = document.getElementById(id); if (c) R.charts.push(new Chart(c, cfg)); };

    const frC = FRs.map((F) => (F.frcd == null ? null : Math.round(F.frcd * 1000) / 10)), frD = FRs.map((F) => (F.frdi == null ? null : Math.round(F.frdi * 1000) / 10));
    nueva('rpFrCanal', { type: 'line', data: { labels: lbl, datasets: [linea('CrossDock', frC, colCanal(K, 'CrossDock'), []), linea('Directo', frD, colCanal(K, 'Directo'), [6, 4]), lineaMeta] },
      options: Object.assign(base(Object.assign(rango([frC, frD]), { ticks: { color: K.tx, font: { size: 11 }, callback: (v) => v + '%' } })), { plugins: { legend: { display: false }, tooltip: { callbacks: { label: pctTip } } } }) });
    const frK = FRs.map((F) => (F.corp == null ? null : Math.round(F.corp * 1000) / 10));
    nueva('rpFrCorp', { type: 'bar', data: { labels: lbl, datasets: [
      { label: 'Corporativo', data: frK, backgroundColor: W.map((w) => (w === R.sem ? colCanal(K, 'CrossDock') : K.oscuro ? '#2a4a6e' : '#b5d4f4')), borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 24 }, lineaMeta] },
      options: Object.assign(base(Object.assign(rango([frK]), { ticks: { color: K.tx, font: { size: 11 }, callback: (v) => v + '%' } })), { plugins: { legend: { display: false }, tooltip: { callbacks: { label: pctTip } } } }) });
    const FF = FRs.map((F) => frFormato(F).fr);
    const dsF = FORMATOS.map((f, i) => linea(f, FF.map((x) => (x[f] == null ? null : Math.round(x[f] * 1000) / 10)), colFmt(K, f), DASH[i]));
    nueva('rpFrFmt', { type: 'line', data: { labels: lbl, datasets: [...dsF, lineaMeta] },
      options: Object.assign(base(Object.assign(rango(dsF.map((d) => d.data)), { ticks: { color: K.tx, font: { size: 11 }, callback: (v) => v + '%' } })), { plugins: { legend: { display: false }, tooltip: { callbacks: { label: pctTip } } } }) });

    if (tieneOH) {
      const pctOH = (a) => (a && a.n ? Math.round((a.cero / a.n) * 1000) / 10 : null);
      const tipOH = (grupo) => (c) => { const o = O[c.dataIndex], a = o && o[grupo][c.dataset.label]; return ' ' + c.dataset.label + ': ' + (a ? (a.cero / a.n * 100).toFixed(1) + '% · ' + n0(a.tiendasCero.size) + ' tiendas en 0' : '—'); };
      nueva('rpOhCanal', { type: 'line', data: { labels: lbl, datasets: CANALES.map((c, i) => linea(c, O.map((o) => pctOH(o && o.canal[c])), colCanal(K, c), DASH[i])) },
        options: Object.assign(base({ min: 0, ticks: { color: K.tx, font: { size: 11 }, callback: (v) => v + '%' } }), { plugins: { legend: { display: false }, tooltip: { callbacks: { label: tipOH('canal'), title: (x) => { const o = O[x[0].dataIndex]; return x[0].label + (o ? ' · cierre ' + o.dia.split('-').reverse().slice(0, 2).join('/') : ''); } } } } }) });
      nueva('rpOhFmt', { type: 'line', data: { labels: lbl, datasets: FORMATOS.map((f, i) => linea(f, O.map((o) => pctOH(o && o.formato[f])), colFmt(K, f), DASH[i])) },
        options: Object.assign(base({ min: 0, ticks: { color: K.tx, font: { size: 11 }, callback: (v) => v + '%' } }), { plugins: { legend: { display: false }, tooltip: { callbacks: { label: tipOH('formato') } } } }) });
      if (ou) {
        const claves = [...new Set(Object.values(ou.clave).map((x) => x.clave))].sort(ordenClave);
        const pat = patron(colCanal(K, 'Directo'));
        nueva('rpOhClave', { type: 'bar', data: { labels: claves, datasets: CANALES.map((c, i) => ({ label: c, data: claves.map((k) => { const a = ou.clave[k + '|' + c]; return a ? a.cero : 0; }),
          backgroundColor: i === 1 ? pat : colCanal(K, c), borderColor: K.sup, borderWidth: { left: 1, right: 1 }, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 20 })) },
          options: Object.assign(base({ beginAtZero: true, ticks: { color: K.tx, font: { size: 11 }, precision: 0 } }), { plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => { const a = ou.clave[claves[c.dataIndex] + '|' + c.dataset.label]; return ' ' + c.dataset.label + ': ' + (a ? a.cero + ' de ' + a.n + ' tiendas (' + (a.cero / a.n * 100).toFixed(1) + '%)' : 'no la maneja'); } } } } }) });
      }
    }
    enlazarVista();
    $('#rpN').onchange = (ev) => { R.n = +ev.target.value; pintar(); };
    $('#rpSem').onchange = (ev) => { R.sem = ev.target.value; pintar(); };
    pintarDesv();
  }

  /* ======================= REPORTES ANUALES =======================
     Historia: historia-anual.json (VT SEMANAL y DEV SEMANAL de los libros DB 2021–2026, por semana WM,
     total / canal de la tienda / formato). Las semanas que el archivo todavía no tiene salen de la base
     de la app (venta diaria y devolución semanal). Cada año = las 52 semanas WM que terminan en la misma
     semana que la última cerrada del año en curso (como las gráficas de Excel: S1 … S52). */
  async function historia() {
    if (R.hist) return R.hist;
    try { const r = await fetch('historia-anual.json', { cache: 'no-cache' }); R.hist = r.ok ? await r.json() : { vt: {}, dev: {} }; } catch (_) { R.hist = { vt: {}, dev: {} }; }
    return R.hist;
  }
  function semanaApp(w) {
    const D = datosSemana(String(w)); if (!D || !(D.vt > 0) || D.dias < 7) return null;
    const vt = { t: 0, c: {}, f: {} }, dv = { t: 0, c: {}, f: {} };
    D.filas.forEach((x) => { const c = x.canal, f = x.formato;
      vt.t += x.vt; vt.c[c] = (vt.c[c] || 0) + x.vt; vt.f[f] = (vt.f[f] || 0) + x.vt;
      if (D.hayDev) { dv.t += x.dev; dv.c[c] = (dv.c[c] || 0) + x.dev; dv.f[f] = (dv.f[f] || 0) + x.dev; } });
    return { vt, dev: D.hayDev ? dv : null };
  }
  function serieAnual(H) {
    const VT = Object.assign({}, H.vt), DEV = Object.assign({}, H.dev);
    const hoy = iso(new Date());
    (semanasConVenta() || []).map(String).forEach((w) => { if (VT[w]) return; if (rangoWM(w).hasta >= hoy) return; const a = semanaApp(w); if (a) { VT[w] = a.vt; if (a.dev) DEV[w] = a.dev; } });
    const todas = Object.keys(VT).sort();
    const ult = todas[todas.length - 1]; if (!ult) return null;
    const y0 = +ult.slice(0, 4), wn = +ult.slice(4);
    const anios = [y0 - 4, y0 - 3, y0 - 2, y0 - 1, y0];
    const series = anios.map((y) => {
      let fin = String(y * 100 + wn); if (!VT[fin]) { const prev = todas.filter((w) => w <= fin).pop(); fin = prev && prev.slice(0, 4) === String(y) ? prev : fin; }
      const i = todas.indexOf(fin); const ws = i >= 0 ? todas.slice(Math.max(0, i - 51), i + 1) : [];
      while (ws.length < 52) ws.unshift(null);
      return { y, ws };
    });
    return { VT, DEV, anios, series, ult, etiquetas: series[series.length - 1].ws.map((w, j) => (w ? 'S' + (+w.slice(4)) : 'S' + (j + 1))) };
  }
  /* Colores por año: un solo tono, del más claro (más antiguo) al más fuerte (año en curso). */
  function colAnios(K, n) {
    const base = K.serie[0], sup = K.sup;
    const hx = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const mez = (a, b, t) => '#' + hx(a).map((v, i) => Math.round(v * (1 - t) + hx(b)[i] * t).toString(16).padStart(2, '0')).join('');
    const tSup = /^#/.test(sup) ? sup : (K.oscuro ? '#191919' : '#ffffff');
    return Array.from({ length: n }, (_, i) => (i === n - 1 ? base : mez(base, tSup, 0.72 - i * 0.16)));
  }
  function devMeta() { try { const o = JSON.parse(localStorage.getItem('rz.wm.devMeta') || 'null'); if (o != null && +o > 0) return +o / 100; const p = JSON.parse(localStorage.getItem('ad_paramsDev') || '{}') || {}; if (+p.devMeta > 0) return +p.devMeta / 100; } catch (_) {} return 0.035; }
  async function pintarAnual() {
    const e = el(); if (!e) return;
    e.innerHTML = selVista() + '<div class="card"><p class="muted">Cargando la historia anual…</p></div>'; enlazarVista();
    const H = await historia(); if (R.vista !== 'anual') return;
    const S = serieAnual(H);
    if (!S) { e.innerHTML = selVista() + '<div class="card"><p class="muted">No hay historia semanal para graficar.</p></div>'; enlazarVista(); return; }
    const K = tema(), COL = colAnios(K, S.anios.length);
    const val = (M, w, g, k) => { const o = w && M[w]; if (!o) return null; return g === 't' ? o.t : (o[g] && o[g][k] != null ? o[g][k] : null); };
    const fmtN = (v) => (v == null ? '' : n0(v));
    const tabla = (filas, fmt) => `<details class="rp-tbl"><summary>Ver datos</summary><div class="tbox"><table class="tb"><thead><tr><th>Año</th>${S.etiquetas.map((l) => `<th class="r">${l}</th>`).join('')}</tr></thead><tbody>${filas.map((f) => `<tr><td><b>${f.y}</b></td>${f.d.map((v) => `<td class="r">${fmt(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
    const ley = S.anios.map((y, i) => ({ t: String(y), col: COL[i] }));
    const leyHTML = `<div class="rp-ley">${ley.map((x, i) => `<span><i style="width:18px;height:0;border-top:${i === ley.length - 1 ? 3 : 2}px solid ${x.col}"></i>${esc(x.t)}</span>`).join('')}</div>`;
    const datosDe = (M, g, k) => S.series.map((s) => ({ y: s.y, ws: s.ws, d: s.ws.map((w) => val(M, w, g, k)) }));
    const pctDev = (g, k) => S.series.map((s) => ({ y: s.y, ws: s.ws, d: s.ws.map((w) => { const v = val(S.VT, w, g, k), d = val(S.DEV, w, g, k); return v > 0 && d != null ? d / v : null; }) }));
    const CAN = ['Total', 'CrossDock', 'Directo'];
    const titCan = R.anCanal === 'Total' ? 'todos los canales' : R.anCanal === 'CrossDock' ? 'CrossDock (CEDI)' : 'Directo';
    const T = datosDe(S.VT, 't'), F = FORMATOS.map((f) => ({ f, s: datosDe(S.VT, 'f', f) }));
    const D = R.anCanal === 'Total' ? pctDev('t') : pctDev('c', R.anCanal);
    const sufT = (d) => d.reduce((a, v) => a + (v || 0), 0);
    e.innerHTML = selVista() + `
      <h2 class="rp-h">Venta anual por semana <span class="rp-nota">${S.anios[0]}–${S.anios[S.anios.length - 1]} · 52 semanas que terminan en la ${S.etiquetas[51]} (última cerrada: ${S.ult})</span></h2>
      <div class="card"><div class="fila" style="justify-content:space-between"><h2>Total unidades vendidas · todos los formatos de Walmart</h2></div>
        <p class="sub">Venta POS por semana Walmart. ${S.anios.map((y, i) => `${y}: ${n0(sufT(T[i].d))}`).join(' · ')} unidades en las 52 semanas.</p>${leyHTML}
        <div class="rp-c" style="height:320px"><canvas id="anTot" role="img" aria-label="Venta semanal total por año"></canvas></div>${tabla(T, fmtN)}</div>
      <h2 class="rp-h">Venta anual por semana por formato</h2>
      <div class="rp-grid">${F.map((x) => `<div class="card"><h2>Venta semanal ${esc(x.f)}</h2><p class="sub">${S.anios[S.anios.length - 1]}: ${n0(sufT(x.s[x.s.length - 1].d))} u · ${S.anios[S.anios.length - 2]}: ${n0(sufT(x.s[x.s.length - 2].d))} u (52 semanas)</p>${leyHTML}<div class="rp-c"><canvas id="anF_${esc(x.f)}" role="img" aria-label="Venta semanal ${esc(x.f)} por año"></canvas></div>${tabla(x.s, fmtN)}</div>`).join('')}</div>
      <h2 class="rp-h">Devolución anual por semana</h2>
      <div class="card"><div class="fila" style="justify-content:space-between;flex-wrap:wrap;gap:10px"><h2>% devolución por semana · ${titCan}</h2>
          <div class="seg" role="group" aria-label="Canal">${CAN.map((c) => `<button type="button" data-ancan="${c}" class="${R.anCanal === c ? 'on' : ''}">${c === 'CrossDock' ? 'CrossDock (CEDI)' : c}</button>`).join('')}</div></div>
        <p class="sub">Devolución ÷ venta POS de la semana, por canal de distribución de la tienda. Línea punteada: meta ${(devMeta() * 100).toFixed(1)}%.</p>
        <div class="rp-ley">${ley.map((x, i) => `<span><i style="width:18px;height:0;border-top:${i === ley.length - 1 ? 3 : 2}px solid ${x.col}"></i>${esc(x.t)}</span>`).join('')}<span><i style="width:18px;height:0;border-top:2px dashed ${K.base}"></i>Meta</span></div>
        <div class="rp-c" style="height:300px"><canvas id="anDev" role="img" aria-label="Porcentaje de devolución semanal por año"></canvas></div>${tabla(D, (v) => (v == null ? '' : (v * 100).toFixed(2) + '%'))}</div>`;
    enlazarVista();
    e.querySelectorAll('[data-ancan]').forEach((b) => { b.onclick = () => { R.anCanal = b.dataset.ancan; const y = window.scrollY; R.charts.forEach((c) => { try { c.destroy(); } catch (_) {} }); R.charts = []; pintarAnual().then(() => window.scrollTo(0, y)); }; });
    const ds = (rows, pct) => rows.map((r, i) => { const ult = i === rows.length - 1; return { label: String(r.y), data: r.d.map((v) => (v == null ? null : pct ? Math.round(v * 10000) / 100 : Math.round(v))), _ws: r.ws, borderColor: COL[i], backgroundColor: COL[i], borderWidth: ult ? 3 : 2, pointRadius: ult ? 2.5 : 0, pointHoverRadius: 5, spanGaps: false, tension: 0.15, order: rows.length - i }; });
    const opt = (pct, extra) => ({ responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { itemSort: (a, b) => b.datasetIndex - a.datasetIndex, callbacks: {
        title: (x) => 'Semana ' + x[0].label,
        label: (c) => { const w = (c.dataset._ws || [])[c.dataIndex]; return ' ' + c.dataset.label + (w ? ' (' + w + ')' : '') + ': ' + (c.parsed.y == null ? '—' : pct ? c.parsed.y.toFixed(2) + '%' : n0(c.parsed.y)); } } } },
      scales: { x: { grid: { display: false }, ticks: { color: K.tx, font: { size: 10 }, maxRotation: 0, autoSkip: true, autoSkipPadding: 6 } },
        y: Object.assign({ beginAtZero: true, grid: { color: K.grid }, border: { display: false }, ticks: { color: K.tx, font: { size: 11 }, callback: (v) => (pct ? v + '%' : n0(v)) } }, extra || {}) } });
    const nueva = (id, cfg) => { const c = document.getElementById(id); if (c) R.charts.push(new Chart(c, cfg)); };
    nueva('anTot', { type: 'line', data: { labels: S.etiquetas, datasets: ds(T) }, options: opt(false) });
    F.forEach((x) => nueva('anF_' + x.f, { type: 'line', data: { labels: S.etiquetas, datasets: ds(x.s) }, options: opt(false) }));
    const meta = devMeta() * 100;
    nueva('anDev', { type: 'line', data: { labels: S.etiquetas, datasets: [...ds(D, true), { label: 'Meta', data: S.etiquetas.map(() => meta), borderColor: K.base, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, order: 99 }] }, options: opt(true) });
  }
  const $ = (s) => el().querySelector(s);
  const ORDEN = ['S19', 'SR16', '5HM4', '6PC4', '10HR3', '10HD7', '5HD2', '5CHD', '1CHD', 'S13', 'S26', 'S11', 'S25'];
  const ordenClave = (a, b) => { const i = ORDEN.indexOf(a), j = ORDEN.indexOf(b); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || String(a).localeCompare(String(b)); };
  function patron(color) {
    const c = document.createElement('canvas'); c.width = c.height = 6; const g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 6, 6); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 6); g.lineTo(6, 0); g.stroke();
    return g.createPattern(c, 'repeat');
  }
  /* Leyenda propia: cuadro o línea del color de la serie + el texto en tinta normal. */
  function leyenda(items) {
    const K = tema();
    return `<div class="rp-ley">${items.map((x) => {
      const col = x.meta ? K.base : x.c ? colCanal(K, x.c) : x.f ? colFmt(K, x.f) : x.col;
      const dash = x.meta ? 'dashed' : x.dash ? (x.dash === 2 ? 'dotted' : 'dashed') : 'solid';
      const mk = x.box ? `<i style="width:10px;height:10px;border-radius:2px;background:${col};${x.pat ? 'background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.45) 0 2px,transparent 2px 5px);' : ''}"></i>` : `<i style="width:18px;height:0;border-top:2px ${dash} ${col}"></i>`;
      return `<span>${mk}${esc(x.t)}</span>`;
    }).join('')}</div>`;
  }

  /* ---------- Desviaciones y Ajuste FCST ---------- */
  async function pintarDesv() {
    const box = document.getElementById('rpDesv'), fc = document.getElementById('rpFc'); if (!box) return;
    let D = R.desv;
    if (!D) { try { D = await desvDatos(); R.desv = D; } catch (e) { D = null; } }
    if (!document.getElementById('rpDesv')) return;
    if (!D || !D.A) { box.innerHTML = '<div class="card"><p class="muted">Desviaciones todavía no tiene reportes procesados. Ábrela una vez (pestaña Desviaciones) para que haya datos.</p></div>'; fc.innerHTML = ''; return; }
    const K = tema(), C = D.A.combos, canal = (c) => D.canalDe(c);
    const EST = [['rojo', 'Rojo · requiere OC manual'], ['amarillo', 'Amarillo · vigilar'], ['verde', 'Verde · en orden']];
    const cnt = {}; CANALES.forEach((c) => { cnt[c] = { rojo: 0, amarillo: 0, verde: 0, n: 0 }; });
    const mot = {};
    C.forEach((c) => { const k = canal(c); if (!cnt[k]) return; cnt[k][c.estado] = (cnt[k][c.estado] || 0) + 1; cnt[k].n++; if (c.estado !== 'verde' && c.motivo) { const m = mot[c.motivo] || (mot[c.motivo] = { CrossDock: 0, Directo: 0 }); m[k]++; } });
    const motivos = Object.entries(mot).sort((a, b) => (b[1].CrossDock + b[1].Directo) - (a[1].CrossDock + a[1].Directo)).slice(0, 8).map((x) => x[0]);
    box.innerHTML = `<div class="kpis">${CANALES.map((k) => `<div class="kpi"><small>${k} · ● rojo</small><b class="neg">${n0(cnt[k].rojo)}</b><span>▲ ${n0(cnt[k].amarillo)} amarillo · de ${n0(cnt[k].n)} combinaciones</span></div>`).join('')}</div>
      <div class="rp-grid">
        <div class="card"><h2>Estado por canal</h2><p class="sub">Combinaciones tienda-ítem según el análisis de Desviaciones.</p>${leyenda(EST.map(([e, t]) => ({ t: (e === 'rojo' ? '● ' : e === 'amarillo' ? '▲ ' : '✓ ') + t, col: K.estado[e], box: true })))}<div class="rp-c" style="height:170px"><canvas id="rpDvEst" role="img" aria-label="Combinaciones por estado y canal"></canvas></div></div>
        <div class="card"><h2>Motivos por canal</h2><p class="sub">Combinaciones en rojo o amarillo por motivo (los ${motivos.length} más frecuentes).</p>${leyenda(CANALES.map((c) => ({ t: c, c, box: true, pat: c === 'Directo' })))}<div class="rp-c" style="height:${Math.max(200, motivos.length * 44 + 60)}px"><canvas id="rpDvMot" role="img" aria-label="Motivos de desviación por canal"></canvas></div></div>
      </div>`;
    const tick = { color: K.tx, font: { size: 11 } };
    const nueva = (id, cfg) => { const c = document.getElementById(id); if (c) R.charts.push(new Chart(c, cfg)); };
    nueva('rpDvEst', { type: 'bar', data: { labels: CANALES, datasets: EST.map(([e, t]) => ({ label: t, data: CANALES.map((k) => cnt[k][e] || 0), backgroundColor: K.estado[e], borderColor: K.sup, borderWidth: { left: 0, right: 2 }, maxBarThickness: 26 })) },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false } }, scales: { x: { stacked: true, grid: { color: K.grid }, ticks: Object.assign({ precision: 0 }, tick) }, y: { stacked: true, grid: { display: false }, ticks: tick } } } });
    nueva('rpDvMot', { type: 'bar', data: { labels: motivos, datasets: CANALES.map((k) => ({ label: k, data: motivos.map((m) => mot[m][k]), backgroundColor: k === 'Directo' ? patron(colCanal(K, k)) : colCanal(K, k), borderColor: K.sup, borderWidth: { top: 1, bottom: 1 }, borderRadius: { topRight: 4, bottomRight: 4 }, borderSkipped: 'left', maxBarThickness: 16 })) },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false } }, scales: { x: { beginAtZero: true, grid: { color: K.grid }, ticks: Object.assign({ precision: 0 }, tick) }, y: { grid: { display: false }, ticks: Object.assign({}, tick, { callback(v) { const s = this.getLabelForValue(v); return s.length > 34 ? s.slice(0, 33) + '…' : s; } }) } } } });
    pintarFc(D, K);
  }
  function pintarFc(D, K) {
    const fc = document.getElementById('rpFc'); if (!fc) return;
    const W = (D.A.fcstWeeks || []).slice(0, 6);
    const L = (D.fc || []).filter((l) => l.incl !== false);
    const todos = [...new Set(L.map((l) => l.c.motivo || 'Sin motivo'))].sort();
    if (!L.length) { fc.innerHTML = '<div class="card"><p class="muted">No hay combinaciones con ajuste de forecast sugerido.</p></div>'; return; }
    const sel = R.mot ? R.mot.filter((m) => todos.includes(m)) : todos.slice();
    const delta = (l) => { const c = l.c, up = Object.fromEntries((c.uplifts || []).map((u) => [u.L, u.pct])); return W.reduce((a, w) => a + (Math.round(l.base * (1 + (up[w] || 0))) - (c.fcstW && c.fcstW[w] != null ? c.fcstW[w] : 0)), 0); };
    const M = {}, T = { CrossDock: { n: 0, d: 0 }, Directo: { n: 0, d: 0 } };
    L.forEach((l) => { const m = l.c.motivo || 'Sin motivo'; if (!sel.includes(m)) return; const k = D.canalDe(l.c); if (!T[k]) return; const d = delta(l); T[k].n++; T[k].d += d; const a = M[m] || (M[m] = { CrossDock: { n: 0, d: 0 }, Directo: { n: 0, d: 0 } }); a[k].n++; a[k].d += d; });
    const mots = Object.keys(M).sort((a, b) => Math.abs(M[b].CrossDock.d + M[b].Directo.d) - Math.abs(M[a].CrossDock.d + M[a].Directo.d));
    fc.innerHTML = `<div class="card"><h2>Motivos a incluir</h2><div class="chips rp-mot">${todos.map((m) => `<label class="chip${sel.includes(m) ? ' on' : ''}"><input type="checkbox" data-rpmot="${esc(m)}"${sel.includes(m) ? ' checked' : ''}> ${esc(m)}</label>`).join('')}</div>
        <div class="fila" style="margin-top:8px;gap:8px"><button class="btn ghost" data-rpmots="todos">Todos</button><button class="btn ghost" data-rpmots="ninguno">Ninguno</button><span class="muted">Ajuste neto = forecast sugerido − forecast vigente, sumando las próximas ${W.length} semanas.</span></div></div>
      <div class="kpis">${CANALES.map((k) => `<div class="kpi"><small>${k}</small><b class="${T[k].d < 0 ? 'neg' : T[k].d > 0 ? 'pos' : ''}">${T[k].d > 0 ? '+' : ''}${n0(T[k].d)} u</b><span>${n0(T[k].n)} combinaciones a ajustar</span></div>`).join('')}</div>
      ${mots.length ? `<div class="card"><h2>Ajuste neto por motivo y canal</h2><p class="sub">Unidades que se suben (+) o bajan (−) del forecast en ${W.length} semanas.</p>${leyenda(CANALES.map((c) => ({ t: c, c, box: true, pat: c === 'Directo' })))}<div class="rp-c" style="height:${Math.max(200, mots.length * 44 + 60)}px"><canvas id="rpFcMot" role="img" aria-label="Ajuste neto de forecast por motivo y canal"></canvas></div></div>` : '<div class="card"><p class="muted">Elige al menos un motivo.</p></div>'}`;
    const tick = { color: K.tx, font: { size: 11 } };
    const cv = document.getElementById('rpFcMot');
    if (cv) R.charts.push(new Chart(cv, { type: 'bar', data: { labels: mots, datasets: CANALES.map((k) => ({ label: k, data: mots.map((m) => Math.round(M[m][k].d)), backgroundColor: k === 'Directo' ? patron(colCanal(K, k)) : colCanal(K, k), borderColor: K.sup, borderWidth: { top: 1, bottom: 1 }, borderRadius: 4, borderSkipped: false, maxBarThickness: 16 })) },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false, callbacks: { label: (c) => { const a = M[mots[c.dataIndex]][c.dataset.label]; return ' ' + c.dataset.label + ': ' + (a.d > 0 ? '+' : '') + n0(a.d) + ' u · ' + a.n + ' combinaciones'; } } } },
        scales: { x: { grid: { color: (c) => (c.tick && c.tick.value === 0 ? K.base : K.grid) }, ticks: Object.assign({ precision: 0 }, tick) }, y: { grid: { display: false }, ticks: Object.assign({}, tick, { callback(v) { const s = this.getLabelForValue(v); return s.length > 34 ? s.slice(0, 33) + '…' : s; } }) } } } }));
    fc.querySelectorAll('[data-rpmot]').forEach((i) => { i.onchange = () => { const s = new Set(sel); if (i.checked) s.add(i.dataset.rpmot); else s.delete(i.dataset.rpmot); R.mot = [...s]; R.charts = R.charts.filter((c) => { if (c.canvas && c.canvas.id === 'rpFcMot') { c.destroy(); return false; } return true; }); pintarFc(D, K); }; });
    fc.querySelectorAll('[data-rpmots]').forEach((b) => { b.onclick = () => { R.mot = b.dataset.rpmots === 'todos' ? todos.slice() : []; R.charts = R.charts.filter((c) => { if (c.canvas && c.canvas.id === 'rpFcMot') { c.destroy(); return false; } return true; }); pintarFc(D, K); }; });
  }
  return { pintar, refrescarDesv: () => { R.desv = null; } };
};
