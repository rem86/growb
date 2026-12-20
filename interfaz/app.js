// Arranque y navegación entre pantallas.
import { usarBase } from '../datos/base.js';
import { aviso, cambiar, h } from './dom.js';
import { preparar, sesion } from './sesion.js';
import { inicio } from './pantallas/inicio.js';
import { analisis } from './pantallas/analisis.js';
import { comparar } from './pantallas/comparar.js';
import { cargarReferencias } from './referencias.js';
import { resultado } from './pantallas/resultado.js';
import { analizarPartido, verPartido } from './pantallas/partido.js';
import { verJuego } from './pantallas/juego.js';

const ID = '([A-Za-z0-9-]{8,64})';
const RUTAS = [[new RegExp(`^/comparar(?:/${ID}(?:/${ID})?)?$`), comparar, 'a', 'b'], [/^\/?$/, inicio], [/^\/analisis$/, analisis], [new RegExp(`^/intento/${ID}$`), resultado, 'id'], [/^\/partido$/, analizarPartido], [new RegExp(`^/partido/${ID}$`), verPartido, 'id'], [/^\/juego$/, analizarPartido], [new RegExp(`^/juego/${ID}$`), verJuego, 'id']];

const cabeza = document.getElementById('cabeza');
const contenido = document.getElementById('contenido');
const avisos = document.getElementById('avisos');
let turno = 0;
let alSalir = null;

function fallo(e) {
  console.error(e);
  const datos = e?.name === 'QuotaExceededError' ? 'No queda espacio en este navegador. Exportá y borrá análisis viejos.' : 'La app tuvo un problema y puede que lo último no se haya guardado. Probá otra vez.';
  cambiar(avisos, aviso('error', h('p', null, datos)));
  avisos.scrollIntoView({ block: 'nearest' });
}

function navegar(hash, { reemplazar = false } = {}) {
  if (location.hash === hash) { mostrar(); return; }
  if (reemplazar) location.replace(hash); else location.hash = hash;
}

async function mostrar({ inicial = false } = {}) {
  const mio = ++turno;
  const ruta = decodeURI(location.hash.replace(/^#/, ''));
  let pantalla = null;
  const params = {};
  for (const [re, funcion, ...nombres] of RUTAS) {
    const m = re.exec(ruta);
    if (!m) continue;
    nombres.forEach((n, i) => { params[n] = m[i + 1]; });
    pantalla = funcion;
    break;
  }
  const vigente = () => mio === turno;
  const ctx = {
    params,
    ir: (hash, o) => { if (vigente()) navegar(hash, o); },
    recargar: () => (vigente() ? mostrar() : undefined),
    noExiste: () => ({ titulo: 'Por acá no está', volver: { href: '#/', texto: 'Inicio' }, contenido: h('p', { clase: 'vacio' }, 'Eso ya no está en este navegador. Puede que lo hayas borrado.') }),
    avisar: (el) => cambiar(avisos, el),
    seguro: (f) => async (...a) => { try { await f(...a); } catch (e) { fallo(e); } },
  };
  cambiar(avisos);
  alSalir?.();
  alSalir = null;
  let vista;
  try { vista = await (pantalla ?? ctx.noExiste)(ctx); } catch (e) {
    if (!vigente()) return;
    vista = { titulo: 'No se pudo abrir', volver: { href: '#/', texto: 'Inicio' }, contenido: h('p', null, 'No se pudieron leer los datos de este navegador. Si estás en modo privado, probá en una ventana común.') };
    fallo(e);
  }
  if (!vista) return;
  if (!vigente()) { vista.alSalir?.(); return; }
  alSalir = vista.alSalir ?? null;
  const titulo = h('h1', { tabindex: '-1' }, vista.titulo);
  cambiar(cabeza, vista.escena && h('div', { clase: 'escena' }, vista.escena), vista.volver && h('a', { href: vista.volver.href, clase: 'volver' }, h('span', { 'aria-hidden': 'true' }, '‹ '), vista.volver.texto), titulo, vista.subtitulo && h('p', { clase: 'subtitulo' }, vista.subtitulo), vista.saludo && h('p', { clase: 'saludo' }, vista.saludo));
  cambiar(contenido, vista.contenido);
  document.title = `${vista.titulo === 'GrowB' ? 'GrowB' : `${vista.titulo} - GrowB`}${sesion.demo ? ' (datos ficticios)' : ''}`;
  document.body.classList.toggle('ancha', Boolean(vista.ancha));
  if (!inicial) {
    window.scrollTo(0, 0);
    titulo.focus({ preventScroll: true });
  }
  vista.alMostrar?.();
}

async function arrancar() {
  sesion.demo = new URLSearchParams(location.search).get('demo') === '1';
  if (sesion.demo) {
    document.getElementById('cartel-demo').hidden = false;
    document.documentElement.classList.add('demo');
    usarBase('growb-demo');
  }
  try {
    sesion.motor = await import(sesion.demo ? './demo/motor.js' : '../motor/index.js');
    await Promise.all([sesion.motor.cargarCriterios(), cargarReferencias()]);
  } catch (e) {
    console.error(e);
    cambiar(cabeza, h('h1', null, 'No se pudo iniciar'));
    cambiar(contenido, aviso('error', h('p', null, navigator.onLine === false ? 'No hay conexión y la app todavía no se descargó.' : 'No se pudo cargar el programa de análisis.')),
      h('button', { type: 'button', clase: 'boton principal ancho', onclick: () => location.reload() }, 'Reintentar'));
    return;
  }
  document.getElementById('saltar').addEventListener('click', (e) => { e.preventDefault(); contenido.focus(); });
  window.addEventListener('hashchange', () => mostrar());
  await mostrar({ inicial: true });
  // Después de mostrar la pantalla, para no demorar el arranque.
  setTimeout(preparar, 800);
}

arrancar();
