// Busca el aro por su color, su forma y lo que tiene alrededor (tablero arriba, red abajo). Función pura.
// No hay un modelo listo para esto: ante la duda devuelve null y el lugar se estima con la trayectoria.
import { redondear } from './geometria.js';
import { posicionEn } from './vuelo.js';

// Naranja o rojo, también oscuro o a la sombra: cuenta cuánto domina el rojo, no cuánto brilla.
const esRojizo = (r, g, b) => r > 50 && r - g > 16 && r - b > 12 && r > 0.41 * (r + g + b);
// Más permisivo: solo para ver si un aro fino se cierra.
const esApenasRojizo = (r, g, b) => r - g > 8 && r > 0.36 * (r + g + b);
const ANCHO = [0.9, 3.8]; // en diámetros de pelota. Real: cerca de 2; cambia si el aro está más lejos o más cerca que el jugador.
const MINIMO = 0.55;
const MAX_OVALOS = 6; // por imagen: es la parte lenta

function manchas(rojo, ancho, tope) {
  const visto = new Uint8Array(ancho * tope);
  const lista = [];
  for (let k0 = 0; k0 < visto.length; k0 += 1) {
    if (visto[k0] || !rojo[k0]) continue;
    const pila = [k0];
    const filas = new Map(); // y → [x1, x2, cantidad]
    visto[k0] = 1;
    while (pila.length) {
      const k = pila.pop();
      const x = k % ancho;
      const y = (k - x) / ancho;
      const f = filas.get(y);
      if (f) { if (x < f[0]) f[0] = x; if (x > f[1]) f[1] = x; f[2] += 1; } else filas.set(y, [x, x, 1]);
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
        const [nx, ny] = [x + dx, y + dy];
        const n = ny * ancho + nx;
        if (nx >= 0 && ny >= 0 && nx < ancho && ny < tope && !visto[n] && rojo[n]) { visto[n] = 1; pila.push(n); }
      }
    }
    lista.push([...filas].map(([y, [x1, x2, n]]) => ({ y, x1, x2, n, w: x2 - x1 + 1 })).sort((a, b) => a.y - b.y));
  }
  return lista;
}

// De una mancha, la parte que puede ser el aro: toda, si es chata; o la franja angosta de abajo, si arriba está el tablero.
function franja(filas) {
  const mayor = Math.max(...filas.map((f) => f.w));
  const caja = (l) => {
    const [x1, x2] = [Math.min(...l.map((f) => f.x1)), Math.max(...l.map((f) => f.x2))];
    return { x: x1, y: l[0].y, w: x2 - x1 + 1, h: l.at(-1).y - l[0].y + 1 };
  };
  const toda = caja(filas);
  if (toda.h <= 0.45 * toda.w) return { ...toda, tablero: false };
  let k = filas.length;
  while (k > 0 && filas[k - 1].w < 0.82 * mayor) k -= 1;
  // El tablero: ancho, alto y lleno.
  const cuerpo = filas.slice(0, k);
  if (k === filas.length || cuerpo.length < 0.3 * mayor) return null;
  if (cuerpo.reduce((n, f) => n + f.n, 0) < 0.65 * cuerpo.reduce((n, f) => n + f.w, 0)) return null;
  const abajo = filas.slice(k).filter((f) => f.w >= 0.25 * mayor);
  if (!abajo.length) return null;
  const a = caja(abajo);
  return a.h <= 0.75 * a.w ? { ...a, tablero: true } : null;
}

// Un aro visto un poco desde arriba o desde abajo es un óvalo hueco. Busca el óvalo que mejor cubre la mancha,
// aunque falten partes por la luz o tenga el soporte pegado. Devuelve su caja, o null.
// pared(x, y): si ese píxel es del aro.
const VUELTA = Array.from({ length: 40 }, (_, i) => [Math.cos(i * Math.PI / 20), Math.sin(i * Math.PI / 20)]);
const AFUERA = 0.5;
const GIROS = [0, 0.12, -0.12, 0.24, -0.24];

