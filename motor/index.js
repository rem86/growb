// Motor de análisis de GrowB. Interfaz: docs/sdd/02-diseno-tecnico.md, sección 10, y README.md.
import { MANOS, MUESTRA_PERSONAS, PELOTA, PUNTOS, VERSION_MOTOR } from './constantes.js';
import { categoriasDe, describir, revisarCriterios } from './criterios.js';
import { buscarAro, seguirAro } from './aro.js';
import { calcularDatos } from './datos.js';
import { ErrorGrowB } from './errores.js';
import { evaluarBandejaCon, evaluarCon, evaluarDefensaCon, revisarPuntos } from './evaluacion.js';
import { MEDIBLES_BANDEJA } from './bandeja.js';
import { MEDIBLES_DEFENSA } from './defensa.js';
import { mediana, redondear } from './geometria.js';
import { crearSeguidor, zonaDeLejano } from './jugador.js';
import { leerPartido } from './partido_lectura.js';
import { buscarJugadas } from './partido.js';
import { detectarMano, direccion, liberacionDe } from './liberacion.js';
import { completarManos, elegirMano, zonaDeMano } from './manos.js';
import { MEDIBLES } from './metricas.js';
import { calcularMiradas } from './mirada.js';
import { intervaloMediano, largoDeTronco, limpiarCuerpo, prepararSeries } from './limpieza.js';
import { crearBuscador, seguirPelota } from './pelota.js';
import { crearDetector } from './pose.js';
import { leerVideo, revisarArchivo, revisarCancelado } from './video.js';
import { analizarJuego } from './juego.js';
import { ajustarVuelo, prolongar } from './vuelo.js';

export { ErrorGrowB };

const DIAMETRO_MEDIO = 0.23; // m. Solo para el dibujo del vuelo: la categoría todavía no se conoce.

let criterios = null;
let criteriosBandeja = null; // copia de docs/ejercicios/bandeja_criterios.json
let criteriosDefensa = null; // copia de docs/ejercicios/defensa_criterios.json
let detector = null; // promesa; solo si se llamó a prepararModelo()

async function leerJson(nombre) {
  try {
    const r = await fetch(new URL(nombre, import.meta.url));
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } catch {
    throw new ErrorGrowB('criterios_no_disponibles', 'No se pudieron cargar los criterios de evaluación. Recargá la página.');
  }
}

export async function cargarCriterios() {
  if (criterios && criteriosBandeja && criteriosDefensa) return;
  const [tiro, bandeja, defensa] = await Promise.all([leerJson('criterios.json'), leerJson('bandeja.json'), leerJson('defensa.json')]);
  criterios = revisarCriterios(tiro, MEDIBLES);
  criteriosBandeja = revisarCriterios(bandeja, MEDIBLES_BANDEJA);
  criteriosDefensa = revisarCriterios(defensa, MEDIBLES_DEFENSA);
}

// Los ejercicios que el motor sabe evaluar, en el orden en que se ofrecen.
export const EJERCICIOS = [{ id: 'tiro_libre', nombre: 'Tiro libre' }, { id: 'bandeja', nombre: 'Bandeja' }, { id: 'defensa', nombre: 'Defensa' }];

function cargados() {
  if (!criterios) throw new ErrorGrowB('criterios_no_cargados', 'Todavía se están cargando los criterios de evaluación.');
  return criterios;
}

export const categorias = (anio = new Date().getFullYear()) => categoriasDe(cargados(), anio);
const deBandeja = () => { cargados(); return criteriosBandeja; };
const deDefensa = () => { cargados(); return criteriosDefensa; };
const deEjercicio = (ejercicio) => (ejercicio === 'bandeja' ? deBandeja() : ejercicio === 'defensa' ? deDefensa() : cargados());
export const describirCriterio = (criterioId, mano, ejercicio = 'tiro_libre') => describir(deEjercicio(ejercicio), criterioId, mano);
// opciones: {grupo_edad, ejercicio}. Sin ejercicio, tiro libre (los análisis guardados antes de la bandeja).
export const evaluar = (puntosVideo, opciones = {}) => (opciones.ejercicio === 'bandeja' ? evaluarBandejaCon(deBandeja(), puntosVideo, opciones) : opciones.ejercicio === 'defensa' ? evaluarDefensaCon(deDefensa(), puntosVideo, opciones) : evaluarCon(cargados(), puntosVideo, opciones));
export const fichaDe = (ejercicio) => deEjercicio(ejercicio);

