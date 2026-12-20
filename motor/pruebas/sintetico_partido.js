// Lectura de partido sintética (como la que devuelve leerPartido): personas con 33 puntos, pelota y cámara quieta.
// tirador: lanza a los 'suelta' s. otros: personas quietas (tiro libre) o moviéndose.
const persona = ({ x, y = 0.75, alto = 0.3, brazos = 'abajo', color = [30, 10, -40], frente = 1 }) => {
  const tr = alto / 3.2; // tronco en alto del cuadro
  const cadera = { x, y: y - 1.6 * tr }, hombro = { x, y: cadera.y - tr };
  const p = Array.from({ length: 33 }, () => ({ x, y: hombro.y - 0.4 * tr, visibilidad: 0.95 }));
  const poner = (i, q) => { p[i] = { x: q.x, y: q.y, visibilidad: 0.95 }; };
  const k = 9 / 16; // de alto a ancho en coordenadas normalizadas
  poner(0, { x: x + frente * 0.08 * tr * k, y: hombro.y - 0.45 * tr });
  poner(7, { x: x - 0.05 * tr * k, y: hombro.y - 0.45 * tr }); poner(8, { x: x + 0.05 * tr * k, y: hombro.y - 0.45 * tr });
  poner(11, { x: x - 0.25 * tr * k, y: hombro.y }); poner(12, { x: x + 0.25 * tr * k, y: hombro.y });
  poner(23, { x: x - 0.15 * tr * k, y: cadera.y }); poner(24, { x: x + 0.15 * tr * k, y: cadera.y });
  const mano = brazos === 'arriba' ? { y: hombro.y - 0.9 * tr } : brazos === 'pecho' ? { y: hombro.y + 0.3 * tr } : { y: cadera.y };
  for (const [i, s] of [[15, -1], [16, 1], [19, -1], [20, 1]]) poner(i, { x: x + s * 0.1 * tr * k, y: mano.y });
  poner(13, { x: x - 0.3 * tr * k, y: (hombro.y + mano.y) / 2 }); poner(14, { x: x + 0.3 * tr * k, y: (hombro.y + mano.y) / 2 });
  for (const [i, s] of [[25, -1], [26, 1]]) poner(i, { x: x + s * 0.15 * tr * k, y: cadera.y + 0.8 * tr });
  for (const [i, s] of [[27, -1], [28, 1]]) poner(i, { x: x + s * 0.15 * tr * k, y: y });
  return { caja: { x: x - 0.1, y: y - alto, ancho: 0.2, alto }, confianza: 0.9, puntos: p, color, tr };
};

export function crearPartido({ fps = 12, duracion = 4, suelta = 2, libre = false, pase = false } = {}) {
  const cuadros = [];
  const k = 9 / 16;
  for (let i = 0; i < duracion * fps; i += 1) {
    const t = i / fps;
    const brazos = t < suelta - 0.4 ? 'pecho' : t < suelta + 0.3 ? 'arriba' : 'abajo';
    const tirador = persona({ x: 0.5, brazos });
    const tr = tirador.tr;
    // Los demás: quietos si es tiro libre; si no, moviéndose de costado. Otro color.
    const otros = [0.2, 0.3, 0.7, 0.8].map((x0, j) => persona({ x: libre ? x0 : x0 + 0.05 * Math.sin(3 * t + j), color: j % 2 ? [30, 10, -40] : [60, 40, 40] }));
    if (!libre) otros[2] = persona({ x: 0.56, color: [60, 40, 40], frente: -1 }); // un defensor cerca
    let pelota;
    const manos = tirador.puntos[16];
    if (t < suelta) pelota = { x: manos.x, y: manos.y - 0.25 * tr, radio: 0.3 * tr * k, confianza: 0.6 };
    else {
      const u = t - suelta;
      // Tiro: sube y se va hacia el aro. Pase: va horizontal hacia otro, que la atrapa.
      pelota = pase ? { x: manos.x + u * 0.4, y: manos.y - 0.25 * tr, radio: 0.3 * tr * k, confianza: 0.6 }
        : { x: manos.x + u * 0.15, y: manos.y - 0.25 * tr - (3 * u - 2.5 * u * u) * tr * 2, radio: 0.3 * tr * k, confianza: 0.6 };
    }
    if (pase && t > suelta + 0.3) { otros[3] = persona({ x: pelota.x, color: [30, 10, -40], brazos: 'pecho' }); pelota = { ...pelota, y: otros[3].puntos[16].y - 0.25 * tr }; }
    cuadros.push({ segundo: t, personas: [tirador, ...otros].map(({ tr: _, ...p }) => p), pelotas: [pelota], aro: null, piso: [70, 5, 20], camara: { dx: 0, dy: 0, error: 0 } });
  }
  return { ancho: 1280, alto: 720, duracion, cuadros_por_segundo: fps, cuadros };
}

