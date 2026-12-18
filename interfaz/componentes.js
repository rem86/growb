// Piezas que comparten varias pantallas.
import * as base from '../datos/base.js';
import { armarExportacion, nombreArchivo } from '../datos/intercambio.js';
import { icono } from './arte.js';
import { aviso, cambiar, h, idUnico } from './dom.js';
import { categoriasCab, fechaLocal, nacidos, nombreCategoria } from './formato.js';
import { sesion } from './sesion.js';

// El archivo queda en la memoria de esta página: no se guarda ni se envía.
// permitir() se consulta antes de abrir el selector: si devuelve false, no se abre.
export function selectorVideo({ alElegir, texto = 'Elegir video', conCamara = false, permitir = () => true }) {
  if (sesion.demo) return selectorEjemplo({ alElegir, permitir });
  const error = h('p', { clase: 'error-campo', role: 'alert', hidden: true });
  const entrada = (rotulo, extra, clase) => {
    const id = idUnico('video');
    return h('div', { clase: 'archivo' },
      h('input', { type: 'file', id, accept: 'video/*', clase: 'archivo-entrada', ...extra, onclick: (e) => { if (!permitir()) e.preventDefault(); }, onchange: (e) => {
        const archivo = e.target.files?.[0];
        e.target.value = '';
        if (!archivo || !permitir()) return;
        const problema = revisarArchivo(archivo);
        error.hidden = !problema;
        error.textContent = problema ?? '';
        if (!problema) alElegir(archivo);
      } }),
      h('label', { for: id, clase: `boton ${clase}` }, icono(extra.capture ? 'camara' : 'video'), rotulo));
  };
  return h('div', null, h('div', { clase: 'archivos' }, entrada(texto, {}, 'principal'), conCamara && entrada('Grabar ahora', { capture: 'environment' }, '')), error);
}

function selectorEjemplo({ alElegir, permitir }) {
  const id = idUnico('caso');
  const lista = h('select', { id }, sesion.motor.ESCENARIOS.map((c) => h('option', { value: c.id }, c.texto)));
  return h('div', { clase: 'campo' }, h('label', { for: id }, 'Caso de ejemplo'), lista,
    h('button', { type: 'button', clase: 'boton principal', onclick: () => { if (permitir()) alElegir(sesion.motor.archivoDeEjemplo(lista.value)); } }, 'Elegir el dibujo de ejemplo'));
}

const EXTENSIONES = /\.(mp4|m4v|mov|webm|mkv|3gp|avi)$/i;
// RF-10: lo que se sabe sin abrirlo. Duración, tamaño y formato los comprueba el motor.
export function revisarArchivo(archivo) {
  if (!archivo.size) return 'Ese archivo está vacío. Probá con otro video.';
  if (!(archivo.type ?? '').startsWith('video/') && !EXTENSIONES.test(archivo.name ?? '')) return 'Ese archivo no es un video. Probá con uno grabado con el celular.';
  return null;
}

// RF-43. Los textos los entrega el motor, desde la ficha.
export function diferencias(c) {
  if (!c?.diferencias?.length) return null;
  return h('div', { clase: 'diferencias' }, h('h3', null, icono('lupa', 2), `Qué tiene de distinto ${nombreCategoria(c)}`), h('ul', { clase: 'puntos' }, c.diferencias.map((d) => h('li', null, d))));
}

export const opcionesCategoria = (categorias) => categorias.map((c) => ({ valor: c.grupo_edad, texto: c.nombre, detalle: [c.nombre.includes(categoriasCab(c)) ? null : categoriasCab(c), nacidos(c)].filter(Boolean).join('. ') }));

export const datos = (filas) => h('dl', { clase: 'datos' }, filas.filter(Boolean).map(([t, d]) => h('div', null, h('dt', null, t), h('dd', null, d))));

// leer(conPuntos) devuelve las colecciones a exportar.
export function panelExportar({ leer, ctx, texto, alExportar }) {
  const id = idUnico('puntos');
  const casilla = h('input', { type: 'checkbox', id });
  const estado = h('div', { role: 'status' });
  const exportar = async () => {
    const ahora = new Date().toISOString();
    const conPuntos = casilla.checked;
    const contenido = JSON.stringify(armarExportacion(await leer(conPuntos), { conPuntos, ahora, ficticio: sesion.demo }));
    const nombre = nombreArchivo(fechaLocal(), sesion.demo);
    const url = URL.createObjectURL(new Blob([contenido], { type: 'application/json' }));
    const enlace = h('a', { href: url, download: nombre });
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    await alExportar?.(ahora);
    cambiar(estado, aviso('exito', h('p', null, `Preparamos ${nombre}. Revisá que haya quedado en tus descargas.`)));
  };
  return h('div', { clase: 'grupo' },
    h('label', { clase: 'casilla', for: id }, casilla, h('span', null, 'Incluir los puntos del cuerpo. Hacen falta para volver a ver el esqueleto o cambiar la categoría en otro dispositivo.')),
    h('button', { type: 'button', clase: 'boton ancho', onclick: ctx.seguro(exportar) }, texto), estado);
}
export const leerTodo = (conPuntos) => base.leerTodo({ conPuntos });
