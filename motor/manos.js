// Mano de tiro con sus 21 puntos: acepta solo lo que coincide con el cuerpo y estima el resto (RF-40, RF-45).
import { HUECO_MAXIMO, MANOS, PUNTOS } from './constantes.js';
import { acotar, distancia } from './geometria.js';

const GUIAS = ['muneca', 'indice', 'menique', 'pulgar'];
const resta = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const giroEntre = (u, v) => Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y)) * 180 / Math.PI;

// Muñeca, índice, meñique y pulgar según el cuerpo, en píxeles. Sin la muñeca no hay dónde apoyar la mano.
function guias(cuadro, lado, ancho, alto) {
  const p = GUIAS.map((n) => cuadro.puntos?.[PUNTOS[lado][n]]);
  if (p.some((q) => !q) || p[0].visibilidad < 0.5) return null;
  return p.map((q) => ({ x: q.x * ancho, y: q.y * alto }));
}

// Recorte cuadrado alrededor de la mano, en píxeles, o null.
export function zonaDeMano(cuadro, { lado, ancho, alto, tronco }) {
  const g = guias(cuadro, lado, ancho, alto);
  if (!g) return null;
  const tamano = Math.min(MANOS.recorte * tronco, ancho, alto);
  const [x, y] = [(g[0].x + g[1].x) / 2, (g[0].y + g[1].y) / 2];
  return { x: acotar(x - tamano / 2, 0, ancho - tamano), y: acotar(y - tamano / 2, 0, alto - tamano), lado: tamano };
}

// El modelo a veces inventa manos sobre la pelota: tienen que nacer en la muñeca y apuntar como el antebrazo.
export function elegirMano(candidatas, cuadro, { lado, ancho, alto, tronco }) {
  const g = guias(cuadro, lado, ancho, alto);
  if (!g) return null;
  const hacia = resta({ x: (g[1].x + g[2].x) / 2, y: (g[1].y + g[2].y) / 2 }, g[0]);
  const buenas = candidatas.filter(({ puntos: p }) => {
    const palma = distancia(p[0], p[9]) / tronco;
    return distancia(p[0], g[0]) <= MANOS.cerca * tronco && palma >= MANOS.palma[0] && palma <= MANOS.palma[1] && giroEntre(resta(p[9], p[0]), hacia) <= MANOS.giro;
  });
  return buenas.sort((a, b) => distancia(a.puntos[0], g[0]) - distancia(b.puntos[0], g[0]))[0] ?? null;
}

// Lleva una forma ya vista a otro cuadro, con el desplazamiento, el giro y la escala que muestra el cuerpo.
function trasladar(puntos, de, a) {
  let [re, im, n] = [0, 0, 0];
  for (let k = 1; k < de.length; k += 1) {
    const [u, v] = [resta(de[k], de[0]), resta(a[k], a[0])];
    re += u.x * v.x + u.y * v.y; im += u.x * v.y - u.y * v.x; n += u.x * u.x + u.y * u.y;
  }
  const largo = Math.hypot(re, im);
  if (!(n > 0) || !(largo > 0)) return null;
  const escala = acotar(largo / n, 0.85, 1.18);
  const [c, s] = [re / largo * escala, im / largo * escala];
  return puntos.map((p) => { const u = resta(p, de[0]); return { x: a[0].x + c * u.x - s * u.y, y: a[0].y + s * u.x + c * u.y }; });
}

// vistas[i]: {confianza, puntos en píxeles} | null. Completa de desde a hasta (índices).
// → por cuadro: [{lado, confianza, estimado, puntos: 21 {x, y} entre 0 y 1}] o []
export function completarManos({ cuadros, vistas, lado, ancho, alto, desde, hasta }) {
  const t = cuadros.map((c) => c.segundo);
  const con = vistas.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  return cuadros.map((c, i) => {
    const armar = (puntos, confianza, estimado) => [{
      lado, confianza: Math.round(confianza * 100) / 100, estimado, puntos: puntos.map((p) => ({ x: p.x / ancho, y: p.y / alto })),
    }];
    if (vistas[i]) return armar(vistas[i].puntos, vistas[i].confianza, false);
    if (!con.length || i < desde || i > hasta) return [];
    const antes = con.filter((j) => j < i).at(-1);
    const despues = con.find((j) => j > i);
    if (antes !== undefined && despues !== undefined && t[despues] - t[antes] <= HUECO_MAXIMO) {
      const u = (t[i] - t[antes]) / (t[despues] - t[antes]);
      const puntos = vistas[antes].puntos.map((p, k) => ({ x: p.x + u * (vistas[despues].puntos[k].x - p.x), y: p.y + u * (vistas[despues].puntos[k].y - p.y) }));
      return armar(puntos, 0.7 * Math.min(vistas[antes].confianza, vistas[despues].confianza), true);
    }
    const base = antes ?? despues;
    const [de, a] = [guias(cuadros[base], lado, ancho, alto), guias(c, lado, ancho, alto)];
    const puntos = de && a && trasladar(vistas[base].puntos, de, a);
    return puntos ? armar(puntos, 0.5 * vistas[base].confianza * Math.exp(-Math.abs(t[i] - t[base])), true) : [];
  });
}
