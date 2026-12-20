// Pruebas reutilizables: corren igual en pruebas.html y en la terminal (terminal.js).
import { PUNTOS, TAMANO_MAXIMO } from '../constantes.js';
import { categoriasDe, describir, grupoDe, revisarCriterios } from '../criterios.js';
import { ErrorGrowB } from '../errores.js';
import { comparar, evaluarCon } from '../evaluacion.js';
import { detectarMano, liberacionDe } from '../liberacion.js';
import { angulo, redondear } from '../geometria.js';
import { crearSeguidor, zonaDeLejano } from '../jugador.js';
import { prepararSeries } from '../limpieza.js';
import { buscarPorColor, crearBuscador, seguirPelota } from '../pelota.js';
import { MEDIBLES } from '../metricas.js';
import { estadoDeDimension, estadoDeFase } from '../analisis.js';
import { buscarAro, seguirAro } from '../aro.js';
import { completarManos, elegirMano } from '../manos.js';
import { empaquetar } from '../silueta.js';
import { ajustarVuelo, rapidezEn } from '../vuelo.js';
import { calcularDatos } from '../datos.js';
import { planificar } from '../tiempos.js';
import { leerVideo, revisarArchivo } from '../video.js';
import * as motor from '../index.js';
import { crearTiro, SALIDA } from './sintetico.js';
import { crearBandeja } from './sintetico_bandeja.js';
import { crearDefensa } from './sintetico_defensa.js';
import { crearPartido, crearJuego } from './sintetico_partido.js';
import { analizarJuego } from '../juego.js';
import { buscarJugadas, vuelosDePelota } from '../partido.js';
import { eventosDefensa, MEDIBLES_DEFENSA } from '../defensa.js';
import { eventosBandeja, MEDIBLES_BANDEJA, reconocerVolcada } from '../bandeja.js';
import { evaluarBandejaCon, evaluarDefensaCon } from '../evaluacion.js';
import { crearVideoFalso } from './video_falso.js';

const copia = (x) => JSON.parse(JSON.stringify(x));
const ver = (x) => JSON.stringify(x);

function igual(real, esperado, que = 'valor') {
  if (ver(real) !== ver(esperado)) throw new Error(`${que}: se esperaba ${ver(esperado)} y se obtuvo ${ver(real)}`);
}
function cerca(real, esperado, tolerancia, que = 'valor') {
  if (typeof real !== 'number' || !(Math.abs(real - esperado) <= tolerancia)) throw new Error(`${que}: se esperaba ${esperado} ± ${tolerancia} y se obtuvo ${real}`);
}
function cierto(x, que) { if (!x) throw new Error(`No se cumple: ${que}`); }
async function lanza(f, codigo) {
  let error = null;
  try { await f(); } catch (e) { error = e; }
  cierto(error instanceof ErrorGrowB, `lanza ErrorGrowB ${codigo} (se obtuvo ${error ?? 'ningún error'})`);
  igual(error.codigo, codigo, 'codigo');
  cierto(error.message.length > 10, 'el mensaje explica el problema');
  return error;
}

const MINI = { grupo_edad: 'mini' };
const PREMINI = { grupo_edad: 'premini' };

// El mismo camino que un video real, desde los puntos crudos: elección, limpieza y mano.
const candidatosDe = ({ cuadros, ancho, alto }) => cuadros.map(({ pelota: p }) => (p ? [{ x: p.x * ancho, y: p.y * alto, ancho: 2 * p.radio * ancho, alto: 2 * p.radio * ancho, confianza: p.confianza }] : []));
function procesar(tiro, { mano = 'auto', ...extra } = {}) {
  const seguidor = crearSeguidor(tiro);
  tiro.cuadros.forEach((c) => seguidor.agregar(c.segundo, c.puntos ? [c.puntos] : []));
  const cuerpo = motor.armarCuerpo({ ...tiro, tiempos: tiro.cuadros.map((c) => c.segundo), seguidor });
  return { ...tiro, ...motor.armarPuntos({ ancho: tiro.ancho, alto: tiro.alto, ...cuerpo, candidatos: candidatosDe(tiro), mano, ...extra }) };
}
const tiroLimpio = (opciones, extra) => procesar(crearTiro(opciones), extra);
const medida = (r, id) => r.mediciones_a_validar.find((m) => m.criterio_id === id);
const oficial = (r, id) => r.correcciones.find((m) => m.criterio_id === id);
const avisos = (r) => r.avisos.map((a) => a.codigo);
const noMedido = (r, id) => r.no_medidos.find((m) => m.criterio_id === id);

function activar(criterios, id, grupo, cambios = {}) {
  const c = copia(criterios);
  Object.assign(c.criterios.find((x) => x.criterio_id === id).grupos[grupo], { estado: 'activo', error_medicion: 2 }, cambios);
  return revisarCriterios(c, MEDIBLES);
}

// Solo los primeros puntos importan para medir al jugador: el resto del cuerpo no cambia.
const ocultar = (nombres, cuando = () => true) => (c, { PUNTOS: p }) => {
  if (cuando(c.segundo)) for (const n of nombres) c.puntos[p[n]].visibilidad = 0.1;
};

