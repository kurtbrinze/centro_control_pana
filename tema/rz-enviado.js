/* Lo enviado de las claves de temporada, según el crudo de bodega (Centro de Control).
   Lo alimentan:
     - Resumen Rutas, al guardar el cierre del día (los crudos del cierre, AM y PM verificados).
     - Temporadas › Programado vs enviado, al cargar un crudo a mano (cierre, semanal del sábado, PM).
   Lo lee Temporadas para comparar contra lo programado.
   Guardado en localStorage 'rz.tempEnviado' y en la nube de Pedidos (?doc=enviado), con la clave
   del equipo (pedpana.clave). Por día: el más reciente gana, así dos equipos no se pisan días distintos.

   dias:  { 'aaaa-mm-dd': { t: cuándo se cargó, c: { cliente: { códigoQsystems: cantidad } } } }
   cli:   { cliente: { n: nombre, r: ruta, rn: nombre de ruta } }
   rutasT / cliT: { ruta|cliente: [líneas verificadas antes de su fecha (PM), líneas del mismo día (AM)] }
   cargas: [{ archivo, cuando, desde, hasta, lineas, usadas, origen }] */
(function () {
  'use strict';
  if (window.RZEnviado) return;
  const KEY = 'rz.tempEnviado';
  const API = 'https://pedidospana.vercel.app/api/sync?doc=enviado';
  const lee = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; } };
  /* Formato viejo (días sin marca de tiempo): se pasa al nuevo. */
  function normal(d) {
    d = d && typeof d === 'object' ? d : {};
    d.v = 2; d.dias = d.dias || {}; d.cli = d.cli || {}; d.rutasT = d.rutasT || {}; d.cliT = d.cliT || {}; d.cargas = d.cargas || [];
    Object.keys(d.dias).forEach((f) => { const x = d.dias[f]; if (x && !('c' in x && 't' in x)) d.dias[f] = { t: '', c: x }; });
    return d;
  }
  let cache = normal(lee());
  window.addEventListener('storage', (e) => { if (e.key === KEY) cache = normal(lee()); });
  /** Para leer: día → cliente → código → cantidad. */
  const datos = () => {
    const dias = {}; Object.entries(cache.dias).forEach(([f, x]) => { dias[f] = x.c; });
    return { dias, cli: cache.cli, rutasT: cache.rutasT, cliT: cache.cliT, cargas: cache.cargas, actualizado: cache.actualizado };
  };
  const grabar = () => { try { localStorage.setItem(KEY, JSON.stringify(cache)); return true; } catch (_) { return false; } };

  /** Clave del pedido contra el código del crudo: MG4 = MG4 / MG4D (en domo), o por alias de Rendimientos. */
  function mismaClave(cl, cod) {
    const a = String(cl).toUpperCase(), b = String(cod).toUpperCase();
    if (a === b || b === a + 'D' || b.replace(/D$/, '') === a) return true;
    const R = window.RZRend; if (!R) return false;
    const fa = R.fila(a), fb = R.fila(b) || R.fila(b.replace(/D$/, ''));
    return !!(fa && fb && fa === fb);
  }
  const clavesTemp = () => { const T = window.RZTemp; return T ? [...new Set(T.todas().flatMap((t) => t.claves || []))] : []; };

  /** Une líneas de crudo ya leídas. lineas: [{ fecha, cliente, nombre, ruta, rutaNombre, codigo, cantidad, tipo, verif }]
      (fechas 'aaaa-mm-dd'). Reemplaza completos los días que trae; con op.soloFechas, solo esos.
      Guarda solo las claves de las temporadas (MG4 → MG4D…). */
  function agregarLineas(lineas, archivo, op) {
    op = op || {};
    const claves = clavesTemp(), esClave = {};
    const sirve = (cod) => (cod in esClave ? esClave[cod] : (esClave[cod] = claves.some((k) => mismaClave(k, cod))));
    const nuevos = {}, cli = {}, rt = {}, ct = {}; let n = 0, usadas = 0, cambios = 0;
    const permitidas = op.soloFechas ? new Set(op.soloFechas.filter(Boolean)) : null;
    lineas.forEach((l) => {
      const f = l.fecha, c = String(l.cliente ?? '').trim().toUpperCase();
      if (!f || !c || (permitidas && !permitidas.has(f))) return;
      n++;
      if (!nuevos[f]) nuevos[f] = {};
      const ru = +l.ruta || null, fv = l.verif || '';
      if (fv && ru) { const x = rt[ru] || (rt[ru] = [0, 0]); x[fv < f ? 0 : 1]++; }
      if (fv) { const y = ct[c] || (ct[c] = [0, 0]); y[fv < f ? 0 : 1]++; }
      /* Solo los pedidos Normal: los Cambios, reposiciones y muestras no son envío de temporada. */
      const tipo = String(l.tipo ?? '');
      if (tipo && !/normal/i.test(tipo)) { if (/cambio/i.test(tipo)) cambios++; return; }
      const cod = String(l.codigo ?? '').trim().toUpperCase(), q = +l.cantidad || 0;
      if (!cod || !q || !sirve(cod)) return;
      usadas++;
      const d = nuevos[f][c] || (nuevos[f][c] = {}); d[cod] = (d[cod] || 0) + q;
      cli[c] = { n: String(l.nombre ?? '').trim(), r: ru, rn: String(l.rutaNombre ?? '').trim() };
    });
    const fechas = Object.keys(nuevos).sort();
    if (!fechas.length) return { fechas, lineas: n, usadas, cambios };
    const t = new Date().toISOString();
    fechas.forEach((f) => { cache.dias[f] = { t, c: nuevos[f] }; });
    Object.assign(cache.cli, cli);
    Object.entries(rt).forEach(([r, x]) => { cache.rutasT[r] = x; });
    Object.entries(ct).forEach(([c, x]) => { cache.cliT[c] = x; });
    cache.cargas = cache.cargas.concat([{ archivo, cuando: t, desde: fechas[0], hasta: fechas[fechas.length - 1], lineas: n, usadas, origen: op.origen || '' }]).slice(-40);
    cache.actualizado = t;
    if (!grabar()) throw new Error('No hay espacio para guardar el crudo en este equipo.');
    subir(); avisarCambio();
    return { fechas, lineas: n, usadas, cambios };
  }

  /* ---- Nube ---- */
  const claveNube = () => { try { return localStorage.getItem('pedpana.clave') || ''; } catch (_) { return ''; } };
  const nube = { estado: claveNube() ? 'pendiente' : 'sin-clave', ultima: null, error: '' };
  const avisar = () => { try { window.dispatchEvent(new CustomEvent('rz-enviado', { detail: { ...nube } })); } catch (_) {} };
  const avisarCambio = () => { try { window.dispatchEvent(new CustomEvent('rz-enviado-cambio')); } catch (_) {} };
  /** Une lo remoto con lo de aquí, día por día (gana el más reciente). true si cambió algo aquí. */
  function unir(rem) {
    if (!rem || !rem.dias) return false;
    rem = normal(JSON.parse(JSON.stringify(rem)));
    let cambio = false;
    Object.entries(rem.dias).forEach(([f, x]) => { const a = cache.dias[f]; if (!a || (x.t || '') > (a.t || '')) { cache.dias[f] = x; cambio = true; } });
    ['cli', 'rutasT', 'cliT'].forEach((k) => Object.entries(rem[k] || {}).forEach(([c, v]) => { if (!(c in cache[k])) { cache[k][c] = v; cambio = true; } }));
    const vistas = new Set(cache.cargas.map((x) => x.cuando + x.archivo));
    (rem.cargas || []).forEach((x) => { if (!vistas.has(x.cuando + x.archivo)) { cache.cargas.push(x); cambio = true; } });
    cache.cargas.sort((a, b) => (a.cuando || '').localeCompare(b.cuando || '')); cache.cargas = cache.cargas.slice(-40);
    if (cambio) { cache.actualizado = [cache.actualizado || '', rem.actualizado || ''].sort().pop(); grabar(); avisarCambio(); }
    return cambio;
  }
  let tSubir = null;
  function subir() {
    if (!claveNube()) return;
    clearTimeout(tSubir);
    tSubir = setTimeout(async () => {
      try {
        for (let i = 0; i < 2; i++) {
          if (!cache.actualizado) return;
          const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pedidos-Key': claveNube() }, body: JSON.stringify({ doc: cache }) });
          const j = await r.json().catch(() => ({}));
          if (r.status === 409 && j.data) { unir(j.data); cache.actualizado = new Date().toISOString(); grabar(); continue; }
          if (!r.ok) throw new Error(j.error || 'La nube respondió ' + r.status);
          break;
        }
        nube.estado = 'ok'; nube.ultima = new Date().toISOString(); nube.error = ''; avisar();
      } catch (e) { nube.estado = 'error'; nube.error = String(e.message || e); avisar(); }
    }, 1500);
  }
  async function sincronizar() {
    if (!claveNube()) { nube.estado = 'sin-clave'; avisar(); return false; }
    try {
      const r = await fetch(API, { headers: { 'X-Pedidos-Key': claveNube() }, cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'La nube respondió ' + r.status);
      const rem = j.data, cambio = unir(rem);
      /* Si aquí hay días que la nube no tiene (o más nuevos), se suben. */
      if (cache.actualizado && (!rem || Object.entries(cache.dias).some(([f, x]) => !rem.dias || !rem.dias[f] || (x.t || '') > ((rem.dias[f] && rem.dias[f].t) || '')))) subir();
      nube.estado = 'ok'; nube.ultima = new Date().toISOString(); nube.error = ''; avisar();
      return cambio;
    } catch (e) { nube.estado = 'error'; nube.error = String(e.message || e); avisar(); return false; }
  }
  const listo = sincronizar();
  let ultIntento = Date.now();
  const alVolver = () => { if (document.visibilityState === 'visible' && Date.now() - ultIntento > 20000) { ultIntento = Date.now(); sincronizar(); } };
  document.addEventListener('visibilitychange', alVolver);
  window.addEventListener('focus', alVolver);

  window.RZEnviado = { KEY, datos, agregarLineas, mismaClave, sincronizar, listo, nube: () => ({ ...nube }) };
})();
