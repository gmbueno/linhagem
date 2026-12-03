export const WIDTH = 960;
export const HEIGHT = 500;
export const POPULATION = 48;
export const ROUND_SECONDS = 12;
export const STEP = 1 / 30;
export const HIGH_TRAIT = .65;

export const TRAITS = [
  { key: "vision", label: "Visão", color: "#a9e681", dash: [] },
  { key: "speed", label: "Velocidade", color: "#ffc176", dash: [6, 4] },
  { key: "economy", label: "Economia", color: "#c1b2ff", dash: [2, 3] },
];

// A cor identifica a família. Os genes de cada descendente continuam sujeitos a mutação.
export const LINEAGES = [
  { name: "Jade", color: "#75ef9f", hue: 143, bias: { economy: .12, speed: -.06 } },
  { name: "Coral", color: "#ff9599", hue: 356, bias: { speed: .12, economy: -.06 } },
  { name: "Íris", color: "#c1a0ff", hue: 264, bias: { vision: .12, economy: -.06 } },
  { name: "Safira", color: "#73d7ff", hue: 198, bias: {} },
];

export const HABITATS = {
  equilibrio: {
    note: "Alimento se renova em vários pontos do habitat.",
    capacity: 86, spawnRate: 14, reward: 14, upkeep: 1,
    patches: [[225, 135, 108], [680, 110, 100], [525, 285, 112], [220, 400, 104], [810, 382, 110]],
  },
  escassez: {
    note: "Poucas fontes de alimento. Procurar por muito tempo custa energia.",
    capacity: 39, spawnRate: 6, reward: 20, upkeep: 1.12,
    patches: [[205, 155, 64], [628, 350, 70], [815, 155, 60]],
  },
  abundancia: {
    note: "Alimento aparece por todo o habitat e se renova depressa.",
    capacity: 140, spawnRate: 23, reward: 11, upkeep: .84,
    patches: [[170, 110, 122], [445, 120, 123], [776, 105, 135], [265, 361, 122], [550, 380, 125], [822, 355, 134]],
  },
};

export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function randomStream(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let bits = Math.imul(state ^ (state >>> 15), 1 | state);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), 61 | bits);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

function average(worms) {
  return Object.fromEntries(TRAITS.map(({ key }) => [
    key, worms.reduce((sum, worm) => sum + worm.genes[key], 0) / worms.length,
  ]));
}

export function countLineages(worms) {
  const population = LINEAGES.map(() => 0);
  for (const worm of worms) {
    if (worm.alive) population[worm.lineage]++;
  }
  return population;
}

function highTraits(worms) {
  return Object.fromEntries(TRAITS.map(({ key }) => [
    key, worms.filter(worm => worm.genes[key] >= HIGH_TRAIT).length / worms.length,
  ]));
}

function makeGenome(random, parent, mutation, bias) {
  return Object.fromEntries(TRAITS.map(({ key }) => [
    key,
    parent
      ? clamp(parent.genes[key] + (random() * 2 - 1) * mutation, 0, 1)
      : clamp(.1 + random() * .8 + (bias[key] ?? 0), 0, 1),
  ]));
}

export class Habitat {
  constructor(seed, habitat = "equilibrio", mutation = .12, selection = true) {
    this.seed = seed;
    this.habitat = habitat;
    this.mutation = mutation;
    this.selection = selection;
    this.random = randomStream(seed);
    this.generation = 0;
    this.elapsed = 0;
    this.spawnCredit = 0;
    this.nextId = 1;
    this.extinct = false;
    this.lastSelection = null;
    this.food = [];
    this.worms = Array.from({ length: POPULATION }, () => this.worm());
    const genes = average(this.worms);
    this.history = [{ generation: 0, genes, habitat, lineages: countLineages(this.worms), highTraits: highTraits(this.worms) }];
    this.baseline = genes;
    this.seedFood();
  }

  worm(parent) {
    const { random } = this;
    const lineage = parent?.lineage ?? (this.nextId - 1) % LINEAGES.length;
    const genes = makeGenome(random, parent, this.mutation, LINEAGES[lineage].bias);
    const x = 15 + random() * (WIDTH - 30);
    const y = 18 + random() * (HEIGHT - 36);
    const heading = random() * Math.PI * 2;
    const path = Array.from({ length: 19 }, (_, index) => [
      x - Math.cos(heading) * index * 3.2 + Math.sin(heading) * Math.sin(index / 4) * 5,
      y - Math.sin(heading) * index * 3.2 - Math.cos(heading) * Math.sin(index / 4) * 5,
    ]);
    return {
      id: this.nextId++, parent: parent?.id, parentGenes: parent?.genes, generation: this.generation,
      genes, x, y, heading, path, lineage,
      trailClock: 0, energy: 48, eaten: 0, alive: true, feedFlash: 0, wander: random() * 2 - 1,
    };
  }

  get environment() {
    return HABITATS[this.habitat];
  }

  setHabitat(habitat) {
    if (this.habitat === habitat) return;
    this.habitat = habitat;
    this.seedFood();
  }

  seedFood() {
    this.food = [];
    this.spawnCredit = 0;
    for (let index = 0; index < this.environment.capacity; index++) this.spawnFood();
  }

