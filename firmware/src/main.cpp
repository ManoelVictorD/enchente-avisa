// enchente-avisa — firmware ESP32.
//
// Mede o nível da água com ultrassônico HC-SR04, decide o nível localmente
// (3 leituras para confirmar, histerese de 5 cm), toca o buzzer no padrão
// de cada nível, publica telemetria por MQTT e envia o alerta no WhatsApp
// pelo gateway configurado em secrets.h.
//
// SEGURANÇA (ler antes de ligar):
// - Protótipo, NÃO é dispositivo certificado de monitoramento hidrológico.
//   É um auxílio de alerta — não substitui os avisos da Defesa Civil.
// - A decisão de alerta é LOCAL: se o Wi-Fi/MQTT cair, o buzzer e o LED
//   continuam funcionando. A rede só serve para telemetria e WhatsApp.
// - Fail-safe: sensor sem resposta → estado FALHA + buzzer intermitente,
//   nunca falso "normal".
// - Nenhuma credencial no código: Wi-Fi, MQTT e o gateway do WhatsApp
//   vivem em secrets.h (gerado a partir de secrets.h.example, nunca
//   commitado). Sem secrets.h, o firmware compila com placeholders e só
//   funciona localmente (buzzer + LED).
// - O webhook do WhatsApp recebe só o texto do alerta — nunca dado pessoal
//   além do apelido do local configurado por você.
//
// Pinos (ver docs/fiacao.md):
//   HC-SR04 TRIG -> GPIO 5 | ECHO -> GPIO 18 | Buzzer -> GPIO 25
//   LED verde -> GPIO 2 | LED vermelho -> GPIO 4 | Botão silenciar -> GPIO 0
#include <Arduino.h>
#include <Preferences.h>
#include "esp09_guard.h"
#include "esp09_ota.h"
#include <HTTPClient.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>

#include <esp_task_wdt.h>

#include <cstdio>
#include <cstring>

#include "alerts.h"
#include "webhook_url.h"
#include "level.h"

#if __has_include("secrets.h")
#include "secrets.h"
#else
#define WIFI_SSID ""
#define WIFI_PASSWORD ""
#define MQTT_BROKER ""
#define MQTT_PORT 8883
#define MQTT_USE_TLS 1
#define MQTT_CA_CERT ""
#define WHATSAPP_ALLOW_HTTP_LAN 0
#define MQTT_USER ""
#define MQTT_PASSWORD ""
#define WHATSAPP_WEBHOOK_URL ""
#define WEBHOOK_CA_CERT ""
#define LOCATION_NAME "sua casa"
#endif

#ifndef MQTT_USE_TLS
#define MQTT_USE_TLS 1
#endif
#ifndef MQTT_CA_CERT
#define MQTT_CA_CERT ""
#endif
#ifndef WHATSAPP_ALLOW_HTTP_LAN
#define WHATSAPP_ALLOW_HTTP_LAN 0
#endif
#ifndef WEBHOOK_CA_CERT
#define WEBHOOK_CA_CERT ""
#endif

using namespace enchenteavisa;

// ---- pinos ----
static constexpr uint8_t kPinTrig = 5;
static constexpr uint8_t kPinEcho = 18;
static constexpr uint8_t kPinBuzzer = 25;
static constexpr uint8_t kPinLedGreen = 2;
static constexpr uint8_t kPinLedRed = 4;
static constexpr uint8_t kPinSilenceButton = 0;

// ---- calibração (ajustar na instalação — ver docs/calibracao.md) ----
// Altura do sensor: enchenteavisa::kSensorHeightCm (300 cm, em level.h).
static constexpr Thresholds kThresholds{20.0f, 40.0f, 60.0f};
static constexpr float kHysteresisCm = 5.0f;
static constexpr uint8_t kConfirmReadings = 3;
static constexpr uint8_t kFaultReadings = 3;

