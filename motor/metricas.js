// Las mediciones de la ficha y su confianza. Ninguna función conoce rangos ni categorías.
// Donde falta algo se estima con lo que sí se vio y queda marcado (RF-45). Sin ninguna base, {motivo}.
import {
  CADERAS_MAXIMO, DURACION_LIBERACION, HOMBROS_DE_COSTADO, HOMBROS_MAXIMO, PUNTOS, VENTANA_PREVIA, VISIBILIDAD_MINIMA, otraMano,
} from './constantes.js';
import { acotar, angulo, distancia, mediana, redondear } from './geometria.js';
import { cobertura } from './limpieza.js';
import { buscarCodoDoblado } from './fases.js';
import { direccion } from './liberacion.js';

const COMO_FILMAR = 'Filmá de costado, del lado de la mano que tira, con todo el cuerpo y el brazo estirado dentro del cuadro.';
const NOMBRES = { ojo: 'los ojos', oreja: 'la oreja', hombro: 'el hombro', codo: 'el codo', muneca: 'la muñeca', cadera: 'la cadera', rodilla: 'la rodilla', tobillo: 'el tobillo' };
const PREVIA = 0.3; // s al final de la preparación (ficha, 4.1)
const FINAL_MUNECA = 0.4; // s desde la salida (ficha, muneca_final)
const BRAZO_ARRIBA = 0.3; // s (ficha, brazo_sostenido)
const FPS_VELOCIDAD = 50; // ficha, fps_50
const SIN_DEDOS = 0.3; // confianza máxima de la muñeca si la mano sale solo de los puntos del cuerpo [heurística]
const EPS = 1e-6;

