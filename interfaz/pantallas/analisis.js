import * as base from '../../datos/base.js';
import { aviso, cambiar, h } from '../dom.js';
import { nombreCategoria, numero } from '../formato.js';
import { escenaAnalisis } from '../arte.js';
import { categoria, esErrorGrowB, evaluar, guardar, sesion, guardarVideo } from '../sesion.js';

// Al terminar va directo al resultado: no se pide nada más (RF-32, CA-06).
const ETAPAS = { cargando_modelo: 'Entrando en calor', leyendo_video: 'Mirando el tiro, cuadro por cuadro' };
const BLOQUES = 16;

export async function analisis(ctx) {
  const p = sesion.pedido;
  if (!p?.archivo || !p.grupo_edad || !await base.leerAjuste('uso_autorizado')) return ctx.ir('#/', { reemplazar: true });
  const regreso = p.intento ? `#/intento/${p.intento.id}` : '#/';
  const zona = h('div', { clase: 'analisis' });
  let control = null;
  let pantallaActiva = null;

  async function correr() {
    control = new AbortController();
    const { signal } = control;
    const etapa = h('h2', null, ETAPAS.cargando_modelo);
    const bloques = Array.from({ length: BLOQUES }, () => h('span'));
    const barra = h('div', { clase: 'carga', role: 'progressbar', 'aria-label': 'Avance del análisis', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bloques);
    const porcentaje = h('p', { clase: 'avance' }, '');
    const anuncio = h('p', { clase: 'solo-lector', role: 'status' });
    cambiar(zona, escenaAnalisis(), etapa, barra, porcentaje, anuncio,
      h('p', null, 'El video se procesa en este dispositivo. No se envía a ningún lado.'),
      h('p', { clase: 'ayuda' }, 'Dejá esta pantalla abierta. Puede tardar unos minutos, según el celular.'),
      h('button', { type: 'button', clase: 'boton ancho', onclick: () => { control.abort(); ctx.ir(regreso, { reemplazar: true }); } }, 'Cancelar'));
    let ultimo = '';
    const alAvanzar = ({ etapa: nombre, fraccion }) => {
      if (signal.aborted) return;
      etapa.textContent = ETAPAS[nombre] ?? 'Analizando';
      if (Number.isFinite(fraccion)) {
        const p = Math.min(100, Math.max(0, fraccion * 100));
        barra.setAttribute('aria-valuenow', String(Math.round(p)));
        bloques.forEach((b, i) => { b.className = i < Math.floor((p / 100) * BLOQUES) ? 'lleno' : ''; });
        porcentaje.textContent = `${numero(p, 0)} %`;
        const hito = `${etapa.textContent}: ${Math.floor(p / 25) * 25} %`;
        if (hito !== ultimo) { ultimo = hito; anuncio.textContent = hito; }
      } else { barra.removeAttribute('aria-valuenow'); porcentaje.textContent = ''; }
    };
    // Mantener la pantalla encendida, si el navegador lo permite.
    navigator.wakeLock?.request('screen').then((w) => { if (signal.aborted) w.release(); else pantallaActiva = w; }, () => {});
    try {
      const puntos = await sesion.motor.analizarVideo(p.archivo, {
        mano: 'auto', alAvanzar, senal: signal, ejercicio: p.referencia ? 'tiro_libre' : p.ejercicio ?? 'tiro_libre',
      });
      if (signal.aborted) return;
      const intento = p.intento ?? { id: base.nuevoId(), fecha: new Date().toISOString(), apodo: null, es_referencia: Boolean(p.referencia), etiqueta: p.referencia?.etiqueta ?? null, ejercicio: p.referencia ? 'tiro_libre' : p.ejercicio ?? 'tiro_libre' };
      const d = evaluar(intento, puntos, p.grupo_edad);
      await guardar(d);
      await guardarVideo(intento.id, p.archivo);
      sesion.pedido = null;
      ctx.ir(`#/intento/${intento.id}`, { reemplazar: true });
    } catch (e) {
      if (signal.aborted) return;
      const propio = esErrorGrowB(e);
      if (!propio) console.error(e);
      const sinRed = !propio && navigator.onLine === false;
      const mensaje = propio ? e.message : sinRed ? 'No hay conexión y el programa de análisis todavía no se descargó. Conectate una vez y probá de nuevo.' : 'El análisis se cortó por un problema de la app, no del video ni del jugador. Probá otra vez.';
      const titulo = h('h2', { tabindex: '-1' }, 'Probemos de nuevo');
      cambiar(zona, titulo, aviso('error', h('p', null, mensaje)),
        h('div', { clase: 'acciones' }, h('button', { type: 'button', clase: 'boton principal', onclick: correr }, 'Reintentar'), h('a', { href: regreso, clase: 'boton' }, 'Elegir otro video')));
      titulo.focus();
    } finally {
      pantallaActiva?.release().catch(() => {});
      pantallaActiva = null;
    }
  }

  return {
    titulo: 'Analizando', subtitulo: nombreCategoria(categoria(p.grupo_edad)), contenido: zona,
    alMostrar: () => { correr(); },
    alSalir: () => control?.abort(),
  };
}
