// Arte pixel propio. Cada sprite es una matriz de letras; cada letra, un color.
// Se dibuja con rectángulos enteros y se agranda con CSS (image-rendering: pixelated).
// Todo lo de acá es decorativo: va oculto para el lector de pantalla.
import { h } from './dom.js';

// Verde y blanco del club Raver, con pelota y aro naranjas. Amarillo y rojo: solo donde comunican algo.
const P = {
  S: '#e3ad7c', I: '#6fdc9c', E: '#6b8375', H: '#0f7a43',
  K: '#0b2e1a', W: '#ffffff', N: '#f58426', D: '#c9571a', L: '#ffb765', R: '#ff6f61', Y: '#ffd23f', A: '#e0a100',
  G: '#b9cfc1', C: '#007a3a', V: '#2f9a5c', M: '#8fd1a8', B: '#a9dfbd', T: '#e23d4f', O: '#7a3b12',
};

const PELOTA = {
  normal: ['....KKKKKKKK....', '..KKNNNDNNNNKK..', '.KLLNNNDNNNNNDK.', '.KLNNNNDNNNNNDK.', 'KDDNNNNDNNNNDDDK', 'KNNDNNNNNNNDNNDK', 'KNNNKKNNNNKKNNDK', 'KNNNKWNNNNKWNNDK', 'KNNNKKNNNNKKNNDK', 'KNRRNNNNNNNNRRDK', 'KNNNNKNNNNKNNNDK', 'KNNDNNKKKKNNDNDK', '.KDNNNNNNNNNNDK.', '.KNNNNNDNNNNDDK.', '..KKNNNDNNNDKK..', '....KKKKKKKK....'],
  guino: ['....KKKKKKKK....', '..KKNNNDNNNNKK..', '.KLLNNNDNNNNNDK.', '.KLNNNNDNNNNNDK.', 'KDDNNNNDNNNNDDDK', 'KNNDNNNNNNNDNNDK', 'KNNNNNNNNNNNNNDK', 'KNNNKKNNNNKKNNDK', 'KNNNNNNNNNNNNNDK', 'KNRRNNNNNNNNRRDK', 'KNNNNKNNNNKNNNDK', 'KNNDNNKKKKNNDNDK', '.KDNNNNNNNNNNDK.', '.KNNNNNDNNNNDDK.', '..KKNNNDNNNDKK..', '....KKKKKKKK....'],
  feliz: ['....KKKKKKKK....', '..KKNNNDNNNNKK..', '.KLLNNNDNNNNNDK.', '.KLNNNNDNNNNNDK.', 'KDDNNNNDNNNNDDDK', 'KNNDNNNNNNNDNNDK', 'KNNNKNNNNNNKNNDK', 'KNNKNKNNNNKNKNDK', 'KNNNNNNNNNNNNNDK', 'KNRRNKKKKKKNRRDK', 'KNNNNKWWWWKNNNDK', 'KNNDNKTTTTKNDNDK', '.KDNNNKTTKNNNDK.', '.KNNNNNKKNNNDDK.', '..KKNNNDNNNDKK..', '....KKKKKKKK....'],
  chata: ['................', '................', '................', '................', '...KKKKKKKKKK...', '.KKNNNNDNNNNNKK.', 'KLLNNNNDNNNNNNDK', 'KDDNKKNNNNKKNDDK', 'KNNDKWNNNNKWDNDK', 'KNNNKKNNNNKKNNDK', 'KNRRNNNNNNNNRRDK', 'KNNNNKNNNNKNNNDK', 'KNDDNNKKKKNNDNDK', '.KKNNNNDNNNNDKK.', '...KKKKKKKKKK...', '................'],
};

// P pelo, S piel, C camiseta, T short, Z zapatilla. Cada chico cambia peinado y colores.
const CUERPO = ['.KSSSSSSSK..', '.KSKSSSKSK..', '.KSSSSSSSK..', '..KSRRRSK...', '...KKKKK....', '..KCCCCCK...', '.KSCCWCCSK..', '.KSCCWCCSK..', '.KSCCCCCSK..', '..KCCCCCK...', '..KTTTTTK...', '..KTTKTTK...', '..KSSKSSK...', '..KSSKSSK...', '.KZZZKZZZK..'];
const PELOS = {
  corto: ['............', '...KKKKK....', '..KPPPPPK...', '.KPPPPPPPK..'],
  rulos: ['..KKKKKKK...', '.KPPPPPPPK..', 'KPPPPPPPPPK.', 'KPPPSSSPPPK.'],
  colita: ['...KKKKK.KK.', '..KPPPPPKPPK', '.KPPPPPPPKPK', '.KPPPPPPPKPK'],
  vincha: ['...KKKKK....', '..KPPPPPK...', '.KPPPPPPPK..', '.KYYYYYYYK..'],
};
const chico = (pelo) => [...PELOS[pelo], ...CUERPO];
const CHICOS = [
  { sprite: chico('rulos'), P: '#33201a', S: '#8a5230', C: '#007a3a', T: '#ffffff', Z: '#ffffff' },
  { sprite: chico('colita'), P: '#c8641f', S: '#f2c19b', C: '#ffffff', W: '#007a3a', T: '#007a3a', Z: '#ffffff' },
  { sprite: chico('vincha'), P: '#1f2238', S: '#d39a68', C: '#007a3a', T: '#ffffff', Z: '#12984f', Y: '#ffffff' },
  { sprite: chico('corto'), P: '#5a3519', S: '#e3ad7c', C: '#ffffff', W: '#007a3a', T: '#007a3a', Z: '#12984f' },
];

