// MOTOR FICTICIO. Solo se carga con ?demo=1. Ningún número sale de un video real:
// se calculan sobre una figura dibujada o son inventados. Rangos y textos: los de la ficha.
import { SEGMENTOS, arcoInterno } from '../geometria.js';
import { medioDibujado } from '../medios.js';
import { CRITERIOS, FASES, GRUPOS, VERSION } from './criterios.js';

export class ErrorGrowB extends Error {
  constructor(codigo, mensaje) { super(mensaje); this.name = 'ErrorGrowB'; this.codigo = codigo; }
}

export const ESCENARIOS = [
  { id: 'completo', texto: 'Recorrido completo' },
  { id: 'sin_pelota', texto: 'No se ve la pelota: salida calculada' },
  { id: 'sin_salida', texto: 'No se puede ubicar la salida' },
  { id: 'no_se_ve', texto: 'No se ven las piernas' },
  { id: 'anterior', texto: 'Motor sin fases, siluetas ni manos' },
  { id: 'falla', texto: 'El video no se puede leer' },
];

export async function cargarCriterios() {}
export async function prepararModelo() {}
export const categorias = (anio) => GRUPOS.map((g) => ({
  grupo_edad: g.grupo_edad, nombre: g.nombre, categorias_cab: g.categorias_cab.map((c) => c.codigo ?? c.nombre), max_correcciones: g.max_correcciones, pelota: g.pelota.texto, aro_m: g.aro_m, diferencias: g.que_cambia,
  anios: g.edad_max === null ? [] : Array.from({ length: g.edad_max - g.edad_min + 1 }, (_, i) => anio - g.edad_min - i),
  anios_texto: g.edad_max === null ? `${anio - g.edad_min} y antes` : `${anio - g.edad_max} a ${anio - g.edad_min}`,
}));
export const describirCriterio = (id) => ({ nombre: CRITERIOS.find((c) => c.criterio_id === id).nombre, zona: [] });

// ---- Dibujo: una figura que tira, de costado ----

const [ANCHO, ALTO, DURACION, FPS, SALIDA] = [540, 960, 3, 30, 1.7];
const mezcla = (a, b, t) => a + (b - a) * t;
const suave = (t, a, b) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };

function figura(t) {
  const dobla = suave(t, 0.5, 1.15) * (1 - suave(t, 1.2, 1.65));
  const sube = suave(t, 0.9, 1.4);
  const estira = suave(t, 1.45, 1.85);
  const tobillo = [210, 850];
  const rodilla = [212 + 50 * dobla, 735 + 10 * dobla];
  const cadera = [208 - 18 * dobla, 615 + 45 * dobla];
  const hombro = [cadera[0] + 8 + 14 * dobla, cadera[1] - 165];
  const codo = [hombro[0] + mezcla(mezcla(18, 80, sube), 62, estira), hombro[1] + mezcla(mezcla(78, 5, sube), -62, estira)];
  const muneca = [hombro[0] + mezcla(mezcla(88, 48, sube), 100, estira), hombro[1] + mezcla(mezcla(55, -72, sube), -138, estira)];
  const cara = [hombro[0] + 26, hombro[1] - 70];
  const p = Array.from({ length: 33 }, () => [...cara]);
  p[0] = [cara[0] + 12, cara[1] + 6]; p[2] = p[5] = [cara[0] + 4, cara[1] - 6]; p[7] = p[8] = [cara[0] - 18, cara[1]];
  const lado = (i, q, dx = 0) => { p[i] = [q[0], q[1]]; p[i - 1] = [q[0] + dx, q[1] - 3]; };
  lado(12, hombro, 12); lado(14, codo, 6); lado(16, muneca, 4); lado(20, [muneca[0] + 14, muneca[1] - 18], 4);
  lado(18, p[20]); lado(22, p[20]); lado(24, cadera, 10); lado(26, rodilla, 12); lado(28, tobillo, 16);
  lado(30, [tobillo[0] - 14, tobillo[1] + 14], 16); lado(32, [tobillo[0] + 40, tobillo[1] + 16], 16);
  const enMano = [muneca[0] + 22, muneca[1] - 34];
  const v = t - SALIDA;
  const mano = Array.from({ length: 21 }, (_, n) => {
    if (n === 0) return [...muneca];
    const [dedo, falange] = [Math.floor((n - 1) / 4), (n - 1) % 4 + 1];
    return [muneca[0] + (dedo - 2) * 7 + falange * 3, muneca[1] - 10 - falange * (dedo ? 8 : 5)];
  });
  return { p, mano, pelota: v <= 0 ? enMano : [enMano[0] + 190 * v, enMano[1] - 430 * v + 330 * v * v] };
}

