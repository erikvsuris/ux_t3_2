/* Qual demonstração está ativa:
     'praca' → praça em 3D (pins de eventos, denúncias, voluntariado e comunidade)
     'ar'    → versão anterior (só a denúncia da mesa)
   Vale para o QR code da plaquinha nova (endereço raiz do site) e para o slide 7 da apresentação.
   Para testar a outra sem mudar este arquivo, acrescente ?demo=ar ou ?demo=praca ao endereço. */
window.PRACA_DEMO_MODE = 'praca';

(function () {
  var mode = window.PRACA_DEMO_MODE;
  try {
    var q = new URLSearchParams(location.search).get('demo');
    if (q) mode = q;
  } catch (e) { /* ignora */ }
  window.PRACA_DEMO_MODE_RESOLVED = mode === 'ar' ? 'ar' : 'praca';
})();