const ARO = [
  'KKKKKKKKKKKKKKKK....', 'KWWWWWWWWWWWWWWK....', 'KWWWWWWWWWWWWWWK....', 'KWWWCCCCCCCCWWWK....', 'KWWWCWWWWWWCWWWK....', 'KWWWCWWWWWWCWWWK....', 'KWWWCCCCCCCCWWWK....', 'KWWWWWWWWWWWWWWK....', 'KKKKKKKKKKKKKKKK....',
  '..NNNNNNNNNNNN......', '..GW.GW.GW.GW.......', '...GW.GW.GW.G.......', '...WG.WG.WG.W.......', '....GW.GW.GW........', '....WGWG.WG.........',
];

const ICONOS = {
  video: ['KKKKKKKK....', 'KCCCCCCK..KK', 'KCBCCCCKKKCK', 'KCCCCCCKCCCK', 'KCCCCCCKCCCK', 'KCCCCCCKKKCK', 'KCCCCCCK..KK', 'KKKKKKKK....'],
  camara: ['...KKKK.....', 'KKKKTTKKKKKK', 'KGGGKKGGGYGK', 'KGGKBBKGGGGK', 'KGKBWBBKGGGK', 'KGKBBBBKGGGK', 'KGGKBBKGGGGK', 'KKKKKKKKKKKK'],
  bien: ['..........KK', '.........KIK', '........KIVK', '.......KIVK.', '.KK...KIVK..', 'KIVK.KIVK...', 'KVVVKIVK....', '.KVVVVK.....', '..KVVK......', '...KK.......'],
  a_mejorar: ['.....KK.....', '....KYYK....', '...KYYYAK...', '..KYYYYYAK..', '.KYYYYYYYAK.', 'KKKKYYYAKKKK', '...KYYYAK...', '...KYYYAK...', '...KYYYAK...', '...KKKKKK...'],
  sin_dato: ['..EE.EE.EE..', '.E........E.', 'E...EEEE...E', '...EE..EE...', 'E......EE..E', 'E.....EE...E', '.....EE.....', 'E..........E', 'E....EE....E', '.E........E.', '..EE.EE.EE..'],
  no_aplica: ['............', '............', '............', '............', '.EEEEEEEEEE.', '.EEEEEEEEEE.', '............', '............', '............', '............', '............'],
  sin_criterio: ['KKKKKKKKKKKK', 'KWWWWWWWWWWK', 'KWWWWWWWWWWK', 'KWKKWKKWKKWK', 'KWKKWKKWKKWK', 'KWWWWWWWWWWK', 'KWWWWWWWWWWK', 'KKKKKKKKKKKK'],
  mano: ['....K.K.K...', '...KSKSKSK..', '...KSKSKSKK.', '...KSKSKSKSK', 'KK.KSSSSSKSK', 'KSKKSSSSSSSK', '.KSSSSSSSSSK', '..KSSSSSSSK.', '...KSSSSSK..', '...KKKKKKK..'],
  estrella: ['.....KK.....', '....KYYK....', '....KYYK....', 'KKKKYYYYKKKK', 'KYYWYYYYYYAK', '.KYYYYYYYAK.', '..KYYYYYAK..', '..KYYYYYAK..', '.KYYAKKYYAK.', '.KAKK..KKAK.', '..K......K..'],
  foco: ['...KKKKK....', '..KYYYYYK...', '.KYWYYYYAK..', '.KYYYYYYAK..', '.KYYKYKYAK..', '..KYYKYAK...', '...KYKAK....', '...KGGGK....', '...KGGGK....', '....KKK.....'],
  lupa: ['..KKKK......', '.KBBBBK.....', 'KBWBBBBK....', 'KBWBBBBK....', 'KBBBBBBK....', 'KBBBBBBK....', '.KBBBBKK....', '..KKKKOOK...', '......KOOK..', '.......KOOK.', '........KK..'],
  globo: ['.KKKKKKKKKK.', 'KWWWWWWWWWWK', 'KWWWWKKWWWWK', 'KWWWWWWWWWWK', 'KWWWWKKWWWWK', 'KWWWWKKWWWWK', 'KWWWWKKWWWWK', 'KWWWWWWWWWWK', '.KKKWWKKKKK.', '...KWK......', '...KK.......'],
  curva: ['K..........K', 'K........CCK', 'K.......CC.K', 'K..CC..CC..K', 'K.CCCCCC...K', 'KCC..CC....K', 'KC.........K', 'K..........K', 'KKKKKKKKKKKK'],
  reloj: ['...KKKKK....', '..KWWKWWK...', '.KWWWKWWWK..', '.KWWWKWWWK..', '.KWWWKKKWK..', '.KWWWWWWWK..', '.KWWWWWWWK..', '..KWWWWWK...', '...KKKKK....'],
  celular: ['KKKKKKKK', 'KGGGGGGK', 'KBBBBBBK', 'KBWBBBBK', 'KBBBBBBK', 'KBBBBBBK', 'KBBBBBBK', 'KBBBBBBK', 'KGGKKGGK', 'KKKKKKKK'],
  diana: ['...KKKKK....', '..KCCCCCK...', '.KCWWWWWCK..', 'KCWWCCCWWCK.', 'KCWCCYCCWCK.', 'KCWWCCCWWCK.', '.KCWWWWWCK..', '..KCCCCCK...', '...KKKKK....'],
};

