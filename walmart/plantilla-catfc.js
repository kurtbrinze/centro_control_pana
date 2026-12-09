/* Llena la plantilla del reporte «Sugerido Catálogo» (plantilla-catalogo-fcst.xlsx) sin tocar su diseño:
   tablas con su estilo, colores de encabezado, anchos, panel fijo y formatos. Por cada hoja se reescriben las
   filas de datos con el estilo de la primera fila de datos de la plantilla (y el de su última fila para la
   fila final: borde de cierre o renglón de TOTAL), se cambian los encabezados que traen semanas y se ajusta
   el rango de la tabla. hojas = [{ nombre, filaEnc, enc:[...] | null, filas:[[...]], titulo }]. */
window.PlantillaCatFC = (function () {
  const xesc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = (n) => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const celda = (ref, s, v) => {
    if (v == null || v === '') return `<c r="${ref}" s="${s}"/>`;
    if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
  };
  const estilos = (rowXml) => { const m = {}; (rowXml.match(/<c [^>]*>/g) || []).forEach((c) => { const r = /r="([A-Z]+)\d+"/.exec(c), s = /s="(\d+)"/.exec(c); if (r) m[r[1]] = s ? s[1] : '0'; }); return m; };
  async function llenar(JSZip, buf, hojas) {
    const zip = await JSZip.loadAsync(buf);
    const wbx = await zip.file('xl/workbook.xml').async('string'), rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const ss = zip.file('xl/sharedStrings.xml') ? await zip.file('xl/sharedStrings.xml').async('string') : '';
    const SS = (ss.match(/<si>[\s\S]*?<\/si>/g) || []).map((si) => (si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join(''));
    for (const h of hojas) {
      const sh = new RegExp(`<sheet [^>]*name="${h.nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*r:id="([^"]+)"`).exec(wbx); if (!sh) continue;
      const tgt = new RegExp(`Id="${sh[1]}"[^>]*Target="([^"]+)"`).exec(rels) || new RegExp(`Target="([^"]+)"[^>]*Id="${sh[1]}"`).exec(rels);
      const path = 'xl/' + tgt[1].replace(/^\/?xl\//, '');
      let x = await zip.file(path).async('string');
      const rows = x.match(/<row [^>]*>[\s\S]*?<\/row>|<row [^>]*\/>/g) || [];
      const rowN = (r) => +/r="(\d+)"/.exec(r)[1];
      const enc = rows.find((r) => rowN(r) === h.filaEnc), d1 = rows.find((r) => rowN(r) === h.filaEnc + 1), dl = rows[rows.length - 1];
      const sEnc = estilos(enc), sD = estilos(d1), sL = estilos(dl);
      const ncol = Math.max(h.enc ? h.enc.length : 0, ...(h.filas[0] ? [h.filas[0].length] : [0]), Object.keys(sEnc).length);
      const encTxt = Array.from({ length: ncol }, (_, j) => { const m = new RegExp(`<c r="${col(j)}${h.filaEnc}"[^>]*?(?:/>|>([\\s\\S]*?)</c>)`).exec(enc); if (!m || !m[1]) return ''; if (/t="s"/.test(m[0])) return SS[+/<v>(\d+)<\/v>/.exec(m[1])[1]]; const t = /<t[^>]*>([\s\S]*?)<\/t>/.exec(m[1]); return t ? t[1] : ''; });
      const head = h.enc || encTxt;
      const out = [];
      rows.filter((r) => rowN(r) < h.filaEnc).forEach((r) => { let rr = r; if (rowN(r) === 1 && h.titulo) rr = r.replace(/<c r="A1"[^>]*?(\/>|>[\s\S]*?<\/c>)/, (m) => celda('A1', (/s="(\d+)"/.exec(m) || [0, '0'])[1], h.titulo)); out.push(rr); });
      const attrs = (r) => /<row ([^>]*?)\/?>/.exec(r)[1].replace(/r="\d+"\s*/, '').replace(/spans="[^"]*"\s*/, '');
      out.push(`<row r="${h.filaEnc}" ${attrs(enc)}>` + head.map((v, j) => celda(col(j) + h.filaEnc, sEnc[col(j)] || '0', v)).join('') + '</row>');
      const n = h.filas.length, ad = attrs(d1);
      h.filas.forEach((f, i) => { const r = h.filaEnc + 1 + i, st = i === n - 1 ? sL : sD; out.push(`<row r="${r}" ${i === n - 1 ? attrs(dl) : ad}>` + Array.from({ length: ncol }, (_, j) => celda(col(j) + r, st[col(j)] || sD[col(j)] || '0', f[j])).join('') + '</row>'); });
      const last = h.filaEnc + Math.max(1, n), ref = `A${h.filaEnc}:${col(ncol - 1)}${last}`;
      x = x.replace(/<sheetData>[\s\S]*<\/sheetData>|<sheetData\/>/, '<sheetData>' + out.join('') + '</sheetData>').replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:${col(ncol - 1)}${last}"/>`);
      zip.file(path, x);
      const sr = zip.file(path.replace('worksheets/', 'worksheets/_rels/') + '.rels');
      if (sr) { const srx = await sr.async('string'); const tp = /Target="([^"]*tables\/[^"]+)"/.exec(srx); if (tp) {
        const tpath = 'xl/' + tp[1].replace(/^(\.\.\/)+/, ''); let t = await zip.file(tpath).async('string');
        t = t.replace(/ ref="[^"]*"/, ` ref="${ref}"`).replace(/<autoFilter ref="[^"]*"/, `<autoFilter ref="${ref}"`).replace(/<sortState[\s\S]*?<\/sortState>/, '');
        let k = 0; t = t.replace(/<tableColumn ([^>]*?)name="[^"]*"/g, (m, a) => `<tableColumn ${a}name="${xesc(head[k++] || 'Col' + k)}"`);
        zip.file(tpath, t);
      } }
    }
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }
  return { llenar };
})();
