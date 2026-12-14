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
// Retentativa de envio NAO confirmado (auditoria 14/12, bloqueante): sem
// ConfirmSent() apos HTTP 2xx, Decide() reapresenta a mesma decisao com
// backoff curto de 30s -> 45s -> 60s (teto), sem esperar a repeticao de
// 15/60 min. Alerta decidido nao e alerta enviado.
inline constexpr uint32_t kRetryInitialMs = 30UL * 1000UL;
inline constexpr uint32_t kRetryMaxMs = 60UL * 1000UL;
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

  // Decide NAO consome o envio: apenas registra a decisao pendente.
  Decision Decide(LevelTracker::State state, float water_cm, uint32_t now_ms);
  // Consome a decisao pendente — chamar SOMENTE apos o gateway responder
  // HTTP 2xx. Sem esta chamada, Decide() retenta com backoff curto.
  // Retorna false se nao ha pendente compativel (nada e consumido).
  bool ConfirmSent(Decision decision, LevelTracker::State state, uint32_t now_ms);
  bool has_pending() const { return has_pending_; }
  // Preenche `out` com o texto correspondente à decisão (chamar logo após
  // Decide() retornar algo diferente de kNone).
  bool BuildMessage(char* out, size_t out_size, Decision decision, LevelTracker::State state,
                    float water_cm, const char* location, uint32_t hour, uint32_t minute);

 private:
  static uint8_t Rank(LevelTracker::State s) {
    return s == LevelTracker::State::kFault ? 0 : static_cast<uint8_t>(s);
  }
  Decision BeginPending(Decision d, LevelTracker::State state, uint32_t now_ms);
  bool AnyLevelSent() const;
  LevelTracker::State last_state_ = LevelTracker::State::kNormal;
  Decision pending_decision_ = Decision::kNone;
  LevelTracker::State pending_state_ = LevelTracker::State::kNormal;
  uint32_t next_retry_ms_ = 0;
  uint32_t retry_interval_ms_ = kRetryInitialMs;
  bool has_pending_ = false;
  uint32_t last_sent_by_level_ms_[4] = {0, 0, 0, 0};
  bool has_sent_by_level_[4] = {false, false, false, false};
  uint32_t last_fault_sent_ms_ = 0;
  bool has_fault_sent_ = false;
};

}  // namespace enchenteavisa
