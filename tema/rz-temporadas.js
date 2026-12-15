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
  const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  /* En pantalla y reportes: «Mié 09/DIC». */
  const corta = (f) => { const d = aDate(f); return DIAS[d.getUTCDay()].slice(0, 3) + ' ' + p2(d.getUTCDate()) + '/' + MESES[d.getUTCMonth()]; };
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

  /* ---------- planta ----------
     El programa de las claves de producción propia (MG4, MGN…) es uno solo para todas las temporadas
     activas: el producto es el mismo para todas las cadenas, así que se lleva un solo inventario y una
     sola capacidad por clave. Va en 'planta' junto a las temporadas (mismo documento y nube).
     planta = { programadas:[c], claves:{ c:{ uxq, vence, edadMax, capLV, capSD, descontar, inicial:{n,f}, minOH } },
                prog:{ c:{ f:qq } }, desfase, redondeo, sinProd:[dow], sinFechas:[f], noCalc:{ f:true } } */
  function migrarPlanta(d) {
    if (d.planta) return d.planta;
    const pl = { programadas: [], claves: {}, prog: {}, desfase: 1, redondeo: 1, sinProd: [], sinFechas: [], noCalc: {} };
    (d.temporadas || []).forEach((t) => {
      const P0 = t.params || {};
      (t.programadas || []).forEach((c) => {
        if (!pl.programadas.includes(c)) pl.programadas.push(c);
        const k = pl.claves[c] || (pl.claves[c] = {});
        if (k.uxq == null && (P0.uxq || {})[c]) k.uxq = P0.uxq[c];
        if (k.vence == null && (P0.vence || {})[c]) k.vence = P0.vence[c];
        if (k.edadMax == null && (P0.edadMax || {})[c]) k.edadMax = P0.edadMax[c];
        if (k.capLV == null && (P0.capQQ || {})[c]) { k.capLV = P0.capQQ[c]; k.capSD = P0.capQQ[c]; }
        if (k.minOH == null && (P0.minOH || {})[c]) k.minOH = P0.minOH[c];
        if (!k.inicial && (P0.inicial || {})[c]) k.inicial = P0.inicial[c];
        Object.entries((t.prog || {})[c] || {}).forEach(([f, v]) => { const m = pl.prog[c] || (pl.prog[c] = {}); m[f] = (m[f] || 0) + (num(v) || 0); });
      });
      if (P0.desfase != null) pl.desfase = P0.desfase;
      if (P0.redondeo) pl.redondeo = P0.redondeo;
      (P0.sinProd || []).forEach((x) => { if (!pl.sinProd.includes(x)) pl.sinProd.push(x); });
    });
    return pl;
  }
  const PL = () => cache.planta || (cache.planta = migrarPlanta(cache));
  const programadasPlanta = () => (PL().programadas || []).slice();
  function setPlanta(fn) { const pl = JSON.parse(JSON.stringify(PL())); fn(pl); cache.planta = pl; return grabar(cache.temporadas); }
  /* Producción normal de la clave ese día (QQ), para descontarla de la capacidad cuando así se pide:
     lo decidido en Control Producción si ya está, si no la venta promedio del día siguiente ÷ rendimiento. */
  function normalQQ(c, f) {
    try {
      /* Control Producción publica los QQ decididos por día en panprod_decididos (sus días completos
         ya no están en localStorage). Si es una versión vieja, se lee panprod_dias. */
      const decs = JSON.parse(localStorage.getItem('panprod_decididos') || 'null');
      let dec = 0;
      if (decs) dec = num((decs[f] || {})[c]) || 0;
      else { const dias = JSON.parse(localStorage.getItem('panprod_dias') || '{}'), r = dias[f]; dec = r && r.turnos && r.turnos[c] ? Object.values(r.turnos[c]).reduce((a, b) => a + (num(b) || 0), 0) : 0; }
      if (dec > 0) return { qq: dec, de: 'decidido en Control Producción' };
      const prom = JSON.parse(localStorage.getItem('panprod_prom') || '{}')[c];
      const rend = window.RZRend && RZRend.rend(c);
      const sig = sumar(f, 1), i = (dow(sig) + 6) % 7;
      if (prom && rend > 0) return { qq: Math.round((num(prom[i]) / rend) * 2) / 2, de: 'venta promedio del día siguiente' };
    } catch (_) {}
    return { qq: 0, de: 'sin dato de producción normal' };
  }
  /** Capacidad de la clave ese día: lunes a viernes o sábado y domingo; 0 si no se produce;
      menos la producción normal si está marcado. cap = Infinity si no hay tope. */
  function capDia(c, f) {
    const k = PL().claves[c] || {};
    if (!produce(null, f)) return { cap: 0, base: 0, normal: 0 };
    const fin = dow(f) === 0 || dow(f) === 6;
    const base = num(fin ? k.capSD : k.capLV);
    if (!(base > 0)) return { cap: Infinity, base: 0, normal: 0 };
    const nq = k.descontar ? normalQQ(c, f) : { qq: 0 };
    return { cap: Math.max(0, base - nq.qq), base, normal: nq.qq, normalDe: nq.de };
  }
  /* ---------- Despacho ----------
     Los pedidos de la app Pedidos marcados "Va a Temporada" (nuevos o extra, de productos con producción
     propia) forman una temporada más, de solo lectura: se carga el día de entrega al cliente (o los días
     antes que se configuren). La cantidad va en bolsas de la clave (bolsas × equivalencia). */
  const DESP = '__despacho';
  const cfgDesp = () => PL().despacho || {};
  function pedidosTemp() {
    try {
      const col = JSON.parse(localStorage.getItem('pedpana.col') || 'null') || {};
      return Object.values(col.pedidos || {}).filter((p) => p && p.temporada && !p.borrado && p.estado !== 'cancelado' && p.clave && p.fecha);
    } catch (_) { return []; }
  }
  function despacho() {
    const cf = cfgDesp(), dA = Math.max(0, Math.round(num(cf.diasAntes)));
    const lineas = pedidosTemp().map((p) => ({
      suc: p.cliente || '(sin cliente)', ruta: 'Despacho', entrega: p.fecha, carga: sumar(p.fecha, -dA), pedido: p.id,
      q: { [p.clave]: Math.round((num(p.bolsas) || 0) * (num(p.eq) > 0 ? num(p.eq) : 1)) },
    })).filter((l) => num(l.q[Object.keys(l.q)[0]]) > 0);
    return {
      id: DESP, nombre: 'Pedidos a Temporada', cadena: 'Despacho', esDespacho: true, activa: cf.activo !== false,
      claves: [...new Set(lineas.flatMap((l) => Object.keys(l.q)))].sort(), programadas: [], lineas, rutaCedi: '', rutasAparte: [],
      prog: {}, noCalc: cf.noCalc || {}, params: {}, diasAntes: dA,
    };
  }
  /** Las temporadas importadas más Despacho (si tiene pedidos). */
  const todas = () => { const d = despacho(); return d.lineas.length ? [...cache.temporadas, d] : cache.temporadas.slice(); };

  /** La planta como una temporada más: todas las líneas de las temporadas activas, el programa único
      y los parámetros por clave. Sirve para simular, sugerir y exportar con las mismas funciones. */
  function planta() {
    const pl = PL(), act = todas().filter((t) => t.activa !== false);
    const params = { uxq: {}, vence: {}, edadMax: {}, inicial: {}, minOH: {}, venta: {}, desfase: pl.desfase, redondeo: pl.redondeo, sinProd: pl.sinProd };
    Object.entries(pl.claves || {}).forEach(([c, k]) => {
      ['uxq', 'vence', 'edadMax', 'inicial', 'minOH'].forEach((x) => { if (k[x] != null && k[x] !== '') params[x][c] = k[x]; });
      if (k.venta && k.venta.usar !== false) params.venta[c] = k.venta;
    });
    const claves = [...new Set(act.flatMap((t) => t.claves || []))];
    return {
      id: '__planta', nombre: 'Programa de planta', activa: true, esPlanta: true,
      claves, programadas: pl.programadas.filter((c) => claves.includes(c)),
      lineas: act.flatMap((t) => (t.lineas || []).map((l) => ({ ...l, cadena: t.cadena || t.nombre, tid: t.id }))),
      prog: pl.prog, noCalc: pl.noCalc || {}, params, capDia,
    };
  }
  window.addEventListener('storage', (e) => { if (e.key === KEY) { recargar(); avisarCambio(); } else if (e.key === 'pedpana.col') avisarCambio(); });
  const avisarCambio = () => { try { window.dispatchEvent(new CustomEvent('rz-temp-cambio')); } catch (_) {} };
  function grabar(temps) {
    cache = { v: 1, actualizado: new Date().toISOString(), temporadas: temps, planta: cache.planta || migrarPlanta({ temporadas: temps }) };
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { throw new Error('No cabe en este equipo: ' + (e.message || e)); }
    subir(); avisarCambio(); return cache;
  }
  const lista = () => cache.temporadas;
  const porId = (id) => (id === DESP ? despacho() : cache.temporadas.find((t) => t.id === id) || null);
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
  const desfase = () => (PL().desfase == null ? 1 : Math.max(0, num(PL().desfase)));
  const vence = (t, c) => num((P(t).vence || {})[c]) || 21;
  const edadMax = (t, c) => num((P(t).edadMax || {})[c]) || Math.max(desfase(t), Math.min(8, vence(t, c) - 1));
  const capQQ = (t, c) => num((P(t).capQQ || {})[c]) || 0;   // 0 = sin tope
  /* Inventario con que arranca el programa (unidades y día en que se produjo) y el mínimo de OH
     (reserva por si falla un día de producción). */
  const inicial = (t, c) => { const x = (P(t).inicial || {})[c]; return x && num(x.n) > 0 ? { n: Math.round(num(x.n)), f: x.f || null } : null; };
  const minOH = (t, c) => Math.max(0, num((P(t).minOH || {})[c]));
  const redondeo = () => num(PL().redondeo) || 1;
  const produce = (t, f) => !(PL().sinProd || []).includes(dow(f)) && !(PL().sinFechas || []).includes(f);
  /* Programa propio: es de la planta (igual para todas las temporadas). */
  const esProgramada = (t, c) => (PL().programadas || []).includes(c);

  /* ---------- pedido ---------- */
  /** Unidades por día de carga de una clave. filtro(l) opcional para separar rutas. */
  function demanda(t, c, filtro) {
    const m = {};
    (t.lineas || []).forEach((l) => { if (!l.carga || (filtro && !filtro(l))) return; const n = num((l.q || {})[c]); if (n) m[l.carga] = (m[l.carga] || 0) + n; });
    return m;
  }
  /* ---------- venta normal ----------
     El programa de planta es la producción TOTAL de la clave: de ahí sale también la venta normal del día
     (promedio por día de la semana, lunes a sábado). Solo para el programa de planta. */
  const ventaCfg = (t, c) => { if (!t || !t.esPlanta) return null; const v = (P(t).venta || {})[c]; return v && [1, 2, 3, 4, 5, 6].some((w) => num(v[w]) > 0) ? v : null; };
  /** Venta normal por día {f:u} entre dos fechas (lunes a sábado; domingo no hay). */
  function ventaDias(t, c, desde, hasta) {
    const v = ventaCfg(t, c), m = {}; if (!v || !desde || !hasta) return m;
    for (let f = desde; f <= hasta; f = sumar(f, 1)) { const w = dow(f); if (w >= 1 && w <= 6) { const n = Math.round(num(v[w])); if (n > 0) m[f] = n; } }
    return m;
  }
  const ultimaCarga = (t, c) => Object.keys(demanda(t, c)).sort().pop() || null;
  const totalClave = (t, c) => Object.values(demanda(t, c)).reduce((a, b) => a + b, 0);
  const rutas = (t) => [...new Set((t.lineas || []).map((l) => l.ruta).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

  /** QQ a producir por día. Programadas: lo que se escribió en el programa.
      Las demás: la carga del día siguiente (desfase) convertida a QQ, al medio quintal de arriba. */
  function prodDe(t, c) {
    if (esProgramada(t, c)) {
      // Lo programado está en la planta; la temporada sola no produce estas claves.
      if (!t.esPlanta) return {};
      const m = {}; Object.entries((PL().prog || {})[c] || {}).forEach(([f, v]) => { if (num(v)) m[f] = num(v); }); return m;
    }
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
    if (!fs.length) return { dias: [], tot: { prod: 0, desp: 0, pedido: 0, venta: 0, falta: 0, vencido: 0, sobra: 0, viejo: 0, qq: 0, diasFalta: 0, bajoMin: 0 }, u, minOH: mo };
    const desde = fs[0], hasta = fs[fs.length - 1];
    /* Venta normal: desde que hay producto del programa (o desde el conteo inicial) hasta la última carga. */
    const p0 = Object.keys(prog).filter((f) => num(prog[f]) > 0).sort()[0];
    const vDesde = ini ? (ini.f && ini.f >= desde ? sumar(ini.f, 1) : desde) : (p0 ? sumar(p0, d) : null);
    const ven = ventaDias(t, c, vDesde, ultimaCarga(t, c));
    /* El inventario inicial entra como un lote más, con su fecha de producción (o el día antes de empezar). */
    let lotes = ini ? [{ f: ini.f && ini.f < desde ? ini.f : sumar(desde, -1), n: ini.n }] : [], pend = 0, oh = ini ? ini.n : 0; const dias = [];
    const tot = { prod: 0, desp: 0, pedido: 0, venta: 0, falta: 0, vencido: 0, sobra: 0, viejo: 0, qq: 0, diasFalta: 0, bajoMin: 0, inicial: ini ? ini.n : 0 };
    for (let f = desde; f <= hasta; f = sumar(f, 1)) {
      const ohIni = oh;
      const qq = num(prog[f]), prod = Math.round(qq * u), pedido = dem[f] || 0, venta = ven[f] || 0;
      if (prod) lotes.push({ f, n: prod });
      // Carga del día (y la venta normal) más lo atrasado, con lo que ya tiene los días para cargarse (lo más viejo primero).
      let pide = pend + pedido + venta, desp = 0, edad = null;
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
      oh = ohIni + prod - pedido - venta - venc;
      const cargaFutura = Object.keys(dem).some((x) => x > f);
      const bajoMin = mo > 0 && cargaFutura && oh < mo;
      dias.push({ f, qq, prod, pedido, venta, desp, falta: pend, ohIni, oh, vencido: venc, edad, viejo: edad != null && edad > em, bajoMin });
      if (bajoMin) tot.bajoMin++;
      tot.prod += prod; tot.qq += qq; tot.desp += desp; tot.pedido += pedido; tot.venta += venta; tot.vencido += venc;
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
    /* Con venta normal: va desde que llega el primer producto del programa, que depende del mismo sugerido.
       Se repite hasta que el inicio deja de moverse. */
    const ini = inicial(t, c), d = desfase(t), fc = Object.keys(demanda(t, c)).sort()[0];
    if (!ventaCfg(t, c) || !fc) return sugerir1(t, c, desdeF, null);
    if (ini) return sugerir1(t, c, desdeF, ini.f && ini.f >= fc ? sumar(ini.f, 1) : fc);
    let vd = fc, r = null;
    for (let i = 0; i < 6; i++) {
      r = sugerir1(t, c, desdeF, vd);
      const p0 = Object.keys(r.prog).sort()[0]; const nv = p0 ? sumar(p0, d) : vd;
      if (nv >= vd) break; vd = nv;
    }
    return r;
  }
  function sugerir1(t, c, desdeF, ventaDesde) {
    const dem = { ...demanda(t, c) }, u = uxq(t, c), d = desfase(t), em = edadMax(t, c), cap = capQQ(t, c), red = redondeo(t);
    /* La reserva (mínimo de OH) se arma para la primera carga y se mantiene: es como pedirla ese día.
       El inventario inicial cubre primero las cargas más tempranas. */
    const fsD = Object.keys(dem).sort();
    if (fsD.length && minOH(t, c)) dem[fsD[0]] += minOH(t, c);
    if (ventaDesde) Object.entries(ventaDias(t, c, ventaDesde, fsD[fsD.length - 1])).forEach(([f, n]) => { dem[f] = (dem[f] || 0) + n; });
    const fsT = Object.keys(dem).sort();
    let ini = (inicial(t, c) || { n: 0 }).n;
    for (const f of fsT) { if (ini <= 0) break; const k = Math.min(ini, dem[f]); dem[f] -= k; ini -= k; if (!dem[f]) delete dem[f]; }
    const capDiaQQ = (p) => (t.capDia ? t.capDia(c, p).cap : (cap > 0 ? cap : Infinity));
    const usado = {}, falta = {};
    Object.keys(dem).sort().reverse().forEach((f) => {
      let r = dem[f];
      for (let k = d; k <= em && r > 0; k++) {
        const p = sumar(f, -k);
        if (desdeF && p < desdeF) break;
        if (!produce(t, p)) continue;
        const libre = capDiaQQ(p) * u - (usado[p] || 0); if (libre <= 0) continue;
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
      const cp = capDiaQQ(p);
      if (isFinite(cp) && qq > cp) qq = Math.floor(cp / red) * red;
      sobra = Math.max(0, sobra - usado[p]) + Math.max(0, qq * u - nec);
      if (sobra > 0 && nec === 0) sobra = Math.max(0, sobra);
      if (qq > 0) { prog[p] = +qq.toFixed(2); ult = p; }
    });
    return { prog, falta };
  }

  /* ---------- lo que leen las otras apps ---------- */
  const incluida = (t, f) => !(((t && t.esPlanta ? PL().noCalc : t && t.noCalc) || {})[f]);
  function setIncluir(id, f, si) {
    if (id === DESP) return setPlanta((pl) => { const d = pl.despacho = pl.despacho || {}; d.noCalc = d.noCalc || {}; if (si) delete d.noCalc[f]; else d.noCalc[f] = true; });
    if (id === '__planta') return setPlanta((pl) => { pl.noCalc = pl.noCalc || {}; if (si) delete pl.noCalc[f]; else pl.noCalc[f] = true; });
    const t = porId(id); if (!t) return;
    const nc = { ...(t.noCalc || {}) }; if (si) delete nc[f]; else nc[f] = true;
    guardarTemp({ ...t, noCalc: nc });
  }
  /** Producción extra de temporada para un día: por temporada y clave, en QQ y unidades. */
  function extraDia(f) {
    const out = [];
    todas().forEach((t) => {
      if (t.activa === false) return;
      (t.claves || []).forEach((c) => {
        const qq = num(prodDe(t, c)[f]); if (!qq) return;
        out.push({ id: t.id, nombre: t.nombre, clave: c, qq, uni: Math.round(qq * uxq(t, c)), programada: false, incluida: incluida(t, f) });
      });
    });
    const pt = planta();
    pt.programadas.forEach((c) => { const qq = num(prodDe(pt, c)[f]); if (qq) out.push({ id: '__planta', nombre: 'Programa de planta', clave: c, qq, uni: Math.round(qq * uxq(pt, c)), programada: true, incluida: incluida(pt, f) }); });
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
    planta, plantaCfg: PL, setPlanta, despacho, todas, DESP, pedidosTemp, programadasPlanta, capDia, normalQQ,
    demanda, totalClave, rutas, prodDe, simular, sugerir, ventaDias, ventaCfg,
    incluida, setIncluir, extraDia, extraQQ, cargasDia,
    claveTienda, parecido, sumar, entre, dow, hoy, corta, num,
    sincronizar, listo, nube: () => ({ ...nube }),
  };
})();
