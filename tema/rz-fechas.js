/* Rinze · fechas en dd/MMM/aaaa (11/DIC/2026) en todas las apps del Centro de Control.
   El campo de fecha del navegador (input type="date") se muestra con el formato del idioma del equipo
   (en un Windows/Edge en inglés sale mm/dd/aaaa). Aquí cada campo de fecha se muestra como texto
   dd/mm/aaaa; el campo original queda escondido detrás y sigue guardando la fecha en aaaa-mm-dd, así
   que el código de cada app no cambia: lee y escribe .value igual y recibe sus eventos input/change.
   - Se muestra 10/DIC/2026. Se escribe 10/12/2026, 10/dic/2026, 10 dic 26, 10-12-26, 10122026 o 10/12 (año actual);
     al salir del campo o con Enter se aplica.
   - El ícono de calendario (o Alt+↓) abre un calendario propio, pegado al campo y siempre dentro de la
     pantalla (en teléfono y tableta se usa el del equipo). Flechas mueven el día, Enter elige, Esc cierra.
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
input.rzf-nat{position:absolute!important;opacity:0!important;width:1px!important;height:1px!important;min-width:0!important;padding:0!important;margin:0!important;border:0!important;pointer-events:none!important}
.rzf-cal{position:fixed;z-index:2147483000;width:264px;box-sizing:border-box;padding:10px;border-radius:12px;background:var(--rz-card,#16191E);color:var(--rz-tx,#F3F4F6);border:1px solid var(--rz-elev-borde,#3A404B);box-shadow:0 14px 40px rgba(0,0,0,.45);font:13px/1.2 var(--rz-font,Inter,system-ui,sans-serif);user-select:none}
.rzf-cal button{all:unset;box-sizing:border-box;cursor:pointer;text-align:center;border-radius:7px}
.rzf-cal .c-h{display:flex;align-items:center;gap:2px;margin-bottom:6px}
.rzf-cal .c-h b{flex:1;text-align:center;font-size:13.5px}
.rzf-cal .c-h button{width:30px;height:30px;font-size:17px;line-height:30px}
.rzf-cal .c-g{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}
.rzf-cal .c-g i{font-style:normal;font-size:11px;text-align:center;padding:4px 0;opacity:.65}
.rzf-cal .c-g button{height:30px;line-height:28px;border:1px solid transparent;font-variant-numeric:tabular-nums}
.rzf-cal button:hover{background:rgba(148,163,184,.22)}
.rzf-cal .otro{opacity:.4}.rzf-cal .hoy{border-color:currentColor!important}
.rzf-cal .sel,.rzf-cal .sel:hover{background:var(--rz-tx,#F3F4F6);color:var(--rz-bg,#0D0F12);font-weight:700}
.rzf-cal .no{opacity:.2;pointer-events:none}
.rzf-cal .c-p{display:flex;justify-content:space-between;margin-top:6px}
.rzf-cal .c-p button{padding:7px 10px;font-weight:600;font-size:12.5px}`;
  (document.head || document.documentElement).appendChild(css);

  /* ---------- calendario propio ---------- */
  const isoDe = (f) => `${f.getFullYear()}-${p2(f.getMonth() + 1)}-${p2(f.getDate())}`;
  const deISO = (i) => { const [y, m, d] = i.split('-').map(Number); return new Date(y, m - 1, d); };
  const MES_LARGO = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  let cal = null; // { el, nat, txt, cur, elegir }
  function cerrarCal() { if (cal) { cal.el.remove(); cal = null; } }
  function ubicarCal() {
    const { el, txt } = cal, t = txt.getBoundingClientRect(), W = document.documentElement.clientWidth, H = window.innerHeight, h = el.offsetHeight, w = el.offsetWidth;
    /* Abajo del campo; si no cabe, arriba; si tampoco, donde quepa completo. */
    let y = t.bottom + 4; if (y + h > H - 6) y = t.top - h - 4 >= 6 ? t.top - h - 4 : Math.max(6, H - h - 6);
    const x = Math.max(6, Math.min(t.left, W - w - 6));
    el.style.left = x + 'px'; el.style.top = y + 'px';
    const q = el.getBoundingClientRect(); // dentro de una ventana con transform, "fixed" es relativo a ella
    if (Math.abs(q.left - x) > 1 || Math.abs(q.top - y) > 1) { el.style.left = 2 * x - q.left + 'px'; el.style.top = 2 * y - q.top + 'px'; }
  }
  function pintarCal() {
    const { el, nat, cur } = cal, val = DESC.get.call(nat), hoy = isoDe(new Date()), sel = isoDe(cur);
    const fuera = (i) => (nat.min && i < nat.min) || (nat.max && i > nat.max);
    const ini = new Date(cur.getFullYear(), cur.getMonth(), 1); ini.setDate(1 - (ini.getDay() + 6) % 7);
    let g = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((x) => `<i>${x}</i>`).join('');
    for (let k = 0; k < 42; k++) { const f = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + k), i = isoDe(f); g += `<button type="button" data-dia="${i}" class="${f.getMonth() !== cur.getMonth() ? 'otro ' : ''}${i === hoy ? 'hoy ' : ''}${i === sel ? 'sel ' : ''}${fuera(i) ? 'no' : ''}">${f.getDate()}</button>`; }
    el.innerHTML = `<div class="c-h"><button type="button" data-mes="-12" title="Año anterior">&laquo;</button><button type="button" data-mes="-1" title="Mes anterior">&lsaquo;</button><b>${MES_LARGO[cur.getMonth()]} ${cur.getFullYear()}</b><button type="button" data-mes="1" title="Mes siguiente">&rsaquo;</button><button type="button" data-mes="12" title="Año siguiente">&raquo;</button></div><div class="c-g">${g}</div><div class="c-p">${nat.required || !val ? '<span></span>' : '<button type="button" data-dia="">Borrar</button>'}<button type="button" data-dia="${hoy}" class="${fuera(hoy) ? 'no' : ''}">Hoy</button></div>`;
  }
  function moverMes(n) { const c = cal.cur, d = c.getDate(), f = new Date(c.getFullYear(), c.getMonth() + n, 1); f.setDate(Math.min(d, new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate())); cal.cur = f; pintarCal(); }
  function abrirCal(nat, txt, elegir) {
    if (cal && cal.txt === txt) { cerrarCal(); return; }
    cerrarCal();
    const el = document.createElement('div'); el.className = 'rzf-cal'; el.setAttribute('data-rz-no', ''); el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Calendario');
    const v = aISO(txt.value) || DESC.get.call(nat);
    cal = { el, nat, txt, elegir, t: Date.now(), cur: v ? deISO(v) : new Date() };
    (txt.closest('dialog[open]') || document.body).appendChild(el);
    pintarCal(); ubicarCal();
    el.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    el.addEventListener('click', (e) => {
      e.stopPropagation(); const b = e.target.closest('button'); if (!b || !cal) return;
      if (b.dataset.mes) moverMes(+b.dataset.mes); else { const c = cal; cerrarCal(); c.elegir(b.dataset.dia); }
    });
  }
  window.addEventListener('mousedown', (e) => { if (cal && !cal.el.contains(e.target) && e.target !== cal.txt) cerrarCal(); }, true);
  window.addEventListener('scroll', (e) => { if (cal && !cal.el.contains(e.target)) { const r0 = cal.txt.getBoundingClientRect(); if (!cal.txt.isConnected || (Date.now() - cal.t > 1000 && (r0.bottom < 0 || r0.top > window.innerHeight))) cerrarCal(); else ubicarCal(); } }, true);
  window.addEventListener('resize', cerrarCal);
  window.addEventListener('blur', cerrarCal);
  window.addEventListener('keydown', (e) => {
    if (!cal) return;
    const paso = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (paso) { const c = cal.cur; cal.cur = new Date(c.getFullYear(), c.getMonth(), c.getDate() + paso); pintarCal(); }
    else if (e.key === 'PageUp' || e.key === 'PageDown') moverMes(e.key === 'PageUp' ? -1 : 1);
    else if (e.key === 'Enter') { const c = cal, i = isoDe(c.cur); if ((c.nat.min && i < c.nat.min) || (c.nat.max && i > c.nat.max)) { e.preventDefault(); return; } cerrarCal(); c.elegir(i); }
    else if (e.key === 'Escape') cerrarCal();
    else { cerrarCal(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);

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
      txt.value = aTexto(DESC.get.call(nat)); // lo que quedó: la app pudo no aceptar el cambio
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
    const nativo = () => { nat._rzfAbriendo = true; setTimeout(() => { nat._rzfAbriendo = false; }, 800); try { HTMLInputElement.prototype.showPicker.call(nat); } catch (_) { try { nat.focus(); nat.click(); } catch (__) {} } };
    function abrir() {
      if (txt.disabled || txt.readOnly) return;
      if (window.matchMedia('(pointer: coarse)').matches) return nativo();
      if (document.activeElement !== txt) txt.focus({ preventScroll: true });
      abrirCal(nat, txt, (iso) => { txt.value = aTexto(iso); aplicar(); });
    }
    nat.showPicker = abrir; // si la app pide abrir el calendario, sale el mismo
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
