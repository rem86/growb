// Modo partido (docs/ejercicios/partido.md, D-27): de lo leído por cuadro a la lista de jugadas. Funciones puras.
// Solo encuentra jugadas: no evalúa la técnica. Todos los umbrales son de la ficha (propuestas a validar);
// los marcados [heurística] son decisiones de implementación.
// T = largo de tronco de la persona en ese cuadro (cadera media a hombros medios).
import { mediana } from './geometria.js';

export const PARTIDO = {
  en_mano: 0.8, // T
  suelta: 1.0, // T
  ascenso: 1.0, // T en 0,3 s
  ascenso_s: 0.3,
  posesion_s: 0.2, // dentro de los últimos 0,5 s
  posesion_ventana_s: 0.5,
  no_es_pase_s: 1.5,
  brazo_arriba: { premini: 0.6, mini: 0.6, juveniles: 0.2, mayores: 0.2 }, // T por debajo de los hombros
  quieto_s: 1,
  quieto: 0.3, // T de cambio de distancia
  formacion: 3,
  nadie_cerca: 1.5, // T
  defensa_min: 0.3, defensa_max: 3, defensa_s: 1, defensa_max_s: 8, hueco_s: 0.3,
  pelota_tronco: [0.3, 0.9], // diámetro de la pelota / T
  dos_personas: [0.7, 1.4], // T_a / T_b
  camara_rapida: 0.6, // anchos de cuadro por segundo
  sin_vista_s: 2,
  persona_chica: 0.12, persona_normal: 0.2, // del alto del cuadro
  equipos_delta: 15, // ΔE mínimo entre los dos colores
  piso_delta: 15, // ΔE: un torso de este parecido con el piso no cuenta [heurística]
  color_certeza: 0.6,
  // Lista principal: el usuario acepta que solo 2 de cada 10 sean correctas, así que todo lo que cumple las señales
  // obligatorias va a la lista principal, con su certeza a la vista. La precisión real todavía no está medida.
  mostrar: 0.3, posibles: 0.3,
  union_s: 1,
  seguir: 1.0, // T: cuánto puede moverse una cadera entre dos cuadros para ser la misma persona [heurística]
  seguir_color: 20, // ΔE [heurística]
  salto_pelota: 3, // T entre cuadros: más es otra pelota [heurística]
  antes_s: 2, despues_s: 2, // video que se muestra alrededor de la jugada [heurística]
  fija_s: 2, fija_cerca: 0.02, fija_parte: 0.5, // pelota fija: en el mismo lugar del fondo la mitad de ±2 s [heurística]
  hueco_pelota_s: 0.3,
  otra_persona: 1.5, // T: más lejos que esto del tirador ya es otro
  seguir_suelta: 2,
  equipo_minimo: 0.2, // parte de las muestras que necesita el segundo equipo [heurística]
  borde_arriba: 0.08, // fracción del alto: la pelota está por salir del cuadro
  subida_propia: 0.25, // T que sube la pelota desde donde se soltó [heurística]
  sigue_subiendo: 0.2, // T que sube la pelota en un cuadro para no contarla como en la mano [heurística]
  pelota_clara: 0.5, // confianza del detector para contar una pelota segura [heurística]
  desvio_pelota: 1, // T de la posición esperada: más es otra detección [heurística] // T: dónde buscar al que la tenía si el seguidor lo perdió
  extension: 30, // grados que se abre el codo antes de soltar
  salto: 0.25, // T que suben los tobillos
  subtipo_certeza: 0.7,
  candidata_mano: 1.2, candidata_sube: 1.0, candidata_puntaje: 0.15, // T: laxos, para elegir qué leer en detalle [heurística]
  ventana_antes_s: 1.4, ventana_despues_s: 1.6, // lectura detallada alrededor de la suelta: el tiro libre pide 1 s quieto antes [heurística]
};

const vis = (p) => p && p.visibilidad >= 0.5;
const medio = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const deltaE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Puntos en píxeles cuadrados (la imagen no es cuadrada): x por ancho, y por alto, todo dividido por el alto.
function preparar(lectura) {
  const k = lectura.ancho / lectura.alto;
  return lectura.cuadros.map((c, i) => {
    const personas = c.personas.map((p) => {
      const pts = p.puntos ? p.puntos.map((q) => ({ x: q.x * k, y: q.y, visibilidad: q.visibilidad })) : null;
      let tronco = null, cadera = null, hombros = null;
      if (pts && [11, 12, 23, 24].every((n) => vis(pts[n]))) {
        cadera = medio(pts[23], pts[24]); hombros = medio(pts[11], pts[12]); tronco = dist(cadera, hombros);
      }
      return { ...p, pts, tronco, cadera, hombros, alto: p.caja.alto };
    });
    // Una pelota con el centro fuera de la imagen es un error de lectura.
    const pelotas = c.pelotas.filter((b) => b.x >= 0 && b.x <= 1 && b.y >= 0 && b.y <= 1).map((b) => ({ x: b.x * k, y: b.y, radio: b.radio * k, confianza: b.confianza }));
    return { i, t: c.segundo, piso: c.piso ?? null, personas, pelotas, camara: { dx: c.camara.dx * k, dy: c.camara.dy }, aro: c.aro ? { x: c.aro.x * k, y: c.aro.y, ancho: c.aro.ancho * k } : null };
  });
}

