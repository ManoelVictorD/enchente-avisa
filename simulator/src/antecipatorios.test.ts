// Testes antecipatórios (A109): metamórfico + golden + combinatorial.
import { describe, expect, it } from "vitest";
import { classifyLevel, DEFAULT_THRESHOLDS } from "./levels.js";

describe("antecipatórios enchente", () => {
  it("metamórfico: nível nunca desce quando a água sobe", () => {
    const ordem = ["NORMAL", "ATENCAO", "ALERTA", "EMERGENCIA"];
    let anterior = 0;
    for (let cm = 0; cm <= 100; cm += 2) {
      const idx = ordem.indexOf(classifyLevel(cm, DEFAULT_THRESHOLDS));
      expect(idx).toBeGreaterThanOrEqual(anterior);
      anterior = idx;
    }
  });
  it("golden: limiares padrão classificam as fronteiras", () => {
    expect(classifyLevel(0, DEFAULT_THRESHOLDS)).toBe("NORMAL");
    expect(classifyLevel(100, DEFAULT_THRESHOLDS)).toBe("EMERGENCIA");
  });
  it("combinatorial: grade de alturas sempre devolve nível válido", () => {
    for (const cm of [0, 10, 25, 40, 60, 80, 120]) {
      expect(["NORMAL", "ATENCAO", "ALERTA", "EMERGENCIA"]).toContain(
        classifyLevel(cm, DEFAULT_THRESHOLDS),
      );
    }
  });
});
