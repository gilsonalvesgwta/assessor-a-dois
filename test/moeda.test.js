/* A moeda dita pela pessoa nunca se perde: converte, acompanha a conversa e, na dúvida, pergunta */
process.env.DATA_DIR = ':memory:'; process.env.APP_SECRET = 'segredo-de-teste-bem-comprido'; process.env.SILENCIO = '1'; process.env.PUBLIC_URL = 'https://adois.teste';
const { test } = require('node:test'); const a = require('node:assert/strict'); const D = require('../server/datas'); let agora = '2026-12-27T18:00:00Z'; D.relogio.agora = () => new Date(agora);
const { um, todos, rodar, gravarCfg } = require('../server/db'); const dom = require('../server/dominio'); const as = require('../server/assessor'); const ia = require('../server/ia'); const cambio = require('../server/cambio'); const rep = require('../server/reparos');
const banco = async () => Response.json({ value: [{ cotacaoCompra: 5.4, dataHoraCotacao: '2026-12-24 13:00:00.0' }] }); cambio.rede.fetch = banco;
let n = 0; const novo = (nome = 'Bia') => { const c = dom.criarCasal({ nome, telefone: `4199944${String(++n).padStart(4, '0')}` }); rodar('UPDATE membros SET etapa=NULL WHERE casal_id=?', c.id); return dom.membros(c.id)[0]; };
const diz = (m, texto) => as.responder(dom.membro(m.id), { texto });
const ls = (m) => todos('SELECT descricao d, valor v, moeda_orig o, valor_orig q FROM lancamentos WHERE casal_id=? ORDER BY id', m.casal_id).map((x) => `${x.d} ${x.v}${x.o ? ` ${x.o} ${x.q}` : ''}`);
let pedidos = []; const comIA = async (acoes, f) => { gravarCfg('ia_chave', 'k'); pedidos = []; ia.rede.fetch = async (u, o) => { pedidos.push(o.body); return Response.json({ choices: [{ message: { content: JSON.stringify({ acoes }) } }], usage: {} }); }; try { return await f(); } finally { gravarCfg('ia_chave', ''); } };
const item = (o) => ({ tipo: 'despesa', valor: 10, descricao: 'X', categoria: 'outros', data: '2026-12-27', forma: null, parcelas: 1, particular: false, moeda_original: null, valor_original: null, cotacao: null, ...o });
const A1 = 'Acabei de gastar 43.01 centavos de dólar no mercado, comprando coisas, água, que então uma parte disso é pra mantimento, a outra parte é pra um churrasco que a gente tá indo agora à tarde, comprei suco e etc.';
const A2 = 'Não tem o valor exato, mas pode considerar tudo como mercado, assim fica mais fácil, tá bom? Põe tudo como mercado, porque eu comprei poucas coisas. Comprei um suco e dois refrigerantes apenas, e todo o restante foi para mantimento, então eu acredito que uns 15 dólares no máximo foram gastos para esse churrasco que a gente vai ir, sabe? Então pode considerar tudo como mercado nesse caso.';

