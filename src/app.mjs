import { HABITATS, Habitat, HEIGHT, POPULATION, ROUND_SECONDS, STEP, TRAITS, WIDTH, clamp } from "./model.mjs";
import { drawChart, drawPortrait, drawWorld } from "./render.mjs";

const element = id => document.getElementById(id);
const world = element("world");
const chart = element("chart");
const portrait = element("specimen-art");
const mutation = element("mutation");
const selection = element("selection");
const habitats = element("environments");
const speeds = element("speeds");
const help = element("instructions");
const status = element("status");
const progress = element("progress");
const foodButton = element("feed");
const history = element("history");

const number = value => Math.round(value * 100);
const change = value => Math.sign(value) * Math.round(Math.abs(value) * 100);
const signed = value => value === 0 ? "0" : value > 0 ? "+" + value : "−" + Math.abs(value);
const wormNumber = id => String(id).padStart(2, "0");
const habitatNames = { equilibrio: "Equilíbrio", escassez: "Escassez", abundancia: "Abundância" };
const seed = 27781;
const mission = { survivors: 36, economy: 8 };
const decimals = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

let model;
let selectedId;
let mode = "ready";
let elapsed = 0;
let remainder = 0;
let previousFrame;
let lastStats = -Infinity;
let renderedGeneration = -1;
let manualClock = false;
let needsPaint = true;
let feeding = false;
let hasSupply = true;
let eligibleRound;
let won = false;
let missionReport;
let toastUntil = 0;

function geneRows(container, colony) {
  return TRAITS.map(({ label, color }) => {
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
    const delta = document.createElement("small");
    row.append(name, track, value);
    if (colony) row.append(delta);
    container.append(row);
    return { bar, value, delta };
  });
}

const colonyGenes = geneRows(element("trait-legend"), true);
const wormGenes = geneRows(element("genes"), false);

function announce(message) {
  element("announcement").textContent = message;
}

function toast(title, detail = "") {
  const message = element("field-toast");
  message.querySelector("strong").textContent = title;
  message.querySelector("span").textContent = detail;
  message.hidden = false;
  toastUntil = elapsed + 3;
  announce([title, detail].filter(Boolean).join(". "));
}

function updateSupply() {
  const available = hasSupply && mode !== "ready" && mode !== "extinct";
  foodButton.disabled = !available;
  foodButton.setAttribute("aria-pressed", feeding);
  element("food-stock").textContent = hasSupply ? "1" : "0";
  element("field").toggleAttribute("data-feeding", feeding);
}

function setMode(next) {
  mode = next;
  remainder = 0;
  const labels = { ready: "Pronto", running: "Em jogo", paused: "Pausado", extinct: "Fim de jogo" };
  status.dataset.state = mode;
  status.querySelector("b").textContent = labels[mode];
  const play = { ready: "Jogar", running: "Pausar", paused: "Continuar", extinct: "Jogar de novo" };
  element("play-label").textContent = play[mode];
  element("play-icon").textContent = mode === "running" ? "Ⅱ" : "▶";
  element("advance").disabled = mode === "extinct";
  element("start-layer").hidden = mode !== "ready" && mode !== "extinct";
  element("start-label").textContent = mode === "extinct" ? "Fim da partida" : "Seleção natural";
  element("start-title").textContent = mode === "extinct" ? "A colônia se extinguiu." : "Faça sua colônia evoluir.";
  element("start-message").textContent = mode === "extinct"
    ? "Escolha outro habitat ou use a reserva de alimento na próxima tentativa."
    : "Escolha o habitat. A cada rodada, os vermes que sobrevivem passam seus genes adiante.";
  element("start").textContent = mode === "extinct" ? "↺ Jogar de novo" : "▶ Jogar";
  if (mode === "extinct" || mode === "ready") feeding = false;
  updateSupply();
  updateMission();
}

function togglePlay() {
  if (mode === "extinct") restart();
  setMode(mode === "running" ? "paused" : "running");
}

