'use strict';
(function () {
  const c = document.getElementById('carta'); if (c) {
    const ps = JSON.parse(c.dataset.cartas); let i = Math.floor(Math.random() * ps.length); const q = c.querySelector('q'); const l2 = c.querySelector('.lado2'); q.textContent = ps[i];
    const virar = (v) => { c.classList.toggle('virada', v); l2.setAttribute('aria-hidden', String(!v)); c.setAttribute('aria-label', v ? ps[i] : 'Virar a carta'); };
    c.addEventListener('click', () => virar(!c.classList.contains('virada')));
    document.getElementById('outra').addEventListener('click', () => { const estava = c.classList.contains('virada'); i = (i + 1) % ps.length; virar(false); setTimeout(() => { q.textContent = ps[i]; virar(true); }, estava ? 420 : 0); });
  }
  const f = document.getElementById('fixa'); const h = document.querySelector('.heroi .acoes'); const p = document.getElementById('plano');
  if (f && h && 'IntersectionObserver' in window) { const vis = new Map(); const o = new IntersectionObserver((es) => { es.forEach((e) => vis.set(e.target, e.isIntersecting)); f.hidden = [...vis.values()].some(Boolean); }); o.observe(h); if (p) o.observe(p); }
})();
