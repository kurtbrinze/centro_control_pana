/* Rinze · reglas generales de tablas y gráficas para todas las apps del Centro de Control.
   Se carga en cada app junto con rinze-tema.css (https://centrocontrolpana.vercel.app/tema/rz-tablas.js).
   1. Columnas a voluntad: en cualquier tabla con un encabezado de una fila, se arrastra el encabezado
      para mover la columna y se toca para ordenar las filas (▲ / ▼). El orden de columnas queda guardado
      en ese equipo por app y por tabla; doble clic en un encabezado vuelve al orden original.
   2. Compartir gráficas: cada gráfica (canvas) lleva un botón pequeño con el ícono de compartir que manda
      la imagen al menú Compartir del sistema (WhatsApp u otra app); si el equipo no lo tiene, la copia.
   Una tabla o gráfica queda fuera con el atributo data-rz-no (en ella o en un contenedor). Las tablas
   que ya traen su propio manejo de columnas (data-tabla) también quedan fuera. */
(function () {
  'use strict';
  if (window.RZTablas) return;
  const PATH = location.host + location.pathname.replace(/index\.html$/, '');
  const lee = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const pon = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const ORD = {}; // orden de filas de la sesión, por tabla

  const css = document.createElement('style');
  css.textContent = `th.rz-th{cursor:pointer;user-select:none}th.rz-th.rz-sobre{box-shadow:inset 3px 0 0 var(--rz-warn,#FBBF24)}th.rz-th .rz-o{font-size:9px;margin-left:4px;opacity:.8}
  .rz-comp{position:absolute;top:6px;right:6px;z-index:3;width:28px;height:28px;border-radius:50%;border:1px solid var(--rz-elev-borde,#323741);background:var(--rz-elev,#1F232B);color:var(--rz-tx,#F3F4F6);display:flex;align-items:center;justify-content:center;cursor:pointer;opacity:.75;padding:0}
  .rz-comp:hover{opacity:1}.rz-comp svg{width:15px;height:15px}.rz-comp.ok{color:var(--rz-ok,#4ADE80);border-color:var(--rz-ok,#4ADE80)}`;
  document.head.appendChild(css);
  const ICONO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l5 5-5 5"/><path d="M20 10h-7a8 8 0 0 0-8 8v1"/></svg>';

  /* ---------- tablas ---------- */
  const fuera = (el) => !!el.closest('[data-rz-no],[data-tabla]');
  function encabezado(t) {
    if (!t.tHead || t.tHead.rows.length !== 1) return null;
    const ths = [...t.tHead.rows[0].cells];
    if (ths.length < 2 || ths.some((c) => c.colSpan > 1 || c.rowSpan > 1)) return null;
    return ths;
  }
  const etiqueta = (th) => (th.dataset.rzEt != null ? th.dataset.rzEt : (th.dataset.rzEt = th.textContent.replace(/[▲▼]/g, '').replace(/\s+/g, ' ').trim()));
  function claveTabla(ths) { const cont = {}; return PATH + '|' + ths.map((th) => { const e = etiqueta(th); cont[e] = (cont[e] || 0) + 1; return e + (cont[e] > 1 ? '#' + cont[e] : ''); }).join('¦'); }
  function idsDe(ths) { const cont = {}; return ths.map((th) => { const e = etiqueta(th); cont[e] = (cont[e] || 0) + 1; return e + (cont[e] > 1 ? '#' + cont[e] : ''); }); }
  /* Reordena las celdas de una fila según perm (perm[i] = posición actual de la columna que va en i). */
  function moverFila(tr, perm) {
    const cs = [...tr.cells];
    if (cs.length !== perm.length || cs.some((c) => c.colSpan > 1)) return;
    perm.forEach((j) => tr.appendChild(cs[j]));
  }
  function aplicarOrden(t, deseado) {
    const ths = encabezado(t); if (!ths) return;
    const ids = idsDe(ths);
    const dz = deseado.filter((x) => ids.includes(x)).concat(ids.filter((x) => !deseado.includes(x)));
    if (dz.join('¦') === ids.join('¦')) return;
    const perm = dz.map((x) => ids.indexOf(x));
    for (const tr of t.rows) { moverFila(tr, perm); tr.dataset.rzOk = '1'; }
  }
  const numero = (s) => { const t = String(s).replace(/[Q$,%\su]/g, '').replace(/[−–]/g, '-'); if (t === '' || t === '—' || t === '-') return null; const n = Number(t); return isFinite(n) ? n : NaN; };
  function ordenarFilas(t, col, dir) {
    const tb = t.tBodies[0]; if (!tb) return;
    const filas = [...tb.rows];
    const n = encabezado(t).length;
    const fija = (tr) => tr.cells.length !== n || [...tr.cells].some((c) => c.colSpan > 1) || /\btot/.test(tr.className) || /^total\b/i.test((tr.cells[0] || {}).textContent || '');
    const mov = filas.filter((tr) => !fija(tr)), fijas = filas.filter(fija);
    const val = (tr) => { const c = tr.cells[col]; const s = c ? (c.dataset.v != null ? c.dataset.v : c.textContent.trim()) : ''; return s; };
    const todosNum = mov.every((tr) => { const v = numero(val(tr)); return v === null || !isNaN(v); });
    mov.sort((a, b) => {
      const x = val(a), y = val(b);
      if (todosNum) { const p = numero(x), q = numero(y); if (p == null && q == null) return 0; if (p == null) return 1; if (q == null) return -1; return (p - q) * dir; }
      return x.localeCompare(y, 'es', { numeric: true }) * dir;
    });
    mov.concat(fijas).forEach((tr) => tb.appendChild(tr));
  }
  function marcas(t) {
    const ths = encabezado(t); if (!ths) return;
    const k = t.dataset.rzKey, o = ORD[k];
    ths.forEach((th, i) => { let s = th.querySelector('.rz-o'); const on = o && o.id === idsDe(ths)[i]; if (on) { if (!s) { s = document.createElement('span'); s.className = 'rz-o'; th.appendChild(s); } s.textContent = o.dir > 0 ? '▲' : '▼'; } else if (s) s.remove(); });
  }
  function aplicarSort(t) {
    const o = ORD[t.dataset.rzKey]; if (!o) return;
    const ths = encabezado(t); const i = idsDe(ths).indexOf(o.id); if (i < 0) return;
    ordenarFilas(t, i, o.dir); marcas(t);
  }
  let arr = null;
  function mejorar(t) {
    if (t.dataset.rzKey || fuera(t)) return;
    const ths = encabezado(t); if (!ths) return;
    const k = claveTabla(ths); t.dataset.rzKey = k; t.dataset.rzOrig = JSON.stringify(idsDe(ths));
    const guard = lee('rz.cols:' + k, null);
    if (Array.isArray(guard)) aplicarOrden(t, guard);
    for (const tr of t.rows) tr.dataset.rzOk = '1';
    aplicarSort(t);
    for (const th of encabezado(t)) {
      if (th.querySelector('a,button,input,select')) continue;
      th.classList.add('rz-th'); th.draggable = true;
      if (!th.title) th.title = 'Arrastra para mover la columna · toca para ordenar · doble clic: orden original';
      th.addEventListener('dragstart', (e) => { arr = { t, id: idsDe(encabezado(t))[[...th.parentNode.cells].indexOf(th)] }; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', ''); } catch (_) {} th.style.opacity = '.5'; });
      th.addEventListener('dragend', () => { th.style.opacity = ''; arr = null; });
      th.addEventListener('dragover', (e) => { if (arr && arr.t === t) { e.preventDefault(); th.classList.add('rz-sobre'); } });
      th.addEventListener('dragleave', () => th.classList.remove('rz-sobre'));
      th.addEventListener('drop', (e) => {
        e.preventDefault(); th.classList.remove('rz-sobre'); if (!arr || arr.t !== t) return;
        const ids = idsDe(encabezado(t)), destino = ids[[...th.parentNode.cells].indexOf(th)];
        if (destino === arr.id) return;
        const nuevo = ids.filter((x) => x !== arr.id); nuevo.splice(nuevo.indexOf(destino), 0, arr.id);
        aplicarOrden(t, nuevo); pon('rz.cols:' + k, nuevo); arr = null;
      });
      th.addEventListener('click', (e) => {
        if (e.detail > 1) return;
        const ths2 = encabezado(t), i = [...th.parentNode.cells].indexOf(th), id = idsDe(ths2)[i];
        const o = ORD[k]; ORD[k] = { id, dir: o && o.id === id ? -o.dir : 1 };
        ordenarFilas(t, i, ORD[k].dir); marcas(t);
      });
      th.addEventListener('dblclick', () => { pon('rz.cols:' + k, null); delete ORD[k]; aplicarOrden(t, JSON.parse(t.dataset.rzOrig)); marcas(t); });
    }
  }
  /* Filas que la app agrega después a una tabla ya mejorada: se acomodan al orden guardado. */
  function revisarFilas(t) {
    const guard = lee('rz.cols:' + t.dataset.rzKey, null); if (!Array.isArray(guard)) return;
    const ths = encabezado(t); if (!ths) return;
    const ids = idsDe(ths), orig = JSON.parse(t.dataset.rzOrig);
    if (ids.join('¦') === orig.join('¦')) return;
    const perm = ids.map((x) => orig.indexOf(x));
    for (const tb of t.tBodies) for (const tr of tb.rows) { if (tr.dataset.rzOk) continue; tr.dataset.rzOk = '1'; moverFila(tr, perm); }
  }

  /* ---------- gráficas ---------- */
  function fondoDe(el) {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c; }
    return getComputedStyle(document.body).backgroundColor || '#fff';
  }
  function tituloDe(cv) {
    for (let e = cv.parentElement, n = 0; e && n < 5; e = e.parentElement, n++) { const h = e.querySelector('h1,h2,h3,h4'); if (h && h.textContent.trim()) return h.textContent.replace(/\s+/g, ' ').trim(); }
    return document.title || 'Gráfica';
  }
  async function compartir(cv, b) {
    const tit = tituloDe(cv), K = 1, pad = 16, th = 34;
    const out = document.createElement('canvas'); out.width = cv.width + pad * 2; out.height = cv.height + pad * 2 + th;
    const g = out.getContext('2d'); g.fillStyle = fondoDe(cv); g.fillRect(0, 0, out.width, out.height);
    const esc = cv.width / Math.max(1, cv.clientWidth);
    g.fillStyle = getComputedStyle(cv.closest('section,div') || document.body).color || '#111';
    g.font = `bold ${Math.round(15 * esc)}px system-ui,Arial`; g.textBaseline = 'middle'; g.fillText(tit, pad, pad + th / 2 * K);
    g.drawImage(cv, pad, pad + th);
    const blob = await new Promise((r) => out.toBlob(r, 'image/png'));
    const nombre = tit.replace(/[\\/:*?"<>|·]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) + '.png';
    const file = new File([blob], nombre, { type: 'image/png' });
    const listo = () => { b.classList.add('ok'); setTimeout(() => b.classList.remove('ok'), 1800); };
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: tit }); listo(); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); b.title = 'Imagen copiada: pégala en WhatsApp con Ctrl+V'; listo(); return; } catch (_) {}
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); listo();
  }
  function botonGrafica(cv) {
    if (cv.dataset.rzComp || fuera(cv) || cv.closest('dialog')) return;
    if (cv.offsetWidth < 200 || cv.offsetHeight < 110) return;
    cv.dataset.rzComp = '1';
    const p = cv.parentElement; if (getComputedStyle(p).position === 'static') p.style.position = 'relative';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'rz-comp'; b.title = 'Compartir gráfica'; b.setAttribute('aria-label', 'Compartir gráfica'); b.innerHTML = ICONO;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); compartir(cv, b); });
    p.appendChild(b);
  }

  /* ---------- vigilar la página ---------- */
  let pend = false;
  function revisar() {
    pend = false;
    document.querySelectorAll('table').forEach((t) => { if (!t.dataset.rzKey) mejorar(t); else revisarFilas(t); });
    document.querySelectorAll('canvas').forEach(botonGrafica);
  }
  const pedir = () => { if (!pend) { pend = true; requestAnimationFrame(() => setTimeout(revisar, 30)); } };
  function iniciar() { revisar(); new MutationObserver(pedir).observe(document.body, { childList: true, subtree: true }); setInterval(() => document.querySelectorAll('canvas:not([data-rz-comp])').forEach(botonGrafica), 1500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
  window.RZTablas = { icono: ICONO, compartirCanvas: compartir, revisar };
})();
