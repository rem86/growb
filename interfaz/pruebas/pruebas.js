// Pruebas de la lógica pura. Sin navegador, desde la raíz del proyecto:
// /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m web/interfaz/pruebas/pruebas.js
import * as f from '../formato.js';
import * as g from '../geometria.js';
import * as l from '../logica.js';
import * as arte from '../arte.js';
import { opacidades, siluetaValida } from '../resalte.js';
import { comparar, instanteEnB, puedenCompararse, tramosComunes } from '../comparacion.js';
import { valoresPublicados } from '../referencias.js';
import * as x from '../../datos/intercambio.js';

let bien = 0;
const errores = [];
function prueba(nombre, fn) { try { fn(); bien += 1; } catch (e) { errores.push(`FALLA ${nombre}: ${e.message}`); } }
function igual(a, b) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`esperaba ${JSON.stringify(b)}, dio ${JSON.stringify(a)}`); }
const cerca = (a, b, e = 1e-6) => { if (!(Math.abs(a - b) <= e)) throw new Error(`esperaba ${b}, dio ${a}`); };
function falla(fn, texto) {
  let e = null;
  try { fn(); } catch (err) { e = err; }
  if (!e) throw new Error('no falló');
  if (texto && !e.message.includes(texto)) throw new Error(`otro error: ${e.message}`);
}

// ---- Formato ----
prueba('objetivo con un extremo null (D-09)', () => {
  igual(f.objetivo([null, 165], 'grados'), 'hasta 165°');
  igual(f.objetivo([150, null], 'grados'), 'desde 150°');
  igual(f.objetivo([0, null], 'largos de tronco', 'altura_pelota'), 'a la altura del ojo o por encima del ojo');
});
prueba('medidas en palabras: su torso en vez de largos de tronco', () => {
  igual(f.conUnidad(0.98, 'largos de tronco'), '98 % de su torso');
  igual(f.conUnidad(1.7, 'largos de tronco por segundo'), '1,7 veces su torso por segundo');
  igual(f.conUnidad(-0.32, 'largos de tronco', 'desplazamiento_final'), '32 % de su torso hacia atrás');
  igual(f.objetivo([-0.5, 0.8], 'largos de tronco', 'desplazamiento_final'), 'de 50 % de su torso hacia atrás a 80 % de su torso hacia el aro');
  igual(f.conUnidad(1, 'coincide (1 = pie contrario a la mano que suelta, 0 = mismo lado)'), 'pie contrario a la mano');
  igual(f.objetivo([10, 20], 'grados'), 'de 10° a 20°');
  igual(f.objetivo([null, null], 'grados'), 'sin rango');
  igual(f.objetivo(null), 'sin rango');
});
prueba('cámara lenta: cuadro intermedio', () => {
  const a = { cuadro: 10, segundo: 1, puntos: [{ x: 0, y: 0, visibilidad: 1 }], pelota: { x: 0.2, y: 0.5, radio: 0.02 }, mirada: { x: 0, y: 0, dx: 1, dy: 0 }, silueta: 'A' };
  const b = { cuadro: 11, segundo: 2, puntos: [{ x: 1, y: 2, visibilidad: 0.4 }], pelota: { x: 0.4, y: 0.3, radio: 0.04 }, mirada: { x: 1, y: 0, dx: 0, dy: 1 }, silueta: 'B' };
  const m = g.cuadroIntermedio(a, b, 0.25);
  igual(m.puntos[0].x, 0.25); igual(m.puntos[0].y, 0.5); igual(m.segundo, 1.25);
  igual(Math.round(m.pelota.x * 100), 25); igual(Math.round(m.pelota.radio * 1000), 25);
  igual(m.silueta, 'A'); igual(m.cuadro, 10); igual(m.puntos[0].visibilidad, 1);
  igual(Math.round(Math.hypot(m.mirada.dx, m.mirada.dy) * 1000), 1000);
  igual(g.cuadroIntermedio(a, b, 0.75).cuadro, 11);
  igual(g.cuadroIntermedio(a, { ...b, pelota: null }, 0.25).pelota, a.pelota);
  igual(g.cuadroIntermedio(a, undefined, 0.5), a);
});
prueba('números con coma', () => {
  igual(f.numero(-0.1), '−0,1'); igual(f.numero(2.6), '2,6'); igual(f.numero(100, 0), '100'); igual(f.numero(-0.001), '0'); igual(f.numero(NaN), '');
});
prueba('categoría con sus años (RF-03)', () => { const c = { nombre: 'Mini', cab: 'U11', anios: [2016, 2015] }; igual(f.nombreCategoria(c), 'Mini (U11)'); igual(f.nacidos(c), 'Nacidos en 2015 y 2016'); });
prueba('fechas', () => { igual(f.fechaLocal(new Date(2026, 0, 5)), '2026-01-05'); igual(f.fechaYHora('x'), 'sin fecha'); igual(f.segundos(1.666), '1,67 s'); });

