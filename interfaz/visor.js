const ESTELA = 2; // segundos de recorrido de la pelota que se dejan dibujados
const LUPA = 152; // lado del recuadro de la mano, en píxeles de la página
// Cámara lenta: por debajo de 1× el visor arma los cuadros intermedios (líneas mezcladas e imagen fundida).
const VELOCIDADES = [[1, '1×', 'normal'], [0.5, '½×', 'la mitad'], [0.25, '¼×', 'un cuarto'], [0.125, '⅛×', 'un octavo'], [0.0625, '1/16×', 'un dieciseisavo']];
const LADO_LENTO = 1280; // lado largo de las imágenes que se funden

// Video con las líneas del cuerpo, los ángulos y la pelota, cuadro por cuadro.
import { h } from './dom.js';
import { crearMedio } from './medios.js';
import { acotar, cuadroIntermedio, esEstimado, indiceEnTiempo, indiceMasCercano, recorteMano, rectContenido, tiempoDeBusqueda } from './geometria.js';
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
  const lienzoLento = h('canvas', { clase: 'visor-lento', 'aria-hidden': 'true', hidden: true });
  const resalte = crearResalte();
  const lupa = h('canvas', { clase: 'lupa', 'aria-hidden': 'true' });
  const marco = h('div', { clase: 'visor-marco', role: 'img', 'aria-label': nombre ?? (archivo ? 'Video del tiro con las líneas del cuerpo' : 'Líneas del cuerpo del jugador, sin el video') }, medio.elemento, lienzoLento, resalte.elemento, capa);
  const estado = h('p', { clase: 'visor-estado', hidden: true }, 'No se detectó el cuerpo en este cuadro.');
  let indice = 0;
  let segundo = cuadros[0]?.segundo ?? 0;
  const capas = { resaltar: Boolean(archivo), lineas: true, pelota: true, mirada: true, mano: true };
  let visibles = new Set();
  let destacada = null;
  let rapidez = 1;
  let lento = null; // reproducción propia en cámara lenta
  let intermedio = null; // cuadro armado entre dos analizados
  // La imagen que se ve: el video o, en cámara lenta, el lienzo fundido (k: su escala).
  const fuente = () => (lento && !lienzoLento.hidden ? { el: lienzoLento, k: lienzoLento.width / (medio.tamano().ancho || 1) } : { el: medio.elemento, k: 1 });

  const escalaPantalla = () => Math.min(window.devicePixelRatio || 1, 3);
  const lugar = () => { const t = medio.tamano(); return rectContenido(marco.clientWidth, marco.clientHeight, t.ancho, t.alto); };
  // Si el video va más allá de lo analizado, no se usa un cuadro viejo.
  const cuadroVigente = () => { const c = cuadros[indice]; return c && Math.abs(segundo - c.segundo) < 0.15 ? c : null; };

  // Lo que usa la imagen del video. Se llama solo cuando ya se ve el cuadro pedido:
  // mientras se busca, queda lo anterior y la máscara nunca cae sobre otra imagen.
  function componer() {
    if (!medio.hayImagen()) return;
    const cuadro = intermedio ?? cuadroVigente();
    if (capas.resaltar && cuadro) resalte.pintar(fuente().el, { silueta: cuadro.silueta, pelota: cuadro.pelota, aro: cuadro.aro ?? aro }, lugar(), escalaPantalla());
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
    const { el, k: escala } = fuente();
    if (archivo) ctx.drawImage(el, zona.x * escala, zona.y * escala, zona.lado * escala, zona.lado * escala, 0, 0, LUPA, LUPA);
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
    const cuadro = intermedio ?? cuadroVigente();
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
    if (lento) return; // las búsquedas de la cámara lenta no son cuadros pedidos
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
    if (!activo && !lento) irCuadro(indice);
  };

  // ---- Cámara lenta ----
  const medidaFoto = () => { const t = medio.tamano(); const k = Math.min(1, LADO_LENTO / Math.max(t.ancho, t.alto, 1)); return [Math.max(1, Math.round(t.ancho * k)), Math.max(1, Math.round(t.alto * k))]; };
  function pedirFoto(i) {
    if (!lento || i < 0 || i >= cuadros.length || lento.fotos.has(i)) return;
    const [w, alto] = medidaFoto();
    const f = { lienzo: h('canvas', { width: w, height: alto }), listo: false };
    lento.fotos.set(i, f);
    const yo = lento;
    yo.cola = yo.cola.then(() => (lento === yo ? medio.captar(tiempoDeBusqueda(cuadros, i), f.lienzo) : null)).then(() => { f.listo = true; });
  }
  const lista = (i) => i >= cuadros.length || Boolean(lento.fotos.get(i)?.listo);
  function mostrarLento(i, f) {
    const A = lento.fotos.get(i);
    const B = lento.fotos.get(i + 1);
    if (A?.listo) {
      const c = lienzoLento.getContext('2d');
      if (lienzoLento.width !== A.lienzo.width || lienzoLento.height !== A.lienzo.height) { lienzoLento.width = A.lienzo.width; lienzoLento.height = A.lienzo.height; }
      c.globalAlpha = 1;
      c.drawImage(A.lienzo, 0, 0);
      if (B?.listo && f > 0) { c.globalAlpha = f; c.drawImage(B.lienzo, 0, 0); c.globalAlpha = 1; }
      lienzoLento.hidden = false;
    }
    indice = Math.min(cuadros.length - 1, f < 0.5 ? i : i + 1);
    segundo = lento.t;
    intermedio = cuadroIntermedio(cuadros[i], cuadros[i + 1], f);
    barra.value = String(indice);
    dibujar();
    componer();
    alCambiar?.({ indice, segundo });
  }
  function empezarLento() {
    if (!cuadros.length) return;
    if (indice >= cuadros.length - 1) indice = 0;
    lento = { t: cuadros[indice].segundo, fotos: new Map(), cola: Promise.resolve(), antes: performance.now(), marcha: 0 };
    play.textContent = 'Pausa';
    const ultimo = cuadros[cuadros.length - 1].segundo;
    const paso = (ahora) => {
      if (!lento) return;
      const dt = Math.min(0.1, (ahora - lento.antes) / 1000);
      lento.antes = ahora;
      let i = indiceEnTiempo(cuadros, lento.t);
      for (let k = 0; k < 4; k += 1) pedirFoto(i + k);
      // Avanza solo con las dos imágenes a mano; si la siguiente no llegó, espera en el cuadro.
      if (lista(i) && lista(i + 1)) {
        lento.t = Math.min(ultimo, lento.t + dt * rapidez);
        const j = indiceEnTiempo(cuadros, lento.t);
        if (j > i && !lista(j + 1)) lento.t = cuadros[j].segundo;
        i = j;
      }
      const a = cuadros[i];
      const b = cuadros[i + 1];
      mostrarLento(i, b ? acotar((lento.t - a.segundo) / (b.segundo - a.segundo), 0, 1) : 0);
      for (const k of lento.fotos.keys()) if (k < i) lento.fotos.delete(k);
      if (lento.t >= ultimo) { pararLento(); irCuadro(cuadros.length - 1); return; }
      lento.marcha = requestAnimationFrame(paso);
    };
    lento.marcha = requestAnimationFrame(paso);
  }
  function pararLento() {
    if (!lento) return;
    cancelAnimationFrame(lento.marcha);
    lento = null;
    intermedio = null;
    lienzoLento.hidden = true;
    play.textContent = 'Ver';
  }
  function cambiarVelocidad(v) {
    rapidez = v;
    const [, corto, largo] = VELOCIDADES.find((x) => x[0] === v) ?? VELOCIDADES[0];
    botonVelocidad.textContent = corto;
    botonVelocidad.setAttribute('aria-label', `Velocidad: ${largo}. Tocá para cambiarla`);
    if (lento && v >= 1) { pararLento(); medio.velocidad(1); medio.reproducir(); } else if (!lento && v < 1 && medio.reproduciendo()) { medio.pausar(); empezarLento(); } else medio.velocidad(1);
  }

  function irCuadro(i) {
    pararLento();
    if (medio.reproduciendo()) medio.pausar();
    indice = acotar(i, 0, cuadros.length - 1);
    segundo = cuadros[indice].segundo;
    medio.ir(tiempoDeBusqueda(cuadros, indice));
    anunciar();
  }

  const barra = h('input', { type: 'range', min: 0, max: cuadros.length - 1, step: 1, 'aria-label': 'Momento del video', clase: 'visor-barra', oninput: () => irCuadro(Number(barra.value)) });
  const play = h('button', { type: 'button', clase: 'boton principal visor-play', onclick: () => {
    if (lento) { pararLento(); irCuadro(indice); } else if (medio.reproduciendo()) medio.pausar(); else if (rapidez < 1) empezarLento(); else medio.reproducir();
  } }, 'Ver');
  const botonVelocidad = h('button', { type: 'button', clase: 'boton visor-velocidad', 'aria-label': 'Velocidad: normal. Tocá para cambiarla', onclick: () => {
    const i = VELOCIDADES.findIndex((x) => x[0] === rapidez);
    cambiarVelocidad(VELOCIDADES[(i + 1) % VELOCIDADES.length][0]);
  } }, '1×');
  const controles = h('div', { clase: 'visor-controles' },
    h('button', { type: 'button', clase: 'boton', onclick: () => irCuadro(indice - 1), 'aria-label': 'Cuadro anterior' }, '‹'), play,
    h('button', { type: 'button', clase: 'boton', onclick: () => irCuadro(indice + 1), 'aria-label': 'Cuadro siguiente' }, '›'), botonVelocidad, barra);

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
    lento: (v) => cambiarVelocidad(v ? 0.25 : 1),
    destruir() {
      pararLento();
      observador?.disconnect();
      window.removeEventListener('resize', redibujar);
      medio.destruir();
    },
  };
}
