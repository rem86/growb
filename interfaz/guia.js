// Cómo filmar, qué se asume y cómo se elige la categoría.
// Textos de docs/ejercicios/tiro_libre.md 0.5 (sección 2). El motor no los
// entrega: si cambia la ficha, hay que actualizarlos acá.
import { h } from './dom.js';
import { numero } from './formato.js';
import { planoFilmacion } from './arte.js';

// RF-06. La línea es una decisión del usuario (D-11), no una norma de la CAB.
export function condiciones(c) {
  const pelota = c?.pelota?.texto ?? c?.pelota;
  const propias = typeof pelota === 'string' && c.aro_m ? `pelota ${pelota.replace(/^N/, 'n')} y aro a ${numero(c.aro_m)} m`
    : ['U9', 'U11'].includes(c?.cab) ? 'pelota n.º 5 y aro a 2,60 m' : 'la pelota y el aro de su categoría';
  return `Se asume tiro desde la línea de tiro libre, con ${propias}.`;
}

const PASOS = [
  ['Ubicación', 'De costado, del lado de la mano que tira. Celular quieto y horizontal.'],
  ['Cámara', 'A unos 5 m del jugador y a la altura de su pecho, alrededor de 1 m.'],
  ['El tiro', 'Uno solo por video, desde la línea de tiro libre. Empezá un segundo antes y cortá cuando el jugador quede quieto.'],
  ['Tiene que verse', 'Los pies, todo el cuerpo, el brazo estirado y la pelota hasta que sale de la mano.'],
  ['Ayuda', 'Buena luz, nadie por delante y 60 cuadros por segundo, si el celular lo permite.'],
];

export const guiaFilmacion = () => h('div', { clase: 'guia' }, planoFilmacion(),
  h('p', { clase: 'ayuda' }, 'Vista desde arriba: el celular, en amarillo, va al costado del jugador, del lado de la mano que tira. Si es zurdo, va del otro lado.'),
  h('dl', { clase: 'datos' }, PASOS.map(([t, d]) => h('div', null, h('dt', null, t), h('dd', null, d)))));