// Personas seguidas solo de un cuadro al siguiente (cadera cerca y color parecido). Los números no se guardan ni salen de acá.
function seguirPersonas(cuadros) {
  let siguiente = 0;
  for (let i = 0; i < cuadros.length; i += 1) {
    const ant = i > 0 ? cuadros[i - 1].personas.filter((p) => p.cadera) : [];
    const usados = new Set();
    for (const p of cuadros[i].personas) {
      if (!p.cadera) { p.pista = null; continue; }
      let mejor = null, md = Infinity;
      for (const q of ant) {
        if (usados.has(q.pista)) continue;
        const d = dist(p.cadera, q.cadera) / ((p.tronco + q.tronco) / 2);
        const c = p.color && q.color ? deltaE(p.color, q.color) : 0;
        if (d < PARTIDO.seguir && c < PARTIDO.seguir_color && d < md) { md = d; mejor = q; }
      }
      p.pista = mejor ? mejor.pista : (siguiente += 1);
      usados.add(p.pista);
    }
  }
}

// Lo que aparece quieto en el mismo lugar del fondo durante mucho tiempo no es la pelota (un cartel, un aro, una luz).
function quitarFijas(cuadros, dt) {
  const ventana = Math.round(PARTIDO.fija_s / dt);
  const marcas = cuadros.map((c) => c.pelotas.map(() => false));
  cuadros.forEach((c, i) => c.pelotas.forEach((b, j) => {
    // Una pelota en la mano puede estar quieta (antes de un tiro libre): esa no se descarta.
    if (c.personas.some((p) => aMano(p, b) < PARTIDO.candidata_mano)) return;
    let iguales = 0, total = 0;
    for (let k = Math.max(0, i - ventana); k <= Math.min(cuadros.length - 1, i + ventana); k += 1) {
      if (k === i) continue;
      total += 1;
      // Posición en el fondo: se descuenta lo que se movió la cámara.
      const dx = cuadros[k].fondo.x - c.fondo.x, dy = cuadros[k].fondo.y - c.fondo.y;
      if (cuadros[k].pelotas.some((q) => Math.hypot(q.x - dx - b.x, q.y - dy - b.y) < PARTIDO.fija_cerca)) iguales += 1;
    }
    marcas[i][j] = total > 0 && iguales / total >= PARTIDO.fija_parte;
  }));
  cuadros.forEach((c, i) => { c.pelotas = c.pelotas.filter((_, j) => !marcas[i][j]); });
}

// Huecos cortos sin pelota: se completa entre lo visto antes y después (ficha: estimada, hasta 0,3 s).
function completarPelota(cuadros, dt) {
  const maximo = Math.round(PARTIDO.hueco_pelota_s / dt);
  let ultimo = null;
  cuadros.forEach((c, i) => {
    if (!c.pelota) return;
    if (ultimo !== null && i - ultimo > 1 && i - ultimo - 1 <= maximo) {
      const a = cuadros[ultimo].pelota, b = c.pelota;
      // No se une un salto imposible: son dos detecciones distintas.
      const T = mediana(c.personas.map((p) => p.tronco).filter(Boolean)) ?? 0.15;
      if (dist(a, b) / T > PARTIDO.salto_pelota * (i - ultimo)) { ultimo = i; return; }
      for (let k = ultimo + 1; k < i; k += 1) {
        const u = (k - ultimo) / (i - ultimo);
        cuadros[k].pelota = { x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y), radio: (a.radio + b.radio) / 2, confianza: 0, estimada: true };
      }
    }
    ultimo = i;
  });
}

// Una pelota por cuadro: el recorrido más parejo entre las candidatas (programación dinámica). Sin pelota es una opción.
function elegirPelota(cuadros) {
  const tr = cuadros.map((c) => mediana(c.personas.map((p) => p.tronco).filter(Boolean)) ?? 0.15);
  const NADA = -0.15; // puntaje de no ver pelota en un cuadro [heurística]
  let prev = [{ b: null, s: 0, de: -1 }];
  const tablas = [];
  for (let i = 0; i < cuadros.length; i += 1) {
    const opciones = [null, ...cuadros[i].pelotas.filter((b) => {
      // La pelota tiene un tamaño parecido al de las personas de cerca (control persona_pelota, con el tronco del cuadro).
      const r = 2 * b.radio / tr[i];
      return r >= PARTIDO.pelota_tronco[0] * 0.7 && r <= PARTIDO.pelota_tronco[1] * 1.3;
    })];
    const fila = opciones.map((b) => {
      let mejor = { s: -Infinity, de: 0 };
      prev.forEach((q, j) => {
        let s = q.s + (b ? b.confianza : NADA);
        if (b && q.b) {
          const d = dist(b, q.b) / tr[i];
          if (d > PARTIDO.salto_pelota) s -= 1; else s -= 0.05 * d;
        }
        if (s > mejor.s) mejor = { s, de: j };
      });
      return { b, s: mejor.s, de: mejor.de };
    });
    tablas.push(fila);
    prev = fila;
  }
  let j = prev.reduce((m, q, k) => (q.s > prev[m].s ? k : m), 0);
  for (let i = cuadros.length - 1; i >= 0; i -= 1) {
    const q = tablas[i][j];
    cuadros[i].pelota = q.b;
    j = q.de;
  }
}

// Desplazamiento acumulado de la cámara, para comparar alturas entre cuadros cercanos.
function acumularCamara(cuadros) {
  let x = 0, y = 0;
  for (const c of cuadros) { x += c.camara.dx; y += c.camara.dy; c.fondo = { x, y }; }
}

