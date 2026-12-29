# Etapa 2: hallazgos, frasco y combos

Que cada cara sorprenda y que lo que se saca se quede con el jugador. La etapa 1 (docs/plan-etapa-1.md) sigue vigente, con sus decisiones.

## Hallazgos especiales

Impurezas fuera de lo común, escondidas entre las demás. Se limpian con las mismas herramientas que su tipo, pero duran más y se sienten como un premio.

| id | Nombre | Tipo base | Qué la hace especial |
| --- | --- | --- | --- |
| `giant` | El Titán | punto negro | Enorme; el tapón sale larguísimo y en tramos, con una pausa entre cada uno |
| `endless` | La Interminable | pelo encarnado | Sigue y sigue saliendo, enrollado sobre sí mismo |
| `volcano` | El Volcán | espinilla | Tres erupciones: hay que apretar tres veces, cada una con otra fuerza |
| `fossil` | El Fósil | lagaña | Dura como piedra: se desgasta por capas |
| `antenna` | La Antena | pelo de entrecejo, nariz u oreja | Un solo pelo absurdamente largo |

- Cada visita trae 1 seguro, un segundo el 35% de las veces, y Don Popi trae 3. Solo de tipos que ese cliente tiene, sin repetir id mientras se pueda.
- Una de cada 12 es dorada.
- Se ven distintas al mirar de cerca, pero nada las anuncia: encontrarlas es parte de la gracia. Al sacarla, celebración breve.
- Cuentan como una impureza más de su tipo: hay que sacarlas para terminar.
- Pagan 10 monedas; las doradas, 40.
- Deben poder terminarse siempre con las herramientas que ese cliente ya exige.

## Frasco y álbum

- Todo lo que se saca cae al frasco: puntos negros, espinillas, encarnados, pelos, lagañas, polvo y suciedad de ojos. La piel seca no.
- El primer frasco se llena con 300; cada uno siguiente con 50% más (redondeado a decenas), hasta un máximo de 3000. Los llenos quedan en una repisa.
- El álbum tiene los cinco hallazgos, con cantidad, doradas y récord de tamaño.
- Se guarda al cobrar la visita, junto con las monedas y el recibo: una visita suma una sola vez.

## Combos

- Suben con cada extracción limpia: dedos, extractor, aspirador, pinzas, y la tira cuenta como una sola. Los vecinos que salen juntos cuentan cada uno.
- Los corta irritar la piel o cortar un pelo. **El tiempo nunca los corta**, ni cambiar de herramienta, ni salir a la sala: el juego es para relajarse.
- Escalones al llegar a 5, 12, 25, 45 y 70. La mejor racha de la visita da una propina extra del 5% de `pay` por escalón (máximo 25%).
- Se oye: cada extracción limpia suma una nota de madera muy suave que va subiendo por una escala, sin tapar los pops. El tono del pop sigue dependiendo del tamaño.

## Decisiones de la integración

- Una visita de antes de esta etapa sigue sin hallazgos, pero sí puede ganar racha desde que se continúa.
- Los hallazgos dejan libre alrededor el tamaño con que se dibujan, hinchazón incluida. Don Popi está tan lleno que a veces no hay un hueco así: el borde de la hinchazón puede rozar un pelo de la barba o, con menos frecuencia, otra impureza, por unas 2 unidades como mucho. No impide sacar nada.
- Se pueden agarrar tocando cualquier parte, no solo el centro.
- El Fósil va pegado a la comisura, sobre la piel: encima del ojo quedaba flotando.
- Una tira a medio despegar cuenta para la racha si ya sacó algo, aunque se salga a la sala o se recargue.
- El Fósil pide la mitad de roce que al principio: con la cara ampliada se hacía eterno. Nunca baja de 5,6 segundos.
- El frasco de la visita muestra lo guardado más lo que se va sacando. Solo se guarda al cobrar.
- Si lo último que sale es un hallazgo, el cobro se guarda en el acto y la despedida espera a que termine su celebración. Presionar la cierra.
- Las imágenes del álbum se dibujan de a una, la primera vez que se ven, y se conservan mientras la página siga abierta.

## Frentes

| Frente | Dueño de | No toca |
| --- | --- | --- |
| A. Reglas | `src/generate.ts`, `src/rares.ts`, `src/combo.ts`, `src/collection.ts`, `src/game.ts`, `src/economy.ts`, `src/profile.ts`, `src/storage.ts`, `src/career.ts`, `src/strip.ts` y sus tests | escena, `src/ui`, `main.ts`, audio |
| B. Escena | `src/scene/*` y sus tests | reglas, interfaz |
| C. Interfaz y sonido | `src/ui/*`, `src/hub.css`, `ui-demo.html`, `src/synth.ts`, `src/audio.ts` y sus tests | `main.ts`, `index.html`, `style.css`, reglas, escena |
| D. Integración (después) | el resto | |

`src/contracts.ts` y `src/types.ts` son de todos y no se cambian sin avisar al coordinador. Los cuatro frentes ya están integrados.

## No se puede romper

- Una visita guardada con la versión anterior se puede continuar y cobrar igual que antes, sin hallazgos. Un perfil anterior se conserva entero y empieza con la colección vacía.
- Para una semilla dada, las impurezas normales salen exactamente iguales que hoy. No se sube `GENERATOR_VERSION`.
- Cada visita paga y suma a la colección una sola vez.
- Todo lo de "Lo ya decidido con el usuario" del plan de la etapa 1.
