// Cómo filmar, qué se asume y cómo se elige la categoría.
// Textos de docs/ejercicios/tiro_libre.md 0.5 (sección 2) y bandeja.md 0.1 (sección 3). El motor no los
// entrega: si cambia la ficha, hay que actualizarlos acá.
import { h } from './dom.js';
import { numero } from './formato.js';
import { planoFilmacion } from './arte.js';

// RF-06. La línea es una decisión del usuario (D-11), no una norma de la CAB.
export function condiciones(c, ejercicio = 'tiro_libre') {
  const pelota = c?.pelota?.texto ?? c?.pelota;
  const propias = typeof pelota === 'string' && c.aro_m ? `pelota ${pelota.replace(/^N/, 'n')} y aro a ${numero(c.aro_m)} m`
    : ['U9', 'U11'].includes(c?.cab) ? 'pelota n.º 5 y aro a 2,60 m' : 'la pelota y el aro de su categoría';
  if (ejercicio === 'defensa') return `Se asume el ejercicio de posición y desplazamiento, sin pelota.`;
  return ejercicio === 'bandeja' ? `Se asume una bandeja con ${propias}.` : `Se asume tiro desde la línea de tiro libre, con ${propias}.`;
}

const PASOS = [
  ['Ubicación', 'De costado, del lado de la mano que tira. Celular quieto y horizontal.'],
  ['Cámara', 'A unos 5 m del jugador y a la altura de su pecho, alrededor de 1 m.'],
  ['El tiro', 'Uno solo por video, desde la línea de tiro libre. Empezá un segundo antes y cortá cuando el jugador quede quieto.'],
  ['Tiene que verse', 'Los pies, todo el cuerpo, el brazo estirado y la pelota hasta que sale de la mano.'],
  ['Ayuda', 'Buena luz, nadie por delante y 60 cuadros por segundo, si el celular lo permite.'],
];

// Modo partido (D-27): se filma a mano; lo que más ayuda es que entre el aro y no hacer zoom.
const PASOS_PARTIDO = [
  ['Ubicación', 'Desde la tribuna o un costado de la cancha, lo más alto que puedas, con el celular horizontal.'],
  ['Cámara', 'En la mano está bien: seguí la jugada con movimientos suaves y sin zoom.'],
  ['Tiene que verse', 'El aro y los jugadores enteros, con los pies, cuando hay un tiro o una bandeja.'],
  ['Duración', 'Hasta 30 segundos por video. Filmá o recortá el partido en partes y analizá cada una.'],
  ['Autorización', 'Aparecen chicos de los dos equipos: hace falta la autorización de un adulto responsable por cada uno.'],
];

// Análisis de juego (D-28, ficha analisis_juego, como_filmar): lo que importa es ver a todos.
const PASOS_JUEGO = [
  ['Ubicación', 'Desde el costado de la cancha, a la altura de la mitad. Si podés, desde la tribuna, unos escalones arriba.'],
  ['Imagen', 'Celular horizontal y la imagen abierta: que entre media cancha entera, con todos los que atacan y defienden. Es más importante ver a todos que verlos grandes. Sin zoom.'],
  ['Cámara', 'Seguí el juego, no solo la pelota. Cuando cambia la posesión, girá despacio hacia el otro lado y no cortes.'],
  ['Duración', 'Hasta 30 segundos. Empezá un poco antes de la jugada que querés ver.'],
  ['Evitá', 'Filmar desde atrás del aro o contra una ventana: sin colores no hay equipos.'],
  ['Autorización', 'Aparecen chicos de los dos equipos: hace falta la autorización de un adulto responsable por cada uno.'],
];

const PASOS_DEFENSA = [
  ['Ubicación', 'De frente al jugador, centrado, con el celular quieto y horizontal, sin zoom y sin seguirlo.'],
  ['Cámara', 'A unos 4,5 m del jugador (entre 4 y 5) y a la altura de la cintura de un adulto, cerca de 1 m.'],
  ['El ejercicio', 'Sin pelota. Parado un segundo, baja a la posición y se queda dos segundos, se desliza de costado de una punta de la línea de tiro libre a la otra: ida, vuelta e ida. Termina en posición. En premini alcanza con ida y vuelta.'],
  ['Tiene que verse', 'Todo el cuerpo, con los pies, de punta a punta del recorrido. Que se mueva sobre la línea, sin acercarse ni alejarse de la cámara.'],
  ['Ayuda', 'Si no hay línea, dos conos a unos 3,5 m. Buena luz y nadie por delante.'],
];

const PASOS_BANDEJA = [
  ['Ubicación', 'De costado, del lado de la mano que lanza, mirando de frente el recorrido. Celular quieto y horizontal, sin zoom y sin seguir al jugador.'],
  ['Cámara', 'A unos 6 m del recorrido (entre 5 y 8) y a 1,2 a 1,5 m de altura.'],
  ['La bandeja', 'Una por video, llegando derecho al aro, paralelo a la línea lateral y por el lado de la mano. Empezá en el último bote y cortá un segundo después de la caída.'],
  ['Tiene que verse', 'El tablero y el aro, el último bote, los dos pasos y la caída. Los pies siempre dentro del cuadro.'],
  ['Ayuda', 'Buena luz, nadie debajo del aro ni en el camino, y 60 cuadros por segundo, si el celular lo permite.'],
];

export const guiaFilmacion = (ejercicio = 'tiro_libre') => h('div', { clase: 'guia' }, ejercicio === 'tiro_libre' && planoFilmacion(),
  ejercicio === 'tiro_libre' && h('p', { clase: 'ayuda' }, 'Vista desde arriba: el celular, en amarillo, va al costado del jugador, del lado de la mano que tira. Si es zurdo, va del otro lado.'),
  h('dl', { clase: 'datos' }, ({ bandeja: PASOS_BANDEJA, defensa: PASOS_DEFENSA, partido: PASOS_PARTIDO, juego: PASOS_JUEGO }[ejercicio] ?? PASOS).map(([t, d]) => h('div', null, h('dt', null, t), h('dd', null, d)))));
