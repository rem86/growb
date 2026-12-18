// Salida de la pelota y mano de tiro, sin intervención del entrenador (RF-20, RF-33).
import { ALEJADA, HUECO_DE_VUELO, NARIZ, PUNTOS, SEPARACION } from './constantes.js';
import { acotar, distancia, mediana, redondear } from './geometria.js';
import { prepararSeries } from './limpieza.js';

// Extensión más amplia del codo que termina con la muñeca por encima del hombro.
// → {min, max, rapido, amplitud, visibilidad} | null
export function buscarGesto(s) {
  const a = s.angulo.codo;
  let mejor = null;
  let i = 0;
  while (i < a.length) {
    if (a[i] === null) { i += 1; continue; }
    // Tramo de extensión: de un mínimo a un máximo, con retrocesos menores de 5 grados.
    let [min, max, j] = [i, i, i + 1];
    for (; j < a.length && a[j] !== null; j += 1) {
      if (a[j] > a[max]) max = j;
      else if (a[j] < a[max] - 5) break;
      if (a[j] < a[min] && max === min) { min = j; max = j; }
    }
    const [m, h] = [s.punto(s.lado.muneca, max), s.punto(s.lado.hombro, max)];
    const amplitud = a[max] - a[min];
    if (amplitud >= 20 && m.y < h.y && (!mejor || amplitud >= mejor.amplitud)) mejor = { min, max, amplitud };
    i = Math.max(max, min) + 1;
  }
  if (!mejor) return null;
  let rapido = mejor.min + 1;
  const velocidad = (k) => (a[k] - a[k - 1]) / (s.t[k] - s.t[k - 1]);
  for (let k = mejor.min + 1; k <= mejor.max; k += 1) if (velocidad(k) > velocidad(rapido)) rapido = k;
  const vis = [s.lado.hombro, s.lado.codo, s.lado.muneca].reduce((n, p) => n + s.visibilidad(p, rapido), 0) / 3;
  return { ...mejor, rapido, visibilidad: vis };
}

// Distancia del centro de la pelota al punto más cercano de la mano, en largos de tronco.
// La separación solo se ve donde la pelota se vio. Estimada y pegada a la mano sirve como contacto previo:
// en la mano es donde el detector más la pierde.
export const CONTACTO_ESTIMADO = 0.5;
export function distanciasMano(s) {
  return s.t.map((_, i) => {
    const p = s.pelota(i);
    const manos = [s.lado.indice, s.lado.menique, s.lado.muneca].map((n) => s.punto(n, i)).filter(Boolean);
    if (!p || !manos.length || !s.tronco) return null;
    const d = Math.min(...manos.map((m) => distancia(p, m))) / s.tronco;
    return !p.estimado || d < CONTACTO_ESTIMADO ? d : null;
  });
}

// Comienzos de separación que siguen hasta que la pelota queda claramente lejos, hacia arriba.
function separaciones(s, d) {
  const salidas = [];
  for (let i = 1; i < d.length; i += 1) {
    // Contacto: la distancia habitual del décimo de segundo anterior (al menos dos cuadros).
    const antes = [];
    for (let j = i - 1; j >= 0 && (antes.length < 2 || s.t[i] - s.t[j] <= 0.1) && s.t[i] - s.t[j] <= 0.2; j -= 1) if (d[j] !== null) antes.push(d[j]);
    const base = antes.length >= 2 ? mediana(antes) : null;
    if (base === null || d[i] === null || (d[i - 1] === null && (d[i - 2] ?? null) === null) || base > 0.8 || d[i] < base + SEPARACION) continue;
    let k = i;
    while (d[k] < base + ALEJADA) {
      let j = k + 1;
      while (j < d.length && d[j] === null) j += 1;
      if (j >= d.length || s.t[j] - s.t[k] > HUECO_DE_VUELO || d[j] <= d[k]) break;
      k = j;
    }
    const [p, q, h] = [s.pelota(i), s.pelota(k), s.punto(s.lado.hombro, i)];
    if (d[k] >= base + ALEJADA && q.y < p.y && (!h || p.y < h.y + 0.3 * s.tronco)) { salidas.push(i); i = k; }
  }
  return salidas;
}

const porFrecuencia = (s) => (s.intervalo <= 0.02 ? 1 : s.intervalo <= 0.04 ? 0.85 : 0.6);

