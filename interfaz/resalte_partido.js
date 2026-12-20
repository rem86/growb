// Video en gris con lo que la app tuvo en cuenta en color (modo partido y análisis de juego): cada jugador con el
// borde del color de su equipo y la pelota. El gris es un filtro de CSS sobre el video; encima, un lienzo copia en
// color solo esas zonas del cuadro. Sin marcas cerca del instante, no se pinta nada encima.
import { h } from './dom.js';

const CERCA_S = 0.4; // distancia máxima entre el instante del video y la marca usada (pasada rápida: 3 por segundo)
const MARGEN = 0.06; // agranda un poco cada caja, para que no corte manos ni pies

// marcas: [{t, p: [[x, y, ancho, alto, equipo]], b: [x, y, radio] | null}], de 0 a 1. colores: color de cada equipo.
export function crearResalte(video, marcas, colores = []) {
  const lienzo = h('canvas', { clase: 'resalte-capa', 'aria-hidden': 'true' });
  const marco = h('div', { clase: 'resalte' }, video, lienzo);
  const hay = Array.isArray(marcas) && marcas.length > 0;
  let activo = hay;
  const boton = hay ? h('button', { type: 'button', clase: 'boton chico', 'aria-pressed': 'true', onclick: () => cambiar(!activo) }, 'Resaltar lo que miró la app') : null;
  const leyenda = hay ? h('p', { clase: 'ayuda' }, 'En color, los jugadores y la pelota que tuvo en cuenta la app. El borde es el color de su equipo; blanco si no lo pude saber.') : null;

  const cercana = (t) => {
    let a = 0, b = marcas.length - 1;
    while (a < b) { const m = (a + b) >> 1; if (marcas[m].t < t) a = m + 1; else b = m; }
    const cand = [marcas[a], marcas[a - 1]].filter(Boolean).sort((x, y) => Math.abs(x.t - t) - Math.abs(y.t - t))[0];
    return cand && Math.abs(cand.t - t) <= CERCA_S ? cand : null;
  };

  const dibujar = () => {
    const ctx = lienzo.getContext('2d');
    const cw = video.clientWidth, ch = video.clientHeight, vw = video.videoWidth, vh = video.videoHeight;
    const dpr = window.devicePixelRatio || 1;
    if (lienzo.width !== Math.round(cw * dpr) || lienzo.height !== Math.round(ch * dpr)) { lienzo.width = Math.round(cw * dpr); lienzo.height = Math.round(ch * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (!activo || !vw || !vh) return;
    const m = cercana(video.currentTime);
    if (!m) return;
    // Lugar de la imagen dentro del elemento (object-fit: contain).
    const s = Math.min(cw / vw, ch / vh), ox = (cw - vw * s) / 2, oy = (ch - vh * s) / 2;
    for (const [x, y, w, alto, e] of m.p) {
      const x0 = Math.max(0, x - MARGEN * w), y0 = Math.max(0, y - MARGEN * alto);
      const x1 = Math.min(1, x + w * (1 + MARGEN)), y1 = Math.min(1, y + alto * (1 + MARGEN));
      if (x1 <= x0 || y1 <= y0) continue;
      const [sx, sy, sw, sh] = [x0 * vw, y0 * vh, (x1 - x0) * vw, (y1 - y0) * vh];
      ctx.drawImage(video, sx, sy, sw, sh, ox + sx * s, oy + sy * s, sw * s, sh * s);
      ctx.lineWidth = 2;
      ctx.strokeStyle = e >= 0 && colores[e] ? colores[e] : '#ffffff';
      ctx.setLineDash(e >= 0 ? [] : [5, 4]);
      ctx.strokeRect(ox + sx * s, oy + sy * s, sw * s, sh * s);
    }
    if (m.b) {
      const [bx, by, br] = m.b;
      const cx = ox + bx * vw * s, cy = oy + by * vh * s, r = Math.max(6, 1.6 * br * vw * s);
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.clip();
      ctx.drawImage(video, 0, 0, vw, vh, ox, oy, vw * s, vh * s);
      ctx.restore();
      ctx.setLineDash([]); ctx.lineWidth = 2.5; ctx.strokeStyle = '#ff8a1f';
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.stroke();
    }
  };

  // Mientras se reproduce, un dibujo por cuadro del video (o por cuadro de pantalla, si el navegador no avisa).
  let pedido = null;
  const seguir = () => {
    dibujar();
    if (video.paused || video.ended) { pedido = null; return; }
    pedido = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(seguir) : requestAnimationFrame(seguir);
  };
  const arrancar = () => { if (pedido === null) seguir(); };
  if (hay) {
    video.addEventListener('play', arrancar);
    for (const ev of ['seeked', 'loadeddata', 'pause', 'timeupdate']) video.addEventListener(ev, () => { if (video.paused) dibujar(); });
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => dibujar()).observe(video);
  }

  const cambiar = (v) => {
    activo = v;
    video.classList.toggle('video-gris', activo);
    boton?.setAttribute('aria-pressed', String(activo));
    dibujar();
  };
  if (hay) video.classList.add('video-gris');

  return { elemento: h('div', { clase: 'resalte-bloque' }, marco, hay ? h('div', { clase: 'resalte-control' }, boton, leyenda) : null) };
}
