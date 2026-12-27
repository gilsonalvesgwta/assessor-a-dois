/* Página de venda: nome do produto, cinco aberturas com link próprio e marca de origem no link de compra */
process.env.DATA_DIR = ':memory:'; process.env.APP_SECRET = 'segredo-de-teste-bem-comprido'; process.env.SILENCIO = '1';
const { test } = require('node:test'); const a = require('node:assert/strict'); const { gravarCfg, cfg } = require('../server/db'); const pg = require('../server/paginas'); const { OFERTAS } = require('../server/ofertas');
const abre = (q = '') => { let h = ''; const res = { setHeader() {}, writeHead() {}, end: (b) => { h = String(b || ''); } }; pg.venda(res, 'v', true, new URLSearchParams(q)); return h; }; const h1 = (h) => h.match(/<h1>(.*?)<\/h1>/)[1];
test('cada link abre com a sua dor e nada fica sem preencher', () => {
  a.equal(cfg('produto_nome'), 'Dá e Sobra'); for (const [id, o] of Object.entries(OFERTAS)) { const h = abre(`o=${id}`); a.equal(h1(h), o.titulo); a.ok(h.includes(o.texto) && h.includes(o.fim)); a.doesNotMatch(h, /__[A-Z_]+__/); }
  a.equal(h1(abre()), OFERTAS[1].titulo); a.equal(h1(abre('o=99')), OFERTAS[1].titulo); a.equal(h1(abre('o=__proto__')), OFERTAS[1].titulo); gravarCfg('venda_oferta', '3'); a.equal(h1(abre()), OFERTAS[3].titulo);
  gravarCfg('venda_titulo', 'Meu <título>'); a.equal(h1(abre()), 'Meu &lt;título&gt;'); a.equal(h1(abre('o=2')), OFERTAS[2].titulo); gravarCfg('venda_titulo', '');
});
test('o link de compra leva a origem do anúncio, e o do WhatsApp fica limpo', () => {
  gravarCfg('whatsapp_numero', '41999990000'); a.match(abre('o=2'), /wa\.me\/5541999990000\?text=[^"]*Sobra\."/); a.doesNotMatch(abre('o=2'), /utm_content/);
  gravarCfg('link_checkout', 'https://pay.exemplo.com/abc?x=1'); const h = abre('o=2&utm_source=facebook&fbclid=1&ruim=%22%3E%3Cscript%3E'); a.match(h, /href="https:\/\/pay\.exemplo\.com\/abc\?x=1&amp;utm_source=facebook&amp;fbclid=1&amp;utm_content=oferta-2"/); a.doesNotMatch(h, /ruim|"><script>/);
  gravarCfg('link_checkout', ''); 
});
