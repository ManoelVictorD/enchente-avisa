// enchente-avisa — máquina de estados do nível de água (debounce + falha).
//
// Uma única leitura fora da curva não pode disparar alerta: o ultrassom
// erra (eco em objeto passando, respingo, inseto). A transição de nível só
// é confirmada depois de N leituras consecutivas apontando o mesmo nível
// (padrão: 3 leituras a 1 Hz = 3 s). A histerese (levels.ts) impede o
// pisca-pisca; o debounce impede o falso positivo.
//
// Falha do sensor (fail-closed, A10/A30): leitura inválida (sem eco,
// distância fora da faixa do sensor, NaN) 3 vezes seguidas → estado FALHA.
// Em FALHA o sistema NÃO afirma "normal" — buzzer intermitente, painel em
// vermelho e mensagem de manutenção. Uma leitura válida tira da FALHA.

import {
  type AlertLevel,
  applyHysteresis,
  classifyLevel,
  DEFAULT_HYSTERESIS_CM,
  type LevelThresholds,
  DEFAULT_THRESHOLDS,
} from "./levels.js";

export type TrackerState = AlertLevel | "FALHA";

/** Leitura validada do sensor: distância em cm ou `null` quando inválida. */
export function validateDistanceCm(
  distanceCm: unknown,
  sensorHeightCm: number,
): number | null {
  if (typeof distanceCm !== "number" || !Number.isFinite(distanceCm)) return null;
  // HC-SR04: alcance útil 2–400 cm. Fora disso é erro de eco, não água.
  if (distanceCm < 2 || distanceCm > 400) return null;
  if (sensorHeightCm <= 0 || sensorHeightCm > 400) return null;
  return distanceCm;
}

/** Converte distância medida (sensor→superfície) em altura de água. */
export function distanceToWaterCm(distanceCm: number, sensorHeightCm: number): number {
  const water = sensorHeightCm - distanceCm;
  return Math.min(Math.max(water, 0), sensorHeightCm);
}

export interface TrackerOptions {
  thresholds?: LevelThresholds;
  hysteresisCm?: number;
  /** Leituras consecutivas para confirmar uma transição (padrão: 3). */
  confirmReadings?: number;
  /** Leituras inválidas consecutivas para entrar em FALHA (padrão: 3). */
  faultReadings?: number;
}

export interface TrackerEvent {
  type: "level" | "fault" | "recovered";
  from: TrackerState;
  to: TrackerState;
  waterCm: number | null;
  at: number;
}

/**
 * Acompanha o nível confirmado. `feed()` recebe a distância crua do sensor
 * (ou `null` quando a leitura falhou) e retorna os eventos de transição.
 * O relógio é injetado (`nowMs`) para o código ser testável sem timers.
 */
export class LevelTracker {
  private readonly thresholds: LevelThresholds;
  private readonly hysteresisCm: number;
  private readonly confirmReadings: number;
  private readonly faultReadings: number;

  private state: TrackerState = "NORMAL";
  /** Nível candidato aguardando confirmação + contagem. */
  private pendingLevel: AlertLevel | null = null;
  private pendingCount = 0;
  private invalidStreak = 0;

  constructor(
    private readonly sensorHeightCm: number,
    options: TrackerOptions = {},
  ) {
    this.thresholds = options.thresholds ?? DEFAULT_THRESHOLDS;
    this.hysteresisCm = options.hysteresisCm ?? DEFAULT_HYSTERESIS_CM;
    this.confirmReadings = Math.max(1, Math.floor(options.confirmReadings ?? 3));
    this.faultReadings = Math.max(1, Math.floor(options.faultReadings ?? 3));
  }

  get current(): TrackerState {
    return this.state;
  }

  /** Altura de água da última leitura válida (null se nunca houve). */
  lastWaterCm: number | null = null;

  feed(distanceCm: number | null, nowMs: number): TrackerEvent[] {
    const events: TrackerEvent[] = [];
    const valid = distanceCm === null ? null : validateDistanceCm(distanceCm, this.sensorHeightCm);
    if (valid === null) {
      this.invalidStreak += 1;
      this.pendingLevel = null;
      this.pendingCount = 0;
      if (this.state !== "FALHA" && this.invalidStreak >= this.faultReadings) {
        events.push(this.transition("FALHA", null, nowMs, "fault"));
      }
      return events;
    }
    this.invalidStreak = 0;
    const waterCm = distanceToWaterCm(valid, this.sensorHeightCm);
    this.lastWaterCm = waterCm;

    if (this.state === "FALHA") {
      // Uma leitura válida tira da FALHA — volta ao nível classificado.
      const level = classifyLevel(waterCm, this.thresholds);
      events.push(this.transition(level, waterCm, nowMs, "recovered"));
      this.pendingLevel = null;
      this.pendingCount = 0;
      return events;
    }

    const candidate = applyHysteresis(
      this.state as AlertLevel,
      waterCm,
      this.thresholds,
      this.hysteresisCm,
    );
    if (candidate === this.state) {
      this.pendingLevel = null;
      this.pendingCount = 0;
      return events;
    }
    if (this.pendingLevel === candidate) {
      this.pendingCount += 1;
    } else {
      this.pendingLevel = candidate;
      this.pendingCount = 1;
    }
    if (this.pendingCount >= this.confirmReadings) {
      events.push(this.transition(candidate, waterCm, nowMs));
      this.pendingLevel = null;
      this.pendingCount = 0;
    }
    return events;
  }

  private transition(
    to: TrackerState,
    waterCm: number | null,
    nowMs: number,
    type: TrackerEvent["type"] = "level",
  ): TrackerEvent {
    const event: TrackerEvent = { type, from: this.state, to, waterCm, at: nowMs };
    this.state = to;
    return event;
  }
}
