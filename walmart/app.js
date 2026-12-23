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
  const corta = (s) => { if (!s) return '—'; const f = deIso(s); return DSEM[f.getDay()] + ' ' + p2(f.getDate()) + '/' + ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'][f.getMonth()]; };
  const MESES_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ---------- maestros ---------- */
  function items() {
    const l = lsGet('rz.itemsWM', null) || window.ITEMS_INICIAL || [];
    return l.filter((x) => x && x.item).map((x) => ({ ...x, item: String(x.item).replace(/\.0+$/, ''), clave: String(x.clave || '').toUpperCase(), tipo: String(x.tipo || (/cross/i.test(x.canal) ? '33' : '37')) }));
  }
  let IT = null; // item → {clave, tipo, cid, desc}
  let CONTRA = null; // 'clave|tipo' → item
  function cargarItems() {
    IT = new Map(); CONTRA = new Map(); cambio();
    items().forEach((x) => { IT.set(x.item, x); const k = x.clave + '|' + x.tipo; if (!CONTRA.has(k) || x.activo) CONTRA.set(k, x.item); });
  }
  /* Tienda → { tipo 33|37, canal, formato, nombre, gln, estado, dirección, nota }. */
  let TI = null;
  function cargarTiendas() {
    TI = new Map(); cambio();
    /* El maestro único del Centro (maestro-tiendas.js): STRNBR + los cambios hechos en Tiendas. */
    Object.entries(window.RZTiendas.lista()).forEach(([s, t]) => TI.set(s, { ...t, canal: t.canal || '', formato: t.formato || '', nombre: t.nombre || '', estado: t.estado || '' }));
    window.RZTiendas.publicar();
  }
  const tiendaActiva = (t) => !/inactiv/i.test(t.estado || '');
  const tienda = (s) => TI.get(String(s)) || { tipo: null, canal: '', formato: '', nombre: '' };
  const claveVis = (item) => { const x = IT.get(String(item)); return x ? x.clave + (x.tipo === '33' ? ' CD' : '') : 'Item ' + item; };
  const claveDe = (item) => { const x = IT.get(String(item)); return x ? x.clave : ''; };

  /* ---------- base (IndexedDB) ---------- */
  let DB = null;
  const abrir = () => new Promise((ok, mal) => {
    const r = indexedDB.open('walmart_base', 2);
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('dias')) db.createObjectStore('dias', { keyPath: 'iso' }); if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta'); if (!db.objectStoreNames.contains('semanas')) db.createObjectStore('semanas', { keyPath: 'wm' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
  const tx = (st, modo, fn) => new Promise((ok, mal) => { const t = DB.transaction(st, modo); const r = fn(t.objectStore(st)); t.oncomplete = () => ok(r instanceof IDBRequest ? r.result : r); t.onerror = () => mal(t.error); t.onabort = () => mal(t.error); });
  const metaGet = (k) => tx('meta', 'readonly', (s) => s.get(k));
  const metaSet = (k, v) => tx('meta', 'readwrite', (s) => s.put(v, k));
  const DIAS = new Map(); // iso → registro
  /* Rapidez: los cálculos pesados se guardan hasta que cambian los datos (VER), y cada pantalla
     sólo se vuelve a dibujar si cambió algo desde la última vez que se vio. */
  let VER = 0; const MEMO = new Map();
  const cambio = () => { VER++; MEMO.clear(); };
  const memo = (k, fn) => { if (!MEMO.has(k)) MEMO.set(k, fn()); return MEMO.get(k); };
  async function cargarDias() {
    DIAS.clear();
    const todos = await tx('dias', 'readonly', (s) => s.getAll());
    todos.forEach((d) => DIAS.set(d.iso, d)); cambio();
  }
  async function guardarDias(lista) {
    await new Promise((ok, mal) => { const t = DB.transaction('dias', 'readwrite'); const s = t.objectStore('dias'); lista.forEach((d) => s.put(d)); t.oncomplete = ok; t.onerror = () => mal(t.error); });
    lista.forEach((d) => DIAS.set(d.iso, d)); cambio();
  }
  const fechas = () => memo('fechas', () => [...DIAS.keys()].sort());
  const conOH = () => memo('conOH', () => fechas().filter((f) => Object.values(DIAS.get(f).c).some((v) => v[0] != null)));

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
  /** Fecha en que se pidió el reporte de Retail Link («Requested …: (K1) 2026 12 12, 08:26»), o null. */
  function pedidoDe(buf) {
    try {
      const wb = XLSX.read(buf, { type: 'array', dense: true, sheetRows: 12 });
      const filas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
      const t = filas.map((f) => (f || []).filter((c) => c != null).join(' ')).join(' ');
      const m = t.match(/Requested[^:]*:\s*\([^)]*\)\s*(\d{4})\s+(\d{2})\s+(\d{2})/i);
      return m ? m[1] + '-' + m[2] + '-' + m[3] : null;
    } catch (_) { return null; }
  }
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
  /* Caché de los crudos de despacho ya leídos (en la base, no en localStorage: pesa). */
  const cacheDesp = async () => (await metaGet('despCache')) || {};
  async function guardarCacheDesp(c) { const lim = Date.now() - 150 * DIA; Object.keys(c).forEach((k) => { if ((c[k].t || 0) < lim) delete c[k]; }); await metaSet('despCache', c); }
  const UMBRAL_REP = 0.25; // proporción de combinaciones con el mismo OH que el día anterior
  /* Lee (con caché) los crudos de despacho de un mes: por archivo, lo despachado por fecha|tienda|clave
     y por OC (para el Fill Rate de tiendas directas). */
  async function despachosMes(crudos, mes, cache) {
    const out = [];
    let dir; try { dir = await sub(crudos, 'Despachos diarios/' + mes); } catch (_) { return out; }
    for await (const [n, h] of dir.entries()) {
      if (h.kind !== 'file' || !/\.xls[xm]?$/i.test(n) || n.startsWith('~$')) continue;
      const f = await h.getFile(); const k = mes + '/' + n + '|' + f.size + '|' + f.lastModified;
      if (!cache[k] || !cache[k].ocs) {
        try {
          const a = window.Core.leerLibro(new Uint8Array(await f.arrayBuffer()), n, XLSX);
          const m = {}, ocs = {};
          a.lineas.forEach((l) => {
            const t = String(l.tienda || '').replace(/^0+/, ''), cl = String(l.codigo).toUpperCase();
            if (t && l.tipo !== 'Cambios') { const kk = l.fecha + '|' + t + '|' + cl; m[kk] = (m[kk] || 0) + (l.cantidad || 0); }
            const oc = String(l.oc || '').replace(/\.0+$/, '');
            if (/^\d{6,}$/.test(oc) && !/^0+$/.test(oc)) { const o = ocs[oc] || (ocs[oc] = { t, f: l.fecha, c: {} }); if (l.fecha > o.f) o.f = l.fecha; o.c[cl] = (o.c[cl] || 0) + (l.cantidad || 0); }
          });
          cache[k] = { t: f.lastModified, fecha: a.fecha, m, ocs };
        } catch (_) { cache[k] = { t: f.lastModified, m: {}, ocs: {} }; }
      }
      out.push(cache[k]);
    }
    return out;
  }
  async function despachosDe(crudos, dia) {
    if (!crudos || !window.Core || !window.Core.leerLibro) return null;
    const cache = await cacheDesp();
    let mejor = null;
    for (const mes of new Set([dia.slice(0, 7), sumarIso(dia, 1).slice(0, 7)])) {
      /* El AM y el cierre repiten líneas: de cada fecha vale el archivo más nuevo. */
      for (const x of await despachosMes(crudos, mes, cache)) if (x.fecha === dia && (!mejor || x.t > mejor.t)) mejor = x;
    }
    await guardarCacheDesp(cache);
    if (!mejor) return null;
    const out = {};
    Object.entries(mejor.m).forEach(([kk, v]) => { const [fe, t, cl] = kk.split('|'); if (fe === dia) out[t + '|' + cl] = v; });
    return out;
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
    await guardarStatus(dia, 'OH diario ' + dia, filas);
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
      if (repetido && a.oh >= 0 && p && ohWMprev != null && p[0] != null && a.oh === ohWMprev) {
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
      /* El crudo trae la semana completa a la fecha: manda sobre la venta de esos días. */
      for (const k of Object.keys(r1.c)) if (!agg.has(k) && r1.c[k][1] != null) { const v = r1.c[k].slice(); v[1] = null; r1.c[k] = v; }
      for (const [k, a] of agg) { const v = r1.c[k] ? r1.c[k].slice() : [null, null, null, 0, null]; v[1] = a.d[j]; r1.c[k] = v; }
      cambios.push(r1);
    }
    await guardarDias(cambios);
    return { combos: agg.size, cruces, calc, est, repetido: reg.repetido };
  }

  async function actualizarDesdeCrudos(pedir) {
    const msg = { set className(v) { UI.msgErr = /err/.test(v); const e = $('#baseMsg'); if (e) e.className = v; }, set textContent(v) { UI.msg = v; const e = $('#baseMsg'); if (e) e.textContent = v; const eb = $('#estadoBase'); if (eb && /^(Procesando|Buscando)/.test(v)) eb.textContent = v; } };
    msg.className = 'msg'; msg.textContent = 'Buscando crudos OH diarios en la carpeta Crudos…';
    const crudos = await carpetaCrudos(pedir);
    if (!crudos) { if (msg) { msg.className = 'msg err'; msg.textContent = 'No tengo acceso a la carpeta Crudos. Elígela en Documentos y vuelve a intentar («Actualizar» pide permiso).'; } return; }
    const proc = (await metaGet('procesados')) || {};
    const lista = [];
    const juntar = async (carpeta, rx, tipo, recursivo) => {
      let raiz; try { raiz = await sub(crudos, carpeta); } catch (_) { return; }
      const ver = async (dh) => { for await (const [n, h] of dh.entries()) {
        if (h.kind === 'directory') { if (recursivo) await ver(h); continue; }
        const m = n.match(rx); if (!m) continue;
        const f = await h.getFile(), key = tipo === 'oh' ? n : (tipo === 'sem' ? 'sem2' : tipo) + ':' + n,  /* sem2: se vuelven a leer una vez para sacar el OH del viernes */ sello = f.lastModified + '|' + f.size;
        if (proc[key] === sello) continue;
        lista.push({ tipo, id: m[1], n, h, key, sello });
      } };
      await ver(raiz);
    };
    await juntar('Walmart OH diario', /^OH_(\d{4}-\d{2}-\d{2})\.xlsx$/i, 'oh', true);
    await juntar('Walmart venta', /^OH_WM(\d{6})\.xlsx$/i, 'sem', false);
    await juntar('Devoluciones Walmart', /^Dev_SMWM_(\d{6})\.xlsx$/i, 'dev', false);
    await juntar('Walmart Item Status', /^CombStatus_(\d{4}-\d{2}-\d{2})\.xlsx$/i, 'cst', false);
    /* Primero los OH diarios en orden; luego el cierre de cada semana (manda en la venta) y las devoluciones. */
    const pri = { oh: 0, sem: 1, dev: 2, cst: 3 };
    lista.sort((a, b) => pri[a.tipo] - pri[b.tipo] || a.id.localeCompare(b.id));
    if (!lista.length) { msg.textContent = 'La base ya está al día con los crudos de la carpeta.'; pintarTodo(); return; }
    const res = [];
    const ultimo = conOH().slice(-1)[0];
    try {
    for (const x of lista) {
      msg.textContent = `Procesando ${x.n} (${res.length + 1} de ${lista.length})…`;
      try {
        const { buf } = await leerArchivo(x.h);
        if (x.tipo === 'oh') {
          const filas = leerOH(buf), desp = await despachosDe(crudos, x.id);
          const r = await procesarOH(x.id, x.n, filas, desp);
          res.push(`${corta(x.id)}: ${n0(r.combos)} combinaciones${r.repetido ? ` · Walmart repitió el OH en ${pc(r.repetido)}: se recalculó` : ''} · ${r.cruces} cruces regularizados${r.calc ? ' · ' + r.calc + ' OH calculados' : ''}${r.est ? ' · ' + r.est + ' OH estimados' : ''}${desp ? '' : ' · sin crudo de despacho de ese día'}`);
        } else if (x.tipo === 'sem') {
          const filasS = leerOH(buf);
          const n = await procesarVentaSemana(x.id, x.n, filasS);
          res.push(`Semana ${x.id}: venta de sábado a viernes cerrada con «Inv Semana Anterior» (${n0(n)} combinaciones)`);
          /* El sábado no hay OH diario (la semana nueva empieza): el OH al cierre del viernes sale de este
             mismo reporte (Curr Str On Hand Qty), si se pidió el sábado y no hay un OH diario de ese viernes. */
          const vie = rangoWM(x.id).hasta, ped = pedidoDe(buf), yaVie = DIAS.get(vie);
          if (ped === sumarIso(vie, 1) && !(yaVie && yaVie.fuente === 'crudo' && !yaVie.deSemana)) {
            const r = await procesarOH(vie, x.n, filasS, await despachosDe(crudos, vie));
            const g = DIAS.get(vie); if (g) { await guardarDias([{ ...g, deSemana: true }]); }
            res.push(`${corta(vie)}: OH al cierre tomado del «Inv Semana Anterior» (${n0(r.combos)} combinaciones${r.repetido ? ` · Walmart repitió el OH en ${pc(r.repetido)}: se recalculó` : ''})`);
          }
        } else if (x.tipo === 'cst') {
          const filasC = leerCombStatus(buf);
          const ok = await guardarCST(x.id, x.n, filasC);
          res.push(ok ? `Combination Status del ${corta(x.id)}: ${n0(filasC.length)} combinaciones (pestaña Combinaciones)` : `${x.n}: hay uno más reciente, no se tomó`);
        } else {
          const n = await procesarDev(x.id, x.n, leerDev(buf));
          res.push(`Semana ${x.id}: ${n0(n)} líneas de devoluciones`);
        }
        proc[x.key] = x.sello;
        if (res.length % 10 === 0) await metaSet('procesados', proc);
      } catch (e) { res.push(`${x.n}: no se pudo leer (${e.message || e})`); }
    }
    await metaSet('procesados', proc);
    publicarPromedios();
    if (msg) msg.textContent = 'Listo.\n' + res.join('\n');
    } catch (e) { msg.className = 'msg err'; msg.textContent = 'Se detuvo la actualización: ' + (e.message || e) + (res.length ? '\n' + res.join('\n') : ''); }
    finally {
      /* Si estabas viendo el último cierre, pasa al nuevo. */
      const fo = conOH(); if (!UI.dia || UI.dia === ultimo) UI.dia = fo[fo.length - 1] || UI.dia;
      UI.actualizando = false; pintarTodo();
    }
  }

  /* ---------- historia (IP Diario Anual → .json) ---------- */
  async function importarHistoria(file) {
    const msg = { set className(v) { UI.msgErr = /err/.test(v); const e = $('#baseMsg'); if (e) e.className = v; }, set textContent(v) { UI.msg = v; const e = $('#baseMsg'); if (e) e.textContent = v; } };
    msg.className = 'msg'; msg.textContent = 'Leyendo la historia…';
    try {
      const h = JSON.parse(await file.text());
      if (h && Array.isArray(h.semanas) && Array.isArray(h.dev)) { await importarHistoriaSemanal(h, msg); pintarTodo(); return; }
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
  function promedios() { return memo('prom', promediosCalc); }
  function promediosCalc() {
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

  /* =================== Fase 2: lo semanal ===================
     - Venta semanal: suma de la venta diaria de la base (sábado a viernes). El reporte «Inv Semana Anterior»
       (Crudos/Walmart venta/OH_WM<sem>.xlsx) cierra la semana: su venta de sábado a viernes manda.
     - Devoluciones: Crudos/Devoluciones Walmart/Dev_SMWM_<sem>.xlsx (VC + devolución de cliente), regularizadas
       al ítem del canal de la tienda. Historia: DEV SEMANAL de DB 2026 (Historia_WM_2026_semanal.json).
     - Fill Rate CD: por OC, Pedido OC (F) contra Enviar (H) de la pestaña OC Table de los Excel de cálculo de
       envío (la carpeta que tiene vinculada Entregas a CEDI). Fill Rate Directo: OC Walmart a tienda contra lo
       despachado con ese número de OC (Documentos + crudos diarios de despacho, como en Resumen de Rutas).
     Registro por semana: { wm, desde, hasta, dev: { 'tienda|item': [vc, cliente, total] }, devArchivo, frHist } */
  const SEM = new Map();
  async function cargarSemanas() { SEM.clear(); (await tx('semanas', 'readonly', (st) => st.getAll())).forEach((w) => SEM.set(w.wm, w)); cambio(); }
  async function guardarSemanas(lista) {
    await new Promise((ok, mal) => { const t = DB.transaction('semanas', 'readwrite'); const st = t.objectStore('semanas'); lista.forEach((w) => st.put(w)); t.oncomplete = ok; t.onerror = () => mal(t.error); });
    lista.forEach((w) => SEM.set(w.wm, w)); cambio();
  }
  const rangoWM = (wm) => { const y = +String(wm).slice(0, 4), w = +String(wm).slice(4); const d = sumar(inicioWM(y), (w - 1) * 7); return { wm: String(wm), desde: iso(d), hasta: iso(sumar(d, 6)) }; };
  const semana = (wm) => SEM.get(String(wm)) || { ...rangoWM(wm), dev: {} };

  function leerDev(buf) {
    const wb = XLSX.read(buf, { type: 'array', dense: true });
    const filas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
    const hi = filas.findIndex((f, i) => i < 40 && f && f.map(norm).includes('storenbr') && f.map(norm).includes('devtotal'));
    if (hi < 0) throw new Error('No es el reporte de devoluciones (falta DEV TOTAL).');
    const e = filas[hi].map(norm), ix = (n) => e.indexOf(n);
    const c = { s: ix('storenbr'), i: ix('itemnbr'), vc: ix('strvcqty'), cl: ix('totalcustomeritemreturn'), t: ix('devtotal') };
    const out = [];
    for (let r = hi + 1; r < filas.length; r++) { const f = filas[r]; if (!f || f[c.s] == null || f[c.i] == null) continue; const s = String(f[c.s]).replace(/\.0+$/, ''); if (!/^\d+$/.test(s)) continue; out.push({ s, it: String(f[c.i]).replace(/\.0+$/, ''), vc: +f[c.vc] || 0, cl: +f[c.cl] || 0, t: +f[c.t] || 0 }); }
    return out;
  }
  async function procesarDev(wm, archivo, filas) {
    const w = { ...semana(wm), dev: {}, devArchivo: archivo, devCargado: new Date().toISOString() };
    filas.forEach((r) => {
      const it = IT.has(r.it) ? itemReg(r.s, r.it, IT.get(r.it).tipo).it : r.it;
      const k = r.s + '|' + it, a = w.dev[k] || [0, 0, 0];
      a[0] += r.vc; a[1] += r.cl; a[2] += r.t; w.dev[k] = a;
    });
    await guardarSemanas([w]);
    return filas.length;
  }
  /* «Inv Semana Anterior»: la venta de los 7 días de esa semana manda sobre la de los crudos diarios. */
  async function procesarVentaSemana(wm, archivo, filas) {
    const r = rangoWM(wm), agg = new Map();
    filas.forEach((x) => { const { it } = itemReg(x.s, x.it, x.ty); const k = x.s + '|' + it; const a = agg.get(k) || [0, 0, 0, 0, 0, 0, 0]; x.d.forEach((v, j) => { a[j] += v; }); agg.set(k, a); });
    const cambios = [];
    for (let j = 0; j < 7; j++) {
      const d = sumarIso(r.desde, j), r0 = DIAS.get(d) || { iso: d, fuente: 'venta', c: {} }, r1 = { ...r0, c: { ...r0.c }, cierreSemana: archivo };
      for (const k of Object.keys(r1.c)) if (!agg.has(k) && r1.c[k][1] != null) { const v = r1.c[k].slice(); v[1] = null; r1.c[k] = v; }
      for (const [k, a] of agg) { const v = r1.c[k] ? r1.c[k].slice() : [null, null, null, 0, null]; v[1] = a[j]; r1.c[k] = v; }
      cambios.push(r1);
    }
    await guardarDias(cambios);
    return agg.size;
  }
  async function importarHistoriaSemanal(h, msg) {
    const ws = new Map();
    (h.semanas || []).forEach((wm) => { const w = SEM.get(wm); ws.set(wm, w && w.devArchivo ? null : { ...semana(wm), dev: {}, devArchivo: '', devHist: h.origen || 'historia' }); });
    (h.dev || []).forEach((c) => Object.entries(c.d || {}).forEach(([wm, v]) => { const w = ws.get(wm); if (!w || !v) return; const k = c.s + '|' + c.i, a = w.dev[k] || [0, 0, 0]; a[2] += v; w.dev[k] = a; }));
    Object.entries(h.fr || {}).forEach(([wm, fr]) => { let w = ws.get(wm); if (w === null) w = { ...SEM.get(wm) }; if (!w) w = { ...semana(wm), dev: {} }; w.frHist = fr; ws.set(wm, w); });
    await guardarSemanas([...ws.values()].filter(Boolean));
    msg.textContent = `Historia semanal importada: devoluciones de ${n0((h.semanas || []).length)} semanas y Fill Rate de ${n0(Object.keys(h.fr || {}).length)}. Las semanas que ya venían de un crudo no se tocaron.`;
  }

  /* ---------- Fill Rate ---------- */
  async function carpetaCalculosCD() {
    try {
      const db = await new Promise((ok, mal) => { const r = indexedDB.open('envios-cd'); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
      if (!db.objectStoreNames.contains('templates')) { db.close(); return null; }
      const recs = await new Promise((ok) => { const q = db.transaction('templates').objectStore('templates').getAll(); q.onsuccess = () => ok(q.result || []); q.onerror = () => ok([]); });
      db.close();
      const rec = recs.find((r) => r.kind === 'calculos' && r.handle);
      return rec ? rec.handle : null;
    } catch (_) { return null; }
  }
  const nombreCalculo = (n) => { const m = /^(\d{1,2})[_\s.-]+(\d{1,2})[_\s.-]+(?:[a-záéíóúñ]+[_\s.-]+)?(\d{4})[_\s.-]+panisa[_\s.-]*(\d)/i.exec(n.normalize('NFC')); return m && +m[1] <= 12 ? { fecha: m[3] + '-' + p2(m[1]) + '-' + p2(m[2]), suf: m[4] } : null; };
  /* Excel de cálculo de envío → { oc, fecha, ped, env, ok } con la pestaña OC Table (F = Pedido OC, H = Enviar). */
  function leerCalculo(buf, info) {
    let wb = XLSX.read(buf, { type: 'array', sheets: ['OC Table', 'Formulario de Entrega'], dense: true });
    let nOC = wb.SheetNames.find((n) => n.trim().toLowerCase() === 'oc table' && wb.Sheets[n]);
    if (!nOC) { wb = XLSX.read(buf, { type: 'array', dense: true }); nOC = wb.SheetNames.find((n) => n.trim().toLowerCase() === 'oc table'); }
    if (!nOC) return null;
    const f = XLSX.utils.sheet_to_json(wb.Sheets[nOC], { header: 1, raw: true, defval: null });
    let ped = 0, env = 0, ok = 0;
    for (let r = 2; r < f.length; r++) { const x = f[r]; if (!x) continue; const F = +x[5] || 0, H = +x[7] || 0; if (F <= 0) continue; ped += F; env += H; ok += Math.min(F, H); }
    const nF = wb.SheetNames.find((n) => n.trim().toLowerCase() === 'formulario de entrega');
    let oc = '';
    if (nF) { const c = wb.Sheets[nF]['D8'] || (wb.Sheets[nF]['!data'] && wb.Sheets[nF]['!data'][7] && wb.Sheets[nF]['!data'][7][3]); if (c && c.v != null) oc = String(c.v).replace(/\.0+$/, ''); }
    return ped > 0 ? { oc, fecha: info.fecha, suf: info.suf, ped, env, ok } : null;
  }
  async function frCD(pedir, msg) {
    const dir = await carpetaCalculosCD(); if (!dir) return { error: 'Entregas a CEDI no tiene vinculada la carpeta de cálculos de envío.' };
    let p = await dir.queryPermission({ mode: 'read' }); if (p !== 'granted' && pedir) p = await dir.requestPermission({ mode: 'read' });
    if (p !== 'granted') return { error: 'Falta permiso para leer la carpeta de cálculos de envío («' + dir.name + '»).' };
    const cache = (await metaGet('frCD')) || {}, files = [];
    const walk = async (h, depth) => { for await (const [n, e] of h.entries()) { if (e.kind === 'file' && /\.xlsm$/i.test(n) && !n.startsWith('~$')) { const i = nombreCalculo(n); if (i) files.push({ n, e, i }); } else if (e.kind === 'directory' && depth < 2) await walk(e, depth + 1); } };
    await walk(dir, 0);
    let leidos = 0;
    for (const x of files) {
      const f = await x.e.getFile(), k = x.n + '|' + f.size + '|' + f.lastModified;
      if (!(k in cache)) { if (msg) msg.textContent = `Leyendo cálculos de envío del CEDI: ${x.n}…`; try { cache[k] = leerCalculo(await f.arrayBuffer(), x.i); } catch (_) { cache[k] = null; } leidos++; }
    }
    const vivos = new Set(files.map((x) => x.n)); Object.keys(cache).forEach((k) => { if (!vivos.has(k.split('|')[0])) delete cache[k]; });
    await metaSet('frCD', cache);
    /* De cada OC vale el archivo más nuevo (se guarda varias veces). */
    const porOC = new Map();
    Object.entries(cache).forEach(([k, v]) => { if (!v) return; const id = v.oc || k.split('|')[0]; const t = +k.split('|')[2]; const a = porOC.get(id); if (!a || t > a._t) porOC.set(id, { ...v, _t: t }); });
    return { ocs: [...porOC.values()], leidos };
  }
  async function frDirecto(crudos, desde, hasta) {
    const ocs = {};
    try { const d = await sub(crudos, 'OC Walmart D'); for await (const [n, h] of d.entries()) { if (h.kind !== 'file' || !/^oc_\d{4}-\d{2}\.json$/.test(n)) continue; try { Object.assign(ocs, JSON.parse(await (await h.getFile()).text()).ocs || {}); } catch (_) {} } } catch (_) {}
    Object.assign(ocs, ((lsGet('rz.ocWM.D', { ocs: {} }) || {}).ocs) || {});
    const cache = await cacheDesp(), desp = {};
    const meses = new Set(); for (let f = sumarIso(desde, -7); f <= sumarIso(hasta, 3); f = sumarIso(f, 1)) meses.add(f.slice(0, 7));
    for (const mes of meses) for (const x of await despachosMes(crudos, mes, cache)) Object.entries(x.ocs || {}).forEach(([oc, v]) => { if (!desp[oc] || x.t >= desp[oc]._t) desp[oc] = { ...v, _t: x.t }; });
    await guardarCacheDesp(cache);
    const out = [];
    Object.values(ocs).forEach((o) => {
      if (!o.cancel || o.cancel < desde || o.cancel > hasta) return;
      const d = desp[o.po], ped = {};
      (o.lineas || []).forEach(([item, cant]) => { const c = claveDe(String(item).replace(/^0+/, '')) || 'Item ' + item; ped[c] = (ped[c] || 0) + cant; });
      let P = 0, E = 0, OK = 0;
      Object.entries(ped).forEach(([c, q]) => { const x = d ? d.c[c] || 0 : 0; P += q; E += x; OK += Math.min(q, x); });
      out.push({ oc: o.po, fecha: o.cancel, tienda: String(o.tienda || (d && d.t) || '').replace(/^0+/, ''), ped: P, env: E, ok: OK, despachada: !!d });
    });
    return out;
  }
  async function actualizarFR(pedir) {
    const msg = { set textContent(v) { UI.msgSem = v; const e = $('#semMsg'); if (e) e.textContent = v; } };
    msg.textContent = 'Calculando el Fill Rate…';
    const crudos = await carpetaCrudos(pedir);
    const fin = conOH().slice(-1)[0] || iso(new Date()), ini = sumarIso(fin, -7 * 26);
    const cd = await frCD(pedir, msg);
    const dir = crudos ? await frDirecto(crudos, ini, fin) : [];
    await metaSet('fr', { cd: cd.ocs || [], cdError: cd.error || '', dir, calculado: new Date().toISOString() });
    FR = await metaGet('fr'); cambio();
    msg.textContent = `Fill Rate al día: ${n0((cd.ocs || []).length)} OC del CEDI${cd.error ? ' (' + cd.error + ')' : ''} y ${n0(dir.length)} OC de tiendas directas${crudos ? '' : ' (sin acceso a Crudos)'}.`;
    pintarTodo();
  }
  let FR = null;
  /* Lo cerrado en Entregas a CEDI («Cerrar envío» o historial importado) manda sobre lo leído de los Excel de cálculo. */
  function cdConApp(lista) {
    const app = lsGet('rz.cedi.envios', {}) || {}, m = new Map(lista.map((o) => [String(o.oc), o]));
    Object.entries(app).forEach(([oc, a]) => { if (a && a.ped > 0) m.set(oc, { oc, fecha: a.f, suf: a.v, ped: a.ped, env: a.env, ok: a.ok, app: true, t: a.t || null }); });
    return [...m.values()];
  }
  function frSemana(wm) {
    const r = rangoWM(wm), w = SEM.get(String(wm)), h = (w && w.frHist) || {};
    const dentro = (o) => o.fecha >= r.desde && o.fecha <= r.hasta;
    const tot = (l) => { const P = l.reduce((a, o) => a + o.ped, 0), OK = l.reduce((a, o) => a + o.ok, 0); return P ? OK / P : null; };
    const cd = cdConApp((FR && FR.cd) || []).filter(dentro), di = ((FR && FR.dir) || []).filter(dentro);
    const frcd = cd.length ? tot(cd) : h.cd ?? null, frdi = di.length ? tot(di) : h.dir ?? null;
    const todos = cd.concat(di);
    return { cd, di, frcd, frdi, corp: todos.length && cd.length && di.length ? tot(todos) : h.corp ?? (cd.length ? frcd : di.length ? frdi : null), hist: !cd.length && !di.length && (h.cd != null || h.dir != null) };
  }

  /* ---------- números de la semana ---------- */
  function semanasConVenta() { return memo('scv', semanasConVentaCalc); }
  function semanasConVentaCalc() {
    const set = new Set(); fechas().forEach((f) => { if (Object.values(DIAS.get(f).c).some((v) => v[1] != null)) set.add(semWM(deIso(f))); });
    return [...set].sort();
  }
  function datosSemana(wm) { return memo('ds' + wm, () => datosSemanaCalc(wm)); }
  function datosSemanaCalc(wm) {
    const r = rangoWM(wm), venta = new Map();
    for (let f = r.desde; f <= r.hasta; f = sumarIso(f, 1)) { const d = DIAS.get(f); if (!d) continue; for (const [k, v] of Object.entries(d.c)) if (v[1] != null) venta.set(k, (venta.get(k) || 0) + v[1]); }
    const dev = (SEM.get(String(wm)) || {}).dev || {};
    const keys = new Set([...venta.keys(), ...Object.keys(dev)]);
    const filas = [...keys].map((k) => { const [s, it] = k.split('|'), t = tienda(s); const x = IT.get(it) || {}; return { k, s: +s, nombre: t.nombre, formato: t.formato || '—', canal: t.canal || (t.tipo === 33 ? 'CrossDock' : 'Directo'), it, clave: claveVis(it), base: x.clave || claveVis(it), vt: venta.get(k) || 0, dev: dev[k] ? dev[k][2] : 0, devVC: dev[k] ? dev[k][0] : 0, devCl: dev[k] ? dev[k][1] : 0 }; });
    return { ...r, filas, vt: filas.reduce((a, x) => a + x.vt, 0), dev: filas.reduce((a, x) => a + x.dev, 0), hayDev: Object.keys(dev).length > 0, dias: [0, 1, 2, 3, 4, 5, 6].filter((j) => DIAS.has(sumarIso(r.desde, j))).length };
  }
  const agrupar = (filas, key) => { const m = new Map(); filas.forEach((x) => { const g = typeof key === 'function' ? key(x) : x[key]; const a = m.get(g) || { g, vt: 0, dev: 0, n: 0, it: x.it, base: x.base, clave: x.clave }; a.vt += x.vt; a.dev += x.dev; a.n++; m.set(g, a); }); return [...m.values()]; };
  /* Acumulado del año de la base: desde la semana WM que contiene el 1 de enero. */
  function acumulado(wm) {
    const r = rangoWM(wm), y = +r.hasta.slice(0, 4), ini = semWM(deIso(y + '-01-01'));
    let vt = 0, dev = 0;
    semanasConVenta().filter((w) => w >= ini && w <= wm).forEach((w) => { const d = datosSemana(w); vt += d.vt; dev += d.dev; });
    return { ini, vt, dev, pct: vt ? dev / vt : null };
  }
  const ORDEN_TXT = ['S19', 'SR16', '5HM4', '6PC4', '10HR3', '10HD7', '5HD2', '5CHD', '1CHD', 'S13', 'S26', 'S11', 'S25'];
  const ordenClave = (a, b) => { const i = ORDEN_TXT.indexOf(a), j = ORDEN_TXT.indexOf(b); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || a.localeCompare(b); };
  const FMT_TXT = { Despensa: 'DF', Maxi: 'Maxis' };
  const pct2 = (v) => (v == null ? '—' : (v * 100).toFixed(2) + '%');
  /* El mensaje de WhatsApp, con el mismo formato que Kurt arma a mano (Textos WhatsApp.txt). */
  function textoWhatsApp(wm) {
    const D = datosSemana(wm), A = acumulado(wm), L = [], fmt = (n) => Math.round(n).toLocaleString('en-US');
    L.push(`Unidades vendidas semana ${wm} = ${fmt(D.vt)}`, '');
    const pf = agrupar(D.filas, 'formato'); ['Despensa', 'Paiz', 'Walmart', 'Maxi'].concat(pf.map((x) => x.g).filter((g) => !['Despensa', 'Paiz', 'Walmart', 'Maxi', '—'].includes(g))).forEach((g) => { const a = pf.find((x) => x.g === g); if (a) L.push(`Unidades vendidas semana ${FMT_TXT[g] || g} ${wm} = ${fmt(a.vt)}`); });
    L.push('');
    if (D.hayDev) {
      L.push(`Devoluciones Semana ${wm} = ${pct2(D.vt ? D.dev / D.vt : null)}`, `Devoluciones acumuladas = ${pct2(A.pct)}`, '');
      L.push(`Devoluciones por Semana por Canal de Distribución ${wm}`);
      const pc2 = agrupar(D.filas, 'canal');
      [['CrossDock', 'CrossDock'], ['Directo', 'Directas']].forEach(([c, t]) => { const a = pc2.find((x) => x.g === c); if (a) L.push(`${t} = ${pct2(a.vt ? a.dev / a.vt : null)}`); });
      L.push('');
    }
    agrupar(D.filas, 'base').sort((a, b) => ordenClave(a.g, b.g)).filter((a) => a.vt > 0).forEach((a) => L.push(`${a.g} ${wm} = ${fmt(a.vt)}`));
    if (D.hayDev) {
      agrupar(D.filas, 'base').sort((a, b) => ordenClave(a.g, b.g)).filter((a) => a.dev > 0).forEach((a) => {
        const di = D.filas.filter((x) => x.base === a.g && x.canal === 'Directo').reduce((s, x) => s + x.dev, 0), cd = a.dev - di;
        L.push('', `Devoluciones ${a.g} ${wm}`, `Directas = ${fmt(di)} unidades`, `CrossDock = ${fmt(cd)} unidades`, `Total ${fmt(a.dev)} unidades`);
      });
    }
    const F = frSemana(wm);
    if (F.frcd != null || F.frdi != null) L.push('', `Fill Rate semana ${wm}`, ...(F.frcd != null ? [`CEDI = ${pc(F.frcd)}`] : []), ...(F.frdi != null ? [`Directas = ${pc(F.frdi)}`] : []));
    return L.join('\n');
  }

  /* ---------- gráficas (canvas → imagen para compartir) ---------- */
  function graficaSemanas(sems) {
    const W = 1000, H = 460, S = 2, cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
    const g = cv.getContext('2d'); g.scale(S, S);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    const datos = sems.map((wm) => { const d = datosSemana(wm); return { wm, vt: d.vt, pct: d.hayDev && d.vt ? d.dev / d.vt : null, fr: frSemana(wm) }; });
    const L = 70, R = W - 70, T = 70, B = H - 60, maxV = Math.max(1, ...datos.map((d) => d.vt)) * 1.1, maxP = Math.max(0.05, ...datos.map((d) => d.pct || 0)) * 1.25;
    g.fillStyle = '#111'; g.font = 'bold 20px Arial'; g.fillText('PANISA · Walmart · venta semanal y devoluciones', L, 34);
    g.font = '13px Arial'; g.fillStyle = '#555'; g.fillText(`Semanas ${datos[0].wm} a ${datos[datos.length - 1].wm}`, L, 54);
    const bw = (R - L) / datos.length;
    g.strokeStyle = '#ddd'; g.lineWidth = 1; for (let i = 0; i <= 4; i++) { const y = B - (B - T) * i / 4; g.beginPath(); g.moveTo(L, y); g.lineTo(R, y); g.stroke(); g.fillStyle = '#777'; g.font = '11px Arial'; g.textAlign = 'right'; g.fillText(Math.round(maxV * i / 4).toLocaleString('en-US'), L - 6, y + 4); g.textAlign = 'left'; g.fillText((maxP * i / 4 * 100).toFixed(1) + '%', R + 6, y + 4); }
    datos.forEach((d, i) => { const x = L + i * bw + bw * 0.18, h = (B - T) * d.vt / maxV; g.fillStyle = '#334155'; g.fillRect(x, B - h, bw * 0.64, h); g.fillStyle = '#111'; g.font = '10px Arial'; g.textAlign = 'center'; g.fillText(Math.round(d.vt / 1000) + 'k', x + bw * 0.32, B - h - 5); g.fillStyle = '#555'; g.fillText(String(d.wm).slice(4), x + bw * 0.32, B + 16); });
    g.strokeStyle = '#B45309'; g.lineWidth = 2.5; g.beginPath(); let ini = false;
    datos.forEach((d, i) => { if (d.pct == null) return; const x = L + i * bw + bw / 2, y = B - (B - T) * d.pct / maxP; if (!ini) { g.moveTo(x, y); ini = true; } else g.lineTo(x, y); }); g.stroke();
    datos.forEach((d, i) => { if (d.pct == null) return; const x = L + i * bw + bw / 2, y = B - (B - T) * d.pct / maxP; g.fillStyle = '#B45309'; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); g.font = 'bold 10px Arial'; g.fillText((d.pct * 100).toFixed(1) + '%', x, y - 8); });
    g.textAlign = 'left'; g.font = '12px Arial'; g.fillStyle = '#334155'; g.fillRect(L, H - 26, 12, 12); g.fillStyle = '#111'; g.fillText('Unidades vendidas', L + 18, H - 16); g.fillStyle = '#B45309'; g.fillRect(L + 160, H - 22, 18, 4); g.fillStyle = '#111'; g.fillText('% devoluciones / venta', L + 184, H - 16);
    g.textAlign = 'center'; g.fillStyle = '#777'; g.fillText('Semana WM', (L + R) / 2, H - 40 + 22);
    return cv;
  }
  function graficaFR(sems) {
    const W = 1000, H = 400, S = 2, cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
    const g = cv.getContext('2d'); g.scale(S, S); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const datos = sems.map((wm) => ({ wm, ...frSemana(wm) }));
    const L = 60, R = W - 30, T = 70, B = H - 60, min = 0.5, meta = (+lsGet('rutas.frMeta', 95) || 95) / 100;
    g.fillStyle = '#111'; g.font = 'bold 20px Arial'; g.fillText('PANISA · Walmart · Fill Rate semanal', L, 34);
    g.font = '13px Arial'; g.fillStyle = '#555'; g.fillText(`Meta ${Math.round(meta * 100)}% · semanas ${datos[0].wm} a ${datos[datos.length - 1].wm}`, L, 54);
    const y = (v) => B - (B - T) * (Math.max(min, Math.min(1, v)) - min) / (1 - min), bx = (i) => L + (R - L) * (i + 0.5) / datos.length;
    g.strokeStyle = '#ddd'; for (let p = 0.5; p <= 1.0001; p += 0.1) { g.beginPath(); g.moveTo(L, y(p)); g.lineTo(R, y(p)); g.stroke(); g.fillStyle = '#777'; g.font = '11px Arial'; g.textAlign = 'right'; g.fillText(Math.round(p * 100) + '%', L - 6, y(p) + 4); }
    g.setLineDash([6, 4]); g.strokeStyle = '#15803D'; g.beginPath(); g.moveTo(L, y(meta)); g.lineTo(R, y(meta)); g.stroke(); g.setLineDash([]);
    [['frcd', '#334155', 'CEDI'], ['frdi', '#B45309', 'Directas']].forEach(([k, col], n) => {
      g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); let ini = false;
      datos.forEach((d, i) => { if (d[k] == null) return; if (!ini) { g.moveTo(bx(i), y(d[k])); ini = true; } else g.lineTo(bx(i), y(d[k])); }); g.stroke();
      datos.forEach((d, i) => { if (d[k] == null) return; g.fillStyle = col; g.beginPath(); g.arc(bx(i), y(d[k]), 3.5, 0, 7); g.fill(); });
      g.fillRect(L + n * 130, H - 22, 18, 4); g.fillStyle = '#111'; g.textAlign = 'left'; g.font = '12px Arial'; g.fillText(k === 'frcd' ? 'CEDI' : 'Directas', L + n * 130 + 24, H - 16);
    });
    g.textAlign = 'center'; g.fillStyle = '#555'; g.font = '10px Arial'; datos.forEach((d, i) => g.fillText(String(d.wm).slice(4), bx(i), B + 16));
    return cv;
  }
  /* Una tabla de la pantalla, tal como se ve (orden y columnas), en imagen para WhatsApp. */
  function tablaACanvas(tabla, titulo, sub) {
    const filas = [...tabla.querySelectorAll('tr')].filter((tr) => !tr.querySelector('td[colspan]'));
    const datos = filas.map((tr) => [...tr.children].map((c) => ({ t: c.textContent.replace(/\s+/g, ' ').trim(), r: c.classList.contains('r'), h: c.tagName === 'TH', b: !!c.querySelector('b') || tr.classList.contains('tot'), neg: !!(c.classList.contains('neg') || c.querySelector('.neg')), pos: !!(c.classList.contains('pos') || c.querySelector('.pos')) })))
      .filter((f) => f.some((c) => c.t));
    const nc = Math.max(...datos.map((f) => f.length)), K = 2, P = 14, RH = 26, F = '13px Arial';
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    g.font = 'bold ' + F;
    const anchos = Array.from({ length: nc }, (_, j) => Math.max(40, ...datos.map((f) => (f[j] ? g.measureText(f[j].t).width : 0))) + 20);
    const W = Math.max(anchos.reduce((a, b) => a + b, 0) + P * 2, 420), top = sub ? 62 : 46, H = top + datos.length * RH + P + 18;
    cv.width = W * K; cv.height = H * K; g.scale(K, K);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#111'; g.font = 'bold 16px Arial'; g.textBaseline = 'middle'; g.fillText(titulo, P, 22);
    if (sub) { g.fillStyle = '#666'; g.font = '12px Arial'; g.fillText(sub, P, 42); }
    datos.forEach((f, i) => {
      const y = top + i * RH, enc = f.every((c) => c.h), tot = f[0] && /^total/i.test(f[0].t) || f.every((c) => !c.t || c.b);
      g.fillStyle = enc ? '#1F2937' : i % 2 ? '#F3F4F6' : '#fff'; g.fillRect(P, y, W - P * 2, RH);
      if (tot && !enc) { g.strokeStyle = '#111'; g.lineWidth = 1; g.beginPath(); g.moveTo(P, y + 0.5); g.lineTo(W - P, y + 0.5); g.stroke(); }
      let x = P;
      f.forEach((c, j) => {
        g.font = (enc || c.b || tot ? 'bold ' : '') + F;
        g.fillStyle = enc ? '#fff' : c.neg ? '#B91C1C' : c.pos ? '#15803D' : '#111';
        g.textAlign = c.r ? 'right' : 'left'; g.fillText(c.t, c.r ? x + anchos[j] - 10 : x + 10, y + RH / 2);
        x += anchos[j];
      });
    });
    g.textAlign = 'left'; g.fillStyle = '#999'; g.font = '10px Arial'; g.fillText('Walmart Análisis · ' + RZFmt.hora(), P, H - 10);
    return cv;
  }
  function wireCompartir(el) {
    el.querySelectorAll('[data-share]').forEach((b) => {
      b.onclick = async () => {
        const card = b.closest('.card'), t = card && card.querySelector('table'); if (!t) return;
        const tit = b.dataset.share, cv = tablaACanvas(t, tit, b.dataset.sub || '');
        const r = await compartirCanvas(cv, tit.replace(/[\\/:]/g, '-').replace(/[*?"<>|·]/g, '').replace(/\s+/g, ' ').trim() + '.png');
        if (r) { b.title = r; b.classList.add('ok'); setTimeout(() => b.classList.remove('ok'), 2000); }
      };
    });
  }
  async function compartirCanvas(cv, nombre) {
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    const file = new File([blob], nombre, { type: 'image/png' });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: nombre }); return 'Compartida.'; } } catch (e) { if (e.name === 'AbortError') return ''; }
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); return 'Imagen copiada: pégala en WhatsApp.'; } catch (_) {}
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return 'Imagen descargada.';
  }

  /* ---------- pantalla «Semanal» ---------- */
  function pintarSemanal() {
    const el = $('#v-semanal'), sems = semanasConVenta();
    if (!sems.length) { el.innerHTML = '<div class="card"><p class="sub">Sin venta en la base todavía.</p></div>'; return; }
    const ultOH = conOH().slice(-1)[0] || ''; const completas = sems.filter((w) => rangoWM(w).hasta <= ultOH);
    if (!UI.sem || !sems.includes(UI.sem)) {
      // Por defecto: la semana WM anterior a la actual (hoy − 7 días); si no hay venta de esa semana, la más reciente antes de ella.
      const ant = semWM(new Date(Date.now() - 7 * DIA)), previas = sems.filter((w) => w <= ant);
      UI.sem = sems.includes(ant) ? ant : (previas[previas.length - 1] || completas[completas.length - 1] || sems[sems.length - 1]);
    }
    const D = datosSemana(UI.sem), A = acumulado(UI.sem), F = frSemana(UI.sem);
    const iA = sems.indexOf(UI.sem), prev = iA > 0 ? datosSemana(sems[iA - 1]) : null;
    const P5 = sems.slice(Math.max(0, iA - 5), iA).map((w) => datosSemana(w).vt), p5 = P5.length ? P5.reduce((a, b) => a + b, 0) / P5.length : null;
    const var_ = (a, b) => (a == null || !b ? '' : `<span class="${a / b - 1 < 0 ? 'neg' : 'pos'}">${a / b - 1 >= 0 ? '+' : ''}${((a / b - 1) * 100).toFixed(1)}%</span>`);
    const meta = (+lsGet('rutas.frMeta', 95) || 95) / 100, frc = (v) => (v == null ? '' : v >= meta ? 'pos' : 'neg');
    const pctDev = (a) => (a.vt ? a.dev / a.vt : null);
    const colsAg = (t) => [{ k: 'g', t, v: (a) => `<b>${esc(a.g)}</b>`, o: (a) => a.g }, { k: 'vt', t: 'Venta', r: 1, v: (a) => n0(a.vt), o: (a) => a.vt }, { k: 'dev', t: 'Devoluciones', r: 1, v: (a) => n0(a.dev), o: (a) => a.dev }, { k: 'pd', t: '% Dev.', r: 1, v: (a) => pct2(pctDev(a)), o: pctDev }];
    const colsClave = [C.clave, C.item, { k: 'vt', t: 'Venta', r: 1, v: (a) => n0(a.vt), o: (a) => a.vt }, { k: 'dev', t: 'Devoluciones', r: 1, v: (a) => n0(a.dev), o: (a) => a.dev }, { k: 'pd', t: '% Dev.', r: 1, v: (a) => pct2(pctDev(a)), o: pctDev }];
    const porItem = agrupar(D.filas, 'it').map((a) => ({ ...a, it: a.g }));
    const colsOC = [{ k: 'fecha', t: 'Entrega', v: (o) => corta(o.fecha), o: (o) => o.fecha }, { k: 'oc', t: 'OC', v: (o) => esc(o.oc), o: (o) => o.oc }, { k: 'suf', t: 'PANISA', v: (o) => esc(o.suf || ''), o: (o) => o.suf }, { k: 'ped', t: 'Pedido OC', r: 1, v: (o) => n0(o.ped), o: (o) => o.ped }, { k: 'env', t: 'Enviado', r: 1, v: (o) => n0(o.env), o: (o) => o.env }, { k: 'fr', t: 'Fill Rate', r: 1, v: (o) => `<span class="${frc(o.ok / o.ped)}">${pc(o.ok / o.ped)}</span>`, o: (o) => o.ok / o.ped }];
    const totOC = (l) => { const P = l.reduce((a, o) => a + o.ped, 0), E = l.reduce((a, o) => a + o.env, 0), OK = l.reduce((a, o) => a + o.ok, 0); return { fecha: 'Total', ped: n0(P), env: n0(E), fr: pc(P ? OK / P : null) }; };
    el.innerHTML = `<div class="card"><div class="fila" style="justify-content:space-between"><div><h2>Semana WM ${UI.sem} · ${corta(D.desde)} al ${corta(D.hasta)}</h2><p class="sub" style="margin:0">${D.dias < 7 ? `Semana incompleta: ${D.dias} de 7 días en la base. ` : ''}${D.hayDev ? '' : 'Sin devoluciones cargadas para esta semana (Dev_SMWM en Documentos). '}</p></div>
        <div class="fila"><label>Semana <select id="selSem">${sems.slice().reverse().map((w) => `<option${w === UI.sem ? ' selected' : ''}>${w}</option>`).join('')}</select></label><button class="btn sec" id="bFR">Actualizar Fill Rate</button></div></div>
      <div class="kpis" style="margin-top:12px">
        <div class="kpi"><small>Venta semana</small><b>${n0(D.vt)}</b><span>${prev ? 'vs sem. anterior ' + var_(D.vt, prev.vt) : ''}${p5 ? ' · vs prom. ' + P5.length + ' sem. ' + var_(D.vt, p5) : ''}</span></div>
        <div class="kpi"><small>Devoluciones</small><b>${D.hayDev ? n0(D.dev) : '—'}</b><span>${D.hayDev ? pct2(D.vt ? D.dev / D.vt : null) + ' de la venta' : 'sin crudo de la semana'}</span></div>
        <div class="kpi"><small>Devoluciones acumuladas</small><b>${pct2(A.pct)}</b><span>desde la semana ${A.ini} · meta 3.5%</span></div>
        <div class="kpi"><small>Fill Rate CEDI</small><b class="${frc(F.frcd)}">${pc(F.frcd)}</b><span>${F.cd.length ? F.cd.length + ' OC' : F.hist ? 'de la historia (DB)' : 'sin OC calculadas'}</span></div>
        <div class="kpi"><small>Fill Rate Directas</small><b class="${frc(F.frdi)}">${pc(F.frdi)}</b><span>${F.di.length ? F.di.length + ' OC a tienda' : F.hist ? 'de la historia (DB)' : 'sin OC'}</span></div>
        <div class="kpi"><small>Fill Rate Corporativo</small><b class="${frc(F.corp)}">${pc(F.corp)}</b><span>meta ${Math.round(meta * 100)}%</span></div>
      </div><p class="msg" id="semMsg">${esc(UI.msgSem || '')}</p></div>
      <div class="dos"><div class="card"><h2>Por formato</h2>${tablaHTML('semFmt', colsAg('Formato'), agrupar(D.filas, 'formato'), { orden: { k: 'vt', d: -1 } })}</div>
        <div class="card"><h2>Por canal de distribución</h2>${tablaHTML('semCanal', colsAg('Canal'), agrupar(D.filas, 'canal'), { orden: { k: 'vt', d: -1 } })}</div></div>
      <div class="card"><h2>Por clave</h2><p class="sub">Venta y devoluciones de la semana por clave e item (cada canal por separado).</p>${tablaHTML('semClave', colsClave, porItem, { orden: { k: 'vt', d: -1 }, total: { clave: 'Total', vt: n0(D.vt), dev: n0(D.dev), pd: pct2(D.vt ? D.dev / D.vt : null) } })}</div>
      <div class="card"><div class="fila" style="justify-content:space-between"><h2>Tendencia</h2><div class="fila"><label>Semanas <select id="nGraf">${[8, 13, 26, 52].map((n) => `<option${n === (UI.nGraf || 13) ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div></div>
        <div id="graf" style="margin-top:10px;display:grid;gap:10px"></div></div>
      <div class="card"><div class="fila" style="justify-content:space-between"><h2>Mensaje de WhatsApp</h2><div class="fila"><button class="btn" id="wCopiar">Copiar texto</button><button class="btn sec" id="wEnviar">Compartir</button></div></div>
        <textarea id="wTexto" style="width:100%;min-height:320px;margin-top:10px;background:var(--s2);color:var(--tx);border:1px solid var(--line2);border-radius:8px;padding:10px;font:13px/1.5 ui-monospace,Consolas,monospace">${esc(textoWhatsApp(UI.sem))}</textarea></div>
      <div class="card"><h2>Fill Rate por OC del CEDI · semana ${UI.sem}</h2><p class="sub">Pedido OC contra lo que quedó en Enviar en la pestaña OC Table de cada Excel de cálculo de envío.${FR && FR.cdError ? ' ' + esc(FR.cdError) : ''}${FR ? ' Calculado ' + RZFmt.hora(FR.calculado) + '.' : ' Presiona «Actualizar Fill Rate».'}</p>
        ${F.cd.length ? tablaHTML('frCD', colsOC, F.cd, { orden: { k: 'fecha', d: 1 }, total: totOC(F.cd) }) : '<p class="muted">Sin OC del CEDI en esta semana.</p>'}</div>`;
    wireTablas(el, pintarSemanal);
    $('#selSem').onchange = (e) => { UI.sem = e.target.value; pintarSemanal(); };
    $('#bFR').onclick = () => actualizarFR(true);
    const n = UI.nGraf || 13, ss = sems.filter((w) => w <= UI.sem).slice(-n);
    const c1 = graficaSemanas(ss), c2 = graficaFR(ss);
    [c1, c2].forEach((c) => { c.style.width = '100%'; c.style.borderRadius = '8px'; const w = document.createElement('div'); w.style.position = 'relative'; w.appendChild(c); $('#graf').appendChild(w); });
    $('#nGraf').onchange = (e) => { UI.nGraf = +e.target.value; pintarSemanal(); };
    $('#wCopiar').onclick = async () => { try { await navigator.clipboard.writeText($('#wTexto').value); $('#semMsg').textContent = 'Texto copiado: pégalo en WhatsApp.'; } catch (_) { $('#wTexto').select(); document.execCommand('copy'); } };
    /* Como Control de Producción: el menú Compartir del sistema (WhatsApp u otra app); si el equipo no lo
       tiene, el texto queda copiado. Nunca WhatsApp Web. */
    $('#wEnviar').onclick = async () => {
      const text = $('#wTexto').value;
      if (navigator.share && (!navigator.canShare || navigator.canShare({ text }))) {
        try { await navigator.share({ text }); $('#semMsg').textContent = 'Compartido.'; return; } catch (e) { if (e && e.name === 'AbortError') return; }
      }
      try { await navigator.clipboard.writeText(text); $('#semMsg').textContent = 'Este equipo no abrió el menú Compartir: el texto quedó copiado, pégalo en WhatsApp.'; }
      catch (_) { $('#semMsg').textContent = 'No se pudo compartir ni copiar: usa «Copiar texto».'; }
    };
  }

  /* ---------- pantalla ---------- */
  const UI = { vpClave: lsGet('wm.vpClave', ''), vpFmt: lsGet('wm.vpFmt', ''), vista: 'resumen', dia: null, filtro: { q: '', canal: '', formato: '', clave: '', item: '', solo: '' } };
  function filasDia(dia) { return memo('fd' + dia, () => filasDiaCalc(dia)); }
  function filasDiaCalc(dia) {
    const d = DIAS.get(dia); if (!d) return [];
    const P = promedios().m, vsem = ventaSemanaHasta(dia);
    return Object.entries(d.c).filter(([, v]) => v[0] != null).map(([k, v]) => {
      const [s, it] = k.split('|'), t = tienda(s), p = P.get(k) || {};
      return { k, s: +s, nombre: t.nombre, formato: t.formato, canal: t.canal || (t.tipo === 33 ? 'CrossDock' : 'Directo'), it, clave: claveVis(it), oh: v[0], vt: v[1], ins: v[2], m: v[3] || 0, ohWM: v[4], vsem: vsem.get(k) || 0, prom: p.prom ?? null, diaria: p.diaria ?? null, doh: p.diaria ? v[0] / p.diaria : null };
    });
  }
  function kpis(rows) {
    const t = { oh: 0, vt: 0, vsem: 0, n: rows.length, cero: 0, neg: 0, negU: 0, calc: 0, est: 0, cruce: 0, insS: 0, insN: 0 };
    rows.forEach((r) => { t.oh += r.oh; t.vt += r.vt || 0; t.vsem += r.vsem; if (r.oh === 0) t.cero++; const w = r.ohWM != null ? r.ohWM : r.oh; if (w < 0) { t.neg++; t.negU += w; } if (r.m & 1) t.calc++; if (r.m & 2) t.est++; if (r.m & 4) t.cruce++; if (r.ins != null) { t.insS += r.ins; t.insN++; } });
    t.ins = t.insN ? t.insS / t.insN : null;
    return t;
  }
  const marca = (r) => (r.m & 1 ? '<span class="pill a" title="Walmart repitió el OH del día anterior: OH de ayer − venta + despacho">OH calculado</span> ' : '') + (r.m & 2 ? '<span class="pill a" title="Walmart repitió el OH del día anterior: OH de ayer − venta (sin despacho por tienda)">OH estimado</span> ' : '') + (r.m & 4 ? '<span class="pill" title="La tienda reportó el ítem del otro canal: se pasó al de su canal">Regularizado</span>' : '');
  const selDia = () => { const fs = conOH(); return `<label>Día <select id="selDia">${fs.slice().reverse().map((f) => `<option value="${f}"${f === UI.dia ? ' selected' : ''}>${corta(f)}/${f.slice(0, 4)} · Sem ${semWM(deIso(f))}</option>`).join('')}</select></label>`; };
  function wireDia() { const s = $('#selDia'); if (s) s.onchange = () => { UI.dia = s.value; pintarTodo(); }; }

  /* ---------- tablas: columnas que se ordenan arrastrando el encabezado y se ordenan con clic ----------
     El orden de columnas de cada tabla queda guardado (wm.cols.<tabla>). Cada columna: k (id), t (título),
     r (a la derecha), v (fila → html), o (fila → valor para ordenar; sin o no se ordena). */
  const ORD = {};
  const LIM = {};
  function tablaHTML(id, cols, rows, opt = {}) {
    const guard = lsGet('wm.cols.' + id, null);
    let cs = cols;
    if (Array.isArray(guard)) { const m = new Map(cols.map((c) => [c.k, c])); cs = guard.filter((k) => m.has(k)).map((k) => m.get(k)).concat(cols.filter((c) => !guard.includes(c.k))); }
    const o = ORD[id] || opt.orden;
    let rs = rows;
    if (o) { const c = cols.find((x) => x.k === o.k); if (c && c.o) rs = rows.slice().sort((a, b) => { const x = c.o(a), y = c.o(b); return (x == null) - (y == null) || (typeof x === 'string' ? x.localeCompare(y) : x - y) * o.d; }); }
    const lim = LIM[id] || opt.limite || 1e9;
    const th = (c) => `<th class="${c.o ? 'ord' : ''}${c.r ? ' r' : ''}" draggable="true" data-col="${c.k}" data-t="${id}" title="Arrastra para mover la columna${c.o ? ' · clic para ordenar' : ''}">${c.t}${o && o.k === c.k ? (o.d > 0 ? ' ▲' : ' ▼') : ''}</th>`;
    return `<div class="tbox"${opt.alto ? ` style="max-height:${opt.alto}"` : ''}><table class="tb" data-tabla="${id}"><thead><tr>${cs.map(th).join('')}</tr></thead><tbody>
      ${rs.slice(0, lim).map((r) => `<tr>${cs.map((c) => `<td class="${c.r ? 'r ' : ''}${c.cls ? c.cls(r) : ''}">${c.v(r)}</td>`).join('')}</tr>`).join('')}
      ${rs.length > lim ? `<tr><td colspan="${cs.length}" class="muted">Se muestran ${n0(lim)} de ${n0(rs.length)}: usa los filtros o <a href="#" data-mas="${id}" style="color:inherit">muestra todas</a> (más lento).</td></tr>` : ''}
      ${opt.total ? `<tr class="tot">${cs.map((c) => `<td class="${c.r ? 'r' : ''}">${opt.total[c.k] ?? ''}</td>`).join('')}</tr>` : ''}
      </tbody></table></div>${guard ? `<p class="muted" style="font-size:12px;margin:4px 0 0"><a href="#" data-colreset="${id}" style="color:inherit">Volver al orden original de columnas</a></p>` : ''}`;
  }
  let arrastre = null;
  function wireTablas(el, repintar) {
    el.querySelectorAll('th[data-col]').forEach((t) => {
      t.onclick = () => { const id = t.dataset.t, k = t.dataset.col; if (!t.classList.contains('ord')) return; const o = ORD[id]; ORD[id] = { k, d: o && o.k === k ? -o.d : 1 }; repintar(); };
      t.ondragstart = (e) => { arrastre = { id: t.dataset.t, k: t.dataset.col }; e.dataTransfer.effectAllowed = 'move'; t.style.opacity = '.5'; };
      t.ondragend = () => { t.style.opacity = ''; };
      t.ondragover = (e) => { if (arrastre && arrastre.id === t.dataset.t) { e.preventDefault(); t.style.boxShadow = 'inset 3px 0 0 var(--rz-act-ind,#E5E7EB)'; } };
      t.ondragleave = () => { t.style.boxShadow = ''; };
      t.ondrop = (e) => {
        e.preventDefault(); t.style.boxShadow = '';
        if (!arrastre || arrastre.id !== t.dataset.t || arrastre.k === t.dataset.col) return;
        const ths = [...t.closest('tr').querySelectorAll('th[data-col]')].map((x) => x.dataset.col);
        const ord = ths.filter((k) => k !== arrastre.k); ord.splice(ord.indexOf(t.dataset.col), 0, arrastre.k);
        lsSet('wm.cols.' + arrastre.id, ord); arrastre = null; repintar();
      };
    });
    el.querySelectorAll('[data-mas]').forEach((a) => a.onclick = (e) => { e.preventDefault(); LIM[a.dataset.mas] = 1e9; repintar(); });
    el.querySelectorAll('[data-colreset]').forEach((a) => a.onclick = (e) => { e.preventDefault(); try { localStorage.removeItem('wm.cols.' + a.dataset.colreset); } catch (_) {} repintar(); });
  }
  const C = {
    tienda: { k: 's', t: 'Tienda', v: (r) => r.s, o: (r) => r.s },
    nombre: { k: 'nombre', t: 'Nombre', v: (r) => esc(r.nombre), o: (r) => r.nombre || '' },
    formato: { k: 'formato', t: 'Formato', v: (r) => esc(r.formato), o: (r) => r.formato || '' },
    canal: { k: 'canal', t: 'Canal', v: (r) => esc(r.canal), o: (r) => r.canal || '' },
    clave: { k: 'clave', t: 'Clave', v: (r) => `<b>${esc(r.clave)}</b>`, o: (r) => r.clave },
    item: { k: 'it', t: 'Item Nbr', v: (r) => r.it, o: (r) => +r.it },
  };
  /* Regla general: toda tabla con tiendas lleva Tienda, Formato, Nombre, Canal, Item Nbr y Clave, en ese orden. */
  const STD = [C.tienda, C.formato, C.nombre, C.canal, C.item, C.clave];
  const STD_T = [C.tienda, C.formato, C.nombre, C.canal];
  const ICO_COMP = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l5 5-5 5"/><path d="M20 10h-7a8 8 0 0 0-8 8v1"/></svg>';

  /* Venta por día de la semana Walmart del día elegido contra el promedio de ese día de la semana en las
     últimas N semanas completas (todas las combinaciones). */
  function tablaSemana(dia) { return memo('ts' + dia, () => tablaSemanaCalc(dia)); }
  function tablaSemanaCalc(dia) {
    const sab = sabadoDe(dia), dias = [0, 1, 2, 3, 4, 5, 6].map((j) => sumarIso(sab, j));
    const tot = (f) => { const d = DIAS.get(f); if (!d) return null; let t = 0, hay = false; for (const v of Object.values(d.c)) if (v[1] != null) { t += v[1]; hay = true; } return hay ? t : null; };
    const vt = dias.map((f) => (f <= dia ? tot(f) : null));
    const sems = semanasCompletas(NSEM()).filter((w) => w.hasta < sab);
    const prom = dias.map((_, j) => { const xs = sems.map((w) => tot(sumarIso(w.desde, j))).filter((x) => x != null); return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null; });
    const hasta = vt.reduce((a, v, j) => (v != null ? j : a), -1);
    const sv = vt.reduce((a, v) => a + (v || 0), 0), spTot = prom.reduce((a, v) => a + (v || 0), 0), spHasta = prom.slice(0, hasta + 1).reduce((a, v) => a + (v || 0), 0);
    const pct = (a, b) => (a == null || !b ? '' : `<span class="${a / b - 1 < 0 ? 'neg' : 'pos'}">${Math.round((a / b - 1) * 100)}%</span>`);
    const nom = ['Sáb', 'Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
    return `<div class="card"><div class="fila" style="justify-content:space-between"><h2>Venta por día · semana WM ${semWM(deIso(sab))}</h2><button class="btn sec mini ico" title="Compartir tabla" aria-label="Compartir tabla" data-share="Venta por día · semana WM ${semWM(deIso(sab))}" data-sub="Al cierre del ${corta(dia)} · promedio de ${sems.length} semanas">${ICO_COMP}</button></div><p class="sub">Todos los formatos. Promedio por día de la semana de las ${sems.length} semanas completas anteriores (${sems.map((w) => w.wm).join(', ')}). La variación de la semana compara lo vendido a la fecha contra el promedio de esos mismos días.</p>
      <div class="tbox"><table class="tb"><thead><tr><th></th>${dias.map((f, j) => `<th class="r">${nom[j]} ${p2(deIso(f).getDate())}</th>`).join('')}<th class="r">Semana</th></tr></thead><tbody>
      <tr><td><b>Venta diaria</b></td>${vt.map((v) => `<td class="r">${v == null ? '' : n0(v)}</td>`).join('')}<td class="r"><b>${n0(sv)}</b></td></tr>
      <tr><td>Prom. diario ${sems.length} semanas</td>${prom.map((v) => `<td class="r">${n0(v)}</td>`).join('')}<td class="r">${n0(spTot)}</td></tr>
      <tr><td>Variación</td>${vt.map((v, j) => `<td class="r">${pct(v, prom[j])}</td>`).join('')}<td class="r" title="A la fecha: ${n0(sv)} contra ${n0(spHasta)}">${pct(hasta >= 0 ? sv : null, spHasta)}</td></tr>
      </tbody></table></div></div>`;
  }

  /* Venta por día de UN producto (clave madre: Directo + CD sumados), con filtro de formato.
     Mismas filas que «Venta por día»: venta de la semana en curso, promedio diario de N semanas y variación. */
  const claveBase = (it) => String(claveVis(it) || '').replace(/\s*CD$/i, '').trim();
  function ventaProdDia(f, fmt) {
    return memo('vp' + f + '|' + fmt, () => {
      const d = DIAS.get(f), m = new Map(); if (!d) return null;
      for (const [k, v] of Object.entries(d.c)) {
        if (v[1] == null) continue;
        const [s, it] = k.split('|');
        if (fmt && (tienda(s).formato || '') !== fmt) continue;
        const c = claveBase(it); m.set(c, (m.get(c) || 0) + v[1]);
      }
      return m;
    });
  }
  function tablaProducto(dia) {
    const fmt = UI.vpFmt || '';
    const sab = sabadoDe(dia), dias = [0, 1, 2, 3, 4, 5, 6].map((j) => sumarIso(sab, j));
    const sems = semanasCompletas(NSEM()).filter((w) => w.hasta < sab);
    // Claves disponibles, de mayor a menor venta promedio (orden fijo mientras no cambie la base).
    const peso = new Map();
    sems.forEach((w) => [0, 1, 2, 3, 4, 5, 6].forEach((j) => { const m = ventaProdDia(sumarIso(w.desde, j), ''); if (m) m.forEach((v, c) => peso.set(c, (peso.get(c) || 0) + v)); }));
    dias.forEach((f) => { const m = f <= dia ? ventaProdDia(f, '') : null; if (m) m.forEach((v, c) => { if (!peso.has(c)) peso.set(c, v); }); });
    const claves = [...peso.entries()].filter(([c]) => c).sort((a, b) => b[1] - a[1]).map(([c]) => c);
    if (!claves.length) return '';
    if (!UI.vpClave || !claves.includes(UI.vpClave)) UI.vpClave = claves[0];
    const cl = UI.vpClave;
    const val = (f) => { const m = ventaProdDia(f, fmt); return m ? m.get(cl) || 0 : null; };
    const vt = dias.map((f) => (f <= dia ? val(f) : null));
    const prom = dias.map((_, j) => { const xs = sems.map((w) => val(sumarIso(w.desde, j))).filter((x) => x != null); return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null; });
    const hasta = vt.reduce((a, v, j) => (v != null ? j : a), -1);
    const sv = vt.reduce((a, v) => a + (v || 0), 0), spTot = prom.reduce((a, v) => a + (v || 0), 0), spHasta = prom.slice(0, hasta + 1).reduce((a, v) => a + (v || 0), 0);
    const pct = (a, b) => (a == null || !b ? '' : `<span class="${a / b - 1 < 0 ? 'neg' : 'pos'}">${Math.round((a / b - 1) * 100)}%</span>`);
    const nom = ['Sáb', 'Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
    const fmts = [...new Set([...DIAS.get(dia) ? Object.keys(DIAS.get(dia).c).map((k) => tienda(k.split('|')[0]).formato || '') : []])].filter(Boolean).sort();
    const tit = `Venta por día · ${cl}${fmt ? ' · ' + fmt : ''} · semana WM ${semWM(deIso(sab))}`;
    return `<div class="card" id="cardVP"><div class="fila" style="justify-content:space-between"><h2>Venta por día por producto</h2>
        <div class="fila" style="gap:10px"><label>Formato <select id="vpFmt"><option value="">Todos los formatos</option>${fmts.map((f) => `<option${f === fmt ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
        <button class="btn sec mini ico" title="Compartir tarjeta" aria-label="Compartir tarjeta" data-share="${esc(tit)}" data-sub="Al cierre del ${corta(dia)} · ${fmt ? esc(fmt) : 'todos los formatos'} · Directo + CD · promedio de ${sems.length} semanas">${ICO_COMP}</button></div></div>
      <p class="sub">Directo y CD sumados en la clave. Promedio por día de la semana de las ${sems.length} semanas completas anteriores; la variación de la semana compara lo vendido a la fecha contra el promedio de esos mismos días.</p>
      <div class="vp-claves" role="radiogroup" aria-label="Producto">${claves.map((c) => `<button type="button" role="radio" aria-checked="${c === cl}" class="vp-cl${c === cl ? ' on' : ''}" data-vpclave="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="tbox"><table class="tb"><thead><tr><th>${esc(cl)}</th>${dias.map((f, j) => `<th class="r">${nom[j]} ${p2(deIso(f).getDate())}</th>`).join('')}<th class="r">Semana</th></tr></thead><tbody>
      <tr><td><b>Venta diaria</b></td>${vt.map((v) => `<td class="r">${v == null ? '' : n0(v)}</td>`).join('')}<td class="r"><b>${n0(sv)}</b></td></tr>
      <tr><td>Prom. diario ${sems.length} semanas</td>${prom.map((v) => `<td class="r">${n0(v)}</td>`).join('')}<td class="r">${n0(spTot)}</td></tr>
      <tr><td>Variación</td>${vt.map((v, j) => `<td class="r">${pct(v, prom[j])}</td>`).join('')}<td class="r" title="A la fecha: ${n0(sv)} contra ${n0(spHasta)}">${pct(hasta >= 0 ? sv : null, spHasta)}</td></tr>
      </tbody></table></div></div>`;
  }
  /* Cambiar clave o formato redibuja sólo esta tarjeta, sin mover la pantalla. */
  function repintarVP() {
    const c = $('#cardVP'); if (!c) return;
    const y = window.scrollY; c.outerHTML = tablaProducto(UI.dia); window.scrollTo(0, y);
    const n = $('#cardVP'); if (n) wireCompartir(n);
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-vpclave]'); if (!b) return;
    UI.vpClave = b.dataset.vpclave; lsSet('wm.vpClave', UI.vpClave); repintarVP();
  });
  document.addEventListener('change', (e) => {
    if (!e.target || e.target.id !== 'vpFmt') return;
    UI.vpFmt = e.target.value; lsSet('wm.vpFmt', UI.vpFmt); repintarVP();
  });

  function pintarResumen() {
    const el = $('#v-resumen');
    if (!UI.dia) { el.innerHTML = `<div class="card"><h2>Sin datos todavía</h2><p class="sub">Ve a <b>Base de datos</b>: importa la historia del año y actualiza con los crudos OH diarios que guarda Documentos.</p></div>`; return; }
    const rows = filasDia(UI.dia), K = kpis(rows);
    const porItem = new Map();
    rows.forEach((r) => { const a = porItem.get(r.it) || { it: r.it, clave: r.clave, oh: 0, vt: 0, vsem: 0, diaria: 0, n: 0, cero: 0, insS: 0, insN: 0 }; a.oh += r.oh; a.vt += r.vt || 0; a.vsem += r.vsem; a.diaria += r.diaria || 0; a.n++; if (r.oh <= 0) a.cero++; if (r.ins != null) { a.insS += r.ins; a.insN++; } porItem.set(r.it, a); });
    const porFmt = new Map();
    rows.forEach((r) => { const f = r.formato || '—'; const a = porFmt.get(f) || { formato: f, oh: 0, vt: 0, vsem: 0, insS: 0, insN: 0, n: 0 }; a.oh += r.oh; a.vt += r.vt || 0; a.vsem += r.vsem; a.n++; if (r.ins != null) { a.insS += r.ins; a.insN++; } porFmt.set(f, a); });
    const d = DIAS.get(UI.dia);
    const colsClave = [C.clave, C.item,
      { k: 'oh', t: 'OH', r: 1, v: (a) => n0(a.oh), o: (a) => a.oh }, { k: 'vt', t: 'Venta día', r: 1, v: (a) => n0(a.vt), o: (a) => a.vt },
      { k: 'vsem', t: 'Venta semana', r: 1, v: (a) => n0(a.vsem), o: (a) => a.vsem }, { k: 'doh', t: 'Días inv.', r: 1, v: (a) => (a.diaria ? n1(a.oh / a.diaria) : '—'), o: (a) => (a.diaria ? a.oh / a.diaria : null) },
      { k: 'ins', t: 'Instock', r: 1, v: (a) => pc(a.insN ? a.insS / a.insN : null), o: (a) => (a.insN ? a.insS / a.insN : null) }, { k: 'cero', t: 'Tiendas en 0', r: 1, v: (a) => n0(a.cero), o: (a) => a.cero }];
    const colsFmt = [{ k: 'formato', t: 'Formato', v: (a) => `<b>${esc(a.formato)}</b>`, o: (a) => a.formato }, { k: 'n', t: 'Combinaciones', r: 1, v: (a) => n0(a.n), o: (a) => a.n },
      { k: 'oh', t: 'OH', r: 1, v: (a) => n0(a.oh), o: (a) => a.oh }, { k: 'vt', t: 'Venta día', r: 1, v: (a) => n0(a.vt), o: (a) => a.vt },
      { k: 'vsem', t: 'Venta semana', r: 1, v: (a) => n0(a.vsem), o: (a) => a.vsem }, { k: 'ins', t: 'Instock', r: 1, v: (a) => pc(a.insN ? a.insS / a.insN : null), o: (a) => (a.insN ? a.insS / a.insN : null) }];
    el.innerHTML = `<div class="card"><div class="fila" style="justify-content:space-between"><div><h2>Al cierre del ${corta(UI.dia)} · semana WM ${semWM(deIso(UI.dia))}</h2><p class="sub" style="margin:0">${d.fuente === 'crudo' ? 'Del crudo ' + esc(d.archivo) : 'De la historia importada'}${d.repetido ? ` · <span class="pill a">Walmart repitió el OH del día anterior en ${pc(d.repetido)} de las combinaciones: se calculó</span>` : ''}</p></div>${selDia()}</div>
      <div class="kpis" style="margin-top:12px">
        <div class="kpi"><small>OH total</small><b>${n0(K.oh)}</b><span>${n0(K.n)} combinaciones</span></div>
        <div class="kpi"><small>Venta del día</small><b>${n0(K.vt)}</b><span>Semana a la fecha ${n0(K.vsem)}</span></div>
        <div class="kpi"><small>Instock</small><b>${pc(K.ins)}</b><span>promedio de combinaciones</span></div>
        <div class="kpi"><small>OH en 0</small><b class="cero">${n0(K.cero)}</b><span>${pc(K.n ? K.cero / K.n : null)} de las combinaciones</span></div>
        <div class="kpi"><small>OH negativo</small><b class="neg">${n0(K.neg)}</b><span>como lo reporta Walmart · ${n0(K.negU)} u</span></div>
        <div class="kpi"><small>OH calculado / estimado</small><b>${n0(K.calc)} / ${n0(K.est)}</b><span>Walmart repitió el OH</span></div>
        <div class="kpi"><small>Regularizadas</small><b>${n0(K.cruce)}</b><span>tiendas con ítem del otro canal</span></div>
      </div></div>
      ${tablaSemana(UI.dia)}
      ${tablaProducto(UI.dia)}
      <div class="dos"><div class="card"><div class="fila" style="justify-content:space-between"><h2>Por clave</h2><button class="btn sec mini ico" title="Compartir tabla" aria-label="Compartir tabla" data-share="Por clave · cierre ${corta(UI.dia)}" data-sub="Semana WM ${semWM(deIso(UI.dia))} · días de inventario con promedio de ${NSEM()} semanas">${ICO_COMP}</button></div><p class="sub">Días de inventario = OH ÷ venta diaria promedio (${NSEM()} semanas).</p>
        ${tablaHTML('resClave', colsClave, [...porItem.values()], { orden: { k: 'vsem', d: -1 }, total: { clave: 'Total', oh: n0(K.oh), vt: n0(K.vt), vsem: n0(K.vsem), ins: pc(K.ins), cero: n0(rows.filter((r) => r.oh <= 0).length) } })}</div>
      <div class="card"><div class="fila" style="justify-content:space-between"><h2>Por formato</h2><button class="btn sec mini ico" title="Compartir tabla" aria-label="Compartir tabla" data-share="Por formato · cierre ${corta(UI.dia)}" data-sub="Semana WM ${semWM(deIso(UI.dia))}">${ICO_COMP}</button></div><p class="sub">Formato de la tienda según el maestro de tiendas.</p>
        ${tablaHTML('resFmt', colsFmt, [...porFmt.values()], { orden: { k: 'vsem', d: -1 } })}</div></div>`;
    wireDia(); wireTablas(el, pintarResumen); wireCompartir(el);
  }

  function pintarInventario() {
    const el = $('#v-inventario');
    if (!UI.dia) { el.innerHTML = '<div class="card"><p class="sub">Sin datos todavía.</p></div>'; return; }
    const F = UI.filtro, todas = filasDia(UI.dia);
    const opts = (k) => [...new Set(todas.map((r) => r[k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'es', { numeric: true }));
    const rows = todas.filter((r) => (!F.canal || r.canal === F.canal) && (!F.formato || r.formato === F.formato) && (!F.clave || r.clave === F.clave) && (!F.item || r.it === F.item)
      && (!F.q || (r.s + ' ' + r.nombre).toLowerCase().includes(F.q.toLowerCase()))
      && (!F.solo || (F.solo === 'cero' ? r.oh === 0 : F.solo === 'neg' ? r.ohWM < 0 : F.solo === 'calc' ? r.m & 3 : F.solo === 'cruce' ? r.m & 4 : F.solo === 'alto' ? r.doh != null && r.doh > 7 : true)));
    const sel = (id, v, l, ops) => `<select id="${id}"><option value="">${l}</option>${ops.map((x) => `<option${String(x) === String(v) ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
    const cols = [...STD,
      { k: 'oh', t: 'OH', r: 1, v: (r) => n0(r.oh), o: (r) => r.oh, cls: (r) => (r.oh < 0 ? 'neg' : r.oh === 0 ? 'cero' : r.m & 3 ? 'calc' : '') },
      { k: 'ohWM', t: 'OH Walmart', r: 1, v: (r) => n0(r.ohWM), o: (r) => r.ohWM, cls: (r) => (r.ohWM < 0 ? 'neg' : '') },
      { k: 'vt', t: 'Venta día', r: 1, v: (r) => n0(r.vt), o: (r) => r.vt }, { k: 'vsem', t: 'Venta sem.', r: 1, v: (r) => n0(r.vsem), o: (r) => r.vsem },
      { k: 'prom', t: 'Prom. sem.', r: 1, v: (r) => n0(r.prom), o: (r) => r.prom }, { k: 'doh', t: 'Días inv.', r: 1, v: (r) => (r.doh == null ? '—' : n1(r.doh)), o: (r) => r.doh },
      { k: 'ins', t: 'Instock', r: 1, v: (r) => pc(r.ins), o: (r) => r.ins }, { k: 'marca', t: 'Marca', v: marca, o: (r) => r.m }];
    el.innerHTML = `<div class="card"><div class="fila" style="justify-content:space-between;margin-bottom:10px"><h2>Combinaciones tienda × ítem · ${corta(UI.dia)}</h2>${selDia()}</div>
      <div class="fila" style="margin-bottom:10px"><input type="search" id="fQ" placeholder="Tienda (número o nombre)…" value="${esc(F.q)}">
      ${sel('fCanal', F.canal, 'Todos los canales', opts('canal'))}${sel('fFmt', F.formato, 'Todos los formatos', opts('formato'))}${sel('fClave', F.clave, 'Todas las claves', opts('clave'))}${sel('fItem', F.item, 'Todos los items', opts('it'))}
      <select id="fSolo"><option value="">Todas</option>${[['cero', 'OH en 0'], ['neg', 'OH negativo (Walmart)'], ['calc', 'OH calculado / estimado'], ['cruce', 'Regularizadas'], ['alto', 'Más de 7 días de inventario']].map(([v, t]) => `<option value="${v}"${F.solo === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <span class="muted">${n0(rows.length)} de ${n0(todas.length)}</span></div>
      ${tablaHTML('inv', cols, rows, { orden: { k: 's', d: 1 }, limite: 400 })}</div>`;
    wireDia(); wireTablas(el, pintarInventario);
    const re = () => pintarInventario();
    $('#fQ').oninput = (e) => { F.q = e.target.value; clearTimeout(re.t); re.t = setTimeout(() => { re(); const i = $('#fQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    $('#fCanal').onchange = (e) => { F.canal = e.target.value; re(); };
    $('#fFmt').onchange = (e) => { F.formato = e.target.value; re(); };
    $('#fClave').onchange = (e) => { F.clave = e.target.value; re(); };
    $('#fItem').onchange = (e) => { F.item = e.target.value; re(); };
    $('#fSolo').onchange = (e) => { F.solo = e.target.value; re(); };
  }

  function filasPromedios(P) {
    return [...P.m.entries()].map(([k, v]) => { const [s, it] = k.split('|'), t = tienda(s); return { s: +s, nombre: t.nombre, formato: t.formato, canal: t.canal, it, clave: claveVis(it), ...v }; })
      .filter((r) => r.prom != null).sort((a, b) => a.s - b.s || a.clave.localeCompare(b.clave));
  }
  function pintarPromedios() {
    const el = $('#v-promedios'), P = promedios();
    if (!P.sems.length) { el.innerHTML = '<div class="card"><p class="sub">Sin venta en la base todavía.</p></div>'; return; }
    const F = UI.fprom || (UI.fprom = { q: '', clave: '', item: '', formato: '' });
    const todas = filasPromedios(P);
    const opts = (k) => [...new Set(todas.map((r) => r[k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'es', { numeric: true }));
    const rows = todas.filter((r) => (!F.clave || r.clave === F.clave) && (!F.item || r.it === F.item) && (!F.formato || r.formato === F.formato) && (!F.q || (r.s + ' ' + r.nombre).toLowerCase().includes(F.q.toLowerCase())));
    const sel = (id, v, l, ops) => `<select id="${id}"><option value="">${l}</option>${ops.map((x) => `<option${String(x) === String(v) ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
    const cols = [...STD,
      ...P.sems.map((w, j) => ({ k: 'w' + w.wm, t: w.wm, r: 1, v: (r) => (r.sem[j] == null ? '' : n0(r.sem[j])), o: (r) => r.sem[j] })),
      { k: 'prom', t: 'Promedio', r: 1, v: (r) => `<b>${n0(r.prom)}</b>`, o: (r) => r.prom }, { k: 'diaria', t: 'Venta diaria', r: 1, v: (r) => r.diaria, o: (r) => r.diaria }];
    el.innerHTML = `<div class="card"><div class="fila" style="justify-content:space-between"><div><h2>Promedio de venta de ${P.sems.length} semanas</h2>
      <p class="sub" style="margin:0">Semanas ${P.sems.map((w) => w.wm).join(', ')} (${corta(P.sems[0].desde)} al ${corta(P.sems[P.sems.length - 1].hasta)}). Promedio redondeado hacia arriba; venta diaria = promedio ÷ 7, mínimo 1. Lo usan las demás apps del Centro.</p></div>
      <div class="fila"><label>Semanas <input type="number" id="nSem" min="1" max="12" value="${NSEM()}" style="width:60px"></label><button class="btn" id="xlsProm">Excel de promedios</button></div></div>
      <div class="fila" style="margin:12px 0 10px"><input type="search" id="pQ" placeholder="Tienda (número o nombre)…" value="${esc(F.q)}">${sel('pFmt', F.formato, 'Todos los formatos', opts('formato'))}${sel('pClave', F.clave, 'Todas las claves', opts('clave'))}${sel('pItem', F.item, 'Todos los items', opts('it'))}<span class="muted">${n0(rows.length)} de ${n0(todas.length)}</span></div>
      ${tablaHTML('prom', cols, rows, { orden: { k: 's', d: 1 }, limite: 400 })}</div>`;
    wireTablas(el, pintarPromedios);
    $('#nSem').onchange = (e) => { lsSet('wm.nsem', Math.max(1, Math.min(12, +e.target.value || 5))); cambio(); publicarPromedios(); pintarTodo(); };
    $('#xlsProm').onclick = () => excelPromedios(P, todas);
    const re = () => pintarPromedios();
    $('#pQ').oninput = (e) => { F.q = e.target.value; clearTimeout(re.t); re.t = setTimeout(() => { re(); const i = $('#pQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    $('#pFmt').onchange = (e) => { F.formato = e.target.value; re(); };
    $('#pClave').onchange = (e) => { F.clave = e.target.value; re(); };
    $('#pItem').onchange = (e) => { F.item = e.target.value; re(); };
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
  /* =================== Tiendas y combinaciones ===================
     Maestro de tiendas con los campos de STRNBR (DB): Store Nbr, Canal, Type, Formato, Nombre, GLN, Status,
     Dirección y Nota. Las altas, cambios y bajas se guardan en wm.tiendas (encima de la carga inicial).
     Combinaciones: cada tienda activa × cada ítem activo de su canal (Item NBR), con su Item Status. El
     Item Status sale del crudo OH diario más reciente (Item Status, Traited, Valid) o de un reporte
     Item Status de Retail Link que cargues aquí. Entran a los Excel las que están en status A. */
  const CAMPOS_T = [['s', 'Store Nbr'], ['canal', 'Canal'], ['tipo', 'Type'], ['formato', 'Formato'], ['nombre', 'Nombre de tienda'], ['gln', 'GLN'], ['estado', 'Status tienda'], ['direccion', 'Dirección'], ['nota', 'Nota']];
  let STATUS = null; // { fecha, fuente, m: { 'tienda|item': [status, traited, valid, itemType] } }
  async function cargarStatus() { STATUS = (await metaGet('itemStatus').catch(() => null)) || { fecha: '', fuente: '', m: {} }; }
  async function guardarStatus(fecha, fuente, filas) {
    if (!STATUS) await cargarStatus();
    if (STATUS.fecha && fecha < STATUS.fecha) return false;
    const m = {}; let n = 0;
    for (const r of filas) { if (r.st == null || r.st === '') continue; m[r.s + '|' + r.it] = [String(r.st).trim().toUpperCase(), r.tr, r.va, r.ty]; n++; }
    if (!n) return false;
    STATUS = { fecha, fuente, m }; cambio(); await metaSet('itemStatus', STATUS); return true;
  }
  function leerItemStatus(buf) {
    const wb = XLSX.read(buf, { type: 'array', dense: true });
    for (const nom of wb.SheetNames) {
      const filas = XLSX.utils.sheet_to_json(wb.Sheets[nom], { header: 1, raw: true, defval: null });
      const hi = filas.findIndex((f, i) => i < 40 && f && f.map(norm).includes('storenbr') && f.map(norm).includes('itemstatus'));
      if (hi < 0) continue;
      const e = filas[hi].map(norm), ix = (n) => e.indexOf(n);
      const c = { s: ix('storenbr'), i: ix('itemnbr'), st: ix('itemstatus'), tr: ix('currtraitedstoreitemcomb'), va: ix('currvalidstoreitemcomb'), ty: ix('itemtype') };
      const out = [];
      for (let r = hi + 1; r < filas.length; r++) {
        const f = filas[r]; if (!f || f[c.s] == null || f[c.i] == null) continue;
        const s = String(f[c.s]).replace(/\.0+$/, ''), it = String(f[c.i]).replace(/\.0+$/, ''); if (!/^\d+$/.test(s)) continue;
        out.push({ s, it, st: f[c.st], tr: c.tr < 0 ? null : +f[c.tr] || 0, va: c.va < 0 ? null : +f[c.va] || 0, ty: c.ty < 0 ? '' : String(f[c.ty] ?? '').replace(/\.0+$/, '') });
      }
      return out;
    }
    throw new Error('No encontré las columnas Store Nbr e Item Status.');
  }
  /* Status de la combinación: el del ítem del canal; si la tienda lo maneja con el ítem del otro canal, ése. */
  function statusDe(s, it) {
    const m = (STATUS && STATUS.m) || {};
    const d = m[s + '|' + it]; if (d) return { st: d[0], tr: d[1], va: d[2], de: it };
    const x = IT.get(it); if (!x) return null;
    const otro = CONTRA.get(x.clave + '|' + (x.tipo === '33' ? '37' : '33'));
    const o = otro && m[s + '|' + otro]; return o ? { st: o[0], tr: o[1], va: o[2], de: otro } : null;
  }
  function combinaciones() { return memo('comb', combinacionesCalc); }
  function combinacionesCalc() {
    const its = items().filter((x) => x.activo !== false);
    const out = [];
    for (const [s, t] of TI) {
      if (!tiendaActiva(t)) continue;
      const tipo = String(t.tipo || (/cross/i.test(t.canal) ? 33 : 37));
      its.filter((x) => x.tipo === tipo).forEach((x) => {
        const st = statusDe(s, x.item);
        out.push({ k: s + '|' + x.item, s: +s, it: x.item, nombre: t.nombre || '', formato: t.formato || '', canal: t.canal || '', tipo: +tipo, clave: claveVis(x.item), cid: x.cid, st: st ? st.st : '', de: st && st.de !== x.item ? st.de : '', activa: !!st && st.st === 'A' });
      });
    }
    return out.sort((a, b) => a.s - b.s || a.clave.localeCompare(b.clave));
  }
  function guardarTienda(s, datos) { const w = lsGet('wm.tiendas', {}) || {}; w[s] = { ...(w[s] && !w[s]._quitada ? w[s] : {}), ...datos }; delete w[s]._quitada; lsSet('wm.tiendas', w); cargarTiendas(); }
  function quitarTienda(s) { const w = lsGet('wm.tiendas', {}) || {}; if ((window.TIENDAS_INICIAL || {})[s]) w[s] = { _quitada: true }; else delete w[s]; lsSet('wm.tiendas', w); cargarTiendas(); }

  function dlgTienda(s, pre, despues) {
    const t = s ? { ...tienda(s), s } : { s: '', tipo: 37, canal: 'Directo', formato: '', nombre: '', gln: '', estado: 'Activa', direccion: '', nota: '', ...(pre || {}) };
    const formatos = [...new Set([...TI.values()].map((x) => x.formato).filter(Boolean))].sort();
    const d = document.createElement('dialog'); d.className = 'dlgT';
    d.innerHTML = `<form method="dialog"><h2 style="margin:0 0 12px">${s ? 'Tienda ' + esc(s) : 'Nueva tienda'}</h2>
      <div class="gridT">
        <label>Store Nbr<input name="s" value="${esc(t.s)}" ${s ? 'readonly' : 'required'} inputmode="numeric" pattern="\\d+"></label>
        <label>Type<select name="tipo"><option value="37"${String(t.tipo) === '37' ? ' selected' : ''}>37 · Directo</option><option value="33"${String(t.tipo) === '33' ? ' selected' : ''}>33 · CrossDock</option></select></label>
        <label>Formato<input name="formato" list="lFmt" value="${esc(t.formato)}" required><datalist id="lFmt">${formatos.map((f) => `<option value="${esc(f)}">`).join('')}</datalist></label>
        <label>Status tienda<select name="estado"><option${!/inactiv/i.test(t.estado || '') ? ' selected' : ''}>Activa</option><option${/inactiv/i.test(t.estado || '') ? ' selected' : ''}>Inactiva</option></select></label>
        <label class="ancho">Nombre de tienda<input name="nombre" value="${esc(t.nombre)}" required></label>
        <label>GLN<input name="gln" value="${esc(t.gln || '')}" inputmode="numeric"></label>
        <label class="ancho">Dirección<input name="direccion" value="${esc(t.direccion || '')}"></label>
        <label class="ancho">Nota<input name="nota" value="${esc(t.nota || '')}"></label>
      </div>
      <p class="msg err" id="tErr"></p>
      <div class="fila" style="justify-content:space-between;margin-top:14px"><div class="fila">${s ? '<button type="button" class="btn sec" id="tQuitar">Quitar del maestro</button>' : ''}</div>
      <div class="fila"><button type="button" class="btn sec" id="tCancel">Cancelar</button><button class="btn" id="tOk">Guardar</button></div></div></form>`;
    document.body.appendChild(d); d.showModal();
    const cerrar = () => { d.close(); d.remove(); };
    d.querySelector('#tCancel').onclick = cerrar;
    d.addEventListener('cancel', () => setTimeout(() => d.remove(), 0));
    const q = d.querySelector('#tQuitar');
    if (q) q.onclick = () => { if (!confirm(`¿Quitar la tienda ${s} del maestro? Si sólo cerró, mejor márcala Inactiva: así se conserva su historia.`)) return; quitarTienda(s); cerrar(); pintarTiendas(); };
    d.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target).entries()); const nb = String(f.s || '').trim();
      if (!/^\d+$/.test(nb)) { d.querySelector('#tErr').textContent = 'Store Nbr debe ser un número.'; return; }
      if (!s && TI.has(nb)) { d.querySelector('#tErr').textContent = `La tienda ${nb} ya existe: búscala en la lista para editarla.`; return; }
      const tipo = +f.tipo;
      guardarTienda(nb, { tipo, canal: tipo === 33 ? 'CrossDock' : 'Directo', formato: f.formato.trim(), nombre: f.nombre.trim().toUpperCase(), gln: f.gln.trim(), estado: f.estado, direccion: f.direccion.trim(), nota: f.nota.trim() });
      cerrar(); pintarTiendas(); if (despues) despues();
    };
  }
  function pintarTiendas() {
    const el = $('#v-tiendas'); const F = UI.ft || (UI.ft = { q: '', canal: '', formato: '', est: '', cq: '', cst: 'A', cclave: '' });
    const todas = [...TI.entries()].map(([s, t]) => ({ ...t, s: +s, sk: s }));
    const fil = todas.filter((r) => (!F.canal || r.canal === F.canal) && (!F.formato || r.formato === F.formato) && (!F.est || (F.est === 'Activa') === tiendaActiva(r)) && (!F.q || (r.s + ' ' + r.nombre + ' ' + (r.gln || '')).toLowerCase().includes(F.q.toLowerCase())));
    const sel = (id, v, l, ops) => `<select id="${id}"><option value="">${l}</option>${ops.map((x) => `<option${String(x) === String(v) ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
    const opts = (k, l) => [...new Set(l.map((r) => r[k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'es', { numeric: true }));
    const colsT = [...STD_T, { k: 'tipo', t: 'Type', v: (r) => r.tipo || '', o: (r) => r.tipo }, { k: 'gln', t: 'GLN', v: (r) => esc(r.gln || ''), o: (r) => r.gln || '' },
      { k: 'estado', t: 'Status', v: (r) => (tiendaActiva(r) ? 'Activa' : '<span class="neg">Inactiva</span>'), o: (r) => (tiendaActiva(r) ? 0 : 1) },
      { k: 'direccion', t: 'Dirección', v: (r) => esc(r.direccion || ''), o: (r) => r.direccion || '' }, { k: 'nota', t: 'Nota', v: (r) => esc(r.nota || ''), o: (r) => r.nota || '' },
      { k: 'ed', t: '', v: (r) => `<button class="btn sec mini" data-edt="${r.sk}">Editar</button>` }];
    const cmb = combinaciones();
    const cfil = cmb.filter((r) => (!F.cst || (F.cst === 'A' ? r.activa : F.cst === 'sin' ? !r.st : r.st && !r.activa)) && (!F.cclave || r.clave === F.cclave) && (!F.cq || (r.s + ' ' + r.nombre).toLowerCase().includes(F.cq.toLowerCase())));
    const act = cmb.filter((r) => r.activa).length, sinSt = cmb.filter((r) => !r.st).length;
    const colsC = [...STD,
      { k: 'st', t: 'Item Status', v: (r) => (r.st ? (r.activa ? '<b>A</b>' : `<span class="neg">${esc(r.st)}</span>`) : '<span class="muted">------</span>') + (r.de ? ` <span class="muted" title="La tienda lo maneja con el ítem del otro canal">(${r.de})</span>` : ''), o: (r) => r.st || '~' }];
    const editados = Object.keys(lsGet('wm.tiendas', {}) || {}).length;
    el.innerHTML = `<div class="card"><div class="fila" style="justify-content:space-between"><div><h2>Tiendas</h2><p class="sub" style="margin:0">Los campos de STRNBR. ${n0(todas.filter(tiendaActiva).length)} activas de ${n0(todas.length)}.${editados ? ` ${n0(editados)} con cambios hechos aquí.` : ''} Una tienda Inactiva sale de las combinaciones pero conserva su historia.</p></div>
      <div class="fila"><button class="btn" id="tNueva">Nueva tienda</button><button class="btn sec" id="tXls">Excel STRNBR</button></div></div>
      <div class="fila" style="margin:12px 0 10px"><input type="search" id="tQ" placeholder="Número, nombre o GLN…" value="${esc(F.q)}">${sel('tCanal', F.canal, 'Todos los canales', opts('canal', todas))}${sel('tFmt', F.formato, 'Todos los formatos', opts('formato', todas))}${sel('tEst', F.est, 'Activas e inactivas', ['Activa', 'Inactiva'])}<span class="muted">${n0(fil.length)} de ${n0(todas.length)}</span></div>
      ${tablaHTML('tiendas', colsT, fil, { orden: { k: 's', d: 1 }, alto: '460px' })}</div>
      <div class="card"><div class="fila" style="justify-content:space-between"><div><h2>Combinaciones</h2><p class="sub" style="margin:0">Cada tienda activa × cada ítem activo de su canal (Item NBR). Entran a los Excel las de Item Status <b>A</b>: ${n0(act)} de ${n0(cmb.length)}.${sinSt ? ` ${n0(sinSt)} sin status (------).` : ''}<br>Item Status: ${STATUS && STATUS.fecha ? `${esc(STATUS.fuente)} (${corta(STATUS.fecha)}/${STATUS.fecha.slice(0, 4)}), se actualiza solo con cada crudo OH diario` : 'todavía no hay; se toma del próximo crudo OH diario o carga un reporte Item Status'}.</p></div>
      <div class="fila"><label class="btn sec" style="cursor:pointer">Cargar reporte Item Status…<input type="file" id="cSt" accept=".xlsx,.xls,.csv" hidden></label><button class="btn sec" id="cXls">Excel combinaciones</button></div></div>
      <div class="fila" style="margin:12px 0 10px"><input type="search" id="cQ" placeholder="Tienda…" value="${esc(F.cq)}">${sel('cClave', F.cclave, 'Todas las claves', opts('clave', cmb))}<select id="cEst"><option value="A"${F.cst === 'A' ? ' selected' : ''}>Status A (entran)</option><option value="otro"${F.cst === 'otro' ? ' selected' : ''}>Otro status</option><option value="sin"${F.cst === 'sin' ? ' selected' : ''}>Sin status</option><option value=""${!F.cst ? ' selected' : ''}>Todas</option></select><span class="muted">${n0(cfil.length)}</span></div>
      ${tablaHTML('comb', colsC, cfil, { orden: { k: 's', d: 1 }, limite: 400, alto: '520px' })}<p class="msg" id="cMsg"></p></div>`;
    wireTablas(el, pintarTiendas);
    const re = (id) => { clearTimeout(re.t); re.t = setTimeout(() => { pintarTiendas(); const i = $('#' + id); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    $('#tQ').oninput = (e) => { F.q = e.target.value; re('tQ'); };
    $('#cQ').oninput = (e) => { F.cq = e.target.value; re('cQ'); };
    $('#tCanal').onchange = (e) => { F.canal = e.target.value; pintarTiendas(); };
    $('#tFmt').onchange = (e) => { F.formato = e.target.value; pintarTiendas(); };
    $('#tEst').onchange = (e) => { F.est = e.target.value; pintarTiendas(); };
    $('#cClave').onchange = (e) => { F.cclave = e.target.value; pintarTiendas(); };
    $('#cEst').onchange = (e) => { F.cst = e.target.value; pintarTiendas(); };
    $('#tNueva').onclick = () => dlgTienda(null);
    el.querySelectorAll('[data-edt]').forEach((b) => { b.onclick = () => dlgTienda(b.dataset.edt); });
    $('#tXls').onclick = () => {
      const aoa = [CAMPOS_T.map((c) => c[1].toUpperCase())].concat(todas.sort((a, b) => a.s - b.s).map((r) => [r.s, r.canal, r.tipo, r.formato, r.nombre, r.gln ? +r.gln || r.gln : '', tiendaActiva(r) ? 'Activa' : 'Inactiva', r.direccion || '', r.nota || '']));
      const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = [8, 11, 6, 12, 28, 15, 10, 40, 24].map((w) => ({ wch: w }));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'STRNBR'); guardarLibro(wb, 'STRNBR.xlsx');
    };
    $('#cXls').onclick = () => {
      const aoa = [['STR STATUS', 'CANAL', 'STR TYPE', 'STR NBR', 'FORMATO', 'STR NAME', 'CID', 'ITEM NBR', 'CLAVE', 'ITEM STATUS']].concat(cmb.map((r) => ['Activa', r.canal, r.tipo, r.s, r.formato, r.nombre, +r.cid || r.cid || '', +r.it, r.clave, r.st || '------']));
      const ws = XLSX.utils.aoa_to_sheet(aoa); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Combinaciones'); guardarLibro(wb, 'Combinaciones.xlsx');
    };
    $('#cSt').onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try {
        const filas = leerItemStatus(await f.arrayBuffer());
        const hoy = iso(new Date());
        STATUS = { fecha: '', fuente: '', m: {} }; await guardarStatus(hoy, 'reporte ' + f.name, filas);
        pintarTiendas(); $('#cMsg').textContent = `Item Status cargado: ${n0(filas.length)} filas de ${f.name}.`;
      } catch (err) { $('#cMsg').classList.add('err'); $('#cMsg').textContent = 'No se pudo leer: ' + (err.message || err); }
    };
  }


  /* ---------- Combinaciones: surtido acordado contra el «Combination Status» de Walmart ----------
     Surtido acordado (la regla de DB 2026 › Combinaciones): cada tienda activa del maestro × cada ítem
     activo de su canal (Item NBR). El reporte «PANISA Combination Status» de Retail Link dice qué
     combinaciones existen en Walmart: Item Status, Traited/Valid, OH y el proveedor
     240502-81-<secuencia> (0 Directas · 1 CEDI Panisa 1 · 2 CEDI Panisa 2).
     Llega de Documentos a Crudos/Walmart Item Status/CombStatus_<día>.xlsx o se carga aquí. */
  const CAT = {
    falta: { t: 'No existe', a: 'Pedir alta', c: 'neg' },
    otro: { t: 'Con ítem del otro canal', a: 'Pedir alta con el ítem del canal', c: 'neg' },
    status: { t: 'Item Status no A', a: 'Pedir reactivar', c: 'neg' },
    trait: { t: 'Sin trait', a: 'Pedir activar trait', c: 'cero' },
    seq: { t: 'Proveedor no corresponde', a: 'Corregir secuencia del proveedor', c: 'cero' },
    ok: { t: 'Correcta', a: '', c: 'pos' },
    na: { t: 'No aplica', a: '', c: 'muted' },
  };
  /* «No aplica»: claves que no se surten en un formato (S13/SR16 dadas de baja, 1CHD/S25/5CHD sólo en
     ciertos formatos) y excepciones por tienda. Sólo afecta esta pestaña. wm.cmbNA = { f: {'clave|formato': 1},
     t: {'tienda|clave': 1 no aplica · 0 sí aplica aunque el formato diga que no} } (clave sin «CD»). */
  const naGet = () => { const o = lsGet('wm.cmbNA', null) || {}; return { f: o.f || {}, t: o.t || {} }; };
  const naSet = (o) => { lsSet('wm.cmbNA', o); MEMO.delete('cmbA'); };
  function noAplica(s, formato, cb, NA) { const t = NA.t[s + '|' + cb]; if (t != null) return !!t; return !!NA.f[cb + '|' + formato]; }
  const SEQ_TXT = { 0: 'Directas', 1: 'CEDI Panisa 1', 2: 'CEDI Panisa 2' };
  const provTxt = (q) => (q == null || q === '' ? '—' : `240502-81-${q}`);
  let CST = null; // { fecha, archivo, m: { 's|it': {...} } }
  async function cargarCST() { if (CST) return CST; const g = await metaGet('combStatus').catch(() => null); CST = g || { fecha: '', archivo: '', filas: [] }; CST.m = new Map(CST.filas.map((r) => [r.s + '|' + r.it, r])); return CST; }
  function leerCombStatus(buf) {
    const wb = XLSX.read(buf, { type: 'array', dense: true });
    const filas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
    const hi = filas.findIndex((f, i) => i < 40 && f && ['storenbr', 'itemnbr', 'itemstatus', 'vendorsequencenbr'].every((k) => f.map(norm).includes(k)));
    if (hi < 0) throw new Error('No es el reporte Combination Status (faltan Store Nbr, Item Nbr, Item Status o Vendor Sequence Nbr).');
    const e = filas[hi].map(norm), ix = (n) => e.indexOf(n), num = (v) => (v == null || v === '' ? null : +v);
    const c = { s: ix('storenbr'), sn: ix('storename'), i: ix('itemnbr'), d: ix('itemdesc1'), cr: ix('createdate'), ef: ix('effectivedate'), st: ix('itemstatus'), tr: ix('currtraitedstoreitemcomb'), va: ix('currvalidstoreitemcomb'), ty: ix('itemtype'), oh: ix('currstronhandqty'), q: ix('vendorsequencenbr') };
    const txt = (f, j) => (j < 0 || f[j] == null ? '' : String(f[j]).trim());
    const out = [];
    for (let r = hi + 1; r < filas.length; r++) {
      const f = filas[r]; if (!f || f[c.s] == null || f[c.i] == null) continue;
      const s = String(f[c.s]).replace(/\.0+$/, ''), it = String(f[c.i]).replace(/\.0+$/, ''); if (!/^\d+$/.test(s)) continue;
      out.push({ s, it, sn: txt(f, c.sn), d: txt(f, c.d), cr: txt(f, c.cr), ef: txt(f, c.ef), st: txt(f, c.st).toUpperCase(), tr: c.tr < 0 ? null : num(f[c.tr]), va: c.va < 0 ? null : num(f[c.va]), ty: txt(f, c.ty).replace(/\.0+$/, ''), oh: c.oh < 0 ? null : num(f[c.oh]), q: txt(f, c.q).replace(/\.0+$/, '') });
    }
    if (!out.length) throw new Error('El reporte no trae combinaciones.');
    return out;
  }
  async function guardarCST(fecha, archivo, filas) {
    await cargarCST();
    if (CST.fecha && fecha < CST.fecha) return false;
    CST = { fecha, archivo, filas }; await metaSet('combStatus', { fecha, archivo, filas });
    CST.m = new Map(filas.map((r) => [r.s + '|' + r.it, r])); MEMO.delete('cmbA');
    /* Informativo: no toca el Item Status ni las combinaciones que usan las otras pantallas y apps. */
    return true;
  }
  /* Secuencia de CEDI de la tienda: la que más usan sus combinaciones CrossDock en el reporte. */
  function seqTienda(s) {
    const n = { 1: 0, 2: 0 };
    for (const r of CST.filas) if (r.s === s && (r.q === '1' || r.q === '2')) n[r.q]++;
    return n[1] || n[2] ? (n[2] > n[1] ? '2' : '1') : '';
  }
  function combAnalisis() { return memo('cmbA', combAnalisisCalc); }
  function combAnalisisCalc() {
    const m = CST.m, usadas = new Set(), acordadas = [];
    const seqCache = new Map(), sqT = (s) => { if (!seqCache.has(s)) seqCache.set(s, seqTienda(s)); return seqCache.get(s); };
    const its = items().filter((x) => x.activo !== false), NA = naGet(), naCon = [];
    for (const [s, t] of TI) {
      if (!tiendaActiva(t)) continue;
      const tipo = String(t.tipo || (/cross/i.test(t.canal) ? 33 : 37)), cd = tipo === '33';
      its.filter((x) => x.tipo === tipo).forEach((x) => {
        const base = { k: s + '|' + x.item, s: +s, sk: s, it: x.item, nombre: t.nombre || '', formato: t.formato || '', canal: t.canal || '', tipo: +tipo, clave: claveVis(x.item) };
        let r = m.get(s + '|' + x.item), de = '';
        if (!r) { const otro = CONTRA.get(x.clave + '|' + (cd ? '37' : '33')); const o = otro && m.get(s + '|' + otro); if (o) { r = o; de = otro; } }
        if (r) usadas.add(r.s + '|' + r.it);
        const esperada = cd ? ((r && (r.q === '1' || r.q === '2') ? r.q : sqT(s)) || '1/2') : '0';
        let cat;
        const na = noAplica(s, t.formato || '', x.clave, NA);
        if (na) cat = 'na';
        else if (!r) cat = 'falta';
        else if (de) cat = 'otro';
        else if (r.st !== 'A') cat = 'status';
        else if (r.tr === 0 || r.va === 0) cat = 'trait';
        else if (cd ? !(r.q === '1' || r.q === '2') : r.q !== '0') cat = 'seq';
        else cat = 'ok';
        const seqMal = !!r && (cd ? !(r.q === '1' || r.q === '2') : r.q !== '0');
        acordadas.push({ ...base, cb: x.clave, cat, de, st: r ? r.st : '', tr: r ? r.tr : null, oh: r ? r.oh : null, q: r ? r.q : '', esperada, seqMal, ef: r ? r.ef : '' });
        if (na && r && r.tr) naCon.push({ ...base, it: r.it, clave: claveVis(r.it), st: r.st, tr: r.tr, oh: r.oh, q: r.q, motivo: 'Marcada «No aplica» y Walmart la tiene con trait' });
      });
    }
    const fuera = naCon.slice(), nuevas = new Map();
    for (const r of CST.filas) {
      if (usadas.has(r.s + '|' + r.it)) continue;
      const t = TI.get(r.s), x = IT.get(r.it);
      if (!t) { const n = nuevas.get(r.s) || { s: +r.s, sk: r.s, nombre: r.sn, combos: 0, trait: 0, oh: 0, q: { 0: 0, 1: 0, 2: 0 } }; n.combos++; if (r.tr) n.trait++; n.oh += r.oh > 0 ? r.oh : 0; if (n.q[r.q] != null) n.q[r.q]++; nuevas.set(r.s, n); continue; }
      const motivo = !t ? 'Tienda fuera del maestro' : !tiendaActiva(t) ? 'Tienda inactiva' : !x ? 'Ítem fuera de Item NBR' : x.activo === false ? 'Ítem dado de baja' : 'Ítem de otro canal';
      fuera.push({ k: r.s + '|' + r.it, s: +r.s, sk: r.s, it: r.it, nombre: t ? t.nombre || '' : r.sn, formato: t ? t.formato || '' : '', canal: t ? t.canal || '' : '', clave: x ? claveVis(r.it) : r.d, st: r.st, tr: r.tr, oh: r.oh, q: r.q, motivo });
    }
    const sinTraitOH = CST.filas.filter((r) => (r.tr === 0 || r.va === 0) && r.oh > 0).map((r) => {
      const t = TI.get(r.s), x = IT.get(r.it), a = acordadas.find((z) => z.sk === r.s && (z.it === r.it || z.de === r.it));
      return { k: r.s + '|' + r.it, s: +r.s, sk: r.s, it: r.it, nombre: t ? t.nombre || '' : r.sn, formato: t ? t.formato || '' : '', canal: t ? t.canal || '' : '', clave: x ? claveVis(r.it) : r.d, oh: r.oh, q: r.q, acordada: !!a && !a.de };
    });
    const tNuevas = [...nuevas.values()].map((n) => { const q = n.q[0] >= n.q[1] + n.q[2] ? '0' : n.q[2] > n.q[1] ? '2' : '1'; return { ...n, seq: q, tipo: q === '0' ? 37 : 33, canal: q === '0' ? 'Directo' : 'CrossDock' }; });
    return { acordadas, fuera, sinTraitOH, tNuevas };
  }
  async function pintarComb() {
    await cargarCST();
    const el = $('#v-comb'); const F = UI.fc || (UI.fc = { cat: 'pend', canal: '', formato: '', clave: '', q: '' });
    if (!CST.filas.length) {
      el.innerHTML = `<div class="card"><h2>Combinaciones</h2><p class="sub">Todavía no hay un reporte <b>PANISA Combination Status</b>. Súbelo en Documentos (se guarda en Crudos › Walmart Item Status) y pulsa «Actualizar» en Base de datos, o cárgalo aquí.</p>
        <label class="btn" style="cursor:pointer">Cargar Combination Status…<input type="file" id="cbFile" accept=".xlsx,.xls" hidden></label><p class="msg" id="cbMsg"></p></div>`;
      wireCombFile(); return;
    }
    const A = combAnalisis(), ac = A.acordadas;
    const cnt = (c) => ac.filter((r) => r.cat === c).length, pend = ac.filter((r) => r.cat !== 'ok' && r.cat !== 'na').length, acu = ac.length - cnt('na');
    const filtro = (r) => (!F.canal || r.canal === F.canal) && (!F.formato || r.formato === F.formato) && (!F.clave || r.clave === F.clave) && (!F.q || (r.s + ' ' + r.nombre).toLowerCase().includes(F.q.toLowerCase()));
    const fil = ac.filter((r) => (F.cat === 'todas' || (F.cat === 'pend' ? r.cat !== 'ok' && r.cat !== 'na' : r.cat === F.cat)) && filtro(r));
    const opts = (k, l) => [...new Set(l.map((r) => r[k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'es', { numeric: true }));
    const sel = (id, v, l, ops) => `<select id="${id}"><option value="">${l}</option>${ops.map((x) => `<option${String(x) === String(v) ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
    const kpi = (cat, t, n, s) => `<button class="kpi kpiBtn" data-cat="${cat}" style="${F.cat === cat ? 'border-color:var(--tx3,#888)' : ''}"><small>${t}</small><b class="${CAT[cat] ? CAT[cat].c : ''}">${n0(n)}</b><span>${s}</span></button>`;
    const trTxt = (r) => (r.tr == null ? '—' : r.tr ? 'Sí' : '<span class="cero">No</span>');
    const cols = [...STD,
      { k: 'cat', t: 'Situación', v: (r) => `<span class="${CAT[r.cat].c}">${CAT[r.cat].t}</span>${r.de ? ` <span class="muted">(${esc(claveVis(r.de))} · ${r.de})</span>` : ''}`, o: (r) => Object.keys(CAT).indexOf(r.cat) },
      { k: 'st', t: 'Item Status', v: (r) => (r.st ? esc(r.st) : '<span class="muted">------</span>'), o: (r) => r.st || '~' },
      { k: 'tr', t: 'Trait', v: trTxt, o: (r) => (r.tr == null ? 2 : r.tr) },
      { k: 'q', t: 'Proveedor', v: (r) => (r.q !== '' ? `<span class="${r.seqMal ? 'cero' : ''}" title="${esc(SEQ_TXT[r.q] || '')}">${provTxt(r.q)}</span>` : '<span class="muted">—</span>'), o: (r) => r.q },
      { k: 'esp', t: 'Debe ser', v: (r) => `<span title="${esc(SEQ_TXT[r.esperada] || 'CEDI Panisa 1 o 2')}">${provTxt(r.esperada)}</span>`, o: (r) => r.esperada },
      { k: 'oh', t: 'OH', r: 1, v: (r) => (r.oh == null ? '—' : n0(r.oh)), o: (r) => (r.oh == null ? -1e9 : r.oh) },
      { k: 'acc', t: 'Acción', v: (r) => esc(CAT[r.cat].a), o: (r) => CAT[r.cat].a },
      { k: 'na', t: '', v: (r) => `<button class="btn sec mini" data-na="${r.sk}|${esc(r.cb)}|${r.cat === 'na' ? 0 : 1}" title="Sólo en esta tienda y esta clave (los dos canales)">${r.cat === 'na' ? 'Sí aplica aquí' : 'No aplica aquí'}</button>` }];
    /* Resumen por clave: cuántas tiendas acordadas y cómo están. */
    const porClave = new Map();
    ac.filter(filtro).forEach((r) => { const p = porClave.get(r.clave) || { clave: r.clave, tot: 0, falta: 0, otro: 0, status: 0, trait: 0, seq: 0, ok: 0, na: 0 }; p[r.cat]++; if (r.cat !== 'na') p.tot++; porClave.set(r.clave, p); });
    const nz = (v, c) => (v ? `<span class="${c}">${n0(v)}</span>` : '<span class="muted">0</span>');
    const colsK = [{ k: 'clave', t: 'Clave', v: (r) => `<b>${esc(r.clave)}</b>`, o: (r) => r.clave }, { k: 'tot', t: 'Acordadas', r: 1, v: (r) => n0(r.tot), o: (r) => r.tot },
      { k: 'ok', t: 'Correctas', r: 1, v: (r) => nz(r.ok, 'pos'), o: (r) => r.ok }, { k: 'pc', t: '% correctas', r: 1, v: (r) => pc(r.tot ? r.ok / r.tot : null), o: (r) => (r.tot ? r.ok / r.tot : -1) },
      ...['falta', 'otro', 'status', 'trait', 'seq', 'na'].map((c) => ({ k: c, t: CAT[c].t, r: 1, v: (r) => nz(r[c], CAT[c].c), o: (r) => r[c] }))];
    const colsF = [...STD, { k: 'motivo', t: 'Por qué está fuera', v: (r) => esc(r.motivo), o: (r) => r.motivo }, { k: 'st', t: 'Item Status', v: (r) => esc(r.st), o: (r) => r.st },
      { k: 'tr', t: 'Trait', v: trTxt, o: (r) => (r.tr == null ? 2 : r.tr) }, { k: 'q', t: 'Proveedor', v: (r) => provTxt(r.q), o: (r) => r.q }, { k: 'oh', t: 'OH', r: 1, v: (r) => (r.oh == null ? '—' : n0(r.oh)), o: (r) => (r.oh == null ? -1e9 : r.oh) },
      { k: 'acc', t: 'Acción', v: (r) => (r.tr ? 'Pedir baja' : '<span class="muted">Sin trait: no se surte</span>'), o: (r) => (r.tr ? 0 : 1) }];
    const colsS = [...STD, { k: 'acordada', t: 'Surtido', v: (r) => (r.acordada ? 'Acordada' : '<span class="cero">Fuera de surtido</span>'), o: (r) => (r.acordada ? 0 : 1) }, { k: 'q', t: 'Proveedor', v: (r) => provTxt(r.q), o: (r) => r.q }, { k: 'oh', t: 'OH', r: 1, v: (r) => n0(r.oh), o: (r) => r.oh },
      { k: 'acc', t: 'Seguimiento', v: (r) => (r.acordada ? 'Pedir activar trait antes de que se agote' : 'Producto que ya no se repone: vigilar devolución'), o: (r) => (r.acordada ? 0 : 1) }];
    const fueraF = A.fuera.filter(filtro), sinF = A.sinTraitOH.filter(filtro);
    el.innerHTML = `<div class="card"><div class="fila" style="justify-content:space-between"><div><h2>Combinaciones</h2><p class="sub" style="margin:0">Surtido acordado (cada tienda activa × los ítems activos de su canal, como DB 2026 › Combinaciones) contra el <b>Combination Status</b> de Walmart del ${esc(corta(CST.fecha))}/${CST.fecha.slice(0, 4)} (${n0(CST.filas.length)} combinaciones en el reporte).<br>Proveedor 240502-81-<b>0</b> Directas · <b>1</b> CEDI Panisa 1 · <b>2</b> CEDI Panisa 2. <b>Informativo</b>: esta pestaña no cambia nada en las otras apps.</p></div>
      <div class="fila"><label class="btn sec" style="cursor:pointer">Cargar Combination Status…<input type="file" id="cbFile" accept=".xlsx,.xls" hidden></label><button class="btn" id="cbXls">Excel para Walmart</button></div></div>
      <p class="msg" id="cbMsg"></p>
      <div class="kpis" style="margin-top:12px">
        ${kpi('todas', 'Acordadas', acu, n0(TI ? [...TI.values()].filter(tiendaActiva).length : 0) + ' tiendas activas')}
        ${kpi('ok', 'Correctas', cnt('ok'), pc(acu ? cnt('ok') / acu : null) + ' del surtido')}
        ${kpi('pend', 'Por corregir', pend, 'todo lo que no está correcto')}
        ${kpi('falta', 'No existen', cnt('falta'), 'pedir alta')}
        ${kpi('otro', 'Con ítem del otro canal', cnt('otro'), 'la tienda tiene el ítem Directo/CD equivocado')}
        ${kpi('trait', 'Sin trait', cnt('trait'), 'existen pero no se surten')}
        ${kpi('status', 'Status no A', cnt('status'), 'pedir reactivar')}
        ${kpi('seq', 'Proveedor no corresponde', cnt('seq'), 'Directa con CEDI o al revés')}
        ${kpi('na', 'No aplica', cnt('na'), 'marcadas por formato o tienda')}
      </div>
      <div class="fila" style="margin:4px 0 10px"><input type="search" id="cbQ" placeholder="Tienda…" value="${esc(F.q)}">${sel('cbCanal', F.canal, 'Todos los canales', opts('canal', ac))}${sel('cbFmt', F.formato, 'Todos los formatos', opts('formato', ac))}${sel('cbClave', F.clave, 'Todas las claves', opts('clave', ac))}<span class="muted">${n0(fil.length)} combinaciones · ${F.cat === 'pend' ? 'por corregir' : F.cat === 'todas' ? 'todas (con las que no aplican)' : CAT[F.cat].t.toLowerCase()}</span></div>
      ${tablaHTML('cmbA', cols, fil, { orden: { k: 's', d: 1 }, limite: 500, alto: '520px' })}</div>
      ${naMatriz(ac)}
      ${A.tNuevas.length ? `<div class="card"><h2>Tiendas nuevas</h2><p class="sub" style="margin:0 0 10px">Walmart ya tiene combinaciones en estas tiendas y no están en el maestro. El canal sale del proveedor de sus combinaciones (0 Directas, 1/2 CEDI). Nada se agrega solo: «Agregar al maestro» abre la ficha para que completes formato y GLN; al guardarla, la tienda queda en el maestro que usan todas las apps.</p>
        ${tablaHTML('cmbN', [{ k: 's', t: 'Tienda', v: (r) => r.s, o: (r) => r.s }, { k: 'nombre', t: 'Nombre (Walmart)', v: (r) => esc(r.nombre), o: (r) => r.nombre }, { k: 'canal', t: 'Canal sugerido', v: (r) => `${r.canal} · ${r.tipo}${r.seq !== '0' ? ' · ' + SEQ_TXT[r.seq] : ''}`, o: (r) => r.tipo },
          { k: 'combos', t: 'Combinaciones', r: 1, v: (r) => n0(r.combos), o: (r) => r.combos }, { k: 'trait', t: 'Con trait', r: 1, v: (r) => n0(r.trait), o: (r) => r.trait }, { k: 'oh', t: 'OH', r: 1, v: (r) => n0(r.oh), o: (r) => r.oh },
          { k: 'add', t: '', v: (r) => `<button class="btn mini" data-addt="${r.sk}">Agregar al maestro…</button>` }], A.tNuevas, { orden: { k: 's', d: 1 } })}</div>` : ''}
      <div class="card"><h2>Por clave</h2><p class="sub" style="margin:0 0 10px">Con los filtros de canal, formato y tienda de arriba.</p>${tablaHTML('cmbK', colsK, [...porClave.values()], { orden: { k: 'clave', d: 1 } })}</div>
      <div class="card"><h2>Fuera del surtido</h2><p class="sub" style="margin:0 0 10px">Combinaciones que Walmart tiene y que no están en el surtido acordado (ítem del otro canal, ítem dado de baja, tienda inactiva o fuera del maestro). ${n0(fueraF.length)} · ${n0(fueraF.filter((r) => r.tr).length)} con trait.</p>${tablaHTML('cmbF', colsF, fueraF, { orden: { k: 's', d: 1 }, alto: '420px' })}</div>
      <div class="card"><h2>Sin trait con OH</h2><p class="sub" style="margin:0 0 10px">Lista de seguimiento: combinaciones sin trait que todavía tienen inventario en la tienda (${n0(sinF.length)} · ${n0(sinF.reduce((t, r) => t + r.oh, 0))} unidades). Walmart ya no las repone.</p>${tablaHTML('cmbS', colsS, sinF, { orden: { k: 'oh', d: -1 }, alto: '420px' })}</div>`;
    wireTablas(el, pintarComb);
    const re = () => { clearTimeout(re.t); re.t = setTimeout(() => { pintarComb().then(() => { const i = $('#cbQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 250); };
    $('#cbQ').oninput = (e) => { F.q = e.target.value; re(); };
    $('#cbCanal').onchange = (e) => { F.canal = e.target.value; pintarComb(); };
    $('#cbFmt').onchange = (e) => { F.formato = e.target.value; pintarComb(); };
    $('#cbClave').onchange = (e) => { F.clave = e.target.value; pintarComb(); };
    el.querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => { F.cat = b.dataset.cat; pintarComb(); }; });
    el.querySelectorAll('[data-na]').forEach((b) => { b.onclick = () => { const [st, cb, v] = b.dataset.na.split('|'); const NA = naGet(); const tf = TI.get(st); const porF = !!NA.f[cb + '|' + ((tf && tf.formato) || '')]; if ((v === '1') === porF) delete NA.t[st + '|' + cb]; else NA.t[st + '|' + cb] = +v; naSet(NA); pintarComb(); }; });
    el.querySelectorAll('[data-naf]').forEach((b) => { b.onclick = () => { const NA = naGet(); const k = b.dataset.naf; if (NA.f[k]) delete NA.f[k]; else NA.f[k] = 1; naSet(NA); pintarComb(); }; });
    el.querySelectorAll('[data-addt]').forEach((b) => { b.onclick = () => { const n = A.tNuevas.find((x) => x.sk === b.dataset.addt); dlgTienda(null, { s: n.sk, tipo: n.tipo, canal: n.canal, nombre: String(n.nombre || '').toUpperCase(), nota: n.seq !== '0' ? SEQ_TXT[n.seq] : '' }, () => { MEMO.delete('cmbA'); pintarComb(); }); }; });
    wireCombFile();
    $('#cbXls').onclick = () => {
      const fecha = CST.fecha;
      const h = ['STR NBR', 'STR NAME', 'FORMATO', 'CANAL', 'ITEM NBR', 'CLAVE', 'SITUACION', 'ITEM STATUS', 'TRAITED', 'PROVEEDOR ACTUAL', 'PROVEEDOR CORRECTO', 'OH', 'ACCION'];
      const fila = (r) => [r.s, r.nombre, r.formato, r.canal, +r.it, r.clave, CAT[r.cat].t + (r.de ? ` (tiene ${r.de})` : ''), r.st || '------', r.tr == null ? '' : r.tr, r.q !== '' ? '24050281' + r.q : '', r.esperada.length === 1 ? '24050281' + r.esperada : '240502811 / 240502812', r.oh == null ? '' : r.oh, CAT[r.cat].a];
      const sol = ac.filter((r) => r.cat !== 'ok' && r.cat !== 'na' && filtro(r)).sort((a, b) => a.s - b.s || a.clave.localeCompare(b.clave));
      const hoja = (aoa, w) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = w.map((x) => ({ wch: x })); ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: aoa[0].length - 1 } }) }; return ws; };
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, hoja([h].concat(sol.map(fila)), [8, 26, 10, 10, 11, 9, 24, 7, 7, 13, 22, 7, 30]), 'Por corregir');
      XLSX.utils.book_append_sheet(wb, hoja([['STR NBR', 'STR NAME', 'FORMATO', 'CANAL', 'ITEM NBR', 'CLAVE', 'MOTIVO', 'ITEM STATUS', 'TRAITED', 'PROVEEDOR', 'OH', 'ACCION']].concat(fueraF.map((r) => [r.s, r.nombre, r.formato, r.canal, +r.it, r.clave, r.motivo, r.st, r.tr == null ? '' : r.tr, r.q !== '' ? '24050281' + r.q : '', r.oh == null ? '' : r.oh, r.tr ? 'Pedir baja' : ''])), [8, 26, 10, 10, 11, 9, 24, 7, 7, 11, 7, 12]), 'Fuera de surtido');
      XLSX.utils.book_append_sheet(wb, hoja([['STR NBR', 'STR NAME', 'FORMATO', 'CANAL', 'ITEM NBR', 'CLAVE', 'SURTIDO', 'PROVEEDOR', 'OH']].concat(sinF.map((r) => [r.s, r.nombre, r.formato, r.canal, +r.it, r.clave, r.acordada ? 'Acordada' : 'Fuera de surtido', r.q !== '' ? '24050281' + r.q : '', r.oh])), [8, 26, 10, 10, 11, 9, 16, 11, 7]), 'Sin trait con OH');
      guardarLibro(wb, `Combinaciones_${fecha}.xlsx`);
    };
  }
  /* Matriz clave × formato: qué se surte en cada formato. Cada celda dice cuántas combinaciones del
     formato están correctas en Walmart, para decidir con datos. */
  function naMatriz(ac) {
    const NA = naGet();
    const fmts = [...new Set(ac.map((r) => r.formato).filter(Boolean))].sort();
    const cbs = [...new Set(ac.map((r) => r.cb))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    const st = new Map(); ac.forEach((r) => { const k = r.cb + '|' + r.formato, v = st.get(k) || { tot: 0, ok: 0 }; v.tot++; if (r.st === 'A' && r.tr && !r.de) v.ok++; st.set(k, v); });
    const exc = Object.keys(NA.t).length;
    return `<div class="card"><h2>Surtido por formato</h2><p class="sub" style="margin:0 0 10px">Clic en una celda para marcar la clave como <b>No aplica</b> en ese formato (los dos canales). Sólo cambia esta pestaña. El número es cuántas combinaciones del formato tiene Walmart activas y con trait, de las que da la regla.${exc ? ` Además hay ${n0(exc)} excepciones por tienda (botón en la tabla de arriba).` : ''}</p>
      <div class="tbox"><table class="tb"><thead><tr><th>Clave</th>${fmts.map((f) => `<th class="r">${esc(f)}</th>`).join('')}</tr></thead><tbody>
      ${cbs.map((cb) => `<tr><td><b>${esc(cb)}</b></td>${fmts.map((f) => { const k = cb + '|' + f, v = st.get(k) || { tot: 0, ok: 0 }, na = !!NA.f[k];
        return `<td class="r"><button class="btn ${na ? 'sec' : ''} mini" data-naf="${esc(k)}" style="min-width:124px${na ? ';opacity:.75' : ''}" title="${na ? 'Marcada No aplica: clic para que aplique' : 'Aplica: clic para marcar No aplica'}">${na ? 'No aplica' : 'Aplica'} · ${n0(v.ok)}/${n0(v.tot)}</button></td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div></div>`;
  }
  function wireCombFile() {
    const i = $('#cbFile'); if (!i) return;
    i.onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      const m = $('#cbMsg');
      try {
        const buf = await f.arrayBuffer(), filas = leerCombStatus(buf);
        const fecha = pedidoDe(buf) || iso(new Date(f.lastModified));
        CST = null; await cargarCST(); CST.fecha = ''; await guardarCST(fecha, f.name, filas);
        await pintarComb(); const m2 = $('#cbMsg'); if (m2) m2.textContent = `Combination Status cargado: ${n0(filas.length)} combinaciones (${corta(fecha)}).`;
      } catch (err) { m.className = 'msg err'; m.textContent = 'No se pudo leer: ' + (err.message || err); }
    };
  }

  /* ---------- Fase 3: Excel con las plantillas de Kurt (carpeta DataBase\Plantillas IA) ---------- */
  const PLANT = { prom: 'Promedio Venta.xlsx', ip: 'IP Diario Anual.xlsx', db: 'DB.xlsx' };
  async function carpetaPlantillas(pedir) {
    let h = await metaGet('plantillasDir').catch(() => null);
    if (h && h.queryPermission) {
      let p = await h.queryPermission({ mode: 'read' });
      if (p !== 'granted' && pedir) p = await h.requestPermission({ mode: 'read' });
      if (p === 'granted') return h;
      if (!pedir) return h;
    }
    if (!pedir || !window.showDirectoryPicker) return null;
    h = await showDirectoryPicker({ id: 'plantillasWM', mode: 'read' });
    await metaSet('plantillasDir', h); return h;
  }
  async function leerPlantilla(nombre) {
    try {
      const h = await carpetaPlantillas(true);
      if (h) { const f = await (await h.getFileHandle(nombre)).getFile(); return { buf: await f.arrayBuffer(), de: h.name }; }
    } catch (e) {
      if (e && e.name === 'AbortError') return null;
      if (!(e && e.name === 'NotFoundError')) throw e;
    }
    /* No está en la carpeta (o el navegador no deja vincular carpetas): se pide el archivo. */
    const f = await new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.xlsx'; i.onchange = () => ok(i.files[0] || null); i.click(); });
    return f ? { buf: await f.arrayBuffer(), de: 'archivo elegido' } : null;
  }
  async function guardarBlob(blob, nombre) {
    if (window.showSaveFilePicker) {
      try { const h = await showSaveFilePicker({ suggestedName: nombre, types: [{ description: 'Excel', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] }); const w = await h.createWritable(); await w.write(blob); await w.close(); return true; }
      catch (e) { if (e.name === 'AbortError') return false; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); return true;
  }
  /* Combinaciones del año con su descripción, como las filas de tus archivos. */
  function combosAnio(anio) {
    const keys = new Set();
    for (const [f, d] of DIAS) if (f.startsWith(anio)) Object.keys(d.c).forEach((k) => keys.add(k));
    /* Más las combinaciones vigentes (tienda activa, Item Status A), aunque todavía no tengan datos. */
    if (+anio >= new Date().getFullYear()) combinaciones().forEach((c) => { if (c.activa) keys.add(c.k); });
    return [...keys].map((k) => {
      const [s, it] = k.split('|'), t = tienda(s), x = IT.get(it) || {};
      const tipo = t.tipo || (/cross/i.test(t.canal) ? 33 : 37);
      return { k, s: +s, it, canal: t.canal || (tipo === 33 ? 'CrossDock' : 'Directo'), tipo, formato: t.formato || '', nombre: t.nombre || '', cid: +x.cid || x.cid || '', itype: x.tipo && String(x.tipo) === String(tipo) ? +x.tipo : '------', clave: claveVis(it) };
    }).sort((a, b) => a.s - b.s || a.clave.localeCompare(b.clave));
  }
  const valorDia = (d, k, j) => { const r = DIAS.get(d); const v = r && r.c[k] ? r.c[k][j] : null; return v == null ? null : v; };
  function ventaSemanaK(wm) {
    if (!ventaSemanaK.c) ventaSemanaK.c = new Map();
    if (!ventaSemanaK.c.has(wm)) { const r = rangoWM(wm); ventaSemanaK.c.set(wm, ventaSemanas([r]) ); }
    return ventaSemanaK.c.get(wm);
  }
  async function plantillaExcel(cual, anio, msg) {
    const prog = (t) => { msg.textContent = t; };
    const yield_ = () => new Promise((r) => setTimeout(r, 20));
    if (!window.JSZip || !window.PlantillasWM) throw new Error('No cargó el lector de plantillas; recarga la página.');
    prog('Leyendo la plantilla ' + PLANT[cual] + '…');
    const pl = await leerPlantilla(PLANT[cual]); if (!pl) { prog(''); return; }
    await yield_();
    if (cual === 'prom') {
      const P = promedios(); if (!P.sems.length) throw new Error('Sin venta en la base todavía.');
      const filas = filasPromedios(P);
      const blob = await PlantillasWM.promedioVenta(pl.buf, filas, P.sems, prog);
      const ult = P.sems[P.sems.length - 1].wm;
      if (await guardarBlob(blob, `Promedio Venta ${P.sems[Math.max(0, P.sems.length - 5)].wm}-${ult}.xlsx`)) prog(`Listo: ${n0(filas.length)} combinaciones, semanas ${P.sems.slice(-5).map((w) => w.wm).join(', ')}.`); else prog('');
      return;
    }
    if (cual === 'ip') {
      const combos = combosAnio(anio);
      const r = await PlantillasWM.ipDiarioAnual(pl.buf, +anio, valorDia, prog, combos);
      if (await guardarBlob(r.blob, `IP Diario Anual ${anio}.xlsx`)) prog(`Listo: ${n0(r.filasPl)} filas de la plantilla` + (r.agregadas ? ` + ${n0(r.agregadas)} combinaciones nuevas agregadas al final` : '') + '.'); else prog('');
      return;
    }
    if (cual === 'db') {
      ventaSemanaK.c = null;
      const combos = combosAnio(anio);
      const valorSem = (wm, k, q) => {
        if (q === 'vt') { const a = ventaSemanaK(wm).get(k); return a && a[0] != null ? a[0] : null; }
        const w = SEM.get(String(wm)); const v = w && w.dev && w.dev[k]; return v ? v[2] : null;
      };
      const r = await PlantillasWM.db(pl.buf, +anio, combos, valorDia, null, valorSem, frSemana, prog);
      if (await guardarBlob(r.blob, `DB ${anio}.xlsx`)) prog(`Listo: ${n0(combos.length)} combinaciones en IP DIARIO, VT DIARIO, VT SEMANAL y DEV SEMANAL, y el Fill Rate.` + (r.reporte.length ? ' ' + r.reporte.join(' ') : '')); else prog('');
    }
  }
  function pintarExportar() {
    const el = $('#v-exportar');
    const anios = [...new Set(fechas().map((f) => f.slice(0, 4)))].sort().reverse();
    const anioSig = String(new Date().getFullYear() + 1), aniosP = [anioSig].concat(anios.filter((a) => a !== anioSig));
    el.innerHTML = `<div class="card"><h2>IP Diario Anual</h2><p class="sub">Las pestañas de tu archivo: IP, V Diaria, IP Negativos, IP 0 e INSTOCK, una columna por día y una fila por combinación tienda × ítem (ya regularizada). Con formato sencillo; para tu formato exacto usa «Con tus plantillas».</p>
      <div class="fila"><select id="xAnio">${anios.map((a) => `<option>${a}</option>`).join('')}</select><button class="btn" id="xIP" ${anios.length ? '' : 'disabled'}>Generar IP Diario Anual</button></div><p class="msg" id="xMsg"></p></div>
      <div class="card"><h2>Promedios de venta</h2><p class="sub">El promedio de ${NSEM()} semanas por combinación (lo que compartes cada semana).</p><button class="btn" id="xProm">Excel de promedios</button></div>
      <div class="card"><h2>Con tus plantillas</h2><p class="sub">Llena tus archivos de <b>DataBase\\Plantillas IA</b> tal cual: mismos formatos, colores, tablas y fórmulas (Excel recalcula al abrir). La primera vez elige esa carpeta; queda vinculada. IP Diario Anual llena las combinaciones que ya trae la plantilla (tienda en C, ítem en H).</p>
      <div class="fila"><select id="pAnio">${aniosP.map((a) => `<option${a === anios[0] ? ' selected' : ''}>${a}</option>`).join('')}</select>
      <button class="btn" id="pProm">Promedio Venta</button><button class="btn" id="pIP">IP Diario Anual</button><button class="btn" id="pDB">DB del año</button>
      <button class="btn sec" id="pDir">Cambiar carpeta de plantillas</button></div><p class="msg" id="pMsg"></p></div>`;
    $('#xIP').onclick = async () => { const a = $('#xAnio').value; $('#xMsg').textContent = 'Armando el libro…'; await new Promise((r) => setTimeout(r, 30)); const wb = excelIPAnual(a); if (!wb) { $('#xMsg').textContent = 'No hay datos de ese año.'; return; } await guardarLibro(wb, `IP Diario Anual ${a}.xlsx`); $('#xMsg').textContent = 'Listo.'; };
    $('#xProm').onclick = () => { const P = promedios(); excelPromedios(P, filasPromedios(P)); };
    const corre = (cual) => async () => {
      const m = $('#pMsg'); m.classList.remove('err');
      el.querySelectorAll('#pProm,#pIP,#pDB').forEach((b) => { b.disabled = true; });
      try { await plantillaExcel(cual, $('#pAnio').value, m); } catch (e) { m.classList.add('err'); m.textContent = 'No se pudo: ' + (e.message || e); }
      el.querySelectorAll('#pProm,#pIP,#pDB').forEach((b) => { b.disabled = false; });
    };
    $('#pProm').onclick = corre('prom'); $('#pIP').onclick = corre('ip'); $('#pDB').onclick = corre('db');
    $('#pDir').onclick = async () => { try { await metaSet('plantillasDir', null); const h = await carpetaPlantillas(true); $('#pMsg').textContent = h ? 'Carpeta de plantillas: ' + h.name : ''; } catch (e) { if (e.name !== 'AbortError') $('#pMsg').textContent = 'No se pudo: ' + e.message; } };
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
    $('#bBorrar').onclick = async () => { if (!confirm('¿Vaciar toda la base de Walmart Análisis? (Los crudos y la historia siguen en tus carpetas y se pueden volver a cargar.)')) return; await tx('dias', 'readwrite', (s) => s.clear()); await metaSet('procesados', {}); DIAS.clear(); cambio(); UI.dia = null; pintarTodo(); };
  }

  /* El navegador pide de nuevo el permiso de la carpeta Crudos en cada sesión: sin él, los OH nuevos no
     entran y el último cierre se queda atrás. Se avisa arriba con un botón para darlo. */
  async function avisoPermisoCrudos() {
    try {
      const db = await new Promise((ok, mal) => { const r = indexedDB.open('centro_docs', 1); r.onupgradeneeded = () => r.transaction.abort(); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
      if (!db.objectStoreNames.contains('carpetas')) { db.close(); return; }
      const h = await new Promise((ok) => { const r = db.transaction('carpetas').objectStore('carpetas').get('crudos'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); });
      db.close(); if (!h) return;
      if ((await h.queryPermission({ mode: 'read' })) === 'granted') return;
      const eb = $('#estadoBase'); if (!eb || document.getElementById('avisoCrudos')) return;
      const d = document.createElement('div'); d.id = 'avisoCrudos'; d.className = 'aviso-crudos';
      d.innerHTML = '<span>Para traer los OH nuevos de la carpeta Crudos, el navegador necesita tu permiso otra vez.</span><button class="btn" type="button">Dar acceso y actualizar</button>';
      d.querySelector('button').onclick = async () => { d.remove(); await actualizarDesdeCrudos(true); };
      eb.after(d);
    } catch (_) {}
  }
  function estado() {
    const fo = conOH();
    $('#estadoBase').textContent = fo.length ? `Base: ${n0(fo.length)} días con OH · último cierre ${corta(fo[fo.length - 1])}/${fo[fo.length - 1].slice(0, 4)} (semana WM ${semWM(deIso(fo[fo.length - 1]))})` : 'La base está vacía: ve a «Base de datos».';
  }
  /* Devoluciones contra venta (devol.js, traído de Desviaciones). */
  let DEVOL = null;
  const getDevol = () => DEVOL || (DEVOL = window.DevolWM({ esc, rangoWM, deIso, sumarIso, tienda, IT: () => IT, CONTRA: () => CONTRA, SEM, DIAS, datosSemana, memo, guardarLibro }));
  function pintarDevol() { getDevol().pintar(); }
  /* Promotoría (promo.js): validación mensual de las facturas de Promotoría y Omnicanalidad. */
  let PROMO = null;
  /* Fill Rate de OC a tienda (fillrate.js), traído de Resumen Rutas. */
  let FILL = null;
  function pintarFill() { if (!FILL) FILL = window.FillRateWM({ carpetaCrudos, tienda, guardarLibro }); FILL.pintar(); }
  /* OC Directas (ocdir.js): lo que pide Walmart por producto, Directas y CEDI, en parrillas y QQ. */
  let OCD = null;
  function pintarOcd(op) { if (!OCD) OCD = window.OCDirWM({ esc, tienda, claveDe, carpetaCrudos, tablaHTML, wireTablas, tablaACanvas, compartirCanvas, corta, n0, n1 }); OCD.pintar(op); }
  function pintarPromo() { if (!PROMO) PROMO = window.PromoWM({ esc, tienda, compartirCanvas, guardarLibro }); PROMO.pintar(); }
  /* Desviaciones: Resumen semanal y Detalle (desv.js) + la app completa para lo que falta pasar. */
  let DESV = null;
  function pintarDesv() { if (!DESV) DESV = window.DesvWM({ esc, tienda, devol: getDevol, onResumen: () => publicarInsight() }); DESV.pintar(); }
  /* Reportes (reportes.js): Fill Rate, OH 0, Desviaciones y Ajuste FCST por canal y formato. */
  let REP = null;
  function pintarReportes() {
    if (!REP) REP = window.ReportesWM({ esc, tienda, frSemana, filasDia, conOH, semWM, deIso, iso, sumarIso, rangoWM, datosSemana, semanasConVenta,
      desvDatos: async () => { if (!DESV) DESV = window.DesvWM({ esc, tienda, devol: getDevol, onResumen: () => publicarInsight() }); return DESV.datos(); } });
    REP.pintar();
  }
  /* Resumen para la tarjeta del Centro de Control (cc.insight.walmart). */
  function publicarInsight() {
    try {
      const fo = conOH(), dia = fo[fo.length - 1]; if (!dia) return;
      const K = kpis(filasDia(dia));
      let dev = null;
      try { const D = getDevol(), R = D.datos(); if (R) { const L = R.weeks[R.weeks.length - 1], o = D.dvSum(R, R.recs, [L]); const pa = lsGet('ad_paramsDev', {}) || {}; dev = { semana: L, venta: o.pos, dev: o.dev, q: o.q || null, pct: o.pct, meta: (() => { const o = lsGet('rz.wm.devMeta', null); const v = o != null ? +o : (pa.devMeta != null ? +pa.devMeta : 3.5); return (v > 0 ? v : 3.5) / 100; })() }; } } catch (_) {}
      const datos = { dia, semana: semWM(deIso(dia)), oh: K.oh, vt: K.vt, vsem: K.vsem, ins: K.ins, n: K.n, cero: K.cero, neg: K.neg, dev, desv: lsGet('wm.desvResumen', null) };
      const msg = { v: 1, app: 'walmart', actualizado: new Date().toISOString(), datos };
      localStorage.setItem('cc.insight.walmart', JSON.stringify(msg));
      if (window.parent !== window) window.parent.postMessage({ tipo: 'cc:insight', id: 'walmart', insight: msg }, '*');
    } catch (_) {}
  }
  const PINT = {};
  function pintarTodo(soloSiCambio) {
    const fo = conOH(); if (!UI.dia || !DIAS.has(UI.dia)) UI.dia = fo[fo.length - 1] || null;
    estado();
    const clave = VER + '|' + UI.dia + (UI.vista === 'semanal' ? '|' + (UI.sem || '') : '');
    if (publicarInsight.ver !== VER && conOH().length) { publicarInsight.ver = VER; setTimeout(publicarInsight, 0); }
    if (soloSiCambio && PINT[UI.vista] === clave && UI.vista !== 'base' && UI.vista !== 'promo' && UI.vista !== 'fill' && UI.vista !== 'ocd') return;
    PINT[UI.vista] = clave;
    ({ resumen: pintarResumen, inventario: pintarInventario, promedios: pintarPromedios, semanal: pintarSemanal, exportar: pintarExportar, base: pintarBase, tiendas: pintarTiendas, comb: pintarComb, devol: pintarDevol, desv: pintarDesv, promo: pintarPromo, reportes: pintarReportes, fill: pintarFill, ocd: () => pintarOcd() })[UI.vista]();
  }
  document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => {
    UI.vista = b.dataset.v;
    document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', x === b));
    document.querySelectorAll('section[id^="v-"]').forEach((s) => s.classList.toggle('oculto', s.id !== 'v-' + UI.vista));
    pintarTodo(true);
  });

  /* Documentos pide abrir el resumen del ZIP recién subido (localStorage 'wm.abrir'). */
  function abrirPedido() {
    const p = lsGet('wm.abrir', null); if (!p) return;
    localStorage.removeItem('wm.abrir');
    if (p.v !== 'ocd' || Date.now() - (p.ts || 0) > 120000) return;
    const b = document.querySelector('.tabs button[data-v="ocd"]'); if (b.getAttribute('aria-selected') !== 'true') b.onclick();
    pintarOcd({ dia: p.dia, vista: p.vista });
  }
  window.addEventListener('storage', (e) => { if (e.key === 'wm.abrir' && e.newValue && TI && TI.size) abrirPedido(); });

  (async function iniciar() {
    cargarItems(); cargarTiendas();
    try { DB = await abrir(); await cargarStatus(); await cargarDias(); await cargarSemanas(); FR = (await metaGet('fr')) || null; }
    catch (e) { $('#estadoBase').textContent = 'No se pudo abrir la base del navegador: ' + (e.message || e); return; }
    pintarTodo(); abrirPedido();
    /* Al abrir, si ya hay permiso sobre Crudos, se procesan los crudos nuevos sin preguntar. */
    if (await carpetaCrudos(false)) await actualizarDesdeCrudos(false);
    else avisoPermisoCrudos();
    publicarInsight();
    /* Desviaciones en segundo plano: reportes nuevos y resumen para el Centro. */
    setTimeout(() => { if (!DESV) DESV = window.DesvWM({ esc, tienda, devol: getDevol, onResumen: () => publicarInsight() }); DESV.fondo(); }, 1500);
  })();
  window.WalmartAnalisis = { procesarOH, leerOH, leerDev, procesarDev, procesarVentaSemana, textoWhatsApp, datosSemana, frSemana, leerCalculo, importarHistoria, promedios, excelIPAnual, DIAS, filasDia, plantillaExcel, combosAnio, combinaciones, guardarTienda, leerItemStatus, guardarStatus };
})();
