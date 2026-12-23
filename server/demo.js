/* Casal de exemplo para ver o painel com dados (npm run demo). Nunca roda em produção. */
const { um, rodar } = require('./db'); const D = require('./datas'); const dom = require('./dominio'); const as = require('./assessor');
function semear() {
  if (process.env.NODE_ENV === 'production') return; const ja = um("SELECT id FROM casais WHERE origem='demo'");
  if (!ja) {
    const c = dom.criarCasal({ nome: 'Marina', telefone: '11990000001', origem: 'demo' }); dom.entrarNoCasal(c.convite, '11990000002', 'Paulo'); rodar('UPDATE membros SET etapa=NULL WHERE casal_id=?', c.id);
    const [a, b] = dom.membros(c.id); const hoje = D.hoje(c.fuso); const mes0 = hoje.slice(0, 7); const cat = (k) => ({ chave: k }); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const ini = D.somarMeses(mes0, -5) + '-01';
    const ks = [[a, 'receita', 'Salário Marina', 480000, 5, 'salario'], [b, 'receita', 'Salário Paulo', 620000, 7, 'salario'], [null, 'despesa', 'Aluguel', 210000, 10, 'moradia'], [null, 'despesa', 'Energia', 23400, 15, 'contas_casa'], [null, 'despesa', 'Internet', 11990, 20, 'contas_casa'], [null, 'despesa', 'Escola da Lia', 89000, 8, 'educacao'], [null, 'despesa', 'Consórcio', 78000, 26, 'patrimonio'], [null, 'despesa', 'Netflix', 5990, 27, 'assinaturas'], [null, 'despesa', 'Spotify', 3490, 12, 'assinaturas'], [null, 'despesa', 'Plano de saúde', 68000, 28, 'saude']]
      .map(([m, tipo, nome, valor, dia, k]) => dom.criarConta(m || a, { tipo, nome, valor, dia, categoria: cat(k), membro_id: m ? m.id : null, inicio: ini }));
    for (let i = 5; i >= 0; i--) { const mes = D.somarMeses(mes0, -i); for (const k of ks) { const d = D.diaDoMes(mes, k.dia); if (d <= hoje) { const q = k.membro_id ? dom.membro(k.membro_id) : rnd() > 0.5 ? a : b; rodar("INSERT INTO lancamentos(casal_id,membro_id,tipo,valor,descricao,categoria_id,data,conta_id,competencia,origem,lote) VALUES(?,?,?,?,?,?,?,?,?,'demo',?)", c.id, q.id, k.tipo, k.valor, k.nome, k.categoria_id, d, k.id, d, 'k' + k.id + d); } } }
    const vars = [['Mercado', 'mercado', 6000, 32000, 0.42], ['iFood', 'restaurante', 4200, 11000, 0.3], ['Gasolina', 'transporte', 9000, 20000, 0.2], ['Padaria', 'mercado', 1200, 3200, 0.35], ['Farmácia', 'saude', 2500, 9500, 0.12], ['Uber', 'transporte', 1500, 4200, 0.18], ['Cinema', 'lazer', 5000, 12000, 0.05], ['Roupa da Lia', 'compras', 6000, 18000, 0.05], ['Café', 'restaurante', 900, 2400, 0.22]];
    for (let d = ini; d <= hoje; d = D.somarDias(d, 1)) for (const [n, k, mi, ma, p] of vars) { const quente = k === 'restaurante' && d > D.somarDias(hoje, -7) ? 1.7 : 1; if (rnd() < p * (quente > 1 ? 1.6 : 1)) dom.lancar(rnd() > 0.5 ? a : b, [{ tipo: 'despesa', valor: Math.round(((mi + rnd() * (ma - mi)) * quente) / 10) * 10, descricao: n, categoria: cat(k), data: d }], 'demo'); }
    dom.lancar(a, [{ tipo: 'despesa', valor: 18900, descricao: 'Presente do Paulo', categoria: cat('compras'), data: D.somarDias(hoje, -2), particular: true }], 'demo'); dom.lancar(b, [{ tipo: 'despesa', valor: 24000, descricao: 'Futebol e chuteira', categoria: cat('lazer'), data: D.somarDias(hoje, -5), particular: true }], 'demo');
    dom.lancar(b, [{ tipo: 'despesa', valor: 289000, parcelas: 10, descricao: 'Geladeira', categoria: cat('compras'), data: D.somarMesesData(hoje, -3), forma: 'credito' }], 'demo');
    dom.definirLimite(c.id, cat('restaurante'), 90000); dom.definirLimite(c.id, cat('mercado'), 260000); dom.definirLimite(c.id, cat('lazer'), 40000);
    const g = dom.criarMeta(a, { nome: 'Viagem para Gramado', valor: 600000, prazo: D.diaDoMes(D.somarMeses(mes0, 6), 31) }); const e = dom.criarMeta(a, { nome: 'Entrada do apartamento', valor: 4000000, prazo: D.diaDoMes(D.somarMeses(mes0, 30), 31) }); dom.guardar(a, g.id, 180000); dom.guardar(b, g.id, 75000); dom.guardar(b, e.id, 620000); rodar('UPDATE aportes SET data=?', D.somarMesesData(hoje, -1)); dom.guardar(a, g.id, 30000);
    rodar("INSERT INTO combinados(casal_id,semana,texto,cumprido) VALUES(?,?,?,1)", c.id, D.somarDias(D.segundaDaSemana(hoje), -7), 'Delivery só no sábado');
    (async () => { for (const t of ['mercado 85,40', 'uber 23 e almoço 41', 'quanto podemos gastar?']) await as.responder(dom.membro(a.id), { texto: t }); })();
  }
  const id = ja ? ja.id : um("SELECT id FROM casais WHERE origem='demo'").id; for (const m of dom.membros(id)) console.log(`Entrar como ${m.nome}: ${dom.linkPainel(m)}`);
}
module.exports = { semear };
