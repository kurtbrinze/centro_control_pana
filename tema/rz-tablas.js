/* Rinze · reglas generales de tablas y gráficas para todas las apps del Centro de Control.
   Se carga en cada app junto con rinze-tema.css (https://centrocontrolpana.vercel.app/tema/rz-tablas.js).
   1. Columnas a voluntad: en cualquier tabla con un encabezado de una fila, se arrastra el encabezado
      para mover la columna y se toca para ordenar las filas (▲ / ▼). El orden de columnas queda guardado
      en ese equipo por app y por tabla; doble clic en un encabezado vuelve al orden original.
   3. Sin saltos: al escribir, cambiar un botón o modificar datos la pantalla no se mueve (ver abajo).
   2. Compartir gráficas: cada gráfica (canvas) lleva un botón pequeño con el ícono de compartir que manda
      la imagen al menú Compartir del sistema (WhatsApp u otra app); si el equipo no lo tiene, la copia.
   4. Botones fijos en tablas: los botones dentro de una celda (estados, selecciones, ✓/P, Guardar…) toman
      el tamaño que tienen la primera vez que se ven y ya no cambian de ancho ni de alto al cambiar su texto;
      si el texto nuevo no cabe, se achica la letra. Así la columna no salta. Fuera con data-rz-libre.
   5. Columnas de ancho fijo: cada tabla se mide una vez, con datos, y conserva esos anchos exactos al
      volver a dibujarse. Una columna sólo crece si su contenido no cabe. Las filas tampoco cambian de alto mientras se escribe.
      Se vuelve a medir si cambia el tamaño de la ventana. Fuera con data-rz-libre.
   Una tabla o gráfica queda fuera con el atributo data-rz-no (en ella o en un contenedor). Las tablas
   que ya traen su propio manejo de columnas (data-tabla) también quedan fuera. */
