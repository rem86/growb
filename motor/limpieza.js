// Puntos crudos → puntos limpios, una sola vez y para todo el cuerpo (RF-36).
// Lo que sale de acá es lo que se dibuja, se mide y se guarda.
import { HUECO_MAXIMO, PUNTOS, VENTANA_SUAVIZADO, VISIBILIDAD_MINIMA } from './constantes.js';
import { acotar, angulo, distancia, mediana } from './geometria.js';

export const dentro = (p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
export const visto = (p) => Boolean(p) && p.visibilidad >= VISIBILIDAD_MINIMA && dentro(p);

export function intervaloMediano(t) {
  return mediana(t.slice(1).map((x, i) => x - t[i])) ?? 0;
}

// Mediana del largo hombro-cadera, en píxeles, del lado que se vea.
export function largoDeTronco({ cuadros, ancho, alto }) {
  const largos = [];
  for (const { puntos } of cuadros) for (const l of Object.values(PUNTOS)) {
    const [h, c] = [puntos?.[l.hombro], puntos?.[l.cadera]];
    if (visto(h) && visto(c)) largos.push(Math.hypot((h.x - c.x) * ancho, (h.y - c.y) * alto));
  }
  return mediana(largos);
}

// Un punto que se va y vuelve en un solo cuadro es un error de detección, no un gesto.
export function quitarSaltos(p, t, escala) {
  return p.map((q, i) => {
    const [a, b] = [p[i - 1], p[i + 1]];
    if (!q || !a || !b || t[i + 1] - t[i - 1] > HUECO_MAXIMO) return q;
    const desvio = distancia(q, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    return desvio > 0.2 * escala && desvio > 2 * distancia(a, b) ? null : q;
  });
}

export function completarHuecos(p, t) {
  const salida = [...p];
  let previo = -1;
  for (let i = 0; i < p.length; i += 1) {
    if (!p[i]) continue;
    if (previo >= 0 && i - previo > 1 && t[i] - t[previo] <= HUECO_MAXIMO) {
      for (let j = previo + 1; j < i; j += 1) {
        const f = (t[j] - t[previo]) / (t[i] - t[previo]);
        salida[j] = { x: p[previo].x + f * (p[i].x - p[previo].x), y: p[previo].y + f * (p[i].y - p[previo].y), completado: true };
      }
    }
    previo = i;
  }
  return salida;
}

// Parábola por mínimos cuadrados, evaluada en u = 0. Usa los tiempos reales.
function ajustar(us, vs) {
  let [s1, s2, s3, s4, v0, v1, v2] = [0, 0, 0, 0, 0, 0, 0];
  const s0 = us.length;
  us.forEach((u, i) => {
    const v = vs[i];
    s1 += u; s2 += u * u; s3 += u ** 3; s4 += u ** 4; v0 += v; v1 += u * v; v2 += u * u * v;
  });
  const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s2 * s3) + s2 * (s1 * s3 - s2 * s2);
  if (Math.abs(det) < 1e-9) return null;
  return (v0 * (s2 * s4 - s3 * s3) - s1 * (v1 * s4 - s3 * v2) + s2 * (v1 * s3 - s2 * v2)) / det;
}

// Suavizado local de segundo grado: reduce el ruido sin aplanar los máximos y mínimos del gesto.
export function suavizar(p, t) {
  const media = Math.max(VENTANA_SUAVIZADO, 2 * intervaloMediano(t)) + 1e-6;
  return p.map((q, i) => {
    if (!q) return null;
    let [a, b] = [i, i];
    while (p[a - 1] && t[i] - t[a - 1] <= media && t[a] - t[a - 1] <= HUECO_MAXIMO) a -= 1;
    while (p[b + 1] && t[b + 1] - t[i] <= media && t[b + 1] - t[b] <= HUECO_MAXIMO) b += 1;
    if (b - a < 4) return q;
    const us = [];
    for (let j = a; j <= b; j += 1) us.push((t[j] - t[i]) / media);
    const x = ajustar(us, us.map((_, k) => p[a + k].x));
    const y = ajustar(us, us.map((_, k) => p[a + k].y));
    return x === null || y === null ? q : { ...q, x, y };
  });
}

// Devuelve los mismos cuadros con sus 33 puntos limpios. Un punto completado queda con la
// visibilidad mínima; uno descartado, con visibilidad 0. Así todo se entiende sin campos nuevos.
export function limpiarCuerpo({ cuadros, ancho, alto }) {
  const t = cuadros.map((c) => c.segundo);
  const tronco = largoDeTronco({ cuadros, ancho, alto });
  const limpios = Array.from({ length: 33 }, (_, n) => {
    const crudos = cuadros.map((c) => (visto(c.puntos?.[n]) ? { x: c.puntos[n].x * ancho, y: c.puntos[n].y * alto } : null));
    return suavizar(completarHuecos(tronco ? quitarSaltos(crudos, t, tronco) : crudos, t), t);
  });
  return cuadros.map((c, i) => {
    if (!c.puntos && !limpios.some((l) => l[i])) return { ...c, puntos: null };
    return { ...c, puntos: limpios.map((l, n) => {
      const crudo = c.puntos?.[n];
      const q = l[i];
      // El borde no se corre al suavizar: un punto visto sigue dentro del cuadro.
      if (q) return { x: acotar(q.x / ancho, 0, 1), y: acotar(q.y / alto, 0, 1), visibilidad: q.completado ? VISIBILIDAD_MINIMA : crudo.visibilidad };
      return crudo ? { x: crudo.x, y: crudo.y, visibilidad: visto(crudo) ? 0 : crudo.visibilidad } : { x: 0, y: 0, visibilidad: 0 };
    }) };
  });
}

const PISO_ESTIMABLE = 0.15; // visibilidad con la que el modelo supone un punto tapado [heurística]
const ESTIMACION_MAXIMA = 0.5; // s entre dos puntos vistos para estimar los del medio

// Vista en píxeles de los puntos ya limpios. No modifica ninguno.
// → {t, mano, lado, tronco, intervalo, punto(indice, i), estimado(indice, i), visibilidad(indice, i), fuera(indice, i), pelota(i), angulo, amplia}
// amplia: lo mismo, pero donde un punto no se ve usa su estimación (RF-45): primero entre lo visto antes y después;
// si no, la posición que el modelo supone por el resto del cuerpo.
export function prepararSeries(puntosVideo) {
  const { cuadros, ancho, alto, mano } = puntosVideo;
  const t = cuadros.map((c) => c.segundo);
  const lado = PUNTOS[mano];
  const directo = (n, i) => {
    const p = cuadros[i]?.puntos?.[n];
    return visto(p) ? { x: p.x * ancho, y: p.y * alto } : null;
  };
  const guardados = new Map();
  const estimar = (n, i) => {
    const clave = n * cuadros.length + i;
    if (guardados.has(clave)) return guardados.get(clave);
    let [a, b] = [i, i];
    while (a >= 0 && t[i] - t[a] <= ESTIMACION_MAXIMA && !directo(n, a)) a -= 1;
    while (b < t.length && t[b] - t[i] <= ESTIMACION_MAXIMA && !directo(n, b)) b += 1;
    const [p, q] = [directo(n, a), directo(n, b)];
    let punto = null;
    if (p && q && t[b] - t[a] <= ESTIMACION_MAXIMA) {
      const u = (t[i] - t[a]) / (t[b] - t[a]);
      punto = { x: p.x + u * (q.x - p.x), y: p.y + u * (q.y - p.y) };
    } else {
      const c = cuadros[i]?.puntos?.[n];
      if (c && c.visibilidad >= PISO_ESTIMABLE) punto = { x: c.x * ancho, y: c.y * alto };
    }
    guardados.set(clave, punto);
    return punto;
  };
  const armar = (punto) => {
    const serie = (a, b, c) => t.map((_, i) => {
      const [p, q, r] = [punto(a, i), punto(b, i), punto(c, i)];
      return p && q && r ? angulo(p, q, r) : null;
    });
    return {
      t, mano, lado, punto, tronco: largoDeTronco(puntosVideo), intervalo: intervaloMediano(t),
      pelota: (i) => {
        const p = cuadros[i]?.pelota;
        return p ? { x: p.x * ancho, y: p.y * alto, radio: p.radio * ancho, confianza: p.confianza, estimado: Boolean(p.estimado) } : null;
      },
      mano21: (i) => {
        const m = cuadros[i]?.manos?.find((x) => x.lado === mano);
        return m ? { estimado: Boolean(m.estimado), confianza: m.confianza, puntos: m.puntos.map((p) => ({ x: p.x * ancho, y: p.y * alto })) } : null;
      },
      // Un punto completado entre dos vistos tiene exactamente la visibilidad mínima.
      estimado: (n, i) => !directo(n, i) || cuadros[i].puntos[n].visibilidad <= VISIBILIDAD_MINIMA,
      visibilidad: (n, i) => cuadros[i].puntos?.[n]?.visibilidad ?? 0,
      fuera: (n, i) => Boolean(cuadros[i].puntos?.[n]) && !dentro(cuadros[i].puntos[n]),
      angulo: { codo: serie(lado.hombro, lado.codo, lado.muneca), rodilla: serie(lado.cadera, lado.rodilla, lado.tobillo) },
    };
  };
  const s = armar(directo);
  let amplia = null;
  Object.defineProperty(s, 'amplia', { get: () => { amplia ??= armar((n, i) => directo(n, i) ?? estimar(n, i)); return amplia; } });
  return s;
}

// ¿Hay valores en toda la ventana, sin huecos largos? Devuelve 'completa', 'empieza_tarde', 'termina_antes' o 'huecos'.
export function cobertura(valores, t, desde, hasta, intervalo) {
  const borde = 1.5 * intervalo + 1e-6;
  if (t[0] > desde + borde) return 'empieza_tarde';
  if (t[t.length - 1] < hasta - borde) return 'termina_antes';
  let previo = desde;
  let hay = false;
  for (let i = 0; i < t.length; i += 1) {
    if (t[i] < desde - 1e-6 || t[i] > hasta + 1e-6 || valores[i] === null) continue;
    if (t[i] - previo > (hay ? HUECO_MAXIMO : borde)) return 'huecos';
    previo = t[i];
    hay = true;
  }
  return hay && hasta - previo <= borde ? 'completa' : 'huecos';
}
