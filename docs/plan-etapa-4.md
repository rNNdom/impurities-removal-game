# Etapa 4: el local y los clientes de muy lejos

Alcance de esta parte: decoración del local y clientes nuevos. Quedan fuera las otras zonas del cuerpo.

## Decoración

- Cuatro sitios: pared, algo colgado en la pared, rincón y luz. En cada uno va una sola pieza a la vez.
- Lo comprado se pone solo y queda para siempre: se quita y se vuelve a poner gratis. La pared solo se cambia por otra.
- Se ve detrás del cliente durante la visita, en la foto de la sección «Local» y, la pared, también en el fondo de la sala.
- Se guarda en `profile.decor`. Los perfiles anteriores empiezan con el azulejo de siempre.
- Las reglas están en `src/decor.ts` y los modelos en `src/scene/decor.ts`.

## Clientes de muy lejos

Cada uno llega al **comprar** la pieza que lo atrae (`lure`), aunque luego se quite. Hasta entonces solo se ve una silueta y un rumor.

| Cliente | Qué es | Lo atrae | Precio | Paga | Impurezas |
| --- | --- | --- | --- | --- | --- |
| Zib | Alienígena | Letrero de neón | 250 | 120 | ~245 |
| Hugus | Señor muy raro | Helechos | 300 | 110 | ~200 |
| Vladimico | Vampiro | Candelabro | 450 | 140 | ~275 |
| Brontes | Cíclope | Espejo gigante | 600 | 180 | ~425 |
| Triz | Mutante | Lámpara de lava | 900 | 280 | ~460 |

No cuentan para que venga Don Popi. Sus caras quedan fijadas por semilla en `tests/fixtures/stage-4.json`, igual que las demás.

## Ritmo de la economía

Comprar todo cuesta 7170 monedas. Con los pagos actuales, una simulación que deja para el final las mejoras que dependen de otra (las del aspirador después de la doble boquilla) conoce a los diez clientes hacia la visita 33 y lo compra todo hacia la 46 (al principio, 14 y 17); en horas son unas 3 y 4, con un tiempo por impureza **estimado**, no medido con jugadores. Los clientes de muy lejos pagan por minuto parecido a los del barrio. `tests/economy.test.ts` vigila el ritmo en visitas: si cambias pagos, precios o cantidades, avisará si se desboca.

## Zib: cara esculpida y bolsa

- Su cara no es un relieve: es una escultura (`src/scene/sculpt/zib.glsl`, diseño de Gemini 4 Neon) que se convierte en malla en el dispositivo, sin archivos de modelo. Al modelarla se mide su profundidad vista de frente (`src/depth.ts`), y en ella se apoyan herramientas e impurezas.
- La bolsa de la mejilla se abre con los **dedos** (se cierra al soltar) o con una **tenaza** por labio (se queda abierta hasta quitarla con los dedos). Dentro hay 11 bultos de sebo blando, que se limpian frotando con la **gasa** (se ensucia rápido), y 5 piedras endurecidas, como tonsilolitos, que solo salen tirando con las **pinzas**. Estirar demasiado cuenta como daño.
- Las tenazas son el «Kit de pliegues» (120), imprescindible para atenderlo. Cada pliegue tiene sus dos tenazas.
- El interior de la bolsa es oliva y ocre, nunca rojo: rojo parecía una herida abierta.
- Sus espinillas, como las de Brontes, son más asquerosas: se dibujan más grandes, abultadas, con costra y más inflamadas (`nastyPimples`).
- Reglas en `src/pouch.ts`; la misma deformación corre en la tarjeta gráfica (`src/scene/sculpt/fold.ts`): si cambia una, cambia la otra.
- La bolsa siempre empieza cerrada al sentarse; lo ya limpio sí se guarda.

## Vladimico: la peluca

- También es una escultura (`src/scene/sculpt/vlado.glsl`). El lado derecho de la peluca es una tapa con bisagra: se levanta con los dedos (cae al soltar) o se deja abierta con la tenaza.
- Al abrirla se estiran y se rompen hilos de grasa. Debajo hay sebo, piedras y una peineta de plata. El monóculo se desencaja con las pinzas. Peineta y monóculo son suyos: no van al frasco.
- Reglas en `src/lid.ts`. La bolsa y la peluca comparten contrato (`src/hideout.ts`) y vista (`src/scene/hideout-view.ts`): el siguiente escondite solo tiene que decir dónde está su espacio y cómo se mueve.

## Brontes: entre las papadas

- Escultura en `src/scene/sculpt/brontes.glsl`. Es el mismo tipo de pliegue que la bolsa de Zib, con otra forma: cada uno es un `Fold` de `src/pouch.ts`, y la tarjeta gráfica recibe sus medidas (hasta tres pliegues por cara, `FOLDS` en `src/scene/sculpt/fold.ts`).
- Tiene dos pliegues que se abren: entre las papadas (`CHINS`) y entre los rollos de encima del ojo (`BROW`). `Pouches` los trabaja como un solo escondite: cada uno con sus labios y sus dos tenazas.
- Entre las papadas hay 12 bultos de sebo, 5 piedras y un cencerro perdido; sobre el ojo, 8 bultos y 3 piedras.
- El cencerro pelea: la fuerza justa sube y baja mientras se tira, y si no se tira bastante se vuelve a hundir. Brontes se queja si se tira de más o se deja hundir.
- En los surcos entre papadas y sobre el ojo le crecen pelos encarnados (`creases`).
- Su cara está en la revisión 1 (`revision`): una visita suya guardada antes de los dos pliegues empieza de nuevo; las de los demás siguen.

## Hugus: esporas y hongos

- Escultura en `src/scene/sculpt/seta.glsl`, sin escondite. Lo que le crece está en `src/growths.ts` (dónde) y `src/scene/growths.ts` (cómo se ve).
- 49 poros con esporas: se pasa el dedo y revientan uno tras otro, a su propio ritmo por rápido que se vaya. Son demasiado fáciles para sumar a la racha.
- 9 hongos: se arrancan con las pinzas, con su raíz.
- **Suavizar los agujeros:** interruptor en su ficha para quien tenga tripofobia. Los cambia por bultitos lisos y se recuerda (`popina:soft-holes`). Su retrato nunca los enseña.

## Triz: la boca de la mejilla

- Escultura en `src/scene/sculpt/triz.glsl`: dos cabezas, seis ojos que parpadean cada uno por su cuenta, cuernos y papadas.
- 10 forúnculos (posiciones en `src/growths.ts`): se vacían con los dedos.
- La boca de la mejilla se abre y se cierra sola (`Maw` en `src/pouch.ts`). Si se cierra con una herramienta dentro, muerde: suelta lo agarrado y corta la racha, pero no cuenta como daño. Con una tenaza en un labio ya no muerde; con una en cada labio se queda abierta del todo.
- Dentro hay 7 bultos de sebo (gasa), 3 piedras y un pato de goma (pinzas).
