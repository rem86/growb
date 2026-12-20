// Armado del resultado a partir de lo que entrega el motor. Funciones puras.

// Cada valor medido, propuesto o activo, en una sola forma y por prioridad.
// activo: la corrección es oficial. Si no, es orientativa (RF-31, CA-05).
export function criteriosMedidos({ mediciones = [], correcciones = [] }) {
  const oficiales = new Map(correcciones.map((c) => [c.criterio_id, c]));
  const items = mediciones.map((m) => {
    const c = oficiales.get(m.criterio_id);
    return { ...m, prioridad: m.prioridad ?? c?.prioridad ?? null, respaldo: c?.respaldo ?? null, activo: false };
  });
  const vistos = new Set(items.map((m) => m.criterio_id));
  for (const c of correcciones) {
    if (vistos.has(c.criterio_id) || typeof c.medicion?.valor !== 'number') continue;
    items.push({
      criterio_id: c.criterio_id, fase: c.fase, valor: c.medicion.valor, unidad: c.medicion.unidad, confianza: c.medicion.confianza, margen_error: null,
      objetivo_propuesto: c.medicion.objetivo, tolerancia_propuesta: null, momento: c.momento, geometria: c.geometria ?? null,
      que: c.que, como: c.como, por_que: c.por_que, ejercicio_correctivo: c.ejercicio_correctivo,
      estado_propuesto: c.estado, prioridad: c.prioridad, respaldo: c.respaldo, activo: true,
    });
  }
  return items.sort((a, b) => (a.prioridad ?? 99) - (b.prioridad ?? 99));
}

// ---- Fases con tilde (RF-41, RF-42) ----
// Categoría con la que se analizó, si después se cambió por otra. Si se volvió a la original, no hay nada que avisar.
export const categoriaOriginal = (intento) => (intento?.grupo_edad_original && intento.grupo_edad_original !== intento.grupo_edad ? intento.grupo_edad_original : null);

export const FASES = ['preparacion', 'carga', 'elevacion', 'liberacion', 'seguimiento'];
export const DIMENSIONES = ['angulos', 'fuerza', 'motricidad'];
const ESTADOS = ['bien', 'a_mejorar', 'sin_dato', 'sin_criterio', 'no_aplica'];
const SIN_MEDIR = 'Esta parte no se midió en este análisis.';
// Un estado que no se conoce nunca se muestra como logrado.
const estadoValido = (e) => (ESTADOS.includes(e) ? e : 'sin_dato');

// Las cinco fases, en orden y con sus tres dimensiones, aunque falte información.
// El estado lo decide el motor: acá no se calcula ningún tilde.
export function fasesDe({ intento, mediciones = [], correcciones = [] }) {
  const delMotor = Array.isArray(intento.analisis_fases) ? intento.analisis_fases : null;
  const origen = delMotor ?? fasesAnteriores({ intento, mediciones, correcciones });
  const respaldos = new Map(correcciones.map((c) => [c.criterio_id, c]));
  // Las fases las define la ficha de cada ejercicio: con las del motor alcanza. Sin ellas, son las del tiro libre.
  const nombres = intento.ejercicio && intento.ejercicio !== 'tiro_libre' && delMotor ? delMotor.map((f) => f.fase) : [...FASES, ...origen.map((f) => f.fase).filter((f) => !FASES.includes(f))];
  return nombres.map((fase) => {
    const f = origen.find((x) => x.fase === fase);
    const tiempos = (intento.fases ?? []).find((x) => x.fase === fase);
    return {
      fase, inicio: f?.inicio ?? tiempos?.inicio ?? null, fin: f?.fin ?? tiempos?.fin ?? null, estado: estadoValido(f?.estado), orientativo: f?.orientativo !== false, estimado: Boolean(f?.estimado),
      dimensiones: DIMENSIONES.map((dimension) => {
        const d = (f?.dimensiones ?? []).find((x) => x.dimension === dimension);
        const criterios = (d?.criterios ?? []).map((c) => ({
          ...c, fase, estimado: Boolean(c.estimado), estado: estadoValido(c.estado), textos: c.textos ?? {},
          respaldo: c.respaldo ?? respaldos.get(c.criterio_id)?.respaldo ?? null, prioridad: c.prioridad ?? respaldos.get(c.criterio_id)?.prioridad ?? null,
        }));
        return { dimension, estado: estadoValido(d?.estado), estimado: Boolean(d?.estimado), criterios, motivo: criterios.length ? null : d?.motivo_sin_dato ?? SIN_MEDIR };
      }),
    };
  });
}

