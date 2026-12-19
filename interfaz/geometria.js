// Relación entre el video, la pantalla y el tiempo. Funciones puras.

// Rectángulo que ocupa la imagen dentro de su caja con object-fit: contain.
export function rectContenido(cajaAncho, cajaAlto, ancho, alto) {
  if (!(cajaAncho > 0 && cajaAlto > 0 && ancho > 0 && alto > 0)) return { x: 0, y: 0, ancho: 0, alto: 0 };
  const escala = Math.min(cajaAncho / ancho, cajaAlto / alto);
  const w = ancho * escala;
  const h = alto * escala;
  return { x: (cajaAncho - w) / 2, y: (cajaAlto - h) / 2, ancho: w, alto: h };
}

export const aPantalla = (p, r) => ({ x: r.x + p.x * r.ancho, y: r.y + p.y * r.alto });

// RF-45. Antes, la pelota usaba "estimada".
export const esEstimado = (x) => Boolean(x?.estimado ?? x?.estimada);

// x e y son el centro. Un aro estimado puede caer fuera de lo filmado.
export const enImagen = (p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

export const acotar = (v, min, max) => Math.min(max, Math.max(min, v));

// Índice del cuadro que se está viendo en ese instante: el último que ya empezó.
export function indiceEnTiempo(cuadros, segundo) {
  if (!cuadros?.length) return -1;
  const t = segundo + 0.002;
  let bajo = 0;
  let alto = cuadros.length - 1;
  while (bajo < alto) {
    const medio = Math.ceil((bajo + alto) / 2);
    if (cuadros[medio].segundo <= t) bajo = medio;
    else alto = medio - 1;
  }
  return bajo;
}

export function indiceMasCercano(cuadros, segundo) {
  const i = indiceEnTiempo(cuadros, segundo);
  if (i < 0 || i === cuadros.length - 1) return i;
  return Math.abs(cuadros[i + 1].segundo - segundo) < Math.abs(cuadros[i].segundo - segundo) ? i + 1 : i;
}

// Cuadro intermedio para la cámara lenta: mezcla dos cuadros analizados, con f de 0 (a) a 1 (b).
// Se mueven los puntos del cuerpo, la pelota y la cara; lo demás (silueta, manos, datos) es del más cercano.
const mezclar = (p, q, f) => (p && q && typeof p.x === 'number' && typeof q.x === 'number'
  ? { ...(f < 0.5 ? p : q), x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f } : (f < 0.5 ? p : q));
export function cuadroIntermedio(a, b, f) {
  if (!b || f <= 0) return a;
  if (f >= 1) return b;
  const cerca = f < 0.5 ? a : b;
  const puntos = a.puntos && b.puntos && a.puntos.length === b.puntos.length ? a.puntos.map((p, i) => mezclar(p, b.puntos[i], f)) : cerca.puntos;
  const pelota = a.pelota && b.pelota ? { ...mezclar(a.pelota, b.pelota, f), radio: a.pelota.radio + (b.pelota.radio - a.pelota.radio) * f } : cerca.pelota;
  let mirada = cerca.mirada;
  if (a.mirada && b.mirada) {
    const [dx, dy] = [a.mirada.dx + (b.mirada.dx - a.mirada.dx) * f, a.mirada.dy + (b.mirada.dy - a.mirada.dy) * f];
    const n = Math.hypot(dx, dy) || 1;
    mirada = { ...mezclar(a.mirada, b.mirada, f), dx: dx / n, dy: dy / n };
  }
  return { ...cerca, puntos, pelota, mirada, segundo: a.segundo + (b.segundo - a.segundo) * f };
}

// Instante a pedirle al navegador para que muestre ese cuadro y no el anterior:
// un poco después de su comienzo, sin llegar al siguiente.
export function tiempoDeBusqueda(cuadros, i) {
  const t = cuadros[i].segundo;
  const siguiente = cuadros[i + 1]?.segundo;
  return siguiente === undefined ? t : t + Math.min((siguiente - t) / 4, 0.008);
}

// Puntos del cuerpo de MediaPipe Pose (33).
export const SEGMENTOS = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [15, 19], [12, 14], [14, 16], [16, 20],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
];
export const PUNTOS_VISIBLES = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32];

// Puntos de la mano de MediaPipe Hands (21): muñeca, y cuatro por dedo desde el pulgar.
export const DEDOS = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
export const PALMA = [0, 5, 9, 13, 17, 0];

// Cuadrado del video, en sus píxeles, que muestra la mano de tiro ampliada.
// Con dedos, los rodea. Sin dedos, rodea la muñeca del cuerpo para ver igual la zona.
export function recorteMano({ cuadro, lado, ancho, alto }) {
  const px = (p) => ({ x: p.x * ancho, y: p.y * alto });
  const mano = manoDeTiro(cuadro, lado);
  let centro;
  let tamano;
  if (mano) {
    const p = mano.puntos.map(px);
    const [x1, x2, y1, y2] = [Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.y))];
    centro = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
    tamano = Math.max(x2 - x1, y2 - y1) * 1.6;
  } else {
    const c = cuadro?.puntos;
    const n = lado === 'izquierda' ? 0 : 1;
    if (!c || (c[15 + n].visibilidad ?? 0) < 0.5) return null;
    const [m, i, hombro, cadera] = [15 + n, 19 + n, 11 + n, 23 + n].map((k) => px(c[k]));
    centro = { x: (m.x + i.x) / 2, y: (m.y + i.y) / 2 };
    tamano = Math.hypot(hombro.x - cadera.x, hombro.y - cadera.y) * 0.7;
  }
  const l = acotar(tamano, 24, Math.min(ancho, alto));
  // Siempre dentro de la imagen: fuera de ella no hay nada que mostrar.
  return { x: acotar(centro.x - l / 2, 0, ancho - l), y: acotar(centro.y - l / 2, 0, alto - l), lado: l, mano };
}
export function manoDeTiro(cuadro, lado) {
  const manos = (cuadro?.manos ?? []).filter((m) => m.puntos?.length === 21);
  return manos.find((m) => m.lado === lado) ?? manos[0] ?? null;
}

// Arco del ángulo interno entre dos segmentos, en las mismas unidades que los puntos.
// Hay que darle píxeles: con coordenadas de 0 a 1 el ángulo saldría deformado.
export function arcoInterno(a, vertice, b) {
  const inicio = Math.atan2(a.y - vertice.y, a.x - vertice.x);
  let barrido = Math.atan2(b.y - vertice.y, b.x - vertice.x) - inicio;
  if (barrido > Math.PI) barrido -= 2 * Math.PI;
  if (barrido <= -Math.PI) barrido += 2 * Math.PI;
  return { inicio, barrido, medio: inicio + barrido / 2, grados: Math.abs(barrido) * 180 / Math.PI };
}
