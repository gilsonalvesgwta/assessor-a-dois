/* O sininho do painel. Não depende do WhatsApp: vale até para quem pediu para não receber mensagem.
   Os avisos "vivos" (conta a vencer, limite, gasto do dia) nascem quando a pessoa abre o painel e somem quando deixam de ser verdade. */
const { um, todos, rodar } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const an = require('./analise');
const mt = require('./metodo');
const hb = require('./habito');
const ct = require('./cartoes');
const agora = () => D.relogio.agora().toISOString().slice(0, 19).replace('T', ' ');
const DIAS = 60;

function por(m, { chave, tipo, titulo, texto = '', tela = 'inicio', icone = 'sino', viva = 0 }) {
  rodar(`INSERT INTO notificacoes(casal_id,membro_id,chave,tipo,titulo,texto,tela,icone,viva,criado) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(membro_id,chave) DO UPDATE SET titulo=excluded.titulo, texto=excluded.texto`, m.casal_id, m.id, chave, tipo, titulo, texto, tela, icone, viva, agora());
}
function vivas(m, c) {
  const p = D.partes(c.fuso); const hoje = p.data; const f = (v) => fmt(v, c.moeda); const r = an.mes(c.id); const xs = []; const v = (parte, ops) => hb.vez(m, hoje, 'sino' + parte, ops);
  const dia = { chave: `dia:${hoje}`, tipo: 'dia', icone: 'luz' };
  if (!r.tem_renda) xs.push({ ...dia, titulo: 'Falta a renda de vocês', texto: 'Com ela, eu mostro quanto dá para gastar por dia.', tela: 'entradas', icone: 'salario' });
  else if (r.livre > 0) xs.push({ ...dia, titulo: v('dia', [`Hoje dá para gastar até ${f(r.por_dia)}`, `Para hoje, vocês têm ${f(r.por_dia)}`, `O limite de hoje é ${f(r.por_dia)}`]), texto: `Restam ${f(r.livre)} em ${r.nome}.` });
  else xs.push({ ...dia, titulo: r.livre ? `Faltam ${f(-r.livre)} para fechar ${r.nome}` : `O dinheiro de ${r.nome} já tem destino`, texto: 'Vejam juntos o que dá para adiar.', tela: 'relatorio' });
  for (const o of dom.ocorrencias(c.id, D.somarDias(hoje, -30), D.somarDias(hoje, 10), 'despesa')) {
    if (o.paga) continue; const n = D.diferenca(hoje, o.data); if (n > 0 && n > Math.max(1, o.avisar || 0)) continue;
    const q = n < 0 ? 'atrasada' : n === 0 ? 'hoje' : 'antes'; xs.push({ chave: `conta:${o.conta_id}:${o.data}:${q}`, tipo: 'conta', titulo: n < 0 ? `${o.nome} venceu dia ${D.curta(o.data)}` : n === 0 ? `${o.nome} vence hoje` : n === 1 ? `${o.nome} vence amanhã` : `${o.nome} vence em ${n} dias`, texto: n < 0 ? `${f(o.valor)}. Já pagou? Toque para marcar.` : f(o.valor), tela: 'contas', icone: 'calendario' });
  }
  for (const x of ct.emAberto(c.id)) { const n = D.diferenca(hoje, x.vence); if (x.situacao === 'aberta' || n > 5) continue; const q = n < 0 ? 'atrasada' : n === 0 ? 'hoje' : 'antes'; xs.push({ chave: `fatura:${x.cartao.id}:${x.mes}:${q}`, tipo: 'conta', titulo: `Fatura do ${x.cartao.nome} ${n < 0 ? `venceu dia ${D.curta(x.vence)}` : n === 0 ? 'vence hoje' : `vence dia ${D.curta(x.vence)}`}`, texto: n < 0 ? `${f(x.total)}. Já pagou? Toque para marcar.` : f(x.total), tela: 'cartoes', icone: 'divida' }); }
  if (+hoje.slice(8) <= 10) { const me = D.somarMeses(hoje.slice(0, 7), -1); if (um('SELECT 1 FROM lancamentos WHERE casal_id=? AND data LIKE ? LIMIT 1', c.id, me + '%') && !um('SELECT 1 FROM encontros WHERE casal_id=? AND mes=? AND feito IS NOT NULL', c.id, me)) xs.push({ chave: `encontro:${me}`, tipo: 'reuniao', titulo: `Hora do encontro de ${D.nomeMes(me)}`, texto: 'Celebrar, conversar e decidir juntos o próximo mês.', tela: 'nos', icone: 'coracao' }); }
  for (const l of r.limites) if (l.pct >= 80) xs.push({ chave: `lim:${l.id}:${r.mes}:${l.pct >= 100 ? 100 : 80}`, tipo: 'limite', titulo: l.gasto > l.limite ? `${l.nome} passou do limite` : `${l.nome} já usou ${l.pct}% do limite`, texto: `${f(l.gasto)} de ${f(l.limite)} em ${r.nome}.`, tela: 'relatorio', icone: l.icone });
  const s = mt.semana(c.id, D.segundaDaSemana(hoje)); if (s.limite && s.pct >= 80) xs.push({ chave: `limsem:${s.semana}:${s.pct >= 100 ? 100 : 80}`, tipo: 'limite', titulo: s.variaveis > s.limite ? 'A semana passou do limite' : `A semana já usou ${s.pct}% do limite`, texto: `${f(s.variaveis)} de ${f(s.limite)}.`, tela: 'reuniao', icone: 'reuniao' });
  if (D.diaSemana(hoje) === c.reuniao_dia && !mt.semana(c.id, mt.semanas(hoje).tras).feita) xs.push({ chave: `reuniao:${hoje}`, tipo: 'reuniao', titulo: 'Hoje é dia da reunião de vocês', texto: `Marcada para as ${c.reuniao_hora}h. Leva uns 20 minutos.`, tela: 'reuniao', icone: 'reuniao' });
  if (p.h >= c.avisos.hora_diario && !um('SELECT 1 FROM lancamentos WHERE casal_id=? AND data=? LIMIT 1', c.id, hoje)) xs.push({ chave: `noite:${hoje}`, tipo: 'noite', titulo: v('noite', ['Teve algum gasto hoje?', 'Hoje ainda não tem nada anotado', 'Falta anotar o dia de hoje']), texto: 'Anote agora, leva um minuto.', icone: 'lapis' });
  return xs;
}
const feito = new Map();
/* Só refaz a conta quando algo mudou, ou quando vira a hora */
function atualizar(m) {
  const c = dom.casal(m.casal_id); if (!dom.acessoAtivo(c)) return; const p = D.partes(c.fuso); const marca = `${c.versao}|${p.data}|${p.h}`; if (feito.get(m.id) === marca) return;
  const xs = vivas(m, c); for (const x of xs) por(m, { ...x, viva: 1 }); const tem = new Set(xs.map((x) => x.chave));
  for (const n of todos('SELECT id, chave FROM notificacoes WHERE membro_id=? AND viva=1', m.id)) if (!tem.has(n.chave)) rodar('DELETE FROM notificacoes WHERE id=?', n.id);
  // fechamento do mês, nos primeiros dias do mês seguinte
  const mes = D.somarMeses(p.data.slice(0, 7), -1); if (+p.data.slice(8) <= 5 && um('SELECT 1 FROM lancamentos WHERE casal_id=? AND data LIKE ? LIMIT 1', c.id, mes + '%')) por(m, { chave: `mes:${mes}`, tipo: 'mes', titulo: `${D.nomeMes(mes)[0].toUpperCase()}${D.nomeMes(mes).slice(1)} fechou`, texto: 'Veja no relatório como vocês foram.', tela: 'relatorio', icone: 'relatorio' });
  // o que a outra pessoa guardou para os sonhos, e sonho completo
  const f = (v) => fmt(v, c.moeda); for (const a of todos('SELECT a.*, t.nome sonho, b.nome quem FROM aportes a JOIN metas t ON t.id=a.meta_id JOIN membros b ON b.id=a.membro_id WHERE a.casal_id=? AND a.membro_id<>? AND a.valor>0 AND a.data>=?', c.id, m.id, D.somarDias(p.data, -3))) por(m, { chave: `ap:${a.id}`, tipo: 'sonho', titulo: `${a.quem} guardou ${f(a.valor)}`, texto: `Para o sonho ${a.sonho}.`, tela: 'sonhos', icone: 'metas' });
  for (const t of dom.metas(c.id)) if (t.alvo > 0 && t.guardado >= t.alvo) por(m, { chave: `completo:${t.id}`, tipo: 'sonho', titulo: `${t.nome}: vocês conseguiram!`, texto: `Os ${f(t.alvo)} estão completos.`, tela: 'sonhos', icone: 'metas' });
  rodar("DELETE FROM notificacoes WHERE membro_id=? AND chave LIKE 'ap:%' AND CAST(substr(chave,4) AS INTEGER) NOT IN (SELECT id FROM aportes WHERE casal_id=?)", m.id, c.id);
  rodar('DELETE FROM notificacoes WHERE membro_id=? AND criado<?', m.id, new Date(D.relogio.agora().getTime() - DIAS * 864e5).toISOString().slice(0, 19).replace('T', ' ')); feito.set(m.id, marca);
}
/* O texto do que o par anotou é montado na hora de mostrar: correção vale, e o que virou particular some */
function lista(m) {
  atualizar(m); const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const r = []; const lotes = new Map();
  for (const n of todos(`SELECT n.*, l.lote, l.tipo ltipo, l.descricao, l.valor, l.grupo, l.parcelas, l.conta_id, b.nome quem FROM notificacoes n LEFT JOIN lancamentos l ON l.id=n.lanc_id LEFT JOIN membros b ON b.id=n.autor_id
    WHERE n.membro_id=? AND (n.lanc_id IS NULL OR (l.particular=0 AND l.fora=0)) ORDER BY n.id DESC LIMIT 400`, m.id)) {
    const base = { id: n.id, tipo: n.tipo, titulo: n.titulo, texto: n.texto, tela: n.tela, icone: n.icone, lida: !!n.lida, criado: n.criado };
    if (!n.lanc_id) { r.push(base); continue; }
    const total = n.grupo ? um('SELECT SUM(valor) t FROM lancamentos WHERE casal_id=? AND grupo=?', c.id, n.grupo).t : n.valor; const x = { d: n.descricao, v: total, p: n.parcelas, e: n.ltipo === 'receita', conta: !!n.conta_id };
    const k = `${n.autor_id}|${n.lote}`; const g = lotes.get(k); if (g) { g.xs.unshift(x); g.lida = g.lida && !!n.lida; continue; }
    const novo = { ...base, quem: n.quem, xs: [x] }; lotes.set(k, novo); r.push(novo);
  }
  return r.slice(0, 100).map(({ xs, quem, ...n }) => {
    if (!xs) return n; const e = xs.every((x) => x.e); const um1 = (x) => `${x.d}, ${f(x.v)}${x.p ? ` em ${x.p}x` : ''}`; n.tela = e ? 'entradas' : 'lancamentos'; n.icone = e ? 'entrada' : 'lista';
    if (xs.length === 1) { const x = xs[0]; n.titulo = x.e ? `${quem} registrou uma entrada` : x.conta ? `${quem} pagou uma conta` : `${quem} anotou um gasto`; n.texto = um1(x); }
    else { n.titulo = `${quem} anotou ${xs.length} itens`; n.texto = xs.slice(0, 3).map(um1).join(' • ') + (xs.length > 3 ? ` • e mais ${xs.length - 3}` : ''); } return n;
  });
}
const novas = (m) => lista(m).filter((n) => !n.lida).length;
const lidas = (m, ate) => rodar('UPDATE notificacoes SET lida=1 WHERE membro_id=? AND lida=0 AND id<=?', m.id, ate).changes;
module.exports = { por, lista, novas, lidas };
