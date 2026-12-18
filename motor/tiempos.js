// Planifica qué instantes leer. Funciones puras.
import { INTERVALO_MINIMO } from './constantes.js';
import { mediana } from './geometria.js';

const CORTO = INTERVALO_MINIMO * 0.8; // tolera el redondeo de las marcas de tiempo

export function ordenarMarcas(marcas) {
  const salida = [];
  for (const t of [...marcas].sort((a, b) => a - b)) if (!salida.length || t - salida.at(-1) >= CORTO) salida.push(t);
  return salida;
}

export function intervaloDe(marcas) {
  const m = ordenarMarcas(marcas);
  return Math.max(mediana(m.slice(1).map((t, i) => t - m[i])) ?? INTERVALO_MINIMO, INTERVALO_MINIMO);
}

// Marcas vistas durante la reproducción → todos los instantes a buscar. Los huecos se completan con
// candidatos: si el hueco es real (frecuencia variable), el cuadro repetido se descarta al leer.
export function planificar(marcas, duracion, intervalo = intervaloDe(marcas)) {
  const conocidas = ordenarMarcas(marcas.filter((t) => t >= 0 && t < duracion));
  const plan = [];
  let previo = -intervalo;
  for (const t of [...conocidas, duracion]) {
    const n = Math.max(1, Math.round((t - previo) / intervalo));
    for (let k = 1; k < n; k += 1) {
      const c = previo + ((t - previo) * k) / n;
      if (c > -1e-9) plan.push(Math.max(0, c));
    }
    if (t < duracion) plan.push(t);
    previo = t;
  }
  return plan;
}

// Huecos que quedaron entre los cuadros leídos: se informan, no se ocultan.
export function contarHuecos(tiempos) {
  const intervalos = tiempos.slice(1).map((t, i) => t - tiempos[i]);
  const normal = mediana(intervalos);
  return intervalos.filter((d) => d > 1.5 * normal).length;
}