test('os dois áudios do Rhus: um gasto só, em dólar', async () => {
  const m = novo('Rhus'); const r = await comIA([{ tipo: 'perguntar', resposta: 'Quanto dos R$ 232,25 foi para mantimentos e quanto foi para o churrasco?' }], () => diz(m, A1)); a.match(r, /US\$ 43,01/); a.deepEqual(ls(m), []); a.match(pedidos[0], /US\$ 43,01 = 232\.25 reais/);
  const s = await comIA([{ tipo: 'lancar', lancamentos: [item({ descricao: 'Mercado', valor: 232.25, categoria: 'mercado' })] }], () => diz(m, A2)); a.deepEqual(ls(m), ['Mercado 23225 USD 4301']); a.match(s, /US\$ 43,01 = R\$ 232,25/); a.match(pedidos[0], /US\$ 43,01 = 232\.25 reais/);
});
test('todo jeito de falar dólar vira dólar', async () => {
  for (const [t, q] of [['gastei 43.01 centavos de dólar no mercado', 4301], ['gastei 43 dólares e 1 centavo no mercado', 4301], ['gastei 43 dólares e 50 no mercado', 4350], ['gastei quarenta e três dólares e um centavo no mercado', 4301], ['gastei 50 centavos de dólar no mercado', 50], ['gastei 43,01 no mercado, em dólar', 4301], ['mercado 43,01 dólares', 4301], ['mercado US$ 43,01', 4301]]) { const m = novo(); await diz(m, t); a.deepEqual(ls(m), [`Mercado ${Math.round(q * 5.4)} USD ${q}`], t); }
  const m = novo(); await diz(m, 'mercado 43,01'); a.deepEqual(ls(m), ['Mercado 4301']);
});
test('dois gastos em dólar são dois gastos', async () => { const m = novo(); await diz(m, 'mercado 43,01 dólares e churrasco 15 dólares'); a.deepEqual(ls(m).map((x) => x.split(' USD ')[1]), ['4301', '1500']); });
test('na dúvida, pergunta a moeda antes de anotar', async () => {
  let m = novo(); a.match(await diz(m, 'gastei $43.01 no mercado'), /43,01\* é em \*dólar\* ou em \*real\*/); a.deepEqual(ls(m), []); await diz(m, 'dólar'); a.deepEqual(ls(m), ['Mercado 23225 USD 4301']);
  m = novo(); await diz(m, 'gastei $43.01 no mercado'); await diz(m, 'real'); a.deepEqual(ls(m), ['Mercado 4301']);
  m = novo(); a.match(await diz(m, 'mercado 30 dólares e padaria 12'), /12\* é em/); a.deepEqual(ls(m), []); await diz(m, 'em dólar'); a.equal(ls(m).length, 2); a.ok(ls(m).every((x) => /USD/.test(x)));
  m = novo(); await diz(m, 'gastei $43.01 no mercado'); await diz(m, 'cancela'); a.deepEqual(ls(m), []);
});
test('"era em dólar" corrige, desfazer volta e o contrário também vale', async () => {
  const m = novo(); await diz(m, 'mercado 43,01'); a.match(await diz(m, 'era em dólar'), /US\$ 43,01, e não R\$ 43,01/); a.deepEqual(ls(m), ['Mercado 23225 USD 4301']); await diz(m, 'desfazer'); a.deepEqual(ls(m), ['Mercado 4301']);
  await diz(m, 'o mercado foi em dólar'); a.deepEqual(ls(m), ['Mercado 23225 USD 4301']); await diz(m, 'não é dólar, é real'); a.deepEqual(ls(m), ['Mercado 4301']);
});
test('"eu disse dólar", "tá errado" e "tudo em dólar"', async () => {
  for (const t of ['eu disse dólar', 'eu falei que era em dólar', 'tá errado, é em dólar e não em real', 'foi dólar']) { const m = novo(); await diz(m, 'mercado 43,01'); await diz(m, t); a.deepEqual(ls(m), ['Mercado 23225 USD 4301'], t); }
  for (const t of ['tudo em dólar', 'os dois são em dólar']) { const m = novo(); await diz(m, 'mercado 43,01'); await diz(m, 'churrasco 15'); a.match(await diz(m, t), /tudo em dólar/); a.deepEqual(ls(m), ['Mercado 23225 USD 4301', 'Churrasco 8100 USD 1500'], t); await diz(m, 'desfazer'); a.deepEqual(ls(m), ['Mercado 4301', 'Churrasco 1500']); }
});
test('conserto do dia 27: uma vez só, com aviso, e só se achar o registro', async () => {
  rodar("DELETE FROM lancamentos WHERE valor=4301"); rodar("DELETE FROM lancamentos WHERE casal_id IN (SELECT casal_id FROM membros WHERE nome='Rhus')"); const m = novo('Rhus Moreira'); const outro = novo('Bia'); for (const x of [m, outro]) dom.lancar(x, [{ tipo: 'despesa', valor: 4301, descricao: 'Mercado', data: '2026-12-27' }]);
  const env = []; const vai = () => rep.dolar((p, t) => env.push([p.id, t])); rodar('DELETE FROM cambio'); cambio.rede.fetch = async () => { throw new Error('fora'); }; a.equal(await vai(), false); a.deepEqual(ls(m), ['Mercado 4301']); a.equal(env.length, 0);
  cambio.rede.fetch = banco; rodar("DELETE FROM avisos_enviados WHERE chave LIKE 'reparo:%:tentei'"); agora = '2026-12-28T04:00:00Z'; a.equal(await vai(), false); agora = '2026-12-27T19:00:00Z'; a.equal(await vai(), true); a.equal(await vai(), false);
  a.deepEqual(ls(m), ['Mercado 23225 USD 4301']); a.deepEqual(ls(outro), ['Mercado 4301']); a.equal(env.length, 1); a.equal(env[0][0], m.id); a.match(env[0][1], /Oi, Rhus![\s\S]*US\$ 43,01 = \*R\$ 232,25\*/);
  await diz(m, 'churrasco 15 dólares'); a.deepEqual(ls(m), ['Mercado 23225 USD 4301', 'Churrasco 8100 USD 1500']); await diz(m, 'corrige mercado para 240'); a.equal(ls(m)[0].split(' ')[1], '24000');
  rodar("DELETE FROM avisos_enviados WHERE chave LIKE 'reparo:%'"); a.equal(await vai(), false); a.equal(env.length, 1); a.ok(um("SELECT 1 FROM avisos_enviados WHERE chave='reparo:dolar-2712'"));
});
