/* Fechas especiales (Centro de Control › Tendencias).
   Días del año en que la venta se sale del promedio (Día de la Madre, Día del Niño, Miércoles de Ceniza,
   sábados de Cuaresma, Semana Santa…) y cuánto se mueve cada código, medido con el historial de ventas
   (window.RZVentas, desde 2021).

   Cómo se mide: para cada vez que pasó la fecha (cada año) y cada día alrededor de ella, la venta del
   código ese día ÷ la mediana del mismo día de la semana en las 5 semanas anteriores (sin contar otras
   fechas especiales). El factor es la mediana de todas las veces; si hay menos de 2 o se mueve menos
   de 5 %, queda en 1.

   Lo usa Control Producción: la venta promedio de cada clave se multiplica por el factor del día
   (ponderado por lo que vende cada código de la clave). Cada fecha se puede apagar.
   Guardado en localStorage 'rz.eventos' y en la nube de Pedidos (?doc=eventos). */
(function () {
  'use strict';
  if (window.RZEventos) return;
  const KEY = 'rz.eventos';
  const DIA_MS = 86400000;
  const p2 = (n) => String(n).padStart(2, '0');
  const aDate = (f) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const aYmd = (d) => d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
  const sumar = (f, n) => aYmd(new Date(aDate(f).getTime() + n * DIA_MS));
  const dow = (f) => aDate(f).getUTCDay();
  const mediana = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  /* Domingo de Pascua (algoritmo de Meeus). */
  function pascua(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return y + '-' + p2(mes) + '-' + p2(dia);
  }

  const DEFAULT = [
    { id: 'madre', nombre: 'Día de la Madre', regla: 'fijo', mmdd: '05-10', desde: -3, hasta: 0, activo: true },
    { id: 'nino', nombre: 'Día del Niño', regla: 'fijo', mmdd: '10-01', desde: -2, hasta: 0, activo: true },
    { id: 'ceniza', nombre: 'Miércoles de Ceniza', regla: 'pascua', dias: -46, desde: -1, hasta: 0, activo: true },
    { id: 'cuaresma', nombre: 'Sábados de Cuaresma', regla: 'cuaresma', desde: 0, hasta: 0, activo: true },
    { id: 'santa', nombre: 'Semana Santa', regla: 'pascua', dias: 0, desde: -6, hasta: -1, activo: true },
  ];

  /** Fechas ancla de un evento en un año (una o varias, como los sábados de Cuaresma). */
  function anclas(ev, y) {
    if (ev.regla === 'fijo') return [y + '-' + ev.mmdd];
    if (ev.regla === 'pascua') return [sumar(pascua(y), +ev.dias || 0)];
    if (ev.regla === 'cuaresma') {
      // Sábados del Miércoles de Ceniza al sábado antes del Domingo de Ramos (Semana Santa va aparte).
      const ini = sumar(pascua(y), -46), fin = sumar(pascua(y), -8), out = [];
      for (let f = sumar(ini, 3); f <= fin; f = sumar(f, 7)) out.push(f);
      return out;
    }
    return [];
  }
  const offs = (ev) => { const a = []; for (let o = +ev.desde || 0; o <= (+ev.hasta || 0); o++) a.push(o); return a; };
  const etiquetaOff = (o) => (o === 0 ? 'el día' : o < 0 ? (o === -1 ? '1 día antes' : -o + ' días antes') : (o === 1 ? '1 día después' : o + ' días después'));

  /* ---------- datos ---------- */
  function leer() {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && Array.isArray(d.eventos)) return d; } catch (_) {}
    return { v: 1, actualizado: null, eventos: DEFAULT.map((e) => ({ ...e })), factores: {}, bases: {}, desc: {}, apagados: {}, ajustes: {} };
  }
  let cache = leer();
  const avisarCambio = () => { cacheClave = {}; codsDeClave = null; try { window.dispatchEvent(new CustomEvent('rz-eventos-cambio')); } catch (_) {} };
  window.addEventListener('storage', (e) => { if (e.key === KEY) { cache = leer(); avisarCambio(); } });
  function grabar(d) {
    cache = { ...d, v: 1, actualizado: new Date().toISOString() };
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { throw new Error('No cabe en este equipo: ' + (e.message || e)); }
    subir(); avisarCambio(); return cache;
  }
  const datos = () => cache;
  const cambiar = (fn) => { const d = JSON.parse(JSON.stringify(cache)); fn(d); return grabar(d); };

  /* ---------- cálculo con el historial ---------- */
  /** Lee los años del historial y recalcula todos los factores. getAnio(y) → { dias:{f:{area:{cod:[u,m]}}}, desc }. */
  async function calcular(getAnio, anios) {
    const dias = {}, desc = {};
    for (const y of anios) {
      const doc = await getAnio(y); if (!doc || !doc.dias) continue;
      Object.assign(desc, doc.desc || {});
      Object.entries(doc.dias).forEach(([f, ar]) => {
        if (!ar || !ar.d || !ar.e) return; // día con una sola área cargada (bodega sin despacho o al revés): no es un día normal
        const m = {}; Object.values(ar || {}).forEach((x) => Object.entries(x || {}).forEach(([c, v]) => { m[c] = (m[c] || 0) + (+(v && v[0]) || 0); }));
        dias[f] = m;
      });
    }
    const fechas = Object.keys(dias).sort();
    if (!fechas.length) throw new Error('No hay historial de ventas para calcular.');
    const evs = cache.eventos;
    // Días especiales (de cualquier evento) para no usarlos como base.
    const especiales = new Set();
    const ys = [...new Set(fechas.map((f) => +f.slice(0, 4)))];
    evs.forEach((ev) => ys.forEach((y) => anclas(ev, y).forEach((a) => offs(ev).forEach((o) => especiales.add(sumar(a, o))))));
    const total = (m) => Object.values(m || {}).reduce((a, b) => a + b, 0);
    const baseDe = (f) => {
      const v = []; for (let k = 1; k <= 5; k++) { const g = sumar(f, -7 * k); if (!especiales.has(g) && dias[g]) v.push(dias[g]); }
      return v.length >= 2 ? v : null;
    };
    const factores = {};
    evs.forEach((ev) => {
      const porOff = factores[ev.id] = {};
      offs(ev).forEach((o) => {
        const ratios = {}, gen = [];
        ys.forEach((y) => anclas(ev, y).forEach((a) => {
          const f = sumar(a, o); if (!dias[f] || dow(f) === 0) return;
          const bs = baseDe(f); if (!bs) return;
          const bt = mediana(bs.map(total)); if (bt > 0) gen.push(total(dias[f]) / bt);
          const cods = new Set(); bs.forEach((b) => Object.keys(b).forEach((c) => cods.add(c)));
          cods.forEach((c) => {
            const b = mediana(bs.map((x) => x[c] || 0)); if (!(b >= 5)) return;
            (ratios[c] = ratios[c] || []).push(Math.max(0.3, Math.min(3, (dias[f][c] || 0) / b)));
          });
        }));
        const out = {};
        Object.entries(ratios).forEach(([c, r]) => {
          if (r.length < 2) return;
          const m = mediana(r);
          if (Math.abs(m - 1) < 0.05) return;
          out[c] = [+m.toFixed(3), r.length, +Math.min(...r).toFixed(2), +Math.max(...r).toFixed(2)];
        });
        if (gen.length) out['*'] = [+mediana(gen).toFixed(3), gen.length, +Math.min(...gen).toFixed(2), +Math.max(...gen).toFixed(2)];
        porOff[o] = out;
      });
    });
    // Venta típica por código (mediana diaria del último año con venta), para ponderar dentro de la clave.
    const ult = fechas.filter((f) => f >= sumar(fechas[fechas.length - 1], -365) && dow(f) !== 0);
    const acum = {};
    ult.forEach((f) => Object.entries(dias[f]).forEach(([c, u]) => { (acum[c] = acum[c] || []).push(u); }));
    const bases = {};
    Object.entries(acum).forEach(([c, v]) => { const s = v.reduce((a, b) => a + b, 0) / ult.length; if (s > 0) bases[c] = +s.toFixed(1); });
    const usados = Object.keys(desc).filter((c) => bases[c]);
    return cambiar((d) => { d.factores = factores; d.bases = bases; d.desc = Object.fromEntries(usados.map((c) => [c, desc[c]])); d.calculado = new Date().toISOString(); d.anios = anios; d.rango = [fechas[0], fechas[fechas.length - 1]]; });
  }

  /* ---------- consulta ---------- */
  const llaveOc = (ev, ancla) => ev.id + '|' + ancla;
  const apagado = (ev, ancla) => !!(cache.apagados || {})[llaveOc(ev, ancla)];
  function setApagado(evId, ancla, si) { cambiar((d) => { d.apagados = d.apagados || {}; if (si) d.apagados[evId + '|' + ancla] = true; else delete d.apagados[evId + '|' + ancla]; }); }
  /** Factor guardado (o ajustado a mano) de un código en un día de un evento. */
  function factorCod(ev, o, c) {
    const aj = (((cache.ajustes || {})[ev.id] || {})[o] || {});
    if (c in aj) return aj[c] == null ? 1 : +aj[c];
    const x = (((cache.factores || {})[ev.id] || {})[o] || {})[c];
    return x ? x[0] : 1;
  }
  function setAjuste(evId, o, c, v) {
    cambiar((d) => { d.ajustes = d.ajustes || {}; const a = ((d.ajustes[evId] = d.ajustes[evId] || {})[o] = d.ajustes[evId][o] || {}); if (v === undefined) delete a[c]; else a[c] = v; });
  }
  /** Qué eventos caen en un día: [{ev, ancla, off, apagado}]. */
  function enDia(f) {
    const y = +f.slice(0, 4), out = [];
    cache.eventos.forEach((ev) => {
      if (ev.activo === false) return;
      [y - 1, y, y + 1].forEach((yy) => anclas(ev, yy).forEach((a) => { const o = Math.round((aDate(f) - aDate(a)) / DIA_MS); if (o >= (+ev.desde || 0) && o <= (+ev.hasta || 0)) out.push({ ev, ancla: a, off: o, apagado: apagado(ev, a) }); }));
    });
    return out;
  }
  /** Factor de un código en un día (si caen dos eventos, se multiplican). */
  function factorCodigo(c, f) { return enDia(f).filter((x) => !x.apagado).reduce((a, x) => a * factorCod(x.ev, x.off, c), 1); }

  /* Factor de una clave de Producción: el de sus códigos, ponderado por lo que vende cada uno.
     La app que lo usa dice qué código va en qué clave con setMapa(cod → clave). */
  let mapa = null, cacheClave = {}, codsDeClave = null;
  function setMapa(fn) { mapa = fn; codsDeClave = null; cacheClave = {}; }
  function codigosDe(clave) {
    if (!codsDeClave) {
      codsDeClave = {};
      Object.keys(cache.bases || {}).forEach((c) => { const k = mapa ? mapa(c) : c; if (k) (codsDeClave[k] = codsDeClave[k] || []).push(c); });
    }
    return codsDeClave[clave] || [];
  }
  /* Claves que no se ajustan: las escritas a mano y, si está marcado (por defecto sí), las que tienen
     programa propio en una temporada activa de la app Temporadas (MG4, MGN…): esas se programan por
     cliente o cadena, no por promedio. */
  function excluidas() {
    const s = new Set((cache.excluir || []).map((c) => String(c).toUpperCase()));
    if (cache.excluirProgramadas !== false && window.RZTemp) {
      try { (RZTemp.programadasPlanta ? RZTemp.programadasPlanta() : RZTemp.lista().filter((t) => t.activa !== false).flatMap((t) => t.programadas || [])).forEach((c) => s.add(String(c).toUpperCase())); } catch (_) {}
    }
    return s;
  }
  const excluida = (clave) => excluidas().has(String(clave).toUpperCase());
  window.addEventListener('rz-temp-cambio', () => { cacheClave = {}; });
  function factorClave(clave, f) {
    const k = clave + '|' + f; if (k in cacheClave) return cacheClave[k];
    if (excluida(clave)) { cacheClave[k] = 1; return 1; }
    const ev = enDia(f).filter((x) => !x.apagado);
    let r = 1;
    if (ev.length) {
      const cs = codigosDe(clave);
      let sb = 0, sf = 0;
      cs.forEach((c) => { const b = (cache.bases || {})[c] || 0; sb += b; sf += b * factorCodigo(c, f); });
      r = sb > 0 ? +(sf / sb).toFixed(3) : 1;
    }
    cacheClave[k] = r; return r;
  }

  /* ---------- nube ---------- */
  const API = 'https://pedidospana.vercel.app/api/sync?doc=eventos';
  const claveNube = () => { try { return localStorage.getItem('pedpana.clave') || ''; } catch (_) { return ''; } };
  const nube = { estado: claveNube() ? 'pendiente' : 'sin-clave', error: '' };
  const avisarNube = () => { try { window.dispatchEvent(new CustomEvent('rz-eventos-nube', { detail: { ...nube } })); } catch (_) {} };
  let tSubir = null;
  function subir() {
    if (!claveNube()) return;
    clearTimeout(tSubir);
    tSubir = setTimeout(async () => {
      try {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pedidos-Key': claveNube() }, body: JSON.stringify({ doc: cache }) });
        const j = await r.json().catch(() => ({}));
        if (r.status === 409 && j.data) { aplicarRemota(j.data); return; }
        if (!r.ok) throw new Error(j.error || 'La nube respondió ' + r.status);
        nube.estado = 'ok'; nube.error = ''; avisarNube();
      } catch (e) { nube.estado = 'error'; nube.error = String(e.message || e); avisarNube(); }
    }, 1200);
  }
  function aplicarRemota(rem) {
    if (!rem || !Array.isArray(rem.eventos) || (rem.actualizado || '') <= (cache.actualizado || '')) return false;
    try { localStorage.setItem(KEY, JSON.stringify(rem)); } catch (_) { return false; }
    cache = rem; codsDeClave = null; nube.estado = 'ok'; avisarNube(); avisarCambio(); return true;
  }
  async function sincronizar() {
    if (!claveNube()) { nube.estado = 'sin-clave'; avisarNube(); return false; }
    try {
      const r = await fetch(API, { headers: { 'X-Pedidos-Key': claveNube() }, cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'La nube respondió ' + r.status);
      if (aplicarRemota(j.data)) return true;
      if (cache.actualizado && (!j.data || (j.data.actualizado || '') < cache.actualizado)) subir();
      nube.estado = 'ok'; nube.error = ''; avisarNube(); return false;
    } catch (e) { nube.estado = 'error'; nube.error = String(e.message || e); avisarNube(); return false; }
  }
  sincronizar();
  let ult = Date.now();
  const alVolver = () => { if (document.visibilityState === 'visible' && Date.now() - ult > 30000) { ult = Date.now(); sincronizar(); } };
  document.addEventListener('visibilitychange', alVolver);
  window.addEventListener('focus', alVolver);

  window.RZEventos = {
    KEY, DEFAULT, datos, cambiar, calcular, anclas, offs, etiquetaOff, pascua, sumar, dow,
    enDia, factorCod, factorCodigo, factorClave, excluidas, excluida, setMapa, codigosDe, setApagado, setAjuste, apagado,
    sincronizar, nube: () => ({ ...nube }),
  };
})();
