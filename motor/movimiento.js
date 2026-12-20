// Pelota en el aire por movimiento: una mancha chica y redonda que se mueve por encima de las cabezas, donde casi nada más
// se mueve. Sirve cuando el detector no la ve (chica, movida, contra una pared o el tablero). Función pura.
// Diferencia de tres cuadros con la cámara descontada: lo que cambió respecto de los dos cuadros anteriores está en el actual.
// No se filtra por color: bajo la luz de un gimnasio la pelota se ve gris oscura, no naranja.

export const MOVIMIENTO = {
  ancho: 288, // píxeles de la copia chica en que se busca
  corrimiento: 10, // píxeles: lo más que se corre la cámara entre dos cuadros leídos
  umbral: 22, // diferencia de gris mínima en las dos comparaciones
  borde: 12,
  forma: 1.8, // ancho / alto máximo de la mancha
  lleno: 0.35, // parte de la caja cubierta por la mancha
  tamano: [0.2, 1.1], // diámetro de la mancha / tronco típico del cuadro (la pelota mide cerca de 0,5 T) [heurística]
  maximo: 4, // manchas por cuadro: con más, es ruido (gente moviéndose, luces)
  confianza: 0.3, // la que se le da a una mancha: menos que una detección clara, más que no ver nada [heurística]
};

// Gris de una imagen RGBA.
export function aGris(datos, ancho, alto) {
  const g = new Float32Array(ancho * alto);
  for (let i = 0; i < g.length; i += 1) g[i] = 0.3 * datos[4 * i] + 0.59 * datos[4 * i + 1] + 0.11 * datos[4 * i + 2];
  return g;
}

// El (dx, dy) que mejor superpone b sobre a: b[y + dy][x + dx] ≈ a[y][x]. De lo grueso a lo fino: primero en una copia
// cuatro veces más chica (todo el rango), después ±2 píxeles alrededor en la imagen entera.
export function corrimientoGris(a, b, ancho, alto, R = MOVIMIENTO.corrimiento) {
  const F = 4, w = Math.floor(ancho / F), h = Math.floor(alto / F);
  const chica = (g) => {
    const c = new Float32Array(w * h);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      let s = 0;
      for (let v = 0; v < F; v += 1) for (let u = 0; u < F; u += 1) s += g[(y * F + v) * ancho + x * F + u];
      c[y * w + x] = s / (F * F);
    }
    return c;
  };
  const buscar = (A, B, W, H, cx, cy, r, paso, margen) => {
    let m = { s: Infinity, dx: cx, dy: cy };
    for (let dy = cy - r; dy <= cy + r; dy += 1) for (let dx = cx - r; dx <= cx + r; dx += 1) {
      let s = 0, n = 0;
      for (let y = margen; y < H - margen; y += paso) for (let x = margen; x < W - margen; x += paso) { s += Math.abs(A[y * W + x] - B[(y + dy) * W + x + dx]); n += 1; }
      s /= n;
      if (s < m.s) m = { s, dx, dy };
    }
    return m;
  };
  const rc = Math.ceil(R / F);
  const g = buscar(chica(a), chica(b), w, h, 0, 0, rc, 1, rc);
  const cx = Math.max(-R, Math.min(R, g.dx * F)), cy = Math.max(-R, Math.min(R, g.dy * F));
  return buscar(a, b, ancho, alto, cx, cy, 2, 3, R + 2);
}

// actual, previo, anterior: grises del mismo tamaño (ancho × alto), del cuadro actual y los dos leídos antes.
// excluir: cajas {x1, y1, x2, y2} en píxeles (las personas). tope: fila por encima de la cual se busca (las cabezas).
// tronco: tronco típico en píxeles. → [{x, y, radio, confianza}] de 0 a 1 respecto del ancho (x, radio) y del alto (y).
export function pelotasEnMovimiento(entrada) {
  return movimientoDeCuadro(entrada).manchas;
}

// Lo mismo, con el corrimiento de la cámara respecto del cuadro anterior ({dx, dy} de 0 a 1, o null si no se pudo medir).
export function movimientoDeCuadro({ actual, previo, anterior, ancho, alto, excluir = [], tope = alto, tronco }) {
  const camara = actual && previo ? corrimientoGris(actual, previo, ancho, alto) : null;
  const cam = camara ? { dx: camara.dx / ancho, dy: camara.dy / alto } : null;
  if (!actual || !previo || !anterior || !(tronco > 0)) return { manchas: [], camara: cam };
  const c1 = camara, c2 = corrimientoGris(actual, anterior, ancho, alto);
  const R = MOVIMIENTO.borde, hasta = Math.min(alto - R, Math.round(tope));
  const mov = new Uint8Array(ancho * alto);
  for (let y = R; y < hasta; y += 1) for (let x = R; x < ancho - R; x += 1) {
    const i = y * ancho + x;
    const d1 = Math.abs(actual[i] - previo[(y + c1.dy) * ancho + x + c1.dx]);
    if (d1 <= MOVIMIENTO.umbral) continue;
    const d2 = Math.abs(actual[i] - anterior[(y + c2.dy) * ancho + x + c2.dx]);
    if (d2 > MOVIMIENTO.umbral) mov[i] = 1;
  }
  for (const e of excluir) for (let y = Math.max(0, Math.floor(e.y1)); y <= Math.min(alto - 1, Math.ceil(e.y2)); y += 1) mov.fill(0, y * ancho + Math.max(0, Math.floor(e.x1)), y * ancho + Math.min(ancho, Math.ceil(e.x2) + 1));
  const visto = new Uint8Array(ancho * alto), manchas = [];
  const [dmin, dmax] = MOVIMIENTO.tamano.map((f) => f * tronco);
  for (let i0 = 0; i0 < mov.length; i0 += 1) {
    if (!mov[i0] || visto[i0]) continue;
    const pila = [i0]; visto[i0] = 1;
    let n = 0, x1 = ancho, x2 = 0, y1 = alto, y2 = 0;
    while (pila.length) {
      const i = pila.pop(), x = i % ancho, y = (i - x) / ancho;
      n += 1; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
      for (const j of [i - 1, i + 1, i - ancho, i + ancho]) if (j >= 0 && j < mov.length && mov[j] && !visto[j]) { visto[j] = 1; pila.push(j); }
    }
    const w = x2 - x1 + 1, h = y2 - y1 + 1;
    if (w < dmin || h < dmin || w > dmax || h > dmax || Math.max(w / h, h / w) > MOVIMIENTO.forma || n / (w * h) < MOVIMIENTO.lleno) continue;
    manchas.push({ x: (x1 + x2 + 1) / 2 / ancho, y: (y1 + y2 + 1) / 2 / alto, radio: (w + h) / 4 / ancho, confianza: MOVIMIENTO.confianza });
  }
  return { manchas: manchas.length > MOVIMIENTO.maximo ? [] : manchas, camara: cam };
}
