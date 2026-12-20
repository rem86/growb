// Todo lo que se midió, en base a las líneas del cuerpo.
import * as base from '../../datos/base.js';
import { icono, iconoEstado } from '../arte.js';
import { aviso, cambiar, confirmarBorrado, h, idUnico, opciones } from '../dom.js';
import { certeza, conUnidad, fechaYHora, nombreCategoria, nombreFase, nombreUnidad, numero, QUE_ES_TORSO, segundos, usaTorso } from '../formato.js';
import { crearGrafico, estiloDe, letraDe } from '../grafico.js';
import { condiciones, guiaFilmacion } from '../guia.js';
import { categoriaOriginal, faseEn, fasesDe, marcasDe, visiblesAlAbrir } from '../logica.js';
import { borrar, categoria, categorias, esErrorGrowB, evaluar, guardar, guardarVideo, nombreCriterio, obtener, sesion, videoDe } from '../sesion.js';
import { datos, diferencias, opcionesCategoria, panelExportar, selectorVideo } from '../componentes.js';
import { NO_ES_META } from './comparar.js';
import { crearFases } from '../fases.js';
import { crearResumen } from '../resumen.js';
import { enImagen, esEstimado, manoDeTiro } from '../geometria.js';
import { siluetaValida } from '../resalte.js';
import { crearVisor } from '../visor.js';

// Si faltan los datos por cuadro, el video, las líneas y las fases se ven igual.
function leerDatos(puntos) {
  try { return sesion.motor.datosPorCuadro(puntos); } catch (e) { console.warn(e); return { variables: [], cuadros: [] }; }
}

