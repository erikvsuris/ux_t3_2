/* Configuração compartilhada: App WebAR (ra/) + Painel ao Vivo (src/ Slide 7).
   As ações trafegam em tempo real pelo ntfy.sh (sem backend/cadastro).
   Para testar em um tópico isolado, adicione ?topic=meu-teste na URL. */
window.PRACA_VIVA_RA = {
  server: 'https://ntfy.sh',
  topic: 'pracaviva-t32-objetos-2026',
  liveUrl: 'https://erikvsuris.github.io/ux_t3_2/demo/',
  protocolPrefix: 'PV-2026-',

  /* 4 alvos físicos da sala (índices 0, 1, 2, 3 correspondem à ordem no target.mind) */
  targets: [
    {
      index: 0,
      id: 'mesa-pv0142',
      kind: 'denuncia',
      kindLabel: 'Denúncia',
      colorHex: '#d97706',
      colorThree: 0xf59e0b,
      code: 'PV-0142',
      objectName: 'Mesa da Praça',
      roomHint: 'Mesa da frente',
      pinTitle: 'Mesa PV-0142',
      pinSub: 'Tampo rachado',
      pinBadge: '+4 apoios',
      existingReport: {
        protocol: 'PV-2026-042',
        status: 'Em análise',
        problem: 'Tampo rachado',
        desc: 'O tampo está rachado em uma das pontas e precisa de reparo.',
        upsBase: 4,
      },
      problems: ['Tampo rachado', 'Banco solto', 'Pichada', 'Suja', 'Outro problema'],
      ctaLabel: 'Ver ocorrência ou denunciar',
    },
    {
      index: 1,
      id: 'evento-mutirao',
      kind: 'evento',
      kindLabel: 'Evento',
      colorHex: '#1d63b8',
      colorThree: 0x3b82f6,
      code: 'PV-EV01',
      objectName: 'Ponto de Encontro',
      roomHint: 'Parede ou quadro',
      pinTitle: 'Mutirão de Limpeza',
      pinSub: 'Sábado, 9h às 12h',
      pinBadge: '8 vagas',
      event: {
        title: 'Mutirão de Limpeza',
        category: 'Limpeza',
        when: 'Sábado, 9h às 12h',
        where: 'Entrada principal da praça',
        organizer: 'João Gomes (Morador do bairro)',
        desc: 'Vamos recolher resíduos e cuidar dos canteiros. Materiais e orientação no local.',
        participantsBase: 22,
        participantsMax: 30,
        volunteersBase: 8,
        volunteersMax: 12,
      },
      ctaLabel: 'Ver evento e participar',
    },
    {
      index: 2,
      id: 'vol-canteiros',
      kind: 'voluntariado',
      kindLabel: 'Voluntariado',
      colorHex: '#2e7d32',
      colorThree: 0x22c55e,
      code: 'PV-VOL1',
      objectName: 'Área de Cuidado',
      roomHint: 'Cadeira ou lixeira',
      pinTitle: 'Cuidar dos Canteiros',
      pinSub: 'Tarefa do mutirão',
      pinBadge: 'Faltam 2',
      volunteer: {
        title: 'Cuidar dos canteiros',
        parent: 'Mutirão de Limpeza',
        when: 'Sábado, 9h às 12h',
        desc: 'Regar, recolher resíduos e replantar mudas secas. Luvas e ferramentas no local.',
        filledBase: 2,
        max: 4,
      },
      ctaLabel: 'Quero me voluntariar',
    },
    {
      index: 3,
      id: 'com-conversa',
      kind: 'comunidade',
      kindLabel: 'Comunidade',
      colorHex: '#6d28d9',
      colorThree: 0xa855f7,
      code: 'PV-COM1',
      objectName: 'Mural da Comunidade',
      roomHint: 'Luminária ou porta',
      pinTitle: 'Conversa da Praça',
      pinSub: '3 comentários',
      pinBadge: 'Ativo',
      community: {
        title: 'Conversa da comunidade',
        about: 'Mutirão de Limpeza',
        comments: [
          {
            id: 'c1',
            name: 'Marina Costa',
            ago: 'há 2 horas',
            text: 'Posso levar minha filha? Queremos ajudar a cuidar dos canteiros juntas.',
          },
          {
            id: 'c2',
            name: 'João Gomes',
            role: 'Organizador',
            ago: 'há 1 hora',
            text: 'Claro, Marina! Crianças acompanhadas são bem-vindas. Teremos tarefas leves.',
          },
          {
            id: 'c3',
            name: 'Pedro Lima',
            ago: 'há 40 minutos',
            text: 'Levo sacos reutilizáveis e um carrinho para transportar os materiais!',
          },
        ],
      },
      ctaLabel: 'Abrir conversa',
    },
  ],

  achievements: {
    denuncia: { title: 'Voz do bairro', text: 'Você registrou uma ocorrência no local', points: 20 },
    apoio: { title: 'Olhar atento', text: 'Você confirmou uma ocorrência existente', points: 10 },
    evento: { title: 'Primeiro mutirão', text: 'Você se inscreveu em um evento da praça', points: 30 },
    voluntariado: { title: 'Mãos à terra', text: 'Você assumiu uma tarefa de voluntariado', points: 30 },
    comunidade: { title: 'Vizinho presente', text: 'Você contribuiu na conversa da comunidade', points: 15 },
  },
};

(function () {
  try {
    var t = new URLSearchParams(location.search).get('topic');
    if (t && /^[a-z0-9_-]{4,64}$/i.test(t)) {
      window.PRACA_VIVA_RA.topic = t;
    }
  } catch (e) { /* ignora */ }
})();
