// Fases de la ficha (tiro_libre.md, sección 3), a partir de la salida de la pelota.
import { BUSQUEDA_FLEXION, DURACION_LIBERACION, FLEXION_CLARA, PUNTOS, VENTANA_PREVIA } from './constantes.js';
import { distancia } from './geometria.js';
import { cobertura } from './limpieza.js';

const EPS = 1e-6;

// Último bote antes de la salida: la pelota baja claramente de la rodilla [heurística]. → cuadro o null
export function ultimoBote(s, salida) {
  let bajo = null;
  for (let i = salida; i >= 0 && s.t[i] >= s.t[salida] - BUSQUEDA_FLEXION - EPS; i -= 1) {
    const [p, r, o] = [s.pelota(i), s.punto(s.lado.rodilla, i), s.punto(s.lado.tobillo, i)];
    const enElPiso = p && r && o && p.y > r.y + 0.25 * (o.y - r.y);
    if (enElPiso && (bajo === null || p.y > s.pelota(bajo).y)) bajo = i;
    if (!enElPiso && bajo !== null) break;
  }
  return bajo;
}

// Última flexión antes de la salida (ficha, sección 3): baja y vuelve a subir al menos 8°, hasta 2 s antes,
// y las piernas se estiran dentro del último segundo. Si ninguna cumple, el menor ángulo del último segundo.
// Una flexión anterior al último bote es parte del bote y no cuenta.
// → {indice, clara} o {problema}
export function buscarFlexion(angulos, t, salida, intervalo, bote = null) {
  const limite = t[salida] - VENTANA_PREVIA - EPS;
  const primero = bote ?? 0;
  let maximo = -Infinity;
  let minimo = null;
  let clara = null;
  for (let i = salida; i >= primero && t[i] >= t[salida] - BUSQUEDA_FLEXION - EPS; i -= 1) {
    const a = angulos[i];
    if (a === null) { if (minimo !== null && t[minimo] - t[i] > 2 * intervalo) break; continue; }
    if (minimo === null) {
      if (t[i] < limite) break;
      maximo = Math.max(maximo, a);
      if (maximo - a >= FLEXION_CLARA) minimo = i;
    } else if (a < angulos[minimo]) {
      minimo = i;
    } else if (a - angulos[minimo] >= FLEXION_CLARA) { clara = minimo; break; }
  }
  // Entre la flexión y la salida no puede faltar la pierna: podría haber otra flexión.
  if (clara !== null) {
    return cobertura(angulos, t, t[clara], t[salida], intervalo) === 'completa' ? { indice: clara, clara: true } : { problema: 'huecos' };
  }
  let desde = limite;
  if (bote !== null) {
    // Después del bote todavía se está enderezando: se mide desde que termina de hacerlo.
    minimo = null;
    const alto = Math.max(...angulos.slice(bote, salida).filter((a) => a !== null));
    const derecho = angulos.findIndex((a, i) => i >= bote && a !== null && a >= alto - 3);
    if (derecho >= 0 && derecho < salida) desde = Math.max(desde, t[derecho]);
  }
  const c = cobertura(angulos, t, desde, t[salida], intervalo);
  if (c !== 'completa') return { problema: c };
  if (minimo !== null) return { indice: minimo, clara: true };
  let menor = null;
  let mayor = -Infinity;
  for (let i = salida - 1; i >= 0 && t[i] >= desde - EPS; i -= 1) {
    if (angulos[i] === null) continue;
    if (menor === null || angulos[i] < angulos[menor]) menor = i;
    mayor = Math.max(mayor, angulos[i]);
  }
  if (menor === null) return { problema: 'huecos' };
  // Todavía se está agachando cuando sale la pelota: no es la carga de un tiro.
  if (menor === salida - 1 && mayor - angulos[menor] >= FLEXION_CLARA) return { problema: 'sin_fase' };
  return { indice: menor, clara: false };
}

// Entre una flexión clara y la salida, ¿hubo un rato sin ver la pelota en el que pudo botar?
export function botePosible(s, { indice, clara }, salida) {
  if (!clara) return false;
  let visto = s.t[indice];
  for (let i = indice; i <= salida; i += 1) if (s.pelota(i)) {
    if (s.t[i] - visto > 0.2) return true;
    visto = s.t[i];
  }
  return s.t[salida] - visto > 0.2;
}