// ---- Geometría ----
prueba('esqueleto sobre video vertical y horizontal', () => {
  igual(g.rectContenido(300, 300, 900, 1600), { x: 65.625, y: 0, ancho: 168.75, alto: 300 });
  igual(g.rectContenido(320, 320, 1600, 900), { x: 0, y: 70, ancho: 320, alto: 180 });
  igual(g.rectContenido(0, 10, 1, 1).ancho, 0);
});
prueba('sincronía por tiempo, con ritmo variable', () => {
  const c = [0, 0.033, 0.05, 0.2].map((segundo) => ({ segundo }));
  igual([0, 0.032, 0.033, 0.049, 0.199, 9].map((t) => g.indiceEnTiempo(c, t)), [0, 1, 1, 2, 3, 3]);
  igual(g.indiceEnTiempo([], 1), -1);
  igual(g.indiceMasCercano(c, 0.16), 3);
  c.forEach((_, i) => igual(g.indiceEnTiempo(c, g.tiempoDeBusqueda(c, i)), i));
});
prueba('el arco es el ángulo interno, en píxeles (RF-37)', () => {
  cerca(g.arcoInterno({ x: 0, y: -10 }, { x: 0, y: 0 }, { x: 0, y: 10 }).grados, 180);
  cerca(g.arcoInterno({ x: 10, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 10 }).grados, 90);
  cerca(g.arcoInterno({ x: -10, y: -1 }, { x: 0, y: 0 }, { x: -10, y: 1 }).grados, 2 * Math.atan(0.1) * 180 / Math.PI);
  // El ajuste a la pantalla no deforma el ángulo, aunque el video sea vertical.
  const puntos = [{ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.7 }, { x: 0.45, y: 0.9 }];
  const en = (w, h) => { const r = g.rectContenido(w, h, 1080, 1920); return g.arcoInterno(...puntos.map((p) => g.aPantalla(p, r))).grados; };
  cerca(en(360, 420), en(1080, 1920));
});

