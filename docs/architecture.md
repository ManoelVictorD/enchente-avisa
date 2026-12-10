# Enchente Avisa — Arquitetura

> Sensor ultrassônico de nível de água + alerta no WhatsApp em 3 níveis +
> buzzer local, com simulador sem hardware. Categoria (baseline): **firmware/IoT
> + site estático sem dados de usuário** (seção 1 + seção 3 + adaptações de
> firmware). Sem back-end, sem conta, sem banco de dados de usuário.

## O problema

Minas Gerais registra 3 mortes e 52 emergências neste período chuvoso
(Defesa Civil, 01/12/2026). Quem mora em área baixa não tem aviso da água
subindo na porta dele: hoje, o aviso é olhar pela janela, o grupo de
WhatsApp dos vizinhos ou a sirene da Defesa Civil — quando há. O Enchente
Avisa dá ao morador o aviso que falta, com hardware barato (ESP32 +
HC-SR04 + buzzer) e uma lógica que pode ser testada sem hardware nenhum.

## Validação da dor (conhecimento-engenharia.md, §8 — 6 perguntas)

1. **Quem paga** — o morador de área baixa/ribeirinha (casa própria, carro
   na rua, documentos no andar de baixo) e, como segundo público, a Defesa
   Civil municipal que quer um alerta barato por rua.
2. **Qual dor** — "a água sobe na porta de casa de madrugada e ninguém
   avisa a tempo de tirar o carro, os documentos e a família".
3. **O que ele usa hoje** — olhar pela janela, grupo de WhatsApp de
   vizinhos, sirene da Defesa Civil quando há. Nada mede o nível na porta.
4. **Quanto vale resolver** — uma enchente leva carro, eletrodomésticos e
   documentos; no período chuvoso atual já são 3 mortes em Minas. O custo
   do hardware é de dezenas de reais; o custo de não saber é a perda total.
5. **Como ele descobre o produto** — busca por "alerta de enchente",
   Defesa Civil, comunidade, GitHub.
6. **Menor entregável que prova o valor** — sensor + 3 níveis + alerta no
   WhatsApp + buzzer + simulador web. Uma noite de construção.

## Decisões (ADRs)

### ADR-1 — A decisão é local; a rede é só telemetria
O ESP32 decide o nível e toca o buzzer sem depender de Wi-Fi, MQTT ou
WhatsApp. Se a rede cair no meio da chuva — o cenário mais provável — o
alerta local continua. A rede só transporta telemetria e o WhatsApp.
Consequência: o firmware precisa de toda a lógica embarcada (classificação,
histerese, debounce), não de um servidor.

### ADR-2 — Limiares em altura de água, não em distância do sensor
O morador pensa em "quantos cm de água na minha porta", não em "quantos
cm do sensor ao espelho d'água". Os limiares (20/40/60 cm) são alturas de
água; a conversão `água = altura do sensor − distância` vive numa única
função (`DistanceToWaterCm` / `distanceToWaterCm`), testada nos dois lados.

### ADR-3 — Histerese + debounce, sempre
Água oscilando no limiar não pode piscar o alerta nem disparar o WhatsApp
a cada minuto — alerta que pisca é alerta ignorado. Subida imediata
(segurança primeiro), descida só abaixo de `limiar − 5 cm`, e 3 leituras
consecutivas para confirmar qualquer transição. A regra vive em
`simulator/src/levels.ts` + `tracker.ts` e em `firmware/src/level.*`, com
os mesmos testes de fronteira nos dois lados.

### ADR-4 — Fail-closed: sensor ruim nunca é "normal"
Leitura inválida (sem eco, fora da faixa 2–400 cm) 3 vezes seguidas entra
em FALHA: buzzer intermitente, painel em vermelho, mensagem de manutenção
no WhatsApp. O sistema nunca afirma "normal" sem leitura. Uma leitura
válida tira da FALHA.

### ADR-5 — Simulador e firmware compartilham a lógica, não o código
TypeScript (navegador) e C++ (ESP32) não compartilham arquivo, mas
compartilham as regras e os testes: mesmos limiares, mesma histerese,
mesmo debounce, mesmas mensagens. Os testes dos dois lados cobrem as
mesmas fronteiras — se um lado mudar, o outro tem que mudar junto.