// Análisis guardados antes de la versión 1.2, o un motor que todavía no entrega las fases.
// Faltan fuerza y motricidad: la fase puede quedar "para mejorar", nunca con tilde.
function fasesAnteriores({ intento, mediciones, correcciones }) {
  const PASO = { correcto: 'bien', corregir: 'a_mejorar', dentro_del_margen: 'sin_dato' };
  const criterios = criteriosMedidos({ mediciones, correcciones }).map((m) => ({
    criterio_id: m.criterio_id, fase: m.fase, peso: 'principal', estado: PASO[m.estado_propuesto], valor: m.valor, unidad: m.unidad, objetivo: m.objetivo_propuesto, tolerancia: m.tolerancia_propuesta,
    confianza: m.confianza, momento: m.momento, geometria: m.geometria ?? null, orientativo: !m.activo, respaldo: m.respaldo, prioridad: m.prioridad,
    textos: m.estado_propuesto === 'correcto' ? { si_sale_bien: m.que } : { que: m.que, como: m.como, por_que: m.por_que, ejercicio_correctivo: m.ejercicio_correctivo },
    motivo_sin_dato: m.estado_propuesto === 'dentro_del_margen' ? 'Quedó muy cerca del límite y la medición no alcanza para decidir.' : null,
  }));
  const medidos = new Set(criterios.map((c) => c.criterio_id));
  const faseDe = new Map(correcciones.map((c) => [c.criterio_id, c.fase]));
  const faltan = new Map(correcciones.filter((c) => c.estado === 'no_evaluable').map((c) => [c.criterio_id, { codigo: c.codigo_no_evaluable, motivo: c.motivo_no_evaluable }]));
  for (const n of intento.no_medidos ?? []) faltan.set(n.criterio_id, n);
  for (const [criterio_id, n] of faltan) {
    if (!medidos.has(criterio_id)) criterios.push({ criterio_id, fase: faseDe.get(criterio_id), peso: 'principal', estado: n.codigo === 'sin_criterio' ? 'sin_criterio' : 'sin_dato', valor: null, unidad: null, objetivo: null, momento: null, geometria: null, orientativo: true, textos: {}, motivo_sin_dato: n.motivo });
  }
  return FASES.map((fase) => {
    const propios = criterios.filter((c) => c.fase === fase);
    const hay = (e) => propios.some((c) => c.estado === e);
    const estado = ['a_mejorar', 'sin_dato', 'sin_criterio', 'bien'].find(hay) ?? 'sin_dato';
    return { fase, estado: estado === 'a_mejorar' ? estado : 'sin_dato', orientativo: propios.every((c) => c.orientativo), dimensiones: [{ dimension: 'angulos', estado, criterios: propios }] };
  });
}

export const criteriosDe = (fases) => fases.flatMap((f) => f.dimensiones.flatMap((d) => d.criterios));

// Lo que se marca en el gráfico: solo lo principal y medido, para no llenarlo.
export const marcasDe = (fases) => criteriosDe(fases).filter((c) => c.peso !== 'secundario' && typeof c.valor === 'number' && typeof c.momento?.segundo === 'number')
  .map((c) => ({ criterio_id: c.criterio_id, nombre: c.nombre, valor: c.valor, unidad: c.unidad, momento: c.momento, objetivo_propuesto: c.objetivo, estimado: c.estimado }));

// Pocas cosas por vez. El motor ya elige cuáles; si no las entrega, van por la prioridad de la ficha.
export const paraEmpezar = (fases, maximo = 1, elegidas = null) => (elegidas
  ? elegidas.map((id) => criteriosDe(fases).find((c) => c.criterio_id === id)).filter((c) => c?.estado === 'a_mejorar') : porPrioridad(fases)).slice(0, maximo);
