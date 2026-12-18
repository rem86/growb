// Vuelo de la pelota: parábola con la gravedad conocida. La escala sale del diámetro reglamentario,
// así que todo lo que está en metros es aproximado. Funciones puras.
import { acotar, distancia, mediana, redondear } from './geometria.js';

const GRAVEDAD = 9.81; // m/s²

// s: series preparadas; salida: cuadro. → {t0, x, y, vx, vy, g, metros, error, usados, primero, ultimo} | null
// Posiciones y velocidades en píxeles; metros: metros por píxel.
export function ajustarVuelo(s, salida, diametro) {
  const usados = [];
  for (let i = salida; i < s.t.length && s.t[i] - s.t[salida] <= 0.6; i += 1) {
    const p = s.pelota(i);
    if (!p || p.estimado) continue;
    const previo = usados.at(-1);
    // Si deja de subir y cambia de rumbo de golpe, ya tocó algo.
    if (previo && usados.length > 2) {
      const b = usados.at(-2);
      const [ax, bx] = [(previo.x - b.x) / (previo.t - b.t), (p.x - previo.x) / (s.t[i] - previo.t)];
      if (Math.sign(ax) !== Math.sign(bx) && Math.abs(ax - bx) > 3 * s.tronco) break;
    }
    usados.push({ ...p, t: s.t[i], i });
  }
  if (usados.length < 4 || usados.at(-1).t - usados[0].t < 0.08) return null;
  const metros = diametro / (2 * mediana(usados.map((p) => p.radio)));
  const g = GRAVEDAD / metros;
  const t0 = usados[0].t;
  const n = usados.length;
  const recta = (valores) => {
    const u = usados.map((p) => p.t - t0);
    const [mu, mv] = [u.reduce((a, b) => a + b, 0) / n, valores.reduce((a, b) => a + b, 0) / n];
    const pendiente = u.reduce((a, x, k) => a + (x - mu) * (valores[k] - mv), 0) / u.reduce((a, x) => a + (x - mu) ** 2, 0);
    return [mv - pendiente * mu, pendiente];
  };
  const [x, vx] = recta(usados.map((p) => p.x));
  const [y, vy] = recta(usados.map((p) => p.y - g * (p.t - t0) ** 2 / 2));
  const v = { t0, x, y, vx, vy, g, metros, usados: n, primero: usados[0].i, ultimo: usados.at(-1).i };
  v.error = Math.sqrt(usados.reduce((a, p) => a + distancia(p, posicionEn(v, p.t)) ** 2, 0) / n) / s.tronco;
  return v.vy < 0 && v.error < 0.15 ? v : null;
}

export function posicionEn(v, t) {
  const u = t - v.t0;
  return { x: v.x + v.vx * u, y: v.y + v.vy * u + v.g * u * u / 2 };
}

// Rapidez al salir (m/s) y ángulo respecto del piso (grados).
export const rapidezEn = (v, t) => Math.hypot(v.vx, v.vy + v.g * (t - v.t0)) * v.metros;
export const anguloEn = (v, t) => Math.atan2(-(v.vy + v.g * (t - v.t0)), Math.abs(v.vx)) * 180 / Math.PI;

// Dónde estaría el aro: el punto en que la parábola baja a la altura reglamentaria, medida desde el piso del jugador.
// Supone que jugador y aro están a la misma distancia de la cámara (filmado de costado).
// → {x, y, ancho, alto, confianza, estimado: true} en fracciones del cuadro (x, y: centro).
// Puede quedar fuera de 0 a 1: el aro no está en la imagen.
export function estimarAro(v, piso, { altura, diametro }, tamano) {
  const y = piso - altura / v.metros;
  const d = v.vy ** 2 - 2 * v.g * (v.y - y);
  if (!(d >= 0)) return null; // con esa velocidad no llega a la altura del aro
  const u = (-v.vy + Math.sqrt(d)) / v.g;
  const x = v.x + v.vx * u;
  const [w, h] = [diametro / v.metros, 0.2 * diametro / v.metros];
  // Se estira mucho lo visto: cuanto más corto el tramo, menos seguro.
  const tramo = acotar(0.04 * v.usados, 0, 0.4);
  return { x: x / tamano.ancho, y: y / tamano.alto, ancho: w / tamano.ancho, alto: h / tamano.alto, confianza: redondear(tramo * acotar(1 - v.error / 0.15, 0.1, 1), 2), estimado: true };
}

// Agrega la pelota estimada después de la última vez que se vio, mientras siga en la imagen y por encima de la salida.
export function prolongar(v, cuadros, { ancho, alto }) {
  const ultima = cuadros[v.ultimo].pelota;
  let sigue = true;
  return cuadros.map((c, i) => {
    if (i <= v.ultimo || !sigue) return c;
    const p = posicionEn(v, c.segundo);
    const pasado = c.segundo - cuadros[v.ultimo].segundo;
    if (c.pelota || pasado > 0.6 || p.y > v.y || p.x < 0 || p.x > ancho || p.y < 0) { sigue = false; return c; }
    return { ...c, pelota: { x: p.x / ancho, y: p.y / alto, radio: ultima.radio, confianza: redondear(0.5 * ultima.confianza * Math.exp(-3 * pasado), 2), estimado: true } };
  });
}