export async function resultado(ctx) {
  const { id } = ctx.params;
  let d = await obtener(id);
  if (!d) return ctx.noExiste();
  const archivo = await videoDe(id);
  const referencia = Boolean(d.intento.es_referencia);
  const hayPuntos = Boolean(d.puntos?.cuadros.length);
  // La defensa se filma de frente: los ángulos de costado por cuadro no sirven y no se dibujan.
  const defensa = d.intento.ejercicio === 'defensa';
  const descriptivos = hayPuntos ? (d.intento.ejercicio === 'defensa' ? { variables: [], cuadros: [] } : leerDatos(d.puntos)) : null;
  const variables = descriptivos?.variables ?? [];
  const visibles = new Set(visiblesAlAbrir(variables));
  const colores = Object.fromEntries(variables.map((v, i) => [v.id, estiloDe(i).video]));
  const reanalizar = (a) => { sesion.pedido = { grupo_edad: d.intento.grupo_edad, archivo: a, intento: d.intento }; ctx.ir('#/analisis'); };

  // ---- Datos del cuadro: cada dato es también el botón que lo muestra u oculta ----
  const porCuadro = new Map((descriptivos?.cuadros ?? []).map((c) => [c.cuadro, c]));
  const valores = new Map();
  const fichas = variables.map((v, i) => {
    const valor = h('span', { clase: 'dato-valor' }, 'sin dato');
    valores.set(v.id, valor);
    const boton = h('button', { type: 'button', clase: `dato ${estiloDe(i).clase}`, 'aria-pressed': String(visibles.has(v.id)), onclick: () => {
      const ver = !visibles.has(v.id);
      if (ver) visibles.add(v.id); else visibles.delete(v.id);
      boton.setAttribute('aria-pressed', String(ver));
      visor.poner(visibles);
      grafico.poner({ visibles: [...visibles] });
    } }, h('span', { clase: 'dato-letra', 'aria-hidden': 'true' }, letraDe(i)), h('span', { clase: 'dato-nombre' }, v.nombre), valor);
    return boton;
  });
  const momento = h('p', { clase: 'momento' });
  // ---- Pelota, mirada y mano en el cuadro actual (RF-38 a RF-40, RF-45) ----
  const textoPelota = h('dd');
  const textoMirada = h('dd');
  const textoMano = h('dd');
  const como = (x, visto) => (!x ? 'Sin dato en este cuadro' : esEstimado(x) ? 'No se ve bien: va punteado' : visto);
  const detectado = (cuadro) => {
    const mano = manoDeTiro(cuadro, d.puntos.mano);
    textoPelota.textContent = como(cuadro.pelota, 'Se ve');
    textoMirada.textContent = `${como(cuadro.mirada, 'Se ve')}. Es la dirección de la cara, no de los ojos.`;
    textoMano.textContent = mano ? como(mano, 'Se distinguen los dedos') : 'No se distinguen los dedos en este cuadro';
  };
  const textoAro = h('dd');
  const nombrarAro = (aro) => (!aro ? 'No pudimos ubicarlo en el video' : !enImagen(aro) ? 'Queda fuera de la imagen' : esEstimado(aro) ? 'No se ve: lo ubicamos con el recorrido de la pelota' : 'Se ve');
  const alCambiar = ({ indice, segundo }) => {
    const cuadro = d.puntos.cuadros[indice];
    const c = porCuadro.get(cuadro.cuadro);
    const fase = faseEn(d.intento.fases, segundo);
    momento.textContent = `${segundos(segundo)}. ${fase ? nombreFase(fase.fase) : 'Fase sin ubicar'}`;
    for (const v of variables) {
      const n = c?.valores?.[v.id];
      valores.get(v.id).textContent = typeof n !== 'number' ? 'sin dato' : `${v.unidad === 'grados' ? conUnidad(n, 'grados') : numero(n)}`;
    }
    detectado(cuadro);
    fases.seguir(fase?.fase ?? null);
    grafico?.mover(segundo);
  };

  const grafico = hayPuntos ? crearGrafico({ descriptivos, duracion: d.puntos.duracion, alElegir: (t) => visor.ir(t) }) : null;
  const visor = hayPuntos ? crearVisor({ archivo, puntos: d.puntos, descriptivos, colores, alCambiar }) : null;
  const avisoVideo = h('div');
  visor?.poner(visibles);
  visor?.listo.then(({ coincide }) => {
    if (!coincide) cambiar(avisoVideo, aviso('atencion', h('p', null, 'Este archivo no parece ser el video que se analizó: no coincide la duración o la forma.')));
  }, (e) => cambiar(avisoVideo, aviso('error', h('p', null, e.message))));

  const interruptor = (texto, inicial, accion) => {
    const b = h('button', { type: 'button', clase: 'boton chico', 'aria-pressed': String(inicial), onclick: () => {
      const v = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(v));
      accion(v);
    } }, texto);
    return b;
  };

  const estimadosEnVideo = hayPuntos && (esEstimado(d.intento.aro) || d.puntos.cuadros.some((c) => esEstimado(c.pelota) || esEstimado(c.mirada) || (c.manos ?? []).some(esEstimado)));

  // Todo en un solo desplegable: los controles del video quedan despejados.
  const haySilueta = hayPuntos && d.puntos.cuadros.some((c) => siluetaValida(c.silueta));
  const capa = (id, texto) => interruptor(texto, true, (v) => visor.ver(id, v));
  const capas = hayPuntos && h('details', { clase: 'capas' }, h('summary', null, icono('video', 2), 'Qué ver en el video'),
    h('div', { clase: 'fila' }, archivo && haySilueta && capa('resaltar', 'Resaltar al jugador'), capa('lineas', 'Líneas del cuerpo'), capa('pelota', 'Pelota y aro'), capa('mirada', 'Dirección de la cara'), capa('mano', 'Mano y dedos'), interruptor('Video más grande', false, (v) => { if (v) visor.elemento.setAttribute('data-grande', ''); else visor.elemento.removeAttribute('data-grande'); })),
    archivo && !haySilueta && h('p', { clase: 'ayuda' }, 'En este análisis no se separó al jugador del fondo, por eso el video va todo en color.'));

  // ---- Lo que depende de la categoría: se vuelve a pintar sin tocar el video ----
  const mostrar = (c) => { visor?.mostrar(c); if (window.matchMedia?.('(max-height: 33rem)').matches) visor?.elemento.scrollIntoView({ block: 'start' }); };
  const resumen = crearResumen({ nombreCriterio, alMostrar: mostrar });
  const fases = crearFases({ nombreCriterio, alIr: (t) => visor?.ir(t), alMostrar: mostrar });
  const distinto = h('div');
  const notas = h('div');
  const otros = h('div');
  const fasesCaja = h('div', { clase: 'fases' });
  const subtitulo = h('span');
  const marcasFases = h('span', { clase: 'marcas-fases', 'aria-hidden': 'true' });
  const cambioCategoria = h('div');
  // ---- Para quién (RF-21, RF-22): el jugador ve solo el video y el resumen; el entrenador, todo ----
  const vistaActual = () => (referencia ? 'entrenador' : sesion.vista ?? 'jugador');
  const envoltura = h('div', { clase: 'vistas-resultado', 'data-vista': vistaActual() });
  const botonesVista = !referencia && h('div', { clase: 'elegir-vista', role: 'group', 'aria-label': 'Para quién es esta pantalla' },
    [['jugador', 'Para el jugador'], ['entrenador', 'Para el entrenador']].map(([v, texto]) => h('button', {
      type: 'button', clase: 'boton', 'data-v': v, 'aria-pressed': String(vistaActual() === v), onclick: () => ponerVista(v) }, texto)));
  const ponerVista = (v) => {
    sesion.vista = v;
    envoltura.setAttribute('data-vista', v);
    botonesVista?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    pintar();
  };
  const pintar = () => {
    const c = categoria(d.intento.grupo_edad);
    const original = categoriaOriginal(d.intento);
    cambiar(cambioCategoria, original && aviso('atencion', h('p', null, h('strong', null, 'Categoría cambiada después de ver el resultado. '),
      `Se analizó como ${nombreCategoria(categoria(original))} y ahora se evalúa como ${nombreCategoria(c)}.`)));
    const lista = fasesDe(d);
    const marcas = marcasDe(lista);
    const nombres = new Map(marcas.map((m) => [m.criterio_id, m.nombre]));
    const ubicadas = lista.filter((f) => typeof f.inicio === 'number');
    subtitulo.textContent = `${referencia ? `${d.intento.etiqueta ?? 'Sin etiqueta'}. ` : ''}${nombreCategoria(c)}. ${fechaYHora(d.intento.fecha)}`;
    resumen.poner(lista, { maximo: referencia ? 0 : c?.max_correcciones, elegidas: d.intento.a_corregir, vista: vistaActual(), ejercicio: d.intento.ejercicio });
    fases.poner(lista, { estimadosEnVideo });
    cambiar(marcasFases, lista.map((f) => h('span', { clase: 'marca-fase', title: nombreFase(f.fase) }, iconoEstado(f.estado, f.estimado, 2))));
    cambiar(otros, otrosDatos(d.intento.datos_sin_juicio));
    grafico?.poner({ fases: ubicadas, items: marcas, visibles: [...visibles] }, (id) => nombres.get(id) ?? nombreCriterio(id));
    cambiar(fasesCaja, ubicadas.map((f) => h('button', { type: 'button', clase: 'boton chico', onclick: () => visor.ir(f.inicio) }, `${lista.indexOf(f) + 1}. ${nombreFase(f.fase)}`)));
    // Lo que cambia por categoría depende del ejercicio: se toma de su ficha.
    const deFicha = (() => { try { return sesion.motor.fichaDe?.(d.intento.ejercicio ?? 'tiro_libre')?.grupos.find((g) => g.grupo_edad === c?.grupo_edad)?.que_cambia; } catch { return null; } })();
    cambiar(distinto, diferencias(c && deFicha ? { ...c, diferencias: deFicha } : c));
    const aro = d.intento.aro ?? d.puntos?.aro ?? null;
    textoAro.textContent = nombrarAro(aro);
    visor?.ponerAro(aro);
    const avisos = d.intento.avisos ?? [];
    cambiar(notas, avisos.length > 0 && h('section', null, h('h2', null, icono('globo'), 'Para tener en cuenta'), h('ul', { clase: 'notas' }, avisos.map((a) => h('li', null, a.mensaje)))),
      h('details', null, h('summary', null, icono('celular', 2), 'Cómo filmar el próximo'), guiaFilmacion(d.intento.ejercicio)));
    cambiar(deteccion, resumenDeteccion(d));
  };

  // ---- Cambiar la categoría (RF-05) ----
  const errorCategoria = h('div', { role: 'status' });
  const cambiarCategoria = async (grupo_edad) => {
    // La primera categoría queda registrada: el cambio se ve siempre, también en el historial y al exportar.
    const intento = { ...d.intento, grupo_edad_original: d.intento.grupo_edad_original ?? d.intento.grupo_edad };
    try { d = evaluar(intento, d.puntos, grupo_edad); } catch (e) {
      if (!esErrorGrowB(e)) throw e;
      cambiar(errorCategoria, aviso('error', h('p', null, e.message)));
      return;
    }
    pintar();
    const original = categoriaOriginal(d.intento);
    cambiar(errorCategoria, h('p', null, `Se evaluó de nuevo como ${nombreCategoria(categoria(grupo_edad))}.${original ? ` Queda a la vista que se analizó como ${nombreCategoria(categoria(original))}.` : ''}`));
    await guardar(d, { soloEvaluacion: true });
  };
  const selector = hayPuntos && !referencia && opciones({ titulo: 'Categoría', ayuda: 'Si el video es de un año anterior, elegí la que tenía entonces. Se evalúa de nuevo en el momento, y queda a la vista con qué categoría se analizó.', nombre: 'categoria', clase: 'opciones-categoria', elegido: d.intento.grupo_edad, valores: opcionesCategoria(categorias()), alElegir: ctx.seguro(cambiarCategoria) });

  const idA = idUnico('apodo');
  const estadoApodo = h('p', { clase: 'ayuda', role: 'status' });
  const apodo = h('input', { type: 'text', id: idA, maxlength: 40, autocomplete: 'off', 'aria-describedby': `${idA}-ayuda`, value: d.intento.apodo ?? '', onchange: ctx.seguro(async () => {
    const nuevo = apodo.value.trim() || null;
    d = { ...d, intento: { ...d.intento, apodo: nuevo } };
    if (sesion.sinGuardar.has(id)) sesion.sinGuardar.set(id, d); else await base.guardarApodo(id, nuevo);
    estadoApodo.textContent = nuevo ? 'Apodo guardado.' : 'Apodo borrado.';
  }) });
  const eliminar = async () => {
    if (!await confirmarBorrado('¿Borrar este análisis?', 'Se borran el video, los puntos del cuerpo y las mediciones. No se puede deshacer.', 'Los archivos que ya exportaste no cambian.')) return;
    await borrar(id);
    ctx.ir('#/', { reemplazar: true });
  };
  const leer = async (conPuntos) => ({ intentos: [d.intento], correcciones: d.correcciones.map((c) => ({ ...c, intento_id: id })), mediciones: d.mediciones.map((m) => ({ ...m, intento_id: id })), puntos: conPuntos && d.puntos ? [{ ...d.puntos, intento_id: id }] : [] });

  const deteccion = h('div');
  pintar();
  return {
    titulo: referencia ? 'Tiro de referencia' : d.intento.ejercicio === 'bandeja' ? 'Así fue la bandeja' : d.intento.ejercicio === 'defensa' ? 'Así fue la defensa' : 'Así fue el tiro', subtitulo, volver: { href: '#/', texto: 'Inicio' }, ancha: true,
    alSalir: () => { visor?.destruir(); grafico?.destruir(); },
    contenido: cambiar(envoltura, botonesVista,
      referencia && aviso('atencion', h('p', null, NO_ES_META)),
      h('div', { clase: 'solo-entrenador' }, cambioCategoria),
      sesion.sinGuardar.has(id) && h('div', { clase: 'solo-entrenador' }, aviso('atencion', h('p', null, 'No entró en la memoria de este navegador. Exportalo antes de salir para no perderlo.'))),
      hayPuntos ? h('div', { clase: 'panel' },
        h('div', { clase: 'panel-video' }, visor.elemento),
        h('div', { clase: 'panel-datos' }, avisoVideo,
          !archivo && h('section', { clase: 'grupo' }, h('p', null, 'Solo se ven las líneas del cuerpo: este video no está guardado en este dispositivo. Para verlas sobre el video, elegí el mismo archivo y queda guardado.'),
            selectorVideo({ texto: 'Elegir el mismo video', alElegir: async (a) => { await guardarVideo(id, a); ctx.recargar(); } })),
          h('div', { clase: 'solo-entrenador' }, capas), resumen.elemento,
          h('details', { clase: 'nivel solo-entrenador' }, h('summary', null, icono('diana', 2), h('span', null, 'Fase por fase'), marcasFases),
            h('p', { clase: 'ayuda' }, 'Para el entrenador: cada fase con su tilde, la medición, el rango y la certeza.'), fases.elemento, distinto),
          h('details', { clase: 'nivel solo-entrenador', ontoggle: () => grafico?.poner({}) }, h('summary', null, icono('curva', 2), h('span', null, defensa ? 'Datos, cuadro por cuadro' : 'Datos del tiro, cuadro por cuadro')),
          h('p', { clase: 'ayuda' }, defensa ? 'Para mirar en detalle cada cuadro y qué se detectó.' : 'Para mirar en detalle: los ángulos de cada cuadro, cómo cambian durante el tiro y qué se detectó.'),
          !defensa && h('section', { clase: 'grupo' }, h('h2', null, icono('mano'), 'Pelota, mirada y mano'),
            h('div', { clase: 'deteccion' }, h('figure', null, visor.lupa, h('figcaption', null, `Mano de tiro${archivo ? ', ampliada' : ''}`)),
              h('dl', { clase: 'datos apilados' }, [['Pelota', textoPelota], ['Mirada', textoMirada], ['Mano', textoMano], ['Aro', textoAro]].map(([t, dd]) => h('div', null, h('dt', null, t), dd))))),
          h('section', { clase: 'grupo' }, h('h2', null, icono('reloj'), 'En este cuadro'), momento,
            h('div', { clase: 'datos-cuadro', role: 'group', 'aria-label': 'Elegí qué ver sobre el video y en el gráfico' }, fichas.slice(0, 6)),
            fichas.length > 6 && h('details', null, h('summary', null, 'Más datos'), h('div', { clase: 'datos-cuadro', role: 'group', 'aria-label': 'Más datos para ver en el gráfico' }, fichas.slice(6))),
            h('p', { clase: 'ayuda' }, `Tocá un dato para mostrarlo u ocultarlo en el video y en el gráfico.${variables.filter((v) => v.unidad !== 'grados').map((v) => ` ${v.nombre}: en ${nombreUnidad(v.unidad)}.`).join('')}`)),
          h('section', { clase: 'grupo' }, h('h2', null, icono('curva'), defensa ? 'Durante el ejercicio' : 'Durante el tiro'), grafico.elemento,
            h('p', { clase: 'ayuda' }, 'Tocá el gráfico para ir a ese momento. Los números de arriba son las fases. El cuadrado grande es una medición y la barra rayada, su rango orientativo.'), fasesCaja,
            h('details', null, h('summary', null, 'Ver los datos en una tabla'), grafico.tabla)),
          otros, deteccion), h('div', { clase: 'solo-entrenador' }, notas)))
        : h('div', { clase: 'grupo' }, aviso('info', h('p', null, 'Este análisis se importó sin los puntos del cuerpo. Para ver las líneas y los ángulos, analizá el mismo video otra vez.')),
          selectorVideo({ texto: 'Elegir el video y analizar', alElegir: reanalizar }), resumen.elemento,
          h('details', { clase: 'nivel solo-entrenador' }, h('summary', null, icono('diana', 2), h('span', null, 'Fase por fase'), marcasFases), fases.elemento, distinto),
          h('details', { clase: 'nivel solo-entrenador' }, h('summary', null, icono('curva', 2), h('span', null, 'Más datos')), otros, deteccion), h('div', { clase: 'solo-entrenador' }, notas)),
      h('section', { clase: 'grupo cierre solo-entrenador' }, h('h2', null, 'Este análisis'),
        !referencia && h('a', { href: `#/comparar/${id}`, clase: 'boton ancho' }, 'Comparar con otro tiro'), referencia ? null : selector ? selector.elemento : h('p', null, `Categoría: ${nombreCategoria(categoria(d.intento.grupo_edad))}. Para cambiarla hace falta analizar el video otra vez.`), errorCategoria,
        !referencia && h('div', { clase: 'campo' }, h('label', { for: idA }, 'Apodo (opcional)'), h('p', { clase: 'ayuda', id: `${idA}-ayuda` }, 'Para encontrarlo en el historial y comparar tiros del mismo jugador. No pongas el nombre completo.'), apodo, estadoApodo),
        panelExportar({ ctx, leer, texto: 'Exportar este análisis' }),
        h('button', { type: 'button', clase: 'boton peligro ancho', onclick: ctx.seguro(eliminar) }, 'Borrar este análisis'))),
  };
}