// ---- Resultado ----
const textos = { que: '', como: '', por_que: '', ejercicio_correctivo: '' };
const medicion = (extra) => ({ criterio_id: 'criterio_a', grupo_edad: 'mini', version_criterio: '1', fase: 'carga', valor: 123.4, margen_error: null, unidad: 'grados', confianza: 0.77, objetivo_propuesto: [null, 98.7], tolerancia_propuesta: 3, momento: { segundo: 1, cuadro: 30 }, prioridad: 2, estado_propuesto: 'corregir', ...textos, ...extra });
const oficial = (criterio_id, extra) => ({ ejercicio: 'tiro_libre', fase: 'carga', criterio_id, grupo_edad: 'mini', estado: 'no_evaluable', codigo_no_evaluable: 'sin_criterio', motivo_no_evaluable: 'm', medicion: { valor: null, unidad: 'grados', objetivo: null, confianza: 0 }, momento: null, ...textos, prioridad: 1, respaldo: null, ...extra });
// ---- Fases con tilde ----
const anterior = { intento: { fases: [{ fase: 'carga', inicio: 0.5, fin: 1 }], no_medidos: [{ criterio_id: 'criterio_b', codigo: 'video', motivo: 'no se ve' }] }, mediciones: [medicion(), medicion({ criterio_id: 'criterio_e', fase: 'liberacion', estado_propuesto: 'correcto', que: '¡Bien!' })], correcciones: [oficial('criterio_a'), oficial('criterio_b', { fase: 'elevacion' }), oficial('criterio_c', { fase: 'seguimiento' }), oficial('criterio_e', { fase: 'liberacion' })] };
prueba('un análisis anterior se ve por fases, sin tildes de más (RF-42)', () => {
  const fs = l.fasesDe(anterior);
  igual(fs.map((x_) => [x_.fase, x_.estado]), [['preparacion', 'sin_dato'], ['carga', 'a_mejorar'], ['elevacion', 'sin_dato'], ['liberacion', 'sin_dato'], ['seguimiento', 'sin_dato']]);
  igual(fs.map((x_) => x_.dimensiones.map((d) => d.estado)), [['sin_dato', 'sin_dato', 'sin_dato'], ['a_mejorar', 'sin_dato', 'sin_dato'], ['sin_dato', 'sin_dato', 'sin_dato'], ['bien', 'sin_dato', 'sin_dato'], ['sin_criterio', 'sin_dato', 'sin_dato']]);
  igual(fs[1].inicio, 0.5); igual(l.criteriosDe(fs).map((c) => c.criterio_id), ['criterio_a', 'criterio_b', 'criterio_e', 'criterio_c']); igual(fs[3].dimensiones[0].criterios[0].textos.si_sale_bien, '¡Bien!');
});
prueba('el estado es el del motor; uno desconocido no lleva tilde', () => {
  const fs = l.fasesDe({ intento: { analisis_fases: [{ fase: 'carga', inicio: 1, estado: 'excelente', dimensiones: [{ dimension: 'fuerza', estado: 'bien', estimado: true, criterios: [{ criterio_id: 'criterio_a', estado: 'a_mejorar', valor: 3, unidad: 'm/s', momento: { segundo: 1 } }] }] }] }, correcciones: [oficial('criterio_a', { prioridad: 4 })] });
  igual([fs.length, fs[1].estado, fs[1].dimensiones.map((d) => [d.estado, d.estimado])], [5, 'sin_dato', [['sin_dato', false], ['bien', true], ['sin_dato', false]]]);
  igual([l.paraEmpezar(fs)[0].prioridad, l.paraEmpezar(fs, 3, []).length, l.marcasDe(fs).length], [4, 0, 1]);
});
prueba('los estados no llevan la palabra estimado (D-19)', () => { igual(f.nombreEstado('bien', true), 'Muy bien'); igual(f.nombreEstado('sin_dato', true), 'Sin dato'); igual([g.esEstimado({ estimada: true }), g.esEstimado({ estimado: true }), g.esEstimado({}), g.esEstimado(null)], [true, true, false, false]); });

