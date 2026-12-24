/* De onde vem o "Entra no mês" e o que parece contado duas vezes. Nunca apaga sozinho: pergunta. */
const { um, todos, rodar } = require('./db');
const { semAcento } = require('./categorias');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const perto = (a, b) => Math.abs(a - b) <= Math.max(a, b) * 0.01;
const nomeEm = (desc, nome) => { const n = semAcento(nome); return n.length >= 3 && new RegExp(`(^|[^a-z])${n}([^a-z]|$)`).test(semAcento(desc)); };

/* Conta ou renda prevista que este lançamento está pagando: mesmo nome ou mesmo valor, em data próxima */
function prevista(m, l, { abertas, usadas = new Set() } = {}) {
  const jan = l.tipo === 'receita' ? 10 : 6; const xs = (abertas || dom.ocorrencias(m.casal_id, D.somarDias(l.data, -jan), D.somarDias(l.data, jan))).filter((o) => !o.paga && !usadas.has(`${o.conta_id}|${o.data}`) && o.tipo === l.tipo && Math.abs(D.diferenca(o.data, l.data)) <= jan && (l.tipo === 'despesa' || !o.membro_id || o.membro_id === (l.membro_id || m.id)));
  const mesmo = xs.filter((o) => semAcento(o.nome) === semAcento(l.descricao || '')); const valor = xs.filter((o) => perto(o.valor, l.valor) && (l.tipo === 'receita' || nomeEm(l.descricao || '', o.nome.split(' ')[0])));
  const c = mesmo.length ? mesmo : valor; return c.sort((a, b) => Math.abs(D.diferenca(a.data, l.data)) - Math.abs(D.diferenca(b.data, l.data)))[0] || null;
}
/* Extrato: separa o que é transferência entre os dois e liga o que já estava previsto */
function importar(m, itens) {
  const ms = dom.membros(m.casal_id); const usadas = new Set(); const novos = []; let ligados = 0;
  for (const l of itens) { const o = l.parcelas > 1 ? null : prevista(m, l, { usadas }); if (o) { usadas.add(`${o.conta_id}|${o.data}`); dom.pagarConta(m, o.conta_id, { valor: l.valor, competencia: o.data, data: l.data, origem: 'arquivo' }); ligados += 1; } else novos.push(l); }
  if (novos.length) dom.lancar(m, novos, 'arquivo'); return { ligados, novos: novos.length, pessoas: ms.length };
}
const entreOsDois = (casalId, l) => { const ms = dom.membros(casalId); return ms.length > 1 && ms.some((p) => nomeEm(l.descricao || '', p.nome)); };

