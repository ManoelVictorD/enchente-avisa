import { describe, expect, it } from "vitest";
import { LevelTracker } from "./tracker.js";

// ESP-14 (ISTQB 4.2.4): estados do nível de água com debounce, histerese
// e falha do sensor. Sensor a 300 cm: água de 20, 40 e 60 cm muda para
// ATENCAO, ALERTA e EMERGENCIA. Cobertura: 9 de 9 transições do modelo
// (subir os três degraus, descer com histerese, leitura isolada sem
// confirmar, entrar em FALHA, recuperar da FALHA e permanecer em FALHA
// com leitura inválida).
const H = 300;
const distancia = (aguaCm: number) => H - aguaCm;

function alimentar(tracker: LevelTracker, aguas: (number | null)[], inicio = 0) {
  return aguas.flatMap((agua, i) =>
    tracker.feed(agua === null ? null : distancia(agua), inicio + i * 1000),
  );
}

describe("nível de água como máquina de estados (ESP-14)", () => {
  it("sobe NORMAL -> ATENCAO -> ALERTA -> EMERGENCIA com confirmação", () => {
    const tracker = new LevelTracker(H);
    expect(tracker.current).toBe("NORMAL");
    alimentar(tracker, [25, 25, 25]);
    expect(tracker.current).toBe("ATENCAO");
    alimentar(tracker, [45, 45, 45], 10_000);
    expect(tracker.current).toBe("ALERTA");
    const eventos = alimentar(tracker, [70, 70, 70], 20_000);
    expect(tracker.current).toBe("EMERGENCIA");
    expect(eventos.at(-1)).toMatchObject({ from: "ALERTA", to: "EMERGENCIA" });
  });

  it("leitura isolada não confirma e a descida respeita a histerese", () => {
    const tracker = new LevelTracker(H);
    alimentar(tracker, [70]);
    expect(tracker.current).toBe("NORMAL");
    alimentar(tracker, [45, 45, 45], 10_000);
    expect(tracker.current).toBe("ALERTA");
    // 38 cm ainda está dentro da histerese de 5 cm do limiar de 40.
    alimentar(tracker, [38, 38, 38], 20_000);
    expect(tracker.current).toBe("ALERTA");
    alimentar(tracker, [30, 30, 30], 30_000);
    expect(tracker.current).toBe("ATENCAO");
  });

  it("três leituras inválidas entram em FALHA e uma válida recupera", () => {
    const tracker = new LevelTracker(H);
    alimentar(tracker, [null, null]);
    expect(tracker.current).toBe("NORMAL");
    const eventos = alimentar(tracker, [null], 10_000);
    expect(tracker.current).toBe("FALHA");
    expect(eventos.at(-1)).toMatchObject({ type: "fault", to: "FALHA" });
    alimentar(tracker, [null], 20_000);
    expect(tracker.current).toBe("FALHA");
    const recuperacao = alimentar(tracker, [10], 30_000);
    expect(tracker.current).toBe("NORMAL");
    expect(recuperacao.at(-1)).toMatchObject({ type: "recovered", from: "FALHA" });
  });
});
