// enchente-avisa — classificação de nível, histerese e debounce (C++).
#include "level.h"

#include <cmath>

namespace enchenteavisa {

Level ClassifyLevel(float water_cm, const Thresholds& t) {
  if (!std::isfinite(water_cm)) return Level::kFault;
  if (water_cm < 0.0f) water_cm = 0.0f;
  if (water_cm >= t.emergencia_cm) return Level::kEmergencia;
  if (water_cm >= t.alerta_cm) return Level::kAlerta;
  if (water_cm >= t.atencao_cm) return Level::kAtencao;
  return Level::kNormal;
}

Level ApplyHysteresis(Level current, float water_cm, const Thresholds& t,
                      float hysteresis_cm) {
  const Level target = ClassifyLevel(water_cm, t);
  if (target == Level::kFault) return Level::kFault;
  if (current == Level::kFault) return target;
  if (static_cast<uint8_t>(target) >= static_cast<uint8_t>(current)) return target;
  // Descida: classificar com os limiares deslocados para baixo respeita a
  // banda de cada nível intermediário (mesma regra do simulador).
  Thresholds shifted{t.atencao_cm - hysteresis_cm, t.alerta_cm - hysteresis_cm,
                     t.emergencia_cm - hysteresis_cm};
  return ClassifyLevel(water_cm, shifted);
}

bool ValidateDistance(float distance_cm) {
  if (!std::isfinite(distance_cm)) return false;
  return distance_cm >= kMinDistanceCm && distance_cm <= kMaxDistanceCm;
}

float DistanceToWaterCm(float distance_cm, float sensor_height_cm) {
  float water = sensor_height_cm - distance_cm;
  if (water < 0.0f) water = 0.0f;
  if (water > sensor_height_cm) water = sensor_height_cm;
  return water;
}

LevelTracker::LevelTracker(float sensor_height_cm, Thresholds thresholds, float hysteresis_cm,
                           uint8_t confirm_readings, uint8_t fault_readings)
    : sensor_height_cm_(sensor_height_cm),
      thresholds_(thresholds),
      hysteresis_cm_(hysteresis_cm),
      confirm_readings_(confirm_readings < 1 ? 1 : confirm_readings),
      fault_readings_(fault_readings < 1 ? 1 : fault_readings) {}

void LevelTracker::TransitionTo(State next) { state_ = next; }

bool LevelTracker::Feed(float distance_cm_or_negative, uint32_t /*now_ms*/) {
  const bool valid = distance_cm_or_negative >= 0.0f &&
                     ValidateDistance(distance_cm_or_negative);
  if (!valid) {
    invalid_streak_++;
    pending_count_ = 0;
    if (state_ != State::kFault && invalid_streak_ >= fault_readings_) {
      TransitionTo(State::kFault);
      return true;
    }
    return false;
  }
  invalid_streak_ = 0;
  const float water_cm = DistanceToWaterCm(distance_cm_or_negative, sensor_height_cm_);
  last_water_cm_ = water_cm;
  has_last_water_ = true;

  if (state_ == State::kFault) {
    // Uma leitura válida tira da FALHA — volta ao nível classificado.
    const Level level = ClassifyLevel(water_cm, thresholds_);
    const State next = static_cast<State>(static_cast<uint8_t>(level));
    pending_count_ = 0;
    TransitionTo(next);
    return true;
  }

  const Level current_level = static_cast<Level>(static_cast<uint8_t>(state_));
  const Level candidate = ApplyHysteresis(current_level, water_cm, thresholds_, hysteresis_cm_);
  if (candidate == current_level) {
    pending_count_ = 0;
    return false;
  }
  if (pending_level_ == candidate) {
    pending_count_++;
  } else {
    pending_level_ = candidate;
    pending_count_ = 1;
  }
  if (pending_count_ >= confirm_readings_) {
    pending_count_ = 0;
    TransitionTo(static_cast<State>(static_cast<uint8_t>(candidate)));
    return true;
  }
  return false;
}

}  // namespace enchenteavisa
