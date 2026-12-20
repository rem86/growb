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
