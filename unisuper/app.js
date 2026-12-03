/* UniSuper CD — pantalla. La lógica (crudo, cálculo, PDF) está en calc.js. */
(function () {
  'use strict';
  const C = window.USCalc;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lee = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const pon = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } };
  const fmt = (n) => Number(n || 0).toLocaleString('es-GT');
  function toast(m, ms) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms || 4500); }

  /* ---------- ajustes ---------- */
  const CFG = 'us.cfg', ULT = 'us.ultimo', HIS = 'us.envios';
  const cfgBase = () => ({ rutas: ['900'], clientes: {}, cap: { ...C.CAP_INICIAL }, viaje: C.PARR_X_VIAJE });
  let cfg = Object.assign(cfgBase(), lee(CFG, {}));
  function guardarCfg() { pon(CFG, cfg); rearmar(); }

  /* ---------- crudo cargado ---------- */
  let ult = lee(ULT, null);   // { archivo, cargado, lineas }
  let E = null;
  function rearmar() { E = ult && ult.lineas ? C.armar(ult.lineas, cfg) : null; pintarEnvio(); }

  async function cargar(file) {
    try {
      const lineas = C.leerLibro(await file.arrayBuffer(), file.name, window.XLSX);
      ult = { archivo: file.name, cargado: new Date().toISOString(), lineas };
      if (!pon(ULT, ult)) toast('El crudo es muy grande para guardarlo en este equipo; queda solo mientras la app esté abierta.');
      rearmar();
      if (E && !E.vacio) toast('Crudo cargado: entrega del ' + C.diaFecha(E.fecha) + ', ' + E.tiendas.length + ' tiendas.');
    } catch (e) { toast(e.message || String(e), 7000); }
  }

  /* ---------- carpeta CD UniSuper ---------- */
  const DB = 'centro_unisuper', ST = 'carpetas';
  const soporta = () => typeof window.showDirectoryPicker === 'function';
  const db = () => new Promise((ok, mal) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  async function leerHandle() { try { const d = await db(); return await new Promise((ok) => { const r = d.transaction(ST).objectStore(ST).get('cd'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch (_) { return null; } }
  async function guardarHandle(h) { const d = await db(); return new Promise((ok, mal) => { const t = d.transaction(ST, 'readwrite'); t.objectStore(ST).put(h, 'cd'); t.oncomplete = ok; t.onerror = () => mal(t.error); }); }
  let carpeta = null;
  async function permiso(pedir) {
    if (!carpeta) return 'sin';
    let p = 'prompt';
    try { p = await carpeta.queryPermission({ mode: 'readwrite' }); if (p !== 'granted' && pedir) p = await carpeta.requestPermission({ mode: 'readwrite' }); } catch (_) {}
    return p === 'granted' ? 'ok' : 'pedir';
  }
  async function elegirCarpeta() {
    try {
      let h = await window.showDirectoryPicker({ id: 'centro_unisuper', mode: 'readwrite' });
      // Si eligió "La Torre UniSuper", se entra a "CD UniSuper".
      if (h.name !== 'CD UniSuper') { try { h = await h.getDirectoryHandle('CD UniSuper'); } catch (_) {} }
      carpeta = h; await guardarHandle(h); pintarEnvio(); toast('Carpeta vinculada: ' + h.name);
    } catch (_) {}
  }
  async function guardarEnCarpeta(nombre, blob, anio) {
    let d = await carpeta.getDirectoryHandle('Envios', { create: true });
    d = await d.getDirectoryHandle(String(anio), { create: true });
    const fh = await d.getFileHandle(nombre, { create: true });
    const w = await fh.createWritable(); await w.write(blob); await w.close();
    return carpeta.name + '\\Envios\\' + anio;
  }

  /* ---------- PDF ---------- */
  async function generar(envio, registrar) {
    const win = window.open('', '_blank');
    try {
      const doc = C.pdf(envio, window.jspdf.jsPDF);
      const blob = doc.output('blob'), nombre = C.nombreArchivo(envio.fecha), anio = envio.fecha.slice(0, 4);
      let donde = '';
      if (carpeta && (await permiso(true)) === 'ok') {
        try { donde = 'Guardado en ' + (await guardarEnCarpeta(nombre, blob, anio)); }
        catch (e) { donde = 'No se pudo guardar en la carpeta (' + (e.message || e) + '); se descargó'; descargar(blob, nombre); }
      } else { descargar(blob, nombre); donde = 'Descargado (vincula la carpeta CD UniSuper para guardarlo directo en Envios\\' + anio + ')'; }
      const url = URL.createObjectURL(blob);
      if (win && !win.closed) win.location.href = url; else window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 10 * 60000);
      if (registrar) registrarEnvio(envio, nombre);
      toast(donde + ': "' + nombre + '".', 7000);
    } catch (e) { if (win && !win.closed) win.close(); toast('No se pudo armar el PDF: ' + (e.message || e), 7000); }
  }
  function descargar(blob, nombre) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

  /* ---------- historial y tarjeta del Centro ---------- */
  function registrarEnvio(envio, archivo) {
    const h = lee(HIS, []).filter((x) => x.fecha !== envio.fecha);
    const { avisos, ...guardar } = envio;
    h.unshift({ fecha: envio.fecha, archivo, generado: new Date().toISOString(), tiendas: envio.tiendas.length, unidades: envio.unidades, parrillas: envio.parrillas, E: guardar });
    h.sort((a, b) => b.fecha.localeCompare(a.fecha));
    pon(HIS, h.slice(0, 90));
    publicar(); pintarHistorial();
  }
  function publicar() {
    const h = lee(HIS, []); const u = h[0];
    const datos = u ? { fecha: u.fecha, tiendas: u.tiendas, unidades: u.unidades, parrillas: u.parrillas, generado: u.generado,
      claves: (u.E.resumen || []).map((r) => ({ clave: r.it, unidades: r.enviar, parrillas: r.totalParr })) } : null;
    pon('cc.insight.unisuper', { v: 1, app: 'unisuper', actualizado: new Date().toISOString(), datos });
  }

  /* ---------- pantalla: Envío ---------- */
  function pintarEnvio() {
    const el = $('#t-envio');
    const carp = !soporta() ? '<span class="muted">Este navegador no guarda en carpetas: el PDF se descarga.</span>'
      : carpeta ? `<span>Carpeta: <b>${esc(carpeta.name)}</b> <span class="muted">· guarda en Envios\\&lt;año&gt;</span></span><button class="btn sec mini" data-a="carpeta">Cambiar</button>`
      : '<span class="muted">Vincula la carpeta <b>CD UniSuper</b> para guardar el PDF directo en Envios\\&lt;año&gt;.</span><button class="btn sec mini" data-a="carpeta">Vincular carpeta</button>';
    let h = `<div class="card"><div class="carpeta">${carp}</div>
      <div class="zona" id="zona" style="margin-top:12px" tabindex="0" role="button"><b>Suelta aquí el crudo de la entrega</b> o haz clic para elegirlo<br><small class="muted">El mismo crudo del corte AM/PM, generado con la fecha de entrega.</small></div>
      <input type="file" id="archivo" accept=".xlsx,.xls,.xlsm,.csv" class="oculto">
      ${ult ? `<p class="msg">Último crudo: <b>${esc(ult.archivo)}</b> · cargado ${esc(new Date(ult.cargado).toLocaleString('es-GT'))}</p>` : ''}</div>`;
    if (E) {
      h += (E.avisos || []).map((a) => `<div class="aviso ${a.t === 'r' ? 'r' : ''}">${esc(a.m)}</div>`).join('');
      if (!E.vacio) {
        h += `<div class="kpis">
          <div class="kpi"><small>Fecha de entrega</small><b>${esc(C.diaFecha(E.fecha))}</b></div>
          <div class="kpi"><small>Tiendas</small><b>${E.tiendas.length}</b></div>
          <div class="kpi"><small>Unidades</small><b>${fmt(E.unidades)}</b></div>
          <div class="kpi"><small>Parrillas</small><b>${fmt(E.parrillas)}</b></div>
          <div class="fila" style="margin-left:auto"><button class="btn" data-a="pdf">Generar PDF</button></div></div>`;
        h += `<div class="card"><h2>Tiendas por clave</h2><p class="sub">Ordenadas por número de cliente. Es lo que va en los cuadros por tienda del PDF.</p>
          <div class="tbox"><table class="tb"><thead><tr><th>Cliente</th><th>Tienda</th>${E.claves.map((c) => `<th class="r">${esc(c)}</th>`).join('')}<th class="r">Total</th></tr></thead><tbody>
          ${E.tiendas.map((t) => `<tr><td class="mono">${esc(t.cliente)}</td><td>${esc(t.nombre)}</td>${E.claves.map((c) => `<td class="r ${t.q[c] ? 'b' : 'gr'}">${t.q[c] ? fmt(t.q[c]) : '·'}</td>`).join('')}<td class="r b">${fmt(t.total)}</td></tr>`).join('')}
          </tbody></table></div></div>`;
        h += `<div class="card"><h2>Resumen por clave</h2><p class="sub">Mismas reglas que Entregas a CEDI: parrillas + unidades, viajes de ${E.viaje} parrillas y total de parrillas redondeado hacia arriba.</p>
          <div class="tbox"><table class="tb"><thead><tr><th>Clave</th><th class="r">A entregar</th><th class="r">U/parrilla</th><th class="c">Parr + uni</th><th class="c">Viajes + parr + uni</th><th class="r">Parrillas</th></tr></thead><tbody>
          ${E.resumen.map((r) => `<tr><td class="b">${esc(r.it)}</td><td class="r b">${fmt(r.enviar)}</td><td class="r">${r.u || '<span class="pill r">falta</span>'}</td><td class="c">${r.u ? r.parr + ' + ' + r.uni : ''}</td><td class="c b">${r.u ? r.viajes + ' + ' + r.parrRest + ' + ' + r.uni : ''}</td><td class="r">${r.totalParr || ''}</td></tr>`).join('')}
          <tr class="tot"><td>TOTAL</td><td class="r">${fmt(E.unidades)}</td><td></td><td></td><td></td><td class="r">${fmt(E.parrillas)}</td></tr>
          </tbody></table></div></div>`;
      }
    }
    el.innerHTML = h;
    const zona = $('#zona'), inp = $('#archivo');
    zona.onclick = () => inp.click();
    zona.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } };
    zona.ondragover = (e) => { e.preventDefault(); zona.classList.add('sobre'); };
    zona.ondragleave = () => zona.classList.remove('sobre');
    zona.ondrop = (e) => { e.preventDefault(); zona.classList.remove('sobre'); const f = e.dataTransfer.files[0]; if (f) cargar(f); };
    inp.onchange = () => { const f = inp.files[0]; inp.value = ''; if (f) cargar(f); };
  }

  /* ---------- pantalla: Historial ---------- */
  function pintarHistorial() {
    const h = lee(HIS, []);
    $('#t-historial').innerHTML = `<div class="card"><h2>Envíos generados</h2><p class="sub">Cada PDF generado, por fecha de entrega. Se puede volver a armar el mismo PDF.</p>
      ${h.length ? `<div class="tbox"><table class="tb"><thead><tr><th>Fecha de entrega</th><th>Archivo</th><th class="r">Tiendas</th><th class="r">Unidades</th><th class="r">Parrillas</th><th>Generado</th><th></th></tr></thead><tbody>
      ${h.map((x, i) => `<tr><td>${esc(C.diaFecha(x.fecha))}</td><td class="mono">${esc(x.archivo)}</td><td class="r">${x.tiendas}</td><td class="r b">${fmt(x.unidades)}</td><td class="r">${fmt(x.parrillas)}</td><td>${esc(new Date(x.generado).toLocaleString('es-GT'))}</td><td><button class="btn sec mini" data-a="rehacer" data-i="${i}">PDF</button></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">Todavía no hay envíos generados.</p>'}</div>`;
  }

  /* ---------- pantalla: Ajustes ---------- */
  function pintarAjustes() {
    const cl = Object.entries(cfg.clientes || {}).sort((a, b) => (+a[0] || 0) - (+b[0] || 0));
    const caps = Object.entries(cfg.cap || {}).sort((a, b) => a[0].localeCompare(b[0], 'es'));
    $('#t-ajustes').innerHTML = `<div class="dos">
      <div class="card"><h2>Tiendas del envío</h2>
        <p class="sub">Mientras la lista esté vacía se toman todos los clientes de la ruta indicada. Con la lista, se toman exactamente esos números de cliente (de cualquier ruta) y te aviso si la ruta trae un cliente que no está.</p>
        <div class="fila" style="margin-bottom:10px"><label>Ruta(s) <input class="tx" id="aj-rutas" value="${esc((cfg.rutas || []).join(', '))}" style="width:120px"></label></div>
        <label class="muted" for="aj-cli">Lista de clientes: un cliente por línea, <b>número, nombre</b> (puedes pegar dos columnas de Excel).</label>
        <textarea class="tx" id="aj-cli" placeholder="12913, La Torre Gualan Zacapa">${esc(cl.map(([n, nm]) => n + ', ' + nm).join('\n'))}</textarea>
        <div class="fila" style="margin-top:8px"><button class="btn" data-a="guardar-cli">Guardar</button><button class="btn sec" data-a="cli-crudo" ${ult ? '' : 'disabled'}>Agregar los de la ruta del último crudo</button><span class="muted">${cl.length} en la lista</span></div>
      </div>
      <div class="card"><h2>Capacidad por parrilla</h2>
        <p class="sub">Unidades por parrilla de cada clave (las mismas de toda la panadería) y parrillas por viaje.</p>
        <div class="fila" style="margin-bottom:10px"><label>Parrillas por viaje <input type="number" class="num" id="aj-viaje" min="1" value="${esc(cfg.viaje)}"></label></div>
        <div class="tbox" style="max-height:44vh"><table class="tb" data-rz-no><thead><tr><th>Clave</th><th class="r">Unidades por parrilla</th><th></th></tr></thead><tbody>
        ${caps.map(([k, v]) => `<tr><td class="b">${esc(k)}</td><td class="r"><input type="number" class="num" min="1" data-cap="${esc(k)}" value="${esc(v)}"></td><td><button class="btn sec mini" data-a="quitar-cap" data-k="${esc(k)}" aria-label="Quitar ${esc(k)}">Quitar</button></td></tr>`).join('')}
        </tbody></table></div>
        <div class="fila" style="margin-top:8px"><input class="tx" id="aj-nclave" placeholder="Clave" style="width:100px"><input type="number" class="num" id="aj-ncap" min="1" placeholder="U/parr"><button class="btn sec" data-a="agregar-cap">Agregar</button><button class="btn sec" data-a="cap-inicial">Volver a los valores iniciales</button></div>
      </div></div>`;
  }
  function leerLista(txt) {
    const out = {};
    String(txt || '').split(/\r?\n/).forEach((ln) => {
      const m = ln.trim().match(/^(\d+)(?:\.0+)?\s*[,;\t]?\s*(.*)$/);
      if (m) out[String(parseInt(m[1], 10))] = m[2].trim();
    });
    return out;
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a],[data-tab]'); if (!b) return;
    if (b.dataset.tab) {
      document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', x === b ? 'true' : 'false'));
      ['envio', 'historial', 'ajustes'].forEach((t) => $('#t-' + t).classList.toggle('oculto', t !== b.dataset.tab));
      if (b.dataset.tab === 'historial') pintarHistorial(); if (b.dataset.tab === 'ajustes') pintarAjustes();
      return;
    }
    const a = b.dataset.a;
    if (a === 'carpeta') elegirCarpeta();
    else if (a === 'pdf' && E && !E.vacio) generar(E, true);
    else if (a === 'rehacer') { const x = lee(HIS, [])[+b.dataset.i]; if (x) generar(x.E, false); }
    else if (a === 'guardar-cli') {
      cfg.rutas = $('#aj-rutas').value.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
      cfg.clientes = leerLista($('#aj-cli').value); guardarCfg(); pintarAjustes(); toast('Lista guardada: ' + Object.keys(cfg.clientes).length + ' clientes.');
    } else if (a === 'cli-crudo' && ult) {
      const rutas = new Set($('#aj-rutas').value.split(/[,;\s]+/).filter(Boolean));
      const actual = leerLista($('#aj-cli').value); let n = 0;
      ult.lineas.filter((l) => rutas.has(l.ruta)).forEach((l) => { if (!(l.cliente in actual)) { actual[l.cliente] = l.nombre; n++; } });
      $('#aj-cli').value = Object.entries(actual).sort((x, y) => (+x[0] || 0) - (+y[0] || 0)).map(([k, v]) => k + ', ' + v).join('\n');
      toast(n ? n + ' cliente(s) agregados a la lista. Revisa y presiona Guardar.' : 'No hay clientes nuevos de esa ruta en el crudo.');
    } else if (a === 'quitar-cap') { delete cfg.cap[b.dataset.k]; guardarCfg(); pintarAjustes(); }
    else if (a === 'agregar-cap') {
      const k = $('#aj-nclave').value.trim().toUpperCase(), v = +$('#aj-ncap').value;
      if (!k || !(v > 0)) return toast('Escribe la clave y sus unidades por parrilla.');
      cfg.cap[k] = v; guardarCfg(); pintarAjustes();
    } else if (a === 'cap-inicial') { if (confirm('¿Volver las capacidades a los valores iniciales?')) { cfg.cap = { ...C.CAP_INICIAL }; guardarCfg(); pintarAjustes(); } }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.cap) { const v = +t.value; if (v > 0) { cfg.cap[t.dataset.cap] = v; guardarCfg(); } }
    else if (t.id === 'aj-viaje') { const v = +t.value; if (v > 0) { cfg.viaje = v; guardarCfg(); } }
  });

  (async () => {
    if (soporta()) carpeta = await leerHandle();
    rearmar(); publicar();
  })();
})();