// ---- Dibujo ----

export function pintar(ctx, sprite, x, y, colores = {}) {
  sprite.forEach((fila, j) => {
    for (let i = 0; i < fila.length; i += 1) {
      const c = fila[i];
      if (c === '.') continue;
      // Pintar de a tramos iguales ahorra rectángulos.
      let largo = 1;
      while (fila[i + largo] === c) largo += 1;
      ctx.fillStyle = colores[c] ?? P[c];
      ctx.fillRect(x + i, y + j, largo, 1);
      i += largo - 1;
    }
  });
}
const caja = (ctx, color, x, y, w, alto) => { ctx.fillStyle = P[color] ?? color; ctx.fillRect(x, y, w, alto); };

// Lienzo chico agrandado por un número entero: cada píxel queda cuadrado.
function lienzo(ancho, alto, escala, clase = '') {
  const el = h('canvas', { width: ancho, height: alto, clase: `pixel ${clase}`, 'aria-hidden': 'true' });
  el.style.width = `${ancho * escala}px`;
  el.style.height = `${alto * escala}px`;
  return el;
}

const sinMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// cuadro(ctx, n) dibuja la posición n. Se detiene solo: al cumplir las vueltas o al salir de la página.
function animar(el, cuadro, { cuadros, ms, vueltas = Infinity, quieto = 0 }) {
  const ctx = el.getContext('2d');
  const mostrar = (n) => { ctx.clearRect(0, 0, el.width, el.height); cuadro(ctx, n); };
  mostrar(quieto);
  if (sinMovimiento()) return el;
  let n = 0;
  const paso = () => {
    if (n > 0 && !el.isConnected) return;
    if (n >= cuadros * vueltas) { mostrar(quieto); return; }
    mostrar(n % cuadros);
    n += 1;
    setTimeout(paso, ms);
  };
  setTimeout(paso, ms);
  return el;
}

export function icono(nombre, escala = 3) {
  const sprite = ICONOS[nombre];
  const el = lienzo(sprite[0].length, sprite.length, escala, 'icono');
  pintar(el.getContext('2d'), sprite, 0, 0);
  return el;
}

// Lo estimado va en contorno; lo medido, relleno. El texto siempre lo acompaña (RF-45).
const CONTORNO = { bien: 'H', a_mejorar: 'D' };
export function iconoEstado(estado, estimado, escala) {
  if (!estimado || !CONTORNO[estado]) return icono(estado, escala);
  const sprite = ICONOS[estado];
  const el = lienzo(sprite[0].length, sprite.length, escala, 'icono');
  pintar(el.getContext('2d'), sprite.map((fila) => fila.replace(/[^K.]/g, '.').replaceAll('K', CONTORNO[estado])), 0, 0);
  return el;
}

// ---- Escenas ----

const SALTO = [0, 5, 9, 11, 9, 5];
const pelotaEn = (ctx, n, x, piso, cara = 'normal') => {
  const alto = SALTO[n % SALTO.length];
  const sprite = alto === 0 ? PELOTA.chata : PELOTA[cara];
  const ancho = 12 - Math.floor(alto / 2);
  caja(ctx, 'rgba(6, 33, 15, 0.28)', x + 8 - ancho / 2, piso - 1, ancho, 2);
  pintar(ctx, sprite, x, piso - 16 - alto + (alto === 0 ? 1 : 0));
};