function updateHud() {
  const living = model.worms.filter(worm => worm.alive).length;
  element("generation").textContent = model.generation;
  element("population").textContent = living;
  element("food-count").textContent = model.food.length;
  element("field-tag").textContent = habitatNames[model.habitat];
  const fraction = Math.min(model.elapsed / ROUND_SECONDS, 1);
  const percentage = number(fraction);
  const time = Math.max(0, Math.ceil(ROUND_SECONDS - model.elapsed)) + " s";
  if (element("round-time").textContent !== time) element("round-time").textContent = time;
  progress.firstElementChild.style.transform = "scaleX(" + fraction + ")";
  if (progress.getAttribute("aria-valuenow") !== String(percentage)) progress.setAttribute("aria-valuenow", percentage);
}

function setInspector(inspecting) {
  element("show-colony").setAttribute("aria-pressed", !inspecting);
  element("show-specimen").setAttribute("aria-pressed", inspecting);
  element("colony").hidden = inspecting;
  element("specimen").hidden = !inspecting;
  if (inspecting) drawPortrait(portrait, selectedWorm());
}

function selectedWorm() {
  return model.worms.find(worm => worm.id === selectedId && worm.alive);
}

function chooseWorm(worm) {
  selectedId = worm?.id;
  element("next-worm").disabled = !worm;
  element("specimen-name").textContent = worm ? "Verme " + wormNumber(worm.id) : "Nenhum verme vivo";
  element("specimen-origin").textContent = worm
    ? "Geração " + worm.generation + (worm.parent ? " · filho de " + wormNumber(worm.parent) : " · fundador")
    : "";
  const mutations = [];
  TRAITS.forEach(({ key, label }, index) => {
    const row = wormGenes[index];
    const gene = worm ? number(worm.genes[key]) : 0;
    row.bar.style.width = gene + "%";
    row.value.textContent = worm ? gene : "—";
    if (worm?.parentGenes) {
      const delta = change(worm.genes[key] - worm.parentGenes[key]);
      if (delta) mutations.push(label + " " + signed(delta));
    }
  });
  element("specimen-note").textContent = !worm ? "" : worm.parentGenes
    ? (mutations.length ? "Em relação ao progenitor: " + mutations.join(" · ") + "." : "Mesmos valores do progenitor na escala exibida.")
    : "Cada barra mostra o valor inicial de um gene, de 0 a 100.";
  if (!element("specimen").hidden) drawPortrait(portrait, worm);
  needsPaint = true;
}

function updateGenes() {
  const current = model.history.at(-1).genes;
  const summary = TRAITS.map(({ key, label }, index) => {
    const delta = change(current[key] - model.baseline[key]);
    const value = number(current[key]);
    const row = colonyGenes[index];
    row.bar.style.width = value + "%";
    row.value.textContent = value;
    row.delta.textContent = signed(delta);
    row.delta.setAttribute("aria-label", "Mudança desde a geração 0: " + signed(delta));
    return label + " " + value + ", mudança de " + signed(delta);
  });
  chart.setAttribute("aria-label", "Geração " + model.generation + ". " + summary.join(". "));
  element("chart-note").textContent = model.generation
    ? "Cada ponto mostra a média no nascimento de uma geração, na escala de 0 a 100."
    : "O próximo ponto aparece quando os descendentes nascem.";
  if (history.open) drawChart(chart, model.history);

  const report = model.lastSelection;
  if (!report) {
    element("round-report").textContent = "Avance uma geração para ver o resultado da seleção.";
    return null;
  }
  const biggest = TRAITS.map(({ key, label }) => ({
    label, points: change(report.genes[key] - report.previous[key]),
  })).sort((a, b) => Math.abs(b.points) - Math.abs(a.points))[0];
  const difference = biggest.points
    ? " Entre os progenitores, a maior mudança foi em " + biggest.label.toLowerCase() + " (" + signed(biggest.points) + " pts, contando um progenitor por filhote)."
    : " A média genética dos progenitores variou menos de 1 ponto.";
  element("round-report").textContent = "Na rodada anterior, " + report.survivors + " de " + POPULATION + " sobreviveram e " +
    report.uniqueParents + " reproduziram. Colheram " + decimals.format(report.foodPerWorm) + " alimentos por verme." + difference;
  return biggest;
}

function missionEligible() {
  return model.habitat === "escassez" && model.selection;
}

