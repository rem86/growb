// Dos tiros lado a lado (RF-29, RF-48). Rutas: #/comparar, #/comparar/A y #/comparar/A/B.
import * as base from '../../datos/base.js';
import { icono } from '../arte.js';
import { comparar as armar, instanteEnB, puedenCompararse, tramosComunes } from '../comparacion.js';
import { selectorVideo } from '../componentes.js';
import { aviso, cambiar, h } from '../dom.js';
import { certeza, conSigno, conUnidad, fechaYHora, nombreCategoria, nombreFase } from '../formato.js';
import { categoria, evaluar, guardarVideo, nombreCriterio, obtener, sesion, videoDe } from '../sesion.js';
import { crearVisor } from '../visor.js';

const nombre = (i) => (i.es_referencia ? `Referencia: ${i.etiqueta ?? 'sin etiqueta'}` : i.apodo || 'Sin apodo');
const ficha = (i, href) => h('li', null, h('a', { href, clase: 'ficha' }, h('strong', null, nombre(i)), h('span', null, `${fechaYHora(i.fecha)}. ${nombreCategoria(categoria(i.grupo_edad))}`)));
const MISMO = 'Elegí dos tiros del mismo jugador. Sin apodo en los dos, la app no puede comprobarlo.';
export const NO_ES_META = 'Es una referencia de un adulto, no una meta. Un chico no tiene que tirar así.';

export async function comparar(ctx) {
  const { a, b } = ctx.params;
  const intentos = await base.listarIntentos();
  if (!a) return elegirA(intentos);
  const A = await obtener(a);
  if (!A) return ctx.noExiste();
  if (!b) return elegirB(A.intento, intentos);
  const B = await obtener(b);
  if (!B) return ctx.noExiste();
  const regla = puedenCompararse(A.intento, B.intento);
  if (!regla.puede) {
    return { titulo: 'Estos dos no se comparan', volver: { href: '#/comparar', texto: 'Elegir otros' }, contenido: [h('p', null, regla.motivo), h('a', { href: '#/comparar', clase: 'boton principal ancho' }, 'Elegir otros dos')] };
  }
  await Promise.all([A, B].map((d) => videoDe(d.intento.id)));
  return ladoALado(ctx, actualizar(A), actualizar(B), regla);
}

// Con los puntos guardados, los dos se miden con el mismo motor de hoy. No se guarda nada.
function actualizar(d) {
  if (!d.puntos) return d;
  try { return evaluar(d.intento, d.puntos, d.intento.grupo_edad); } catch (e) { console.warn(e); return d; }
}

function elegirA(intentos) {
  const propios = intentos.filter((i) => !i.es_referencia);
  return {
    titulo: 'Comparar dos tiros', volver: { href: '#/', texto: 'Inicio' },
    contenido: h('section', null, h('h2', null, 'Primer tiro'), propios.length ? h('ul', { clase: 'historial' }, propios.map((i) => ficha(i, `#/comparar/${i.id}`))) : h('p', { clase: 'vacio' }, 'Todavía no hay tiros guardados para comparar.')),
  };
}

function elegirB(a, intentos) {
  if (a.es_referencia) return { titulo: 'Comparar dos tiros', volver: { href: '#/comparar', texto: 'Volver' }, contenido: h('p', null, puedenCompararse(a, { id: null }).motivo) };
  const posibles = intentos.filter((i) => puedenCompararse(a, i).puede);
  const [propios, referencias] = [posibles.filter((i) => !i.es_referencia), posibles.filter((i) => i.es_referencia)];
  const grupo = (titulo, lista, vacio, ...extra) => h('section', null, h('h2', null, titulo), extra, lista.length ? h('ul', { clase: 'historial' }, lista.map((i) => ficha(i, `#/comparar/${a.id}/${i.id}`))) : h('p', { clase: 'vacio' }, vacio));
  return {
    titulo: 'Comparar dos tiros', subtitulo: `Primero: ${nombre(a)}, ${fechaYHora(a.fecha)}`, volver: { href: '#/comparar', texto: 'Cambiar el primero' },
    contenido: [
      grupo('Otro tiro del mismo jugador', propios, `No hay otro tiro${a.apodo ? ' de este jugador' : ''} en la misma categoría.`, propios.some((i) => puedenCompararse(a, i).sinApodo) && h('p', null, MISMO)),
      grupo('Una referencia', referencias, 'Todavía no guardaste ninguna. Se agregan desde el inicio, en "Un tiro que admirás".', referencias.length > 0 && h('p', null, NO_ES_META)),
    ],
  };
}