// Modo partido (D-27): encuentra las jugadas de todos los jugadores. No evalúa la técnica.
export async function analizarPartido(archivo, { grupo_edad, alAvanzar = () => {}, senal } = {}) {
  revisarArchivo(archivo);
  const lectura = await leerPartido(archivo, { alAvanzar, senal });
  return { duracion: lectura.duracion, ...buscarJugadas(lectura, { grupo_edad }) };
}
// Análisis de juego (D-28): describe el juego colectivo de cada color de camiseta. Usa la misma lectura que el partido.
let fichaJuego = null;
export async function analizarJuegoVideo(archivo, { grupo_edad, alAvanzar = () => {}, senal } = {}) {
  revisarArchivo(archivo);
  fichaJuego ??= await leerJson('analisis_juego.json');
  const lectura = await leerPartido(archivo, { alAvanzar, senal });
  return analizarJuego(lectura, { grupo_edad, ficha: fichaJuego });
}
export const textosJuego = async () => { fichaJuego ??= await leerJson('analisis_juego.json'); return fichaJuego.textos; };
export const datosPorCuadro = (puntosVideo) => calcularDatos(puntosVideo);
export function detectarLiberacion(puntosVideo) {
  revisarPuntos(puntosVideo);
  return liberacionDe(prepararSeries(puntosVideo));
}

// Opcional. Deja el modelo en memoria para poder analizar sin conexión (CA-01). liberarModelo() lo suelta.
export async function prepararModelo() {
  detector ??= crearDetector();
  try { await detector; } catch (e) { detector = null; throw e; }
}

export async function liberarModelo() {
  const actual = detector;
  detector = null;
  (await actual?.catch(() => null))?.liberar();
}

// Elige al jugador y limpia los puntos una sola vez. Función pura.
// pelotas: una por cuadro, o nada. Solo ayuda a elegir si hay varias personas.
export function armarCuerpo({ ancho, alto, tiempos, seguidor, pelotas, sinPelota = false }) {
  const { puntos, aviso } = seguidor.elegir(pelotas, { sinPelota });
  const cuadros = limpiarCuerpo({ ancho, alto, cuadros: tiempos.map((segundo, cuadro) => ({ cuadro, segundo, puntos: puntos[cuadro], pelota: null })) });
  return { cuadros, crudos: puntos, tronco: largoDeTronco({ cuadros, ancho, alto }), avisos: aviso ? [aviso] : [] };
}

// Dónde y cuándo conviene mirar con detalle, según el movimiento del brazo. Función pura.
export function planearRepaso({ cuadros, ancho, alto, mano = 'auto' }) {
  const lado = mano === 'auto' ? detectarMano({ ancho, alto, cuadros }).mano : mano;
  const s = prepararSeries({ ancho, alto, cuadros, mano: lado });
  const salida = liberacionDe(s)?.segundo ?? null;
  const entre = (i, antes, despues) => salida !== null && s.t[i] >= salida - antes && s.t[i] <= salida + despues;
  const cada = (paso, denso) => {
    let ultimo = -Infinity;
    return (i) => {
      if (!denso(i) && s.t[i] - ultimo < paso(i) - 0.3 * s.intervalo) return false;
      ultimo = s.t[i];
      return true;
    };
  };
  const indices = cuadros.map((_, i) => i);
  const intensos = new Set(indices.filter((i) => entre(i, PELOTA.antes, PELOTA.despues)));
  return {
    lado, salida, mira: direccion(s), intensos,
    pelota: new Set(indices.filter(cada((i) => (salida === null || entre(i, PELOTA.previa, Infinity) ? PELOTA.paso : PELOTA.pasoLejano), (i) => intensos.has(i)))),
    manos: new Set(indices.filter((i) => entre(i, MANOS.antes, MANOS.despues)).filter(cada(() => MANOS.paso, (i) => entre(i, 0.1, 0.35)))),
  };
}

