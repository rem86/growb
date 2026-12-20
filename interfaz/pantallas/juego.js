// Análisis de juego (D-28, docs/ejercicios/analisis_juego.md): cómo jugó cada color de camiseta.
// El sujeto es siempre el equipo, nunca un chico. Lo que se sugiere trabajar se muestra como consejo para probar.
import { crearResalte } from '../resalte_partido.js';
import * as base from '../../datos/base.js';
import { aviso, cambiar, confirmarBorrado, h } from '../dom.js';
import { icono } from '../arte.js';
import { certeza, fechaYHora, nombreCategoria } from '../formato.js';
import { categoria, sesion } from '../sesion.js';
import { minuto } from './partido.js';

const NOMBRES = { marca: 'Marca en defensa', presion_balon: 'Presión al que tiene la pelota', ocupacion_ataque: 'Espacios en el ataque', transicion_defensiva: 'Vuelta después de perder la pelota' };

export async function verJuego(ctx) {
  const juego = await base.obtenerPartido(ctx.params.id);
  if (!juego || juego.modo !== 'juego') return ctx.noExiste();
  let video = sesion.archivos.get(juego.id) ?? null;
  if (!video) { try { video = await base.leerVideo(juego.id); } catch (e) { console.warn(e); } }
  const reproductor = video ? h('video', { clase: 'video-partido', controls: true, playsinline: true, preload: 'metadata', src: URL.createObjectURL(video) }) : null;
  // Video en gris con lo que miró la app en color (pedido del usuario).
  const resalte = reproductor ? crearResalte(reproductor, juego.marcas, (juego.equipos ?? []).map((e) => e.muestra_color)) : null;
  let fin = null;
  reproductor?.addEventListener('timeupdate', () => { if (fin !== null && reproductor.currentTime >= fin) { reproductor.pause(); fin = null; } });
  const ver = (a, b) => {
    if (!reproductor) return;
    reproductor.currentTime = Math.max(0, a); fin = b;
    reproductor.scrollIntoView({ block: 'nearest' });
    reproductor.play().catch(() => {});
  };
  // El color se pone por CSSOM: la política de seguridad no permite estilos escritos en el HTML.
  const muestra = (color) => { const m = h('span', { clase: 'muestra-color', 'aria-hidden': 'true' }); m.style.backgroundColor = color; return m; };
  const equipo = (e) => h('span', { clase: 'equipo' }, muestra(e.muestra_color), e.nombre);
  const botonVer = (o) => o.momento && reproductor && h('button', { type: 'button', clase: 'boton chico', onclick: () => ver(o.momento.inicio_s - 1, o.momento.fin_s + 1) }, `Ver en el video, ${minuto(Math.max(0, o.momento.inicio_s - 1))}`);

  const paraMirar = (o) => h('li', { clase: 'jugada' },
    h('div', null, h('strong', null, NOMBRES[o.observacion_id] ?? o.observacion_id)),
    h('div', { clase: 'ayuda' }, equipo(o.equipo), ` · Certeza ${certeza(o.medicion.certeza).texto}`),
    h('p', null, o.que), o.como && h('p', null, h('strong', null, 'Para probar: '), o.como),
    (o.por_que || o.ejercicio_correctivo) && h('details', null, h('summary', null, 'Por qué, y cómo practicarlo'), o.por_que && h('p', null, o.por_que), o.ejercicio_correctivo && h('p', null, o.ejercicio_correctivo)),
    botonVer(o));
  const descriptiva = (o) => h('li', { clase: 'jugada' },
    h('div', null, h('strong', null, NOMBRES[o.observacion_id] ?? o.observacion_id)),
    h('div', { clase: 'ayuda' }, equipo(o.equipo), ` · Certeza ${certeza(o.medicion.certeza).texto}`),
    h('p', null, o.que), botonVer(o));
  const sinMirar = (o) => h('li', null, h('strong', null, `${NOMBRES[o.observacion_id] ?? o.observacion_id}, ${o.equipo.nombre}: `), o.motivo_no_evaluable);

  // Línea de tiempo: quién atacaba en cada tramo del video.
  const linea = () => {
    if (!juego.linea.length || !juego.duracion) return null;
    const barra = h('div', { clase: 'linea-juego', role: 'img', 'aria-label': 'Quién tenía la pelota a lo largo del video' });
    for (const tr of juego.linea) {
      const s = h('span', { title: `${tr.equipo ? tr.equipo.nombre : 'Pelota dividida'}: ${minuto(tr.inicio_s)} a ${minuto(tr.fin_s)}` });
      s.style.flexGrow = String(Math.max(0.01, tr.fin_s - tr.inicio_s));
      if (tr.equipo) s.style.backgroundColor = tr.equipo.muestra_color;
      barra.append(s);
    }
    return h('div', null, barra, h('p', { clase: 'ayuda' }, 'Cada color, cuando ese equipo tenía la pelota. Gris: pelota dividida o sin vista.'));
  };

  // Filtro por color: los dos equipos, o uno.
  let filtro = null;
  const zona = h('div');
  const pintar = () => {
    const obs = juego.observaciones.filter((o) => !filtro || o.equipo.id === filtro);
    const [pm, de, ne] = ['para_mirar', 'descriptiva', 'no_evaluable'].map((e) => obs.filter((o) => o.estado === e));
    cambiar(zona,
      h('section', null, h('h2', null, icono('lupa'), 'Para mirar'),
        pm.length ? [h('p', { clase: 'ayuda' }, 'Son consejos para probar: los confirma el entrenador. Hablan del equipo, no de un jugador.'), h('ol', { clase: 'jugadas' }, pm.map(paraMirar))]
          : h('p', { clase: 'vacio' }, juego.textos?.sin_observaciones || 'En este video no encontré nada para marcar.')),
      de.length > 0 && h('section', null, h('h2', null, 'Lo que pasó'), h('ol', { clase: 'jugadas' }, de.map(descriptiva))),
      ne.length > 0 && h('details', { clase: 'nivel' }, h('summary', null, h('span', null, `Lo que no pude mirar (${ne.length})`)), h('ul', null, ne.map(sinMirar))));
  };
  const botonesFiltro = juego.equipos.length === 2 && h('div', { clase: 'filtro-equipos', role: 'group', 'aria-label': 'Mostrar' },
    [{ id: null, texto: 'Los dos' }, ...juego.equipos.map((e) => ({ id: e.id, texto: e.nombre, color: e.muestra_color }))].map((b) => {
      const boton = h('button', { type: 'button', clase: 'boton chico', 'aria-pressed': String(b.id === filtro) }, b.color ? muestra(b.color) : null, b.texto);
      boton.addEventListener('click', () => { filtro = b.id; for (const x of boton.parentElement.children) x.setAttribute('aria-pressed', String(x === boton)); pintar(); });
      return boton;
    }));
  pintar();

  const borrar = async () => {
    if (!await confirmarBorrado('¿Borrar este análisis?', 'Se borran el análisis y el video de este dispositivo. No se puede deshacer.')) return;
    await base.borrarPartido(juego.id);
    sesion.archivos.delete(juego.id);
    ctx.ir('#/', { reemplazar: true });
  };
  return {
    titulo: 'Análisis de juego', subtitulo: `${nombreCategoria(categoria(juego.grupo_edad))}. ${fechaYHora(juego.fecha)}`, volver: { href: '#/', texto: 'Inicio' },
    contenido: [
      resalte?.elemento ?? h('p', { clase: 'ayuda' }, 'El video no está guardado en este dispositivo: se ve solo el análisis.'),
      h('section', null,
        juego.textos?.encabezado && h('p', null, juego.textos.encabezado),
        ...(juego.textos?.aviso_fijo ?? []).map((t) => h('p', { clase: 'ayuda' }, t)),
        juego.avisos.length > 0 && aviso('info', ...juego.avisos.map((a) => h('p', null, a.texto))),
        linea(), botonesFiltro),
      zona,
      h('section', null, h('button', { type: 'button', clase: 'boton peligro ancho', onclick: ctx.seguro(borrar) }, 'Borrar este análisis')),
    ],
  };
}
