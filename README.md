# Popina

Juego web de limpieza facial en 3D. Cada cara trae unas 1000 impurezas y cada una pide su técnica: preparar la piel, elegir la herramienta y usar la fuerza justa.

Vite + TypeScript + Three.js, sin backend ni modelos externos: todo se genera por código. Necesita WebGL 2. El avance se guarda en `localStorage`.

## Desarrollo

```sh
npm install
npm run dev      # servidor local
npm test         # reglas, generador y guardado
npm run build    # genera dist/
```

## Desplegar en Vercel

Importa el repositorio en Vercel. Detecta Vite solo: build `npm run build`, salida `dist`. No necesita variables de entorno.

## Cómo se limpia

| Impureza | Técnica |
| --- | --- |
| Polvo | Brocha |
| Barba y bigote | Espuma, luego navaja: lento, hacia abajo, enjuagando la hoja |
| Entrecejo | Pinzas |
| Nariz y orejas | Recortador o pinzas |
| Pelos encarnados | Aguja para liberar, pinzas con tensión pareja |
| Espinillas | Aguja para abrir, dedos para apretar |
| Puntos negros | Aspirador, dedos o extractor; la tira solo saca los superficiales. Con los dedos, los vecinos salen juntos |
| Lagañas y suciedad de ojos | Gasa con pasadas suaves (cambiarla al ensuciarse) |
| Zonas secas | Crema, solo sobre piel limpia |

Pasarse de fuerza o afeitar a contrapelo irrita la piel y baja la calificación. El rodillo frío quita el enrojecimiento, no recupera estrellas.

## Controles

- Presionar y arrastrar: usar la herramienta. En dedos, extractor, aguja y pinzas, cuanto más se arrastra, más fuerza.
- Mover la vista sin perder el zoom: botón de flechas, botón derecho, espacio + arrastrar, teclas de flecha o dos dedos.
- Girar la vista: botón de giro, arrastrar el fondo, botón central o Shift + flechas.
- Rueda, pellizco o botones +/−: zoom hacia donde apuntas.
- Tocar una impureza de la lista: resalta dónde quedan y elige la herramienta que toca.

## Estructura

| Archivo | Contenido |
| --- | --- |
| `src/character.ts` | Presets de personaje: colores, zonas y cantidades |
| `src/generate.ts` | Randomizador de impurezas a partir de una semilla |
| `src/tools.ts` | Herramientas y técnicas (fuerza, tiempo, efecto del exceso) |
| `src/game.ts` | Reglas: diagnóstico, preparación, agarre y daño. Sin DOM ni 3D |
| `src/head.ts` | Relieve de la cabeza, compartido por malla, impurezas y puntero |
| `src/scene/` | Escena 3D: piel, capas (espuma, polvo, crema), tapones, pelo y herramientas |
| `src/overlay.ts` | Medidor de fuerza y diagnóstico |
| `src/storage.ts` | Guardado local |
| `src/main.ts` | Entrada, interfaz y bucle |

## Más personajes

Agrega otro objeto `Character` a `CHARACTERS` en `src/character.ts`. Faltan la pantalla de selección (`newFace()` en `src/main.ts` siempre usa `DON_POPI`) y pasar al preset el relieve de nariz, labios y mentón, que hoy es fijo en `src/head.ts`.

Si cambias el generador o las cantidades, sube `GENERATOR_VERSION` para descartar partidas viejas incompatibles.
