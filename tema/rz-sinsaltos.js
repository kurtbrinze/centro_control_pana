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
function claveScroll(d, box) {
  if (d.id) return '#' + d.id;
  const cls = (d.className && typeof d.className === 'string') ? d.className.trim().split(/\s+/).sort().join('.') : '';
  const pares = Array.from(box.querySelectorAll(d.tagName)).filter(x => ((x.className && typeof x.className === 'string') ? x.className.trim().split(/\s+/).sort().join('.') : '') === cls);
  return d.tagName + '.' + cls + '@' + pares.indexOf(d);
}
function desplazable(el) {
  if (!el || el === document.body || el === document.documentElement) return false;
  const cs = getComputedStyle(el);
  return /(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth);
}
function sinSaltos(box, fn) {
  const sc = box.closest('.scroll') || document.scrollingElement;
  const ae = document.activeElement;
  const selFoco = ae && box.contains(ae) ? selDe(ae) : null;
  const sel = selFoco || anclaClic;
  const a = sel ? box.querySelector(sel) : null;
  const t0 = a ? a.getBoundingClientRect().top : null, l0 = a ? a.getBoundingClientRect().left : null, y0 = sc.scrollTop, x0 = sc.scrollLeft;
  // Scroll de las tablas y cajas internas, por una clave que no cambia aunque cambie el contenido de alrededor.
  const scr = [];
  box.querySelectorAll('*').forEach(d => { if (d.scrollTop || d.scrollLeft) scr.push([claveScroll(d, box), d.scrollTop, d.scrollLeft]); });
  // Selección dentro del campo con el foco (para seguir escribiendo donde iba).
  let selR = null; try { if (selFoco && ae && 'selectionStart' in ae) selR = [ae.selectionStart, ae.selectionEnd]; } catch (e) {}
  box.style.minHeight = box.offsetHeight + 'px';
  fn();
  scr.forEach(([k, t, l]) => {
    let d = null;
    if (k[0] === '#') d = box.querySelector(k.replace(/^#(.*)$/, (m, id) => '#' + CSS.escape(id)));
    else { const [tag, rest] = [k.slice(0, k.indexOf('.')), k.slice(k.indexOf('.') + 1)]; const at = rest.lastIndexOf('@'), cls = rest.slice(0, at), n = +rest.slice(at + 1);
      const pares = Array.from(box.querySelectorAll(tag)).filter(x => ((x.className && typeof x.className === 'string') ? x.className.trim().split(/\s+/).sort().join('.') : '') === cls); d = pares[n] || null; }
    if (d) { d.scrollTop = t; d.scrollLeft = l; }
  });
  sc.scrollTop = y0; sc.scrollLeft = x0;
  if (a) {
    const a2 = box.querySelector(sel);
    if (a2) {
      // Primero se corrige la caja con scroll que contiene al elemento; lo que falte, la página.
      let r = a2.getBoundingClientRect(), dy = r.top - t0, dx = r.left - l0;
      for (let p = a2.parentElement; p && p !== box.parentElement && (Math.abs(dy) > 0.5 || Math.abs(dx) > 0.5); p = p.parentElement) {
        if (p === sc || !desplazable(p)) continue;
        const ty = p.scrollTop, tx = p.scrollLeft; p.scrollTop += dy; p.scrollLeft += dx;
        dy -= p.scrollTop - ty; dx -= p.scrollLeft - tx;
      }
      if (Math.abs(dy) > 0.5) sc.scrollTop += dy;
    }
  }
  if (selFoco) { const f = box.querySelector(selFoco); if (f && f !== document.activeElement) try { f.focus({ preventScroll: true }); if (selR && 'setSelectionRange' in f && f.value != null) f.setSelectionRange(selR[0], selR[1]); } catch (e) {} }
  requestAnimationFrame(() => {
    const y = sc.scrollTop, need = y + sc.clientHeight;
    box.style.minHeight = '';
    if (sc.scrollHeight < need) box.style.minHeight = (box.offsetHeight + need - sc.scrollHeight) + 'px';
    sc.scrollTop = y;
  });
}
  window.rzSinSaltos = sinSaltos;
})();
