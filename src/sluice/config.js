// Alle getallen van de goudwasgoot op één plek. Eenheden: meters, seconden, m/s, kg/m³.
// Zand en grind tellen in hele "korrels". De getallen onder `tuning` zijn een begin-afstelling.

export const BULK = ['light', 'heavy', 'gravel', 'clay'];
export const PAN_UNITS = 1000; // korrels per pan-inhoud
export const BUCKET_PANS = 6; // pan-inhouden per emmer

export const SLUICE = {
  TICK: 1 / 30, // vaste tijdstap

  // de goot zelf; s loopt van de inloop (0) naar de uitloop (length)
  geometry: {
    length: 0.90, width: 0.22, wall: 0.05,
    inletWidth: 0.34, inletTaper: 0.18, // de inloop is breder en loopt over deze lengte toe
    zones: {
      mat: [0, 0.18], // inloop met ribbelmat
      transition: [0.18, 0.24],
      riffles: [0.24, 0.84], // vangbed
      outlet: [0.84, 0.90],
    },
    riffleCount: 8, riffleSpacing: 0.075, riffleHeight: 0.012,
    cellLength: 0.02, cells: 45, lanes: 3,
  },

  // 1 ribbelmat en 8 vakken achter de riffles
  // samen kleiner dan een proefemmer: bij te weinig water pakt de goot helemaal dicht
  pockets: { count: 9, capacity: 220 },

  // hoeveel van de dag elke stap kost; een ronde van zes pannen kost samen 0,16
  time: { setup: 0.03, bucket: 0.03, feedPerPan: 0.01, cleanup: 0.04 },

  // de tijd op het scherm: hooguit zoveel stappen per beeld, en langer wegblijven (s) wordt niet ingehaald
  runner: { maxSteps: 8, maxCatchUp: 0.25 },

  // tillen: de eerste `carry` seconden hangt de goot nog naast de emmer, en hij deint tot `sway` graden heen en weer.
  // Zonder bijsturen helt hij onderweg één keer flink over: dat kost gemiddeld 7% van het grove goud
  lift: { dt: 0.1, carry: 2, sway: 18, period: 4 },

  // wanneer de goot een aanwijzing geeft
  hints: {
    flowFull: 0.014, // debiet (m³/s) waarbij de watermeter vol staat
    outlet: 0.5, // zo dicht zit de uitloop
    outletButton: 0.2, // vanaf hier is de hoop goed te zien en kun je hem wegscheppen: na één emmer nog niet, na twee wel
    roll: 2.5, // graden scheef
    packing: 0.55, // gemiddelde vulling van de vakken; een goede diepe plek komt aan het eind van een emmer op 0,5
    blowing: 1.05, // beweeglijkheid van stof in het middelste vak; boven 1 raakt het los
    clearing: 5, // zoveel korrels nog onderweg bij het naspoelen
  },

  // grenzen van de opstelling; hoeken in graden
  setup: { rollMax: 6, yawMax: 60, pitchMin: 0, pitchMax: 12 },

  // wat er per pan-inhoud in de emmer komt
  batch: {
    bulk: { light: [760, 840], heavy: [40, 80], gravel: [80, 120], clay: [30, 50] },
    dust: [26, 34],
    dustPacket: 12, // zoveel stof hooguit in één pakketje
    inClayChance: 0.25,
    wetForBreaking: 0.5, // zo nat moet het zijn om klei te breken
    breakShare: 0.6, // deel van de vastzittende vondsten dat per keer loskomt
    breakTimes: 3, // de zoveelste keer komt alles los
  },

  // zand, grind en klei: dichtheid en korrelmaat
  classes: {
    light: { density: 2650, d: 0.0008 },
    heavy: { density: 5200, d: 0.0004 }, // zwart zand
    gravel: { density: 2650, d: 0.012 },
    clay: { density: 1900, d: 0.015 }, // kleiklont
  },

  // vondsten: shape = vormfactor van de bezinksnelheid; flat = komt eerder in beweging;
  // oversize = 6 mm of groter en blijft in de zeef liggen
  finds: {
    dust: { density: 19300, d: 0.0002, shape: 0.58, flat: true },
    grain: { density: 19300, d: 0.001, shape: 1 },
    flake: { density: 19300, d: 0.002, shape: 0.5, flat: true },
    picker: { density: 19300, d: 0.004, shape: 1 },
    nugget: { density: 19300, d: 0.008, shape: 1, oversize: true },
    garnet: { density: 4000, d: 0.006, shape: 1, oversize: true },
    quartz: { density: 2650, d: 0.007, shape: 1, oversize: true },
    amethyst: { density: 2650, d: 0.007, shape: 1, oversize: true },
    copper: { density: 4200, d: 0.008, shape: 1, oversize: true },
    magnetite: { density: 5200, d: 0.008, shape: 1, oversize: true },
    fossil: { density: 2700, d: 0.010, shape: 1, oversize: true },
    coin: { density: 8900, d: 0.007, shape: 1, oversize: true },
    bead: { density: 2500, d: 0.006, shape: 1, oversize: true },
    meteorite: { density: 7800, d: 0.009, shape: 1, oversize: true },
  },

  tuning: {
    // stroming
    flow: {
      inletDivertGain: 0.5, // omleidstenen: tot zoveel hoger water op de inlooprand
      weir: 0.34, speedGain: 0.9, headGain: 0.35, scoopBlockGain: 0.75,
      gravity: 9.81,
      response: 0.6, // tijdconstante waarmee het debiet bijtrekt
      surge: 0.5, // tijd waarin opgehoopt water wegloopt
      pondMax: 0.008, // zoveel water (m³) kan er hooguit achter de schep staan; de rest loopt om de goot heen
      siteSpeedMax: 5, // sneller dan dit rekent de goot de beek niet
      dryFlow: 1e-6, // onder dit debiet (m³/s) is een goot zonder toevoer droog
      manning: 0.035, minSlope: 0.004,
      outletBlockGain: 2.5,
      bedBase: 0.2, bedFill: 0.02, bedDeep: 0.6, bedDeepRiffles: 3.4,
      // zonder ballast schuift de goot hierboven weg; goed afgesteld stroomt het water 0,93 m/s
      driftSpeed: 0.8, driftRoll: 4,
      // proefpunten in het water
      profile: 0.2, // macht van het snelheidsprofiel van bodem naar oppervlak
      eddy: 0.25, // terugstroming achter een riffle, als deel van de snelheid ter plaatse
    },
    // sediment
    sediment: {
      waterDensity: 1000, viscosity: 0.001, drag: 1.0,
      thetaC: 0.05, thetaCFlat: 0.035,
      carry: { light: 0.6, heavy: 0.35, gravel: 0.15, clay: 0.15 }, // deel van de watersnelheid
      coarse: 0.004, // vondsten vanaf deze maat (m) rollen als grind, kleinere gaan mee als zwart zand
      crowding: 30, // lading in een cel waarbij het vangen halveert
      release: 2,
      goldExposureGain: 0.02, goldExposureBase: 0.13, // goud ligt onderin en komt minder bloot dan zand
      heavyExposure: 0.6, lightExposure: 1,
      // onderin een vak ligt zand beschut: tot dit deel van een vak bij water dat het zand net in beweging krijgt,
      // en hoe harder het water, hoe lager (macht van de beweeglijkheid)
      shelter: 0.55, shelterScour: 5,
      // scheef: zoveel minder schuifkracht dan waterpas (deel) en een baan begint vast te pakken, of pakt helemaal vast
      starvedFrom: 0.05, starvedFull: 0.18, starvedMost: 0.87, // ook helemaal vastgepakt blijft er een smal stukje open
      tailingsFull: 30000, // korrels waarbij de uitloop helemaal dicht zit
      clayBreakRate: 0.02, // kans per seconde dat een klont in stromend water breekt
    },
    // opruimen
    cleanup: {
      dustInMesh: 0.3, // deel van het gevangen stof dat in het gaas zit; de rest zit in de mat
      // morsen bij het tillen: tot en met `angle` graden niets, `range` graden daarboven bijna alles in één seconde
      spill: {
        channel: { angle: 8, range: 30 }, // los zand
        riffles: { angle: 12, range: 40 }, // wat achter de riffles vastligt
      },
      spillMost: 0.999, // deel dat er per seconde hooguit af valt
      // wat het lichtst is of het losst ligt, valt er het eerst af
      grainOrder: ['light', 'clay', 'gravel', 'heavy'],
      findOrder: [
        'dust', 'flake', 'grain', 'picker',
        'bead', 'quartz', 'amethyst', 'garnet', 'copper', 'fossil', 'magnetite', 'coin', 'meteorite', 'nugget',
      ],
    },
  },
};
