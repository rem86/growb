// Recorre un video cuadro por cuadro con sus tiempos reales. Corre en la página principal:
// cada búsqueda cede el control, así que la pantalla sigue respondiendo entre cuadros.
import {
  DURACION_MAXIMA, DURACION_MINIMA, INTERVALO_MINIMO, LADO_ANALISIS, LADO_MINIMO, TAMANO_MAXIMO,
} from './constantes.js';
import { ErrorGrowB } from './errores.js';
import { contarHuecos, intervaloDe, planificar } from './tiempos.js';

export const revisarCancelado = (senal) => {
  if (senal?.aborted) throw new ErrorGrowB('cancelado', 'Se canceló el análisis.');
};

export function revisarArchivo(archivo) {
  if (!archivo || typeof archivo.size !== 'number' || archivo.size === 0) throw new ErrorGrowB('archivo_invalido', 'El archivo está vacío o no se puede leer. Elegí otro video.');
  if (archivo.type && !archivo.type.startsWith('video/')) throw new ErrorGrowB('formato_no_compatible', 'El archivo elegido no es un video.');
  if (archivo.size > TAMANO_MAXIMO) throw new ErrorGrowB('archivo_grande', `El video pesa demasiado: el máximo es ${Math.round(TAMANO_MAXIMO / 1048576)} MB. Recortalo para que quede un solo tiro.`);
}

const ilegible = () => new ErrorGrowB('formato_no_compatible', 'Este navegador no puede leer el video. Probá con otro navegador o grabalo en formato MP4 (H.264); en iPhone: Ajustes, Cámara, Formatos, "Más compatible".');

const ahora = () => globalThis.performance?.now() ?? Date.now();

// Todo lo que toca el navegador está acá, para poder probar el resto sin él.
const navegador = {
  crear(archivo) {
    const video = document.createElement('video');
    Object.assign(video, { muted: true, playsInline: true, preload: 'auto', src: URL.createObjectURL(archivo) });
    video.setAttribute('aria-hidden', 'true');
    // Algunos navegadores no decodifican un video que no está en la página.
    Object.assign(video.style, { position: 'fixed', left: '0', top: '0', width: '2px', height: '2px', opacity: '0.01', pointerEvents: 'none' });
    document.body.append(video);
    return video;
  },
  liberar(video) {
    const url = video.src;
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
    URL.revokeObjectURL(url);
  },
  crearLienzo(ancho, alto) {
    const lienzo = Object.assign(document.createElement('canvas'), { width: ancho, height: alto });
    const muestra = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    const [c, m] = [lienzo.getContext('2d', { alpha: false }), muestra.getContext('2d', { alpha: false, willReadFrequently: true })];
    return {
      elemento: lienzo,
      // drawImage aplica la rotación del video, igual que videoWidth y videoHeight.
      dibujar: (video) => c.drawImage(video, 0, 0, ancho, alto),
      firma: () => { m.drawImage(lienzo, 0, 0, 64, 64); return m.getImageData(0, 0, 64, 64).data; },
      liberar: () => { for (const l of [lienzo, muestra]) { l.width = 0; l.height = 0; } },
    };
  },
  oculta: () => document.hidden,
  alVolver: (f) => { document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); },
};

// Espera un evento. Falla si el video da error, se cancela o pasa el tiempo.
function esperar(video, evento, { senal, ms, alVencer }) {
  return new Promise((ok, mal) => {
    const fin = (f) => (v) => {
      clearTimeout(reloj);
      video.removeEventListener(evento, bien);
      video.removeEventListener('error', error);
      senal?.removeEventListener('abort', cancelar);
      f(v);
    };
    const bien = fin(ok);
    const error = fin(() => mal(ilegible()));
    const cancelar = fin(() => { try { revisarCancelado({ aborted: true }); } catch (e) { mal(e); } });
    const reloj = setTimeout(fin(() => (alVencer ? ok(alVencer()) : mal(ilegible()))), ms);
    video.addEventListener(evento, bien);
    video.addEventListener('error', error);
    senal?.addEventListener('abort', cancelar);
  });
}

function esperarVisible(entorno, senal) {
  if (!entorno.oculta()) return null;
  return new Promise((ok) => {
    const fin = () => {
      if (entorno.oculta() && !senal?.aborted) return;
      quitar();
      senal?.removeEventListener('abort', fin);
      ok();
    };
    const quitar = entorno.alVolver(fin);
    senal?.addEventListener('abort', fin);
  });
}

