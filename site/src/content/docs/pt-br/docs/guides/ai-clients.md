---
title: Clientes de IA (MCP)
description: Permite que um cliente de IA, como o Claude Code, opere os dispositivos que a página mostra e depure as páginas H5 deles, através do servidor MCP do gateway.
sourceHash: 136152df9593
---

`droidpier mcp` conecta um cliente de IA que fala o Model Context Protocol (MCP), como o Claude Code, ao gateway. O cliente pode então usar os dispositivos que a página mostra: ler os elementos na tela e tocar em um deles pelo texto ou id, tirar screenshots, deslizar, digitar e pressionar teclas, abrir links, iniciar e encerrar apps, ler os logs e a área de transferência, e depurar páginas H5 (listá-las, executar JavaScript em uma delas, ler o console dela).

O cliente passa pelo gateway em vez de abrir sua própria conexão de depuração. Isso importa nos simuladores de iOS: o WebKit permite apenas um depurador por vez conectado a uma página, então uma ferramenta separada (como o iwdp) e o console H5 da página se empurram mutuamente. Pelo gateway, o cliente de IA e o console H5 compartilham uma única conexão.

## O que você precisa {#what-you-need}

- O gateway em execução, em segundo plano (`droidpier start`) ou em uma janela do Terminal. O gateway em segundo plano se atualiza sozinho; o MCP precisa de uma versão publicada em 2026-11-24 ou mais recente, e as ferramentas que operam a tela precisam de uma publicada em 2026-12-29 ou mais recente. `ui_tree`, o toque por texto ou id, `open_url`, `launch_app` e `terminate_app` vieram depois disso: se o seu cliente não lista `ui_tree`, o gateway é mais antigo. Execute o comando de instalação novamente para atualizar um gateway que roda em uma janela do Terminal.
- A página aberta, mostrando os dispositivos que você quer que o cliente use.
- Um cliente de IA compatível com a versão `2026-07-28` do MCP. Clientes que só conhecem versões anteriores não conseguem se conectar: atualize o cliente.

## Adicione ao seu cliente {#add-it-to-your-client}

No Claude Code, adicione uma só vez:

```sh
claude mcp add droidpier -- droidpier mcp
```

Inicie uma nova sessão do Claude Code depois: as ferramentas aparecem como `mcp__droidpier__…`.

Outros clientes usam um servidor que roda como um comando e se comunica via entrada e saída padrão. Forneça o caminho completo do executável, pois um app aberto pelo Dock pode não ter `~/.local/bin` no seu `PATH`:

```json
{
  "mcpServers": {
    "droidpier": { "command": "/Users/<você>/.local/bin/droidpier", "args": ["mcp"] }
  }
}
```

Se o gateway rodar em outra porta, adicione: `droidpier mcp --port 7310`.

## As ferramentas {#the-tools}

| Ferramenta | O que faz |
|---|---|
| `name_session` | Diz em poucas palavras o que esta sessão de IA está fazendo. A página mostra isso acima dos dispositivos que a sessão usa. |
| `list_devices` | Os dispositivos que a página mostra, um por bloco quando estão lado a lado: id, nome, plataforma (`android` ou `ios`), tipo, tamanho da tela em pixels, rotação e qual está selecionado. |
| `device_status` | O mesmo para um único dispositivo. |
| `screenshot` | A tela do dispositivo como imagem PNG, com o tamanho em pixels. Com `device` definido como `all`, uma imagem para cada dispositivo que a página mostra, cada uma com o nome dele, para compará-las. |
| `ui_tree` | Os elementos na tela, lidos das informações de acessibilidade, sem screenshot: tipo, texto, id, posição e se o elemento pode ser tocado ou está desativado. |
| `tap` | Toca em um elemento encontrado pelo `text` ou `id`, ou em uma posição dada por `x` e `y`. Um `durationMs` acima de 500 é um toque longo. |
| `swipe` | Desliza de uma posição a outra, por exemplo para rolar uma lista. |
| `type_text` | Digita texto no campo em foco. Em simuladores de iOS, e para texto que o teclado não consegue digitar, como chinês, cola pela área de transferência do dispositivo e substitui o que havia nela. |
| `press_key` | Pressiona uma tecla: `GoBack`, `GoHome`, `AppSwitch`, `Power`, as teclas de volume, `Enter`, `Backspace`, as teclas de seta e mais algumas. Simuladores de iOS não têm teclas de volume. |
| `rotate` | Gira o dispositivo 90°, no sentido horário a menos que `direction` seja `left`. Celulares seguem o próprio sensor e não podem ser girados. |
| `open_url` | Abre um link no dispositivo: um endereço web abre no navegador, e um link próprio de um app (como `myapp://page`) vai direto para essa página do app. |
| `launch_app`, `terminate_app` | Inicia um app, ou o traz para a frente quando ele já está rodando, e encerra um app. `app` é o nome do pacote no Android e o bundle id no iOS. Encerrar um app que não está rodando também dá certo. |
| `get_clipboard`, `set_clipboard` | Lê e escreve o texto da área de transferência do dispositivo. |
| `read_logs` | Os logs mais recentes do dispositivo (logcat no Android, o log do sistema em simuladores de iOS), filtrados por `app`, `level` mínimo, `text` e `tag`; 200 linhas a menos que `limit` diga outra coisa, 1000 no máximo. |
| `list_pages` | As páginas H5 nesse dispositivo, cada uma com um valor `page`, título, endereço, app e se está em primeiro plano. |
| `evaluate` | Executa uma expressão JavaScript em uma página e retorna o resultado como JSON. Aguarda uma promise. Se a expressão lançar um erro, a ferramenta falha com esse erro. |
| `console_logs` | A saída do console e os erros não capturados de uma página. A coleta começa na primeira vez que uma ferramenta usa essa página; em simuladores de iOS também inclui as mensagens registradas antes. Mantém as últimas 500. Passe o valor `next` da resposta anterior como `since` para obter apenas as novas linhas. |

