// enchente-avisa — testes do sensor virtual.
import { describe, expect, it } from "vitest";
import { SCENARIOS, VirtualSensor } from "./sensor.js";

const H = 300;
const noNoise = () => 0;

describe("VirtualSensor", () => {
  it("começa no nível inicial e a leitura bate com a água", () => {
    const s = new VirtualSensor(H, 10, noNoise);
    expect(s.water).toBe(10);
    expect(s.readDistanceCm()).toBeCloseTo(290, 6);
  });
  it("chuva forte sobe a água; sem chuva e com drenagem ela desce", () => {
    const s = new VirtualSensor(H, 0, noNoise);
    s.step(SCENARIOS.chuvaForte, 60); // 60 min de chuva forte
    expect(s.water).toBeGreaterThan(20); // passa de ATENÇÃO
    s.step(SCENARIOS.ceuLimpo, 60); // 60 min drenando
    expect(s.water).toBeLessThan(5);
  });
  it("enxurrada chega a EMERGÊNCIA em menos de 2 h", () => {
    const s = new VirtualSensor(H, 0, noNoise);
    s.step(SCENARIOS.enxurrada, 60);
    expect(s.water).toBeGreaterThanOrEqual(60);
  });
  it("água nunca passa da altura do sensor nem fica negativa", () => {
    const s = new VirtualSensor(H, 290, noNoise);
    s.step(SCENARIOS.enxurrada, 600);
    expect(s.water).toBeLessThanOrEqual(H);
    const s2 = new VirtualSensor(H, 0, noNoise);
    s2.step(SCENARIOS.ceuLimpo, 600);
    expect(s2.water).toBeGreaterThanOrEqual(0);
  });
  it("dt inválido não muda nada (A10)", () => {
    const s = new VirtualSensor(H, 10, noNoise);
    s.step(SCENARIOS.chuvaForte, Number.NaN);
    s.step(SCENARIOS.chuvaForte, -5);
    expect(s.water).toBe(10);
  });
  it("mediana de 3 amostras filtra pico isolado", () => {
    // Ruído: duas leituras normais e um pico — a mediana é a normal.
    let calls = 0;
    const noisy = () => {
      calls += 1;
      return calls === 2 ? 40 : 0; // pico de +40 cm numa amostra
    };
    const s = new VirtualSensor(H, 10, noisy);
    expect(s.readDistanceCm()).toBeCloseTo(290, 6);
  });
  it("falha injetada retorna null e depois volta a ler", () => {
    const s = new VirtualSensor(H, 10, noNoise);
    s.injectFault(2);
    expect(s.readDistanceCm()).toBeNull();
    expect(s.readDistanceCm()).toBeNull();
    expect(s.readDistanceCm()).toBeCloseTo(290, 6);
  });
  it("setWater prende o valor na faixa válida", () => {
    const s = new VirtualSensor(H, 0, noNoise);
    s.setWater(999);
    expect(s.water).toBe(H);
    s.setWater(-10);
    expect(s.water).toBe(0);
  });
});
