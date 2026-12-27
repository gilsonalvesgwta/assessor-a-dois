/* Quanto o casal tem guardado, na conta e investido. Nunca soma na renda do mês. */
const { um, todos, rodar } = require('./db');
const { semAcento } = require('./categorias');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const INVEST = /\b(invest\w*|aplic\w*|cdb|lci|lca|tesouro|poupanca|fundos?|acoes|renda fixa|caixinhas?|cofrinho|previdencia|reserva|cripto\w*|bitcoin|corretora|guardad\w*)\b/;
function salvar(m, { nome, valor, id = null, tipo = null }) {
  const n = String(nome || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Investimentos'; if (!Number.isInteger(valor) || valor < 0 || valor > 1e12) throw new dom.Erro('Informe o valor.');
  const hoje = D.hoje(dom.casal(m.casal_id).fuso); const t = ['conta', 'investimento'].includes(tipo) ? tipo : INVEST.test(semAcento(n)) ? 'investimento' : 'conta';
  const ja = id ? um('SELECT * FROM saldos WHERE id=? AND casal_id=?', id, m.casal_id) : todos('SELECT * FROM saldos WHERE casal_id=?', m.casal_id).find((x) => semAcento(x.nome) === semAcento(n)); if (id && !ja) throw new dom.Erro('Saldo não encontrado.', 404);
  const x = ja ? ja.id : Number(rodar('INSERT INTO saldos(casal_id,membro_id,nome,tipo,valor,data) VALUES(?,?,?,?,?,?)', m.casal_id, m.id, n, t, valor, hoje).lastInsertRowid); if (ja) rodar('UPDATE saldos SET nome=?, tipo=?, valor=?, data=? WHERE id=?', n, t, valor, hoje, x);
  rodar('INSERT INTO saldos_hist(saldo_id,data,valor) VALUES(?,?,?) ON CONFLICT(saldo_id,data) DO UPDATE SET valor=excluded.valor', x, hoje, valor); return { ...um('SELECT * FROM saldos WHERE id=?', x), antes: ja ? ja.valor : null };
}
function resumo(casalId) {
  const itens = todos('SELECT s.*, m.nome pessoa FROM saldos s LEFT JOIN membros m ON m.id=s.membro_id WHERE s.casal_id=? ORDER BY s.tipo DESC, s.valor DESC', casalId); const soma = (t) => itens.filter((x) => !t || x.tipo === t).reduce((a, x) => a + x.valor, 0);
  const dividas = um('SELECT COALESCE(SUM(saldo),0) t FROM dividas WHERE casal_id=? AND quitada=0', casalId).t; return { itens, investido: soma('investimento'), conta: soma('conta'), total: soma(), dividas, liquido: soma() - dividas };
}
function texto(m) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const r = resumo(c.id); if (!r.itens.length) return 'Ainda não sei quanto vocês têm guardado. Me conte assim: _tenho 15 mil investidos no Nubank_ ou _saldo do Itaú 2300_. Isso não soma na renda do mês.';
  return `🏦 *O que vocês têm: ${f(r.total)}*\n${r.itens.map((x) => `• ${x.nome}: ${f(x.valor)} (em ${D.curta(x.data)})`).join('\n')}${r.dividas ? `\n\nDívidas: ${f(r.dividas)}\nDescontando as dívidas: *${f(r.liquido)}*` : ''}\n\nPara atualizar, me mande o valor novo do mesmo jeito ou uma foto da tela do banco.`;
}
module.exports = { salvar, resumo, texto, INVEST };
