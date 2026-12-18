// Pelota: dónde buscarla en cada cuadro y cuál de los candidatos es, mirando toda la secuencia.
// No usa el navegador: recibe la función que detecta objetos en un recorte.
import { PELOTA, PUNTOS } from './constantes.js';
import { acotar, distancia, mediana } from './geometria.js';
import { suavizar, visto } from './limpieza.js';

const LADOS = Object.values(PUNTOS);
const medio = (p) => ({ x: p.reduce((n, q) => n + q.x, 0) / p.length, y: p.reduce((n, q) => n + q.y, 0) / p.length });
const radioDe = (d) => (d.ancho + d.alto) / 4;

// Puntos de las manos y centro de la cabeza, en píxeles. Sin persona: manos vacías.
function cuerpoEn(puntos, ancho, alto) {
  const px = (n) => ({ x: puntos[n].x * ancho, y: puntos[n].y * alto });
  const ver = (nombres) => LADOS.flatMap((l) => nombres.map((n) => l[n])).filter((n) => visto(puntos?.[n])).map(px);
  const [manos, orejas] = [ver(['indice', 'muneca']), ver(['oreja'])];
  return { manos, mano: manos.length ? medio(manos) : null, cabeza: orejas.length ? medio(orejas) : null };
}
const aLaMano = (d, c) => (c.manos.length ? Math.min(...c.manos.map((m) => distancia(d, m))) : null);

// Tamaño de la pelota en este video, aprendido de las detecciones más firmes.
function aprenderRadio(candidatos, tronco) {
  const todos = candidatos.flatMap((l) => l ?? [])
    .filter((d) => radioDe(d) >= PELOTA.radioMinimo * tronco && radioDe(d) <= PELOTA.radioMaximo * tronco)
    .sort((a, b) => b.confianza - a.confianza);
  if (!todos.length) return null;
  const firmes = todos.filter((d) => d.confianza >= PELOTA.puntajeFirme);
  return mediana((firmes.length >= 5 ? firmes : todos.slice(0, 5)).map(radioDe));
}

// Un objeto que aparece siempre en el mismo lugar, lejos de las manos, es parte del fondo.
function quitarFijos(candidatos, cuerpos, tronco) {
  const grupos = [];
  candidatos.forEach((lista, i) => lista?.forEach((d) => {
    let g = grupos.find((x) => distancia(x, d) < 0.15 * tronco);
    if (!g) grupos.push(g = { x: d.x, y: d.y, cuadros: new Set(), lejos: [] });
    g.cuadros.add(i);
    g.lejos.push(aLaMano(d, cuerpos[i]) ?? 0);
  }));
  const mirados = candidatos.filter(Boolean).length;
  const fijos = grupos.filter((g) => g.cuadros.size >= 5 && g.cuadros.size > 0.12 * mirados && mediana(g.lejos) > 0.8 * tronco);
  return candidatos.map((l) => l?.filter((d) => !fijos.some((g) => distancia(g, d) < 0.15 * tronco)) ?? null);
}

