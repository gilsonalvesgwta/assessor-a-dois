/* De onde vem o "Entra no mês" e o que parece contado duas vezes. Nunca apaga sozinho: pergunta. */
const { um, todos, rodar } = require('./db');
const { semAcento } = require('./categorias');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const perto = (a, b, p = 0.01) => Math.abs(a - b) <= Math.max(a, b) * p;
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
  const veio = todos("SELECT l.id, l.descricao nome, l.valor, l.data, l.conta_id, l.membro_id, m.nome pessoa FROM lancamentos l LEFT JOIN membros m ON m.id=l.membro_id WHERE l.casal_id=? AND l.tipo='receita' AND l.fora=0 AND l.data BETWEEN ? AND ? ORDER BY l.data, l.id", casalId, de, ate).map((x) => ({ ...x, situacao: 'entrou' }));
  const nomes = new Map(dom.membros(casalId).map((p) => [p.id, p.nome])); const vem = dom.ocorrencias(casalId, de, ate, 'receita').filter((o) => !o.paga).map((o) => ({ conta_id: o.conta_id, nome: o.nome, valor: o.valor, data: o.data, membro_id: o.membro_id, pessoa: nomes.get(o.membro_id) || 'Dos dois', situacao: 'previsto' }));
  const itens = [...veio, ...vem].sort((a, b) => (a.data < b.data ? -1 : 1)); return { casal: c, itens, total: itens.reduce((s, x) => s + x.valor, 0) };
}
function suspeitas(casalId, mes = D.hoje(dom.casal(casalId).fuso).slice(0, 7)) {
  const { casal, itens } = lista(casalId, mes); const f = (v) => fmt(v, casal.moeda); const r = []; const ditas = new Set();
  const add = (chave, texto, valor, ids) => { if (ids.some((i) => ditas.has(i)) || um('SELECT 1 FROM avisos_enviados WHERE chave=?', `naorepete:${casalId}:${chave}`)) return; ids.forEach((i) => ditas.add(i)); r.push({ chave, texto, valor }); };
  const veio = itens.filter((x) => x.situacao === 'entrou'); const vem = itens.filter((x) => x.situacao === 'previsto'); const soltas = veio.filter((x) => !x.conta_id); const dia = (x) => D.curta(x.data);
  for (const l of soltas) { const o = vem.find((x) => perto(x.valor, l.valor, 0.15) && (!x.membro_id || x.membro_id === l.membro_id) && !ditas.has(`c${x.conta_id}${x.data}`)); if (o) add(`prevista:${l.id}:${o.conta_id}:${o.data}`, `*${l.nome}* de ${f(l.valor)}, que entrou em ${dia(l)}, parece ser o mesmo dinheiro de *${o.nome}*, previsto para ${dia(o)}.`, l.valor, [`l${l.id}`, `c${o.conta_id}${o.data}`]); }
  veio.forEach((a, i) => veio.slice(i + 1).forEach((b) => { if (a.valor >= 5000 && !(a.conta_id && b.conta_id) && ((a.valor === b.valor && Math.abs(D.diferenca(a.data, b.data)) <= 3) || (a.membro_id === b.membro_id && perto(a.valor, b.valor, 0.05) && (a.conta_id || b.conta_id || a.valor !== b.valor) && Math.abs(D.diferenca(a.data, b.data)) <= 15))) { const some = b.conta_id ? a : b; add(`igual:${some.id}`, `Há duas entradas ${a.valor === b.valor ? 'iguais' : 'quase iguais'}: *${a.nome}* de ${f(a.valor)} (${dia(a)}, ${a.pessoa}) e *${b.nome}* de ${f(b.valor)} (${dia(b)}, ${b.pessoa}).`, some.valor, [`l${a.id}`, `l${b.id}`]); } }));
  for (const l of soltas) if (entreOsDois(casalId, { descricao: l.nome })) add(`interna:${l.id}`, `*${l.nome}* de ${f(l.valor)}, em ${dia(l)}, parece transferência entre vocês dois. Se for, o dinheiro só mudou de conta.`, l.valor, [`l${l.id}`]);
  const fixas = todos("SELECT k.*, m.nome pessoa FROM contas k LEFT JOIN membros m ON m.id=k.membro_id WHERE k.casal_id=? AND k.ativa=1 AND k.tipo='receita' ORDER BY k.id", casalId).filter((k) => vem.some((x) => x.conta_id === k.id));
  fixas.forEach((a, i) => fixas.slice(i + 1).forEach((b) => { if (a.frequencia === b.frequencia && perto(a.valor, b.valor, 0.03)) add(`fixa:${b.id}`, `Há duas rendas fixas quase iguais: *${a.nome}* (${f(a.valor)}, dia ${a.dia}, ${a.pessoa || 'dos dois'}) e *${b.nome}* (${f(b.valor)}, dia ${b.dia}, ${b.pessoa || 'dos dois'}).`, b.valor, [`k${a.id}`, `k${b.id}`]); }));
  return r;
}
/* mesma=true: é o mesmo dinheiro, conta uma vez só */
function resolver(m, chave, mesma) {
  const s = suspeitas(m.casal_id).find((x) => x.chave === chave); if (!s) return null;
  if (!mesma) rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', `naorepete:${m.casal_id}:${chave}`);
  else { const [t, id, conta, comp] = chave.split(':'); if (t === 'prevista') rodar('UPDATE lancamentos SET conta_id=?, competencia=? WHERE id=? AND casal_id=?', +conta, comp, +id, m.casal_id); else if (t === 'fixa') rodar('UPDATE contas SET ativa=0 WHERE id=? AND casal_id=?', +id, m.casal_id); else dom.guardarPendencia(m, 'ultimo', { antes: dom.apagarLanc(m, +id), texto: 'Entrada' }); }
  return s;
}
/* Dinheiro visto no extrato que não conta como renda. Continua à mostra */
const fora = (casalId, mes) => todos("SELECT l.id, l.descricao nome, l.valor, l.data, l.membro_id, m.nome pessoa FROM lancamentos l LEFT JOIN membros m ON m.id=l.membro_id WHERE l.casal_id=? AND l.tipo='receita' AND l.fora=1 AND l.data BETWEEN ? AND ? ORDER BY l.data DESC, l.id DESC", casalId, mes + '-01', D.diaDoMes(mes, 31));
function mudarFora(m, id, sim) { return rodar("UPDATE lancamentos SET fora=? WHERE id=? AND casal_id=? AND tipo='receita' AND conta_id IS NULL", sim ? 1 : 0, id, m.casal_id).changes === 1; }
/* Uma vez, para quem tinha dinheiro de extrato somado na renda antes da mudança */
function avisoDaMudanca(m) {
  const c = dom.casal(m.casal_id); const mes = D.hoje(c.fuso).slice(0, 7); const xs = fora(c.id, mes); if (!xs.length) return ''; const f = (v) => fmt(v, c.moeda); const l = lista(c.id, mes);
  return `💰 *Arrumei as entradas de vocês*\nO dinheiro que vi no extrato não soma mais na renda, porque pode ser resgate ou transferência. Tirei ${f(xs.reduce((s, x) => s + x.valor, 0))} da conta de ${D.nomeMes(mes)}, sem apagar nada.\n\nAgora entra no mês: *${f(l.total)}*.\n\nPara conferir uma por uma, mande *entradas*. Se alguma era renda, abra o *painel* em Entradas e toque em _Contar como renda_.`;
}
function texto(m, mes) {
  const { casal, itens, total } = lista(m.casal_id, mes); const f = (v) => fmt(v, casal.moeda); const xf = fora(m.casal_id, mes); const pe = xf.length ? `\n\n*Fora da conta (visto no extrato):* ${f(xf.reduce((s, x) => s + x.valor, 0))}\n${xf.slice(0, 5).map((x) => `• ${D.curta(x.data)} ${x.nome}, ${f(x.valor)}`).join('\n')}${xf.length > 5 ? `\n• e mais ${xf.length - 5}` : ''}\nNão somei porque pode ser resgate ou transferência.` : ''; if (!itens.length) return `Nenhuma renda anotada neste mês. Me diga quanto entra: _salário 4200 todo dia 5_.${pe}`;
  const l = (x) => `• ${D.curta(x.data)} ${x.nome}, ${f(x.valor)} (${x.pessoa})`; const a = itens.filter((x) => x.situacao === 'entrou'); const b = itens.filter((x) => x.situacao === 'previsto');
  return `💰 *Entra em ${D.nomeMes(mes)}: ${f(total)}*${a.length ? `\n\n*Já entrou:*\n${a.slice(0, 15).map(l).join('\n')}${a.length > 15 ? `\n• e mais ${a.length - 15}, no painel` : ''}` : ''}${b.length ? `\n\n*Previsto:*\n${b.map(l).join('\n')}` : ''}${pe}\n\nAlguma está errada? Diga _salário agora é 4500_, _apaga a comissão_, ou abra o *painel* em Entradas.`;
}
const perguntaDe = (s) => `🔎 ${s.texto}\n\n*É o mesmo dinheiro?* Responda *sim* e eu conto uma vez só. Se forem diferentes, responda *não*.`;
function perguntar(m) { const s = suspeitas(m.casal_id)[0]; if (!s) return ''; dom.guardarPendencia(m, 'repetida', { chave: s.chave }); return perguntaDe(s); }
module.exports = { fora, mudarFora, avisoDaMudanca, prevista, importar, entreOsDois, lista, suspeitas, resolver, texto, perguntar };