const ARO = { x: 462 / ANCHO, y: 262 / ALTO, ancho: 85 / ANCHO, alto: 14 / ALTO, confianza: 0.7, estimado: false };

// Silueta de la figura: todo lo que queda cerca de un segmento del cuerpo.
const [SW, SH] = [54, 96];
function silueta({ p }) {
  const bits = new Uint8Array(Math.ceil((SW * SH) / 8));
  const k = SW / ANCHO;
  const tramos = [...SEGMENTOS, [8, 8], [12, 8]].map(([a, b]) => [p[a], p[b], a === 8 ? 40 : a === 12 && b === 24 ? 34 : 22]);
  for (let i = 0; i < SW * SH; i += 1) {
    const [x, y] = [((i % SW) + 0.5) / k, (Math.floor(i / SW) + 0.5) / k];
    const cerca = tramos.some(([a, b, radio]) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const u = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy) < radio;
    });
    if (cerca) bits[i >> 3] |= 128 >> (i & 7);
  }
  return { ancho: SW, alto: SH, bits };
}

function dibujar(ctx, t) {
  const { p, pelota } = figura(t);
  ctx.fillStyle = '#9ab6d8'; ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.fillStyle = '#c98a52'; ctx.fillRect(0, 860, ANCHO, 100);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 866, ANCHO, 5);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.fillStyle = '#ffffff'; ctx.fillRect(505, 150, 12, 130);
  ctx.fillStyle = '#d9480f'; ctx.fillRect((ARO.x - ARO.ancho / 2) * ANCHO, (ARO.y - ARO.alto / 2) * ALTO, ARO.ancho * ANCHO, ARO.alto * ALTO);
  const tramo = (color, ancho, ...q) => { ctx.strokeStyle = color; ctx.lineWidth = ancho; ctx.beginPath(); q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
  tramo('#2b3a67', 34, p[24], p[26], p[28]); tramo('#2b3a67', 18, p[28], p[32]);
  tramo('#e23d4f', 56, p[12], p[24]); tramo('#b9794f', 22, p[12], p[14], p[16], p[20]);
  ctx.fillStyle = '#b9794f'; ctx.beginPath(); ctx.arc(p[8][0] + 12, p[8][1], 36, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d9480f'; ctx.beginPath(); ctx.arc(pelota[0], pelota[1], 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1d1b3a'; ctx.font = 'bold 30px sans-serif'; ctx.fillText('Dibujo de ejemplo', 20, 44);
}

export const archivoDeEjemplo = (escenario) => ({
  name: 'ejemplo.mp4', type: 'video/mp4', size: 1, lastModified: Date.now(), escenario,
  crearMedio: () => medioDibujado({ ancho: ANCHO, alto: ALTO, duracion: DURACION, dibujar }),
});

// ---- Análisis ----

const esperar = (ms, senal) => new Promise((ok, mal) => {
  const cancelar = () => { clearTimeout(r); mal(new ErrorGrowB('cancelado', 'Se canceló el análisis.')); };
  const r = setTimeout(() => { senal?.removeEventListener('abort', cancelar); ok(); }, ms);
  if (senal?.aborted) cancelar(); else senal?.addEventListener('abort', cancelar, { once: true });
});

export async function analizarVideo(archivo, { alAvanzar, senal }) {
  const { escenario } = archivo;
  for (let i = 0; i <= 5; i += 1) { alAvanzar({ etapa: 'cargando_modelo', fraccion: i / 5 }); await esperar(120, senal); }
  const nuevos = (f, i, caso) => {
    const cara = f.p[0];
    const [dx, dy] = [f.pelota[0] - cara[0], f.pelota[1] - cara[1]];
    const largo = Math.hypot(dx, dy) || 1;
    return {
      silueta: i > 70 && i < 76 ? null : silueta(f),
      mirada: i > 76 && i < 82 ? null : { x: cara[0] / ANCHO, y: cara[1] / ALTO, dx: dx / largo, dy: dy / largo, confianza: 0.7, estimado: i < 10 },
      manos: caso === 'no_se_ve' || (i > 76 && i < 82) ? [] : [{ lado: 'derecha', confianza: 0.6, estimado: i > 40 && i < 56, puntos: f.mano.map(([x, y]) => ({ x: x / ANCHO, y: y / ALTO })) }],
    };
  };
  const total = DURACION * FPS;
  const cuadros = [];
  for (let i = 0; i < total; i += 1) {
    const f = figura(i / FPS);
    cuadros.push({
      cuadro: i, segundo: i / FPS,
      puntos: i > 76 && i < 82 ? null : f.p.map(([x, y], n) => ({ x: x / ANCHO, y: y / ALTO, visibilidad: escenario === 'no_se_ve' && n > 24 ? 0.1 : 0.95 })),
      pelota: escenario === 'sin_pelota' || escenario === 'sin_salida' ? null : { x: f.pelota[0] / ANCHO, y: f.pelota[1] / ALTO, radio: 30 / ANCHO, confianza: i > 58 && i < 70 ? 0.4 : 0.8, estimado: i > 58 && i < 70 },
      ...(escenario === 'anterior' ? {} : nuevos(f, i, escenario)),
    });
    if (i % 5 === 0) { alAvanzar({ etapa: 'leyendo_video', fraccion: i / total }); await esperar(80, senal); }
    if (escenario === 'falla' && i > 40) throw new ErrorGrowB('formato_no_compatible', 'Ejemplo: este navegador no puede leer el video. Probá con otro archivo.');
  }
  alAvanzar({ etapa: 'leyendo_video', fraccion: 1 });
  return { version_motor: `demo-${escenario}`, duracion: DURACION, ancho: ANCHO, alto: ALTO, fps_estimado: FPS, mano: 'derecha', mano_confianza: 0.9, avisos: [], ...(escenario === 'anterior' ? {} : { aro: escenario === 'sin_salida' ? null : { ...ARO, estimado: escenario === 'sin_pelota' } }), cuadros };
}

const es = (p, escenario) => p.version_motor === `demo-${escenario}`;
export const detectarLiberacion = (p) => (es(p, 'sin_salida') ? null : { segundo: 51 / FPS, cuadro: 51, metodo: es(p, 'sin_pelota') ? 'brazo' : 'pelota', confianza: es(p, 'sin_pelota') ? 0.4 : 0.85 });

const VARIABLES = [
  ['rodilla', 'Rodilla', ['cadera', 'rodilla', 'tobillo']], ['cadera', 'Cadera', ['hombro', 'cadera', 'rodilla']], ['codo', 'Codo', ['hombro', 'codo', 'muneca']],
  ['hombro', 'Hombro', ['codo', 'hombro', 'cadera']], ['tronco', 'Inclinación del tronco', ['hombro', 'cadera', 'vertical']],
];
const INDICES = { ojo: 5, hombro: 12, codo: 14, muneca: 16, cadera: 24, rodilla: 26, tobillo: 28 };
const redondear = (n) => Math.round(n * 100) / 100;

// Valor y dibujo salen de los mismos puntos (CA-09).
function medir(tipo, nombres, c) {
  const en = (n) => (n === 'pelota' ? c.pelota : n === 'vertical' ? { x: c.puntos[24].x, y: c.puntos[24].y - 0.12 } : c.puntos[INDICES[n]]);
  if (!c.puntos || nombres.some((n) => !en(n) || en(n).visibilidad < 0.5)) return null;
  const puntos = nombres.map((nombre) => ({ indice: INDICES[nombre] ?? null, nombre, x: en(nombre).x, y: en(nombre).y }));
  const px = puntos.map((q) => ({ x: q.x * ANCHO, y: q.y * ALTO }));
  const valor = tipo === 'angulo' ? arcoInterno(...px).grados : (px[0].y - px[1].y) / Math.hypot(px[2].x - px[3].x, px[2].y - px[3].y);
  return { valor: redondear(valor), geometria: { tipo, puntos, segmentos: tipo === 'angulo' ? [[0, 1], [1, 2]] : [[2, 3]] } };
}
const ALTURA = ['ojo', 'pelota', 'hombro', 'cadera'];

export function datosPorCuadro(p) {
  return {
    variables: [...VARIABLES.map(([id, nombre]) => ({ id, nombre, unidad: 'grados' })), { id: 'altura_pelota', nombre: 'Altura de la pelota', unidad: 'largos de tronco' }],
    cuadros: p.cuadros.map((c) => {
      const m = Object.fromEntries([...VARIABLES.map(([id, , n]) => [id, medir('angulo', n, c)]), ['altura_pelota', medir('altura', ALTURA, c)]]);
      return { cuadro: c.cuadro, segundo: c.segundo, pelota: c.pelota, valores: Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v?.valor ?? null])), geometria: Object.fromEntries(Object.entries(m).filter(([, v]) => v).map(([k, v]) => [k, v.geometria])) };
    }),
  };
}

