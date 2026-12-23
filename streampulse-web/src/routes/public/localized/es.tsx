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
    openHubNote: 'El Hub web está en inglés por ahora.',
    desktopNote: (chrome, edge, firefox) => <>Extensión de escritorio para {chrome}, {edge} y {firefox}</>,
    scrollCue: 'Mira la extensión junto al chat de Twitch',
    demoTitle: 'Así se ve junto al chat de Twitch',
    demoSample: 'Datos de ejemplo · demostración interactiva',
    demoText: 'Demostración interactiva del panel en un directo inventado. Los números solo ilustran la interfaz; no es una transmisión real. Esta demo en la web aparece en inglés; la extensión ofrece controles principales en español.',
    demoFallback: 'Una demo corta de la extensión junto al chat de Twitch: el chat se llena, Pulse marca el pico y lleva el video justo antes. Se reproduce cuando esta sección está a la vista y JavaScript está activado.',
    aboutTitle: '¿Qué es StreamPulse?',
    aboutText: 'StreamPulse es una extensión de escritorio gratis para Chrome, Edge y Firefox, y este sitio web es su Hub. Cuenta los mensajes del chat de Twitch y los emotes más usados, incluidos los de 7TV, minuto a minuto en los canales que seguimos, y marca los momentos en que el chat se dispara.',
    guidesTitle: 'Guías en español',
    englishNote: 'Esta página, las dos guías y los controles principales de la extensión están en español. El Hub web, los perfiles públicos, la ayuda y parte de la extensión siguen en inglés por ahora.',
    timestampsGuide: 'Crear un enlace de VOD de Twitch que empiece en un momento exacto',
    momentsGuide: 'Cómo encontrar y guardar los mejores momentos de un VOD de Twitch',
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
    title: 'Cómo encontrar los mejores momentos de un VOD de Twitch',
    intro: 'Cuando un directo dura cinco o seis horas, buscar los mejores momentos a mano hace perder tiempo. StreamPulse registra los picos de mensajes y emotes minuto a minuto para que vayas directo a las reacciones reales del chat, compruebes el contexto en el VOD y guardes los momentos útiles en Mis momentos.',
    tocLabel: 'En esta página',
    toc: {
      coverage: 'Qué streams tienen datos',
      data: 'Cómo leer las métricas',
      review: 'Ejemplo paso a paso',
      save: 'Guardar en Mis momentos',
      editor: 'Flujo para editores',
      questions: 'Preguntas frecuentes',
    },
    coverage: {
      title: '1. ¿En qué streams de Twitch se puede revisar el chat?',
      paragraphs: [
        <>Abre cualquier canal o VOD de Twitch con la extensión de StreamPulse instalada y usa el selector Chat / Pulse junto al chat. Si prefieres explorar desde la web sin instalar nada, empieza por el <HubLink>Hub público</HubLink>{IN_ENGLISH} o por los <Link to="/recaps">resúmenes revisados</Link>{IN_ENGLISH}.</>,
        'Antes de elegir un pico, revisa dos cosas que aparecen junto a la gráfica: qué parte del directo se midió y cuándo se actualizaron los datos. Un minuto tranquilo medido, un hueco sin datos y un directo sin seguimiento significan cosas distintas.',
        'Instalar la extensión no reconstruye el historial que falta de un VOD antiguo que no fue seguido. En esos casos, puedes ver el VOD en Twitch y crear marcas de tiempo a mano con nuestra guía.',
      ],
    },
    data: {
      title: 'Cómo leer la actividad del chat minuto a minuto',
      items: [
        { term: 'Mensajes del chat. ', text: 'Indican cuántos mensajes entraron en cada minuto medido, no cuántas personas distintas escribieron. Un canal con muchos espectadores puede tener un chat tranquilo, y un pico de mensajes suele señalar una reacción del chat, aunque conviene revisar unos segundos antes en el VOD.' },
        { term: 'Usos de emotes. ', text: 'Un solo mensaje puede incluir varios emotes de Twitch, 7TV, FFZ o BTTV, así que el conteo de emotes puede superar al de mensajes. La ráfaga te dice qué tipo de reacción dominó ese minuto, pero la escena del video es la que da el contexto.' },
        { term: 'Puntuación de reacción (0 a 100). ', text: 'Ordena los picos dentro de ese mismo directo para ayudarte a decidir por dónde empezar. No mide reproducciones del VOD ni garantiza que un momento sirva como clip sin revisarlo.' },
        { term: 'Cobertura y alineación del VOD. ', text: 'Los tiempos se calculan respecto al inicio del directo. Cuando StreamPulse comprueba el VOD de Twitch y su desfase, enlaza al punto ajustado. El enlace refleja la última comprobación. Twitch puede restringir el video antes de que actualicemos la página.' },
      ],
    },
    review: {
      title: '2. Encuentra una reacción en un VOD largo y abre el segundo correcto',
      paragraphs: [
        'En el panel de la extensión en español, abre Directos anteriores y pulsa el directo que quieres revisar para desplegar sus acciones (como Ver, si tiene VOD disponible, o Stats). Al abrir la transmisión, la sección Destacados muestra los principales picos con el minuto, los mensajes, los emotes y los emotes que encabezaron cada reacción.',
        'Cuando haya un enlace disponible al VOD, ábrelo y retrocede unos 10 o 15 segundos antes del pico, porque el chat suele reaccionar unos segundos después de la escena. Así compruebas rápido si el momento vale la pena.',
      ],
    },
    workedExample: {
      title: 'Ejemplo paso a paso con un directo real (HasanAbi, 16 de diciembre de 2026)',
      summary: 'En el directo medido de HasanAbi del 16 de diciembre de 2026 (371 minutos consecutivos, 109.149 mensajes y 48.709 usos de emotes), así se revisa la reacción mejor puntuada sin ver las 6 horas completas — tanto desde la web pública como con la extensión:',
      uiPathLabel: 'Ruta en la interfaz en español de la extensión',
      uiPath: ['Directos anteriores', 'Destacados', 'Guardar', 'Mis momentos'],
      steps: [
        <>Sin instalar nada, abre el <Link to="/analytics/hasanabi">perfil revisado de HasanAbi</Link>{IN_ENGLISH} para ver la gráfica y el top 3; si usas la extensión en Twitch, abre <strong>Directos anteriores</strong> y pulsa la emisión del 16 de diciembre de 2026 para desplegar sus acciones.</>,
        <>En la sección <strong>Destacados</strong> (o en el perfil público), localiza el puesto #1 en el minuto <strong>0:08:22</strong> del directo (puntuación 69/100): en ese minuto se registraron 501 mensajes y 1.143 usos de emotes, encabezados por <code>DinoDance</code> (95 usos).</>,
        <>Cuando el enlace al VOD comprobado el 18 dic 2026 siga disponible (ajustado en <code>-4s</code> sobre el archivo de 6h 14m), abre el punto <strong>0:08:18</strong> en Twitch y retrocede unos segundos para confirmar qué disparó la reacción del chat.</>,
        <>Si usas la extensión y quieres conservar la escena, pulsa <strong>Guardar</strong> en el momento para añadirlo a <strong>Mis momentos</strong>; desde cualquier navegador también puedes crear un enlace limpio en el <Link to="/es/guides/twitch-vod-timestamps">generador de marcas de tiempo</Link>.</>,
      ],
      note: 'Datos medidos por StreamPulse sobre 371 minutos consecutivos del directo de 6h 14m (faltan los primeros 4 min 22 s). Los picos de bienvenida y despedida quedan fuera del top 3. La disponibilidad del VOD se comprobó el 18 dic 2026 y Twitch puede retirarlo o restringirlo.',
    },
    save: {
      title: '3. Guarda el momento en Mis momentos o compártelo',
      paragraphs: [
        'Pulsa Guardar en cualquier tarjeta de Destacados o en un minuto del gráfico para añadirlo a Mis momentos. En una ventana normal del navegador, los marcadores se guardan en local sin necesidad de crear cuenta; si inicias sesión y vinculas una cuenta de StreamPulse, los marcadores compatibles pueden consultarse desde esa cuenta. Las ventanas privadas no conservan marcadores locales y borrar los datos del navegador o desinstalar la extensión puede eliminarlos.',
        <>Para compartir una escena por Discord o con tu equipo, usa el enlace al VOD cuando siga disponible. Si ya conoces el minuto exacto de cualquier VOD accesible de Twitch, el <Link to="/es/guides/twitch-vod-timestamps">generador de enlaces con marca de tiempo</Link> arma la URL <code>?t=</code> directamente en tu navegador sin enviar datos al servidor.</>,
      ],
    },
    editor: {
      title: 'Flujo rápido para editores de clips y moderadores',
      steps: [
        'Comprueba primero la cobertura del directo y el rango medido antes de descartar tramos tranquilos.',
        'Revisa en contexto los 3 o 5 picos principales de Destacados en lugar de convertir en clips a ciegas por puntuación.',
        'Anota en una línea qué ocurre y cuántos segundos antes conviene iniciar el corte.',
        'Guarda la selección en Mis momentos y prueba los enlaces al VOD con una cuenta sin suscripción si el video se publicará para todo el público.',
        'Verifica que el VOD siga activo antes de publicar un hilo de marcas de tiempo o iniciar la edición.',
      ],
      outro: 'StreamPulse acelera la búsqueda y selección de escenas a partir de datos agregados del chat. No edita el video automáticamente, no otorga derechos de uso ni salta VODs exclusivos para suscriptores.',
    },
    questions: {
      title: 'Preguntas frecuentes sobre estadísticas del chat de Twitch',
      items: [
        { question: '¿Puedo ver qué partes de un VOD de Twitch se repitieron más veces?', answer: 'No. Twitch no publica datos de repetición por segundo; StreamPulse mide la velocidad del chat y los emotes minuto a minuto, que suelen señalar dónde reaccionó la audiencia.' },
        { question: '¿La interfaz de la extensión está en español?', answer: 'Sí, los controles principales de la extensión están en español (Directos anteriores, Destacados, Guardar y Mis momentos). Algunos avisos secundarios, el Hub web y los perfiles públicos siguen en inglés por ahora.' },
        { question: '¿Están todos los directos antiguos de cualquier streamer?', answer: 'Solo aparecen los directos y minutos que StreamPulse siguió. La cobertura y cualquier hueco se muestran junto a las cifras, y el acceso al video depende siempre de si Twitch aún conserva el VOD.' },
      ],
    },
    publicExamples: {
      title: 'Ejemplos públicos reales para probar ahora',
      intro: 'Puedes revisar perfiles medidos en el sitio sin instalar la extensión para ver cómo se muestran los picos, la gráfica de actividad y los emotes:',
      items: [
        { name: 'HasanAbi', to: '/analytics/hasanabi', stat: '109.149 mensajes · pico de 787/min · VOD comprobado 18 dic 2026' },
        { name: 'CaseOh', to: '/analytics/caseoh_', stat: '119.443 mensajes · pico de 957/min · VOD comprobado 18 dic 2026' },
        { name: 'Kai Cenat', to: '/analytics/kaicenat', stat: '138.528 mensajes · pico de 1.688/min · VOD comprobado 18 dic 2026' },
        { name: 'xQc', to: '/analytics/xqc', stat: '157.306 mensajes · pico de 975/min · 491 min medidos' },
      ],
      recapsLabel: 'Ver todos los resúmenes revisados',
    },
    installGuide: 'Guía de instalación',
    relatedLabel: 'Herramientas y guías relacionadas',
    relatedTimestamps: 'Crear un enlace de VOD de Twitch con marca de tiempo',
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
