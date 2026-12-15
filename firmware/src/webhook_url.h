#pragma once
// Validação da URL do webhook (auditoria quíntupla 15/12/2026).
// A allowlist antiga era por prefixo de string e vazava: "172.2" aceitava
// 172.200.x.x (público), "localhost" aceitava localhost.dominio-externo e
// userinfo (http://192.168.1.1@host-externo/) passava no prefixo com o
// host real externo. Aqui a URL é parseada: userinfo é rejeitado, o host
// http precisa ser IP literal com 4 octetos validados numericamente em
// 127/8, 10/8, 192.168/16 ou 172.16/12, ou exatamente "localhost".
// https é aceito aqui; a exigência de CA pinada fica no chamador
// (fail-closed sem WEBHOOK_CA_CERT, como o MQTT).
#include <cstddef>
#include <cstring>

namespace enchenteavisa {

inline bool ParseOctet(const char*& p, int& value) {
  if (*p < '0' || *p > '9') return false;
  int v = 0;
  int digits = 0;
  while (*p >= '0' && *p <= '9') {
    v = v * 10 + (*p - '0');
    if (v > 255) return false;
    ++p;
    if (++digits > 3) return false;
  }
  value = v;
  return true;
}

// host[0..len) é IP literal privado/loopback ou "localhost" exato.
inline bool WebhookHostAllowed(const char* host, std::size_t len) {
  if (len == 9 && std::strncmp(host, "localhost", 9) == 0) return true;
  const char* p = host;
  const char* end = host + len;
  int octet[4];
  for (int i = 0; i < 4; i++) {
    if (!ParseOctet(p, octet[i])) return false;
    if (i < 3) {
      if (p >= end || *p != '.') return false;
      ++p;
    }
  }
  if (p != end) return false;
  if (octet[0] == 127 || octet[0] == 10) return true;
  if (octet[0] == 192 && octet[1] == 168) return true;
  if (octet[0] == 172 && octet[1] >= 16 && octet[1] <= 31) return true;
  return false;
}

inline bool WebhookUrlAllowed(const char* url, bool allow_http_lan) {
  if (url == nullptr) return false;
  bool https = std::strncmp(url, "https://", 8) == 0;
  bool http = std::strncmp(url, "http://", 7) == 0;
  if (!https && !http) return false;
  if (http && !allow_http_lan) return false;
  const char* authority = url + (https ? 8 : 7);
  const char* slash = std::strchr(authority, '/');
  const char* auth_end = slash ? slash : authority + std::strlen(authority);
  if (auth_end == authority) return false;
  // Userinfo proibido nos dois esquemas: "@" na autoridade esconde o host real.
  for (const char* p = authority; p < auth_end; ++p) {
    if (*p == '@') return false;
  }
  if (https) return true;  // host público ok; CA pinada é exigida no envio
  // http: separa host da porta opcional (sem IPv6 literal neste gateway).
  const char* colon = nullptr;
  for (const char* p = authority; p < auth_end; ++p) {
    if (*p == ':') colon = p;
  }
  const char* host_end = colon ? colon : auth_end;
  if (colon) {
    if (colon + 1 == auth_end) return false;
    for (const char* p = colon + 1; p < auth_end; ++p) {
      if (*p < '0' || *p > '9') return false;
    }
  }
  return WebhookHostAllowed(authority, static_cast<std::size_t>(host_end - authority));
}

}  // namespace enchenteavisa
