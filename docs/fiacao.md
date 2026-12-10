# Enchente Avisa — Esquema de ligação

> Alimentação: 5 V (USB) no ESP32. O HC-SR04 trabalha em 5 V; o pino
> ECHO devolve 5 V — o ESP32 tolera 5 V nesse pino de entrada no DevKit
> (o divisor é recomendado em instalações permanentes; ver nota abaixo).
> **Desligue a fonte antes de mexer na fiação.**

## Tabela de ligação

| Componente | Pino do componente | GPIO ESP32 | Observação |
|---|---|---|---|
| HC-SR04 VCC | VCC | 5V (VIN) | 5 V |
| HC-SR04 GND | GND | GND | — |
| HC-SR04 TRIG | TRIG | GPIO 5 | Saída |
| HC-SR04 ECHO | ECHO | GPIO 18 | Entrada |
| Buzzer + | + | GPIO 25 | Buzzer ativo 5 V |
| Buzzer − | − | GND | — |
| LED verde (ânodo) | + | GPIO 2 | Via resistor 220 Ω |
| LED verde (cátodo) | − | GND | — |
| LED vermelho (ânodo) | + | GPIO 4 | Via resistor 220 Ω |
| LED vermelho (cátodo) | − | GND | — |
| Botão silenciar | terminal 1 | GPIO 0 | `INPUT_PULLUP` no firmware |
| Botão silenciar | terminal 2 | GND | Fecha ao pressionar |

## Diagrama (vista de cima, ESP32 DevKit)

```
        HC-SR04 (apontado para BAIXO, para a água)
       +-------+
       | VCC   |---- 5V
       | TRIG  |---- GPIO 5
       | ECHO  |---- GPIO 18
       | GND   |---- GND
       +-------+

  ESP32 DevKit v1
  ┌──────────────────┐
  │ 5V ──────────────┼── HC-SR04 VCC
  │ GND ─────────────┼── HC-SR04 GND, buzzer −, LEDs −, botão
  │ GPIO 5 ──────────┼── HC-SR04 TRIG
  │ GPIO 18 ─────────┼── HC-SR04 ECHO
  │ GPIO 25 ─────────┼── Buzzer +
  │ GPIO 2 ──────────┼──[220Ω]── LED verde +
  │ GPIO 4 ──────────┼──[220Ω]── LED vermelho +
  │ GPIO 0 ──────────┼── Botão ── GND
  │ USB ─────────────┼── Fonte 5 V 2 A
  └──────────────────┘
```

## Instalação física

1. **Altura**: fixe o sensor a **300 cm do piso** (o padrão do firmware),
   apontado para baixo, sem nada entre ele e a água (toldo, grade, galho).
   A 300 cm, o cone do ultrassom tem ~60 cm de diâmetro no piso — nada
   pode invadir esse cone.
2. **Proteção**: o ESP32 vai na caixa IP65; o HC-SR04 fica para fora,
   virado para baixo, com a boca livre. Água parada no sensor = leitura
   errada = FALHA (o sistema avisa, mas não mede).
3. **Posição**: na soleira da porta, no ponto mais baixo do acesso — é
   ali que a água chega primeiro. Nunca dentro de calha ou bueiro (a água
   sobe e desce rápido demais ali e o nível não representa a rua).
4. **Energia**: fonte 5 V 2 A dedicada. Nobreak pequeno (opcional) mantém
   o alerta durante queda de luz — que é quando a chuva costuma derrubar
   a rede.

## Nota sobre o ECHO em 5 V

O DevKit tolera o ECHO em 5 V na prática de bancada, mas o correto para
instalação permanente é um divisor resistivo (1 kΩ + 2 kΩ) no ECHO para
baixar para ~3,3 V — protege o GPIO a longo prazo. O firmware não muda:
a leitura é a mesma.
