/* Maestro de tiendas Walmart del Centro de Control: uno solo para todas las apps.
   Base: tiendas-inicial.js (STRNBR de la DB). Encima, las altas, cambios y bajas que se hacen en
   Walmart Análisis › Tiendas (localStorage wm.tiendas). Se publica en localStorage:
   - rz.tiendasWM: { tienda: { nombre, formato, canal, tipo, gln, estado, direccion, nota } }
   - rz.tiendasWM.maestro: marca de que es el maestro (Desviaciones ya no lo pisa).
   - rz.glnWM: GLN → tienda (lo usan Documentos y Desviaciones para las OC a tienda).
   El Centro lo publica al abrir; Walmart Análisis, cada vez que cambia una tienda. */
(function () {
  'use strict';
  const lee = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  function lista() {
    const out = {};
    Object.entries(window.TIENDAS_INICIAL || {}).forEach(([s, t]) => { out[s] = { ...t }; });
    Object.entries(lee('wm.tiendas', {}) || {}).forEach(([s, t]) => { if (t && t._quitada) delete out[s]; else out[s] = { ...(out[s] || {}), ...t }; });
    Object.values(out).forEach((t) => { t.tipo = +t.tipo || (/cross/i.test(t.canal || '') ? 33 : 37); t.canal = t.tipo === 33 ? 'CrossDock' : 'Directo'; });
    return out;
  }
  function publicar() {
    try {
      const L = lista(); if (!Object.keys(L).length) return;
      const pub = {}, gln = lee('rz.glnWM', {}) || {};
      for (const [s, t] of Object.entries(L)) {
        pub[s] = { nombre: t.nombre || '', formato: t.formato || '', canal: t.canal, tipo: t.tipo, gln: t.gln || '', estado: t.estado || '', direccion: t.direccion || '', nota: t.nota || '' };
        if (t.gln && String(t.gln).length === 13) gln[String(t.gln)] = s;
      }
      localStorage.setItem('rz.tiendasWM', JSON.stringify(pub));
      localStorage.setItem('rz.tiendasWM.maestro', 'Walmart Análisis');
      localStorage.setItem('rz.glnWM', JSON.stringify(gln));
    } catch (_) {}
  }
  window.RZTiendas = { lista, publicar };
})();
