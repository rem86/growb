// Defensa y desplazamiento (docs/ejercicios/defensa.md): cámara de frente, jugador parado, baja a la posición
// y se desliza de costado sobre una línea. Todo se compara con el propio cuerpo, medido en el mismo video:
// la altura de la cadera de pie y el ancho de hombros del segundo inicial parado. Funciones puras.
import { PUNTOS } from './constantes.js';
import { acotar, mediana, redondear } from './geometria.js';
import { calcularConfianza } from './metricas.js';

const COMO_FILMAR = 'Filmá de frente, con el celular fijo a unos 4,5 m y a la altura de la cintura: que el jugador empiece parado un segundo, baje a la posición y se deslice de costado sobre la línea de tiro libre.';
const [CI, CD, HI, HD, TI, TD, MI, MD, RI, RD] = [23, 24, 11, 12, 27, 28, 15, 16, 25, 26];

// Umbrales de la ficha (eventos) y heurísticas propias, marcadas.
const EMPIEZA_A_BAJAR = 0.03; // de la altura de pie
const QUIETO_ALTURA = 0.02; // de la altura de pie, durante 0,2 s
const MUEVE = 0.5; // anchos de hombros por segundo
const CRUCE = 0.15; // anchos de hombros con el orden de los tobillos invertido
const CRUCE_DURA = 0.1; // segundos (3 cuadros a 30 por segundo)
const BORDE_TRAMO = 0.2; // segundos que se descartan al principio y al final de cada tramo
const PARADO_MINIMO = 0.4; // segundos de parado para usarlo de referencia [heurística]
const CAMBIO_ESCALA = 0.1; // del tamaño del cuerpo entre tramos
const SUAVE = 0.15; // segundos de la ventana para suavizar [heurística]
const PIES_VISTOS = 0.5; // parte de los cuadros con los dos tobillos a la vista [heurística]
const POSICION_MINIMA = 0.5; // segundos quieto en la posición para medirla [heurística]
const DESPLAZAMIENTO_MINIMO = 1; // segundos de desplazamiento para medirlo [heurística]
const PARADO_QUIETO = 0.5; // anchos de hombros que puede moverse la cadera estando parado [heurística]

const medio = (a, b) => (a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null);
const percentil = (v, q) => { const o = [...v].sort((a, b) => a - b); return o.length ? o[Math.min(o.length - 1, Math.max(0, Math.round(q * (o.length - 1))))] : null; };

function ayudas(s) {
  const p = (n, i) => s.punto(n, i) ?? s.amplia.punto(n, i);
  const cadera = (i) => medio(p(CI, i), p(CD, i));
  const hombros = (i) => medio(p(HI, i), p(HD, i));
  const tobilloBajo = (i) => { const ys = [p(TI, i), p(TD, i)].filter(Boolean).map((q) => q.y); return ys.length ? Math.max(...ys) : null; };
  const altura = (i) => { const c = cadera(i), t = tobilloBajo(i); return c && t !== null ? t - c.y : null; };
  const anchoHombros = (i) => { const [a, b] = [p(HI, i), p(HD, i)]; return a && b ? Math.abs(a.x - b.x) : null; };
  const anchoTobillos = (i) => { const [a, b] = [p(TI, i), p(TD, i)]; return a && b ? Math.abs(a.x - b.x) : null; };
  const tronco = (i) => { const [c, h] = [cadera(i), hombros(i)]; return c && h ? Math.hypot(h.x - c.x, h.y - c.y) : null; };
  const pierna = (i) => {
    const largo = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null);
    const v = [[CI, RI, TI], [CD, RD, TD]].map(([c, r, t]) => { const [m, n] = [largo(p(c, i), p(r, i)), largo(p(r, i), p(t, i))]; return m !== null && n !== null ? m + n : null; }).filter((x) => x !== null);
    return v.length ? Math.max(...v) : null;
  };
  return { p, cadera, hombros, altura, anchoHombros, anchoTobillos, tronco, pierna };
}

// Mediana móvil de una serie (con nulos).
function suavizar(s, serie) {
  const k = Math.max(1, Math.round(SUAVE / s.intervalo / 2));
  return serie.map((_, i) => mediana(serie.slice(Math.max(0, i - k), i + k + 1).filter((x) => x !== null)));
}