// ---- Confianza explicada ----
const detalle = (v, tope = null) => ({ factores: ['visibilidad', 'camara', 'vistos', 'cuadros_por_segundo', 'salida'].map((id, i) => ({ id, valor: v[i] })), tope });
prueba('RF-46: la cuenta, los pasos y lo que más restó', () => {
  const e = l.explicarConfianza(0.47, detalle([0.92, 1, 1, 0.85, 0.6])); igual([e.cuenta, e.pasos, f.deCien(e.producto), e.mayor, e.tope], ['92 × 85 × 60', [92, 78, 47], '47 de 100', 'salida', null]);
  igual(l.explicarConfianza(1, detalle([1, 1, 1, 1, 1])).mayor, null);
});
prueba('RF-46: el tope puede ser lo que más restó', () => {
  igual(l.explicarConfianza(0.35, detalle([0.95, 1, 1, 0.85, 1], { id: 'mano', valor: 0.35 })).mayor, 'tope'); igual(l.explicarConfianza(0.45, detalle([0.9, 1, 1, 1, 0.6], { id: 'mano', valor: 0.45 })).mayor, 'salida');
});
prueba('RF-46: sin detalle, o incompleto, no se inventa la cuenta', () => { igual([l.explicarConfianza(0.5, undefined), l.explicarConfianza(0.5, null), l.explicarConfianza(0.5, { factores: [{ id: 'camara', valor: 1 }], tope: null }), l.explicarConfianza(null, detalle([1, 1, 1, 1, 1]))], [null, null, null, null]); });
prueba('niveles según el número que se ve', () => igual([0.494, 0.495, 0.794, 0.795].map((v) => f.certeza(v).texto), ['baja, 49 de 100', 'media, 50 de 100', 'media, 79 de 100', 'alta, 80 de 100']));

// ---- Comparar (RF-29, RF-47, RF-48) ----
const tiro = (id, extra) => ({ id, grupo_edad: 'mini', apodo: 'Lu', es_referencia: false, ...extra });
const criterioDe = (valor, extra) => ({ criterio_id: 'criterio_a', nombre: 'A', estado: valor === null ? 'sin_dato' : 'bien', valor, unidad: 'grados', confianza: 0.8, estimado: false, ...extra });
const analisis = (c, [inicio, fin] = [0.5, 1]) => ({ intento: { analisis_fases: [{ fase: 'carga', inicio, fin, estado: 'bien', dimensiones: [{ dimension: 'angulos', estado: 'bien', criterios: c ? [c] : [] }] }] } });
const filaDe = (a, b) => comparar(analisis(a), analisis(b)).find((y) => y.fase === 'carga').filas[0];
prueba('RF-29: solo el mismo jugador y la misma categoría', () => {
  const a = tiro('a');
  igual(puedenCompararse(a, tiro('b')).puede, true); igual(puedenCompararse(tiro('a', { apodo: 'José ' }), tiro('b', { apodo: 'jose' })).puede, true);
  igual([tiro('b', { apodo: 'Ana' }), tiro('b', { grupo_edad: 'premini' }), a].map((b) => puedenCompararse(a, b).puede), [false, false, false]);
});
prueba('RF-29: sin apodo se puede, con el pedido a la vista', () => { const r = puedenCompararse(tiro('a'), tiro('b', { apodo: null })); igual([r.puede, r.sinApodo], [true, true]); igual(puedenCompararse(tiro('a', { apodo: null }), tiro('b', { apodo: null, grupo_edad: 'premini' })).puede, false); });
prueba('RF-48: la referencia va segunda y con cualquier categoría', () => {
  const ref = tiro('r', { grupo_edad: 'mayores', apodo: null, es_referencia: true });
  igual(['premini', 'mini', 'juveniles'].map((grupo_edad) => { const r = puedenCompararse(tiro('a', { grupo_edad }), ref); return [r.puede, r.referencia, r.sinApodo]; }), [[true, true, false], [true, true, false], [true, true, false]]);
  igual(puedenCompararse(ref, tiro('a')).puede, false);
});
prueba('RF-29: diferencia con la precisión que se ve', () => { igual(filaDe(criterioDe(110.4), criterioDe(112.6)).diferencia, 3); igual(filaDe(criterioDe(110), criterioDe(110.2)).diferencia, 0); igual(f.conSigno(3, 'grados'), '+3°'); igual(f.conSigno(-0.1, 's'), '−0,1 s'); igual(filaDe(criterioDe(0.3, { unidad: 's' }), criterioDe(0.1, { unidad: 's' })).diferencia, -0.2); });
prueba('RF-29: sin dato en uno, sin diferencia', () => { igual([filaDe(criterioDe(110), criterioDe(null)).diferencia, filaDe(criterioDe(null), criterioDe(1)).diferencia, filaDe(criterioDe(1), null).diferencia, filaDe(criterioDe(1), criterioDe(1, { unidad: 's' })).diferencia], [null, null, null, null]); igual(filaDe(criterioDe(110), criterioDe(null)).dudosa, false); });
prueba('RF-29: lo estimado o de certeza baja se avisa', () => igual([{}, { estimado: true }, { confianza: 0.49 }, { confianza: 0.5 }].map((e) => filaDe(criterioDe(1), criterioDe(2, e)).dudosa), [false, true, true, false]));
prueba('RF-29: los videos se alinean por fase', () => {
  const c = tramosComunes(analisis(criterioDe(1), [1, 2]), analisis(criterioDe(1), [3, 3.5])); igual(c, [{ fase: 'carga', a: [1, 2], b: [3, 3.5] }]);
  igual([0, 1, 1.5, 2, 9].map((t) => instanteEnB(c, t)), [3, 3, 3.25, 3.5, 3.5]); igual(tramosComunes(analisis(null, [null, null]), analisis(null)), []);
});
if (typeof readFile === 'function') {
  prueba('RF-47: la copia de las referencias es idéntica a la original', () => { if (readFile('web/datos/referencias.json') !== readFile('docs/ejercicios/referencias.json')) throw new Error('web/datos/referencias.json difiere de docs/ejercicios/referencias.json: copialo de nuevo'); });
  prueba('RF-47: cada valor tiene grupo, fuente segura y la unidad del motor', () => {
    const d = JSON.parse(readFile('web/datos/referencias.json')); const criterios = JSON.parse(readFile('web/motor/criterios.json')).criterios;
    for (const [id, m] of Object.entries(d.mediciones)) { const c = criterios.find((y) => y.criterio_id === id); if (!c || valoresPublicados(d, id, c.unidad).length !== m.valores.length) throw new Error(id); }
    if ([...d.grupos, ...d.estrellas.jugadores].some((y) => !y.url.startsWith('https://'))) throw new Error('enlace'); igual(valoresPublicados(d, 'flexion_rodilla', 'metros'), []); igual(valoresPublicados(d, 'quietud_inicial', 'largos de tronco'), []);
  });
}

