// enchente-avisa — alertas no WhatsApp (formatação + limitação de envio).
#include "alerts.h"

#include <cstdio>

namespace enchenteavisa {
namespace {

// Copia `location` sanitizada: sem caracteres de controle, sem quebra de
// linha, no máximo 60 caracteres. Local vazio vira "sua casa".
void SanitizeLocation(char* out, size_t out_size, const char* location) {
  if (out_size == 0) return;
  size_t n = 0;
  if (location != nullptr) {
    for (size_t i = 0; location[i] != '\0' && n + 1 < out_size && n < 60; i++) {
      const unsigned char c = static_cast<unsigned char>(location[i]);
      if (c < 0x20 || c == 0x7f) {
        if (n > 0 && out[n - 1] != ' ') out[n++] = ' ';
        continue;
      }
      out[n++] = static_cast<char>(c);
    }
  }
  // Tira espaços das pontas.
  while (n > 0 && out[n - 1] == ' ') n--;
  size_t start = 0;
  while (start < n && out[start] == ' ') start++;
  if (start > 0) {
    for (size_t i = 0; i + start < n; i++) out[i] = out[i + start];
    n -= start;
  }
  out[n] = '\0';
  if (n == 0) {
    const char* fallback = "sua casa";
    size_t m = 0;
    while (fallback[m] != '\0' && m + 1 < out_size) {
      out[m] = fallback[m];
      m++;
    }
    out[m] = '\0';
  }
}

const char* LevelName(Level level) {
  switch (level) {
    case Level::kAtencao: return "ATENÇÃO";
    case Level::kAlerta: return "ALERTA";
    case Level::kEmergencia: return "EMERGÊNCIA";
    case Level::kFault: return "FALHA";
    default: return "NORMAL";
  }
}

const char* LevelAction(Level level) {
  switch (level) {
    case Level::kAtencao:
      return "Água chegando à soleira. Tire o carro da rua, suba documentos e eletrônicos, e avise os vizinhos.";
    case Level::kAlerta:
      return "Água entrando no imóvel. Desligue a energia no quadro, suba móveis e documentos e prepare-se para sair.";
    case Level::kEmergencia:
      return "Risco à vida. Saia agora para local alto e seguro e ligue 199 (Defesa Civil) ou 193 (Bombeiros). Não atravesse água corrente.";
    default:
      return "Água sob controle. Mantenha o sensor ligado e acompanhe a chuva.";
  }
}

}  // namespace

bool FormatAlertMessage(char* out, size_t out_size, Level level, float water_cm,
                        const char* location, uint32_t hour, uint32_t minute) {
  if (out == nullptr || out_size == 0) return false;
  char safe_location[61];
  SanitizeLocation(safe_location, sizeof(safe_location), location);
  const char* mark = level == Level::kEmergencia ? "🚨" : level == Level::kAlerta ? "⚠️" : "💧";
  const int written = std::snprintf(
      out, out_size,
      "%s ENCHENTE AVISA — %s\nÁgua em %s: %d cm, às %02u:%02u.\n%s\nDefesa Civil: 199 | Bombeiros: 193",
      mark, LevelName(level), safe_location, static_cast<int>(water_cm + 0.5f), hour, minute,
      LevelAction(level));
  return written > 0 && static_cast<size_t>(written) < out_size;
}

bool FormatAllClearMessage(char* out, size_t out_size, const char* location, uint32_t hour,
                           uint32_t minute) {
  if (out == nullptr || out_size == 0) return false;
  char safe_location[61];
  SanitizeLocation(safe_location, sizeof(safe_location), location);
  const int written = std::snprintf(
      out, out_size,
      "✅ ENCHENTE AVISA — água baixou\nO nível em %s voltou ao normal às %02u:%02u. "
      "Continue acompanhando: a chuva pode voltar.",
      safe_location, hour, minute);
  return written > 0 && static_cast<size_t>(written) < out_size;
}

bool FormatFaultMessage(char* out, size_t out_size, const char* location, uint32_t hour,
                        uint32_t minute) {
  if (out == nullptr || out_size == 0) return false;
  char safe_location[61];
  SanitizeLocation(safe_location, sizeof(safe_location), location);
  const int written = std::snprintf(
      out, out_size,
      "🔧 ENCHENTE AVISA — sensor com falha\nO sensor de %s parou de responder às %02u:%02u. "
      "Verifique a alimentação e se nada obstrui o ultrassom. "
      "Sem leitura, não há alerta de nível — não confie no silêncio.",
      safe_location, hour, minute);
  return written > 0 && static_cast<size_t>(written) < out_size;
}

AlertManager::Decision AlertManager::BeginPending(Decision d, LevelTracker::State state,
                                                  uint32_t now_ms) {
  pending_decision_ = d;
  pending_state_ = state;
  has_pending_ = true;
  retry_interval_ms_ = kRetryInitialMs;
  next_retry_ms_ = now_ms + kRetryInitialMs;
  return d;
}

bool AlertManager::AnyLevelSent() const {
  for (int i = 0; i < 4; i++) {
    if (has_sent_by_level_[i]) return true;
  }
  return false;
}

bool AlertManager::ConfirmSent(Decision decision, LevelTracker::State state, uint32_t now_ms) {
  if (!has_pending_ || decision != pending_decision_ || state != pending_state_) return false;
  switch (decision) {
    case Decision::kFault:
      last_fault_sent_ms_ = now_ms;
      has_fault_sent_ = true;
      break;
    case Decision::kEscalation:
    case Decision::kRepeat: {
      const uint8_t rank = static_cast<uint8_t>(state);
      if (rank < 4) {
        last_sent_by_level_ms_[rank] = now_ms;
        has_sent_by_level_[rank] = true;
      }
      break;
    }
    case Decision::kDown:
      for (int i = 0; i < 4; i++) has_sent_by_level_[i] = false;
      break;
    case Decision::kRecovered:
      for (int i = 0; i < 4; i++) has_sent_by_level_[i] = false;
      has_fault_sent_ = false;
      break;
    default:
      break;
  }
  has_pending_ = false;
  pending_decision_ = Decision::kNone;
  return true;
}

AlertManager::Decision AlertManager::Decide(LevelTracker::State state, float /*water_cm*/,
                                            uint32_t now_ms) {
  using State = LevelTracker::State;
  // Pendente nao confirmado: retenta com backoff curto (30->45->60s).
  // Se a situacao mudou, o pendente e cancelado e o estado novo e
  // avaliado do zero (escalada maior nunca espera o retry do nivel menor;
  // descida/recuperacao so avisam se o alerta original foi confirmado).
  if (has_pending_) {
    if (state == pending_state_) {
      if (static_cast<int32_t>(now_ms - next_retry_ms_) < 0) {
        last_state_ = state;
        return Decision::kNone;
      }
      retry_interval_ms_ = retry_interval_ms_ + 15UL * 1000UL;
      if (retry_interval_ms_ > kRetryMaxMs) retry_interval_ms_ = kRetryMaxMs;
      next_retry_ms_ = now_ms + retry_interval_ms_;
      last_state_ = state;
      return pending_decision_;
    }
    has_pending_ = false;
    pending_decision_ = Decision::kNone;
  }

  if (state == State::kFault) {
    Decision d = Decision::kNone;
    if (!has_fault_sent_ || now_ms - last_fault_sent_ms_ >= kFaultRepeatMs) {
      d = BeginPending(Decision::kFault, state, now_ms);
    }
    last_state_ = state;
    return d;
  }

  const auto level = static_cast<Level>(static_cast<uint8_t>(state));
  const uint8_t rank = static_cast<uint8_t>(level);
  Decision d = Decision::kNone;

  if (last_state_ == State::kFault && state == State::kNormal) {
    if (has_fault_sent_) d = BeginPending(Decision::kRecovered, state, now_ms);
  } else if (state == State::kNormal) {
    const uint8_t prev_rank = last_state_ == State::kFault ? 0 : Rank(last_state_);
    if (prev_rank > 0 && AnyLevelSent()) d = BeginPending(Decision::kDown, state, now_ms);
  } else {
    const uint8_t prev_rank = last_state_ == State::kFault ? 0 : Rank(last_state_);
    if (rank > prev_rank) {
      d = BeginPending(Decision::kEscalation, state, now_ms);
    } else if (!has_sent_by_level_[rank] ||
               now_ms - last_sent_by_level_ms_[rank] >= kRepeatIntervalMs) {
      d = BeginPending(Decision::kRepeat, state, now_ms);
    }
  }

  last_state_ = state;
  return d;
}

bool AlertManager::BuildMessage(char* out, size_t out_size, Decision decision,
                                LevelTracker::State state, float water_cm, const char* location,
                                uint32_t hour, uint32_t minute) {
  switch (decision) {
    case Decision::kEscalation:
    case Decision::kRepeat:
      return FormatAlertMessage(out, out_size,
                                static_cast<Level>(static_cast<uint8_t>(state)), water_cm, location,
                                hour, minute);
    case Decision::kDown:
    case Decision::kRecovered:
      return FormatAllClearMessage(out, out_size, location, hour, minute);
    case Decision::kFault:
      return FormatFaultMessage(out, out_size, location, hour, minute);
    default:
      return false;
  }
}

}  // namespace enchenteavisa
