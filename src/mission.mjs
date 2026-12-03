export const STAGES = [
  {
    name: "Seca",
    habitat: "escassez",
    action: "Entrar na seca",
    goal: "Passe uma rodada inteira na Escassez. A geração seguinte precisa herdar mais Economia.",
    survivors: 36,
    metric: "Economia acima da inicial",
    minimum: 8,
    rounds: 1,
    score: ({ economy }) => economy,
  },
  {
    name: "Recuperação",
    habitat: "abundancia",
    action: "Trazer a chuva",
    goal: "Traga alimento de volta. Mantenha a sobrevivência e a coleta por duas rodadas seguidas na Abundância.",
    survivors: 44,
    metric: "Alimentos por verme",
    minimum: 5.5,
    rounds: 2,
    score: ({ foodPerWorm }) => foodPerWorm,
  },
];

export function newExpedition() {
  return { stage: 0, streak: 0, report: null, completed: [] };
}

export function recordExpeditionRound(expedition, eligible, round) {
  const stage = STAGES[expedition.stage];
  if (!stage) return null;
  expedition.report = eligible ? round : null;
  const passed = eligible && round.survivors >= stage.survivors && stage.score(round) >= stage.minimum;
  expedition.streak = passed ? expedition.streak + 1 : 0;
  if (expedition.streak < stage.rounds) return null;

  expedition.completed.push(round);
  expedition.stage++;
  expedition.report = null;
  expedition.streak = 0;
  return stage;
}