const enumerar = (v) => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} y ${v.at(-1)}`);

// ¿La cámara está de costado y del lado de la mano de tiro? → {factor} o {motivo}
export function revisarCamara(s, salida) {
  const [desde, hasta] = [s.t[salida] - VENTANA_PREVIA, s.t[salida] + DURACION_LIBERACION];
  const otro = PUNTOS[otraMano(s.mano)];
  const separacion = (n) => mediana(s.t.map((t, i) => {
    const [a, b] = t < desde || t > hasta ? [] : [s.punto(s.lado[n], i), s.punto(otro[n], i)];
    return a && b ? Math.abs(a.x - b.x) / s.tronco : null;
  }).filter((x) => x !== null));
  const [h, c] = [separacion('hombro'), separacion('cadera')];
  // Un ángulo deformado por la perspectiva no se puede corregir con una sola cámara: acá no hay base para estimar.
  if ((h ?? 0) > HOMBROS_MAXIMO || (c ?? 0) > CADERAS_MAXIMO) {
    return { motivo: `La cámara no está bien de costado, y así los ángulos salen deformados. ${COMO_FILMAR}` };
  }
  // Visto desde su derecha, un jugador mira hacia la derecha de la imagen; desde su izquierda, hacia la izquierda.
  const mira = direccion(s, desde, hasta);
  // Del otro costado el cuerpo tapa el brazo: lo que se ve de él es una suposición del modelo.
  if (mira !== 0 && (mira > 0) !== (s.mano === 'derecha')) return { factor: 0.35, opuesta: true };
  // El lado lejano puede quedar tapado: sin ese dato no se rechaza, pero baja la confianza.
  return { factor: h === null ? 0.8 : 1 - 0.4 * acotar((h - HOMBROS_DE_COSTADO) / (HOMBROS_MAXIMO - HOMBROS_DE_COSTADO), 0, 1) };
}

// Hacia dónde está el aro en la imagen: 1 derecha, -1 izquierda. → {signo, estimado} | null
export function direccionDelTiro(s, salida) {
  if (salida !== undefined) {
    const vistas = [];
    for (let i = salida; i < s.t.length && s.t[i] <= s.t[salida] + 0.5; i += 1) { const p = s.pelota(i); if (p && !p.estimado) vistas.push(p); }
    const corrida = vistas.length > 1 ? vistas.at(-1).x - vistas[0].x : 0;
    if (Math.abs(corrida) > 0.3 * s.tronco) return { signo: Math.sign(corrida), estimado: false };
  }
  const mira = direccion(s);
  return mira === 0 ? null : { signo: mira, estimado: true };
}

function motivoSinBase(s, puntos, desde, hasta) {
  if (desde !== undefined && s.t[0] > s.t[desde] + EPS) return 'El video empieza muy cerca del tiro. Empezá a filmar por lo menos un segundo antes de que se mueva.';
  const indices = s.t.map((_, i) => i).filter((i) => i >= (desde ?? 0) && i <= (hasta ?? Infinity));
  const falta = puntos.filter((n) => s.lado[n] !== undefined && !indices.some((i) => s.amplia.punto(s.lado[n], i)));
  if (!falta.length) return `No se distingue ese momento del tiro. ${COMO_FILMAR}`;
  const nombres = enumerar(falta.map((n) => NOMBRES[n]));
  return falta.some((n) => indices.some((i) => s.fuera(s.lado[n], i)))
    ? `Una parte del cuerpo queda fuera del cuadro (${nombres}). Alejá la cámara. ${COMO_FILMAR}`
    : `No se ve ${nombres} en ese momento. ${COMO_FILMAR} Buscá buena luz y que nadie pase por delante.`;
}

export const factorDeFrecuencia = (s) => (s.intervalo <= 0.02 ? 1 : s.intervalo <= 0.04 ? 0.85 : 0.6);

// Heurística sin calibrar, de 0 a 1: el producto de cinco factores (RF-46).
// → {confianza, factores: [{id, valor}]}
export function calcularConfianza(s, { indices, indice, desde, hasta, camara, metodo }) {
  let [vistos, total] = [0, 0];
  for (let i = desde; i <= hasta; i += 1) { total += 1; if (indices.every((p) => !s.estimado(p, i))) vistos += 1; }
  const factores = [
    { id: 'visibilidad', valor: acotar(indices.reduce((n, p) => n + s.visibilidad(p, indice), 0) / indices.length, 0, 1) },
    { id: 'camara', valor: camara },
    { id: 'vistos', valor: 0.4 + 0.6 * vistos / total },
    { id: 'cuadros_por_segundo', valor: factorDeFrecuencia(s) },
    { id: 'salida', valor: metodo === 'brazo' ? 0.6 : 1 },
  ].map((f) => ({ ...f, valor: redondear(f.valor, 4) }));
  return { confianza: factores.reduce((n, f) => n * f.valor, 1), factores };
}

// Los mismos puntos del cálculo, en el cuadro de la medición, entre 0 y 1 (RF-36).
// extras: puntos auxiliares, en píxeles ({pelota}, {vertical}, {horizontal} o {nudillo_medio}).
export function crearGeometria(tipo, nombres, { s, tamano }, indice, extras = {}) {
  const puntos = nombres.map((nombre) => {
    const p = extras[nombre] ?? s.punto(s.lado[nombre], indice) ?? s.amplia.punto(s.lado[nombre], indice);
    return { indice: extras[nombre] ? null : s.lado[nombre], nombre, x: p.x / tamano.ancho, y: p.y / tamano.alto };
  });
  return { tipo, puntos, segmentos: tipo === 'angulo' ? [[0, 1], [1, 2]] : [[2, 3]] };
}

// Altura de la pelota sobre el ojo, en largos de tronco. Positivo = por encima. → {valor, geometria} | null
export function medirAltura(contexto, i) {
  const { s } = contexto;
  const [pelota, ojo, hombro, cadera] = [s.pelota(i), ...['ojo', 'hombro', 'cadera'].map((n) => (contexto.estimar ? s.amplia : s).punto(s.lado[n], i))];
  if (!pelota || !ojo || !hombro || !cadera || distancia(hombro, cadera) < 1) return null;
  return {
    valor: redondear((ojo.y - pelota.y) / distancia(hombro, cadera), 2),
    geometria: crearGeometria('altura', ['ojo', 'pelota', 'hombro', 'cadera'], contexto, i, { pelota }),
  };
}

// Velocidad de un ángulo, en grados por segundo: diferencia entre los cuadros vecinos.
export function velocidades(valores, t) {
  return valores.map((v, i) => {
    const [a, b] = [valores[i - 1] ?? null, valores[i + 1] ?? null];
    if (v === null || a === null || b === null || t[i + 1] - t[i - 1] > 0.15) return null;
    return (b - a) / (t[i + 1] - t[i - 1]);
  });
}

const PIERNA = ['cadera', 'rodilla', 'tobillo'];
const BRAZO = ['hombro', 'codo', 'muneca'];
const maximo = (valores, desde, hasta) => {
  let k = null;
  for (let i = Math.max(0, desde); i <= Math.min(hasta, valores.length - 1); i += 1) if (valores[i] !== null && (k === null || valores[i] > valores[k])) k = i;
  return k;
};
const vertical = (s, i) => { const c = s.amplia.punto(s.lado.cadera, i); return c && { x: c.x, y: c.y - 0.6 * s.tronco }; };

// La serie vista si alcanza; si no, la que incluye estimaciones.
function serieEn(s, nombre, a, b) {
  const completa = cobertura(s.angulo[nombre], s.t, s.t[a], s.t[b], s.intervalo) === 'completa';
  return { valores: completa ? s.angulo[nombre] : s.amplia.angulo[nombre], incompleta: !completa };
}

// Inclinación del tronco en un cuadro, sin signo y con signo (positivo = hacia donde apunta).
function inclinacion(s, i, signo = 1) {
  const [h, c] = [s.amplia.punto(s.lado.hombro, i), s.amplia.punto(s.lado.cadera, i)];
  if (!h || !c) return null;
  const v = angulo(h, c, { x: c.x, y: c.y - 1 });
  return v === null ? null : { modulo: v, valor: v * (Math.sign(h.x - c.x) * signo || 1) };
}
const geometriaTronco = (contexto, i) => crearGeometria('angulo', ['hombro', 'cadera', 'vertical'], contexto, i, { vertical: vertical(contexto.s, i) });

// Último tramo de la preparación. → {indices, corta} | null
function finalDePreparacion({ s, fases }) {
  const prep = fases.fases.find((f) => f.fase === 'preparacion');
  if (!prep) return null;
  const indices = [];
  for (let i = prep.fin_cuadro; i >= prep.inicio_cuadro && s.t[prep.fin_cuadro] - s.t[i] <= PREVIA + EPS; i -= 1) indices.unshift(i);
  return { indices, corta: s.t[prep.fin_cuadro] - s.t[indices[0]] < PREVIA - 1.5 * s.intervalo };
}
const SIN_PREPARACION = 'El video empieza con el tiro ya en marcha. Empezá a filmar por lo menos un segundo antes de que se mueva.';

// Mediana sobre el final de la preparación, informada en un cuadro real para poder dibujarla.
function medianaPrevia(contexto, medir) {
  const previa = finalDePreparacion(contexto);
  if (!previa) return { motivo: SIN_PREPARACION };
  const datos = previa.indices.map((i) => ({ i, m: medir(i) })).filter((d) => d.m !== null).sort((a, b) => a.m - b.m);
  if (!datos.length) return null;
  const elegido = datos[(datos.length - 1) >> 1];
  return { valor: redondear(elegido.m, 1), indice: elegido.i, desde: previa.indices[0], hasta: previa.indices.at(-1), estimado: previa.corta || datos.length < previa.indices.length };
}

// Donde quedan los pies al terminar el tiro: primer momento en que ninguno avanza más de 0,15 troncos
// en 0,2 s [heurística]. Se busca hasta 1 s después de la salida, para no contar los pasos posteriores.
function apoyoFinal(s, salida, pies) {
  let ultimo = salida;
  while (ultimo + 1 < s.t.length && s.t[ultimo + 1] <= s.t[salida] + 1 + 1e-6) ultimo += 1;
  for (let i = salida; i <= ultimo; i += 1) {
    if (s.t[i] < s.t[salida] + 0.1 - 1e-6) continue;
    let j = i;
    while (j + 1 < s.t.length && s.t[j] < s.t[i] + 0.2 - 1e-6) j += 1;
    if (s.t[j] < s.t[i] + 0.2 - 1e-6) break;
    const firme = pies.every((p) => {
      const desde = s.amplia.punto(p, i);
      if (!desde) return false;
      for (let k = i + 1; k <= j; k += 1) {
        const q = s.amplia.punto(p, k);
        if (!q || Math.abs(q.x - desde.x) > 0.15 * s.tronco) return false;
      }
      return true;
    });
    if (firme) return { indice: i, firme: true };
  }
  return { indice: ultimo, firme: false };
}

// Cada medidor recibe el contexto y devuelve {valor, indice, desde, hasta, puntos, geometria, estimado} o {motivo}; null = sin base.
// puntos: nombres del cuerpo que usa. estimado: razones propias; las de los puntos y la salida se suman después.
const MEDIDORES = {
  quietud_inicial(contexto) {
    const { s } = contexto;
    const previa = finalDePreparacion(contexto);
    if (!previa) return { motivo: SIN_PREPARACION };
    const posiciones = previa.indices.map((i) => s.amplia.punto(s.lado.cadera, i)).filter(Boolean);
    if (posiciones.length < 2) return null;
    let mayor = 0;
    for (const a of posiciones) for (const b of posiciones) mayor = Math.max(mayor, distancia(a, b));
    const ultimo = previa.indices.at(-1);
    return { valor: redondear(mayor / s.tronco, 2), indice: ultimo, desde: previa.indices[0], hasta: ultimo, puntos: ['cadera'], estimado: previa.corta || posiciones.length < previa.indices.length };
  },

  tronco_inicial(contexto) {
    const r = medianaPrevia(contexto, (i) => inclinacion(contexto.s, i)?.modulo ?? null);
    return r && (r.motivo ? r : { ...r, puntos: ['hombro', 'cadera'], geometria: geometriaTronco(contexto, r.indice) });
  },

  mirada_aro(contexto) {
    const { s, direccion: hacia } = contexto;
    if (!hacia) return { motivo: `No se distingue hacia dónde mira. ${COMO_FILMAR}` };
    const puntosEn = (i) => ['ojo', 'oreja'].map((n) => s.amplia.punto(s.lado[n], i));
    const r = medianaPrevia(contexto, (i) => {
      const [ojo, oreja] = puntosEn(i);
      return ojo && oreja && distancia(ojo, oreja) > 0.04 * s.tronco ? Math.atan2(oreja.y - ojo.y, hacia.signo * (ojo.x - oreja.x)) * 180 / Math.PI : null;
    });
    if (!r || r.motivo) return r;
    const oreja = puntosEn(r.indice)[1];
    return { ...r, puntos: ['ojo', 'oreja'], estimado: r.estimado || hacia.estimado, geometria: crearGeometria('angulo', ['ojo', 'oreja', 'horizontal'], contexto, r.indice, { horizontal: { x: oreja.x + hacia.signo * 0.35 * s.tronco, y: oreja.y } }) };
  },

  flexion_rodilla(contexto) {
    const { s, fases: { salida, flexion } } = contexto;
    if (flexion.problema === 'sin_fase') return { motivo: 'No se distingue cuándo dobla y estira las piernas. Filmá de nuevo el tiro completo, desde un segundo antes de que se mueva.' };
    if (flexion.indice === undefined) return null;
    const k = flexion.indice;
    const v = (flexion.estimado ? s.amplia : s).angulo.rodilla[k];
    return { valor: redondear(v, 1), indice: k, desde: k, hasta: salida, puntos: PIERNA, estimado: flexion.estimado, geometria: crearGeometria('angulo', PIERNA, contexto, k) };
  },

  tronco_carga(contexto) {
    const k = contexto.fases.flexion.indice;
    const m = k === undefined ? null : inclinacion(contexto.s, k);
    return m && { valor: redondear(m.modulo, 1), indice: k, desde: k, hasta: k, puntos: ['hombro', 'cadera'], estimado: contexto.fases.flexion.estimado, geometria: geometriaTronco(contexto, k) };
  },

  impulso_rodilla(contexto) {
    const { s, fases: { salida, flexion } } = contexto;
    if (flexion.indice === undefined) return null;
    const { valores, incompleta } = serieEn(s, 'rodilla', flexion.indice, salida);
    const v = velocidades(valores, s.t);
    const k = maximo(v, flexion.indice, salida);
    return k === null ? null : { valor: Math.round(v[k]), indice: k, desde: flexion.indice, hasta: salida, puntos: PIERNA, estimado: incompleta || flexion.estimado, geometria: crearGeometria('angulo', PIERNA, contexto, k) };
  },

  secuencia_piernas_brazo(contexto) {
    const { s, fases: { finLiberacion, flexion } } = contexto;
    if (flexion.indice === undefined) return null;
    const [pierna, brazo] = ['rodilla', 'codo'].map((n) => {
      const { valores, incompleta } = serieEn(s, n, flexion.indice, finLiberacion);
      return { k: maximo(velocidades(valores, s.t), flexion.indice, finLiberacion), incompleta };
    });
    if (pierna.k === null || brazo.k === null) return null;
    return { valor: redondear(s.t[brazo.k] - s.t[pierna.k], 2), indice: brazo.k, desde: Math.min(pierna.k, brazo.k), hasta: Math.max(pierna.k, brazo.k), puntos: [...PIERNA, ...BRAZO], estimado: pierna.incompleta || brazo.incompleta || flexion.estimado };
  },

  altura_pelota(contexto) {
    const { s, fases: { salida } } = contexto;
    const codo = buscarCodoDoblado(s, salida);
    if (!codo) return null;
    const k = codo.indice;
    const pelota = s.pelota(k);
    if (!pelota) return { motivo: 'No se distingue la pelota en el momento en que empieza a empujar. Filmá con buena luz, con un fondo despejado y sin que nada tape la pelota.' };
    const m = medirAltura({ ...contexto, estimar: true }, k);
    return m && { ...m, indice: k, desde: k, hasta: k, puntos: ['ojo', 'hombro', 'cadera'], estimado: codo.estimado || pelota.estimado, tope: { id: 'pelota', valor: pelota.confianza } };
  },

  extension_codo(contexto) {
    const { s, fases: { salida, finLiberacion } } = contexto;
    const completa = cobertura(s.angulo.codo, s.t, s.t[salida], s.t[salida] + DURACION_LIBERACION, s.intervalo) === 'completa';
    const codo = (completa ? s : s.amplia).angulo.codo;
    const k = maximo(codo, salida, finLiberacion);
    return k === null ? null : { valor: redondear(codo[k], 1), indice: k, desde: salida, hasta: finLiberacion, puntos: BRAZO, estimado: !completa, geometria: crearGeometria('angulo', BRAZO, contexto, k) };
  },

  tronco_salida(contexto) {
    const { s, fases: { salida }, direccion: hacia } = contexto;
    const m = hacia && inclinacion(s, salida, hacia.signo);
    return m ? { valor: redondear(m.valor, 1), indice: salida, desde: salida, hasta: salida, puntos: ['hombro', 'cadera'], estimado: hacia.estimado, geometria: geometriaTronco(contexto, salida) } : null;
  },

  impulso_codo(contexto) {
    const { s, fases: { salida, finLiberacion } } = contexto;
    const codo = buscarCodoDoblado(s, salida);
    if (!codo) return null;
    const { valores, incompleta } = serieEn(s, 'codo', codo.indice, finLiberacion);
    const v = velocidades(valores, s.t);
    const k = maximo(v, codo.indice, finLiberacion);
    return k === null ? null : { valor: Math.round(v[k]), indice: k, desde: codo.indice, hasta: finLiberacion, puntos: BRAZO, estimado: codo.estimado || incompleta, geometria: crearGeometria('angulo', BRAZO, contexto, k) };
  },

  desplazamiento_final(contexto) {
    const { s, fases: { fases, salida }, direccion: hacia } = contexto;
    const [carga, fin] = ['carga', 'seguimiento'].map((n) => fases.find((f) => f.fase === n));
    if (!fin) return { motivo: 'El video se corta justo después del tiro. Seguí filmando hasta que el jugador quede quieto.' };
    if (!hacia) return null;
    const pies = [PUNTOS.derecha.tobillo, PUNTOS.izquierda.tobillo];
    const inicio = carga?.inicio_cuadro ?? salida;
    const apoyo = apoyoFinal(s, salida, pies);
    const [a, b] = [inicio, apoyo.indice].map((i) => pies.map((p) => s.amplia.punto(p, i)));
    // Si un pie no se ve en alguno de los dos momentos, se compara solo el otro.
    const usados = [0, 1].filter((k) => a[k] && b[k]);
    if (!usados.length) return null;
    const corrida = usados.reduce((n, k) => n + b[k].x - a[k].x, 0) / usados.length;
    return { valor: redondear(hacia.signo * corrida / s.tronco, 2), indice: apoyo.indice, desde: inicio, hasta: apoyo.indice, indices: usados.map((k) => pies[k]), estimado: !apoyo.firme || !carga || usados.length < 2 || hacia.estimado };
  },

  brazo_sostenido(contexto) {
    const { s, fases: { salida } } = contexto;
    const arriba = (i) => {
      const [m, h] = [s.amplia.punto(s.lado.muneca, i), s.amplia.punto(s.lado.hombro, i)];
      return m && h ? m.y < h.y : null;
    };
    if (arriba(salida) === null) return null;
    let k = salida;
    while (k < s.t.length && arriba(k)) k += 1;
    const cortado = k >= s.t.length || arriba(k) === null;
    const ultimo = Math.max(salida, Math.min(k, s.t.length - 1));
    const valor = redondear(s.t[ultimo] - s.t[salida], 2);
    return { valor, indice: ultimo, desde: salida, hasta: ultimo, puntos: ['muneca', 'hombro'], estimado: cortado && valor < BRAZO_ARRIBA, alcanza: cortado && valor < BRAZO_ARRIBA };
  },

  muneca_final(contexto) {
    const { s, fases: { salida }, direccion: hacia } = contexto;
    if (!hacia) return null;
    let mejor = null;
    let ultimo = salida;
    for (let i = salida; i < s.t.length && s.t[i] <= s.t[salida] + FINAL_MUNECA + EPS; i += 1) {
      ultimo = i;
      const [codo, muneca, indice, menique] = ['codo', 'muneca', 'indice', 'menique'].map((n) => s.amplia.punto(s.lado[n], i));
      const mano = s.mano21(i);
      // Sin los dedos, el dorso de la mano se toma de los nudillos que da el cuerpo.
      const apoyo = mano?.puntos[0] ?? muneca;
      const nudillo = mano?.puntos[9] ?? (indice && menique && { x: (indice.x + menique.x) / 2, y: (indice.y + menique.y) / 2 });
      if (!codo || !muneca || !nudillo) continue;
      // La mano se mide desde su propia muñeca y se dibuja desde la del cuerpo.
      const punta = { x: muneca.x + nudillo.x - apoyo.x, y: muneca.y + nudillo.y - apoyo.y };
      const a = angulo(codo, muneca, punta);
      if (a === null) continue;
      const cae = ((muneca.x - codo.x) * (punta.y - muneca.y) - (muneca.y - codo.y) * (punta.x - muneca.x)) * hacia.signo > 0;
      const valor = cae ? a : 180;
      if (!mejor || valor < mejor.valor) mejor = { valor, i, punta, mano };
    }
    if (!mejor) return null;
    const { i, punta, mano } = mejor;
    const recortada = s.t[ultimo] < s.t[salida] + FINAL_MUNECA - 1.5 * s.intervalo;
    return {
      valor: redondear(mejor.valor, 1), indice: i, desde: salida, hasta: ultimo, puntos: ['codo', 'muneca'], estimado: !mano || mano.estimado || hacia.estimado || recortada, tope: { id: 'mano', valor: mano?.confianza ?? SIN_DEDOS },
      geometria: mejor.valor < 180 ? crearGeometria('angulo', ['codo', 'muneca', 'nudillo_medio'], contexto, i, { nudillo_medio: punta }) : null,
    };
  },
};
export const MEDIBLES = Object.keys(MEDIDORES);

// → {valor, indice, confianza, confianza_detalle: {factores, tope}, estimado, geometria, alcanza} | {motivo}
export function medir(criterio, contexto) {
  const { s, camara, liberacion } = contexto;
  if (!s.tronco) return { motivo: `No se ve bien al jugador. ${COMO_FILMAR}` };
  if (!liberacion) return { motivo: `No se distingue el momento del tiro: no se ve la pelota separarse de la mano ni el brazo extenderse. ${COMO_FILMAR}` };
  if (camara.motivo) return { motivo: camara.motivo };
  const r = MEDIDORES[criterio.criterio_id](contexto);
  if (!r) return { motivo: motivoSinBase(s, criterio.puntos) };
  if (r.motivo) return r;
  const indices = r.indices ?? r.puntos.map((n) => s.lado[n]);
  const pide = (que) => criterio.requiere.includes(que);
  const metodo = pide('salida') ? liberacion.metodo : 'pelota';
  const { confianza: producto, factores } = calcularConfianza(s, { ...r, indices, camara: camara.factor, metodo });
  // Lo que se mide sobre la pelota o la mano no puede ser más seguro que haberlas detectado.
  const tope = r.tope && r.tope.valor < producto ? { id: r.tope.id, valor: redondear(acotar(r.tope.valor, 0, 1), 4) } : null;
  const confianza = redondear(tope?.valor ?? producto, 2);
  const estimado = Boolean(r.estimado) || indices.some((n) => s.estimado(n, r.indice)) || metodo === 'brazo' || Boolean(camara.opuesta)
    || (pide('fps_50') && 1 / s.intervalo < FPS_VELOCIDAD - 0.5) || confianza < contexto.confianzaMinima;
  return { valor: r.valor, indice: r.indice, confianza, confianza_detalle: { factores, tope }, estimado, geometria: r.geometria ?? null, alcanza: Boolean(r.alcanza) };
}