// → {parado, posicion, tramos:[{desde,hasta,signo,pico}], cambios:[{desde,hasta,cero}], ref, motivo?}
export function eventosDefensa(s) {
  if (!s.t.length || s.t.length < 10) return { motivo: `El video es muy corto o no se ve al jugador. ${COMO_FILMAR}` };
  const a = ayudas(s);
  const n = s.t.length;
  const altura = suavizar(s, s.t.map((_, i) => a.altura(i)));
  const x = suavizar(s, s.t.map((_, i) => a.cadera(i)?.x ?? null));
  if (altura.filter((v) => v !== null).length < 0.5 * n) return { motivo: `No se ven bien la cadera y los pies. ${COMO_FILMAR}` };

  // Parado: el comienzo, antes de que la cadera empiece a bajar.
  const inicio = altura.slice(0, Math.max(3, Math.round(0.3 / s.intervalo))).filter((v) => v !== null);
  const alturaInicial = mediana(inicio);
  let baja = null;
  for (let i = 0; i < n && alturaInicial; i += 1) {
    if (altura[i] !== null && altura[i] < alturaInicial * (1 - EMPIEZA_A_BAJAR)) { baja = i; break; }
  }
  let hayParado = baja !== null && s.t[baja] - s.t[0] >= PARADO_MINIMO;
  let enParado = hayParado ? [...Array(baja).keys()] : [];
  const anchosParado = enParado.map(a.anchoHombros).filter((v) => v !== null);
  // Parado es quieto: si la cadera se corre de costado, no es la referencia de pie.
  if (hayParado) {
    const xs = enParado.map((i) => x[i]).filter((q) => q !== null);
    if (!anchosParado.length || Math.max(...xs) - Math.min(...xs) > PARADO_QUIETO * mediana(anchosParado)) { hayParado = false; enParado = []; }
  }

  // Referencias del cuerpo. Sin parado: la altura de pie se estima con el largo de la pierna.
  let ref;
  if (hayParado && anchosParado.length) {
    ref = { alturaPie: mediana(enParado.map((i) => altura[i]).filter((v) => v !== null)), anchoHombros: mediana(anchosParado), tronco: mediana(enParado.map(a.tronco).filter((v) => v !== null)), estimada: false };
  } else {
    const piernas = s.t.map((_, i) => a.pierna(i)).filter((v) => v !== null);
    ref = { alturaPie: percentil(piernas, 0.95), anchoHombros: mediana(s.t.map((_, i) => a.anchoHombros(i)).filter((v) => v !== null)), tronco: null, estimada: true };
  }
  if (!ref.alturaPie || !ref.anchoHombros) return { motivo: `No se distingue el cuerpo del jugador. ${COMO_FILMAR}` };

  // Velocidad lateral de la cadera, en anchos de hombros por segundo.
  const v = x.map((_, i) => {
    const [i0, i1] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
    return x[i0] !== null && x[i1] !== null && i1 > i0 ? (x[i1] - x[i0]) / (s.t[i1] - s.t[i0]) / ref.anchoHombros : null;
  });
  const vs = suavizar(s, v);
  const sostenido = (i, dura) => { let k = i; while (k < n && vs[k] !== null && Math.abs(vs[k]) > MUEVE && Math.sign(vs[k]) === Math.sign(vs[i])) k += 1; return s.t[Math.min(k, n - 1)] - s.t[i] >= dura; };
  const desde = hayParado ? baja : 0;
  let arranque = null;
  for (let i = desde; i < n; i += 1) if (vs[i] !== null && Math.abs(vs[i]) > MUEVE && sostenido(i, 0.2)) { arranque = i; break; }
  if (arranque === null) return { motivo: `No se distingue el desplazamiento de costado. ${COMO_FILMAR}`, ref, hayParado };
  let final = arranque;
  for (let i = arranque; i < n; i += 1) if (vs[i] !== null && Math.abs(vs[i]) > MUEVE) final = i;

  // Tramos: de un lado al otro, con el mismo signo de velocidad. Entre dos tramos, un cambio de dirección.
  const tramos = [];
  let i = arranque;
  while (i <= final) {
    const signo = Math.sign(vs[i] ?? 0) || 1;
    let j = i;
    while (j + 1 <= final && (vs[j + 1] === null || Math.sign(vs[j + 1]) === signo || Math.abs(vs[j + 1]) < 0.05)) j += 1;
    const pico = Math.max(...vs.slice(i, j + 1).filter((q) => q !== null).map((q) => Math.abs(q)));
    if (s.t[j] - s.t[i] >= 0.25 && pico > MUEVE) tramos.push({ desde: i, hasta: j, signo, pico });
    i = j + 1;
  }
  if (!tramos.length) return { motivo: `No se distingue el desplazamiento de costado. ${COMO_FILMAR}`, ref, hayParado };
  const cambios = [];
  for (let k = 0; k + 1 < tramos.length; k += 1) {
    const [A, B] = [tramos[k], tramos[k + 1]];
    if (A.signo === B.signo) continue;
    let ini = A.hasta, fin = B.desde, cero = A.hasta;
    while (ini > A.desde && vs[ini] !== null && Math.abs(vs[ini]) < A.pico / 2) ini -= 1;
    while (ini < A.hasta && vs[ini] !== null && Math.abs(vs[ini]) >= A.pico / 2) ini += 1;
    while (fin < B.hasta && (vs[fin] === null || Math.abs(vs[fin]) < B.pico / 2)) fin += 1;
    let menor = Infinity;
    for (let q = ini; q <= fin; q += 1) if (vs[q] !== null && Math.abs(vs[q]) < menor) { menor = Math.abs(vs[q]); cero = q; }
    cambios.push({ desde: Math.min(ini, cero), hasta: Math.max(fin, cero), cero });
  }
  // Posición: desde que deja de bajar hasta antes del arranque.
  let quieta = desde;
  for (let q = desde; q < arranque; q += 1) {
    const ventana = [];
    for (let r = q; r < arranque && s.t[r] - s.t[q] <= 0.2; r += 1) if (altura[r] !== null) ventana.push(altura[r]);
    if (ventana.length >= 2 && Math.max(...ventana) - Math.min(...ventana) < QUIETO_ALTURA * ref.alturaPie) { quieta = q; break; }
  }
  return {
    ref, hayParado, parado: hayParado ? { desde: 0, hasta: baja - 1 } : null,
    posicion: arranque - 1 >= quieta ? { desde: quieta, hasta: arranque - 1 } : null,
    tramos, cambios, velocidad: vs, altura,
  };
}