// Elige la cadena de candidatos que mejor explica toda la secuencia (programación dinámica).
// cuadros: {segundo, puntos}; candidatos[i]: [{x, y, ancho, alto, confianza}] en píxeles, o null si no se buscó.
// → por cuadro: {x, y, radio, confianza, tramo} en píxeles, o null
export function elegirCadena({ cuadros, candidatos: crudos, ancho, alto, tronco }) {
  const salida = cuadros.map(() => null);
  const t = cuadros.map((c) => c.segundo);
  const cuerpos = cuadros.map((c) => cuerpoEn(c.puntos, ancho, alto));
  const candidatos = tronco ? quitarFijos(crudos, cuerpos, tronco) : [];
  const radio = tronco ? aprenderRadio(candidatos, tronco) : null;
  if (!radio) return salida;

  const buscados = []; // cuántos cuadros se miraron hasta cada uno
  candidatos.forEach((l, i) => { buscados[i] = (buscados[i - 1] ?? 0) + (l ? 1 : 0); });
  const nodos = candidatos.map((lista, i) => (lista ?? []).flatMap((d) => {
    const enBorde = d.x < radio || d.y < radio || d.x + radio > ancho || d.y + radio > alto;
    // En el borde se ve cortada: cuenta el lado entero.
    const escala = Math.abs(Math.log((enBorde ? Math.max(d.ancho, d.alto) / 2 : radioDe(d)) / radio));
    const alargada = Math.max(d.ancho, d.alto) / Math.min(d.ancho, d.alto);
    if (d.confianza < PELOTA.puntaje || escala > PELOTA.escala || (alargada > PELOTA.alargada && !enBorde)) return [];
    const { cabeza } = cuerpos[i];
    if (cabeza && distancia(d, cabeza) < PELOTA.cabeza * tronco) return [];
    const mano = aLaMano(d, cuerpos[i]);
    const lejos = mano === null ? 0.5 : mano / tronco;
    const valor = 1 + 0.6 * Math.log10(d.confianza / 0.1) - (escala / 0.3) ** 2 - 0.15 * acotar(lejos - 0.6, 0, 1.5);
    return [{ ...d, i, valor, lejos }];
  }));

  // Costo de pasar de a (con su velocidad) a b: salto imposible, o movimiento que no explican ni la inercia ni la mano.
  const paso = (a, b) => {
    const dt = t[b.i] - t[a.i];
    const recorrido = distancia(a, b) / tronco;
    if (recorrido > 0.4 + PELOTA.velocidad * dt) return Infinity;
    const v = a.v ?? { x: 0, y: 0 };
    let error = distancia(b, { x: a.x + v.x * dt, y: a.y + v.y * dt });
    const [m, n] = [cuerpos[a.i].mano, cuerpos[b.i].mano];
    if (m && n) error = Math.min(error, distancia(b, { x: a.x + n.x - m.x, y: a.y + n.y - m.y }));
    const perdidos = Math.max(0, buscados[b.i] - buscados[a.i] - 1);
    return 1.2 * Math.max(0, error / tronco - 0.1) / (1 + 5 * dt) + 0.15 * perdidos + 0.3 * dt;
  };
  let mejorPrevio = { total: 0, nodo: null }; // mejor cadena terminada antes de la ventana
  let final = { total: 0, nodo: null };
  let primero = 0;
  for (let i = 0; i < nodos.length; i += 1) {
    while (t[i] - t[primero] > PELOTA.memoria) {
      for (const a of nodos[primero]) if (a.total > mejorPrevio.total) mejorPrevio = { total: a.total, nodo: a };
      primero += 1;
    }
    for (const b of nodos[i]) {
      // Empezar de nuevo cuesta más cuanto más lejos esté de las manos.
      let [total, previo, sigue] = [mejorPrevio.total - 1.5 - 2 * Math.max(0, b.lejos - 0.8), mejorPrevio.nodo, false];
      for (let j = primero; j < i; j += 1) for (const a of nodos[j]) {
        const x = a.total - paso(a, b);
        if (x > total) [total, previo, sigue] = [x, a, true];
      }
      Object.assign(b, { total: total + b.valor, previo, sigue });
      if (sigue) {
        const dt = t[i] - t[previo.i];
        b.v = { x: (b.x - previo.x) / dt, y: (b.y - previo.y) / dt };
      }
      if (b.total > final.total) final = { total: b.total, nodo: b };
    }
  }
  const cadena = [];
  for (let b = final.nodo; b; b = b.previo) cadena.unshift(b);
  let tramo = 0;
  cadena.forEach((b, k) => {
    if (!b.sigue && k) tramo += 1;
    // El lado corto: el movimiento alarga el otro. En el borde, la pelota se ve cortada.
    const corto = Math.min(b.ancho, b.alto) / 2;
    salida[b.i] = { x: b.x, y: b.y, radio: acotar(corto, 0.85 * radio, 1.15 * radio), confianza: b.confianza, tramo };
  });
  // Una aparición suelta no alcanza para decir que es la pelota.
  const largos = new Map();
  for (const p of salida) if (p) largos.set(p.tramo, (largos.get(p.tramo) ?? 0) + 1);
  return salida.map((p) => (p && largos.get(p.tramo) >= 3 ? p : null));
}