// Reproduce una vez y anota el tiempo real de cada cuadro mostrado. Puede perder cuadros: los completa planificar().
async function relevar(video, { senal, alAvanzar }) {
  const marcas = [];
  let pedido = 0;
  const anotar = (_, datos) => {
    marcas.push(datos.mediaTime);
    alAvanzar(datos.mediaTime / video.duration);
    pedido = video.requestVideoFrameCallback(anotar);
  };
  pedido = video.requestVideoFrameCallback(anotar);
  try {
    const fin = esperar(video, 'ended', { senal, ms: (video.duration * 2 + 3) * 1000, alVencer: () => null });
    fin.catch(() => {});
    // Si el navegador no permite reproducir (por ejemplo, con ahorro de batería), se sigue solo con búsquedas.
    // Al doble de velocidad alcanza: los cuadros que se pierden se completan después.
    try { video.playbackRate = 2; } catch { /* a velocidad normal */ }
    const puede = await video.play().then(() => true, () => false);
    if (puede) await fin;
  } finally {
    video.cancelVideoFrameCallback(pedido);
    video.pause();
    video.playbackRate = 1;
  }
  return marcas;
}

// Lleva el video a t y devuelve el tiempo real del cuadro mostrado, o null si el navegador no lo informa.
async function buscar(video, t, { senal, conTiempo, entorno }) {
  let real = null;
  let pedido = 0;
  let avisar = () => {};
  if (conTiempo) {
    const anotar = (_, datos) => {
      if (datos.mediaTime <= t + 0.002) real = datos.mediaTime;
      pedido = video.requestVideoFrameCallback(anotar);
      avisar();
    };
    pedido = video.requestVideoFrameCallback(anotar);
  }
  for (let intento = 1; ; intento += 1) {
    // Con la página tapada, el navegador puede no responder: se espera a que vuelva y se repite.
    const tapada = entorno.oculta();
    await esperarVisible(entorno, senal);
    revisarCancelado(senal);
    const listo = esperar(video, 'seeked', { senal, ms: 8000, alVencer: () => 'vencido' });
    video.currentTime = t;
    if (await listo !== 'vencido') break;
    if (intento >= 3 && !tapada && !entorno.oculta()) throw ilegible();
  }
  if (conTiempo) {
    const llego = () => real !== null && t - real < 0.1;
    if (!llego()) {
      await new Promise((ok) => {
        const reloj = setTimeout(ok, 150);
        avisar = () => { if (llego()) { clearTimeout(reloj); ok(); } };
      });
    }
    video.cancelVideoFrameCallback(pedido);
  }
  return real;
}

const iguales = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);