`evaluate` e `console_logs` usam o valor `page` de `list_pages`. Sem ele, usam a página em primeiro plano; quando há várias páginas em primeiro plano, falham e listam as páginas para escolher.

### Tocar em um elemento pelo texto ou id {#tapping-an-element-by-its-text-or-id}

`ui_tree` lista os elementos na tela que têm texto, podem ser tocados ou têm um id. Cada elemento tem:

- `type`: a última parte do nome da classe no Android (`Button`, `TextView`), o papel de acessibilidade no iOS (`Button`, `StaticText`).
- `text`: o texto que ele mostra. No Android, um botão de ícone tem `desc` (a descrição de conteúdo dele) no lugar. No iOS, um campo ou uma chave também tem `value`, o que ele contém no momento.
- `id`: o `resource-id` no Android, o `accessibilityIdentifier` no iOS.
- `bounds`: esquerda, topo, direita e base, nos mesmos pixels de `screenshot`.
- `clickable` quando pode ser tocado, e `disabled` quando está desativado.

`tap` com `text` ou `id` toca no meio desse elemento e responde qual elemento tocou. O cliente não precisa de screenshot para isso, e pode conferir os textos da tela na mesma lista.

- `text` deve ser exatamente igual ao `text`, `desc` ou `value` do elemento. `id` deve ser exatamente igual ao id; no Android, basta a parte depois de `:id/`. Com os dois, o elemento deve corresponder a ambos.
- Quando nenhum elemento corresponde, `tap` espera até 3 segundos para ele aparecer, pois uma página ainda pode estar abrindo. Quando continua sem nenhum, ou quando vários correspondem, `tap` não toca. Ele falha e lista os candidatos com suas posições, para que o cliente possa dar o texto exato, acrescentar o id ou tocar em uma posição.
- Um botão e o texto dentro dele que dizem a mesma coisa contam como um único elemento.

O que `ui_tree` lê:

- No Android, o `uiautomator` espera a tela parar de se mover, então uma chamada leva cerca de 2 a 4 segundos, e uma tela que não para de se mover (uma animação, um vídeo) não pode ser lida.
- Em simuladores de iOS, o app em primeiro plano e os alertas do sistema, em cerca de um quarto de segundo. Nada é instalado no simulador.
- Jogos e outras telas que desenham tudo por conta própria não têm elementos: use `screenshot` nesses casos. Para o que está dentro de uma página H5, `evaluate` enxerga mais.

No iOS, na primeira vez que um link abre um app, o sistema pergunta se deve abri-lo. A pergunta aparece em `ui_tree`, e o cliente pode tocar no botão **Abrir** dela pelo texto.

### Tocar e deslizar em uma posição {#tapping-and-swiping}

`tap` com `x` e `y`, e `swipe`, recebem posições nos pixels do `screenshot` ou `ui_tree` mais recente do dispositivo; ambos usam os mesmos pixels, então o cliente chama um deles primeiro. Uma tela grande é reduzida para no máximo 1568 pixels no lado maior: um cliente de IA reduz por conta própria uma imagem maior, e as posições que ele dá depois não corresponderiam mais à imagem que recebeu. As respostas de `screenshot` e `ui_tree` informam o tamanho.

Depois que o dispositivo gira, ou que um dobrável troca de tela, as posições anteriores não correspondem mais. Nesse caso, `tap` e `swipe` falham e pedem um novo `ui_tree` ou `screenshot` em vez de tocar no lugar errado.

## Qual dispositivo e quais páginas {#which-device-and-which-pages}

As ferramentas usam os dispositivos que a página mostra. Toda ferramenta, exceto `list_devices`, aceita um `device`: um id ou nome de `list_devices`. Sem ele, a ferramenta usa o dispositivo selecionado: o único dispositivo que a página mostra ou, com vários [lado a lado](/pt-br/docs/guides/devices/), aquele em que você clicou por último. Para usar um dispositivo que a página não mostra, mude para ele ou adicione-o na página. Sem nenhuma página aberta, usam o dispositivo ao qual o gateway se conectou por último, e informam quando não há nenhum.

