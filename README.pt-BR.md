<p align="center">
  <img src="store/cws/icons/icon128.png" width="64" height="64" alt="">
</p>

<h1 align="center">StreamPulse</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <b>Português (Brasil)</b> · <a href="README.ja.md">日本語</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

<p align="center">
  Uma extensão de navegador grátis e de código aberto que transforma o chat da Twitch em gráfico, em tempo real.<br>
  Veja quando o chat explode e pule direto para esse momento.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg"><img alt="Usar no Chrome" src="https://img.shields.io/badge/Chrome-Usar%20no%20Chrome-8b5cf6?style=flat-square&logo=googlechrome&logoColor=white&labelColor=18181b"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/streampulse-twitch-chat-/cnakgkalmjbhelabgjkbinlgjeflebjd"><img alt="Obter para o Edge" src="https://img.shields.io/badge/Edge-Obter-8b5cf6?style=flat-square&logo=microsoftedge&logoColor=white&labelColor=18181b"></a>
  <a href="https://addons.mozilla.org/firefox/addon/streampulse/"><img alt="Obter para o Firefox" src="https://img.shields.io/badge/Firefox-Obter-8b5cf6?style=flat-square&logo=firefoxbrowser&logoColor=white&labelColor=18181b"></a>
</p>

<p align="center">
  <a href="https://streampulse.stream">Site</a> ·
  <a href="https://streampulse.stream/analytics">Hub</a> ·
  <a href="https://streampulse.stream/help">Ajuda</a> ·
  <a href="https://streampulse.stream/discord">Discord</a>
</p>

https://github.com/user-attachments/assets/5f5d6bfb-9f8f-489c-bc3d-135613cf1e52

## O que faz

- **Gráfico Pulse:** espectadores, chat e uso de emotes por minuto, ao vivo e em VODs. Inclui emotes do 7TV.
- **Melhores momentos:** os maiores picos do chat numa live, com uma imagem do que estava na tela.
- **Pular no VOD:** clique num momento de uma transmissão passada e o player vai direto para lá.
- **O Hub:** estatísticas de chat dos canais que o StreamPulse acompanha, em [streampulse.stream/analytics](https://streampulse.stream/analytics). Sem instalar nada.

A cobertura varia de canal para canal. Quando falta um trecho, o StreamPulse mostra a lacuna em vez de chutar.

## Instalação

Instale pela loja do seu navegador (botões acima). O Brave usa a Chrome Web Store. Depois abra um canal da Twitch e use a chave **Chat / Pulse** no topo do chat.

## Privacidade

Não precisa de conta. Você vê totais por minuto, nunca as mensagens do chat nem quem disse o quê. Nada de cookies de anúncio ou de rastreamento. As notas e as imagens salvas ficam no seu navegador. Com uma conta vinculada antes, os favoritos ficam salvos nessa conta, e os momentos que você assistiu são sincronizados com o StreamPulse se você ativar a sincronização do histórico (Chrome, Brave e Edge). Detalhes: [política de privacidade](https://streampulse.stream/privacy) (em inglês).

## Compilar a partir do código

Requer Node 20.19 ou mais recente, ou 22.12 ou mais recente.

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm install
npm run build:packages
npm run build
```

Abra `chrome://extensions`, ative o **Modo do desenvolvedor**, clique em **Carregar sem compactação** e escolha `dist/`. Por padrão ela usa a API pública do StreamPulse, então você não precisa de um backend.

Rode os testes com `npm test`. O site fica em [`streampulse-web/`](streampulse-web/) (`npm run dev` dentro da pasta).

<details>
<summary>O que tem neste repositório</summary>

| Caminho | O quê |
|---------|-------|
| [`src/`](src/) | A extensão: painel Pulse, content script e service worker |
| [`streampulse-web/`](streampulse-web/) | O site: Hub, Moments, Ajuda e páginas legais |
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