// ---- Evaluación ----

// Cuadro y valor de cada criterio. Con forma, se mide sobre la figura; con número, es inventado.
const MEDIDAS = {
  quietud_inicial: [10, 0.08], tronco_inicial: [8, VARIABLES[4][2]], mirada_aro: [9, 22], flexion_rodilla: [35, VARIABLES[0][2]], tronco_carga: [35, VARIABLES[4][2]],
  impulso_rodilla: [42, 210], secuencia_piernas_brazo: [45, 0.6], altura_pelota: [42, ALTURA], extension_codo: [49, VARIABLES[2][2]], tronco_salida: [51, VARIABLES[4][2]],
  impulso_codo: [53, 320], desplazamiento_final: [70, 0.1], brazo_sostenido: [72, 0.6], muneca_final: [62, 128],
};
const ESTIMADOS = ['quietud_inicial', 'mirada_aro', 'impulso_codo', 'muneca_final'];
const TOPES = { mirada_aro: ['cara', 0.35], muneca_final: ['mano', 0.35], altura_pelota: ['pelota', 0.8] };

// Misma cuenta que el diseño (RF-46), con factores inventados.
function confiar(p, id, estimado) {
  const factores = [['visibilidad', 0.95], ['camara', id === 'tronco_salida' ? 0.8 : 1], ['vistos', estimado ? 0.4 : 1], ['cuadros_por_segundo', 0.85], ['salida', es(p, 'sin_pelota') ? 0.6 : 1]].map(([f, valor]) => ({ id: f, valor }));
  const producto = factores.reduce((n, f) => n * f.valor, 1);
  const [que, valor] = TOPES[id] ?? [null, 1];
  const limita = valor < producto;
  return { confianza: redondear(Math.min(producto, valor)), confianza_detalle: { factores, tope: limita ? { id: que, valor } : null } };
}

