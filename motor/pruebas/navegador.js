import { ejecutarPruebas, usarBandeja, usarDefensa, usarJuego } from './casos.js';
import * as motor from '../index.js';

const lista = document.querySelector('#lista');
const resumen = document.querySelector('#resumen');
const agregar = (texto) => lista.append(Object.assign(document.createElement('li'), { textContent: texto }));
try {
  await motor.cargarCriterios();
  const criterios = await (await fetch('criterios.json')).json();
  usarBandeja(await (await fetch('bandeja.json')).text());
  usarDefensa(await (await fetch('defensa.json')).text());
  usarJuego(await (await fetch('analisis_juego.json')).text());
  const { pasaron, fallaron } = await ejecutarPruebas(criterios, ({ nombre, error }) => {
    agregar(error ? `FALLA: ${nombre}. ${error.message}` : `Bien: ${nombre}`);
  });
  resumen.textContent = `${pasaron} pasaron, ${fallaron} fallaron`;
} catch (e) {
  resumen.textContent = `No se pudieron ejecutar: ${e.message}`;
}