function ladoALado(ctx, A, B, regla) {
  const fases = armar(A, B);
  const filas = fases.flatMap((f) => f.filas);
  const [ia, ib] = [A.intento, B.intento];
  const distintos = ['version_motor', 'version_criterios'].some((v) => (ia[v] ?? null) !== (ib[v] ?? null));
  const videos = zonaVideos(ctx, A, B);
  return {
    titulo: 'Lado a lado', volver: { href: `#/comparar/${ia.id}`, texto: 'Cambiar el segundo' }, alSalir: videos.destruir,
    contenido: [
      h('dl', { clase: 'quienes' }, [['A', ia], ['B', ib]].map(([l, i]) => h('div', null, h('dt', null, l), h('dd', null, h('strong', null, nombre(i)), h('span', null, fechaYHora(i.fecha)), h('span', null, nombreCategoria(categoria(i.grupo_edad))))))),
      regla.referencia && aviso('atencion', h('p', null, NO_ES_META)),
      regla.sinApodo && aviso('atencion', h('p', null, MISMO)),
      videos.elemento,
      h('section', null, h('h2', null, icono('lupa'), 'Las mediciones'),
        h('p', null, 'La diferencia es B menos A. Dice cuánto cambió, no cuál conviene: los rangos todavía no están validados, y un solo tiro no describe a nadie.'),
        filas.some((f) => f.dudosa) && h('p', { clase: 'orientativo' }, h('strong', null, 'Ojo: '), 'donde un dato no se vio bien o la certeza de la medición es baja, la diferencia puede venir de cómo se midió y no del tiro.'),
        distintos && h('p', { clase: 'ayuda' }, 'Estos tiros se analizaron con versiones distintas de la app. Parte de la diferencia puede venir de ahí.'),
        fases.filter((f) => f.filas.length).map((f) => h('section', { clase: 'comparar-fase' }, h('h3', null, nombreFase(f.fase)), h('ul', { clase: 'criterios' }, f.filas.map(fila))))),
    ],
  };
}

function lado(letra, c) {
  const hay = typeof c?.valor === 'number';
  return h('div', { clase: 'lado' }, h('span', { clase: 'lado-letra' }, letra),
    h('strong', null, hay ? conUnidad(c.valor, c.unidad, c.criterio_id) : c?.estado === 'sin_criterio' ? 'No se evalúa en esta categoría' : 'Sin dato'),
    hay && h('span', null, `Certeza ${certeza(c.confianza).texto}`));
}

const fila = (f) => h('li', { clase: 'criterio' }, h('h4', null, f.nombre ?? nombreCriterio(f.criterio_id)), h('div', { clase: 'lados' }, lado('A', f.a), lado('B', f.b)),
  h('p', null, f.diferencia === null ? 'Sin diferencia: falta el dato en al menos uno.' : h('strong', null, `Diferencia: ${conSigno(f.diferencia, f.unidad)}`), f.dudosa && ' Puede ser de la medición.'));

// ---- Los dos videos, por fase ----
const RITMO = 0.5; // a media velocidad se alcanza a mirar los dos

