const ESTELA = 2; // segundos de recorrido de la pelota que se dejan dibujados
const LUPA = 152; // lado del recuadro de la mano, en píxeles de la página

// Video con las líneas del cuerpo, los ángulos y la pelota, cuadro por cuadro.
import { h } from './dom.js';
import { crearMedio } from './medios.js';
import { acotar, esEstimado, indiceEnTiempo, indiceMasCercano, recorteMano, rectContenido, tiempoDeBusqueda } from './geometria.js';
import { crearResalte } from './resalte.js';
import { segundos } from './formato.js';
import { crearRotulos, dibujarAro, dibujarEsqueleto, dibujarMano, dibujarMedicion, dibujarMirada, dibujarPelota, dibujarRecorrido } from './trazos.js';

// Un dato es estimado si lo es la pelota, la cara o la mano con que se calculó en ese cuadro.
export const datoEstimado = (id, geometria, cuadro) => (esEstimado(cuadro?.pelota) && (['velocidad_pelota', 'mirada_pelota'].includes(id) || Boolean(geometria?.puntos?.some((p) => p.nombre === 'pelota'))))
  || (id === 'mirada_pelota' && esEstimado(cuadro?.mirada)) || (id === 'dedos_abiertos' && esEstimado(cuadro?.manos?.[0]));

