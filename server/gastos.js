/* Respostas sobre gastos: sempre dizem de quem são, e nunca passam o total de um pelo total dos dois. */
const { um, todos, rodar } = require('./db');
const { fmt } = require('./dinheiro');
const { semAcento, temTermo, reconhecer } = require('./categorias');
const D = require('./datas'); const dom = require('./dominio'); const an = require('./analise'); const ent = require('./entradas');
const { limparNome, SUJO } = require('./pessoas');
const MAX = 45; // linhas por mensagem; o resto vai no PDF

const doMes = (casalId) => { const h = D.hoje(dom.casal(casalId).fuso).slice(0, 7); return { nome: 'neste mês', de: h + '-01', ate: D.diaDoMes(h, 31), mes: true }; };
/* 30,4 -> "30%"; pouco nunca vira "0%", quase tudo nunca vira "100%" */
function pct(parte, total) { if (!total || !parte) return '0%'; const p = (parte / total) * 100; return p < 1 ? 'menos de 1%' : p > 99 && parte < total ? 'mais de 99%' : `${Math.round(p)}%`; }
/* Duas pessoas sempre somam 100 */
function pcts(vs) { const t = vs.reduce((a, b) => a + b, 0); if (vs.length !== 2 || !t || vs.some((v) => !v || v / t < 0.01)) return vs.map((v) => pct(v, t)); const a = Math.round((vs[0] / t) * 100); return [`${a}%`, `${100 - a}%`]; }
const mesCheio = (p) => p.de.slice(8) === '01' && p.ate === D.diaDoMes(p.de.slice(0, 7), 31);
/* O que entrou no período. No mês inteiro, conta também a renda fixa prevista, como no painel */
function entradas(casalId, p) {
  if (mesCheio(p)) return ent.lista(casalId, p.de.slice(0, 7)).itens; const hoje = D.hoje(dom.casal(casalId).fuso);
  return an.lancs(casalId, p.de, p.ate).filter((l) => l.tipo === 'receita' && l.data <= hoje).map((l) => ({ id: l.id, nome: l.descricao, valor: l.valor, data: l.data, membro_id: l.membro_id, pessoa: l.membro, situacao: 'entrou' })).reverse();
}
const despesas = (casalId, p) => { const hoje = D.hoje(dom.casal(casalId).fuso); return an.lancs(casalId, p.de, p.ate).filter((l) => l.tipo === 'despesa' && l.data <= hoje); };
/* Quanto cada um gastou e trouxe, com a parte de cada um no total */
function partes(casalId, p) {
  const g = despesas(casalId, p); const e = entradas(casalId, p); const ms = dom.membros(casalId); const gs = ms.map((m) => an.soma(g.filter((l) => l.membro_id === m.id))); const es = ms.map((m) => an.soma(e.filter((l) => l.membro_id === m.id))); const comum = an.soma(e) - es.reduce((a, b) => a + b, 0); const pg = pcts(gs); const pe = comum ? es.map((v) => pct(v, an.soma(e))) : pcts(es);
  return { gasto: an.soma(g), entrada: an.soma(e), comum, itens: g, entradas: e, pessoas: ms.map((m, i) => ({ id: m.id, nome: m.nome, lugar: m.lugar, gasto: gs[i], pg: pg[i], entrada: es[i], pe: pe[i], qtd: g.filter((l) => l.membro_id === m.id).length, particular: an.soma(g.filter((l) => l.membro_id === m.id && l.particular)) })) };
}
const membroDe = (m, quem) => (quem === 'eu' ? dom.membro(m.id) : quem === 'par' ? dom.parceiro(m) : null);
const n = (q) => `${q} ${q === 1 ? 'gasto' : 'gastos'}`;
/* Um por um, por dia. O particular do outro mostra só o valor */
function linhas(xs, m, f, { quem = true, categoria = false } = {}) {
  const r = []; let dia = null; for (const l0 of xs.slice(0, MAX)) { const l = dom.mascarar(l0, m.id); if (l.data !== dia) { r.push(`${dia ? '\n' : ''}*${D.curta(l.data)}*`); dia = l.data; } r.push(`• ${l.oculto ? 'Gasto particular' : l.descricao}${l.parcela ? ` ${l.parcela}/${l.parcelas}` : ''}, ${f(l.valor)}${quem ? ` (${l.membro})` : ''}${categoria && !l.oculto ? ` · ${l.particular ? 'particular, só você vê' : l.categoria}` : ''}`); }
  if (xs.length > MAX) r.push(`\n… e mais ${xs.length - MAX}, somando ${f(an.soma(xs.slice(MAX)))}.`); return r.join('\n');
}
const PDF = '📄 Quer tudo detalhado, com quem gastou o quê? Responda *pdf* e eu mando o relatório aqui.';
const semPar = 'Por enquanto só você está nesta conta, então não tenho gastos de outra pessoa. Para chamar alguém, mande *convidar*.';

