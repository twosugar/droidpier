---
title: Clientes de IA (MCP)
description: Permite que um cliente de IA, como o Claude Code, opere os dispositivos que a página mostra e depure as páginas H5 deles, através do servidor MCP do gateway.
sourceHash: 8cc93ceb9ee7
---

`droidpier mcp` conecta um cliente de IA que fala o Model Context Protocol (MCP), como o Claude Code, ao gateway. O cliente pode então usar os dispositivos que a página mostra: tirar screenshots, tocar, deslizar, digitar e pressionar teclas, ler os logs e a área de transferência, e depurar páginas H5 (listá-las, executar JavaScript em uma delas, ler o console dela).

O cliente passa pelo gateway em vez de abrir sua própria conexão de depuração. Isso importa nos simuladores de iOS: o WebKit permite apenas um depurador por vez conectado a uma página, então uma ferramenta separada (como o iwdp) e o console H5 da página se empurram mutuamente. Pelo gateway, o cliente de IA e o console H5 compartilham uma única conexão.

## O que você precisa {#what-you-need}

- O gateway em execução, em segundo plano (`droidpier start`) ou em uma janela do Terminal. O gateway em segundo plano se atualiza sozinho; o MCP precisa de uma versão publicada em 2026-11-24 ou mais recente, e as ferramentas que operam a tela precisam de uma publicada em 2026-12-29 ou mais recente. Execute o comando de instalação novamente para atualizar um gateway que roda em uma janela do Terminal.
- A página aberta, mostrando os dispositivos que você quer que o cliente use.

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
| `list_devices` | Os dispositivos que a página mostra, um por bloco quando estão lado a lado: id, nome, plataforma (`android` ou `ios`), tipo, tamanho da tela em pixels, rotação e qual está selecionado. |
| `device_status` | O mesmo para um único dispositivo. |
| `screenshot` | A tela do dispositivo como imagem PNG, com o tamanho em pixels. Com `device` definido como `all`, uma imagem para cada dispositivo que a página mostra, cada uma com o nome dele, para compará-las. |
| `tap` | Toca em uma posição. Um `durationMs` acima de 500 é um toque longo. |
| `swipe` | Desliza de uma posição a outra, por exemplo para rolar uma lista. |
| `type_text` | Digita texto no campo em foco. Em simuladores de iOS, e para texto que o teclado não consegue digitar, como chinês, cola pela área de transferência do dispositivo e substitui o que havia nela. |
| `press_key` | Pressiona uma tecla: `GoBack`, `GoHome`, `AppSwitch`, `Power`, as teclas de volume, `Enter`, `Backspace`, as teclas de seta e mais algumas. Simuladores de iOS não têm teclas de volume. |
| `rotate` | Gira o dispositivo 90°, no sentido horário a menos que `direction` seja `left`. Celulares seguem o próprio sensor e não podem ser girados. |
| `get_clipboard`, `set_clipboard` | Lê e escreve o texto da área de transferência do dispositivo. |
| `read_logs` | Os logs mais recentes do dispositivo (logcat no Android, o log do sistema em simuladores de iOS), filtrados por `app`, `level` mínimo, `text` e `tag`; 200 linhas a menos que `limit` diga outra coisa, 1000 no máximo. |
| `list_pages` | As páginas H5 nesse dispositivo, cada uma com um valor `page`, título, endereço, app e se está em primeiro plano. |
| `evaluate` | Executa uma expressão JavaScript em uma página e retorna o resultado como JSON. Aguarda uma promise. Se a expressão lançar um erro, a ferramenta falha com esse erro. |
| `console_logs` | A saída do console e os erros não capturados de uma página. A coleta começa na primeira vez que uma ferramenta usa essa página; em simuladores de iOS também inclui as mensagens registradas antes. Mantém as últimas 500. Passe o valor `next` da resposta anterior como `since` para obter apenas as novas linhas. |

`evaluate` e `console_logs` usam o valor `page` de `list_pages`. Sem ele, usam a página em primeiro plano; quando há várias páginas em primeiro plano, falham e listam as páginas para escolher.

### Tocar e deslizar {#tapping-and-swiping}

`tap` e `swipe` recebem posições em pixels do screenshot mais recente do dispositivo, então o cliente tira um `screenshot` primeiro. Uma tela grande é reduzida para no máximo 1568 pixels no lado maior: um cliente de IA reduz por conta própria uma imagem maior, e as posições que ele dá depois não corresponderiam mais à imagem que recebeu. A resposta de `screenshot` informa o tamanho da imagem.