// ---- MQTT ----
static constexpr const char* kMqttTopicTelemetry = "enchente-avisa/telemetria";
static constexpr const char* kTopicStatus = "enchente-avisa/status";
static constexpr const char* kMqttTopicAlert = "enchente-avisa/alerta";
static constexpr unsigned long kTelemetryIntervalMs = 10UL * 1000UL;

// ---- buzzer ----
static constexpr unsigned long kBuzzerRepeatMs = 8000UL;

static WiFiClient wifi_client_plain;
static WiFiClientSecure wifi_client_secure;
static PubSubClient mqtt_client(wifi_client_secure);
static LevelTracker tracker(kSensorHeightCm, kThresholds, kHysteresisCm, kConfirmReadings,
                            kFaultReadings);
static AlertManager alert_manager;
static bool silenced = false;
static unsigned long silenced_until_ms = 0;
static constexpr unsigned long kSilenceMs = 30UL * 60UL * 1000UL;  // 30 min, nunca para sempre
static LevelTracker::State silenced_at_state = LevelTracker::State::kNormal;
static unsigned long last_telemetry_ms = 0;
static unsigned long last_buzzer_ms = 0;
static unsigned long last_reading_ms = 0;

// Mediana de 3 amostras (mesmo filtro do simulador).
static float ReadDistanceMedianCm() {
  float samples[3];
  for (int i = 0; i < 3; i++) {
    digitalWrite(kPinTrig, LOW);
    delayMicroseconds(2);
    digitalWrite(kPinTrig, HIGH);
    delayMicroseconds(10);
    digitalWrite(kPinTrig, LOW);
    // Timeout de 30 ms (~5 m de eco): sem eco, a leitura falhou.
    const unsigned long duration_us = pulseIn(kPinEcho, HIGH, 30000);
    if (duration_us == 0) return -1.0f;
    samples[i] = static_cast<float>(duration_us) * 0.0343f / 2.0f;
    delay(50);
  }
  // Mediana manual (3 elementos).
  if (samples[0] > samples[1]) {
    const float tmp = samples[0];
    samples[0] = samples[1];
    samples[1] = tmp;
  }
  if (samples[1] > samples[2]) {
    const float tmp = samples[1];
    samples[1] = samples[2];
    samples[2] = tmp;
  }
  if (samples[0] > samples[1]) {
    const float tmp = samples[0];
    samples[0] = samples[1];
    samples[1] = tmp;
  }
  return samples[1];
}

static void Beep(uint16_t freq_hz, uint16_t ms) {
  tone(kPinBuzzer, freq_hz, ms);
  delay(ms + 80);
}

static void BuzzerPattern(LevelTracker::State state) {
  if (silenced) return;
  switch (state) {
    case LevelTracker::State::kAtencao:
      Beep(520, 180);
      break;
    case LevelTracker::State::kAlerta:
      Beep(520, 180);
      Beep(520, 180);
      break;
    case LevelTracker::State::kEmergencia:
      Beep(660, 180);
      Beep(660, 180);
      Beep(660, 180);
      break;
    case LevelTracker::State::kFault:
      Beep(330, 120);
      Beep(330, 120);
      break;
    default:
      break;
  }
}

static void UpdateLeds(LevelTracker::State state) {
  digitalWrite(kPinLedGreen, state == LevelTracker::State::kNormal ? HIGH : LOW);
  digitalWrite(kPinLedRed, state == LevelTracker::State::kNormal ? LOW : HIGH);
}

static void PublishTelemetry(float water_cm) {
  if (!mqtt_client.connected()) return;
  char payload[160];
  const char* state_name = "normal";
  switch (tracker.state()) {
    case LevelTracker::State::kAtencao: state_name = "atencao"; break;
    case LevelTracker::State::kAlerta: state_name = "alerta"; break;
    case LevelTracker::State::kEmergencia: state_name = "emergencia"; break;
    case LevelTracker::State::kFault: state_name = "falha"; break;
    default: break;
  }
  std::snprintf(payload, sizeof(payload),
                "{\"agua_cm\":%.1f,\"estado\":\"%s\",\"sensor_altura_cm\":%.0f}",
                water_cm, state_name, kSensorHeightCm);
  mqtt_client.publish(kMqttTopicTelemetry, payload, true);
}