// ---- Silueta y mano ----
prueba('silueta: un bit por punto, por filas', () => {
  const a = opacidades({ ancho: 3, alto: 3, bits: new Uint8Array([0b10000001, 0b10000000]) });
  igual([...a].filter((_, i) => i % 4 === 3).map((v) => (v ? 1 : 0)).join(''), '100000011'); igual([siluetaValida(null), siluetaValida({ ancho: 9, alto: 9, bits: new Uint8Array(2) })], [false, false]);
});
prueba('recuadro de la mano: siempre dentro del video', () => {
  const mano = { lado: 'derecha', puntos: Array.from({ length: 21 }, (_, i) => ({ x: 0.95 + i / 500, y: 0.01 + i / 1000 })) };
  const r = g.recorteMano({ cuadro: { manos: [mano] }, lado: 'derecha', ancho: 1000, alto: 500 }); igual([r.x + r.lado <= 1000, r.y >= 0, r.mano === mano], [true, true, true]);
  igual(g.recorteMano({ cuadro: { puntos: null, manos: [] }, lado: 'derecha', ancho: 10, alto: 10 }), null);
  const cuerpo = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibilidad: 1 })); igual(g.recorteMano({ cuadro: { puntos: cuerpo }, lado: null, ancho: 1000, alto: 500 }).mano, null);
});
prueba('categorías agrupadas', () => { const c = { nombre: 'Formativas', categorias_cab: ['U13', 'U15'], anios_texto: '2011 a 2014' }; igual(f.nombreCategoria(c), 'Formativas (U13 y U15)'); igual(f.nacidos(c), 'Nacidos en 2011 a 2014'); });
prueba('un criterio activo no lleva el aviso orientativo', () => {
  const [i] = l.criteriosMedidos({ correcciones: [oficial('criterio_a', { estado: 'corregir', codigo_no_evaluable: null, medicion: { valor: 9, unidad: 'grados', objetivo: [null, 5], confianza: 1 } })] });
  igual([i.activo, i.estado_propuesto, i.valor], [true, 'corregir', 9]);
});
prueba('al abrir se ven rodilla y codo', () => { igual(l.visiblesAlAbrir(['rodilla', 'cadera', 'codo'].map((id) => ({ id }))), ['rodilla', 'codo']); igual(l.visiblesAlAbrir([{ id: 'x' }]), ['x']); igual(l.visiblesAlAbrir([]), []); });
prueba('fase del cuadro', () => { const fs = [{ fase: 'carga', inicio: 0.5 }, { fase: 'elevacion', inicio: 1 }]; igual(l.faseEn(fs, 0.2), null); igual(l.faseEn(fs, 1).fase, 'elevacion'); igual(l.faseEn(null, 1), null); });

