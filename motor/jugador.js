// Sigue a cada persona entre cuadros y decide sola a quién se analiza. Función pura.
import { GESTO_CLARO, LEJANO, PRESENCIA_MINIMA, PUNTOS } from './constantes.js';
import { ErrorGrowB } from './errores.js';
import { acotar, distancia } from './geometria.js';
import { amplitudDeGesto } from './liberacion.js';
import { visto } from './limpieza.js';

function tieneLaPelota(puntos, pelota, ancho, alto) {
  const px = (p) => ({ x: p.x * ancho, y: p.y * alto });
  const tronco = distancia(px(puntos[12]), px(puntos[24]));
  return Object.values(PUNTOS).flatMap((l) => [l.indice, l.muneca])
    .some((n) => visto(puntos[n]) && distancia(px(puntos[n]), px(pelota)) < pelota.radio * ancho + 0.3 * tronco);
}

// muestras: personas vistas en unos pocos cuadros, [[{x, y, ancho, alto, confianza}]] en píxeles (x, y: esquina).
// → {zona: {x, y, lado}, personas}, o null si alguien se ve grande (alcanza el cuadro entero) o no hay nadie.
export function zonaDeLejano(muestras, { ancho, alto }) {
  const mayores = muestras.map((l) => l.filter((d) => d.confianza >= LEJANO.puntaje).sort((a, b) => b.alto - a.alto)[0]).filter(Boolean);
  if (!mayores.length) return null;
  const altura = Math.max(...mayores.map((d) => d.alto));
  if (altura >= LEJANO.alto * Math.min(ancho, alto)) return null;
  const [x1, x2] = [Math.min(...mayores.map((d) => d.x)), Math.max(...mayores.map((d) => d.x + d.ancho))];
  const [y1, y2] = [Math.min(...mayores.map((d) => d.y)), Math.max(...mayores.map((d) => d.y + d.alto))];
  const lado = Math.round(Math.min(ancho, alto, Math.max(LEJANO.recorte * altura, Math.max(x2 - x1, y2 - y1) + 2 * LEJANO.margen * altura)));
  const zona = { x: Math.round(acotar((x1 + x2 - lado) / 2, 0, ancho - lado)), y: Math.round(acotar((y1 + y2 - lado) / 2, 0, alto - lado)), lado };
  const adentro = (d) => d.x + d.ancho / 2 > zona.x && d.x + d.ancho / 2 < zona.x + lado && d.y + d.alto / 2 > zona.y && d.y + d.alto / 2 < zona.y + lado;
  return { zona, personas: Math.max(1, ...muestras.map((l) => l.filter((d) => d.confianza >= LEJANO.puntajeFirme && d.alto > 0.5 * altura && adentro(d)).length)) };
}

