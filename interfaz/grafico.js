// Evolución de los ángulos, con fases y cursor. SVG propio, sin biblioteca.
// Cada curva se distingue por color, tipo de trazo y letra.
import { cambiar, h, s } from './dom.js';
import { conUnidad, nombreFase, nombreUnidad, numero, segundos } from './formato.js';
import { acotar } from './geometria.js';
import { escala, momentosClave, tramos } from './logica.js';

// video: color sobre la imagen. La clase toma otro color en la página, en claro y en oscuro.
export const ESTILOS = [
  { video: '#ffd21f', trazo: '', clase: 'curva-1' },
  { video: '#7fd4ff', trazo: '9 5', clase: 'curva-2' },
  { video: '#8ff0a8', trazo: '2 5', clase: 'curva-3' },
  { video: '#ffb3de', trazo: '12 4 2 4', clase: 'curva-4' },
  { video: '#d9c2ff', trazo: '5 3', clase: 'curva-5' },
  { video: '#ffb37a', trazo: '16 5', clase: 'curva-6' },
];
// Con más de seis datos se repite el color, pero no la combinación con el trazo ni la letra.
export const estiloDe = (i) => ({ ...ESTILOS[i % ESTILOS.length], trazo: ESTILOS[(i + Math.floor(i / ESTILOS.length)) % ESTILOS.length].trazo });
export const letraDe = (i) => String.fromCharCode(65 + i);

const IZQ = 40;
const DER = 26;

