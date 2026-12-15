/* Walmart Análisis · Desviaciones: OC Manuales, Ajuste FCST y OC Walmart.
   GENERADO desde Desviaciones (src/index.src.html) con /home/claude/gen/gen_desv_oc.py: es su mismo código
   (cálculo, formatos de Excel de Walmart, carpetas del proyecto), con las columnas estándar de tiendas.
   Se carga dentro de desv.js, que le da S (estado), filtered, filterBar, fdate, wkTxt, esc, fmt, pct y api. */
window.DesvOC = function (ctx) {
  'use strict';
  const { S, api, esc, fmt, pct, fdate, wkTxt, filtered, filterBar, canalDe, render, toast, busy, preciosWM } = ctx;
  const Core = window.Core;
  const saveDraft = () => { try { localStorage.setItem('ad_borrador', JSON.stringify({ ocEdits: S.ocEdits, ocExtra: S.ocExtra, fcEdits: S.fcEdits })); } catch (e) { } };
  const stamp = (iso) => { const d = iso ? new Date(iso) : new Date(); return Core.ymd(d) + '_' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0'); };
  const leerArchivo = async (fh) => ({ d: await (await fh.getFile()).text() });
  const canalCombo = (c) => canalDe(c);
  const tdT = (c, nombre) => `<td>${c.s}</td><td>${esc(c.formato || api.tienda(c.s).formato || '')}</td><td>${esc(nombre || c.name || '')}</td><td>${esc(canalDe(c))}</td>`;
  const tdS = (s, nombre) => { const t = api.tienda(s); return `<td>${s}</td><td>${esc(t.formato || '')}</td><td>${esc(nombre || t.nombre || '')}</td><td>${esc(t.canal || '')}</td>`; };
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
/* Escribe reintentando (OneDrive puede estar sincronizando); si el archivo sigue ocupado (abierto en Excel),
   lo guarda con la hora al final del nombre. Devuelve el nombre usado. */
async function writeFileSeguro(dir, path, data) {
  for (let k = 0; k < 3; k++) { try { await writeFile(dir, path, data); return path.split('/').pop(); } catch (e) { await new Promise(r => setTimeout(r, 500 * (k + 1))); } }
  const h = new Date(), alt = path.replace(/\.xlsx$/i, ' ' + String(h.getHours()).padStart(2, '0') + 'h' + String(h.getMinutes()).padStart(2, '0') + '.xlsx');
  await writeFile(dir, alt, data); return alt.split('/').pop();
}
const writeJSON = (dir, path, obj) => writeFile(dir, path, JSON.stringify(obj));
async function entries(dir) { const out = []; if (!dir) return out; for await (const [n, h] of dir.entries()) out.push([n, h]); return out; }
async function xlsxFiles(dir) { return (await entries(dir)).filter(([n, h]) => h.kind === 'file' && /\.xls[xm]?$/i.test(n) && !n.startsWith('~$')).map(x => x[1]); }
async function jsonNames(dir) { return (await entries(dir)).filter(([n, h]) => h.kind === 'file' && n.endsWith('.json')).map(x => x[0]).sort(); }
function ocLines() {
  const A = S.A, out = [];
  const add = (c, extra) => {
    const e = S.ocEdits[c.key] || {};
    const incl = extra ? true : e.incl !== false;
    const qty = e.qty != null ? e.qty : (c.ocQty || Math.max(c.vnpk || 1, Math.ceil(c.demD * 3)));
    const cancel = c.st === 33 ? S.ocCediDate : (e.cancel || c.ocCancel || c.ocDate);
    const tab = c.st === 33 ? '33-' + (c.seq || 1) : '37';
    out.push({ c, incl, qty, cancel, tab, extra: !!extra });
  };
  for (const c of A.combos) if (c.estado === 'rojo') add(c, false);
  for (const x of S.ocExtra) { const c = A.combos.find(k => k.key === x.key) || (x.tab ? manCombo(x.key, x.tab) : null); if (c && c.estado !== 'rojo') add(c, true); }
  return out.sort((a, b) => a.c.s - b.c.s || String(a.c.item).localeCompare(String(b.c.item)));
}
/* Captura manual por vendor: eliges la tienda y escribes la cantidad de cada item de ese vendor; se suma a la
   OC del formato (las combinaciones que no estaban quedan «Agregada manualmente») y sale en el mismo Excel. */
const tabDe = c => (c.st === 33 ? '33-' + (c.seq || 1) : '37');
/* Tiendas que todavía no salen en el DSS (p. ej. recién abiertas): se toman del maestro de tiendas, con los
   items del vendor del maestro de items, para poder capturarles la OC a mano. */
const maestroT = () => { try { return JSON.parse(localStorage.getItem('rz.tiendasWM') || '{}') || {}; } catch (e) { return {}; } };
/* Panisa 1 o 2 de cada clave: la del maestro de items o, si no está, la que más usan las demás tiendas CEDI. */
function seqClave(it) {
  if (it.seqC) return String(it.seqC);
  const n = { 1: 0, 2: 0 }; S.A.combos.forEach(c => { if (c.st === 33 && c.clave === it.clave && n[c.seq] != null) n[c.seq]++; });
  return n[2] > n[1] ? '2' : '1';
}
const itemsVendor = tab => Object.values((S.data && S.data.masters.items) || {}).filter(it => it.activo !== false && (tab === '37' ? it.itemD : (it.itemC && seqClave(it) === tab.slice(-1))));
function manCombo(key, tab) {
  const [s, clave] = key.split('|'), it = ((S.data && S.data.masters.items) || {})[clave]; if (!it) return null;
  const t = maestroT()[s] || api.tienda(+s) || {}, cd = tab !== '37';
  return { key, s: +s, clave, item: cd ? it.itemC : it.itemD, st: cd ? 33 : 37, seq: cd ? +tab.slice(-1) : 0, canal: cd ? 'CEDI' : 'Directa',
    name: t.nombre || '', dssName: t.nombre || '', formato: t.formato || '', desc: it.desc, descOC: it.descOC || it.desc, codigoOC: it.codigoOC, vnpk: it.vnpk || 1,
    estado: 'manual', motivo: 'Tienda sin DSS: captura manual', lostPost: 0, demD: 0, ocQty: null, ocCancel: null, ocDate: null, synth: true };
}
function manTiendas(tab) {
  const m = new Map(); for (const c of S.A.combos) if (tabDe(c) === tab && !m.has(c.s)) m.set(c.s, { s: c.s, name: c.name, dssName: c.dssName, formato: c.formato, ocCancel: c.ocCancel, ocDate: c.ocDate });
  const quiere = tab === '37' ? /direct/i : /cross|cedi/i;
  Object.entries(maestroT()).forEach(([s, t]) => { if (!t || /inactiv/i.test(t.estado || '') || m.has(+s)) return;
    if (quiere.test(t.canal || '') || (tab === '37' ? +t.tipo === 37 : +t.tipo === 33)) m.set(+s, { s: +s, name: t.nombre || '', dssName: t.nombre || '', formato: t.formato || '', nuevo: true }); });
  return [...m.values()].sort((a, b) => a.s - b.s);
}
function combosTienda(s, tab) {
  const ya = S.A.combos.filter(c => c.s === s && tabDe(c) === tab);
  if (ya.length) return ya;
  return itemsVendor(tab).map(it => manCombo(s + '|' + it.clave, tab)).filter(Boolean);
}
function vManual(tab, lines) {
  const M = S.ocMan || (S.ocMan = {}), s = M[tab] || '';
  const ts = manTiendas(tab), t = ts.find(c => String(c.s) === String(s));
  const its = t ? combosTienda(t.s, tab).sort((a, b) => String(a.clave).localeCompare(String(b.clave), 'es', { numeric: true })) : [];
  const enOC = new Map(lines.filter(l => l.tab === tab && l.incl).map(l => [l.c.key, l.qty]));
  const nom = c => tab === '37' ? c.name : (c.dssName || c.name);
  return `<section class="card"><div class="between pad" style="align-items:center;flex-wrap:wrap;gap:10px"><div><h2>Captura manual · ${tab === '37' ? 'Directas 810' : 'CEDI 81' + tab.slice(-1)}</h2><div class="small muted" style="margin-top:4px">Escoge la tienda, escribe las cantidades de los items de este vendor y pulsa «Agregar a la OC». Enter baja al siguiente item.</div></div>
   <div class="chips"><label class="small muted">Tienda <input list="ocManL" data-ocman-t="${tab}" value="${esc(s)}" placeholder="Número" style="width:110px;margin-left:6px" inputmode="numeric" aria-label="Tienda"></label>
   <datalist id="ocManL">${ts.map(c => `<option value="${c.s}">${c.s} · ${esc(Core.formatoOC ? Core.formatoOC(c.formato) : c.formato)} · ${esc(nom(c))}</option>`).join('')}</datalist>
   ${tab === '37' && t ? `<label class="small muted">Cancel date <input type="date" data-ocman-cancel value="${esc(M.cancel || t.ocCancel || t.ocDate || '')}" style="margin-left:6px"></label>` : ''}
   ${t ? `<button class="btn" data-act="ocManAdd">Agregar a la OC</button>` : ''}<button class="btn ghost" data-act="ocSoloMan" title="Desmarca las líneas sugeridas de este formato y deja sólo las agregadas a mano">Dejar sólo lo manual</button></div></div>
   ${s && !t ? `<div class="pad small" style="color:var(--bad)">La tienda ${esc(s)} no tiene items de este vendor.</div>` : ''}
   ${t ? `<div class="pad small muted" style="padding-top:0"><b style="color:var(--tx)">${t.s} · ${esc(nom(t))}</b> · ${esc(t.formato || '')} · ${its.length} items${t.nuevo ? ' · <span style="color:var(--warn)">todavía no sale en el DSS: items del maestro de este vendor</span>' : ''}</div>
   <div class="tw"><table><thead><tr><th>Item Nbr</th><th>Clave</th>${tab === '37' ? '<th>Código</th>' : ''}<th>Descripción</th><th class="r">En la OC</th><th class="r">Cantidad</th></tr></thead><tbody>
   ${its.map(c => `<tr><td>${c.item}</td><td>${esc(c.clave)}${tab === '37' ? '' : ' CD'}</td>${tab === '37' ? `<td>${esc(c.codigoOC)}</td>` : ''}<td class="desc">${esc(tab === '37' ? c.descOC : c.desc)}</td><td class="r muted">${enOC.has(c.key) ? fmt(enOC.get(c.key)) : ''}</td><td class="r"><input class="num" type="number" min="0" data-ocman-q="${esc(c.key)}" value="${enOC.has(c.key) ? enOC.get(c.key) : ''}" aria-label="Cantidad ${esc(c.clave)}"></td></tr>`).join('')}
   </tbody></table></div>` : ''}</section>`;
}
function vOC() {
  const lines = ocLines(), tab = S.ocTab;
  const tl = lines.filter(l => l.tab === tab), act = tl.filter(l => l.incl);
  const tabs = [['37', 'Directas · 810'], ['33-1', 'CEDI · 811'], ['33-2', 'CEDI · 812']];
  const V = S.params.vendor;
  const head = tab === '37'
    ? '<th></th><th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th><th>Item Nbr</th><th>Clave</th><th>Código</th><th>Descripción</th><th class="r">OC sugerido</th><th>Cancel date</th><th class="r">U. en riesgo</th><th>Motivo</th>'
    : '<th></th><th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th><th>Item Nbr</th><th>Clave</th><th>Descripción</th><th class="r">OC</th><th class="r">U. en riesgo</th><th>Motivo</th>';
  const row = l => { const c = l.c, k = esc(c.key);
    const chk = `<td><input type="checkbox" data-oc-incl="${k}" ${l.incl ? 'checked' : ''} aria-label="Incluir ${c.s} ${esc(c.clave)}"></td>`;
    const q = `<td class="r"><input class="num" type="number" min="0" data-oc-qty="${k}" value="${l.qty}" aria-label="Cantidad ${c.s} ${esc(c.clave)}"></td>`;
    const mot = `<td class="small muted">${l.extra ? 'Agregada manualmente' : esc(c.motivo)}</td>`;
    const risk = `<td class="r">${fmt(c.lostPost)}</td>`;
    return tab === '37'
      ? `<tr style="${l.incl ? '' : 'opacity:.45'}">${chk}${tdT(c)}<td>${c.item}</td><td>${esc(c.clave)}</td><td>${esc(c.codigoOC)}</td><td class="desc" title="${esc(c.descOC)}">${esc(c.descOC)}</td>${q}<td><input type="date" data-oc-cancel="${k}" value="${l.cancel || ''}" aria-label="Cancel date ${c.s}"></td>${risk}${mot}</tr>`
      : `<tr style="${l.incl ? '' : 'opacity:.45'}">${chk}${tdT(c, c.dssName)}<td>${c.item}</td><td>${esc(c.clave)} CD</td><td class="desc" title="${esc(c.desc)}">${esc(c.desc)}</td>${q}${risk}${mot}</tr>`;
  };
  const tr = S.track.slice().reverse();
  return `
  <div class="between"><div><div class="eyebrow">Inventario al ${fdate(S.A.t0)} · proyección de ${S.params.general.horizonteRojo} días después de la próxima entrega</div><h1>OC Manuales de refuerzo</h1></div>
  <div class="chips"><button class="btn ghost" data-act="ocReset">Restablecer sugerencias</button><button class="btn" data-act="ocExport">Exportar ${tabs.find(t => t[0] === tab)[1]}</button></div></div>
  <div class="tabs" role="tablist">${tabs.map(([t, n]) => `<button role="tab" aria-selected="${t === tab}" class="${t === tab ? 'on' : ''}" data-octab="${t}">${n} <span class="small muted">${lines.filter(l => l.tab === t && l.incl).length} líneas</span></button>`).join('')}</div>
  <div class="kpis">
   <div class="card kpi"><div class="l">Tiendas</div><div class="v">${new Set(act.map(l => l.c.s)).size}</div></div>
   <div class="card kpi"><div class="l">Unidades</div><div class="v">${fmt(act.reduce((a, l) => a + (+l.qty || 0), 0))}</div></div>
   <div class="card kpi"><div class="l">Venta en riesgo cubierta</div><div class="v">${fmt(act.reduce((a, l) => a + l.c.lostPost, 0))} u</div></div>
   <div class="card kpi"><div class="l">Cancel date</div>${tab === '37' ? '<div style="font-size:15px;font-weight:600;margin-top:8px">Según frecuencia de cada tienda</div>' : `<input type="date" data-act="cediDate" value="${S.ocCediDate}" style="margin-top:8px" aria-label="Cancel date CEDI">`}</div>
  </div>
  ${vManual(tab, lines)}
  <section class="card"><div class="between pad" style="align-items:center"><h2>${tab === '37' ? 'Formato Directas · una sola tabla ordenada por tienda' : 'Formato CEDI · PANISA ' + tab.slice(-1)}</h2>
  <span class="small muted">${tab === '37' ? 'Al exportar se agregan VNDL1 ' + V.vndl1 + ', vendor y TYPE 37 DIRECTO' : 'Al exportar se agregan vendor ' + V.base9 + tab.slice(-1) + ', secuencia 81' + tab.slice(-1) + ' y order type 73'} · desmarca lo que no quieras enviar</span></div>
  <div class="tw"><table><thead><tr>${head}</tr></thead><tbody>${tl.map(row).join('') || `<tr><td colspan="14" class="empty">Sin líneas sugeridas para este formato.</td></tr>`}</tbody></table></div>
  <div class="pager"><span class="muted">${act.length} de ${tl.length} líneas incluidas · para agregar una combinación, ábrela en Detalle</span><b>Total ${fmt(act.reduce((a, l) => a + (+l.qty || 0), 0))} u</b></div></section>
  <section class="card"><div class="pad"><h2>Seguimiento de solicitudes anteriores</h2><div class="small muted" style="margin-top:4px">Se compara con las órdenes "Manual solicitada" del Fill Rate (TDMANUAL43). Si Walmart dividió la OC en varias PO o cancel dates, se suman todas. Clic en una solicitud para ver el detalle. Se actualiza con el Fill Rate de cada martes.</div></div>
  <div class="tw"><table><thead><tr><th>Solicitud</th><th>Formato</th><th class="r">Líneas</th><th class="r">Solicitado</th><th class="r">Encontradas</th><th class="r">Divididas</th><th class="r">Pedido Walmart</th><th class="r">Recibido</th><th>Cumplimiento</th><th>Archivo</th></tr></thead>
  <tbody>${tr.map(t => { const open = S.trackOpen === t.fecha + t.formato; return `<tr class="click" data-track="${esc(t.fecha + t.formato)}" tabindex="0"><td>${open ? '▾' : '▸'} ${esc(RZFmt.dia(t.fecha))}</td><td>${esc(t.formato)}</td><td class="r">${t.lines.length}</td><td class="r">${fmt(t.solicitado)}</td><td class="r">${t.encontradas} de ${t.lines.length}</td><td class="r">${t.divididas || '—'}</td><td class="r">${t.encontradas ? fmt(t.pedido) : '—'}</td><td class="r">${t.encontradas ? fmt(t.recibido) : '—'}</td><td>${t.encontradas ? `<span class="tag ${t.pct >= .95 ? 'verde' : t.pct >= .8 ? 'amarillo' : 'rojo'}">${pct(t.pct)}</span>` : '<span class="tag gray">Pendiente</span>'}</td><td class="small">${esc(t.archivo)}</td></tr>` + (open ? `<tr><td colspan="10" style="background:var(--s2);padding:0"><div class="tw"><table><thead><tr><th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th><th>Item Nbr</th><th>Clave</th><th class="r">Solicitado</th><th>Cancel solicitado</th><th>PO Walmart · cancel date</th><th class="r">Pedido</th><th class="r">Recibido</th><th>Estado</th></tr></thead><tbody>${t.det.map(d => { const c = S.A && S.A.combos.find(x => x.s === d.s && x.item === d.i); const st = !d.pos.length ? '<span class="tag gray">Sin PO aún</span>' : d.rec >= d.qty * .95 ? '<span class="tag verde">✓ Completa</span>' : d.rec > 0 ? '<span class="tag amarillo">▲ Parcial</span>' : '<span class="tag rojo">● Sin recibir</span>'; return `<tr>${tdS(d.s, c ? c.name : '')}<td>${d.i}</td><td>${esc(d.clave || '')}</td><td class="r">${fmt(d.qty)}</td><td>${fdate(d.cancel)}</td><td class="small">${d.pos.map(p => esc(p.po) + ' · ' + fdate(p.ca) + ' (' + fmt(p.ord) + ')').join('<br>') || '—'}</td><td class="r">${d.pos.length ? fmt(d.ord) : '—'}</td><td class="r">${d.pos.length ? fmt(d.rec) : '—'}</td><td>${st}</td></tr>`; }).join('')}</tbody></table></div></td></tr>` : ''); }).join('') || '<tr><td colspan="10" class="empty">Aún no hay solicitudes exportadas.</td></tr>'}</tbody></table></div></section>`;
}
/* ---------- Excel con el formato de la casa (Parámetros › Formato Excel) ---------- */
function utcDate(s) { const d = Core.parseISO(s); return d ? new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) : null; }
async function styledXlsx(sheetName, header, rows, opt) {
  opt = opt || {};
  const F = S.params.formato, hex = v => 'FF' + String(v || '000000').replace('#', '').toUpperCase();
  const wb = new ExcelJS.Workbook(); wb.creator = 'Análisis Desviaciones';
  const ws = wb.addWorksheet(String(sheetName).slice(0, 31));
  ws.addRow(header); rows.forEach(r => ws.addRow(r));
  const tc = opt.totalCol;
  if (tc != null) {
    const L = ws.getColumn(tc + 1).letter, t = new Array(header.length).fill(null);
    t[0] = 'Total'; t[tc] = { formula: 'SUM(' + L + '2:' + L + (rows.length + 1) + ')', result: rows.reduce((a, r) => a + (+r[tc] || 0), 0) };
    ws.addRow(t);
  }
  const last = ws.rowCount, med = { style: 'medium', color: { argb: 'FF000000' } };
  for (let i = 1; i <= last; i++) {
    const row = ws.getRow(i); row.height = i === 1 ? 16.5 : 15.75;
    for (let c = 1; c <= header.length; c++) {
      const cell = row.getCell(c);
      cell.font = { name: F.font, size: +F.size || 12, bold: i === 1, color: { argb: i === 1 ? hex(F.headerFont) : 'FF000000' } };
      if (i === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hex(F.header) } };
      else if (i % 2 === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hex(F.band) } };
      const b = {}; if (i <= 2) b.top = med; if (i === last) b.bottom = med; cell.border = b;
    }
  }
  (opt.dateCols || []).forEach(ci => { ws.getColumn(ci + 1).numFmt = 'mm/dd/yyyy'; });
  header.forEach((h, i) => {
    let w = String(h).length + 3;
    for (const r of rows.slice(0, 400)) { const v = r[i]; const l = v instanceof Date ? 11 : String(v == null ? '' : v).length + 2; if (l > w) w = l; }
    ws.getColumn(i + 1).width = Math.min(48, w * (+F.size || 12) / 11);
  });
  return await wb.xlsx.writeBuffer();
}
const mdy = s => { const d = Core.parseISO(s); return String(d.getMonth() + 1).padStart(2, '0') + ' ' + String(d.getDate()).padStart(2, '0') + ' ' + d.getFullYear(); };
function xlSerial(s) { const d = Core.parseISO(s); return d ? (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 864e5 : null; }
async function exportOC() {
  if (!S.dir) return toast('Conecta la carpeta del proyecto.');
  const tab = S.ocTab, act = ocLines().filter(l => l.tab === tab && l.incl && +l.qty > 0);
  if (!act.length) return toast('No hay líneas incluidas.');
  const V = S.params.vendor; let buf, name;
  if (tab === '37') {
    const first = act.map(l => l.cancel).filter(Boolean).sort()[0] || S.A.t0;
    name = 'OC ADD Cancel Date ' + mdy(first) + ' Directa.xlsx';
    buf = await styledXlsx('DIRECTAS', ['VNDL1', 'VENDOR', 'STORE NBR', 'FORMATO', 'NOMBRE DE TIENDA', 'TYPE', 'TYPE', 'ITEM NBR', 'DESCRIPCION', 'CÓDIGO', 'OC SUGERIDO', 'CANCEL DATE'],
      act.map(l => [+V.vndl1, V.nombreDirecta, l.c.s, Core.formatoOC(l.c.formato), l.c.name, '37', 'DIRECTO', l.c.item, l.c.descOC, l.c.codigoOC, +l.qty, utcDate(l.cancel)]),
      { dateCols: [11] });
  } else {
    const seq = +tab.slice(-1), cd = S.ocCediDate;
    name = 'OC ADD Cancel Date ' + mdy(cd) + ' PANISA ' + seq + '.xlsx';
    buf = await styledXlsx('CANCEL DATE ' + mdy(cd), ['VENDOR', 'VENDOR NAME', 'SECUENCIA', 'ORDER TYPE', 'TIENDA', 'NOMBRE', 'ITEM NBR', 'DESCRIPCION', 'CLAVE', 'OC'],
      act.map(l => [+(V.base9 + seq), V.nombreCedi, +('81' + seq), 73, l.c.s, l.c.dssName, l.c.item, l.c.desc, l.c.clave + ' CD', +l.qty]),
      { totalCol: 9 });
  }
  await writeFile(S.dir, 'OC Manuales/Solicitudes/' + name, buf);
  const sol = { fecha: new Date().toISOString(), formato: tab === '37' ? 'Directas 810' : 'CEDI 81' + tab.slice(-1), archivo: name, lines: act.map(l => ({ s: l.c.s, i: l.c.item, clave: l.c.clave, qty: +l.qty, cancel: l.cancel || S.ocCediDate })) };
  const datos = await sub(S.dir, '_datos', true); await writeJSON(datos, 'solicitudes/' + stamp(sol.fecha) + '_' + tab + '.json', sol);
  S.solicitudes.push(sol); S.track = Core.trackOC(S.solicitudes, S.data.fr, S.params);
  render(); toast('Guardado en OC Manuales\\Solicitudes\\' + name, 6000);
}
/* ---------- Ajuste FCST ---------- */
function fcLines() {
  const L = S.A.combos.filter(c => Object.keys(c.fcstSug).length).map(c => { const e = S.fcEdits[c.key] || {}; return { c, incl: e.incl !== false, base: e.base != null ? +e.base : Math.round(c.dem) }; });
  const ya = new Set(L.map(l => l.c.key));
  for (const f of dvFcstForzadas()) { if (ya.has(f.c.key)) continue; const e = S.fcEdits[f.c.key] || {}; L.push({ c: f.c, incl: e.incl !== false, base: e.base != null ? +e.base : f.base }); }
  return L;
}
function fcVisible() {
  const FS = new Set(filtered(true)); const base = fcLines().filter(l => FS.has(l.c));
  const mot = S.fcMot; return { base, L: mot ? base.filter(l => mot.includes(l.c.motivo)) : base };
}
function vFcst() {
  const { base, L } = fcVisible(), W = S.A.fcstWeeks.slice(0, 6);
  const cnt = {}; base.forEach(l => cnt[l.c.motivo] = (cnt[l.c.motivo] || 0) + 1);
  const mots = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
  const act = L.filter(l => l.incl);
  const up = c => Object.fromEntries(c.uplifts.map(u => [u.L, u.pct]));
  return `
  <div class="between"><div><div class="eyebrow">FCST vigente del ${S.status.fcst && S.status.fcst.length ? RZFmt.dia(S.status.fcst[S.status.fcst.length - 1]) : '—'} · formato Sugerido de ajuste GT de Walmart</div><h1>Ajuste de FCST</h1></div>
  <div class="chips"><label class="f" title="Nombre del resurtidor de Walmart: va en la columna Resurtidor del Sugerido">Resurtidor <input type="text" data-p="vendor.resurtidor" data-txt="1" placeholder="Nombre del resurtidor" value="${esc((S.params.vendor || {}).resurtidor || '')}" style="width:170px"></label><button class="btn ghost" data-act="fcExport" title="Lista simple por semana">Lista simple</button><button class="btn" data-act="fcExportWM">Sugerido de ajuste Walmart · ${act.length} combinaciones</button></div></div>
  ${filterBar(true)}
  <section class="card pad"><div class="between" style="align-items:center"><h2>Motivos a incluir</h2><span class="chips"><button class="btn ghost" data-act="fcMotAll">Todos</button><button class="btn ghost" data-act="fcMotNone">Ninguno</button></span></div>
   <div class="chips" style="margin-top:12px">${mots.map(([m, n]) => `<label class="chip" style="cursor:pointer;${!S.fcMot || S.fcMot.includes(m) ? 'background:var(--s2);color:var(--tx)' : ''}"><input type="checkbox" data-fc-mot="${esc(m)}" ${!S.fcMot || S.fcMot.includes(m) ? 'checked' : ''}> ${esc(m)} · ${n}</label>`).join('') || '<span class="muted small">Sin combinaciones con ajuste sugerido.</span>'}</div>
   <div class="small muted" style="margin-top:8px">El reporte de Excel incluye solo los motivos marcados y las combinaciones con casilla activa.</div></section>
  <div class="kpis">
   <div class="card kpi"><div class="l">Subir FCST</div><div class="v">${act.filter(l => l.base > (l.c.fcst4 || 0)).length}</div><div class="s">venta sostenida sobre el pronóstico</div></div>
   <div class="card kpi"><div class="l">Bajar FCST</div><div class="v">${act.filter(l => l.base < (l.c.fcst4 || 0)).length}</div><div class="s">venta bajo el pronóstico o devolución alta</div></div>
   <div class="card kpi"><div class="l">Diferencia neta/sem</div><div class="v">${fmt(act.reduce((a, l) => a + l.base - (l.c.fcst4 || 0), 0))} u</div></div>
  </div>
  <section class="card"><div class="between pad" style="align-items:center"><h2>Combinaciones con sesgo</h2><span class="small muted">La base semanal se ajusta por evento en cada semana. Edita la base si lo necesitas.</span></div>
  <div class="tw"><table><thead><tr><th></th><th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th><th>Item Nbr</th><th>Clave</th><th>Motivo</th><th class="r">FCST prom.</th><th class="r">Base sugerida</th>${W.map(w => `<th class="r">${wkTxt(w)}</th>`).join('')}</tr></thead>
  <tbody>${L.slice(0, 300).map(l => { const c = l.c, u = up(c); return `<tr style="${l.incl ? '' : 'opacity:.45'}"><td><input type="checkbox" data-fc-incl="${esc(c.key)}" ${l.incl ? 'checked' : ''} aria-label="Incluir ${c.s} ${esc(c.clave)}"></td><td><a data-det="${esc(c.key)}">${c.s}</a></td><td>${esc(c.formato || api.tienda(c.s).formato || '')}</td><td>${esc(c.name || '')}</td><td>${esc(canalDe(c))}</td><td>${c.item}</td><td>${esc(c.clave)}</td><td class="small">${esc(c.motivo)}${c.sesgoTxt ? '<br><span class="muted">' + esc(c.sesgoTxt) + '</span>' : ''}</td><td class="r">${fmt(c.fcst4)}</td><td class="r"><input class="num" type="number" min="0" data-fc-base="${esc(c.key)}" value="${l.base}" aria-label="Base ${c.s} ${esc(c.clave)}"></td>${W.map(w => { const f = c.fcstW[w], s = Math.round(l.base * (1 + (u[w] || 0))); return `<td class="r"><span class="muted">${fmt(f)}</span> → <b>${fmt(s)}</b></td>`; }).join('')}</tr>`; }).join('') || `<tr><td colspan="${11 + W.length}" class="empty">Sin ajustes sugeridos con estos filtros.</td></tr>`}</tbody></table></div>
  ${L.length > 300 ? `<div class="pager muted">Mostrando 300 de ${L.length}. Usa los filtros para acotar; la exportación incluye todas las marcadas.</div>` : ''}</section>`;
}
function dvFcstForzadas() {
  if (!S.A) return [];
  const a = (() => { try { return JSON.parse(localStorage.getItem('rz.devAcciones') || '{}') || {}; } catch (e) { return {}; } })(), DV = api.devol && api.devol(), R = DV ? DV.datos() : null, out = [];
  for (const [k, x] of Object.entries(a)) {
    if (!x.fcst) continue;
    const c = S.A.combos.find(z => z.key === k); if (!c) continue;
    let p = 0; if (R) { const C = DV.dvCtx(R); const o = DV.dvSum(R, R.recs.filter(r => r.s + '|' + r.clave === k), C.u4); p = o.pct == null ? 1 : o.pct; }
    out.push({ c: Object.assign(Object.create(c), { motivo: 'Devolución alta (marcada en Devoluciones)' }), base: Math.max(0, Math.round((c.dem || 0) * (1 - Math.min(1, p)))) });
  }
  return out;
}
async function exportFcst() {
  /* Lista simple = la tabla de la pantalla tal cual: una fila por combinación y, por semana, FCST → sugerido. */
  if (!S.dir) return toast('Conecta la carpeta del proyecto.');
  const L = fcVisible().L.filter(l => l.incl); if (!L.length) return toast('No hay combinaciones marcadas con esos motivos.');
  const W = S.A.fcstWeeks.slice(0, 6);
  const F = S.params.formato || {}, hx = v => 'FF' + String(v || '000000').replace('#', '').toUpperCase();
  const wb = new ExcelJS.Workbook(); wb.creator = 'Walmart Análisis';
  const ws = wb.addWorksheet('Ajuste FCST');
  const fijas = ['Tienda', 'Formato', 'Nombre', 'Canal', 'Item Nbr', 'Clave', 'Motivo', 'Detalle', 'FCST prom.', 'Base sugerida'], nf = fijas.length;
  const h1 = [...fijas], h2 = new Array(nf).fill(null);
  W.forEach(w => { h1.push(wkTxt(w), null); h2.push('FCST', 'Sugerido'); });
  ws.addRow(h1); ws.addRow(h2);
  for (let k = 1; k <= nf; k++) ws.mergeCells(1, k, 2, k);
  W.forEach((w, i) => ws.mergeCells(1, nf + 1 + i * 2, 1, nf + 2 + i * 2));
  for (const l of L) {
    const c = l.c, u = Object.fromEntries(c.uplifts.map(x => [x.L, x.pct]));
    const r = [c.s, c.formato || api.tienda(c.s).formato || '', c.name || '', canalDe(c), c.item, c.clave, c.motivo, c.sesgoTxt || '', c.fcst4 == null ? null : Math.round(c.fcst4), l.base];
    W.forEach(w => { const f = c.fcstW[w]; r.push(f == null ? null : Math.round(f), Math.round(l.base * (1 + (u[w] || 0)))); });
    ws.addRow(r);
  }
  const fino = { style: 'thin', color: { argb: 'FFBFBFBF' } }, borde = { top: fino, left: fino, bottom: fino, right: fino };
  ws.eachRow((row, n) => row.eachCell({ includeEmpty: true }, (cell, col) => {
    cell.border = borde; cell.font = { name: F.font || 'Calibri', size: 11, bold: n <= 2 || (col > nf && (col - nf) % 2 === 0) };
    if (n <= 2) { cell.font = { ...cell.font, color: { argb: hx(F.headerFont || 'FFFFFF') } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hx(F.header || '1F2937') } }; cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; }
    else if (col > nf && (col - nf) % 2 === 1) cell.font = { ...cell.font, color: { argb: 'FF6B7280' } };
    if (n > 2 && col >= nf - 1) { cell.numFmt = '#,##0'; cell.alignment = { horizontal: 'right' }; }
  }));
  [8, 11, 26, 10, 11, 8, 22, 24, 11, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  W.forEach((w, i) => { ws.getColumn(nf + 1 + i * 2).width = 9; ws.getColumn(nf + 2 + i * 2).width = 10; });
  ws.views = [{ state: 'frozen', ySplit: 2, xSplit: 3 }];
  ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: nf + W.length * 2 } };
  const buf = await wb.xlsx.writeBuffer();
  const name = 'Ajuste FCST ' + mdy(Core.ymd(new Date())) + '.xlsx';
  const usado = await writeFileSeguro(S.dir, 'Ajuste FCST/Solicitudes/' + name, buf);
  toast('Guardado en Ajuste FCST\\Solicitudes\\' + usado + ' · ' + L.length + ' combinaciones', 6000);
}
/* Sugerido de ajuste en el formato que pide Walmart (Sugerido_de_ajuste_GT.xlsx):
   «Plantilla CARGA» = lifts positivos en unidades (NUMBER); «LIFT NEGATIVO CARGA» = bajas en % (PERCENT,
   con tope); «Resumen» por semana; «CALCULO» con la base de cada combinación. 5 semanas siguientes. */
