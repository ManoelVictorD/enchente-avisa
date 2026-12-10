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
#include <HTTPClient.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include <WiFiClient.h>

#include <cstdio>
#include <cstring>

#include "alerts.h"
#include "level.h"

#if __has_include("secrets.h")
#include "secrets.h"
#else
#define WIFI_SSID ""
#define WIFI_PASSWORD ""
#define MQTT_BROKER "192.168.0.100"
#define MQTT_PORT 1883
#define MQTT_USER ""
#define MQTT_PASSWORD ""
#define WHATSAPP_WEBHOOK_URL ""
#define LOCATION_NAME "sua casa"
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
static constexpr const char* kMqttTopicAlert = "enchente-avisa/alerta";
static constexpr unsigned long kTelemetryIntervalMs = 10UL * 1000UL;

// ---- buzzer ----
static constexpr unsigned long kBuzzerRepeatMs = 8000UL;

static WiFiClient wifi_client;
static PubSubClient mqtt_client(wifi_client);
static LevelTracker tracker(kSensorHeightCm, kThresholds, kHysteresisCm, kConfirmReadings,
                            kFaultReadings);
static AlertManager alert_manager;
static bool silenced = false;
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

static void SendWhatsApp(const char* text) {
  // Sem gateway configurado, não há para onde enviar — o buzzer local
  // continua sendo o alerta. O texto nunca vai para o log serial.
  if (WHATSAPP_WEBHOOK_URL[0] == '\0' || WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  http.begin(WHATSAPP_WEBHOOK_URL);
  http.addHeader("Content-Type", "application/json");
  // O gateway (CallMeBot ou Cloud API) recebe só o texto do alerta.
  // O texto tem quebras de linha — escapar para JSON válido (senão o
  // gateway rejeita o corpo). O buffer comporta o texto (<= 512) com folga.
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
      continue;  // caractere de controle: descartar, nunca vazar
    } else {
      escaped[n++] = c;
    }
  }
  escaped[n] = '\0';
  char body[sizeof(escaped) + 16];
  std::snprintf(body, sizeof(body), "{\"text\":\"%s\"}", escaped);
  const int code = http.POST(reinterpret_cast<uint8_t*>(body), std::strlen(body));
  if (code > 0) {
    (void)code;
  }
  http.end();
}

static void ConnectWifi() {
  if (WIFI_SSID[0] == '\0') return;
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(500);
  }
}

static void ConnectMqtt() {
  if (MQTT_BROKER[0] == '\0' || !mqtt_client.connected()) {
    if (WiFi.status() != WL_CONNECTED) return;
    mqtt_client.setServer(MQTT_BROKER, MQTT_PORT);
    char client_id[32];
    std::snprintf(client_id, sizeof(client_id), "enchente-avisa-%06X",
                  static_cast<unsigned int>(ESP.getEfuseMac() & 0xFFFFFF));
    mqtt_client.connect(client_id, MQTT_USER, MQTT_PASSWORD);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(kPinTrig, OUTPUT);
  pinMode(kPinEcho, INPUT);
  pinMode(kPinBuzzer, OUTPUT);
  pinMode(kPinLedGreen, OUTPUT);
  pinMode(kPinLedRed, OUTPUT);
  pinMode(kPinSilenceButton, INPUT_PULLUP);
  digitalWrite(kPinTrig, LOW);
  ConnectWifi();
  ConnectMqtt();
}

void loop() {
  const unsigned long now = millis();

  // Botão silenciar (borda de descida, com debounce simples).
  static bool last_button = HIGH;
  const bool button = digitalRead(kPinSilenceButton);
  if (last_button == HIGH && button == LOW) {
    silenced = !silenced;
    delay(50);
  }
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

    // Decisão de WhatsApp (a cada leitura, com limitação interna).
    if (tracker.has_last_water()) {
      const auto decision = alert_manager.Decide(state, tracker.last_water_cm(), now);
      if (decision != AlertManager::Decision::kNone) {
        char message[kMaxMessageLen];
        // Hora local aproximada (sem NTP: usa o uptime; com NTP, trocar
        // por hora real — ver docs/calibracao.md).
        const uint32_t minutes = (now / 60000UL) % (24UL * 60UL);
        if (alert_manager.BuildMessage(message, sizeof(message), decision, state,
                                       tracker.last_water_cm(), LOCATION_NAME,
                                       minutes / 60, minutes % 60)) {
          SendWhatsApp(message);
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
    ConnectWifi();
    ConnectMqtt();
    if (mqtt_client.connected()) {
      mqtt_client.loop();
      if (tracker.has_last_water()) PublishTelemetry(tracker.last_water_cm());
    }
  }
  if (mqtt_client.connected()) mqtt_client.loop();
  delay(50);
}
