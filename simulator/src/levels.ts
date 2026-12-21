// enchente-avisa — classificação de nível de água e histerese.
//
// O sensor ultrassônico fica instalado a uma altura fixa H acima do piso
// (ex.: 300 cm). O nível da água em cm é `H - distância medida`. Os limiares
// são alturas de água na porta do morador — não distâncias do sensor —
// porque é a altura da água que decide o que fazer (tirar o carro, subir
// os móveis, sair de casa).
//
// Níveis (padrão, configurável na instalação — ver docs/calibracao.md):
//   NORMAL     < 20 cm — água na rua, sem risco imediato na porta
//   ATENÇÃO    ≥ 20 cm — água chegando à soleira; preparar
//   ALERTA     ≥ 40 cm — água entrando; tirar carro e documentos
//   EMERGÊNCIA ≥ 60 cm — risco à vida; sair e acionar a Defesa Civil
//
// Histerese (5 cm): a subida de nível é imediata (segurança primeiro), mas
// a descida só acontece quando a água baixa `limiar - histerese`. Sem isso,
// a água oscilando em cima do limiar faria o alerta piscar e o WhatsApp
// disparar a cada minuto — o morador aprende a ignorar, e o alerta morre.

export type AlertLevel = "NORMAL" | "ATENCAO" | "ALERTA" | "EMERGENCIA";

export interface LevelThresholds {
  /** Água (cm) a partir da qual entra ATENÇÃO. */
  atencao: number;
  /** Água (cm) a partir da qual entra ALERTA. */
  alerta: number;
  /** Água (cm) a partir da qual entra EMERGÊNCIA. */
  emergencia: number;
}

export const DEFAULT_THRESHOLDS: LevelThresholds = Object.freeze({
  atencao: 20,
  alerta: 40,
  emergencia: 60,
}) as LevelThresholds;

/** Histerese padrão em cm (ver docs/calibracao.md). */
export const DEFAULT_HYSTERESIS_CM = 5;

/** Altura máxima de água que o sistema representa (sensor a 300 cm). */
export const MAX_WATER_CM = 300;

/** Ordem dos níveis, do mais baixo ao mais alto. */
export const LEVEL_ORDER: readonly AlertLevel[] = [
  "NORMAL",
  "ATENCAO",
  "ALERTA",
  "EMERGENCIA",
] as const;

export function levelRank(level: AlertLevel): number {
  return LEVEL_ORDER.indexOf(level);
}

/**
 * Valida um conjunto de limiares. Retorna a lista de problemas (vazia =
 * válido). Limiares têm que ser finitos, positivos, estritamente crescentes
 * e caber na altura do sensor.
 */
export function validateThresholds(
  t: LevelThresholds,
  maxCm: number = MAX_WATER_CM,
): string[] {
  const problems: string[] = [];
  for (const [name, value] of [
    ["atencao", t.atencao],
    ["alerta", t.alerta],
    ["emergencia", t.emergencia],
  ] as const) {
    if (!Number.isFinite(value)) problems.push(`${name} não é um número finito`);
    else if (value <= 0) problems.push(`${name} tem que ser maior que 0 cm`);
    else if (value >= maxCm) problems.push(`${name} tem que ser menor que ${maxCm} cm`);
  }
  if (t.atencao >= t.alerta) problems.push("atencao tem que ser menor que alerta");
  if (t.alerta >= t.emergencia) problems.push("alerta tem que ser menor que emergencia");
  return problems;
}

/**
 * Classifica o nível da água sem histerese (função pura, usada nos testes
 * de fronteira e como base da máquina de estados). Valores fora da faixa
 * [0, maxCm] são presos à faixa. Valor não-finito (NaN/infinito) lança
 * RangeError: é falha do sensor, nunca "NORMAL" (fail-closed).
 */
export function classifyLevel(
  waterCm: number,
  thresholds: LevelThresholds = DEFAULT_THRESHOLDS,
): AlertLevel {
  // Fail-closed (auditoria 14/12): leitura nao-finita e FALHA do sensor,
  // nunca NORMAL. Quem chama valida a distancia antes (tracker.ts);
  // aqui o erro e explicito em vez de um nivel tranquilizador falso.
  if (!Number.isFinite(waterCm)) throw new RangeError("leitura nao-finita: falha do sensor");
  const cm = Math.min(Math.max(waterCm, 0), MAX_WATER_CM);
  if (cm >= thresholds.emergencia) return "EMERGENCIA";
  if (cm >= thresholds.alerta) return "ALERTA";
  if (cm >= thresholds.atencao) return "ATENCAO";
  return "NORMAL";
}

/**
 * Aplica histerese na transição de nível. A subida é imediata; a descida
 * exige que a água caia abaixo de `limiar - histereseCm`.
 *
 * Ex.: em ALERTA (limiar 40, histerese 5), a água precisa baixar de 35 cm
 * para voltar a ATENÇÃO. Em 37 cm continua ALERTA.
 */
export function applyHysteresis(
  current: AlertLevel,
  waterCm: number,
  thresholds: LevelThresholds = DEFAULT_THRESHOLDS,
  hysteresisCm: number = DEFAULT_HYSTERESIS_CM,
): AlertLevel {
  const target = classifyLevel(waterCm, thresholds);
  if (levelRank(target) >= levelRank(current)) return target; // subida: imediata
  // Descida: cada nível só é abandonado quando a água cai abaixo de
  // `limiar - histerese`. Classificar com os limiares deslocados para baixo
  // respeita a banda de cada nível intermediário (ex.: de EMERGÊNCIA com
  // 37 cm de água, o estado correto é ALERTA — não ATENÇÃO — porque 37 cm
  // ainda está acima de 40 − 5 = 35 cm).
  const shifted: LevelThresholds = {
    atencao: thresholds.atencao - hysteresisCm,
    alerta: thresholds.alerta - hysteresisCm,
    emergencia: thresholds.emergencia - hysteresisCm,
  };
  const held = classifyLevel(waterCm, shifted);
  // Histerese maior que o espaçamento entre limiares desloca os limiares
  // para abaixo de zero e a classificação deslocada pode passar do nível
  // atual (fuzz 21/12/2026: limiares 5/10/15, ATENÇÃO, 0 cm, histerese 10
  // resultava em ALERTA). Descida nunca sobe: o teto é o nível atual.
  return levelRank(held) > levelRank(current) ? current : held;
}

/** Rótulo em pt-BR para exibição. */
export function levelLabel(level: AlertLevel): string {
  switch (level) {
    case "NORMAL":
      return "Normal";
    case "ATENCAO":
      return "Atenção";
    case "ALERTA":
      return "Alerta";
    case "EMERGENCIA":
      return "Emergência";
  }
}

/** Ação recomendada ao morador para cada nível (texto curto, didático). */
export function levelAction(level: AlertLevel): string {
  switch (level) {
    case "NORMAL":
      return "Água sob controle. Mantenha o sensor ligado e acompanhe a chuva.";
    case "ATENCAO":
      return "Água chegando à soleira. Tire o carro da rua, suba documentos e eletrônicos, e avise os vizinhos.";
    case "ALERTA":
      return "Água entrando no imóvel. Desligue a energia no quadro, suba móveis e documentos e prepare-se para sair.";
    case "EMERGENCIA":
      return "Risco à vida. Saia agora para local alto e seguro e ligue 199 (Defesa Civil) ou 193 (Bombeiros). Não atravesse água corrente.";
  }
}