// Pelota, manos, mirada y mano de tiro sobre el cuerpo ya limpio. Función pura.
// candidatos[i]: pelotas posibles en píxeles, o null si no se buscó. vistas[i]: {confianza, puntos en píxeles} | null.
// imagenes: [{cuadro, datos}] repartidas en el video, para buscar el aro. mira: hacia dónde tira.
export function armarPuntos({ ancho, alto, cuadros: cuerpo, crudos = [], tronco, avisos: previos = [], candidatos, vistas = [], ladoManos = 'derecha', siluetas, imagenes = [], chicas = null, mira = null, mano = 'auto' }) {
  const pelotas = seguirPelota({ cuadros: cuerpo, candidatos, ancho, alto, tronco });
  let cuadros = cuerpo.map((c, i) => ({ ...c, pelota: pelotas[i] }));
  const deteccion = mano === 'auto' ? detectarMano({ ancho, alto, cuadros }) : { mano, confianza: null };
  // Después de la última vez que se vio, la pelota sigue su parábola mientras esté en la imagen.
  const s = prepararSeries({ ancho, alto, cuadros, mano: deteccion.mano });
  const salida = liberacionDe(s);
  const vuelo = salida && s.tronco ? ajustarVuelo(s, salida.cuadro, DIAMETRO_MEDIO) : null;
  if (vuelo) cuadros = prolongar(vuelo, cuadros, { ancho, alto });
  // Sin vuelo, lo que midió la pelota donde se vio; si no se vio, cerca de 0,45 troncos.
  const radios = pelotas.filter((p) => p && !p.estimado).map((p) => p.radio * ancho);
  const diametro = vuelo ? DIAMETRO_MEDIO / vuelo.metros : radios.length >= 5 ? 2 * mediana(radios) : (tronco ?? 0) * 0.45;
  const aros = !chicas ? [] : seguirAro(imagenes.map((m) => ({
    cuadro: m.cuadro,
    aro: buscarAro({ datos: m.datos, ancho, alto, vuelo, diametro, mira, persona: cajaDe(cuerpo[m.cuadro], { ancho, alto, margen: (tronco ?? 0) * 0.2 }) }),
  })), chicas);
  const aro = aros[salida?.cuadro ?? 0] ?? null;
  const avisos = [...previos];
  if (deteccion.confianza !== null && deteccion.confianza < 0.6) {
    avisos.push({ codigo: 'mano_dudosa', mensaje: `No se distingue bien con qué mano tira. Se midió el lado ${deteccion.mano === 'derecha' ? 'derecho' : 'izquierdo'}.` });
  }
  if (!pelotas.some(Boolean)) avisos.push({ codigo: 'pelota_no_detectada', mensaje: 'No se detectó la pelota en el video. Se muestran los demás datos.' });
  const conMano = vistas.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  const manos = tronco && conMano.length ? completarManos({ cuadros, vistas: cuadros.map((_, i) => vistas[i] ?? null), lado: ladoManos, ancho, alto, desde: vistas.desde ?? conMano[0], hasta: vistas.hasta ?? conMano.at(-1) }) : [];
  const miradas = calcularMiradas({ cuadros, ancho, alto, tronco });
  cuadros = cuadros.map((c, i) => ({ ...c, mirada: miradas[i], aro: aros[i] ?? null, manos: manos[i] ?? [], silueta: siluetas?.get(crudos[i]) ?? null }));
  return { mano: deteccion.mano, mano_confianza: deteccion.confianza, cuadros, avisos, aro };
}

function cajaDe(cuadro, { ancho, alto, margen }) {
  const p = (cuadro?.puntos ?? []).filter((q) => q && q.visibilidad > 0.3);
  if (!p.length) return null;
  const [xs, ys] = [p.map((q) => q.x * ancho), p.map((q) => q.y * alto)];
  return { x1: Math.min(...xs) - margen, x2: Math.max(...xs) + margen, y1: Math.min(...ys) - margen, y2: Math.max(...ys) + margen };
}

const MAX_IMAGENES = 16;
const ANCHO_CHICA = 256;

