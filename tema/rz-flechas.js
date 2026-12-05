/* tema/rz-flechas.js — moverse entre las casillas de una tabla con el teclado (Centro de Control).
   En cualquier tabla con <input> en sus celdas:
     ↑ / ↓ y Enter: misma columna, fila de arriba / de abajo.
     ← / →: casilla anterior / siguiente de la fila cuando el cursor está al principio / al final del texto.
   Al llegar a la casilla se selecciona su contenido para escribir encima. No desplaza la página más de lo
   necesario para que la casilla se vea. Para excluir una tabla: data-sin-flechas. */
(function () {
  'use strict';
  if (window.rzFlechas) return;
  const editable = (el) => el && el.tagName === 'INPUT' && !el.disabled && !el.readOnly && !/^(checkbox|radio|button|submit|file|date)$/i.test(el.type);
  function celdas(tr) { return [...tr.querySelectorAll('td')].filter((td) => td.querySelector('input')); }
  function ir(el) {
    if (!el) return false;
    el.focus({ preventScroll: true });
    const r = el.getBoundingClientRect(), box = el.closest('.tbox,[data-scroll]');
    if (box) {
      const b = box.getBoundingClientRect(), head = (box.querySelector('thead') || { offsetHeight: 0 }).offsetHeight;
      if (r.top < b.top + head) box.scrollTop -= (b.top + head - r.top) + 4;
      else if (r.bottom > b.bottom) box.scrollTop += (r.bottom - b.bottom) + 4;
    } else if (r.top < 60 || r.bottom > window.innerHeight - 60) el.scrollIntoView({ block: 'nearest' });
    try { el.select(); } catch (_) {}
    return true;
  }
  function vertical(inp, paso) {
    const td = inp.closest('td'), tr = td.closest('tr'), tb = tr.closest('table');
    if (!tb || tb.hasAttribute('data-sin-flechas')) return false;
    const col = celdas(tr).indexOf(td);
    const filas = [...tb.querySelectorAll('tbody tr')];
    for (let i = filas.indexOf(tr) + paso; i >= 0 && i < filas.length; i += paso) {
      const cs = celdas(filas[i]); if (!cs.length) continue;
      const dest = (cs[col] || cs[cs.length - 1]).querySelector('input');
      if (editable(dest)) return ir(dest);
    }
    return false;
  }
  function lateral(inp, paso) {
    const tr = inp.closest('tr'); if (!tr) return false;
    const ins = [...tr.querySelectorAll('input')].filter(editable);
    const dest = ins[ins.indexOf(inp) + paso];
    return dest ? ir(dest) : false;
  }
  document.addEventListener('keydown', (e) => {
    const inp = e.target;
    if (!editable(inp) || !inp.closest('td') || e.altKey || e.ctrlKey || e.metaKey) return;
    let hecho = false;
    if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) hecho = vertical(inp, 1);
    else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) hecho = vertical(inp, -1);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      let ini = 0, fin = 0, largo = String(inp.value).length;
      try { ini = inp.selectionStart; fin = inp.selectionEnd; } catch (_) { ini = fin = e.key === 'ArrowRight' ? largo : 0; }
      if (ini == null) ini = fin = e.key === 'ArrowRight' ? largo : 0;
      const todo = ini === 0 && fin === largo;
      if (e.key === 'ArrowRight' && (fin === largo || todo)) hecho = lateral(inp, 1);
      if (e.key === 'ArrowLeft' && (ini === 0 || todo)) hecho = lateral(inp, -1);
    }
    if (hecho) e.preventDefault();
  });
  /* Al entrar a una casilla con el mouse también se selecciona lo que tiene, para escribir encima. */
  document.addEventListener('focusin', (e) => {
    const inp = e.target;
    if (!editable(inp) || !inp.closest('td') || inp.closest('[data-sin-flechas]')) return;
    inp._rzRecien = true;
    setTimeout(() => { if (document.activeElement === inp) try { inp.select(); } catch (_) {} }, 0);
  });
  document.addEventListener('mouseup', (e) => {
    const inp = e.target;
    if (inp && inp._rzRecien) { inp._rzRecien = false; e.preventDefault(); try { inp.select(); } catch (_) {} }
  });
  document.addEventListener('focusout', (e) => { if (e.target) e.target._rzRecien = false; });
  window.rzFlechas = true;
})();
