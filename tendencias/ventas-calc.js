/* Tendencias › Ventas: cálculo (sin pantalla).
   Ventas de un período por año y producto, y forecast. Datos: historial de RZVentas (d = bodega, e = despacho).

   Clave madre: el número delante de la clave son las unidades por bolsa (12MU1 y 6MU1 → MU1; 20CZ5 → CZ5) y las
   letras O / R del final son oferta y ruta. Las unidades de la madre son equivalentes: cada presentación se
   lleva al tamaño de la madre (12MU1 = 12 piezas).

   Forecast, por día y sumado:
     ritmo     = venta promedio de ese día de la semana en las últimas 8 semanas.
     temporada = cuánto se movió ese mismo período contra sus 8 semanas de referencia, mediana de 3 años.
     combinado = promedio de «ritmo» y «ritmo × temporada»; en diciembre y en Semana Santa (± 1 semana), sólo «ritmo × temporada».
   Mínimo y máximo: ± el error que ese mismo cálculo tuvo con el producto en los 12 períodos parecidos de atrás.
   Total: suma del forecast de Despacho y el de Bodega.
   MG4 y MGN no salen de tendencia: se toma lo programado en Temporadas. */
(function (raiz) {
  'use strict';
  const DIA = 86400000, p2 = (n) => String(n).padStart(2, '0');
  const aN = (f) => Math.round(Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10)) / DIA);
  const aF = (n) => { const d = new Date(n * DIA); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); };
  const dow = (n) => (((n + 4) % 7) + 7) % 7; // 0 = domingo
  const mediana = (a) => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  /** Mismo día y mes en otro año (29 de febrero → 28). */
  const enAnio = (f, y) => { const mm = f.slice(5); return y + '-' + (mm === '02-29' && !((y % 4 === 0 && y % 100) || y % 400 === 0) ? '02-28' : mm); };
  function pascua(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451); return aN(y + '-' + p2(Math.floor((h + l - 7 * m + 114) / 31)) + '-' + p2(((h + l - 7 * m + 114) % 31) + 1)); }
  /** Día sin venta normal: domingo, 1/ENE, 25/DIC, Viernes y Sábado Santo. */
  const memP = {};
  function cerrado(n) { if (dow(n) === 0) return true; const f = aF(n), mm = f.slice(5); if (mm === '01-01' || mm === '12-25') return true; const y = +f.slice(0, 4), p = memP[y] || (memP[y] = pascua(y)); return n === p - 2 || n === p - 1; }

  /* ---------- claves madre ---------- */
  const OTROS = /^(BOLSA|CAJA|DMO|DPO|AR\d*$|TRA|COSTAL|CBT|BTS|TL$|TNL|GAF|AG1|FL)/;
  const ALIAS = { SR16: 'S16', S19M: 'S19', S25M: 'S25', S13: 'S11', S11T: 'S11', '10S11T': 'S11', MGND: 'MGN', MGNVD: 'MGNV', MG4D: 'MG4', CG2N5: '6CG2N', '6CG2N5': '6CG2N', CHO5: '6CHO', '6CHO5': '6CHO', CGV5: '6CG2V', CHDN: '1CHD' };
  const SUELTA = { CG2N5: 1, CHO5: 1, CGV5: 1 };
  /** cods: { codigo: {u, q} } de todo el historial; fila(c): fila de Rendimientos. → { codigo: {m, f, pz} } */
  function agrupar(cods, fila) {
    const lista = Object.keys(cods), hay = new Set(lista), base = {};
    const propia = (c) => { const r = fila(c); return r && String(r.clave).toUpperCase() === c.toUpperCase() ? r : null; };
    const quita = (c) => { if (ALIAS[c]) return ALIAS[c]; for (const k of [1, 2]) { const s = c.slice(0, -k), t = c.slice(-k); if ((k === 2 ? t === 'AO' : /^[OR]$/.test(t)) && s.length > 2 && (hay.has(s) || propia(s))) return ALIAS[s] || s; } return c; };
    const raizDe = (c) => c.replace(/^\d+(?=[A-Z])/, '');
    lista.forEach((c) => { base[c] = quita(c); });
    const fam = {};
    lista.forEach((c) => { const r = raizDe(base[c]); (fam[r] = fam[r] || []).push(c); });
    /* Piezas que trae una unidad de venta: el número de delante, si el precio es de bolsa y no de pieza. */
    const pz = (c0) => { const c = !ALIAS[c0] && hay.has(base[c0]) ? base[c0] : c0; if (SUELTA[c] || /^10?S11T/.test(c)) return 1; const n = +((/^\d+/.exec(c) || [1])[0]); const x = cods[c], p = x && x.u ? x.q / x.u : null; return n > 1 && p != null && p / n < 0.2 ? 1 : n || 1; };
    const out = {};
    Object.entries(fam).forEach(([r, cs]) => {
      if (OTROS.test(r)) { cs.forEach((c) => { out[c] = { m: 'OTROS', f: 1, pz: 1, otros: true }; }); return; }
      const q = {}; cs.forEach((c) => { q[base[c]] = (q[base[c]] || 0) + Math.abs(cods[c].q); });
      const cand = [...new Set([...Object.keys(q), ...(propia(r) || hay.has(r) ? [r] : [])])];
      const conR = cand.filter((c) => { const w = propia(c); return w && +w.rendProd > 0; });
      const m = (conR.length ? conR : hay.has(r) ? [r] : cand).sort((a, b) => (q[b] || 0) - (q[a] || 0))[0];
      const pm = cods[m] ? pz(m) : 1;
      cs.forEach((c) => { out[c] = { m, f: pz(c) / pm, pz: pz(c) }; });
    });
    return out;
  }
  /** Piezas por QQ de una fila de Rendimientos (rendProd puede venir en bolsas o en piezas). */
  function piezasQQ(r) { if (!r || !(+r.rendProd > 0)) return null; const rp = +r.rendProd / (+r.qq || 1), ru = +r.rendUni / (+r.qq || 1), x = +r.uxb || 1; return rp * (ru > 0 && Math.abs(ru / rp - 1) < 0.2 ? 1 : x); }

  /* ---------- series ---------- */
  /** anios: { 2021: doc, … } → series diarias por clave madre y código, para un área ('T' | 'd' | 'e'). */
  function preparar(anios, fila) {
    const cods = {}; let n0 = Infinity, n1 = -Infinity;
    Object.values(anios).forEach((a) => a && Object.entries(a.dias).forEach(([f, v]) => { const n = aN(f); if (n < n0) n0 = n; if (n > n1) n1 = n; ['d', 'e'].forEach((k) => Object.entries(v[k] || {}).forEach(([c, x]) => { const t = cods[c] || (cods[c] = { u: 0, q: 0 }); t.u += +x[0] || 0; t.q += +x[1] || 0; })); }));
    const G = agrupar(cods, fila), N = n1 - n0 + 1;
    const hay = { d: new Float64Array(N), e: new Float64Array(N) }, S = {};
    Object.values(anios).forEach((a) => a && Object.entries(a.dias).forEach(([f, v]) => { const i = aN(f) - n0; ['d', 'e'].forEach((k) => Object.entries(v[k] || {}).forEach(([c, x]) => { const s = S[c] || (S[c] = {}), t = s[k] || (s[k] = { u: new Float64Array(N), q: new Float64Array(N) }); t.u[i] += +x[0] || 0; t.q[i] += +x[1] || 0; hay[k][i] += +x[1] || 0; })); }));
    return { n0, n1, N, S, G, hay, cods };
  }
  /** Último día con venta completa (un crudo cortado a media mañana no cuenta). */
  function ultimoCompleto(P) {
    const t = (n) => P.hay.d[n - P.n0] + P.hay.e[n - P.n0];
    for (let n = P.n1; n > P.n1 - 6; n--) { if (cerrado(n) || !t(n)) continue; const ref = mediana([1, 2, 3, 4, 5, 6].map((k) => t(n - 7 * k)).filter(Boolean)); if (!ref || t(n) >= ref * 0.4) return n; }
    return P.n1;
  }
  function vista(P, area) {
    const ks = area === 'T' ? ['d', 'e'] : [area], corte = ultimoCompleto(P);
    const ok = new Uint8Array(P.N);
    for (let i = 0; i < P.N; i++) if (P.n0 + i <= corte && ks.every((k) => P.hay[k][i] > 0)) ok[i] = 1;
    // Parcial: el día existe pero con mucho menos de lo normal en un área (carga a medias). No entra a los cálculos de ritmo.
    ks.forEach((k) => { for (let i = 0; i < P.N; i++) { if (!ok[i]) continue; const ref = mediana([-28, -21, -14, -7, 7, 14, 21, 28].map((d) => P.hay[k][i + d]).filter((x) => x > 0)); if (ref && P.hay[k][i] < ref * 0.2 && !cerrado(P.n0 + i)) ok[i] = 2; } });
    const M = {}, C = {};
    Object.entries(P.S).forEach(([c, s]) => {
      const g = P.G[c], u = new Float64Array(P.N), q = new Float64Array(P.N); let hay = false;
      ks.forEach((k) => { if (!s[k]) return; hay = true; for (let i = 0; i < P.N; i++) { u[i] += s[k].u[i]; q[i] += s[k].q[i]; } });
      if (!hay) return;
      C[c] = { u, q };
      const m = M[g.m] || (M[g.m] = { m: g.m, otros: !!g.otros, u: new Float64Array(P.N), q: new Float64Array(P.N), cods: [] });
      m.cods.push(c); for (let i = 0; i < P.N; i++) { m.u[i] += u[i] * g.f; m.q[i] += q[i]; }
    });
    return { P, area, ks, ok, M, C, corte };
  }
  function suma(V, s, a, b) { let t = 0; for (let n = Math.max(a, V.P.n0); n <= Math.min(b, V.corte); n++) if (V.ok[n - V.P.n0]) t += s[n - V.P.n0]; return t; }
  /** Días de venta cargados y días que faltan en un período. */
  function diasDe(V, a, b) { let hay = 0; const faltan = []; for (let n = a; n <= Math.min(b, V.corte); n++) { const i = n - V.P.n0; if (i < 0) continue; const k = V.ok[i]; if (k) hay++; else if (!cerrado(n)) faltan.push(n); } return { hay, faltan }; }
  const lista = (a) => { const o = []; a.forEach((n) => { const u = o[o.length - 1]; let sig = u ? u[1] + 1 : 0; while (u && sig < n && cerrado(sig)) sig++; if (u && sig === n) u[1] = n; else o.push([n, n]); }); return o.map(([x, y]) => [aF(x), aF(y)]); };

  /* ---------- forecast ---------- */
  function porDia(V, s, fin) { // promedio por día de la semana en las 8 semanas que terminan en fin
    const t = [0, 0, 0, 0, 0, 0, 0], c = [0, 0, 0, 0, 0, 0, 0];
    for (let n = fin; n > fin - 56; n--) { const i = n - V.P.n0; if (i < 0 || i >= V.P.N || V.ok[i] !== 1 || cerrado(n)) continue; const w = dow(n); t[w] += s[i]; c[w]++; }
    const con = c.filter(Boolean).length; if (con < 4) return null;
    const tot = t.reduce((a, b) => a + b, 0), cc = c.reduce((a, b) => a + b, 0);
    return { w: t.map((x, i) => (c[i] ? x / c[i] : i === 0 ? 0 : tot / cc)), media: tot / cc, dias: cc };
  }
  /* Semana Santa cambia de fecha: del Miércoles de Ceniza a 2 semanas después de Pascua, el día parecido de otro
     año es el que está a la misma distancia de Pascua, no el de la misma fecha. */
  const memPas = {}, pas = (y) => memPas[y] || (memPas[y] = pascua(y)), CUA = [-46, 14];
  const anioDe = (n) => +aF(n).slice(0, 4);
  const enCuaresma = (n) => { const d = n - pas(anioDe(n)); return d >= CUA[0] && d <= CUA[1]; };
  function parecido(n, y) { const Y = anioDe(n); return enCuaresma(n) ? pas(Y - y) + (n - pas(Y)) : aN(enAnio(aF(n), Y - y)); }
  function pronostico(V, s, fin, a, b) {
    const B = porDia(V, s, fin); if (!B) return null;
    const yF = anioDe(fin), meses = {}; let total = 0; const dia = {};
    for (let n = a; n <= b; n++) { if (cerrado(n)) continue; const k = aF(n).slice(0, 7); (meses[k] = meses[k] || []).push(n); }
    Object.entries(meses).forEach(([k, ns]) => {
      const idx = [], toca = ns.some(enCuaresma), Y = +k.slice(0, 4), santa = ns.some((n) => Math.abs(n - pas(Y)) <= 7), dF = fin - pas(yF);
      const i0 = ns[0], i1 = ns[ns.length - 1], ex = Math.max(0, Math.ceil((6 - (i1 - i0)) / 2)); // con pocos días se abre la ventana a 7
      for (let y = 1; y <= 5 && idx.length < 3; y++) {
        const fk = toca && dF >= -60 && dF <= 70 ? pas(yF - y) + dF : aN(enAnio(aF(fin), yF - y)); if (fk - 40 < V.P.n0) break;
        const Bk = porDia(V, s, fk); if (!Bk || !(Bk.media > 0)) continue;
        let ds = []; if (toca) { for (let n = i0 - ex; n <= i1 + ex; n++) ds.push(parecido(n, y)); ds = [...new Set(ds)]; } else for (let n = parecido(i0, y) - ex; n <= parecido(i1, y) + ex; n++) ds.push(n);
        let r = 0, e = 0, c = 0, h = 0;
        ds.forEach((n) => { if (cerrado(n)) return; h++; const i = n - V.P.n0; if (i < 0 || i >= V.P.N || !V.ok[i] || n <= fk) return; r += s[i]; e += Bk.w[dow(n)]; c++; });
        if (h && c / h >= 0.6 && e > 0) idx.push(r / e);
      }
      const t = idx.length ? Math.min(3, Math.max(0.33, mediana(idx))) : 1, f = k.slice(5) === '12' || santa ? t : (1 + t) / 2;
      ns.forEach((n) => { dia[n] = B.w[dow(n)] * f; total += dia[n]; });
    });
    return { total, dia, ritmo: B.media };
  }
  /** Total de una clave = forecast de Despacho + forecast de Bodega (cada área con su propio ritmo y temporada). */
  function pronSuma(partes, fin, a, b) {
    const ps = partes.map(([V, s]) => pronostico(V, s, fin, a, b)); if (!ps.some(Boolean)) return null;
    const o = { total: 0, dia: {}, ritmo: 0, partes: ps }; ps.forEach((p) => { if (!p) return; o.total += p.total; o.ritmo += p.ritmo; Object.entries(p.dia).forEach(([n, v]) => { o.dia[n] = (o.dia[n] || 0) + v; }); }); return o;
  }
  /** Error propio del producto: el mismo cálculo repetido en 12 períodos pasados. */
  function errorDe(V, s, a, b, partes) {
    const lead = Math.min(60, Math.max(0, a - V.corte - 1)), largo = Math.min(62, b - a + 1), es = [];
    for (let j = 1; j <= 12; j++) {
      const fin = V.corte - lead - largo - 28 * (j - 1), x = fin + 1 + lead, y = x + largo - 1; if (y > V.corte || fin - 420 < V.P.n0) continue;
      const p = partes ? pronSuma(partes, fin, x, y) : pronostico(V, s, fin, x, y); if (!p) continue; let r = 0, f = 0, h = 0, c = 0;
      for (let n = x; n <= y; n++) { if (cerrado(n)) continue; h++; const i = n - V.P.n0; if (V.ok[i] !== 1) continue; c++; r += s[i]; f += p.dia[n] || 0; }
      if (h && c / h > 0.6 && r > 0) es.push(Math.abs(f - r) / r);
    }
    if (es.length < 4) return null;
    return Math.min(0.6, Math.max(0.03, es.reduce((q, z) => q + z, 0) / es.length));
  }

  raiz.VentasCalc = { aN, aF, dow, cerrado, enAnio, agrupar, piezasQQ, preparar, vista, suma, diasDe, lista, pronostico, pronSuma, errorDe, pascua, porDia, mediana };
})(typeof window !== 'undefined' ? window : globalThis);
