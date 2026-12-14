// enchente-avisa — alertas no WhatsApp (formatação + limitação de envio).
//
// O envio REAL não acontece neste pacote: o WhatsApp não tem API gratuita
// aberta para envio direto do ESP32. O firmware envia por um gateway
// configurado pelo usuário (CallMeBot ou WhatsApp Business Cloud API — ver
// docs/calibracao.md e firmware/src/secrets.h.example). O que vive aqui é
// a DECISÃO de alertar e o TEXTO do alerta — a parte que pode ser testada
// sem hardware e sem conta.
//
// Regras:
// - Escalada (subida de nível): envia na hora, sempre.
// - Repetição do mesmo nível: no máximo 1 vez a cada 15 min (o morador não
//   pode ser soterrado de mensagens — alerta repetido vira ruído e é
//   ignorado quando importa).
// - Descida de nível: 1 mensagem "a água baixou" (sem repetir).
// - FALHA do sensor: 1 mensagem de manutenção, repetida no máximo 1×/hora.
// - O texto nunca inclui dado do usuário além do apelido do local
//   (sanitizado: sem quebras de linha nem caracteres de controle — A11).

import { levelAction, levelLabel, type AlertLevel } from "./levels.js";
import type { TrackerState } from "./tracker.js";

/** Intervalo mínimo entre repetições do mesmo nível (15 min). */
export const REPEAT_INTERVAL_MS = 15 * 60 * 1000;
/** Intervalo mínimo entre repetições de FALHA (60 min). */
export const FAULT_REPEAT_MS = 60 * 60 * 1000;
/** Retentativa de envio não confirmado: backoff curto 30s→45s→60s (teto). */
export const RETRY_INITIAL_MS = 30_000;
export const RETRY_MAX_MS = 60_000;

export interface AlertMessage {
  /** Nível que gerou o alerta. */
  level: TrackerState;
  /** Texto pronto para o WhatsApp. */
  text: string;
  /** Motivo do envio (escalada, repetição, descida, falha, recuperação). */
  reason: "escalada" | "repeticao" | "descida" | "falha" | "recuperacao";
  at: number;
}

/**
 * Sanitiza o apelido do local (ex.: "Casa da Rua das Flores"): tira
 * caracteres de controle e quebras de linha, limita a 60 caracteres e
 * remove espaços nas pontas. Nunca deixa o texto do usuário quebrar o
 * formato da mensagem (A9/A11).
 */