// Distancia de la pelota a la mano más cercana (muñeca o índice), en T.
function aMano(p, b) {
  if (!p.pts || !p.tronco || !b) return Infinity;
  const ds = [15, 16, 19, 20].map((n) => p.pts[n]).filter((q) => q && q.visibilidad >= 0.3).map((q) => dist(q, b));
  return ds.length ? Math.min(...ds) / p.tronco : Infinity;
}
const tamanoPelotaOk = (p, b) => { const r = 2 * b.radio / p.tronco; return r >= PARTIDO.pelota_tronco[0] && r <= PARTIDO.pelota_tronco[1]; };

// Quién tiene la pelota en cada cuadro.
function marcarPosesion(cuadros) {
  for (const c of cuadros) {
    c.tiene = null;
    if (!c.pelota) continue;
    let mejor = null, md = PARTIDO.en_mano;
    for (const p of c.personas) {
      const d = aMano(p, c.pelota);
      if (d < md && tamanoPelotaOk(p, c.pelota)) { md = d; mejor = p; }
    }
    c.tiene = mejor;
  }
}

// Equipos: dos colores de torso en Lab (k-medias). Sin separación suficiente, sin equipos.
export function agruparEquipos(colores) {
  if (colores.length < 6) return null;
  // Tres grupos (k-medias, arranque por el más lejano): el tercero junta lo que no es camiseta (piel, pared, una pose
  // mal ubicada). Quedan los dos más numerosos.
  const prom = (g) => [0, 1, 2].map((n) => mediana(g.map((c) => c[n])));
  const centros = [colores[0]];
  while (centros.length < 3) centros.push(colores.reduce((m, c) => (Math.min(...centros.map((z) => deltaE(c, z))) > Math.min(...centros.map((z) => deltaE(m, z))) ? c : m), colores[0]));
  let grupos = [];
  for (let it = 0; it < 15; it += 1) {
    grupos = centros.map(() => []);
    for (const c of colores) { let k = 0; centros.forEach((z, n) => { if (deltaE(c, z) < deltaE(c, centros[k])) k = n; }); grupos[k].push(c); }
    grupos.forEach((g, n) => { if (g.length) centros[n] = prom(g); });
  }
  const orden = [0, 1, 2].filter((n) => grupos[n].length).sort((x, y) => grupos[y].length - grupos[x].length);
  if (orden.length < 2) return null;
  const [a, b] = [centros[orden[0]], centros[orden[1]]];
  // Cada equipo tiene que tener una parte razonable de las muestras.
  if (grupos[orden[1]].length < PARTIDO.equipo_minimo * colores.length) return null;
  const separacion = deltaE(a, b);
  if (separacion < PARTIDO.equipos_delta) return null;
  return { centros: [a, b], separacion };
}
export function equipoDe(equipos, color) {
  if (!equipos || !color) return null;
  const [da, db] = equipos.centros.map((c) => deltaE(c, color));
  const id = da <= db ? 0 : 1;
  // Certeza del color: qué tan cerca está de su grupo comparado con el otro [heurística].
  const certeza = Math.max(0, Math.min(1, (Math.max(da, db) - Math.min(da, db)) / equipos.separacion));
  return { id, certeza };
}

