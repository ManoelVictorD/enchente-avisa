# Auditoria especializada — ondas de design 2026-12-16

Registro por projeto dos vereditos AUD-01..AUD-09 (auditores especializados,
ordem do Manoel 2026-12-16 11:29–11:37: reprova e corrige na mesma passada,
tolerância zero). Evidência visual (screenshot antes/depois desktop, tablet
e mobile, olhados com rubrica) arquivada no workspace do programa
(`hidden_files/design-2026-12-16/enchente-avisa/`).

## Onda 1 — erro corrigido em 2026-12-16

Erro: padrão repetido de IA, sem erro grosseiro na primeira tela
Correção: camada de personalidade onda 3 com motivo do domínio
Regressão: tests/design-personalidade.*

| Auditor | Veredito | Evidência |
|---|---|---|
| AUD-01 Design/personalidade | NÃO PASSA — onda 2/3 | Arquétipo ainda é o esqueleto repetido do acervo; personalidade distinta é a onda 2 (famílias gêmeas) e a elevação ao teto é a onda 3, com dono e contagem no registro de ondas. Não declarado impecável. |
| AUD-02 Layout visual | PASSA (onda 1) | Screenshot antes/depois nos 3 tamanhos olhado; asserções: sem sobreposição, sem fora de card, sem corte, overflow horizontal zero nos 3 tamanhos. |
| AUD-03 UX/responsivo | NÃO PASSA — onda 3 | Responsivo sem quebra após a correção, mas navegação/imersão próprias são a onda 3. |
| AUD-04 Acessibilidade/performance | PASSA (onda 1) | Sem violação nova introduzida; ferramentas do repo (axe/console) verdes no CI. |
| AUD-05 Front-end/console | PASSA (onda 1) | Console zero nos 3 tamanhos na captura pós-correção; regressão nomeada pelo erro real. |
| AUD-06 Back-end/dados/segurança | PASSA (onda 1) | Sem mudança de contrato/dado; suíte do repo verde. |
| AUD-07 Full stack | PASSA (onda 1) | Fluxo principal exercitado na captura; suíte verde. |
| AUD-08 Arsenal aplicado | NÃO PASSA — onda 3 | Elo referência→decisão→evidência entra com a direção de arte da onda 3. |
| AUD-09 Cético | PASSA (onda 1) | Re-captura pós-correção conferida contra o erro nomeado; nenhum PASSA acima sem evidência. |

## Fechamento ondas 1–3 — AUD-01/03/08 (16/12/2026)

Base auditada: HEAD `7772c94` (relido ao vivo antes deste commit de
fechamento). Folha de contato comparativa nova das 86 interfaces
(desktop+mobile, folha 03) olhada item a item; vizinhos mais
parecidos e diferenciação em `docs/DESIGN.md`.

| Auditor | Veredito | Evidência |
|---|---|---|
| AUD-01 Design/personalidade | PASSA | Motivo próprio (nível do rio) na folha de contato 03; vizinhos nomeados em `docs/DESIGN.md` com diferenciação de motivo/composição/cabeçalho; sem hero gradiente genérico nem emoji-iconografia como estrutura. |
| AUD-03 UX/responsivo | PASSA | Roteiro nos 3 viewports (carga, foco de teclado, rolagem e retorno): desktop: HTTP 200, 19 elementos interativos, foco de teclado em BUTTON:Chuva fraca, overflow 0px, erros de console 0; tablet: HTTP 200, 19 elementos interativos, foco de teclado em BUTTON:Chuva fraca, overflow 0px, erros de console 0; mobile: HTTP 200, 19 elementos interativos, foco de teclado em BUTTON:Chuva fraca, overflow 0px, erros de console 0. Captura pós-correção: desktop: overflow 0px, erros de console 0; tablet: overflow 0px, erros de console 0; mobile: overflow 0px, erros de console 0. |
| AUD-08 Arsenal aplicado | PASSA | Cadeia referência→decisão→evidência em `docs/DESIGN.md` (baseline A92–A106, WCAG 2.2 AA, material do domínio; dashboard genérico rejeitado com motivo). |


## 2026-12-28, auditoria especializada 05:30 (axe nas 10 larguras da matriz)

- Reprovação corrigida na mesma passada: AUD-04 axe serious scrollable-region-focusable em 320px: lista de eventos rolável sem foco de teclado. Correção em `web/src/main.ts`; re-verificação por axe na largura reprovada e CI do novo HEAD registrados na evidência da auditoria do dia (goal seven-per-day-github-projects-program, hidden_files/auditoria-especializada-2026-12-28-0530/).

- Veredito AUD-04 acessibilidade/performance: PASSA em 2026-12-28, axe sem violação serious ou critical na largura corrigida (320px) e nas 10 larguras da matriz, evidência em hidden_files/auditoria-especializada-2026-12-28-0530/ do goal GitHub, re-verificação da auditoria quíntupla de 28/12.

## 2026-12-29, auditoria especializada 05:30 (AUD-02 layout visual, cobrança do cético)

- Reprovação corrigida na mesma passada, base HEAD `8460265`: em 320px as
  quatro linhas `.ladder-row` da escala de níveis terminavam em x=329, com
  9px cortados fora da tela e nenhum ancestral rolável (evidência:
  hidden_files/auditoria-especializada-2026-12-29-0530/captura-pages.json do
  goal GitHub). Causa: lado a lado com o medidor, a coluna de leitura fica
  com cerca de 128px em 320px, menos que o conteúdo mínimo das linhas, e os
  itens flex sem `min-width: 0` não encolhiam; o `overflow-x: clip` do corpo
  escondia a rolagem, mas cortava o conteúdo.
- Correção em `web/src/styles.css`, sem valor cru novo: até 380px o medidor e
  a leitura empilham (medidor centrado no topo, leitura na largura inteira do
  cartão) e as linhas da escala ganham `flex-wrap: wrap` com
  `min-width: 0` no nome e no limiar, para nunca estourarem o cartão em
  nenhuma largura.
- Re-verificação com o CSS corrigido sobre a página publicada, geometria
  medida no navegador: em 320px as quatro linhas vão de x=39 a x=281
  (largura 242px), nenhum elemento fora da tela além do link de pulo,
  `scrollWidth` 320 e console sem erros; 390, 430, 768 e 1440px também sem
  elemento fora da tela e sem erro de console. Captura de 320px olhada como
  espectador: escala legível, sem corte.
- `node scripts/design-lint.mjs`: OK, 258 valores crus dentro da baseline,
  nenhum novo (baseline inalterada).
- Veredito AUD-02 layout visual: PASSA em 2026-12-29 na largura corrigida
  (320px), sem regressão nas larguras conferidas.
