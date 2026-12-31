<p align="center">
  <img src="docs/readme/chorus.svg" width="64" height="64" alt="">
</p>

<h1 align="center">StreamPulse</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <b>Português (Brasil)</b> · <a href="README.ja.md">日本語</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

<p align="center">
  <strong>Acompanhe o chat da Twitch ao vivo e pule para os picos no VOD.</strong><br>
  Uma extensão de código aberto para Chrome, Edge e Firefox.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg"><img alt="Usar no Chrome" src="docs/readme/chrome.svg" width="124" height="40"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/streampulse-twitch-chat-/cnakgkalmjbhelabgjkbinlgjeflebjd"><img alt="Obter para o Edge" src="docs/readme/edge.svg" width="124" height="40"></a>
  <a href="https://addons.mozilla.org/firefox/addon/streampulse/"><img alt="Obter para o Firefox" src="docs/readme/firefox.svg" width="124" height="40"></a>
</p>

<p align="center">
  <a href="https://streampulse.stream/pt-br">Site</a> ·
  <a href="https://streampulse.stream/analytics">Analytics Hub</a> ·
  <a href="https://streampulse.stream/help">Ajuda</a> ·
  <a href="https://streampulse.stream/discord">Discord</a> ·
  <a href="CONTRIBUTING.md">Como contribuir</a>
</p>

A versão 0.3.4 traz um painel preto, resumos com os melhores minutos e **Ficar por dentro** para quem chega tarde à live. Confira a versão disponível na loja do seu navegador.

![O gráfico ao vivo e um momento da gravação com seis emotes](docs/readme/live-and-replay.png)

Captura de tela da versão 0.3.1 com dados de exemplo.

[Encontre destaques na Twitch](https://streampulse.stream/pt-br/guides/find-twitch-moments) · [Crie um link com o tempo do vídeo](https://streampulse.stream/pt-br/guides/twitch-vod-timestamps)

## O que faz

- **Gráfico Pulse:** espectadores, chat e uso de emotes por minuto, ao vivo e em VODs. Inclui emotes do 7TV.
- **Melhores momentos** mostra os picos de atividade do chat e, quando disponível, uma imagem do que estava na tela.
- **Replay:** escolha um momento de uma transmissão acompanhada pelo StreamPulse para ir até aquele trecho se o VOD estiver disponível.
- **O Analytics Hub:** estatísticas de chat dos canais que o StreamPulse acompanha, em [streampulse.stream/analytics](https://streampulse.stream/analytics). Sem instalar nada.

A cobertura varia de canal para canal. Quando falta um trecho, o StreamPulse mostra a lacuna em vez de chutar.

## Instalação

Instale pela loja do seu navegador (botões acima). O Brave usa a Chrome Web Store. Depois abra um canal da Twitch e use a chave **Chat / Pulse** no topo do chat.

Na versão 0.3.1, **Ir** leva ao momento escolhido. **Clipe** tenta abrir o editor da Twitch. É preciso entrar na Twitch e o canal deve permitir clipes. Você decide se quer publicar.

## Mudar o idioma na versão 0.3.1

Abra a engrenagem do Pulse e escolha **Painel → Idioma / Language**. Também dá para buscar “português” nas configurações. Siga o idioma do navegador ou escolha English, Español, Português (Brasil), 日本語 ou 繁體中文. O painel ao vivo, o resumo, as configurações principais e o teste mudam na hora. Algumas opções avançadas e mensagens continuam em inglês.

## Testar os estilos de Supporter

Em **Supporter**, escolha **Ver estilos** para ver a prévia sem iniciar o teste. Clique em **Testar grátis por 7 dias**, escolha um estilo e clique em **Usar estilo**. O cartão mostra quando o teste termina. A data inicial fica neste perfil do navegador. Depois dos sete dias o painel volta à aparência normal e a prévia continua disponível. Sem cartão, cobrança, renovação automática ou emblema público. As compras estão indisponíveis.

## Privacidade

O gráfico funciona sem conta e mostra totais por minuto. As notas e as imagens salvas ficam no navegador. Se você já vinculou uma conta, os favoritos ficam salvos nela. No Chrome, Brave e Edge, os momentos assistidos são sincronizados com o StreamPulse se você ativar a sincronização do histórico. Consulte a [política de privacidade](https://streampulse.stream/privacy) (em inglês).

## Compilar a partir do código

Use Node.js 22.12 ou uma versão posterior da série 22.x, como no ambiente de integração contínua.

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm ci --ignore-scripts
npm run build:packages
npm run build
```

Abra `chrome://extensions`, ative o **Modo do desenvolvedor**, clique em **Carregar sem compactação** e escolha `dist/`. Por padrão ela usa a API pública do StreamPulse, então você não precisa de um backend.

Rode os testes da extensão com `npm test`. Para iniciar o [site](streampulse-web/), entre em `streampulse-web/` e rode `npm ci --ignore-scripts` e depois `npm run dev`.

<details>
<summary>O que tem neste repositório</summary>

| Caminho | O quê |
|---------|-------|
| [`src/`](src/) | A extensão: painel Pulse, content script e service worker |
| [`streampulse-web/`](streampulse-web/) | O site: Analytics Hub, Moments, Ajuda e páginas legais |
| [`packages/`](packages/) | Pacotes TypeScript compartilhados `@streampulse/*` |
| [`docs/`](docs/) | Especificações da extensão e do site (em inglês) |
| [`store/`](store/) | Páginas das lojas, ícones e capturas de tela |

O backend que coleta o chat é um repositório privado separado. Este só se comunica com ele pela API pública.

</details>

## Como ajudar

- [Sugira um papel de parede](../../issues/new?template=wallpaper.yml) com um esboço ou uma captura de tela e uma frase sobre o desenho.
- Revise uma tradução do README e sugira uma frase mais natural.
- [Relate um erro](../../issues/new?template=bug_report.yml) com os passos para reproduzi-lo e uma captura de tela sem dados pessoais.

Issues e pull requests são bem-vindos. Comece pelo [CONTRIBUTING.md](CONTRIBUTING.md) (em inglês). Relate problemas de segurança em particular, como explica o [SECURITY.md](SECURITY.md).

## Licença

[Apache-2.0](LICENSE). Sem afiliação com a Twitch.

---

<sub>Tradução do [README em inglês](README.md). Se houver diferença, vale a versão em inglês.</sub>
