// enchente-avisa — classificação de nível e histerese (lógica pura).
//
// Espelha o simulador TypeScript (simulator/src/levels.ts + tracker.ts):
// os mesmos limiares, a mesma histerese e o mesmo debounce. Se um mudar,
// o outro tem que mudar junto — os testes dos dois lados cobrem as mesmas
// fronteiras (20/40/60 cm, histerese 5 cm, 3 leituras para confirmar).
#pragma once

#include <cstdint>

namespace enchenteavisa {

// kFault: leitura nao-finita (NaN/infinito) NUNCA classifica como NORMAL
// (fail-closed, auditoria 14/12) — quem chama trata como falha do sensor.
enum class Level : uint8_t { kNormal = 0, kAtencao = 1, kAlerta = 2, kEmergencia = 3, kFault = 4 };

struct Thresholds {
  Thresholds() = default;
  constexpr Thresholds(float atencao, float alerta, float emergencia)
      : atencao_cm(atencao), alerta_cm(alerta), emergencia_cm(emergencia) {}
  float atencao_cm = 20.0f;
  float alerta_cm = 40.0f;
  float emergencia_cm = 60.0f;
};

// Classificação sem histerese (função pura).
Level ClassifyLevel(float water_cm, const Thresholds& t);

// Histerese: a subida é imediata; a descida exige água abaixo de
// `limiar - hysteresis_cm` (ver simulator/src/levels.ts).
Level ApplyHysteresis(Level current, float water_cm, const Thresholds& t, float hysteresis_cm);

// Altura do sensor em cm (HC-SR04 a 300 cm do piso por padrão).
inline constexpr float kSensorHeightCm = 300.0f;
// Alcance útil do HC-SR04 em cm.
inline constexpr float kMinDistanceCm = 2.0f;
inline constexpr float kMaxDistanceCm = 400.0f;

// Valida a distância medida. Retorna false quando a leitura é inválida
// (sem eco, fora da faixa) — e leitura inválida nunca vira "normal".
bool ValidateDistance(float distance_cm);
// Converte distância (sensor→água) em altura de água.
float DistanceToWaterCm(float distance_cm, float sensor_height_cm = kSensorHeightCm);

// Rastreador de nível com debounce + detecção de falha do sensor.
// `Feed` recebe a distância medida (ou -1 quando a leitura falhou) e
// devolve true quando o estado confirmado mudou.
class LevelTracker {
 public:
  enum class State : uint8_t { kNormal, kAtencao, kAlerta, kEmergencia, kFault };

  LevelTracker(float sensor_height_cm, Thresholds thresholds, float hysteresis_cm,
               uint8_t confirm_readings, uint8_t fault_readings);

  // Retorna true se o estado confirmado mudou nesta chamada.
  bool Feed(float distance_cm_or_negative, uint32_t now_ms);
  State state() const { return state_; }
  float last_water_cm() const { return last_water_cm_; }
  bool has_last_water() const { return has_last_water_; }

 private:
  void TransitionTo(State next);
  float sensor_height_cm_;
  Thresholds thresholds_;
  float hysteresis_cm_;
  uint8_t confirm_readings_;
  uint8_t fault_readings_;
  State state_ = State::kNormal;
  Level pending_level_ = Level::kNormal;
  uint8_t pending_count_ = 0;
  uint8_t invalid_streak_ = 0;
  float last_water_cm_ = 0.0f;
  bool has_last_water_ = false;
};

}  // namespace enchenteavisa
