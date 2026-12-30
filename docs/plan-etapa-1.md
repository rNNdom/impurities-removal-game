# Etapa 1: clientes, propinas y tienda

Ciclo que se busca: **atender, cobrar, mejorar, atender a alguien más difícil**. Todo local, sin cuentas ni servidor.

## Reglas del juego

- Se parte con Brocha, Gasa, Pinzas y Dedos, y 0 monedas. (Al principio también con Aguja, que abría espinillas y pelos encarnados; ya no existe y desaparece de los perfiles al cargarlos.)
- Cada visita genera una cara nueva. Se puede atender al mismo cliente cuantas veces se quiera.
- Pago: 100% de `pay` con 3 estrellas, 80% con 2 y 50% con 1. Propina extra del 20% de `pay` si la piel no se irritó ni una vez.
- No se atiende a un cliente si falta una herramienta necesaria; la tarjeta dice cuál.
- Nunca se puede quedar atascado: Nico y Marta siempre se completan con el set inicial.
- Don Popi se abre después de completar al menos una visita con cada uno de los otros cuatro, además de tener las herramientas. Su ficha dice a quién falta atender. No aplica a quien ya jugaba antes de la etapa 1 ni a una visita en curso.
- Cada visita se cobra una sola vez, al quedar limpia la cara. Los últimos recibos se guardan junto con las monedas, así que recargar no repite ni pierde el cobro.
- Quien tenga `popina:save` y no `popina:profile` conserva todas las herramientas, con 0 monedas.
- Solo hay una visita en curso. Atender a otro cliente pide confirmar que se pierde el avance.

## Clientes

| id | Quién | Impurezas (total aprox.) | Paga |
| --- | --- | --- | --- |
| `nico` | Nico, adolescente antes de su primera cita | puntos negros, espinillas, polvo (150) | 45 |
| `marta` | Marta, camionera tras una semana de ruta | polvo abundante, ojos, puntos negros, entrecejo (180) | 50 |
| `anselmo` | Don Anselmo, abuelo que va a conocer a su nieta | orejas y nariz muy peludas, entrecejo, piel seca, pocos puntos negros (200) | 65 |
| `tomas` | Tomás, el novio, a una hora de la boda | barba, bigote, entrecejo, encarnados, espinillas (290) | 80 |
| `don-popi` | Don Popi, caso extremo | todo, como hoy (~1000) | 280 |

## Tienda

| Artículo | Entrega | Precio | Requiere |
| --- | --- | --- | --- |
| Recortador | `trimmer` | 70 | |
| Rodillo frío | `roller` | 60 | |
| Crema | `cream` | 90 | |
| Extractor | `extractor`: puntos negros y espinillas | 100 | |
| Kit de afeitado | `foam`, `razor` | 130 | |
| Tira de poros | `strip` | 160 | |
| Aspirador | `vacuum` | 180 | |
| Pinzas firmes | `tweezers-firm`: el pelo ya no se corta por exceso de fuerza | 180 | Pinzas |
| Navaja ancha | `razor-wide`: 50% más ancha y se llena a la mitad de velocidad | 220 | Navaja |
| Tira profunda | `strip-deep`: también saca los profundos | 300 | Tira |
| Doble boquilla | `vacuum-double`: saca también el punto negro más cercano, si hay otro a poca distancia | 320 | Aspirador |
| Boquilla ancha | `vacuum-wide`: el aspirador y sus otras boquillas alcanzan un 60% más lejos | 360 | Doble boquilla |
| Triple boquilla | `vacuum-triple`: saca hasta tres a la vez | 420 | Doble boquilla |
| Aspirador automático | `vacuum-auto`: regula la succión solo, sin minijuego ni daño | 520 | Doble boquilla |

## Quién necesita qué

`dust` brocha; `crust` y `grime` gasa; `beard` y `mustache` espuma y navaja; `brow` pinzas; `nose` y `ear` recortador **o** pinzas; `ingrown` pinzas; `pimple` dedos **o** extractor; `blackhead` dedos, extractor **o** aspirador; `hydration` crema.

## Frentes de trabajo

| Frente | Dueño de | No toca |
| --- | --- | --- |
| A. Economía | `src/economy.ts`, `src/profile.ts`, `src/clients.ts`, `src/game.ts`, `src/strip.ts` y sus tests | escena, interfaz, `character.ts` |
| B. Personajes | `src/character.ts`, `src/generate.ts`, `src/head.ts`, `src/scene/*` y sus tests | reglas, interfaz |
| C. Interfaz | `src/ui/*`, `src/hub.css`, página de demostración | `main.ts`, `style.css`, `index.html`, reglas, escena |
| D. Integración (después) | `src/main.ts`, `index.html`, `src/style.css`, `src/storage.ts`, `src/audio.ts`, README | |

`src/contracts.ts` es de todos y no se cambia sin avisar al coordinador.

## Lo ya decidido con el usuario, que no se puede romper

- La cámara es del jugador: no se mueve sola al sacar una impureza ni al cambiar de herramienta, y no se pierde el zoom.
- No existen barro, esponja ni vapor.
- Sonidos graves y secos ("thocky"), pops satisfactorios, elegir herramienta suena muy leve.
- Dedos color piel. Puntos negros marrones, irregulares y nítidos.
- La partida guardada actual (`popina:save`, Don Popi) debe poder continuarse.
- Todo generado por código: sin modelos, imágenes ni audios externos. Nada de dependencias nuevas.
- Textos en español neutro; código y comentarios en inglés.
