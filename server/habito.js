/* Hábito diário: lembrete da noite, bom dia e dias seguidos anotando */
const { createHash } = require('node:crypto');
const { um, todos, rodar, agoraSql } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const an = require('./analise');
const maius = (s) => s[0].toUpperCase() + s.slice(1);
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
/* Cada parte da mensagem gira num ritmo próprio: a mesma pessoa não lê o mesmo texto dois dias seguidos, e duas pessoas raramente leem igual no mesmo dia */
function vez(m, hoje, parte, xs) { const h = parseInt(createHash('sha256').update(`${m.id}:${parte}`).digest('hex').slice(0, 8), 16); return xs[(h + D.diferenca('2026-01-01', hoje)) % xs.length]; }
const SAIR = ['Se preferir não receber, mande *parar lembretes*.', 'Para eu não escrever todo dia, responda *parar lembretes*.', 'Quer menos mensagens? Mande *parar lembretes*.'];
/* Quem está calado há dias sempre vê como parar: é melhor sair do que bloquear */
const saida = (m, hoje) => (m.ultima_entrada && m.ultima_entrada >= agoraSql(-5 * 86400) ? '' : `\n\n${vez(m, hoje, 'sair', SAIR)}`);
const abertura = (m, hoje) => `${vez(m, hoje, 'abre', [`Oi, ${m.nome}!`, `Olá, ${m.nome}!`, `${m.nome}, tudo bem?`, `Oi, ${m.nome}, tudo certo?`, `${m.nome}, é rapidinho.`, `Olá, ${m.nome}! Separei isto para você.`, `${m.nome}, dá uma olhada.`])}\n\n`;
function noite(m) {
  const c = dom.casal(m.casal_id); const hoje = D.hoje(c.fuso); if (um('SELECT 1 FROM avisos_enviados WHERE chave=?', chave(c.id, hoje))) return null; const v = (parte, xs) => vez(m, hoje, parte, xs); const N = m.nome;
  const xs = doDia(c, hoje); const meus = xs.filter((x) => x.membro_id === m.id); const outros = xs.length - meus.length; const p = dom.parceiro(m); const seg = sequencia(c.id); const g = an.soma(meus.filter((x) => x.tipo === 'despesa')); const val = fmt(g, c.moeda);
  if (meus.length) {
    const it = `${meus.length} ${meus.length === 1 ? 'item' : 'itens'}`; const tot = g ? `, ${val} em gastos` : '';
    return `${v('ola', [`Oi, ${N}!`, `Olá, ${N}!`, `${N}, passando rapidinho.`, `Oi, ${N}, tudo certo?`, `${N}, fechando o dia?`])} ${v('fez', [`Hoje você anotou ${it}${tot}.`, `Tenho ${it} seus de hoje${tot}.`, `Seu dia até aqui: ${it}${tot}.`, `Já guardei ${it} de hoje${tot}.`])} ${v('falta', ['*Faltou algum?*', '*Ficou algo de fora?*', '*Teve mais alguma coisa?*', '*Esqueceu de algum gasto?*', '*Está completo?*', '*Mais algum, mesmo pequeno?*'])}\n\n${v('fim', ['Se sim, me conte. Se não, responda *só isso*.', 'Pode mandar o que faltou. Se está completo, responda *só isso*.', 'Me diga o que faltou ou responda *só isso* para fechar o dia.', 'Um café, uma padaria? Conte aqui. Senão, responda *só isso*.', 'Se não faltou nada, é só responder *só isso*.'])}${saida(m, hoje)}`;
  }
  const comeco = outros && p ? v('par', [`${p.nome} já anotou hoje, e você?`, `${p.nome} já me contou o dia. Falta o seu.`, `Já tenho os gastos de ${p.nome}. E os seus?`, `${p.nome} já passou por aqui hoje.`]) : v('vazio', ['Hoje ainda não tem nada anotado.', 'O dia de hoje está em branco por aqui.', 'Ainda não recebi nada de hoje.', 'Vamos fechar o dia?', 'Um minutinho para as contas de hoje?', 'Como foi o dia no bolso?', 'Hora de esvaziar a memória.']);
  return `${v('ola', [`Oi, ${N}!`, `Olá, ${N}!`, `Boa noite, ${N}!`, `${N}, tudo bem?`, `Oi, ${N}, sou eu.`].map((x) => (D.partes(c.fuso).h < 18 ? x.replace('Boa noite', 'Oi') : x)))} ${comeco} ${v('perg', ['*Gastou ou recebeu alguma coisa?*', '*O que saiu ou entrou hoje?*', '*Teve algum gasto?*', '*Mercado, transporte, algum lanche?*', '*Passou o cartão ou fez algum Pix?*', '*Comprou alguma coisa hoje?*'])}\n\n${v('fim', ['Me conte tudo num áudio só. Se não teve nada, responda *nada hoje*.', 'Pode escrever do seu jeito ou mandar um áudio. Sem gastos? Responda *nada hoje*.', 'Mande os valores, mesmo aproximados. Se não gastou, responda *nada hoje*.', 'Foto do cupom também serve. Se passou em branco, responda *nada hoje*.', 'Exemplo: _padaria 12, uber 18_. Se não teve nada, responda *nada hoje*.', 'Leva menos de um minuto. Se não teve gasto, responda *nada hoje*.', 'Cada valor conta, até o cafezinho. Nada para anotar? Responda *nada hoje*.'])}${seg >= 2 && !outros ? `\n\n${v('seq', [`Vocês estão há ${seg} dias seguidos anotando.`, `Já são ${seg} dias seguidos. Vale manter.`, `${seg} dias sem falhar até ontem.`])}` : ''}${saida(m, hoje)}`;
}
/* Contas a vencer, para a mensagem da manhã */
function contas(m, o, hoje, f) {
  return `📌 *${vez(m, hoje, 'contas', ['Contas para ficar de olho', 'Contas chegando', 'O que vence por agora', 'Atenção a estas contas', 'Para não esquecer'])}*\n${o.map((x) => `• ${x.nome}, ${f(x.valor)}: ${x.data === hoje ? '*vence hoje*' : x.data < hoje ? 'venceu ontem' : `vence ${D.amigavel(x.data, hoje)}`}`).join('\n')}\n\n${vez(m, hoje, 'pagou', ['Quando pagar, me diga:', 'Pagou? Me avise assim:', 'Depois de pagar, mande:', 'Para dar baixa, responda:'])} _paguei ${o[0].nome.toLowerCase()}_.`;
}
const sumiu = (m, hoje) => `${abertura(m, hoje).trim()} ${vez(m, hoje, 'sumiu', ['Faz alguns dias que vocês não anotam nada. Me conte de uma vez só, num áudio: o que lembrar já ajuda.', 'Senti falta dos seus gastos por aqui. Mande o que lembrar, mesmo por cima.', 'Dá para retomar hoje: me diga os maiores gastos dos últimos dias e seguimos daí.'])}${saida(m, hoje)}`;
const fimTeste = (m, hoje, link) => vez(m, hoje, 'teste', [`${m.nome}, o teste de vocês termina amanhã. Para continuar de onde pararam: ${link}`, `Oi, ${m.nome}! Amanhã é o último dia do teste. Tudo o que anotaram fica guardado. Para seguir: ${link}`, `${m.nome}, falta um dia para o fim do teste. Se quiser continuar com tudo como está: ${link}`]);
/* Uma dica por dia. Primeiro o que os números mostram; sem novidade, um jeito de usar melhor */
const USOS = ['Mande a foto do cupom e eu anoto sozinha, com o valor e a categoria.', 'Errou um valor? Responda _era 115_ ou mande *editar*.', 'Pode falar num áudio só tudo o que gastou no dia. Eu separo cada coisa.', 'Tem um gasto que é só seu? Diga *particular*: _presente 150 particular_.', 'Quer saber se cabe no mês antes de comprar? Pergunte: _posso gastar 300 num tênis?_', 'Defina um teto e eu aviso antes de estourar: _limite de restaurante 400_.', 'Mande o PDF do extrato ou da fatura e eu anoto tudo de uma vez.', 'Dê um destino para o que sobra: _juntar 5 mil para viajar até dezembro_.', 'Mande *entradas* para ver de onde vem cada real do mês.', 'Mande *planilha* para receber tudo em Excel.', 'Eu também lembro de outras coisas: _me lembra de pagar o IPTU dia 20_.', 'Mande *conselho* para ver como a semana está indo e o próximo passo.', 'Compare os meses: _compara agosto com setembro_.', 'Mande *painel* para ver os gráficos no celular ou no computador.'];
function dica(m, hoje) {
  if (rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', `dicapainel:${m.id}`).changes) return 'Você tem um *painel* com tudo o que me contou: gráficos, contas e lançamentos, para conferir e ajustar. Mande *painel* e eu envio o link. Se tiver dificuldade para abrir, mande *como acessar o painel*.';
  const seg = D.segundaDaSemana(hoje); const d = an.dicas(m.casal_id).find((x) => x.chave !== 'vermelho' && !um('SELECT 1 FROM avisos_enviados WHERE chave=?', `dica:${m.id}:${x.chave}:${seg}`));
  if (d) { rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', `dica:${m.id}:${d.chave}:${seg}`); return `*${d.titulo}.* ${d.texto}`; }
  return vez(m, hoje, 'uso', USOS);
}
function manha(m, contas = '') {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso); const r = an.mes(c.id); const entra = dom.ocorrencias(c.id, hoje, hoje, 'receita').filter((x) => !x.paga);
  const v = (parte, xs) => vez(m, hoje, parte, xs); const N = m.nome; const dia = f(r.por_dia); const falta = f(-r.livre);
  const conta = !r.tem_renda ? v('sem', ['Me conte quanto entra por mês, _salário 4200 todo dia 5_, e eu digo quanto dá para gastar por dia.', 'Ainda não sei a renda de vocês. Me diga assim: _salário 4200 todo dia 5_. Aí eu calculo o gasto do dia.', 'Falta só a renda para eu calcular o limite do dia. Exemplo: _salário 4200 todo dia 5_.'])
    : r.livre > 0 ? v('livre', [`Hoje dá para gastar até *${dia}* e fechar ${r.nome} no azul.`, `O limite de hoje é *${dia}*. Assim ${r.nome} fecha no azul.`, `Para hoje, vocês têm *${dia}*.`, `Até *${dia}* hoje, e o mês segue no rumo.`, `Se o gasto de hoje ficar em *${dia}*, ${r.nome} fecha bem.`, `Restam ${f(r.livre)} em ${r.nome}: são *${dia}* por dia.`])
      : v('aperto', [`Faltam ${falta} para fechar ${r.nome}. Hoje, só o necessário.`, `${maius(r.nome)} está ${falta} acima do que entra. Vale segurar o que der hoje.`, `O mês passou ${falta} do que entra. O que puder esperar, deixe para depois.`]);
  return `${v('bom', [`Bom dia, ${N}! ☀️`, `Oi, ${N}, bom dia!`, `${N}, bom dia! ☕`, `Bom dia, ${N}!`, `Bom dia, ${N}! Vamos ao dia de hoje.`, `Olá, ${N}, bom dia! 🌤️`])}\n${conta}${contas ? `\n\n${contas}` : ''}${entra.length ? `\n\n💰 *${v('entra', ['Deve entrar hoje', 'Previsto para hoje', 'Hoje deve cair'])}:* ${entra.map((x) => `${x.nome} (${f(x.valor)})`).join(', ')}.` : ''}\n\n💡 ${v('dica', ['', 'Dica: ', 'Uma ideia: ', 'Vale saber: ', ''])}${dica(m, hoje)}${saida(m, hoje)}`;
}
/* "nada hoje", "só isso" */
function fechar(m) {
  const c = dom.casal(m.casal_id); const hoje = D.hoje(c.fuso); const xs = doDia(c, hoje); rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', chave(c.id, hoje)); const n = sequencia(c.id); const g = an.soma(xs.filter((x) => x.tipo === 'despesa'));
  return `${xs.length ? `Dia fechado: ${fmt(g, c.moeda)} em gastos do casal.` : 'Dia sem gastos. 👏'}${festa(n) ? `\n${festa(n)}` : n > 1 ? `\nVocês estão há ${n} dias seguidos anotando.` : ''}`;
}
const ultimaFoiLembrete = (m) => { const x = um("SELECT tipo, texto FROM mensagens WHERE membro_id=? AND direcao='saida' ORDER BY id DESC LIMIT 1", m.id); return !!x && x.tipo === 'aviso' && /nada hoje|só isso/.test(x.texto); };
module.exports = { vez, abertura, contas, sumiu, fimTeste, noite, manha, fechar, marco, sequencia, ultimaFoiLembrete };