const bajada = (alt, ref) => (alt === null ? null : 100 * (1 - alt / ref.alturaPie));
const dentroDeTramo = (s, t, i) => s.t[i] >= s.t[t.desde] + BORDE_TRAMO && s.t[i] <= s.t[t.hasta] - BORDE_TRAMO;
const indicesDe = (s, t) => { const v = []; for (let i = t.desde; i <= t.hasta; i += 1) if (dentroDeTramo(s, t, i)) v.push(i); return v.length >= 3 ? v : Array.from({ length: t.hasta - t.desde + 1 }, (_, k) => t.desde + k); };
// Último segundo de la posición.
function ventanaPosicion(s, e) {
  if (!e.posicion || s.t[e.posicion.hasta] - s.t[e.posicion.desde] < POSICION_MINIMA) return null;
  const v = [];
  for (let i = e.posicion.hasta; i >= e.posicion.desde && s.t[e.posicion.hasta] - s.t[i] <= 1; i -= 1) v.unshift(i);
  return v.length ? v : null;
}
// ¿Cambió el tamaño del cuerpo entre tramos? Entonces las alturas se estiman.
function cambioDeEscala(s, a, e) {
  const tam = e.tramos.map((t) => mediana(indicesDe(s, t).map(a.anchoHombros).filter((q) => q !== null))).filter((q) => q);
  return tam.length > 1 && (Math.max(...tam) - Math.min(...tam)) / Math.min(...tam) > CAMBIO_ESCALA;
}
// Resumen de las repeticiones según la ficha: el peor tramo respecto del rango.
function peor(valores, bajoEsMalo) {
  const v = valores.filter((x) => x && x.valor !== null);
  if (!v.length) return null;
  return v.reduce((m, x) => (bajoEsMalo ? (x.valor < m.valor ? x : m) : (x.valor > m.valor ? x : m)));
}

