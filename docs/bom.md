# Enchente Avisa — Lista de materiais (BOM)

> Preços de referência de dezembro/2026 em lojas brasileiras de
> eletrônica (pesquisa rápida — **confirme na loja antes de comprar**;
> o valor varia com frete e região). O total fica na casa de R$ 100–200
> com fonte e caixa. Nada aqui é anúncio: qualquer marca equivalente serve.

| # | Item | Especificação | Qtd | Preço ref. (R$) |
|---|------|---------------|-----|-----------------|
| 1 | ESP32 DevKit v1 | ESP32-WROOM-32, USB micro, 30 pinos | 1 | 35–60 |
| 2 | Sensor ultrassônico HC-SR04 | Alcance 2–400 cm, 5 V | 1 | 8–15 |
| 3 | Buzzer ativo 5 V | Com oscilador interno (só ligar/desligar) | 1 | 3–6 |
| 4 | LED verde 5 mm + resistor 220 Ω | Indicador "normal" | 1 | 1–2 |
| 5 | LED vermelho 5 mm + resistor 220 Ω | Indicador "alerta/falha" | 1 | 1–2 |
| 6 | Botão táctil (push-button) | Silenciar buzzer | 1 | 1–2 |
| 7 | Fonte 5 V 2 A (USB) | Alimentação do ESP32 | 1 | 15–30 |
| 8 | Protoboard 400 pontos + jumpers | Montagem sem solda | 1 | 15–25 |
| 9 | Caixa plástica IP65 pequena | Proteger o ESP32 da chuva | 1 | 15–30 |
| 10 | Suporte para o HC-SR04 | Fixar o sensor apontado para baixo | 1 | 0–10 (imprimir ou improvisar) |

## O que NÃO comprar

- **HC-SR04 "à prova d'água" (JSN-SR04T)**: é o sensor certo para
  instalação permanente sob chuva — o HC-SR04 comum enferruja com o
  tempo. Para o protótipo de bancada, o comum basta; para instalar na
  rua, prefira o JSN-SR04T (R$ 25–45) e recalibre (ver calibracao.md).
- **Sensor de nível por boia**: mede só "tem/não tem água" num ponto —
  não dá a altura em cm, que é o que os 3 níveis precisam.
- **Módulo relé para "cortar energia"**: fora do escopo — o projeto
  avisa, não atua na rede elétrica da casa (risco de choque).

## Ferramentas

Chave de fenda, fita isolante, multímetro (para conferir a fonte) e um
computador com USB para gravar o firmware (PlatformIO).
