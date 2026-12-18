// Lectura de criterios.json (copia de docs/ejercicios/tiro_libre_criterios.json), categorías y textos. Funciones puras.
import { ErrorGrowB } from './errores.js';
import { PUNTOS } from './constantes.js';

const ESTADOS = ['activo', 'propuesto', 'sin_criterio'];
const DIMENSIONES = ['angulos', 'fuerza', 'motricidad'];
const numero = (n) => typeof n === 'number' && Number.isFinite(n);

// Un criterio mal cargado detiene el motor: nunca se completa ni se supone un valor.
// medibles: los criterio_id que el motor sabe medir.
export function revisarCriterios(datos, medibles) {
  const falla = (que) => { throw new ErrorGrowB('criterios_invalidos', `Los criterios de evaluación tienen un problema: ${que}.`); };
  if (!datos?.version || !datos.ejercicio || !datos.grupos?.length || !datos.criterios?.length || !datos.fases?.length) falla('el archivo está incompleto');
  let anterior = -Infinity;
  for (const g of datos.grupos) {
    if (!Number.isInteger(g.edad_min) || g.edad_min <= anterior || !(g.edad_max === null || g.edad_max >= g.edad_min)) falla(`las edades de ${g.grupo_edad} faltan o se superponen`);
    anterior = g.edad_max ?? Infinity;
    if (!g.categorias_cab?.length || !g.que_cambia?.length || !numero(g.aro_m) || !Number.isInteger(g.max_correcciones)) falla(`faltan datos de ${g.grupo_edad}`);
    for (const p of [g.pelota?.femenina, g.pelota?.masculina]) if (!numero(datos.pelotas?.[p]?.diametro_m)) falla(`falta la pelota de ${g.grupo_edad}`);
  }
  if (!numero(datos.regla_tilde?.confianza_para_visto)) falla('falta la regla del tilde');
  const ids = datos.criterios.map((c) => c.criterio_id);
  if (new Set(ids).size !== ids.length) falla('hay criterios repetidos');
  for (const f of datos.fases) for (const id of f.criterios) if (datos.criterios.find((c) => c.criterio_id === id)?.fase !== f.id) falla(`${id} no coincide con la fase ${f.id}`);
  for (const c of datos.criterios) {
    if (medibles && !medibles.includes(c.criterio_id)) falla(`el motor no sabe medir ${c.criterio_id}`);
    if (!DIMENSIONES.includes(c.dimension) || !datos.fases.some((f) => f.id === c.fase && f.criterios.includes(c.criterio_id))) falla(`${c.criterio_id} no tiene fase o dimensión`);
    for (const { grupo_edad } of datos.grupos) {
      const g = c.grupos?.[grupo_edad];
      const donde = `${c.criterio_id} en ${grupo_edad}`;
      if (!g || !ESTADOS.includes(g.estado)) falla(`falta el estado de ${donde}`);
      if (g.estado === 'sin_criterio') continue;
      const [a, b] = Array.isArray(g.objetivo) && g.objetivo.length === 2 ? g.objetivo : falla(`falta el objetivo de ${donde}`);
      if ((a === null && b === null) || ![a, b].every((x) => x === null || numero(x)) || (a !== null && b !== null && a > b)) falla(`el objetivo de ${donde} no es un rango`);
      if (!numero(g.tolerancia) || g.tolerancia < 0 || !Number.isInteger(g.prioridad) || !['principal', 'secundario'].includes(g.peso)) falla(`falta la tolerancia, el peso o la prioridad de ${donde}`);
      const t = textosDe(c, grupo_edad);
      const completo = (x) => x?.que && x.como && x.por_que;
      if (!t?.bien || (a !== null && !completo(t.si_bajo)) || (b !== null && !completo(t.si_alto)) || !c.respaldo?.tipo) falla(`faltan textos de ${donde}`);
      // La ficha pide el error de medición para activar (RC-03).
      if (g.estado === 'activo' && !(numero(g.error_medicion) && g.error_medicion >= 0)) falla(`${donde} está activo sin error de medición`);
    }
  }
  return datos;
}

export const textosDe = (criterio, grupoEdad) => criterio.textos?.find((t) => t.grupos.includes(grupoEdad)) ?? null;

export function categoriasDe(datos, anio) {
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
    throw new ErrorGrowB('anio_invalido', 'No se pudo saber en qué año estamos. Revisá la fecha del dispositivo.');
  }
  return datos.grupos.map((g) => {
    const [ultimo, primero] = [anio - g.edad_min, g.edad_max === null ? null : anio - g.edad_max];
    return {
      grupo_edad: g.grupo_edad, nombre: g.nombre, categorias_cab: g.categorias_cab.map((c) => c.codigo ?? c.nombre),
      // Sin tope de edad, solo va el año más reciente: el resto lo dice el texto.
      anios: primero === null ? [ultimo] : Array.from({ length: ultimo - primero + 1 }, (_, i) => primero + i),
      anios_texto: primero === null ? `${ultimo} y antes` : `${primero} a ${ultimo}`,
      diferencias: [...g.que_cambia],
      pelota: g.pelota.texto, aro_m: g.aro_m, max_correcciones: g.max_correcciones,
    };
  });
}

export function grupoDe(datos, grupoEdad) {
  if (!grupoEdad) throw new ErrorGrowB('categoria_ausente', 'Elegí la categoría. Sin ese dato no se sabe qué criterios corresponden.');
  const g = datos.grupos.find((x) => x.grupo_edad === grupoEdad);
  if (!g) throw new ErrorGrowB('categoria_no_disponible', 'Esa categoría todavía no está disponible.');
  return g;
}

const DE_UN_LADO = { tobillo_derecho: 28, tobillo_izquierdo: 27 };
// Sin mano, la zona incluye los dos lados.
export function describir(datos, criterioId, mano) {
  const c = datos.criterios.find((x) => x.criterio_id === criterioId);
  if (!c) throw new ErrorGrowB('criterio_desconocido', 'Ese criterio no existe.');
  const lados = PUNTOS[mano] ? [mano] : ['derecha', 'izquierda'];
  const zona = lados.flatMap((l) => c.puntos.map((p) => DE_UN_LADO[p] ?? PUNTOS[l][p === 'nudillo_medio' ? 'indice' : p]));
  return { nombre: c.nombre, zona: [...new Set(zona.filter((n) => n !== undefined))] };
}
