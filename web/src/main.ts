// enchente-avisa — app web (simulador sem hardware + painel de monitoramento).
//
// Frame-buster (A7/A39): o GitHub Pages não permite header CSP, então a
// proteção contra framing é este teste em JS — nunca `frame-ancestors` na
// meta CSP (a diretiva é ignorada via meta e suja o console).
try {
  if (window.top && window.top !== window.self) {
    window.top.location.href = window.location.href;
  }
} catch {
  // Emoldurado por origem cruzada: a navegação acima já foi tentada; nada
  // mais a fazer daqui sem acesso ao topo.
}

import {
  AlertManager,
  classifyLevel,
  DEFAULT_HYSTERESIS_CM,
  DEFAULT_THRESHOLDS,
  levelAction,
  levelLabel,
  sanitizeLocation,
  SCENARIOS,
  type AlertLevel,
  type LevelThresholds,
  type ScenarioKey,
  type TrackerState,
  LevelTracker,
  validateThresholds,
  VirtualSensor,
} from "../../simulator/src/index.js";

const SENSOR_HEIGHT_CM = 300;
/** Faixa exibida no medidor (cm). Acima disso, o tanque mostra cheio. */
const GAUGE_MAX_CM = 80;
/** 1 s real = 1 min simulado (a chuva precisa ser visível na demo). */
const TIME_SCALE_MIN_PER_TICK = 1;
/** Intervalo do tick do sensor (1 Hz, igual ao firmware). */
const TICK_MS = 1000;

const LEVEL_COLORS: Record<AlertLevel, string> = {
  NORMAL: "#2f7d4f",
  ATENCAO: "#b97a0b",
  ALERTA: "#c2410c",
  EMERGENCIA: "#a61c1c",
};

const SCENARIO_LABELS: Record<ScenarioKey, string> = {
  ceuLimpo: "Céu limpo",
  chuvaFraca: "Chuva fraca",
  chuvaForte: "Chuva forte",
  enxurrada: "Enxurrada",
  recuo: "Recuo da água",
};

interface HistoryPoint {
  t: number;
  water: number;
  level: AlertLevel;
}

interface LogEntry {
  at: number;
  tag: TrackerState;
  text: string;
}

