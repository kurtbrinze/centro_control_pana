/* Rendimientos y capacidades — editor de la tabla madre (tema/rz-rend.js). */
(function () {
  'use strict';
  const R = window.RZRend;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d) => (n == null || n === '' || !isFinite(+n) ? '' : Number(n).toLocaleString('es-GT', { maximumFractionDigits: d ?? 2 }));
  function toast(m, ms) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms || 3500); }

  const CAMPOS = [
    ['clave', 'Clave', 't'], ['alias', 'Alias', 't'], ['madre', 'Madre', 't'], ['cliente', 'Cliente', 't'], ['codigo', 'Código', 'n'], ['qq', 'QQ', 'n'],
    ['rendUni', 'Rend. unidades', 'n'], ['rendTeo', 'Rend. bolsa teórico', 'n'], ['rendProd', 'Rend. producción', 'n'],
    ['bxp', 'Bolsas x parrilla', 'n'], ['uxb', 'Uni por bolsa', 'n'], ['uxp', 'Uni x parrilla', 'calc'], ['nota', 'Nota', 't'],
  ];
  let filas = JSON.parse(JSON.stringify(R.filas()));
  let filtro = '';
  const uxp = (f) => (+f.bxp && +f.uxb ? +f.bxp * +f.uxb : '');

  function guardar(msg) {
    const limpio = filas.filter((f) => String(f.clave || '').trim()).map((f) => {
      const o = {}; for (const [k, , t] of CAMPOS) { if (t === 'calc') continue; let v = f[k]; if (t === 'n') v = v === '' || v == null || !isFinite(+v) ? null : +v; else v = String(v ?? '').trim(); if (v !== null && v !== '') o[k] = v; }
      return o;
    });
    R.guardar(limpio); publicar(); if (msg) toast(msg);
  }
  function cliResumen() {
    const C = window.RZClientes; if (!C) return {};
    const cd = C.datos(), por = {}; cd.filas.forEach((f) => { por[f.cadena || 'Otros'] = (por[f.cadena || 'Otros'] || 0) + 1; });
    return { clientes: cd.filas.length, cadenas: por, clientesEditado: cd.actualizado };
  }
  function publicar() {
    const d = R.datos(), dif = comparar().filter((x) => x.estado !== 'ok').length;
    try { localStorage.setItem('cc.insight.rendimientos', JSON.stringify({ v: 1, app: 'rendimientos', actualizado: d.actualizado || new Date().toISOString(),
      datos: { claves: d.filas.length, sinCapacidad: d.filas.filter((f) => !+f.bxp).map((f) => f.clave), editado: d.actualizado, difProd: dif, ...cliResumen() } })); } catch (_) {}
  }

  /* ---------- Tabla ---------- */
  function pintarTabla() {
    const d = R.datos();
    const ver = filas.map((f, i) => [f, i]).filter(([f]) => !filtro || Object.values(f).join(' ').toLowerCase().includes(filtro));
    $('#t-tabla').innerHTML = `<div class="card">
      <div class="fila" style="margin-bottom:12px">
        <input class="tx" id="buscar" placeholder="Buscar clave, código, nota…" value="${esc(filtro)}" style="width:240px">
        <button class="btn" data-a="nueva">Agregar clave</button>
        <button class="btn sec" data-a="importar">Cargar Excel</button>
        <button class="btn sec" data-a="exportar">Descargar Excel</button>
        <button class="btn sec" data-a="actualizar" title="Traer la última versión de la nube">Actualizar</button>
        <button class="btn sec" data-a="inicial">Volver a la tabla inicial</button>
        <span class="muted" style="margin-left:auto">${d.filas.length} claves · ${d.actualizado ? 'editada ' + esc(new Date(d.actualizado).toLocaleString('es-GT')) : 'tabla inicial'}</span>
        <input type="file" id="archivo" accept=".xlsx,.xls,.xlsm,.csv" class="oculto">
      </div>
      <p class="msg" id="nube" style="margin:0 0 8px"></p>
      <p class="sub">Los cambios se guardan solos. <b>Bolsas x parrilla</b> es la capacidad que usan los resúmenes de Entregas a CEDI, UniSuper CD y Resumen Rutas. Una fila con <b>Cliente</b> (como "10HM5 Belca" o "1CHD CEDI") aplica solo a ese cliente o app; los demás usan la clave madre. <b>Alias</b> son otros nombres con que la buscan las apps (S13 → S11, 6MU1 → 6MU1 Tahona, PB2 → 12PB2).</p>
      <div class="tbox" style="max-height:68vh"><table class="tb" data-rz-no><thead><tr>${CAMPOS.map(([, t, ty]) => `<th class="${ty !== 't' ? 'r' : ''}">${esc(t)}</th>`).join('')}<th></th></tr></thead><tbody>
      ${ver.map(([f, i]) => `<tr class="${f.cliente ? 'esp' : ''}">${CAMPOS.map(([k, , ty]) => ty === 'calc' ? `<td class="r uxp">${fmt(uxp(f))}</td>`
        : `<td><input class="c ${ty === 'n' ? 'n' : ''}" style="${k === 'clave' ? 'min-width:130px' : k === 'nota' ? 'min-width:220px' : ty === 't' ? 'min-width:80px' : ''}" data-i="${i}" data-k="${k}" value="${esc(f[k] ?? '')}" ${ty === 'n' ? 'inputmode="decimal"' : ''} aria-label="${esc(k)} ${esc(f.clave)}"></td>`).join('')}
        <td><button class="btn sec mini" data-a="quitar" data-i="${i}" aria-label="Quitar ${esc(f.clave)}">Quitar</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
    pintarNube();
  }

  /* ---------- Nube ---------- */
  function pintarNube() {
    const el = $('#nube'); if (!el || !R.nube) return;
    const n = R.nube();
    el.innerHTML = n.estado === 'sin-clave'
      ? '<span class="pill a">Sin nube</span> Este equipo no tiene la clave de la nube. Ponla en Pedidos › Ajustes (la misma de siempre) y vuelve a abrir esta página.'
      : n.estado === 'error' ? `<span class="pill r">Sin conexión a la nube</span> ${esc(n.error)}. Los cambios quedan en este equipo y se suben al reconectar.`
      : n.estado === 'ok' ? `<span class="pill g">Sincronizada</span> La laptop y la tablet usan esta misma tabla${n.ultima ? ' · ' + esc(new Date(n.ultima).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' })) : ''}.`
      : '<span class="pill">Conectando…</span>';
  }

  /* ---------- Comparación con Control Producción ---------- */
  function comparar() {
    let p = null; try { p = JSON.parse(localStorage.getItem('panprod_params') || 'null'); } catch (_) {}
    if (!p || !p.prod) return [];
    const porCod = {}; R.filas().forEach((f) => { if (f.codigo != null && !f.cliente && !f.madre) (porCod[f.codigo] = porCod[f.codigo] || []).push(f); });
    return Object.values(p.prod).filter((x) => x && x.activo !== false && !(p.quitados || []).includes(x.clave)).map((x) => {
      let f = R.fila(x.clave), via = '';
      if (f && f.clave !== x.clave) via = f.clave;
      if (!f && x.codigo != null && (porCod[x.codigo] || []).length === 1) { f = porCod[x.codigo][0]; via = f.clave; }
      const madre = f ? R.rend(f.clave) : null;
      const estado = !f ? 'falta' : madre == null ? 'sinrend' : Math.abs(madre - +x.rend) > 0.01 ? 'dif' : 'ok';
      return { clave: x.clave, via, prod: +x.rend, madre, estado, codigoProd: x.codigo, codigoMadre: f ? f.codigo : null };
    });
  }
  function pintarProd() {
    const c = comparar();
    if (!c.length) { $('#t-prod').innerHTML = '<div class="card"><p class="muted">No encuentro los parámetros de Control Producción en este equipo. Abre Control Producción una vez desde el Centro de Control y vuelve aquí.</p></div>'; return; }
    const orden = { dif: 0, falta: 1, sinrend: 2, ok: 3 };
    c.sort((a, b) => orden[a.estado] - orden[b.estado] || a.clave.localeCompare(b.clave));
    const txt = { ok: '<span class="pill g">igual</span>', dif: '<span class="pill r">distinto</span>', falta: '<span class="pill a">no está en la tabla</span>', sinrend: '<span class="pill a">sin rendimiento</span>' };
    const n = (e) => c.filter((x) => x.estado === e).length;
    $('#t-prod').innerHTML = `<div class="card"><h2>Rendimiento de producción (bolsas por QQ)</h2>
      <p class="sub">Control Producción usa su propio rendimiento por clave. Aquí se compara con la tabla madre (rendimiento de producción ÷ QQ). ${n('ok')} iguales · ${n('dif')} distintos · ${n('falta') + n('sinrend')} sin dato en la tabla.</p>
      <div class="tbox"><table class="tb"><thead><tr><th>Clave en Producción</th><th>Clave en la tabla</th><th class="r">Código Prod.</th><th class="r">Código tabla</th><th class="r">Producción</th><th class="r">Tabla madre</th><th>Estado</th></tr></thead><tbody>
      ${c.map((x) => `<tr><td class="b">${esc(x.clave)}</td><td>${esc(x.via || (x.estado === 'falta' ? '—' : x.clave))}</td><td class="r">${x.codigoProd ?? ''}</td><td class="r">${x.codigoMadre ?? ''}</td><td class="r">${fmt(x.prod)}</td><td class="r">${fmt(x.madre)}</td><td>${txt[x.estado]}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }

  /* ---------- Excel ---------- */
  const N = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const COLX = { clave: ['clave'], madre: ['madre'], cliente: ['cliente'], codigo: ['codigo'], qq: ['qq'], rendUni: ['rendimientouni', 'rendunidades', 'rendimientounidades'],
    rendTeo: ['rendbolsateorico'], rendProd: ['rendproduccion'], bxp: ['bolsasxparrilla', 'bolsasporparrilla'], uxb: ['uniporbolsa', 'unidadesporbolsa'], nota: ['nota'] };
  async function importar(file) {
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const m = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
      const hi = m.findIndex((r) => (r || []).map(N).includes('clave'));
      if (hi < 0) throw new Error('No encuentro la columna CLAVE.');
      const h = m[hi].map(N), ix = {};
      for (const [k, al] of Object.entries(COLX)) { const j = h.findIndex((x) => al.includes(x)); if (j >= 0) ix[k] = j; }
      const nuevas = []; const vistas = new Set();
      for (const r of m.slice(hi + 1)) {
        const cl = String(r?.[ix.clave] ?? '').trim(); if (!cl || vistas.has(cl.toUpperCase())) continue; vistas.add(cl.toUpperCase());
        const o = { clave: cl }; for (const k of Object.keys(ix)) if (k !== 'clave' && r[ix[k]] != null && r[ix[k]] !== '') o[k] = typeof r[ix[k]] === 'number' ? Math.round(r[ix[k]] * 100) / 100 : String(r[ix[k]]).trim();
        nuevas.push(o);
      }
      if (!nuevas.length) throw new Error('El archivo no trae claves.');
      // Las filas que no vienen en el Excel (p. ej. "10HM5 Belca") se conservan.
      const enExcel = new Set(nuevas.map((f) => f.clave.toUpperCase()));
      const quedan = filas.filter((f) => !enExcel.has(String(f.clave).toUpperCase()));
      if (!confirm(`El Excel trae ${nuevas.length} claves. Se reemplazan sus datos y se conservan ${quedan.length} claves que no vienen en el archivo. ¿Continuar?`)) return;
      filas = nuevas.concat(quedan); guardar('Tabla cargada desde ' + file.name + '.'); pintarTabla();
    } catch (e) { toast(e.message || String(e), 6000); }
  }
  function exportar() {
    const enc = CAMPOS.map(([, t]) => t.toUpperCase());
    const data = [enc].concat(R.filas().map((f) => CAMPOS.map(([k, , t]) => (t === 'calc' ? uxp(f) : f[k] ?? ''))));
    const ws = XLSX.utils.aoa_to_sheet(data); ws['!cols'] = enc.map((t) => ({ wch: Math.max(9, t.length + 2) }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Rendimientos');
    const h = new Date(), p = (n) => String(n).padStart(2, '0');
    XLSX.writeFile(wb, `${h.getFullYear()}_${p(h.getMonth() + 1)}_${p(h.getDate())}_Rendimientos.xlsx`);
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a],[data-tab]'); if (!b) return;
    if (b.dataset.tab) {
      document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', x === b ? 'true' : 'false'));
      ['tabla', 'prod'].forEach((t) => $('#t-' + t).classList.toggle('oculto', t !== b.dataset.tab));
      if (b.dataset.tab === 'prod') pintarProd();
      return;
    }
    const a = b.dataset.a;
    if (a === 'nueva') { filas.unshift({ clave: '' }); filtro = ''; pintarTabla(); const i = $('#t-tabla input[data-k="clave"]'); if (i) i.focus(); }
    else if (a === 'quitar') { const f = filas[+b.dataset.i]; if (!f.clave || confirm('¿Quitar la clave ' + f.clave + ' de la tabla madre?')) { filas.splice(+b.dataset.i, 1); guardar(f.clave ? 'Clave ' + f.clave + ' quitada.' : ''); pintarTabla(); } }
    else if (a === 'importar') $('#archivo').click();
    else if (a === 'exportar') exportar();
    else if (a === 'actualizar') {
      if (!R.sincronizar) return;
      b.disabled = true;
      R.sincronizar().then((cambio) => { b.disabled = false; pintarNube(); const n = R.nube(); toast(n.estado === 'ok' ? (cambio ? 'Tabla actualizada desde la nube.' : 'Ya tienes la versión más reciente.') : n.estado === 'sin-clave' ? 'Este equipo no tiene la clave de la nube.' : 'No se pudo conectar con la nube.'); });
    }
    else if (a === 'inicial') { if (confirm('¿Volver a la tabla inicial? Se pierden los cambios hechos aquí.')) { R.restablecer(); filas = JSON.parse(JSON.stringify(R.filas())); publicar(); pintarTabla(); toast('Tabla inicial restablecida.'); } }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'archivo') { const f = t.files[0]; t.value = ''; if (f) importar(f); return; }
    if (t.dataset.k && t.dataset.i != null) {
      const f = filas[+t.dataset.i]; const v = t.value.trim();
      if (t.dataset.k === 'clave' && v && filas.some((x, j) => j !== +t.dataset.i && String(x.clave).toUpperCase() === v.toUpperCase())) { toast('La clave ' + v + ' ya existe.'); t.value = f.clave || ''; return; }
      f[t.dataset.k] = v;
      guardar('Guardado.');
      const c = t.closest('tr') && t.closest('tr').querySelector('.uxp'); if (c) c.textContent = fmt(uxp(f));
    }
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'buscar') { filtro = e.target.value.toLowerCase(); const pos = e.target.selectionStart; pintarTabla(); const s = $('#buscar'); s.focus(); s.setSelectionRange(pos, pos); } });
  window.addEventListener('storage', (e) => { if (e.key === R.KEY) { R.recargar(); filas = JSON.parse(JSON.stringify(R.filas())); pintarTabla(); } });

  /* Al abrir aquí (la laptop), la tabla queda guardada en este equipo: desde entonces
     Control Producción toma de ella sus rendimientos. */
  const recargarDeNube = () => { filas = JSON.parse(JSON.stringify(R.filas())); const a = document.activeElement; if (!(a && a.matches && a.matches('#t-tabla input'))) pintarTabla(); publicar(); };
  window.addEventListener('rz-rend-cambio', () => { recargarDeNube(); toast('Tabla actualizada desde la nube.'); });
  window.addEventListener('rz-rend', pintarNube);
  pintarTabla(); publicar();
  (R.listo || Promise.resolve()).then(() => {
    if (!R.guardada()) { R.guardar(R.filas().map((f) => ({ ...f }))); recargarDeNube(); }
    pintarNube();
  });
})();
