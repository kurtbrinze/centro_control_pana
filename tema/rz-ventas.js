/* Historial de ventas de la panadería (Centro de Control).
   Total por día y clave de las dos áreas, con unidades y monto:
     d  = bodega / distribución, venta normal (Monto Factura)
     dc = bodega, cambios (devoluciones directas)
     do = bodega, otros requerimientos (reposición, muestras, donación)
     e  = despacho / establecimiento (Monto Detalle)
   El día es el de «Fecha» del sistema, que es la hora de verificado.
   Un documento por año (ventas-AAAA) en la nube de Pedidos, con copia en IndexedDB.
   Se carga una vez desde las bases «Ventas Dist y Despacho DB» y después se alimenta
   con los crudos semanales: los días que trae un crudo reemplazan a los que había. */
(function () {
  'use strict';
  if (window.RZVentas) return;
  const API = 'https://pedidospana.vercel.app/api/sync?doc=';
  const claveNube = () => { try { return localStorage.getItem('pedpana.clave') || ''; } catch (_) { return ''; } };
  const AREAS_BODEGA = ['d', 'dc', 'do'], AREAS_DESPACHO = ['e'];

  /* ---------- IndexedDB ---------- */
  let dbP = null;
  const db = () => dbP || (dbP = new Promise((ok, mal) => {
    const r = indexedDB.open('rz_ventas', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('anios');
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  }));
  async function idbGet(k) { const d = await db(); return new Promise((ok) => { const r = d.transaction('anios').objectStore('anios').get(k); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); }
  async function idbPut(k, v) { const d = await db(); return new Promise((ok, mal) => { const t = d.transaction('anios', 'readwrite'); t.objectStore('anios').put(v, k); t.oncomplete = ok; t.onerror = () => mal(t.error); }); }

  /* ---------- años ---------- */
  const mem = {}, revisado = {};
  const estado = { nube: claveNube() ? 'pendiente' : 'sin-clave', error: '' };
  async function anio(y, forzar) {
    y = String(y);
    if (!mem[y]) mem[y] = await idbGet(y);
    const hace = Date.now() - (revisado[y] || 0);
    if (claveNube() && (forzar || hace > 10 * 60000)) {
      revisado[y] = Date.now();
      try {
        const r = await fetch(API + 'ventas-' + y, { headers: { 'X-Pedidos-Key': claveNube() }, cache: 'no-store' });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'La nube respondió ' + r.status);
        const rem = j.data;
        if (rem && rem.dias && (!mem[y] || (rem.actualizado || '') > (mem[y].actualizado || ''))) { mem[y] = rem; await idbPut(y, rem); }
        estado.nube = 'ok'; estado.error = '';
      } catch (e) { estado.nube = 'error'; estado.error = String(e.message || e); }
    }
    return mem[y];
  }
  async function subir(y, doc) {
    if (!claveNube()) return { ok: false, error: 'sin-clave' };
    const r = await fetch(API + 'ventas-' + y, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pedidos-Key': claveNube() }, body: JSON.stringify({ doc }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409 && j.data) { mem[y] = j.data; await idbPut(String(y), j.data); return { ok: false, error: 'conflicto' }; }
    if (!r.ok) return { ok: false, error: j.error || 'La nube respondió ' + r.status };
    return { ok: true };
  }
  /** Guarda un año completo (carga inicial desde la base de Excel). */
  async function guardarAnio(doc) {
    doc = { ...doc, actualizado: new Date().toISOString() };
    const y = String(doc.anio); mem[y] = doc; await idbPut(y, doc);
    return subir(y, doc);
  }

  /* ---------- fechas ---------- */
  const p2 = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const sumar = (f, n) => { const [y, m, d] = f.split('-').map(Number); return iso(new Date(y, m - 1, d + n, 12)); };
  const dow = (f) => { const [y, m, d] = f.split('-').map(Number); return new Date(y, m - 1, d, 12).getDay(); };

  /** Días con venta entre dos fechas (incluidas), ya juntos de los años que hagan falta. */
  async function dias(desde, hasta) {
    const out = {};
    for (let y = +desde.slice(0, 4); y <= +hasta.slice(0, 4); y++) {
      const a = await anio(y); if (!a) continue;
      for (const [f, v] of Object.entries(a.dias)) if (f >= desde && f <= hasta) out[f] = v;
    }
    return out;
  }
  const AREAS_VENTA = ['d', 'e'];
  /** Unidades de un día para un juego de claves con su multiplicador ({CZ5:1,'20CZ5':20}). */
  function unidadesDia(dia, claves, areas) {
    let t = 0;
    for (const a of areas || AREAS_VENTA) { const x = dia && dia[a]; if (!x) continue; for (const [c, m] of Object.entries(claves)) if (x[c]) t += (Number(x[c][0]) || 0) * m; }
    return t;
  }
  /** Promedio de un día de la semana: los últimos `semanas` días iguales a `fecha` antes de `antesDe`
      en que la panadería vendió (si ese día no salió la clave, cuenta como 0). */
  async function promedioDia({ claves, fecha, semanas = 12, antesDe, areas }) {
    const w = dow(fecha), hasta = sumar(antesDe || fecha, -1), desde = sumar(hasta, -7 * (semanas + 6));
    const ds = await dias(desde, hasta);
    const fechas = Object.keys(ds).filter((f) => dow(f) === w).sort().slice(-semanas);
    const valores = fechas.map((f) => unidadesDia(ds[f], claves, areas));
    const prom = valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
    return { fecha, prom, n: fechas.length, fechas, valores };
  }
  /** Siguiente día de despacho (no hay despacho en domingo). */
  const siguienteDia = (f) => { let d = sumar(f, 1); if (dow(d) === 0) d = sumar(d, 1); return d; };

  /* ---------- crudos semanales ---------- */
  /** lineas: [{ dia, area: 'bodega'|'despacho', tipo, codigo, cantidad, monto }]. Los días que vienen
      en el crudo, por área, reemplazan a los guardados. Devuelve {anios, dias}. */
  async function fusionarCrudo(lineas) {
    const porArea = { bodega: new Set(), despacho: new Set() };
    const nuevos = {};
    const tipoA = (l) => (l.area === 'despacho' ? 'e' : /cambio/i.test(l.tipo || '') ? 'dc' : (!l.tipo || /normal/i.test(l.tipo)) ? 'd' : 'do');
    lineas.forEach((l) => {
      if (!l.dia || !l.codigo) return;
      porArea[l.area === 'despacho' ? 'despacho' : 'bodega'].add(l.dia);
      const a = tipoA(l), x = ((nuevos[l.dia] = nuevos[l.dia] || {})[a] = nuevos[l.dia][a] || {});
      const v = x[l.codigo] || [0, 0]; x[l.codigo] = [v[0] + (Number(l.cantidad) || 0), Math.round((v[1] + (Number(l.monto) || 0)) * 100) / 100];
    });
    const anios = new Set([...porArea.bodega, ...porArea.despacho].map((f) => f.slice(0, 4)));
    const res = { anios: [...anios], dias: 0, subido: true, error: '' };
    for (const y of anios) {
      const doc = (await anio(y, true)) || { v: 1, anio: +y, dias: {}, desc: {} };
      const d2 = { ...doc, dias: { ...doc.dias } };
      for (const [area, set] of Object.entries(porArea)) {
        const quitar = area === 'despacho' ? AREAS_DESPACHO : AREAS_BODEGA;
        for (const f of set) {
          if (f.slice(0, 4) !== y) continue;
          const v = { ...(d2.dias[f] || {}) }; quitar.forEach((a) => delete v[a]);
          quitar.forEach((a) => { if (nuevos[f] && nuevos[f][a]) v[a] = nuevos[f][a]; });
          d2.dias[f] = v; res.dias++;
        }
      }
      d2.dias = Object.fromEntries(Object.entries(d2.dias).filter(([, v]) => Object.keys(v).length).sort());
      d2.actualizado = new Date().toISOString(); d2.ultimoCrudo = d2.actualizado;
      mem[y] = d2; await idbPut(y, d2);
      const r = await subir(y, d2); if (!r.ok) { res.subido = false; res.error = r.error; }
    }
    return res;
  }

  /** Resumen de lo que hay: por año, primer y último día. */
  async function resumen(anios) {
    const out = [];
    for (const y of anios) { const a = await anio(y); if (!a) continue; const ks = Object.keys(a.dias).sort(); out.push({ anio: +y, dias: ks.length, desde: ks[0], hasta: ks[ks.length - 1], actualizado: a.actualizado }); }
    return out;
  }

  window.RZVentas = { anio, dias, promedioDia, unidadesDia, siguienteDia, sumar, dow, fusionarCrudo, guardarAnio, resumen, estado: () => ({ ...estado }) };
})();
