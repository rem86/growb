// Modo partido (D-27, docs/ejercicios/partido.md): analizar el video y mostrar la lista de jugadas.
// La app no reconoce quién es cada jugador y no evalúa la técnica: es una lista para ver cada jugada.
import { crearResalte } from '../resalte_partido.js';
import * as base from '../../datos/base.js';
import { aviso, cambiar, confirmarBorrado, h } from '../dom.js';
import { escenaAnalisis, icono } from '../arte.js';
import { certeza, fechaYHora, nombreCategoria, numero } from '../formato.js';
import { categoria, esErrorGrowB, sesion } from '../sesion.js';

const BLOQUES = 16;
const NOMBRES = { tiro_libre: 'Tiro libre', tiro: 'Tiro', bandeja: 'Bandeja', defensa_balon: 'Defensa' };
const SUBTIPOS = { con_salto: 'Tiro con salto', sin_salto: 'Tiro sin salto', cerca_del_aro: 'Tiro cerca del aro', dos_pies: 'Bandeja con dos pies' };
const TEXTOS = {
  encabezado: 'Encontré estas jugadas. La app no evalúa si estuvieron bien: es una lista para verlas una por una.',
  aviso_fijo: 'La app no reconoce quién es cada jugador. Agrupa por color de camiseta.',
  seccion_defensa: 'Momentos de defensa: son más difíciles de reconocer con la cámara en mano. Revisalos.',
  poco_segura: 'La app no está segura de esta jugada. Mirala.',
  lista_vacia: 'No encontré jugadas en este video. Revisá los avisos: puede que la cámara no mostrara el aro o la pelota.',
  minuto: 'Tiempo del video, no el reloj del partido.',
};

export const minuto = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const nombreJugada = (j) => SUBTIPOS[j.subtipo] ?? NOMBRES[j.tipo] ?? j.tipo;

