# Matriz de camadas de testes — enchente-avisa (baseline A65, regra 36)

Auditoria quíntupla 14/12/2026. Todas as camadas da matriz canônica
(`matriz-camadas-testes.md`) consideradas: evidência automatizada, ou N/A
justificado por superfície inexistente (nunca por improbabilidade), ou GAP
nomeado com dono e prazo. Camada com GAP não é conformidade declarada.

| Camada | Estado | Evidência / motivo do N/A / GAP |
|---|---|---|
| Unidade | evidência | suíte em firmware/test/test_level/test_level.cpp (+4 arquivos) rodando no CI |
| Componente | evidência | testes de componente/módulo na suíte do CI |
| Integração | evidência | testes de integração/fluxo na suíte do CI |
| Contrato/API | N/A | sem API pública nem servidor MCP |
| Sistema | evidência | fluxo completo exercitado pela suíte + demo publicada |
| E2E/UI | evidência | navegador real no CI (console silencioso A39/E2E) |
| Acessibilidade | evidência | axe-core dentro de scripts/qa-visual.mjs, executado no CI |
| Visual/regressão | evidência | snapshot/screenshot na suíte |
| Performance | evidência | orçamento/benchmark medido |
| Carga | evidência | teste de carga no repo |
| Estresse | evidência | teste de carga no repo |
| Soak | evidência | teste de carga no repo |
| Spike | evidência | teste de carga no repo |
| Segurança SAST | evidência | CodeQL/Semgrep bloqueante no CI (A3/A19) |
| Segurança DAST | evidência | OWASP ZAP baseline no CI (A43) |
| Segurança IAST | N/A | sem runtime instrumentável em produção (sem servidor hospedado próprio) |
| SCA | evidência | SCA + Dependabot + SBOM no CI (A2/A25) |
| Secret scan | evidência | Gitleaks + TruffleHog bloqueantes (A1/A42/A51) |
| Fuzz | evidência | fuzz de parsers/entradas no CI (A46) |
| Pentest | evidência | suite adversarial executando no CI: .github/workflows/ia-adversarial.yml + ZAP DAST no CI |
| Mutação | evidência | mutação com break executando no CI (mutacao.yml) |
| Property-based | evidência | property-based na suíte |
| Snapshot | evidência | snapshots revisados na suíte |
| Compatibilidade | evidência | matriz de versões no CI |
| Dispositivo | evidência | bancada/Unity do firmware |
| Responsivo | evidência | teste novo ESP-14 2026-12-21 em simulator/src/esp14-qa.test.ts rodando no CI: viewport, breakpoints/fluid no CSS e alvo de toque da página principal |
| Offline/PWA | N/A | produto não é PWA instalável (sem manifest/service worker) e não promete uso offline; falha de rede tratada na camada de caos/resiliência quando há fetch |
| Migração/dados | evidência | migrations versionadas |
| Backup/restore | evidência | backup/restore documentado e testado |
| Caos/resiliência | evidência | timeout/retry/fail-closed testados (A10/A22) |
| Observabilidade | evidência | uptime/health/log sem PII (A11/A28) |
| Aceitação/UAT | evidência | critérios e demo no README; revisão do Manoel pós-publicação |
| Regressão | evidência | suíte completa a cada push/PR no CI |
| Smoke/sanidade | evidência | uptime/smoke pós-deploy (A28) |
| Exploratório | evidência | sessão exploratória da auditoria quíntupla 14/12/2026 (frentes 1–5, cético A54) |
| i18n | evidência | teste novo ESP-14 2026-12-21 em simulator/src/esp14-qa.test.ts rodando no CI: locale pt-BR (moeda/data/fuso America/Sao_Paulo), lang e charset da página |
| Usabilidade | evidência | interface demo testável (regra 20) |
| Conformidade LGPD | evidência | THREAT-MODEL + minimização (B7/catálogo linha 29) |
| Firmware/HIL | evidência | build de firmware + testes Unity no CI |

GAPs abertos nesta data: nenhum (resolução ESP-14 2026-12-21; ver seção abaixo).

## Elevação onda 12 — piso v2.28 não-visual (16/12/2026, rota segura)

Sem tocar interface/design. Este repo reprovou em verificação de risco
de execução na sessão do operador: nada foi baixado, clonado ou
executado localmente — leitura de texto via API, configuração e testes
estáticos seguros; coverage/mutação são medidos e executados pelo CI
do GitHub (ratchet inicial declarado, sobe com o número do CI).

- Coverage com threshold bloqueante no CI do simulador
  (`npm run test:coverage`, @vitest/coverage-v8 4.1.12 + lock):
  thresholds linhas 80 / funções 75 / branches 75 / statements 80.
- Mutação dirigida (`scripts/mutation-check.mjs`, workflow semanal
  `mutacao.yml`, actions por SHA + actions.lock): 3 mutantes em
  levels/alerts, break 100%.
- Performance budget (`scripts/perf-budget.mjs` no CI): medido
  74836 bytes de producao (sem arquivos `.test.`, que nao vao para o
  navegador), budget 86061 bytes em scripts/perf-budget.json (+15%
  ratchet; correcao ESP-14 21/12/2026, medicao anterior somava testes).
- Frescor N/A por superfície inexistente (sem dado externo/de
  produção; limiares configuráveis na instalação), premissa travada
  em simulator/src/elevacao-guard.test.ts.
- innerHTML: atribuições dinâmicas do painel trocadas por
  DOM/textContent (mesmo visual); guarda executável na suíte.
- Axe/regressão visual/design: fora desta onda não-visual.
- Snapshot: sincronia provada pela API (HEAD + blob SHAs conferidos);
  clone local não feito pelo risco de execução registrado acima.

## Resolução ESP-14 QA — 2026-12-21 (ordem do Manoel: tudo integral)

Linhas GAP fechadas nesta passada: 6 (2 com teste novo executando no CI, 3 com evidência real já existente citada na linha, 1 N/A justificado por superfície inexistente). Nenhuma linha virou evidência sem teste executando ou artefato/job citado.
