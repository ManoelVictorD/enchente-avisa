// fuzz-levels.ts — fuzzing da classificação de nível de água (A46, baseline v2.9).
//
// Entrada NÃO CONFIÁVEL: leituras do sensor ultrassônico (ruído, valores
// fora da faixa, NaN) e limiares de instalação. A propriedade prova que
// `classifyLevel` / `applyHysteresis` / `validateThresholds` nunca lançam
// exceção e respeitam o contrato documentado em `src/levels.ts`: a
// classificação é monotônica no nível da água, a histerese nunca deixa o
// nível sair do intervalo entre o alvo e o nível atual, e limiares válidos
// passam na validação.
// Erros de validação documentados: leitura não-finita classifica como
// NORMAL; valores fora de [0, 300] são presos à faixa; limiar inválido
// devolve a lista de problemas — nunca exceção.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  applyHysteresis,
  classifyLevel,
  levelRank,
  validateThresholds,
} from "../src/levels.js";
import type { AlertLevel, LevelThresholds } from "../src/levels.js";

const RUNS = Number(
  (
    globalThis as {
      process?: { env?: Record<string, string | undefined> };
    }
  ).process?.env?.["FUZZ_RUNS"] ?? 1000,
);

const LEVELS: readonly AlertLevel[] = ["NORMAL", "ATENCAO", "ALERTA", "EMERGENCIA"];

/** Limiares válidos: positivos, estritamente crescentes, abaixo de 300 cm. */
const thresholdsArb = fc
  .integer({ min: 5, max: 90 })
  .chain((atencao) =>
    fc
      .integer({ min: atencao + 5, max: 200 })
      .chain((alerta) =>
        fc
          .integer({ min: alerta + 5, max: 299 })
          .map((emergencia) => ({ atencao, alerta, emergencia })),
      ),
  );

const waterArb = fc.oneof(
  fc.double({ noNaN: true, min: -1000, max: 1000 }),
  fc.constant(Number.NaN),
  fc.constant(Number.POSITIVE_INFINITY),
  fc.constant(Number.NEGATIVE_INFINITY),
);

describe("fuzzing da classificação de nível (A46)", () => {
  it("limiares válidos passam na validação", () => {
    fc.assert(
      fc.property(thresholdsArb, (thresholds: LevelThresholds) => {
        expect(validateThresholds(thresholds)).toEqual([]);
      }),
      { numRuns: RUNS },
    );
  });

  it("classificação é monotônica e nunca sai do conjunto de níveis", () => {
    fc.assert(
      fc.property(
        thresholdsArb,
        fc
          .tuple(
            fc.double({ noNaN: true, min: -1000, max: 1000 }),
            fc.double({ noNaN: true, min: -1000, max: 1000 }),
          )
          .map(([a, b]) => (a <= b ? [a, b] : [b, a])),
        (thresholds: LevelThresholds, [low, high]) => {
          const lowLevel = classifyLevel(low, thresholds);
          const highLevel = classifyLevel(high, thresholds);
          expect(LEVELS).toContain(lowLevel);
          expect(LEVELS).toContain(highLevel);
          expect(levelRank(lowLevel)).toBeLessThanOrEqual(levelRank(highLevel));
          expect(classifyLevel(Number.NaN, thresholds)).toBe("NORMAL");
          expect(classifyLevel(-50, thresholds)).toBe("NORMAL");
          expect(classifyLevel(300, thresholds)).toBe("EMERGENCIA");
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("histerese nunca lança e mantém o nível entre o alvo e o atual", () => {
    fc.assert(
      fc.property(
        thresholdsArb,
        fc.constantFrom("NORMAL", "ATENCAO", "ALERTA", "EMERGENCIA"),
        waterArb,
        fc.integer({ min: 0, max: 10 }),
        (thresholds: LevelThresholds, current: AlertLevel, water: number, hysteresis: number) => {
          const result = applyHysteresis(current, water, thresholds, hysteresis);
          const target = classifyLevel(water, thresholds);
          expect(LEVELS).toContain(result);
          expect(levelRank(result)).toBeGreaterThanOrEqual(
            Math.min(levelRank(target), levelRank(current)),
          );
          expect(levelRank(result)).toBeLessThanOrEqual(
            Math.max(levelRank(target), levelRank(current)),
          );
        },
      ),
      { numRuns: RUNS },
    );
  });
});