// ---- Gráfico ----
prueba('la curva usa los valores exactos y se corta donde falta el dato', () => {
  const c = [[0, 10.04], [0.1, 11.7], [0.2, null], [0.3, 9]].map(([segundo, v]) => ({ segundo, valores: { a: v } }));
  igual(l.tramos(c, 'a'), [[[0, 10.04], [0.1, 11.7]], [[0.3, 9]]]);
});
prueba('escala: contiene todos los datos', () => {
  igual(l.escala([20, 170], 'grados').marcas, [0, 45, 90, 135, 180]); igual(l.escala([-20, 170], 'grados').min, -45);
  for (const v of [[-0.31, 1.27], [0.02], [-3, -1], [0, 0]]) { const e = l.escala(v, 'u'); if (!(e.min <= Math.min(...v) && e.max >= Math.max(...v) && e.max > e.min && e.marcas.length <= 8)) throw new Error(JSON.stringify(e)); }
  igual(l.escala([null], 'u').marcas, [0, 1]);
});
prueba('tabla: fases y mediciones en orden', () => igual(l.momentosClave([{ fase: 'carga', inicio: 0.5 }, { fase: 'elevacion', inicio: 2 }], [medicion()]).map((m) => m.segundo), [0.5, 1, 2]));

// ---- Exportar e importar ----
const I = 'intento-0001'; const T = '2026-12-16T12:00:00.000Z';
const geo = { tipo: 'angulo', puntos: ['cadera', 'rodilla', 'tobillo'].map((nombre, i) => ({ indice: 24 + 2 * i, nombre, x: 0.5, y: i / 4 })), segmentos: [[0, 1], [1, 2]] };
const datos = () => ({
  intentos: [{ id: I, fecha: T, ejercicio: 'tiro_libre', grupo_edad: 'mini', grupo_edad_original: null, apodo: '<img src=x onerror=alert(1)>', es_referencia: false, etiqueta: null, mano: 'derecha', version_motor: 'x', version_criterios: '1', duracion: 3, liberacion: { segundo: 1.7, cuadro: 51, metodo: 'pelota', confianza: 0.8, estimado: false }, fases: [{ fase: 'carga', inicio: 0, fin: 1, inicio_cuadro: 0, fin_cuadro: 30 }], no_medidos: [], avisos: [{ codigo: 'dos_manos', mensaje: 'x' }], analisis_fases: [{ fase: 'carga', inicio: 0, fin: 1, estado: 'bien', orientativo: true, estimado: true, dimensiones: [{ dimension: 'fuerza', estado: 'bien', estimado: true, criterios: [{ criterio_id: 'criterio_z', nombre: 'Z', peso: 'principal', estado: 'bien', valor: 2, unidad: 'm/s', objetivo: [1, null], tolerancia: 0, confianza: 0.4, momento: { segundo: 1, cuadro: 30 }, geometria: geo, orientativo: true, estimado: true, confianza_detalle: { factores: [{ id: 'visibilidad', valor: 0.9 }], tope: { id: 'mano', valor: 0.4 } }, textos: { ...textos, si_sale_bien: 'x' }, motivo_sin_dato: null, respaldo: null, prioridad: null }], motivo_sin_dato: null }] }], aro: null, a_corregir: ['criterio_z'], datos_sin_juicio: [{ id: 'velocidad_pelota', nombre: 'V', unidad: 'm/s', aclaracion: 'x', valor: null, momento: null, estimado: true, valores: [{ rama: 'femenina', pelota: 6, valor: 5 }] }] }],
  correcciones: [{ intento_id: I, ...oficial('criterio_a'), geometria: null }], mediciones: [{ intento_id: I, ...medicion(), geometria: geo }],
  puntos: [{ intento_id: I, version_motor: 'x', duracion: 3, ancho: 10, alto: 20, fps_estimado: 30, mano: 'derecha', mano_confianza: 0.9, avisos: [], lectura: null, aro: { x: 0.8, y: 0.2, ancho: 0.1, alto: 0.02, confianza: null, estimado: true }, cuadros: [{ cuadro: 0, segundo: 0, puntos: null, pelota: null, mirada: null, aro: null, manos: [] }, { cuadro: 1, segundo: 0.03, puntos: Array.from({ length: 33 }, () => ({ x: 0.5, y: -0.1, visibilidad: 1 })), pelota: { x: 0.1, y: 0.2, radio: 0.05, confianza: 0.7, estimado: true }, mirada: { x: 0.1, y: 0.1, dx: 0.6, dy: -0.8, confianza: 0.5, estimado: false }, aro: { x: 0.7, y: 0.2, ancho: 0.1, alto: 0.02, confianza: 0.7, estimado: false }, manos: [{ lado: 'derecha', confianza: 0.5, estimado: true, puntos: Array.from({ length: 21 }, () => ({ x: 0.1, y: 0.2 })) }] }] }],
});
const ida = (d, o) => JSON.stringify(x.armarExportacion(d, { ahora: T, ...o }));
const roto = (cambio) => { const o = JSON.parse(ida(datos(), { conPuntos: true })); cambio(o); return () => x.revisarImportacion(JSON.stringify(o)); };
prueba('ida y vuelta, con y sin puntos del cuerpo (RF-34)', () => {
  const con = x.revisarImportacion(ida(datos(), { conPuntos: true }));
  igual(con.puntos, datos().puntos); igual(con.intentos, datos().intentos); igual(con.mediciones[0].geometria, geo);
  const texto = ida(datos(), {}); igual('puntos' in JSON.parse(texto), false); if (texto.includes('segmentos')) throw new Error('exporta puntos sin permiso');
  const sin = x.revisarImportacion(texto); igual(sin.puntos, []); igual(sin.mediciones[0].geometria, null); igual(sin.correcciones[0].codigo_no_evaluable, 'sin_criterio');
});
prueba('la silueta nunca se exporta', () => { const d = datos(); d.puntos[0].cuadros[0].silueta = { ancho: 8, alto: 1, bits: new Uint8Array([3]) }; const t = ida(d, { conPuntos: true }); igual(t.includes('silueta'), false); igual(Boolean(d.puntos[0].cuadros[0].silueta), true); x.revisarImportacion(t); });
prueba('un archivo anterior a las fases se importa', () => { const d = datos(); delete d.intentos[0].analisis_fases; delete d.puntos[0].aro; d.puntos[0].cuadros.forEach((c) => { delete c.manos; delete c.mirada; }); const r = x.revisarImportacion(ida(d, { conPuntos: true })); igual([r.intentos[0].analisis_fases, r.puntos[0].aro, r.puntos[0].cuadros[1].manos], [null, null, []]); });
prueba('un estado inventado en una fase se rechaza', () => falla(roto((o) => { o.intentos[0].analisis_fases[0].estado = 'x'; }), 'estado'));
prueba('nombre del archivo', () => { igual(x.nombreArchivo('2026-12-16'), 'growb-export-2026-12-16.json'); igual(x.nombreArchivo('2026-12-16', true), 'growb-demo-2026-12-16.json'); });
prueba('el archivo ajeno o roto se rechaza', () => {
  falla(() => x.revisarImportacion('hola'), 'no se puede leer'); falla(() => x.revisarImportacion('null'), 'no es una exportación'); falla(() => x.revisarImportacion('{"formato":"otro"}'), 'no es una exportación');
  falla(roto((o) => { o.version_formato = 1; }), 'otra versión'); falla(roto((o) => { o.intentos[0].apodo = { a: 1 }; }), 'apodo'); falla(roto((o) => { o.intentos[0].id = '../x'; }), 'id');
  falla(roto((o) => { o.intentos = []; }), 'incompleto'); falla(roto((o) => { o.intentos.push(o.intentos[0]); }), 'repetidos'); falla(roto((o) => { delete o.mediciones; }), 'mediciones');
  falla(roto((o) => { o.mediciones[0].geometria.segmentos = [[0, 7]]; }), 'geometr'); falla(roto((o) => { o.mediciones[0].valor = null; }), 'valor');
  falla(roto((o) => { o.puntos[0].cuadros[1].segundo = 0; }), 'incompletos'); falla(roto((o) => { o.puntos[0].cuadros[1].puntos.pop(); }), 'incompletos');
});
prueba('lo desconocido se descarta', () => {
  const o = JSON.parse(ida(datos(), {})); o.intentos[0].nombre_completo = 'X'; o.video = 'x';
  const d = x.revisarImportacion(JSON.stringify(o).replace('"mano"', '"__proto__":{"a":1},"mano"'));
  igual('nombre_completo' in d.intentos[0], false); igual('video' in d, false); igual({}.a, undefined);
});
prueba('datos ficticios y reales no se mezclan', () => { falla(() => x.revisarImportacion(ida(datos(), { ficticio: true })), 'ficticios'); falla(() => x.revisarImportacion(ida(datos(), {}), { demo: true }), 'reales'); });
prueba('importar dos veces no duplica', () => {
  const d = x.revisarImportacion(ida(datos(), { conPuntos: true }));
  igual(x.planificarImportacion(d, new Set()).plan.mediciones.length, 1);
  const otra = x.planificarImportacion(d, new Set([I])); igual(Object.values(otra.plan).map((v) => v.length), [0, 0, 0, 0]); igual(otra.repetidos, 1);
});

