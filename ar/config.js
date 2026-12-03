/* Configuração compartilhada da demo (página do celular + painel do slide 7).
   As denúncias trafegam pelo ntfy.sh (serviço público de mensagens, sem cadastro).
   Qualquer pessoa que souber o nome do tópico consegue ler: não coloque dados sensíveis. */
window.PRACA_VIVA_DEMO = {
  server: 'https://ntfy.sh',
  topic: 'pracaviva-t32-a5fc1fe0',
  asset: {
    code: 'PV-0142',
    name: 'Mesa',
    place: 'Praça da Turma',
    detail: 'Última manutenção há 8 meses',
  },
  categories: {
    quebrada: { label: 'Quebrada', icon: 'hammer', tone: 'amber' },
    suja: { label: 'Suja', icon: 'trash-2', tone: 'violet' },
    pichada: { label: 'Pichada', icon: 'spray-can', tone: 'blue' },
    outro: { label: 'Outro problema', icon: 'message-circle', tone: 'gray' },
  },
};

// Permite testar em outro tópico sem mexer no arquivo: ?topic=nome-do-topico
(function () {
  try {
    var t = new URLSearchParams(location.search).get('topic');
    if (t && /^[a-z0-9_-]{6,64}$/i.test(t)) window.PRACA_VIVA_DEMO.topic = t;
  } catch (e) { /* ignora */ }
})();