function zonaVideos(ctx, A, B) {
  const elemento = h('section', null);
  const comunes = tramosComunes(A, B);
  const archivos = [A, B].map((d) => sesion.archivos.get(d.intento.id) ?? null);
  const nada = { elemento, destruir() {} };
  if (![A, B].every((d) => d.puntos?.cuadros?.length)) {
    cambiar(elemento, h('p', null, 'Solo números: alguno de los dos no tiene guardados los puntos del cuerpo, así que los videos no se pueden alinear.'));
    return nada;
  }
  if (!comunes.length) {
    cambiar(elemento, h('p', null, 'Solo números: no pudimos ubicar las mismas fases en los dos videos.'));
    return nada;
  }
  if (archivos.includes(null)) {
    cambiar(elemento, h('p', null, 'Solo números: alguno de los videos no está guardado en este dispositivo. Para verlos juntos, elegí de nuevo el mismo archivo y queda guardado.'),
      [A, B].map((d, i) => !archivos[i] && selectorVideo({ texto: `Elegir el video ${'AB'[i]}`, alElegir: async (f) => { await guardarVideo(d.intento.id, f); ctx.recargar(); } })));
    return nada;
  }

  const problema = h('div');
  const visores = [A, B].map((d, i) => {
    const v = crearVisor({ archivo: archivos[i], puntos: d.puntos, conControles: false, nombre: `Video ${'AB'[i]}` });
    // Dos videos a la vez y en chico: solo las líneas del cuerpo y la pelota.
    for (const capa of ['resaltar', 'mirada', 'mano']) v.ver(capa, false);
    v.listo.then(({ coincide }) => { if (!coincide) cambiar(problema, aviso('atencion', h('p', null, `El archivo ${'AB'[i]} no parece ser el video que se analizó.`))); }, (e) => cambiar(problema, aviso('error', h('p', null, e.message))));
    return v;
  });
  const [inicio, fin] = [comunes[0].a[0], comunes.at(-1).a[1]];
  let t = inicio;
  let marcha = null;
  const donde = h('p', { clase: 'momento' });
  const ir = (nuevo) => {
    t = Math.min(fin, Math.max(inicio, nuevo));
    const fase = comunes.findLast((c) => c.a[0] <= t + 1e-6) ?? comunes[0];
    visores[0].ir(t);
    visores[1].ir(instanteEnB(comunes, t));
    donde.textContent = nombreFase(fase.fase);
    barra.value = String(Math.round(((t - inicio) / (fin - inicio)) * 100));
    barra.setAttribute('aria-valuetext', nombreFase(fase.fase));
  };
  const frenar = () => { if (marcha !== null) cancelAnimationFrame(marcha); marcha = null; play.textContent = 'Ver juntos'; };
  const arrancar = () => {
    if (t >= fin - 0.01) t = inicio;
    let antes = performance.now();
    const paso = (ahora) => {
      ir(t + (Math.max(0, ahora - antes) / 1000) * RITMO);
      antes = ahora;
      if (t >= fin) frenar(); else marcha = requestAnimationFrame(paso);
    };
    play.textContent = 'Pausa';
    marcha = requestAnimationFrame(paso);
  };
  const barra = h('input', { type: 'range', min: 0, max: 100, step: 1, clase: 'visor-barra', 'aria-label': 'Momento del tiro en los dos videos', oninput: () => { frenar(); ir(inicio + (Number(barra.value) / 100) * (fin - inicio)); } });
  const play = h('button', { type: 'button', clase: 'boton principal', onclick: () => (marcha === null ? arrancar() : frenar()) }, 'Ver juntos');
  cambiar(elemento, h('h2', null, icono('video'), 'Los dos, fase por fase'), problema,
    h('div', { clase: 'lados' }, visores.map((v, i) => h('figure', null, h('figcaption', null, 'AB'[i]), v.elemento))), donde,
    h('div', { clase: 'visor-controles' }, play, barra),
    h('div', { clase: 'fases' }, comunes.map((c) => h('button', { type: 'button', clase: 'boton chico', onclick: () => { frenar(); ir(c.a[0]); } }, nombreFase(c.fase)))),
    h('p', { clase: 'ayuda' }, 'Los dos muestran la misma parte del tiro. Si uno es más rápido, se estira para que coincidan.'));
  ir(inicio);
  return { elemento, destruir() { frenar(); visores.forEach((v) => v.destruir()); } };
}
