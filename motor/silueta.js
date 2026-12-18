// Silueta del jugador, reducida a 1 bit por punto. Función pura.
import { LADO_SILUETA } from './constantes.js';

// mascara: un valor de 0 a 1 por píxel. → {ancho, alto, bits}; ancho es múltiplo de 8.
// El punto (x, y) es bits[(y * ancho + x) >> 3] & (128 >> (x & 7)).
// zona: si la máscara es de un recorte, {x, y, lado} del recorte y {ancho, alto} de la imagen completa.
export function empaquetar(mascara, anchoMascara, altoMascara, zona = null) {
  const [anchoOriginal, altoOriginal] = zona ? [zona.ancho, zona.alto] : [anchoMascara, altoMascara];
  const z = zona ?? { x: 0, y: 0 };
  const [lx, ly] = zona ? [zona.lado, zona.lado] : [anchoMascara, altoMascara];
  const escala = Math.min(1, LADO_SILUETA / Math.max(anchoOriginal, altoOriginal));
  const ancho = Math.max(8, Math.round(anchoOriginal * escala / 8) * 8);
  const alto = Math.max(1, Math.round(altoOriginal * escala));
  const bits = new Uint8Array(ancho * alto / 8);
  for (let y = 0; y < alto; y += 1) {
    const v = Math.floor(((y + 0.5) * altoOriginal / alto - z.y) * altoMascara / ly);
    if (v < 0 || v >= altoMascara) continue;
    for (let x = 0; x < ancho; x += 1) {
      const u = Math.floor(((x + 0.5) * anchoOriginal / ancho - z.x) * anchoMascara / lx);
      if (u >= 0 && u < anchoMascara && mascara[v * anchoMascara + u] > 0.5) bits[(y * ancho + x) >> 3] |= 128 >> (x & 7);
    }
  }
  return { ancho, alto, bits };
}