### ADR-6 — WhatsApp por gateway do usuário, sem credencial no código
Não existe API gratuita aberta para enviar WhatsApp direto do ESP32. O
firmware envia o texto por POST HTTPS ao gateway configurado pelo usuário
(CallMeBot ou WhatsApp Business Cloud API) em `secrets.h` — arquivo nunca
commitado. O simulador não envia nada: mostra o texto exato que chegaria.

### ADR-7 — Site 100% estático e local
O painel/simulador é um site estático (Vite + TypeScript, zero dependências
de runtime, zero requisições externas). Nada sai do navegador: sem conta,
sem cookie, sem analytics, sem dado pessoal. A única entrada do usuário é
o apelido do local — sanitizado antes de entrar em qualquer texto.

## Componentes

```
firmware/            ESP32 + PlatformIO (Arduino)
  src/main.cpp       leitura HC-SR04, buzzer, LED, Wi-Fi, MQTT, webhook
  src/level.*        classificação + histerese + debounce (lógica pura)
  src/alerts.*       texto do alerta + limitação de envio (lógica pura)
  test/test_level/   testes Unity (nativo) — 11 testes
simulator/           lógica em TypeScript (mesmas regras do firmware)
  src/levels.ts      classificação + histerese
  src/tracker.ts     debounce + falha (máquina de estados)
  src/alerts.ts      texto do alerta + limitação de envio
  src/sensor.ts      sensor virtual (chuva, drenagem, ruído, mediana)
  src/*.test.ts      56 testes (vitest)
web/                 simulador web + painel (Vite + TS, sem framework)
  src/main.ts        medidor, cenários, gráfico, WhatsApp simulado, log
  src/styles.css     design system próprio ("rio em papel")
  scripts/console-check.mjs   verificação A39 (console silencioso)
docs/                bom.md, fiacao.md, calibracao.md, architecture.md
```

## Fluxo de dados

```
HC-SR04 --(distância, 1 Hz)--> mediana de 3 --> água = H - distância
  --> LevelTracker (debounce + histerese) --> estado confirmado
  --> AlertManager (escalada imediata, repetição 1×/15 min)
  --> buzzer local + LED + MQTT (telemetria 10 s) + WhatsApp (gateway)
```

No simulador, o HC-SR04 é trocado pelo `VirtualSensor` (chuva em mm/h →
subida de nível, drenagem em cm/min → descida, ruído ±1,5 cm). O resto do
pipeline é o mesmo.

## Segurança (resumo — o detalhe está no THREAT-MODEL.md)

- Nenhum segredo no código: `secrets.h` no `.gitignore`; Gitleaks com
  histórico completo + secret scanning + push protection.
- Entrada validada: distância fora de 2–400 cm é inválida; apelido do
  local sanitizado (sem quebra de linha, 60 caracteres); limiares
  validados antes de aplicar (ordem, faixa, finitude).
- Falha fechada: erro em leitura, validação ou transição resulta em
  FALHA/negação — nunca em liberação ou falso "normal".
- Sem dado pessoal: o único texto do usuário é o apelido do local, que
  nunca vai para log; o webhook recebe só o texto do alerta.
- CSP via meta (sem `frame-ancestors` — só vale por header) + frame-buster
  em JS; zero dependências externas no site (sem SRI a gerenciar porque
  não há nada externo); console verificado silencioso (A39).
- CI bloqueante: Gitleaks, `npm audit --audit-level=high`, Semgrep ERROR +
  SARIF, Trivy fs HIGH/CRITICAL + SBOM, zizmor, actions.lock verificado,
  firmware (PlatformIO: testes Unity + build ESP32), console silencioso.

## O que NÃO faz (limites honestos)

- Não é dispositivo certificado de monitoramento hidrológico nem substitui
  os avisos oficiais da Defesa Civil.
- O HC-SR04 mede distância até a superfície da água — chuva forte,
  espuma e objeto passando podem gerar leituras ruins; a mediana, o
  debounce e a FALHA mitigam, não eliminam.
- O WhatsApp depende do gateway do usuário (CallMeBot tem limite de
  mensagens; a Cloud API exige conta Meta). Sem gateway, o alerta é só
  local (buzzer + LED).
- Não há medição de vazão nem previsão de cheia — só o nível onde o
  sensor está instalado.
