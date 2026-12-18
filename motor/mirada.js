// Hacia dónde apunta la cara en la imagen (RF-39). No son las pupilas. Función pura.
import { NARIZ, PUNTOS } from './constantes.js';
import { acotar, distancia, redondear } from './geometria.js';
import { visto } from './limpieza.js';

// De la oreja hacia el punto medio entre el ojo y la nariz: de perfil, uno queda apenas
// arriba y el otro apenas abajo de la línea horizontal de la cara [heurística].
export function calcularMiradas({ cuadros, ancho, alto, tronco }) {
  const px = (c, n) => (visto(c.puntos?.[n]) ? { x: c.puntos[n].x * ancho, y: c.puntos[n].y * alto, v: c.puntos[n].visibilidad } : null);
  const vistas = cuadros.map((c) => {
    const nariz = px(c, NARIZ);
    const lados = Object.values(PUNTOS).map((l) => [px(c, l.oreja), px(c, l.ojo)]).filter(([o, j]) => o && j);
    if (!nariz || !lados.length || !tronco) return null;
    const media = (k, e) => lados.reduce((n, l) => n + l[k][e], 0) / lados.length;
    const [oreja, ojo] = [{ x: media(0, 'x'), y: media(0, 'y') }, { x: media(1, 'x'), y: media(1, 'y') }];
    const [x, y] = [(ojo.x + nariz.x) / 2 - oreja.x, (ojo.y + nariz.y) / 2 - oreja.y];
    const largo = Math.hypot(x, y);
    // De frente a la cámara, la cara casi no tiene largo y no se sabe hacia dónde apunta.
    if (largo < 0.08 * tronco) return null;
    const visibilidad = Math.min(nariz.v, media(0, 'v'), media(1, 'v'));
    return { x: ojo.x / ancho, y: ojo.y / alto, dx: x / largo, dy: y / largo, confianza: redondear(visibilidad * acotar(distancia(oreja, nariz) / (0.2 * tronco), 0, 1), 2), estimado: false };
  });
  const t = cuadros.map((c) => c.segundo);
  return vistas.map((m, i) => {
    if (m) return m;
    let [a, b] = [i, i];
    while (a >= 0 && !vistas[a]) a -= 1;
    while (b < vistas.length && !vistas[b]) b += 1;
    if (a < 0 || b >= vistas.length || t[b] - t[a] > 0.5) return null;
    const u = (t[i] - t[a]) / (t[b] - t[a]);
    const e = (k) => vistas[a][k] + u * (vistas[b][k] - vistas[a][k]);
    const largo = Math.hypot(e('dx'), e('dy'));
    if (largo < 0.1) return null;
    return { x: e('x'), y: e('y'), dx: e('dx') / largo, dy: e('dy') / largo, confianza: redondear(Math.min(vistas[a].confianza, vistas[b].confianza) / 2, 2), estimado: true };
  });
}

// Grados entre la cara y la pelota en un cuadro, o null.
export function seguimiento({ mirada: m, pelota: p }, ancho, alto) {
  if (!m || !p) return null;
  const [x, y] = [(p.x - m.x) * ancho, (p.y - m.y) * alto];
  if (Math.hypot(x, y) < 1) return null;
  return Math.abs(Math.atan2(m.dx * y - m.dy * x, m.dx * x + m.dy * y)) * 180 / Math.PI;
}
