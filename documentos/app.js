/* Documentos · Centro de Control
   Recibe los crudos que Kurt genera (los baja a Descargas), reconoce cada uno
   y lo guarda en su carpeta dentro de Crudos (OneDrive):
     Semanal bodega/      Bodega_AAAA-MM-DD_al_AAAA-MM-DD.xlsx   (4 semanas, sábado a viernes)
     Semanal despacho/    Despacho_AAAA-MM-DD_al_AAAA-MM-DD.xlsx
     Despachos diarios/AAAA-MM/  el nombre original (AM, cierre…)
     Walmart venta/       OH_WM<semana>.xlsx      (OH Semana Ant: venta POS por tienda e item)
     Devoluciones Walmart/ Dev_SMWM_<semana>.xlsx
     Walmart RTL/ RTL_AAAA-MM-DD.xlsx · Walmart FCST/ FCST_AAAA-MM-DD.xlsx · Walmart Instock/ (copia en la carpeta de Desviaciones)
     OC Walmart D/AAAA-MM/ PDF de OC a tienda (tipo 0037) + OC Walmart D/oc_AAAA-MM.json (por fecha de entrega)
     OC Walmart CD/AAAA-MM/ PDF de OC a CEDI ("2301070226 Jue 03_2.pdf") + OC Walmart CD/oc_cd.json
     Otros/               lo que no se reconoce
     Tablas/Item_NBR.json la tabla Item NBR → clave
   Sólo en la laptop (Chrome/Edge): necesita permiso para escribir en la carpeta.
   La carpeta se guarda en IndexedDB 'centro_docs' (clave 'crudos'); Pedidos, que
   vive en el mismo sitio dentro del centro, la reutiliza para los crudos semanales. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d = 0) => (v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('es-GT', { maximumFractionDigits: d }));
  const pct = (v, d = 1) => (v == null || !isFinite(v) ? '—' : num(v * 100, d) + ' %');
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

  /* ---------- fechas ---------- */
  const DIA = 86400000;
  const iso = (f) => f.getFullYear() + '-' + String(f.getMonth() + 1).padStart(2, '0') + '-' + String(f.getDate()).padStart(2, '0');
  const deIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const sumar = (f, n) => new Date(f.getFullYear(), f.getMonth(), f.getDate() + n, 12);
  const hoy = () => { const h = new Date(); return new Date(h.getFullYear(), h.getMonth(), h.getDate(), 12); };
  const corta = (s) => { if (!s) return '—'; const f = deIso(s); return ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][f.getDay()] + ' ' + String(f.getDate()).padStart(2, '0') + '/' + ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'][f.getMonth()]; };
  function inicioWM(y) { const f = new Date(y, 1, 1, 12); let d = 6 - f.getDay(); if (d > 3) d -= 7; return sumar(f, d); }
  function semWM(f) { let y = f.getFullYear(); if (f < inicioWM(y)) y--; const w = Math.floor(Math.round((f - inicioWM(y)) / DIA) / 7) + 1; return String(y) + String(w).padStart(2, '0'); }
  /* La semana completa (sábado a viernes) anterior a la fecha f. */
  function semanaAnterior(f) { const sab = sumar(f, -((f.getDay() + 1) % 7)); return { desde: iso(sumar(sab, -7)), hasta: iso(sumar(sab, -1)) }; }
  /* El último viernes cerrado: el de la semana anterior completa. */
  const ultimoViernes = () => semanaAnterior(hoy()).hasta;
  function serialAIso(v) {
    if (typeof v === 'number' && isFinite(v) && v > 30000) return new Date(Math.round((v - 25569) * DIA)).toISOString().slice(0, 10);
    if (v instanceof Date) return iso(v);
    const s = String(v ?? '').trim();
    let r = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (r) return r[1] + '-' + r[2] + '-' + r[3];
    r = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (r) return r[3] + '-' + r[2].padStart(2, '0') + '-' + r[1].padStart(2, '0');
    return null;
  }

  /* ---------- carpeta Crudos ---------- */
  const DB = 'centro_docs', STORE = 'carpetas';
  const soporta = () => typeof window.showDirectoryPicker === 'function';
  function db() {
    return new Promise((ok, mal) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
    });
  }
  async function leerHandle() { try { const d = await db(); return await new Promise((ok) => { const r = d.transaction(STORE).objectStore(STORE).get('crudos'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch (_) { return null; } }
  async function guardarHandle(h) { const d = await db(); return new Promise((ok, mal) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(h, 'crudos'); t.oncomplete = ok; t.onerror = () => mal(t.error); }); }
  let carpeta = null;   // handle
  async function permiso(pedir) {
    if (!carpeta) return 'sin';
    const m = { mode: 'readwrite' };
    let p = 'prompt';
    try { p = await carpeta.queryPermission(m); if (p !== 'granted' && pedir) p = await carpeta.requestPermission(m); } catch (_) {}
    return p === 'granted' ? 'ok' : 'pedir';
  }
  async function elegirCarpeta() {
    const h = await window.showDirectoryPicker({ id: 'centro_crudos', mode: 'readwrite' });
    carpeta = h; await guardarHandle(h);
    await pintarCarpeta(); await escanear(); pintarTodo();
  }
  async function pintarCarpeta() {
    const el = $('#carpeta');
    if (!soporta()) { el.innerHTML = '<span>Este navegador no permite guardar en carpetas. Los crudos se cargan desde la <b>laptop</b> con Chrome o Edge.</span>'; return; }
    const p = await permiso(false);
    if (p === 'sin') el.innerHTML = '<span>Elige la carpeta <b>Crudos</b> (G:\\OneDrive\\Documents\\Panaderia\\Database\\Crudos). Si no existe, créala en el diálogo.</span><button class="btn" id="cElegir">Elegir carpeta</button>';
    else if (p === 'pedir') el.innerHTML = `<span>Carpeta <b>${esc(carpeta.name)}</b> · hace falta permiso para guardar.</span><button class="btn" id="cPermiso">Dar permiso</button><button class="btn sec mini" id="cElegir">Cambiar</button>`;
    else el.innerHTML = `<span class="pill g">Lista</span><span>Carpeta <b>${esc(carpeta.name)}</b></span><button class="btn sec mini" id="cElegir">Cambiar</button>`;
    const b1 = $('#cElegir'), b2 = $('#cPermiso');
    if (b1) b1.onclick = () => elegirCarpeta().catch(() => {});
    if (b2) b2.onclick = async () => { if ((await permiso(true)) === 'ok') { await pintarCarpeta(); await escanear(); pintarTodo(); } };
    const ep = $('#carpetaPromo'); if (!ep) return;
    const pp = await permisoPromo(false);
    if (pp === 'sin') ep.innerHTML = '<span>Promotoría: elige la carpeta <b>Reportes</b> (G:\\OneDrive\\Documents\\Panaderia\\Walmart\\Promotoria Eficiente\\Reportes).</span><button class="btn sec" id="pElegir">Elegir carpeta</button>';
    else if (pp === 'pedir') ep.innerHTML = `<span>Promotoría: carpeta <b>${esc(promoDir.name)}</b> · hace falta permiso.</span><button class="btn sec" id="pPermiso">Dar permiso</button><button class="btn sec mini" id="pElegir">Cambiar</button>`;
    else ep.innerHTML = `<span class="pill g">Lista</span><span>Promotoría: carpeta <b>${esc(promoDir.name)}</b> (por año)</span><button class="btn sec mini" id="pElegir">Cambiar</button>`;
    const p1 = $('#pElegir'), p2 = $('#pPermiso');
    if (p1) p1.onclick = () => elegirPromo().catch(() => {});
    if (p2) p2.onclick = async () => { if ((await permisoPromo(true)) === 'ok') await pintarCarpeta(); };
  }
  async function subcarpeta(ruta, crear) {
    const partes = ruta.split('/').filter(Boolean);
    let d = carpeta;
    /* «@promo/…» va a la carpeta de Promotoría (Promotoria Eficiente\Reportes), aparte de Crudos. */
    if (partes[0] === '@promo') { partes.shift(); d = promoDir; if (!d) throw new Error('Falta elegir la carpeta de Promotoría.'); }
    for (const p of partes) d = await d.getDirectoryHandle(p, { create: !!crear });
    return d;
  }
  /* ---------- carpeta de Promotoría (Reportes) ---------- */
  let promoDir = null;
  async function leerHandlePromo() { try { const d = await db(); return await new Promise((ok) => { const r = d.transaction(STORE).objectStore(STORE).get('promo'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch (_) { return null; } }
  async function guardarHandlePromo(h) { const d = await db(); return new Promise((ok, mal) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(h, 'promo'); t.oncomplete = ok; t.onerror = () => mal(t.error); }); }
  async function permisoPromo(pedir) {
    if (!promoDir) return 'sin';
    const m = { mode: 'readwrite' }; let p = 'prompt';
    try { p = await promoDir.queryPermission(m); if (p !== 'granted' && pedir) p = await promoDir.requestPermission(m); } catch (_) {}
    return p === 'granted' ? 'ok' : 'pedir';
  }
  async function elegirPromo() {
    const h = await window.showDirectoryPicker({ id: 'centro_promo', mode: 'readwrite' });
    promoDir = h; await guardarHandlePromo(h); await pintarCarpeta();
  }
  async function existe(ruta) {
    const partes = ruta.split('/'); const nombre = partes.pop();
    try { const d = await subcarpeta(partes.join('/'), false); await d.getFileHandle(nombre); return true; } catch (_) { return false; }
  }
  async function escribir(ruta, datos) {
    const partes = ruta.split('/'); const nombre = partes.pop();
    const d = await subcarpeta(partes.join('/'), true);
    const fh = await d.getFileHandle(nombre, { create: true });
    const w = await fh.createWritable(); await w.write(datos); await w.close();
  }
  async function leerArchivo(ruta) {
    const partes = ruta.split('/'); const nombre = partes.pop();
    const d = await subcarpeta(partes.join('/'), false);
    return (await d.getFileHandle(nombre)).getFile();
  }

  /* ---------- tipos de documento ---------- */
  const TIPOS = {
    bodega: { nombre: 'Crudo semanal de bodega', corto: 'Semanal bodega', carpeta: 'Semanal bodega', cada: 'semanal', usa: 'Pedidos (clientes y precios) y Producción (promedios PROM_VD)' },
    despacho: { nombre: 'Crudo semanal de despacho', corto: 'Semanal despacho', carpeta: 'Semanal despacho', cada: 'semanal', usa: 'Pedidos y Producción (promedios PROM_VD)' },
    diario: { nombre: 'Crudo diario de despachos', corto: 'Despacho diario', carpeta: 'Despachos diarios', cada: 'diario', usa: 'Resumen de Rutas' },
    ohd: { nombre: 'OH diario Walmart (semana en curso)', corto: 'OH diario WM', carpeta: 'Walmart OH diario', cada: 'diario', usa: 'Walmart Análisis (inventario, venta diaria, instock y promedios)' },
    oh: { nombre: 'OH semanal Walmart (Inv Semana Anterior: OH y venta)', corto: 'OH semanal WM', carpeta: 'Walmart venta', cada: 'semanal', usa: 'Devoluciones contra venta' },
    ocent: { nombre: 'OC y Entregas Walmart (unidades ordenadas y recibidas, semana anterior)', corto: 'OC y Entregas WM', carpeta: 'Walmart OC y entregas', cada: 'semanal', usa: 'DB Walmart' },
    dev: { nombre: 'Devoluciones Walmart', corto: 'Devoluciones WM', carpeta: 'Devoluciones Walmart', cada: 'semanal', usa: 'Devoluciones contra venta' },
    rtl: { nombre: 'RTL / DSS de Walmart (inventario)', corto: 'RTL Walmart', carpeta: 'Walmart RTL', cada: 'diario', usa: 'Desviaciones (inventario, quiebres y OC manuales)', pref: 'RTL' },
    fcst: { nombre: 'FCST de Walmart', corto: 'FCST Walmart', carpeta: 'Walmart FCST', cada: 'miercoles', usa: 'Desviaciones (Ajuste FCST y sesgo)', pref: 'FCST' },
    instock: { nombre: 'Instock 35 días', corto: 'Instock 35 días', carpeta: 'Walmart Instock', cada: null, usa: 'Desviaciones (demanda de respaldo)', pref: 'Instock' },
    ocd: { nombre: 'OC Walmart a tiendas (PDF)', corto: 'OC Walmart D', carpeta: 'OC Walmart D', cada: 'diario', usa: 'Resumen de Rutas (Fill Rate) y Desviaciones (análisis de OC)' },
    occd: { nombre: 'OC Walmart a CEDI (PDF)', corto: 'OC Walmart CD', carpeta: 'OC Walmart CD', cada: null, usa: 'Entregas a CEDI (Ingreso de pedidos) y Desviaciones' },
    cst: { nombre: 'Combination Status Walmart (Item Status, trait y proveedor por tienda)', corto: 'Combination Status WM', carpeta: 'Walmart Item Status', cada: null, usa: 'Walmart Análisis › Combinaciones (surtido acordado)', pref: 'CombStatus' },
    items: { nombre: 'Tabla Item NBR (Walmart → clave)', corto: 'Tabla Item NBR', carpeta: 'Tablas', cada: null, usa: 'Documentos, Desviaciones' },
    promo: { nombre: 'Crudo Promotoría Walmart (Retail Link, mensual)', corto: 'Promotoría crudo', carpeta: 'Promotoria Eficiente/Reportes', cada: 'mensual', usa: 'Walmart Análisis › Promotoría' },
    fpromo: { nombre: 'Facturas Promotoría Walmart (PDF, 2 al mes)', corto: 'Factura Promotoría', carpeta: 'Promotoria Eficiente/Reportes', cada: 'mensual', usa: 'Walmart Análisis › Promotoría' },
    fomni: { nombre: 'Factura Omnicanalidad Walmart (PDF)', corto: 'Factura Omnicanalidad', carpeta: 'Promotoria Eficiente/Reportes', cada: 'mensual', usa: 'Walmart Análisis › Promotoría' },
    otro: { nombre: 'Otro documento', corto: 'Otro', carpeta: 'Otros', cada: null, usa: '' },
  };
  const ORDEN_FALTA = ['bodega', 'despacho', 'ohd', 'oh', 'dev', 'ocent', 'rtl', 'fcst', 'diario', 'ocd'];

  /* ---------- SheetJS ---------- */
  let cargaX = null;
  const xlsx = () => window.XLSX ? Promise.resolve(window.XLSX) : (cargaX = cargaX || new Promise((ok, mal) => { const s = document.createElement('script'); s.src = 'xlsx.full.min.js'; s.onload = () => ok(window.XLSX); s.onerror = () => mal(new Error('No se pudo cargar el lector de Excel.')); document.head.appendChild(s); }));
  async function filasDe(file) {
    const X = await xlsx();
    const wb = X.read(await file.arrayBuffer(), { type: 'array', dense: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  }
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

  /* Reconoce el archivo: tipo, período y a dónde va. */
  async function reconocer(file) {
    if (/\.pdf$/i.test(file.name)) return reconocerPdf(file);
    const filas = await filasDe(file);
    const arriba = filas.slice(0, 25).map((f) => (f || []).filter((c) => c != null).join(' ')).join(' \n ');
    // Reportes de Walmart (Retail Link): título, fecha de pedido y encabezados en la fila ~20
    const pedido = arriba.match(/Requested[^:]*:\s*\([^)]*\)\s*(\d{4})\s+(\d{2})\s+(\d{2})/i);
    const filaEnc = (claves) => filas.findIndex((f, i) => i < 40 && f && claves.every((k) => f.map(norm).includes(k)));
    /* Reportes de Retail Link que usa Desviaciones: RTL (DSS), FCST e Instock. Van a su carpeta en Crudos y
       se deja una copia en la carpeta de Desviaciones (RTL, FCST, Instock). */
    const rl = filaEnc(['storenbr', 'currstronorderqty']) >= 0 ? 'rtl' : filaEnc(['storenbr', 'primeitemnbr', 'week01forecast']) >= 0 ? 'fcst' : filaEnc(['storenbr', 'vtdiariaprom']) >= 0 ? 'instock' : null;
    if (rl) {
      const f = pedido ? new Date(+pedido[1], +pedido[2] - 1, +pedido[3], 12) : new Date(file.lastModified);
      const d = iso(new Date(f.getFullYear(), f.getMonth(), f.getDate(), 12));
      const hi = filaEnc(['storenbr']);
      const lineas = hi >= 0 ? filas.slice(hi + 1).filter((r) => r && r.some((c) => c != null)).length : 0;
      return { file, tipo: rl, desde: d, hasta: d, lineas, periodo: (pedido ? 'Pedido ' : 'Archivo del ') + corta(d), ruta: `${TIPOS[rl].carpeta}/${TIPOS[rl].pref}_${d}.xlsx` };
    }
    /* «PANISA Combination Status»: qué combinaciones tiene Walmart (Item Status, trait, proveedor). */
    if (/Combination Status/i.test(arriba) || filaEnc(['storenbr', 'itemnbr', 'itemstatus', 'vendorsequencenbr', 'createdate']) >= 0) {
      const f = pedido ? new Date(+pedido[1], +pedido[2] - 1, +pedido[3], 12) : new Date(file.lastModified);
      const d = iso(new Date(f.getFullYear(), f.getMonth(), f.getDate(), 12));
      const hi = filaEnc(['storenbr', 'itemnbr']);
      const lineas = hi >= 0 ? filas.slice(hi + 1).filter((r) => r && r[1] != null && r[3] != null).length : 0;
      return { file, tipo: 'cst', desde: d, hasta: d, lineas, periodo: (pedido ? 'Pedido ' : 'Archivo del ') + corta(d), ruta: `${TIPOS.cst.carpeta}/CombStatus_${d}.xlsx` };
    }
    if (/Devoluciones/i.test(arriba) || filaEnc(['storenbr', 'itemnbr', 'devtotal']) >= 0) {
      return walmart('dev', file, filas, pedido, filaEnc(['storenbr', 'itemnbr']));
    }
    /* OH diario (Retail Link «PANISA OH Semanal», semana en curso): se pide de madrugada y trae
       el OH al cierre del día anterior. Va a Walmart OH diario/AAAA-MM/OH_<día del cierre>.xlsx. */
    if (!/Inv Semana Anterior/i.test(arriba) && (/OH Semanal/i.test(arriba) || filaEnc(['storenbr', 'currstronhandqty', 'satqty', 'totaleachesstrordered']) >= 0)) {
      const f = pedido ? new Date(+pedido[1], +pedido[2] - 1, +pedido[3], 12) : new Date(file.lastModified);
      const d = iso(sumar(new Date(f.getFullYear(), f.getMonth(), f.getDate(), 12), -1));
      const hi = filaEnc(['storenbr']);
      const lineas = hi >= 0 ? filas.slice(hi + 1).filter((r) => r && r[1] != null && r[3] != null).length : 0;
      return { file, tipo: 'ohd', desde: d, hasta: d, lineas, periodo: 'OH al cierre del ' + corta(d), ruta: `${TIPOS.ohd.carpeta}/${d.slice(0, 7)}/OH_${d}.xlsx` };
    }
    /* «PANISA Uni Ordenadas y Entregadas Semana Anterior»: ordenado y recibido por tienda e ítem. */
    if (/Uni Ordenadas y Entre/i.test(arriba) || filaEnc(['storenbr', 'itemnbr', 'totaleachesstrordered', 'totaleachesstrreceived']) >= 0) {
      return walmart('ocent', file, filas, pedido, filaEnc(['storenbr', 'itemnbr']));
    }
    if (/Ventas Promotoria/i.test(arriba) || (!/Inv Semana Anterior/i.test(arriba) && filaEnc(['storenbr', 'vendorsequencenbr', 'posqty', 'avgprice', 'exchangerateused']) >= 0)) {
      return promoCrudo(file, filas, arriba, filaEnc(['storenbr', 'posqty']));
    }
    if (/Inv Semana Anterior/i.test(arriba) || filaEnc(['storenbr', 'itemnbr', 'posqty']) >= 0) {
      return walmart('oh', file, filas, pedido, filaEnc(['storenbr', 'itemnbr']));
    }
    // La tabla Item NBR (ITEM NBR + CLAVE): reemplaza la tabla única de items Walmart
    if (filaEnc(['itemnbr', 'clave']) >= 0) {
      const n = filas.slice(filaEnc(['itemnbr', 'clave']) + 1).filter((f) => f && f.some((c) => c != null)).length;
      return { file, tipo: 'items', lineas: n, periodo: n + ' items', ruta: 'Tablas/Item_NBR.xlsx', nota: 'Reemplaza la tabla Items Walmart' };
    }
    // Crudos del sistema (Qsystems)
    const hi = filas.findIndex((f, i) => i < 25 && f && f.map(norm).includes('cantidad') && f.map(norm).includes('codigoqsystems'));
    if (hi >= 0) {
      const enc = filas[hi].map(norm);
      const esDespacho = enc.includes('despachador') || enc.includes('qsyscodigocliente');
      const iF = enc.indexOf('fecha');
      let desde = '', hasta = '', lineas = 0;
      for (let i = hi + 1; i < filas.length; i++) {
        const d = filas[i] && serialAIso(filas[i][iF]); if (!d) continue;
        lineas++; if (!desde || d < desde) desde = d; if (!hasta || d > hasta) hasta = d;
      }
      if (!lineas) return { file, tipo: 'otro', nota: 'Crudo del sistema sin fechas.' };
      const dias = Math.round((deIso(hasta) - deIso(desde)) / DIA) + 1;
      if (dias >= 6) {
        const tipo = esDespacho ? 'despacho' : 'bodega';
        /* Precio promedio a Walmart por clave (líneas con Store Number): Monto Factura ÷ Cantidad. */
        let precios = null;
        if (!esDespacho) {
          const iS = enc.indexOf('storenumber'), iM = enc.indexOf('montofactura'), iQ = enc.indexOf('cantidad'), iC = enc.indexOf('codigoqsystems');
          if (iS >= 0 && iM >= 0) {
            const acc = {};
            for (let i = hi + 1; i < filas.length; i++) {
              const f = filas[i]; if (!f) continue;
              const st = String(f[iS] ?? '').trim(), q = +f[iQ] || 0, m = +f[iM] || 0, c = String(f[iC] ?? '').trim();
              if (!c || !st || st === '0' || q <= 0 || m <= 0) continue;
              const a = acc[c] || (acc[c] = [0, 0]); a[0] += m; a[1] += q;
            }
            precios = Object.fromEntries(Object.entries(acc).map(([c, [m, q]]) => [c, Math.round(m / q * 100) / 100]));
          }
        }
        return { file, tipo, desde, hasta, lineas, precios, periodo: corta(desde) + ' al ' + corta(hasta), ruta: `${TIPOS[tipo].carpeta}/${esDespacho ? 'Despacho' : 'Bodega'}_${desde}_al_${hasta}.xlsx` };
      }
      /* GLN → tienda (algunas OC traen sólo el GLN). */
      const iG = enc.indexOf('gln'), iSt = enc.indexOf('storenumber'), glns = {};
      if (iG >= 0 && iSt >= 0) for (let i = hi + 1; i < filas.length; i++) { const f = filas[i]; if (!f) continue; const g = String(f[iG] ?? '').trim(), t = String(f[iSt] ?? '').trim(); if (g.length === 13 && t && t !== '0') glns[g] = t; }
      return { file, tipo: 'diario', desde, hasta, lineas, glns, periodo: corta(hasta) + (esDespacho ? ' · despacho' : ''), ruta: `${TIPOS.diario.carpeta}/${hasta.slice(0, 7)}/${limpio(file.name)}` };
    }
    return { file, tipo: 'otro', nota: 'No lo reconozco: va a Otros con su nombre.', ruta: `Otros/${limpio(file.name)}` };
  }
  const limpio = (n) => String(n).replace(/[\\/:*?"<>|]/g, '_');

  /* ---------- OC de Walmart en PDF ----------
     La fecha que manda es la de cancelación: es la fecha máxima de entrega y la que se usa como día de entrega. */
  const OCD_LS = 'rz.ocWM.D', OCCD_LS = 'rz.ocWM.CD', GLN_LS = 'rz.glnWM';
  const SUFIJO_CD = { '240502811': '1', '240502812': '2' };
  /* Mismo nombre que Kurt les pone en "JMFB y PANISA OC Futuras": OC, día de entrega y 1 ó 2 por proveedor. */
  const nombreCD = (o, suf) => { const f = deIso(o.cancel); return o.po + ' ' + ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'][f.getDay()] + ' ' + String(f.getDate()).padStart(2, '0') + (suf ? '_' + suf : '') + '.pdf'; };
  /* ---------- Promotoría Walmart ----------
     Crudo «PANISA Ventas Promotoria» (Retail Link, mes Walmart): se resume por tienda y secuencia del
     proveedor (0 Directas, 1 CEDI PANISA 1, 2 CEDI PANISA 2) en rz.promo, que lee Walmart Análisis.
     Facturas de Operadora de Tiendas (PDF): Promotoría / POS (2 al mes: la mayor es Despensa y la menor
     Maxi) y Omni Canal. Todo se guarda en Promotoria Eficiente\Reportes\AAAA. */
  const PROMO = 'rz.promo';
  const MESES_EN = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
  const MES_CORTO = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
  const promoDatos = () => lsGet(PROMO, { meses: {} }) || { meses: {} };
  function promoCrudo(file, filas, arriba, hi) {
    const m = arriba.match(/Time Range\s+\d+\s+([A-Za-z]+)\s+(\d{4})/i);
    const pedido = arriba.match(/Requested[^:]*:\s*\([^)]*\)\s*(\d{4})\s+(\d{2})\s+(\d{2})/i);
    let mes = m && MESES_EN[m[1].toLowerCase()] ? m[2] + '-' + String(MESES_EN[m[1].toLowerCase()]).padStart(2, '0') : null;
    if (!mes) { const f = pedido ? new Date(+pedido[1], +pedido[2] - 2, 1, 12) : sumar(hoy(), -28); mes = iso(f).slice(0, 7); }
    const enc = (filas[hi] || []).map(norm), ix = (k) => enc.indexOf(k);
    const iS = ix('storenbr'), iN = ix('storename'), iQ = ix('posqty'), iP = ix('avgprice'), iU = ix('avgpriceusdollars'), iSeq = ix('vendorsequencenbr'), iTc = ix('exchangerateused'), iTf = ix('exchangeratedate');
    const tiendas = {}; let n = 0, malas = 0, tc = null, tcFecha = null;
    for (let i = hi + 1; i < filas.length; i++) {
      const f = filas[i]; if (!f || f.every((c) => c == null)) continue;
      const s = parseInt(f[iS], 10), q = +f[iQ], p = +f[iP];
      if (!s || !isFinite(q) || !isFinite(p)) { malas++; continue; }
      n++;
      const seq = String(f[iSeq] ?? '0').trim() || '0', k = s + '|' + seq;
      const t = tiendas[k] || (tiendas[k] = [0, 0, 0, iN >= 0 ? String(f[iN] ?? '').trim() : '']);
      t[0] += q; t[1] += q * p; t[2] += q * (iU >= 0 ? (+f[iU] || 0) : 0);
      if (tc == null && iTc >= 0 && +f[iTc]) { tc = +f[iTc]; tcFecha = iTf >= 0 ? f[iTf] : null; }
    }
    Object.values(tiendas).forEach((t) => { t[1] = Math.round(t[1] * 10000) / 10000; t[2] = Math.round(t[2] * 10000) / 10000; });
    const [y, mm] = mes.split('-');
    return { file, tipo: 'promo', mes, desde: mes + '-01', hasta: mes + '-01', lineas: n,
      promo: { mes, tiendas, filas: n, malas, tc, tcFecha, pedido: pedido ? pedido[1] + '-' + pedido[2] + '-' + pedido[3] : null },
      periodo: 'Mes ' + RZFmt.MESES[+mm - 1] + '/' + y + (malas ? ' · ' + malas + ' filas sin tienda o precio' : ''),
      ruta: `@promo/${y}/Promotoria_${mes}.xlsx` };
  }
  function facturaWM(txt) {
    if (!/OPERADORA DE TIENDAS/i.test(txt) || !/(Promotor|Omni\s*Canal)/i.test(txt)) return null;
    const tipo = /Omni\s*Canal/i.test(txt) ? 'fomni' : 'fpromo';
    const nm = (v) => +String(v).replace(/,/g, '');
    const tot = txt.match(/VALOR TOTAL Q\s*([\d,]+\.\d{2})/i) || txt.match(/TOTAL Q\s*([\d,]+\.\d{2})/i) || txt.match(/(?:Promotoria \/ POS|Omni Canal)[^\n]*?([\d,]+\.\d{2})\s*$/im);
    const mc = txt.match(/\b(Ene|Jan|Feb|Mar|Abr|Apr|May|Jun|Jul|Ago|Aug|Sep|Set|Oct|Nov|Dic|Dec)-(\d{2})\b/i);
    const fe = txt.match(/Fecha de Emisi[oó]n:\s*(\d{2})\/(\d{2})\/(\d{4})/i);
    let mes = mc ? '20' + mc[2] + '-' + String(MES_CORTO[mc[1].toLowerCase()]).padStart(2, '0') : fe ? fe[3] + '-' + fe[2] : iso(sumar(hoy(), -28)).slice(0, 7);
    return { tipo, mes, monto: tot ? nm(tot[1]) : 0, serie: (txt.match(/Serie:\s*(\S+)/i) || [])[1] || '', numero: (txt.match(/Numero:\s*(\d+)/i) || [])[1] || '',
      fecha: fe ? fe[3] + '-' + fe[2] + '-' + fe[1] : '' };
  }
  /* Nombre de las facturas de Promotoría del mes: la de mayor valor es Despensa y la menor Maxi. */
  function nombreFactura(f, etq) {
    const [y] = f.mes.split('-');
    return `@promo/${y}/${f.tipo === 'fomni' ? 'Omnicanalidad' : 'Promotoria ' + (etq || '')} ${f.mes} Q${f.monto.toFixed(2)}.pdf`.replace(/\s+/g, ' ');
  }
  function etiquetarFacturas() {
    const D = promoDatos();
    const meses = new Set(pendientes.filter((r) => r.tipo === 'fpromo' && r.factura).map((r) => r.factura.mes));
    meses.forEach((mes) => {
      const guardadas = (((D.meses[mes] || {}).facturas || {}).promo || []).map((f) => ({ ...f, guardada: true }));
      const nuevas = pendientes.filter((r) => r.tipo === 'fpromo' && r.factura && r.factura.mes === mes && !r.guardado);
      const todas = guardadas.filter((g) => !nuevas.some((r) => r.factura.serie === g.serie && r.factura.numero === g.numero)).concat(nuevas.map((r) => r.factura));
      todas.sort((a, b) => b.monto - a.monto);
      nuevas.forEach((r) => { const i = todas.indexOf(r.factura); r.factura.formato = i === 0 ? 'Despensa' : i === 1 ? 'Maxi' : 'Extra ' + (i + 1); r.ruta = nombreFactura(r.factura, r.factura.formato); r.periodo = 'Promotoría ' + r.factura.formato + ' · ' + r.factura.mes + ' · Q' + num(r.factura.monto, 2); });
    });
  }
  /* Guarda en rz.promo lo del crudo o la factura; si una factura nueva cambia cuál es Despensa y cuál Maxi,
     renombra la que ya estaba en la carpeta. */
  async function guardarPromo(r) {
    const D = promoDatos(); const mes = r.tipo === 'promo' ? r.promo.mes : r.factura.mes;
    const M = D.meses[mes] || (D.meses[mes] = { facturas: { promo: [], omni: [] } });
    M.facturas = M.facturas || { promo: [], omni: [] };
    if (r.tipo === 'promo') M.crudo = { ...r.promo, archivo: r.ruta.replace(/^@promo\//, ''), guardado: new Date().toISOString() };
    else {
      const k = r.tipo === 'fomni' ? 'omni' : 'promo', L = M.facturas[k] = (M.facturas[k] || []).filter((f) => !(f.serie === r.factura.serie && f.numero === r.factura.numero));
      L.push({ ...r.factura, archivo: r.ruta.replace(/^@promo\//, '') });
      if (k === 'promo') {
        L.sort((a, b) => b.monto - a.monto);
        for (let i = 0; i < L.length; i++) {
          const etq = i === 0 ? 'Despensa' : i === 1 ? 'Maxi' : 'Extra ' + (i + 1), ruta = nombreFactura(L[i], etq);
          if (L[i].formato !== etq && L[i].archivo && '@promo/' + L[i].archivo !== ruta) {
            try { const f = await leerArchivo('@promo/' + L[i].archivo); await escribir(ruta, f); const partes = L[i].archivo.split('/'); const nombre = partes.pop(); await (await subcarpeta('@promo/' + partes.join('/'), false)).removeEntry(nombre); L[i].archivo = ruta.replace(/^@promo\//, ''); } catch (_) {}
          }
          L[i].formato = etq;
        }
      }
    }
    M.actualizado = new Date().toISOString();
    lsSet(PROMO, D);
  }
  async function reconocerPdf(file) {
    if (!window.RZOC) throw new Error('No se pudo cargar el lector de PDF.');
    /* Facturas de Walmart (pequeñas): se revisan antes que las OC. */
    if (file.size < 400000 && window.RZOC.lineasPdfjs) {
      try {
        const fx = facturaWM((await window.RZOC.lineasPdfjs(new Uint8Array(await file.arrayBuffer()))).join('\n'));
        if (fx) return { file, tipo: fx.tipo, factura: fx, desde: fx.mes + '-01', hasta: fx.mes + '-01', mes: fx.mes, lineas: 0,
          periodo: (fx.tipo === 'fomni' ? 'Omnicanalidad' : 'Promotoría') + ' · ' + fx.mes + ' · Q' + num(fx.monto, 2), nota: 'Serie ' + fx.serie + ' · No. ' + fx.numero + (fx.fecha ? ' · emitida ' + corta(fx.fecha) : ''),
          ruta: nombreFactura(fx, '') };
      } catch (_) { /* no era factura */ }
    }
    const r = await window.RZOC.leerOC(new Uint8Array(await file.arrayBuffer()));
    /* OC a CEDI que vienen dentro del PDF de directas (formato en inglés): se guardan en el índice de CEDI. */
    const cdsExtra = r.clase === 'MIX' ? r.cds : [];
    if ((r.clase === 'D' || r.clase === 'MIX') && r.ocs.length) {
      const glns = lsGet(GLN_LS, {});
      r.ocs.forEach((o) => { if (!o.tienda && o.gln && glns[o.gln]) o.tienda = glns[o.gln]; });
      const fechas = r.ocs.map((o) => o.cancel).filter(Boolean).sort();
      const ya = lsGet(OCD_LS, { ocs: {} }).ocs || {};
      const nuevas = r.ocs.filter((o) => !ya[o.po]).length;
      const sinT = r.ocs.filter((o) => !o.tienda).length;
      const u = r.ocs.reduce((a, o) => a + (o.unidades || 0), 0);
      /* La carpeta y "Qué falta" van por la fecha de la OC (el día en que se bajó); el período muestra las entregas. */
      const emit = r.ocs.map((o) => o.fecha).filter(Boolean).sort();
      const mes = (emit[emit.length - 1] || iso(hoy())).slice(0, 7);
      return { file, tipo: 'ocd', ocs: r.ocs, lineas: r.ocs.length, desde: emit[0], hasta: emit[emit.length - 1],
        periodo: r.ocs.length + ' OC · entrega ' + (fechas[0] === fechas[fechas.length - 1] ? corta(fechas[0]) : corta(fechas[0]) + ' al ' + corta(fechas[fechas.length - 1])),
        nota: num(u) + ' u. · ' + (nuevas === r.ocs.length ? 'todas nuevas' : nuevas + ' nuevas, ' + (r.ocs.length - nuevas) + ' ya estaban') + (sinT ? ' · ' + sinT + ' sin número de tienda (se completa con el GLN del crudo diario)' : '')
          + (cdsExtra.length ? ' · además ' + cdsExtra.length + ' OC a CEDI (' + cdsExtra.map((o) => o.po).join(', ') + ')' : ''),
        cds: cdsExtra, formatoIngles: r.formato === 'ingles',
        ruta: `${TIPOS.ocd.carpeta}/${mes}/${limpio(file.name)}` };
    }
    if (r.clase === 'CD' && r.formato === 'ingles' && r.cds.length) {
      const f = r.cds.map((o) => o.cancel).sort(), mes = (r.cds.map((o) => o.fecha).sort().pop() || iso(hoy())).slice(0, 7);
      return { file, tipo: 'occd', ocs: r.cds, cds: r.cds, formatoIngles: true, lineas: r.cds.length, desde: f[0], hasta: f[f.length - 1],
        periodo: r.cds.length + ' OC a CEDI · entrega ' + corta(f[0]), nota: r.cds.map((o) => o.po + (SUFIJO_CD[o.proveedor] ? ' (PANISA ' + SUFIJO_CD[o.proveedor] + ')' : '')).join(', '),
        ruta: `${TIPOS.occd.carpeta}/${mes}/${limpio(file.name)}` };
    }
    if (r.clase === 'CD' && r.ocs.length && r.ocs[0].po) {
      const o = r.ocs[0], suf = SUFIJO_CD[o.proveedor] || '';
      const mes = (o.cancel || iso(hoy())).slice(0, 7);
      const u = o.items.reduce((a, x) => a + x.cant, 0);
      return { file, tipo: 'occd', ocs: r.ocs, cds: r.ocs, lineas: o.items.length, desde: o.cancel, hasta: o.cancel,
        periodo: 'OC ' + o.po + ' · entrega ' + corta(o.cancel) + (suf ? ' · PANISA ' + suf : ''),
        nota: num(u) + ' u. · proveedor ' + (o.proveedor || '?'),
        ruta: `${TIPOS.occd.carpeta}/${mes}/${nombreCD(o, suf)}` };
    }
    return { file, tipo: 'otro', nota: 'PDF que no es una OC de Walmart: va a Otros.', ruta: `Otros/${limpio(file.name)}` };
  }
  /* Índice de OC a tienda: un JSON por mes de entrega + copia de los últimos 75 días en localStorage
     (la leen Resumen de Rutas y Desviaciones, que viven en el mismo sitio). */
  const compactaD = (o, archivo) => ({ po: o.po, tienda: o.tienda, gln: o.gln, fecha: o.fecha, cancel: o.cancel, tipo: o.tipo, total: o.total, unidades: o.unidades,
    lineas: o.lineas.map((l) => [l.item, l.cant, l.costo]), archivo });
  async function guardarOCD(r) {
    const porMes = {};
    r.ocs.forEach((o) => { const m = (o.cancel || o.fecha || r.hasta).slice(0, 7); (porMes[m] = porMes[m] || []).push(o); });
    for (const [mes, lista] of Object.entries(porMes)) {
      const ruta = `${TIPOS.ocd.carpeta}/oc_${mes}.json`;
      let idx = { version: 1, mes, ocs: {} };
      try { idx = JSON.parse(await (await leerArchivo(ruta)).text()); } catch (_) {}
      lista.forEach((o) => { idx.ocs[o.po] = compactaD(o, r.ruta); });
      idx.actualizado = new Date().toISOString();
      await escribir(ruta, JSON.stringify(idx));
    }
    const ls = lsGet(OCD_LS, { ocs: {} }); ls.ocs = ls.ocs || {};
    r.ocs.forEach((o) => { ls.ocs[o.po] = compactaD(o, r.ruta); });
    const corte = iso(sumar(hoy(), -75));
    Object.keys(ls.ocs).forEach((k) => { if ((ls.ocs[k].cancel || '') < corte) delete ls.ocs[k]; });
    ls.actualizado = new Date().toISOString();
    lsSet(OCD_LS, ls);
  }
  /* Índice de OC a CEDI. El PDF que se carga en Ingreso Pedidos (Envíos al CD) es el de la OC sola; si la OC
     vino dentro del PDF de directas (formato en inglés), se guardan sus datos pero se conserva el PDF propio
     si ya estaba, y si no, queda sin PDF para Ingreso hasta que se suelte el de la OC. */
  async function guardarOCCD(r) {
    const ruta = `${TIPOS.occd.carpeta}/oc_cd.json`;
    let idx = { version: 1, ocs: {} };
    try { idx = JSON.parse(await (await leerArchivo(ruta)).text()); } catch (_) {}
    const ls = lsGet(OCCD_LS, { ocs: {} }); ls.ocs = ls.ocs || {};
    for (const o of (r.cds || [])) {
      if (!o.po) continue;
      const ant = idx.ocs[o.po];
      const archivo = r.formatoIngles ? (ant && ant.archivo && !ant.sinPdf ? ant.archivo : null) : r.ruta;
      const reg = { po: o.po, proveedor: o.proveedor, suf: SUFIJO_CD[o.proveedor] || '', cedi: o.cedi, cancel: o.cancel, unidades: o.items.reduce((a, x) => a + x.cant, 0),
        fecha: o.fecha, items: o.items.map((x) => [x.item, x.cant, x.costo]), archivo, sinPdf: !archivo, origen: r.formatoIngles ? r.ruta : undefined, guardada: new Date().toISOString() };
      if (ant && ant.cargada) reg.cargada = ant.cargada;
      /* En el archivo va también la distribución por tienda (para Desviaciones); en localStorage no, para no llenarlo. */
      idx.ocs[o.po] = { ...reg, dist: Object.fromEntries(o.items.map((x) => [x.item, x.dist])) }; idx.actualizado = reg.guardada;
      ls.ocs[o.po] = { ...(ls.ocs[o.po] || {}), ...reg };
    }
    await escribir(ruta, JSON.stringify(idx));
    const corte = iso(sumar(hoy(), -75));
    Object.keys(ls.ocs).forEach((k) => { if ((ls.ocs[k].cancel || '') < corte) delete ls.ocs[k]; });
    lsSet(OCCD_LS, ls);
  }
  function walmart(tipo, file, filas, pedido, hi) {
    const f = pedido ? new Date(+pedido[1], +pedido[2] - 1, +pedido[3], 12) : new Date(file.lastModified);
    const sem = semanaAnterior(new Date(f.getFullYear(), f.getMonth(), f.getDate(), 12));
    const wm = semWM(deIso(sem.desde));
    const lineas = hi >= 0 ? filas.slice(hi + 1).filter((r) => r && r[1] != null && r[3] != null).length : 0;
    const ruta = tipo === 'dev' ? `${TIPOS.dev.carpeta}/Dev_SMWM_${wm}.xlsx` : tipo === 'ocent' ? `${TIPOS.ocent.carpeta}/OCEnt_WM${wm}.xlsx` : `${TIPOS.oh.carpeta}/OH_WM${wm}.xlsx`;
    return { file, tipo, desde: sem.desde, hasta: sem.hasta, sem: wm, lineas, periodo: 'Sem ' + wm + ' · ' + corta(sem.desde) + ' al ' + corta(sem.hasta), ruta, filas, hi };
  }
  function rutaPorTipo(r, tipo) {
    const n = limpio(r.file.name);
    if (tipo === 'otro') return `Otros/${n}`;
    if (tipo === 'promo' || tipo === 'fpromo' || tipo === 'fomni') return r.ruta && r.tipo === tipo && r.ruta.startsWith('@promo/') ? r.ruta : `@promo/${(r.mes || iso(hoy())).slice(0, 4)}/${n}`;
    if (tipo === 'items') return 'Tablas/Item_NBR.xlsx';
    if (TIPOS[tipo].pref) return `${TIPOS[tipo].carpeta}/${TIPOS[tipo].pref}_${r.hasta || iso(hoy())}.xlsx`;
    if (tipo === 'ocd' || tipo === 'occd') return r.ruta && r.tipo === tipo ? r.ruta : `${TIPOS[tipo].carpeta}/${(r.hasta || iso(hoy())).slice(0, 7)}/${n}`;
    if (tipo === 'ohd') return `${TIPOS.ohd.carpeta}/${(r.hasta || iso(hoy())).slice(0, 7)}/OH_${r.hasta || iso(hoy())}.xlsx`;
    if (tipo === 'diario') return `${TIPOS.diario.carpeta}/${(r.hasta || iso(hoy())).slice(0, 7)}/${n}`;
    if ((tipo === 'bodega' || tipo === 'despacho') && r.desde) return `${TIPOS[tipo].carpeta}/${tipo === 'bodega' ? 'Bodega' : 'Despacho'}_${r.desde}_al_${r.hasta}.xlsx`;
    if (tipo === 'ocent' && r.sem) return `${TIPOS.ocent.carpeta}/OCEnt_WM${r.sem}.xlsx`;
    if ((tipo === 'oh' || tipo === 'dev') && r.sem) return tipo === 'dev' ? `${TIPOS.dev.carpeta}/Dev_SMWM_${r.sem}.xlsx` : `${TIPOS.oh.carpeta}/OH_WM${r.sem}.xlsx`;
    return `${TIPOS[tipo].carpeta}/${n}`;
  }

  /* ---------- carga ---------- */
  let pendientes = [];
  /* ---------- zip de Retail Link (WebEDI › Download Selected) ----------
     Download Selected baja un BulkDownload-<fecha>.zip con un PDF por OC (Mbx-46042.Type.PO.Doc-<OC>.Loc-<tienda>…pdf).
     Se abre aquí mismo y los PDF se unen en uno solo, ordenado por tienda: "OC Directas <aaaa-mm-dd>.pdf".
     Si el zip trae otros PDF, entran uno por uno. */
  function toast(m) { const t = document.createElement('div'); t.textContent = m; t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--s2,#1F232B);color:var(--tx,#E5E7EB);border:1px solid var(--line2,#3A3F4A);border-radius:10px;padding:10px 16px;font-size:13px;z-index:9999;max-width:90vw;box-shadow:0 6px 24px rgba(0,0,0,.35)'; document.body.appendChild(t); setTimeout(() => t.remove(), 6000); }
  const cargarJs = (src, ok) => (ok() ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = () => (ok() ? res() : rej(new Error('No se pudo cargar ' + src))); s.onerror = () => rej(new Error('No se pudo cargar ' + src)); document.head.appendChild(s); }));
  async function abrirZip(f) {
    await cargarJs('/walmart/jszip.min.js', () => window.JSZip);
    const z = await window.JSZip.loadAsync(await f.arrayBuffer());
    const pdfs = Object.values(z.files).filter((e) => !e.dir && /\.pdf$/i.test(e.name));
    if (!pdfs.length) throw new Error('El zip no trae PDF.');
    const loc = (n) => { const m = /Loc-(\d+)/i.exec(n); return m ? +m[1] : 1e9; };
    const deRL = pdfs.filter((e) => /Type\.PO\.Doc-/i.test(e.name));
    const sueltos = await Promise.all(pdfs.filter((e) => !deRL.includes(e)).map(async (e) => new File([await e.async('uint8array')], e.name.split('/').pop(), { type: 'application/pdf' })));
    if (!deRL.length) return sueltos;
    await cargarJs('/planillas/lib/pdf-lib.min.js', () => window.PDFLib && window.PDFLib.PDFDocument);
    const { PDFDocument } = window.PDFLib, out = await PDFDocument.create();
    deRL.sort((a, b) => loc(a.name) - loc(b.name) || a.name.localeCompare(b.name));
    for (const e of deRL) { const d = await PDFDocument.load(await e.async('uint8array'), { ignoreEncryption: true }); (await out.copyPages(d, d.getPageIndices())).forEach((pg) => out.addPage(pg)); }
    const m = /(\d{4}-\d{2}-\d{2})/.exec(f.name), dia = m ? m[1] : iso(hoy());
    const unido = new File([await out.save()], `OC Directas ${dia}.pdf`, { type: 'application/pdf' });
    toast(`${f.name}: ${deRL.length} OC unidas en «${unido.name}» (ordenadas por tienda).`);
    return [unido].concat(sueltos);
  }
  async function agregar(files) {
    const lista = [];
    for (const f of [...files]) {
      if (/\.zip$/i.test(f.name)) { try { lista.push(...(await abrirZip(f))); } catch (e) { toast(f.name + ': ' + (e.message || e)); } }
      else lista.push(f);
    }
    files = lista;
    const nuevos = [...files].filter((f) => !pendientes.some((p) => p.file.name === f.name && p.file.size === f.size));
    if (!nuevos.length) return;
    nuevos.forEach((f) => pendientes.push({ file: f, leyendo: true }));
    pintarLista();
    for (const f of nuevos) {
      const i = pendientes.findIndex((p) => p.file === f);
      try { pendientes[i] = await reconocer(f); } catch (e) { pendientes[i] = { file: f, tipo: 'otro', nota: 'No se pudo leer: ' + (e.message || e), ruta: `Otros/${limpio(f.name)}` }; }
      etiquetarFacturas();
      const enPromo = String(pendientes[i].ruta || '').startsWith('@promo/');
      if (enPromo ? (await permisoPromo(false)) === 'ok' : (carpeta && (await permiso(false)) === 'ok')) pendientes[i].reemplaza = await existe(pendientes[i].ruta);
      pintarLista();
    }
  }
  function pintarLista() {
    const el = $('#lista');
    if (!pendientes.length) { el.innerHTML = ''; return; }
    const filas = pendientes.map((r, i) => {
      if (r.leyendo) return `<tr><td>${esc(r.file.name)}</td><td colspan="4" class="muted">Leyendo…</td></tr>`;
      const sel = `<select data-tipo="${i}">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}"${k === r.tipo ? ' selected' : ''}>${esc(t.corto)}</option>`).join('')}</select>`;
      const est = r.guardado ? '<span class="pill g">Guardado</span>' + (r.desv === 'ok' ? ' <span class="pill g" title="Copia en IA Analisis Desviaciones">+ Desviaciones</span>' : r.desv === 'permiso' || r.desv === 'error' ? ' <span class="pill a" title="No se pudo dejar la copia en la carpeta de Desviaciones">Sin copia en Desviaciones</span>' : '') : r.error ? `<span class="pill r" title="${esc(r.error)}">Error</span>` : r.reemplaza ? '<span class="pill a">Reemplaza</span>' : '<span class="pill">Nuevo</span>';
      return `<tr><td>${esc(r.file.name)}<div class="muted" style="font-size:12px">${num(r.file.size / 1024 / 1024, 1)} MB${r.lineas ? ' · ' + num(r.lineas) + ' líneas' : ''}${r.nota ? ' · ' + esc(r.nota) : ''}</div></td>
        <td>${sel}</td><td>${esc(r.periodo || '—')}</td><td class="mono">${String(r.ruta || '').startsWith('@promo/') ? 'Reportes/' + esc(r.ruta.slice(7)) : 'Crudos/' + esc(r.ruta)}</td><td class="r">${est} <button class="btn sec mini" data-quitar="${i}" title="Quitar">✕</button></td></tr>`;
    }).join('');
    const listos = pendientes.filter((r) => !r.leyendo && !r.guardado).length;
    el.innerHTML = `<div style="overflow:auto;margin-top:14px"><table class="tb"><thead><tr><th>Archivo</th><th>Es</th><th>Período</th><th>Se guarda en</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>
      <div class="fila" style="margin-top:12px"><button class="btn" id="bGuardar"${listos ? '' : ' disabled'}>Guardar ${listos ? listos + ' ' + (listos === 1 ? 'archivo' : 'archivos') : ''}</button><button class="btn sec" id="bLimpiar">Limpiar lista</button></div><div class="msg" id="cMsg"></div>`;
    el.querySelectorAll('[data-tipo]').forEach((s) => s.onchange = async () => { const r = pendientes[+s.dataset.tipo]; r.tipo = s.value; r.ruta = rutaPorTipo(r, r.tipo); r.guardado = false; try { r.reemplaza = await existe(r.ruta); } catch (_) {} pintarLista(); });
    el.querySelectorAll('[data-quitar]').forEach((b) => b.onclick = () => { pendientes.splice(+b.dataset.quitar, 1); pintarLista(); });
    $('#bGuardar').onclick = guardarTodo;
    $('#bLimpiar').onclick = () => { pendientes = []; pintarLista(); };
  }
  async function guardarTodo() {
    const msg = $('#cMsg');
    if (!soporta()) { msg.className = 'msg err'; msg.textContent = 'Guarda desde la laptop con Chrome o Edge.'; return; }
    if (!carpeta) { await elegirCarpeta().catch(() => {}); if (!carpeta) return; }
    if ((await permiso(true)) !== 'ok') { msg.className = 'msg err'; msg.textContent = 'Sin permiso para escribir en la carpeta.'; return; }
    if (pendientes.some((r) => !r.guardado && String(r.ruta || '').startsWith('@promo/'))) {
      if (!promoDir) await elegirPromo().catch(() => {});
      if ((await permisoPromo(true)) !== 'ok') { msg.className = 'msg err'; msg.textContent = 'Elige y da permiso a la carpeta Reportes de Promotoría para guardar el crudo y las facturas.'; return; }
    }
    etiquetarFacturas();
    let ok = 0;
    for (const r of pendientes) {
      if (r.leyendo || r.guardado) continue;
      try {
        if (r.tipo === 'items') { await importarItems(r.file, true); await guardarItems(); r.guardado = true; r.error = null; ok++; continue; }
        if ((r.tipo === 'ocd' || r.tipo === 'occd') && !r.ocs) throw new Error('No es un PDF de OC que reconozca.');
        if (r.tipo === 'promo' && !r.promo) throw new Error('No es el crudo de Promotoría.');
        if ((r.tipo === 'fpromo' || r.tipo === 'fomni') && !r.factura) throw new Error('No es una factura de Promotoría u Omnicanalidad.');
        await escribir(r.ruta, r.file);
        if (r.tipo === 'ocd') { await guardarOCD(r); if (r.cds && r.cds.length) await guardarOCCD(r); }
        if (r.tipo === 'occd') await guardarOCCD(r);
        if (r.tipo === 'promo' || r.tipo === 'fpromo' || r.tipo === 'fomni') await guardarPromo(r);
        if (r.glns && Object.keys(r.glns).length) lsSet(GLN_LS, { ...lsGet(GLN_LS, {}), ...r.glns });
        r.guardado = true; r.error = null; ok++;
        registrar(r);
        if (r.tipo === 'bodega' && r.precios && Object.keys(r.precios).length) {
          const cur = lsGet('rz.preciosWM', null);
          if (!cur || r.hasta >= (cur.hasta || '')) lsSet('rz.preciosWM', { desde: r.desde, hasta: r.hasta, precios: r.precios, archivo: r.ruta });
        }
        if (DESV_SUB[r.tipo]) r.desv = await copiarADesviaciones(r);
        if ((r.tipo === 'bodega' || r.tipo === 'despacho') && window.RZVentas) {
          try { const h = await window.RZVentas.fusionarCrudo(await lineasVentas(r.file, r.tipo)); r.nota = `Historial de ventas: ${h.dias} días actualizados${h.subido ? '' : ' (sólo en este equipo: ' + h.error + ')'}.`; }
          catch (e) { r.nota = 'No se pudo pasar al historial de ventas: ' + (e.message || e); }
        }
      } catch (e) { r.error = e.message || String(e); }
    }
    pintarLista();
    await escanear();
    await sembrar().catch(() => {});
    await devoluciones(pendientes.filter((r) => r.guardado && (r.tipo === 'oh' || r.tipo === 'dev')));
    pintarTodo();
    const m = $('#cMsg');
    const semanales = pendientes.some((r) => r.guardado && (r.tipo === 'bodega' || r.tipo === 'despacho'));
    m.className = 'msg';
    let notaProm = '';
    if (semanales) {
      const rs = pendientes.filter((r) => r.guardado && (r.tipo === 'bodega' || r.tipo === 'despacho') && r.desde);
      const rangos = [...new Set(rs.map((r) => r.desde + '|' + r.hasta))].sort();
      const ult = rangos.pop();
      if (ult) {
        const [d1, h1] = ult.split('|');
        try {
          const p = await promediosSemanales(d1, h1);
          notaProm = p.ok ? ` Promedios de venta (${corta(p.desde)} al ${corta(p.hasta)}, ${p.codigos} códigos) listos: Control Producción los aplica solo y Pedidos los sube a la nube.`
            : p.falta ? ` Falta ${esc(p.falta)} para calcular los promedios de venta de Producción.` : ' No se pudieron calcular los promedios: ' + esc(p.error);
        } catch (e) { notaProm = ' No se pudieron calcular los promedios: ' + esc(e.message || e); }
      }
    }
    /* OC Directas recién subidas: total y botón al resumen por producto de Walmart Análisis. */
    const nOC = pendientes.filter((r) => r.guardado && r.tipo === 'ocd').flatMap((r) => r.ocs || []);
    let notaOC = '', diaOC = '';
    if (nOC.length) {
      const pd = {}; nOC.forEach((o) => { if (o.cancel) pd[o.cancel] = (pd[o.cancel] || 0) + (o.unidades || 0); });
      diaOC = Object.keys(pd).sort((a, b) => pd[b] - pd[a])[0] || '';
      notaOC = `<div class="fila" style="margin-top:10px;gap:12px"><span>OC Directas: ${num(nOC.length)} OC · ${num(nOC.reduce((a, o) => a + (o.unidades || 0), 0))} unidades.</span>${diaOC ? '<button type="button" class="btn sec mini" id="bResOC">Ver resumen por producto</button>' : ''}</div>`;
    }
    m.innerHTML = `${ok} ${ok === 1 ? 'archivo guardado' : 'archivos guardados'}.` + notaProm + notaOC;
    if ($('#bResOC')) $('#bResOC').onclick = () => {
      lsSet('wm.abrir', { v: 'ocd', vista: 'entrega', dia: diaOC, ts: Date.now() });
      try { if (window.top !== window.self) { window.top.location.hash = '#/walmart'; return; } } catch (_) {}
      location.href = '/#/walmart';
    };
  }


  /* ---------- Promedios de venta para Control Producción ----------
     Con el crudo semanal de bodega y el de despacho del mismo rango ya guardados, se calcula aquí mismo
     el despacho por código y día de la semana, con las reglas de Pedidos (Crudos semanales = PROM_VD):
     el día lo manda «Verificado Fecha», entran cambios y reposiciones, sólo lo verificado dentro de las
     4 semanas del reporte, y cada código se divide entre los días de ese día de la semana en que salió.
     Se deja en 'rz.promCrudos': Control Producción lo aplica solo y Pedidos lo sube a su nube. */
  const PC_COLS = { fecha: ['fecha'], codigo: ['codigoqsystems', 'codigo', 'codigoproducto'], cantidad: ['cantidad'], verif: ['verificadofecha', 'fechaverificado'], descripcion: ['descripcion', 'productodescripcion'] };
  function pcFecha(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && isFinite(v) && v > 1) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
    const s = String(v).trim();
    let r = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (r) return (r[3].length === 2 ? '20' + r[3] : r[3]) + '-' + r[2].padStart(2, '0') + '-' + r[1].padStart(2, '0');
    r = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return r ? r[1] + '-' + r[2] + '-' + r[3] : null;
  }
  function pcLineas(filas) {
    let hi = -1, ix = null;
    for (let i = 0; i < Math.min(filas.length, 25); i++) {
      const n = (filas[i] || []).map(norm);
      if (n.includes('cantidad') && PC_COLS.codigo.some((c) => n.includes(c))) {
        hi = i; ix = {};
        for (const [k, al] of Object.entries(PC_COLS)) { const j = al.map((a) => n.indexOf(a)).find((j) => j >= 0); if (j != null) ix[k] = j; }
        break;
      }
    }
    if (hi < 0) return [];
    const g = (f, k) => (ix[k] == null ? null : f[ix[k]]), out = [];
    for (let i = hi + 1; i < filas.length; i++) {
      const f = filas[i]; if (!f) continue;
      const codigo = String(g(f, 'codigo') ?? '').trim(); if (!codigo) continue;
      const fecha = pcFecha(g(f, 'fecha')), verif = pcFecha(g(f, 'verif'));
      if (!fecha && !verif) continue;
      const c = parseFloat(String(g(f, 'cantidad') ?? '').replace(/,/g, ''));
      out.push({ fecha, verif, codigo, cantidad: isFinite(c) ? c : 0, descripcion: String(g(f, 'descripcion') ?? '').trim() });
    }
    return out;
  }
  function pcCalcular(lineas) {
    let desde = '', hasta = '';
    lineas.forEach((l) => { if (l.fecha) { if (!desde || l.fecha < desde) desde = l.fecha; if (!hasta || l.fecha > hasta) hasta = l.fecha; } });
    const dow = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 12).getDay(); };
    const porCodigo = {}, desc = {}, mascaras = {}, diasSet = [0, 1, 2, 3, 4, 5, 6].map(() => new Set()), diasCodSet = {};
    let sinVerif = 0, fuera = 0;
    lineas.forEach((l) => {
      if (l.descripcion) desc[l.codigo] = l.descripcion;
      if (!l.verif) { sinVerif++; return; }
      const dia = l.verif;
      if (desde && (dia < desde || dia > hasta)) { fuera++; return; }
      const w = dow(dia); diasSet[w].add(dia);
      const v = porCodigo[l.codigo] || (porCodigo[l.codigo] = [0, 0, 0, 0, 0, 0, 0]); v[w] += l.cantidad;
      const dc = diasCodSet[l.codigo] || (diasCodSet[l.codigo] = [0, 1, 2, 3, 4, 5, 6].map(() => new Set())); dc[w].add(dia);
      const sem = Math.floor((Date.parse(dia) - Date.parse(desde)) / (7 * 86400000));
      const mk = mascaras[l.codigo] || (mascaras[l.codigo] = [0, 0, 0, 0, 0, 0, 0]); mk[w] |= (1 << sem);
    });
    return { desde, hasta, dias: diasSet.map((x) => x.size), diasCod: Object.fromEntries(Object.entries(diasCodSet).map(([c, a]) => [c, a.map((x) => x.size)])), mascaras, porCodigo, desc, lineas: lineas.length, sinVerif, fuera };
  }
  /** Si ya están el de bodega y el de despacho de ese rango, calcula y publica los promedios. */
  async function promediosSemanales(desde, hasta) {
    const rutas = ['bodega', 'despacho'].map((t) => `${TIPOS[t].carpeta}/${t === 'bodega' ? 'Bodega' : 'Despacho'}_${desde}_al_${hasta}.xlsx`);
    const files = [];
    for (const r of rutas) { try { files.push(await leerArchivo(r)); } catch (_) { return { falta: r.split('/').pop() }; } }
    const lineas = [];
    for (const f of files) lineas.push(...pcLineas(await filasDe(f)));
    if (!lineas.length) return { error: 'Los crudos no traen Código y Cantidad.' };
    const r = pcCalcular(lineas);
    const prom = {
      tipo: 'promedios', cargado: new Date().toISOString(), archivos: files.map((f) => f.name), desde: r.desde, hasta: r.hasta,
      dias: r.dias, diasCod: r.diasCod, mascaras: r.mascaras, porCodigo: r.porCodigo, desc: r.desc, lineas: r.lineas, sinVerif: r.sinVerif, fuera: r.fuera,
      regla: 'Suma de las 4 semanas por día de Verificado Fecha (incluye cambios y reposiciones) ÷ días de ese día de la semana en que salió el código (como AJ de PROM_VD). Sólo cuenta lo verificado dentro de las 4 semanas del reporte; sin verificado no entra.',
      origen: 'Documentos', _u: Date.now(),
    };
    lsSet('rz.promCrudos', { promedios: prom });
    return { ok: true, codigos: Object.keys(r.porCodigo).length, desde: r.desde, hasta: r.hasta };
  }

  /* ---------- copia para Desviaciones ----------
     Desviaciones lee Venta Semanal y Devoluciones de su carpeta «IA Analisis Desviaciones».
     Dentro del centro vive en el mismo sitio: se usa la carpeta que ya eligió (IndexedDB
     'analisis-desviaciones', clave 'dir') y se deja ahí una copia, sin crear la base si no existe. */
  const DESV_SUB = { oh: 'Venta Semanal', dev: 'Devoluciones', rtl: 'RTL', fcst: 'FCST', instock: 'Instock' };
  async function carpetaDesviaciones() {
    try {
      const d = await new Promise((ok, mal) => { const r = indexedDB.open('analisis-desviaciones', 1); r.onupgradeneeded = () => r.transaction.abort(); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
      if (!d.objectStoreNames.contains('kv')) { d.close(); return null; }
      return await new Promise((ok) => { const r = d.transaction('kv').objectStore('kv').get('dir'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); });
    } catch (_) { return null; }
  }
  async function copiarADesviaciones(r) {
    const h = await carpetaDesviaciones(); if (!h) return 'sin';
    try {
      const m = { mode: 'readwrite' };
      let p = await h.queryPermission(m); if (p !== 'granted') p = await h.requestPermission(m);
      if (p !== 'granted') return 'permiso';
      const sub = await h.getDirectoryHandle(DESV_SUB[r.tipo], { create: true });
      const fh = await sub.getFileHandle(r.ruta.split('/').pop(), { create: true });
      const w = await fh.createWritable(); await w.write(r.file); await w.close();
      return 'ok';
    } catch (_) { return 'error'; }
  }

  /* ---------- registro: lo último de cada tipo ---------- */
  const REG = 'rz.docs.registro';
  const registro = () => lsGet(REG, {});
  function registrar(r) {
    const reg = registro();
    const cur = reg[r.tipo];
    const clave = r.hasta || iso(hoy());
    if (!cur || clave >= (cur.hasta || '')) reg[r.tipo] = { archivo: r.ruta.split('/').pop(), ruta: r.ruta, desde: r.desde || null, hasta: clave, sem: r.sem || null, guardado: new Date().toISOString() };
    lsSet(REG, reg);
    anotar({ t: r.tipo, d: r.desde || clave, h: clave, g: iso(new Date(r.file && r.file.lastModified ? r.file.lastModified : Date.now())), s: iso(hoy()), m: r.mes || null, a: r.ruta.split('/').pop() });
  }

  /* ---------- Qué falta: lo que toca subir cada día ----------
     Bitácora de lo subido (rz.docs.subidas, 90 días) + lo que ya hay en las carpetas. Cada documento se da
     por recibido sólo si es el de ese día, por la fecha del documento:
       Lunes a sábado: crudo AM (crudo del sistema con fecha de hoy, generado hoy), crudo PM (generado hoy con
       fecha posterior: las cargas de mañana), OH diario WM (cierre de ayer), RTL (pedido hoy) y OC a tiendas
       (emitidas hoy).
       Miércoles: FCST. Sábado: semanal de bodega y de despacho (al viernes), OH Semana Ant y Dev SMWM.
       Desde el día 1 de cada mes: crudo de Promotoría, 2 facturas de Promotoría y la de Omnicanalidad del mes anterior.
     Lo que falta de días anteriores sigue saliendo hasta que se sube (se revisa desde que empezó este control,
     una semana como máximo hacia atrás). */
  const SUB = 'rz.docs.subidas', INI = 'rz.docs.inicioCheck';
  const subidas = () => lsGet(SUB, []) || [];
  function anotar(e) {
    const L = subidas().filter((x) => !(x.t === e.t && x.h === e.h && x.g === e.g && x.a === e.a));
    L.push(e);
    const corte = iso(sumar(hoy(), -90));
    lsSet(SUB, L.filter((x) => (x.h || x.s) >= corte || x.m));
  }
  function inicioControl() { let i = lsGet(INI, null); if (!i) { i = iso(sumar(hoy(), -1)); lsSet(INI, i); } return i; }
  const MESES_ES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  /** Lo que toca el día d (ISO): [{ id, nombre, ok, para }]. */
  function tocaDia(d) {
    const L = subidas(), f = deIso(d), w = f.getDay(), ayer = iso(sumar(f, -1));
    const hay = (fn) => L.some(fn);
    const out = [];
    if (w >= 1 && w <= 6) {
      out.push({ id: 'am', nombre: 'Crudo AM (despacho del día)', ok: hay((x) => x.t === 'diario' && (x.d || x.h) <= d && x.h >= d && x.g >= d) });
      out.push({ id: 'pm', nombre: 'Crudo PM (cargas de la tarde)', ok: hay((x) => x.t === 'diario' && x.g === d && x.h > d) });
      out.push({ id: 'ohd', nombre: 'OH diario Walmart (cierre del ' + corta(ayer) + ')', ok: hay((x) => x.t === 'ohd' && x.h === ayer) || (w === 6 && hay((x) => x.t === 'oh' && x.h >= ayer)) });   // el sábado, el cierre del viernes viene en el OH semanal
      out.push({ id: 'rtl', nombre: 'RTL / DSS Walmart', ok: hay((x) => x.t === 'rtl' && x.h === d) });
      out.push({ id: 'ocd', nombre: 'OC Walmart a tiendas (PDF)', ok: hay((x) => x.t === 'ocd' && (x.h === d || x.g === d)) || Object.values((lsGet('rz.ocWM.D', { ocs: {} }) || {}).ocs || {}).some((o) => o.fecha === d) });
    }
    if (w === 3) out.push({ id: 'fcst', nombre: 'FCST Walmart', ok: hay((x) => x.t === 'fcst' && x.h === d) });
    if (w === 6) {
      out.push({ id: 'bodega', nombre: 'Crudo semanal de bodega (al ' + corta(ayer) + ')', ok: hay((x) => x.t === 'bodega' && x.h >= ayer) });
      out.push({ id: 'despacho', nombre: 'Crudo semanal de despacho (al ' + corta(ayer) + ')', ok: hay((x) => x.t === 'despacho' && x.h >= ayer) });
      out.push({ id: 'oh', nombre: 'OH semanal Walmart (Inv Semana Anterior)', ok: hay((x) => x.t === 'oh' && x.h >= ayer) });
      out.push({ id: 'dev', nombre: 'Devoluciones Walmart (Dev SMWM)', ok: hay((x) => x.t === 'dev' && x.h >= ayer) });
      out.push({ id: 'ocent', nombre: 'OC y Entregas Walmart (semana anterior)', ok: hay((x) => x.t === 'ocent' && x.h >= ayer) });
    }
    return out.map((x) => ({ ...x, para: d }));
  }
  /** Lo mensual (Promotoría) del mes anterior al día d: sale desde el día 1 hasta que se sube. */
  function tocaMes(d) {
    const f = deIso(d), ant = new Date(f.getFullYear(), f.getMonth() - 1, 1, 12), mes = iso(ant).slice(0, 7);
    const M = (promoDatos().meses || {})[mes] || {}, F = M.facturas || {};
    const nom = MESES_ES[ant.getMonth()] + ' ' + ant.getFullYear();
    return [
      { id: 'promo', nombre: 'Crudo Promotoría · ' + nom, ok: !!M.crudo },
      { id: 'fpromo', nombre: 'Facturas Promotoría · ' + nom + ' (' + (F.promo || []).length + ' de 2)', ok: (F.promo || []).length >= 2 },
      { id: 'fomni', nombre: 'Factura Omnicanalidad · ' + nom, ok: (F.omni || []).length >= 1 },
    ].map((x) => ({ ...x, para: mes, mensual: true }));
  }
  /* Pendientes que ya no se pueden recuperar (Retail Link no deja volver a generar ese día): se descartan a
     mano, o solos a los 3 días. Descartado = no cuenta como faltante. rz.docs.descartados = { 'id|día': 'aaaa-mm-dd' }. */
  const DESC = 'rz.docs.descartados', DIAS_PEND = 3;
  const descartados = () => lsGet(DESC, {}) || {};
  function descartar(lista) {
    const D = descartados(), h = iso(hoy()), corte = iso(sumar(hoy(), -60));
    lista.forEach((x) => { D[x.id + '|' + x.para] = h; });
    Object.keys(D).forEach((k) => { if ((k.split('|')[1] || '') < corte) delete D[k]; });
    lsSet(DESC, D);
  }
  /** Lista de control: lo de hoy, lo mensual y lo que quedó pendiente de días anteriores (hasta 3 días). */
  function control() {
    const h = iso(hoy()), ini = inicioControl(), desde = [iso(sumar(hoy(), -DIAS_PEND)), ini].sort().pop(), D = descartados();
    const hoyL = tocaDia(h), mes = tocaMes(h), antes = [];
    for (let d = sumar(deIso(h), -1); iso(d) >= desde; d = sumar(d, -1)) tocaDia(iso(d)).filter((x) => !x.ok && !D[x.id + '|' + x.para]).forEach((x) => antes.push(x));
    return { hoy: h, hoyL, mes, antes, faltan: hoyL.filter((x) => !x.ok).length + mes.filter((x) => !x.ok).length + antes.length };
  }
  /* Lo que ya está en las carpetas cuenta como subido (lo guardado antes de este control o desde otro equipo). */
  async function sembrar() {
    if (!carpeta || (await permiso(false)) !== 'ok') return;
    const meses = [iso(hoy()).slice(0, 7), iso(sumar(hoy(), -28)).slice(0, 7)];
    const lista = async (ruta) => { try { const d = await subcarpeta(ruta, false); const out = []; for await (const [n, h] of d.entries()) if (h.kind === 'file') out.push([n, h]); return out; } catch (_) { return []; } };
    const porNombre = async (tipo, ruta, rx) => { for (const [n] of await lista(ruta)) { const m = n.match(rx); if (m) anotarSilencio({ t: tipo, d: m[1], h: m[2] || m[1], g: m[2] || m[1], a: n }); } };
    await porNombre('rtl', 'Walmart RTL', /^RTL_(\d{4}-\d{2}-\d{2})/i);
    await porNombre('fcst', 'Walmart FCST', /^FCST_(\d{4}-\d{2}-\d{2})/i);
    await porNombre('bodega', 'Semanal bodega', /^Bodega_(\d{4}-\d{2}-\d{2})_al_(\d{4}-\d{2}-\d{2})/i);
    await porNombre('despacho', 'Semanal despacho', /^Despacho_(\d{4}-\d{2}-\d{2})_al_(\d{4}-\d{2}-\d{2})/i);
    for (const mes of meses) await porNombre('ohd', TIPOS.ohd.carpeta + '/' + mes, /^OH_(\d{4}-\d{2}-\d{2})\.xlsx$/i);
    const porSem = (tipo, ruta, rx) => lista(ruta).then((l) => l.forEach(([n]) => { const m = n.match(rx); if (!m) return; const y = +m[1].slice(0, 4), w = +m[1].slice(4); const d0 = sumar(inicioWM(y), (w - 1) * 7); anotarSilencio({ t: tipo, d: iso(d0), h: iso(sumar(d0, 6)), g: iso(sumar(d0, 7)), a: n }); }));
    await porSem('oh', 'Walmart venta', /^OH_WM(\d{6})/i);
    await porSem('dev', 'Devoluciones Walmart', /^Dev_SMWM_(\d{6})/i);
    await porSem('ocent', 'Walmart OC y entregas', /^OCEnt_WM(\d{6})/i);
    /* Crudos diarios: se leen una vez (fecha del crudo) y se recuerdan por nombre y hora. */
    const cache = lsGet('rz.docs.diarioCache', {}), corte = sumar(hoy(), -9).getTime();
    for (const mes of meses) for (const [n, h] of await lista('Despachos diarios/' + mes)) {
      if (n.startsWith('~$')) continue;
      const f = await h.getFile(); if (f.lastModified < corte) continue;
      const k = n + '|' + f.lastModified;
      if (!cache[k]) { try { const r = await reconocer(f); if (r.tipo === 'diario') cache[k] = { d: r.desde, h: r.hasta }; else cache[k] = { no: 1 }; } catch (_) { cache[k] = { no: 1 }; } }
      if (!cache[k].no) anotarSilencio({ t: 'diario', d: cache[k].d, h: cache[k].h, g: iso(new Date(f.lastModified)), a: n });
    }
    Object.keys(cache).forEach((k) => { if (+k.split('|').pop() < corte) delete cache[k]; });
    lsSet('rz.docs.diarioCache', cache);
  }
  function anotarSilencio(e) { const L = subidas(); if (L.some((x) => x.t === e.t && x.h === e.h && x.a === e.a)) return; L.push({ ...e, s: e.g, sembrado: 1 }); lsSet(SUB, L); }
  /* Revisa la carpeta: lo más nuevo de cada tipo por el nombre que les pone el centro. */
  async function escanear() {
    if (!carpeta || (await permiso(false)) !== 'ok') return;
    const reg = registro();
    const ver = async (tipo, ruta, rx, aFecha) => {
      let d; try { d = await subcarpeta(ruta, false); } catch (_) { return; }
      let mejor = null;
      for await (const [n, h] of d.entries()) {
        if (h.kind !== 'file') continue;
        const m = n.match(rx); if (!m) continue;
        const f = aFecha(m); if (!mejor || f.hasta > mejor.hasta) mejor = { ...f, archivo: n, ruta: ruta + '/' + n };
      }
      if (mejor && (!reg[tipo] || mejor.hasta >= (reg[tipo].hasta || ''))) reg[tipo] = { ...(reg[tipo] || {}), ...mejor };
    };
    await ver('bodega', 'Semanal bodega', /^Bodega_(\d{4}-\d{2}-\d{2})_al_(\d{4}-\d{2}-\d{2})/i, (m) => ({ desde: m[1], hasta: m[2] }));
    await ver('despacho', 'Semanal despacho', /^Despacho_(\d{4}-\d{2}-\d{2})_al_(\d{4}-\d{2}-\d{2})/i, (m) => ({ desde: m[1], hasta: m[2] }));
    const porSem = (m) => { const y = +m[1].slice(0, 4), w = +m[1].slice(4); const d = sumar(inicioWM(y), (w - 1) * 7); return { sem: m[1], desde: iso(d), hasta: iso(sumar(d, 6)) }; };
    await ver('oh', 'Walmart venta', /^OH_WM(\d{6})/i, porSem);
    await ver('dev', 'Devoluciones Walmart', /^Dev_SMWM_(\d{6})/i, porSem);
    await ver('ocent', 'Walmart OC y entregas', /^OCEnt_WM(\d{6})/i, porSem);
    await ver('rtl', 'Walmart RTL', /^RTL_(\d{4}-\d{2}-\d{2})/i, (m) => ({ desde: m[1], hasta: m[1] }));
    await ver('fcst', 'Walmart FCST', /^FCST_(\d{4}-\d{2}-\d{2})/i, (m) => ({ desde: m[1], hasta: m[1] }));
    // OH diario de Walmart: el cierre más reciente de la carpeta del mes (o del anterior)
    for (const mes of [iso(hoy()).slice(0, 7), iso(sumar(hoy(), -28)).slice(0, 7)]) {
      let d; try { d = await subcarpeta(TIPOS.ohd.carpeta + '/' + mes, false); } catch (_) { continue; }
      let mejor = null;
      for await (const [n] of d.entries()) { const m = n.match(/^OH_(\d{4}-\d{2}-\d{2})\.xlsx$/i); if (m && (!mejor || m[1] > mejor.hasta)) mejor = { desde: m[1], hasta: m[1], archivo: n, ruta: TIPOS.ohd.carpeta + '/' + mes + '/' + n }; }
      if (mejor) { if (!reg.ohd || mejor.hasta >= (reg.ohd.hasta || '')) reg.ohd = { ...(reg.ohd || {}), ...mejor }; break; }
    }
    // Diarios: el archivo más nuevo de la carpeta del mes (o del anterior)
    for (const mes of [iso(hoy()).slice(0, 7), iso(sumar(hoy(), -28)).slice(0, 7)]) {
      let d; try { d = await subcarpeta('Despachos diarios/' + mes, false); } catch (_) { continue; }
      let mejor = null;
      for await (const [n, h] of d.entries()) { if (h.kind !== 'file' || n.startsWith('~$')) continue; const f = await h.getFile(); if (!mejor || f.lastModified > mejor.t) mejor = { t: f.lastModified, archivo: n }; }
      if (mejor) { const hasta = iso(new Date(mejor.t)); if (!reg.diario || hasta >= (reg.diario.hasta || '')) reg.diario = { archivo: mejor.archivo, ruta: 'Despachos diarios/' + mes + '/' + mejor.archivo, hasta }; break; }
    }
    lsSet(REG, reg);
  }
  function estadoDe(tipo, x) {
    if (!x) return { p: 'r', t: 'Nunca cargado' };
    if (TIPOS[tipo].cada === 'semanal') {
      const uv = ultimoViernes();
      return x.hasta >= uv ? { p: 'g', t: 'Al día' } : { p: 'r', t: 'Falta la semana al ' + corta(uv) };
    }
    const h = hoy(), hi = iso(h);
    /* El OH diario de hoy trae el cierre de ayer. */
    if (tipo === 'ohd') return x.hasta >= iso(sumar(h, -1)) ? { p: 'g', t: 'Al día' } : { p: 'a', t: 'Falta el cierre del ' + corta(iso(sumar(h, -1))) };
    if (TIPOS[tipo].cada === 'miercoles') {
      const mie = iso(sumar(h, -((h.getDay() + 4) % 7)));
      return x.hasta >= mie ? { p: 'g', t: 'Al día' } : { p: 'r', t: 'Falta el del miércoles ' + corta(mie) };
    }
    if (x.hasta >= hi) return { p: 'g', t: 'Hoy' };
    if (h.getDay() === 0 && x.hasta >= iso(sumar(h, -1))) return { p: 'g', t: 'Al día' };
    return { p: 'a', t: 'Falta el de hoy' };
  }
  /* Filtro de Qué falta: todos, los que faltan o los ya subidos. Se recuerda en este equipo. */
  let filtroFalta = lsGet('docs.filtroFalta', 'todos');
  function pintarFalta() {
    const C = control();
    const filas = [
      ...C.antes.map((x) => ({ ...x, grupo: 'antes' })),
      ...C.hoyL.map((x) => ({ ...x, grupo: 'hoy' })),
      ...C.mes.map((x) => ({ ...x, grupo: 'mes' })),
    ];
    const n = { todos: filas.length, faltan: filas.filter((f) => !f.ok).length, subidos: filas.filter((f) => f.ok).length };
    document.querySelectorAll('#faltaFiltro [data-ff]').forEach((b) => {
      const k = b.dataset.ff; b.textContent = { todos: 'Todos', faltan: 'Faltan', subidos: 'Subidos' }[k] + ' (' + n[k] + ')';
      b.className = 'btn mini' + (k === filtroFalta ? '' : ' sec'); b.setAttribute('aria-selected', String(k === filtroFalta));
      b.onclick = () => { filtroFalta = k; lsSet('docs.filtroFalta', k); pintarFalta(); };
    });
    const ver = filas.filter((f) => filtroFalta === 'todos' || (filtroFalta === 'faltan' ? !f.ok : f.ok));
    setTimeout(() => {
      document.querySelectorAll('#falta [data-desc]').forEach((b) => { b.onclick = () => { const [id, para] = b.dataset.desc.split('|'); descartar([{ id, para }]); pintarFalta(); }; });
      const bt = document.querySelector('#falta [data-desc-todos]'); if (bt) bt.onclick = () => { descartar(C.antes); pintarFalta(); };
    }, 0);
    const para = (f) => f.mensual ? 'Mes ' + f.para.slice(5) + '/' + f.para.slice(0, 4) : f.grupo === 'hoy' ? 'Hoy · ' + corta(f.para) : corta(f.para);
    const est = (f) => f.ok ? '<span class="pill g">Subido</span>' : f.grupo === 'antes'
      ? `<span class="pill r">Pendiente</span> <button class="btn mini sec" data-desc="${esc(f.id + '|' + f.para)}" title="Ya no se puede generar en Retail Link: deja de contar como pendiente">Descartar</button>` : '<span class="pill a">Falta</span>';
    $('#falta').innerHTML = `<p class="msg" style="margin:0 0 8px">${C.faltan ? `<span class="pill r">${C.faltan} por subir</span>` : '<span class="pill g">Todo lo de hoy está subido</span>'} · ${corta(C.hoy)}${C.antes.length ? ` · <button class="btn mini sec" data-desc-todos title="Los de días anteriores dejan de contar como pendientes">Descartar ${C.antes.length === 1 ? 'el pendiente' : 'los ' + C.antes.length + ' pendientes'} de días anteriores</button>` : ''}</p>
      <p class="muted" style="margin:0 0 8px;font-size:12px">Lo de días anteriores se deja de pedir solo a los ${DIAS_PEND} días.</p>
      <table class="tb"><thead><tr><th>Documento</th><th>Para</th><th class="r">Estado</th></tr></thead><tbody>${ver.length ? '' : `<tr><td colspan="3" class="muted">${filtroFalta === 'faltan' ? 'No falta ningún documento.' : 'Nada todavía.'}</td></tr>`}${ver.map((f) => `<tr><td>${esc(f.nombre)}</td><td>${esc(para(f))}</td><td class="r">${est(f)}</td></tr>`).join('')}</tbody></table>
      ${carpeta ? '' : '<p class="msg">Elige la carpeta Crudos para revisar también lo que ya hay guardado.</p>'}
      <details style="margin-top:12px"><summary class="muted">Lo último de cada documento en la carpeta</summary>${tablaUltimos()}</details>`;
  }
  function tablaUltimos() {
    const reg = registro();
    return `<table class="tb" style="margin-top:8px"><thead><tr><th>Documento</th><th>Lo último</th><th>Archivo</th><th>Lo usa</th></tr></thead><tbody>${ORDEN_FALTA.map((k) => { const t = TIPOS[k], x = reg[k];
      const ult = !x ? '—' : x.sem ? 'Sem ' + x.sem + ' · al ' + corta(x.hasta) : x.desde && x.desde !== x.hasta ? corta(x.desde) + ' al ' + corta(x.hasta) : corta(x.hasta);
      return `<tr><td>${esc(t.nombre)}</td><td>${esc(ult)}</td><td class="mono">${esc(x ? x.archivo : '')}</td><td class="muted">${esc(t.usa)}</td></tr>`; }).join('')}</tbody></table>`;
  }

  /* ---------- Items Walmart ---------- */
  const IT = 'rz.itemsWM';
  let items = lsGet(IT, null) || (window.ITEMS_INICIAL || []).map((x) => ({ ...x }));
  const COLS_IT = [['item', 'Item NBR'], ['clave', 'Clave'], ['canal', 'Canal'], ['desc', 'Descripción'], ['cid', 'CID'], ['ean', 'EAN13'], ['tipo', 'Type']];
  function pintarItems() {
    $('#itTabla').innerHTML = `<thead><tr>${COLS_IT.map(([, n]) => `<th>${n}</th>`).join('')}<th>Activo</th><th></th></tr></thead><tbody>${items.map((x, i) => `<tr>${COLS_IT.map(([k]) => `<td><input data-i="${i}" data-k="${k}" value="${esc(x[k] ?? '')}"${k === 'desc' ? ' style="min-width:240px"' : ''}></td>`).join('')}<td><input type="checkbox" data-i="${i}" data-k="activo"${x.activo ? ' checked' : ''} style="width:auto"></td><td><button class="btn sec mini" data-borrar="${i}" title="Quitar">✕</button></td></tr>`).join('')}</tbody>`;
    $('#itTabla').querySelectorAll('input').forEach((inp) => inp.oninput = inp.onchange = () => { const x = items[+inp.dataset.i]; x[inp.dataset.k] = inp.type === 'checkbox' ? inp.checked : inp.value.trim(); if (inp.dataset.k === 'canal') x.tipo = /cross/i.test(x.canal) ? '33' : /direct/i.test(x.canal) ? '37' : x.tipo; $('#itMsg').textContent = 'Cambios sin guardar'; });
    $('#itTabla').querySelectorAll('[data-borrar]').forEach((b) => b.onclick = () => { items.splice(+b.dataset.borrar, 1); pintarItems(); $('#itMsg').textContent = 'Cambios sin guardar'; });
  }
  async function guardarItems() {
    items = items.filter((x) => String(x.item || '').trim());
    lsSet(IT, items);
    let donde = 'en este equipo';
    if (carpeta && (await permiso(true)) === 'ok') {
      try {
        await escribir('Tablas/Item_NBR.json', new Blob([JSON.stringify({ guardado: new Date().toISOString(), items }, null, 1)], { type: 'application/json' }));
        const X = await xlsx();
        const ws = X.utils.aoa_to_sheet([['CID', 'ITEM NBR', 'CLAVE', 'EAN13', 'DESCRIPCION', 'TYPE', 'CANAL', 'ACTIVO']].concat(items.map((x) => [+x.cid || x.cid, +x.item || x.item, x.clave, +x.ean || x.ean, x.desc, +x.tipo || x.tipo, x.canal, x.activo ? 'Si' : 'No'])));
        const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'ITem NBR');
        await escribir('Tablas/Item_NBR.xlsx', new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })]));
        donde += ' y en Crudos/Tablas (Item_NBR.xlsx y .json)';
      } catch (_) {}
    }
    $('#itMsg').textContent = 'Guardado ' + donde + '.';
    pintarItems(); pintarDev();
  }
  async function importarItems(file, sinPreguntar) {
    const filas = await filasDe(file);
    const hi = filas.findIndex((f) => f && f.map(norm).includes('itemnbr'));
    if (hi < 0) { $('#itMsg').textContent = 'El Excel no tiene la columna ITEM NBR.'; return; }
    const e = filas[hi].map(norm), g = (f, k) => { const j = e.indexOf(k); return j < 0 ? '' : String(f[j] ?? '').trim(); };
    /* El Excel es la tabla completa: la reemplaza (lo que no viene en el archivo se quita). */
    const nuevos = [];
    filas.slice(hi + 1).forEach((f) => {
      if (!f || !g(f, 'itemnbr')) return;
      nuevos.push({ cid: g(f, 'cid'), item: g(f, 'itemnbr').replace(/\.0+$/, ''), clave: g(f, 'clave').toUpperCase(), ean: g(f, 'ean13'), desc: g(f, 'descripcion'), tipo: g(f, 'type'), canal: g(f, 'canal'), activo: !/^no$/i.test(g(f, 'activo')) });
    });
    if (!nuevos.length) { $('#itMsg').textContent = 'El Excel no trae items.'; return; }
    if (!sinPreguntar && !confirm(`El Excel trae ${nuevos.length} items y reemplaza la tabla actual (${items.length}). ¿Continuar?`)) return;
    items = nuevos;
    pintarItems(); $('#itMsg').textContent = nuevos.length + ' items importados · sin guardar';
  }
  const claveDeItem = () => new Map(items.map((x) => [String(x.item).replace(/\.0+$/, ''), x.clave]));

  /* ---------- devoluciones contra venta ---------- */
  const DEVS = 'rz.dev.semanas';
  function tablaWM(r, campos) {
    const enc = r.filas[r.hi].map(norm);
    const ix = Object.fromEntries(Object.entries(campos).map(([k, n]) => [k, enc.indexOf(n)]));
    return r.filas.slice(r.hi + 1).filter((f) => f && f[ix.tienda] != null && f[ix.item] != null).map((f) => Object.fromEntries(Object.entries(ix).map(([k, j]) => [k, f[j]])));
  }
  async function devoluciones(guardados) {
    const sems = [...new Set(guardados.map((r) => r.sem))];
    for (const sem of sems) {
      let oh = guardados.find((r) => r.tipo === 'oh' && r.sem === sem), dev = guardados.find((r) => r.tipo === 'dev' && r.sem === sem);
      try {
        if (!oh) { const f = await leerArchivo(`${TIPOS.oh.carpeta}/OH_WM${sem}.xlsx`); oh = await reconocer(f); }
        if (!dev) { const f = await leerArchivo(`${TIPOS.dev.carpeta}/Dev_SMWM_${sem}.xlsx`); dev = await reconocer(f); }
      } catch (_) { continue; }   // falta la otra mitad de la semana
      if (!oh || !dev || !oh.filas || !dev.filas) continue;
      const V = tablaWM(oh, { tienda: 'storenbr', nombre: 'storename', item: 'itemnbr', desc: 'itemdesc1', venta: 'posqty', inv: 'currstronhandqty' });
      const Dv = tablaWM(dev, { tienda: 'storenbr', nombre: 'storename', item: 'itemnbr', desc: 'itemdesc1', vc: 'strvcqty', cliente: 'totalcustomeritemreturn', dev: 'devtotal' });
      const out = { sem, desde: oh.desde, hasta: oh.hasta, calculado: new Date().toISOString(), filas: [] };
      const k = (t, i) => String(t).replace(/\.0+$/, '') + '|' + String(i).replace(/\.0+$/, '');
      const m = new Map();
      V.forEach((x) => m.set(k(x.tienda, x.item), { tienda: String(x.tienda).replace(/\.0+$/, ''), nombre: x.nombre, item: String(x.item).replace(/\.0+$/, ''), desc: x.desc, venta: +x.venta || 0, inv: +x.inv || 0, dev: 0 }));
      Dv.forEach((x) => { const c = k(x.tienda, x.item); const y = m.get(c) || { tienda: String(x.tienda).replace(/\.0+$/, ''), nombre: x.nombre, item: String(x.item).replace(/\.0+$/, ''), desc: x.desc, venta: 0, inv: 0, dev: 0 }; y.dev += +(x.dev ?? x.vc) || 0; m.set(c, y); });
      out.filas = [...m.values()].filter((x) => x.venta || x.dev).map((x) => [x.tienda, x.nombre, x.item, x.desc, x.venta, x.dev]);
      const todas = lsGet(DEVS, {});
      todas[sem] = out;
      const llaves = Object.keys(todas).sort().slice(-16);   // guarda hasta 16 semanas
      lsSet(DEVS, Object.fromEntries(llaves.map((s) => [s, todas[s]])));
    }
  }
  let semDev = null;
  function resumenDev(s) {
    const cl = claveDeItem();
    const porClave = {}, porTienda = {};
    let venta = 0, dev = 0;
    s.filas.forEach(([t, nom, it, desc, v, d]) => {
      venta += v; dev += d;
      const c = cl.get(it) || ('Item ' + it);
      const a = porClave[c] || (porClave[c] = { clave: c, desc: cl.get(it) ? '' : desc, venta: 0, dev: 0, q: 0 }); a.venta += v; a.dev += d;
      const pr = (lsGet('rz.preciosWM', {}) || {}).precios || {}; if (pr[c] != null) a.q += d * pr[c];
      const b = porTienda[t] || (porTienda[t] = { tienda: t, nombre: nom, venta: 0, dev: 0 }); b.venta += v; b.dev += d;
    });
    return { venta, dev, claves: Object.values(porClave).sort((a, b) => b.dev - a.dev), tiendas: Object.values(porTienda).sort((a, b) => b.dev - a.dev) };
  }
  function pintarDev() {
    if (!$('#dev')) return; /* Devoluciones se ve en Walmart Análisis */
    const todas = lsGet(DEVS, {});
    const sems = Object.keys(todas).sort().reverse();
    const el = $('#dev');
    if (!sems.length) { el.innerHTML = '<h2>Devoluciones contra venta</h2><p class="sub">Sube el <b>OH Semana Ant</b> y el <b>Dev SMWM</b> de la misma semana y aquí verás el porcentaje de devolución por clave y por tienda. El análisis completo, con tendencia, irá en Desviaciones.</p>'; return; }
    if (!semDev || !todas[semDev]) semDev = sems[0];
    const s = todas[semDev], r = resumenDev(s);
    const sinClave = r.claves.filter((c) => /^Item /.test(c.clave)).length;
    const fila = (x, a, q) => `<tr><td>${a}</td><td class="r">${num(x.venta)}</td><td class="r">${num(x.dev)}</td><td class="r"><span class="pill ${x.venta && x.dev / x.venta >= 0.15 ? 'r' : x.venta && x.dev / x.venta >= 0.08 ? 'a' : ''}">${x.venta ? pct(x.dev / x.venta) : 'sin venta'}</span></td>${q !== undefined ? `<td class="r">${q}</td>` : ''}</tr>`;
    el.innerHTML = `<div class="fila" style="justify-content:space-between"><div><h2>Devoluciones contra venta</h2><p class="sub" style="margin:0">Semana Walmart ${esc(s.sem)} · ${corta(s.desde)} al ${corta(s.hasta)}. Devolución = devuelto ÷ vendido (POS). La tendencia de varias semanas está en <b>Desviaciones → Devoluciones</b>.</p></div>
      <select id="dSem">${sems.map((x) => `<option${x === semDev ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="kpis"><div class="kpi"><small>Vendido</small><b>${num(r.venta)}</b></div><div class="kpi"><small>Devuelto</small><b>${num(r.dev)}</b></div><div class="kpi"><small>Devolución</small><b>${pct(r.venta ? r.dev / r.venta : null)}</b></div></div>
      ${sinClave ? `<p class="msg">${sinClave} item(s) sin clave: agrégalos en <b>Items Walmart</b>.</p>` : ''}
      <div class="dos">
        <div><table class="tb"><thead><tr><th>Clave</th><th class="r">Vendido</th><th class="r">Devuelto</th><th class="r">%</th><th class="r">Valor</th></tr></thead><tbody>${r.claves.map((c) => fila(c, esc(c.clave) + (c.desc ? ` <span class="muted">${esc(c.desc)}</span>` : ''), c.q ? 'Q' + num(c.q) : '—')).join('')}</tbody></table></div>
        <div><table class="tb"><thead><tr><th>Tienda (15 con más devolución)</th><th class="r">Vendido</th><th class="r">Devuelto</th><th class="r">%</th></tr></thead><tbody>${r.tiendas.slice(0, 15).map((t) => fila(t, esc(t.tienda) + ' ' + esc(t.nombre))).join('')}</tbody></table></div>
      </div>`;
    $('#dSem').onchange = (e) => { semDev = e.target.value; pintarDev(); };
  }

  /* ---------- tarjeta del Inicio ---------- */
  function publicar() {
    const reg = registro();
    const todas = lsGet(DEVS, {}); const ult = Object.keys(todas).sort().pop();
    let dev = null;
    if (ult) { const r = resumenDev(todas[ult]); dev = { sem: ult, venta: r.venta, dev: r.dev, top: r.claves.slice(0, 3).map((c) => ({ clave: c.clave, pct: c.venta ? c.dev / c.venta : null, dev: c.dev })) }; }
    const C = control();
    const datos = { tipos: ORDEN_FALTA.map((k) => ({ id: k, nombre: TIPOS[k].corto, cada: TIPOS[k].cada, hasta: reg[k] ? reg[k].hasta : null, sem: reg[k] ? reg[k].sem : null })), dev,
      control: { dia: C.hoy, faltan: C.faltan, items: [...C.antes, ...C.hoyL, ...C.mes].map((x) => ({ nombre: x.nombre, para: x.para, ok: x.ok, mensual: !!x.mensual, antes: x.para < C.hoy && !x.mensual })) } };
    try { localStorage.setItem('cc.insight.documentos', JSON.stringify({ v: 1, app: 'documentos', actualizado: new Date().toISOString(), datos })); } catch (_) {}
  }

  /* ---------- historial de ventas ---------- */
  /* Líneas del crudo semanal para el historial: el día es el de «Verificado Fecha» (la hora a la que
     sale el producto, igual que «Fecha» en las bases DB); si no viene, «Fecha». */
  async function lineasVentas(file, tipo) {
    const filas = await filasDe(file);
    const hi = filas.findIndex((f, i) => i < 25 && f && f.map(norm).includes('cantidad') && f.map(norm).includes('codigoqsystems'));
    if (hi < 0) return [];
    const enc = filas[hi].map(norm), ix = (...ns) => { for (const n of ns) { const j = enc.indexOf(n); if (j >= 0) return j; } return -1; };
    const iF = ix('fecha'), iV = ix('verificadofecha', 'fechaverificado'), iC = ix('codigoqsystems'), iQ = ix('cantidad');
    const iM = tipo === 'despacho' ? ix('montodetalle', 'monto') : ix('montofactura', 'monto'), iT = ix('tiporequerimiento');
    const out = [];
    for (let i = hi + 1; i < filas.length; i++) {
      const f = filas[i]; if (!f) continue;
      const dia = (iV >= 0 && serialAIso(f[iV])) || serialAIso(f[iF]); const codigo = String(f[iC] ?? '').trim();
      if (!dia || !codigo) continue;
      out.push({ dia, area: tipo, tipo: iT >= 0 ? String(f[iT] ?? '') : '', codigo, cantidad: +f[iQ] || 0, monto: iM >= 0 ? (+f[iM] || 0) : 0 });
    }
    return out;
  }
  async function pintarVentas(forzar) {
    const el = $('#hvTabla'); if (!el || !window.RZVentas) return;
    const y = new Date().getFullYear(), anios = []; for (let a = 2021; a <= y; a++) anios.push(a);
    el.innerHTML = '<p class="muted">Consultando…</p>';
    if (forzar) for (const a of anios) await window.RZVentas.anio(a, true);
    const r = await window.RZVentas.resumen(anios), st = window.RZVentas.estado();
    const nube = st.nube === 'ok' ? '<span class="pill g">En la nube</span>' : st.nube === 'sin-clave' ? '<span class="pill a">Sin nube</span> Pon la clave en Pedidos › Ajustes.' : st.nube === 'error' ? `<span class="pill r">Sin conexión</span> ${esc(st.error)}` : '';
    el.innerHTML = `<p class="msg" style="margin:0 0 8px">${nube}</p>` + (r.length ? `<div style="overflow:auto"><table class="tb"><thead><tr><th>Año</th><th class="r">Días con venta</th><th>Desde</th><th>Hasta</th><th>Actualizado</th></tr></thead><tbody>
      ${r.map((x) => `<tr><td><b>${x.anio}</b></td><td class="r">${num(x.dias)}</td><td>${esc(RZFmt.larga(x.desde))}</td><td>${esc(RZFmt.larga(x.hasta))}</td><td class="muted">${x.actualizado ? esc(RZFmt.hora(x.actualizado)) : ''}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">Todavía no hay historial. Carga los archivos ventas-AAAA.json una sola vez.</p>');
  }
  /* Completar el historial con un crudo viejo. Sólo toca el historial de ventas: no archiva el crudo ni
     recalcula los promedios de Producción. Primero muestra, por día y área, lo que trae y lo que ya hay. */
  let viejo = null;
  async function leerViejos(files) {
    const m = $('#hvMsg'); m.className = 'msg'; m.textContent = 'Leyendo…'; $('#hvPrev').innerHTML = '';
    const V = window.RZVentas, D = {}, mal = [], dowN = (f) => V.dow(f);
    for (const file of files) {
      try {
        const filas = await filasDe(file), enc = (filas.slice(0, 25).find((f) => f && f.map(norm).includes('verificadofecha')) || []).map(norm);
        if (!enc.length) throw new Error('no es un crudo de despacho ni de bodega');
        if (!enc.includes('codigoqsystems') || !enc.includes('cantidad')) throw new Error('no trae código de producto ni cantidad; genera el reporte con el detalle');
        const area = enc.includes('despachador') || enc.includes('qsyscodigocliente') ? 'despacho' : 'bodega';
        (await lineasVentas(file, area)).forEach((l) => {
          const a = area === 'despacho' ? 'e' : /cambio/i.test(l.tipo || '') ? 'dc' : (!l.tipo || /normal/i.test(l.tipo)) ? 'd' : 'do';
          const k = l.dia + '|' + area, r = D[k] || (D[k] = { dia: l.dia, area, x: {} }), x = r.x[a] || (r.x[a] = {}), v = x[l.codigo] || [0, 0];
          x[l.codigo] = [v[0] + (+l.cantidad || 0), Math.round((v[1] + (+l.monto || 0)) * 100) / 100];
        });
      } catch (e) { mal.push(file.name + ': ' + (e.message || e)); }
    }
    const L = Object.values(D).sort((a, b) => a.area.localeCompare(b.area) || a.dia.localeCompare(b.dia)), Q = (o) => Object.values(o || {}).reduce((t, v) => t + (+v[1] || 0), 0);
    if (L.length) {
      const h = await V.dias(V.sumar(L.reduce((a, r) => (r.dia < a ? r.dia : a), '9999'), -84), V.sumar(L.reduce((a, r) => (r.dia > a ? r.dia : a), ''), 84));
      const p = (r) => (r.area === 'despacho' ? 'e' : 'd');
      L.forEach((r) => {
        r.trae = Q(r.x[p(r)]); r.hay = Q((h[r.dia] || {})[p(r)]);
        const ref = []; for (let k = -12; k <= 12; k++) { if (!k) continue; const q = Q((h[V.sumar(r.dia, 7 * k)] || {})[p(r)]); if (q) ref.push(q); }
        ref.sort((a, b) => a - b); r.normal = ref.length ? ref[ref.length >> 1] : null; const n = r.normal || r.trae || 1;
        /* Vacío → agregar (si viene muy por debajo de lo normal, no). Con datos → conservar, salvo que las dos
           partes juntas den un día normal (sumar) o que lo guardado esté incompleto y el crudo traiga más. */
        if (!r.hay) r.que = r.trae < n * 0.68 ? 'no' : 'poner';
        else if (r.hay >= n * 0.85 || r.trae < n * 0.03) r.que = 'no';
        else if (Math.abs(r.hay + r.trae - n) < n * 0.2) r.que = 'sumar';
        else r.que = r.trae > r.hay && r.trae >= n * 0.68 ? 'poner' : 'no';
        r.bajo = r.trae < n * 0.68 && r.que !== 'sumar';
      });
      // Si el crudo de un área viene incompleto, no se propone ninguno de sus días.
      ['despacho', 'bodega'].forEach((a) => { const x = L.filter((r) => r.area === a && !r.hay); if (x.length > 3 && x.filter((r) => r.bajo).length > x.length / 2) L.forEach((r) => { if (r.area === a) r.que = 'no'; }); });
    }
    viejo = L; m.className = mal.length ? 'msg err' : 'msg'; m.textContent = mal.join(' · ');
    pintarViejo();
  }
  function pintarViejo() {
    const el = $('#hvPrev'); if (!viejo || !viejo.length) { el.innerHTML = ''; return; }
    const Q = (v) => (v ? 'Q' + num(Math.round(v)) : '—'), av = ['despacho', 'bodega'].filter((a) => { const x = viejo.filter((r) => r.area === a && !r.hay); return x.length > 3 && x.filter((r) => r.bajo).length > x.length / 2; });
    const nA = viejo.filter((r) => r.que !== 'no').length;
    el.innerHTML = `<div style="border:1px solid var(--line2);border-radius:10px;padding:12px 14px;margin:0 0 14px"><b>Días que trae el crudo</b>
      ${av.map((a) => { const x = viejo.filter((r) => r.area === a && !r.hay), p = x.reduce((t, r) => t + r.trae, 0) / x.reduce((t, r) => t + (r.normal || 0), 0); return `<p class="msg err" style="margin:6px 0">El crudo de ${a} parece incompleto: trae cerca del ${Math.round(p * 100)} % de la venta normal de esos días. Quedó en «No tocar»; revisa que el reporte no lleve un filtro.</p>`; }).join('')}
      <div style="overflow:auto;max-height:46vh;margin:8px 0"><table class="tb"><thead><tr><th>Día</th><th>Área</th><th class="r">Trae el crudo</th><th class="r">Ya guardado</th><th class="r">Día normal</th><th>Qué hacer</th></tr></thead><tbody>
      ${viejo.map((r, i) => `<tr><td>${esc(corta(r.dia))}</td><td>${r.area === 'despacho' ? 'Despacho' : 'Bodega'}</td><td class="r">${Q(r.trae)}</td><td class="r">${Q(r.hay)}</td><td class="r">${Q(r.normal)}</td><td><select data-hvq="${i}" aria-label="Qué hacer con ${esc(corta(r.dia))}">${[['no', 'No tocar'], ['poner', r.hay ? 'Reemplazar lo guardado' : 'Agregar'], ...(r.hay ? [['sumar', 'Sumar a lo guardado']] : [])].map(([v, t]) => `<option value="${v}"${r.que === v ? ' selected' : ''}>${t}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
      <div class="fila"><button class="btn mini" id="hvAplicar"${nA ? '' : ' disabled'}>Guardar ${nA} ${nA === 1 ? 'día' : 'días'} en el historial</button><button class="btn sec mini" id="hvCancelar">Cancelar</button></div></div>`;
    el.querySelectorAll('[data-hvq]').forEach((s) => { s.onchange = () => { viejo[+s.dataset.hvq].que = s.value; const n = viejo.filter((r) => r.que !== 'no').length, b = $('#hvAplicar'); b.disabled = !n; b.textContent = `Guardar ${n} ${n === 1 ? 'día' : 'días'} en el historial`; }; });
    $('#hvCancelar').onclick = () => { viejo = null; pintarViejo(); $('#hvMsg').textContent = ''; };
    $('#hvAplicar').onclick = aplicarViejo;
  }
  async function aplicarViejo() {
    const V = window.RZVentas, m = $('#hvMsg'), L = viejo.filter((r) => r.que !== 'no'); $('#hvAplicar').disabled = true; m.className = 'msg'; m.textContent = 'Guardando…';
    try {
      const res = [];
      for (const y of [...new Set(L.map((r) => r.dia.slice(0, 4)))]) {
        const doc = (await V.anio(y, true)) || { v: 1, anio: +y, dias: {}, desc: {} }, dias = { ...doc.dias };
        L.filter((r) => r.dia.slice(0, 4) === y).forEach((r) => {
          const v = { ...(dias[r.dia] || {}) }, ks = r.area === 'despacho' ? ['e'] : ['d', 'dc', 'do'];
          if (r.que === 'poner') { ks.forEach((k) => { delete v[k]; if (r.x[k]) v[k] = r.x[k]; }); }
          else ks.forEach((k) => { if (!r.x[k]) return; const o = { ...(v[k] || {}) }; Object.entries(r.x[k]).forEach(([c, z]) => { const w = o[c] || [0, 0]; o[c] = [w[0] + z[0], Math.round((w[1] + z[1]) * 100) / 100]; }); v[k] = o; });
          dias[r.dia] = v;
        });
        const g = await V.guardarAnio({ ...doc, dias: Object.fromEntries(Object.entries(dias).sort()) });
        res.push(y + (g.ok ? '' : ' (en este equipo; nube: ' + g.error + ')'));
      }
      m.textContent = `Guardados ${L.length} días en el historial de ${res.join(', ')}.`; viejo = null; pintarViejo();
      try { localStorage.setItem('rz.ventas.cambio', String(Date.now())); } catch (_) {}
      pintarVentas();
    } catch (e) { m.className = 'msg err'; m.textContent = 'No se guardó: ' + (e.message || e); const b = $('#hvAplicar'); if (b) b.disabled = false; }
  }
  async function cargarHistorial(files) {
    const m = $('#hvMsg'); m.className = 'msg'; m.textContent = 'Cargando…';
    const ok = [], mal = [];
    for (const f of files) {
      try {
        const doc = JSON.parse(await f.text());
        if (!doc || !doc.anio || !doc.dias) throw new Error('no es un historial de ventas');
        const r = await window.RZVentas.guardarAnio(doc);
        (r.ok ? ok : mal).push(doc.anio + (r.ok ? '' : ' (' + r.error + ')'));
      } catch (e) { mal.push(f.name + ': ' + (e.message || e)); }
    }
    m.className = mal.length ? 'msg err' : 'msg';
    m.textContent = (ok.length ? 'Cargados: ' + ok.join(', ') + '. ' : '') + (mal.length ? 'Con problema: ' + mal.join(' · ') : '');
    pintarVentas();
  }

  /* ---------- pestañas ---------- */
  function pestana(t) {
    document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    document.querySelectorAll('[data-panel]').forEach((p) => p.classList.toggle('oculto', p.dataset.panel !== t));
    if (t === 'ventas') pintarVentas();
  }
  /* Los sábados: el rango del crudo de ventas de 4 semanas (sábado a viernes) que toca cargar, y si ya se subió. */
  function pintarRango() {
    const el = $('#rango4s'); if (!el) return;
    const h = hoy(); if (h.getDay() !== 6) { el.hidden = true; const e2 = $('#rango35'); if (e2) e2.hidden = true; return; }
    const hasta = iso(sumar(h, -1)), desde = iso(sumar(h, -28)), L = subidas();
    const ya = (t) => L.some((x) => x.t === t && x.h >= hasta && (x.d || x.h) <= desde);
    const b = ya('bodega'), d = ya('despacho');
    el.hidden = false; el.className = b && d ? 'ok' : 'falta';
    el.innerHTML = `<small>Ventas 4 semanas · hoy sábado</small><b>${corta(desde)} al ${corta(hasta)}</b>
      <span>${b ? '✔' : '○'} Bodega &nbsp; ${d ? '✔' : '○'} Despacho</span>`;
    /* Instock de Retail Link: 35 días que terminan el viernes (p. ej. sáb 19/DIC → 13/NOV al 18/DIC). */
    const e2 = $('#rango35');
    if (e2) {
      const d35 = iso(sumar(h, -36));
      const i = L.some((x) => x.t === 'instock' && (x.s === iso(h) || x.h >= hasta));
      e2.hidden = false; e2.className = i ? 'ok' : 'falta';
      e2.innerHTML = `<small>Instock 35 días · Retail Link</small><b>${corta(d35)} al ${corta(hasta)}</b><span>${i ? '✔ Subido' : '○ Falta subirlo'}</span>`;
    }
  }
  function pintarTodo() { pintarRango(); pintarFalta(); pintarDev(); publicar(); }

  async function iniciar() {
    document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => pestana(b.dataset.tab));
    const zona = $('#zona'), inp = $('#archivos');
    zona.onclick = () => inp.click();
    inp.onchange = () => { agregar(inp.files); inp.value = ''; };
    zona.ondragover = (e) => { e.preventDefault(); zona.classList.add('sobre'); };
    zona.ondragleave = () => zona.classList.remove('sobre');
    zona.ondrop = (e) => { e.preventDefault(); zona.classList.remove('sobre'); agregar(e.dataTransfer.files); };
    $('#itAgregar').onclick = () => { items.push({ cid: '', item: '', clave: '', ean: '', desc: '', tipo: '37', canal: 'Directo', activo: true }); pintarItems(); };
    $('#itImportar').onclick = () => $('#itArchivo').click();
    $('#itArchivo').onchange = (e) => { if (e.target.files[0]) importarItems(e.target.files[0]); e.target.value = ''; };
    $('#itGuardar').onclick = guardarItems;
    $('#hvCargar').onclick = () => $('#hvArchivos').click();
    $('#hvViejo').onclick = () => $('#hvViejoArch').click();
    $('#hvViejoArch').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) leerViejos(fs); };
    $('#hvArchivos').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) cargarHistorial(fs); };
    $('#hvActualizar').onclick = () => pintarVentas(true);
    if (!lsGet(IT, null)) lsSet(IT, items);   // carga inicial
    pintarItems();
    carpeta = soporta() ? await leerHandle() : null;
    promoDir = soporta() ? await leerHandlePromo() : null;
    inicioControl();
    await pintarCarpeta();
    pintarTodo();
    await escanear();
    await sembrar().catch(() => {});
    pintarTodo();
    addEventListener('message', (e) => { if (e.data && (e.data.tipo === 'cc:mostrar' || e.data.tipo === 'cc:resumen')) escanear().then(() => sembrar().catch(() => {})).then(pintarTodo); });
  }
  iniciar();
  window.Documentos = { _guardarPromo: guardarPromo, _control: control, _tocaDia: tocaDia, _facturaWM: facturaWM, _reconocer: reconocer, _semWM: semWM, _semanaAnterior: semanaAnterior };
})();
