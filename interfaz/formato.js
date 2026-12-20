// Textos a partir de datos. Funciones puras: no tocan la página.

export function numero(valor, decimales = 2) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return '';
  let texto = valor.toFixed(decimales);
  if (decimales > 0) texto = texto.replace(/\.?0+$/, '');
  if (/^-0$/.test(texto)) texto = '0';
  return texto.replace('-', '−').replace('.', ',');
}

// Medidas en palabras que entiende cualquiera (no "largos de tronco"): el motor mide en largos de
// tronco para que valga para cualquier altura; acá se dice "su torso", de los hombros a la cadera.
export const QUE_ES_TORSO = 'Su torso es lo que mide de los hombros a la cadera: así la medida sirve para cualquier altura.';
const TRONCO = /^largos de tronco(?: (.+))?$/;
const PIE = /^coincide/;
// Hacia dónde va un valor con signo, por criterio: [negativo, positivo, cero].
const SENTIDOS = {
  desplazamiento_final: ['hacia atrás', 'hacia el aro', 'en el mismo lugar'],
  altura_pelota: ['por debajo del ojo', 'por encima del ojo', 'a la altura del ojo'],
};
function torso(v) {
  const a = Math.abs(v);
  if (a < 0.995) return `${numero(Math.round(a * 100), 0)} % de su torso`;
  if (a < 1.05) return 'lo mismo que su torso';
  return `${numero(Math.round(a * 10) / 10, 1)} veces su torso`;
}
// Unidades de la defensa, dichas en palabras comunes.
const PALABRAS = {
  '% de la altura de la cadera': '% más baja que de pie',
  'puntos de % de la altura de la cadera': '% de su altura de pie',
  'veces el ancho de hombros': 'veces el ancho de sus hombros',
  'anchos de hombros por segundo': 'veces el ancho de sus hombros por segundo',
};
const enPalabras = (unidad) => PALABRAS[unidad] ?? unidad;
export const usaTorso = (unidad) => TRONCO.test(unidad ?? '');
export function nombreUnidad(unidad) {
  const m = TRONCO.exec(unidad ?? '');
  return m ? `torsos${m[1] ? ` ${m[1]}` : ''} (1 = de los hombros a la cadera)` : enPalabras(unidad);
}

export function conUnidad(valor, unidad, criterioId = null) {
  unidad = enPalabras(unidad);
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return 'sin dato';
  if (unidad === 'grados') return `${numero(valor, 0)}°`;
  if (PIE.test(unidad ?? '')) return valor >= 1 ? 'pie contrario a la mano' : 'mismo lado que la mano';
  const m = TRONCO.exec(unidad ?? '');
  if (m) {
    const sentido = SENTIDOS[criterioId];
    if (sentido && Math.abs(valor) < 0.005) return sentido[2];
    const signo = sentido && Math.abs(valor) >= 0.005 ? ` ${sentido[valor < 0 ? 0 : 1]}` : '';
    return `${!sentido && valor < 0 ? '−' : ''}${torso(valor)}${m[1] ? ` ${m[1]}` : ''}${signo}`;
  }
  return `${numero(valor)} ${unidad ?? ''}`.trim();
}

export const conSigno = (valor, unidad) => `${valor > 0 ? '+' : ''}${conUnidad(valor, unidad)}`;

// Un extremo null significa "sin límite de ese lado" (D-09).
export function objetivo(rango, unidad, criterioId = null) {
  unidad = enPalabras(unidad);
  if (!Array.isArray(rango)) return 'sin rango';
  const [desde, hasta] = rango;
  const hayDesde = typeof desde === 'number';
  const hayHasta = typeof hasta === 'number';
  if (PIE.test(unidad ?? '')) return conUnidad(hayDesde ? desde : hasta, unidad);
  // Con sentido y un extremo en cero: "a la altura del ojo o por encima del ojo".
  const sentido = usaTorso(unidad) && SENTIDOS[criterioId];
  if (sentido && hayDesde && !hayHasta && Math.abs(desde) < 0.005) return `${sentido[2]} o ${sentido[1]}`;
  if (sentido && hayHasta && !hayDesde && Math.abs(hasta) < 0.005) return `${sentido[2]} o ${sentido[0]}`;
  const sinUnidad = unidad === 'grados' || usaTorso(unidad) ? null : unidad;
  if (hayDesde && hayHasta) return `de ${sinUnidad ? numero(desde) : conUnidad(desde, unidad, criterioId)} a ${conUnidad(hasta, unidad, criterioId)}`;
  if (hayHasta) return `hasta ${conUnidad(hasta, unidad, criterioId)}`;
  if (hayDesde) return `desde ${conUnidad(desde, unidad, criterioId)}`;
  return 'sin rango';
}

