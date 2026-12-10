// console-check.mjs — A39: console do navegador totalmente silencioso.
// Copiado do cidade-3d (mesmo script, mesma licença MIT do repo).
//
// Abre o site construído (servido localmente, ex.: `vite preview`) no
// Chromium headless pilotado pelo Playwright (playwright-core, sem baixar
// navegador: usa o chromium_headless_shell do cache do Playwright ou o
// Chrome do ambiente). Captura TODAS as mensagens do console (console API,
// exceções não tratadas e falhas de requisição) durante o carregamento +
// interação básica, e FALHA (exit 1) se houver qualquer mensagem. Exit 0 só
// com 0 mensagens.
//
// O WebGL roda por software (SwiftShader): o headless shell precisa dos
// flags --enable-unsafe-swiftshader e --use-angle=swiftshader. Os avisos
// de renderização por software do próprio Chromium (SwiftShader/GL Driver)
// são ruído do AMBIENTE, não do site — a exclusão é estreita e explícita
// (só entradas com esses textos); todo o resto continua falhando. As
// ignoradas são listadas no log, nunca escondidas.
//
// Uso:
//   node scripts/console-check.mjs [--url http://127.0.0.1:4173/]
//                                  [--chrome /caminho/do/chrome]
//                                  [--settle-ms 5000]
// O binário pode vir de CHROME_PATH. Sem navegador encontrado, aborta com
// exit 2 e mensagem clara — nada é instalado.
import { execSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const DEFAULT_URL = "http://127.0.0.1:4173/";
const DEFAULT_SETTLE_MS = 5000;

function parseArgs(argv) {
  const out = { url: DEFAULT_URL, chrome: null, settleMs: DEFAULT_SETTLE_MS };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--url") out.url = argv[++i];
    else if (argv[i] === "--chrome") out.chrome = argv[++i];
    else if (argv[i] === "--settle-ms") out.settleMs = Number(argv[++i]);
    else if (argv[i] === "--help" || argv[i] === "-h") {
      console.log(
        "Uso: node scripts/console-check.mjs [--url URL] [--chrome PATH] [--settle-ms MS]",
      );
      process.exit(0);
    } else {
      throw new Error(`argumento desconhecido: ${argv[i]}`);
    }
  }
  if (!out.url || Number.isNaN(out.settleMs) || out.settleMs < 0) {
    throw new Error("argumentos inválidos");
  }
  return out;
}

