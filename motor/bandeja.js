// Bandeja: eventos, fases y mediciones (docs/ejercicios/bandeja.md). Funciones puras.
// El jugador se mueve y la cámara puede acompañarlo: no hay un nivel de piso fijo. Todo se mide
// contra referencias locales (el tronco y los pies en ese momento), y lo dudoso se marca estimado.
import { PUNTOS, otraMano } from './constantes.js';
import { acotar, angulo, distancia, mediana, redondear } from './geometria.js';
import { liberacionDe } from './liberacion.js';
import { calcularConfianza } from './metricas.js';

const COMO_FILMAR = 'Filmá de costado, del lado de la mano que lanza, con el celular fijo a unos 6 m: que entren el aro, los dos pasos y la caída.';
const SALTO_MINIMO = 0.35; // largos de tronco que sube la cadera en el salto [heurística]
const CAMBIO_TRONCO = 0.35; // diferencia de largo del tronco que todavía se considera el mismo cuerpo [heurística]
const MANO_CLARA = 0.6; // una muñeca tiene que estar bastante más cerca de la pelota que la otra [heurística]
const PIES_VISTOS = 0.5; // parte de los puntos de los pies vistos alrededor del despegue [heurística]
const ARO_CERCA = 2; // largos de tronco entre la mano que suelta y el aro: en la bandeja suelta casi en el aro [heurística]
const MANO_MIN_PX = 15; // píxeles de la muñeca a los nudillos para medir la muñeca (ficha 0.3, medibilidad_mano)
const SUELTA_CERCA = 0.3; // segundos: en la bandeja la pelota sale cerca de lo más alto del salto [heurística]
const EN_EL_PISO = 0.2; // largos de tronco sobre el piso que todavía cuentan como apoyado [heurística]
const SUBIDA_MAXIMA = 0.9; // segundos del despegue a lo más alto: un salto real sube en unos 0,3 a 0,5 s; deja margen para una cámara que acompaña [heurística]
const VUELO_MAXIMO = 1.0; // segundos: una bandeja no vuela más que eso [heurística]
const QUIETO = 2.5; // largos de tronco por segundo: más lento que eso, el pie está apoyado; tolera el temblor del modelo [heurística]
const DOS_PIES_VENTANA = 0.1; // mediana de la diferencia entre pies y entre rodillas (largos de tronco) para despegar con los dos [heurística]
const DOS_PIES = 0.06; // largos de tronco entre los pies para despegar con los dos [heurística]
const CAIDA = 0.5; // s después del primer apoyo (ficha, equilibrio_caida)
const AMORTIGUA = 0.3; // s (ficha, amortiguacion_caida)
const LADOS = ['izquierda', 'derecha'];

const medio = (a, b) => (a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a ?? b ?? null);
const enVentana = (s, i, desde, hasta) => s.t[i] >= desde - 1e-6 && s.t[i] <= hasta + 1e-6;

// Ayudas sobre las series (s de prepararSeries). p usa los puntos estimados si hace falta.
function ayudas(s) {
  const p = (n, i) => s.punto(n, i) ?? s.amplia.punto(n, i);
  const cadera = (i) => medio(p(PUNTOS.izquierda.cadera, i), p(PUNTOS.derecha.cadera, i));
  const hombro = (i) => medio(p(PUNTOS.izquierda.hombro, i), p(PUNTOS.derecha.hombro, i));
  const tronco = (i) => { const [a, b] = [hombro(i), cadera(i)]; return a && b ? distancia(a, b) : null; };
  const pie = (lado, i) => { const [a, b] = [p(PUNTOS[lado].talon, i), p(PUNTOS[lado].punta, i)]; return a && b ? Math.max(a.y, b.y) : (a ?? b)?.y ?? null; };
  const bajo = (i) => { const ys = LADOS.map((l) => pie(l, i)).filter((y) => y !== null); return ys.length ? Math.max(...ys) : null; };
  const estimado = (n, i) => s.estimado(n, i);
  // Solo lo visto en ese cuadro: lo rellenado entre detecciones lejanas puede inventar un salto.
  const caderaVista = (i) => medio(s.punto(PUNTOS.izquierda.cadera, i), s.punto(PUNTOS.derecha.cadera, i));
  const troncoVisto = (i) => { const [a, b] = [medio(s.punto(PUNTOS.izquierda.hombro, i), s.punto(PUNTOS.derecha.hombro, i)), caderaVista(i)]; return a && b ? distancia(a, b) : null; };
  return { p, cadera, hombro, tronco, pie, bajo, estimado, caderaVista, troncoVisto };
}

// Tronco local de referencia: mediana alrededor de i, para que un cuadro raro no lo cambie.
function troncoCerca(a, s, i) {
  const v = [];
  for (let k = Math.max(0, i - 4); k <= Math.min(s.t.length - 1, i + 4); k += 1) { const x = a.tronco(k); if (x) v.push(x); }
  return mediana(v);
}

