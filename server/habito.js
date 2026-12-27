/* Hábito diário: lembrete da noite, bom dia e dias seguidos anotando */
const { um, todos, rodar } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const an = require('./analise');
const chave = (casalId, dia) => `semgasto:${casalId}:${dia}`;
const inicioDoDia = (c, dia) => D.instante(dia, '00:00', c.fuso).slice(0, 19).replace('T', ' ');
/* Conta o dia em que anotaram (não a data do gasto) ou disseram "nada hoje" */
function anotou(c, dia) {
  return !!um("SELECT 1 FROM lancamentos WHERE casal_id=? AND criado>=? AND criado<? LIMIT 1", c.id, inicioDoDia(c, dia), inicioDoDia(c, D.somarDias(dia, 1))) || !!um('SELECT 1 FROM avisos_enviados WHERE chave=?', chave(c.id, dia));
}
function sequencia(casalId) {
  const c = dom.casal(casalId); let dia = D.hoje(c.fuso); let n = 0; if (!anotou(c, dia)) dia = D.somarDias(dia, -1);
  while (n < 90 && anotou(c, dia)) { n += 1; dia = D.somarDias(dia, -1); } return n;
}
const MARCOS = new Set([3, 7, 14, 21, 30, 45, 60, 90]);
const festa = (n) => (MARCOS.has(n) ? `🔥 ${n} dias seguidos anotando. ${n >= 21 ? 'Já virou hábito.' : 'Continuem assim.'}` : '');
/* Só na primeira anotação do dia */
function marco(casalId) { const c = dom.casal(casalId); const h = D.hoje(c.fuso); if (um('SELECT COUNT(DISTINCT lote) n FROM lancamentos WHERE casal_id=? AND criado>=?', casalId, inicioDoDia(c, h)).n !== 1 || um('SELECT 1 FROM avisos_enviados WHERE chave=?', chave(casalId, h))) return ''; return festa(sequencia(casalId)); }
const doDia = (c, dia) => todos("SELECT membro_id, tipo, valor FROM lancamentos WHERE casal_id=? AND (data=? OR (criado>=? AND data<=?)) AND (parcela IS NULL OR parcela<=1)", c.id, dia, inicioDoDia(c, dia), dia);
function noite(m) {
  const c = dom.casal(m.casal_id); const hoje = D.hoje(c.fuso); if (um('SELECT 1 FROM avisos_enviados WHERE chave=?', chave(c.id, hoje))) return null;
  const xs = doDia(c, hoje); const meus = xs.filter((x) => x.membro_id === m.id); const outros = xs.length - meus.length; const p = dom.parceiro(m); const seg = sequencia(c.id); const g = an.soma(meus.filter((x) => x.tipo === 'despesa'));
  if (meus.length) return `Oi, ${m.nome}! Hoje você anotou ${meus.length} ${meus.length === 1 ? 'item' : 'itens'}${g ? `, ${fmt(g, c.moeda)} em gastos` : ''}. *Faltou algum?*\n\nSe sim, me conte. Se não, responda *só isso*.`;
  return `Oi, ${m.nome}! ${outros && p ? `${p.nome} já anotou hoje, e você?` : 'Hoje ainda não tem nada anotado.'} *Gastou ou recebeu alguma coisa?*\n\nMe conte tudo num áudio só. Se não teve nada, responda *nada hoje*.${seg >= 2 && !outros ? `\n\nVocês estão há ${seg} dias seguidos anotando.` : ''}`;
}
/* Uma dica por dia. Primeiro o que os números mostram; sem novidade, um jeito de usar melhor */
const USOS = ['Mande a foto do cupom e eu anoto sozinha, com o valor e a categoria.', 'Errou um valor? Responda _era 115_ ou mande *editar*.', 'Pode falar num áudio só tudo o que gastou no dia. Eu separo cada coisa.', 'Tem um gasto que é só seu? Diga *particular*: _presente 150 particular_.', 'Quer saber se cabe no mês antes de comprar? Pergunte: _posso gastar 300 num tênis?_', 'Defina um teto e eu aviso antes de estourar: _limite de restaurante 400_.', 'Mande o PDF do extrato ou da fatura e eu anoto tudo de uma vez.', 'Dê um destino para o que sobra: _juntar 5 mil para viajar até dezembro_.', 'Mande *entradas* para ver de onde vem cada real do mês.', 'Mande *planilha* para receber tudo em Excel.', 'Eu também lembro de outras coisas: _me lembra de pagar o IPTU dia 20_.', 'Mande *conselho* para ver como a semana está indo e o próximo passo.', 'Compare os meses: _compara agosto com setembro_.', 'Mande *painel* para ver os gráficos no celular ou no computador.'];
function dica(m, hoje) {
  if (rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', `dicapainel:${m.id}`).changes) return 'Você tem um *painel* com tudo o que me contou: gráficos, contas e lançamentos, para conferir e ajustar. Mande *painel* e eu envio o link. Se tiver dificuldade para abrir, mande *como acessar o painel*.';
  const seg = D.segundaDaSemana(hoje); const d = an.dicas(m.casal_id).find((x) => x.chave !== 'vermelho' && !um('SELECT 1 FROM avisos_enviados WHERE chave=?', `dica:${m.id}:${x.chave}:${seg}`));
  if (d) { rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', `dica:${m.id}:${d.chave}:${seg}`); return `*${d.titulo}.* ${d.texto}`; }
  return USOS[D.diferenca('2026-01-01', hoje) % USOS.length];
}
function manha(m, contas = '') {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso); const r = an.mes(c.id); const entra = dom.ocorrencias(c.id, hoje, hoje, 'receita').filter((x) => !x.paga);
  return `Bom dia, ${m.nome}! ☀️\n${r.tem_renda ? (r.livre > 0 ? `Hoje dá para gastar até *${f(r.por_dia)}* e fechar ${r.nome} no azul.` : `Faltam ${f(-r.livre)} para fechar ${r.nome}. Hoje, só o necessário.`) : 'Me conte quanto entra por mês, _salário 4200 todo dia 5_, e eu digo quanto dá para gastar por dia.'}${contas ? `\n\n${contas}` : ''}${entra.length ? `\n\n💰 *Deve entrar hoje:* ${entra.map((x) => `${x.nome} (${f(x.valor)})`).join(', ')}.` : ''}\n\n💡 ${dica(m, hoje)}`;
}
/* "nada hoje", "só isso" */
function fechar(m) {
  const c = dom.casal(m.casal_id); const hoje = D.hoje(c.fuso); const xs = doDia(c, hoje); rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', chave(c.id, hoje)); const n = sequencia(c.id); const g = an.soma(xs.filter((x) => x.tipo === 'despesa'));
  return `${xs.length ? `Dia fechado: ${fmt(g, c.moeda)} em gastos do casal.` : 'Dia sem gastos. 👏'}${festa(n) ? `\n${festa(n)}` : n > 1 ? `\nVocês estão há ${n} dias seguidos anotando.` : ''}`;
}
const ultimaFoiLembrete = (m) => { const x = um("SELECT tipo, texto FROM mensagens WHERE membro_id=? AND direcao='saida' ORDER BY id DESC LIMIT 1", m.id); return !!x && x.tipo === 'aviso' && /nada hoje|só isso/.test(x.texto); };
module.exports = { noite, manha, fechar, marco, sequencia, ultimaFoiLembrete };