function findChrome(explicit) {
  if (explicit && existsSync(explicit)) return explicit;
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  // Cache do Playwright: chromium_headless_shell-<revisão> ou chromium-<revisão>.
  const cache = join(homedir(), ".cache", "ms-playwright");
  try {
    for (const entry of readdirSync(cache)) {
      if (entry.startsWith("chromium_headless_shell-")) {
        const p = join(cache, entry, "chrome-headless-shell-linux64", "chrome-headless-shell");
        if (existsSync(p)) return p;
      }
      if (entry.startsWith("chromium-")) {
        const p = join(cache, entry, "chrome-linux", "chrome");
        if (existsSync(p)) return p;
      }
    }
  } catch {
    // cache ausente — cai para o Chrome do sistema
  }
  for (const name of ["google-chrome-stable", "google-chrome", "chromium", "chromium-browser"]) {
    try {
      const found = execSync(`command -v ${name}`, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      if (found) return found;
    } catch {
      // tenta o próximo nome
    }
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { url, chrome: chromeFlag, settleMs } = parseArgs(process.argv.slice(2));
  const executablePath = findChrome(chromeFlag);
  if (!executablePath) {
    console.error(
      "ERRO: nenhum Chrome/Chromium encontrado (procurei CHROME_PATH, o cache " +
        "~/.cache/ms-playwright e google-chrome/chromium no PATH). " +
        "O check A39 exige o navegador do ambiente — nada foi instalado.",
    );
    process.exit(2);
  }
  console.log(`Navegador: ${executablePath}`);

  const browser = await chromium.launch({
    executablePath,
    args: [
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--enable-unsafe-swiftshader",
      "--use-angle=swiftshader",
      "--no-first-run",
      "--disable-extensions",
    ],
  });
  let exitCode = 0;
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const messages = [];
    const skipped = [];
    const seen = new Set();
    const RENDERING_NOISE = /swiftshader|software webgl|GL Driver Message/i;
    const record = (source, level, text) => {
      const key = `${level}\n${text}`;
      if (seen.has(key)) return;
      seen.add(key);
      messages.push({ source, level, text });
    };
    page.on("console", (msg) => {
      // Avisos de renderização por software chegam como console 'warning'.
      if (msg.type() === "warning" && RENDERING_NOISE.test(msg.text())) {
        skipped.push({ source: "console", level: msg.type(), text: msg.text() });
        return;
      }
      record("console-api", msg.type(), msg.text());
    });
    page.on("pageerror", (err) => {
      record("pageerror", "error", err.message.split("\n")[0]);
    });
    page.on("requestfailed", (req) => {
      record("requestfailed", "error", `${req.url()} — ${req.failure()?.errorText ?? "falhou"}`);
    });
    page.on("response", (res) => {
      if (res.status() >= 400) {
        record("response", "error", `${res.url()} — HTTP ${res.status()}`);
      }
    });

    await page.goto(url, { waitUntil: "load", timeout: 30000 });

    // App montado? Sem os marcadores no DOM, o silêncio não prova nada.
    await page.waitForFunction(
      () =>
        document.body.textContent.includes("Enchente Avisa") &&
        document.body.textContent.includes("Nível da água agora") &&
        document.body.textContent.includes("Simule a chuva"),
      { timeout: 15000 },
    );
    // O gráfico tem que ter montado (canvas presente) — sem ele, o check
    // não prova que o app renderizou.
    const hasCanvas = await page.evaluate(() => !!document.querySelector("canvas.chart"));
    if (!hasCanvas) {
      throw new Error(
        "o gráfico não montou (nenhum canvas.chart) — o check não pode afirmar console silencioso sobre uma página que não renderizou.",
      );
    }

    await sleep(settleMs);

    // Interação básica (A39): mover os sliders, trocar de cenário,
    // simular falha do sensor e restaurar, abrir a configuração — cada
    // passo com pausa para o app reagir.
    const interaction = await page.evaluate(async () => {
      const out = [];
      const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
      const setRange = async (el, v) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(el, String(v));
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        await sleepMs(900);
      };
      const btn = (name) =>
        [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === name);
      const rain = document.querySelector('[data-el="rain"]');
      if (rain) {
        await setRange(rain, 110);
        out.push("chuva -> 110 mm/h");
      } else out.push("ausente: slider de chuva");
      const enxurrada = btn("Enxurrada");
      if (enxurrada) {
        enxurrada.click();
        out.push("cenário -> Enxurrada");
        await sleepMs(2500);
      } else out.push("ausente: botão Enxurrada");
      const falha = btn("Simular falha do sensor");
      if (falha) {
        falha.click();
        out.push("falha do sensor simulada");
        await sleepMs(2500);
        const restaurar = btn("Restaurar sensor");
        if (restaurar) {
          restaurar.click();
          out.push("sensor restaurado");
          await sleepMs(1500);
        }
      } else out.push("ausente: botão de falha do sensor");
      const water = document.querySelector('[data-el="water"]');
      if (water) {
        await setRange(water, 45);
        out.push("nível manual -> 45 cm");
      } else out.push("ausente: slider de nível");
      return out;
    });
    for (const line of interaction ?? []) console.log(`  interação: ${line}`);

    await sleep(2000); // última janela para mensagens tardias

    console.log(`\nURL verificada: ${url}`);
    if (skipped.length > 0) {
      console.log(
        `Avisos de renderização por software ignorados (ruído do ambiente, sem GPU — ver scripts/console-check.mjs): ${skipped.length}`,
      );
      for (const m of skipped) console.log(`  [ignorado] [${m.level}] (${m.source}) ${m.text}`);
    }
    console.log(`Mensagens no console: ${messages.length}`);
    if (messages.length > 0) {
      for (const m of messages) {
        console.log(`  [${m.level}] (${m.source}) ${m.text}`);
      }
      console.log("\nA39 NÃO PASSA: o console tem que estar TOTALMENTE silencioso (zero mensagens).");
      exitCode = 1;
    } else {
      console.log("A39 PASSA: console totalmente silencioso (0 mensagens).");
    }
  } finally {
    await browser.close();
  }
  process.exitCode = exitCode;
}

main().catch((err) => {
  console.error(`ERRO no check de console: ${err.message}`);
  process.exitCode = 2;
});
