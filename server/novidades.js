/* Quando um anota, o outro fica sabendo. Gasto particular nunca vira aviso, para não estragar surpresa. */
const { um, todos, rodar, cfg, agoraSql } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const an = require('./analise');
const hb = require('./habito');
const ESPERA = 3; // minutos depois da última anotação: junta o que veio seguido e dá tempo de corrigir
const agora = () => D.relogio.agora().getTime(); const iso = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' '); const ms = (s) => Date.parse(s.replace(' ', 'T') + 'Z');

const MANTER = 'Para mudar: *novidades uma vez por dia* ou *parar novidades*.';
function texto(quem, para, itens) {
  const c = dom.casal(para.casal_id); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso); const v = (parte, xs) => hb.vez(para, hoje, parte + itens[0].id % 5, xs); const N = quem.nome;
  const g = itens.filter((x) => x.tipo === 'despesa'); const e = itens.filter((x) => x.tipo === 'receita'); const quando = (x) => (x.data === hoje ? '' : `, ${x.data === D.somarDias(hoje, -1) ? 'ontem' : D.curta(x.data)}`);
  const l = (x) => `${x.tipo === 'receita' ? '💰 Entrou' : '🧾'} ${x.descricao}: *${f(x.total)}*${x.parcelas ? ` em ${x.parcelas}x` : ''}${quando(x)}${x.membro_id === para.id ? (x.tipo === 'receita' ? ' (sua)' : ' (pago por você)') : ''}`;
  const r = an.mes(c.id); const livre = !r.tem_renda ? '' : r.livre >= 0 ? `\n\n${v('livre', ['Ainda dá para gastar', 'Restam no mês', 'O mês segue com'])} *${f(r.livre)}*${r.livre > 0 ? '.' : ' livres.'}` : `\n\nO mês está *${f(-r.livre)}* acima do que entra.`;
  let corpo;
  if (itens.length === 1) { const x = itens[0]; corpo = x.tipo === 'receita' ? v('ent', [`${N} registrou uma entrada:`, `Entrou dinheiro. ${N} anotou:`, `Boa notícia, ${N} anotou uma entrada:`]) : v('gas', [`${N} registrou um gasto:`, `${N} acabou de anotar:`, `Novo gasto de ${N}:`, `${N} me contou:`]); corpo = `${corpo}\n${l(x)}`; }
  else corpo = `${v('var', [`${N} anotou ${itens.length} itens:`, `Novidades de ${N}, ${itens.length} itens:`, `${N} me contou ${itens.length} coisas:`])}\n${itens.slice(0, 6).map(l).join('\n')}${itens.length > 6 ? `\n… e mais ${itens.length - 6}, no *painel*` : ''}${g.length > 1 ? `\n\nGastos: *${f(an.soma(g, (x) => x.total))}*` : ''}${e.length > 1 ? `\nEntradas: *${f(an.soma(e, (x) => x.total))}*` : ''}`;
  const primeira = rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', `novidade1:${para.id}`).changes === 1;
  return `👥 ${corpo}${livre}${primeira ? `\n\nAgora, quando ${N} anotar algo, eu conto para você. E o que você anotar, eu conto para ${N}. O que for *particular* não entra. ${MANTER}` : ''}`;
}
/* Entrega o que está pronto. Uma mensagem por vez para cada pessoa */
function rodada(enviar) {
  const t = agora(); rodar('DELETE FROM novidades WHERE criado<?', iso(t - 26 * 3600e3));
  for (const { para_id } of todos('SELECT DISTINCT para_id FROM novidades')) {
    const m = dom.membro(para_id); const c = dom.casal(m.casal_id); const solta = () => rodar('DELETE FROM novidades WHERE para_id=?', m.id);
    if (!m.telefone || !m.novidades || m.silenciado || m.etapa === 'inicio' || !dom.acessoAtivo(c) || hb.ritmoDe(hb.silencio(m).dias) > 1 || (cfg('canal') === 'meta' && !(m.ultima_entrada && m.ultima_entrada > agoraSql(-23 * 3600)))) { solta(); continue; }
    const p = D.partes(c.fuso); if (p.h < 8 || p.h >= 22) continue; // de madrugada espera a manhã
    const x = um('SELECT MIN(criado) a, MAX(criado) z FROM novidades WHERE para_id=?', m.id);
    if (m.novidades === 2) { if (p.h < 20 || um('SELECT 1 FROM avisos_enviados WHERE chave=?', `novidades:${m.id}:${p.data}`)) continue; }
    else {
      if (t - ms(x.z) < ESPERA * 60000 && t - ms(x.a) < 10 * 60000) continue;
      const ult = todos("SELECT criado FROM avisos_enviados WHERE chave>=? AND chave<? ORDER BY criado DESC LIMIT 5", `novidade:${m.id}:`, `novidade:${m.id};`).map((k) => ms(k.criado)); if (ult[0] && t - ult[0] < 15 * 60000) continue;
      if (ult.length === 5 && t - ult[4] < 12 * 3600e3 && t - ult[0] < 60 * 60000) continue; // dia cheio: no máximo uma por hora
    }
    const linhas = todos('SELECT l.*, n.autor_id FROM novidades n JOIN lancamentos l ON l.id=n.lanc_id WHERE n.para_id=? AND l.particular=0 AND l.fora=0 ORDER BY n.id', m.id).map((l) => ({ ...l, total: l.grupo ? um('SELECT SUM(valor) t FROM lancamentos WHERE casal_id=? AND grupo=?', l.casal_id, l.grupo).t : l.valor }));
    solta(); if (!linhas.length) continue; const quem = dom.membro(linhas[0].autor_id); if (!quem) continue;
    rodar('INSERT OR IGNORE INTO avisos_enviados(chave,criado) VALUES(?,?)', m.novidades === 2 ? `novidades:${m.id}:${p.data}` : `novidade:${m.id}:${t}`, iso(t)); enviar(m, texto(quem, m, linhas));
  }
}
function escolher(m, op) {
  rodar('UPDATE membros SET novidades=? WHERE id=?', op, m.id); if (op) rodar('UPDATE membros SET silenciado=0 WHERE id=?', m.id); else rodar('DELETE FROM novidades WHERE para_id=?', m.id); const p = dom.parceiro(m); const N = p ? p.nome : 'a outra pessoa';
  return op === 1 ? `Combinado: quando ${N} anotar algo, eu conto para você. O que for particular não entra.` : op === 2 ? `Combinado: conto uma vez por dia, à noite, o que ${N} anotou.` : `Certo, não aviso mais quando ${N} anotar algo. Continua aparecendo no sininho do *painel*. Para voltar, mande *voltar novidades*.`;
}
/* Quem anota também sabe que o outro é avisado: uma vez, na primeira anotação */
function contaAoAutor(m) { const p = dom.parceiro(m); if (!p || !p.telefone || !p.novidades || p.silenciado) return ''; return rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', `novidadeautor:${m.id}`).changes ? `👥 ${p.nome} recebe um aviso do que você anota. Se for só seu, responda *particular* em até ${ESPERA} minutos.` : ''; }
module.exports = { rodada, texto, escolher, contaAoAutor };