// Retorna true SOMENTE com HTTP 2xx do gateway — e so entao o chamador
// chama AlertManager::ConfirmSent(). Sem rede/URL/https, retorna false e
// a decisao continua pendente para retentativa com backoff curto.

static bool SendWhatsApp(const char* text) {
  if (WHATSAPP_WEBHOOK_URL[0] == '\0' || WiFi.status() != WL_CONNECTED) return false;
  if (!enchenteavisa::WebhookUrlAllowed(WHATSAPP_WEBHOOK_URL, WHATSAPP_ALLOW_HTTP_LAN != 0)) return false;
  HTTPClient http;
  http.setConnectTimeout(3000);
  http.setTimeout(5000);
  // https sem CA pinada é recusado (fail-closed, como o MQTT): sem isso o
  // HTTPClient poderia cair para modo inseguro e um MITM na rede local
  // leria o alerta e responderia 2xx falso, suprimindo a retentativa.
  // A CA raiz do gateway vai em WEBHOOK_CA_CERT (secrets.h).
  static WiFiClientSecure webhook_client_secure;
  const bool is_https = std::strncmp(WHATSAPP_WEBHOOK_URL, "https://", 8) == 0;
  if (is_https) {
    if (WEBHOOK_CA_CERT[0] == '\0') return false;
    webhook_client_secure.setCACert(WEBHOOK_CA_CERT);
    webhook_client_secure.setTimeout(5);
    if (!http.begin(webhook_client_secure, WHATSAPP_WEBHOOK_URL)) return false;
  } else if (!http.begin(WHATSAPP_WEBHOOK_URL)) {
    return false;
  }
  http.addHeader("Content-Type", "application/json");
  char escaped[kMaxMessageLen * 2];
  size_t n = 0;
  for (size_t i = 0; text[i] != '\0' && n + 2 < sizeof(escaped); i++) {
    const char c = text[i];
    if (c == '\n') {
      escaped[n++] = '\\';
      escaped[n++] = 'n';
    } else if (c == '"' || c == '\\') {
      escaped[n++] = '\\';
      escaped[n++] = c;
    } else if (static_cast<unsigned char>(c) < 0x20) {
      continue;
    } else {
      escaped[n++] = c;
    }
  }
  escaped[n] = '\0';
  char body[sizeof(escaped) + 16];
  std::snprintf(body, sizeof(body), "{\"text\":\"%s\"}", escaped);
  const int code = http.POST(reinterpret_cast<uint8_t*>(body), std::strlen(body));
  http.end();
  return code >= 200 && code < 300;
}

// Reconexao NAO-bloqueante (auditoria 14/12): WiFi.begin() e assincrono;
// nunca esperar em loop — leitura do sensor e buzzer tem prioridade.
// Tentativas com backoff (5s -> 60s); o loop principal chama a cada ciclo.
static unsigned long next_wifi_attempt_ms = 0;
static unsigned long wifi_backoff_ms = 5000;
static unsigned long next_mqtt_attempt_ms = 0;

static void ConnectWifi() {
  if (WIFI_SSID[0] == '\0') return;
  if (WiFi.status() == WL_CONNECTED) {
    wifi_backoff_ms = 5000;
    return;
  }
  const unsigned long now = millis();
  if (static_cast<long>(now - next_wifi_attempt_ms) < 0) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  next_wifi_attempt_ms = now + wifi_backoff_ms;
  wifi_backoff_ms = wifi_backoff_ms * 2 > 60000 ? 60000 : wifi_backoff_ms * 2;
}