// Puntos de un óvalo respecto de su centro: borde, interior y justo afuera. Se calculan una vez y se prueban en muchos lugares.
function forma(a, b, giro, salto = 1) {
  const [co, si] = [Math.cos(giro), Math.sin(giro)];
  const puntos = [];
  for (let i = 0; i < VUELTA.length; i += salto) {
    const [u, v] = VUELTA[i];
    const [ex, ey] = [a * u * co - b * v * si, a * u * si + b * v * co];
    // Hacia afuera en perpendicular al borde: en un óvalo chato, alejarse del centro no saca del espesor del aro.
    const [nu, nv] = [u * b, v * a];
    const e = 0.2 * a / Math.hypot(nu, nv);
    puntos.push([ex, ey, 0.55 * ex, 0.55 * ey, ex + e * (nu * co - nv * si), ey + e * (nu * si + nv * co), v < -0.3 ? -1 : v > 0.3 ? 1 : 0]);
  }
  return puntos;
}

// minimo: con menos borde que eso, ni se mira el resto.
function medirOvalo(mapa, w, h, cx, cy, puntos, minimo = 0) {
  const n = puntos.length;
  let [borde, sobra, arriba, abajo] = [0, 0, 0, 0];
  const hay = (x, y) => { const p = Math.floor(cx + x + 0.5); const q = Math.floor(cy + y + 0.5); return p >= 0 && q >= 0 && p < w && q < h && mapa[q * w + p] === 1; };
  for (let i = 0; i < n; i += 1) {
    const p = puntos[i];
    if (hay(p[0], p[1])) { borde += 1; if (p[6] < 0) arriba += 1; else if (p[6] > 0) abajo += 1; } else if (borde + n - i - 1 < minimo * n) return 0;
  }
  if (arriba < 0.2 * n || abajo < 0.2 * n) return 0;
  for (let i = 0; i < n; i += 1) {
    const p = puntos[i];
    if (hay(p[2], p[3])) sobra += 1;
    if (hay(p[4], p[5])) sobra += AFUERA;
  }
  return (borde - sobra) / n;
}

// visible: ancho de lo que se ve rojizo. El óvalo mide parecido; si tiene soporte, menos.
function ovalo(c, pared, ancho, alto, diametro, visible, maximo = ANCHO[1]) {
  const [x0, y0, w, h] = [c.x - 3, c.y - 3, c.w + 6, c.h + 6];
  const fino = new Uint8Array(w * h); // engrosado un píxel
  const k = Math.max(1, Math.round(visible / 36)); // reducción para la primera búsqueda
  const [W, H] = [Math.ceil(w / k), Math.ceil(h / k)];
  const grueso = new Uint8Array(W * H);
  for (let y = 1; y < h - 1; y += 1) for (let x = 1; x < w - 1; x += 1) {
    const [px, py] = [x + x0, y + y0];
    if (px < 0 || py < 0 || px >= ancho || py >= alto || !pared(px, py)) continue;
    const q = y * w + x;
    fino[q] = 1; fino[q - 1] = 1; fino[q + 1] = 1; fino[q - w] = 1; fino[q + w] = 1;
    grueso[Math.floor(y / k) * W + Math.floor(x / k)] = 1;
  }
  let m = { s: 0.35 };
  const a2 = Math.min(0.6 * visible / k, 0.5 * maximo * diametro / k);
  for (let a = Math.max(5, 0.2 * visible / k, 0.45 * ANCHO[0] * diametro / k); a <= a2; a *= 1.12) for (let b = Math.max(2, 0.14 * a); b <= Math.min(0.6 * a, 0.55 * H); b += Math.max(0.8, 0.08 * a)) for (const giro of GIROS) {
    const [rapida, fina] = [forma(a, b, giro, 4), forma(a, b, giro, 2)];
    const paso = Math.max(1, 0.1 * a);
    for (let cy = b; cy <= H - b; cy += 1) for (let cx = 0.8 * a; cx <= W - 0.8 * a; cx += paso) {
      if (medirOvalo(grueso, W, H, cx, cy, rapida, 0.5) < 0.3) continue; // descarte rápido
      const s = medirOvalo(grueso, W, H, cx, cy, fina, m.s);
      if (s > m.s) m = { cx, cy, a, b, giro, s };
    }
  }
  if (!m.a) return null;
  // Ajuste en la imagen original.
  const medir = (o) => medirOvalo(fino, w, h, o.cx, o.cy, forma(o.a, o.b, o.giro));
  m = { ...m, cx: (m.cx + 0.5) * k, cy: (m.cy + 0.5) * k, a: m.a * k, b: m.b * k };
  m.s = medir(m);
  for (const d of [k, 1, 0.5]) for (let vuelta = 0; vuelta < 12; vuelta += 1) {
    const antes = m.s;
    for (const [campo, e] of [['cx', d], ['cy', d], ['a', d], ['b', d], ['giro', 0.04]]) for (const signo of [1, -1]) {
      const o = { ...m, [campo]: m[campo] + signo * e };
      if (o.b < 2 || o.b > 0.6 * o.a || Math.abs(o.giro) > 0.4) continue;
      o.s = medir(o);
      if (o.s > m.s) m = o;
    }
    if (m.s === antes) break;
  }
  if (m.s < 0.5) return null;
  const [mw, mh] = [Math.hypot(m.a * Math.cos(m.giro), m.b * Math.sin(m.giro)), Math.hypot(m.a * Math.sin(m.giro), m.b * Math.cos(m.giro))];
  return { x: Math.round(x0 + m.cx - mw), y: Math.round(y0 + m.cy - mh), w: Math.round(2 * mw) + 1, h: Math.round(2 * mh) + 1, tablero: false, hueco: true };
}

