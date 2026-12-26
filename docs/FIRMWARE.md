# Firmware — molde ESP-09

Watchdog ligado, LWT/ultima vontade no broker, OTA assinado com
rollback A/B, TLS fail-closed (sem texto puro com credencial/comando),
heartbeat periodico e HIL/bancada documentados antes de campo.
Item que o hardware atual nao suporta fica registrado aqui com o
motivo fisico, nunca como excecao silenciosa.
## Parâmetros sensíveis e onde vivem (ETSI 5.4, ESP-09, 2026-12-26)

Inventário conferido em `firmware/src/main.cpp`,
`firmware/src/secrets.h.example`, `firmware/partitions_ota_ab.csv` e
`firmware/sdkconfig.secureboot.defaults`:

| Parâmetro | Onde vive | Proteção |
|---|---|---|
| Senha do Wi-Fi e credencial MQTT | Só no `secrets.h` de quem instala, ignorado pelo git | Compilado na imagem; em produção a flash é criptografada em modo release com chave em eFuse |
| URL e chave do gateway de WhatsApp | Só no `secrets.h` local | HTTPS obrigatório, HTTP só em rede local com chave de permissão explícita, número fora do log serial |
| Certificados CA do broker e do gateway | `secrets.h` local | Sem CA pinada o aparelho recusa conectar, em vez de aceitar qualquer certificado |
| Sequência anti-rollback do OTA | NVS do aparelho | Imagem com sequência menor é recusada na instalação |
| Chave privada de assinatura e de secure boot | Fora do repositório, em segredo do CI ou arquivo local de quem provisiona | No repo só a chave pública de verificação e a configuração |

Sem `secrets.h`, o firmware compila com valores vazios e funciona só no
buzzer e no LED: parâmetro sensível nunca tem valor padrão útil, nunca
é gerado de forma previsível e nunca aparece em log. A gravação física
de eFuse segue o procedimento de `docs/PROVISIONAMENTO-ESP09.md`.
