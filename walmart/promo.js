/* Walmart Análisis · Promotoría.
   Validación mensual de lo que cobra Walmart (Operadora de Tiendas) por Promotoría y Omnicanalidad, contra la
   venta del mes del crudo «PANISA Ventas Promotoria» de Retail Link.
   El crudo y las facturas se suben en Documentos, que los guarda en Promotoria Eficiente\Reportes\AAAA y deja
   el resumen en localStorage rz.promo: { meses: { 'AAAA-MM': { crudo: { tiendas: { 'tienda|secuencia':
   [unidades, Q, US$, nombre] }, tc, tcFecha, filas, malas, pedido, archivo }, facturas: { promo: [...], omni: [...] } } } }.
   Cálculo (como la hoja «Calculo Promotoria PANISA»):
     Venta Q + IVA = POS Qty × Avg Price × 1.12 (y lo mismo en US$ con Avg Price US Dollars)
     Promotoría    = Despensa × 1.71 % + Maxi × 3.67 %
     Omnicanalidad = Walmart × 0.35 % + Paiz × 0.35 %
   El formato de cada tienda sale del maestro de tiendas. Las secuencias del proveedor (0 Directas, 1 CEDI
   PANISA 1, 2 CEDI PANISA 2) se prenden y apagan. De las dos facturas de Promotoría, la mayor es Despensa y
   la menor Maxi. Todo queda sólo en este equipo; el histórico guarda cada cálculo que se aprueba. */
