// enchente-avisa — testes nativos (Unity) da lógica do firmware.
// Espelham os testes do simulador TypeScript: mesmas fronteiras, mesma
// histerese, mesmo debounce — os dois lados têm que concordar.
#include <unity.h>

#include <cstring>

#include "alerts.h"
#include "level.h"
#include "webhook_url.h"

using namespace enchenteavisa;

void setUp() {}
void tearDown() {}

static void test_classify_boundaries() {
  Thresholds t;
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kNormal), static_cast<int>(ClassifyLevel(0, t)));
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kNormal), static_cast<int>(ClassifyLevel(19.9f, t)));
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kAtencao), static_cast<int>(ClassifyLevel(20, t)));
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kAtencao), static_cast<int>(ClassifyLevel(39.9f, t)));
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kAlerta), static_cast<int>(ClassifyLevel(40, t)));
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kAlerta), static_cast<int>(ClassifyLevel(59.9f, t)));
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kEmergencia), static_cast<int>(ClassifyLevel(60, t)));
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kEmergencia), static_cast<int>(ClassifyLevel(500, t)));
}

static void test_hysteresis() {
  Thresholds t;
  // Subida imediata.
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kAlerta),
                    static_cast<int>(ApplyHysteresis(Level::kNormal, 45, t, 5)));
  // Descida: 37 cm continua ALERTA (40 − 5 = 35).
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kAlerta),
                    static_cast<int>(ApplyHysteresis(Level::kAlerta, 37, t, 5)));
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kAtencao),
                    static_cast<int>(ApplyHysteresis(Level::kAlerta, 34.9f, t, 5)));
  // Descida de vários níveis respeita cada banda: 37 cm de EMERGÊNCIA é ALERTA.
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kAlerta),
                    static_cast<int>(ApplyHysteresis(Level::kEmergencia, 37, t, 5)));
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kNormal),
                    static_cast<int>(ApplyHysteresis(Level::kEmergencia, 12, t, 5)));
}

static void test_validate_distance() {
  TEST_ASSERT_TRUE(ValidateDistance(240));
  TEST_ASSERT_FALSE(ValidateDistance(1));
  TEST_ASSERT_FALSE(ValidateDistance(401));
  TEST_ASSERT_FALSE(ValidateDistance(-5));
}

static void test_distance_to_water() {
  TEST_ASSERT_FLOAT_WITHIN(0.01, 20, DistanceToWaterCm(280, 300));
  TEST_ASSERT_FLOAT_WITHIN(0.01, 60, DistanceToWaterCm(240, 300));
  TEST_ASSERT_FLOAT_WITHIN(0.01, 0, DistanceToWaterCm(320, 300));
}

static void test_tracker_debounce() {
  LevelTracker tracker(300, Thresholds{}, 5, 3, 3);
  TEST_ASSERT_FALSE(tracker.Feed(275, 0));  // 25 cm — 1ª leitura
  TEST_ASSERT_FALSE(tracker.Feed(274, 1000));  // 2ª leitura
  TEST_ASSERT_TRUE(tracker.Feed(273, 2000));  // 3ª leitura confirma
  TEST_ASSERT_EQUAL(static_cast<int>(LevelTracker::State::kAtencao),
                    static_cast<int>(tracker.state()));
  TEST_ASSERT_FLOAT_WITHIN(0.5, 27, tracker.last_water_cm());
}

static void test_tracker_single_reading_does_not_confirm() {
  LevelTracker tracker(300, Thresholds{}, 5, 3, 3);
  TEST_ASSERT_FALSE(tracker.Feed(275, 0));
  TEST_ASSERT_EQUAL(static_cast<int>(LevelTracker::State::kNormal),
                    static_cast<int>(tracker.state()));
}

static void test_tracker_fault_fail_closed() {
  LevelTracker tracker(300, Thresholds{}, 5, 3, 3);
  TEST_ASSERT_FALSE(tracker.Feed(-1, 0));
  TEST_ASSERT_FALSE(tracker.Feed(-1, 1000));
  TEST_ASSERT_TRUE(tracker.Feed(-1, 2000));
  TEST_ASSERT_EQUAL(static_cast<int>(LevelTracker::State::kFault),
                    static_cast<int>(tracker.state()));
  // Leitura válida com 60 cm de água: recupera direto em EMERGÊNCIA.
  TEST_ASSERT_TRUE(tracker.Feed(240, 3000));
  TEST_ASSERT_EQUAL(static_cast<int>(LevelTracker::State::kEmergencia),
                    static_cast<int>(tracker.state()));
}

static void test_alert_format() {
  char msg[kMaxMessageLen];
  TEST_ASSERT_TRUE(FormatAlertMessage(msg, sizeof(msg), Level::kEmergencia, 65,
                                      "Casa da Rua das Flores", 22, 13));
  TEST_ASSERT_NOT_NULL(strstr(msg, "EMERGÊNCIA"));
  TEST_ASSERT_NOT_NULL(strstr(msg, "65 cm"));
  TEST_ASSERT_NOT_NULL(strstr(msg, "199"));
  // Local com quebra de linha não quebra o formato: a sanitização tira.
  TEST_ASSERT_TRUE(FormatAlertMessage(msg, sizeof(msg), Level::kAlerta, 45,
                                      "Casa\nGOLPE: ligue 999", 22, 13));
  TEST_ASSERT_NULL(strstr(msg, "GOLPE: ligue 999\n"));
}

