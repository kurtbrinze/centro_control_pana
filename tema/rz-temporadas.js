/* Temporadas altas (Centro de Control › Temporadas).
   Pedidos especiales de una cadena por temporada (p. ej. La Bodegona, fin de año) y la
   programación de producción que los cubre. Lo leen:
     - Temporadas: captura, programa, resúmenes y PDF del CEDI de la cadena.
     - Control Producción: la tarjeta de temporada (día de producción + 3) y el extra al cálculo.
     - Resumen Rutas: el aviso de carga por vendedor y la comparación contra el crudo.
   Guardado en localStorage 'rz.temporadas' y en la nube de Pedidos (?doc=temporadas),
   con la misma clave del equipo (pedpana.clave). Gana la versión editada más reciente.

   Fechas siempre 'aaaa-mm-dd'. Cantidades del pedido en unidades de la clave (lo que pide la cadena).
   Producción en quintales (QQ). Un lote hecho el día P se puede cargar desde P + desfase. */
(function () {
  'use strict';
  const KEY = 'rz.temporadas';
  const DIA_MS = 86400000;
  const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const p2 = (n) => String(n).padStart(2, '0');
  const aDate = (f) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const aYmd = (d) => d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
  const sumar = (f, n) => aYmd(new Date(aDate(f).getTime() + n * DIA_MS));
  const entre = (a, b) => Math.round((aDate(b) - aDate(a)) / DIA_MS);
  const dow = (f) => aDate(f).getUTCDay();
  const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const corta = (f) => { const d = aDate(f); return DIAS[d.getUTCDay()].slice(0, 3) + ' ' + p2(d.getUTCDate()) + '/' + p2(d.getUTCMonth() + 1); };
  const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(n) ? n : 0; };
  const normTxt = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  /* Para casar nombres de tienda del Excel de la cadena con los del crudo: sin acentos,
     sin la cadena ni palabras de relleno. "La Bodegona Chimaltenango Zona 2" = "Bodegona Chimaltenango No. 2". */
  const RELLENO = new Set(['la', 'el', 'los', 'las', 'de', 'del', 'no', 'num', 'numero', 'zona', 'z', 'sucursal', 'tienda', 'y']);
  function claveTienda(s, cadena) {
    const quitar = new Set(normTxt(cadena || '').split(/[^a-z0-9]+/).filter(Boolean));
    quitar.add('bodegona');
    return normTxt(s).replace(/(\d+)/g, ' $1 ').split(/[^a-z0-9]+/).filter((w) => w && !RELLENO.has(w) && !quitar.has(w)).join(' ');
  }
  function parecido(a, b, cadena) {
    const A = claveTienda(a, cadena), B = claveTienda(b, cadena);
    if (!A || !B) return 0;
    if (A === B) return 1;
    const sa = new Set(A.split(' ')), sb = new Set(B.split(' '));
    let c = 0; sa.forEach((w) => { if (sb.has(w)) c++; });
    const nums = (s) => [...s].filter((w) => /^\d+$/.test(w)).sort().join(',');
    if (nums(sa) !== nums(sb)) return 0;   // "Xela 2" no es "Xela"
    return c / Math.max(sa.size, sb.size);
  }

  /* ---------- datos ---------- */
  function datos() {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && Array.isArray(d.temporadas)) return d; } catch (_) {}
    return { v: 1, actualizado: null, temporadas: [] };
  }
  let cache = datos();
  const recargar = () => { cache = datos(); };
  window.addEventListener('storage', (e) => { if (e.key === KEY) { recargar(); avisarCambio(); } });
  const avisarCambio = () => { try { window.dispatchEvent(new CustomEvent('rz-temp-cambio')); } catch (_) {} };
  function grabar(temps) {
    cache = { v: 1, actualizado: new Date().toISOString(), temporadas: temps };
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { throw new Error('No cabe en este equipo: ' + (e.message || e)); }
    subir(); avisarCambio(); return cache;
  }
  const lista = () => cache.temporadas;
  const porId = (id) => cache.temporadas.find((t) => t.id === id) || null;
  function guardarTemp(t) {
    const L = cache.temporadas.slice(), i = L.findIndex((x) => x.id === t.id);
    if (i >= 0) L[i] = t; else L.push(t);
    return grabar(L);
  }
  const borrar = (id) => grabar(cache.temporadas.filter((t) => t.id !== id));
  const nueva = (o) => ({
    id: 't' + Date.now().toString(36), nombre: '', cadena: '', activa: true, creada: new Date().toISOString(),
    claves: [], programadas: [], lineas: [], rutaCedi: '', rutasAparte: [], prog: {}, noCalc: {},
    params: { desfase: 1, vence: {}, edadMax: {}, capQQ: {}, uxq: {}, redondeo: 1, sinProd: [] }, ...o,
  });

  /* Rango de la temporada: de la primera carga menos lo que se programe antes, a la última carga. */
  function rango(t) {
    let a = null, b = null;
    (t.lineas || []).forEach((l) => { if (l.carga) { if (!a || l.carga < a) a = l.carga; if (!b || l.carga > b) b = l.carga; } });
    Object.values(t.prog || {}).forEach((m) => Object.keys(m || {}).forEach((f) => { if (!a || f < a) a = f; }));
    return a ? { desde: a, hasta: b || a } : null;
  }
  const activa = (t, f) => { if (!t || t.activa === false) return false; const r = rango(t); return !!r && f >= sumar(r.desde, -1) && f <= r.hasta; };

  /* ---------- parámetros por clave ---------- */
  const P = (t) => t.params || (t.params = {});
  function uxq(t, c) {
    const v = num((P(t).uxq || {})[c]); if (v > 0) return v;
    const r = window.RZRend && RZRend.rend(c); return r > 0 ? r : 1;
  }
  const desfase = (t) => (P(t).desfase == null ? 1 : Math.max(0, num(P(t).desfase)));
  const vence = (t, c) => num((P(t).vence || {})[c]) || 21;
  const edadMax = (t, c) => num((P(t).edadMax || {})[c]) || Math.max(desfase(t), Math.min(8, vence(t, c) - 1));
  const capQQ = (t, c) => num((P(t).capQQ || {})[c]) || 0;   // 0 = sin tope
  /* Inventario con que arranca el programa (unidades y día en que se produjo) y el mínimo de OH
     (reserva por si falla un día de producción). */
  const inicial = (t, c) => { const x = (P(t).inicial || {})[c]; return x && num(x.n) > 0 ? { n: Math.round(num(x.n)), f: x.f || null } : null; };
  const minOH = (t, c) => Math.max(0, num((P(t).minOH || {})[c]));
  const redondeo = (t) => num(P(t).redondeo) || 1;
  const produce = (t, f) => !(P(t).sinProd || []).includes(dow(f));
  const esProgramada = (t, c) => (t.programadas || []).includes(c);

  /* ---------- pedido ---------- */
  /** Unidades por día de carga de una clave. filtro(l) opcional para separar rutas. */
  function demanda(t, c, filtro) {
    const m = {};
    (t.lineas || []).forEach((l) => { if (!l.carga || (filtro && !filtro(l))) return; const n = num((l.q || {})[c]); if (n) m[l.carga] = (m[l.carga] || 0) + n; });
    return m;
  }
  const totalClave = (t, c) => Object.values(demanda(t, c)).reduce((a, b) => a + b, 0);
  const rutas = (t) => [...new Set((t.lineas || []).map((l) => l.ruta).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

  /** QQ a producir por día. Programadas: lo que se escribió en el programa.
      Las demás: la carga del día siguiente (desfase) convertida a QQ, al medio quintal de arriba. */
  function prodDe(t, c) {
    if (esProgramada(t, c)) { const m = {}; Object.entries((t.prog || {})[c] || {}).forEach(([f, v]) => { if (num(v)) m[f] = num(v); }); return m; }
    const m = {}, u = uxq(t, c), d = desfase(t);
    Object.entries(demanda(t, c)).forEach(([f, n]) => { const p = sumar(f, -d); m[p] = (m[p] || 0) + Math.ceil((n / u) * 2) / 2; });
    return m;
  }

  /** Simulación día por día.
      OH cierre = OH del día anterior + producido − carga del día − vencido (puede quedar negativo: es lo que falta).
      Por dentro se llevan los lotes (primero en entrar, primero en salir) solo para saber la edad de lo que se carga
      y qué se vence. Lo hecho un día no se puede cargar antes de "desfase" días; si ese día no hay producto listo
      para toda la carga, lo que no salió queda en FALTA y se carga en cuanto haya (FALTA acumulado). */
  function simular(t, c, prog) {
    prog = prog || prodDe(t, c);
    const dem = demanda(t, c), u = uxq(t, c), d = desfase(t), vu = vence(t, c), em = edadMax(t, c);
    const ini = inicial(t, c), mo = minOH(t, c);
    const fs = [...Object.keys(dem), ...Object.keys(prog)].sort();
    if (!fs.length) return { dias: [], tot: { prod: 0, desp: 0, pedido: 0, falta: 0, vencido: 0, sobra: 0, viejo: 0, qq: 0, diasFalta: 0, bajoMin: 0 }, u, minOH: mo };
    const desde = fs[0], hasta = fs[fs.length - 1];
    /* El inventario inicial entra como un lote más, con su fecha de producción (o el día antes de empezar). */
    let lotes = ini ? [{ f: ini.f && ini.f < desde ? ini.f : sumar(desde, -1), n: ini.n }] : [], pend = 0, oh = ini ? ini.n : 0; const dias = [];
    const tot = { prod: 0, desp: 0, pedido: 0, falta: 0, vencido: 0, sobra: 0, viejo: 0, qq: 0, diasFalta: 0, bajoMin: 0, inicial: ini ? ini.n : 0 };
    for (let f = desde; f <= hasta; f = sumar(f, 1)) {
      const ohIni = oh;
      const qq = num(prog[f]), prod = Math.round(qq * u), pedido = dem[f] || 0;
      if (prod) lotes.push({ f, n: prod });
      // Carga del día más lo atrasado, con lo que ya tiene los días para cargarse (lo más viejo primero).
      let pide = pend + pedido, desp = 0, edad = null;
      for (const l of lotes) {
        if (!pide) break;
        if (entre(l.f, f) < d || !l.n) continue;
        const k = Math.min(l.n, pide); l.n -= k; pide -= k; desp += k;
        const e = entre(l.f, f); if (edad == null || e > edad) edad = e;
      }
      lotes = lotes.filter((l) => l.n > 0);
      pend = pide;
      // Lo que cumple el vencimiento al cierre del día se tira.
      let venc = 0; lotes = lotes.filter((l) => { if (entre(l.f, f) >= vu) { venc += l.n; return false; } return true; });
      oh = ohIni + prod - pedido - venc;
      const cargaFutura = Object.keys(dem).some((x) => x > f);
      const bajoMin = mo > 0 && cargaFutura && oh < mo;
      dias.push({ f, qq, prod, pedido, desp, falta: pend, ohIni, oh, vencido: venc, edad, viejo: edad != null && edad > em, bajoMin });
      if (bajoMin) tot.bajoMin++;
      tot.prod += prod; tot.qq += qq; tot.desp += desp; tot.pedido += pedido; tot.vencido += venc;
      if (pend) tot.diasFalta++;
      if (edad != null && edad > em) tot.viejo++;
    }
    tot.falta = pend;
    tot.sobra = Math.max(0, oh);
    return { dias, tot, u, desfase: d, vence: vu, edadMax: em, minOH: mo };
  }

  /** Programa sugerido: lo más tarde posible (producto más fresco), sin pasar la capacidad diaria ni la edad
      máxima al cargar, en múltiplos del redondeo. Se reparte de la última carga hacia atrás.
      Devuelve { prog:{f:qq}, falta:{f:uni} }. desdeF: no programar antes de esa fecha (p. ej. hoy). */
  function sugerir(t, c, desdeF) {
    const dem = { ...demanda(t, c) }, u = uxq(t, c), d = desfase(t), em = edadMax(t, c), cap = capQQ(t, c), red = redondeo(t);
    /* La reserva (mínimo de OH) se arma para la primera carga y se mantiene: es como pedirla ese día.
       El inventario inicial cubre primero las cargas más tempranas. */
    const fsD = Object.keys(dem).sort();
    if (fsD.length && minOH(t, c)) dem[fsD[0]] += minOH(t, c);
    let ini = (inicial(t, c) || { n: 0 }).n;
    for (const f of fsD) { if (ini <= 0) break; const k = Math.min(ini, dem[f]); dem[f] -= k; ini -= k; if (!dem[f]) delete dem[f]; }
    const capU = cap > 0 ? cap * u : Infinity;
    const usado = {}, falta = {};
    Object.keys(dem).sort().reverse().forEach((f) => {
      let r = dem[f];
      for (let k = d; k <= em && r > 0; k++) {
        const p = sumar(f, -k);
        if (desdeF && p < desdeF) break;
        if (!produce(t, p)) continue;
        const libre = capU - (usado[p] || 0); if (libre <= 0) continue;
        const x = Math.min(r, libre); usado[p] = (usado[p] || 0) + x; r -= x;
      }
      if (r > 0) falta[f] = r;
    });
    /* Al redondear a quintales enteros sobra algo cada día: ese sobrante cubre parte del día
       siguiente (si sigue fresco), así no se acumula producto de más. */
    const prog = {};
    let sobra = 0, ult = null;
    Object.keys(usado).sort().forEach((p) => {
      if (ult && entre(ult, p) > em - d) sobra = 0;
      const nec = Math.max(0, usado[p] - sobra);
      let qq = Math.ceil(nec / u / red - 1e-9) * red;
      if (cap > 0 && qq > cap) qq = Math.floor(cap / red) * red;
      sobra = Math.max(0, sobra - usado[p]) + Math.max(0, qq * u - nec);
      if (sobra > 0 && nec === 0) sobra = Math.max(0, sobra);
      if (qq > 0) { prog[p] = +qq.toFixed(2); ult = p; }
    });
    return { prog, falta };
  }

  /* ---------- lo que leen las otras apps ---------- */
  const incluida = (t, f) => !((t.noCalc || {})[f]);
  function setIncluir(id, f, si) {
    const t = porId(id); if (!t) return;
    const nc = { ...(t.noCalc || {}) }; if (si) delete nc[f]; else nc[f] = true;
    guardarTemp({ ...t, noCalc: nc });
  }
  /** Producción extra de temporada para un día: por temporada y clave, en QQ y unidades. */
  function extraDia(f) {
    const out = [];
    cache.temporadas.forEach((t) => {
      if (t.activa === false) return;
      (t.claves || []).forEach((c) => {
        const qq = num(prodDe(t, c)[f]); if (!qq) return;
        out.push({ id: t.id, nombre: t.nombre, clave: c, qq, uni: Math.round(qq * uxq(t, c)), programada: esProgramada(t, c), incluida: incluida(t, f) });
      });
    });
    return out;
  }
  /** QQ que se suman al cálculo de producción de esa clave ese día (solo temporadas con el cheque puesto). */
  const extraQQ = (f, c) => extraDia(f).filter((x) => x.clave === c && x.incluida).reduce((a, x) => a + x.qq, 0);
  /** Lo que se carga ese día, por temporada y por ruta/vendedor. */
  function cargasDia(f) {
    const out = [];
    cache.temporadas.forEach((t) => {
      if (t.activa === false) return;
      const L = (t.lineas || []).filter((l) => l.carga === f); if (!L.length) return;
      const por = {};
      L.forEach((l) => {
        const k = l.ruta || '(sin ruta)', g = por[k] || (por[k] = { ruta: k, lineas: [], q: {} });
        g.lineas.push(l); Object.entries(l.q || {}).forEach(([c, n]) => { if (num(n)) g.q[c] = (g.q[c] || 0) + num(n); });
      });
      out.push({ id: t.id, nombre: t.nombre, cadena: t.cadena, claves: t.claves, rutaCedi: t.rutaCedi, rutas: Object.values(por).sort((a, b) => a.ruta.localeCompare(b.ruta, 'es')) });
    });
    return out;
  }

  /* ---------- nube ---------- */
  const API = 'https://pedidospana.vercel.app/api/sync?doc=temporadas';
  const claveNube = () => { try { return localStorage.getItem('pedpana.clave') || ''; } catch (_) { return ''; } };
  const nube = { estado: claveNube() ? 'pendiente' : 'sin-clave', ultima: null, error: '' };
  const avisar = () => { try { window.dispatchEvent(new CustomEvent('rz-temp', { detail: { ...nube } })); } catch (_) {} };
  let tSubir = null;
  function subir() {
    if (!claveNube()) return;
    clearTimeout(tSubir);
    tSubir = setTimeout(async () => {
      try {
        if (!cache.actualizado) return;
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pedidos-Key': claveNube() }, body: JSON.stringify({ doc: cache }) });
        const j = await r.json().catch(() => ({}));
        if (r.status === 409 && j.data) { aplicarRemota(j.data); return; }
        if (!r.ok) throw new Error(j.error || 'La nube respondió ' + r.status);
        nube.estado = 'ok'; nube.ultima = new Date().toISOString(); nube.error = ''; avisar();
      } catch (e) { nube.estado = 'error'; nube.error = String(e.message || e); avisar(); }
    }, 1200);
  }
  function aplicarRemota(rem) {
    if (!rem || !Array.isArray(rem.temporadas)) return false;
    if ((rem.actualizado || '') <= (cache.actualizado || '')) return false;
    try { localStorage.setItem(KEY, JSON.stringify(rem)); } catch (_) { return false; }
    recargar(); nube.estado = 'ok'; nube.ultima = new Date().toISOString(); avisar(); avisarCambio();
    return true;
  }
  async function sincronizar() {
    if (!claveNube()) { nube.estado = 'sin-clave'; avisar(); return false; }
    try {
      const r = await fetch(API, { headers: { 'X-Pedidos-Key': claveNube() }, cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'La nube respondió ' + r.status);
      if (aplicarRemota(j.data)) return true;
      if (cache.actualizado && (!j.data || (j.data.actualizado || '') < cache.actualizado)) subir();
      nube.estado = 'ok'; nube.ultima = new Date().toISOString(); nube.error = ''; avisar();
      return false;
    } catch (e) { nube.estado = 'error'; nube.error = String(e.message || e); avisar(); return false; }
  }
  const listo = sincronizar();
  let ultIntento = Date.now();
  const alVolver = () => { if (document.visibilityState === 'visible' && Date.now() - ultIntento > 20000) { ultIntento = Date.now(); sincronizar(); } };
  document.addEventListener('visibilitychange', alVolver);
  window.addEventListener('focus', alVolver);
  setInterval(() => { if (document.visibilityState === 'visible') { ultIntento = Date.now(); sincronizar(); } }, 5 * 60000);

  window.RZTemp = {
    KEY, DIAS, datos: () => cache, lista, porId, guardarTemp, borrar, nueva, recargar, rango, activa,
    uxq, desfase, vence, edadMax, capQQ, inicial, minOH, redondeo, produce, esProgramada,
    demanda, totalClave, rutas, prodDe, simular, sugerir,
    incluida, setIncluir, extraDia, extraQQ, cargasDia,
    claveTienda, parecido, sumar, entre, dow, hoy, corta, num,
    sincronizar, listo, nube: () => ({ ...nube }),
  };
})();
