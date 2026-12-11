/* Rinze · fechas en dd/MMM/aaaa (11/DIC/2026) en todas las apps del Centro de Control.
   El campo de fecha del navegador (input type="date") se muestra con el formato del idioma del equipo
   (en un Windows/Edge en inglés sale mm/dd/aaaa). Aquí cada campo de fecha se muestra como texto
   dd/mm/aaaa; el campo original queda escondido detrás y sigue guardando la fecha en aaaa-mm-dd, así
   que el código de cada app no cambia: lee y escribe .value igual y recibe sus eventos input/change.
   - Se muestra 10/DIC/2026. Se escribe 10/12/2026, 10/dic/2026, 10 dic 26, 10-12-26, 10122026 o 10/12 (año actual);
     al salir del campo o con Enter se aplica.
   - El ícono de calendario (o Alt+↓) abre el calendario del navegador.
   - Un campo queda fuera con data-rz-no (en él o en un contenedor).
   Lo carga rz-tablas.js, así llega a todas las apps sin tocarlas. */
(function () {
  'use strict';
  if (window.RZFechas) return;
  const DESC = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const DESC_D = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'valueAsDate');
  const p2 = (n) => String(n).padStart(2, '0');
  const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  /* Nombres de mes que se aceptan al escribir (español e inglés, abreviados o completos, sin tildes). */
  const MES_TXT = { ENE: 1, JAN: 1, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, AUG: 8, SEP: 9, SET: 9, OCT: 10, NOV: 11, DIC: 12, DEC: 12 };
  const mesDe = (t) => { const k = String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); return MES_TXT[k.slice(0, 3)] || 0; };
  const aTexto = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${m[3]}/${MESES[+m[2] - 1]}/${m[1]}` : ''; };
  /** aaaa-mm-dd → 11/DIC (sin año). */
  const corta = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}/${MESES[+m[2] - 1]}` : ''; };
  /** Texto → aaaa-mm-dd, '' si está vacío, null si no es una fecha. */
  function aISO(txt) {
    /* Separadores repetidos o mezclados ("10//12/2026", "10 - 12") cuentan como uno solo. */
    let s = String(txt || '').trim().replace(/\s*[/.\-\s]+\s*/g, '/').replace(/^\/+|\/+$/g, '');
    if (!s) return '';
    /* Mes en letras ("11/dic/2026", "11dic26", "11 diciembre"): se cambia por su número. */
    s = s.replace(/^(\d{1,2})\/?([A-Za-zÁÉÍÓÚáéíóú]{3,10})\.?(?:\/?(\d{2}|\d{4}))?$/, (t, d1, mt, y1) => { const n = mesDe(mt); return n ? d1 + '/' + n + (y1 ? '/' + y1 : '') : t; });
    let d, m, y;
    let r = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(s);
    if (r) { d = +r[1]; m = +r[2]; y = r[3] ? +r[3] : new Date().getFullYear(); }
    else if ((r = /^(\d{2})(\d{2})(\d{2}|\d{4})?$/.exec(s))) { d = +r[1]; m = +r[2]; y = r[3] ? +r[3] : new Date().getFullYear(); }
    else if ((r = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(s))) { y = +r[1]; m = +r[2]; d = +r[3]; }
    else return null;
    if (y < 100) y += 2000;
    const f = new Date(y, m - 1, d);
    if (f.getFullYear() !== y || f.getMonth() !== m - 1 || f.getDate() !== d) return null;
    return `${y}-${p2(m)}-${p2(d)}`;
  }

  const css = document.createElement('style');
  css.textContent = `input.rzf-txt{padding-right:26px!important;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%239CA3AF' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='18' rx='2'/%3E%3Cpath d='M16 2v4M8 2v4M3 10h18'/%3E%3C/svg%3E")!important;background-repeat:no-repeat!important;background-position:right 7px center!important;min-width:9.4em}
input.rzf-txt.rzf-mal{border-color:var(--rz-crit,#F87171)!important}
input.rzf-nat{position:absolute!important;opacity:0!important;width:1px!important;height:1px!important;min-width:0!important;padding:0!important;margin:0!important;border:0!important;pointer-events:none!important}`;
  (document.head || document.documentElement).appendChild(css);

  function mejorar(nat) {
    if (nat.dataset.rzf || nat.closest('[data-rz-no]')) return;
    nat.dataset.rzf = '1';
    const txt = document.createElement('input');
    txt.type = 'text';
    txt.className = (nat.className || '') + ' rzf-txt';
    txt.setAttribute('style', nat.getAttribute('style') || '');
    txt.placeholder = 'dd/mmm/aaaa';
    txt.inputMode = 'numeric';
    txt.autocomplete = 'off';
    txt.title = nat.title || 'Fecha (dd/mmm/aaaa)';
    if (nat.getAttribute('aria-label')) txt.setAttribute('aria-label', nat.getAttribute('aria-label'));
    const w = nat.style.width; if (w) txt.style.width = w;
    nat.classList.add('rzf-nat');
    nat.tabIndex = -1;
    nat.parentNode.insertBefore(txt, nat);
    const pintar = () => { if (document.activeElement !== txt && !txt.classList.contains('rzf-mal')) txt.value = aTexto(DESC.get.call(nat)); };
    const espejo = () => { txt.disabled = nat.disabled; txt.readOnly = nat.readOnly; txt.hidden = nat.hidden; txt.style.display = nat.style.display === 'none' ? 'none' : ''; };
    /* El código de la app sigue escribiendo nat.value: se refleja en el texto. */
    Object.defineProperty(nat, 'value', { configurable: true, get() { return DESC.get.call(this); }, set(v) { DESC.set.call(this, v); if (document.activeElement !== txt) { txt.classList.remove('rzf-mal'); pintar(); } } });
    if (DESC_D) Object.defineProperty(nat, 'valueAsDate', { configurable: true, get() { return DESC_D.get.call(this); }, set(v) { DESC_D.set.call(this, v); pintar(); } });
    pintar(); espejo();
    new MutationObserver(espejo).observe(nat, { attributes: true, attributeFilter: ['disabled', 'readonly', 'hidden', 'style'] });
    const avisar = (tipo) => nat.dispatchEvent(new Event(tipo, { bubbles: true }));
    function aplicar() {
      const iso = aISO(txt.value);
      if (iso === null) { txt.classList.add('rzf-mal'); txt.title = 'Fecha no válida: escribe 11/12/2026 o 11/dic/2026'; return false; }
      txt.title = nat.title || 'Fecha (dd/mmm/aaaa)';
      const min = nat.min, max = nat.max;
      if (iso && ((min && iso < min) || (max && iso > max))) { txt.classList.add('rzf-mal'); txt.title = 'Fuera del rango permitido'; return false; }
      txt.classList.remove('rzf-mal');
      if (iso !== DESC.get.call(nat)) { DESC.set.call(nat, iso); avisar('input'); avisar('change'); }
      txt.value = aTexto(iso);
      return true;
    }
    /* Los eventos del texto no salen: la app solo ve los del campo original. */
    txt.addEventListener('input', (e) => {
      e.stopPropagation();
      if (e.inputType === 'insertText' && /^\d{2}$|^\d{1,2}\/\d{2}$|^\d{1,2}\/[A-Za-z]{3}$/.test(txt.value)) txt.value += '/';
      txt.value = txt.value.replace(/\/{2,}/g, '/');
      txt.classList.remove('rzf-mal');
    });
    txt.addEventListener('change', (e) => { e.stopPropagation(); aplicar(); });
    /* Si lo escrito no es fecha, se queda en rojo (sin volver solo a la fecha anterior) para que se note. */
    txt.addEventListener('blur', () => { aplicar(); });
    txt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { aplicar(); }
      else if (e.key === 'Escape') { txt.value = aTexto(DESC.get.call(nat)); txt.classList.remove('rzf-mal'); }
      else if (e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); abrir(); }
    });
    function abrir() { nat._rzfAbriendo = true; setTimeout(() => { nat._rzfAbriendo = false; }, 800); try { nat.showPicker(); } catch (_) { try { nat.focus(); nat.click(); } catch (__) {} } }
    txt.addEventListener('mousedown', (e) => { if (!txt.disabled && !txt.readOnly && e.offsetX > txt.clientWidth - 28) { e.preventDefault(); abrir(); } });
    txt.addEventListener('mousemove', (e) => { txt.style.cursor = e.offsetX > txt.clientWidth - 28 ? 'pointer' : ''; });
    /* Lo elegido en el calendario: el campo original ya avisó a la app; solo se muestra. */
    const elegido = () => { txt.classList.remove('rzf-mal'); txt.value = aTexto(DESC.get.call(nat)); };
    nat.addEventListener('input', elegido); nat.addEventListener('change', elegido);
    /* Si algo enfoca el original (un <label for> o el código), el foco pasa al texto. */
    nat.addEventListener('focus', () => { if (!nat._rzfAbriendo) txt.focus(); });
  }

  function revisar(raiz) {
    const r = raiz || document;
    if (r.nodeType === 1 && r.matches && r.matches('input[type="date"]')) mejorar(r);
    if (r.querySelectorAll) r.querySelectorAll('input[type="date"]:not([data-rzf])').forEach(mejorar);
  }
  let pend = false;
  const obs = new MutationObserver(() => { if (pend) return; pend = true; queueMicrotask(() => { pend = false; revisar(document); }); });
  function iniciar() { revisar(document); obs.observe(document.documentElement, { childList: true, subtree: true }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();

  window.RZFechas = { aTexto, aISO, corta, MESES, revisar };
})();
