import { HABITATS, HIGH_TRAIT, Habitat, HEIGHT, LINEAGES, POPULATION, ROUND_SECONDS, STEP, TRAITS, WIDTH, clamp, countLineages } from "./model.mjs";
import { drawChart, drawPortrait, drawWorld } from "./render.mjs";
import { STAGES, newExpedition, recordExpeditionRound } from "./mission.mjs";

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
const decimals = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const precise = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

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
let expedition = newExpedition();
let familyFocus = null;
let traitFocus = null;
let birthUntil = 0;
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

const evolutionTraits = TRAITS.map(({ key, label, color }) => {
  const item = document.createElement("button");
  item.type = "button";
  item.className = "evolution-trait";
  item.style.setProperty("--trait", color);
  const name = document.createElement("span");
  name.textContent = label;
  const value = document.createElement("strong");
  const delta = document.createElement("b");
  item.append(name, value, delta);
  element("evolution-traits").append(item);
  item.addEventListener("click", () => {
    traitFocus = traitFocus === key ? null : key;
    familyFocus = null;
    refreshFocus();
    announce(traitFocus ? label + " em destaque para vermes com gene alto." : "Todos os vermes em destaque.");
  });
  return { item, value, delta };
});

const lineageButtons = LINEAGES.map(({ name, color }, index) => {
  const button = document.createElement("button");
  button.className = "button lineage-button";
  button.type = "button";
  button.style.setProperty("--lineage", color);
  const title = document.createElement("span");
  const dot = document.createElement("i");
  dot.setAttribute("aria-hidden", "true");
  title.append(dot, name);
  const count = document.createElement("b");
  button.append(title, count);
  element("lineage-buttons").append(button);
  button.addEventListener("click", () => {
    familyFocus = familyFocus === index ? null : index;
    traitFocus = null;
    refreshFocus();
    announce(familyFocus === null ? "Todas as linhagens em destaque." : "Linhagem " + name + " em destaque.");
  });
  return { button, count };
});

function inFocus(worm) {
  return (familyFocus === null || familyFocus === worm.lineage) &&
    (traitFocus === null || worm.genes[traitFocus] >= HIGH_TRAIT);
}

function refreshFocus() {
  if (!selectedWorm() || !inFocus(selectedWorm())) chooseWorm(model.worms.find(worm => worm.alive && inFocus(worm)));
  updateLineages();
  updateArenaEvolution();
  needsPaint = true;
}

function updateLineages(counts = countLineages(model.worms)) {
  if (familyFocus !== null && !counts[familyFocus]) {
    familyFocus = null;
    chooseWorm(model.worms.find(worm => worm.alive));
  }
  counts.forEach((count, index) => {
    const row = lineageButtons[index];
    const name = LINEAGES[index].name;
    row.count.textContent = count;
    row.button.disabled = count === 0;
    row.button.toggleAttribute("data-empty", count === 0);
    row.button.setAttribute("aria-label", name + ", " + count + " vivos");
    row.button.setAttribute("aria-pressed", familyFocus === index);
    row.button.title = count ? "Destacar ou mostrar todas as linhagens" : "Linhagem sem sobreviventes";
  });
  const focusedTrait = TRAITS.find(({ key }) => key === traitFocus);
  element("lineage-caption").textContent = focusedTrait
    ? "Destaque: " + focusedTrait.label + " alta"
    : familyFocus === null ? "Vivos por família" : "Destaque: " + LINEAGES[familyFocus].name;
}