// Describen el tiro: no tienen rango ni tilde.
function otrosDatos(lista) {
  const valor = (x, unidad) => (typeof x === 'number' ? conUnidad(x, unidad) : 'sin dato');
  const hay = (lista ?? []).filter((x) => typeof x.valor === 'number' || (x.valores ?? []).some((v) => typeof v.valor === 'number'));
  return hay.length > 0 && h('details', null, h('summary', null, icono('curva', 2), 'Otros datos del tiro'), h('p', null, 'Describen el movimiento. No están ni bien ni para mejorar.'),
    datos(hay.map((x) => [x.nombre, [`${x.valores ? x.valores.map((v) => `${valor(v.valor, x.unidad)} con pelota n.º ${v.pelota}`).join(' o ') : valor(x.valor, x.unidad)}. `, x.aclaracion]])),
    hay.some((x) => usaTorso(x.unidad)) && h('p', { clase: 'ayuda' }, QUE_ES_TORSO));
}

function resumenDeteccion({ intento }) {
  const l = intento.liberacion;
  const vista = l?.metodo === 'pelota';
  const comoSalida = vista ? 'vista en el video' : 'calculada con el movimiento del brazo';
  // Los análisis anteriores usaban otra cuenta: de esos, solo el nivel.
  const conDetalle = (intento.analisis_fases ?? []).some((f) => f.dimensiones.some((x) => x.criterios.some((c) => c.confianza_detalle)));
  const deSalida = () => { const c = certeza(l.confianza); return `Certeza ${conDetalle ? c.texto : c.nivel}${conDetalle ? `: depende de ${vista ? 'qué tan clara se vio la pelota al salir y de los cuadros por segundo' : 'qué tan bien se vio el brazo y cuánto se estiró. Sube si se ve salir la pelota'}` : ''}.`; };
  if (intento.ejercicio === 'defensa') return h('section', null, h('h2', null, icono('lupa'), 'Qué detectó la app'), datos([['Condiciones', condiciones(categoria(intento.grupo_edad), 'defensa')]]));
  return h('section', null, h('h2', null, icono('lupa'), 'Qué detectó la app'), datos([
    ['Mano de tiro', intento.mano ? `${intento.mano === 'derecha' ? 'Derecha' : 'Izquierda'}, detectada sola` : 'No se pudo detectar'],
    ['Salida de la pelota', l ? `${segundos(l.segundo)}, ${comoSalida}. ${l.confianza === null || l.confianza === undefined ? '' : deSalida()}` : 'No se pudo ubicar. Los demás datos se muestran igual.'],
    ['Condiciones', condiciones(categoria(intento.grupo_edad), intento.ejercicio ?? 'tiro_libre')],
  ]));
}