const MEDIDORES = {
  bajada_cadera({ s, e, a }) {
    const w = ventanaPosicion(s, e);
    if (!w) return { motivo: `No se ve al jugador quieto en la posición antes de moverse. ${COMO_FILMAR}` };
    const vals = w.map((i) => bajada(e.altura[i], e.ref)).filter((q) => q !== null);
    if (!vals.length) return null;
    const k = w[Math.floor(w.length / 2)];
    return { valor: redondear(mediana(vals), 0), indice: k, desde: w[0], hasta: w.at(-1), indices: [CI, CD, TI, TD], estimado: e.ref.estimada, geometria: null };
  },
  ancho_base({ s, e, a }) {
    const w = ventanaPosicion(s, e);
    if (!w) return { motivo: `No se ve al jugador quieto en la posición antes de moverse. ${COMO_FILMAR}` };
    const vals = w.map(a.anchoTobillos).filter((q) => q !== null).map((q) => q / e.ref.anchoHombros);
    if (!vals.length) return null;
    return { valor: redondear(mediana(vals), 2), indice: w[Math.floor(w.length / 2)], desde: w[0], hasta: w.at(-1), indices: [TI, TD, HI, HD], estimado: e.ref.estimada, geometria: null };
  },
  tronco_adelante({ s, e, a }) {
    if (!e.hayParado || !e.ref.tronco) return { motivo: `Para estimar la inclinación hacia adelante hace falta ver al jugador parado al principio. ${COMO_FILMAR}` };
    const w = ventanaPosicion(s, e);
    if (!w) return { motivo: `No se ve al jugador quieto en la posición antes de moverse. ${COMO_FILMAR}` };
    const vals = w.map(a.tronco).filter((q) => q !== null).map((q) => Math.acos(acotar(q / e.ref.tronco, 0, 1)) * 180 / Math.PI);
    if (!vals.length) return null;
    // Es una aproximación por el acortamiento del tronco: siempre estimada.
    return { valor: redondear(mediana(vals), 0), indice: w[Math.floor(w.length / 2)], desde: w[0], hasta: w.at(-1), indices: [HI, HD, CI, CD], estimado: true, geometria: null };
  },
  cadera_baja_desplazamiento({ s, e, a }) {
    const r = peor(e.tramos.map((t) => { const ix = indicesDe(s, t); const vals = ix.map((i) => bajada(e.altura[i], e.ref)).filter((q) => q !== null); return vals.length ? { valor: mediana(vals), indice: ix[Math.floor(ix.length / 2)], t } : null; }), true);
    if (!r) return null;
    return { valor: redondear(r.valor, 0), indice: r.indice, desde: r.t.desde, hasta: r.t.hasta, indices: [CI, CD, TI, TD], estimado: e.ref.estimada || cambioDeEscala(s, a, e), geometria: null };
  },
  tronco_lateral({ s, e, a }) {
    const r = peor(e.tramos.map((t) => {
      const ix = indicesDe(s, t);
      const vals = ix.map((i) => { const [c, h] = [a.cadera(i), a.hombros(i)]; return c && h ? { v: Math.abs(Math.atan2(h.x - c.x, c.y - h.y)) * 180 / Math.PI, i } : null; }).filter(Boolean);
      if (!vals.length) return null;
      const p90 = percentil(vals.map((q) => q.v), 0.9);
      const k = vals.reduce((m, q) => (Math.abs(q.v - p90) < Math.abs(m.v - p90) ? q : m)).i;
      return { valor: p90, indice: k, t };
    }), false);
    if (!r) return null;
    return { valor: redondear(r.valor, 0), indice: r.indice, desde: r.t.desde, hasta: r.t.hasta, indices: [HI, HD, CI, CD], estimado: false, geometria: null };
  },
  pies_sin_cruzar({ s, e, a }) {
    // Orden de referencia: el de la posición (o el primer cuadro con los dos tobillos).
    const orden = (i) => { const [l, r] = [a.p(TI, i), a.p(TD, i)]; return l && r ? (l.x - r.x) / e.ref.anchoHombros : null; };
    const w = ventanaPosicion(s, e) ?? [e.tramos[0].desde];
    const base = Math.sign(mediana(w.map(orden).filter((q) => q !== null)) ?? 0);
    if (!base) return { motivo: `No se distinguen bien los dos pies. ${COMO_FILMAR}` };
    const [ini, fin] = [e.tramos[0].desde, e.tramos.at(-1).hasta];
    let cruces = 0, primero = null, desdeCruce = null;
    for (let i = ini; i <= fin; i += 1) {
      const o = orden(i);
      const invertido = o !== null && Math.sign(o) === -base && Math.abs(o) >= CRUCE;
      if (invertido && desdeCruce === null) desdeCruce = i;
      if (!invertido && desdeCruce !== null) {
        if (s.t[i - 1] - s.t[desdeCruce] >= CRUCE_DURA - 1e-6) { cruces += 1; primero ??= desdeCruce; }
        desdeCruce = null;
      }
    }
    if (desdeCruce !== null && s.t[fin] - s.t[desdeCruce] >= CRUCE_DURA - 1e-6) { cruces += 1; primero ??= desdeCruce; }
    const indice = primero ?? Math.floor((ini + fin) / 2);
    // Con los pies muy cerca se confunden izquierdo y derecho: medibilidad media.
    return { valor: cruces, indice, desde: ini, hasta: fin, indices: [TI, TD], estimado: false, geometria: null, momentoNulo: primero === null };
  },
  pies_separados({ s, e, a }) {
    const r = peor(e.tramos.map((t) => {
      const ix = indicesDe(s, t);
      const vals = ix.map((i) => { const w = a.anchoTobillos(i); return w === null ? null : { v: w / e.ref.anchoHombros, i }; }).filter(Boolean);
      if (!vals.length) return null;
      const p5 = percentil(vals.map((q) => q.v), 0.05);
      return { valor: p5, indice: vals.reduce((m, q) => (Math.abs(q.v - p5) < Math.abs(m.v - p5) ? q : m)).i, t };
    }), true);
    if (!r) return null;
    return { valor: redondear(r.valor, 2), indice: r.indice, desde: r.t.desde, hasta: r.t.hasta, indices: [TI, TD], estimado: e.ref.estimada, geometria: null };
  },
  rebote_cadera({ s, e, a }) {
    const r = peor(e.tramos.map((t) => {
      const ix = indicesDe(s, t);
      const vals = ix.map((i) => (e.altura[i] === null ? null : { v: 100 * e.altura[i] / e.ref.alturaPie, i })).filter(Boolean);
      if (vals.length < 3) return null;
      const alto = vals.reduce((m, q) => (q.v > m.v ? q : m));
      return { valor: percentil(vals.map((q) => q.v), 0.95) - percentil(vals.map((q) => q.v), 0.05), indice: alto.i, t };
    }), false);
    if (!r) return null;
    return { valor: redondear(r.valor, 0), indice: r.indice, desde: r.t.desde, hasta: r.t.hasta, indices: [CI, CD, TI, TD], estimado: e.ref.estimada || cambioDeEscala(s, a, e), geometria: null };
  },
  manos_activas({ s, e, a }) {
    let total = 0, arriba = 0, racha = 0, mejor = 0, inicioMejor = null, inicioRacha = null;
    for (const t of e.tramos) for (let i = t.desde; i <= t.hasta; i += 1) {
      const c = a.cadera(i);
      const ms = [a.p(MI, i), a.p(MD, i)].filter(Boolean);
      if (!c || !ms.length) continue;
      total += 1;
      if (ms.some((m) => m.y < c.y)) { arriba += 1; racha = 0; inicioRacha = null; } else { if (inicioRacha === null) inicioRacha = i; racha += 1; if (racha > mejor) { mejor = racha; inicioMejor = inicioRacha; } }
    }
    if (!total) return null;
    return { valor: redondear(100 * arriba / total, 0), indice: inicioMejor ?? e.tramos[0].desde, desde: e.tramos[0].desde, hasta: e.tramos.at(-1).hasta, indices: [MI, MD, CI, CD], estimado: false, geometria: null };
  },
  base_en_cambio({ s, e, a }) {
    if (!e.cambios.length) return { motivo: `No se ve ningún cambio de dirección: el jugador tiene que ir y volver. ${COMO_FILMAR}` };
    const r = peor(e.cambios.map((c) => { const w = a.anchoTobillos(c.cero); return w === null ? null : { valor: w / e.ref.anchoHombros, indice: c.cero, c }; }), true);
    if (!r) return null;
    return { valor: redondear(r.valor, 2), indice: r.indice, desde: r.c.desde, hasta: r.c.hasta, indices: [TI, TD], estimado: e.ref.estimada, geometria: null };
  },
  cadera_en_cambio({ s, e, a }) {
    if (!e.cambios.length) return { motivo: `No se ve ningún cambio de dirección: el jugador tiene que ir y volver. ${COMO_FILMAR}` };
    const r = peor(e.cambios.map((c, k) => {
      const previo = e.tramos.filter((t) => t.hasta <= c.cero).at(-1);
      if (!previo) return null;
      const antes = mediana(indicesDe(s, previo).map((i) => bajada(e.altura[i], e.ref)).filter((q) => q !== null));
      let menor = null, indice = c.cero;
      for (let i = c.desde; i <= c.hasta; i += 1) { const b = bajada(e.altura[i], e.ref); if (b !== null && (menor === null || b < menor)) { menor = b; indice = i; } }
      return antes === null || menor === null ? null : { valor: antes - menor, indice, c };
    }), false);
    if (!r) return null;
    return { valor: redondear(r.valor, 0), indice: r.indice, desde: r.c.desde, hasta: r.c.hasta, indices: [CI, CD, TI, TD], estimado: e.ref.estimada || cambioDeEscala(s, a, e), geometria: null };
  },
};