// Trayectoria entre dos puntos vistos: parábola que pasa por ellos y sigue a los vecinos.
function trayectoria(cerca, a, b, ta, tb) {
  const cuerda = (u) => ({ x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y) });
  let [n, dx, dy] = [0, 0, 0];
  for (const { p, t } of cerca) {
    const u = (t - ta) / (tb - ta);
    const w = u * (u - 1);
    const c = cuerda(u);
    n += w * w; dx += w * (p.x - c.x); dy += w * (p.y - c.y);
  }
  const [kx, ky] = n > 1e-6 ? [dx / n, dy / n] : [0, 0];
  return (u) => { const c = cuerda(u); return { x: c.x + kx * u * (u - 1), y: c.y + ky * u * (u - 1) }; };
}

// Completa los huecos de la cadena. Lo agregado lleva estimado: true. Un hueco largo queda vacío.
// → por cuadro: {x, y, radio, confianza, estimado} entre 0 y 1, o null
export function completarPelota({ cuadros, cadena, ancho, alto, tronco }) {
  const t = cuadros.map((c) => c.segundo);
  const cuerpos = cuadros.map((c) => cuerpoEn(c.puntos, ancho, alto));
  const salida = cadena.map((p) => (p ? { x: p.x, y: p.y, radio: p.radio, confianza: p.confianza, estimado: false } : null));
  const vistos = cadena.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
  for (let k = 1; k < vistos.length; k += 1) {
    const [i, j] = [vistos[k - 1], vistos[k]];
    if (j - i < 2 || t[j] - t[i] > PELOTA.huecoMaximo || cadena[i].tramo !== cadena[j].tramo) continue;
    const enMano = (n) => cuerpos[n].manos.length && aLaMano(cadena[n], cuerpos[n]) < PELOTA.enMano * tronco;
    const todas = cuerpos.slice(i, j + 1).every((c) => c.mano);
    const acompana = enMano(i) && enMano(j) && todas;
    const cerca = [vistos[k - 2], vistos[k + 1]].filter((n) => n !== undefined && cadena[n].tramo === cadena[i].tramo && t[Math.max(n, j)] - t[Math.min(n, i)] <= 2 * PELOTA.huecoMaximo
      && !enMano(n)).map((n) => ({ p: cadena[n], t: t[n] }));
    const vuelo = trayectoria(enMano(i) || enMano(j) ? [] : cerca, cadena[i], cadena[j], t[i], t[j]);
    for (let m = i + 1; m < j; m += 1) {
      const u = (t[m] - t[i]) / (t[j] - t[i]);
      let p = vuelo(u);
      if (acompana) {
        // En la mano: conserva su posición respecto de ella.
        const d = (n, e) => cadena[n][e] - cuerpos[n].mano[e];
        p = Object.fromEntries(['x', 'y'].map((e) => [e, cuerpos[m].mano[e] + (1 - u) * d(i, e) + u * d(j, e)]));
      }
      salida[m] = { ...p, radio: (1 - u) * cadena[i].radio + u * cadena[j].radio, confianza: Math.min(cadena[i].confianza, cadena[j].confianza) / 2, estimado: true };
    }
  }
  // En el piso y al salir de la mano cambia de golpe: ahí el suavizado la correría de lugar.
  return suavizar(salida, t).map((suave, i) => {
    const p = suave && distancia(suave, salida[i]) > 0.05 * tronco ? salida[i] : suave;
    return p && { x: p.x / ancho, y: p.y / alto, radio: p.radio / ancho, confianza: p.confianza, estimado: p.estimado };
  });
}

// Color medio de un disco. datos: RGBA de una imagen de ancho × alto.
function disco(datos, ancho, alto, x, y, r, n = 12) {
  const s = [0, 0, 0];
  const muestras = [];
  for (let k = 0; k < n; k += 1) {
    const a = (2 * Math.PI * k) / n;
    for (const f of [0.25, 0.6]) {
      const [px, py] = [Math.round(x + f * r * Math.cos(a)), Math.round(y + f * r * Math.sin(a))];
      if (px < 0 || py < 0 || px >= ancho || py >= alto) continue;
      const i = 4 * (py * ancho + px);
      muestras.push([datos[i], datos[i + 1], datos[i + 2]]);
    }
  }
  if (muestras.length < n) return null;
  for (const m of muestras) for (let c = 0; c < 3; c += 1) s[c] += m[c] / muestras.length;
  const dispersion = Math.sqrt(muestras.reduce((n2, m) => n2 + (m[0] - s[0]) ** 2 + (m[1] - s[1]) ** 2 + (m[2] - s[2]) ** 2, 0) / muestras.length);
  return { color: s, dispersion };
}
const lejosColor = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Color de la pelota en un recorte que la contiene: centro (x, y) y radio en píxeles del recorte.
export function colorDePelota({ datos, ancho, alto, x, y, radio }) {
  return disco(datos, ancho, alto, x, y, radio)?.color ?? null;
}

