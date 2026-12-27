/* Um anota, o outro fica sabendo */
process.env.DATA_DIR = ':memory:'; process.env.APP_SECRET = 'segredo-de-teste-bem-comprido'; process.env.SILENCIO = '1'; process.env.PUBLIC_URL = 'https://adois.teste';
const { test } = require('node:test'); const a = require('node:assert/strict'); const D = require('../server/datas'); const T0 = Date.parse('2027-01-14T15:00:00Z'); let agora = T0; D.relogio.agora = () => new Date(agora);
const { todos, rodar } = require('../server/db'); const dom = require('../server/dominio'); const as = require('../server/assessor'); const nov = require('../server/novidades');
let n = 0; const casal = () => { agora = T0; const c = dom.criarCasal({ nome: 'Tiago', telefone: `4199922${String(++n).padStart(4, '0')}` }); const b = dom.entrarNoCasal(c.convite, `4198822${String(n).padStart(4, '0')}`, 'Alessandra'); rodar("UPDATE membros SET etapa=NULL, ultima_entrada='2027-03-01 00:00:00' WHERE casal_id=?", c.id); return [dom.membros(c.id)[0], dom.membro(b.id)]; };
const diz = (m, t) => as.responder(dom.membro(m.id), { texto: t }); const min = (x) => { agora += x * 60000; }; const roda = () => { const r = []; nov.rodada((m, t) => r.push([m.nome, t])); return r; };

test('entrada e gasto chegam ao outro, juntos, depois de 3 minutos', async () => {
  const [t] = casal(); const r = await diz(t, 'recebi 300 de comissão'); a.match(r, /Alessandra recebe um aviso/); a.equal(roda().length, 0); min(2); a.doesNotMatch(await diz(t, 'mercado 85'), /recebe um aviso/); min(2); a.equal(roda().length, 0); min(2); const x = roda(); a.equal(x.length, 1); a.equal(x[0][0], 'Alessandra'); a.match(x[0][1], /Tiago/); a.match(x[0][1], /Comissão: \*R\$ 300\*/); a.match(x[0][1], /Mercado: \*R\$ 85\*/); a.match(x[0][1], /parar novidades/); a.equal(roda().length, 0);
  await diz(t, 'uber 20'); min(5); a.equal(roda().length, 0); min(15); const y = roda(); a.equal(y.length, 1); a.match(y[0][1], /Uber: \*R\$ 20\*/); a.doesNotMatch(y[0][1], /parar novidades/);
});
test('particular nunca avisa; correção e desfazer valem antes de sair', async () => {
  const [t] = casal(); await diz(t, 'presente 150 particular'); min(5); a.equal(roda().length, 0); await diz(t, 'perfume 200'); await diz(t, 'particular'); min(5); a.equal(roda().length, 0); await diz(t, 'mercado 100'); await diz(t, 'era 115'); min(5); a.match(roda()[0][1], /115/); min(30); await diz(t, 'uber 40'); await diz(t, 'desfazer'); min(5); a.equal(roda().length, 0);
});
test('cada um escolhe: parar, uma vez por dia, voltar; parar avisos também vale', async () => {
  const [t, b] = casal(); a.match(await diz(b, 'parar novidades'), /não aviso mais/); await diz(t, 'mercado 85'); min(5); a.equal(roda().length, 0); await diz(b, 'novidades uma vez por dia'); await diz(t, 'uber 20'); min(5); a.equal(roda().length, 0); agora = Date.parse('2027-01-14T23:10:00Z'); a.match(roda()[0][1], /Uber/); await diz(t, 'pão 9'); min(10); a.equal(roda().length, 0);
  agora = T0; rodar('DELETE FROM novidades'); await diz(b, 'me avisa quando ele anotar'); a.equal(dom.membro(b.id).novidades, 1); await diz(b, 'parar avisos'); await diz(t, 'pizza 60'); min(5); a.equal(roda().length, 0);
});
test('de madrugada espera a manhã; calado há dias não recebe', async () => {
  const [t, b] = casal(); agora = Date.parse('2027-01-15T02:30:00Z'); await diz(t, 'lanche 30'); min(5); a.equal(roda().length, 0); agora = Date.parse('2027-01-15T11:05:00Z'); a.match(roda()[0][1], /ontem/); rodar("UPDATE membros SET criado='2027-01-01 00:00:00', ultima_entrada='2027-01-02 00:00:00' WHERE id=?", b.id); min(60); await diz(t, 'café 8'); min(5); a.equal(roda().length, 0); a.equal(todos('SELECT 1 FROM novidades').length, 0);
});
test('parcelado mostra o total; extrato resume; dia cheio não vira enxurrada', async () => {
  const [t] = casal(); await diz(t, 'tv 1200 em 10x'); min(5); a.match(roda()[0][1], /R\$ 1\.200\* em 10x/); min(20); dom.lancar(t, Array.from({ length: 25 }, (_, i) => ({ tipo: 'despesa', valor: 1000 + i, descricao: `Loja ${i}`, data: '2027-01-10' })), 'arquivo'); min(5); a.match(roda()[0][1], /25[\s\S]*mais 19/);
  let q = 0; for (let i = 0; i < 40; i++) { await diz(t, `café ${i + 5}`); min(5); q += roda().length; } a.ok(q >= 4 && q <= 7, String(q));
});
test('pergunta sobre o aviso tem resposta', async () => {
  const [t] = casal(); for (const q of ['você avisa minha esposa quando eu anoto?', 'a Alessandra recebe aviso do que eu gasto?', 'minha esposa fica sabendo quando eu anoto?']) a.match(await diz(t, q), /particular[\s\S]*parar novidades/, q); a.match(await diz(t, 'me avisa quando ela gastar'), /Alessandra/);
});
