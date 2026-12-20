// Puntos limpios + categoría + criterios → resultado. Función pura.
import { estadoDeDimension, estadoDeFase, elegirCorrecciones } from './analisis.js';
import { PUNTOS } from './constantes.js';
import { grupoDe, textosDe } from './criterios.js';
import { ErrorGrowB } from './errores.js';
import { botePosible, detectarFases } from './fases.js';
import { redondear } from './geometria.js';
import { liberacionDe } from './liberacion.js';
import { prepararSeries } from './limpieza.js';
import { direccionDelTiro, medir, revisarCamara } from './metricas.js';
import { seguimiento } from './mirada.js';
import { ajustarVuelo, estimarAro, rapidezEn } from './vuelo.js';
import { datosBandeja, eventosBandeja, fasesBandeja, manoDeLaBandeja, medirBandeja, reconocerVolcada } from './bandeja.js';
import { datosDefensa, eventosDefensa, fasesDefensa, medirDefensa } from './defensa.js';

const EPS = 1e-9;
const numero = (n) => typeof n === 'number' && Number.isFinite(n);
const SIN_TEXTOS = { que: '', como: '', por_que: '', ejercicio_correctivo: '' };
// Se definieron para tirar con una mano (ficha, sección 6).
const DE_UNA_MANO = ['extension_codo', 'altura_pelota', 'impulso_codo', 'muneca_final'];
const DIAMETRO_ARO = 0.45; // m, interior del aro

// El límite es el objetivo más la tolerancia. Estar justo en el límite es correcto.
// margen null: error todavía sin medir, así que no se puede saber si cruza el límite.
export function comparar(valor, [minimo, maximo], tolerancia, margen) {
  const faltante = Math.max(
    minimo === null ? -Infinity : (minimo - tolerancia) - valor,
    maximo === null ? -Infinity : valor - (maximo + tolerancia),
  );
  if (margen !== null && Math.abs(faltante) <= margen + EPS) return 'dentro_del_margen';
  return faltante > EPS ? 'corregir' : 'correcto';
}

export function revisarPuntos(p) {
  const anterior = (c, i) => i === 0 || c.segundo > p.cuadros[i - 1].segundo;
  const pelotaBien = (b) => b === null || b === undefined || [b.x, b.y, b.radio, b.confianza].every(numero);
  const valido = p && PUNTOS[p.mano] && p.ancho > 0 && p.alto > 0 && Array.isArray(p.cuadros) && p.cuadros.length > 1
    && p.cuadros.every((c, i) => numero(c?.segundo) && anterior(c, i) && pelotaBien(c.pelota)
      && (c.puntos === null || (c.puntos?.length === 33 && c.puntos.every((q) => numero(q?.x) && numero(q.y) && numero(q.visibilidad)))));
  if (!valido) throw new ErrorGrowB('puntos_invalidos', 'Los datos de este análisis no se pueden leer. Analizá el video de nuevo.');
}

// Un criterio medido → todo lo que la regla y la interfaz necesitan.
export function evaluarCriterio(c, g, contexto, instante, medidor = medir) {
  const base = {
    criterio_id: c.criterio_id, nombre: c.nombre, peso: g.peso ?? null, estado: 'sin_criterio', estimado: false, valor: null, unidad: c.unidad,
    objetivo: g.objetivo ?? null, tolerancia: g.tolerancia ?? null, confianza: null, confianza_detalle: null, momento: null, geometria: null,
    orientativo: g.estado !== 'activo', textos: null, motivo_sin_dato: null, prioridad: g.prioridad ?? null, respaldo: c.respaldo,
  };
  if (g.estado === 'sin_criterio') return { ...base, motivo_sin_dato: `No hay un criterio de "${c.nombre}" para la categoría ${contexto.nombre}. No es un problema del video.` };
  const m = medidor(c, contexto);
  const t = textosDe(c, contexto.grupo_edad);
  const textos = { ...SIN_TEXTOS, si_sale_bien: t.bien };
  if (m.motivo) return { ...base, estado: 'sin_dato', textos, motivo_sin_dato: m.motivo, no_es_video: Boolean(m.noVideo) };
  const propuesto = m.alcanza ? 'correcto' : comparar(m.valor, g.objetivo, g.tolerancia, g.error_medicion);
  const bajo = g.objetivo[0] !== null && m.valor < g.objetivo[0];
  return {
    ...base, estado: propuesto === 'corregir' ? 'a_mejorar' : 'bien', propuesto,
    // Ante la duda no se corrige (RN-03), y se marca.
    estimado: m.estimado || propuesto === 'dentro_del_margen',
    valor: m.valor, confianza: m.confianza, confianza_detalle: m.confianza_detalle, momento: instante(m.indice), geometria: m.geometria,
    textos: propuesto === 'corregir' ? { ...textos, ...(bajo ? t.si_bajo : t.si_alto) } : textos,
  };
}