function updateArenaEvolution() {
  const current = model.history.at(-1);
  const previous = model.history.at(-2);
  const heading = "Genes altos (" + number(HIGH_TRAIT) + "+)";
  element("evolution-comparison").textContent = previous
    ? heading + " · G" + previous.generation + " → G" + current.generation
    : heading + " · G0";
  const shifts = TRAITS.map(({ key }) => previous ? number(current.highTraits[key]) - number(previous.highTraits[key]) : 0);
  const greatestGain = Math.max(0, ...shifts);
  evolutionTraits.forEach(({ item, value, delta }, index) => {
    const count = number(current.highTraits[TRAITS[index].key]);
    const difference = shifts[index];
    value.textContent = count + "%";
    delta.textContent = !previous ? "inicial" : difference ? signed(difference) + " p.p." : "igual";
    delta.dataset.direction = difference > 0 ? "up" : difference < 0 ? "down" : "steady";
    item.toggleAttribute("data-gain", difference > 0 && difference === greatestGain);
    item.setAttribute("aria-pressed", traitFocus === TRAITS[index].key);
    item.title = "Destacar vermes com " + TRAITS[index].label.toLowerCase() + " de 65 ou mais";
    item.setAttribute("aria-label", TRAITS[index].label + ", " + count + "% com gene alto. " +
      (previous ? "Mudança de " + signed(difference) + " pontos percentuais. " : "") +
      "Alternar destaque na arena.");
    delta.setAttribute("aria-label", previous ? "Mudança de " + signed(difference) + " pontos percentuais" : "Geração inicial");
  });
  if (!previous) return "";
  const biggest = shifts.map((points, index) => ({ points, label: TRAITS[index].label }))
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))[0];
  const gains = current.lineages.map((count, index) => ({ gain: count - previous.lineages[index], name: LINEAGES[index].name }))
    .sort((a, b) => b.gain - a.gain)[0];
  return [
    biggest.points ? biggest.label + " " + signed(biggest.points) + " p.p." : "",
    gains.gain ? gains.name + " " + signed(gains.gain) + " vermes" : "",
  ].filter(Boolean).join(" · ");
}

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
  element("start-label").textContent = mode === "extinct" ? "Fim da partida" : "Missão · Da seca à chuva";
  element("start-title").textContent = mode === "extinct" ? "A colônia se extinguiu." : "Salve a colônia.";
  element("start-message").textContent = mode === "extinct"
    ? "Escolha outro habitat ou use a reserva de alimento na próxima tentativa."
    : "O alimento está acabando. Atravesse a seca e descubra se a colônia se recupera quando a chuva voltar.";
  element("start").textContent = mode === "extinct" ? "↺ Jogar de novo" : "Jogar livre";
  element("start").classList.toggle("primary", mode === "extinct");
  element("start").classList.toggle("quiet", mode !== "extinct");
  element("start-mission").hidden = mode === "extinct";
  if (mode === "extinct" || mode === "ready") feeding = false;
  updateSupply();
  updateMission();
}

function togglePlay() {
  if (mode === "extinct") restart();
  setMode(mode === "running" ? "paused" : "running");
}

function updateHud() {
  const counts = countLineages(model.worms);
  const living = counts.reduce((sum, count) => sum + count, 0);
  updateLineages(counts);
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
  element("specimen-name").textContent = worm ? "Verme " + wormNumber(worm.id) : "Nenhum verme em destaque";
  element("specimen-origin").textContent = worm
    ? LINEAGES[worm.lineage].name + " · G" + worm.generation + (worm.parent ? " · filho de " + wormNumber(worm.parent) : " · fundador")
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
    return;
  }
  const biggest = TRAITS.map(({ key, label }) => ({
    label, points: change(report.genes[key] - report.previous[key]),
  })).sort((a, b) => Math.abs(b.points) - Math.abs(a.points))[0];
  const difference = biggest.points
    ? " Entre os progenitores, a maior mudança foi em " + biggest.label.toLowerCase() + " (" + signed(biggest.points) + " pts, contando um progenitor por filhote)."
    : " A média genética dos progenitores variou menos de 1 ponto.";
  element("round-report").textContent = "Na rodada anterior, " + report.survivors + " de " + POPULATION + " sobreviveram e " +
    report.uniqueParents + " reproduziram. Colheram " + decimals.format(report.foodPerWorm) + " alimentos por verme." + difference;
}

function missionEligible() {
  const stage = STAGES[expedition.stage];
  return Boolean(stage && model.habitat === stage.habitat && model.selection);
}

