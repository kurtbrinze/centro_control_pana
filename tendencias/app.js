/* Tendencias — fechas especiales. Datos y cálculo en /tema/rz-eventos.js (window.RZEventos);
   el historial de ventas en /tema/rz-ventas.js (window.RZVentas). */
(function () {
  'use strict';
  const E = window.RZEventos, V = window.RZVentas;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d) => Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const lee = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const pon = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  function toast(m, ms) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms || 4500); }
  const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const corta = (f) => DIAS[E.dow(f)] + ' ' + RZFmt.larga(f);
  const hoy = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const pct = (f) => { const p = Math.round((f - 1) * 100); return (p > 0 ? '+' : '') + p + ' %'; };
  const UI = lee('td.ui', { tab: 'fechas', buscar: '', todos: {} });
  const guardaUI = () => pon('td.ui', UI);

  /* ---------- recalcular ---------- */
  let calculando = false;
  async function recalcular(silencio) {
    if (calculando) return; calculando = true; pintarEstado();
    try {
      const y = new Date().getFullYear(), anios = []; for (let a = 2021; a <= y; a++) anios.push(a);
      await E.calcular((a) => V.anio(a), anios);
      if (!silencio) toast('Factores recalculados con el historial ' + anios[0] + '–' + y + '.');
    } catch (e) { toast('No se pudo calcular: ' + (e.message || e), 7000); }
    calculando = false; pintar();
  }
  function pintarEstado() {
    const d = E.datos(), n = E.nube();
    const nube = n.estado === 'ok' ? '<span class="pill g">Sincronizado</span>' : n.estado === 'sin-clave' ? '<span class="pill a">Solo en este equipo</span>' : n.estado === 'error' ? `<span class="pill r" title="${esc(n.error)}">Sin nube</span>` : '';
    $('#estado').innerHTML = `<span class="muted">${d.calculado ? `Factores calculados el ${esc(RZFmt.hora(d.calculado))} con la venta del ${esc(corta(d.rango[0]))} al ${esc(corta(d.rango[1]))}.` : 'Todavía no se calculan los factores.'}</span>
      <button class="btn sec mini" id="btnCalc"${calculando ? ' disabled' : ''}>${calculando ? 'Calculando…' : 'Recalcular con el historial'}</button> ${nube}`;
    $('#btnCalc').onclick = () => recalcular(false);
  }

  /* ---------- fechas especiales ---------- */
  function progTxt() {
    if (!window.RZTemp) return '';
    const L = RZTemp.programadasPlanta ? RZTemp.programadasPlanta() : [...new Set(RZTemp.lista().filter((t) => t.activa !== false).flatMap((t) => t.programadas || []))];
    return L.length ? ' <span class="muted">(hoy: ' + esc(L.join(', ')) + ')</span>' : '';
  }
  const reglaTxt = (ev) => ev.regla === 'fijo' ? 'Cada ' + RZFmt.dm('2000-' + ev.mmdd) : ev.regla === 'cuaresma' ? 'Cada sábado de Cuaresma (del Miércoles de Ceniza al sábado antes de Ramos)' : ev.dias === 0 ? 'Domingo de Pascua' : (ev.dias < 0 ? -ev.dias + ' días antes' : ev.dias + ' días después') + ' del Domingo de Pascua';
  function tablaEvento(ev) {
    const d = E.datos(), F = (d.factores || {})[ev.id] || {}, os = E.offs(ev), B = d.bases || {};
    const cods = new Set(); os.forEach((o) => Object.keys(F[o] || {}).forEach((c) => { if (c !== '*') cods.add(c); }));
    Object.values((d.ajustes || {})[ev.id] || {}).forEach((m) => Object.keys(m).forEach((c) => cods.add(c)));
    const q = (UI.buscar || '').trim().toUpperCase();
    let L = [...cods].filter((c) => !q || c.toUpperCase().includes(q) || String((d.desc || {})[c] || '').toUpperCase().includes(q)).sort((a, b) => (B[b] || 0) - (B[a] || 0));
    const total = L.length, todos = !!(UI.todos || {})[ev.id];
    if (!todos && !q) L = L.slice(0, 30);
    const celda = (o, c) => {
      const x = (F[o] || {})[c], aj = (((d.ajustes || {})[ev.id] || {})[o] || {}), tiene = c in aj;
      const v = tiene ? aj[c] : x ? x[0] : null;
      const tit = x ? `Calculado ${x[0].toFixed(2)} (${pct(x[0])}) con ${x[1]} veces; varió de ${x[2]} a ${x[3]}` : 'Sin efecto medido (1.00)';
      return `<td class="r"><input class="num${tiene ? ' aj' : ''}" data-ev="${ev.id}" data-o="${o}" data-c="${esc(c)}" value="${v != null ? Number(v).toFixed(2) : ''}" placeholder="1.00" title="${esc(tit)}${tiene ? ' · ajustado a mano (vacío = calculado)' : ''}"></td>`;
    };
    const gen = (o) => { const x = (F[o] || {})['*']; return x ? `<span class="fx ${x[0] >= 1.05 ? 'up' : x[0] <= 0.95 ? 'dn' : ''}">${pct(x[0])}</span><span class="mini-n">${x[1]} veces</span>` : '<span class="muted">sin venta</span>'; };
    return `<div class="tbox"><table class="tb" style="width:auto"><thead><tr><th>Código</th><th>Descripción</th><th class="r">Venta/día</th>${os.map((o) => `<th class="r">${esc(E.etiquetaOff(o))}</th>`).join('')}</tr></thead><tbody>
      <tr class="tot"><td>Toda la venta</td><td class="muted">unidades de todos los códigos</td><td></td>${os.map((o) => `<td class="r">${gen(o)}</td>`).join('')}</tr>
      ${L.map((c) => `<tr><td class="b">${esc(c)}</td><td class="muted">${esc((d.desc || {})[c] || '')}</td><td class="r">${fmt(B[c] || 0)}</td>${os.map((o) => celda(o, c)).join('')}</tr>`).join('')}
      </tbody></table></div>
      ${total > L.length ? `<p class="msg">Se ven los ${L.length} códigos que más venden de ${total} con efecto. <button class="btn ghost mini" data-todos="${ev.id}">Ver todos</button></p>` : ''}`;
  }
  function pintarFechas() {
    const d = E.datos(), el = $('#t-fechas'), y = new Date().getFullYear();
    if (!d.calculado) { el.innerHTML = '<div class="card"><p class="muted">Calculando los factores con el historial…</p></div>'; return; }
    el.innerHTML = `<div class="card"><div class="fila"><label class="campo" style="flex-direction:row;align-items:center;gap:8px">Buscar código<input id="fBuscar" value="${esc(UI.buscar || '')}" placeholder="10HR3, CZ5…" style="background:var(--s2);color:var(--tx);border:1px solid var(--line2);border-radius:6px;padding:6px 8px"></label>
      <span class="msg" style="margin:0">Factor = venta de ese día ÷ venta normal del mismo día de la semana. 1.20 = +20 %. Escribe otro valor para ajustarlo (queda en amarillo); vacío regresa al calculado.</span></div></div>
      ${d.eventos.map((ev) => `<div class="card" data-evcard="${ev.id}">
        <div class="evhead"><div><h2>${esc(ev.nombre)}</h2><p class="sub" style="margin:0">${esc(reglaTxt(ev))} · ${[y, y + 1].map((a) => E.anclas(ev, a)).flat().filter((f) => f >= hoy()).slice(0, 2).map(corta).join(' · ') || ''}</p></div>
          <div class="fila">
            <label class="campo" style="flex-direction:row;align-items:center;gap:6px">Desde<select data-desde="${ev.id}">${[-7, -6, -5, -4, -3, -2, -1, 0].map((o) => `<option value="${o}"${o === +ev.desde ? ' selected' : ''}>${esc(E.etiquetaOff(o))}</option>`).join('')}</select></label>
            <label class="campo" style="flex-direction:row;align-items:center;gap:6px">Hasta<select data-hasta="${ev.id}">${[-3, -2, -1, 0, 1, 2, 3].map((o) => `<option value="${o}"${o === +ev.hasta ? ' selected' : ''}>${esc(E.etiquetaOff(o))}</option>`).join('')}</select></label>
            <label class="chip${ev.activo !== false ? ' on' : ''}"><input type="checkbox" data-activo="${ev.id}"${ev.activo !== false ? ' checked' : ''}>Ajusta Producción</label>
            ${E.DEFAULT.some((x) => x.id === ev.id) ? '' : `<button class="btn ghost mini" data-borrar="${ev.id}">Borrar</button>`}
          </div></div>
        ${tablaEvento(ev)}</div>`).join('')}
      <div class="card"><h2>Claves que no se ajustan</h2>
        <p class="sub">Estas claves de Control Producción se quedan con su promedio normal en las fechas especiales: las que se programan por cliente o cadena, no por promedio.</p>
        <label class="chip${d.excluirProgramadas !== false ? ' on' : ''}" style="margin-bottom:10px"><input type="checkbox" id="exProg"${d.excluirProgramadas !== false ? ' checked' : ''}>Las claves con programa propio en Temporadas${progTxt()}</label>
        <div class="fila" style="margin-top:8px"><label class="campo" style="flex-direction:row;align-items:center;gap:8px">Otras claves<input id="exLista" value="${esc((d.excluir || []).join(', '))}" placeholder="MG4, MGN" style="background:var(--s2);color:var(--tx);border:1px solid var(--line2);border-radius:6px;padding:6px 8px;min-width:260px"></label><span class="msg" style="margin:0">Separadas por coma.</span></div></div>
      <div class="card"><h2>Agregar fecha especial</h2>
        <div class="grid4" style="margin-top:8px">
          <label class="campo">Nombre<input id="nNombre" placeholder="Feria de Jocotenango"></label>
          <label class="campo">Regla<select id="nRegla"><option value="fijo">Misma fecha cada año</option><option value="pascua">Días desde el Domingo de Pascua</option></select></label>
          <label class="campo">Fecha (dd/mm) o días desde Pascua<input id="nValor" placeholder="15/08 o -46"></label>
          <label class="campo">Días antes que se mueven<input id="nAntes" type="number" min="0" max="7" value="2"></label>
        </div>
        <div class="fila" style="margin-top:10px"><button class="btn" id="nAgregar">Agregar y calcular</button></div></div>`;
    $('#exProg').onchange = (e) => { E.cambiar((x) => { x.excluirProgramadas = e.target.checked; }); e.target.closest('.chip').classList.toggle('on', e.target.checked); };
    $('#exLista').onchange = (e) => { const L = [...new Set(e.target.value.split(/[,;\s]+/).map((c) => c.trim().toUpperCase()).filter(Boolean))]; E.cambiar((x) => { x.excluir = L; }); e.target.value = L.join(', '); };
    const cambiarEv = (id, fn) => { E.cambiar((x) => { const ev = x.eventos.find((e) => e.id === id); if (ev) fn(ev, x); }); };
    $('#fBuscar').oninput = (e) => { UI.buscar = e.target.value; guardaUI(); clearTimeout(pintarFechas.t); pintarFechas.t = setTimeout(() => { const pos = e.target.selectionStart; rzSinSaltos($('#t-fechas'), pintarFechas); const i = $('#fBuscar'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (_) {} }, 300); };
    $$('[data-desde]', el).forEach((s) => { s.onchange = () => { cambiarEv(s.dataset.desde, (ev) => { ev.desde = +s.value; if (ev.hasta < ev.desde) ev.hasta = ev.desde; }); recalcular(true); }; });
    $$('[data-hasta]', el).forEach((s) => { s.onchange = () => { cambiarEv(s.dataset.hasta, (ev) => { ev.hasta = +s.value; if (ev.hasta < ev.desde) ev.desde = ev.hasta; }); recalcular(true); }; });
    $$('[data-activo]', el).forEach((i) => { i.onchange = () => { cambiarEv(i.dataset.activo, (ev) => { ev.activo = i.checked; }); i.closest('.chip').classList.toggle('on', i.checked); }; });
    $$('[data-borrar]', el).forEach((b) => { b.onclick = () => { if (!confirm('¿Borrar esta fecha especial?')) return; E.cambiar((x) => { x.eventos = x.eventos.filter((e) => e.id !== b.dataset.borrar); }); rzSinSaltos($('#t-fechas'), pintarFechas); }; });
    $$('[data-todos]', el).forEach((b) => { b.onclick = () => { UI.todos = { ...(UI.todos || {}), [b.dataset.todos]: true }; guardaUI(); rzSinSaltos($('#t-fechas'), pintarFechas); }; });
    $$('input[data-ev]', el).forEach((i) => { i.onchange = () => {
      const s = i.value.trim().replace(',', '.'), v = parseFloat(s);
      if (!s) E.setAjuste(i.dataset.ev, i.dataset.o, i.dataset.c, undefined);
      else if (isFinite(v) && v >= 0 && v <= 5) E.setAjuste(i.dataset.ev, i.dataset.o, i.dataset.c, +v.toFixed(3));
      else { toast('Escribe un factor entre 0 y 5 (1.00 = sin cambio).'); return; }
      const F = (((E.datos().factores || {})[i.dataset.ev] || {})[i.dataset.o] || {})[i.dataset.c];
      i.classList.toggle('aj', !!s); if (!s) i.value = F ? F[0].toFixed(2) : '';
    }; });
    $('#nAgregar').onclick = () => {
      const nombre = $('#nNombre').value.trim(), regla = $('#nRegla').value, val = $('#nValor').value.trim(), antes = Math.max(0, Math.min(7, +$('#nAntes').value || 0));
      if (!nombre) return toast('Escribe el nombre.');
      const ev = { id: 'e' + Date.now().toString(36), nombre, regla, desde: -antes, hasta: 0, activo: true };
      if (regla === 'fijo') { const m = val.match(/^(\d{1,2})[\/\-.](\d{1,2})$/); if (!m) return toast('La fecha va como dd/mm, p. ej. 15/08.'); ev.mmdd = m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); }
      else { const n = parseInt(val, 10); if (!isFinite(n)) return toast('Escribe los días desde Pascua, p. ej. -46.'); ev.dias = n; }
      E.cambiar((x) => { x.eventos.push(ev); });
      recalcular(false);
    };
  }

  /* ---------- próximas fechas ---------- */
  function pintarProx() {
    const d = E.datos(), el = $('#t-prox'), h = hoy(), fin = E.sumar(h, 150), y = +h.slice(0, 4);
    const occ = [];
    d.eventos.forEach((ev) => [y, y + 1].forEach((a) => E.anclas(ev, a).forEach((an) => { if (an >= E.sumar(h, -(+ev.hasta || 0)) && E.sumar(an, +ev.desde || 0) <= fin) occ.push({ ev, an }); })));
    occ.sort((a, b) => (a.an < b.an ? -1 : 1));
    el.innerHTML = `<div class="card"><h2>Próximos 5 meses</h2><p class="sub">Lo que Control Producción va a ajustar. Apaga una fecha si este año no aplica; la venta queda con el promedio normal.</p>
      ${occ.length ? occ.map(({ ev, an }) => {
        const ap = E.apagado(ev, an), F = (d.factores || {})[ev.id] || {};
        const dias = E.offs(ev).map((o) => { const f = E.sumar(an, o), x = (F[o] || {})['*']; const top = Object.entries(F[o] || {}).filter(([c]) => c !== '*').map(([c]) => [c, E.factorCod(ev, o, c), (d.bases || {})[c] || 0]).filter((z) => Math.abs(z[1] - 1) >= 0.1).sort((a, b) => b[2] * Math.abs(b[1] - 1) - a[2] * Math.abs(a[1] - 1)).slice(0, 6);
          return `<tr><td>${esc(corta(f))}</td><td class="muted">${esc(E.etiquetaOff(o))}</td><td class="r">${x ? `<span class="fx ${x[0] >= 1.05 ? 'up' : x[0] <= 0.95 ? 'dn' : ''}">${pct(x[0])}</span>` : '<span class="muted">—</span>'}</td><td>${top.map(([c, v]) => `<span class="fx ${v > 1 ? 'up' : 'dn'}">${esc(c)} ${pct(v)}</span>`).join(' · ')}</td></tr>`; }).join('');
        return `<details class="dia" open><summary><label class="chip${ap ? '' : ' on'}" onclick="event.stopPropagation()"><input type="checkbox" data-an="${esc(an)}" data-evp="${ev.id}"${ap ? '' : ' checked'}>Ajusta</label> ${esc(ev.nombre)} <span class="muted">${esc(corta(an))}</span></summary><div class="in">
          <table class="tb"><thead><tr><th>Día</th><th></th><th class="r">Toda la venta</th><th>Códigos que más se mueven</th></tr></thead><tbody>${dias}</tbody></table></div></details>`;
      }).join('') : '<p class="muted">No hay fechas especiales en los próximos 5 meses.</p>'}</div>`;
    $$('[data-evp]', el).forEach((i) => { i.onchange = () => { E.setApagado(i.dataset.evp, i.dataset.an, !i.checked); i.closest('.chip').classList.toggle('on', i.checked); }; });
  }

  /* Resumen para la tarjeta del Centro: las próximas fechas especiales. */
  function publicar() {
    const d = E.datos(), h = hoy(), y = +h.slice(0, 4), L = [];
    d.eventos.filter((ev) => ev.activo !== false).forEach((ev) => [y, y + 1].forEach((a) => E.anclas(ev, a).forEach((an) => { const fin = E.sumar(an, +ev.hasta || 0); if (fin >= h) { const x = (((d.factores || {})[ev.id] || {})[ev.desde] || {})['*']; let mx = null; E.offs(ev).forEach((o) => { const z = (((d.factores || {})[ev.id] || {})[o] || {})['*']; if (z && (!mx || Math.abs(z[0] - 1) > Math.abs(mx[0] - 1))) mx = [z[0], o]; }); void x; L.push({ nombre: ev.nombre, fecha: an, inicio: E.sumar(an, +ev.desde || 0), apagado: E.apagado(ev, an), max: mx }); } })));
    L.sort((a, b) => (a.inicio < b.inicio ? -1 : 1));
    pon('cc.insight.tendencias', { v: 1, app: 'tendencias', actualizado: new Date().toISOString(), datos: { proximas: L.slice(0, 4), calculado: d.calculado } });
  }
  window.addEventListener('rz-eventos-cambio', publicar);

  const PINTA = { ventas: () => window.VentasVista.pintar($('#t-ventas')), fechas: pintarFechas, prox: pintarProx, prec: pintarPrec };
  /* Precisión: el forecast de ventas contra lo vendido, o el cálculo de Control Producción. */
  function pintarPrec() {
    const el = $('#t-prec'), que = UI.prec === 'prod' ? 'prod' : 'fc';
    if (!$('#pvFc')) { el.innerHTML = '<div class="seg" id="pvSeg" style="margin:0 0 12px"><button type="button" data-pv="fc">Forecast de ventas</button><button type="button" data-pv="prod">Cálculo de producción</button></div><div id="pvFc"></div><div id="pvProd"></div>'; $$('[data-pv]', el).forEach((b) => { b.onclick = () => { UI.prec = b.dataset.pv; guardaUI(); pintar(); }; }); }
    $$('[data-pv]', el).forEach((b) => b.classList.toggle('on', b.dataset.pv === que));
    $('#pvFc').classList.toggle('oculto', que !== 'fc'); $('#pvProd').classList.toggle('oculto', que !== 'prod');
    return que === 'fc' ? window.Forecast.pintar($('#pvFc')) : window.Precision.pintar($('#pvProd'));
  }
  function pintar() {
    pintarEstado();
    $$('.tabs[role=tablist] button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === UI.tab)));
    Object.keys(PINTA).forEach((k) => $('#t-' + k).classList.toggle('oculto', k !== UI.tab));
    rzSinSaltos($('#t-' + UI.tab), PINTA[UI.tab]);
    publicar();
  }
  $$('.tabs[role=tablist] button').forEach((b) => { b.onclick = () => { UI.tab = b.dataset.tab; guardaUI(); pintar(); }; });
  window.addEventListener('rz-eventos-nube', pintarEstado);
  pintar();
  // Se recalcula solo si nunca se ha hecho o tiene más de una semana (el historial crece cada sábado).
  const d0 = E.datos();
  if (!d0.calculado || Date.now() - Date.parse(d0.calculado) > 7 * 86400000) setTimeout(() => recalcular(true), 800);
  window.Tendencias = { pintar, recalcular, toast };
  setTimeout(() => window.Forecast.auto().catch(() => {}), 2500);
  setInterval(() => window.Forecast.auto().catch(() => {}), 3600000); // si la app queda abierta de un día a otro
})();
