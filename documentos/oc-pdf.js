/* Lector de OC de Walmart en PDF (texto, sin pdf.js). El lector de PDF es el mismo de
   Entregas a CEDI · Ingreso de pedidos (parsePdf … parsePO). */
(function (G) {
'use strict';
async function parsePdf(bytes, inflateFn) {
  // bytes: Uint8Array of the whole PDF file
  const latin1 = bytesToLatin1(bytes);

  // ---- 1. Scan all "N G obj ... endobj" objects ----
  const objects = {}; // objnum -> {dictText, streamBytes(raw, still compressed) or null}
  const objRe = /(\d+)\s+0\s+obj/g;
  let m;
  while ((m = objRe.exec(latin1)) !== null) {
    const objnum = parseInt(m[1], 10);
    const start = m.index + m[0].length;
    const endIdx = latin1.indexOf('endobj', start);
    if (endIdx === -1) continue;
    const body = latin1.slice(start, endIdx);
    objects[objnum] = parseObjectBody(body, bytes, start);
  }

  // ---- 2. Find the Pages / Page objects and their Contents + Resources ----
  const pages = [];
  for (const [numStr, obj] of Object.entries(objects)) {
    const d = obj.dictText;
    if (/\/Type\s*\/Page(?!s)/.test(d)) {
      pages.push({ objnum: parseInt(numStr, 10), dictText: d });
    }
  }
  // Sort pages by their object number as a reasonable proxy if no explicit order found.
  // (Better: follow /Kids in /Pages tree, but for our generator objnum order matches page order.)
  pages.sort((a, b) => a.objnum - b.objnum);

  const allLines = [];
  for (const page of pages) {
    const contentsRefs = extractRefs(page.dictText, 'Contents');
    let streamText = '';
    for (const ref of contentsRefs) {
      const cobj = objects[ref];
      if (!cobj || !cobj.streamRaw) continue;
      const decompressed = await decodeStream(cobj, inflateFn);
      streamText += bytesToLatin1(decompressed) + '\n';
    }

    // Resources -> Font map (name -> font object number)
    const resourcesText = extractDictBlock(page.dictText, 'Resources', objects);
    const fontMap = {}; // /F4 -> objnum
    const fontBlock = extractDictBlock(resourcesText, 'Font', objects);
    if (fontBlock) {
      const fRe = /\/(\S+)\s+(\d+)\s+0\s+R/g;
      let fm;
      while ((fm = fRe.exec(fontBlock)) !== null) {
        fontMap[fm[1]] = parseInt(fm[2], 10);
      }
    }

    // Build CMap decoders per font name used on this page
    const decoders = {}; // /F4 -> function(hexstring)->text
    for (const [fname, fobjnum] of Object.entries(fontMap)) {
      decoders[fname] = await buildFontDecoder(fobjnum, objects, inflateFn);
    }

    const lines = extractTextLines(streamText, decoders);
    allLines.push(...lines);
  }

  return allLines; // array of strings, one per reconstructed PDF text line, across all pages, in order
}

function parseObjectBody(body, fileBytes, bodyStartOffsetInLatin1) {
  const streamIdx = body.indexOf('stream');
  if (streamIdx === -1) {
    return { dictText: body, streamRaw: null };
  }
  const dictText = body.slice(0, streamIdx);
  // stream data begins right after "stream" + EOL (\r\n or \n)
  let dataStart = streamIdx + 'stream'.length;
  if (body[dataStart] === '\r') dataStart++;
  if (body[dataStart] === '\n') dataStart++;
  const lengthMatch = dictText.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
  let streamRaw;
  if (lengthMatch) {
    const len = parseInt(lengthMatch[1], 10);
    // dataStart is an index into the latin1 string, which is 1:1 with fileBytes offsets
    // (since bytesToLatin1 preserves byte offsets 1:1).
    const absStart = bodyStartOffsetInLatin1 + dataStart;
    streamRaw = fileBytesSlice(fileBytes, absStart, absStart + len);
  } else {
    // Fallback: find "endstream" and use everything before it (minus trailing EOL)
    const endIdx = body.indexOf('endstream', dataStart);
    let raw = body.slice(dataStart, endIdx);
    if (raw.endsWith('\n')) raw = raw.slice(0, -1);
    if (raw.endsWith('\r')) raw = raw.slice(0, -1);
    const absStart = bodyStartOffsetInLatin1 + dataStart;
    streamRaw = fileBytesSlice(fileBytes, absStart, absStart + raw.length);
  }
  return { dictText, streamRaw };
}

function fileBytesSlice(bytes, start, end) {
  return bytes.slice(start, end);
}

function extractRefs(dictText, key) {
  // handles both "/Key N 0 R" and "/Key [N 0 R M 0 R]"
  const single = new RegExp('/' + key + '\\s+(\\d+)\\s+0\\s+R');
  const arr = new RegExp('/' + key + '\\s*\\[([^\\]]*)\\]');
  let m = dictText.match(arr);
  if (m) {
    const refs = [];
    const refRe = /(\d+)\s+0\s+R/g;
    let rm;
    while ((rm = refRe.exec(m[1])) !== null) refs.push(parseInt(rm[1], 10));
    return refs;
  }
  m = dictText.match(single);
  if (m) return [parseInt(m[1], 10)];
  return [];
}

function extractDictBlock(dictText, key, objects) {
  // Try inline nested dict first: /Key << ... >>
  const inlineRe = new RegExp('/' + key + '\\s*<<');
  const im = dictText.match(inlineRe);
  if (im) {
    const start = im.index + im[0].length;
    let depth = 1;
    let i = start;
    while (i < dictText.length && depth > 0) {
      if (dictText.slice(i, i + 2) === '<<') { depth++; i += 2; continue; }
      if (dictText.slice(i, i + 2) === '>>') { depth--; i += 2; continue; }
      i++;
    }
    return dictText.slice(start, i - 2);
  }
  // Try indirect reference: /Key N 0 R
  const refRe = new RegExp('/' + key + '\\s+(\\d+)\\s+0\\s+R');
  const rm = dictText.match(refRe);
  if (rm && objects) {
    const obj = objects[parseInt(rm[1], 10)];
    if (obj) return obj.dictText;
  }
  return '';
}

async function decodeStream(obj, inflateFn) {
  if (/\/FlateDecode/.test(obj.dictText) || /\/Filter\s*\/Fl/.test(obj.dictText)) {
    return await inflateFn(obj.streamRaw);
  }
  return obj.streamRaw;
}

async function buildFontDecoder(fobjnum, objects, inflateFn) {
  const fobj = objects[fobjnum];
  if (!fobj) return (hex) => hexToLatin1Chars(hex); // fallback
  const toUniRefs = extractRefs(fobj.dictText, 'ToUnicode');
  if (toUniRefs.length === 0) {
    // Simple 1-byte font (e.g. WinAnsiEncoding Type1) - decode as latin1 bytes
    return (hex) => hexPairsToBytes(hex).map((b) => String.fromCharCode(b)).join('');
  }
  const cmapObj = objects[toUniRefs[0]];
  const cmapText = bytesToLatin1(await decodeStream(cmapObj, inflateFn));
  const map = parseToUnicodeCMap(cmapText);
  return (hex) => {
    const codes = hex4ToCodes(hex);
    return codes.map((c) => map.get(c) || '').join('');
  };
}

function parseToUnicodeCMap(text) {
  const map = new Map();
  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let m;
  while ((m = bfcharRe.exec(text)) !== null) {
    const body = m[1];
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let pm;
    while ((pm = pairRe.exec(body)) !== null) {
      const src = parseInt(pm[1], 16);
      const dst = parseInt(pm[2].slice(0, 4), 16); // take first 16 bits if multi
      map.set(src, String.fromCharCode(dst));
    }
  }
  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrangeRe.exec(text)) !== null) {
    const body = m[1];
    const rangeRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let rm;
    while ((rm = rangeRe.exec(body)) !== null) {
      const startSrc = parseInt(rm[1], 16);
      const endSrc = parseInt(rm[2], 16);
      const startDst = parseInt(rm[3].slice(0, 4), 16);
      for (let c = startSrc; c <= endSrc; c++) {
        map.set(c, String.fromCharCode(startDst + (c - startSrc)));
      }
    }
  }
  return map;
}

