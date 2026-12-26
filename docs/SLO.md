# SLO e recuperação — Enchente Avisa 🌊

- **Objetivo:** demonstração/serviço disponível e íntegro; orçamento
  de erro mensal de 1% das verificações de uptime (quando há uptime).
- **Detecção:** workflow de uptime/console do CI; falha abre alerta e
  só fecha com recuperação verificada, nunca por silêncio.
- **Recuperação:** rollback pela release anterior (docs/ROLLBACK.md);
  dado local do usuário não é tocado pela recuperação.
- **Revisão:** SLO e orçamento revistos a cada rotação de especialistas.
## Orçamento de erro do alerta (ESP-10, 2026-12-26)

O serviço é o morador saber antes: alerta que não chega, nível errado
ou falha do sensor apresentada como normal consomem orçamento como
queda do painel. SLO: 99,5% em janela móvel de 30 dias sobre a suíte do
simulador e do firmware verde e a demonstração no ar, orçamento de
0,5%. O mantenedor apura a cada release de firmware e registra o
consumo junto da versão publicada.

Estourado o orçamento, param as mudanças de limiar e de mensagem:
nenhum ajuste de altura de alerta, nenhum texto novo de WhatsApp e
nenhuma troca de cadência de repetição até a janela se recuperar. Só
passam correção urgente nomeada (alerta que não dispara, falha calada,
OTA recusando imagem boa) e correção de segurança. Quem decide a
retomada é o mantenedor, com a apuração escrita neste arquivo.