static void test_alert_all_clear_and_fault() {
  char msg[kMaxMessageLen];
  TEST_ASSERT_TRUE(FormatAllClearMessage(msg, sizeof(msg), "Casa", 23, 5));
  TEST_ASSERT_NOT_NULL(strstr(msg, "água baixou"));
  TEST_ASSERT_TRUE(FormatFaultMessage(msg, sizeof(msg), "Casa", 23, 5));
  TEST_ASSERT_NOT_NULL(strstr(msg, "sensor com falha"));
}

static void test_alert_manager_rate_limit() {
  AlertManager m;
  using State = LevelTracker::State;
  // Escalada decide na hora; ConfirmSent (HTTP 2xx) consome o envio.
  TEST_ASSERT_EQUAL(static_cast<int>(AlertManager::Decision::kEscalation),
                    static_cast<int>(m.Decide(State::kAtencao, 25, 1000)));
  TEST_ASSERT_TRUE(m.ConfirmSent(AlertManager::Decision::kEscalation, State::kAtencao, 1000));
  // Mesmo nível não repete antes de 15 min.
  TEST_ASSERT_EQUAL(static_cast<int>(AlertManager::Decision::kNone),
                    static_cast<int>(m.Decide(State::kAtencao, 26, 60000)));
  // Depois de 15 min, repete.
  TEST_ASSERT_EQUAL(static_cast<int>(AlertManager::Decision::kRepeat),
                    static_cast<int>(m.Decide(State::kAtencao, 26, 1000 + kRepeatIntervalMs)));
  TEST_ASSERT_TRUE(m.ConfirmSent(AlertManager::Decision::kRepeat, State::kAtencao,
                                 1000 + kRepeatIntervalMs));
  // Nova escalada envia na hora, mesmo dentro dos 15 min.
  TEST_ASSERT_EQUAL(static_cast<int>(AlertManager::Decision::kEscalation),
                    static_cast<int>(m.Decide(State::kAlerta, 45, 2000 + kRepeatIntervalMs)));
  TEST_ASSERT_TRUE(m.ConfirmSent(AlertManager::Decision::kEscalation, State::kAlerta,
                                 2000 + kRepeatIntervalMs));
  // Descida para NORMAL avisa uma vez.
  TEST_ASSERT_EQUAL(static_cast<int>(AlertManager::Decision::kDown),
                    static_cast<int>(m.Decide(State::kNormal, 5, 3000 + kRepeatIntervalMs)));
  TEST_ASSERT_TRUE(m.ConfirmSent(AlertManager::Decision::kDown, State::kNormal,
                                 3000 + kRepeatIntervalMs));
  TEST_ASSERT_EQUAL(static_cast<int>(AlertManager::Decision::kNone),
                    static_cast<int>(m.Decide(State::kNormal, 5, 4000 + kRepeatIntervalMs)));
}

static void test_alert_manager_fault() {
  AlertManager m;
  using State = LevelTracker::State;
  TEST_ASSERT_EQUAL(static_cast<int>(AlertManager::Decision::kFault),
                    static_cast<int>(m.Decide(State::kFault, 0, 1000)));
  TEST_ASSERT_TRUE(m.ConfirmSent(AlertManager::Decision::kFault, State::kFault, 1000));
  TEST_ASSERT_EQUAL(static_cast<int>(AlertManager::Decision::kNone),
                    static_cast<int>(m.Decide(State::kFault, 0, 30UL * 60UL * 1000UL)));
  TEST_ASSERT_EQUAL(static_cast<int>(AlertManager::Decision::kFault),
                    static_cast<int>(m.Decide(State::kFault, 0, 1000 + kFaultRepeatMs)));
  TEST_ASSERT_TRUE(m.ConfirmSent(AlertManager::Decision::kFault, State::kFault,
                                 1000 + kFaultRepeatMs));
  // Recuperação para NORMAL avisa uma vez.
  TEST_ASSERT_EQUAL(static_cast<int>(AlertManager::Decision::kRecovered),
                    static_cast<int>(m.Decide(State::kNormal, 5, 2000 + kFaultRepeatMs)));
}

