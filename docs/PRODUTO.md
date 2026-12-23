# Produto - Enchente Avisa 🌊



## Persona
Quem sente a dor que este projeto resolve, no contexto de uso real
descrito no README. Sem persona inventada além do uso documentado.

## Métrica de sucesso
A tarefa principal conclui sem erro e sem vazamento: suíte verde,
console limpo, demonstração abrindo e fluxo principal executável de
ponta a ponta por um usuário novo seguindo o "Como usar".

## Critérios de aceite
- Fluxo principal funciona como documentado, com estados de erro claros.
- Nenhum dado sai do dispositivo/serviço sem necessidade declarada
  (ver PRIVACY.md quando aplicável).
- Acessível por teclado, com foco visível e movimento reduzido.
- Regressão coberta por teste automatizado no CI.

## Árvore de oportunidade e solução (OST)

- **Resultado:** morador de área baixa recebe aviso da água subindo na
  própria porta com tempo de agir, mesmo sem internet, e nunca recebe um
  "normal" falso.
- **North Star (registrada nesta passada, sem telemetria afirmada):**
  escaladas de nível avisadas antes de a água atingir o próximo patamar,
  com buzzer local e mensagem. É definição registrada a partir da
  métrica de sucesso acima; nenhum valor é afirmado sem medição em campo.
- **Oportunidades (dor real):**
  1. O aviso atual é olhar pela janela ou o grupo de vizinhos, tarde
     demais para tirar carro e documentos.
  2. Sirene de Defesa Civil, quando existe, não mede a porta de cada casa.
  3. Alerta repetido vira ruído e é ignorado justamente quando importa.
  4. Sensor falho que afirma normalidade é pior que sensor nenhum.
- **Soluções comparadas:**
  | Solução | Decisão | Motivo |
  |---|---|---|
  | Sensor ultrassônico local com 3 níveis e buzzer na casa | Adotada | Mede a porta real e decide sem depender de internet |
  | WhatsApp só na escalada, com repetição limitada | Adotada | Avisa quem está fora sem treinar a pessoa a ignorar |
  | Previsão de chuva por cidade como gatilho principal | Descartada | Chuva na cidade não diz o nível na porta; gera alarme falso |
  | Câmera com reconhecimento de nível da água | Adiada | Custo, energia e privacidade piores que o sensor ultrassônico |
- **Teste de suposição:** hipótese de que 3 níveis com ação escrita por
  nível fazem a pessoa agir na Atenção, e não só na Emergência. Limiar
  declarado como hipótese antes de medir: em teste de simulador com
  moradores de área de risco, pelo menos 7 em cada 10 dizem a ação certa
  de cada nível sem reler a tela.

## Classificação de Kano

Origem: hipótese fundamentada no uso documentado neste repositório, sem
amostra de usuários. Nenhum coeficiente é afirmado; coeficiente só entra
com o par de perguntas funcional e disfuncional aplicado a amostra real.
Regra: funcionalidade Obrigatória incompleta reprova o lançamento.

| Funcionalidade | Classe | Justificativa |
|---|---|---|
| Decisão local que funciona sem internet | Obrigatória | Enchente derruba rede; aviso que depende dela falha na hora crítica |
| Nunca afirmar normal sem leitura do sensor | Obrigatória | Normal falso custa bem e pode custar vida |
| Níveis Atenção, Alerta e Emergência com ação por nível | Obrigatória | Número sem ação não muda comportamento sob estresse |
| Mediana de 3 leituras, debounce e histerese de 5 cm | Unidimensional | Quanto menos oscilação falsa, mais o aviso é levado a sério |
| Buzzer local além do WhatsApp | Unidimensional | Quem dorme ou está sem celular precisa de som na casa |
| Mensagem única de água baixou | Atrativa | Encerra o episódio e devolve a rotina sem a pessoa vigiar o sensor |
| Simulador completo sem hardware com a mesma lógica do firmware | Atrativa | Testar a enchente inteira no navegador antes de comprar peça surpreende |
| Registro de eventos e gráfico de nível | Indiferente | Ajuda depois do episódio, não durante |
| MQTT para integração com automação da casa | Indiferente | Valor para quem já automatiza, invisível para o morador comum |
| Alerta a cada leitura, sem limite de repetição | Reversa | Ruído constante treina a pessoa a ignorar o aviso que salva |
