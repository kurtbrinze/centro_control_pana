/* Walmart Análisis · Fase 1: base de inventario y venta diaria de Walmart.

   De dónde sale:
   - Crudos/Walmart OH diario/AAAA-MM/OH_<día>.xlsx: el reporte de Retail Link «PANISA OH Semanal»
     (semana en curso) que Documentos guarda. Se pide de madrugada: trae el OH al cierre del día
     anterior y la venta de cada día de la semana Walmart (sábado a viernes) hasta ese cierre.
   - La historia del año (IP Diario Anual), que se importa una vez desde un .json.
   - Crudos/Despachos diarios: lo que salió de bodega a cada tienda, para el OH calculado.

   Regularización: si una tienda reporta el ítem del otro canal (tienda CrossDock 33 con ítem
   Directo 37, o al revés), su OH y su venta pasan al ítem de su canal con la misma clave. El
   instock se queda con lo que Walmart reportó y se lleva a la combinación regularizada.

   OH calculado: si el OH de una combinación es idéntico al del día anterior y hubo movimiento,
   Walmart no lo actualizó: OH = OH de ayer − venta del día + lo despachado ese día (Directas,
   «calculado»). En CrossDock no hay despacho por tienda: sólo se descuenta la venta («estimado»).

   Base: IndexedDB 'walmart_base' → 'dias' (un registro por día) y 'meta'.
   Cada día: { iso, fuente, archivo, c: { 'tienda|item': [oh, venta, instock, marcas, ohWalmart] } }
   Marcas: 1 = OH calculado, 2 = OH estimado, 4 = regularizado (cruce de canal).
   Deja para las demás apps: localStorage 'rz.wm.prom' (promedio de N semanas por combinación). */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = (v) => (v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('en-US'));
  const n1 = (v) => (v == null || !isFinite(v) ? '—' : (Math.round(v * 10) / 10).toLocaleString('en-US'));
  const pc = (v) => (v == null || !isFinite(v) ? '—' : (v * 100).toFixed(1) + '%');
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

  /* ---------- fechas y calendario Walmart (el mismo del Centro / Documentos) ---------- */
  const DIA = 86400000;
  const p2 = (n) => String(n).padStart(2, '0');
  const iso = (f) => f.getFullYear() + '-' + p2(f.getMonth() + 1) + '-' + p2(f.getDate());
  const deIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const sumar = (f, n) => new Date(f.getFullYear(), f.getMonth(), f.getDate() + n, 12);
  const sumarIso = (s, n) => iso(sumar(deIso(s), n));
  function inicioWM(y) { const f = new Date(y, 1, 1, 12); let d = 6 - f.getDay(); if (d > 3) d -= 7; return sumar(f, d); }
  function semWM(f) { let y = f.getFullYear(); if (f < inicioWM(y)) y--; const w = Math.floor(Math.round((f - inicioWM(y)) / DIA) / 7) + 1; return String(y) + p2(w); }
  const sabadoDe = (s) => { const f = deIso(s); return iso(sumar(f, -((f.getDay() + 1) % 7))); };
  const DSEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const corta = (s) => { if (!s) return '—'; const f = deIso(s); return DSEM[f.getDay()] + ' ' + p2(f.getDate()) + '/' + p2(f.getMonth() + 1); };
  const MESES_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ---------- maestros ---------- */
  function items() {
    const l = lsGet('rz.itemsWM', null) || window.ITEMS_INICIAL || [];
    return l.filter((x) => x && x.item).map((x) => ({ ...x, item: String(x.item).replace(/\.0+$/, ''), clave: String(x.clave || '').toUpperCase(), tipo: String(x.tipo || (/cross/i.test(x.canal) ? '33' : '37')) }));
  }
  let IT = null; // item → {clave, tipo, cid, desc}
  let CONTRA = null; // 'clave|tipo' → item
  function cargarItems() {
    IT = new Map(); CONTRA = new Map();
    items().forEach((x) => { IT.set(x.item, x); const k = x.clave + '|' + x.tipo; if (!CONTRA.has(k) || x.activo) CONTRA.set(k, x.item); });
  }
  /* Tienda → { tipo 33|37, canal, formato, nombre }: el maestro de tiendas (STRNBR) y, para las
     que no estén, el que deja Desviaciones (rz.tiendasWM). */
  let TI = null;
  function cargarTiendas() {
    TI = new Map();
    const tw = lsGet('rz.tiendasWM', {}) || {};
    Object.entries(tw).forEach(([s, t]) => TI.set(s, { tipo: /cross/i.test(t.canal) ? 33 : t.canal ? 37 : null, canal: t.canal || '', formato: t.formato || '', nombre: t.nombre || '' }));
    Object.entries(window.TIENDAS_INICIAL || {}).forEach(([s, t]) => TI.set(s, { tipo: t.tipo || (/cross/i.test(t.canal) ? 33 : 37), canal: t.canal || '', formato: t.formato || '', nombre: t.nombre || '', estado: t.estado || '' }));
    Object.entries(lsGet('wm.tiendas', {}) || {}).forEach(([s, t]) => TI.set(s, { ...(TI.get(s) || {}), ...t }));
  }
  const tienda = (s) => TI.get(String(s)) || { tipo: null, canal: '', formato: '', nombre: '' };
  const claveVis = (item) => { const x = IT.get(String(item)); return x ? x.clave + (x.tipo === '33' ? ' CD' : '') : 'Item ' + item; };
  const claveDe = (item) => { const x = IT.get(String(item)); return x ? x.clave : ''; };

  /* ---------- base (IndexedDB) ---------- */
  let DB = null;
  const abrir = () => new Promise((ok, mal) => {
    const r = indexedDB.open('walmart_base', 1);
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('dias')) db.createObjectStore('dias', { keyPath: 'iso' }); if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
  const tx = (st, modo, fn) => new Promise((ok, mal) => { const t = DB.transaction(st, modo); const r = fn(t.objectStore(st)); t.oncomplete = () => ok(r && r.result !== undefined ? r.result : r); t.onerror = () => mal(t.error); t.onabort = () => mal(t.error); });
  const metaGet = (k) => tx('meta', 'readonly', (s) => s.get(k));
  const metaSet = (k, v) => tx('meta', 'readwrite', (s) => s.put(v, k));
  const DIAS = new Map(); // iso → registro
  async function cargarDias() {
    DIAS.clear();
    const todos = await tx('dias', 'readonly', (s) => s.getAll());
    todos.forEach((d) => DIAS.set(d.iso, d));
  }
  async function guardarDias(lista) {
    await new Promise((ok, mal) => { const t = DB.transaction('dias', 'readwrite'); const s = t.objectStore('dias'); lista.forEach((d) => s.put(d)); t.oncomplete = ok; t.onerror = () => mal(t.error); });
    lista.forEach((d) => DIAS.set(d.iso, d));
  }
  const fechas = () => [...DIAS.keys()].sort();
  const conOH = () => fechas().filter((f) => Object.values(DIAS.get(f).c).some((v) => v[0] != null));

  /* ---------- carpeta Crudos (la de Documentos) ---------- */
  async function carpetaCrudos(pedir) {
    try {
      const db = await new Promise((ok, mal) => { const r = indexedDB.open('centro_docs', 1); r.onupgradeneeded = () => r.transaction.abort(); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
      if (!db.objectStoreNames.contains('carpetas')) { db.close(); return null; }
      const h = await new Promise((ok) => { const r = db.transaction('carpetas').objectStore('carpetas').get('crudos'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); });
      db.close();
      if (!h) return null;
      let p = await h.queryPermission({ mode: 'read' });
      if (p !== 'granted' && pedir) p = await h.requestPermission({ mode: 'read' });
      return p === 'granted' ? h : null;
    } catch (_) { return null; }
  }
  async function sub(dir, ruta) { let d = dir; for (const p of ruta.split('/').filter(Boolean)) d = await d.getDirectoryHandle(p); return d; }
  async function leerArchivo(fh) {
    for (let i = 0; ; i++) {
      try { const f = await fh.getFile(); return { f, buf: await f.arrayBuffer() }; }
      catch (e) { if (!(e && (e.name === 'InvalidStateError' || e.name === 'NotReadableError')) || i >= 4) throw e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); }
    }
  }

  /* ---------- lectura del crudo OH diario ---------- */
  function leerOH(buf) {
    const wb = XLSX.read(buf, { type: 'array', dense: true });
    const filas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
    const hi = filas.findIndex((f, i) => i < 40 && f && f.map(norm).includes('storenbr') && f.map(norm).includes('currstronhandqty'));
    if (hi < 0) throw new Error('No es el reporte OH diario (falta Curr Str On Hand Qty).');
    const e = filas[hi].map(norm), ix = (n) => e.indexOf(n);
    const c = { s: ix('storenbr'), i: ix('itemnbr'), oh: ix('currstronhandqty'), pos: ix('posqty'), vc: ix('strvcqty'), ord: ix('totaleachesstrordered'), st: ix('itemstatus'), ins: ix('currinstock'), tr: ix('currtraitedstoreitemcomb'), va: ix('currvalidstoreitemcomb'), ty: ix('itemtype') };
    const dias = ['satqty', 'sunqty', 'monqty', 'tueqty', 'wedqty', 'thuqty', 'friqty'].map(ix);
    const out = [];
    for (let r = hi + 1; r < filas.length; r++) {
      const f = filas[r]; if (!f || f[c.s] == null || f[c.i] == null) continue;
      const s = String(f[c.s]).replace(/\.0+$/, ''), it = String(f[c.i]).replace(/\.0+$/, '');
      if (!/^\d+$/.test(s)) continue;
      out.push({ s, it, oh: +f[c.oh] || 0, vc: +f[c.vc] || 0, ord: +f[c.ord] || 0, d: dias.map((j) => (j < 0 ? 0 : +f[j] || 0)), st: String(f[c.st] ?? ''), ins: f[c.ins] == null || f[c.ins] === '' ? null : +f[c.ins], tr: +f[c.tr] || 0, va: +f[c.va] || 0, ty: String(f[c.ty] ?? '').replace(/\.0+$/, '') });
    }
    return out;
  }
  /* El ítem del canal de la tienda (regularización). */
  function itemReg(s, it, tyItem) {
    const t = tienda(s).tipo;
    if (!t || String(t) === String(tyItem)) return { it, cruce: false };
    const x = IT.get(it); if (!x) return { it, cruce: false };
    const o = CONTRA.get(x.clave + '|' + t);
    return o ? { it: o, cruce: true } : { it, cruce: false };
  }

  /* ---------- despachos a tienda (crudos diarios de Rutas) ---------- */
  const CACHE_DESP = 'wm.despCache.v1';
  const UMBRAL_REP = 0.25; // proporción de combinaciones con el mismo OH que el día anterior
  async function despachosDe(crudos, dia) {
    if (!crudos || !window.Core || !window.Core.leerLibro) return null;
    const cache = lsGet(CACHE_DESP, {});
    const out = {}; let hay = false;
    for (const mes of new Set([dia.slice(0, 7), sumarIso(dia, 1).slice(0, 7)])) {
      let dir; try { dir = await sub(crudos, 'Despachos diarios/' + mes); } catch (_) { continue; }
      for await (const [n, h] of dir.entries()) {
        if (h.kind !== 'file' || !/\.xls[xm]?$/i.test(n) || n.startsWith('~$')) continue;
        const f = await h.getFile(); const k = mes + '/' + n + '|' + f.size + '|' + f.lastModified;
        if (!cache[k]) {
          try {
            const a = window.Core.leerLibro(new Uint8Array(await f.arrayBuffer()), n, XLSX);
            const m = {};
            a.lineas.forEach((l) => { if (!l.tienda || /^0+$/.test(l.tienda) || l.tipo === 'Cambios') return; const kk = l.fecha + '|' + String(l.tienda).replace(/^0+/, '') + '|' + String(l.codigo).toUpperCase(); m[kk] = (m[kk] || 0) + (l.cantidad || 0); });
            cache[k] = { t: f.lastModified, fecha: a.fecha, m };
          } catch (_) { cache[k] = { t: f.lastModified, m: {} }; }
        }
        /* El AM y el cierre repiten líneas: de cada fecha vale el archivo más nuevo. */
        const fechaArch = cache[k].fecha;
        if (fechaArch !== dia) continue;
        if (!out._t || cache[k].t > out._t) { Object.keys(out).forEach((x) => delete out[x]); Object.entries(cache[k].m).forEach(([kk, v]) => { const [fe, t, cl] = kk.split('|'); if (fe === dia) out[t + '|' + cl] = v; }); out._t = cache[k].t; hay = true; }
      }
    }
    try { lsSet(CACHE_DESP, cache); } catch (_) {}
    delete out._t;
    return hay ? out : null;
  }

  /* ---------- procesar un crudo ---------- */
  async function procesarOH(dia, archivo, filas, desp) {
    const sab = sabadoDe(dia), idx = Math.round((deIso(dia) - deIso(sab)) / DIA); // 0 = sábado
    const agg = new Map(); let cruces = 0;
    for (const r of filas) {
      const { it, cruce } = itemReg(r.s, r.it, r.ty);
      if (cruce) cruces++;
      const k = r.s + '|' + it;
      const a = agg.get(k) || { oh: 0, d: [0, 0, 0, 0, 0, 0, 0], ins: [], cruce: false };
      a.oh += r.oh; r.d.forEach((v, j) => { a.d[j] += v; }); if (r.ins != null) a.ins.push(r.ins); a.cruce = a.cruce || cruce;
      agg.set(k, a);
    }
    const prev = DIAS.get(sumarIso(dia, -1));
    const reg = { iso: dia, fuente: 'crudo', archivo, cargado: new Date().toISOString(), c: {} };
    const antes = DIAS.get(dia);
    let calc = 0, est = 0;
    /* ¿Walmart repitió el OH del día anterior? Un día normal repite el OH en pocas combinaciones
       (lo vendido se repuso ese mismo día); cuando no actualizó el dato, se repite en una buena
       parte. Sólo ese día se recalcula. */
    const ohWMde = (p) => (p ? (p[4] != null ? p[4] : p[0]) : null);
    let comp = 0, igual = 0;
    if (prev) for (const [k, a] of agg) { const p = prev.c[k]; const w = ohWMde(p); if (w == null) continue; comp++; if (a.oh === w) igual++; }
    const repetido = comp > 50 && igual / comp >= UMBRAL_REP;
    reg.repetido = repetido ? Math.round((igual / comp) * 1000) / 1000 : 0;
    for (const [k, a] of agg) {
      const vt = a.d[idx], ins = a.ins.length ? a.ins.reduce((x, y) => x + y, 0) / a.ins.length : null;
      let oh = a.oh, m = a.cruce ? 4 : 0;
      const p = prev && prev.c[k];
      const ohWMprev = ohWMde(p);
      if (repetido && p && ohWMprev != null && p[0] != null && a.oh === ohWMprev) {
        const [s, it] = k.split('|');
        const ent = desp ? desp[s + '|' + claveDe(it)] || 0 : 0;
        if (vt > 0 || ent > 0) {
          if (tienda(s).tipo === 33 || !desp) { oh = Math.max(0, p[0] - vt); m |= 2; est++; }
          else { oh = Math.max(0, p[0] - vt + ent); m |= 1; calc++; }
          if (oh === a.oh) m &= ~3;
        }
      }
      reg.c[k] = [oh, vt, ins, m, a.oh];
    }
    if (antes && antes.fuente === 'hist') reg.hist = true;
    const cambios = [reg];
    /* La venta de los días anteriores de la semana se toma del crudo más nuevo. */
    for (let j = 0; j < idx; j++) {
      const d = sumarIso(sab, j);
      const r0 = DIAS.get(d) || { iso: d, fuente: 'venta', c: {} };
      const r1 = { ...r0, c: { ...r0.c } };
      for (const [k, a] of agg) { const v = r1.c[k] ? r1.c[k].slice() : [null, null, null, 0, null]; v[1] = a.d[j]; r1.c[k] = v; }
      cambios.push(r1);
    }
    await guardarDias(cambios);
    return { combos: agg.size, cruces, calc, est, repetido: reg.repetido };
  }

  async function actualizarDesdeCrudos(pedir) {
    const msg = { set className(v) { UI.msgErr = /err/.test(v); const e = $('#baseMsg'); if (e) e.className = v; }, set textContent(v) { UI.msg = v; const e = $('#baseMsg'); if (e) e.textContent = v; } };
    msg.className = 'msg'; msg.textContent = 'Buscando crudos OH diarios en la carpeta Crudos…';
    const crudos = await carpetaCrudos(pedir);
    if (!crudos) { if (msg) { msg.className = 'msg err'; msg.textContent = 'No tengo acceso a la carpeta Crudos. Elígela en Documentos y vuelve a intentar («Actualizar» pide permiso).'; } return; }
    let raiz; try { raiz = await sub(crudos, 'Walmart OH diario'); } catch (_) { if (msg) msg.textContent = 'Todavía no hay crudos OH diarios: cárgalos en Documentos.'; return; }
    const proc = (await metaGet('procesados')) || {};
    const lista = [];
    for await (const [mes, dh] of raiz.entries()) {
      if (dh.kind !== 'directory') continue;
      for await (const [n, h] of dh.entries()) {
        const m = n.match(/^OH_(\d{4}-\d{2}-\d{2})\.xlsx$/i); if (!m || h.kind !== 'file') continue;
        const f = await h.getFile();
        if (proc[n] === f.lastModified + '|' + f.size) continue;
        lista.push({ dia: m[1], n, h, sello: f.lastModified + '|' + f.size });
      }
    }
    lista.sort((a, b) => a.dia.localeCompare(b.dia));
    if (!lista.length) { if (msg) msg.textContent = 'La base ya está al día con los crudos de la carpeta.'; pintarTodo(); return; }
    const res = [];
    for (const x of lista) {
      if (msg) msg.textContent = `Procesando OH del ${corta(x.dia)} (${res.length + 1} de ${lista.length})…`;
      try {
        const { buf } = await leerArchivo(x.h);
        const filas = leerOH(buf);
        const desp = await despachosDe(crudos, x.dia);
        const r = await procesarOH(x.dia, x.n, filas, desp);
        proc[x.n] = x.sello;
        res.push(`${corta(x.dia)}: ${n0(r.combos)} combinaciones${r.repetido ? ` · Walmart repitió el OH en ${pc(r.repetido)}: se recalculó` : ''} · ${r.cruces} cruces regularizados${r.calc ? ' · ' + r.calc + ' OH calculados' : ''}${r.est ? ' · ' + r.est + ' OH estimados' : ''}${desp ? '' : ' · sin crudo de despacho de ese día'}`);
      } catch (e) { res.push(`${corta(x.dia)}: no se pudo leer (${e.message || e})`); }
    }
    await metaSet('procesados', proc);
    publicarPromedios();
    if (msg) msg.textContent = 'Listo.\n' + res.join('\n');
    pintarTodo();
  }

  /* ---------- historia (IP Diario Anual → .json) ---------- */
  async function importarHistoria(file) {
    const msg = { set className(v) { UI.msgErr = /err/.test(v); const e = $('#baseMsg'); if (e) e.className = v; }, set textContent(v) { UI.msg = v; const e = $('#baseMsg'); if (e) e.textContent = v; } };
    msg.className = 'msg'; msg.textContent = 'Leyendo la historia…';
    try {
      const h = JSON.parse(await file.text());
      if (!h || !Array.isArray(h.dias) || !Array.isArray(h.combos)) throw new Error('El archivo no es una historia de Walmart Análisis.');
      const regs = new Map();
      h.dias.forEach((d) => { const e = DIAS.get(d); regs.set(d, e && e.fuente === 'crudo' ? null : { iso: d, fuente: 'hist', archivo: h.origen || file.name, c: e ? { ...e.c } : {} }); });
      const parte = (s) => String(s || '').split(',').map((x) => (x === '' ? null : +x));
      let n = 0;
      h.combos.forEach((c) => {
        const k = c.s + '|' + c.i, oh = parte(c.oh), vt = parte(c.vt), is = parte(c.is);
        h.dias.forEach((d, j) => {
          const r = regs.get(d); if (!r) return;
          if (oh[j] == null && vt[j] == null && is[j] == null) return;
          r.c[k] = [oh[j], vt[j], is[j], 0, oh[j]]; n++;
        });
      });
      await guardarDias([...regs.values()].filter(Boolean));
      publicarPromedios();
      msg.textContent = `Historia importada: ${h.dias.length} días (${corta(h.desde)} al ${corta(h.hasta)}), ${n0(h.combos.length)} combinaciones. Los días que ya venían de un crudo no se tocaron.`;
      pintarTodo();
    } catch (e) { msg.className = 'msg err'; msg.textContent = 'No se pudo importar: ' + (e.message || e); }
  }

  /* ---------- cálculos ---------- */
  function semanasCompletas(n) {
    const ult = fechas().filter((f) => Object.values(DIAS.get(f).c).some((v) => v[1] != null)).pop();
    if (!ult) return [];
    let vie = deIso(sabadoDe(ult)); vie = sumar(vie, 6);
    if (iso(vie) > ult) vie = sumar(vie, -7);
    const out = [];
    for (let i = 0; i < n; i++) { const fin = sumar(vie, -7 * i); const ini = sumar(fin, -6); out.unshift({ wm: semWM(ini), desde: iso(ini), hasta: iso(fin) }); }
    return out;
  }
  function ventaSemanas(sems) {
    const m = new Map(); // k → [sem...]
    sems.forEach((w, j) => {
      for (let f = w.desde; f <= w.hasta; f = sumarIso(f, 1)) {
        const d = DIAS.get(f); if (!d) continue;
        for (const [k, v] of Object.entries(d.c)) { if (v[1] == null) continue; const a = m.get(k) || sems.map(() => null); a[j] = (a[j] || 0) + v[1]; m.set(k, a); }
      }
    });
    return m;
  }
  const NSEM = () => Math.max(1, Math.min(12, +lsGet('wm.nsem', 5) || 5));
  function promedios() {
    const sems = semanasCompletas(NSEM()), vs = ventaSemanas(sems), out = new Map();
    for (const [k, a] of vs) {
      const con = a.filter((x) => x != null);
      const prom = con.length ? Math.ceil(con.reduce((x, y) => x + y, 0) / con.length) : null;
      const diaria = prom == null ? null : prom / 7 < 1 ? 1 : Math.round((prom / 7) * 100) / 100;
      out.set(k, { sem: a, prom, diaria });
    }
    return { sems, m: out };
  }
  function publicarPromedios() {
    try {
      const P = promedios(); if (!P.sems.length) return;
      const prom = {};
      for (const [k, v] of P.m) { const [s, it] = k.split('|'); prom[k] = { s, item: it, clave: claveVis(it), prom: v.prom, diaria: v.diaria }; }
      lsSet('rz.wm.prom', { semanas: P.sems.map((w) => w.wm), hasta: P.sems[P.sems.length - 1].hasta, n: P.sems.length, prom, generado: new Date().toISOString() });
    } catch (_) {}
  }
  function ventaSemanaHasta(dia) {
    const m = new Map(); const sab = sabadoDe(dia);
    for (let f = sab; f <= dia; f = sumarIso(f, 1)) { const d = DIAS.get(f); if (!d) continue; for (const [k, v] of Object.entries(d.c)) if (v[1] != null) m.set(k, (m.get(k) || 0) + v[1]); }
    return m;
  }

  /* ---------- pantalla ---------- */
  const UI = { vista: 'resumen', dia: null, filtro: { q: '', canal: '', formato: '', clave: '', solo: '' }, orden: { k: 's', d: 1 } };
  function filasDia(dia) {
    const d = DIAS.get(dia); if (!d) return [];
    const P = promedios().m, vsem = ventaSemanaHasta(dia);
    return Object.entries(d.c).filter(([, v]) => v[0] != null).map(([k, v]) => {
      const [s, it] = k.split('|'), t = tienda(s), p = P.get(k) || {};
      return { k, s: +s, nombre: t.nombre, formato: t.formato, canal: t.canal || (t.tipo === 33 ? 'CrossDock' : 'Directo'), it, clave: claveVis(it), oh: v[0], vt: v[1], ins: v[2], m: v[3] || 0, ohWM: v[4], vsem: vsem.get(k) || 0, prom: p.prom ?? null, diaria: p.diaria ?? null, doh: p.diaria ? v[0] / p.diaria : null };
    });
  }
  function kpis(rows) {
    const t = { oh: 0, vt: 0, vsem: 0, n: rows.length, cero: 0, neg: 0, calc: 0, est: 0, cruce: 0, insS: 0, insN: 0 };
    rows.forEach((r) => { t.oh += r.oh; t.vt += r.vt || 0; t.vsem += r.vsem; if (r.oh === 0) t.cero++; if (r.oh < 0) t.neg++; if (r.m & 1) t.calc++; if (r.m & 2) t.est++; if (r.m & 4) t.cruce++; if (r.ins != null) { t.insS += r.ins; t.insN++; } });
    t.ins = t.insN ? t.insS / t.insN : null;
    return t;
  }
  const marca = (r) => (r.m & 1 ? '<span class="pill a" title="Walmart repitió el OH del día anterior: OH de ayer − venta + despacho">OH calculado</span> ' : '') + (r.m & 2 ? '<span class="pill a" title="Walmart repitió el OH del día anterior: OH de ayer − venta (sin despacho por tienda)">OH estimado</span> ' : '') + (r.m & 4 ? '<span class="pill" title="La tienda reportó el ítem del otro canal: se pasó al de su canal">Regularizado</span>' : '');
  const selDia = () => { const fs = conOH(); return `<label>Día <select id="selDia">${fs.slice().reverse().map((f) => `<option value="${f}"${f === UI.dia ? ' selected' : ''}>${corta(f)}/${f.slice(0, 4)} · Sem ${semWM(deIso(f))}</option>`).join('')}</select></label>`; };
  function wireDia() { const s = $('#selDia'); if (s) s.onchange = () => { UI.dia = s.value; pintarTodo(); }; }

  function pintarResumen() {
    const el = $('#v-resumen');
    if (!UI.dia) { el.innerHTML = `<div class="card"><h2>Sin datos todavía</h2><p class="sub">Ve a <b>Base de datos</b>: importa la historia del año y actualiza con los crudos OH diarios que guarda Documentos.</p></div>`; return; }
    const rows = filasDia(UI.dia), K = kpis(rows);
    const porClave = new Map();
    rows.forEach((r) => { const a = porClave.get(r.clave) || { clave: r.clave, oh: 0, vt: 0, vsem: 0, diaria: 0, n: 0, cero: 0, insS: 0, insN: 0 }; a.oh += r.oh; a.vt += r.vt || 0; a.vsem += r.vsem; a.diaria += r.diaria || 0; a.n++; if (r.oh <= 0) a.cero++; if (r.ins != null) { a.insS += r.ins; a.insN++; } porClave.set(r.clave, a); });
    const pcl = [...porClave.values()].sort((a, b) => b.vsem - a.vsem || a.clave.localeCompare(b.clave));
    const porFmt = new Map();
    rows.forEach((r) => { const f = r.formato || '—'; const a = porFmt.get(f) || { f, oh: 0, vt: 0, vsem: 0, insS: 0, insN: 0, n: 0 }; a.oh += r.oh; a.vt += r.vt || 0; a.vsem += r.vsem; a.n++; if (r.ins != null) { a.insS += r.ins; a.insN++; } porFmt.set(f, a); });
    const d = DIAS.get(UI.dia);
    el.innerHTML = `<div class="card"><div class="fila" style="justify-content:space-between"><div><h2>Al cierre del ${corta(UI.dia)} · semana WM ${semWM(deIso(UI.dia))}</h2><p class="sub" style="margin:0">${d.fuente === 'crudo' ? 'Del crudo ' + esc(d.archivo) : 'De la historia importada'}${d.repetido ? ` · <span class="pill a">Walmart repitió el OH del día anterior en ${pc(d.repetido)} de las combinaciones: se calculó</span>` : ''}</p></div>${selDia()}</div>
      <div class="kpis" style="margin-top:12px">
        <div class="kpi"><small>OH total</small><b>${n0(K.oh)}</b><span>${n0(K.n)} combinaciones</span></div>
        <div class="kpi"><small>Venta del día</small><b>${n0(K.vt)}</b><span>Semana a la fecha ${n0(K.vsem)}</span></div>
        <div class="kpi"><small>Instock</small><b>${pc(K.ins)}</b><span>promedio de combinaciones</span></div>
        <div class="kpi"><small>OH en 0</small><b class="cero">${n0(K.cero)}</b><span>${pc(K.n ? K.cero / K.n : null)} de las combinaciones</span></div>
        <div class="kpi"><small>OH negativo</small><b class="neg">${n0(K.neg)}</b><span>dato de Walmart</span></div>
        <div class="kpi"><small>OH calculado / estimado</small><b>${n0(K.calc)} / ${n0(K.est)}</b><span>Walmart repitió el OH</span></div>
        <div class="kpi"><small>Regularizadas</small><b>${n0(K.cruce)}</b><span>tiendas con ítem del otro canal</span></div>
      </div></div>
      <div class="dos"><div class="card"><h2>Por clave</h2><p class="sub">Días de inventario = OH ÷ venta diaria promedio (${NSEM()} semanas).</p>
        <div class="tbox"><table class="tb"><thead><tr><th>Clave</th><th class="r">OH</th><th class="r">Venta día</th><th class="r">Venta semana</th><th class="r">Días inv.</th><th class="r">Instock</th><th class="r">Tiendas en 0</th></tr></thead><tbody>
        ${pcl.map((a) => `<tr><td><b>${esc(a.clave)}</b></td><td class="r">${n0(a.oh)}</td><td class="r">${n0(a.vt)}</td><td class="r">${n0(a.vsem)}</td><td class="r">${a.diaria ? n1(a.oh / a.diaria) : '—'}</td><td class="r">${pc(a.insN ? a.insS / a.insN : null)}</td><td class="r">${n0(a.cero)}</td></tr>`).join('')}
        <tr class="tot"><td>Total</td><td class="r">${n0(K.oh)}</td><td class="r">${n0(K.vt)}</td><td class="r">${n0(K.vsem)}</td><td></td><td class="r">${pc(K.ins)}</td><td class="r">${n0(rows.filter((r) => r.oh <= 0).length)}</td></tr></tbody></table></div></div>
      <div class="card"><h2>Por formato</h2><p class="sub">Formato de la tienda según el maestro de tiendas.</p>
        <div class="tbox"><table class="tb"><thead><tr><th>Formato</th><th class="r">Combinaciones</th><th class="r">OH</th><th class="r">Venta día</th><th class="r">Venta semana</th><th class="r">Instock</th></tr></thead><tbody>
        ${[...porFmt.values()].sort((a, b) => b.vsem - a.vsem).map((a) => `<tr><td><b>${esc(a.f)}</b></td><td class="r">${n0(a.n)}</td><td class="r">${n0(a.oh)}</td><td class="r">${n0(a.vt)}</td><td class="r">${n0(a.vsem)}</td><td class="r">${pc(a.insN ? a.insS / a.insN : null)}</td></tr>`).join('')}
        </tbody></table></div></div></div>`;
    wireDia();
  }

  function pintarInventario() {
    const el = $('#v-inventario');
    if (!UI.dia) { el.innerHTML = '<div class="card"><p class="sub">Sin datos todavía.</p></div>'; return; }
    const F = UI.filtro, todas = filasDia(UI.dia);
    const opts = (k) => [...new Set(todas.map((r) => r[k]).filter(Boolean))].sort();
    let rows = todas.filter((r) => (!F.canal || r.canal === F.canal) && (!F.formato || r.formato === F.formato) && (!F.clave || r.clave === F.clave)
      && (!F.q || (r.s + ' ' + r.nombre).toLowerCase().includes(F.q.toLowerCase()))
      && (!F.solo || (F.solo === 'cero' ? r.oh === 0 : F.solo === 'neg' ? r.oh < 0 : F.solo === 'calc' ? r.m & 3 : F.solo === 'cruce' ? r.m & 4 : F.solo === 'alto' ? r.doh != null && r.doh > 7 : true)));
    const o = UI.orden; rows.sort((a, b) => { const x = a[o.k], y = b[o.k]; return (x == null) - (y == null) || (typeof x === 'string' ? x.localeCompare(y) : x - y) * o.d || a.s - b.s; });
    const th = (k, t, r) => `<th class="ord${r ? ' r' : ''}" data-ord="${k}">${t}${o.k === k ? (o.d > 0 ? ' ▲' : ' ▼') : ''}</th>`;
    const sel = (id, v, l, ops) => `<select id="${id}"><option value="">${l}</option>${ops.map((x) => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
    el.innerHTML = `<div class="card"><div class="fila" style="justify-content:space-between;margin-bottom:10px"><h2>Combinaciones tienda × ítem · ${corta(UI.dia)}</h2>${selDia()}</div>
      <div class="fila" style="margin-bottom:10px"><input type="search" id="fQ" placeholder="Tienda (número o nombre)…" value="${esc(F.q)}">
      ${sel('fCanal', F.canal, 'Todos los canales', opts('canal'))}${sel('fFmt', F.formato, 'Todos los formatos', opts('formato'))}${sel('fClave', F.clave, 'Todas las claves', opts('clave'))}
      <select id="fSolo"><option value="">Todas</option>${[['cero', 'OH en 0'], ['neg', 'OH negativo'], ['calc', 'OH calculado / estimado'], ['cruce', 'Regularizadas'], ['alto', 'Más de 7 días de inventario']].map(([v, t]) => `<option value="${v}"${F.solo === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <span class="muted">${n0(rows.length)} de ${n0(todas.length)}</span></div>
      <div class="tbox"><table class="tb"><thead><tr>${th('s', 'Tienda')}${th('nombre', 'Nombre')}${th('formato', 'Formato')}${th('canal', 'Canal')}${th('clave', 'Clave')}${th('oh', 'OH', 1)}${th('vt', 'Venta día', 1)}${th('vsem', 'Venta sem.', 1)}${th('prom', 'Prom. sem.', 1)}${th('doh', 'Días inv.', 1)}${th('ins', 'Instock', 1)}<th>Marca</th></tr></thead><tbody>
      ${rows.slice(0, 1500).map((r) => `<tr><td>${r.s}</td><td>${esc(r.nombre)}</td><td>${esc(r.formato)}</td><td>${esc(r.canal)}</td><td><b>${esc(r.clave)}</b> <span class="muted">${r.it}</span></td><td class="r ${r.oh < 0 ? 'neg' : r.oh === 0 ? 'cero' : r.m & 3 ? 'calc' : ''}" title="${r.m & 3 ? 'Walmart reportó ' + r.ohWM : ''}">${n0(r.oh)}</td><td class="r">${n0(r.vt)}</td><td class="r">${n0(r.vsem)}</td><td class="r">${n0(r.prom)}</td><td class="r">${r.doh == null ? '—' : n1(r.doh)}</td><td class="r">${pc(r.ins)}</td><td>${marca(r)}</td></tr>`).join('')}
      ${rows.length > 1500 ? `<tr><td colspan="12" class="muted">Se muestran 1,500 de ${n0(rows.length)}: usa los filtros.</td></tr>` : ''}</tbody></table></div></div>`;
    wireDia();
    const re = () => pintarInventario();
    $('#fQ').oninput = (e) => { F.q = e.target.value; clearTimeout(re.t); re.t = setTimeout(() => { re(); const i = $('#fQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    $('#fCanal').onchange = (e) => { F.canal = e.target.value; re(); };
    $('#fFmt').onchange = (e) => { F.formato = e.target.value; re(); };
    $('#fClave').onchange = (e) => { F.clave = e.target.value; re(); };
    $('#fSolo').onchange = (e) => { F.solo = e.target.value; re(); };
    el.querySelectorAll('[data-ord]').forEach((t) => t.onclick = () => { const k = t.dataset.ord; UI.orden = { k, d: UI.orden.k === k ? -UI.orden.d : 1 }; re(); });
  }

  function pintarPromedios() {
    const el = $('#v-promedios'), P = promedios();
    if (!P.sems.length) { el.innerHTML = '<div class="card"><p class="sub">Sin venta en la base todavía.</p></div>'; return; }
    const rows = [...P.m.entries()].map(([k, v]) => { const [s, it] = k.split('|'), t = tienda(s); return { s: +s, nombre: t.nombre, formato: t.formato, it, clave: claveVis(it), ...v }; })
      .filter((r) => r.prom != null).sort((a, b) => a.s - b.s || a.clave.localeCompare(b.clave));
    el.innerHTML = `<div class="card"><div class="fila" style="justify-content:space-between"><div><h2>Promedio de venta de ${P.sems.length} semanas</h2>
      <p class="sub" style="margin:0">Semanas ${P.sems.map((w) => w.wm).join(', ')} (${corta(P.sems[0].desde)} al ${corta(P.sems[P.sems.length - 1].hasta)}). Promedio redondeado hacia arriba; venta diaria = promedio ÷ 7, mínimo 1. Lo usan las demás apps del Centro.</p></div>
      <div class="fila"><label>Semanas <input type="number" id="nSem" min="1" max="12" value="${NSEM()}" style="width:60px"></label><button class="btn" id="xlsProm">Excel de promedios</button></div></div>
      <div class="tbox" style="margin-top:12px"><table class="tb"><thead><tr><th>Tienda</th><th>Nombre</th><th>Formato</th><th>Clave</th>${P.sems.map((w) => `<th class="r">${w.wm}</th>`).join('')}<th class="r">Promedio</th><th class="r">Venta diaria</th></tr></thead><tbody>
      ${rows.slice(0, 1500).map((r) => `<tr><td>${r.s}</td><td>${esc(r.nombre)}</td><td>${esc(r.formato)}</td><td><b>${esc(r.clave)}</b></td>${r.sem.map((x) => `<td class="r">${x == null ? '' : n0(x)}</td>`).join('')}<td class="r"><b>${n0(r.prom)}</b></td><td class="r">${r.diaria}</td></tr>`).join('')}
      ${rows.length > 1500 ? `<tr><td colspan="${6 + P.sems.length}" class="muted">Se muestran 1,500 de ${n0(rows.length)}; el Excel trae todas.</td></tr>` : ''}</tbody></table></div></div>`;
    $('#nSem').onchange = (e) => { lsSet('wm.nsem', Math.max(1, Math.min(12, +e.target.value || 5))); publicarPromedios(); pintarTodo(); };
    $('#xlsProm').onclick = () => excelPromedios(P, rows);
  }

  /* ---------- Excel ---------- */
  async function guardarLibro(wb, nombre) {
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true });
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    if (window.showSaveFilePicker) {
      try { const h = await showSaveFilePicker({ suggestedName: nombre, types: [{ description: 'Excel', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] }); const w = await h.createWritable(); await w.write(blob); await w.close(); return true; }
      catch (e) { if (e.name === 'AbortError') return false; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return true;
  }
  function excelPromedios(P, rows) {
    const enc = ['Store NBR', 'Formato', 'Store Name', 'Item Nbr', 'Clave', ...P.sems.map((w) => w.wm), 'PROMEDIO ' + P.sems.length + ' SEMANAS', 'Venta Diaria'];
    const aoa = [enc].concat(rows.map((r) => [r.s, r.formato, r.nombre, +r.it, r.clave, ...r.sem.map((x) => (x == null ? '' : x)), r.prom, r.diaria]));
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = enc.map((h, i) => ({ wch: i === 2 ? 26 : 12 })); ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: enc.length - 1 } }) };
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'PROM' + P.sems.length + 'Semanas');
    guardarLibro(wb, `Promedios ${P.sems.length} semanas ${P.sems[0].wm}-${P.sems[P.sems.length - 1].wm}.xlsx`);
  }
  /* IP Diario Anual: mismas pestañas que el archivo de Kurt (IP, V Diaria, IP Negativos, IP 0, INSTOCK). */
  function excelIPAnual(anio) {
    const dias = []; for (let f = anio + '-01-01'; f <= anio + '-12-31'; f = sumarIso(f, 1)) dias.push(f);
    const hay = dias.filter((d) => DIAS.has(d)); if (!hay.length) return null;
    const keys = new Set(); hay.forEach((d) => Object.keys(DIAS.get(d).c).forEach((k) => keys.add(k)));
    const combos = [...keys].map((k) => { const [s, it] = k.split('|'); const t = tienda(s), x = IT.get(it) || {}; return { k, s: +s, it, t, x }; })
      .sort((a, b) => a.s - b.s || claveVis(a.it).localeCompare(claveVis(b.it)));
    const etiqueta = (d) => { const f = deIso(d); return MESES_EN[f.getMonth()] + '-' + f.getDate(); };
    const cab = ['CANAL', 'TYPE', 'STR NBR', 'FORMATO', 'STR NAME', 'CID', 'ITEM TYPE', 'ITEM NBR', 'CLAVE', ...dias.map(etiqueta)];
    const base = (c) => [c.t.canal || (c.t.tipo === 33 ? 'CrossDock' : 'Directo'), c.t.tipo || '', c.s, c.t.formato || '', c.t.nombre || '', +c.x.cid || c.x.cid || '', c.x.tipo || '', +c.it, claveVis(c.it)];
    const val = (c, d, j, f) => { const r = DIAS.get(d); const v = r && r.c[c.k] ? r.c[c.k][j] : null; return v == null ? '' : f ? f(v) : v; };
    const hoja = (titulo, totLabel, j, f, tot) => {
      const filas = combos.map((c) => base(c).concat(dias.map((d) => val(c, d, j, f))));
      const tots = dias.map((d, i) => tot(filas.map((r) => r[9 + i]).filter((v) => v !== '')));
      const aoa = [[titulo, '', '', '', '', '', '', '', totLabel, ...tots], cab, ...filas];
      const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = cab.map((h, i) => ({ wch: i === 4 ? 22 : i < 9 ? 10 : 7 }));
      return ws;
    };
    const sum = (a) => a.reduce((x, y) => x + y, 0), cnt = (a) => a.length, avg = (a) => (a.length ? Math.round((sum(a) / a.length) * 10000) / 10000 : 0);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, hoja('IP DIARIO', 'TOTAL UNIDADES DISPONIBLE', 0, null, sum), 'IP ' + anio);
    XLSX.utils.book_append_sheet(wb, hoja('VENTA DIARIA', 'TOTAL UNIDADES VENDIDAS', 1, null, sum), 'V Diaria');
    XLSX.utils.book_append_sheet(wb, hoja('IP NEGATIVO', 'TOTAL COMBINACIONES IP NEGATIVO', 0, (v) => (v < 0 ? v : ''), cnt), 'IP Negativos');
    XLSX.utils.book_append_sheet(wb, hoja('IP 0', 'TOTAL COMBINACIONES IP 0', 0, (v) => (v === 0 ? 0 : ''), cnt), 'IP 0');
    XLSX.utils.book_append_sheet(wb, hoja('INSTOCK', 'INSTOCK', 2, null, avg), 'INSTOCK');
    return wb;
  }
  function pintarExportar() {
    const el = $('#v-exportar');
    const anios = [...new Set(fechas().map((f) => f.slice(0, 4)))].sort().reverse();
    el.innerHTML = `<div class="card"><h2>IP Diario Anual</h2><p class="sub">Las pestañas de tu archivo: IP, V Diaria, IP Negativos, IP 0 e INSTOCK, una columna por día y una fila por combinación tienda × ítem (ya regularizada). Por ahora con formato sencillo; los colores y formatos de tu plantilla llegan en la Fase 3.</p>
      <div class="fila"><select id="xAnio">${anios.map((a) => `<option>${a}</option>`).join('')}</select><button class="btn" id="xIP" ${anios.length ? '' : 'disabled'}>Generar IP Diario Anual</button></div><p class="msg" id="xMsg"></p></div>
      <div class="card"><h2>Promedios de venta</h2><p class="sub">El promedio de ${NSEM()} semanas por combinación (lo que compartes cada semana).</p><button class="btn" id="xProm">Excel de promedios</button></div>`;
    $('#xIP').onclick = async () => { const a = $('#xAnio').value; $('#xMsg').textContent = 'Armando el libro…'; await new Promise((r) => setTimeout(r, 30)); const wb = excelIPAnual(a); if (!wb) { $('#xMsg').textContent = 'No hay datos de ese año.'; return; } await guardarLibro(wb, `IP Diario Anual ${a}.xlsx`); $('#xMsg').textContent = 'Listo.'; };
    $('#xProm').onclick = () => { const P = promedios(); const rows = [...P.m.entries()].map(([k, v]) => { const [s, it] = k.split('|'), t = tienda(s); return { s: +s, nombre: t.nombre, formato: t.formato, it, clave: claveVis(it), ...v }; }).filter((r) => r.prom != null).sort((a, b) => a.s - b.s || a.clave.localeCompare(b.clave)); excelPromedios(P, rows); };
  }

  function pintarBase() {
    const el = $('#v-base'), fs = fechas(), fo = conOH();
    const crudos = fs.filter((f) => DIAS.get(f).fuente === 'crudo').length, hist = fs.filter((f) => DIAS.get(f).fuente === 'hist').length;
    const sinMaestro = new Set(); if (UI.dia) Object.keys(DIAS.get(UI.dia).c).forEach((k) => { const s = k.split('|')[0]; if (!TI.has(s)) sinMaestro.add(s); });
    el.innerHTML = `<div class="card"><h2>Estado de la base</h2>
      <div class="kpis"><div class="kpi"><small>Días con OH</small><b>${n0(fo.length)}</b><span>${fo.length ? corta(fo[0]) + '/' + fo[0].slice(0, 4) + ' al ' + corta(fo[fo.length - 1]) + '/' + fo[fo.length - 1].slice(0, 4) : '—'}</span></div>
      <div class="kpi"><small>De crudos diarios</small><b>${n0(crudos)}</b><span>regularizados por la app</span></div>
      <div class="kpi"><small>De la historia</small><b>${n0(hist)}</b><span>IP Diario Anual importado</span></div>
      <div class="kpi"><small>Tiendas sin maestro</small><b>${n0(sinMaestro.size)}</b><span>${[...sinMaestro].slice(0, 6).join(', ')}</span></div></div>
      <div class="fila"><button class="btn" id="bAct">Actualizar desde Crudos</button>
      <label class="btn sec" style="cursor:pointer">Importar historia (.json)…<input type="file" id="bHist" accept=".json,application/json" hidden></label>
      <button class="btn sec" id="bBorrar">Vaciar la base</button></div>
      <p class="msg${UI.msgErr ? ' err' : ''}" id="baseMsg">${esc(UI.msg || '')}</p></div>
      <div class="card"><h2>Cómo se arma</h2><p class="sub" style="margin:0">1. Cada mañana carga en <b>Documentos</b> el reporte «PANISA OH Semanal» de Retail Link: lo guarda en Crudos/Walmart OH diario como OH_&lt;día del cierre&gt;.xlsx.<br>2. Aquí, <b>Actualizar desde Crudos</b> lee los que falten: regulariza las tiendas que reportan el ítem del otro canal, toma la venta de cada día de la semana y calcula el OH cuando Walmart repite el del día anterior (con el crudo de cierre de Despachos diarios).<br>3. La historia del año se importa una sola vez (archivo Historia_WM_2026.json, sacado de tu IP Diario Anual).<br>Respaldo: el botón <b>Respaldo</b> del Centro incluye esta base.</p></div>`;
    $('#bAct').onclick = () => actualizarDesdeCrudos(true);
    $('#bHist').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importarHistoria(f); };
    $('#bBorrar').onclick = async () => { if (!confirm('¿Vaciar toda la base de Walmart Análisis? (Los crudos y la historia siguen en tus carpetas y se pueden volver a cargar.)')) return; await tx('dias', 'readwrite', (s) => s.clear()); await metaSet('procesados', {}); DIAS.clear(); UI.dia = null; pintarTodo(); };
  }

  function estado() {
    const fo = conOH();
    $('#estadoBase').textContent = fo.length ? `Base: ${n0(fo.length)} días con OH · último cierre ${corta(fo[fo.length - 1])}/${fo[fo.length - 1].slice(0, 4)} (semana WM ${semWM(deIso(fo[fo.length - 1]))})` : 'La base está vacía: ve a «Base de datos».';
  }
  function pintarTodo() {
    const fo = conOH(); if (!UI.dia || !DIAS.has(UI.dia)) UI.dia = fo[fo.length - 1] || null;
    estado();
    ({ resumen: pintarResumen, inventario: pintarInventario, promedios: pintarPromedios, exportar: pintarExportar, base: pintarBase })[UI.vista]();
  }
  document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => {
    UI.vista = b.dataset.v;
    document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', x === b));
    document.querySelectorAll('section[id^="v-"]').forEach((s) => s.classList.toggle('oculto', s.id !== 'v-' + UI.vista));
    pintarTodo();
  });

  (async function iniciar() {
    cargarItems(); cargarTiendas();
    try { DB = await abrir(); await cargarDias(); }
    catch (e) { $('#estadoBase').textContent = 'No se pudo abrir la base del navegador: ' + (e.message || e); return; }
    pintarTodo();
    /* Al abrir, si ya hay permiso sobre Crudos, se procesan los crudos nuevos sin preguntar. */
    if (await carpetaCrudos(false)) await actualizarDesdeCrudos(false);
  })();
  window.WalmartAnalisis = { procesarOH, leerOH, importarHistoria, promedios, excelIPAnual, DIAS, filasDia };
})();