function updateMission() {
  if (!won && missionReport?.survivors >= mission.survivors && missionReport.economy >= mission.economy) won = true;
  element("mission").toggleAttribute("data-won", won);
  element("mission-state").textContent = won ? "Concluído" : eligibleRound && mode !== "ready" ? "Em jogo" : "Em aberto";
  element("mission-survival").textContent = (missionReport?.survivors ?? "—") + " / " + mission.survivors;
  element("mission-economy").textContent = signed(missionReport?.economy ?? 0) + " / +" + mission.economy + " pts";
}

function refreshGeneration() {
  if (model.extinct && mode !== "extinct") {
    setMode("extinct");
    chooseWorm();
    updateHud();
    announce("A colônia se extinguiu.");
  }
  if (model.generation === renderedGeneration) return;
  renderedGeneration = model.generation;
  const descendant = model.worms.find(worm => worm.parent === selectedId);
  chooseWorm(descendant ?? model.worms[0]);
  const strongest = updateGenes();
  if (model.generation) {
    const alreadyWon = won;
    if (eligibleRound && !won) {
      missionReport = {
        survivors: model.lastSelection.survivors,
        economy: change(model.history.at(-1).genes.economy - model.baseline.economy),
      };
    }
    eligibleRound = missionEligible();
    updateMission();
    if (won && !alreadyWon) {
      toast("Desafio concluído!", "Sua colônia se adaptou à escassez.");
    } else {
      toast("Geração " + model.generation,
        strongest?.points ? "Progenitores: " + strongest.label.toLowerCase() + " " + signed(strongest.points) + " pts" : "Nova colônia");
    }
  }
  hasSupply = true;
  feeding = false;
  updateSupply();
  updateHud();
}

function updateHabitat() {
  model.setHabitat(habitats.querySelector(":checked").value);
  element("habitat-note").textContent = HABITATS[model.habitat].note;
  eligibleRound = model.elapsed === 0 ? missionEligible() : false;
  updateMission();
  updateHud();
  needsPaint = true;
}

function restart() {
  model = new Habitat(seed, habitats.querySelector(":checked").value, Number(mutation.value) / 100, selection.checked);
  element("field-toast").hidden = true;
  selectedId = undefined;
  renderedGeneration = -1;
  eligibleRound = missionEligible();
  won = false;
  missionReport = undefined;
  setMode("ready");
  setInspector(false);
  updateHabitat();
  updateMission();
  refreshGeneration();
}

function nextGeneration() {
  if (model.extinct) return;
  setMode("paused");
  const current = model.generation;
  while (!model.extinct && model.generation === current) model.tick();
  refreshGeneration();
  updateHud();
  needsPaint = true;
}

function useSupply(x, y) {
  if (!feeding || !hasSupply) return;
  model.addSupply(clamp(x, 7, WIDTH - 7), clamp(y, 7, HEIGHT - 7));
  hasSupply = false;
  feeding = false;
  updateSupply();
  updateHud();
  toast("Alimento liberado", "Nova reserva na próxima geração.");
  needsPaint = true;
}

element("start").addEventListener("click", () => {
  togglePlay();
  element("play").focus({ preventScroll: true });
});
element("play").addEventListener("click", togglePlay);
element("reset").addEventListener("click", () => {
  restart();
  announce("Partida reiniciada com a mesma população inicial.");
});
element("advance").addEventListener("click", nextGeneration);
element("help").addEventListener("click", () => {
  if (mode === "running") setMode("paused");
  help.showModal();
});
element("fullscreen").hidden = !document.fullscreenEnabled;
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.fullscreenEnabled) await document.documentElement.requestFullscreen();
  } catch {
    announce("Tela cheia indisponível neste navegador.");
  }
}
element("fullscreen").addEventListener("click", toggleFullscreen);
habitats.addEventListener("change", updateHabitat);
mutation.addEventListener("input", () => {
  model.mutation = Number(mutation.value) / 100;
  element("mutation-value").textContent = "±" + mutation.value + " pts";
});
selection.addEventListener("change", () => {
  model.selection = selection.checked;
  eligibleRound = model.elapsed === 0 ? missionEligible() : false;
  updateMission();
  element("selection-note").textContent = model.selection
    ? "Mais energia, mais chance de reproduzir."
    : "Todos os sobreviventes têm a mesma chance.";
});
foodButton.addEventListener("click", () => {
  feeding = !feeding;
  updateSupply();
  if (feeding) toast("Escolha um ponto na arena", "Ali nasce a reserva de alimento.");
  else element("field-toast").hidden = true;
});
element("show-colony").addEventListener("click", () => setInspector(false));
element("show-specimen").addEventListener("click", () => setInspector(true));
element("next-worm").addEventListener("click", () => {
  const alive = model.worms.filter(worm => worm.alive);
  if (!alive.length) return;
  const position = alive.findIndex(worm => worm.id === selectedId);
  chooseWorm(alive[(position + 1) % alive.length]);
  announce("Verme " + wormNumber(selectedId) + " selecionado.");
});
history.addEventListener("toggle", () => {
  if (history.open) drawChart(chart, model.history);
});

