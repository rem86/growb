// Todo en píxeles: x e y normalizadas no tienen la misma escala si el cuadro no es cuadrado.

export const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Ángulo interno en b, en grados. Extendido = 180.
export function angulo(a, b, c) {
  const [ux, uy, vx, vy] = [a.x - b.x, a.y - b.y, c.x - b.x, c.y - b.y];
  if ((ux === 0 && uy === 0) || (vx === 0 && vy === 0)) return null;
  return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * 180 / Math.PI;
}

export function mediana(valores) {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export const acotar = (n, min, max) => Math.min(max, Math.max(min, n));

export function redondear(n, decimales) {
  const r = Number(n.toFixed(decimales));
  return r === 0 ? 0 : r; // evita -0
}
