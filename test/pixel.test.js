/* Pixel do Meta: só com permissão, dados sempre codificados, compra fica com a Greenn, painel nunca medido */
process.env.DATA_DIR = ':memory:'; process.env.APP_SECRET = 'segredo-de-teste-bem-comprido'; process.env.SILENCIO = '1'; process.env.PUBLIC_URL = 'https://adois.teste';
const { test, before, after } = require('node:test'); const a = require('node:assert/strict'); const c = require('crypto'); const { gravarCfg, um, cfg } = require('../server/db'); const px = require('../server/pixel'); const { server } = require('../server/index');
const sha = (x) => c.createHash('sha256').update(x).digest('hex'); let B; let idas = []; px.rede.fetch = async (u, o) => { idas.push({ u, o, b: JSON.parse(o.body) }); return Response.json({ events_received: 1 }); };
before(async () => { await new Promise((ok) => server.listen(0, ok)); B = `http://localhost:${server.address().port}`; }); after(() => server.close());
const post = (p, b, ck = '') => fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ck, 'User-Agent': 'Navegador X', 'X-Forwarded-For': '200.1.2.3' }, body: JSON.stringify(b) });
const ev = (o = {}) => ({ nome: 'PageView', evento: 'abcd1234-ef', url: 'https://adois.teste/conhecer?o=2&utm_source=meta&email=x@y.com', visitante: 'a'.repeat(64), oferta: 'oferta-2', ...o });
test('sem pixel cadastrado, a página não muda e não fala com o Meta', async () => {
  gravarCfg('pagina_venda', '1'); gravarCfg('link_checkout', 'https://pay.exemplo.com/abc'); const r = await fetch(B + '/conhecer'); const h = await r.text(); a.doesNotMatch(h, /medir\.js|permissao|data-pixel/); a.doesNotMatch(r.headers.get('content-security-policy'), /facebook/);
});
test('com pixel, a página pede permissão; painel e administração seguem sem o Meta', async () => {
  gravarCfg('pixel_id', '1234567890'); gravarCfg('pixel_token', 'tok-secreto'); gravarCfg('pixel_dominio', 'abc123def456ghi'); const r = await fetch(B + '/conhecer?o=2'); const h = await r.text(); a.match(h, /data-pixel="1234567890" data-servidor="1" data-formulario="0" data-oferta="oferta-2"/); a.match(h, /id="permissao"/); a.match(h, /facebook-domain-verification" content="abc123def456ghi"/); a.doesNotMatch(h, /tok-secreto|__[A-Z_]+__|id="antes"/); a.match(r.headers.get('content-security-policy'), /connect\.facebook\.net/);
  for (const p of ['/', '/admin', '/api/admin/config']) { const x = await fetch(B + p); a.doesNotMatch(x.headers.get('content-security-policy'), /facebook/); a.doesNotMatch(await x.text(), /medir\.js|1234567890/); }
});
test('dados pessoais saem normalizados e codificados', () => {
  const d = px.identidade({ nome: ' João  da Silva ', email: ' Joao@Gmail.com ', telefone: '(41) 99999-0000' }); a.deepEqual(d, { em: sha('joao@gmail.com'), ph: sha('5541999990000'), country: sha('br'), fn: sha('joão'), ln: sha('silva') }); a.deepEqual(px.identidade({ email: 'ruim', telefone: '1' }), {});
});
test('o servidor só envia com permissão e nunca repassa dado aberto', async () => {
  idas = []; a.deepEqual(await (await post('/api/venda/evento', ev())).json(), { ok: false }); a.deepEqual(await (await post('/api/venda/evento', ev(), 'medir=0')).json(), { ok: false }); a.equal(idas.length, 0);
  await post('/api/venda/evento', ev({ dados: { em: sha('x'), ph: '5541999990000', cpf: '1' } }), 'medir=1; _fbp=fb.1.1700000000000.123; _fbc=fb.1.1700000000000.AbC-dE'); await new Promise((ok) => setTimeout(ok, 30)); a.equal(idas.length, 1); const e = idas[0].b.data[0];
  a.match(idas[0].u, /graph\.facebook\.com\/v\d+\.0\/1234567890\/events$/); a.equal(idas[0].o.headers.Authorization, 'Bearer tok-secreto'); a.equal(e.event_id, 'abcd1234-ef'); a.equal(e.event_source_url, 'https://adois.teste/conhecer?o=2&utm_source=meta'); a.deepEqual(e.user_data, { em: [sha('x')], external_id: ['a'.repeat(64)], client_ip_address: '200.1.2.3', client_user_agent: 'Navegador X', fbp: 'fb.1.1700000000000.123', fbc: 'fb.1.1700000000000.AbC-dE' }); a.equal(idas[0].b.test_event_code, undefined); a.doesNotMatch(idas[0].o.body, /5541999990000|x@y\.com|cpf/);
  a.equal((await post('/api/venda/evento', ev({ nome: 'Purchase' }), 'medir=1')).status, 422); a.equal(idas.length, 1);
});
test('formulário antes da compra guarda o contato e respeita a recusa', async () => {
  const b = { nome: 'Ana Souza', email: 'Ana@x.com', telefone: '41 98888-7777' }; a.equal((await post('/api/venda/contato', b)).status, 404); gravarCfg('pixel_formulario', '1'); a.match(await (await fetch(B + '/conhecer')).text(), /id="antes"/);
  a.equal((await post('/api/venda/contato', { ...b, telefone: '12' })).status, 422); a.equal((await (await post('/api/venda/contato', b, 'medir=0')).json()).dados, null); a.equal((await (await post('/api/venda/contato', b, 'medir=1')).json()).dados.em, sha('ana@x.com'));
  const l = um("SELECT * FROM leads WHERE telefone='5541988887777'"); a.equal(l.email, 'ana@x.com'); a.equal(l.situacao, 'compra'); a.equal(l.historico, '[]'); gravarCfg('link_checkout', ''); gravarCfg('whatsapp_numero', '41999990000'); a.doesNotMatch(await (await fetch(B + '/conhecer')).text(), /id="antes"/);
});
test('teste do Meta exige o código de teste e a chave fica cifrada', async () => {
  await a.rejects(px.testar(), /código de teste/); gravarCfg('pixel_teste', 'TEST123'); idas = []; a.equal((await px.testar()).recebidos, 1); a.equal(idas[0].b.test_event_code, 'TEST123'); a.match(um("SELECT valor FROM config WHERE chave='pixel_token'").valor, /^v1:/); a.equal(cfg('pixel_token'), 'tok-secreto');
});