function hex4ToCodes(hex) {
  const codes = [];
  for (let i = 0; i < hex.length; i += 4) {
    codes.push(parseInt(hex.slice(i, i + 4), 16));
  }
  return codes;
}

function hexPairsToBytes(hex) {
  const bytes = [];
  for (let i = 0; i < hex.length; i += 2) {
    bytes.push(parseInt(hex.slice(i, i + 2), 16));
  }
  return bytes;
}

function hexToLatin1Chars(hex) {
  return hexPairsToBytes(hex).map((b) => String.fromCharCode(b)).join('');
}

function extractTextLines(streamText, decoders) {
  // Walk the content stream, tracking BT blocks, Tf (font), Tm (abs pos), Td (rel pos), Tj (show text)
  const chunks = []; // {x, y, text}
  let curFont = null;
  let curX = 0, curY = 0;
  let haveMatrix = false;

  const NUM = '-?[\\d.]+';
  const tokenRe = new RegExp(
    'BT' +
    '|ET' +
    '|/(?<font>\\S+)\\s+' + NUM + '\\s+Tf' +
    '|(?<ta>' + NUM + ')\\s+(?<tb>' + NUM + ')\\s+(?<tc>' + NUM + ')\\s+(?<td2>' + NUM + ')\\s+(?<te>' + NUM + ')\\s+(?<tf2>' + NUM + ')\\s+Tm' +
    '|(?<tdx>' + NUM + ')\\s+(?<tdy>' + NUM + ')\\s+Td' +
    '|<(?<hex>[0-9A-Fa-f]*)>\\s*Tj',
    'g'
  );

  let mm;
  while ((mm = tokenRe.exec(streamText)) !== null) {
    const tok = mm[0];
    const g = mm.groups;
    if (tok === 'BT') {
      haveMatrix = false;
      continue;
    }
    if (tok === 'ET') {
      continue;
    }
    if (g.font !== undefined) {
      curFont = g.font;
      continue;
    }
    if (g.te !== undefined) {
      // Tm: a b c d e f Tm  -> position is (e, f)
      curX = parseFloat(g.te);
      curY = parseFloat(g.tf2);
      haveMatrix = true;
      continue;
    }
    if (g.tdx !== undefined) {
      // Td: dx dy
      curX += parseFloat(g.tdx);
      curY += parseFloat(g.tdy);
      continue;
    }
    if (g.hex !== undefined) {
      // Tj with hex string content (possibly empty)
      const hex = g.hex;
      if (hex.length > 0 && curFont && decoders[curFont]) {
        const text = decoders[curFont](hex);
        chunks.push({ x: curX, y: curY, text });
      }
      continue;
    }
  }

  // Group chunks into lines by Y (tolerance), then order by X within each line
  chunks.sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  let curLine = null;
  const Y_TOL = 2.0;
  for (const c of chunks) {
    if (curLine && Math.abs(c.y - curLine.y) <= Y_TOL) {
      curLine.parts.push(c);
      curLine.y = (curLine.y + c.y) / 2;
    } else {
      curLine = { y: c.y, parts: [c] };
      lines.push(curLine);
    }
  }
  return lines.map((l) => {
    l.parts.sort((a, b) => a.x - b.x);
    return joinParts(l.parts);
  });
}

