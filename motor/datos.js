// Datos descriptivos de cada cuadro (RF-35): sin rango ni juicio. Función pura.
// Si la pelota, la mirada o la mano de ese cuadro son estimadas, sus datos también: lo dice el campo estimado de cada una.
import { angulo, distancia, redondear } from './geometria.js';
import { prepararSeries } from './limpieza.js';
import { crearGeometria, medirAltura, velocidades } from './metricas.js';
import { seguimiento } from './mirada.js';
import { revisarPuntos } from './evaluacion.js';

const ANGULOS = [
  ['rodilla', 'Rodilla', ['cadera', 'rodilla', 'tobillo']],
  ['cadera', 'Cadera', ['hombro', 'cadera', 'rodilla']],
  ['codo', 'Codo', ['hombro', 'codo', 'muneca']],
  ['hombro', 'Hombro', ['codo', 'hombro', 'cadera']],
  // Entre el tronco y la vertical que pasa por la cadera: 0 = derecho. No distingue adelante de atrás.
  ['tronco', 'Inclinación del tronco', ['hombro', 'cadera', 'vertical']],
];

export const VARIABLES = [
  ...ANGULOS.map(([id, nombre]) => ({ id, nombre, unidad: 'grados' })),
  { id: 'altura_pelota', nombre: 'Altura de la pelota respecto del ojo', unidad: 'largos de tronco' },
  // Entre la dirección de la cara y la pelota: 0 = la cara apunta a la pelota.
  { id: 'mirada_pelota', nombre: 'Cara respecto de la pelota', unidad: 'grados' },
  { id: 'velocidad_pierna', nombre: 'Velocidad al estirar la pierna', unidad: 'grados por segundo' },
  { id: 'velocidad_brazo', nombre: 'Velocidad al estirar el brazo', unidad: 'grados por segundo' },
  { id: 'velocidad_cadera', nombre: 'Velocidad de subida de la cadera', unidad: 'largos de tronco por segundo' },
  { id: 'velocidad_pelota', nombre: 'Velocidad de la pelota', unidad: 'largos de tronco por segundo' },
  { id: 'dedos_abiertos', nombre: 'Separación de los dedos', unidad: 'grados' },
];

// Rapidez entre los cuadros vecinos, o null si falta alguno.
function rapideces(t, donde, medir) {
  return t.map((_, i) => {
    const [a, b] = [i - 1, i + 1].map((j) => (j >= 0 && j < t.length ? donde(j) : null));
    return a && b && t[i + 1] - t[i - 1] <= 0.15 ? medir(a, b) / (t[i + 1] - t[i - 1]) : null;
  });
}

export function calcularDatos(puntosVideo) {
  revisarPuntos(puntosVideo);
  const s = prepararSeries(puntosVideo);
  const contexto = { s, tamano: { ancho: puntosVideo.ancho, alto: puntosVideo.alto } };
  const largo = s.tronco ?? Infinity;
  const [pierna, brazo] = [velocidades(s.angulo.rodilla, s.t), velocidades(s.angulo.codo, s.t)];
  const cadera = rapideces(s.t, (i) => s.punto(s.lado.cadera, i), (a, b) => (a.y - b.y) / largo);
  const pelota = rapideces(s.t, s.pelota, (a, b) => distancia(a, b) / largo);
  const dar = (v, decimales) => (v === null || !Number.isFinite(v) ? null : redondear(v, decimales));
  return {
    variables: VARIABLES.map((v) => ({ ...v })),
    cuadros: puntosVideo.cuadros.map((c, i) => {
      const [valores, geometria] = [{}, {}];
      for (const [id, , nombres] of ANGULOS) {
        const cadera = s.punto(s.lado.cadera, i);
        const extras = nombres.includes('vertical') && cadera ? { vertical: { x: cadera.x, y: cadera.y - 0.6 * (s.tronco ?? 0) } } : {};
        const p = nombres.map((n) => extras[n] ?? (n === 'vertical' ? null : s.punto(s.lado[n], i)));
        const v = p.every(Boolean) ? angulo(...p) : null;
        valores[id] = v === null ? null : redondear(v, 1);
        if (v !== null) geometria[id] = crearGeometria('angulo', nombres, contexto, i, extras);
      }
      const altura = medirAltura(contexto, i);
      valores.altura_pelota = altura?.valor ?? null;
      if (altura) geometria.altura_pelota = altura.geometria;
      const mano = s.mano21(i)?.puntos;
      Object.assign(valores, {
        mirada_pelota: dar(seguimiento(c, puntosVideo.ancho, puntosVideo.alto), 1),
        velocidad_pierna: dar(pierna[i], 0), velocidad_brazo: dar(brazo[i], 0), velocidad_cadera: dar(cadera[i], 2), velocidad_pelota: dar(pelota[i], 1),
        // Entre el índice y el meñique, desde sus nudillos.
        dedos_abiertos: mano ? dar(angulo({ x: mano[8].x - mano[5].x, y: mano[8].y - mano[5].y }, { x: 0, y: 0 }, { x: mano[20].x - mano[17].x, y: mano[20].y - mano[17].y }), 0) : null,
      });
      return { cuadro: c.cuadro ?? i, segundo: c.segundo, valores, geometria, pelota: c.pelota ?? null };
    }),
  };
}