// Datos que se muestran sin compararlos con nada (ficha, 4.6).
function describir(criterios, grupo, { s, liberacion, fases, puntosVideo }, instante) {
  const definir = (id) => criterios.datos_sin_juicio?.find((d) => d.id === id) ?? { id, nombre: id, unidad: '', aclaracion: null };
  const dato = (id, valor, i, estimado, extra = {}) => ({ ...definir(id), valor, momento: i === null ? null : instante(i), estimado, ...extra });
  if (!liberacion || !s.tronco) return [];
  const salida = liberacion.cuadro;
  const ramas = ['femenina', 'masculina'].map((rama) => {
    const diametro = criterios.pelotas[grupo.pelota[rama]].diametro_m;
    const v = ajustarVuelo(s, salida, diametro);
    return { rama, pelota: grupo.pelota[rama], valor: v && redondear(rapidezEn(v, s.t[salida]), 1) };
  });
  const iguales = !grupo.pelota.depende_de_rama;
  const lista = [dato('velocidad_pelota', iguales ? ramas[0].valor : null, salida, true, iguales ? {} : { valores: ramas })];
  const desde = fases.flexion.indice ?? Math.max(0, salida - 1);
  let k = null;
  const sube = s.t.map((_, i) => {
    const [a, b] = [i - 1, i + 1].map((j) => (j >= 0 && j < s.t.length ? s.amplia.punto(s.lado.cadera, j) : null));
    return a && b ? (a.y - b.y) / s.tronco / (s.t[i + 1] - s.t[i - 1]) : null;
  });
  for (let i = desde; i <= salida; i += 1) if (sube[i] !== null && (k === null || sube[i] > sube[k])) k = i;
  lista.push(dato('velocidad_cadera', k === null ? null : redondear(sube[k], 2), k, k === null || s.estimado(s.lado.cadera, k)));
  const c = puntosVideo.cuadros[salida];
  const cara = seguimiento(c, puntosVideo.ancho, puntosVideo.alto);
  lista.push(dato('mirada_pelota', cara === null ? null : redondear(cara, 0), salida, Boolean(c.mirada?.estimado || c.pelota?.estimado)));
  return lista;
}

