// Mission definitions. Positions are fractions of the theatre's near-area bounds:
// fx: 0 = west edge ... 1 = east edge ; fz: 0 = south edge ... 1 = north edge.
// Scenario names and titles are taken from the original LHX scenario table (LHX2/scenario.bin, LHX3/*.S).

export const THEATRES = {
  guadalajara: { id: 'guadalajara', label: 'ESPAÑA', region: 'GUADALAJARA · Alcarria y Sierra Norte', map: 'assets/theatre/guadalajara_map.jpg', terrain: 'assets/theatre/guadalajara_terrain.json', tex: 'assets/theatre/guadalajara.jpg' },
  gulf:   { id: 'gulf',   label: 'GULF',   region: 'LIBIA · Nafusa',        map: 'assets/theatre/gulf_map.jpg',   terrain: 'assets/theatre/gulf_terrain.json',   tex: 'assets/theatre/gulf.jpg' },
  asia:   { id: 'asia',   label: 'ASIA',   region: 'VIETNAM · Dong Ha',     map: 'assets/theatre/asia_map.jpg',   terrain: 'assets/theatre/asia_terrain.json',   tex: 'assets/theatre/asia.jpg' },
  europe: { id: 'europe', label: 'EUROPE', region: 'RDA · Altmark',         map: 'assets/theatre/europe_map.jpg', terrain: 'assets/theatre/europe_terrain.json', tex: 'assets/theatre/europe.jpg' },
};
export const THEATRE_ORDER = ['guadalajara', 'gulf', 'asia', 'europe'];

