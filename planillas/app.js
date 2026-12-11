/* Planillas · pantalla.
   1) Sueltas el Excel del sistema, el CSV del banco y (si ya lo tienes) el PDF del banco.
   2) Reconoce tipo (Semanal, Quincenal, Bono 14, Aguinaldo), empresa (por la cuenta de débito que va
      aprendiendo y por el nombre de empresa del Excel) y periodo; la semana sale del texto del banco.
   3) Compara por cuenta, guarda «Verificacion <nombre>.xlsx» en <empresa>\4 Verificacion\<año>, firma el PDF
      del banco en cada hoja (abajo a la derecha) y lo guarda como «<nombre> Pagada.pdf» en
      <empresa>\3 Reporte Pago\<año>, y baja el correo (.eml) que Outlook abre como borrador con los dos
      adjuntos.
   Los archivos origen no se guardan. Lo procesado (Excel y PDF firmado, para volver a bajar el correo) se
   queda en este equipo 8 días y se borra solo. La firma se guarda sólo en este equipo. */
(function () {
  'use strict';
  const C = window.PlanCore;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const q = (c) => (c == null ? '—' : 'Q ' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const toast = (t) => { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 4200); };
  const DIAS8 = 8 * 864e5;

  /* ---------- parámetros ---------- */
  const PARA = 'w.garcia@americana.com.gt; r.urrea@americana.com.gt; r.suriano@americana.com.gt; contabilidad@americana.com.gt';
  const cuerpoDe = (quien) => `Buenas tardes,\n\nAdjunto PDF del reporte de pago de planilla SEMANAL / QUINCENAL de ${quien}.\n\nAtentamente,\n\n\nKurt B Rinze\n`;
  const EMPRESAS0 = [
    { id: 'jmfb', nombre: 'JMFB', corto: 'José María Fernández Briz', carpeta: 'Planillas/1 JMFB', zonas: [], cuerpo: cuerpoDe('JOSE MARIA FERNANDEZ') },
    { id: 'optimus', nombre: 'Optimus RH', corto: 'Optimus RH SA', carpeta: 'Planillas/2 Optimus RH', zonas: ['2', '18'], cuerpo: cuerpoDe('OPTIMUS RH ZONA 2 18') },
    { id: 'inceca', nombre: 'INCECA', corto: 'Inceca SA', carpeta: 'Planillas/3 INCECA', zonas: ['18'], debitos: ['4080003319'], alias: ['INCECA, S.A.', 'INCECA SA'], cuerpo: cuerpoDe('INCECA ZONA 18') },
    { id: 'ribadeo', nombre: 'Ribadeo', corto: 'Ribadeo SA', carpeta: 'Planillas/4 Ribadeo', zonas: ['2', '18'], cuerpo: cuerpoDe('RIBADEO ZONA 2 18') },
    { id: 'cudillero', nombre: 'Cudillero', corto: 'Cudillero SA', carpeta: 'Planillas/5 Cudillero', zonas: ['2'], cuerpo: cuerpoDe('CUDILLERO zona 2') },
    { id: 'panam', nombre: 'Panam', corto: 'Panam SA', carpeta: 'Planillas/6 Panam', zonas: ['2', '18'], cuerpo: cuerpoDe('PANAM ZONA 2 18') },
    { id: 'panisa', nombre: 'Panisa', corto: 'Panificadora Americana SA', carpeta: 'Planillas/7 Panisa', zonas: [], cuerpo: cuerpoDe('PANIFICADORA AMERICANA, S.A.') },
  ].map((e) => ({ activa: true, debitos: [], alias: [], para: PARA, cc: '', asunto: 'Reporte de pago planilla {nombre}', ...e }));
  const CFG = 'pl.cfg';
  const PAGOS0 = { jmfb: '1 JMFB', optimus: '2 Panaderos Optimus RH', inceca: '3 INCECA', ribadeo: '4 Ribadeo', cudillero: '5 Cudillero', panam: '6 Panam', panisa: '7 Panisa', ebro: '8 El Ebro' };
  function migrar(c) {
    if ((c.v || 1) >= 2) return c;
    if (!c.empresas.some((e) => e.id === 'ebro')) c.empresas.push({ id: 'ebro', nombre: 'El Ebro', corto: 'El Ebro SA', carpeta: '', zonas: [], activa: true, debitos: [], alias: [], para: PARA, cc: '', asunto: 'Reporte de pago planilla {nombre}', cuerpo: cuerpoDe('EL EBRO') });
    c.empresas.forEach((e) => { if (e.carpetaPagos == null) e.carpetaPagos = PAGOS0[e.id] || ''; if (!e.cuentasUSD) e.cuentasUSD = e.id === 'inceca' ? ['0010133379'] : []; if (!e.cuentasPago) e.cuentasPago = []; });
    c.v = 2; return c;
  }
  const cfg = () => { const c = lsGet(CFG, null); if (c && c.empresas) { if ((c.v || 1) < 2) lsSet(CFG, migrar(c)); return c; } const n = migrar({ v: 1, empresas: EMPRESAS0, firma: { ancho: 120, margen: 26 } }); lsSet(CFG, n); return n; };
  const guardarCfg = (c) => lsSet(CFG, c);
  const empresa = (id) => cfg().empresas.find((e) => e.id === id) || null;

  /* ---------- IndexedDB: carpeta base, firma y lo procesado (8 días) ---------- */
  let dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise((ok, mal) => { const r = indexedDB.open('planillas', 1); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('proc', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
    return dbP;
  }
  const tx = async (st, modo, fn) => { const d = await db(); return new Promise((ok, mal) => { const t = d.transaction(st, modo), s = t.objectStore(st); let out; const r = fn(s); if (r) r.onsuccess = () => { out = r.result; }; t.oncomplete = () => ok(out); t.onerror = () => mal(t.error); }); };
  const kvGet = (k) => tx('kv', 'readonly', (s) => s.get(k));
  const kvSet = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));
  const procTodos = () => tx('proc', 'readonly', (s) => s.getAll());
  const procPut = (x) => tx('proc', 'readwrite', (s) => s.put(x));
  const procDel = (id) => tx('proc', 'readwrite', (s) => s.delete(id));
  async function purgar() { const L = (await procTodos()) || []; for (const x of L) if (Date.now() - x.ts > DIAS8) await procDel(x.id); }

  let base = null;
  const soporta = () => 'showDirectoryPicker' in window;
  async function permiso(pedir) {
    if (!base) return 'sin';
    let p = 'prompt';
    try { p = await base.queryPermission({ mode: 'readwrite' }); if (p !== 'granted' && pedir) p = await base.requestPermission({ mode: 'readwrite' }); } catch (_) {}
    return p === 'granted' ? 'ok' : 'pedir';
  }
  async function elegirBase() { const h = await window.showDirectoryPicker({ id: 'planillas_base', mode: 'readwrite' }); base = h; await kvSet('base', h); pintar(); }
  async function carpetaDe(ruta, crear) { let d = base; for (const p of ruta.split(/[\\/]+/).filter(Boolean)) d = await d.getDirectoryHandle(p, { create: !!crear }); return d; }
  async function existe(ruta, nombre) { try { await (await carpetaDe(ruta, false)).getFileHandle(nombre); return true; } catch (_) { return false; } }
  async function escribir(ruta, nombre, bytes) { const d = await carpetaDe(ruta, true); const f = await d.getFileHandle(nombre, { create: true }); const w = await f.createWritable(); await w.write(bytes); await w.close(); }

  /* ---------- estado de la pantalla ---------- */
  const E = { sis: null, ban: null, pdf: null, S: null, B: null, R: null, empId: '', extra: {}, nombreManual: '', pdfCheck: null, errores: [], hecho: {} };
  function reiniciar() { Object.assign(E, { sis: null, ban: null, pdf: null, S: null, B: null, R: null, empId: '', extra: {}, nombreManual: '', pdfCheck: null, errores: [], hecho: {} }); }

  async function agregar(files) {
    E.errores = [];
    for (const f of files) {
      const n = f.name.toLowerCase();
      if (n.endsWith('.csv')) E.ban = f;
      else if (n.endsWith('.pdf')) E.pdf = f;
      else if (/\.xls[xm]?$/.test(n)) E.sis = f;
      else E.errores.push(f.name + ': no lo reconozco (Excel, CSV o PDF).');
    }
    E.hecho = {};
    await analizar();
    pintar();
  }
  async function analizar() {
    try {
      if (E.sis) { const wb = XLSX.read(new Uint8Array(await E.sis.arrayBuffer()), { cellDates: true }); E.wbSis = wb; const hoja = wb.SheetNames.find((n) => /autoriz/i.test(n)) || wb.SheetNames[0]; E.matSis = XLSX.utils.sheet_to_json(wb.Sheets[hoja], { header: 1, raw: true, defval: null }); E.S = C.leerSistema(E.matSis); }
      if (E.ban) { E.B = C.leerBanco(await E.ban.text()); }
    } catch (e) { E.errores.push(e.message || String(e)); }
    if (E.S && E.B) {
      E.R = C.comparar(E.S, E.B);
      if (!E.empId) E.empId = detectarEmpresa();
      const em = empresa(E.empId);
      /* Zona: la de la Adenda del banco («Planilla zona 18 semana 49»); si no trae, la única de la empresa; si tiene dos, pregunta. */
      if (em && E.S.tipo === 'semanal' && E.extra.zona == null) E.extra.zona = E.B.zona || (em.zonas.length === 1 ? em.zonas[0] : null);
    }
    if (E.pdf && !E.pdfCheck) E.pdfCheck = await revisarPdf(E.pdf).catch((e) => ({ error: e.message || String(e) }));
  }
  function detectarEmpresa() {
    const L = cfg().empresas.filter((e) => e.activa);
    const d = E.B && E.B.cuentaDebito;
    const porDeb = d && L.find((e) => (e.debitos || []).includes(d)); if (porDeb) return porDeb.id;
    const nom = C.norm(E.S && E.S.empresa);
    const porNom = nom && L.find((e) => (e.alias || []).some((a) => C.norm(a) === nom) || C.norm(e.corto) === nom || nom.startsWith(C.norm(e.nombre)));
    return porNom ? porNom.id : '';
  }
  function aprender(em) {
    const c = cfg(), e = c.empresas.find((x) => x.id === em.id); if (!e) return;
    const d = E.B && E.B.cuentaDebito; if (d && !(e.debitos || []).includes(d)) (e.debitos = e.debitos || []).push(d);
    const z = E.S && E.S.tipo === 'semanal' && per() && per().zona; if (z && !(e.zonas || []).includes(String(z))) (e.zonas = e.zonas || []).push(String(z));
    const n = E.S && E.S.empresa; if (n && !(e.alias || []).some((a) => C.norm(a) === C.norm(n))) (e.alias = e.alias || []).push(n);
    guardarCfg(c);
  }
  function per() { const em = empresa(E.empId); if (!E.S || !E.B) return null; const p = C.periodo(E.S.tipo, E.S, E.B, E.extra); if (p.tipo === 'semanal' && em && !em.zonas.length && !(E.B && E.B.zona)) p.zona = null; return p; }
  function nombreArchivo() { const em = empresa(E.empId), p = per(); return E.nombreManual || (em && p ? C.nombre(em.corto, p) : ''); }

  /* El PDF del banco: total y número de operaciones contra el CSV. */
  async function revisarPdf(f) {
    const pdfjs = window.pdfjsLib; if (!pdfjs) return { error: 'No cargó el lector de PDF.' };
    pdfjs.GlobalWorkerOptions.workerSrc = '/documentos/pdf.worker.min.js';
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
    let txt = ''; for (let i = 1; i <= doc.numPages; i++) { const c = await (await doc.getPage(i)).getTextContent(); txt += c.items.map((x) => x.str).join(' ') + '\n'; }
    const tot = txt.match(/Monto Total:[\s\S]{0,200}?([\d,]+\.\d{2})/) || txt.match(/(\d{1,3}(?:,\d{3})*\.\d{2})/);
    /* Créditos y cuántos dicen «Operada OK» (la fila del débito también dice OK). */
    const ops = (txt.match(/Cr[eé]dito(?!s)/g) || []).length, okN = (txt.match(/Operada OK/g) || []).length, deb = (txt.match(/\bDebito\b/g) || []).length;
    return { paginas: doc.numPages, total: tot ? C.cent(tot[1]) : null, ops: ops || null, okEst: okN >= ops + Math.min(deb, 1) };
  }

  /* ---------- Excel de verificación (Autorizada · Banco · Validacion) ---------- */
  async function excel() {
    const X = window.ExcelJS; if (!X) throw new Error('No cargó el generador de Excel (revisa la conexión).');
    const S = E.S, B = E.B, R = E.R, em = empresa(E.empId), p = per();
    const wb = new X.Workbook(); wb.creator = 'Centro de Control · Planillas';
    /* Las fechas del Excel llegan a medianoche local: se pasan a la misma fecha en UTC para que no se corran. */
    const dia = (v) => (v instanceof Date ? new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())) : v);
    const fNum = '#,##0.00', bold = { bold: true }, gris = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
    /* Autorizada: tal como viene del sistema. */
    const wa = wb.addWorksheet('Autorizada');
    E.matSis.forEach((r, i) => { const row = wa.getRow(i + 1); (r || []).forEach((v, k) => { if (v != null && v !== '') { row.getCell(k + 1).value = dia(v); if (v instanceof Date) row.getCell(k + 1).numFmt = 'dd/mm/yyyy'; } }); });
    wa.getRow(S.encabezado + 1).font = bold;
    wa.columns.forEach((c) => { c.width = 14; });
    /* Banco: el CSV, con números como números. */
    const wbk = wb.addWorksheet('Banco');
    wbk.addRow(B.encabezado).font = bold;
    B.filas.forEach((r) => wbk.addRow(r.map((v, k) => { const s = String(v ?? '').trim(); if (k === 1) return s; if (/^-?\d+(\.\d+)?$/.test(s)) return +s; return s; })));
    [6, 12, 12, 14, 40, 12, 12, 34, 18, 18, 12].forEach((w, i) => { wbk.getColumn(i + 1).width = w; });
    wbk.getColumn(7).numFmt = fNum;
    /* Validacion. */
    const wv = wb.addWorksheet('Validacion', { views: [{ state: 'frozen', ySplit: 5 }] });
    const ini = 6, fin = ini + R.filas.length - 1, tot = fin + 1;
    wv.getCell('B1').value = 'PLANILLA'; wv.getCell('B1').font = { bold: true, size: 14 };
    wv.getCell('C2').value = S.empresa || em.corto; wv.getCell('E2').value = C.TIPOS[S.tipo].toUpperCase();
    if (p.zona) { wv.getCell('G2').value = 'ZONA'; wv.getCell('H2').value = +p.zona; }
    wv.getCell('D3').value = 'AÑO'; wv.getCell('E3').value = p.anio || S.enc.anio || p.anioCarpeta;
    wv.getCell('G3').value = S.tipo === 'aguinaldo' ? 'PARTE' : 'QUINCENA'; wv.getCell('H3').value = S.tipo === 'aguinaldo' ? p.parte : (p.quincena || '');
    wv.getCell('I3').value = 'FECHA INICIAL'; if (S.enc.fIni) wv.getCell('J3').value = dia(new Date(S.enc.fIni));
    wv.getCell('D4').value = 'MES'; wv.getCell('E4').value = p.mes || '';
    wv.getCell('G4').value = 'SEMANA'; wv.getCell('H4').value = p.semana || '';
    wv.getCell('I4').value = 'FECHA FINAL'; if (S.enc.fFin) wv.getCell('J4').value = dia(new Date(S.enc.fFin));
    ['J3', 'J4'].forEach((c) => { wv.getCell(c).numFmt = 'dd/mm/yyyy'; });
    const enc = ['No.', 'Empresa', 'Código', 'Tipo de Cuenta', 'Cuenta Bancaria', 'Nombre', 'Monto AUTORIZADO', 'Monto BANCO', 'VALIDACION', 'ESTADO'];
    enc.forEach((t, i) => { const c = wv.getRow(5).getCell(i + 2); c.value = t; c.font = bold; c.fill = gris; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
    R.filas.forEach((f, i) => {
      const r = wv.getRow(ini + i);
      r.getCell(2).value = f.no; r.getCell(3).value = f.empresa; r.getCell(4).value = f.codigo; r.getCell(5).value = f.tipoCuenta;
      r.getCell(6).value = /^\d+$/.test(f.cuentaTxt) ? +f.cuentaTxt : f.cuentaTxt; r.getCell(7).value = f.nombre; r.getCell(8).value = f.monto / 100;
      r.getCell(9).value = { formula: `SUMIFS(Banco!$G:$G,Banco!$D:$D,F${ini + i},Banco!$F:$F,"Credito")`, result: (f.montoBanco || 0) / 100 };
      r.getCell(10).value = { formula: `ROUND(H${ini + i}-I${ini + i},2)`, result: f.dif / 100 };
      r.getCell(11).value = { formula: `IF(AND(H${ini + i}=0,I${ini + i}=0),"— SIN PAGO (Q0)",IF(J${ini + i}=0,"✔ OK",IF(I${ini + i}=0,"✖ NO ESTÁ EN BANCO","✖ MONTO")))`, result: f.est === 'cero' ? '— SIN PAGO (Q0)' : f.est === 'ok' ? '✔ OK' : f.est === 'falta' ? '✖ NO ESTÁ EN BANCO' : '✖ MONTO' };
      [8, 9, 10].forEach((k) => { r.getCell(k).numFmt = fNum; });
    });
    const rt = wv.getRow(tot);
    rt.getCell(2).value = 'TOTALES'; rt.font = bold;
    rt.getCell(8).value = { formula: `SUM(H${ini}:H${fin})`, result: R.totalAut / 100 };
    rt.getCell(9).value = { formula: `SUM(I${ini}:I${fin})`, result: R.filas.reduce((a, f) => a + (f.montoBanco || 0), 0) / 100 };
    rt.getCell(10).value = { formula: `ROUND(H${tot}-I${tot},2)`, result: (R.totalAut - R.filas.reduce((a, f) => a + (f.montoBanco || 0), 0)) / 100 };
    [8, 9, 10].forEach((k) => { rt.getCell(k).numFmt = fNum; rt.getCell(k).border = { top: { style: 'thin' }, bottom: { style: 'double' } }; });
    /* Cuadre general: débito del banco y suma de créditos. */
    let y = tot + 2;
    const linea = (t, v, f) => { const r = wv.getRow(y++); r.getCell(7).value = t; r.getCell(7).alignment = { horizontal: 'right' }; r.getCell(8).value = f ? { formula: f, result: v } : v; r.getCell(8).numFmt = fNum; };
    linea('Débito del banco', B.totalDebito / 100, 'SUMIFS(Banco!$G:$G,Banco!$F:$F,"Debito")');
    linea('Créditos del banco', B.totalCreditos / 100, 'SUMIFS(Banco!$G:$G,Banco!$F:$F,"Credito")');
    linea('Autorizado − créditos', (R.totalAut - B.totalCreditos) / 100, `ROUND(H${tot}-H${y - 1},2)`);
    if (R.sobran.length) {
      y++; const t = wv.getRow(y++); t.getCell(2).value = 'PAGOS EN EL BANCO QUE NO ESTÁN AUTORIZADOS'; t.getCell(2).font = { bold: true, color: { argb: 'FF9C0006' } };
      R.sobran.forEach((x) => { const r = wv.getRow(y++); r.getCell(6).value = /^\d+$/.test(x.cuentaTxt) ? +x.cuentaTxt : x.cuentaTxt; r.getCell(7).value = x.nombre; r.getCell(9).value = x.monto / 100; r.getCell(9).numFmt = fNum; r.getCell(11).value = '✖ NO AUTORIZADO'; r.getCell(11).font = { bold: true, color: { argb: 'FF9C0006' } }; });
    }
    /* Alerta grande: verde si todo cuadra, roja si no. */
    wv.mergeCells('I1:K2');
    const al = wv.getCell('I1');
    al.value = { formula: `IF(AND(COUNTIF(J${ini}:J${fin},"<>0")=0,J${tot}=0,ROUND(H${tot}-H${tot + 3},2)=0${R.sobran.length ? ',FALSE' : ''}),"✔ PLANILLA CUADRA","✖ HAY DESCUADRE")`, result: R.cuadra ? '✔ PLANILLA CUADRA' : '✖ HAY DESCUADRE' };
    al.font = { bold: true, size: 14 }; al.alignment = { horizontal: 'center', vertical: 'middle' };
    const verde = { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFC6EFCE' } }, font: { color: { argb: 'FF006100' }, bold: true } };
    const rojo = { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFC7CE' } }, font: { color: { argb: 'FF9C0006' }, bold: true } };
    wv.addConditionalFormatting({ ref: `J${ini}:K${fin}`, rules: [{ type: 'expression', formulae: [`$J${ini}=0`], style: verde, priority: 2 }, { type: 'expression', formulae: [`$J${ini}<>0`], style: rojo, priority: 1 }] });
    wv.addConditionalFormatting({ ref: `J${tot}`, rules: [{ type: 'cellIs', operator: 'equal', formulae: ['0'], style: verde, priority: 4 }, { type: 'cellIs', operator: 'notEqual', formulae: ['0'], style: rojo, priority: 3 }] });
    wv.addConditionalFormatting({ ref: 'I1:K2', rules: [{ type: 'containsText', operator: 'containsText', text: 'CUADRA', style: verde, priority: 6 }, { type: 'containsText', operator: 'containsText', text: 'DESCUADRE', style: rojo, priority: 5 }] });
    [3, 8, 16, 14, 14, 40, 15, 15, 13, 22].forEach((w, i) => { wv.getColumn(i + 2).width = w; });
    wv.getColumn(1).width = 2;
    wv.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
    wb.views = [{ activeTab: 2 }];
    return new Uint8Array(await wb.xlsx.writeBuffer());
  }

  /* ---------- firma ---------- */
  async function prepararFirma(file) {
    const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = URL.createObjectURL(file); });
    const cv = document.createElement('canvas'), w = img.naturalWidth, h = img.naturalHeight; cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, w, h), px = d.data;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let i = 0; i < px.length; i += 4) {
      const lum = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11), a = px[i + 3] / 255;
      const tinta = Math.max(0, Math.min(1, (225 - lum) / 120)) * a;   // blanco → transparente
      px[i] = px[i + 1] = px[i + 2] = 20; px[i + 3] = Math.round(tinta * 255);
      if (tinta > 0.2) { const k = i / 4, x = k % w, y = (k / w) | 0; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    }
    g.putImageData(d, 0, 0);
    if (x1 <= x0) throw new Error('No encontré trazo en la imagen.');
    const pad = 6, cw = x1 - x0 + pad * 2, ch = y1 - y0 + pad * 2, esc2 = Math.min(1, 700 / cw);
    const out = document.createElement('canvas'); out.width = Math.round(cw * esc2); out.height = Math.round(ch * esc2);
    out.getContext('2d').drawImage(cv, x0 - pad, y0 - pad, cw, ch, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }
  async function firmarPdf(bytes) {
    const P = window.PDFLib; if (!P) throw new Error('No cargó el firmador de PDF (revisa la conexión).');
    const firma = await kvGet('firma'); if (!firma) throw new Error('Primero carga tu firma en Parámetros.');
    const doc = await P.PDFDocument.load(bytes, { ignoreEncryption: true });
    const png = await doc.embedPng(firma);
    const F = cfg().firma || { ancho: 120, margen: 26 };
    doc.getPages().forEach((pg) => {
      const { width } = pg.getSize(), w = F.ancho, h = w * png.height / png.width;
      pg.drawImage(png, { x: width - w - F.margen - 24, y: F.margen, width: w, height: h });
    });
    return new Uint8Array(await doc.save());
  }

  /* ---------- acciones ---------- */
  const rutaVer = (em, p) => `${em.carpeta}/4 Verificacion/${p.anioCarpeta}`;
  const rutaPdf = (em, p) => `${em.carpeta}/3 Reporte Pago/${p.anioCarpeta}`;
  function listo() {
    const em = empresa(E.empId), p = per();
    if (!E.S || !E.B) return 'Faltan el Excel del sistema y el CSV del banco.';
    if (!em) return 'Elige la empresa.';
    if (p.tipo === 'semanal' && !p.semana) return 'Escribe el número de semana.';
    if (p.tipo === 'semanal' && em.zonas.length > 1 && !p.zona) return '¿Qué zona estás procesando?';
    return '';
  }
  async function procesar(opc) {
    const falta = listo(); if (falta) return toast(falta);
    if ((await permiso(true)) !== 'ok') { if (!base) await elegirBase().catch(() => {}); if ((await permiso(true)) !== 'ok') return toast('Elige y da permiso a la carpeta Planilla.'); }
    const em = empresa(E.empId), p = per(), nom = nombreArchivo();
    aprender(em);
    const out = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), ts: Date.now(), empresa: em.id, empNombre: em.nombre, nombre: nom, tipo: E.S.tipo, cuadra: E.R.cuadra, total: E.R.totalAut, anioCarpeta: p.anioCarpeta, avisos: E.R.problemas };
    const msgs = [];
    try {
      const x = await excel(); out.xlsx = x;
      const nx = 'Verificacion ' + nom + '.xlsx';
      if (await existe(rutaVer(em, p), nx) && !confirm(`Ya existe «${nx}». ¿Reemplazarlo?`)) msgs.push('Excel no guardado (ya existía).');
      else { await escribir(rutaVer(em, p), nx, x); E.hecho.xlsx = true; msgs.push('Excel guardado en ' + rutaVer(em, p).replace(/\//g, '\\')); }
      out.xlsxNombre = nx;
      if (E.pdf) {
        const firmado = await firmarPdf(new Uint8Array(await E.pdf.arrayBuffer())); out.pdf = firmado;
        const np = nom + ' Pagada.pdf';
        if (await existe(rutaPdf(em, p), np) && !confirm(`Ya existe «${np}». ¿Reemplazarlo con el firmado?`)) msgs.push('PDF no guardado (ya existía).');
        else { await escribir(rutaPdf(em, p), np, firmado); E.hecho.pdf = true; msgs.push('PDF firmado guardado en ' + rutaPdf(em, p).replace(/\//g, '\\')); }
        out.pdfNombre = np;
      }
      await procPut(out);
      if (opc && opc.correo) correo(out);
      toast(msgs.join(' · '));
    } catch (e) { toast('Error: ' + (e.message || e)); }
    pintar();
  }
  function correo(x) {
    const em = empresa(x.empresa) || {};
    if (!x.pdf) toast('Ojo: este correo va sin el PDF del banco (no se cargó).');
    const adj = [{ nombre: x.xlsxNombre, tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bytes: x.xlsx }];
    if (x.pdf) adj.unshift({ nombre: x.pdfNombre, tipo: 'application/pdf', bytes: x.pdf });
    const t = C.eml({ para: em.para || '', cc: em.cc || '', asunto: (em.asunto || '{nombre}').replace('{nombre}', x.nombre), cuerpo: (em.cuerpo || '').replace('{nombre}', x.nombre), adjuntos: adj });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'message/rfc822' })); a.download = 'Correo ' + x.nombre + '.eml'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const bajar = (bytes, nombre, tipo) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: tipo })); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };

  /* ---------- pantallas ---------- */
  let tab = 'procesar';
  const TABS = ['procesar', 'pagos', 'recientes', 'ajustes'];
  async function pintar() { if (tab === 'procesar') await pintarProcesar(); else if (tab === 'pagos') await window.Pagos.pintar(); else if (tab === 'recientes') await pintarRecientes(); else await pintarAjustes(); publicar(); }
  async function lineaBase() {
    if (!soporta()) return '<div class="aviso r">Este navegador no guarda en carpetas. Usa Chrome o Edge en la laptop.</div>';
    const p = await permiso(false);
    if (p === 'sin') return '<div class="carpeta"><span>Elige la carpeta <b>Planilla</b> (G:\\OneDrive\\Documents\\Panaderia\\Planilla).</span><button class="btn" data-a="base">Elegir carpeta</button></div>';
    if (p === 'pedir') return `<div class="carpeta"><span>Carpeta <b>${esc(base.name)}</b> · hace falta permiso.</span><button class="btn" data-a="permiso">Dar permiso</button></div>`;
    return `<div class="carpeta"><span class="pill g">Lista</span><span>Carpeta <b>${esc(base.name)}</b></span></div>`;
  }
  async function pintarProcesar() {
    const el = $('#t-procesar'), em = empresa(E.empId), p = per();
    const arch = (f, n) => `<span class="pill ${f ? 'g' : ''}">${n}: ${f ? esc(f.name) : 'falta'}</span>`;
    let h = `<div class="card">${await lineaBase()}
      <div class="zona" id="zona" style="margin-top:12px"><b>Arrastra aquí los Archivos Origen</b> o toca para elegirlos<br><span class="muted">Excel del sistema · CSV del banco · PDF del banco (para firmarlo y adjuntarlo)</span></div>
      <div class="archivos">${arch(E.sis, 'Sistema')}${arch(E.ban, 'Banco CSV')}${arch(E.pdf, 'PDF banco')}${E.sis || E.ban || E.pdf ? '<button class="btn sec mini" data-a="limpiar">Empezar de nuevo</button>' : ''}</div>
      ${E.errores.map((x) => `<div class="aviso r" style="margin-top:10px">${esc(x)}</div>`).join('')}</div>`;
    if (E.S && E.B && E.R) {
      const R = E.R, emps = cfg().empresas.filter((e) => e.activa);
      const tipo = E.S.tipo;
      h += `<div class="card"><h2>Planilla</h2><div class="campos">
        <label>Empresa<select data-c="emp"><option value="">— elige —</option>${emps.map((e) => `<option value="${e.id}"${e.id === E.empId ? ' selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></label>
        <label>Tipo<select data-c="tipo">${Object.entries(C.TIPOS).map(([k, v]) => `<option value="${k}"${k === tipo ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        ${tipo === 'semanal' || tipo === 'quincenal' ? `<label>Mes<input data-c="mes" type="number" min="1" max="12" style="width:70px" value="${esc(p.mes ?? '')}"></label>` : ''}
        ${tipo === 'semanal' ? `<label>Semana<input data-c="semana" type="number" min="1" max="53" style="width:80px" value="${esc(p.semana ?? '')}"></label>` : ''}
        ${tipo === 'semanal' && em && (em.zonas.length || p.zona) ? (() => { const zs = [...new Set([...(em.zonas || []), ...(p.zona ? [String(p.zona)] : [])])]; return `<label>Zona${E.B.zona ? ' <span class="muted">(del banco)</span>' : ''}<select data-c="zona">${zs.length > 1 && !p.zona ? '<option value="">¿Cuál?</option>' : ''}${zs.map((z) => `<option${z === String(p.zona) ? ' selected' : ''}>${z}</option>`).join('')}</select></label>`; })() : ''}
        ${tipo === 'quincenal' ? `<label>Quincena<select data-c="quincena">${[1, 2].map((z) => `<option${z === p.quincena ? ' selected' : ''}>${z}</option>`).join('')}</select></label>` : ''}
        ${tipo === 'aguinaldo' ? `<label>Parte<select data-c="parte">${['1era', '2da'].map((z) => `<option${z === p.parte ? ' selected' : ''}>${z}</option>`).join('')}</select></label>` : ''}
        ${tipo === 'aguinaldo' || tipo === 'bono14' ? `<label>Año<input data-c="anio" type="number" style="width:90px" value="${esc(p.anio ?? '')}"></label>` : ''}
        <label>Carpeta del año<input data-c="anioCarpeta" type="number" style="width:90px" value="${esc(p.anioCarpeta)}"></label>
        <label style="flex:1;min-width:280px">Nombre<input data-c="nombre" value="${esc(nombreArchivo())}"></label></div>
        <p class="sub" style="margin:8px 0 0">Banco: «${esc(E.B.adenda)}» · débito ${esc(E.B.cuentaDebito)}${E.B.fecha ? ' · ' + esc(E.B.fecha.txt) : ''} · sistema: ${esc(E.S.empresa)} (${esc(E.S.columnaMonto)})${E.S.tipo === 'semanal' && E.S.enc.semana ? ' · el sistema dice semana ' + E.S.enc.semana : ''}</p>
        ${em ? `<p class="sub" style="margin:4px 0 0">Se guarda: <b>${esc(rutaVer(em, p).replace(/\//g, '\\'))}\\Verificacion ${esc(nombreArchivo())}.xlsx</b>${E.pdf ? ` y <b>${esc(rutaPdf(em, p).replace(/\//g, '\\'))}\\${esc(nombreArchivo())} Pagada.pdf</b> (firmado)` : ''}</p>` : '<div class="aviso" style="margin-top:8px">No reconocí la empresa por la cuenta de débito: elígela y la aprendo para la próxima.</div>'}
      </div>`;
      const pc = E.pdfCheck;
      const pdfTxt = !E.pdf ? '' : pc && pc.error ? `<span class="pill a">PDF: ${esc(pc.error)}</span>` : pc ? `<span class="pill ${pc.total === E.B.totalDebito && (pc.ops == null || pc.ops === E.B.creditos.length) && pc.okEst ? 'g' : 'r'}">PDF del banco: ${q(pc.total)} · ${pc.ops ?? '?'} créditos${pc.okEst ? ' · Operada OK' : ' · revisar estatus'} · ${pc.paginas} hojas</span>` : '';
      h += `<div class="ban ${R.cuadra ? 'ok' : 'mal'}">${R.cuadra ? '✔ La planilla cuadra' : '✖ Hay descuadre'}<small>${R.cuadra ? `${R.ok} colaboradores · ${q(R.totalAut)}${R.cero ? ` · ${R.cero} con Q0 sin pago` : ''}` : esc(R.problemas.join(' '))}</small></div>
        <div class="kpis"><div class="kpi"><small>Colaboradores</small><b>${R.filas.length}</b></div><div class="kpi"><small>Autorizado</small><b>${q(R.totalAut)}</b></div><div class="kpi"><small>Créditos banco</small><b>${q(R.totalBanco)}</b></div><div class="kpi"><small>Débito banco</small><b>${q(R.totalDebito)}</b></div><div class="kpi"><small>Descuadres</small><b>${R.malas + R.sobran.length}</b></div></div>
        <div class="card"><div class="fila" style="justify-content:space-between"><h2>Validación</h2>
          <div class="fila">${pdfTxt}<button class="btn" data-a="todo" ${listo() ? 'disabled' : ''}>Guardar${E.pdf ? ', firmar' : ''} y preparar correo</button><button class="btn sec" data-a="guardar" ${listo() ? 'disabled' : ''}>Sólo guardar</button></div></div>
          ${listo() ? `<p class="msg err">${esc(listo())}</p>` : ''}
          ${E.hecho.xlsx || E.hecho.pdf ? `<p class="msg">${E.hecho.xlsx ? '✔ Excel guardado. ' : ''}${E.hecho.pdf ? '✔ PDF firmado guardado. ' : ''}</p>` : ''}
          <div class="tbox" style="margin-top:10px"><table class="tb"><thead><tr><th>No.</th><th>Código</th><th>Cuenta</th><th>Nombre</th><th class="r">Autorizado</th><th class="r">Banco</th><th class="r">Diferencia</th><th>Estado</th></tr></thead><tbody>
          ${R.filas.map((f) => `<tr class="${f.est === 'ok' || f.est === 'cero' ? '' : 'mal'}"${f.est === 'cero' ? ' style="opacity:.6"' : ''}><td>${esc(f.no)}</td><td>${esc(f.codigo)}</td><td class="mono">${esc(f.cuentaTxt)}</td><td>${esc(f.nombre)}${f.avisos.length ? `<br><span class="muted">${esc(f.avisos.join(' · '))}</span>` : ''}</td><td class="r">${q(f.monto)}</td><td class="r">${f.montoBanco == null ? '—' : q(f.montoBanco)}</td><td class="r">${f.dif ? q(f.dif) : '0.00'}</td><td>${f.est === 'ok' ? '<span class="pill g">✔ OK</span>' : f.est === 'cero' ? '<span class="pill" title="Autorizado Q0 y sin pago en el banco: no se le paga nada">Sin pago · Q0</span>' : f.est === 'falta' ? '<span class="pill r">No está en el banco</span>' : '<span class="pill r">Monto distinto</span>'}</td></tr>`).join('')}
          ${R.sobran.map((x) => `<tr class="mal"><td></td><td></td><td class="mono">${esc(x.cuentaTxt)}</td><td>${esc(x.nombre)}</td><td class="r">—</td><td class="r">${q(x.monto)}</td><td class="r">${q(-x.monto)}</td><td><span class="pill r">Pagado sin autorizar</span></td></tr>`).join('')}
          <tr class="tot"><td colspan="4">TOTALES</td><td class="r">${q(R.totalAut)}</td><td class="r">${q(R.totalBanco)}</td><td class="r">${q(R.totalAut - R.totalBanco)}</td><td></td></tr>
          </tbody></table></div></div>`;
    }
    el.innerHTML = h;
    const z = $('#zona'), inp = $('#archivos');
    z.onclick = () => inp.click();
    z.ondragover = (e) => { e.preventDefault(); z.classList.add('sobre'); };
    z.ondragleave = () => z.classList.remove('sobre');
    z.ondrop = (e) => { e.preventDefault(); z.classList.remove('sobre'); agregar([...e.dataTransfer.files]); };
  }
  async function pintarRecientes() {
    await purgar();
    const L = ((await procTodos()) || []).sort((a, b) => b.ts - a.ts);
    $('#t-recientes').innerHTML = `<div class="card"><h2>Procesadas en los últimos 8 días</h2><p class="sub">Para volver a bajar el correo o los archivos. Se borran solos a los 8 días; aquí no se guarda historial.</p>
      ${L.length ? `<table class="tb"><thead><tr><th>Cuándo</th><th>Empresa</th><th>Planilla</th><th class="r">Total</th><th>Cuadre</th><th></th></tr></thead><tbody>${L.map((x) => `<tr><td>${esc(RZFmt.hora(x.ts))}</td><td>${esc(x.empNombre)}</td><td>${esc(x.nombre)}</td><td class="r">${q(x.total)}</td><td>${x.cuadra ? '<span class="pill g">Cuadra</span>' : '<span class="pill r">Descuadre</span>'}</td>
        <td><button class="btn sec mini" data-r="correo" data-id="${x.id}">Correo</button> <button class="btn sec mini" data-r="xlsx" data-id="${x.id}">Excel</button> ${x.pdf ? `<button class="btn sec mini" data-r="pdf" data-id="${x.id}">PDF</button> ` : ''}<button class="btn sec mini" data-r="borrar" data-id="${x.id}">✕</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Nada en los últimos 8 días.</p>'}</div>`;
  }
  async function pintarAjustes() {
    const c = cfg(), firma = await kvGet('firma');
    $('#t-ajustes').innerHTML = `<div class="card"><h2>Carpeta</h2>${await lineaBase()}<p class="sub" style="margin-top:8px">Cada empresa guarda dentro de su carpeta: <b>4 Verificacion\\&lt;año&gt;</b> el Excel y <b>3 Reporte Pago\\&lt;año&gt;</b> el PDF firmado.</p>${base ? '<button class="btn sec mini" data-a="base">Cambiar carpeta</button>' : ''}</div>
      <div class="card"><h2>Firma</h2><p class="sub">Va abajo a la derecha de cada hoja del PDF del banco. Se guarda sólo en este equipo.</p>
        <div class="fila">${firma ? `<span class="firma"><img src="${firma}" alt="Firma"></span>` : '<span class="muted">Sin firma cargada.</span>'}
          <div class="zona" id="zonaFirma" style="flex:1;min-width:260px;padding:18px"><b>Suelta aquí el PNG de tu firma</b> o toca para elegirlo<br><span class="muted">${firma ? 'Reemplaza la actual' : 'El fondo blanco se quita solo'}</span></div></div>
        <div class="campos" style="margin-top:10px"><label>Ancho (puntos)<input data-f="ancho" type="number" value="${esc(c.firma.ancho)}" style="width:90px"></label><label>Margen (puntos)<input data-f="margen" type="number" value="${esc(c.firma.margen)}" style="width:90px"></label></div></div>
      <div class="card"><div class="fila" style="justify-content:space-between"><h2>Empresas</h2><button class="btn sec mini" data-a="nueva">Agregar empresa</button></div>
        <p class="sub">Las cuentas de débito y los nombres del sistema se aprenden solos al procesar. Zonas: déjalo vacío si no paga semanal por zona; con dos zonas te pregunta cuál procesas. En el asunto y el texto, {nombre} pone el nombre de la planilla.</p>
        ${c.empresas.map((e, i) => `<div class="emp ${e.activa ? '' : 'off'}" data-i="${i}">
          <div class="fila" style="justify-content:space-between;margin-bottom:8px"><b>${esc(e.nombre)}</b><div class="fila"><label class="fila" style="gap:6px;font-size:13px"><input type="checkbox" data-e="activa"${e.activa ? ' checked' : ''}> Activa</label><button class="btn sec mini" data-a="borrarEmp" data-i="${i}">Eliminar</button></div></div>
          <div class="g">
            <label>Nombre<input data-e="nombre" value="${esc(e.nombre)}"></label>
            <label>Nombre en archivos<input data-e="corto" value="${esc(e.corto)}"></label>
            <label>Carpeta (dentro de Planilla)<input data-e="carpeta" value="${esc(e.carpeta)}"></label>
            <label>Zonas (semanal)<input data-e="zonas" value="${esc((e.zonas || []).join(', '))}" placeholder="2, 18"></label>
            <label>Cuentas de débito<input data-e="debitos" value="${esc((e.debitos || []).join(', '))}"></label>
            <label>Nombres en el sistema<input data-e="alias" value="${esc((e.alias || []).join(' | '))}"></label>
            <label>Para<input data-e="para" value="${esc(e.para)}"></label>
            <label>CC<input data-e="cc" value="${esc(e.cc)}"></label>
            <label>Asunto<input data-e="asunto" value="${esc(e.asunto)}"></label>
            <label>Carpeta en Pagos<input data-e="carpetaPagos" value="${esc(e.carpetaPagos || '')}" placeholder="3 INCECA"></label>
            <label>Cuentas de pago (Q)<input data-e="cuentasPago" value="${esc((e.cuentasPago || []).join(', '))}"></label>
            <label>Cuentas en dólares (USD)<input data-e="cuentasUSD" value="${esc((e.cuentasUSD || []).join(', '))}"></label>
          </div>
          <label style="margin-top:10px">Texto del correo<textarea data-e="cuerpo">${esc(e.cuerpo)}</textarea></label>
        </div>`).join('')}</div>`;
    const zf = $('#zonaFirma');
    if (zf) {
      zf.onclick = () => $('#firmaArchivo').click();
      zf.ondragover = (e) => { e.preventDefault(); zf.classList.add('sobre'); };
      zf.ondragleave = () => zf.classList.remove('sobre');
      zf.ondrop = async (e) => { e.preventDefault(); zf.classList.remove('sobre'); const f = [...e.dataTransfer.files].find((x) => /image\//.test(x.type)); if (!f) return toast('Suelta una imagen PNG.'); try { await kvSet('firma', await prepararFirma(f)); toast('Firma guardada en este equipo.'); } catch (er) { toast('No pude usar la imagen: ' + (er.message || er)); } pintar(); };
    }
  }

  /* Resumen para la tarjeta del Centro. */
  async function publicar() {
    try {
      const L = ((await procTodos()) || []).sort((a, b) => b.ts - a.ts).slice(0, 6).map((x) => ({ ts: x.ts, empresa: x.empNombre, nombre: x.nombre, cuadra: x.cuadra, total: x.total }));
      localStorage.setItem('cc.insight.planillas', JSON.stringify({ v: 1, app: 'planillas', actualizado: new Date().toISOString(), datos: { ultimas: L } }));
    } catch (_) {}
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) { tab = t.dataset.tab; document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b === t))); TABS.forEach((k) => $('#t-' + k).classList.toggle('oculto', k !== tab)); pintar(); return; }
    const a = e.target.closest('[data-a]');
    if (a) {
      const k = a.dataset.a;
      if (k === 'base') return elegirBase().catch(() => {});
      if (k === 'permiso') { await permiso(true); return pintar(); }
      if (k === 'limpiar') { reiniciar(); return pintar(); }
      if (k === 'todo') return procesar({ correo: true });
      if (k === 'guardar') return procesar({});
      if (k === 'firma') return $('#firmaArchivo').click();
      if (k === 'nueva') { const c = cfg(); c.empresas.push({ id: 'e' + Date.now().toString(36), nombre: 'Nueva empresa', corto: 'Nueva SA', carpeta: 'Planillas/', zonas: [], activa: true, debitos: [], alias: [], para: PARA, cc: '', asunto: 'Reporte de pago planilla {nombre}', cuerpo: cuerpoDe('') }); guardarCfg(c); return pintar(); }
      if (k === 'borrarEmp') { const c = cfg(), i = +a.dataset.i; if (!confirm(`¿Eliminar ${c.empresas[i].nombre}? (Puedes sólo desactivarla.)`)) return; c.empresas.splice(i, 1); guardarCfg(c); return pintar(); }
    }
    const r = e.target.closest('[data-r]');
    if (r) {
      const L = (await procTodos()) || [], x = L.find((y) => y.id === r.dataset.id); if (!x) return;
      if (r.dataset.r === 'correo') correo(x);
      if (r.dataset.r === 'xlsx') bajar(x.xlsx, x.xlsxNombre, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      if (r.dataset.r === 'pdf') bajar(x.pdf, x.pdfNombre, 'application/pdf');
      if (r.dataset.r === 'borrar') { await procDel(x.id); pintar(); }
    }
  });
  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'archivos') { const fs = [...t.files]; t.value = ''; return agregar(fs); }
    if (t.id === 'firmaArchivo') { const f = t.files[0]; t.value = ''; if (!f) return; try { await kvSet('firma', await prepararFirma(f)); toast('Firma guardada en este equipo.'); } catch (er) { toast('No pude usar la imagen: ' + (er.message || er)); } return pintar(); }
    if (t.dataset.c) {
      const k = t.dataset.c, v = t.value;
      if (k === 'emp') { E.empId = v; E.extra.zona = null; const em = empresa(v); if (em && E.S && E.S.tipo === 'semanal') E.extra.zona = (E.B && E.B.zona) || (em.zonas.length === 1 ? em.zonas[0] : null); }
      else if (k === 'tipo') { E.S.tipo = v; }
      else if (k === 'nombre') { E.nombreManual = v.trim() === C.nombre((empresa(E.empId) || {}).corto || '', per()) ? '' : v.trim(); }
      else if (k === 'zona' || k === 'parte') E.extra[k] = v || null;
      else E.extra[k] = v === '' ? null : +v;
      if (k !== 'nombre') E.nombreManual = '';
      E.hecho = {};
      return pintar();
    }
    if (t.dataset.f) { const c = cfg(); c.firma[t.dataset.f] = +t.value || c.firma[t.dataset.f]; guardarCfg(c); return; }
    if (t.dataset.e) {
      const c = cfg(), i = +t.closest('.emp').dataset.i, em = c.empresas[i], k = t.dataset.e;
      if (k === 'activa') em.activa = t.checked;
      else if (k === 'zonas' || k === 'debitos' || k === 'cuentasPago' || k === 'cuentasUSD') em[k] = t.value.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
      else if (k === 'alias') em.alias = t.value.split('|').map((x) => x.trim()).filter(Boolean);
      else em[k] = t.value;
      guardarCfg(c);
      if (k === 'activa' || k === 'nombre') pintar();
    }
  });

  async function iniciar() {
    try { base = soporta() ? await kvGet('base') : null; } catch (_) { base = null; }
    await purgar().catch(() => {});
    pintar();
    addEventListener('message', (e) => { if (e.data && (e.data.tipo === 'cc:mostrar' || e.data.tipo === 'cc:resumen')) publicar(); });
  }
  iniciar();
  window.PlanApp = { cfg, guardarCfg, empresa, kvGet, kvSet, firmarPdf, toast };
  window.Planillas = { _E: E, _excel: excel, _firmar: firmarPdf, _prepararFirma: prepararFirma, _agregar: agregar };
})();
