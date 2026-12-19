// Regla del tilde (criterios.json, regla_tilde). Funciones puras.

// criterios: [{peso, estado, estimado}]; los sin_criterio no cuentan. ubicada: si se encontró la fase.
// sinPrincipales: estado de una fase que solo tiene secundarios. La bandeja le da tilde si están bien (su ficha).
export function estadoDeFase(criterios, ubicada, { tildeSinPrincipales = false } = {}) {
  const con = (peso, estado) => criterios.filter((c) => c.peso === peso && c.estado === estado);
  // Lo que no se mide por el ejercicio (no por el video), como el pie con un despegue de dos pies, no deja la fase sin dato.
  const [malos, faltan, detalles] = [con('principal', 'a_mejorar'), con('principal', 'sin_dato').filter((c) => !c.no_es_video), con('secundario', 'a_mejorar')];
  const seEstimaron = (l) => l.every((c) => c.estimado);
  if (!ubicada) return { estado: 'sin_dato', estimado: false };
  if (malos.length) return { estado: 'a_mejorar', estimado: seEstimaron(malos) };
  if (faltan.length) return { estado: 'sin_dato', estimado: false };
  if (detalles.length >= 2) return { estado: 'a_mejorar', estimado: detalles.filter((c) => !c.estimado).length < 2 };
  const principales = con('principal', 'bien');
  const secundarios = criterios.filter((c) => c.peso === 'secundario' && ['bien', 'a_mejorar'].includes(c.estado));
  if (tildeSinPrincipales && !criterios.some((c) => c.peso === 'principal' && c.estado !== 'sin_criterio' && !c.no_es_video) && secundarios.length) {
    return { estado: 'bien', estimado: secundarios.every((c) => c.estimado) };
  }
  // Sin ningún criterio para la categoría no hay nada que aprobar.
  if (!principales.length) return { estado: criterios.some((c) => c.estado !== 'sin_criterio') ? 'sin_dato' : 'sin_criterio', estimado: false };
  return { estado: 'bien', estimado: principales.some((c) => c.estimado) };
}

export function estadoDeDimension(criterios) {
  const validos = criterios.filter((c) => c.estado !== 'sin_criterio' && !(c.no_es_video && c.estado === 'sin_dato'));
  const medidos = validos.filter((c) => c.estado !== 'sin_dato');
  if (!validos.length) return { estado: 'no_aplica', estimado: false };
  const malos = medidos.filter((c) => c.estado === 'a_mejorar');
  if (malos.length) return { estado: 'a_mejorar', estimado: malos.every((c) => c.estimado) };
  const principales = validos.filter((c) => c.peso === 'principal');
  if (!medidos.length || principales.some((c) => c.estado === 'sin_dato')) return { estado: 'sin_dato', estimado: false };
  return { estado: 'bien', estimado: principales.length ? principales.some((c) => c.estimado) : medidos.every((c) => c.estimado) };
}

// Lo que conviene trabajar primero: por prioridad, sin repetir una misma causa, hasta el máximo del grupo.
export function elegirCorrecciones(criterios, definiciones, maximo) {
  const malos = criterios.filter((c) => c.estado === 'a_mejorar');
  const ids = new Set(malos.map((c) => c.criterio_id));
  return malos.filter((c) => !(definiciones.find((d) => d.criterio_id === c.criterio_id).no_corregir_si ?? []).some((id) => ids.has(id)))
    .sort((a, b) => a.prioridad - b.prioridad).slice(0, maximo).map((c) => c.criterio_id);
}
