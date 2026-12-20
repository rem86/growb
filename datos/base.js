// Datos guardados en este navegador (IndexedDB). El video se guarda acá, solo en el dispositivo (D-25):
// nunca se exporta ni se envía.
import { COLECCIONES, planificarImportacion } from './intercambio.js';

// partidos (D-27): la lista de jugadas de cada partido; su video va en videos, con la misma clave.
const ALMACENES = { intentos: 'id', puntos: 'intento_id', correcciones: ['intento_id', 'criterio_id'], mediciones: ['intento_id', 'criterio_id'], ajustes: 'clave', videos: 'intento_id', partidos: 'id' };
const RESULTADO = ['correcciones', 'mediciones'];

let nombreBase = 'growb';
let conexion = null;

export function usarBase(nombre) { nombreBase = nombre; conexion = null; }

// crypto.randomUUID no existe fuera de https; getRandomValues sí.
export function nuevoId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function abrir() {
  conexion ??= new Promise((ok, mal) => {
    const p = indexedDB.open(nombreBase, 4);
    p.onupgradeneeded = (e) => {
      // La versión 1 guardaba jugadores y validaciones, que ya no existen: se borra entera.
      // De la 2 a la 3 solo se agrega el almacén de videos; de la 3 a la 4, el de partidos.
      if (e.oldVersion < 2) for (const viejo of [...p.result.objectStoreNames]) p.result.deleteObjectStore(viejo);
      for (const [nombre, keyPath] of Object.entries(ALMACENES)) if (!p.result.objectStoreNames.contains(nombre)) p.result.createObjectStore(nombre, { keyPath });
    };
    p.onsuccess = () => {
      p.result.onversionchange = () => { p.result.close(); conexion = null; };
      ok(p.result);
    };
    p.onerror = () => { conexion = null; mal(p.error); };
    p.onblocked = () => { conexion = null; mal(new Error('La base está en uso en otra pestaña')); };
  });
  return conexion;
}

const pedir = (p) => new Promise((ok, mal) => { p.onsuccess = () => ok(p.result); p.onerror = () => mal(p.error); });
const delIntento = (id) => IDBKeyRange.bound([id], [id, []]);

// Ejecuta todo en una transacción: se guarda completo o no se guarda nada.
async function transaccion(almacenes, modo, trabajo) {
  const db = await abrir();
  const tx = db.transaction(almacenes, modo);
  const fin = new Promise((ok, mal) => {
    tx.oncomplete = () => ok();
    tx.onabort = () => mal(tx.error ?? new Error('No se pudo guardar'));
  });
  fin.catch(() => {});
  let resultado;
  try { resultado = await trabajo((n) => tx.objectStore(n)); } catch (e) {
    try { tx.abort(); } catch { /* ya terminó */ }
    throw e;
  }
  await fin;
  return resultado;
}

// ---- Lectura ----

export const listarIntentos = () => transaccion(['intentos'], 'readonly', async (a) =>
  (await pedir(a('intentos').getAll())).sort((x, y) => y.fecha.localeCompare(x.fecha)));

// { intento, puntos, correcciones, mediciones } o null
export const obtenerIntento = (id) => transaccion(['intentos', 'puntos', ...RESULTADO], 'readonly', async (a) => {
  const intento = await pedir(a('intentos').get(id));
  if (!intento) return null;
  const [puntos, correcciones, mediciones] = await Promise.all([pedir(a('puntos').get(id)), ...RESULTADO.map((r) => pedir(a(r).getAll(delIntento(id))))]);
  return { intento, puntos: puntos ?? null, correcciones, mediciones };
});

export const leerTodo = ({ conPuntos = false } = {}) => {
  const nombres = COLECCIONES.filter((c) => c !== 'puntos' || conPuntos);
  return transaccion(nombres, 'readonly', async (a) => {
    const listas = await Promise.all(nombres.map((n) => pedir(a(n).getAll())));
    return Object.fromEntries(nombres.map((n, i) => [n, listas[i]]));
  });
};

// El video, como Blob sin el nombre del archivo (puede tener el nombre del jugador). null si no está.
export const leerVideo = (id) => transaccion(['videos'], 'readonly', async (a) => (await pedir(a('videos').get(id)))?.video ?? null);

export const leerAjuste = (clave) => transaccion(['ajustes'], 'readonly', async (a) => (await pedir(a('ajustes').get(clave)))?.valor ?? null);

// ---- Escritura ----

export const guardarAjuste = (clave, valor) => transaccion(['ajustes'], 'readwrite', (a) => pedir(a('ajustes').put({ clave, valor })));

// Guarda el análisis y reemplaza su evaluación anterior, si la había.
// Sin puntos, conserva los que ya estaban (cambio de categoría).
export const guardarIntento = ({ intento, puntos, correcciones, mediciones }, { soloEvaluacion = false } = {}) =>
  transaccion(['intentos', 'puntos', ...RESULTADO], 'readwrite', async (a) => {
    await Promise.all(RESULTADO.map((r) => pedir(a(r).delete(delIntento(intento.id)))));
    await Promise.all([
      pedir(a('intentos').put(intento)),
      !soloEvaluacion && puntos && pedir(a('puntos').put({ ...puntos, intento_id: intento.id })),
      ...correcciones.map((c) => pedir(a('correcciones').put({ ...c, intento_id: intento.id }))),
      ...mediciones.map((m) => pedir(a('mediciones').put({ ...m, intento_id: intento.id }))),
    ]);
  });

export const guardarVideo = (id, archivo) => transaccion(['videos'], 'readwrite', (a) =>
  pedir(a('videos').put({ intento_id: id, video: new Blob([archivo], { type: archivo.type || 'video/mp4' }) })));

export const guardarApodo = (id, apodo) => transaccion(['intentos'], 'readwrite', async (a) => {
  const intento = await pedir(a('intentos').get(id));
  if (intento) await pedir(a('intentos').put({ ...intento, apodo: apodo || null }));
});

// ---- Partidos (D-27) ----

export const listarPartidos = () => transaccion(['partidos'], 'readonly', async (a) =>
  (await pedir(a('partidos').getAll())).sort((x, y) => y.fecha.localeCompare(x.fecha)));
export const obtenerPartido = (id) => transaccion(['partidos'], 'readonly', (a) => pedir(a('partidos').get(id)));
export const guardarPartido = (partido) => transaccion(['partidos'], 'readwrite', (a) => pedir(a('partidos').put(partido)));
export const borrarPartido = (id) => transaccion(['partidos', 'videos'], 'readwrite', (a) => Promise.all([pedir(a('partidos').delete(id)), pedir(a('videos').delete(id))]));

// ---- Borrado ----

export const borrarIntento = (id) => transaccion(['intentos', 'puntos', 'videos', ...RESULTADO], 'readwrite', (a) =>
  Promise.all([pedir(a('intentos').delete(id)), pedir(a('puntos').delete(id)), pedir(a('videos').delete(id)), ...RESULTADO.map((r) => pedir(a(r).delete(delIntento(id))))]));

export const borrarTodo = () => transaccion(Object.keys(ALMACENES), 'readwrite', (a) => Promise.all(Object.keys(ALMACENES).map((n) => pedir(a(n).clear()))));

// ---- Importación ----

export const importar = (datos) => transaccion(COLECCIONES, 'readwrite', async (a) => {
  const { plan, repetidos } = planificarImportacion(datos, new Set(await pedir(a('intentos').getAllKeys())));
  await Promise.all(COLECCIONES.flatMap((c) => plan[c].map((f) => pedir(a(c).add(f)))));
  return { agregados: plan.intentos.length, repetidos };
});
