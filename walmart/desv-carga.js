/* Walmart Análisis · Desviaciones: Carga de datos y Parámetros.
   GENERADO desde Desviaciones (src/index.src.html) con /home/claude/gen/gen_desv_carga.py: su mismo código de
   lectura de carpetas (proyecto «IA Analisis Desviaciones» y Fill Rate), proceso de reportes de Retail Link,
   historia de las DB y parámetros (_datos\parametros.json). Columnas estándar de tiendas. */
window.DesvCarga = function (ctx) {
  'use strict';
  const { S, api, esc, fmt, pct, render, toast, busy, analizar } = ctx;
  const Core = window.Core;
  const log = (m) => { S.log.push(new Date().toLocaleTimeString() + '  ' + m); };
  const idb = {
    open() { return new Promise((res, rej) => { const r = indexedDB.open('analisis-desviaciones', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
    async get(k) { const db = await this.open(); return new Promise((res) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }); },
    async set(k, v) { const db = await this.open(); return new Promise((res) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); }); },
  };
  const SRC = ['Venta Semanal', 'Devoluciones', 'Instock', 'FCST', 'RTL'];
  const KIND_TXT = { venta: 'Venta semanal', devoluciones: 'Devoluciones', instock: 'Instock 35 días', fcst: 'FCST', dss: 'RTL / DSS', fr: 'Fill Rate' };

  const canalTienda = (s) => api.tienda(s).canal || '';
  const tdS = (s, nombre) => { const t = api.tienda(s); return `<td>${s}</td><td>${esc(t.formato || '')}</td><td>${esc(nombre || t.nombre || '')}</td><td>${esc(t.canal || '')}</td>`; };
  const publicarTiendas = () => {};
  let DVC = null;
async function sub(dir, name, create) { try { return await dir.getDirectoryHandle(name, { create: !!create }); } catch (e) { return null; } }
async function subPath(dir, path, create) { let d = dir; for (const p of path.split('/').filter(Boolean)) { d = await sub(d, p, create); if (!d) return null; } return d; }
async function readJSON(dir, path) {
  const parts = path.split('/'); const name = parts.pop(); const d = await subPath(dir, parts.join('/'), false); if (!d) return null;
  try { const { d: t } = await leerArchivo(await d.getFileHandle(name), 'text'); return JSON.parse(t); } catch (e) { return null; }
}
async function writeFile(dir, path, data) {
  const parts = path.split('/'); const name = parts.pop(); const d = await subPath(dir, parts.join('/'), true);
  const fh = await d.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(data); await w.close();
}
const writeJSON = (dir, path, obj) => writeFile(dir, path, JSON.stringify(obj));
async function entries(dir) { const out = []; if (!dir) return out; for await (const [n, h] of dir.entries()) out.push([n, h]); return out; }
async function xlsxFiles(dir) { return (await entries(dir)).filter(([n, h]) => h.kind === 'file' && /\.xls[xm]?$/i.test(n) && !n.startsWith('~$')).map(x => x[1]); }
async function jsonNames(dir) { return (await entries(dir)).filter(([n, h]) => h.kind === 'file' && n.endsWith('.json')).map(x => x[0]).sort(); }
async function leerArchivo(fh, como) {
  for (let i = 0; ; i++) {
    try { const f = await fh.getFile(); return { f, d: como === 'text' ? await f.text() : await f.arrayBuffer() }; }
    catch (e) {
      if (!(e && (e.name === 'InvalidStateError' || e.name === 'NotReadableError')) || i >= 4) {
        if (e && fh && fh.name) e.message = fh.name + ': ' + e.message;
        throw e;
      }
      await new Promise(r => setTimeout(r, 800 * (i + 1)));
    }
  }
}
async function readBook(fh) { const { f, d } = await leerArchivo(fh); const wb = XLSX.read(d, { type: 'array' }); return { wb, file: f }; }
const sheetRows = (wb, name) => { const ws = wb.Sheets[name || wb.SheetNames[0]]; return ws ? XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null }) : null; };

/* ---------- tabla única Item NBR (Documentos del Centro) ----------
   Dentro del centro vive en localStorage 'rz.itemsWM' (mismo sitio) y en Crudos/Tablas/Item_NBR.json. */
