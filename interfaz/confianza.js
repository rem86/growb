// Cómo se calculó la certeza de una medición (RF-46). La cuenta es del motor: acá se la explica.
import { h } from './dom.js';
import { certeza, deCien } from './formato.js';
import { explicarConfianza } from './logica.js';

export const QUE_DICE = 'Es un puntaje de 0 a 100 sobre qué tan bien se pudo medir, no sobre si el movimiento salió bien. Es una regla propia. Todavía no es una probabilidad comprobada: para eso falta comparar con mediciones hechas a mano.';

const TEXTOS = {
  visibilidad: ['Se ve el cuerpo', 'Qué tan claras se ven las articulaciones que usa esta medición.', 'Filmá con buena luz, con ropa que deje ver codos y rodillas, y sin nadie por delante.'],
  camara: ['Cámara de costado', 'Qué tan de costado está la cámara, del lado de la mano que tira.', 'Poné el celular bien de costado, del lado de la mano que tira.'],
  vistos: ['Cuadros vistos', 'Cuánto se vio de verdad y cuánto hubo que calcular.', 'Dejá el celular quieto y que el cuerpo entero entre en la imagen durante todo el tiro.'],
  cuadros_por_segundo: ['Cuadros por segundo', 'Si el video tiene suficientes imágenes para un movimiento rápido.', 'Filmá a 60 cuadros por segundo, si el celular lo permite.'],
  salida: ['Salida de la pelota', 'Si se vio salir la pelota de la mano o hubo que calcularlo con el brazo.', 'Que la pelota se vea entera hasta después de salir de la mano.'],
};
const TOPES = {
  pelota: ['la pelota', 'Se ve la pelota', 'Con qué claridad se vio la pelota en ese momento.', 'Que la pelota se vea entera, con buena luz y sin nada que la tape.'],
  mano: ['la mano', 'Se ve la mano', 'Con qué claridad se vieron la mano y los dedos en ese momento.', 'Acercá un poco la cámara, sin cortar el cuerpo, y buscá buena luz sobre la mano.'],
  cara: ['la cara', 'Se ve la cara', 'Con qué claridad se vio la cara en ese momento.', 'Que la cara se vea de costado, con buena luz y sin nada que la tape.'],
};

const BLOQUES = 10;
const barra = (valor) => h('span', { clase: 'barra-factor', 'aria-hidden': 'true' }, Array.from({ length: BLOQUES }, (_, i) => h('span', { clase: i < Math.round(valor * BLOQUES) ? 'lleno' : null })));

// Siempre al lado del dato. Sin detalle (análisis anteriores), solo el nivel.
export function bloqueConfianza(c) {
  const { nivel, texto } = certeza(c.confianza);
  if (nivel === 'desconocida') return null;
  const revisar = nivel === 'baja' ? h('p', null, 'Mirá en el video si las líneas están bien ubicadas.') : null;
  const e = explicarConfianza(c.confianza, c.confianza_detalle);
  if (!e) return h('div', { clase: 'confianza' }, h('p', null, h('strong', null, `Certeza ${nivel}`)), revisar);

  const tope = e.tope && (TOPES[e.tope.id] ?? [e.tope.id, e.tope.id, '', null]);
  const [resta, mejora] = !e.mayor ? [] : e.mayor === 'tope' ? [`qué tan bien se vio ${tope[0]}`, tope[3]] : [TEXTOS[e.mayor][0].toLowerCase(), TEXTOS[e.mayor][2]];
  // Lo más flojo va primero: es lo que explica el número.
  const filas = e.factores.map(({ id, valor }) => ({ nombre: TEXTOS[id][0], ayuda: TEXTOS[id][1], valor })).sort((a, b) => a.valor - b.valor);
  return h('div', { clase: 'confianza' },
    h('details', null, h('summary', null, h('span', null, h('strong', null, `Certeza ${texto}`), ' ', h('span', { clase: 'confianza-ver' }, 'Cómo se calculó'))),
      tope && h('p', { clase: 'mas-resto' }, h('strong', null, `Queda en ${deCien(c.confianza)} por ${tope[0]}. `), `Lo demás da ${deCien(e.producto)}, pero esta medición depende de ${tope[0]}: vale el número más bajo.`),
      tope && h('ul', { clase: 'factores' }, fila({ nombre: tope[1], ayuda: tope[2], valor: e.tope.valor, manda: true })),
      tope && h('p', { clase: 'factores-titulo' }, h('strong', null, `Lo demás: ${deCien(e.producto)}`)),
      !tope && (e.mayor ? h('p', { clase: 'mas-resto' }, h('strong', null, `Lo que más restó: ${resta}. `), mejora) : h('p', null, 'Ningún factor restó.')),
      h('ul', { clase: 'factores' }, filas.map(fila)),
      h('p', { clase: 'cuenta' }, `${e.cuenta} → ${deCien(e.producto)}`),
      h('p', null, e.pasos.length > 1 ? `Se empieza en 100 y cada factor deja solo una parte: ${e.pasos.join(', después ')}. Los que tienen 100 no restan.` : 'Se empieza en 100 y cada factor deja una parte. Acá todos tienen 100: no restan.'),
      tope && h('p', { clase: 'cuenta' }, `El más bajo entre ${deCien(e.producto)} y ${deCien(e.tope.valor)} → ${deCien(c.confianza)}`),
      tope && mejora && h('p', null, h('strong', null, 'Para mejorarla: '), mejora),
      c.confianza < 0.4 && h('p', null, 'Con menos de 40, el dato va punteado o en contorno.')),
    revisar);
}

function fila({ nombre, ayuda, valor, manda }) {
  return h('li', { clase: manda ? 'manda' : null }, h('span', { clase: 'factor-nombre' }, nombre, manda && ' (decide el resultado)'), h('span', { clase: 'factor-valor' }, deCien(valor)), barra(valor), h('span', { clase: 'ayuda' }, ayuda));
}
