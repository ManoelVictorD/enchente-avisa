# Privacidade — Enchente Avisa 🌊

- **Telemetria de terceiros: nenhuma.** Sem analytics, pixel ou fonte
  externa rastreável na demonstração.
- **Dado local fica local.** O que a interface guarda no navegador
  (localStorage/IndexedDB, quando usa) serve só ao funcionamento no
  próprio dispositivo, com expiração e caminho de apagar/exportar na
  própria interface quando há dado do usuário.
- **Minimização:** só o campo necessário à tarefa; nada de CPF, senha
  ou dado sensível em log, URL ou armazenamento em claro.
- **Base legal e finalidade:** execução da tarefa pedida pelo usuário;
  nenhum compartilhamento com terceiros além do serviço que o próprio
  usuário configurar explicitamente.
- **Direitos:** apagar os dados locais do navegador encerra o
  tratamento local; dúvidas pelo canal do SECURITY.md.
## Registro das operações (art. 37, ESP-13, 2026-12-26)

Conferido em `firmware/src/main.cpp`, `simulator/src/` e `web/`: o
aparelho mede água e avisa; quem instala configura rede, gateway e o
número que recebe o alerta no arquivo local de segredos.

| Operação | Dados | Finalidade | Base legal | Compartilhamento | Retenção e medidas |
|---|---|---|---|---|---|
| Medir e classificar o nível | Distância do sensor, altura da água, nível e estado de falha | Decidir o alerta | Tarefa pedida por quem instala (art. 7º, V) | Telemetria de nível ao broker MQTT configurado, com TLS e CA pinada | Sem histórico pessoal no aparelho; leitura inválida vira estado de falha, nunca normal |
| Avisar no WhatsApp | Texto do alerta com nome do local configurado e nível | Avisar o morador a tempo | Tarefa pedida por quem instala (art. 7º, V) | Gateway de WhatsApp configurado por quem instala, por HTTPS | Número e chave ficam no `secrets.h` local, fora do repositório e fora do log serial |
| Simular sem hardware | Distâncias digitadas no simulador do navegador | Testar a lógica antes de instalar | Tarefa pedida pela pessoa (art. 7º, V) | Nenhum envio | Some ao fechar a aba |

O controlador é quem instala e opera o aparelho na própria casa; este
repositório não recebe medição, número nem endereço de ninguém.