function updateMission() {
  const stage = STAGES[expedition.stage];
  const finished = !stage;
  const action = element("mission-action");
  const feedback = element("mission-feedback");
  element("mission").toggleAttribute("data-won", finished);
  element("mission-state").textContent = finished ? "Concluída" : "Etapa " + (expedition.stage + 1) + " de " + STAGES.length;
  [...element("mission-stages").children].forEach((item, index) => {
    item.toggleAttribute("data-done", index < expedition.stage);
    if (index === expedition.stage) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  element("mission-goal").textContent = finished
    ? "A colônia atravessou a seca e voltou a prosperar com a chuva."
    : stage.goal;
  element("mission-survival").closest("ul").hidden = finished;
  action.hidden = finished || mode === "extinct" || missionEligible();
  feedback.hidden = false;
  if (finished) {
    const [drought, rain] = expedition.completed;
    feedback.textContent = "Seca: " + signed(drought.economy) + " pts em Economia. Recuperação: " +
      rain.survivors + " vivos e " + precise.format(rain.foodPerWorm) + " alimentos por verme na última rodada.";
    return;
  }

  const report = expedition.report;
  const isDrought = expedition.stage === 0;
  const score = report ? stage.score(report) : null;
  const format = value => isDrought ? signed(value) + " pts" : precise.format(value);
  element("mission-survival").textContent = (report?.survivors ?? "—") + " / " + stage.survivors;
  element("mission-metric").textContent = stage.metric;
  element("mission-score").textContent = (score === null ? "—" : format(score)) + " / " + format(stage.minimum);
  element("mission-streak-row").hidden = stage.rounds === 1;
  element("mission-streak").textContent = expedition.streak + " / " + stage.rounds;
  action.textContent = model.habitat !== stage.habitat ? stage.action : "Ativar seleção por energia";
  const selected = missionEligible();
  feedback.textContent = !selected
    ? "A etapa conta com " + habitatNames[stage.habitat] + " e seleção por energia."
    : eligibleRound
      ? (report ? "Resultados da última rodada válida." : "Jogue ou avance uma geração para medir o progresso.")
      : "O novo habitat vale para a missão a partir da próxima rodada.";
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
  const descendant = model.worms.find(worm => worm.parent === selectedId && inFocus(worm));
  chooseWorm(descendant ?? model.worms.find(inFocus));
  updateGenes();
  const highlight = updateArenaEvolution();
  if (model.generation) {
    const completed = recordExpeditionRound(expedition, eligibleRound, {
      survivors: model.lastSelection.survivors,
      economy: change(model.history.at(-1).genes.economy - model.baseline.economy),
      foodPerWorm: model.lastSelection.foodPerWorm,
    });
    eligibleRound = missionEligible();
    if (!reducedMotion.matches) birthUntil = elapsed + .95;
    if (completed) {
      setMode("paused");
      if (STAGES[expedition.stage]) toast("Seca superada", "Traga a chuva para iniciar a recuperação.");
      else toast("Missão concluída!", "A mesma colônia sobreviveu e voltou a prosperar.");
    } else {
      toast("Nasceu a geração " + model.generation, highlight);
    }
    updateMission();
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
  expedition = newExpedition();
  eligibleRound = missionEligible();
  familyFocus = null;
  traitFocus = null;
  birthUntil = 0;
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
function updateSelection() {
  model.selection = selection.checked;
  eligibleRound = model.elapsed === 0 ? missionEligible() : false;
  updateMission();
  element("selection-note").textContent = model.selection
    ? "Mais energia, mais chance de reproduzir."
    : "Todos os sobreviventes têm a mesma chance.";
}
selection.addEventListener("change", updateSelection);
function startMissionStage() {
  const stage = STAGES[expedition.stage];
  if (!stage) return;
  habitats.querySelector('[value="' + stage.habitat + '"]').checked = true;
  selection.checked = true;
  updateHabitat();
  updateSelection();
  if (mode === "ready") setMode("running");
  if (mode === "paused") setMode("running");
  const message = model.elapsed === 0 ? "A etapa começou." : "A próxima rodada inteira conta para a missão.";
  toast(habitatNames[stage.habitat], message);
  element("play").focus({ preventScroll: true });
  if (element("field").getBoundingClientRect().bottom < 40) {
    element("partida").scrollIntoView({ block: "start" });
  }
}
element("mission-action").addEventListener("click", startMissionStage);
element("start-mission").addEventListener("click", startMissionStage);
foodButton.addEventListener("click", () => {
  feeding = !feeding;
  updateSupply();
  if (feeding) toast("Escolha um ponto na arena", "Ali nasce a reserva de alimento.");
  else element("field-toast").hidden = true;
});
element("show-colony").addEventListener("click", () => setInspector(false));
element("show-specimen").addEventListener("click", () => setInspector(true));
element("next-worm").addEventListener("click", () => {
  const alive = model.worms.filter(worm => worm.alive && inFocus(worm));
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
    if (!worm.alive || !inFocus(worm)) continue;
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
  if (birthUntil) {
    if (elapsed >= birthUntil) birthUntil = 0;
    needsPaint = true;
  }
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
    if (!selectedWorm()) chooseWorm(model.worms.find(worm => worm.alive && inFocus(worm)));
  }
  needsPaint = true;
}

function draw() {
  if (!needsPaint) return;
  drawWorld(world, model, selectedId, { inFocus, birth: clamp((birthUntil - elapsed) / .95, 0, 1) });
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
  mission: { eligible: eligibleRound, stage: expedition.stage, streak: expedition.streak, won: expedition.stage === STAGES.length, lastEligibleRound: expedition.report, completed: expedition.completed },
  lineages: Object.fromEntries(countLineages(model.worms).map((count, index) => [LINEAGES[index].name, count])),
  lineageFocus: familyFocus === null ? null : LINEAGES[familyFocus].name,
  traitFocus,
  highTraits: Object.fromEntries(TRAITS.map(({ key }) => [key, number(model.history.at(-1).highTraits[key])])),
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