// Fases con su tilde, correcciones y mediciones a validar: igual para todos los ejercicios.
function completarSalida(criterios, grupo, evaluados, ubicadas, salida, metodoSalida) {
  const { grupo_edad, nombre } = grupo;
  for (const f of criterios.fases) {
    const lista = f.criterios.map((id) => evaluados.get(id));
    const ubicada = ubicadas.find((u) => u.fase === f.id);
    salida.analisis_fases.push({
      fase: f.id, nombre: f.nombre, inicio: ubicada?.inicio ?? null, fin: ubicada?.fin ?? null,
      ...(f.descriptiva ? { estado: 'no_aplica', estimado: false } : estadoDeFase(lista, Boolean(ubicada), { tildeSinPrincipales: criterios.ejercicio !== 'tiro_libre' })),
      orientativo: lista.some((c) => c.estado !== 'sin_criterio' && c.orientativo),
      dimensiones: criterios.dimensiones.map(({ id }) => {
        const propios = lista.filter((c) => criterios.criterios.find((d) => d.criterio_id === c.criterio_id).dimension === id);
        return { dimension: id, ...estadoDeDimension(propios), criterios: propios.map(({ propuesto, no_es_video, ...c }) => (no_es_video ? { ...c, no_es_video: true } : c)) };
      }),
    });
  }
  salida.a_corregir = elegirCorrecciones([...evaluados.values()], criterios.criterios, grupo.max_correcciones);

  // Formato común de CLAUDE.md: solo los criterios activos generan correcciones oficiales.
  for (const c of criterios.criterios) {
    const g = c.grupos[grupo_edad];
    const e = evaluados.get(c.criterio_id);
    const corregir = (cambios) => salida.correcciones.push({
      ejercicio: criterios.ejercicio, fase: c.fase, criterio_id: c.criterio_id, grupo_edad,
      estado: 'no_evaluable', codigo_no_evaluable: null, motivo_no_evaluable: null,
      medicion: { valor: null, unidad: c.unidad, objetivo: null, confianza: 0 },
      momento: null, ...SIN_TEXTOS, prioridad: g.prioridad ?? null, respaldo: g.estado === 'sin_criterio' ? null : c.respaldo, ...cambios,
    });
    if (g.estado === 'sin_criterio') {
      corregir({ codigo_no_evaluable: 'sin_criterio', motivo_no_evaluable: e.motivo_sin_dato });
      salida.no_medidos.push({ criterio_id: c.criterio_id, codigo: 'sin_criterio', motivo: e.motivo_sin_dato });
      continue;
    }
    if (e.estado === 'sin_dato') salida.no_medidos.push({ criterio_id: c.criterio_id, codigo: e.no_es_video ? 'sin_criterio' : 'video', motivo: e.motivo_sin_dato });
    const { si_sale_bien: bien, ...textos } = e.textos;
    const segun = e.propuesto === 'corregir' ? textos : e.propuesto === 'correcto' ? { ...SIN_TEXTOS, que: bien } : SIN_TEXTOS;

    if (g.estado === 'propuesto') {
      corregir({ codigo_no_evaluable: 'sin_criterio', motivo_no_evaluable: `El rango de "${c.nombre}" para la categoría ${nombre} todavía no está validado. No es un problema del video.` });
      if (e.estado !== 'sin_dato') salida.mediciones_a_validar.push({
        criterio_id: c.criterio_id, grupo_edad, version_criterio: criterios.version, fase: c.fase,
        valor: e.valor, margen_error: g.error_medicion, unidad: c.unidad, confianza: e.confianza, estimado: e.estimado,
        objetivo_propuesto: g.objetivo, tolerancia_propuesta: g.tolerancia, momento: e.momento,
        liberacion_metodo: metodoSalida, prioridad: g.prioridad, estado_propuesto: e.propuesto, ...segun, geometria: e.geometria,
      });
      continue;
    }
    const conObjetivo = { unidad: c.unidad, objetivo: g.objetivo };
    if (e.estado === 'sin_dato' || e.propuesto === 'dentro_del_margen') {
      const motivo = e.motivo_sin_dato ?? 'El valor quedó muy cerca del límite y la medición no alcanza para decidir. Filmá otro tiro, bien de costado y si se puede a 60 cuadros por segundo.';
      corregir({ codigo_no_evaluable: 'video', motivo_no_evaluable: motivo, medicion: { valor: null, confianza: 0, ...conObjetivo } });
      if (e.estado !== 'sin_dato') salida.no_medidos.push({ criterio_id: c.criterio_id, codigo: 'video', motivo });
      continue;
    }
    corregir({ estado: e.propuesto, medicion: { valor: e.valor, confianza: e.confianza, ...conObjetivo }, momento: e.momento, ...segun });
    // Aparte, para no agregar campos al contrato de la corrección.
    if (e.geometria) salida.geometrias.push({ criterio_id: c.criterio_id, geometria: e.geometria });
  }

}

