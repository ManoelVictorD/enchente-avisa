# enchente-avisa — Modelo de ameaças (THREAT-MODEL)

> Categoria do projeto (baseline): **firmware/IoT + site estático sem
> dados de usuário**. Vale a seção 1 (A1–A40) + seção 3 (sites estáticos,
> com adaptações) + as adaptações de firmware da baseline. A seção 2
> (back-end com dados de usuário) é **N/A** — não há conta, login, banco
> de dados de usuário nem dado pessoal (ver a tabela de N/A abaixo).
> Não há exceções a itens obrigatórios neste projeto (nenhuma exceção foi
> pedida ao Manoel nem concedida — registrar exceção não é cumprir).

## 1. Ativos ("joias da coroa")

| Ativo | Onde vive | Impacto se comprometido |
|---|---|---|
| Credenciais de Wi-Fi do firmware | `firmware/src/secrets.h` (nunca commitado) | Acesso à rede local da casa |
| Chave do gateway do WhatsApp | `firmware/src/secrets.h` (nunca commitado) | Envio de mensagem em nome do morador (spam/golpe) |
| Integridade do nível medido | ESP32 + painel | Leitura falsa esconde a enchente (falsa sensação de segurança) ou dispara alerta falso (o morador aprende a ignorar) |
| Histórico de alertas | Registro de eventos do painel (local, navegador) | Histórico alterado/apagado esconde que o alerta falhou |
| Código do repositório + CI | GitHub + Actions | Supply-chain: código malicioso no firmware ou no painel |

## 2. Atores e vetores

| Ator | Vetor | Controle |
|---|---|---|
| Atacante na rede local | Publica telemetria MQTT falsa; dispara WhatsApp falso | Broker MQTT por padrão local; telemetria validada por tipo/faixa no painel (estado fora da allowlist é descartado); o gateway do WhatsApp só aceita o texto do firmware autenticado pela chave em `secrets.h` |
| Atacante remoto (internet) | Explora o painel ou o broker expostos | O painel é um site estático (sem back-end, sem porta); o broker MQTT não é exposto por padrão — expor exige autenticação + ACL (documentado) |
| Desenvolvedor/contribuidor | Commita segredo por engano; dependência vulnerável/maliciosa; workflow comprometido | Gitleaks bloqueante (histórico completo) + secret scanning + push protection; `npm audit --audit-level=high` bloqueante; checagem A36 (versões comprometidas conhecidas) no CI; Dependabot alerts + security updates; actions.lock + verificação no CI (A34); Actions por SHA (A17); zizmor (A34) |
| Atacante com acesso físico | Lê o `secrets.h` do ESP32; desliga ou move o sensor | Acesso físico ao ESP32 não é mitigado em software (fora do escopo — o sensor fica na porta do morador); o fail-safe cobre o sensor desconectado/obstruído (estado FALHA, nunca falso "normal") |
| Operador distraído | Confia no protótipo como se fosse sistema certificado | Ressalva de protótipo não certificado em 4 lugares (README, painel, `docs/architecture.md`, firmware) |
| Usuário malicioso (app) | Injeta texto no apelido do local (quebra de linha, HTML, JS) | Apelido sanitizado (`sanitizeLocation` / `SanitizeLocation`: sem controle, sem quebra de linha, 60 caracteres) e renderizado por `textContent` ou com escape — nunca como HTML |

## 3. Controles por camada (baseline)

