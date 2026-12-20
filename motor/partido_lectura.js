// Modo partido (docs/ejercicios/partido.md): lectura del video en el navegador.
// Por cuadro: personas (caja, 33 puntos en su recorte, color del torso), pelotas, aro y movimiento de la cámara.
// No guarda recortes ni caras: solo números. Lo que decide qué es cada jugada está en partido.js (funciones puras).
import { buscarAros } from './aro.js';
import { MOVIMIENTO, aGris, movimientoDeCuadro } from './movimiento.js';
import { ErrorGrowB } from './errores.js';
import { ventanasDeSuelta, sentadoPorPose } from './partido.js';

const url = (n) => new URL(`../vendor/mediapipe/${n}`, import.meta.url).href;
const lienzo = (ancho, alto) => Object.assign(document.createElement('canvas'), { width: ancho, height: alto });
// Copia un cuadrado del origen (lado s desde sx, sy) a un lienzo cuadrado de D. La parte que cae fuera del cuadro queda negra:
// se recorta a mano porque no todos los navegadores ubican bien un origen que se sale de la imagen.
function recortar(pincel, origen, sx, sy, s, D) {
  pincel.fillStyle = '#000'; pincel.fillRect(0, 0, D, D);
  const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(origen.width, sx + s), y1 = Math.min(origen.height, sy + s);
  if (x1 <= x0 || y1 <= y0) return;
  const k = D / s;
  pincel.drawImage(origen, x0, y0, x1 - x0, y1 - y0, (x0 - sx) * k, (y0 - sy) * k, (x1 - x0) * k, (y1 - y0) * k);
}

export const LECTURA = {
  cuadros_por_segundo: 8, // la ficha sugiere unos 10; 8 por costo en el celular [heurística]
  ancho_maximo: 1280,
  persona_minima: 0.08, // del lado corto del cuadro (sirve para video horizontal y vertical), para leer su color (ficha, equipos)
  pose_minima: 0.12, // del lado corto del cuadro, para leer su pose (ficha, tamano_personas)
  puntaje_persona: 0.3,
  puntaje_pelota: 0.05, // bajo a propósito, como en el tiro libre (PELOTA.puntaje): la elección se hace después con el recorrido
  lado_pose: 256,
  aro_cada: 4, // cuadros de la pasada rápida (medio segundo a 8 por segundo); 0 = no se busca. Tarda cerca de 1 s por búsqueda
  aro_minimo: 0.35, aro_holgura: 2, cuadros_movimiento: 15, // puntaje de un candidato a aro; el partido exige después que se repita en el mismo lugar [heurística]
  miniatura: [96, 54],
  corrimiento_maximo: 10, // píxeles de la miniatura
  lado_pelota: 3, // largos de tronco del recorte alrededor de las manos
  lado_pelota_min: 64, // píxeles
  cuadros_densos: 12, // por segundo, en la pasada detallada [heurística]
  cuadro_paso: 0.7, // separación máxima entre cuadrados de búsqueda, en lados del cuadrado [heurística]
  duracion_maxima: 30, // segundos por video (decisión del usuario)
};

const iou = (a, b) => {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y), x2 = Math.min(a.x + a.ancho, b.x + b.ancho), y2 = Math.min(a.y + a.alto, b.y + b.alto);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return i / (a.ancho * a.alto + b.ancho * b.alto - i);
};
const dentro = (a, b) => {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y), x2 = Math.min(a.x + a.ancho, b.x + b.ancho), y2 = Math.min(a.y + a.alto, b.y + b.alto);
  return Math.max(0, x2 - x1) * Math.max(0, y2 - y1) / Math.min(a.ancho * a.alto, b.ancho * b.alto);
};
const unir = (cajas, umbral) => {
  const salida = [];
  for (const c of [...cajas].sort((a, b) => b.confianza - a.confianza)) if (!salida.some((s) => iou(s, c) > umbral || dentro(s, c) > 0.8)) salida.push(c);
  return salida;
};

// sRGB → Lab (D65), para comparar colores de camiseta.
export function lab([r, g, b]) {
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const X = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), Y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), Z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)].map((v) => Math.round(v * 10) / 10);
}