// Hace hasta tres cosas, siempre en orden de tiempo:
// 1. alMuestrear(lienzo), en unos pocos cuadros repartidos (muestras), y al final alEmpezar();
// 2. alCuadro(lienzo, segundo), una vez por cuadro distinto;
// 3. alTerminar({tiempos, revisar}), donde revisar(indices, f) vuelve a mostrar esos cuadros: f(lienzo, indice).
export async function leerVideo(archivo, {
  alAbrir = () => {}, muestras = 0, alMuestrear, alEmpezar = () => {}, alCuadro, alTerminar, alAvanzar = () => {}, senal, entorno = navegador,
}) {
  revisarArchivo(archivo);
  revisarCancelado(senal);
  const video = entorno.crear(archivo);
  let lienzo = null;
  try {
    if (video.readyState < 2) await esperar(video, 'loadeddata', { senal, ms: 20000 });
    if (!video.videoWidth || !video.videoHeight) throw ilegible();
    if (!Number.isFinite(video.duration)) {
      // Algunos archivos no traen la duración: buscar muy lejos obliga a calcularla.
      const listo = esperar(video, 'seeked', { senal, ms: 8000 });
      video.currentTime = 1e6;
      await listo;
    }
    const { duration: duracion, videoWidth, videoHeight } = video;
    if (!Number.isFinite(duracion)) throw ilegible();
    if (duracion > DURACION_MAXIMA + 0.5) throw new ErrorGrowB('video_largo', `El video dura más de ${DURACION_MAXIMA} segundos. Recortalo para que quede un solo tiro.`);
    if (duracion < DURACION_MINIMA) throw new ErrorGrowB('video_corto', 'El video es muy corto. Empezá a filmar un segundo antes del tiro y seguí hasta que el jugador quede quieto.');
    if (Math.min(videoWidth, videoHeight) < LADO_MINIMO) throw new ErrorGrowB('resolucion_baja', 'El video tiene muy poca definición para medir. Elegí el original, sin comprimir.');

    const escala = Math.min(1, LADO_ANALISIS / Math.max(videoWidth, videoHeight));
    lienzo = entorno.crearLienzo(Math.round(videoWidth * escala), Math.round(videoHeight * escala));
    alAbrir({ ancho: videoWidth, alto: videoHeight, lienzo: lienzo.elemento });

    const ms = { relevamiento: 0, busqueda: 0, dibujo: 0, repaso: 0 };
    let reloj = ahora();
    const anotar = (etapa) => { const t = ahora(); ms[etapa] += t - reloj; reloj = t; };
    const puedeMedir = typeof video.requestVideoFrameCallback === 'function';
    await esperarVisible(entorno, senal);
    const marcas = puedeMedir ? await relevar(video, { senal, alAvanzar: (f) => alAvanzar(0.06 * Math.min(1, f)) }) : [];
    let intervalo = intervaloDe(marcas);

    // ¿La reproducción salteó cuadros siempre al mismo ritmo? Se busca entre dos marcas vecinas.
    const medio = marcas.length >> 1;
    for (const i of marcas.length > 8 ? [medio - 2, medio, medio + 2] : []) {
      const paso = marcas[i + 1] - marcas[i];
      if (paso < 1.5 * INTERVALO_MINIMO) continue;
      const real = await buscar(video, marcas[i] + 0.8 * paso, { senal, conTiempo: true, entorno });
      if (real !== null && real > marcas[i] + 0.002) intervalo = Math.max(INTERVALO_MINIMO, Math.min(intervalo, real - marcas[i], marcas[i + 1] - real));
    }

    const plan = planificar(marcas, duracion, intervalo);
    anotar('relevamiento');
    const ir = (t) => buscar(video, Math.min(t + 0.3 * intervalo, duracion - 1e-4), { senal, conTiempo: puedeMedir, entorno });
    for (let k = 0; k < Math.min(muestras, plan.length); k += 1) {
      await ir(plan[Math.floor((k + 0.5) * plan.length / muestras)]);
      lienzo.dibujar(video);
      alMuestrear(lienzo.elemento);
    }
    await alEmpezar();
    const tiempos = [];
    let [repetidos, aproximados] = [0, 0];
    for (let i = 0; i < plan.length; i += 1) {
      revisarCancelado(senal);
      await esperarVisible(entorno, senal);
      reloj = ahora();
      const real = await ir(plan[i]);
      anotar('busqueda');
      const segundo = real ?? plan[i];
      const previo = tiempos.at(-1) ?? -Infinity;
      let repetido = segundo <= previo + 5e-4;
      if (!repetido) {
        // Sin tiempo informado, dos imágenes idénticas son el mismo cuadro. Comparar es lento: solo si hace falta.
        const firma = real === null && tiempos.length ? lienzo.firma() : null;
        lienzo.dibujar(video);
        if (real === null) {
          repetido = Boolean(firma && iguales(firma, lienzo.firma()));
          if (!repetido) aproximados += 1;
        }
        anotar('dibujo');
      }
      if (repetido) repetidos += 1;
      else { alCuadro(lienzo.elemento, segundo); tiempos.push(segundo); }
      alAvanzar(0.06 + (alTerminar ? 0.49 : 0.94) * ((i + 1) / plan.length));
    }
    revisarCancelado(senal);
    if (tiempos.length < 2) throw ilegible();
    const revisar = async (indices, f) => {
      for (let k = 0; k < indices.length; k += 1) {
        revisarCancelado(senal);
        await esperarVisible(entorno, senal);
        reloj = ahora();
        const t = tiempos[indices[k]];
        let real = await ir(t);
        if (real !== null && Math.abs(real - t) > 0.005) real = await ir(t);
        // Si el navegador muestra otro cuadro, no se mide: los puntos no coincidirían.
        const coincide = real === null || Math.abs(real - t) <= 0.005;
        if (coincide) lienzo.dibujar(video);
        anotar('repaso');
        if (coincide) f(lienzo.elemento, indices[k]);
        alAvanzar(0.55 + 0.45 * ((k + 1) / indices.length));
      }
    };
    await alTerminar?.({ tiempos, revisar });
    return {
      duracion, ancho: videoWidth, alto: videoHeight, tiempos, ms,
      lectura: { cuadros: tiempos.length, repetidos_descartados: repetidos, tiempos_aproximados: aproximados, huecos: contarHuecos(tiempos) },
    };
  } finally {
    lienzo?.liberar();
    entorno.liberar(video);
  }
}
