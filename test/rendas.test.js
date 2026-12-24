process.env.DATA_DIR = ':memory:'; process.env.APP_SECRET = 'segredo-de-teste-bem-comprido'; process.env.SILENCIO = '1'; process.env.PUBLIC_URL = 'http://localhost:3000';
const { test } = require('node:test'); const a = require('node:assert/strict');
const D = require('../server/datas'); let agora = '2027-01-14T15:00:00Z'; D.relogio.agora = () => new Date(agora);
const { um, todos, rodar, gravarCfg } = require('../server/db'); const dom = require('../server/dominio'); const as = require('../server/assessor'); const ia = require('../server/ia'); const cambio = require('../server/cambio'); const ag = require('../server/agendador'); const hb = require('../server/habito');
let n = 0; const novo = (etapa = null, nome = 'Gilson') => { n += 1; const c = dom.criarCasal({ nome, telefone: `4199966${String(n).padStart(4, '0')}` }); rodar("UPDATE membros SET etapa=?, ultima_entrada=datetime('now') WHERE casal_id=?", etapa, c.id); return dom.membros(c.id)[0]; };
const diz = (m, texto, mais = {}) => as.responder(dom.membro(m.id), { texto, ...mais }); const contas = (m) => todos('SELECT nome, valor, dia FROM contas WHERE casal_id=? AND ativa=1 ORDER BY id', m.casal_id).map((k) => `${k.nome} ${k.valor / 100} ${k.dia}`); const lanc = (m) => todos('SELECT descricao, valor FROM lancamentos WHERE casal_id=? ORDER BY id', m.casal_id).map((l) => `${l.descricao} ${l.valor / 100}`);
let cotacao = 5.45; let pedidos = 0; cambio.rede.fetch = async (u) => { pedidos += 1; a.match(u, /olinda\.bcb\.gov\.br/); if (!cotacao) return new Response('fora', { status: 503 }); return Response.json({ value: [{ cotacaoCompra: 5.1, dataHoraCotacao: '2027-01-12 13:00:00.0' }, { cotacaoCompra: cotacao, dataHoraCotacao: '2027-01-13 13:04:00.0' }] }); };
const responde = (acoes) => { ia.rede.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ acoes }) } }], usage: {} }); };
const DOLAR = 'ganho 400 dólares por mês, no dia 20. referente a trabalhar com BJJ NorthCharleston como Marketing/automações/Estrategista';