// datos: RGBA de un cuadro completo. diametro: de la pelota, en píxeles.
// vuelo: parábola de la pelota en los mismos píxeles, si se conoce. mira: 1 si tira hacia la derecha, -1 hacia la izquierda.
// persona: {x1, y1, x2, y2} del jugador, en píxeles: ahí no se busca.
// → {x, y, ancho, alto, confianza, estimado: false} entre 0 y 1 (x, y: esquina superior izquierda), o null
export function buscarAro(entrada) {
  const hallados = candidatosAro(entrada);
  if (!(hallados[0]?.puntaje >= MINIMO) || (hallados[1] && hallados[0].puntaje - hallados[1].puntaje < 0.15)) return null; // con dos parecidos no se sabe cuál es
  const [a] = hallados;
  const { ancho, alto } = entrada;
  return { x: a.x / ancho, y: a.y / alto, ancho: a.w / ancho, alto: a.h / alto, confianza: redondear(Math.min(0.9, a.puntaje), 2), estimado: false };
}

// Todos los aros del cuadro (en un partido puede haber dos o más), del más claro al menos. Mismas entradas que buscarAro.
// → [{x, y, ancho, alto, confianza}] entre 0 y 1, sin repetir el mismo lugar.
export function buscarAros(entrada, minimo = MINIMO) {
  const { ancho, alto } = entrada;
  const lista = [];
  for (const a of candidatosAro(entrada)) {
    if (a.puntaje < minimo) continue;
    const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
    if (lista.some((b) => Math.abs(b.cx - cx) < Math.max(a.w, b.w) && Math.abs(b.cy - cy) < Math.max(a.w, b.w))) continue;
    lista.push({ cx, cy, w: a.w, x: a.x / ancho, y: a.y / alto, ancho: a.w / ancho, alto: a.h / alto, confianza: redondear(Math.min(0.9, a.puntaje), 2) });
  }
  return lista.map(({ cx, cy, w, ...r }) => r);
}