// La cumbre del salto: la cadera más alta con la subida más grande respecto del medio segundo previo.
function buscarCumbre(s, a, suelta) {
  let mejor = null;
  for (let i = 0; i < s.t.length; i += 1) {
    const c = a.caderaVista(i);
    const tr = troncoCerca(a, s, i);
    if (!c || !tr || !a.troncoVisto(i)) continue;
    let baja = null;
    for (let k = i - 1; k >= 0 && s.t[i] - s.t[k] <= 0.6; k -= 1) {
      const q = a.caderaVista(k), tk = a.troncoVisto(k);
      // Si el tronco cambia mucho de largo, el cuerpo no es el mismo (o la detección falló): no compara.
      if (q && tk && Math.abs(tk - tr) <= CAMBIO_TRONCO * tr && (baja === null || q.y > baja)) baja = q.y;
    }
    if (baja === null) continue;
    const sube = (baja - c.y) / tr;
    // Cerca de la suelta vale más: es la bandeja y no un salto cualquiera.
    const peso = sube + (suelta !== null && Math.abs(s.t[i] - s.t[suelta]) < 0.4 ? 0.2 : 0);
    if (sube >= SALTO_MINIMO && (!mejor || peso > mejor.peso)) mejor = { indice: i, sube, peso };
  }
  return mejor;
}

// Último cuadro con un pie apoyado antes de la cumbre, y primer apoyo después.
function buscarApoyos(s, a, cumbre) {
  const tr = troncoCerca(a, s, cumbre);
  const arriba = a.bajo(cumbre);
  if (!tr || arriba === null) return null;
  let despegue = null;
  for (let i = cumbre - 1; i >= 1 && s.t[cumbre] - s.t[i] <= 1.0; i -= 1) {
    const [y, antes] = [a.bajo(i), a.bajo(i - 1)];
    if (y === null || antes === null) continue;
    if (y - arriba >= 0.3 * tr && Math.abs(y - antes) <= QUIETO * tr * (s.t[i] - s.t[i - 1])) { despegue = i; break; }
  }
  let caida = null;
  // Hasta 3 s: si la caída llega más tarde, el control del vuelo avisa (cámara lenta o salto mal ubicado).
  for (let j = cumbre + 1; j < s.t.length - 1 && s.t[j] - s.t[cumbre] <= 3.0; j += 1) {
    const [y, despues] = [a.bajo(j), a.bajo(j + 1)];
    if (y === null || despues === null) continue;
    if (y - arriba >= 0.3 * tr && despues - y <= QUIETO * tr * (s.t[j + 1] - s.t[j])) { caida = j; break; }
  }
  // Si el pie ya venía subiendo, el despegue fue antes: el último cuadro con el pie a la altura del piso
  // (el punto más bajo del medio segundo previo). Pasa sobre todo en cámara lenta, donde el pie sube de a poco.
  if (despegue !== null) {
    let piso = null;
    for (let i = despegue; i >= 0 && s.t[despegue] - s.t[i] <= 0.5; i -= 1) { const y = a.bajo(i); if (y !== null && (piso === null || y > piso)) piso = y; }
    while (despegue > 0 && s.t[cumbre] - s.t[despegue] <= 1.0) {
      const y = a.bajo(despegue);
      if (y === null || y >= piso - EN_EL_PISO * tr) break;
      despegue -= 1;
    }
  }
  return { despegue, caida, tr };
}

// La mano que lleva la pelota en el salto: la muñeca más cerca de la pelota vista alrededor de la cumbre.
// El detector de la mano del tiro libre puede equivocarse de frente o con la bandeja de poder. → 'izquierda' | 'derecha' | null
export function manoDeLaBandeja(s, cumbre) {
  const d = { izquierda: [], derecha: [] };
  for (let i = 0; i < s.t.length; i += 1) {
    if (s.t[i] < s.t[cumbre] - 0.3 || s.t[i] > s.t[cumbre] + 0.2) continue;
    const p = s.pelota(i);
    if (!p || p.estimado) continue;
    for (const l of LADOS) { const m = s.punto(PUNTOS[l].muneca, i); if (m) d[l].push(distancia(p, m)); }
  }
  const [mi, md] = LADOS.map((l) => (d[l].length >= 3 ? mediana(d[l]) : null));
  if (mi === null || md === null) return null;
  return mi < MANO_CLARA * md ? 'izquierda' : md < MANO_CLARA * mi ? 'derecha' : null;
}

// Sin pies a la vista: despegue = la cadera más baja del medio segundo antes de la cumbre (el último impulso);
// caída = la cadera vuelve cerca de esa altura después de lo más alto. Es una estimación.
function apoyosPorCadera(s, a, cumbre) {
  const tr = troncoCerca(a, s, cumbre);
  if (!tr) return null;
  let despegue = null;
  for (let i = cumbre - 1; i >= 0 && s.t[cumbre] - s.t[i] <= 0.6; i -= 1) {
    const c = a.caderaVista(i);
    if (c && (despegue === null || c.y > a.caderaVista(despegue).y)) despegue = i;
  }
  if (despegue === null) return null;
  const base = a.caderaVista(despegue).y;
  let alto = cumbre;
  let caida = null;
  for (let j = cumbre + 1; j < s.t.length && s.t[j] - s.t[cumbre] <= 3; j += 1) {
    const c = a.caderaVista(j);
    if (!c) continue;
    if (c.y < a.caderaVista(alto)?.y) alto = j;
    else if (c.y >= base - 0.25 * tr) { caida = j; break; }
  }
  return { despegue, caida, tr };
}