| Item | Status | Evidência |
|---|---|---|
| A1 Gitleaks bloqueante (histórico completo) | ✅ PASSA | Job `gitleaks` no CI (`fetch-depth: 0`); secret scanning + push protection habilitados no repo |
| A2 `npm audit --audit-level=high` bloqueante | ✅ PASSA | Jobs `audit` no CI (web + simulador); Trivy fs HIGH/CRITICAL bloqueante |
| A3 SAST bloqueante (Semgrep ERROR + SARIF) | ✅ PASSA | Job `semgrep` (Semgrep `--config auto --severity ERROR --error` + upload SARIF ao code scanning) |
| A4 Dependabot alerts + security updates | ✅ PASSA | Habilitado no repo (verificação pós-publicação) + `dependabot.yml` |
| A5 Secret scanning + push protection | ✅ PASSA | Habilitado no repo (verificação pós-publicação) |
| A6 HTTPS em tudo | ✅ PASSA | Nenhuma URL `http://` fora `localhost`/`127.0.0.1` (verificado por grep); site servido por HTTPS no Pages |
| A7 Security headers | ✅ PASSA | GitHub Pages (N/A para header — sem servidor próprio). Compensação: CSP via `<meta http-equiv>` (sem `frame-ancestors`, que só vale por header) + frame-buster em JS + **zero dependências externas** (nada de SRI a gerenciar porque não há nada externo) |
| A8 Erro sem vazar informação | ✅ PASSA | Erros do app aparecem como mensagem genérica na linha de estado; sem stack trace, sem caminho interno |
| A9 Validação de entrada | ✅ PASSA | Distância validada (2–400 cm); limiares validados (ordem, faixa, finitude); apelido do local sanitizado; sliders e botões em allowlist; testes de rejeição (TS + C++) |
| A10 Resiliência a dado ruim | ✅ PASSA | Leitura inválida → FALHA (nunca crash); NaN/negativo não quebra a classificação; tick do app com try/catch (erro aparece na UI, nunca no console); testes cobrem NaN, null, string e fora de faixa |
| A11 Logs sem dados sensíveis | ✅ PASSA | Nenhum log com credencial ou dado pessoal; o texto do WhatsApp nunca vai para o log serial; registro de eventos só com nível e hora |
| A12 CI verde no main | ✅ PASSA | Verificado pós-publicação (run do CI no HEAD) |
| A13 README + SECURITY.md | ✅ PASSA | Ambos na raiz; SECURITY.md com canal de reporte (e-mail) |
| A14 Dependências atualizadas, nada EOL | ✅ PASSA | Node 24.24.0 (CI), TypeScript 5.9, Vite 6, Vitest 4.1, `espressif32@6.10.0` fixado |
| A15 Branch protection no main | ✅ PASSA | Ativada pós-publicação (status checks do CI exigidos, sem exigir PR, `enforce_admins=false`) |
| A16 Dependency review em PRs | ✅ PASSA | Workflow `dependency-review.yml` (falha em HIGH) |
| A17 Actions por SHA | ✅ PASSA | Todas as Actions por SHA completo (A34 — lockfile é o sucessor do pin por SHA para `uses:`); sem imagem de container neste projeto |
| A18 OSSF Scorecard | ✅ PASSA | Workflow `scorecard.yml` (publica SARIF) |
| A19 SARIF enviado ao code scanning | ✅ PASSA | Semgrep + Trivy + Scorecard enviam SARIF |
| A20 Timeout e limite de payload | ✅ PASSA | Webhook com timeout do HTTPClient (padrão); texto do alerta limitado a 512 bytes; site estático sem back-end (N/A no resto) |
| A21 Teste adversário com IA | ✅ PASSA | Ver §5 abaixo (vetores tentados e resultados) |
| A22 Resiliência e previsibilidade | ✅ PASSA | Máquina de estados explícita com log de transições; decisão local (não depende da rede); ambiente reproduzível por `npm ci` + `pio` (setup por script, não manual) |
| A23 Permissões mínimas do CI | ✅ PASSA | `contents: read` no topo; `security-events: write` só nos jobs de SARIF; `pages: write` + `id-token: write` só no job de deploy |
| A24 Segurança de container | N/A | Sem Docker neste projeto |
| A25 SBOM + proveniência | ✅ PASSA | Job `sbom` gera CycloneDX (`npm sbom`) e publica como artefato do CI |
| A26 Plano de resposta a incidente | ✅ PASSA | `SECURITY.md` (quem age, conter, prazo P0 24 h, comunicar, registrar) |
| A27 Segurança de domínio | N/A | Sem domínio próprio neste projeto |
| A28 Monitoramento e alerta | N/A (P2) | Site estático sem uptime externo; alertas do GitHub (Dependabot, code scanning) cobrem o repo |
| A29 PWA / service worker | N/A | Não é PWA — não há service worker |
| A30 Mapa OWASP Top 10:2025 + API 2023 | ✅ PASSA | Ver §4 abaixo |
| A31 Security Advisor + teste A/B | N/A | Sem Supabase/banco — não há migration |
| A32 Runtime com patch vigente | ✅ PASSA | Node 24.24.0 no CI (`engines >=24.24.0`); Python 3.12 no CI (firmware) |
| A33 Descompactação segura | N/A | Nenhuma extração de tar/zip no código |
| A34 Texto não confiável nunca alimenta shell/agente + lockfile | ✅ PASSA | Nenhum workflow usa `pull_request_target` nem interpola texto de issue/PR em `run:`; `actions.lock` presente e verificado no CI (`lockfile` job); zizmor no CI; `persist-credentials: false` em todos os checkouts |
| A35 Contas de bot / GitHub Apps | N/A | Nenhum bot/App com escrita neste repo |
| A36 Pacotes maliciosos (MAL-*) | ✅ PASSA | Lockfiles sem as versões comprometidas (verificado por grep); Dependabot alerts habilitados; `npm ci` no CI (nunca `npm install` sem lockfile) |
| A37 Gate de regressão de RLS | N/A | Sem Supabase |
| A38 Ferramentas de acesso remoto | N/A | Nenhuma ferramenta de acesso remoto neste projeto |
| A39 Console do navegador silencioso | ✅ PASSA | Verificado por leitura REAL do console com Playwright headless: **0 mensagens** no carregamento + interação (sliders, cenário, falha do sensor) — ver §6 |
| A40 Contas do operador | N/A (operador) | Conta do operador (Manoel) com passkey — fora do escopo do repo |