export function listarPruebas(criterios) {
  const pruebas = [];
  const prueba = (nombre, f) => pruebas.push({ nombre, f });
  const eval_ = (tiro, opciones = MINI, c = criterios) => evaluarCon(c, tiro.avisos ? tiro : procesar(tiro), opciones);

  // ---- Categorías ----
  prueba('criterios.json es válido, en la versión 1.2, y el motor mide todos', () => {
    revisarCriterios(criterios, MEDIBLES);
    igual([criterios.version, criterios.criterios.map((c) => c.criterio_id).sort()], ['1.2', [...MEDIBLES].sort()]);
  });
  prueba('categorías de la CAB: límites entre grupos, sin huecos, y sin tope en mayores', () => {
    const c = categoriasDe(criterios, 2026);
    igual(c.map((g) => [g.grupo_edad, g.categorias_cab, g.anios, g.anios_texto]), [
      ['premini', ['U7', 'U9'], [2017, 2018, 2019, 2020], '2017 a 2020'], ['mini', ['U11'], [2015, 2016], '2015 a 2016'],
      ['juveniles', ['U13', 'U15', 'U17'], [2009, 2010, 2011, 2012, 2013, 2014], '2009 a 2014'], ['mayores', ['U21', 'Mayores'], [2008], '2008 y antes']]);
    cierto(c.every((g) => g.diferencias.length >= 3), 'explica las diferencias (RF-43)');
    igual(categoriasDe(criterios, 2027).map((g) => g.anios.at(-1)), [2021, 2017, 2015, 2009]);
  });
  prueba('sin categoría, desconocida o año imposible', async () => {
    const tiro = crearTiro();
    for (const g of [undefined, null, '']) await lanza(() => eval_(tiro, { grupo_edad: g }), 'categoria_ausente');
    for (const g of ['U7', 'MINI', 'constructor']) await lanza(() => grupoDe(criterios, g), 'categoria_no_disponible');
    for (const a of [undefined, NaN, 1800, '2026']) await lanza(() => categoriasDe(criterios, a), 'anio_invalido');
  });
  prueba('cambiar la categoría reevalúa los mismos puntos (CA-03)', () => {
    const tiro = tiroLimpio({ rodilla: 168 });
    igual([PREMINI, MINI].map((g) => medida(eval_(tiro, g), 'flexion_rodilla').estado_propuesto), ['correcto', 'corregir']);
  });
  prueba('describir criterio: nombre y zona por mano', () => {
    igual(describir(criterios, 'extension_codo', 'derecha'), { nombre: 'Extensión del codo', zona: [12, 14, 16] });
    igual(describir(criterios, 'flexion_rodilla', 'izquierda').zona, [23, 25, 27]);
    igual(describir(criterios, 'flexion_rodilla').zona, [24, 26, 28, 23, 25, 27]);
  });

  // ---- Geometría y mediciones ----
  prueba('ángulos conocidos', () => {
    cerca(angulo({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 0, y: 1 }), 180, 1e-9);
    cerca(angulo({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 1, y: 0 }), 90, 1e-9);
    igual(angulo({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }), null);
  });
  for (const mano of ['derecha', 'izquierda']) for (const [forma, ancho, alto] of [['vertical', 1080, 1920], ['horizontal', 1920, 1080]]) {
    prueba(`tiro conocido: ${mano}, ${forma}`, () => {
      const tiro = tiroLimpio({ mano, ancho, alto, tronco: ancho > alto ? 190 : 260, rodilla: 112, codoFinal: 166 });
      igual(tiro.mano, mano, 'mano detectada');
      const r = eval_(tiro);
      igual(r.liberacion.metodo, 'pelota');
      cerca(r.liberacion.segundo, SALIDA, 0.035, 'salida');
      cerca(medida(r, 'extension_codo').valor, 166, 1.5, 'codo');
      cerca(medida(r, 'flexion_rodilla').valor, 112, 1.5, 'rodilla');
      cerca(medida(r, 'flexion_rodilla').momento.segundo, 1.5, 0.035, 'instante de rodilla');
      cerca(medida(r, 'altura_pelota').momento.segundo, 1.65, 0.035, 'instante de pelota');
    });
  }
  prueba('a 30 cuadros por segundo no se recortan los picos', () => {
    const r = eval_(crearTiro({ fps: 30, rodilla: 100, codoFinal: 170 }));
    cerca(medida(r, 'extension_codo').valor, 170, 2);
    cerca(medida(r, 'flexion_rodilla').valor, 100, 2);
  });
  prueba('frecuencia variable: usa los tiempos reales', () => {
    const tiempos = [];
    for (let t = 0, i = 0; t < 3.5; i += 1) { tiempos.push(t); t += i % 3 ? 1 / 60 : 1 / 24; }
    const r = eval_(crearTiro({ tiempos }));
    cerca(medida(r, 'flexion_rodilla').valor, 110, 2);
    cerca(medida(r, 'flexion_rodilla').momento.segundo, 1.5, 0.05);
  });
  prueba('con ruido de 3 px, error menor de 4 grados', () => {
    const r = eval_(crearTiro({ ruido: 3 }));
    cerca(medida(r, 'extension_codo').valor, 165, 4);
    cerca(medida(r, 'flexion_rodilla').valor, 110, 4);
  });
  prueba('un salto de un solo cuadro no crea un pico falso', () => {
    const r = eval_(crearTiro({ codoFinal: 140, alterar: (c, { PUNTOS: p }) => { if (c.cuadro === 126) c.puntos[p.muneca].x -= 0.3; } }));
    cerca(medida(r, 'extension_codo').valor, 140, 2);
  });
  prueba('altura de la pelota: valor exacto, arriba y abajo de los ojos', () => {
    for (const [altura, estado] of [[0.5, 'correcto'], [-0.4, 'corregir']]) {
      const tiro = tiroLimpio();
      const { cuadro } = medida(eval_(tiro), 'altura_pelota').momento;
      tiro.cuadros[cuadro].pelota.y = tiro.cuadros[cuadro].puntos[PUNTOS.derecha.ojo].y - altura * 260 / tiro.alto;
      const m = medida(eval_(tiro), 'altura_pelota');
      cerca(m.valor, altura, 0.011);
      igual([m.estado_propuesto, m.fase], [estado, 'elevacion']);
    }
  });
  prueba('sin pelota en ese cuadro: altura estimada y marcada; sin pelota en todo el video, sin dato (RF-45)', () => {
    const r = eval_(crearTiro({ alterar: (c) => { if (c.segundo > 1.4 && c.segundo < 1.85) c.pelota = null; } }));
    const [m, vista] = [medida(r, 'altura_pelota'), medida(eval_(crearTiro()), 'altura_pelota')];
    igual([m.estimado, vista.estimado, r.liberacion.metodo], [true, false, 'pelota']);
    cerca(m.valor, vista.valor, 0.15, 'cerca de la real');
    cierto(m.confianza < vista.confianza, 'menos confianza');
    const nada = eval_(crearTiro({ conPelota: false }));
    igual([medida(nada, 'altura_pelota'), noMedido(nada, 'altura_pelota').codigo], [undefined, 'video']);
    cierto(/No se distingue la pelota/.test(noMedido(nada, 'altura_pelota').motivo), 'motivo claro');
  });

  // Recalcula el valor solo con lo que recibe la interfaz: geometria y tamaño del video.
  const recalcular = (g, { ancho, alto }) => {
    const p = g.puntos.map((q) => ({ x: q.x * ancho, y: q.y * alto }));
    if (g.tipo === 'angulo') return redondear(angulo(...p), 1);
    const [ojo, pelota, hombro, cadera] = p;
    return redondear((ojo.y - pelota.y) / Math.hypot(hombro.x - cadera.x, hombro.y - cadera.y), 2);
  };
  for (const [mano, ancho, alto] of [['derecha', 1080, 1920], ['izquierda', 1920, 1080]]) {
    prueba(`lo que se dibuja es lo que se mide: ${mano}, ${ancho} × ${alto} (CA-09)`, () => {
      const tiro = tiroLimpio({ mano, ancho, alto, tronco: 190, ruido: 3 });
      const r = eval_(tiro);
      igual(r.mediciones_a_validar.length, 13);
      const mismo = (g, cuadro) => g.puntos.filter((q) => !['vertical', 'horizontal', 'nudillo_medio'].includes(q.nombre)).forEach((q) => {
        const p = q.indice === null ? tiro.cuadros[cuadro].pelota : tiro.cuadros[cuadro].puntos[q.indice];
        cerca(q.x, p.x, 1e-12, `${q.nombre} x`);
        cerca(q.y, p.y, 1e-12, `${q.nombre} y`);
      });
      const datos = calcularDatos(tiro);
      const variable = { extension_codo: 'codo', flexion_rodilla: 'rodilla', altura_pelota: 'altura_pelota' };
      for (const m of r.mediciones_a_validar.filter((x) => x.geometria)) {
        mismo(m.geometria, m.momento.cuadro); // los puntos son los del esqueleto
        // Una velocidad se dibuja con el ángulo de ese instante; un signo no cambia el ángulo.
        if (m.unidad !== 'grados por segundo') cerca(recalcular(m.geometria, tiro), m.unidad === 'grados' ? Math.abs(m.valor) : m.valor, m.unidad === 'grados' ? 0.1001 : 0.01001, m.criterio_id);
        if (variable[m.criterio_id]) igual(datos.cuadros[m.momento.cuadro].valores[variable[m.criterio_id]], m.valor, `${m.criterio_id} en los datos por cuadro`);
      }
      datos.cuadros.forEach((c, i) => Object.entries(c.geometria).forEach(([id, g]) => {
        mismo(g, i);
        cerca(recalcular(g, tiro), c.valores[id], id === 'altura_pelota' ? 0.01001 : 0.1001, id);
      }));
      const p = PUNTOS[mano];
      igual(medida(r, 'flexion_rodilla').geometria.puntos.map((q) => [q.indice, q.nombre]), [[p.cadera, 'cadera'], [p.rodilla, 'rodilla'], [p.tobillo, 'tobillo']]);
      igual(medida(r, 'altura_pelota').geometria.puntos.map((q) => q.indice), [p.ojo, null, p.hombro, p.cadera]);
    });
  }
  prueba('datos por cuadro: todas las variables, sin rango, y null donde no se ve', () => {
    const tiro = tiroLimpio({ alterar: (c, { PUNTOS: p }) => { if (c.segundo > 2.5) c.puntos[p.muneca].visibilidad = 0; } });
    const d = calcularDatos(tiro);
    igual(d.variables.map((v) => v.id), ['rodilla', 'cadera', 'codo', 'hombro', 'tronco', 'altura_pelota', 'mirada_pelota', 'velocidad_pierna', 'velocidad_brazo', 'velocidad_cadera', 'velocidad_pelota', 'dedos_abiertos']);
    cierto(d.cuadros.every((c) => Object.keys(c.valores).length === d.variables.length), 'un valor o null por variable');
    igual(d.cuadros.length, tiro.cuadros.length);
    const c = d.cuadros[90]; // 1,5 s: flexión máxima
    cerca(c.valores.rodilla, 110, 1);
    cerca(c.valores.cadera, 145, 1, 'tronco vertical y muslo inclinado 35°');
    cerca(c.valores.tronco, 0, 0.2);
    cierto(c.valores.hombro > 0 && c.valores.altura_pelota !== null && c.pelota, 'hombro y pelota');
    const tarde = d.cuadros.at(-1);
    igual([tarde.valores.codo, tarde.geometria.codo, tarde.valores.rodilla === null], [null, undefined, false]);
  });
  prueba('limpiar no cambia la estructura, y lo completado queda señalado', () => {
    const tiro = tiroLimpio({ alterar: (c, { PUNTOS: p }) => { if (c.cuadro === 60) c.puntos[p.codo].visibilidad = 0.1; if (c.cuadro === 70) c.puntos = null; } });
    cierto(tiro.cuadros.every((c) => c.puntos.length === 33), '33 puntos');
    igual([tiro.cuadros[60].puntos[14].visibilidad, tiro.cuadros[70].puntos[14].visibilidad], [0.5, 0.5]);
  });
  prueba('criterio activo: geometría aparte, sin tocar el contrato', () => {
    const tiro = tiroLimpio({ codoFinal: 135 });
    const r = eval_(tiro, MINI, activar(criterios, 'extension_codo', 'mini'));
    const o = oficial(r, 'extension_codo');
    igual(Object.keys(o).sort(), ['ejercicio', 'fase', 'criterio_id', 'grupo_edad', 'estado', 'codigo_no_evaluable', 'motivo_no_evaluable', 'medicion', 'momento', 'que', 'como', 'por_que', 'ejercicio_correctivo', 'prioridad', 'respaldo'].sort(), 'campos');
    igual(r.geometrias.map((g) => g.criterio_id), ['extension_codo']);
    cerca(recalcular(r.geometrias[0].geometria, tiro), o.medicion.valor, 0.1001);
  });

  // ---- Fases ----
  prueba('fases en orden, sin superponerse', () => {
    const { fases } = eval_(crearTiro());
    igual(fases.map((f) => f.fase), ['preparacion', 'carga', 'elevacion', 'liberacion', 'seguimiento']);
    fases.slice(1).forEach((f, i) => igual(f.inicio_cuadro, fases[i].fin_cuadro + 1, f.fase));
    cerca(fases[1].inicio, 1.15, 0.08, 'inicio de carga');
    cerca(fases[3].fin - fases[3].inicio, 0.2, 0.02, 'duración de liberación');
  });
  prueba('rutina previa: usa la última flexión', () => {
    const r = eval_(crearTiro({ nodosRodilla: [[0.9, 174], [1.15, 95], [1.4, 172], [1.65, 120], [1.95, 175]] }));
    cerca(medida(r, 'flexion_rodilla').valor, 120, 1.5);
  });
  prueba('flexión que empezó más de un segundo antes', () => {
    const r = eval_(crearTiro({ nodosRodilla: [[0.4, 174], [0.8, 100], [1.95, 175]] }));
    cerca(medida(r, 'flexion_rodilla').valor, 100, 1.5);
  });
  prueba('piernas casi rectas: mide igual y quedaría para corregir', () => {
    const r = eval_(crearTiro({ nodosRodilla: [[1.1, 176], [1.5, 172], [1.9, 176]] }));
    cerca(medida(r, 'flexion_rodilla').valor, 172, 1);
    igual(medida(r, 'flexion_rodilla').estado_propuesto, 'corregir');
    igual(medida(r, 'flexion_rodilla').que, 'Llegás al tiro con las piernas casi rectas.');
  });
  const BOTE = { bote: [1.12, 1.5], nodosRodilla: [[0.8, 174], [1.15, 140], [1.4, 173], [1.6, 170], [1.9, 175]] };
  prueba('flexiona al botar y tira con las piernas casi rectas: no mide la flexión del bote', () => {
    const r = eval_(crearTiro(BOTE));
    const m = medida(r, 'flexion_rodilla');
    cerca(m.valor, 170, 1.5);
    igual(m.estado_propuesto, 'corregir');
    cierto(!avisos(r).includes('bote_sin_comprobar'), 'la pelota se vio: no hay duda');
    igual(medida(eval_(crearTiro({ ...BOTE, fps: 30 })), 'flexion_rodilla').estado_propuesto, 'corregir', 'a 30 cuadros');
  });
  prueba('el mismo tiro sin ver la pelota: lo avisa', () => {
    const r = eval_(crearTiro({ ...BOTE, conPelota: false }));
    cerca(medida(r, 'flexion_rodilla').valor, 140, 2);
    cierto(avisos(r).includes('bote_sin_comprobar'), 'aviso');
  });
  prueba('bote y después una flexión propia del tiro: mide la del tiro', () => {
    const r = eval_(crearTiro({ bote: [0.75, 1.15], nodosRodilla: [[0.5, 174], [0.8, 130], [1.15, 172], [1.55, 118], [1.9, 175]] }));
    cerca(medida(r, 'flexion_rodilla').valor, 118, 1.5);
  });

  // ---- Salida y mano ----
  const salidaDe = (tiro) => liberacionDe(prepararSeries(tiro));
  prueba('salida por la pelota, a 30 y 60, con ruido', () => {
    for (const [fps, ruido] of [[60, 0], [60, 3], [30, 0], [30, 3]]) {
      const s = salidaDe(tiroLimpio({ fps, ruido }));
      igual(s.metodo, 'pelota', `método a ${fps} con ruido ${ruido}`);
      cerca(s.segundo, SALIDA, 1.5 / fps + 0.01, `salida a ${fps} con ruido ${ruido}`);
    }
  });
  prueba('sin pelota: salida estimada por el brazo, menos confianza y aviso', () => {
    const [con, sin] = [eval_(crearTiro()), eval_(crearTiro({ conPelota: false }))];
    igual([sin.liberacion.metodo, medida(sin, 'extension_codo').liberacion_metodo], ['brazo', 'brazo']);
    cierto(sin.liberacion.segundo > 1.65 && sin.liberacion.segundo < 2.1, 'dentro de la extensión');
    cierto(medida(sin, 'flexion_rodilla').confianza < medida(con, 'flexion_rodilla').confianza, 'menos confianza');
    cierto(['pelota_no_detectada', 'salida_estimada'].every((a) => avisos(sin).includes(a)) && !avisos(con).includes('salida_estimada'), 'avisos');
  });
  prueba('la pelota se pierde justo al salir: estima, no inventa', () => {
    const s = salidaDe(tiroLimpio({ alterar: (c) => { if (c.segundo > 1.9 && c.segundo < 2.3) c.pelota = null; } }));
    igual(s.metodo, 'brazo');
  });
  prueba('ni pelota ni gesto: sin salida; los datos por cuadro quedan igual', () => {
    const tiro = tiroLimpio({ conPelota: false, nodosCodo: [[0, 90]] });
    const r = eval_(tiro);
    igual([r.liberacion, r.fases, r.mediciones_a_validar, r.analisis_fases.map((f) => f.estado)], [null, [], [], Array(5).fill('sin_dato')]);
    cierto(calcularDatos(tiro).cuadros[90].valores.rodilla < 112, 'datos');
  });
  prueba('mano: automática aunque el otro brazo se vea casi igual; se puede indicar', () => {
    for (const mano of ['derecha', 'izquierda']) for (const conPelota of [true, false]) igual(tiroLimpio({ mano, conPelota, ruido: 2 }).mano, mano);
    const fija = tiroLimpio({}, { mano: 'izquierda' });
    igual([fija.mano, fija.mano_confianza], ['izquierda', null]);
  });
  prueba('mano: decide el brazo que tira, aunque sea el lejano', () => {
    // El brazo cercano queda colgando: solo el lejano hace el gesto.
    const tiro = tiroLimpio({ mano: 'izquierda', espejar: true, alterar: (c, { px }) => {
      for (const [n, dy] of [[14, 0.08], [16, 0.15], [18, 0.16], [20, 0.16]]) Object.assign(c.puntos[n], { x: c.puntos[12].x, y: px[12].y / 1920 + dy });
    } });
    igual(detectarMano(tiro).mano, 'izquierda');
    const r = eval_(tiro);
    cierto(avisos(r).includes('lado_opuesto') && r.mediciones_a_validar.every((m) => m.estimado), 'lo explica y marca todo como estimado');
  });
  prueba('aviso de dos manos solo si se midieron codo o pelota', () => {
    cierto(avisos(eval_(crearTiro())).includes('dos_manos'), 'mini');
    cierto(!avisos(eval_(crearTiro(), PREMINI)).includes('dos_manos'), 'premini');
  });

  // ---- Criterios propuestos, ausentes y activos ----
  prueba('propuesto: oficial sin_criterio y medición aparte (CA-05)', () => {
    const r = eval_(crearTiro());
    igual(r.correcciones.length, 14);
    cierto(r.correcciones.every((c) => c.estado === 'no_evaluable' && c.codigo_no_evaluable === 'sin_criterio' && c.medicion.valor === null && c.medicion.objetivo === null), 'ninguna corrección oficial');
    const m = medida(r, 'extension_codo');
    igual([m.objetivo_propuesto, m.tolerancia_propuesta, m.margen_error, m.version_criterio, m.estado_propuesto, m.estimado], [[160, null], 10, null, '1.2', 'correcto', false]);
    cierto(r.correcciones.every((c) => !/film/.test(c.motivo_no_evaluable)), 'no se pide otro video');
  });
  prueba('cada grupo usa su rango, y lo que no tiene criterio no se compara (RN-01)', () => {
    const tiro = tiroLimpio({ rodilla: 168 });
    for (const { grupo_edad: g } of criterios.grupos) {
      const r = eval_(tiro, { grupo_edad: g });
      for (const c of criterios.criterios) {
        const m = medida(r, c.criterio_id);
        if (c.grupos[g].estado === 'sin_criterio') igual([m, noMedido(r, c.criterio_id).codigo], [undefined, 'sin_criterio'], `${c.criterio_id} en ${g}`);
        else igual([m.objetivo_propuesto, m.grupo_edad], [c.grupos[g].objetivo, g], `${c.criterio_id} en ${g}`);
      }
    }
    igual(['premini', 'mini', 'juveniles', 'mayores'].map((g) => medida(eval_(tiro, { grupo_edad: g }), 'flexion_rodilla').estado_propuesto), ['correcto', 'corregir', 'corregir', 'corregir']);
  });
  prueba('límites del rango y margen de error', () => {
    igual([150, 149.9, 160, 180].map((v) => comparar(v, [160, null], 10, null)), ['correcto', 'corregir', 'correcto', 'correcto']);
    igual([165, 165.1, 40].map((v) => comparar(v, [null, 155], 10, null)), ['correcto', 'corregir', 'correcto']);
    igual([-0.1, -0.11].map((v) => comparar(v, [0, null], 0.1, null)), ['correcto', 'corregir']);
    igual([146, 148, 152, 154].map((v) => comparar(v, [160, null], 10, 3)), ['corregir', 'dentro_del_margen', 'dentro_del_margen', 'correcto']);
  });
  prueba('activo: corregir y correcto, con los textos de la ficha', () => {
    const c = activar(criterios, 'extension_codo', 'mini');
    const mal = eval_(crearTiro({ codoFinal: 135 }), MINI, c);
    const o = oficial(mal, 'extension_codo');
    igual([o.estado, o.codigo_no_evaluable, o.motivo_no_evaluable, o.que], ['corregir', null, null, 'Tu brazo queda doblado cuando sale la pelota.']);
    cerca(o.medicion.valor, 135, 1.5);
    cierto(o.momento.segundo >= 2 && o.momento.segundo <= 2.2, 'momento en la liberación');
    igual(medida(mal, 'extension_codo'), undefined, 'no se duplica como propuesto');
    const bien = oficial(eval_(crearTiro(), MINI, c), 'extension_codo');
    igual([bien.estado, bien.que, bien.como], ['correcto', 'Muy bien: estiraste el brazo hasta el final.', '']);
  });
  prueba('activo: dentro del margen de error, no corrige (RN-03)', () => {
    const c = activar(criterios, 'extension_codo', 'mini', { error_medicion: 5 });
    const o = oficial(eval_(crearTiro({ codoFinal: 148 }), MINI, c), 'extension_codo');
    igual([o.estado, o.codigo_no_evaluable, o.medicion.valor, o.que], ['no_evaluable', 'video', null, '']);
  });
  prueba('activo y piernas ocultas: video, sin valor, con indicación (CA-04)', () => {
    const c = activar(criterios, 'flexion_rodilla', 'mini');
    const o = oficial(eval_(crearTiro({ alterar: ocultar(['rodilla', 'tobillo']) }), MINI, c), 'flexion_rodilla');
    igual([o.estado, o.codigo_no_evaluable, o.medicion.valor, o.momento], ['no_evaluable', 'video', null, null]);
    cierto(/Filmá/.test(o.motivo_no_evaluable) && /rodilla/.test(o.motivo_no_evaluable), 'explica qué falta y cómo filmar');
  });
  prueba('no se aceptan criterios activos sin error de medición, ni incompletos', async () => {
    await lanza(() => activar(criterios, 'extension_codo', 'mini', { error_medicion: null }), 'criterios_invalidos');
    await lanza(() => activar(criterios, 'extension_codo', 'premini'), 'criterios_invalidos');
  });

  // ---- Video que no alcanza ----
  prueba('hueco corto se completa; hueco largo en la salida se estima y se marca', () => {
    const corto = eval_(crearTiro({ alterar: ocultar(['muneca'], (t) => t > 2.05 && t < 2.1) }));
    cerca(medida(corto, 'extension_codo').valor, 165, 2);
    const largo = eval_(crearTiro({ alterar: ocultar(['muneca'], (t) => t > 2.02 && t < 2.18) }));
    igual([corto, largo].map((r) => medida(r, 'extension_codo').estimado), [false, true]);
    igual(medida(largo, 'flexion_rodilla').estimado, false, 'la rodilla se mide igual');
  });
  prueba('el brazo sale del cuadro', () => {
    const r = eval_(crearTiro({ alterar: (c, { PUNTOS: p }) => { if (c.segundo > 1.9) c.puntos[p.muneca].y = -0.05; } }));
    igual(medida(r, 'extension_codo').estimado, true);
    cierto(avisos(r).includes('mano_dudosa'), 'avisa que la mano no es segura');
  });
  prueba('video que empieza tarde o termina pronto: estima lo que puede y explica lo que no', () => {
    const tarde = eval_(crearTiro({ desde: 1.6 }));
    igual([medida(tarde, 'flexion_rodilla').estimado, medida(tarde, 'altura_pelota').estimado], [true, true]);
    cierto(/empieza/.test(noMedido(tarde, 'quietud_inicial').motivo), 'sin preparación');
    igual(tarde.analisis_fases[0].estado, 'sin_dato');
    const pronto = eval_(crearTiro({ duracion: 2.1 }));
    igual(medida(pronto, 'extension_codo').estimado, true);
    cierto(/se corta/.test(noMedido(pronto, 'desplazamiento_final').motivo), 'termina pronto');
  });
  prueba('parte del cuerpo que nunca aparece: sin dato, con motivo', () => {
    const r = eval_(crearTiro({ alterar: ocultar(['rodilla', 'tobillo', 'talon', 'punta']) }));
    cierto(/rodilla/.test(noMedido(r, 'flexion_rodilla').motivo), 'nombra lo que falta');
    igual(medida(r, 'extension_codo').estimado, false, 'el brazo se mide igual');
  });
  prueba('cámara de frente y lado contrario', () => {
    const frente = eval_(crearTiro({ anchoHombros: 0.8 }));
    igual(frente.mediciones_a_validar.length, 0);
    cierto(/de costado/.test(noMedido(frente, 'extension_codo').motivo), 'avisa el ángulo');
    const oblicua = medida(eval_(crearTiro({ anchoHombros: 0.42 })), 'extension_codo').confianza;
    cierto(oblicua < medida(eval_(crearTiro()), 'extension_codo').confianza, 'algo oblicua: menos confianza');
  });
  prueba('cuadros perdidos en la liberación no pasan en silencio', () => {
    const tiro = crearTiro();
    tiro.cuadros = tiro.cuadros.filter((c) => c.segundo < 2.02 || c.segundo > 2.17);
    igual(medida(eval_(tiro), 'extension_codo').estimado, true);
  });
  prueba('datos dañados', () => lanza(() => eval_({ mano: 'derecha', cuadros: [], avisos: [] }), 'puntos_invalidos'));
  prueba('evaluar y los datos por cuadro no modifican la entrada', () => {
    const tiro = tiroLimpio();
    const antes = ver(tiro);
    eval_(tiro);
    calcularDatos(tiro);
    igual(ver(tiro) === antes, true);
  });

  // ---- Varias personas ----
  const seguir = (tiros, cambiar = (i, l) => l) => {
    const s = crearSeguidor(tiros[0]);
    tiros[0].cuadros.forEach((c, i) => s.agregar(c.segundo, cambiar(i, tiros.map((t) => t.cuadros[i].puntos))));
    return s;
  };
  prueba('una persona, aunque el modelo la repita: sin aviso', () => {
    const t = crearTiro();
    const { puntos, aviso } = seguir([t, t]).elegir();
    igual([puntos.length, puntos.every(Boolean), aviso], [t.cuadros.length, true, null]);
  });
  const QUIETO = { nodosCodo: [[0, 100]], nodosRodilla: [[0, 175]] };
  prueba('dos personas: elige sola a quien tiene la pelota, aunque cambie el orden', () => {
    const [a, b] = [crearTiro({ centroX: 0.25 }), crearTiro({ centroX: 0.75 })];
    const { puntos, aviso } = seguir([a, b], (i, l) => (i % 2 ? l.reverse() : l)).elegir(b.cuadros.map((c) => c.pelota));
    cierto(puntos.every((q, i) => q === b.cuadros[i].puntos), 'siempre la de la derecha');
    igual(aviso.codigo, 'varias_personas');
    cierto(/tiene la pelota/.test(aviso.mensaje), 'explica la elección');
  });
  prueba('dos personas sin pelota: quien hace el gesto, y si no, la que mejor se ve', () => {
    const [adulto, chico] = [crearTiro({ centroX: 0.3, tronco: 400, ...QUIETO }), crearTiro({ centroX: 0.8 })];
    const gesto = seguir([adulto, chico]).elegir();
    cierto(gesto.puntos[0] === chico.cuadros[0].puntos && /gesto de tiro/.test(gesto.aviso.mensaje), 'gesto antes que tamaño');
    const otro = crearTiro({ centroX: 0.8, ...QUIETO });
    const visible = seguir([otro, adulto]).elegir();
    cierto(visible.puntos[0] === adulto.cuadros[0].puntos && /mejor se ve/.test(visible.aviso.mensaje), 'más visible');
  });
  prueba('jugador lejano: recorta alrededor de él; si se ve grande, usa el cuadro entero', () => {
    const t = { ancho: 768, alto: 576 };
    const p = (x, y, w, h, confianza = 0.6) => ({ x, y, ancho: w, alto: h, confianza });
    const r = zonaDeLejano([[p(519, 322, 45, 129)], [], [p(500, 337, 67, 115), p(100, 300, 12, 30)], [p(542, 345, 67, 156)]], t);
    igual(r.personas, 1, 'personas');
    const { zona: z } = r;
    if (!(z.x >= 0 && z.y >= 0 && z.x + z.lado <= 768 && z.y + z.lado <= 576)) throw new Error(`fuera de la imagen: ${ver(z)}`);
    if (!(z.x < 480 && z.x + z.lado > 630 && z.y < 260 && z.y + z.lado > 520)) throw new Error(`no lo rodea: ${ver(z)}`);
    igual(zonaDeLejano([[p(20, 180, 80, 300)], [p(500, 337, 40, 90)]], t), null, 'cerca');
    igual(zonaDeLejano([[], []], t), null, 'nadie');
    igual(zonaDeLejano([[p(500, 337, 40, 115), p(560, 337, 40, 110)]], t).personas, 2, 'dos');
  });
  prueba('nadie en el video', () => {
    const s = crearSeguidor({ ancho: 100, alto: 100 });
    s.agregar(0, []);
    return lanza(() => s.elegir(), 'jugador_no_detectado');
  });

  // ---- Pelota: detector simulado con puntajes bajos y objetos falsos ----
  let semilla = 11;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
  // puntaje(i): confianza, o 0 si no la detecta. extra(i, cuadro): objetos falsos en píxeles. Solo se devuelve lo que cae en el recorte.
  const rastrear = (opciones, { puntaje = () => 0.5, extra = () => [], cada = 1 } = {}) => {
    semilla = 11;
    const tiro = crearTiro(opciones);
    const { ancho, alto } = tiro;
    let i = 0;
    let llamadas = 0;
    const cuerpo = tiro.cuadros.map((c) => ({ ...c, pelota: null }));
    const b = crearBuscador({ cuadros: cuerpo, ancho, alto, tronco: 260, salida: SALIDA, mira: 1, detectar: ({ x, y, lado }) => {
      llamadas += 1;
      const [p, conf] = [tiro.cuadros[i].pelota, puntaje(i)];
      const d = 2 * (p?.radio ?? 0) * ancho * (0.93 + 0.14 * azar());
      const q = p && conf ? [{ x: p.x * ancho + 6 * (azar() - 0.5), y: p.y * alto + 6 * (azar() - 0.5), ancho: d, alto: d, confianza: conf }] : [];
      return [...q, ...extra(i, tiro.cuadros[i])].filter((e) => e.x > x && e.x < x + lado && e.y > y && e.y < y + lado);
    } });
    const candidatos = cuerpo.map((_, k) => { i = k; return k % cada ? null : b.buscar(k, { intenso: true }); });
    const pelotas = seguirPelota({ cuadros: cuerpo, candidatos, ancho, alto, tronco: 260 });
    const errores = pelotas.map((p, k) => (p && tiro.cuadros[k].pelota ? Math.hypot((p.x - tiro.cuadros[k].pelota.x) * ancho, (p.y - tiro.cuadros[k].pelota.y) * alto) / 260 : null));
    const hasta = (t) => tiro.cuadros.filter((c) => c.segundo < t).length;
    return { tiro, pelotas, llamadas, errores, hasta, peor: Math.max(...errores.filter((e) => e !== null)) };
  };
  prueba('pelota siempre identificada: mano, bote y vuelo, a 30 y 60', () => {
    for (const opciones of [{}, { fps: 30 }, { bote: [0.75, 1.15] }]) {
      const { pelotas, peor, hasta, llamadas } = rastrear(opciones);
      igual(pelotas.slice(0, hasta(2.2)).filter((p) => !p || p.estimado).length, 0, 'cuadros sin ver');
      cierto(peor < 0.06, `error ${peor}`);
      cierto(llamadas < 1.5 * pelotas.length, `pocas detecciones: ${llamadas}`);
    }
  });
  prueba('puntajes bajos y salteados: la sigue igual, y marca lo estimado', () => {
    const { pelotas, peor, hasta } = rastrear({ fps: 30 }, { puntaje: () => { const a = azar(); return a < 0.25 ? 0 : 0.05 + 0.3 * a * a; } });
    const tramo = pelotas.slice(5, hasta(2.2));
    igual(tramo.filter((p) => !p).length, 0, 'cuadros sin pelota');
    cierto(tramo.some((p) => p.estimado) && tramo.some((p) => !p.estimado), 'hay vistos y estimados');
    cierto(peor < 0.25, `error ${peor}`);
  });
  const aMano = (c) => { const p = c.puntos[16]; return { x: p.x * 1080, y: p.y * 1920 }; };
  prueba('objetos falsos: fijo en el piso, mancha en la mano, cabeza y otra pelota quieta', () => {
    const extra = (_, c) => [
      { x: 900, y: 1500, ancho: 26, alto: 26, confianza: 0.6 }, { x: 760, y: 1750, ancho: 146, alto: 146, confianza: 0.7 },
      { ...aMano(c), ancho: 60, alto: 60, confianza: 0.5 }, { x: c.puntos[8].x * 1080, y: c.puntos[8].y * 1920, ancho: 150, alto: 150, confianza: 0.9 }];
    const { pelotas, peor, hasta } = rastrear({ fps: 30 }, { extra, puntaje: () => (azar() < 0.2 ? 0 : 0.1 + 0.2 * azar()) });
    cierto(peor < 0.25, `nunca sigue al falso (error ${peor})`);
    igual(pelotas.slice(3, hasta(2.08)).map((p, i) => (p ? null : i + 3)).filter((i) => i !== null), [], 'cuadros sin pelota');
  });
  prueba('solo objetos falsos: no inventa una pelota', () => {
    const extra = (_, c) => [{ x: 900, y: 1500, ancho: 26, alto: 26, confianza: 0.6 }, { ...aMano(c), ancho: 60, alto: 60, confianza: 0.5 }];
    igual(rastrear({}, { extra, puntaje: () => 0 }).pelotas.filter(Boolean).length, 0);
    const sueltos = rastrear({}, { puntaje: () => 0, extra: (i, c) => (i % 50 === 7 ? [{ ...aMano(c), x: aMano(c).x - 100 + 4 * i, ancho: 140, alto: 140, confianza: 0.3 }] : []) });
    igual(sueltos.pelotas.filter(Boolean).length, 0, 'apariciones sueltas');
  });
  prueba('pelota por color: encuentra el disco, no una mancha grande del mismo color ni otro color', () => {
    const [ancho, alto] = [120, 90];
    const datos = new Uint8ClampedArray(ancho * alto * 4);
    for (let k = 0; k < ancho * alto; k += 1) {
      const [x, y] = [k % ancho, Math.floor(k / ancho)];
      const enPelota = Math.hypot(x - 80, y - 40) <= 8;
      const pared = x < 35; // del mismo color que la pelota, pero grande
      const otra = Math.hypot(x - 55, y - 70) <= 8; // pelota de otro color
      datos.set([...(enPelota || pared ? [60, 50, 45] : otra ? [40, 90, 200] : [205, 210, 215]), 255], 4 * k);
    }
    const [d] = buscarPorColor({ datos, ancho, alto, color: [62, 52, 44], radio: 8 });
    cerca(d.x, 80, 3, 'x'); cerca(d.y, 40, 3, 'y');
    cierto(d.porColor && d.confianza <= 0.35, 'marcada y con poca confianza');
    igual(buscarPorColor({ datos, ancho, alto, color: [62, 52, 44], radio: 8 }).filter((e) => e.x < 40 || Math.hypot(e.x - 55, e.y - 70) < 6).length, 0, 'pared u otra pelota');
  });
  prueba('un hueco corto se completa; uno de más de medio segundo queda vacío', () => {
    const { pelotas, errores } = rastrear({}, { puntaje: (i) => ((i > 20 && i < 26) || (i > 50 && i < 85) ? 0 : 0.5) });
    igual([pelotas[23].estimado, pelotas[67]], [true, null]);
    cierto(pelotas[23].confianza < pelotas[19].confianza && errores[23] < 0.1, 'menos confianza, buen lugar');
  });
  prueba('en la mano, lo estimado acompaña a la mano', () => {
    const { errores } = rastrear({}, { puntaje: (i) => (i > 72 && i < 98 ? 0 : 0.5) });
    cierto(Math.max(...errores.slice(73, 98)) < 0.2, `error ${Math.max(...errores.slice(73, 98))}`);
  });
  prueba('mirando uno de cada cuatro cuadros, el resto queda estimado y cerca', () => {
    const { pelotas, errores, hasta } = rastrear({}, { cada: 4 });
    const n = hasta(1.9);
    cierto(pelotas.slice(0, n).every((p, i) => p && p.estimado === (i % 4 !== 0)), 'marcas');
    cierto(Math.max(...errores.slice(0, n)) < 0.1, 'lugar');
  });
  prueba('el vuelo da la velocidad de la pelota y prolonga el recorrido', () => {
    // Vuelo con gravedad real: 0,28 troncos de radio y 0,22 m de diámetro → 0,393 m por tronco.
    const tiro = crearTiro({ ancho: 1920, alto: 1920, tronco: 200, centroX: 0.2 });
    const metros = 0.22 / (2 * 0.28 * 200);
    const i0 = tiro.cuadros.findIndex((c) => c.segundo >= SALIDA);
    const base = tiro.cuadros[i0].pelota;
    const [vx, vy] = [3 / metros, -5 / metros];
    tiro.cuadros.forEach((c, i) => {
      if (i < i0) return;
      const u = c.segundo - tiro.cuadros[i0].segundo;
      c.pelota = u > 0.3 ? null : { ...base, x: base.x + vx * u / 1920, y: base.y + (vy * u + 9.81 / metros * u * u / 2) / 1920 };
    });
    const p = procesar(tiro);
    const s = prepararSeries(p);
    const v = ajustarVuelo(s, i0, 0.22);
    cerca(rapidezEn(v, s.t[i0]), Math.hypot(3, 5), 0.15, 'metros por segundo');
    const despues = p.cuadros.filter((c) => c.segundo > 2.33 && c.pelota);
    cierto(despues.length > 5 && despues.every((c) => c.pelota.estimado), 'prolonga y lo marca');
    const r = eval_(p);
    igual([r.aro === null || r.aro.estimado, avisos(r).some((a) => a.startsWith('aro_'))], [true, true]);
    const j = eval_(p, { grupo_edad: 'juveniles' }).datos_sin_juicio.find((d) => d.id === 'velocidad_pelota');
    igual([j.valor, j.valores.map((x) => x.rama), j.estimado], [null, ['femenina', 'masculina'], true]);
  });
  prueba('aro: lo encuentra por color, y ante la duda no', () => {
    const [ancho, alto] = [400, 300];
    const vuelo = { t0: 0, x: 50, y: 200, vx: 200, vy: -300, g: 400 }; // baja a y = 100 en t = 0,87: x = 251 aprox.
    const pintar = (zonas) => {
      const datos = new Uint8ClampedArray(ancho * alto * 4).fill(120);
      for (const [x, y, w, h, color] of zonas) for (let j = y; j < y + h; j += 1) for (let i = x; i < x + w; i += 1) datos.set(color, 4 * (j * ancho + i));
      return buscarAro({ datos, ancho, alto, vuelo, diametro: 30 });
    };
    const [naranja, azul] = [[230, 90, 30, 255], [30, 60, 200, 255]];
    const x = 50 + 200 * (300 + Math.sqrt(90000 - 80000)) / 400;
    const a = pintar([[Math.round(x) - 30, 98, 60, 5, naranja]]);
    igual([a.estimado, a.ancho, a.y], [false, 60 / 400, 98 / 300]);
    igual(pintar([[Math.round(x) - 30, 98, 60, 5, azul]]), null, 'otro color');
    igual(pintar([[Math.round(x) - 15, 85, 30, 30, naranja]]), null, 'una pelota');
    igual(pintar([[10, 98, 60, 5, naranja]]), null, 'lejos del recorrido');
    igual(pintar([[Math.round(x) - 30, 98, 60, 5, naranja], [Math.round(x) - 30, 110, 60, 5, naranja]]), null, 'dos parecidos');
  });
  prueba('aro: rojo oscuro, con tablero del mismo color y red, sin ver el vuelo', () => {
    const [ancho, alto] = [400, 300];
    const escena = ({ red = true, aro = true } = {}) => {
      const datos = new Uint8ClampedArray(ancho * alto * 4);
      const pintar = (x, y, w, h, c) => { for (let j = y; j < y + h; j += 1) for (let i = x; i < x + w; i += 1) datos.set([...c, 255], 4 * (j * ancho + i)); };
      pintar(0, 0, ancho, alto, [55, 75, 60]);
      pintar(270, 30, 100, 60, [98, 55, 45]);
      if (aro) pintar(290, 90, 60, 12, [95, 44, 46]);
      if (red) for (let i = 294; i < 346; i += 6) pintar(i, 102, 2, 36, [120, 135, 140]);
      pintar(60, 60, 60, 200, [150, 90, 70]); // piel y ropa del jugador
      return buscarAro({ datos, ancho, alto, diametro: 34, mira: 1, persona: { x1: 50, y1: 50, x2: 130, y2: 270 } });
    };
    const a = escena();
    igual([a.x * ancho, a.y * alto, Math.round(a.ancho * ancho), a.estimado], [290, 90, 60, false]);
    igual(escena({ aro: false, red: false }), null, 'una pared roja');
    igual(escena({ red: false })?.x ?? null, null, 'sin red ni recorrido no alcanza');
  });
  prueba('aro: óvalo fino y hueco con soporte, sin tablero rojo', () => {
    const [ancho, alto] = [400, 300];
    const datos = new Uint8ClampedArray(ancho * alto * 4).fill(170);
    const punto = (x, y, c) => datos.set([...c, 255], 4 * (Math.round(y) * ancho + Math.round(x)));
    for (let a = 0; a < 360; a += 0.5) for (const g of [0, 1, 2]) punto(300 + (30 - g) * Math.cos(a * Math.PI / 180), 80 + (11 - g) * Math.sin(a * Math.PI / 180), [190, 90, 50]);
    for (let y = 78; y < 100; y += 1) for (let x = 330; x < 345; x += 1) punto(x, y, [190, 90, 50]);
    for (let x = 276; x < 326; x += 5) for (let y = 93; y < 125; y += 1) punto(x, y, [235, 235, 235]);
    const a = buscarAro({ datos, ancho, alto, diametro: 30, mira: 1 });
    cerca((a.x + a.ancho / 2) * ancho, 300, 3, 'centro x'); cerca((a.y + a.alto / 2) * alto, 80, 3, 'centro y'); cerca(a.ancho * ancho, 60, 5, 'ancho');
  });
  prueba('aro: sigue a la cámara cuadro por cuadro y descarta lo que aparece poco', () => {
    const [W, H] = [120, 90];
    const corrida = [0, 3, 8, 12, 12, 6, 0];
    const ruido = (x, y) => { const v = Math.sin(Math.floor(x / 3) * 127.1 + Math.floor(y / 3) * 311.7) * 43758.5; return 40 + 170 * (v - Math.floor(v)); };
    const grises = corrida.map((d) => Uint8Array.from({ length: W * H }, (_, k) => ruido((k % W) + d, Math.floor(k / W))));
    const en = (d) => ({ x: (80 - d) / W, y: 0.2, ancho: 0.1, alto: 0.04, confianza: 0.7, estimado: false });
    // Solo se vio al principio, en el medio y al final: los demás cuadros no se suponen en línea recta.
    const r = seguirAro([0, 3, 6].map((i) => ({ cuadro: i, aro: en(corrida[i]) })), { ancho: W, alto: H, grises });
    // Sale con el centro, que es lo que la interfaz dibuja: la vista empieza en 80 y mide 12 de ancho.
    r.forEach((a, i) => { cerca(a.x * W, 86 - corrida[i], 1, `cuadro ${i}`); cerca(a.y, 0.22, 0.02, `alto ${i}`); });
    igual(seguirAro([{ cuadro: 0, aro: en(0) }, { cuadro: 1, aro: null }, { cuadro: 2, aro: null }], { ancho: W, alto: H, grises }), []);
  });

  // ---- Mano, mirada y silueta ----
  // Mano de 21 puntos: nace en la muñeca y apunta al índice del cuerpo.
  const manoEn = (c, { ancho, alto }, giro = 0, corrida = 0) => {
    const px = (n) => ({ x: c.puntos[n].x * ancho, y: c.puntos[n].y * alto });
    const [m, i] = [px(16), px(20)];
    const a = Math.atan2(i.y - m.y, i.x - m.x) + giro * Math.PI / 180;
    return { confianza: 0.9, puntos: Array.from({ length: 21 }, (_, k) => ({ x: m.x + corrida + k * 4 * Math.cos(a), y: m.y + k * 4 * Math.sin(a) })) };
  };
  prueba('mano: acepta la que nace en la muñeca y descarta las inventadas (RF-40)', () => {
    const tiro = tiroLimpio();
    const opciones = { lado: 'derecha', ancho: tiro.ancho, alto: tiro.alto, tronco: 260 };
    const c = tiro.cuadros[60];
    const buena = manoEn(c, tiro);
    cierto(elegirMano([manoEn(c, tiro, 0, 80), manoEn(c, tiro, 150), buena], c, opciones) === buena, 'la buena');
    igual(elegirMano([manoEn(c, tiro, 0, 80), manoEn(c, tiro, 150), { ...buena, puntos: buena.puntos.map(() => buena.puntos[0]) }], c, opciones), null, 'lejos, al revés o colapsada');
  });
  prueba('mano: donde no se distingue, la última forma sigue a la muñeca y queda marcada', () => {
    const tiro = tiroLimpio();
    const vistas = tiro.cuadros.map((c, i) => (i >= 90 && i <= 110 ? manoEn(c, tiro) : null));
    const manos = completarManos({ ...tiro, vistas, lado: 'derecha', desde: 85, hasta: 130 });
    igual([80, 87, 100, 120, 131].map((i) => manos[i][0]?.estimado ?? null), [null, true, false, true, null]);
    const [m, real] = [manos[125][0], manoEn(tiro.cuadros[125], tiro)];
    igual(m.puntos.length, 21);
    const lejos = Math.max(...m.puntos.map((p, k) => Math.hypot(p.x * tiro.ancho - real.puntos[k].x, p.y * tiro.alto - real.puntos[k].y)));
    cierto(lejos < 12, `posición y giro (${lejos} px)`);
    cierto(m.confianza < manos[100][0].confianza, 'menos confianza');
  });
  prueba('muñeca al terminar: mide la mano que cae hacia el aro; hacia atrás es 180', () => {
    for (const mano of ['derecha', 'izquierda']) {
      const tiro = crearTiro({ mano });
      const p = PUNTOS[mano];
      // Al terminar, la mano queda girada 60 grados hacia el aro, y en la segunda vuelta hacia atrás.
      for (const [giro, esperado] of [[60, 120], [-60, 180]]) {
        const t = copia(tiro);
        const lado = mano === 'derecha' ? 1 : -1;
        t.cuadros.forEach((c) => {
          if (c.segundo < 1.85) return;
          const px = (n) => ({ x: c.puntos[n].x * t.ancho, y: c.puntos[n].y * t.alto });
          const [codo, m] = [px(p.codo), px(p.muneca)];
          const a = Math.atan2(m.y - codo.y, m.x - codo.x) + lado * giro * Math.PI / 180;
          for (const n of [p.indice, p.menique]) Object.assign(c.puntos[n], { x: (m.x + 52 * Math.cos(a)) / t.ancho, y: (m.y + 52 * Math.sin(a)) / t.alto });
        });
        const r = medida(eval_(t), 'muneca_final');
        cerca(r.valor, esperado, 4, `${mano} ${giro}`);
        igual(r.estimado, true, 'sin los dedos, es una estimación');
      }
    }
  });
  prueba('mirada: dirección de la cara, unitaria, y su seguimiento de la pelota (RF-39)', () => {
    for (const mano of ['derecha', 'izquierda']) {
      const tiro = tiroLimpio({ mano });
      const m = tiro.cuadros[60].mirada;
      cerca(Math.hypot(m.dx, m.dy), 1, 1e-9);
      igual([Math.sign(m.dx), m.estimado], [mano === 'derecha' ? 1 : -1, false]);
      cierto(Math.abs(m.dy) < 0.3, 'casi horizontal');
    }
    const tapada = tiroLimpio({ alterar: (c) => { if (c.cuadro >= 60 && c.cuadro < 75) for (const n of [0, 2, 5, 7, 8]) c.puntos[n].visibilidad = 0.1; } });
    igual([tapada.cuadros[67].mirada.estimado, tapada.cuadros[50].mirada.estimado], [true, false]);
  });
  prueba('silueta de un recorte: queda en su lugar de la imagen completa', () => {
    const s = empaquetar(new Float32Array(16).fill(1), 4, 4, { x: 32, y: 16, lado: 16, ancho: 96, alto: 48 });
    igual([s.ancho, s.alto], [96, 48], 'tamaño');
    const en = (x, y) => (s.bits[(y * s.ancho + x) >> 3] & (128 >> (x & 7)) ? 1 : 0);
    igual([en(31, 20), en(32, 16), en(47, 31), en(48, 20), en(40, 15), en(40, 32)], [0, 1, 1, 0, 0, 0]);
  });
  prueba('silueta: 1 bit por punto, por filas, ancho múltiplo de 8', () => {
    const [w, h] = [768, 576];
    const mascara = new Float32Array(w * h);
    for (let y = 0; y < h; y += 1) for (let x = 384; x < w; x += 1) mascara[y * w + x] = 0.9;
    const s = empaquetar(mascara, w, h);
    igual([s.ancho, s.alto, s.bits.length], [192, 144, 3456]);
    const bit = (x, y) => (s.bits[(y * s.ancho + x) >> 3] >> (7 - (x & 7))) & 1;
    igual([bit(95, 70), bit(96, 70), bit(191, 143), bit(0, 0)], [0, 1, 1, 0]);
    igual(empaquetar(new Float32Array(1080 * 1920), 1080, 1920).ancho % 8, 0);
  });

  // ---- Criterios de la versión 1.2 y regla del tilde ----
  prueba('impulso y secuencia: valores conocidos', () => {
    // La curva del codo va de 70 a 165 en 0,45 s y la de la rodilla de 110 a 175 en 0,4 s: pico = π/2 · Δ/T.
    const r = eval_(crearTiro(), { grupo_edad: 'juveniles' });
    cerca(medida(r, 'impulso_codo').valor, Math.PI / 2 * 95 / 0.45, 10, 'codo');
    cerca(medida(r, 'impulso_rodilla').valor, Math.PI / 2 * 65 / 0.4, 8, 'rodilla');
    cerca(medida(r, 'secuencia_piernas_brazo').valor, 1.875 - 1.7, 0.035, 'secuencia');
    igual(medida(r, 'impulso_codo').estimado, false, 'a 60 cuadros');
    const lento = eval_(crearTiro({ fps: 30 }), { grupo_edad: 'juveniles' });
    igual([medida(lento, 'impulso_codo').estimado, medida(lento, 'impulso_rodilla').estimado], [true, false], 'a 30 cuadros');
  });
  prueba('tronco con signo: hacia el aro es positivo, con las dos manos', () => {
    for (const mano of ['derecha', 'izquierda']) for (const hacia of [1, -1]) {
      const dir = mano === 'derecha' ? 1 : -1;
      // Se inclina todo lo que está por encima de la cadera, 25 grados.
      const r = eval_(crearTiro({ mano, alterar: (c, { px }) => {
        const cadera = px[PUNTOS[mano].cadera];
        const a = 25 * dir * hacia * Math.PI / 180;
        const girar = (q) => { const [x, y] = [q.x * 1080 - cadera.x, q.y * 1920 - cadera.y]; Object.assign(q, { x: (cadera.x + x * Math.cos(a) - y * Math.sin(a)) / 1080, y: (cadera.y + x * Math.sin(a) + y * Math.cos(a)) / 1920 }); };
        c.puntos.forEach((q, n) => { if (n < 23) girar(q); });
        if (c.pelota && c.segundo <= SALIDA) girar(c.pelota);
        else if (c.pelota) { const p = { x: px[PUNTOS[mano].indice].x / 1080, y: px[PUNTOS[mano].indice].y / 1920 }; girar(p); const u = c.segundo - SALIDA; Object.assign(c.pelota, { x: p.x + dir * (0.02 + 2 * u), y: p.y - 0.03 - 1.6 * u }); }
      } }), PREMINI);
      cerca(medida(r, 'tronco_salida').valor, 25 * hacia, 1.5, `${mano} ${hacia}`);
    }
  });
  prueba('quietud, desplazamiento y brazo arriba: valores conocidos', () => {
    const quieto = eval_(crearTiro());
    igual([medida(quieto, 'quietud_inicial').valor, medida(quieto, 'desplazamiento_final').valor], [0, 0]);
    igual(medida(quieto, 'desplazamiento_final').estimado, false);
    const avanzar = (desde, troncos) => (c) => troncos * 260 * Math.min(1, Math.max(0, c.segundo - desde) / 0.3) / 1080;
    const mover = (...tramos) => eval_(crearTiro({ alterar: (c) => { const x = tramos.reduce((suma, f) => suma + f(c), 0); c.puntos.forEach((q) => { q.x += x; }); } }));
    cerca(medida(mover(avanzar(SALIDA, 0.35)), 'desplazamiento_final').valor, 0.35, 0.16, 'avanza al tirar');
    const pasos = medida(mover(avanzar(SALIDA, 0.6), avanzar(SALIDA + 0.7, 1.5)), 'desplazamiento_final');
    cerca(pasos.valor, 0.6, 0.16, 'los pasos posteriores no cuentan');
    igual(pasos.estimado, false);
    const corto = eval_(crearTiro({ duracion: 2.25 }));
    igual([medida(corto, 'brazo_sostenido').estado_propuesto, medida(corto, 'brazo_sostenido').estimado], ['correcto', true], 'el video termina con el brazo arriba');
  });
  const c = (peso, estado, estimado = false) => ({ peso, estado, estimado });
  const [P, S] = ['principal', 'secundario'];
  prueba('regla del tilde: fase (CA-10)', () => {
    const casos = [
      [[c(P, 'bien'), c(S, 'a_mejorar')], 'bien', false], [[c(P, 'bien', true), c(S, 'bien')], 'bien', true], [[c(P, 'bien'), c(S, 'sin_dato')], 'bien', false],
      [[c(P, 'bien'), c(S, 'a_mejorar'), c(S, 'a_mejorar')], 'a_mejorar', false], [[c(P, 'bien'), c(S, 'a_mejorar', true), c(S, 'a_mejorar')], 'a_mejorar', true],
      [[c(P, 'a_mejorar', true), c(P, 'sin_dato')], 'a_mejorar', true], [[c(P, 'a_mejorar', true), c(P, 'a_mejorar')], 'a_mejorar', false],
      [[c(P, 'sin_dato'), c(S, 'a_mejorar'), c(S, 'a_mejorar')], 'sin_dato', false], [[c(P, 'bien'), c(P, 'sin_criterio')], 'bien', false], [[c(P, 'sin_criterio')], 'sin_criterio', false],
    ];
    casos.forEach(([l, estado, estimado], i) => igual(estadoDeFase(l, true), { estado, estimado }, `caso ${i}`));
    igual(estadoDeFase([c(P, 'bien')], false), { estado: 'sin_dato', estimado: false }, 'sin ubicar');
  });
  prueba('regla del tilde: dimensión', () => {
    const casos = [
      [[], 'no_aplica', false], [[c(S, 'sin_criterio')], 'no_aplica', false], [[c(S, 'a_mejorar', true)], 'a_mejorar', true], [[c(P, 'a_mejorar', true), c(S, 'a_mejorar')], 'a_mejorar', false],
      [[c(P, 'sin_dato'), c(S, 'bien')], 'sin_dato', false], [[c(S, 'sin_dato')], 'sin_dato', false], [[c(S, 'bien', true), c(S, 'bien')], 'bien', false], [[c(S, 'bien', true)], 'bien', true],
    ];
    casos.forEach(([l, estado, estimado], i) => igual(estadoDeDimension(l), { estado, estimado }, `caso ${i}`));
  });
  prueba('análisis por fase: cinco fases, tres dimensiones y todos los criterios (RF-41)', () => {
    for (const { grupo_edad: g } of criterios.grupos) {
      const r = eval_(crearTiro(), { grupo_edad: g });
      igual(r.analisis_fases.map((f) => f.fase), ['preparacion', 'carga', 'elevacion', 'liberacion', 'seguimiento']);
      cierto(r.analisis_fases.every((f) => f.dimensiones.map((d) => d.dimension).join() === 'angulos,fuerza,motricidad' && f.orientativo), 'dimensiones');
      igual(r.analisis_fases.flatMap((f) => f.dimensiones).flatMap((d) => d.criterios).length, 14);
      igual([0, 1, 4].map((k) => r.analisis_fases[k].dimensiones[1].estado), ['no_aplica', 'no_aplica', 'no_aplica'], 'fuerza');
    }
    const bien = eval_(crearTiro()).analisis_fases;
    igual(bien.map((f) => [f.estado, f.estimado]), Array(5).fill(['bien', false]));
  });
  prueba('confianza explicada: los cinco factores y el tope dan la confianza (RF-46)', () => {
    const IDS = ['visibilidad', 'camara', 'vistos', 'cuadros_por_segundo', 'salida'];
    const topes = new Set();
    const casos = [{}, { fps: 30 }, { fps: 20 }, { conPelota: false }, { anchoHombros: 0.42 }, { espejar: true }, { alterar: (q) => { if (q.pelota) q.pelota.confianza = 0.2; } }, { alterar: ocultar(['muneca'], (t) => t > 2.02 && t < 2.18) }];
    for (const opciones of casos) {
      const todos = eval_(crearTiro(opciones), { grupo_edad: 'juveniles' }).analisis_fases.flatMap((f) => f.dimensiones).flatMap((d) => d.criterios);
      for (const x of todos) {
        if (x.valor === null) { igual(x.confianza_detalle, null, x.criterio_id); continue; }
        const { factores, tope } = x.confianza_detalle;
        igual(factores.map((f) => f.id), IDS);
        cierto(factores.every((f) => f.valor >= 0 && f.valor <= 1), 'de 0 a 1');
        const producto = factores.reduce((n, f) => n * f.valor, 1);
        cerca(x.confianza, Math.min(producto, tope?.valor ?? 1), 0.0051, x.criterio_id);
        if (tope) { topes.add(`${x.criterio_id}:${tope.id}`); cierto(tope.valor < producto, 'solo si limitó'); }
      }
    }
    igual([...topes].sort(), ['altura_pelota:pelota', 'muneca_final:mano']);
    const factor = (o, id, criterio = 'extension_codo') => eval_(crearTiro(o)).analisis_fases.flatMap((f) => f.dimensiones).flatMap((d) => d.criterios).find((x) => x.criterio_id === criterio).confianza_detalle.factores.find((f) => f.id === id).valor;
    igual([60, 30, 20].map((fps) => factor({ fps }, 'cuadros_por_segundo')), [1, 0.85, 0.6]);
    igual([factor({}, 'salida'), factor({ conPelota: false }, 'salida'), factor({ conPelota: false }, 'salida', 'quietud_inicial')], [1, 0.6, 1]);
    igual([factor({}, 'camara'), factor({}, 'vistos')], [1, 1]);
  });
  prueba('qué corregir primero: por prioridad, una causa a la vez y hasta el máximo del grupo', () => {
    const rectas = { nodosRodilla: [[1.1, 176], [1.5, 172], [1.9, 176]] };
    const r = eval_(crearTiro(rectas), PREMINI);
    const estados = r.analisis_fases.flatMap((f) => f.dimensiones).flatMap((d) => d.criterios).filter((x) => x.estado === 'a_mejorar').map((x) => x.criterio_id);
    cierto(estados.includes('flexion_rodilla') && estados.includes('impulso_rodilla'), 'los dos fallan');
    igual(r.a_corregir, ['flexion_rodilla']);
    const t = r.analisis_fases[1].dimensiones[0].criterios[0].textos;
    cierto(t.que && t.como && t.por_que && t.ejercicio_correctivo && t.si_sale_bien, 'textos completos');
    const mini = eval_(crearTiro({ ...rectas, codoFinal: 135 }));
    igual(mini.a_corregir, ['extension_codo', 'flexion_rodilla']);
  });
  // ---- Lectura del video, con un <video> simulado ----
  const archivo = { size: 1000, type: 'video/mp4' };
  const leer = async (opciones, extra = {}) => {
    const falso = crearVideoFalso(opciones);
    const vistos = [];
    const r = await leerVideo(archivo, { entorno: falso.entorno, alCuadro: (_, t) => vistos.push(t), ...extra });
    return { ...falso, r, vistos };
  };
  const regulares = (fps, duracion) => Array.from({ length: Math.round(fps * duracion) }, (_, i) => i / fps);
  prueba('planificar completa los huecos', () => {
    igual(planificar([0, 0.1, 0.3], 0.5, 0.1).map((t) => Number(t.toFixed(3))), [0, 0.1, 0.2, 0.3, 0.4]);
    igual(planificar([], 0.1, 0.05).map((t) => Number(t.toFixed(3))), [0, 0.05]);
  });
  prueba('lee todos los cuadros una vez aunque la reproducción pierda algunos', async () => {
    const tiempos = regulares(60, 1.5);
    const { vistos, registro, r } = await leer({ tiempos, duracion: 1.5, pierde: (k) => k % 7 === 3 || (k > 40 && k < 46) });
    igual(vistos, tiempos);
    igual([r.lectura.huecos, r.lectura.tiempos_aproximados], [0, 0]);
    igual([registro.liberado, registro.lienzoLiberado], [true, true]);
  });
  prueba('detecta que la reproducción mostró solo uno de cada dos cuadros', async () => {
    const tiempos = regulares(60, 1.5);
    igual((await leer({ tiempos, duracion: 1.5, pierde: (k) => k % 2 === 1 })).vistos, tiempos);
  });
  prueba('frecuencia variable: respeta los tiempos y no duplica', async () => {
    const tiempos = [];
    for (let t = 0, i = 0; t < 1.5; i += 1) { tiempos.push(t); t += i % 4 ? 1 / 30 : 1 / 15; }
    igual((await leer({ tiempos, duracion: 1.5 })).vistos, tiempos);
  });
  prueba('sin reproducción automática, o sin tiempos informados, no duplica cuadros', async () => {
    const tiempos = regulares(30, 1);
    igual((await leer({ tiempos, duracion: 1, reproduce: false })).vistos, tiempos, 'solo búsquedas');
    const { vistos, r } = await leer({ tiempos, duracion: 1, conTiempos: false });
    igual(vistos.length, 30, 'sin requestVideoFrameCallback');
    igual(r.lectura.tiempos_aproximados, 30);
    vistos.forEach((t, i) => cerca(t, tiempos[i], 1 / 60 + 1e-6));
  });
  prueba('rechaza archivos y duraciones con mensajes claros, y libera', async () => {
    await lanza(() => revisarArchivo(null), 'archivo_invalido');
    await lanza(() => revisarArchivo({ size: 5, type: 'image/png' }), 'formato_no_compatible');
    await lanza(() => revisarArchivo({ size: TAMANO_MAXIMO + 1, type: 'video/mp4' }), 'archivo_grande');
    for (const [o, codigo] of [[{ duracion: 60 }, 'video_largo'], [{ duracion: 0.5 }, 'video_corto'], [{ ancho: 200 }, 'resolucion_baja'], [{ ancho: 0 }, 'formato_no_compatible']]) {
      const f = crearVideoFalso({ tiempos: [0], duracion: 2, ...o });
      await lanza(() => leerVideo(archivo, { entorno: f.entorno, alCuadro() {} }), codigo);
      igual(f.registro.liberado, true, 'liberado');
    }
  });
  prueba('cancelar a mitad de la lectura', async () => {
    const oyentes = new Set();
    const senal = { aborted: false, addEventListener: (_, f) => oyentes.add(f), removeEventListener: (_, f) => oyentes.delete(f) };
    const f = crearVideoFalso({ tiempos: regulares(30, 1), duracion: 1 });
    let n = 0;
    const alCuadro = () => { n += 1; if (n === 5) { senal.aborted = true; [...oyentes].forEach((g) => g()); } };
    await lanza(() => leerVideo(archivo, { entorno: f.entorno, senal, alCuadro }), 'cancelado');
    igual([n, f.registro.liberado, oyentes.size], [5, true, 0]);
  });

  // ---- Interfaz ----
  prueba('index.js exporta lo acordado', async () => {
    for (const n of ['cargarCriterios', 'categorias', 'describirCriterio', 'analizarVideo', 'detectarLiberacion', 'evaluar', 'datosPorCuadro', 'prepararModelo', 'liberarModelo']) igual(typeof motor[n], 'function', n);
    cierto(motor.ErrorGrowB === ErrorGrowB, 'ErrorGrowB');
    await lanza(() => motor.analizarVideo(archivo, { mano: 'zurda' }), 'mano_invalida');
    igual(motor.detectarLiberacion(tiroLimpio()).metodo, 'pelota');
  });

  // ---- Bandeja (docs/ejercicios/bandeja.md) ----
  const fichaBandeja = () => revisarCriterios(JSON.parse(readFileBandeja()), MEDIBLES_BANDEJA);
  prueba('bandeja.json es válido y el motor mide todos sus criterios', () => {
    const f = fichaBandeja();
    igual(f.ejercicio, 'bandeja');
    igual(f.fases.map((x) => x.id), ['aproximacion', 'pasos', 'despegue', 'elevacion_suelta', 'caida']);
  });
  prueba('bandeja: despegue con el pie contrario a la mano, salto y caída', () => {
    const e = eventosBandeja(prepararSeries(crearBandeja()));
    igual(e.pieDespegue, 'izquierda'); igual(e.dosPies, false); igual(e.signo, 1);
    cerca(e.despegue / 60, 1.5, 0.05, 'despegue'); cerca(e.caida / 60, 2.0, 0.05, 'caída');
  });
  prueba('bandeja: rodilla libre, tronco y pie medidos; la caída con solo secundarios lleva tilde', () => {
    const r = evaluarBandejaCon(fichaBandeja(), crearBandeja({ cadera: 100, inclinacion: 10 }), { grupo_edad: 'mini' });
    const c = new Map(r.analisis_fases.flatMap((f) => f.dimensiones.flatMap((d) => d.criterios)).map((x) => [x.criterio_id, x]));
    // Con el tronco inclinado 10° hacia adelante, el ángulo de la cadera es 100 - 10.
    cerca(c.get('rodilla_libre').valor, 90, 4, 'rodilla libre'); igual(c.get('rodilla_libre').estado, 'bien');
    cerca(c.get('tronco_despegue').valor, 10, 2, 'tronco'); igual(c.get('pie_despegue').valor, 1);
    igual(r.analisis_fases.find((f) => f.fase === 'aproximacion').estado, 'no_aplica');
    // Piernas rectas al caer: no amortigua, y se pide mejorar.
    igual(c.get('amortiguacion_caida').estado, 'a_mejorar');
    igual(r.ejercicio, 'bandeja');
  });
  prueba('bandeja: con los dos pies no se juzgan el pie ni la rodilla, y no se pide otro video', () => {
    const r = evaluarBandejaCon(fichaBandeja(), crearBandeja({ dosPies: true }), { grupo_edad: 'mini' });
    const c = new Map(r.analisis_fases.flatMap((f) => f.dimensiones.flatMap((d) => d.criterios)).map((x) => [x.criterio_id, x]));
    igual(c.get('pie_despegue').estado, 'sin_dato'); igual(c.get('rodilla_libre').estado, 'sin_dato');
    igual(r.no_medidos.find((n) => n.criterio_id === 'pie_despegue').codigo, 'sin_criterio');
    // Lo que no se juzga por el despegue de dos pies no deja la fase sin dato.
    igual(r.analisis_fases.find((f) => f.fase === 'despegue').estado === 'sin_dato', false);
  });
  prueba('bandeja: sin los pies a la vista se ubica el salto por la cadera, se mide lo que se ve y se avisa', () => {
    const v = crearBandeja();
    // Pies fuera del cuadro (piernas cortadas, como filmar desde abajo del aro).
    for (const c of v.cuadros) for (const n of [27, 28, 29, 30, 31, 32]) if (c.puntos) c.puntos[n] = { ...c.puntos[n], visibilidad: 0 };
    const r = evaluarBandejaCon(fichaBandeja(), v, { grupo_edad: 'mini' });
    igual(r.avisos.some((x) => x.codigo === 'pies_no_visibles'), true);
    igual(r.avisos.some((x) => x.codigo === 'bandeja_no_ubicada'), false);
    const c = new Map(r.analisis_fases.flatMap((f) => f.dimensiones.flatMap((d) => d.criterios)).map((x) => [x.criterio_id, x]));
    // Lo de arriba del cuerpo se mide; el despegue, cerca de 1,5 s.
    igual(typeof c.get('extension_brazo').valor, 'number');
    cerca(r.fases.find((f) => f.fase === 'despegue').fin, 1.5, 0.2, 'despegue por la cadera');
  });
  prueba('bandeja en cámara lenta: el salto dura de más y se pide el original', () => {
    const v = crearBandeja();
    // Cuatro veces más lento: mismos cuadros, tiempos estirados.
    v.cuadros = v.cuadros.map((c) => ({ ...c, segundo: c.segundo * 4 })); v.duracion *= 4;
    const e = eventosBandeja(prepararSeries(v));
    igual(typeof e.motivo === 'string' && e.motivo.includes('cámara lenta'), true);
  });
  prueba('bandeja en cámara lenta: se calcula el freno, se mide y los tiempos son los del video', () => {
    const v = crearBandeja();
    v.cuadros = v.cuadros.map((c) => ({ ...c, segundo: c.segundo * 4 })); v.duracion *= 4;
    const r = evaluarBandejaCon(fichaBandeja(), v, { grupo_edad: 'mini' });
    igual(r.avisos.some((x) => x.codigo === 'camara_lenta'), true);
    igual(r.avisos.some((x) => x.codigo === 'bandeja_no_ubicada'), false);
    // El despegue real es a 1,5 s: en el video lento, a 6 s.
    cerca(r.fases.find((f) => f.fase === 'despegue').fin, 6, 0.3, 'despegue en el tiempo del video');
    igual(r.datos_sin_juicio.some((d) => /por segundo/.test(d.unidad ?? '')), false);
  });
  // ---- Defensa y desplazamiento (docs/ejercicios/defensa.md) ----
  const fichaDefensa = () => revisarCriterios(JSON.parse(readFileDefensa()), MEDIBLES_DEFENSA);
  const criteriosDe = (r) => new Map(r.analisis_fases.flatMap((f) => f.dimensiones.flatMap((d) => d.criterios)).map((x) => [x.criterio_id, x]));
  prueba('defensa.json es válido y el motor mide todos sus criterios', () => {
    const f = fichaDefensa();
    igual(f.ejercicio, 'defensa');
    igual(f.fases.map((x) => x.id), ['parado', 'posicion', 'desplazamiento', 'cambio_direccion']);
  });
  prueba('defensa: ubica la posición, los tres tramos y los dos cambios de dirección', () => {
    const e = eventosDefensa(prepararSeries(crearDefensa()));
    igual(e.hayParado, true); igual(e.tramos.length, 3); igual(e.cambios.length, 2);
    igual(e.tramos.map((t) => t.signo), [1, -1, 1]);
    cerca(e.tramos[0].desde / 30, 3, 0.15, 'arranque');
  });
  prueba('defensa: buena posición y buen desplazamiento salen bien', () => {
    const r = evaluarDefensaCon(fichaDefensa(), crearDefensa(), { grupo_edad: 'mini' });
    const c = criteriosDe(r);
    cerca(c.get('bajada_cadera').valor, 15, 1, 'bajada'); cerca(c.get('ancho_base').valor, 1.6, 0.05, 'base');
    cerca(c.get('pies_separados').valor, 1.1, 0.1, 'separados'); igual(c.get('pies_sin_cruzar').valor, 0);
    igual(c.get('manos_activas').valor, 100);
    for (const f of ['posicion', 'desplazamiento', 'cambio_direccion']) igual(r.analisis_fases.find((x) => x.fase === f).estado, 'bien', f);
    igual(r.analisis_fases.find((x) => x.fase === 'parado').estado, 'no_aplica');
    igual(r.datos_sin_juicio.find((d) => d.id === 'cantidad_tramos_cambios').valor, 3);
  });
  prueba('defensa: cadera alta, pies cruzados, tronco caído y manos abajo se piden mejorar', () => {
    const r = evaluarDefensaCon(fichaDefensa(), crearDefensa({ bajada: 4, manosArriba: false, cruza: true, inclinacion: 60 }), { grupo_edad: 'mini' });
    const c = criteriosDe(r);
    igual(c.get('bajada_cadera').estado, 'a_mejorar'); igual(c.get('pies_sin_cruzar').valor, 1);
    igual(c.get('manos_activas').estado, 'a_mejorar');
    cerca(c.get('tronco_adelante').valor, 60, 5, 'tronco adelante'); igual(c.get('tronco_adelante').estado, 'a_mejorar');
  });
  prueba('defensa: sin parado al principio se estima, tronco_adelante sin dato y se avisa', () => {
    const r = evaluarDefensaCon(fichaDefensa(), crearDefensa({ parado: 0 }), { grupo_edad: 'mini' });
    const c = criteriosDe(r);
    igual(c.get('bajada_cadera').estimado, true); igual(c.get('tronco_adelante').estado, 'sin_dato');
    igual(r.avisos.some((a) => a.codigo === 'sin_parado'), true);
  });
  prueba('defensa: un desplazamiento de menos de un segundo no se juzga', () => {
    const r = evaluarDefensaCon(fichaDefensa(), crearDefensa({ tramo: 0.25, cambio: 0.1 }), { grupo_edad: 'mini' });
    const c = criteriosDe(r);
    igual(c.get('pies_separados').estado, 'sin_dato'); igual(c.get('bajada_cadera').estado === 'sin_dato', false);
  });
  prueba('defensa: sin desplazamiento se explica cómo filmar', () => {
    const v = crearDefensa({ velocidad: 0 });
    const r = evaluarDefensaCon(fichaDefensa(), v, { grupo_edad: 'mini' });
    igual(r.avisos.some((a) => a.codigo === 'defensa_no_ubicada'), true);
  });
  // ---- Volcada (bandeja 0.3): se reconoce si la pelota pasa 1 diámetro por encima del aro y baja dentro del aro ----
  const volcada = ({ alto = true, baja = true }) => {
    // Escala: pelota de 0,24 m = 24 px (100 px por metro). Piso en y = 700. Aro de 3,05 m: y = 395.
    const t = Array.from({ length: 30 }, (_, i) => i / 30), suelta = 20;
    const pelotaY = (i) => { const pico = alto ? 700 - 100 * 3.55 : 700 - 100 * 3.1; return i <= suelta ? (baja ? pico + (i - 15) * 4 : pico - (i - 15) * 4) : pico + (i - 15) * 12; };
    const s = {
      t, amplia: { punto: () => null }, visibilidad: () => 1,
      pelota: (i) => ({ x: 500, y: pelotaY(i), radio: 12, estimado: false }),
      punto: (n, i) => (n === PUNTOS.derecha.muneca ? { x: 500, y: pelotaY(i) + 10 } : [PUNTOS.izquierda.talon, PUNTOS.izquierda.punta, PUNTOS.derecha.talon, PUNTOS.derecha.punta].includes(n) ? { x: 480, y: 700 } : null),
    };
    return reconocerVolcada({ s, e: { suelta: { cuadro: suelta }, despegue: 5 }, puntosVideo: { ancho: 1000, alto: 1000, aro: { x: 0.5, y: 0.395, ancho: 0.045, estimado: false } }, aroM: 3.05, diametroM: 0.24 });
  };
  prueba('volcada: pelota por encima del aro que baja adentro', () => { igual(volcada({}).es, true); });
  prueba('volcada: no si la pelota no pasa por encima del aro', () => { igual(volcada({ alto: false }).es, false); });
  prueba('volcada: no si la pelota sale subiendo (bandeja alta)', () => { igual(volcada({ baja: false }).es, false); });

  // ---- Análisis de juego (docs/ejercicios/analisis_juego.md, D-28) ----
  const fichaJuego = JSON.parse(textoJuego ?? globalThis.readFile('web/motor/analisis_juego.json'));
  const juego = (op, grupo_edad = 'mini') => analizarJuego(crearJuego(op), { grupo_edad, ficha: fichaJuego });
  const obs = (r, id, color) => r.observaciones.find((o) => o.observacion_id === id && o.equipo.nombre === `camiseta ${color}`);
  prueba('juego: con todos marcados y presión, solo se describe', () => {
    const r = juego({});
    igual(obs(r, 'marca', 'naranja').estado, 'descriptiva'); igual(obs(r, 'presion_balon', 'naranja').medicion.categoria, 'la_mayor_parte');
    igual(obs(r, 'ocupacion_ataque', 'azul').estado, 'descriptiva');
  });
  prueba('juego: un atacante sin nadie cerca es para mirar en mini, y solo descriptivo en mayores', () => {
    igual(obs(juego({ sueltos: 1 }), 'marca', 'naranja').estado, 'para_mirar');
    igual(obs(juego({ sueltos: 1 }, 'mayores'), 'marca', 'naranja').estado, 'descriptiva');
  });
  prueba('juego: compañeros todos de un lado y sin presión al balón', () => {
    igual(obs(juego({ juntos: true }), 'ocupacion_ataque', 'azul').estado, 'para_mirar');
    igual(obs(juego({ presion: false }), 'presion_balon', 'naranja').estado, 'para_mirar');
  });
  prueba('juego: vuelta en defensa después de perder la pelota', () => {
    const malo = obs(juego({ cambio: true, delante: 0 }), 'transicion_defensiva', 'azul');
    igual(malo.estado, 'para_mirar'); igual(malo.medicion.valor, 0);
    igual(obs(juego({ cambio: true, delante: 2 }), 'transicion_defensiva', 'azul').estado, 'descriptiva');
    igual(obs(juego({ cambio: true, delante: 0 }, 'premini'), 'transicion_defensiva', 'azul').codigo_no_evaluable, 'sin_criterio');
  });
  prueba('juego: con menos de 3 por color no se analiza el equipo', () => {
    const r = analizarJuego(crearPartido({ libre: true }), { grupo_edad: 'mini', ficha: fichaJuego });
    igual(r.observaciones.every((o) => o.estado === 'no_evaluable'), true);
  });

  // ---- Modo partido (docs/ejercicios/partido.md, D-27) ----
  prueba('partido: un tiro se lista como tiro, del color del tirador', () => {
    const r = buscarJugadas(crearPartido(), { grupo_edad: 'mini' });
    const tiros = r.jugadas.filter((j) => j.tipo === 'tiro');
    igual(tiros.length, 1); cerca(tiros[0].momento_clave_s, 2.1, 0.2, 'suelta');
    igual(tiros[0].equipo.nombre, 'camiseta azul'); igual(r.equipos.length, 2);
  });
  prueba('partido: con los demás quietos es tiro libre', () => {
    const r = buscarJugadas(crearPartido({ libre: true }), { grupo_edad: 'mini' });
    igual(r.jugadas.map((j) => j.tipo), ['tiro_libre']);
  });
  prueba('partido: un pase no se lista como tiro', () => {
    const r = buscarJugadas(crearPartido({ pase: true }), { grupo_edad: 'mini' });
    igual(r.jugadas.some((j) => j.tipo === 'tiro' || j.tipo === 'tiro_libre'), false);
  });
  prueba('partido: un rival cerca y de frente al que tiene la pelota es un momento de defensa, aparte', () => {
    const r = buscarJugadas(crearPartido(), { grupo_edad: 'mini' });
    const d = r.jugadas.find((j) => j.tipo === 'defensa_balon');
    igual(d.seccion, 'defensa'); igual(d.equipo.nombre, 'camiseta naranja'); igual(d.equipo_rival.nombre, 'camiseta azul');
  });
  // Pasada densa de la pelota por movimiento (15 cuadros por segundo): vuelos y tiros por vuelo.
  const cuadrosMinimos = (n) => Array.from({ length: n }, (_, i) => ({ t: i / 15, personas: [{ tronco: 0.1 }] }));
  prueba('partido: una pelota que cruza el aire en un recorrido parejo es un vuelo', () => {
    const mov = Array.from({ length: 12 }, (_, i) => ({ segundo: i / 15, camara: { dx: 0, dy: 0 }, manchas: [{ x: 0.3 + 0.03 * i, y: 0.4 - 0.08 * i + 0.006 * i * i, radio: 0.01, confianza: 0.3 }] }));
    const v = vuelosDePelota(mov, cuadrosMinimos(12), 16 / 9);
    igual(v.length, 1); igual(v[0].puntos.length, 12);
  });
  prueba('partido: una luz que titila en el mismo lugar no es un vuelo', () => {
    const mov = Array.from({ length: 12 }, (_, i) => ({ segundo: i / 15, camara: { dx: 0, dy: 0 }, manchas: i % 2 ? [] : [{ x: 0.6 + 0.001 * (i % 3), y: 0.1, radio: 0.01, confianza: 0.3 }] }));
    igual(vuelosDePelota(mov, cuadrosMinimos(12), 16 / 9).length, 0);
  });
  prueba('partido: un vuelo que llega al aro es un tiro, aunque la pelota no se vea en la mano al soltarla', () => {
    const l = crearPartido({ pase: true });
    const aro = { x: 0.75, y: 0.15, ancho: 0.03, alto: 0.01, confianza: 0.8 };
    l.cuadros.forEach((c) => { c.aros = [aro]; if (c.segundo >= 2) c.pelotas = []; });
    const fin = { x: aro.x + aro.ancho / 2, y: aro.y + aro.alto / 2 };
    l.movimiento = Array.from({ length: Math.round(l.duracion * 15) }, (_, i) => {
      const t = i / 15, u = (t - 2) / 0.8;
      const manchas = u >= 0 && u <= 1 ? [{ x: 0.52 + (fin.x - 0.52) * u, y: 0.45 + (fin.y - 0.45) * u - 0.15 * u * (1 - u), radio: 0.008, confianza: 0.3 }] : [];
      return { segundo: t, camara: { dx: 0, dy: 0 }, manchas };
    });
    const tiros = buscarJugadas(l, { grupo_edad: 'mini' }).jugadas.filter((j) => j.tipo === 'tiro');
    igual(tiros.length, 1); igual(tiros[0].senales[0].senal, 'pelota_al_aro');
    cerca(tiros[0].momento_clave_s, 2, 0.35, 'suelta');
  });
  prueba('fase con solo secundarios: tilde en la bandeja, sin dato en el tiro libre', () => {
    const l = [{ peso: 'secundario', estado: 'bien', estimado: false }];
    igual(estadoDeFase(l, true, { tildeSinPrincipales: true }).estado, 'bien');
    igual(estadoDeFase(l, true).estado, 'sin_dato');
  });
  return pruebas;
}

// La ficha de la bandeja: en la terminal se lee del disco; en el navegador, se pide antes de correr.
let textoBandeja = null;
export const usarBandeja = (texto) => { textoBandeja = texto; };
const readFileBandeja = () => textoBandeja ?? globalThis.readFile('web/motor/bandeja.json');
let textoDefensa = null;
export const usarDefensa = (texto) => { textoDefensa = texto; };
const readFileDefensa = () => textoDefensa ?? globalThis.readFile('web/motor/defensa.json');
let textoJuego = null;
export const usarJuego = (texto) => { textoJuego = texto; };

// informar({nombre, error}) por cada prueba → {pasaron, fallaron}
export async function ejecutarPruebas(criterios, informar) {
  const total = { pasaron: 0, fallaron: 0 };
  for (const { nombre, f } of listarPruebas(criterios)) {
    let error = null;
    try { await f(); } catch (e) { error = e; }
    total[error ? 'fallaron' : 'pasaron'] += 1;
    informar({ nombre, error });
  }
  return total;
}