export function evaluarCon(criterios, puntosVideo, { grupo_edad: pedido } = {}) {
  const grupo = grupoDe(criterios, pedido);
  const { grupo_edad, nombre } = grupo;
  revisarPuntos(puntosVideo);
  const s = prepararSeries(puntosVideo);
  const liberacion = liberacionDe(s);
  const instante = (i) => ({ segundo: s.t[i], cuadro: puntosVideo.cuadros[i].cuadro ?? i });
  const tamano = { ancho: puntosVideo.ancho, alto: puntosVideo.alto };
  const contexto = {
    s, liberacion, tamano, grupo_edad, nombre, puntosVideo, confianzaMinima: criterios.regla_tilde.confianza_para_visto,
    fases: liberacion && detectarFases(s, liberacion.cuadro), camara: liberacion && revisarCamara(s, liberacion.cuadro),
    direccion: s.tronco ? direccionDelTiro(s, liberacion?.cuadro) : null,
  };
  const ubicadas = contexto.fases?.fases ?? [];
  const salida = {
    grupo_edad, liberacion: liberacion && { ...liberacion, ...instante(liberacion.cuadro), estimado: liberacion.metodo === 'brazo' }, fases: ubicadas,
    analisis_fases: [], a_corregir: [], datos_sin_juicio: describir(criterios, grupo, contexto, instante), aro: puntosVideo.aro ?? null,
    correcciones: [], mediciones_a_validar: [], geometrias: [], no_medidos: [], avisos: [...(puntosVideo.avisos ?? [])],
  };
  const avisar = (codigo, mensaje) => salida.avisos.push({ codigo, mensaje });
  const evaluados = new Map(criterios.criterios.map((c) => [c.criterio_id, evaluarCriterio(c, c.grupos[grupo_edad], contexto, instante)]));

  completarSalida(criterios, grupo, evaluados, ubicadas, salida, liberacion?.metodo ?? null);

  if (!salida.aro && liberacion && s.tronco && !contexto.camara.motivo) {
    const vuelo = ajustarVuelo(s, liberacion.cuadro, criterios.pelotas[grupo.pelota.masculina].diametro_m);
    const piso = contexto.fases.flexion.indice === undefined ? null : pisoEn(s, contexto.fases.fases.find((f) => f.fase === 'carga').inicio_cuadro);
    if (vuelo && piso !== null) salida.aro = estimarAro(vuelo, piso, { altura: grupo.aro_m, diametro: DIAMETRO_ARO }, tamano);
  }
  if (salida.aro?.estimado) avisar('aro_estimado', `El aro no se ve en el video. Su lugar se calculó con el recorrido de la pelota y un aro a ${String(grupo.aro_m).replace('.', ',')} m.`);
  else if (!salida.aro) avisar('aro_no_ubicado', 'El aro no se ve en el video y el recorrido de la pelota no alcanza para calcular dónde está.');

  const estado = (id) => evaluados.get(id)?.estado;
  if (liberacion?.metodo === 'brazo') {
    avisar('salida_estimada', 'No se vio bien la pelota al salir de la mano. El momento de la salida se calculó con el movimiento del brazo y es menos seguro.');
  }
  if (['bien', 'a_mejorar'].includes(estado('flexion_rodilla')) && botePosible(s, contexto.fases.flexion, liberacion.cuadro)) {
    avisar('bote_sin_comprobar', 'No se vio la pelota entre la flexión de piernas y el tiro. Si el jugador la botó en ese rato, la flexión medida puede ser la del bote.');
  }
  if (contexto.camara?.opuesta) {
    avisar('lado_opuesto', `Parece que tira con la mano ${s.mano} y que el video se filmó desde el otro costado: el cuerpo tapa ese brazo y las mediciones son menos seguras. Filmá del lado de la mano que tira.`);
  }
  if (DE_UNA_MANO.some((id) => ['bien', 'a_mejorar'].includes(estado(id)))) {
    avisar('dos_manos', 'De costado no se puede saber si tiró con una o con dos manos. Si tiró con las dos, no tengas en cuenta las mediciones del codo, la muñeca ni la altura de la pelota.');
  }
  const orden = (a, b) => (a.prioridad ?? 99) - (b.prioridad ?? 99);
  salida.correcciones.sort(orden);
  salida.mediciones_a_validar.sort(orden);
  return salida;
}

// Altura del piso en la imagen, por los talones y las puntas de los pies.
function pisoEn(s, i) {
  const ys = Object.values(PUNTOS).flatMap((l) => [l.talon, l.punta]).map((n) => s.punto(n, i)?.y).filter((y) => y !== undefined);
  return ys.length ? Math.max(...ys) : null;
}

// Bandeja: mismos pasos con sus propios eventos, fases y mediciones (docs/ejercicios/bandeja.md).
const FRENOS = [2, 3, 4, 5, 6, 8]; // veces más lento que se prueban [heurística]
const SUBIDA_TIPICA = 0.4; // segundos del despegue a lo más alto en una bandeja real [heurística]

