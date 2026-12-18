// Dibujo sobre el video: líneas del cuerpo, ángulos y pelota. Todo en píxeles de
// pantalla, para que el arco coincida con el ángulo aunque cambie el tamaño.
import { enImagen, esEstimado, DEDOS, PALMA, PUNTOS_VISIBLES, SEGMENTOS, aPantalla, acotar, arcoInterno } from './geometria.js';
import { conUnidad } from './formato.js';

const HALO = 'rgba(6, 33, 15, 0.9)';
const COLOR_PELOTA = '#ff8a3d';
const COLOR_MIRADA = '#5ff2e0';
const COLOR_MANO = '#b8ff5c';

// Cada trazo lleva un borde oscuro: se lee sobre piso claro, pasto o tribuna.
function conHalo(ctx, color, grosor, camino, extra = 3) {
  for (const [c, g] of [[HALO, grosor + extra], [color, grosor]]) {
    ctx.strokeStyle = c;
    ctx.lineWidth = g;
    ctx.beginPath();
    camino();
    ctx.stroke();
  }
}
// Articulaciones cuadradas, centradas en el punto exacto.
const cuadrado = (ctx, color, x, y, lado) => {
  for (const [c, l] of [[HALO, lado + 4], [color, lado]]) {
    ctx.fillStyle = c;
    ctx.fillRect(x - l / 2, y - l / 2, l, l);
  }
};

// RF-26. Las partes poco visibles van rayadas.
export function dibujarEsqueleto(ctx, puntos, r) {
  const p = puntos.map((q) => ({ ...aPantalla(q, r), v: q.visibilidad ?? 0 }));
  const grosor = Math.max(2.5, r.alto / 170);
  ctx.lineCap = 'round';
  for (const [a, b] of SEGMENTOS) {
    ctx.setLineDash(Math.min(p[a].v, p[b].v) < 0.5 ? [4, 7] : []);
    conHalo(ctx, '#ffffff', grosor, () => { ctx.moveTo(p[a].x, p[a].y); ctx.lineTo(p[b].x, p[b].y); });
  }
  ctx.setLineDash([]);
  for (const i of PUNTOS_VISIBLES) if (p[i].v >= 0.5) cuadrado(ctx, '#ffffff', p[i].x, p[i].y, grosor * 1.9);
}

// RF-38. Continuo donde se vio; punteado donde se estimó.
export function dibujarRecorrido(ctx, cuadros, r) {
  ctx.lineCap = 'round';
  for (let i = 1; i < cuadros.length; i += 1) {
    const [a, b] = [cuadros[i - 1].pelota, cuadros[i].pelota];
    if (!a || !b || cuadros[i].segundo - cuadros[i - 1].segundo > 0.2) continue;
    const [p, q] = [aPantalla(a, r), aPantalla(b, r)];
    if (esEstimado(a) || esEstimado(b)) {
      if (i % 2) for (const [c, l] of [[HALO, 6], [COLOR_PELOTA, 3.5]]) { ctx.fillStyle = c; ctx.fillRect(q.x - l / 2, q.y - l / 2, l, l); }
    } else conHalo(ctx, COLOR_PELOTA, 2, () => { ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }, 2);
  }
}

// RF-39. Dirección de la cara, no de las pupilas.
export function dibujarMirada(ctx, mirada, r, rotular) {
  if (!mirada) return;
  const a = aPantalla(mirada, r);
  const largo = Math.max(44, r.alto * 0.16);
  const b = { x: a.x + mirada.dx * largo, y: a.y + mirada.dy * largo };
  const giro = Math.atan2(mirada.dy, mirada.dx);
  const ala = (g) => ({ x: b.x - Math.cos(giro + g) * 13, y: b.y - Math.sin(giro + g) * 13 });
  ctx.lineCap = 'round';
  ctx.setLineDash(esEstimado(mirada) ? [4, 8] : []);
  conHalo(ctx, COLOR_MIRADA, 3.5, () => { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); });
  ctx.setLineDash([]);
  conHalo(ctx, COLOR_MIRADA, 3.5, () => { const [i, d] = [ala(0.55), ala(-0.55)]; ctx.moveTo(i.x, i.y); ctx.lineTo(b.x, b.y); ctx.lineTo(d.x, d.y); });
}

// RF-40. Palma y dedos. Las puntas van más grandes, para seguir cada dedo.
export function dibujarMano(ctx, mano, r, { grosor = 1.5, rotular = null } = {}) {
  const estimado = esEstimado(mano);
  const p = mano.puntos.map((q) => aPantalla(q, r));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(estimado ? [grosor * 1.5, grosor * 2.5] : []);
  for (const camino of [PALMA, ...DEDOS]) conHalo(ctx, COLOR_MANO, grosor, () => camino.forEach((n, i) => (i ? ctx.lineTo(p[n].x, p[n].y) : ctx.moveTo(p[n].x, p[n].y))), grosor);
  ctx.setLineDash([]);
  if (grosor > 2) p.forEach((q, i) => cuadrado(ctx, i && i % 4 === 0 ? '#ffd21f' : COLOR_MANO, q.x, q.y, i && i % 4 === 0 ? grosor * 3 : grosor * 1.8));
}

export function dibujarPelota(ctx, pelota, r, rotular) {
  if (!pelota) return;
  const c = aPantalla(pelota, r);
  const radio = Math.max(8, (pelota.radio ?? 0) * r.ancho);
  ctx.lineCap = 'butt';
  ctx.setLineDash(esEstimado(pelota) ? [6, 6] : []);
  conHalo(ctx, COLOR_PELOTA, 3, () => ctx.arc(c.x, c.y, radio, 0, Math.PI * 2));
  ctx.setLineDash([]);
}

