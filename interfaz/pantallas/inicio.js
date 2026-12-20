// Dos entradas: categoría y video. Debajo, el historial.
import * as base from '../../datos/base.js';
import { ErrorImportacion, TAMANO_MAXIMO, revisarImportacion } from '../../datos/intercambio.js';
import { escenaInicio, icono } from '../arte.js';
import { aviso, cambiar, confirmarBorrado, h, idUnico, opciones } from '../dom.js';
import { fechaYHora, nombreCategoria, nombreEjercicio } from '../formato.js';
import { guiaFilmacion } from '../guia.js';
import { tarjetaEstrellas } from '../referencias.js';
import { categoria, categorias, preparacion, preparar, sesion } from '../sesion.js';
import { categoriaOriginal } from '../logica.js';
import { diferencias, leerTodo, opcionesCategoria, panelExportar, selectorVideo } from '../componentes.js';

const TEXTOS_PREPARACION = {
  preparando: 'Descargando el programa de análisis. Puede tardar un poco.', listo: 'El análisis ya funciona sin conexión.',
  error: 'No se pudo descargar el programa de análisis. Revisá la conexión: se vuelve a intentar al analizar.', no_aplica: '',
};

export async function inicio(ctx) {
  const [intentos, aceptado, ultima, partidos] = await Promise.all([base.listarIntentos(), base.leerAjuste('uso_autorizado'), base.leerAjuste('ultima_exportacion'), base.listarPartidos().catch(() => [])]);
  const previa = sesion.pedido?.referencia ? null : sesion.pedido?.grupo_edad ?? null; // solo si se canceló o falló el análisis

  const distinto = h('div', { role: 'status' }, diferencias(categoria(previa)));
  // El ejercicio se elige con un botón, como la categoría (D-24). La demostración solo tiene tiro libre.
  // Partido (D-27): cuarto botón, si el motor sabe analizarlo.
  const ejercicios = sesion.motor.EJERCICIOS ? [...sesion.motor.EJERCICIOS, ...(typeof sesion.motor.analizarPartido === 'function' ? [{ id: 'partido', nombre: 'Partido' }] : []), ...(typeof sesion.motor.analizarJuegoVideo === 'function' ? [{ id: 'juego', nombre: 'Análisis de juego' }] : [])] : null;
  const textoUso = h('span', null, 'Voy a usar solo videos autorizados por un adulto responsable.');
  const usoPara = (id) => { textoUso.textContent = id === 'partido' || id === 'juego' ? 'Voy a usar solo videos autorizados por un adulto responsable de cada chico que aparece.' : 'Voy a usar solo videos autorizados por un adulto responsable.'; };
  const guia = h('div', null, guiaFilmacion(sesion.pedido?.ejercicio ?? 'tiro_libre'));
  const ejercicio = ejercicios && opciones({
    titulo: '¿Qué ejercicio?', nombre: 'ejercicio', clase: 'opciones-ejercicio', elegido: sesion.pedido?.referencia ? null : sesion.pedido?.ejercicio ?? null,
    valores: ejercicios.map((e) => ({ valor: e.id, texto: e.nombre, detalle: { bandeja: 'Llegando al aro, con los dos pasos', defensa: 'Posición y desplazamiento, sin pelota', partido: 'Encuentra las jugadas solo', juego: 'Cómo jugó cada equipo' }[e.id] ?? 'Desde la línea, quieto' })),
    alElegir: (id) => { cambiar(guia, guiaFilmacion(id)); usoPara(id); },
  });
  const grupo = opciones({
    titulo: '¿En qué categoría juega?', ayuda: 'Si el video es de un año anterior, elegí la categoría que tenía entonces.', nombre: 'categoria', clase: 'opciones-categoria', elegido: previa,
    valores: opcionesCategoria(categorias()), alElegir: (id) => cambiar(distinto, diferencias(categoria(id))),
  });

  // RF-08: la primera vez. Después se recuerda.
  const idUso = idUnico('uso');
  const casilla = h('input', { type: 'checkbox', id: idUso, 'aria-describedby': `${idUso}-error`, onchange: ctx.seguro(async () => {
    if (casilla.checked) errorUso.hidden = true;
    await base.guardarAjuste('uso_autorizado', casilla.checked);
  }) });
  const errorUso = h('p', { clase: 'error-campo', id: `${idUso}-error`, hidden: true }, 'Para seguir, hace falta la autorización de un adulto responsable.');

  const permitir = () => {
    const hayGrupo = grupo.valor() !== null;
    const hayUso = aceptado || casilla.checked;
    const hayEjercicio = !ejercicio || ejercicio.valor() !== null;
    grupo.mostrarError(hayGrupo ? null : 'Primero elegí la categoría: así miramos el tiro con los criterios de su edad.');
    ejercicio?.mostrarError(hayEjercicio ? null : 'Elegí el ejercicio: tiro libre, bandeja, defensa, partido o análisis de juego.');
    errorUso.hidden = hayUso;
    if (!hayGrupo) grupo.enfocar(); else if (!hayEjercicio) ejercicio.enfocar(); else if (!hayUso) casilla.focus();
    return hayGrupo && hayEjercicio && hayUso;
  };
  const elegir = (archivo) => {
    if (ejercicio?.valor() === 'partido' || ejercicio?.valor() === 'juego') { const modo = ejercicio.valor(); sesion.pedido = { modo, grupo_edad: grupo.valor(), archivo }; ctx.ir(`#/${modo}`); return; }
    sesion.pedido = { grupo_edad: grupo.valor(), ejercicio: ejercicio?.valor() ?? 'tiro_libre', archivo }; ctx.ir('#/analisis');
  };

  // ---- Referencia propia (RF-48): un adulto, con el mismo motor ----
  const mayores = categoria('mayores');
  const propios = intentos.filter((i) => !i.es_referencia);
  const referencias = intentos.filter((i) => i.es_referencia);
  const idE = idUnico('etiqueta');
  const etiqueta = h('input', { type: 'text', id: idE, maxlength: 30, autocomplete: 'off', 'aria-describedby': `${idE}-error`, oninput: () => { errorEtiqueta.hidden = true; } });
  const errorEtiqueta = h('p', { clase: 'error-campo', id: `${idE}-error`, hidden: true }, 'Ponele una etiqueta corta, para reconocerla después.');
  const permitirReferencia = () => {
    const [hayEtiqueta, hayUso] = [etiqueta.value.trim() !== '', aceptado || casilla.checked];
    errorEtiqueta.hidden = hayEtiqueta;
    errorUso.hidden = hayUso;
    if (!hayEtiqueta) etiqueta.focus(); else if (!hayUso) casilla.focus();
    return hayEtiqueta && hayUso;
  };
  const elegirReferencia = (archivo) => { sesion.pedido = { grupo_edad: mayores.grupo_edad, archivo, referencia: { etiqueta: etiqueta.value.trim() } }; ctx.ir('#/analisis'); };

  const conexion = h('p', { clase: 'ayuda', role: 'status' });
  preparacion.alCambiar = () => { conexion.textContent = TEXTOS_PREPARACION[preparacion.estado]; };
  preparacion.alCambiar();
  if (preparacion.estado === 'error') preparar();

  // ---- Historial ----
  const pendientes = intentos.filter((i) => !ultima || i.fecha > ultima).length;
  const idI = idUnico('importar');
  const estadoImportar = h('div', { role: 'status' });
  const importar = async (e) => {
    const entrada = e.target;
    const archivo = entrada.files?.[0];
    if (!archivo) return;
    cambiar(estadoImportar, h('p', null, 'Revisando el archivo…'));
    try {
      if (archivo.size > TAMANO_MAXIMO) throw new ErrorImportacion('El archivo es demasiado grande.');
      const { agregados, repetidos } = await base.importar(revisarImportacion(await archivo.text(), { demo: sesion.demo }));
      await ctx.recargar();
      ctx.avisar(aviso('exito', h('p', null, agregados === 1 ? 'Se agregó 1 análisis.' : `Se agregaron ${agregados} análisis.`), repetidos > 0 && h('p', null, 'Los que ya estaban no se duplicaron ni cambiaron.')));
    } catch (err) {
      if (!(err instanceof ErrorImportacion)) throw err;
      cambiar(estadoImportar, aviso('error', h('p', null, err.message), h('p', null, 'No se cambió ningún dato.')));
    } finally { entrada.value = ''; }
  };
  const borrarTodo = async () => {
    if (!await confirmarBorrado('¿Borrar todos los datos?', `Se ${intentos.length === 1 ? 'borra 1 análisis' : `borran ${intentos.length} análisis`} de este navegador, con los videos, los puntos del cuerpo y las mediciones. No se puede deshacer.`, 'Los archivos que ya exportaste no cambian.')) return;
    await base.borrarTodo();
    sesion.archivos.clear();
    sesion.sinGuardar.clear();
    sesion.pedido = null;
    ctx.recargar();
  };

  return {
    titulo: 'GrowB',
    saludo: ejercicios ? '¡Hola! Soy Pica. Elegí la categoría, el ejercicio y un video, y lo miramos juntos.' : '¡Hola! Soy Pica. Elegí la categoría y un video, y miramos juntos ese tiro libre.',
    escena: escenaInicio(),
    alSalir: () => { preparacion.alCambiar = null; },
    contenido: [
      h('section', { clase: 'entrada' }, grupo.elemento, distinto, ejercicio?.elemento,
        !aceptado && h('div', null, h('label', { clase: 'casilla', for: idUso }, casilla, textoUso), errorUso),
        selectorVideo({ alElegir: elegir, conCamara: true, permitir }),
        h('p', { clase: 'ayuda' }, 'El video se analiza y se guarda solo en este dispositivo. Nunca se envía a internet.'), conexion,
        h('details', null, h('summary', null, icono('celular', 2), 'Cómo filmar'), guia)),
      partidos.length > 0 && h('section', null, h('h2', null, icono('reloj'), 'Partidos y juego'),
        h('ul', { clase: 'historial' }, partidos.map((pa) => h('li', null, h('a', { href: `#/${pa.modo === 'juego' ? 'juego' : 'partido'}/${pa.id}`, clase: 'ficha' },
          h('strong', null, fechaYHora(pa.fecha)), h('span', null, pa.modo === 'juego' ? `Análisis de juego. ${nombreCategoria(categoria(pa.grupo_edad))}` : `Partido. ${nombreCategoria(categoria(pa.grupo_edad))}. ${pa.jugadas.filter((j) => j.seccion === 'principal').length} jugadas`)))))),
      h('section', null, h('h2', null, icono('reloj'), 'Historial'),
        propios.length ? h('ul', { clase: 'historial' }, propios.map((i) => h('li', null, h('a', { href: `#/intento/${i.id}`, clase: 'ficha' },
          h('strong', null, i.apodo || fechaYHora(i.fecha)), h('span', null, [i.apodo && fechaYHora(i.fecha), nombreEjercicio(i.ejercicio), nombreCategoria(categoria(i.grupo_edad)), categoriaOriginal(i) && `categoría cambiada (se analizó como ${nombreCategoria(categoria(categoriaOriginal(i)))})`].filter(Boolean).join('. '))))))
          : h('p', { clase: 'vacio' }, 'Acá van a quedar los tiros que analices.'),
        propios.length > 0 && propios.length + referencias.length > 1 && h('a', { href: '#/comparar', clase: 'boton ancho' }, 'Comparar dos tiros'),
        pendientes > 0 && h('p', null, `${pendientes === 1 ? 'Hay 1 análisis' : `Hay ${pendientes} análisis`} sin exportar. El navegador puede borrar los datos si no lo usás por un tiempo.`),
        h('details', null, h('summary', null, 'Exportar, importar y borrar'),
          h('p', null, 'Los datos quedan solo en este navegador. Cualquiera que lo use puede verlos.'),
          intentos.length > 0 && panelExportar({ ctx, leer: leerTodo, texto: 'Exportar todo', alExportar: (ahora) => base.guardarAjuste('ultima_exportacion', ahora) }),
          h('div', { clase: 'archivo' }, h('input', { type: 'file', id: idI, accept: '.json,application/json', clase: 'archivo-entrada', onchange: ctx.seguro(importar) }), h('label', { for: idI, clase: 'boton ancho' }, 'Importar un archivo')), estadoImportar,
          h('button', { type: 'button', clase: 'boton peligro ancho', onclick: ctx.seguro(borrarTodo) }, 'Borrar todos los datos'))),
      mayores && h('section', null, h('h2', null, icono('estrella'), 'Un tiro que admirás'),
        referencias.length > 0 && h('ul', { clase: 'historial' }, referencias.map((i) => h('li', null, h('a', { href: `#/intento/${i.id}`, clase: 'ficha' }, h('strong', null, `Referencia: ${i.etiqueta ?? 'sin etiqueta'}`), h('span', null, fechaYHora(i.fecha)))))),
        h('details', null, h('summary', null, 'Agregar una referencia'),
          h('p', null, `Elegí un video que ya tengas, con un tiro libre de un adulto. Se analiza como ${nombreCategoria(mayores)} y queda aparte de los tiros de tus jugadores.`),
          h('p', { clase: 'ayuda' }, 'Una transmisión de TV suele tener otra cámara, y eso baja la certeza.'),
          h('div', { clase: 'campo' }, h('label', { for: idE }, 'Etiqueta corta'), etiqueta, errorEtiqueta),
          selectorVideo({ texto: 'Elegir video de referencia', alElegir: elegirReferencia, permitir: permitirReferencia }))),
      tarjetaEstrellas(),
    ],
  };
}
