/* Tendencias › Forecast guardado y su precisión.
   - Foto: el forecast de un período tal como se veía antes de empezar. Se guarda sola el último día del mes (el mes
     siguiente) y cada viernes (la semana de sábado a viernes que sigue), y con el botón «Guardar forecast». Si ese día
     no se abrió el Centro, se guarda al abrirlo, usando sólo las ventas hasta el día anterior al período.
   - Precisión: cuando ya están los cierres, foto contra lo vendido, por producto. Los períodos sin foto se recalculan
     como se habrían visto ese día.
   - Sugerencias: 3 meses seguidos al mismo lado y 15% o más → la mitad de la diferencia. Sólo se aplica si se aprueba,
     y sólo al mes que sigue: corregir de más empeora (probado con 2024–2026).
   Documento 'forecast' en la nube de Pedidos, copia en localStorage 'rz.forecast'. No toca Control Producción. */
(function () {
  'use strict';
  const K = window.VentasCalc, KEY = 'rz.forecast', API = 'https://pedidospana.vercel.app/api/sync?doc=forecast';
  const vv = () => window.VentasVista;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = (v) => (v == null || !isFinite(v) ? '—' : (Math.round(v) || 0).toLocaleString('en-US')), n1 = (v) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const pc = (v) => (v == null || !isFinite(v) ? '—' : (v > 0.0049 ? '+' : '') + (Math.round(v * 100) || 0) + '%');
  const dm = (f) => window.RZFmt.dm(f), larga = (f) => window.RZFmt.larga(f), clave = () => { try { return localStorage.getItem('pedpana.clave') || ''; } catch (_) { return ''; } };
  const MES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

  /* ---------- períodos ---------- */
  const mesDe = (f) => { const y = +f.slice(0, 4), m = +f.slice(5, 7), s = m === 12 ? y + 1 + '-01-01' : y + '-' + String(m + 1).padStart(2, '0') + '-01'; return [f.slice(0, 7) + '-01', K.aF(K.aN(s) - 1)]; };
  /** Semana de sábado a viernes, la misma del crudo semanal. */
  const semana = (f) => { const n = K.aN(f), a = n - ((K.dow(n) + 1) % 7); return [K.aF(a), K.aF(a + 6)]; };
  const tipoDe = (a, b) => { const m = mesDe(a), s = semana(a); return m[0] === a && m[1] === b ? 'mes' : s[0] === a && s[1] === b ? 'sem' : 'otro'; };
  const nomPer = (a, b) => (tipoDe(a, b) === 'mes' ? MES[+a.slice(5, 7) - 1] + ' ' + a.slice(0, 4) : dm(a) + ' al ' + larga(b));

  /* ---------- guardado y nube ---------- */
  const vacio = () => ({ v: 1, actualizado: '', fotos: {}, aprob: {} });
  const leer = () => { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.fotos) return { ...vacio(), ...d }; } catch (_) {} return vacio(); };
  let D = leer(), nube = clave() ? 'pendiente' : 'sin-clave';
  const local = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (_) {} };
  /** Junta dos documentos sin perder nada: por período, una automática (la de más ventas) y hasta 3 guardadas a mano. */
  function juntar(A, B) {
    const o = vacio(); o.actualizado = A.actualizado > B.actualizado ? A.actualizado : B.actualizado;
    [...new Set([...Object.keys(A.fotos), ...Object.keys(B.fotos)])].sort().forEach((k) => {
      const v = {}; [...(A.fotos[k] || []), ...(B.fotos[k] || [])].forEach((x) => { v[x.tipo + x.t] = x; });
      const L = Object.values(v).sort((x, y) => (x.t < y.t ? -1 : 1)), au = L.filter((x) => x.tipo === 'auto').sort((x, y) => (x.corte < y.corte ? 1 : x.corte > y.corte ? -1 : x.t < y.t ? -1 : 1))[0];
      o.fotos[k] = [...(au ? [au] : []), ...L.filter((x) => x.tipo !== 'auto').slice(-3)];
    });
    [A, B].forEach((X) => Object.entries(X.aprob || {}).forEach(([m, c]) => { const z = (o.aprob[m] = o.aprob[m] || {}); Object.entries(c).forEach(([q, w]) => { if (!z[q] || z[q].t < w.t) z[q] = w; }); }));
    const viejo = K.aF(K.aN(vv().hoy()) - 1100); Object.keys(o.fotos).forEach((k) => { if (k.slice(0, 10) < viejo) delete o.fotos[k]; });
    return o;
  }
  const mismo = (A, B) => JSON.stringify([A.fotos, A.aprob]) === JSON.stringify([B.fotos, B.aprob]);
  async function pedir(op) { const r = await fetch(API, { cache: 'no-store', ...op, headers: { 'Content-Type': 'application/json', 'X-Pedidos-Key': clave() } }), j = await r.json().catch(() => ({})); return { r, j }; }
  async function bajar() {
    if (!clave()) { nube = 'sin-clave'; return; }
    try { const { r, j } = await pedir({}); if (!r.ok) throw new Error(j.error || r.status); const rem = j.data && j.data.fotos ? { ...vacio(), ...j.data } : vacio(); D = juntar(leer(), rem); local(); nube = 'ok'; if (!mismo(D, rem) && (Object.keys(D.fotos).length || Object.keys(D.aprob).length)) await subir(); } catch (_) { nube = 'error'; }
  }
  async function subir() {
    if (!clave()) { nube = 'sin-clave'; return false; }
    for (let i = 0; i < 3; i++) {
      D.actualizado = new Date().toISOString(); local();
      try { const { r, j } = await pedir({ method: 'POST', body: JSON.stringify({ doc: D }) }); if (r.ok) { nube = 'ok'; return true; } if (r.status !== 409 || !j.data) break; D = juntar(D, { ...vacio(), ...j.data }); local(); } catch (_) { break; }
    }
    nube = 'error'; return false;
  }

  /* ---------- fotos ---------- */
  const r1 = (v) => Math.round((v || 0) * 10) / 10;
  /** Resumen de un cálculo: { m: [unidades despacho, unidades bodega, Q despacho, Q bodega, mínimo, máximo, ajuste %, factor del ajuste sobre todo el período] } */
  function resumir(R) {
    const o = {}; R.filas.forEach((r) => {
      if (r.otros || !r.ar) return; const v = (z, k) => (R.act ? r.ar[z][k][R.y0] || 0 : 0), F = (z) => v(z, 'u') + r.ar[z].resto, Q = (z) => v(z, 'q') + r.ar[z].resto * r.ar[z].precio;
      if (!(r.F > 0)) return; const base = r.k ? r.F - r.resto + r.resto / r.k : r.F; o[r.m] = [r1(F('e')), r1(F('d')), Math.round(Q('e')), Math.round(Q('d')), Math.round(r.min), Math.round(r.max), r.aj || 0, Math.round((r.F / (base || r.F)) * 1e4) / 1e4];
    }); return o;
  }
  /** Guarda la foto de un período. tope: último día de ventas que puede usar. */
  async function tomar(desde, hasta, tipo, tope) {
    await vv().listo(); const R = vv().calcular({ area: 'T', desde, hasta, aj: vv().ajustesDe(desde, hasta), corte: tope });
    if (!R.conF) throw new Error('Ese período ya cerró.');
    const p = resumir(R); if (!Object.keys(p).length) throw new Error('Faltan ventas para calcular el forecast.');
    const f = { t: new Date().toISOString(), tipo, corte: K.aF(R.W.corte), p }, k = desde + '|' + hasta;
    const L = (D.fotos[k] || []).slice(); D.fotos[k] = tipo === 'auto' ? [f, ...L.filter((x) => x.tipo !== 'auto')] : [...L.filter((x) => x.tipo === 'auto'), ...L.filter((x) => x.tipo !== 'auto').concat(f).slice(-3)];
    local(); mem = {}; return f;
  }
  async function guardar(desde, hasta) { await bajar(); await tomar(desde, hasta, 'man'); const ok = await subir(); return 'Forecast de ' + nomPer(desde, hasta) + ' guardado' + (ok ? '.' : ' en este equipo; se sube a la nube cuando haya conexión.'); }
  /** Fotos que tocan hoy: el mes y la semana en curso si faltan, y los siguientes en su último día. */
  function tocan(h) {
    const o = [], m = mesDe(h), s = semana(h), ayer = (f) => K.aF(K.aN(f) - 1), man = (f) => K.aF(K.aN(f) + 1);
    o.push(m, s); if (h === m[1]) o.push(mesDe(man(h))); if (h === s[1]) o.push(semana(man(h)));
    return o.map(([a, b]) => ({ a, b, k: a + '|' + b, tope: ayer(a), antes: h < a }));
  }
  const leFalta = (x, corte) => { const au = (D.fotos[x.k] || []).find((f) => f.tipo === 'auto'); return !au || (x.antes && corte && K.aN(au.corte) < Math.min(corte, K.aN(x.tope))); };
  let enCurso = null;
  function auto() { return enCurso || (enCurso = (async () => { try {
    await bajar(); const h = vv().hoy(); await vv().listo(); const c = vv().corte(), L = tocan(h).filter((x) => leFalta(x, c)); let n = 0;
    for (const x of L) { try { await tomar(x.a, x.b, 'auto', K.aN(x.tope)); n++; } catch (_) {} }
    if (n) await subir(); if (n) refrescar(); return n;
  } finally { enCurso = null; } })()); }
  const refrescar = () => { mem = {}; if (window.Tendencias) { const p = document.querySelector('#t-prec'), v = document.querySelector('#vtGuardado'); if (p && !p.classList.contains('oculto')) window.Tendencias.pintar(); if (v) v.textContent = estado(...(v.dataset.k ? v.dataset.k.split('|') : ult)); } };
  let ult = ['', ''];
  function estado(a, b) { ult = [a, b]; const L = D.fotos[a + '|' + b] || [], x = L.slice().sort((p, q) => (p.t < q.t ? 1 : -1))[0]; return x ? 'Guardado ' + window.RZFmt.hora(x.t) : 'Sin guardar'; }
  /** Foto con la que se compara: la última guardada antes de empezar; si no hay, la automática. */
  function foto(k) { const L = D.fotos[k] || [], a = k.slice(0, 10), antes = L.filter((x) => diaLocal(x.t) < a).sort((x, y) => (x.t < y.t ? 1 : -1)); return antes[0] || L.find((x) => x.tipo === 'auto') || L[L.length - 1] || null; }
  const diaLocal = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  /* ---------- comparar ---------- */
  let mem = {};
  /** Forecast (foto o recalculado) contra lo vendido. completo: calcula también mínimo y máximo de los recalculados. */
  function comparar(a, b, completo) {
    const k = a + '|' + b, id = k + (completo ? '+' : ''); if (mem[id]) return mem[id]; if (mem[k + '+']) return mem[k + '+'];
    const V = vv(), na = K.aN(a), nb = K.aN(b), c = V.corte(), d = V.dias(na, nb), f = foto(k); let falta = d.faltan.slice(); for (let n = Math.max(na, c + 1); n <= nb; n++) if (!K.cerrado(n)) falta.push(n);
    if (nb < c && falta.length === 1) falta = []; // un solo día sin venta y ya hay cierres posteriores: fue feriado, no un cierre pendiente
    const o = { k, a, b, foto: f, cerrado: !falta.length, falta, hay: d.hay, re: !f, filas: [] };
    let p = f && f.p; if (!p) { if (na - 1 > c) return (mem[id] = o); const R = V.calcular({ area: 'T', desde: a, hasta: b, corte: na - 1, sinErr: !completo }); if (!R.conF) return (mem[id] = o); p = resumir(R); }
    o.p = p; if (!o.cerrado) return (mem[id] = o);
    const X = V.calcular({ area: 'T', desde: a, hasta: b, sinErr: true }), y = X.y0, real = {}; X.filas.forEach((r) => { if (!r.otros) real[r.m] = r; });
    o.filas = [...new Set([...Object.keys(p), ...Object.keys(real)])].map((m) => {
      const q = p[m] || [0, 0, 0, 0, 0, 0, 0, 1], r = real[m], ar = r ? r.ar : null, g = (z, s) => (ar ? ar[z][s][y] || 0 : 0);
      return { m, fu: { e: q[0], d: q[1], T: q[0] + q[1] }, fq: { e: q[2], d: q[3], T: q[2] + q[3] }, ru: { e: g('e', 'u'), d: g('d', 'u'), T: g('e', 'u') + g('d', 'u') }, rq: { e: g('e', 'q'), d: g('d', 'q'), T: g('e', 'q') + g('d', 'q') }, min: q[4], max: q[5], aj: q[6], k: q[7] || 1 };
    }).filter((r) => r.fu.T > 0 || r.ru.T > 0);
    const tot = o.filas.reduce((t, r) => t + r.rq.T, 0); let ac = 0; o.filas.sort((x, z) => z.rq.T - x.rq.T).forEach((r) => { r.imp = ac < tot * 0.95; ac += r.rq.T; });
    return (mem[id] = o);
  }
  const difer = (r, ar) => (r.fu[ar] > 0 ? r.ru[ar] / r.fu[ar] - 1 : null);
  function resumen(C, ar) {
    const s = (f) => C.filas.reduce((t, r) => t + (f(r) || 0), 0), fq = s((r) => r.fq[ar]), rq = s((r) => r.rq[ar]);
    const err = s((r) => { const p = r.ru[ar] > 0 ? r.rq[ar] / r.ru[ar] : r.fu[ar] > 0 ? r.fq[ar] / r.fu[ar] : 0; return Math.abs(r.fu[ar] - r.ru[ar]) * p; });
    const L = C.filas.filter((r) => avisa(r, ar)), ran = C.filas.filter((r) => r.max > 0 && r.imp);
    return { fq, rq, dif: fq ? rq / fq - 1 : null, err: rq ? err / rq : null, qf: s((r) => vv().qqDe(r.m, r.fu[ar])), qr: s((r) => vv().qqDe(r.m, r.ru[ar])), avisos: L.length, dentro: ran.filter((r) => r.ru.T >= r.min && r.ru.T <= r.max).length, ran: ran.length };
  }
  const avisa = (r, ar) => { const d = difer(r, ar); return r.imp && d != null && Math.abs(d) * 100 >= S.lim; };

  /* ---------- sugerencias ---------- */
  const med = K.mediana, tope = (v, a, b) => Math.min(b, Math.max(a, v));
  const mesMas = (ym, d) => { let y = +ym.slice(0, 4), m = +ym.slice(5, 7) + d; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return y + '-' + String(m).padStart(2, '0'); };
  const cerrados = (n) => { const o = []; let ym = K.aF(vv().corte()).slice(0, 7); for (let i = 0; i < n + 8 && o.length < n; i++, ym = mesMas(ym, -1)) { const C = comparar(...mesDe(ym + '-01')); if (C.cerrado && C.filas.length) o.push(C); } return o; }; // el más nuevo primero
  /* Diferencia contra el forecast sin el ajuste %, para no sugerir sobre lo ya ajustado. */
  const limpia = (C, m) => { const r = C && C.filas.find((x) => x.m === m); return r && r.fu.T > 0 ? r.ru.T / (r.fu.T / r.k) - 1 : null; };
  function regla(ds) { if (ds.length < 3 || ds.some((d) => d == null)) return 0; const x = med(ds); return ds.every((d) => d * x > 0) && Math.abs(x) >= S.lim / 100 ? Math.round(tope(x / 2, -0.4, 0.5) * 100) : 0; }
  /** Sugerencias para el mes que sigue al último cerrado, con la prueba de qué habría pasado en los 12 meses anteriores. */
  function sugerencias() {
    if (mem._sug) return mem._sug; const Cs = cerrados(16); if (Cs.length < 4) return (mem._sug = { para: '', L: [] });
    const h = vv().hoy().slice(0, 7), sig = mesMas(Cs[0].a.slice(0, 7), 1), para = sig > h ? sig : vv().hoy().slice(8) > '15' || sig < h ? mesMas(h, 1) : h, L = [];
    Cs[0].filas.filter((r) => r.imp && !vv().TEMP.has(r.m)).forEach((r) => {
      const ds = Cs.map((C) => limpia(C, r.m)), p = regla(ds.slice(0, 3)); if (!p) return;
      let sin = 0, con = 0, n = 0; for (let i = 0; i + 3 < Math.min(ds.length, 15); i++) { const q = regla(ds.slice(i + 1, i + 4)); if (!q || ds[i] == null) continue; n++; const R = 1 + ds[i]; sin += Math.abs(1 / R - 1); con += Math.abs((1 + q / 100) / R - 1); }
      let c = 3; while (c < ds.length && ds[c] != null && ds[c] * p > 0) c++;
      L.push({ m: r.m, p, ds: ds.slice(0, 3), meses: Cs.slice(0, 3).map((C) => C.a), seguidos: c, sin: n ? sin / n : null, con: n ? con / n : null, n });
    });
    return (mem._sug = { para, L });
  }
  /** Ajustes aprobados del mes en que empieza el período. */
  function aprobados(desde) { const o = {}; Object.entries(D.aprob[String(desde).slice(0, 7)] || {}).forEach(([m, x]) => { if (x.p) o[m] = x.p; }); return o; }
  async function decidir(ym, m, p, no) { (D.aprob[ym] = D.aprob[ym] || {})[m] = { p: p || 0, t: new Date().toISOString(), ...(no ? { no: 1 } : {}) }; local(); window.Tendencias.pintar(); await bajar(); await subir(); }

  /* ---------- pantalla ---------- */
  const S = Object.assign({ tipo: 'mes', area: 'T', med: 'u', lim: 15, solo: false, k: '' }, (() => { try { return JSON.parse(localStorage.getItem('td.fcprec') || '{}'); } catch (_) { return {}; } })());
  const guardaS = () => { try { localStorage.setItem('td.fcprec', JSON.stringify(S)); } catch (_) {} };
  const seg = (k, ops) => `<div class="seg" role="group">${ops.map(([v, t]) => `<button type="button" data-fs="${k}" data-v="${v}" class="${String(S[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  function periodos() {
    const h = vv().hoy(), o = [];
    if (S.tipo === 'mes') { let ym = h.slice(0, 7); const s = mesDe(mesMas(ym, 1) + '-01'); if (D.fotos[s.join('|')]) o.push(s); for (let i = 0; i < 13; i++, ym = mesMas(ym, -1)) o.push(mesDe(ym + '-01')); }
    else if (S.tipo === 'sem') { const n = K.aN(semana(h)[0]), s = semana(K.aF(n + 7)); if (D.fotos[s.join('|')]) o.push(s); for (let i = 0; i < 13; i++) o.push(semana(K.aF(n - 7 * i))); }
    else Object.keys(D.fotos).map((k) => k.split('|')).filter(([a, b]) => tipoDe(a, b) === 'otro').sort((x, y) => (x[0] < y[0] ? 1 : -1)).slice(0, 14).forEach((x) => o.push(x));
    return o;
  }
  const rangos = (f) => K.lista(f).map(([x, y]) => (x === y ? dm(x) : dm(x) + ' al ' + dm(y))).join(', ');
  const origen = (C) => (!C.foto ? '<span class="pill" title="No había foto: se recalculó con las ventas hasta el día anterior">Recalculado</span>' : `<span class="pill g" title="${esc((C.foto.tipo === 'auto' ? 'Automático' : 'Guardado a mano') + ', ' + window.RZFmt.hora(C.foto.t) + ', con ventas al ' + larga(C.foto.corte))}">Guardado</span>`);
  function tarjSug() {
    const { para, L } = sugerencias(), ap = D.aprob[para] || {}, viv = L.filter((x) => !(ap[x.m] && ap[x.m].no)), si = Object.entries(ap).filter(([m, x]) => x.p && !L.some((z) => z.m === m)); if (!para) return '';
    const fila = (x) => { const a = ap[x.m] && ap[x.m].p, ayuda = x.con != null && x.con < x.sin * 0.98;
      const pru = x.n ? `Aplicando esta regla en ${x.n} ${x.n === 1 ? 'mes anterior' : 'meses anteriores'}, el error habría pasado de ${Math.round(x.sin * 100)}% a ${Math.round(x.con * 100)}%: <b class="${ayuda ? 'pos' : 'warn'}">${ayuda ? 'habría ayudado' : 'no habría ayudado'}</b>.` : '<span class="warn">Es la primera vez que pasa: no hay meses anteriores para probarla.</span>';
      return `<div class="sug"><div><b>${esc(x.m)}</b> <span class="gr">${esc(vv().nombre(x.m))}</span></div><div>Lleva ${x.seguidos} meses vendiendo ${x.p < 0 ? 'menos' : 'más'} que el forecast (${x.ds.map((d, i) => MES[+x.meses[i].slice(5, 7) - 1] + ' ' + pc(d)).reverse().join(', ')}). Sugerido <b>${x.p > 0 ? '+' : ''}${x.p}%</b>. ${pru}</div><div class="fila" style="gap:8px;flex-wrap:nowrap">${a ? `<span class="pill g">Aprobado ${a > 0 ? '+' : ''}${a}%</span><button type="button" class="btn sec mini" data-fq="${esc(x.m)}">Quitar</button>` : `<button type="button" class="btn mini" data-fa="${esc(x.m)}" data-p="${x.p}">Aprobar</button><button type="button" class="btn sec mini" data-fn="${esc(x.m)}">Descartar</button>`}</div></div>`; };
    const desc = L.length - viv.length;
    return `<div class="card" id="fcSug" data-para="${para}"><h2>Sugerencias para ${nomPer(...mesDe(para + '-01'))}</h2><p class="sub">Productos con 3 meses seguidos fallando hacia el mismo lado, ${S.lim}% o más. Se sugiere la mitad de la diferencia. Si la apruebas, entra como Ajuste % en Ventas sólo para ese mes y sus semanas.</p>${viv.length ? viv.map(fila).join('') : `<p class="gr" style="margin:6px 0 0">No hay sugerencias${desc ? ' pendientes' : ''}: ningún producto importante falló ${S.lim}% o más, 3 meses seguidos hacia el mismo lado.</p>`}${si.map(([m, x]) => `<div class="sug"><div><b>${esc(m)}</b> <span class="gr">${esc(vv().nombre(m))}</span></div><div>Ajuste aprobado para este mes.</div><div class="fila" style="gap:8px;flex-wrap:nowrap"><span class="pill g">Aprobado ${x.p > 0 ? '+' : ''}${x.p}%</span><button type="button" class="btn sec mini" data-fq="${esc(m)}">Quitar</button></div></div>`).join('')}${desc ? `<p class="sub" style="margin:10px 0 0">${desc} ${desc === 1 ? 'descartada' : 'descartadas'}. <button type="button" class="btn ghost mini" data-fr>Ver de nuevo</button></p>` : ''}</div>`;
  }
  const cl = (v) => (v == null ? '' : Math.abs(v) * 100 >= S.lim ? 'neg' : '');
  function historial(P) {
    const f = P.map((C) => { const z = C.cerrado && C.filas.length ? resumen(C, S.area) : null, nom = nomPer(C.a, C.b);
      if (!z) { const pf = C.p ? Object.values(C.p).reduce((t, q) => t + (S.area === 'e' ? q[2] : S.area === 'd' ? q[3] : q[2] + q[3]), 0) : null; return `<tr data-fk="${C.k}" class="${C.k === S.k ? 'sel' : ''}"><td class="b">${nom}</td><td>${C.p ? origen(C) : ''}</td><td class="r">${n0(pf)}</td><td class="gr" colspan="6">${C.a > vv().hoy() ? 'Todavía no empieza' : 'Faltan cierres: ' + rangos(C.falta)}</td></tr>`; }
      return `<tr data-fk="${C.k}" class="${C.k === S.k ? 'sel' : ''}"><td class="b">${nom}</td><td>${origen(C)}</td><td class="r">${n0(z.fq)}</td><td class="r b">${n0(z.rq)}</td><td class="r ${cl(z.dif)}">${pc(z.dif)}</td><td class="r">${n1(z.err * 100)}%</td><td class="r">${n1(z.qf)}</td><td class="r">${n1(z.qr)}</td><td class="r">${z.avisos || ''}</td></tr>`; }).join('');
    return `<div class="card"><h2>${S.tipo === 'mes' ? 'Mes por mes' : S.tipo === 'sem' ? 'Semana por semana' : 'Otros períodos guardados'}</h2><p class="sub">Forecast contra lo vendido, en quetzales. Toca un período para ver sus productos abajo. «Error por producto» suma lo que falló cada producto, sin que uno compense a otro.</p><div class="tbox" style="max-height:none"><table class="tb" id="fcHist"><thead><tr><th>Período</th><th>Forecast</th><th class="r">Q forecast</th><th class="r">Q vendido</th><th class="r">Dif. %</th><th class="r">Error por producto</th><th class="r">QQ forecast</th><th class="r">QQ vendido</th><th class="r">Avisos</th></tr></thead><tbody>${f || '<tr><td colspan="9" class="gr">Aún no hay otros períodos. Se guardan con el botón «Guardar forecast» en Ventas.</td></tr>'}</tbody></table></div></div>`;
  }
  const tit = (C) => `Forecast contra venta · ${nomPer(C.a, C.b)} · ${S.area === 'T' ? 'Total' : S.area === 'e' ? 'Despacho' : 'Bodega'}`;
  function detalle(C) {
    if (!C) return ''; const f = C.foto, de = f ? `${f.tipo === 'auto' ? 'Guardado solo' : 'Guardado a mano'} el ${window.RZFmt.hora(f.t)}, con ventas al ${larga(f.corte)}${diaLocal(f.t) >= C.a ? ' (después de empezar el período)' : ''}` : 'Recalculado como se habría visto el día anterior a empezar, sin ajustes a mano';
    if (!C.cerrado) return `<div class="card"><h2>${esc(tit(C))}</h2><p class="sub" style="margin:0">${C.p ? de + '. ' : ''}La comparación sale cuando estén todos los cierres. ${C.a > vv().hoy() ? '' : 'Faltan: ' + rangos(C.falta) + '.'}</p></div>`;
    if (!C.filas.length) return `<div class="card"><h2>${esc(tit(C))}</h2><p class="sub" style="margin:0">No hay ventas suficientes para comparar.</p></div>`;
    const ar = S.area, z = resumen(C, ar), q = S.med === 'q', T = ar === 'T', L = C.filas.filter((r) => (r.fu[ar] > 0 || r.ru[ar] > 0) && (!S.solo || avisa(r, ar))), kp = (t, b, x) => `<div class="kpi"><small>${t}</small><b>${b}</b><div class="gr" style="font-size:12px">${x}</div></div>`, hayAj = T && C.filas.some((r) => r.aj);
    const cuerpo = L.map((r) => { const F = (q ? r.fq : r.fu)[ar], X = (q ? r.rq : r.ru)[ar], d = difer(r, ar), a = vv().qqDe(r.m, r.fu[ar]), b = vv().qqDe(r.m, r.ru[ar]), ran = !(r.max > 0) ? '' : r.ru.T > r.max ? '<span class="warn">Arriba</span>' : r.ru.T < r.min ? '<span class="warn">Abajo</span>' : 'Dentro', ay = r.aj ? (Math.abs(r.fu.T - r.ru.T) <= Math.abs(r.fu.T / r.k - r.ru.T) ? '<span class="pos">ayudó</span>' : '<span class="neg">no ayudó</span>') : '';
      return `<tr><td><b>${esc(r.m)}</b></td><td class="gr">${esc(vv().nombre(r.m))}</td><td class="r">${n0(F)}</td><td class="r b">${n0(X)}</td><td class="r">${n0(X - F)}</td><td class="r">${avisa(r, ar) ? `<span class="neg"><b>${pc(d)}</b></span>` : pc(d)}</td>${T ? `<td>${ran}</td>` : ''}${hayAj ? `<td class="r">${r.aj ? (r.aj > 0 ? '+' : '') + r.aj + '% ' + ay : ''}</td>` : ''}<td class="r">${n1(a)}</td><td class="r">${n1(b)}</td><td class="r">${a == null ? '—' : n1(b - a)}</td></tr>`; }).join('');
    const s = (g) => L.reduce((t, r) => t + (g(r) || 0), 0), tf = s((r) => r.fq[ar]), tr = s((r) => r.rq[ar]), qa = s((r) => vv().qqDe(r.m, r.fu[ar])), qb = s((r) => vv().qqDe(r.m, r.ru[ar]));
    return `<div class="kpis">${kp('Q forecast', 'Q' + n0(z.fq), nomPer(C.a, C.b))}${kp('Q vendido', 'Q' + n0(z.rq), `${pc(z.dif)} contra el forecast`)}${kp('Error por producto', n1(z.err * 100) + '%', 'promedio según su venta')}${kp('QQ forecast', n1(z.qf), `se vendieron ${n1(z.qr)}`)}${T ? kp('Dentro de mín–máx', `${z.dentro} de ${z.ran}`, 'productos importantes') : ''}${kp('Avisos', z.avisos, `diferencia de ${S.lim}% o más`)}</div>
      <div class="card"><div class="fila" style="justify-content:space-between;flex-wrap:nowrap"><div><h2>${esc(tit(C))}</h2><p class="sub">${de}. Diferencia = vendido menos forecast: positivo es que se vendió más. El aviso sólo cuenta productos que juntos hacen el 95% de la venta. No incluye bolsas, cajas y otros.</p></div><button type="button" class="btn sec mini ico" id="fcImg" title="Compartir como imagen" aria-label="Compartir la tabla como imagen">${vv().ICO}</button></div>
      <div class="tbox" style="max-height:none"><table class="tb" id="fcTabla"><thead><tr><th>Clave</th><th>Producto</th><th class="r">Forecast</th><th class="r">Vendido</th><th class="r">Diferencia</th><th class="r">Dif. %</th>${T ? '<th>Rango</th>' : ''}${hayAj ? '<th class="r">Ajuste</th>' : ''}<th class="r">QQ forecast</th><th class="r">QQ vendido</th><th class="r">QQ dif.</th></tr></thead><tbody>${cuerpo || `<tr><td colspan="11" class="gr">Ningún producto importante falló ${S.lim}% o más.</td></tr>`}</tbody><tfoot><tr class="tot"><td>TOTAL</td><td>${q ? '' : 'Las unidades no se suman entre productos'}</td><td class="r">${q ? n0(tf) : ''}</td><td class="r">${q ? n0(tr) : ''}</td><td class="r">${q ? n0(tr - tf) : ''}</td><td class="r">${q && tf ? pc(tr / tf - 1) : ''}</td>${T ? '<td></td>' : ''}${hayAj ? '<td></td>' : ''}<td class="r">${n1(qa)}</td><td class="r">${n1(qb)}</td><td class="r">${n1(qb - qa)}</td></tr></tfoot></table></div></div>`;
  }
  let C0 = null, listo = false;
  function pintar(el) {
    if (!listo) { el.innerHTML = '<div class="card"><p class="sub" style="margin:0">Comparando el forecast de los últimos meses con la venta…</p></div>'; Promise.resolve().then(() => vv().listo()).then(() => new Promise((ok) => setTimeout(ok, 30))).then(() => { listo = true; window.Tendencias.pintar(); }).catch((e) => { el.innerHTML = `<div class="card"><p class="sub neg" style="margin:0">${esc(e.message || e)}</p></div>`; }); return; }
    const P = periodos().map(([a, b]) => comparar(a, b)); if (!P.some((C) => C.k === S.k)) { const u = P.find((C) => C.cerrado && C.filas.length) || P[0]; S.k = u ? u.k : ''; }
    C0 = S.k ? comparar(...S.k.split('|'), true) : null;
    el.innerHTML = `<div class="card"><div class="fila" style="gap:12px">${seg('tipo', [['mes', 'Por mes'], ['sem', 'Por semana'], ['otro', 'Otros']])}${seg('area', [['T', 'Total'], ['e', 'Despacho'], ['d', 'Bodega']])}${seg('med', [['u', 'Unidades'], ['q', 'Quetzales']])}${seg('solo', [['false', 'Todos los productos'], ['true', 'Sólo avisos']])}<label class="campo" style="flex-direction:row;align-items:center;gap:8px">Avisar desde %<input class="num" id="fcLim" inputmode="numeric" value="${S.lim}" style="width:58px"></label><span style="margin-left:auto">${nube === 'ok' ? '<span class="pill g">Sincronizado</span>' : nube === 'error' ? '<span class="pill r">Sin nube</span>' : nube === 'sin-clave' ? '<span class="pill a">Solo en este equipo</span>' : ''}</span></div></div>${tarjSug()}${historial(P)}${detalle(C0)}`;
  }
  document.addEventListener('click', (e) => {
    const q = (s) => e.target.closest && e.target.closest('#pvFc ' + s); let b; const rep = () => { guardaS(); window.Tendencias.pintar(); }, para = () => document.querySelector('#fcSug').dataset.para;
    if ((b = q('[data-fs]'))) { const v = b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v; if (S[b.dataset.fs] === v) return; S[b.dataset.fs] = v; if (b.dataset.fs === 'tipo') S.k = ''; rep(); }
    else if ((b = q('[data-fk]'))) { S.k = b.dataset.fk; rep(); }
    else if ((b = q('[data-fa]'))) decidir(para(), b.dataset.fa, +b.dataset.p);
    else if ((b = q('[data-fn]'))) decidir(para(), b.dataset.fn, 0, true);
    else if ((b = q('[data-fq]'))) decidir(para(), b.dataset.fq, 0);
    else if (q('[data-fr]')) { const y = para(); Object.entries(D.aprob[y] || {}).forEach(([m, x]) => { if (x.no) D.aprob[y][m] = { p: 0, t: new Date().toISOString() }; }); local(); window.Tendencias.pintar(); subir(); }
    else if (q('#fcImg')) vv().imgTabla('#fcTabla', tit(C0), S.med === 'q' ? 'Quetzales' : 'Unidades');
  });
  document.addEventListener('change', (e) => { if (e.target.id !== 'fcLim') return; S.lim = Math.min(90, Math.max(3, Math.round(parseFloat(e.target.value)) || 15)); delete mem._sug; guardaS(); window.Tendencias.pintar(); });
  const de0 = () => { mem = {}; listo = false; };
  window.addEventListener('rz-rend-cambio', de0); window.addEventListener('storage', (e) => { if (e.key === KEY) { D = leer(); refrescar(); } else if (e.key === 'rz.rendimientos' || e.key === 'rz.ventas.cambio') de0(); });
  window.Forecast = { pintar, guardar, auto, estado, aprobados, semana, _d: () => D, _tocan: tocan, _comparar: comparar, _sug: sugerencias };
})();
