// enchente-avisa — testes da classificação de nível e da histerese.
import { describe, expect, it } from "vitest";
import {
  applyHysteresis,
  classifyLevel,
  DEFAULT_THRESHOLDS,
  levelAction,
  levelLabel,
  validateThresholds,
} from "./levels.js";

describe("classifyLevel — fronteiras", () => {
  it("0 cm é NORMAL", () => {
    expect(classifyLevel(0)).toBe("NORMAL");
  });
  it("19,9 cm ainda é NORMAL; 20 cm é ATENÇÃO", () => {
    expect(classifyLevel(19.9)).toBe("NORMAL");
    expect(classifyLevel(20)).toBe("ATENCAO");
  });
  it("39,9 cm é ATENÇÃO; 40 cm é ALERTA", () => {
    expect(classifyLevel(39.9)).toBe("ATENCAO");
    expect(classifyLevel(40)).toBe("ALERTA");
  });
  it("59,9 cm é ALERTA; 60 cm é EMERGÊNCIA", () => {
    expect(classifyLevel(59.9)).toBe("ALERTA");
    expect(classifyLevel(60)).toBe("EMERGENCIA");
  });
  it("acima do teto do sensor continua EMERGÊNCIA", () => {
    expect(classifyLevel(500)).toBe("EMERGENCIA");
  });
  it("valor negativo não quebra — vira NORMAL", () => {
    expect(classifyLevel(-5)).toBe("NORMAL");
  });
  it("NaN é falha do sensor — nunca NORMAL (fail-closed)", () => {
    expect(() => classifyLevel(Number.NaN)).toThrow(RangeError);
    expect(() => classifyLevel(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
  it("limiares customizados são respeitados", () => {
    const t = { atencao: 10, alerta: 25, emergencia: 50 };
    expect(classifyLevel(24, t)).toBe("ATENCAO");
    expect(classifyLevel(25, t)).toBe("ALERTA");
    expect(classifyLevel(50, t)).toBe("EMERGENCIA");
  });
});

describe("validateThresholds", () => {
  it("padrão é válido", () => {
    expect(validateThresholds(DEFAULT_THRESHOLDS)).toEqual([]);
  });
  it("rejeita limiar fora de ordem", () => {
    const problems = validateThresholds({ atencao: 40, alerta: 40, emergencia: 60 });
    expect(problems.length).toBeGreaterThan(0);
  });
  it("rejeita valor não finito e não positivo", () => {
    expect(validateThresholds({ atencao: Number.NaN, alerta: 40, emergencia: 60 }).length).toBeGreaterThan(0);
    expect(validateThresholds({ atencao: 0, alerta: 40, emergencia: 60 }).length).toBeGreaterThan(0);
  });
  it("rejeita limiar acima da altura do sensor", () => {
    expect(
      validateThresholds({ atencao: 20, alerta: 40, emergencia: 400 }, 300).length,
    ).toBeGreaterThan(0);
  });
});

describe("applyHysteresis", () => {
  it("subida é imediata (sem esperar a água baixar)", () => {
    expect(applyHysteresis("NORMAL", 45)).toBe("ALERTA");
    expect(applyHysteresis("ATENCAO", 61)).toBe("EMERGENCIA");
  });
  it("descida exige água abaixo do limiar menos a histerese", () => {
    // Em ALERTA (limiar 40, histerese 5): 37 cm continua ALERTA.
    expect(applyHysteresis("ALERTA", 37)).toBe("ALERTA");
    expect(applyHysteresis("ALERTA", 34.9)).toBe("ATENCAO");
  });
  it("descida de EMERGÊNCIA para ALERTA respeita a banda", () => {
    expect(applyHysteresis("EMERGENCIA", 56)).toBe("EMERGENCIA");
    expect(applyHysteresis("EMERGENCIA", 54.9)).toBe("ALERTA");
  });
  it("descida de vários níveis respeita cada banda intermediária", () => {
    // Água caiu de 60+ para 37 cm: fica em ALERTA (37 >= 40 - 5).
    expect(applyHysteresis("EMERGENCIA", 37)).toBe("ALERTA");
    // Água caiu para 12 cm: NORMAL (12 < 20 - 5).
    expect(applyHysteresis("EMERGENCIA", 12)).toBe("NORMAL");
  });
  it("oscilação em cima do limiar não pisca o nível", () => {
    let state = applyHysteresis("NORMAL", 20);
    expect(state).toBe("ATENCAO");
    // Água oscila 19 ↔ 21: o estado fica em ATENÇÃO.
    state = applyHysteresis(state, 19);
    expect(state).toBe("ATENCAO");
    state = applyHysteresis(state, 21);
    expect(state).toBe("ATENCAO");
    state = applyHysteresis(state, 14.9);
    expect(state).toBe("NORMAL");
  });
  it("histerese zero volta a classificar direto", () => {
    expect(applyHysteresis("ALERTA", 39.9, DEFAULT_THRESHOLDS, 0)).toBe("ATENCAO");
  });
  it("descida nunca sobe acima do nível atual (contraexemplo do fuzz)", () => {
    // Limiares 5/10/15 com histerese 10 deslocam os limiares para -5/0/5;
    // sem o teto, 0 cm em ATENÇÃO classificava como ALERTA.
    const thresholds = { atencao: 5, alerta: 10, emergencia: 15 };
    expect(applyHysteresis("ATENCAO", 0, thresholds, 10)).toBe("ATENCAO");
    expect(applyHysteresis("NORMAL", 0, thresholds, 10)).toBe("NORMAL");
  });
});

describe("rótulos e ações", () => {
  it("todo nível tem rótulo e ação em pt-BR", () => {
    for (const level of ["NORMAL", "ATENCAO", "ALERTA", "EMERGENCIA"] as const) {
      expect(levelLabel(level).length).toBeGreaterThan(0);
      expect(levelAction(level).length).toBeGreaterThan(20);
    }
  });
  it("emergência cita a Defesa Civil (199)", () => {
    expect(levelAction("EMERGENCIA")).toContain("199");
  });
});