// Pelota por color: un disco del color aprendido, parejo y distinto de lo que lo rodea. Función pura.
// → candidatos [{x, y, ancho, alto, confianza, porColor: true}] en píxeles del recorte, los mejores primero
export function buscarPorColor({ datos, ancho, alto, color, radio }) {
  const paso = Math.max(1, radio / 3);
  const hallados = [];
  for (let y = radio; y <= alto - radio; y += paso) for (let x = radio; x <= ancho - radio; x += paso) {
    const dentro = disco(datos, ancho, alto, x, y, radio);
    if (!dentro) continue;
    const parecido = Math.exp(-lejosColor(dentro.color, color) / 35);
    if (parecido < 0.3) continue;
    // Alrededor: un anillo un poco más grande que la pelota.
    let [contraste, n, distintos] = [0, 0, 0];
    for (let k = 0; k < 12; k += 1) {
      const a = (2 * Math.PI * k) / 12;
      const [px, py] = [Math.round(x + 1.6 * radio * Math.cos(a)), Math.round(y + 1.6 * radio * Math.sin(a))];
      if (px < 0 || py < 0 || px >= ancho || py >= alto) continue;
      const i = 4 * (py * ancho + px);
      const e = lejosColor([datos[i], datos[i + 1], datos[i + 2]], dentro.color);
      contraste += e; n += 1; if (e > 40) distintos += 1;
    }
    if (n < 8 || distintos < 0.8 * n) continue;
    // El anillo tiene que diferenciarse en casi toda la vuelta: si no, es parte de algo más grande.
    const puntaje = parecido * acotar(contraste / n / 70, 0, 1) * acotar(1 - dentro.dispersion / 60, 0, 1);
    if (puntaje * PELOTA.colorMaximo >= PELOTA.colorMinimo) hallados.push({ x, y, ancho: 2 * radio, alto: 2 * radio, confianza: puntaje * PELOTA.colorMaximo, porColor: true });
  }
  // Uno por lugar: el mejor de cada vecindario.
  return hallados.sort((a, b) => b.confianza - a.confianza).filter((d, i, l) => l.findIndex((e) => distancia(e, d) < radio) === i).slice(0, 4);
}

// De los candidatos al recorrido completo.
export function seguirPelota({ cuadros, candidatos, ancho, alto, tronco }) {
  if (!tronco) return cuadros.map(() => null);
  return completarPelota({ cuadros, ancho, alto, tronco, cadena: elegirCadena({ cuadros, candidatos, ancho, alto, tronco }) });
}