export function liberacionDe(s) {
  if (s.t.length < 3 || !s.tronco) return null;
  const gesto = buscarGesto(s);
  const salidas = separaciones(s, distanciasMano(s));
  // Entre varias, la que coincide con el gesto; sin gesto, la última.
  const cercana = gesto
    ? salidas.filter((i) => s.t[i] >= s.t[gesto.min] && s.t[i] <= s.t[gesto.max] + 0.3).sort((a, b) => Math.abs(a - gesto.max) - Math.abs(b - gesto.max))[0]
    : salidas.at(-1);
  if (cercana !== undefined) {
    const vecinas = [cercana - 1, cercana, cercana + 1].map((i) => s.pelota(i)?.confianza).filter((c) => c !== undefined);
    const media = vecinas.reduce((a, b) => a + b, 0) / vecinas.length;
    return { segundo: s.t[cercana], cuadro: cercana, metodo: 'pelota', confianza: redondear((0.5 + 0.45 * acotar(media, 0, 1)) * porFrecuencia(s), 2) };
  }
  if (!gesto) {
    // Con el brazo tapado a medias, todavía se puede estimar con los puntos que supone el modelo.
    const supuesto = s.amplia && buscarGesto(s.amplia);
    if (!supuesto) return null;
    const c = Math.min(supuesto.rapido + 1, supuesto.max);
    return { segundo: s.t[c], cuadro: c, metodo: 'brazo', confianza: redondear(0.3 * supuesto.visibilidad * acotar(supuesto.amplitud / 60, 0, 1), 2) };
  }
  // Sin pelota: cuadro siguiente a la velocidad máxima de extensión.
  const cuadro = Math.min(gesto.rapido + 1, gesto.max);
  return { segundo: s.t[cuadro], cuadro, metodo: 'brazo', confianza: redondear(0.6 * gesto.visibilidad * acotar(gesto.amplitud / 60, 0, 1), 2) };
}

// Hacia dónde mira en la imagen: 1 derecha, -1 izquierda, 0 no se sabe.
export function direccion(s, desde = -Infinity, hasta = Infinity) {
  const frente = [];
  s.t.forEach((t, i) => {
    if (t < desde || t > hasta || !s.tronco) return;
    for (const l of Object.values(PUNTOS)) {
      const [talon, punta, oreja, nariz] = [s.punto(l.talon, i), s.punto(l.punta, i), s.punto(l.oreja, i), s.punto(NARIZ, i)];
      if (talon && punta && oreja && nariz) frente.push((punta.x - talon.x + nariz.x - oreja.x) / s.tronco);
    }
  });
  const f = mediana(frente);
  return f === null || Math.abs(f) <= 0.15 ? 0 : Math.sign(f);
}

// Mano de tiro: la que extiende el brazo al final y acompaña a la pelota hasta que sale.
// De costado, los dos brazos se pueden ver casi iguales: entonces decide el lado cercano a la cámara.
export function detectarMano(puntosVideo) {
  const evaluarLado = (mano) => {
    const s = prepararSeries({ ...puntosVideo, mano });
    const gesto = buscarGesto(s);
    let puntaje = gesto ? acotar(gesto.amplitud / 90, 0, 1) * gesto.visibilidad : 0;
    const salida = liberacionDe(s);
    if (salida?.metodo === 'pelota') {
      const d = distanciasMano(s).filter((x, i) => x !== null && s.t[i] <= salida.segundo && s.t[i] > salida.segundo - 0.3);
      if (d.length) puntaje += 0.6 * acotar(1 - mediana(d) / 0.8, 0, 1);
    }
    return { mano, puntaje, s };
  };
  const [derecha, izquierda] = ['derecha', 'izquierda'].map(evaluarLado);
  // Visto desde su derecha, un jugador mira hacia la derecha de la imagen. El brazo lejano necesita una ventaja clara.
  const mira = direccion(derecha.s);
  const ventaja = derecha.puntaje - izquierda.puntaje;
  const elegida = ventaja + 0.4 * mira >= 0 ? derecha : izquierda;
  const aFavor = elegida === derecha ? 1 : -1;
  const confianza = acotar(0.5 + aFavor * ventaja + 0.2 * aFavor * mira, 0, 1) * (elegida.puntaje > 0.3 ? 1 : 0.3);
  return { mano: elegida.mano, confianza: redondear(confianza, 2) };
}

// ¿Hizo un gesto de tiro con alguno de los brazos? → amplitud en grados
export function amplitudDeGesto(puntosVideo) {
  return Math.max(...Object.keys(PUNTOS).map((mano) => buscarGesto(prepararSeries({ ...puntosVideo, mano }))?.amplitud ?? 0));
}