export const MISSIONS = [
  // ------------------------------------------------------------------ SPAIN · demo
  {
    id: 'demo', theatre: 'guadalajara', scenario: 'DEMO.S', title: 'DEMO · GUADALAJARA', codename: 'ALCARRIA',
    date: 'HOY', location: 'Guadalajara, España · 72 × 72 km reales',
    summary: 'Misión de demostración sobre la topografía real de Guadalajara: valle del Henares, Alcarria y las sierras del norte.',
    briefing:
`BRIEFING OFFICER: BRENT "BUZZBOY" IVERSON
CODENAME: ALCARRIA (DEMO)

Misión de demostración sobre la topografía REAL de Guadalajara (España). El relieve y la imagen de satélite son datos reales (SRTM + Sentinel-2), a escala real: la ciudad queda al sureste de la base, en el valle del Henares; al norte y al noroeste se levantan las sierras (Sierra de la Cabrera, Sierra Norte).

PISTA: pulsa 5 para despegar y 3 para mantener el hover. Vuela hacia el norte para ver las montañas; F3 abre el mapa táctico y F5 la vista exterior. Prueba la página CAM del MFD central: al seleccionar un blanco lo verás ampliado en 3D.

En el campo hay 4 blancos de práctica: dos carros, un blindado y un camión. Destrúyelos con cañón, cohetes o Hellfire. Un ZSU-23 opcional vigila el este.

OJO: junto a la base hay un M113 y un M1 aliados. No les dispares.`,
    spawn: { fx: .60, fz: .30, heading: 340 },
    units: [
      { kind: 't72', fx: .535, fz: .475, tag: 'drill', heading: 250 },
      { kind: 'bmp2', fx: .665, fz: .500, tag: 'drill', heading: 200 },
      { kind: 'truck', fx: .455, fz: .395, tag: 'drill', heading: 290 },
      { kind: 't72', fx: .700, fz: .430, tag: 'drill', heading: 220 },
      { kind: 'zsu23', fx: .730, fz: .410, tag: 'aaa', heading: 200 },
      { kind: 'm113', fx: .617, fz: .305, heading: 90 },
      { kind: 'm1', fx: .583, fz: .313, heading: 90 },
      { kind: 'crate', fx: .602, fz: .292 },
      { kind: 'tree', fx: .615, fz: .332 }, { kind: 'tree', fx: .586, fz: .341 }, { kind: 'tree', fx: .633, fz: .362 },
      { kind: 'tree', fx: .545, fz: .425 }, { kind: 'tree', fx: .662, fz: .418 }, { kind: 'tree', fx: .506, fz: .372 },
    ],
    objectives: [
      { type: 'destroy', tag: 'drill', label: 'Destruir los 4 blancos de práctica', primary: true },
      { type: 'destroy', tag: 'aaa', label: 'Silenciar el ZSU-23 (opcional)', primary: false, bonus: 80 },
    ],
    startMsg: 'DEMO · GUADALAJARA: pulsa 5 para despegar. Las sierras están al norte.',
    success: '¡Buen vuelo sobre Guadalajara! Blancos de práctica destruidos.',
  },
  // ------------------------------------------------------------------ GULF
  {
    id: 'free', theatre: 'gulf', scenario: 'FREE.S', title: 'FREE FLIGHT', codename: 'DESERT WARM-UP',
    date: '12 ENE 1990', location: 'Llanura de Nafusa, Libia',
    summary: 'Vuelo de instrucción. Despega, prueba el cañón y los cohetes contra blancos fijos.',
    briefing:
`BRIEFING OFFICER: BRENT "BUZZBOY" IVERSON
CODENAME: DESERT WARM-UP

Bienvenido al LHX, teniente. Hoy toca calentar motores en la llanura de Nafusa, al norte de la base.

PISTA: pulsa 5 para colectivo máximo y despegar; en el aire vuelve a 3 (50%) para mantener el hover. Flechas = cyclic, Q/E = rudder.

ARMAS: [ y ] cambian de arma, ESPACIO dispara, ENTER selecciona objetivo.

En el sector noreste hay cuatro blancos de práctica: dos carros, un camión y un ZSU. Destrúyelos.

CUIDADO: al oeste de la base hay un M113 y un M1 Abrams aliados. NO dispares contra ellos.`,
    spawn: { fx: .45, fz: .75, heading: 35 },
    units: [
      { kind: 't72', fx: .555, fz: .700, tag: 'drill', heading: 200 },
      { kind: 't72', fx: .585, fz: .675, tag: 'drill', heading: 160 },
      { kind: 'truck', fx: .520, fz: .660, tag: 'drill', heading: 250 },
      { kind: 'zsu23', fx: .545, fz: .640, tag: 'drill', heading: 180 },
      { kind: 'm113', fx: .485, fz: .720, heading: 90 },
      { kind: 'm1', fx: .505, fz: .770, heading: 90 },
      { kind: 'palm', fx: .446, fz: .756 }, { kind: 'palm', fx: .457, fz: .742 }, { kind: 'palm', fx: .470, fz: .760 },
      { kind: 'house', fx: .478, fz: .755, heading: 20 }, { kind: 'crate', fx: .445, fz: .740 },
    ],
    objectives: [
      { type: 'destroy', tag: 'drill', label: 'Destruir los 4 blancos de práctica', primary: true },
    ],
    startMsg: 'FREE FLIGHT: pulsa 5 para despegar. 3 = hover.',
    success: 'Blancos de práctica destruidos. ¡Listo para el combate!',
  },
  {
    id: 'alpha', theatre: 'gulf', scenario: 'STRIKEA.S', title: 'ALPHA STRIKE', codename: 'INGEST AFTER READING',
    date: '17 ENE 1990', location: 'Complejo de defensa aérea de Al Jawsh',
    summary: 'Destruye la red de defensa aérea enemiga: dos baterías SA-6 y su radar de alerta temprana.',
    briefing:
`TOP SECRET - INGEST AFTER READING
CODENAME: INGEST AFTER READING

TAC reports that the enemy has massed an air-defence complex 3 km al este de nuestra base: dos baterías SA-6 "Gainful" protegidas por artillería antiaérea ZSU-23 y un radar de alerta temprana.

MISIÓN: destruir las DOS baterías SA-6 y el radar. ZSU, carros y blindados son objetivos secundarios.

INTEL: los SA-6 lanzan misiles guiados por radar. Si te enganchan, suelta CHAFF (C) o baja entre las colinas para romper el enganche. El jammer radar (R) reduce su alcance.

OJO: un destacamento mecanizado aliado (M113 y M1) avanza por el sur del sector. No lo ataques.`,
    spawn: { fx: .45, fz: .75, heading: 25 },
    units: [
      { kind: 'sa6', fx: .600, fz: .560, tag: 'sam', heading: 200 },
      { kind: 'sa6', fx: .662, fz: .600, tag: 'sam', heading: 210 },
      { kind: 'radar', fx: .630, fz: .580, tag: 'radar', heading: 180 },
      { kind: 'zsu23', fx: .565, fz: .590, tag: 'aaa', heading: 180 },
      { kind: 'zsu23', fx: .675, fz: .548, tag: 'aaa', heading: 250 },
      { kind: 't72', fx: .620, fz: .535, tag: 'armor', heading: 190 },
      { kind: 't72', fx: .640, fz: .620, tag: 'armor', heading: 220 },
      { kind: 'btr70', fx: .585, fz: .615, tag: 'armor', heading: 200 },
      { kind: 'tent', fx: .612, fz: .552 }, { kind: 'tent', fx: .606, fz: .612 },
      { kind: 'tower', fx: .648, fz: .565 }, { kind: 'house', fx: .672, fz: .632, heading: 40 },
      { kind: 'm113', fx: .500, fz: .680, heading: 40 },
      { kind: 'm113', fx: .515, fz: .670, heading: 40 },
      { kind: 'm1', fx: .530, fz: .660, heading: 40 },
    ],
    objectives: [
      { type: 'destroy', tag: 'sam', label: 'Destruir las 2 baterías SA-6', primary: true },
      { type: 'destroy', tag: 'radar', label: 'Destruir el radar de alerta temprana', primary: true },
      { type: 'destroy', tag: 'aaa', label: 'Neutralizar la AAA (opcional)', primary: false, bonus: 150 },
      { type: 'destroy', tag: 'armor', label: 'Destruir los blindados (opcional)', primary: false, bonus: 150 },
    ],
    startMsg: 'ALPHA STRIKE: objetivos al noreste. Usa los MFD para localizar los SA-6.',
    success: 'La red de defensa aérea ha quedado ciega. Buen trabajo, teniente.',
  },

  // ------------------------------------------------------------------ ASIA
  {
    id: 'dustoff', theatre: 'asia', scenario: 'PILOT.S', title: 'DUSTOFF', codename: 'REINDEER FLOTILLA',
    date: '04 MAR 1968', location: 'Valle de Dong Ha, Vietnam',
    summary: 'Un piloto derribado espera en la jungla. Recógelo en el punto de impacto y tráelo de vuelta a la base.',
    briefing:
`CODENAME: REINDEER FLOTILLA
EYES ONLY

Un piloto de la Armada ha sido derribado sobre la selva, al noroeste de Dong Ha. Está vivo y transmite por radio.

MISIÓN: vuela hasta el punto de derribo, mantente a menos de 30 m del suelo y casi parado sobre el lugar hasta que suba a bordo. Después regresa a la base y aterriza (o quédate en hover a ras de suelo) hasta confirmar la extracción.

INTEL: hay un ZSU-23 y varios blindados enemigos patrullando la zona del derribo. Un Mi-24 Hind ha despegado hacia el valle: no te quedes quieto.

El helicóptero UH-60 aparcado en la base es aliado.`,
    spawn: { fx: .52, fz: .62, heading: 300 },
    pickup: { fx: .418, fz: .548, radius: 170 },
    units: [
      { kind: 'uh60', fx: .532, fz: .606, heading: 120, onGround: true, tag: 'base' },
      { kind: 'zsu23', fx: .388, fz: .520, tag: 'aaa', heading: 60 },
      { kind: 'btr70', fx: .445, fz: .535, behavior: 'patrol', route: [[.445, .535], [.415, .525], [.405, .560], [.44, .565]], heading: 300 },
      { kind: 'bmp2', fx: .400, fz: .580, heading: 40 },
      { kind: 'man', fx: .412, fz: .545 }, { kind: 'man', fx: .424, fz: .556 }, { kind: 'man', fx: .428, fz: .540 },
      { kind: 'hind', fx: .500, fz: .740, behavior: 'air', delay: 24, prefer: 'player' },
      { kind: 'tent', fx: .425, fz: .552 }, { kind: 'palm', fx: .408, fz: .552 }, { kind: 'palm', fx: .432, fz: .545 },
      { kind: 'house', fx: .540, fz: .628, heading: 10, side: 'neutral' }, { kind: 'palm', fx: .512, fz: .632 },
    ],
    objectives: [
      { type: 'pickup', label: 'Recoger al piloto en el punto de derribo', primary: true },
      { type: 'extract', label: 'Regresar a la base y aterrizar con el piloto', primary: true },
      { type: 'destroy', tag: 'aaa', label: 'Silenciar la AAA cercana al derribo (opcional)', primary: false, bonus: 100 },
    ],
    startMsg: 'DUSTOFF: sigue el marcador amarillo hasta el punto de derribo.',
    success: 'THE PILOT IS NOW ON BOARD... y de vuelta en casa. Misión cumplida.',
  },
  {
    id: 'convoy', theatre: 'asia', scenario: 'CONVOY.S', title: 'TRUCK CONVOY', codename: 'ROAD 9',
    date: '11 MAR 1968', location: 'Carretera 9, Vietnam',
    summary: 'Un convoy de suministros avanza por la carretera. Destruye la fuerza blindada enemiga antes de que lo aplaste.',
    briefing:
`CODENAME: ROAD 9
EYES ONLY

Un convoy de la 1.ª División de Caballería (cuatro camiones, dos M113 y un M1) sube por la carretera 9. Una fuerza blindada enemiga —carros, BMP y un Mi-24— se dirige hacia él desde el norte.

MISIÓN: destruir todos los carros y BMP enemigos. El convoy debe conservar al menos TRES vehículos; si caen tres o más, la misión fracasa.

INTEL: los carros abren fuego contra los camiones en cuanto estén a tiro (unos 4.000 pies). Los M1 y M113 del convoy se defenderán solos, pero no aguantarán mucho. Los cohetes y el Hellfire son ideales contra blindaje; el cañón apenas araña el blindaje frontal.

Los blancos de la columna aliada son verdes: identifícalos antes de disparar.`,
    spawn: { fx: .62, fz: .42, heading: 310 },
    units: [
      { kind: 'ftruck', fx: .580, fz: .405, heading: 45, behavior: 'convoy', route: [[.580, .405], [.600, .420], [.630, .440], [.660, .455], [.690, .480]], tag: 'convoy' },
      { kind: 'ftruck', fx: .576, fz: .399, heading: 45, behavior: 'convoy', delay: 2.5, route: [[.576, .399], [.600, .420], [.630, .440], [.660, .455], [.690, .480]], tag: 'convoy' },
      { kind: 'm113', fx: .583, fz: .398, heading: 45, behavior: 'convoy', delay: 5.0, route: [[.583, .398], [.600, .420], [.630, .440], [.660, .455], [.690, .480]], tag: 'convoy' },
      { kind: 'm113', fx: .572, fz: .394, heading: 45, behavior: 'convoy', delay: 7.5, route: [[.572, .394], [.600, .420], [.630, .440], [.660, .455], [.690, .480]], tag: 'convoy' },
      { kind: 'm1', fx: .578, fz: .391, heading: 45, behavior: 'convoy', delay: 10, route: [[.578, .391], [.600, .420], [.630, .440], [.660, .455], [.690, .480]], tag: 'convoy' },
      { kind: 't72', fx: .615, fz: .455, heading: 220, behavior: 'hunt', tag: 'armor' },
      { kind: 't72', fx: .640, fz: .470, heading: 220, behavior: 'hunt', tag: 'armor' },
      { kind: 't55', fx: .665, fz: .490, heading: 230, behavior: 'hunt', tag: 'armor' },
      { kind: 'bmp2', fx: .600, fz: .440, heading: 220, behavior: 'hunt', tag: 'armor' },
      { kind: 'bmp2', fx: .685, fz: .460, heading: 240, behavior: 'hunt', tag: 'armor' },
      { kind: 'hind', fx: .610, fz: .530, behavior: 'air', delay: 15, prefer: 'convoy', tag: 'helo' },
      { kind: 'palm', fx: .560, fz: .400 }, { kind: 'palm', fx: .600, fz: .435 }, { kind: 'palm', fx: .645, fz: .452 },
      { kind: 'house', fx: .595, fz: .425, heading: 30 }, { kind: 'house', fx: .672, fz: .495, heading: 300 },
      { kind: 'tent', fx: .622, fz: .452 }, { kind: 'tent', fx: .648, fz: .478 },
    ],
    objectives: [
      { type: 'destroy', tag: 'armor', label: 'Destruir los 5 vehículos blindados enemigos', primary: true },
      { type: 'protect', tag: 'convoy', min: 3, label: 'Conservar al menos 3 vehículos del convoy', primary: true },
    ],
    startMsg: 'TRUCK CONVOY: blindados enemigos al norte del convoy. ¡A por ellos!',
    success: 'La carretera 9 sigue abierta. El convoy llegará sano y salvo.',
  },

  // ------------------------------------------------------------------ EUROPE
  {
    id: 'palace', theatre: 'europe', scenario: 'PALACE.S', title: 'PALACE', codename: 'WOLFSBURG',
    date: '22 JUN 1989', location: 'Complejo de mando de la RDA, Altmark',
    summary: 'Golpe de mano contra el búnker de mando enemigo y su red de radares, al este de la frontera.',
    briefing:
`CODENAME: WOLFSBURG
EYES ONLY

La inteligencia ha localizado el puesto de mando de campaña enemigo al noreste de nuestra posición: un búnker reforzado enterrado bajo una colina, protegido por dos radares móviles, dos baterías SA-8 y cañones antiaéreos de 57 mm.

MISIÓN: destruir el BÚNKER DE MANDO y los DOS RADARES. Los SA-8 y la AAA son objetivos secundarios.

INTEL: el búnker es muy duro: el cañón no le hará nada. Usa HELLFIRE o cohetes en ráfaga. Los SA-8 enganchan rápido (2 s) y sus misiles son ágiles: chaff, jammer (R) y las colinas son tus amigos. Un Mi-24 Havoc patrulla la zona norte.

En Alemania del Este el terreno es llano: no esperes cobertura.`,
    spawn: { fx: .42, fz: .28, heading: 45 },
    units: [
      { kind: 'bunker', fx: .645, fz: .680, tag: 'palace', heading: 0 },
      { kind: 'radar', fx: .630, fz: .655, tag: 'radar', heading: 200 },
      { kind: 'radar', fx: .665, fz: .705, tag: 'radar', heading: 220 },
      { kind: 'sa8', fx: .605, fz: .640, tag: 'sam', heading: 210 },
      { kind: 'sa8', fx: .685, fz: .700, tag: 'sam', heading: 230 },
      { kind: 'zsu57', fx: .625, fz: .700, tag: 'aaa', heading: 200 },
      { kind: 'zsu57', fx: .670, fz: .645, tag: 'aaa', heading: 220 },
      { kind: 'havoc', fx: .470, fz: .430, behavior: 'air', delay: 26, prefer: 'player', tag: 'helo' },
      { kind: 'house', fx: .610, fz: .672, heading: 0 }, { kind: 'house', fx: .655, fz: .658, heading: 90 },
      { kind: 'house', fx: .675, fz: .682, heading: 180 }, { kind: 'house', fx: .632, fz: .695, heading: 270 },
      { kind: 'tower', fx: .650, fz: .700 },
      { kind: 'tree', fx: .590, fz: .690 }, { kind: 'tree', fx: .700, fz: .660 }, { kind: 'tree', fx: .640, fz: .620 },
      { kind: 'crate', fx: .420, fz: .290 },
    ],
    objectives: [
      { type: 'destroy', tag: 'palace', label: 'Destruir el búnker de mando', primary: true },
      { type: 'destroy', tag: 'radar', label: 'Destruir los 2 radares móviles', primary: true },
      { type: 'destroy', tag: 'sam', label: 'Destruir las 2 baterías SA-8 (opcional)', primary: false, bonus: 200 },
      { type: 'destroy', tag: 'aaa', label: 'Neutralizar la AAA de 57 mm (opcional)', primary: false, bonus: 100 },
    ],
    startMsg: 'PALACE: el búnker y los radares están al noreste. Guarda los Hellfire para el búnker.',
    success: 'El mando enemigo está en silencio. Operación WOLFSBURG completada.',
  },
  {
    id: 'intercept', theatre: 'europe', scenario: 'INTERCEP.S', title: 'AERIAL INTERCEPT', codename: 'FULCRUM SCREEN',
    date: '24 JUN 1989', location: 'Base avanzada de Altmark, RDA',
    summary: 'Cuatro MiG-27 se dirigen a bombardear la base. Intercéptalos antes de que la dejen en ruinas.',
    briefing:
`CODENAME: FULCRUM SCREEN
EYES ONLY

¡ALERTA ROJA! Cuatro MiG-27 enemigos han despegado y ponen rumbo a nuestra base avanzada. Van armados con cohetes y cañones. Si un MiG permanece más de 5 segundos sobrevolando la base, la destruirá.

MISIÓN: derribar los CUATRO MiG-27.

INTEL: usa STINGER (AAM) o SIDEWINDER en cuanto los tengas de frente; el cañón y los cohetes también sirven. Un Mi-24 Hind llega de escolta unos segundos después: objetivo opcional.

Pulsa V con el OSPREY para volar en modo avión y perseguirlos a gran velocidad.

En la base hay un UH-60 y dos M1 aliados. No dispares contra ellos.`,
    spawn: { fx: .40, fz: .35, heading: 45 },
    baseAttackLimit: 5,
    units: [
      { kind: 'uh60', fx: .415, fz: .345, heading: 90, onGround: true, tag: 'base' },
      { kind: 'm1', fx: .430, fz: .338, heading: 60 },
      { kind: 'm1', fx: .420, fz: .362, heading: 60 },
      { kind: 'mig27', fx: .600, fz: .580, heading: 225, behavior: 'airbase', tag: 'mig', delay: 0 },
      { kind: 'mig27', fx: .630, fz: .600, heading: 225, behavior: 'airbase', tag: 'mig', delay: 10 },
      { kind: 'mig27', fx: .580, fz: .610, heading: 225, behavior: 'airbase', tag: 'mig', delay: 22 },
      { kind: 'mig27', fx: .640, fz: .630, heading: 225, behavior: 'airbase', tag: 'mig', delay: 34 },
      { kind: 'hind', fx: .560, fz: .560, behavior: 'air', delay: 30, prefer: 'player', tag: 'helo' },
      { kind: 'house', fx: .432, fz: .352, heading: 20, side: 'neutral' },
      { kind: 'tent', fx: .438, fz: .342, side: 'neutral' }, { kind: 'tent', fx: .427, fz: .347, side: 'neutral' },
      { kind: 'tower', fx: .445, fz: .355, side: 'neutral' },
    ],
    objectives: [
      { type: 'destroy', tag: 'mig', label: 'Derribar los 4 MiG-27', primary: true },
      { type: 'destroy', tag: 'helo', label: 'Derribar el Hind de escolta (opcional)', primary: false, bonus: 150 },
    ],
    startMsg: 'AERIAL INTERCEPT: 4 MiG-27 al noreste, rumbo a la base. ¡Usa los AAM!',
    success: 'El cielo está limpio. La base avanzada sigue en pie.',
  },
];

export const MISSION_BY_ID = Object.fromEntries(MISSIONS.map(m => [m.id, m]));

// Fixed unit placement offsets for goal detection / display helpers
export function isEnemyKind(kind) {
  return !['m1', 'm2', 'm113', 'ftruck', 'uh60', 'fman'].includes(kind);
}
