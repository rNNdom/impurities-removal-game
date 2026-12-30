# Beauty Saloon

Juego web de limpieza facial en 3D. Llega un cliente, le limpias la cara, cobras, compras equipo y atiendes a alguien más difícil. Cada impureza pide su técnica: preparar la piel, elegir la herramienta y usar la fuerza justa.

Vite + TypeScript + Three.js, sin backend ni modelos externos: todo se genera por código. Necesita WebGL 2. El avance se guarda en `localStorage`.

## Desarrollo

```sh
npm install
npm run dev      # servidor local
npm test         # reglas, economía, generador y guardado
npm run build    # genera dist/
```

## Desplegar en Vercel

Importa el repositorio en Vercel. Detecta Vite solo: build `npm run build`, salida `dist`. No necesita variables de entorno.

## El ciclo

1. **Sala.** El juego siempre abre aquí. La ficha de cada cliente dice qué pide, cuánto paga y qué falta para atenderlo.
2. **Visita.** Cada una genera una cara nueva. La bandeja muestra solo tus herramientas y la lista, solo lo que trae ese cliente. Puedes volver a la sala y continuar después; atender a otra persona pide confirmar que se pierde el avance.
3. **Cobro.** 100% del pago con 3 estrellas, 80% con 2 y 50% con 1, más un 20% de propina si la piel no se irritó ni una vez, y extras por los hallazgos y por la mejor racha. Cada visita se cobra una sola vez, en el momento en que la cara queda limpia, aunque se cierre la página.
4. **Tienda.** Herramientas para casos nuevos y mejoras que cambian cómo se juegan las que ya tienes.
5. **Local.** Decoras pared, letrero, rincón y luz. Algunas piezas atraen a clientes de muy lejos: un alienígena, un vampiro, un cíclope… Detalles en el [plan de la etapa 4](docs/plan-etapa-4.md).
6. **Colección.** Todo lo que sacas cae al frasco; los llenos quedan en la repisa y los hallazgos, en el álbum. Se guarda junto con el cobro.

| Cliente | Trae | Paga | Hace falta comprar |
| --- | --- | --- | --- |
| Nico | Polvo, espinillas, puntos negros | 45 | Nada |
| Marta | Polvo, ojos, entrecejo, puntos negros | 50 | Nada |
| Don Anselmo | Entrecejo, nariz, orejas, puntos negros, zonas secas | 65 | Crema |
| Tomás | Barba, bigote, entrecejo, encarnados, espinillas | 80 | Kit de afeitado |
| Don Popi | De todo, unas 1000 | 280 | Crema y kit de afeitado, y haber atendido a los otros cuatro |