export function evaluarBandejaCon(criterios, puntosVideo, { grupo_edad: pedido } = {}) {
  const grupo = grupoDe(criterios, pedido);
  const { grupo_edad, nombre } = grupo;
  revisarPuntos(puntosVideo);
  const original = puntosVideo;
  let s = prepararSeries(puntosVideo);
  let e = eventosBandeja(s);
  // Cámara lenta: el salto mismo dice cuánto se frenó el video (una bandeja sube en unos 0,4 s).
  // Se prueban frenos posibles y se queda el que deja un salto real; los tiempos que se informan son los del video.
  let freno = 1;
  if (e.lenta) {
    let mejor = null;
    for (const f of FRENOS) {
      const v = { ...puntosVideo, cuadros: puntosVideo.cuadros.map((c) => ({ ...c, segundo: c.segundo / f })) };
      const sv = prepararSeries(v);
      const ev = eventosBandeja(sv);
      if (!ev.motivo && (!mejor || Math.abs(ev.subida - SUBIDA_TIPICA) < Math.abs(mejor.e.subida - SUBIDA_TIPICA))) mejor = { f, v, s: sv, e: ev };
    }
    if (mejor) ({ f: freno, v: puntosVideo, s, e } = mejor);
  }
  // Si la pelota va claramente en la otra mano durante el salto, se mide con esa.
  const otra = e.motivo ? null : manoDeLaBandeja(s, e.cumbre);
  if (otra && otra !== puntosVideo.mano) {
    puntosVideo = { ...puntosVideo, mano: otra };
    s = prepararSeries(puntosVideo);
    e = eventosBandeja(s);
  }
  const instante = (i) => ({ segundo: original.cuadros[i].segundo, cuadro: puntosVideo.cuadros[i].cuadro ?? i });
  const tamano = { ancho: puntosVideo.ancho, alto: puntosVideo.alto };
  // Sin revisión de la cámara todavía: la confianza no se rebaja por eso, y la ficha lo deja a validar.
  // Para reconocer la volcada: el aro y la pelota de la categoría (diámetro medio entre la femenina y la masculina).
  const diametros = [grupo.pelota?.femenina, grupo.pelota?.masculina].map((x) => criterios.pelotas?.[x]?.diametro_m).filter(Number.isFinite);
  const contexto = { s, e, tamano, grupo_edad, nombre, puntosVideo, camara: freno > 1 || e.sinPies ? 0.6 : 0.8, confianzaMinima: criterios.regla_tilde.confianza_para_visto, aroM: grupo.aro_m, diametroM: diametros.length ? diametros.reduce((a, b) => a + b, 0) / diametros.length : null };
  if (!e.motivo) e.volcada = reconocerVolcada(contexto);
  const ubicadas = e.motivo ? [] : fasesBandeja(s, e).map((f) => ({ ...f, inicio: original.cuadros[f.inicio_cuadro].segundo, fin: original.cuadros[f.fin_cuadro].segundo }));
  const suelta = e.motivo || !e.suelta ? null : { cuadro: e.suelta.cuadro, metodo: e.suelta.metodo, ...instante(e.suelta.cuadro), estimado: e.suelta.metodo === 'brazo' };
  const salida = {
    ejercicio: 'bandeja', grupo_edad, liberacion: suelta, fases: ubicadas,
    analisis_fases: [], a_corregir: [], datos_sin_juicio: datosBandeja(criterios, contexto, instante).filter((d) => freno === 1 || !/por segundo/.test(d.unidad ?? '')), aro: puntosVideo.aro ?? null,
    correcciones: [], mediciones_a_validar: [], geometrias: [], no_medidos: [], avisos: [...(puntosVideo.avisos ?? [])],
  };
  const evaluados = new Map(criterios.criterios.map((c) => [c.criterio_id, evaluarCriterio(c, c.grupos[grupo_edad], contexto, instante, medirBandeja)]));
  completarSalida(criterios, grupo, evaluados, ubicadas, salida, suelta?.metodo ?? null);
  if (e.motivo) salida.avisos.push({ codigo: 'bandeja_no_ubicada', mensaje: e.motivo });
  if (e.volcada?.es) salida.avisos.push({ codigo: 'volcada', mensaje: 'Fue una volcada. Todavía no hay criterios técnicos para la volcada: miramos los pasos y la caída.' });
  else if (e.volcada?.dudosa) salida.avisos.push({ codigo: 'volcada_dudosa', mensaje: 'Puede haber sido una volcada, pero no se vio con seguridad. Que entre en la imagen medio metro por encima del aro y que nada tape el aro.' });
  if (!e.motivo && e.sinPies) salida.avisos.push({ codigo: 'pies_no_visibles', mensaje: 'No se ven bien los pies al saltar. El despegue y la caída se ubicaron por la cadera, y lo que depende de los pies se estimó o quedó sin dato. Para medirlo todo, que entren los pies en el cuadro.' });
  if (freno > 1) salida.avisos.push({ codigo: 'camara_lenta', mensaje: `El video está en cámara lenta, unas ${freno} veces más lento. Los momentos se ubicaron teniendo eso en cuenta y las velocidades no se muestran. Con el video a velocidad normal la medición es más segura.` });
  if (suelta?.estimado) salida.avisos.push({ codigo: 'salida_estimada', mensaje: 'No se vio bien la pelota al salir de la mano. El momento de la suelta se calculó con el movimiento del brazo y es menos seguro.' });
  if (!e.motivo && !e.recogidaVista) salida.avisos.push({ codigo: 'recogida_estimada', mensaje: 'No se vio la pelota llegar a las manos: el comienzo de los pasos está calculado.' });
  if (!salida.aro) salida.avisos.push({ codigo: 'aro_no_ubicado', mensaje: 'El aro no se ve en el video.' });
  const orden = (a, b) => (a.prioridad ?? 99) - (b.prioridad ?? 99);
  salida.correcciones.sort(orden);
  salida.mediciones_a_validar.sort(orden);
  return salida;
}