  spawnFood() {
    const { random, environment } = this;
    const [centerX, centerY, spread] = environment.patches[Math.floor(random() * environment.patches.length)];
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * spread;
    this.food.push({
      x: clamp(centerX + Math.cos(angle) * radius, 12, WIDTH - 12),
      y: clamp(centerY + Math.sin(angle) * radius * .72, 12, HEIGHT - 12),
      size: .65 + random() * .8,
      phase: random() * Math.PI * 2,
    });
  }

  addSupply(x, y) {
    for (let index = 0; index < 10; index++) {
      const angle = this.random() * Math.PI * 2;
      const radius = Math.sqrt(this.random()) * 36;
      this.food.push({
        x: clamp(x + Math.cos(angle) * radius, 7, WIDTH - 7),
        y: clamp(y + Math.sin(angle) * radius, 7, HEIGHT - 7),
        size: 1.05 + this.random() * .55,
        phase: this.random() * Math.PI * 2,
      });
    }
  }

  tick(seconds = STEP) {
    if (this.extinct) return;
    this.elapsed += seconds;
    this.spawnCredit += seconds * this.environment.spawnRate;
    while (this.spawnCredit >= 1) {
      if (this.food.length < this.environment.capacity) this.spawnFood();
      this.spawnCredit--;
    }

    // Rotate the first mover so the array position cannot systematically win close races.
    const offset = Math.floor(this.elapsed / STEP) % this.worms.length;
    this.worms.forEach((_, index) => {
      const worm = this.worms[(index + offset) % this.worms.length];
      if (worm.alive) this.move(worm, seconds);
    });

    if (this.elapsed + 1e-8 >= ROUND_SECONDS) this.breed();
  }

  move(worm, seconds) {
    const { vision, speed, economy } = worm.genes;
    const reach = 27 + vision * 151;
    let target = -1;
    let distanceSquared = reach * reach;
    this.food.forEach((pellet, index) => {
      const candidate = (pellet.x - worm.x) ** 2 + (pellet.y - worm.y) ** 2;
      if (candidate < distanceSquared) {
        target = index;
        distanceSquared = candidate;
      }
    });

    const margin = 31;
    const atEdge = worm.x < margin || worm.x > WIDTH - margin || worm.y < margin || worm.y > HEIGHT - margin;
    const pellet = this.food[target];
    if (pellet || atEdge) {
      const angle = pellet
        ? Math.atan2(pellet.y - worm.y, pellet.x - worm.x)
        : Math.atan2(HEIGHT / 2 - worm.y, WIDTH / 2 - worm.x);
      const difference = Math.atan2(Math.sin(angle - worm.heading), Math.cos(angle - worm.heading));
      worm.heading += clamp(difference, -6 * seconds, 6 * seconds);
    } else {
      worm.wander = clamp(worm.wander + (this.random() - .5) * .49, -1.3, 1.3);
      worm.heading += worm.wander * seconds;
    }

    const pace = (29 + speed * 76) * (1 - economy * .33) * (pellet ? 1 : .83);
    const x = worm.x + Math.cos(worm.heading) * pace * seconds;
    const y = worm.y + Math.sin(worm.heading) * pace * seconds;
    if (x < 5 || x > WIDTH - 5) worm.heading = Math.PI - worm.heading;
    if (y < 5 || y > HEIGHT - 5) worm.heading = -worm.heading;
    worm.x = clamp(x, 5, WIDTH - 5);
    worm.y = clamp(y, 5, HEIGHT - 5);
    worm.feedFlash = Math.max(0, worm.feedFlash - seconds * 2.8);

    const upkeep = (2.6 - economy * 1.85) + 4.6 * vision ** 2 + 5.4 * (pace / 100) ** 2;
    worm.energy -= upkeep * this.environment.upkeep * seconds;
    if (pellet && (pellet.x - worm.x) ** 2 + (pellet.y - worm.y) ** 2 < 9 ** 2) {
      this.food.splice(target, 1);
      worm.energy += this.environment.reward;
      worm.eaten++;
      worm.feedFlash = 1;
    }
    worm.alive = worm.energy > 0;
    worm.trailClock += seconds;
    if (worm.trailClock >= .048) {
      worm.path.unshift([worm.x, worm.y]);
      worm.path.pop();
      worm.trailClock -= .048;
    }
  }

  breed() {
    const survivors = this.worms.filter(worm => worm.alive);
    if (!survivors.length) {
      this.extinct = true;
      return;
    }

    const populationGenes = this.history.at(-1).genes;
    const weighted = survivors.map(worm => ({ worm, weight: this.selection ? worm.energy ** 1.5 : 1 }));
    const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
    const parents = [];
    for (let index = 0; index < POPULATION; index++) {
      let draw = this.random() * total;
      const chosen = weighted.find(entry => (draw -= entry.weight) < 0) ?? weighted.at(-1);
      parents.push(chosen.worm);
    }

    this.generation++;
    this.elapsed = 0;
    this.lastSelection = {
      generation: this.generation - 1,
      selection: this.selection,
      survivors: survivors.length,
      foodPerWorm: this.worms.reduce((sum, worm) => sum + worm.eaten, 0) / POPULATION,
      uniqueParents: new Set(parents.map(worm => worm.id)).size,
      genes: average(parents),
      previous: populationGenes,
    };
    this.worms = parents.map(parent => this.worm(parent));
    this.history.push({
      generation: this.generation, genes: average(this.worms), habitat: this.habitat,
      lineages: countLineages(this.worms), highTraits: highTraits(this.worms),
    });
    if (this.history.length > 85) this.history.shift();
  }
}