// excluir: cajas {x1, y1, x2, y2} en píxeles donde no se busca (las personas de un partido: una camiseta roja no es un aro).
// holgura: multiplica el tamaño máximo (en un partido el aro puede estar mucho más cerca de la cámara que los jugadores).
export function candidatosAro({ datos, ancho, alto, vuelo: v = null, diametro, mira = null, persona = null, excluir = [], holgura = 1 }) {
  const maximo = ANCHO[1] * holgura;
  if (!(diametro > 0)) return [];
  const inicio = v ? posicionEn(v, v.t0) : null;
  const tope = Math.max(0, Math.min(alto, Math.ceil(inicio?.y ?? persona?.y2 ?? alto)));
  const rojo = new Uint8Array(ancho * tope);
  for (let k = 0; k < rojo.length; k += 1) {
    const [x, y] = [k % ancho, Math.floor(k / ancho)];
    if (persona && x >= persona.x1 && x <= persona.x2 && y >= persona.y1 && y <= persona.y2) continue;
    if (excluir.length && excluir.some((e) => x >= e.x1 && x <= e.x2 && y >= e.y1 && y <= e.y2)) continue;
    rojo[k] = esRojizo(datos[4 * k], datos[4 * k + 1], datos[4 * k + 2]) ? 1 : 0;
  }
  const gris = (x, y) => { const k = 4 * (y * ancho + x); return 0.3 * datos[k] + 0.59 * datos[k + 1] + 0.11 * datos[k + 2]; };
  const pared = (x, y) => { const k = 4 * (y * ancho + x); return esApenasRojizo(datos[k], datos[k + 1], datos[k + 2]); };
  const hallados = [];
  let ovalos = 0;
  const cantidad = (filas) => filas.reduce((n, f) => n + f.n, 0);
  const lista = manchas(rojo, ancho, tope).filter((f) => Math.max(...f.map((q) => q.x2)) - Math.min(...f.map((q) => q.x1)) + 1 >= 12)
    .sort((a, b) => cantidad(b) - cantidad(a));
  for (const filas of lista) {
    const x1 = Math.min(...filas.map((f) => f.x1));
    const toda = { x: x1, y: filas[0].y, w: Math.max(...filas.map((f) => f.x2)) - x1 + 1, h: filas.at(-1).y - filas[0].y + 1 };
    const cabe = ovalos < MAX_OVALOS && toda.w > 0.6 * ANCHO[0] * diametro && toda.w <= 2 * maximo * diametro && toda.h <= toda.w && toda.h >= 0.07 * toda.w;
    if (cabe) ovalos += 1;
    const margen = Math.round(0.2 * toda.w);
    const a = (cabe ? ovalo({ x: toda.x - margen, y: toda.y - margen, w: toda.w + 2 * margen, h: toda.h + 2 * margen }, pared, ancho, alto, diametro, toda.w, maximo) : null) ?? franja(filas);
    // Una línea fina no alcanza: puede ser el borde de una pared o una raya de la cancha.
    if (!a || a.w < 12 || a.h < Math.max(3, 0.07 * a.w)) continue;
    const proporcion = a.w / diametro;
    if (proporcion < ANCHO[0] || proporcion > maximo) continue;
    const [cx, cy] = [a.x + a.w / 2, a.y + a.h / 2];
    if (mira && persona && (mira > 0 ? cx < persona.x2 : cx > persona.x1)) continue;
    // Red: justo debajo hay hilos, o sea, muchos cambios de claro a oscuro, y ya no es rojizo.
    let [cambios, rojos, n] = [0, 0, 0];
    const y2 = Math.min(alto, Math.round(a.y + a.h + 0.6 * a.w));
    for (let y = a.y + a.h; y < y2; y += 1) for (let x = Math.round(a.x + 0.2 * a.w); x < a.x + 0.8 * a.w - 1; x += 1) {
      cambios += Math.abs(gris(x + 1, y) - gris(x, y)); n += 1;
      if (y < tope) rojos += rojo[y * ancho + x];
    }
    const red = n > 0 && cambios / n > 6 && rojos / n < 0.35;
    // Recorrido: la pelota baja cerca de su centro. No descarta: el aro puede estar a otra distancia de la cámara.
    let pasa = 0;
    if (v) {
      const d = v.vy ** 2 - 2 * v.g * (v.y - cy);
      if (d >= 0) pasa = Math.max(0, 1 - Math.abs(v.x + v.vx * (-v.vy + Math.sqrt(d)) / v.g - cx) / diametro / 2);
    }
    const continuo = filas.filter((f) => f.y >= a.y).some((f) => f.n >= 0.6 * a.w);
    const puntaje = 0.35 * (a.tablero || a.hueco ? 1 : 0) + 0.25 * (red ? 1 : 0) + 0.45 * pasa + 0.15 * (continuo ? 1 : 0) - 0.15 * Math.max(0, Math.abs(proporcion - 2) - 0.5);
    if (puntaje >= MINIMO - 0.15) hallados.push({ ...a, puntaje });
  }
  hallados.sort((a, b) => b.puntaje - a.puntaje);
  return hallados;
}

