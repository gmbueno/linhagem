import { HABITATS, Habitat, HEIGHT, POPULATION, ROUND_SECONDS, STEP, TRAITS, WIDTH } from "./model.mjs";
import { drawChart, drawPortrait, drawWorld } from "./render.mjs";

const element = id => document.getElementById(id);
const world = element("world");
const chart = element("chart");
const portrait = element("specimen-art");
const play = element("play");
const reset = element("reset");
const advance = element("advance");
const mutation = element("mutation");
const selection = element("selection");
const speed = element("speed");
const habitats = element("environments");
const status = element("status");
const progress = element("progress");
const number = value => Math.round(value * 100);
const roundedChange = value => Math.sign(value) * Math.round(Math.abs(value) * 100);
const signed = value => value === 0 ? "0" : value > 0 ? "+" + value : "−" + Math.abs(value);
const specimenNumber = id => String(id).padStart(2, "0");
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

const experimentSeed = 27781;
let model;
let selectedId;
let running = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let previousTime = null;
let accumulator = 0;
let renderedGeneration = -1;
let paintedStatsAt = 0;
let previousPercentage = -1;
let needsPaint = true;

const legendRows = TRAITS.map(({ label, color }) => {
  const row = document.createElement("span");
  row.className = "legend-entry";
  row.style.setProperty("--trait", color);
  const marker = document.createElement("i");
  marker.setAttribute("aria-hidden", "true");
  const value = document.createElement("b");
  const change = document.createElement("small");
  row.append(marker, document.createTextNode(label), value, change);
  element("trait-legend").append(row);
  return { value, change };
});

const geneRows = TRAITS.map(({ label, color }) => {
  const row = document.createElement("div");
  row.className = "gene";
  row.style.setProperty("--trait", color);
  const name = document.createElement("span");
  name.textContent = label;
  const track = document.createElement("div");
  track.className = "gene-track";
  track.setAttribute("aria-hidden", "true");
  const bar = document.createElement("i");
  track.append(bar);
  const value = document.createElement("b");
  row.append(name, track, value);
  element("genes").append(row);
  return { bar, value };
});

function announce(message) {
  element("announcement").textContent = message;
}

function habitatChoice() {
  return habitats.querySelector(":checked").value;
}

function updateControls() {
  const state = model.extinct ? "extinct" : running ? "running" : "paused";
  status.dataset.state = state;
  status.querySelector("b").textContent = { extinct: "População extinta", running: "Em curso", paused: "Em pausa" }[state];
  element("play-label").textContent = running ? "Pausar" : "Continuar";
  element("play-icon").textContent = running ? "Ⅱ" : "▶";
  play.disabled = model.extinct;
  advance.disabled = model.extinct;
}

function updateStats() {
  element("generation").textContent = model.generation;
  element("population").textContent = model.worms.filter(worm => worm.alive).length;
  element("food-count").textContent = model.food.length;
  element("field-tag").textContent = "Geração " + model.generation;
}

function updateProgress() {
  const fraction = Math.min(model.elapsed / ROUND_SECONDS, 1);
  progress.firstElementChild.style.transform = "scaleX(" + fraction + ")";
  const percentage = Math.round(fraction * 100);
  if (percentage !== previousPercentage) {
    progress.setAttribute("aria-valuenow", percentage);
    previousPercentage = percentage;
  }
}

function selectedWorm() {
  return model.worms.find(worm => worm.id === selectedId && worm.alive);
}

function updateSpecimen(worm) {
  element("next-worm").disabled = !worm;
  element("specimen-name").textContent = worm ? "Verme " + specimenNumber(worm.id) : "Nenhum verme vivo";
  const origin = worm?.parent ? " · filho de " + specimenNumber(worm.parent) : " · fundador";
  element("specimen-origin").textContent = worm ? "Geração " + worm.generation + origin : "Reinicie o experimento para observar outra população.";
  const mutations = [];
  TRAITS.forEach(({ key, label }, index) => {
    const row = geneRows[index];
    const gene = worm ? number(worm.genes[key]) : 0;
    row.bar.style.width = gene + "%";
    row.value.textContent = worm ? gene : "—";
    if (worm?.parentGenes) {
      const difference = roundedChange(worm.genes[key] - worm.parentGenes[key]);
      if (difference) mutations.push(label + " " + signed(difference));
    }
  });
  const notes = element("specimen-note");
  if (!worm) notes.textContent = "";
  else if (!worm.parentGenes) notes.textContent = "As barras mostram o valor de cada gene, numa escala de 0 a 100.";
  else notes.textContent = mutations.length
    ? "Variação herdada em pontos. " + mutations.join(" · ")
    : "Os genes ficaram iguais aos do progenitor na escala exibida.";
  drawPortrait(portrait, worm);
}

function chooseWorm(worm) {
  selectedId = worm?.id;
  updateSpecimen(worm);
  needsPaint = true;
}