function fcCostoQ() {
  /* costo unitario a Walmart (sin IVA) por item: la OC más reciente; si no, el precio del crudo semanal ÷ 1.12 */
  const out = {};
  try { const o = JSON.parse(localStorage.getItem('rz.ocWM.D') || '{}').ocs || {}; Object.values(o).sort((a, b) => (a.cancel || '') < (b.cancel || '') ? -1 : 1).forEach(x => (x.lineas || []).forEach(([it, , c]) => { if (c) out['i' + (+it)] = c; })); } catch (e) { }
  const pw = preciosWM(); if (pw && pw.precios) for (const [c, p] of Object.entries(pw.precios)) out['c' + c] = Math.round(p / 1.12 * 10000) / 10000;
  return out;
}
const FC_IDB = () => new Promise((ok, mal) => { const r = indexedDB.open('wm_plantillas', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
async function fcCache(v) {
  try { const db = await FC_IDB(); return await new Promise(ok => { const t = db.transaction('kv', v ? 'readwrite' : 'readonly'), st = t.objectStore('kv'); const r = v ? st.put(v, 'sugeridoWM') : st.get('sugeridoWM'); r.onsuccess = () => ok(v || r.result || null); r.onerror = () => ok(null); }); } catch (e) { return null; }
}
async function fcModelo() {
  try {
    const af = await sub(S.dir, 'Ajuste FCST');
    if (af) for await (const [n, h] of af.entries()) if (h.kind === 'file' && /^Sugerido[ _]de[ _]ajuste[ _]GT\.xlsx$/i.test(n) && !n.startsWith('~$')) {
      /* OneDrive o Excel pueden estar tocando el archivo: se reintenta con un manejador nuevo y se lee completo de una vez. */
      for (let k = 0; k < 4; k++) {
        try { const hh = k ? await af.getFileHandle(n) : h; const f = await hh.getFile(); const buf = await new Response(f).arrayBuffer(); if (buf.byteLength) { await fcCache({ n, buf }); return { n, buf }; } } catch (e) { }
        await new Promise(r => setTimeout(r, 400 * (k + 1)));
      }
      break;
    }
  } catch (e) { }
  const c = await fcCache(); if (c && c.buf) { toast('No encontré la plantilla en Ajuste FCST: uso la copia guardada (' + c.n + ').', 6000); return c; }
  try {
    const [h] = await showOpenFilePicker({ types: [{ description: 'Sugerido de ajuste GT (Walmart)', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] });
    const f = await h.getFile(), buf = await f.arrayBuffer(), n = 'Sugerido_de_ajuste_GT.xlsx';
    await fcCache({ n, buf }); try { await writeFile(S.dir, 'Ajuste FCST/' + n, buf); } catch (e) { }
    return { n, buf };
  } catch (e) { return null; }
}
async function exportFcstWM() {
  if (!S.dir) return toast('Conecta la carpeta del proyecto.');
  const L = fcVisible().L.filter(l => l.incl); if (!L.length) return toast('No hay combinaciones marcadas con esos motivos.');
  const V = S.params.vendor || {}, tc = +V.tipoCambio || 7.7, tope = Math.abs(+V.topeNegativo || 20), res = String(V.resurtidor || '').trim();
  if (!res) { toast('Escribe el nombre del Resurtidor (junto al botón) antes de generar el Sugerido.', 6000); const i = document.querySelector('[data-p="vendor.resurtidor"]'); if (i) i.focus(); return; }
  try { const d = await sub(S.dir, '_datos', true); await writeJSON(d, 'parametros.json', S.params); } catch (e) { }
  const W = S.A.fcstWeeks.filter(w => w > S.A.week).slice(0, 5); if (!W.length) return toast('El FCST no trae semanas siguientes.');
  const wk = w => 'WK' + String(w % 100).padStart(2, '0');
  const CQ = fcCostoQ(), pos = [], neg = [], calc = [];
  const VN = {}; ((S.data && S.data.dss && S.data.dss.rows) || []).forEach(r => { if (r.vnpk) VN[r.s + '|' + r.i] = r.vnpk; });
  /* para el libro de Walmart: últimas 13 semanas de venta (U–AG, LW13 → LW1) y TEMP = las mismas 5 semanas
     del FCST pero del año pasado (P–T), de la Venta Semanal cargada. */
  const ov = (S.data.params && S.data.params.fyOverrides) || {};
  const HW = (S.A.ventaWeeks || []).slice(0, 13).reverse();
  const OFF = 13 - HW.length;   // la más reciente siempre en VTA_LW1
  const HL = new Array(OFF).fill(null).concat(HW);
  const TW = W.map(w => w - 100);
  const acum = (semanas, n) => { const o = {}; semanas.forEach((w, i) => { const v = w != null && S.data.venta && S.data.venta[w]; if (v) v.rows.forEach(r => { const k = r.s + '|' + r.i; (o[k] || (o[k] = new Array(n).fill(null)))[i] = (o[k][i] || 0) + (r.pos || 0); }); }); return o; };
  const VT = acum(HL, 13), VTT = acum(TW, 5);
  const tipoSem = (lb) => { if (lb == null) return null; try { const x = Core.weekByLabel(lb, ov); let q = false, f = false; for (let i = 0; i < 7; i++) { const d = Core.addDays(x.start, i), m = Core.addDays(d, 1); if (d.getDate() === 15) q = true; if (m.getDate() === 1 || d.getDate() === 1) f = true; } return f ? 'SEM FDM' : q ? 'SEM QUI' : 'SEM NOR'; } catch (e) { return null; } };
  const wmPos = [], wmNeg = [], wmCalc = [];
  for (const l of L) {
    const c = l.c, it = S.params.items[c.clave] || {}, u = Object.fromEntries(c.uplifts.map(x => [x.L, x.pct]));
    const uxe = VN[c.s + '|' + c.item] || c.vnpk || 1, cq = CQ['i' + c.item] || CQ['c' + c.clave] || 0, cu = Math.round(cq / tc * 1000000) / 1000000;
    const P = [], N = [], NU = [], fin = [];
    for (const w of W) {
      const f = c.fcstW[w], s = Math.round(l.base * (1 + (u[w] || 0)));
      fin.push(s);
      if (f == null) { P.push(0); N.push(0); NU.push(0); continue; }
      const d = s - f;
      P.push(d > 0 ? Math.round(d) : 0);
      const p = d < 0 && f > 0 ? Math.max(-tope, d / f * 100) : 0;
      N.push(Math.round(p * 100) / 100); NU.push(Math.round(f * p / 100));
    }
    const base = [res, it.cid || '', 'STORE', c.s, null];
    if (P.some(v => v > 0)) wmPos.push({ res, cid: it.cid || '', store: c.s, lifts: P, name: c.name, uxe, costo: cu });
    if (N.some(v => v < 0)) wmNeg.push({ cid: it.cid || '', store: c.s, pct: N, units: NU, name: c.name, uxe, precioCaja: Math.round(cu * uxe * 1000000) / 1000000 });
    wmCalc.push({ res, depto: V.depto || null, categoria: V.categoria || null, formato: c.formato || '', vndr9: (V.base9 || '') + String(c.seq || 0), vendor: c.st === 33 ? V.nombreCedi : V.nombreDirecta,
      item: c.item, cid: it.cid || '', desc: c.desc, store: c.s, name: c.name, tipo: c.st, whpk: uxe, aprov: c.canal, hist: VT[c.s + '|' + c.item] || new Array(13).fill(null), temp: VTT[c.s + '|' + c.item] || new Array(5).fill(null),
      oh: c.oh, it: c.it, iw: c.iw, oo: c.oo, doh: c.cov, fcstLW: null, fcstTW: c.fcstW[S.A.week] == null ? null : Math.round(c.fcstW[S.A.week] * 100) / 100,
      fcst: W.map(w => c.fcstW[w] == null ? null : Math.round(c.fcstW[w] * 100) / 100), lifts: P });
    if (P.some(v => v > 0)) {
      const tot = P.reduce((a, b) => a + b, 0);
      pos.push([...base, 'NUMBER', ...P, tot, Math.round(tot / uxe * 100) / 100, c.s, c.name, uxe, cu, ...P.map(v => Math.round(v * cu * 100) / 100), ...P.map(v => Math.round(v / uxe * 100) / 100), ...P.map(v => v > 0.1 ? 1 : 0)]);
    }
    if (N.some(v => v < 0)) {
      const tot = NU.reduce((a, b) => a + b, 0), cajas = Math.round(tot / uxe * 100) / 100, pc = Math.round(cu * uxe * 1000000) / 1000000;
      neg.push([it.cid || '', 'STORE', c.s, null, 'PERCENT', ...N, ...NU, tot, cajas, c.s, c.name, pc, Math.round(cajas * pc * 100) / 100]);
    }
    calc.push([res, c.canal, c.s, c.name, c.item, it.cid || '', c.clave, c.desc, uxe, ...c.hist.map(h => h.pos), c.oh, c.it, c.iw, c.oo, ...W.map(w => c.fcstW[w] == null ? null : Math.round(c.fcstW[w] * 100) / 100), l.base, ...fin, c.motivo, cq || null, cu || null]);
  }
  /* El Sugerido sale SIEMPRE del libro de Walmart (Sugerido_de_ajuste_GT.xlsx), con sus formatos, colores, tabla
     dinámica y fórmulas: se toma de la carpeta Ajuste FCST; si no está, de la última copia guardada en este equipo;
     si tampoco, se pide el archivo y se guarda una copia en Ajuste FCST. */
  const modelo = await fcModelo();
  if (!modelo) return toast('Sin la plantilla Sugerido_de_ajuste_GT.xlsx no puedo armar el Sugerido. Vuelve a intentarlo y elige el archivo.', 8000);
  const nameWM = 'Sugerido de ajuste GT ' + mdy(Core.ymd(new Date())) + '.xlsx';
  const sinCostoWM = L.filter(l => !(CQ['i' + l.c.item] || CQ['c' + l.c.clave])).length;
  {
    const out = await PlantillaWM.llenar(JSZip, modelo.buf, { weeks: W, histWeeks: HL, tempWeeks: TW, tiposHist: HL.map(tipoSem), tiposFut: W.map(tipoSem), anioTemp: Math.floor(W[0] / 100) - 1, pos: wmPos, neg: wmNeg, calc: wmCalc });
    const usado = await writeFileSeguro(S.dir, 'Ajuste FCST/Solicitudes/' + nameWM, out);
    toast((usado !== nameWM ? 'El archivo de hoy está abierto u ocupado: lo guardé con otro nombre. ' : '') + 'Llené el libro de Walmart (' + modelo.n + ') → Ajuste FCST\\Solicitudes\\' + usado + ' · ' + wmPos.length + ' con lift positivo, ' + wmNeg.length + ' con baja' + (sinCostoWM ? ' · ' + sinCostoWM + ' sin costo' : '') + '. Al abrirlo, Excel recalcula y actualiza el Resumen.', 9000);
    return;
  }
}
S.ow = S.ow || { desde: null, hasta: null, canal: '', clave: '', tipo: '', q: '', tienda: null, cd: null, dFolder: null, leyendo: false, msg: '' };
{ const h = new Date(); const d1 = new Date(h.getFullYear(), h.getMonth(), h.getDate() - 1), d0 = new Date(h.getFullYear(), h.getMonth(), h.getDate() - 14);
  const f = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); S.ow.desde = f(d0); S.ow.hasta = f(new Date(h.getFullYear(), h.getMonth(), h.getDate() + 3)); }
async function owCrudos(pedir) {
  try {
    const db = await new Promise((ok, mal) => { const r = indexedDB.open('centro_docs', 1); r.onupgradeneeded = () => r.transaction.abort(); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
    if (!db.objectStoreNames.contains('carpetas')) { db.close(); return null; }
    const h = await new Promise(ok => { const r = db.transaction('carpetas').objectStore('carpetas').get('crudos'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); });
    if (!h) return null;
    let p = await h.queryPermission({ mode: 'readwrite' }); if (p !== 'granted' && pedir) p = await h.requestPermission({ mode: 'readwrite' });
    return p === 'granted' ? h : null;
  } catch (e) { return null; }
}
async function owLeer(pedir) {
  S.ow.leyendo = true; render();
  const h = await owCrudos(pedir);
  S.ow.cd = {}; S.ow.dFolder = {};
  if (h) {
    const cd = await readJSON(h, 'OC Walmart CD/oc_cd.json'); if (cd && cd.ocs) S.ow.cd = cd.ocs;
    const dd = await sub(h, 'OC Walmart D');
    if (dd) for await (const [n, fh] of dd.entries()) { if (fh.kind === 'file' && /^oc_\d{4}-\d{2}\.json$/.test(n)) { try { Object.assign(S.ow.dFolder, JSON.parse(await (await fh.getFile()).text()).ocs || {}); } catch (e) { } } }
    S.ow.msg = '';
  } else S.ow.msg = 'Sin acceso a la carpeta Crudos del Centro: sólo las OC a tienda de los últimos 75 días (sin las de CEDI).';
  S.ow.leyendo = false; render();
}
function owLineas() {
  const ls = (() => { try { return JSON.parse(localStorage.getItem('rz.ocWM.D') || '{}').ocs || {}; } catch (e) { return {}; } })();
  const gl = (() => { try { return JSON.parse(localStorage.getItem('rz.glnWM') || '{}') || {}; } catch (e) { return {}; } })();
  const D = Object.assign({}, S.ow.dFolder || {}, ls), out = [], W = S.ow;
  for (const o of Object.values(D)) {
    if (!o.cancel || o.cancel < W.desde || o.cancel > W.hasta) continue;
    const s = +(o.tienda || gl[o.gln] || 0); if (!s) continue;
    (o.lineas || []).forEach(([item, cant, costo]) => out.push({ po: o.po, canal: 'Directo', s, item: +item, cant, costo, cancel: o.cancel }));
  }
  for (const o of Object.values(S.ow.cd || {})) {
    if (!o.cancel || o.cancel < W.desde || o.cancel > W.hasta || !o.dist) continue;
    const cost = {}; (o.items || []).forEach(([it, , c]) => { cost[it] = c; });
    for (const [item, pares] of Object.entries(o.dist)) (pares || []).forEach(([s, q]) => out.push({ po: o.po, canal: 'CrossDock', s: +s, item: +item, cant: q, costo: cost[item] || 0, cancel: o.cancel }));
  }
  return out;
}
const OW_COL = { 'Sobre pedido': '#E24B4A', 'Mínimo de empaque': '#EF9F27', 'Bajo pedido': '#378ADD', 'En línea': '#639922', 'Sin datos': '#888780' };
const owTag = t => `<span class="tag" style="background:${OW_COL[t]}22;color:${OW_COL[t]};border:1px solid ${OW_COL[t]}55">${esc(t)}</span>`;
function owSum(l) {
  const o = { oc: 0, venta: 0, fcst: 0, conV: 0, conF: 0, sobre: 0, falta: 0, q: 0, qSobre: 0, n: l.length, pos: new Set() };
  l.forEach(r => { o.oc += r.cant; o.q += r.cant * r.costo; o.pos.add(r.po); if (r.venta != null) { o.venta += r.venta; o.conV += r.cant; o.sobre += r.sobre; o.falta += r.falta; o.qSobre += r.sobre * r.costo; } if (r.fcst != null) { o.fcst += r.fcst; o.conF += r.cant; } });
  o.rV = o.venta > 0 ? o.conV / o.venta : null; o.rF = o.fcst > 0 ? o.conF / o.fcst : null; o.nPo = o.pos.size;
  return o;
}
function owDatos() {
  const W = S.ow, all = Core.ocAnalisis(owLineas(), S.A, S.params);
  const L = all.filter(r => (!W.canal || r.canal === W.canal) && (!W.clave || r.clave === W.clave) && (!W.tipo || r.tipo === W.tipo) && (!W.q || (String(r.s) + ' ' + (r.name || '')).toLowerCase().includes(W.q.toLowerCase())));
  const grp = (f) => { const m = {}; L.forEach(r => { const k = f(r); (m[k] || (m[k] = [])).push(r); }); return m; };
  const tiendas = Object.entries(grp(r => r.s)).map(([s, l]) => ({ s: +s, name: l[0].name, canal: l[0].canal, formato: l[0].formato, l, o: owSum(l), dev: l.reduce((a, r) => Math.max(a, r.devPct || 0), 0), devAlta: l.some(r => r.devAlta) }));
  const claves = Object.entries(grp(r => r.clave)).map(([c, l]) => ({ c, l, o: owSum(l) }));
  const tipos = Object.entries(grp(r => r.tipo)).map(([t, l]) => ({ t, l, o: owSum(l) }));
  return { all, L, o: owSum(L), tiendas, claves, tipos };
}
function vOCwm() {
  const W = S.ow;
  if (W.cd == null && !W.leyendo) setTimeout(() => owLeer(false), 0);
  const R = owDatos(), o = R.o;
  const cab = `<div class="between"><div><div class="eyebrow">OC de Walmart leídas en Documentos · entrega (cancel date) del ${esc(fdate(W.desde))} al ${esc(fdate(W.hasta))}</div><h1>OC Walmart</h1></div>
   <div class="chips"><button class="btn ghost" data-act="owLeer">${W.leyendo ? 'Leyendo…' : 'Volver a leer'}</button><button class="btn" data-act="owExcel"${R.L.length ? '' : ' disabled'}>Exportar Excel</button></div></div>
   <div class="card pad filters" style="display:flex;flex-wrap:wrap;gap:10px;align-items:end">
    <label>Entrega del <input type="date" data-ow="desde" value="${W.desde}"></label><label>al <input type="date" data-ow="hasta" value="${W.hasta}"></label>
    <label>Canal <select data-ow="canal"><option value="">Todos</option>${['Directo', 'CrossDock'].map(c => `<option${W.canal === c ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Clave <select data-ow="clave"><option value="">Todas</option>${[...new Set(R.all.map(r => r.clave))].sort().map(c => `<option${W.clave === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    <label>Resultado <select data-ow="tipo"><option value="">Todos</option>${Object.keys(OW_COL).map(c => `<option${W.tipo === c ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Tienda <input type="text" data-ow="q" value="${esc(W.q)}" placeholder="número o nombre"></label>
    ${W.msg ? `<span class="small muted">${esc(W.msg)} <a data-act="owPermiso">Dar acceso</a></span>` : ''}</div>`;
  if (!R.all.length) return cab + `<div class="card pad">No hay OC con entrega en estas fechas. Suelta los PDF de OC de Walmart en <b>Documentos</b> del Centro (tiendas y CEDI) y vuelve a leer.</div>`;
  if (W.tienda != null) return cab + owTienda(R);
  if (W.kpi) return cab + owKpi(R);
  const tol = S.params.general.ocTolPct != null ? S.params.general.ocTolPct : 30;
  const ts = R.tiendas.slice().sort((a, b) => b.o.sobre - a.o.sobre);
  const mins = R.tipos.find(x => x.t === 'Mínimo de empaque'), sobreP = R.tipos.find(x => x.t === 'Sobre pedido');
  const sobreDev = R.L.filter(r => r.sobre > 0 && r.devAlta).reduce((a, r) => a + r.sobre, 0);
  const ins = [];
  if (o.sobre > 0) ins.push(`<b>${fmt(o.sobre)} u.</b> (${pct(o.conV ? o.sobre / o.conV : null, 1)} de lo pedido) vienen arriba de la venta esperada del ciclo${o.qSobre ? ' · Q' + fmt(o.qSobre) + ' a costo' : ''}.`);
  if (mins && mins.o.oc) ins.push(`${fmt(mins.l.length)} líneas son el <b>mínimo de empaque</b> en tiendas que venden menos que eso en el ciclo: ${fmt(mins.l.reduce((a, r) => a + r.sobre, 0))} u. de sobre pedido que no se corrigen con FCST.`);
  if (sobreDev > 0) ins.push(`${fmt(sobreDev)} u. del sobre pedido van a tiendas × clave con <b>devolución alta</b> (≥ ${S.params.general.devAltaPct}%): ahí la OC alimenta la devolución.`);
  const top = ts.filter(x => x.o.sobre > 0).slice(0, 3); if (top.length) ins.push('Más sobre pedido: ' + top.map(x => `<a data-owtienda="${x.s}">${x.s} ${esc(x.name || '')}</a> (${fmt(x.o.sobre)} u.)`).join(', ') + '.');
  if (o.rF != null) ins.push(`Las OC traen ${pct(o.rF, 0)} de lo que dice el FCST para esos días${o.rF > 1 + tol / 100 ? ': piden más que su propio pronóstico (inventario de seguridad, mínimos o ajustes).' : '.'}`);
  const kpi = (l, v, s, c, k) => `<button type="button" class="card kpi kpiBtn" data-owkpi="${k}" title="Ver el detalle"><div class="l">${l} ›</div><div class="v"${c ? ` style="color:${c}"` : ''}>${v}</div>${s ? `<div class="s small muted">${s}</div>` : ''}</button>`;
  const fila = x => `<tr class="click" data-owtienda="${x.s}">${tdS(x.s, x.name)}<td class="r">${x.o.nPo}</td><td class="r">${fmt(x.o.oc)}</td><td class="r">${fmt(x.o.venta, 0)}</td><td class="r">${x.o.fcst ? fmt(x.o.fcst, 0) : '—'}</td><td class="r">${pct(x.o.rV, 0)}</td><td class="r">${pct(x.o.rF, 0)}</td><td class="r" style="color:${x.o.sobre ? '#E24B4A' : ''}">${fmt(x.o.sobre)}</td><td class="r">${x.o.qSobre ? fmt(x.o.qSobre) : '—'}</td><td class="r">${x.dev ? pct(x.dev, 1) : '—'}</td></tr>`;
  return cab + `
   <section class="card pad"><h2>Lo que hay que ver</h2><ul class="ins">${ins.map(t => `<li>${t}</li>`).join('')}</ul>
   <p class="small muted" style="margin:6px 0 0">Venta del ciclo = demanda semanal de la combinación (la de Resumen) repartida por día, desde la entrega hasta la siguiente según la frecuencia de la tienda. Sobre pedido: la OC pasa la venta del ciclo en más de ${tol}% y de ${S.params.general.desvMinU} u. (o del empaque). Lo de CrossDock sale de la distribución por tienda de la OC de CEDI.</p></section>
   <div class="kpis">
    ${kpi('OC', fmt(o.nPo), fmt(R.tiendas.length) + ' tiendas', '', 'oc')}
    ${kpi('Pedido', fmt(o.oc) + ' u.', o.q ? 'Q' + fmt(o.q) + ' a costo' : '', '', 'pedido')}
    ${kpi('Venta esperada del ciclo', fmt(o.venta, 0) + ' u.', 'OC ÷ venta: ' + pct(o.rV, 0), o.rV > 1 + tol / 100 ? '#E24B4A' : '', 'venta')}
    ${kpi('FCST del ciclo', o.fcst ? fmt(o.fcst, 0) + ' u.' : '—', 'OC ÷ FCST: ' + pct(o.rF, 0), '', 'fcst')}
    ${kpi('Sobre pedido', fmt(o.sobre) + ' u.', pct(o.conV ? o.sobre / o.conV : null, 1) + ' de lo pedido' + (o.qSobre ? ' · Q' + fmt(o.qSobre) : ''), o.sobre ? '#E24B4A' : '', 'sobre')}
    ${kpi('Bajo pedido', fmt(o.falta) + ' u.', 'venta del ciclo que la OC no cubre', o.falta ? '#378ADD' : '', 'bajo')}
   </div>
   <div class="g2">
    <section class="card"><div class="pad"><h2>Resultado por línea</h2></div><div class="tw"><table><thead><tr><th>Resultado</th><th class="r">Líneas</th><th class="r">Pedido</th><th class="r">Venta ciclo</th><th class="r">Sobre</th></tr></thead><tbody>
     ${R.tipos.sort((a, b) => b.o.oc - a.o.oc).map(x => `<tr class="click" data-owtipo="${esc(x.t)}"><td>${owTag(x.t)}</td><td class="r">${fmt(x.l.length)}</td><td class="r">${fmt(x.o.oc)}</td><td class="r">${fmt(x.o.venta, 0)}</td><td class="r">${fmt(x.o.sobre)}</td></tr>`).join('')}</tbody></table></div></section>
    <section class="card"><div class="pad"><h2>Por clave</h2></div><div class="tw"><table><thead><tr><th>Clave</th><th class="r">Pedido</th><th class="r">Venta ciclo</th><th class="r">OC÷venta</th><th class="r">OC÷FCST</th><th class="r">Sobre</th></tr></thead><tbody>
     ${R.claves.sort((a, b) => b.o.sobre - a.o.sobre).map(x => `<tr class="click" data-owclave="${esc(x.c)}"><td><b>${esc(x.c)}</b></td><td class="r">${fmt(x.o.oc)}</td><td class="r">${fmt(x.o.venta, 0)}</td><td class="r">${pct(x.o.rV, 0)}</td><td class="r">${pct(x.o.rF, 0)}</td><td class="r">${fmt(x.o.sobre)}</td></tr>`).join('')}</tbody></table></div></section>
   </div>
   <section class="card"><div class="between pad" style="align-items:center"><h2>Tiendas · de más a menos sobre pedido</h2><span class="small muted">${ts.length} tiendas · toca una para ver sus OC por clave</span></div>
   <div class="tw"><table><thead><tr><th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th><th class="r">OC</th><th class="r">Pedido</th><th class="r">Venta ciclo</th><th class="r">FCST ciclo</th><th class="r">OC÷venta</th><th class="r">OC÷FCST</th><th class="r">Sobre u.</th><th class="r">Sobre Q</th><th class="r">Dev. 4 sem</th></tr></thead>
   <tbody>${ts.slice(0, 80).map(fila).join('')}</tbody></table></div>${ts.length > 80 ? `<div class="pager muted">Mostrando 80 de ${ts.length}. Usa los filtros para acotar.</div>` : ''}</section>`;
}
/* Detalle de una tarjeta de OC Walmart: las líneas, combinaciones, tiendas u OC que forman ese número. */
const OW_KPI = {
  oc: { t: 'OC', d: 'Todas las OC del periodo.', f: () => true, m: (o) => o.oc, por: 'oc' },
  pedido: { t: 'Pedido', d: 'Todo lo pedido, de mayor a menor.', f: () => true, m: (o) => o.oc, por: 'comb' },
  venta: { t: 'Venta esperada del ciclo', d: 'Lo pedido frente a la venta esperada del ciclo, de mayor a menor venta.', f: (r) => r.venta != null, m: (o) => o.venta, por: 'comb' },
  fcst: { t: 'FCST del ciclo', d: 'Lo pedido frente al FCST de Walmart; primero lo que más pasa el FCST.', f: (r) => r.fcst != null, m: (o) => o.oc - o.fcst, por: 'comb' },
  sobre: { t: 'Sobre pedido', d: 'Lo que la OC trae arriba de la venta esperada del ciclo.', f: (r) => r.sobre > 0, m: (o) => o.sobre, por: 'comb' },
  bajo: { t: 'Bajo pedido', d: 'Venta del ciclo que la OC no cubre: Walmart está pidiendo menos de lo necesario.', f: (r) => r.falta > 0, m: (o) => o.falta, por: 'comb' },
};
/* Tablas de la tarjeta (las mismas para la pantalla y para Excel). Columnas: [encabezado, valor, tipo]
   tipo: t = texto, n = número, p = porcentaje, d = fecha, b = clave en negrita. */
function owKpiTablas(R) {
  const W = S.ow, K = OW_KPI[W.kpi] || OW_KPI.oc;
  const L = R.L.filter(K.f), tot = owSum(L);
  const grupos = (fk, info) => { const m = new Map(); L.forEach(r => { const k = fk(r); (m.get(k) || m.set(k, []).get(k)).push(r); }); return [...m.values()].map(l => ({ l, o: owSum(l), ...info(l[0], l) })).sort((a, b) => K.m(b.o) - K.m(a.o)); };
  const tienda = [['Tienda', x => x.s, 'n'], ['Formato', x => api.tienda(x.s).formato || x.formato || '', 't'], ['Nombre', x => x.name || api.tienda(x.s).nombre || '', 't'], ['Canal', x => api.tienda(x.s).canal || x.canal || '', 't']];
  const nums = [['Pedido', x => x.o.oc, 'n'], ['Venta ciclo', x => x.o.venta, 'n'], ['FCST ciclo', x => x.o.fcst || null, 'n'], ['OC÷venta', x => x.o.rV, 'p'], ['OC÷FCST', x => x.o.rF, 'p'], ['Sobre u.', x => x.o.sobre, 'n'], ['Bajo u.', x => x.o.falta, 'n']];
  const lineas = L.map(r => ({ ...r, o: owSum([r]) })).sort((a, b) => K.m(b.o) - K.m(a.o));
  return { K, L, tot, t: {
    comb: { nom: 'Combinaciones', u: 'combinaciones', cols: [...tienda, ['Item Nbr', x => x.item, 'n'], ['Clave', x => x.clave, 'b'], ['OC', x => new Set(x.l.map(r => r.po)).size, 'n'], ...nums], filas: grupos(r => r.s + '|' + r.clave, r => ({ s: r.s, name: r.name, formato: r.formato, canal: r.canal, item: r.item, clave: r.clave })) },
    tienda: { nom: 'Tiendas', u: 'tiendas', cols: [...tienda, ['OC', x => new Set(x.l.map(r => r.po)).size, 'n'], ...nums], filas: grupos(r => r.s, r => ({ s: r.s, name: r.name, formato: r.formato, canal: r.canal })) },
    oc: { nom: 'OC', u: 'OC', cols: [['OC', x => x.po, 't'], ['Entrega', x => x.cancel, 'd'], ...tienda, ['Claves', x => new Set(x.l.map(q => q.clave)).size, 'n'], ...nums], filas: grupos(r => r.po, r => ({ po: r.po, s: r.s, name: r.name, formato: r.formato, canal: r.canal, cancel: r.cancel })) },
    linea: { nom: 'Líneas', u: 'líneas', cols: [['Entrega', x => x.cancel, 'd'], ['OC', x => x.po, 't'], ...tienda, ['Item Nbr', x => x.item, 'n'], ['Clave', x => x.clave, 'b'], ...nums, ['Empaque', x => x.vnpk, 'n'], ['OH hoy', x => x.oh, 'n'], ['Resultado', x => x.tipo, 'r']], filas: lineas },
  } };
}
function owKpi(R) {
  const W = S.ow, D = owKpiTablas(R), K = D.K, tot = D.tot, por = W.kpiPor || K.por, T = D.t[por] || D.t.comb, n = T.filas.length;
  const td = (c, x) => { const v = c[1](x), t = c[2];
    if (t === 'n') return `<td class="r"${c[0] === 'Sobre u.' && v ? ' style="color:#E24B4A"' : c[0] === 'Bajo u.' && v ? ' style="color:#378ADD"' : ''}>${v == null ? '—' : fmt(v, 0)}</td>`;
    if (t === 'p') return `<td class="r">${pct(v, 0)}</td>`;
    if (t === 'd') return `<td data-v="${esc(v || '')}">${esc(fdate(v))}</td>`;
    if (t === 'b') return `<td><b>${esc(v)}</b></td>`;
    if (t === 'r') return `<td>${owTag(v)}</td>`;
    return `<td${c[0] === 'OC' ? ' class="small"' : ''}>${esc(v == null ? '' : v)}</td>`; };
  const head = T.cols.map(c => `<th${c[2] === 'n' || c[2] === 'p' ? ' class="r"' : ''}>${esc(c[0])}</th>`).join('') + (por === 'comb' ? '<th></th>' : '');
  const rows = T.filas.slice(0, 300).map(x => `<tr class="click" data-owtienda="${x.s}">${T.cols.map(c => td(c, x)).join('')}${por === 'comb' ? `<td>${S.A && S.A.combos.some(c => c.key === x.s + '|' + x.clave) ? `<a data-det="${x.s}|${esc(x.clave)}">Detalle ›</a>` : ''}</td>` : ''}</tr>`);
  const b = (k, t) => `<button class="btn ${por === k ? '' : 'ghost'}" data-owpor="${k}">${t}</button>`;
  const tarjetas = Object.entries(OW_KPI).map(([k, x]) => `<button class="btn ${W.kpi === k ? '' : 'ghost'}" data-owkpi="${k}">${x.t}</button>`).join('');
  return `<div class="between" style="margin-top:6px" id="owKpiSec"><div><div class="eyebrow"><a data-act="owKpiFuera">OC Walmart</a> › ${esc(K.t)}</div><h2 style="margin:4px 0">${esc(K.t)} · ${fmt(n)} ${T.u}</h2><div class="small muted">${esc(K.d)}</div></div><div class="chips"><button class="btn" data-act="owKpiExcel"${D.L.length ? '' : ' disabled'}>Exportar a Excel</button><button class="btn ghost" data-act="owKpiFuera">Volver</button></div></div>
   <div class="chips" style="margin:8px 0">${tarjetas}</div>
   <div class="kpis"><div class="card kpi"><div class="l">Pedido</div><div class="v">${fmt(tot.oc)} u.</div></div><div class="card kpi"><div class="l">Venta ciclo</div><div class="v">${fmt(tot.venta, 0)} u.</div></div><div class="card kpi"><div class="l">FCST ciclo</div><div class="v">${tot.fcst ? fmt(tot.fcst, 0) + ' u.' : '—'}</div></div><div class="card kpi"><div class="l">Sobre pedido</div><div class="v" style="color:${tot.sobre ? '#E24B4A' : ''}">${fmt(tot.sobre)} u.</div></div><div class="card kpi"><div class="l">Bajo pedido</div><div class="v" style="color:${tot.falta ? '#378ADD' : ''}">${fmt(tot.falta)} u.</div></div></div>
   <section class="card"><div class="between pad" style="align-items:center"><div class="chips">${b('comb', 'Combinaciones')}${b('tienda', 'Tiendas')}${b('oc', 'OC')}${b('linea', 'Líneas')}</div><span class="small muted">Toca una fila para ver las OC de esa tienda</span></div>
   <div class="tw"><table><thead><tr>${head}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="20" class="empty">Nada en esta tarjeta con estos filtros.</td></tr>`}</tbody></table></div>${n > 300 ? `<div class="pager muted">Mostrando 300 de ${fmt(n)}. Usa los filtros para acotar; Exportar a Excel trae todo.</div>` : ''}</section>`;
}
/* Excel de la tarjeta: hoja Resumen (totales y filtros) + una hoja por vista (Combinaciones, Tiendas, OC, Líneas),
   con las mismas columnas y orden que la pantalla; la vista abierta queda primero. */
async function owKpiExcel() {
  const W = S.ow, R = owDatos(), D = owKpiTablas(R), K = D.K, por = W.kpiPor || K.por, o = D.tot;
  const wb = new ExcelJS.Workbook(); wb.creator = 'Walmart Análisis';
  const F = S.params.formato || {}, hx = v => 'FF' + String(v || '1F2937').replace('#', '').toUpperCase();
  const cab = (row) => { row.eachCell(c => { c.font = { bold: true, color: { argb: hx(F.headerFont || 'FFFFFF') } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hx(F.header) } }; c.alignment = { vertical: 'middle', wrapText: true }; }); row.height = 30; };
  const rs = wb.addWorksheet('Resumen');
  rs.addRow(['OC Walmart · ' + K.t]).font = { bold: true, size: 14 };
  rs.addRow([K.d]);
  rs.addRow(['Entrega del ' + fdate(W.desde) + ' al ' + fdate(W.hasta) + (W.canal ? ' · Canal ' + W.canal : '') + (W.clave ? ' · Clave ' + W.clave : '') + (W.tipo ? ' · ' + W.tipo : '') + (W.q ? ' · Tienda ' + W.q : '')]);
  rs.addRow([]);
  cab(rs.addRow(['Indicador', 'Valor']));
  [['OC', o.nPo], ['Líneas', D.L.length], ['Pedido (u.)', o.oc], ['Venta ciclo (u.)', Math.round(o.venta)], ['FCST ciclo (u.)', o.fcst ? Math.round(o.fcst) : null], ['OC ÷ venta', o.rV], ['OC ÷ FCST', o.rF], ['Sobre pedido (u.)', o.sobre], ['Bajo pedido (u.)', o.falta], ['Sobre pedido (Q a costo)', Math.round(o.qSobre * 100) / 100]]
    .forEach(([l, v]) => { const r = rs.addRow([l, v]); r.getCell(2).numFmt = /÷/.test(l) ? '0%' : /Q a costo/.test(l) ? '#,##0.00' : '#,##0'; });
  rs.getColumn(1).width = 28; rs.getColumn(2).width = 16;
  const orden = [por, ...['comb', 'tienda', 'oc', 'linea'].filter(k => k !== por)];
  for (const k of orden) {
    const T = D.t[k], ws = wb.addWorksheet(T.nom);
    cab(ws.addRow(T.cols.map(c => c[0])));
    T.filas.forEach(x => { const r = ws.addRow(T.cols.map(c => { const v = c[1](x); if (c[2] === 'd') return v ? utcDate(v) : null; if (c[2] === 'n' && v != null) return Math.round(v * 100) / 100; return v == null ? null : v; }));
      T.cols.forEach((c, i) => { const cell = r.getCell(i + 1); if (c[2] === 'n') cell.numFmt = '#,##0'; else if (c[2] === 'p') cell.numFmt = '0%'; else if (c[2] === 'd') cell.numFmt = 'dd/mm/yyyy'; else if (c[2] === 'b') cell.font = { bold: true };
        if (c[0] === 'Sobre u.' && cell.value) cell.font = { color: { argb: 'FFE24B4A' }, bold: true }; if (c[0] === 'Bajo u.' && cell.value) cell.font = { color: { argb: 'FF378ADD' }, bold: true };
        if (c[2] === 'r' && OW_COL[cell.value]) cell.font = { color: { argb: 'FF' + OW_COL[cell.value].slice(1) }, bold: true }; }); });
    if (T.filas.length) { const t = ws.addRow(T.cols.map((c, i) => i === 0 ? 'Total' : null)); t.font = { bold: true };
      T.cols.forEach((c, i) => { if (c[2] === 'n' && /Pedido|Venta|FCST|Sobre|Bajo/.test(c[0])) { const L = ws.getColumn(i + 1).letter; t.getCell(i + 1).value = { formula: `SUBTOTAL(9,${L}2:${L}${T.filas.length + 1})` }; t.getCell(i + 1).numFmt = '#,##0'; } }); }
    T.cols.forEach((c, i) => { ws.getColumn(i + 1).width = c[0] === 'Nombre' ? 26 : c[0] === 'OC' && c[2] === 't' ? 14 : c[0] === 'Resultado' ? 18 : Math.max(9, c[0].length + 3); });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: T.cols.length } };
  }
  const buf = await wb.xlsx.writeBuffer();
  const nom = 'OC Walmart ' + K.t + ' ' + mdy(Core.ymd(new Date())) + '.xlsx';
  try { const h = await showSaveFilePicker({ suggestedName: nom, types: [{ description: 'Excel', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] }); const w = await h.createWritable(); await w.write(buf); await w.close(); toast('Guardado: ' + nom); }
  catch (e) { if (e && e.name === 'AbortError') return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf])); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
}
function owTienda(R) {
  const x = R.tiendas.find(t => t.s === S.ow.tienda);
  if (!x) return `<div class="card pad">Sin OC para esa tienda con estos filtros. <a data-act="owVolver">Volver</a></div>`;
  const l = x.l.slice().sort((a, b) => a.cancel < b.cancel ? -1 : a.cancel > b.cancel ? 1 : a.clave < b.clave ? -1 : 1);
  return `<div class="between" style="margin-top:6px"><div><div class="eyebrow"><a data-act="owVolver">OC Walmart</a> › Tienda</div><h2 style="margin:4px 0">${x.s} ${esc(x.name || '')} <span class="small muted">${esc(x.canal)}${x.formato ? ' · ' + esc(x.formato) : ''}</span></h2></div><button class="btn ghost" data-act="owVolver">Volver</button></div>
   <div class="kpis"><div class="card kpi"><div class="l">OC</div><div class="v">${x.o.nPo}</div></div><div class="card kpi"><div class="l">Pedido</div><div class="v">${fmt(x.o.oc)}</div></div><div class="card kpi"><div class="l">Venta ciclo</div><div class="v">${fmt(x.o.venta, 0)}</div></div><div class="card kpi"><div class="l">OC ÷ venta</div><div class="v">${pct(x.o.rV, 0)}</div></div><div class="card kpi"><div class="l">Sobre pedido</div><div class="v" style="color:${x.o.sobre ? '#E24B4A' : ''}">${fmt(x.o.sobre)}</div></div></div>
   <section class="card"><div class="tw"><table><thead><tr><th>Entrega</th><th>OC</th><th>Tienda</th><th>Formato</th><th>Nombre</th><th>Canal</th><th>Item Nbr</th><th>Clave</th><th class="r">Pedido</th><th class="r">Ciclo (días)</th><th class="r">Venta ciclo</th><th class="r">FCST ciclo</th><th class="r">Empaque</th><th class="r">OH hoy</th><th class="r">Dev. 4 sem</th><th>Resultado</th><th></th></tr></thead><tbody>
   ${l.map(r => `<tr><td data-v="${r.cancel}">${esc(fdate(r.cancel))}</td><td class="small">${esc(r.po)}</td>${tdS(r.s, r.name)}<td>${r.item}</td><td><b>${esc(r.clave)}</b></td><td class="r">${fmt(r.cant)}</td><td class="r">${r.ciclo || '—'}</td><td class="r">${r.venta == null ? '—' : fmt(r.venta, 1)}</td><td class="r">${r.fcst == null ? '—' : fmt(r.fcst, 1)}${r.sobreF ? ' <span title="Arriba del FCST" style="color:#E24B4A">▲</span>' : ''}</td><td class="r">${r.vnpk}</td><td class="r">${r.oh == null ? '—' : fmt(r.oh)}</td><td class="r">${r.devPct ? pct(r.devPct, 1) : '—'}</td><td>${owTag(r.tipo)}</td><td>${S.A && S.A.combos.some(c => c.key === r.s + '|' + r.clave) ? `<a data-det="${r.s}|${esc(r.clave)}">Detalle ›</a>` : ''}</td></tr>`).join('')}
   </tbody></table></div></section>`;
}
async function owExcel() {
  const R = owDatos(), wb = new ExcelJS.Workbook();
  const hoja = (nombre, head, rows) => { const ws = wb.addWorksheet(nombre); ws.addRow(head); rows.forEach(r => ws.addRow(r)); ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } }; head.forEach((h, i) => { ws.getColumn(i + 1).width = Math.max(10, String(h).length + 2); }); ws.views = [{ state: 'frozen', ySplit: 1 }]; return ws; };
  const p = v => v == null ? null : Math.round(v * 10000) / 10000, r1 = v => v == null ? null : Math.round(v * 10) / 10;
  hoja('Por tienda', ['Tienda', 'Formato', 'Nombre', 'Canal', 'OC', 'Pedido', 'Venta ciclo', 'FCST ciclo', 'OC/venta', 'OC/FCST', 'Sobre u', 'Sobre Q', 'Bajo u', 'Dev 4 sem'],
    R.tiendas.sort((a, b) => b.o.sobre - a.o.sobre).map(x => [x.s, api.tienda(x.s).formato || x.formato || '', x.name, x.canal, x.o.nPo, x.o.oc, r1(x.o.venta), r1(x.o.fcst), p(x.o.rV), p(x.o.rF), r1(x.o.sobre), Math.round(x.o.qSobre * 100) / 100, r1(x.o.falta), p(x.dev)]));
  hoja('Por clave', ['Clave', 'Pedido', 'Venta ciclo', 'FCST ciclo', 'OC/venta', 'OC/FCST', 'Sobre u', 'Bajo u'], R.claves.map(x => [x.c, x.o.oc, r1(x.o.venta), r1(x.o.fcst), p(x.o.rV), p(x.o.rF), r1(x.o.sobre), r1(x.o.falta)]));
  hoja('Detalle', ['Entrega', 'OC', 'Tienda', 'Formato', 'Nombre', 'Canal', 'Item', 'Clave', 'Pedido', 'Costo', 'Ciclo días', 'Venta ciclo', 'FCST ciclo', 'Empaque', 'OH hoy', 'Dev 4 sem', 'Resultado', 'Arriba FCST'],
    R.L.map(r => [r.cancel, r.po, r.s, api.tienda(r.s).formato || r.formato || '', r.name, r.canal, r.item, r.clave, r.cant, r.costo, r.ciclo, r.venta, r.fcst, r.vnpk, r.oh, p(r.devPct), r.tipo, r.sobreF ? 'Sí' : '']));
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf])); a.download = 'OC Walmart ' + S.ow.desde + ' al ' + S.ow.hasta + '.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

  function aplicarManual(root) {
    const tab = S.ocTab, ins = Array.from(root.querySelectorAll('input[data-ocman-q]'));
    const cancel = (root.querySelector('input[data-ocman-cancel]') || {}).value || '';
    let n = 0;
    ins.forEach(i => {
      const k = i.dataset.ocmanQ, c = S.A.combos.find(x => x.key === k) || manCombo(k, tab); if (!c || i.value === '') return;
      const q = Math.max(0, Math.round(+i.value || 0)), e = S.ocEdits[k] || (S.ocEdits[k] = {});
      const ex = S.ocExtra.findIndex(x => x.key === k);
      if (q > 0) { e.qty = q; e.incl = true; e.man = true; if (tab === '37' && cancel) e.cancel = cancel; if (c.estado !== 'rojo' && ex < 0) S.ocExtra.push(c.synth ? { key: k, tab } : { key: k }); n++; }
      else { if (c.estado === 'rojo') e.incl = false; else if (ex >= 0) S.ocExtra.splice(ex, 1); }
    });
    if (tab === '37' && cancel) S.ocMan.cancel = cancel;
    saveDraft();
    return n;
  }
  function soloManual() {
    const tab = S.ocTab; let n = 0;
    ocLines().forEach(l => { if (l.tab === tab && !l.extra && l.incl && !(S.ocEdits[l.c.key] || {}).man) { (S.ocEdits[l.c.key] || (S.ocEdits[l.c.key] = {})).incl = false; n++; } });
    saveDraft(); return n;
  }
  const comboOC = k => S.A.combos.find(x => x.key === k) || (() => { const x = S.ocExtra.find(e => e.key === k && e.tab); return x ? manCombo(k, x.tab) : null; })();
  return { vOC, vFcst, aplicarManual, soloManual, comboOC, vOCwm, exportOC, exportFcst, exportFcstWM, owLeer, owExcel, owKpiExcel, fcLines, saveDraft };
};
