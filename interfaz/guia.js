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
  return ejercicio === 'bandeja' ? `Se asume una bandeja con ${propias}.` : `Se asume tiro desde la línea de tiro libre, con ${propias}.`;
}

const PASOS = [
  ['Ubicación', 'De costado, del lado de la mano que tira. Celular quieto y horizontal.'],
  ['Cámara', 'A unos 5 m del jugador y a la altura de su pecho, alrededor de 1 m.'],
  ['El tiro', 'Uno solo por video, desde la línea de tiro libre. Empezá un segundo antes y cortá cuando el jugador quede quieto.'],
  ['Tiene que verse', 'Los pies, todo el cuerpo, el brazo estirado y la pelota hasta que sale de la mano.'],
  ['Ayuda', 'Buena luz, nadie por delante y 60 cuadros por segundo, si el celular lo permite.'],
];

const PASOS_BANDEJA = [
  ['Ubicación', 'De costado, del lado de la mano que lanza, mirando de frente el recorrido. Celular quieto y horizontal, sin zoom y sin seguir al jugador.'],
  ['Cámara', 'A unos 6 m del recorrido (entre 5 y 8) y a 1,2 a 1,5 m de altura.'],
  ['La bandeja', 'Una por video, llegando derecho al aro, paralelo a la línea lateral y por el lado de la mano. Empezá en el último bote y cortá un segundo después de la caída.'],
  ['Tiene que verse', 'El tablero y el aro, el último bote, los dos pasos y la caída. Los pies siempre dentro del cuadro.'],
  ['Ayuda', 'Buena luz, nadie debajo del aro ni en el camino, y 60 cuadros por segundo, si el celular lo permite.'],
];

export const guiaFilmacion = (ejercicio = 'tiro_libre') => h('div', { clase: 'guia' }, ejercicio !== 'bandeja' && planoFilmacion(),
  ejercicio !== 'bandeja' && h('p', { clase: 'ayuda' }, 'Vista desde arriba: el celular, en amarillo, va al costado del jugador, del lado de la mano que tira. Si es zurdo, va del otro lado.'),
  h('dl', { clase: 'datos' }, (ejercicio === 'bandeja' ? PASOS_BANDEJA : PASOS).map(([t, d]) => h('div', null, h('dt', null, t), h('dd', null, d)))));
