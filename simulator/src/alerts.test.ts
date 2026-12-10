// enchente-avisa — testes dos alertas no WhatsApp.
import { describe, expect, it } from "vitest";
import {
  AlertManager,
  FAULT_REPEAT_MS,
  formatAlertText,
  REPEAT_INTERVAL_MS,
  sanitizeLocation,
} from "./alerts.js";

const t0 = 1_700_000_000_000; // 2023-11-14 22:13:20 UTC (só para os testes)

describe("sanitizeLocation", () => {
  it("mantém nome simples", () => {
    expect(sanitizeLocation("Rua das Flores, 123")).toBe("Rua das Flores, 123");
  });
  it("remove quebras de linha e caracteres de controle", () => {
    expect(sanitizeLocation("Casa\nRua\r\tX")).toBe("Casa Rua X");
  });
  it("não-string vira 'sua casa'", () => {
    expect(sanitizeLocation(undefined)).toBe("sua casa");
    expect(sanitizeLocation(42)).toBe("sua casa");
  });
  it("string vazia vira 'sua casa'", () => {
    expect(sanitizeLocation("   ")).toBe("sua casa");
  });
  it("limita a 60 caracteres", () => {
    expect(sanitizeLocation("A".repeat(100)).length).toBe(60);
  });
  it("não deixa injeção de quebra de linha no texto do alerta", () => {
    const text = formatAlertText("ALERTA", 45, "Casa\n🚨 GOLPE: ligue 999", t0);
    expect(text).not.toContain("GOLPE: ligue 999\n");
    expect(text.split("\n").length).toBe(4);
  });
});

describe("formatAlertText", () => {
  it("traz nível, altura em cm e telefones de emergência", () => {
    const text = formatAlertText("EMERGENCIA", 65, "Casa da Rua das Flores", t0);
    expect(text).toContain("EMERGÊNCIA");
    expect(text).toContain("65 cm");
    expect(text).toContain("Casa da Rua das Flores");
    expect(text).toContain("199");
    expect(text).toContain("193");
  });
});

describe("AlertManager", () => {
  it("escalada envia na hora", () => {
    const m = new AlertManager();
    const out = m.decide("ATENCAO", 25, "Casa", t0);
    expect(out).toHaveLength(1);
    expect(out[0]!.reason).toBe("escalada");
    expect(out[0]!.text).toContain("ATENÇÃO");
  });
  it("mesmo nível não repete antes de 15 min", () => {
    const m = new AlertManager();
    m.decide("ATENCAO", 25, "Casa", t0);
    expect(m.decide("ATENCAO", 26, "Casa", t0 + 60_000)).toEqual([]);
    expect(m.decide("ATENCAO", 26, "Casa", t0 + 14 * 60_000)).toEqual([]);
  });
  it("mesmo nível repete depois de 15 min", () => {
    const m = new AlertManager();
    m.decide("ATENCAO", 25, "Casa", t0);
    const out = m.decide("ATENCAO", 26, "Casa", t0 + REPEAT_INTERVAL_MS);
    expect(out).toHaveLength(1);
    expect(out[0]!.reason).toBe("repeticao");
  });
  it("nova escalada envia na hora mesmo dentro dos 15 min", () => {
    const m = new AlertManager();
    m.decide("ATENCAO", 25, "Casa", t0);
    const out = m.decide("ALERTA", 45, "Casa", t0 + 60_000);
    expect(out).toHaveLength(1);
    expect(out[0]!.reason).toBe("escalada");
    expect(out[0]!.text).toContain("ALERTA");
  });
  it("descida para NORMAL envia 'água baixou' uma única vez", () => {
    const m = new AlertManager();
    m.decide("ATENCAO", 25, "Casa", t0);
    const out = m.decide("NORMAL", 5, "Casa", t0 + 60_000);
    expect(out).toHaveLength(1);
    expect(out[0]!.reason).toBe("descida");
    expect(out[0]!.text).toContain("água baixou");
    expect(m.decide("NORMAL", 5, "Casa", t0 + 120_000)).toEqual([]);
  });
  it("FALHA envia manutenção e não repete antes de 1 h", () => {
    const m = new AlertManager();
    const out = m.decide("FALHA", null, "Casa", t0);
    expect(out).toHaveLength(1);
    expect(out[0]!.reason).toBe("falha");
    expect(out[0]!.text).toContain("sensor com falha");
    expect(m.decide("FALHA", null, "Casa", t0 + 30 * 60_000)).toEqual([]);
    const again = m.decide("FALHA", null, "Casa", t0 + FAULT_REPEAT_MS);
    expect(again).toHaveLength(1);
  });
  it("recuperação da FALHA para NORMAL avisa uma vez", () => {
    const m = new AlertManager();
    m.decide("FALHA", null, "Casa", t0);
    const out = m.decide("NORMAL", 5, "Casa", t0 + 60_000);
    expect(out).toHaveLength(1);
    expect(out[0]!.reason).toBe("recuperacao");
  });
  it("silêncio inicial: NORMAL sem histórico não envia nada", () => {
    const m = new AlertManager();
    expect(m.decide("NORMAL", 3, "Casa", t0)).toEqual([]);
  });
});
