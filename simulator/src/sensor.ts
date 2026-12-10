// enchente-avisa — sensor virtual (simulador sem hardware).
//
// Modela a água subindo/descendo na porta do morador sem precisar do
// HC-SR04: chuva (mm/h) vira subida de nível, drenagem vira descida, e o
// sensor devolve a distância com ruído — igual ao hardware real, para a
// lógica ser testada de ponta a ponta no navegador.
//
// O modelo é determinístico quando recebe uma função de ruído (os testes
// passam `() => 0`); no app, o ruído usa Math.random. A leitura crua é a
// distância sensor→água, em cm, com filtro de mediana de 3 amostras — o
// mesmo filtro que o firmware aplica — para o simulador e o firmware
// concordarem sobre o que é "uma leitura".

export interface RainScenario {
  /** Chuva em mm/h (0 = sem chuva). */
  rainMmH: number;
  /** Drenagem em cm/min (escoamento + infiltração). */
  drainCmMin: number;
}

export const SCENARIOS = {
  ceuLimpo: { rainMmH: 0, drainCmMin: 0.6 },
  chuvaFraca: { rainMmH: 12, drainCmMin: 0.25 },
  chuvaForte: { rainMmH: 45, drainCmMin: 0.15 },
  enxurrada: { rainMmH: 110, drainCmMin: 0.05 },
  recuo: { rainMmH: 2, drainCmMin: 0.9 },
} satisfies Record<string, RainScenario>;

/** Chaves de cenário válidas (o app só aceita estas — A9). */
export type ScenarioKey = keyof typeof SCENARIOS;

/** Quantos cm de água 1 mm/h de chuva acrescenta por minuto (área de captação). */
const CM_PER_MM_H_PER_MIN = 0.012;

/** Ruído do HC-SR04: ±1,5 cm em leitura estável. */
export const SENSOR_NOISE_CM = 1.5;

export class VirtualSensor {
  private waterCm: number;
  private readonly noise: () => number;
  private readonly history: number[] = [];

  constructor(
    private readonly sensorHeightCm: number,
    initialWaterCm = 0,
    noise: () => number = () => (Math.random() * 2 - 1) * SENSOR_NOISE_CM,
  ) {
    this.waterCm = Math.min(Math.max(initialWaterCm, 0), sensorHeightCm);
    this.noise = noise;
  }

  get water(): number {
    return this.waterCm;
  }

  setWater(cm: number): void {
    this.waterCm = Math.min(Math.max(cm, 0), this.sensorHeightCm);
  }

  /** Avança a simulação em `dtMin` minutos com o cenário dado. */
  step(scenario: RainScenario, dtMin: number): void {
    if (!Number.isFinite(dtMin) || dtMin <= 0) return;
    const rise = scenario.rainMmH * CM_PER_MM_H_PER_MIN * dtMin;
    const fall = scenario.drainCmMin * dtMin;
    this.setWater(this.waterCm + rise - fall);
  }

  /**
   * Lê a distância sensor→água (cm), com ruído e mediana de 3 amostras.
   * Retorna `null` quando o sensor falha (o app injeta falhas para testar
   * o estado FALHA; aqui a falha é simulada por `failNext`).
   */
  private failNextCount = 0;

  /** Faz as próximas `n` leituras falharem (simula sensor obstruído). */
  injectFault(n: number): void {
    this.failNextCount = Math.max(0, Math.floor(n));
  }

  readDistanceCm(): number | null {
    if (this.failNextCount > 0) {
      this.failNextCount -= 1;
      return null;
    }
    const sample = (): number =>
      this.sensorHeightCm - this.waterCm + this.noise();
    const samples = [sample(), sample(), sample()].sort((a, b) => a - b);
    const median = samples[Math.floor(samples.length / 2)] ?? 0;
    this.history.push(median);
    if (this.history.length > 600) this.history.shift();
    return median;
  }

  /** Últimas leituras (para o gráfico do painel). */
  get readings(): readonly number[] {
    return this.history;
  }
}
