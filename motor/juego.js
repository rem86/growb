// Análisis de juego (docs/ejercicios/analisis_juego.md, D-28): describe el juego colectivo de cada color de camiseta.
// Funciones puras sobre la lectura de leerPartido. El sujeto es siempre el equipo, nunca un chico: no salen números de
// persona ni puntos del cuerpo. Observaciones de esta versión (elegidas por el usuario): marca, presión al balón,
// espacios en el ataque y vuelta en defensa.
import { PARTIDO, seguirPartido, equiposDeCuadros, equipoDe, nombresEquipos, labAHex, deFrente, marcasDeLectura } from './partido.js';
import { mediana } from './geometria.js';

// Umbrales de la ficha (analisis_juego_criterios.json). Todos son criterio de entrenador, a validar.
export const JUEGO = {
  equipo_minimo: 3, // jugadores de cada color a la vista
  posesion_s: 1.5, // la tuvo hace menos de esto y nadie del otro color la tocó: sigue atacando
  cerca_pelota: 2, pegados: 1, margen: 1, con_alguien: 3, // en T (largo de tronco del par)
  marca_s: { premini: 2, mini: 1.5, juveniles: 1, mayores: 1 },
  instalado_s: 1.5, camara_quieta: 0.1, // anchos de cuadro por segundo
  muestra_s: 0.5,
  cambio_min_s: 1, cambio_hueco_s: 3, transicion_s: 3, transicion_tol_s: 0.5,
  paneo: 0.5, carrera: 2 / 3, // anchos de cuadro en 3 s; parte de los jugadores que van al mismo lado
  delante_min: 2, visibles_transicion: 4,
  presion: { la_mayor_parte: 2 / 3, casi_nunca: 1 / 3 }, presion_min_s: 1,
  // Lo que se sugiere trabajar se exige con más certeza que la lista de jugadas (decisión del usuario, D-28) [heurística].
  para_mirar_certeza: 0.6,
  maximo: { premini: 1, mini: 2, juveniles: 3, mayores: 3 },
  prioridad: { premini: ['marca', 'ocupacion_ataque'], mini: ['marca', 'ocupacion_ataque', 'transicion_defensiva', 'presion_balon'], juveniles: ['transicion_defensiva', 'ocupacion_ataque', 'presion_balon'], mayores: ['transicion_defensiva', 'ocupacion_ataque', 'presion_balon'] },
};

// Los textos fijos de la pantalla salen de la ficha y se guardan con el resultado.
const textosFijos = (ficha) => ({ encabezado: ficha?.textos?.encabezado ?? '', aviso_fijo: ficha?.textos?.aviso_fijo ?? [], sin_observaciones: ficha?.textos?.sin_observaciones ?? '' });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const prom = (l) => (l.length ? l.reduce((n, v) => n + v, 0) / l.length : 0);
const redondear = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const segundo = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
// Dos personas a profundidad parecida (control dos_personas de la ficha del partido). → T del par o null
const parT = (a, b) => { const r = a.tronco / b.tronco; return r >= PARTIDO.dos_personas[0] && r <= PARTIDO.dos_personas[1] ? (a.tronco + b.tronco) / 2 : null; };

