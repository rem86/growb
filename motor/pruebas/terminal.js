// Desde la raíz del proyecto:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m web/motor/pruebas/terminal.js
// Para otra ubicación, agregar al final: -- ruta/a/criterios.json
import { ejecutarPruebas } from './casos.js';

// jsc no tiene clearTimeout; la lectura de video lo necesita.
globalThis.clearTimeout ??= () => {};

const ruta = globalThis.arguments?.[0] ?? 'web/motor/criterios.json';
const { pasaron, fallaron } = await ejecutarPruebas(JSON.parse(readFile(ruta)), ({ nombre, error }) => {
  print(`${error ? 'FALLA' : 'bien '}  ${nombre}${error ? `\n       ${error.message}` : ''}`);
});
print(`\n${pasaron} pasaron, ${fallaron} fallaron`);
if (fallaron) throw new Error('Hay pruebas con fallas');
quit();
