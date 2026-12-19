// Bandeja sintética de costado, mano derecha: corre hacia la derecha, despega con el pie izquierdo
// a los 1,5 s, sube la rodilla derecha, suelta arriba a los 1,75 s y cae a los 2,0 s.
const RAD = Math.PI / 180;

export function crearBandeja({ ancho = 1280, alto = 720, fps = 60, duracion = 3, tronco = 120, salto = 0.8, inclinacion = 10, cadera = 100, despegue = 1.5, caida = 2.0, suelta = 1.75, dosPies = false } = {}) {
  const t = Array.from({ length: Math.floor(duracion * fps) }, (_, i) => i / fps);
  const piso = 0.9 * alto;
  const muslo = 0.9 * tronco;
  const tibia = 0.9 * tronco;
  const vuelo = (s) => (s <= despegue || s >= caida ? 0 : salto * tronco * Math.sin(Math.PI * (s - despegue) / (caida - despegue)));
  const cuadros = t.map((s, k) => {
    const x = 0.2 * ancho + Math.min(s, despegue) * 2.2 * tronco + Math.max(0, Math.min(s, caida) - despegue) * 1 * tronco;
    const c = { x, y: piso - muslo - tibia - vuelo(s) };
    const h = { x: c.x + tronco * Math.sin(inclinacion * RAD), y: c.y - tronco * Math.cos(inclinacion * RAD) };
    const recta = { rodilla: { x: c.x, y: c.y + muslo }, tobillo: { x: c.x, y: c.y + muslo + tibia } };
    // La rodilla libre sube desde un poco antes del despegue hasta la caída.
    const sube = !dosPies && s > despegue - 0.2 && s < caida;
    const th = (180 - cadera) * RAD;
    const rodillaArriba = { x: c.x + muslo * Math.sin(th), y: c.y + muslo * Math.cos(th) };
    const libre = sube ? { rodilla: rodillaArriba, tobillo: { x: rodillaArriba.x, y: rodillaArriba.y + tibia } } : recta;
    const pierna = { izquierda: recta, derecha: libre };
    const cabeza = { x: h.x + 0.1 * tronco, y: h.y - 0.45 * tronco };
    const brazoArriba = s > despegue && s < suelta + 0.2;
    const codo = brazoArriba ? { x: h.x + 0.05 * tronco, y: h.y - 0.6 * tronco } : { x: h.x + 0.2 * tronco, y: h.y + 0.5 * tronco };
    const muneca = brazoArriba ? { x: h.x + 0.1 * tronco, y: h.y - 1.1 * tronco } : { x: h.x + 0.5 * tronco, y: h.y + 0.6 * tronco };
    const p = Array.from({ length: 33 }, () => ({ ...cabeza }));
    const poner = (i, q) => { p[i] = { x: q.x / ancho, y: q.y / alto, visibilidad: 0.95 }; };
    for (let i = 0; i < 11; i += 1) poner(i, { x: cabeza.x + (i % 3) * 3, y: cabeza.y });
    for (const [lado, d] of [['izquierda', 0], ['derecha', 1]]) {
      const L = pierna[lado];
      poner(11 + d, h); poner(23 + d, c);
      poner(25 + d, L.rodilla); poner(27 + d, L.tobillo);
      poner(29 + d, { x: L.tobillo.x - 0.08 * tronco, y: L.tobillo.y + 0.06 * tronco });
      poner(31 + d, { x: L.tobillo.x + 0.3 * tronco, y: L.tobillo.y + 0.08 * tronco });
      const [cd, md] = d === 1 ? [codo, muneca] : [{ x: h.x, y: h.y + 0.5 * tronco }, { x: h.x + 0.2 * tronco, y: h.y + 0.9 * tronco }];
      poner(13 + d, cd); poner(15 + d, md);
      for (const j of [17, 19, 21]) poner(j + d, md);
    }
    const enMano = s <= suelta;
    const pelota = enMano ? { x: muneca.x / ancho, y: (muneca.y - 0.25 * tronco) / alto, radio: 0.25 * tronco / ancho, confianza: 0.9 }
      : { x: (muneca.x + (s - suelta) * 3 * tronco) / ancho, y: (muneca.y - 0.25 * tronco - (s - suelta) * 2 * tronco) / alto, radio: 0.25 * tronco / ancho, confianza: 0.9 };
    return { cuadro: k, segundo: s, puntos: p, pelota, mirada: null, manos: [], aro: null, silueta: null };
  });
  return { version_motor: 'prueba', duracion, ancho, alto, mano: 'derecha', cuadros, avisos: [], aro: null };
}
