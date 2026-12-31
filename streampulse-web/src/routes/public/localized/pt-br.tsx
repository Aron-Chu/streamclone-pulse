import { Link } from 'react-router-dom'
import { HELP_PATH, PRIVACY_PATH, TERMS_PATH } from '../../../lib/externalLinks'
import { HubLink, LocalizedLanding, LocalizedMomentsGuide, LocalizedTimestampsGuide } from './LocalizedPages'
import type { LocalizedSiteContent } from './localizedContent'

/** Brazilian Portuguese, in the words Brazilian Twitch uses (live, streamer, chat, VOD). */
const IN_ENGLISH = ' (em inglês)'

const content: LocalizedSiteContent = {
  locale: 'pt-BR',
  inEnglish: IN_ENGLISH,
  chrome: {
    locale: 'pt-BR',
    homePath: '/pt-br',
    skipLink: 'Pular para o conteúdo principal',
    search: { label: 'Buscar streamers ou jogos', words: 'Streamers ou jogos', failed: 'A busca não carregou. Tentar de novo' },
    homeLabel: 'Início do StreamPulse',
    tagline: 'Estatísticas grátis do chat e dos emotes da Twitch. Sem afiliação com a Twitch.',
    discordLabel: 'Entre no Discord do StreamPulse (abre em uma nova aba)',
    menu: 'Menu',
    close: 'Fechar',
    closeMenu: 'Fechar menu',
    mainNavLabel: 'Principal',
    menuPagesLabel: 'Páginas',
    menuInfoLabel: 'Informações do site',
    footerNavLabel: 'Rodapé',
    demo: {
      beats: ['O chat dispara', 'Pulse marca o pico', 'Melhores momentos', 'Abra um e toque em Jump', 'Um pouco antes'],
      caps: ['Algo acontece na transmissão e o chat se enche de mensagens.', 'Em 1:37:00, o gráfico mostra um salto nas mensagens por minuto.', 'As maiores reações da transmissão e os emotes usados no chat.', 'O cartão de cada momento mostra o horário e a reação do chat.', 'O vídeo vai para alguns segundos antes do momento.'],
      steps: 'Etapas da demonstração',
      replay: 'Ver novamente',
      video: {
        label: 'O painel do StreamPulse ao lado do chat da Twitch: troca de fundo, marca o minuto em que o chat dispara e esse momento vira um clipe.',
        play: 'Reproduzir vídeo',
        pause: 'Pausar vídeo',
      },
    },
    preferences: {
      title: 'Preferências de análise',
      description: 'Se você permitir, o PostHog recebe de forma anônima as categorias das páginas públicas e os cliques em Instalar ou Abrir o Hub para nos ajudar a melhorar o site. Alguns resumos públicos contam apenas como resumo de canal ou de transmissão. Algumas ferramentas e guias informam apenas a categoria. O nome do canal e o ID da transmissão não são enviados. Cada link com tempo marcado criado com sucesso é contado sem enviar o link nem o tempo. Depois de copiar um link, você pode abrir um formulário com uma pergunta. O PostHog conta quantas vezes o formulário é aberto, fechado ou enviado. Só ao enviar são incluídos sua resposta (Sim ou Ainda não), a categoria da ferramenta e um ID temporário de envio para evitar duplicatas. As páginas da conta, as demais páginas de análise e o que você assiste na Twitch ficam de fora. Não são usados cookies, gravações de sessões ou perfis pessoais.',
      blocked: 'A análise está desativada porque seu navegador pede que os sites não rastreiem você.',
      unavailable: 'A análise opcional do site está indisponível e desativada.',
      on: 'A análise anônima está ativada. Você pode desativá-la quando quiser.',
      off: 'A análise anônima está desativada.',
      allow: 'Permitir análise anônima',
      disable: 'Desativar análise',
      decline: 'Manter desativada',
      note: 'Sua escolha fica salva neste navegador. Desativar a análise interrompe os próximos envios, mas não recupera os eventos já enviados.',
      policy: 'Ler a política de privacidade (em inglês)',
    },
    footerGroups: { explore: 'Explorar', extension: 'Extensão', help: 'Ajuda', legal: 'Legal e ajustes' },
    navLabels: {
      '/guides': 'Guias',
      '/analytics': 'Hub',
      '/analytics/emotes': 'Emotes',
      '/analytics/moments': 'Momentos',
      [HELP_PATH]: 'Ajuda',
      '/recaps': 'Resumos',
      '/status': 'Status',
      '/docs': 'Desenvolvedores',
      '/changelog': 'Novidades',
      [PRIVACY_PATH]: 'Privacidade',
      [TERMS_PATH]: 'Termos',
    },
    installLong: store => `Adicionar o StreamPulse ao ${store}`,
    installShort: store => `Adicionar ao ${store}`,
  },
  landing: {
    headlineLead: 'Encontre os momentos da Twitch em que o pessoal ',
    headlineAccent: 'reagiu de verdade.',
    lead: 'Chat, emotes e melhores momentos dos canais da Twitch que acompanhamos, minuto a minuto.',
    tickerLabel: 'Último retrato disponível de emotes e canais',
    trendingEmotes: 'Emotes em alta',
    trendingChannels: 'Canais em alta',
    tickerPause: ticker => `Pausar ${ticker.toLowerCase()}`,
    tickerPlay: ticker => `Retomar ${ticker.toLowerCase()}`,
    tryLabel: 'Experimente',
    liveChannelLabel: (name, viewers) => `${name}, ao vivo, ${viewers} espectadores`,
    openHub: 'Abrir o Hub',
    openHubNote: 'O Hub na web está em inglês por enquanto.',
    desktopNote: (chrome, edge, firefox) => <>Extensão para computador: {chrome}, {edge} e {firefox}</>,
    scrollCue: 'Veja a extensão ao lado do chat da Twitch',
    pausedNote: 'Pausado enquanto você lê',
    demoTitle: 'Veja ao lado do chat da Twitch',
    demoSample: 'Dados de exemplo · vídeo de 20 segundos',
    demoText: 'O painel em uma live inventada; os números só ilustram a interface. Os fundos animados são do Supporter, um plano pago que ainda não está aberto, e as ferramentas de clipes Momentsnip e Tiltup ainda estão em desenvolvimento. O vídeo está em inglês; a extensão traz controles principais em português.',
    demoFallback: 'Um vídeo de 20 segundos da extensão ao lado do chat da Twitch: o painel troca de fundo, marca o minuto em que o chat dispara e esse momento vira um clipe. Ele roda quando esta seção aparece na tela e o JavaScript está ativado.',
    aboutTitle: 'O que é o StreamPulse?',
    aboutText: 'O StreamPulse conta as mensagens do chat da Twitch e os emotes mais usados, inclusive os do 7TV, minuto a minuto nos canais que acompanhamos, e marca os momentos em que o chat dispara.',
    aboutWays: 'Abra o Hub neste site para procurar um canal, sem instalar nada. Para ver os números enquanto assiste, adicione a extensão grátis para Chrome, Edge ou Firefox no computador. Ela coloca um painel do Pulse ao lado do chat da Twitch.',
    guidesTitle: 'Guias em português',
    englishNote: 'Esta página, os dois guias e os controles principais da extensão estão em português. O Hub na web, os perfis públicos, a ajuda e parte da extensão continuam em inglês por enquanto.',
    timestampsGuide: 'Criar um link de VOD da Twitch que começa no momento certo',
    momentsGuide: 'Como encontrar e salvar os melhores momentos de um VOD da Twitch',
  },
  timestamps: {
    title: 'Links de VOD da Twitch com tempo marcado',
    builderIntro: 'Cole o link do VOD e o tempo que aparece no player. Os dois ficam no seu navegador.',
    builder: {
      sectionLabel: 'Gerador de links com tempo marcado',
      videoLabel: 'Link ou ID do VOD da Twitch',
      videoHelp: 'Use o link /videos/ da transmissão anterior, não o de um canal ou de um clipe.',
      timeLabel: 'Tempo de início',
      timeHelp: 'Use h:mm:ss, m:ss, segundos inteiros ou 1h23m45s. Deixe em branco para usar o tempo que já está no link. Digite 0 para começar do início.',
      videoError: 'Digite o link de uma transmissão anterior da Twitch, como twitch.tv/videos/ seguido do ID, ou só o ID numérico. Links de canais ao vivo e de clipes são diferentes.',
      timeError: 'Digite um tempo de início em segundos inteiros: 1:23:45, 23:45, 5025 ou 1h23m45s. Nos tempos com dois-pontos, os segundos e os minutos do meio precisam ser menores que 60.',
      submit: 'Criar link',
      resultLabel: 'Seu link com tempo marcado',
      resultTitle: time => `Seu link começa em ${time}`,
      outputLabel: 'Link da Twitch com tempo marcado',
      copy: 'Copiar link',
      open: 'Abrir na Twitch',
      copied: 'Link copiado.',
      copyFailed: 'Não dá para copiar aqui. O link está selecionado; copie pelo navegador ou pelo teclado.',
      resultNote: 'Um link no formato certo ainda pode levar a um vídeo apagado, não publicado, só para inscritos ou mais curto. Abra na Twitch para conferir antes de compartilhar.',
    },
    retentionTitle: 'Por quanto tempo um VOD da Twitch fica disponível?',
    retention: [
      'Normalmente, 7 dias. São 14 para Afiliados e 60 para Parceiros e usuários Prime e Turbo. A Twitch só salva a live se as transmissões anteriores estavam ativadas antes de ela começar, e o streamer pode apagar ou restringir o vídeo antes disso.',
      'Salvar o link não salva o vídeo, e este gerador não verifica se o vídeo ainda existe. Se ele sumiu, o link não traz o vídeo de volta. Pergunte ao streamer se ele guardou uma cópia.',
    ],
    retentionSource: 'As regras atuais estão no ',
    twitchVodGuide: 'guia da Twitch sobre vídeos sob demanda.',
    howTitle: 'Como funcionam os links com tempo marcado',
    how: <>Para criar um link para um momento de um VOD da Twitch, adicione <code>?t=</code> e o tempo ao endereço. Por exemplo, <code>twitch.tv/videos/<var>ID-do-vídeo</var>?t=1h23m45s</code> começa em 1 hora, 23 minutos e 45 segundos. Se o endereço já tiver parâmetros, use <code>&amp;t=</code>. Se já tiver um parâmetro <code>t</code>, troque o valor dele. Se o endereço tiver um <code>#</code> seguido de texto, coloque o tempo antes do <code>#</code>.</>,
    shareTip: 'Já está assistindo ao VOD na Twitch? O botão Compartilhar também pode compartilhar o vídeo a partir do segundo que você escolher.',
    whichTimeTitle: 'Qual tempo digitar',
    whichTime: [
      'Use o tempo decorrido do player da Twitch: 1:23:45 é uma hora, 23 minutos e 45 segundos desde o começo daquele VOD. Um horário do relógio, como “20h15”, não aponta para um ponto do vídeo.',
      'Achou o momento no StreamPulse? Use o botão de replay dele quando houver. O tempo da live e o do VOD podem ser diferentes, e este gerador não alinha os dois.',
    ],
    checkTitle: 'Confira o link antes de compartilhar',
    checkSteps: [
      'Abra o VOD do streamer certo.',
      'Confira se as pessoas com quem você vai compartilhar podem assistir.',
      'Verifique se o tempo está dentro do VOD.',
      'Abra o link final e assista alguns segundos para confirmar a cena.',
    ],
    exploreHub: 'Explorar os canais que acompanhamos',
    relatedLabel: 'Guias relacionados e ajuda',
    relatedMoments: 'Encontrar e salvar momentos',
    relatedHelp: 'Ajuda do StreamPulse',
    sourceNote: 'Regras das transmissões anteriores conferidas em 25 de dezembro de 2026; guia de compartilhamento, em 30 de novembro de 2026. ',
    twitchShareGuide: 'Guia da Twitch sobre como compartilhar uma live',
  },
  moments: {
    title: 'Como encontrar os melhores momentos de um VOD da Twitch',
    intro: 'Procurar cortes no meio de uma live de cinco ou seis horas na mão toma muito tempo. O StreamPulse registra os picos de mensagens e emotes minuto a minuto para você ir direto às reações reais do chat, conferir o contexto no VOD e guardar o que vale a pena em Meus momentos.',
    example: {
      title: 'Por onde você começaria a assistir?',
      steps: [
        <><strong>Encontre o pico.</strong> Em 17 de dezembro de 2026, o chat do xQc passou de cerca de 250 mensagens por minuto para 899, cerca de 1 hora e 27 minutos depois do início.</>,
        <><strong>Confira as lacunas.</strong> Uma lacuna no gráfico significa que nada foi medido ali, então pode faltar uma reação maior.</>,
        <><strong>Abra o VOD.</strong> Comece uns 15 segundos antes para ver o que veio logo antes. O tempo do VOD pode variar alguns segundos. Se o VOD sumiu, o gráfico ainda mostra quando o chat disparou, mas não há mais nada para assistir ou linkar.</>,
        <><strong>Compartilhe.</strong> Coloque o link do vídeo e o tempo do player no <Link to="/pt-br/guides/twitch-vod-timestamps">gerador de links</Link>.</>,
      ],
      findChannel: 'Procurar um canal que acompanhamos',
      caption: 'xQc · 17 de dezembro de 2026 (UTC)',
      figureNote: 'A linha alta marca o pico. A régua mostra o tempo da live, não o movimento do chat.',
    },
    tocLabel: 'Nesta página',
    toc: {
      coverage: 'Quais lives têm dados',
      data: 'Como ler as métricas',
      review: 'Abrir uma reação',
      save: 'Salvar em Meus momentos',
      editor: 'Fluxo para editores',
      questions: 'Perguntas frequentes',
    },
    coverage: {
      title: '1. Quais lives da Twitch posso consultar?',
      paragraphs: [
        <>Abra qualquer canal ou VOD da Twitch com a extensão do StreamPulse instalada e clique na chave Chat / Pulse ao lado do chat. Se preferir explorar direto pelo navegador sem instalar nada, comece pelo <HubLink>Hub público</HubLink>{IN_ENGLISH} ou pelos <Link to="/recaps">resumos revisados</Link>{IN_ENGLISH}.</>,
        'Antes de escolher um pico, confira dois dados que aparecem junto ao gráfico: qual trecho da live foi medido e quando os números foram atualizados. Um minuto calmo medido, um intervalo sem dados e uma live não acompanhada significam coisas bem diferentes.',
        'Instalar a extensão não reconstrói o histórico ausente de um VOD antigo que não foi acompanhado. Nesses casos, você ainda pode abrir o VOD na Twitch e montar os links de tempo manualmente.',
      ],
    },
    data: {
      title: 'Como ler a atividade do chat minuto a minuto',
      items: [
        { term: 'Mensagens do chat. ', text: 'Mostram quantas mensagens entraram em cada minuto medido, e não quantas pessoas diferentes falaram. Uma live com muita audiência pode ter o chat calmo, enquanto um salto de mensagens costuma apontar uma reação forte do chat, embora valha assistir alguns segundos antes no VOD.' },
        { term: 'Usos de emotes. ', text: 'Uma única mensagem pode trazer vários emotes da Twitch, 7TV, FFZ ou BTTV, então os usos de emotes podem passar o total de mensagens. O pico mostra qual emote liderou a reação, mas só assistindo à cena você confirma o contexto.' },
        { term: 'Pontuação de reação (0 a 100). ', text: 'Ordena os picos dentro daquela mesma live para ajudar você a priorizar o que assistir primeiro. Ela não mede visualizações do VOD nem garante sozinha que a cena vai virar um bom clipe.' },
        { term: 'Cobertura e alinhamento do VOD. ', text: 'Os tempos são contados a partir do início da transmissão. Quando o StreamPulse confere o VOD da Twitch e o alinhamento, o link abre no ponto ajustado. O link reflete a última verificação. A Twitch pode restringir o vídeo antes da próxima atualização da página.' },
      ],
    },
    review: {
      title: '2. Encontre uma reação em um VOD longo e abra no tempo certo',
      paragraphs: [
        'No painel da extensão em português, abra Lives anteriores e clique na transmissão acompanhada para abrir os botões dela (como Assistir, quando houver VOD disponível, e Stats). Na seção Destaques, cada card traz o minuto do pico, o volume de mensagens e emotes e os emotes que lideraram aquele minuto.',
        'Quando houver um link disponível para o VOD, abra o replay e volte cerca de 10 a 15 segundos antes do pico, porque o chat costuma reagir alguns segundos depois da cena. Assim você vê o começo do momento sem perder o contexto.',
      ],
    },
    save: {
      title: '3. Salve o momento em Meus momentos ou compartilhe o link',
      paragraphs: [
        'Clique em Salvar em qualquer card de Destaques ou em um minuto selecionado no gráfico para guardar o trecho em Meus momentos. Em uma janela normal do navegador, os favoritos funcionam localmente sem precisar de conta; ao entrar e vincular uma conta do StreamPulse, os favoritos compatíveis podem ser acessados nela. Janelas anônimas não salvam favoritos locais, e limpar os dados do navegador ou desinstalar a extensão pode apagar os itens locais.',
        <>Para compartilhar uma cena no Discord ou com um editor, use o link do VOD quando estiver disponível. Se você já tem o tempo exato de um VOD acessível da Twitch, o <Link to="/pt-br/guides/twitch-vod-timestamps">gerador de links com tempo marcado</Link> cria a URL <code>?t=</code> direto no seu navegador sem enviar nada para fora.</>,
      ],
    },
    editor: {
      title: 'Fluxo prático para editores de cortes e moderadores',
      steps: [
        'Confira primeiro a cobertura da live e a janela medida antes de assumir que um trecho foi calmo.',
        'Assista no contexto aos 3 a 5 maiores picos de Destaques em vez de transformar qualquer pico em corte sem conferir o contexto.',
        'Anote em uma linha o que aconteceu e quantos segundos antes o corte precisa começar.',
        'Salve os trechos escolhidos em Meus momentos e teste os links do VOD com as permissões do seu público.',
        'Confira se o VOD continua no ar antes de publicar uma lista de timestamps ou iniciar a edição.',
      ],
      outro: 'O StreamPulse agiliza a descoberta e a seleção de momentos usando estatísticas agregadas do chat. Ele não edita vídeos automaticamente, não concede direitos sobre o conteúdo e não libera VODs restritos a inscritos.',
    },
    questions: {
      title: 'Perguntas frequentes sobre estatísticas do chat da Twitch',
      items: [
        { question: 'Consigo ver as partes mais assistidas de novo em um VOD da Twitch?', answer: 'Não. A Twitch não expõe dados de replay por segundo; o StreamPulse mede a atividade do chat e dos emotes minuto a minuto, o que costuma apontar os momentos de maior reação.' },
        { question: 'A interface da extensão já está em português?', answer: 'Sim, os controles principais da extensão estão em português do Brasil (Lives anteriores, Destaques, Salvar e Meus momentos). Alguns avisos secundários, o Hub na web e os perfis públicos continuam em inglês por enquanto.' },
        { question: 'O histórico completo está disponível para qualquer streamer?', answer: 'Depende de quais lives e minutos o StreamPulse acompanhou. A cobertura e eventuais lacunas aparecem junto aos números, e o vídeo depende de o VOD ainda estar disponível na Twitch.' },
      ],
    },
    publicExamples: {
      title: 'Exemplos públicos reais para conferir agora',
      intro: 'Você pode abrir perfis já medidos no site sem instalar a extensão para ver como aparecem os picos, o gráfico de atividade e os emotes:',
      items: [
        { name: 'Kai Cenat', to: '/analytics/kaicenat', stat: '138.528 mensagens · pico de 1.688/min · VOD conferido 18 dez 2026' },
        { name: 'HasanAbi', to: '/analytics/hasanabi', stat: '109.149 mensagens · pico de 787/min · VOD conferido 18 dez 2026' },
        { name: 'CaseOh', to: '/analytics/caseoh_', stat: '119.443 mensagens · pico de 957/min · VOD conferido 18 dez 2026' },
        { name: 'xQc', to: '/analytics/xqc', stat: '157.306 mensagens · pico de 975/min · 491 min medidos' },
      ],
      recapsLabel: 'Ver todos os resumos revisados',
    },
    installGuide: 'Guia de instalação',
    relatedLabel: 'Ferramentas e guias relacionados',
    relatedTimestamps: 'Criar um link de VOD da Twitch com tempo marcado',
    relatedHelp: 'Ajuda do StreamPulse',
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
