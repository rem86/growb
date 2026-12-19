// Las cinco fases con su tilde (RF-41, RF-42). Segundo nivel del resultado: lo primero está en resumen.js.
import { iconoEstado } from './arte.js';
import { cambiar, h, idUnico } from './dom.js';
import { conUnidad, nombreDimension, nombreEstado, nombreFase, objetivo, QUE_ES_TORSO, segundos, usaTorso } from './formato.js';
import { QUE_DICE, bloqueConfianza } from './confianza.js';
import { bloqueReferencia } from './referencias.js';
import { criteriosDe } from './logica.js';

const marca = (x, escala) => iconoEstado(x.estado, x.estimado, escala);
const rotulo = (x) => h('span', { clase: 'estado' }, nombreEstado(x.estado, x.estimado));
// Lo que no se juzga por el ejercicio (no por el video), como el pie en un despegue con los dos pies.
const noSeJuzga = (c) => Boolean(c.no_es_video) && c.estado === 'sin_dato';

const EXPLICA_ESTIMADO = 'Lo que va punteado o en contorno no se vio bien: lo calculamos con lo que sí se vio.';

// alIr(segundo): lleva el video. alMostrar(criterio): además, dibuja esa medición.
export function crearFases({ nombreCriterio, alIr, alMostrar }) {
  const abiertas = new Set(); // se conservan al cambiar de categoría
  const botones = new Map();
  const tarjetas = new Map();
  const elemento = h('section', { clase: 'fases-tiro' });

  function alternar(f, forzar) {
    const { boton, detalle } = botones.get(f.fase);
    const abrir = forzar ?? !abiertas.has(f.fase);
    if (abrir) abiertas.add(f.fase); else abiertas.delete(f.fase);
    boton.setAttribute('aria-expanded', String(abrir));
    detalle.hidden = !abrir;
    if (typeof f.inicio === 'number') alIr(f.inicio);
  }

  function tarjetaFase(f, i) {
    const id = idUnico('fase');
    const detalle = h('div', { clase: 'fase-detalle', id, hidden: !abiertas.has(f.fase) },
      typeof f.inicio !== 'number' && h('p', null, 'No pudimos ubicar esta fase en el video.'),
      f.dimensiones.filter((d) => d.estado !== 'no_aplica' || d.criterios.length).map((d) => h('section', { clase: 'dimension' }, h('h4', null, nombreDimension(d.dimension), ': ', nombreEstado(d.estado, d.estimado).toLowerCase()),
        d.criterios.length ? h('ul', { clase: 'criterios' }, d.criterios.map((c) => criterio(c, f))) : h('p', { clase: 'ayuda' }, d.motivo))));
    const boton = h('button', { type: 'button', clase: 'fase-boton', 'aria-expanded': String(abiertas.has(f.fase)), 'aria-controls': id, onclick: () => alternar(f) },
      marca(f, 4), h('span', { clase: 'fase-titulo' }, h('span', { clase: 'fase-nombre' }, `${i + 1}. ${nombreFase(f.fase)}`), ' ', rotulo(f)));
    const tarjeta = h('li', { clase: 'fase' }, h('h3', null, boton),
      h('ul', { clase: 'dimensiones', 'aria-label': `Las tres partes de ${nombreFase(f.fase)}` }, f.dimensiones.map((d) => h('li', { clase: d.estado === 'no_aplica' ? 'gris' : null }, marca(d, 2), h('span', { clase: 'dimension-nombre' }, nombreDimension(d.dimension)), ' ', rotulo(d)))), detalle);
    botones.set(f.fase, { boton, detalle });
    tarjetas.set(f.fase, tarjeta);
    return tarjeta;
  }

  function criterio(c, f) {
    const t = c.textos;
    const mejorar = c.estado === 'a_mejorar';
    const medido = typeof c.valor === 'number';
    const tolera = typeof c.tolerancia === 'number' && c.tolerancia > 0 ? `, con ${conUnidad(c.tolerancia, c.unidad)} de tolerancia` : '';
    const nombre = c.nombre ?? nombreCriterio(c.criterio_id);
    return h('li', { clase: 'criterio' },
      h('div', { clase: 'criterio-cabeza' }, noSeJuzga(c) ? iconoEstado('no_aplica', false, 2) : marca(c, 2), h('div', null, h('h5', null, nombre), noSeJuzga(c) ? h('span', { clase: 'estado' }, 'No se juzga') : rotulo(c), !c.orientativo && f.orientativo && h('span', null, ' Criterio ya validado.'))),
      medido && h('p', { clase: 'medida' }, h('strong', null, conUnidad(c.valor, c.unidad, c.criterio_id)), Array.isArray(c.objetivo) && h('span', null, `Rango: ${objetivo(c.objetivo, c.unidad, c.criterio_id)}${tolera}`)),
      medido && usaTorso(c.unidad) && h('p', { clase: 'ayuda' }, QUE_ES_TORSO),
      medido && bloqueConfianza(c),
      medido && bloqueReferencia(c),
      c.estado === 'bien' && t.si_sale_bien && h('p', null, t.si_sale_bien),
      mejorar && filas([['Qué', t.que], ['Cómo', t.como], ['Por qué', t.por_que], ['Para practicar', t.ejercicio_correctivo]]),
      ['sin_dato', 'sin_criterio'].includes(c.estado) && h('p', null, c.motivo_sin_dato ?? 'No se pudo medir en este video.', c.estado === 'sin_criterio' ? ' El video está bien: no hace falta filmar de nuevo.' : ''),
      typeof c.momento?.segundo === 'number' && h('button', { type: 'button', clase: 'boton chico', onclick: () => alMostrar(c) }, `Ver en el video, ${segundos(c.momento.segundo)}`),
      medido && h('details', null, h('summary', null, 'Detalle de la medición'), filas([
        ['Peso', c.peso === 'secundario' ? 'Secundario: suma información' : 'Principal: define el tilde'],
        ['Respaldo', !c.respaldo ? null : c.respaldo.tipo === 'fuente' ? `Fuente publicada. ${c.respaldo.referencia ?? ''}` : 'Criterio de entrenador, no una fuente publicada'],
      ])));
  }

  function poner(fases, { estimadosEnVideo = false } = {}) {
    cambiar(elemento,
      h('p', { clase: 'ayuda' }, 'Cada fase se mira en ángulos, fuerza y motricidad. Tocá una fase para verla en el video. “Fuerza” es impulso calculado con velocidades: un video no mide fuerza.'),
      (estimadosEnVideo || fases.some(hayEstimado)) && h('p', { clase: 'ayuda' }, EXPLICA_ESTIMADO),
      criteriosDe(fases).some((c) => typeof c.valor === 'number') && h('p', { clase: 'ayuda' }, h('strong', null, 'Certeza de la medición. '), QUE_DICE),
      h('ol', { clase: 'lista-fases' }, fases.map(tarjetaFase)));
  }

  let actual = null;
  return {
    elemento, poner,
    // La fase que se está viendo, mientras avanza el video.
    seguir(fase) {
      if (fase === actual) return;
      tarjetas.get(actual)?.removeAttribute('data-ahora');
      tarjetas.get(fase)?.setAttribute('data-ahora', '');
      actual = fase;
    },
  };
}
const hayEstimado = (f) => f.estimado || f.dimensiones.some((d) => d.estimado || d.criterios.some((c) => c.estimado));
const filas = (f) => h('dl', { clase: 'datos' }, f.filter(([, d]) => d).map(([t, d]) => h('div', null, h('dt', null, t), h('dd', null, d))));