// Decide qué recorte mirar en cada cuadro. Se usa en orden, después de conocer el cuerpo.
// detectar({x, y, lado}) → candidatos en píxeles del cuadro completo (x, y: centro).
// leer({x, y, lado}) → RGBA de ese recorte, opcional: con eso se la busca por color cuando el detector no la ve en el aire.
export function crearBuscador({ cuadros, ancho, alto, tronco, salida = Infinity, mira = 0, detectar, leer = null }) {
  const colores = [];
  const radios = [];
  let pista = null; // último candidato bueno: {x, y, vx, vy, segundo}
  let ida = false; // ya salió de la imagen, o hace rato que no se ve después del tiro
  let mirado = -Infinity;
  const recortar = (centro, largos) => {
    const lado = Math.min(largos * tronco, ancho, alto);
    return { x: acotar(centro.x - lado / 2, 0, ancho - lado), y: acotar(centro.y - lado / 2, 0, alto - lado), lado };
  };
  const bueno = (d) => {
    const r = radioDe(d) / tronco;
    return d.confianza >= 0.1 && r >= PELOTA.radioMinimo && r <= PELOTA.radioMaximo;
  };
  return {
    // intenso: cerca del tiro, si no aparece se prueba con un segundo recorte. → [candidato], o null si no se miró
    buscar(i, { intenso = false } = {}) {
      const { segundo, puntos } = cuadros[i];
      const cuerpo = cuerpoEn(puntos, ancho, alto);
      if (pista && segundo > salida && segundo - pista.segundo > 0.05) {
        const u = segundo - pista.segundo;
        const [x, y] = [pista.x + pista.vx * u, pista.y + pista.vy * u];
        ida = u > 0.3 || x < 0 || x > ancho || y < 0;
      }
      // Puede volver con el rebote: alcanza con mirar de vez en cuando.
      if (ida && segundo - mirado < PELOTA.pasoLejano) return null;
      mirado = segundo;
      if (pista && segundo - pista.segundo > 0.3) pista = null;
      const dt = pista ? segundo - pista.segundo : 0;
      const previsto = pista && { x: pista.x + pista.vx * dt, y: pista.y + pista.vy * dt };
      const enMano = cuerpo.mano && { x: cuerpo.mano.x, y: cuerpo.mano.y - 0.24 * tronco };
      const adelante = cuerpo.mano && segundo > salida - 0.1 && segundo < salida + 0.6
        ? { x: cuerpo.mano.x + mira * tronco, y: cuerpo.mano.y - 1.5 * tronco } : null;
      const suelta = previsto && cuerpo.mano && distancia(previsto, cuerpo.mano) > 0.9 * tronco;
      const zonas = [suelta ? recortar(previsto, PELOTA.recorte) : enMano && recortar(enMano, PELOTA.recorte)];
      if (intenso && !ida) zonas.push(suelta ? recortar(adelante ?? previsto, 3) : adelante ? recortar(adelante, 3) : enMano && recortar(enMano, 3));
      const vistos = [];
      for (const z of zonas) {
        if (!z || vistos.some(bueno)) continue;
        vistos.push(...detectar(z));
      }
      // Aprende cómo es la pelota en este video, de lo que el detector ve con seguridad.
      if (leer) for (const d of vistos.filter((x) => bueno(x) && x.confianza >= PELOTA.colorFirme)) {
        const r = Math.min(d.ancho, d.alto) / 2;
        const z = { x: Math.round(d.x - r), y: Math.round(d.y - r), lado: Math.round(2 * r) };
        if (z.x < 0 || z.y < 0 || z.x + z.lado > ancho || z.y + z.lado > alto || z.lado < 4) continue;
        const c = colorDePelota({ datos: leer(z), ancho: z.lado, alto: z.lado, x: r, y: r, radio: r });
        if (c) { colores.push(c); radios.push(r); }
      }
      // En el aire y sin detección: se la busca por color donde tendría que estar.
      if (leer && colores.length && previsto && (suelta || segundo > salida) && !vistos.some(bueno)) {
        const r = mediana(radios);
        const color = [0, 1, 2].map((c) => mediana(colores.map((x) => x[c])));
        const lado = Math.round(Math.min(ancho, alto, Math.max(8 * r, 3 * Math.hypot(pista.vx, pista.vy) * dt + 6 * r)));
        const z = { x: Math.round(acotar(previsto.x - lado / 2, 0, ancho - lado)), y: Math.round(acotar(previsto.y - lado / 2, 0, alto - lado)), lado };
        vistos.push(...buscarPorColor({ datos: leer(z), ancho: lado, alto: lado, color, radio: r }).map((d) => ({ ...d, x: d.x + z.x, y: d.y + z.y })));
      }
      const elegido = vistos.filter(bueno).map((d) => {
        const referencia = previsto ?? cuerpo.mano ?? d;
        return { d, puntaje: Math.log10(d.confianza) - distancia(d, referencia) / tronco };
      }).sort((a, b) => b.puntaje - a.puntaje)[0]?.d;
      if (elegido) {
        ida = false;
        const cercana = pista && dt > 0 && distancia(elegido, pista) < (0.4 + PELOTA.velocidad * dt) * tronco;
        pista = { x: elegido.x, y: elegido.y, segundo, vx: cercana ? (elegido.x - pista.x) / dt : 0, vy: cercana ? (elegido.y - pista.y) / dt : 0 };
      }
      return vistos;
    },
  };
}