// Parecido entre dos recortes en grises, de -1 a 1. Los píxeles fuera de la imagen no cuentan.
function parecido(a, ax, ay, b, bx, by, w, h, W, H) {
  let [n, sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0, 0];
  for (let y = 0; y < h; y += 1) {
    if (ay + y < 0 || by + y < 0 || ay + y >= H || by + y >= H) continue;
    for (let x = 0; x < w; x += 1) {
      if (ax + x < 0 || bx + x < 0 || ax + x >= W || bx + x >= W) continue;
      const p = a[(ay + y) * W + ax + x];
      const q = b[(by + y) * W + bx + x];
      n += 1; sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q;
    }
  }
  if (n < 0.5 * w * h) return -1;
  const d = Math.sqrt((saa - sa * sa / n) * (sbb - sb * sb / n));
  return d > 0 ? (sab - sa * sb / n) / d : -1;
}

// Máximo entre tres valores vecinos, con fracción de píxel.
const fino = (a, b, c) => { const d = a - 2 * b + c; return d < 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * d))) : 0; };

// Acerca el camino a lo visto: mediana de tres cuadros y, entre dos vistas, reparte la diferencia.
function corregir(camino, vistas) {
  const centro = (l) => l.sort((a, b) => a - b)[1];
  const liso = camino.map((p, i) => {
    const [a, b] = [camino[i - 1], camino[i + 1]];
    return p && a && b ? { x: centro([a.x, p.x, b.x]), y: centro([a.y, p.y, b.y]) } : p;
  });
  const faltas = vistas.map(({ cuadro, aro: a }) => ({ cuadro, dx: a.x + a.ancho / 2 - liso[cuadro].x, dy: a.y + a.alto / 2 - liso[cuadro].y }));
  return liso.map((p, i) => {
    if (!p) return p;
    const b = faltas.find((f) => f.cuadro >= i) ?? faltas.at(-1);
    const a = faltas.findLast((f) => f.cuadro <= i) ?? faltas[0];
    const f = b.cuadro > a.cuadro ? (i - a.cuadro) / (b.cuadro - a.cuadro) : 0;
    return { x: p.x + a.dx + f * (b.dx - a.dx), y: p.y + a.dy + f * (b.dy - a.dy) };
  });
}

// Un fondo rayado se parece a sí mismo corrido: entre lugares parecidos gana el más cercano al anterior.
const LEJOS = 0.015;

