// Imita un <video> con frecuencia variable, para probar la lectura sin navegador.
export function crearVideoFalso({
  tiempos, duracion, ancho = 1080, alto = 1920, pierde = () => false, conTiempos = true, reproduce = true, despuesDeBuscar = true,
}) {
  const oyentes = new Map();
  const pedidos = new Map();
  let [id, ahora, pausado] = [0, 0, true];
  const registro = { liberado: false, lienzoLiberado: false, dibujados: [] };
  const cuadroEn = (t) => { let k = 0; while (k + 1 < tiempos.length && tiempos[k + 1] <= t + 1e-9) k += 1; return k; };
  const emitir = (e) => [...(oyentes.get(e) ?? [])].forEach((f) => f());
  const mostrar = (k) => { const v = [...pedidos.values()]; pedidos.clear(); v.forEach((f) => f(0, { mediaTime: tiempos[k] })); };
  const video = {
    readyState: 4, duration: duracion, videoWidth: ancho, videoHeight: alto,
    addEventListener: (e, f) => { if (!oyentes.has(e)) oyentes.set(e, new Set()); oyentes.get(e).add(f); },
    removeEventListener: (e, f) => oyentes.get(e)?.delete(f),
    get currentTime() { return ahora; },
    set currentTime(t) {
      ahora = Math.min(t, duracion);
      Promise.resolve().then(() => { emitir('seeked'); if (despuesDeBuscar) mostrar(cuadroEn(ahora)); });
    },
    async play() {
      if (!reproduce) throw new Error('NotAllowedError');
      pausado = false;
      (async () => {
        for (let k = 0; k < tiempos.length && !pausado; k += 1) { ahora = tiempos[k]; if (!pierde(k)) mostrar(k); await null; }
        if (!pausado) emitir('ended');
      })();
    },
    pause() { pausado = true; },
  };
  if (conTiempos) {
    video.requestVideoFrameCallback = (f) => { id += 1; pedidos.set(id, f); return id; };
    video.cancelVideoFrameCallback = (n) => pedidos.delete(n);
  }
  const entorno = {
    crear: () => video, liberar: () => { registro.liberado = true; }, oculta: () => false, alVolver: () => () => {},
    crearLienzo: (w, h) => {
      let visto = -1;
      return {
        elemento: { width: w, height: h }, dibujar: () => { visto = cuadroEn(ahora); registro.dibujados.push(visto); },
        firma: () => [visto], liberar: () => { registro.lienzoLiberado = true; },
      };
    },
  };
  return { entorno, registro, video };
}
