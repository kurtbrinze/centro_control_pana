/* Walmart Análisis · Desviaciones › Catálogo FCST.
   Cuando Walmart comparte su catálogo de FCST (ITEM, TIENDA, _VTA_LW5.._LW1, _OH…, _FCST_TW.._FCST_5W):
   1) lo compara contra el FCST de Retail Link cargado en el app (el último y el anterior) y contra la venta;
   2) grafica por clave - Item NBR (descargables);
   3) revisa si Walmart aplicó el último «Sugerido de ajuste GT» enviado;
   4) arma un FCST sugerido con la temporada del año pasado (historia DB) y lo devuelve en el mismo formato del
      catálogo, con las pestañas Ajuste FCST, Resumen por clave y Criterio.
   Se carga dentro de desv.js, que le da S (estado), esc, fmt, pct, wkTxt, api, render, toast y busy. */
window.DesvFcstWM = function (ctx) {
  'use strict';
  const { S, esc, fmt, wkTxt, api, render, toast, busy } = ctx;
  const n0 = (v) => (v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('en-US'));
  const pc = (v) => (v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + Math.round(v * 100) + '%');
  const F = S.cf || (S.cf = { tab: 'resumen', par: { f1: 1.20, pre: 25, piso1: true, f2: 1.10, f3: 1.00, mezcla: 50, base: 5 }, charts: [] });
  try { Object.assign(F.par, JSON.parse(localStorage.getItem('wa.cfPar') || '{}')); } catch (_) {}
  const guardaPar = () => { try { localStorage.setItem('wa.cfPar', JSON.stringify(F.par)); } catch (_) {} };

  /* ---------- memoria del último catálogo (IndexedDB) ---------- */
  const IDB = () => new Promise((ok, mal) => { const r = indexedDB.open('wa_catalogo', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  async function kv(k, v) { try { const db = await IDB(); return await new Promise((ok) => { const t = db.transaction('kv', v === undefined ? 'readonly' : 'readwrite'), st = t.objectStore('kv'); const q = v === undefined ? st.get(k) : st.put(v, k); q.onsuccess = () => ok(v === undefined ? q.result : v); q.onerror = () => ok(null); }); } catch (_) { return null; } }
  let cargado = false;
  async function asegurar() { if (!cargado) { cargado = true; const c = await kv('ultimo'); if (c && !F.cat) { F.cat = c; render(); } } }

  /* ---------- leer el catálogo ---------- */
  async function leerCatalogo(file) {
    busy(true, 'Leyendo ' + file.name + '…');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', dense: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
    const h = rows.findIndex((r) => r && r.map((x) => String(x || '').trim().toUpperCase()).includes('ITEM') && r.map((x) => String(x || '').trim().toUpperCase()).includes('TIENDA'));
    if (h < 0) { busy(false); return toast('No encuentro las columnas ITEM y TIENDA en ' + file.name); }
    const head = rows[h].map((x) => String(x || '').trim());
    const ix = (n) => head.findIndex((x) => x.toUpperCase() === n.toUpperCase());
    const lin = [];
    for (const r of rows.slice(h + 1)) {
      const s = +r[ix('TIENDA')], i = +r[ix('ITEM')]; if (!s || !i) continue;
      const o = { raw: head.map((_, j) => r[j]), s, i, desc: r[ix('DESCRIPCION_COMPLETA')] || '', name: r[ix('NOMBRE')] || '', vnpk: +r[ix('VNPK_QTY')] || 1 };
      o.lw = ['_VTA_LW5_UNI', '_VTA_LW4_UNI', '_VTA_LW3_UNI', '_VTA_LW2_UNI', '_VTA_LW1_UNI'].map((n) => +r[ix(n)] || 0);
      o.f = ['_FCST_TW', '_FCST_1W', '_FCST_2W', '_FCST_3W', '_FCST_4W', '_FCST_5W'].map((n) => (ix(n) >= 0 ? +r[ix(n)] || 0 : null));
      o.v5 = o.lw.reduce((a, b) => a + b, 0) / 5;
      lin.push(o);
    }
    F.cat = { nombre: file.name, fecha: new Date().toISOString(), head, lin };
    await kv('ultimo', F.cat);
    F.sol = null; busy(false); toast('Catálogo leído: ' + lin.length + ' combinaciones'); render();
  }

  /* ---------- emparejar con el FCST del app ---------- */
  function snaps() { return ((S.data && S.data.fcstSnaps) || []).slice().sort((a, b) => String(a.requested).localeCompare(String(b.requested))); }
  const idxSnap = (sn) => { const m = new Map(); (sn.rows || []).forEach((r) => m.set(r.s + '|' + r.i, r.w)); return m; };
  /* La semana TW del catálogo es la del snapshot del app donde coincide (diferencia mínima). */
  function emparejar() {
    if (F._emp && F._emp.cat === F.cat && F._emp.n === snaps().length) return F._emp;
    const L = snaps(); let best = null;
    L.forEach((sn, si) => { const m = idxSnap(sn); (sn.weeks || []).slice(0, 4).forEach((w, j) => {
      let d = 0, n = 0; for (const o of F.cat.lin) { const v = m.get(o.s + '|' + o.i); if (v && v[w] != null) { d += Math.abs(v[w] - (o.f[0] || 0)); n++; } }
      if (n && (!best || d / n < best.err)) best = { si, tw: w, err: d / n, n };
    }); });
    if (!best) return (F._emp = { cat: F.cat, n: L.length, ok: false });
    const app = L[L.length - 1], prev = L.length > 1 ? L[L.length - 2] : null;
    const tw = best.tw, sem = (k) => { const ws = (L[best.si].weeks || []); const j = ws.indexOf(tw) + k; return ws[j] != null ? ws[j] : null; };
    return (F._emp = { cat: F.cat, n: L.length, ok: true, tw, W: [0, 1, 2, 3, 4, 5].map(sem), app, prev, mApp: idxSnap(app), mPrev: prev ? idxSnap(prev) : new Map(), err: best.err });
  }
  function claveDe() {
    const m = {}; const it = (S.params && S.params.items) || {};
    for (const [k, v] of Object.entries(it)) { if (v.itemD) m[+v.itemD] = k; if (v.itemC) m[+v.itemC] = k + ' CD'; }
    const h = S.data && S.data.hist && S.data.hist.items; if (h) for (const [i, v] of Object.entries(h)) if (!m[+i] && v.clave) m[+i] = v.clave + (v.canal === 'CEDI' ? ' CD' : '');
    return (i) => m[+i] || 'Item ' + i;
  }
  /* Filas de análisis: por combinación, semanas 1..4 (después de TW). */
  function datos() {
    const E = emparejar(); if (!E.ok) return null;
    const cl = claveDe();
    const filas = F.cat.lin.map((o) => {
      const a = E.mApp.get(o.s + '|' + o.i) || {}, p = E.mPrev.get(o.s + '|' + o.i) || {};
      const x = { ...o, clave: cl(o.i), c: [], a: [], p: [] };
      for (let k = 1; k <= 4; k++) { const w = E.W[k]; x.c.push(o.f[k] || 0); x.a.push(w != null && a[w] != null ? a[w] : null); x.p.push(w != null && p[w] != null ? p[w] : null); }
      return x;
    });
    return { E, filas, W4: E.W.slice(1, 5) };
  }
  const sum = (l, f) => l.reduce((t, x) => t + (f(x) || 0), 0);

  /* ---------- solicitud enviada (último Sugerido de ajuste GT) ---------- */
  async function leerSolicitud() {
    if (!S.dir) return toast('Conecta la carpeta del proyecto en «Carga de datos».');
    const d = await S.dir.getDirectoryHandle('Ajuste FCST').then((x) => x.getDirectoryHandle('Solicitudes')).catch(() => null);
    if (!d) return toast('No encuentro Ajuste FCST\\Solicitudes.');
    let ult = null;
    for await (const [n, h] of d.entries()) if (h.kind === 'file' && /^Sugerido de ajuste GT.*\.xlsx$/i.test(n)) { const f = await h.getFile(); if (!ult || f.lastModified > ult.f.lastModified) ult = { n, f }; }
    if (!ult) return toast('No hay ningún «Sugerido de ajuste GT» en Solicitudes.');
    busy(true, 'Leyendo ' + ult.n + '…');
    const wb = XLSX.read(await ult.f.arrayBuffer(), { type: 'array', dense: true, sheets: ['Plantilla CARGA', 'CALCULO POSITIVO'] });
    const pc_ = XLSX.utils.sheet_to_json(wb.Sheets['Plantilla CARGA'], { header: 1, raw: true, defval: null });
    const cp = XLSX.utils.sheet_to_json(wb.Sheets['CALCULO POSITIVO'] || {}, { header: 1, raw: true, defval: null });
    const cid2i = {}; cp.slice(26).forEach((r) => { if (r && r[6] && r[7]) cid2i[+r[7]] = +r[6]; });
    const hd = (pc_[0] || []).map((x) => String(x || ''));
    const wcols = hd.map((x, j) => [x.match(/Lift WK(\d+)/i), j]).filter(([m]) => m).map(([m, j]) => [+m[1], j]);
    const lin = {};
    pc_.slice(1).forEach((r) => { if (!r || !r[1] || !r[3]) return; const i = cid2i[+r[1]]; if (!i) return; const k = +r[3] + '|' + i; const o = lin[k] || (lin[k] = {}); wcols.forEach(([wk, j]) => { o[wk] = (o[wk] || 0) + (+r[j] || 0); }); });
    F.sol = { nombre: ult.n, fecha: new Date(ult.f.lastModified).toISOString(), lin };
    busy(false); render();
  }

  /* ---------- sugerido ---------- */
  function histPos(w) { const h = S.data && S.data.hist && S.data.hist.weeks && S.data.hist.weeks[w]; if (!h || !h.pos) return null; if (!h._m) { h._m = new Map(); h.pos.forEach(([s, i, v]) => h._m.set(s + '|' + i, (h._m.get(s + '|' + i) || 0) + v)); } return h._m; }
  function sugerido(D) {
    const P = F.par, E = D.E, tw = E.tw, ly = (w) => w - 100;
    const baseW = []; for (let k = P.base; k >= 1; k--) baseW.push(ly(tw) - k);
    const sem = [E.W[1], E.W[2], E.W[3]];
    const falta = [...baseW, ...sem.map(ly)].filter((w) => !histPos(w));
    if (falta.length) return { falta };
    const HB = baseW.map(histPos), HS = sem.map((w) => histPos(ly(w)));
    const itB = {}, itS = [{}, {}, {}];
    const comb = D.filas.map((x) => {
      const k = x.s + '|' + x.i, b = HB.reduce((t, m) => t + (m.get(k) || 0), 0) / baseW.length, s = HS.map((m) => m.get(k) || 0);
      if (b > 0) { itB[x.i] = (itB[x.i] || 0) + b; s.forEach((v, j) => { itS[j][x.i] = (itS[j][x.i] || 0) + v; }); }
      return { x, b, s };
    });
    const mz = P.mezcla / 100;
    const out = comb.map(({ x, b, s }) => {
      const ixI = [0, 1, 2].map((j) => (itB[x.i] ? Math.min(5, Math.max(0.5, itS[j][x.i] / itB[x.i])) : 1));
      const ix = [0, 1, 2].map((j) => (b >= 3 ? mz * Math.min(4, Math.max(0.5, s[j] / b)) + (1 - mz) * ixI[j] : ixI[j]));
      const e = ix.map((v) => x.v5 * v);
      const sinHist = x.v5 <= 0 && b <= 0;
      let s1 = e[0] * P.f1 + (P.pre / 100) * Math.max(0, e[1] - e[0]); if (P.piso1) s1 = Math.max(s1, x.c[0]);
      const sug = sinHist ? [x.c[0], x.c[1], x.c[2]] : [s1, e[1] * P.f2, e[2] * P.f3].map((v) => Math.round(v * 100) / 100);
      return { x, ly: s, base: b, e, sug, aj: sug.map((v, j) => Math.round((v - x.c[j]) * 100) / 100), crit: sinHist ? 'Sin historia: se deja el catálogo' : b >= 3 ? 'Temporada de la tienda y del item' : 'Índice del item' };
    });
    return { out, sem, baseW };
  }

  /* ---------- pantalla ---------- */
  function vista() {
    asegurar();
    const carga = `<div class="card"><div class="fila" style="justify-content:space-between;flex-wrap:wrap;gap:10px;align-items:flex-start">
      <div><h2 style="margin:0">Catálogo FCST de Walmart</h2><p class="sub" style="margin:4px 0 0">Carga el catálogo que comparte Walmart (ITEM, TIENDA, _VTA_LW…, _FCST_TW…_FCST_5W) para compararlo con el FCST del app, ver si aplicaron tu último ajuste y armar un FCST sugerido en su mismo formato.</p>
      ${F.cat ? `<p class="sub" style="margin:6px 0 0"><b>${esc(F.cat.nombre)}</b> · ${n0(F.cat.lin.length)} combinaciones · leído ${esc(new Date(F.cat.fecha).toLocaleString('es-GT'))}</p>` : ''}</div>
      <label class="btn" style="cursor:pointer">${F.cat ? 'Cargar otro catálogo' : 'Cargar catálogo'}<input type="file" accept=".xlsx,.xls" data-cfcat hidden></label></div></div>`;
    if (!F.cat) return carga;
    const D = datos();
    if (!D) return carga + '<div class="card"><p class="neg">No pude emparejar el catálogo con el FCST del app: carga el FCST de Retail Link en «Carga de datos».</p></div>';
    const E = D.E, W4 = D.W4;
    const info = `<p class="sub" style="margin:0 0 10px">TW del catálogo = <b>${E.tw}</b> (${esc(wkTxt(E.tw))})${E.err > 0.5 ? ' · <span class="neg">ojo: la semana TW no coincide exacto con el app (dif. prom. ' + E.err.toFixed(1) + ' u.)</span>' : ' · coincide con el app'}. App = FCST de Retail Link del ${esc(String(E.app.requested || '').slice(0, 10))}${E.prev ? ' · anterior del ' + esc(String(E.prev.requested || '').slice(0, 10)) : ''}.</p>`;
    const b = (k, t) => `<button type="button" class="btn ${F.tab === k ? '' : 'sec'}" data-cftab="${k}">${t}</button>`;
    const tabs = `<div class="fila" style="gap:6px;flex-wrap:wrap;margin:0 0 12px">${b('resumen', 'Resumen')}${b('graf', 'Gráficas por clave')}${b('dif', 'Diferencias')}${b('alertas', 'Alertas vs venta')}${b('sol', 'Ajuste enviado')}${b('sug', 'FCST sugerido')}
      <span style="flex:1"></span><button type="button" class="btn sec" data-cfa="xlsAnalisis">Análisis a Excel</button></div>`;
    const V = { resumen: vResumen, graf: vGraf, dif: vDif, alertas: vAlertas, sol: vSol, sug: vSug }[F.tab] || vResumen;
    return carga + '<div class="card">' + info + tabs + V(D) + '</div>';
  }
  function vResumen(D) {
    const f = D.filas, v5 = sum(f, (x) => x.v5);
    const r = D.W4.map((w, k) => { const c = sum(f, (x) => x.c[k]), a = sum(f, (x) => x.a[k]), p = sum(f, (x) => x.p[k]); return `<tr><td><b>${w}</b> <span class="sub">${esc(wkTxt(w))}</span></td><td class="r">${n0(c)}</td><td class="r">${n0(a)}</td><td class="r ${Math.abs(c - a) / (a || 1) >= 0.1 ? 'neg' : ''}">${n0(c - a)} (${pc(a ? (c - a) / a : null)})</td><td class="r">${n0(p)}</td><td class="r">${n0(c - p)}</td><td class="r">${n0(v5)}</td><td class="r">${pc(v5 ? c / v5 - 1 : null)}</td></tr>`; }).join('');
    const cl = {}; f.forEach((x) => { const o = cl[x.clave] || (cl[x.clave] = { c: 0, a: 0 }); o.c += sum([0, 1, 2, 3], (k) => x.c[k]); o.a += sum([0, 1, 2, 3], (k) => x.a[k]); });
    const top = Object.entries(cl).sort((a, b) => Math.abs(b[1].c - b[1].a) - Math.abs(a[1].c - a[1].a)).slice(0, 6);
    return `<table class="tb"><thead><tr><th>Semana</th><th class="r">Catálogo WM</th><th class="r">App (último)</th><th class="r">Catálogo − App</th><th class="r">App (anterior)</th><th class="r">Cambio vs anterior</th><th class="r">Venta prom 5 sem</th><th class="r">Catálogo vs venta</th></tr></thead><tbody>${r}</tbody></table>
      <h3 style="margin:16px 0 6px;font-size:15px">Donde más difieren (4 semanas)</h3><table class="tb"><thead><tr><th>Clave</th><th class="r">Catálogo</th><th class="r">App</th><th class="r">Diferencia</th></tr></thead><tbody>${top.map(([k, o]) => `<tr><td><b>${esc(k)}</b></td><td class="r">${n0(o.c)}</td><td class="r">${n0(o.a)}</td><td class="r ${o.c < o.a ? 'neg' : ''}">${n0(o.c - o.a)} (${pc(o.a ? (o.c - o.a) / o.a : null)})</td></tr>`).join('')}</tbody></table>`;
  }
  function porItem(D) {
    const g = new Map(); D.filas.forEach((x) => { const o = g.get(x.i) || g.set(x.i, { i: x.i, clave: x.clave, desc: x.desc, a: [0, 0, 0, 0], c: [0, 0, 0, 0], v5: 0 }).get(x.i); for (let k = 0; k < 4; k++) { o.a[k] += x.a[k] || 0; o.c[k] += x.c[k]; } o.v5 += x.v5; });
    return [...g.values()].sort((a, b) => Math.abs(sum(b.c, (v) => v) - sum(b.a, (v) => v)) - Math.abs(sum(a.c, (v) => v) - sum(a.a, (v) => v)));
  }
  function vGraf(D) {
    const it = porItem(D); F._graf = { it, W4: D.W4 };
    setTimeout(dibujar, 30);
    return `<div class="fila" style="gap:14px;flex-wrap:wrap;font-size:12px;color:var(--tx3);margin:0 0 10px;align-items:center"><span><i style="display:inline-block;width:10px;height:10px;background:#257de0;border-radius:2px"></i> App (último)</span><span><i style="display:inline-block;width:10px;height:10px;background:#f47230;border-radius:2px"></i> Catálogo Walmart</span><span><i style="display:inline-block;width:14px;border-top:2px dashed #888780"></i> Venta prom 5 sem</span>
      <span style="flex:1"></span><button type="button" class="btn sec" data-cfa="pngZip">Descargar gráficas (PNG en ZIP)</button></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:12px">${it.map((o, j) => { const ta = sum(o.a, (v) => v), tc = sum(o.c, (v) => v), p = ta ? (tc - ta) / ta : null;
        return `<div class="card" style="margin:0;padding:12px"><div class="fila" style="justify-content:space-between;align-items:baseline"><b>${esc(o.clave)} - ${o.i}</b><span class="${Math.abs(p || 0) >= 0.1 ? 'neg' : 'sub'}" style="font-size:12px">Catálogo ${pc(p)} vs app <a href="#" data-cfpng="${j}" title="Descargar esta gráfica" aria-label="Descargar ${esc(o.clave)}">⬇</a></span></div><div class="sub" style="font-size:11px">${esc(o.desc)}</div><div style="position:relative;height:170px"><canvas id="cfg${j}" role="img" aria-label="${esc(o.clave)} ${o.i}: app y catálogo por semana"></canvas></div></div>`; }).join('')}</div>`;
  }
  function dibujar() {
    if (!window.Chart || !F._graf) return;
    (F.charts || []).forEach((c) => { try { c.destroy(); } catch (_) {} }); F.charts = [];
    const fondo = { id: 'fondo', beforeDraw: (c) => { const g = c.ctx; g.save(); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.restore(); } };
    F._graf.it.forEach((o, j) => {
      const cv = document.getElementById('cfg' + j); if (!cv) return;
      F.charts.push(new Chart(cv, { data: { labels: F._graf.W4.map((w) => 'S' + String(w).slice(-2)), datasets: [
        { type: 'bar', label: 'App', data: o.a.map(Math.round), backgroundColor: '#257de0', borderRadius: 4, maxBarThickness: 22 },
        { type: 'bar', label: 'Catálogo', data: o.c.map(Math.round), backgroundColor: '#f47230', borderRadius: 4, maxBarThickness: 22 },
        { type: 'line', label: 'Venta prom 5 sem', data: o.c.map(() => Math.round(o.v5)), borderColor: '#888780', borderDash: [5, 4], borderWidth: 2, pointRadius: 0 }] },
        plugins: [fondo], options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => c.dataset.label + ': ' + Number(c.raw).toLocaleString('en-US') } } },
          scales: { x: { grid: { display: false }, ticks: { color: '#666' } }, y: { beginAtZero: true, ticks: { color: '#666', maxTicksLimit: 5 } } } } }));
    });
  }
  const nombrePng = (o) => (o.clave + '_' + o.i).replace(/\s+/g, '_') + '.png';
  async function pngZip() {
    if (!window.JSZip) await new Promise((ok, mal) => { const x = document.createElement('script'); x.src = 'jszip.min.js'; x.onload = ok; x.onerror = mal; document.head.appendChild(x); });
    const z = new JSZip(); F._graf.it.forEach((o, j) => { const cv = document.getElementById('cfg' + j); if (cv) z.file(nombrePng(o), cv.toDataURL('image/png').split(',')[1], { base64: true }); });
    descargar(await z.generateAsync({ type: 'blob' }), 'Graficas FCST catalogo vs app ' + F._graf.W4[0] + '-' + F._graf.W4[3] + '.zip');
  }
  function descargar(blob, nombre) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  function difRows(D) { return D.filas.map((x) => ({ x, d: sum([0, 1, 2, 3], (k) => x.c[k] - (x.a[k] || 0)) })).filter((r) => Math.abs(r.d) >= 5).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)); }
  function vDif(D) {
    const L = difRows(D);
    return `<p class="sub">${n0(L.length)} combinaciones con diferencia total ≥ 5 u. en ${D.W4[0]}–${D.W4[3]}. Negativo = el catálogo trae menos que el app.</p><div class="tbox"><table class="tb"><thead><tr><th>Tienda</th><th>Nombre</th><th>Clave - Item</th><th class="r">Venta 5 sem</th>${D.W4.map((w) => `<th class="r">${w} Cat.</th><th class="r">${w} App</th>`).join('')}<th class="r">Dif.</th></tr></thead><tbody>
      ${L.slice(0, 300).map(({ x, d }) => `<tr><td>${x.s}</td><td>${esc(x.name)}</td><td><b>${esc(x.clave)}</b> ${x.i}</td><td class="r">${n0(x.v5)}</td>${[0, 1, 2, 3].map((k) => `<td class="r">${n0(x.c[k])}</td><td class="r">${n0(x.a[k])}</td>`).join('')}<td class="r ${d < 0 ? 'neg' : ''}"><b>${n0(d)}</b></td></tr>`).join('')}</tbody></table></div>${L.length > 300 ? '<p class="sub">Se ven 300; «Análisis a Excel» trae todas.</p>' : ''}`;
  }
  function alertRows(D) {
    const out = []; D.filas.forEach((x) => { for (let k = 0; k < 4; k++) { const c = x.c[k];
      if (x.v5 >= 3 && c < 0.7 * x.v5) out.push({ x, k, c, t: 'Bajo', txt: 'FCST < 70 % de la venta' });
      else if (c >= 3 && c > 1.8 * Math.max(x.v5, 0.5)) out.push({ x, k, c, t: 'Alto', txt: 'FCST > 180 % de la venta' }); } });
    return out.sort((a, b) => a.t.localeCompare(b.t) || Math.abs(b.x.v5 - b.c) - Math.abs(a.x.v5 - a.c));
  }
  function vAlertas(D) {
    const L = alertRows(D), cnt = {}; L.forEach((a) => { const k = a.t + '|' + D.W4[a.k]; cnt[k] = (cnt[k] || 0) + 1; });
    return `<p class="sub">Bajo: FCST del catálogo &lt; 70 % de la venta promedio de 5 semanas (venta ≥ 3). Alto: &gt; 180 %. En semanas de temporada el alto puede ser normal.</p>
      <table class="tb" style="max-width:520px"><thead><tr><th>Semana</th><th class="r">Bajo</th><th class="r">Alto</th></tr></thead><tbody>${D.W4.map((w) => `<tr><td>${w}</td><td class="r">${cnt['Bajo|' + w] || 0}</td><td class="r">${cnt['Alto|' + w] || 0}</td></tr>`).join('')}</tbody></table>
      <div class="tbox" style="margin-top:10px"><table class="tb"><thead><tr><th>Tienda</th><th>Nombre</th><th>Clave - Item</th><th>Semana</th><th class="r">Venta 5 sem</th><th class="r">FCST</th><th>Alerta</th></tr></thead><tbody>${L.slice(0, 300).map((a) => `<tr><td>${a.x.s}</td><td>${esc(a.x.name)}</td><td><b>${esc(a.x.clave)}</b> ${a.x.i}</td><td>${D.W4[a.k]}</td><td class="r">${n0(a.x.v5)}</td><td class="r">${n0(a.c)}</td><td class="${a.t === 'Bajo' ? 'neg' : ''}">${a.t}: ${a.txt}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function solRows(D) {
    if (!F.sol) return null;
    const out = []; D.filas.forEach((x) => { const o = F.sol.lin[x.s + '|' + x.i]; if (!o) return;
      const ped = [0, 1, 2, 3].map((k) => o[+String(D.W4[k]).slice(-2)] || 0); const tot = sum(ped, (v) => v); if (!tot) return;
      const cam = sum([0, 1, 2, 3], (k) => (ped[k] ? x.c[k] - (x.p[k] || 0) : 0));
      out.push({ x, ped, tot, cam, est: cam >= 0.8 * tot ? 'Aplicado' : cam >= 0.3 * tot ? 'Parcial' : 'No aplicado' }); });
    return out.sort((a, b) => b.tot - a.tot);
  }
  function vSol(D) {
    const L = solRows(D);
    const cab = `<div class="fila" style="gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><button type="button" class="btn sec" data-cfa="leerSol">${F.sol ? 'Volver a leer' : 'Leer el último Sugerido de ajuste enviado'}</button>${F.sol ? `<span class="sub">${esc(F.sol.nombre)} · ${esc(F.sol.fecha.slice(0, 10))}</span>` : '<span class="sub">Lee el más reciente de Ajuste FCST\\Solicitudes.</span>'}</div>`;
    if (!L) return cab;
    const c = { Aplicado: 0, Parcial: 0, 'No aplicado': 0 }; L.forEach((r) => c[r.est]++);
    return cab + `<p class="sub">Compara cuánto subió el FCST (catálogo de hoy − FCST anterior del app) contra el lift que pediste. Aplicado: subió al menos 80 %. <b>${c.Aplicado}</b> aplicados · <b>${c.Parcial}</b> parciales · <b>${c['No aplicado']}</b> sin aplicar.</p>
      <div class="tbox"><table class="tb"><thead><tr><th>Tienda</th><th>Nombre</th><th>Clave - Item</th>${D.W4.map((w) => `<th class="r">${w} pedido</th>`).join('')}<th class="r">Lift pedido</th><th class="r">Cambio FCST</th><th>¿Se aplicó?</th></tr></thead><tbody>
      ${L.slice(0, 300).map((r) => `<tr><td>${r.x.s}</td><td>${esc(r.x.name)}</td><td><b>${esc(r.x.clave)}</b> ${r.x.i}</td>${r.ped.map((v) => `<td class="r">${v ? n0(v) : ''}</td>`).join('')}<td class="r"><b>${n0(r.tot)}</b></td><td class="r">${n0(r.cam)}</td><td class="${r.est === 'No aplicado' ? 'neg' : ''}">${r.est}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function vSug(D) {
    const P = F.par, R = sugerido(D), E = D.E;
    const inp = (k, l, st) => `<label class="sub">${l} <input type="number" step="${st || 0.01}" data-cfp="${k}" value="${P[k]}" style="width:72px"></label>`;
    const par = `<div class="fila" style="gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
      <b>${E.W[1]}</b>${inp('f1', '× venta')}${inp('pre', '+ % del alza de la sem. siguiente', 1)}<label class="sub"><input type="checkbox" data-cfp="piso1" ${P.piso1 ? 'checked' : ''}> no bajar del catálogo</label>
      <b style="margin-left:8px">${E.W[2]}</b>${inp('f2', '× venta')}<b style="margin-left:8px">${E.W[3]}</b>${inp('f3', '× venta')}
      ${inp('mezcla', '% índice de la tienda', 1)}${inp('base', 'semanas base', 1)}</div>`;
    if (R.falta) return par + `<p class="neg">Para la temporada del año pasado faltan las semanas ${R.falta.join(', ')} en la historia. Ve a «Carga de datos» › <b>Importar historia (DB)</b> y elige DB ${String(R.falta[0]).slice(0, 4)}.xlsx (pestaña VT SEMANAL).</p>`;
    F._sug = R;
    const t = (j, f) => sum(R.out, (r) => f(r, j));
    const g = {}; R.out.forEach((r) => { const o = g[r.x.clave] || (g[r.x.clave] = { c: [0, 0, 0], s: [0, 0, 0], ly: [0, 0, 0] }); for (let j = 0; j < 3; j++) { o.c[j] += r.x.c[j]; o.s[j] += r.sug[j]; o.ly[j] += r.ly[j]; } });
    const cl = Object.entries(g).sort((a, b) => Math.abs(sum(b[1].s, (v) => v) - sum(b[1].c, (v) => v)) - Math.abs(sum(a[1].s, (v) => v) - sum(a[1].c, (v) => v)));
    return par + `<p class="sub">Venta esperada = venta promedio de 5 semanas × índice de temporada del año pasado (semana ${R.sem.map((w) => w - 100).join(', ')} contra el promedio de ${R.baseW[0]}–${R.baseW[R.baseW.length - 1]}). ${E.W[1]}: × ${P.f1} + ${P.pre} % del alza que viene${P.piso1 ? ', nunca menos que el catálogo' : ''}; ${E.W[2]}: × ${P.f2}; ${E.W[3]}: × ${P.f3}. TW, ${E.W[4]} y ${E.W[5]} quedan como el catálogo.</p>
      <table class="tb" style="max-width:760px"><thead><tr><th>Semana</th><th class="r">Venta año pasado</th><th class="r">Catálogo</th><th class="r">Sugerido</th><th class="r">Ajuste</th></tr></thead><tbody>${[0, 1, 2].map((j) => { const c = t(j, (r) => r.x.c[j]), s = t(j, (r) => r.sug[j]); return `<tr><td><b>${R.sem[j]}</b></td><td class="r">${n0(t(j, (r) => r.ly[j]))}</td><td class="r">${n0(c)}</td><td class="r"><b>${n0(s)}</b></td><td class="r ${s < c ? 'neg' : ''}">${n0(s - c)}</td></tr>`; }).join('')}</tbody></table>
      <div class="fila" style="gap:8px;margin:12px 0"><button type="button" class="btn" data-cfa="xlsSug">Descargar sugerido en formato del catálogo</button></div>
      <div class="tbox"><table class="tb"><thead><tr><th>Clave</th>${R.sem.map((w) => `<th class="r">${w} Cat.</th><th class="r">${w} Sug.</th>`).join('')}<th class="r">Ajuste total</th></tr></thead><tbody>${cl.map(([k, o]) => { const a = sum(o.s, (v) => v) - sum(o.c, (v) => v); return `<tr><td><b>${esc(k)}</b></td>${[0, 1, 2].map((j) => `<td class="r">${n0(o.c[j])}</td><td class="r"><b>${n0(o.s[j])}</b></td>`).join('')}<td class="r ${a < 0 ? 'neg' : ''}"><b>${n0(a)}</b></td></tr>`; }).join('')}</tbody></table></div>`;
  }

  /* ---------- Excel ---------- */
  const HF = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
  function hoja(wb, nombre, titulo, nota, head, rows, fmtCol) {
    const ws = wb.addWorksheet(nombre);
    ws.addRow([titulo]).font = { bold: true, size: 14 }; ws.addRow([nota]).font = { italic: true, color: { argb: 'FF667085' } }; ws.addRow([]);
    const h = ws.addRow(head); h.height = 32; h.eachCell((c) => { c.fill = HF; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.alignment = { wrapText: true, horizontal: 'center', vertical: 'middle' }; });
    rows.forEach((r) => { const x = ws.addRow(r); x.eachCell((c, j) => { if (typeof c.value === 'number') c.numFmt = (fmtCol && fmtCol(head[j - 1])) || '#,##0'; if (/^Ajuste/.test(head[j - 1]) && typeof c.value === 'number' && c.value) c.font = { bold: true, color: { argb: c.value < 0 ? 'FFB42318' : 'FF067647' } }; }); });
    head.forEach((t, j) => { ws.getColumn(j + 1).width = Math.max(10, Math.min(38, String(t).length + 3)); });
    ws.views = [{ state: 'frozen', ySplit: 4 }]; ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: head.length } };
    return ws;
  }
  async function bajarLibro(wb, nombre) { descargar(new Blob([await wb.xlsx.writeBuffer()]), nombre); }
  async function xlsAnalisis() {
    const D = datos(), W = D.W4, wb = new ExcelJS.Workbook();
    hoja(wb, 'Resumen', 'FCST catálogo Walmart vs app · ' + W[0] + '–' + W[3], 'Catálogo: ' + F.cat.nombre + '. App: FCST de Retail Link del ' + String(D.E.app.requested).slice(0, 10) + '.', ['Semana', 'Catálogo', 'App', 'Catálogo − App', 'App anterior', 'Cambio vs anterior', 'Venta prom 5 sem'],
      W.map((w, k) => [w, sum(D.filas, (x) => x.c[k]), sum(D.filas, (x) => x.a[k]), sum(D.filas, (x) => x.c[k] - (x.a[k] || 0)), sum(D.filas, (x) => x.p[k]), sum(D.filas, (x) => x.c[k] - (x.p[k] || 0)), sum(D.filas, (x) => x.v5)]));
    hoja(wb, 'Por clave', 'Por clave - Item NBR', 'Ordenado por la diferencia total.', ['Clave', 'Item', 'Descripción', 'Venta prom 5 sem', ...W.flatMap((w) => [w + ' Catálogo', w + ' App', w + ' Dif.'])],
      porItem(D).map((o) => [o.clave, o.i, o.desc, o.v5, ...[0, 1, 2, 3].flatMap((k) => [o.c[k], o.a[k], o.c[k] - o.a[k]])]));
    hoja(wb, 'Diferencias', 'Combinaciones donde catálogo y app no coinciden', 'Diferencia total ≥ 5 u.', ['Tienda', 'Nombre', 'Clave', 'Item', 'Venta prom 5 sem', ...W.flatMap((w) => [w + ' Cat.', w + ' App']), 'Dif. total'],
      difRows(D).map(({ x, d }) => [x.s, x.name, x.clave, x.i, x.v5, ...[0, 1, 2, 3].flatMap((k) => [x.c[k], x.a[k]]), d]), () => '#,##0.0');
    hoja(wb, 'Alertas vs venta', 'FCST del catálogo muy abajo o muy arriba de la venta', 'Bajo < 70 % · Alto > 180 % de la venta promedio de 5 semanas.', ['Tienda', 'Nombre', 'Clave', 'Item', 'Semana', 'Venta prom 5 sem', 'FCST catálogo', 'Alerta'],
      alertRows(D).map((a) => [a.x.s, a.x.name, a.x.clave, a.x.i, W[a.k], a.x.v5, a.c, a.t + ': ' + a.txt]), () => '#,##0.0');
    const S_ = solRows(D); if (S_) hoja(wb, 'Ajuste enviado', '¿Walmart aplicó ' + F.sol.nombre + '?', 'Aplicado: el FCST subió al menos 80 % de lo pedido.', ['Tienda', 'Nombre', 'Clave', 'Item', ...W.map((w) => w + ' pedido'), 'Lift pedido', 'Cambio FCST', '¿Se aplicó?'],
      S_.map((r) => [r.x.s, r.x.name, r.x.clave, r.x.i, ...r.ped, r.tot, r.cam, r.est]));
    await bajarLibro(wb, 'Analisis FCST catalogo vs app ' + W[0] + '-' + W[3] + '.xlsx');
  }
  async function xlsSug() {
    const D = datos(), R = F._sug || sugerido(D); if (!R || R.falta) return toast('Falta la historia del año pasado.');
    const wb = new ExcelJS.Workbook(), head = F.cat.head;
    const ws = wb.addWorksheet((F.cat.nombre.replace(/\.xlsx?$/i, '').replace(/^Sugerido_/i, '') || 'Catalogo').slice(0, 31));
    ws.addRow(head).font = { bold: true };
    const jw = ['_FCST_1W', '_FCST_2W', '_FCST_3W'].map((n) => head.findIndex((h) => h.toUpperCase() === n));
    R.out.forEach((r) => { const v = r.x.raw.slice(); jw.forEach((j, k) => { if (j >= 0) v[j] = r.sug[k]; }); ws.addRow(v); });
    jw.forEach((j) => { if (j < 0) return; ws.getColumn(j + 1).eachCell((c, n) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: n === 1 ? 'FFF9C98C' : 'FFFFF4E5' } }; if (n > 1) c.numFmt = '0.00'; }); });
    ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: head.length } };
    const W = R.sem, fx = (h) => (/Sugerido|Ajuste|Venta prom/.test(h) ? '#,##0.00' : '#,##0');
    hoja(wb, 'Ajuste FCST', 'Ajuste al FCST de Walmart · ' + W.join(', '), 'Ajuste = Sugerido − FCST del catálogo. Verde = subir; rojo = bajar.',
      ['Tienda', 'Nombre', 'Item', 'Clave', 'Descripción', 'VNPK', 'Venta prom 5 sem', ...W.map((w) => 'Venta ' + (w - 100) + ' (año pasado)'), ...W.map((w) => 'FCST app ' + w), ...W.map((w) => 'FCST catálogo ' + w), ...W.map((w) => 'Sugerido ' + w), ...W.map((w) => 'Ajuste ' + w), 'Ajuste total', 'Ajuste cajas', 'Criterio'],
      R.out.slice().sort((a, b) => String(a.x.clave).localeCompare(String(b.x.clave)) || a.x.s - b.x.s).map((r) => { const at = sum(r.aj, (v) => v); return [r.x.s, r.x.name, r.x.i, r.x.clave, r.x.desc, r.x.vnpk, r.x.v5, ...r.ly, ...[0, 1, 2].map((k) => r.x.a[k]), ...[0, 1, 2].map((k) => r.x.c[k]), ...r.sug, ...r.aj, at, Math.round(at / (r.x.vnpk || 1) * 10) / 10, r.crit]; }), fx);
    const g = {}; R.out.forEach((r) => { const o = g[r.x.clave] || (g[r.x.clave] = { d: r.x.desc, n: 0, v5: 0, ly: [0, 0, 0], c: [0, 0, 0], s: [0, 0, 0] }); o.n++; o.v5 += r.x.v5; for (let j = 0; j < 3; j++) { o.ly[j] += r.ly[j]; o.c[j] += r.x.c[j]; o.s[j] += r.sug[j]; } });
    const rows = Object.entries(g).map(([k, o]) => [k, o.d, o.n, o.v5, ...o.ly, ...o.c, ...o.s, ...[0, 1, 2].map((j) => o.s[j] - o.c[j]), sum(o.s, (v) => v) - sum(o.c, (v) => v)]).sort((a, b) => Math.abs(b[b.length - 1]) - Math.abs(a[a.length - 1]));
    rows.push(['TOTAL', '', R.out.length, ...Array.from({ length: rows[0].length - 3 }, (_, j) => sum(rows, (r) => r[j + 3]))]);
    const rs = hoja(wb, 'Resumen por clave', 'Resumen del ajuste por clave', 'La última fila es el total.', ['Clave', 'Descripción', 'Tiendas', 'Venta prom 5 sem', ...W.map((w) => 'Venta ' + (w - 100)), ...W.map((w) => 'Catálogo ' + w), ...W.map((w) => 'Sugerido ' + w), ...W.map((w) => 'Ajuste ' + w), 'Ajuste total'], rows);
    rs.lastRow.font = { bold: true };
    const P = F.par, cr = wb.addWorksheet('Criterio');
    cr.addRow(['Cómo se calculó el sugerido']).font = { bold: true, size: 14 }; cr.addRow([]);
    [['Venta esperada', 'Venta promedio de 5 semanas × índice de temporada del año pasado: venta de la semana ' + W.map((w) => w - 100).join(', ') + ' ÷ promedio de ' + R.baseW[0] + '–' + R.baseW[R.baseW.length - 1] + '.'],
      ['Índice', P.mezcla + ' % el de la propia tienda×item (si vendió ≥ 3 u. por semana) y el resto el del item en todas las tiendas.'],
      [String(W[0]), '× ' + P.f1 + ' + ' + P.pre + ' % del alza de la semana siguiente' + (P.piso1 ? '; nunca menos que el catálogo.' : '.')],
      [String(W[1]), '× ' + P.f2 + '.'], [String(W[2]), '× ' + P.f3 + '.'],
      ['Sin historia', 'Sin venta este año ni el pasado: se deja el catálogo.'], ['Sin cambio', 'TW y las semanas 4W y 5W quedan como el catálogo.']]
      .forEach(([a, b]) => { const r = cr.addRow([a, b]); r.getCell(1).font = { bold: true }; r.getCell(2).alignment = { wrapText: true }; });
    cr.getColumn(1).width = 18; cr.getColumn(2).width = 100;
    await bajarLibro(wb, 'Sugerido_' + F.cat.nombre.replace(/^Sugerido_/i, '').replace(/\.xls$/i, '.xlsx'));
  }

  /* ---------- eventos (los llama desv.js) ---------- */
  async function clic(el, e) {
    if (el.dataset.cftab) { F.tab = el.dataset.cftab; render(); return true; }
    if (el.dataset.cfpng != null) { e.preventDefault(); const o = F._graf.it[+el.dataset.cfpng], cv = document.getElementById('cfg' + el.dataset.cfpng); if (cv) cv.toBlob((b) => descargar(b, nombrePng(o))); return true; }
    const a = el.dataset.cfa; if (!a) return false;
    try {
      if (a === 'leerSol') await leerSolicitud();
      else if (a === 'pngZip') await pngZip();
      else { await ctx.cargarJS('exceljs.min.js', 'ExcelJS'); if (a === 'xlsAnalisis') await xlsAnalisis(); else if (a === 'xlsSug') await xlsSug(); }
    } catch (err) { busy(false); toast('No se pudo: ' + (err.message || err)); }
    return true;
  }
  function cambio(t) {
    if (t.matches('[data-cfcat]')) { const f = t.files && t.files[0]; if (f) leerCatalogo(f).catch((err) => { busy(false); toast('No se pudo leer: ' + err.message); }); return true; }
    if (t.dataset.cfp) { const k = t.dataset.cfp; F.par[k] = t.type === 'checkbox' ? t.checked : +t.value; guardaPar(); render(); return true; }
    return false;
  }
  return { vista, clic, cambio };
};