export function crearGrafico({ descriptivos, duracion, alElegir }) {
  const { variables, cuadros } = descriptivos;
  const zona = h('div', { clase: 'grafico' });
  const tabla = h('div', { clase: 'tabla-caja', tabindex: '0', role: 'region', 'aria-label': 'Tabla de datos' });
  const elemento = h('div', { clase: 'grafico-caja' }, zona);
  const fin = Math.max(duracion || 0, cuadros.at(-1)?.segundo ?? 0) || 1;
  let estado = { visibles: [], fases: [], items: [] };
  let cursores = [];
  let segundo = 0;
  let ancho = 0;
  const x = (t) => IZQ + ((ancho - IZQ - DER) * t) / fin;

  function panel(unidad, ids) {
    const indices = ids.map((id) => variables.findIndex((v) => v.id === id));
    const propios = estado.items.filter((i) => i.unidad === unidad && i.momento);
    const valores = cuadros.flatMap((c) => ids.map((id) => c.valores[id]));
    const { min, max, marcas } = escala([...valores, ...propios.map((i) => i.valor)], unidad);
    const alto = unidad === 'grados' ? 208 : 150;
    const [arriba, abajo] = [26, alto - 22];
    const y = (v) => abajo - ((abajo - arriba) * (v - min)) / (max - min);
    const fases = estado.fases.filter((f) => typeof f.inicio === 'number');
    const cursor = s('line', { y1: arriba, y2: abajo, clase: 'cursor' });
    cursores.push(cursor);
    const nombres = indices.map((i) => variables[i].nombre).join(', ');
    const svg = s('svg', { width: ancho, height: alto, viewBox: `0 0 ${ancho} ${alto}`, role: 'img', 'aria-label': `${nombres}, en ${nombreUnidad(unidad)}, durante ${numero(fin, 1)} segundos. Los datos están en la tabla de abajo.` },
      fases.map((f, i) => {
        const [a, b] = [x(f.inicio), x(Math.min(typeof f.fin === 'number' ? f.fin : fin, fin))];
        return [s('rect', { x: a, y: arriba, width: Math.max(0, b - a), height: abajo - arriba, clase: i % 2 ? 'banda banda-2' : 'banda' }),
          s('line', { x1: a, x2: a, y1: arriba - 4, y2: abajo, clase: 'fase-linea' }),
          s('text', { x: (a + b) / 2, y: arriba - 9, clase: 'eje eje-centro' }, String(i + 1))];
      }),
      marcas.map((m) => [s('line', { x1: IZQ, x2: ancho - DER, y1: y(m), y2: y(m), clase: 'guia-linea' }), s('text', { x: IZQ - 6, y: y(m) + 4, clase: 'eje eje-fin' }, unidad === 'grados' ? `${m}°` : numero(m))]),
      Array.from({ length: Math.floor(fin / pasoTiempo(fin) + 1e-9) + 1 }, (_, i) => i * pasoTiempo(fin)).map((t) => s('text', { x: x(t), y: alto - 6, clase: 'eje eje-centro' }, `${numero(t, 1)} s`)),
      // Rango orientativo de cada medición: solo vale en ese instante, por eso no cruza todo el gráfico.
      propios.filter((i) => Array.isArray(i.objetivo_propuesto)).map((i) => {
        const [a, b] = i.objetivo_propuesto;
        const px = x(i.momento.segundo);
        return s('line', { x1: px, x2: px, y1: y(acotar(a ?? min, min, max)), y2: y(acotar(b ?? max, min, max)), clase: 'rango' });
      }),
      indices.map((i) => {
        const e = estiloDe(i);
        const partes = tramos(cuadros, variables[i].id);
        const ultimo = partes.at(-1)?.at(-1);
        return [partes.map((p) => s('path', { d: p.map(([t, v], n) => `${n ? 'L' : 'M'}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join('') + (p.length === 1 ? 'h1' : ''), clase: `curva ${e.clase}`, 'stroke-dasharray': e.trazo || null })),
          ultimo && s('text', { x: Math.min(x(ultimo[0]) + 5, ancho - 14), y: y(ultimo[1]) + 5, clase: `letra ${e.clase}` }, letraDe(i))];
      }),
      propios.map((i) => { const [px, py] = [x(i.momento.segundo), y(i.valor)]; return s('rect', { x: px - 6, y: py - 6, width: 12, height: 12, clase: 'marca-medida' }); }),
      cursor);
    const elegir = (e) => { const caja = svg.getBoundingClientRect(); alElegir(acotar(((e.clientX - caja.left - IZQ) / (ancho - IZQ - DER)) * fin, 0, fin)); };
    svg.addEventListener('pointerdown', (e) => { svg.setPointerCapture?.(e.pointerId); elegir(e); });
    svg.addEventListener('pointermove', (e) => { if (e.buttons) elegir(e); });
    return h('div', null, h('p', { clase: 'grafico-titulo' }, unidad === 'grados' ? 'Ángulos, en grados' : `${nombres}, en ${nombreUnidad(unidad)}`), svg);
  }

  function pintar() {
    ancho = Math.max(260, Math.floor(zona.clientWidth));
    cursores = [];
    const porUnidad = new Map();
    for (const v of variables) if (estado.visibles.includes(v.id)) porUnidad.set(v.unidad, [...(porUnidad.get(v.unidad) ?? []), v.id]);
    cambiar(zona, porUnidad.size ? [...porUnidad].map(([u, ids]) => panel(u, ids)) : h('p', { clase: 'vacio' }, 'Elegí al menos un dato para ver su curva.'));
    mover(segundo);
  }

  function pintarTabla(nombreCriterio) {
    const filas = momentosClave(estado.fases, estado.items);
    cambiar(tabla, h('table', null,
      h('caption', null, 'Datos en los momentos principales del tiro'),
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Momento'), variables.map((v) => h('th', { scope: 'col' }, v.unidad === 'grados' ? v.nombre : `${v.nombre} (${nombreUnidad(v.unidad)})`)))),
      h('tbody', null, filas.map((f) => {
        const c = cuadros.reduce((m, q) => (Math.abs(q.segundo - f.segundo) < Math.abs(m.segundo - f.segundo) ? q : m), cuadros[0]);
        return h('tr', null, h('th', { scope: 'row' }, `${f.fase ? `Empieza ${nombreFase(f.fase).toLowerCase()}` : nombreCriterio(f.criterio_id)}, ${segundos(f.segundo)}`),
          variables.map((v) => { const n = c?.valores?.[v.id]; return h('td', null, typeof n === 'number' ? (v.unidad === 'grados' ? conUnidad(n, 'grados') : numero(n)) : 'Sin dato'); }));
      }))));
  }

  function mover(t) {
    segundo = t;
    const px = x(acotar(t, 0, fin)).toFixed(1);
    for (const c of cursores) { c.setAttribute('x1', px); c.setAttribute('x2', px); }
  }

  const observador = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (Math.abs(zona.clientWidth - ancho) > 1) pintar(); }) : null;
  observador?.observe(zona);

  return {
    elemento, tabla, mover,
    poner(cambios, nombreCriterio) { estado = { ...estado, ...cambios }; pintar(); if (nombreCriterio) pintarTabla(nombreCriterio); },
    destruir: () => observador?.disconnect(),
  };
}

const pasoTiempo = (fin) => [0.5, 1, 2, 5, 10].find((p) => fin / p <= 6) ?? 20;
