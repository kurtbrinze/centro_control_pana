/* Planillas · núcleo (sin pantalla, se prueba en Node).
   Lee el Excel que manda el sistema (Autorizada) y el CSV que baja el banco, los compara colaborador por
   colaborador por número de cuenta y arma el nombre de los archivos como se guardan hoy:
     Semanal   → «Inceca SA Mes 11 Semana 49 zona 18»
     Quincenal → «Inceca SA Mes 11 Quincena 2»
     Bono 14   → «Inceca SA BONO 14 2026»
     Aguinaldo → «Inceca SA Aguinaldo 1era parte 2025» (diciembre) / «… 2da parte 2025» (enero del año siguiente)
   Verificación = «Verificacion <nombre>.xlsx» en <empresa>\4 Verificacion\<año>;
   PDF del banco firmado = «<nombre> Pagada.pdf» en <empresa>\3 Reporte Pago\<año>. */
(function (root) {
  'use strict';
  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const cuentaN = (v) => { const s = String(v == null ? '' : v).replace(/\.0+$/, '').replace(/[^\d]/g, ''); return s.replace(/^0+/, '') || (s ? '0' : ''); };
  const cent = (v) => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[Q,\s]/g, '')); return isFinite(n) ? Math.round(n * 100) : null; };

  /* ---------- Excel del sistema (matriz de filas, como sheet_to_json header:1) ---------- */
  const TIPOS = { semanal: 'Semanal', quincenal: 'Quincenal', bono14: 'Bono 14', aguinaldo: 'Aguinaldo' };
  function leerSistema(m) {
    const top = m.slice(0, 6).map((r) => (r || []).map((c) => norm(c)).join(' | ')).join(' || ');
    let tipo = /AGUINALDO/.test(top) ? 'aguinaldo' : /BONO ANUAL|BONO 14/.test(top) ? 'bono14' : /QUINCENAL/.test(top) ? 'quincenal' : /SEMANAL/.test(top) ? 'semanal' : null;
    /* Encabezado: la primera fila con «Cuenta» y «Nombre». */
    let hi = -1;
    for (let i = 0; i < Math.min(m.length, 30); i++) { const r = (m[i] || []).map(norm); if (r.some((c) => /^CUENTA( BANCARIA)?$/.test(c)) && r.includes('NOMBRE')) { hi = i; break; } }
    if (hi < 0) throw new Error('No encontré el encabezado (Cuenta / Nombre) en el Excel del sistema.');
    const H = (m[hi] || []).map(norm), col = (...rx) => { for (const x of rx) { const i = H.findIndex((h) => x.test(h)); if (i >= 0) return i; } return -1; };
    const cMonto = (() => {
      if (tipo === 'semanal' || tipo === 'quincenal') { const i = col(/^MONTO NETO DEVENGADO$/); if (i >= 0) return i; }
      let i = -1; H.forEach((h, k) => { if (/^(AGUINALDO|BONO ANUAL)/.test(h)) i = k; }); if (i >= 0) return i;
      return col(/^MONTO NETO DEVENGADO$/, /^MONTO/);
    })();
    const c = { no: col(/^NO\.?$/), emp: col(/^EMPRESA$/), cod: col(/^CODIGO$/), tipoC: col(/^TIPO (DE )?CUENTA$/, /^SISTEMA$/), cuenta: col(/^CUENTA BANCARIA$/, /^CUENTA$/), id: col(/^IDENTIFICACION$/, /^ID$/), nom: col(/^NOMBRE$/), monto: cMonto };
    if (c.cuenta < 0 || c.monto < 0) throw new Error('No encontré la columna de cuenta o de monto en el Excel del sistema.');
    if (!tipo) tipo = c.monto >= 0 && /AGUINALDO/.test(H[c.monto]) ? 'aguinaldo' : /BONO/.test(H[c.monto]) ? 'bono14' : 'quincenal';
    /* Datos del encabezado: el valor a la derecha de cada etiqueta. */
    const etiqueta = (rx) => { for (let i = 0; i < hi; i++) { const r = m[i] || []; for (let k = 0; k < r.length; k++) if (rx.test(norm(r[k]))) { for (let j = k + 1; j < Math.min(r.length, k + 4); j++) if (r[j] != null && String(r[j]).trim() !== '') return r[j]; } } return null; };
    const enc = { anio: +etiqueta(/^ANO$/) || null, mes: +etiqueta(/^MES$/) || null, quincena: +etiqueta(/^QUINCENA$/) || null, semana: +etiqueta(/^SEMANA$/) || null, fIni: etiqueta(/^FECHA INICIAL$/), fFin: etiqueta(/^FECHA FINAL$/), dias: +etiqueta(/^DIAS$/) || null };
    if (tipo === 'aguinaldo' || tipo === 'bono14') { for (let i = 0; i < hi; i++) for (const x of m[i] || []) { if (/^\d{4}$/.test(String(x).trim())) enc.anio = enc.anio || +x; else if (x instanceof Date && !isNaN(x)) enc.anio = enc.anio || x.getFullYear(); } }
    const filas = [], empresas = {};
    let totalSistema = null;
    for (let i = hi + 1; i < m.length; i++) {
      const r = m[i] || [];
      if (r.some((x) => /^TOTAL(ES)?$/.test(norm(x)))) { totalSistema = cent(r[c.monto]); break; }
      const cu = cuentaN(r[c.cuenta]), mo = cent(r[c.monto]);
      /* Total sin etiqueta (Aguinaldo / Bono 14): fila con solo el número en la columna de monto. */
      if (!cu && filas.length && mo && r.every((x, k) => k === c.monto || x == null || String(x).trim() === '')) { totalSistema = mo; break; }
      if (!cu) continue;
      const e = c.emp >= 0 ? String(r[c.emp] ?? '').trim() : '';
      if (e) empresas[e] = (empresas[e] || 0) + 1;
      filas.push({ fila: i + 1, no: c.no >= 0 ? r[c.no] : filas.length + 1, empresa: e, codigo: c.cod >= 0 ? String(r[c.cod] ?? '').trim() : '', tipoCuenta: c.tipoC >= 0 ? String(r[c.tipoC] ?? '').trim() : '', cuenta: cu, cuentaTxt: String(r[c.cuenta] ?? '').trim(), id: c.id >= 0 ? String(r[c.id] ?? '').trim() : '', nombre: String(r[c.nom] ?? '').trim(), monto: mo || 0 });
    }
    const empresa = Object.entries(empresas).sort((a, b) => b[1] - a[1]).map(([k]) => k)[0] || '';
    return { tipo, enc, filas, empresa, empresas: Object.keys(empresas), totalSistema, encabezado: hi, columnaMonto: H[c.monto] };
  }

  /* ---------- CSV del banco ---------- */
  function partirCsv(txt) {
    const out = []; let f = [], v = '', q = false;
    for (let i = 0; i < txt.length; i++) {
      const ch = txt[i];
      if (q) { if (ch === '"') { if (txt[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += ch; continue; }
      if (ch === '"') q = true; else if (ch === ',') { f.push(v); v = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; f.push(v); out.push(f); f = []; v = ''; } else v += ch;
    }
    if (v !== '' || f.length) { f.push(v); out.push(f); }
    return out.filter((r) => r.some((x) => String(x).trim() !== ''));
  }
  const fechaBanco = (s) => { const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); return m ? { y: +m[3], m: +m[2], d: +m[1], txt: m[0], iso: m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0') } : null; };
  function leerBanco(txt) {
    const R = partirCsv(String(txt).replace(/^﻿/, '').replace(/&#43;/g, '+'));
    const H = (R[0] || []).map(norm), ix = (rx) => H.findIndex((h) => rx.test(h));
    const c = { op: ix(/^NO OP/), cuenta: ix(/^CUENTA/), nom: ix(/^NOMBRE/), tipo: ix(/^TIPO OPERACION/), monto: ix(/^MONTO/), adenda: ix(/^ADENDA/), fecha: ix(/^FECHA ENV/), estatus: ix(/^ESTATUS/), id: ix(/^ID LOCAL/) };
    if (c.cuenta < 0 || c.monto < 0 || c.tipo < 0) throw new Error('El CSV no parece el del banco (falta Cuenta a Acreditar, Tipo Operacion o Monto).');
    const debitos = [], creditos = [];
    R.slice(1).forEach((r, k) => {
      const x = { fila: k + 2, op: r[c.op], cuenta: cuentaN(r[c.cuenta]), cuentaTxt: String(r[c.cuenta] ?? '').trim(), nombre: String(r[c.nom] ?? '').trim(), tipo: norm(r[c.tipo]), monto: cent(r[c.monto]) || 0, adenda: String(r[c.adenda] ?? '').trim(), fecha: fechaBanco(r[c.fecha]), estatus: String(r[c.estatus] ?? '').trim(), crudo: r };
      if (/DEBITO/.test(x.tipo)) debitos.push(x); else if (/CREDITO/.test(x.tipo)) creditos.push(x);
    });
    const adenda = (creditos[0] || debitos[0] || {}).adenda || (debitos[0] || {}).nombre || '';
    const sem = adenda.match(/semana\s*(\d{1,2})/i), zona = adenda.match(/zona\s*(\d{1,2})/i);
    const todo = R.slice(1).map((r) => r.join(' ')).join(' ');
    const parte = /segunda|2da|2a\.? parte/i.test(todo) ? '2da' : /primera|1era|1ra|1a\.? parte/i.test(todo) ? '1era' : null;
    return { encabezado: R[0], filas: R.slice(1), debitos, creditos, cuentaDebito: debitos[0] ? debitos[0].cuenta : '', totalDebito: debitos.reduce((a, x) => a + x.monto, 0), totalCreditos: creditos.reduce((a, x) => a + x.monto, 0), adenda, parte, semana: sem ? +sem[1] : null, zona: zona ? zona[1] : null, fecha: (debitos[0] || creditos[0] || {}).fecha || null };
  }

  /* Nombres parecidos: el banco recorta a 40 letras, pone apellidos primero y cambia Ñ por #. */
  function parecido(a, b) {
    const t = (s) => norm(s).replace(/#/g, 'N').replace(/[^A-Z ]/g, ' ').split(' ').filter((w) => w.length > 2 && !['DEL', 'LAS', 'LOS'].includes(w));
    const A = t(a), B = new Set(t(b)); if (!A.length || !B.size) return true;
    const comun = A.filter((w) => B.has(w) || [...B].some((x) => x.length >= 4 && (w.startsWith(x) || x.startsWith(w)))).length;
    return comun >= Math.min(2, A.length);
  }

  /* ---------- comparación ---------- */
  function comparar(S, B) {
    const porCuenta = new Map();
    B.creditos.forEach((x) => { const l = porCuenta.get(x.cuenta) || []; l.push(x); porCuenta.set(x.cuenta, l); });
    const usados = new Set(), filas = [], cuentaSis = new Map();
    S.filas.forEach((f) => cuentaSis.set(f.cuenta, (cuentaSis.get(f.cuenta) || 0) + 1));
    S.filas.forEach((f) => {
      const l = (porCuenta.get(f.cuenta) || []).filter((x) => !usados.has(x));
      /* Si hay varios pagos a la misma cuenta, el de igual monto primero. */
      const b = l.find((x) => x.monto === f.monto) || l[0] || null;
      if (b) usados.add(b);
      const dif = f.monto - (b ? b.monto : 0);
      /* Monto autorizado en Q0 y sin pago en el banco: no se le paga nada, no es descuadre. */
      const est = !b ? (f.monto === 0 ? 'cero' : 'falta') : dif !== 0 ? 'monto' : 'ok';
      const avisos = [];
      if (cuentaSis.get(f.cuenta) > 1) avisos.push('Cuenta repetida en el sistema');
      if (b && !parecido(f.nombre, b.nombre)) avisos.push('El nombre del banco no se parece: ' + b.nombre);
      filas.push({ ...f, banco: b, montoBanco: b ? b.monto : null, dif, est, avisos });
    });
    const sobran = B.creditos.filter((x) => !usados.has(x));
    const totalAut = S.filas.reduce((a, f) => a + f.monto, 0);
    const res = {
      filas, sobran, totalAut, totalBanco: B.totalCreditos, totalDebito: B.totalDebito, totalSistema: S.totalSistema,
      ok: filas.filter((f) => f.est === 'ok').length, cero: filas.filter((f) => f.est === 'cero').length,
      malas: filas.filter((f) => f.est !== 'ok' && f.est !== 'cero').length,
    };
    res.problemas = [];
    if (res.malas) res.problemas.push(res.malas + ' colaborador(es) con descuadre.');
    if (sobran.length) res.problemas.push(sobran.length + ' pago(s) en el banco que no están autorizados.');
    if (totalAut !== B.totalCreditos) res.problemas.push('El total autorizado no es igual a la suma de créditos del banco.');
    if (B.debitos.length && B.totalDebito !== B.totalCreditos) res.problemas.push('El débito del banco no es igual a la suma de créditos.');
    if (S.totalSistema != null && S.totalSistema !== totalAut) res.problemas.push('La fila TOTALES del sistema no es igual a la suma de colaboradores.');
    res.cuadra = !res.problemas.length;
    return res;
  }

  /* ---------- nombres y carpetas ---------- */
  const PARTE = { 12: '1era', 1: '2da' };
  function periodo(tipo, S, B, extra) {
    const fb = B && B.fecha ? B.fecha : null, hoy = extra.hoy || new Date();
    const anioPago = fb ? fb.y : hoy.getFullYear(), mesPago = fb ? fb.m : hoy.getMonth() + 1;
    const p = { tipo, anioCarpeta: anioPago };
    if (tipo === 'semanal') { p.mes = extra.mes ?? S.enc.mes ?? mesPago; p.semana = extra.semana ?? (B && B.semana) ?? null; p.zona = extra.zona ?? null; }
    else if (tipo === 'quincenal') { p.mes = extra.mes ?? S.enc.mes ?? mesPago; p.quincena = extra.quincena ?? S.enc.quincena ?? (fb && fb.d <= 20 ? 1 : 2); }
    else if (tipo === 'bono14') { p.anio = extra.anio ?? anioPago; }
    else if (tipo === 'aguinaldo') { p.parte = extra.parte ?? (B && B.parte) ?? (fb ? (PARTE[mesPago] || (mesPago >= 7 ? '1era' : '2da')) : null) ?? '1era'; p.anio = extra.anio ?? S.enc.anio ?? (p.parte === '2da' ? anioPago - 1 : anioPago); }
    return p;
  }
  function nombre(corto, p) {
    if (p.tipo === 'semanal') return `${corto} Mes ${p.mes} Semana ${p.semana ?? '?'}${p.zona ? ' zona ' + p.zona : ''}`;
    if (p.tipo === 'quincenal') return `${corto} Mes ${p.mes} Quincena ${p.quincena}`;
    if (p.tipo === 'bono14') return `${corto} BONO 14 ${p.anio}`;
    return `${corto} Aguinaldo ${p.parte} parte ${p.anio}`;
  }

  /* ---------- correo (.eml que Outlook abre como borrador) ---------- */
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return (typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64')).replace(/.{1,76}/g, '$&\r\n'); };
  const utf8 = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : Buffer.from(s, 'utf8'));
  const encab = (s) => /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + b64(utf8(s)).replace(/\r\n/g, '') + '?=';
  function eml({ para, cc, asunto, cuerpo, adjuntos }) {
    const lim = '----=_Planillas_' + Date.now().toString(36);
    const L = ['X-Unsent: 1', 'MIME-Version: 1.0', 'To: ' + (para || ''), ...(cc ? ['Cc: ' + cc] : []), 'Subject: ' + encab(asunto || ''), 'Content-Type: multipart/mixed; boundary="' + lim + '"', '', '--' + lim,
      'Content-Type: text/plain; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64(utf8(cuerpo || ''))];
    (adjuntos || []).forEach((a) => {
      const n = encodeURIComponent(a.nombre);
      L.push('--' + lim, `Content-Type: ${a.tipo}; name="${encab(a.nombre)}"`, 'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename*=UTF-8''${n}`, '', b64(a.bytes));
    });
    L.push('--' + lim + '--', '');
    return L.join('\r\n');
  }

  const api = { norm, cuentaN, cent, leerSistema, leerBanco, partirCsv, comparar, parecido, periodo, nombre, eml, TIPOS, fechaBanco };
  if (typeof module !== 'undefined') module.exports = api; else root.PlanCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
