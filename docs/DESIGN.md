# Design — enchente-avisa

Personalidade registrada no fechamento das ondas de design (16/12/2026),
auditoria AUD-01/03/08 item a item sobre a folha de contato comparativa
nova das 86 interfaces (folha 03, desktop+mobile lado a lado,
arquivada no workspace do programa em
`hidden_files/design-2026-12-16/fechamento/folha-contato/`).

## Direção de arte

Motivo do domínio: **nível do rio**. A identidade nasce do propósito do produto:
tipografia, textura, forma e cor próprias aplicadas sobre a estrutura da
tarefa — não é troca de cor/logo sobre molde genérico, não usa hero
centralizado com gradiente roxo/azul genérico como estrutura, nem emoji
como iconografia.

## Semelhança (AUD-01)

Vizinhos mais parecidos na folha de contato (distância de cor medida nos
screenshots desktop pós-correção): eca-mcp (distância de cor 0.077), agente-paga-conta (distância de cor 0.084), simples-mcp (distância de cor 0.086). Diferenciação provada na
folha: motivo (nível do rio), composição da primeira tela, cabeçalho e hierarquia
distintos dos vizinhos nomeados; o parentesco residual é o fundo claro de
leitura longa comum a ferramentas de documento, não o arquétipo.

## UX (AUD-03)

Roteiro executado nos 3 viewports (desktop 1440, tablet 768, mobile 390):
carga da tarefa principal, foco por teclado, rolagem até o fim e retorno ao
topo. Resultado: desktop: HTTP 200, 19 elementos interativos, foco de teclado em BUTTON:Chuva fraca, overflow 0px, erros de console 0; tablet: HTTP 200, 19 elementos interativos, foco de teclado em BUTTON:Chuva fraca, overflow 0px, erros de console 0; mobile: HTTP 200, 19 elementos interativos, foco de teclado em BUTTON:Chuva fraca, overflow 0px, erros de console 0. Captura pós-correção: desktop: overflow 0px, erros de console 0; tablet: overflow 0px, erros de console 0; mobile: overflow 0px, erros de console 0.

## Arsenal aplicado (AUD-08) — referência → decisão → evidência

| Referência | Decisão | Evidência |
|---|---|---|
| Baseline A92–A106 / regra 52 (design, QA visual, auditores especializados) | Personalidade do domínio (nível do rio) registrada aqui e travada por regressão de design no repo | Folha de contato 03 olhada; screenshot antes/depois nos 3 viewports arquivado |
| WCAG 2.2 AA (contraste, foco visível, alvo de toque) | Foco de teclado e responsivo de uso verificados no roteiro AUD-03 | Roteiro acima: foco alcançável, overflow zero nos 3 viewports |
| Material do domínio do produto (documento/objeto real que o usuário reconhece) | Metáfora visual tirada desse material, não de template de dashboard | Motivo visível na primeira tela da folha de contato |
| Referência genérica de dashboard SaaS (sidebar + KPI cards copiados) | Rejeitada como arquétipo | Composição própria registrada acima; vizinhos nomeados sem cópia de molde |

## Matriz de cobertura e estudo aplicado (A108, 2026-12-17)

Domínio: aviso de enchente por nível da água, identidade rio/papel (nunca paleta Armadaine). Personalidade própria preservada e refinada nesta
passada — nada de template parametrizado só com cor trocada.

| Item | Contemplado antes | Inserido agora |
|---|---|---|
| Estados carregando/vazio/erro | parcial (ver histórico) | estados reais exercitados no navegador (qa-visual) + testes |
| QA visual 1440/768/390 | parcial | screenshot 3 viewports, overflow zero, baseline versionada |
| Axe + console-zero | parcial | axe critical/serious e console/pageerror reprovando no CI |
| Código limpo (A107) | lint/type existentes | pendência órfã e monolito tratados; higiene no CI |
| Testes antecipatórios (A109) | técnicas dispersas | metamórfico/golden/combinatorial nomeados na suíte |
| Especialistas (A110) | AUD-01–09 | vereditos ESP-01–21 em docs/ESPECIALISTAS.md |

Cadeia referência → decisão → evidência:
- Referência: awesome-design-systems (estados) → decisão: skeleton rio, vazio de alertas, falha de sensor com restauração → evidência: scripts/qa-visual.mjs.
- Referência: reduced-motion → decisão: hex da paleta Armadaine fora do CSS (só comentário, identidade já própria) → evidência: web/src/styles.css tokens --river.
- Referência: WCAG AA → decisão: axe/console-zero → evidência: screenshots grupo 5.

## Arsenal 17/12 aplicado (29 referências, matriz A108)

Decisão por referência pertinente a este tipo de projeto; N/A só por superfície
inexistente nomeada. Watchlist sem licença (edge-ai-for-beginners, Qwen-SVG) não é
referência aprovada e não foi usada.

| Referência | Decisão neste repo | Evidência |
|---|---|---|
| mocasus/unprompted | arquétipo nomeado do domínio + filtro anti-slop: personalidade própria conferida na folha de contato do grupo, sem molde recolocado | screenshots 1440/768/390 olhados + comparação entre irmãos no relatório do grupo 5 |
| style-dictionary/style-dictionary + terrazzoapp/terrazzo | token como fonte única: custom properties CSS do repo são a fonte; sem etapa de build de token onde a UI é estática/pequena (custo sem ganho medido) | tokens no CSS servido + axe/contraste no qa-visual |
| ubuwaits/beautiful-web-type | tipografia com prova visual: hierarquia conferida em screenshot, não só declarada | screenshots olhados nos 3 viewports |
| fatihaydost/brand-identity-skill | identidade como sistema medido: paleta/tipo/motivo do domínio preservados e refinados, nunca paleta Armadaine | docs/DESIGN.md + folha de contato |
| darkroomengineering/satus | estudar estrutura imersiva, nunca copiar identidade | composição própria registrada neste DESIGN.md |
| frankxai/awesome-motion-design-agent-skills | motion só onde agrega, sempre com prefers-reduced-motion e QA visual | animações de estado com reduced-motion + qa-visual |
| workersio/breakscale | arquitetura por falha observável: erro explícito com recuperação, nunca falha silenciosa nem dado inventado | estado de erro exercitado no qa-visual |
| anchore/grype | N/A — superfície inexistente: sem container/artefato empacotado neste repo; SCA atual do CI mantido | inventário do repo (sem Dockerfile/artefato) |
| kyverno/kyverno | N/A — superfície inexistente: sem Kubernetes/IaC de cluster | inventário do repo |
| authelia/authelia | N/A — superfície inexistente: sem login/SSO nem vários serviços autenticados | inventário do repo |
| alchaincyf/huashu-motion | N/A neste repo — filme de lançamento é frente de vídeo, não código do projeto | escopo do repo |
| lvgl/lvgl | N/A — superfície inexistente: sem tela embarcada (buzzer/WhatsApp + painel web) | inventário firmware/web |
| Turfjs/turf + uber/h3 | N/A — superfície inexistente: sem mapa de cobertura geográfica | inventário do repo |
