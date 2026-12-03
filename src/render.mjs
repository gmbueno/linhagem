import { HABITATS, HEIGHT, LINEAGES, randomStream, TRAITS, WIDTH } from "./model.mjs";

const earth = {
  equilibrio: { background: "#21392a", glow: "#73945a", tint: "#aec19b" },
  escassez: { background: "#342f24", glow: "#a78a51", tint: "#cbbb88" },
  abundancia: { background: "#1d3c32", glow: "#72a377", tint: "#9dcba4" },
};

function surface(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const pixelWidth = Math.max(1, Math.round(width * ratio));
  const pixelHeight = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { context, width, height };
}

const substrates = new Map();

function substrate(habitat) {
  if (substrates.has(habitat)) return substrates.get(habitat);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * 2;
  canvas.height = HEIGHT * 2;
  const context = canvas.getContext("2d");
  context.scale(2, 2);
  const random = randomStream(319);
  const palette = earth[habitat];

  context.fillStyle = palette.background;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  HABITATS[habitat].patches.forEach(([x, y, radius], index) => {
    const halo = context.createRadialGradient(x, y, 0, x, y, radius * 2.1);
    halo.addColorStop(0, palette.glow + "79");
    halo.addColorStop(.36, palette.glow + "31");
    halo.addColorStop(1, palette.glow + "00");
    context.fillStyle = halo;
    context.fillRect(0, 0, WIDTH, HEIGHT);

    for (let line = 0; line < 6; line++) {
      const extent = radius * (.31 + line * .23);
      context.beginPath();
      for (let point = 0; point <= 96; point++) {
        const angle = point / 96 * Math.PI * 2;
        const bend = 1 + Math.sin(angle * 3 + index) * .14 + Math.cos(angle * 5 + line / 6) * .045;
        const px = x + Math.cos(angle) * extent * bend;
        const py = y + Math.sin(angle) * extent * .73 * bend;
        if (point === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.strokeStyle = palette.tint + (line % 2 ? "17" : "24");
      context.lineWidth = .83;
      context.stroke();
    }
  });

  for (let index = 0; index < 6300; index++) {
    const x = random() * WIDTH;
    const y = random() * HEIGHT;
    const size = .25 + random() ** 2 * 2.1;
    context.globalAlpha = .035 + random() * .15;
    context.fillStyle = index % 5 ? palette.tint : "#101710";
    context.fillRect(x, y, size, size);
  }
  for (let index = 0; index < 170; index++) {
    const x = random() * WIDTH;
    const y = random() * HEIGHT;
    const length = random() * 8 + 2;
    context.globalAlpha = .03 + random() * .14;
    context.strokeStyle = palette.tint;
    context.lineWidth = .65;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(x + length * .6, y - length * .8, x + length, y - length * .3);
    context.stroke();
  }
  context.globalAlpha = 1;
  const shade = context.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * .22, WIDTH / 2, HEIGHT / 2, WIDTH * .59);
  shade.addColorStop(0, "#0c161000");
  shade.addColorStop(1, "#0c1610aa");
  context.fillStyle = shade;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  substrates.set(habitat, canvas);
  return canvas;
}

function wormColor(worm, lightness) {
  return "hsl(" + LINEAGES[worm.lineage].hue + " 84% " + lightness + "%)";
}

function paintWorm(context, worm, path = worm.path) {
  const width = 2.8 + worm.genes.economy * 2.1;
  const count = path.length;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (let index = count - 1; index > 0; index--) {
    const taper = Math.sin((1 - index / count) * 1.94) * .89 + .09;
    context.lineWidth = 1.9 + width * taper;
    context.strokeStyle = "#111c15b8";
    context.beginPath();
    context.moveTo(path[index][0], path[index][1] + 1.2);
    context.lineTo(path[index - 1][0], path[index - 1][1] + 1.2);
    context.stroke();
  }
  for (let index = count - 1; index > 0; index--) {
    const taper = Math.sin((1 - index / count) * 1.94) * .89 + .09;
    context.lineWidth = .65 + width * taper;
    context.strokeStyle = wormColor(worm, 51 + (1 - index / count) * 19 + (index % 3 === 0 ? 8 : 0));
    context.beginPath();
    context.moveTo(path[index][0], path[index][1]);
    context.lineTo(path[index - 1][0], path[index - 1][1]);
    context.stroke();
  }
  const [x, y] = path[0];
  context.fillStyle = wormColor(worm, 83 + worm.feedFlash * 10);
  context.beginPath();
  context.arc(x, y, width * .55, 0, Math.PI * 2);
  context.fill();
}

export function drawWorld(canvas, model, selectedId, { inFocus, birth = 0 }) {
  const clock = model.elapsed;
  const { context, width, height } = surface(canvas);
  if (!width || !height) return;
  context.save();
  context.scale(width / WIDTH, height / HEIGHT);
  context.drawImage(substrate(model.habitat), 0, 0, WIDTH, HEIGHT);

  const selected = model.worms.find(worm => (
    worm.id === selectedId && worm.alive && inFocus(worm)
  ));
  if (selected) {
    const reach = 27 + selected.genes.vision * 151;
    const haze = context.createRadialGradient(selected.x, selected.y, 0, selected.x, selected.y, reach);
    haze.addColorStop(0, "#e8f5bf0c");
    haze.addColorStop(1, "#dcebac20");
    context.fillStyle = haze;
    context.strokeStyle = "#e4edb67a";
    context.lineWidth = 1.1;
    context.setLineDash([4, 6]);
    context.beginPath();
    context.arc(selected.x, selected.y, reach, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.setLineDash([]);
  }

  model.food.forEach(pellet => {
    const pulse = .85 + .14 * Math.sin(clock * 3 + pellet.phase);
    context.fillStyle = "#eabd6660";
    context.beginPath();
    context.arc(pellet.x, pellet.y, pellet.size * 4.3 * pulse, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#f1d38c";
    context.beginPath();
    context.arc(pellet.x, pellet.y, pellet.size * 1.85, 0, Math.PI * 2);
    context.fill();
  });
  model.worms.forEach(worm => {
    if (!worm.alive) return;
    const path = [[worm.x, worm.y], ...worm.path];
    context.globalAlpha = inFocus(worm) ? 1 : .16;
    if (birth) {
      context.strokeStyle = LINEAGES[worm.lineage].color + Math.round(birth * 128).toString(16).padStart(2, "0");
      context.lineWidth = 1.4;
      context.beginPath();
      context.arc(worm.x, worm.y, 6 + (1 - birth) * 20, 0, Math.PI * 2);
      context.stroke();
    }
    if (worm.feedFlash > 0) {
      context.strokeStyle = "rgba(238, 215, 148, " + worm.feedFlash * .58 + ")";
      context.lineWidth = 1.2;
      context.beginPath();
      context.arc(worm.x, worm.y, 4 + 17 * (1 - worm.feedFlash), 0, Math.PI * 2);
      context.stroke();
    }
    paintWorm(context, worm, path);
  });
  context.globalAlpha = 1;
  if (selected) {
    context.strokeStyle = "#f2f4d4";
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(selected.x, selected.y, 10, 0, Math.PI * 2);
    context.stroke();
  }
  context.restore();
}

export function drawPortrait(canvas, worm) {
  const { context, width, height } = surface(canvas);
  context.clearRect(0, 0, width, height);
  if (!worm || !width || !height) return;
  context.save();
  context.scale(width / 52, height / 52);
  const glow = context.createRadialGradient(27, 26, 1, 27, 26, 34);
  glow.addColorStop(0, "#5a795170");
  glow.addColorStop(1, "#263d2600");
  context.fillStyle = glow;
  context.fillRect(0, 0, 52, 52);
  const path = Array.from({ length: 19 }, (_, index) => [
    40 - index * 1.67, 22 + Math.sin(index / 3.15 - .5) * 7.5 + index * .42,
  ]);
  paintWorm(context, { ...worm, feedFlash: 0 }, path);
  context.restore();
}

export function drawChart(canvas, history) {
  const { context, width, height } = surface(canvas);
  context.clearRect(0, 0, width, height);
  if (width < 40 || height < 40) return;
  const left = 32;
  const right = width - 23;
  const top = 14;
  const bottom = height - 26;
  const start = history[0].generation;
  const end = history.at(-1).generation;
  const x = generation => left + (generation - start) / Math.max(1, end - start) * (right - left);
  const y = fraction => bottom - fraction * (bottom - top);
  context.font = '11px "IBM Plex Mono", monospace';
  context.textBaseline = "middle";
  context.textAlign = "right";
  for (const tick of [0, .25, .5, .75, 1]) {
    context.fillStyle = "#b4c4b3";
    context.fillText(String(tick * 100), left - 9, y(tick));
    context.strokeStyle = "#3c5141";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(left, y(tick) + .5);
    context.lineTo(right, y(tick) + .5);
    context.stroke();
  }
  context.textAlign = "center";
  context.fillStyle = "#b4c4b3";
  const labelCount = Math.min(end - start, width < 420 ? 4 : 6);
  const labels = labelCount ? Array.from({ length: labelCount + 1 }, (_, i) => Math.round(start + (end - start) * i / labelCount)) : [start];
  labels.forEach(value => context.fillText("G" + value, x(value), bottom + 15));

  for (const { key, color, dash } of TRAITS) {
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = 2;
    context.setLineDash(dash);
    context.beginPath();
    history.forEach(({ generation, genes }, index) => {
      if (index === 0) context.moveTo(x(generation), y(genes[key]));
      else context.lineTo(x(generation), y(genes[key]));
    });
    context.stroke();
    context.setLineDash([]);
    const last = history.at(-1);
    context.beginPath();
    context.arc(x(last.generation), y(last.genes[key]), 3.25, 0, Math.PI * 2);
    context.fill();
  }
}