function formatClock(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

class App {
  private sensor = new VirtualSensor(SENSOR_HEIGHT_CM, 0, () => (Math.random() * 2 - 1) * 1.5);
  private tracker = new LevelTracker(SENSOR_HEIGHT_CM);
  private alerts = new AlertManager();
  private thresholds: LevelThresholds = { ...DEFAULT_THRESHOLDS };
  private hysteresisCm = DEFAULT_HYSTERESIS_CM;
  private confirmReadings = 3;
  private customRain = SCENARIOS.chuvaFraca.rainMmH;
  private customDrain = SCENARIOS.chuvaFraca.drainCmMin;
  private location = "Casa da Rua das Flores";
  private soundOn = false;
  private audioCtx: AudioContext | null = null;
  private lastBeepAt = 0;
  private faultInjected = false;

  private history: HistoryPoint[] = [];
  private log: LogEntry[] = [];
  private simMinutes = 0;

  // Nós do DOM (preenchidos em mount()).
  private el!: Record<string, HTMLElement>;

  mount(root: HTMLElement): void {
    root.innerHTML = this.template();
    this.el = {};
    for (const node of root.querySelectorAll<HTMLElement>("[data-el]")) {
      const key = node.dataset.el;
      if (key) this.el[key] = node;
    }
    this.wireControls();
    this.pushLog("NORMAL", "Monitoramento iniciado, sensor a 300 cm do piso, sem chuva.");
    this.updateAll(Date.now());
    window.setInterval(() => this.tick(), TICK_MS);
  }

  // ---------- simulação ----------

  private tick(): void {
    try {
      const now = Date.now();
      this.simMinutes += TIME_SCALE_MIN_PER_TICK;
      this.sensor.step(
        { rainMmH: this.customRain, drainCmMin: this.customDrain },
        TIME_SCALE_MIN_PER_TICK,
      );
      const distance = this.sensor.readDistanceCm();
      const events = this.tracker.feed(distance, now);
      for (const event of events) {
        if (event.type === "fault") {
          this.pushLog("FALHA", "Sensor sem resposta (3 leituras inválidas). Verifique o ultrassom.");
        } else if (event.type === "recovered") {
          this.pushLog(event.to, `Sensor recuperado, nível atual: ${levelLabel(event.to as AlertLevel)} (${Math.round(event.waterCm ?? 0)} cm).`);
        } else {
          this.pushLog(
            event.to,
            `Nível mudou: ${levelLabel(event.from as AlertLevel)} → ${levelLabel(event.to as AlertLevel)} (${Math.round(event.waterCm ?? 0)} cm).`,
          );
        }
        this.beepFor(event.to);
      }
      const state = this.tracker.current;
      const messages = this.alerts.decide(state, this.tracker.lastWaterCm, this.location, now);
      for (const message of messages) {
        this.addChatBubble(message.level, message.text, now);
        this.alerts.confirmSent(message, now); // exibido = envio simulado confirmado
      }
      this.history.push({
        t: now,
        water: this.tracker.lastWaterCm ?? 0,
        level: state === "FALHA" ? "NORMAL" : (state as AlertLevel),
      });
      if (this.history.length > 180) this.history.shift();
      this.maybeRepeatBeep(state, now);
      this.updateAll(now);
    } catch {
      // Falha fechada (A10): o tick nunca quebra o app nem escreve no
      // console — o erro aparece na linha de estado do painel.
      const status = this.el["sensor-line"];
      if (status) status.textContent = "Erro interno no ciclo de leitura, o monitoramento continua na próxima leitura.";
    }
  }

  private maybeRepeatBeep(state: TrackerState, now: number): void {
    if (!this.soundOn) return;
    if (state !== "ALERTA" && state !== "EMERGENCIA") return;
    if (now - this.lastBeepAt < 8000) return;
    this.lastBeepAt = now;
    this.beep(state === "EMERGENCIA" ? [660, 660, 660] : [520, 520]);
  }

  private beepFor(state: TrackerState): void {
    if (!this.soundOn) return;
    if (state === "ATENCAO") this.beep([520]);
    else if (state === "ALERTA") this.beep([520, 520]);
    else if (state === "EMERGENCIA") this.beep([660, 660, 660]);
    else if (state === "FALHA") this.beep([330, 330]);
    this.lastBeepAt = Date.now();
  }

  /** Buzzer local simulado via WebAudio (só depois de gesto do usuário). */
  private beep(frequencies: number[]): void {
    try {
      if (!this.audioCtx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.audioCtx = new Ctor();
      }
      if (this.audioCtx.state === "suspended") void this.audioCtx.resume();
      const ctx = this.audioCtx;
      frequencies.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "square";
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.22;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.2);
      });
    } catch {
      // Sem áudio disponível: o alerta visual continua valendo.
    }
  }

  // ---------- controles ----------

  private wireControls(): void {
    // Cenários.
    for (const btn of this.el["scenarios"]?.querySelectorAll<HTMLButtonElement>("button") ?? []) {
      btn.addEventListener("click", () => {
        const key = btn.dataset.scenario as ScenarioKey | undefined;
        if (!key || !(key in SCENARIOS)) return;
        this.customRain = SCENARIOS[key].rainMmH;
        this.customDrain = SCENARIOS[key].drainCmMin;
        this.syncControls();
        this.pushLog(this.tracker.current, `Cenário alterado: ${SCENARIO_LABELS[key]} (${this.customRain} mm/h, drenagem ${this.customDrain} cm/min).`);
        this.updateAll(Date.now());
      });
    }
    // Sliders.
    const rain = this.el["rain"] as HTMLInputElement;
    const drain = this.el["drain"] as HTMLInputElement;
    const water = this.el["water"] as HTMLInputElement;
    rain.addEventListener("input", () => {
      this.customRain = Number(rain.value);
      this.syncControls();
    });
    drain.addEventListener("input", () => {
      this.customDrain = Number(drain.value) * 0.05;
      this.syncControls();
    });
    water.addEventListener("input", () => {
      this.sensor.setWater(Number(water.value));
      this.syncControls();
      this.updateAll(Date.now());
    });
    // Local.
    const location = this.el["location"] as HTMLInputElement;
    location.addEventListener("input", () => {
      this.location = sanitizeLocation(location.value);
    });
    // Falha do sensor.
    const faultBtn = this.el["fault-btn"] as HTMLButtonElement;
    faultBtn.addEventListener("click", () => {
      this.faultInjected = !this.faultInjected;
      this.sensor.injectFault(this.faultInjected ? 3600 : 0);
      faultBtn.textContent = this.faultInjected ? "Restaurar sensor" : "Simular falha do sensor";
      faultBtn.setAttribute("aria-pressed", String(this.faultInjected));
      this.pushLog(this.tracker.current, this.faultInjected ? "Falha do sensor simulada (ultrassom obstruído)." : "Falha do sensor encerrada.");
      this.updateAll(Date.now());
    });
    // Som (buzzer).
    const soundBtn = this.el["sound-btn"] as HTMLButtonElement;
    soundBtn.addEventListener("click", () => {
      this.soundOn = !this.soundOn;
      soundBtn.textContent = this.soundOn ? "Buzzer: ligado" : "Buzzer: desligado";
      soundBtn.setAttribute("aria-pressed", String(this.soundOn));
      if (this.soundOn) this.beep([520]);
    });
    // Zerar.
    const resetBtn = this.el["reset-btn"] as HTMLButtonElement;
    resetBtn.addEventListener("click", () => {
      this.sensor = new VirtualSensor(SENSOR_HEIGHT_CM, 0, () => (Math.random() * 2 - 1) * 1.5);
      this.tracker = new LevelTracker(SENSOR_HEIGHT_CM, {
        thresholds: this.thresholds,
        hysteresisCm: this.hysteresisCm,
        confirmReadings: this.confirmReadings,
      });
      this.alerts = new AlertManager();
      this.history = [];
      this.log = [];
      this.simMinutes = 0;
      this.faultInjected = false;
      faultBtn.textContent = "Simular falha do sensor";
      faultBtn.setAttribute("aria-pressed", "false");
      const chat = this.el["chat"];
      if (chat) {
        const vazio = document.createElement("p");
        vazio.className = "chat-empty";
        vazio.textContent =
          "Nenhum alerta enviado ainda. Quando a água subir, a mensagem aparece aqui, como chegaria no WhatsApp.";
        chat.replaceChildren(vazio);
      }
      this.pushLog("NORMAL", "Simulação zerada.");
      this.syncControls();
      this.updateAll(Date.now());
    });
    // Configuração (limiares, histerese, debounce, altura).
    const applyBtn = this.el["apply-config"] as HTMLButtonElement;
    applyBtn.addEventListener("click", () => {
      const read = (key: string): number => Number((this.el[key] as HTMLInputElement).value);
      const next: LevelThresholds = { atencao: read("cfg-atencao"), alerta: read("cfg-alerta"), emergencia: read("cfg-emergencia") };
      const hysteresis = read("cfg-hysteresis");
      const confirm = read("cfg-confirm");
      const errorEl = this.el["config-error"];
      const problems = validateThresholds(next);
      if (!Number.isFinite(hysteresis) || hysteresis < 0 || hysteresis > 20) {
        problems.push("histerese tem que estar entre 0 e 20 cm");
      }
      if (!Number.isInteger(confirm) || confirm < 1 || confirm > 10) {
        problems.push("leituras para confirmar tem que ser um inteiro entre 1 e 10");
      }
      if (problems.length > 0) {
        if (errorEl) errorEl.textContent = `Configuração rejeitada: ${problems.join("; ")}. Nada mudou.`;
        return;
      }
      if (errorEl) errorEl.textContent = "";
      this.thresholds = next;
      this.hysteresisCm = hysteresis;
      this.confirmReadings = confirm;
      this.tracker = new LevelTracker(SENSOR_HEIGHT_CM, {
        thresholds: next,
        hysteresisCm: hysteresis,
        confirmReadings: confirm,
      });
      this.alerts = new AlertManager();
      this.pushLog("NORMAL", `Limiares atualizados: atenção ${next.atencao} cm, alerta ${next.alerta} cm, emergência ${next.emergencia} cm (histerese ${hysteresis} cm, confirmar com ${confirm} leituras). O monitoramento recomeçou.`);
      this.updateAll(Date.now());
    });
    this.syncControls();
  }

  private syncControls(): void {
    const rain = this.el["rain"] as HTMLInputElement | undefined;
    const drain = this.el["drain"] as HTMLInputElement | undefined;
    const water = this.el["water"] as HTMLInputElement | undefined;
    if (rain) {
      rain.value = String(this.customRain);
      const out = this.el["rain-out"];
      if (out) out.textContent = `${this.customRain} mm/h`;
    }
    if (drain) {
      drain.value = String(Math.round(this.customDrain / 0.05));
      const out = this.el["drain-out"];
      if (out) out.textContent = `${this.customDrain.toFixed(2)} cm/min`;
    }
    if (water) {
      water.value = String(Math.round(this.sensor.water));
      const out = this.el["water-out"];
      if (out) out.textContent = `${Math.round(this.sensor.water)} cm`;
    }
    for (const btn of this.el["scenarios"]?.querySelectorAll<HTMLButtonElement>("button") ?? []) {
      const key = btn.dataset.scenario as ScenarioKey | undefined;
      const preset = key ? SCENARIOS[key] : undefined;
      const active = !!preset && preset.rainMmH === this.customRain && preset.drainCmMin === this.customDrain;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  // ---------- renderização ----------

  private updateAll(now: number): void {
    const state = this.tracker.current;
    const water = this.tracker.lastWaterCm ?? this.sensor.water;
    const level: AlertLevel = state === "FALHA" ? classifyLevel(water, this.thresholds) : (state as AlertLevel);

    const pill = this.el["status-pill"];
    if (pill) {
      pill.dataset.level = state;
      const label = this.el["status-label"];
      if (label) label.textContent = state === "FALHA" ? "Sensor com falha" : `Nível: ${levelLabel(level)}`;
    }
    const clock = this.el["clock"];
    if (clock) clock.textContent = formatClock(now);

    // Medidor.
    const big = this.el["readout-big"];
    if (big) {
      const unidade = document.createElement("small");
      unidade.textContent = "cm";
      big.replaceChildren(document.createTextNode(`${Math.round(water)} `), unidade);
    }
    const action = this.el["level-action"];
    if (action) {
      action.dataset.level = state;
      action.textContent = state === "FALHA"
        ? "Sensor sem leitura. Não confie no silêncio: verifique o ultrassom e a alimentação."
        : levelAction(level);
    }
    const sensorLine = this.el["sensor-line"];
    if (sensorLine) {
      if (state === "FALHA") {
        const falha = document.createElement("span");
        falha.className = "fault";
        falha.textContent = "FALHA, sem leitura há 3+ ciclos.";
        sensorLine.replaceChildren(
          falha,
          document.createTextNode(` Última leitura válida: ${Math.round(this.tracker.lastWaterCm ?? 0)} cm.`),
        );
      } else {
        const distancia = document.createElement("b");
        distancia.textContent = `${Math.round(SENSOR_HEIGHT_CM - water)} cm`;
        sensorLine.replaceChildren(
          document.createTextNode(`Sensor a ${SENSOR_HEIGHT_CM} cm do piso · distância medida: `),
          distancia,
          document.createTextNode(` · chuva ${this.customRain} mm/h · ${this.simMinutes} min simulados`),
        );
      }
    }
    this.updateGauge(water, level, state === "FALHA");
    this.updateLadder(level, state === "FALHA");
    this.drawChart();
    this.renderLog();
  }

  private updateGauge(water: number, level: AlertLevel, fault: boolean): void {
    const pct = Math.min(Math.max(water / GAUGE_MAX_CM, 0), 1);
    const tankH = 220;
    const tankTop = 8;
    const waterH = pct * tankH;
    const fill = this.el["gauge-fill"] as unknown as SVGGElement | undefined;
    // O grupo é transladado para que o topo da água fique em
    // tankTop + (tankH − waterH); com 0 cm ele some abaixo do clip.
    if (fill) fill.setAttribute("transform", `translate(0 ${tankTop + tankH - waterH})`);
    const rect = this.el["gauge-rect"] as unknown as SVGRectElement | undefined;
    if (rect) rect.setAttribute("fill", fault ? "#8a8371" : LEVEL_COLORS[level]);
    const wave = this.el["gauge-wave"] as unknown as SVGPathElement | undefined;
    if (wave) wave.setAttribute("fill", fault ? "#8a8371" : LEVEL_COLORS[level]);
    // Posição das linhas de limiar.
    for (const [key, value] of [
      ["atencao", this.thresholds.atencao],
      ["alerta", this.thresholds.alerta],
      ["emergencia", this.thresholds.emergencia],
    ] as const) {
      const line = this.el[`th-${key}`] as unknown as SVGLineElement | undefined;
      const label = this.el[`th-${key}-label`] as unknown as SVGTextElement | undefined;
      const y = tankTop + tankH - (value / GAUGE_MAX_CM) * tankH;
      if (line) line.setAttribute("y1", String(y));
      if (line) line.setAttribute("y2", String(y));
      if (label) label.setAttribute("y", String(y - 4));
    }
  }

  private updateLadder(level: AlertLevel, fault: boolean): void {
    for (const row of this.el["ladder"]?.querySelectorAll<HTMLElement>(".ladder-row") ?? []) {
      const rowLevel = row.dataset.level as AlertLevel | undefined;
      row.classList.toggle("active", !fault && rowLevel === level);
      const from = row.querySelector(".from");
      if (from) {
        from.textContent =
          rowLevel === "NORMAL"
            ? `abaixo de ${this.thresholds.atencao} cm`
            : `a partir de ${rowLevel === "ATENCAO" ? this.thresholds.atencao : rowLevel === "ALERTA" ? this.thresholds.alerta : this.thresholds.emergencia} cm`;
      }
    }
  }

  private drawChart(): void {
    const canvas = this.el["chart"] as HTMLCanvasElement | undefined;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const padL = 34;
    const padB = 18;
    const padT = 8;
    const plotW = width - padL - 8;
    const plotH = height - padT - padB;
    const yFor = (cm: number): number => padT + plotH - (Math.min(cm, GAUGE_MAX_CM) / GAUGE_MAX_CM) * plotH;
    // Linhas de limiar.
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "left";
    for (const [value, color, name] of [
      [this.thresholds.atencao, LEVEL_COLORS.ATENCAO, "atenção"],
      [this.thresholds.alerta, LEVEL_COLORS.ALERTA, "alerta"],
      [this.thresholds.emergencia, LEVEL_COLORS.EMERGENCIA, "emergência"],
    ] as const) {
      const y = yFor(value);
      ctx.strokeStyle = color;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(width - 8, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.fillText(`${value} cm, ${name}`, 2, y - 3);
    }
    // Série de água.
    const pts = this.history;
    if (pts.length < 2) {
      ctx.fillStyle = "#46606b";
      ctx.fillText("Aguardando leituras…", padL + 8, padT + 20);
      return;
    }
    const xFor = (i: number): number => padL + (i / Math.max(pts.length - 1, 1)) * plotW;
    ctx.lineWidth = 2;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1]!;
      const cur = pts[i]!;
      ctx.strokeStyle = LEVEL_COLORS[cur.level];
      ctx.beginPath();
      ctx.moveTo(xFor(i - 1), yFor(prev.water));
      ctx.lineTo(xFor(i), yFor(cur.water));
      ctx.stroke();
    }
    // Eixo.
    ctx.fillStyle = "#46606b";
    ctx.fillText("0", 8, yFor(0) - 2);
    ctx.fillText("80 cm", 2, yFor(80) + 4);
  }

  private renderLog(): void {
    const list = this.el["log"];
    if (!list) return;
    const items = [...this.log].slice(-30).reverse();
    list.replaceChildren(
      ...items.map((entry) => {
        const li = document.createElement("li");
        const time = document.createElement("time");
        time.textContent = formatClock(entry.at);
        const tag = document.createElement("span");
        tag.className = `tag ${entry.tag}`;
        tag.textContent = entry.tag;
        const texto = document.createElement("span");
        texto.textContent = entry.text;
        li.append(time, tag, texto);
        return li;
      }),
    );
  }

  private pushLog(tag: TrackerState, text: string): void {
    this.log.push({ at: Date.now(), tag, text });
    if (this.log.length > 200) this.log.shift();
  }

  private addChatBubble(level: TrackerState, text: string, now: number): void {
    const chat = this.el["chat"];
    if (!chat) return;
    const empty = chat.querySelector(".chat-empty");
    if (empty) empty.remove();
    const bubble = document.createElement("div");
    bubble.className = `bubble ${level.toLowerCase()}`;
    const body = document.createElement("span");
    body.textContent = text;
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = `${formatClock(now)} ✓✓`;
    bubble.append(body, meta);
    chat.append(bubble);
    chat.scrollTop = chat.scrollHeight;
  }

  // ---------- template ----------

  private template(): string {
    const t = this.thresholds;
    return `
<header class="topbar">
  <div class="brand">
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="8" fill="#0a3d47"/><path d="M6 14c3-3 6-3 9 0s6 3 9 0" stroke="#7fd1de" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M6 21c3-3 6-3 9 0s6 3 9 0" stroke="#17808f" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M6 27c3-3 6-3 9 0" stroke="#eaf6f7" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>
    <div>
      <div class="brand-name">Enchente Avisa</div>
      <div class="brand-tag">sensor de nível de água · alerta no WhatsApp · buzzer local</div>
    </div>
  </div>
  <div class="topbar-spacer"></div>
  <span class="clock" data-el="clock">--:--:--</span>
  <span class="status-pill" data-el="status-pill" data-level="NORMAL"><span class="status-dot"></span><span data-el="status-label">Nível: Normal</span></span>
</header>

<section class="hero">
  <h1>A água subiu na sua porta. <em>Você fica sabendo antes de perder tudo.</em></h1>
  <p class="lead">Minas Gerais já registra <strong>3 mortes e 52 emergências</strong> neste período chuvoso (Defesa Civil, 01/12/2026), e quem mora em área baixa não tem aviso da água subindo. O <strong>Enchente Avisa</strong> mede o nível com sensor ultrassônico, avisa no WhatsApp em 3 níveis e toca o buzzer na casa. Abaixo, o <strong>simulador sem hardware</strong>: a lógica completa rodando no navegador, com chuva, drenagem, falha de sensor e as mensagens que chegariam no seu telefone.</p>
  <div class="badges">
    <span class="badge">Simulador sem hardware</span>
    <span class="badge">100% local, nada sai do navegador</span>
    <span class="badge">Sem conta, sem cadastro</span>
    <span class="badge">Firmware ESP32 real no repositório</span>
  </div>
</section>

<main class="grid">
  <section class="card span-5" aria-label="Medidor de nível">
    <h2>Nível da água agora</h2>
    <p class="sub">Sensor ultrassônico a 300 cm do piso · leitura a cada 1 s · 3 leituras para confirmar a mudança de nível</p>
    <div class="gauge-wrap">
      <svg class="gauge-svg" viewBox="0 0 150 240" role="img" aria-label="Medidor de nível de água">
        <defs>
          <clipPath id="tank-clip"><rect x="12" y="8" width="126" height="220" rx="10" /></clipPath>
        </defs>
        <rect x="12" y="8" width="126" height="220" rx="10" fill="#eef0ea" stroke="#16262e" stroke-width="2" />
        <g clip-path="url(#tank-clip)">
          <g data-el="gauge-fill">
            <path data-el="gauge-wave" class="wave" d="M0 0 q15 -6 30 0 t30 0 t30 0 t30 0 t30 0 t30 0 V240 H0 Z" fill="#2f7d4f" />
            <rect data-el="gauge-rect" x="0" y="6" width="180" height="240" fill="#2f7d4f" />
          </g>
        </g>
        <line data-el="th-atencao" x1="12" x2="138" y1="173" y2="173" stroke="#b97a0b" stroke-width="2" stroke-dasharray="5 4" />
        <text data-el="th-atencao-label" x="134" y="169" text-anchor="end" font-size="11" fill="#b97a0b" font-weight="700">20</text>
        <line data-el="th-alerta" x1="12" x2="138" y1="118" y2="118" stroke="#c2410c" stroke-width="2" stroke-dasharray="5 4" />
        <text data-el="th-alerta-label" x="134" y="114" text-anchor="end" font-size="11" fill="#c2410c" font-weight="700">40</text>
        <line data-el="th-emergencia" x1="12" x2="138" y1="63" y2="63" stroke="#a61c1c" stroke-width="2" stroke-dasharray="5 4" />
        <text data-el="th-emergencia-label" x="134" y="59" text-anchor="end" font-size="11" fill="#a61c1c" font-weight="700">60</text>
      </svg>
      <div class="readout">
        <div class="readout-big" data-el="readout-big">0 <small>cm</small></div>
        <div class="readout-label">de água na porta · escala 0 a 80 cm</div>
        <p class="level-action" data-el="level-action" data-level="NORMAL">Água sob controle.</p>
        <div class="ladder" data-el="ladder">
          <div class="ladder-row" data-level="NORMAL"><span class="swatch"></span><span class="name">Normal</span><span class="from">abaixo de ${t.atencao} cm</span></div>
          <div class="ladder-row" data-level="ATENCAO"><span class="swatch"></span><span class="name">Atenção</span><span class="from">a partir de ${t.atencao} cm</span></div>
          <div class="ladder-row" data-level="ALERTA"><span class="swatch"></span><span class="name">Alerta</span><span class="from">a partir de ${t.alerta} cm</span></div>
          <div class="ladder-row" data-level="EMERGENCIA"><span class="swatch"></span><span class="name">Emergência</span><span class="from">a partir de ${t.emergencia} cm</span></div>
        </div>
        <p class="sensor-line" data-el="sensor-line"></p>
      </div>
    </div>
  </section>

  <section class="card span-7" aria-label="Controles da simulação">
    <h2>Simule a chuva</h2>
    <p class="sub">Escolha um cenário ou ajuste a chuva e a drenagem. 1 segundo real = 1 minuto simulado.</p>
    <div class="scenarios" data-el="scenarios">
      ${(Object.keys(SCENARIOS) as ScenarioKey[]).map((key) => `<button type="button" class="scenario-btn" data-scenario="${key}">${SCENARIO_LABELS[key]}</button>`).join("")}
    </div>
    <div class="slider-row"><label for="rain">Chuva</label><input id="rain" data-el="rain" type="range" min="0" max="150" step="1" value="12" /><output data-el="rain-out">12 mm/h</output></div>
    <div class="slider-row"><label for="drain">Drenagem</label><input id="drain" data-el="drain" type="range" min="0" max="30" step="1" value="5" /><output data-el="drain-out">0.25 cm/min</output></div>
    <div class="slider-row"><label for="water">Nível da água</label><input id="water" data-el="water" type="range" min="0" max="80" step="1" value="0" /><output data-el="water-out">0 cm</output></div>
    <div class="field">
      <label for="location">Apelido do local (vai no alerta do WhatsApp)</label>
      <input id="location" data-el="location" type="text" value="Casa da Rua das Flores" maxlength="60" />
      <p class="hint">Só aparece nas mensagens simuladas, nada é enviado para lugar nenhum.</p>
    </div>
    <div class="btn-row">
      <button type="button" class="btn secondary" data-el="sound-btn" aria-pressed="false">Buzzer: desligado</button>
      <button type="button" class="btn danger" data-el="fault-btn" aria-pressed="false">Simular falha do sensor</button>
      <button type="button" class="btn secondary" data-el="reset-btn">Zerar simulação</button>
    </div>
    <p class="speed-note">O buzzer toca o padrão de cada nível (1 bipe atenção, 2 alerta, 3 emergência), ligue o som para ouvir. A histerese de 5 cm evita que o alerta pisque quando a água oscila no limiar.</p>
  </section>

  <section class="card span-5" aria-label="WhatsApp simulado">
    <h2>WhatsApp: como o alerta chega</h2>
    <p class="sub">Mensagens simuladas: o texto é o mesmo que o firmware enviaria. Repetição do mesmo nível: no máximo 1 vez a cada 15 min.</p>
    <div class="phone">
      <div class="phone-header">
        <span class="avatar">EA</span>
        <span class="who">Enchente Avisa<small>alerta automático · simulado</small></span>
      </div>
      <div class="phone-body" data-el="chat">
        <p class="chat-empty">Nenhum alerta enviado ainda. Quando a água subir, a mensagem aparece aqui, como chegaria no WhatsApp.</p>
      </div>
    </div>
    <p class="sim-note">No hardware real, o envio usa o gateway configurado por você (CallMeBot ou WhatsApp Business Cloud API). Nenhuma credencial fica no código, ver docs/calibracao.md.</p>
  </section>

  <section class="card span-7" aria-label="Histórico do nível">
    <h2>Histórico do nível</h2>
    <p class="sub">Últimas leituras (1 por segundo). A cor do traço é o nível confirmado naquele instante.</p>
    <canvas class="chart" data-el="chart" aria-label="Gráfico do nível da água ao longo do tempo"></canvas>
    <div class="legend">
      <span><i class="lg-normal"></i>Normal</span>
      <span><i class="lg-atencao"></i>Atenção</span>
      <span><i class="lg-alerta"></i>Alerta</span>
      <span><i class="lg-emergencia"></i>Emergência</span>
      <span><i class="lg-falha"></i>Sem leitura (falha)</span>
    </div>
  </section>

  <section class="card span-7" aria-label="Registro de eventos">
    <h2>Registro de eventos</h2>
    <p class="sub">Toda transição de nível e falha de sensor, com hora, a trilha de auditoria do monitoramento.</p>
    <ul class="log-list" data-el="log" tabindex="0" aria-label="Registro de eventos rolável"></ul>
  </section>

  <section class="card span-5" aria-label="Configuração dos limiares">
    <h2>Configure os limiares</h2>
    <p class="sub">Ajuste para a sua porta: soleira alta pede limiar maior. Valores inválidos são rejeitados, nada muda sem validação.</p>
    <div class="config-grid">
      <div class="field"><label for="cfg-atencao">Atenção (cm)</label><input id="cfg-atencao" data-el="cfg-atencao" type="number" min="1" max="299" step="1" value="${t.atencao}" /></div>
      <div class="field"><label for="cfg-alerta">Alerta (cm)</label><input id="cfg-alerta" data-el="cfg-alerta" type="number" min="1" max="299" step="1" value="${t.alerta}" /></div>
      <div class="field"><label for="cfg-emergencia">Emergência (cm)</label><input id="cfg-emergencia" data-el="cfg-emergencia" type="number" min="1" max="299" step="1" value="${t.emergencia}" /></div>
      <div class="field"><label for="cfg-hysteresis">Histerese (cm)</label><input id="cfg-hysteresis" data-el="cfg-hysteresis" type="number" min="0" max="20" step="1" value="${this.hysteresisCm}" /></div>
      <div class="field"><label for="cfg-confirm">Leituras p/ confirmar</label><input id="cfg-confirm" data-el="cfg-confirm" type="number" min="1" max="10" step="1" value="${this.confirmReadings}" /></div>
    </div>
    <p class="error" data-el="config-error" role="alert"></p>
    <div class="btn-row"><button type="button" class="btn" data-el="apply-config">Aplicar configuração</button></div>
    <p class="speed-note">Aplicar reinicia o monitoramento com os novos limiares, o histórico do gráfico é mantido.</p>
  </section>

  <section class="card span-12" aria-label="Como funciona">
    <h2>Como funciona: do sensor ao seu bolso</h2>
    <p class="sub">O mesmo pipeline no simulador e no firmware. A decisão é local: se a internet cair, o buzzer continua.</p>
    <div class="how">
      <div class="how-step"><b>1 · Medir</b><p>O ultrassônico HC-SR04 mede a distância até a água, 1 vez por segundo. A mediana de 3 amostras filtra picos. Sem eco ou fora da faixa, a leitura é inválida, nunca vira "normal".</p></div>
      <div class="how-step"><b>2 · Decidir</b><p>3 leituras consecutivas confirmam a mudança de nível; a histerese de 5 cm segura a descida. O estado é uma máquina explícita: Normal → Atenção → Alerta → Emergência, mais Falha.</p></div>
      <div class="how-step"><b>3 · Avisar</b><p>Buzzer local no padrão de cada nível + mensagem no WhatsApp (escalada na hora; repetição no máximo 1× a cada 15 min). A água baixou? Chega o "água baixou".</p></div>
      <div class="how-step"><b>4 · Instalar</b><p>Lista de materiais, esquema de ligação e calibração estão em docs/. O firmware é ESP32 + PlatformIO; o painel é este simulador. Monte em uma tarde, calibre na sua porta.</p></div>
    </div>
    <p class="disclaimer"><strong>Protótipo, não dispositivo certificado.</strong> O Enchente Avisa é um auxílio de alerta, não substitui os avisos oficiais da Defesa Civil nem um sistema certificado de monitoramento hidrológico. Em emergência real, saia para local alto e ligue 199 (Defesa Civil) ou 193 (Bombeiros). Não atravesse água corrente: 15 cm já derrubam uma pessoa, 60 cm arrastam um carro.</p>
  </section>
</main>

<footer class="footer">
  <span><strong>Enchente Avisa</strong>, MIT · código aberto</span>
  <span>Fonte da dor: Defesa Civil de Minas Gerais, 01/12/2026, 3 mortes e 52 emergências no período chuvoso.</span>
  <span><a href="https://github.com/ManoelVictorD/enchente-avisa">Repositório no GitHub</a></span>
  <span>Sem rastreamento, sem cookies, sem dado pessoal.</span>
</footer>`;
  }
}

const app = new App();
const root = document.getElementById("app");
if (root) app.mount(root);