// → eventos de la bandeja, o {motivo}
export function eventosBandeja(s) {
  if (!s.tronco || s.t.length < 10) return { motivo: `No se ve bien al jugador. ${COMO_FILMAR}` };
  const a = ayudas(s);
  const lib = liberacionDe(s);
  const cumbre = buscarCumbre(s, a, lib?.cuadro ?? null);
  if (!cumbre) return { motivo: `No se distingue el salto de la bandeja. ${COMO_FILMAR}` };
  // Con los pies a la vista, el despegue y la caída salen de los pies. Si no se ven (fuera del cuadro, tapados,
  // jugador lejos), salen de la cadera: se mide igual lo que se ve y se avisa que lo demás se estimó.
  let apoyos = buscarApoyos(s, a, cumbre.indice);
  const piesVistos = (d) => {
    let vistos = 0, total = 0;
    for (let i = Math.max(0, d - 5); i <= Math.min(s.t.length - 1, d + 5); i += 1) {
      for (const l of LADOS) for (const n of ['talon', 'punta', 'tobillo']) { total += 1; if (!s.estimado(PUNTOS[l][n], i)) vistos += 1; }
    }
    return vistos >= PIES_VISTOS * total;
  };
  const sinPies = !apoyos?.despegue || !piesVistos(apoyos.despegue);
  if (sinPies) apoyos = apoyosPorCadera(s, a, cumbre.indice);
  if (!apoyos?.despegue) return { motivo: `No se distingue el salto: no se ven los pies y la cadera no alcanza para ubicarlo. ${COMO_FILMAR}` };
  const { despegue, tr } = apoyos;
  const caida = apoyos.caida;
  // Un salto sube en menos de un segundo y vuela menos de uno: más que eso es cámara lenta, o un salto mal ubicado.
  // Lo más alto de verdad: la cadera puede seguir subiendo después de la cumbre (en cámara lenta, durante segundos).
  let tope = cumbre.indice, yTope = a.caderaVista(tope)?.y ?? Infinity;
  for (let i = cumbre.indice + 1; i < s.t.length && s.t[i] - s.t[cumbre.indice] <= 3; i += 1) {
    const c = a.caderaVista(i);
    if (!c) continue;
    if (c.y < yTope) { tope = i; yTope = c.y; } else if (c.y > yTope + 0.15 * tr) break;
  }
  if (s.t[tope] - s.t[despegue] > SUBIDA_MAXIMA || (caida !== null && s.t[caida] - s.t[despegue] > VUELO_MAXIMO)) {
    return { lenta: true, motivo: `El salto dura más de lo posible. Si el video está en cámara lenta, usá el original a velocidad normal. Si no, puede que la cámara se haya movido o que el jugador se vea muy chico. ${COMO_FILMAR}` };
  }

  // Pie de despegue: el más bajo en el último cuadro de apoyo. Control: la otra rodilla es la que sube.
  const [yi, yd] = [a.pie('izquierda', despegue), a.pie('derecha', despegue)];
  // Dos pies: alrededor del despegue los pies y las rodillas suben juntos. Con un pie, la rodilla libre se separa.
  const juntos = (f) => { const v = []; for (let i = Math.max(0, despegue - Math.round(0.15 / s.intervalo)); i <= Math.min(s.t.length - 1, despegue + Math.round(0.25 / s.intervalo)); i += 1) { const d = f(i); if (d !== null) v.push(Math.abs(d)); } return v.length >= 3 ? mediana(v) : null; };
  const difPies = juntos((i) => { const [x, y] = [a.pie('izquierda', i), a.pie('derecha', i)]; return x !== null && y !== null ? (x - y) / tr : null; });
  const difRodillas = juntos((i) => { const [x, y] = LADOS.map((l) => a.p(PUNTOS[l].rodilla, i)?.y ?? null); return x !== null && y !== null ? (x - y) / tr : null; });
  const dosPies = sinPies ? (difRodillas !== null && difRodillas <= DOS_PIES_VENTANA)
    : difPies !== null && difRodillas !== null ? difPies <= DOS_PIES_VENTANA && difRodillas <= DOS_PIES_VENTANA
      : yi !== null && yd !== null && Math.abs(yi - yd) <= DOS_PIES * tr;
  const rodillas = LADOS.map((l) => a.p(PUNTOS[l].rodilla, cumbre.indice)?.y ?? null);
  const subeLibre = rodillas.every((y) => y !== null) ? (rodillas[0] < rodillas[1] ? 'izquierda' : 'derecha') : null;
  // Sin pies, el pie de despegue se deduce de la rodilla que sube: es el otro.
  const pieDespegue = sinPies ? (subeLibre ? otraMano(subeLibre) : null)
    : yi === null ? 'derecha' : yd === null ? 'izquierda' : (yd > yi ? 'derecha' : 'izquierda');
  const pieDudoso = sinPies || yi === null || yd === null || subeLibre === null || subeLibre === pieDespegue;

  // Suelta: la de la pelota si cae en el vuelo; si no, la muñeca más alta (estimada).
  const fin = caida ?? Math.min(s.t.length - 1, cumbre.indice + Math.round(0.5 / s.intervalo));
  let suelta = lib && lib.cuadro >= despegue && lib.cuadro <= fin + 2 && Math.abs(s.t[lib.cuadro] - s.t[cumbre.indice]) <= SUELTA_CERCA ? { cuadro: lib.cuadro, metodo: lib.metodo } : null;
  if (!suelta) {
    let k = null;
    for (let i = despegue; i <= fin; i += 1) { const m = a.p(s.lado.muneca, i); if (m && (k === null || m.y < a.p(s.lado.muneca, k).y)) k = i; }
    suelta = k === null ? null : { cuadro: k, metodo: 'brazo' };
  }

  // Apoyo del pie de despegue: hacia atrás mientras ese pie siga abajo.
  let apoyo = despegue;
  // Se corta cuando ese pie se mueve de verdad (también si baja: el jugador puede acercarse a la cámara).
  for (let i = despegue - 1; i >= 0 && s.t[despegue] - s.t[i] <= 0.5 && pieDespegue; i -= 1) { const y = a.pie(pieDespegue, i); if (y === null || Math.abs(y - a.pie(pieDespegue, despegue)) > 0.12 * tr) break; apoyo = i; }

  // Recogida: la pelota llega a las manos y no se separa hasta la suelta. Sin pelota, se estima.
  let recogida = null;
  let recogidaVista = false;
  for (let i = apoyo; i >= 0 && s.t[apoyo] - s.t[i] <= 1.2; i -= 1) {
    const b = s.pelota(i);
    if (!b) continue;
    const cerca = LADOS.some((l) => { const m = a.p(PUNTOS[l].muneca, i); return m && distancia(m, b) <= 0.8 * tr; });
    if (!cerca) break;
    recogida = i;
    recogidaVista = true;
  }
  if (recogida === null) recogida = Math.max(0, s.t.findIndex((t) => t >= s.t[apoyo] - 0.5));

  // Hacia dónde va: el avance de la cadera en el medio segundo previo al despegue.
  const antes = s.t.findIndex((t) => t >= s.t[despegue] - 0.5);
  const [c0, c1] = [a.cadera(Math.max(0, antes)), a.cadera(despegue)];
  const signo = c0 && c1 && Math.abs(c1.x - c0.x) > 0.2 * tr ? Math.sign(c1.x - c0.x) : 0;

  return {
    cumbre: cumbre.indice, subida: s.t[tope] - s.t[despegue], despegue, caida, apoyo, recogida, recogidaVista, suelta, dosPies, pieDespegue, pieDudoso, signo, tronco: tr,
    mano: s.mano, manoEstimada: suelta?.metodo === 'brazo', sinPies,
  };
}

