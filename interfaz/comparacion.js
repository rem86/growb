// Comparar dos tiros (RF-29). Funciones puras: ni puntajes, ni "mejor" o "peor".
import { criteriosDe, fasesDe } from './logica.js';

const igualar = (t) => (t ?? '').trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ');

// a: tiro de un jugador. b: otro tiro suyo, o una referencia (RF-48).
// → {puede, motivo, referencia, sinApodo}
export function puedenCompararse(a, b) {
  const no = (motivo) => ({ puede: false, motivo, referencia: false, sinApodo: false });
  if (a.id === b.id) return no('Elegiste dos veces el mismo tiro.');
  if ((a.ejercicio ?? 'tiro_libre') !== (b.ejercicio ?? 'tiro_libre')) return no('Son ejercicios distintos: un tiro libre y una bandeja no se comparan.');
  if (a.es_referencia) return no('Una referencia va siempre en segundo lugar. Empezá por el tiro de un jugador.');
  if (b.es_referencia) return { puede: true, motivo: null, referencia: true, sinApodo: false };
  if (a.grupo_edad !== b.grupo_edad) return no('Los dos tiros son de categorías distintas: cada una se mira con sus propios criterios.');
  const [x, y] = [igualar(a.apodo), igualar(b.apodo)];
  if (x && y && x !== y) return no('Los apodos son distintos. Solo se comparan tiros del mismo jugador.');
  return { puede: true, motivo: null, referencia: false, sinApodo: !x || !y };
}

const CERTEZA_BAJA = 50;
const medido = (c) => typeof c?.valor === 'number';
const floja = (c) => Boolean(c.estimado) || (typeof c.confianza === 'number' && Math.round(c.confianza * 100) < CERTEZA_BAJA);
// Con la misma precisión que se muestra: la resta tiene que dar a la vista.
const visible = (v, unidad) => (unidad === 'grados' ? Math.round(v) : Math.round(v * 100) / 100);

// → [{fase, filas: [{criterio_id, nombre, unidad, a, b, diferencia: b - a | null, dudosa}]}]
export function comparar(a, b) {
  const [fa, fb] = [fasesDe(a), fasesDe(b)];
  return fa.map((f) => {
    const [ca, cb] = [criteriosDe([f]), criteriosDe(fb.filter((x) => x.fase === f.fase))];
    const ids = [...new Set([...ca, ...cb].map((c) => c.criterio_id))];
    return { fase: f.fase, filas: ids.map((criterio_id) => {
      const [x, y] = [ca, cb].map((l) => l.find((c) => c.criterio_id === criterio_id) ?? null);
      const unidad = x?.unidad ?? y?.unidad ?? null;
      const comparable = medido(x) && medido(y) && x.unidad === y.unidad;
      const resta = comparable ? visible(visible(y.valor, unidad) - visible(x.valor, unidad), unidad) : null;
      return { criterio_id, nombre: x?.nombre ?? y?.nombre ?? null, unidad, a: x, b: y, diferencia: resta, dudosa: comparable && (floja(x) || floja(y)) };
    }) };
  });
}

// ---- Los dos videos, en la misma parte del tiro ----
const ubicada = (f) => typeof f?.inicio === 'number' && typeof f.fin === 'number' && f.fin > f.inicio;

// Fases que se ubicaron en los dos videos: [{fase, a: [inicio, fin], b: [inicio, fin]}]
export const tramosComunes = (a, b) => fasesDe(a).map((f) => [f, fasesDe(b).find((x) => x.fase === f.fase)])
  .filter(([x, y]) => ubicada(x) && ubicada(y)).map(([x, y]) => ({ fase: x.fase, a: [x.inicio, x.fin], b: [y.inicio, y.fin] }));

// Instante de B que corresponde al mismo avance dentro de la misma fase. Entre fases comunes, queda en el borde.
export function instanteEnB(comunes, t) {
  const c = comunes.findLast((x) => x.a[0] <= t + 1e-6) ?? comunes[0];
  const avance = Math.min(1, Math.max(0, (t - c.a[0]) / (c.a[1] - c.a[0])));
  return c.b[0] + avance * (c.b[1] - c.b[0]);
}