world.addEventListener("click", event => {
  const bounds = world.getBoundingClientRect();
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  if (feeding) {
    useSupply(x * WIDTH / bounds.width, y * HEIGHT / bounds.height);
    return;
  }
  let distance = 24 ** 2;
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
  if (nearest) {
    chooseWorm(nearest);
    setInspector(true);
    toast("Verme " + wormNumber(nearest.id), "Veja o que herdou no painel Genes.");
  }
});

document.addEventListener("keydown", event => {
  if (help.open || event.repeat) return;
  if (event.target === world && event.key === "Enter" && feeding) {
    event.preventDefault();
    useSupply(WIDTH / 2, HEIGHT / 2);
    return;
  }
  if (event.key === "Escape" && feeding) {
    feeding = false;
    updateSupply();
    element("field-toast").hidden = true;
    return;
  }
  if (event.target.closest("input, textarea, select, [contenteditable]")) return;
  if (event.code === "Space" && !event.target.closest("button, summary, a")) {
    event.preventDefault();
    togglePlay();
  }
  if (event.key.toLowerCase() === "n") nextGeneration();
  if (event.key.toLowerCase() === "f") toggleFullscreen();
});

const resize = new ResizeObserver(() => {
  needsPaint = true;
  if (history.open) drawChart(chart, model.history);
  if (!element("specimen").hidden) drawPortrait(portrait, selectedWorm());
});
resize.observe(world);
resize.observe(chart);

function selectedRate() {
  return Number(speeds.querySelector(":checked").value);
}

function update(seconds) {
  elapsed += seconds;
  if (toastUntil < elapsed && !feeding) element("field-toast").hidden = true;
  if (mode !== "running") return;
  remainder += seconds * selectedRate();
  while (remainder + 1e-9 >= STEP) {
    remainder -= STEP;
    model.tick();
    refreshGeneration();
  }
  if (elapsed - lastStats >= .08) {
    lastStats = elapsed;
    updateHud();
    if (!selectedWorm()) chooseWorm(model.worms.find(worm => worm.alive));
  }
  needsPaint = true;
}

function draw() {
  if (!needsPaint) return;
  drawWorld(world, model, selectedId, model.elapsed);
  needsPaint = false;
}

function frame(time) {
  if (!manualClock && previousFrame !== undefined) update(Math.min((time - previousFrame) / 1000, .085));
  previousFrame = time;
  draw();
  requestAnimationFrame(frame);
}

window.render_game_to_text = () => JSON.stringify({
  mode,
  habitat: model.habitat,
  generation: model.generation,
  secondsLeft: Number(Math.max(0, ROUND_SECONDS - model.elapsed).toFixed(2)),
  playbackRate: selectedRate(),
  alive: model.worms.filter(worm => worm.alive).length,
  food: model.food.length,
  supply: hasSupply ? 1 : 0,
  placingFood: feeding,
  selection: model.selection,
  mutationPoints: number(model.mutation),
  mission: { eligible: eligibleRound, won, lastEligibleRound: missionReport ?? null },
  genes: Object.fromEntries(TRAITS.map(({ key }) => [key, number(model.history.at(-1).genes[key])])),
  examinedWorm: selectedWorm()?.id,
  coordinates: "Arena 960 × 500, origem no canto superior esquerdo.",
});

window.advanceTime = milliseconds => {
  manualClock = true;
  update(milliseconds / 1000);
  updateHud();
  draw();
};

restart();
requestAnimationFrame(frame);
