/* DB › Clientes — maestro de clientes por cadena (tema/rz-clientes.js).
   Se carga con el crudo de despachos de bodega (hoja Crudo) y las listas por cadena
   (hojas con Cliente, Cliente Nombre, Ruta, Ruta Nombre: el nombre de la hoja es la cadena). */
(function () {
  'use strict';
  const C = window.RZClientes;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('es-GT');
  function toast(m, ms) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms || 3500); }

  /* Columnas del maestro (orden pedido) + cadena, Parramos y último despacho. */
  const COLS = [
    ['codigo', 'Código CROM', 'ro'], ['str', 'STR NBR', 'ro'], ['cadena', 'Cadena', 'sel'], ['formato', 'Formato', 't'],
    ['nombre', 'Nombre', 't'], ['gln', 'GLN', 'ro'], ['ruta', 'Ruta asignada', 'n'], ['rutaNombre', 'Nombre ruta', 't'],
    ['parramos', 'Parramos', 'calc'], ['ultima', 'Último despacho', 'ro'], ['nota', 'Nota', 't'],
  ];
  const UI = { filtro: '', cadena: '', previa: null };
  let filas = [];
  const copia = () => { filas = JSON.parse(JSON.stringify(C.filas())); };
  copia();

  function publicar() {
    const d = C.datos(), por = {};
    d.filas.forEach((f) => { por[f.cadena || 'Otros'] = (por[f.cadena || 'Otros'] || 0) + 1; });
    try {
      const prev = JSON.parse(localStorage.getItem('cc.insight.rendimientos') || 'null');
      if (prev && prev.datos) { prev.datos.clientes = d.filas.length; prev.datos.cadenas = por; prev.datos.clientesEditado = d.actualizado; localStorage.setItem('cc.insight.rendimientos', JSON.stringify(prev)); }
    } catch (_) {}
  }

  /* ---------- Lectura del Excel ---------- */
  const fechaISO = (v) => {
    if (v == null || v === '') return '';
    if (typeof v === 'number') { const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    const m = String(v).match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const m2 = String(v).match(/(\d{4})-(\d{2})-(\d{2})/); return m2 ? m2[0] : '';
  };
  const cod = (v) => String(v ?? '').trim().toUpperCase();
  const cadenaHoja = (n) => (/bodegona/i.test(n) ? 'La Bodegona' : /uni ?super|torre/i.test(n) ? 'UniSuper' : /walmart/i.test(n) ? 'Walmart' : /suma/i.test(n) ? 'Suma' : /fresh/i.test(n) ? 'Super Fresh' : String(n).trim());

  function leerLibro(wb) {
    const crudo = {}, listas = {}; let nCrudo = 0, hojasCrudo = [], hojasLista = [];
    wb.SheetNames.forEach((nom) => {
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[nom], { header: 1, raw: true, defval: '' });
      let h = -1; for (let i = 0; i < Math.min(15, aoa.length); i++) { const r = aoa[i].map((x) => String(x).trim().toLowerCase()); if (r.includes('cliente') && r.some((x) => x === 'ruta')) { h = i; break; } }
      if (h < 0) return;
      const H = aoa[h].map((x) => String(x).trim().toLowerCase()), ix = (n) => H.indexOf(n);
      const iC = ix('cliente'), iN = ix('cliente nombre'), iR = ix('ruta'), iRN = ix('ruta nombre'), iF = ix('fecha'), iG = ix('gln'), iS = ix('store number');
      const esCrudo = iF >= 0 || iS >= 0;
      (esCrudo ? hojasCrudo : hojasLista).push(nom);
      for (let i = h + 1; i < aoa.length; i++) {
        const r = aoa[i], c = cod(r[iC]); if (!c) continue;
        const ruta = +r[iR] || null, rutaNombre = String(r[iRN] ?? '').trim(), nombre = String(r[iN] ?? '').trim();
        if (esCrudo) {
          nCrudo++;
          const f = fechaISO(r[iF]), x = crudo[c] || (crudo[c] = { codigo: c, nombre, gln: '', str: '', ruta, rutaNombre, ultima: '', rutas: {} });
          const g = String(r[iG] ?? '').trim(), s = String(r[iS] ?? '').trim();
          if (g && g !== '0') x.gln = g; if (s && s !== '0') x.str = s;
          if (ruta) x.rutas[ruta] = rutaNombre;
          if (f >= x.ultima) { x.ultima = f; x.nombre = nombre || x.nombre; if (ruta) { x.ruta = ruta; x.rutaNombre = rutaNombre; } }
        } else {
          listas[c] = { codigo: c, nombre, ruta, rutaNombre, cadena: cadenaHoja(nom) };
        }
      }
    });
    return { crudo, listas, nCrudo, hojasCrudo, hojasLista };
  }

  /** Une lo leído con el maestro actual. Devuelve las filas nuevas y un resumen de cambios. */
  function unir(lec) {
    const act = {}; C.filas().forEach((f) => { act[cod(f.codigo)] = { ...f }; });
    const res = { nuevos: [], rutas: [], cadenas: [], nombres: 0, varias: [] };
    const todos = new Set([...Object.keys(lec.crudo), ...Object.keys(lec.listas)]);
    todos.forEach((c) => {
      const k = lec.crudo[c], l = lec.listas[c], a = act[c];
      const fijo = C.NOMBRES_FIJOS[c];
      const nombre = fijo || (k && k.nombre) || (l && l.nombre) || (a && a.nombre) || '';
      const str = (k && k.str) || (a && a.str) || '';
      const cl = l ? { cadena: l.cadena, formato: C.clasificar(nombre, str).cadena === l.cadena ? C.clasificar(nombre, str).formato : l.cadena } : C.clasificar(nombre, str);
      const ruta = (k && k.ruta) || (l && l.ruta) || (a && a.ruta) || null;
      const rutaNombre = (k && k.ruta ? k.rutaNombre : l && l.ruta ? l.rutaNombre : a && a.rutaNombre) || '';
      if (k && Object.keys(k.rutas).length > 1) res.varias.push({ codigo: c, nombre, rutas: Object.entries(k.rutas).map(([r, n]) => r + ' ' + n), queda: ruta });
      if (!a) {
        act[c] = { codigo: c, cadena: cl.cadena, str, formato: cl.formato, nombre, gln: (k && k.gln) || '', ruta, rutaNombre, ultima: (k && k.ultima) || '', nota: '' };
        res.nuevos.push(act[c]);
        return;
      }
      if (k && k.ultima && k.ultima < (a.ultima || '')) return; // crudo más viejo que lo que ya hay: no pisa
      if (ruta && +a.ruta !== +ruta) res.rutas.push({ codigo: c, nombre, de: a.ruta ? a.ruta + ' ' + (a.rutaNombre || '') : '—', a: ruta + ' ' + rutaNombre });
      if (!a.manual && (a.cadena !== cl.cadena)) res.cadenas.push({ codigo: c, nombre, de: a.cadena, a: cl.cadena });
      if (nombre && a.nombre !== nombre) res.nombres++;
      Object.assign(a, { nombre, str: str || a.str, gln: (k && k.gln) || a.gln, ruta, rutaNombre, ultima: (k && k.ultima) || a.ultima });
      if (!a.manual) { a.cadena = cl.cadena; a.formato = cl.formato || a.formato; }
      act[c] = a;
    });
    const orden = (f) => C.CADENAS.indexOf(f.cadena) < 0 ? 99 : C.CADENAS.indexOf(f.cadena);
    const out = Object.values(act).sort((x, y) => orden(x) - orden(y) || String(x.nombre).localeCompare(String(y.nombre), 'es'));
    return { filas: out, res };
  }

  async function importar(file) {
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
      const lec = leerLibro(wb);
      if (!lec.nCrudo && !Object.keys(lec.listas).length) throw new Error('No encontré hojas con las columnas Cliente y Ruta.');
      const u = unir(lec);
      UI.previa = { ...u, archivo: file.name, lec };
      pintar();
      $('#cli-previa') && $('#cli-previa').scrollIntoView({ block: 'nearest' });
    } catch (e) { toast(e.message || String(e), 6000); }
  }

  /* ---------- Pantalla ---------- */
  const val = (f, k) => (k === 'parramos' ? (C.esParramos(f) ? 'Sí' : '') : f[k] ?? '');
  function verFilas() {
    const q = UI.filtro;
    return filas.map((f, i) => [f, i]).filter(([f]) => (!UI.cadena || (UI.cadena === '__parramos' ? C.esParramos(f) : f.cadena === UI.cadena))
      && (!q || [f.codigo, f.nombre, f.formato, f.str, f.gln, f.ruta, f.rutaNombre, f.cadena].join(' ').toLowerCase().includes(q)));
  }
  function celda(f, i, k, ty) {
    if (ty === 'ro') return `<td class="mono">${esc(f[k] ?? '')}</td>`;
    if (ty === 'calc') return `<td class="c">${C.esParramos(f) ? '<span class="pill a">Parramos</span>' : ''}</td>`;
    if (ty === 'sel') return `<td><select data-ci="${i}" data-ck="cadena">${C.CADENAS.concat(C.CADENAS.includes(f.cadena) || !f.cadena ? [] : [f.cadena]).map((c) => `<option${c === f.cadena ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></td>`;
    return `<td><input class="c ${ty === 'n' ? 'n' : ''}" data-ci="${i}" data-ck="${k}" value="${esc(f[k] ?? '')}" style="${k === 'nombre' ? 'min-width:260px' : k === 'nota' ? 'min-width:180px' : k === 'rutaNombre' ? 'min-width:160px' : k === 'formato' ? 'min-width:130px' : ''}"${ty === 'n' ? ' inputmode="numeric"' : ''}></td>`;
  }
  const filaHTML = ([f, i]) => `<tr>${COLS.map(([k, , ty]) => celda(f, i, k, ty)).join('')}</tr>`;

  function kpis() {
    const por = {}; filas.forEach((f) => { por[f.cadena || 'Otros'] = (por[f.cadena || 'Otros'] || 0) + 1; });
    const par = filas.filter((f) => C.esParramos(f)).length;
    const btn = (id, t, n) => `<button class="kpi kb${UI.cadena === id ? ' on' : ''}" data-cc="${esc(id)}"><small>${esc(t)}</small><b>${fmt(n)}</b></button>`;
    return `<div class="kpis">${btn('', 'Todos', filas.length)}${C.CADENAS.filter((c) => por[c]).map((c) => btn(c, c, por[c])).join('')}${Object.keys(por).filter((c) => !C.CADENAS.includes(c)).map((c) => btn(c, c, por[c])).join('')}${btn('__parramos', 'Parramos (900 · 103)', par)}</div>`;
  }

  function previaHTML() {
    const p = UI.previa; if (!p) return '';
    const r = p.res, L = (arr, f) => arr.slice(0, 200).map(f).join('');
    const tabla = (titulo, arr, cab, fila) => arr.length ? `<details style="margin-top:8px"><summary><b>${esc(titulo)}</b> (${fmt(arr.length)})</summary><div class="tbox" style="max-height:260px;margin-top:6px"><table class="tb" data-rz-no><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${L(arr, fila)}</tbody></table></div></details>` : '';
    return `<div class="card" id="cli-previa">
      <h2>Revisar antes de guardar · ${esc(p.archivo)}</h2>
      <p class="sub">${p.lec.hojasCrudo.length ? `Crudo: ${fmt(p.lec.nCrudo)} líneas de ${fmt(Object.keys(p.lec.crudo).length)} clientes (hoja ${esc(p.lec.hojasCrudo.join(', '))}).` : ''} ${p.lec.hojasLista.length ? `Listas por cadena: ${esc(p.lec.hojasLista.join(', '))} (${fmt(Object.keys(p.lec.listas).length)} clientes).` : ''} La ruta asignada es la del último despacho del crudo.</p>
      <div class="kpis"><div class="kpi"><small>Clientes en el maestro</small><b>${fmt(p.filas.length)}</b></div><div class="kpi"><small>Nuevos</small><b>${fmt(r.nuevos.length)}</b></div><div class="kpi"><small>Cambian de ruta</small><b>${fmt(r.rutas.length)}</b></div><div class="kpi"><small>Cambian de cadena</small><b>${fmt(r.cadenas.length)}</b></div></div>
      ${tabla('Nuevos', r.nuevos, ['Código', 'Nombre', 'Cadena', 'Ruta'], (f) => `<tr><td class="mono">${esc(f.codigo)}</td><td>${esc(f.nombre)}</td><td>${esc(f.cadena)}</td><td>${esc(f.ruta || '')} ${esc(f.rutaNombre)}</td></tr>`)}
      ${tabla('Cambian de ruta', r.rutas, ['Código', 'Nombre', 'Antes', 'Ahora'], (f) => `<tr><td class="mono">${esc(f.codigo)}</td><td>${esc(f.nombre)}</td><td>${esc(f.de)}</td><td><b>${esc(f.a)}</b></td></tr>`)}
      ${tabla('Cambian de cadena', r.cadenas, ['Código', 'Nombre', 'Antes', 'Ahora'], (f) => `<tr><td class="mono">${esc(f.codigo)}</td><td>${esc(f.nombre)}</td><td>${esc(f.de)}</td><td><b>${esc(f.a)}</b></td></tr>`)}
      ${tabla('Despachados en más de una ruta en el crudo (queda la del último despacho)', r.varias, ['Código', 'Nombre', 'Rutas', 'Queda'], (f) => `<tr><td class="mono">${esc(f.codigo)}</td><td>${esc(f.nombre)}</td><td>${esc(f.rutas.join(' · '))}</td><td><b>${esc(f.queda)}</b></td></tr>`)}
      <div class="fila" style="margin-top:12px"><button class="btn" data-ca="guardar-previa">Guardar en el maestro</button><button class="btn sec" data-ca="descartar">Descartar</button></div>
    </div>`;
  }

  function pintarNube() {
    const el = $('#cli-nube'); if (!el) return;
    const n = C.nube();
    el.innerHTML = n.estado === 'sin-clave' ? '<span class="pill a">Sin nube</span> Este equipo no tiene la clave de la nube (Pedidos › Ajustes).'
      : n.estado === 'error' ? `<span class="pill r">Sin conexión a la nube</span> ${esc(n.error)}. Los cambios quedan en este equipo y se suben al reconectar.`
      : n.estado === 'ok' ? `<span class="pill g">Sincronizado</span> Todas las apps y equipos usan este mismo maestro.` : '<span class="pill">Conectando…</span>';
  }

  function pintar() {
    const d = C.datos(), box = $('#t-clientes');
    const vacio = !filas.length;
    box.innerHTML = `${previaHTML()}<div class="card">
      <div class="fila" style="margin-bottom:10px">
        <input class="tx" id="cli-buscar" placeholder="Buscar código, nombre, ruta, GLN…" value="${esc(UI.filtro)}" style="width:260px">
        <button class="btn" data-ca="importar">Cargar crudo / Excel</button>
        <button class="btn sec" data-ca="exportar"${vacio ? ' disabled' : ''}>Descargar Excel</button>
        <button class="btn sec" data-ca="actualizar">Actualizar</button>
        <span class="muted" style="margin-left:auto" id="cli-cuenta"></span>
        <input type="file" id="cli-archivo" accept=".xlsx,.xls,.xlsm,.xlsb,.csv" class="oculto">
      </div>
      <p class="msg" id="cli-nube" style="margin:0 0 8px"></p>
      ${vacio ? `<div class="zona" data-ca="importar"><b>Carga el crudo de despachos</b><br>El Excel de bodega (hoja Crudo) y, si las tienes, las hojas por cadena (UniSuper, Bodegona…) con Cliente, Cliente Nombre, Ruta y Ruta Nombre.</div>`
      : `<div id="cli-kpis">${kpis()}</div>
      <p class="sub">Cadena y formato se pueden corregir aquí; lo corregido a mano ya no lo cambia el siguiente crudo. La ruta asignada y el nombre se actualizan con cada crudo (gana el último despacho). Rutas 900 y 103 = Parramos.</p>
      <div class="tbox" style="max-height:64vh"><table class="tb" id="cli-tabla"><thead><tr>${COLS.map(([, t, ty]) => `<th class="${ty === 'n' ? 'r' : ty === 'calc' ? 'c' : ''}">${esc(t)}</th>`).join('')}</tr></thead><tbody></tbody></table></div>`}
    </div>`;
    pintarCuerpo(); pintarNube();
    const s = $('#cli-cuenta'); if (s) s.textContent = `${fmt(d.filas.length)} clientes · ${d.actualizado ? 'actualizado ' + new Date(d.actualizado).toLocaleString('es-GT') : 'sin cargar'}`;
  }
  function pintarCuerpo() {
    const tb = $('#cli-tabla tbody'); if (!tb) return;
    const v = verFilas();
    tb.innerHTML = v.length ? v.map(filaHTML).join('') : `<tr><td colspan="${COLS.length}" class="muted">Sin clientes con ese filtro.</td></tr>`;
    const k = $('#cli-kpis'); if (k) k.innerHTML = kpis();
  }

  function guardar(msg) { C.guardar(filas.map((f) => ({ ...f }))); publicar(); if (msg) toast(msg); }

  function exportar() {
    const enc = ['CODIGO CROM', 'STR NBR', 'FORMATO', 'NOMBRE', 'GLN', 'RUTA ASIGNADA', 'NOMBRE RUTA', 'CADENA', 'PARRAMOS', 'ULTIMO DESPACHO', 'NOTA'];
    const v = verFilas().map(([f]) => [f.codigo, f.str ? +f.str || f.str : '', f.formato, f.nombre, f.gln, f.ruta ?? '', f.rutaNombre, f.cadena, C.esParramos(f) ? 'Sí' : '', f.ultima, f.nota || '']);
    const ws = XLSX.utils.aoa_to_sheet([enc].concat(v));
    ws['!cols'] = [12, 9, 18, 42, 16, 8, 24, 13, 9, 13, 24].map((w) => ({ wch: w }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: v.length, c: enc.length - 1 } }) };
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Clientes');
    const h = new Date(), p = (n) => String(n).padStart(2, '0');
    XLSX.writeFile(wb, `${h.getFullYear()}_${p(h.getMonth() + 1)}_${p(h.getDate())}_DB_Clientes${UI.cadena && UI.cadena !== '__parramos' ? '_' + UI.cadena.replace(/\s+/g, '') : ''}.xlsx`);
  }

  /* ---------- Eventos ---------- */
  document.addEventListener('click', (e) => {
    const k = e.target.closest('[data-cc]');
    if (k) { UI.cadena = k.dataset.cc; pintarCuerpo(); return; }
    const b = e.target.closest('[data-ca]'); if (!b) return;
    const a = b.dataset.ca;
    if (a === 'importar') $('#cli-archivo').click();
    else if (a === 'exportar') exportar();
    else if (a === 'descartar') { UI.previa = null; pintar(); }
    else if (a === 'guardar-previa') { const p = UI.previa; UI.previa = null; filas = p.filas; guardar(`Maestro guardado: ${fmt(p.filas.length)} clientes${p.res.nuevos.length ? ', ' + fmt(p.res.nuevos.length) + ' nuevos' : ''}.`); pintar(); }
    else if (a === 'actualizar') { b.disabled = true; C.sincronizar().then((cambio) => { b.disabled = false; pintarNube(); toast(C.nube().estado === 'ok' ? (cambio ? 'Maestro actualizado desde la nube.' : 'Ya tienes la versión más reciente.') : 'No se pudo conectar con la nube.'); }); }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'cli-archivo') { const f = t.files[0]; t.value = ''; if (f) importar(f); return; }
    if (t.dataset.ck && t.dataset.ci != null) {
      const f = filas[+t.dataset.ci], k = t.dataset.ck;
      let v = t.value.trim(); if (k === 'ruta') v = v === '' ? null : +v || null;
      f[k] = v; if (k === 'cadena' || k === 'formato') f.manual = true;
      guardar('Guardado.');
      if (k === 'ruta') { const tr = t.closest('tr'); const c = tr && tr.children[COLS.findIndex((x) => x[0] === 'parramos')]; if (c) c.innerHTML = C.esParramos(f) ? '<span class="pill a">Parramos</span>' : ''; }
      if (k === 'cadena' || k === 'ruta') { const kp = $('#cli-kpis'); if (kp) kp.innerHTML = kpis(); }
    }
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'cli-buscar') { UI.filtro = e.target.value.toLowerCase(); pintarCuerpo(); } });
  /* Flechas: arriba/abajo cambian de fila en la misma columna; izquierda/derecha al borde del texto cambian de celda. */
  document.addEventListener('keydown', (e) => {
    const t = e.target; if (!t.dataset || t.dataset.ci == null || !/^Arrow/.test(e.key)) return;
    const td = t.closest('td'), tr = td.parentElement, col = [...tr.children].indexOf(td);
    let dest = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (t.tagName === 'SELECT') return;
      let r = e.key === 'ArrowUp' ? tr.previousElementSibling : tr.nextElementSibling;
      dest = r && r.children[col] && r.children[col].querySelector('input,select');
    } else if (t.tagName === 'INPUT' && ((e.key === 'ArrowLeft' && t.selectionStart === 0) || (e.key === 'ArrowRight' && t.selectionEnd === t.value.length))) {
      let c = td; do { c = e.key === 'ArrowLeft' ? c.previousElementSibling : c.nextElementSibling; } while (c && !c.querySelector('input,select'));
      dest = c && c.querySelector('input,select');
    }
    if (dest) { e.preventDefault(); dest.focus({ preventScroll: false }); if (dest.select) dest.select(); }
  });
  window.addEventListener('storage', (e) => { if (e.key === C.KEY) { C.recargar(); copia(); pintar(); } });
  window.addEventListener('rz-clientes-cambio', () => { copia(); const a = document.activeElement; if (!(a && a.dataset && a.dataset.ci != null)) pintar(); toast('Maestro de clientes actualizado desde la nube.'); });
  window.addEventListener('rz-clientes', pintarNube);

  window.DBClientes = { pintar };
})();
