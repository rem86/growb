// MediaPipe desde web/vendor/: cuerpo y silueta (Pose Landmarker Full), pelota (EfficientDet-Lite0) y dedos (Hand Landmarker).
// No usa la red fuera de este sitio.
import { LEJANO, MANOS, PELOTA, PERSONAS_MAXIMAS } from './constantes.js';
import { ErrorGrowB } from './errores.js';
import { acotar } from './geometria.js';
import { empaquetar } from './silueta.js';

const url = (n) => new URL(`../vendor/mediapipe/${n}`, import.meta.url).href;
const lienzoDe = (ancho, alto) => Object.assign(document.createElement('canvas'), { width: ancho, height: alto });

export async function crearDetector() {
  let archivos;
  let vision;
  let PoseLandmarker;
  let pose;
  let objetos = null;
  let dedos = null;
  // Lienzo propio para cada modelo: el que la biblioteca crea por defecto (OffscreenCanvas)
  // no tiene WebGL en Safari 17.6 de macOS 12, y falla en el primer cuadro.
  // No usar setOptions() para cambiar numPoses: en ese Safari, rehacer el modelo lo interrumpe.
  const crearPose = (cuantas, opciones, modelo = 'full') => PoseLandmarker.createFromOptions(archivos, {
    canvas: document.createElement('canvas'),
    baseOptions: { modelAssetPath: url(`pose_landmarker_${modelo}.task`), delegate: 'CPU' },
    numPoses: cuantas, ...opciones,
  });
  const paraVideo = { runningMode: 'VIDEO', outputSegmentationMasks: true };
  try {
    vision = await import(url('vision_bundle.mjs'));
    ({ PoseLandmarker } = vision);
    archivos = await vision.FilesetResolver.forVisionTasks(url('wasm'));
    // Uno después del otro: la biblioteca usa una variable global mientras carga.
    pose = await crearPose(1, paraVideo);
    // Sin la pelota o sin los dedos se puede medir igual lo demás.
    objetos = await vision.ObjectDetector.createFromOptions(archivos, {
      canvas: document.createElement('canvas'),
      baseOptions: { modelAssetPath: url('efficientdet_lite0.tflite'), delegate: 'CPU' },
      runningMode: 'IMAGE', maxResults: 8, scoreThreshold: PELOTA.puntaje, categoryAllowlist: ['sports ball'],
    }).catch((e) => { console.error(e); return null; });
    dedos = await vision.HandLandmarker.createFromOptions(archivos, {
      canvas: document.createElement('canvas'),
      baseOptions: { modelAssetPath: url('hand_landmarker.task'), delegate: 'CPU' },
      runningMode: 'IMAGE', numHands: 2, minHandDetectionConfidence: MANOS.puntaje, minHandPresenceConfidence: MANOS.puntaje,
    }).catch((e) => { console.error(e); return null; });
  } catch (e) {
    console.error(e);
    throw new ErrorGrowB('modelo_no_disponible', 'No se pudo cargar el programa que detecta el cuerpo. Revisá la conexión, recargá la página y probá de nuevo.');
  }
  const recortes = { pelota: lienzoDe(PELOTA.entrada, PELOTA.entrada), mano: lienzoDe(MANOS.entrada, MANOS.entrada), cuerpo: lienzoDe(LEJANO.entrada, LEJANO.entrada) };
  const pinceles = Object.fromEntries(Object.entries(recortes).map(([n, l]) => [n, l.getContext('2d', { alpha: false })]));
  const recortar = (lienzo, destino, { x, y, lado }) => {
    const l = recortes[destino], pc = pinceles[destino];
    // La parte que cae fuera del cuadro queda negra: se recorta a mano porque no todos los navegadores
    // ubican bien un origen que se sale de la imagen.
    const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(lienzo.width, x + lado), y1 = Math.min(lienzo.height, y + lado);
    if (x0 !== x || y0 !== y || x1 !== x + lado || y1 !== y + lado) { pc.fillStyle = '#000'; pc.fillRect(0, 0, l.width, l.height); }
    if (x1 > x0 && y1 > y0) { const k = l.width / lado; pc.drawImage(lienzo, x0, y0, x1 - x0, y1 - y0, (x0 - x) * k, (y0 - y) * k, (x1 - x0) * k, (y1 - y0) * k); }
    return l;
  };
  // Con los cuadros muy espaciados en el tiempo, el modelo no los promedia: nosotros suavizamos después.
  const PASO = 1e6; // ms
  let reloj = 0; // el modelo exige que el tiempo siempre avance, también entre videos
  let grupo = null; // para varias personas: se crea solo si hace falta
  let activo = pose;
  let usado = false;
  const procesar = (lienzo, alVer) => {
    reloj += PASO;
    // Con una función, la biblioteca presta las máscaras en lugar de copiarlas.
    activo.detectForVideo(lienzo, reloj, (r) => alVer(r.landmarks, r.segmentationMasks ?? []));
  };
  const valida = (p) => p.length === 33 && p.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y));
  return {
    conPelota: objetos !== null,
    conManos: dedos !== null,
    // → {contar(lienzo): cuántas personas ve el modelo del cuerpo, ubicar(lienzo): cajas de personas, aun lejanas, liberar()}
    async crearContador() {
      // Para contar alcanza el modelo liviano.
      const modelo = await crearPose(PERSONAS_MAXIMAS, { runningMode: 'IMAGE' }, 'lite');
      const cajas = await vision.ObjectDetector.createFromOptions(archivos, {
        canvas: document.createElement('canvas'),
        baseOptions: { modelAssetPath: url('efficientdet_lite0.tflite'), delegate: 'CPU' },
        runningMode: 'IMAGE', maxResults: 8, scoreThreshold: LEJANO.puntaje, categoryAllowlist: ['person'],
      }).catch((e) => { console.error(e); return null; });
      return {
        contar: (lienzo) => { let n = 0; modelo.detect(lienzo, (r) => { n = r.landmarks.filter(valida).length; }); return n; },
        ubicar: (lienzo) => (cajas?.detect(lienzo).detections ?? []).filter((d) => d.boundingBox)
          .map(({ boundingBox: b, categories }) => ({ x: b.originX, y: b.originY, ancho: b.width, alto: b.height, confianza: categories[0]?.score ?? 0 })),
        liberar: () => { modelo.close(); cajas?.close(); },
      };
    },
    // Seguir a una sola persona lleva un tercio menos de tiempo que a varias.
    async empezar(varias) {
      if (varias) grupo ??= await crearPose(PERSONAS_MAXIMAS, paraVideo);
      activo = varias ? grupo : pose;
      // Un cuadro vacío entre videos hace que el modelo olvide a la persona anterior.
      const vacio = lienzoDe(64, 64);
      vacio.getContext('2d').fillRect(0, 0, 64, 64);
      if (usado) procesar(vacio, () => {});
      usado = true;
    },
    // zona: {x, y, lado} en píxeles, para mirar solo ese recorte. → [{puntos: 33 {x, y, visibilidad}, silueta}] del lienzo completo
    detectar(lienzo, zona = null) {
      const salida = [];
      const { width: ancho, height: alto } = lienzo;
      const enX = (x) => (zona ? (zona.x + x * zona.lado) / ancho : x);
      const enY = (y) => (zona ? (zona.y + y * zona.lado) / alto : y);
      procesar(zona ? recortar(lienzo, 'cuerpo', zona) : lienzo, (cuerpos, mascaras) => cuerpos.forEach((p, i) => {
        if (!valida(p)) return;
        const m = mascaras[i];
        salida.push({
          puntos: p.map((q) => ({ x: acotar(enX(q.x), -10, 10), y: acotar(enY(q.y), -10, 10), visibilidad: acotar(q.visibility ?? 0, 0, 1) })),
          silueta: m ? empaquetar(m.getAsFloat32Array(), m.width, m.height, zona && { ...zona, ancho, alto }) : null,
        });
      }));
      return salida;
    },
    // Pelotas en un recorte cuadrado, en píxeles del lienzo completo (x, y: centro).
    detectarPelotas(lienzo, zona) {
      if (!objetos) return [];
      const k = zona.lado / PELOTA.entrada;
      return objetos.detect(recortar(lienzo, 'pelota', zona)).detections.filter((d) => d.boundingBox).map(({ boundingBox: b, categories }) => ({
        x: zona.x + (b.originX + b.width / 2) * k, y: zona.y + (b.originY + b.height / 2) * k,
        ancho: b.width * k, alto: b.height * k, confianza: categories[0]?.score ?? 0,
      }));
    },
    // Manos en un recorte → [{confianza, puntos: 21 {x, y} en píxeles del lienzo}]
    detectarManos(lienzo, zona) {
      if (!dedos) return [];
      const r = dedos.detect(recortar(lienzo, 'mano', zona));
      return r.landmarks.map((l, i) => ({
        confianza: r.handedness[i]?.[0]?.score ?? 0, puntos: l.map((p) => ({ x: zona.x + p.x * zona.lado, y: zona.y + p.y * zona.lado })),
      })).filter((m) => m.puntos.length === 21);
    },
    liberar() { pose.close(); grupo?.close(); objetos?.close(); dedos?.close(); for (const l of Object.values(recortes)) l.width = 0; },
  };
}