const evaluarCriterio = (p, c, grupo, salida) => {
  const g = c.grupos[grupo];
  const base = { criterio_id: c.criterio_id, nombre: c.nombre, peso: g.peso ?? 'principal', valor: null, unidad: c.unidad, objetivo: g.objetivo ?? null, tolerancia: g.tolerancia ?? null, confianza: 0, momento: null, geometria: null, orientativo: true, estimado: false, textos: { que: '', como: '', por_que: '', ejercicio_correctivo: '', si_sale_bien: '' }, motivo_sin_dato: null };
  if (!g.objetivo) return { ...base, estado: 'sin_criterio', motivo_sin_dato: `No hay un criterio de "${c.nombre}" para esta categoría.` };
  const [i, fuente] = MEDIDAS[c.criterio_id];
  const m = !salida ? null : Array.isArray(fuente) ? medir(fuente === ALTURA ? 'altura' : 'angulo', fuente, p.cuadros[i]) : p.cuadros[i].puntos[26].visibilidad < 0.5 ? null : { valor: fuente, geometria: null };
  if (!m) return { ...base, estado: 'sin_dato', motivo_sin_dato: 'Ejemplo: esa parte no aparece en el video. Filmá de costado y con el cuerpo entero.' };
  const [min, max] = g.objetivo;
  const alto = max !== null && m.valor > max + g.tolerancia;
  const bajo = min !== null && m.valor < min - g.tolerancia;
  const t = c.textos.find((x) => x.grupos.includes(grupo)) ?? c.textos[0];
  const estimado = ESTIMADOS.includes(c.criterio_id) || (c.criterio_id === 'altura_pelota' && Boolean(p.cuadros[i].pelota.estimado)) || (es(p, 'sin_pelota') && c.fase === 'liberacion');
  return {
    ...base, ...m, estado: alto || bajo ? 'a_mejorar' : 'bien', estimado, ...confiar(p, c.criterio_id, estimado && !TOPES[c.criterio_id]), momento: { segundo: i / FPS, cuadro: i },
    textos: { ...base.textos, ...(alto ? t.si_alto : bajo ? t.si_bajo : {}), si_sale_bien: t.bien },
  };
};

