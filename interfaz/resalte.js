// Fondo en blanco y negro; jugador, pelota y aro en color (RF-44).
// Se compone en un lienzo opaco sobre el video. Safari 17 no tiene ctx.filter: el gris sale
// del modo de mezcla "saturation", que quita el color y conserva la luz.
import { h } from './dom.js';
import { acotar, enImagen } from './geometria.js';

const LADO_MAXIMO = 960; // píxeles del lado largo: alcanza para la pantalla y sigue fluido

// silueta: {ancho, alto, bits}. Un bit por punto, por filas y sin relleno entre filas.
// Se acepta el bit más significativo primero (orden de lectura).
export function opacidades({ ancho, alto, bits }) {
  const alfa = new Uint8ClampedArray(ancho * alto * 4);
  for (let i = 0; i < ancho * alto; i += 1) if ((bits[i >> 3] >> (7 - (i & 7))) & 1) alfa[i * 4 + 3] = 255;
  return alfa;
}
export const siluetaValida = (s) => Boolean(s?.bits && s.ancho > 0 && s.alto > 0 && s.bits.length >= Math.ceil((s.ancho * s.alto) / 8));

export function crearResalte() {
  const elemento = h('canvas', { clase: 'visor-resalte', 'aria-hidden': 'true', hidden: true });
  const [gris, dura, suave] = [0, 1, 2].map(() => document.createElement('canvas'));
  const medida = (c, w, alto) => { if (c.width !== w || c.height !== alto) { c.width = w; c.height = alto; } };

  // Cinco copias corridas medio punto, a un quinto cada una: borde suave sin desenfoque por filtro.
  function mascara(s) {
    medida(dura, s.ancho, s.alto);
    medida(suave, s.ancho * 2, s.alto * 2);
    const d = dura.getContext('2d');
    const imagen = d.createImageData(s.ancho, s.alto);
    imagen.data.set(opacidades(s));
    d.putImageData(imagen, 0, 0);
    const c = suave.getContext('2d');
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, suave.width, suave.height);
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.2;
    for (const [x, y] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) c.drawImage(dura, x, y, suave.width, suave.height);
    c.globalAlpha = 1;
  }

  // r: lugar de la imagen dentro del marco. Devuelve si quedó aplicado.
  function pintar(fuente, { silueta, pelota, aro }, r, densidad) {
    const puede = siluetaValida(silueta) && r.ancho > 0;
    elemento.hidden = !puede;
    if (!puede) return false;
    const k = Math.min(densidad, LADO_MAXIMO / Math.max(r.ancho, r.alto));
    const [w, alto] = [Math.max(1, Math.round(r.ancho * k)), Math.max(1, Math.round(r.alto * k))];
    medida(gris, w, alto);
    medida(elemento, w, alto);
    Object.assign(elemento.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.ancho}px`, height: `${r.alto}px` });
    mascara(silueta);

    const g = gris.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.drawImage(fuente, 0, 0, w, alto);
    g.globalCompositeOperation = 'saturation';
    if (g.globalCompositeOperation !== 'saturation') { elemento.hidden = true; return false; }
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, alto);
    // Se recorta lo que va en color.
    g.globalCompositeOperation = 'destination-out';
    g.imageSmoothingEnabled = true;
    g.drawImage(suave, 0, 0, w, alto);
    if (pelota) hueco(g, pelota.x * w, pelota.y * alto, Math.max(4, pelota.radio * w * 1.12), 1);
    if (aro && enImagen(aro)) {
      const [rx, ry] = [(aro.ancho * w) / 2, (aro.alto * alto) / 2].map((v) => Math.max(5, v * 1.25));
      hueco(g, aro.x * w, aro.y * alto, rx, acotar(ry / rx, 0.1, 10));
    }
    const c = elemento.getContext('2d');
    c.drawImage(fuente, 0, 0, w, alto);
    c.drawImage(gris, 0, 0);
    return true;
  }
  return { elemento, pintar, ocultar: () => { elemento.hidden = true; } };
}

function hueco(g, x, y, radio, achatado) {
  g.save();
  g.translate(x, y);
  g.scale(1, achatado);
  const borde = g.createRadialGradient(0, 0, radio * 0.88, 0, 0, radio);
  borde.addColorStop(0, '#000000');
  borde.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = borde;
  g.beginPath();
  g.arc(0, 0, radio, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