As páginas são as que o dispositivo permite que um depurador veja:

- Em emuladores e celulares Android: abas do Chrome e WebViews de apps que ativam a depuração de WebView.
- Em simuladores de iOS: abas do Safari e `WKWebView`s que definem `isInspectable` (iOS 16.4 e posterior).

## Vendo qual sessão de IA usa um dispositivo {#seeing-which-ai-session-uses-a-device}

Enquanto um cliente de IA usa um dispositivo, a página mostra a sessão acima desse dispositivo, ao lado de um ícone de robô, para que você saiba qual das suas sessões de IA é aquela:

- O que a sessão diz que está fazendo, como `Conferir a página de depósito`. O cliente é instruído a dizer isso com `name_session` antes de usar um dispositivo; um cliente que não faz isso aparece com o nome dele e a pasta em que ele roda, como `claude-code · my-app`. Uma pasta temporária ou a sua pasta pessoal fica de fora, já que não ajuda a distinguir as sessões.
- A última coisa que ela fez nesse dispositivo, como `tap "Wealth"` ou `screenshot`, e, depois de um minuto, há quantos minutos foi, como `3m`. Compare com o passo em execução na sua sessão. Texto digitado, scripts e a parte de um link depois de `?` não são mostrados.

O título que o seu cliente mostra para a sessão não chega ao gateway, então a página não tem como mostrá-lo.

Duas sessões em um mesmo dispositivo aparecem ambas na lista, e é assim que você percebe que duas delas estão atrapalhando uma à outra.

A marca some quando o cliente se desconecta, ou dez minutos depois da última vez que ele usou esse dispositivo. Consultar apenas a lista de dispositivos não conta como usar um dispositivo.

## Usando ao lado do console H5 {#using-it-next-to-the-h5-console}

O cliente de IA e o console H5 da página podem depurar a mesma página ao mesmo tempo. O que o cliente registra também aparece no console H5.

Quando você abre ou fecha o console H5 em uma página do simulador de iOS que o cliente também usa, o gateway reabre a conexão de depuração da página para que o console comece limpo e não deixe nada para trás (como uma pausa antes de a próxima página carregar). Uma chamada de ferramenta em execução nesse momento falha; o cliente pode executá-la novamente.

Quando o gateway reinicia, por exemplo para se atualizar, o `droidpier mcp` continua rodando e se reconecta quando o gateway voltar, por até um minuto. Uma chamada em execução nesse momento falha.

## Segurança {#security}

`droidpier mcp` chega ao gateway por um socket Unix, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Apenas o seu usuário do macOS pode abrir sua pasta. O gateway não abre nenhuma porta de rede para ele, e páginas web não conseguem alcançá-lo.

Qualquer programa que rode com o seu usuário pode usar o socket, como poderia executar `adb` ou `simctl` diretamente. Um cliente com essas ferramentas pode ler o que está na tela, tocar e digitar qualquer coisa nos seus dispositivos, abrir qualquer link, iniciar e encerrar apps e executar qualquer JavaScript nas páginas H5 deles, incluindo apps e páginas em que você está autenticado. A página não pergunta antes de uma ferramenta agir. Permita as ferramentas no seu cliente da mesma forma que permite outras ferramentas que executam código.

Consulte [Segurança](/pt-br/docs/reference/security/) para o restante do gateway.

## Solução de problemas {#troubleshooting}

| Problema | O que fazer |
|---|---|
| `droidpier mcp` encerra porque o gateway não está rodando | Inicie o gateway com `droidpier start` e reconecte o cliente. |
| O cliente não consegue se conectar, ou uma chamada de ferramenta falha, e o erro cita MCP `2026-07-28` | O cliente usa uma versão mais antiga do MCP: atualize-o. Se o gateway acabou de se atualizar, inicie uma nova sessão no cliente. |
| As ferramentas dizem que nenhum dispositivo está conectado | Abra a página e mude para um dispositivo. |
| `tap` ou `swipe` pede `ui_tree` ou um screenshot | Chame primeiro `ui_tree` ou `screenshot` para esse dispositivo, e de novo depois que ele girar. |
| `tap` diz que vários elementos correspondem, ou nenhum | Use o texto exato ou o id dos candidatos que ele lista, informe os dois ou toque na posição em `bounds`. Um elemento fora da tela não é encontrado: deslize até ele primeiro. |
| `ui_tree` diz que a tela não para de se mover | O Android não consegue ler uma tela que nunca para de se mover. Espere a animação terminar ou use `screenshot`. |
| `open_url` diz que nada abre o link | Nenhum app no dispositivo trata esse link: instale o app ou verifique o link. |
| Uma ferramenta diz que o dispositivo não está na página | Adicione o dispositivo à página, ou omita `device` para usar o selecionado. |
| Uma ferramenta não consegue encontrar uma página | Execute `list_pages` novamente: páginas aparecem e somem conforme os apps as abrem e fecham. |
| Uma ferramenta atinge o tempo limite em uma página iOS | A página pode estar pausada no depurador, por exemplo em um breakpoint no console H5. Retome-a lá. |
