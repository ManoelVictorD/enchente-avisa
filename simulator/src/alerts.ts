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
 * Decide quando enviar. Mantém o último envio por nível e o último envio
 * de falha; `decide()` recebe o estado confirmado e devolve as mensagens
 * a enviar agora (0 ou 1). Sem timers internos — o relógio é injetado.
 */
export class AlertManager {
  private lastSentByLevel = new Map<AlertLevel, number>();
  private lastFaultSent: number | null = null;
  private lastLevel: TrackerState = "NORMAL";

  decide(state: TrackerState, waterCm: number | null, location: string, nowMs: number): AlertMessage[] {
    const out: AlertMessage[] = [];

    if (state === "FALHA") {
      if (this.lastFaultSent === null || nowMs - this.lastFaultSent >= FAULT_REPEAT_MS) {
        this.lastFaultSent = nowMs;
        out.push({ level: "FALHA", text: formatFaultText(location, nowMs), reason: "falha", at: nowMs });
      }
      this.lastLevel = "FALHA";
      return out;
    }

    const level = state as AlertLevel;
    if (this.lastLevel === "FALHA" && level === "NORMAL") {
      out.push({
        level,
        text: formatAllClearText(location, nowMs),
        reason: "recuperacao",
        at: nowMs,
      });
      this.lastSentByLevel.clear();
      this.lastLevel = level;
      return out;
    }

    const previous = this.lastLevel === "FALHA" ? "NORMAL" : (this.lastLevel as AlertLevel);
    const escalated = levelRankOf(level) > levelRankOf(previous);
    const deescalated = levelRankOf(level) < levelRankOf(previous);
    const lastSent = this.lastSentByLevel.get(level);

    if (level === "NORMAL") {
      if (deescalated && previous !== "NORMAL") {
        out.push({
          level,
          text: formatAllClearText(location, nowMs),
          reason: "descida",
          at: nowMs,
        });
        this.lastSentByLevel.clear();
      }
    } else if (escalated) {
      this.lastSentByLevel.set(level, nowMs);
      out.push({
        level,
        text: formatAlertText(level, waterCm ?? 0, location, nowMs),
        reason: "escalada",
        at: nowMs,
      });
    } else if (lastSent === undefined || nowMs - lastSent >= REPEAT_INTERVAL_MS) {
      this.lastSentByLevel.set(level, nowMs);
      out.push({
        level,
        text: formatAlertText(level, waterCm ?? 0, location, nowMs),
        reason: "repeticao",
        at: nowMs,
      });
    }

    this.lastLevel = level;
    return out;
  }
}

function levelRankOf(level: AlertLevel): number {
  return ["NORMAL", "ATENCAO", "ALERTA", "EMERGENCIA"].indexOf(level);
}
