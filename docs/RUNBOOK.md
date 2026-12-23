# Runbook de operação: Enchente Avisa

Procedimento derivado do README, dos workflows em `.github/workflows/`
e de `docs/SLO.md` e `docs/ROLLBACK.md` deste repositório. Nada aqui
foi inventado: sem endpoint, contato ou etapa que o repositório não
tenha.

## Escopo

Sensor ultrassônico de nível de água com alerta no WhatsApp em 3 níveis e buzzer local, com decisão local mesmo sem internet. O repositório tem firmware em `firmware/`, simulador sem hardware em `simulator/` e a interface web em `web/`, publicada como demo no GitHub Pages.

## Subida local

```bash
cd web && npm ci && npm run dev
cd simulator && npm ci && npm test
cd firmware && cp src/secrets.h.example src/secrets.h
pio run -e esp32dev
pio test -e native
```

Preencha `src/secrets.h` com Wi-Fi e o gateway do WhatsApp antes de gravar o firmware. Esse arquivo nunca é commitado.

## Publicação

Push na branch principal dispara `ci.yml`, `canary-trava.yml`, `fuzz.yml`, `pre-commit.yml`, `scorecard.yml`, `secret-scan.yml`, `socket.yml` e `zap.yml`. O workflow `pages.yml` publica o simulador em https://manoelvictord.github.io/enchente-avisa/ e `release.yml` cuida das releases. Firmware só vai para aparelho com `pio test -e native` verde.

## Saúde e verificação

O `docs/SLO.md` pede demonstração e serviço disponíveis e íntegros, com orçamento de erro mensal de 1% das verificações de uptime. Confira `uptime.yml`, a demo abrindo com console limpo e, no aparelho, a leitura do sensor e os níveis Atenção (20 cm), Alerta (40 cm) e Emergência (60 cm) coerentes com a tabela do README.

## Incidente

- Alerta que não chega: separe as camadas antes de corrigir, leitura do HC-SR04, decisão local, buzzer, MQTT e gateway do WhatsApp. A decisão local funciona sem internet; buzzer calado com água subindo é falha do aparelho, não da rede.
- Nível errado na interface: reproduza no simulador sem hardware antes de tocar no firmware.
- Roteiro geral em `INCIDENT-RESPONSE.md` na raiz.
- Registre o observado, o commit em produção e o horário antes de
  corrigir. Correção entra pelo fluxo normal, com CI verde, nunca por
  edição direta no artefato publicado.
- Vulnerabilidade ou segredo exposto nunca vai para issue pública:
  siga o canal privado de `SECURITY.md`.

## Rollback

- Identifique a última release ou tag boa em GitHub Releases.
- Restaure o artefato dela: no Pages, redeploy do commit da tag; no firmware, a imagem da release, sem tocar dado do usuário.
- Verifique depois: demo abrindo, console limpo, suíte verde no commit restaurado e leitura do sensor coerente no aparelho.
- Registre causa e correção no `CHANGELOG.md` antes de nova release.
- Exercite este roteiro a cada release maior, como pede
  `docs/ROLLBACK.md`.

## Contatos e papéis

- Mantenedor: conta `ManoelVictorD` no GitHub, dona do repositório.
- Dúvida de uso e bug: templates de issue do repositório, sem dado
  pessoal nem segredo, conforme `SUPPORT.md`.
- Segurança: somente o relato privado descrito em `SECURITY.md`.
- Não há plantão, telefone nem e-mail de suporte publicados neste
  repositório; não prometa prazo fora de `SUPPORT.md` e `docs/SLO.md`.