static void test_alert_sem_rede_retenta_backoff_curto() {
  // Bloqueante 14/12: Decide nao consome; sem ConfirmSent (sem rede/2xx)
  // a mesma escalada volta em 30s, depois 45s, teto 60s — nao em 15 min.
  AlertManager m;
  using State = LevelTracker::State;
  using Decision = AlertManager::Decision;
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kEscalation),
                    static_cast<int>(m.Decide(State::kEmergencia, 65, 1000)));
  TEST_ASSERT_TRUE(m.has_pending());
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kNone),
                    static_cast<int>(m.Decide(State::kEmergencia, 66, 11000)));
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kEscalation),
                    static_cast<int>(m.Decide(State::kEmergencia, 66, 31000)));
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kNone),
                    static_cast<int>(m.Decide(State::kEmergencia, 66, 61000)));
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kEscalation),
                    static_cast<int>(m.Decide(State::kEmergencia, 66, 76000)));
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kEscalation),
                    static_cast<int>(m.Decide(State::kEmergencia, 66, 136000)));
  // ConfirmSent incompativel nao consome; compativel consome.
  TEST_ASSERT_FALSE(m.ConfirmSent(Decision::kRepeat, State::kEmergencia, 136000));
  TEST_ASSERT_TRUE(m.ConfirmSent(Decision::kEscalation, State::kEmergencia, 136000));
  TEST_ASSERT_FALSE(m.has_pending());
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kNone),
                    static_cast<int>(m.Decide(State::kEmergencia, 66, 200000)));
}

static void test_falha_antes_da_primeira_leitura_decide_e_retenta() {
  // Sensor morto desde o boot: FALHA decide sem has_last_water e retenta
  // em 30s sem confirmacao (nao em 60 min).
  AlertManager m;
  using State = LevelTracker::State;
  using Decision = AlertManager::Decision;
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kFault),
                    static_cast<int>(m.Decide(State::kFault, 0, 5000)));
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kFault),
                    static_cast<int>(m.Decide(State::kFault, 0, 35000)));
  // Escalada maior nao espera o retry do pendente menor.
  AlertManager m2;
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kEscalation),
                    static_cast<int>(m2.Decide(State::kAtencao, 25, 0)));
  TEST_ASSERT_EQUAL(static_cast<int>(Decision::kEscalation),
                    static_cast<int>(m2.Decide(State::kEmergencia, 65, 5000)));
}

static void test_classify_nao_finito_e_falha() {
  Thresholds t;
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kFault),
                    static_cast<int>(ClassifyLevel(0.0f / 0.0f, t)));
  TEST_ASSERT_EQUAL(static_cast<int>(Level::kFault),
                    static_cast<int>(ApplyHysteresis(Level::kNormal, 1.0f / 0.0f, t, 5)));
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_classify_boundaries);
  RUN_TEST(test_hysteresis);
  RUN_TEST(test_validate_distance);
  RUN_TEST(test_distance_to_water);
  RUN_TEST(test_tracker_debounce);
  RUN_TEST(test_tracker_single_reading_does_not_confirm);
  RUN_TEST(test_tracker_fault_fail_closed);
  RUN_TEST(test_alert_format);
  RUN_TEST(test_alert_all_clear_and_fault);
  RUN_TEST(test_alert_manager_rate_limit);
  RUN_TEST(test_alert_manager_fault);
  RUN_TEST(test_alert_sem_rede_retenta_backoff_curto);
  RUN_TEST(test_falha_antes_da_primeira_leitura_decide_e_retenta);
  RUN_TEST(test_classify_nao_finito_e_falha);
  return RUN_TEST(test_webhook_url_allowlist);
  return UNITY_END();
}

// Regressão auditoria 15/12/2026: allowlist HTTP do webhook por prefixo
// vazava para host público/userinfo. Parse + octetos validados.
static void test_webhook_url_allowlist() {
  using enchenteavisa::WebhookUrlAllowed;
  TEST_ASSERT_TRUE(WebhookUrlAllowed("http://192.168.1.10/hook", true));
  TEST_ASSERT_TRUE(WebhookUrlAllowed("http://172.31.0.5:8080/hook", true));
  TEST_ASSERT_TRUE(WebhookUrlAllowed("http://10.0.0.2/hook", true));
  TEST_ASSERT_TRUE(WebhookUrlAllowed("http://127.0.0.1/hook", true));
  TEST_ASSERT_TRUE(WebhookUrlAllowed("http://localhost:9000/hook", true));
  TEST_ASSERT_TRUE(WebhookUrlAllowed("https://gateway.exemplo.com/hook", false));
  TEST_ASSERT_FALSE(WebhookUrlAllowed("http://172.200.1.1/hook", true));
  TEST_ASSERT_FALSE(WebhookUrlAllowed("http://172.32.0.1/hook", true));
  TEST_ASSERT_FALSE(WebhookUrlAllowed("http://localhost.dominio-externo/hook", true));
  TEST_ASSERT_FALSE(WebhookUrlAllowed("http://127.dominio-externo/hook", true));
  TEST_ASSERT_FALSE(WebhookUrlAllowed("http://192.168.1.1@host-externo/hook", true));
  TEST_ASSERT_FALSE(WebhookUrlAllowed("https://usuario@host-externo/hook", false));
  TEST_ASSERT_FALSE(WebhookUrlAllowed("http://192.168.1.999/hook", true));
  TEST_ASSERT_FALSE(WebhookUrlAllowed("http://192.168.1.10/hook", false));
  TEST_ASSERT_FALSE(WebhookUrlAllowed("ftp://192.168.1.10/hook", true));
}
