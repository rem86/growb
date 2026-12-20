// Lo que vive solo mientras la página está abierta, y el acceso al motor.
import * as base from '../datos/base.js';
import { sinSilueta } from '../datos/intercambio.js';

export const sesion = {
  demo: false,
  motor: null,
  archivos: new Map(), // id del intento → video. Copia en memoria del que se guarda en el dispositivo.
  vista: null, // 'jugador' o 'entrenador' en el resultado; dura lo que dura la página
  sinGuardar: new Map(), // resultados que no entraron en el navegador (por ejemplo, sin espacio)
  pedido: null, // { grupo_edad, archivo, intento? }: lo que se va a analizar
};

export const esErrorGrowB = (e) => Boolean(sesion.motor?.ErrorGrowB && e instanceof sesion.motor.ErrorGrowB);
export const categorias = () => sesion.motor.categorias(new Date().getFullYear());
export const categoria = (id) => categorias().find((c) => c.grupo_edad === id) ?? null;

export function nombreCriterio(id) {
  for (const ejercicio of ['tiro_libre', 'bandeja', 'defensa']) { try { return sesion.motor.describirCriterio(id, undefined, ejercicio).nombre; } catch { /* el otro */ } }
  return id.replaceAll('_', ' ');
}

// Con los puntos alcanza: no hace falta el video (RF-05, CA-03).
export function evaluar(intento, puntos, grupo_edad) {
  const ejercicio = intento.ejercicio ?? 'tiro_libre';
  const r = sesion.motor.evaluar(puntos, { grupo_edad, ejercicio });
  const activas = new Map((r.geometrias ?? []).map((g) => [g.criterio_id, g.geometria]));
  return {
    intento: {
      ...intento, ejercicio, grupo_edad, mano: puntos.mano ?? null, duracion: puntos.duracion, version_motor: puntos.version_motor ?? null,
      version_criterios: r.mediciones_a_validar.find((m) => m.version_criterio)?.version_criterio ?? intento.version_criterios ?? null,
      liberacion: r.liberacion ?? null, fases: r.fases ?? null, no_medidos: r.no_medidos ?? [], analisis_fases: r.analisis_fases ?? null, aro: r.aro ?? puntos.aro ?? null, a_corregir: r.a_corregir ?? null, datos_sin_juicio: r.datos_sin_juicio ?? null, avisos: (r.avisos ?? []).map(({ codigo, mensaje }) => ({ codigo, mensaje })),
    },
    puntos, correcciones: r.correcciones.map((c) => ({ ...c, geometria: activas.get(c.criterio_id) ?? null })), mediciones: r.mediciones_a_validar,
  };
}

export async function obtener(id) {
  const d = sesion.sinGuardar.get(id) ?? await base.obtenerIntento(id);
  if (!d?.puntos || d.intento.analisis_fases) return d;
  // Análisis anterior a las fases con tilde: se completa con los puntos guardados, si el motor puede.
  try { return evaluar(d.intento, d.puntos, d.intento.grupo_edad); } catch (e) { console.warn(e); return d; }
}

export async function guardar(d, opciones) {
  const como = sesion.sinGuardar.has(d.intento.id) ? {} : opciones;
  try {
    // Las siluetas son lo que más ocupa: si no entra todo, se guarda sin ellas.
    await base.guardarIntento(d, como).catch((e) => {
      if (!d.puntos || como?.soloEvaluacion) throw e;
      return base.guardarIntento({ ...d, puntos: sinSilueta(d.puntos) }, como);
    });
    sesion.sinGuardar.delete(d.intento.id);
  } catch (e) {
    // El análisis puede haber tardado minutos: se muestra igual y se avisa.
    console.error(e);
    sesion.sinGuardar.set(d.intento.id, d);
  }
}

// El video del intento: el de la memoria o el guardado en el dispositivo. null si no hay.
export async function videoDe(id) {
  if (sesion.archivos.has(id)) return sesion.archivos.get(id);
  let video = null;
  try { video = await base.leerVideo(id); } catch (e) { console.warn(e); }
  if (video) sesion.archivos.set(id, video);
  return video;
}

// Devuelve si quedó guardado. Si no entra, sigue en memoria mientras la página esté abierta.
export async function guardarVideo(id, archivo) {
  sesion.archivos.set(id, archivo);
  try { await base.guardarVideo(id, archivo); return true; } catch (e) { console.warn(e); return false; }
}

export async function borrar(id) {
  if (!sesion.sinGuardar.delete(id)) await base.borrarIntento(id);
  sesion.archivos.delete(id);
}

// Deja el modelo en memoria para poder analizar sin conexión (RC-07, CA-01).
// estado: 'preparando' | 'listo' | 'error' | 'no_aplica'
export const preparacion = { estado: 'no_aplica', alCambiar: null };
export async function preparar() {
  if (!sesion.motor.prepararModelo || ['preparando', 'listo'].includes(preparacion.estado)) return;
  const poner = (e) => { preparacion.estado = e; preparacion.alCambiar?.(); };
  poner('preparando');
  try { await sesion.motor.prepararModelo(); poner('listo'); } catch (e) { console.error(e); poner('error'); }
}