// Defensa y desplazamiento (docs/ejercicios/defensa.md): de frente, sin pelota.
export function evaluarDefensaCon(criterios, puntosVideo, { grupo_edad: pedido } = {}) {
  const grupo = grupoDe(criterios, pedido);
  const { grupo_edad, nombre } = grupo;
  revisarPuntos(puntosVideo);
  const s = prepararSeries(puntosVideo);
  const e = eventosDefensa(s);
  const instante = (i) => ({ segundo: puntosVideo.cuadros[i].segundo, cuadro: puntosVideo.cuadros[i].cuadro ?? i });
  const tamano = { ancho: puntosVideo.ancho, alto: puntosVideo.alto };
  const contexto = { s, e, tamano, grupo_edad, nombre, puntosVideo, camara: e.ref?.estimada ? 0.6 : 0.8, confianzaMinima: criterios.regla_tilde.confianza_para_visto };
  const ubicadas = e.motivo ? [] : fasesDefensa(s, e);
  const salida = {
    ejercicio: 'defensa', grupo_edad, liberacion: null, fases: ubicadas,
    analisis_fases: [], a_corregir: [], datos_sin_juicio: datosDefensa(criterios, contexto, instante), aro: null,
    correcciones: [], mediciones_a_validar: [], geometrias: [], no_medidos: [], avisos: [...(puntosVideo.avisos ?? [])].filter((a) => !/aro|pelota|mano|salida|liberacion/.test(a.codigo ?? '')),
  };
  const evaluados = new Map(criterios.criterios.map((c) => [c.criterio_id, evaluarCriterio(c, c.grupos[grupo_edad], contexto, instante, medirDefensa)]));
  completarSalida(criterios, grupo, evaluados, ubicadas, salida, null);
  if (e.motivo) salida.avisos.push({ codigo: 'defensa_no_ubicada', mensaje: e.motivo });
  if (!e.motivo && !e.hayParado) salida.avisos.push({ codigo: 'sin_parado', mensaje: 'El jugador no empieza parado: la altura de pie se calculó con el largo de las piernas y las alturas son menos seguras. Pedile que empiece un segundo parado, de frente.' });
  if (!e.motivo && !e.cambios.length) salida.avisos.push({ codigo: 'sin_cambio', mensaje: 'No hubo cambio de dirección: filmá ida y vuelta.' });
  const orden = (a, b) => (a.prioridad ?? 99) - (b.prioridad ?? 99);
  salida.correcciones.sort(orden);
  salida.mediciones_a_validar.sort(orden);
  return salida;
}