// ---- Analizar ----
export async function analizarPartido(ctx) {
  const p = sesion.pedido;
  // También el análisis de juego (D-28): usa la misma lectura del video y guarda el resultado con modo 'juego'.
  const juego = p?.modo === 'juego';
  if (!p?.archivo || !p.grupo_edad || (p.modo !== 'partido' && !juego) || !await base.leerAjuste('uso_autorizado')) return ctx.ir('#/', { reemplazar: true });
  const zona = h('div', { clase: 'analisis' });
  let control = null;
  async function correr() {
    control = new AbortController();
    const { signal } = control;
    const bloques = Array.from({ length: BLOQUES }, () => h('span'));
    const barra = h('div', { clase: 'carga', role: 'progressbar', 'aria-label': 'Avance del análisis', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bloques);
    const porcentaje = h('p', { clase: 'avance' }, '');
    cambiar(zona, escenaAnalisis(), h('h2', null, 'Mirando el partido, cuadro por cuadro'), barra, porcentaje,
      h('p', null, 'El video se procesa en este dispositivo. No se envía a ningún lado.'),
      h('p', { clase: 'ayuda' }, 'Dejá esta pantalla abierta. Tarda unos minutos: varios segundos por cada segundo de video.'),
      h('button', { type: 'button', clase: 'boton ancho', onclick: () => { control.abort(); ctx.ir('#/', { reemplazar: true }); } }, 'Cancelar'));
    let activa = null;
    navigator.wakeLock?.request('screen').then((w) => { if (signal.aborted) w.release(); else activa = w; }, () => {});
    try {
      const r = await sesion.motor[juego ? 'analizarJuegoVideo' : 'analizarPartido'](p.archivo, {
        grupo_edad: p.grupo_edad, senal: signal,
        alAvanzar: ({ fraccion }) => {
          if (signal.aborted || !Number.isFinite(fraccion)) return;
          const v = Math.round(100 * fraccion);
          barra.setAttribute('aria-valuenow', String(v));
          bloques.forEach((b, i) => { b.className = i < Math.floor((v / 100) * BLOQUES) ? 'lleno' : ''; });
          porcentaje.textContent = `${numero(v, 0)} %`;
        },
      });
      if (signal.aborted) return;
      const partido = { id: base.nuevoId(), fecha: new Date().toISOString(), grupo_edad: p.grupo_edad, modo: juego ? 'juego' : 'partido', ...r };
      await base.guardarPartido(partido);
      sesion.archivos.set(partido.id, p.archivo);
      try { await base.guardarVideo(partido.id, p.archivo); } catch (e) { console.warn(e); }
      sesion.pedido = null;
      ctx.ir(`#/${juego ? 'juego' : 'partido'}/${partido.id}`, { reemplazar: true });
    } catch (e) {
      if (signal.aborted) return;
      if (!esErrorGrowB(e)) console.error(e);
      const titulo = h('h2', { tabindex: '-1' }, 'Probemos de nuevo');
      cambiar(zona, titulo, aviso('error', h('p', null, esErrorGrowB(e) ? e.message : 'El análisis se cortó por un problema de la app, no del video. Probá otra vez.')),
        h('div', { clase: 'acciones' }, h('button', { type: 'button', clase: 'boton principal', onclick: correr }, 'Reintentar'), h('a', { href: '#/', clase: 'boton' }, 'Elegir otro video')));
      titulo.focus();
    } finally { activa?.release().catch(() => {}); }
  }
  return { titulo: juego ? 'Analizando el juego' : 'Analizando el partido', subtitulo: nombreCategoria(categoria(p.grupo_edad)), contenido: zona, alMostrar: () => { correr(); }, alSalir: () => control?.abort() };
}

// ---- Lista de jugadas ----
export async function verPartido(ctx) {
  const partido = await base.obtenerPartido(ctx.params.id);
  if (!partido || partido.modo === 'juego') return ctx.noExiste();
  let video = sesion.archivos.get(partido.id) ?? null;
  if (!video) { try { video = await base.leerVideo(partido.id); } catch (e) { console.warn(e); } }
  const reproductor = video ? h('video', { clase: 'video-partido', controls: true, playsinline: true, preload: 'metadata', src: URL.createObjectURL(video) }) : null;
  // Video en gris con lo que miró la app en color (pedido del usuario).
  const resalte = reproductor ? crearResalte(reproductor, partido.marcas, (partido.equipos ?? []).map((e) => e.muestra_color)) : null;
  let fin = null;
  reproductor?.addEventListener('timeupdate', () => { if (fin !== null && reproductor.currentTime >= fin) { reproductor.pause(); fin = null; } });
  const ver = (j) => {
    if (!reproductor) return;
    const [a, b] = j.ventana_mostrar_s;
    reproductor.currentTime = a; fin = b;
    reproductor.scrollIntoView({ block: 'nearest' });
    reproductor.play().catch(() => {});
  };
  // El color se pone por CSSOM: la política de seguridad no permite estilos escritos en el HTML.
  const muestra = (color) => { const m = h('span', { clase: 'muestra-color', 'aria-hidden': 'true' }); m.style.backgroundColor = color; return m; };
  const equipo = (e) => (e ? h('span', { clase: 'equipo' }, muestra(e.muestra_color), e.nombre) : h('span', { clase: 'equipo' }, 'Sin equipo'));
  // Lo que no se vio (un tiro sin aro a la vista) va en contorno punteado; con certeza baja, la frase de la ficha.
  const item = (j) => h('li', { clase: j.forma === 'vuelo_sin_aro' ? 'jugada no-vista' : 'jugada' },
    h('div', null, h('strong', null, nombreJugada(j)), ' ', h('span', { clase: 'minuto' }, minuto(j.momento_clave_s))),
    h('div', { clase: 'ayuda' }, equipo(j.equipo), j.tipo === 'defensa_balon' && j.equipo_rival ? h('span', null, ' contra ', equipo(j.equipo_rival)) : null, ` · Certeza ${certeza(j.certeza).texto}`),
    j.certeza < 0.5 && h('div', { clase: 'ayuda' }, TEXTOS.poco_segura),
    reproductor && h('button', { type: 'button', clase: 'boton chico', onclick: () => ver(j) }, `Ver en el video, ${minuto(j.ventana_mostrar_s[0])}`));
  // Una sola lista con su certeza (D-28, ficha 0.3). Los partidos guardados antes, con "posibles", van también a la lista.
  const defensa = partido.jugadas.filter((j) => j.seccion === 'defensa');
  const principal = partido.jugadas.filter((j) => j.seccion !== 'defensa');
  const borrar = async () => {
    if (!await confirmarBorrado('¿Borrar este partido?', 'Se borran la lista de jugadas y el video de este dispositivo. No se puede deshacer.')) return;
    await base.borrarPartido(partido.id);
    sesion.archivos.delete(partido.id);
    ctx.ir('#/', { reemplazar: true });
  };
  return {
    titulo: 'Jugadas del partido', subtitulo: `${nombreCategoria(categoria(partido.grupo_edad))}. ${fechaYHora(partido.fecha)}`, volver: { href: '#/', texto: 'Inicio' },
    contenido: [
      resalte?.elemento ?? h('p', { clase: 'ayuda' }, 'El video no está guardado en este dispositivo: se ve solo la lista.'),
      h('section', null, h('h2', null, icono('lupa'), 'Lo que encontré'),
        h('p', null, TEXTOS.encabezado), h('p', { clase: 'ayuda' }, TEXTOS.aviso_fijo), h('p', { clase: 'ayuda' }, TEXTOS.minuto),
        partido.avisos.length > 0 && aviso('info', ...partido.avisos.map((a) => h('p', null, a.texto))),
        partido.tramos_sin_vista.length > 0 && h('p', { clase: 'ayuda' }, partido.tramos_sin_vista.map((t) => `Entre ${minuto(t.inicio)} y ${minuto(t.fin)} la cámara no mostraba el juego: ahí no pude buscar.`).join(' ')),
        principal.length ? h('ol', { clase: 'jugadas' }, principal.map(item)) : h('p', { clase: 'vacio' }, TEXTOS.lista_vacia)),
      defensa.length > 0 && h('details', { clase: 'nivel' }, h('summary', null, h('span', null, `Momentos de defensa (${defensa.length})`)), h('p', { clase: 'ayuda' }, TEXTOS.seccion_defensa), h('ol', { clase: 'jugadas' }, defensa.map(item))),
      h('section', null, h('button', { type: 'button', clase: 'boton peligro ancho', onclick: ctx.seguro(borrar) }, 'Borrar este partido')),
    ],
  };
}
