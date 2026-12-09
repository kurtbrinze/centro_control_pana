/* Maestro de clientes por cadena (Centro de Control › DB › Clientes).
   Un solo maestro para todas las apps. Se carga en DB desde el crudo de despachos de bodega
   (y las listas por cadena) y cada app lo lee de aquí. Guardado en localStorage 'rz.clientes'
   y en la nube de Pedidos (doc=clientes), igual que la tabla de rendimientos.
   Campos por fila: codigo (código CROM), cadena, str (Store Number), formato, nombre, gln,
   ruta, rutaNombre, ultima (último despacho visto, AAAA-MM-DD), manual (cadena/formato editados a mano), nota. */
(function () {
  'use strict';
  const KEY = 'rz.clientes';
  const norm = (s) => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  /* Rutas que salen por Parramos: en el crudo vienen tienda por tienda en estas rutas. */
  const RUTAS_PARRAMOS = [900, 103];
  /* Nombres que corrige el maestro aunque el crudo traiga otro. */
  const NOMBRES_FIJOS = { '2773': 'LA BODEGONA ANTIGUA' };
  const CADENAS = ['Walmart', 'UniSuper', 'La Bodegona', 'Suma', 'Super Fresh', 'Mi Super', 'Otros'];

  function datos() {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && Array.isArray(d.filas)) return d; } catch (_) {}
    return { v: 1, actualizado: null, inicial: true, filas: [] };
  }
  let cache = null, idx = null;
  function cargar() { cache = datos(); idx = {}; cache.filas.forEach((f) => { idx[norm(f.codigo)] = f; }); }
  cargar();
  window.addEventListener('storage', (e) => { if (e.key === KEY) cargar(); });

  const tiendasWM = () => { try { return JSON.parse(localStorage.getItem('rz.tiendasWM') || '{}') || {}; } catch (_) { return {}; } };
  /** Formato Walmart por nombre cuando la tienda no está en el maestro de tiendas. */
  function formatoWM(nombre) {
    const n = norm(nombre);
    if (/MAXI ?DESPENSA/.test(n)) return 'Maxi Despensa';
    if (/DESPENSA/.test(n)) return 'Despensa Familiar';
    if (/PAIZ/.test(n)) return 'Paiz';
    if (/WALMART|SUPERCENTER/.test(n)) return 'Walmart';
    return '';
  }
  /** Cadena y formato por nombre y Store Number (para clientes que no están en una lista). */
  function clasificar(nombre, str) {
    const n = norm(nombre), s = String(str ?? '').trim();
    if (s && s !== '0') {
      const t = tiendasWM()[String(+s)] || tiendasWM()[s];
      return { cadena: 'Walmart', formato: (t && t.formato) || formatoWM(n) };
    }
    if (/\bPAIZ\b|DESPENSA FAMILIAR|MAXI ?DESPENSA|WALMART/.test(n)) return { cadena: 'Walmart', formato: formatoWM(n) };
    if (/BODEGONA/.test(n)) return { cadena: 'La Bodegona', formato: 'La Bodegona' };
    if (/\bTORRE\b/.test(n)) return { cadena: 'UniSuper', formato: 'La Torre' };
    if (/ECONOSUPER|UNISUPER/.test(n)) return { cadena: 'UniSuper', formato: 'Econosuper' };
    if (/^SUMA\b/.test(n)) return { cadena: 'Suma', formato: 'Suma' };
    if (/\bFRESH\b|SUPE FRESH/.test(n)) return { cadena: 'Super Fresh', formato: 'Super Fresh' };
    if (/^MI SUPER\b/.test(n)) return { cadena: 'Mi Super', formato: 'Mi Super' };
    return { cadena: 'Otros', formato: '' };
  }
  const fila = (codigo) => idx[norm(codigo)] || null;
  /** Cadena de un cliente por su código CROM; si no está en el maestro, la deduce del nombre. */
  function cadenaDe(codigo, nombre, str) { const f = fila(codigo); return f ? f.cadena : nombre != null ? clasificar(nombre, str).cadena : null; }
  /** true si el cliente (o la ruta) sale por Parramos. Acepta código, fila o número de ruta. */
  function esParramos(x) {
    const ruta = typeof x === 'number' ? x : (typeof x === 'object' && x ? x.ruta : (fila(x) || {}).ruta);
    return RUTAS_PARRAMOS.includes(+ruta);
  }
  const deCadena = (cadena) => cache.filas.filter((f) => norm(f.cadena) === norm(cadena));

  function guardar(filas) {
    const d = { v: 1, actualizado: new Date().toISOString(), filas };
    localStorage.setItem(KEY, JSON.stringify(d)); cargar(); subir(); return d;
  }

  /* ---- Nube: la misma de Pedidos (Vercel), con la clave que ya tiene Pedidos en el equipo. ---- */
  const API = 'https://pedidospana.vercel.app/api/sync?doc=clientes';
  const claveNube = () => { try { return localStorage.getItem('pedpana.clave') || ''; } catch (_) { return ''; } };
  const nube = { estado: claveNube() ? 'pendiente' : 'sin-clave', ultima: null, error: '' };
  const avisar = () => { try { window.dispatchEvent(new CustomEvent('rz-clientes', { detail: { ...nube } })); } catch (_) {} };
  let tSubir = null;
  function subir() {
    if (!claveNube()) return;
    clearTimeout(tSubir);
    tSubir = setTimeout(async () => {
      try {
        const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (!d || !d.actualizado) return;
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pedidos-Key': claveNube() }, body: JSON.stringify({ doc: d }) });
        const j = await r.json().catch(() => ({}));
        if (r.status === 409 && j.data) { aplicarRemota(j.data); return; }
        if (!r.ok) throw new Error(j.error || 'La nube respondió ' + r.status);
        nube.estado = 'ok'; nube.ultima = new Date().toISOString(); nube.error = ''; avisar();
      } catch (e) { nube.estado = 'error'; nube.error = String(e.message || e); avisar(); }
    }, 1200);
  }
  function aplicarRemota(rem) {
    if (!rem || !Array.isArray(rem.filas)) return false;
    if ((rem.actualizado || '') <= (cache.actualizado || '')) return false;
    try { localStorage.setItem(KEY, JSON.stringify(rem)); } catch (_) { return false; }
    cargar(); nube.estado = 'ok'; nube.ultima = new Date().toISOString(); avisar();
    try { window.dispatchEvent(new CustomEvent('rz-clientes-cambio')); } catch (_) {}
    return true;
  }
  async function sincronizar() {
    if (!claveNube()) { nube.estado = 'sin-clave'; avisar(); return false; }
    try {
      const r = await fetch(API, { headers: { 'X-Pedidos-Key': claveNube() }, cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'La nube respondió ' + r.status);
      const rem = j.data;
      if (aplicarRemota(rem)) return true;
      if (cache.actualizado && (!rem || (rem.actualizado || '') < cache.actualizado)) subir();
      nube.estado = 'ok'; nube.ultima = new Date().toISOString(); nube.error = ''; avisar();
      return false;
    } catch (e) { nube.estado = 'error'; nube.error = String(e.message || e); avisar(); return false; }
  }
  const listo = sincronizar();
  let ultIntento = Date.now();
  const alVolver = () => { if (document.visibilityState === 'visible' && Date.now() - ultIntento > 20000) { ultIntento = Date.now(); sincronizar(); } };
  document.addEventListener('visibilitychange', alVolver);
  window.addEventListener('focus', alVolver);

  window.RZClientes = {
    KEY, CADENAS, RUTAS_PARRAMOS, NOMBRES_FIJOS, norm,
    datos: () => cache, filas: () => cache.filas, fila, porCodigo: fila, cadenaDe, deCadena, esParramos, clasificar,
    guardar, recargar: cargar, sincronizar, listo, nube: () => ({ ...nube }),
  };
})();
