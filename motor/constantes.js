// Límites y umbrales técnicos. Los rangos de la técnica NO van acá: están en criterios.json.
// Los marcados [heurística] se eligieron sin calibrar con videos reales.

export const VERSION_MOTOR = '0.4.0';

// Entrada
export const DURACION_MAXIMA = 20; // s. Un solo tiro por video; D-06 sigue abierta.
export const DURACION_MINIMA = 1; // s
export const TAMANO_MAXIMO = 300 * 1024 * 1024; // bytes
export const LADO_MINIMO = 320; // px del lado corto
export const LADO_ANALISIS = 1280; // px del lado largo que recibe el modelo
export const INTERVALO_MINIMO = 1 / 60; // s. Por encima de 60 cuadros por segundo se submuestrea.

// Pose y seguimiento
export const PERSONAS_MAXIMAS = 3;
// Un jugador chico en la imagen no lo ve el modelo del cuerpo: se analiza un recorte. [heurística]
export const LEJANO = {
  puntaje: 0.25, // mínimo del detector de personas
  puntajeFirme: 0.4, // para contar a alguien más
  alto: 0.3, // se recorta si la persona más alta mide menos que esta fracción del lado corto
  recorte: 2.2, // lado del recorte, en alturas de la persona
  margen: 0.6, // a cada lado del lugar por donde se movió, en alturas
  entrada: 512, // px del recorte que recibe el modelo
};
export const PRESENCIA_MINIMA = 0.2; // fracción de cuadros para contar a alguien como candidato [heurística]

// Pelota [heurística]. Distancias y radios en largos de tronco: la n.º 5 mide unos 0,28 de radio en un chico.
export const PELOTA = {
  entrada: 320, // px del recorte que recibe el detector
  recorte: 2.4, // lado del recorte
  puntaje: 0.04, // mínimo para ser candidato: decide el recorrido completo, no un cuadro
  puntajeFirme: 0.4, // detecciones con las que se aprende el tamaño
  radioMinimo: 0.14,
  radioMaximo: 0.5,
  escala: 0.45, // logaritmo del cociente entre el tamaño visto y el aprendido
  alargada: 1.8, // un lado no puede superar al otro más que esto
  cabeza: 0.2, // más cerca que esto del centro de la cabeza se descarta
  velocidad: 25, // largos de tronco por segundo: tope entre dos cuadros
  memoria: 0.6, // s sin verla que todavía se pueden unir en un mismo recorrido
  huecoMaximo: 0.5, // s; más que eso no se estima
  enMano: 0.7, // distancia a la mano con la que se considera que la tiene
  // En el aire el detector suele perderla (chica, movida, contra la luz): se la busca por su color y su contraste.
  colorFirme: 0.25, // detecciones de las que se aprende el color
  colorMaximo: 0.35, // confianza más alta que puede tener lo hallado por color
  colorMinimo: 0.1,
  // s entre búsquedas: antes de la jugada, en los segundos previos y en el tiro (todos los cuadros)
  pasoLejano: 0.132,
  paso: 0.066,
  previa: 2.5, // s antes de la salida
  antes: 0.8,
  despues: 0.8,
};

// Manos [heurística]. Distancias en largos de tronco.
export const MANOS = {
  entrada: 384, // px del recorte que recibe el modelo
  recorte: 1.35, // lado del recorte, centrado entre la muñeca y el índice
  puntaje: 0.15,
  cerca: 0.12, // distancia máxima entre la muñeca de la mano y la del cuerpo
  giro: 65, // grados entre la dirección de la mano y la que da el cuerpo
  palma: [0.07, 0.22], // de la muñeca al nudillo del medio
  antes: 1.1, // s antes y después de la salida
  despues: 0.8,
  paso: 0.066, // s entre búsquedas, salvo cerca de la salida
};

// Silueta
export const LADO_SILUETA = 192; // px del lado mayor
export const MUESTRA_PERSONAS = 4; // cuadros que se miran para saber si hay más de una persona

// Salida y mano de tiro [heurística]
export const SEPARACION = 0.12; // largos de tronco que marca el comienzo de la separación
export const ALEJADA = 0.6; // y la distancia que la confirma
export const HUECO_DE_VUELO = 0.2; // s sin verla, ya separada, que no impiden confirmar la salida
export const GESTO_CLARO = 40; // grados de extensión del codo que se toman como un tiro

// Limpieza
export const VISIBILIDAD_MINIMA = 0.5; // [heurística]
export const HUECO_MAXIMO = 0.11; // s entre dos puntos vistos; más que eso no se interpola [heurística]
export const VENTANA_SUAVIZADO = 0.05; // s a cada lado; al menos dos cuadros [heurística]

// Fases. El segundo previo y los 0,2 s son definiciones de la ficha (sección 3).
export const VENTANA_PREVIA = 1;
export const DURACION_LIBERACION = 0.2;
export const FLEXION_CLARA = 8; // grados para distinguir una flexión del ruido [heurística]
export const BUSQUEDA_FLEXION = 2; // s: hasta dónde se sigue una flexión que empezó antes [heurística]

// Cámara [heurística]: separación horizontal dividida por el largo del tronco.
export const HOMBROS_DE_COSTADO = 0.3;
export const HOMBROS_MAXIMO = 0.5;
export const CADERAS_MAXIMO = 0.35;

// Índices de MediaPipe Pose por lado de tiro.
export const PUNTOS = {
  derecha: { ojo: 5, oreja: 8, hombro: 12, codo: 14, muneca: 16, menique: 18, indice: 20, pulgar: 22, cadera: 24, rodilla: 26, tobillo: 28, talon: 30, punta: 32 },
  izquierda: { ojo: 2, oreja: 7, hombro: 11, codo: 13, muneca: 15, menique: 17, indice: 19, pulgar: 21, cadera: 23, rodilla: 25, tobillo: 27, talon: 29, punta: 31 },
};
export const NARIZ = 0;
export const otraMano = (mano) => (mano === 'derecha' ? 'izquierda' : 'derecha');