Depois que o dispositivo gira, ou que um dobrável troca de tela, o screenshot anterior não corresponde mais. Nesse caso, `tap` e `swipe` falham e pedem um novo screenshot em vez de tocar no lugar errado.

## Qual dispositivo e quais páginas {#which-device-and-which-pages}

As ferramentas usam os dispositivos que a página mostra. Toda ferramenta, exceto `list_devices`, aceita um `device`: um id ou nome de `list_devices`. Sem ele, a ferramenta usa o dispositivo selecionado: o único dispositivo que a página mostra ou, com vários [lado a lado](/pt-br/docs/guides/devices/), aquele em que você clicou por último. Para usar um dispositivo que a página não mostra, mude para ele ou adicione-o na página. Sem nenhuma página aberta, usam o dispositivo ao qual o gateway se conectou por último, e informam quando não há nenhum.

As páginas são as que o dispositivo permite que um depurador veja:

- Em emuladores e celulares Android: abas do Chrome e WebViews de apps que ativam a depuração de WebView.
- Em simuladores de iOS: abas do Safari e `WKWebView`s que definem `isInspectable` (iOS 16.4 e posterior).

## Vendo qual sessão de IA usa um dispositivo {#seeing-which-ai-session-uses-a-device}

Enquanto um cliente de IA usa um dispositivo, a página mostra a sessão acima desse dispositivo: um ícone de robô e um nome como `claude-code · my-app`, o cliente e a pasta em que ele roda. Duas sessões em um mesmo dispositivo aparecem ambas na lista, e é assim que você percebe que duas delas estão atrapalhando uma à outra.

A marca some quando o cliente se desconecta, ou dez minutos depois da última vez que ele usou esse dispositivo. Consultar apenas a lista de dispositivos não conta como usar um dispositivo.

## Usando ao lado do console H5 {#using-it-next-to-the-h5-console}

O cliente de IA e o console H5 da página podem depurar a mesma página ao mesmo tempo. O que o cliente registra também aparece no console H5.

Quando você abre ou fecha o console H5 em uma página do simulador de iOS que o cliente também usa, o gateway reabre a conexão de depuração da página para que o console comece limpo e não deixe nada para trás (como uma pausa antes de a próxima página carregar). Uma chamada de ferramenta em execução nesse momento falha; o cliente pode executá-la novamente.

Quando o gateway reinicia, por exemplo para se atualizar, o `droidpier mcp` continua rodando e se reconecta quando o gateway voltar, por até um minuto. Uma chamada em execução nesse momento falha.

## Segurança {#security}

`droidpier mcp` chega ao gateway por um socket Unix, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Apenas o seu usuário do macOS pode abrir sua pasta. O gateway não abre nenhuma porta de rede para ele, e páginas web não conseguem alcançá-lo.

Qualquer programa que rode com o seu usuário pode usar o socket, como poderia executar `adb` ou `simctl` diretamente. Um cliente com essas ferramentas pode tocar e digitar qualquer coisa nos seus dispositivos e executar qualquer JavaScript nas páginas H5 deles, incluindo apps e páginas em que você está autenticado. A página não pergunta antes de uma ferramenta agir. Permita as ferramentas no seu cliente da mesma forma que permite outras ferramentas que executam código.

Consulte [Segurança](/pt-br/docs/reference/security/) para o restante do gateway.

## Solução de problemas {#troubleshooting}

| Problema | O que fazer |
|---|---|
| `droidpier mcp` encerra porque o gateway não está rodando | Inicie o gateway com `droidpier start` e reconecte o cliente. |
| As ferramentas dizem que nenhum dispositivo está conectado | Abra a página e mude para um dispositivo. |
| `tap` ou `swipe` pede um screenshot | Tire primeiro um `screenshot` desse dispositivo, e outro depois que ele girar. |
| Uma ferramenta diz que o dispositivo não está na página | Adicione o dispositivo à página, ou omita `device` para usar o selecionado. |
| Uma ferramenta não consegue encontrar uma página | Execute `list_pages` novamente: páginas aparecem e somem conforme os apps as abrem e fecham. |
| Uma ferramenta atinge o tempo limite em uma página iOS | A página pode estar pausada no depurador, por exemplo em um breakpoint no console H5. Retome-a lá. |
