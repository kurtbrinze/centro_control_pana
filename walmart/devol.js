/* Walmart Análisis · Devoluciones contra venta (traído de Desviaciones).
   Devolución = (VC + devolución de cliente) ÷ venta POS, por tienda y clave, en las 4 semanas que
   terminan en la semana elegida contra las 4 anteriores. Datos de la base de Walmart Análisis:
   venta semanal (suma de la venta diaria; el reporte de la semana anterior la cierra), devoluciones
   semanales (Crudos/Devoluciones Walmart y la historia de las DB) y el OH del último día de la semana.
   El ítem se junta en su clave y su canal (Directo 37 / CEDI 33) con la tabla Item NBR. Quetzales al
   precio de venta a Walmart que Documentos saca del crudo semanal de bodega (rz.preciosWM).
   Tres niveles: panorama → lista / ficha de tienda / ficha de clave. Las acciones por tienda + clave
   (bajar envío en Entregas a CEDI, ajuste de FCST en Desviaciones) se guardan en rz.devAcciones,
   la misma llave que usan esas apps. La meta y los días objetivo vienen de Parámetros de Desviaciones
   (ad_paramsDev) mientras siga existiendo; si no, 3.5% y 7 días. */
window.DevolWM = function (api) {
  'use strict';
  const { esc } = api;
  const fmt = (n, d = 0) => (n == null || isNaN(n) ? '—' : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const pct = (n, d = 0) => (n == null || isNaN(n) ? '—' : fmt(n * 100, d) + '%');
  const lsJ = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const DV = { sem: null, formato: '', canal: '', clave: '', tiendaQ: '', modo: 'q', tienda: null, lista: null, fclave: null };
  let charts = [];
  const el = () => document.getElementById('v-devol');
  const msg = (t) => { const m = document.getElementById('dvMsg'); if (m) { m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => { m.textContent = ''; }, 5000); } };

  const params = () => lsJ('ad_paramsDev', {}) || {};
  /* Meta: la que se pone en esta pantalla (rz.wm.devMeta); si no, la de Parámetros de Desviaciones; 3.5 % por defecto. */
  const dvMeta = () => { const o = lsJ('rz.wm.devMeta', null); const v = o != null ? +o : (params().devMeta != null ? +params().devMeta : 3.5); return (v > 0 ? v : 3.5) / 100; };
  const diasObj = () => +params().devDiasObj || 7;
  const wkTxt = (L) => { const r = api.rangoWM(String(L)); const d = api.deIso(r.desde); return 'S' + String(L % 100).padStart(2, '0') + ' (' + d.getDate() + '/' + ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'][d.getMonth()] + ')'; };
  /* Para el nombre del archivo: el de siempre, con números. */
  const wkNum = (L) => { const r = api.rangoWM(String(L)); const d = api.deIso(r.desde); return 'S' + String(L % 100).padStart(2, '0') + ' (' + d.getDate() + '/' + (d.getMonth() + 1) + ')'; };
  const canalTienda = (s) => api.tienda(s).canal || '';
  const descClave = (c) => { const x = [...api.IT().values()].find((i) => i.clave === c && i.desc); return x ? x.desc : ''; };
  const itemDe = (c, canal) => api.CONTRA().get(c + '|' + (canal === 'CEDI' ? '33' : '37')) || '';
  const preciosWM = () => lsJ('rz.preciosWM', null);
  const dvAcc = () => lsJ('rz.devAcciones', {}) || {};
  const dvAccGuardar = (a) => { try { localStorage.setItem('rz.devAcciones', JSON.stringify(a)); } catch (_) {} };

  /* ---------- datos ---------- */
  function devolDatos() { return api.memo('devolR', construir); }
  function construir() {
    const IT = api.IT();
    const conDev = [...api.SEM.values()].filter((w) => w.dev && Object.keys(w.dev).length).map((w) => +w.wm);
    const weeks = conDev.filter((L) => api.datosSemana(String(L)).vt > 0).sort((a, b) => a - b);
    if (!weeks.length) return null;
    const recs = {}, tiendas = {}, sinClave = new Set();
    for (const L of weeks) {
      const D = api.datosSemana(String(L)), r = api.rangoWM(String(L));
      /* OH: el del último día de la semana que hay en la base. */
      let ohDia = null; for (let j = 6; j >= 0 && !ohDia; j--) { const d = api.DIAS.get(api.sumarIso(r.desde, j)); if (d) ohDia = d; }
      for (const f of D.filas) {
        if (!f.vt && !f.dev) continue;
        const x = IT.get(String(f.it)); if (!x || !x.clave) { sinClave.add(f.it); continue; }
        const canal = x.tipo === '33' ? 'CEDI' : 'Directo', s = f.s;
        if (!tiendas[s]) { const t = api.tienda(s); tiendas[s] = { s, name: t.nombre || '', formato: t.formato || 'Otro', canal: t.canal || (canal === 'CEDI' ? 'CrossDock' : 'Directo') }; }
        const k = s + '|' + x.clave + '|' + canal;
        const rec = recs[k] || (recs[k] = { s, clave: x.clave, canal, w: {} });
        const y = rec.w[L] || (rec.w[L] = { pos: 0, dev: 0, oh: 0 });
        y.pos += f.vt || 0; y.dev += f.dev || 0;
        const v = ohDia && ohDia.c[f.k]; if (v && v[0] != null) y.oh += Math.max(0, v[0]);
      }
    }
    const pr = preciosWM();
    return { weeks, recs: Object.values(recs), tiendas, sinClave: [...sinClave], P: (pr && pr.precios) || {}, preciosDe: pr, claves: [...new Set(Object.values(recs).map((r) => r.clave))].sort() };
  }
  function dvSum(R, list, Ls) {
    const o = { pos: 0, dev: 0, q: 0, oh: 0, posQ: 0 };
    const last = Ls[Ls.length - 1];
    for (const r of list) {
      const p = R.P[r.clave];
      for (const L of Ls) { const x = r.w[L]; if (!x) continue; o.pos += x.pos; o.dev += x.dev; if (p != null) { o.q += x.dev * p; o.posQ += x.pos * p; } }
      const y = r.w[last]; if (y) o.oh += y.oh;
    }
    o.pct = o.pos > 0 ? o.dev / o.pos : (o.dev > 0 ? null : 0);
    return o;
  }
  const dvPctTxt = (v) => (v == null ? 'sin venta' : pct(v, 1));
  function dvTag(v) { const m = dvMeta(); if (v == null) return '<span class="tag rojo">sin venta</span>'; return `<span class="tag ${v >= 2 * m ? 'rojo' : v >= m ? 'amarillo' : 'verde'}">${pct(v, 1)}</span>`; }
  const dvCol = (v) => { const m = dvMeta(); return v == null ? '#E24B4A' : v >= 4 * m ? '#E24B4A' : v >= 2 * m ? '#F09595' : v >= m ? '#FAC775' : v > 0 ? '#C0DD97' : 'transparent'; };
  const dvTx = (v) => { const m = dvMeta(); return v == null || v >= 4 * m ? '#501313' : v >= 2 * m ? '#791F1F' : v >= m ? '#633806' : '#27500A'; };
  const dvQ = (v) => (v == null ? '—' : 'Q' + fmt(v));
  function dvCtx(R) {
    const f = DV, W = R.weeks;
    const L = W.includes(f.sem) ? f.sem : W[W.length - 1], i = W.indexOf(L);
    const u4 = W.slice(Math.max(0, i - 3), i + 1), p4 = W.slice(Math.max(0, i - 7), Math.max(0, i - 3));
    const q = (f.tiendaQ || '').trim().toLowerCase();
    const list = R.recs.filter((r) => {
      const t = R.tiendas[r.s];
      if (f.formato && t.formato !== f.formato) return false;
      if (f.canal && r.canal !== f.canal) return false;
      if (f.clave && r.clave !== f.clave) return false;
      if (q && !(String(r.s) + ' ' + (t.name || '')).toLowerCase().includes(q)) return false;
      return true;
    });
    return { L, i, u4, p4, list, hayQ: Object.keys(R.P).length > 0 };
  }
  const dvVal = (o, enQ) => (enQ ? o.q : o.dev);
  function dvPorTienda(R, list, Ls) { const g = {}; list.forEach((r) => (g[r.s] || (g[r.s] = [])).push(r)); return Object.entries(g).map(([s, l]) => ({ s: +s, t: R.tiendas[s], l, o: dvSum(R, l, Ls) })); }
  function dvPorClave(R, list, Ls) { const g = {}; list.forEach((r) => (g[r.clave] || (g[r.clave] = [])).push(r)); return Object.entries(g).map(([c, l]) => ({ c, l, o: dvSum(R, l, Ls) })); }

  /* ---------- lo que hay que ver ---------- */
  let DVL = {}, DVN = 0;
  function dvInsights(R, C) {
    DVL = {};
    const out = [], m = dvMeta();
    const cur = dvSum(R, C.list, C.u4), ant = C.p4.length ? dvSum(R, C.list, C.p4) : null;
    if (cur.pct != null) out.push({ t: `La devolución de las últimas ${C.u4.length} semanas es <b>${pct(cur.pct, 1)}</b> de lo vendido${ant && ant.pct != null ? ` (antes ${pct(ant.pct, 1)})` : ''}, ${cur.pct > m ? '<b>sobre</b>' : 'bajo'} la meta de ${pct(m, 1)}${C.hayQ ? ` · ${dvQ(cur.q)}` : ''}.`, k: cur.pct > m ? 'mal' : 'bien' });
    const cl = dvPorClave(R, C.list, C.u4).map((x) => ({ ...x, a: C.p4.length ? dvSum(R, x.l, C.p4) : null }));
    const sube = cl.filter((x) => x.a && x.a.pct != null && x.o.pct != null && x.o.pct > m && x.o.pct >= x.a.pct * 1.25 && x.o.dev >= 20).sort((a, b) => (b.o.pct - b.a.pct) - (a.o.pct - a.a.pct))[0];
    const lista = (titulo, xs, clave) => { const id = 'l' + (++DVN); DVL[id] = { titulo, ids: xs.map((x) => x.s), clave: clave || null }; return id; };
    const nombres = (xs, n) => xs.slice(0, n).map((x) => `<a data-dvtienda="${x.s}">${esc(x.t.name || x.s)}</a>`).join(', ');
    const mas = (xs, n, id) => (xs.length > n ? ` y <a data-dvlista="${id}">${xs.length - n} más</a>` : '');
    if (sube) {
      const tsC = dvPorTienda(R, sube.l, C.u4).filter((x) => x.o.dev > 0).sort((a, b) => b.o.dev - a.o.dev); const top3 = tsC.slice(0, 3).reduce((a, x) => a + x.o.dev, 0);
      const id = lista(`Tiendas que devuelven ${sube.c}`, tsC, sube.c);
      out.push({ t: `<a data-dvclave="${esc(sube.c)}">${esc(sube.c)}</a> subió de ${pct(sube.a.pct, 1)} a <b>${pct(sube.o.pct, 1)}</b>; ${Math.round((top3 / (sube.o.dev || 1)) * 100)}% viene de 3 tiendas (${nombres(tsC, 3)}) · <a data-dvlista="${id}">ver las ${tsC.length} tiendas que la devuelven</a>.`, k: 'mal' });
    }
    const ts = dvPorTienda(R, C.list, C.u4);
    const sobre = ts.filter((x) => x.o.dev > x.o.pos).sort((a, b) => b.o.dev - a.o.dev);
    if (sobre.length) { const id = lista('Tiendas que devuelven más de lo que venden', sobre); out.push({ t: `<a data-dvlista="${id}"><b>${sobre.length}</b> tienda(s)</a> devuelven más de lo que venden: ${nombres(sobre, 6)}${mas(sobre, 6, id)}.`, k: 'mal' }); }
    const conQ = ts.filter((x) => dvVal(x.o, C.hayQ) > 0).sort((a, b) => dvVal(b.o, C.hayQ) - dvVal(a.o, C.hayQ));
    const tot = conQ.reduce((a, x) => a + dvVal(x.o, C.hayQ), 0); let acc = 0, n80 = 0; for (const x of conQ) { acc += dvVal(x.o, C.hayQ); n80++; if (acc >= tot * 0.8) break; }
    if (conQ.length) { const id80 = lista(`Tiendas que explican el 80% ${C.hayQ ? 'del costo' : 'de lo devuelto'}`, conQ.slice(0, n80)), idT = lista('Tiendas con devolución', conQ); out.push({ t: `<a data-dvlista="${id80}"><b>${n80}</b> tiendas</a> de <a data-dvlista="${idT}">${conQ.length} con devolución</a> explican el 80% ${C.hayQ ? 'del costo' : 'de lo devuelto'}.`, k: 'info' }); }
    const fmtos = {}; ts.forEach((x) => { const f = fmtos[x.t.formato] || (fmtos[x.t.formato] = { pos: 0, dev: 0 }); f.pos += x.o.pos; f.dev += x.o.dev; });
    const peor = Object.entries(fmtos).filter(([, v]) => v.pos > 0).sort((a, b) => b[1].dev / b[1].pos - a[1].dev / a[1].pos)[0];
    if (peor && Object.keys(fmtos).length > 1) { const xs = ts.filter((x) => x.t.formato === peor[0] && x.o.dev > 0).sort((a, b) => dvVal(b.o, C.hayQ) - dvVal(a.o, C.hayQ)); const id = lista(`Tiendas ${peor[0]} con devolución`, xs); out.push({ t: `El formato con más devolución es <b>${esc(peor[0])}</b>: ${pct(peor[1].dev / peor[1].pos, 1)} · <a data-dvlista="${id}">ver sus ${xs.length} tiendas con devolución</a>.`, k: 'info' }); }
    const cronicas = ts.filter((x) => { const ws = C.u4.map((L) => dvSum(R, x.l, [L])); return ws.length >= 3 && ws.every((o) => o.pct == null || o.pct >= 2 * m); }).sort((a, b) => dvVal(b.o, C.hayQ) - dvVal(a.o, C.hayQ));
    if (cronicas.length) { const id = lista(`Tiendas con ${C.u4.length} semanas seguidas sobre el doble de la meta`, cronicas); out.push({ t: `<a data-dvlista="${id}"><b>${cronicas.length}</b> tienda(s)</a> llevan ${C.u4.length} semanas seguidas sobre el doble de la meta: ${nombres(cronicas, 6)}${mas(cronicas, 6, id)}.`, k: 'mal' }); }
    return out;
  }

  /* ---------- piezas de pantalla ---------- */
  function dvFiltros(R) {
    const f = DV, fm = [...new Set(Object.values(R.tiendas).map((t) => t.formato))].sort();
    const sel = (k, opts, todos) => `<select data-dv="${k}" aria-label="${k}"><option value="">${todos}</option>${opts.map((o) => `<option value="${esc(o[0])}" ${String(f[k]) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
    const L = R.weeks.includes(f.sem) ? f.sem : R.weeks[R.weeks.length - 1];
    return `<div class="filters">
     <select data-dv="sem" aria-label="Semana">${R.weeks.slice().reverse().map((w) => `<option value="${w}" ${w === L ? 'selected' : ''}>${wkTxt(w)}</option>`).join('')}</select>
     ${sel('formato', fm.map((x) => [x, x]), 'Todos los formatos')}
     ${sel('canal', [['Directo', 'Directo (37)'], ['CEDI', 'CEDI (33)']], 'Directo y CEDI')}
     ${sel('clave', R.claves.map((c) => [c, c]), 'Todas las claves')}
     <input type="search" data-dv="tiendaQ" placeholder="Buscar tienda…" value="${esc(f.tiendaQ || '')}" style="min-width:170px" aria-label="Buscar tienda">
     <div class="seg" role="group" aria-label="Unidades o quetzales"><button data-act="dvModo" data-v="q" class="${f.modo !== 'u' ? 'on' : ''}">Q</button><button data-act="dvModo" data-v="u" class="${f.modo === 'u' ? 'on' : ''}">Unidades</button></div>
     ${f.formato || f.canal || f.clave || f.tiendaQ ? '<button class="btn sec" data-act="dvLimpiar">Quitar filtros</button>' : ''}
    </div>`;
  }
  function dvKpis(R, C, list, titulo, esTienda) {
    const cur = dvSum(R, list, C.u4), ant = C.p4.length ? dvSum(R, list, C.p4) : null, sem = dvSum(R, list, [C.L]);
    const m = dvMeta(), enQ = DV.modo !== 'u' && C.hayQ;
    const fl = (a, b) => (a == null || b == null || !b ? '' : `<span class="${a > b ? 'neg' : 'pos'}">${a > b ? '▲' : '▼'} ${fmt(Math.abs(a / b - 1) * 100)}%</span> vs 4 sem antes`);
    const ts = dvPorTienda(R, list, C.u4), sobre = ts.filter((x) => x.o.pct == null || x.o.pct >= m).length;
    return `<div class="kpis">
     <div class="kpi"><small>Devuelto ${C.u4.length} sem${titulo ? ' · ' + esc(titulo) : ''}</small><b>${enQ ? dvQ(cur.q) : fmt(cur.dev) + ' u'}</b><span>${enQ ? fmt(cur.dev) + ' u · ' : (C.hayQ ? dvQ(cur.q) + ' · ' : '')}${fl(dvVal(cur, enQ), ant && dvVal(ant, enQ))}</span></div>
     <div class="kpi"><small>% de lo vendido</small><b class="${cur.pct == null || cur.pct >= m ? 'neg' : 'pos'}">${dvPctTxt(cur.pct)}</b><span>meta &lt; ${pct(m, 1)}${ant && ant.pct != null ? ' · antes ' + pct(ant.pct, 1) : ''}</span></div>
     <div class="kpi"><small>${wkTxt(C.L)}</small><b>${dvPctTxt(sem.pct)}</b><span>${fmt(sem.dev)} u devueltas de ${fmt(sem.pos)} vendidas${C.hayQ ? ' · ' + dvQ(sem.q) : ''}</span></div>
     ${esTienda ? (() => { const vd = sem.pos / 7; return `<div class="kpi"><small>Días de inventario</small><b>${vd > 0 ? fmt(sem.oh / vd, 1) : '—'}</b><span>${fmt(sem.oh)} u en tienda ÷ venta diaria de ${wkTxt(C.L)}</span></div>`; })() : `<div class="kpi"><small>Tiendas sobre la meta</small><b>${sobre}</b><span>de ${ts.length} con venta o devolución</span></div>`}
    </div>`;
  }
  function dvAccBtns(s, clave) {
    const a = dvAcc()[s + '|' + clave] || {};
    return `<span class="chips" style="gap:4px;flex-wrap:nowrap"><button class="btn sec mini${a.envio ? ' on' : ''}" data-act="dvAcc" data-k="${s}|${esc(clave)}" data-a="envio" title="Entregas a CEDI usa menos días objetivo para esta tienda y clave">${a.envio ? '✓ ' : ''}Bajar envío</button><button class="btn sec mini${a.fcst ? ' on' : ''}" data-act="dvAcc" data-k="${s}|${esc(clave)}" data-a="fcst" title="La combinación entra a Ajuste FCST (Desviaciones) con motivo devolución alta">${a.fcst ? '✓ ' : ''}Ajuste FCST</button></span>`;
  }
  function spark(vals) {
    const v = vals.map((x) => (x == null ? null : Math.min(x, 1))), mx = Math.max(dvMeta() * 2, ...v.filter((x) => x != null)), w = 80, h = 22;
    const pts = v.map((x, i) => (x == null ? null : [i * (w / Math.max(1, v.length - 1)), h - 2 - (x / mx) * (h - 4)])).filter(Boolean);
    const my = h - 2 - (dvMeta() / mx) * (h - 4);
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><line x1="0" x2="${w}" y1="${my}" y2="${my}" stroke="#6B7280" stroke-dasharray="2 2" stroke-width="1"/><polyline fill="none" stroke="#D98A00" stroke-width="1.6" points="${pts.map((p) => p.join(',')).join(' ')}"/>${pts.length ? `<circle cx="${pts[pts.length - 1][0]}" cy="${pts[pts.length - 1][1]}" r="2.2" fill="#D98A00"/>` : ''}</svg>`;
  }
  const cab = (eyebrow, titulo, botones) => `<div class="fila" style="justify-content:space-between;align-items:flex-end;margin-bottom:12px"><div><div class="eyebrow">${eyebrow}</div><h2 class="dvH">${titulo}</h2></div><div class="chips">${botones || ''}</div></div>`;
  /* Regla general de tablas con tiendas: Tienda, Formato, Nombre, Canal (y Item Nbr, Clave cuando hay ítem). */
  const TH_T = '<th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th>';
  const tdT = (s, t) => { const x = api.tienda(s); return `<td><a data-dvtienda="${s}">${s}</a></td><td>${esc((t && t.formato) || x.formato || '')}</td><td>${esc((t && t.name) || x.nombre || '')}</td><td>${esc(canalTienda(s) || (t && t.canal) || '')}</td>`; };
  const W8 = (R, C) => R.weeks.slice(Math.max(0, C.i - 7), C.i + 1);

  /* ---------- pantallas ---------- */
  function vPanorama(R) {
    const C = dvCtx(R), enQ = DV.modo !== 'u' && C.hayQ;
    const ins = dvInsights(R, C);
    const ts = dvPorTienda(R, C.list, C.u4).sort((a, b) => dvVal(b.o, enQ) - dvVal(a.o, enQ));
    const cls = dvPorClave(R, C.list, C.u4).sort((a, b) => dvVal(b.o, enQ) - dvVal(a.o, enQ));
    const topT = ts.filter((x) => x.o.dev > 0).slice(0, 20), clH = cls.filter((x) => x.o.dev > 0 || x.o.pos > 0).map((x) => x.c);
    const heat = `<div class="tbox"><table class="tb heat"><thead><tr>${TH_T}${clH.map((c) => `<th class="c"><a data-dvclave="${esc(c)}">${esc(c)}</a></th>`).join('')}<th class="r">Total</th></tr></thead><tbody>
     ${topT.map((x) => `<tr>${tdT(x.s, x.t)}${clH.map((c) => { const o = dvSum(R, x.l.filter((r) => r.clave === c), C.u4); if (!o.pos && !o.dev) return '<td></td>'; return `<td class="c" data-dvtienda="${x.s}" title="${esc(x.t.name)} · ${esc(c)}: ${fmt(o.dev)} u de ${fmt(o.pos)} vendidas${C.hayQ ? ' · ' + dvQ(o.q) : ''}" style="background:${dvCol(o.pct)};color:${dvTx(o.pct)}">${o.dev ? (o.pct == null ? '∞' : fmt(o.pct * 100)) : ''}</td>`; }).join('')}<td class="r"><b>${enQ ? dvQ(x.o.q) : fmt(x.o.dev)}</b></td></tr>`).join('')}</tbody></table></div>`;
    const acc = dvAcc(), accL = Object.entries(acc).filter(([, a]) => a.envio || a.fcst);
    const conDev = ts.filter((x) => x.o.dev > 0);
    return `<div class="card">${cab(`Devolución = (VC + devolución de cliente) ÷ venta POS · meta &lt; ${pct(dvMeta(), 1)} · ${C.u4.length} semanas: ${wkTxt(C.u4[0])} a ${wkTxt(C.L)}`, 'Devoluciones contra venta',
      `<label class="sub" style="margin:0;display:flex;align-items:center;gap:6px">Meta <input type="number" step="0.1" min="0.1" data-dv="meta" value="${(dvMeta() * 100).toFixed(1)}" style="width:72px" aria-label="Meta de devolución (%)"> %</label><button class="btn sec" data-act="dvPrint">Imprimir / PDF</button><button class="btn" data-act="dvExcel">Exportar Excel</button>`)}
      ${dvFiltros(R)}<p class="msg" id="dvMsg"></p>
      ${ins.length ? `<div class="sub" style="margin-top:12px"><b>Lo que hay que ver esta semana</b><ul class="ins">${ins.map((x) => `<li class="${x.k}">${x.t}</li>`).join('')}</ul></div>` : ''}
      ${dvKpis(R, C, C.list)}</div>
    <div class="dos">
     <div class="card"><h2>Tendencia semanal</h2><div style="height:240px;margin-top:8px"><canvas id="dvTend" aria-label="Devolución por semana"></canvas></div></div>
     <div class="card"><h2>Pareto · ${enQ ? 'quetzales' : 'unidades'} por tienda</h2><div style="height:240px;margin-top:8px"><canvas id="dvPareto" aria-label="Pareto por tienda"></canvas></div></div>
    </div>
    <div class="card"><div class="fila" style="justify-content:space-between"><h2>Venta contra devolución por tienda</h2><span class="sub" style="margin:0">Cada punto es una tienda (tamaño = ${enQ ? 'quetzales' : 'unidades'} devueltos). Toca un punto para ver su ficha.</span></div><div style="height:320px;margin-top:8px"><canvas id="dvScatter" aria-label="Venta contra devolución"></canvas></div></div>
    <div class="card"><div class="fila" style="justify-content:space-between"><h2>Mapa de calor · % devuelto, ${C.u4.length} semanas</h2><span class="sub" style="margin:0"><span class="sw" style="background:#C0DD97"></span>bajo la meta <span class="sw" style="background:#FAC775"></span>meta a 2× <span class="sw" style="background:#F09595"></span>2× a 4× <span class="sw" style="background:#E24B4A"></span>más de 4×</span></div>${heat}</div>
    <div class="card"><div class="fila" style="justify-content:space-between"><h2>Por clave</h2><span class="sub" style="margin:0">${C.hayQ ? 'Precio de venta a Walmart del crudo ' + esc(R.preciosDe.desde || '') + ' a ' + esc(R.preciosDe.hasta || '') : 'Sin precios: sube el crudo semanal de bodega en Documentos'}${R.sinClave.length ? ' · ' + R.sinClave.length + ' item(s) sin clave en Item NBR' : ''}</span></div>
    <div class="tbox"><table class="tb"><thead><tr><th>Clave</th><th class="r">Vendido</th><th class="r">Devuelto</th><th class="r">%</th><th class="r">Q</th><th>8 semanas</th><th class="r">% ${wkTxt(C.L)}</th></tr></thead>
    <tbody>${cls.map((x) => { const s1 = dvSum(R, x.l, [C.L]); return `<tr class="click" data-dvclave="${esc(x.c)}"><td><b>${esc(x.c)}</b> <span class="muted">${esc(descClave(x.c))}</span></td><td class="r">${fmt(x.o.pos)}</td><td class="r">${fmt(x.o.dev)}</td><td class="r">${dvTag(x.o.pct)}</td><td class="r">${dvQ(C.hayQ ? x.o.q : null)}</td><td>${spark(W8(R, C).map((L) => dvSum(R, x.l, [L]).pct))}</td><td class="r">${dvPctTxt(s1.pct)}</td></tr>`; }).join('')}</tbody></table></div></div>
    <div class="card"><div class="fila" style="justify-content:space-between"><h2>Tiendas · ${C.u4.length} semanas</h2><span class="sub" style="margin:0">${ts.length} tiendas · toca una para ver el detalle por item</span></div>
    <div class="tbox"><table class="tb"><thead><tr>${TH_T}<th class="r">Vendido</th><th class="r">Devuelto</th><th class="r">%</th><th class="r">Q</th><th>8 semanas</th><th class="r">Días inv.</th></tr></thead>
    <tbody>${conDev.slice(0, 60).map((x) => { const s1 = dvSum(R, x.l, [C.L]); const vd = s1.pos / 7; return `<tr class="click" data-dvtienda="${x.s}">${tdT(x.s, x.t)}<td class="r">${fmt(x.o.pos)}</td><td class="r">${fmt(x.o.dev)}</td><td class="r">${dvTag(x.o.pct)}</td><td class="r">${dvQ(C.hayQ ? x.o.q : null)}</td><td>${spark(W8(R, C).map((L) => dvSum(R, x.l, [L]).pct))}</td><td class="r">${vd > 0 ? fmt(s1.oh / vd, 1) : '—'}</td></tr>`; }).join('')}</tbody></table></div>
    ${conDev.length > 60 ? `<p class="muted" style="font-size:12px;margin:6px 0 0">Mostrando 60 de ${conDev.length}. Usa los filtros para acotar.</p>` : ''}</div>
    <div class="card"><div class="fila" style="justify-content:space-between"><h2>Acciones · ${accL.length}</h2><span class="chips"><button class="btn sec" data-act="dvSugerir">Marcar sugeridas (las 40 de más costo con ≥ 2× meta y ≥ 8 u)</button>${accL.length ? '<button class="btn sec" data-act="dvAccLimpiar">Quitar todas</button>' : ''}</span></div>
    <p class="sub">«Bajar envío»: Entregas a CEDI (Sugerido envío) usa ${diasObj()} días objetivo en vez de los suyos para esa tienda y clave. «Ajuste FCST»: la combinación entra a Ajuste FCST de Desviaciones con motivo devolución alta y base = venta menos lo devuelto.</p>
    <div class="tbox"><table class="tb"><thead><tr>${TH_T}<th>Item Nbr</th><th>Clave</th><th class="r">% 4 sem</th><th class="r">Devuelto</th><th class="r">Q</th><th>Desde</th><th>Acciones</th></tr></thead><tbody>
    ${accL.map(([k, a]) => { const [s, c] = k.split('|'); const l = R.recs.filter((r) => String(r.s) === s && r.clave === c); const o = dvSum(R, l, C.u4); const t = R.tiendas[s] || { name: api.tienda(s).nombre }; return `<tr>${tdT(s, R.tiendas[s])}<td>${esc(itemDe(c, /cross/i.test(canalTienda(s)) ? 'CEDI' : 'Directo'))}</td><td>${esc(c)}</td><td class="r">${dvTag(o.pct)}</td><td class="r">${fmt(o.dev)}</td><td class="r">${dvQ(C.hayQ ? o.q : null)}</td><td>${esc(a.desde ? new Date(a.desde).toLocaleDateString('es-GT') : '')}</td><td>${dvAccBtns(s, c)}</td></tr>`; }).join('') || '<tr><td colspan="12" class="muted">Sin acciones. Márcalas en la ficha de una tienda o con «Marcar sugeridas».</td></tr>'}</tbody></table></div></div>`;
  }
  function vLista(R) {
    const Lr = DV.lista, C = dvCtx(R), enQ = DV.modo !== 'u' && C.hayQ;
    const filas = Lr.ids.map((s0) => {
      const l = R.recs.filter((r) => String(r.s) === String(s0) && (!Lr.clave || r.clave === Lr.clave) && (!DV.canal || r.canal === DV.canal));
      const o = dvSum(R, l, C.u4), s1 = dvSum(R, l, [C.L]);
      const peor = dvPorClave(R, l, C.u4).filter((x) => x.o.dev > 0).sort((a, b) => dvVal(b.o, enQ) - dvVal(a.o, enQ))[0];
      return { s: s0, t: R.tiendas[s0] || { name: '', formato: '' }, l, o, s1, peor };
    });
    const tot = dvSum(R, filas.flatMap((x) => x.l), C.u4);
    return `<div class="card">${cab(`<a data-act="dvVolver">Devoluciones</a> › Lista · ${C.u4.length} semanas: ${wkTxt(C.u4[0])} a ${wkTxt(C.L)}${Lr.clave ? ' · solo ' + esc(Lr.clave) : ''}`, esc(Lr.titulo), '<button class="btn sec" data-act="dvVolver">← Volver al panorama</button>')}
     <div class="kpis">
      <div class="kpi"><small>Tiendas</small><b>${filas.length}</b><span>toca una para ver su detalle por item</span></div>
      <div class="kpi"><small>Devuelto</small><b>${enQ ? dvQ(tot.q) : fmt(tot.dev) + ' u'}</b><span>${enQ ? fmt(tot.dev) + ' u' : (C.hayQ ? dvQ(tot.q) : '')}</span></div>
      <div class="kpi"><small>% de lo vendido</small><b>${dvPctTxt(tot.pct)}</b><span>meta &lt; ${pct(dvMeta(), 1)}</span></div>
     </div></div>
    <div class="card"><div class="tbox"><table class="tb"><thead><tr><th>#</th>${TH_T}<th class="r">Vendido</th><th class="r">Devuelto</th><th class="r">%</th><th class="r">Q</th><th class="r">% ${wkTxt(C.L)}</th><th>8 semanas</th><th>Clave que más pesa</th><th class="r">Días inv.</th></tr></thead><tbody>
    ${filas.map((x, i) => { const vd = x.s1.pos / 7; return `<tr class="click" data-dvtienda="${x.s}"><td class="muted">${i + 1}</td>${tdT(x.s, x.t)}<td class="r">${fmt(x.o.pos)}</td><td class="r">${fmt(x.o.dev)}</td><td class="r">${dvTag(x.o.pct)}</td><td class="r">${dvQ(C.hayQ ? x.o.q : null)}</td><td class="r">${x.s1.pos || x.s1.dev ? dvPctTxt(x.s1.pct) : ''}</td><td>${spark(W8(R, C).map((L) => dvSum(R, x.l, [L]).pct))}</td><td>${x.peor ? `<b>${esc(x.peor.c)}</b> <span class="muted">${enQ ? dvQ(x.peor.o.q) : fmt(x.peor.o.dev) + ' u'} · ${dvPctTxt(x.peor.o.pct)}</span>` : ''}</td><td class="r">${vd > 0 ? fmt(x.s1.oh / vd, 1) : '—'}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  }
  function vTienda(R) {
    const s = DV.tienda, t = R.tiendas[s], C = dvCtx(R), enQ = DV.modo !== 'u' && C.hayQ;
    const list = R.recs.filter((r) => String(r.s) === String(s) && (!DV.canal || r.canal === DV.canal));
    const W = W8(R, C);
    const filas = list.map((r) => ({ r, s1: dvSum(R, [r], [C.L]), o: dvSum(R, [r], C.u4) })).filter((x) => x.o.pos || x.o.dev).sort((a, b) => dvVal(b.o, enQ) - dvVal(a.o, enQ));
    const Lr = DV.lista, i = Lr ? Lr.ids.map(String).indexOf(String(s)) : -1;
    return `<div class="card">${cab(`<a data-act="dvInicio">Devoluciones</a>${Lr ? ` › <a data-act="dvVolver">${esc(Lr.titulo)}</a>${i >= 0 ? ' · ' + (i + 1) + ' de ' + Lr.ids.length : ''}` : ''} › Tienda · ${esc(t.formato)}${canalTienda(s) ? ' · ' + canalTienda(s) : ''}`, `${s} ${esc(t.name)}`,
      `${Lr && i >= 0 ? `<button class="btn sec" data-act="dvNav" data-d="-1" ${i ? '' : 'disabled'}>‹ Anterior</button><button class="btn sec" data-act="dvNav" data-d="1" ${i < Lr.ids.length - 1 ? '' : 'disabled'}>Siguiente ›</button>` : ''}<button class="btn sec" data-act="dvVolver">← ${Lr ? 'Volver a la lista' : 'Volver al panorama'}</button>`)}
      ${dvFiltros(R)}<p class="msg" id="dvMsg"></p>${dvKpis(R, C, list, '', true)}</div>
    <div class="card"><h2>Tendencia semanal de la tienda</h2><div style="height:220px;margin-top:8px"><canvas id="dvTend"></canvas></div></div>
    <div class="card"><div class="fila" style="justify-content:space-between"><h2>Detalle por item</h2><span class="sub" style="margin:0">Días inv. = inventario en tienda ÷ venta diaria de ${wkTxt(C.L)}. Muchos días + devolución alta = se manda de más.</span></div>
    <div class="tbox"><table class="tb"><thead><tr>${TH_T}<th>Item Nbr</th><th>Clave</th><th class="r">Vendido sem</th><th class="r">Devuelto sem</th><th class="r">% sem</th><th class="r">Q sem</th><th class="r">Vendido 4 sem</th><th class="r">Devuelto 4 sem</th><th class="r">% 4 sem</th><th class="r">Q 4 sem</th><th>8 semanas</th><th class="r">OH</th><th class="r">Días inv.</th><th>Acciones</th></tr></thead>
    <tbody>${filas.map((x) => { const vd = x.s1.pos / 7; return `<tr>${tdT(s, t)}<td>${esc(itemDe(x.r.clave, x.r.canal))}</td><td><a data-dvclave="${esc(x.r.clave)}"><b>${esc(x.r.clave)}</b></a> <span class="muted">${esc(descClave(x.r.clave))}</span></td>
      <td class="r">${fmt(x.s1.pos)}</td><td class="r">${fmt(x.s1.dev)}</td><td class="r">${x.s1.pos || x.s1.dev ? dvTag(x.s1.pct) : ''}</td><td class="r">${dvQ(C.hayQ ? x.s1.q : null)}</td>
      <td class="r">${fmt(x.o.pos)}</td><td class="r">${fmt(x.o.dev)}</td><td class="r">${dvTag(x.o.pct)}</td><td class="r"><b>${dvQ(C.hayQ ? x.o.q : null)}</b></td>
      <td>${spark(W.map((L) => dvSum(R, [x.r], [L]).pct))}</td><td class="r">${fmt(x.s1.oh)}</td><td class="r">${vd > 0 ? fmt(x.s1.oh / vd, 1) : '—'}</td><td>${dvAccBtns(s, x.r.clave)}</td></tr>`; }).join('') || '<tr><td colspan="18" class="muted">Sin datos para esta tienda.</td></tr>'}</tbody></table></div></div>
    <div class="card"><h2>Semana por semana</h2><div class="tbox"><table class="tb"><thead><tr><th>Clave</th>${W.map((L) => `<th class="r">${wkTxt(L)}</th>`).join('')}</tr></thead><tbody>
    ${[...new Set(filas.map((x) => x.r.clave))].map((c) => { const l = list.filter((r) => r.clave === c); return `<tr><td><b>${esc(c)}</b></td>${W.map((L) => { const o = dvSum(R, l, [L]); return `<td class="r" style="background:${o.dev ? dvCol(o.pct) : 'transparent'};color:${o.dev ? dvTx(o.pct) : 'inherit'}" title="${fmt(o.dev)} de ${fmt(o.pos)}">${o.dev ? (enQ ? dvQ(o.q) : fmt(o.dev) + ' / ' + fmt(o.pos)) : (o.pos ? '<span class="muted">0</span>' : '')}</td>`; }).join('')}</tr>`; }).join('')}</tbody></table></div><p class="muted" style="font-size:12px;margin:6px 0 0">${enQ ? 'Quetzales devueltos' : 'Devuelto / vendido'} por semana; el color es el % contra la meta.</p></div>`;
  }
  function vClave(R) {
    const c = DV.fclave, C = dvCtx(R), enQ = DV.modo !== 'u' && C.hayQ;
    const list = C.list.filter((r) => r.clave === c);
    const ts = dvPorTienda(R, list, C.u4).filter((x) => x.o.dev > 0).sort((a, b) => dvVal(b.o, enQ) - dvVal(a.o, enQ));
    const fm = {}; dvPorTienda(R, list, C.u4).forEach((x) => { const f = fm[x.t.formato] || (fm[x.t.formato] = { pos: 0, dev: 0, q: 0 }); f.pos += x.o.pos; f.dev += x.o.dev; f.q += x.o.q; });
    const can = ['Directo', 'CEDI'].map((k) => ({ k, o: dvSum(R, list.filter((r) => r.canal === k), C.u4) }));
    return `<div class="card">${cab('<a data-act="dvVolver">Devoluciones</a> › Clave', `${esc(c)} <span class="muted" style="font-size:15px;font-weight:400">${esc(descClave(c))}</span>`, '<button class="btn sec" data-act="dvVolver">← Volver al panorama</button>')}
      ${dvFiltros(R)}<p class="msg" id="dvMsg"></p>${dvKpis(R, C, list, c)}</div>
    <div class="dos">
     <div class="card"><h2>Tendencia semanal</h2><div style="height:220px;margin-top:8px"><canvas id="dvTend"></canvas></div></div>
     <div class="card"><h2>Por formato y canal</h2><div class="tbox"><table class="tb"><thead><tr><th></th><th class="r">Vendido</th><th class="r">Devuelto</th><th class="r">%</th><th class="r">Q</th></tr></thead><tbody>
     ${Object.entries(fm).sort((a, b) => b[1].dev - a[1].dev).map(([k, o]) => `<tr><td>${esc(k)}</td><td class="r">${fmt(o.pos)}</td><td class="r">${fmt(o.dev)}</td><td class="r">${dvTag(o.pos ? o.dev / o.pos : null)}</td><td class="r">${dvQ(C.hayQ ? o.q : null)}</td></tr>`).join('')}
     ${can.map((x) => `<tr><td>Canal ${x.k}</td><td class="r">${fmt(x.o.pos)}</td><td class="r">${fmt(x.o.dev)}</td><td class="r">${x.o.pos || x.o.dev ? dvTag(x.o.pct) : ''}</td><td class="r">${dvQ(C.hayQ ? x.o.q : null)}</td></tr>`).join('')}</tbody></table></div></div>
    </div>
    <div class="card"><div class="fila" style="justify-content:space-between"><h2>Tiendas que devuelven ${esc(c)}</h2><span class="sub" style="margin:0">${ts.length} tiendas</span></div>
    <div class="tbox"><table class="tb"><thead><tr>${TH_T}<th>Item Nbr</th><th>Clave</th><th class="r">Vendido</th><th class="r">Devuelto</th><th class="r">%</th><th class="r">Q</th><th>8 semanas</th><th>Acciones</th></tr></thead><tbody>
    ${ts.slice(0, 80).map((x) => `<tr>${tdT(x.s, x.t)}<td>${esc(itemDe(c, /cross/i.test(canalTienda(x.s)) ? 'CEDI' : 'Directo'))}</td><td>${esc(c)}</td><td class="r">${fmt(x.o.pos)}</td><td class="r">${fmt(x.o.dev)}</td><td class="r">${dvTag(x.o.pct)}</td><td class="r">${dvQ(C.hayQ ? x.o.q : null)}</td><td>${spark(W8(R, C).map((L) => dvSum(R, x.l, [L]).pct))}</td><td>${dvAccBtns(x.s, c)}</td></tr>`).join('')}</tbody></table></div></div>`;
  }

  /* ---------- gráficas ---------- */
  function colores() { const cs = getComputedStyle(document.documentElement); const v = (n, d) => (cs.getPropertyValue(n) || '').trim() || d; return { tx: v('--rz-tx2', '#9CA3AF'), grid: v('--rz-card-borde', '#262A32'), fuerte: v('--rz-tx', '#E5E7EB') }; }
  function dibujar() {
    const R = devolDatos(); if (!R || typeof Chart === 'undefined') return;
    const C = dvCtx(R), enQ = DV.modo !== 'u' && C.hayQ, m = dvMeta(), K = colores();
    let list = C.list;
    if (DV.tienda) list = R.recs.filter((r) => String(r.s) === String(DV.tienda) && (!DV.canal || r.canal === DV.canal));
    else if (DV.fclave) list = C.list.filter((r) => r.clave === DV.fclave);
    Chart.defaults.color = K.tx; Chart.defaults.borderColor = K.grid;
    charts.forEach((c) => { try { c.destroy(); } catch (_) {} }); charts = [];
    const tick = { font: { size: 11 } };
    const e1 = document.getElementById('dvTend');
    if (e1) {
      const W = R.weeks.slice(Math.max(0, C.i - 11), C.i + 1), os = W.map((L) => dvSum(R, list, [L]));
      charts.push(new Chart(e1, {
        data: { labels: W.map((L) => 'S' + String(L % 100).padStart(2, '0')), datasets: [
          { type: 'bar', label: enQ ? 'Devuelto (Q)' : 'Devuelto (bolsas)', data: os.map((o) => Math.round(dvVal(o, enQ))), backgroundColor: W.map((L) => (L === C.L ? '#85B7EB' : '#6B7280')), borderRadius: 3, yAxisID: 'y', order: 3 },
          { type: 'line', label: '% de lo vendido', data: os.map((o) => (o.pct == null ? null : Math.round(o.pct * 1000) / 10)), borderColor: '#D98A00', backgroundColor: '#D98A00', borderWidth: 2.5, pointRadius: 3, yAxisID: 'y1', spanGaps: true, order: 1 },
          { type: 'line', label: 'Meta', data: W.map(() => Math.round(m * 1000) / 10), borderColor: '#F87171', borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, yAxisID: 'y1', order: 2 }] },
        options: { maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
          plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 12 } } }, tooltip: { callbacks: { label: (x) => x.dataset.label + ': ' + fmt(x.parsed.y, x.dataset.yAxisID === 'y1' ? 1 : 0) + (x.dataset.yAxisID === 'y1' ? '%' : '') } } },
          scales: { y: { beginAtZero: true, grid: { color: K.grid }, ticks: tick }, y1: { beginAtZero: true, position: 'right', grid: { display: false }, ticks: { ...tick, callback: (v) => v + '%' } }, x: { grid: { display: false }, ticks: tick } } },
      }));
    }
    const e2 = document.getElementById('dvPareto');
    if (e2) {
      const ts = dvPorTienda(R, list, C.u4).filter((x) => dvVal(x.o, enQ) > 0).sort((a, b) => dvVal(b.o, enQ) - dvVal(a.o, enQ));
      const tot = ts.reduce((a, x) => a + dvVal(x.o, enQ), 0); let acc = 0;
      const top = ts.slice(0, 25), cum = top.map((x) => { acc += dvVal(x.o, enQ); return Math.round((acc / (tot || 1)) * 1000) / 10; });
      charts.push(new Chart(e2, {
        data: { labels: top.map((x) => String(x.s)), datasets: [
          { type: 'bar', label: enQ ? 'Q devueltos' : 'Bolsas devueltas', data: top.map((x) => Math.round(dvVal(x.o, enQ))), backgroundColor: '#85B7EB', borderRadius: 3, yAxisID: 'y', order: 2 },
          { type: 'line', label: '% acumulado', data: cum, borderColor: K.fuerte, borderWidth: 2, pointRadius: 2, yAxisID: 'y1', order: 1 }] },
        options: { maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
          onClick: (e, els) => { if (els.length) ir({ tienda: top[els[0].index].s, fclave: null }); },
          plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 12 } } }, tooltip: { callbacks: { title: (x) => { const t = top[x[0].dataIndex]; return t.s + ' ' + (t.t.name || ''); }, label: (x) => x.dataset.label + ': ' + fmt(x.parsed.y, x.dataset.yAxisID === 'y1' ? 1 : 0) + (x.dataset.yAxisID === 'y1' ? '%' : '') } } },
          scales: { y: { beginAtZero: true, grid: { color: K.grid }, ticks: tick }, y1: { min: 0, max: 100, position: 'right', grid: { display: false }, ticks: { ...tick, callback: (v) => v + '%' } }, x: { grid: { display: false }, ticks: { font: { size: 10 } } } } },
      }));
    }
    const e3 = document.getElementById('dvScatter');
    if (e3) {
      const ts = dvPorTienda(R, list, C.u4).filter((x) => x.o.pos > 0);
      const mx = Math.max(1, ...ts.map((x) => dvVal(x.o, enQ)));
      const pts = ts.map((x) => ({ x: x.o.pos, y: Math.min(100, Math.round(x.o.pct * 1000) / 10), r: 3 + 14 * Math.sqrt(dvVal(x.o, enQ) / mx), t: x }));
      const med = (() => { const v = ts.map((x) => x.o.pos).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; })();
      charts.push(new Chart(e3, {
        type: 'bubble',
        data: { datasets: [{ label: 'Tiendas', data: pts, backgroundColor: pts.map((p) => (dvCol(p.t.o.pct) === 'transparent' ? '#9CA3AF' : dvCol(p.t.o.pct))), borderColor: 'rgba(0,0,0,0)' }] },
        options: { maintainAspectRatio: false, animation: false,
          onClick: (e, els) => { if (els.length) ir({ tienda: pts[els[0].index].t.s, fclave: null }); },
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (x) => { const p = pts[x.dataIndex]; return p.t.s + ' ' + (p.t.t.name || '') + ': ' + fmt(p.t.o.pos) + ' vendidas · ' + pct(p.t.o.pct, 1) + (C.hayQ ? ' · ' + dvQ(p.t.o.q) : ''); } } } },
          scales: { x: { type: 'logarithmic', title: { display: true, text: 'Vendido ' + C.u4.length + ' semanas (escala log)' }, grid: { color: K.grid }, ticks: tick }, y: { beginAtZero: true, max: Math.min(100, Math.max(15, ...pts.map((p) => p.y)) + 2), title: { display: true, text: '% devuelto' }, grid: { color: K.grid }, ticks: { ...tick, callback: (v) => v + '%' } } } },
        plugins: [{ id: 'cuadrantes', afterDraw(ch) { const { ctx, chartArea: a, scales: s } = ch; ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = '#F87171'; const y = s.y.getPixelForValue(m * 100); ctx.beginPath(); ctx.moveTo(a.left, y); ctx.lineTo(a.right, y); ctx.stroke(); ctx.strokeStyle = '#6B7280'; if (med > 0) { const x = s.x.getPixelForValue(med); ctx.beginPath(); ctx.moveTo(x, a.top); ctx.lineTo(x, a.bottom); ctx.stroke(); } ctx.setLineDash([]); ctx.fillStyle = K.tx; ctx.font = '11px sans-serif'; ctx.fillText('meta ' + pct(m, 1), a.left + 6, y - 5); ctx.textAlign = 'right'; ctx.fillText('vende mucho y devuelve mucho', a.right - 6, a.top + 14); ctx.textAlign = 'left'; ctx.fillText('vende poco y devuelve mucho', a.left + 6, a.top + 14); ctx.restore(); } }],
      }));
    }
  }

  /* ---------- acciones y reportes ---------- */
  function toggleAcc(k, que) {
    const a = dvAcc(), cur = a[k] || {};
    cur[que] = !cur[que];
    if (!cur.desde) cur.desde = Date.now();
    if (!cur.envio && !cur.fcst) delete a[k]; else a[k] = cur;
    dvAccGuardar(a); pintar();
    msg(cur[que] ? (que === 'envio' ? 'Marcada para bajar el envío en Entregas a CEDI' : 'Marcada para Ajuste FCST') : 'Acción quitada');
  }
  function sugerir() {
    const R = devolDatos(); if (!R) return; const C = dvCtx(R), m = dvMeta(), a = dvAcc();
    const g = {}; C.list.forEach((r) => (g[r.s + '|' + r.clave] || (g[r.s + '|' + r.clave] = [])).push(r));
    let n = 0;
    const cand = Object.entries(g).map(([k, l]) => [k, dvSum(R, l, C.u4)]).filter(([k, o]) => o.dev >= 8 && (o.pct == null || o.pct >= 2 * m) && !(a[k] && a[k].envio)).sort((x, y) => (y[1].q - x[1].q) || (y[1].dev - x[1].dev)).slice(0, 40);
    for (const [k] of cand) { a[k] = { ...(a[k] || {}), envio: true, desde: (a[k] && a[k].desde) || Date.now() }; n++; }
    dvAccGuardar(a); pintar(); msg(n ? n + ' combinaciones marcadas para bajar el envío' : 'No hay combinaciones nuevas que marcar');
  }
  function reporteDatos() {
    const R = devolDatos(), C = dvCtx(R);
    const cls = dvPorClave(R, C.list, C.u4).sort((a, b) => b.o.q - a.o.q || b.o.dev - a.o.dev);
    const ts = dvPorTienda(R, C.list, C.u4).filter((x) => x.o.dev > 0).sort((a, b) => b.o.q - a.o.q || b.o.dev - a.o.dev);
    return { R, C, cls, ts, cur: dvSum(R, C.list, C.u4), ant: C.p4.length ? dvSum(R, C.list, C.p4) : null, ins: dvInsights(R, C) };
  }
  async function excel() {
    const { R, C, cls, ts, cur, ant, ins } = reporteDatos();
    const wb = XLSX.utils.book_new();
    const p = (v) => (v == null ? null : Math.round(v * 10000) / 10000), q = (v) => Math.round(v * 100) / 100;
    const hoja = (nombre, head, rows, anchos, pctCols) => {
      const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
      ws['!cols'] = head.map((h, i) => ({ wch: (anchos && anchos[i]) || Math.max(10, String(h).length + 2) }));
      (pctCols || []).forEach((c) => { for (let r = 1; r <= rows.length; r++) { const ref = XLSX.utils.encode_cell({ r, c }); if (ws[ref] && typeof ws[ref].v === 'number') ws[ref].z = '0.0%'; } });
      ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: head.length - 1 } }) };
      XLSX.utils.book_append_sheet(wb, ws, nombre); return ws;
    };
    const r1 = hoja('Resumen', ['Indicador', 'Valor'], [
      ['Semanas', wkTxt(C.u4[0]) + ' a ' + wkTxt(C.L)], ['Filtros', [DV.formato, DV.canal, DV.clave, DV.tiendaQ].filter(Boolean).join(' · ') || 'Ninguno'],
      ['Vendido (u)', cur.pos], ['Devuelto (u)', cur.dev], ['% devuelto', p(cur.pct)], ['Meta', p(dvMeta())], ['Devuelto (Q)', q(cur.q)],
      ['% 4 semanas anteriores', ant ? p(ant.pct) : null], ['Devuelto Q 4 semanas anteriores', ant ? q(ant.q) : null], [], ['Lo que hay que ver'],
      ...ins.map((x) => [x.t.replace(/<[^>]+>/g, '')])], [36, 60]);
    ['B6', 'B7', 'B9'].forEach((ref) => { if (r1[ref]) r1[ref].z = '0.0%'; }); delete r1['!autofilter'];
    hoja('Por clave', ['Clave', 'Descripción', 'Vendido', 'Devuelto', '% devuelto', 'Devuelto Q', '% semana ' + wkTxt(C.L)],
      cls.map((x) => [x.c, descClave(x.c), x.o.pos, x.o.dev, p(x.o.pct), q(x.o.q), p(dvSum(R, x.l, [C.L]).pct)]), [10, 40, 10, 10, 11, 12, 16], [4, 6]);
    hoja('Por tienda', ['Tienda', 'Formato', 'Nombre', 'Canal', 'Vendido', 'Devuelto', '% devuelto', 'Devuelto Q', 'Sobre la meta'],
      ts.map((x) => [x.s, x.t.formato, x.t.name, canalTienda(x.s) || x.t.canal || '', x.o.pos, x.o.dev, p(x.o.pct), q(x.o.q), x.o.pct == null || x.o.pct >= dvMeta() ? 'Sí' : 'No']), [9, 30, 11, 18, 10, 10, 11, 12, 12], [6]);
    const det = []; ts.forEach((x) => x.l.forEach((r) => { const o = dvSum(R, [r], C.u4); if (!o.dev && !o.pos) return; det.push([x.s, x.t.formato, x.t.name, canalTienda(x.s) || x.t.canal || '', +itemDe(r.clave, r.canal) || '', r.clave, r.canal, o.pos, o.dev, p(o.pct), q(o.q)]); }));
    hoja('Tienda x item', ['Tienda', 'Formato', 'Nombre', 'Canal', 'Item NBR', 'Clave', 'Canal item', 'Vendido', 'Devuelto', '% devuelto', 'Devuelto Q'], det, [9, 30, 11, 18, 10, 10, 12, 10, 10, 11, 12], [9]);
    const sem = R.weeks.map((L) => { const o = dvSum(R, C.list, [L]); return [wkTxt(L), o.pos, o.dev, p(o.pct), q(o.q)]; });
    hoja('Por semana', ['Semana', 'Vendido', 'Devuelto', '% devuelto', 'Devuelto Q'], sem, [14, 10, 10, 11, 12], [3]);
    const acc = Object.entries(dvAcc()).filter(([, a]) => a.envio || a.fcst).map(([k, a]) => { const [s, c] = k.split('|'); const o = dvSum(R, R.recs.filter((r) => String(r.s) === s && r.clave === c), C.u4); return [+s, api.tienda(s).formato || '', api.tienda(s).nombre || '', canalTienda(s), +itemDe(c, /cross/i.test(canalTienda(s)) ? 'CEDI' : 'Directo') || '', c, a.envio ? 'Sí' : '', a.fcst ? 'Sí' : '', o.dev, p(o.pct), q(o.q)]; });
    hoja('Acciones', ['Tienda', 'Formato', 'Nombre', 'Canal', 'Item NBR', 'Clave', 'Bajar envío', 'Ajuste FCST', 'Devuelto 4 sem', '% 4 sem', 'Q 4 sem'], acc, [9, 12, 30, 11, 12, 10, 12, 12, 14, 10, 10], [9]);
    await api.guardarLibro(wb, 'Devoluciones ' + wkNum(C.L).replace(/[()\/]/g, ' ').replace(/\s+/g, ' ').trim() + '.xlsx');
  }
  function imprimir() {
    const { R, C, cls, ts, cur, ant, ins } = reporteDatos(), m = dvMeta();
    const W = R.weeks.slice(Math.max(0, C.i - 11), C.i + 1), os = W.map((L) => dvSum(R, C.list, [L]));
    const mxQ = Math.max(1, ...os.map((o) => (C.hayQ ? o.q : o.dev))), mxP = Math.max(m * 2, ...os.map((o) => o.pct || 0));
    const bw = 600 / W.length;
    const svg = `<svg viewBox="0 0 640 190" width="100%" height="190" preserveAspectRatio="none">${os.map((o, i) => { const h = ((C.hayQ ? o.q : o.dev) / mxQ) * 140; return `<rect x="${32 + i * bw}" y="${160 - h}" width="${bw - 8}" height="${h}" fill="#BFDBFE"/><text x="${32 + i * bw + (bw - 8) / 2}" y="176" font-size="10" text-anchor="middle" fill="#374151">S${String(W[i] % 100).padStart(2, '0')}</text>`; }).join('')}<line x1="30" x2="630" y1="${160 - (m / mxP) * 140}" y2="${160 - (m / mxP) * 140}" stroke="#DC2626" stroke-dasharray="4 3"/><polyline fill="none" stroke="#B45309" stroke-width="2" points="${os.map((o, i) => 32 + i * bw + (bw - 8) / 2 + ',' + (160 - ((o.pct || 0) / mxP) * 140)).join(' ')}"/></svg>`;
    const tag = (v) => `<span style="padding:1px 6px;border-radius:4px;background:${v == null || v >= 2 * m ? '#FEE2E2' : v >= m ? '#FEF3C7' : '#DCFCE7'}">${v == null ? 'sin venta' : (v * 100).toFixed(1) + '%'}</span>`;
    const Q = (v) => 'Q' + Math.round(v).toLocaleString('en-US');
    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Devoluciones ${wkTxt(C.L)}</title><style>body{font:12px/1.4 Inter,system-ui,sans-serif;color:#111827;margin:24px}h1{font-size:20px;margin:0}h2{font-size:14px;margin:18px 0 6px}.k{display:flex;gap:10px;margin:12px 0}.k div{border:1px solid #E5E7EB;border-radius:8px;padding:8px 12px;flex:1}.k small{color:#6B7280;display:block}.k b{font-size:18px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #E5E7EB;padding:4px 6px;text-align:left}th{font-size:10px;text-transform:uppercase;color:#6B7280}.r{text-align:right}ul{margin:6px 0;padding-left:18px}.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}@media print{.no{display:none}}</style></head><body>
    <button class="no" onclick="print()">Imprimir / guardar PDF</button>
    <h1>Devoluciones contra venta · uso interno</h1><div style="color:#6B7280">${wkTxt(C.u4[0])} a ${wkTxt(C.L)} · meta &lt; ${(m * 100).toFixed(1)}% · ${esc([DV.formato, DV.canal, DV.clave, DV.tiendaQ].filter(Boolean).join(' · ')) || 'todas las tiendas y claves'} · ${new Date().toLocaleDateString('es-GT')}</div>
    <div class="k"><div><small>Devuelto</small><b>${C.hayQ ? Q(cur.q) : cur.dev + ' u'}</b><br>${cur.dev.toLocaleString('en-US')} u</div><div><small>% de lo vendido</small><b>${cur.pct == null ? '—' : (cur.pct * 100).toFixed(1) + '%'}</b><br>${ant && ant.pct != null ? 'antes ' + (ant.pct * 100).toFixed(1) + '%' : ''}</div><div><small>Vendido</small><b>${cur.pos.toLocaleString('en-US')}</b></div><div><small>Tiendas con devolución</small><b>${ts.length}</b></div></div>
    <h2>Lo que hay que ver</h2><ul>${ins.map((x) => '<li>' + x.t.replace(/<a[^>]*>|<\/a>/g, '') + '</li>').join('')}</ul>
    <h2>Tendencia (barras ${C.hayQ ? 'Q' : 'unidades'}, línea %, rojo = meta)</h2>${svg}
    <div class="cols"><div><h2>Por clave</h2><table><tr><th>Clave</th><th class="r">Vendido</th><th class="r">Devuelto</th><th class="r">%</th><th class="r">Q</th></tr>${cls.map((x) => `<tr><td>${esc(x.c)}</td><td class="r">${x.o.pos.toLocaleString('en-US')}</td><td class="r">${x.o.dev.toLocaleString('en-US')}</td><td class="r">${tag(x.o.pct)}</td><td class="r">${C.hayQ ? Q(x.o.q) : '—'}</td></tr>`).join('')}</table></div>
    <div><h2>20 tiendas con más devolución</h2><table><tr><th>Tienda</th><th>Canal</th><th class="r">Devuelto</th><th class="r">%</th><th class="r">Q</th></tr>${ts.slice(0, 20).map((x) => `<tr><td>${x.s} ${esc(x.t.name)}</td><td>${canalTienda(x.s) || x.t.canal || ''}</td><td class="r">${x.o.dev}</td><td class="r">${tag(x.o.pct)}</td><td class="r">${C.hayQ ? Q(x.o.q) : '—'}</td></tr>`).join('')}</table></div></div>
    <h2>Acciones marcadas</h2><table><tr><th>Tienda</th><th>Canal</th><th>Clave</th><th>Bajar envío</th><th>Ajuste FCST</th></tr>${Object.entries(dvAcc()).filter(([, a]) => a.envio || a.fcst).map(([k, a]) => { const [s, c] = k.split('|'); return `<tr><td>${s} ${esc(api.tienda(s).nombre || '')}</td><td>${canalTienda(s)}</td><td>${esc(c)}</td><td>${a.envio ? 'Sí' : ''}</td><td>${a.fcst ? 'Sí' : ''}</td></tr>`; }).join('') || '<tr><td colspan="5">Ninguna</td></tr>'}</table>
    </body></html>`;
    const w = window.open('', '_blank'); if (!w) { msg('El navegador bloqueó la ventana del reporte.'); return; }
    w.document.write(html); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) {} }, 400);
  }

  /* ---------- pintar y eventos ---------- */
  function ir(cambios) { Object.assign(DV, cambios); pintar(); window.scrollTo(0, 0); }
  function pintar() {
    const c = el(); if (!c) return;
    const R = devolDatos();
    if (!R) { c.innerHTML = `<div class="card"><h2>Devoluciones contra venta</h2><p class="sub">Todavía no hay semanas con venta y devoluciones juntas. Carga en <b>Documentos</b> el reporte de devoluciones de la semana (queda en Crudos/Devoluciones Walmart) o importa la historia semanal en <b>Base de datos</b>, y toca «Actualizar desde Crudos».</p></div>`; return; }
    if (DV.tienda && !R.tiendas[DV.tienda]) DV.tienda = null;
    if (DV.fclave && !R.claves.includes(DV.fclave)) DV.fclave = null;
    c.innerHTML = DV.tienda ? vTienda(R) : DV.lista ? vLista(R) : DV.fclave ? vClave(R) : vPanorama(R);
    dibujar();
  }
  function enlazar() {
    const c = el(); if (!c || c.dataset.dvOk) return; c.dataset.dvOk = '1';
    c.addEventListener('click', (e) => {
      const da = e.target.closest('[data-act]'), ac = da && da.dataset.act;
      if (ac === 'dvAcc') { e.preventDefault(); toggleAcc(da.dataset.k, da.dataset.a); return; }
      if (ac === 'dvModo') { DV.modo = da.dataset.v; pintar(); return; }
      if (ac === 'dvLimpiar') { Object.assign(DV, { formato: '', canal: '', clave: '', tiendaQ: '' }); pintar(); return; }
      if (ac === 'dvVolver') { if (DV.tienda && DV.lista) ir({ tienda: null }); else ir({ tienda: null, fclave: null, lista: null }); return; }
      if (ac === 'dvInicio') { ir({ tienda: null, fclave: null, lista: null }); return; }
      if (ac === 'dvNav') { const Lr = DV.lista; if (Lr) { const i = Lr.ids.map(String).indexOf(String(DV.tienda)) + +da.dataset.d; if (Lr.ids[i] != null) ir({ tienda: +Lr.ids[i] }); } return; }
      if (ac === 'dvSugerir') { sugerir(); return; }
      if (ac === 'dvAccLimpiar') { if (confirm('¿Quitar todas las acciones marcadas? También las verán quitadas Entregas a CEDI y Desviaciones.')) { dvAccGuardar({}); pintar(); } return; }
      if (ac === 'dvExcel') { excel().catch((er) => msg('Error al exportar: ' + er.message)); return; }
      if (ac === 'dvPrint') { imprimir(); return; }
      if (e.target.closest('button,select,input')) return;
      const dt = e.target.closest('[data-dvtienda]'); if (dt) { ir({ tienda: +dt.dataset.dvtienda, fclave: null }); return; }
      const dc = e.target.closest('[data-dvclave]'); if (dc) { ir({ fclave: dc.dataset.dvclave, tienda: null, lista: null }); return; }
      const dl = e.target.closest('[data-dvlista]'); if (dl && DVL[dl.dataset.dvlista]) { ir({ lista: DVL[dl.dataset.dvlista], tienda: null, fclave: null }); return; }
    });
    c.addEventListener('change', (e) => { const k = e.target.dataset.dv; if (k === 'meta') { const v = parseFloat(String(e.target.value).replace(',', '.')); if (v > 0) { try { localStorage.setItem('rz.wm.devMeta', JSON.stringify(v)); const pa = lsJ('ad_paramsDev', {}) || {}; pa.devMeta = v; localStorage.setItem('ad_paramsDev', JSON.stringify(pa)); } catch (_) {} } pintar(); return; } if (k && k !== 'tiendaQ') { DV[k] = k === 'sem' ? +e.target.value : e.target.value; pintar(); } });
    c.addEventListener('input', (e) => {
      if (e.target.dataset.dv !== 'tiendaQ') return;
      clearTimeout(enlazar.t); const v = e.target.value;
      enlazar.t = setTimeout(() => { DV.tiendaQ = v; DV.tienda = null; pintar(); const n = c.querySelector('[data-dv=tiendaQ]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 350);
    });
  }
  return { pintar() { enlazar(); pintar(); }, datos: devolDatos, dvSum, dvCtx, DV };
};