// Las cinco fases de la ficha, con la misma forma que las del tiro libre.
export function fasesBandeja(s, e) {
  const fases = [];
  const poner = (fase, a, b) => { if (a !== null && b !== null && a <= b) fases.push({ fase, inicio: s.t[a], fin: s.t[b], inicio_cuadro: a, fin_cuadro: b }); };
  poner('aproximacion', 0, Math.max(0, e.recogida - 1));
  poner('pasos', e.recogida, Math.max(e.recogida, e.apoyo - 1));
  poner('despegue', e.apoyo, e.despegue);
  const ultimo = s.t.length - 1;
  poner('elevacion_suelta', Math.min(ultimo, e.despegue + 1), e.caida === null ? ultimo : Math.max(e.despegue + 1, e.caida - 1));
  if (e.caida !== null) {
    let fin = e.caida;
    while (fin < ultimo && s.t[fin + 1] <= s.t[e.caida] + 1.5) fin += 1;
    poner('caida', e.caida, fin);
  }
  return fases;
}

const geometria = (tipo, lista, tamano) => ({
  tipo, puntos: lista.map(({ nombre, p, indice = null }) => ({ indice, nombre, x: p.x / tamano.ancho, y: p.y / tamano.alto })),
  segmentos: tipo === 'angulo' ? [[0, 1], [1, 2]] : [[0, 1]],
});

// Inclinación del tronco respecto de la vertical. signo: hacia dónde va (positivo = hacia el aro).
function inclinacion(a, i, signo) {
  const [h, c] = [a.hombro(i), a.cadera(i)];
  if (!h || !c) return null;
  const v = angulo(h, c, { x: c.x, y: c.y - 1 });
  return v === null ? null : { modulo: v, valor: signo ? v * (Math.sign(h.x - c.x) * signo || 1) : v, h, c };
}
const geometriaTronco = (r, tr, tamano) => geometria('angulo', [{ nombre: 'hombro', p: r.h }, { nombre: 'cadera', p: r.c }, { nombre: 'vertical', p: { x: r.c.x, y: r.c.y - 0.6 * tr } }], tamano);
const pierna = (lado) => [PUNTOS[lado].cadera, PUNTOS[lado].rodilla, PUNTOS[lado].tobillo];