static void ConnectMqtt() {
  if (MQTT_BROKER[0] == '\0') return;  // broker vazio = MQTT desativado
  if (mqtt_client.connected()) return;
  if (WiFi.status() != WL_CONNECTED) return;
  const unsigned long now = millis();
  if (static_cast<long>(now - next_mqtt_attempt_ms) < 0) return;
  next_mqtt_attempt_ms = now + 10000;
  if (MQTT_USE_TLS) {
    // TLS com CA pinada quando fornecida em secrets.h (MQTT_CA_CERT);
    // sem CA, setInsecure e recusado: nao conectar e mais seguro que
    // enviar credencial para broker nao autenticado.
    if (MQTT_CA_CERT[0] == '\0') return;
    wifi_client_secure.setCACert(MQTT_CA_CERT);
    wifi_client_secure.setTimeout(5);
    mqtt_client.setClient(wifi_client_secure);
  } else {
    // MQTT_USE_TLS=0 explicito: somente broker na LAN (documentado em
    // secrets.h.example); credencial trafega em claro nessa rede.
    wifi_client_plain.setTimeout(5);
    mqtt_client.setClient(wifi_client_plain);
  }
  mqtt_client.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt_client.setSocketTimeout(5);
  char client_id[32];
  std::snprintf(client_id, sizeof(client_id), "enchente-avisa-%06X",
                static_cast<unsigned int>(ESP.getEfuseMac() & 0xFFFFFF));
  // LWT retido (ESP-09): queda do dispositivo aparece como offline no
  // broker; ao conectar, publica online retido no mesmo topico.
  if (mqtt_client.connect(client_id, MQTT_USER, MQTT_PASSWORD,
                          kTopicStatus, 1, true, "offline")) {
    mqtt_client.publish(kTopicStatus, "online", true);
  }
}

// ESP-09 (2026-12-21): sequencia monotonica de versao persistida em
// NVS (anti-rollback). Downgrade detectado na partida fica registrado
// e sinalizado; a recusa na instalacao exige OTA assinado A/B e
// secure boot em hardware, aberto nomeado em docs/ESPECIALISTAS.md.
// O alerta local nunca e desligado por isto: aparelho de seguranca
// mudo e pior que aparelho em versao antiga sinalizada.
static constexpr uint32_t kFirmwareSeqEsp09 = 2;
static bool g_downgrade_detectado_esp09 = false;
static void VerificarAntiRollbackEsp09() {
  Preferences prefs_esp09;
  prefs_esp09.begin("esp09", false);
  const uint32_t persistida = prefs_esp09.getUInt("fw_seq", 0);
  if (enchenteavisa::DecidirVersao(kFirmwareSeqEsp09, persistida) ==
      enchenteavisa::DecisaoVersao::kDowngradeRecusado) {
    g_downgrade_detectado_esp09 = true;
    Serial.println("ESP-09: downgrade recusado, sequencia persistida maior");
  }
  // A sequencia persistida so avanca na confirmacao de saude da
  // imagem (Esp09OtaSaudeTick no loop): imagem nova que nao
  // confirma retorna a anterior sem virar downgrade.
  prefs_esp09.end();
  Serial.printf("ESP-09: sequencia %u, downgrade detectado: %s\n",
                static_cast<unsigned>(kFirmwareSeqEsp09),
                g_downgrade_detectado_esp09 ? "sim" : "nao");
}

void setup() {
  VerificarAntiRollbackEsp09();
  Serial.begin(115200);
  pinMode(kPinTrig, OUTPUT);
  pinMode(kPinEcho, INPUT);
  pinMode(kPinBuzzer, OUTPUT);
  pinMode(kPinLedGreen, OUTPUT);
  pinMode(kPinLedRed, OUTPUT);
  pinMode(kPinSilenceButton, INPUT_PULLUP);
  digitalWrite(kPinTrig, LOW);
  ConnectWifi();  // assincrono: nao bloqueia a primeira leitura
  ConnectMqtt();
  // Watchdog de tarefa (ESP-09): 30 s sem alimentar o loop reinicia o
  // dispositivo em vez de travar em silencio.
  esp_task_wdt_init(30, true);
  esp_task_wdt_add(nullptr);
}

