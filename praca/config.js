/* Praça Viva em Campo — conteúdo da demo da praça em 3D.
   Os textos podem ser editados à vontade. As ações (denúncias, apoios, inscrições...)
   trafegam pelo ntfy.sh, um serviço público sem cadastro: quem souber o nome do tópico
   consegue ler, então não coloque dados pessoais aqui. */
window.PRACA_3D = {
  server: 'https://ntfy.sh',
  topic: 'pracaviva-t32-3d-30276fa2',
  place: 'Praça da Turma',
  protocolPrefix: 'PV-2026-',

  // Tipos de objeto da praça: nome, categoria (a mesma das denúncias do T2) e problemas sugeridos.
  types: {
    poste: { label: 'Poste de luz', categoria: 'Iluminação', problems: ['Lâmpada apagada', 'Lâmpada piscando', 'Poste danificado', 'Fiação exposta'], example: 'Ex.: a lâmpada não acende à noite' },
    banco: { label: 'Banco', categoria: 'Manutenção', problems: ['Quebrado', 'Assento solto', 'Pichado', 'Sujo'], example: 'Ex.: o assento está solto de um lado' },
    lixeira: { label: 'Lixeira', categoria: 'Limpeza', problems: ['Cheia', 'Quebrada', 'Lixo em volta', 'Sem saco'], example: 'Ex.: está transbordando desde ontem' },
    vaso: { label: 'Vaso', categoria: 'Manutenção', problems: ['Quebrado', 'Planta morta', 'Lixo dentro', 'Pichado'], example: 'Ex.: o vaso rachou e a terra caiu' },
    mesa: { label: 'Mesa', categoria: 'Manutenção', problems: ['Tampo rachado', 'Banco solto', 'Pichada', 'Suja'], example: 'Ex.: o tampo está rachado na ponta' },
    brinquedo: { label: 'Brinquedo', categoria: 'Segurança', problems: ['Quebrado', 'Peça solta', 'Ponta exposta', 'Piso danificado'], example: 'Ex.: a corrente do balanço está solta' },
    chafariz: { label: 'Chafariz', categoria: 'Manutenção', problems: ['Sem água', 'Água suja', 'Vazamento', 'Lixo na água'], example: 'Ex.: está sem água há dias' },
    canteiro: { label: 'Canteiro', categoria: 'Limpeza', problems: ['Plantas secas', 'Lixo', 'Pisoteado', 'Sem irrigação'], example: 'Ex.: as mudas secaram' },
    deque: { label: 'Deque do lago', categoria: 'Segurança', problems: ['Tábua solta', 'Tábua quebrada', 'Prego exposto', 'Sujo'], example: 'Ex.: uma tábua está solta na ponta' },
  },
  brinquedos: { escorregador: 'Escorregador', balanco: 'Balanço', giragira: 'Gira-gira', gangorra: 'Gangorra' },

  // Pins que já aparecem na praça (os 4 tipos do slide 5).
  evento: {
    id: 'evento-mutirao',
    obj: 'chafariz',
    label: 'Mutirão de Limpeza',
    categoria: 'Limpeza',
    when: 'Sábado · 9h às 12h',
    where: 'Chafariz da Praça da Turma',
    desc: 'Vamos recolher resíduos e cuidar dos canteiros. Materiais e orientação no local. Todos são bem-vindos!',
    organizer: 'João Gomes',
    organizerRole: 'Morador do bairro',
    participants: { base: 22, max: 30 },
    volunteers: { base: 8, max: 12, min: 6 },
  },
  voluntariado: {
    id: 'vol-canteiros',
    obj: 'canteiro-3',
    label: 'Cuidar dos canteiros',
    parent: 'Tarefa do Mutirão de Limpeza',
    when: 'Sábado · 9h às 12h',
    desc: 'Regar, tirar o lixo e replantar as mudas que secaram. Luvas e ferramentas no local.',
    slots: { base: 2, max: 4 },
  },
  comunidade: {
    id: 'com-conversa',
    obj: 'deque',
    label: 'Conversa da comunidade',
    about: 'Mutirão de Limpeza',
    comments: [
      { id: 'c1', name: 'Marina Costa', ago: 'há 2 horas', text: 'Posso levar minha filha? Queremos ajudar a cuidar dos canteiros juntas.', likes: 5, util: 3 },
      { id: 'c2', name: 'João Gomes', role: 'Organizador', ago: 'há 1 hora', text: 'Claro, Marina! Crianças acompanhadas são bem-vindas. Teremos tarefas leves e luvas disponíveis.', likes: 8, util: 6 },
      { id: 'c3', name: 'Pedro Lima', ago: 'há 40 minutos', text: 'Levo sacos reutilizáveis e um carrinho para transportar os materiais. Contem comigo!', likes: 4, util: 4 },
    ],
  },
  // Denúncias que já existiam antes da apresentação.
  denuncias: [
    { obj: 'poste-1', problem: 'Lâmpada apagada', status: 'Em análise', ago: 'há 3 dias', protocol: 'PV-2026-042',
      desc: 'A luminária perto da entrada está apagada. O caminho fica escuro no fim da tarde.', ups: 12, helpers: 1 },
    { obj: 'mesa-pv0142', problem: 'Tampo rachado', status: 'Recebida', ago: 'ontem', protocol: 'PV-2026-057',
      desc: 'O tampo da mesa está rachado e solto em uma das pontas.', ups: 4, helpers: 0 },
  ],

  // Conquistas do perfil (T2): aparecem uma vez por celular.
  achievements: {
    voz: { title: 'Voz do bairro', text: 'Você registrou sua primeira denúncia', points: 20 },
    mutirao: { title: 'Primeiro mutirão', text: 'Você entrou numa ação coletiva', points: 30 },
    maos: { title: 'Mãos à terra', text: 'Você vai cuidar dos canteiros', points: 30 },
  },
};

// Testar em outro tópico sem mexer no arquivo: ?topic=nome-do-topico
(function () {
  try {
    var t = new URLSearchParams(location.search).get('topic');
    if (t && /^[a-z0-9_-]{6,64}$/i.test(t)) window.PRACA_3D.topic = t;
  } catch (e) { /* ignora */ }
})();