// Regla del tilde, simplificada de la ficha.
function resumir(criterios) {
  const propios = criterios.filter((c) => c.estado !== 'sin_criterio');
  const con = (e, peso) => propios.filter((c) => c.estado === e && (!peso || c.peso === peso));
  const decide = propios.filter((c) => c.peso === 'principal');
  const estado = !propios.length ? 'no_aplica' : con('a_mejorar', 'principal').length ? 'a_mejorar' : con('sin_dato', 'principal').length || propios.every((c) => c.estado === 'sin_dato') ? 'sin_dato' : con('a_mejorar').length > 1 ? 'a_mejorar' : 'bien';
  return { estado, estimado: estado === 'bien' ? (decide.length ? decide.some((c) => c.estimado) : propios.every((c) => c.estimado)) : estado === 'a_mejorar' && con('a_mejorar').every((c) => c.estimado) };
}

export function evaluar(p, { grupo_edad }) {
  if (!GRUPOS.some((g) => g.grupo_edad === grupo_edad)) throw new ErrorGrowB('categoria_ausente', 'Elegí la categoría.');
  const liberacion = detectarLiberacion(p);
  const s = liberacion?.segundo;
  const tiempos = liberacion ? { preparacion: [0, 0.5], carga: [0.5, 1.15], elevacion: [1.15, s], liberacion: [s, s + 0.2], seguimiento: [s + 0.2, DURACION] } : {};
  const todos = CRITERIOS.map((c) => ({ ...c, r: evaluarCriterio(p, c, grupo_edad, liberacion) }));
  const ESTADO = { bien: 'correcto', a_mejorar: 'corregir' };
  const fases = Object.entries(tiempos).map(([fase, [inicio, fin]]) => ({ fase, inicio, fin }));
  return {
    grupo_edad, liberacion, fases,
    datos_sin_juicio: liberacion ? [{ id: 'velocidad_pelota', nombre: 'Velocidad de la pelota al salir', unidad: 'metros por segundo', aclaracion: 'Aproximada: usa el diámetro de la pelota de la categoría.', valor: 5.4, momento: { segundo: s, cuadro: 51 }, estimado: true }] : [],
    ...(es(p, 'anterior') ? {} : { analisis_fases: FASES.map((fase) => {
      const propios = todos.filter((c) => c.fase === fase);
      const general = resumir(propios.map((c) => c.r));
      return { fase, inicio: tiempos[fase]?.[0] ?? null, fin: tiempos[fase]?.[1] ?? null, ...general, estado: liberacion ? general.estado : 'sin_dato', orientativo: true,
        dimensiones: ['angulos', 'fuerza', 'motricidad'].map((dimension) => { const criterios = propios.filter((c) => c.dimension === dimension).map((c) => c.r); return { dimension, ...resumir(criterios), criterios }; }) };
    }) }),
    mediciones_a_validar: todos.filter((c) => c.r.valor !== null).map(({ r, fase, grupos }) => ({
      criterio_id: r.criterio_id, grupo_edad, version_criterio: VERSION, fase, valor: r.valor, margen_error: null, unidad: r.unidad, confianza: r.confianza, objetivo_propuesto: r.objetivo, tolerancia_propuesta: r.tolerancia,
      momento: r.momento, prioridad: grupos[grupo_edad].prioridad, estado_propuesto: ESTADO[r.estado], geometria: r.geometria, que: r.estado === 'bien' ? r.textos.si_sale_bien : r.textos.que, como: r.textos.como, por_que: r.textos.por_que, ejercicio_correctivo: r.textos.ejercicio_correctivo,
    })),
    no_medidos: todos.filter((c) => c.r.valor === null).map(({ r }) => ({ criterio_id: r.criterio_id, codigo: r.estado === 'sin_criterio' ? 'sin_criterio' : 'video', motivo: r.motivo_sin_dato })),
    avisos: [es(p, 'sin_pelota') && { codigo: 'salida_estimada', mensaje: 'Ejemplo: la salida de la pelota se calculó con el movimiento del brazo.' }, { codigo: 'dos_manos', mensaje: 'Ejemplo: de costado no se sabe si tiró con una o con dos manos.' }].filter(Boolean),
    correcciones: todos.map(({ r, fase, grupos, respaldo }) => ({
      ejercicio: 'tiro_libre', fase, criterio_id: r.criterio_id, grupo_edad, estado: 'no_evaluable', codigo_no_evaluable: 'sin_criterio', motivo_no_evaluable: 'Ejemplo: no hay un criterio activo.',
      medicion: { valor: null, unidad: r.unidad, objetivo: null, confianza: 0 }, momento: null, que: '', como: '', por_que: '', ejercicio_correctivo: '', prioridad: grupos[grupo_edad].prioridad ?? null, respaldo,
    })),
  };
}