// Juego de 3 contra 3 (azul ataca, naranja defiende) con la cámara quieta, para el análisis de juego.
// sueltos: atacantes sin defensor cerca; juntos: los compañeros pegados del mismo lado; presion: alguien de frente a la pelota.
// cambio: a los 2 s la pelota pasa a naranja, que ataca hacia la derecha con la cámara siguiéndolo; 'delante' azules quedan
// entre la pelota y su aro.
export function crearJuego({ fps = 8, duracion = 4, sueltos = 0, juntos = false, presion = true, cambio = false, delante = 2 } = {}) {
  if (cambio) return crearCambio({ fps, delante });
  const k = 9 / 16, AZUL = [30, 10, -40], NARANJA = [60, 40, 40];
  const cuadros = [];
  for (let i = 0; i < duracion * fps; i += 1) {
    const t = i / fps;
    const conPelota = persona({ x: 0.5, brazos: 'pecho', color: AZUL });
    const tr = conPelota.tr, T = tr * k; // un largo de tronco en x normalizado
    const xs = juntos ? [0.5 + 4 * T, 0.5 + 6 * T] : [0.5 - 6 * T, 0.5 + 6 * T];
    const compas = xs.map((x) => persona({ x: x + 0.003 * Math.sin(2 * t), color: AZUL }));
    const defensores = [
      presion ? persona({ x: 0.5 + 1.2 * T, color: NARANJA, frente: -1 }) : persona({ x: 0.5 + 0.8 * T, color: NARANJA, frente: 1 }),
      ...xs.map((x, j) => persona({ x: j < sueltos ? x + 8 * T * (j ? 1 : -1) : x + 1.2 * T, color: NARANJA, frente: -1 })),
    ];
    const manos = conPelota.puntos[16];
    const pelota = { x: manos.x, y: manos.y - 0.25 * tr, radio: 0.3 * tr * k, confianza: 0.6 };
    cuadros.push({ segundo: t, personas: [conPelota, ...compas, ...defensores].map(({ tr: _, ...p }) => p), pelotas: [pelota], aro: null, piso: [70, 5, 20], camara: { dx: 0, dy: 0, error: 0 } });
  }
  return { ancho: 1280, alto: 720, duracion, cuadros_por_segundo: fps, cuadros };
}

function crearCambio({ fps, delante }) {
  const k = 9 / 16, AZUL = [30, 10, -40], NARANJA = [60, 40, 40], duracion = 6, paso = 0.03;
  const cuadros = [];
  for (let i = 0; i < duracion * fps; i += 1) {
    const t = i / fps, antes = t < 2;
    const ref = persona({ x: 0.5 });
    const tr = ref.tr, T = tr * k;
    const conPelota = persona({ x: 0.5, brazos: 'pecho', color: antes ? AZUL : NARANJA });
    const azules = antes ? [0.5 - 5 * T, 0.5 + 5 * T].map((x) => persona({ x, color: AZUL })) : [];
    const naranjas = antes ? [0.5 + 1.2 * T, 0.5 - 3.8 * T, 0.5 + 6.2 * T].map((x) => persona({ x, color: NARANJA, frente: -1 })) : [0.5 - 5 * T, 0.5 + 5 * T].map((x) => persona({ x, color: NARANJA }));
    // Después del cambio: 3 azules, 'delante' de ellos por delante de la pelota (a la derecha), el resto detrás.
    if (!antes) for (let j = 0; j < 3; j += 1) azules.push(persona({ x: j < delante ? 0.5 + (3 + 2 * j) * T : 0.5 - (3 + 2 * j) * T, color: AZUL }));
    const manos = conPelota.puntos[16];
    const pelota = { x: manos.x, y: manos.y - 0.25 * tr, radio: 0.3 * tr * k, confianza: 0.6 };
    // La cámara sigue el ataque naranja hacia la derecha: el fondo se corre hacia la izquierda.
    const camara = { dx: antes ? 0 : -paso, dy: 0, error: 0 };
    cuadros.push({ segundo: t, personas: [conPelota, ...azules, ...naranjas].map(({ tr: _, ...p }) => p), pelotas: [pelota], aro: null, piso: [70, 5, 20], camara });
  }
  return { ancho: 1280, alto: 720, duracion, cuadros_por_segundo: fps, cuadros };
}