window.PromoWM = function (api) {
  'use strict';
  const { esc, tienda } = api;
  const lsJ = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const lsS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const fmt = (n, d = 2) => (n == null || isNaN(n) ? '—' : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const FORMATOS = ['Despensa', 'Maxi', 'Paiz', 'Walmart'];
  const SEQS = [['0', 'Directas'], ['1', 'CEDI PANISA 1'], ['2', 'CEDI PANISA 2']];
  const TASAS0 = { Despensa: 1.71, Maxi: 3.67, Walmart: 0.35, Paiz: 0.35, iva: 12 };
  const PROMO_F = ['Despensa', 'Maxi'], OMNI_F = ['Walmart', 'Paiz'];
  const cfg = () => { const c = lsJ('wm.promo.cfg', {}) || {}; return { tasas: { ...TASAS0, ...(c.tasas || {}) }, seqs: { 0: true, 1: true, 2: true, ...(c.seqs || {}) } }; };
  const guardarCfg = (c) => lsS('wm.promo.cfg', c);
  const datos = () => (lsJ('rz.promo', { meses: {} }) || { meses: {} }).meses || {};
  const hist = () => lsJ('wm.promo.hist', {}) || {};
  const PR = { mes: null, anio: null, ver: null };
  const el = () => document.getElementById('v-promo');
  const msg = (t) => { const m = document.getElementById('prMsg'); if (m) { m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => { m.textContent = ''; }, 6000); } };
  const nomMes = (mes) => MESES[+mes.slice(5) - 1] + ' ' + mes.slice(0, 4);

  /* ---------- cálculo ---------- */
  function calcular(mes, C) {
    const M = datos()[mes] || {}, cr = M.crudo, F = M.facturas || {};
    const t = C.tasas, iva = 1 + (+t.iva || 0) / 100;
    const fil = Object.fromEntries(FORMATOS.map((f) => [f, { f, u: 0, usd: 0, q: 0, promo: 0, omni: 0 }]));
    const porSeq = {}, sin = {}, otros = {}, detalle = [];
    if (cr) for (const [k, [u, q, usd, nombre]] of Object.entries(cr.tiendas || {})) {
      const [s, seq] = k.split('|');
      if (!C.seqs[seq]) continue;
      const T = tienda(s), fo = T.formato || '';
      const qi = q * iva, ui = usd * iva;
      const pro = PROMO_F.includes(fo) ? qi * (+t[fo] || 0) / 100 : 0, om = OMNI_F.includes(fo) ? qi * (+t[fo] || 0) / 100 : 0;
      detalle.push({ s: +s, nombre: T.nombre || nombre || '', formato: fo, seq, u, q: qi, usd: ui, promo: pro, omni: om });
      if (!T.nombre && !T.formato) { const x = sin[s] || (sin[s] = { s, nombre, q: 0 }); x.q += qi; continue; }
      if (!fil[fo]) { const x = otros[s] || (otros[s] = { s, nombre: T.nombre || nombre, formato: fo || 'sin formato', q: 0 }); x.q += qi; continue; }
      const r = fil[fo]; r.u += u; r.q += qi; r.usd += ui; r.promo += pro; r.omni += om;
      const ps = porSeq[seq] || (porSeq[seq] = { u: 0, q: 0, promo: 0, omni: 0 }); ps.u += u; ps.q += qi; ps.promo += pro; ps.omni += om;
    }
    const filas = FORMATOS.map((f) => fil[f]);
    const tot = filas.reduce((a, r) => ({ u: a.u + r.u, usd: a.usd + r.usd, q: a.q + r.q, promo: a.promo + r.promo, omni: a.omni + r.omni }), { u: 0, usd: 0, q: 0, promo: 0, omni: 0 });
    const fp = (F.promo || []).slice().sort((a, b) => b.monto - a.monto), fo = F.omni || [];
    const fact = { Despensa: fp[0] || null, Maxi: fp[1] || null, extra: fp.slice(2), omni: fo };
    const factPromo = fp.reduce((a, x) => a + x.monto, 0), factOmni = fo.reduce((a, x) => a + x.monto, 0);
    const avisos = [];
    if (!cr) avisos.push(['r', 'Falta el crudo de Promotoría de ' + nomMes(mes) + '. Súbelo en Documentos.']);
    if (fp.length < 2) avisos.push(['a', 'Hay ' + fp.length + ' de 2 facturas de Promotoría.']);
    if (fp.length > 2) avisos.push(['a', 'Hay ' + fp.length + ' facturas de Promotoría: se suman todas al total facturado.']);
    if (!fo.length) avisos.push(['a', 'Falta la factura de Omnicanalidad.']);
    if (fo.length > 1) avisos.push(['a', 'Hay ' + fo.length + ' facturas de Omnicanalidad: se suman.']);
    Object.values(sin).forEach((x) => avisos.push(['a', `Tienda ${x.s} ${x.nombre} no está en el maestro de tiendas: queda fuera del cálculo (Q ${fmt(x.q)} con IVA).`]));
    Object.values(otros).forEach((x) => avisos.push(['a', `Tienda ${x.s} ${x.nombre} tiene formato «${x.formato}»: queda fuera del cálculo (Q ${fmt(x.q)} con IVA).`]));
    if (cr && cr.malas) avisos.push(['a', cr.malas + ' filas del crudo sin tienda o sin precio: no entran.']);
    [...fp, ...fo].forEach((x) => { if (x.mes && x.mes !== mes) avisos.push(['a', `La factura ${x.serie} ${x.numero} dice ${x.mes}.`]); });
    if (cr && cr.tcFecha && cr.pedido) { /* informativo */ }
    if (!SEQS.some(([s]) => C.seqs[s])) avisos.push(['r', 'No hay ninguna secuencia marcada.']);
    detalle.sort((a, b) => a.s - b.s || a.seq.localeCompare(b.seq));
    return { mes, cr, filas, tot, fact, factPromo, factOmni, difPromo: factPromo - tot.promo, difOmni: factOmni - tot.omni, porSeq, avisos, detalle, tc: cr ? cr.tc : null, C };
  }

  /* ---------- vistas ---------- */
  const q = (n) => (Math.abs(n) < 0.005 ? '<span class="muted">-</span>' : 'Q ' + fmt(n));
  const qd = (n) => (n < 0 ? '-Q ' : 'Q ') + fmt(Math.abs(n));
  function reporte(R) {
    const fx = (x) => x ? `Q ${fmt(x.monto)}` : '<span class="muted">sin factura</span>';
    return `<div class="prRep">
      <table class="prT">
        <tr><td class="b">MES</td><td>${esc(MESES[+R.mes.slice(5) - 1].toUpperCase())}</td><td></td><td class="r muted">Tasa de cambio</td><td class="r">${R.tc ? fmt(R.tc, 6) : '—'}</td><td></td></tr>
        <tr><td class="b">AÑO</td><td>${esc(R.mes.slice(0, 4))}</td><td colspan="4"></td></tr>
        <tr class="h"><td>FORMATO</td><td class="r">UNIDADES</td><td class="r">TOTAL VENDIDO $ + IVA</td><td class="r">VENDIDO Q + IVA</td><td class="r">PROMOTORIA</td><td class="r omni">OMNICANALIDAD</td></tr>
        ${R.filas.map((r) => `<tr><td>${esc(r.f)}</td><td class="r">${fmt(r.u, 0)}</td><td class="r">$ ${fmt(r.usd)}</td><td class="r">Q ${fmt(r.q)}</td><td class="r">${q(r.promo)}</td><td class="r">${q(r.omni)}</td></tr>`).join('')}
        <tr class="h t"><td>Grand Total</td><td class="r">${fmt(R.tot.u, 0)}</td><td class="r">$ ${fmt(R.tot.usd)}</td><td class="r">Q ${fmt(R.tot.q)}</td><td class="r">Q ${fmt(R.tot.promo)}</td><td class="r omni">Q ${fmt(R.tot.omni)}</td></tr>
        <tr><td colspan="6" style="height:14px"></td></tr>
        <tr><td colspan="4"></td><td class="fp">FACTURA PROMOTORIA</td><td class="fo">FACTURA OMNICANALIDAD</td></tr>
        <tr><td colspan="3"></td><td class="r">Despensa</td><td class="r">${fx(R.fact.Despensa)}</td><td></td></tr>
        <tr><td colspan="3"></td><td class="r">Maxi</td><td class="r">${fx(R.fact.Maxi)}</td><td></td></tr>
        ${R.fact.extra.map((x) => `<tr><td colspan="3"></td><td class="r">Otra</td><td class="r">Q ${fmt(x.monto)}</td><td></td></tr>`).join('')}
        <tr class="tl"><td colspan="3"></td><td class="r b">TOTAL</td><td class="r b">Q ${fmt(R.factPromo)}</td><td class="r b">Q ${fmt(R.factOmni)}</td></tr>
        <tr><td colspan="6" style="height:8px"></td></tr>
        <tr><td colspan="3"></td><td class="r">DIFERENCIA</td><td class="r ${R.difPromo < 0 ? 'neg' : ''}">${qd(R.difPromo)}</td><td class="r ${R.difOmni < 0 ? 'neg' : ''}">${qd(R.difOmni)}</td></tr>
      </table></div>`;
  }
  function vMes(R) {
    const C = R.C, Y = PR.anio;
    const H = hist()[R.mes] || [];
    const seqT = SEQS.map(([s, n]) => { const x = R.porSeq[s]; return `<tr><td>${s} · ${esc(n)}</td><td class="r">${C.seqs[s] ? fmt(x ? x.u : 0, 0) : '<span class="muted">apagada</span>'}</td><td class="r">${x ? 'Q ' + fmt(x.q) : '—'}</td><td class="r">${x ? q(x.promo) : '—'}</td><td class="r">${x ? q(x.omni) : '—'}</td></tr>`; }).join('');
    return `<div class="card">
        <div class="fila" style="justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap">
          <div><h2 style="margin:0">Promotoría · ${esc(nomMes(R.mes))}</h2>
            <p class="sub" style="margin:4px 0 0">${R.cr ? `Crudo ${esc(R.cr.archivo || '')} · ${fmt(R.cr.filas, 0)} filas${R.cr.pedido ? ' · pedido el ' + esc(R.cr.pedido) : ''}` : 'Sin crudo'} · facturas: ${(R.fact.Despensa ? 1 : 0) + (R.fact.Maxi ? 1 : 0) + R.fact.extra.length} promotoría, ${R.fact.omni.length} omnicanalidad</p></div>
          <div class="fila" style="gap:6px;flex-wrap:wrap">
            <button class="btn" data-act="prImg">Compartir imagen</button>
            <button class="btn sec" data-act="prCarpeta" title="Guarda la imagen en Promotoria Eficiente\\Reportes\\${esc(R.mes.slice(0, 4))}">Guardar en Reportes</button>
            <button class="btn sec" data-act="prExcel">Excel</button>
            <button class="btn sec" data-act="prHist">Guardar en histórico</button>
          </div>
        </div>
        ${R.avisos.length ? `<div style="margin-top:10px">${R.avisos.map(([c, t]) => `<div class="pill ${c}" style="display:block;border-radius:8px;margin:4px 0;white-space:normal;text-align:left">${esc(t)}</div>`).join('')}</div>` : ''}
        <div style="overflow:auto;margin-top:12px">${reporte(R)}</div>
        <p class="msg" id="prMsg"></p>
      </div>
      <div class="dos" style="margin-top:14px">
        <div class="card"><h3 style="margin:0 0 8px">Secuencias del proveedor</h3>
          <div class="fila" style="gap:14px;flex-wrap:wrap;margin-bottom:8px">${SEQS.map(([s, n]) => `<label class="fila" style="gap:6px"><input type="checkbox" data-prseq="${s}"${C.seqs[s] ? ' checked' : ''}> ${s} · ${esc(n)}</label>`).join('')}</div>
          <table class="tb"><thead><tr><th>Secuencia</th><th class="r">Unidades</th><th class="r">Venta Q + IVA</th><th class="r">Promotoría</th><th class="r">Omnicanalidad</th></tr></thead><tbody>${seqT}</tbody></table></div>
        <div class="card"><h3 style="margin:0 0 8px">Porcentajes</h3>
          <div class="fila" style="gap:10px;flex-wrap:wrap">${[['Despensa', 'Promotoría Despensa'], ['Maxi', 'Promotoría Maxi'], ['Walmart', 'Omni Walmart'], ['Paiz', 'Omni Paiz'], ['iva', 'IVA']].map(([k, n]) => `<label style="display:flex;flex-direction:column;font-size:12px;color:var(--tx2)">${n} %<input data-prtasa="${k}" value="${esc(C.tasas[k])}" inputmode="decimal" style="width:90px"></label>`).join('')}</div>
          <p class="sub" style="margin:8px 0 0">Se guardan en este equipo; cada cálculo del histórico lleva los suyos.</p></div>
      </div>
      <div class="card" style="margin-top:14px"><h3 style="margin:0 0 8px">Histórico ${esc(Y)}</h3>${vHist(Y)}</div>
      ${H.length ? '' : ''}`;
  }
  function vHist(Y) {
    const H = hist(), filas = [];
    Object.keys(H).filter((m) => m.startsWith(String(Y))).sort().reverse().forEach((m) => H[m].slice().reverse().forEach((x, i) => filas.push({ m, x, i: H[m].length - 1 - i })));
    if (!filas.length) return '<p class="muted">Todavía no hay cálculos guardados de este año. Usa «Guardar en histórico» cuando reportes un mes.</p>';
    return `<table class="tb"><thead><tr><th>Mes</th><th>Guardado</th><th class="r">Promotoría calc.</th><th class="r">Facturado</th><th class="r">Diferencia</th><th class="r">Omni calc.</th><th class="r">Facturado</th><th class="r">Diferencia</th><th>Secuencias</th><th></th></tr></thead><tbody>
      ${filas.map(({ m, x, i }) => `<tr><td><b>${esc(nomMes(m))}</b></td><td class="muted">${esc(new Date(x.ts).toLocaleString('es-GT', { dateStyle: 'short', timeStyle: 'short' }))}</td>
        <td class="r">Q ${fmt(x.R.tot.promo)}</td><td class="r">Q ${fmt(x.R.factPromo)}</td><td class="r ${x.R.difPromo < 0 ? 'neg' : ''}">${qd(x.R.difPromo)}</td>
        <td class="r">Q ${fmt(x.R.tot.omni)}</td><td class="r">Q ${fmt(x.R.factOmni)}</td><td class="r ${x.R.difOmni < 0 ? 'neg' : ''}">${qd(x.R.difOmni)}</td>
        <td class="muted">${esc(Object.entries(x.R.C.seqs).filter(([, v]) => v).map(([k]) => k).join(', '))}</td>
        <td><button class="btn sec mini" data-act="prVer" data-m="${m}" data-i="${i}">Ver</button> <button class="btn sec mini" data-act="prBorrar" data-m="${m}" data-i="${i}" title="Quitar del histórico">✕</button></td></tr>`).join('')}</tbody></table>`;
  }
  function selector(meses) {
    const anios = [...new Set(meses.map((m) => m.slice(0, 4)).concat(Object.keys(hist()).map((m) => m.slice(0, 4))))].sort();
    if (!anios.includes(String(PR.anio))) anios.push(String(PR.anio)), anios.sort();
    return `<div class="card"><div class="fila" style="gap:10px;flex-wrap:wrap;align-items:center">
      <h2 style="margin:0 10px 0 0">Promotoría</h2>
      <select data-act="prAnio" aria-label="Año">${anios.map((a) => `<option${a === String(PR.anio) ? ' selected' : ''}>${a}</option>`).join('')}</select>
      <div class="fila" style="gap:4px;flex-wrap:wrap">${MESES.map((n, i) => { const m = PR.anio + '-' + String(i + 1).padStart(2, '0'), hay = meses.includes(m), h = (hist()[m] || []).length;
        return `<button class="btn mini${m === PR.mes ? '' : ' sec'}" data-act="prMes" data-m="${m}" ${hay || h ? '' : 'disabled'} title="${hay ? 'Con datos' : h ? 'Sólo en el histórico' : 'Sin datos'}">${n.slice(0, 3)}${h ? ' ✓' : ''}</button>`; }).join('')}</div>
    </div><p class="sub" style="margin:8px 0 0">El crudo «PANISA Ventas Promotoria» y las facturas (PDF) se suben en <b>Documentos</b>. ✓ = mes con cálculo guardado en el histórico.</p></div>`;
  }
  function pintar() {
    const c = el(); if (!c) return;
    const D = datos(), meses = Object.keys(D).sort();
    if (!PR.mes) { const conCrudo = meses.filter((m) => D[m].crudo); PR.mes = conCrudo[conCrudo.length - 1] || meses[meses.length - 1] || null; }
    if (!PR.anio) PR.anio = PR.mes ? +PR.mes.slice(0, 4) : new Date().getFullYear();
    let cuerpo;
    if (PR.ver) {
      const x = (hist()[PR.ver.m] || [])[PR.ver.i];
      cuerpo = x ? `<div class="card"><div class="fila" style="justify-content:space-between"><div><h2 style="margin:0">Histórico · ${esc(nomMes(PR.ver.m))}</h2><p class="sub" style="margin:4px 0 0">Guardado el ${esc(new Date(x.ts).toLocaleString('es-GT'))} · secuencias ${esc(Object.entries(x.R.C.seqs).filter(([, v]) => v).map(([k]) => k).join(', '))} · Despensa ${x.R.C.tasas.Despensa} %, Maxi ${x.R.C.tasas.Maxi} %, Omni ${x.R.C.tasas.Walmart} % / ${x.R.C.tasas.Paiz} %</p></div>
        <div class="fila" style="gap:6px"><button class="btn" data-act="prImgH">Compartir imagen</button><button class="btn sec" data-act="prVolver">Volver</button></div></div>
        <div style="overflow:auto;margin-top:12px">${reporte(x.R)}</div><p class="msg" id="prMsg"></p></div>` : '';
    } else cuerpo = PR.mes && (D[PR.mes] || (hist()[PR.mes] || []).length) ? vMes(calcular(PR.mes, cfg()))
      : `<div class="card"><p class="sub">${meses.length ? 'Elige un mes.' : 'Todavía no hay datos de Promotoría. En <b>Documentos</b> sube el crudo «PANISA Ventas Promotoria» del mes y las facturas de Promotoría y Omnicanalidad (PDF).'}</p></div>`;
    c.innerHTML = selector(meses) + `<div style="margin-top:14px">${cuerpo}</div>`;
  }

  /* ---------- imagen (igual a la hoja Resumen) ---------- */
  function lienzo(R) {
    const W = 980, RH = 26, P = 16;
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    const filas = 3 + R.filas.length + 1 + 1 + 1 + 2 + R.fact.extra.length + 1 + 1 + 1;
    const H = P * 2 + filas * RH + 18;
    cv.width = W * 2; cv.height = H * 2; g.scale(2, 2);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const X = [P, 130, 260, 430, 600, 780, W - P], w = (i) => X[i + 1] - X[i];
    let y = P;
    const txt = (t, i, o = {}) => { g.font = (o.b ? 'bold ' : '') + '13px Calibri, Arial'; g.fillStyle = o.c || '#111'; g.textAlign = o.r ? 'right' : 'left'; g.textBaseline = 'middle'; g.fillText(t, o.r ? X[(o.hasta ?? i) + 1] - 8 : X[i] + 6, y + RH / 2); };
    const caja = (i, j, col) => { g.fillStyle = col; g.fillRect(X[i], y, X[j + 1] - X[i], RH); };
    const linea = (i, j) => { g.strokeStyle = '#111'; g.lineWidth = 1; g.beginPath(); g.moveTo(X[i], y + 0.5); g.lineTo(X[j + 1], y + 0.5); g.stroke(); };
    const m = (n) => (Math.abs(n) < 0.005 ? '-' : fmt(n));
    // encabezado
    txt('MES', 0, { b: true }); txt(MESES[+R.mes.slice(5) - 1].toUpperCase(), 1); txt('Taza de cambio', 3, { c: '#444' }); txt(R.tc ? fmt(R.tc, 6) : '', 4, { r: true }); y += RH;
    txt('AÑO', 0, { b: true }); txt(R.mes.slice(0, 4), 1); y += RH;
    caja(0, 4, '#BDD7EE'); caja(5, 5, '#843C0C');
    ['FORMATO', 'UNIDADES', 'TOTAL VENDIDO $ + IVA', 'VENDIDO Q + IVA', 'PROMOTORIA'].forEach((t, i) => txt(t, i, { b: true }));
    txt('OMNICANALIDAD', 5, { b: true, c: '#fff' }); y += RH;
    R.filas.forEach((r) => {
      txt(r.f, 0); txt(fmt(r.u, 0), 1, { r: true }); txt('$', 2); txt(fmt(r.usd), 2, { r: true }); txt('Q', 3); txt(fmt(r.q), 3, { r: true });
      txt('Q', 4); txt(m(r.promo), 4, { r: true }); txt('Q', 5); txt(m(r.omni), 5, { r: true }); y += RH;
    });
    caja(0, 4, '#BDD7EE'); caja(5, 5, '#843C0C'); linea(0, 5);
    txt('Grand Total', 0, { b: true }); txt(fmt(R.tot.u, 0), 1, { r: true, b: true }); txt('$', 2, { b: true }); txt(fmt(R.tot.usd), 2, { r: true, b: true });
    txt('Q', 3, { b: true }); txt(fmt(R.tot.q), 3, { r: true, b: true }); txt('Q', 4, { b: true }); txt(fmt(R.tot.promo), 4, { r: true, b: true });
    txt('Q', 5, { b: true, c: '#fff' }); txt(fmt(R.tot.omni), 5, { r: true, b: true, c: '#fff' }); y += RH * 2;
    caja(4, 4, '#FFC000'); caja(5, 5, '#843C0C'); txt('FACTURA PROMOTORIA', 4, { b: true }); txt('FACTURA OMNICANALIDAD', 5, { b: true, c: '#fff' }); y += RH;
    const fl = (n, x) => { txt(n, 3, { r: true }); if (x) { txt('Q', 4); txt(fmt(x.monto), 4, { r: true }); } else txt('sin factura', 4, { r: true, c: '#B91C1C' }); y += RH; };
    fl('Despensa', R.fact.Despensa); fl('Maxi', R.fact.Maxi); R.fact.extra.forEach((x) => fl('Otra', x));
    linea(3, 5); g.beginPath(); g.moveTo(X[3], y + 3.5); g.lineTo(X[6], y + 3.5); g.stroke();
    txt('TOTAL', 3, { r: true, b: true }); txt('Q', 4, { b: true }); txt(fmt(R.factPromo), 4, { r: true, b: true }); txt('Q', 5, { b: true }); txt(fmt(R.factOmni), 5, { r: true, b: true }); y += RH * 1.4;
    const dq = (n, i) => { txt((n < 0 ? '-Q' : 'Q'), i, { c: n < 0 ? '#B91C1C' : '#111' }); txt(fmt(Math.abs(n)), i, { r: true, c: n < 0 ? '#B91C1C' : '#111' }); };
    txt('DIFERENCIA', 3, { r: true }); dq(R.difPromo, 4); dq(R.difOmni, 5); y += RH;
    g.textAlign = 'left'; g.fillStyle = '#999'; g.font = '10px Arial'; g.fillText('Walmart Análisis · Promotoría · ' + new Date().toLocaleString('es-GT', { dateStyle: 'short', timeStyle: 'short' }), P, H - 8);
    void w;
    return cv;
  }
  const nombreImg = (R) => `Reporte Promotoria ${R.mes}.png`;
  async function aCarpeta(R) {
    const h = await new Promise((ok) => { try { const r = indexedDB.open('centro_docs', 1); r.onupgradeneeded = () => r.transaction.abort(); r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains('carpetas')) return ok(null); const q2 = d.transaction('carpetas').objectStore('carpetas').get('promo'); q2.onsuccess = () => ok(q2.result || null); q2.onerror = () => ok(null); }; r.onerror = () => ok(null); } catch (_) { ok(null); } });
    if (!h) return msg('Primero elige la carpeta Reportes de Promotoría en Documentos.');
    let p = await h.queryPermission({ mode: 'readwrite' }); if (p !== 'granted') p = await h.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') return msg('Sin permiso para escribir en la carpeta Reportes.');
    const sub = await h.getDirectoryHandle(R.mes.slice(0, 4), { create: true });
    const blob = await new Promise((r) => lienzo(R).toBlob(r, 'image/png'));
    const fh = await sub.getFileHandle(nombreImg(R), { create: true }); const w = await fh.createWritable(); await w.write(blob); await w.close();
    msg('Guardado en Reportes\\' + R.mes.slice(0, 4) + '\\' + nombreImg(R));
  }
  async function excel(R) {
    const X = window.XLSX; if (!X) return msg('No cargó el lector de Excel.');
    const wb = X.utils.book_new();
    const res = [['MES', MESES[+R.mes.slice(5) - 1].toUpperCase(), '', 'Taza de cambio', R.tc || ''], ['AÑO', +R.mes.slice(0, 4)], ['FORMATO', 'UNIDADES', 'TOTAL VENDIDO $ + IVA', 'VENDIDO Q + IVA', 'PROMOTORIA', 'OMNICANALIDAD'],
      ...R.filas.map((r) => [r.f, r.u, +r.usd.toFixed(2), +r.q.toFixed(2), +r.promo.toFixed(2), +r.omni.toFixed(2)]),
      ['Grand Total', R.tot.u, +R.tot.usd.toFixed(2), +R.tot.q.toFixed(2), +R.tot.promo.toFixed(2), +R.tot.omni.toFixed(2)], [],
      ['', '', '', '', 'FACTURA PROMOTORIA', 'FACTURA OMNICANALIDAD'],
      ['', '', '', 'Despensa', R.fact.Despensa ? R.fact.Despensa.monto : ''], ['', '', '', 'Maxi', R.fact.Maxi ? R.fact.Maxi.monto : ''],
      ...R.fact.extra.map((x) => ['', '', '', 'Otra', x.monto]),
      ['', '', '', 'TOTAL', +R.factPromo.toFixed(2), +R.factOmni.toFixed(2)], [], ['', '', '', 'DIFERENCIA', +R.difPromo.toFixed(2), +R.difOmni.toFixed(2)], [],
      ['Secuencias', Object.entries(R.C.seqs).filter(([, v]) => v).map(([k]) => k).join(', ')], ['Porcentajes', `Despensa ${R.C.tasas.Despensa} %, Maxi ${R.C.tasas.Maxi} %, Walmart ${R.C.tasas.Walmart} %, Paiz ${R.C.tasas.Paiz} %, IVA ${R.C.tasas.iva} %`]];
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(res), 'Resumen');
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['Tienda', 'Nombre', 'Formato', 'Secuencia', 'Unidades', 'Vendido Q + IVA', 'Vendido $ + IVA', 'Promotoría', 'Omnicanalidad'],
      ...R.detalle.map((d) => [d.s, d.nombre, d.formato, d.seq, d.u, +d.q.toFixed(2), +d.usd.toFixed(2), +d.promo.toFixed(2), +d.omni.toFixed(2)])]), 'Tiendas');
    const fs = [...(R.fact.Despensa ? [['Despensa', R.fact.Despensa]] : []), ...(R.fact.Maxi ? [['Maxi', R.fact.Maxi]] : []), ...R.fact.extra.map((x) => ['Otra', x]), ...R.fact.omni.map((x) => ['Omnicanalidad', x])];
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['Factura', 'Serie', 'Número', 'Emisión', 'Monto', 'Archivo'], ...fs.map(([n, x]) => [n, x.serie, x.numero, x.fecha, x.monto, x.archivo || ''])]), 'Facturas');
    await api.guardarLibro(wb, `Promotoria ${R.mes}.xlsx`);
  }

  /* ---------- eventos ---------- */
  function enlazar() {
    const c = el(); if (!c || c.dataset.prOk) return; c.dataset.prOk = '1';
    c.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'SELECT') return;
      const a = b.dataset.act, R = () => calcular(PR.mes, cfg());
      try {
        if (a === 'prMes') { PR.mes = b.dataset.m; PR.ver = null; pintar(); }
        else if (a === 'prImg') { const r = await api.compartirCanvas(lienzo(R()), nombreImg(R())); if (r) msg(r); }
        else if (a === 'prImgH') { const x = hist()[PR.ver.m][PR.ver.i]; const r = await api.compartirCanvas(lienzo(x.R), nombreImg(x.R)); if (r) msg(r); }
        else if (a === 'prCarpeta') await aCarpeta(R());
        else if (a === 'prExcel') await excel(R());
        else if (a === 'prHist') { const H = hist(), r = R(); const { detalle, ...sinDet } = r; void detalle; (H[r.mes] = H[r.mes] || []).push({ ts: Date.now(), R: JSON.parse(JSON.stringify(sinDet)) }); lsS('wm.promo.hist', H); pintar(); msg('Cálculo de ' + nomMes(r.mes) + ' guardado en el histórico.'); }
        else if (a === 'prVer') { PR.ver = { m: b.dataset.m, i: +b.dataset.i }; pintar(); }
        else if (a === 'prVolver') { PR.ver = null; pintar(); }
        else if (a === 'prBorrar') { if (!confirm('¿Quitar este cálculo del histórico?')) return; const H = hist(); H[b.dataset.m].splice(+b.dataset.i, 1); if (!H[b.dataset.m].length) delete H[b.dataset.m]; lsS('wm.promo.hist', H); pintar(); }
      } catch (er) { msg('Error: ' + (er.message || er)); }
    });
    c.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.act === 'prAnio') { PR.anio = +t.value; const ms = Object.keys(datos()).concat(Object.keys(hist())).filter((m) => m.startsWith(t.value)).sort(); PR.mes = ms[ms.length - 1] || null; PR.ver = null; pintar(); return; }
      if (t.dataset.prseq != null) { const C = cfg(); C.seqs[t.dataset.prseq] = t.checked; guardarCfg(C); pintar(); return; }
      if (t.dataset.prtasa) { const C = cfg(), v = parseFloat(String(t.value).replace(',', '.')); if (isFinite(v) && v >= 0) { C.tasas[t.dataset.prtasa] = v; guardarCfg(C); } pintar(); }
    });
    addEventListener('storage', (e) => { if (e.key === 'rz.promo' && el() && !el().classList.contains('oculto')) pintar(); });
  }
  return { pintar() { enlazar(); pintar(); }, calcular, lienzo, cfg };
};
