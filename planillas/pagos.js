/* Planillas y Pagos · módulo Pagos.
   Sueltas los PDF de pagos que baja el banco (Pago Electrónico y Reporte de cheques). Cada uno:
     - se reconoce por su texto: tipo (PE / CHQ), cuenta a debitar, fecha, convenio, números de cheque, empresa;
     - se firma abajo a la derecha de cada hoja (la misma firma de Planillas);
     - se guarda en Pagos\<empresa>\Reporte Autorizacion {P Electronico|CHQ}[ USD]\<año> con el nombre que ya usas:
         «4080003319 PE 04 12 Proveedores.pdf» (día y mes; si ya hay uno ese día: «… Proveedores 2.pdf»)
         «4080003319 CHQ 4591 4592 4593.pdf»
   Además arma un solo PDF con todos los firmados, 2 hojas por página en carta horizontal, para imprimir.
   Las fechas del Pago Electrónico vienen mes/día/año (12/04/2026 = 4 de diciembre); las del reporte de cheques
   día/mes/año. La moneda: USD si el PDF lo dice o si la cuenta está marcada como USD en la empresa. */
(function () {
  'use strict';
  const A = () => window.PlanApp;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const N = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const P = { lista: [], combinado: null };
  let baseP = null;

  /* ---------- leer el PDF ---------- */
  async function texto(bytes) {
    const pdfjs = window.pdfjsLib; if (!pdfjs) throw new Error('No cargó el lector de PDF.');
    pdfjs.GlobalWorkerOptions.workerSrc = '/documentos/pdf.worker.min.js';
    const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
    let t = '';
    for (let i = 1; i <= doc.numPages; i++) {
      const c = await (await doc.getPage(i)).getTextContent();
      /* Por renglones (misma y) para que las etiquetas queden junto a su valor. */
      const filas = {};
      c.items.forEach((x) => { const y = Math.round(x.transform[5] / 3); (filas[y] = filas[y] || []).push(x); });
      Object.keys(filas).sort((a, b) => b - a).forEach((y) => { t += filas[y].sort((a, b) => a.transform[4] - b.transform[4]).map((x) => x.str).join(' ') + '\n'; });
    }
    return { t, paginas: doc.numPages };
  }
  function reconocer(t0) {
    const t = t0.replace(/[ \t]+/g, ' ');
    const L = t.split('\n').map((x) => x.trim());
    const r = { tipo: null, cuenta: '', fecha: null, convenio: '', cheques: [], empresaPdf: '', usd: /US\s?\$|\bUSD\b|D[OÓ]LAR/i.test(t), monto: null };
    const idx = (rx) => L.findIndex((x) => rx.test(x));
    if (/Pago Electr[oó]nico/i.test(t)) {
      r.tipo = 'PE';
      r.cuenta = (t.match(/Cuenta a Debitar:?\s*(\d{6,})/i) || [])[1] || '';
      /* La fecha de aplicación viene en el renglón de «Cuenta a Debitar» (mes/día/año). */
      const f = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+[\d:]+\s+Cuenta a Debitar/i) || t.match(/Fecha de Aplicaci[oó]n:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i) || t.match(/Fecha y Hora:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
      if (f) r.fecha = { y: +f[3], m: +f[1], d: +f[2] };
      const ie = idx(/Nombre de la Empresa/i);
      let cv = ((t.match(/Nombre del Convenio:?\s*([A-Z][^\n]*?)\s*$/im) || [])[1] || '').trim();
      if (!/[A-Z]{3}/.test(cv) && ie > 0) cv = L[ie - 1];
      r.empresaPdf = ((t.match(/Nombre de la Empresa:?\s*([A-Z][A-Z .,&]+?)\s+Nombre del Convenio/i) || [])[1] || (ie > 1 ? L[ie - 2] : '')).trim();
      r.convenioTxt = cv;
      r.convenio = /PROVEEDOR/i.test(cv) ? 'Proveedores' : /PLANILLA/i.test(cv) ? 'Planilla' : (cv.replace(new RegExp('^' + (r.empresaPdf.split(' ')[0] || '#') + '\\s*', 'i'), '').replace(/^PAGOS?\s*/i, '').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) || 'Pagos');
      const im = idx(/Monto Total/i);
      r.monto = ((t.match(/Monto Total:?\s*([\d,]+\.\d{2})/i) || [])[1]) || (im > 0 ? ((L[im - 1].match(/([\d,]+\.\d{2})\s*$/) || [])[1] || null) : null);
    } else if (/Reporte de cheques/i.test(t)) {
      r.tipo = 'CHQ';
      const ie = idx(/^EMPRESA\b/i);
      const le = ie >= 0 ? L[ie + 1] || '' : '';
      r.empresaPdf = ((le.match(/^(.*?(?:SOCIEDAD AN[OÓ]NIMA|S\.? ?A\.?))(?=\s|$)/i) || [])[1] || le.split(/\s+\S+\s+LOTE\b/i)[0] || '').trim();
      [...t.matchAll(/^\s*(\d{3,7})\s+.*?(?:Monetarios|Ahorros?)\s+(\d{6,})\s+(\d{2})\/(\d{2})\/(\d{4})/gim)].forEach((m) => { r.cheques.push(m[1]); r.cuenta = r.cuenta || m[2]; if (!r.fecha) r.fecha = { y: +m[5], m: +m[4], d: +m[3] }; });
      if (!r.cuenta) r.cuenta = (t.match(/\b(\d{10})\b/) || [])[1] || '';
      if (!r.fecha) { const f = t.match(/FECHA DE INGRESO[\s\S]{0,80}?(\d{2})\/(\d{2})\/(\d{4})/i); if (f) r.fecha = { y: +f[3], m: +f[2], d: +f[1] }; }
      const im = idx(/MONTO TOTAL DE OPERACIONES/i);
      r.monto = im >= 0 ? ((L[im + 1] || '').match(/([\d,]+\.\d{2})/) || [])[1] || null : null;
    }
    return r;
  }
  function empresaDe(r) {
    const L = A().cfg().empresas.filter((e) => e.activa !== false);
    const porCta = L.find((e) => [...(e.debitos || []), ...(e.cuentasPago || []), ...(e.cuentasUSD || [])].includes(r.cuenta.replace(/^0+/, '')) || [...(e.cuentasPago || []), ...(e.cuentasUSD || [])].includes(r.cuenta));
    if (porCta) return porCta.id;
    const n = N(r.empresaPdf);
    const porNom = n && L.find((e) => [e.nombre, e.corto, ...(e.alias || []), ...(e.aliasPago || [])].some((a) => { const x = N(a).replace(/[,.]/g, ''); return x && (n.replace(/[,.]/g, '').startsWith(x.split(' ')[0]) && x.split(' ')[0].length >= 4); }));
    return porNom ? porNom.id : '';
  }
  const dd = (n) => String(n).padStart(2, '0');
  function destino(x) {
    const e = A().empresa(x.empId); if (!e || !x.r.tipo || !x.r.fecha) return null;
    const usd = x.usd;
    const carpeta = `${e.carpetaPagos || ''}/Reporte Autorizacion ${x.r.tipo === 'CHQ' ? 'CHQ' : 'P Electronico'}${usd ? ' USD' : ''}/${x.r.fecha.y}`;
    const base = x.r.tipo === 'CHQ' ? `${x.r.cuenta} CHQ ${x.r.cheques.join(' ')}` : `${x.r.cuenta} PE ${dd(x.r.fecha.d)} ${dd(x.r.fecha.m)} ${x.r.convenio}`;
    return { carpeta, base };
  }

  /* ---------- carpeta Pagos ---------- */
  async function permisoP(pedir) {
    if (!baseP) return 'sin'; let p = 'prompt';
    try { p = await baseP.queryPermission({ mode: 'readwrite' }); if (p !== 'granted' && pedir) p = await baseP.requestPermission({ mode: 'readwrite' }); } catch (_) {}
    return p === 'granted' ? 'ok' : 'pedir';
  }
  async function elegirP() { baseP = await window.showDirectoryPicker({ id: 'pagos_base', mode: 'readwrite' }); await A().kvSet('basePagos', baseP); pintar(); }
  async function dir(ruta, crear) { let d = baseP; for (const p of ruta.split(/[\\/]+/).filter(Boolean)) d = await d.getDirectoryHandle(p, { create: !!crear }); return d; }
  async function libre(ruta, base) {
    let d; try { d = await dir(ruta, false); } catch (_) { return base + '.pdf'; }
    const hay = async (n) => { try { await d.getFileHandle(n); return true; } catch (_) { return false; } };
    if (!(await hay(base + '.pdf')) && !(await hay(base + ' 1.pdf'))) return base + '.pdf';
    for (let i = 2; i < 30; i++) if (!(await hay(`${base} ${i}.pdf`))) return `${base} ${i}.pdf`;
    return base + ' ' + Date.now() + '.pdf';
  }

  /* ---------- acciones ---------- */
  async function agregar(files) {
    for (const f of files) {
      if (!/\.pdf$/i.test(f.name)) { A().toast(f.name + ': sólo PDF.'); continue; }
      const bytes = new Uint8Array(await f.arrayBuffer());
      const x = { id: Math.random().toString(36).slice(2), archivo: f.name, bytes, r: null, empId: '', usd: false, nombre: '', estado: 'leyendo' };
      P.lista.push(x); pintar();
      try {
        const { t, paginas } = await texto(bytes); x.paginas = paginas; x.r = reconocer(t);
        if (!x.r.tipo) x.estado = 'No reconozco este PDF (ni Pago Electrónico ni Reporte de cheques).';
        else {
          x.empId = empresaDe(x.r);
          const e = A().empresa(x.empId);
          x.usd = x.r.usd || !!(e && (e.cuentasUSD || []).some((c) => c.replace(/^0+/, '') === x.r.cuenta.replace(/^0+/, '')));
          x.estado = '';
        }
      } catch (er) { x.estado = 'Error leyendo: ' + (er.message || er); }
      pintar();
    }
  }
  async function guardarTodo() {
    const L = P.lista.filter((x) => x.r && x.r.tipo && !x.guardado);
    if (!L.length) return A().toast('No hay PDF listos para guardar.');
    if (L.some((x) => !A().empresa(x.empId))) return A().toast('Elige la empresa de cada PDF.');
    if (L.some((x) => !x.r.fecha)) return A().toast('Hay un PDF sin fecha: revísalo.');
    if (!baseP) await elegirP().catch(() => {});
    if ((await permisoP(true)) !== 'ok') return A().toast('Elige y da permiso a la carpeta Pagos.');
    for (const x of L) {
      try {
        const e = A().empresa(x.empId);
        if (!e.carpetaPagos) throw new Error('La empresa ' + e.nombre + ' no tiene carpeta de Pagos en Parámetros.');
        x.firmado = x.firmado || await A().firmarPdf(x.bytes);
        const d = destino(x), nombre = x.nombre ? (x.nombre.endsWith('.pdf') ? x.nombre : x.nombre + '.pdf') : await libre(d.carpeta, d.base);
        const h = await (await dir(d.carpeta, true)).getFileHandle(nombre, { create: true }); const w = await h.createWritable(); await w.write(x.firmado); await w.close();
        x.guardado = d.carpeta.replace(/\//g, '\\') + '\\' + nombre; x.estado = '';
        aprender(x);
      } catch (er) { x.estado = 'No se guardó: ' + (er.message || er); }
      pintar();
    }
    const ok = L.filter((x) => x.guardado).length;
    A().toast(ok + ' de ' + L.length + ' PDF firmados y guardados.');
  }
  function aprender(x) {
    const c = A().cfg(), e = c.empresas.find((y) => y.id === x.empId); if (!e) return;
    const k = x.usd ? 'cuentasUSD' : 'cuentasPago';
    if (x.r.cuenta && !(e[k] || []).includes(x.r.cuenta)) (e[k] = e[k] || []).push(x.r.cuenta);
    if (x.r.empresaPdf && !(e.aliasPago || []).some((a) => N(a) === N(x.r.empresaPdf))) (e.aliasPago = e.aliasPago || []).push(x.r.empresaPdf);
    A().guardarCfg(c);
  }
  /* Todos los firmados en un PDF: carta horizontal, 2 hojas por página, cada una escalada a su mitad. */
  async function combinado() {
    const L = P.lista.filter((x) => x.r && x.r.tipo);
    if (!L.length) return A().toast('No hay PDF para imprimir.');
    const PL = window.PDFLib, out = await PL.PDFDocument.create();
    const W = 792, H = 612, m = 18, cw = (W - m * 3) / 2, ch = H - m * 2;
    const hojas = [];
    for (const x of L) {
      x.firmado = x.firmado || await A().firmarPdf(x.bytes);
      const src = await PL.PDFDocument.load(x.firmado, { ignoreEncryption: true });
      const emb = await out.embedPages(src.getPages());
      emb.forEach((p) => hojas.push(p));
    }
    for (let i = 0; i < hojas.length; i += 2) {
      const pg = out.addPage([W, H]);
      [hojas[i], hojas[i + 1]].forEach((p, k) => {
        if (!p) return;
        const s = Math.min(cw / p.width, ch / p.height), w = p.width * s, h = p.height * s;
        pg.drawPage(p, { x: m + k * (cw + m) + (cw - w) / 2, y: m + (ch - h) / 2, width: w, height: h });
      });
    }
    const bytes = await out.save();
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const hoy = new Date(), nom = `Pagos firmados ${hoy.getFullYear()}-${dd(hoy.getMonth() + 1)}-${dd(hoy.getDate())}.pdf`;
    const a = document.createElement('a'); a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove();
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /* ---------- pantalla ---------- */
  async function pintar() {
    const el = $('#t-pagos'); if (!el || el.classList.contains('oculto')) return;
    const p = await permisoP(false), firma = await A().kvGet('firma');
    const linea = p === 'sin' ? '<div class="carpeta"><span>Elige la carpeta <b>Pagos</b> (G:\\OneDrive\\Documents\\Panaderia\\Pagos).</span><button class="btn" data-p="base">Elegir carpeta</button></div>'
      : p === 'pedir' ? `<div class="carpeta"><span>Carpeta <b>${esc(baseP.name)}</b> · hace falta permiso.</span><button class="btn" data-p="permiso">Dar permiso</button></div>`
        : `<div class="carpeta"><span class="pill g">Lista</span><span>Carpeta <b>${esc(baseP.name)}</b></span></div>`;
    const emps = A().cfg().empresas.filter((e) => e.activa !== false);
    const fila = (x) => {
      const d = x.r && x.r.tipo ? destino(x) : null, r = x.r || {};
      const det = !r.tipo ? '' : r.tipo === 'CHQ' ? 'Cheques ' + esc(r.cheques.join(', ')) : esc(r.convenioTxt || r.convenio);
      return `<tr class="${x.estado && x.estado !== 'leyendo' ? 'mal' : ''}"><td>${esc(x.archivo)}<br><span class="muted">${x.paginas || '?'} hoja(s)</span></td>
        <td>${r.tipo ? `<b>${r.tipo === 'CHQ' ? 'Cheques' : 'Pago electrónico'}</b><br><span class="muted">${det}</span>` : esc(x.estado === 'leyendo' ? 'Leyendo…' : '—')}</td>
        <td>${r.tipo ? `<select data-pe="${x.id}"><option value="">— elige —</option>${emps.map((e) => `<option value="${e.id}"${e.id === x.empId ? ' selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select><br><span class="muted">${esc(r.empresaPdf)}</span>` : ''}</td>
        <td class="mono">${esc(r.cuenta || '')}${r.tipo ? `<br><label class="muted" title="Marca si la cuenta es en dólares" style="display:inline-flex;align-items:center;gap:6px;margin-top:5px;font-size:12px;white-space:nowrap;cursor:pointer"><input type="checkbox" data-pu="${x.id}"${x.usd ? ' checked' : ''} style="width:auto;margin:0;flex:none"><span>USD</span></label>` : ''}</td>
        <td>${r.fecha ? dd(r.fecha.d) + '/' + RZFmt.MESES[r.fecha.m - 1] + '/' + r.fecha.y : '—'}${r.monto ? '<br><span class="muted">' + (x.usd ? 'US$ ' : 'Q ') + esc(r.monto) + '</span>' : ''}</td>
        <td>${x.guardado ? `<span class="pill g">✔ Guardado</span><br><span class="muted">${esc(x.guardado)}</span>` : d ? `<input data-pn="${x.id}" value="${esc(x.nombre)}" placeholder="${esc(d.base)}" style="width:100%"><br><span class="muted">${esc((A().empresa(x.empId) || {}).carpetaPagos ? d.carpeta.replace(/\//g, '\\') : 'falta la carpeta de Pagos de la empresa')}</span>` : `<span class="muted">${esc(x.estado && x.estado !== 'leyendo' ? x.estado : '')}</span>`}
          ${x.estado && x.estado !== 'leyendo' && r.tipo ? `<br><span class="pill r">${esc(x.estado)}</span>` : ''}</td>
        <td><button class="btn sec mini" data-pq="${x.id}" title="Quitar de la lista">✕</button></td></tr>`;
    };
    el.innerHTML = `<div class="card">${linea}
      ${firma ? '' : '<div class="aviso r" style="margin-top:10px">Primero carga tu firma en Parámetros.</div>'}
      <div class="zona" id="zonaPagos" style="margin-top:12px"><b>Arrastra aquí los PDF de pagos</b> o toca para elegirlos<br><span class="muted">Pago Electrónico y Reporte de cheques del banco · se firman abajo a la derecha de cada hoja</span></div></div>
      ${P.lista.length ? `<div class="card"><div class="fila" style="justify-content:space-between"><h2>PDF de pagos (${P.lista.length})</h2>
        <div class="fila"><button class="btn" data-p="guardar">Firmar y guardar</button><button class="btn sec" data-p="imprimir">PDF para imprimir (2 por hoja)</button><button class="btn sec" data-p="limpiar">Limpiar lista</button></div></div>
        <div class="tbox" style="margin-top:10px"><table class="tb"><thead><tr><th>Archivo</th><th>Tipo</th><th>Empresa</th><th>Cuenta</th><th>Fecha</th><th>Se guarda como</th><th></th></tr></thead><tbody>${P.lista.map(fila).join('')}</tbody></table></div>
        <p class="sub" style="margin-top:8px">Si dejas el nombre en blanco se usa el sugerido; si ese día ya hay un PE con el mismo nombre se numera (… 2, … 3).</p></div>` : ''}`;
    const z = $('#zonaPagos'), inp = $('#archivosPagos');
    z.onclick = () => inp.click();
    z.ondragover = (e) => { e.preventDefault(); z.classList.add('sobre'); };
    z.ondragleave = () => z.classList.remove('sobre');
    z.ondrop = (e) => { e.preventDefault(); z.classList.remove('sobre'); agregar([...e.dataTransfer.files]); };
  }

  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-p],[data-pq]'); if (!b) return;
    if (b.dataset.pq) { P.lista = P.lista.filter((x) => x.id !== b.dataset.pq); return pintar(); }
    const k = b.dataset.p;
    if (k === 'base') return elegirP().catch(() => {});
    if (k === 'permiso') { await permisoP(true); return pintar(); }
    if (k === 'guardar') return guardarTodo();
    if (k === 'imprimir') return combinado().catch((er) => A().toast('No se pudo armar el PDF: ' + (er.message || er)));
    if (k === 'limpiar') { P.lista = []; return pintar(); }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'archivosPagos') { const fs = [...t.files]; t.value = ''; return agregar(fs); }
    const x = P.lista.find((y) => y.id === (t.dataset.pe || t.dataset.pu || t.dataset.pn)); if (!x) return;
    if (t.dataset.pe) { x.empId = t.value; x.firmado = null; }
    if (t.dataset.pu) x.usd = t.checked;
    if (t.dataset.pn) x.nombre = t.value.trim();
    pintar();
  });
  (async () => { try { baseP = await A().kvGet('basePagos'); } catch (_) { baseP = null; } })();
  window.Pagos = { pintar, _P: P, _reconocer: reconocer, _texto: texto, _agregar: agregar, _combinado: combinado };
})();
