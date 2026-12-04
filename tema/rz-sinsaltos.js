/* tema/rz-sinsaltos.js — helper compartido para las apps del Centro de Control.
   Uso: rzSinSaltos(contenedor, () => { contenedor.innerHTML = ...; })  */
(function () {
  'use strict';
  if (window.rzSinSaltos) return;
/* ── Volver a dibujar sin saltos ──
   Al cambiar un filtro u orden se reemplaza el HTML de una sección y la página "brinca": se pierde el
   desplazamiento, el foco y el scroll de las tablas. sinSaltos() lo evita: deja el elemento que tocaste
   (o el que tiene el foco) en el mismo lugar de la pantalla, conserva el scroll de las tablas y mantiene
   el alto de la sección mientras se dibuja para que la página no se encoja de golpe. */
let anclaClic = null;
function selDe(el) {
  if (!el || !el.getAttribute) return null;
  if (el.id) return '#' + CSS.escape(el.id);
  const at = Array.from(el.attributes).filter(a => a.name.startsWith('data-'));
  return at.length ? el.tagName.toLowerCase() + at.map(a => '[' + a.name + '="' + CSS.escape(a.value) + '"]').join('') : null;
}
document.addEventListener('pointerdown', e => {
  let el = e.target; while (el && el !== document.body && !selDe(el)) el = el.parentElement;
  anclaClic = el && el !== document.body ? selDe(el) : null;
}, true);
function sinSaltos(box, fn) {
  const sc = box.closest('.scroll') || document.scrollingElement;
  const ae = document.activeElement;
  const selFoco = ae && box.contains(ae) ? selDe(ae) : null;
  const sel = selFoco || anclaClic;
  const a = sel ? box.querySelector(sel) : null;
  const t0 = a ? a.getBoundingClientRect().top : null, y0 = sc.scrollTop;
  const divs0 = Array.from(box.querySelectorAll('div')), scr = [];
  divs0.forEach((d, i) => { if (d.scrollTop || d.scrollLeft) scr.push([i, d.scrollTop, d.scrollLeft]); });
  box.style.minHeight = box.offsetHeight + 'px';
  fn();
  const divs1 = box.querySelectorAll('div');
  scr.forEach(([i, t, l]) => { const d = divs1[i]; if (d) { d.scrollTop = t; d.scrollLeft = l; } });
  sc.scrollTop = y0;
  if (a) { const a2 = box.querySelector(sel); if (a2) sc.scrollTop += a2.getBoundingClientRect().top - t0; }
  if (selFoco) { const f = box.querySelector(selFoco); if (f && f !== document.activeElement) try { f.focus({ preventScroll: true }); } catch (e) {} }
  requestAnimationFrame(() => {
    const y = sc.scrollTop, need = y + sc.clientHeight;
    box.style.minHeight = '';
    if (sc.scrollHeight < need) box.style.minHeight = (box.offsetHeight + need - sc.scrollHeight) + 'px';
    sc.scrollTop = y;
  });
}
  window.rzSinSaltos = sinSaltos;
})();
