/* Walmart Análisis · Desviaciones: Resumen semanal y Detalle de combinación (traídos de Desviaciones).
   Usa la misma lógica (core.js de Desviaciones, /apps/desviaciones/src/core.js) sobre los mismos datos:
   cada vez que Desviaciones carga o procesa sus reportes (FCST, Venta, Devoluciones, DSS/RTL, Instock,
   Fill Rate, Frecuencias, parámetros), deja una copia en su base del navegador (analisis-desviaciones ›
   snap) y aquí se analiza. Los cambios de OC manual y de Ajuste FCST se guardan en ad_borrador, la misma
   llave de Desviaciones, así que se ven en sus pestañas OC Manuales y Ajuste FCST.
   Tablas con tiendas: Tienda, Formato, Nombre, Canal, Item Nbr, Clave (regla general). */
window.DesvWM = function (api) {
  'use strict';
  const { esc } = api;
  const fmt = (n, d = 0) => (n == null || isNaN(n) ? '—' : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const pct = (n, d = 0) => (n == null || isNaN(n) ? '—' : fmt(n * 100, d) + '%');
  const ESTADO_TXT = { rojo: '● Rojo', amarillo: '▲ Amarillo', verde: '✓ Verde' };
  const S = { log: [], status: {}, frDir: null, paramTab: 'general', cmpFreq: [], itemsFuente: '', params: null, ocTab: '37', fcMot: null, trackOpen: null, ocEdits: {}, ocExtra: [], fcEdits: {}, solicitudes: [], track: [], dir: null, vista: 'resumen', filt: { canal: '', estado: '', motivo: [], vendedor: '', formato: '', clave: '', q: '', mant: false }, page: 1, detKey: null, detItem: '', snapAt: 0, A: null, data: null, chart: null };
  const el = () => document.getElementById('desvCont');
  const Core = () => window.Core;
  const fdate = (s) => { if (!s) return '—'; const d = Core().parseISO(s); return Core().DIA[d.getDay()] + ' ' + d.getDate() + '/' + ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'][d.getMonth()]; };
  const wkTxt = (L) => { const w = Core().weekByLabel(L, S.data.params.fyOverrides); return 'S' + String(L % 100).padStart(2, '0') + ' (' + w.start.getDate() + '/' + ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'][w.start.getMonth()] + ')'; };
  const canalDe = (c) => api.tienda(c.s).canal || (c.st === 33 ? 'CrossDock' : 'Directo');
  const borrador = () => { try { const d = JSON.parse(localStorage.getItem('ad_borrador') || '{}') || {}; return { ocEdits: d.ocEdits || {}, ocExtra: d.ocExtra || [], fcEdits: d.fcEdits || {} }; } catch (_) { return { ocEdits: {}, ocExtra: [], fcEdits: {} }; } };
  const guardarBorrador = (b) => { try { localStorage.setItem('ad_borrador', JSON.stringify(b)); } catch (_) {} };

  /* ---------- datos ---------- */
  function cargarCore() {
    if (window.Core && window.Core.analyze) return Promise.resolve();
    return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = '/apps/desviaciones/src/core.js'; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar la lógica de Desviaciones.')); document.head.appendChild(s); });
  }
  function leerKV(k) {
    return new Promise((ok) => {
      const r = indexedDB.open('analisis-desviaciones', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onerror = () => ok(null);
      r.onsuccess = () => { const db = r.result; try { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => { ok(q.result || null); db.close(); }; q.onerror = () => { ok(null); db.close(); }; } catch (_) { ok(null); } };
    });
  }
  function leerSnap() {
    return new Promise((ok) => {
      const r = indexedDB.open('analisis-desviaciones', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onerror = () => ok(null);
      r.onsuccess = () => { const db = r.result; try { const q = db.transaction('kv').objectStore('kv').get('snap'); q.onsuccess = () => { ok(q.result || null); db.close(); }; q.onerror = () => { ok(null); db.close(); }; } catch (_) { ok(null); } };
    });
  }
  /* Datos de tienda siempre del maestro (Walmart Análisis › Tiendas): nombre, formato, canal y status.
     Las inactivas quedan fuera de las combinaciones vigentes; su historia se conserva. */
  function conMaestro(data) {
    let W = null; try { W = JSON.parse(localStorage.getItem('rz.tiendasWM') || 'null'); } catch (_) {}
    if (!W && window.RZTiendas) W = window.RZTiendas.lista();
    if (!W || !data || !data.masters) return;
    const M = data.masters.stores = data.masters.stores || {};
    for (const [s, t] of Object.entries(W)) M[s] = Object.assign({}, M[s] || {}, { s: +s, canal: t.canal || '', type: +t.tipo || null, formato: t.formato || '', nombre: t.nombre || '', gln: t.gln || '', estado: t.estado || 'Activa' });
  }
  async function preparar() {
    await cargarCore();
    const snap = await leerSnap();
    if (!S.params) S.params = (snap && snap.data && snap.data.params) || Core().defaultParams();
    if (!snap || !snap.data) { S.A = null; return false; }
    if (snap.at !== S.snapAt) {
      S.snapAt = snap.at; S.data = snap.data; S.status = snap.status || {};
      conMaestro(S.data); S.A = Core().analyze(S.data);
      const frL = Object.keys(S.data.fr || {}).map(Number).sort((a, b) => b - a);
      S.frWeek = frL[0] || null; S.frSum = S.frWeek ? Core().frSummary(S.data.fr[S.frWeek], S.data.params) : null;
      S.params = S.data.params; S.solicitudes = snap.solicitudes || [];
      S.track = Core().trackOC(S.solicitudes, S.data.fr, S.params);
      S.ocCediDate = Core().ymd(Core().addDays(Core().parseISO(S.A.t0), S.params.general.cancelCedi));
      S.cmpFreq = Core().compareFrecuencias(S.data.masters.freq || {}, S.data.fr || {}, S.params, S.data.masters.stores || {});
      resumenCentro();
    }
    const B = borrador(); S.ocEdits = B.ocEdits; S.ocExtra = B.ocExtra; S.fcEdits = B.fcEdits;
    if (!S.dir) S.dir = await leerKV('dir');
    return true;
  }

  /* Resumen para la tarjeta de Walmart Análisis en el Centro (lo que mostraba la de Desviaciones). */
  function resumenCentro() {
    try {
      const A = S.A, G = S.params.general, all = A.combos;
      const frDe = (t) => { const x = (S.frSum || []).find((o) => o.t === t && o.cls === 'auto'); return x && x.ord ? x.rec / x.ord : null; };
      const rojos = all.filter((c) => c.estado === 'rojo'), amar = all.filter((c) => c.estado === 'amarillo');
      const lw = A.ventaWeeks[0]; let vt = 0, ft = 0; if (lw) for (const c of all) { const h = c.hist.find((x) => x.label === lw); if (h) { vt += h.pos; if (h.fcst != null) ft += h.fcst; } }
      const r = { semana: A.week, frSemana: S.frWeek, fill: [[37, 'Directas'], [33, 'CEDI']].map(([t, nombre]) => ({ nombre, valor: frDe(t), objetivo: G.frObj[t] / 100 })),
        rojo: rojos.length, amarillo: amar.length, ocU: rojos.reduce((a, c) => a + (c.lostPost || 0), 0),
        top: rojos.slice(0, 3).map((c) => ({ tienda: c.s, nombre: c.name || '', clave: c.clave, riesgo: c.lostPost || 0 })),
        ventaFcst: lw ? { semana: lw, venta: vt, fcst: ft || null } : null, at: new Date().toISOString() };
      localStorage.setItem('wm.desvResumen', JSON.stringify(r));
      if (api.onResumen) api.onResumen();
    } catch (_) {}
  }

  /* ---------- filtros ---------- */
  const uniq = (arr) => Array.from(new Set(arr.filter(Boolean))).sort();
  function filtered(sinMotivo) {
    if (!S.A) return [];
    const f = sinMotivo ? Object.assign({}, S.filt, { motivo: [] }) : S.filt, mots = new Set(f.motivo || []), q = f.q.trim().toLowerCase();
    return S.A.combos.filter((c) => (!f.canal || String(c.st) === f.canal) && (!f.vendedor || c.vendedor === f.vendedor) && (!f.formato || c.formato === f.formato)
      && (!f.clave || c.clave === f.clave) && (!f.estado || c.estado === f.estado) && (!mots.size || mots.has(c.motivo)) && (!f.mant || c.mant)
      && (!q || String(c.s).includes(q) || (c.name || '').toLowerCase().includes(q) || String(c.item).includes(q) || c.clave.toLowerCase().includes(q)));
  }
  function filterBar(sinMotivo) {
    const C = S.A.combos, f = S.filt;
    const sel = (k, lbl, opts, all) => `<label class="f">${lbl} <select data-filt="${k}"><option value="">${all}</option>${opts.map((o) => `<option value="${esc(o[0])}" ${String(f[k]) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></label>`;
    return `<div class="filters">
      ${sel('canal', 'Canal', [['37', 'Directas'], ['33', 'CEDI']], 'Todos')}
      ${sel('estado', 'Estado', [['rojo', 'Rojo'], ['amarillo', 'Amarillo'], ['verde', 'Verde']], 'Todos')}
      ${sinMotivo ? '' : selMot(uniq(C.map((c) => c.motivo)))}
      ${sel('vendedor', 'Vendedor', uniq(C.map((c) => c.vendedor)).map((m) => [m, m]), 'Todos')}
      ${sel('formato', 'Formato', uniq(C.map((c) => c.formato)).map((m) => [m, m]), 'Todos')}
      ${sel('clave', 'Clave', uniq(C.map((c) => c.clave)).map((m) => [m, m]), 'Todas')}
      <input type="search" data-filt="q" aria-label="Buscar tienda o item" placeholder="Buscar tienda o item…" value="${esc(f.q)}" style="min-width:190px">
      <label class="f"><input type="checkbox" data-filt="mant" ${f.mant ? 'checked' : ''}> Solo mantenimiento Walmart</label>
      ${Object.values(f).some((v) => (Array.isArray(v) ? v.length : v)) ? '<button class="btn sec" data-a="limpiar">Quitar filtros</button>' : ''}</div>`;
  }
  /* Motivo: selección múltiple (lista con casillas). */
  function selMot(opts) {
    const sel = new Set(S.filt.motivo || []), n = sel.size;
    const txt = !n ? 'Todos' : n === 1 ? [...sel][0] : n + ' motivos';
    return `<details class="msel" data-msel ${S.motOpen ? 'open' : ''}><summary class="f">Motivo <b>${esc(txt)}</b> ▾</summary><div class="mselL">
      ${opts.map((m) => `<label><input type="checkbox" data-mot="${esc(m)}" ${sel.has(m) ? 'checked' : ''}> ${esc(m)}</label>`).join('')}
      <div class="mselB"><button class="btn sec" data-a="motTodos">Todos</button><button class="btn sec" data-a="motNinguno">Quitar</button></div></div></details>`;
  }
  function chips() {
    const st = S.status || {}, A = S.A, ov = S.data.params.fyOverrides, out = [];
    const exp = Core().weekAdd(A.week, -1, ov);
    const lastV = st.venta && st.venta[st.venta.length - 1], lastD = st.dev && st.dev[st.dev.length - 1];
    out.push(`<span class="tag ${lastV === exp ? 'verde' : 'amarillo'}">${lastV === exp ? '✓' : '!'} Venta ${lastV || '—'}</span>`);
    out.push(`<span class="tag ${lastD === exp ? 'verde' : 'amarillo'}">${lastD === exp ? '✓' : '!'} Devoluciones ${lastD || '—'}</span>`);
    const fc = st.fcst && st.fcst.length ? new Date(st.fcst[st.fcst.length - 1]) : null, fcOk = fc && (Date.now() - fc) / 864e5 <= 8;
    out.push(`<span class="tag ${fcOk ? 'verde' : 'amarillo'}">${fcOk ? '✓' : '!'} FCST ${fc ? RZFmt.dia(fc) : '—'}</span>`);
    out.push(`<span class="tag ${S.frWeek ? 'verde' : 'amarillo'}">${S.frWeek ? '✓' : '!'} Fill Rate ${S.frWeek || '—'}</span>`);
    out.push(`<span class="tag ${st.dss ? 'verde' : 'amarillo'}">${st.dss ? '✓' : '!'} RTL ${st.dss ? RZFmt.dia(st.dss) : '—'}</span>`);
    return out.join('');
  }
  const TH_C = '<th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th><th>Item Nbr</th><th>Clave</th>';
  const tdC = (c) => `<td>${c.s}</td><td>${esc(c.formato || api.tienda(c.s).formato || '')}</td><td>${esc(c.name || api.tienda(c.s).nombre || '')}</td><td>${esc(canalDe(c))}</td><td>${c.item}</td><td><b>${esc(c.clave)}</b>${c.mant ? ' <span class="tag gray" title="Walmart reporta otro Item Type">mant.</span>' : ''}</td>`;

  /* ---------- Resumen semanal ---------- */
  function vResumen() {
    const A = S.A, all = A.combos, L = filtered(), G = S.data.params.general, ov = S.data.params.fyOverrides;
    const n = (e) => L.filter((c) => c.estado === e).length, tot = L.length || 1;
    const fr = (t) => { const x = (S.frSum || []).find((o) => o.t === t && o.cls === 'auto'); return x && x.ord ? x.rec / x.ord : null; };
    const frm = (t, cls) => { const x = (S.frSum || []).find((o) => o.t === t && o.cls === cls); return x && x.ord ? x.rec / x.ord : null; };
    const mot = {}; filtered(true).filter((c) => c.estado !== 'verde').forEach((c) => { mot[c.motivo] = (mot[c.motivo] || 0) + 1; });
    const motArr = Object.entries(mot).sort((a, b) => b[1] - a[1]), motMax = motArr.length ? motArr[0][1] : 1;
    const alert = L.filter((c) => c.estado !== 'verde');
    const per = 50, pages = Math.max(1, Math.ceil(alert.length / per)); S.page = Math.min(S.page, pages);
    const rows = alert.slice((S.page - 1) * per, S.page * per);
    const lw = A.ventaWeeks[0]; let vt = 0, ft = 0; if (lw) for (const c of all) { const h = c.hist.find((x) => x.label === lw); if (h) { vt += h.pos; if (h.fcst != null) ft += h.fcst; } }
    const evs = []; for (let i = 0; i < 8; i++) { const Lb = Core().weekAdd(A.week, i, ov); const u = Core().weekUplift(Lb, S.data.params.eventos, ov); if (u.pct > 0) evs.push([Lb, u]); }
    const mant = all.filter((c) => c.mant).length;
    const barra = (v, max, color) => `<div class="dvbar"><div style="width:${Math.round((v / (max || 1)) * 100)}%;background:${color || 'var(--tx3)'}"></div></div>`;
    return `<div class="card"><div class="fila" style="justify-content:space-between;align-items:flex-end"><div><div class="eyebrow">Semana Walmart ${A.week} · ${fdate(A.weekStart)} a ${fdate(A.weekEnd)} · inventario al ${fdate(A.t0)} · datos de Desviaciones del ${RZFmt.hora(S.snapAt)}</div><h2 class="dvH">Resumen semanal</h2></div>
      <div class="chips">${chips()}<button class="btn sec" data-act="refresh">Actualizar datos</button></div></div>
      ${filterBar()}
      <div class="kpis">
       <div class="kpi"><small>Combinaciones activas</small><b>${fmt(L.length)}</b><span>${fmt(L.filter((c) => c.st === 37).length)} Directas · ${fmt(L.filter((c) => c.st === 33).length)} CEDI</span></div>
       <div class="kpi" style="border-top:3px solid var(--rz-crit)"><small>● Rojo · requiere OC manual</small><b class="neg">${fmt(n('rojo'))}</b><span>${fmt(L.filter((c) => c.estado === 'rojo').reduce((a, c) => a + c.lostPost, 0))} u en riesgo después de la próxima entrega</span></div>
       <div class="kpi" style="border-top:3px solid var(--rz-warn)"><small>▲ Amarillo · revisar FCST</small><b class="cero">${fmt(n('amarillo'))}</b><span>${fmt(L.filter((c) => Object.keys(c.fcstSug).length).length)} con ajuste de FCST sugerido</span></div>
       <div class="kpi" style="border-top:3px solid var(--rz-ok)"><small>✓ Verde · en parámetros</small><b class="pos">${fmt(n('verde'))}</b><span>${pct(n('verde') / tot)} del total</span></div>
       <div class="kpi"><small>Fill rate ${S.frWeek || ''} · objetivo ${G.frObj[37]}%</small>
        ${[[37, 'Directas'], [33, 'CEDI']].map(([t, nm]) => { const v = fr(t), bad = v != null && v * 100 < G.frObj[t]; return `<div style="display:flex;justify-content:space-between;font-weight:600;margin-top:6px"><span>${nm}</span><span class="${bad ? 'neg' : ''}">${pct(v)}</span></div>${barra(v || 0, 1, bad ? 'var(--rz-crit)' : 'var(--rz-ok)')}`; }).join('')}
        <span>OC manuales solicitadas: Directas ${pct(frm(37, 'manualPropia'))} · CEDI ${pct(frm(33, 'manualPropia'))}</span><span>OC manuales Walmart: Directas ${pct(frm(37, 'manualWalmart'))} · CEDI ${pct(frm(33, 'manualWalmart'))}</span></div>
      </div></div>
    <div class="tres">
      <div class="card"><h2>Motivo de las alertas</h2><p class="muted" style="font-size:12px;margin:2px 0 0">Marca uno o varios motivos para ver su resumen.</p>${motArr.map(([m, v]) => { const on = (S.filt.motivo || []).includes(m); return `<div style="margin-top:10px"><label style="display:flex;justify-content:space-between;align-items:center;gap:8px;cursor:pointer"><span><input type="checkbox" data-mot="${esc(m)}" ${on ? 'checked' : ''}> ${on ? '<b>' + esc(m) + '</b>' : esc(m)}</span><b>${v}</b></label>${barra(v, motMax, on ? 'var(--rz-act-ind, var(--tx))' : null)}</div>`; }).join('') || '<p class="muted">Sin alertas</p>'}</div>
      <div class="card"><h2>Venta vs FCST · ${lw ? wkTxt(lw) : '—'}</h2><div style="display:grid;grid-template-columns:1fr auto;gap:6px;margin-top:10px"><span class="muted">Venta real</span><b>${fmt(vt)}</b><span class="muted">FCST de esa semana</span><b>${ft ? fmt(ft) : 'sin dato'}</b><span class="muted">Diferencia</span><b>${ft ? pct((vt - ft) / ft, 1) : '—'}</b></div><p class="muted" style="font-size:12px;margin:8px 0 0">Todas las combinaciones, sin filtros.</p></div>
      <div class="card"><h2>Próximos eventos</h2>${evs.length ? evs.map(([Lb, u]) => `<div style="display:flex;justify-content:space-between;margin-top:10px"><span>${wkTxt(Lb)} · ${esc(u.nombres.join(', '))}</span><b>+${Math.round(u.pct * 100)}%</b></div>`).join('') : '<p class="muted">Sin eventos en las próximas 8 semanas.</p>'}
      ${mant ? `<h2 style="margin-top:16px">Mantenimiento Walmart</h2><p class="sub" style="margin:4px 0">${mant} combinaciones con Item Type distinto al de la tienda.</p><a data-a="fmant" style="cursor:pointer;text-decoration:underline">Ver listado ›</a>` : ''}</div>
    </div>
    <div class="card"><div class="fila" style="justify-content:space-between"><h2>Prioridad · combinaciones con alerta</h2><span class="sub" style="margin:0">${fmt(alert.length)} alertas · ordenado por unidades en riesgo · toca una para ver su detalle</span></div>
      <div class="tbox"><table class="tb"><thead><tr><th>Estado</th>${TH_C}<th class="r">Demanda/sem</th><th class="r">FCST/sem</th><th class="r">Inv.</th><th>Quiebre</th><th class="r">U. en riesgo</th><th>Motivo</th></tr></thead>
      <tbody>${rows.map((c) => `<tr class="click" data-det="${esc(c.key)}"><td><span class="tag ${c.estado === 'rojo' ? 'rojo' : c.estado === 'amarillo' ? 'amarillo' : 'verde'}">${ESTADO_TXT[c.estado]}</span></td>${tdC(c)}<td class="r">${fmt(c.dem)}</td><td class="r">${fmt(c.fcst4)}</td><td class="r">${fmt(c.oh)}</td><td data-v="${c.quiebre || ''}">${c.quiebre ? fdate(c.quiebre) : '—'}</td><td class="r">${fmt(c.lost7)}</td><td>${esc(c.motivo)}</td></tr>`).join('') || '<tr><td colspan="13" class="muted">Sin alertas con estos filtros.</td></tr>'}</tbody></table></div>
      <div class="fila" style="justify-content:space-between;margin-top:8px"><span class="muted">Página ${S.page} de ${pages}</span><span class="chips"><button class="btn sec" data-a="pg" data-d="-1" ${S.page <= 1 ? 'disabled' : ''}>‹ Anterior</button><button class="btn sec" data-a="pg" data-d="1" ${S.page >= pages ? 'disabled' : ''}>Siguiente ›</button></span></div></div>`;
  }

  /* ---------- Detalle de combinación ---------- */
  function curDet() {
    let L = filtered();
    if (S.detItem) { const L2 = L.filter((x) => x.clave === S.detItem); L = L2.length ? L2 : S.A.combos.filter((x) => x.clave === S.detItem); }
    let c = S.A.combos.find((x) => x.key === S.detKey);
    if (!c || (S.detItem && c.clave !== S.detItem)) { c = L[0] || S.A.combos[0]; S.detKey = c && c.key; }
    return { c, L };
  }
  function vDetalle() {
    const { c, L } = curDet(); if (!c) return '<div class="card"><p class="muted">Sin combinaciones.</p></div>';
    const P = S.data.params, idx = L.findIndex((x) => x.key === c.key), it = P.items[c.clave] || {};
    const diasTxt = c.st === 33 ? 'CEDI lun a sáb' : 'Entregas ' + c.dias.map((v, d) => (v ? Core().DIA[d] : null)).filter(Boolean).join(' · ') + (c.sinFrec ? ' (sin frecuencia, valor por defecto)' : '');
    const B = borrador(), ed = B.ocEdits[c.key] || {};
    const inOC = c.estado === 'rojo' ? ed.incl !== false : !!B.ocExtra.find((x) => x.key === c.key);
    const proj = c.proj.slice(0, 14);
    const projRow = (lbl, f) => `<tr><td>${lbl}</td>${proj.map((p) => f(p)).join('')}</tr>`;
    const claves = [...new Set(S.A.combos.map((x) => x.clave))].sort();
    const tagE = c.estado === 'rojo' ? 'rojo' : c.estado === 'amarillo' ? 'amarillo' : 'verde';
    return `<div class="card"><div class="eyebrow"><a data-a="resumen">Resumen semanal</a> › Detalle de combinación ${idx >= 0 ? '· ' + (idx + 1) + ' de ' + L.length + (S.detItem ? ' tiendas con ' + esc(S.detItem) : '') : ''}</div>
      <div class="fila" style="margin:8px 0">
       <span class="tag ${tagE}" style="font-size:13px;padding:5px 12px">${ESTADO_TXT[c.estado]}${c.quiebre ? ' · quiebre ' + fdate(c.quiebre) : ''}</span>
       <button class="btn sec" data-a="nav" data-d="-1" ${idx <= 0 ? 'disabled' : ''}>‹</button><button class="btn sec" data-a="nav" data-d="1" ${idx < 0 || idx >= L.length - 1 ? 'disabled' : ''}>›</button>
       <label class="muted">Item <select data-sel="detItem"><option value="">Todos</option>${claves.map((k) => `<option ${S.detItem === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
       <label class="muted">${S.detItem ? 'Tienda' : 'Combinación'} <select data-sel="goto" style="max-width:360px">${L.slice(0, 800).map((x) => `<option value="${esc(x.key)}" ${x.key === c.key ? 'selected' : ''}>${x.s} ${esc(x.name)}${S.detItem ? '' : ' · ' + esc(x.clave)}</option>`).join('')}</select></label>
      </div>
      <div class="tbox" style="margin-top:6px"><table class="tb"><thead><tr>${TH_C}<th>Descripción</th><th>Vendedor</th><th>Entregas</th></tr></thead><tbody><tr>${tdC(c)}<td>${esc(c.desc || '')}</td><td>${esc(c.vendedor || '')}</td><td>${esc(diasTxt)}${c.mant ? ' · Walmart reporta item ' + esc(c.dssItems.join(', ')) : ''}</td></tr></tbody></table></div></div>
    <div class="dos" style="grid-template-columns:3fr 1fr">
      <div class="card"><div class="fila" style="justify-content:space-between"><h2>Venta real vs FCST · historia y próximas semanas</h2><span class="sub" style="margin:0">Barras: venta · Línea: FCST Walmart · Punteada: demanda estimada (con eventos)</span></div>
        <div style="position:relative;height:300px;margin-top:10px"><canvas id="desvChart" role="img" aria-label="Venta semanal, forecast de Walmart y demanda estimada"></canvas></div></div>
      <div class="card"><h2>Datos de la combinación</h2><dl class="kv">
        <dt>Demanda estimada/sem</dt><dd>${fmt(c.dem, 1)} u</dd><dt>Fuente</dt><dd style="font-weight:400">${esc(c.demFuente)}</dd>
        <dt>FCST prom. próximas 4 sem</dt><dd>${fmt(c.fcst4, 1)} u</dd>
        <dt>Demanda vs FCST</dt><dd class="${c.sesgo ? 'neg' : ''}">${c.fcst4 ? pct((c.dem - c.fcst4) / c.fcst4) : '—'}</dd>
        <dt>Inventario en tienda</dt><dd>${fmt(c.oh)} u</dd><dt>Tránsito · bodega · en orden</dt><dd>${fmt(c.it)} · ${fmt(c.iw)} · ${fmt(c.oo)}</dd>
        <dt>Cobertura</dt><dd>${c.cov == null ? '—' : fmt(c.cov, 1) + ' días'}</dd>
        <dt>Fill rate 4 sem (auto)</dt><dd>${pct(c.frA)}</dd><dt>Fill rate OC manuales</dt><dd>${pct(c.frM)}</dd>
        <dt>Devolución 4 sem</dt><dd>${fmt(c.dev4)} u · ${pct(c.devPct)}</dd>
        <dt>Días con venta 0 · última sem</dt><dd>${c.zeroDays} de 7</dd>
        <dt>Vida útil</dt><dd>${it.vida || P.general.vidaUtil} días</dd></dl>
        <p class="sub" style="margin-top:12px"><b>Motivo:</b> ${esc(c.motivo || 'Sin alerta')}${c.sesgoTxt ? ' · ' + esc(c.sesgoTxt) : ''}${c.devAlta ? ' · devolución alta' : ''}</p></div>
    </div>
    <div class="card"><div class="fila" style="justify-content:space-between"><h2>Proyección diaria de inventario</h2><span class="sub" style="margin:0">Venta esperada con el patrón por día · reposición de Walmart según su FCST × fill rate · subrayado: día en que llegaría una OC manual</span></div>
      <div class="tbox"><table class="tb" data-rz-no><thead><tr><th>Concepto</th>${proj.map((p) => `<th class="r">${fdate(p.date)}</th>`).join('')}</tr></thead><tbody>
      ${projRow('Inventario inicial', (p) => `<td class="r">${fmt(p.ini)}</td>`)}
      ${projRow('Entrega esperada', (p) => `<td class="r" style="${p.oc ? 'box-shadow:inset 0 -3px 0 var(--rz-warn)' : ''}">${p.del ? fmt(p.del) : '—'}</td>`)}
      ${projRow('Venta esperada', (p) => `<td class="r">${fmt(p.dem, 1)}</td>`)}
      ${projRow('<b>Inventario final</b>', (p) => `<td class="r ${p.fin <= 0 && p.dem > 0 ? 'neg' : ''}"><b>${fmt(p.fin)}</b></td>`)}
      ${projRow('Venta en riesgo', (p) => `<td class="r">${p.lost >= 0.5 ? fmt(p.lost, 1) : '—'}</td>`)}
      </tbody></table></div>
      <div class="chips" style="margin-top:12px">
       <button class="btn ${inOC ? 'sec' : ''}" data-a="ocToggle" data-k="${esc(c.key)}">${inOC ? 'Quitar de OC manual' : 'Agregar a OC manual'}${c.estado === 'rojo' || inOC ? ` · ${fmt(ed.qty != null ? ed.qty : c.ocQty || Math.ceil(c.demD * 3))} u · cancel ${fdate(ed.cancel || c.ocCancel || c.ocDate)}` : ''}</button>
       ${Object.keys(c.fcstSug).length ? `<button class="btn sec" data-a="fcToggle" data-k="${esc(c.key)}">${(B.fcEdits[c.key] || {}).incl === false ? 'Incluir en' : 'Quitar de'} ajuste FCST · ${fmt(c.fcst4)} → ${fmt(c.dem)} u/sem</button>` : ''}
       <span class="muted" style="font-size:12px">Las OC manuales se exportan en «OC Manuales» y el ajuste en «Ajuste FCST».</span>
      </div></div>`;
  }
  function drawChart() {
    const { c } = curDet(); const e = document.getElementById('desvChart'); if (!c || !e || typeof Chart === 'undefined') return;
    if (S.chart) { try { S.chart.destroy(); } catch (_) {} S.chart = null; }
    const H = c.hist, F = S.A.fcstWeeks.slice(0, 6);
    const labels = H.map((h) => 'S' + String(h.label % 100).padStart(2, '0')).concat(F.map((L) => 'S' + String(L % 100).padStart(2, '0') + (L === S.A.week ? ' hoy' : '')));
    const nH = H.length, up = Object.fromEntries(c.uplifts.map((u) => [u.L, u.pct]));
    const cs = getComputedStyle(document.documentElement), tx = (cs.getPropertyValue('--rz-tx2') || '#9CA3AF').trim(), grid = (cs.getPropertyValue('--rz-card-borde') || '#262A32').trim(), fuerte = (cs.getPropertyValue('--rz-tx') || '#E5E7EB').trim();
    Chart.defaults.color = tx; Chart.defaults.borderColor = grid;
    S.chart = new Chart(e, {
      data: { labels, datasets: [
        { type: 'bar', label: 'Venta real', data: H.map((h) => h.pos).concat(F.map(() => null)), backgroundColor: '#9AA7B8', borderRadius: 3, order: 3 },
        { type: 'line', label: 'FCST Walmart', data: H.map((h) => h.fcst).concat(F.map((L) => c.fcstW[L])), borderColor: fuerte, backgroundColor: fuerte, borderWidth: 2.5, pointRadius: 3, spanGaps: true, order: 1 },
        { type: 'line', label: 'Demanda estimada', data: H.map((h, i) => (i === nH - 1 ? h.pos : null)).concat(F.map((L) => Math.round(c.dem * (1 + (up[L] || 0))))), borderColor: '#D98A00', backgroundColor: '#D98A00', borderDash: [6, 5], borderWidth: 2.5, pointRadius: 2, spanGaps: true, order: 2 }] },
      options: { maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 12 } } }, tooltip: { callbacks: { label: (x) => x.dataset.label + ': ' + fmt(x.parsed.y, 1) } } },
        scales: { y: { beginAtZero: true, grid: { color: grid }, ticks: { font: { size: 11 } } }, x: { grid: { display: false }, ticks: { font: { size: 11 } } } } },
    });
  }

  /* ---------- OC Manuales, Ajuste FCST, OC Walmart (desv-oc.js, generado del código de Desviaciones) ---------- */
  let OCM = null;
  const msg = (t, err) => {
    const m = document.getElementById('desvMsg'); if (m) { m.textContent = t || ''; m.classList.toggle('err', !!err); }
    /* También flotante abajo: el renglón de mensajes queda arriba y no se veía con la tabla bajada (p. ej. «Guardado en…» o un error al exportar). */
    let f = document.getElementById('desvToast');
    if (!f) { f = document.createElement('div'); f.id = 'desvToast'; f.setAttribute('role', 'status'); f.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:9999;max-width:min(720px,92vw);padding:11px 16px;border-radius:10px;font-size:14px;box-shadow:0 10px 30px rgba(0,0,0,.35);display:none'; document.body.appendChild(f); }
    clearTimeout(f._t);
    if (!t || /^Procesando|^Armando/.test(t) && !err) { if (!t) { f.style.display = 'none'; return; } }
    f.textContent = t; f.style.display = 'block';
    f.style.background = err ? '#7f1d1d' : 'var(--s2, #1f2937)'; f.style.color = err ? '#fff' : 'var(--tx, #fff)'; f.style.border = '1px solid ' + (err ? '#ef4444' : 'var(--line2, #374151)');
    f._t = setTimeout(() => { f.style.display = 'none'; }, err ? 12000 : 7000);
  };
  const ocm = () => OCM || (OCM = window.DesvOC({ S, api, esc, fmt, pct, fdate, wkTxt, filtered, filterBar: (sinMotivo) => filterBar(sinMotivo), canalDe,
    render: () => pintar(), toast: (t) => msg(t), busy: (on, t) => msg(on ? t || 'Procesando…' : ''),
    preciosWM: () => { try { return JSON.parse(localStorage.getItem('rz.preciosWM') || 'null'); } catch (_) { return null; } } }));
  const cargarJS = (src, glob) => (window[glob] ? Promise.resolve() : new Promise((ok, mal) => { const x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = () => mal(new Error('No se pudo cargar ' + src)); document.head.appendChild(x); }));
  /* Catálogo FCST de Walmart (desv-fcst.js): compara, grafica y arma el FCST sugerido en su formato. */
  let CFM = null;
  const cfm = () => CFM || (CFM = window.DesvFcstWM({ S, esc, fmt, wkTxt, api, cargarJS, render: () => pintar(), toast: (t) => msg(t), busy: (on, t) => msg(on ? t || 'Procesando…' : '') }));
  /* Para guardar en la carpeta del proyecto de Desviaciones (OC Manuales/Solicitudes, Ajuste FCST/Solicitudes). */
  async function permisoCarpeta() {
    if (!S.dir) S.dir = await leerKV('dir');
    if (!S.dir) throw new Error('Desviaciones todavía no tiene su carpeta del proyecto: conéctala en «Carga de datos».');
    let p = await S.dir.queryPermission({ mode: 'readwrite' }); if (p !== 'granted') p = await S.dir.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') throw new Error('Sin permiso para escribir en la carpeta del proyecto de Desviaciones.');
  }
  async function exportar(fn) {
    try { await cargarJS('exceljs.min.js', 'ExcelJS'); await cargarJS('/apps/desviaciones/src/plantilla-wm.js?v=27', 'PlantillaWM'); if (!/^ow/.test(fn)) await permisoCarpeta(); msg('Armando el archivo…'); await ocm()[fn](); }
    catch (e) { msg('No se pudo: ' + (e.message || e), true); }
  }

  /* ---------- Carga de datos y Parámetros (desv-carga.js, generado del código de Desviaciones) ---------- */
  let CAR = null;
  /* Igual que Desviaciones al analizar: deja la copia (snap) que usan estas pestañas. */
  async function analizar() {
    if (!S.data) return;
    S.data.params = S.params;
    conMaestro(S.data); S.A = Core().analyze(S.data);
    const frL = Object.keys(S.data.fr || {}).map(Number).sort((a, b) => b - a);
    S.frWeek = frL[0] || null; S.frSum = S.frWeek ? Core().frSummary(S.data.fr[S.frWeek], S.params) : null;
    S.cmpFreq = Core().compareFrecuencias(S.data.masters.freq || {}, S.data.fr || {}, S.params, S.data.masters.stores || {});
    resumenCentro();
    S.track = Core().trackOC(S.solicitudes, S.data.fr, S.params);
    S.ocCediDate = Core().ymd(Core().addDays(Core().parseISO(S.A.t0), S.params.general.cancelCedi));
    try { localStorage.setItem('ad_paramsDev', JSON.stringify({ devMeta: S.params.general.devMeta, devDiasObj: S.params.general.devDiasObj })); } catch (_) {}
    const at = Date.now();
    try { await car().idb.set('snap', { data: S.data, solicitudes: S.solicitudes, status: S.status, at }); S.snapAt = at; } catch (_) {}
  }
  const car = () => CAR || (CAR = window.DesvCarga({ S, api, esc, fmt, pct, analizar, render: () => pintar(), toast: (t) => msg(t), busy: (on, t) => msg(on ? t || 'Procesando…' : '') }));
  /* Al abrir la pestaña: si ya hay permiso sobre la carpeta del proyecto, se leen los reportes nuevos (como hacía Desviaciones al abrir). */
  async function arranque() {
    if (S.arrancado) return; S.arrancado = true;
    try {
      S.dir = S.dir || await car().idb.get('dir'); S.frDir = await car().idb.get('frDir');
      if (S.dir && (await S.dir.queryPermission({ mode: 'readwrite' })) === 'granted') { await car().actualizar(false); }
    } catch (_) {}
  }

  /* ---------- pintar ---------- */
  function subnav() {
    const b = (v, t) => `<button class="btn ${S.vista === v ? '' : 'sec'}" data-a="vista" data-v="${v}">${t}</button>`;
    return `<div class="fila" style="margin-bottom:12px">${b('resumen', 'Resumen semanal')}${b('detalle', 'Detalle combinación')}${b('oc', 'OC Manuales')}${b('fcst', 'Ajuste FCST')}${b('catfc', 'Catálogo FCST')}${b('ocwm', 'OC Walmart')}${b('carga', 'Carga de datos')}${b('param', 'Parámetros')}</div><p class="msg" id="desvMsg"></p>`;
  }
  async function pintar() {
    const root = document.getElementById('v-desv'); if (!root) return;
    if (!root.dataset.ok) {
      root.dataset.ok = '1';
      root.innerHTML = `<div id="desvNav"></div><div id="desvCont"></div>`;
      enlazar(root);
      setTimeout(arranque, 50);
    }
    document.getElementById('desvNav').innerHTML = subnav();
    const cont = el();
    let ok = false;
    try { ok = await preparar(); } catch (e) { cont.innerHTML = `<div class="card"><p class="neg">${esc(e.message)}</p></div>`; return; }
    if (S.vista === 'carga' || S.vista === 'param') { cont.innerHTML = '<div class="dvx">' + (S.vista === 'carga' ? car().vCarga() : car().vParam()) + '</div>'; return; }
    if (!ok) { cont.innerHTML = `<div class="card"><h2>Falta conectar las carpetas</h2><p class="sub">Desviaciones lee los reportes de Retail Link (FCST, Venta Semanal, Devoluciones, RTL, Instock) de la carpeta «IA Analisis Desviaciones» y el Fill Rate de «DataBase\\Fill Rate\\Por Combinacion».</p><button class="btn" data-a="vista" data-v="carga">Ir a Carga de datos</button></div>`; return; }
    const V = { detalle: vDetalle, oc: () => ocm().vOC(), fcst: () => ocm().vFcst(), ocwm: () => ocm().vOCwm(), catfc: () => cfm().vista() }[S.vista] || vResumen;
    cont.innerHTML = '<div class="dvx">' + V() + '</div>';
    if (S.vista === 'detalle') drawChart();
  }
  /* Redibuja dejando la página y las tablas con scroll donde estaban. */
  async function pintarQuieto(root) {
    const y = window.scrollY, cajas = Array.from(root.querySelectorAll('*')).filter((x) => x.scrollTop > 0).map((x) => [x.className, x.scrollTop]);
    await pintar();
    const nuevas = Array.from(root.querySelectorAll('*'));
    cajas.forEach(([cl, st]) => { const x = nuevas.find((n) => n.className === cl && n.scrollHeight > n.clientHeight); if (x) x.scrollTop = st; });
    window.scrollTo(0, y);
  }
  function enlazar(root) {
    root.addEventListener('toggle', (e) => { if (e.target.matches && e.target.matches('[data-msel]')) S.motOpen = e.target.open; }, true);
    document.addEventListener('click', (e) => { if (!e.target.isConnected) return; const d = root.querySelector('[data-msel][open]'); if (d && !d.contains(e.target)) { d.open = false; S.motOpen = false; } });
    root.addEventListener('click', (e) => {
      const cf = e.target.closest('[data-cftab],[data-cfa],[data-cfpng]'); if (cf) { cfm().clic(cf, e); return; }
      const a = e.target.closest('[data-a]');
      if (a) {
        const ac = a.dataset.a;
        if (ac === 'vista') { S.vista = a.dataset.v; pintar(); return; }
        if (ac === 'app') { S.vista = 'carga'; pintar(); return; }
        if (ac === 'resumen') { S.vista = 'resumen'; pintar(); return; }
        if (ac === 'limpiar') { Object.assign(S.filt, { canal: '', estado: '', motivo: [], vendedor: '', formato: '', clave: '', q: '', mant: false }); S.page = 1; pintar(); return; }
        if (ac === 'pg') { S.page += +a.dataset.d; pintar(); return; }
        if (ac === 'fmot') { S.filt.motivo = [a.dataset.m]; S.page = 1; pintar(); return; }
        if (ac === 'motTodos' || ac === 'motNinguno') { e.preventDefault(); S.motOpen = true; S.filt.motivo = ac === 'motTodos' ? uniq(S.A.combos.map((c) => c.motivo)) : []; S.page = 1; pintar(); return; }
        if (ac === 'fmant') { S.filt.mant = true; S.filt.estado = ''; S.page = 1; pintar(); return; }
        if (ac === 'nav') { const { c, L } = curDet(); const i = L.findIndex((x) => x.key === c.key) + +a.dataset.d; if (L[i]) { S.detKey = L[i].key; pintar(); } return; }
        if (ac === 'ocToggle') { const k = a.dataset.k, c = S.A.combos.find((x) => x.key === k), B = borrador();
          if (c.estado === 'rojo') { const e2 = B.ocEdits[k] || (B.ocEdits[k] = {}); e2.incl = e2.incl === false; }
          else { const i = B.ocExtra.findIndex((x) => x.key === k); if (i >= 0) B.ocExtra.splice(i, 1); else B.ocExtra.push({ key: k }); }
          guardarBorrador(B); pintar(); return; }
        if (ac === 'fcToggle') { const k = a.dataset.k, B = borrador(), e2 = B.fcEdits[k] || (B.fcEdits[k] = {}); e2.incl = e2.incl === false; guardarBorrador(B); pintar(); return; }
      }
      if (S.vista === 'ocwm') {
        const ot = e.target.closest('[data-owtienda]'); if (ot && !e.target.closest('button,select,input,[data-det]')) { S.ow.tienda = +ot.dataset.owtienda; pintar(); window.scrollTo(0, 0); return; }
        const oc = e.target.closest('[data-owclave]'); if (oc) { S.ow.clave = oc.dataset.owclave; pintar(); return; }
        const op = e.target.closest('[data-owtipo]'); if (op) { S.ow.tipo = op.dataset.owtipo; pintar(); return; }
        const ok = e.target.closest('[data-owkpi]'); if (ok) { S.ow.kpi = ok.dataset.owkpi; S.ow.kpiPor = null; S.ow.tienda = null; pintar(); const sec = document.getElementById('owKpiSec'); if (sec) sec.scrollIntoView({ block: 'start' }); return; }
        const opr = e.target.closest('[data-owpor]'); if (opr) { S.ow.kpiPor = opr.dataset.owpor; pintar(); return; }
      }
      const tk = e.target.closest('[data-track]'); if (tk) { S.trackOpen = S.trackOpen === tk.dataset.track ? null : tk.dataset.track; pintar(); return; }
      const tb = e.target.closest('[data-octab]'); if (tb) { S.ocTab = tb.dataset.octab; pintar(); return; }
      const pt = e.target.closest('[data-ptab]'); if (pt) { S.paramTab = pt.dataset.ptab; pintar(); return; }
      const da = e.target.closest('[data-act]');
      if (da && da.tagName !== 'SELECT' && da.tagName !== 'INPUT') {
        const act = da.dataset.act;
        if (act === 'ocReset') { if (confirm('¿Quitar todos los cambios manuales de las OC?')) { S.ocEdits = {}; S.ocExtra = []; ocm().saveDraft(); pintar(); } return; }
        if (act === 'ocExport') { exportar('exportOC'); return; }
        if (act === 'ocManAdd') { const n = ocm().aplicarManual(root); msg(n ? n + ' líneas en la OC' : 'Escribe al menos una cantidad'); pintarQuieto(root); return; }
        if (act === 'ocSoloMan') { const n = ocm().soloManual(); msg(n + ' líneas sugeridas desmarcadas'); pintarQuieto(root); return; }
        if (act === 'fcExport') { exportar('exportFcst'); return; }
        if (act === 'fcExportWM') { exportar('exportFcstWM'); return; }
        if (act === 'fcMotAll') { S.fcMot = null; pintar(); return; }
        if (act === 'fcMotNone') { S.fcMot = []; pintar(); return; }
        if (act === 'owVolver') { S.ow.tienda = null; pintar(); return; }
        if (act === 'owKpiFuera') { S.ow.kpi = null; S.ow.kpiPor = null; pintar(); return; }
        if (act === 'owLeer' || act === 'owPermiso') { ocm().owLeer(true); return; }
        if (act === 'owExcel') { exportar('owExcel'); return; }
        if (act === 'owKpiExcel') { exportar('owKpiExcel'); return; }
        const C = car();
        const corre = async (f) => { try { await f(); } catch (er) { msg('Error: ' + (er.message || er), true); } };
        if (act === 'connect') { corre(() => C.connectProject()); return; }
        if (act === 'connectFr') { corre(() => C.connectFr()); return; }
        if (act === 'reopen') { corre(() => C.reopen()); return; }
        if (act === 'refresh') { corre(() => C.actualizar(false)); return; }
        if (act === 'reprocess') { if (confirm('¿Volver a leer todos los archivos de las carpetas? La historia guardada se conserva.')) corre(() => C.actualizar(true)); return; }
        if (act === 'histImportar') { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.xlsm'; inp.multiple = true; inp.onchange = () => { if (inp.files.length) corre(() => C.importarHistoria([...inp.files])); }; inp.click(); return; }
        if (act === 'saveParams') { corre(() => C.saveParams(false)); return; }
        if (act === 'addItem') { const k = (prompt('Clave del nuevo item (ej. 5HM4):') || '').trim().toUpperCase(); if (!k) return; if (S.params.items[k]) { msg('Esa clave ya existe'); return; } S.params.items[k] = { clave: k, cid: null, ean: '', desc: '', itemD: null, itemC: null, seqC: null, codigoOC: k.replace(/^\d+(?=[A-Z])/, ''), descOC: '', vida: null, vnpk: 1, activo: true }; pintar(); return; }
        if (act === 'delItem') { if (confirm('¿Eliminar la clave ' + da.dataset.k + '? Sus combinaciones dejarán de analizarse.')) { delete S.params.items[da.dataset.k]; pintar(); } return; }
        if (act === 'addEv') { S.params.eventos.push({ id: 'ev' + Date.now(), nombre: 'Nuevo evento', tipo: 'fecha', mes: 1, dia: 1, pct: 10, activo: true }); pintar(); return; }
        if (act === 'delEv') { S.params.eventos.splice(+da.dataset.i, 1); pintar(); return; }
      }
      const det = e.target.closest('[data-det]');
      if (det && !e.target.closest('button,select,input')) { S.detKey = det.dataset.det; S.vista = 'detalle'; pintar(); window.scrollTo(0, 0); }
    });
    root.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.ocmanT != null) { (S.ocMan || (S.ocMan = {}))[t.dataset.ocmanT] = t.value.trim().replace(/\s.*$/, ''); pintarQuieto(root).then(() => { const q = root.querySelector('input[data-ocman-q]'); if (q) { q.focus(); q.select(); } }); return; }
      if (t.matches('[data-cfcat],[data-cfp]') && cfm().cambio(t)) return;
      if (t.dataset.mot != null) { const m = t.dataset.mot, cur = new Set(S.filt.motivo || []); if (t.checked) cur.add(m); else cur.delete(m); S.filt.motivo = [...cur]; S.motOpen = !!t.closest('[data-msel]'); S.page = 1; pintar(); return; }
      if (t.dataset.filt && t.dataset.filt !== 'q') { S.filt[t.dataset.filt] = t.type === 'checkbox' ? t.checked : t.value; S.page = 1; pintar(); return; }
      if (t.dataset.sel === 'detItem') { S.detItem = t.value; S.detKey = null; pintar(); return; }
      if (t.dataset.sel === 'goto') { S.detKey = t.value; pintar(); return; }
      const save = () => ocm().saveDraft();
      if (t.dataset.p) {
        let val = t.type === 'checkbox' ? t.checked : t.value;
        if (!t.dataset.txt && t.type !== 'checkbox') val = t.value === '' ? null : +t.value;
        if (t.tagName === 'SELECT' && !t.dataset.txt) val = t.value === '' ? null : +t.value;
        if (t.dataset.hex) val = String(val).replace('#', '').toUpperCase();
        if (t.dataset.p.startsWith('fyOverrides.') && !val) { delete S.params.fyOverrides[t.dataset.p.split('.')[1]]; return; }
        car().setPath(S.params, t.dataset.p, val);
        if (t.dataset.p.startsWith('formato.')) pintar();
        return;
      }
      if (t.dataset.ow) { S.ow[t.dataset.ow] = t.value; if (S.ow.desde > S.ow.hasta) { const x = S.ow.desde; S.ow.desde = S.ow.hasta; S.ow.hasta = x; } pintar(); return; }
      if (t.dataset.act === 'cediDate') { S.ocCediDate = t.value; pintar(); return; }
      if (t.dataset.ocIncl) { const k = t.dataset.ocIncl, c = ocm().comboOC(k); if (!c) return; if (c.estado === 'rojo') (S.ocEdits[k] || (S.ocEdits[k] = {})).incl = t.checked; else if (!t.checked) S.ocExtra = S.ocExtra.filter((x) => x.key !== k); save(); pintar(); return; }
      if (t.dataset.ocQty) { (S.ocEdits[t.dataset.ocQty] || (S.ocEdits[t.dataset.ocQty] = {})).qty = Math.max(0, +t.value || 0); save(); pintar(); return; }
      if (t.dataset.ocCancel) { (S.ocEdits[t.dataset.ocCancel] || (S.ocEdits[t.dataset.ocCancel] = {})).cancel = t.value; save(); return; }
      if (t.dataset.fcMot != null) {
        const all = Array.from(new Set(ocm().fcLines().map((l) => l.c.motivo)));
        let cur = S.fcMot ? S.fcMot.slice() : all.slice(); const m = t.dataset.fcMot;
        cur = t.checked ? Array.from(new Set(cur.concat(m))) : cur.filter((x) => x !== m);
        S.fcMot = all.every((x) => cur.includes(x)) ? null : cur; pintar(); return;
      }
      if (t.dataset.fcIncl) { (S.fcEdits[t.dataset.fcIncl] || (S.fcEdits[t.dataset.fcIncl] = {})).incl = t.checked; save(); pintar(); return; }
      if (t.dataset.fcBase) { (S.fcEdits[t.dataset.fcBase] || (S.fcEdits[t.dataset.fcBase] = {})).base = Math.max(0, +t.value || 0); save(); pintar(); }
    });
    /* OC Manuales, como el sugerido de Entregas a CEDI: Enter o Tab bajan a la cantidad de la fila de abajo
       (con Shift suben) y las flechas ↑ ↓ suman o restan una unidad. Se redibuja sin perder el foco ni el scroll. */
    root.addEventListener('keydown', async (e) => {
      const t = e.target;
      if (t.dataset && t.dataset.ocmanQ != null && (e.key === 'Enter')) {   // captura manual: Enter baja al siguiente item
        e.preventDefault(); const qs = Array.from(root.querySelectorAll('input[data-ocman-q]')), n = qs[qs.indexOf(t) + (e.shiftKey ? -1 : 1)];
        if (n) { n.focus(); n.select(); } else { const b = root.querySelector('[data-act="ocManAdd"]'); if (b) b.focus(); }
        return;
      }
      if (t.dataset && t.dataset.ocmanT != null && e.key === 'Enter') { e.preventDefault(); t.dispatchEvent(new Event('change', { bubbles: true })); return; }
      if (!t.dataset || !t.dataset.ocQty) return;
      const k = e.key; if (!['Enter', 'Tab', 'ArrowUp', 'ArrowDown'].includes(k)) return;
      e.preventDefault();
      const qs = Array.from(root.querySelectorAll('input[data-oc-qty]')), i = qs.indexOf(t);
      let v = Math.max(0, Math.round(+t.value || 0)), destino = t.dataset.ocQty, mover = false;
      if (k === 'ArrowUp') v += 1; else if (k === 'ArrowDown') v = Math.max(0, v - 1);
      else { const n = qs[i + (e.shiftKey ? -1 : 1)]; if (n) { destino = n.dataset.ocQty; mover = true; } }
      if (String(v) !== t.defaultValue) {
        (S.ocEdits[t.dataset.ocQty] || (S.ocEdits[t.dataset.ocQty] = {})).qty = v; ocm().saveDraft();
        await pintarQuieto(root);
      }
      const d = root.querySelector(`input[data-oc-qty="${CSS.escape(destino)}"]`);
      if (d) { d.focus({ preventScroll: !mover }); if (mover) d.scrollIntoView({ block: 'nearest' }); d.select(); }
    });
    root.addEventListener('input', (e) => {
      if (e.target.dataset.filt !== 'q') return;
      clearTimeout(enlazar.t); const v = e.target.value;
      enlazar.t = setTimeout(async () => { S.filt.q = v; S.page = 1; await pintar(); const n = root.querySelector('[data-filt=q]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 350);
    });
  }
  /* Al abrir Walmart Análisis, en segundo plano: lee los reportes nuevos (si ya hay permiso) y deja el resumen. */
  async function fondo() { try { if (await preparar()) resumenCentro(); await arranque(); } catch (_) {} }
  /* Para Reportes: el análisis vigente y las líneas de Ajuste FCST (con lo que se marcó en el borrador). */
  async function datos() {
    if (!(await preparar()) || !S.A) return null;
    const B = borrador(); S.fcEdits = B.fcEdits || {};
    let fc = []; try { fc = ocm().fcLines(); } catch (_) {}
    return { A: S.A, fc, canalDe };
  }
  return { pintar, fondo, datos };
};
