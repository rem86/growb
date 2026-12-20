// Archivo de exportación: armado y revisión. Funciones puras.
// Lo importado no es confiable: cada objeto se reconstruye campo por campo.

export const FORMATO = 'growb-export';
export const VERSION_FORMATO = 2;
export const TAMANO_MAXIMO = 200 * 1024 * 1024;
export const COLECCIONES = ['intentos', 'correcciones', 'mediciones', 'puntos'];

export class ErrorImportacion extends Error {
  constructor(mensaje) { super(mensaje); this.name = 'ErrorImportacion'; }
}

export const nombreArchivo = (fecha, ficticio = false) => `growb-${ficticio ? 'demo' : 'export'}-${fecha}.json`;

// La geometría de cada medición también son puntos del cuerpo: va solo si se elige.
// La silueta es la forma del chico, cuadro por cuadro: no se exporta nunca.
const sinGeometriaEnFases = (fases) => fases.map((f) => ({ ...f, dimensiones: f.dimensiones.map((d) => ({ ...d, criterios: d.criterios.map((c) => ({ ...c, geometria: null })) })) }));
export const sinSilueta = (p) => ({ ...p, cuadros: p.cuadros.map(({ silueta, ...c }) => c) });
export function armarExportacion(datos, { conPuntos = false, ahora, ficticio = false }) {
  const sinGeometria = (filas = []) => (conPuntos ? filas : filas.map((m) => ({ ...m, geometria: null })));
  return {
    formato: FORMATO, version_formato: VERSION_FORMATO, exportado: ahora, ficticio, incluye_puntos: conPuntos,
    intentos: (datos.intentos ?? []).map((i) => (conPuntos ? i : { ...i, ...(i.analisis_fases ? { analisis_fases: sinGeometriaEnFases(i.analisis_fases) } : {}) })), correcciones: sinGeometria(datos.correcciones), mediciones: sinGeometria(datos.mediciones),
    ...(conPuntos ? { puntos: (datos.puntos ?? []).map(sinSilueta) } : {}),
  };
}

// ---- Revisión ----

const falla = (ruta, espera) => { throw new ErrorImportacion(`El archivo no es válido: "${ruta}" debe ser ${espera}.`); };

const texto = (max = 200, min = 0) => (v, r) => (typeof v === 'string' && v.length <= max && v.trim().length >= min ? v : falla(r, 'un texto'));
const numero = (min = -1e6, max = 1e6) => (v, r) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : falla(r, `un número entre ${min} y ${max}`));
const entero = (min, max) => (v, r) => (Number.isInteger(v) && v >= min && v <= max ? v : falla(r, `un entero entre ${min} y ${max}`));
const opcion = (...valores) => (v, r) => (valores.includes(v) ? v : falla(r, `una de estas opciones: ${valores.join(', ')}`));
const nulo = (revisar) => (v, r) => (v === null || v === undefined ? null : revisar(v, r));
const patron = (re, espera) => (v, r) => (typeof v === 'string' && re.test(v) ? v : falla(r, espera));
const si = (v) => v === true;
const id = patron(/^[A-Za-z0-9-]{8,64}$/, 'un identificador');
const clave = patron(/^[a-z][a-z0-9_]{0,59}$/, 'un nombre en minúsculas');
const instante = (v, r) => (typeof v === 'string' && v.length <= 30 && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v)) ? v : falla(r, 'una fecha con hora'));
const objeto = (campos) => (v, r) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) falla(r, 'un objeto');
  const limpio = {};
  for (const [k, revisar] of Object.entries(campos)) limpio[k] = revisar(Object.hasOwn(v, k) ? v[k] : undefined, `${r}.${k}`);
  return limpio;
};
const arreglo = (revisar, max = 100000) => (v, r) => {
  if (!Array.isArray(v) || v.length > max) falla(r, 'una lista');
  return v.map((x, i) => revisar(x, `${r}[${i}]`));
};
const rango = (v, r) => {
  if (!Array.isArray(v) || v.length !== 2) falla(r, 'un rango de dos valores');
  const [a, b] = v.map((x, i) => nulo(numero())(x, `${r}[${i}]`));
  if (a !== null && b !== null && a > b) falla(r, 'un rango ordenado');
  return [a, b];
};
const tiempo = numero(0, 36000);
const indice = entero(0, 1e7);
const fraccion = numero(0, 1);
const coordenada = numero(-10, 10);
const momento = objeto({ segundo: tiempo, cuadro: nulo(indice) });
const geometria = (v, r) => {
  const g = objeto({
    tipo: clave,
    puntos: arreglo(objeto({ indice: nulo(entero(0, 63)), nombre: texto(40, 1), x: coordenada, y: coordenada }), 64),
    segmentos: arreglo((s, rs) => { const par = arreglo(entero(0, 63), 2)(s, rs); return par.length === 2 ? par : falla(rs, 'un par de puntos'); }, 64),
  })(v, r);
  if (g.segmentos.flat().some((i) => i >= g.puntos.length) || (g.tipo === 'angulo' && g.puntos.length !== 3)) falla(r, 'una geometría completa');
  return g;
};
const textosFicha = { que: nulo(texto(1000)), como: nulo(texto(1000)), por_que: nulo(texto(1000)), ejercicio_correctivo: nulo(texto(2000)) };