function joinParts(parts) {
  // Join text chunks on the same line, inserting a space when there's a visible gap
  let out = '';
  let lastEndX = null;
  for (const p of parts) {
    if (lastEndX !== null && p.x - lastEndX > 1.5 && out.length > 0 && !out.endsWith(' ') && !p.text.startsWith(' ')) {
      out += ' ';
    }
    out += p.text;
    lastEndX = p.x + estimateWidth(p.text);
  }
  return out.trim();
}

function estimateWidth(text) {
  return text.length * 6; // rough estimate, good enough to decide if a space gap exists
}

function bytesToLatin1(bytes) {
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CHUNK, bytes.length)));
  }
  return s;
}

// ---- from parse_po.js ----
// Extracts a few header fields from the reconstructed PDF text lines, used
// for a sanity cross-check against the target Excel file before writing
// anything (e.g. "Supplier Number" should match the vendor number in the
// .xlsm filename/content) — this is a safety net, not part of the core
// distribution-parsing logic above.
function extractHeaderInfo(lines) {
  const info = { poNumber: null, shipStore: null, supplierNumber: null, supplierName: null, cancelDate: null };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    let m;
    if (info.poNumber === null && (m = line.match(/^Purchase Order Number\s+(\d+)\s+STORE\s+(\d+)/))) {
      info.poNumber = m[1];
      info.shipStore = m[2];
      continue;
    }
    if (info.supplierNumber === null && (m = line.match(/^Supplier Number\s+(\d+)/))) {
      info.supplierNumber = m[1];
      continue;
    }
    // "Cancel Date 10/16/2026" (mes/día/año en el PDF)
    if (info.cancelDate === null && (m = line.match(/^Cancel Date\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/))) {
      info.cancelDate = { y: +m[3], m: +m[1], d: +m[2] };
      continue;
    }
    if (info.supplierName === null && (m = line.match(/^Supplier Name\s+(.+)$/))) {
      info.supplierName = m[1].trim();
      continue;
    }
  }
  return info;
}