export const MEDIBLES_DEFENSA = Object.keys(MEDIDORES);

export function medirDefensa(criterio, contexto) {
  const { s, e } = contexto;
  if (e.motivo) return { motivo: e.motivo };
  const total = e.tramos.reduce((n, t) => n + s.t[t.hasta] - s.t[t.desde], 0);
  if (['desplazamiento', 'cambio_direccion'].includes(criterio.fase) && total < DESPLAZAMIENTO_MINIMO) return { motivo: `El desplazamiento de costado dura muy poco para medirlo. ${COMO_FILMAR}` };
  const r = MEDIDORES[criterio.criterio_id]({ ...contexto, a: ayudas(s) });
  if (!r) return { motivo: `No se ve bien esa parte del cuerpo. ${COMO_FILMAR}` };
  if (r.motivo) return r;
  // Lo que usa los tobillos necesita verlos: con los pies fuera del cuadro no se estima.
  if (r.indices.includes(TI) || r.indices.includes(TD)) {
    let vistos = 0;
    for (let i = r.desde; i <= r.hasta; i += 1) if (!s.estimado(TI, i) && !s.estimado(TD, i)) vistos += 1;
    if (vistos < PIES_VISTOS * (r.hasta - r.desde + 1)) return { motivo: `No se ven bien los pies: quedan fuera del cuadro o tapados. ${COMO_FILMAR}` };
  }
  const { confianza: producto, factores } = calcularConfianza(s, { indices: r.indices, indice: r.indice, desde: r.desde, hasta: r.hasta, camara: contexto.camara, metodo: 'pelota' });
  const confianza = redondear(acotar(producto, 0, 1), 2);
  const estimado = Boolean(r.estimado) || r.indices.some((n) => s.estimado(n, r.indice)) || confianza < contexto.confianzaMinima;
  return { valor: r.valor, indice: r.indice, confianza, confianza_detalle: { factores, tope: null }, estimado, geometria: r.geometria ?? null, alcanza: false };
}