export function labAHex([L, a, b]) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (f) => (f ** 3 > 216 / 24389 ? f ** 3 : (116 * f - 16) / (24389 / 27));
  const [X, Y, Z] = [0.95047 * inv(fx), inv(fy), 1.08883 * inv(fz)];
  const lin = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.2040 * Y + 1.0570 * Z];
  const s = lin.map((c) => Math.round(255 * Math.max(0, Math.min(1, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))));
  return `#${s.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
// Nombre aproximado del color, para el entrenador ("camiseta azul").
export function nombreColor([L, a, b]) {
  const croma = Math.hypot(a, b);
  if (croma < 12) return L > 70 ? 'blanca' : L < 30 ? 'negra' : 'gris';
  const h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  if (h < 20 || h >= 345) return L < 40 ? 'bordó' : 'roja';
  if (h < 60) return 'naranja';
  if (h < 100) return 'amarilla';
  if (h < 170) return 'verde';
  if (h < 230) return 'celeste';
  if (h < 300) return L < 24 ? 'azul oscura' : 'azul';
  return 'violeta';
}

// Nombres de los dos equipos; si coinciden, se distinguen por lo claro.
export function nombresEquipos(centros) {
  const n = centros.map((c) => `camiseta ${nombreColor(c)}`);
  if (n.length === 2 && n[0] === n[1]) {
    const clara = centros[0][0] >= centros[1][0] ? 0 : 1;
    n[clara] += ' (la más clara)'; n[1 - clara] += ' (la más oscura)';
  }
  return n;
}

// La persona p en el cuadro i: la de la misma pista.
const enCuadro = (c, pista) => c.personas.find((q) => q.pista === pista) ?? null;

// Releases: posesión seguida de suelta. → [{i (cuadro de la suelta), pista, persona}]
function buscarSueltas(cuadros, dt) {
  const sueltas = [];
  const ventana = Math.round(PARTIDO.posesion_ventana_s / dt), minimo = Math.max(1, Math.round(PARTIDO.posesion_s / dt));
  for (let i = 1; i < cuadros.length - 1; i += 1) {
    const c = cuadros[i];
    if (!c.pelota) continue;
    // Alguien la tuvo en los últimos 0,5 s. Dos jugadores pegados se cruzan y el seguidor pierde el número:
    // por eso se cuenta la posesión de cualquiera y el que suelta es el último que la tuvo.
    let n = 0, ultimo = null;
    for (let k = Math.max(0, i - ventana); k < i; k += 1) if (cuadros[k].tiene) { n += 1; ultimo = k; }
    if (n < minimo) continue;
    const dueno = cuadros[ultimo].tiene;
    const dx = c.fondo.x - cuadros[ultimo].fondo.x, dy = c.fondo.y - cuadros[ultimo].fondo.y;
    const cerca = (q) => (q.cadera && dueno.cadera ? Math.hypot(q.cadera.x - dx - dueno.cadera.x, q.cadera.y - dy - dueno.cadera.y) / dueno.tronco : Infinity);
    let p = enCuadro(c, dueno.pista);
    if (!p?.tronco) p = c.personas.filter((q) => q.tronco).reduce((m, q) => (cerca(q) < (m ? cerca(m) : PARTIDO.seguir_suelta) ? q : m), null);
    if (!p?.tronco) continue;
    // La pelota llega hasta acá sin saltos imposibles desde la mano (si salta, es otra detección: el aro, una cabeza).
    const enMano = cuadros[ultimo].pelota;
    if (!enMano || dist(c.pelota, enMano) / dueno.tronco > PARTIDO.salto_pelota * (i - ultimo)) continue;
    // Nadie la tiene ahora: la pelota está lejos de todas las manos.
    const d0 = aMano(p, c.pelota);
    if (d0 <= PARTIDO.suelta || c.tiene) continue;
    // La pelota sigue alejándose en el cuadro siguiente.
    const s = cuadros[i + 1], q = enCuadro(s, p.pista);
    // y nadie la tiene en el cuadro siguiente (un cuadro con la pose cruzada no es una suelta).
    if (!s.pelota) continue;
    // Si alguien la tiene en el cuadro siguiente, no es suelta; salvo que la pelota siga subiendo por encima de los hombros
    // (la mano del tirador acompaña el tiro y queda cerca un cuadro más).
    const sube = (c.pelota.y - (s.pelota.y - (s.fondo.y - c.fondo.y))) / p.tronco;
    const sigue = Boolean(p.hombros) && s.pelota.y < p.hombros.y + (s.fondo.y - c.fondo.y) && sube >= PARTIDO.sigue_subiendo;
    if (s.tiene && !sigue) continue;
    // Si la pelota del cuadro siguiente salta lejos, es otra detección (la verdadera salió del cuadro): no se usa para decidir.
    // Se compara con donde debería estar siguiendo su velocidad.
    const a = cuadros[i - 1].pelota;
    const px = a ? 2 * c.pelota.x - a.x : c.pelota.x, py = a ? 2 * c.pelota.y - a.y : c.pelota.y;
    const desvio = Math.hypot(s.pelota.x - (s.fondo.x - c.fondo.x) - px, s.pelota.y - (s.fondo.y - c.fondo.y) - py) / p.tronco;
    if (!sigue && q && desvio < PARTIDO.desvio_pelota && aMano(q, s.pelota) <= d0) continue;
    // Solo la primera suelta de esa posesión.
    if (sueltas.some((x) => i - x.i < ventana)) continue;
    sueltas.push({ i, pista: p.pista, persona: p, previo: cuadros[i - 1] });
  }
  return sueltas;
}

// ¿Sube la pelota al menos 1 T sobre los hombros del que la soltó en 0,3 s? (descontando la cámara)
function ascenso(cuadros, s, dt) {
  const p = s.persona, c0 = cuadros[s.i];
  const linea = p.hombros.y;
  const fin = Math.min(cuadros.length - 1, s.i + Math.round(PARTIDO.ascenso_s / dt));
  let mejor = -Infinity, propia = 0, previa = c0.pelota, kPrevia = s.i;
  for (let k = s.i; k <= fin; k += 1) {
    const b = cuadros[k].pelota;
    if (!b) continue;
    // Si la pelota salta de lugar, desde ahí es otra detección: el ascenso se mide solo con la trayectoria seguida.
    if (k > s.i && dist(b, previa) / p.tronco > PARTIDO.salto_pelota * (k - kPrevia)) break;
    previa = b; kPrevia = k;
    const y = b.y - (cuadros[k].fondo.y - c0.fondo.y); // en el marco del cuadro de la suelta
    mejor = Math.max(mejor, (linea - y) / p.tronco);
    propia = Math.max(propia, (c0.pelota.y - y) / p.tronco);
  }
  // Además la pelota tiene que moverse hacia arriba: algo quieto sobre los hombros (el aro, un cartel) no es un tiro.
  // Si sale del cuadro por arriba, subió.
  const antes = cuadros[s.i - 1]?.pelota;
  const salioArriba = c0.pelota.y < PARTIDO.borde_arriba && Boolean(antes) && antes.y - (cuadros[s.i - 1].fondo.y - c0.fondo.y) > c0.pelota.y;
  return propia >= PARTIDO.subida_propia || salioArriba ? mejor : -Infinity;
}

// ¿Otra persona la tiene antes de que la pelota empiece a bajar? (sin aro)
function esPase(cuadros, s, dt) {
  const fin = Math.min(cuadros.length - 1, s.i + Math.round(PARTIDO.no_es_pase_s / dt));
  let alto = cuadros[s.i].pelota.y, bajando = 0;
  for (let k = s.i + 1; k <= fin; k += 1) {
    const c = cuadros[k];
    // Otra persona: otro número y lejos del lugar del tirador (el número solo se pierde cuando dos se cruzan).
    if (c.tiene && c.tiene.pista !== s.pista) {
      const t0 = s.persona, dx = c.fondo.x - cuadros[s.i].fondo.x, dy = c.fondo.y - cuadros[s.i].fondo.y;
      const lejos = !c.tiene.cadera || !t0.cadera || Math.hypot(c.tiene.cadera.x - dx - t0.cadera.x, c.tiene.cadera.y - dy - t0.cadera.y) / t0.tronco > PARTIDO.otra_persona;
      if (lejos) return true;
    }
    if (c.pelota) {
      const y = c.pelota.y - (c.fondo.y - cuadros[s.i].fondo.y);
      if (y > alto + 0.01) bajando += 1; else { alto = Math.min(alto, y); bajando = 0; }
      if (bajando >= 2) return false;
    }
  }
  return false;
}

function brazoArriba(p, b, grupo) {
  const manos = [15, 16].map((n) => p.pts[n]).filter((q) => q && q.visibilidad >= 0.3);
  if (!manos.length) return null;
  const m = manos.reduce((a, q) => (dist(q, b) < dist(a, b) ? q : a));
  return (m.y - p.hombros.y) / p.tronco <= (PARTIDO.brazo_arriba[grupo] ?? 0.2);
}

// Tiro libre: el tirador y al menos otras 2 personas quietas entre sí durante 1 s; nadie a menos de 1,5 T.
function esTiroLibre(cuadros, s, dt) {
  const ini = s.i - Math.round(PARTIDO.quieto_s / dt);
  if (ini < 0) return false;
  const p0 = enCuadro(cuadros[ini], s.pista);
  if (!p0) return false;
  const otros = cuadros[s.i - 1].personas.filter((q) => q.cadera && q.pista !== s.pista && enCuadro(cuadros[ini], q.pista)?.cadera);
  let quietos = 0;
  for (const q of otros) {
    let ok = true;
    const d0 = dist(p0.cadera, enCuadro(cuadros[ini], q.pista).cadera);
    for (let k = ini; k < s.i; k += 1) {
      const a = enCuadro(cuadros[k], s.pista), b = enCuadro(cuadros[k], q.pista);
      if (!a?.cadera || !b?.cadera) continue;
      if (Math.abs(dist(a.cadera, b.cadera) - d0) / a.tronco > PARTIDO.quieto) { ok = false; break; }
    }
    if (ok) quietos += 1;
    if (dist(s.persona.cadera, q.cadera) / s.persona.tronco < PARTIDO.nadie_cerca) return false;
  }
  return quietos >= PARTIDO.formacion - 1;
}

// Señales de apoyo (ficha). → número, booleano o null si no se puede evaluar.
// Cuánto se abre el codo del brazo que lanza en los 0,2 s antes de la suelta (grados).
function extensionBrazo(cuadros, s, dt) {
  const ini = s.i - Math.max(1, Math.round(0.2 / dt));
  const a = ini >= 0 ? enCuadro(cuadros[ini], s.pista) : null, b = enCuadro(cuadros[s.i], s.pista);
  if (!a?.pts || !b?.pts) return null;
  const lado = [[11, 13, 15], [12, 14, 16]];
  const pelota = cuadros[ini].pelota ?? cuadros[s.i].pelota;
  const elegido = pelota ? lado.reduce((m, l) => (dist(b.pts[l[2]], pelota) < dist(b.pts[m[2]], pelota) ? l : m)) : lado[1];
  const ang = (p) => { const [h, c, m] = elegido.map((n) => p.pts[n]); if (![h, c, m].every((q) => q.visibilidad >= 0.5)) return null; const v1 = { x: h.x - c.x, y: h.y - c.y }, v2 = { x: m.x - c.x, y: m.y - c.y }; return Math.acos(Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y))))) * 180 / Math.PI; };
  const [x, y] = [ang(a), ang(b)];
  return x === null || y === null ? null : y - x;
}
// Cuánto suben los dos tobillos (en T) entre 0,3 s antes y 0,1 s después de la suelta, descontando la cámara.
function subidaTobillos(cuadros, s, dt) {
  const ini = Math.max(0, s.i - Math.round(0.3 / dt)), fin = Math.min(cuadros.length - 1, s.i + Math.round(0.1 / dt));
  const base = enCuadro(cuadros[Math.max(0, ini - 1)], s.pista);
  if (!base?.pts || ![27, 28].every((n) => base.pts[n].visibilidad >= 0.5)) return null;
  const piso = Math.max(base.pts[27].y, base.pts[28].y);
  let mejor = null;
  for (let k = ini; k <= fin; k += 1) {
    const p = enCuadro(cuadros[k], s.pista);
    if (!p?.pts || ![27, 28].every((n) => p.pts[n].visibilidad >= 0.5)) continue;
    const dy = cuadros[k].fondo.y - cuadros[Math.max(0, ini - 1)].fondo.y;
    const sube = (piso - (Math.max(p.pts[27].y, p.pts[28].y) - dy)) / base.tronco;
    mejor = mejor === null ? sube : Math.max(mejor, sube);
  }
  return mejor;
}
// Tiro libre: al menos 2 de los demás se mueven más de 0,5 T en los 0,7 s siguientes, y ninguno antes.
function arranqueTrasSuelta(cuadros, s, dt) {
  const fin = Math.min(cuadros.length - 1, s.i + Math.round(0.7 / dt)), ini = Math.max(0, s.i - Math.round(0.7 / dt));
  const otros = cuadros[s.i].personas.filter((q) => q.pista !== s.pista && q.cadera);
  if (otros.length < 2) return null;
  const mueve = (q, a, b) => { const pa = enCuadro(cuadros[a], q.pista), pb = enCuadro(cuadros[b], q.pista); if (!pa?.cadera || !pb?.cadera) return null; const dx = cuadros[b].fondo.x - cuadros[a].fondo.x; return Math.abs(pb.cadera.x - dx - pa.cadera.x) / q.tronco > 0.5; };
  const despues = otros.map((q) => mueve(q, s.i, fin)).filter((v) => v === true).length;
  const antes = otros.map((q) => mueve(q, ini, s.i)).filter((v) => v === true).length;
  return despues >= 2 && antes === 0;
}

function variasPelotas(c, T) {
  const claras = c.pelotas.filter((b) => b.confianza >= PARTIDO.pelota_clara);
  return claras.some((a, i) => claras.some((b, j) => j > i && dist(a, b) / T > PARTIDO.salto_pelota));
}

function factorCamara(cuadros, desde, hasta, dt) {
  let max = 0;
  for (let k = Math.max(1, desde); k <= hasta; k += 1) max = Math.max(max, Math.hypot(cuadros[k].camara.dx, cuadros[k].camara.dy) / dt);
  return max < 0.1 ? 1 : max <= PARTIDO.camara_rapida ? 0.8 : null;
}

// Tramos en que no se pudo mirar: cámara muy rápida, o menos de 2 personas con pose.
function tramosSinVista(cuadros, dt) {
  // Ficha: sin pelota y con menos de 2 personas con pose, o cámara muy rápida.
  const malo = cuadros.map((c) => Math.hypot(c.camara.dx, c.camara.dy) / dt > PARTIDO.camara_rapida || (!c.pelota && c.personas.filter((p) => p.tronco).length < 2));
  const tramos = [];
  let ini = null;
  malo.forEach((m, i) => {
    if (m && ini === null) ini = i;
    if ((!m || i === malo.length - 1) && ini !== null) {
      const fin = m ? i : i - 1;
      if ((fin - ini + 1) * dt >= PARTIDO.sin_vista_s) tramos.push({ inicio: cuadros[ini].t, fin: cuadros[fin].t });
      ini = null;
    }
  });
  return tramos;
}

// Pasada rápida → tramos para leer en detalle: la pelota cerca de una mano y, en el medio segundo siguiente,
// por encima de los hombros de esa persona. Laxo a propósito: la decisión se toma con la lectura detallada.
export function ventanasDeSuelta(lectura, duracion) {
  const { cuadros, dt } = seguirPartido(lectura);
  const tiempos = [];
  const despues = Math.round(0.5 / dt);
  cuadros.forEach((c, i) => {
    for (const p of c.personas) {
      if (!p.tronco) continue;
      // Pelota cerca de la mano (vista o no en este cuadro: cualquier candidata).
      const cerca = [c.pelota, ...c.pelotas.filter((b) => b.confianza >= PARTIDO.candidata_puntaje)].filter(Boolean).some((b) => aMano(p, b) < PARTIDO.candidata_mano && tamanoPelotaOk(p, b));
      if (!cerca) continue;
      for (let k = i + 1; k <= Math.min(cuadros.length - 1, i + despues); k += 1) {
        const dy = cuadros[k].fondo.y - c.fondo.y;
        if ([cuadros[k].pelota, ...cuadros[k].pelotas.filter((b) => b.confianza >= PARTIDO.candidata_puntaje)].filter(Boolean).some((b) => (p.hombros.y - (b.y - dy)) / p.tronco >= PARTIDO.candidata_sube && Math.abs(b.x - p.cadera.x) / p.tronco < 4)) { tiempos.push(c.t); break; }
      }
    }
  });
  const tramos = [];
  for (const t of tiempos) {
    const [a, b] = [Math.max(0, t - PARTIDO.ventana_antes_s), Math.min(duracion, t + PARTIDO.ventana_despues_s)];
    const ultimo = tramos.at(-1);
    if (ultimo && a <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], b); else tramos.push([a, b]);
  }
  return tramos;
}

// Los cuadros con la pelota elegida y quién la tiene. Exportada para revisar paso a paso.
export function seguirPartido(lectura) {
  const cuadros = preparar(lectura);
  const dt = 1 / lectura.cuadros_por_segundo;
  acumularCamara(cuadros);
  seguirPersonas(cuadros);
  quitarFijas(cuadros, dt);
  elegirPelota(cuadros);
  completarPelota(cuadros, dt);
  marcarPosesion(cuadros);
  return { cuadros, dt };
}

// lectura: salida de leerPartido. → {jugadas, equipos, avisos, tramos_sin_vista}
// Los dos equipos del video, por el color de torso de cada persona seguida. → {centros, separacion} o null
export function equiposDeCuadros(cuadros) {
  const porPista = new Map();
  // Se descartan los colores parecidos al piso de ese cuadro (jugador agachado: el torso tapa poco).
  for (const c of cuadros) for (const p of c.personas) if (p.pista && p.color && p.alto >= 0.08 && !(c.piso && deltaE(p.color, c.piso) < PARTIDO.piso_delta)) { if (!porPista.has(p.pista)) porPista.set(p.pista, []); porPista.get(p.pista).push(p.color); }
  const colores = [...porPista.values()].filter((l) => l.length >= 3).flatMap((l) => { const m = [0, 1, 2].map((n) => mediana(l.map((c) => c[n]))); return Array(Math.min(l.length, 20)).fill(m); });
  return agruparEquipos(colores);
}

// ¿q está de frente a A? La nariz de q del lado de A respecto del medio de sus orejas.
export function deFrente(q, A) {
  if (!q.pts || !A.cadera || !q.cadera) return false;
  const orejas = medio(q.pts[7], q.pts[8]);
  return Math.sign(q.pts[0].x - orejas.x) === Math.sign(A.cadera.x - q.cadera.x);
}

export function buscarJugadas(lectura, { grupo_edad = 'mayores' } = {}) {
  const { cuadros, dt } = seguirPartido(lectura);
  const base = cuadros;
  // Un color por persona seguida (mediana), para que un brazo o la luz de un cuadro no armen un equipo.
  const equipos = equiposDeCuadros(cuadros);
  const colorPista = (pista, desde, hasta, cuadros = base) => {
    const cs = [];
    for (let k = Math.max(0, desde); k <= Math.min(cuadros.length - 1, hasta); k += 1) { const p = enCuadro(cuadros[k], pista); if (p?.color) cs.push(p.color); }
    return cs.length ? [0, 1, 2].map((n) => mediana(cs.map((c) => c[n]))) : null;
  };
  const describirEquipo = (pista, desde, hasta, cuadros = base) => {
    const color = colorPista(pista, desde, hasta, cuadros);
    const e = equipoDe(equipos, color);
    if (!e || e.certeza < PARTIDO.color_certeza) return null;
    const centro = equipos.centros[e.id];
    return { id: `equipo_${e.id + 1}`, muestra_color: labAHex(centro), nombre: nombresEquipos(equipos.centros)[e.id], certeza_color: Math.round(e.certeza * 100) / 100 };
  };

  const jugadas = [];
  // Las sueltas se deciden con la lectura detallada, si la hay; si no, con la rápida.
  const fuentes = Array.isArray(lectura.ventanas) ? lectura.ventanas.map((v) => seguirPartido({ ...lectura, cuadros_por_segundo: v.cuadros_por_segundo, cuadros: v.cuadros })) : [{ cuadros, dt }];
  for (const fuente of fuentes) jugadasDeSuelta(fuente.cuadros, fuente.dt);
  function jugadasDeSuelta(cuadros, dt) {
  const describirEquipoAca = (pista, desde, hasta) => describirEquipo(pista, desde, hasta, cuadros);
  for (const s of buscarSueltas(cuadros, dt)) {
    const p = s.persona, b = cuadros[s.i].pelota;
    const senales = [];
    const marcar = (senal, obligatoria, cumple, estimada = false) => { senales.push({ senal, obligatoria, cumple, estimada }); return cumple; };
    marcar('posesion', true, true); marcar('suelta', true, true);
    const sube = ascenso(cuadros, s, dt);
    if (!marcar('ascenso', true, sube >= PARTIDO.ascenso)) continue;
    if (!marcar('no_es_pase', true, !esPase(cuadros, s, dt))) continue;
    const camara = factorCamara(cuadros, s.i - Math.round(1 / dt), s.i + Math.round(PARTIDO.ascenso_s / dt), dt);
    if (camara === null) continue;
    const libre = esTiroLibre(cuadros, s, dt);
    let tipo, subtipo;
    if (libre) { tipo = 'tiro_libre'; subtipo = null; } else {
      const arriba = brazoArriba(s.previo.personas.find((q) => q.pista === s.pista) ?? p, s.previo.pelota ?? b, grupo_edad);
      if (!marcar('brazo_arriba', true, arriba === true)) continue;
      // Sin aro detectado no se lista como bandeja (ficha): queda como tiro.
      tipo = 'tiro'; subtipo = 'sin_determinar';
    }
    // Si el aro no se buscó en este video, la señal no se evalúa (el factor `aro` ya lo descuenta).
    if (cuadros.some((c) => c.aro)) marcar('aro_visible', false, Boolean(cuadros[s.i].aro));
    if (tipo === 'tiro') {
      const ext = extensionBrazo(cuadros, s, dt);
      if (ext !== null) marcar('extension_brazos', false, ext >= PARTIDO.extension);
      const salto = subidaTobillos(cuadros, s, dt);
      if (salto !== null) { const salta = marcar('salto', false, salto >= PARTIDO.salto); subtipo = salta ? 'con_salto' : 'sin_salto'; }
    } else {
      const arr = arranqueTrasSuelta(cuadros, s, dt);
      if (arr !== null) marcar('arranque_tras_suelta', false, arr);
      const salto = subidaTobillos(cuadros, s, dt);
      if (salto !== null) marcar('sin_salto', false, salto < PARTIDO.salto);
    }
    const visibles = [11, 12, 15, 16, 23, 24].map((n) => p.pts[n]?.visibilidad ?? 0);
    const apoyo = senales.filter((x) => !x.obligatoria);
    const factores = {
      apoyo: apoyo.length ? 0.6 + 0.4 * apoyo.filter((x) => x.cumple).length / apoyo.length : 0.7,
      pose: visibles.reduce((n, v) => n + v, 0) / visibles.length,
      pelota: 1,
      aro: cuadros[s.i].aro ? 1 : 0.75,
      camara,
      tamano: p.alto >= PARTIDO.persona_normal ? 1 : 0.8,
      // Dos pelotas claras y separadas en el cuadro (ficha: 0,5). Los candidatos dudosos no cuentan.
      varias_pelotas: variasPelotas(cuadros[s.i], p.tronco) ? 0.5 : 1,
    };
    const certeza = Math.round(Object.values(factores).reduce((n, v) => n * v, 1) * 100) / 100;
    if (certeza < PARTIDO.posibles) continue;
    // Con o sin salto solo con certeza alta (ficha).
    if (tipo === 'tiro' && certeza < PARTIDO.subtipo_certeza) subtipo = 'sin_determinar';
    const t = cuadros[s.i].t;
    jugadas.push({
      tipo, subtipo, inicio_s: cuadros[Math.max(0, s.i - Math.round(1 / dt))].t, momento_clave_s: t, fin_s: cuadros[Math.min(cuadros.length - 1, s.i + Math.round(1 / dt))].t,
      ventana_mostrar_s: [Math.max(0, t - PARTIDO.antes_s), Math.min(lectura.duracion, t + PARTIDO.despues_s)],
      equipo: describirEquipoAca(s.pista, s.i - Math.round(1 / dt), s.i), equipo_rival: null,
      certeza, factores_certeza: Object.fromEntries(Object.entries(factores).map(([k, v]) => [k, Math.round(v * 100) / 100])),
      senales, seccion: certeza >= PARTIDO.mostrar ? 'principal' : 'posibles',
    });
  }
  }
  // Defensa con balón: A la tiene 1 s o más; B, del otro equipo, cerca y de frente.
  if (equipos) {
    const n = Math.round(PARTIDO.defensa_s / dt);
    let actual = null;
    const cerrar = () => {
      if (actual && actual.fin - actual.ini + 1 >= n) {
        const [ini, fin] = [actual.ini, Math.min(actual.fin, actual.ini + Math.round(PARTIDO.defensa_max_s / dt))];
        jugadas.push({
          tipo: 'defensa_balon', subtipo: null, inicio_s: cuadros[ini].t, momento_clave_s: cuadros[Math.floor((ini + fin) / 2)].t, fin_s: cuadros[fin].t,
          ventana_mostrar_s: [Math.max(0, cuadros[ini].t - 1), Math.min(lectura.duracion, cuadros[fin].t + 1)],
          equipo: describirEquipo(actual.b, ini, fin), equipo_rival: describirEquipo(actual.a, ini, fin),
          certeza: 0.5, factores_certeza: null, senales: [], seccion: 'defensa',
        });
      }
      actual = null;
    };
    for (let i = 0; i < cuadros.length; i += 1) {
      const c = cuadros[i], A = c.tiene;
      let B = null;
      if (A?.tronco && A.color) {
        const eA = equipoDe(equipos, A.color);
        for (const q of c.personas) {
          if (q === A || !q.tronco || !q.color || !q.pts) continue;
          const eB = equipoDe(equipos, q.color);
          if (!eA || !eB || eA.id === eB.id || eA.certeza < PARTIDO.color_certeza || eB.certeza < PARTIDO.color_certeza) continue;
          const r = q.tronco / A.tronco;
          if (r < PARTIDO.dos_personas[0] || r > PARTIDO.dos_personas[1]) continue;
          const d = Math.abs(q.cadera.x - A.cadera.x) / ((q.tronco + A.tronco) / 2);
          if (d < PARTIDO.defensa_min || d > PARTIDO.defensa_max) continue;
          // De frente: la nariz de B del lado de A respecto del medio de sus orejas.
          if (!deFrente(q, A)) continue;
          B = q; break;
        }
      }
      if (B && actual && actual.a === A.pista && actual.b === B.pista) actual.fin = i;
      else if (B && actual && i - actual.fin <= Math.round(PARTIDO.hueco_s / dt) && actual.a === A.pista) actual.fin = i;
      else { cerrar(); if (B) actual = { a: A.pista, b: B.pista, ini: i, fin: i }; }
    }
    cerrar();
  }
  // Una misma jugada vista dos veces seguidas se une.
  jugadas.sort((a, b) => a.momento_clave_s - b.momento_clave_s);
  const unidas = jugadas.filter((j, k) => !jugadas.slice(0, k).some((o) => o.tipo === j.tipo && j.momento_clave_s - o.momento_clave_s < PARTIDO.union_s));
  const avisos = [];
  if (!equipos) avisos.push({ aviso_id: 'sin_equipos', texto: 'No pude separar los equipos por color: las camisetas se parecen o la luz cambia mucho. Te muestro las jugadas sin equipo.' });
  const sinVista = tramosSinVista(cuadros, dt);
  const tiempoSin = sinVista.reduce((n, x) => n + x.fin - x.inicio, 0);
  if (tiempoSin > 0.3 * lectura.duracion) avisos.push({ aviso_id: 'mucho_sin_vista', texto: 'En buena parte del video no se ve el juego. Probá seguir la pelota con movimientos más lentos.' });
  if (!cuadros.some((c) => c.aro)) avisos.push({ aviso_id: 'sin_aro', texto: 'No encontré el aro en el video: las bandejas se muestran como tiros.' });
  return {
    jugadas: unidas, avisos, tramos_sin_vista: sinVista,
    equipos: equipos ? equipos.centros.map((c, k) => ({ id: `equipo_${k + 1}`, muestra_color: labAHex(c), nombre: nombresEquipos(equipos.centros)[k] })) : [],
  };
}
