/* Temporadas › Programado vs enviado.
   Compara lo programado de cada temporada (líneas por tienda y día de entrega) contra lo que el
   sistema despachó según el crudo de bodega (mensual, semanal del sábado o PM del día: misma estructura).
   - La fecha del crudo es la de entrega: se compara contra la entrega del pedido (ya con los despachos movidos).
   - Se cuentan solo los "- Normal -": los Cambios no son envío de temporada.
   - Por defecto se comparan las claves con programa propio de planta (MG4, MGN…): el crudo las trae
     como MG4D/MGND. Las demás claves de la temporada van junto con el pedido normal de la tienda.
   - Las tiendas del pedido se casan con el maestro de clientes (DB › Clientes) por nombre, dentro de la
     cadena; la corrección se guarda en la temporada (params.mapaCli).
   Lo enviado se guarda resumido en localStorage 'rz.tempEnviado' (día → cliente → código → cantidad).
   Un crudo nuevo reemplaza completos los días que trae. */
(function () {
  'use strict';
  const KEY = 'rz.tempEnviado';
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = (v) => (v ? Math.round(v).toLocaleString('es-GT') : '');
  const lee = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const pon = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } };
  const UI = Object.assign({ vista: 'dia', todas: false, ab: [] }, lee('tp.env.ui', {}));
  const guardaUI = () => pon('tp.env.ui', UI);
  const datos = () => lee(KEY, null) || { v: 1, dias: {}, cli: {}, cargas: [] };

  /* ---------- claves ---------- */
  /** Clave del pedido contra el código del crudo: MG4 = MG4 / MG4D (en domo), o por alias de Rendimientos. */
  function mismaClave(cl, cod) {
    const a = String(cl).toUpperCase(), b = String(cod).toUpperCase();
    if (a === b || b === a + 'D' || b.replace(/D$/, '') === a) return true;
    const R = window.RZRend; if (!R) return false;
    const fa = R.fila(a), fb = R.fila(b) || R.fila(b.replace(/D$/, ''));
    return !!(fa && fb && fa === fb);
  }
  const clavesTodas = (T) => [...new Set(T.todas().flatMap((t) => t.claves || []))];

  /* ---------- carga del crudo ---------- */
  const fISO = (v) => {
    if (v == null || v === '') return '';
    if (v instanceof Date) return new Date(v.getTime() - v.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
    const m = String(v).match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const m2 = String(v).match(/(\d{4})-(\d{2})-(\d{2})/); return m2 ? m2[0] : '';
  };
  /** Lee un crudo y lo une a lo guardado. Devuelve el resumen de la carga. */
  function cargarLibro(wb, archivo, T) {
    const claves = clavesTodas(T);
    if (!claves.length) throw new Error('No hay temporadas con claves para comparar.');
    const nuevos = {}, cli = {}; let lineas = 0, usadas = 0, cambios = 0;
    wb.SheetNames.forEach((nom) => {
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[nom], { header: 1, raw: true, defval: '' });
      let h = -1; for (let i = 0; i < Math.min(15, aoa.length); i++) { const r = aoa[i].map((x) => String(x).trim().toLowerCase()); if (r.includes('cliente') && r.includes('fecha') && r.includes('codigo qsystems')) { h = i; break; } }
      if (h < 0) return;
      const H = aoa[h].map((x) => String(x).trim().toLowerCase()), ix = (n) => H.indexOf(n);
      const iF = ix('fecha'), iC = ix('cliente'), iN = ix('cliente nombre'), iR = ix('ruta'), iRN = ix('ruta nombre'), iQ = ix('codigo qsystems'), iK = ix('cantidad'), iT = ix('tipo requerimiento');
      for (let i = h + 1; i < aoa.length; i++) {
        const r = aoa[i], c = String(r[iC] ?? '').trim().toUpperCase(), f = fISO(r[iF]); if (!c || !f) continue;
        lineas++;
        if (!nuevos[f]) nuevos[f] = {};
        if (/cambio/i.test(String(r[iT] ?? ''))) { cambios++; continue; }
        const cod = String(r[iQ] ?? '').trim().toUpperCase(); if (!cod || !claves.some((k) => mismaClave(k, cod))) continue;
        const q = +r[iK] || 0; if (!q) continue;
        usadas++;
        const d = nuevos[f][c] || (nuevos[f][c] = {}); d[cod] = (d[cod] || 0) + q;
        cli[c] = { n: String(r[iN] ?? '').trim(), r: +r[iR] || null, rn: String(r[iRN] ?? '').trim() };
      }
    });
    const fechas = Object.keys(nuevos).sort();
    if (!fechas.length) throw new Error('No encontré líneas de crudo (columnas Fecha, Cliente, Codigo Qsystems).');
    const D = datos();
    fechas.forEach((f) => { D.dias[f] = nuevos[f]; });
    Object.assign(D.cli, cli);
    D.cargas = (D.cargas || []).concat([{ archivo, cuando: new Date().toISOString(), desde: fechas[0], hasta: fechas[fechas.length - 1], lineas, usadas }]).slice(-30);
    if (!pon(KEY, D)) throw new Error('No hay espacio para guardar el crudo en este equipo.');
    return { fechas, lineas, usadas, cambios };
  }

  /* ---------- casar tiendas del pedido con clientes ---------- */
  function cadenaMaestro(cad) {
    const n = String(cad || '').toLowerCase();
    if (/bodegona/.test(n)) return 'La Bodegona';
    if (/torre|unisuper|econo/.test(n)) return 'UniSuper';
    if (/walmart|despensa|paiz/.test(n)) return 'Walmart';
    if (/suma/.test(n)) return 'Suma';
    if (/fresh/.test(n)) return 'Super Fresh';
    return null;
  }
  function candidatos(t, D) {
    const C = window.RZClientes, cad = cadenaMaestro(t.cadena);
    let L = C && C.filas().length ? C.filas().map((f) => ({ codigo: String(f.codigo).toUpperCase(), nombre: f.nombre, ruta: f.ruta, rutaNombre: f.rutaNombre, cadena: f.cadena })) : [];
    if (L.length && cad) L = L.filter((f) => f.cadena === cad);
    const ya = new Set(L.map((f) => f.codigo));
    /* Clientes del crudo que no están en el maestro (o el maestro aún no se carga). */
    Object.entries(D.cli || {}).forEach(([c, x]) => {
      if (ya.has(c)) return;
      if (C && C.filas().length && cad) { const cc = C.cadenaDe(c, x.n); if (cc !== cad) return; }
      L.push({ codigo: c, nombre: x.n, ruta: x.r, rutaNombre: x.rn, cadena: '' });
    });
    return L;
  }
  /* Parecido de nombres para casar tiendas: el de Temporadas más números romanos (III = 3),
     "No. 1" igual a sin número, sin "Guatemala", y nombre contenido en el otro ("Itzapa" ⊂ "San Andres Itzapa"). */
  const ROM = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6' };
  function palabras(s, cad, T) {
    return T.claveTienda(s, cad).split(' ').filter(Boolean).map((w) => ROM[w] || w).filter((w) => w !== 'guatemala' && w !== '1');
  }
  function similar(a, b, cad, T) {
    const A = palabras(a, cad, T), B = palabras(b, cad, T);
    if (!A.length || !B.length) return 0;
    const num = (L) => L.filter((w) => /^\d+$/.test(w)).sort().join(',');
    if (num(A) !== num(B)) return 0;
    const sa = new Set(A), sb = new Set(B);
    let c = 0; sa.forEach((w) => { if (sb.has(w)) c++; });
    if (c === sa.size && c === sb.size) return 1;
    if (c && (c === sa.size || c === sb.size)) return 0.8 - 0.05 * (Math.max(sa.size, sb.size) - c);
    return c / Math.max(sa.size, sb.size);
  }
  /** suc → { codigo, nombre, ruta, puntaje, manual }. Uno a uno: gana el par más parecido; si una tienda
      empata con dos clientes, se deja para elegir a mano. */
  function casar(t, D, T) {
    const cands = candidatos(t, D), man = (t.params && t.params.mapaCli) || {};
    const sucs = [...new Set((t.lineas || []).map((l) => l.suc))];
    const out = {}, usados = new Set();
    sucs.forEach((s) => { if (man[s] !== undefined) { const c = cands.find((x) => x.codigo === man[s]) || (man[s] ? { codigo: man[s], nombre: (D.cli[man[s]] || {}).n || '' } : null); out[s] = c ? { ...c, puntaje: 1, manual: true } : { codigo: '', manual: true }; if (man[s]) usados.add(man[s]); } });
    const pares = [];
    const dudosa = new Set();
    sucs.filter((s) => !out[s]).forEach((s) => {
      const ps = cands.map((c) => [similar(s, c.nombre, t.cadena, T), s, c]).filter((x) => x[0] >= 0.6).sort((a, b) => b[0] - a[0]);
      if (ps.length > 1 && ps[0][0] < 1 && ps[0][0] === ps[1][0]) dudosa.add(s);
      pares.push(...ps);
    });
    pares.sort((a, b) => b[0] - a[0]);
    dudosa.forEach((s) => { out[s] = { codigo: '', dudosa: true }; });
    pares.forEach(([p, s, c]) => { if (out[s] || usados.has(c.codigo)) return; out[s] = { ...c, puntaje: p }; usados.add(c.codigo); });
    sucs.forEach((s) => { if (!out[s]) out[s] = { codigo: '' }; });
    return { mapa: out, cands };
  }

  /* ---------- comparación ---------- */
  function comparar(t, T) {
    const D = datos(), fechasCr = Object.keys(D.dias).sort();
    const prs = T.programadasPlanta ? T.programadasPlanta() : (t.programadas || []);
    const claves = UI.todas || !prs.some((c) => (t.claves || []).includes(c)) ? (t.claves || []).slice() : (t.claves || []).filter((c) => prs.includes(c));
    const { mapa, cands } = casar(t, D, T);
    const env = (f, cod) => { const x = (D.dias[f] || {})[cod] || {}, o = {}; Object.entries(x).forEach(([k, q]) => { const c = claves.find((cl) => mismaClave(cl, k)); if (c) o[c] = (o[c] || 0) + q; }); return o; };
    const dias = {};
    (t.lineas || []).forEach((l) => {
      const f = l.entrega; if (!f) return;
      const d = dias[f] || (dias[f] = { fecha: f, conCrudo: !!D.dias[f], filas: [], sinProg: [] });
      const m = mapa[l.suc] || {};
      const fila = d.filas.find((x) => x.suc === l.suc);
      const prog = {}; claves.forEach((c) => { prog[c] = +((l.q || {})[c]) || 0; });
      if (fila) claves.forEach((c) => { fila.prog[c] += prog[c]; });
      else d.filas.push({ suc: l.suc, ruta: l.ruta, codigo: m.codigo || '', cliente: m.nombre || '', rutaSis: m.ruta ? m.ruta + ' ' + (m.rutaNombre || '') : '', prog, env: d.conCrudo && m.codigo ? env(f, m.codigo) : {} });
    });
    /* Envíos de la cadena en días de la temporada sin línea programada para esa tienda. También los
       días con crudo de la semana antes de la primera entrega (envíos adelantados). */
    const codsCad = new Set(cands.map((c) => c.codigo));
    const ents = Object.keys(dias).sort();
    if (ents.length) fechasCr.filter((f) => f >= T.sumar(ents[0], -7) && f <= ents[ents.length - 1] && !dias[f]).forEach((f) => { dias[f] = { fecha: f, conCrudo: true, filas: [], sinProg: [], fuera: true }; });
    Object.values(dias).forEach((d) => {
      if (!d.conCrudo) return;
      const progCods = new Set(d.filas.map((x) => x.codigo).filter(Boolean));
      Object.keys(D.dias[d.fecha] || {}).forEach((c) => {
        if (progCods.has(c) || !codsCad.has(c)) return;
        const e = env(d.fecha, c); if (!claves.some((k) => e[k])) return;
        const x = D.cli[c] || {}; d.sinProg.push({ codigo: c, cliente: x.n || c, rutaSis: x.r ? x.r + ' ' + (x.rn || '') : '', env: e });
      });
    });
    const tot = (arr, k, campo) => arr.reduce((a, x) => a + (+x[campo][k] || 0), 0);
    const lista = Object.values(dias).filter((d) => !d.fuera || d.sinProg.length).sort((a, b) => a.fecha.localeCompare(b.fecha));
    lista.forEach((d) => { d.prog = {}; d.env = {}; claves.forEach((k) => { d.prog[k] = tot(d.filas, k, 'prog'); d.env[k] = tot(d.filas, k, 'env') + tot(d.sinProg, k, 'env'); }); });
    return { claves, dias: lista, mapa, cands, D, desde: fechasCr[0] || null, corte: fechasCr[fechasCr.length - 1] || null };
  }

  /* ---------- pantalla ---------- */
  const difCel = (p, e, hay) => {
    if (!hay) return '<td class="r gr">—</td>';
    const d = e - p; if (!p && !e) return '<td class="r"></td>';
    return `<td class="r" style="font-weight:600;color:${d === 0 ? 'var(--rz-ok)' : d < 0 ? 'var(--rz-crit)' : 'var(--rz-warn)'}">${d === 0 ? '✓' : (d > 0 ? '+' : '') + n0(d) || d}</td>`;
  };
  const trio = (p, e, hay) => `<td class="r">${n0(p)}</td><td class="r">${hay ? n0(e) : '<span class="gr">—</span>'}</td>${difCel(p, e, hay)}`;
  const cab3 = (claves) => claves.map((k) => `<th class="r">${esc(k)} prog.</th><th class="r">enviado</th><th class="r">dif.</th>`).join('');

  function kpis(R) {
    const hay = R.dias.filter((d) => d.conCrudo);
    let p = 0, e = 0, faltan = 0, sinProg = 0;
    hay.forEach((d) => { R.claves.forEach((k) => { p += d.prog[k]; e += d.env[k]; });
      d.filas.forEach((x) => { if (R.claves.some((k) => x.prog[k]) && !R.claves.some((k) => x.env[k])) faltan++; }); sinProg += d.sinProg.length; });
    const pct = p ? Math.round((Math.min(e, p) / p) * 1000) / 10 : null;
    const k = (t, v, cls) => `<div class="kpi"><small>${t}</small><b${cls ? ` style="color:var(--rz-${cls})"` : ''}>${v}</b></div>`;
    return `<div class="kpis">${k('Días comparados', hay.length + ' de ' + R.dias.length)}${k('Programado', n0(p) || '0')}${k('Enviado', n0(e) || '0')}${k('Diferencia', (e - p > 0 ? '+' : '') + (n0(e - p) || '0'), e === p ? 'ok' : e < p ? 'crit' : 'warn')}${k('Cumplimiento', pct == null ? '—' : pct + '%')}${k('Tiendas-día sin envío', faltan, faltan ? 'crit' : '')}${k('Envíos sin programa', sinProg, sinProg ? 'warn' : '')}</div>`;
  }

  function detalleDia(d, R) {
    const filas = d.filas.map((x) => `<tr><td>${esc(x.suc)}</td><td>${x.codigo ? `<span class="mono">${esc(x.codigo)}</span> ${esc(x.cliente)}` : '<span class="pill a">sin cliente</span>'}</td><td>${esc(x.ruta || '')}</td><td>${esc(x.rutaSis)}</td>${R.claves.map((k) => trio(x.prog[k], x.env[k] || 0, d.conCrudo && !!x.codigo)).join('')}</tr>`).join('');
    const extra = d.sinProg.map((x) => `<tr><td class="gr">— no programada —</td><td><span class="mono">${esc(x.codigo)}</span> ${esc(x.cliente)}</td><td></td><td>${esc(x.rutaSis)}</td>${R.claves.map((k) => trio(0, x.env[k] || 0, true)).join('')}</tr>`).join('');
    return `<div class="tbox" style="max-height:420px;margin:6px 0 10px"><table class="tb"><thead><tr><th>Tienda (pedido)</th><th>Cliente CROM</th><th>Vendedor</th><th>Ruta sistema</th>${cab3(R.claves)}</tr></thead><tbody>${filas}${extra}</tbody></table></div>`;
  }

  function vistaDia(R) {
    const rows = R.dias.map((d) => {
      const ok = d.conCrudo && R.claves.every((k) => d.prog[k] === d.env[k]);
      const est = !d.conCrudo ? '<span class="pill">sin crudo</span>' : ok ? '<span class="pill g">cuadra</span>' : '<span class="pill r">no cuadra</span>';
      const ab = UI.ab.includes(d.fecha);
      return `<tr data-envdia="${d.fecha}" style="cursor:pointer"><td><b>${ab ? '▾' : '▸'} ${esc(window.RZTemp.corta(d.fecha))}</b></td><td class="r">${d.filas.length}</td>${R.claves.map((k) => trio(d.prog[k], d.env[k], d.conCrudo)).join('')}<td>${d.fuera ? '<span class="pill a">sin programa ese día</span>' : est}${d.sinProg.length ? ` <span class="pill a">${d.sinProg.length} sin programa</span>` : ''}</td></tr>`
        + (ab ? `<tr><td colspan="${3 + R.claves.length * 3}" style="padding:0 8px;background:var(--s2)">${detalleDia(d, R)}</td></tr>` : '');
    }).join('');
    const tp = {}, te = {}; R.claves.forEach((k) => { tp[k] = 0; te[k] = 0; R.dias.filter((d) => d.conCrudo).forEach((d) => { tp[k] += d.prog[k]; te[k] += d.env[k]; }); });
    return `<div class="tbox" style="max-height:70vh"><table class="tb" data-rz-no><thead><tr><th>Entrega</th><th class="r">Tiendas</th>${cab3(R.claves)}<th>Estado</th></tr></thead><tbody>${rows}
      <tr class="tot"><td>Total días con crudo</td><td></td>${R.claves.map((k) => trio(tp[k], te[k], true)).join('')}<td></td></tr></tbody></table></div>`;
  }

  function vistaTienda(R) {
    const por = {};
    R.dias.filter((d) => d.conCrudo).forEach((d) => {
      d.filas.forEach((x) => { const o = por[x.suc] || (por[x.suc] = { suc: x.suc, codigo: x.codigo, cliente: x.cliente, ruta: x.ruta, rutaSis: x.rutaSis, prog: {}, env: {}, dias: 0, faltan: 0 });
        o.dias++; if (R.claves.some((k) => x.prog[k]) && !R.claves.some((k) => x.env[k])) o.faltan++;
        R.claves.forEach((k) => { o.prog[k] = (o.prog[k] || 0) + x.prog[k]; o.env[k] = (o.env[k] || 0) + (x.env[k] || 0); }); });
      d.sinProg.forEach((x) => { const s = '— ' + x.cliente; const o = por[s] || (por[s] = { suc: '— no programada —', codigo: x.codigo, cliente: x.cliente, ruta: '', rutaSis: x.rutaSis, prog: {}, env: {}, dias: 0, faltan: 0, extra: true });
        o.dias++; R.claves.forEach((k) => { o.prog[k] = o.prog[k] || 0; o.env[k] = (o.env[k] || 0) + (x.env[k] || 0); }); });
    });
    const L = Object.values(por).sort((a, b) => (a.extra ? 1 : 0) - (b.extra ? 1 : 0) || a.suc.localeCompare(b.suc, 'es'));
    if (!L.length) return '<p class="msg">Todavía no hay días de la temporada en los crudos cargados.</p>';
    return `<div class="tbox" style="max-height:70vh"><table class="tb"><thead><tr><th>Tienda (pedido)</th><th>Cliente CROM</th><th>Vendedor</th><th>Ruta sistema</th><th class="r">Días</th><th class="r">Sin envío</th>${cab3(R.claves)}</tr></thead><tbody>
      ${L.map((o) => `<tr><td class="${o.extra ? 'gr' : ''}">${esc(o.suc)}</td><td>${o.codigo ? `<span class="mono">${esc(o.codigo)}</span> ${esc(o.cliente)}` : '<span class="pill a">sin cliente</span>'}</td><td>${esc(o.ruta)}</td><td>${esc(o.rutaSis)}</td><td class="r">${o.dias}</td><td class="r"${o.faltan ? ' style="color:var(--rz-crit);font-weight:600"' : ''}>${o.faltan || ''}</td>${R.claves.map((k) => trio(o.prog[k] || 0, o.env[k] || 0, !!o.codigo)).join('')}</tr>`).join('')}
      </tbody></table></div>`;
  }

  function vistaMapa(R, t) {
    const sucs = Object.keys(R.mapa).sort((a, b) => a.localeCompare(b, 'es'));
    const opts = R.cands.slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
    return `<p class="sub">Cada tienda del pedido de la cadena con su cliente CROM. Se casan solas por nombre dentro de la cadena del maestro de clientes; si alguna quedó mal o sin cliente, corrígela aquí (se guarda en la temporada).</p>
      <div class="tbox" style="max-height:70vh"><table class="tb"><thead><tr><th>Tienda (pedido)</th><th>Cliente CROM</th><th>Ruta sistema</th><th>Cómo</th></tr></thead><tbody>
      ${sucs.map((s) => { const m = R.mapa[s]; return `<tr><td>${esc(s)}</td><td><select data-envmapa="${esc(s)}" style="min-width:320px"><option value="">— sin cliente —</option>${opts.map((c) => `<option value="${esc(c.codigo)}"${c.codigo === m.codigo ? ' selected' : ''}>${esc(c.codigo)} · ${esc(c.nombre)}</option>`).join('')}</select></td><td>${m.ruta ? esc(m.ruta + ' ' + (m.rutaNombre || '')) : ''}</td><td>${m.manual ? '<span class="pill">a mano</span>' : m.codigo ? `<span class="pill ${m.puntaje >= 0.9 ? 'g' : 'a'}">por nombre</span>` : (m.dudosa ? '<span class="pill a">varios parecidos: elige</span>' : '<span class="pill r">sin cliente</span>')}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  }

  let ctx = null;
  function pintar(box, t, c) {
    ctx = c || ctx;
    const T = window.RZTemp;
    if (!t) { box.innerHTML = '<div class="card"><p class="msg">Primero importa una temporada.</p></div>'; return; }
    const R = comparar(t, T), D = R.D;
    const ult = (D.cargas || []).slice().sort((a, b) => (a.hasta || '').localeCompare(b.hasta || '') || (a.cuando || '').localeCompare(b.cuando || '')).slice(-1)[0];
    const sinMaestro = !(window.RZClientes && window.RZClientes.filas().length);
    const sinMapa = Object.values(R.mapa).filter((m) => !m.codigo).length;
    box.innerHTML = `<div class="card">
      <div class="fila" style="margin-bottom:10px">
        <button class="btn" data-enva="cargar">Cargar crudo</button>
        <div class="tabs" style="margin:0">${[['dia', 'Por día'], ['tienda', 'Por tienda'], ['mapa', 'Tiendas ↔ clientes' + (sinMapa ? ' (' + sinMapa + ')' : '')]].map(([v, n]) => `<button data-envv="${v}" aria-selected="${UI.vista === v}">${esc(n)}</button>`).join('')}</div>
        <label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-envtodas${UI.todas ? ' checked' : ''}> Todas las claves</label>
        <button class="btn sec" data-enva="excel"${R.corte ? '' : ' disabled'}>Descargar Excel</button>
        <span class="muted" style="margin-left:auto">${R.corte ? `Crudo del ${esc(T.corta(R.desde))} al ${esc(T.corta(R.corte))}${ult ? ' · último: ' + esc(ult.archivo) : ''}` : 'Sin crudo cargado'}</span>
        <input type="file" id="envArchivo" accept=".xlsx,.xls,.xlsm,.xlsb,.csv" multiple class="oculto">
      </div>
      ${sinMaestro ? '<div class="aviso">El maestro de clientes (Centro › DB › Clientes) no está cargado en este equipo: las tiendas se casan solo con los nombres del crudo.</div>' : ''}
      <p class="sub">El crudo mensual, el semanal del sábado o el PM del día: un crudo nuevo reemplaza los días que trae. La fecha del crudo es la de entrega. Solo cuentan los pedidos "Normal" (no los Cambios). ${UI.todas ? 'Se comparan todas las claves de la temporada: las que no tienen programa propio también traen el pedido normal de la tienda, así que el enviado sale mayor.' : 'Se comparan las claves con programa propio de planta: <b>' + esc(R.claves.join(', ') || '—') + '</b> (MG4D cuenta como MG4).'}</p>
      ${R.corte ? kpis(R) : ''}
      ${UI.vista === 'mapa' ? vistaMapa(R, t) : !R.corte ? '<div class="zona" data-enva="cargar"><b>Carga el crudo de despachos</b><br>Con las mismas columnas del crudo de bodega (Fecha, Cliente, Codigo Qsystems, Cantidad…).</div>' : UI.vista === 'tienda' ? vistaTienda(R) : vistaDia(R)}
    </div>`;
  }

  function excel(t) {
    const T = window.RZTemp, R = comparar(t, T), wb = XLSX.utils.book_new();
    const cab = (pre) => pre.concat(R.claves.flatMap((k) => [k + ' PROG', k + ' ENVIADO', k + ' DIF']));
    const tri = (p, e, hay) => [p || 0, hay ? e || 0 : '', hay ? (e || 0) - (p || 0) : ''];
    const a1 = [cab(['ENTREGA', 'TIENDAS'])].concat(R.dias.map((d) => [d.fecha, d.filas.length].concat(R.claves.flatMap((k) => tri(d.prog[k], d.env[k], d.conCrudo)))));
    const a2 = [cab(['ENTREGA', 'TIENDA PEDIDO', 'CODIGO CROM', 'CLIENTE', 'VENDEDOR', 'RUTA SISTEMA'])];
    R.dias.forEach((d) => {
      d.filas.forEach((x) => a2.push([d.fecha, x.suc, x.codigo, x.cliente, x.ruta, x.rutaSis].concat(R.claves.flatMap((k) => tri(x.prog[k], x.env[k], d.conCrudo && !!x.codigo)))));
      d.sinProg.forEach((x) => a2.push([d.fecha, '— no programada —', x.codigo, x.cliente, '', x.rutaSis].concat(R.claves.flatMap((k) => tri(0, x.env[k], true)))));
    });
    [[a1, 'Por día'], [a2, 'Por tienda y día']].forEach(([a, n]) => { const ws = XLSX.utils.aoa_to_sheet(a); ws['!cols'] = a[0].map((h) => ({ wch: Math.max(10, String(h).length + 2) })); XLSX.utils.book_append_sheet(wb, ws, n); });
    const h = new Date(), p = (n) => String(n).padStart(2, '0');
    XLSX.writeFile(wb, `${h.getFullYear()}_${p(h.getMonth() + 1)}_${p(h.getDate())}_Prog_vs_Enviado_${String(t.nombre).replace(/[^\w]+/g, '_')}.xlsx`);
  }

  /* ---------- eventos ---------- */
  const repintar = () => ctx && ctx.repintar();
  document.addEventListener('click', (e) => {
    const box = e.target.closest('#t-env'); if (!box) return;
    const v = e.target.closest('[data-envv]'); if (v) { UI.vista = v.dataset.envv; guardaUI(); repintar(); return; }
    const d = e.target.closest('[data-envdia]'); if (d) { const f = d.dataset.envdia; UI.ab = UI.ab.includes(f) ? UI.ab.filter((x) => x !== f) : UI.ab.concat(f); guardaUI(); repintar(); return; }
    const a = e.target.closest('[data-enva]'); if (!a) return;
    if (a.dataset.enva === 'cargar') $('#envArchivo').click();
    else if (a.dataset.enva === 'excel') excel(ctx.temp());
  });
  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'envArchivo') {
      const files = [...t.files]; t.value = ''; if (!files.length) return;
      /* Los más viejos primero: el último reemplaza los días que se repitan. */
      files.sort((a, b) => a.lastModified - b.lastModified);
      for (const f of files) {
        try {
          const r = cargarLibro(XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false }), f.name, window.RZTemp);
          ctx.toast(`${f.name}: ${r.fechas.length === 1 ? 'entrega ' + r.fechas[0] : r.fechas.length + ' días (' + r.fechas[0] + ' a ' + r.fechas[r.fechas.length - 1] + ')'} · ${r.usadas.toLocaleString('es-GT')} líneas de claves de temporada.`, 7000);
        } catch (err) { ctx.toast(f.name + ': ' + (err.message || err), 8000); }
      }
      repintar(); return;
    }
    if (t.matches('[data-envtodas]')) { UI.todas = t.checked; guardaUI(); repintar(); return; }
    if (t.dataset.envmapa != null) {
      const x = JSON.parse(JSON.stringify(ctx.temp())); x.params = x.params || {}; x.params.mapaCli = x.params.mapaCli || {};
      x.params.mapaCli[t.dataset.envmapa] = t.value; ctx.guardar(x); repintar();
    }
  });

  window.TempEnviado = { pintar, comparar, cargarLibro, mismaClave, KEY };
})();