// Cada medidor: {valor, indice, desde, hasta, indices, geometria, estimado} | {motivo} | null (sin base).
// ---- Volcada (ficha 0.3, variante bandeja_volcada): se reconoce, no se evalúa su técnica. ----
const VOLCADA_SIGUE = ['pasos_tras_recoger', 'equilibrio_caida', 'amortiguacion_caida'];
const VOLCADA_MOTIVO = 'Es una volcada: todavía no hay criterios técnicos para la volcada. Miramos los pasos y la caída.';
const VOLCADA_DUDOSA = 'No se pudo saber con seguridad si fue una volcada. Que entre en la imagen medio metro por encima del aro y que nada tape el aro.';
// → {es, dudosa}. V1: en los 0,3 s antes de soltar, 2 cuadros con la pelota >= 1 diámetro sobre el aro (altura en metros,
// con la escala de la pelota y el piso bajo el pie de despegue) y una muñeca a menos de 1 diámetro. V2: la pelota baja en la
// mano los 0,1 s antes y, en los 0,2 s siguientes, pasa por debajo del aro dentro de su ancho.
export function reconocerVolcada({ s, e, puntosVideo, aroM, diametroM }) {
  const no = { es: false, dudosa: false };
  const aro = puntosVideo.aro;
  if (!e.suelta || !aro || !aroM || !diametroM) return no;
  const a = ayudas(s);
  const piso = a.bajo(e.despegue);
  if (piso === null) return no;
  const t0 = s.t[e.suelta.cuadro];
  let arriba = 0, estimada = false;
  for (let i = 0; i < s.t.length; i += 1) {
    if (!enVentana(s, i, t0 - 0.3, t0)) continue;
    const b = s.pelota(i);
    if (!b || !b.radio) continue;
    const pxm = (2 * b.radio) / diametroM;
    const altura = (piso - b.y) / pxm;
    const cerca = LADOS.some((l) => { const m = s.punto(PUNTOS[l].muneca, i); return m && distancia(m, b) < 2 * b.radio; });
    if (altura >= aroM + diametroM && cerca) { arriba += 1; estimada ||= b.estimado; }
  }
  if (arriba < 2) return no;
  // V2: baja en la mano y entra.
  const antes = s.pelota(s.t.findIndex((x) => x >= t0 - 0.1)), en = s.pelota(e.suelta.cuadro);
  if (!antes || !en || !(en.y > antes.y)) return no;
  const ax = aro.x * puntosVideo.ancho, ay = aro.y * puntosVideo.alto, medioAncho = (aro.ancho ?? 0) * puntosVideo.ancho / 2;
  let entra = false;
  for (let i = e.suelta.cuadro; i < s.t.length && s.t[i] <= t0 + 0.2; i += 1) {
    const b = s.pelota(i);
    if (b && b.y > ay && Math.abs(b.x - ax) <= medioAncho + b.radio) { entra = true; estimada ||= b.estimado; break; }
  }
  if (!entra) return no;
  // Con la pelota o el aro estimados, certeza máxima 0,5: dudosa.
  return estimada || aro.estimado ? { es: false, dudosa: true } : { es: true, dudosa: false };
}

