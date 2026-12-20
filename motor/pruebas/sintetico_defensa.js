// Defensa sintética de frente: parado 1 s, baja en 0,5 s, se queda en posición hasta los 3 s,
// se desliza a la derecha, cambia de dirección, vuelve, cambia y vuelve a ir (tres tramos), y termina en posición.
export function crearDefensa({ ancho = 1280, alto = 720, fps = 30, hombros = 100, bajada = 15, base = 1.6, minimo = 1.1, velocidad = 2, tramo = 1.4, cambio = 0.3, inclinacion = 0, lateral = 0, manosArriba = true, cruza = false, parado = 1 } = {}) {
  const tronco = 1.3 * hombros;
  const pie = 1.8 * tronco; // altura de la cadera de pie
  const piso = 0.92 * alto;
  const inicio = parado + 0.5 + 1.5; // arranca a moverse
  const fin = inicio + 3 * tramo + 2 * cambio;
  const duracion = fin + 1;
  const t = Array.from({ length: Math.floor(duracion * fps) }, (_, i) => i / fps);
  const paso = velocidad * hombros; // píxeles por segundo
  // Posición lateral: tramos con velocidad constante y cambios donde frena y vuelve (coseno).
  const xDe = (s) => {
    let x = 0.3 * ancho;
    const piezas = [[tramo, 1], [cambio, 0], [tramo, -1], [cambio, 0], [tramo, 1]];
    let r = s - inicio;
    if (r <= 0) return x;
    for (let k = 0; k < piezas.length && r > 0; k += 1) {
      const [d, sg] = piezas[k];
      const u = Math.min(r, d);
      if (sg) x += sg * paso * u;
      else { const prev = piezas[k - 1][1]; x += prev * paso * (d / Math.PI) * Math.sin(Math.PI * u / d); }
      r -= d;
    }
    return x;
  };
  const enMovimiento = (s) => s > inicio && s < fin;
  const bajo = (s) => (s < parado ? 0 : s < parado + 0.5 ? bajada * (s - parado) / 0.5 : bajada);
  const cuadros = t.map((s, k) => {
    const cx = xDe(s);
    const cy = piso - pie * (1 - bajo(s) / 100);
    const rad = Math.PI / 180;
    const tr = tronco * Math.cos((s > parado ? inclinacion * Math.min(1, (s - parado) / 0.5) : 0) * rad);
    const lat = (enMovimiento(s) ? lateral : 0) * rad;
    const hx = cx + tr * Math.sin(lat), hy = cy - tr * Math.cos(lat);
    // Ancho de los pies: abiertos de pie a la medida de los hombros; en posición, base; al moverse, oscila hasta el mínimo.
    let w = s < parado ? hombros : base * hombros;
    if (enMovimiento(s)) w = hombros * (minimo + (base - minimo) * (0.5 + 0.5 * Math.cos(2 * Math.PI * 2.5 * (s - inicio))));
    if (cruza && Math.abs(s - (inicio + 0.7)) < 0.15) w = -0.4 * hombros;
    const ti = { x: cx + w / 2, y: piso }, td = { x: cx - w / 2, y: piso };
    const ci = { x: cx + 0.35 * hombros, y: cy }, cd = { x: cx - 0.35 * hombros, y: cy };
    const ri = { x: (ci.x + ti.x) / 2, y: (cy + piso) / 2 }, rd = { x: (cd.x + td.x) / 2, y: (cy + piso) / 2 };
    const hi = { x: hx + hombros / 2, y: hy }, hd = { x: hx - hombros / 2, y: hy };
    const manoY = manosArriba && s > parado ? cy - 0.4 * tronco : cy + 0.3 * tronco;
    const mi = { x: hi.x + 0.3 * hombros, y: manoY }, md = { x: hd.x - 0.3 * hombros, y: manoY };
    const cabeza = { x: hx, y: hy - 0.45 * tronco };
    const p = Array.from({ length: 33 }, () => ({ x: cabeza.x / ancho, y: cabeza.y / alto, visibilidad: 0.95 }));
    const poner = (i, q) => { p[i] = { x: q.x / ancho, y: q.y / alto, visibilidad: 0.95 }; };
    poner(11, hi); poner(12, hd); poner(13, { x: (hi.x + mi.x) / 2, y: (hi.y + mi.y) / 2 }); poner(14, { x: (hd.x + md.x) / 2, y: (hd.y + md.y) / 2 });
    poner(15, mi); poner(16, md); for (const j of [17, 19, 21]) { poner(j, mi); poner(j + 1, md); }
    poner(23, ci); poner(24, cd); poner(25, ri); poner(26, rd); poner(27, ti); poner(28, td);
    poner(29, { x: ti.x, y: ti.y + 5 }); poner(30, { x: td.x, y: td.y + 5 }); poner(31, { x: ti.x, y: ti.y + 10 }); poner(32, { x: td.x, y: td.y + 10 });
    return { cuadro: k, segundo: s, puntos: p, pelota: null, mirada: null, manos: [], aro: null, silueta: null };
  });
  return { version_motor: 'prueba', duracion, ancho, alto, mano: 'derecha', cuadros, avisos: [], aro: null };
}