function updateHistory() {
  const current = model.history.at(-1).genes;
  const summary = TRAITS.map(({ key, label }, index) => {
    const change = roundedChange(current[key] - model.baseline[key]);
    legendRows[index].value.textContent = number(current[key]);
    legendRows[index].change.textContent = model.generation ? "(" + signed(change) + ")" : "";
    return label + " " + number(current[key]) + " de 100, variação " + signed(change);
  });
  chart.setAttribute("aria-label", "Médias na geração " + model.generation + ". " + summary.join(". "));
  element("chart-note").textContent = model.generation
    ? "A diferença entre parênteses compara a média atual com a geração 0."
    : "A geração 0 é a referência. O próximo ponto aparece quando os descendentes nascem.";
  drawChart(chart, model.history);

  const result = element("selection-result");
  const report = model.lastSelection;
  result.hidden = !report;
  if (!report) return;

  const changes = TRAITS.map(({ key, label }) => ({
    label: label.toLowerCase(),
    points: roundedChange(report.genes[key] - report.previous[key]),
  })).sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  const leader = changes[0];
  const prefix = "Na geração " + report.generation + ", " + report.uniqueParents + " de " +
    report.survivors + " sobreviventes deixaram descendentes.";
  const direction = leader.points > 0 ? "a mais" : "a menos";
  element("round-harvest").textContent = decimal.format(report.foodPerWorm);
  element("round-survival").textContent = number(report.survivors / POPULATION) + "%";
  element("selection-description").textContent = leader.points
    ? prefix + " Entre os progenitores, " + leader.label + " ficou " +
      Math.abs(leader.points) + " " + (Math.abs(leader.points) === 1 ? "ponto" : "pontos") + " " + direction +
      " que no início da rodada, na média ponderada pelo número de filhos."
    : prefix + " A média dos genes dos progenitores ficou próxima à média inicial da rodada.";
}

function refreshBoundary() {
  if (model.generation !== renderedGeneration) {
    renderedGeneration = model.generation;
    const descendant = model.worms.find(worm => worm.parent === selectedId);
    chooseWorm(descendant ?? model.worms[0]);
    updateHistory();
    updateStats();
  }
  if (model.extinct && running) {
    running = false;
    updateControls();
    announce("A população se extinguiu. Reinicie para tentar outro habitat.");
  }
}

function restart() {
  model = new Habitat(experimentSeed, habitatChoice(), Number(mutation.value) / 100, selection.checked);
  accumulator = 0;
  renderedGeneration = -1;
  selectedId = undefined;
  refreshBoundary();
  updateControls();
  updateProgress();
}

play.addEventListener("click", () => {
  running = !running;
  accumulator = 0;
  updateControls();
  announce(running ? "Simulação em curso." : "Simulação pausada.");
});

reset.addEventListener("click", () => {
  restart();
  announce("Experimento reiniciado na geração 0, com os mesmos genes iniciais.");
});

advance.addEventListener("click", () => {
  running = false;
  accumulator = 0;
  const current = model.generation;
  while (!model.extinct && model.generation === current) model.tick();
  refreshBoundary();
  updateControls();
  updateStats();
  updateProgress();
  needsPaint = true;
  announce(model.extinct ? "A população se extinguiu." : "Geração " + model.generation + " concluída. Consulte o gráfico.");
});

habitats.addEventListener("change", () => {
  model.setHabitat(habitatChoice());
  element("habitat-note").textContent = model.environment.note;
  updateStats();
  needsPaint = true;
});

mutation.addEventListener("input", () => {
  model.mutation = Number(mutation.value) / 100;
  element("mutation-value").textContent = mutation.value + "%";
});

selection.addEventListener("change", () => {
  model.selection = selection.checked;
  element("selection-note").textContent = model.selection
    ? "Mais energia, mais chance de deixar descendentes."
    : "Todos os sobreviventes têm a mesma chance.";
});

function selectWorm(worm) {
  if (!worm) return;
  chooseWorm(worm);
  announce("Verme " + specimenNumber(worm.id) + " selecionado. Seus genes estão na ficha individual.");
}

element("next-worm").addEventListener("click", () => {
  const alive = model.worms.filter(worm => worm.alive);
  const current = alive.findIndex(worm => worm.id === selectedId);
  selectWorm(alive[(current + 1) % alive.length]);
});

world.addEventListener("click", event => {
  const bounds = world.getBoundingClientRect();
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  let distance = 25 ** 2;
  let nearest;
  for (const worm of model.worms) {
    if (!worm.alive) continue;
    for (const [pointX, pointY] of [[worm.x, worm.y], ...worm.path]) {
      const squared = (pointX * bounds.width / WIDTH - x) ** 2 + (pointY * bounds.height / HEIGHT - y) ** 2;
      if (squared >= distance) continue;
      distance = squared;
      nearest = worm;
    }
  }
  selectWorm(nearest);
});

const resize = new ResizeObserver(() => {
  needsPaint = true;
  drawChart(chart, model.history);
  drawPortrait(portrait, selectedWorm());
});
resize.observe(world);
resize.observe(chart);

function frame(time) {
  if (running && previousTime !== null) {
    accumulator += Math.min((time - previousTime) / 1000, .085) * Number(speed.value);
    while (accumulator >= STEP) {
      model.tick();
      accumulator -= STEP;
    }
    refreshBoundary();
    if (time - paintedStatsAt >= 160) {
      paintedStatsAt = time;
      updateStats();
      if (!selectedWorm()) chooseWorm(model.worms.find(worm => worm.alive));
    }
    updateProgress();
    needsPaint = true;
  }
  previousTime = time;

  if (needsPaint) {
    drawWorld(world, model, selectedId, model.elapsed);
    needsPaint = false;
  }
  requestAnimationFrame(frame);
}

restart();
requestAnimationFrame(frame);