// archivo: File o null (esqueleto sobre fondo neutro). descriptivos: salida de datosPorCuadro o null.
// alCambiar({indice, segundo}) se llama en cada cuadro mostrado.
export function crearVisor({ archivo = null, puntos, descriptivos = null, colores = {}, alCambiar, conControles = true, nombre = null }) {
  const medio = crearMedio(archivo, puntos);
  const { cuadros } = puntos;
  const porCuadro = new Map((descriptivos?.cuadros ?? []).map((c) => [c.cuadro, c]));
  const unidades = new Map((descriptivos?.variables ?? []).map((v) => [v.id, v.unidad]));
  const capa = h('canvas', { clase: 'visor-capa', 'aria-hidden': 'true' });
  const resalte = crearResalte();
  const lupa = h('canvas', { clase: 'lupa', 'aria-hidden': 'true' });
  const marco = h('div', { clase: 'visor-marco', role: 'img', 'aria-label': nombre ?? (archivo ? 'Video del tiro con las líneas del cuerpo' : 'Líneas del cuerpo del jugador, sin el video') }, medio.elemento, resalte.elemento, capa);
  const estado = h('p', { clase: 'visor-estado', hidden: true }, 'No se detectó el cuerpo en este cuadro.');
  let indice = 0;
  let segundo = cuadros[0]?.segundo ?? 0;
  const capas = { resaltar: Boolean(archivo), lineas: true, pelota: true, mirada: true, mano: true };
  let visibles = new Set();
  let destacada = null;

  const escalaPantalla = () => Math.min(window.devicePixelRatio || 1, 3);
  const lugar = () => { const t = medio.tamano(); return rectContenido(marco.clientWidth, marco.clientHeight, t.ancho, t.alto); };
  // Si el video va más allá de lo analizado, no se usa un cuadro viejo.
  const cuadroVigente = () => { const c = cuadros[indice]; return c && Math.abs(segundo - c.segundo) < 0.15 ? c : null; };

  // Lo que usa la imagen del video. Se llama solo cuando ya se ve el cuadro pedido:
  // mientras se busca, queda lo anterior y la máscara nunca cae sobre otra imagen.
  function componer() {
    if (!medio.hayImagen()) return;
    const cuadro = cuadroVigente();
    if (capas.resaltar && cuadro) resalte.pintar(medio.elemento, { silueta: cuadro.silueta, pelota: cuadro.pelota, aro: cuadro.aro ?? aro }, lugar(), escalaPantalla());
    else resalte.ocultar();
    ampliarMano(cuadro);
  }

  let aro = puntos.aro ?? null;

  function ampliarMano(cuadro) {
    const k = escalaPantalla();
    const lado = Math.round(LUPA * k);
    if (lupa.width !== lado) { lupa.width = lado; lupa.height = lado; }
    const ctx = lupa.getContext('2d');
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.fillStyle = '#12351f';
    ctx.fillRect(0, 0, LUPA, LUPA);
    const t = medio.tamano();
    const zona = recorteMano({ cuadro, lado: puntos.mano, ...t });
    if (!zona) return;
    if (archivo) ctx.drawImage(medio.elemento, zona.x, zona.y, zona.lado, zona.lado, 0, 0, LUPA, LUPA);
    const z = LUPA / zona.lado;
    if (zona.mano) dibujarMano(ctx, zona.mano, { x: -zona.x * z, y: -zona.y * z, ancho: t.ancho * z, alto: t.alto * z }, { grosor: 2.5 });
  }

  function dibujar() {
    const [w, alto] = [marco.clientWidth, marco.clientHeight];
    if (!w || !alto) return;
    const densidad = escalaPantalla();
    if (capa.width !== Math.round(w * densidad) || capa.height !== Math.round(alto * densidad)) {
      capa.width = Math.round(w * densidad);
      capa.height = Math.round(alto * densidad);
    }
    const r = lugar();
    const ctx = capa.getContext('2d');
    ctx.setTransform(densidad, 0, 0, densidad, 0, 0);
    ctx.clearRect(0, 0, w, alto);
    const cuadro = cuadroVigente();
    estado.hidden = !cuadro || Boolean(cuadro.puntos);
    if (!cuadro) return;
    const d = porCuadro.get(cuadro.cuadro);
    const rotular = crearRotulos(ctx, r);
    if (capas.pelota) dibujarRecorrido(ctx, cuadros.slice(0, indice + 1).filter((c) => c.segundo > cuadro.segundo - ESTELA), r);
    if (capas.lineas && cuadro.puntos) dibujarEsqueleto(ctx, cuadro.puntos, r);
    if (capas.mano) for (const m of cuadro.manos ?? []) if (m.puntos?.length === 21) dibujarMano(ctx, m, r, { rotular });
    if (capas.pelota) { dibujarAro(ctx, cuadro.aro ?? aro, r, rotular); dibujarPelota(ctx, cuadro.pelota, r, rotular); }
    if (capas.mirada) dibujarMirada(ctx, cuadro.mirada, r, rotular);
    // En el cuadro de una corrección se ven los puntos exactos de esa medición (CA-09).
    if (destacada?.geometria && Math.abs(cuadro.segundo - destacada.momento.segundo) < 0.005) {
      dibujarMedicion(ctx, destacada, r, rotular, { destacada: true });
      return;
    }
    for (const id of visibles) {
      const geometria = d?.geometria?.[id];
      const valor = d?.valores?.[id];
      if (geometria && typeof valor === 'number') dibujarMedicion(ctx, { geometria, valor, unidad: unidades.get(id), estimado: datoEstimado(id, geometria, cuadro) }, r, rotular, { color: colores[id] });
    }
  }

  function anunciar() {
    barra.value = String(indice);
    barra.setAttribute('aria-valuetext', `${segundos(segundo)}, cuadro ${indice + 1} de ${cuadros.length}`);
    dibujar();
    alCambiar?.({ indice, segundo });
  }

  medio.alMostrar = (t, enMarcha) => {
    // En pausa manda el cuadro pedido; en marcha, el tiempo del cuadro mostrado.
    if (enMarcha) {
      segundo = t;
      indice = indiceEnTiempo(cuadros, t);
      destacada = null;
      anunciar();
    } else dibujar();
    componer();
  };
  medio.alCambiarEstado = () => {
    const activo = medio.reproduciendo();
    play.textContent = activo ? 'Pausa' : 'Ver';
    // Al frenar, se ajusta la imagen al cuadro que indica la barra.
    if (!activo) irCuadro(indice);
  };

  function irCuadro(i) {
    if (medio.reproduciendo()) medio.pausar();
    indice = acotar(i, 0, cuadros.length - 1);
    segundo = cuadros[indice].segundo;
    medio.ir(tiempoDeBusqueda(cuadros, indice));
    anunciar();
  }

  const barra = h('input', { type: 'range', min: 0, max: cuadros.length - 1, step: 1, 'aria-label': 'Momento del video', clase: 'visor-barra', oninput: () => irCuadro(Number(barra.value)) });
  const play = h('button', { type: 'button', clase: 'boton principal visor-play', onclick: () => (medio.reproduciendo() ? medio.pausar() : medio.reproducir()) }, 'Ver');
  const controles = h('div', { clase: 'visor-controles' },
    h('button', { type: 'button', clase: 'boton', onclick: () => irCuadro(indice - 1), 'aria-label': 'Cuadro anterior' }, '‹'), play,
    h('button', { type: 'button', clase: 'boton', onclick: () => irCuadro(indice + 1), 'aria-label': 'Cuadro siguiente' }, '›'), barra);

  const redibujar = () => { dibujar(); componer(); };
  const observador = typeof ResizeObserver === 'function' ? new ResizeObserver(redibujar) : null;
  observador?.observe(marco);
  if (!observador) window.addEventListener('resize', redibujar);

  const listo = medio.listo.then(() => {
    const t = medio.tamano();
    marco.style.aspectRatio = `${t.ancho} / ${t.alto}`;
    marco.classList.add(t.ancho > t.alto ? 'apaisado' : 'vertical');
    irCuadro(indice);
    // El archivo elegido de nuevo tiene que ser el mismo que se analizó.
    const otro = archivo && medio.duracion() && (
      Math.abs(medio.duracion() - puntos.duracion) > 0.25 || Math.abs(t.ancho / t.alto - puntos.ancho / puntos.alto) > 0.02);
    return { coincide: !otro };
  });
  listo.catch(() => {});

  return {
    elemento: h('div', { clase: 'visor' }, marco, estado, conControles && controles), lupa, listo,
    ir: (t) => { destacada = null; irCuadro(indiceMasCercano(cuadros, t)); },
    mostrar: (item) => { destacada = item; irCuadro(indiceMasCercano(cuadros, item.momento.segundo)); },
    poner(ids) { visibles = new Set(ids); destacada = null; dibujar(); },
    // capa: resaltar, lineas, pelota, mirada o mano.
    ver(capa, v) { capas[capa] = v; redibujar(); },
    ponerAro(a) { aro = a; redibujar(); },
    lento: (v) => medio.velocidad(v ? 0.25 : 1),
    destruir() {
      observador?.disconnect();
      window.removeEventListener('resize', redibujar);
      medio.destruir();
    },
  };
}