const respaldo = objeto({ tipo: opcion('fuente', 'criterio_entrenador'), referencia: nulo(texto(2000)) });
const estadoFase = opcion('bien', 'a_mejorar', 'sin_dato', 'sin_criterio', 'no_aplica');
const criterioFase = objeto({
  criterio_id: clave, nombre: nulo(texto(200)), peso: nulo(opcion('principal', 'secundario')), estado: estadoFase, valor: nulo(numero()), unidad: nulo(texto(120)),
  objetivo: nulo(rango), tolerancia: nulo(numero(0)), confianza: nulo(fraccion), momento: nulo(momento), geometria: nulo(geometria), orientativo: (v) => v !== false, estimado: si,
  // Solo cuando es true: no se juzga por el ejercicio (no por el video).
  no_es_video: (v) => (v === true ? true : undefined),
  confianza_detalle: nulo(objeto({ factores: arreglo(objeto({ id: clave, valor: fraccion }), 10), tope: nulo(objeto({ id: clave, valor: fraccion })) })),
  textos: nulo(objeto({ ...textosFicha, si_sale_bien: nulo(texto(1000)) })), motivo_sin_dato: nulo(texto(1000)), respaldo: nulo(respaldo), prioridad: nulo(entero(0, 1000)),
});
const analisisFases = arreglo(objeto({
  fase: clave, inicio: nulo(tiempo), fin: nulo(tiempo), estado: estadoFase, orientativo: (v) => v !== false, estimado: si,
  dimensiones: arreglo(objeto({ dimension: opcion('angulos', 'fuerza', 'motricidad'), estado: estadoFase, estimado: si, criterios: arreglo(criterioFase, 50), motivo_sin_dato: nulo(texto(1000)) }), 3),
}), 20);
const mano = objeto({ lado: nulo(opcion('derecha', 'izquierda')), confianza: nulo(fraccion), estimado: si, puntos: (v, r) => { const p = arreglo(objeto({ x: coordenada, y: coordenada }), 21)(v, r); return p.length === 21 ? p : falla(r, 'una mano completa'); } });
const dato = objeto({
  id: clave, nombre: texto(200), unidad: nulo(texto(60)), aclaracion: nulo(texto(1000)), valor: nulo(numero()), momento: nulo(momento), estimado: si,
  valores: nulo(arreglo(objeto({ rama: nulo(clave), pelota: nulo(entero(0, 10)), valor: nulo(numero()) }), 4)),
});
const aro = objeto({ x: coordenada, y: coordenada, ancho: numero(0, 10), alto: numero(0, 10), confianza: nulo(fraccion), estimado: si });
const avisos = arreglo(objeto({ codigo: clave, mensaje: texto(1000) }), 50);