Se empieza con Brocha, Gasa, Pinzas y Dedos. Precios y mejoras: [plan de la etapa 1](docs/plan-etapa-1.md#tienda).

Quien ya jugaba antes de que existieran los clientes conserva todas las herramientas, su visita con Don Popi y el acceso a él.

## Cómo se limpia

| Impureza | Técnica |
| --- | --- |
| Polvo | Brocha |
| Barba y bigote | Espuma, luego navaja: lento, hacia abajo, enjuagando la hoja |
| Entrecejo | Pinzas |
| Nariz y orejas | Recortador o pinzas |
| Pelos encarnados | Pinzas con tensión pareja |
| Espinillas | Dedos o extractor, sin abrirlas antes |
| Puntos negros | Aspirador, dedos o extractor; la tira solo saca los superficiales. Con los dedos, los vecinos salen juntos |
| Lagañas y suciedad de ojos | Gasa con pasadas suaves (cambiarla al ensuciarse) |
| Restos de comida en la boca (los de muy lejos) | Gasa o pinzas |
| Sebo de los pliegues | Abrir el pliegue, sujetarlo con tenazas y frotar con la gasa |
| Zonas secas | Crema, solo sobre piel limpia |

### Hallazgos especiales

Cada cara esconde uno, a veces dos, y Don Popi tres. Se limpian con las herramientas de siempre, pero salen por tramos. Pagan 10 monedas; los dorados (1 de cada 12), 40.

| Hallazgo | Es un | Cómo sale |
| --- | --- | --- |
| El Titán | Punto negro enorme | En cuatro tramos, con una pausa entre cada uno. La tira no puede con él |
| La Interminable | Pelo encarnado | Tirar y tirar |
| El Volcán | Espinilla | Tres erupciones, cada una con otra fuerza: hay que soltar entre una y otra |
| El Fósil | Lagaña | Se desgasta por capas con la gasa |
| La Antena | Pelo de entrecejo, nariz u oreja | Larguísima. Si se corta, solo se pierde el tramo en curso |

### Rachas

Cada extracción limpia con dedos, extractor, aspirador o pinzas suma una, y cada tira despegada con calma, otra. Irritar la piel o cortar un pelo la termina; el tiempo, nunca. La mejor racha de la visita da un 5% del pago por cada escalón alcanzado: 5, 12, 25, 45 y 70.

Pasarse de fuerza o afeitar a contrapelo irrita la piel y baja la calificación. El rodillo frío quita el enrojecimiento, no recupera estrellas.

## Controles

- Presionar y arrastrar: usar la herramienta. En dedos, extractor y pinzas, arrastrar a la derecha da más fuerza y volver a la izquierda afloja, sin importar dónde se empezó.
- Mover la vista sin perder el zoom: botón de flechas, botón derecho, espacio + arrastrar, teclas de flecha o dos dedos.
- Girar la vista: botón de giro, arrastrar el fondo, botón central o Shift + flechas.
- Rueda, pellizco o botones +/−: zoom hacia donde apuntas.
- Tocar una impureza de la lista: resalta dónde quedan y elige la herramienta que toca.

## Retratos de la sala

Las caras de la sala son imágenes `public/portraits/<cliente>.webp`, dibujadas de antemano por el propio juego: así aparecen al instante, sin esperar a que cada escultura se modele en el dispositivo. Si cambia una cara, se vuelven a sacar con `npm run dev`, escribiendo `await popina.downloadPortraits()` en la consola del navegador y copiando los diez archivos descargados a `public/portraits/`.

## Estructura

| Archivo | Contenido |
| --- | --- |
| `src/clients.ts` | Clientes: textos, pago y qué personaje los representa |
| `src/economy.ts` | Tienda, pagos, propinas y qué hace falta para atender a cada uno |
| `src/decor.ts`, `src/scene/decor.ts` | Decoración del local: reglas y modelos |
| `src/hideout.ts`, `src/scene/hideout-view.ts` | Lo común a todo lo que se abre y esconde algo |
| `src/growths.ts`, `src/scene/growths.ts` | Esporas y hongos de Hugus |
| `src/pouch.ts`, `src/lid.ts` y sus vistas en `src/scene/` | Los pliegues de Zib, Brontes y Triz, y la peluca de Vladimico |
| `src/scene/sculpt/`, `src/depth.ts` | Caras esculpidas: modelado al cargar, pliegue y profundidad |
| `src/profile.ts` | Monedas, herramientas, mejoras y visitas, con su guardado |
| `src/career.ts` | Une perfil y visita: retomar, migrar, cobrar una sola vez y armar la sala |
| `src/character.ts` | Presets de personaje: colores, relieve, zonas y cantidades |
| `src/generate.ts` | Randomizador de impurezas a partir de una semilla |
| `src/rares.ts` | Hallazgos especiales: textos, técnica, fases y dónde se esconden |
| `src/combo.ts` | Rachas de extracciones limpias y sus escalones |
| `src/collection.ts` | Frascos y álbum |
| `src/tools.ts` | Herramientas y técnicas (fuerza, tiempo, efecto del exceso) |
| `src/game.ts` | Reglas: diagnóstico, preparación, agarre y daño. Sin DOM ni 3D |
| `src/head.ts` | Relieve de la cabeza, compartido por malla, impurezas y puntero |
| `src/scene/` | Escena 3D: piel, capas (espuma, polvo, crema), tapones, pelo, hallazgos y herramientas |
| `src/overlay.ts` | Medidor de fuerza y diagnóstico |
| `src/synth.ts`, `src/audio.ts` | Sonidos generados y cuándo suena cada uno |
| `src/ui/`, `src/hub.css` | Sala, tienda, colección, cobro y las piezas de la visita (frasco, racha y letrero). Reciben todo calculado: sin reglas del juego |
| `src/contracts.ts` | Tipos que comparten reglas e interfaz |
| `src/storage.ts` | Guardado de la visita en curso y del sonido |
| `src/main.ts` | Entrada, pantallas y bucle |

`/ui-demo.html` abre la sala, la tienda, la colección, el cobro y las piezas de la visita con datos de mentira. Solo existe en desarrollo.

Con `?medir` en la dirección, el juego muestra en pantalla cuánto tarda cada paso y cada vez que la página deja de responder, para diagnosticar equipos que no se tienen a mano. No envía nada.

## Agregar un personaje

1. **La cara.** En `src/character.ts`, crea un `Character` a partir de otro (`{ ...DON_POPI, id: 'ana', ... }`) y agrégalo a `CHARACTERS`. Colores, relieve, párpados, cejas, toalla y cantidades son parte del preset; un tipo de impureza en `[0, 0]` no aparece. Con pocas impurezas de un tipo, sube su separación en `gaps`.
2. **El cliente.** Suma su id a `ClientId` en `src/contracts.ts` y agrégalo a `CLIENTS` en `src/clients.ts` con textos y pago. El orden de la lista es el de la sala.
3. **Los tests.** Agrega sus tipos y total a `PLAN` en `tests/generate.test.ts`.

El retrato, la lista de impurezas, la bandeja y las herramientas que le faltan al jugador salen solos de ahí. `comesLast` deja a un cliente para el final: pide haber atendido antes a todos los que no lo tienen.

Los hallazgos salen solos de los tipos que tenga el personaje. Para que siempre traiga la misma cantidad, agrégalo a `FIXED_AMOUNT` en `src/rares.ts`.

Si cambias el generador o las cantidades de un personaje que ya existe, sube `GENERATOR_VERSION` para descartar visitas viejas incompatibles.
