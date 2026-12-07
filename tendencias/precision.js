/* Tendencias › Precisión.
   Qué tan bien le atina el cálculo de producción, por clave:
   - Venta: el promedio del mismo día de la semana de las 4 semanas anteriores (como PROM_VD, se
     renueva cada sábado) contra lo que se vendió (historial RZVentas, códigos juntados en su clave
     con el mapa que publica Control Producción).
   - Cálculo: el teórico de mañana que dejó Control Producción al guardar el día contra el conteo
     real del día siguiente ('rz.prodHist').
   - Colchón sugerido: los días de venta que cubren lo que se vendió de más en 2 días (mañana +
     siguiente) en el nivel de servicio elegido, con tope de días. */
(function () {
  'use strict';
  const V = window.RZVentas;
  const DIA = 86400000;
  const p2 = (n) => String(n).padStart(2, '0');
  const aD = (f) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const aF = (d) => d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
  const sumar = (f, n) => aF(new Date(aD(f).getTime() + n * DIA));
  const dow = (f) => aD(f).getUTCDay();
  const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const lee = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const pct = (a, d) => { const q = Math.round(a * 100); return q.toLocaleString('es-GT') + ' %'; };
  const sg = (a) => { const q = Math.round(a * 100); return (q > 0 ? '+' : '') + q + ' %'; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = (v) => Math.round(v || 0).toLocaleString('es-GT');
  const n1 = (v) => (Math.round((v || 0) * 10) / 10).toLocaleString('es-GT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const cuantil = (a, q) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };

  const cfg = () => Object.assign({ servicio: 0.9, tope: 6 }, lee('td.precision', {}));
  const ponCfg = (o) => { try { localStorage.setItem('td.precision', JSON.stringify(Object.assign(cfg(), o))); } catch (_) {} };

  /* Venta por clave y día con los códigos del mapa de Producción. */
  async function ventaPorClave(desde, hasta, mapa) {
    const dias = await V.dias(desde, hasta), out = {};
    Object.entries(dias).forEach(([f, ar]) => {
      const m = out[f] = {};
      Object.values(ar || {}).forEach((x) => Object.entries(x || {}).forEach(([cod, v]) => { const c = mapa[cod]; if (c) m[c] = (m[c] || 0) + (+(v && v[0]) || 0); }));
    });
    return out;
  }
  /* Pronóstico del día f: promedio del mismo día de la semana en las 4 semanas (sábado a viernes) que
     terminan el viernes anterior a la semana de f, sólo días con venta, como PROM_VD. */
  function pronostico(venta, c, f) {
    const sab = sumar(f, -((dow(f) + 1) % 7)), fin = sumar(sab, -1);
    let s = 0, n = 0;
    for (let k = 0; k < 4; k++) { const g = sumar(fin, -(((dow(fin) - dow(f)) + 7) % 7) - 7 * k); const v = (venta[g] || {})[c] || 0; if (v > 0) { s += v; n++; } }
    return n ? s / n : 0;
  }

  async function calcular() {
    const H = lee('rz.prodHist', null);
    if (!H || !H.mapa || !Object.keys(H.mapa).length) return { error: 'Abre Control Producción una vez en esta laptop para que pase sus claves y sus días guardados.' };
    const h = hoy(), desde = sumar(h, -7 * 58), hasta = sumar(h, -1);
    const venta = await ventaPorClave(desde, hasta, H.mapa);
    const fechas = Object.keys(venta).sort();
    if (!fechas.length) return { error: 'No hay historial de ventas.' };
    const ultima = fechas[fechas.length - 1];
    const lim = { s4: sumar(ultima, -27), s12: sumar(ultima, -83), s52: sumar(ultima, -363) };
    const C = cfg(), claves = Object.keys(H.claves || {}).filter((c) => H.claves[c].activo !== false);
    const filas = claves.map((c) => {
      const r = { clave: c, nombre: H.claves[c].nombre, colchon: +H.claves[c].colchon || 0, w: {}, dow: {} };
      ['s4', 's12', 's52'].forEach((k) => { r.w[k] = { ae: 0, e: 0, s: 0 }; });
      const err2 = [], dws = {};
      let sumV = 0, nV = 0;
      fechas.forEach((f, i) => {
        if (f < lim.s52 || dow(f) === 0) return;
        const a = (venta[f] || {})[c] || 0, p = pronostico(venta, c, f);
        if (!a && !p) return;
        ['s4', 's12', 's52'].forEach((k) => { if (f >= lim[k]) { r.w[k].ae += Math.abs(p - a); r.w[k].e += p - a; r.w[k].s += a; } });
        if (f >= lim.s12) { const d = dws[dow(f)] || (dws[dow(f)] = { e: 0, s: 0 }); d.e += p - a; d.s += a; sumV += a; nV++; }
        // 2 días: este y el siguiente con venta
        let g = sumar(f, 1); if (dow(g) === 0) g = sumar(g, 1);
        if (f >= lim.s12 && venta[g]) { const a2 = (venta[g][c] || 0), p2v = pronostico(venta, c, g); err2.push((a + a2) - (p + p2v)); }
        void i;
      });
      ['s4', 's12', 's52'].forEach((k) => { const w = r.w[k]; w.wape = w.s ? w.ae / w.s : null; w.sesgo = w.s ? w.e / w.s : null; });
      r.prom = nV ? sumV / nV : 0;
      Object.entries(dws).forEach(([d, x]) => { r.dow[d] = x.s ? x.e / x.s : null; });
      // Peor día de la semana: el de mayor sesgo (en valor absoluto) con al menos 5 % .
      const pd = Object.entries(r.dow).filter(([, v]) => v != null).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
      r.peorDia = pd && Math.abs(pd[1]) >= 0.05 ? { d: +pd[0], v: pd[1] } : null;
      // Colchón sugerido (días): lo vendido de más en 2 días en el nivel de servicio, entre la venta diaria.
      const q = Math.max(0, cuantil(err2, C.servicio));
      r.colchonVenta = r.prom > 0 ? Math.min(C.tope, Math.ceil((q / r.prom) * 2) / 2) : null;
      return r;
    }).filter((r) => r.w.s52.s > 0);

    /* Cálculo: teórico de mañana contra el conteo real del día siguiente (días guardados en Producción). */
    const dias = H.dias || {}, fs = Object.keys(dias).sort();
    const calc = {};
    fs.forEach((f) => {
      let g = sumar(f, 1); if (!dias[g]) g = sumar(f, 2);
      const m = dias[f], m2 = dias[g]; if (!m2) return;
      Object.entries(m).forEach(([c, v]) => {
        const tMan = v[4], prom = v[0], real = (m2[c] || [])[5];
        if (tMan == null || real == null || !(prom > 0)) return;
        const x = calc[c] || (calc[c] = { n: 0, n4: 0, ae4: 0, ceros4: 0, cierre4: 0, ae: 0, ceros: 0, cierre: 0, sP: 0, falta: [] });
        const e = real - tMan;
        if (g >= sumar(ultimaGuardada(fs), -83)) x.falta.push((tMan - real) / prom);
        x.n++; x.ae += Math.abs(e) / prom; x.cierre += real / prom; if (real <= 0) x.ceros++;
        if (g >= sumar(ultimaGuardada(fs), -27)) { x.n4++; x.ae4 += Math.abs(e) / prom; x.cierre4 += real / prom; if (real <= 0) x.ceros4++; }
      });
    });
    filas.forEach((r) => {
      const x = calc[r.clave];
      r.calc = x && x.n ? { n: x.n, errDias: x.ae / x.n, ceros: x.ceros / x.n, cierreDias: x.cierre / x.n, n4: x.n4, ceros4: x.n4 ? x.ceros4 / x.n4 : null, cierre4: x.n4 ? x.cierre4 / x.n4 : null, err4: x.n4 ? x.ae4 / x.n4 : null } : null;
      /* Con 20 días guardados o más, el colchón sale de lo que de verdad faltó contra el teórico (trae la
         venta, la producción real y el conteo); si no, de la venta sola. */
      if (x && x.falta.length >= 20) { r.colchonSug = Math.min(C.tope, Math.max(0, Math.ceil(cuantil(x.falta, C.servicio) * 2) / 2)); r.fuente = 'conteo'; }
      else { r.colchonSug = r.colchonVenta; r.fuente = 'venta'; }
      r.accion = r.colchonSug == null || !r.prom ? '' : r.colchonSug > r.colchon + 0.25 ? 'subir' : r.colchonSug < r.colchon - 0.25 ? 'bajar' : 'ok';
    });

    // KPI generales (ponderados por venta).
    const tot = (k, f) => filas.reduce((a, r) => a + f(r.w[k]), 0);
    const kpi = {
      wape4: tot('s4', (w) => w.ae) / (tot('s4', (w) => w.s) || 1), wape12: tot('s12', (w) => w.ae) / (tot('s12', (w) => w.s) || 1),
      sesgo4: tot('s4', (w) => w.e) / (tot('s4', (w) => w.s) || 1),
      subir: filas.filter((r) => r.accion === 'subir').length, bajar: filas.filter((r) => r.accion === 'bajar').length,
    };
    const cc = filas.filter((r) => r.calc && r.calc.n4), pesos = cc.reduce((a, r) => a + r.prom, 0) || 1;
    kpi.ceros4 = cc.length ? cc.reduce((a, r) => a + r.calc.ceros4 * r.prom, 0) / pesos : null;
    kpi.cierre4 = cc.length ? cc.reduce((a, r) => a + r.calc.cierre4 * r.prom, 0) / pesos : null;
    kpi.err4 = cc.length ? cc.reduce((a, r) => a + r.calc.err4 * r.prom, 0) / pesos : null;
    kpi.diasCalc = fs.length;
    return { filas: filas.sort((a, b) => b.prom - a.prom), kpi, ultima, H };
  }
  const ultimaGuardada = (fs) => fs[fs.length - 1] || hoy();

  /* ---------- pantalla ---------- */
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  let ultimo = null, cargando = false;
  async function pintar(el, forzar) {
    if (!el) return;
    if (!ultimo || forzar) {
      if (cargando) return; cargando = true;
      el.innerHTML = '<div class="card"><p class="muted">Calculando la precisión con el historial…</p></div>';
      try { ultimo = await calcular(); } catch (e) { ultimo = { error: e.message || String(e) }; }
      cargando = false;
    }
    const R = ultimo, C = cfg();
    if (R.error) { el.innerHTML = `<div class="card"><p class="muted">${esc(R.error)}</p></div>`; return; }
    const K = R.kpi, F = R.filas;
    const tarjeta = (t, v, sub, cl) => `<div class="kpi pk"><small>${t}</small><b class="${cl || ''}">${v}</b><span class="mini-n">${sub}</span></div>`;
    const tend = K.wape4 <= K.wape12 - 0.01 ? 'mejor que las 12 semanas (' + pct(K.wape12) + ')' : K.wape4 >= K.wape12 + 0.01 ? 'peor que las 12 semanas (' + pct(K.wape12) + ')' : 'igual que las 12 semanas';
    const revisar = F.filter((r) => r.accion === 'subir' || r.accion === 'bajar' || (r.calc && r.calc.ceros4 > 0.15) || r.peorDia).slice(0, 10);
    el.innerHTML = `
      <div class="kpis pks">
        ${tarjeta('Error de la venta · 4 semanas', pct(K.wape4), tend, K.wape4 > 0.3 ? 'warn' : '')}
        ${tarjeta('Sesgo del promedio', sg(K.sesgo4), K.sesgo4 > 0.03 ? 'el promedio se pasa' : K.sesgo4 < -0.03 ? 'el promedio se queda corto' : 'sin sesgo', Math.abs(K.sesgo4) > 0.05 ? 'warn' : '')}
        ${tarjeta('Días en cero al cierre', K.ceros4 == null ? '—' : pct(K.ceros4), 'clave-días sin producto, 4 semanas', K.ceros4 > 0.1 ? 'neg' : '')}
        ${tarjeta('Inventario al cierre', K.cierre4 == null ? '—' : n1(K.cierre4) + ' d', 'días de venta que quedan, 4 semanas', K.cierre4 > C.tope ? 'warn' : '')}
        ${tarjeta('Error del teórico', K.err4 == null ? '—' : n1(K.err4) + ' d', 'conteo real contra lo calculado, en días de venta', K.err4 > 1 ? 'warn' : '')}
        ${tarjeta('Colchón a revisar', (K.subir + K.bajar) + ' claves', K.subir + ' subir · ' + K.bajar + ' bajar', K.subir ? 'warn' : '')}
      </div>
      <div class="card">
        <div class="evhead"><h2>Para decidir</h2>
          <div class="fila"><label class="campo" style="flex-direction:row;align-items:center;gap:6px">Cubrir<select id="pServ">${[0.8, 0.85, 0.9, 0.95].map((v) => `<option value="${v}"${v === C.servicio ? ' selected' : ''}>${Math.round(v * 100)} de cada 100 días</option>`).join('')}</select></label>
          <label class="campo" style="flex-direction:row;align-items:center;gap:6px">Colchón máximo<select id="pTope">${[3, 4, 5, 6, 7].map((v) => `<option value="${v}"${v === C.tope ? ' selected' : ''}>${v} días</option>`).join('')}</select></label>
          <button class="btn sec mini" id="pRe">Recalcular</button></div></div>
        ${revisar.length ? `<ul class="plist">${revisar.map((r) => {
          const t = [];
          if (r.accion === 'subir') t.push(`subir el colchón de ${n1(r.colchon)} a <b>${n1(r.colchonSug)} días</b>`);
          if (r.accion === 'bajar') t.push(`bajar el colchón de ${n1(r.colchon)} a <b>${n1(r.colchonSug)} días</b>`);
          if (r.calc && r.calc.ceros4 > 0.15) t.push(`quedó en cero ${pct(r.calc.ceros4)} de los cierres`);
          if (r.peorDia) t.push(`el ${DIAS[r.peorDia.d]} el promedio ${r.peorDia.v > 0 ? 'se pasa' : 'se queda corto'} ${sg(r.peorDia.v).replace('+', '').replace('-', '')}`);
          return `<li><b>${esc(r.clave)}</b> <span class="muted">${esc(r.nombre)}</span>: ${t.join(' · ')}</li>`;
        }).join('')}</ul>` : '<p class="muted">Ninguna clave pide cambios.</p>'}
        <p class="msg">Colchón sugerido: los días de venta que hubieran evitado quedarse corto en ${Math.round(C.servicio * 100)} de cada 100 días de las últimas 12 semanas, nunca más de ${C.tope} días. Con 20 días guardados o más se mide con el conteo real contra el teórico (incluye venta, producción y conteo); si no, con la venta de 2 días contra el promedio. El colchón actual es el de Control Producción › Parámetros.</p>
      </div>
      <div class="card"><h2>Por clave</h2>
        <div class="tbox"><table class="tb"><thead><tr><th>Clave</th><th class="r">Venta/día</th><th class="r">Error 4 sem</th><th class="r">12 sem</th><th class="r">52 sem</th><th class="r">Sesgo 12 sem</th><th>Día que más falla</th><th class="r">Ceros al cierre</th><th class="r">Cierre (días)</th><th class="r">Error teórico</th><th class="r">Colchón actual</th><th class="r">Sugerido</th><th></th></tr></thead><tbody>
        ${F.map((r) => `<tr><td><b>${esc(r.clave)}</b> <span class="muted">${esc(r.nombre)}</span></td><td class="r">${n0(r.prom)}</td>
          <td class="r ${r.w.s4.wape > 0.35 ? 'warn' : ''}">${r.w.s4.wape == null ? '—' : pct(r.w.s4.wape)}</td><td class="r">${r.w.s12.wape == null ? '—' : pct(r.w.s12.wape)}</td><td class="r muted">${r.w.s52.wape == null ? '—' : pct(r.w.s52.wape)}</td>
          <td class="r ${Math.abs(r.w.s12.sesgo || 0) > 0.05 ? 'warn' : ''}">${r.w.s12.sesgo == null ? '—' : sg(r.w.s12.sesgo)}</td>
          <td>${r.peorDia ? DIAS[r.peorDia.d] + ' ' + sg(r.peorDia.v) : '<span class="muted">—</span>'}</td>
          <td class="r ${r.calc && r.calc.ceros4 > 0.15 ? 'neg' : ''}">${r.calc && r.calc.ceros4 != null ? pct(r.calc.ceros4) : '—'}</td>
          <td class="r">${r.calc && r.calc.cierre4 != null ? n1(r.calc.cierre4) : '—'}</td>
          <td class="r">${r.calc && r.calc.err4 != null ? n1(r.calc.err4) + ' d' : '—'}</td>
          <td class="r">${n1(r.colchon)}</td><td class="r b" title="${r.fuente === 'conteo' ? 'Con lo que faltó contra el teórico en los días guardados' : 'Con la venta (todavía no hay 20 días guardados)'}">${r.colchonSug == null ? '—' : n1(r.colchonSug)}${r.fuente === 'conteo' ? '' : '<span class="mini-n">por venta</span>'}</td>
          <td>${r.accion === 'subir' ? '<span class="pill a">subir</span>' : r.accion === 'bajar' ? '<span class="pill">bajar</span>' : ''}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="msg">Error = cuánto se aleja el promedio de 4 semanas de lo vendido cada día (sobre lo vendido). Sesgo positivo: el promedio se pasa; negativo: se queda corto. Ceros, cierre y error del teórico salen de los días guardados en Control Producción (${R.kpi.diasCalc} días): el teórico de mañana contra el conteo real del día siguiente. Venta hasta el ${esc(R.ultima.split('-').reverse().join('/'))}.</p>
      </div>`;
    el.querySelector('#pServ').onchange = (e) => { ponCfg({ servicio: +e.target.value }); pintar(el, true); };
    el.querySelector('#pTope').onchange = (e) => { ponCfg({ tope: +e.target.value }); pintar(el, true); };
    el.querySelector('#pRe').onclick = () => pintar(el, true);
  }

  window.Precision = { pintar, calcular };
})();