// Saludo: los chicos en la cancha, y la pelota que pica unas veces y se queda.
export function escenaInicio() {
  const el = lienzo(116, 46, 3, 'escena-dibujo');
  return animar(el, (ctx, n) => {
    caja(ctx, 'K', 104, 18, 3, 24);
    caja(ctx, 'G', 105, 18, 1, 24);
    pintar(ctx, ARO, 92, 4);
    pintar(ctx, CHICOS[0].sprite, 4, 23, CHICOS[0]);
    pintar(ctx, CHICOS[1].sprite, 20, n % 6 === 3 ? 22 : 23, CHICOS[1]);
    pintar(ctx, CHICOS[2].sprite, 68, 23, CHICOS[2]);
    pintar(ctx, CHICOS[3].sprite, 81, n % 6 === 1 ? 22 : 23, CHICOS[3]);
    if (n < 0) { pintar(ctx, PELOTA.normal, 42, 26); return; }
    pelotaEn(ctx, n, 42, 42, n % 12 > 5 ? 'feliz' : 'normal');
  }, { cuadros: 12, ms: 130, vueltas: 3, quieto: -1 });
}

// Durante el análisis pica mientras dure: avisa que la app sigue trabajando.
export function escenaAnalisis() {
  const el = lienzo(64, 40, 4, 'escena-dibujo');
  return animar(el, (ctx, n) => {
    caja(ctx, 'V', 0, 36, 64, 4);
    caja(ctx, 'W', 0, 36, 64, 1);
    pintar(ctx, CHICOS[1].sprite, 6, 17, CHICOS[1]);
    pintar(ctx, CHICOS[2].sprite, 46, 17, CHICOS[2]);
    pelotaEn(ctx, n, 24, 36, n % 24 > 17 ? 'guino' : 'normal');
  }, { cuadros: 24, ms: 110, quieto: 3 });
}

export function festejo() {
  const el = lienzo(40, 28, 3);
  const papeles = [['Y', 3, 3], ['C', 35, 5], ['T', 8, 10], ['V', 31, 14], ['M', 2, 16], ['Y', 36, 20], ['B', 12, 2], ['R', 27, 1]];
  return animar(el, (ctx, n) => {
    papeles.forEach(([c, x, y], i) => caja(ctx, c, x, (y + (n + i) * 2) % 24, 2, 2));
    pelotaEn(ctx, n, 12, 27, 'feliz');
  }, { cuadros: 12, ms: 120, vueltas: 3, quieto: 1 });
}

// Vista desde arriba: el celular va al costado del jugador, que mira al aro.
export function planoFilmacion() {
  const el = lienzo(104, 62, 3, 'plano');
  const ctx = el.getContext('2d');
  caja(ctx, 'K', 0, 0, 104, 62);
  caja(ctx, 'V', 1, 1, 102, 60);
  const linea = (...a) => caja(ctx, 'W', ...a);
  linea(58, 12, 45, 1); linea(58, 40, 45, 1); linea(58, 12, 1, 29);
  for (let g = 0; g < 64; g += 1) {
    const a = (g / 64) * Math.PI * 2;
    const x = Math.round(58 + 9 * Math.cos(a));
    if (x <= 58 || g % 4 < 2) linea(x, Math.round(26 + 9 * Math.sin(a)), 1, 1);
  }
  linea(97, 20, 1, 13);
  caja(ctx, 'N', 91, 24, 5, 1); caja(ctx, 'N', 91, 28, 5, 1); caja(ctx, 'N', 90, 25, 1, 3); caja(ctx, 'N', 96, 25, 1, 3);
  // Jugador de arriba: hombros, pelo y pelota en la mano derecha.
  caja(ctx, 'K', 51, 20, 6, 13); caja(ctx, 'W', 52, 21, 4, 11);
  caja(ctx, 'K', 50, 23, 8, 7); caja(ctx, 'O', 51, 24, 6, 5);
  caja(ctx, 'K', 58, 28, 6, 6); caja(ctx, 'N', 59, 29, 4, 4);
  for (let i = 0; i < 5; i += 1) { caja(ctx, 'Y', 50 - i * 2, 48 - i * 3, 1, 1); caja(ctx, 'Y', 57 + i * 2, 48 - i * 3, 1, 1); }
  caja(ctx, 'K', 48, 51, 12, 7); caja(ctx, 'Y', 49, 52, 10, 5); caja(ctx, 'K', 53, 52, 2, 2);
  return el;
}

export const SPRITES = { PELOTA, CHICOS, ICONOS, ARO, P };
