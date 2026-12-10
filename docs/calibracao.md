# Enchente Avisa — Calibração

> O sensor mede **distância**, não nível. A calibração é transformar a
> distância em "cm de água na minha porta" — e confirmar que os 3 níveis
> disparam onde devem. Faça na instalação e repita a cada 6 meses (o
> sensor pode mover com vento e vibração).

## 1. Meça a altura do sensor

Com uma trena, meça a distância do sensor ao piso, em cm. O padrão do
firmware é **300 cm**. Se a sua instalação for diferente, ajuste:

- Firmware: `kSensorHeightCm` em `firmware/src/main.cpp`.
- Simulador: o campo "altura do sensor" ainda não é editável na tela —
  o padrão do app é 300 cm (a configuração de altura vive no firmware;
  o app é o simulador da lógica).

## 2. Confirme o zero (piso seco)

Com o piso seco, a leitura deve ser a altura do sensor (±2 cm — o ruído
do HC-SR04 é de ±1,5 cm). No monitor serial do PlatformIO (`pio device
monitor`), a telemetria MQTT mostra `agua_cm` perto de 0. Se mostrar
mais de 3 cm com o piso seco, há algo no cone do sensor (toldo, galho,
parede próxima) — afaste o obstáculo.

## 3. Teste os 3 níveis com água de verdade

Suba a água de forma controlada (balde, mangueira) ou desça o sensor
temporariamente num suporte:

| Nível | Água esperada | O que deve acontecer |
|---|---|---|
| ATENÇÃO | 20 cm | LED vermelho acende, 1 bipe, WhatsApp "ATENÇÃO" |
| ALERTA | 40 cm | 2 bipes, WhatsApp "ALERTA" |
| EMERGÊNCIA | 60 cm | 3 bipes, WhatsApp "EMERGÊNCIA" |

Cada transição exige **3 leituras consecutivas** (3 s) — não é
instantânea de propósito. Se o nível não mudar, confira: altura do
sensor, limiares e se o sensor está apontado para a água (não para a
parede).

## 4. Ajuste os limiares para a sua porta

Os limiares padrão (20/40/60 cm) servem para soleira baixa. Se a sua
soleira tem 15 cm, a água entra em casa antes dos 20 cm — baixe o
limiar de ATENÇÃO para 12–15 cm. Regras:

- `atenção < alerta < emergência`, sempre (o firmware e o app rejeitam
  limiar fora de ordem).
- Histerese de 5 cm: a descida exige `limiar − 5 cm`. Com limiares
  muito próximos (ex.: 20/25/30), a histerese come a separação — mantenha
  pelo menos 10 cm entre limiares.
- Depois de mudar, repita o teste do item 3.

## 5. Configure o WhatsApp

1. Copie `firmware/src/secrets.h.example` para `firmware/src/secrets.h`
   (nunca commitar o `secrets.h`).
2. Preencha Wi-Fi e o gateway:
   - **CallMeBot** (grátis, simples): crie a chave no site deles, monte
     a URL `https://api.callmebot.com/whatsapp.php?phone=SEU_NUMERO&text=&apikey=SUA_CHAVE`
     e ponha em `WHATSAPP_WEBHOOK_URL`. Limite gratuito: poucas mensagens
     por hora — suficiente para alerta de enchente (o firmware já limita
     a repetição a 1×/15 min por nível).
   - **WhatsApp Business Cloud API**: exige conta Meta e token — ajuste
     `SendWhatsApp()` em `main.cpp` para enviar o header
     `Authorization: Bearer <token>` (o token vive no `secrets.h`).
3. Force uma escalada (item 3) e confira a mensagem no telefone.
4. Sem gateway configurado, o firmware funciona só local (buzzer + LED)
   — o que já é o alerta principal dentro de casa.

## 6. Teste de falha (faça todo mês)

Cubra o sensor com a mão por 5 segundos: o sistema deve entrar em
FALHA (buzzer intermitente + mensagem de manutenção no WhatsApp) e se
recuperar quando descobrir. Se não entrar em FALHA, a detecção de
sensor ruim está quebrada — não confie no sistema até corrigir.

## 7. Hora do alerta (limitação conhecida)

Sem NTP configurado, a hora da mensagem usa o tempo desde que o ESP32
ligou (não a hora real). Para hora real no WhatsApp, configure o NTP no
`setup()` (biblioteca `time.h`, `configTime(-3 * 3600, 0, "pool.ntp.org")`
para BRT) e passe hora/minuto reais a `BuildMessage()`. A lógica de
alerta não depende da hora — só o texto.