const porPrioridad = (fases) => criteriosDe(fases).filter((c) => c.estado === 'a_mejorar' && typeof c.prioridad === 'number').sort((a, b) => a.prioridad - b.prioridad);

// Para no tapar al chico, al abrir se ven dos ángulos: rodilla y codo, si están.
export function visiblesAlAbrir(variables) {
  const elegidas = ['rodilla', 'codo'].map((n) => variables.find((v) => v.id.includes(n))?.id).filter(Boolean);
  return elegidas.length ? elegidas : variables.slice(0, 2).map((v) => v.id);
}

export function faseEn(fases, segundo) {
  return (fases ?? []).findLast((f) => typeof f.inicio === 'number' && f.inicio <= segundo + 0.002) ?? null;
}

// Filas para la tabla alternativa al gráfico: comienzo de cada fase y cada medición.
export function momentosClave(fases, items) {
  const filas = (fases ?? []).filter((f) => typeof f.inicio === 'number').map((f) => ({ segundo: f.inicio, fase: f.fase, criterio_id: null }));
  for (const i of items) if (typeof i.momento?.segundo === 'number') filas.push({ segundo: i.momento.segundo, fase: null, criterio_id: i.criterio_id });
  return filas.sort((a, b) => a.segundo - b.segundo);
}

// Tramos continuos de una curva: donde falta el dato, la línea se corta.
export function tramos(cuadros, id) {
  const salida = [];
  let actual = null;
  for (const c of cuadros) {
    const v = c.valores?.[id];
    if (typeof v !== 'number' || !Number.isFinite(v)) { actual = null; continue; }
    if (!actual) { actual = []; salida.push(actual); }
    actual.push([c.segundo, v]);
  }
  return salida;
}

export function escala(valores, unidad) {
  const hay = valores.filter((v) => typeof v === 'number' && Number.isFinite(v));
  let min = Math.min(...hay, 0);
  let max = Math.max(...hay, unidad === 'grados' ? 180 : 0);
  if (!hay.length) return { min: 0, max: unidad === 'grados' ? 180 : 1, marcas: unidad === 'grados' ? [0, 45, 90, 135, 180] : [0, 1] };
  if (min === max) max = 1; // Todo en cero: igual hace falta un eje.
  const bruto = (max - min) / 4;
  const orden = 10 ** Math.floor(Math.log10(bruto));
  const paso = unidad === 'grados' ? 45 : [1, 2, 2.5, 5, 10].map((n) => n * orden).find((n) => n >= bruto - 1e-9);
  min = Math.floor(min / paso + 1e-9) * paso;
  max = Math.ceil(max / paso - 1e-9) * paso;
  const marcas = [];
  for (let v = min; v <= max + paso / 1000; v += paso) marcas.push(Math.round(v * 1e6) / 1e6);
  return { min, max, marcas };
}

// ---- Confianza explicada (RF-46) ----
const FACTORES = ['visibilidad', 'camara', 'vistos', 'cuadros_por_segundo', 'salida'];
const deUno = (v) => typeof v === 'number' && v >= 0 && v <= 1;

// detalle: confianza_detalle del motor. null si falta o no se entiende: se muestra solo el nivel.
export function explicarConfianza(confianza, detalle) {
  const factores = FACTORES.map((id) => detalle?.factores?.find((f) => f.id === id));
  if (!deUno(confianza) || !factores.every((f) => deUno(f?.valor))) return null;
  const cien = (v) => Math.round(v * 100);
  const restan = factores.filter((f) => cien(f.valor) < 100);
  let acumulado = 1;
  const pasos = restan.map((f) => { acumulado *= f.valor; return cien(acumulado); });
  const tope = detalle.tope && deUno(detalle.tope.valor) ? detalle.tope : null;
  // El tope compite con los factores: cuenta la parte que deja del producto.
  const partes = [...restan.map((f) => [f.id, f.valor]), ...(tope && tope.valor < acumulado ? [['tope', tope.valor / acumulado]] : [])];
  const mayor = partes.length ? partes.reduce((a, b) => (b[1] < a[1] ? b : a))[0] : null;
  return { factores, pasos, producto: acumulado, cuenta: restan.length ? restan.map((f) => cien(f.valor)).join(' × ') : '100', tope, mayor };
}