// Color del torso: cuadrilátero hombros-caderas achicado un 20 % hacia el centro, mediana por canal.
function colorTorso(datos, ancho, alto, p) {
  const q = [11, 12, 24, 23].map((i) => p[i]);
  if (q.some((x) => !x || x.visibilidad < 0.5)) return null;
  const cx = q.reduce((n, x) => n + x.x, 0) / 4, cy = q.reduce((n, x) => n + x.y, 0) / 4;
  const c = q.map((x) => ({ x: cx + 0.8 * (x.x - cx), y: cy + 0.8 * (x.y - cy) }));
  const canales = [[], [], []];
  for (let i = 0; i <= 6; i += 1) for (let j = 0; j <= 6; j += 1) {
    const [u, v] = [i / 6, j / 6];
    const arriba = { x: c[0].x + u * (c[1].x - c[0].x), y: c[0].y + u * (c[1].y - c[0].y) };
    const abajo = { x: c[3].x + u * (c[2].x - c[3].x), y: c[3].y + u * (c[2].y - c[3].y) };
    const x = Math.round((arriba.x + v * (abajo.x - arriba.x)) * ancho), y = Math.round((arriba.y + v * (abajo.y - arriba.y)) * alto);
    if (x < 0 || y < 0 || x >= ancho || y >= alto) continue;
    const k = 4 * (y * ancho + x);
    for (let n = 0; n < 3; n += 1) canales[n].push(datos[k + n]);
  }
  if (canales[0].length < 10) return null;
  const med = (v) => { const o = [...v].sort((a, b) => a - b); return o[Math.floor(o.length / 2)]; };
  return lab(canales.map(med));
}

// Corrimiento del fondo entre dos miniaturas en gris (suma de diferencias absolutas). → {dx, dy} en píxeles de la miniatura
export function corrimiento(a, b, ancho, alto, maximo) {
  let mejor = { dx: 0, dy: 0, error: Infinity };
  for (let dy = -maximo; dy <= maximo; dy += 1) for (let dx = -maximo; dx <= maximo; dx += 1) {
    let suma = 0, n = 0;
    for (let y = maximo; y < alto - maximo; y += 2) for (let x = maximo; x < ancho - maximo; x += 2) {
      suma += Math.abs(a[y * ancho + x] - b[(y + dy) * ancho + x + dx]); n += 1;
    }
    const error = suma / n;
    if (error < mejor.error) mejor = { dx, dy, error };
  }
  return mejor;
}

