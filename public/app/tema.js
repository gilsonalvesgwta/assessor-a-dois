/* Claro, escuro ou o do aparelho. Roda antes de desenhar a tela para não piscar. */
(function () {
  var m = matchMedia('(prefers-color-scheme: dark)');
  window.lerTema = function () { try { return localStorage.getItem('tema') || 'auto'; } catch (e) { return 'auto'; } };
  window.aplicarTema = function (t) { if (t) { try { localStorage.setItem('tema', t); } catch (e) {} } t = t || lerTema(); var esc = t === 'escuro' || (t === 'auto' && m.matches); document.documentElement.dataset.tema = esc ? 'escuro' : 'claro'; var c = document.querySelector('meta[name=theme-color]'); if (c) c.content = esc ? '#0B101A' : '#F4F5F8'; };
  aplicarTema(); m.addEventListener('change', function () { aplicarTema(); });
})();
