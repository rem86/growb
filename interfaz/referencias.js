// Valores publicados de adultos (RF-47). Son para curiosear: no tocan tildes, rangos ni correcciones.
import { aviso, h } from './dom.js';
import { icono } from './arte.js';
import { numero } from './formato.js';

let datos = null;
let pedido = null;

// Se pide al arrancar, para que esté aunque después no haya conexión.
export function cargarReferencias() {
  pedido ??= fetch(new URL('../datos/referencias.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(`referencias: ${r.status}`); return r.json(); })
    .then((d) => { datos = d; }).catch((e) => { pedido = null; console.error(e); });
  return pedido;
}

// Se abre solo si alguien lo toca. El otro sitio no recibe desde dónde se llegó.
const enlace = (url, ...texto) => (/^https:\/\//.test(url ?? '') ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', clase: 'externo' }, texto, h('span', { clase: 'solo-lector' }, ' (abre otro sitio)')) : h('span', null, texto));

export function valoresPublicados(d, criterio_id, unidad) {
  const m = d?.mediciones?.[criterio_id];
  if (!m || m.unidad !== unidad) return [];
  return m.valores.map((v) => ({ ...v, grupo: d.grupos.find((g) => g.id === v.grupo) })).filter((v) => v.grupo);
}

export function bloqueReferencia(c) {
  if (!datos) return null;
  const valores = valoresPublicados(datos, c.criterio_id, c.unidad);
  if (!valores.length) return h('p', { clase: 'ayuda' }, 'No encontramos una referencia publicada de adultos para esta medición.');
  return h('details', { clase: 'grandes' }, h('summary', null, 'Comparar con los grandes'),
    h('p', null, datos.aviso),
    h('ul', null, valores.map((v) => h('li', null, h('strong', null, v.grupo.nombre), h('span', { clase: 'grandes-valor' }, `${numero(v.media)} ± ${numero(v.desvio)} ${c.unidad}`),
      h('span', null, v.grupo.poblacion), v.nota && h('span', null, v.nota), h('span', { clase: 'ayuda' }, `Cómo leímos el dato: ${v.grupo.lectura.toLowerCase()}.`), enlace(v.grupo.url, v.grupo.cita)))),
    h('p', { clase: 'ayuda' }, 'El número después de ± dice cuánto varían entre ellos.'));
}

export function tarjetaEstrellas() {
  const e = datos?.estrellas;
  if (!e?.jugadores?.length) return null;
  const [anio, mes, dia] = e.fecha_consulta.split('-');
  return h('section', { clase: 'estrellas' }, h('h2', null, icono('estrella'), 'Los grandes desde la línea'),
    h('p', null, 'Porcentaje de tiros libres convertidos en su carrera en la NBA. Es para curiosear, no una vara para nadie.'),
    h('ul', null, e.jugadores.map((j) => h('li', null, enlace(j.url, h('span', null, j.nombre, j.en_actividad && h('small', null, ' sigue jugando: puede cambiar')), h('strong', null, `${numero(j.porcentaje_libres, 1)} %`))))),
    aviso('info', h('p', null, e.aviso)),
    h('p', { clase: 'ayuda' }, `Fuente: ${e.fuente}, consultada el ${dia}/${mes}/${anio}. Tocá un nombre para abrirla.`));
}