function parsePO(lines) {
  const items = {};
  const meta = {};
  let currentItem = null;
  let inDist = false;

  const itemLineRe = /^(\d{3})\s+(\d+)\s+(\S+)\s+(.*)$/;
  const pureIntLineRe = /^(\d+)(\s+\d+)*$/;

  for (let rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = line.match(itemLineRe);
    if (m && parseInt(m[1], 10) === Object.keys(items).length + 1) {
      currentItem = m[1];
      items[currentItem] = [];
      meta[currentItem] = { stock_no: parseInt(m[2], 10), gtin: m[3], rest: m[4] };
      inDist = false;
      continue;
    }
    if (line.startsWith('Distribution')) { inDist = true; continue; }
    if (line.startsWith('Dist UOM') || line.startsWith('Location Qty')) continue;
    if (line.startsWith('Allowance') || line.startsWith('Total Order') || line.startsWith('Total Line') || line.startsWith('Total Units')) {
      inDist = false;
      continue;
    }
    if (inDist && currentItem) {
      if (pureIntLineRe.test(line)) {
        const nums = line.split(/\s+/).map(Number);
        if (nums.length % 2 === 0) {
          const pairs = [];
          for (let i = 0; i < nums.length; i += 2) pairs.push([nums[i], nums[i + 1]]);
          items[currentItem].push(...pairs);
        } else {
          console.error('WARN odd count line:', line);
        }
      } else {
        console.error('WARN unparsed line in dist:', line);
      }
    }
  }
  return { items, meta };
}


const inflar = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
const fechaUS = (s) => { const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? m[3] + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0') : null; };
const numero = (s) => Number(String(s || '').replace(/,/g, '')) || 0;

/* OC a tienda (entrega directa, tipo 0037): varias OC por PDF, una por tienda. */
function ocsTienda(lines) {
  const ocs = []; let oc = null;
  for (const raw of lines) {
    const l = raw.replace(/\s+/g, ' ').trim(); let m;
    if ((m = l.match(/^Purchase Order Number (\d{6,})\s*(.*)$/))) {
      const t = (m[2].match(/(\d+)\s*$/) || [])[1] || null;
      oc = { po: m[1], tienda: t, gln: null, fecha: null, envio: null, cancel: null, tipo: null, evento: null, total: 0, unidades: 0, lineas: [] };
      ocs.push(oc); continue;
    }
    if (!oc) continue;
    if (!oc.gln && (m = l.match(/GLN (\d{13})/))) oc.gln = m[1];
    if (!oc.fecha && (m = l.match(/^Purchase Order Date (\S+)/))) { oc.fecha = fechaUS(m[1]); continue; }
    if (!oc.envio && (m = l.match(/^Fecha De Envio (\S+)/))) { oc.envio = fechaUS(m[1]); continue; }
    if (!oc.cancel && (m = l.match(/^Fecha De Cancelacion (\S+)/))) { oc.cancel = fechaUS(m[1]); continue; }
    if (!oc.tipo && (m = l.match(/^Tipo De Orden (\d+)/))) { oc.tipo = m[1]; continue; }
    if (!oc.evento && (m = l.match(/^Promotional Event (.+?)(?: Guatemala.*)?$/))) { oc.evento = m[1].trim(); continue; }
    if ((m = l.match(/^(\d{3}) (\d{6,9}) (\d{13}) \(G ?TIN- (.*?) (\d+) EA \d+ ?\/ ?\d+ ([\d.,]+) ([\d.,]+)$/))) {
      oc.lineas.push({ item: String(Number(m[2])), gtin: m[3], prov: m[4].split(' ')[0], cant: Number(m[5]), costo: numero(m[6]), ext: numero(m[7]) });
      continue;
    }
    if ((m = l.match(/ajustes\)\s*([\d.,]+)/))) { oc.total = numero(m[1]); continue; }
    if ((m = l.match(/^Total Unidades Pedidas (\d+)/))) { oc.unidades = Number(m[1]); continue; }
  }
  return ocs;
}

/* Texto por líneas con pdf.js (PDF generados con otras herramientas, p. ej. IronPdf, cuyas fuentes el
   lector propio no decodifica). Agrupa por altura y une con espacio cuando hay hueco. */
async function lineasPdfjs(bytes) {
  const lib = G.pdfjsLib; if (!lib) return [];
  const doc = await lib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const tc = await (await doc.getPage(n)).getTextContent();
    const its = tc.items.filter((i) => i.str && i.str.trim()).map((i) => ({ x: i.transform[4], y: i.transform[5], w: i.width, t: i.str }));
    its.sort((a, b) => b.y - a.y || a.x - b.x);
    const filas = [];
    for (const i of its) { const f = filas.find((r) => Math.abs(r.y - i.y) <= 2.5); if (f) f.it.push(i); else filas.push({ y: i.y, it: [i] }); }
    filas.sort((a, b) => b.y - a.y);
    for (const f of filas) {
      f.it.sort((a, b) => a.x - b.x);
      let s = '', fin = null;
      for (const i of f.it) { if (fin != null && i.x - fin > 1.5 && !s.endsWith(' ')) s += ' '; s += i.t; fin = i.x + i.w; }
      out.push(s.replace(/\s+/g, ' ').trim());
    }
  }
  return out;
}
/* Formato en inglés (varias OC en un PDF): 0037 = a tienda (Ship To «SUPERCENTER n»), 0073/0033 = a CEDI
   (Ship To «STORE n», con distribución por tienda). */