function inicioDeCarga(angulos, t, k) {
  let mayor = k;
  for (let i = k; i >= 0 && angulos[i] !== null && t[k] - t[i] <= BUSQUEDA_FLEXION; i -= 1) {
    if (angulos[i] > angulos[mayor]) mayor = i;
    else if (angulos[i] < angulos[mayor] - FLEXION_CLARA / 2) break;
  }
  const amplitud = angulos[mayor] - angulos[k];
  const umbral = angulos[mayor] - Math.max(2, 0.1 * amplitud);
  let i = k;
  while (i > mayor && angulos[i - 1] < umbral) i -= 1;
  return i;
}

// Quieto: cadera y tobillos se mueven menos de 0,05 largos de tronco durante 0,3 s [heurística].
function finDeSeguimiento(s, desde) {
  const puntos = [s.lado.cadera, PUNTOS.derecha.tobillo, PUNTOS.izquierda.tobillo];
  const ultimo = s.t.length - 1;
  if (!s.tronco) return { indice: ultimo, quieto: false };
  for (let i = desde; i <= ultimo; i += 1) {
    let quieto = s.t[ultimo] - s.t[i] >= 0.3;
    for (let j = i; quieto && j <= ultimo && s.t[j] - s.t[i] <= 0.3; j += 1) {
      quieto = puntos.every((p) => s.punto(p, i) && s.punto(p, j) && distancia(s.punto(p, i), s.punto(p, j)) < 0.05 * s.tronco);
    }
    if (quieto) return { indice: i, quieto: true };
  }
  return { indice: ultimo, quieto: false };
}

// Menor ángulo disponible antes de la salida, aunque falten cuadros. Sirve solo como estimación.
function flexionAproximada(angulos, t, salida) {
  let menor = null;
  for (let i = salida; i >= 0 && t[i] >= t[salida] - VENTANA_PREVIA - EPS; i -= 1) if (angulos[i] !== null && (menor === null || angulos[i] < angulos[menor])) menor = i;
  return menor;
}

// salida: cuadro en que la pelota deja la mano.
// flexion: {indice, clara, estimado} o {problema, indice: undefined}. fases: solo las que se pudieron ubicar.
export function detectarFases(s, salida) {
  let finLiberacion = salida;
  while (finLiberacion + 1 < s.t.length && s.t[finLiberacion + 1] <= s.t[salida] + DURACION_LIBERACION + EPS) finLiberacion += 1;
  let flexion = { ...buscarFlexion(s.angulo.rodilla, s.t, salida, s.intervalo, ultimoBote(s, salida)), estimado: false };
  let { rodilla } = s.angulo;
  if (flexion.indice === undefined && flexion.problema !== 'sin_fase') {
    rodilla = s.amplia.angulo.rodilla;
    const otra = buscarFlexion(rodilla, s.t, salida, s.intervalo, ultimoBote(s, salida));
    const indice = otra.indice ?? (otra.problema === 'sin_fase' ? null : flexionAproximada(rodilla, s.t, salida));
    if (indice !== null) flexion = { ...otra, indice, clara: Boolean(otra.clara), estimado: true, problema: flexion.problema };
  }
  const fases = [];
  const agregar = (fase, a, b) => {
    if (a <= b) fases.push({ fase, inicio: s.t[a], fin: s.t[b], inicio_cuadro: a, fin_cuadro: b });
  };
  if (flexion.indice !== undefined) {
    const k = flexion.indice;
    const inicio = inicioDeCarga(rodilla, s.t, k);
    const primero = rodilla.findIndex((a) => a !== null);
    agregar('preparacion', primero, inicio - 1);
    agregar('carga', inicio, k);
    agregar('elevacion', k + 1, salida - 1);
  }
  agregar('liberacion', salida, finLiberacion);
  const final = finDeSeguimiento(s, Math.min(finLiberacion + 1, s.t.length - 1));
  if (finLiberacion + 1 < s.t.length) agregar('seguimiento', finLiberacion + 1, final.indice);
  return { salida, finLiberacion, flexion, fases, quieto: final.quieto };
}

// Cuadro con el codo más doblado dentro del segundo previo a la salida. → {indice, estimado} | null
export function buscarCodoDoblado(s, salida) {
  const desde = s.t[salida] - VENTANA_PREVIA;
  const completa = cobertura(s.angulo.codo, s.t, desde, s.t[salida], s.intervalo) === 'completa';
  const codo = completa ? s.angulo.codo : s.amplia.angulo.codo;
  let menor = null;
  for (let i = salida - 1; i >= 0 && s.t[i] >= desde - EPS; i -= 1) if (codo[i] !== null && (menor === null || codo[i] < codo[menor])) menor = i;
  return menor === null ? null : { indice: menor, estimado: !completa };
}