void loop() {
  enchenteavisa::ota_aparelho::Esp09OtaSaudeTick(kFirmwareSeqEsp09);
  esp_task_wdt_reset();  // watchdog (ESP-09): loop travado reinicia
  const unsigned long now = millis();

  // Botão silenciar (borda de descida, com debounce simples).
  static bool last_button = HIGH;
  const bool button = digitalRead(kPinSilenceButton);
  if (last_button == HIGH && button == LOW) {
    silenced = !silenced;
    if (silenced) {
      silenced_until_ms = now + kSilenceMs;
      silenced_at_state = tracker.state();
    }
    delay(50);
  }
  // Silencio expira sozinho (30 min) e re-arma em escalada de nivel/FALHA.
  if (silenced && (static_cast<long>(now - silenced_until_ms) >= 0 ||
                   static_cast<uint8_t>(tracker.state()) >
                       static_cast<uint8_t>(silenced_at_state))) {
    silenced = false;
  }
  // Indicacao visual do silencio: LED verde pisca (1 Hz) enquanto silenciado.
  if (silenced) digitalWrite(kPinLedGreen, (now / 500) % 2 == 0 ? HIGH : LOW);
  last_button = button;

  // Leitura a cada 1 s.
  if (now - last_reading_ms >= 1000) {
    last_reading_ms = now;
    const float distance = ReadDistanceMedianCm();
    const bool changed = tracker.Feed(distance, now);
    const auto state = tracker.state();
    UpdateLeds(state);

    if (changed) {
      BuzzerPattern(state);
      last_buzzer_ms = now;
      // Telemetria do evento (sem dado pessoal).
      if (mqtt_client.connected()) {
        char payload[96];
        std::snprintf(payload, sizeof(payload), "{\"evento\":\"nivel\",\"estado\":\"%d\"}",
                      static_cast<int>(state));
        mqtt_client.publish(kMqttTopicAlert, payload, true);
      }
    }

    // Decisao de WhatsApp a cada leitura — inclusive FALHA antes da
    // primeira leitura valida (has_last_water nao gateia a decisao).
    // Decide() nao consome: ConfirmSent() so apos HTTP 2xx; sem rede, a
    // decisao fica pendente e retenta com backoff curto (30-60s).
    {
      const auto decision = alert_manager.Decide(state, tracker.last_water_cm(), now);
      if (decision != AlertManager::Decision::kNone) {
        char message[kMaxMessageLen];
        const uint32_t minutes = (now / 60000UL) % (24UL * 60UL);
        if (alert_manager.BuildMessage(message, sizeof(message), decision, state,
                                       tracker.last_water_cm(), LOCATION_NAME,
                                       minutes / 60, minutes % 60) &&
            SendWhatsApp(message)) {
          alert_manager.ConfirmSent(decision, state, now);
        }
      }
    }

    // Buzzer periódico em ALERTA/EMERGÊNCIA (lembrete, não só transição).
    if (!silenced && (state == LevelTracker::State::kAlerta ||
                      state == LevelTracker::State::kEmergencia) &&
        now - last_buzzer_ms >= kBuzzerRepeatMs) {
      BuzzerPattern(state);
      last_buzzer_ms = now;
    }
  }

  // Telemetria periódica.
  if (now - last_telemetry_ms >= kTelemetryIntervalMs) {
    last_telemetry_ms = now;
    if (mqtt_client.connected()) {
      mqtt_client.loop();
      if (tracker.has_last_water()) PublishTelemetry(tracker.last_water_cm());
    }
  }
  ConnectWifi();
  ConnectMqtt();
  if (mqtt_client.connected()) mqtt_client.loop();
  delay(50);
}