// → {ancho, alto, duracion, cuadros: [{segundo, personas, pelotas, aros, camara}]}
export async function leerPartido(archivo, { alAvanzar = () => {}, senal } = {}) {
  let vision, files, pose, objetos;
  try {
    vision = await import(url('vision_bundle.mjs'));
    files = await vision.FilesetResolver.forVisionTasks(url('wasm'));
    pose = await vision.PoseLandmarker.createFromOptions(files, { canvas: document.createElement('canvas'), baseOptions: { modelAssetPath: url('pose_landmarker_lite.task'), delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1 });
    objetos = await vision.ObjectDetector.createFromOptions(files, { canvas: document.createElement('canvas'), baseOptions: { modelAssetPath: url('efficientdet_lite0.tflite'), delegate: 'CPU' }, runningMode: 'IMAGE', maxResults: 25, scoreThreshold: Math.min(LECTURA.puntaje_persona, LECTURA.puntaje_pelota), categoryAllowlist: ['person', 'sports ball'] });
  } catch (e) {
    console.error(e);
    throw new ErrorGrowB('modelo_no_disponible', 'No se pudo cargar el programa que detecta a los jugadores. Revisá la conexión, recargá la página y probá de nuevo.');
  }
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  const direccion = URL.createObjectURL(archivo);
  try {
    video.src = direccion;
    await new Promise((ok, mal) => { video.onloadeddata = ok; video.onerror = () => mal(new ErrorGrowB('video_ilegible', 'No se pudo abrir el video. Probá con otro archivo.')); });
    // Hasta 30 s por video (D-28). Si es más largo, se analizan los primeros 30 s y se avisa: la app tiene que aceptar
    // cualquier video (pedido del usuario).
    const duracion = Number.isFinite(video.duration) ? Math.min(video.duration, LECTURA.duracion_maxima) : video.duration;
    const recortado = Number.isFinite(video.duration) && video.duration > LECTURA.duracion_maxima + 0.5;
    const escala = Math.min(1, LECTURA.ancho_maximo / video.videoWidth);
    const [ancho, alto] = [Math.round(video.videoWidth * escala), Math.round(video.videoHeight * escala)];
    const completo = lienzo(ancho, alto), pincel = completo.getContext('2d', { willReadFrequently: true });
    const recorte = lienzo(LECTURA.lado_pose, LECTURA.lado_pose), pincelRecorte = recorte.getContext('2d');
    // Cuadrados donde se buscan también los objetos, para ver mejor lo chico: del lado corto del cuadro, repartidos a lo
    // largo del lado largo y superpuestos (horizontal: izquierda y derecha; vertical, celular parado: arriba, medio y abajo).
    const ladoCuadro = Math.min(ancho, alto), largo = Math.max(ancho, alto);
    const nCuadros = Math.max(1, Math.ceil((largo - ladoCuadro) / (LECTURA.cuadro_paso * ladoCuadro)) + 1);
    const cuadrados = Array.from({ length: nCuadros }, (_, k) => {
      const o = nCuadros === 1 ? 0 : Math.round(k * (largo - ladoCuadro) / (nCuadros - 1));
      return ancho >= alto ? [o, 0] : [0, o];
    });
    const mitad = lienzo(ladoCuadro, ladoCuadro), pincelMitad = mitad.getContext('2d');
    const recortePelota = lienzo(320, 320), pincelPelota = recortePelota.getContext('2d');
    const [mw, mh] = LECTURA.miniatura;
    const mini = lienzo(mw, mh), pincelMini = mini.getContext('2d', { willReadFrequently: true });
    const chico = lienzo(640, Math.round(640 * alto / ancho)), pincelChico = chico.getContext('2d', { willReadFrequently: true });
    let anterior = null;
    // Lee un instante del video. anterior: miniatura del cuadro previo de la misma pasada, para la cámara.
    // Pelota en el aire por movimiento (pasada propia): copia chica en gris.
    const movAlto = Math.round(MOVIMIENTO.ancho * alto / ancho);
    const movLienzo = lienzo(MOVIMIENTO.ancho, movAlto), movPincel = movLienzo.getContext('2d', { willReadFrequently: true });
    const leerCuadro = async (segundo, k) => {
      if (senal?.aborted) throw new ErrorGrowB('cancelado', 'Se canceló el análisis.');
      video.currentTime = segundo;
      await new Promise((ok) => { video.onseeked = ok; });
      pincel.drawImage(video, 0, 0, ancho, alto);
      // Objetos: el cuadro entero y dos cuadrados (izquierda y derecha), para ver mejor lo chico.
      const detectar = (fuente, ox, oy, k2) => objetos.detect(fuente).detections.map((d) => ({
        tipo: d.categories[0].categoryName, confianza: d.categories[0].score,
        x: ox + d.boundingBox.originX * k2, y: oy + d.boundingBox.originY * k2, ancho: d.boundingBox.width * k2, alto: d.boundingBox.height * k2,
      }));
      let vistos = detectar(completo, 0, 0, 1);
      for (const [ox, oy] of cuadrados) {
        pincelMitad.drawImage(completo, ox, oy, ladoCuadro, ladoCuadro, 0, 0, ladoCuadro, ladoCuadro);
        vistos = vistos.concat(detectar(mitad, ox, oy, 1));
      }
      const cajas = unir(vistos.filter((d) => d.tipo === 'person' && d.confianza >= LECTURA.puntaje_persona && d.alto >= LECTURA.persona_minima * Math.min(ancho, alto)), 0.4);
      let candidatasPelota = vistos.filter((d) => d.tipo === 'sports ball' && d.confianza >= LECTURA.puntaje_pelota);
      const datos = pincel.getImageData(0, 0, ancho, alto).data;
      const personas = [];
      for (const c of cajas) {
        let puntos = null;
        if (c.alto >= LECTURA.pose_minima * Math.min(ancho, alto)) {
          const lado = 1.25 * Math.max(c.ancho, c.alto);
          const [x0, y0] = [c.x + c.ancho / 2 - lado / 2, c.y + c.alto / 2 - lado / 2];
          recortar(pincelRecorte, completo, x0, y0, lado, LECTURA.lado_pose);
          const r = pose.detect(recorte);
          const l = r.landmarks[0];
          if (l?.length === 33) puntos = l.map((p) => ({ x: (x0 + p.x * lado) / ancho, y: (y0 + p.y * lado) / alto, visibilidad: Math.round((p.visibility ?? 0) * 100) / 100 }));
        }
        // La pelota, cuando importa, está cerca de las manos: se busca también en un recorte alrededor de ellas.
        // No en el público sentado: no juega.
        const sentado = sentadoPorPose(puntos);
        if (puntos && !sentado) {
          const tr = Math.hypot((puntos[11].x + puntos[12].x - puntos[23].x - puntos[24].x) / 2 * ancho, (puntos[11].y + puntos[12].y - puntos[23].y - puntos[24].y) / 2 * alto);
          const manos = [15, 16].map((i) => puntos[i]);
          const mx = (manos[0].x + manos[1].x) / 2 * ancho, my = (manos[0].y + manos[1].y) / 2 * alto;
          const lado = Math.max(LECTURA.lado_pelota_min, LECTURA.lado_pelota * tr);
          recortar(pincelPelota, completo, mx - lado / 2, my - lado / 2, lado, 320);
          candidatasPelota = candidatasPelota.concat(detectar(recortePelota, mx - lado / 2, my - lado / 2, lado / 320).filter((d) => d.tipo === 'sports ball' && d.confianza >= LECTURA.puntaje_pelota));
        }
        personas.push({ caja: { x: c.x / ancho, y: c.y / alto, ancho: c.ancho / ancho, alto: c.alto / alto }, confianza: Math.round(c.confianza * 100) / 100, puntos, sentado, color: puntos ? colorTorso(datos, ancho, alto, puntos) : null });
      }
      const pelotas = unir(candidatasPelota, 0.3).slice(0, 6)
        .map((d) => ({ x: (d.x + d.ancho / 2) / ancho, y: (d.y + d.alto / 2) / alto, radio: (d.ancho + d.alto) / 4 / ancho, confianza: Math.round(d.confianza * 100) / 100 }));
      // Aros: cada pocos cuadros, en una copia chica, sin mirar sobre las personas (una camiseta roja no es un aro).
      // Se guardan todos los candidatos: el partido decide después cuáles se repiten en el mismo lugar de la cancha.
      let aros = null;
      if (LECTURA.aro_cada && k % LECTURA.aro_cada === 0) {
        pincelChico.drawImage(completo, 0, 0, chico.width, chico.height);
        const troncos = personas.filter((p) => p.puntos).map((p) => Math.hypot((p.puntos[11].x + p.puntos[12].x - p.puntos[23].x - p.puntos[24].x) / 2 * chico.width, (p.puntos[11].y + p.puntos[12].y - p.puntos[23].y - p.puntos[24].y) / 2 * chico.height));
        const tr = troncos.length ? troncos.sort((a, b) => a - b)[Math.floor(troncos.length / 2)] : Math.min(chico.width, chico.height) / 12;
        const excluir = personas.map((p) => ({ x1: p.caja.x * chico.width, y1: p.caja.y * chico.height, x2: (p.caja.x + p.caja.ancho) * chico.width, y2: (p.caja.y + p.caja.alto) * chico.height }));
        aros = buscarAros({ datos: pincelChico.getImageData(0, 0, chico.width, chico.height).data, ancho: chico.width, alto: chico.height, diametro: 0.5 * tr, excluir, holgura: LECTURA.aro_holgura }, LECTURA.aro_minimo);
      }
      // Cámara: corrimiento del fondo entre miniaturas.
      pincelMini.drawImage(completo, 0, 0, mw, mh);
      const m = pincelMini.getImageData(0, 0, mw, mh).data;
      const gris = new Float32Array(mw * mh);
      for (let i = 0; i < gris.length; i += 1) gris[i] = 0.3 * m[4 * i] + 0.59 * m[4 * i + 1] + 0.11 * m[4 * i + 2];
      const camara = anterior ? corrimiento(anterior, gris, mw, mh, LECTURA.corrimiento_maximo) : { dx: 0, dy: 0, error: 0 };
      anterior = gris;
      // Color del piso, junto a los pies: para no tomar el piso como color de camiseta (un jugador agachado).
      const piso = [];
      for (const pr of personas) {
        if (!pr.puntos) continue;
        for (const n of [27, 28]) {
          const q = pr.puntos[n];
          if (!q || q.visibilidad < 0.5) continue;
          for (const dx of [-0.03, 0.03]) {
            const x = Math.round((q.x + dx * pr.caja.alto) * ancho), y = Math.round((q.y + 0.02) * alto);
            if (x < 0 || y < 0 || x >= ancho || y >= alto) continue;
            const kk = 4 * (y * ancho + x);
            piso.push([datos[kk], datos[kk + 1], datos[kk + 2]]);
          }
        }
      }
      const medPiso = piso.length >= 3 ? lab([0, 1, 2].map((n) => piso.map((c) => c[n]).sort((x, y) => x - y)[Math.floor(piso.length / 2)])) : null;
      return { segundo, personas, pelotas, aros, piso: medPiso, camara: { dx: camara.dx / mw, dy: camara.dy / mh, error: Math.round(camara.error) } };
    };
    // Pasada rápida: todo el video.
    const paso = 1 / LECTURA.cuadros_por_segundo;
    const total = Math.floor(duracion / paso);
    const cuadros = [];
    for (let k = 0; k < total; k += 1) {
      cuadros.push(await leerCuadro(k * paso, k));
      alAvanzar({ etapa: 'partido', fraccion: 0.6 * (k + 1) / total });
    }
    const lectura = { ancho, alto, duracion, duracion_video: video.duration, recortado, cuadros_por_segundo: LECTURA.cuadros_por_segundo, cuadros, ventanas: [], movimiento: [] };
    // Pasada de la pelota por movimiento: todo el video, 15 cuadros por segundo, sin los modelos (barata). En la pasada
    // rápida la pelota viaja demasiado entre dos cuadros para seguir su vuelo. Las personas (dónde no buscar, el tamaño y
    // la línea de las cabezas) salen del cuadro más cercano de la pasada rápida.
    const pasoMov = 1 / LECTURA.cuadros_movimiento, totalMov = Math.floor(duracion / pasoMov);
    let grises = [];
    for (let k = 0; k < totalMov; k += 1) {
      if (senal?.aborted) throw new ErrorGrowB('cancelado', 'Se canceló el análisis.');
      const segundo = k * pasoMov;
      video.currentTime = segundo;
      await new Promise((ok) => { video.onseeked = ok; });
      movPincel.drawImage(video, 0, 0, MOVIMIENTO.ancho, movAlto);
      const gris = aGris(movPincel.getImageData(0, 0, MOVIMIENTO.ancho, movAlto).data, MOVIMIENTO.ancho, movAlto);
      const c = cuadros.length ? cuadros[Math.min(cuadros.length - 1, Math.round(segundo / paso))] : { personas: [] };
      const troncos = c.personas.filter((p) => p.puntos).map((p) => Math.hypot((p.puntos[11].x + p.puntos[12].x - p.puntos[23].x - p.puntos[24].x) / 2 * MOVIMIENTO.ancho, (p.puntos[11].y + p.puntos[12].y - p.puntos[23].y - p.puntos[24].y) / 2 * movAlto)).sort((a, b) => a - b);
      const cabezas = c.personas.map((p) => p.caja.y).sort((a, b) => a - b);
      const r = movimientoDeCuadro({
        actual: gris, previo: grises.at(-1), anterior: grises.at(-2), ancho: MOVIMIENTO.ancho, alto: movAlto,
        // Con un margen: la persona se mueve entre su cuadro y este.
        excluir: c.personas.map((p) => ({ x1: p.caja.x * MOVIMIENTO.ancho - 3, y1: p.caja.y * movAlto - 3, x2: (p.caja.x + p.caja.ancho) * MOVIMIENTO.ancho + 3, y2: (p.caja.y + p.caja.alto) * movAlto + 3 })),
        tope: cabezas.length ? cabezas[Math.floor(cabezas.length / 2)] * movAlto : movAlto, tronco: troncos.length ? troncos[Math.floor(troncos.length / 2)] : 0,
      });
      grises = [...grises, gris].slice(-2);
      const r3 = (v) => Math.round(v * 1000) / 1000;
      lectura.movimiento.push({ segundo: r3(segundo), manchas: r.manchas.map((m) => ({ x: r3(m.x), y: r3(m.y), radio: r3(m.radio), confianza: m.confianza })), camara: r.camara && { dx: r.camara.dx, dy: r.camara.dy } });
      alAvanzar({ etapa: 'partido', fraccion: 0.6 + 0.15 * (k + 1) / totalMov });
    }
    // Pasada detallada: solo alrededor de cada posible suelta.
    const tramos = ventanasDeSuelta(lectura, duracion);
    const totalDenso = tramos.reduce((n, [a, b]) => n + Math.floor((b - a) * LECTURA.cuadros_densos) + 1, 0);
    let hechos = 0;
    for (const [a, b] of tramos) {
      anterior = null;
      const v = [];
      for (let k = 0; a + k / LECTURA.cuadros_densos <= b; k += 1) {
        v.push(await leerCuadro(a + k / LECTURA.cuadros_densos, k));
        hechos += 1;
        alAvanzar({ etapa: 'partido', fraccion: 0.75 + 0.25 * hechos / Math.max(1, totalDenso) });
      }
      lectura.ventanas.push({ inicio: a, fin: b, cuadros_por_segundo: LECTURA.cuadros_densos, cuadros: v });
    }
    return lectura;
  } finally {
    URL.revokeObjectURL(direccion);
    pose?.close(); objetos?.close();
  }
}
