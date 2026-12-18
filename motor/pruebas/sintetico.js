// Tiro de laboratorio: una figura de costado con ángulos exactos de codo y rodilla en cada instante,
// y una pelota que sale de la mano en SALIDA.
import { PUNTOS, otraMano } from '../constantes.js';

const RAD = Math.PI / 180;

// Une [tiempo, valor] con curvas suaves, sin velocidad en cada extremo.
const curva = (nodos) => (t) => {
  if (t <= nodos[0][0]) return nodos[0][1];
  for (let i = 1; i < nodos.length; i += 1) {
    const [[a, x], [b, y]] = [nodos[i - 1], nodos[i]];
    if (t <= b) return x + (y - x) * (1 - Math.cos(Math.PI * (t - a) / (b - a))) / 2;
  }
  return nodos.at(-1)[1];
};

export const SALIDA = 2;

export function crearTiro({
  mano = 'derecha', ancho = 1080, alto = 1920, fps = 60, duracion = 3.5, desde = 0, tiempos,
  rodilla = 110, codoDoblado = 70, codoFinal = 165, tronco = 260, centroX = 0.5,
  anchoHombros = 0.1, espejar = false, visibilidad = 0.95, ruido = 0,
  nodosRodilla, nodosCodo, conPelota = true, bote = null, alterar = () => {},
} = {}) {
  const kRodilla = curva(nodosRodilla ?? [[1.1, 174], [1.5, rodilla], [1.9, 175]]);
  const kCodo = curva(nodosCodo ?? [[1.0, 95], [1.65, codoDoblado], [2.1, codoFinal]]);
  const kBrazo = curva([[1.0, 40], [1.65, 95], [2.1, 140]]);
  const dir = (mano === 'derecha' ? 1 : -1) * (espejar ? -1 : 1);
  const t = tiempos ?? Array.from({ length: Math.floor((duracion - desde) * fps + 1e-6) }, (_, i) => desde + i / fps);
  let semilla = 7; // ruido repetible
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return (semilla / 2147483647 - 0.5) * 2 * ruido; };

  const RADIO = 0.28 * tronco;
  const cuerpoEn = (segundo) => {
    const [a, e, f] = [(180 - kRodilla(segundo)) / 2 * RAD, kCodo(segundo), kBrazo(segundo)];
    const ir = (p, dx, dy) => ({ x: p.x + dir * dx, y: p.y + dy });
    const hacia = (p, grados, largo) => ir(p, largo * Math.sin(grados * RAD), largo * Math.cos(grados * RAD));
    const tobillo = { x: centroX * ancho, y: 0.88 * alto };
    const pierna = 0.8 * tronco;
    const r = ir(tobillo, pierna * Math.sin(a), -pierna * Math.cos(a));
    const cadera = ir(r, -pierna * Math.sin(a), -pierna * Math.cos(a));
    const hombro = ir(cadera, 0, -tronco);
    const codo = hacia(hombro, f, 0.6 * tronco);
    const muneca = hacia(codo, f + 180 - e, 0.5 * tronco);
    const indice = hacia(muneca, f + 180 - e, 0.2 * tronco);
    const cabeza = ir(hombro, 0.1 * tronco, -0.45 * tronco);
    const cuerpo = {
      ojo: ir(cabeza, 0.12 * tronco, -0.05 * tronco), oreja: ir(cabeza, -0.05 * tronco, 0), hombro, codo, muneca, indice, menique: indice, pulgar: indice, cadera,
      rodilla: r, tobillo, talon: ir(tobillo, -0.08 * tronco, 0.06 * tronco), punta: ir(tobillo, 0.3 * tronco, 0.08 * tronco),
    };
    return { cabeza, cuerpo, ir };
  };
  // En la mano hasta la salida; después, vuelo con la gravedad (en largos de tronco por segundo).
  const enMano = (t) => { const { cuerpo, ir } = cuerpoEn(t); return ir(cuerpo.indice, 0.3 * RADIO, -0.95 * RADIO); };
  const pelotaEn = (t) => {
    if (bote && t > bote[0] && t < bote[1]) {
      const u = Math.abs(2 * (t - bote[0]) / (bote[1] - bote[0]) - 1); // 1 en la mano, 0 en el piso
      const p = enMano(t);
      return { x: p.x, y: u * p.y + (1 - u) * (0.88 * alto + 0.1 * tronco - RADIO) };
    }
    if (t <= SALIDA) return enMano(t);
    const [p, v] = [enMano(SALIDA), t - SALIDA];
    return { x: p.x + dir * 6 * tronco * v, y: p.y - 14 * tronco * v + 13 * tronco * v * v };
  };

  const cuadros = t.map((segundo, cuadro) => {
    const { cabeza, cuerpo, ir } = cuerpoEn(segundo);
    const px = Array.from({ length: 33 }, () => cabeza);
    px[0] = ir(cabeza, 0.2 * tronco, 0);
    for (const [nombre, p] of Object.entries(cuerpo)) {
      px[PUNTOS[mano][nombre]] = p;
      const separacion = nombre === 'cadera' ? anchoHombros * 0.6 : anchoHombros;
      px[PUNTOS[otraMano(mano)][nombre]] = { x: p.x + separacion * tronco, y: p.y };
    }
    const puntos = px.map((p) => ({ x: (p.x + azar()) / ancho, y: (p.y + azar()) / alto, visibilidad }));
    const b = pelotaEn(segundo);
    const visible = conPelota && b.y > -RADIO && b.x > -RADIO && b.x < ancho + RADIO;
    const pelota = visible ? { x: (b.x + azar()) / ancho, y: (b.y + azar()) / alto, radio: RADIO / ancho, confianza: 0.8 } : null;
    const c = { cuadro, segundo, puntos, pelota };
    alterar(c, { px, PUNTOS: PUNTOS[mano] });
    return c;
  });
  return { version_motor: 'sintetico', duracion, ancho, alto, fps_estimado: fps, mano, cuadros };
}
