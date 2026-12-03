/* Qual demonstração está ativa:
     'objetos' → plaquinhas nos objetos da sala (versão do Erik, pasta ra/)
     'praca'   → praça em 3D (pins de eventos, denúncias, voluntariado e comunidade, pasta praca/)
     'ar'      → primeira versão (só a denúncia da mesa, pasta ar/)
   Vale para o QR code (endereço raiz do site) e para o slide 7 da apresentação.
   Para testar outra sem mudar este arquivo, acrescente ?demo=objetos, ?demo=praca ou ?demo=ar ao endereço. */
window.PRACA_DEMO_MODE = 'objetos';

(function () {
  var mode = window.PRACA_DEMO_MODE;
  try {
    var q = new URLSearchParams(location.search).get('demo');
    if (q) mode = q;
  } catch (e) { /* ignora */ }
  window.PRACA_DEMO_MODE_RESOLVED = (mode === 'ar' || mode === 'praca') ? mode : 'objetos';
})();
