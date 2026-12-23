/* OC Directas (Walmart Análisis): lo que pide Walmart por producto, en unidades, parrillas y QQ equivalentes.
   Tres tarjetas: OC Directas, CEDI y Directas + CEDI. Es informativo: no cambia nada en otras apps.
   Fuentes: las OC que Documentos lee de los PDF (rz.ocWM.D y rz.ocWM.CD, más los índices de Crudos/OC Walmart D
   y Crudos/OC Walmart CD, que traen la distribución por tienda del CEDI). La fecha de entrega y las OC anuladas
   del CEDI mandan las del Control de OC de Entregas a CEDI (ahí se extiende el Cancel Date).
   Promedio: mismo día de la semana en las 4 semanas anteriores; sólo cuentan los días con OC subidas.
   QQ: unidades ÷ rendimiento de producción (DB › Rendimientos), hacia arriba al 0.5 siguiente por clave. */
window.OCDirWM = function (api) {
  'use strict';
  const { esc, tienda, claveDe, carpetaCrudos, tablaHTML, wireTablas, tablaACanvas, compartirCanvas, corta, n0, n1 } = api;
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const p2 = (n) => String(n).padStart(2, '0');
  const isoDe = (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const mas = (s, n) => { const [y, m, d] = s.split('-').map(Number); return isoDe(new Date(y, m - 1, d + n)); };
  const hoy = () => isoDe(new Date());
  const lim0 = (s) => String(s ?? '').replace(/^0+/, '');
  const el = () => document.getElementById('v-ocd');
  /* Claves que se producen como otra: su rendimiento es el de la madre. */
  const REND_DE = { SR16: 'S16' };
  const S = { vista: 'entrega', dia: null, fmt: '', ocs: null, cargando: null, permiso: true, det: null };

  /* ---------- datos ---------- */
  /* Control de OC de Entregas a CEDI: fecha de entrega vigente y OC anuladas o refacturadas. */
  async function controlCedi() {
    try {
      const db = await new Promise((ok, mal) => { const r = indexedDB.open('envios-cd'); r.onupgradeneeded = () => r.transaction.abort(); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
      if (!db.objectStoreNames.contains('kv')) { db.close(); return {}; }
      const v = await new Promise((ok) => { const r = db.transaction('kv').objectStore('kv').get('ctrlOC'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); });
      db.close();
      const m = {};
      ((v && v.rows) || []).forEach((r) => { const k = lim0(r.oc); const a = m[k] || (m[k] = {}); if (/^\d{4}-\d{2}-\d{2}$/.test(r.fecha || '')) a.fecha = r.fecha; if (r.rev === 'A' || r.refactura) a.fuera = true; });
      return m;
    } catch (_) { return {}; }
  }
  async function leerIndices(crudos) {
    const D = {}, C = {};
    if (crudos) {
      const lee = async (h) => JSON.parse(await (await h.getFile()).text()).ocs || {};
      try { const d = await crudos.getDirectoryHandle('OC Walmart D'); const corte = mas(hoy(), -110).slice(0, 7); for await (const [n, h] of d.entries()) { const m = /^oc_(\d{4}-\d{2})\.json$/.exec(n); if (h.kind === 'file' && m && m[1] >= corte) try { Object.assign(D, await lee(h)); } catch (_) {} } } catch (_) {}
      try { const d = await crudos.getDirectoryHandle('OC Walmart CD'); Object.assign(C, await lee(await d.getFileHandle('oc_cd.json'))); } catch (_) {}
    }
    Object.assign(D, (lsGet('rz.ocWM.D', {}) || {}).ocs || {});
    Object.entries((lsGet('rz.ocWM.CD', {}) || {}).ocs || {}).forEach(([k, o]) => { C[k] = { ...(C[k] || {}), ...o }; });
    return { D, C };
  }
  async function cargar(pedir) {
    const crudos = await carpetaCrudos(!!pedir); S.permiso = !!crudos;
    const [{ D, C }, ctrl] = await Promise.all([leerIndices(crudos), controlCedi()]);
    const GLN = lsGet('rz.glnWM', {}) || {}, out = [];
    const cl = (i) => claveDe(lim0(i)) || 'Item ' + lim0(i);
    Object.values(D).forEach((o) => {
      if (!o || !o.cancel) return;
      const s = lim0(o.tienda || GLN[o.gln] || '');
      out.push({ f: 'D', po: o.po, fecha: o.fecha, cancel: o.cancel, L: (o.lineas || []).map(([i, u]) => ({ c: cl(i), i: lim0(i), s, u: +u || 0 })) });
    });
    Object.values(C).forEach((o) => {
      if (!o || !o.cancel) return;
      const k = ctrl[lim0(o.po)] || {}; if (k.fuera) return;
      const L = [];
      (o.items || []).forEach(([i, u]) => {
        const d = (o.dist || {})[i], pares = Array.isArray(d) ? d : d ? Object.entries(d) : [];
        const suma = pares.reduce((a, x) => a + (+x[1] || 0), 0);
        pares.forEach(([s, q]) => { if (+q) L.push({ c: cl(i), i: lim0(i), s: lim0(s), u: +q }); });
        if (Math.abs(suma - u) > 0.001) L.push({ c: cl(i), i: lim0(i), s: '', u: u - suma }); // sin detalle por tienda
      });
      out.push({ f: 'C', po: o.po, fecha: o.fecha, cancel: k.fecha || o.cancel, L });
    });
    S.ocs = out;
  }
  const campo = () => (S.vista === 'oc' ? 'fecha' : 'cancel');
  const fechas = () => { const k = campo(); return [...new Set(S.ocs.filter((o) => S.vista !== 'oc' || o.f === 'D').map((o) => o[k]).filter(Boolean))].sort(); };
  function diaInicial() {
    const fs = fechas(); if (!fs.length) return null;
    if (S.vista === 'oc') return fs[fs.length - 1];
    return fs.find((f) => f > hoy()) || fs[fs.length - 1];
  }

  /* ---------- cálculo ---------- */
  const enFmt = (s) => !S.fmt || (s && (tienda(s).formato || '') === S.fmt);
  const R = () => window.RZRend;
  const qqDe = (c, u) => { const r = R() && R().rend(REND_DE[c] || c); return r ? u / r : null; };
  const qqArriba = (v) => (v == null ? null : Math.ceil(v * 2 - 1e-9) / 2);
  const parrDe = (c, u, cd) => { const b = R() && R().bxp(c, cd ? 'CEDI' : null); return b ? u / b : null; };
  const arriba = (v) => (v == null ? null : Math.ceil(v - 1e-9));
  function sumaDia(f, dia) {
    const k = campo(), m = new Map(); let n = 0;
    S.ocs.forEach((o) => { if (o.f !== f || o[k] !== dia) return; n++; o.L.forEach((l) => { if (enFmt(l.s)) m.set(l.c, (m.get(l.c) || 0) + l.u); }); });
    return { n, m };
  }
  function promedio(f, dia) {
    const ds = [7, 14, 21, 28].map((x) => mas(dia, -x)).map((d) => ({ d, ...sumaDia(f, d) }));
    const max = Math.max(...ds.map((x) => x.n));
    /* Un día con muchas menos OC que los otros es un día que no se subió completo: no entra al promedio. */
    const flojo = (x) => f === 'D' && x.n > 0 && max >= 12 && x.n < max * 0.25;
    const ok = ds.filter((x) => x.n && !flojo(x)), m = new Map();
    ok.forEach((x) => x.m.forEach((u, c) => m.set(c, (m.get(c) || 0) + u / ok.length)));
    return { n: ok.length, m, fuera: ds.filter(flojo) };
  }
  function calcular(f) {
    const k = campo(), m = new Map(), tiendas = new Set(), dias = new Set(); let n = 0, sinDet = 0;
    S.ocs.forEach((o) => {
      if (o.f !== f || o[k] !== S.dia) return; n++;
      o.L.forEach((l) => {
        if (!l.s) sinDet += l.u;
        if (!enFmt(l.s)) return;
        const a = m.get(l.c) || { c: l.c, i: new Set(), s: new Set(), u: 0, d: {} }; m.set(l.c, a);
        a.i.add(l.i); if (l.s) { a.s.add(l.s); tiendas.add(l.s); } a.u += l.u; a.d[o.cancel] = (a.d[o.cancel] || 0) + l.u; dias.add(o.cancel);
      });
    });
    const P = promedio(f, S.dia);
    if (n) P.m.forEach((u, c) => { if (!m.has(c) && Math.round(u) > 0) m.set(c, { c, i: new Set(), s: new Set(), u: 0, d: {} }); });
    const filas = [...m.values()].map((a) => { const pe = parrDe(a.c, a.u, f === 'C'); return { ...a, it: [...a.i].join(' / '), t: a.s.size, prom: P.n ? P.m.get(a.c) || 0 : null, pe, parr: arriba(pe), qq: qqArriba(qqDe(a.c, a.u)) }; });
    return { f, n, filas, P, tiendas, dias: [...dias].sort(), sinDet };
  }
  function juntar(A, B) {
    const m = new Map();
    [[A, 'dir'], [B, 'cd']].forEach(([X, k]) => X.filas.forEach((r) => { const a = m.get(r.c) || { c: r.c, dir: 0, cd: 0, u: 0, prom: null, pe: null }; m.set(r.c, a); a[k] += r.u; a.u += r.u; if (r.prom != null) a.prom = (a.prom || 0) + r.prom; if (r.pe != null) a.pe = (a.pe || 0) + r.pe; }));
    const filas = [...m.values()].map((a) => ({ ...a, parr: arriba(a.pe), qq: qqArriba(qqDe(a.c, a.u)) }));
    /* Sólo hay promedio comparable si las dos partes que tienen pedido lo tienen. */
    const prom = (!A.n || A.P.n) && (!B.n || B.P.n) && (A.P.n || B.P.n);
    if (!prom) filas.forEach((r) => { r.prom = null; });
    return { filas, conProm: !!prom };
  }
  const suma = (fs, k) => fs.reduce((a, r) => a + (r[k] || 0), 0);

  /* ---------- pantalla ---------- */
  const vari = (u, p) => { if (p == null || !Math.round(p)) return '—'; const v = Math.round((u / p - 1) * 100); return `<span class="${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}">${v > 0 ? '+' : ''}${v}%</span>`; };
  const q1 = (v) => (v || 0).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const cQ = { k: 'qq', t: 'QQ', r: 1, v: (r) => (r.qq == null ? '<span class="cero" title="Falta el rendimiento en DB › Rendimientos">—</span>' : `<b>${q1(r.qq)}</b>`), o: (r) => r.qq };
  const cPa = { k: 'parr', t: 'Parrillas', r: 1, v: (r) => (r.parr == null ? '<span class="cero" title="Faltan las bolsas por parrilla en DB › Rendimientos">—</span>' : n0(r.parr)), o: (r) => r.parr };
  const cPr = (n) => ({ k: 'prom', t: `Prom. ${n || 4} sem`, r: 1, v: (r) => (r.prom == null ? '—' : n0(Math.round(r.prom))), o: (r) => r.prom });
  const cVa = { k: 'var', t: 'Var.', r: 1, v: (r) => vari(r.u, r.prom), o: (r) => (r.prom ? r.u / r.prom : null) };
  const share = (id, tit, sub) => `<button type="button" class="btn sec mini ico" data-ocdimg="${id}" data-tit="${esc(tit)}" data-sub="${esc(sub)}" title="Compartir como imagen" aria-label="Compartir ${esc(tit)} como imagen"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l6 6-6 6"/><path d="M21 11H11a8 8 0 0 0-8 8"/></svg></button>`;
  const etqDia = () => (S.vista === 'oc' ? 'OC del ' : 'Entrega ') + corta(S.dia);
  const pie = (x) => [S.fmt || 'Todos los formatos', x].filter(Boolean).join(' · ');
  const notaProm = (X) => {
    const l = [];
    if (X.P.n) l.push(`Promedio de ${X.P.n} ${X.P.n === 1 ? 'semana' : 'semanas'}${X.P.n + X.P.fuera.length < 4 ? ' (no hay más OC subidas de ese día)' : ''}`); else l.push('Sin semanas anteriores para comparar');
    if (X.P.fuera.length) l.push('no entra ' + X.P.fuera.map((x) => `${corta(x.d)} (sólo ${x.n} OC subidas)`).join(', '));
    return l.join('; ') + '.';
  };
  function tarjeta(X, id, tit) {
    if (!X.n) return `<div class="card"><h2>${tit}</h2><p class="sub" style="margin:0">Sin OC ${S.vista === 'oc' ? 'emitidas' : 'para entregar'} el ${corta(S.dia)}.</p></div>`;
    const cols = [{ k: 'c', t: 'Clave', v: (r) => `<a href="#" data-ocdet="${X.f}|${esc(r.c)}" title="Ver tiendas" style="color:inherit;text-decoration:underline;text-underline-offset:3px"><b>${esc(r.c)}</b></a>`, o: (r) => r.c },
      { k: 'it', t: 'Item', v: (r) => esc(r.it || '—'), o: (r) => r.it }, { k: 't', t: 'Tiendas', r: 1, v: (r) => (r.t ? n0(r.t) : '—'), o: (r) => r.t },
      ...(S.vista === 'oc' ? X.dias.map((d, i) => ({ k: 'd' + i, t: corta(d), r: 1, v: (r) => (r.d[d] ? n0(r.d[d]) : '–'), o: (r) => r.d[d] || 0 })) : []),
      { k: 'u', t: S.vista === 'oc' ? 'Total' : 'Unidades', r: 1, v: (r) => `<b>${n0(r.u)}</b>`, o: (r) => r.u }, cPr(X.P.n), cVa, cPa, cQ];
    const u = suma(X.filas, 'u'), pr = X.P.n ? suma(X.filas, 'prom') : null;
    const total = { c: 'TOTAL', t: X.tiendas.size ? n0(X.tiendas.size) : '—', u: n0(u), prom: pr == null ? '—' : n0(Math.round(pr)), var: vari(u, pr), parr: n0(suma(X.filas, 'parr')), qq: q1(suma(X.filas, 'qq')) };
    if (S.vista === 'oc') X.dias.forEach((d, i) => { total['d' + i] = n0(X.filas.reduce((a, r) => a + (r.d[d] || 0), 0)); });
    const sub = `${n0(X.n)} OC${X.tiendas.size ? ' · ' + n0(X.tiendas.size) + ' tiendas' : ''}`;
    return `<div class="card" id="${id}"><div class="fila" style="justify-content:space-between"><div><h2>${tit}</h2><p class="sub" style="margin:0 0 10px">${sub}. ${notaProm(X)}${S.fmt && X.sinDet ? ` ${n0(X.sinDet)} unidades no traen tienda y no entran con el filtro de formato.` : ''}</p></div>${share(id, `${tit} · ${etqDia()}`, pie(sub))}</div>
      ${tablaHTML('ocd' + X.f + S.vista, cols, X.filas, { orden: { k: 'u', d: -1 }, total, alto: 'none' })}</div>`;
  }
  function tarjetaTotal(T, A, B) {
    if (!A.n && !B.n) return '';
    const u = suma(T.filas, 'u'), pr = T.conProm ? suma(T.filas, 'prom') : null;
    const cols = [{ k: 'c', t: 'Clave', v: (r) => `<b>${esc(r.c)}</b>`, o: (r) => r.c }, { k: 'dir', t: 'Directas', r: 1, v: (r) => (r.dir ? n0(r.dir) : '–'), o: (r) => r.dir }, { k: 'cd', t: 'CEDI', r: 1, v: (r) => (r.cd ? n0(r.cd) : '–'), o: (r) => r.cd },
      { k: 'u', t: 'Total', r: 1, v: (r) => `<b>${n0(r.u)}</b>`, o: (r) => r.u }, { ...cPr(4), t: 'Promedio' }, cVa, cPa, cQ];
    const total = { c: 'TOTAL', dir: n0(suma(T.filas, 'dir')), cd: n0(suma(T.filas, 'cd')), u: n0(u), prom: pr == null ? '—' : n0(Math.round(pr)), var: vari(u, pr), parr: n0(suma(T.filas, 'parr')), qq: q1(suma(T.filas, 'qq')) };
    return `<div class="card" id="ocdT"><div class="fila" style="justify-content:space-between"><div><h2>Directas + CEDI</h2><p class="sub" style="margin:0 0 10px">${n0(A.n + B.n)} OC. Los QQ y las parrillas se redondean sobre la suma de cada clave: pueden dar un poco menos que sumar las dos tarjetas.</p></div>${share('ocdT', `Directas + CEDI · ${etqDia()}`, pie(`${n0(A.n)} OC directas · ${n0(B.n)} OC del CEDI`))}</div>
      ${tablaHTML('ocdT', cols, T.filas, { orden: { k: 'u', d: -1 }, total, alto: 'none' })}</div>`;
  }
  function dibujar() {
    const e = el(); if (!e || !S.ocs) return;
    const y = window.scrollY; e.style.minHeight = e.offsetHeight + 'px';
    const fs = fechas(); if (!S.dia || !fs.includes(S.dia)) S.dia = diaInicial();
    const seg = `<div class="seg" role="group" aria-label="Ver por">${[['entrega', 'Por día de entrega'], ['oc', 'Por día de OC']].map(([v, t]) => `<button type="button" data-ocdv="${v}" class="${S.vista === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    if (!S.dia) { e.innerHTML = `<div class="card"><div class="fila">${seg}</div><p class="sub">Todavía no hay OC subidas. Suelta el ZIP de Retail Link en <b>Documentos</b>.</p></div>`; e.style.minHeight = ''; return; }
    const i = fs.indexOf(S.dia), A = calcular('D'), B = calcular('C'), T = juntar(A, B);
    const fmts = [...new Set(S.ocs.flatMap((o) => o.L.map((l) => (l.s ? tienda(l.s).formato : ''))).filter(Boolean))].sort();
    const falta = [...new Set(T.filas.filter((r) => r.u && (r.qq == null || r.parr == null)).map((r) => r.c))];
    const k = (t, b, s) => `<div class="kpi"><small>${t}</small><b>${b}</b><span>${s}</span></div>`;
    const uA = suma(A.filas, 'u'), uB = suma(B.filas, 'u');
    e.innerHTML = `<div class="card"><div class="fila" style="justify-content:space-between;gap:12px;flex-wrap:wrap"><div class="fila" style="gap:10px;flex-wrap:wrap">${seg}
        <div class="fila" style="gap:6px"><button type="button" class="btn sec mini" data-ocdn="-1" style="width:34px;height:32px;padding:0;display:inline-flex;align-items:center;justify-content:center" aria-label="Día anterior"${i <= 0 ? ' disabled' : ''}>‹</button>
        <select id="ocdDia" aria-label="Día" style="width:150px">${fs.slice().reverse().map((f) => `<option value="${f}"${f === S.dia ? ' selected' : ''}>${corta(f)}</option>`).join('')}</select>
        <button type="button" class="btn sec mini" data-ocdn="1" style="width:34px;height:32px;padding:0;display:inline-flex;align-items:center;justify-content:center" aria-label="Día siguiente"${i >= fs.length - 1 ? ' disabled' : ''}>›</button></div>
        <select id="ocdFmt" aria-label="Formato" style="width:190px"><option value="">Todos los formatos</option>${fmts.map((f) => `<option${f === S.fmt ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></div>
        ${S.permiso ? '' : '<button type="button" class="btn sec mini" data-ocdperm title="Para la distribución por tienda del CEDI y las OC anteriores">Dar acceso a Crudos</button>'}</div>
      <div class="kpis" style="margin:14px 0 0">${k('Directas', n0(uA), `${n0(A.n)} OC · unidades`)}${k('CEDI', n0(uB), `${n0(B.n)} OC · unidades`)}${k('Directas + CEDI', n0(uA + uB), 'unidades')}${k('Parrillas', n0(suma(T.filas, 'parr')), 'Directas + CEDI')}${k('QQ equivalentes', q1(suma(T.filas, 'qq')), 'Directas + CEDI')}</div>
      <p class="sub" style="margin:10px 0 0">Los QQ son el equivalente de lo que pide Walmart: no descuentan inventario ni incluyen otros clientes. ${S.vista === 'entrega' && S.dia >= hoy() ? 'Pueden entrar más OC para este día.' : ''}${falta.length ? ` <span class="cero">Sin rendimiento o parrilla en DB › Rendimientos (no suman ahí): ${falta.map(esc).join(', ')}.</span>` : ''}</p></div>
      <div class="dos ocd2">${tarjeta(A, 'ocdD', 'OC Directas')}${tarjeta(B, 'ocdC', 'CEDI')}</div>${tarjetaTotal(T, A, B)}`;
    wireTablas(e, dibujar); wireImg(e);
    window.scrollTo(0, y); requestAnimationFrame(() => { e.style.minHeight = ''; });
  }
  function wireImg(raiz) {
    raiz.querySelectorAll('[data-ocdimg]').forEach((b) => { b.onclick = async () => {
      const t = (document.getElementById(b.dataset.ocdimg) || raiz).querySelector('table'); if (!t) return;
      const r = await compartirCanvas(tablaACanvas(t, b.dataset.tit, b.dataset.sub), b.dataset.tit.replace(/[\\/:]/g, '-').replace(/[*?"<>|·]/g, '').replace(/\s+/g, ' ').trim() + '.png');
      if (r) { b.title = r; b.classList.add('ok'); setTimeout(() => b.classList.remove('ok'), 2000); }
    }; });
  }
  /* Tiendas que pidieron una clave. */
  function detalle(f, c) {
    const k = campo(), m = new Map();
    S.ocs.forEach((o) => { if (o.f !== f || o[k] !== S.dia) return; o.L.forEach((l) => { if (l.c !== c || !enFmt(l.s)) return; const id = l.s + '|' + l.i; const a = m.get(id) || { s: l.s, i: l.i, u: 0, oc: new Set() }; m.set(id, a); a.u += l.u; a.oc.add(o.po); }); });
    const rows = [...m.values()].map((a) => { const t = tienda(a.s); return { ...a, fo: t.formato || '', no: a.s ? t.nombre || '' : 'Sin detalle por tienda', ca: f === 'C' ? 'CrossDock' : 'Directo', c, ocs: [...a.oc].join(', '), parr: parrDe(c, a.u, f === 'C') }; });
    let d = document.getElementById('dlgOcd'); if (!d) { d = document.createElement('dialog'); d.id = 'dlgOcd'; d.className = 'dlgT'; d.style.width = 'min(980px,96vw)'; document.body.appendChild(d); }
    const tit = `${c} · ${f === 'C' ? 'CEDI' : 'OC Directas'} · ${etqDia()}`, tot = suma(rows, 'u');
    const cols = [{ k: 's', t: 'Tienda', v: (r) => esc(r.s || '—'), o: (r) => +r.s || 0 }, { k: 'fo', t: 'Formato', v: (r) => esc(r.fo), o: (r) => r.fo }, { k: 'no', t: 'Nombre', v: (r) => esc(r.no), o: (r) => r.no }, { k: 'ca', t: 'Canal', v: (r) => r.ca, o: (r) => r.ca },
      { k: 'i', t: 'Item', v: (r) => esc(r.i), o: (r) => r.i }, { k: 'c', t: 'Clave', v: (r) => esc(r.c), o: (r) => r.c }, { k: 'u', t: 'Unidades', r: 1, v: (r) => `<b>${n0(r.u)}</b>`, o: (r) => r.u }, { k: 'parr', t: 'Parrillas', r: 1, v: (r) => (r.parr == null ? '—' : n1(r.parr)), o: (r) => r.parr }, { k: 'ocs', t: 'OC', v: (r) => esc(r.ocs), o: (r) => r.ocs }];
    const pinta = () => {
      d.innerHTML = `<div class="fila" style="justify-content:space-between;margin-bottom:10px"><div><h2 style="margin:0">${esc(tit)}</h2><p class="sub" style="margin:4px 0 0">${n0(rows.filter((r) => r.s).length)} tiendas · ${n0(tot)} unidades${S.fmt ? ' · ' + esc(S.fmt) : ''}</p></div><div class="fila" style="gap:8px">${share('dlgOcd', tit, pie(n0(tot) + ' unidades'))}<button type="button" class="btn sec" data-ocdcerrar>Cerrar</button></div></div>
        ${tablaHTML('ocdDet', cols, rows, { orden: { k: 'u', d: -1 }, alto: '60vh', total: { s: 'TOTAL', u: n0(tot) } })}`;
      wireTablas(d, pinta); wireImg(d); d.querySelector('[data-ocdcerrar]').onclick = () => d.close();
    };
    pinta(); d.onclick = (ev) => { if (ev.target === d) d.close(); }; d.showModal();
  }
  document.addEventListener('click', async (ev) => {
    const q = (s) => ev.target.closest && ev.target.closest(s); let b;
    if ((b = q('[data-ocdet]'))) { ev.preventDefault(); const [f, ...c] = b.dataset.ocdet.split('|'); detalle(f, c.join('|')); }
    else if ((b = q('[data-ocdv]'))) { if (S.vista === b.dataset.ocdv) return; S.vista = b.dataset.ocdv; S.dia = null; dibujar(); }
    else if ((b = q('[data-ocdn]'))) { const fs = fechas(), f = fs[fs.indexOf(S.dia) + +b.dataset.ocdn]; if (f) { S.dia = f; dibujar(); } }
    else if (q('[data-ocdperm]')) { await cargar(true); dibujar(); }
  });
  document.addEventListener('change', (ev) => {
    if (ev.target.id === 'ocdDia') { S.dia = ev.target.value; dibujar(); } else if (ev.target.id === 'ocdFmt') { S.fmt = ev.target.value; dibujar(); }
  });
  /* Entró un ZIP nuevo en Documentos, o cambió el rendimiento: se vuelve a leer. */
  let tm = null;
  const visible = () => el() && !el().classList.contains('oculto');
  const refrescar = () => { clearTimeout(tm); tm = setTimeout(async () => { if (S.ocs && visible()) { await cargar(false); dibujar(); } }, 400); };
  window.addEventListener('storage', (ev) => { if (['rz.ocWM.D', 'rz.ocWM.CD', 'rz.rendimientos'].includes(ev.key)) refrescar(); });
  window.addEventListener('rz-rend-cambio', refrescar);

  async function pintar(op) {
    if (op && op.dia) { S.vista = op.vista || 'entrega'; S.dia = op.dia; S.fmt = ''; }
    if (!S.ocs) el().innerHTML = '<div class="card"><p class="sub">Leyendo las OC…</p></div>';
    if (!S.cargando) S.cargando = cargar(false).finally(() => { S.cargando = null; });
    try { await S.cargando; } catch (e) { el().innerHTML = `<div class="card"><p class="sub neg">No se pudieron leer las OC: ${esc(e.message || e)}</p></div>`; return; }
    dibujar();
  }
  return { pintar, _S: S, _calcular: calcular };
};
