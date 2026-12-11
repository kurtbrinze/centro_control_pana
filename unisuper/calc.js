/* UniSuper CD — lectura del crudo, cálculo del envío y PDF de control de salida.
   No toca la pantalla: funciona en el navegador (window.USCalc) y en Node. */
(function (root) {
  'use strict';

  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const COLS = { fecha: 'fecha', tipo: 'tiporequerimiento', cliente: 'cliente', nombre: 'clientenombre', ruta: 'ruta',
    rutaNombre: 'rutanombre', codigo: 'codigoqsystems', descripcion: 'descripcion', cantidad: 'cantidad' };
  const REQ = ['fecha', 'cliente', 'nombre', 'ruta', 'codigo', 'cantidad'];

  /* Capacidad por parrilla: la misma de toda la panadería (la de Entregas a CEDI),
     más las claves que CEDI no maneja, tomadas del Consolidado Torre. */
  const CAP_INICIAL = { S19: 12, '5HM4': 15, SR16: 12, '10HD7': 7, '10HR3': 10, '5HD2': 18, S13: 18, S26: 10, '6PC4': 14, S25: 10, '5CHD': 20, '1CHD': 50,
    '6MU1': 17, S16: 12, LS19B: 10, '5HC1': 20, '8PL1': 20, S25M: 10 };
  const PARR_X_VIAJE = 12;

  function fechaDe(v) {
    if (v == null || v === '') return null;
    const p = (n) => String(n).padStart(2, '0');
    if (typeof v === 'number' && isFinite(v) && v > 1) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + p(v.getMonth() + 1) + '-' + p(v.getDate());
    const s = String(v).trim();
    let r = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (r) return (r[3].length === 2 ? '20' + r[3] : r[3]) + '-' + r[2].padStart(2, '0') + '-' + r[1].padStart(2, '0');
    r = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return r ? r[1] + '-' + r[2] + '-' + r[3] : null;
  }
  const entero = (v) => { const s = String(v ?? '').trim(); return /^\d+(\.0+)?$/.test(s) ? String(parseInt(s, 10)) : s; };
  const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(n) ? n : 0; };
  const tipoDe = (v) => { const n = norm(v); return n.includes('cambio') ? 'Cambios' : n.includes('repos') ? 'Reposición' : 'Normal'; };

  /** Filas (matriz) de una hoja → líneas del crudo. */
  function leerFilas(filas, nombre) {
    let hi = -1, idx = null;
    for (let i = 0; i < Math.min(filas.length, 25); i++) {
      const n = (filas[i] || []).map(norm);
      if (n.includes('ruta') && n.includes('cantidad')) { hi = i; idx = {}; for (const [k, c] of Object.entries(COLS)) { const j = n.indexOf(c); if (j >= 0) idx[k] = j; } break; }
    }
    if (hi < 0) throw new Error('"' + nombre + '" no parece un crudo del sistema: no encuentro las columnas Ruta y Cantidad.');
    const falta = REQ.filter((k) => idx[k] == null);
    if (falta.length) throw new Error('A "' + nombre + '" le faltan columnas: ' + falta.join(', '));
    const g = (f, k) => (idx[k] == null ? null : f[idx[k]]);
    const lineas = [];
    for (let i = hi + 1; i < filas.length; i++) {
      const f = filas[i]; if (!f) continue;
      const fecha = fechaDe(g(f, 'fecha')), ruta = entero(g(f, 'ruta')), codigo = String(g(f, 'codigo') ?? '').trim();
      if (!fecha || !ruta || !codigo) continue;
      lineas.push({ fecha, ruta, codigo, tipo: tipoDe(g(f, 'tipo')), cliente: entero(g(f, 'cliente')),
        nombre: String(g(f, 'nombre') ?? '').trim().replace(/\s+/g, ' '), rutaNombre: String(g(f, 'rutaNombre') ?? '').trim(),
        cantidad: num(g(f, 'cantidad')) });
    }
    if (!lineas.length) throw new Error('"' + nombre + '" no tiene líneas con fecha y ruta.');
    return lineas;
  }
  function leerLibro(buffer, nombre, XLSX) {
    const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
    let err = null;
    for (const n of wb.SheetNames) {
      try { return leerFilas(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }), nombre); } catch (e) { err = e; }
    }
    throw err || new Error('No pude leer "' + nombre + '".');
  }

  /** Arma el envío: tiendas × claves de la fecha de entrega, el resumen por clave y los avisos.
      cfg = { rutas:['900'], clientes:{ '12913':'La Torre Gualan' }, cap:{clave:u}, viaje:12 } */
  function armar(lineas, cfg) {
    const rutas = new Set((cfg.rutas || ['900']).map(String));
    const lista = cfg.clientes || {}, conLista = Object.keys(lista).length > 0;
    const avisos = [];
    const esUS = (l) => conLista ? !!lista[l.cliente] : rutas.has(l.ruta);
    let sel = lineas.filter(esUS);
    if (conLista) {
      const fuera = {}; lineas.filter((l) => rutas.has(l.ruta) && !lista[l.cliente]).forEach((l) => { fuera[l.cliente] = l.nombre; });
      const n = Object.keys(fuera).length;
      if (n) avisos.push({ t: 'a', m: n + ' cliente(s) de la ruta ' + [...rutas].join(', ') + ' no están en la lista de tiendas UniSuper y quedaron fuera: ' + Object.entries(fuera).map(([c, nm]) => c + ' ' + nm).join(' · ') + '. Agrégalos en Ajustes si son del envío.' });
    }
    if (!sel.length) return { vacio: true, avisos: avisos.concat({ t: 'r', m: conLista ? 'El crudo no trae ningún cliente de la lista de tiendas UniSuper.' : 'El crudo no trae líneas de la ruta ' + [...rutas].join(', ') + '.' }) };
    // Fecha de entrega: la de la columna FECHA (la más repetida en las líneas del envío)
    const cuenta = {}; sel.forEach((l) => { cuenta[l.fecha] = (cuenta[l.fecha] || 0) + 1; });
    const fechas = Object.entries(cuenta).sort((a, b) => b[1] - a[1]);
    const fecha = fechas[0][0];
    if (fechas.length > 1) {
      avisos.push({ t: 'a', m: 'El crudo trae más de una fecha para estas tiendas (' + fechas.map(([f, n]) => fmtFecha(f) + ': ' + n + ' líneas').join(', ') + '). Se usa solo la del ' + fmtFecha(fecha) + '.' });
      sel = sel.filter((l) => l.fecha === fecha);
    }
    const tipos = {}; sel.forEach((l) => { if (l.tipo !== 'Normal') tipos[l.tipo] = (tipos[l.tipo] || 0) + l.cantidad; });
    if (Object.keys(tipos).length) avisos.push({ t: 'a', m: 'Incluye líneas que no son venta normal: ' + Object.entries(tipos).map(([t, n]) => t + ' ' + n + ' u').join(', ') + '.' });

    const tiendas = {};
    sel.forEach((l) => {
      const t = tiendas[l.cliente] || (tiendas[l.cliente] = { cliente: l.cliente, nombre: lista[l.cliente] || l.nombre, q: {}, total: 0 });
      t.q[l.codigo] = (t.q[l.codigo] || 0) + l.cantidad; t.total += l.cantidad;
    });
    const T = Object.values(tiendas).filter((t) => t.total !== 0).sort((a, b) => (parseInt(a.cliente, 10) || 0) - (parseInt(b.cliente, 10) || 0) || a.cliente.localeCompare(b.cliente));
    const tot = {}; T.forEach((t) => Object.entries(t.q).forEach(([c, v]) => { tot[c] = (tot[c] || 0) + v; }));
    const claves = Object.keys(tot).filter((c) => tot[c] > 0).sort((a, b) => a.localeCompare(b, 'es'));
    const viaje = +cfg.viaje || PARR_X_VIAJE, cap = cfg.cap || CAP_INICIAL;
    const sinCap = [];
    const resumen = claves.map((it) => {
      const enviar = tot[it], u = +cap[it] || 0;
      if (!u) sinCap.push(it);
      const parr = u ? Math.floor(enviar / u) : 0, uni = u ? enviar - parr * u : enviar;
      return { it, enviar, u, parr, uni, viajes: Math.floor(parr / viaje), parrRest: parr % viaje, totalParr: u && enviar ? Math.ceil(enviar / u) : 0 };
    });
    if (sinCap.length) avisos.push({ t: 'r', m: 'Sin capacidad por parrilla: ' + sinCap.join(', ') + '. Agrégala en Rendimientos y capacidades (Centro de Control).' });
    return {
      fecha, tiendas: T, claves, resumen, viaje, avisos,
      unidades: resumen.reduce((a, r) => a + r.enviar, 0), parrillas: resumen.reduce((a, r) => a + r.totalParr, 0),
    };
  }

  const DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const partes = (f) => { const [y, m, d] = f.split('-').map(Number); return { y, m, d, dow: new Date(Date.UTC(y, m - 1, d)).getUTCDay() }; };
  const p2 = (n) => String(n).padStart(2, '0');
  const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  /* En pantalla y en el PDF: 11/DIC/2026 (el nombre del archivo sigue con números). */
  function fmtFecha(f) { const p = partes(f); return p2(p.d) + '/' + MESES[p.m - 1] + '/' + p.y; }
  function diaFecha(f) { return DIA[partes(f).dow] + ' ' + fmtFecha(f); }
  function nombreArchivo(f) { const p = partes(f); return p2(p.m) + '_' + p2(p.d) + '_' + p.y + ' Unisuper CD.pdf'; }

  /* ── PDF ──
     Una hoja carta vertical si cabe todo: cuadros por tienda (1 copia) y, abajo, el resumen
     por clave dos veces para cortar. Si no cabe: hojas de cuadros y luego una hoja con los dos
     resúmenes (o una por resumen si las claves no caben en media hoja). */
  function pdf(E, jsPDF) {
    const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
    const W = 612, H = 792, M = 24;
    const C = { ink: [17, 24, 39], gray: [107, 114, 128], faint: [184, 190, 201], line: [205, 210, 218], band: [241, 243, 247] };
    const color = (k, what) => { const c = C[k]; if (what === 'draw') doc.setDrawColor(...c); else if (what === 'fill') doc.setFillColor(...c); else doc.setTextColor(...c); };
    const font = (st, sz) => { doc.setFont('helvetica', st); doc.setFontSize(sz); };
    const fitSize = (txt, st, sz, maxw, min) => { font(st, sz); while (sz > (min || 3) && doc.getTextWidth(txt) > maxw) { sz -= 0.25; font(st, sz); } return sz; };
    const titulo = (E.titulo || 'UNISUPER CD') + '  ' + diaFecha(E.fecha);

    // Medidas de los cuadros
    const cols = 4, gx = 10, bw = (W - 2 * M - (cols - 1) * gx) / cols, hh = 13, gy = 14, top = 56;
    const n = E.claves.length, rh = n > 14 ? Math.max(8, 154 / n) : 11, bh = hh + n * rh;
    const filasT = Math.ceil(E.tiendas.length / cols);
    // Medidas del resumen
    const RH = Math.min(13.2, Math.max(9, 260 / Math.max(1, E.resumen.length)));
    const blockH = 8 + 14 + E.resumen.length * RH + 40;
    const altoCuadros = filasT * (bh + gy) + 6;
    const unaHoja = top + altoCuadros + 2 * (blockH + 18) <= H - 18;
    const filasPg = Math.max(1, Math.floor((H - M - top - 10) / (bh + gy)));
    const hojasCuadros = unaHoja ? 1 : Math.ceil(filasT / filasPg);
    const dosEnUna = blockH + 30 <= H / 2;
    const total = unaHoja ? 1 : hojasCuadros + (dosEnUna ? 1 : 2);
    let page = 0;
    const newPage = () => { if (page > 0) doc.addPage(); page++; };
    const hoja = (y) => { font('normal', 8.5); color('gray'); doc.text('Hoja ' + page + ' de ' + total, W - M, y, { align: 'right' }); color('ink'); };

    const cuadros = (desde, hasta) => {
      font('bold', 12); color('ink'); doc.text(titulo, M, 32); hoja(32);
      font('normal', 8.5); color('gray');
      doc.text('Fecha de entrega ' + fmtFecha(E.fecha) + '   ·   Cuadros por tienda (' + E.tiendas.length + ')   ·   ' + E.unidades + ' unidades', M, 45);
      E.tiendas.slice(desde, hasta).forEach((s, i) => {
        const idx = desde + i + 1, col = i % cols, row = Math.floor(i / cols);
        const x = M + col * (bw + gx), y = top + row * (bh + gy);
        let nx = x;
        font('normal', 6.5); color('gray'); doc.text(String(idx), nx, y + 9); nx += doc.getTextWidth(String(idx)) + 3;
        if (!E.sinCodigo) { font('bold', 8.5); color('ink'); doc.text(s.cliente, nx, y + 9); nx += doc.getTextWidth(s.cliente) + 3; }
        const sz = fitSize(s.nombre, 'normal', 7.6, x + bw - nx, 3.5); font('normal', sz); doc.text(s.nombre, nx, y + 9);
        const y0 = y + hh;
        doc.setLineWidth(0.5); color('line', 'draw');
        E.claves.forEach((it, k) => {
          const ry = y0 + k * rh, v = s.q[it] || 0;
          if (k) doc.line(x, ry, x + bw, ry);
          font('normal', Math.min(7.4, rh * 0.68)); color(v ? 'ink' : 'faint'); doc.text(it, x + 3, ry + rh - rh * 0.29);
          if (v) { font('bold', Math.min(9.3, rh * 0.85)); color('ink'); doc.text(String(v), x + bw - 4, ry + rh - rh * 0.25, { align: 'right' }); }
        });
        doc.setLineWidth(0.9); color('ink', 'draw'); doc.rect(x, y0, bw, n * rh, 'S');
        font('normal', 7); color('gray'); doc.text('Total ' + s.total, x + bw - 4, y0 + n * rh + 8.5, { align: 'right' }); color('ink');
      });
      const filas = Math.ceil((hasta - desde) / cols);
      const fin = top + filas * (bh + gy) + 4;
      font('normal', 6.5); color('gray'); doc.text('Clave en gris: esa tienda no la lleva en esta entrega.', M, fin); color('ink');
      return fin;
    };

    const cw = [['CLAVE', 70], ['A ENTREGAR', 80], ['PARR + UNI', 80], ['VIAJES + PARR + UNI', 130], ['CONTEO', 134], ['PARRILLAS', 70]];
    const tw = cw.reduce((a, c) => a + c[1], 0);
    const bloque = (y0) => {
      font('bold', 11.5); color('ink'); doc.text(titulo + '   ·   Resumen por clave', M, y0);
      if (!unaHoja) hoja(y0);
      let y = y0 + 8;
      color('band', 'fill'); doc.rect(M, y, tw, 14, 'F');
      let x = M; font('bold', 7); color('ink'); cw.forEach(([t, w]) => { doc.text(t, x + w / 2, y + 10, { align: 'center' }); x += w; });
      y += 14;
      E.resumen.forEach((r, k) => {
        const ry = y + k * RH;
        const vals = [r.it, String(r.enviar), r.u ? r.parr + ' + ' + r.uni : '', r.u ? r.viajes + ' + ' + r.parrRest + ' + ' + r.uni : '', '', r.totalParr ? String(r.totalParr) : ''];
        let xx = M;
        cw.forEach(([t, w], c) => {
          const big = t === 'A ENTREGAR' || t === 'VIAJES + PARR + UNI';
          font(big || t === 'CLAVE' ? 'bold' : 'normal', (big ? 10 : 8.8) * Math.min(1, RH / 13.2)); color('ink');
          doc.text(vals[c], xx + w / 2, ry + RH - RH * 0.27, { align: 'center' }); xx += w;
        });
        if (k) { doc.setLineWidth(0.4); color('line', 'draw'); doc.line(M, ry, M + tw, ry); }
      });
      const bot = y + E.resumen.length * RH;
      doc.setLineWidth(0.9); color('ink', 'draw'); doc.rect(M, y0 + 8, tw, bot - (y0 + 8), 'S');
      color('band', 'fill'); doc.rect(M, bot + 4, tw, 18, 'F');
      const tv = ['TOTAL', String(E.unidades), '', '', '', String(E.parrillas)];
      x = M; cw.forEach(([t, w], c) => { font('bold', 10.5); color('ink'); doc.text(tv[c], x + w / 2, bot + 17, { align: 'center' }); x += w; });
      font('normal', 6.8); color('gray'); doc.text('Parrillas por viaje: ' + E.viaje + '.   Tiendas: ' + E.tiendas.length + '.', M, bot + 33);
      font('normal', 7); doc.text('FECHA ENTREGA', M + tw * 0.55, bot + 33);
      font('bold', 10); color('ink'); doc.text(diaFecha(E.fecha), M + tw * 0.55 + 66, bot + 33.5);
      return bot + 40;
    };
    const corte = (y) => {
      doc.setLineDashPattern([4, 4], 0); doc.setLineWidth(0.6); color('line', 'draw'); doc.line(M, y, W - M, y); doc.setLineDashPattern([], 0);
      font('normal', 6.5); color('gray'); doc.text('cortar aquí', W / 2, y - 3, { align: 'center' }); color('ink');
    };

    if (unaHoja) {
      newPage();
      const fin = cuadros(0, E.tiendas.length);
      const libre = H - 18 - fin - 2 * blockH, gap = Math.max(36, libre / 2);
      let y = fin + gap / 2 + 4; corte(y - 14); const e1 = bloque(y);
      y = e1 + gap / 2 + 4; corte(y - 14); bloque(y);
    } else {
      const porHoja = filasPg * cols;
      for (let p = 0; p < hojasCuadros; p++) { newPage(); cuadros(p * porHoja, Math.min(E.tiendas.length, (p + 1) * porHoja)); }
      if (dosEnUna) { newPage(); bloque(36); corte(H / 2); bloque(H / 2 + 26); }
      else { newPage(); bloque(36); newPage(); bloque(36); }
    }
    return doc;
  }

  root.USCalc = { leerFilas, leerLibro, armar, pdf, fmtFecha, diaFecha, nombreArchivo, CAP_INICIAL, PARR_X_VIAJE, norm };
  if (typeof module !== 'undefined') module.exports = root.USCalc;
})(typeof window !== 'undefined' ? window : globalThis);