const ESQUEMAS = {
  intentos: objeto({
    id, fecha: instante, ejercicio: nulo(opcion('tiro_libre', 'bandeja', 'defensa')), grupo_edad: clave, grupo_edad_original: nulo(clave), apodo: nulo(texto(40)), es_referencia: si, etiqueta: nulo(texto(40)), mano: nulo(opcion('derecha', 'izquierda')),
    version_motor: nulo(texto(80)), version_criterios: nulo(texto(80)), duracion: nulo(tiempo),
    liberacion: nulo(objeto({ segundo: tiempo, cuadro: nulo(indice), metodo: nulo(clave), confianza: nulo(fraccion), estimado: si })),
    fases: nulo(arreglo(objeto({ fase: clave, inicio: nulo(tiempo), fin: nulo(tiempo), inicio_cuadro: nulo(indice), fin_cuadro: nulo(indice) }), 20)),
    no_medidos: nulo(arreglo(objeto({ criterio_id: clave, codigo: opcion('video', 'sin_criterio'), motivo: nulo(texto(1000)) }), 100)),
    avisos: nulo(avisos), analisis_fases: nulo(analisisFases), aro: nulo(aro), a_corregir: nulo(arreglo(clave, 50)), datos_sin_juicio: nulo(arreglo(dato, 50)),
  }),
  correcciones: objeto({
    intento_id: id, ejercicio: clave, fase: nulo(clave), criterio_id: clave, grupo_edad: nulo(clave),
    estado: opcion('corregir', 'correcto', 'no_evaluable'), codigo_no_evaluable: nulo(opcion('video', 'sin_criterio')), motivo_no_evaluable: nulo(texto(1000)),
    medicion: nulo(objeto({ valor: nulo(numero()), unidad: nulo(texto(60)), objetivo: nulo(rango), confianza: nulo(fraccion) })),
    momento: nulo(momento), geometria: nulo(geometria), ...textosFicha, prioridad: nulo(entero(0, 1000)),
    respaldo: nulo(respaldo),
  }),
  mediciones: objeto({
    intento_id: id, criterio_id: clave, grupo_edad: clave, version_criterio: nulo(texto(80)), fase: nulo(clave),
    estimado: si, valor: numero(), margen_error: nulo(numero(0)), unidad: texto(60), confianza: nulo(fraccion),
    objetivo_propuesto: nulo(rango), tolerancia_propuesta: nulo(numero(0)), momento: nulo(momento), geometria: nulo(geometria),
    prioridad: nulo(entero(0, 1000)), estado_propuesto: opcion('corregir', 'correcto', 'dentro_del_margen'), ...textosFicha,
  }),
  puntos: objeto({
    intento_id: id, version_motor: nulo(texto(80)), duracion: tiempo, ancho: numero(1, 20000), alto: numero(1, 20000),
    fps_estimado: nulo(numero(0, 1000)), mano: nulo(opcion('derecha', 'izquierda')), mano_confianza: nulo(fraccion), avisos: nulo(avisos),
    lectura: nulo(objeto({ cuadros: nulo(indice), repetidos_descartados: nulo(indice), tiempos_aproximados: nulo(indice), huecos: nulo(indice) })),
    aro: nulo(aro),
    cuadros: arreglo(objeto({
      cuadro: indice, segundo: tiempo,
      puntos: nulo(arreglo(objeto({ x: coordenada, y: coordenada, visibilidad: fraccion }), 33)),
      pelota: nulo(objeto({ x: coordenada, y: coordenada, radio: numero(0, 10), confianza: fraccion, estimado: si })),
      mirada: nulo(objeto({ x: coordenada, y: coordenada, dx: numero(-1.01, 1.01), dy: numero(-1.01, 1.01), confianza: nulo(fraccion), estimado: si })),
      aro: nulo(aro),
      manos: (v, r) => arreglo(mano, 4)(v ?? [], r),
    }), 100000),
  }),
};
const CLAVE_DE = { intentos: (f) => f.id, puntos: (f) => f.intento_id, correcciones: (f) => `${f.intento_id}/${f.criterio_id}`, mediciones: (f) => `${f.intento_id}/${f.criterio_id}` };

// Devuelve datos limpios o lanza ErrorImportacion. No modifica nada.
export function revisarImportacion(contenido, { demo = false } = {}) {
  let crudo;
  try { crudo = JSON.parse(contenido); } catch { throw new ErrorImportacion('El archivo no se puede leer. Elegí uno exportado desde GrowB.'); }
  if (crudo?.formato !== FORMATO) throw new ErrorImportacion('Este archivo no es una exportación de GrowB.');
  if (crudo.version_formato !== VERSION_FORMATO) throw new ErrorImportacion('El archivo es de otra versión de GrowB y no se puede importar.');
  if (crudo.ficticio && !demo) throw new ErrorImportacion('Este archivo tiene datos ficticios de la demostración. No se mezcla con datos reales.');
  if (!crudo.ficticio && demo) throw new ErrorImportacion('Este archivo tiene datos reales. Salí de la demostración para importarlo.');
  const datos = {};
  for (const c of COLECCIONES) {
    datos[c] = c === 'puntos' && crudo[c] === undefined ? [] : arreglo(ESQUEMAS[c])(crudo[c], c);
    if (new Set(datos[c].map(CLAVE_DE[c])).size !== datos[c].length) throw new ErrorImportacion(`El archivo no es válido: hay elementos repetidos en "${c}".`);
  }
  const intentos = new Set(datos.intentos.map((i) => i.id));
  if (COLECCIONES.slice(1).some((c) => datos[c].some((f) => !intentos.has(f.intento_id)))) throw new ErrorImportacion('El archivo está incompleto: hay datos sin su análisis.');
  for (const p of datos.puntos) {
    if (p.cuadros.some((c, i) => (i > 0 && c.segundo <= p.cuadros[i - 1].segundo) || (c.puntos && c.puntos.length !== 33))) throw new ErrorImportacion('El archivo no es válido: los puntos del cuerpo están incompletos.');
  }
  return datos;
}

// Lo que ya estaba en este navegador no se toca ni se duplica.
export function planificarImportacion(datos, existentes) {
  const plan = { intentos: datos.intentos.filter((i) => !existentes.has(i.id)) };
  const nuevos = new Set(plan.intentos.map((i) => i.id));
  for (const c of COLECCIONES.slice(1)) plan[c] = datos[c].filter((f) => nuevos.has(f.intento_id));
  return { plan, repetidos: datos.intentos.length - plan.intentos.length };
}