function lista(casalId, mes) {
  const c = dom.casal(casalId); const de = mes + '-01'; const ate = D.diaDoMes(mes, 31);
  const veio = todos("SELECT l.id, l.descricao nome, l.valor, l.data, l.conta_id, l.membro_id, m.nome pessoa FROM lancamentos l LEFT JOIN membros m ON m.id=l.membro_id WHERE l.casal_id=? AND l.tipo='receita' AND l.data BETWEEN ? AND ? ORDER BY l.data, l.id", casalId, de, ate).map((x) => ({ ...x, situacao: 'entrou' }));
  const nomes = new Map(dom.membros(casalId).map((p) => [p.id, p.nome])); const vem = dom.ocorrencias(casalId, de, ate, 'receita').filter((o) => !o.paga).map((o) => ({ conta_id: o.conta_id, nome: o.nome, valor: o.valor, data: o.data, membro_id: o.membro_id, pessoa: nomes.get(o.membro_id) || 'Dos dois', situacao: 'previsto' }));
  const itens = [...veio, ...vem].sort((a, b) => (a.data < b.data ? -1 : 1)); return { casal: c, itens, total: itens.reduce((s, x) => s + x.valor, 0) };
}
function suspeitas(casalId, mes = D.hoje(dom.casal(casalId).fuso).slice(0, 7)) {
  const { casal, itens } = lista(casalId, mes); const f = (v) => fmt(v, casal.moeda); const r = []; const ditas = new Set();
  const add = (chave, texto, valor, ids) => { if (ids.some((i) => ditas.has(i)) || um('SELECT 1 FROM avisos_enviados WHERE chave=?', `naorepete:${casalId}:${chave}`)) return; ids.forEach((i) => ditas.add(i)); r.push({ chave, texto, valor }); };
  const veio = itens.filter((x) => x.situacao === 'entrou'); const vem = itens.filter((x) => x.situacao === 'previsto'); const soltas = veio.filter((x) => !x.conta_id); const dia = (x) => D.curta(x.data);
  for (const l of soltas) { const o = vem.find((x) => perto(x.valor, l.valor) && (!x.membro_id || x.membro_id === l.membro_id) && !ditas.has(`c${x.conta_id}${x.data}`)); if (o) add(`prevista:${l.id}:${o.conta_id}:${o.data}`, `*${l.nome}* de ${f(l.valor)}, que entrou em ${dia(l)}, parece ser o mesmo dinheiro de *${o.nome}*, previsto para ${dia(o)}.`, l.valor, [`l${l.id}`, `c${o.conta_id}${o.data}`]); }
  veio.forEach((a, i) => veio.slice(i + 1).forEach((b) => { if (a.valor === b.valor && a.valor >= 5000 && Math.abs(D.diferenca(a.data, b.data)) <= 3 && !(a.conta_id && b.conta_id)) { const some = b.conta_id ? a : b; add(`igual:${some.id}`, `Há duas entradas de ${f(a.valor)}: *${a.nome}* (${dia(a)}, ${a.pessoa}) e *${b.nome}* (${dia(b)}, ${b.pessoa}).`, a.valor, [`l${a.id}`, `l${b.id}`]); } }));
  for (const l of soltas) if (entreOsDois(casalId, { descricao: l.nome })) add(`interna:${l.id}`, `*${l.nome}* de ${f(l.valor)}, em ${dia(l)}, parece transferência entre vocês dois. Se for, o dinheiro só mudou de conta.`, l.valor, [`l${l.id}`]);
  const fixas = todos("SELECT k.*, m.nome pessoa FROM contas k LEFT JOIN membros m ON m.id=k.membro_id WHERE k.casal_id=? AND k.ativa=1 AND k.tipo='receita' ORDER BY k.id", casalId).filter((k) => vem.some((x) => x.conta_id === k.id));
  fixas.forEach((a, i) => fixas.slice(i + 1).forEach((b) => { if (a.frequencia === b.frequencia && perto(a.valor, b.valor) && (a.dia === b.dia || semAcento(a.nome) === semAcento(b.nome))) add(`fixa:${b.id}`, `Há duas rendas fixas quase iguais: *${a.nome}* (${f(a.valor)}, dia ${a.dia}, ${a.pessoa || 'dos dois'}) e *${b.nome}* (${f(b.valor)}, dia ${b.dia}, ${b.pessoa || 'dos dois'}).`, b.valor, [`k${a.id}`, `k${b.id}`]); }));
  return r;
}
/* mesma=true: é o mesmo dinheiro, conta uma vez só */
function resolver(m, chave, mesma) {
  const s = suspeitas(m.casal_id).find((x) => x.chave === chave); if (!s) return null;
  if (!mesma) rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', `naorepete:${m.casal_id}:${chave}`);
  else { const [t, id, conta, comp] = chave.split(':'); if (t === 'prevista') rodar('UPDATE lancamentos SET conta_id=?, competencia=? WHERE id=? AND casal_id=?', +conta, comp, +id, m.casal_id); else if (t === 'fixa') rodar('UPDATE contas SET ativa=0 WHERE id=? AND casal_id=?', +id, m.casal_id); else dom.guardarPendencia(m, 'ultimo', { antes: dom.apagarLanc(m, +id), texto: 'Entrada' }); }
  return s;
}
function texto(m, mes) {
  const { casal, itens, total } = lista(m.casal_id, mes); const f = (v) => fmt(v, casal.moeda); if (!itens.length) return 'Nenhuma entrada anotada neste mês. Me diga quanto entra: _salário 4200 todo dia 5_.';
  const l = (x) => `• ${D.curta(x.data)} ${x.nome}, ${f(x.valor)} (${x.pessoa})`; const a = itens.filter((x) => x.situacao === 'entrou'); const b = itens.filter((x) => x.situacao === 'previsto');
  return `💰 *Entra em ${D.nomeMes(mes)}: ${f(total)}*${a.length ? `\n\n*Já entrou:*\n${a.slice(0, 15).map(l).join('\n')}${a.length > 15 ? `\n• e mais ${a.length - 15}, no painel` : ''}` : ''}${b.length ? `\n\n*Previsto:*\n${b.map(l).join('\n')}` : ''}`;
}
const perguntaDe = (s) => `🔎 ${s.texto}\n\n*É o mesmo dinheiro?* Responda *sim* e eu conto uma vez só. Se forem diferentes, responda *não*.`;
function perguntar(m) { const s = suspeitas(m.casal_id)[0]; if (!s) return ''; dom.guardarPendencia(m, 'repetida', { chave: s.chave }); return perguntaDe(s); }
module.exports = { prevista, importar, entreOsDois, lista, suspeitas, resolver, texto, perguntar };