// Fases para la línea de tiempo. Los tramos y los cambios se repiten: se informa del primero al último.
export function fasesDefensa(s, e) {
  const fases = [];
  const poner = (fase, a, b) => { if (a !== null && b !== null && a <= b) fases.push({ fase, inicio: s.t[a], fin: s.t[b], inicio_cuadro: a, fin_cuadro: b }); };
  if (e.parado) poner('parado', e.parado.desde, e.parado.hasta);
  if (e.posicion) poner('posicion', e.posicion.desde, e.posicion.hasta);
  if (e.tramos.length) poner('desplazamiento', e.tramos[0].desde, e.tramos.at(-1).hasta);
  if (e.cambios.length) poner('cambio_direccion', e.cambios[0].desde, e.cambios.at(-1).hasta);
  return fases;
}

export function datosDefensa(criterios, { s, e }, instante) {
  if (e.motivo) return [];
  const definir = (id) => criterios.datos_sin_juicio?.find((d) => d.id === id) ?? { id, nombre: id, unidad: '', aclaracion: null };
  const lista = [];
  const tiempos = e.tramos.map((t) => s.t[t.hasta] - s.t[t.desde]);
  if (tiempos.length) lista.push({ ...definir('tiempo_tramo'), valor: redondear(mediana(tiempos), 1), momento: instante(e.tramos[0].desde), estimado: false });
  if (e.cambios.length) lista.push({ ...definir('tiempo_cambio'), valor: redondear(mediana(e.cambios.map((c) => s.t[c.hasta] - s.t[c.desde])), 2), momento: instante(e.cambios[0].cero), estimado: false });
  lista.push({ ...definir('cantidad_tramos_cambios'), valor: e.tramos.length, momento: null, estimado: false });
  const pico = Math.max(...e.tramos.map((t) => t.pico));
  if (Number.isFinite(pico)) lista.push({ ...definir('velocidad_lateral_max'), valor: redondear(pico, 1), momento: null, estimado: false });
  return lista;
}

export const PUNTOS_DEFENSA = PUNTOS;
