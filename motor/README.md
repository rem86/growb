# Motor de análisis

Recibe un video de un tiro libre y lo analiza en el dispositivo, sin pedir nada más. Con la categoría, compara las mediciones con los criterios de la ficha. Cubre RF-10, RF-14 a RF-20, RF-33, RF-35, RF-36, RF-38 a RF-43, RF-45 y RF-46.

**Estado:** probado con datos sintéticos y con cuatro videos reales, en Safari 17.6 sobre una Mac Intel. Falta probarlo en celulares y medir la precisión contra mediciones manuales. Los 14 criterios son propuestas: ninguno está activo.

## Interfaz

Es la de las secciones 10 y 11 de [02-diseno-tecnico.md](../../docs/sdd/02-diseno-tecnico.md). **No llama a `elegirPersona`:** si hay varias personas, elige sola y lo avisa.

Lo que esas secciones no detallan:

| Dato | Detalle |
|---|---|
| `cuadros[].silueta` | El ancho es múltiplo de 8. El punto (x, y) es `bits[(y * ancho + x) >> 3] & (128 >> (x & 7))` |
| `cuadros[].mirada` | `x`, `y`: el ojo, de 0 a 1. `dx`, `dy`: dirección unitaria, en píxeles |
| `cuadros[].manos` | Solo la mano de tiro, y solo desde 1,1 s antes de la salida hasta 0,8 s después |
| `pelota.radio` | Fracción del **ancho** del cuadro |
| `aro` | `x`, `y`: centro. En `puntosVideo`, solo si se vio. El estimado está en `evaluar().aro`, porque depende de la altura de la categoría, y puede quedar fuera de la imagen |
| `cuadros[].puntos[].visibilidad` | Menos de 0,5 = no se vio. Exactamente 0,5 = completado entre dos cuadros cercanos |
| `puntosVideo.avisos`, `mano_confianza`, `lectura`, `rendimiento` | Avisos, seguridad de la mano de tiro, cuadros leídos y milisegundos por etapa |

`evaluar` agrega:

| Dato | Para qué |
|---|---|
| `a_corregir: [criterio_id]` | Qué trabajar primero: por prioridad, sin repetir una causa (`no_corregir_si`) y hasta el máximo de la categoría |
| `datos_sin_juicio` | Velocidad de la pelota (con `valores` por rama si la pelota cambia), de la cadera, y cara respecto de la pelota. Sin rango |
| `analisis_fases[].nombre`, y en cada criterio `prioridad`, `respaldo` y `confianza_detalle` | Para mostrar |
| `avisos`, `geometrias`, `liberacion.estimado`, `fases[].inicio_cuadro` y `fin_cuadro` | Avisos del resultado, vectores de las correcciones activas, y cuadro exacto |

`categorias` agrega `pelota`, `aro_m` y `max_correcciones`. `prepararModelo()` y `liberarModelo()` dejan los modelos en memoria para analizar sin conexión (CA-01).

**Geometrías:** lo que se dibuja es lo que se mide (CA-09). `vertical`, `horizontal`, `nudillo_medio` y la pelota llevan `indice: null`. En las velocidades, los vectores muestran el instante del pico, no un ángulo igual al valor. `quietud_inicial`, `secuencia_piernas_brazo`, `desplazamiento_final` y `brazo_sostenido` no tienen geometría.

**Avisos:** `varias_personas`, `mano_dudosa`, `pelota_no_detectada`, `salida_estimada`, `bote_sin_comprobar`, `lado_opuesto`, `dos_manos`, `aro_estimado` y `aro_no_ubicado`.

**Códigos de `ErrorGrowB`:** `anio_invalido`, `categoria_ausente`, `categoria_no_disponible`, `mano_invalida`, `archivo_invalido`, `archivo_grande`, `formato_no_compatible`, `video_largo`, `video_corto`, `resolucion_baja`, `jugador_no_detectado`, `jugador_no_distinguido`, `cancelado`, `modelo_no_disponible`, `analisis_fallido`, `puntos_invalidos`, `criterio_desconocido`, `criterios_no_cargados`, `criterios_no_disponibles` y `criterios_invalidos`.

## Etapas

| Módulo | Qué hace |
|---|---|
| `video.js`, `tiempos.js` | Reproduce una vez al doble de velocidad para anotar los tiempos reales, lee cada cuadro y después vuelve solo a los que hacen falta |
| `pose.js`, `silueta.js` | MediaPipe en CPU: cuerpo y silueta, pelota y dedos |
| `jugador.js` | Sigue a cada persona y elige: quien tiene la pelota, quien hace el gesto o la que mejor se ve |
| `limpieza.js` | Quita saltos, completa huecos de hasta 0,11 s y suaviza. Una sola vez. También estima puntos tapados |
| `pelota.js`, `vuelo.js`, `aro.js` | Recorrido de la pelota, parábola y velocidad, y lugar del aro |
| `manos.js`, `mirada.js` | Mano con 21 puntos y dirección de la cara |
| `liberacion.js`, `fases.js` | Salida, mano de tiro y fases |
| `metricas.js`, `datos.js` | Los 14 criterios con su confianza, y los datos de cada cuadro |
| `analisis.js`, `evaluacion.js`, `criterios.js` | Regla del tilde, comparación con el rango de la categoría y resultado |