// x e y son el centro. Punteado si se ubicó con la trayectoria de la pelota.
export function dibujarAro(ctx, aro, r, rotular) {
  if (!aro || !enImagen(aro)) return;
  const c = aPantalla(aro, r);
  const [rx, ry] = [Math.max(6, (aro.ancho * r.ancho) / 2), Math.max(3, (aro.alto * r.alto) / 2)];
  ctx.lineCap = 'butt';
  ctx.setLineDash(esEstimado(aro) ? [5, 5] : []);
  conHalo(ctx, COLOR_PELOTA, 2.5, () => ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2));
  ctx.setLineDash([]);
}

// Los valores se ubican sin pisarse: cada uno prueba lugares cercanos.
export function crearRotulos(ctx, r) {
  const puestos = [];
  return (texto, x, y, { color = '#ffffff', grande = false, chico = false } = {}) => {
    const alto = grande ? 26 : chico ? 14 : 17;
    ctx.font = `700 ${alto}px 'Pixelify Sans', system-ui, sans-serif`;
    const w = ctx.measureText(texto).width + 14;
    const h = alto + 10;
    const cx = acotar(x, r.x + w / 2 + 2, Math.max(r.x + w / 2 + 2, r.x + r.ancho - w / 2 - 2));
    const base = acotar(y, r.y + h / 2 + 2, Math.max(r.y + h / 2 + 2, r.y + r.alto - h / 2 - 2));
    const choca = (cy) => puestos.some((q) => Math.abs(q.x - cx) < (q.w + w) / 2 && Math.abs(q.y - cy) < (q.h + h) / 2);
    const cy = [0, 1, -1, 2, -2].map((n) => base + n * (h + 2)).find((v) => v >= r.y + h / 2 && v <= r.y + r.alto - h / 2 && !choca(v)) ?? base;
    puestos.push({ x: cx, y: cy, w, h });
    ctx.fillStyle = HALO;
    ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, cx, cy + 1);
  };
}

// RF-37: los puntos llegan del motor y se dibujan tal cual. El valor no se recalcula.
export function dibujarMedicion(ctx, { geometria, valor, unidad, estimado = false }, r, rotular, { color = '#ffd21f', destacada = false } = {}) {
  const p = geometria.puntos.map((q) => ({ ...aPantalla(q, r), nombre: q.nombre }));
  if (!p.length) return;
  const grosor = Math.max(destacada ? 4.5 : 3.5, r.alto / (destacada ? 110 : 140));
  ctx.lineCap = 'round';
  ctx.setLineDash(estimado ? [grosor, grosor * 2.2] : []);
  for (const [a, b] of geometria.segmentos) conHalo(ctx, color, grosor, () => { ctx.moveTo(p[a].x, p[a].y); ctx.lineTo(p[b].x, p[b].y); });
  ctx.setLineDash([]);
  for (const q of p) if (q.nombre !== 'pelota') cuadrado(ctx, color, q.x, q.y, grosor * 2);
  const texto = `${conUnidad(valor, unidad)}`;

  // Una velocidad se mide sobre un ángulo, pero no es ese ángulo: va sin arco.
  if (geometria.tipo === 'angulo' && p.length === 3 && unidad !== 'grados') {
    rotular(texto, p[1].x, p[1].y - 34, { color, grande: destacada });
    return;
  }
  if (geometria.tipo === 'angulo' && p.length === 3) {
    const [a, vertice, b] = p;
    const arco = arcoInterno(a, vertice, b);
    const radio = Math.max(14, 0.4 * Math.min(Math.hypot(a.x - vertice.x, a.y - vertice.y), Math.hypot(b.x - vertice.x, b.y - vertice.y)));
    conHalo(ctx, color, 3, () => ctx.arc(vertice.x, vertice.y, radio, arco.inicio, arco.inicio + arco.barrido, arco.barrido < 0));
    const lejos = radio + (destacada ? 38 : 28);
    rotular(texto, vertice.x + Math.cos(arco.medio) * lejos, vertice.y + Math.sin(arco.medio) * lejos, { color, grande: destacada });
    return;
  }
  if (geometria.tipo === 'altura') {
    const [ojo, pelota] = ['ojo', 'pelota'].map((n) => p.find((q) => q.nombre === n));
    if (ojo) {
      ctx.setLineDash([9, 8]);
      conHalo(ctx, color, 2.5, () => { ctx.moveTo(r.x, ojo.y); ctx.lineTo(r.x + r.ancho, ojo.y); });
      ctx.setLineDash([]);
    }
    if (ojo && pelota) conHalo(ctx, color, 3, () => { ctx.moveTo(pelota.x, ojo.y); ctx.lineTo(pelota.x, pelota.y); });
    const ancla = pelota ?? ojo ?? p[0];
    rotular(texto, ancla.x, ancla.y - 34, { color, grande: destacada });
    return;
  }
  // Inclinación: se compara con la vertical que pasa por el punto más bajo.
  const abajo = p.reduce((m, q) => (q.y > m.y ? q : m));
  const arriba = p.reduce((m, q) => (q.y < m.y ? q : m));
  if (arriba !== abajo) {
    ctx.setLineDash([5, 6]);
    conHalo(ctx, color, 2, () => { ctx.moveTo(abajo.x, abajo.y); ctx.lineTo(abajo.x, arriba.y); });
    ctx.setLineDash([]);
  }
  rotular(texto, (abajo.x + arriba.x) / 2 - 34, (abajo.y + arriba.y) / 2, { color, grande: destacada });
}