export function crearSeguidor({ ancho, alto }) {
  const pistas = [];
  const cuadros = [];
  // Centro y largo del tronco: cambian poco durante el tiro, a diferencia de los brazos.
  const resumen = (puntos) => {
    const medio = (a, b) => ({ x: (puntos[a].x + puntos[b].x) / 2 * ancho, y: (puntos[a].y + puntos[b].y) / 2 * alto });
    const [h, c] = [medio(11, 12), medio(23, 24)];
    return { x: (h.x + c.x) / 2, y: (h.y + c.y) / 2, tronco: Math.max(1, distancia(h, c)) };
  };
  const posibles = () => {
    const conAlguien = cuadros.filter((c) => c.personas.size).length;
    return pistas.filter((p) => p.total >= Math.max(1, PRESENCIA_MINIMA * conAlguien));
  };
  const puntosDe = (id) => cuadros.map((c) => c.personas.get(id) ?? null);
  const visibilidad = (puntos) => puntos.reduce((n, p) => n + p.visibilidad, 0);

  return {
    agregar(segundo, personas) {
      // El modelo puede devolver dos veces a la misma persona: queda la mejor vista.
      const unicas = [];
      for (const puntos of [...personas].sort((a, b) => visibilidad(b) - visibilidad(a))) {
        const r = resumen(puntos);
        const repetida = unicas.some((u) => distancia(u.r, r) < 0.25 * u.r.tronco && r.tronco / u.r.tronco > 0.7 && r.tronco / u.r.tronco < 1.4);
        if (!repetida) unicas.push({ puntos, r });
      }
      const pares = [];
      for (const u of unicas) for (const p of pistas) {
        const escala = u.r.tronco / p.r.tronco;
        const d = distancia(u.r, p.r) / p.r.tronco;
        if (escala > 0.5 && escala < 2 && d < Math.min(2, 0.7 + 2 * (segundo - p.segundo))) pares.push({ u, p, d });
      }
      pares.sort((a, b) => a.d - b.d);
      const cuadro = { segundo, personas: new Map() };
      const usadas = new Set();
      for (const { u, p } of pares) {
        if (usadas.has(u) || usadas.has(p)) continue;
        usadas.add(u).add(p);
        Object.assign(p, { r: u.r, segundo });
        p.total += 1;
        cuadro.personas.set(p.id, u.puntos);
      }
      for (const u of unicas) if (!usadas.has(u)) {
        const p = { id: pistas.length + 1, r: u.r, segundo, total: 1 };
        pistas.push(p);
        cuadro.personas.set(p.id, u.puntos);
      }
      cuadros.push(cuadro);
    },

    // Personas que podrían ser el jugador → [puntos por cuadro]
    candidatas: () => posibles().map((p) => puntosDe(p.id)),

    // Elige sin preguntar: quien tiene la pelota; si no se sabe, quien hace el gesto de tiro;
    // si tampoco, la persona más visible y estable. → {puntos: por cuadro o null, aviso: {codigo, mensaje} | null}
    // sinPelota: ejercicios sin pelota (defensa): no se elige por la pelota ni por el gesto de tiro.
    elegir(pelotas = [], { sinPelota = false } = {}) {
      const conAlguien = cuadros.filter((c) => c.personas.size).length;
      if (!conAlguien) {
        throw new ErrorGrowB('jugador_no_detectado', 'No se detectó a ninguna persona en el video. Filmá de costado, con buena luz y todo el cuerpo dentro del cuadro.');
      }
      const candidatas = posibles();
      if (!candidatas.length) throw new ErrorGrowB('jugador_no_distinguido', 'No se pudo seguir al jugador durante todo el video. Filmá con la cámara fija y sin otras personas en el cuadro.');
      const datos = candidatas.map(({ id, total }) => {
        const puntos = puntosDe(id);
        const vistos = puntos.filter(Boolean);
        return {
          puntos,
          conPelota: puntos.filter((p, i) => p && pelotas[i] && tieneLaPelota(p, pelotas[i], ancho, alto)).length,
          gesto: candidatas.length > 1 ? amplitudDeGesto({ ancho, alto, cuadros: cuadros.map((c, i) => ({ segundo: c.segundo, puntos: puntos[i] })) }) : 0,
          presencia: total * vistos.reduce((n, p) => n + visibilidad(p) * resumen(p).tronco, 0) / vistos.length,
        };
      });
      if (datos.length === 1) return { puntos: datos[0].puntos, aviso: null };
      const gana = (clave, minimo, ventaja) => {
        const [a, b] = [...datos].sort((x, y) => y[clave] - x[clave]);
        return a[clave] >= minimo && a[clave] >= ventaja * b[clave] ? a : null;
      };
      const [elegida, motivo] = [
        [!sinPelota && gana('conPelota', 5, 1.5), 'a quien tiene la pelota'],
        [!sinPelota && gana('gesto', GESTO_CLARO, 1.5), 'a quien hace el gesto de tiro'],
        [gana('presencia', 0, 1), 'a la persona que mejor se ve'],
      ].find(([d]) => d);
      return { puntos: elegida.puntos, aviso: { codigo: 'varias_personas', mensaje: `Aparecen varias personas en el video. Se analizó ${motivo}. Si no es el jugador, filmá de nuevo con una sola persona en el cuadro.` } };
    },
  };
}