### O que NÃO SE APLICA (seção 2 — sem back-end/dados de usuário)

| Item | Por que não se aplica |
|---|---|
| B1 (autenticação) | Não há login nem conta — não há o que autenticar. |
| B2 (autorização/RLS) | Não há banco nem dado de usuário — não há o que autorizar. |
| B3 (criptografia em trânsito, lado servidor) | O site é servido por HTTPS pelo host (Pages); o firmware fala HTTPS com o gateway. Não há conexão própria sem TLS. |
| B4 (criptografia em repouso) | Não há dado armazenado — o conteúdo é público e o histórico fica no navegador do usuário. |
| B5 (segredos em env) | Adaptado ao firmware: credenciais só em `secrets.h` (nunca commitado), nunca no código. |
| B6 (audit logging) | Sem ação de usuário com dado — o registro de eventos do painel é local e sem dado pessoal. |
| B7 (LGPD) | Não há dado pessoal coletado. Sem analytics. |
| B8 (rate limiting) | Não há API própria; o envio de WhatsApp é limitado internamente (1×/15 min por nível). |
| B9 (validação server-side) | Não há servidor. A validação de entrada do lado do cliente/firmware (A9) continua valendo. |
| B10 (injeção) | Sem SQL. XSS mitigado (sem `innerHTML` com dado do usuário; CSP restritiva; texto do alerta escapado no JSON do webhook). |
| B11 (upload) | Não há upload. |
| B12 (backup) | O conteúdo é o próprio repositório Git (o backup é o histórico). |
| B13 (pagamentos) | Não há pagamento. |

## 4. Mapa OWASP (A30)

### OWASP Top 10:2025 (web — simulador)

