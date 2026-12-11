/* Rinze · cómo se escriben las fechas en pantalla y en los reportes: el mes en letras (11/DIC/2026).
   Los datos siguen en aaaa-mm-dd; los Excel y los nombres de archivo no usan esto.
   Cada módulo del Centro lo carga antes de su app.js. */
(function () {
  'use strict';
  if (window.RZFmt) return;
  const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  const p2 = (n) => String(n).padStart(2, '0');
  const partes = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; };
  /** aaaa-mm-dd → 11/DIC/2026 */
  const larga = (iso) => { const p = partes(iso); return p ? p2(p.d) + '/' + MESES[p.m - 1] + '/' + p.y : ''; };
  /** aaaa-mm-dd → 11/DIC */
  const dm = (iso) => { const p = partes(iso); return p ? p2(p.d) + '/' + MESES[p.m - 1] : ''; };
  const aDate = (t) => (t == null ? new Date() : t instanceof Date ? t : new Date(t));
  const soloDia = (t) => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t);
  /** Un momento (Date, número o texto) → 11/DIC/2026 10:52 */
  const hora = (t) => { if (soloDia(t)) return larga(t); const d = aDate(t); if (isNaN(d)) return ''; return p2(d.getDate()) + '/' + MESES[d.getMonth()] + '/' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
  /** Un momento → 11/DIC/2026 (sin hora) */
  const dia = (t) => { if (soloDia(t)) return larga(t); const d = aDate(t); if (isNaN(d)) return ''; return p2(d.getDate()) + '/' + MESES[d.getMonth()] + '/' + d.getFullYear(); };
  window.RZFmt = { MESES, larga, dm, hora, dia };
})();
