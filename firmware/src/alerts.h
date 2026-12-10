// enchente-avisa — alertas no WhatsApp (formatação + limitação de envio).
//
// Espelha o simulador (simulator/src/alerts.ts): escalada envia na hora,
// repetição do mesmo nível no máximo 1× a cada 15 min, descida avisa uma
// vez, falha no máximo 1× por hora. O envio em si é um POST HTTPS ao
// gateway configurado em secrets.h — aqui vive só a decisão e o texto.
#pragma once

#include <cstdint>
#include <cstring>

#include "level.h"

namespace enchenteavisa {

// Intervalo mínimo entre repetições do mesmo nível (15 min) e de falha (60 min).
inline constexpr uint32_t kRepeatIntervalMs = 15UL * 60UL * 1000UL;
inline constexpr uint32_t kFaultRepeatMs = 60UL * 60UL * 1000UL;
// Tamanho máximo do texto do alerta (o WhatsApp aceita muito mais; o teto
// protege o buffer do ESP32 contra texto gigante).
inline constexpr size_t kMaxMessageLen = 512;

// Monta o texto do alerta. `location` é copiada com sanitização (sem
// quebras de linha nem caracteres de controle). Retorna false se o buffer
// for pequeno demais — nunca escreve além do fim.
bool FormatAlertMessage(char* out, size_t out_size, Level level, float water_cm,
                        const char* location, uint32_t hour, uint32_t minute);
bool FormatAllClearMessage(char* out, size_t out_size, const char* location, uint32_t hour,
                           uint32_t minute);
bool FormatFaultMessage(char* out, size_t out_size, const char* location, uint32_t hour,
                        uint32_t minute);

// Decide quando enviar (mesma política do simulador). `Decide` recebe o
// estado confirmado e devolve o motivo do envio, ou kNone.
class AlertManager {
 public:
  enum class Decision : uint8_t { kNone, kEscalation, kRepeat, kDown, kFault, kRecovered };

  Decision Decide(LevelTracker::State state, float water_cm, uint32_t now_ms);
  // Preenche `out` com o texto correspondente à decisão (chamar logo após
  // Decide() retornar algo diferente de kNone).
  bool BuildMessage(char* out, size_t out_size, Decision decision, LevelTracker::State state,
                    float water_cm, const char* location, uint32_t hour, uint32_t minute);

 private:
  static uint8_t Rank(LevelTracker::State s) {
    return s == LevelTracker::State::kFault ? 0 : static_cast<uint8_t>(s);
  }
  LevelTracker::State last_state_ = LevelTracker::State::kNormal;
  uint32_t last_sent_by_level_ms_[4] = {0, 0, 0, 0};
  bool has_sent_by_level_[4] = {false, false, false, false};
  uint32_t last_fault_sent_ms_ = 0;
  bool has_fault_sent_ = false;
};

}  // namespace enchenteavisa