| Categoria | Achado / cobertura |
|---|---|
| A01 Broken Access Control | Sem recurso por usuário — não há o que controlar. Painel local por desenho. |
| A02 Security Misconfiguration | CSP via meta sem diretiva inválida, frame-buster, sem segredo em config, CI com verificações. |
| A03 Software Supply Chain Failures | Lockfiles, `npm audit`, Trivy, Dependabot, actions.lock, zizmor (A2/A16/A17/A34/A36). |
| A04 Cryptographic Failures | Sem dado sensível armazenado; sem senha no sistema; TLS no Pages e no webhook do firmware. |
| A05 Injection | Sem SQL; XSS mitigado (texto do usuário por `textContent`/escape, CSP sem `unsafe-inline`); JSON do webhook com escape de quebra de linha e aspas. |
| A06 Insecure Design | Fail-safe por desenho (sensor ruim = FALHA, nunca falso "normal"); decisão de alerta local (não depende da rede). |
| A07 Authentication Failures | N/A — sem login. |
| A08 Software or Data Integrity Failures | SBOM (A25), lockfiles, actions.lock, CI bloqueante. |
| A09 Security Logging and Alerting Failures | Registro de eventos local com cap (200 entradas); logs sem segredo (A11). |
| A10 Mishandling of Exceptional Conditions | **Falha fechada**: leitura inválida vira FALHA; erro no tick do app aparece na UI sem quebrar o app; validação rejeitada não muda a configuração. |

### OWASP API Security Top 10:2023 (webhook do firmware)

O firmware é o único cliente do gateway do WhatsApp: BOLA/IDOR N/A (sem
recurso por usuário); autenticação pela chave do gateway em `secrets.h`;
rate limiting interno (1×/15 min por nível); validação de entrada no
texto do alerta (sanitizado, 512 bytes); SSRF N/A (o firmware só chama
a URL do gateway configurado — nenhuma URL vem do usuário).

## 5. Teste adversário (A21) — vetores tentados antes da publicação

Executado localmente em 2026-12-10 contra o simulador (navegador
headless) e contra a lógica (testes):

| # | Vetor | Resultado |
|---|---|---|
| 1 | XSS via apelido do local (`<img src=x onerror=alert(1)>`) | **Bloqueado** — renderizado por `textContent`; o texto do alerta usa escape; nenhum script executa |
| 2 | Quebra de linha no apelido (`Casa\n🚨 GOLPE: ligue 999`) | **Bloqueado** — sanitização tira a quebra; a mensagem continua com 4 linhas exatas (teste automatizado) |
| 3 | Leitura hostil: `NaN`, `-5`, `999`, `"240"` | **Bloqueado** — validação rejeita; classificação não quebra (A10); testes cobrem |
| 4 | Limiares hostis (ordem invertida, 0, NaN, 400 cm) | **Bloqueado** — `validateThresholds` rejeita e nada muda; mensagem de erro na tela |
| 5 | Configuração com histerese 99 e confirmação 0 | **Bloqueado** — faixa validada (0–20 cm, 1–10 leituras) |
| 6 | Água oscilando no limiar (19 ↔ 21 cm) | **Bloqueado** — histerese + debounce seguram o nível (teste automatizado) |
| 7 | Pico isolado do sensor (+40 cm numa amostra) | **Bloqueado** — mediana de 3 amostras filtra (teste automatizado) |
| 8 | Sensor obstruído (3 leituras inválidas) | **Bloqueado** — entra em FALHA, nunca afirma "normal" (teste automatizado) |
| 9 | Texto do alerta com quebra de linha no JSON do webhook | **Bloqueado** — `SendWhatsApp` escapa `\n`, `"` e `\` antes de montar o corpo |
| 10 | Estilo inline no HTML (CSP `style-src 'self'`) | **Encontrado e corrigido** — a legenda usava `style=` inline (5 violações no console); trocado por classes CSS; console re-verificado silencioso (A39) |
| 11 | `frame-ancestors` na meta CSP | **Não cometido** — a diretiva ficou fora da meta (só vale por header); frame-buster em JS |
| 12 | Falta de favicon (`/favicon.ico` 404 no Chrome completo) | **Encontrado pelo CI e corrigido** — o Chrome completo do runner pede o favicon e o 404 quebrava o A39; o `chromium_headless_shell` local não pede favicon e não pegou o gap. Corrigido com favicon SVG inline (data URI, sem requisição externa) no commit `9d02149`; CI verde depois |

Nenhum vetor burlado sem correção ou mitigação documentada.

## 6. Console do navegador (A39)

Verificado por leitura REAL do console com Playwright headless
(`web/scripts/console-check.mjs`): carregamento + interação básica
(slider de chuva, cenário Enxurrada, falha do sensor simulada e
restaurada, nível manual 45 cm) — **0 mensagens** de qualquer nível.
Comando: `npm run build && npm run preview` + `node
scripts/console-check.mjs --url http://127.0.0.1:4197/`.