function ocsIngles(lines) {
  const ocs = []; let oc = null, it = null, dist = false;
  for (const raw of lines) {
    const l = raw.replace(/\s+/g, ' ').trim(); let m;
    if ((m = l.match(/^Purchase Order Number (\d{6,})\s*(.*)$/))) {
      oc = { po: m[1], destino: m[2].trim(), tienda: (m[2].match(/(\d+)\s*$/) || [])[1] || null, gln: null, fecha: null, envio: null, cancel: null, tipo: null, evento: null, proveedor: null, total: 0, unidades: 0, lineas: [] };
      ocs.push(oc); it = null; dist = false; continue;
    }
    if (!oc) continue;
    if (!oc.gln && (m = l.match(/GLN (\d{13})/))) oc.gln = m[1];
    if (!oc.fecha && (m = l.match(/^Purchase Order Date (\S+)/))) { oc.fecha = fechaUS(m[1]); continue; }
    if (!oc.envio && (m = l.match(/^Ship Date (\S+)/))) { oc.envio = fechaUS(m[1]); continue; }
    if (!oc.cancel && (m = l.match(/^Cancel Date (\S+)/))) { oc.cancel = fechaUS(m[1]); continue; }
    if (!oc.tipo && (m = l.match(/^Order Type (\d+)/))) { oc.tipo = m[1]; continue; }
    if (!oc.evento && (m = l.match(/^Promotional Event (.+?)(?: Guatemala.*| Operadora.*| \d+ calle.*)?$/))) oc.evento = m[1].trim();
    if (!oc.proveedor && (m = l.match(/Supplier Number (\d+)/))) oc.proveedor = m[1];
    if ((m = l.match(/^(\d{3}) (\d{6,9}) (\d{13}) \(GTIN-? ?(.*?) (\d+) EA \d+ ?\/ ?\d+ ([\d.,]+) ([\d.,]+)$/))) {
      it = { item: String(Number(m[2])), gtin: m[3], prov: m[4].split(' ')[0], cant: Number(m[5]), costo: numero(m[6]), ext: numero(m[7]), dist: [] };
      oc.lineas.push(it); dist = false; continue;
    }
    if (/^Distribution\b/.test(l)) { dist = true; continue; }
    if (dist && it && /^\d+( \d+)+$/.test(l)) { const n = l.split(' ').map(Number); if (n.length % 2 === 0) for (let k = 0; k < n.length; k += 2) it.dist.push([n[k], n[k + 1]]); continue; }
    if ((m = l.match(/^Total Order Amount \((?:After|Before) Adjustments\) ([\d.,]+)/))) { oc.total = numero(m[1]); dist = false; continue; }
    if ((m = l.match(/^Total Units Ordered (\d+)/))) { oc.unidades = Number(m[1]); dist = false; continue; }
  }
  return ocs;
}
const esCD = (o) => /^STORE\b/i.test(o.destino || '') || (o.tipo && o.tipo !== '0037') || o.lineas.some((l) => l.dist.length);
const aCD = (o) => ({ po: o.po, cedi: o.tienda, proveedor: o.proveedor, fecha: o.fecha, cancel: o.cancel, unidades: o.unidades, total: o.total,
  items: o.lineas.map((l) => ({ item: l.item, gtin: l.gtin, costo: l.costo, cant: l.dist.length ? l.dist.reduce((a, p) => a + p[1], 0) : l.cant, dist: l.dist })) });

/* Devuelve { clase:'D'|'CD'|'MIX'|null, ocs:[…] (a tienda), cds:[…] (a CEDI) }. */
async function leerOC(bytes) {
  let lines = [];
  try { lines = await parsePdf(bytes, inflar); } catch (_) { lines = []; }
  if (!lines.some((l) => /Purchase Order Number/.test(l))) {
    const pl = await lineasPdfjs(bytes);
    const todas = ocsIngles(pl).filter((o) => o.cancel);
    const ocs = todas.filter((o) => !esCD(o)), cds = todas.filter(esCD).map(aCD);
    if (!todas.length) return { clase: null, ocs: [] };
    return { clase: cds.length && ocs.length ? 'MIX' : cds.length ? 'CD' : 'D', ocs, cds, formato: 'ingles' };
  }
  const txt = lines.join('\n');
  /* OC a tienda (tipo 0037, Ship To «SUPERCENTER n») que el lector propio sí decodifica: se leen con el
     formato en inglés, igual que las del PDF unido; si no, caían como OC a CEDI sin número. */
  if (/Order Type\s*0037/.test(txt) && !/Fecha De Cancelacion/.test(txt)) {
    const pl = await lineasPdfjs(bytes);
    const todas = ocsIngles(pl).filter((o) => o.cancel);
    if (todas.length) {
      const ocs = todas.filter((o) => !esCD(o)), cds = todas.filter(esCD).map(aCD);
      return { clase: cds.length && ocs.length ? 'MIX' : cds.length ? 'CD' : 'D', ocs, cds, formato: 'ingles' };
    }
  }
  if (/Fecha De Cancelacion/.test(txt) && /Purchase Order Number/.test(txt)) {
    const ocs = ocsTienda(lines);
    return { clase: 'D', ocs, cds: [], lineasPdf: lines.length };
  }
  if (/Cancel Date/.test(txt) && /Purchase Order Number/.test(txt)) {
    const h = extractHeaderInfo(lines);
    let po = null; try { po = parsePO(lines); } catch (_) {}
    const items = [];
    if (po) for (const k of Object.keys(po.items)) {
      const meta = po.meta[k] || {}; const dist = po.items[k] || [];
      const c = String(meta.rest || '').replace(/\s+/g, ' ').match(/ EA \d+ ?\/ ?\d+ ([\d.,]+) ([\d.,]+)\s*$/);
      items.push({ item: String(meta.stock_no || ''), gtin: meta.gtin || '', costo: c ? numero(c[1]) : null, cant: dist.reduce((s, p) => s + (p[1] || 0), 0), dist });
    }
    const cd = h.cancelDate ? h.cancelDate.y + '-' + String(h.cancelDate.m).padStart(2, '0') + '-' + String(h.cancelDate.d).padStart(2, '0') : null;
    const fo = (txt.match(/Purchase Order Date\s+(\d{1,2}\/\d{1,2}\/\d{4})/) || [])[1];
    const o1 = { po: h.poNumber, cedi: h.shipStore, proveedor: h.supplierNumber, fecha: fechaUS(fo), cancel: cd, items };
    return { clase: 'CD', ocs: [o1], cds: [o1] };
  }
  return { clase: null, ocs: [] };
}
G.RZOC = { leerOC, parsePdf: (b) => parsePdf(b, inflar), lineasPdfjs, ocsIngles };
})(typeof window !== 'undefined' ? window : globalThis);
