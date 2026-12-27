/* O sininho do painel: funciona sem WhatsApp */
process.env.DATA_DIR = ':memory:'; process.env.APP_SECRET = 'segredo-de-teste-bem-comprido'; process.env.SILENCIO = '1'; process.env.PUBLIC_URL = 'https://adois.teste';
const { test } = require('node:test'); const a = require('node:assert/strict'); const D = require('../server/datas'); const T0 = Date.parse('2027-01-14T15:00:00Z'); let agora = T0; D.relogio.agora = () => new Date(agora);
const { todos, rodar } = require('../server/db'); const dom = require('../server/dominio'); const as = require('../server/assessor'); const sino = require('../server/sino');
let n = 0; const casal = () => { agora = T0; const c = dom.criarCasal({ nome: 'Tiago', telefone: `4199933${String(++n).padStart(4, '0')}` }); const b = dom.entrarNoCasal(c.convite, `4198833${String(n).padStart(4, '0')}`, 'Alessandra'); rodar("UPDATE membros SET etapa=NULL, ultima_entrada='2027-03-01 00:00:00' WHERE casal_id=?", c.id); return [dom.membros(c.id)[0], dom.membro(b.id)]; };
const diz = (m, t) => as.responder(dom.membro(m.id), { texto: t }); const ver = (m) => sino.lista(dom.membro(m.id)); const acha = (m, re) => ver(m).find((x) => re.test(`${x.titulo} ${x.texto}`));

test('o que um anota aparece na hora no sininho do outro, mesmo sem avisos no WhatsApp', async () => {
  const [t, b] = casal(); await diz(b, 'parar avisos'); await diz(b, 'parar novidades'); await diz(t, 'mercado 85, uber 20'); const x = acha(b, /Tiago anotou 2 itens/); a.ok(x); a.match(x.texto, /Mercado, R\$ 85 • Uber, R\$ 20/); a.ok(!acha(t, /anotou/)); a.equal(todos('SELECT 1 FROM novidades').length, 0);
  await diz(t, 'recebi 300 de comissão'); a.match(acha(b, /registrou uma entrada/).texto, /300/); await diz(t, 'tv 1200 em 10x'); a.ok(acha(b, /R\$ 1\.200 em 10x/)); a.equal(ver(b).filter((k) => /10x/.test(k.texto)).length, 1);
});
test('particular não aparece; virar particular, corrigir e desfazer valem', async () => {
  const [t, b] = casal(); await diz(t, 'presente 150 particular'); a.ok(!acha(b, /Tiago/)); await diz(t, 'perfume 200'); a.ok(acha(b, /Perfume/)); await diz(t, 'particular'); a.ok(!acha(b, /Tiago/)); await diz(t, 'mercado 100'); await diz(t, 'era 115'); a.ok(acha(b, /115/)); await diz(t, 'desfazer'); await diz(t, 'uber 40'); await diz(t, 'desfazer'); a.ok(!acha(b, /Uber/));
});
test('lidas zeram o número e só o novo volta a contar; um não mexe no do outro', async () => {
  const [t, b] = casal(); await diz(t, 'mercado 85'); const mb = dom.membro(b.id); a.equal(sino.novas(mb), 2); sino.lidas(mb, Math.max(...ver(b).map((x) => x.id))); a.equal(sino.novas(mb), 0); a.equal(sino.novas(dom.membro(t.id)), 1); await diz(t, 'uber 20'); a.equal(sino.novas(mb), 1);
});
test('conta a vencer, limite e gasto do dia nascem e somem quando deixam de valer', async () => {
  const [t, b] = casal(); a.ok(acha(b, /Falta a renda/)); dom.criarConta(t, { tipo: 'receita', nome: 'Salário', valor: 500000, dia: 5 }); const k = dom.criarConta(t, { tipo: 'despesa', nome: 'Luz', valor: 18000, dia: 14 }); a.ok(!acha(b, /Falta a renda/)); a.ok(acha(b, /Restam/)); a.ok(acha(b, /Luz vence hoje/)); agora += 864e5; a.ok(acha(b, /Luz venceu/)); a.ok(!acha(b, /vence hoje/)); dom.pagarConta(t, k.id || k, {}); a.ok(!acha(b, /Luz venceu/)); a.ok(acha(b, /Tiago pagou uma conta/));
  await diz(t, 'limite de mercado 100'); await diz(t, 'mercado 85'); a.ok(acha(b, /85% do limite/)); await diz(t, 'mercado 50'); a.ok(acha(b, /passou do limite/)); a.ok(!acha(b, /85% do/));
});
test('de noite lembra de anotar, e some depois de anotar; zerar limpa o sininho', async () => {
  const [t, b] = casal(); a.ok(!ver(b).some((x) => x.tipo === 'noite')); agora = Date.parse('2027-01-14T23:10:00Z'); a.ok(ver(b).some((x) => x.tipo === 'noite')); await diz(t, 'pão 9'); a.ok(!ver(b).some((x) => x.tipo === 'noite')); dom.zerar(t.casal_id, false); a.ok(!acha(b, /Tiago/)); a.match(await diz(t, 'o que é o sininho do painel?'), /avisos dentro do painel/);
});
