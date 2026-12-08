/* Fill Rate de OC Walmart a tienda (entrega directa, tipo 0037). Traído tal cual de Resumen Rutas.
   Pedido: las OC que Documentos del Centro lee de los PDF (Crudos/OC Walmart D/oc_AAAA-MM.json
   y localStorage rz.ocWM.D). Despachado: las líneas de los crudos diarios con ese número en
   «Orden Compra» (Crudos/Despachos diarios/AAAA-MM).
   La fecha de la OC que manda es la de cancelación: es la fecha máxima de entrega.
   Fill Rate = unidades despachadas hasta lo pedido ÷ unidades pedidas, por clave.
   Usa el core de Resumen Rutas (leerLibro, fechaCorta), que se toma al cargar esta página. */
(function () {
  'use strict';
  const C = window.Core;   // core de Resumen Rutas (cargado justo antes que este archivo)
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = (v) => Math.round(v || 0).toLocaleString('en-US');
  const pc = (v) => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(1) + '%';
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const p2 = (n) => String(n).padStart(2, '0');
  const isoDe = (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const hoy = () => isoDe(new Date());
  const fc = (d) => (C && C.fechaCorta ? C.fechaCorta(d) : d);
  const meses = (a, b) => { const out = []; let [y, m] = a.split('-').map(Number); const [y2, m2] = b.split('-').map(Number); while (y < y2 || (y === y2 && m <= m2)) { out.push(y + '-' + p2(m)); m++; if (m > 12) { m = 1; y++; } } return out; };
  /* Meta de Fill Rate: se cambia en pantalla y queda guardada (por defecto 95 %). Verde desde la meta, ámbar hasta 5 puntos abajo. */
  const meta = () => { const v = +lsGet('rutas.frMeta', 95); return (isFinite(v) && v > 0 ? v : 95) / 100; };
  const color = (fr) => fr == null ? 'var(--tx3)' : fr >= meta() ? 'var(--rz-ok)' : fr >= meta() - 0.05 ? 'var(--rz-warn)' : 'var(--rz-crit)';
  const CACHE = 'rutas.despOC.v1';

  const F = { desde: null, hasta: null, tienda: null, cargando: false, ocs: null, desp: null, info: '' };
  { const h = new Date(); h.setDate(h.getDate() - 1); F.hasta = isoDe(h); h.setDate(h.getDate() - 6); F.desde = isoDe(h); }

  /* ---------- datos ---------- */
  function itemsClave() {
    const m = {};
    (lsGet('rz.itemsWM', null) || []).forEach((x) => { if (x && x.item) m[String(x.item).replace(/^0+/, '')] = String(x.clave || '').toUpperCase(); });
    return m;
  }
  async function leerJSON(dir, nombre) { return JSON.parse(await (await (await dir.getFileHandle(nombre)).getFile()).text()); }
  async function cargarOCs(crudos) {
    const ocs = { ...((lsGet('rz.ocWM.D', { ocs: {} }) || {}).ocs || {}) };
    if (crudos) {
      try {
        const d = await crudos.getDirectoryHandle('OC Walmart D');
        for await (const [n, h] of d.entries()) {
          if (h.kind !== 'file' || !/^oc_\d{4}-\d{2}\.json$/.test(n)) continue;
          try { Object.assign(ocs, (await leerJSON(d, n)).ocs || {}); } catch (_) {}
        }
      } catch (_) {}
    }
    return ocs;
  }
  /* Por archivo de crudo: OC → { tienda, nombre, fecha, ruta, claves:{clave:u} }. Se guarda por nombre+tamaño+fecha del archivo. */
  function ocsDeCrudo(a) {
    const out = {};
    a.lineas.forEach((l) => {
      const oc = String(l.oc || '').replace(/\.0+$/, '');
      if (!/^\d{6,}$/.test(oc) || /^0+$/.test(oc)) return;
      const o = out[oc] || (out[oc] = { t: String(l.tienda || '').replace(/^0+/, ''), n: l.clienteNombre, f: l.fecha, r: l.ruta + ' ' + (l.rutaNombre || ''), c: {} });
      if (l.fecha > o.f) o.f = l.fecha;
      o.c[l.codigo] = (o.c[l.codigo] || 0) + (l.cantidad || 0);
    });
    return out;
  }
  async function cargarDespachos(crudos, desde, hasta) {
    const cache = lsGet(CACHE, {}), usados = new Set(), porArchivo = [];
    let leidos = 0;
    if (crudos && C && C.leerLibro) {
      const d0 = new Date(desde + 'T12:00:00'); d0.setDate(d0.getDate() - 7);
      const d1 = new Date(hasta + 'T12:00:00'); d1.setDate(d1.getDate() + 3);
      for (const mes of meses(isoDe(d0).slice(0, 7), isoDe(d1).slice(0, 7))) {
        let dir; try { dir = await (await crudos.getDirectoryHandle('Despachos diarios')).getDirectoryHandle(mes); } catch (_) { continue; }
        for await (const [n, h] of dir.entries()) {
          if (h.kind !== 'file' || !/\.xls[xm]?$/i.test(n) || n.startsWith('~$')) continue;
          const f = await h.getFile();
          const k = mes + '/' + n + '|' + f.size + '|' + f.lastModified;
          usados.add(k);
          if (!cache[k]) {
            try { cache[k] = { t: f.lastModified, ocs: ocsDeCrudo(C.leerLibro(new Uint8Array(await f.arrayBuffer()), n, window.XLSX)) }; leidos++; }
            catch (_) { cache[k] = { t: f.lastModified, ocs: {} }; }
          }
          porArchivo.push(cache[k]);
        }
      }
      /* Se quita del caché lo que ya no está en las carpetas de estos meses ni es reciente. */
      Object.keys(cache).forEach((k) => { if (!usados.has(k) && !meses(desde.slice(0, 7), hasta.slice(0, 7)).some((m) => k.startsWith(m)) && Date.now() - (cache[k].t || 0) > 90 * 864e5) delete cache[k]; });
      lsSet(CACHE, cache);
    }
    /* De cada OC vale el archivo más nuevo que la trae (el AM y el cierre repiten las mismas líneas). */
    const desp = {};
    porArchivo.forEach((x) => Object.entries(x.ocs).forEach(([oc, v]) => { if (!desp[oc] || x.t >= desp[oc]._t) desp[oc] = { ...v, _t: x.t }; }));
    return { desp, leidos, archivos: porArchivo.length };
  }

  /* ---------- cálculo ---------- */
  function calcular() {
    const IC = itemsClave(), GLN = lsGet('rz.glnWM', {}) || {};
    const hy = hoy(), filas = [];
    for (const o of Object.values(F.ocs || {})) {
      if (!o.cancel || o.cancel < F.desde || o.cancel > F.hasta) continue;
      const d = (F.desp || {})[o.po] || null;
      const tienda = String(o.tienda || (d && d.t) || GLN[o.gln] || '').replace(/^0+/, '');
      const ped = {};
      (o.lineas || []).forEach(([item, cant]) => { const c = IC[String(item).replace(/^0+/, '')] || ('Item ' + item); ped[c] = (ped[c] || 0) + cant; });
      const estado = d ? (d.f > o.cancel ? 'Tarde' : 'Despachada') : o.cancel < hy ? 'Sin despacho' : 'Pendiente';
      const claves = new Set([...Object.keys(ped), ...Object.keys(d ? d.c : {})]);
      const lineas = [...claves].map((c) => { const q = ped[c] || 0, x = d ? d.c[c] || 0 : 0; return { clave: c, ped: q, desp: x, ok: Math.min(q, x), falta: Math.max(q - x, 0), exceso: Math.max(x - q, 0) }; });
      const t = API.tienda(tienda) || {};
      const okU = lineas.reduce((a, l) => a + l.ok, 0), pedU = lineas.reduce((a, l) => a + l.ped, 0);
      const est2 = estado === 'Despachada' && okU < pedU ? 'Parcial' : estado;
      filas.push({ po: o.po, cancel: o.cancel, fecha: o.fecha, tienda, nombre: t.nombre || (d && d.n) || '', formato: t.formato || '', canal: t.canal || 'Directo', estado: est2, despFecha: d ? d.f : null, ruta: d ? d.r : '', lineas,
        ped: pedU, desp: lineas.reduce((a, l) => a + l.desp, 0), ok: okU, falta: lineas.reduce((a, l) => a + l.falta, 0), exceso: lineas.reduce((a, l) => a + l.exceso, 0),
        cuenta: estado !== 'Pendiente' });
    }
    const ev = filas.filter((f) => f.cuenta);
    const agg = (key, nombreDe) => {
      const m = {};
      ev.forEach((f) => (key === 'clave' ? f.lineas.map((l) => [l.clave, l]) : [[f[key], f]]).forEach(([k, l]) => {
        const a = m[k] || (m[k] = { k, nombre: nombreDe ? nombreDe(f) : '', formato: f.formato, canal: f.canal, ocs: new Set(), ped: 0, desp: 0, ok: 0, falta: 0, exceso: 0, sinD: 0, tarde: 0 });
        a.ocs.add(f.po); a.ped += l.ped; a.desp += l.desp; a.ok += l.ok; a.falta += l.falta; a.exceso += l.exceso;
      }));
      ev.forEach((f) => { if (key === 'clave') return; const a = m[f[key]]; if (f.estado === 'Sin despacho') a.sinD++; if (f.estado === 'Tarde') a.tarde++; });
      return Object.values(m).map((a) => ({ ...a, nOcs: a.ocs.size, fr: a.ped ? a.ok / a.ped : null }));
    };
    const tot = ev.reduce((a, f) => { a.ped += f.ped; a.desp += f.desp; a.ok += f.ok; a.falta += f.falta; a.exceso += f.exceso; return a; }, { ped: 0, desp: 0, ok: 0, falta: 0, exceso: 0 });
    return {
      filas, ev, tot, fr: tot.ped ? tot.ok / tot.ped : null,
      sinD: filas.filter((f) => f.estado === 'Sin despacho').length, tarde: filas.filter((f) => f.estado === 'Tarde').length, pend: filas.filter((f) => f.estado === 'Pendiente').length,
      tiendas: agg('tienda', (f) => f.nombre).sort((a, b) => (a.fr ?? 2) - (b.fr ?? 2) || b.falta - a.falta),
      claves: agg('clave').sort((a, b) => b.ped - a.ped),
      dias: agg('cancel').sort((a, b) => a.k.localeCompare(b.k)),
    };
  }

  /* ---------- pantalla ---------- */
  let API = null;
  const el = () => document.getElementById('v-fill');
  async function actualizar(pedir) {
    F.cargando = true; pintar();
    try {
      const crudos = await API.carpetaCrudos(pedir);
      F.ocs = await cargarOCs(crudos);
      const r = await cargarDespachos(crudos, F.desde, F.hasta);
      F.desp = r.desp;
      F.info = crudos ? `${Object.keys(F.ocs).length} OC · ${r.archivos} crudos diarios revisados${r.leidos ? ' (' + r.leidos + ' leídos ahora)' : ''}` : 'Sin acceso a la carpeta Crudos: sólo OC guardadas en esta laptop. Toca «Actualizar» para dar acceso.';
      if (!C || !C.leerLibro) F.info += ' · No se pudo cargar el lector de crudos de Resumen Rutas: recarga la página.';
    } catch (e) { F.info = 'No se pudo leer: ' + e.message; }
    F.cargando = false; pintar();
  }
  const barraFR = (fr) => `<div class="barra" style="min-width:90px"><i style="width:${Math.round(Math.max(0, Math.min(1, fr || 0)) * 100)}%;background:${color(fr)}"></i></div>`;
  function pintar() {
    const v = el(); if (!v) return;
    const cab = `<div class="card"><div class="fila" style="justify-content:space-between;flex-wrap:wrap;gap:10px;align-items:end">
        <div><h2 style="margin:0">Fill Rate OC Walmart · Directo</h2><p class="sub" style="margin:4px 0 0">Lo que pidió cada tienda en sus OC contra lo despachado en los crudos diarios con ese número de OC.</p></div>
        <div class="fila" style="gap:8px;flex-wrap:wrap;align-items:end">
          <label class="sub">Entrega (cancel date) del <input type="date" data-fr="desde" value="${F.desde}"> al <input type="date" data-fr="hasta" value="${F.hasta}"></label>
          <label class="sub">Meta <input type="number" data-fr="meta" min="1" max="100" step="0.5" value="${Math.round(meta() * 1000) / 10}" style="width:64px"> %</label>
          ${[['ayer', 'Ayer'], ['7', '7 días'], ['30', '30 días']].map(([k, l]) => `<button type="button" class="btn sec" data-fra="frRango" data-v="${k}">${l}</button>`).join('')}
          <button type="button" class="btn sec" data-fra="frLeer">Actualizar</button><button type="button" class="btn" data-fra="frExp"${F.ocs ? '' : ' disabled'}>Exportar a Excel</button>
        </div></div></div>`;
    if (F.cargando) { v.innerHTML = cab + '<div class="card"><p class="sub"><b>Leyendo OC y crudos…</b> La primera vez lee cada crudo diario del período; después queda guardado.</p></div>'; return; }
    if (!F.ocs) { v.innerHTML = cab + '<div class="card"><p class="sub"><b>Fill Rate por tienda.</b> Compara lo que pidió cada tienda en sus OC (cárgalas en Documentos del Centro) contra lo despachado en los crudos diarios con ese número de OC.</p><button type="button" class="btn" data-fra="frLeer">Leer OC y despachos</button></div>'; return; }
    const R = calcular(); F.R = R;
    if (!R.filas.length) { v.innerHTML = cab + `<div class="card"><p class="sub"><b>Sin OC en estas fechas.</b> ${esc(F.info)}</p></div>`; return; }
    const kpi = (l, val, s, st) => `<div class="kpi"><small>${l}</small><b${st ? ` style="${st}"` : ''}>${val}</b>${s ? `<span>${s}</span>` : ''}</div>`;
    const filaT = (a) => `<tr data-fra="frTienda" data-v="${esc(a.k)}" style="cursor:pointer"><td>${esc(a.k || '?')}</td><td>${esc(a.formato || '')}</td><td>${esc(a.nombre)}</td><td>${esc(a.canal || '')}</td><td class="r">${a.nOcs}</td><td class="r">${n0(a.ped)}</td><td class="r">${n0(a.desp)}</td><td class="r" style="color:${a.falta ? 'var(--rz-crit)' : 'var(--tx3)'}">${n0(a.falta)}</td><td class="r" style="color:${a.exceso ? 'var(--rz-warn)' : 'var(--tx3)'}">${n0(a.exceso)}</td><td class="r">${a.sinD || ''}</td><td>${barraFR(a.fr)}</td><td class="r" style="color:${color(a.fr)};font-weight:600">${pc(a.fr)}</td></tr>`;
    const det = F.tienda != null ? R.filas.filter((f) => f.tienda === F.tienda).sort((a, b) => a.cancel.localeCompare(b.cancel)) : [];
    v.innerHTML = cab + `<p class="sub" style="margin:8px 0 12px">${esc(F.info)} · Pendientes (entrega de hoy en adelante y sin despacho) no cuentan.</p>
      <div class="kpis">
        ${kpi('Fill Rate', pc(R.fr), 'meta ' + pc(meta()) + ' · despachado hasta lo pedido', 'color:' + color(R.fr))}
        ${kpi('OC evaluadas', n0(R.ev.length), R.pend ? R.pend + ' pendientes' : 'de ' + R.filas.length)}
        ${kpi('Pedido', n0(R.tot.ped), 'unidades')}
        ${kpi('Despachado', n0(R.tot.desp), n0(R.tot.ok) + ' contra lo pedido')}
        ${kpi('Faltante', n0(R.tot.falta), 'unidades', R.tot.falta ? 'color:var(--rz-crit)' : '')}
        ${kpi('Exceso', n0(R.tot.exceso), 'más de lo pedido', R.tot.exceso ? 'color:var(--rz-warn)' : '')}
        ${kpi('OC sin despacho', n0(R.sinD), R.tarde ? R.tarde + ' despachadas después de su fecha' : 'vencidas', R.sinD ? 'color:var(--rz-crit)' : '')}
      </div>
      ${det.length ? detalleTienda(det) : ''}
      <div class="fila" style="gap:14px;align-items:flex-start;flex-wrap:wrap">
        <div class="card" style="flex:2 1 620px;min-width:0;margin:0"><h2>Por tienda</h2><p class="sub">De menor a mayor Fill Rate · toca una tienda para ver sus OC</p>
          <div style="max-height:620px;overflow:auto"><table class="tb"><thead><tr><th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th><th class="r">OC</th><th class="r">Pedido</th><th class="r">Despachado</th><th class="r">Faltante</th><th class="r">Exceso</th><th class="r">Sin desp.</th><th></th><th class="r">Fill Rate</th></tr></thead><tbody>
          ${R.tiendas.map(filaT).join('')}
          <tr class="tot"><td colspan="4">Total · ${R.tiendas.length} tiendas</td><td class="r">${R.ev.length}</td><td class="r">${n0(R.tot.ped)}</td><td class="r">${n0(R.tot.desp)}</td><td class="r">${n0(R.tot.falta)}</td><td class="r">${n0(R.tot.exceso)}</td><td class="r">${R.sinD || ''}</td><td></td><td class="r">${pc(R.fr)}</td></tr></tbody></table></div></div>
        <div style="flex:1 1 380px;min-width:0;display:flex;flex-direction:column;gap:14px">
          <div class="card" style="margin:0"><h2>Por clave</h2><table class="tb"><thead><tr><th>Clave</th><th class="r">Pedido</th><th class="r">Desp.</th><th class="r">Falta</th><th class="r">Fill Rate</th></tr></thead><tbody>
            ${R.claves.map((a) => `<tr><td><b>${esc(a.k)}</b></td><td class="r">${n0(a.ped)}</td><td class="r">${n0(a.desp)}</td><td class="r">${n0(a.falta)}</td><td class="r" style="color:${color(a.fr)};font-weight:600">${pc(a.fr)}</td></tr>`).join('')}</tbody></table></div>
          <div class="card" style="margin:0"><h2>Por día de entrega</h2><table class="tb"><thead><tr><th>Entrega</th><th class="r">OC</th><th class="r">Pedido</th><th class="r">Sin desp.</th><th class="r">Fill Rate</th></tr></thead><tbody>
            ${R.dias.map((a) => `<tr><td>${esc(fc(a.k))}</td><td class="r">${a.nOcs}</td><td class="r">${n0(a.ped)}</td><td class="r">${a.sinD || ''}</td><td class="r" style="color:${color(a.fr)};font-weight:600">${pc(a.fr)}</td></tr>`).join('')}</tbody></table></div>
        </div>
      </div>`;
    const d = document.getElementById('frDet'); if (d) d.scrollIntoView({ block: 'nearest' });
  }
  function detalleTienda(det) {
    const t = det[0];
    const tot = det.filter((f) => f.cuenta).reduce((a, f) => { a.ped += f.ped; a.ok += f.ok; return a; }, { ped: 0, ok: 0 });
    const est = (e) => ({ 'Despachada': 'g', 'Parcial': 'a', 'Tarde': 'a', 'Sin despacho': 'r', 'Pendiente': '' }[e]);
    return `<div class="card" id="frDet" style="margin-bottom:14px"><div class="fila" style="justify-content:space-between"><div><h2 style="margin:0">${esc(t.tienda)} ${esc(t.nombre)}</h2><p class="sub" style="margin:4px 0 0">${det.length} OC · Fill Rate ${pc(tot.ped ? tot.ok / tot.ped : null)}</p></div><button type="button" class="btn sec" data-fra="frTienda" data-v="">Cerrar</button></div>
      <div style="overflow:auto;margin-top:10px"><table class="tb"><thead><tr><th>OC</th><th>Entrega</th><th>Estado</th><th>Despacho</th><th>Clave</th><th class="r">Pedido</th><th class="r">Despachado</th><th class="r">Diferencia</th></tr></thead><tbody>
      ${det.map((f) => f.lineas.map((l, i) => `<tr${i === 0 ? ' style="border-top:2px solid var(--line)"' : ''}>${i === 0 ? `<td rowspan="${f.lineas.length}">${esc(f.po)}</td><td rowspan="${f.lineas.length}">${esc(fc(f.cancel))}</td><td rowspan="${f.lineas.length}"><span class="pill ${est(f.estado)}">${esc(f.estado)}</span></td><td rowspan="${f.lineas.length}" class="sub">${f.despFecha ? esc(fc(f.despFecha)) + '<div style="font-size:11px">' + esc(f.ruta) + '</div>' : '—'}</td>` : ''}
        <td><b>${esc(l.clave)}</b></td><td class="r">${n0(l.ped)}</td><td class="r">${n0(l.desp)}</td><td class="r" style="color:${l.desp < l.ped ? 'var(--rz-crit)' : l.desp > l.ped ? 'var(--rz-warn)' : 'var(--tx3)'}">${l.desp - l.ped ? (l.desp > l.ped ? '+' : '') + n0(l.desp - l.ped) : '0'}</td></tr>`).join('')).join('')}
      </tbody></table></div></div>`;
  }
  function exportar() {
    const R = F.R; if (!R) return;
    const fr = (v) => v == null ? '' : Math.round(v * 10000) / 10000;
    const wb = XLSX.utils.book_new();
    const hoja = (nombre, aoa, pctCol) => {
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = aoa[0].map((h) => ({ wch: Math.max(10, String(h).length + 2) }));
      if (pctCol != null) for (let r = 1; r < aoa.length; r++) { const c = ws[XLSX.utils.encode_cell({ r, c: pctCol })]; if (c && typeof c.v === 'number') c.z = '0.0%'; }
      XLSX.utils.book_append_sheet(wb, ws, nombre);
    };
    hoja('Por tienda', [['Tienda', 'Formato', 'Nombre', 'Canal', 'OC', 'Pedido', 'Despachado', 'Faltante', 'Exceso', 'OC sin despacho', 'Fill Rate']].concat(R.tiendas.map((a) => [a.k, a.formato, a.nombre, a.canal, a.nOcs, a.ped, a.desp, a.falta, a.exceso, a.sinD, fr(a.fr)])), 10);
    hoja('Por clave', [['Clave', 'Pedido', 'Despachado', 'Faltante', 'Exceso', 'Fill Rate']].concat(R.claves.map((a) => [a.k, a.ped, a.desp, a.falta, a.exceso, fr(a.fr)])), 5);
    hoja('Por día', [['Entrega', 'OC', 'Pedido', 'OC sin despacho', 'Fill Rate']].concat(R.dias.map((a) => [a.k, a.nOcs, a.ped, a.sinD, fr(a.fr)])), 4);
    hoja('Detalle OC', [['OC', 'Fecha OC', 'Entrega (cancel)', 'Tienda', 'Nombre', 'Estado', 'Fecha despacho', 'Ruta', 'Clave', 'Pedido', 'Despachado', 'Diferencia']].concat(R.filas.flatMap((f) => f.lineas.map((l) => [f.po, f.fecha, f.cancel, f.tienda, f.nombre, f.estado, f.despFecha || '', f.ruta, l.clave, l.ped, l.desp, l.desp - l.ped]))));
    API.guardarLibro(wb, 'Fill Rate OC ' + F.desde + ' al ' + F.hasta + '.xlsx');
  }
  function clic(b) {
    const act = b.dataset.fra, val = b.dataset.v;
    if (act === 'frLeer') return actualizar(true);
    if (act === 'frExp') return exportar();
    if (act === 'frTienda') { F.tienda = val || null; return pintar(); }
    if (act === 'frRango') {
      const h = new Date(); h.setDate(h.getDate() - 1); F.hasta = isoDe(h);
      if (val !== 'ayer') h.setDate(h.getDate() - (+val - 1));
      F.desde = isoDe(h); return F.ocs ? actualizar(false) : pintar();
    }
  }
  function cambio(t) {
    if (t.dataset.fr === 'meta') { const v = +t.value; if (v > 0 && v <= 100) lsSet('rutas.frMeta', v); return pintar(); }
    if (t.value) F[t.dataset.fr] = t.value;
    if (F.desde > F.hasta) [F.desde, F.hasta] = [F.hasta, F.desde];
    F.ocs ? actualizar(false) : pintar();
  }
  let ligado = false;
  window.FillRateWM = function (api) {
    API = api;
    if (!ligado) {
      ligado = true;
      document.addEventListener('click', (e) => { const b = e.target.closest('#v-fill [data-fra]'); if (b) clic(b); });
      document.addEventListener('change', (e) => { const t = e.target.closest('#v-fill [data-fr]'); if (t) cambio(t); });
    }
    return { pintar() { if (!F.ocs && !F.cargando) actualizar(false); else pintar(); } };
  };
})();