const MEDIDORES = {
  pasos_tras_recoger() {
    // Ficha: medibilidad baja. Un cuadro de diferencia cambia el conteo, y con una sola cámara el pie lejano se tapa.
    return { motivo: 'Contar los pasos todavía no es confiable con una sola cámara: se va a mostrar más adelante. No es un problema del video.', noVideo: true };
  },

  pie_despegue({ e, s }) {
    if (e.dosPies) return { motivo: 'Despegó con los dos pies: es otra forma de terminar y no se juzga acá. No es un error del video.', noVideo: true };
    if (!e.pieDespegue) return { motivo: `No se ven los pies ni se distingue qué rodilla sube, así que no se sabe con qué pie despegó. ${COMO_FILMAR}` };
    const valor = e.pieDespegue !== e.mano ? 1 : 0;
    const p = PUNTOS[e.pieDespegue];
    return { valor, indice: e.despegue, desde: e.despegue, hasta: e.despegue, indices: [p.tobillo, p.rodilla, s.lado.muneca], estimado: e.pieDudoso || e.manoEstimada, geometria: null };
  },

  tronco_despegue({ e, a, s, tamano }) {
    if (!e.signo) return { motivo: `No se distingue hacia dónde corre el jugador. ${COMO_FILMAR}` };
    const r = inclinacion(a, e.despegue, e.signo);
    if (!r) return null;
    return { valor: redondear(r.valor, 0), indice: e.despegue, desde: e.despegue, hasta: e.despegue, indices: [PUNTOS.izquierda.hombro, PUNTOS.derecha.hombro, PUNTOS.izquierda.cadera, PUNTOS.derecha.cadera], geometria: geometriaTronco(r, e.tronco, tamano), estimado: false };
  },

  impulso_despegue({ e, a, s, tamano }) {
    const base = a.cadera(e.despegue);
    const tr = a.tronco(e.despegue);
    if (!base || !tr) return null;
    const fin = e.caida ?? s.t.length - 1;
    let k = null;
    for (let i = e.despegue; i <= fin; i += 1) { const c = a.cadera(i); if (c && (k === null || c.y < a.cadera(k).y)) k = i; }
    if (k === null) return null;
    const alto = a.cadera(k);
    return {
      valor: redondear((base.y - alto.y) / tr, 2), indice: k, desde: e.despegue, hasta: fin, indices: [PUNTOS.izquierda.cadera, PUNTOS.derecha.cadera],
      // La cámara que acompaña al jugador puede sumar o restar subida.
      estimado: e.caida === null,
      geometria: geometria('altura', [{ nombre: 'cadera', p: base }, { nombre: 'cadera_arriba', p: alto }], tamano),
    };
  },

  rodilla_libre({ e, a, s, tamano }) {
    if (e.dosPies) return { motivo: 'Despegó con los dos pies: es otra forma de terminar y no se juzga acá. No es un error del video.', noVideo: true };
    if (!e.suelta) return { motivo: `No se distingue cuándo suelta la pelota. ${COMO_FILMAR}` };
    if (!e.pieDespegue) return { motivo: `No se distingue qué rodilla sube. ${COMO_FILMAR}` };
    const libre = otraMano(e.pieDespegue);
    const [hombro, cadera, rodilla] = [PUNTOS[libre].hombro, PUNTOS[libre].cadera, PUNTOS[libre].rodilla];
    const hasta = s.t[e.suelta.cuadro] + 0.1;
    let mejor = null;
    for (let i = e.despegue; i < s.t.length && s.t[i] <= hasta + 1e-6; i += 1) {
      const [h, c, r] = [a.p(hombro, i), a.p(cadera, i), a.p(rodilla, i)];
      const v = h && c && r ? angulo(h, c, r) : null;
      if (v !== null && (!mejor || v < mejor.v)) mejor = { v, i, h, c, r };
    }
    if (!mejor) return null;
    return {
      valor: redondear(mejor.v, 0), indice: mejor.i, desde: e.despegue, hasta: Math.max(e.despegue, e.suelta.cuadro), indices: [hombro, cadera, rodilla], estimado: e.pieDudoso,
      geometria: geometria('angulo', [{ nombre: 'hombro', p: mejor.h, indice: hombro }, { nombre: 'cadera', p: mejor.c, indice: cadera }, { nombre: 'rodilla', p: mejor.r, indice: rodilla }], tamano),
    };
  },

  extension_brazo({ e, a, s, tamano }) {
    if (!e.suelta) return { motivo: `No se distingue cuándo suelta la pelota. ${COMO_FILMAR}` };
    const [hombro, codo, muneca] = [s.lado.hombro, s.lado.codo, s.lado.muneca];
    const t0 = s.t[e.suelta.cuadro];
    let mejor = null;
    for (let i = 0; i < s.t.length; i += 1) {
      if (!enVentana(s, i, t0 - 0.1, t0 + 0.2)) continue;
      const [h, c, m] = [a.p(hombro, i), a.p(codo, i), a.p(muneca, i)];
      const v = h && c && m ? angulo(h, c, m) : null;
      if (v !== null && (!mejor || v > mejor.v)) mejor = { v, i, h, c, m };
    }
    if (!mejor) return null;
    return {
      valor: redondear(mejor.v, 0), indice: mejor.i, desde: mejor.i, hasta: mejor.i, indices: [hombro, codo, muneca], estimado: e.manoEstimada,
      geometria: geometria('angulo', [{ nombre: 'hombro', p: mejor.h, indice: hombro }, { nombre: 'codo', p: mejor.c, indice: codo }, { nombre: 'muneca', p: mejor.m, indice: muneca }], tamano),
    };
  },

  // ---- La mano al soltar (ficha 0.3) ----
  // Ángulo entre la vertical hacia arriba y muñeca → pelota, positivo hacia el aro. 0 = pelota encima de la mano;
  // 90 = a la altura de la muñeca (mano al costado); más de 90 = pelota debajo (mano encima). No necesita los dedos.
  mano_bajo_pelota({ e, s }) {
    if (!e.suelta) return { motivo: `No se distingue cuándo suelta la pelota. ${COMO_FILMAR}` };
    if (!e.signo) return { motivo: `No se distingue hacia dónde corre el jugador. ${COMO_FILMAR}` };
    const muneca = PUNTOS[e.mano].muneca, t0 = s.t[e.suelta.cuadro];
    const valores = [];
    let k = null;
    for (let i = 0; i < s.t.length; i += 1) {
      if (!enVentana(s, i, t0 - 0.15, t0)) continue;
      const b = s.pelota(i), m = s.punto(muneca, i);
      if (!b || b.estimado || !m) continue;
      valores.push(Math.atan2((b.x - m.x) * e.signo, -(b.y - m.y)) * 180 / Math.PI);
      k = i;
    }
    if (valores.length < 2) return { motivo: `No se ve bien la pelota en la mano justo antes de soltarla. ${COMO_FILMAR}` };
    return { valor: redondear(mediana(valores), 0), indice: k, desde: k, hasta: k, indices: [muneca], estimado: e.manoEstimada, geometria: null };
  },

  // Codo-muñeca-nudillo del dedo medio: el mínimo entre la suelta y 0,15 s después. Sin el modelo de la mano, el nudillo
  // se reemplaza por el medio entre índice y meñique del cuerpo y queda estimado.
  muneca_suelta({ e, s }) {
    if (!e.suelta) return { motivo: `No se distingue cuándo suelta la pelota. ${COMO_FILMAR}` };
    if (!e.signo) return { motivo: `No se distingue hacia dónde corre el jugador. ${COMO_FILMAR}` };
    // La suelta tiene que verse por la pelota: si se estimó por el brazo, el instante es dudoso y la ventana también.
    if (e.suelta.metodo === 'brazo') return { motivo: `No se ve la pelota salir de la mano, así que no se sabe el instante justo de la suelta y no se puede medir la muñeca. ${COMO_FILMAR}` };
    const P = PUNTOS[e.mano], t0 = s.t[e.suelta.cuadro];
    let mejor = null, estimado = false;
    const largos = [];
    for (let i = 0; i < s.t.length; i += 1) {
      if (!enVentana(s, i, t0, t0 + 0.15)) continue;
      const c = s.punto(P.codo, i), m = s.punto(P.muneca, i);
      if (!c || !m) continue;
      const h21 = s.mano === e.mano ? s.mano21?.(i) : null;
      let n = null, est = false;
      if (h21 && !h21.estimado && h21.confianza >= 0.5 && distancia(h21.puntos[0], m) < 0.5 * e.tronco) n = h21.puntos[9];
      else { const [ix, me] = [s.punto(P.indice, i), s.punto(P.menique, i)]; if (ix && me) { n = medio(ix, me); est = true; } }
      if (!n) continue;
      largos.push(distancia(m, n));
      // Solo es flexión si la punta de la mano va hacia el tablero respecto de la línea codo-muñeca.
      const cruz = ((m.x - c.x) * (n.y - m.y) - (m.y - c.y) * (n.x - m.x)) * e.signo;
      const v = cruz < 0 ? angulo(c, m, n) : 180;
      if (!mejor || v < mejor.v) { mejor = { v, i }; estimado = est; }
    }
    if (!mejor) return { motivo: `No se ve bien la mano al soltar. ${COMO_FILMAR}` };
    // Ficha: 3 píxeles de error sobre 15 de mano son unos 11°, casi la tolerancia. Con la mano más chica, el ángulo es ruido.
    const largo = mediana(largos);
    if (largo < MANO_MIN_PX) return { motivo: `La mano se ve muy chica en el video (unos ${Math.round(largo)} píxeles de la muñeca a los nudillos) para medir la muñeca. Filmá en mayor resolución o un poco más cerca, sin dejar de ver el aro y los pasos.` };
    return { valor: redondear(mejor.v, 0), indice: mejor.i, desde: mejor.i, hasta: mejor.i, indices: [P.codo, P.muneca], estimado: estimado || e.manoEstimada, geometria: null };
  },

  // Mano que no suelta: % de cuadros (con esa muñeca vista) más alta que su hombro o cerca de la pelota, del despegue
  // a 0,1 s antes de soltar.
  mano_libre_arriba({ e, s }) {
    if (!e.suelta) return { motivo: `No se distingue cuándo suelta la pelota. ${COMO_FILMAR}` };
    const libre = PUNTOS[otraMano(e.mano)], t0 = s.t[e.suelta.cuadro], t1 = s.t[e.despegue];
    let total = 0, vistos = 0, arriba = 0, k = null;
    for (let i = 0; i < s.t.length; i += 1) {
      if (!enVentana(s, i, t1, t0 - 0.1)) continue;
      total += 1;
      const m = s.punto(libre.muneca, i), h = s.punto(libre.hombro, i);
      if (!m || !h || s.visibilidad(libre.muneca, i) < 0.5) continue;
      vistos += 1; k ??= i;
      const b = s.pelota(i);
      if (m.y < h.y || (b && !b.estimado && distancia(m, b) < 3 * b.radio)) arriba += 1;
    }
    if (!total || vistos < total / 2) return { motivo: 'La mano que no tira quedó tapada por el cuerpo o la pelota. Se ve mejor si la cámara está del lado de esa mano.' };
    return { valor: redondear(100 * arriba / vistos, 0), indice: k, desde: k, hasta: k, indices: [libre.muneca, libre.hombro], estimado: false, geometria: null };
  },

  mirada_tablero({ e, s, puntosVideo }) {
    const aro = puntosVideo.aro;
    if (!aro || aro.estimado) return { motivo: `No se ve el aro, y sin él no se puede saber si la cara apunta al tablero. ${COMO_FILMAR}` };
    if (!e.suelta) return { motivo: `No se distingue cuándo suelta la pelota. ${COMO_FILMAR}` };
    // En la bandeja la mano suelta cerca del aro. Si el aro ubicado queda lejos, la cámara se movió o es otro aro.
    const mano = s.punto(s.lado.muneca, e.suelta.cuadro) ?? s.amplia.punto(s.lado.muneca, e.suelta.cuadro);
    const centro = { x: aro.x * puntosVideo.ancho, y: aro.y * puntosVideo.alto };
    if (!mano || distancia(mano, centro) > ARO_CERCA * e.tronco) return { motivo: `El aro no queda cerca de la mano al soltar: puede que la cámara se haya movido. ${COMO_FILMAR}` };
    const t0 = s.t[e.suelta.cuadro];
    const valores = [];
    let k = null;
    for (let i = 0; i < s.t.length; i += 1) {
      const m = puntosVideo.cuadros[i].mirada;
      if (!m || !enVentana(s, i, t0 - 0.1, t0 + 0.1)) continue;
      const [ax, ay] = [aro.x * puntosVideo.ancho - m.x * puntosVideo.ancho, aro.y * puntosVideo.alto - m.y * puntosVideo.alto];
      const dif = Math.abs(Math.atan2(m.dy, m.dx) - Math.atan2(ay, ax)) * 180 / Math.PI;
      valores.push(Math.min(dif, 360 - dif));
      k = i;
    }
    if (!valores.length) return { motivo: `No se distingue la cara en el momento de soltar. ${COMO_FILMAR}` };
    return { valor: redondear(mediana(valores), 0), indice: k, desde: k, hasta: k, indices: [0, s.lado.ojo, s.lado.oreja], estimado: puntosVideo.cuadros[k].mirada.estimado, geometria: null };
  },

  equilibrio_caida({ e, a, s, tamano }) {
    if (e.caida === null) return { motivo: `No se ve la caída: el video termina o el jugador sale del cuadro. ${COMO_FILMAR}` };
    const hasta = s.t[e.caida] + CAIDA;
    let mejor = null;
    let ultimo = e.caida;
    for (let i = e.caida; i < s.t.length && s.t[i] <= hasta + 1e-6; i += 1) {
      ultimo = i;
      const r = inclinacion(a, i, 0);
      if (r && (!mejor || r.modulo > mejor.r.modulo)) mejor = { r, i };
    }
    if (!mejor) return null;
    return {
      valor: redondear(mejor.r.modulo, 0), indice: mejor.i, desde: e.caida, hasta: ultimo, indices: [PUNTOS.izquierda.hombro, PUNTOS.derecha.hombro, PUNTOS.izquierda.cadera, PUNTOS.derecha.cadera],
      estimado: s.t[ultimo] < hasta - 0.1, geometria: geometriaTronco(mejor.r, e.tronco, tamano),
    };
  },

  amortiguacion_caida({ e, a, s, tamano }) {
    if (e.caida === null) return { motivo: `No se ve la caída: el video termina o el jugador sale del cuadro. ${COMO_FILMAR}` };
    // La pierna que apoya primero: el pie más bajo en el primer apoyo.
    const [yi, yd] = [a.pie('izquierda', e.caida), a.pie('derecha', e.caida)];
    const lado = yi === null ? 'derecha' : yd === null ? 'izquierda' : (yd > yi ? 'derecha' : 'izquierda');
    const [cad, rod, tob] = pierna(lado);
    const hasta = s.t[e.caida] + AMORTIGUA;
    let mejor = null;
    for (let i = e.caida; i < s.t.length && s.t[i] <= hasta + 1e-6; i += 1) {
      const [c, r, t] = [a.p(cad, i), a.p(rod, i), a.p(tob, i)];
      const v = c && r && t ? angulo(c, r, t) : null;
      if (v !== null && (!mejor || v < mejor.v)) mejor = { v, i, c, r, t };
    }
    if (!mejor) return null;
    return {
      valor: redondear(mejor.v, 0), indice: mejor.i, desde: e.caida, hasta: mejor.i, indices: [cad, rod, tob], estimado: yi === null || yd === null,
      geometria: geometria('angulo', [{ nombre: 'cadera', p: mejor.c, indice: cad }, { nombre: 'rodilla', p: mejor.r, indice: rod }, { nombre: 'tobillo', p: mejor.t, indice: tob }], tamano),
    };
  },
};
export const MEDIBLES_BANDEJA = Object.keys(MEDIDORES);

