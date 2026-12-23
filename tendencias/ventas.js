/* Tendencias › Ventas: ventas de un período por año y producto, con forecast, QQ y ajuste manual.
   Es informativo: no cambia nada en Control Producción. El cálculo está en ventas-calc.js. */
(function () {
  'use strict';
  const K = window.VentasCalc, V = window.RZVentas;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lee = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const pon = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const p2 = (n) => String(n).padStart(2, '0');
  const n0 = (v) => (v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('en-US'));
  const n1 = (v) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const dm = (f) => window.RZFmt.dm(f), larga = (f) => window.RZFmt.larga(f);
  const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const finMes = (y, m) => K.aF(K.aN((m === 12 ? y + 1 : y) + '-' + p2(m === 12 ? 1 : m + 1) + '-01') - 1);
  const mes = (d) => { let y = +hoy().slice(0, 4), m = +hoy().slice(5, 7) + d; if (m > 12) { y++; m -= 12; } if (m < 1) { y--; m += 12; } return [y + '-' + p2(m) + '-01', finMes(y, m)]; };
  const U = Object.assign({ area: 'T', med: 'u', prom: false, det: false, q: '', sel: [], solo: false }, lee('td.ventas', {}));
  if (!Array.isArray(U.sel)) U.sel = [];
  if (!U.desde || !U.hasta) [U.desde, U.hasta] = mes(0);
  const guarda = () => { const { q, ...x } = U; pon('td.ventas', x); };
  const AREAS = [['T', 'Total'], ['e', 'Despacho'], ['d', 'Bodega'], ['x', 'Despacho y Bodega']];
  const TEMP = new Set(['MG4', 'MGN']);          // se planean por cadena, no por tendencia
  let P = null, desc = {}, vistas = {}, cargando = null, error = '', R = null;

  /* ---------- datos ---------- */
  const fila = (c) => (window.RZRend ? RZRend.fila(c) : null);
  async function cargar() {
    const y = +hoy().slice(0, 4), an = {};
    for (let a = 2021; a <= y; a++) { const d = await V.anio(a); if (d && d.dias) { an[a] = d; Object.assign(desc, d.desc || {}); } }
    if (!Object.keys(an).length) throw new Error('No hay historial de ventas en este equipo. Pon la clave de la nube en Pedidos › Ajustes.');
    P = K.preparar(an, fila); vistas = {};
  }
  const vista = (a) => vistas[a] || (vistas[a] = K.vista(P, a));
  const kAj = () => U.desde + '|' + U.hasta;
  /* Ajuste % de un período: las sugerencias aprobadas para ese mes, y encima lo escrito a mano. */
  const aprobados = (desde) => (window.Forecast ? window.Forecast.aprobados(desde) : {});
  const ajustesDe = (desde, hasta) => ({ ...aprobados(desde), ...(lee('td.ventas.aj', {})[desde + '|' + hasta] || {}) });
  function ponAjuste(m, v) { const t = lee('td.ventas.aj', {}), k = kAj(), o = t[k] || {}; delete t[k]; const ap = aprobados(U.desde)[m] || 0; if (v !== ap) o[m] = v; else delete o[m]; if (Object.keys(o).length) t[k] = o; const ks = Object.keys(t); while (ks.length > 30) delete t[ks.shift()]; pon('td.ventas.aj', t); }
  /** Lo programado en Temporadas de una clave, por día de entrega. */
  function programado(m, a, b) {
    let t = 0; const T = lee('rz.temporadas', null);
    ((T && T.temporadas) || []).forEach((x) => { if (x.activa === false) return; (x.lineas || []).forEach((l) => { const f = l.entrega || l.carga; if (!f) return; const n = K.aN(f); if (n >= a && n <= b) t += +((l.q || {})[m]) || 0; }); });
    return t;
  }

  /** Ventas y forecast de un período. corte: calcular como si las ventas llegaran sólo hasta ese día. */
  function calcular(o) {
    const { area, desde, hasta, corte, sinErr } = o, alDia = (v) => (corte != null && corte < v.corte ? { ...v, corte } : v), esT = area === 'T' || area === 'x', W = alDia(vista(esT ? 'T' : area)), VA = { e: alDia(vista('e')), d: alDia(vista('d')) }, a = K.aN(desde), b = K.aN(hasta), y0 = +desde.slice(0, 4), dy = +hasta.slice(0, 4) - y0;
    const conF = b > W.corte, fa = Math.max(a, W.corte + 1), anios = [];
    for (let y = Math.max(2021, y0 - 5); y <= y0; y++) {
      const i = K.aN(K.enAnio(desde, y)), j = K.aN(K.enAnio(hasta, y + dy)); if (j < P.n0 || i > W.corte) continue;
      const d = K.diasDe(W, i, j); if (!d.hay && !d.faltan.length) continue;
      anios.push({ y, i, j, hay: d.hay, faltan: d.faltan, parcial: j > W.corte, corto: d.hay < (d.hay + d.faltan.length) / 2 });
    }
    let dF = 0; if (conF) for (let n = fa; n <= b; n++) if (!K.cerrado(n)) dF++;
    const act = anios.find((x) => x.y === y0) || null, ant = anios.find((x) => x.y === y0 - 1 && !x.corto) || null, dias = (act ? act.hay : 0) + dF, aj = o.aj || {};
    const filas = Object.values(W.M).map((M) => {
      const r = { m: M.m, otros: M.otros, u: {}, q: {}, cods: M.cods };
      anios.forEach((x) => { r.u[x.y] = K.suma(W, M.u, x.i, x.j); r.q[x.y] = K.suma(W, M.q, x.i, x.j); });
      const u8 = K.suma(W, M.u, W.corte - 55, W.corte), q8 = K.suma(W, M.q, W.corte - 55, W.corte);
      r.precio = u8 > 0 ? q8 / u8 : ant && r.u[ant.y] ? r.q[ant.y] / r.u[ant.y] : 0;
      if (conF) {
        r.aj = +aj[M.m] || 0; const v = act ? r.u[y0] : 0, k = 1 + r.aj / 100; let f = 0, e = 0;
        const PA = esT ? ['e', 'd'].filter((z) => VA[z].M[M.m]).map((z) => [VA[z], VA[z].M[M.m].u, z]) : null, por = {};
        if (TEMP.has(M.m)) {
          const i1 = K.aN(K.enAnio(K.aF(fa), +K.aF(fa).slice(0, 4) - 1)), j1 = K.aN(K.enAnio(hasta, y0 + dy - 1)), de1 = (z, i, j) => (VA[z].M[M.m] ? K.suma(VA[z], VA[z].M[M.m].u, i, j) : 0);
          const prog = programado(M.m, fa, b); r.de = prog ? 'temp' : 'ant';
          // El programa de Temporadas no dice el área: se reparte como salió el año pasado (el período, o los 60 días antes).
          let ve = de1('e', i1, j1), vd = de1('d', i1, j1); if (prog && !(ve + vd > 0)) { ve = de1('e', i1 - 60, j1); vd = de1('d', i1 - 60, j1); }
          por.e = prog ? (ve + vd > 0 ? (prog * ve) / (ve + vd) : 0) : ve; por.d = prog ? prog - por.e : vd; f = esT ? por.e + por.d : por[area];
        } else {
          const p = PA ? K.pronSuma(PA, W.corte, fa, b) : K.pronostico(W, M.u, W.corte, fa, b);
          if (p) { f = p.total; r.diaF = p.dia; if (PA) PA.forEach((z, n) => { por[z[2]] = p.partes[n] ? p.partes[n].total : 0; }); e = sinErr ? null : K.errorDe(W, M.u, fa, b, PA); r.err = e; if (e == null) e = 0.4; }
        }
        if (esT) { // cada área con su propio precio; el del total sale de los dos
          const px = {}; r.ar = {}; ['e', 'd'].forEach((z) => { const Z = VA[z].M[M.m], u = Z ? K.suma(W, Z.u, W.corte - 55, W.corte) : 0; px[z] = u > 0 ? K.suma(W, Z.q, W.corte - 55, W.corte) / u : r.precio; r.ar[z] = { resto: (por[z] || 0) * k, precio: px[z] }; });
          if (f > 0) r.precio = ((por.e || 0) * px.e + (por.d || 0) * px.d) / f;
        }
        f *= k; r.resto = f; r.F = v + f; r.min = v + f * (1 - e); r.max = v + f * (1 + e); r.k = k;
      }
      const rq = fila(M.m), pq = K.piezasQQ(rq), pz = P.G[M.m] ? P.G[M.m].pz : 1, qq = (u) => (pq ? Math.ceil(((u * pz) / pq) * 2 - 1e-9) / 2 : null);
      r.base = conF ? r.F : act && !act.corto ? r.u[y0] : 0; r.sinQQ = !pq && !M.otros; r.qq = qq(conF ? r.resto : r.base); if (conF) { r.qqMin = qq(r.resto - (r.F - r.min)); r.qqMax = qq(r.resto + (r.max - r.F)); }
      if (esT) { // Despacho y Bodega: lo vendido por año, el forecast y los QQ de cada una (los QQ suman el total)
        r.ar = r.ar || { e: { resto: 0, precio: 0 }, d: { resto: 0, precio: 0 } };
        ['e', 'd'].forEach((z) => { const Z = VA[z].M[M.m], o = r.ar[z]; o.u = {}; o.q = {}; anios.forEach((x) => { o.u[x.y] = Z ? K.suma(W, Z.u, x.i, x.j) : 0; o.q[x.y] = Z ? K.suma(W, Z.q, x.i, x.j) : 0; }); });
        if (r.qq != null) { const g = (o) => (conF ? o.resto : o.u[y0] || 0), t = g(r.ar.e) + g(r.ar.d); r.ar.e.qq = t > 0 ? Math.min(r.qq, Math.round(((r.qq * g(r.ar.e)) / t) * 2) / 2) : 0; r.ar.d.qq = r.qq - r.ar.e.qq; }
      }
      r.peso = Math.max((conF ? r.F : 0) * r.precio, act ? r.q[y0] : 0, ant ? r.q[ant.y] : 0);
      return r;
    }).filter((r) => r.peso > 0 || Object.values(r.q).some((x) => x > 0)).sort((x, z) => (x.otros ? 1 : 0) - (z.otros ? 1 : 0) || z.peso - x.peso);
    return { W, a, b, fa, conF, anios, act, ant, dF, dias, filas, y0 };
  }
  /* Valor mostrado: unidades o quetzales, total o por día de venta. */
  const vAnio = (r, x) => { const v = (U.med === 'q' ? r.q : r.u)[x.y]; return v == null || x.corto ? null : U.prom ? v / x.hay : v; };
  const vF = (r, u) => { const v = U.med === 'q' ? (R.act ? r.q[R.y0] : 0) + (u - (R.act ? r.u[R.y0] : 0)) * r.precio : u; return U.prom ? v / R.dias : v; };
  /* La variación se compara por día de venta cuando a algún año le faltan días cargados. */
  const porDia = () => U.prom || (R.ant && R.ant.faltan.length > 0) || (R.act && R.act.faltan.length > 0);
  /* Período pasado con menos de la mitad de sus días cargados: no hay cifra que mostrar. */
  const sinBase = () => !R.conF && (!R.act || R.act.corto);
  function variacion(r) {
    if (!R.ant || sinBase()) return null; const s = U.med === 'q' ? r.q : r.u, z = s[R.ant.y]; if (!z) return null;
    const ah = R.conF ? (U.med === 'q' ? (R.act ? r.q[R.y0] : 0) + r.resto * r.precio : r.F) : R.act ? s[R.y0] : null; if (ah == null) return null;
    return porDia() ? ah / R.dias / (z / R.ant.hay) - 1 : ah / z - 1;
  }
  const pct = (v) => (v == null ? '—' : `<span class="${v < -0.005 ? 'neg' : v > 0.005 ? 'pos' : ''}">${v > 0.005 ? '+' : ''}${Math.round(v * 100)}%</span>`);
  const num = (v) => (v == null ? '—' : U.prom && Math.abs(v) < 100 ? n1(v) : n0(v));
  const nombre = (c) => desc[c] || '';
  const ICO = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l6 6-6 6"/><path d="M21 11H11a8 8 0 0 0-8 8"/></svg>';
  const etqArea = () => AREAS.find((x) => x[0] === U.area)[1];
  const titulo = () => `Ventas ${dm(U.desde)} al ${dm(U.hasta)} · ${etqArea()}`;

  /* Despacho de febrero 2025: el sistema sólo entrega una parte (el 1/FEB da 46 mil y ya había 90 mil), por eso no está cargado. */
  const sinCrudo = (x) => x.faltan.every((n) => n >= K.aN('2025-02-03') && n <= K.aN('2025-02-28') && P.hay.d[n - P.n0] > 0);
  function avisos() {
    const o = [], tr = (l) => l.map(([x, y]) => (x === y ? dm(x) : dm(x) + ' al ' + dm(y))).join(', ');
    R.anios.forEach((x) => { if (!x.faltan.length) return; const por = U.area === 'T' || U.area === 'x' ? ['e', 'd'] : [U.area], n = por.filter((k) => x.faltan.some((z) => !(P.hay[k][z - P.n0] > 0))).map((k) => (k === 'e' ? 'Despacho' : 'Bodega')); o.push(`<b>${x.y}:</b> sin ventas de ${n.join(' ni ')} ${tr(K.lista(x.faltan))}${sinCrudo(x) ? ' (el sistema no entrega ese mes completo)' : ''}`); });
    return o.length ? `<p class="aviso">${o.join(' · ')}. ${porDia() && !U.prom ? 'Por eso la variación compara el promedio por día de venta.' : ''}${R.anios.some((x) => x.faltan.length && !sinCrudo(x)) ? ' Si tienes el crudo, complétalo en Documentos › Historial de ventas.' : ''}</p>` : '';
  }
  /* Productos marcados (varios a la vez). «Ver sólo estos» deja tabla, tarjetas y totales con ellos. */
  const marcado = (m) => U.sel.includes(m);
  const elegidos = () => R.filas.filter((r) => marcado(r.m));
  const visibles = () => (U.solo && elegidos().length ? elegidos() : R.filas);
  const nomCorto = (m) => (m === 'OTROS' ? 'Otros' : m);
  function filtradas() { // el buscador acepta varios, separados por coma
    const T = U.q.toUpperCase().split(/[,;]/).map((t) => t.trim()).filter(Boolean);
    return visibles().filter((r) => !T.length || T.some((q) => r.m.includes(q) || nombre(r.m).toUpperCase().includes(q) || r.cods.some((c) => c.toUpperCase().includes(q))));
  }
  function barra() {
    const E = elegidos(), n = E.length;
    return `<div class="selb"><b>${n ? `${n} ${n === 1 ? 'producto marcado' : 'productos marcados'}` : 'Marca varios productos en la tabla para verlos juntos'}</b>
      <div class="chips">${E.map((r) => `<button type="button" class="chip on" data-vq="${esc(r.m)}" title="Quitar ${esc(nomCorto(r.m))}">${esc(nomCorto(r.m))} ×</button>`).join('')}</div>
      <div class="fila" style="gap:8px;margin-left:auto;flex-wrap:nowrap"><button type="button" class="btn sec mini" id="vtSolo"${n ? '' : ' disabled'} aria-pressed="${!!(U.solo && n)}">${U.solo && n ? 'Ver todos los productos' : 'Ver sólo estos'}</button><button type="button" class="btn mini" id="vtJuntos"${n > 1 ? '' : ' disabled'}>Gráfica juntos</button><button type="button" class="btn sec mini" id="vtLimpia"${n ? '' : ' disabled'}>Quitar marcas</button></div></div>`;
  }
  const apr = (r) => { const p = aprobados(U.desde)[r.m]; return p && p === r.aj ? ' title="Sugerencia aprobada en Precisión"' : ''; };
  /* Despacho | Bodega | Total lado a lado: año anterior, forecast (o el año), variación y QQ. */
  function tablaAreas() {
    const L = filtradas(), todas = L.length > 0 && L.every((r) => marcado(r.m)), q = U.med === 'q', ya = R.ant && R.ant.y, aj = R.conF, GR = [['e', 'Despacho'], ['d', 'Bodega'], ['t', 'Total']];
    const de = (r, z) => (z === 't' ? r : r.ar[z]), va = (r, z) => { const o = de(r, z); return ya ? (q ? o.q : o.u)[ya] || 0 : null; };
    const vh = (r, z) => { const o = de(r, z), s = q ? o.q : o.u; if (!aj) return sinBase() ? null : s[R.y0] || 0; return (R.act ? s[R.y0] || 0 : 0) + o.resto * (q ? o.precio : 1); };
    const pa = (v) => (v == null ? null : U.prom ? v / R.ant.hay : v), ph = (v) => (v == null ? null : U.prom ? v / R.dias : v), vr = (h, x) => (h == null || !x ? null : porDia() ? h / R.dias / (x / R.ant.hay) - 1 : h / x - 1);
    const qz = (r, z) => (r.sinQQ || r.otros ? null : z === 't' ? r.qq : r.ar[z].qq), nh = aj ? 'Forecast' : R.y0, s = (f) => L.reduce((t, r) => t + (f(r) || 0), 0);
    const cab = `<th class="ck"><input type="checkbox" id="vtTodas"${todas ? ' checked' : ''} aria-label="Marcar todos los productos de la lista" title="Marcar todos los de la lista"></th><th>Clave</th><th>Producto</th>${GR.map(([z, t]) => `${ya ? `<th class="r ga">${t} ${ya}</th>` : ''}<th class="r">${nh} ${t}</th>${ya ? '<th class="r">Var.</th>' : ''}`).join('')}${aj ? '<th class="r">Ajuste %</th>' : ''}${GR.map(([z, t]) => `<th class="r${z === 'e' ? ' ga' : ''}">QQ ${t}</th>`).join('')}`;
    const f1 = (r) => `<tr${marcado(r.m) ? ' class="mk"' : ''}><td class="ck"><input type="checkbox" data-vm="${esc(r.m)}"${marcado(r.m) ? ' checked' : ''} aria-label="Marcar ${esc(nomCorto(r.m))}"></td><td><a href="#" class="lk" data-vg="${esc(r.m)}" title="Ver gráfica"><b>${esc(nomCorto(r.m))}</b></a></td><td class="gr">${esc(r.otros ? 'Bolsas, cajas y otros' : nombre(r.m) || nombre(r.cods[0]))}${r.de === 'temp' ? ' <span class="pill" title="Sale de lo programado en Temporadas, repartido entre áreas como el año pasado">Temporadas</span>' : r.de === 'ant' ? ` <span class="pill a" title="Sin programa en Temporadas: igual que el año pasado">como ${R.y0 - 1}</span>` : ''}</td>${GR.map(([z]) => { const h = vh(r, z), x = va(r, z); return `${ya ? `<td class="r ga">${num(pa(x))}</td>` : ''}<td class="r b">${num(ph(h))}</td>${ya ? `<td class="r">${pct(vr(h, x))}</td>` : ''}`; }).join('')}${aj ? `<td class="r"><input class="num aj" inputmode="decimal" data-aj="${esc(r.m)}" value="${r.aj || 0}"${apr(r)} aria-label="Ajuste ${esc(r.m)}"></td>` : ''}${GR.map(([z]) => `<td class="r${z === 'e' ? ' ga' : ''}${z === 't' ? ' b' : ''}">${r.otros ? '' : r.sinQQ ? '<span class="warn" title="Sin rendimiento en DB › Rendimientos">—</span>' : n1(qz(r, z))}</td>`).join('')}</tr>`;
    const tot = `<tr class="tot"><td class="ck"></td><td>TOTAL</td><td>${q ? '' : 'Las unidades no se suman entre productos'}</td>${GR.map(([z]) => { const x = q && ya ? s((r) => va(r, z)) : null, h = q && !sinBase() ? s((r) => vh(r, z)) : null; return `${ya ? `<td class="r ga">${q ? num(pa(x)) : ''}</td>` : ''}<td class="r">${q ? num(ph(h)) : ''}</td>${ya ? `<td class="r">${q ? pct(vr(h, x)) : ''}</td>` : ''}`; }).join('')}${aj ? '<td></td>' : ''}${GR.map(([z]) => `<td class="r${z === 'e' ? ' ga' : ''}">${n1(s((r) => qz(r, z)))}</td>`).join('')}</tr>`;
    return `<div class="tbox" style="max-height:none"><table class="tb" id="vtTabla"><thead><tr>${cab}</tr></thead><tbody>${L.map(f1).join('')}</tbody><tfoot>${tot}</tfoot></table></div>`;
  }
  function tabla() {
    if (U.area === 'x') return tablaAreas();
    const X = R.anios, aj = R.conF, L = filtradas(), todas = L.length > 0 && L.every((r) => marcado(r.m));
    const cab = `<th class="ck"><input type="checkbox" id="vtTodas"${todas ? ' checked' : ''} aria-label="Marcar todos los productos de la lista" title="Marcar todos los de la lista"></th><th>Clave</th><th>Producto</th>${X.map((x) => `<th class="r">${x.y}${x.parcial ? ' al ' + dm(K.aF(R.W.corte)) : ''}${x.faltan.length ? ' ⚠' : ''}</th>`).join('')}${aj ? `<th class="r">Forecast ${R.y0}</th><th class="r">Mínimo</th><th class="r">Máximo</th><th class="r">Ajuste %</th>` : ''}<th class="r">Var. vs ${R.y0 - 1}</th><th class="r">${aj && R.act ? 'QQ por venir' : 'QQ'}</th>${aj ? '<th class="r">QQ mín–máx</th>' : ''}`;
    const f1 = (r) => {
      const nom = r.otros ? 'Bolsas, cajas y otros' : nombre(r.m) || nombre(r.cods[0]);
      const marca = r.de === 'temp' ? ' <span class="pill" title="Sale de lo programado en Temporadas">Temporadas</span>' : r.de === 'ant' ? ` <span class="pill a" title="Sin programa en Temporadas: igual que el año pasado">como ${R.y0 - 1}</span>` : '';
      let h = `<tr${marcado(r.m) ? ' class="mk"' : ''}><td class="ck"><input type="checkbox" data-vm="${esc(r.m)}"${marcado(r.m) ? ' checked' : ''} aria-label="Marcar ${esc(nomCorto(r.m))}"></td><td><a href="#" class="lk" data-vg="${esc(r.m)}" title="Ver gráfica"><b>${r.otros ? 'Otros' : esc(r.m)}</b></a></td><td class="gr">${esc(nom)}${marca}</td>${X.map((x) => `<td class="r">${num(vAnio(r, x))}</td>`).join('')}`;
      if (aj) h += `<td class="r b">${num(vF(r, r.F))}</td><td class="r gr">${num(vF(r, r.min))}</td><td class="r gr">${num(vF(r, r.max))}</td><td class="r"><input class="num aj" inputmode="decimal" data-aj="${esc(r.m)}" value="${r.aj || 0}"${apr(r)} aria-label="Ajuste ${esc(r.m)}"></td>`;
      h += `<td class="r">${pct(variacion(r))}</td><td class="r b">${r.sinQQ ? '<span class="warn" title="Sin rendimiento en DB › Rendimientos">—</span>' : r.otros ? '' : n1(r.qq)}</td>${aj ? `<td class="r gr">${r.sinQQ || r.otros ? '' : n1(r.qqMin) + '–' + n1(r.qqMax)}</td>` : ''}</tr>`;
      if (U.det && r.cods.length > 1) h += pres(r).map((c) => `<tr class="pre"><td class="ck"></td><td>${r.otros ? 'Otros' : esc(r.m)} › ${esc(c.c)}</td><td class="gr">${esc(nombre(c.c))}</td>${X.map((x) => `<td class="r">${num(x.corto ? null : U.prom ? c.v[x.y] / x.hay : c.v[x.y])}</td>`).join('')}${aj ? `<td class="r">${num(U.prom ? c.F / R.dias : c.F)}</td><td></td><td></td><td></td>` : ''}<td class="r">${pct(c.var)}</td><td></td>${aj ? '<td></td>' : ''}</tr>`).join('');
      return h;
    };
    const s = (f) => L.reduce((t, r) => t + (f(r) || 0), 0), enQ = U.med === 'q', tv = (f) => (enQ ? num(s(f)) : '');
    const ta = R.ant ? s((r) => r.q[R.ant.y]) : 0, th = s((r) => (R.act ? r.q[R.y0] : 0) + (R.conF ? r.resto * r.precio : 0));
    const vt = ta && !sinBase() ? (porDia() ? th / R.dias / (ta / R.ant.hay) : th / ta) - 1 : null;
    const tot = `<tr class="tot"><td class="ck"></td><td>TOTAL</td><td>${enQ ? '' : 'Las unidades no se suman entre productos'}</td>${X.map((x) => `<td class="r">${tv((r) => vAnio(r, x))}</td>`).join('')}${aj ? `<td class="r">${tv((r) => vF(r, r.F))}</td><td class="r">${tv((r) => vF(r, r.min))}</td><td class="r">${tv((r) => vF(r, r.max))}</td><td></td>` : ''}<td class="r">${enQ ? pct(vt) : ''}</td><td class="r">${n1(s((r) => r.qq))}</td>${aj ? `<td class="r">${n1(s((r) => r.qqMin))}–${n1(s((r) => r.qqMax))}</td>` : ''}</tr>`;
    return `<div class="tbox" style="max-height:none"><table class="tb" id="vtTabla"><thead><tr>${cab}</tr></thead><tbody>${L.map(f1).join('')}</tbody><tfoot>${tot}</tfoot></table></div>`;
  }
  /* Presentaciones de una clave madre, cada una en sus propias unidades de venta. */
  function pres(r) {
    const s = U.med, W = R.W, a8 = W.corte - 55, u8 = r.cods.map((c) => K.suma(W, W.C[c].u, a8, W.corte) * P.G[c].f), t8 = u8.reduce((a, b) => a + b, 0);
    return r.cods.map((c, i) => {
      const o = { c, v: {} }; R.anios.forEach((x) => { o.v[x.y] = K.suma(W, W.C[c][s], x.i, x.j); });
      if (R.conF) { const parte = t8 > 0 ? u8[i] / t8 : 0, un = (r.resto * parte) / P.G[c].f, uu = K.suma(W, W.C[c].u, a8, W.corte), pr = uu ? K.suma(W, W.C[c].q, a8, W.corte) / uu : 0; o.F = (R.act ? o.v[R.y0] : 0) + (s === 'q' ? un * pr : un); }
      const z = R.ant ? o.v[R.ant.y] : 0, ah = R.conF ? o.F : R.act ? o.v[R.y0] : 0; o.var = z && !sinBase() ? (porDia() ? ah / R.dias / (z / R.ant.hay) : ah / z) - 1 : null; o.t = Object.values(o.v).reduce((a, b) => a + b, 0) + (o.F || 0);
      return o;
    }).filter((o) => o.t > 0).sort((a, b) => b.t - a.t);
  }
  function kpis() {
    const B = visibles(), s = (f) => B.reduce((t, r) => t + (f(r) || 0), 0), k = (t, b, x) => `<div class="kpi"><small>${t}</small><b>${b}</b><div class="gr" style="font-size:12px">${x}</div></div>`, Q = (v) => 'Q' + n0(v);
    const ta = R.ant ? s((r) => r.q[R.ant.y]) : null, v = R.act ? s((r) => r.q[R.y0]) : 0, F = R.conF ? v + s((r) => r.resto * r.precio) : v;
    const sin = B.filter((r) => r.sinQQ && r.peso > 0), ps = sin.reduce((t, r) => t + (R.conF ? r.F * r.precio : r.q[R.y0] || 0), 0);
    const vt = ta && !sinBase() ? (porDia() ? F / R.dias / (ta / R.ant.hay) : F / ta) - 1 : null;
    return `<div class="kpis">${R.conF ? k('Forecast ' + R.y0, Q(F), `${pct(vt)} contra ${R.y0 - 1}`) : ''}${R.act ? k(R.conF ? 'Ya vendido' : 'Vendido ' + R.y0, sinBase() ? '—' : Q(v), R.conF ? `${R.act.hay} días, al ${dm(K.aF(R.W.corte))}` : `${pct(vt)} contra ${R.y0 - 1}`) : ''}${R.ant ? k('Vendido ' + (R.y0 - 1), Q(ta), `${R.ant.hay} días de venta`) : ''}${R.conF && B[0] && B[0].ar ? [['e', 'Despacho'], ['d', 'Bodega']].map(([z, t]) => k('Forecast ' + t, Q(s((r) => (R.act ? r.ar[z].q[R.y0] : 0) + r.ar[z].resto * r.ar[z].precio)), n1(s((r) => (r.sinQQ || r.otros ? 0 : r.ar[z].qq))) + ' QQ')).join('') : ''}${k('Días de venta', n0(R.dias), R.conF ? `${R.dF} por venir` : 'en el período')}${k(R.conF ? 'QQ que necesitas' : 'QQ equivalentes', sinBase() ? '—' : n1(s((r) => r.qq)), R.conF ? `entre ${n1(s((r) => r.qqMin))} y ${n1(s((r) => r.qqMax))}${R.act ? ' · del ' + dm(K.aF(R.fa)) + ' en adelante' : ''}` : 'de lo vendido')}</div>
      ${sin.length ? `<p class="sub" style="margin:0 0 10px"><span class="warn">Los QQ no incluyen ${sin.length} productos sin rendimiento</span> (${F ? Math.round((ps / F) * 100) : 0}% de la venta en quetzales): ${sin.slice(0, 8).map((r) => esc(r.m)).join(', ')}${sin.length > 8 ? '…' : ''}. Agrégalos en DB › Rendimientos y entran solos.</p>` : ''}`;
  }

  /* ---------- pantalla ---------- */
  const seg = (k, ops) => `<div class="seg" role="group">${ops.map(([v, t]) => `<button type="button" data-vs="${k}" data-v="${v}" class="${String(U[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const ATAJOS = [['mes', 'Este mes'], ['prox', 'Próximo mes'], ['psem', 'Próxima semana'], ['u4', 'Últimas 4 semanas'], ['p4', 'Próximas 4 semanas'], ['ytd', 'Año a la fecha']];
  function atajo(k) {
    const h = hoy(), c = P ? K.aF(vista('T').corte) : h;
    if (k === 'mes') return mes(0); if (k === 'prox') return mes(1);
    if (k === 'psem' && window.Forecast) return window.Forecast.semana(K.aF(K.aN(h) + 7));
    if (k === 'u4') return [K.aF(K.aN(c) - 27), c]; if (k === 'p4') return [K.aF(K.aN(h) + 1), K.aF(K.aN(h) + 28)];
    return [c.slice(0, 4) + '-01-01', c];
  }
  function pintar(el) {
    if (!P) {
      el.innerHTML = `<div class="card"><p class="sub" style="margin:0">${error ? '<span class="neg">' + esc(error) + '</span>' : 'Leyendo el historial de ventas desde 2021…'}</p></div>`;
      if (!cargando && !error) cargando = cargar().catch((e) => { error = e.message || String(e); }).finally(() => { cargando = null; window.Tendencias && window.Tendencias.pintar(); });
      return;
    }
    R = calcular({ area: U.area, desde: U.desde, hasta: U.hasta, aj: ajustesDe(U.desde, U.hasta) });
    el.innerHTML = `<div class="card">
      <div class="fila" style="gap:14px;align-items:flex-end">
        <label class="campo">Desde<input type="date" id="vtDesde" value="${U.desde}" style="width:150px"></label><label class="campo">Hasta<input type="date" id="vtHasta" value="${U.hasta}" style="width:150px"></label>
        <div class="chips">${ATAJOS.map(([k, t]) => { const [x, y] = atajo(k); return `<button type="button" class="btn sec mini" data-vat="${k}"${x === U.desde && y === U.hasta ? ' style="border-color:var(--rz-act-ind,#E5E7EB)"' : ''}>${t}</button>`; }).join('')}</div>
        ${window.Forecast ? `<div class="fila" style="gap:10px;margin-left:auto;flex-wrap:nowrap"><span class="gr" id="vtGuardado" style="font-size:12px">${esc(window.Forecast.estado(U.desde, U.hasta))}</span><button type="button" class="btn mini" id="vtFoto"${R.conF ? '' : ' disabled title="Este período ya cerró"'}>Guardar forecast</button></div>` : ''}</div>
      <div class="fila" style="gap:12px;margin-top:12px">${seg('area', AREAS)}${seg('med', [['u', 'Unidades'], ['q', 'Quetzales']])}${seg('prom', [['false', 'Total del período'], ['true', 'Promedio por día de venta']])}${seg('det', [['false', 'Clave madre'], ['true', 'Con presentaciones']]).replace(/<button /g, U.area === 'x' ? '<button disabled title="En esta vista se ve por clave madre" ' : '<button ')}<input class="tx" id="vtBusca" placeholder="Buscar: S19, 10HR3, pastel…" title="Puedes buscar varios separados por coma" value="${esc(U.q)}" style="width:210px"></div></div>
      ${barra()}${avisos()}${kpis()}
      <div class="card" id="vtCard"><div class="fila" style="justify-content:space-between;flex-wrap:nowrap"><div><h2>${esc(titulo())}${visibles() !== R.filas && visibles().length !== R.filas.length ? ` · ${visibles().length} productos` : ''}</h2><p class="sub">${U.med === 'q' ? 'En quetzales' : 'En unidades'}${U.prom ? ', promedio por día de venta' : ''}. Mismas fechas de cada año. ${R.conF ? 'El forecast suma lo ya vendido más lo que falta; el mínimo y el máximo salen de cuánto ha fallado este cálculo con cada producto.' : ''} Toca una clave para ver su gráfica.</p></div>
        <button type="button" class="btn sec mini ico" id="vtImg" title="Compartir como imagen" aria-label="Compartir la tabla como imagen">${ICO}</button></div>${tabla()}
        ${R.conF ? '<p class="sub" style="margin:10px 0 0">El total de mínimos y máximos supone que todos los productos fallan hacia el mismo lado. El ajuste % es por producto y sólo vale para este período; no cambia Control Producción. Los QQ son sólo de los días que faltan.</p>' : ''}</div>`;
  }
  const repinta = () => { guarda(); window.Tendencias.pintar(); };

  /* ---------- gráfica de una clave ---------- */
  function serieDe(r) {
    const s = U.med === 'q' ? 'q' : 'u', M = R.W.M[r.m][s], largo = R.b - R.a + 1, paso = largo <= 21 ? 1 : 7, nb = Math.ceil(largo / paso);
    const an = R.anios.map((x) => ({ y: x.y, p: Array.from({ length: nb }, (_, i) => { let t = 0, c = 0; for (let n = x.i + i * paso; n < Math.min(x.i + (i + 1) * paso, x.j + 1); n++) { const z = n - P.n0; if (x.corto || z < 0 || n > R.W.corte || !R.W.ok[z]) continue; t += M[z]; c++; } return c ? t / c : null; }) }));
    let fc = null;
    if (R.conF && r.diaF) fc = Array.from({ length: nb }, (_, i) => { let t = 0, c = 0; for (let n = R.a + i * paso; n < Math.min(R.a + (i + 1) * paso, R.b + 1); n++) if (r.diaF[n] != null) { t += r.diaF[n] * r.k * (s === 'q' ? r.precio : 1); c++; } return c ? t / c : null; });
    return { an, fc, paso, nb, et: (i) => dm(K.aF(R.a + i * paso)) };
  }
  /* Dibuja líneas: L = [{ n, col, op, w, p: valores, dash }]. */
  function trazar(L, S, alt, etq) {
    const Wd = 900, H = 300, IZ = 62, T = 16, B = 34, iw = Wd - IZ - 16, ih = H - T - B, gr = '#8B93A1', ln = 'rgba(139,147,161,.25)', Q = U.med === 'q' ? 'Q' : '';
    const max = Math.max(1, ...L.flatMap((l) => l.p)), e = Math.pow(10, Math.floor(Math.log10(max))), top = [1, 2, 2.5, 5, 10].map((k) => k * e).find((k) => k >= max) || max;
    const x = (i) => IZ + (S.nb === 1 ? iw / 2 : (i / (S.nb - 1)) * iw), y = (v) => T + ih - (v / top) * ih;
    const cam = (p) => { let d = '', on = false; p.forEach((v, i) => { if (v == null) { on = false; return; } d += (on ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); on = true; }); return d; };
    let g = ''; for (let k = 0; k <= 4; k++) { const v = (top * k) / 4; g += `<line x1="${IZ}" x2="${Wd - 16}" y1="${y(v)}" y2="${y(v)}" stroke="${ln}"/><text x="${IZ - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="${gr}">${v >= 10 || !v ? n0(v) : n1(v)}</text>`; }
    const cada = Math.ceil(S.nb / 10); for (let i = 0; i < S.nb; i += cada) g += `<text x="${x(i)}" y="${H - 12}" text-anchor="${i === S.nb - 1 && S.nb > 1 ? 'end' : 'middle'}" font-size="11" fill="${gr}">${S.et(i)}</text>`;
    L.forEach((l) => { g += `<path d="${cam(l.p)}" fill="none" stroke="${l.col}" stroke-width="${l.w}" opacity="${l.op}" stroke-linejoin="round"${l.dash ? ' stroke-dasharray="6 4"' : ''}/>`; });
    L.forEach((l) => l.p.forEach((v, i) => { if (v != null) g += `<circle cx="${x(i)}" cy="${y(v)}" r="${S.nb < 40 && l.w > 2 ? 3 : 1.5}" fill="${l.col}" opacity="${l.op}"/><circle cx="${x(i)}" cy="${y(v)}" r="9" fill="transparent"><title>${esc(l.n)} · ${S.paso === 1 ? '' : 'semana del '}${S.et(i)}: ${Q}${n0(v)} por día</title></circle>`; }));
    const u = L.filter((l) => !l.sinLey), ley = u.map((l) => `<span class="ley"><i style="background:${l.col};opacity:${l.op}"></i>${esc(l.n)}</span>`).join('') + (etq || '');
    return { svg: `<svg viewBox="0 0 ${Wd} ${H}" xmlns="http://www.w3.org/2000/svg" width="100%" role="img" aria-label="${esc(alt)}" font-family="Inter,Arial,sans-serif">${g}</svg>`, ley, paso: S.paso, leyenda: u.map((l) => [l.n, l.col, l.op]) };
  }
  function lineasAnio(an, fc) {
    const tx = getComputedStyle(document.documentElement).getPropertyValue('--rz-tx').trim() || '#F3F4F6', gr = '#8B93A1';
    return an.map((a) => ({ n: String(a.y), p: a.p, w: a.y >= R.y0 - 1 ? 2.5 : 1.5, col: a.y === R.y0 ? tx : a.y === R.y0 - 1 ? '#4C9BE8' : gr, op: a.y >= R.y0 - 1 ? 1 : 0.75 - (R.y0 - 2 - a.y) * 0.14 })).concat(fc ? [{ n: 'Forecast', p: fc, w: 2.5, col: '#F5B942', op: 1, dash: true }] : []);
  }
  function grafica(r) { const S = serieDe(r); return trazar(lineasAnio(S.an, S.fc), S, 'Venta por día de ' + r.m); }

  /* ---------- varios productos juntos ---------- */
  const COL = ['#3987E5', '#D95926', '#199E70', '#C98500', '#D55181', '#008300', '#9085E9', '#E66767'], MAXL = 8;
  const J = { modo: 'prod', anio: null, col: {} };
  /* Cada producto conserva su color aunque se quiten o agreguen otros. */
  function colores(ms) { Object.keys(J.col).forEach((m) => { if (!ms.includes(m)) delete J.col[m]; }); ms.forEach((m) => { if (J.col[m] == null) { const u = Object.values(J.col); J.col[m] = COL.findIndex((_, i) => !u.includes(i)); } }); return (m) => COL[J.col[m]]; }
  function abrirVarios() {
    let d = document.getElementById('dlgVt'); if (!d) { d = document.createElement('dialog'); d.id = 'dlgVt'; document.body.appendChild(d); d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); }); }
    J.anio = null;
    const pinta = () => {
      const E = elegidos(); if (!E.length) return d.close();
      const suma = J.modo === 'suma'; if (suma && U.med !== 'q') { U.med = 'q'; repinta(); }
      const q = U.med === 'q', an = R.anios.filter((x) => !x.corto), ops = [...new Set(an.map((x) => x.y).concat(R.conF ? [R.y0] : []))], Y = ops.includes(J.anio) ? J.anio : ops[ops.length - 1];
      const SS = E.map(serieDe), S = SS[0], mas = (A) => A.reduce((t, p) => t.map((v, i) => (p[i] == null ? v : (v || 0) + p[i])), Array(S.nb).fill(null)); let G;
      if (suma) G = trazar(lineasAnio(R.anios.map((x, k) => ({ y: x.y, p: mas(SS.map((z) => z.an[k].p)) })), R.conF ? mas(SS.map((z) => z.fc || Array(S.nb).fill(null))) : null), S, 'Venta sumada de los productos marcados');
      else {
        const L = [], C = colores(E.slice(0, MAXL).map((r) => r.m)); E.slice(0, MAXL).forEach((r, i) => { const z = SS[i], a = z.an.find((x) => x.y === Y); if (a && a.p.some((v) => v != null)) L.push({ n: nomCorto(r.m), p: a.p, w: 2.5, col: C(r.m), op: 1 }); if (Y === R.y0 && z.fc) L.push({ n: nomCorto(r.m), p: z.fc, w: 2.5, col: C(r.m), op: 1, dash: true, sinLey: L.some((l) => l.n === nomCorto(r.m)) }); });
        G = trazar(L, S, 'Venta por día de los productos marcados', Y === R.y0 && R.conF ? '<span class="gr" style="font-size:12px">Línea punteada: forecast</span>' : '');
      }
      const val = (r, x) => (q ? r.q : r.u)[x.y], F = (r) => (q ? (R.act ? r.q[R.y0] : 0) + r.resto * r.precio : r.F), tq = (f) => (q ? n0(E.reduce((t, r) => t + f(r), 0)) : '');
      const nota = E.length > MAXL && !suma ? `La gráfica muestra los ${MAXL} con más venta; la tabla los trae todos.` : !q && !suma ? 'Las unidades no se suman entre productos: usa quetzales o «Sumados».' : '';
      const seg2 = (k, o, v) => `<div class="seg">${o.map(([a, t]) => `<button type="button" data-${k}="${a}" class="${String(v) === String(a) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
      d.innerHTML = `<div class="fila" style="justify-content:space-between;flex-wrap:nowrap"><div><h2 style="margin:0;font-size:17px">${E.length} productos juntos</h2><p class="sub" style="margin:2px 0 0">${esc(etqArea())} · ${dm(U.desde)} al ${dm(U.hasta)}${suma ? '' : ' de ' + Y} · ${q ? 'quetzales' : 'unidades'} por día de venta${G.paso === 7 ? ', por semana' : ''}</p></div>
        <div class="fila" style="gap:8px;flex-wrap:nowrap"><button type="button" class="btn sec mini ico" data-gi title="Compartir como imagen" aria-label="Compartir la gráfica como imagen">${ICO}</button><button type="button" class="btn sec mini" data-gx>Cerrar</button></div></div>
        <div class="fila" style="gap:10px;margin:10px 0">${seg2('gj', [['prod', 'Uno por uno'], ['suma', 'Sumados']], J.modo)}${suma ? '' : seg2('gm', [['u', 'Unidades'], ['q', 'Quetzales']], U.med) + seg2('gy', ops.map((y) => [y, y === R.y0 && R.conF ? y + ' y forecast' : y]), Y)}</div>
        <div style="margin:0 0 4px">${G.ley}</div>${G.svg}<div style="overflow:auto;max-height:34vh;margin-top:8px"><table class="tb" data-rz-libre><thead><tr><th>Clave</th><th>Producto</th>${an.map((x) => `<th class="r">${x.y}${x.parcial ? ' al ' + dm(K.aF(R.W.corte)) : ''}</th>`).join('')}${R.conF ? `<th class="r">Forecast ${R.y0}</th><th class="r">QQ</th>` : ''}</tr></thead><tbody>${E.map((r) => `<tr><td><b>${esc(nomCorto(r.m))}</b></td><td class="gr">${r.otros ? 'Bolsas, cajas y otros' : esc(nombre(r.m))}</td>${an.map((x) => `<td class="r">${n0(val(r, x))}</td>`).join('')}${R.conF ? `<td class="r b">${n0(F(r))}</td><td class="r">${r.sinQQ || r.otros ? '—' : n1(r.qq)}</td>` : ''}</tr>`).join('')}<tr class="tot"><td>TOTAL</td><td></td>${an.map((x) => `<td class="r">${tq((r) => val(r, x))}</td>`).join('')}${R.conF ? `<td class="r">${tq(F)}</td><td class="r">${n1(E.reduce((t, r) => t + (r.qq || 0), 0))}</td>` : ''}</tr></tbody></table></div>${nota ? `<p class="sub" style="margin:8px 0 0">${nota}</p>` : ''}`;
      const on = (s2, f) => d.querySelectorAll(s2).forEach((b2) => { b2.onclick = () => f(b2); });
      on('[data-gx]', () => d.close()); on('[data-gj]', (b2) => { J.modo = b2.dataset.gj; pinta(); }); on('[data-gy]', (b2) => { J.anio = +b2.dataset.gy; pinta(); });
      on('[data-gm]', (b2) => { if (U.med === b2.dataset.gm) return; U.med = b2.dataset.gm; repinta(); pinta(); });
      on('[data-gi]', () => imgGrafica(d.querySelector('svg[role=img]'), `${suma ? E.slice(0, 8).map((r) => nomCorto(r.m)).join(' + ') + (E.length > 8 ? '…' : '') : E.length + ' productos'} · ${titulo()}`, `${suma ? 'Sumados' : Y}${!suma && Y === R.y0 && R.conF ? ' (punteado: forecast)' : ''} · ${q ? 'quetzales' : 'unidades'} por día de venta`, G.leyenda));
    };
    pinta(); d.showModal();
  }
  function abrir(m) {
    let d = document.getElementById('dlgVt'); if (!d) { d = document.createElement('dialog'); d.id = 'dlgVt'; document.body.appendChild(d); d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); }); }
    const pinta = () => {
      const r = R.filas.find((x) => x.m === m); if (!r) return d.close(); const G = grafica(r), q = U.med === 'q', nom = r.otros ? 'Bolsas, cajas y otros' : m, val = (x) => (q ? r.q : r.u)[x.y];
      const fl = R.anios.filter((x) => !x.corto).map((x) => [x.y + (x.parcial ? ' al ' + dm(K.aF(R.W.corte)) : ''), val(x), x.hay]); if (R.conF) { const F = q ? (R.act ? r.q[R.y0] : 0) + r.resto * r.precio : r.F; fl.push(['Forecast ' + R.y0, F, R.dias]); }
      d.innerHTML = `<div class="fila" style="justify-content:space-between;flex-wrap:nowrap"><div><h2 style="margin:0;font-size:17px">${esc(nom)} <span class="gr" style="font-weight:400">${r.otros ? '' : esc(nombre(m))}</span></h2><p class="sub" style="margin:2px 0 0">${esc(etqArea())} · ${dm(U.desde)} al ${dm(U.hasta)} · ${q ? 'quetzales' : 'unidades'} por día de venta${G.paso === 7 ? ', por semana' : ''}</p></div>
        <div class="fila" style="gap:8px;flex-wrap:nowrap"><div class="seg">${[['u', 'Unidades'], ['q', 'Quetzales']].map(([v, t]) => `<button type="button" data-gm="${v}" class="${U.med === v ? 'on' : ''}">${t}</button>`).join('')}</div><button type="button" class="btn sec mini ico" data-gi title="Compartir como imagen" aria-label="Compartir la gráfica como imagen">${ICO}</button><button type="button" class="btn sec mini" data-gx>Cerrar</button></div></div>
        <div style="margin:10px 0 4px">${G.ley}</div>${G.svg}<table class="tb" data-rz-libre style="margin-top:8px"><thead><tr><th>Año</th><th class="r">${q ? 'Quetzales' : 'Unidades'}</th><th class="r">Días de venta</th><th class="r">Promedio por día</th></tr></thead><tbody>${fl.map((f) => `<tr><td>${f[0]}</td><td class="r b">${n0(f[1])}</td><td class="r">${n0(f[2])}</td><td class="r">${f[1] / f[2] < 100 ? n1(f[1] / f[2]) : n0(f[1] / f[2])}</td></tr>`).join('')}</tbody></table>`;
      d.querySelector('[data-gx]').onclick = () => d.close(); d.querySelectorAll('[data-gm]').forEach((b) => { b.onclick = () => { if (U.med === b.dataset.gm) return; U.med = b.dataset.gm; repinta(); pinta(); }; });
      d.querySelector('[data-gi]').onclick = () => imgGrafica(d.querySelector('svg[role=img]'), `${nom} · ${titulo()}`, `${q ? 'Quetzales' : 'Unidades'} por día de venta`, G.leyenda);
    };
    pinta(); d.showModal();
  }

  /* ---------- compartir ---------- */
  async function compartir(cv, nom) {
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png')), file = new File([blob], nom.replace(/[\\/:*?"<>|·]/g, ' ').replace(/\s+/g, ' ').trim() + '.png', { type: 'image/png' });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: nom }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  async function imgGrafica(svg, tit, sub, ley) {
    const c = svg.cloneNode(true); c.setAttribute('width', 900); c.setAttribute('height', 300); const im = new Image(), u = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(c)], { type: 'image/svg+xml' }));
    await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = u; });
    const cv = document.createElement('canvas'), k = 2, g = cv.getContext('2d'); cv.width = 940 * k; cv.height = 400 * k; g.scale(k, k); const cs = getComputedStyle(document.documentElement); g.fillStyle = cs.getPropertyValue('--rz-card').trim() || '#16191E'; g.fillRect(0, 0, 940, 400);
    g.fillStyle = cs.getPropertyValue('--rz-tx').trim() || '#fff'; g.font = '600 17px Inter,Arial'; g.fillText(tit, 20, 30); g.fillStyle = '#8B93A1'; g.font = '12px Inter,Arial'; g.fillText(sub, 20, 50); let x = 20;
    ley.forEach(([t, col, o]) => { g.globalAlpha = o; g.fillStyle = col; g.fillRect(x, 64, 16, 4); g.globalAlpha = 1; g.fillStyle = '#8B93A1'; g.fillText(t, x + 22, 70); x += 34 + g.measureText(t).width; });
    g.drawImage(im, 20, 84, 900, 300); URL.revokeObjectURL(u); compartir(cv, tit);
  }
  function imgTabla(sel, tit, sub) {
    sel = sel || '#vtTabla'; tit = tit || titulo(); sub = sub || (U.med === 'q' ? 'Quetzales' : 'Unidades') + (U.prom ? ', promedio por día de venta' : '');
    const F = [...document.querySelectorAll(sel + ' tr')].map((tr) => [...tr.cells].filter((c) => !c.classList.contains('ck')).map((c) => { const i = c.querySelector('input'); return { t: i ? i.value + '%' : c.textContent.replace(/\s+/g, ' ').trim(), r: c.classList.contains('r'), h: c.tagName === 'TH', b: c.classList.contains('b') || !!c.querySelector('b') || tr.classList.contains('tot'), col: c.querySelector('.neg') ? '#B91C1C' : c.querySelector('.pos') ? '#15803D' : '#111', tot: tr.classList.contains('tot') }; }));
    const cuerpo = F.slice(1, -1), max = 60, L = [F[0], ...cuerpo.slice(0, max), F[F.length - 1]], cv = document.createElement('canvas'), g = cv.getContext('2d'), rh = 24, f = '12.5px Arial'; g.font = 'bold ' + f;
    const an = F[0].map((_, j) => Math.max(...L.map((r) => (r[j] ? g.measureText(r[j].t).width : 0))) + 18), W = an.reduce((a, b) => a + b, 0) + 28, H = 60 + L.length * rh + 26, k = 2; cv.width = W * k; cv.height = H * k; g.scale(k, k);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle'; g.fillStyle = '#111'; g.font = 'bold 16px Arial'; g.fillText(tit, 14, 22); g.fillStyle = '#666'; g.font = '12px Arial'; g.fillText(sub + (cuerpo.length > max ? ` · los ${max} productos con más venta` : ''), 14, 42);
    L.forEach((r, i) => { const y = 60 + i * rh; g.fillStyle = r[0].h ? '#1F2937' : r[0].tot ? '#E5E7EB' : i % 2 ? '#fff' : '#F3F4F6'; g.fillRect(14, y, W - 28, rh); let x = 14; r.forEach((c, j) => { g.font = (c.h || c.b ? 'bold ' : '') + f; g.fillStyle = c.h ? '#fff' : c.col; g.textAlign = c.r ? 'right' : 'left'; g.fillText(c.t, c.r ? x + an[j] - 9 : x + 9, y + rh / 2); x += an[j]; }); });
    compartir(cv, tit);
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', (e) => {
    const q = (s) => e.target.closest && e.target.closest('#t-ventas ' + s); let b;
    if ((b = q('[data-vs]'))) { const k = b.dataset.vs, v = b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v; if (U[k] === v) return; U[k] = v; repinta(); }
    else if ((b = q('[data-vat]'))) { [U.desde, U.hasta] = atajo(b.dataset.vat); repinta(); }
    else if ((b = q('[data-vg]'))) { e.preventDefault(); abrir(b.dataset.vg); }
    else if (q('#vtImg')) imgTabla();
    else if ((b = q('#vtFoto'))) { b.disabled = true; window.Forecast.guardar(U.desde, U.hasta, 'man').then((m) => window.Tendencias.toast(m)).catch((x) => window.Tendencias.toast('No se pudo guardar: ' + (x.message || x))).finally(repinta); }
    else if ((b = q('[data-vq]'))) { U.sel = U.sel.filter((m) => m !== b.dataset.vq); if (!U.sel.length) U.solo = false; repinta(); }
    else if (q('#vtSolo')) { U.solo = !U.solo; repinta(); }
    else if (q('#vtJuntos')) abrirVarios();
    else if (q('#vtLimpia')) { U.sel = []; U.solo = false; repinta(); }
  });
  document.addEventListener('change', (e) => {
    const t = e.target; if (!t.closest || !t.closest('#t-ventas')) return;
    if (t.dataset.vm) { U.sel = t.checked ? U.sel.concat(t.dataset.vm) : U.sel.filter((m) => m !== t.dataset.vm); if (!U.sel.length) U.solo = false; repinta(); }
    else if (t.id === 'vtTodas') { const L = filtradas().map((r) => r.m); U.sel = t.checked ? [...new Set(U.sel.concat(L))] : U.sel.filter((m) => !L.includes(m)); if (!U.sel.length) U.solo = false; repinta(); }
    else if (t.id === 'vtDesde' || t.id === 'vtHasta') {
      if (!t.value) return; U[t.id === 'vtDesde' ? 'desde' : 'hasta'] = t.value;
      if (U.desde > U.hasta) { if (t.id === 'vtDesde') U.hasta = U.desde; else U.desde = U.hasta; }
      if (K.aN(U.hasta) - K.aN(U.desde) > 365) { if (t.id === 'vtDesde') U.hasta = K.aF(K.aN(U.desde) + 365); else U.desde = K.aF(K.aN(U.hasta) - 365); }
      repinta();
    } else if (t.dataset.aj) { const v = Math.max(-100, Math.min(300, parseFloat(String(t.value).replace(',', '.')) || 0)); ponAjuste(t.dataset.aj, v); repinta(); }
  });
  let tb = null;
  document.addEventListener('input', (e) => { if (e.target.id === 'vtBusca') { U.q = e.target.value; clearTimeout(tb); tb = setTimeout(repinta, 250); } });
  /* Cambió el rendimiento o entró un crudo nuevo: se vuelve a calcular. */
  const de0 = () => { P = null; error = ''; if (!document.querySelector('#t-ventas').classList.contains('oculto')) window.Tendencias.pintar(); };
  window.addEventListener('rz-rend-cambio', de0);
  window.addEventListener('storage', (e) => { if (e.key === 'rz.rendimientos' || e.key === 'rz.ventas.cambio') de0(); });
  /* Para Forecast (fotos y precisión): mismos datos y mismo cálculo. */
  async function listo() { if (P) return; if (!cargando) cargando = cargar().catch((e) => { error = e.message || String(e); }).finally(() => { cargando = null; }); await cargando; if (!P) throw new Error(error || 'Sin historial de ventas'); }
  function qqDe(m, u) { const pq = K.piezasQQ(fila(m)), pz = P.G[m] ? P.G[m].pz : 1; return pq ? Math.ceil(((u * pz) / pq) * 2 - 1e-9) / 2 : null; }
  window.VentasVista = { pintar, _calc: () => R, listo, calcular, ajustesDe, qqDe, nombre: (m) => nombre(m), corte: () => vista('T').corte, dias: (a, b) => K.diasDe(vista('T'), a, b), mes, imgTabla, TEMP, hoy, ICO };
})();
