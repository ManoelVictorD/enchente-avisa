# Enchente Avisa 🌊

> **A água subiu na sua porta. Você fica sabendo antes de perder tudo.**

Sensor ultrassônico de nível de água + alerta no WhatsApp em 3 níveis +
buzzer local — com **simulador sem hardware** para testar a lógica completa
no navegador.

[![CI](https://github.com/ManoelVictorD/enchente-avisa/actions/workflows/ci.yml/badge.svg)](https://github.com/ManoelVictorD/enchente-avisa/actions/workflows/ci.yml)
[![GitHub Pages](https://img.shields.io/badge/demo-GitHub%20Pages-0e5563)](https://manoelvictord.github.io/enchente-avisa/)
[![License: MIT](https://img.shields.io/badge/License-MIT-2f7d4f.svg)](LICENSE)

**Demo ao vivo (simulador):** https://manoelvictord.github.io/enchente-avisa/

## A dor

Minas Gerais já registra **3 mortes e 52 emergências** neste período
chuvoso (Defesa Civil, 01/12/2026) — e quem mora em área baixa não tem
aviso da água subindo na porta dele. Hoje o aviso é olhar pela janela, o
grupo de WhatsApp dos vizinhos ou a sirene da Defesa Civil, quando há.
O Enchente Avisa mede o nível na porta e avisa **antes** de a água entrar:
WhatsApp em 3 níveis + buzzer na casa, com decisão local (funciona mesmo
sem internet).

## Como funciona

```
HC-SR04 --(distância, 1 Hz)--> mediana de 3 --> água = altura − distância
  --> 3 leituras confirmam a mudança (debounce) + histerese de 5 cm
  --> NÍVEL: Normal → Atenção (20 cm) → Alerta (40 cm) → Emergência (60 cm)
  --> buzzer local + LED + MQTT + WhatsApp
```

| Nível | Água | O que fazer |
|---|---|---|
| **Atenção** | ≥ 20 cm | Tire o carro da rua, suba documentos e eletrônicos, avise os vizinhos. |
| **Alerta** | ≥ 40 cm | Desligue a energia no quadro, suba móveis e documentos, prepare-se para sair. |
| **Emergência** | ≥ 60 cm | **Saia agora** para local alto e ligue **199** (Defesa Civil) ou **193** (Bombeiros). Não atravesse água corrente. |

- **Escalada envia na hora.** Repetição do mesmo nível: no máximo 1× a
  cada 15 min (alerta repetido vira ruído e é ignorado quando importa).
- **A água baixou?** Chega o "água baixou" — uma vez.
- **Sensor com falha?** FALHA: buzzer intermitente + mensagem de
  manutenção. O sistema **nunca** afirma "normal" sem leitura.

## Simulador (sem hardware)

O site é o simulador completo: escolha o cenário (céu limpo, chuva fraca,
chuva forte, enxurrada, recuo), mova os sliders de chuva/drenagem/nível,
simule a falha do sensor e veja as mensagens que chegariam no WhatsApp,
o gráfico do nível e o registro de eventos — com a **mesma lógica** do
firmware.

```bash
cd web
npm ci
npm run dev        # ou: npm run build && npm run preview
```

1 segundo real = 1 minuto simulado. O buzzer toca no navegador (ligue o
som no botão "Buzzer").

## Firmware (ESP32)

```bash
cd firmware
cp src/secrets.h.example src/secrets.h   # preencha Wi-Fi e o gateway do WhatsApp
pio run -e esp32dev                      # gravar
pio device monitor                       # acompanhar
pio test -e native                       # testes Unity da lógica (sem hardware)
```

- **Hardware:** ESP32 DevKit + HC-SR04 + buzzer 5 V + 2 LEDs + botão.
  Lista completa com preços em [`docs/bom.md`](docs/bom.md).
- **Ligação:** [`docs/fiacao.md`](docs/fiacao.md).
- **Calibração e WhatsApp:** [`docs/calibracao.md`](docs/calibracao.md).
- **Arquitetura e decisões:** [`docs/architecture.md`](docs/architecture.md).

## Testes

| Suíte | Testes | O que cobre |
|---|---|---|
| `simulator` (vitest) | 56 | fronteiras 20/40/60 cm, histerese, debounce, falha, textos do WhatsApp, limitação de envio, sensor virtual |
| `firmware` (Unity, nativo) | 11 | mesmas fronteiras/histerese/debounce em C++, formatação e limitação de envio |
| `web` (build + console-check) | — | typecheck, lint, build Vite e console do navegador **totalmente silencioso** (0 mensagens) |

```bash
cd simulator && npm ci && npm test
cd firmware && pio test -e native
cd web && npm ci && npm run typecheck && npm run lint && npm run build
```

## Segurança

- Nenhum segredo no código: credenciais só em `secrets.h` (nunca
  commitado); Gitleaks com histórico completo + secret scanning + push
  protection no CI.
- Toda entrada validada: distância fora de 2–400 cm é inválida; apelido
  do local sanitizado; limiares validados antes de aplicar.
- Falha fechada: erro em leitura, validação ou transição resulta em
  FALHA — nunca em falso "normal".
- Sem dado pessoal: o único texto do usuário é o apelido do local, que
  nunca vai para log; o webhook recebe só o texto do alerta.
- CI bloqueante: Gitleaks, `npm audit --audit-level=high`, Semgrep ERROR
  + SARIF, Trivy fs HIGH/CRITICAL + SBOM, zizmor, `actions.lock`
  verificado, console silencioso (A39).
- Modelo de ameaças completo: [`THREAT-MODEL.md`](THREAT-MODEL.md).
  Reporte de vulnerabilidade: [`SECURITY.md`](SECURITY.md).
- **Canary token (A49):** tripwire de detecção — https://canarytokens.com/static/traffic/stuff/981oyyo4f2701453lafj5m64u/payments.js — se alguém acessar essa URL, um alerta vai para o e-mail de monitoramento do mantenedor.

## Limites honestos

- **Protótipo, não dispositivo certificado.** Não substitui os avisos
  oficiais da Defesa Civil nem um sistema certificado de monitoramento
  hidrológico. Em emergência real, saia para local alto e ligue 199/193.
- O HC-SR04 sofre com chuva forte, espuma e obstáculos — a mediana, o
  debounce e a FALHA mitigam, não eliminam. Para instalação permanente,
  prefira o JSN-SR04T (à prova d'água).
- O WhatsApp depende do gateway configurado por você (CallMeBot ou
  WhatsApp Business Cloud API). Sem gateway, o alerta é só local.
- Não mede vazão nem prevê cheia — só o nível onde o sensor está.

## Próximos passos

- [ ] Sensor à prova d'água (JSN-SR04T) como opção de instalação permanente
- [ ] NTP para hora real na mensagem do WhatsApp
- [ ] Segundo sensor (redundância) com votação entre leituras
- [ ] Integração com Home Assistant via MQTT (tópicos já publicados)
- [ ] Alerta por SMS como fallback quando o WhatsApp falhar

## Licença

MIT — ver [`LICENSE`](LICENSE).


Matriz de camadas de testes (baseline A65): [docs/MATRIZ-TESTES.md](docs/MATRIZ-TESTES.md).

## Como usar

Abra o `index.html` da demonstração (link no topo) ou sirva a pasta com qualquer servidor estático local.

Testes: rode a suíte do repositório antes de qualquer mudança (comando no `package.json`/CI). Contribuição: veja `CONTRIBUTING.md`.