// Cortes de presentación. El motor entrega el número; acá solo se lo nombra.
// En pantalla se llama certeza (D-18); los campos de los datos siguen siendo "confianza".
export function certeza(valor) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return { nivel: 'desconocida', texto: 'sin dato' };
  // El nivel sale del número que se muestra, para que nunca se contradigan.
  const puntos = Math.round(valor * 100);
  const nivel = puntos < 50 ? 'baja' : puntos < 80 ? 'media' : 'alta';
  return { nivel, texto: `${nivel}, ${deCien(valor)}` };
}
// Sin "%": no es una probabilidad (RF-46).
export const deCien = (valor) => `${Math.round(valor * 100)} de 100`;

export function lista(elementos) {
  const textos = elementos.map(String);
  if (textos.length < 2) return textos.join('');
  return `${textos.slice(0, -1).join(', ')} y ${textos.at(-1)}`;
}

// Un grupo puede reunir varias categorías de la CAB. Los motores anteriores entregaban una sola, en cab.
export const categoriasCab = (c) => lista((c?.categorias_cab ?? [c?.cab]).map((x) => (typeof x === 'object' ? x?.codigo ?? x?.nombre : x)).filter(Boolean));
export function nombreCategoria(c) {
  if (!c) return 'Sin categoría';
  const cab = categoriasCab(c);
  return cab && !c.nombre.includes(cab) ? `${c.nombre} (${cab})` : c.nombre;
}
export function nacidos(c) {
  if (c?.anios_texto) return /^nacid/i.test(c.anios_texto) ? c.anios_texto : `Nacidos en ${c.anios_texto}`;
  return c?.anios?.length ? `Nacidos en ${lista([...c.anios].sort((a, b) => a - b))}` : '';
}

export function fechaLocal(momento = new Date()) {
  const f = momento instanceof Date ? momento : new Date(momento);
  const dos = (n) => String(n).padStart(2, '0');
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
}

export function fechaYHora(instante) {
  const f = new Date(instante);
  if (Number.isNaN(f.getTime())) return 'sin fecha';
  const dos = (n) => String(n).padStart(2, '0');
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${f.getFullYear()}, ${dos(f.getHours())}:${dos(f.getMinutes())}`;
}

export function segundos(valor) {
  return typeof valor === 'number' && Number.isFinite(valor) ? `${valor.toFixed(2).replace('.', ',')} s` : '';
}

const FASES = { preparacion: 'Preparación', carga: 'Carga', elevacion: 'Elevación', liberacion: 'Liberación', seguimiento: 'Seguimiento',
  aproximacion: 'Aproximación', pasos: 'Recogida y pasos', despegue: 'Despegue', elevacion_suelta: 'Elevación y suelta', caida: 'Caída',
  parado: 'Parado', posicion: 'Posición', desplazamiento: 'Desplazamiento', cambio_direccion: 'Cambio de dirección' };
export const nombreEjercicio = (id) => ({ bandeja: 'Bandeja', defensa: 'Defensa' }[id] ?? 'Tiro libre');
const DIMENSION = { angulos: 'Ángulos', fuerza: 'Fuerza', motricidad: 'Motricidad' };
export const nombreDimension = (d) => DIMENSION[d] ?? String(d);
const ESTADO = { bien: 'Muy bien', a_mejorar: 'Para mejorar', sin_dato: 'Sin dato', sin_criterio: 'Sin criterio', no_aplica: 'No se evalúa en esta fase' };
// Lo estimado lo dice siempre con la palabra. "Sin dato" es cuando no hay ni para estimar.
export const nombreEstado = (e) => ESTADO[e] ?? ESTADO.sin_dato;
export const nombreFase = (fase) => FASES[fase] ?? String(fase ?? '').replaceAll('_', ' ');
