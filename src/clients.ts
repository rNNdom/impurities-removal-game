import type { Client, ClientId } from './contracts';

/** Easiest first. */
export const CLIENTS: Client[] = [
  {
    id: 'nico',
    characterId: 'nico',
    name: 'Nico',
    title: 'Adolescente enamorado',
    story: 'Hoy tiene su primera cita. Ensayó el saludo doce veces y en todas se tropezó.',
    request: 'Que me vea a los ojos y no a la frente, por favor.',
    pay: 60,
    thanks: {
      1: 'Bueno… le diré que me atacó un gato. Un gato muy detallista.',
      2: '¡Quedé bien! Si no me sudan las manos, esto sale.',
      3: '¡Wow! ¿Ese soy yo? ¡Hasta mi mamá me va a pedir una foto!',
    },
  },
  {
    id: 'marta',
    characterId: 'marta',
    name: 'Marta',
    title: 'Camionera',
    story: 'Vuelve de una semana de ruta con las ventanas abiertas. Trae polvo de cuatro provincias.',
    request: 'Quítame la carretera de la cara, que en casa no me reconoce ni el perro.',
    pay: 80,
    thanks: {
      1: 'He pasado por baches más suaves que tus manos, corazón.',
      2: 'Mucho mejor. Ya casi no parezco parte del camión.',
      3: '¡Impecable! Me dejaste más brillante que el parachoques.',
    },
  },
  {
    id: 'anselmo',
    characterId: 'anselmo',
    name: 'Don Anselmo',
    title: 'Abuelo primerizo',
    story: 'Mañana conoce a su nieta. Lleva veinte años diciendo que esos pelos abrigan.',
    request: 'Despéjame las orejas, que quiero oír su primera risa.',
    pay: 130,
    thanks: {
      1: 'Ay, criatura. En el cuartel me afeitaban con más cariño.',
      2: 'Muy bien. Ya oigo hasta lo que no me conviene.',
      3: '¡Qué maravilla! La niña va a creer que soy el hermano mayor.',
    },
  },
  {
    id: 'tomas',
    characterId: 'tomas',
    name: 'Tomás',
    title: 'Novio a contrarreloj',
    story: 'Se casa en una hora. El traje está listo; la cara sigue en la despedida de soltero.',
    request: 'Déjame como en la invitación. Y rápido, que ya suena el órgano.',
    pay: 150,
    thanks: {
      1: 'Menos mal que el velo lo lleva ella… ¿Tendrán otro?',
      2: '¡Listo para el sí! Para las fotos, mejor mi lado bueno.',
      3: '¡Perfecto! Si ella dice que no, por la cara no será.',
    },
  },
  {
    id: 'don-popi',
    characterId: 'don-popi',
    name: 'Don Popi',
    title: 'Caso extremo',
    comesLast: true,
    story: 'Su última limpieza facial fue un chaparrón. Dice que la mugre también tiene recuerdos.',
    request: 'Hazme de todo. Y si encuentras unas llaves, son mías.',
    pay: 450,
    thanks: {
      1: 'Me arde hasta el apellido. Pero ¡qué fresquito entra el aire!',
      2: '¡Mira tú, tenía cara debajo! Y no está nada mal.',
      3: '¡Una obra de arte! Voy a salir a que me dé el sol por primera vez.',
    },
  },
];

export const clientById = (id: ClientId): Client => CLIENTS.find((c) => c.id === id)!;