// ---- Arte ----
prueba('categoría cambiada: se ve la original solo si difiere, y se exporta', () => {
  igual([l.categoriaOriginal({ grupo_edad: 'mini' }), l.categoriaOriginal({ grupo_edad: 'mini', grupo_edad_original: 'mini' }), l.categoriaOriginal({ grupo_edad: 'mini', grupo_edad_original: 'premini' })], [null, null, 'premini']);
  const d = datos(); d.intentos[0].grupo_edad_original = 'premini';
  igual(x.revisarImportacion(ida(d, {})).intentos[0].grupo_edad_original, 'premini');
  igual(x.revisarImportacion(ida(datos(), {})).intentos[0].grupo_edad_original, null);
});
prueba('sprites: filas del mismo ancho y colores definidos', () => {
  const { PELOTA, CHICOS, ICONOS, ARO, P } = arte.SPRITES;
  for (const [n, sp] of [...Object.entries(PELOTA), ...Object.entries(ICONOS), ['aro', ARO], ...CHICOS.map((c, i) => [`chico ${i}`, c.sprite])]) {
    if (sp.some((fila) => fila.length !== sp[0].length)) throw new Error(`${n}: filas de distinto ancho`);
    const falta = [...sp.join('')].find((c) => c !== '.' && !P[c] && !'SCTZP'.includes(c)); if (falta) throw new Error(`${n}: color ${falta}`);
  }
});

const salida = [...errores, `${bien} pruebas bien, ${errores.length} con fallas`].join('\n');
if (typeof print === 'function' && typeof document === 'undefined') print(salida); else console.log(salida);