(function () {
  'use strict';
  if (window.RZTablas) return;
  /* Fechas dd/mm/aaaa en todos los campos de fecha (rz-fechas.js, junto a este archivo). */
  try {
    if (!window.RZFechas && !document.querySelector('script[data-rz-fechas]')) {
      const yo = document.currentScript && document.currentScript.src;
      const s = document.createElement('script');
      s.src = (yo ? yo.replace(/rz-tablas\.js.*$/, '') : 'https://centrocontrolpana.vercel.app/tema/') + 'rz-fechas.js';
      s.dataset.rzFechas = '1';
      (document.head || document.documentElement).appendChild(s);
    }
  } catch (_) {}
  const PATH = location.host + location.pathname.replace(/index\.html$/, '');
  const lee = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const pon = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const ORD = {}; // orden de filas de la sesión, por tabla

  const css = document.createElement('style');
  css.textContent = `th.rz-th{cursor:pointer;user-select:none}th.rz-th.rz-sobre{box-shadow:inset 3px 0 0 var(--rz-warn,#FBBF24)}th.rz-th .rz-o{font-size:9px;margin-left:4px;opacity:.8}
  .rz-comp{position:absolute;top:6px;right:6px;z-index:3;width:28px;height:28px;border-radius:50%;border:1px solid var(--rz-elev-borde,#323741);background:var(--rz-elev,#1F232B);color:var(--rz-tx,#F3F4F6);display:flex;align-items:center;justify-content:center;cursor:pointer;opacity:.75;padding:0}
.rz-fijo{white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis;box-sizing:border-box!important;flex:none!important}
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
  const MES_O = { ENE: 1, FEB: 2, MAR: 3, ABR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, SEP: 9, OCT: 10, NOV: 11, DIC: 12 };
  /** "VIE 11/DIC", "11/DIC/2026", "11/12/2026", "11/12" → clave ordenable (sin año, el año actual). */
  function fechaClave(s) {
    const m = /^(?:[A-Za-zÁÉÍÓÚáéíóú]{2,4}\.?\s+)?(\d{1,2})\/(\d{1,2}|[A-Za-z]{3})(?:\/(\d{2,4}))?(?:\s.*)?$/.exec(String(s).trim()); if (!m) return null;
    const mes = /\d/.test(m[2]) ? +m[2] : MES_O[m[2].toUpperCase()]; if (!mes || mes > 12) return null;
    let y; if (m[3]) { y = +m[3]; if (y < 100) y += 2000; }
    else { const h = new Date(), mh = h.getMonth() + 1; y = h.getFullYear() + (mes < mh - 6 ? 1 : mes > mh + 6 ? -1 : 0); }  // sin año: la fecha más cercana a hoy
    return y * 10000 + mes * 100 + +m[1];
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
    /* Fechas (11/DIC/2026, VIE 11/DIC, 11/12/2026): se ordenan por fecha, no por texto. */
    const todasFecha = !todosNum && mov.some((tr) => fechaClave(val(tr))) && mov.every((tr) => { const v = val(tr); return !v || v === '—' || fechaClave(v); });
    mov.sort((a, b) => {
      const x = val(a), y = val(b);
      if (todasFecha) { const p = fechaClave(x), q = fechaClave(y); if (!p && !q) return 0; if (!p) return 1; if (!q) return -1; return (p < q ? -1 : p > q ? 1 : 0) * dir; }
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


  /* ---------- 3. Sin saltos (para todas las apps) ----------
     Regla general: al escribir en una tabla, cambiar el estado de un botón o modificar datos, la pantalla
     NO se mueve. Al tocar o cambiar algo se toma una foto de dónde está todo (la página, las cajas con
     scroll y el elemento tocado). Si en los dos segundos y medio siguientes la app vuelve a dibujar esa parte, se
     devuelve todo a su lugar: el elemento tocado queda en el mismo punto de la pantalla, las tablas con su
     scroll y el foco en el mismo campo. Si la persona se desplaza a propósito, se suelta.
     Fuera de esto: data-rz-salta en el elemento o en un contenedor. */
  const SS = { foto: null, hasta: 0, obs: null, minH: false };
  const selDe = (el) => {
    if (!el || !el.getAttribute) return null;
    if (el.id) return '#' + CSS.escape(el.id);
    const at = [...el.attributes].filter((a) => a.name.startsWith('data-') && !a.name.startsWith('data-rz'));
    if (at.length) return el.tagName.toLowerCase() + at.map((a) => '[' + a.name + '="' + CSS.escape(a.value) + '"]').join('');
    if (el.name) return el.tagName.toLowerCase() + '[name="' + CSS.escape(el.name) + '"]';
    return null;
  };
  /* Dirección de un elemento sin id ni data-: su camino desde el ancestro más cercano que sí lo tiene. */
  function camino(el) {
    const pasos = [];
    for (let x = el; x && x !== document.body; x = x.parentElement) {
      const s = selDe(x); if (s) { pasos.unshift(s); return pasos; }
      const p = x.parentElement; if (!p) break;
      pasos.unshift(':scope > ' + x.tagName.toLowerCase() + ':nth-of-type(' + ([...p.children].filter((c) => c.tagName === x.tagName).indexOf(x) + 1) + ')');
    }
    pasos.unshift('body'); return pasos;
  }
  function buscar(pasos) {
    try {
      let el = pasos[0] === 'body' ? document.body : document.querySelector(pasos[0]);
      for (let i = 1; el && i < pasos.length; i++) el = el.querySelector(pasos[i]);
      return el || null;
    } catch (_) { return null; }
  }
  const conScroll = (el) => { if (!el || el === document.body || el === document.documentElement) return false; const cs = getComputedStyle(el); return /(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1); };
  const pagina = () => document.scrollingElement || document.documentElement;
  function tomarFoto(t) {
    if (!t || !t.closest || t.closest('[data-rz-salta]') || t.closest('dialog,[role=dialog],.modal')) return;
    if (t.matches && t.matches('input[type=file]')) return;
    let a = t; while (a && a !== document.body && !selDe(a)) a = a.parentElement;
    if (!a || a === document.body) a = t;
    const r = a.getBoundingClientRect(); if (!r.width && !r.height) return;
    const cajas = [];
    for (let p = t.parentElement; p && p !== document.body; p = p.parentElement) if (conScroll(p)) cajas.push({ el: p, ruta: camino(p), y: p.scrollTop, x: p.scrollLeft });
    const ae = document.activeElement;
    let rango = null; try { if (ae && ae !== document.body && 'selectionStart' in ae && ae.selectionStart != null) rango = [ae.selectionStart, ae.selectionEnd]; } catch (_) {}
    const sc = pagina(), sig = SS.foto && SS.foto.siguiente && SS.foto.ancla === a && Date.now() < SS.hasta ? SS.foto.siguiente : 0;
    SS.foto = { ancla: a, ruta: camino(a), top: r.top, left: r.left, cajas, py: sc.scrollTop, px: sc.scrollLeft,
      // En «change» el campo ya perdió el foco: se toma el que cambió (o el de la foto anterior).
      foco: ae && ae !== document.body ? { el: ae, ruta: camino(ae), rango } : (SS.foto && SS.foto.foco && Date.now() < SS.hasta && SS.foto.ancla === a ? SS.foto.foco : (/input|select|textarea/i.test(t.tagName) ? { el: t, ruta: camino(t), rango: null } : null)), siguiente: sig };
    SS.hasta = Date.now() + 2500;
    // Mientras dura, la página no se encoge de golpe (si se encoge, el navegador sube la vista sola).
    document.body.style.minHeight = document.body.scrollHeight + 'px'; SS.minH = true;
    vigilar();
  }
  function soltarMin() {
    if (!SS.minH) return;
    const sc = pagina(), y = sc.scrollTop; document.body.style.minHeight = ''; SS.minH = false;
    if (sc.scrollHeight - sc.clientHeight < y) { document.body.style.minHeight = (y + sc.clientHeight) + 'px'; SS.minH = true; } // aún hace falta: se suelta al desplazarse
  }
  function reponer() {
    const f = SS.foto; if (!f) return;
    if (Date.now() > SS.hasta) { SS.foto = null; soltarMin(); return; }
    const sc = pagina();
    f.cajas.forEach((c) => {
      const el = c.el.isConnected ? c.el : buscar(c.ruta);
      if (el && (Math.abs(el.scrollTop - c.y) > 1 || Math.abs(el.scrollLeft - c.x) > 1)) { el.scrollTop = c.y; el.scrollLeft = c.x; }
    });
    const a = f.ancla.isConnected ? f.ancla : buscar(f.ruta);
    if (a) {
      const r = a.getBoundingClientRect();
      if (r.width || r.height) {
        let dy = r.top - f.top, dx = r.left - f.left;
        for (let p = a.parentElement; p && p !== document.body && (Math.abs(dy) > 1 || Math.abs(dx) > 1); p = p.parentElement) {
          if (!conScroll(p)) continue;
          const y0 = p.scrollTop, x0 = p.scrollLeft; p.scrollTop += dy; p.scrollLeft += dx; dy -= p.scrollTop - y0; dx -= p.scrollLeft - x0;
        }
        if (Math.abs(dy) > 1) sc.scrollTop += dy;
      }
    } else if (Math.abs(sc.scrollTop - f.py) > 1) sc.scrollTop = f.py;
    const sinFoco = !document.activeElement || document.activeElement === document.body;
    if (f.foco && sinFoco) {
      // Si iba con Tab al siguiente campo, se va al siguiente; si no, vuelve al mismo.
      let e = f.foco.el.isConnected ? f.foco.el : buscar(f.foco.ruta);
      if (e && f.siguiente) { const cs = [...document.querySelectorAll('input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null); const i = cs.indexOf(e); if (i >= 0 && cs[i + f.siguiente]) e = cs[i + f.siguiente]; }
      if (e && e.focus) try { e.focus({ preventScroll: true }); if (f.foco.rango && e.setSelectionRange && !f.siguiente) e.setSelectionRange(f.foco.rango[0], f.foco.rango[1]); else if (f.siguiente && e.select && /input/i.test(e.tagName)) e.select(); f.foco = { el: e, ruta: camino(e), rango: null }; f.siguiente = 0; } catch (_) {}
    }
  }
  let ssPend = false;
  function vigilar() {
    if (SS.obs) return;
    SS.obs = new MutationObserver(() => {
      if (!SS.foto) return;
      reponer();
      if (!ssPend) { ssPend = true; requestAnimationFrame(() => { ssPend = false; reponer(); }); setTimeout(reponer, 80); setTimeout(reponer, 250); }
    });
    SS.obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  const soltar = () => { if (SS.foto) SS.foto = null; if (SS.minH) { document.body.style.minHeight = ''; SS.minH = false; } };
  document.addEventListener('pointerdown', (e) => {
    // Antes de que el botón cambie: fijar el tamaño que tiene ahora (por si la tabla estaba oculta al dibujarse).
    try { const t = e.target.closest && e.target.closest('table'); if (t) fijarBotones(t); } catch (_) {}
    if (e.button === 0 || e.pointerType !== 'mouse') tomarFoto(e.target);
  }, true);
  document.addEventListener('change', (e) => tomarFoto(e.target), true);
  document.addEventListener('input', (e) => tomarFoto(e.target), true);
  document.addEventListener('keydown', (e) => {
    if (['PageUp', 'PageDown', 'Home', 'End'].includes(e.key) && !/input|textarea|select/i.test(e.target.tagName)) return soltar();
    if (e.key === 'Enter' || e.key === ' ') tomarFoto(e.target);
    if (e.key === 'Tab' && /input|select|textarea/i.test(e.target.tagName)) { tomarFoto(e.target); if (SS.foto) SS.foto.siguiente = e.shiftKey ? -1 : 1; }
  }, true);
  ['wheel', 'touchmove'].forEach((ev) => document.addEventListener(ev, soltar, { passive: true, capture: true }));
  /* Si la app se desplaza a propósito (scrollIntoView, scrollTo), manda la app. */
  ['scrollIntoView'].forEach((m) => { const o = Element.prototype[m]; if (o) Element.prototype[m] = function (...x) { soltar(); return o.apply(this, x); }; });
  ['scrollTo', 'scroll', 'scrollBy'].forEach((m) => { const o = window[m]; if (typeof o === 'function') window[m] = function (...x) {
    // Volver al mismo lugar (como hacen algunas apps al repintar) no es desplazarse a propósito.
    const top = m === 'scrollBy' ? null : (typeof x[0] === 'object' && x[0] ? x[0].top : x[1]);
    if (!(SS.foto && m !== 'scrollBy' && top != null && Math.abs(top - SS.foto.py) <= 2)) soltar();
    return o.apply(window, x);
  }; });
  /* Si el foco pasa a otro campo (Enter, Tab, flechas), la referencia es ese campo, donde quedó. */
  document.addEventListener('focusin', (e) => { if (SS.foto && e.target !== SS.foto.ancla && e.target.isConnected && !(SS.foto.foco && e.target === SS.foto.foco.el)) setTimeout(() => { if (SS.foto && document.activeElement === e.target) tomarFoto(e.target); }, 0); }, true);
  /* Mover con las flechas entre campos sí cambia de lugar a propósito: se suelta. */
  document.addEventListener('keydown', (e) => { if (/^Arrow/.test(e.key) && SS.foto && /input|select|textarea/i.test(e.target.tagName)) SS.foto = null; }, true);



  /* ---------- columnas de ancho fijo ----------
     La primera vez que una tabla tiene datos se mide como la reparte el navegador y desde ahí queda con
     esos anchos exactos (table-layout: fixed + <colgroup>). Al repintarse recibe los mismos anchos antes
     de que se dibuje, así que ninguna columna se corre por mucho que cambien los números o los textos.
     Sólo si algo de verdad no cabe, esa columna crece tomando el espacio de las que tienen de sobra. */
  const ANCHO = new Map(); // tabla → { w: anchos de cada columna, base: lo que ya se salía, filas, caja }
  let tDato = 0;
  ['input', 'change'].forEach((ev) => document.addEventListener(ev, (e) => { if (e.target.closest && e.target.closest('table')) tDato = Date.now(); }, true));
  /* Celdas que dan el ancho de cada columna: una fila sin celdas combinadas. */
  function filaGuia(t) {
    const f0 = t.rows[0]; if (!f0) return null;
    const visibles = (r) => [...r.cells].filter((c) => c.offsetWidth > 0);
    const n = visibles(f0).reduce((a, c) => a + c.colSpan, 0);
    for (const tb of t.tBodies) for (let i = 0; i < Math.min(tb.rows.length, 60); i++) {
      const cs = visibles(tb.rows[i]);
      if (cs.length === n && cs.every((c) => c.colSpan === 1)) return cs;
    }
    return null;
  }
  function claveAnchos(t) {
    const hs = t.tHead ? [...t.tHead.rows].map((r) => [...r.cells].map((c) => etiqueta(c).slice(0, 24) + (c.colSpan > 1 ? '*' + c.colSpan : '')).join('¦')).join('‖') : '';
    const k = PATH + '|' + (t.id || t.dataset.anchos || '') + '|' + hs;
    // Varias tablas iguales en la pantalla (una tarjeta por cliente, por ejemplo): cada una con lo suyo.
    let n = 0;
    for (const x of document.querySelectorAll('table')) { if (x === t) break; if (x.offsetParent && x.id === t.id && x.dataset.rzAk === k) n++; }
    return [k, k + '|' + n];
  }
  function soltarAnchos(t) {
    const g = t.querySelector(':scope > colgroup[data-rz-cols]'); if (g) g.remove();
    if (t.dataset.rzAnchos) { t.style.tableLayout = ''; t.style.width = t.dataset.rzW0 || ''; delete t.dataset.rzAnchos; delete t.dataset.rzW0; }
  }
  function ponerAnchos(t, k, w) {
    const total = w.reduce((a, b) => a + b, 0), firma = k + '|' + w.join(',');
    const g0 = t.querySelector(':scope > colgroup[data-rz-cols]');
    if (g0 && t.dataset.rzAnchos === firma) return;
    if (!t.dataset.rzAnchos) t.dataset.rzW0 = t.style.width || '';
    const g = g0 || document.createElement('colgroup');
    g.dataset.rzCols = '1';
    g.innerHTML = w.map((x) => `<col style="width:${x}px">`).join('');
    if (!g0) t.insertBefore(g, t.caption ? t.caption.nextSibling : t.firstChild);
    t.style.tableLayout = 'fixed'; t.style.width = total + 'px';
    t.dataset.rzAnchos = firma;
  }
  const sale = (c) => c.scrollWidth - c.clientWidth;
  /* Cuánto se sale el contenido en cada columna (la peor celda). */
  function salidas(t, n) {
    const m = new Array(n).fill(0); let vistas = 0;
    for (const r of t.rows) {
      if (++vistas > 400) break;
      let i = 0;
      for (const c of r.cells) { if (!c.offsetWidth) continue; if (c.colSpan === 1 && i < n && c.rowSpan === 1) { const s = sale(c); if (s > m[i]) m[i] = s; } i += c.colSpan; }
    }
    return m;
  }
  /* Espacio libre de cada columna: lo que sobra en su celda más llena. */
  function sobras(t, n) {
    const m = new Array(n).fill(Infinity), rg = document.createRange(); let vistas = 0;
    for (const r of t.rows) {
      if (++vistas > 400) break;
      let i = 0;
      for (const c of r.cells) {
        if (!c.offsetWidth) continue;
        if (c.colSpan === 1 && i < n) {
          rg.selectNodeContents(c); const cs = getComputedStyle(c);
          const libre = c.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - rg.getBoundingClientRect().width;
          if (libre < m[i]) m[i] = libre;
        }
        i += c.colSpan;
      }
    }
    return m.map((x) => (x === Infinity ? 0 : Math.max(0, x - 4)));
  }
  function anchosEstables(t) {
    if (t.closest('[data-rz-libre]') || !t.offsetParent || t.parentElement.closest('table')) return;
    const propio = t.querySelector(':scope > colgroup:not([data-rz-cols])');
    if (propio || (!t.dataset.rzAnchos && getComputedStyle(t).tableLayout === 'fixed')) return; // ya trae sus anchos
    const [ak, k] = claveAnchos(t); t.dataset.rzAk = ak;
    if (t.dataset.rzAnchos && !t.dataset.rzAnchos.startsWith(k + '|')) soltarAnchos(t);
    const guia = filaGuia(t); if (!guia) { soltarAnchos(t); return; }
    const n = guia.length, caja = t.parentElement.clientWidth, filas = t.rows.length;
    let m = ANCHO.get(k);
    // Se vuelve a medir si llegaron datos nuevos (muchas más filas) y no es por estar escribiendo.
    if (m && (m.w.length !== n || Math.abs(m.caja - caja) > 24 || (filas > m.filas * 2 + 3 && Date.now() - tDato > 2000))) { m = null; soltarAnchos(t); }
    if (!m) {
      soltarAnchos(t);
      const g = filaGuia(t); if (!g) return;
      const w = g.map((c) => Math.round(c.getBoundingClientRect().width * 100) / 100);
      if (w.some((x) => !x)) return;
      m = { w, base: salidas(t, n), filas, caja };
      ANCHO.set(k, m);
      ponerAnchos(t, k, m.w);
      return;
    }
    ponerAnchos(t, k, m.w);
    const falta = salidas(t, n).map((s, i) => (s > m.base[i] + 1 ? s - m.base[i] + 6 : 0));
    if (!falta.some(Boolean)) return;
    let libre = sobras(t, n).map((x, i) => (falta[i] ? 0 : x));
    const w = m.w.slice();
    falta.forEach((f, i) => {
      if (!f) return;
      w[i] += f;
      let q = f;
      while (q > 0.5) { const j = libre.indexOf(Math.max(...libre)); if (j < 0 || libre[j] < 1) break; const d = Math.min(q, libre[j]); w[j] -= d; libre[j] -= d; q -= d; }
    });
    m.w = w.map((x) => Math.round(x * 100) / 100);
    ponerAnchos(t, k, m.w);
  }
  /* ---------- filas que no cambian de alto al escribir ----------
     Mientras se están ingresando datos en una tabla, cada fila conserva el alto más grande que ha tenido:
     si un texto pequeño aparece y desaparece debajo de un número, las filas de abajo no suben ni bajan. */
  const ALTO = new Map(); // tabla → { fila: alto }
  function altosEstables(t) {
    if (!t.dataset.rzAk || !t.dataset.rzAnchos || !t.offsetParent) return;
    const k = t.dataset.rzAnchos.split('|').slice(0, -1).join('|');
    const rs = [...t.rows].filter((r) => r.parentElement.tagName !== 'THEAD' && r.cells.length > 1).slice(0, 400);
    const act = document.activeElement, editando = Date.now() - tDato < 3000 || (act && /INPUT|SELECT|TEXTAREA/.test(act.tagName) && t.contains(act));
    if (!editando) ALTO.delete(k);
    const m = ALTO.get(k) || {}, vez = {};
    const id = rs.map((r) => { const x = (r.dataset.fila || r.cells[0].textContent.trim().slice(0, 30)) || '-'; vez[x] = (vez[x] || 0) + 1; return x + '#' + vez[x]; });
    if (editando) rs.forEach((r, i) => { const h = m[id[i]]; if (h && r.style.height !== h + 'px') r.style.height = h + 'px'; });
    const hs = rs.map((r) => r.getBoundingClientRect().height);
    hs.forEach((h, i) => { if (h && h > (m[id[i]] || 0) + 0.3) m[id[i]] = Math.round(h * 100) / 100; });
    ALTO.set(k, m);
  }
  function remedirAnchos() {
    ANCHO.clear(); ALTO.clear();
    document.querySelectorAll('tr').forEach((x) => { if (x.style.height) x.style.height = ''; });
    const ts = [...document.querySelectorAll('table')];
    ts.forEach(soltarAnchos);
    ts.forEach((t) => { try { anchosEstables(t); } catch (_) {} });
  }
  let tAncho = null, vw = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === vw) return; // sólo cambió el alto (teclado del teléfono, por ejemplo)
    vw = window.innerWidth;
    clearTimeout(tAncho); tAncho = setTimeout(remedirAnchos, 200);
  });
  /* En papel manda el ancho de la hoja. */
  window.addEventListener('beforeprint', () => document.querySelectorAll('table').forEach(soltarAnchos));
  window.addEventListener('afterprint', () => document.querySelectorAll('table').forEach((t) => { try { anchosEstables(t); } catch (_) {} }));

  /* ---------- botones de tamaño fijo dentro de las tablas ---------- */
  const TAM = new Map(); // tabla|columna|n.º de botón → { w, h }
  const SEL_BTN = 'td button, td [role=button], td .chip, td .stb';
  function claveCol(t, td) {
    const ths = encabezado(t);
    const kt = t.dataset.rzKey || (ths ? claveTabla(ths) : PATH + '|' + (t.id || t.className || 'tabla'));
    const ids = ths ? idsDe(ths) : null;
    const col = ids && ids[td.cellIndex] != null ? ids[td.cellIndex] : 'c' + td.cellIndex;
    return kt + '|' + col;
  }
  function ajustarLetra(b) {
    b.style.fontSize = '';
    const cabe = () => { try { const r = document.createRange(); r.selectNodeContents(b); const cs = getComputedStyle(b); return r.getBoundingClientRect().width <= b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 0.5 && b.scrollWidth <= b.clientWidth; } catch (_) { return b.scrollWidth <= b.clientWidth; } };
    if (cabe()) return;
    let f = parseFloat(getComputedStyle(b).fontSize) || 13;
    while (!cabe() && f > 8) { f -= 0.5; b.style.fontSize = f + 'px'; }
  }
  /* Cuando terminan de cargar las letras, los tamaños se vuelven a medir (con otra letra el texto mide distinto). */
  function soltarFijos() {
    TAM.clear();
    document.querySelectorAll('.rz-fijo').forEach((b) => { ['width', 'minWidth', 'maxWidth', 'height', 'minHeight', 'maxHeight', 'fontSize'].forEach((p) => { b.style[p] = ''; }); b.classList.remove('rz-fijo'); delete b.dataset.rzFijo; });
    document.querySelectorAll('table').forEach((t) => { try { fijarBotones(t); } catch (_) {} });
  }
  try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setTimeout(() => { soltarFijos(); remedirAnchos(); }, 50)); } catch (_) {}
  function fijarBotones(t) {
    if (t.closest('[data-rz-libre]')) return;
    const bs = t.querySelectorAll(SEL_BTN); if (!bs.length) return;
    const nuevos = [];
    bs.forEach((b) => {
      if (b.closest('[data-rz-libre]') || b.classList.contains('rz-comp')) return;
      const td = b.closest('td'); if (!td || td.closest('table') !== t) return;
      if (b.dataset.rzFijo) { if (b.dataset.rzTxt !== b.textContent) { b.dataset.rzTxt = b.textContent; if (b.dataset.rzTit) b.title = b.textContent.trim(); ajustarLetra(b); } return; }
      const k = claveCol(t, td) + '|' + [...td.querySelectorAll(SEL_BTN)].indexOf(b);
      nuevos.push([b, k]);
    });
    // Medir primero (sin tocar nada) y luego fijar, para no forzar el dibujo en cada botón.
    // Ancho natural: lo que mide, o lo que necesita su texto si ya viene recortado.
    const anchoTexto = (b) => { try { const r = document.createRange(); r.selectNodeContents(b); const cs = getComputedStyle(b); return r.getBoundingClientRect().width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth); } catch (_) { return 0; } };
    const med = nuevos.map(([b, k]) => [b, k, Math.ceil(Math.max(b.offsetWidth, anchoTexto(b)) + 3), b.offsetHeight]);
    med.forEach(([b, k, w, h]) => { if (!w || !h) return; const o = TAM.get(k); if (!o) TAM.set(k, { w, h }); else { if (w > o.w && !o.fijo) o.w = w; if (h > o.h && !o.fijo) o.h = h; } });
    med.forEach(([b, k, w]) => {
      const o = TAM.get(k); if (!o || !w) return;
      o.fijo = true;
      b.style.width = b.style.minWidth = b.style.maxWidth = o.w + 'px';
      b.style.height = b.style.minHeight = b.style.maxHeight = o.h + 'px';
      b.classList.add('rz-fijo'); b.dataset.rzFijo = '1'; b.dataset.rzTxt = b.textContent;
      if (!b.title && b.textContent.trim()) { b.title = b.textContent.trim(); b.dataset.rzTit = '1'; }
      ajustarLetra(b);
    });
  }

  /* ---------- vigilar la página ---------- */
  let pend = false;
  function revisar() {
    pend = false;
    document.querySelectorAll('table').forEach((t) => { if (!t.dataset.rzKey) mejorar(t); else revisarFilas(t); try { fijarBotones(t); } catch (_) {} try { anchosEstables(t); altosEstables(t); } catch (_) {} });
    document.querySelectorAll('canvas').forEach(botonGrafica);
  }
  const pedir = () => { if (!pend) { pend = true; requestAnimationFrame(() => setTimeout(revisar, 30)); } };
  /* Antes de que el navegador pinte (el observador corre antes del dibujo): las tablas que cambiaron
     recuperan sus anchos y botones, así no se alcanza a ver el salto. */
  function alInstante(recs) {
    const ts = new Set();
    for (const r of recs) {
      const n = r.target && r.target.nodeType === 1 ? r.target : r.target && r.target.parentElement;
      const t = n && n.closest && n.closest('table'); if (t) ts.add(t);
      r.addedNodes && r.addedNodes.forEach((a) => { if (a.nodeType !== 1) return; if (a.tagName === 'TABLE') ts.add(a); else a.querySelectorAll && a.querySelectorAll('table').forEach((x) => ts.add(x)); });
      if (ts.size > 40) break;
    }
    ts.forEach((t) => { try { fijarBotones(t); } catch (_) {} try { anchosEstables(t); altosEstables(t); } catch (_) {} });
  }
  function iniciar() { revisar(); new MutationObserver((recs) => { alInstante(recs); pedir(); }).observe(document.body, { childList: true, subtree: true, characterData: true }); setInterval(() => document.querySelectorAll('canvas:not([data-rz-comp])').forEach(botonGrafica), 1500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
  window.RZTablas = { icono: ICONO, compartirCanvas: compartir, revisar, sinSaltos: { foto: tomarFoto, soltar, estado: () => SS } };
})();
