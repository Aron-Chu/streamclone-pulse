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
    navLabels: {
      '/analytics': 'Hub',
      '/analytics/emotes': 'Emotes',
      '/analytics/moments': 'Momentos',
      [HELP_PATH]: 'Ajuda',
      '/recaps': 'Resumos',
      '/status': 'Status',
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
    desktopNote: 'Extensão para computador: Chrome, Edge e Firefox',
    scrollCue: 'Veja a extensão ao lado do chat da Twitch',
    demoTitle: 'Veja ao lado do chat da Twitch',
    demoSample: 'Dados de exemplo · demonstração interativa',
    demoText: 'O painel da extensão em uma live inventada. Os números só ilustram a interface; não são uma transmissão ao vivo. Por enquanto, o painel está em inglês.',
    demoFallback: 'Uma demonstração curta da extensão ao lado do chat da Twitch: o chat enche, o Pulse marca o pico e leva o vídeo para logo antes dele. Ela roda quando esta seção aparece na tela e o JavaScript está ativado.',
    aboutTitle: 'O que é o StreamPulse?',
    aboutText: 'O StreamPulse é uma extensão grátis para Chrome, Edge e Firefox no computador, e este site é o Hub dela. Ela conta as mensagens do chat da Twitch e os emotes mais usados, inclusive os do 7TV, minuto a minuto nos canais que acompanhamos, e marca os momentos em que o chat explode.',
    guidesTitle: 'Guias em português',
    englishNote: 'Esta página e os dois guias estão em português. O Hub, o painel da extensão e a ajuda continuam em inglês por enquanto.',
    timestampsGuide: 'Criar um link de VOD da Twitch que começa no momento certo',
    momentsGuide: 'Encontrar e salvar os momentos em que o chat reagiu',
  },
  timestamps: {
    title: 'Links de VOD da Twitch com tempo marcado',
    intro: <>Para criar um link para um momento de um VOD da Twitch, adicione <code>?t=</code> e o tempo ao endereço. Por exemplo, <code>twitch.tv/videos/<var>ID-do-vídeo</var>?t=1h23m45s</code> começa em 1 hora, 23 minutos e 45 segundos. Se o endereço já tiver parâmetros, use <code>&amp;t=</code>. Se já tiver um parâmetro <code>t</code>, troque o valor dele. Se o endereço tiver um <code>#</code> seguido de texto, coloque o tempo antes do <code>#</code>.</>,
    builderIntro: 'Cole o link do VOD e o tempo abaixo para criar um link que você pode copiar. O link e o tempo ficam no seu navegador. Antes de compartilhar, confira se o VOD ainda existe.',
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
    shareTip: 'Já está assistindo ao VOD na Twitch? O botão Compartilhar também pode compartilhar o vídeo a partir do segundo que você escolher.',
    whichTimeTitle: 'Qual tempo digitar',
    whichTime: [
      'Use o tempo decorrido do player da Twitch: 1:23:45 é uma hora, 23 minutos e 45 segundos desde o começo daquele VOD. Um horário do relógio, como “20h15”, não aponta para um ponto do vídeo.',
      'Achou o momento no StreamPulse? Use o botão de replay dele quando houver. O tempo da live e o do VOD podem ser diferentes, e este gerador não alinha os dois.',
    ],
    whyTitle: 'Por que um link de VOD pode parar de funcionar',
    whyIntro: 'A Twitch só salva um VOD quando o streamer deixa as transmissões anteriores ativadas. Ela guarda essas transmissões por:',
    retention: [
      '7 dias para a maioria dos streamers.',
      '14 dias para Afiliados.',
      '60 dias para Parceiros e usuários Prime e Turbo.',
    ],
    whyOutro: 'O streamer também pode apagar um VOD ou limitar quem pode assistir. As regras atuais estão no ',
    twitchVodGuide: 'guia da Twitch sobre vídeos sob demanda.',
    checkTitle: 'Confira o link antes de compartilhar',
    checkSteps: [
      'Abra o VOD do streamer certo.',
      'Confira se as pessoas com quem você vai compartilhar podem assistir.',
      'Verifique se o tempo está dentro do VOD.',
      'Abra o link final e assista alguns segundos para confirmar a cena.',
    ],
    backupNote: 'Um link salvo não é um backup do vídeo. O StreamPulse mostra as reações do chat nas lives que acompanha; ele não recupera VODs apagados nem analisa todos os VODs antigos.',
    exploreHub: 'Explorar os canais que acompanhamos',
    relatedLabel: 'Guias relacionados e ajuda',
    relatedMoments: 'Encontrar e salvar momentos',
    relatedHelp: 'Ajuda do StreamPulse',
    sourceNote: 'Fontes da Twitch revisadas em 30 de novembro de 2026. ',
    twitchShareGuide: 'Guia da Twitch sobre como compartilhar uma live',
  },
  moments: {
    title: 'Encontre e salve os momentos da Twitch em que o chat reagiu',
    intro: 'As reações do chat são boas pistas quando você está se atualizando ou revendo uma live longa. Comece pelos picos medidos, veja o contexto em volta e guarde os momentos que valem a pena rever.',
    tocLabel: 'Nesta página',
    toc: {
      coverage: 'Confira a cobertura',
      data: 'O que os números significam',
      review: 'Reveja um momento',
      save: 'Guarde o contexto',
      editor: 'Para editores',
      questions: 'Perguntas frequentes',
    },
    coverage: {
      title: '1. Comece por uma live que acompanhamos',
      paragraphs: [
        <>Instale o StreamPulse e abra um canal ou um VOD da Twitch. Use a chave Chat / Pulse ao lado do chat para abrir o painel. Você também pode começar pelo <HubLink>Hub público</HubLink>{IN_ENGLISH}.</>,
        'Confira a cobertura e o quanto os dados estão atualizados; as duas coisas aparecem junto com eles. Um minuto calmo medido, uma falha na coleta e uma live sem medições do chat querem dizer coisas diferentes. Só o número de espectadores não prova que o chat reagiu.',
        'Há resumos para as lives que o StreamPulse acompanhou. Instalar a extensão não reconstrói o histórico que falta de um VOD antigo qualquer. Se não houver histórico medido, use o VOD da Twitch e anote os tempos à mão.',
      ],
    },
    data: {
      title: 'O que as estatísticas de chat do StreamPulse medem',
      items: [
        { term: 'Mensagens do chat. ', text: 'Uma contagem de mensagens descreve a atividade no intervalo medido. Não é uma contagem de pessoas diferentes. Espectadores são outra métrica: um público grande não prova que o chat estava ativo.' },
        { term: 'Usos de emotes. ', text: 'Uma mensagem pode ter vários emotes, então os usos de emotes podem passar o número de mensagens. Uma chuva de emotes precisa do contexto da comunidade e da cena; ela não diz como todo mundo se sentiu.' },
        { term: 'Pontuações de reação. ', text: 'Elas ajudam a ordenar a atividade medida do público para decidir o que rever. Uma pontuação não é uma porcentagem de espectadores, nem um número de visualizações, nem a prova de que um momento vai render um bom clipe. Antes de comparar transmissões, compare os intervalos medidos e a cobertura.' },
        { term: 'Cobertura e tempo. ', text: 'Um minuto calmo medido é diferente de um minuto que falta. Veja qual parte da transmissão os dados cobrem e o quanto cada métrica está atualizada. Dados carregados há pouco não significam que uma sessão antiga está ao vivo. O tempo de uma reação marca um ponto na live de origem; se existe um VOD acessível e se ele está alinhado, isso precisa ser conferido à parte.' },
      ],
    },
    review: {
      title: '2. Use uma reação como ponto de partida',
      paragraphs: [
        'Escolha um dos Top Moments e veja o tempo dele e o contexto do chat e dos emotes. A pontuação de reação ordena a atividade do público; ela não garante a qualidade do vídeo, não é um número de visualizações e não prevê que um clipe vai viralizar.',
        'Quando houver um VOD da Twitch verificado no link, abra o momento e assista ao que veio antes e depois. O chat pode reagir a uma piada, a uma jogada surpreendente, a uma raid ou a algo que não tem nada a ver com o vídeo. É a cena em volta que decide o que vale a pena compartilhar.',
        'Se o VOD estiver pendente ou indisponível, leve essa dúvida em conta. Um gráfico pode ter medições válidas mesmo quando a Twitch não tem uma gravação acessível. Não use outra transmissão só porque a data parece próxima.',
      ],
    },
    save: {
      title: '3. Guarde a parte útil',
      paragraphs: [
        'Use o favorito do momento na extensão para guardá-lo. Em uma janela normal, os favoritos locais não precisam de conta; com uma conta vinculada antes, eles ficam salvos nessa conta. Janelas anônimas não guardam favoritos no dispositivo. Use sempre o mesmo perfil do navegador: o armazenamento local não é um backup entre dispositivos, e limpar os dados do navegador ou desinstalar a extensão pode apagá-lo.',
        <>Para compartilhar, prefira o link verificado do VOD. Se você já sabe o tempo certo em um VOD acessível da Twitch, o <Link to="/pt-br/guides/twitch-vod-timestamps">gerador de links com tempo marcado</Link> cria um link limpo sem enviar nada do que você digita. Compartilhar um link não preserva o vídeo.</>,
      ],
    },
    editor: {
      title: 'Uma revisão prática para editores e moderadores',
      steps: [
        'Confirme a transmissão e o intervalo medido antes de escolher os picos.',
        'Reveja no contexto uma lista curta de reações, em vez de tratar cada pico como um highlight pronto.',
        'Escreva uma nota curta para cada momento útil: o que aconteceu e quanto contexto ele precisa.',
        'Teste cada link de VOD com as permissões que o seu público vai ter.',
        'Confira o link de novo antes de publicar uma thread de tempos ou passar para um editor.',
      ],
      outro: 'O StreamPulse ajuda a descobrir e rever momentos. Esse processo não cria um vídeo editado, não dá direitos sobre o conteúdo e não contorna o acesso só para inscritos.',
    },
    questions: {
      title: 'Estatísticas do chat da Twitch: perguntas frequentes',
      items: [
        { question: 'Dá para ver as partes de um VOD da Twitch que mais foram assistidas de novo?', answer: 'O StreamPulse mede a atividade do chat e dos emotes, não as visualizações do vídeo. Os picos de reação podem indicar momentos para rever, mas não dizem quantas vezes aquela parte do VOD foi assistida de novo.' },
        { question: 'Preciso da extensão para ver as estatísticas de chat de um streamer?', answer: <>Você pode explorar as medições disponíveis no <HubLink>Hub público</HubLink>{IN_ENGLISH}. A extensão grátis para computador adiciona o painel Pulse ao lado do chat da Twitch, para você ver as reações enquanto assiste.</> },
        { question: 'O histórico completo do chat está disponível para qualquer streamer?', answer: 'O histórico depende de quais transmissões e minutos o StreamPulse mediu. A cobertura e as falhas aparecem junto com os dados. Um canal estar na lista não significa que todas as lives anteriores foram coletadas nem que ainda existe um VOD acessível.' },
      ],
    },
    installGuide: 'Guia de instalação',
    relatedLabel: 'Ferramentas e guias relacionados',
    relatedTimestamps: 'Criar um link da Twitch com tempo marcado',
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