// → {valor, indice, confianza, confianza_detalle, estimado, geometria, alcanza} | {motivo, noVideo?}
export function medirBandeja(criterio, contexto) {
  const { s, e } = contexto;
  if (e.motivo) return { motivo: e.motivo };
  // Volcada: se reconoce y solo se miran los pasos y la caída.
  e.volcada ??= reconocerVolcada(contexto);
  if ((e.volcada.es || e.volcada.dudosa) && !VOLCADA_SIGUE.includes(criterio.criterio_id)) return e.volcada.es ? { motivo: VOLCADA_MOTIVO, noVideo: true } : { motivo: VOLCADA_DUDOSA };
  const r = MEDIDORES[criterio.criterio_id]({ ...contexto, a: ayudas(s) });
  if (!r) return { motivo: `No se ve bien esa parte del cuerpo en ese momento. ${COMO_FILMAR}` };
  if (r.motivo) return r;
  const metodo = criterio.requiere?.includes('salida') && e.suelta?.metodo === 'brazo' ? 'brazo' : 'pelota';
  const { confianza: producto, factores } = calcularConfianza(s, { indices: r.indices, indice: r.indice, desde: r.desde, hasta: r.hasta, camara: contexto.camara, metodo });
  const confianza = redondear(acotar(producto, 0, 1), 2);
  const estimado = Boolean(r.estimado) || r.indices.some((n) => s.estimado(n, r.indice)) || metodo === 'brazo' || confianza < contexto.confianzaMinima;
  return { valor: r.valor, indice: r.indice, confianza, confianza_detalle: { factores, tope: null }, estimado, geometria: r.geometria ?? null, alcanza: false };
}