async function itemsNBR() {
  try { const l = JSON.parse(localStorage.getItem('rz.itemsWM') || 'null'); if (Array.isArray(l) && l.length) return { items: l, de: 'Documentos' }; } catch (e) { }
  try {
    const db = await new Promise((ok, mal) => { const r = indexedDB.open('centro_docs', 1); r.onupgradeneeded = () => r.transaction.abort(); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
    if (!db.objectStoreNames.contains('carpetas')) { db.close(); return null; }
    const h = await new Promise(ok => { const r = db.transaction('carpetas').objectStore('carpetas').get('crudos'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); });
    if (!h || (await h.queryPermission({ mode: 'read' })) !== 'granted') return null;
    const j = await readJSON(h, 'Tablas/Item_NBR.json');
    if (j && Array.isArray(j.items) && j.items.length) return { items: j.items, de: 'Crudos/Tablas/Item_NBR.json' };
  } catch (e) { }
  return null;
}
/* Pone en los parámetros lo que manda la tabla (items, descripción, CID, EAN, activo) y deja lo
   propio de Desviaciones (vida útil, VNPK, vendor CD, código y descripción de OC). Una clave que
   ya no está en la tabla se queda sin items y no se analiza. */
function aplicarItemsNBR(lista) {
  const porClave = {};
  for (const x of lista) {
    const c = String(x.clave || '').trim().toUpperCase().replace(/\s*CD$/i, ''); const n = +String(x.item || '').replace(/\.0+$/, ''); if (!c || !n) continue;
    const o = porClave[c] || (porClave[c] = { cid: null, ean: '', desc: '', itemD: null, itemC: null, activo: false });
    const cross = String(x.tipo) === '33' || /cross/i.test(x.canal || '');
    if (cross) o.itemC = n; else o.itemD = n;
    if (!o.cid && x.cid) o.cid = +x.cid || null; if (!o.ean && x.ean) o.ean = String(x.ean); if (!o.desc && x.desc) o.desc = String(x.desc);
    if (x.activo !== false) o.activo = true;
  }
  for (const k in S.params.items) if (!porClave[k]) { const it = S.params.items[k]; it.itemD = null; it.itemC = null; it.activo = false; }
  for (const [c, o] of Object.entries(porClave)) {
    const cur = S.params.items[c] || (S.params.items[c] = { clave: c, seqC: null, codigoOC: c.replace(/^\d+(?=[A-Z])/i, ''), descOC: o.desc, vida: null, vnpk: 1 });
    Object.assign(cur, o, { clave: c });
    if (!cur.descOC) cur.descOC = o.desc;
  }
  return Object.keys(porClave).length;
}
/* Si Documentos cambia la tabla mientras Desviaciones está abierta, se vuelve a analizar. */
const fsOK = 'showDirectoryPicker' in window;
async function verify(h, mode) { if (!h) return false; const o = { mode }; if ((await h.queryPermission(o)) === 'granted') return true; return (await h.requestPermission(o)) === 'granted'; }
async function connectProject() {
  try {
    const h = await window.showDirectoryPicker({ id: 'proyecto', mode: 'readwrite' });
    const names = (await entries(h)).map(x => x[0]);
    if (!names.includes('FCST') && !names.includes('Venta Semanal')) toast('Ojo: esta carpeta no tiene las subcarpetas FCST / Venta Semanal. Elige "IA Analisis Desviaciones".', 6000);
    S.dir = h; await idb.set('dir', h); await actualizar(false);
  } catch (e) { if (e.name !== 'AbortError') toast('No se pudo abrir la carpeta: ' + e.message); }
}
async function connectFr() {
  try { const h = await window.showDirectoryPicker({ id: 'fillrate', mode: 'read' }); S.frDir = h; await idb.set('frDir', h); await actualizar(false); }
  catch (e) { if (e.name !== 'AbortError') toast('No se pudo abrir la carpeta: ' + e.message); }
}
async function reopen() {
  const ok1 = await verify(S.dir, 'readwrite'); if (S.frDir) await verify(S.frDir, 'read');
  if (ok1) await actualizar(false); else toast('Sin permiso para la carpeta del proyecto.');
}
/* Una carpeta guardada deja de servir si el disco se cambió o la carpeta se movió:
   el navegador responde InvalidStateError o NotFoundError. Hay que elegirla de nuevo. */
function carpetaVieja(e) {
  return e && e.name === 'NotFoundError';
}
function mergeParams(p) {
  const d = Core.defaultParams(); if (!p) return d;
  const out = Object.assign({}, d, p);
  out.general = Object.assign({}, d.general, p.general || {});
  for (const k of ['frObj', 'diasInv', 'leadTime', 'diasSeguridad']) out.general[k] = Object.assign({}, d.general[k], (p.general || {})[k] || {});
  out.vendor = Object.assign({}, d.vendor, p.vendor || {});
  out.formato = Object.assign({}, d.formato, p.formato || {});
  out.poEvents = Object.assign({}, d.poEvents, p.poEvents || {});
  return out;
}
async function actualizar(force) {
  if (!S.dir) { render(); return; }
  busy(true, 'Leyendo carpetas…'); S.log = [];
  try {
    const datos = await sub(S.dir, '_datos', true);
    S.params = mergeParams(await readJSON(datos, 'parametros.json'));
    try { const accF = await readJSON(datos, 'devol_acciones.json'); if (accF && !localStorage.getItem('rz.devAcciones')) localStorage.setItem('rz.devAcciones', JSON.stringify(accF)); } catch (e) { }
    try { localStorage.setItem('ad_paramsDev', JSON.stringify({ devMeta: S.params.general.devMeta, devDiasObj: S.params.general.devDiasObj })); } catch (e) { }
    const ov = S.params.fyOverrides;
    let proc = force ? {} : (await readJSON(datos, 'procesados.json') || {});
    /* maestros */
    const masters = { items: {}, stores: {}, freq: {} };
    const xy = await sub(S.dir, 'Excel YF');
    const dit = (await xlsxFiles(xy)).filter(h => /data item/i.test(h.name));
    /* Items: la tabla única Item NBR del Centro (Documentos → Items Walmart). Si no está
       (app abierta fuera del centro), el ITEM_Data del Excel YF como antes. */
    const nbr = await itemsNBR();
    S.itemsFuente = nbr ? 'nbr' : 'excel';
    if (nbr) {
      const n = aplicarItemsNBR(nbr.items);
      log('Items: tabla Item NBR del Centro · ' + n + ' claves (' + nbr.items.length + ' items' + (nbr.de ? ', ' + nbr.de : '') + ')');
    }
    if (dit.length) {
      const { wb } = await readBook(dit[0]);
      const parsed = nbr ? {} : Core.parseItemData(sheetRows(wb, wb.SheetNames.find(n => /item/i.test(n))) || []);
      for (const k in parsed) {
        const cur = S.params.items[k];
        if (!cur) S.params.items[k] = Object.assign(parsed[k], { vida: null });
        else { if (!cur.itemD) cur.itemD = parsed[k].itemD; if (!cur.itemC) cur.itemC = parsed[k].itemC; }
      }
      masters.stores = Core.parseStrData(sheetRows(wb, wb.SheetNames.find(n => /str/i.test(n))) || []);
      aplicarMaestroWM(masters);
      log('Maestro de ' + (nbr ? 'tiendas' : 'items y tiendas') + ': ' + dit[0].name + ' · ' + (nbr ? '' : Object.keys(parsed).length + ' claves, ') + Object.keys(masters.stores).length + ' tiendas');
    } else { log('⚠ No encontré "Data Item y Tienda" en Excel YF'); aplicarMaestroWM(masters); }
    masters.items = S.params.items;
    const fqd = await sub(S.dir, 'Frecuencias');
    const fqFiles = []; for (const h of await xlsxFiles(fqd)) fqFiles.push({ h, f: await h.getFile() });
    fqFiles.sort((a, b) => b.f.lastModified - a.f.lastModified);
    if (fqFiles.length) { const { wb } = await readBook(fqFiles[0].h); masters.freq = Core.parseFrecuencias(sheetRows(wb)); log('Frecuencias: ' + fqFiles[0].h.name + ' · ' + Object.keys(masters.freq).length + ' tiendas'); S.status.freq = { name: fqFiles[0].h.name, date: fqFiles[0].f.lastModified }; }
    else log('⚠ No hay archivo en la carpeta Frecuencias');
    /* reportes Retail Link */
    let nuevos = 0;
    for (const folder of SRC) {
      const d = await sub(S.dir, folder);
      if (!d) { log('⚠ Falta la carpeta ' + folder); continue; }
      for (const h of await xlsxFiles(d)) {
        const f = await h.getFile(); const key = folder + '/' + h.name + '|' + f.size + '|' + f.lastModified;
        if (proc[key]) continue;
        busy(true, 'Leyendo ' + h.name + '…');
        let rows;
        try { const { wb } = await readBook(h); rows = sheetRows(wb); } catch (e) { log('✗ ' + h.name + ': no se pudo leer (' + e.message + ')'); continue; }
        const kind = Core.detectReport(rows);
        let info = null;
        if (kind === 'venta') { const p = Core.parseVenta(rows, ov); await writeJSON(datos, 'venta/' + p.week + '.json', p); info = 'semana ' + p.week; }
        else if (kind === 'devoluciones') { const p = Core.parseDevoluciones(rows, ov); await writeJSON(datos, 'devoluciones/' + p.week + '.json', p); info = 'semana ' + p.week; }
        else if (kind === 'instock') { const p = Core.parseInstock(rows); await writeJSON(datos, 'instock/' + stamp(p.requested) + '.json', p); info = p.desde + ' a ' + p.hasta; }
        else if (kind === 'fcst') { const p = Core.parseFcst(rows, ov); await writeJSON(datos, 'fcst/' + stamp(p.requested) + '.json', p); info = 'solicitado ' + new Date(p.requested).toLocaleString('es-GT'); }
        else if (kind === 'dss') { const p = Core.parseDss(rows); await writeJSON(datos, 'dss/' + stamp(p.requested) + '.json', p); info = p.rows.length + ' combinaciones'; }
        else { log('⚠ ' + folder + '/' + h.name + ': no reconozco el reporte'); proc[key] = { kind: null }; continue; }
        proc[key] = { kind, info, at: Date.now() }; nuevos++;
        log('✓ ' + KIND_TXT[kind] + ' · ' + h.name + ' · ' + info);
      }
    }
    /* Fill Rate */
    const cur = Core.weekInfo(new Date(), ov).label;
    const need = []; for (let n = 1; n <= 6; n++) need.push(Core.weekAdd(cur, -n, ov));
    if (S.frDir) {
      const ok = (await S.frDir.queryPermission({ mode: 'read' })) === 'granted';
      if (ok) {
        const have = new Set((await jsonNames(await sub(datos, 'fr2', true))).map(n => +n.replace('.json', '')));
        const cands = [];
        const scan = async (d) => { for (const [n, h] of await entries(d)) { if (h.kind === 'directory' && /^\d{4}$/.test(n)) await scan(h); else if (h.kind === 'file') { const m = n.match(/^FR SMW (\d{6}) Combinacion\.xlsx$/i); if (m) cands.push([+m[1], h]); } } };
        await scan(S.frDir);
        for (const [L, h] of cands) {
          if (!need.includes(L) || (have.has(L) && !force)) continue;
          busy(true, 'Leyendo Fill Rate ' + L + '…');
          try { const { wb } = await readBook(h); const p = Core.parseFr(sheetRows(wb, 'DSS') || [], L, S.params); await writeJSON(datos, 'fr2/' + L + '.json', p); log('✓ Fill Rate semana ' + L); nuevos++; }
          catch (e) { log('✗ Fill Rate ' + L + ': ' + e.message); }
        }
      } else log('⚠ Falta permiso para la carpeta de Fill Rate (usa "Reabrir carpetas")');
    } else log('⚠ Carpeta de Fill Rate no conectada');
    await writeJSON(datos, 'procesados.json', proc);
    /* historia guardada */
    busy(true, 'Calculando…');
    const load = async (folder, n, numeric) => { const d = await sub(datos, folder, true); const names = await jsonNames(d); const pick = names.slice(-n); const out = []; for (const nm of pick) { const j = await readJSON(d, nm); if (j) out.push([nm.replace('.json', ''), j]); } return out; };
    const venta = Object.fromEntries((await load('venta', 10)).map(([k, v]) => [+k, v]));
    const dev = Object.fromEntries((await load('devoluciones', 10)).map(([k, v]) => [+k, v]));
    const fr = Object.fromEntries((await load('fr2', 6)).map(([k, v]) => [+k, v]));
    const fcstSnaps = (await load('fcst', 6)).map(x => x[1]);
    const dss = ((await load('dss', 1))[0] || [])[1] || null;
    const instock = ((await load('instock', 1))[0] || [])[1] || null;
    const hist = await readJSON(datos, 'historia_dev.json');
    S.data = { params: S.params, masters, venta, dev, fr, fcstSnaps, dss, instock, hist };
    S.status.hist = hist && hist.weeks ? Object.keys(hist.weeks).map(Number).sort((a, b) => a - b) : [];
    publicarTiendas();
    S.status.venta = Object.keys(venta).map(Number).sort(); S.status.dev = Object.keys(dev).map(Number).sort(); S.status.fr = Object.keys(fr).map(Number).sort();
    S.status.fcst = fcstSnaps.map(s => s.requested); S.status.dss = dss && dss.requested; S.status.instock = instock && (instock.desde + ' a ' + instock.hasta);
    S.status.proc = proc;
    /* solicitudes guardadas */
    const sd = await sub(datos, 'solicitudes', true); S.solicitudes = [];
    for (const nm of (await jsonNames(sd)).slice(-30)) { const j = await readJSON(sd, nm); if (j) S.solicitudes.push(j); }
    await writeJSON(datos, 'parametros.json', S.params);
    analizar();
    log('Listo · ' + nuevos + ' archivo(s) nuevo(s)');
    if (nuevos) toast(nuevos + ' archivo(s) nuevo(s) procesado(s)');
  } catch (e) {
    console.error(e);
    if (carpetaVieja(e)) {
      log('✗ La carpeta del proyecto guardada ya no es válida (¿se cambió el disco o se movió la carpeta?).');
      toast('La carpeta guardada ya no es válida (cambio de disco o carpeta movida). Usa «Cambiar carpeta del proyecto» y elige de nuevo IA Analisis Desviaciones.', 9000);
    } else if (e && (e.name === 'InvalidStateError' || e.name === 'NotReadableError')) {
      log('✗ ' + e.message + ' — OneDrive lo estaba bajando o cambiando mientras se leía.');
      toast('Un archivo cambió mientras se leía (' + e.message.split(':')[0] + '). OneDrive lo está bajando: espera un momento y presiona «Reabrir carpetas».', 9000);
    } else { log('✗ Error: ' + e.message); toast('Error: ' + e.message, 6000); }
  }
  busy(false); render();
}
function stamp(iso) { const d = iso ? new Date(iso) : new Date(); return Core.ymd(d) + '_' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0'); }
function maestroWM() { try { return localStorage.getItem('rz.tiendasWM.maestro') ? JSON.parse(localStorage.getItem('rz.tiendasWM') || 'null') : null; } catch (e) { return null; } }
function aplicarMaestroWM(masters) {
  const W = maestroWM(); if (!W) return;
  masters.stores = masters.stores || {};
  for (const [s, t] of Object.entries(W)) masters.stores[s] = Object.assign({}, masters.stores[s] || {}, { s: +s, canal: t.canal || '', type: +t.tipo || null, formato: t.formato || '', nombre: t.nombre || '', gln: t.gln || '', estado: t.estado || '' });
}
async function importarHistoria(files) {
  const str = v => v == null ? '' : String(v).trim();
  const colIndex = hdr => { const m = {}; (hdr || []).forEach((c, i) => { const k = str(c); if (k && m[k] === undefined) m[k] = i; }); return m; };
  if (!S.dir) return toast('Conecta la carpeta del proyecto primero.');
  const datos = await sub(S.dir, '_datos', true);
  const hist = (await readJSON(datos, 'historia_dev.json')) || { v: 1, weeks: {}, items: {}, tiendas: {}, archivos: [] };
  let semanas = 0;
  for (const f of files) {
    busy(true, 'Leyendo ' + f.name + '… (puede tardar)');
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', dense: true, sheets: ['VT SEMANAL', 'DEV SEMANAL'] });
    const parte = { 'VT SEMANAL': 'pos', 'DEV SEMANAL': 'dev' };
    for (const [hoja, campo] of Object.entries(parte)) {
      const ws = wb.Sheets[hoja]; if (!ws) { log('⚠ ' + f.name + ': no tiene la pestaña ' + hoja); continue; }
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
      const h = rows.findIndex(r => r && r.includes('STR NBR') && r.includes('ITEM NBR'));
      if (h < 0) { log('⚠ ' + f.name + ' · ' + hoja + ': no encuentro STR NBR / ITEM NBR'); continue; }
      const c = colIndex(rows[h]); const wcols = rows[h].map((v, j) => [String(v || '').trim(), j]).filter(([v]) => /^\d{6}$/.test(v));
      const porSem = {};
      for (const r of rows.slice(h + 1)) {
        const st = +r[c['STR NBR']], it = +r[c['ITEM NBR']]; if (!st || !it) continue;
        if (!hist.items[it]) hist.items[it] = { clave: str(r[c['CLAVE']]).toUpperCase(), canal: /cedi|cross/i.test(str(r[c['CANAL']])) || +r[c['TYPE']] === 33 ? 'CEDI' : 'Directo' };
        if (!hist.tiendas[st] || !hist.tiendas[st].canal) hist.tiendas[st] = { name: str(r[c['STR NAME']]), formato: str(r[c['FORMATO']]), canal: /cedi|cross/i.test(str(r[c['CANAL']])) || +r[c['TYPE']] === 33 ? 'CrossDock' : 'Directo' };
        for (const [L, j] of wcols) { const v = +r[j]; if (v && isFinite(v)) (porSem[L] || (porSem[L] = [])).push([st, it, v]); }
      }
      for (const [L, lista] of Object.entries(porSem)) { const w = hist.weeks[L] || (hist.weeks[L] = {}); w[campo] = lista; }
    }
    hist.archivos = [...new Set((hist.archivos || []).concat(f.name))];
  }
  for (const L of Object.keys(hist.weeks)) if (!(hist.weeks[L].pos || []).length && !(hist.weeks[L].dev || []).length) delete hist.weeks[L];
  semanas = Object.keys(hist.weeks).length;
  hist.actualizado = new Date().toISOString();
  await writeJSON(datos, 'historia_dev.json', hist);
  busy(false);
  const ws = Object.keys(hist.weeks).map(Number).sort((a, b) => a - b);
  toast('Historia cargada: ' + semanas + ' semanas (' + ws[0] + ' a ' + ws[ws.length - 1] + ')', 6000);
  if (S.data) { S.data.hist = hist; S.status.hist = ws; DVC = null; }
  render();
}
async function saveParams(reload) {
  if (!S.dir) { toast('Conecta la carpeta del proyecto para guardar.'); return; }
  const datos = await sub(S.dir, '_datos', true); await writeJSON(datos, 'parametros.json', S.params);
  try { localStorage.setItem('ad_paramsDev', JSON.stringify({ devMeta: S.params.general.devMeta, devDiasObj: S.params.general.devDiasObj })); } catch (e) { }
  try { localStorage.setItem('rz.wm.devMeta', JSON.stringify(+S.params.general.devMeta)); } catch (e) { }
  if (reload) await actualizar(false); else { analizar(); render(); }
  toast('Parámetros guardados');
}

function vCarga() {
  const st = S.status, ov = S.params.fyOverrides;
  const card = (t, ok, v, s) => `<div class="card kpi ${ok ? '' : 'yel'}"><div class="l">${t}</div><div style="font-size:16px;font-weight:700;margin-top:8px">${v}</div><div class="s">${s}</div></div>`;
  const cmp = S.cmpFreq.filter(x => x.estado !== 'igual');
  const frEv = S.frWeek ? Object.entries(S.data.fr[S.frWeek].eventos) : [];
  return `
  <div class="between"><div><div class="eyebrow">Sábado: Venta, Devoluciones, Instock · Martes: Fill Rate · Miércoles: FCST</div><h1>Carga de datos</h1></div>
  <div class="chips">${S.dir ? `<span class="chip">${esc(S.dir.name)}</span>` : ''}${S.frDir ? `<span class="chip">${esc(S.frDir.name)}</span>` : ''}
  <button class="btn sec" data-act="connect">Carpeta del proyecto</button><button class="btn sec" data-act="connectFr">Carpeta Fill Rate</button>
  ${S.dir ? '<button class="btn" data-act="refresh">Actualizar</button><button class="btn ghost" data-act="reprocess">Reprocesar todo</button><button class="btn ghost" data-act="histImportar" title="Pestañas VT SEMANAL y DEV SEMANAL de DB_AAAA.xlsx">Importar historia (DB)</button>' : ''}</div></div>
  ${S.A ? `<div class="kpis">
   ${card('Venta semanal', st.venta && st.venta.length, st.venta && st.venta.length ? 'Semanas ' + st.venta.slice(-4).join(', ') : '—', (st.venta || []).length + ' semana(s) en historia · se necesitan 4 para el promedio completo')}
   ${card('Devoluciones', st.dev && st.dev.length, st.dev && st.dev.length ? 'Semanas ' + st.dev.slice(-4).join(', ') : '—', (st.dev || []).length + ' semana(s) guardadas')}
   ${card('FCST', st.fcst && st.fcst.length, st.fcst && st.fcst.length ? new Date(st.fcst[st.fcst.length - 1]).toLocaleString('es-GT') : '—', (st.fcst || []).length + ' copia(s) guardadas para medir sesgo')}
   ${card('RTL / DSS (inventario)', !!st.dss, st.dss ? new Date(st.dss).toLocaleString('es-GT') : '—', 'Se usa el más reciente')}
   ${card('Instock 35 días', !!st.instock, st.instock || '—', 'Respaldo mientras se junta la historia')}
   ${card('Fill Rate', st.fr && st.fr.length, st.fr && st.fr.length ? 'Semanas ' + st.fr.join(', ') : '—', 'Últimas 6 semanas desde la carpeta Por Combinacion')}
   ${card('Historia venta y devoluciones (DB)', st.hist && st.hist.length, st.hist && st.hist.length ? st.hist[0] + ' a ' + st.hist[st.hist.length - 1] : '—', (st.hist || []).length + ' semana(s) · <a data-act="histImportar" style="cursor:pointer;text-decoration:underline">Importar DB_AAAA.xlsx</a>')}
   ${card('Frecuencias', !!st.freq, st.freq ? esc(st.freq.name) : '—', st.freq ? 'Modificado ' + new Date(st.freq.date).toLocaleDateString('es-GT') : '')}
  </div>` : ''}
  <section class="card"><div class="pad"><h2>Bitácora de la última actualización</h2></div><pre class="log">${esc(S.log.join('\n') || 'Sin actividad.')}</pre></section>
  ${S.A ? `<div class="row">
   <section class="card" style="flex:1.3 1 480px;min-width:0"><div class="between pad" style="align-items:center"><h2>Frecuencias: archivo vs órdenes Walmart</h2><span class="small muted">Informativo · el archivo es el maestro</span></div>
   <div class="tw"><table><thead><tr><th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th><th>Archivo (+desfase)</th><th>Cancel date Walmart</th><th>Estado</th></tr></thead><tbody>
   ${cmp.map(x => `<tr>${tdS(x.s, x.nombre)}<td>${esc(x.archivo) || '—'}</td><td>${esc(x.walmart) || '—'}</td><td><span class="tag ${x.estado === '+1 día' ? 'gray' : 'amarillo'}">${esc(x.estado)}</span></td></tr>`).join('') || '<tr><td colspan="8" class="empty">Todo coincide.</td></tr>'}</tbody></table></div>
   <div class="pager muted">${S.cmpFreq.filter(x => x.estado === 'igual').length} tiendas coinciden · "+1 día": la orden cancela un día después de la visita (ajústalo en Parámetros › Tiendas)</div></section>
   <section class="card" style="flex:1 1 360px;min-width:0"><div class="pad"><h2>Tipos de orden en Fill Rate ${S.frWeek || ''}</h2><div class="small muted" style="margin-top:4px">Clasifícalos en Parámetros › Órdenes</div></div>
   <div class="tw"><table><thead><tr><th>PO Event</th><th>Clase</th><th class="r">Pedido</th><th class="r">Recibido</th><th class="r">FR</th></tr></thead><tbody>
   ${frEv.map(([ev, e]) => { const o = Object.values(e.t).reduce((a, x) => a + x.ord, 0), r = Object.values(e.t).reduce((a, x) => a + x.rec, 0); return `<tr><td>${esc(ev)}</td><td>${esc(Core.poClass(ev, S.params))}</td><td class="r">${fmt(o)}</td><td class="r">${fmt(r)}</td><td class="r">${pct(o ? r / o : null)}</td></tr>`; }).join('')}</tbody></table></div></section>
  </div>
  ${S.A.warnings.length ? `<section class="card pad"><h2>Avisos</h2><ul class="small">${S.A.warnings.slice(0, 30).map(w => `<li>${esc(w)}</li>`).join('')}</ul></section>` : ''}` : ''}`;
}
function getPath(o, p) { return p.split('.').reduce((a, k) => a == null ? a : a[k], o); }
function setPath(o, p, v) { const ks = p.split('.'); let a = o; ks.slice(0, -1).forEach(k => { if (a[k] == null) a[k] = {}; a = a[k]; }); a[ks[ks.length - 1]] = v; }
function vParam() {
  const P = S.params, G = P.general, t = S.paramTab;
  const inp = (p, extra) => `<input type="number" step="any" data-p="${p}" value="${esc(getPath(P, p))}" ${extra || ''} style="width:100%">`;
  const tabs = [['general', 'General'], ['items', 'Items'], ['tiendas', 'Tiendas'], ['eventos', 'Calendario y eventos'], ['ordenes', 'Órdenes'], ['vendor', 'Vendor'], ['excel', 'Formato Excel']];
  let body = '';
  if (t === 'general') body = `<div class="row"><section class="card pad" style="flex:1 1 420px"><h2 style="margin-bottom:14px">Objetivos por canal</h2>
   <div class="grid2"><span></span><span class="small muted">DIRECTAS</span><span class="small muted">CEDI</span>
   <span>Fill rate objetivo (%)</span>${inp('general.frObj.37')}${inp('general.frObj.33')}
   <span>Días de inventario objetivo</span>${inp('general.diasInv.37')}${inp('general.diasInv.33')}
   <span>Lead time (días)</span>${inp('general.leadTime.37')}${inp('general.leadTime.33')}
   <span>Días de seguridad en OC manual</span>${inp('general.diasSeguridad.37')}${inp('general.diasSeguridad.33')}</div></section>
   <section class="card pad" style="flex:1 1 420px"><h2 style="margin-bottom:14px">Reglas de alerta</h2><div class="grid1">
   <span>Semanas desviadas (de las últimas 4) para sesgo</span>${inp('general.sesgoSemanas')}
   <span>Desviación mínima (%)</span>${inp('general.desvMinPct')}
   <span>Y al menos (unidades/semana)</span>${inp('general.desvMinU')}
   <span>Días proyectados después de la próxima entrega</span>${inp('general.horizonteRojo')}
   <span>Devolución alta (% de la venta)</span>${inp('general.devAltaPct')}
   <span>Meta de devolución (% de la venta)</span>${inp('general.devMeta')}
   <span>Días objetivo de envío con devolución alta (Entregas a CEDI)</span>${inp('general.devDiasObj')}
   <span>Fill rate bajo: puntos bajo el objetivo</span>${inp('general.frBajoPts')}
   <span>Vida útil por defecto (días)</span>${inp('general.vidaUtil')}
   <span>Cancel date CEDI: días desde hoy</span>${inp('general.cancelCedi')}
   <span>Seguimiento OC: días de tolerancia después del cancel solicitado</span>${inp('general.seguimientoDias')}
   <span>OC Walmart: % arriba o abajo de la venta del ciclo para marcarla</span>${inp('general.ocTolPct')}</div></section></div>`;
  if (t === 'items') { const nbr = S.itemsFuente === 'nbr'; const it = Object.values(P.items).filter(x => !nbr || x.itemD || x.itemC).sort((a, b) => a.clave.localeCompare(b.clave));
    body = `<section class="card"><div class="between pad" style="align-items:center"><h2>Items</h2>${nbr ? '<span class="small muted">Claves, items, descripción y activo vienen de la tabla única <b>Item NBR</b> (Centro → Documentos → Items Walmart). Aquí solo se editan los datos propios de Desviaciones.</span>' : '<button class="btn ghost" data-act="addItem">Agregar item</button>'}</div><div class="tw"><table><thead><tr><th>Clave</th><th>Descripción</th><th>CID</th><th>Item Directo</th><th>Item CD</th><th>Vendor CD</th><th>Código OC Directa</th><th>Descripción OC Directa</th><th>Vida útil</th><th>VNPK</th><th>Activo</th><th></th></tr></thead><tbody>
    ${it.map(x => { const b = 'items.' + x.clave + '.'; const ti = (f, w) => `<input type="text" data-p="${b + f}" data-txt="1" value="${esc(x[f] == null ? '' : x[f])}" style="width:${w}px">`; const nu = (f, w) => `<input type="number" data-p="${b + f}" value="${esc(x[f] == null ? '' : x[f])}" style="width:${w}px">`;
      const fijo = (f) => `<span>${esc(x[f] == null ? '—' : x[f])}</span>`;
      if (nbr) return `<tr><td><b>${esc(x.clave)}</b></td><td>${fijo('desc')}</td><td>${fijo('cid')}</td><td>${fijo('itemD')}</td><td>${fijo('itemC')}</td><td><select data-p="${b}seqC"><option value="">—</option><option value="1" ${x.seqC == 1 ? 'selected' : ''}>811</option><option value="2" ${x.seqC == 2 ? 'selected' : ''}>812</option></select></td><td>${ti('codigoOC', 70)}</td><td>${ti('descOC', 240)}</td><td>${nu('vida', 60)}</td><td>${nu('vnpk', 50)}</td><td>${x.activo !== false ? 'Sí' : 'No'}</td><td></td></tr>`;
      return `<tr><td><b>${esc(x.clave)}</b></td><td>${ti('desc', 240)}</td><td>${nu('cid', 100)}</td><td>${nu('itemD', 100)}</td><td>${nu('itemC', 100)}</td><td><select data-p="${b}seqC"><option value="">—</option><option value="1" ${x.seqC == 1 ? 'selected' : ''}>811</option><option value="2" ${x.seqC == 2 ? 'selected' : ''}>812</option></select></td><td>${ti('codigoOC', 70)}</td><td>${ti('descOC', 240)}</td><td>${nu('vida', 60)}</td><td>${nu('vnpk', 50)}</td><td><input type="checkbox" data-p="${b}activo" ${x.activo !== false ? 'checked' : ''} aria-label="Activo ${esc(x.clave)}"></td><td><a data-act="delItem" data-k="${esc(x.clave)}">Eliminar</a></td></tr>`; }).join('')}</tbody></table></div>
    <div class="pager muted">Vendor CD vacío = se toma de Retail Link. Vida útil vacía = ${G.vidaUtil} días.</div></section>`; }
  if (t === 'tiendas') { const fq = S.data ? S.data.masters.freq : {}, sm = S.data ? S.data.masters.stores : {};
    const ids = Array.from(new Set([...Object.keys(sm), ...Object.keys(fq)])).map(Number).sort((a, b) => a - b);
    body = `<section class="card"><div class="between pad" style="align-items:center"><h2>Tiendas</h2><span class="small muted">Los días de entrega vienen del archivo de Frecuencias (maestro). Aquí ajustas STR TYPE, desfase y estado.</span></div><div class="tw"><table><thead><tr><th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th><th>STR TYPE (Data Item)</th><th>STR TYPE vigente</th><th>Desde</th><th>Vendedor</th><th>Días de entrega</th><th>Cancel + días</th><th>Estado</th></tr></thead><tbody>
    ${ids.map(s => { const m = sm[s] || {}, f = fq[s] || {}, o = P.stores[s] || {}, b = 'stores.' + s + '.';
      return `<tr>${tdS(s, f.nombre || m.nombre || '')}<td>${m.type || '—'}</td><td><select data-p="${b}type"><option value="">igual</option><option value="37" ${o.type == 37 ? 'selected' : ''}>37 Directa</option><option value="33" ${o.type == 33 ? 'selected' : ''}>33 CEDI</option></select></td><td><input type="date" data-p="${b}vigencia" data-txt="1" value="${esc(o.vigencia || '')}" aria-label="Vigencia ${s}"></td><td>${esc(f.vendedor || '')}</td><td>${f.dias ? f.dias.map((v, d) => v ? Core.DIA[d] : null).filter(Boolean).join(' · ') : '—'}</td><td><input type="number" min="0" max="3" data-p="${b}offset" value="${esc(o.offset || 0)}" style="width:60px" aria-label="Desfase ${s}"></td><td><select data-p="${b}estado" data-txt="1"><option ${!o.estado || o.estado === 'Activa' ? 'selected' : ''}>Activa</option><option ${o.estado === 'Inactiva' ? 'selected' : ''}>Inactiva</option></select></td></tr>`; }).join('')}</tbody></table></div></section>`; }
  if (t === 'eventos') { const y = Core.weekInfo(new Date(), P.fyOverrides).fy;
    body = `<div class="row"><section class="card pad" style="flex:1 1 360px"><h2 style="margin-bottom:6px">Inicio de semana 1 por año</h2><div class="small muted" style="margin-bottom:12px">Regla: último sábado en o antes del 1 de febrero. Cámbialo solo si Walmart define otra fecha.</div>
    <div class="grid1">${[y, y + 1, y + 2].map(a => `<span>Año ${a} · regla ${Core.ymd(Core.fyStart(a, {}))}</span><input type="date" data-p="fyOverrides.${a}" data-txt="1" value="${esc(P.fyOverrides[a] || '')}" aria-label="Inicio ${a}">`).join('')}</div></section>
    <section class="card" style="flex:2 1 560px"><div class="between pad" style="align-items:center"><h2>Eventos de temporada</h2><button class="btn ghost" data-act="addEv">Agregar evento</button></div><div class="tw"><table><thead><tr><th>Nombre</th><th>Tipo</th><th>Mes</th><th>Día</th><th class="r">Aumento %</th><th>Activo</th><th></th></tr></thead><tbody>
    ${P.eventos.map((e, i) => { const b = 'eventos.' + i + '.'; const fix = e.tipo !== 'fecha'; return `<tr><td><input type="text" data-p="${b}nombre" data-txt="1" value="${esc(e.nombre)}"></td><td>${fix ? (e.tipo === 'cuaresma' ? 'Cuaresma (auto)' : 'Semana Santa (auto)') : 'Fecha fija'}</td><td>${fix ? '—' : `<input type="number" min="1" max="12" data-p="${b}mes" value="${e.mes}" style="width:60px">`}</td><td>${fix ? '—' : `<input type="number" min="1" max="31" data-p="${b}dia" value="${e.dia}" style="width:60px">`}</td><td class="r"><input type="number" data-p="${b}pct" value="${e.pct}" style="width:70px"></td><td><input type="checkbox" data-p="${b}activo" ${e.activo !== false ? 'checked' : ''} aria-label="Activo ${esc(e.nombre)}"></td><td>${fix ? '' : `<a data-act="delEv" data-i="${i}">Eliminar</a>`}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="pager muted">El aumento se aplica a la demanda estimada de la semana que contiene la fecha. Los % iniciales son provisionales.</div></section></div>`; }
  if (t === 'ordenes') { const seen = new Set(Object.keys(P.poEvents)); if (S.data) for (const L in S.data.fr) Object.keys(S.data.fr[L].eventos).forEach(e => seen.add(e));
    body = `<section class="card" style="max-width:720px"><div class="pad"><h2>Clasificación de PO Events</h2><div class="small muted" style="margin-top:4px">TDMANUAL43 = tus OC manuales solicitadas desde la app. Si una solicitud futura llega con otro número, márcalo aquí como "Manual solicitada".</div></div><div class="tw"><table><thead><tr><th>PO Event</th><th>Clase</th></tr></thead><tbody>
    ${Array.from(seen).sort().map(ev => `<tr><td>${esc(ev)}</td><td><select data-p="poEvents.${esc(ev)}" data-txt="1">${[['auto', 'Automática'], ['manualWalmart', 'Manual Walmart'], ['manualPropia', 'Manual solicitada'], ['otra', 'Otra (no cuenta)']].map(([v, n]) => `<option value="${v}" ${Core.poClass(ev, P) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div></section>`; }
  if (t === 'vendor') body = `<section class="card pad" style="max-width:640px"><h2 style="margin-bottom:14px">Datos del proveedor en los formatos</h2><div class="grid1" style="grid-template-columns:1fr 260px">
   <span>VNDL1 (Directas)</span><input type="text" data-p="vendor.vndl1" data-txt="1" value="${esc(P.vendor.vndl1)}">
   <span>Nombre en formato Directas</span><input type="text" data-p="vendor.nombreDirecta" data-txt="1" value="${esc(P.vendor.nombreDirecta)}">
   <span>Nombre en formato CEDI</span><input type="text" data-p="vendor.nombreCedi" data-txt="1" value="${esc(P.vendor.nombreCedi)}">
   <span>Base del vendor de 9 dígitos (+ secuencia)</span><input type="text" data-p="vendor.base9" data-txt="1" value="${esc(P.vendor.base9)}"></div>
   <h2 style="margin:22px 0 14px">Sugerido de ajuste de FCST (formato Walmart)</h2><div class="grid1" style="grid-template-columns:1fr 260px">
   <span>Resurtidor de Walmart (columna Resurtidor)</span><input type="text" data-p="vendor.resurtidor" data-txt="1" value="${esc(P.vendor.resurtidor || '')}">
   <span>Tipo de cambio (Q por US$) para Costo US$</span><input type="number" step="any" data-p="vendor.tipoCambio" value="${esc(P.vendor.tipoCambio || 7.7)}">
   <span>Tope de baja por semana (%)</span><input type="number" step="any" data-p="vendor.topeNegativo" value="${esc(P.vendor.topeNegativo || 20)}">
   <span>Depto (columna DEPTO del cálculo)</span><input type="text" data-p="vendor.depto" data-txt="1" value="${esc(P.vendor.depto || '')}">
   <span>Categoría (columna CATEGORIA del cálculo)</span><input type="text" data-p="vendor.categoria" data-txt="1" value="${esc(P.vendor.categoria || '')}"></div>
   <div class="small muted" style="margin-top:10px">Se llena el libro Sugerido_de_ajuste_GT.xlsx que esté en la carpeta Ajuste FCST, sin cambiarle formato. Costo = costo de la OC de Walmart más reciente del item (Documentos); si no hay, precio del crudo semanal de bodega sin IVA. UXE = VNPK del RTL.</div></section>`;
  if (t === 'excel') { const F = P.formato, col = (k, l) => `<span>${l}</span><input type="color" data-p="formato.${k}" data-txt="1" data-hex="1" value="#${esc(F[k])}" style="width:100%;height:36px;padding:2px">`;
    body = `<div class="row"><section class="card pad" style="flex:1 1 360px;max-width:520px"><h2 style="margin-bottom:6px">Formato de los reportes de Excel</h2><div class="small muted" style="margin-bottom:14px">Se aplica a OC Directas, OC CEDI y Ajuste FCST. Basado en tu primera solicitud de OC manual.</div>
    <div class="grid1" style="grid-template-columns:1fr 160px"><span>Fuente</span><input type="text" data-p="formato.font" data-txt="1" value="${esc(F.font)}">
    <span>Tamaño</span><input type="number" data-p="formato.size" value="${esc(F.size)}">
    ${col('header', 'Color del encabezado')}${col('headerFont', 'Letra del encabezado')}${col('band', 'Color de filas alternas')}</div></section>
    <section class="card pad" style="flex:1 1 360px"><h2 style="margin-bottom:12px">Vista previa</h2>
    <table style="font-family:${esc(F.font)},sans-serif;border-top:2px solid #000;border-bottom:2px solid #000;width:auto"><tr>${['TIENDA', 'NOMBRE', 'CLAVE', 'OC'].map(h => `<th style="background:#${esc(F.header)};color:#${esc(F.headerFont)};font-size:13px;text-transform:none;letter-spacing:0;border-bottom:2px solid #000">${h}</th>`).join('')}</tr>
    ${[[21, 'PAIZ VISTA HERMOSA', 'S26 CD', 3], [37, 'DF COATEPEQUE', '6PC4 CD', 3], [92, 'DF ESCUINTLA', '5HM4 CD', 15], ['Total', '', '', 21]].map((r, i) => `<tr>${r.map(v => `<td style="background:${i % 2 === 0 ? '#' + esc(F.band) : '#fff'};color:#000;border-bottom:none">${v}</td>`).join('')}</tr>`).join('')}</table></section></div>`; }
  return `<div class="between"><h1>Parámetros</h1><div class="chips"><span class="small muted">${S.dir ? 'Se guardan en _datos\\parametros.json' : 'Conecta la carpeta para guardar'}</span><button class="btn" data-act="saveParams">Guardar y recalcular</button></div></div>
  <div class="tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" aria-selected="${k === t}" class="${k === t ? 'on' : ''}" data-ptab="${k}">${n}</button>`).join('')}</div>${body}`;
}

  return { actualizar, connectProject, connectFr, reopen, importarHistoria, saveParams, vCarga, vParam, setPath, idb, verify };
};
