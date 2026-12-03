/* Tabla madre de rendimientos y capacidades de la panadería (Centro de Control).
   Una sola tabla para todas las apps: se edita en Centro de Control › Rendimientos
   y cada app la lee de aquí. Guardada en localStorage 'rz.rendimientos'.
   Campos por fila: clave, alias, madre, cliente, codigo, qq, rendUni, rendTeo, rendProd,
   bxp (bolsas por parrilla), uxb (unidades por bolsa), nota. */
(function () {
  'use strict';
  const KEY = 'rz.rendimientos';
  const INICIAL = [{"clave": "10HR3", "codigo": 1, "qq": 1, "rendUni": 1584, "rendTeo": 158, "rendProd": 150, "bxp": 10, "uxb": 10}, {"clave": "10HR3C", "codigo": 556, "qq": 1, "rendUni": 1392, "rendTeo": 139, "rendProd": 139, "bxp": 10, "uxb": 10}, {"clave": "10HD6", "codigo": 2, "qq": 1, "rendUni": 1260, "rendTeo": 126, "rendProd": 120, "bxp": 9, "uxb": 10}, {"clave": "5HD2", "codigo": 3, "qq": 1, "rendUni": 1584, "rendTeo": 316, "rendProd": 300, "bxp": 18, "uxb": 5}, {"clave": "5HE8", "codigo": 4, "qq": 1, "rendUni": 1008, "rendTeo": 201, "rendProd": 200, "bxp": 10, "uxb": 5}, {"clave": "5HE8A", "codigo": 564, "qq": 1, "rendUni": 882, "rendTeo": 176, "rendProd": 176, "bxp": 10, "uxb": 5}, {"clave": "10HD7", "codigo": 5, "qq": 1, "rendUni": 1120, "rendTeo": 112, "rendProd": 110, "bxp": 7, "uxb": 10}, {"clave": "5HD8", "codigo": 6, "qq": 1, "rendUni": 900, "rendTeo": 180, "rendProd": 178, "bxp": 10, "uxb": 5}, {"clave": "5HG7", "codigo": 7, "qq": 1, "rendUni": 920, "rendTeo": 184, "rendProd": 182, "bxp": 14, "uxb": 5}, {"clave": "5HM4", "codigo": 9, "qq": 1, "rendUni": 1120, "rendTeo": 224, "rendProd": 220, "bxp": 15, "uxb": 5}, {"clave": "5HC1", "codigo": 13, "qq": 1, "rendUni": 1584, "rendTeo": 316, "rendProd": 316, "bxp": 20, "uxb": 5}, {"clave": "10HM5", "codigo": 15, "qq": 1, "rendUni": 1320, "rendTeo": 132, "rendProd": 130, "bxp": 8, "uxb": 10}, {"clave": "10HM5 Belca", "madre": "10HM5", "cliente": "BELCA", "codigo": 15, "qq": 1, "rendUni": 1320, "rendTeo": 132, "rendProd": 130, "uxb": 10, "bxp": 9, "nota": "Así se prepara para BELCA"}, {"clave": "12WY1", "codigo": 17, "qq": 1, "rendUni": 980, "rendTeo": 81, "rendProd": 80, "bxp": 5, "uxb": 12}, {"clave": "12WYK", "codigo": 18, "qq": 1, "rendUni": 980, "rendTeo": 81, "rendProd": 80, "bxp": 5, "uxb": 12}, {"clave": "12WYK+P", "codigo": 19, "qq": 1, "rendUni": 516, "rendTeo": 43, "rendProd": 43, "bxp": 5, "uxb": 12, "alias": "WYK+P"}, {"clave": "S26", "codigo": 25, "qq": 1, "rendUni": 94, "rendTeo": 94, "rendProd": 94, "bxp": 10, "uxb": 1}, {"clave": "S26Caf", "codigo": 1006, "qq": 1, "rendUni": 94, "rendTeo": 94, "rendProd": 94, "bxp": 10, "uxb": 1}, {"clave": "S19", "codigo": 26, "qq": 1, "rendUni": 125, "rendTeo": 125, "rendProd": 120, "bxp": 12, "uxb": 1}, {"clave": "S11", "alias": "S13", "codigo": 28, "qq": 1, "rendUni": 210, "rendTeo": 210, "rendProd": 210, "bxp": 18, "uxb": 1}, {"clave": "S25", "codigo": 30, "qq": 1, "rendUni": 100, "rendTeo": 100, "rendProd": 100, "bxp": 10, "uxb": 1}, {"clave": "S32", "codigo": 31, "qq": 1, "rendUni": 84, "rendTeo": 84, "rendProd": 84, "bxp": 8, "uxb": 1}, {"clave": "10PM3", "codigo": 32, "qq": 1, "rendUni": 1260, "rendTeo": 126, "rendProd": 120, "bxp": 6, "uxb": 10}, {"clave": "10FP8", "codigo": 33, "qq": 1, "rendUni": 1140, "rendTeo": 114, "rendProd": 114, "bxp": 4, "uxb": 10}, {"clave": "15PL1", "codigo": 34, "qq": 1, "rendUni": 2200, "rendTeo": 146, "rendProd": 144, "bxp": 6, "uxb": 15}, {"clave": "18PL1", "codigo": 34, "qq": 1, "rendUni": 2200, "rendTeo": 122, "rendProd": 120, "bxp": 8, "uxb": 18}, {"clave": "8PL1", "codigo": 34, "qq": 1, "rendUni": 2200, "rendTeo": 275, "rendProd": 275, "bxp": 20, "uxb": 8}, {"clave": "6HD12", "codigo": 41, "qq": 1, "rendUni": 1584, "rendTeo": 264, "rendProd": 264, "bxp": 6, "uxb": 6}, {"clave": "MG1", "codigo": 77, "qq": 1, "rendUni": 130, "rendTeo": 130, "rendProd": 130, "bxp": 20, "uxb": 1}, {"clave": "MG4", "codigo": 79, "qq": 1, "rendUni": 64, "rendTeo": 64, "rendProd": 64, "bxp": 6, "uxb": 1}, {"clave": "20CZ4", "codigo": 87, "qq": 1, "rendUni": 2280, "rendTeo": 114, "rendProd": 113, "bxp": 8, "uxb": 20}, {"clave": "10CZ4", "codigo": 573, "qq": 1, "rendUni": 2280, "rendTeo": 228, "rendProd": 226, "bxp": 16, "uxb": 10}, {"clave": "SE2", "codigo": 125, "qq": 1, "rendUni": 1230, "rendTeo": 1230, "rendProd": 1230, "uxb": 1}, {"clave": "MA3", "codigo": 128, "qq": 1, "rendUni": 1290, "rendTeo": 64, "rendProd": 1290, "uxb": 20}, {"clave": "CZ3", "codigo": 134, "qq": 1, "rendUni": 1550, "rendTeo": 1550, "rendProd": 1550, "bxp": 60, "uxb": 1}, {"clave": "CZ5", "codigo": 134, "qq": 1, "rendUni": 1550, "rendTeo": 1550, "rendProd": 1550, "bxp": 55, "uxb": 1}, {"clave": "6CHO", "codigo": 355, "qq": 1, "rendUni": 1800, "rendTeo": 300, "rendProd": 300, "bxp": 15, "uxb": 6}, {"clave": "PL1", "codigo": 385, "qq": 1, "rendUni": 2200, "rendTeo": 68, "rendProd": 68, "bxp": 2, "uxb": 32}, {"clave": "6CG2V", "codigo": 390, "qq": 1, "rendUni": 1680, "rendTeo": 280, "rendProd": 280, "bxp": 15, "uxb": 6}, {"clave": "6CG2N", "codigo": 391, "qq": 1, "rendUni": 1680, "rendTeo": 280, "rendProd": 280, "bxp": 15, "uxb": 6}, {"clave": "MGN", "codigo": 414, "qq": 1, "rendUni": 108, "rendTeo": 108, "rendProd": 108, "bxp": 9, "uxb": 1}, {"clave": "12BLL", "codigo": 436, "qq": 1, "rendUni": 2400, "rendTeo": 200, "rendProd": 200, "bxp": 15, "uxb": 12}, {"clave": "6QU1", "codigo": 490, "qq": 1, "rendUni": 2270, "rendTeo": 378, "rendProd": 378, "bxp": 24, "uxb": 6}, {"clave": "15PL1U", "codigo": 541, "qq": 1, "rendUni": 2200, "rendTeo": 146, "rendProd": 144, "bxp": 4, "uxb": 15}, {"clave": "S16", "codigo": 549, "qq": 1, "rendUni": 150, "rendTeo": 150, "rendProd": 150, "bxp": 12, "uxb": 1}, {"clave": "SR16", "bxp": 12}, {"clave": "S25M", "bxp": 10}, {"clave": "6HG8", "codigo": 565, "qq": 1, "rendUni": 1120, "rendTeo": 186, "rendProd": 186, "bxp": 10, "uxb": 6}, {"clave": "6PC4", "codigo": 14, "qq": 1, "rendUni": 1272, "rendTeo": 212, "rendProd": 210, "bxp": 14, "uxb": 6}, {"clave": "MA1", "codigo": 574, "qq": 1, "rendUni": 2640, "rendTeo": 132, "rendProd": 132, "uxb": 20}, {"clave": "12PB2", "codigo": 40, "qq": 1, "rendUni": 2200, "rendTeo": 183.33, "rendProd": 183.33, "uxb": 12, "madre": "PB2", "alias": "PB2"}, {"clave": "5HD8A", "codigo": 1000, "qq": 1, "rendUni": 882, "rendTeo": 176, "rendProd": 176, "bxp": 9, "uxb": 5}, {"clave": "6HK8", "codigo": 566, "qq": 1, "rendUni": 696, "rendTeo": 116, "rendProd": 116, "bxp": 8, "uxb": 6}, {"clave": "5HD8+P", "codigo": 1001, "qq": 1, "rendUni": 792, "rendTeo": 158, "rendProd": 158, "bxp": 8, "uxb": 5}, {"clave": "12DCN", "codigo": 563, "qq": 1, "rendUni": 1680, "rendTeo": 280, "rendProd": 280, "bxp": 15, "uxb": 6}, {"clave": "12DCNP", "codigo": 566, "qq": 1, "rendUni": 1680, "rendTeo": 280, "rendProd": 280, "bxp": 15, "uxb": 6}, {"clave": "5ST2", "codigo": 49, "qq": 1, "rendUni": 1065, "rendTeo": 210, "rendProd": 213, "bxp": 10, "uxb": 5}, {"clave": "10CHD", "codigo": 70, "rendUni": 2200, "rendProd": 220, "bxp": 8, "uxb": 10}, {"clave": "5CHD", "codigo": 69, "rendUni": 2200, "rendProd": 440, "bxp": 20, "uxb": 5}, {"clave": "1CHD", "codigo": 560, "rendUni": 2200, "rendProd": 2200, "bxp": 75, "uxb": 1}, {"clave": "1CHD CEDI", "madre": "1CHD", "cliente": "CEDI", "codigo": 560, "uxb": 1, "bxp": 50, "nota": "En CEDI va en una sola cama para contar correctamente"}, {"clave": "EN1", "codigo": 122, "rendUni": 1200, "rendProd": 1200, "bxp": 55, "uxb": 1}, {"clave": "10EN1", "codigo": 122, "rendUni": 1200, "rendProd": 120, "bxp": 8, "uxb": 10}, {"clave": "16PA1", "codigo": 51, "rendUni": 2064, "rendProd": 129, "bxp": 15, "uxb": 16}, {"clave": "ME4", "codigo": 76, "rendUni": 1728, "rendProd": 1728, "bxp": 55, "uxb": 1}, {"clave": "ME4CH", "codigo": 76, "rendUni": 1728, "rendProd": 1728, "bxp": 55, "uxb": 1}, {"clave": "ME4V", "codigo": 76, "rendUni": 1728, "rendProd": 1728, "bxp": 55, "uxb": 1}, {"clave": "LS19B", "codigo": 473, "qq": 2, "rendUni": 220, "rendTeo": 220, "rendProd": 220, "bxp": 10, "uxb": 1}, {"clave": "MU1", "codigo": 50, "qq": 1, "rendUni": 1200, "rendTeo": 200, "rendProd": 200, "uxb": 6, "nota": "Madre de 6MU1 y 12MU1"}, {"clave": "6MU1 Tahona", "alias": "6MU1", "madre": "MU1", "codigo": 50, "uxb": 6, "bxp": 17, "nota": "Muffin 6 uni, marca Tahona (cadenas de supermercados)"}, {"clave": "6MU1 Americana", "alias": "6MU1Am", "madre": "MU1", "codigo": 50, "uxb": 6, "bxp": 14, "nota": "Muffin 6 uni, marca Americana (despacho propio y cafeterías)"}, {"clave": "12MU1", "madre": "MU1", "codigo": 50, "uxb": 12, "bxp": 10}];
  const ESQUEMA = 2;
  const norm = (s) => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  const aliasDe = (f) => String(f.alias || '').split(/[,;]/).map(norm).filter(Boolean);
  /* Cambios de la tabla inicial que también deben llegar a una tabla ya editada. */
  function migrar(d) {
    if ((d.esquema || 1) >= ESQUEMA) return d;
    const F = d.filas, por = (k) => F.find((f) => norm(f.clave) === norm(k));
    const s13 = por('S13'); if (s13 && !por('S11')) { s13.clave = 'S11'; s13.alias = 'S13'; }
    const pb = por('12PB2'); if (pb) { pb.madre = pb.madre || 'PB2'; pb.alias = pb.alias || 'PB2'; }
    const wy = por('12WYK+P'); if (wy) wy.alias = wy.alias || 'WYK+P';
    const mu = por('6MU1');
    if (mu) {
      const i = F.indexOf(mu);
      F.splice(i, 1, ...INICIAL.filter((f) => /^6MU1 /.test(f.clave)).map((f) => ({ ...f, codigo: mu.codigo ?? f.codigo })));
    }
    if (!por('1CHD CEDI')) { const i = F.indexOf(por('1CHD')); const n = INICIAL.find((f) => f.clave === '1CHD CEDI'); F.splice(i >= 0 ? i + 1 : F.length, 0, { ...n }); }
    d.esquema = ESQUEMA;
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (_) {}
    return d;
  }
  function datos() {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && Array.isArray(d.filas)) return migrar(d); } catch (_) {}
    return { v: 1, esquema: ESQUEMA, actualizado: null, inicial: true, filas: INICIAL.map((x) => ({ ...x })) };
  }
  let cache = null, idx = null;
  function cargar() {
    cache = datos(); idx = {};
    cache.filas.forEach((f) => { idx[norm(f.clave)] = f; });
    cache.filas.forEach((f) => aliasDe(f).forEach((a) => { if (!idx[a]) idx[a] = f; }));
  }
  cargar();
  window.addEventListener('storage', (e) => { if (e.key === KEY) cargar(); });
  const num = (v) => (v === '' || v == null || !isFinite(+v) ? null : +v);
  /** Fila por clave o por alias (p. ej. S13 → S11, 6MU1 → 6MU1 Tahona, PB2 → 12PB2). */
  const fila = (clave) => idx[norm(clave)] || null;
  /** Bolsas por parrilla. Con cliente (p. ej. 'BELCA', 'CEDI') usa su fila propia si existe: "10HM5 Belca", "1CHD CEDI". */
  function bxp(clave, cliente) {
    const f = fila(clave);
    if (cliente) {
      const c = norm(cliente), base = norm(f ? f.clave : clave);
      const esp = cache.filas.find((x) => x.cliente && norm(x.madre || '') === base && c.includes(norm(x.cliente)));
      if (esp && num(esp.bxp)) return num(esp.bxp);
    }
    return f ? num(f.bxp) : null;
  }
  /** Rendimiento de producción en bolsas por QQ (la fila trae el rendimiento de qq quintales). */
  function rend(clave) {
    const f = fila(clave); if (!f || num(f.rendProd) == null) return null;
    return num(f.rendProd) / (num(f.qq) || 1);
  }
  function guardar(filas) {
    const d = { v: 1, esquema: ESQUEMA, actualizado: new Date().toISOString(), filas };
    localStorage.setItem(KEY, JSON.stringify(d)); cargar(); subir(); return d;
  }

  /* ---- Nube: la misma de Pedidos (Vercel), con la clave que ya tiene Pedidos en el equipo.
     Así la laptop y la tablet leen la misma tabla. Gana la versión editada más reciente. ---- */
  const API = 'https://pedidospana.vercel.app/api/sync?doc=rend';
  const claveNube = () => { try { return localStorage.getItem('pedpana.clave') || ''; } catch (_) { return ''; } };
  const nube = { estado: claveNube() ? 'pendiente' : 'sin-clave', ultima: null, error: '' };
  const avisar = () => { try { window.dispatchEvent(new CustomEvent('rz-rend', { detail: { ...nube } })); } catch (_) {} };
  let tSubir = null;
  function subir() {
    if (!claveNube()) return;
    clearTimeout(tSubir);
    tSubir = setTimeout(async () => {
      try {
        const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (!d || !d.actualizado) return;
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pedidos-Key': claveNube() }, body: JSON.stringify({ rend: d }) });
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
    try { localStorage.setItem(KEY, JSON.stringify(migrar({ ...rem }))); } catch (_) { return false; }
    cargar(); nube.estado = 'ok'; nube.ultima = new Date().toISOString(); avisar();
    try { window.dispatchEvent(new CustomEvent('rz-rend-cambio')); } catch (_) {}
    return true;
  }
  /** Trae la tabla de la nube; si la de este equipo es más nueva, la sube. */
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
  /* Al volver a la app (cambiar de pestaña, desbloquear la tablet) trae lo último de la nube. */
  let ultIntento = Date.now();
  const alVolver = () => { if (document.visibilityState === 'visible' && Date.now() - ultIntento > 20000) { ultIntento = Date.now(); sincronizar(); } };
  document.addEventListener('visibilitychange', alVolver);
  window.addEventListener('focus', alVolver);
  setInterval(() => { if (document.visibilityState === 'visible') { ultIntento = Date.now(); sincronizar(); } }, 5 * 60000);
  function restablecer() { guardar(INICIAL.map((x) => ({ ...x }))); }
  /** true si en este equipo ya se guardó la tabla (editada o cargada), no solo la inicial. */
  const guardada = () => !cache.inicial;
  window.RZRend = { KEY, INICIAL, datos: () => cache, filas: () => cache.filas, fila, bxp, rend, guardar, restablecer, guardada, recargar: cargar, sincronizar, listo, nube: () => ({ ...nube }) };
})();