// Datos que se muestran sin juzgar (ficha): los que hoy se pueden calcular con base.
export function datosBandeja(criterios, { s, e }, instante) {
  if (e.motivo) return [];
  const definir = (id) => criterios.datos_sin_juicio?.find((d) => d.id === id) ?? { id, nombre: id, unidad: '', aclaracion: null };
  const lista = [];
  const pie = e.dosPies ? 'los dos pies' : `pie ${e.pieDespegue}`;
  lista.push({ ...definir('mano_y_pie'), valor: `mano ${e.mano}, ${pie}`, momento: instante(e.despegue), estimado: e.pieDudoso || e.manoEstimada });
  if (e.volcada?.es) lista.push({ ...definir('variante'), valor: 'volcada', momento: instante(e.suelta.cuadro), estimado: false });
  // Velocidad de llegada en largos de tronco por segundo: la cámara que acompaña la reduce.
  const a = ayudas(s);
  const antes = s.t.findIndex((t) => t >= s.t[e.despegue] - 0.4);
  const [c0, c1] = [a.cadera(Math.max(0, antes)), a.cadera(e.despegue)];
  if (c0 && c1 && e.tronco) {
    lista.push({ ...definir('velocidad_llegada'), valor: redondear(Math.abs(c1.x - c0.x) / e.tronco / (s.t[e.despegue] - s.t[Math.max(0, antes)]), 1), momento: instante(e.despegue), estimado: true });
  }
  return lista;
}