export function sanitizeLocation(raw: unknown): string {
  if (typeof raw !== "string") return "sua casa";
  const cleaned = raw
    .replace(/[^\P{Cc}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return cleaned.length > 0 ? cleaned : "sua casa";
}

function formatTime(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/** Monta o texto do alerta para um nível (sem enviar). */
export function formatAlertText(
  level: AlertLevel,
  waterCm: number,
  location: string,
  nowMs: number,
): string {
  const safeLocation = sanitizeLocation(location);
  const cm = Math.round(waterCm);
  const emoji = level === "EMERGENCIA" ? "🚨" : level === "ALERTA" ? "⚠️" : "💧";
  return (
    `${emoji} ENCHENTE AVISA — ${levelLabel(level).toUpperCase()}\n` +
    `Água em ${safeLocation}: ${cm} cm, às ${formatTime(nowMs)}.\n` +
    `${levelAction(level)}\n` +
    `Defesa Civil: 199 | Bombeiros: 193`
  );
}

export function formatAllClearText(location: string, nowMs: number): string {
  return (
    `✅ ENCHENTE AVISA — água baixou\n` +
    `O nível em ${sanitizeLocation(location)} voltou ao normal às ${formatTime(nowMs)}. ` +
    `Continue acompanhando: a chuva pode voltar.`
  );
}

export function formatFaultText(location: string, nowMs: number): string {
  return (
    `🔧 ENCHENTE AVISA — sensor com falha\n` +
    `O sensor de ${sanitizeLocation(location)} parou de responder às ${formatTime(nowMs)}. ` +
    `Verifique a alimentação e se nada obstrui o ultrassom. ` +
    `Sem leitura, não há alerta de nível — não confie no silêncio.`
  );
}

/**
 * Decide quando enviar. `decide()` NÃO consome o envio: registra a
 * decisão pendente e só `confirmSent()` (após HTTP 2xx no firmware; após
 * exibição, no simulador) consome. Sem confirmação, a mesma decisão é
 * reapresentada com backoff curto (30s→45s→60s), sem esperar a repetição
 * de 15/60 min — alerta decidido não é alerta enviado (auditoria 14/12).
 * Se o estado muda, o pendente é cancelado e o estado novo é avaliado;
 * descida/recuperação só avisam se o alerta original foi confirmado.
 */
export class AlertManager {
  private lastSentByLevel = new Map<AlertLevel, number>();
  private lastFaultSent: number | null = null;
  private lastLevel: TrackerState = "NORMAL";
  private pending: { message: AlertMessage; state: TrackerState } | null = null;
  private nextRetryMs = 0;
  private retryIntervalMs = RETRY_INITIAL_MS;

  private beginPending(message: AlertMessage, state: TrackerState, nowMs: number): AlertMessage[] {
    this.pending = { message, state };
    this.retryIntervalMs = RETRY_INITIAL_MS;
    this.nextRetryMs = nowMs + RETRY_INITIAL_MS;
    return [message];
  }

  /** Consome a decisão pendente — só após envio confirmado (HTTP 2xx). */
  confirmSent(message: AlertMessage, nowMs: number): boolean {
    if (!this.pending || this.pending.message.reason !== message.reason ||
        this.pending.message.level !== message.level) return false;
    const { state } = this.pending;
    if (message.reason === "falha") this.lastFaultSent = nowMs;
    else if (message.reason === "escalada" || message.reason === "repeticao") {
      this.lastSentByLevel.set(state as AlertLevel, nowMs);
    } else {
      this.lastSentByLevel.clear();
      if (message.reason === "recuperacao") this.lastFaultSent = null;
    }
    this.pending = null;
    return true;
  }

  decide(state: TrackerState, waterCm: number | null, location: string, nowMs: number): AlertMessage[] {
    if (this.pending) {
      if (state === this.pending.state) {
        if (nowMs < this.nextRetryMs) { this.lastLevel = state; return []; }
        this.retryIntervalMs = Math.min(RETRY_MAX_MS, this.retryIntervalMs + 15_000);
        this.nextRetryMs = nowMs + this.retryIntervalMs;
        this.lastLevel = state;
        // Texto regenerado com a altura/hora atuais da retentativa.
        const reason = this.pending.message.reason;
        const text = reason === "falha" ? formatFaultText(location, nowMs)
          : reason === "descida" || reason === "recuperacao" ? formatAllClearText(location, nowMs)
          : formatAlertText(state as AlertLevel, waterCm ?? 0, location, nowMs);
        this.pending.message = { ...this.pending.message, text, at: nowMs };
        return [this.pending.message];
      }
      this.pending = null;
    }

    if (state === "FALHA") {
      this.lastLevel = "FALHA";
      if (this.lastFaultSent === null || nowMs - this.lastFaultSent >= FAULT_REPEAT_MS) {
        return this.beginPending(
          { level: "FALHA", text: formatFaultText(location, nowMs), reason: "falha", at: nowMs },
          state, nowMs);
      }
      return [];
    }

    const level = state as AlertLevel;
    const previous = this.lastLevel === "FALHA" ? "NORMAL" : (this.lastLevel as AlertLevel);
    const escalated = levelRankOf(level) > levelRankOf(previous);
    const deescalated = levelRankOf(level) < levelRankOf(previous);
    const lastSent = this.lastSentByLevel.get(level);
    const wasFault = this.lastLevel === "FALHA";
    this.lastLevel = level;

    if (wasFault && level === "NORMAL") {
      if (this.lastFaultSent === null) return [];
      return this.beginPending(
        { level, text: formatAllClearText(location, nowMs), reason: "recuperacao", at: nowMs },
        state, nowMs);
    }
    if (level === "NORMAL") {
      if (deescalated && previous !== "NORMAL" && this.lastSentByLevel.size > 0) {
        return this.beginPending(
          { level, text: formatAllClearText(location, nowMs), reason: "descida", at: nowMs },
          state, nowMs);
      }
      return [];
    }
    if (escalated) {
      return this.beginPending(
        { level, text: formatAlertText(level, waterCm ?? 0, location, nowMs), reason: "escalada", at: nowMs },
        state, nowMs);
    }
    if (lastSent === undefined || nowMs - lastSent >= REPEAT_INTERVAL_MS) {
      return this.beginPending(
        { level, text: formatAlertText(level, waterCm ?? 0, location, nowMs), reason: "repeticao", at: nowMs },
        state, nowMs);
    }
    return [];
  }
}

function levelRankOf(level: AlertLevel): number {
  return ["NORMAL", "ATENCAO", "ALERTA", "EMERGENCIA"].indexOf(level);
}