Re-verificado no CI (job "Console silencioso (A39)", Chrome completo
do runner): a primeira execução encontrou 1 erro de console
(`/favicon.ico` 404 — ver vetor 12 em §5); corrigido na mesma passada
com favicon SVG inline e re-verificado — **0 mensagens** no run
`48496529823` (HEAD `9d02149`), CI totalmente verde.

## 7. Histórico de auditoria

| Data | O quê | Resultado |
| ---- | ----- | --------- |
| 2026-12-10 | Auditoria dupla pós-publicação (frente 1): SASTID #5 — o Scorecard só reconhece CodeQL como SAST; job `CodeQL (security-extended)` (javascript-typescript, simulador + web) adicionado ao CI e incluído nos contextos exigidos da branch protection | Alerta #5 fecha no próximo run do Scorecard (roda a cada push); CI re-verificado verde no novo HEAD |
| 2026-12-10 | Auditoria dupla pós-publicação (frente 1): PinnedDependenciesID #2 — `pip install platformio` sem versão nem hash; trocado para `pipx install platformio==6.2.0` (versão instalada e aprovada pelo CI em 10/12/2026) | Alerta #2 fecha no próximo run do Scorecard; build do firmware re-verificado verde no novo HEAD |
| 2026-12-10 | Baseline v2.7 (A32): Node 24.22.3 → 24.24.0 (release de segurança de 09/dez/2026, 17 CVEs) — `engines` (web + simulator), CI (`setup-node`) e pages.yml | CI re-verificado verde no novo HEAD |

- **Canary token (A49):** PLANTADA 11/12 — URL: https://canarytokens.com/static/traffic/stuff/981oyyo4f2701453lafj5m64u/payments.js alerta para victorduarterabelo@gmail.com (tipo URL, nunca credencial). Se ela for acessada, alguém está bisbilhotando o repositório.

## Cobertura por catálogo de ameaças (A57–A64) — reescrito 14/12/2026

Cobertura declarada **por catálogo e por superfície**, nunca absoluta.
Superfície real deste repo: firmware ESP32 (sensor+buzzer+Wi-Fi+MQTT+webhook WhatsApp) + simulador TS + web estática.
Nível ASVS (A58): L2 (credencial de rede local e alerta de emergência). Achado mapeia ASVS+OWASP+CWE.
KEV∩inventário (A60): Dependabot/audit no CI são a detecção contínua;
alerta aberto vira correção na mesma passada, nunca exceção registrada.
SLSA (A61): sem release binária pública; SBOM/inventário e lockfiles no CI
cobrem a procedência do que é publicado. Humano (A63): callback em número
conhecido e dupla aprovação para mudança sensível; voz/vídeo/rosto não
autenticam. Resposta (A64): `INCIDENT-RESPONSE.md` (ou SECURITY.md onde
indicado) com conter/corrigir/comunicar/registrar.
Toda vulnerabilidade, ainda que improvável, entra na matriz com
prevenção/detecção/teste/evidência nomeados — ou N/A somente por
superfície inexistente, nunca por improbabilidade. Canário A49 plantado
(presença nominal neste documento/README; URL nunca acessada nem
transcrita nesta seção). Matriz de camadas de teste (A65):
`docs/MATRIZ-TESTES.md`.

