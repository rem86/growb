// Creación de elementos sin innerHTML: todo texto entra como texto.
const SVG = 'http://www.w3.org/2000/svg';

function completar(el, props, hijos) {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'clase') el.setAttribute('class', v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  poner(el, ...hijos);
  return el;
}

export function poner(el, ...hijos) {
  for (const h of hijos.flat(Infinity)) if (h !== null && h !== undefined && h !== false) el.append(h);
  return el;
}

export const h = (etiqueta, props, ...hijos) => completar(document.createElement(etiqueta), props, hijos);
export const s = (etiqueta, props, ...hijos) => completar(document.createElementNS(SVG, etiqueta), props, hijos);

export function cambiar(el, ...hijos) {
  el.replaceChildren();
  return poner(el, ...hijos);
}

let contador = 0;
export const idUnico = (base = 'c') => `${base}-${++contador}`;

// Grupo de opciones grandes: radios nativos con aspecto de botón.
export function opciones({ titulo, ayuda, nombre, valores, elegido = null, clase = '', alElegir }) {
  const grupo = idUnico(nombre);
  const error = h('p', { clase: 'error-campo', id: `${grupo}-error`, hidden: true });
  const entradas = [];
  const el = h('fieldset', { clase: `opciones ${clase}`, 'aria-describedby': `${ayuda ? `${grupo}-ayuda ` : ''}${grupo}-error` },
    h('legend', null, titulo),
    ayuda && h('p', { clase: 'ayuda', id: `${grupo}-ayuda` }, ayuda),
    h('div', { clase: 'opciones-lista' }, valores.map(({ valor, texto, detalle }) => {
      const entrada = h('input', {
        type: 'radio', name: grupo, value: String(valor),
        onchange: () => { mostrarError(null); alElegir?.(valor); },
      });
      entrada.checked = elegido !== null && valor === elegido;
      entradas.push([entrada, valor]);
      return h('label', { clase: 'opcion' }, entrada,
        h('span', { clase: 'opcion-caja' }, h('span', { clase: 'opcion-texto' }, texto), detalle && h('span', { clase: 'opcion-detalle' }, detalle)));
    })),
    error);
  function mostrarError(mensaje) {
    error.hidden = !mensaje;
    error.textContent = mensaje ?? '';
    if (mensaje) el.setAttribute('data-error', ''); else el.removeAttribute('data-error');
  }
  return {
    elemento: el, mostrarError,
    valor: () => entradas.find(([e]) => e.checked)?.[1] ?? null,
    enfocar: () => entradas[0]?.[0].focus(),
  };
}

// tipo: info | atencion | error | exito. El rótulo escrito evita depender del color.
const ROTULOS = { info: 'Para saber', atencion: 'A tener en cuenta', error: 'Algo no salió de nuestro lado', exito: '¡Listo!' };
export function aviso(tipo, ...contenido) {
  return h('div', { clase: `aviso aviso-${tipo}`, role: tipo === 'error' ? 'alert' : null },
    h('strong', { clase: 'aviso-rotulo' }, ROTULOS[tipo]), h('div', null, contenido));
}

export function ventana({ titulo, contenido, acciones }) {
  return new Promise((ok) => {
    const id = idUnico('ventana');
    const dialogo = h('dialog', { 'aria-labelledby': id, clase: 'ventana' }, h('h2', { id }, titulo), contenido);
    if (typeof dialogo.showModal !== 'function') {
      ok(window.confirm(`${titulo}\n\n${dialogo.textContent.slice(titulo.length)}`) ? acciones.at(-1).valor : null);
      return;
    }
    const cerrar = (valor) => { dialogo.close(); dialogo.remove(); ok(valor); };
    dialogo.append(h('div', { clase: 'acciones' }, acciones.map((a) =>
      h('button', { type: 'button', clase: `boton ${a.clase ?? ''}`, onclick: () => cerrar(a.valor) }, a.texto))));
    dialogo.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(null); });
    document.body.append(dialogo);
    dialogo.showModal();
  });
}

export const confirmarBorrado = (titulo, ...contenido) => ventana({
  titulo, contenido: contenido.map((c) => (typeof c === 'string' ? h('p', null, c) : c)),
  acciones: [{ texto: 'No borrar', valor: null }, { texto: 'Borrar', valor: true, clase: 'peligro' }],
});