function resumo(m, p, quem, lista, livre) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const x = partes(c.id, p); const dois = x.pessoas.length > 1; const quemE = membroDe(m, quem);
  if (quem === 'par' && !quemE) return semPar;
  if (quemE && dois) {
    const eu = quemE.id === m.id; const y = x.pessoas.find((q) => q.id === quemE.id); const xs = x.itens.filter((l) => l.membro_id === quemE.id); const outro = x.pessoas.find((q) => q.id !== quemE.id);
    if (!xs.length) return `${eu ? 'Você ainda não tem' : `${quemE.nome} ainda não tem`} gastos anotados ${p.nome}.${x.gasto ? `\nNo total, com ${eu ? outro.nome : 'você'}, são ${f(x.gasto)}.` : ''}`;
    return `👤 *${eu ? `Só os seus gastos, ${quemE.nome}` : `Só os gastos de ${quemE.nome}`}, ${p.nome}*\n*${f(y.gasto)}* em ${n(xs.length)}\n\n${an.porCategoria(xs).map((k) => `• ${k.nome}: ${f(k.total)} (${pct(k.total, y.gasto)})`).join('\n')}${lista || xs.length <= 10 ? `\n\n*Um por um*\n${linhas(xs, m, f, { quem: false, categoria: true })}` : ''}\n\nℹ️ Este *não* é o total de vocês dois. Juntos foram *${f(x.gasto)}*: ${eu ? 'você' : quemE.nome} fez ${y.pg} e ${eu ? outro.nome : 'você'}, ${outro.pg}.\n\n${lista || xs.length <= 10 ? '' : 'Para ver um por um, mande *lista tudo*. '}${PDF}`;
  }
  if (!x.itens.length && !x.entradas.length) return `Não há lançamentos ${p.nome}.`;
  const cats = an.porCategoria(x.itens); const nomes = x.pessoas.map((q) => q.nome).join(' e ');
  const pessoas = (k, pk) => (dois ? x.pessoas.map((q) => `\n👤 ${q.nome}: ${f(q[k])} (${q[pk]})`).join('') : '');
  return `📊 *${dois ? `Gastos de vocês dois, ${p.nome}` : `Seus gastos, ${p.nome}`}*${dois ? `\nSoma de ${nomes}` : ''}\n\n*Gastos: ${f(x.gasto)}*${pessoas('gasto', 'pg')}${x.entrada ? `\n\n*Entradas: ${f(x.entrada)}*${pessoas('entrada', 'pe')}${dois && x.comum ? `\n👥 Dos dois: ${f(x.comum)}` : ''}` : ''}${cats.length ? `\n\n*Por categoria*\n${cats.map((k) => `• ${k.nome}: ${f(k.total)} (${pct(k.total, x.gasto)})`).join('\n')}` : ''}${lista ? `\n\n*Um por um*\n${linhas(x.itens, m, f, { quem: dois, categoria: true })}` : ''}${livre ? `\n\n${livre}` : ''}\n\n${dois ? `Para ver só uma pessoa: _meus gastos_ ou _gastos de ${(dom.parceiro(m) || {}).nome}_. ` : ''}Para abrir uma categoria: _detalhe ${(cats.find((k) => k.chave !== 'particular') || { nome: 'mercado' }).nome.toLowerCase()}_.\n\n${PDF}`;
}
function categoria(m, p, ref, quem, herdou) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const part = ref.chave === 'particular'; const k = part ? { id: null, nome: 'Particular' } : dom.resolverCategoria(c.id, ref, 'despesa'); const quemE = membroDe(m, quem); if (quem === 'par' && !quemE) return semPar; const ms = dom.membros(c.id); const dois = ms.length > 1; const so = quemE && dois ? quemE : null;
  const todosDela = despesas(c.id, p).filter((l) => (part ? l.particular : l.categoria_id === k.id && !l.particular)); const g = so ? todosDela.filter((l) => l.membro_id === so.id) : todosDela; const total = an.soma(g); const geral = an.soma(todosDela); const de = so ? (so.id === m.id ? 'só os seus gastos' : `só os gastos de ${so.nome}`) : '';
  if (!g.length && herdou && geral) return categoria(m, p, ref, null);
  if (!g.length) return `Nada em *${k.nome}* ${p.nome}${so ? ` nos gastos de ${so.id === m.id ? 'você' : so.nome}` : ''}.${so && geral ? ` No total de vocês dois, são ${f(geral)}.` : ''}`.replace('nos gastos de você', 'nos seus gastos');
  const vs = ms.map((q) => an.soma(g.filter((l) => l.membro_id === q.id))); const ps = pcts(vs);
  return `🔎 *${k.nome}*, ${p.nome}${de ? ` (${de})` : ''}\n*${f(total)}* em ${n(g.length)}${k.limite && p.mes && !so ? `. O limite é ${f(k.limite)}` : ''}${so ? `\nℹ️ De vocês dois juntos: ${f(geral)}` : dois ? ms.map((q, i) => (vs[i] ? `\n👤 ${q.nome}: ${f(vs[i])} (${ps[i]})` : '')).join('') : ''}\n\n${linhas(g, m, f, { quem: dois && !so })}${k.chave === 'outros' ? `\n\n*Outros* são os gastos que eu não consegui classificar. Me ensine e eu guardo para as próximas: _${nomeExemplo(g)} é mercado_.` : ''}\n\n${PDF}`;
}
const nomeExemplo = (g) => { const l = g.find((x) => !x.particular && x.descricao.length > 3) || g[0]; return semAcento(l.descricao).split(' ').slice(0, 2).join(' '); };
function entradasDe(m, p, quem) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const x = partes(c.id, p); const q = membroDe(m, quem); if (quem === 'par' && !q) return semPar; const y = x.pessoas.find((k) => k.id === q.id); const xs = x.entradas.filter((l) => l.membro_id === q.id); const eu = q.id === m.id;
  if (!xs.length) return `Nenhuma entrada ${eu ? 'sua' : `de ${q.nome}`} ${p.nome}.${x.entrada ? ` De vocês dois juntos: ${f(x.entrada)}.` : ''}`;
  return `💰 *${eu ? 'Só as suas entradas' : `Só as entradas de ${q.nome}`}, ${p.nome}*\n*${f(y.entrada)}*\n${xs.slice(0, MAX).map((l) => `• ${D.curta(l.data)} ${l.nome}, ${f(l.valor)}${l.situacao === 'previsto' ? ' (previsto)' : ''}`).join('\n')}\n\nℹ️ Este *não* é o total de vocês dois. Juntos entram *${f(x.entrada)}*, e ${eu ? 'você traz' : `${q.nome} traz`} ${y.pe}.`;
}
function cadaUm(m, p) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const x = partes(c.id, p); if (x.pessoas.length < 2) return semPar; const ac = p.mes ? an.mes(c.id).acerto : null;
  return `👫 *Quem gastou o quê, ${p.nome}*\nTotal de vocês dois: *${f(x.gasto)}*\n\n${x.pessoas.map((q) => `👤 *${q.nome}* pagou ${f(q.gasto)}, ${q.pg} dos gastos${q.particular ? `, sendo ${f(q.particular)} particular` : ''}${x.entrada ? `\nTrouxe ${f(q.entrada)}, ${q.pe} das entradas` : ''}${q.gasto ? `\nMaior parte em: ${an.porCategoria(x.itens.filter((l) => l.membro_id === q.id)).slice(0, 3).map((k) => `${k.nome.toLowerCase()} (${f(k.total)})`).join(', ')}` : ''}`).join('\n\n')}${ac && ac.valor > 100 ? `\n\nPela divisão que vocês escolheram (${ac.regra === 'renda' ? 'proporcional à renda' : 'metade para cada um'}), ${ac.de} acerta ${f(ac.valor)} com ${ac.para}.` : ''}\n\n${PDF}`;
}
/* ---------- lembrar da última pergunta, para "e da minha esposa?" ---------- */
function ultima(m) { const x = um("SELECT ultima_consulta u FROM membros WHERE id=?", m.id); if (!x || !x.u) return null; const u = JSON.parse(x.u); return D.relogio.agora() - u.em < 6 * 3600e3 ? u : null; }
function guardarUltima(m, a) { rodar('UPDATE membros SET ultima_consulta=? WHERE id=?', JSON.stringify({ assunto: a.assunto, categoria: a.categoria || null, periodo: a.periodo || null, quem: a.quem || null, lista: !!a.lista, em: D.relogio.agora().getTime() }), m.id); }
const SEGUE = ['resumo', 'categoria', 'entradas', 'pessoas'];
/* Junta o que faltou dizer com a pergunta anterior */
function completar(m, a) {
  const u = ultima(m);
  if (a.assunto === 'categoria' && a.segue && u) a = { ...a, periodo: u.periodo, quem: a.quem || u.quem, herdou: !a.quem };
  if (a.assunto === 'seguir') { const b = u || { assunto: 'resumo' }; a = { ...b, tipo: 'consulta', ...(a.quem ? { quem: a.quem } : {}), ...(a.periodo ? { periodo: a.periodo } : {}), lista: a.lista || b.lista || false }; if (a.quem === 'todos') a.quem = null; if (a.assunto === 'pessoas' && a.quem && a.quem !== 'cada') a.assunto = 'resumo'; if (a.quem === 'cada') a.assunto = 'pessoas'; }
  if (SEGUE.includes(a.assunto)) guardarUltima(m, a); return a;
}
/* "aldemir é mercado": muda os que estão em Outros e aprende o nome */
function reclassificar(m, a) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const o = dom.resolverCategoria(c.id, { chave: 'outros' }); const k = dom.resolverCategoria(c.id, a.categoria); const t = semAcento(a.termo);
  const xs = todos('SELECT * FROM lancamentos WHERE casal_id=? AND categoria_id=? AND (particular=0 OR membro_id=?)', c.id, o.id, m.id).filter((l) => temTermo(semAcento(l.descricao), t)); if (!xs.length) return `Não achei *${a.termo}* em Outros.`;
  for (const l of xs) rodar('UPDATE lancamentos SET categoria_id=? WHERE id=?', k.id, l.id); for (const nome of new Set(xs.filter((l) => !l.particular).map((l) => l.descricao))) dom.aprender(c.id, nome, k.id); dom.guardarPendencia(m, 'ultimo', { antes: xs, texto: xs[0].descricao });
  return `✏️ *${xs[0].descricao}* saiu de Outros e foi para *${k.nome}*: ${n(xs.length)}, ${f(an.soma(xs))}. Da próxima vez já entra certo.\nSe não era isso, mande *desfazer*.`;
}
/* Uma vez só: tira data, hora e CNPJ do nome do que já foi importado e tenta classificar de novo o que caiu em Outros */
function limparAntigos() {
  let nomes = 0; let cats = 0; const ctx = new Map();
  for (const l of todos("SELECT l.*, k.chave FROM lancamentos l LEFT JOIN categorias k ON k.id=l.categoria_id WHERE l.tipo='despesa' AND l.origem='arquivo'")) {
    const nome = limparNome(l.descricao); if ((SUJO.test(l.descricao) || l.descricao === l.descricao.toUpperCase()) && nome !== l.descricao) { rodar('UPDATE lancamentos SET descricao=? WHERE id=?', nome, l.id); nomes += 1; }
    if (l.chave !== 'outros') continue; if (!ctx.has(l.casal_id)) ctx.set(l.casal_id, { proprias: dom.categorias(l.casal_id), aprendizado: todos('SELECT * FROM aprendizado WHERE casal_id=?', l.casal_id) });
    const k = reconhecer(nome, 'despesa', ctx.get(l.casal_id)); if (k && k.chave !== 'outros') { const r = dom.resolverCategoria(l.casal_id, k); if (r.chave !== 'outros') { rodar('UPDATE lancamentos SET categoria_id=? WHERE id=?', r.id, l.id); cats += 1; } }
  }
  return { nomes, cats };
}
module.exports = { PDF, doMes, mesCheio, pct, pcts, entradas, despesas, partes, resumo, categoria, entradasDe, cadaUm, completar, ultima, reclassificar, limparAntigos, membroDe, semPar };