Solo `video.js`, `pose.js` e `index.js` usan el navegador.

- **Jugador lejano:** si en esos primeros 4 cuadros la persona más alta mide menos del 30 % del lado corto, el cuerpo se analiza en un recorte alrededor de ella (`zonaDeLejano`). En el cuadro entero, el modelo no la ve.
- **Personas:** primero se miran 4 cuadros. Si hay una sola persona, se usa un seguimiento más rápido.
- **Pelota:** se guardan todos los candidatos, aun con puntaje bajo, y se elige el recorrido que mejor explica toda la secuencia por tamaño, continuidad y cercanía a la mano. Se busca en todos los cuadros cerca del tiro, y cada 0,07 o 0,13 s antes. **Los cuadros no mirados quedan como estimados.**
- **Dedos:** se aceptan si nacen en la muñeca del cuerpo y apuntan como el antebrazo. El modelo a veces inventa manos sobre la pelota.
- **Aro visto:** naranja o rojo, del ancho esperado según la pelota, con forma de óvalo hueco o debajo de un tablero del mismo color. Se probó a ojo con cuatro videos reales; falta medir el error.

**Límites de entrada:** de 1 a 20 s, hasta 300 MB y al menos 320 px de lado corto. Por encima de 60 cuadros por segundo, se lee a 60.

## Estimaciones (RF-45)

| Dato | Si no se ve |
|---|---|
| Punto del cuerpo | Entre lo visto antes y después, hasta 0,5 s; si no, el lugar que supone el modelo de pose |
| Pelota | En la mano, la acompaña; en el aire, sigue la trayectoria. Huecos de hasta 0,5 s |
| Mano | Última forma vista, con la posición y el giro de la muñeca, el índice, el meñique y el pulgar |
| Salida | Cuadro siguiente a la velocidad máxima del codo |
| Aro | Parábola de la pelota, diámetro de la pelota y altura reglamentaria. Supone que el aro está a la misma distancia de la cámara que el jugador |

**Queda sin dato** lo que nunca aparece, y todo si la cámara no está de costado: la perspectiva deforma los ángulos y no hay con qué corregirlos.

## Confianza (RF-46)

De 0 a 1. **Es una heurística sin calibrar:** ordena mediciones mejores y peores, pero no es una probabilidad ni un margen de error. Es el producto de cinco factores, que cada criterio informa en `confianza_detalle`:

| Factor | Valor en el código |
|---|---|
| `visibilidad` | Media de los puntos usados, en el cuadro medido |
| `camara` | 1 con los hombros separados hasta 0,3 troncos; baja hasta 0,6 en 0,5 troncos; 0,8 si no se puede comprobar; 0,35 del lado opuesto al brazo |
| `vistos` | 0,4 + 0,6 × parte de los cuadros de la ventana con todos los puntos vistos |
| `cuadros_por_segundo` | 1 desde 50; 0,85 desde 25; 0,6 si son menos |
| `salida` | 1 si se vio o no hace falta; 0,6 estimada con el brazo |

**`tope`:** en `altura_pelota`, la confianza de la pelota en ese cuadro; en `muneca_final`, la de la mano, o 0,3 si solo se usaron los puntos del cuerpo. La cara no tiene tope propio: `mirada_aro` la refleja en `visibilidad`.

Por debajo de 0,4 el criterio se marca como estimado. Los umbrales están en `constantes.js`; los marcados `[heurística]` se eligieron sin calibrar.

## Criterios

`criterios.json` es una **copia exacta** de `docs/ejercicios/tiro_libre_criterios.json`. Para actualizar, se copia de nuevo. Un criterio activo necesita `error_medicion`; sin ese dato, o con un criterio que el motor no sabe medir, el archivo no se carga.

## Pruebas

```sh
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m web/motor/pruebas/terminal.js
python3 -m unittest discover -s validacion
```

Las primeras también corren en un navegador: `python3 servir.py` y abrir `http://localhost:8000/motor/pruebas.html`. No cubren los modelos ni la lectura de un video real.

## Precisión frente a mediciones manuales

```sh
python3 validacion/comparar_mediciones.py growb-export-AAAA-MM-DD.json manuales.csv
```

El CSV lleva `intento_id`, `criterio_id` y `valor`. Informa error medio, máximo y sesgo, y separa las mediciones estimadas, que no sirven para validar rangos.
