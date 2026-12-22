/* Temporadas — pantalla. Los datos y cálculos están en /tema/rz-temporadas.js (window.RZTemp),
   que también leen Control Producción y Resumen Rutas. */
(function () {
  'use strict';
  const T = window.RZTemp;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d) => Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: d || 0, maximumFractionDigits: d == null ? 2 : d });
  const lee = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const pon = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  function toast(m, ms) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms || 4500); }
  const fLarga = (f) => { if (!f) return '—'; return T.DIAS[T.dow(f)] + ' ' + RZFmt.larga(f); };

  const UI = lee('tp.ui', { tab: 'temp', sel: null, clave: null, filtro: 'todas', vista: 'dia', unidad: 'u' });
  const guardaUI = () => pon('tp.ui', UI);
  const temp = () => T.porId(UI.sel) || T.lista()[0] || null;
  let propio = false;
  function guardar(t) { propio = true; try { T.guardarTemp(t); } catch (e) { toast(e.message || String(e), 7000); } finally { propio = false; } }
  /* Guardar sin volver a dibujar la pantalla (lo usan las tablas donde se escribe). */
  const guardarLocal = guardar;

  /* ---------- barra de temporada ---------- */
  function pintarSel() {
    const L = T.lista(), t = temp();
    if (t) UI.sel = t.id;
    const n = T.nube();
    const nube = n.estado === 'ok' ? '<span class="pill g">Sincronizada</span>' : n.estado === 'sin-clave' ? '<span class="pill a" title="Pon la clave de la nube en Pedidos para compartir con la tablet">Solo en este equipo</span>' : n.estado === 'error' ? `<span class="pill r" title="${esc(n.error)}">Sin nube</span>` : '<span class="pill">…</span>';
    $('#selBar').innerHTML = L.length
      ? `<label class="muted" for="selT">Temporada</label><select id="selT">${L.map((x) => `<option value="${x.id}"${t && x.id === t.id ? ' selected' : ''}>${esc(x.nombre || 'Sin nombre')}${x.activa === false ? ' (inactiva)' : ''}</option>`).join('')}</select>
         <button class="btn sec mini" id="btnRen" title="Cambiar el nombre o la cadena de esta temporada">Renombrar</button>
         <button class="btn sec mini" id="btnNueva">+ Nueva temporada</button> ${nube}`
      : `<span class="muted">Todavía no hay temporadas.</span> <button class="btn mini" id="btnNueva">+ Nueva temporada</button> ${nube}`;
    if ($('#selT')) $('#selT').onchange = (e) => { UI.sel = e.target.value; guardaUI(); pintar(); };
    $('#btnNueva').onclick = pedirNueva;
    if ($('#btnRen')) $('#btnRen').onclick = () => { const x = temp(); if (x) pedirNueva({ editar: x }); };
  }

  /* Nueva temporada: primero se pide el nombre (y la cadena, si ya se sabe). */
  function pedirNueva(op) {
    op = op && (op.alCrear || op.editar) ? op : {};
    const ed = op.editar || null;
    if (ed) { op.nombre = ed.nombre || ''; op.cadena = ed.cadena || ''; }
    const v = document.createElement('div');
    v.className = 'tp-modal';
    v.innerHTML = `<div class="tp-caja" role="dialog" aria-modal="true" aria-labelledby="tpNT">
      <h2 id="tpNT">${ed ? 'Renombrar temporada' : 'Nueva temporada'}</h2>
      <label class="campo">Nombre de la temporada<input id="tpNom" value="${esc(op.nombre || '')}" placeholder="Navidad y Año Nuevo ${new Date().getFullYear()}" autocomplete="off"></label>
      <label class="campo">Cadena (opcional)<input id="tpCad" value="${esc(op.cadena || '')}" placeholder="La Bodegona" autocomplete="off"></label>
      <p class="msg" id="tpErr" style="min-height:1em;margin:0"></p>
      <div class="fila" style="justify-content:flex-end"><button class="btn sec" id="tpNo">Cancelar</button><button class="btn" id="tpSi">${ed ? 'Guardar' : 'Crear'}</button></div></div>`;
    document.body.appendChild(v);
    const cerrar = () => { v.remove(); document.removeEventListener('keydown', tecla); };
    const crear = () => {
      const nombre = $('#tpNom', v).value.trim().replace(/\s+/g, ' ');
      if (!nombre) { $('#tpErr', v).textContent = 'Escribe el nombre de la temporada.'; $('#tpNom', v).focus(); return; }
      if (T.lista().some((x) => (!ed || x.id !== ed.id) && (x.nombre || '').toLowerCase() === nombre.toLowerCase())) { $('#tpErr', v).textContent = 'Ya hay una temporada con ese nombre.'; $('#tpNom', v).focus(); return; }
      if (ed) {
        const x = JSON.parse(JSON.stringify(T.porId(ed.id) || ed)); x.nombre = nombre; x.cadena = $('#tpCad', v).value.trim();
        cerrar(); guardar(x); pintar(); toast('Temporada renombrada: «' + nombre + '».'); return;
      }
      const t = T.nueva({ nombre, cadena: $('#tpCad', v).value.trim() });
      cerrar();
      if (op.alCrear) { op.alCrear(t); return; }
      guardar(t); UI.sel = t.id; UI.tab = 'temp'; guardaUI(); pintar();
    };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); if (e.key === 'Enter' && v.contains(e.target)) { e.preventDefault(); crear(); } };
    document.addEventListener('keydown', tecla);
    $('#tpNo', v).onclick = cerrar; $('#tpSi', v).onclick = crear;
    v.onclick = (e) => { if (e.target === v) cerrar(); };
    setTimeout(() => { const i = $('#tpNom', v); i.focus(); i.select(); }, 0);
  }

  /* ---------- pestaña Temporada ---------- */
  const DIAS_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  function pintarTemp() {
    const t = temp(), el = $('#t-temp');
    if (!t) { el.innerHTML = '<div class="card"><h2>Crea la primera temporada</h2><p class="sub">Con «+ Nueva temporada» arriba, o importa directo el Excel de la cadena aquí abajo.</p></div><div id="impBox"></div>'; pintarImportar(); return; }
    const r = T.rango(t), rts = T.rutas(t), P = t.params || {};
    const claves = t.claves || [];
    const kpi = (k, v) => `<div class="kpi"><small>${k}</small><b>${v}</b></div>`;
    el.innerHTML = `
      <div class="card">
        <h2>Datos de la temporada</h2>
        <div class="grid4" style="margin-top:8px">
          <label class="campo">Nombre<input id="fNombre" value="${esc(t.nombre)}"></label>
          <label class="campo">Cadena<input id="fCadena" value="${esc(t.cadena)}" placeholder="La Bodegona"></label>
          <label class="campo">Ruta que es el CEDI de la cadena<select id="fCedi"><option value="">— ninguna —</option>${rts.map((x) => `<option${x === t.rutaCedi ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
          <label class="campo">Estado<select id="fActiva"><option value="1"${t.activa !== false ? ' selected' : ''}>Activa (avisa en Producción y Rutas)</option><option value="0"${t.activa === false ? ' selected' : ''}>Inactiva</option></select></label>
        </div>
        <div class="kpis" style="margin-top:12px">${kpi('Cargas', r ? T.corta(r.desde) + ' → ' + T.corta(r.hasta) : '—')}${kpi('Líneas', fmt((t.lineas || []).length, 0))}${kpi('Rutas', fmt(rts.length, 0))}${claves.map((c) => kpi(c, fmt(T.totalClave(t, c), 0))).join('')}</div>
      </div>
      <div class="card">
        <h2>Claves</h2>
        <p class="sub">Marca las que llevan <b>programa de producción</b> propio (se escribe día por día en «Programa de planta», junto con las de las otras temporadas). Las demás se calculan solas: lo que se carga cada día se produce el día anterior y pasa así a Control Producción.</p>
        ${claves.length ? `<table class="tb" style="width:auto"><thead><tr><th>Clave</th><th class="c">Programa propio</th><th class="r">Unid. por QQ</th><th class="r">Pedido total</th><th class="r">≈ QQ</th></tr></thead><tbody>
          ${claves.map((c) => `<tr><td class="b">${esc(c)}</td><td class="c"><input type="checkbox" data-prog="${esc(c)}"${T.esProgramada(t, c) ? ' checked' : ''}></td>
            <td class="r">${T.esProgramada(t, c) ? '<span class="muted" title="Se ajusta en Programa de planta">planta</span>' : `<input class="num" data-p="uxq" data-c="${esc(c)}" value="${esc((P.uxq || {})[c] ?? '')}" placeholder="${fmt(T.uxq({ params: {} }, c), 0)}">`}</td>
            <td class="r b">${fmt(T.totalClave(t, c), 0)}</td><td class="r">${fmt(T.totalClave(t, c) / T.uxq(T.esProgramada(t, c) ? T.planta() : t, c), 1)}</td></tr>`).join('')}
        </tbody></table>
        <p class="msg">Programa propio vale para todas las temporadas: esas claves se programan juntas en «Programa de planta», con su capacidad, vencimiento e inventario. Unidades por QQ en blanco = la de Rendimientos y capacidades.</p>` : '<p class="muted">Importa el Excel para traer las claves.</p>'}
      </div>
      <div class="card">
        <h2>Rutas</h2>
        <p class="sub">Las rutas (vendedores) salen del Excel y son las mismas de Resumen Rutas. Marca las que quieres ver <b>aparte</b> en los resúmenes (p. ej. la central de la cadena).</p>
        <div class="chips">${rts.map((x) => `<label class="chip${(t.rutasAparte || []).includes(x) ? ' on' : ''}"><input type="checkbox" data-aparte="${esc(x)}"${(t.rutasAparte || []).includes(x) ? ' checked' : ''}>${esc(x)}</label>`).join('') || '<span class="muted">Sin rutas todavía.</span>'}</div>
        <h3 class="sub2">Llevar a la Agenda</h3>
        <p class="sub">Las rutas marcadas aparecen en la Agenda el <b>día de entrega</b>, en «Por programar», para que no se te olvide programarlas.</p>
        <div class="chips">${rts.map((x) => `<label class="chip${(t.agendaRutas || []).includes(x) ? ' on' : ''}"><input type="checkbox" data-agenda="${esc(x)}"${(t.agendaRutas || []).includes(x) ? ' checked' : ''}>${esc(x)}</label>`).join('') || '<span class="muted">Sin rutas todavía.</span>'}</div>
      </div>
      ${tarjetaDespachos(t)}
      <div class="card"><div class="fila"><button class="btn sec" id="btnBorrar">Borrar esta temporada</button><span class="muted">Borra sus pedidos y su programa en todos los equipos.</span></div></div>`;
    // Importar Excel va dentro de la temporada: arriba si todavía no tiene pedido, al final si ya lo tiene.
    const ib = document.createElement('div'); ib.id = 'impBox';
    if ((t.lineas || []).length || libro) el.appendChild(ib); else el.insertBefore(ib, el.firstChild);
    if (libro && (t.lineas || []).length) el.insertBefore(ib, el.firstChild);
    pintarImportar();
    const cambia = (fn) => { const x = JSON.parse(JSON.stringify(temp())); x.params = x.params || {}; fn(x); guardar(x); rzSinSaltos($('#t-temp'), pintarTemp); publicar(); };
    $('#fNombre').onchange = (e) => cambia((x) => { x.nombre = e.target.value.trim(); });
    $('#fCadena').onchange = (e) => cambia((x) => { x.cadena = e.target.value.trim(); });
    $('#fCedi').onchange = (e) => cambia((x) => { x.rutaCedi = e.target.value; });
    $('#fActiva').onchange = (e) => cambia((x) => { x.activa = e.target.value === '1'; });
    $$('[data-prog]', el).forEach((i) => { i.onchange = () => { propio = true; try { T.setPlanta((pl) => { const s2 = new Set(pl.programadas || []); if (i.checked) s2.add(i.dataset.prog); else s2.delete(i.dataset.prog); pl.programadas = [...s2]; }); } finally { propio = false; } rzSinSaltos($('#t-temp'), pintarTemp); publicar(); }; });
    $$('[data-p]', el).forEach((i) => { i.onchange = () => cambia((x) => { const k = i.dataset.p, c = i.dataset.c; x.params[k] = x.params[k] || {}; const v = parseFloat(i.value); if (isFinite(v) && v > 0) x.params[k][c] = v; else delete x.params[k][c]; }); });
    $$('[data-agenda]', el).forEach((i) => { i.onchange = () => cambia((x) => { const s = new Set(x.agendaRutas || []); if (i.checked) s.add(i.dataset.agenda); else s.delete(i.dataset.agenda); x.agendaRutas = [...s]; }); });
    $$('[data-aparte]', el).forEach((i) => { i.onchange = () => cambia((x) => { const s = new Set(x.rutasAparte || []); if (i.checked) s.add(i.dataset.aparte); else s.delete(i.dataset.aparte); x.rutasAparte = [...s]; }); });
    enlazarDespachos(el);
    $('#btnBorrar').onclick = () => { if (confirm('¿Borrar la temporada «' + (t.nombre || '') + '» con sus pedidos y su programa?')) { T.borrar(t.id); UI.sel = null; guardaUI(); pintar(); } };
  }

  /* ---------- Despachos: mover fechas y editar cantidades en el app ----------
     Cada línea (tienda × entrega) guarda su valor original del Excel en `orig` la primera vez que se cambia,
     con `movido` y/o `editado`. La carga siempre queda un día antes de la entrega (sigue la producción).
     Al actualizar con un Excel nuevo se pueden conservar estos cambios. */
  const lkey = (l) => normH(l.suc) + '|' + (l.orig ? l.orig.entrega : l.entrega);
  function tarjetaDespachos(t) {
    const L = t.lineas || [], cs = t.claves || [];
    if (!L.length) return '';
    UI.dAb = UI.dAb || {};
    const porE = {}; L.forEach((l, i) => { (porE[l.entrega] = porE[l.entrega] || []).push(i); });
    const sumQ = (ix) => { const q = {}; ix.forEach((i) => Object.entries(L[i].q || {}).forEach(([c, n]) => { q[c] = (q[c] || 0) + (+n || 0); })); return q; };
    const cambios = L.filter((l) => l.orig).length, hoy = T.hoy();
    const fechas = Object.keys(porE).sort();
    const cuerpo = fechas.map((f) => {
      const ix = porE[f], abiertaF = UI.dAb['f|' + f] ?? (f >= hoy && f <= T.sumar(hoy, 7));
      const porR = {}; ix.forEach((i) => { (porR[L[i].ruta || '(sin ruta)'] = porR[L[i].ruta || '(sin ruta)'] || []).push(i); });
      const qF = sumQ(ix);
      const rutas = Object.keys(porR).sort((a, b) => a.localeCompare(b, 'es')).map((r) => {
        const ir = porR[r], q = sumQ(ir), ab = !!UI.dAb['r|' + f + '|' + r], ed = ir.some((i) => L[i].orig);
        const tiendas = ab ? ir.slice().sort((a, b) => String(L[a].suc).localeCompare(String(L[b].suc), 'es')).map((i) => { const l = L[i];
          const marca = l.orig ? `<span class="pill a" title="Original: entrega ${T.corta(l.orig.entrega)}${Object.keys(l.orig.q || {}).length ? ' · ' + cs.filter((c) => (l.orig.q || {})[c]).map((c) => c + ' ' + fmt(l.orig.q[c], 0)).join(', ') : ''}">${l.movido ? 'movido del ' + T.corta(l.orig.entrega) : 'editado'}</span>` : '';
          return `<tr class="dsp-t"><td>${esc(l.suc)} ${marca}</td><td></td>${cs.map((c) => `<td class="r"><input class="num dsp-q" inputmode="numeric" data-dq="${i}" data-c="${esc(c)}" value="${(l.q || {})[c] ? +l.q[c] : ''}" aria-label="${esc(c)} ${esc(l.suc)}"></td>`).join('')}<td class="r b">${fmt(cs.reduce((a, c) => a + (+(l.q || {})[c] || 0), 0), 0)}</td>
            <td class="r nowrap"><button class="btn sec mini" data-dmov="t" data-i="${i}">Mover</button>${l.orig ? ` <button class="btn sec mini" data-dund="${i}" title="Volver a lo del Excel">↺</button>` : ''}</td></tr>`; }).join('') : '';
        return `<tr class="dsp-r"><td><button class="lnk" data-dab="r|${esc(f)}|${esc(r)}">${ab ? '▾' : '▸'} ${esc(r)}</button>${ed ? ' <span class="pill a">con cambios</span>' : ''}</td><td class="r">${ir.length}</td>${cs.map((c) => `<td class="r">${q[c] ? fmt(q[c], 0) : ''}</td>`).join('')}<td class="r b">${fmt(cs.reduce((a, c) => a + (q[c] || 0), 0), 0)}</td>
          <td class="r"><button class="btn sec mini" data-dmov="r" data-f="${esc(f)}" data-r="${esc(r)}">Mover ruta</button></td></tr>${tiendas}`;
      }).join('');
      return `<details class="dsp-dia" ${abiertaF ? 'open' : ''} data-dabf="${esc(f)}"><summary><b>Entrega ${T.corta(f)}</b> <span class="muted">· carga ${T.corta(T.sumar(f, -1))} · ${Object.keys(porR).length} ruta${Object.keys(porR).length === 1 ? '' : 's'} · ${ix.length} tienda${ix.length === 1 ? '' : 's'} · ${cs.filter((c) => qF[c]).map((c) => c + ' ' + fmt(qF[c], 0)).join(' · ')}</span></summary>
        <div class="tbox" style="margin-top:8px"><table class="tb"><thead><tr><th>Ruta / tienda</th><th class="r">Tiendas</th>${cs.map((c) => `<th class="r">${esc(c)}</th>`).join('')}<th class="r">Total</th><th></th></tr></thead><tbody>${rutas}</tbody></table></div></details>`;
    }).join('');
    return `<div class="card" id="dspCard"><h2>Despachos</h2>
      <p class="sub">Para adelantar o atrasar un despacho usa <b>Mover</b> (toda la ruta de un día o una tienda): eliges la nueva entrega y la carga queda un día antes. Las cantidades se editan en la tabla de cada ruta. Lo cambiado queda marcado y con ↺ vuelve a lo del Excel.${cambios ? ` <b>${cambios} línea${cambios === 1 ? '' : 's'} con cambios hechos en el app.</b>` : ''}</p>${cuerpo}</div>`;
  }
  function editarLineas(fn) { const x = JSON.parse(JSON.stringify(temp())); fn(x); guardar(x); rzSinSaltos($('#t-temp'), pintarTemp); publicar(); }
  const guardaOrig = (l) => { if (!l.orig) l.orig = { entrega: l.entrega, carga: l.carga, q: { ...(l.q || {}) } }; };
  function enlazarDespachos(el) {
    el.addEventListener('toggle', (e) => { const d = e.target; if (d.matches && d.matches('[data-dabf]')) { UI.dAb = UI.dAb || {}; UI.dAb['f|' + d.dataset.dabf] = d.open; guardaUI(); } }, true);
    $$('[data-dab]', el).forEach((b) => { b.onclick = () => { UI.dAb = UI.dAb || {}; UI.dAb[b.dataset.dab] = !UI.dAb[b.dataset.dab]; guardaUI(); rzSinSaltos($('#t-temp'), pintarTemp); }; });
    $$('[data-dq]', el).forEach((i) => { i.onchange = () => { const n = Math.max(0, Math.round(parseFloat(String(i.value).replace(/,/g, '')) || 0));
      editarLineas((x) => { const l = x.lineas[+i.dataset.dq]; guardaOrig(l); l.q = { ...(l.q || {}) }; if (n) l.q[i.dataset.c] = n; else delete l.q[i.dataset.c];
        l.editado = JSON.stringify(Object.entries(l.q).filter(([, v]) => v).sort()) !== JSON.stringify(Object.entries(l.orig.q || {}).filter(([, v]) => v).sort());
        if (!l.editado && !l.movido) { delete l.orig; delete l.editado; } }); }; });
    $$('[data-dund]', el).forEach((b) => { b.onclick = () => editarLineas((x) => { const l = x.lineas[+b.dataset.dund]; if (!l.orig) return; l.entrega = l.orig.entrega; l.carga = l.orig.carga; l.q = { ...l.orig.q }; delete l.orig; delete l.movido; delete l.editado; }); });
    $$('[data-dmov]', el).forEach((b) => { b.onclick = () => {
      const t = temp(), L = t.lineas || [];
      const ix = b.dataset.dmov === 't' ? [+b.dataset.i] : L.map((l, i) => i).filter((i) => L[i].entrega === b.dataset.f && (L[i].ruta || '(sin ruta)') === b.dataset.r);
      moverDialogo(t, ix, b.dataset.dmov === 't' ? L[ix[0]].suc : (/^ruta\b/i.test(b.dataset.r) ? b.dataset.r : 'Ruta ' + b.dataset.r));
    }; });
  }
  function moverDialogo(t, ix, titulo) {
    const L = t.lineas, cs = t.claves || [], ent0 = L[ix[0]].entrega;
    const q = {}; ix.forEach((i) => Object.entries(L[i].q || {}).forEach(([c, n]) => { q[c] = (q[c] || 0) + (+n || 0); }));
    const v = document.createElement('div'); v.className = 'tp-modal';
    v.innerHTML = `<div class="tp-caja" role="dialog" aria-modal="true" aria-labelledby="tpMT"><h2 id="tpMT">Mover ${esc(titulo)}</h2>
      <p class="sub" style="margin:0">${ix.length} tienda${ix.length === 1 ? '' : 's'} · entrega ${T.corta(ent0)} (carga ${T.corta(T.sumar(ent0, -1))}) · ${cs.filter((c) => q[c]).map((c) => c + ' ' + fmt(q[c], 0)).join(' · ')}</p>
      <label class="campo" style="margin-top:12px">Nueva fecha de entrega<input type="date" id="tpMF" value="${ent0}"></label>
      <div id="tpMI" class="sub" style="min-height:44px;margin-top:8px"></div>
      <div class="fila" style="justify-content:flex-end"><button class="btn sec" id="tpMNo">Cancelar</button><button class="btn" id="tpMSi" disabled>Mover</button></div></div>`;
    document.body.appendChild(v);
    const info = () => {
      const f = $('#tpMF', v).value, ok = /^\d{4}-\d{2}-\d{2}$/.test(f) && f !== ent0; $('#tpMSi', v).disabled = !ok;
      if (!ok) { $('#tpMI', v).innerHTML = f === ent0 ? 'Elige una fecha distinta.' : ''; return; }
      const carga = T.sumar(f, -1), prod = T.sumar(carga, -(T.desfase ? +T.desfase(t) || 1 : 1));
      const otras = (T.todas ? T.todas() : [t]).flatMap((x) => (x.lineas || [])).filter((l) => l.carga === carga);
      const ya = {}; otras.forEach((l) => Object.entries(l.q || {}).forEach(([c, n]) => { ya[c] = (ya[c] || 0) + (+n || 0); }));
      $('#tpMI', v).innerHTML = `Entrega <b>${T.corta(f)}</b> · carga <b>${T.corta(carga)}</b> · se produce el ${T.corta(prod)}.<br>Carga de ese día con el cambio: ${cs.filter((c) => q[c]).map((c) => `${esc(c)} ${fmt(ya[c] || 0, 0)} → <b>${fmt((ya[c] || 0) + q[c], 0)}</b>`).join(' · ')}`
        + (prod < T.hoy() ? `<div class="aviso" style="margin-top:6px">El día de producción (${T.corta(prod)}) ya pasó: sale del inventario o hay que producirlo antes.</div>` : '');
    };
    const cerrar = () => { v.remove(); document.removeEventListener('keydown', tecla); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', tecla);
    $('#tpMF', v).oninput = info; $('#tpMF', v).onchange = info; info();
    $('#tpMNo', v).onclick = cerrar; v.onclick = (e) => { if (e.target === v) cerrar(); };
    $('#tpMSi', v).onclick = () => { const f = $('#tpMF', v).value; cerrar();
      UI.dAb = UI.dAb || {}; UI.dAb['f|' + f] = true; guardaUI();
      editarLineas((x) => ix.forEach((i) => { const l = x.lineas[i]; guardaOrig(l); l.entrega = f; l.carga = T.sumar(f, -1); l.movido = l.entrega !== l.orig.entrega; if (!l.movido && !l.editado) { delete l.orig; delete l.movido; } }));
      toast(titulo + ': entrega ' + T.corta(f) + ', carga ' + T.corta(T.sumar(f, -1)) + '. El programa de planta ya toma la fecha nueva.'); };
    setTimeout(() => $('#tpMF', v).focus({ preventScroll: true }), 0);
  }
  /* Al actualizar con un Excel nuevo: aplica sobre él los cambios hechos en el app (por tienda y entrega original). */
  function conservarCambios(viejas, nuevas) {
    const man = new Map(); (viejas || []).filter((l) => l.orig).forEach((l) => man.set(lkey(l), l));
    let n = 0;
    const out = nuevas.map((l) => { const m = man.get(normH(l.suc) + '|' + l.entrega); if (!m) return l; n++;
      const x = { ...l, orig: { entrega: l.entrega, carga: l.carga, q: { ...(l.q || {}) } } };
      if (m.movido) { x.entrega = m.entrega; x.carga = m.carga; x.movido = true; }
      if (m.editado) { x.q = { ...m.q }; x.editado = true; }
      return x; });
    return { out, n };
  }

  /* ---------- pestaña Importar ---------- */
  let libro = null; // { nombre, wb, hoja, filas, hi, mapa }
  const normH = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  function fechaDe(v) {
    if (v == null || v === '') return null;
    const p2 = (n) => String(n).padStart(2, '0');
    if (typeof v === 'number' && isFinite(v) && v > 30000 && v < 80000) return new Date(Math.round((Math.floor(v) - 25569) * 86400000)).toISOString().slice(0, 10);
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + p2(v.getMonth() + 1) + '-' + p2(v.getDate());
    const s = String(v).trim();
    let r = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
    if (r) return (r[3].length === 2 ? '20' + r[3] : r[3]) + '-' + p2(r[2]) + '-' + p2(r[1]);
    r = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return r ? r[0] : null;
  }
  /* Encabezado: la primera fila con una columna de tienda y al menos dos columnas de clave. */
  const esClave = (h) => { const s = String(h ?? '').trim(); if (!s || s.length > 10 || !/^[A-Za-z0-9+ ]+$/.test(s) || /^(fecha|dia|total|ruta|semana)/i.test(s)) return false; return /\d/.test(s) || !!(window.RZRend && (RZRend.fila(s) || RZRend.fila(s.replace(/D$/i, '')))); };
  const pareceFecha = (filas, hi, j) => { const v = filas.slice(hi + 1, hi + 40).map((r) => r && r[j]).filter((x) => typeof x === 'number'); return v.length > 2 && v.every((x) => x > 40000 && x < 80000); };
  function detectar(filas) {
    for (let i = 0; i < Math.min(filas.length, 40); i++) {
      const f = (filas[i] || []).map(normH);
      const suc = f.findIndex((x) => /sucursal|tienda|cliente|punto de venta|local/.test(x));
      const nc = (filas[i] || []).filter(esClave).length;
      if (suc >= 0 && nc >= 1) return i;
    }
    return 0;
  }
  function mapaInicial(filas, hi) {
    const H = (filas[hi] || []).map(normH), body = filas.slice(hi + 1, hi + 60);
    const col = (re, no) => H.findIndex((x, j) => re.test(x) && !(no || []).includes(j));
    const m = { suc: col(/sucursal|tienda|cliente|punto/), ruta: col(/vendedor|ruta/), entrega: col(/fecha ?entrega|^entrega/), carga: col(/fecha ?carga|^carga/), claves: {} };
    if (m.entrega < 0) m.entrega = col(/^fecha$/);
    (filas[hi] || []).forEach((h, j) => {
      if (j === m.suc || j === m.ruta || j === m.entrega || j === m.carga) return;
      const nums = body.filter((r) => r && typeof r[j] === 'number').length;
      if (esClave(h) && nums >= 3 && !pareceFecha(filas, hi, j)) {
        let c = String(h).trim().toUpperCase();
        if (window.RZRend && !RZRend.fila(c) && /D$/.test(c) && RZRend.fila(c.slice(0, -1))) c = c.slice(0, -1); // MG4D (en domo) → MG4
        m.claves[j] = { on: true, clave: c };
      }
    });
    return m;
  }
  async function abrirLibro(file) {
    try {
      $('#impMsg') && ($('#impMsg').textContent = 'Leyendo ' + file.name + '…');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
      // La hoja con más filas que tengan tienda + claves.
      let best = null;
      wb.SheetNames.forEach((n) => {
        const ref = wb.Sheets[n]['!ref']; if (!ref) return;
        const filas = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, blankrows: false });
        if (filas.length > 5000) return;
        const hi = detectar(filas), m = mapaInicial(filas, hi);
        const puntos = (m.suc >= 0 ? 2 : 0) + Object.keys(m.claves).length + (m.carga >= 0 ? 1 : 0) + (m.ruta >= 0 ? 1 : 0);
        if (!best || puntos > best.puntos) best = { hoja: n, filas, hi, mapa: m, puntos };
      });
      if (!best) throw new Error('No encontré una hoja con tiendas y claves.');
      const titulo = best.filas.slice(0, best.hi).flat().filter((x) => typeof x === 'string' && x.length > 12).join(' · ');
      libro = { nombre: file.name, wb, hoja: best.hoja, filas: best.filas, hi: best.hi, mapa: best.mapa, titulo, diasAntes: 1 };
      // Actualización: se repite lo que se eligió la vez pasada en esta temporada (columnas y claves).
      const ant = temp() && temp().import && temp().import.mapa;
      if (ant) {
        const H = best.filas[best.hi] || [];
        H.forEach((h, j) => { const v = ant.claves && ant.claves[normH(h)]; if (v && ![best.mapa.suc, best.mapa.ruta, best.mapa.entrega, best.mapa.carga].includes(j)) best.mapa.claves[j] = { on: !!v.on, clave: v.clave }; });
        if (isFinite(ant.diasAntes)) libro.diasAntes = ant.diasAntes;
      }
      pintarImportar();
    } catch (e) { toast(e.message || String(e), 7000); }
  }
  function cambiarHoja(n) {
    const filas = XLSX.utils.sheet_to_json(libro.wb.Sheets[n], { header: 1, raw: true, defval: null, blankrows: false });
    const hi = detectar(filas);
    Object.assign(libro, { hoja: n, filas, hi, mapa: mapaInicial(filas, hi) });
    pintarImportar();
  }
  function leerLineas() {
    const { filas, hi, mapa } = libro, out = [], avisos = [];
    const claves = Object.entries(mapa.claves).filter(([, v]) => v.on && v.clave);
    let sinFecha = 0;
    for (let i = hi + 1; i < filas.length; i++) {
      const r = filas[i]; if (!r) continue;
      const suc = String(r[mapa.suc] ?? '').trim();
      if (!suc || /^total/i.test(suc)) continue;
      const q = {}; let algo = 0;
      claves.forEach(([j, v]) => { const n = typeof r[j] === 'number' ? r[j] : parseFloat(String(r[j] ?? '').replace(/,/g, '')); if (isFinite(n) && n) { q[v.clave] = (q[v.clave] || 0) + n; algo++; } });
      if (!algo) continue;
      const entrega = mapa.entrega >= 0 ? fechaDe(r[mapa.entrega]) : null;
      let carga = mapa.carga >= 0 ? fechaDe(r[mapa.carga]) : null;
      if (!carga && entrega) carga = T.sumar(entrega, -(+libro.diasAntes || 0));
      if (!carga) { sinFecha++; continue; }
      out.push({ suc, ruta: mapa.ruta >= 0 ? String(r[mapa.ruta] ?? '').trim() : '', entrega: entrega || carga, carga, q });
    }
    if (sinFecha) avisos.push(sinFecha + ' fila(s) con pedido pero sin fecha quedaron fuera.');
    return { lineas: out, claves: [...new Set(claves.map(([, v]) => v.clave))], avisos };
  }
  function pintarImportar() {
    const el = $('#impBox'); if (!el) return;
    const zona = `<div class="zona" id="impZona"><b>Suelta aquí el Excel de la cadena</b><br>o haz clic para buscarlo<input type="file" id="impFile" accept=".xlsx,.xls,.xlsm" hidden></div><p class="msg" id="impMsg"></p>`;
    const yaTiene = temp() && (temp().lineas || []).length;
    if (!libro) { el.innerHTML = yaTiene
      ? `<div class="card"><h2>Actualizar con un Excel nuevo</h2><p class="sub">Sube la versión nueva del pedido de la cadena. Uso las mismas columnas que la vez pasada${temp().import && temp().import.archivo ? ` (<b>${esc(temp().import.archivo)}</b>, ${new Date(temp().import.fecha).toLocaleDateString('es-GT')})` : ''} y, antes de aplicar, te enseño qué cambia para que decidas.</p>${zona}</div>`
      : `<div class="card"><h2>Importar Excel de la cadena</h2><p class="sub">Leo la hoja, encuentro el encabezado y te propongo qué columnas traer. Tú confirmas antes de guardar.</p>${zona}</div>`; enlazarZona(); return; }
    const { filas, hi, mapa } = libro, H = filas[hi] || [];
    const opt = (sel) => `<option value="-1">— no viene —</option>` + H.map((h, j) => h == null || h === '' ? '' : `<option value="${j}"${j === sel ? ' selected' : ''}>${esc(h)}</option>`).join('');
    const prev = leerLineas(), L = prev.lineas, ts = T.lista();
    const porDia = {}; L.forEach((l) => { porDia[l.carga] = (porDia[l.carga] || 0) + 1; });
    const tot = {}; L.forEach((l) => Object.entries(l.q).forEach(([c, n]) => { tot[c] = (tot[c] || 0) + n; }));
    const rts = [...new Set(L.map((l) => l.ruta).filter(Boolean))];
    el.innerHTML = `
      <div class="card">
        <h2>${esc(libro.nombre)}</h2>
        ${libro.titulo ? `<p class="sub">${esc(libro.titulo)}</p>` : ''}
        <div class="grid4">
          <label class="campo">Hoja<select id="impHoja">${libro.wb.SheetNames.map((n) => `<option${n === libro.hoja ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
          <label class="campo">Fila del encabezado<input id="impHi" type="number" min="1" value="${hi + 1}"></label>
          <label class="campo">Tienda / sucursal<select data-m="suc">${opt(mapa.suc)}</select></label>
          <label class="campo">Ruta / vendedor<select data-m="ruta">${opt(mapa.ruta)}</select></label>
          <label class="campo">Fecha de entrega<select data-m="entrega">${opt(mapa.entrega)}</select></label>
          <label class="campo">Fecha de carga<select data-m="carga">${opt(mapa.carga)}</select></label>
          ${mapa.carga < 0 ? `<label class="campo">Sin fecha de carga: cargar días antes de la entrega<input id="impAntes" type="number" min="0" value="${libro.diasAntes}"></label>` : ''}
        </div>
        <h2 style="margin-top:14px">Columnas de producto</h2>
        <p class="sub">Marca las que se importan y escribe la clave con que se produce (p. ej. MG4D en domo → MG4).</p>
        <table class="tb" style="width:auto"><thead><tr><th class="c">Traer</th><th>Columna del Excel</th><th>Clave</th><th class="r">Total</th></tr></thead><tbody>
          ${H.map((h, j) => { if (h == null || h === '' || [mapa.suc, mapa.ruta, mapa.entrega, mapa.carga].includes(j)) return ''; const v = mapa.claves[j] || { on: false, clave: String(h).trim().toUpperCase() }; const nums = filas.slice(hi + 1).filter((r) => r && typeof r[j] === 'number').length; if (!nums || pareceFecha(filas, hi, j)) return ''; return `<tr><td class="c"><input type="checkbox" data-con="${j}"${v.on ? ' checked' : ''}></td><td>${esc(h)}</td><td><input class="tx" data-cnom="${j}" value="${esc(v.clave)}" style="width:90px"></td><td class="r">${v.on ? fmt(tot[v.clave], 0) : ''}</td></tr>`; }).join('')}
        </tbody></table>
        <div class="kpis" style="margin-top:12px"><div class="kpi"><small>Líneas</small><b>${fmt(L.length, 0)}</b></div><div class="kpi"><small>Días de carga</small><b>${Object.keys(porDia).length}</b></div><div class="kpi"><small>Rutas</small><b>${rts.length}</b></div>${Object.entries(tot).map(([c, n]) => `<div class="kpi"><small>${esc(c)}</small><b>${fmt(n, 0)}</b></div>`).join('')}</div>
        ${prev.avisos.map((a) => `<div class="aviso">${esc(a)}</div>`).join('')}
        ${mapa.ruta < 0 ? '<div class="aviso">Sin columna de ruta/vendedor no habrá aviso por ruta en Resumen Rutas.</div>' : ''}
        <div class="fila" style="margin-top:8px">
          <label class="campo" style="flex-direction:row;align-items:center;gap:8px">Guardar en<select id="impDest"><option value="__nueva">Nueva temporada</option>${ts.map((x) => `<option value="${x.id}"${temp() && x.id === temp().id ? ' selected' : ''}>${esc(x.nombre)}${(x.lineas || []).length ? ' (actualizar: ves las diferencias antes)' : ''}</option>`).join('')}</select></label>
          <button class="btn" id="impGuardar"${L.length ? '' : ' disabled'}>${yaTiene ? 'Revisar diferencias' : 'Importar ' + fmt(L.length, 0) + ' líneas'}</button>
          <button class="btn sec" id="impOtro">Otro archivo</button>
        </div>
      </div>
      <div class="card"><h2>Vista previa</h2><div class="tbox"><table class="tb"><thead><tr><th>Tienda</th><th>Ruta</th><th>Entrega</th><th>Carga</th>${Object.keys(tot).map((c) => `<th class="r">${esc(c)}</th>`).join('')}</tr></thead><tbody>
        ${L.slice(0, 80).map((l) => `<tr><td>${esc(l.suc)}</td><td>${esc(l.ruta)}</td><td>${T.corta(l.entrega)}</td><td>${T.corta(l.carga)}</td>${Object.keys(tot).map((c) => `<td class="r">${l.q[c] ? fmt(l.q[c], 0) : ''}</td>`).join('')}</tr>`).join('')}
        ${L.length > 80 ? `<tr><td colspan="9" class="muted">… y ${L.length - 80} líneas más</td></tr>` : ''}</tbody></table></div></div>`;
    $('#impHoja').onchange = (e) => cambiarHoja(e.target.value);
    $('#impHi').onchange = (e) => { const i = Math.max(0, (+e.target.value || 1) - 1); libro.hi = i; libro.mapa = mapaInicial(libro.filas, i); pintarImportar(); };
    $$('[data-m]', el).forEach((s) => { s.onchange = () => { libro.mapa[s.dataset.m] = +s.value; pintarImportar(); }; });
    if ($('#impAntes')) $('#impAntes').onchange = (e) => { libro.diasAntes = +e.target.value || 0; pintarImportar(); };
    $$('[data-con]', el).forEach((i) => { i.onchange = () => { const j = i.dataset.con; const v = libro.mapa.claves[j] || { clave: String(H[j]).trim().toUpperCase() }; v.on = i.checked; libro.mapa.claves[j] = v; pintarImportar(); }; });
    $$('[data-cnom]', el).forEach((i) => { i.onchange = () => { const j = i.dataset.cnom; const v = libro.mapa.claves[j] || { on: true }; v.clave = i.value.trim().toUpperCase(); libro.mapa.claves[j] = v; pintarImportar(); }; });
    $('#impOtro').onclick = () => { libro = null; pintarImportar(); };
    $('#impGuardar').onclick = () => {
      const d = $('#impDest').value;
      if (d === '__nueva') {
        // Se pide el nombre; el título del Excel sólo se propone.
        const m = (libro.titulo || '').match(/temporada[^·]*/i);
        const nom = (m ? m[0] : '').replace(/\s*-[^-]+-\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 60);
        const cad = (libro.titulo || '').match(/-\s*([A-ZÁÉÍÓÚÑ ]{4,})\s*-/);
        pedirNueva({ nombre: nom, cadena: cad ? cad[1].trim().replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase()) : '', alCrear: (t) => guardarImport(t) });
        return;
      }
      const t = JSON.parse(JSON.stringify(T.porId(d)));
      if ((t.lineas || []).length) { verDiferencias(t, L, (keep) => { if (keep) { const r = conservarCambios(t.lineas, L); L.splice(0, L.length, ...r.out); } guardarImport(t, true); }); return; }
      guardarImport(t);
    };
    function guardarImport(t, actualiza) {
      t.lineas = L; t.claves = prev.claves;
      t.programadas = (t.programadas || []).filter((c) => t.claves.includes(c));
      const Hs = libro.filas[libro.hi] || [], mc = {};
      Object.entries(libro.mapa.claves).forEach(([j, v]) => { if (Hs[j] != null && Hs[j] !== '') mc[normH(Hs[j])] = { on: !!v.on, clave: v.clave }; });
      t.import = { archivo: libro.nombre, hoja: libro.hoja, fecha: new Date().toISOString(), mapa: { claves: mc, diasAntes: libro.diasAntes } };
      if (!t.rutaCedi) { const rc = rts.find((x) => /parramos|cedi|central|bodega/i.test(x)); if (rc) t.rutaCedi = rc; }
      if (!(t.rutasAparte || []).length && t.rutaCedi) t.rutasAparte = [t.rutaCedi];
      guardar(t); UI.sel = t.id; UI.tab = 'temp'; guardaUI(); libro = null;
      toast(actualiza ? 'Temporada «' + t.nombre + '» actualizada con ' + L.length + ' líneas.' : 'Importadas ' + L.length + ' líneas en «' + t.nombre + '». Revisa las claves y marca cuáles llevan programa propio.', 6500);
      pintar();
    }
  }
  /* Diferencias entre el pedido guardado y el Excel nuevo: por clave, por día de carga y por tienda. */
  function diferencias(viejas, nuevas) {
    const key = (l) => normH(l.suc) + '|' + l.entrega;
    const agg = (L) => { const m = new Map(); (L || []).forEach((l) => { const k = key(l); const o = m.get(k) || { suc: l.suc, ruta: l.ruta, entrega: l.entrega, carga: l.carga, q: {} }; Object.entries(l.q || {}).forEach(([c, n]) => { o.q[c] = (o.q[c] || 0) + (+n || 0); }); m.set(k, o); }); return m; };
    const A = agg(viejas), B = agg(nuevas);
    const claves = [...new Set([...A.values(), ...B.values()].flatMap((o) => Object.keys(o.q)))].sort();
    const tot = claves.map((c) => { let a = 0, b = 0; A.forEach((o) => { a += o.q[c] || 0; }); B.forEach((o) => { b += o.q[c] || 0; }); return { c, a, b }; });
    const dias = {}; const sumD = (m, i) => m.forEach((o) => { claves.forEach((c) => { const n = o.q[c] || 0; if (!n) return; const d = (dias[o.carga] = dias[o.carga] || {}); const x = (d[c] = d[c] || [0, 0]); x[i] += n; }); });
    sumD(A, 0); sumD(B, 1);
    const porDia = Object.keys(dias).sort().flatMap((f) => claves.filter((c) => dias[f][c] && dias[f][c][0] !== dias[f][c][1]).map((c) => ({ f, c, a: dias[f][c][0], b: dias[f][c][1] })));
    const filas = [];
    let nuevasT = 0, quitadas = 0, cambiadas = 0;
    new Set([...A.keys(), ...B.keys()]).forEach((k) => {
      const a = A.get(k), b = B.get(k);
      if (!a) { nuevasT++; filas.push({ o: b, tipo: 'nueva', det: claves.filter((c) => b.q[c]).map((c) => c + ' ' + fmt(b.q[c], 0)).join(' · ') }); return; }
      if (!b) { quitadas++; filas.push({ o: a, tipo: 'quitada', det: claves.filter((c) => a.q[c]).map((c) => c + ' ' + fmt(a.q[c], 0)).join(' · ') }); return; }
      const ch = claves.filter((c) => (a.q[c] || 0) !== (b.q[c] || 0)).map((c) => `${c} ${fmt(a.q[c] || 0, 0)} → ${fmt(b.q[c] || 0, 0)}`);
      if (a.carga !== b.carga) ch.push('carga ' + T.corta(a.carga) + ' → ' + T.corta(b.carga));
      if ((a.ruta || '') !== (b.ruta || '')) ch.push('ruta ' + (a.ruta || '—') + ' → ' + (b.ruta || '—'));
      if (ch.length) { cambiadas++; filas.push({ o: b, tipo: 'cambia', det: ch.join(' · ') }); }
    });
    filas.sort((x, y) => (x.o.entrega || '').localeCompare(y.o.entrega || '') || String(x.o.suc).localeCompare(String(y.o.suc), 'es'));
    const fechas = (m) => { const f = [...m.values()].map((o) => o.carga).filter(Boolean).sort(); return f.length ? T.corta(f[0]) + ' → ' + T.corta(f[f.length - 1]) : '—'; };
    return { tot, porDia, filas, nuevasT, quitadas, cambiadas, nA: (viejas || []).length, nB: (nuevas || []).length, rA: fechas(A), rB: fechas(B), iguales: !filas.length && tot.every((x) => x.a === x.b) };
  }
  function verDiferencias(t, nuevas, aplicar) {
    const D = diferencias(t.lineas, nuevas);
    const sg = (n) => n === 0 ? '<span class="muted">0</span>' : `<b class="${n > 0 ? 'dif-mas' : 'dif-menos'}">${n > 0 ? '+' : '−'}${fmt(Math.abs(n), 0)}</b>`;
    const kpi = (k, v) => `<div class="kpi"><small>${k}</small><b>${v}</b></div>`;
    const ETQ = { nueva: ['g', 'Nueva'], quitada: ['r', 'Ya no viene'], cambia: ['a', 'Cambia'] };
    const v = document.createElement('div');
    v.className = 'tp-modal';
    v.innerHTML = `<div class="tp-caja ancha" role="dialog" aria-modal="true" aria-labelledby="tpDT">
      <h2 id="tpDT">Actualizar «${esc(t.nombre)}»</h2>
      <p class="sub" style="margin:0">${esc(libro ? libro.nombre : '')} contra lo guardado${t.import && t.import.archivo ? ` (${esc(t.import.archivo)})` : ''}. El programa de planta, las claves con programa propio y las rutas aparte se quedan como están.</p>
      ${D.iguales ? '<div class="aviso">El Excel nuevo trae lo mismo que ya está guardado.</div>' : ''}
      <div class="kpis">${kpi('Líneas', fmt(D.nA, 0) + ' → ' + fmt(D.nB, 0))}${kpi('Cargas', D.rA === D.rB ? D.rA : `<span style="font-size:13px;line-height:1.35;display:block">Antes ${D.rA}<br>Ahora ${D.rB}</span>`)}${kpi('Tiendas nuevas', fmt(D.nuevasT, 0))}${kpi('Ya no vienen', fmt(D.quitadas, 0))}${kpi('Con cambios', fmt(D.cambiadas, 0))}</div>
      <div><h3 class="dif-t">Total por clave</h3><table class="tb" style="width:auto"><thead><tr><th>Clave</th><th class="r">Antes</th><th class="r">Ahora</th><th class="r">Diferencia</th></tr></thead><tbody>
        ${D.tot.map((x) => `<tr><td class="b">${esc(x.c)}</td><td class="r">${fmt(x.a, 0)}</td><td class="r">${fmt(x.b, 0)}</td><td class="r">${sg(x.b - x.a)}</td></tr>`).join('')}</tbody></table></div>
      ${D.porDia.length ? `<div><h3 class="dif-t">Días de carga que cambian</h3><div class="tbox" style="max-height:220px"><table class="tb"><thead><tr><th>Carga</th><th>Clave</th><th class="r">Antes</th><th class="r">Ahora</th><th class="r">Diferencia</th></tr></thead><tbody>
        ${D.porDia.map((x) => `<tr><td>${T.corta(x.f)}</td><td>${esc(x.c)}</td><td class="r">${fmt(x.a, 0)}</td><td class="r">${fmt(x.b, 0)}</td><td class="r">${sg(x.b - x.a)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      ${D.filas.length ? `<details${D.filas.length <= 15 ? ' open' : ''}><summary>Tiendas con cambios (${D.filas.length})</summary><div class="tbox" style="max-height:260px;margin-top:6px"><table class="tb"><thead><tr><th>Tienda</th><th>Entrega</th><th></th><th>Qué cambia</th></tr></thead><tbody>
        ${D.filas.map((x) => `<tr><td>${esc(x.o.suc)}</td><td>${T.corta(x.o.entrega)}</td><td><span class="pill ${ETQ[x.tipo][0]}">${ETQ[x.tipo][1]}</span></td><td>${esc(x.det)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
      ${(t.lineas || []).some((l) => l.orig) ? `<label class="aviso" style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" id="tpDKeep" checked> Conservar los ${(t.lineas || []).filter((l) => l.orig).length} cambios hechos en el app (fechas movidas y cantidades editadas) sobre el Excel nuevo</label>` : ''}
      <div class="fila" style="justify-content:flex-end"><button class="btn sec" id="tpDNo">Cancelar</button><button class="btn" id="tpDSi">Aplicar actualización</button></div></div>`;
    document.body.appendChild(v);
    const cerrar = () => { v.remove(); document.removeEventListener('keydown', tecla); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', tecla);
    $('#tpDNo', v).onclick = cerrar;
    $('#tpDSi', v).onclick = () => { const keep = $('#tpDKeep', v) ? $('#tpDKeep', v).checked : false; cerrar(); aplicar(keep); };
    v.onclick = (e) => { if (e.target === v) cerrar(); };
    setTimeout(() => $('#tpDSi', v).focus({ preventScroll: true }), 0);
  }
  function enlazarZona() {
    const z = $('#impZona'), f = $('#impFile'); if (!z) return;
    z.onclick = () => f.click();
    f.onchange = () => { if (f.files[0]) abrirLibro(f.files[0]); };
    z.ondragover = (e) => { e.preventDefault(); z.classList.add('sobre'); };
    z.ondragleave = () => z.classList.remove('sobre');
    z.ondrop = (e) => { e.preventDefault(); z.classList.remove('sobre'); const x = e.dataTransfer.files[0]; if (x) abrirLibro(x); };
  }

  /* ---------- pestaña Programa de planta ----------
     Un solo programa para todas las temporadas activas: la carga de cada día es la suma de todas las cadenas,
     el inventario es uno (el producto es el mismo) y la capacidad es de la planta, por clave: una para lunes
     a viernes y otra para sábado y domingo, y si se marca, menos la producción normal de ese día.
     Dos productos lado a lado; al escribir solo se actualizan los números, nada brinca. */
  const COLS_P = [['qq', 'QQ'], ['sug', 'Sug.'], ['libre', 'Cap. libre'], ['prod', 'Producido'], ['pedido', 'Carga'], ['venta', 'Venta normal'], ['oh', 'OH teórico'], ['real', 'OH real'], ['falta', 'Falta'], ['edad', 'Edad']];
  /* OH real: el conteo de cierre del día. Lo escrito aquí (planta.ohReal) manda; si no, el INV PM que guardó
     Control Producción ese día ('rz.prodHist', mismo origen dentro del Centro), que se ve en gris. */
  /** Último OH real (escrito o de Producción) hasta hoy, dentro de las fechas del programa. */
  function ultimoReal(t, c) {
    const h = T.hoy(), man = (T.plantaCfg().ohReal || {})[c] || {};
    const fs = new Set([...Object.keys(man), ...Object.keys((t.prog || {})[c] || {}), ...(t.lineas || []).map((l) => l.carga).filter(Boolean)]);
    let H = null; try { H = JSON.parse(localStorage.getItem('rz.prodHist') || 'null'); } catch (_) {}
    if (H && H.dias) Object.keys(H.dias).forEach((f) => fs.add(f));
    const ini = [...fs].sort()[0];
    let mejor = null;
    fs.forEach((f) => { if (f > h || f < ini) return; const v = man[f] != null ? man[f] : conteoProd(c, f); if (v != null && (!mejor || f > mejor.f)) mejor = { f, n: +v }; });
    return mejor;
  }
  /** Sugerido que parte del conteo real: desde el día siguiente al último OH real, con ese conteo como
      inventario y solo las cargas que faltan. Lo de antes queda como el sugerido normal. */
  function sugerirReal(t, c, desde) {
    const base = T.sugerir(t, c, desde), R = ultimoReal(t, c);
    if (!R) return { ...base, real: null };
    const d1 = T.sumar(R.f, 1), de = desde && desde > d1 ? desde : d1;
    const x = { ...t, lineas: (t.lineas || []).filter((l) => l.carga && l.carga > R.f), params: { ...(t.params || {}), inicial: { ...((t.params || {}).inicial || {}), [c]: { n: Math.max(0, R.n), f: R.f } } } };
    const g = T.sugerir(x, c, de);
    const prog = {}, falta = {};
    Object.entries(base.prog).forEach(([f, v]) => { if (f < de) prog[f] = v; });
    Object.entries(base.falta).forEach(([f, v]) => { if (f <= R.f) falta[f] = v; });
    Object.assign(prog, g.prog); Object.assign(falta, g.falta);
    const sobra = T.simular(x, c, g.prog).tot.sobra;
    return { prog, falta, real: R, sobraReal: sobra };
  }
  /** Simulación que, después del último OH real, sigue desde el conteo (los días hasta el conteo, como siempre). */
  function simularReal(t, c) {
    const S = T.simular(t, c), R = ultimoReal(t, c);
    if (!R) return S;
    const d1 = T.sumar(R.f, 1), prog = {};
    Object.entries((t.prog || {})[c] || {}).forEach(([f, v]) => { if (f >= d1) prog[f] = v; });
    const x = { ...t, lineas: (t.lineas || []).filter((l) => l.carga && l.carga > R.f), params: { ...(t.params || {}), inicial: { ...((t.params || {}).inicial || {}), [c]: { n: Math.max(0, R.n), f: R.f } } } };
    const Sx = T.simular(x, c, prog);
    const dias = S.dias.filter((d) => d.f <= R.f).concat(Sx.dias.filter((d) => d.f > R.f));
    const tot = { ...S.tot, falta: Sx.tot.falta, sobra: Sx.tot.sobra, diasFalta: dias.filter((d) => d.falta).length, bajoMin: dias.filter((d) => d.bajoMin).length, vencido: dias.reduce((a, d) => a + (d.vencido || 0), 0), viejo: dias.filter((d) => d.viejo).length };
    return { ...S, dias, tot, real: R };
  }
  const conteoProd = (c, f) => { try { const H = JSON.parse(localStorage.getItem('rz.prodHist') || 'null'); const x = H && H.dias && H.dias[f] && H.dias[f][c]; return x && x[5] != null ? +x[5] : null; } catch (_) { return null; } };
  const PT = () => T.planta();
  function panelesProg(t) {
    const prs = t.programadas || [], ops = [...prs, '__otras'];
    let P = Array.isArray(UI.paneles) ? UI.paneles.filter((x) => ops.includes(x)) : [];
    if (!P.length) P = prs.length ? prs.slice(0, 2) : ['__otras'];
    if (P.length < 2 && ops.length > 1) P.push(ops.find((x) => !P.includes(x)));
    P = P.slice(0, 2);
    if (P[0] === P[1]) P.pop();
    UI.paneles = P;
    return { P, ops };
  }
  function parsearFechas(txt) {
    const y = new Date().getFullYear();
    return [...new Set(String(txt || '').split(/[,;\s]+/).map((x) => {
      const m = x.trim().match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/); if (!m) return null;
      const yy = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(y);
      return yy + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    }).filter(Boolean))].sort();
  }
  const fechasTxt = (L) => (L || []).map((f) => RZFmt.larga(f)).join(', ');
  /* ---------- venta normal por día de la semana ---------- */
  const DL = ['', 'L', 'M', 'M', 'J', 'V', 'S'];
  function ventaCelda(c, k) {
    const v = k.venta || {}, on = v.usar !== false;
    const tit = v.base ? `Promedio de ${v.semanas || 4} semanas antes del ${T.corta(v.base)}${v.auto === false ? ' · editado a mano' : ''}` : 'Sin calcular';
    return `<div class="fila" style="gap:3px;flex-wrap:nowrap" title="${esc(tit)}"><input type="checkbox" data-pvon data-c="${esc(c)}"${on ? ' checked' : ''} title="Restar la venta normal">${[1, 2, 3, 4, 5, 6].map((w) => `<input class="num" data-pv="${w}" data-c="${esc(c)}" value="${v[w] != null ? v[w] : ''}" placeholder="${DL[w]}" title="${T.DIAS[w]}" style="width:40px;padding:0 4px"${on ? '' : ' disabled'}>`).join('')}<button class="btn sec mini" data-pvcalc data-c="${esc(c)}" title="Volver a calcular con las ventas (4 semanas antes de la temporada)">↻</button></div>`;
  }
  /** Primera carga de la clave en las temporadas activas: la venta se promedia de las 4 semanas antes. */
  const primeraCarga = (c) => Object.keys(T.demanda(PT(), c)).sort()[0] || null;
  const calculando = {}, intentado = {};
  /* Uno a la vez: así la primera lectura de ventas de la nube termina antes de la siguiente. */
  let colaVenta = Promise.resolve();
  const calcVenta = (c, forzar) => (colaVenta = colaVenta.then(() => calcVenta1(c, forzar)).catch(() => {}));
  async function calcVenta1(c, forzar) {
    const k = (T.plantaCfg().claves || {})[c] || {}, v = k.venta || {}, base = primeraCarga(c);
    if (!base || !window.RZVentas || calculando[c]) return;
    if (!forzar && v.base === base && (v.semanas === 4 || v.auto === false)) return;
    if (!forzar && v.auto === false) return;
    if (!forzar && intentado[c + base]) return;
    calculando[c] = true; intentado[c + base] = true;
    try {
      const out = { base, semanas: 4, auto: true, usar: v.usar !== false }, det = {};
      for (let w = 1; w <= 6; w++) {
        let f = T.sumar(base, -1); while (T.dow(f) !== w) f = T.sumar(f, -1);
        const r = await RZVentas.promedioDia({ claves: { [c]: 1, [c + 'D']: 1 }, fecha: f, semanas: 4, antesDe: base, areas: ['d', 'e'] });
        if (!r || !r.n) { if (forzar) toast('No hay ventas guardadas de las 4 semanas antes del ' + T.corta(base) + ' para ' + c + '.'); return; }
        out[w] = Math.round(r.prom || 0); det[w] = r.n;
      }
      propio = true; try { T.setPlanta((pl2) => { const o = (pl2.claves = pl2.claves || {})[c] || (pl2.claves[c] = {}); o.venta = out; }); } finally { propio = false; }
      if (forzar) toast(`Venta normal de ${c}: ${[1, 2, 3, 4, 5, 6].map((w) => DL[w] + ' ' + out[w]).join(' · ')}`);
      if ($('#t-prog')) rzSinSaltos($('#t-prog'), pintarProg);
    } catch (e) { if (forzar) toast('No se pudo leer las ventas: ' + (e.message || e)); }
    finally { calculando[c] = false; }
  }
  function pintarProg() {
    const t = PT(), el = $('#t-prog'), pl = T.plantaCfg();
    const act = T.todas().filter((x) => x.activa !== false && (x.lineas || []).length);
    if (!act.length) { el.innerHTML = '<div class="card"><p class="muted">No hay temporadas activas con pedido. Importa el Excel de una cadena.</p></div>'; return; }
    const { P, ops } = panelesProg(t);
    const prs = t.programadas || [];
    el.innerHTML = `<div class="card">
        <div class="evhead" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between">
          <div><h2>Programa de planta</h2><p class="sub" style="margin:0">Junta ${act.length} temporada${act.length === 1 ? '' : 's'}: ${esc(act.map((x) => x.cadena ? x.cadena + ' · ' + x.nombre : x.nombre).join(' / '))}. Un solo inventario y una sola capacidad por clave.</p></div>
          <div class="fila"><span class="muted" style="font-size:12px">Para imprimir:</span><button class="btn sec mini" id="expPdf">PDF</button><button class="btn sec mini" id="expXls">Excel</button></div>
        </div>
        ${prs.length ? `<div class="tbox" style="margin-top:10px"><table class="tb" style="width:auto"><thead><tr><th>Clave</th><th class="r">Cap. L–V (QQ)</th><th class="r">Cap. S–D (QQ)</th><th class="c" title="Restar a la capacidad la producción normal de la clave ese día (lo decidido en Control Producción o la venta promedio del día siguiente)">Descontar producción normal</th><th class="r">Unid. por QQ</th><th class="r">Vence (días)</th><th class="r">Edad máx. al cargar</th><th class="r">Inv. inicial (u)</th><th>Producido el</th><th class="r">Mínimo OH (u)</th><th title="Venta normal promedio por día (bodega + despacho, sin cambios) de las 4 semanas antes de la temporada. Se resta del OH teórico y la cubre el sugerido.">Venta normal por día (u) · L M M J V S</th></tr></thead><tbody>
          ${prs.map((c) => { const k = (pl.claves || {})[c] || {}, ini = k.inicial || {}; return `<tr><td class="b">${esc(c)}</td>
            <td class="r"><input class="num${k.capLV ? '' : ' aj'}" data-pk="capLV" data-c="${esc(c)}" value="${esc(k.capLV ?? '')}" placeholder="sin tope"></td>
            <td class="r"><input class="num${k.capSD ? '' : ' aj'}" data-pk="capSD" data-c="${esc(c)}" value="${esc(k.capSD ?? '')}" placeholder="sin tope"></td>
            <td class="c"><input type="checkbox" data-pk="descontar" data-c="${esc(c)}"${k.descontar ? ' checked' : ''}></td>
            <td class="r"><input class="num" data-pk="uxq" data-c="${esc(c)}" value="${esc(k.uxq ?? '')}" placeholder="${fmt(T.uxq({ params: {} }, c), 0)}"></td>
            <td class="r"><input class="num" data-pk="vence" data-c="${esc(c)}" value="${esc(k.vence ?? '')}" placeholder="21"></td>
            <td class="r"><input class="num" data-pk="edadMax" data-c="${esc(c)}" value="${esc(k.edadMax ?? '')}" placeholder="${T.edadMax(t, c)}"></td>
            <td class="r"><input class="num" data-pk="iniN" data-c="${esc(c)}" value="${esc(ini.n || '')}" placeholder="0"></td>
            <td><input type="date" data-pk="iniF" data-c="${esc(c)}" value="${esc(ini.f || '')}" style="background:var(--s2);color:var(--tx);border:1px solid var(--line2);border-radius:6px;padding:3px 6px"></td>
            <td class="r"><input class="num" data-pk="minOH" data-c="${esc(c)}" value="${esc(k.minOH || '')}" placeholder="0"></td>
            <td>${ventaCelda(c, k)}</td></tr>`; }).join('')}
        </tbody></table></div>` : '<p class="msg">Ninguna clave lleva programa propio: márcalas en la pestaña Temporada.</p>'}
        <div class="grid4" style="margin-top:12px">
          <label class="campo" title="1 = lo que se produce hoy se puede cargar desde mañana. No es la edad máxima.">Días entre producir y poder cargar (normal: 1)<input id="gDesfase" type="number" min="0" max="7" value="${T.desfase()}"></label>
          <label class="campo">Redondeo del sugerido (QQ)<select id="gRed">${[1, 0.5, 0.1].map((v) => `<option value="${v}"${T.redondeo() === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
          <div class="campo">Días que no se produce<div class="chips">${DIAS_CORTO.map((d, i) => `<label class="chip${(pl.sinProd || []).includes(i) ? ' on' : ''}"><input type="checkbox" data-gsinp="${i}"${(pl.sinProd || []).includes(i) ? ' checked' : ''}>${d}</label>`).join('')}</div></div>
          <label class="campo">Fechas que no se produce (dd/mm)<input id="gFechas" value="${esc(fechasTxt(pl.sinFechas))}" placeholder="24/12, 25/12, 01/01/2027"></label>
        </div>
        ${(() => { const dp = T.despacho(), cf = pl.despacho || {}, nP = T.pedidosTemp().length;
          return `<div class="desp"><b>Despacho</b><span class="muted">Pedidos de la app Pedidos marcados <i>Va a Temporada</i>: ${nP ? `${nP} pedido${nP === 1 ? '' : 's'} de ${esc(dp.claves.join(', ') || '—')}` : 'ninguno por ahora'}.</span>
            <label class="sw"><input type="checkbox" id="gDespAct"${cf.activo !== false ? ' checked' : ''}> Entra al programa</label>
            <label class="inl">Se carga <input id="gDespDias" type="number" min="0" max="7" value="${dp.diasAntes}" style="width:56px"> días antes de la entrega al cliente</label></div>`; })()}
      </div>
      <div class="prog2${P.length > 1 ? ' dos' : ''}">${P.map((c, i) => `<div class="pane" data-pane="${i}">${paneHTML(t, c, i, ops)}</div>`).join('')}</div>`;
    P.forEach((c, i) => enlazarPane(el.querySelector(`[data-pane="${i}"]`), c, i));
    $('#expPdf').onclick = () => exportarProg('pdf');
    $('#expXls').onclick = () => exportarProg('xlsx');
    const actualizarTodo = () => P.forEach((c, i) => { if (c !== '__otras') actualizarPane(el.querySelector(`[data-pane="${i}"]`), c); });
    const plan = (fn, repintar) => { propio = true; try { T.setPlanta(fn); } finally { propio = false; } if (repintar) rzSinSaltos($('#t-prog'), pintarProg); else actualizarTodo(); };
    $$('[data-pk]', el).forEach((inp) => { inp.onchange = () => {
      const k = inp.dataset.pk, c = inp.dataset.c, v = parseFloat(String(inp.value).replace(/,/g, ''));
      plan((pl2) => {
        const o = (pl2.claves = pl2.claves || {})[c] || (pl2.claves[c] = {});
        if (k === 'descontar') o.descontar = inp.checked;
        else if (k === 'iniN' || k === 'iniF') { const ini = o.inicial || {}; if (k === 'iniN') ini.n = isFinite(v) && v > 0 ? Math.round(v) : 0; else ini.f = inp.value || null; if (ini.n || ini.f) o.inicial = ini; else delete o.inicial; }
        else if (isFinite(v) && v > 0) o[k] = v; else delete o[k];
      });
      if (k === 'capLV' || k === 'capSD') inp.classList.toggle('aj', !(isFinite(v) && v > 0));
    }; });
    $$('[data-pv]', el).forEach((inp) => { inp.onchange = () => {
      const c = inp.dataset.c, w = +inp.dataset.pv, v = parseFloat(String(inp.value).replace(/,/g, ''));
      plan((pl2) => { const o = (pl2.claves = pl2.claves || {})[c] || (pl2.claves[c] = {}); const vt = o.venta = { ...(o.venta || {}) }; vt[w] = isFinite(v) && v >= 0 ? Math.round(v) : 0; vt.auto = false; });
    }; });
    $$('[data-pvon]', el).forEach((inp) => { inp.onchange = () => plan((pl2) => { const o = (pl2.claves = pl2.claves || {})[inp.dataset.c] || (pl2.claves[inp.dataset.c] = {}); o.venta = { ...(o.venta || {}), usar: inp.checked }; }, true); });
    $$('[data-pvcalc]', el).forEach((b) => { b.onclick = () => calcVenta(b.dataset.c, true); });
    prs.forEach((c) => calcVenta(c, false));
    $('#gDesfase').onchange = (e) => plan((pl2) => { pl2.desfase = Math.max(0, Math.min(7, +e.target.value || 0)); });
    $('#gRed').onchange = (e) => plan((pl2) => { pl2.redondeo = +e.target.value; });
    $$('[data-gsinp]', el).forEach((i) => { i.onchange = () => plan((pl2) => { const s2 = new Set(pl2.sinProd || []); const d = +i.dataset.gsinp; if (i.checked) s2.add(d); else s2.delete(d); pl2.sinProd = [...s2].sort(); }, true); });
    $('#gDespAct').onchange = (e) => plan((pl2) => { (pl2.despacho = pl2.despacho || {}).activo = e.target.checked; }, true);
    $('#gDespDias').onchange = (e) => plan((pl2) => { (pl2.despacho = pl2.despacho || {}).diasAntes = Math.max(0, Math.min(7, Math.round(+e.target.value || 0))); }, true);
    $('#gFechas').onchange = (e) => { const L = parsearFechas(e.target.value); plan((pl2) => { pl2.sinFechas = L; }, true); };
  }

  /* ---------- exportar el programa (QQ por día) ----------
     Como la tabla de Kurt: DIA · FECHA · una columna por clave con programa propio · Total. Del primer al
     último día con producción. */
  function datosExport(t) {
    const cs = (t.programadas || []).length ? t.programadas : (t.claves || []);
    const m = {}; cs.forEach((c) => { m[c] = T.prodDe(t, c); });
    const fs = [...new Set(cs.flatMap((c) => Object.keys(m[c]).filter((f) => m[c][f])))].sort();
    if (!fs.length) return null;
    const filas = [];
    for (let f = fs[0]; f <= fs[fs.length - 1]; f = T.sumar(f, 1)) {
      const [y, mm, d] = f.split('-');
      filas.push({ dia: T.DIAS[T.dow(f)].toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, ''), fecha: d + '.' + mm + '.' + y, fechaTxt: RZFmt.larga(f), q: cs.map((c) => +m[c][f] || 0) });
    }
    const tot = cs.map((_, i) => filas.reduce((a, r) => a + r.q[i], 0));
    const cad = [...new Set(T.todas().filter((x) => x.activa !== false && (x.lineas || []).length).map((x) => x.cadena || x.nombre))];
    return { cs, filas, tot, titulo: 'Planta · ' + cad.join(', ') };
  }
  const qtxt = (v) => (v ? (Math.round(v * 10) / 10).toLocaleString('es-GT', { maximumFractionDigits: 1 }) : '0');
  function exportarProg(tipo) {
    const t = PT();
    const E = datosExport(t);
    if (!E) { toast('Todavía no hay QQ programados.'); return; }
    const base = 'Programa produccion planta ' + new Date().toISOString().slice(0, 10);
    if (tipo === 'xlsx') {
      const aoa = [['DIA', 'FECHA', ...E.cs], ...E.filas.map((r) => [r.dia, r.fecha, ...r.q]), ['Total', '', ...E.tot]];
      const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 13 }, { wch: 12 }, ...E.cs.map(() => ({ wch: 8 }))];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Programa'); XLSX.writeFile(wb, base + '.xlsx');
      return;
    }
    const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'pt', format: 'letter' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    const cw = [92, 82, ...E.cs.map(() => 58)], tw = cw.reduce((a, b) => a + b, 0), x0 = (W - tw) / 2;
    const rh = 17, azul = [31, 78, 121], gris = [221, 221, 221];
    let y = 56;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(20); doc.text('Programa de producción (QQ)', x0, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(90); doc.text(E.titulo, x0, y + 14);
    y += 28;
    const fila = (vals, o) => {
      let x = x0;
      if (o.fondo) { doc.setFillColor(...o.fondo); doc.rect(x0, y, tw, rh, 'F'); }
      doc.setFont('helvetica', o.bold ? 'bold' : 'normal'); doc.setFontSize(9.5); doc.setTextColor(...(o.tx || [20, 20, 20]));
      vals.forEach((v, i) => { const al = i < 2 ? 'left' : 'right'; doc.text(String(v), al === 'left' ? x + 5 : x + cw[i] - 6, y + rh - 5, { align: al }); x += cw[i]; });
      y += rh;
    };
    const cab = () => fila(['DIA', 'FECHA', ...E.cs], { fondo: azul, tx: [255, 255, 255], bold: true });
    cab();
    E.filas.forEach((r, i) => {
      if (y + rh > H - 50) { doc.addPage(); y = 50; cab(); }
      fila([r.dia, r.fechaTxt, ...r.q.map(qtxt)], { fondo: i % 2 === 0 ? gris : null });
    });
    doc.setDrawColor(...azul); doc.setLineWidth(1.2); doc.line(x0, y, x0 + tw, y);
    fila(['Total', '', ...E.tot.map(qtxt)], { bold: true });
    doc.setLineWidth(0.6); doc.line(x0, y, x0 + tw, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(130);
    doc.text('Centro de Control · Temporadas · ' + RZFmt.hora(new Date()), x0, H - 30);
    const blob = doc.output('blob'), url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = base + '.pdf'; document.body.appendChild(a); a.click(); a.remove();
    window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function selectorPane(c, i, ops) {
    const nom = (x) => (x === '__otras' ? 'Sin programa' : x);
    return `<div class="seg" role="tablist">${ops.map((x) => `<button data-pn="${i}" data-cl="${esc(x)}" class="${x === c ? 'on' : ''}">${esc(nom(x))}</button>`).join('')}</div>`;
  }
  function paneHTML(t, c, i, ops) {
    if (c === '__otras') return `<div class="card"><div class="fila" style="justify-content:space-between;margin-bottom:8px"><h2>Sin programa propio</h2>${selectorPane(c, i, ops)}</div>${otras(t)}</div>`;
    const r = T.rango(t), em = T.edadMax(t, c), h = T.hoy(), prog = (t.prog || {})[c] || {}, ohR = (T.plantaCfg().ohReal || {})[c] || {};
    /* Mismas fechas en las dos mitades, para leerlas fila con fila. */
    const prs = t.programadas || [];
    const desde = [r ? T.sumar(r.desde, -Math.max(em, ...prs.map((x) => T.edadMax(t, x)))) : h, ...prs.flatMap((x) => Object.keys((t.prog || {})[x] || {}))].sort()[0], hasta = r ? r.hasta : desde;
    const fs = []; for (let f = desde; f <= hasta; f = T.sumar(f, 1)) fs.push(f);
    const corta = (f) => T.corta(f);
    const k = (T.plantaCfg().claves || {})[c] || {};
    return `<div class="card">
      <div class="fila" style="justify-content:space-between;margin-bottom:6px"><h2>${esc(c)} · Programa</h2>${selectorPane(c, i, ops)}</div>
      <p class="sub" style="margin:0 0 8px">${fmt(T.uxq(t, c), 0)} u/QQ · vence ${T.vence(t, c)} d · edad máx. ${em} d · capacidad ${k.capLV ? fmt(k.capLV, 1) + ' QQ L–V' : '<span style="color:var(--rz-warn)">sin tope L–V</span>'} · ${k.capSD ? fmt(k.capSD, 1) + ' QQ S–D' : '<span style="color:var(--rz-warn)">sin tope S–D</span>'}${k.descontar ? ' · menos la producción normal' : ''}</p>
      <div class="kpis kp-mini" data-kpis></div>
      <p class="msg" data-sugtxt style="margin:0 0 8px"></p>
      <div data-avisos></div>
      <div class="fila" style="margin:0 0 8px"><button class="btn sec mini" data-acc="sugH">Sugerido desde hoy</button><button class="btn sec mini" data-acc="sug">Sugerido completo</button><button class="btn sec mini" data-acc="limpiar">Limpiar</button></div>
      <div class="tbox tabla-dias" style="max-height:calc(100vh - 330px)"><table class="tb"><thead><tr><th>Día</th>${COLS_P.map(([, n]) => `<th class="r">${n}</th>`).join('')}</tr></thead><tbody>
        ${fs.map((f) => `<tr data-f="${f}" class="${f === h ? 'hoy' : ''}${T.produce(t, f) ? '' : ' sinp'}"><td title="${fLarga(f)}${T.produce(t, f) ? '' : ' · no se produce'}">${corta(f)}</td>
          <td class="r"><input class="num" data-qq="${f}" inputmode="decimal" autocomplete="off" value="${prog[f] ? prog[f] : ''}"></td>${COLS_P.slice(1).map(([kk]) => kk === 'real' ? `<td class="r" data-k="real"><input class="num" data-ohr="${f}" inputmode="numeric" autocomplete="off" value="${ohR[f] != null ? ohR[f] : ''}"></td>` : `<td class="r" data-k="${kk}"></td>`).join('')}</tr>`).join('')}
        <tr class="tot" data-tot><td>Total</td><td class="r" data-t="qq"></td><td class="r" data-t="sug"></td><td></td><td class="r" data-t="prod"></td><td class="r" data-t="pedido"></td><td class="r" data-t="venta"></td><td class="r" data-t="sobra"></td><td></td><td class="r" data-t="falta"></td><td></td></tr>
      </tbody></table></div></div>`;
  }
  /* Recalcula y escribe solo los números del panel (no toca las casillas). */
  function actualizarPane(box, c) {
    const t = PT(); if (!box) return;
    const S = simularReal(t, c), sug = sugerirReal(t, c, null), Ss = T.simular(t, c, sug.prog), em = T.edadMax(t, c);
    const porF = {}; S.dias.forEach((d) => { porF[d.f] = d; });
    // Carga de cada cadena por día, para el detalle al pasar el mouse.
    const porCad = {}; (t.lineas || []).forEach((l) => { const n = +((l.q || {})[c]) || 0; if (!n || !l.carga) return; const m = porCad[l.carga] || (porCad[l.carga] = {}); m[l.cadena] = (m[l.cadena] || 0) + n; });
    const pon = (td, txt, cls, tit) => { if (!td) return; td.textContent = txt; td.className = 'r' + (cls ? ' ' + cls : ''); td.title = tit || ''; };
    let nSobre = 0, conTope = false;
    box.querySelectorAll('tr[data-f]').forEach((tr) => {
      const f = tr.dataset.f, d = porF[f] || {}, q = (k) => tr.querySelector(`[data-k="${k}"]`);
      const cd = T.capDia(c, f), qq = d.qq || 0;
      pon(q('sug'), sug.prog[f] ? fmt(sug.prog[f], 1) : '', 'gr');
      if (isFinite(cd.cap)) {
        conTope = true;
        const libre = cd.cap - qq;
        pon(q('libre'), cd.base || cd.cap ? fmt(libre, 1) : (T.produce(t, f) ? '0' : '—'), libre < -1e-9 ? 'neg b' : 'gr',
          cd.base ? `Capacidad ${fmt(cd.base, 1)} QQ${cd.normal ? ` − producción normal ${fmt(cd.normal, 1)} (${cd.normalDe})` : ''} − programado ${fmt(qq, 1)}` : 'No se produce');
        if (libre < -1e-9) nSobre++;
      } else pon(q('libre'), '', '');
      pon(q('prod'), d.prod ? fmt(d.prod, 0) : '');
      const pc = porCad[f] || {};
      pon(q('pedido'), d.pedido ? fmt(d.pedido, 0) : '', 'b', Object.keys(pc).length > 1 || Object.keys(pc).length === 1 ? Object.entries(pc).map(([k, v]) => k + ': ' + fmt(v, 0)).join(' · ') : '');
      pon(q('venta'), d.venta ? fmt(d.venta, 0) : '', 'gr', d.venta ? 'Venta normal promedio de un ' + T.DIAS[T.dow(f)] + ': sale del mismo producto del programa' : '');
      pon(q('falta'), d.falta ? fmt(d.falta, 0) : '', d.falta ? 'neg b' : '');
      pon(q('oh'), d.oh != null && (d.oh || d.prod || d.pedido || d.venta) ? fmt(d.oh, 0) : '', d.oh < 0 ? 'neg b' : d.bajoMin ? 'warn b' : '');
      const inp = tr.querySelector('[data-qq]'), sobre = isFinite(cd.cap) && qq > cd.cap + 1e-9;
      if (inp) { inp.classList.toggle('sobreCap', sobre); inp.title = sobre ? 'Pasa la capacidad libre de ' + fmt(cd.cap, 1) + ' QQ' : ''; }
      pon(q('edad'), d.edad != null ? d.edad + ' d' : '', d.viejo ? 'warn b' : '');
      const ir = tr.querySelector('[data-ohr]');
      if (ir) {
        const man = ((T.plantaCfg().ohReal || {})[c] || {})[f], cp = conteoProd(c, f), real = man != null ? man : cp;
        if (document.activeElement !== ir) ir.value = man != null ? man : '';
        ir.placeholder = cp != null ? fmt(cp, 0) : '';
        const dif = real != null && d.oh != null ? real - d.oh : null;
        ir.classList.toggle('difNeg', dif != null && dif < 0); ir.classList.toggle('difPos', dif != null && dif > 0);
        ir.title = real == null ? 'Conteo de cierre del día (se llena solo con el INV PM de Control Producción)'
          : `${man != null ? 'Escrito aquí' : 'Conteo de cierre de Control Producción'}: ${fmt(real, 0)}${cp != null && man != null ? ' · Producción contó ' + fmt(cp, 0) : ''} · OH teórico ${fmt(d.oh || 0, 0)} · diferencia ${dif > 0 ? '+' : ''}${fmt(dif, 0)}`;
      }
    });
    const tt = (k) => box.querySelector(`[data-t="${k}"]`);
    pon(tt('qq'), fmt(S.tot.qq, 1)); pon(tt('sug'), fmt(Ss.tot.qq, 1)); pon(tt('prod'), fmt(S.tot.prod, 0)); pon(tt('pedido'), fmt(S.tot.pedido, 0)); pon(tt('venta'), S.tot.venta ? fmt(S.tot.venta, 0) : '');
    pon(tt('falta'), fmt(S.tot.falta, 0), S.tot.falta ? 'neg' : ''); pon(tt('sobra'), fmt(S.tot.sobra, 0));
    const kpi = (k, v, cl) => `<div class="kpi"><small>${k}</small><b class="${cl || ''}">${v}</b></div>`;
    box.querySelector('[data-kpis]').innerHTML = kpi('QQ', fmt(S.tot.qq, 1)) + kpi('Pedido', fmt(S.tot.pedido, 0)) + (S.tot.venta ? kpi('Venta normal', fmt(S.tot.venta, 0)) : '') + kpi('Faltante', fmt(S.tot.falta, 0), S.tot.falta ? 'neg' : '') + kpi(S.minOH ? 'Sobrante (mín. ' + fmt(S.minOH, 0) + ')' : 'Sobrante', fmt(S.tot.sobra, 0), S.tot.sobra > (S.minOH || 0) + S.u * 3 ? 'warn' : '') + kpi('Vencido', fmt(S.tot.vencido, 0), S.tot.vencido ? 'neg' : '');
    const sf = Object.values(sug.falta).reduce((a, b) => a + b, 0);
    box.querySelector('[data-sugtxt]').innerHTML = `Sugerido: ${fmt(Ss.tot.qq, 1)} QQ, sobrante ${fmt(sug.real ? sug.sobraReal : Ss.tot.sobra, 0)} u${sug.real ? ` · <span title="Desde el ${T.corta(T.sumar(sug.real.f, 1))} el sugerido parte del conteo real y solo cubre las cargas que faltan">parte del OH real del ${T.corta(sug.real.f)} (${fmt(sug.real.n, 0)} u)</span>` : ''}${sf ? `, <span style="color:var(--rz-crit)">no alcanza la capacidad: faltan ${fmt(sf, 0)} u</span>` : ''}.`;
    const av = [];
    if (S.tot.falta) av.push(`<div class="aviso r">Al final faltan ${fmt(S.tot.falta, 0)} u para cubrir las cargas.</div>`);
    else if (S.tot.diasFalta) av.push(`<div class="aviso">${S.tot.diasFalta} día(s) no tienen producto listo para toda la carga: lo que falta sale tarde (columna FALTA).</div>`);
    if (S.tot.bajoMin) av.push(`<div class="aviso">${S.tot.bajoMin} día(s) cierran con OH debajo del mínimo de ${fmt(S.minOH, 0)} u.</div>`);
    if (nSobre) av.push(`<div class="aviso r">${nSobre} día(s) pasan la capacidad de la planta (columna Cap. libre en rojo).</div>`);
    if (!conTope) av.push('<div class="aviso">Sin capacidad diaria el sugerido puede cargar todo en un solo día: ponla arriba (L–V y S–D).</div>');
    { const k = (T.plantaCfg().claves || {})[c] || {}; if (k.descontar && T.ventaCfg(t, c)) av.push('<div class="aviso">Esta clave resta la venta normal del OH y además descuenta la producción normal de la capacidad: la venta se estaría contando dos veces. Quita uno de los dos.</div>'); }
    if (T.desfase() > 2) av.push(`<div class="aviso">Lo producido no se puede cargar hasta ${T.desfase()} días después. Normalmente es 1.</div>`);
    if (S.tot.vencido) av.push(`<div class="aviso r">Se vencerían ${fmt(S.tot.vencido, 0)} u antes de cargarse.</div>`);
    if (S.tot.viejo) av.push(`<div class="aviso">${S.tot.viejo} día(s) cargan producto de más de ${em} días.</div>`);
    box.querySelector('[data-avisos]').innerHTML = av.join('');
  }
  function enlazarPane(box, c, i) {
    if (!box) return;
    box.querySelectorAll('[data-pn]').forEach((b) => { b.onclick = () => {
      const x = b.dataset.cl, P = UI.paneles.slice(), o = P.indexOf(x);
      if (o >= 0 && o !== i) P[o] = P[i];   // si la otra mitad ya lo muestra, se intercambian
      P[i] = x; UI.paneles = P; guardaUI(); rzSinSaltos($('#t-prog'), pintarProg);
    }; });
    if (c === '__otras') return;
    actualizarPane(box, c);
    const setProg = (fn, repintar) => {
      propio = true;
      try { T.setPlanta((pl) => { pl.prog = pl.prog || {}; pl.prog[c] = pl.prog[c] || {}; fn(pl.prog[c]); }); } finally { propio = false; }
      const m = (T.plantaCfg().prog || {})[c] || {};
      if (repintar) box.querySelectorAll('[data-qq]').forEach((inp) => { const v = m[inp.dataset.qq]; inp.value = v ? v : ''; });
      actualizarPane(box, c);
    };
    box.querySelectorAll('[data-ohr]').forEach((inp) => { inp.onchange = () => {
      propio = true;
      try { T.setPlanta((pl) => { pl.ohReal = pl.ohReal || {}; const m = pl.ohReal[c] = pl.ohReal[c] || {}; const v = parseFloat(String(inp.value).replace(/,/g, '')); if (String(inp.value).trim() !== '' && isFinite(v)) m[inp.dataset.ohr] = v; else delete m[inp.dataset.ohr]; }); } finally { propio = false; }
      actualizarPane(box, c);
    }; });
    box.querySelectorAll('[data-qq]').forEach((inp) => { inp.onchange = () => setProg((m) => { const v = parseFloat(String(inp.value).replace(',', '.')); if (isFinite(v) && v > 0) m[inp.dataset.qq] = v; else delete m[inp.dataset.qq]; }); });
    const h = T.hoy();
    box.querySelector('[data-acc="sug"]').onclick = () => { const p = (T.plantaCfg().prog || {})[c] || {}; if (Object.keys(p).length && !confirm('¿Reemplazar todo el programa de ' + c + ' por el sugerido?')) return; const g = sugerirReal(PT(), c, null); setProg((m) => { Object.keys(m).forEach((k) => delete m[k]); Object.assign(m, g.prog); }, true); };
    box.querySelector('[data-acc="sugH"]').onclick = () => {
      if (!confirm('¿Reemplazar el programa de ' + c + ' desde hoy (' + T.corta(h) + ') por el sugerido? Lo de días anteriores se queda.')) return;
      const x = PT();
      /* Con OH real: desde el día siguiente al conteo, con el conteo como inventario. */
      const R = ultimoReal(x, c);
      if (R) { const g = sugerirReal(x, c, h), de = T.sumar(R.f, 1) > h ? T.sumar(R.f, 1) : h; setProg((m) => { Object.keys(m).forEach((k) => { if (k >= de) delete m[k]; }); Object.entries(g.prog).forEach(([f, v]) => { if (f >= de) m[f] = v; }); }, true); return; }
      const antes = {}; Object.entries((x.prog || {})[c] || {}).forEach(([f, v]) => { if (f < h) antes[f] = v; });
      const S0 = T.simular(x, c, antes); const dem = {}; S0.dias.forEach((d) => { if (d.f >= h && d.falta) dem[d.f] = d.falta; });
      const g = T.sugerir({ ...x, params: { ...(x.params || {}), inicial: {} }, lineas: Object.entries(dem).map(([f, n]) => ({ carga: f, q: { [c]: n } })) }, c, h);
      setProg((m) => { Object.keys(m).forEach((k) => { if (k >= h) delete m[k]; }); Object.assign(m, g.prog); }, true);
    };
    box.querySelector('[data-acc="limpiar"]').onclick = () => { if (confirm('¿Borrar el programa de ' + c + '?')) setProg((m) => Object.keys(m).forEach((k) => delete m[k]), true); };
  }
  function otras(t) {
    const cs = (t.claves || []).filter((c) => !T.esProgramada(t, c));
    if (!cs.length) return '<div class="card"><p class="muted">Todas las claves llevan programa propio.</p></div>';
    const m = {}; cs.forEach((c) => { Object.entries(T.prodDe(t, c)).forEach(([f, qq]) => { (m[f] = m[f] || {})[c] = qq; }); });
    const fs = Object.keys(m).sort(), h = T.hoy();
    return `<div class="card"><h2>Producción calculada de las claves sin programa</h2><p class="sub">Lo que se carga cada día se produce ${T.desfase(t) === 1 ? 'el día anterior' : T.desfase(t) + ' días antes'}, en QQ al medio quintal de arriba. Esto es lo que pasa a la tarjeta de temporada de Control Producción.</p>
      <div class="tbox"><table class="tb" style="width:auto"><thead><tr><th>Día de producción</th>${cs.map((c) => `<th class="r">${esc(c)} QQ</th><th class="r">${esc(c)} u</th>`).join('')}</tr></thead><tbody>
      ${fs.map((f) => `<tr class="${f === h ? 'hoy' : ''}"><td>${fLarga(f)}</td>${cs.map((c) => `<td class="r b">${m[f][c] ? fmt(m[f][c], 1) : ''}</td><td class="r gr">${m[f][c] ? fmt(T.demanda(t, c)[T.sumar(f, T.desfase(t))] || 0, 0) : ''}</td>`).join('')}</tr>`).join('')}
      <tr class="tot"><td>Total</td>${cs.map((c) => `<td class="r">${fmt(Object.values(T.prodDe(t, c)).reduce((a, b) => a + b, 0), 1)}</td><td class="r">${fmt(T.totalClave(t, c), 0)}</td>`).join('')}</tr></tbody></table></div></div>`;
  }

  /* ---------- pestaña Resumen ---------- */
  /* Resumen: una tarjeta por temporada activa y una del total que las suma. Cada tarjeta muestra, para el día
     de carga elegido (o toda la temporada), lo que carga cada ruta por tipo de pan en unidades; tocando una ruta
     se ven sus tiendas. */
  function diaInicial(dias) { const h = T.hoy(); return dias.includes(h) ? h : (dias.find((f) => f > h) || dias[dias.length - 1]); }
  /* Resumen por día de carga (sale de la planta) o por día de entrega (llega a la tienda); sin entrega, la de carga. */
  const esEnt = () => UI.rModo === 'entrega';
  const fD = (l) => (esEnt() ? l.entrega || l.carga : l.carga);
  const fO = (l) => (esEnt() ? l.carga : l.entrega);
  function tarjetaResumen(o) {
    const { id, titulo, sub, color, L0, cs, tagsRuta, prodTxt } = o;
    const dias = [...new Set(L0.map((l) => fD(l)).filter(Boolean))].sort();
    UI.rDia = UI.rDia || {}; UI.rAb = UI.rAb || {};
    let d = UI.rDia[id]; if (d !== '__todo' && !dias.includes(d)) d = diaInicial(dias);
    const L = d === '__todo' ? L0 : L0.filter((l) => fD(l) === d);
    const suma = (ls) => { const q = {}; ls.forEach((l) => cs.forEach((c) => { const n = +(l.q || {})[c] || 0; if (n) q[c] = (q[c] || 0) + n; })); return q; };
    const tot = suma(L), totU = cs.reduce((a, c) => a + (tot[c] || 0), 0);
    const pr = {}; L.forEach((l) => { const r = l.ruta || '(sin ruta)'; (pr[r] = pr[r] || []).push(l); });
    const rutas = Object.keys(pr).sort((a, b) => cs.reduce((x, c) => x + (suma(pr[b])[c] || 0), 0) - cs.reduce((x, c) => x + (suma(pr[a])[c] || 0), 0) || a.localeCompare(b, 'es'));
    const n0 = (n) => (n ? fmt(n, 0) : '');
    const nTiendas = (ls) => new Set(ls.map((l) => l.suc)).size;
    const iD = dias.indexOf(d), h = T.hoy();
    const chip = (f) => `<button type="button" class="pill${f === d ? ' on' : ''}" data-rd="${esc(id)}" data-f="${f}">${f === '__todo' ? 'Toda la temporada' : esc(T.DIAS[T.dow(f)].slice(0, 3) + ' ' + f.slice(8)) + (f === h ? ' · hoy' : '')}</button>`;
    const filas = rutas.map((r) => {
      const q = suma(pr[r]), abierta = !!UI.rAb[id + '|' + r];
      const det = abierta ? (() => { const ps = {}; pr[r].forEach((l) => { const k = (l._tn ? l._tn + ' · ' : '') + l.suc + (d === '__todo' ? ' · ' + T.corta(fD(l)) : ''); (ps[k] = ps[k] || []).push(l); });
        return Object.keys(ps).sort((a, b) => a.localeCompare(b, 'es')).map((k) => { const qq = suma(ps[k]); return `<tr class="rs-sub"><td>${esc(k)}</td><td></td>${cs.map((c) => `<td class="r">${n0(qq[c])}</td>`).join('')}<td class="r">${n0(cs.reduce((a, c) => a + (qq[c] || 0), 0))}</td></tr>`; }).join(''); })() : '';
      return `<tr class="click" data-rruta="${esc(id)}" data-r="${esc(r)}"><td><span class="rs-car">${abierta ? '▾' : '▸'}</span> ${esc(r)} ${(tagsRuta(r) || []).map((t) => `<span class="pill a">${esc(t)}</span>`).join(' ')}</td><td class="r">${nTiendas(pr[r])}</td>${cs.map((c) => `<td class="r">${n0(q[c])}</td>`).join('')}<td class="r b">${n0(cs.reduce((a, c) => a + (q[c] || 0), 0))}</td></tr>${det}`;
    }).join('');
    return `<div class="card rsc"><div class="rs-h"><div class="tdh" style="margin:0">${color ? `<span class="sw" style="background:${color}"></span>` : ''}<div><h2 style="margin:0">${esc(titulo)}</h2>${sub ? `<p class="sub" style="margin:2px 0 0">${esc(sub)}</p>` : ''}</div></div>
        <div class="fila" style="gap:4px"><button type="button" class="btn sec mini" data-rpdf="${esc(id)}" data-modo="dias" title="PDF de toda la temporada: unidades por clave en cada día de ${esEnt() ? 'entrega' : 'carga'}, sin detalle por ruta">Imprimir por día</button><button type="button" class="btn sec mini" data-rpdf="${esc(id)}" title="PDF para imprimir: rutas y ${esc(o.apLbl || 'rutas aparte')} por separado">Imprimir</button><button type="button" class="btn ghost mini" data-rnav="${esc(id)}" data-k="-1" aria-label="Día anterior"${d === '__todo' || iD <= 0 ? ' disabled' : ''}>‹</button><span class="rs-dia">${d === '__todo' ? 'Toda la temporada' : (esEnt() ? 'Entrega ' : 'Carga ') + fLarga(d)}</span><button type="button" class="btn ghost mini" data-rnav="${esc(id)}" data-k="1" aria-label="Día siguiente"${d === '__todo' || iD >= dias.length - 1 ? ' disabled' : ''}>›</button></div></div>
      <div class="rs-dias"><span class="muted" style="font-size:12px;align-self:center">${esEnt() ? 'Día de entrega' : 'Día de carga'}</span>${dias.map(chip).join('')}${chip('__todo')}</div>
      <div class="kpis kp-mini">${cs.filter((c) => tot[c]).map((c) => `<div class="kpi"><small>${esc(c)}</small><b>${fmt(tot[c], 0)} u</b></div>`).join('')}<div class="kpi"><small>Total</small><b>${fmt(totU, 0)} u</b></div></div>
      ${rutas.length ? `<div class="tbox"><table class="tb"><thead><tr><th>Ruta</th><th class="r">Tiendas</th>${cs.map((c) => `<th class="r">${esc(c)}</th>`).join('')}<th class="r">Total u</th></tr></thead><tbody>${filas}
        <tr class="tot"><td>Total · ${rutas.length} rutas</td><td class="r">${nTiendas(L)}</td>${cs.map((c) => `<td class="r">${n0(tot[c])}</td>`).join('')}<td class="r">${fmt(totU, 0)}</td></tr></tbody></table></div>` : '<p class="muted">Sin carga ese día.</p>'}
      <p class="sub" style="margin:8px 0 0">Toca una ruta para ver sus tiendas${d !== '__todo' ? (() => { const es = [...new Set(L.map((l) => fO(l)).filter(Boolean))].sort(); return es.length ? (esEnt() ? ' · se carga ' : ' · se entrega ') + es.map((e) => T.corta(e)).join(', ') : ''; })() : ''}${prodTxt && d !== '__todo' ? (() => { const cg = esEnt() ? [...new Set(L.map((l) => l.carga).filter(Boolean))].sort()[0] : d; return cg ? ' · ' + prodTxt(cg) : ''; })() : ''}</p></div>`;
  }
  /* PDF para imprimir la carga de un día (o de cada día): primero las rutas sin las «aparte» (CEDI de la cadena,
     p. ej. PARRAMOS) y en otra hoja las aparte; por ruta, sus tiendas con unidades por clave y el total. */
  function pdfCarga(o) {
    const { jsPDF } = window.jspdf, cs = o.cs.filter((c) => o.L0.some((l) => +(l.q || {})[c]));
    const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: cs.length > 7 ? 'landscape' : 'portrait' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), m = 36, rh = 15;
    const wNum = Math.min(58, Math.max(42, (W - 2 * m - 230) / (cs.length + 1))), wTienda = W - 2 * m - wNum * (cs.length + 2);
    const cw = [wTienda, wNum, ...cs.map(() => wNum), wNum];
    let y = 0, primera = true;
    const head = (tit, sub) => { if (!primera) doc.addPage(); primera = false; y = m + 6;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(20); doc.text(tit, m, y);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(90); doc.text(sub, m, y + 14); y += 28; enc(); };
    const fila = (vals, op) => {
      if (y + rh > H - m) { doc.addPage(); y = m; enc(); }
      if (op.fondo) { doc.setFillColor(...op.fondo); doc.rect(m, y, cw.reduce((a, b) => a + b, 0), rh, 'F'); }
      doc.setFont('helvetica', op.bold ? 'bold' : 'normal'); doc.setFontSize(op.fs || 9); doc.setTextColor(...(op.tx || [20, 20, 20]));
      let x = m; vals.forEach((v, j) => { const s = v == null ? '' : String(v); if (j === 0) doc.text(doc.splitTextToSize(s, cw[0] - 6)[0] || '', x + (op.ind || 3), y + 10.5); else doc.text(s, x + cw[j] - 3, y + 10.5, { align: 'right' }); x += cw[j]; });
      doc.setDrawColor(225); doc.line(m, y + rh, m + cw.reduce((a, b) => a + b, 0), y + rh); y += rh; };
    const enc = () => fila(['Ruta / tienda', 'Tiendas', ...cs, 'Total'], { bold: true, fondo: [31, 41, 55], tx: [255, 255, 255] });
    const n0 = (n) => (n ? Math.round(n).toLocaleString('en-US') : '');
    const suma = (ls) => { const q = {}; ls.forEach((l) => cs.forEach((c) => { q[c] = (q[c] || 0) + (+(l.q || {})[c] || 0); })); return q; };
    const tot = (q) => cs.reduce((a, c) => a + (q[c] || 0), 0);
    const seccion = (ls) => {
      const pr = {}; ls.forEach((l) => { (pr[l.ruta || '(sin ruta)'] = pr[l.ruta || '(sin ruta)'] || []).push(l); });
      Object.keys(pr).sort((a, b) => a.localeCompare(b, 'es')).forEach((r) => {
        const q = suma(pr[r]);
        fila([r, new Set(pr[r].map((l) => l.suc)).size, ...cs.map((c) => n0(q[c])), n0(tot(q))], { bold: true, fondo: [232, 236, 241] });
        const ps = {}; pr[r].forEach((l) => { const k = (l._tn ? l._tn + ' · ' : '') + l.suc; (ps[k] = ps[k] || []).push(l); });
        Object.keys(ps).sort((a, b) => a.localeCompare(b, 'es')).forEach((k) => { const qq = suma(ps[k]); fila([k, '', ...cs.map((c) => n0(qq[c])), n0(tot(qq))], { ind: 14, fs: 8.5 }); });
      });
      const q = suma(ls); fila(['TOTAL · ' + Object.keys(pr).length + ' ruta' + (Object.keys(pr).length === 1 ? '' : 's'), new Set(ls.map((l) => l.suc)).size, ...cs.map((c) => n0(q[c])), n0(tot(q))], { bold: true, fondo: [255, 229, 153] });
    };
    const apN = [...o.ap].join(', ') || 'rutas aparte';
    o.dias.forEach((f) => {
      const L = o.L0.filter((l) => fD(l) === f && cs.some((c) => +(l.q || {})[c]));
      if (!L.length) return;
      const ents = [...new Set(L.map((l) => fO(l)).filter(Boolean))].sort();
      const sub = (esEnt() ? 'Entrega ' : 'Carga ') + fLarga(f) + (ents.length ? (esEnt() ? ' · carga ' : ' · entrega ') + ents.map((e) => T.corta(e)).join(', ') : '');
      const norm = L.filter((l) => !o.ap.has(l.ruta)), ap = L.filter((l) => o.ap.has(l.ruta));
      if (norm.length) { head(o.titulo + ' · Rutas' + (o.ap.size ? ' (sin ' + apN + ')' : ''), sub); seccion(norm); }
      if (ap.length) { head(o.titulo + ' · ' + apN, sub); seccion(ap); }
    });
    if (primera) return toast('No hay carga ese día.');
    const nombre = (esEnt() ? 'Entrega ' : 'Carga ') + o.titulo.replace(/[\\/:*?"<>|]/g, '') + ' ' + (o.dias.length === 1 ? o.dias[0] : o.dias[0] + ' a ' + o.dias[o.dias.length - 1]) + '.pdf';
    doc.save(nombre);
  }
  /* PDF de toda la temporada por día de carga: unidades por clave y total, sin detalle por ruta. Primero las
     rutas sin las «aparte» (p. ej. PARRAMOS) y en otra hoja las aparte. */
  function pdfDias(o) {
    const { jsPDF } = window.jspdf, cs = o.cs.filter((c) => o.L0.some((l) => +(l.q || {})[c]));
    const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: cs.length > 8 ? 'landscape' : 'portrait' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), m = 36, rh = 17;
    const wNum = Math.min(64, Math.max(44, (W - 2 * m - 170) / (cs.length + 2))), cw = [Math.min(170, W - 2 * m - wNum * (cs.length + 2)), wNum, ...cs.map(() => wNum), wNum];
    const tw = cw.reduce((a, b) => a + b, 0);
    let y = 0, primera = true;
    const n0 = (n) => (n ? Math.round(n).toLocaleString('en-US') : '');
    const fila = (vals, op) => {
      if (y + rh > H - m) { doc.addPage(); y = m; enc(); }
      if (op.fondo) { doc.setFillColor(...op.fondo); doc.rect(m, y, tw, rh, 'F'); }
      doc.setFont('helvetica', op.bold ? 'bold' : 'normal'); doc.setFontSize(9.5); doc.setTextColor(...(op.tx || [20, 20, 20]));
      let x = m; vals.forEach((v, j) => { const s = v == null ? '' : String(v); if (j === 0) doc.text(s, x + 4, y + 11.5); else doc.text(s, x + cw[j] - 4, y + 11.5, { align: 'right' }); x += cw[j]; });
      doc.setDrawColor(225); doc.line(m, y + rh, m + tw, y + rh); y += rh; };
    const enc = () => fila([esEnt() ? 'Día de entrega' : 'Día de carga', 'Tiendas', ...cs, 'Total'], { bold: true, fondo: [31, 41, 55], tx: [255, 255, 255] });
    const tabla = (L, tit) => {
      if (!primera) doc.addPage(); primera = false; y = m + 6;
      const dias = [...new Set(L.map((l) => fD(l)).filter(Boolean))].sort();
      const r = dias.length ? 'del ' + T.corta(dias[0]) + ' al ' + T.corta(dias[dias.length - 1]) : '';
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(20); doc.text(o.titulo + ' · ' + tit, m, y);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(90); doc.text('Unidades por clave en cada día de ' + (esEnt() ? 'entrega' : 'carga') + ' · ' + r + ' · ' + dias.length + (dias.length === 1 ? ' día' : ' días'), m, y + 14); y += 28; enc();
      const T0 = {};
      dias.forEach((f) => { const ls = L.filter((l) => fD(l) === f), q = {}; ls.forEach((l) => cs.forEach((c) => { q[c] = (q[c] || 0) + (+(l.q || {})[c] || 0); }));
        cs.forEach((c) => { T0[c] = (T0[c] || 0) + (q[c] || 0); });
        fila([fLarga(f), new Set(ls.map((l) => l.suc)).size, ...cs.map((c) => n0(q[c])), n0(cs.reduce((a, c) => a + (q[c] || 0), 0))], {}); });
      fila(['TOTAL', '', ...cs.map((c) => n0(T0[c])), n0(cs.reduce((a, c) => a + (T0[c] || 0), 0))], { bold: true, fondo: [255, 229, 153] });
    };
    const L = o.L0.filter((l) => cs.some((c) => +(l.q || {})[c])), apN = [...o.ap].join(', ') || 'rutas aparte';
    const norm = L.filter((l) => !o.ap.has(l.ruta)), ap = L.filter((l) => o.ap.has(l.ruta));
    if (norm.length) tabla(norm, 'Rutas' + (o.ap.size ? ' (sin ' + apN + ')' : ''));
    if (ap.length) tabla(ap, apN);
    if (primera) return toast('Sin carga en la temporada.');
    doc.save((esEnt() ? 'Entrega por día ' : 'Carga por día ') + o.titulo.replace(/[\\/:*?"<>|]/g, '') + '.pdf');
  }
  function pintarResumen() {
    const el = $('#t-resumen');
    const act = T.todas().filter((x) => x.activa !== false && (x.lineas || []).length);
    if (!act.length) { el.innerHTML = '<div class="card"><p class="muted">No hay temporadas activas con pedido.</p></div>'; return; }
    act.forEach((t) => colorDe(t.id));
    const tags = (t) => (r) => [r === t.rutaCedi ? 'CEDI' : null, (t.rutasAparte || []).includes(r) ? 'aparte' : null].filter(Boolean);
    /* El rango es de los días de carga del pedido (T.rango también cuenta los días de producción del programa). */
    const sub = (t) => { const cs0 = (t.lineas || []).map((l) => fD(l)).filter(Boolean).sort(), r = cs0.length ? { desde: cs0[0], hasta: cs0[cs0.length - 1] } : null; return (t.cadena && t.nombre !== t.cadena ? t.nombre + ' · ' : '') + (r ? (esEnt() ? 'entrega ' : 'carga ') + T.corta(r.desde) + ' al ' + T.corta(r.hasta) + ' · ' : '') + new Set((t.lineas || []).map((l) => l.suc)).size + ' tiendas'; };
    const apDe = (t) => new Set([...(t.rutasAparte || []), t.rutaCedi].filter(Boolean));
    const cards = act.map((t) => tarjetaResumen({ apLbl: [...apDe(t)].join(', '), id: t.id, titulo: t.cadena || t.nombre, sub: sub(t), color: colorDe(t.id), L0: t.lineas || [], cs: t.claves || [], tagsRuta: tags(t),
      prodTxt: (f) => 'se produce ' + (T.desfase(t) === 1 ? 'el día anterior' : T.desfase(t) + ' días antes') + ' (' + T.corta(T.sumar(f, -T.desfase(t))) + ')' }));
    let total = '';
    if (act.length > 1) {
      const L0 = act.flatMap((t) => (t.lineas || []).map((l) => ({ ...l, _tn: t.cadena || t.nombre })));
      const cs = [...new Set(act.flatMap((t) => t.claves || []))];
      total = tarjetaResumen({ apLbl: [...new Set(act.flatMap((t) => [...apDe(t)]))].join(', '), id: '__total', titulo: 'Total de las ' + act.length + ' temporadas', sub: 'Suma lo que carga cada ruta en todas las temporadas', color: null, L0, cs,
        tagsRuta: (r) => [...new Set(act.flatMap((t) => tags(t)(r)))] });
    }
    el.innerHTML = `<div class="card rs-modo" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px"><b>Ver por</b>
        <div class="seg" role="group" aria-label="Ver el resumen por día de carga o de entrega"><button type="button" class="pill${esEnt() ? '' : ' on'}" data-rmodo="carga" aria-pressed="${!esEnt()}">Día de carga</button><button type="button" class="pill${esEnt() ? ' on' : ''}" data-rmodo="entrega" aria-pressed="${esEnt()}">Día de entrega</button></div>
        <span class="muted" style="font-size:12px">${esEnt() ? 'Agrupa por el día que llega a la tienda (el PDF también).' : 'Agrupa por el día que sale de la planta (el PDF también).'}</span></div><div class="rscards">${total}${cards.join('')}</div>`;
    const re = () => rzSinSaltos($('#t-resumen'), pintarResumen);
    el.onclick = (e) => {
      const pd = e.target.closest('[data-rpdf]');
      if (pd) {
        const id = pd.dataset.rpdf, ts = id === '__total' ? act : act.filter((t) => t.id === id);
        const L0 = ts.flatMap((t) => (t.lineas || []).map((l) => ({ ...l, _tn: id === '__total' ? (t.cadena || t.nombre) : '' })));
        const dias = [...new Set(L0.map((l) => fD(l)).filter(Boolean))].sort();
        const d = dias.includes((UI.rDia || {})[id]) || (UI.rDia || {})[id] === '__todo' ? UI.rDia[id] : diaInicial(dias);
        const ap = new Set(ts.flatMap((t) => [...apDe(t)]));
        if (pd.dataset.modo === 'dias') { pdfDias({ titulo: id === '__total' ? 'Total de las temporadas' : ((ts[0].cadena || ts[0].nombre) + (ts[0].cadena && ts[0].nombre !== ts[0].cadena ? ' · ' + ts[0].nombre : '')), L0, cs: [...new Set(ts.flatMap((t) => t.claves || []))], ap }); return; }
        pdfCarga({ titulo: id === '__total' ? 'Total de las temporadas' : ((ts[0].cadena || ts[0].nombre) + (ts[0].cadena && ts[0].nombre !== ts[0].cadena ? ' · ' + ts[0].nombre : '')), L0, cs: [...new Set(ts.flatMap((t) => t.claves || []))], dias: d === '__todo' ? dias : [d], ap });
        return;
      }
      const mo = e.target.closest('[data-rmodo]');
      if (mo) { if ((UI.rModo || 'carga') !== mo.dataset.rmodo) { UI.rModo = mo.dataset.rmodo; UI.rDia = {}; guardaUI(); re(); } return; }
      const a = e.target.closest('[data-rd],[data-rnav],[data-rruta]'); if (!a) return;
      UI.rDia = UI.rDia || {}; UI.rAb = UI.rAb || {};
      if (a.dataset.rd) { UI.rDia[a.dataset.rd] = a.dataset.f; }
      else if (a.dataset.rnav) {
        const id = a.dataset.rnav, L0 = id === '__total' ? act.flatMap((t) => t.lineas || []) : (act.find((t) => t.id === id) || {}).lineas || [];
        const dias = [...new Set(L0.map((l) => fD(l)).filter(Boolean))].sort();
        const cur = dias.includes(UI.rDia[id]) ? UI.rDia[id] : diaInicial(dias), k = dias.indexOf(cur) + +a.dataset.k;
        if (k >= 0 && k < dias.length) UI.rDia[id] = dias[k];
      } else { const k = a.dataset.rruta + '|' + a.dataset.r; UI.rAb[k] = !UI.rAb[k]; }
      guardaUI(); re();
    };
  }

  /* ---------- pestaña CEDI de la cadena ---------- */
  function capacidades() {
    const m = { ...USCalc.CAP_INICIAL };
    if (window.RZRend) RZRend.filas().forEach((f) => { if (!f.cliente && +f.bxp > 0) { m[f.clave] = +f.bxp; String(f.alias || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean).forEach((a) => { if (!(a in m)) m[a] = +f.bxp; }); } });
    return m;
  }
  function envioCedi(t, carga) {
    const L = (t.lineas || []).filter((l) => l.ruta === t.rutaCedi && l.carga === carga).sort((a, b) => a.suc.localeCompare(b.suc, 'es'));
    const lineas = [];
    L.forEach((l, i) => Object.entries(l.q || {}).forEach(([c, n]) => { if (+n) lineas.push({ fecha: l.entrega || carga, ruta: 'CEDI', codigo: c, tipo: 'Normal', cliente: String(i + 1), nombre: l.suc, cantidad: +n }); }));
    if (!lineas.length) return null;
    const E = USCalc.armar(lineas, { rutas: ['CEDI'], cap: capacidades(), viaje: USCalc.PARR_X_VIAJE });
    if (E.vacio) return null;
    E.sinCodigo = true;
    E.titulo = ((t.cadena || t.nombre || 'Cadena') + ' CEDI').toUpperCase();
    E.carga = carga;
    return E;
  }
  const nombrePdf = (t, E) => { const [y, m, d] = E.fecha.split('-'); return m + '_' + d + '_' + y + ' ' + String(t.nombre || t.cadena || 'Temporada').replace(/[\\/:*?"<>|]+/g, '-').trim() + ' CEDI.pdf'; };
  function pintarCedi() {
    const t = temp(), el = $('#t-cedi');
    if (!t) { el.innerHTML = ''; return; }
    if (!t.rutaCedi) { el.innerHTML = '<div class="card"><h2>CEDI de la cadena</h2><p class="sub">En la pestaña Temporada elige qué ruta es el CEDI de la cadena (p. ej. PARRAMOS para La Bodegona). Con eso armo el PDF de control de salida como el de UniSuper: cuadros por tienda y resumen por clave en parrillas.</p></div>'; return; }
    const fs = [...new Set((t.lineas || []).filter((l) => l.ruta === t.rutaCedi).map((l) => l.carga))].sort(), h = T.hoy();
    el.innerHTML = `<div class="card"><h2>${esc(t.rutaCedi)} · CEDI de ${esc(t.cadena || t.nombre)}</h2><p class="sub">Un PDF por día de carga: cuadros por tienda y el resumen por clave dos veces para cortar (parrillas de Rendimientos y capacidades).</p>
      <table class="tb"><thead><tr><th>Carga</th><th>Entrega</th><th class="r">Tiendas</th>${(t.claves || []).map((c) => `<th class="r">${esc(c)}</th>`).join('')}<th class="r">Parrillas</th><th></th></tr></thead><tbody>
      ${fs.map((f) => { const E = envioCedi(t, f); if (!E) return ''; const q = {}; E.resumen.forEach((r) => { q[r.it] = r.enviar; }); return `<tr class="${f === h ? 'hoy' : ''}"><td>${fLarga(f)}</td><td>${T.corta(E.fecha)}</td><td class="r">${E.tiendas.length}</td>${(t.claves || []).map((c) => `<td class="r">${q[c] ? fmt(q[c], 0) : ''}</td>`).join('')}<td class="r b">${fmt(E.parrillas, 0)}</td><td><button class="btn mini" data-pdf="${f}">PDF</button></td></tr>${E.avisos.filter((a) => a.t === 'r').map((a) => `<tr><td colspan="9"><div class="aviso r" style="margin:0">${esc(a.m)}</div></td></tr>`).join('')}`; }).join('')}
      </tbody></table></div>`;
    $$('[data-pdf]', el).forEach((b) => { b.onclick = () => {
      const E = envioCedi(t, b.dataset.pdf); if (!E) return;
      const doc = USCalc.pdf(E, window.jspdf.jsPDF), nombre = nombrePdf(t, E);
      const blob = doc.output('blob'), url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
      window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast('PDF listo: ' + nombre);
    }; });
  }

  /* ---------- resumen para la tarjeta del Centro ---------- */
  /* Lo mismo que la pestaña Resumen, por día de carga y por día de entrega: el total de las temporadas
     primero y luego cada una. Por día: rutas, tiendas y unidades por clave; y lo que se produce ese día. */
  function resumenTarjeta() {
    try {
      const act = T.todas().filter((x) => x.activa !== false && (x.lineas || []).length);
      if (!act.length) return null;
      const porDia = (L, campo) => { const m = {}; L.forEach((l) => { const f = campo === 'entrega' ? l.entrega || l.carga : l.carga; if (!f) return;
        const x = m[f] || (m[f] = { r: new Set(), s: new Set(), q: {} }); x.r.add(l.ruta || '(sin ruta)'); x.s.add(l.suc);
        Object.entries(l.q || {}).forEach(([c, n]) => { if (+n) x.q[c] = (x.q[c] || 0) + +n; }); });
        Object.keys(m).forEach((f) => { m[f] = { rutas: m[f].r.size, tiendas: m[f].s.size, q: m[f].q }; }); return m; };
      const grupo = (id, titulo, L, cs) => ({ id, titulo, claves: cs.filter((c) => L.some((l) => +(l.q || {})[c])), carga: porDia(L, 'carga'), entrega: porDia(L, 'entrega') });
      const gs = act.map((t) => grupo(t.id, t.cadena && t.nombre !== t.cadena ? t.cadena + ' · ' + t.nombre : (t.cadena || t.nombre), t.lineas || [], t.claves || []));
      if (act.length > 1) gs.unshift(grupo('__total', 'Total de las ' + act.length + ' temporadas', act.flatMap((t) => t.lineas || []), [...new Set(act.flatMap((t) => t.claves || []))]));
      /* Producción del programa por día (planta y por temporada), en el rango de los días de carga. */
      const fs = [...new Set(gs.flatMap((g) => Object.keys(g.carga).concat(Object.keys(g.entrega))))].sort();
      const prod = {};
      if (fs.length) for (let f = T.sumar(fs[0], -3); f <= fs[fs.length - 1]; f = T.sumar(f, 1)) {
        const xs = T.extraDia(f).filter((x) => x.qq > 0); if (xs.length) prod[f] = xs.map((x) => ({ id: x.id, clave: x.clave, qq: Math.round(x.qq * 10) / 10 }));
      }
      return { grupos: gs, prod };
    } catch (_) { return null; }
  }
  function publicar() {
    const h = T.hoy(), act = T.todas().filter((t) => { const r = T.rango(t); return t.activa !== false && r && r.hasta >= h; });
    const datos = { temporadas: act.map((t) => {
      const r = T.rango(t);
      const prodHoy = T.extraDia(h).filter((x) => x.id === t.id).map((x) => ({ clave: x.clave, qq: x.qq }));
      const cargaHoy = {}; (t.lineas || []).filter((l) => l.carga === h).forEach((l) => Object.entries(l.q || {}).forEach(([c, n]) => { cargaHoy[c] = (cargaHoy[c] || 0) + (+n || 0); }));
      const cg = (t.lineas || []).map((l) => l.carga).filter(Boolean).sort();
      return { nombre: t.nombre, cadena: t.cadena, desde: cg[0] || (r && r.desde), hasta: cg[cg.length - 1] || (r && r.hasta), prodHoy, cargaHoy, rutasHoy: new Set((t.lineas || []).filter((l) => l.carga === h).map((l) => l.ruta)).size };
    }), planta: T.extraDia(h).filter((x) => x.id === '__planta').map((x) => ({ clave: x.clave, qq: x.qq })), hoy: h, resumen: resumenTarjeta() };
    pon('cc.insight.temporadas', { v: 1, app: 'temporadas', actualizado: new Date().toISOString(), datos });
  }

  /* ---------- pestaña Todas las temporadas ----------
     Tarjetas por temporada y una del total, con la carga por día y producto, y una gráfica de barras
     apiladas por día de carga para ver cómo se traslapan las temporadas en el tiempo.
     Colores: paleta categórica validada (orden fijo, el color va con la temporada, no con su lugar). */
  const SERIE = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef'];
  const colorDe = (() => { const m = {}; return (id) => { if (!(id in m)) m[id] = SERIE[Object.keys(m).length % SERIE.length]; return m[id]; }; })();
  function datosTodas() {
    const act = T.todas().filter((x) => x.activa !== false && (x.lineas || []).length);
    act.forEach((t) => colorDe(t.id));
    const claves = [...new Set(act.flatMap((t) => t.claves || []))];
    const pt = T.planta();
    const uq = (c) => T.uxq(T.esProgramada(null, c) ? pt : act.find((t) => (t.claves || []).includes(c)) || pt, c);
    const porT = act.map((t) => { const d = {}; (t.lineas || []).forEach((l) => { if (!l.carga) return; const m = d[l.carga] || (d[l.carga] = {}); Object.entries(l.q || {}).forEach(([c, n]) => { if (+n) m[c] = (m[c] || 0) + +n; }); }); return { t, d }; });
    const fs = [...new Set(porT.flatMap((x) => Object.keys(x.d)))].sort();
    return { act, claves, porT, fs, uq };
  }
  /* «Por entregar»: lo que falta de cada producto desde la fecha elegida (incluida), en el total de las
     temporadas y en cada una. Por día de entrega (o de carga, con el switch). Sigue el switch QQ | Unidades. */
  function tarjetaPorEntregar(D, enQQ) {
    const desde = /^\d{4}-\d{2}-\d{2}$/.test(UI.tPeDesde || '') && UI.tPeDia === T.hoy() ? UI.tPeDesde : T.hoy();   // al día siguiente vuelve a hoy
    const modo = UI.tPeModo === 'carga' ? 'carga' : 'entrega';
    const por = D.porT.map(({ t }) => {
      const q = {}, dias = new Set();
      (t.lineas || []).forEach((l) => { const f = l[modo] || (modo === 'entrega' ? T.sumar(l.carga, 1) : ''); if (!f || f < desde) return; let algo = false;
        Object.entries(l.q || {}).forEach(([c, n]) => { if (+n) { q[c] = (q[c] || 0) + +n; algo = true; } }); if (algo) dias.add(f); });
      return { t, q, dias };
    });
    const tot = {}; por.forEach(({ q }) => Object.entries(q).forEach(([c, n]) => { tot[c] = (tot[c] || 0) + n; }));
    const cs = D.claves.filter((c) => tot[c]);
    const v = (c, n) => (n ? (enQQ ? fmt(n / D.uq(c), 1) : fmt(n, 0)) : '');
    const suma = (q) => (enQQ ? fmt(cs.reduce((a, c) => a + (q[c] || 0) / D.uq(c), 0), 1) : fmt(cs.reduce((a, c) => a + (q[c] || 0), 0), 0));
    const ult = (dias) => { const l = [...dias].sort(); return l.length ? T.corta(l[l.length - 1]) : '—'; };
    const todosDias = new Set(); por.forEach((x) => x.dias.forEach((f) => todosDias.add(f)));
    const conPend = por.filter((x) => Object.keys(x.q).length);
    return `<div class="card">
      <div class="evhead" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between">
        <div><h2>Por entregar</h2><p class="sub" style="margin:0">Lo que falta de cada producto desde el ${esc(T.corta(desde))} (incluido), por día de ${modo}, en ${enQQ ? 'QQ' : 'unidades'}.</p></div>
        <div class="fila"><label class="muted" style="font-size:12px">Desde <input type="date" id="tdPeDesde" value="${desde}" style="margin-left:6px"></label>
          <div class="seg" id="tdPeModo"><button data-m="entrega" class="${modo === 'entrega' ? 'on' : ''}">Día de entrega</button><button data-m="carga" class="${modo === 'carga' ? 'on' : ''}">Día de carga</button></div></div>
      </div>
      ${cs.length ? `<div class="kpis kp-mini" style="margin-top:10px">${cs.map((c) => `<div class="kpi"><small>${esc(c)} · total</small><b>${v(c, tot[c])}</b></div>`).join('')}<div class="kpi"><small>Todo</small><b>${suma(tot)}</b><span class="muted" style="font-size:11px;display:block">${todosDias.size} días · hasta ${ult(todosDias)}</span></div></div>
      <div class="tbox"><table class="tb"><thead><tr><th>Temporada</th>${cs.map((c) => `<th class="r">${esc(c)}</th>`).join('')}<th class="r">Total ${enQQ ? 'QQ' : 'unidades'}</th><th class="r">Días</th><th>Hasta</th></tr></thead><tbody>
        ${conPend.map(({ t, q, dias }) => `<tr><td><span class="sw" style="background:${colorDe(t.id)};display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px"></span>${esc(t.cadena || t.nombre)} <span class="muted">${esc(t.cadena && t.nombre !== t.cadena ? t.nombre : '')}</span></td>${cs.map((c) => `<td class="r">${v(c, q[c])}</td>`).join('')}<td class="r b">${suma(q)}</td><td class="r">${dias.size}</td><td>${ult(dias)}</td></tr>`).join('')}
        ${conPend.length > 1 ? `<tr class="b"><td><b>Total de las temporadas</b></td>${cs.map((c) => `<td class="r b">${v(c, tot[c])}</td>`).join('')}<td class="r b">${suma(tot)}</td><td class="r">${todosDias.size}</td><td>${ult(todosDias)}</td></tr>` : ''}
      </tbody></table></div>` : `<p class="muted" style="margin:10px 0 0">No queda nada por entregar desde el ${esc(T.corta(desde))}.</p>`}
    </div>`;
  }
  function pintarTodas() {
    const el = $('#t-todas'), D = datosTodas();
    if (!D.act.length) { el.innerHTML = '<div class="card"><p class="muted">No hay temporadas activas con pedido.</p></div>'; return; }
    /* Un solo switch QQ | Unidades para la gráfica y todas las tarjetas (también con «Todos»). */
    const sel = D.claves.includes(UI.tProd) ? UI.tProd : '__todos', enQQ = UI.tUni !== 'u';
    const val = (c, n) => (enQQ ? n / D.uq(c) : n);
    const sumaDia = (m) => (sel === '__todos' ? D.claves.reduce((a, c) => a + val(c, (m || {})[c] || 0), 0) : val(sel, (m || {})[sel] || 0));
    const fmtV = (v) => (enQQ ? fmt(v, 1) : fmt(v, 0));
    const unidad = enQQ ? 'QQ' : 'unidades';
    // Días de la gráfica: corridos, del primer al último día de carga.
    const dias = []; for (let f = D.fs[0]; f <= D.fs[D.fs.length - 1]; f = T.sumar(f, 1)) dias.push(f);
    const serie = D.porT.map(({ t, d }) => ({ id: t.id, nombre: t.cadena || t.nombre, nom2: t.nombre, color: colorDe(t.id), v: dias.map((f) => sumaDia(d[f])) }));
    const tot = dias.map((_, i) => serie.reduce((a, s) => a + s.v[i], 0));
    const chips = `<div class="seg" id="tdProd"><button data-p="__todos" class="${sel === '__todos' ? 'on' : ''}">Todos</button>${D.claves.map((c) => `<button data-p="${esc(c)}" class="${sel === c ? 'on' : ''}">${esc(c)}</button>`).join('')}</div>
      <div class="seg" id="tdUni" title="Cambia la gráfica y todas las tarjetas"><button data-u="q" class="${enQQ ? 'on' : ''}">QQ</button><button data-u="u" class="${!enQQ ? 'on' : ''}">Unidades</button></div>`;
    // Tarjetas: una por temporada y la del total.
    const tarjeta = (titulo, sub, color, mapDia) => {
      const fsT = D.fs.filter((f) => mapDia(f));
      const totC = {}; fsT.forEach((f) => { const m = mapDia(f); D.claves.forEach((c) => { if (m[c]) totC[c] = (totC[c] || 0) + m[c]; }); });
      const cs = D.claves.filter((c) => totC[c]);
      const vc = (c, n) => (enQQ ? fmt(n / D.uq(c), 1) : fmt(n, 0));
      return `<div class="card tdc"><div class="tdh">${color ? `<span class="sw" style="background:${color}"></span>` : ''}<div><h2>${esc(titulo)}</h2>${sub ? `<p class="sub" style="margin:0">${esc(sub)}</p>` : ''}</div></div>
        <div class="kpis kp-mini">${cs.map((c) => `<div class="kpi"><small>${esc(c)}</small><b>${vc(c, totC[c])}</b></div>`).join('')}</div>
        <div class="tbox" style="max-height:340px"><table class="tb"><thead><tr><th>Carga</th>${cs.map((c) => `<th class="r">${esc(c)}</th>`).join('')}<th class="r">Total ${enQQ ? 'QQ' : 'unidades'}</th></tr></thead><tbody>
          ${fsT.map((f) => { const m = mapDia(f); return `<tr class="${f === T.hoy() ? 'hoy' : ''}"><td>${T.corta(f)}</td>${cs.map((c) => `<td class="r">${m[c] ? vc(c, m[c]) : ''}</td>`).join('')}<td class="r b">${enQQ ? fmt(cs.reduce((a, c) => a + (m[c] || 0) / D.uq(c), 0), 1) : fmt(cs.reduce((a, c) => a + (m[c] || 0), 0), 0)}</td></tr>`; }).join('')}
        </tbody></table></div></div>`;
    };
    const totDia = (f) => { const m = {}; D.porT.forEach(({ d }) => Object.entries(d[f] || {}).forEach(([c, n]) => { m[c] = (m[c] || 0) + n; })); return Object.keys(m).length ? m : null; };
    const unidadTarj = enQQ ? 'QQ' : 'unidades';
    el.innerHTML = `<div class="card">
        <div class="evhead" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between">
          <div><h2>Cómo se traslapan las temporadas</h2><p class="sub" style="margin:0">Carga por día (día que sale de planta), en ${unidad}${sel === '__todos' ? ' de todos los productos' : ' de ' + esc(sel)}.</p></div>
          <div class="fila">${chips}<button class="btn ghost mini ico" id="tdShare" title="Compartir la gráfica" aria-label="Compartir la gráfica"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z"/></svg></button></div>
        </div>
        <div class="tdleg">${serie.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.nombre)} <span class="muted">${esc(s.nom2 !== s.nombre ? s.nom2 : '')}</span></span>`).join('')}</div>
        <div id="tdChart" class="tdchart"></div>
      </div>
      ${tarjetaPorEntregar(D, enQQ)}
      <div class="tdcards">
        ${D.act.length > 1 ? tarjeta('Total de las ' + D.act.length + ' temporadas', 'en ' + unidadTarj, null, totDia) : ''}
        ${D.porT.map(({ t, d }) => tarjeta(t.cadena || t.nombre, t.nombre + ' · en ' + unidadTarj, colorDe(t.id), (f) => d[f])).join('')}
      </div>`;
    graficaTodas($('#tdChart'), dias, serie, tot, fmtV, unidad);
    $$('#tdProd button', el).forEach((b) => { b.onclick = () => { UI.tProd = b.dataset.p; guardaUI(); rzSinSaltos($('#t-todas'), pintarTodas); }; });
    $$('#tdUni button', el).forEach((b) => { b.onclick = () => { UI.tUni = b.dataset.u; guardaUI(); rzSinSaltos($('#t-todas'), pintarTodas); }; });
    const pe = $('#tdPeDesde'); if (pe) pe.onchange = () => { UI.tPeDesde = pe.value || ''; UI.tPeDia = T.hoy(); guardaUI(); rzSinSaltos($('#t-todas'), pintarTodas); };
    $$('#tdPeModo button', el).forEach((b) => { b.onclick = () => { UI.tPeModo = b.dataset.m; guardaUI(); rzSinSaltos($('#t-todas'), pintarTodas); }; });
    $('#tdShare').onclick = () => compartirSvg($('#tdChart svg'), 'Traslape de temporadas ' + (sel === '__todos' ? '' : sel + ' ') + (enQQ ? 'QQ' : 'unidades'));
  }
  /* Barras apiladas por día (una barra por día de carga, un segmento por temporada), con 2 px de separación
     entre segmentos, puntas redondeadas arriba y una sola escala. Tooltip por día. */
  function graficaTodas(box, dias, serie, tot, fmtV, unidad) {
    const W = Math.max(600, box.clientWidth || 900), H = 300, m = { l: 52, r: 12, t: 12, b: 46 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b, n = dias.length;
    const max = Math.max(1, ...tot), paso = Math.pow(10, Math.floor(Math.log10(max))), top = Math.ceil(max / (paso / 2)) * (paso / 2);
    const bw = Math.max(3, Math.min(28, iw / n * 0.7)), x = (i) => m.l + (i + 0.5) * (iw / n), y = (v) => m.t + ih - (v / top) * ih;
    const ticks = []; for (let v = 0; v <= top + 1e-9; v += top / 4) ticks.push(v);
    const tx = getComputedStyle(document.body).getPropertyValue('--tx2') || '#9c9c9c', line = getComputedStyle(document.body).getPropertyValue('--line') || '#333', sup = getComputedStyle(document.body).getPropertyValue('--s1') || '#191919';
    let barras = '';
    dias.forEach((f, i) => {
      let base = 0; const segs = serie.map((s) => ({ s, v: s.v[i] })).filter((z) => z.v > 0);
      segs.forEach((z, k) => {
        const y0 = y(base), y1 = y(base + z.v), h = Math.max(0, y0 - y1 - (k ? 2 : 0));
        const ultimo = k === segs.length - 1, r = ultimo ? Math.min(4, h, bw / 2) : 0;
        const xx = x(i) - bw / 2, yy = y1;
        barras += r ? `<path d="M${xx},${yy + h} V${yy + r} Q${xx},${yy} ${xx + r},${yy} H${xx + bw - r} Q${xx + bw},${yy} ${xx + bw},${yy + r} V${yy + h} Z" fill="${z.s.color}"/>` : `<rect x="${xx}" y="${yy}" width="${bw}" height="${h}" fill="${z.s.color}"/>`;
        base += z.v;
      });
    });
    const cadaN = Math.ceil(n / Math.floor(iw / 46));
    const ejeX = dias.map((f, i) => (i % cadaN === 0 ? `<text x="${x(i)}" y="${H - m.b + 16}" text-anchor="middle">${T.DIAS[T.dow(f)].slice(0, 3)}</text><text x="${x(i)}" y="${H - m.b + 30}" text-anchor="middle">${RZFmt.dm(f)}</text>` : '')).join('');
    const hoyI = dias.indexOf(T.hoy());
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Carga por día y temporada" style="font:11px system-ui,sans-serif;fill:${tx}">
      <rect width="${W}" height="${H}" fill="${sup}" opacity="0"/>
      ${ticks.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${line}" stroke-width="1" opacity=".6"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmtV(v)}</text>`).join('')}
      ${hoyI >= 0 ? `<line x1="${x(hoyI)}" x2="${x(hoyI)}" y1="${m.t}" y2="${m.t + ih}" stroke="${tx}" stroke-dasharray="3 3" opacity=".7"/><text x="${x(hoyI) + 4}" y="${m.t + 10}">hoy</text>` : ''}
      ${barras}
      ${ejeX}
      <text x="${m.l}" y="${H - 4}" opacity=".8">${esc(unidad)} por día de carga</text>
      ${dias.map((f, i) => `<rect class="hit" data-i="${i}" x="${x(i) - iw / n / 2}" y="${m.t}" width="${iw / n}" height="${ih}" fill="transparent"/>`).join('')}
    </svg><div class="tdtip" hidden></div>`;
    const tip = box.querySelector('.tdtip');
    box.querySelectorAll('.hit').forEach((r) => {
      r.onmouseenter = (e) => {
        const i = +r.dataset.i, f = dias[i];
        tip.innerHTML = `<b>${esc(fLarga(f))}</b>${serie.filter((s) => s.v[i]).map((s) => `<div><i style="background:${s.color}"></i>${esc(s.nombre)}<span>${fmtV(s.v[i])}</span></div>`).join('') || '<div class="muted">Sin carga</div>'}${serie.filter((s) => s.v[i]).length > 1 ? `<div class="tt"><b>Total</b><span><b>${fmtV(tot[i])}</b></span></div>` : ''}`;
        tip.hidden = false;
        const bx = box.getBoundingClientRect(), rx = r.getBoundingClientRect();
        tip.style.left = Math.min(bx.width - 200, Math.max(0, rx.left - bx.left + rx.width / 2 + 8)) + 'px'; tip.style.top = '8px';
        void e;
      };
      r.onmouseleave = () => { tip.hidden = true; };
    });
  }
  async function compartirSvg(svg, nombre) {
    if (!svg) return;
    const vb = svg.viewBox.baseVal, esc2 = 2, cv = document.createElement('canvas');
    cv.width = vb.width * esc2; cv.height = vb.height * esc2;
    const ctx = cv.getContext('2d'); ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--s1') || '#191919'; ctx.fillRect(0, 0, cv.width, cv.height);
    const clon = svg.cloneNode(true); clon.setAttribute('width', vb.width); clon.setAttribute('height', vb.height); clon.querySelectorAll('.hit').forEach((x) => x.remove());
    const img = new Image(), url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clon)], { type: 'image/svg+xml' }));
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    ctx.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png')), file = new File([blob], nombre + '.png', { type: 'image/png' });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: nombre }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    toast('Gráfica descargada: ' + file.name);
  }

  /* ---------- general ---------- */
  function pintarEnv() { window.TempEnviado.pintar($('#t-env'), temp(), { temp, toast, guardar, repintar: () => rzSinSaltos($('#t-env'), pintarEnv) }); }
  const PINTA = { temp: pintarTemp, prog: pintarProg, todas: pintarTodas, resumen: pintarResumen, cedi: pintarCedi, env: pintarEnv };
  if (UI.tab === 'importar') UI.tab = 'temp';
  function pintar() {
    pintarSel();
    $('#selBar').classList.toggle('oculto', UI.tab === 'resumen');
    $$('.tabs[role=tablist] button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === UI.tab)));
    Object.keys(PINTA).forEach((k) => $('#t-' + k).classList.toggle('oculto', k !== UI.tab));
    const box = $('#t-' + UI.tab);
    if (window.rzSinSaltos) rzSinSaltos(box, PINTA[UI.tab]); else PINTA[UI.tab]();
    publicar();
  }
  $$('.tabs[role=tablist] button').forEach((b) => { b.onclick = () => { UI.tab = b.dataset.tab; guardaUI(); pintar(); }; });
  /* Cambios que llegan de otra pestaña o de la nube: se redibuja sin brincar. Los propios ya se pintaron. */
  window.addEventListener('rz-temp-cambio', () => { if (propio) return; if (document.activeElement && /INPUT|SELECT/.test(document.activeElement.tagName) && document.activeElement.closest('#t-prog,#t-temp')) return; pintar(); });
  window.addEventListener('rz-temp', () => pintarSel());
  window.addEventListener('rz-rend-cambio', () => pintar());
  pintar();
  window.Temporadas = { pintar, envioCedi, _abrirLibro: abrirLibro, _datosExport: datosExport };
})();
