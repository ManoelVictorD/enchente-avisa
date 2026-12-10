// enchente-avisa — testes do rastreador de nível (debounce + falha).
import { describe, expect, it } from "vitest";
import { distanceToWaterCm, LevelTracker, validateDistanceCm } from "./tracker.js";

const H = 300; // altura do sensor em cm
const t0 = 1_700_000_000_000;

function feedDistances(tracker: LevelTracker, distances: (number | null)[], start = t0): void {
  distances.forEach((d, i) => tracker.feed(d, start + i * 1000));
}

describe("validateDistanceCm", () => {
  it("aceita leitura dentro do alcance do HC-SR04", () => {
    expect(validateDistanceCm(240, H)).toBe(240);
  });
  it("rejeita NaN, string e undefined", () => {
    expect(validateDistanceCm(Number.NaN, H)).toBeNull();
    expect(validateDistanceCm("240", H)).toBeNull();
    expect(validateDistanceCm(undefined, H)).toBeNull();
  });
  it("rejeita fora do alcance útil (2–400 cm)", () => {
    expect(validateDistanceCm(1, H)).toBeNull();
    expect(validateDistanceCm(401, H)).toBeNull();
  });
  it("rejeita altura de sensor inválida", () => {
    expect(validateDistanceCm(240, 0)).toBeNull();
    expect(validateDistanceCm(240, 500)).toBeNull();
  });
});

describe("distanceToWaterCm", () => {
  it("água = altura do sensor menos distância", () => {
    expect(distanceToWaterCm(280, H)).toBe(20);
    expect(distanceToWaterCm(240, H)).toBe(60);
  });
  it("distância maior que a altura não dá água negativa", () => {
    expect(distanceToWaterCm(320, H)).toBe(0);
  });
});

describe("LevelTracker — debounce", () => {
  it("uma leitura isolada acima do limiar NÃO muda o nível", () => {
    const tracker = new LevelTracker(H);
    const events = tracker.feed(275, t0); // 25 cm → ATENÇÃO
    expect(tracker.current).toBe("NORMAL");
    expect(events).toEqual([]);
  });
  it("3 leituras consecutivas confirmam a subida", () => {
    const tracker = new LevelTracker(H);
    tracker.feed(275, t0);
    tracker.feed(274, t0 + 1000);
    const events = tracker.feed(273, t0 + 2000);
    expect(tracker.current).toBe("ATENCAO");
    expect(events).toHaveLength(1);
    expect(events[0]!.from).toBe("NORMAL");
    expect(events[0]!.to).toBe("ATENCAO");
    expect(events[0]!.waterCm).toBeCloseTo(27, 0);
  });
  it("leitura que volta ao normal zera o contador de confirmação", () => {
    const tracker = new LevelTracker(H);
    tracker.feed(275, t0);
    tracker.feed(275, t0 + 1000);
    tracker.feed(295, t0 + 2000); // 5 cm — voltou ao normal
    tracker.feed(275, t0 + 3000);
    tracker.feed(275, t0 + 4000);
    expect(tracker.current).toBe("NORMAL");
    tracker.feed(275, t0 + 5000);
    expect(tracker.current).toBe("ATENCAO");
  });
  it("histerese + debounce: oscilação em cima do limiar não confirma descida", () => {
    const tracker = new LevelTracker(H);
    feedDistances(tracker, [275, 274, 273]); // confirma ATENÇÃO
    expect(tracker.current).toBe("ATENCAO");
    // Água oscila 19 cm (abaixo do limiar, acima de 20 − 5 = 15): fica.
    feedDistances(tracker, [281, 281, 281, 281], t0 + 10_000);
    expect(tracker.current).toBe("ATENCAO");
    // Água cai para 14 cm: volta a NORMAL após confirmar.
    feedDistances(tracker, [286, 286, 286], t0 + 20_000);
    expect(tracker.current).toBe("NORMAL");
  });
});

describe("LevelTracker — falha do sensor (fail-closed)", () => {
  it("3 leituras inválidas seguidas entram em FALHA", () => {
    const tracker = new LevelTracker(H);
    feedDistances(tracker, [280, 280, 280]); // ATENÇÃO confirmada
    expect(tracker.current).toBe("ATENCAO");
    tracker.feed(null, t0 + 10_000);
    expect(tracker.current).toBe("ATENCAO");
    tracker.feed(null, t0 + 11_000);
    const faultEvents = tracker.feed(null, t0 + 12_000);
    expect(tracker.current).toBe("FALHA");
    expect(faultEvents).toHaveLength(1);
    expect(faultEvents[0]!.type).toBe("fault");
  });
  it("em FALHA nunca se afirma NORMAL — e a recuperação volta ao nível real", () => {
    const tracker = new LevelTracker(H);
    feedDistances(tracker, [null, null, null]);
    expect(tracker.current).toBe("FALHA");
    // Leitura válida com 60 cm de água: recupera direto em EMERGÊNCIA.
    const events = tracker.feed(240, t0 + 10_000);
    expect(tracker.current).toBe("EMERGENCIA");
    expect(events[0]!.type).toBe("recovered");
  });
  it("distância fora da faixa conta como leitura inválida", () => {
    const tracker = new LevelTracker(H);
    feedDistances(tracker, [500, 500, 500]);
    expect(tracker.current).toBe("FALHA");
  });
});
