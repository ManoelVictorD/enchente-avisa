# Política de segurança — Enchente Avisa

## Reporte de vulnerabilidade

Encontrou uma falha de segurança? **Não abra issue pública.** Escreva
para **victorduarterabelo@gmail.com** com o assunto
`[enchente-avisa] vulnerabilidade` e:

1. O que encontrou (com passos para reproduzir, se possível).
2. O impacto que você vê.
3. Se quiser, como corrigir.

Prazo de resposta: até **5 dias úteis** para o primeiro retorno; correção
de item crítico (P0) em até **24 h** após a confirmação.

## O que este projeto faz com dados

- **Simulador web:** nenhum dado sai do navegador. Não há conta, cookie,
  analytics nem envio de dado. O único texto do usuário é o apelido do
  local, que só aparece nas mensagens simuladas na tela.
- **Firmware:** o ESP32 envia ao gateway de WhatsApp configurado por
  você **só o texto do alerta** (nível, altura em cm, hora, apelido do
  local). Nenhum outro dado pessoal é coletado, transmitido ou
  armazenado. A telemetria MQTT (nível + estado) vai para o broker
  configurado por você — por padrão, só rede local.
- **Credenciais** (Wi-Fi, MQTT, gateway do WhatsApp) vivem em
  `firmware/src/secrets.h`, arquivo **nunca commitado** (está no
  `.gitignore`). O repositório traz só o `secrets.h.example`.

## Controles de segurança do projeto

- CI bloqueante: Gitleaks (histórico completo), `npm audit
  --audit-level=high`, Semgrep ERROR + SARIF, Trivy fs HIGH/CRITICAL,
  zizmor, `actions.lock` verificado.
- Dependabot alerts + security updates, secret scanning + push protection
  habilitados no repositório.
- Modelo de ameaças: `THREAT-MODEL.md`.

## Plano de resposta a incidente

1. **Quem age:** o mantenedor (Manoel Victor Duarte).
2. **Conter:** revogar a credencial exposta (se houver), corrigir o
   código e publicar a correção.
3. **Prazo:** item crítico em até 24 h; demais em até 7 dias.
4. **Comunicar:** quem usa o projeto é avisado pela release e pelo
   README quando a falha afeta instalação existente.
5. **Registrar:** post-mortem curto no `THREAT-MODEL.md` (o que
   aconteceu, o que mudou para não repetir).
