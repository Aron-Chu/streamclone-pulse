<p align="center">
  <img src="store/cws/icons/icon128.png" width="64" height="64" alt="">
</p>

<h1 align="center">StreamPulse</h1>

<p align="center">
  <a href="README.md">English</a> · <b>Español</b> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.ja.md">日本語</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

<p align="center">
  Una extensión de navegador gratis y de código abierto que convierte el chat de Twitch en una gráfica en tiempo real.<br>
  Mira cuándo explota el chat y salta directo a ese momento.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg"><img alt="Añadir a Chrome" src="https://img.shields.io/badge/Chrome-A%C3%B1adir%20a%20Chrome-8b5cf6?style=flat-square&logo=googlechrome&logoColor=white&labelColor=18181b"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/streampulse-twitch-chat-/cnakgkalmjbhelabgjkbinlgjeflebjd"><img alt="Obtener para Edge" src="https://img.shields.io/badge/Edge-Obtener-8b5cf6?style=flat-square&logo=microsoftedge&logoColor=white&labelColor=18181b"></a>
  <a href="https://addons.mozilla.org/firefox/addon/streampulse/"><img alt="Obtener para Firefox" src="https://img.shields.io/badge/Firefox-Obtener-8b5cf6?style=flat-square&logo=firefoxbrowser&logoColor=white&labelColor=18181b"></a>
</p>

<p align="center">
  <a href="https://streampulse.stream">Sitio web</a> ·
  <a href="https://streampulse.stream/analytics">Hub</a> ·
  <a href="https://streampulse.stream/help">Ayuda</a> ·
  <a href="https://streampulse.stream/discord">Discord</a>
</p>

https://github.com/user-attachments/assets/5f5d6bfb-9f8f-489c-bc3d-135613cf1e52

## Qué hace

- **Gráfica Pulse:** espectadores, chat y actividad de emotes por minuto, en vivo y en VODs. Incluye emotes de 7TV.
- **Mejores momentos:** los picos de chat más grandes de una transmisión, con una imagen de lo que había en pantalla.
- **Saltar en el VOD:** haz clic en un momento de una transmisión pasada y el reproductor va directo ahí.
- **El Hub:** estadísticas del chat de los canales que registra StreamPulse, en [streampulse.stream/analytics](https://streampulse.stream/analytics). Sin instalar nada.

La cobertura varía según el canal. Cuando falta un tramo, StreamPulse muestra el hueco en lugar de adivinar.

## Instalación

Instálala desde la tienda de tu navegador (botones de arriba). Brave usa Chrome Web Store. Luego abre un canal de Twitch y cambia a **Chat / Pulse** en la parte de arriba del chat.

## Privacidad

No necesitas cuenta. Ves totales por minuto, nunca los mensajes del chat ni quién dijo qué. Sin cookies de publicidad ni de seguimiento. Las notas y las imágenes guardadas se quedan en tu navegador. Con una cuenta vinculada anteriormente, los marcadores se guardan con esa cuenta, y los momentos que viste se sincronizan con StreamPulse si activas la sincronización del historial (Chrome, Brave y Edge). Detalles: [política de privacidad](https://streampulse.stream/privacy) (en inglés).

## Compilar desde el código fuente

Requiere Node 20.19 o superior, o 22.12 o superior.

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm install
npm run build:packages
npm run build
```

Abre `chrome://extensions`, activa el **Modo de desarrollador**, haz clic en **Cargar descomprimida** (*Load unpacked*) y elige `dist/`. Por defecto usa la API pública de StreamPulse, así que no necesitas un backend.

Ejecuta las pruebas con `npm test`. El sitio web está en [`streampulse-web/`](streampulse-web/) (`npm run dev` dentro de esa carpeta).

<details>
<summary>Qué hay en este repositorio</summary>

| Ruta | Qué es |
|------|--------|
| [`src/`](src/) | La extensión: panel Pulse, content script y service worker |
| [`streampulse-web/`](streampulse-web/) | El sitio web: Hub, Moments, ayuda y páginas legales |
| [`packages/`](packages/) | Paquetes TypeScript compartidos `@streampulse/*` |
| [`docs/`](docs/) | Especificaciones de la extensión y del sitio web (en inglés) |
| [`store/`](store/) | Fichas de las tiendas, íconos y capturas de pantalla |

El backend que recopila el chat es un repositorio privado aparte. Este solo se comunica con él a través de la API pública.

</details>

## Cómo ayudar

- [Propón un fondo](../../issues/new?template=wallpaper.yml) con un boceto o una captura y una frase sobre el diseño.
- Revisa una traducción del README y sugiere una forma más natural de decir algo.
- [Informa de un error](../../issues/new?template=bug_report.yml) con los pasos para reproducirlo y una captura sin datos personales.

Los issues y pull requests son bienvenidos. Empieza por [CONTRIBUTING.md](CONTRIBUTING.md) (en inglés). Reporta los problemas de seguridad en privado, como se explica en [SECURITY.md](SECURITY.md).

## Licencia

[Apache-2.0](LICENSE). Sin afiliación con Twitch.

---

<sub>Traducción del [README en inglés](README.md). Si no coinciden, vale la versión en inglés.</sub>
