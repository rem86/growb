# MediaPipe Tasks Vision 1.4.0, copia modificada

- **Origen:** paquete `@mediapipe/tasks-vision` 1.4.0 de npm, con el hash SHA-512 verificado. Licencia Apache 2.0 (`LICENSE`, `NOTICE`).
- **Modelos:** `pose_landmarker_full` y `pose_landmarker_lite`, float16, versión 1, descargados de Google. Para la pelota, `efficientdet_lite0` int8, versión 1. Para los dedos, `hand_landmarker` float16, versión 1.
- **Cambio de GrowB:** en `vision_bundle.mjs` se anuló el envío de métricas de uso a Google: se quitaron el temporizador y la dirección, y `flush()` descarta los datos. No se modificó el análisis de pose.

Al actualizar la biblioteca hay que repetir este cambio y comprobar que no haya envíos.
