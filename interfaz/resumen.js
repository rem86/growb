// Primer nivel del resultado: lo que cualquiera entiende de un vistazo (RF-21, RF-22, RF-25).
// Lo que salió bien y, como mucho, las correcciones que admite la categoría, con las palabras de la ficha para esa edad.
// Con vista 'jugador' le habla al jugador: sin números, sin certeza y con el ejercicio a la vista.
// Con vista 'entrenador' es el mismo contenido, y el detalle (fases, mediciones, gráfico) queda para quien lo abra.
import { festejo, icono } from './arte.js';
import { cambiar, h } from './dom.js';
import { lista, nombreFase, segundos } from './formato.js';
import { criteriosDe, paraEmpezar } from './logica.js';

// Lo mejor para destacar: un criterio principal que salió bien y tiene texto para el jugador.
export function loQueSalioBien(fases) {
  const bien = criteriosDe(fases).filter((c) => c.estado === 'bien' && c.textos?.si_sale_bien);
  return bien.sort((a, b) => (a.peso === 'secundario') - (b.peso === 'secundario') || (a.prioridad ?? 99) - (b.prioridad ?? 99))[0] ?? null;
}

// alMostrar(criterio): lleva el video a esa medición y la dibuja.
export function crearResumen({ nombreCriterio, alMostrar }) {
  const elemento = h('section', { clase: 'resumen' });

  const verEnVideo = (c) => typeof c.momento?.segundo === 'number'
    && h('button', { type: 'button', clase: 'boton chico', onclick: () => alMostrar(c) }, `Ver en el video, ${segundos(c.momento.segundo)}`);

  function correccion(c, i, total, jugador) {
    const t = c.textos ?? {};
    const practicar = t.ejercicio_correctivo && h('p', null, h('strong', null, 'Para practicar: '), t.ejercicio_correctivo);
    return h('li', { clase: 'consejo' },
      h('h4', null, total > 1 ? `${i + 1}. ` : '', t.que ?? c.nombre ?? nombreCriterio(c.criterio_id)),
      t.como && h('p', { clase: 'consejo-como' }, t.como),
      verEnVideo(c),
      jugador && practicar && h('div', { clase: 'practicar' }, practicar),
      jugador
        ? t.por_que && h('details', null, h('summary', null, '¿Por qué?'), h('p', null, t.por_que))
        : (t.por_que || practicar) && h('details', null, h('summary', null, 'Por qué, y cómo practicarlo'), t.por_que && h('p', null, t.por_que), practicar));
  }

  function poner(fases, { maximo = 1, elegidas = null, vista = 'entrenador', ejercicio = 'tiro_libre' } = {}) {
    const T = {
      tiro_libre: { proximo: 'Para el próximo tiro', seguir: '¡No hay nada para cambiar! Seguí tirando así.', nada: 'No hay nada para corregir en este tiro. Repetilo igual: con un solo tiro no se saca una conclusión.', noVio: 'Con este video no pudimos ver bien tu tiro.' },
      bandeja: { proximo: 'Para la próxima bandeja', seguir: '¡No hay nada para cambiar! Seguí haciéndola así.', nada: 'No hay nada para corregir en esta bandeja. Repetila igual: con un solo intento no se saca una conclusión.', noVio: 'Con este video no pudimos ver bien tu bandeja.' },
      defensa: { proximo: 'Para la próxima vez', seguir: '¡No hay nada para cambiar! Seguí defendiendo así.', nada: 'No hay nada para corregir en esta defensa. Repetila igual: con un solo intento no se saca una conclusión.', noVio: 'Con este video no pudimos ver bien cómo defendés.' },
    }[ejercicio] ?? null;
    const textos = T ?? { proximo: 'Para la próxima vez', seguir: '¡No hay nada para cambiar!', nada: 'No hay nada para corregir.', noVio: 'Con este video no pudimos verte bien.' };
    const proximo = textos.proximo;
    const jugador = vista === 'jugador';
    const bien = loQueSalioBien(fases);
    const corregir = paraEmpezar(fases, maximo, elegidas);
    const conTilde = fases.filter((f) => f.estado === 'bien');
    const medido = criteriosDe(fases).some((c) => typeof c.valor === 'number');
    const orientativo = fases.some((f) => f.orientativo) && (bien || corregir.length > 0);
    elemento.toggleAttribute('data-jugador', jugador);
    cambiar(elemento,
      h('h2', null, icono('globo'), jugador ? '¿Cómo te salió?' : 'En pocas palabras'),
      conTilde.length > 0 && h('p', { clase: 'logro' }, festejo(), h('span', null, `¡Muy bien en ${lista(conTilde.map((f) => nombreFase(f.fase).toLowerCase()))}!`)),
      bien && h('div', { clase: 'consejo bien' }, h('h3', null, jugador ? 'Lo que hiciste bien' : 'Lo que salió bien'), h('p', null, bien.textos.si_sale_bien), verEnVideo(bien)),
      corregir.length > 0 && h('div', { clase: 'consejos' },
        h('h3', null, jugador
          ? (corregir.length > 1 ? `${proximo}, probá esto, de a una cosa por vez` : `${proximo}, probá esto`)
          : (corregir.length > 1 ? `${proximo}, de a una por vez` : `${proximo}, una sola cosa`)),
        !jugador && h('p', { clase: 'ayuda' }, 'Está escrito para el jugador, con palabras de su edad. Lo ve así en la vista del jugador.'),
        h('ol', null, corregir.map((c, i) => correccion(c, i, corregir.length, jugador)))),
      !corregir.length && medido && h('p', null, jugador ? textos.seguir : textos.nada),
      !medido && h('p', null, jugador ? `${textos.noVio} Pedile a tu entrenador que te filme otra vez.` : 'En este video no se pudo medir lo suficiente para dar un consejo. Abajo está lo que sí se vio, y cómo filmar el próximo.'),
      orientativo && (jugador
        ? h('p', { clase: 'orientativo' }, 'Son consejos para probar. Tu entrenador te dice si te sirven.')
        : h('p', { clase: 'orientativo' }, h('strong', null, 'Orientativo, a validar.'), ' Los rangos son una propuesta y un entrenador todavía tiene que confirmarlos. El jugador los ve como consejos para probar.')));
  }

  return { elemento, poner };
}
