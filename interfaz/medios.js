// Dos fuentes de imagen con la misma forma: un archivo de video y un reloj con
// dibujo propio (demostración, o esqueleto guardado cuando no está el video).
// Forma: { elemento, listo, tamano(), segundo(), duracion(), reproduciendo(), hayImagen(),
//          ir(s), reproducir(), pausar(), velocidad(v), captar(s, lienzo), alMostrar, alCambiarEstado, destruir() }
// captar(s, lienzo): copia en el lienzo la imagen del instante s. La usa la cámara lenta.
import { h } from './dom.js';

export class ErrorVideo extends Error {}

export function medioVideo(archivo) {
  const url = URL.createObjectURL(archivo);
  const video = h('video', { playsinline: true, 'webkit-playsinline': true, muted: true, preload: 'auto', disablepictureinpicture: true, 'aria-hidden': 'true', tabindex: '-1' });
  video.muted = true;
  const medio = { elemento: video, alMostrar: null, alCambiarEstado: null };
  let vivo = true;
  let pendiente = null;
  let buscando = false;

  medio.listo = new Promise((ok, mal) => {
    const reloj = setTimeout(() => mal(new ErrorVideo('El video tarda demasiado en abrirse. Probá de nuevo o elegí otro archivo.')), 20000);
    video.addEventListener('loadedmetadata', () => {
      clearTimeout(reloj);
      if (video.videoWidth) ok(); else mal(new ErrorVideo('El archivo no tiene imagen. Elegí otro video.'));
    }, { once: true });
    video.addEventListener('error', () => {
      clearTimeout(reloj);
      mal(new ErrorVideo('Este navegador no puede abrir el video. Probá con otro archivo o grabalo en formato compatible (MP4).'));
    }, { once: true });
  });
  medio.listo.catch(() => {});
  video.src = url;

  const buscar = () => {
    if (pendiente === null || video.readyState < 1) return;
    buscando = true;
    const destino = pendiente;
    pendiente = null;
    if (Math.abs(video.currentTime - destino) < 1e-4 && video.readyState >= 2) { buscando = false; medio.alMostrar?.(video.currentTime, false); return; }
    video.currentTime = destino;
  };
  video.addEventListener('seeked', () => {
    buscando = false;
    if (pendiente !== null) buscar(); else medio.alMostrar?.(video.currentTime, false);
  });
  video.addEventListener('loadeddata', () => medio.alMostrar?.(video.currentTime, false));
  for (const e of ['play', 'pause', 'ended']) video.addEventListener(e, () => medio.alCambiarEstado?.());

  // Mientras se reproduce: el tiempo exacto del cuadro mostrado, si el navegador lo informa.
  const conCuadro = typeof video.requestVideoFrameCallback === 'function';
  const seguir = (_ahora, datos) => {
    if (!vivo || video.paused) return;
    medio.alMostrar?.(datos?.mediaTime ?? video.currentTime, true);
    agendar();
  };
  const agendar = () => (conCuadro ? video.requestVideoFrameCallback(seguir) : requestAnimationFrame(() => seguir()));
  video.addEventListener('play', agendar);

  return Object.assign(medio, {
    tamano: () => ({ ancho: video.videoWidth, alto: video.videoHeight }),
    segundo: () => video.currentTime,
    duracion: () => (Number.isFinite(video.duration) ? video.duration : 0),
    reproduciendo: () => !video.paused && !video.ended,
    hayImagen: () => video.readyState >= 2,
    ir(s) { pendiente = Math.max(0, s); if (!buscando) buscar(); },
    reproducir: () => video.play().catch(() => medio.alCambiarEstado?.()),
    pausar: () => video.pause(),
    velocidad: (v) => { video.playbackRate = v; },
    captar(s, lienzo) {
      return new Promise((ok) => {
        let hecho = false;
        const fin = () => {
          if (hecho) return;
          hecho = true;
          video.removeEventListener('seeked', fin);
          clearTimeout(reloj);
          if (vivo && video.readyState >= 2) lienzo.getContext('2d').drawImage(video, 0, 0, lienzo.width, lienzo.height);
          ok();
        };
        const reloj = setTimeout(fin, 1500);
        if (Math.abs(video.currentTime - s) < 1e-4 && video.readyState >= 2) { fin(); return; }
        video.addEventListener('seeked', fin);
        buscando = true;
        video.currentTime = s;
      });
    },
    destruir() {
      vivo = false;
      medio.alMostrar = null;
      medio.alCambiarEstado = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    },
  });
}

export function medioDibujado({ ancho, alto, duracion, dibujar }) {
  const lienzo = h('canvas', { width: ancho, height: alto, 'aria-hidden': 'true' });
  const ctx = lienzo.getContext('2d');
  let t = 0;
  let marcha = null;
  let rapidez = 1;
  const medio = { elemento: lienzo, listo: Promise.resolve(), alMostrar: null, alCambiarEstado: null };
  const mostrar = (enMarcha) => { dibujar(ctx, t); medio.alMostrar?.(t, enMarcha); };
  return Object.assign(medio, {
    tamano: () => ({ ancho, alto }),
    segundo: () => t,
    duracion: () => duracion,
    reproduciendo: () => marcha !== null,
    hayImagen: () => true,
    ir(s) { t = Math.min(duracion, Math.max(0, s)); mostrar(false); },
    reproducir() {
      if (marcha !== null) return;
      if (t >= duracion - 0.01) t = 0;
      let antes = performance.now();
      const paso = (ahora) => {
        t = Math.min(duracion, t + Math.max(0, ((ahora - antes) / 1000) * rapidez));
        antes = ahora;
        if (t >= duracion) marcha = null; else marcha = requestAnimationFrame(paso);
        mostrar(marcha !== null);
        if (marcha === null) medio.alCambiarEstado?.();
      };
      marcha = requestAnimationFrame(paso);
      medio.alCambiarEstado?.();
    },
    pausar() { if (marcha !== null) cancelAnimationFrame(marcha); marcha = null; medio.alCambiarEstado?.(); },
    velocidad: (v) => { rapidez = v; },
    captar(s, lienzo) {
      const c = lienzo.getContext('2d');
      c.save();
      c.scale(lienzo.width / ancho, lienzo.height / alto);
      dibujar(c, Math.min(duracion, Math.max(0, s)));
      c.restore();
      return Promise.resolve();
    },
    destruir() { if (marcha !== null) cancelAnimationFrame(marcha); marcha = null; medio.alMostrar = null; medio.alCambiarEstado = null; },
  });
}

export function crearMedio(archivo, puntos) {
  if (archivo?.crearMedio) return archivo.crearMedio();
  if (archivo) return medioVideo(archivo);
  return medioDibujado({
    ancho: puntos.ancho, alto: puntos.alto, duracion: puntos.duracion,
    dibujar(ctx) { ctx.fillStyle = '#12351f'; ctx.fillRect(0, 0, puntos.ancho, puntos.alto); },
  });
}
