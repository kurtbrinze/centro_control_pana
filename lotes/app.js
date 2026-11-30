/* Lotes y Vencimientos · Rinze Studio
   Lote = '0' + (fecha en número de serie de Excel + desfase C1).
   Cada mes va del día 1 al día 1 del mes siguiente, como en "Programacion Lotes.xlsx". */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const DIA = 864e5;

  /* ---------- fechas ---------- */
  const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
  const sumar = (f, n) => new Date(f.getTime() + n * DIA);
  const serial = (f) => Math.round(f.getTime() / DIA) + 25569;
  const p2 = (n) => String(n).padStart(2, '0');
  const fTxt = (f) => p2(f.getUTCDate()) + ' ' + p2(f.getUTCMonth() + 1) + ' ' + f.getUTCFullYear();
  const fCorta = (f) => p2(f.getUTCDate()) + p2(f.getUTCMonth() + 1) + String(f.getUTCFullYear()).slice(2);
  const iso = (f) => f.getUTCFullYear() + '-' + p2(f.getUTCMonth() + 1) + '-' + p2(f.getUTCDate());
  const deIso = (s) => { const [y, m, d] = s.split('-').map(Number); return utc(y, m - 1, d || 1); };
  const claveMes = (y, m) => y + '-' + p2(m + 1);
  const nombreMes = (k) => { const [y, m] = k.split('-').map(Number); return MESES[m - 1] + ' ' + y; };
  const loteDe = (f, desfase) => String(serial(f) + desfase).padStart(6, '0');

  /* ---------- configuración ---------- */
  const CFG = 'rz.lotes.cfg', MESES_K = 'rz.lotes.meses';
  const col = (arriba, nombre, dias) => ({ arriba, nombre, dias });
  const DEFECTO = () => ({
    version: 1,
    desfases: [{ desde: '2017-01', valor: 23 }, { desde: '2023-01', valor: 25 }],
    bloques: [
      { id: 'bodega', nombre: 'Bodega', tipo: 'lotes', cols: [col('DIAS 18', 'VENCIMIENTO 18 D', 18), col('DIAS 21', 'VENCIMIENTO 21 D', 21), col('DIAS 25', 'VENCIMIENTO 25 D', 25), col('DIAS 28', 'VENCIMIENTO 28 D', 28)] },
      { id: 'pl1u', nombre: 'PL1U y CZ5', tipo: 'lotes', cols: [col('PL1U - 16 días', 'VENCIMIENTO', 16), col('CZ5 - 15 días', 'VENCIMIENTO', 15)] },
      { id: 'belca', nombre: 'BELCA', tipo: 'belca', vida: 18, entrega: [2, 4, 6] },
      { id: 'bolsa', nombre: 'Impresión bolsa', tipo: 'lotes', arribaFecha: 'DIAS V', cols: [col('18', 'MUFFIN', 18), col('21', 'HAMBURGUESA', 21), col('25', 'HOT DOG', 25), col('30', 'PALITO', 30), col('15', 'ZEPELIN', 15), col('21', 'PIRUJO', 21), col('', 'FIRMA', null), col('', 'NOTAS', null)] },
      { id: 'sandwich', nombre: 'Sandwich', tipo: 'lotes', cols: [col('DIAS 18', 'VENCIMIENTO 18 D', 18), col('DIAS 21', 'VENCIMIENTO 21 D', 21), col('DIAS 25', 'VENCIMIENTO 25 D', 25), col('', 'INGRESA', null), col('', 'VERIFICA', null)] },
      { id: 'z18', nombre: 'Planta Zona 18', tipo: 'lotes', cols: [col('DIAS 18', 'VENCIMIENTO 18 D', 18), col('DIAS 21', 'VENCIMIENTO 21 D', 21), col('DIAS 25', 'VENCIMIENTO 25 D', 25), col('DIAS 30', 'VENCIMIENTO 30 D', 30)] },
    ],
    hojas: [
      { id: 'bodega', nombre: 'Bodega', copias: 2, sufijo: '', nota: '', bloques: ['bodega'] },
      { id: 'gerencia', nombre: 'Gerencia Operaciones', copias: 1, sufijo: '', nota: '', bloques: ['bodega', 'pl1u'] },
      { id: 'empacadora', nombre: 'Empacadora y Gerencia Operaciones', copias: 1, sufijo: '', nota: '', bloques: ['pl1u', 'belca'] },
      { id: 'bolsa', nombre: 'Impresión Bolsa', copias: 1, sufijo: '', nota: 'IMPRESION BOLSA', bloques: ['bolsa'] },
      { id: 'sandwich', nombre: 'Empaque Sandwich', copias: 1, sufijo: 'SANDWICH', nota: '', bloques: ['sandwich'] },
      { id: 'z18', nombre: 'Planta Z18', copias: 1, sufijo: 'ZONA 18', nota: '', bloques: ['z18'] },
    ],
  });
  const leerJ = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
  const guardarJ = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  let cfg = leerJ(CFG, null) || DEFECTO();
  let meses = leerJ(MESES_K, {});
  const copia = (o) => JSON.parse(JSON.stringify(o));

  function desfaseDe(k, lista = cfg.desfases) {
    let v = 25;
    [...lista].sort((a, b) => a.desde.localeCompare(b.desde)).forEach((d) => { if (d.desde <= k) v = Number(d.valor); });
    return v;
  }
  /* Lo que leen el Centro y la Agenda: los desfases y el de cada mes guardado. */
  function publicar() {
    const porMes = {}; Object.keys(meses).forEach((k) => { porMes[k] = meses[k].desfase; });
    guardarJ('rz.lotes.desfases', { desfases: cfg.desfases, meses: porMes });
    try { if (parent !== window) parent.postMessage({ tipo: 'cc:lotes', desfases: cfg.desfases, meses: porMes }, '*'); } catch (_) {}
  }
  function guardarCfg() { guardarJ(CFG, cfg); publicar(); guardarCfgCarpeta(); }

  /* ---------- carpeta Lotes (opcional, laptop) ---------- */
  const DB = 'centro_lotes', STORE = 'carpetas';
  const soporta = () => typeof window.showDirectoryPicker === 'function';
  const db = () => new Promise((ok, mal) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  async function leerHandle() { try { const d = await db(); return await new Promise((ok) => { const r = d.transaction(STORE).objectStore(STORE).get('lotes'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch (_) { return null; } }
  async function guardarHandle(h) { const d = await db(); return new Promise((ok, mal) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(h, 'lotes'); t.oncomplete = ok; t.onerror = () => mal(t.error); }); }
  let carpeta = null;
  async function permiso(pedir) {
    if (!carpeta) return 'sin';
    let p = 'prompt';
    try { p = await carpeta.queryPermission({ mode: 'readwrite' }); if (p !== 'granted' && pedir) p = await carpeta.requestPermission({ mode: 'readwrite' }); } catch (_) {}
    return p === 'granted' ? 'ok' : 'pedir';
  }
  async function escribir(ruta, datos) {
    const partes = ruta.split('/'); const nombre = partes.pop();
    let d = carpeta; for (const p of partes) d = await d.getDirectoryHandle(p, { create: true });
    const fh = await d.getFileHandle(nombre, { create: true });
    const w = await fh.createWritable(); await w.write(datos); await w.close();
  }
  async function guardarCfgCarpeta() {
    if ((await permiso(false)) !== 'ok') return;
    try { await escribir('Historial/lotes-config.json', JSON.stringify(cfg, null, 2)); } catch (_) {}
  }
  async function leerCarpeta() {
    /* Al elegir la carpeta, trae lo que ya haya guardado (otra laptop o navegador). */
    if ((await permiso(false)) !== 'ok') return 0;
    let n = 0;
    try {
      const h = await carpeta.getDirectoryHandle('Historial');
      for await (const [nom, fh] of h.entries()) {
        if (fh.kind !== 'file') continue;
        const m = nom.match(/^Lotes (\d{4}-\d{2})\.json$/);
        if (m && !meses[m[1]]) { try { meses[m[1]] = JSON.parse(await (await fh.getFile()).text()); n++; } catch (_) {} }
        if (nom === 'lotes-config.json' && !localStorage.getItem(CFG)) { try { cfg = JSON.parse(await (await fh.getFile()).text()); } catch (_) {} }
      }
    } catch (_) {}
    if (n) guardarJ(MESES_K, meses);
    return n;
  }

  /* ---------- generar un mes ---------- */
  /* Un mes guardado se muestra tal como quedó; uno nuevo se arma con los ajustes actuales. */
  const est = { y: 0, m: 0, hoja: 'bodega', borrador: {} };
  { const h = new Date(); est.y = h.getFullYear(); est.m = h.getMonth(); }
  const kAct = () => claveMes(est.y, est.m);

  function datosMes(k) {
    if (meses[k]) return meses[k];
    if (!est.borrador[k]) {
      const [y, m] = k.split('-').map(Number);
      const bel = cfg.bloques.find((b) => b.tipo === 'belca');
      const entregas = [];
      if (bel) for (let f = utc(y, m - 1, 1); f <= utc(y, m, 1); f = sumar(f, 1)) if (bel.entrega.includes(f.getUTCDay())) entregas.push(iso(f));
      est.borrador[k] = { mes: k, desfase: desfaseDe(k), bloques: copia(cfg.bloques), hojas: copia(cfg.hojas), entregas, guardado: null };
    }
    return est.borrador[k];
  }
  function filas(k) {
    const [y, m] = k.split('-').map(Number);
    const r = []; for (let f = utc(y, m - 1, 1); f <= utc(y, m, 1); f = sumar(f, 1)) r.push(f);
    return r;
  }
  /* Tabla de un bloque: { arriba:[], cab:[], filas:[{celdas:[], cls}] } */
  function tablaBloque(b, d) {
    const fs = filas(d.mes);
    if (b.tipo === 'belca') {
      const ent = new Set(d.entregas);
      return {
        arriba: ['', '', '', b.vida ? 'DIAS ' + b.vida : ''], cab: ['DIA', 'ENTREGA', 'LOTE', 'VENCIMIENTO'], belca: true, titulo: 'BELCA',
        filas: fs.map((f) => {
          const e = ent.has(iso(f)), l = sumar(f, -1);
          return { iso: iso(f), cls: e ? 'en' : 'gr', celdas: [e ? DIAS[f.getUTCDay()] : '', fTxt(f), fCorta(l), fTxt(sumar(l, Number(b.vida) || 0))] };
        }),
      };
    }
    return {
      arriba: [b.arribaFecha || '', '', ...b.cols.map((c) => c.arriba || '')],
      cab: ['FECHA', 'LOTE', ...b.cols.map((c) => c.nombre)],
      vacias: b.cols.map((c, i) => (c.dias == null || c.dias === '' ? i + 2 : -1)).filter((i) => i >= 0),
      filas: fs.map((f) => ({ cls: '', celdas: [fTxt(f), loteDe(f, d.desfase), ...b.cols.map((c) => (c.dias == null || c.dias === '' ? '' : fTxt(sumar(f, Number(c.dias)))))] })),
    };
  }
  const tituloHoja = (h, k) => ({ t: ('LOTES Y FECHAS VENCIMIENTO ' + (h.sufijo || '')).trim(), mes: MESES[Number(k.split('-')[1]) - 1].toUpperCase(), nota: h.nota || '' });

  /* ---------- pestaña Mes ---------- */
  function pintarMes() {
    const k = kAct(), d = datosMes(k), guardado = !!meses[k];
    const h = d.hojas.find((x) => x.id === est.hoja) || d.hojas[0]; est.hoja = h ? h.id : '';
    const totalPag = d.hojas.reduce((s, x) => s + (Number(x.copias) || 0), 0);
    $('#t-mes').innerHTML = `
      <div class="card">
        <div class="top">
          <div class="mesnav"><button class="ib" id="mAnt" aria-label="Mes anterior">‹</button><b>${esc(nombreMes(k))}</b><button class="ib" id="mSig" aria-label="Mes siguiente">›</button></div>
          <span class="fila" style="gap:6px"><span class="muted">Desfase C1</span><input class="num" id="mDes" type="number" value="${d.desfase}" ${guardado ? 'disabled' : ''}></span>
          ${guardado ? `<span class="pill g">Guardado ${esc(new Date(d.guardado).toLocaleDateString('es-GT', { day: 'numeric', month: 'short', year: 'numeric' }))}</span>` : '<span class="pill a">Sin guardar</span>'}
          <span style="flex:1"></span>
          ${guardado ? '<button class="btn sec" id="mEditar">Volver a armar</button>' : '<button class="btn sec" id="mGuardar">Guardar mes</button>'}
          <button class="btn" id="mPdf">PDF para imprimir · ${totalPag} pág.</button>
        </div>
        <p class="ayuda">${guardado ? 'Mes guardado: se muestra tal como quedó.' : 'El desfase que cambies aquí se aplica desde este mes en adelante.'}</p>
        <div class="chips">${d.hojas.map((x) => `<button data-h="${esc(x.id)}" class="${x.id === est.hoja ? 'on' : ''}">${esc(x.nombre)}<small>×${esc(x.copias)}</small></button>`).join('')}</div>
        ${h ? papelHoja(h, d) : '<p class="muted">No hay hojas. Agrégalas en Ajustes.</p>'}
        ${h && h.bloques.some((id) => (d.bloques.find((b) => b.id === id) || {}).tipo === 'belca') ? `<p class="ayuda">BELCA: toca un día para marcarlo o quitarlo como día de entrega (negrita = entrega, gris = no hay entrega). ${guardado ? 'Para cambiarlo en un mes guardado usa “Volver a armar”.' : ''}</p>` : ''}
        <p class="msg" id="mMsg"></p>
      </div>`;
    $('#mAnt').onclick = () => { est.m--; if (est.m < 0) { est.m = 11; est.y--; } pintarMes(); };
    $('#mSig').onclick = () => { est.m++; if (est.m > 11) { est.m = 0; est.y++; } pintarMes(); };
    $$('.chips button[data-h]').forEach((b) => { b.onclick = () => { est.hoja = b.dataset.h; pintarMes(); }; });
    const ides = $('#mDes');
    ides.onchange = () => {
      const v = parseInt(ides.value, 10); if (!isFinite(v)) return;
      /* Desde este mes en adelante: quita los cambios posteriores y deja éste. */
      cfg.desfases = cfg.desfases.filter((x) => x.desde < k); cfg.desfases.push({ desde: k, valor: v });
      guardarCfg(); Object.keys(est.borrador).forEach((x) => { if (x >= k) est.borrador[x].desfase = desfaseDe(x); });
      pintarMes(); msg('Desfase ' + v + ' desde ' + nombreMes(k) + '.');
    };
    if (!guardado) $$('tr.bel').forEach((tr) => { tr.onclick = () => { const i = d.entregas.indexOf(tr.dataset.f); if (i >= 0) d.entregas.splice(i, 1); else d.entregas.push(tr.dataset.f); d.entregas.sort(); pintarMes(); }; });
    const bg = $('#mGuardar'); if (bg) bg.onclick = () => guardarMes(k);
    const be = $('#mEditar'); if (be) be.onclick = () => {
      if (!confirm('Se vuelve a armar ' + nombreMes(k) + ' con los ajustes actuales (columnas, días y desfase). Lo guardado se reemplaza cuando vuelvas a guardar. ¿Seguir?')) return;
      const viejo = meses[k]; delete est.borrador[k]; const nd = datosMes(k); nd.entregas = viejo.entregas.slice(); nd._antes = viejo; delete meses[k]; guardarJ(MESES_K, meses); pintarMes();
    };
    $('#mPdf').onclick = () => pdfMes(k).catch((e) => msg('No se pudo crear el PDF: ' + e.message, true));
  }
  function msg(t, err) { const el = $('#mMsg'); if (el) { el.textContent = t; el.className = 'msg' + (err ? ' err' : ''); } }

  function papelHoja(h, d) {
    const t = tituloHoja(h, d.mes);
    const bl = h.bloques.map((id) => d.bloques.find((b) => b.id === id)).filter(Boolean);
    return `<div class="papel"><h3>${t.nota ? `<span class="nota">${esc(t.nota)}</span>` : ''}${esc(t.t)}<b>${esc(t.mes)}</b></h3><div class="blqs">${bl.map((b) => {
      const x = tablaBloque(b, d);
      const arr = x.belca ? ['BELCA', t.mes, '', x.arriba[3]] : x.arriba;
      return `<table class="pp"><thead><tr class="arr">${arr.map((a, i) => `<th${x.belca && i < 2 ? ' style="font-weight:800;font-size:12px;color:#111"' : ''}>${esc(a)}</th>`).join('')}</tr><tr class="tit">${x.cab.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${x.filas.map((f) =>
        `<tr class="${f.cls}${x.belca ? ' bel' : ''}"${x.belca ? ` data-f="${f.iso}"` : ''}>${f.celdas.map((c, i) => `<td class="${(!x.belca && i === 1) || (x.belca && i === 2) ? 'lt' : ''}${(x.vacias || []).includes(i) ? ' vac' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    }).join('')}</div></div>`;
  }

  async function guardarMes(k) {
    const d = datosMes(k); d.guardado = new Date().toISOString(); delete d._antes;
    meses[k] = copia(d); delete est.borrador[k]; guardarJ(MESES_K, meses); publicar();
    let extra = '';
    if ((await permiso(false)) === 'ok') {
      try { await escribir('Historial/Lotes ' + k + '.json', JSON.stringify(meses[k], null, 2)); await escribir('Historial/Lotes ' + k + '.pdf', armarPdf(meses[k]).output('blob')); extra = ' También quedó en la carpeta, en Historial.'; } catch (e) { extra = ' No se pudo escribir en la carpeta: ' + e.message; }
    } else if (soporta()) extra = ' Elige la carpeta Lotes en Ajustes para guardar también el PDF y el respaldo ahí.';
    pintarMes(); msg(nombreMes(k) + ' guardado en el historial.' + extra);
  }

  /* ---------- PDF ---------- */
  /* Carta vertical. Cada hoja sale tantas veces como copias tenga; los bloques van lado a lado. */
  function armarPdf(d, soloHoja) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait' });
    const W = 612, H = 792, M = 28, SEP = 14;
    let primera = true;
    const hojas = soloHoja ? d.hojas.filter((h) => h.id === soloHoja) : d.hojas;
    hojas.forEach((h) => {
      const bl = h.bloques.map((id) => d.bloques.find((b) => b.id === id)).filter(Boolean).map((b) => tablaBloque(b, d));
      if (!bl.length) return;
      for (let c = 0; c < Math.max(1, Number(h.copias) || 0); c++) {
        if (!primera) doc.addPage(); primera = false;
        const t = tituloHoja(h, d.mes);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor(0);
        const w1 = doc.getTextWidth(t.t + '   '); doc.setFont('helvetica', 'bold'); const w2 = doc.getTextWidth(t.mes);
        const x0 = (W - w1 - w2) / 2;
        doc.setFont('helvetica', 'normal'); doc.text(t.t, x0, M + 10); doc.setFont('helvetica', 'bold'); doc.text(t.mes, x0 + w1, M + 10);
        if (t.nota) { doc.setFontSize(8); doc.text(t.nota, W - M, M + 10, { align: 'right' }); }
        const ncol = bl.reduce((s, x) => s + x.cab.length, 0);
        const ancho = W - 2 * M - SEP * (bl.length - 1);
        const cw = Math.min(92, ancho / ncol);
        const fs = Math.max(5.5, Math.min(10.5, cw / 6.2));
        const total = cw * ncol + SEP * (bl.length - 1);
        let x = (W - total) / 2;
        const top = M + 26;
        const nf = bl[0].filas.length;
        const altoFila = Math.max(fs * 1.55, Math.min(21, (H - top - M - fs * 5) / nf));
        bl.forEach((b) => {
          const arr = b.belca ? ['BELCA', t.mes, '', b.arriba[3]] : b.arriba;
          const head = [arr.map((a, i) => ({ content: a, styles: { lineWidth: 0, fontStyle: b.belca && i < 2 ? 'bold' : 'normal', fontSize: b.belca && i < 2 ? fs : fs * 0.82, textColor: b.belca && i < 2 ? 0 : 60, fillColor: false } })), b.cab];
          const body = b.filas.map((f) => f.celdas.map((v) => ({ content: v, styles: f.cls === 'gr' ? { textColor: 150 } : f.cls === 'en' ? { fontStyle: 'bold' } : {} })));
          const cs = {}; b.cab.forEach((_, i) => { cs[i] = { cellWidth: cw, fontStyle: (!b.belca && i === 1) || (b.belca && i === 2) ? 'bold' : undefined }; });
          const y = top;
          doc.autoTable({
            head, body, startY: y, margin: { left: x, right: 0, top: M, bottom: M }, tableWidth: cw * b.cab.length, theme: 'grid', pageBreak: 'avoid', rowPageBreak: 'avoid',
            styles: { font: 'helvetica', fontSize: fs, halign: 'center', valign: 'middle', cellPadding: { top: 1, bottom: 1, left: 1.5, right: 1.5 }, lineColor: 20, lineWidth: 0.6, textColor: 15, minCellHeight: altoFila, overflow: 'linebreak' },
            headStyles: { fillColor: 238, textColor: 0, fontStyle: 'bold', minCellHeight: fs * 1.6, fontSize: fs * 0.84 },
            columnStyles: cs,
          });
          x += cw * b.cab.length + SEP;
        });
      }
    });
    return doc;
  }
  async function pdfMes(k) {
    const d = datosMes(k);
    const doc = armarPdf(d);
    const nombre = 'Lotes ' + k + '.pdf';
    const url = URL.createObjectURL(doc.output('blob'));
    /* Abre el PDF para imprimir; si el navegador lo bloquea, lo descarga. */
    const w = window.open(url, '_blank');
    if (!w) { const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    msg('PDF listo: ' + d.hojas.reduce((s, h) => s + (Number(h.copias) || 0), 0) + ' páginas con las copias incluidas.' + (meses[k] ? '' : ' Recuerda guardar el mes para dejarlo en el historial.'));
  }

  /* ---------- Buscar lote ---------- */
  function pintarBuscar() {
    $('#t-buscar').innerHTML = `<div class="card"><h2>Buscar por lote o por fecha</h2><p class="sub">Escribe un lote (046352), un lote BELCA (311026) o una fecha.</p>
      <div class="busca"><input class="tx" id="bQ" placeholder="046352 · 311026 · 2026-11-01"><input class="tx" id="bF" type="date" style="max-width:170px"></div><div class="res" id="bRes"></div></div>`;
    const ir = () => buscar($('#bQ').value.trim(), $('#bF').value);
    $('#bQ').oninput = ir; $('#bF').onchange = () => { $('#bQ').value = ''; ir(); };
  }
  function detalleFecha(f, motivo) {
    const k = claveMes(f.getUTCFullYear(), f.getUTCMonth());
    const d = meses[k] || datosMes(k);
    const lote = loteDe(f, d.desfase);
    const filasV = d.bloques.filter((b) => b.tipo === 'lotes').flatMap((b) => b.cols.filter((c) => c.dias != null && c.dias !== '').map((c) => [b.nombre, c.arriba && !/^(DIAS\s*)?\d+$/i.test(c.arriba) ? c.arriba : c.nombre, c.dias, fTxt(sumar(f, Number(c.dias)))]));
    const bel = d.bloques.find((b) => b.tipo === 'belca');
    return `<div class="card" style="background:var(--s2)"><div class="kpis"><div class="kpi"><small>Fecha</small><b>${DIAS[f.getUTCDay()]} ${fTxt(f)}</b></div><div class="kpi"><small>Lote</small><b>${lote}</b></div><div class="kpi"><small>Desfase</small><b>${d.desfase}</b></div>${bel ? `<div class="kpi"><small>BELCA (entrega ${fTxt(sumar(f, 1))})</small><b>${fCorta(f)}</b></div>` : ''}</div>
      ${motivo ? `<p class="muted" style="margin:0 0 8px">${esc(motivo)}</p>` : ''}
      <table class="tb"><thead><tr><th>Bloque</th><th>Columna</th><th class="r">Días</th><th>Vence</th></tr></thead><tbody>${filasV.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td class="r">${r[2]}</td><td><b>${r[3]}</b></td></tr>`).join('')}
      ${bel ? `<tr><td>BELCA</td><td>Lote ${fCorta(f)} · entrega ${fTxt(sumar(f, 1))}</td><td class="r">${bel.vida}</td><td><b>${fTxt(sumar(f, Number(bel.vida)))}</b></td></tr>` : ''}</tbody></table></div>`;
  }
  function buscar(q, fd) {
    const el = $('#bRes'); const out = [];
    if (fd) out.push(detalleFecha(deIso(fd), ''));
    else if (/^\d{4}-\d{2}-\d{2}$/.test(q)) out.push(detalleFecha(deIso(q), ''));
    else if (/^\d{5,6}$/.test(q)) {
      const n = parseInt(q, 10);
      /* Lote normal: prueba cada desfase y se queda con la fecha cuyo mes usa ese desfase. */
      const vistos = new Set();
      const vals = [...new Set([...cfg.desfases.map((x) => Number(x.valor)), ...Object.values(meses).map((m) => m.desfase)])];
      vals.forEach((v) => {
        const f = new Date((n - v - 25569) * DIA); if (isNaN(f) || f.getUTCFullYear() < 2015 || f.getUTCFullYear() > 2050) return;
        const k = claveMes(f.getUTCFullYear(), f.getUTCMonth());
        const dv = meses[k] ? meses[k].desfase : desfaseDe(k);
        if (dv === v && !vistos.has(iso(f))) { vistos.add(iso(f)); out.push(detalleFecha(f, 'Lote de producción ' + q)); }
      });
      if (q.length === 6) {
        const d = +q.slice(0, 2), m = +q.slice(2, 4), y = 2000 + +q.slice(4, 6);
        const f = utc(y, m - 1, d);
        if (f.getUTCDate() === d && f.getUTCMonth() === m - 1) out.push(detalleFecha(f, 'Como lote BELCA ' + q + ' (fecha del día anterior a la entrega)'));
      }
      if (!out.length) out.push('<p class="muted">No encontré una fecha para ese lote.</p>');
    } else if (q) out.push('<p class="muted">Escribe 6 dígitos o una fecha.</p>');
    el.innerHTML = out.join('');
  }

  /* ---------- Historial ---------- */
  function pintarHistorial() {
    const ks = Object.keys(meses).sort().reverse();
    $('#t-historial').innerHTML = `<div class="card"><h2>Meses guardados</h2><p class="sub">Cada mes queda tal como se imprimió: desfase, columnas y días de entrega BELCA.</p>
      ${ks.length ? `<table class="tb"><thead><tr><th>Mes</th><th class="r">Desfase</th><th>Primer lote</th><th>Último lote</th><th>Guardado</th><th></th></tr></thead><tbody>${ks.map((k) => {
        const d = meses[k], fs = filas(k);
        return `<tr><td><b>${esc(nombreMes(k))}</b></td><td class="r">${d.desfase}</td><td>${loteDe(fs[0], d.desfase)}</td><td>${loteDe(fs[fs.length - 1], d.desfase)}</td><td class="muted">${esc(new Date(d.guardado).toLocaleString('es-GT', { dateStyle: 'medium', timeStyle: 'short' }))}</td>
          <td class="r" style="white-space:nowrap"><button class="btn sec mini" data-ver="${k}">Ver</button> <button class="btn sec mini" data-pdf="${k}">PDF</button> <button class="btn sec mini" data-del="${k}">Quitar</button></td></tr>`;
      }).join('')}</tbody></table>` : '<p class="muted">Todavía no hay meses guardados. Arma el mes en la pestaña Mes y toca “Guardar mes”.</p>'}</div>`;
    $$('[data-ver]').forEach((b) => { b.onclick = () => { const [y, m] = b.dataset.ver.split('-').map(Number); est.y = y; est.m = m - 1; tab('mes'); }; });
    $$('[data-pdf]').forEach((b) => { b.onclick = () => { const [y, m] = b.dataset.pdf.split('-').map(Number); est.y = y; est.m = m - 1; tab('mes'); pdfMes(b.dataset.pdf); }; });
    $$('[data-del]').forEach((b) => { b.onclick = () => { if (!confirm('¿Quitar ' + nombreMes(b.dataset.del) + ' del historial? El archivo de la carpeta se queda.')) return; delete meses[b.dataset.del]; guardarJ(MESES_K, meses); publicar(); pintarHistorial(); }; });
  }

  /* ---------- Ajustes ---------- */
  function pintarAjustes() {
    const opc = (sel) => cfg.bloques.map((b) => `<option value="${esc(b.id)}"${b.id === sel ? ' selected' : ''}>${esc(b.nombre)}</option>`).join('');
    $('#t-ajustes').innerHTML = `
      <div class="card"><h2>Carpeta Lotes</h2><p class="sub">G:\\OneDrive\\Documents\\Panaderia\\Lotes · al guardar un mes deja ahí, en Historial, su PDF y un respaldo.</p><div class="carpeta" id="aCarp"></div></div>
      <div class="card"><h2>Desfase C1</h2><p class="sub">Desde qué mes aplica cada valor. Los meses guardados conservan el suyo.</p>
        <table class="tb edit" style="max-width:420px"><thead><tr><th>Desde (mes)</th><th class="r">Desfase</th><th></th></tr></thead><tbody>${[...cfg.desfases].sort((a, b) => a.desde.localeCompare(b.desde)).map((x, i) => `<tr><td><input class="tx" type="month" data-dd="${i}" value="${esc(x.desde)}"></td><td class="r"><input class="num" type="number" data-dv="${i}" value="${x.valor}"></td><td class="r"><button class="btn sec mini" data-dx="${i}">Quitar</button></td></tr>`).join('')}</tbody></table>
        <div class="fila" style="margin-top:8px"><button class="btn sec mini" id="aDesMas">Agregar cambio</button></div></div>
      <div class="card"><h2>Tablas y días de vida</h2><p class="sub">Cada tabla tiene sus columnas. Días vacío = columna en blanco (FIRMA, NOTAS, INGRESA…). Los cambios se usan en los meses que armes desde ahora.</p>
        ${cfg.bloques.map((b, bi) => `<div class="bq"><h4><input class="tx" data-bn="${bi}" value="${esc(b.nombre)}">${b.tipo === 'belca' ? '<span class="pill">Entregas</span>' : ''}<span style="flex:1"></span><button class="btn sec mini" data-bx="${bi}">Quitar tabla</button></h4>
          ${b.tipo === 'belca' ? `<div class="fila"><span class="muted">Días de vida</span><input class="num" type="number" data-bv="${bi}" value="${b.vida}"><span class="muted" style="margin-left:12px">Entrega por defecto</span>${[1, 2, 3, 4, 5, 6, 0].map((dd) => `<label class="ck"><input type="checkbox" data-be="${bi}:${dd}"${b.entrega.includes(dd) ? ' checked' : ''}>${DIAS[dd].slice(0, 3)}</label>`).join('')}</div>
            <p class="ayuda">Lote = día anterior a la entrega (ddmmaa). Vence = lote + días de vida, como en el Excel.</p>`
          : `<table class="tb edit"><thead><tr><th>Texto arriba</th><th>Encabezado</th><th class="r">Días</th><th></th></tr></thead><tbody>${b.cols.map((c, ci) => `<tr><td><input class="tx" data-ca="${bi}:${ci}" value="${esc(c.arriba)}"></td><td><input class="tx" data-cn="${bi}:${ci}" value="${esc(c.nombre)}"></td><td class="r"><input class="num" type="number" data-cd="${bi}:${ci}" value="${c.dias == null ? '' : c.dias}" placeholder="—"></td>
              <td class="r" style="white-space:nowrap"><button class="btn sec mini" data-cu="${bi}:${ci}" title="Subir">↑</button> <button class="btn sec mini" data-cx="${bi}:${ci}">Quitar</button></td></tr>`).join('')}</tbody></table>
            <div class="fila" style="margin-top:8px"><button class="btn sec mini" data-cm="${bi}">Agregar columna</button></div>`}</div>`).join('')}
        <div class="fila"><button class="btn sec mini" id="aBlqMas">Nueva tabla</button></div></div>
      <div class="card"><h2>Hojas para imprimir</h2><p class="sub">Qué tablas lleva cada hoja y cuántas copias salen en el PDF.</p>
        <table class="tb edit"><thead><tr><th>Hoja</th><th class="r">Copias</th><th>Título (después de LOTES Y FECHAS VENCIMIENTO)</th><th>Nota a la derecha</th><th>Tablas (en orden)</th><th></th></tr></thead><tbody>${cfg.hojas.map((h, hi) => `<tr>
          <td><input class="tx" data-hn="${hi}" value="${esc(h.nombre)}"></td><td class="r"><input class="num" type="number" min="0" data-hc="${hi}" value="${h.copias}"></td>
          <td><input class="tx" data-hs="${hi}" value="${esc(h.sufijo)}"></td><td><input class="tx" data-ho="${hi}" value="${esc(h.nota)}"></td>
          <td style="white-space:nowrap">${h.bloques.map((id, j) => `<select data-hb="${hi}:${j}">${opc(id)}<option value="">— quitar —</option></select>`).join(' ')} ${h.bloques.length < 3 ? `<select data-hb="${hi}:${h.bloques.length}"><option value="">+ tabla</option>${opc('')}</select>` : ''}</td>
          <td class="r"><button class="btn sec mini" data-hx="${hi}">Quitar</button></td></tr>`).join('')}</tbody></table>
        <div class="fila" style="margin-top:8px"><button class="btn sec mini" id="aHojaMas">Nueva hoja</button><span style="flex:1"></span><button class="btn sec mini" id="aReset">Volver a los valores del Excel</button></div></div>`;
    pintarCarpeta();
    const P = (s) => s.split(':').map(Number);
    const cambio = (sel, fn, ev = 'change') => $$(sel).forEach((el) => el.addEventListener(ev, () => { fn(el); guardarCfg(); limpiarBorradores(); }));
    const rep = (sel, fn) => $$(sel).forEach((el) => { el.onclick = () => { fn(el); guardarCfg(); limpiarBorradores(); pintarAjustes(); }; });
    const ord = () => [...cfg.desfases].sort((a, b) => a.desde.localeCompare(b.desde));
    cambio('[data-dd]', (el) => { const o = ord(); o[+el.dataset.dd].desde = el.value || o[+el.dataset.dd].desde; cfg.desfases = o; });
    cambio('[data-dv]', (el) => { const o = ord(); o[+el.dataset.dv].valor = parseInt(el.value, 10) || 0; cfg.desfases = o; });
    rep('[data-dx]', (el) => { const o = ord(); o.splice(+el.dataset.dx, 1); cfg.desfases = o.length ? o : [{ desde: '2017-01', valor: 25 }]; });
    rep('#aDesMas', () => { cfg.desfases.push({ desde: kAct(), valor: desfaseDe(kAct()) }); });
    cambio('[data-bn]', (el) => { cfg.bloques[+el.dataset.bn].nombre = el.value; });
    cambio('[data-bv]', (el) => { cfg.bloques[+el.dataset.bv].vida = parseInt(el.value, 10) || 0; });
    cambio('[data-be]', (el) => { const [bi, dd] = P(el.dataset.be); const b = cfg.bloques[bi]; b.entrega = b.entrega.filter((x) => x !== dd); if (el.checked) b.entrega.push(dd); });
    cambio('[data-ca]', (el) => { const [bi, ci] = P(el.dataset.ca); cfg.bloques[bi].cols[ci].arriba = el.value; });
    cambio('[data-cn]', (el) => { const [bi, ci] = P(el.dataset.cn); cfg.bloques[bi].cols[ci].nombre = el.value; });
    cambio('[data-cd]', (el) => { const [bi, ci] = P(el.dataset.cd); const v = el.value.trim(); cfg.bloques[bi].cols[ci].dias = v === '' ? null : parseInt(v, 10); });
    rep('[data-cu]', (el) => { const [bi, ci] = P(el.dataset.cu); const c = cfg.bloques[bi].cols; if (ci > 0) [c[ci - 1], c[ci]] = [c[ci], c[ci - 1]]; });
    rep('[data-cx]', (el) => { const [bi, ci] = P(el.dataset.cx); cfg.bloques[bi].cols.splice(ci, 1); });
    rep('[data-cm]', (el) => { cfg.bloques[+el.dataset.cm].cols.push(col('DIAS 18', 'VENCIMIENTO 18 D', 18)); });
    rep('[data-bx]', (el) => { const b = cfg.bloques[+el.dataset.bx]; if (!confirm('¿Quitar la tabla ' + b.nombre + '? Se quita también de las hojas.')) return; cfg.bloques.splice(+el.dataset.bx, 1); cfg.hojas.forEach((h) => { h.bloques = h.bloques.filter((x) => x !== b.id); }); });
    rep('#aBlqMas', () => { cfg.bloques.push({ id: 'b' + Date.now().toString(36), nombre: 'Nueva tabla', tipo: 'lotes', cols: [col('DIAS 18', 'VENCIMIENTO 18 D', 18)] }); });
    cambio('[data-hn]', (el) => { cfg.hojas[+el.dataset.hn].nombre = el.value; });
    cambio('[data-hc]', (el) => { cfg.hojas[+el.dataset.hc].copias = Math.max(0, parseInt(el.value, 10) || 0); });
    cambio('[data-hs]', (el) => { cfg.hojas[+el.dataset.hs].sufijo = el.value; });
    cambio('[data-ho]', (el) => { cfg.hojas[+el.dataset.ho].nota = el.value; });
    $$('[data-hb]').forEach((el) => { el.onchange = () => { const [hi, j] = P(el.dataset.hb); const h = cfg.hojas[hi]; if (el.value) h.bloques[j] = el.value; else h.bloques.splice(j, 1); guardarCfg(); limpiarBorradores(); pintarAjustes(); }; });
    rep('[data-hx]', (el) => { cfg.hojas.splice(+el.dataset.hx, 1); });
    rep('#aHojaMas', () => { cfg.hojas.push({ id: 'h' + Date.now().toString(36), nombre: 'Nueva hoja', copias: 1, sufijo: '', nota: '', bloques: [cfg.bloques[0] ? cfg.bloques[0].id : ''] }); });
    $('#aReset').onclick = () => { if (!confirm('¿Volver columnas, hojas y desfases a como están en el Excel? El historial no se toca.')) return; cfg = DEFECTO(); guardarCfg(); limpiarBorradores(); pintarAjustes(); };
  }
  function limpiarBorradores() {
    /* Los meses sin guardar se vuelven a armar con los ajustes nuevos, conservando las entregas marcadas. */
    Object.keys(est.borrador).forEach((k) => { const e = est.borrador[k].entregas; delete est.borrador[k]; datosMes(k).entregas = e; });
  }
  async function pintarCarpeta() {
    const el = $('#aCarp'); if (!el) return;
    if (!soporta()) { el.innerHTML = '<span class="muted">Este navegador no permite elegir carpetas. Usa Chrome o Edge en la laptop. Todo lo demás funciona igual.</span>'; return; }
    const p = await permiso(false);
    if (p === 'sin') el.innerHTML = '<span>Sin carpeta elegida.</span><button class="btn" id="cElegir">Elegir carpeta Lotes</button>';
    else if (p === 'pedir') el.innerHTML = `<span>Carpeta <b>${esc(carpeta.name)}</b> · falta dar permiso.</span><button class="btn" id="cPermiso">Dar permiso</button><button class="btn sec mini" id="cElegir">Cambiar</button>`;
    else el.innerHTML = `<span class="pill g">Lista</span><span>Carpeta <b>${esc(carpeta.name)}</b></span><button class="btn sec mini" id="cElegir">Cambiar</button>`;
    const b1 = $('#cElegir'), b2 = $('#cPermiso');
    if (b1) b1.onclick = async () => { try { carpeta = await window.showDirectoryPicker({ id: 'centro_lotes', mode: 'readwrite' }); await guardarHandle(carpeta); const n = await leerCarpeta(); await guardarCfgCarpeta(); pintarCarpeta(); if (n) alert(n + ' mes(es) traídos del historial de la carpeta.'); } catch (_) {} };
    if (b2) b2.onclick = async () => { if ((await permiso(true)) === 'ok') { await leerCarpeta(); pintarCarpeta(); } };
  }

  /* ---------- pestañas ---------- */
  function tab(t) {
    $$('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    ['mes', 'buscar', 'historial', 'ajustes'].forEach((x) => $('#t-' + x).classList.toggle('oculto', x !== t));
    ({ mes: pintarMes, buscar: pintarBuscar, historial: pintarHistorial, ajustes: pintarAjustes })[t]();
  }
  $$('.tabs button').forEach((b) => { b.onclick = () => tab(b.dataset.tab); });

  (async () => {
    carpeta = await leerHandle();
    publicar();
    tab('mes');
  })();

  /* Para pruebas */
  window.__lotes = { datosMes, tablaBloque, armarPdf, loteDe, desfaseDe };
})();
