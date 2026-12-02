/* Walmart Análisis · Excel con las plantillas de Kurt (DataBase\Plantillas IA).
   Se edita el XML de cada hoja dentro del .xlsx (JSZip): sólo se escriben valores en las celdas, cada
   una con el estilo que ya tiene en la plantilla. Formatos, colores, tablas, tablas dinámicas, gráficas
   y fórmulas quedan como están; al abrir, Excel recalcula (fullCalcOnLoad).
   - Promedio Venta.xlsx: filas desde la 2 (tienda, formato, nombre, item, clave, 5 semanas, promedio).
   - IP Diario Anual.xlsx: las filas de combinaciones ya vienen en la plantilla; se buscan por tienda (C)
     e item (H) y se llenan los días (desde J = 1 de enero) en IP, V Diaria, IP Negativos, IP 0 e INSTOCK.
   - DB.xlsx: tablas vacías; se escriben las combinaciones (C:K) y los días (desde L) en IP DIARIO y
     VT DIARIO, las semanas en VT SEMANAL y DEV SEMANAL, y el Fill Rate. */
(function () {
  'use strict';
  const COL = (n) => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const IDX = (s) => { let n = 0; for (const ch of s) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const xesc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const celda = (ref, s, v) => {
    const st = s ? ` s="${s}"` : '';
    if (v == null || v === '') return `<c r="${ref}"${st}/>`;
    if (typeof v === 'number') return isFinite(v) ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}"${st}/>`;
    return `<c r="${ref}"${st} t="inlineStr"><is><t>${xesc(v)}</t></is></c>`;
  };
  const RX_C = /<c r="([A-Z]+)(\d+)"([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g;
  const estiloDe = (attrs) => { const m = attrs.match(/\ss="(\d+)"/); return m ? m[1] : null; };

  async function abrirZip(buf) { return JSZip.loadAsync(buf); }
  async function hojas(zip) {
    const wb = await zip.file('xl/workbook.xml').async('string');
    const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const rid = {}; rels.replace(/<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g, (_, i, t) => { rid[i] = t; });
    rels.replace(/<Relationship [^>]*Target="([^"]+)"[^>]*Id="([^"]+)"/g, (_, t, i) => { rid[i] = rid[i] || t; });
    const out = {};
    wb.replace(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g, (_, n, r) => { const t = rid[r].replace(/^\/?(xl\/)?/, ''); out[n.replace(/&amp;/g, '&')] = 'xl/' + t; });
    return { wb, out };
  }
  async function sst(zip) {
    const f = zip.file('xl/sharedStrings.xml'); if (!f) return [];
    const x = await f.async('string'), out = [];
    x.replace(/<si>([\s\S]*?)<\/si>/g, (_, s) => { out.push(s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); });
    return out;
  }
  const valorCelda = (attrs, inner, S) => { if (!inner) return null; const v = inner.match(/<v>([\s\S]*?)<\/v>/); if (!v) { const t = inner.match(/<t[^>]*>([\s\S]*?)<\/t>/); return t ? t[1] : null; } return /t="s"/.test(attrs) ? S[+v[1]] : v[1]; };
  /* Recorre las filas de una hoja: fn(numFila, xmlFila) → xml nuevo de la fila (o el mismo). */
  function porFila(xml, fn) {
    const a = xml.indexOf('<sheetData'), b = xml.indexOf('</sheetData>');
    if (a < 0 || b < 0) return xml;
    const ini = xml.indexOf('>', a) + 1, cuerpo = xml.slice(ini, b);
    const partes = [];
    let i = 0;
    while (i < cuerpo.length) {
      const r0 = cuerpo.indexOf('<row ', i); if (r0 < 0) { partes.push(cuerpo.slice(i)); break; }
      partes.push(cuerpo.slice(i, r0));
      let r1 = cuerpo.indexOf('</row>', r0), cierre = 6;
      const autoc = cuerpo.indexOf('/>', r0), abre = cuerpo.indexOf('>', r0);
      if (autoc >= 0 && autoc + 1 === abre) { r1 = autoc; cierre = 2; }
      const fila = cuerpo.slice(r0, r1 + cierre);
      const n = +(fila.match(/^<row r="(\d+)"/) || [0, 0])[1];
      partes.push(fn(n, fila));
      i = r1 + cierre;
    }
    return xml.slice(0, ini) + partes.join('') + xml.slice(b);
  }
  /* Escribe valores en una fila: vals = { 'J': 12, ... } (columna → valor; undefined = no tocar). Las
     celdas que no existen se agregan en orden, con el estilo de `estilos[col]` si se da. */
  function escribirFila(fila, n, vals, estilos) {
    const pend = new Map(Object.entries(vals).filter(([, v]) => v !== undefined));
    if (!pend.size) return fila;
    if (/\/>$/.test(fila) && !/<\/row>$/.test(fila)) fila = fila.replace(/\/>$/, '></row>');
    let out = fila.replace(RX_C, (m, col, rn, attrs) => {
      if (!pend.has(col)) return m;
      const v = pend.get(col); pend.delete(col);
      return celda(col + rn, estiloDe(attrs), v);
    });
    if (pend.size) {
      /* Celdas que faltaban: se insertan en el lugar que les toca por columna. */
      const nuevas = [...pend.entries()].map(([c, v]) => [IDX(c), celda(c + n, estilos ? estilos[c] : null, v)]).sort((a, b) => a[0] - b[0]);
      const cuerpo = out.slice(out.indexOf('>') + 1, out.lastIndexOf('</row>'));
      const celdas = []; cuerpo.replace(RX_C, (m, col) => { celdas.push([IDX(col), m]); return m; });
      const todas = celdas.concat(nuevas).sort((a, b) => a[0] - b[0]).map((x) => x[1]).join('');
      out = out.slice(0, out.indexOf('>') + 1) + todas + '</row>';
    }
    return out;
  }
  function calcularAlAbrir(wb) { return /<calcPr\b[^>]*fullCalcOnLoad=/.test(wb) ? wb : wb.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"'); }
  async function generar(zip, onProg) {
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 4 }, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, (m) => onProg && onProg(m.percent));
  }

  /* ---------- Promedio Venta ---------- */
  async function promedioVenta(buf, filas, sems, prog) {
    const zip = await abrirZip(buf), { wb, out } = await hojas(zip);
    const nombre = Object.keys(out)[0], f = zip.file(out[nombre]); let x = await f.async('string');
    prog('Llenando ' + nombre + '…');
    const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
    let estilos = null;
    x = porFila(x, (n, fila) => {
      if (n === 2 && !estilos) { estilos = {}; fila.replace(RX_C, (m, c, rn, a) => { estilos[c] = estiloDe(a); return m; }); }
      if (n < 2) return fila;
      const r = filas[n - 2]; if (!r) return fila;
      const v = { A: r.s, B: r.formato || '', C: r.nombre || '', D: +r.it, E: r.clave };
      for (let j = 0; j < 5; j++) v[cols[5 + j]] = r.sem[r.sem.length - 5 + j] ?? '';
      v.K = r.prom;
      return escribirFila(fila, n, v, estilos);
    });
    /* Las que no quepan en las filas de la plantilla se agregan al final con el estilo de la fila 2. */
    if (filas.length > 0) {
      const ultima = +(x.match(/<row r="(\d+)"(?![\s\S]*<row r=")/) || [0, 0])[1];
      const extra = filas.slice(Math.max(0, ultima - 1));
      if (extra.length) {
        const add = extra.map((r, i) => { const n = ultima + 1 + i; const v = [r.s, r.formato || '', r.nombre || '', +r.it, r.clave, ...r.sem.slice(-5).map((q) => q ?? ''), r.prom]; return `<row r="${n}">${v.map((q, j) => celda(cols[j] + n, estilos && estilos[cols[j]], q)).join('')}</row>`; }).join('');
        x = x.replace('</sheetData>', add + '</sheetData>').replace(/<dimension ref="[^"]*"/, `<dimension ref="A1:K${ultima + extra.length}"`);
      }
    }
    zip.file(out[nombre], x);
    zip.file('xl/workbook.xml', calcularAlAbrir(wb));
    prog('Comprimiendo…');
    return generar(zip, (p) => prog(`Comprimiendo… ${Math.round(p)}%`));
  }

  /* ---------- IP Diario Anual ---------- */
  const DSEM = ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'];
  async function ipDiarioAnual(buf, anio, valor, prog, combos) {
    const zip = await abrirZip(buf); let { wb, out } = await hojas(zip); const S = await sst(zip);
    const nIP = Object.keys(out).find((n) => /^IP \d{4}$/.test(n)) || Object.keys(out).find((n) => /^IP\b/.test(n) && !/neg|0/i.test(n));
    const conf = [[nIP, 0, null], ['V Diaria', 1, null], ['IP Negativos', 0, (v) => (v < 0 ? v : undefined)], ['IP 0', 0, (v) => (v === 0 ? 0 : undefined)], ['INSTOCK', 2, null]];
    const fechas = []; const f0 = new Date(anio, 0, 1, 12); for (let i = 0; i < 366; i++) { const f = new Date(anio, 0, 1 + i, 12); if (f.getFullYear() !== anio) break; fechas.push(f); }
    const iso = (f) => f.getFullYear() + '-' + String(f.getMonth() + 1).padStart(2, '0') + '-' + String(f.getDate()).padStart(2, '0');
    const isos = fechas.map(iso);
    let encontradas = new Set(), filasPl = 0, agregadas = 0;
    for (const [nom, campo, filtro] of conf) {
      if (!nom || !out[nom]) continue;
      prog('Llenando ' + nom + '…'); await new Promise((r) => setTimeout(r, 20));
      let x = await zip.file(out[nom]).async('string');
      const enHoja = new Set(); let ultFila = 0, estUlt = null;
      x = porFila(x, (n, fila) => {
        if (nom === 'V Diaria' && n === 1) { const v = {}; fechas.forEach((f, j) => { v[COL(9 + j)] = DSEM[f.getDay()]; }); return escribirFila(fila, n, v); }
        let s = null, it = null;
        fila.replace(RX_C, (m, col, rn, attrs, _, inner) => { if (col === 'C') s = valorCelda(attrs, inner, S); else if (col === 'H') it = valorCelda(attrs, inner, S); return m; });
        if (!s || !it || !/^\d+$/.test(String(s).trim()) || !/^\d+$/.test(String(it).trim())) return fila;
        const k = String(s).trim() + '|' + String(it).trim();
        enHoja.add(k); ultFila = n; estUlt = {}; fila.replace(RX_C, (m, col, rn, a) => { estUlt[col] = estiloDe(a); return m; });
        if (nom === nIP) filasPl++;
        const v = {}; let hay = false;
        isos.forEach((d, j) => { const q = valor(d, k, campo); if (q == null) return; const w = filtro ? filtro(q) : q; if (w === undefined) return; v[COL(9 + j)] = w; hay = true; });
        if (hay && nom === nIP) encontradas.add(k);
        return hay ? escribirFila(fila, n, v) : fila;
      });
      /* Combinaciones vigentes que la plantilla no trae: se agregan al final, con el estilo de la última fila. */
      const faltan = (combos || []).filter((c) => !enHoja.has(c.k));
      if (faltan.length && ultFila) {
        let n = Math.max(ultFila, +((x.match(/<row r="(\d+)"(?![\s\S]*<row r=")/) || [0, 0])[1])) ;
        const add = faltan.map((c) => {
          n++;
          const v = { A: c.canal, B: c.tipo, C: c.s, D: c.formato, E: c.nombre, F: c.cid === '' ? '' : (+c.cid || c.cid), G: c.itype, H: +c.it, I: c.clave };
          isos.forEach((d, j) => { const q = valor(d, c.k, campo); if (q == null) return; const w = filtro ? filtro(q) : q; if (w === undefined) return; v[COL(9 + j)] = w; });
          if (nom === nIP) { agregadas++; encontradas.add(c.k); }
          const cols = Object.keys(estUlt || {}).concat(Object.keys(v)).filter((c2, i, a) => a.indexOf(c2) === i).sort((a, b) => IDX(a) - IDX(b));
          return `<row r="${n}">${cols.map((c2) => celda(c2 + n, estUlt && estUlt[c2], v[c2] === undefined ? null : v[c2])).join('')}</row>`;
        }).join('');
        x = x.replace('</sheetData>', add + '</sheetData>').replace(/<dimension ref="([A-Z]+\d+):([A-Z]+)\d+"/, (m, a, b) => `<dimension ref="${a}:${b}${n}"`);
      }
      zip.file(out[nom], x);
    }
    /* La hoja de inventario lleva el año en el nombre. */
    if (nIP && nIP !== 'IP ' + anio) wb = wb.split(`name="${nIP}"`).join(`name="IP ${anio}"`).split(`'${nIP}'!`).join(`'IP ${anio}'!`);
    zip.file('xl/workbook.xml', calcularAlAbrir(wb));
    prog('Comprimiendo…');
    const blob = await generar(zip, (p) => prog(`Comprimiendo… ${Math.round(p)}%`));
    return { blob, filasPl, encontradas, agregadas };
  }

  /* ---------- DB ---------- */
  async function db(buf, anio, combos, valorDia, semanas, valorSem, fr, prog) {
    const zip = await abrirZip(buf); const { wb, out } = await hojas(zip); const S = await sst(zip);
    const fechas = []; for (let i = 0; i < 366; i++) { const f = new Date(anio, 0, 1 + i, 12); if (f.getFullYear() !== anio) break; fechas.push(f.getFullYear() + '-' + String(f.getMonth() + 1).padStart(2, '0') + '-' + String(f.getDate()).padStart(2, '0')); }
    const desc = (c) => ({ C: c.canal, D: c.tipo, E: c.s, F: c.formato, G: c.nombre, H: c.cid, I: c.itype, J: +c.it, K: c.clave });
    const reporte = [];
    /* Hojas tipo tabla: encabezado con «STR NBR» en E y datos debajo; columnas de datos desde L. */
    async function hojaTabla(nom, etiquetas, valorDe) {
      if (!out[nom]) return;
      prog('Llenando ' + nom + '…'); await new Promise((r) => setTimeout(r, 20));
      let x = await zip.file(out[nom]).async('string');
      let enc = 0, estilos = null, usadas = 0, ultima = 0;
      /* Fila de encabezados y etiquetas de columnas (L en adelante). */
      const colEtiq = {};
      x = porFila(x, (n, fila) => {
        if (!enc) {
          let esEnc = false; fila.replace(RX_C, (m, col, rn, a, _, inner) => { const v = valorCelda(a, inner, S); if (col === 'E' && /STR NBR/i.test(v || '')) esEnc = true; if (IDX(col) >= 11 && v != null) colEtiq[col] = String(v); return m; });
          if (esEnc) { enc = n; return fila; }
          Object.keys(colEtiq).forEach((k) => delete colEtiq[k]);
          return fila;
        }
        ultima = n;
        if (!estilos) { estilos = {}; fila.replace(RX_C, (m, col, rn, a) => { estilos[col] = estiloDe(a); return m; }); }
        const c = combos[n - enc - 1]; if (!c) return fila;
        usadas++;
        const v = desc(c);
        Object.entries(colEtiq).forEach(([col, et]) => { const q = valorDe(et, c); if (q != null) v[col] = q; });
        return escribirFila(fila, n, v, estilos);
      });
      zip.file(out[nom], x);
      if (combos.length > usadas) reporte.push(`${nom}: la tabla de la plantilla tiene ${usadas} filas y hay ${combos.length} combinaciones; faltaron ${combos.length - usadas}.`);
    }
    /* Las etiquetas de los días son '1-Jan', '2-Jan'…: se pasan a fecha del año. */
    const MES = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
    const isoEtiq = (et) => { const m = String(et).match(/^(\d{1,2})-([A-Za-z]{3})$/) || String(et).match(/^([A-Za-z]{3})-(\d{1,2})$/); if (!m) { const n = +et; if (n > 40000 && n < 60000) { const d = new Date(Math.round((n - 25569) * 86400000)); return d.toISOString().slice(0, 10); } return null; } const [d, mo] = /^\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]]; if (!(mo in MES)) return null; return anio + '-' + String(MES[mo] + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0'); };
    await hojaTabla('IP DIARIO', null, (et, c) => { const d = isoEtiq(et); return d ? valorDia(d, c.k, 0) : null; });
    await hojaTabla('VT DIARIO', null, (et, c) => { const d = isoEtiq(et); return d ? valorDia(d, c.k, 1) : null; });
    await hojaTabla('VT SEMANAL', null, (et, c) => (/^\d{6}$/.test(et) ? valorSem(et, c.k, 'vt') : null));
    await hojaTabla('DEV SEMANAL', null, (et, c) => (/^\d{6}$/.test(et) ? valorSem(et, c.k, 'dev') : null));
    if (out['Fill Rate']) {
      prog('Llenando Fill Rate…');
      let x = await zip.file(out['Fill Rate']).async('string'); const cols = {};
      x = porFila(x, (n, fila) => {
        if (n === 1) { fila.replace(RX_C, (m, col, rn, a, _, inner) => { const v = valorCelda(a, inner, S); if (/^\d{6}$/.test(String(v || ''))) cols[col] = String(v); return m; }); return fila; }
        const k = n === 2 ? 'frcd' : n === 3 ? 'frdi' : n === 4 ? 'corp' : null; if (!k) return fila;
        const v = {}; Object.entries(cols).forEach(([col, wm]) => { const f = fr(wm); if (f && f[k] != null) v[col] = Math.round(f[k] * 10000) / 10000; });
        return escribirFila(fila, n, v);
      });
      zip.file(out['Fill Rate'], x);
    }
    zip.file('xl/workbook.xml', calcularAlAbrir(wb));
    prog('Comprimiendo (es un archivo grande)…');
    const blob = await generar(zip, (p) => prog(`Comprimiendo… ${Math.round(p)}%`));
    return { blob, reporte };
  }

  window.PlantillasWM = { promedioVenta, ipDiarioAnual, db, _porFila: porFila, _escribirFila: escribirFila };
})();