| # | Ameaça (catálogo) | Aplicação | Prevenção/detecção/teste/evidência ou motivo do N/A |
|---|---|---|---|
| 1 | Broken Access Control/IDOR/BOLA | N/A | superfície inexistente: sem backend/contas; dispositivo de um morador, sem objetos de terceiros |
| 2 | Misconfiguration/headers/CSP | aplicável | web com CSP via meta sem frame-ancestors + frame-buster, console silencioso A39 (`web/scripts/console-check.mjs`, `ci.yml`), ZAP (`zap.yml`) |
| 3 | Supply chain/pacote malicioso | aplicável | lockfiles web/simulador + `npm ci`, PlatformIO com plataforma pinada (`firmware/platformio.ini`), audit/Socket, Dependabot |
| 4 | Injection | aplicável | JSON do webhook montado com escape de aspas/barra/controle (`firmware/src/main.cpp` SendWhatsApp); apelido do local sanitizado sem quebra de linha (`alerts.cpp`/`alerts.ts`); telemetria MQTT é JSON numérico formatado, sem interpolação de texto livre |
| 5 | XSS | aplicável | web: texto do usuário por `textContent`, log escapado (`web/src/main.ts`); CSP sem inline |
| 6 | SSRF | aplicável | URL do gateway configurada pelo operador em `secrets.h`; https obrigatório, http só com flag explícita e host RFC1918/loopback (`WebhookUrlAllowed` em `main.cpp`) |
| 7 | Auth quebrada/credential stuffing | aplicável | Wi-Fi WPA2 e MQTT com usuário/senha por dispositivo em `secrets.h` (nunca commitado); sem login web |
| 8 | Phishing/deepfake IA (humano) | aplicável | alerta traz telefones oficiais 199/193 e ressalva de protótipo não certificado; texto do alerta é fixo, sem link clicável plantável pelo apelido |
| 9 | Segredo vazado | aplicável | credenciais só em `secrets.h` fora do repo (`.gitignore` + exemplo com placeholders); Gitleaks+TruffleHog, canário A49 (presença nominal); texto do WhatsApp nunca vai ao log serial |
| 10 | Crypto fraca/JWT | aplicável | MQTT 8883 com `WiFiClientSecure` + CA pinada por padrão (sem CA não conecta); 1883 em claro só com `MQTT_USE_TLS 0` explícito para LAN, documentado em `secrets.h.example`; webhook https (linha 6) |
| 11 | Desserialização/upload/path traversal | N/A | superfície inexistente: sem upload/desserialização de arquivo; entrada é distância do sensor validada 2–400 cm (`level.cpp`) |
| 12 | XXE/zip-slip | N/A | superfície inexistente: sem XML/zip |
| 13 | Rate limit/custo/DoS | aplicável | rate limit de alerta: escalada imediata, repetição 15 min, falha 60 min, retentativa sem confirmação com backoff 30–60 s (`alerts.cpp`); timeouts HTTP 3/5 s e MQTT 5 s; reconexão Wi-Fi não-bloqueante com backoff |
| 14 | Prompt injection | N/A | superfície inexistente: sem LLM/agente/MCP |
| 15 | Excessive agency/tool misuse MCP | N/A | superfície inexistente: sem MCP/tools; firmware só publica telemetria e alerta fixo |
| 16 | Tool poisoning/memória/RAG | N/A | superfície inexistente: sem MCP/memória/RAG |
| 17 | Vazamento prompt/PII em LLM | N/A | superfície inexistente: sem LLM; dado que sai é nível+apelido do local para o gateway do próprio morador (linha 29) |
| 18 | Modelo ML malicioso/pickle | N/A | superfície inexistente: sem modelo ML; classificação é limiar+histerese (`level.cpp`/`levels.ts`) |
| 19 | CI/CD poisoning/PPE | aplicável | Actions por SHA + `actions.lock` verificado, permissões mínimas, sem `pull_request_target` nem texto de PR/issue em `run:` (`.github/workflows/ci.yml`); detecção: zizmor/Scorecard no CI |
| 20 | Conta bot/GitHub roubada | aplicável | conta do mantenedor com passkey, branch protection, canário A49 |
| 21 | KEV sem patch | aplicável | Dependabot (web/simulador/actions) + audit/Socket; plataforma ESP32 pinada e atualizada por PR |
| 22 | Container/K8s privilegiado | N/A | superfície inexistente: sem container/Kubernetes |
| 23 | Cloud IAM/rede exposta | aplicável | broker MQTT é do operador; padrão seguro 8883/TLS e broker vazio desativa; expor broker exige auth+ACL documentado |
| 24 | IoT credencial/OTA/debug | aplicável | IoT: credencial por dispositivo em `secrets.h`, sem OTA (atualização é regravando via USB — sem superfície OTA), debug serial sem segredo; secure boot/flash encryption não habilitados neste protótipo — residual físico declarado; fail-safe: sensor morto = FALHA, nunca NORMAL (NaN→FALHA) |
| 25 | Mobile storage/pinning | N/A | superfície inexistente: sem app mobile |
| 26 | Desktop auto-update/segredo binário | N/A | superfície inexistente: sem desktop/auto-update |
| 27 | Insider/offboarding | aplicável | mantenedor único, CODEOWNERS + branch protection |
| 28 | Físico: tela/dispositivo | aplicável | acesso físico ao ESP32 pode ler `secrets.h`/desligar o sensor — fora do alcance de software, declarado; silêncio do buzzer expira em 30 min, re-arma em escalada e pisca LED |
| 29 | Privacidade/LGPD/RIPD | aplicável | LGPD: sai só nível da água + apelido do local para gateway/MQTT do morador; sem conta, sem analytics; número do destinatário fica no gateway configurado, nunca em log |
| 30 | Webhook replay/pagamento | aplicável | webhook de saída para gateway do operador, https, timeout curto, confirmação só com HTTP 2xx (`ConfirmSent`); sem pagamento; replay não gera efeito além de alerta repetido limitado pela linha 13 |
| 31 | Race/TOCTOU | aplicável | decisão pendente com estado explícito: Decide não consome, ConfirmSent só após 2xx, retry 30–60 s, escalada maior cancela pendente menor (`alerts.cpp`, testes Unity); rollover de `millis()` tratado por diferenças com sinal nos prazos curtos |
| 32 | DNS takeover/email spoof | aplicável | web no Pages sem domínio próprio; gateway é URL do operador validada por esquema/host |
| 33 | Localhost/dev server exposto | aplicável | sem dev server exposto no firmware; web é estática; simulador roda local sem porta pública |
| 34 | Extensão editor/navegador maliciosa | aplicável | web sem recurso externo; extensão não ganha vetor novo |
| 35 | Malware que chama LLM/agente atacante | N/A | superfície inexistente: sem LLM/agente |
| 36 | Data poisoning/backdoor | aplicável | telemetria falsa na LAN não altera a decisão local (buzzer/LED independem da rede); painel valida estado contra allowlist |
| 37 | Roubo de modelo/inferência | N/A | superfície inexistente: sem modelo para roubar |
| 38 | Backup/ransomware/restore | aplicável | configuração é `secrets.h` do operador + git; restore = regravar firmware e recolocar o arquivo; sem dado persistente no dispositivo |
| 39 | Log forjado/ausente | aplicável | log serial sem credencial nem texto do alerta; registro de eventos do painel só nível+hora |
| 40 | Licença/acessibilidade/performance | aplicável | MIT; painel com rótulos acessíveis; laço de leitura priorizado sobre rede (reconexão não-bloqueante); matriz em `docs/MATRIZ-TESTES.md`, HIL declarado como gap |