// Sigue al aro cuadro por cuadro, aunque la cámara se mueva.
// vistos: [{cuadro, aro}] ordenados. chicas: {ancho, alto, grises: [una por cuadro]}, imágenes reducidas.
// → un aro por cuadro, con x e y en el CENTRO, como lo dibuja la interfaz (en buscarAro son la esquina). Vacío si no hay un lugar que se repita: pudo ser otra cosa.
export function seguirAro(vistos, chicas) {
  const buenos = vistos.filter((v) => v.aro);
  if (buenos.length < 2) return [];
  const { ancho: W, alto: H, grises } = chicas;
  const total = grises.length;
  const medio = (lista, n) => { const l = lista.map((v) => v.aro[n]).sort((a, b) => a - b); return l[Math.floor(l.length / 2)]; };
  const tipico = medio(buenos, 'ancho');
  // Se parte de cada vista y se sigue hacia los dos lados. Gana el camino que más se parece a lo visto en las demás.
  const seguir = (v) => {
    const c = { x: v.aro.x + v.aro.ancho / 2, y: v.aro.y + v.aro.alto / 2 };
    const w = Math.max(16, Math.round(3 * tipico * W));
    const h = w;
    const [x0, y0] = [Math.round(c.x * W - w / 2), Math.round(c.y * H - h / 2)];
    const camino = Array(total).fill(null);
    camino[v.cuadro] = { dx: 0, dy: 0, s: 1 };
    for (const paso of [1, -1]) {
      let [px, py] = [0, 0];
      for (let i = v.cuadro + paso; i >= 0 && i < total; i += paso) {
        const s = (dx, dy) => parecido(grises[v.cuadro], x0, y0, grises[i], x0 + dx, y0 + dy, w, h, W, H);
        const R = 8;
        let m = { p: -9 };
        for (let dy = py - R; dy <= py + R; dy += 2) for (let dx = px - R; dx <= px + R; dx += 2) { const q = s(dx, dy); const p = q - LEJOS * Math.hypot(dx - px, dy - py); if (p > m.p) m = { p, s: q, dx, dy }; }
        for (let [a, b] = [m.dx, m.dy], dy = b - 1; dy <= b + 1; dy += 1) for (let dx = a - 1; dx <= a + 1; dx += 1) { const q = s(dx, dy); if (q > m.s) m = { s: q, dx, dy }; }
        if (m.s < 0.5) continue; // tapado o borroso: se sigue desde el último lugar
        [px, py] = [m.dx, m.dy];
        camino[i] = { dx: m.dx + fino(s(m.dx - 1, m.dy), m.s, s(m.dx + 1, m.dy)), dy: m.dy + fino(s(m.dx, m.dy - 1), m.s, s(m.dx, m.dy + 1)), s: m.s };
      }
    }
    return camino.map((p) => p && { x: c.x + p.dx / W, y: c.y + p.dy / H });
  };
  const deAcuerdo = (camino) => buenos.filter(({ cuadro, aro: a }) => camino[cuadro] && Math.hypot((camino[cuadro].x - a.x - a.ancho / 2) * W, (camino[cuadro].y - a.y - a.alto / 2) * H) < 0.35 * tipico * W);
  // Puede haber más de un candidato: se sigue cada lugar distinto y queda el que más veces se vio.
  let libres = buenos;
  const lugares = [];
  while (libres.length && lugares.length < 5) {
    const desde = libres[Math.floor((libres.length - 1) / 2)];
    const c = seguir(desde);
    const propios = deAcuerdo(c);
    lugares.push({ c, propios });
    libres = libres.filter((v) => v !== desde && !propios.includes(v));
  }
  const [mejor, otro] = lugares.sort((a, b) => b.propios.length - a.propios.length);
  if (mejor.propios.length < Math.max(2, 0.2 * vistos.length) || (otro && otro.propios.length > 0.7 * mejor.propios.length)) return [];
  const [ancho, alto, confianza] = ['ancho', 'alto', 'confianza'].map((n) => medio(mejor.propios, n));
  mejor.c = corregir(mejor.c, mejor.propios);
  const ubicados = mejor.c.flatMap((p, i) => (p ? [i] : []));
  return mejor.c.map((p, i) => {
    let q = p;
    if (!q) {
      const b = ubicados.find((k) => k > i) ?? ubicados.at(-1);
      const a = ubicados.findLast((k) => k < i) ?? b;
      const f = b > a ? (i - a) / (b - a) : 0;
      q = { x: mejor.c[a].x + f * (mejor.c[b].x - mejor.c[a].x), y: mejor.c[a].y + f * (mejor.c[b].y - mejor.c[a].y) };
    }
    return { x: redondear(q.x, 4), y: redondear(q.y, 4), ancho: redondear(ancho, 4), alto: redondear(alto, 4), confianza, estimado: false };
  });
}
