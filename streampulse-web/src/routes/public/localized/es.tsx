import { Link } from 'react-router-dom'
import { HELP_PATH, PRIVACY_PATH, TERMS_PATH } from '../../../lib/externalLinks'
import { HubLink, LocalizedLanding, LocalizedMomentsGuide, LocalizedTimestampsGuide } from './LocalizedPages'
import type { LocalizedSiteContent } from './localizedContent'

/** Spanish, written for Latin America and Spain alike (neutral "tú", no regional slang). */
const IN_ENGLISH = ' (en inglés)'

const content: LocalizedSiteContent = {
  locale: 'es',
  inEnglish: IN_ENGLISH,
  chrome: {
    locale: 'es',
    homePath: '/es',
    skipLink: 'Saltar al contenido principal',
    homeLabel: 'Inicio de StreamPulse',
    tagline: 'Estadísticas gratis del chat y los emotes de Twitch. Sin afiliación con Twitch.',
    discordLabel: 'Únete al Discord de StreamPulse (se abre en una pestaña nueva)',
    menu: 'Menú',
    close: 'Cerrar',
    closeMenu: 'Cerrar menú',
    mainNavLabel: 'Principal',
    menuPagesLabel: 'Páginas',
    menuInfoLabel: 'Información del sitio',
    footerNavLabel: 'Pie de página',
    demo: {
      beats: ['El chat se dispara', 'Pulse marca el pico', 'Mejores momentos', 'Abre uno y pulsa Jump', 'Unos segundos antes'],
      caps: ['Algo pasa en el directo y el chat se llena de mensajes.', 'En 1:37:00 suben los mensajes por minuto. El gráfico muestra el pico.', 'Las mayores reacciones del directo y los emotes que usó el chat.', 'La tarjeta de cada momento muestra la hora y cómo reaccionó el chat.', 'El video salta a unos segundos antes del momento.'],
      steps: 'Pasos de la demostración',
      replay: 'Repetir',
    },
    preferences: {
      title: 'Preferencias de análisis',
      description: 'Si das permiso, PostHog recibe de forma anónima las categorías de páginas públicas y los clics en Instalar o Abrir el Hub para ayudarnos a mejorar el sitio. Algunos resúmenes públicos solo cuentan como resumen de canal o de directo. Algunas herramientas y guías solo indican su categoría. No se envían el nombre del canal ni el ID del directo. Se cuenta cada enlace con marca de tiempo creado correctamente, sin enviar el enlace ni el tiempo. Tras copiarlo, puedes abrir un formulario de una pregunta. PostHog cuenta las veces que se abre, se cierra o se envía. Solo al enviarlo se incluyen tu respuesta (Sí o Todavía no), la categoría de la herramienta y un ID temporal de envío para evitar duplicados. Se excluyen las páginas de cuenta, las demás páginas de análisis y lo que ves en Twitch. No se usan cookies, grabaciones de sesiones ni perfiles personales.',
      blocked: 'El análisis está desactivado porque tu navegador pide que no se te rastree.',
      unavailable: 'El análisis opcional del sitio no está disponible y está desactivado.',
      on: 'El análisis anónimo está activado. Puedes desactivarlo cuando quieras.',
      off: 'El análisis anónimo está desactivado.',
      allow: 'Permitir el análisis anónimo',
      disable: 'Desactivar el análisis',
      decline: 'Mantenerlo desactivado',
      note: 'Tu elección se guarda en este navegador. Si desactivas el análisis, se detendrán los envíos futuros. Los eventos ya enviados no se pueden retirar.',
      policy: 'Leer la política de privacidad (en inglés)',
    },
    navLabels: {
      '/analytics': 'Hub',
      '/analytics/emotes': 'Emotes',
      '/analytics/moments': 'Momentos',
      [HELP_PATH]: 'Ayuda',
      '/recaps': 'Resúmenes',
      '/status': 'Estado',
      '/changelog': 'Novedades',
      [PRIVACY_PATH]: 'Privacidad',
      [TERMS_PATH]: 'Términos',
    },
    installLong: store => `Añadir StreamPulse a ${store}`,
    installShort: store => `Añadir a ${store}`,
  },
  landing: {
    headlineLead: 'Encuentra los momentos de Twitch en los que la gente ',
    headlineAccent: 'de verdad reaccionó.',
    lead: 'Chat, emotes y mejores momentos de los canales de Twitch que seguimos, minuto a minuto.',
    tickerLabel: 'Última instantánea disponible de emotes y canales',
    trendingEmotes: 'Emotes en tendencia',
    trendingChannels: 'Canales en tendencia',
    tickerPause: ticker => `Pausar ${ticker.toLowerCase()}`,
    tickerPlay: ticker => `Reanudar ${ticker.toLowerCase()}`,
    tryLabel: 'Prueba',
    liveChannelLabel: (name, viewers) => `${name}, en vivo, ${viewers} espectadores`,
    openHub: 'Abrir el Hub',
    desktopNote: 'Extensión de escritorio para Chrome, Edge y Firefox',
    scrollCue: 'Mira la extensión junto al chat de Twitch',
    demoTitle: 'Así se ve junto al chat de Twitch',
    demoSample: 'Datos de ejemplo · demostración interactiva',
    demoText: 'El panel de la extensión en un stream inventado. Los números solo ilustran la interfaz; no son una transmisión en vivo. Por ahora, el panel está en inglés.',
    demoFallback: 'Una demo corta de la extensión junto al chat de Twitch: el chat se llena, Pulse marca el pico y lleva el video justo antes. Se reproduce cuando esta sección está a la vista y JavaScript está activado.',
    aboutTitle: '¿Qué es StreamPulse?',
    aboutText: 'StreamPulse es una extensión de escritorio gratis para Chrome, Edge y Firefox, y este sitio web es su Hub. Cuenta los mensajes del chat de Twitch y los emotes más usados, incluidos los de 7TV, minuto a minuto en los canales que seguimos, y marca los momentos en que el chat se dispara.',
    guidesTitle: 'Guías en español',
    englishNote: 'Esta página y las dos guías están en español. El Hub, el panel de la extensión y la ayuda siguen en inglés por ahora.',
    timestampsGuide: 'Crear un enlace de VOD de Twitch que empiece en un momento exacto',
    momentsGuide: 'Encontrar y guardar los momentos en que reaccionó el chat',
  },
  timestamps: {
    title: 'Enlaces de VOD de Twitch con marca de tiempo',
    intro: <>Para enlazar a un momento de una emisión anterior de Twitch, añade <code>?t=</code> y el tiempo a su URL. Por ejemplo, <code>twitch.tv/videos/<var>ID-del-video</var>?t=1h23m45s</code> empieza en 1 hora, 23 minutos y 45 segundos. Si la URL ya tiene parámetros, usa <code>&amp;t=</code>. Si ya tiene un parámetro <code>t</code>, cambia su valor. Si la URL tiene un <code>#</code> seguido de texto, pon la marca de tiempo antes del <code>#</code>.</>,
    builderIntro: 'Pega abajo el enlace del VOD y el tiempo para crear un enlace que puedas copiar. El enlace y el tiempo se quedan en tu navegador. Antes de compartirlo, comprueba que el VOD todavía existe.',
    builder: {
      sectionLabel: 'Generador de enlaces con marca de tiempo',
      videoLabel: 'Enlace o ID del VOD de Twitch',
      videoHelp: 'Usa el enlace /videos/ de la emisión anterior, no el de un canal ni el de un clip.',
      timeLabel: 'Tiempo de inicio',
      timeHelp: 'Usa h:mm:ss, m:ss, segundos enteros o 1h23m45s. Déjalo vacío para usar el tiempo que ya trae el enlace. Escribe 0 para empezar desde el principio.',
      videoError: 'Escribe el enlace de una emisión anterior de Twitch, como twitch.tv/videos/ seguido de su ID, o solo el ID numérico. Los enlaces de canales en vivo y de clips son distintos.',
      timeError: 'Escribe un tiempo de inicio en segundos enteros: 1:23:45, 23:45, 5025 o 1h23m45s. En los tiempos con dos puntos, los segundos y los minutos del medio deben ser menores que 60.',
      submit: 'Crear enlace',
      resultLabel: 'Tu enlace con marca de tiempo',
      resultTitle: time => `Tu enlace empieza en ${time}`,
      outputLabel: 'Enlace de Twitch con marca de tiempo',
      copy: 'Copiar enlace',
      open: 'Abrir en Twitch',
      copied: 'Enlace copiado.',
      copyFailed: 'No se puede copiar aquí. El enlace está seleccionado; cópialo con el navegador o el teclado.',
      resultNote: 'Un enlace con el formato correcto puede apuntar a un video borrado, no publicado, solo para suscriptores o más corto. Ábrelo en Twitch para comprobarlo antes de compartirlo.',
    },
    shareTip: '¿Ya estás viendo el VOD en Twitch? Su botón Compartir también puede compartirlo desde el segundo que elijas.',
    whichTimeTitle: 'Qué tiempo escribir',
    whichTime: [
      'Usa el tiempo transcurrido que muestra el reproductor de Twitch: 1:23:45 es una hora, 23 minutos y 45 segundos desde el inicio de ese VOD. Una hora del reloj, como “8:15 p. m.”, no indica un punto del video.',
      '¿Encontraste el momento en StreamPulse? Usa su botón de repetición cuando lo tenga. El tiempo del stream y el del VOD pueden ser distintos, y este generador no los alinea.',
    ],
    whyTitle: 'Por qué un enlace a un VOD puede dejar de funcionar',
    whyIntro: 'Twitch guarda un VOD solo si el streamer tiene activadas las emisiones anteriores. Las conserva durante:',
    retention: [
      '7 días para la mayoría de los streamers.',
      '14 días para los afiliados.',
      '60 días para los partners y los usuarios de Prime y Turbo.',
    ],
    whyOutro: 'El streamer también puede borrar un VOD o limitar quién puede verlo. Las reglas vigentes están en ',
    twitchVodGuide: 'la guía de Twitch sobre videos a pedido.',
    checkTitle: 'Revisa el enlace antes de compartirlo',
    checkSteps: [
      'Abre el VOD del streamer correcto.',
      'Comprueba que las personas con quienes lo compartes pueden verlo.',
      'Asegúrate de que el tiempo está dentro del VOD.',
      'Abre el enlace final y mira unos segundos para confirmar la escena.',
    ],
    backupNote: 'Un enlace guardado no es una copia del video. StreamPulse muestra las reacciones del chat en los streams que sigue; no recupera VOD borrados ni analiza todos los VOD antiguos.',
    exploreHub: 'Explorar los canales que seguimos',
    relatedLabel: 'Guías relacionadas y ayuda',
    relatedMoments: 'Encontrar y guardar momentos',
    relatedHelp: 'Ayuda de StreamPulse',
    sourceNote: 'Fuentes de Twitch revisadas el 30 de noviembre de 2026. ',
    twitchShareGuide: 'Guía de Twitch para compartir un stream',
  },
  moments: {
    title: 'Encuentra y guarda los momentos de Twitch en que reaccionó el chat',
    intro: 'Las reacciones del chat son buenas pistas cuando te estás poniendo al día o revisando un stream largo. Empieza por los picos medidos, mira el contexto alrededor y guarda los momentos a los que valga la pena volver.',
    tocLabel: 'En esta página',
    toc: {
      coverage: 'Revisa la cobertura',
      data: 'Qué significan los números',
      review: 'Revisa un momento',
      save: 'Guarda el contexto',
      editor: 'Para editores',
      questions: 'Preguntas frecuentes',
    },
    coverage: {
      title: '1. Empieza por un stream que seguimos',
      paragraphs: [
        <>Instala StreamPulse y abre un canal o un VOD de Twitch. Usa el selector Chat / Pulse junto al chat para abrir el panel. También puedes empezar en el <HubLink>Hub público</HubLink>{IN_ENGLISH}.</>,
        'Mira la cobertura y qué tan recientes son los datos; ambas cosas se muestran junto a ellos. Un minuto tranquilo medido, un hueco en la recolección y un stream sin mediciones del chat significan cosas distintas. El número de espectadores, por sí solo, no demuestra que el chat haya reaccionado.',
        'Hay resúmenes para los streams que StreamPulse siguió. Instalar la extensión no reconstruye el historial que falta de un VOD antiguo cualquiera. Si no hay historial medido, usa el VOD de Twitch y anota los tiempos a mano.',
      ],
    },
    data: {
      title: 'Qué miden las estadísticas del chat de StreamPulse',
      items: [
        { term: 'Mensajes del chat. ', text: 'Un conteo de mensajes describe la actividad en el intervalo medido. No es un conteo de personas distintas. Los espectadores son otra métrica: una audiencia grande no demuestra que el chat estuviera activo.' },
        { term: 'Usos de emotes. ', text: 'Un mensaje puede tener varios emotes, así que los usos de emotes pueden superar a los mensajes. Una ráfaga de emotes necesita el contexto de la comunidad y de la escena; no dice cómo se sintieron todos.' },
        { term: 'Puntuaciones de reacción. ', text: 'Sirven para ordenar la actividad medida de la audiencia y decidir qué revisar. Una puntuación no es un porcentaje de espectadores, ni un número de reproducciones, ni la prueba de que un momento dará un buen clip. Antes de comparar transmisiones, compara los intervalos medidos y la cobertura.' },
        { term: 'Cobertura y tiempos. ', text: 'Un minuto tranquilo medido no es lo mismo que un minuto que falta. Mira qué parte de la transmisión cubren los datos y qué tan recientes son en cada métrica. Que los datos se hayan cargado hace poco no significa que una sesión antigua esté en vivo. La marca de tiempo de una reacción señala un punto de su stream de origen; que exista un VOD accesible y que esté bien alineado hay que comprobarlo aparte.' },
      ],
    },
    review: {
      title: '2. Usa una reacción como punto de partida',
      paragraphs: [
        'Elige uno de los Top Moments y revisa su tiempo y el contexto del chat y los emotes. La puntuación de reacción ordena la actividad de la audiencia; no garantiza la calidad del video, no es un número de reproducciones y no predice que un clip se vuelva viral.',
        'Cuando haya un VOD de Twitch verificado enlazado, abre el momento y mira lo que pasó antes y después. El chat puede reaccionar a un chiste, a una jugada sorprendente, a un raid o a algo que no tiene que ver con el video. La escena alrededor es la que decide qué vale la pena compartir.',
        'Si el VOD está pendiente o no está disponible, ten en cuenta esa duda. Un gráfico puede tener mediciones válidas aunque Twitch no tenga una grabación accesible. No uses otra transmisión solo porque su fecha parece cercana.',
      ],
    },
    save: {
      title: '3. Guarda la parte útil',
      paragraphs: [
        'Usa el marcador del momento en la extensión para guardarlo. En una ventana normal, los marcadores locales no necesitan cuenta; con una cuenta vinculada anteriormente, se guardan con esa cuenta. Las ventanas privadas no guardan marcadores en el dispositivo. Usa siempre el mismo perfil del navegador: el almacenamiento local no es una copia de seguridad entre dispositivos, y borrar los datos del navegador o desinstalar la extensión puede eliminarlo.',
        <>Para compartir, prefiere el enlace verificado al VOD. Si ya sabes el tiempo correcto en un VOD de Twitch accesible, el <Link to="/es/guides/twitch-vod-timestamps">generador de enlaces con marca de tiempo</Link> crea un enlace limpio sin subir nada de lo que escribes. Compartir un enlace no conserva el video.</>,
      ],
    },
    editor: {
      title: 'Una revisión práctica para editores y moderadores',
      steps: [
        'Confirma la transmisión y el intervalo medido antes de elegir picos.',
        'Revisa en contexto una lista corta de reacciones, en vez de tratar cada pico como un highlight terminado.',
        'Escribe una nota breve para cada momento útil: qué pasó y cuánto contexto necesita.',
        'Prueba cada enlace al VOD con los permisos que tendrá tu audiencia.',
        'Vuelve a comprobar el enlace antes de publicar un hilo de marcas de tiempo o pasárselo a un editor.',
      ],
      outro: 'StreamPulse ayuda a descubrir y revisar momentos. Este proceso no crea un video editado, no da derechos sobre el contenido y no salta el acceso solo para suscriptores.',
    },
    questions: {
      title: 'Estadísticas del chat de Twitch: preguntas frecuentes',
      items: [
        { question: '¿Puedo ver las partes más vistas otra vez de un VOD de Twitch?', answer: 'StreamPulse mide la actividad del chat y de los emotes, no las reproducciones del video. Los picos de reacción pueden sugerir momentos para revisar, pero no dicen cuántas veces se volvió a ver esa parte de un VOD.' },
        { question: '¿Necesito la extensión para ver las estadísticas del chat de un streamer?', answer: <>Puedes explorar las mediciones disponibles en el <HubLink>Hub público</HubLink>{IN_ENGLISH}. La extensión gratis para escritorio añade el panel Pulse junto al chat de Twitch, para que revises las reacciones mientras ves el stream.</> },
        { question: '¿Está todo el historial del chat de cualquier streamer?', answer: 'El historial depende de qué transmisiones y minutos midió StreamPulse. La cobertura y los huecos se muestran con los datos. Que un canal aparezca en la lista no significa que se hayan recolectado todos sus streams anteriores ni que todavía exista un VOD accesible.' },
      ],
    },
    installGuide: 'Guía de instalación',
    relatedLabel: 'Herramientas y guías relacionadas',
    relatedTimestamps: 'Crear un enlace de Twitch con marca de tiempo',
    relatedHelp: 'Ayuda de StreamPulse',
  },
}

export function Landing() {
  return <LocalizedLanding content={content} />
}

export function TimestampsGuide() {
  return <LocalizedTimestampsGuide content={content} />
}

export function MomentsGuide() {
  return <LocalizedMomentsGuide content={content} />
}