// lectura: salida de leerPartido; ficha: analisis_juego_criterios.json. → {equipos, linea, observaciones, avisos}
export function analizarJuego(lectura, { grupo_edad = 'mayores', ficha } = {}) {
  const { cuadros, dt } = seguirPartido(lectura);
  const anchoCuadro = lectura.ancho / lectura.alto; // en las unidades de preparar
  const avisos = [];
  const PROPIOS = { pocos_jugadores: 'Se ven pocos jugadores a la vez: este modo mira el juego de todo el equipo. Abrí más la imagen: que entre media cancha entera.' };
  const aviso = (id, datos = {}) => { const a = ficha?.avisos?.find((x) => x.aviso_id === id); avisos.push({ aviso_id: id, texto: (a?.texto ?? PROPIOS[id] ?? id).replace(/\{(\w+)\}/g, (_, k) => datos[k] ?? '') }); };
  if (lectura.recortado) avisos.push({ aviso_id: 'recortado', texto: `El video dura ${Math.round(lectura.duracion_video)} s: miré los primeros ${Math.round(lectura.duracion)} s. Para ver el resto, recortalo en partes de hasta 30 segundos.` });
  const equipos = equiposDeCuadros(cuadros);
  if (!equipos) { aviso('sin_equipos'); return { duracion: lectura.duracion, equipos: [], linea: [], observaciones: [], avisos, textos: textosFijos(ficha), marcas: marcasDeLectura(lectura, null) }; }
  const nombres = nombresEquipos(equipos.centros);
  const describir = (e) => ({ id: `equipo_${e + 1}`, muestra_color: labAHex(equipos.centros[e]), nombre: nombres[e] });

  // Color de cada persona (solo con certeza de color suficiente) y cuántos de cada color se ven.
  for (const c of cuadros) for (const p of c.personas) {
    const e = p.color && p.tronco ? equipoDe(equipos, p.color) : null;
    p.eq = e && e.certeza >= PARTIDO.color_certeza ? e.id : null;
    p.ceq = e?.certeza ?? 0;
  }
  const deColor = (c, e) => c.personas.filter((p) => p.eq === e && p.cadera);
  const tamano = [0, 1].map((e) => { const n = cuadros.map((c) => deColor(c, e).length).sort((a, b) => a - b); return Math.min(5, Math.max(1, n[Math.floor(0.9 * (n.length - 1))] ?? 1)); });
  const visiblesMin = (e) => (tamano[e] >= 5 ? 4 : tamano[e]);

  // Quién ataca en cada cuadro (ficha: tramos).
  let ultimo = null, ultimoT = -Infinity;
  const ataque = cuadros.map((c) => {
    const e = c.tiene?.eq ?? null;
    if (e !== null) { ultimo = e; ultimoT = c.t; }
    return ultimo !== null && c.t - ultimoT <= JUEGO.posesion_s ? ultimo : null;
  });
  const velCamara = cuadros.map((c) => Math.abs(c.camara.dx) / anchoCuadro / dt);
  const tramos = [];
  ataque.forEach((e, i) => { const u = tramos.at(-1); if (u && u.e === e) u.fin = i; else tramos.push({ e, ini: i, fin: i }); });
  const linea = tramos.map((r) => ({ tipo: r.e === null ? 'pelota_dividida' : 'ataque', equipo: r.e === null ? null : describir(r.e), inicio_s: redondear(cuadros[r.ini].t), fin_s: redondear(cuadros[r.fin].t + dt) }));

  // Ataque instalado: cámara casi quieta 1,5 s seguidos dentro de un ataque (en premini, todo el ataque).
  const instalado = cuadros.map(() => false);
  for (const r of tramos) {
    if (r.e === null) continue;
    if (grupo_edad === 'premini') { for (let i = r.ini; i <= r.fin; i += 1) instalado[i] = true; continue; }
    let k = r.ini;
    for (let i = r.ini; i <= r.fin + 1; i += 1) {
      if (i <= r.fin && velCamara[i] < JUEGO.camara_quieta) continue;
      if ((i - k) * dt >= JUEGO.instalado_s) for (let j = k; j < i; j += 1) instalado[j] = true;
      k = i + 1;
    }
  }
  const camara = (ini, fin) => { const v = velCamara.slice(ini, fin + 1); return prom(v) < JUEGO.camara_quieta ? 1 : 0.8; };

  const observaciones = [];
  const textos = ficha?.textos?.para_trabajar ?? [];
  const textoDe = (id, datos) => {
    const t = textos.find((x) => x.observacion_id === id && x.grupos.includes(grupo_edad));
    if (!t) return null;
    const r = (s) => s.replace(/\{(\w+)\}/g, (_, k) => datos[k] ?? '');
    return { que: r(t.que), como: t.como, por_que: t.por_que, ejercicio_correctivo: t.ejercicio_correctivo };
  };
  const agregar = (o) => observaciones.push({ grupo_edad, codigo_no_evaluable: null, motivo_no_evaluable: null, que: '', como: '', por_que: '', ejercicio_correctivo: '', prioridad: null, ...o });
  const noEvaluable = (id, e, motivo, codigo = 'video') => agregar({ observacion_id: id, equipo: describir(e), estado: 'no_evaluable', codigo_no_evaluable: codigo, motivo_no_evaluable: motivo, medicion: null, momento: null });

  // Es un análisis de equipo: hacen falta al menos 3 jugadores de cada color a la vista (3 contra 3 o 5 contra 5).
  if (tamano.some((n) => n < JUEGO.equipo_minimo)) {
    aviso('pocos_jugadores');
    for (const e of [0, 1]) for (const id of ['marca', 'presion_balon', 'ocupacion_ataque', 'transicion_defensiva']) noEvaluable(id, e, `Se ven menos de ${JUEGO.equipo_minimo} jugadores de cada equipo a la vez. Para ver el juego del equipo, abrí la imagen: que entre media cancha entera.`);
    return { duracion: lectura.duracion, equipos: [0, 1].map(describir), tamano_equipo: tamano, linea, observaciones, avisos, textos: textosFijos(ficha), marcas: marcasDeLectura(lectura, equipos) };
  }
  for (const D of [0, 1]) {
    const A = 1 - D; // D defiende mientras A ataca
    const color = nombres[D].replace(/^camiseta /, '');

    // ---- Marca: atacantes sin nadie del otro color a menos de 3 T, viendo a toda la defensa.
    {
      let mejor = null, run = null, decididos = 0, evaluados = 0, cert = [];
      const cerrar = () => { if (run && (!mejor || run.fin - run.ini > mejor.fin - mejor.ini)) mejor = run; run = null; };
      cuadros.forEach((c, i) => {
        if (ataque[i] !== A || !instalado[i]) { cerrar(); return; }
        const defensa = deColor(c, D), atacantes = deColor(c, A).filter((p) => p !== c.tiene);
        if (defensa.length < tamano[D] || !atacantes.length) { cerrar(); return; }
        let solos = 0;
        for (const q of atacantes) {
          let marcado = false, alguno = false;
          for (const r of defensa) { const T = parT(q, r); evaluados += 1; if (T === null) continue; alguno = true; decididos += 1; if (dist(q.cadera, r.cadera) / T < JUEGO.con_alguien) marcado = true; }
          if (alguno && !marcado) solos += 1;
          cert.push(q.ceq);
        }
        if (solos > 0) { if (run) { run.fin = i; run.n = Math.max(run.n, solos); } else run = { ini: i, fin: i, n: solos }; } else cerrar();
      });
      cerrar();
      if (!evaluados) noEvaluable('marca', D, 'No se vio a toda la defensa a la vez durante un ataque del otro equipo. Abrí más la imagen: que entre media cancha entera.');
      else {
        const dur = mejor ? (mejor.fin - mejor.ini + 1) * dt : 0;
        const certeza = redondear(prom(cert) * camara(0, cuadros.length - 1) * (decididos / evaluados));
        const momento = mejor ? { inicio_s: redondear(cuadros[mejor.ini].t), clave_s: redondear(cuadros[mejor.ini].t), fin_s: redondear(cuadros[mejor.fin].t + dt) } : null;
        const medicion = { valor: mejor?.n ?? 0, unidad: 'atacantes', duracion_s: redondear(dur, 1), umbral_ce: JUEGO.marca_s[grupo_edad], visibles: tamano[D], tamano_equipo: tamano[D], certeza };
        if (grupo_edad === 'juveniles' || grupo_edad === 'mayores') {
          const t = ficha?.textos?.descriptivos?.marca_juveniles_mayores;
          agregar({ observacion_id: 'marca', equipo: describir(D), estado: 'descriptiva', medicion, momento, que: mejor && dur >= JUEGO.marca_s[grupo_edad] && t ? t.replace('{segundo}', segundo(momento.clave_s)).replace('{n}', mejor.n) : 'Mientras atacaba el otro equipo, cada atacante tuvo a alguien cerca.' });
        } else if (mejor && dur >= JUEGO.marca_s[grupo_edad]) {
          agregar({ observacion_id: 'marca', equipo: describir(D), estado: 'para_mirar', medicion, momento, ...textoDe('marca', { segundo: segundo(momento.clave_s), n: mejor.n, color }) });
        } else agregar({ observacion_id: 'marca', equipo: describir(D), estado: 'descriptiva', medicion, momento, que: 'Mientras atacaba el otro equipo, cada atacante tuvo a alguien cerca.' });
      }
    }

    // ---- Presión al balón: parte del ataque rival con alguien cerca y de frente al que tiene la pelota.
    {
      let con = 0, total = 0, run = null, peor = null; const cert = [];
      cuadros.forEach((c, i) => {
        const B = c.tiene;
        if (ataque[i] !== A || !B || B.eq !== A || !B.cadera) return;
        total += 1; cert.push(B.ceq);
        const presiona = deColor(c, D).some((q) => { const T = parT(q, B); if (T === null) return false; const d = Math.abs(q.cadera.x - B.cadera.x) / T; return d >= PARTIDO.defensa_min && d <= PARTIDO.defensa_max && deFrente(q, B); });
        if (presiona) { con += 1; if (run && (!peor || run.fin - run.ini > peor.fin - peor.ini)) peor = run; run = null; } else if (run) run.fin = i; else run = { ini: i, fin: i };
      });
      if (run && (!peor || run.fin - run.ini > peor.fin - peor.ini)) peor = run;
      if (total * dt < JUEGO.presion_min_s) noEvaluable('presion_balon', D, 'Casi no se vio al que tenía la pelota mientras atacaba el otro equipo.');
      else {
        const f = con / total;
        const categoria = f > JUEGO.presion.la_mayor_parte ? 'la_mayor_parte' : f >= JUEGO.presion.casi_nunca ? 'a_veces' : 'casi_nunca';
        const certeza = redondear(prom(cert) * camara(0, cuadros.length - 1));
        const momento = peor ? { inicio_s: redondear(cuadros[peor.ini].t), clave_s: redondear(cuadros[peor.ini].t), fin_s: redondear(cuadros[peor.fin].t + dt) } : null;
        const medicion = { valor: redondear(f), unidad: 'fraccion', categoria, umbral_ce: 'casi_nunca', visibles: null, tamano_equipo: tamano[D], certeza };
        const frase = { la_mayor_parte: 'la mayor parte del tiempo', a_veces: 'a veces', casi_nunca: 'casi nunca' }[categoria];
        if (grupo_edad === 'premini') agregar({ observacion_id: 'presion_balon', equipo: describir(D), estado: 'descriptiva', medicion, momento, que: ficha?.textos?.descriptivos?.presion_balon_premini ?? '' });
        else if (categoria === 'casi_nunca') agregar({ observacion_id: 'presion_balon', equipo: describir(D), estado: 'para_mirar', medicion, momento, ...textoDe('presion_balon', { color }) });
        else agregar({ observacion_id: 'presion_balon', equipo: describir(D), estado: 'descriptiva', medicion, momento, que: `Mientras atacaba el otro equipo, ${frase} hubo alguien de camiseta ${color} de frente al que tenía la pelota.` });
      }
    }

    // ---- Espacios en el ataque de D (D ataca acá): cerca de la pelota, los dos lados, pegados.
    {
      const muestras = []; let ultimaT = -Infinity, decididos = 0, evaluados = 0;
      cuadros.forEach((c, i) => {
        const B = c.tiene;
        if (ataque[i] !== D || !instalado[i] || !B || B.eq !== D || !B.cadera || c.t - ultimaT < JUEGO.muestra_s) return;
        const comp = deColor(c, D).filter((p) => p !== B);
        if (comp.length + 1 < visiblesMin(D)) return;
        ultimaT = c.t;
        let cerca = 0, izq = 0, der = 0, pegados = 0;
        for (const q of comp) {
          const T = parT(q, B); evaluados += 1;
          if (T === null) continue; decididos += 1;
          if (dist(q.cadera, B.cadera) / T < JUEGO.cerca_pelota) cerca += 1;
          const dx = (q.cadera.x - B.cadera.x) / T;
          if (dx < -JUEGO.margen) izq += 1; if (dx > JUEGO.margen) der += 1;
        }
        comp.forEach((q, a) => comp.slice(a + 1).forEach((r) => { const T = parT(q, r); if (T !== null && dist(q.cadera, r.cadera) / T < JUEGO.pegados) pegados += 1; }));
        muestras.push({ t: c.t, i, cerca, dos_lados: izq > 0 && der > 0, lado_vacio: izq === 0 ? 'izquierdo' : der === 0 ? 'derecho' : null, pegados, ceq: prom([B, ...comp].map((p) => p.ceq)), visibles: comp.length + 1 });
      });
      if (muestras.length < 2) noEvaluable('ocupacion_ataque', D, 'Casi nunca se vio a todo el equipo atacando con la cámara quieta. Abrí más la imagen y seguí el juego despacio.');
      else {
        const cerca = Math.round(mediana(muestras.map((m) => m.cerca)));
        const sinDosLados = muestras.filter((m) => !m.dos_lados).length > muestras.length / 2;
        const conPegados = muestras.filter((m) => m.pegados > 0).length > muestras.length / 2;
        const lado = sinDosLados ? (muestras.filter((m) => m.lado_vacio === 'izquierdo').length >= muestras.filter((m) => m.lado_vacio === 'derecho').length ? 'izquierdo' : 'derecho') : null;
        const limite = grupo_edad === 'premini' ? (tamano[D] <= 3 ? 2 : 3) : grupo_edad === 'mini' ? 3 : 2;
        const marca = grupo_edad === 'premini' ? cerca >= limite : grupo_edad === 'mini' ? cerca >= limite || sinDosLados : cerca >= limite || sinDosLados || conPegados;
        const clave = muestras.reduce((m, x) => (x.cerca > m.cerca ? x : m), muestras[0]);
        const certeza = redondear(prom(muestras.map((m) => m.ceq)) * prom(muestras.map((m) => Math.min(1, m.visibles / tamano[D]))) * (evaluados ? decididos / evaluados : 0) * camara(0, cuadros.length - 1));
        const medicion = { valor: cerca, unidad: 'atacantes', dos_lados: !sinDosLados, pegados: conPegados, umbral_ce: limite, visibles: Math.round(prom(muestras.map((m) => m.visibles))), tamano_equipo: tamano[D], certeza };
        const momento = { inicio_s: redondear(muestras[0].t), clave_s: redondear(clave.t), fin_s: redondear(muestras.at(-1).t) };
        const ladoTexto = lado ?? 'izquierdo';
        if (marca) {
          const tx = textoDe('ocupacion_ataque', { color, n: cerca, lado: ladoTexto });
          // En mini el texto de la ficha habla de los que se acercan; si lo que pasó es que un lado quedó vacío, se dice eso.
          if (tx && grupo_edad === 'mini' && cerca < limite && sinDosLados) tx.que = `En el ataque de camiseta ${color}, la mayor parte del tiempo no hubo nadie del lado ${ladoTexto} de la pelota.`;
          agregar({ observacion_id: 'ocupacion_ataque', equipo: describir(D), estado: 'para_mirar', medicion, momento, ...tx });
        }
        else agregar({ observacion_id: 'ocupacion_ataque', equipo: describir(D), estado: 'descriptiva', medicion, momento, que: `En el ataque de camiseta ${color}, ${cerca === 0 ? 'ningún compañero estaba' : cerca === 1 ? 'un compañero estaba' : `${cerca} compañeros estaban`} cerca del que tenía la pelota${sinDosLados ? '' : ', con jugadores a los dos lados'}.` });
      }
    }
  }

  // ---- Vuelta en defensa: en cada cambio de posesión de A a B, cuántos de A quedan por delante de la pelota a los 3 s.
  const cambios = [];
  const largos = tramos.filter((r) => r.e !== null && (r.fin - r.ini + 1) * dt >= JUEGO.cambio_min_s);
  for (let k = 1; k < largos.length; k += 1) { const [a, b] = [largos[k - 1], largos[k]]; if (a.e !== b.e && (b.ini - a.fin) * dt <= JUEGO.cambio_hueco_s) cambios.push({ A: a.e, ini: b.ini }); }
  let sinDireccion = false;
  const transicion = [[], []];
  for (const { A, ini } of cambios) {
    const fin = Math.min(cuadros.length - 1, ini + Math.round(JUEGO.transicion_s / dt));
    // Hacia dónde ataca B: paneo de la cámara y carrera conjunta (la mirada de los defensores queda para después).
    let suma = 0; for (let i = ini + 1; i <= fin; i += 1) suma += cuadros[i].camara.dx;
    // Correr hacia la derecha mueve el fondo hacia la izquierda: el paneo va al revés del corrimiento.
    const paneo = Math.abs(suma) / anchoCuadro > JUEGO.paneo ? -Math.sign(suma) : 0;
    let votos = [0, 0];
    for (let i = ini; i < fin; i += 1) for (const p of cuadros[i].personas) {
      const q = cuadros[i + 1].personas.find((x) => x.pista === p.pista && x.cadera);
      if (!q || !p.cadera) continue;
      const v = q.cadera.x - p.cadera.x - (cuadros[i + 1].fondo.x - cuadros[i].fondo.x);
      if (Math.abs(v) / p.tronco > 0.05) votos[v > 0 ? 1 : 0] += 1;
    }
    const totalV = votos[0] + votos[1];
    const carrera = totalV >= 10 && Math.max(...votos) / totalV >= JUEGO.carrera ? (votos[1] > votos[0] ? 1 : -1) : 0;
    if (!paneo || !carrera || paneo !== carrera) { sinDireccion = true; continue; }
    const dirB = paneo;
    // El cuadro con más jugadores de A a los 3 s (±0,5 s).
    const t3 = Math.min(cuadros.length - 1, ini + Math.round(JUEGO.transicion_s / dt)), tol = Math.round(JUEGO.transicion_tol_s / dt);
    let mejor = null;
    for (let i = Math.max(0, t3 - tol); i <= Math.min(cuadros.length - 1, t3 + tol); i += 1) { const n = deColor(cuadros[i], A).length; if (!mejor || n > mejor.n) mejor = { i, n }; }
    const c = cuadros[mejor.i];
    const pelota = c.pelota ?? c.tiene?.cadera;
    // Al menos 4 a la vista (en 3 contra 3, los 3).
    if (!pelota || mejor.n < Math.min(JUEGO.visibles_transicion, tamano[A])) { transicion[A].push({ evaluable: false, t: c.t }); continue; }
    const jugA = deColor(c, A);
    const delante = jugA.filter((p) => (p.cadera.x - pelota.x) * dirB / p.tronco >= JUEGO.margen).length;
    transicion[A].push({ evaluable: true, t: c.t, n: delante, visibles: jugA.length, ceq: prom(jugA.map((p) => p.ceq)), camara: camara(ini, fin) });
  }
  if (!cambios.length) aviso('sin_cambio_posesion');
  else if (sinDireccion) aviso('sin_direccion');
  for (const A of [0, 1]) {
    const color = nombres[A].replace(/^camiseta /, '');
    if (grupo_edad === 'premini') { noEvaluable('transicion_defensiva', A, 'En premini la cancha es reducida o transversal: no hay un criterio para la vuelta en defensa.', 'sin_criterio'); continue; }
    const lista = transicion[A].filter((x) => x.evaluable);
    if (!lista.length) { if (transicion[A].length || cambios.some((x) => x.A === A)) noEvaluable('transicion_defensiva', A, 'Después de perder la pelota no se vio a casi todo el equipo, o no se supo hacia qué aro atacaba cada uno. Filmá desde el costado y seguí la pelota cuando cambia de lado.'); continue; }
    const peor = lista.reduce((m, x) => (x.n < m.n ? x : m), lista[0]);
    const certeza = redondear(peor.ceq * Math.min(1, peor.visibles / tamano[A]) * peor.camara * 0.8);
    const medicion = { valor: peor.n, unidad: 'jugadores', umbral_ce: JUEGO.delante_min, visibles: peor.visibles, tamano_equipo: tamano[A], certeza };
    const momento = { inicio_s: redondear(peor.t - JUEGO.transicion_s), clave_s: redondear(peor.t), fin_s: redondear(peor.t + 1) };
    if (peor.n < JUEGO.delante_min) {
      const tx = textoDe('transicion_defensiva', { segundo: segundo(peor.t), n: peor.n, color });
      if (tx && peor.n === 0) tx.que = tx.que.replace(/solo 0 de (camiseta \S+( \S+)?) estaban/, 'ninguno de $1 estaba').replace(/había 0 de/, 'no había nadie de');
      agregar({ observacion_id: 'transicion_defensiva', equipo: describir(A), estado: 'para_mirar', medicion, momento, ...tx });
    }
    else agregar({ observacion_id: 'transicion_defensiva', equipo: describir(A), estado: 'descriptiva', medicion, momento, que: `A los ${segundo(peor.t)}, 3 s después de perder la pelota, al menos ${peor.n} de los ${peor.visibles} que se ven de camiseta ${color} estaban por delante de la pelota.` });
  }

  // Lo que se sugiere trabajar exige certeza alta; si no, queda como descripción. Como máximo 1 a 3 por color.
  for (const e of [0, 1]) {
    const orden = JUEGO.prioridad[grupo_edad] ?? JUEGO.prioridad.mayores;
    const suyas = observaciones.filter((o) => o.equipo.id === `equipo_${e + 1}` && o.estado === 'para_mirar').sort((a, b) => orden.indexOf(a.observacion_id) - orden.indexOf(b.observacion_id));
    let n = 0;
    for (const o of suyas) {
      if (o.medicion.certeza < JUEGO.para_mirar_certeza || n >= JUEGO.maximo[grupo_edad]) { o.estado = 'descriptiva'; o.como = ''; o.por_que = ''; o.ejercicio_correctivo = ''; continue; }
      n += 1; o.prioridad = n;
    }
  }
  if (cuadros.filter((c) => [0, 1].some((e) => deColor(c, e).length >= visiblesMin(e))).length * dt < 3) aviso('pocos_conjunto');
  return { duracion: lectura.duracion, equipos: [0, 1].map(describir), tamano_equipo: tamano, linea, observaciones, avisos, textos: textosFijos(ficha), marcas: marcasDeLectura(lectura, equipos) };
}
