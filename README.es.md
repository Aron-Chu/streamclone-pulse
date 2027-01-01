<p align="center">
  <img src="docs/readme/chorus.svg" width="64" height="64" alt="">
</p>

<h1 align="center">StreamPulse</h1>

<p align="center">
  <a href="README.md">English</a> · <b>Español</b> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.ja.md">日本語</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

<p align="center">
  <strong>Sigue el chat de Twitch en directo y salta a los picos de actividad en el VOD.</strong><br>
  Una extensión de código abierto para Chrome, Edge y Firefox.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg"><img alt="Añadir a Chrome" src="docs/readme/chrome.svg" width="124" height="40"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/streampulse-twitch-chat-/cnakgkalmjbhelabgjkbinlgjeflebjd"><img alt="Obtener para Edge" src="docs/readme/edge.svg" width="124" height="40"></a>
  <a href="https://addons.mozilla.org/firefox/addon/streampulse/"><img alt="Obtener para Firefox" src="docs/readme/firefox.svg" width="124" height="40"></a>
</p>

<p align="center">
  <a href="https://streampulse.stream/es">Sitio web</a> ·
  <a href="https://streampulse.stream/analytics">Analytics Hub</a> ·
  <a href="https://streampulse.stream/help">Ayuda</a> ·
  <a href="https://streampulse.stream/discord">Discord</a> ·
  <a href="CONTRIBUTING.md">Cómo contribuir</a>
</p>

La versión 0.3.4 estrena un panel negro, resúmenes con los mejores minutos y **Ponte al día** para quien llega tarde al directo. Consulta la tienda de tu navegador para ver la versión disponible.

![El gráfico en directo y un momento de la repetición con seis emotes](docs/readme/live-and-replay.png)

Captura de la versión 0.3.1 con datos de ejemplo.

[Buscar momentos en Twitch](https://streampulse.stream/es/guides/find-twitch-moments) · [Crear un enlace a un momento del vídeo](https://streampulse.stream/es/guides/twitch-vod-timestamps)

## Qué hace

- **Gráfica Pulse:** espectadores, chat y actividad de emotes por minuto, en vivo y en VODs. Incluye emotes de 7TV.
- **Mejores momentos** muestra los picos de actividad del chat y, cuando está disponible, una imagen de lo que ocurría en pantalla.
- **Reproducción:** elige un momento de una transmisión registrada para saltar a ese punto si el VOD está disponible.
- **El Analytics Hub:** estadísticas del chat de los canales que registra StreamPulse, en [streampulse.stream/analytics](https://streampulse.stream/analytics). Sin instalar nada.

La cobertura varía según el canal. Cuando falta un tramo, StreamPulse muestra el hueco en lugar de adivinar.

## Instalación

Instálala desde la tienda de tu navegador (botones de arriba). Brave usa Chrome Web Store. Luego abre un canal de Twitch y cambia a **Chat / Pulse** en la parte de arriba del chat.

En la versión 0.3.1, **Ir** lleva al momento elegido. **Clip** intenta abrir el editor de Twitch. Debes iniciar sesión en Twitch y el canal debe permitir clips. Tú decides si publicarlo.

## Cambiar el idioma en 0.3.1

Abre el engranaje de Pulse y elige **Panel → Idioma / Language**. También puedes buscar «español» en los ajustes. Puedes seguir el idioma del navegador o elegir English, Español, Português (Brasil), 日本語 o 繁體中文. El cambio se aplica al panel en directo, al resumen, a los ajustes principales y a la prueba. Algunas opciones avanzadas y avisos siguen en inglés.

## Probar los estilos de Supporter

Abre **Supporter** y elige **Ver estilos** para verlos sin iniciar la prueba. Pulsa **Probar 7 días gratis**, elige uno y usa **Aplicar estilo**. Verás cuándo termina la prueba. El inicio queda guardado en este perfil del navegador. Al terminar, el panel vuelve a su aspecto normal y puedes seguir usando la vista previa. Sin tarjeta, cobro, renovación automática ni insignia pública. Las compras no están disponibles.

## Privacidad

El gráfico funciona sin cuenta y muestra totales por minuto. Las notas y las imágenes guardadas se quedan en tu navegador. Si ya vinculaste tu cuenta, los marcadores se guardan con ella. En Chrome, Brave y Edge, los momentos que viste se sincronizan con StreamPulse si activas la sincronización del historial. Consulta la [política de privacidad](https://streampulse.stream/privacy) (en inglés).

## Compilar desde el código fuente

Usa Node.js 22.12 o una versión posterior de la serie 22.x, como en la integración continua.

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm ci --ignore-scripts
npm run build:packages
npm run build
```

Abre `chrome://extensions`, activa el **Modo de desarrollador**, haz clic en **Cargar descomprimida** (*Load unpacked*) y elige `dist/`. Por defecto usa la API pública de StreamPulse, así que no necesitas un backend.

Ejecuta las pruebas de la extensión con `npm test`. Para iniciar el [sitio web](streampulse-web/), entra en `streampulse-web/` y ejecuta `npm ci --ignore-scripts` y después `npm run dev`.

<details>
<summary>Qué hay en este repositorio</summary>

| Ruta | Qué es |
|------|--------|
| [`src/`](src/) | La extensión: panel Pulse, content script y service worker |
| [`streampulse-web/`](streampulse-web/) | El sitio web: Analytics Hub, Moments, ayuda y páginas legales |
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