test('o caso do Gilson: salário por foto e renda em dólar somam', async () => {
  gravarCfg('ia_chave', 'k'); const m = novo('renda'); responde([{ tipo: 'criar_conta', nome: 'Salário', valor: 3421.96, dia: 30, frequencia: 'mensal', tipo_conta: 'receita', categoria: 'salario' }]);
  a.match(await diz(m, 'esse é meu salário mensal. recebo sempre dia 30', { tipo: 'imagem', midia: { buffer: Buffer.from('x'), mime: 'image/jpeg' } }), /3\.421,96, todo dia 30[\s\S]*Tem outra renda/);
  const r = await diz(m, DOLAR); a.deepEqual(contas(m), ['Salário 3421.96 30', 'BJJ NorthCharleston 2180 20']); a.match(r, /US\$ 400 = R\$ 2\.180, com o dólar a R\$ 5,45 \(Banco Central, 13\/01\)/); a.match(r, /2 rendas somam \*R\$ 5\.601,96\*/); a.match(r, /Tem mais alguma renda/); a.match(await diz(m, 'não'), /contas fixas/); gravarCfg('ia_chave', '');
});
test('pergunta da IA no começo nunca se perde', async () => {
  gravarCfg('ia_chave', 'k'); const m = novo('contas'); responde([{ tipo: 'perguntar', resposta: 'O aluguel é 1200 ou 1500?' }]); const r = await diz(m, 'olha o aluguel eu acho que ficou uns 1200 ou talvez 1500 depois do reajuste'); a.match(r, /^O aluguel é 1200 ou 1500\?$/);
  responde([{ tipo: 'criar_conta', nome: 'Aluguel', valor: 1500, dia: 10, frequencia: 'mensal', tipo_conta: 'despesa', categoria: 'casa' }]); a.match(await diz(m, 'é 1500 mesmo, todo dia 10'), /Aluguel\*: R\$ 1\.500/); a.deepEqual(contas(m), ['Aluguel 1500 10']); gravarCfg('ia_chave', '');
});
test('na dúvida pergunta se é outra renda ou o novo valor', async () => {
  for (const [resp, fica] of [['1', ['Salário 3000 5', 'Outra renda 2000 20']], ['é outra renda', ['Salário 3000 5', 'Outra renda 2000 20']], ['somar', ['Salário 3000 5', 'Outra renda 2000 20']], ['são duas', ['Salário 3000 5', 'Outra renda 2000 20']], ['2', ['Salário 2000 20']], ['mudou o valor', ['Salário 2000 20']], ['não', ['Salário 3000 5']]]) {
    const m = novo(); await diz(m, 'salário 3000 todo dia 5'); a.match(await diz(m, 'ganho 2000 todo dia 20'), /Você já tem \*Salário\*[\s\S]*1\. \*Outra renda\*/); a.deepEqual(contas(m), ['Salário 3000 5']); await diz(m, resp); a.deepEqual(contas(m), fica, resp);
  }
  const m = novo(); await diz(m, 'salário 3000 todo dia 5'); a.match(await diz(m, 'salário 3000 todo dia 5'), /já estava anotado/); a.match(await diz(m, 'salário 3500 todo dia 5'), /novo valor/); await diz(m, 'mercado 85'); a.deepEqual(contas(m), ['Salário 3000 5']); a.deepEqual(lanc(m), ['Mercado 85']);
});
test('fonte diferente ou "também" soma sem perguntar', async () => {
  const m = novo(); await diz(m, 'salário 3000 todo dia 5'); a.match(await diz(m, 'também ganho 800 todo dia 15 de aluguel'), /somam \*R\$ 3\.800\*/); await diz(m, 'tenho outra renda de 1500 todo dia 10'); a.equal(contas(m).length, 3); a.equal(um("SELECT COUNT(*) n FROM contas WHERE casal_id=? AND tipo='receita'", m.casal_id).n, 3); await diz(m, 'salário agora é 3200'); a.equal(contas(m)[0], 'Salário 3200 5');
  const x = novo('renda'); await diz(x, '3000 dia 5'); a.match(await diz(x, '1200 dia 15'), /Tem mais alguma/); a.deepEqual(contas(x), ['Salário 3000 5', 'Outra renda 1200 15']); a.match(await diz(x, 'aluguel 1500 dia 10'), /dízimo/); a.equal(um("SELECT tipo FROM contas WHERE casal_id=? AND nome='Aluguel'", x.casal_id).tipo, 'despesa');
  const y = novo('renda'); await diz(y, '3000 dia 5'); a.match(await diz(y, 'sim'), /valor, o dia/); a.match(await diz(y, 'só essa mesmo'), /contas fixas/);
});
test('conta fixa com o mesmo nome também pergunta', async () => { const m = novo(); await diz(m, 'aluguel 1500 todo dia 10'); a.match(await diz(m, 'aluguel 900 todo dia 5'), /Outra conta/); await diz(m, '1'); a.deepEqual(contas(m), ['Aluguel 1500 10', 'Aluguel 2 900 5']); });
test('dólar: gasto, cotação dita, sem cotação e atualização diária', async () => {
  const m = novo(); await diz(m, 'gastei 20 dólares no uber'); a.deepEqual(lanc(m), ['Uber 109']); await diz(m, 'recebo 100 dólares a 5,30 todo dia 8 de freela'); a.deepEqual(contas(m), ['Freela 530 8']); a.equal(um('SELECT moeda_orig x FROM contas WHERE casal_id=?', m.casal_id).x, null);
  const g = novo(); await diz(g, DOLAR); a.equal(contas(g)[0], 'BJJ NorthCharleston 2180 20'); cotacao = 6; rodar("DELETE FROM avisos_enviados WHERE chave LIKE 'cambio:%'"); await cambio.atualizar(); a.equal(contas(g)[0], 'BJJ NorthCharleston 2400 20'); a.match(await diz(g, 'bjj agora é 2100'), /2\.100/); cotacao = 7; rodar("DELETE FROM avisos_enviados WHERE chave LIKE 'cambio:%'"); await cambio.atualizar(); a.equal(contas(g)[0], 'BJJ NorthCharleston 2100 20');
  rodar('DELETE FROM cambio'); cotacao = 0; const s = novo('renda'); a.match(await diz(s, DOLAR), /Quanto dão US\$ 400 em reais/); a.match(await diz(s, 'uns 2100 reais'), /BJJ NorthCharleston\*: R\$ 2\.100/); a.equal(contas(s).length, 1); cotacao = 5.45;
});
test('renda do par fica com o par', async () => { const m = novo(); dom.entrarNoCasal(dom.casal(m.casal_id).convite, '41988887777', 'Lia'); await diz(m, 'salário 3000 todo dia 5'); await diz(m, 'minha esposa ganha 2500 todo dia 7'); const k = um("SELECT k.nome, x.nome dono FROM contas k JOIN membros x ON x.id=k.membro_id WHERE k.casal_id=? AND k.valor=250000", m.casal_id); a.equal(k.dono, 'Lia'); });
test('editar pelo WhatsApp', async () => {
  const m = novo(); a.match(await diz(m, 'gastei 100 no mercado'), /era 115/); await diz(m, 'era 115'); a.deepEqual(lanc(m), ['Mercado 115']); await diz(m, 'uber 23'); a.match(await diz(m, 'editar'), /1\. \*Uber\*[\s\S]*2\. \*Mercado\*/); a.match(await diz(m, '2'), /Como é o certo/); await diz(m, '130'); a.deepEqual(lanc(m), ['Mercado 130', 'Uber 23']);
  await diz(m, 'editar mercado'); await diz(m, 'soma 15'); a.deepEqual(lanc(m), ['Mercado 145', 'Uber 23']); await diz(m, 'edita o mercado para 150'); a.deepEqual(lanc(m), ['Mercado 150', 'Uber 23']);
});
test('lembrete de todo dia: hora, uma vez, só quem usa, e "nada hoje"', async () => {
  const m = novo(); const fila = () => todos('SELECT texto FROM fila WHERE membro_id=?', m.id).map((x) => x.texto); agora = '2027-01-14T21:00:00Z'; ag.doCasal(m.casal_id); a.equal(fila().length, 0); agora = '2027-01-14T22:05:00Z'; ag.doCasal(m.casal_id); ag.doCasal(m.casal_id); a.equal(fila().length, 1); a.match(fila()[0], /ainda não tem nada anotado[\s\S]*nada hoje/);
  a.match(await diz(m, 'nada hoje'), /Dia sem gastos/); a.equal(hb.sequencia(m.casal_id), 1); a.match(await diz(m, 'me lembra todo dia às 21h de anotar os gastos'), /às 21h/); a.equal(dom.casal(m.casal_id).avisos.hora_diario, 21); a.match(await diz(m, 'parar lembretes'), /parei/); a.equal(dom.membro(m.id).lembretes, 0);
  agora = '2027-01-16T00:05:00Z'; ag.doCasal(m.casal_id); a.equal(fila().length, 1); await diz(m, 'lembrete diário às 21h'); rodar("UPDATE membros SET ultima_entrada=datetime('now','-5 days') WHERE id=?", m.id); rodar("UPDATE mensagens SET criado=datetime('now','-5 days') WHERE membro_id=?", m.id); ag.doCasal(m.casal_id); a.equal(fila().length, 2); agora = '2027-01-14T15:00:00Z'; /* quem sumiu também recebe */
  const x = novo(); for (const d of ['12', '13']) rodar('INSERT INTO avisos_enviados(chave) VALUES(?)', `semgasto:${x.casal_id}:2027-01-${d}`); a.match(await diz(x, 'só isso'), /3 dias seguidos/); a.match(hb.manha(x), /Bom dia/);
});
test('várias rendas numa frase: nenhuma some', async () => {
  for (const [t, fica] of [['recebo 3000 dia 5 e 1500 dia 20', ['Salário 3000 5', 'Outra renda 1500 20']], ['salário 3000 dia 5 e ganho 400 dólares dia 20 da BJJ', ['Salário 3000 5', 'BJJ 2180 20']], ['salário 3000 dia 5 e 900 toda sexta', ['Salário 3000 5', 'Outra renda 900 5']]]) { rodar('DELETE FROM cambio'); const m = novo('renda'); await diz(m, t); a.deepEqual(contas(m), fica, t); }
  const m = novo('renda'); await diz(m, '3000 dia 5'); await diz(m, 'mais 900 toda sexta'); a.equal(contas(m).length, 2); a.match(await diz(m, 'não, só isso'), /contas fixas/); a.match(await diz(novo('renda'), 'tenho duas rendas'), /uma por vez/);
});
