'use strict';
/* Mede a página para os anúncios do Meta. Nada é carregado nem enviado antes do "Aceitar". */
(function () {
  const b = document.body.dataset; const PIXEL = b.pixel; const FORM = b.formulario === '1'; const OFERTA = b.oferta; const zap = (h) => /\/\/wa\.me\//.test(h || '');
  const ler = (n) => { const m = document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]*)`)); return m ? decodeURIComponent(m[1]) : ''; };
  const gravar = (n, v, dias) => { document.cookie = `${n}=${encodeURIComponent(v)}; Path=/; Max-Age=${dias * 86400}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; };
  const guarda = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } }, del(k) { try { localStorage.removeItem(k); } catch { /* idem */ } } };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join(''));
  const hexa = () => [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('');
  let ligado = false; let visitante = ''; let dados = null; const vistos = new Set();

  function mandar(nome, umaVez = true) {
    if (!ligado || (umaVez && vistos.has(nome))) return; vistos.add(nome); const evento = uid(); const x = { content_name: OFERTA };
    window.fbq(/^(PageView|ViewContent|Lead|Contact)$/.test(nome) ? 'track' : 'trackCustom', nome, nome === 'PageView' ? {} : x, { eventID: evento });
    if (b.servidor === '1') fetch('/api/venda/evento', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome, evento, url: location.href, visitante, dados, oferta: OFERTA }) }).catch(() => {});
  }
  function identificar() { window.fbq('init', PIXEL, { external_id: visitante, ...(dados || {}) }); }
  function ligar() {
    if (ligado || !PIXEL) return; ligado = true; visitante = ler('visita'); if (!/^[a-f0-9]{64}$/.test(visitante)) visitante = hexa(); gravar('visita', visitante, 180); dados = guarda.get('quem');
    // o clique do anúncio fica guardado no formato do Meta, para valer também se a pessoa comprar outro dia
    const clique = new URLSearchParams(location.search).get('fbclid'); if (clique && !ler('_fbc').endsWith('.' + clique)) gravar('_fbc', `fb.1.${Date.now()}.${clique}`, 90); if (!ler('_fbp')) gravar('_fbp', `fb.1.${Date.now()}.${Math.floor(1e9 + Math.random() * 9e9)}`, 90);
    if (!window.fbq) { const f = function () { if (f.callMethod) f.callMethod.apply(f, arguments); else f.queue.push(arguments); }; window.fbq = f; window._fbq = f; f.push = f; f.loaded = true; f.version = '2.0'; f.queue = []; const s = document.createElement('script'); s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js'; document.head.append(s); }
    window.fbq('set', 'autoConfig', false, PIXEL); identificar(); mandar('PageView'); vigiar();
    // visita anterior veio de anúncio: a compra na Greenn também precisa saber
    const c = ler('_fbc').split('.').slice(3).join('.'); if (c) links().forEach((a) => { if (zap(a.href) || !/^https?:/.test(a.href)) return; const u = new URL(a.href); if (u.origin === location.origin || u.searchParams.has('fbclid')) return; u.searchParams.set('fbclid', c); a.href = u.href; });
  }
  const links = () => [...document.querySelectorAll('a[data-compra]')];
  function vigiar() { const p = document.getElementById('plano'); if (!p || !('IntersectionObserver' in window)) return; const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); mandar('ViewContent'); } }, { threshold: 0.35 }); o.observe(p); }

  /* permissão */
  const faixa = document.getElementById('permissao'); const abrir = () => { if (faixa) { faixa.hidden = false; document.body.classList.add('com-permissao'); } }; const fechar = () => { faixa.hidden = true; document.body.classList.remove('com-permissao'); };
  if (faixa) {
    faixa.querySelector('[data-sim]').onclick = () => { gravar('medir', '1', 180); fechar(); ligar(); };
    faixa.querySelector('[data-nao]').onclick = () => { const estava = ligado; gravar('medir', '0', 180); ['_fbp', '_fbc', 'visita'].forEach((n) => { gravar(n, '', 0); document.cookie = `${n}=; Path=/; Max-Age=0; Domain=.${location.hostname.split('.').slice(-3).join('.')}`; }); guarda.del('quem'); fechar(); if (estava) location.reload(); };
    document.querySelectorAll('[data-cookies]').forEach((x) => { x.onclick = abrir; }); const s = ler('medir'); if (s === '1') ligar(); else if (s !== '0') abrir();
  }

  /* compra */
  const janela = document.getElementById('antes'); let destino = '';
  links().forEach((a) => a.addEventListener('click', (e) => {
    if (zap(a.href)) return mandar('Contact'); mandar('CliqueComprar'); if (!FORM || !janela || !janela.showModal || !/^https?:/.test(a.href)) return;
    e.preventDefault(); destino = a.href; janela.showModal();
  }));
  if (janela) {
    janela.querySelector('[data-fechar]').onclick = () => janela.close(); const f = janela.querySelector('form');
    f.onsubmit = async (e) => {
      e.preventDefault(); const er = f.querySelector('.erro'); const bt = f.querySelector('button.bt'); er.textContent = ''; bt.disabled = true;
      try {
        const r = await fetch('/api/venda/contato', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: f.nome.value, email: f.email.value, telefone: f.telefone.value }) }); const j = await r.json().catch(() => ({}));
        if (r.status === 422) { er.textContent = j.erro; bt.disabled = false; return; }
        if (j.dados && ligado) { dados = j.dados; guarda.set('quem', dados); identificar(); mandar('Lead'); await new Promise((ok) => setTimeout(ok, 400)); }
      } catch { /* a compra nunca espera por nós */ }
      bt.disabled = false; location.href = destino;
    };
  }
})();