// Guarda cada cuadro en grises y reducido: con eso se sigue al aro.
function crearAchicador({ ancho, alto }) {
  const lienzo = document.createElement('canvas');
  lienzo.width = ANCHO_CHICA;
  lienzo.height = Math.max(1, Math.round(ANCHO_CHICA * alto / ancho));
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  const chicas = { ancho: lienzo.width, alto: lienzo.height, grises: [] };
  return { chicas, agregar(fuente) {
    ctx.drawImage(fuente, 0, 0, lienzo.width, lienzo.height);
    const { data } = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
    const gris = new Uint8Array(lienzo.width * lienzo.height);
    for (let k = 0; k < gris.length; k += 1) gris[k] = 0.3 * data[4 * k] + 0.59 * data[4 * k + 1] + 0.11 * data[4 * k + 2];
    chicas.grises.push(gris);
  } };
}

function leerImagen(lienzo) {
  return { datos: lienzo.getContext('2d').getImageData(0, 0, lienzo.width, lienzo.height).data };
}

// ejercicio: el elegido con el botón; en la defensa (sin pelota) se analiza a la persona que mejor se ve.
export async function analizarVideo(archivo, { mano = 'auto', alAvanzar = () => {}, senal, ejercicio = 'tiro_libre' } = {}) {
  if (mano !== 'auto' && !PUNTOS[mano]) throw new ErrorGrowB('mano_invalida', 'La mano de tiro no es válida.');
  revisarArchivo(archivo);
  revisarCancelado(senal);
  const ms = { modelo: 0, muestra: 0, pose: 0, pelota: 0, manos: 0, aro: 0 };
  const veces = { pelota: 0, manos: 0 };
  const medirTiempo = (etapa, f) => {
    const antes = performance.now();
    try { return f(); } finally { ms[etapa] += performance.now() - antes; }
  };
  const comienzo = performance.now();
  alAvanzar({ etapa: 'cargando_modelo', fraccion: 0 });
  const propio = detector === null;
  const modelo = await (detector ?? crearDetector());
  ms.modelo = performance.now() - comienzo;
  let contador = null;
  try {
    revisarCancelado(senal);
    alAvanzar({ etapa: 'cargando_modelo', fraccion: 1 });
    let seguidor;
    let tamano; // del lienzo, en píxeles
    let personas = 1;
    const cajas = []; // personas vistas en cada muestra
    let lejano = null; // {zona, personas} si el jugador se ve chico
    let armado;
    const imagenes = [];
    let achicador;
    const siluetas = new WeakMap(); // por los puntos de cada persona
    contador = await modelo.crearContador();
    ms.muestra = performance.now() - comienzo - ms.modelo;
    const v = await leerVideo(archivo, {
      senal,
      muestras: MUESTRA_PERSONAS,
      alAbrir: ({ ancho, alto, lienzo }) => {
        seguidor = crearSeguidor({ ancho, alto });
        tamano = { ancho: lienzo.width, alto: lienzo.height };
        achicador = crearAchicador(tamano);
      },
      alMuestrear: (lienzo) => { personas = Math.max(personas, medirTiempo('muestra', () => contador.contar(lienzo))); cajas.push(medirTiempo('muestra', () => contador.ubicar(lienzo))); },
      alEmpezar: async () => {
        contador.liberar();
        contador = null;
        lejano = zonaDeLejano(cajas, tamano);
        if (lejano) personas = lejano.personas;
        await modelo.empezar(personas > 1);
      },
      alCuadro: (lienzo, segundo) => {
        const vistas = medirTiempo('pose', () => modelo.detectar(lienzo, lejano?.zona));
        for (const p of vistas) siluetas.set(p.puntos, p.silueta);
        seguidor.agregar(segundo, vistas.map((p) => p.puntos));
        medirTiempo('aro', () => achicador.agregar(lienzo));
      },
      alTerminar: async ({ tiempos, revisar }) => {
        const detectar = (lienzo) => (zona) => { veces.pelota += 1; return medirTiempo('pelota', () => modelo.detectarPelotas(lienzo, zona)); };
        // Con varias personas, quién tiene la pelota ayuda a elegir.
        const grupo = seguidor.candidatas();
        let pelotas;
        if (grupo.length > 1 && modelo.conPelota) {
          pelotas = tiempos.map(() => null);
          const salto = Math.max(1, Math.round(tiempos.length / 25));
          await revisar(tiempos.map((_, i) => i).filter((i) => i % salto === 0), (lienzo, i) => {
            const vistas = grupo.flatMap((puntos) => {
              const uno = [{ segundo: tiempos[i], puntos: puntos[i] }];
              const tronco = largoDeTronco({ cuadros: uno, ...tamano });
              return tronco ? crearBuscador({ cuadros: uno, ...tamano, tronco, detectar: detectar(lienzo) }).buscar(0).filter((d) => d.confianza >= 0.3) : [];
            });
            const d = vistas.sort((a, b) => b.confianza - a.confianza)[0];
            if (d) pelotas[i] = { x: d.x / tamano.ancho, y: d.y / tamano.alto, radio: (d.ancho + d.alto) / 4 / tamano.ancho, confianza: d.confianza };
          });
        }
        const cuerpo = armarCuerpo({ ...tamano, tiempos, seguidor, pelotas, sinPelota: ejercicio === 'defensa' });
        const { cuadros, tronco } = cuerpo;
        const plan = planearRepaso({ cuadros, ...tamano, mano });
        const candidatos = tiempos.map(() => null);
        const vistas = tiempos.map(() => null);
        if (tronco) {
          let lienzoActual;
          const pasoAro = Math.max(0.4, (tiempos.at(-1) - tiempos[0]) / MAX_IMAGENES);
          const buscador = crearBuscador({ cuadros, ...tamano, tronco, salida: plan.salida ?? Infinity, mira: plan.mira, detectar: (zona) => detectar(lienzoActual)(zona),
            leer: (z) => medirTiempo('pelota', () => lienzoActual.getContext('2d').getImageData(z.x, z.y, z.lado, z.lado).data) });
          const conPelota = (i) => modelo.conPelota && plan.pelota.has(i);
          const conManos = (i) => modelo.conManos && plan.manos.has(i);
          const enManos = { lado: plan.lado, ...tamano, tronco };
          await revisar(tiempos.map((_, i) => i).filter((i) => conPelota(i) || conManos(i)), (lienzo, i) => {
            lienzoActual = lienzo;
            // Varias imágenes para el aro: la cámara puede moverse.
            if (imagenes.length < MAX_IMAGENES && tiempos[i] >= (imagenes.length ? tiempos[imagenes.at(-1).cuadro] + pasoAro : 0)) imagenes.push({ cuadro: i, ...leerImagen(lienzo) });
            if (conPelota(i)) candidatos[i] = buscador.buscar(i, { intenso: plan.intensos.has(i) });
            const zona = conManos(i) ? zonaDeMano(cuadros[i], enManos) : null;
            if (zona) {
              veces.manos += 1;
              vistas[i] = elegirMano(medirTiempo('manos', () => modelo.detectarManos(lienzo, zona)), cuadros[i], enManos);
            }
          });
          Object.assign(vistas, { desde: Math.min(...plan.manos), hasta: Math.max(...plan.manos) });
        }
        armado = () => armarPuntos({ ...tamano, ...cuerpo, candidatos, vistas, ladoManos: plan.lado, siluetas, imagenes, chicas: achicador.chicas, mira: plan.mira, mano });
      },
      alAvanzar: (fraccion) => alAvanzar({ etapa: 'leyendo_video', fraccion }),
    });
    const antes = performance.now();
    const puntos = armado();
    const fin = performance.now();
    return {
      version_motor: VERSION_MOTOR, duracion: v.duracion, ancho: v.ancho, alto: v.alto,
      fps_estimado: redondear(1 / intervaloMediano(v.tiempos), 1), ...puntos, lectura: v.lectura,
      // Milisegundos por etapa. "busqueda" y "repaso" incluyen esperar cada cuadro del video.
      rendimiento: {
        ...Object.fromEntries(Object.entries({ ...v.ms, ...ms, calculo: fin - antes, total: fin - comienzo }).map(([n, x]) => [n, Math.round(x)])),
        cuadros: v.tiempos.length, detecciones_pelota: veces.pelota, detecciones_manos: veces.manos, personas, recorte: lejano?.zona ?? null,
      },
    };
  } catch (e) {
    if (e instanceof ErrorGrowB) throw e;
    console.error(e);
    throw new ErrorGrowB('analisis_fallido', 'El análisis se interrumpió por un problema inesperado. Probá de nuevo con el mismo video.');
  } finally {
    contador?.liberar();
    if (propio) modelo.liberar();
  }
}
