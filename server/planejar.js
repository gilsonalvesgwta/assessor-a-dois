/* Olhar para frente: quanto podemos gastar, "cabe no mês?", próximos 12 meses, divisão e reserva. Só contas, sem IA. */
const { um, rodar } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const an = require('./analise');
const mt = require('./metodo');
const sd = require('./saldos');
const ct = require('./cartoes');
const { Erro } = dom;
const maius = (s) => s[0].toUpperCase() + s.slice(1);

/* Gasto que varia, por mês: média dos três últimos meses fechados. Sem histórico, projeta o ritmo deste mês depois de uma semana */
function variaveis(casalId) {
  const c = dom.casal(casalId); const hoje = D.hoje(c.fuso); const mes = hoje.slice(0, 7); const pr = um("SELECT MIN(data) d FROM lancamentos WHERE casal_id=? AND tipo='despesa'", casalId).d; if (!pr) return { valor: 0, base: 'nada' };
  const total = (m, ate) => an.soma(an.lancs(casalId, m + '-01', ate || D.diaDoMes(m, 31)).filter(mt.eVariavel)); const fechados = [1, 2, 3].map((i) => D.somarMeses(mes, -i)).filter((m) => m > pr.slice(0, 7) || (m === pr.slice(0, 7) && +pr.slice(8) <= 5)); const vs = fechados.map((m) => total(m)).filter((v) => v > 0);
  if (vs.length) return { valor: Math.round(vs.reduce((a, b) => a + b, 0) / vs.length), base: vs.length === 1 ? 'mês passado' : `média de ${vs.length} meses` };
  const ini = pr > mes + '-01' ? pr : mes + '-01'; const dias = D.diferenca(ini, hoje) + 1; return dias >= 7 ? { valor: Math.round((total(mes, hoje) / dias) * 30), base: 'ritmo deste mês' } : { valor: 0, base: 'pouco' };
}
/* margem = o que sobra depois dos compromissos e do que é para guardar; sobra = depois também dos gastos do dia a dia */
function projecao(casalId, n = 12) {
  const c = dom.casal(casalId); const hoje = D.hoje(c.fuso); const v = variaveis(casalId); let acum = 0;
  const meses = Array.from({ length: n }, (_, i) => { const m = D.somarMeses(hoje.slice(0, 7), i); const r = an.mes(casalId, m); const dia = i ? v.valor : Math.round((v.valor / 30) * r.dias); const sobra = r.livre - dia; acum += sobra; return { mes: m, nome: D.nomeMes(m), entradas: r.entradas, contas: r.a_pagar, parcelas: r.programado, gasto: r.gasto, dizimo: r.dizimo ? r.dizimo.falta : 0, guardar: r.guardado + r.reservar, dia_a_dia: dia, margem: r.livre, sobra, acumulado: acum, atual: i === 0 }; });
  return { meses, variaveis: v, tem_renda: meses.some((x) => x.entradas > 0) };
}
/* Duas contas: pelo mês (o que entra e sai) e pelo dinheiro que está na conta agora */
function margem(casalId) {
  const r = an.mes(casalId); const s = sd.resumo(casalId); const contas = s.itens.filter((x) => x.tipo === 'conta'); let conta = null;
  if (contas.length) {
    const ks = ct.lista(casalId); const nomes = new Set(ks.map((k) => k.nome.toLowerCase())); const noCartao = (f) => f && (nomes.has(f.toLowerCase()) || (ks.length === 1 && f === 'credito')); const fim = D.diaDoMes(r.mes, 31);
    const prog = an.soma(an.lancs(casalId, D.somarDias(r.hoje, 1), fim).filter((l) => l.tipo === 'despesa' && !noCartao(l.forma))); const faturas = ct.emAberto(casalId, r.mes).reduce((t, f) => t + f.total, 0); const velho = contas.map((x) => x.data).sort()[0]; const diz = r.dizimo ? r.dizimo.falta : 0;
    conta = { saldo: s.conta, a_receber: r.a_receber, compromissos: r.a_pagar + prog + faturas + diz, faturas, reservar: r.reservar, livre: s.conta + r.a_receber - r.a_pagar - prog - faturas - diz - r.reservar, em: velho, velho: D.diferenca(velho, r.hoje) > 7 };
  }
  return { mes: r.nome, tem_renda: r.tem_renda, entradas: r.entradas, gasto: r.gasto, compromissos: r.a_pagar + r.programado + (r.dizimo ? r.dizimo.falta : 0), guardar: r.guardado + r.reservar, livre: r.livre, por_dia: r.por_dia, dias: r.dias, conta };
}
/* "Podemos comprar?" */
function simular(casalId, { nome = '', valor, parcelas = 1, entrada = 0 }) {
  if (!Number.isInteger(valor) || valor <= 0 || valor > 1e11) throw new Erro('Informe o valor da compra.'); const n = Math.min(60, Math.max(1, parseInt(parcelas, 10) || 1)); if (!Number.isInteger(entrada) || entrada < 0 || entrada >= valor) throw new Erro('A entrada precisa ser menor que o valor.');
  const pj = projecao(casalId, Math.min(24, Math.max(12, n))); if (!pj.tem_renda) return { falta_renda: true };
  const resto = valor - entrada; const parc = Math.ceil(resto / n); const f = (v) => fmt(v, dom.casal(casalId).moeda); const m0 = pj.meses[0]; const paga = (i) => (i === 0 ? entrada + parc : i < n ? parc : 0);
  const meses = pj.meses.slice(0, Math.min(n, 12)).map((x, i) => ({ mes: x.mes, nome: x.nome, antes: x.margem, depois: x.margem - paga(i), sobra: x.sobra - paga(i) })); const todosM = pj.meses.slice(0, n).map((x, i) => ({ ...x, d: x.margem - paga(i), s: x.sobra - paga(i) }));
  const ruim = todosM.find((x) => x.d < 0); const justo = todosM.find((x, i) => (i === 0 ? x.d < x.margem * 0.25 : x.s < 0)); const veredito = ruim ? 'nao' : justo ? 'aperta' : 'cabe';
  const texto = ruim ? (ruim.mes === m0.mes ? `Em ${m0.nome} vocês têm ${f(Math.max(0, m0.margem))} livres e a compra pede ${f(paga(0))}.` : `Neste mês passa, mas em ${ruim.nome} faltariam ${f(-ruim.d)}.`) : justo ? (justo.mes === m0.mes ? `Cabe, mas sobra pouco para o resto de ${m0.nome}: ${f(meses[0].depois)}.` : `Os compromissos fecham, mas em ${justo.nome} o dia a dia de vocês ficaria sem folga.`) : `Depois da compra ainda ficam ${f(meses[0].depois)} livres em ${m0.nome}.`;
  let ac = 0; let esperar = null; for (let i = 0; i < pj.meses.length; i++) { ac += pj.meses[i].sobra; if (ac >= valor) { esperar = i; break; } }
  const s = dom.metas(casalId).filter((x) => !x.realizada && x.por_mes && x.falta).sort((a, b) => (a.prazo < b.prazo ? -1 : 1))[0]; const reserva = dom.casal(casalId).guardar;
  return { nome: String(nome).slice(0, 60), valor, parcelas: n, parcela: parc, entrada, primeira: paga(0), margem: m0.margem, depois: meses[0].depois, meses, veredito, titulo: { cabe: 'Cabe no mês', aperta: 'Cabe, mas aperta', nao: 'Não cabe agora' }[veredito], texto, guardar: reserva, protegida: meses[0].depois >= 0 && reserva > 0, avista: n > 1 || entrada ? { depois: m0.margem - valor, cabe: m0.margem >= valor } : null, esperar, sonho: s ? { nome: s.nome, meses: Math.ceil(valor / s.por_mes) } : null, base: pj.variaveis.base };
}
/* Reserva: quantos meses de casa ela cobre */
const acharReserva = (casalId) => { const ms = dom.metas(casalId).filter((x) => !x.realizada); return ms.find((x) => x.reserva) || ms.find((x) => /reserva|emerg/i.test(x.nome)) || null; };
function reserva(casalId) {
  const custo = mt.renda(casalId).fixas + variaveis(casalId).valor; const x = acharReserva(casalId); const c = dom.casal(casalId);
  return { custo, meta: x, meses: x && custo ? Math.round((x.guardado / custo) * 10) / 10 : 0, opcoes: custo ? [3, 6, 12].map((n) => ({ meses: n, valor: Math.ceil((custo * n) / 10000) * 10000 })) : [], guardar: c.guardar };
}
function criarReserva(m, { valor, prazo = null, separar = false }) {
  if (!Number.isInteger(valor) || valor <= 0) throw new Erro('Informe o valor da reserva.'); const ja = acharReserva(m.casal_id); let x;
  if (ja) { if (prazo && !D.valida(prazo)) throw new Erro('Prazo inválido.'); rodar('UPDATE metas SET alvo=?, prazo=?, reserva=1 WHERE id=?', valor, prazo, ja.id); x = dom.metas(m.casal_id).find((y) => y.id === ja.id); } else { x = dom.criarMeta(m, { nome: 'Reserva de segurança', valor, prazo }); rodar('UPDATE metas SET reserva=1 WHERE id=?', x.id); }
  if (separar && x.por_mes) rodar('UPDATE casais SET guardar=MAX(guardar,?) WHERE id=?', x.por_mes, m.casal_id); return reserva(m.casal_id);
}
/* Quanto cada um põe, nos três jeitos */
function divisao(casalId, { rendas = null, despesas = null } = {}) {
  const c = dom.casal(casalId); const r = an.mes(casalId); const fixo = mt.renda(casalId).fixas + variaveis(casalId).valor; const ps = r.pessoas.map((p, i) => ({ id: p.id, nome: p.nome, lugar: p.lugar, renda: rendas && Number.isInteger(rendas[i]) && rendas[i] >= 0 ? rendas[i] : p.renda }));
  const total = Number.isInteger(despesas) && despesas >= 0 ? despesas : fixo; const soma = ps.reduce((t, p) => t + p.renda, 0); const a = soma && ps[0] ? Math.round((total * ps[0].renda) / soma) : Math.round(total / 2); const linha = (x) => ({ partes: [x, total - x], livre: ps.map((p, i) => p.renda - (i ? total - x : x)) });
  return { pessoas: ps, despesas: total, regra: c.divisao, metade: linha(Math.round(total / 2)), renda: { ...linha(a), pct: soma && ps[0] ? Math.round((ps[0].renda / soma) * 100) : 50 } };
}
function textoProjecao(m) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const p = projecao(c.id, 6); if (!p.tem_renda) return 'Para olhar os próximos meses, preciso saber quanto entra. Me diga assim: _salário 4200 todo dia 5_.';
  return `🔭 *Os próximos meses de vocês*\n\n${p.meses.map((x) => `• ${maius(x.nome)}: ${x.sobra >= 0 ? `sobram ${f(x.sobra)}` : `faltam *${f(-x.sobra)}*`}`).join('\n')}\n\nJá tirei contas fixas, parcelas, o que é para guardar${p.variaveis.valor ? ` e ${f(p.variaveis.valor)} por mês do dia a dia (${p.variaveis.base})` : ''}.${p.variaveis.valor ? '' : ' Ainda falta o gasto do dia a dia: ele entra quando houver uma semana de anotações.'} É uma estimativa: muda conforme vocês anotam.\n\nNo *painel*, em Planejar, aparecem os 12 meses.`;
}
function textoReserva(m) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const r = reserva(c.id); if (!r.custo) return 'Para calcular a reserva, preciso das contas fixas de vocês. Me diga assim: _aluguel 1500 todo dia 10_.';
  return r.meta ? `🛟 *${r.meta.nome}*: ${f(r.meta.guardado)} de ${f(r.meta.alvo)} (${r.meta.pct}%).\nA casa de vocês custa perto de ${f(r.custo)} por mês, então ela cobre *${String(r.meses).replace('.', ',')} ${r.meses === 1 ? 'mês' : 'meses'}*.${r.meta.por_mes ? `\nPara chegar na data: ${f(r.meta.por_mes)} por mês.` : ''}` : `🛟 A casa de vocês custa perto de *${f(r.custo)}* por mês. Uma reserva de 3 meses são ${f(r.opcoes[0].valor)}; de 6 meses, ${f(r.opcoes[1].valor)}.\n\nPara começar: _juntar ${Math.round(r.opcoes[0].valor / 100)} para reserva de emergência até dezembro_.`;
}
function textoDivisao(m) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const d = divisao(c.id); if (d.pessoas.length < 2) return 'A divisão aparece quando vocês dois estiverem aqui. Mande *convidar*.'; if (!d.despesas) return 'Ainda não sei quanto custa o mês de vocês. Me conte as contas fixas: _aluguel 1500 todo dia 10_.'; const [a, b] = d.pessoas;
  return `⚖️ *Como dividir ${f(d.despesas)} por mês*\n\n${a.renda + b.renda ? `*Pela renda* (${d.renda.pct}% e ${100 - d.renda.pct}%)\n• ${a.nome}: ${f(d.renda.partes[0])}\n• ${b.nome}: ${f(d.renda.partes[1])}\n\n` : ''}*Metade cada um*\n• ${a.nome}: ${f(d.metade.partes[0])}\n• ${b.nome}: ${f(d.metade.partes[1])}\n\nPara simular outros valores e escolher a regra, abra *Planejar* no *painel*.`;
}
module.exports = { variaveis, projecao, margem, simular, reserva, criarReserva, divisao, textoProjecao, textoReserva, textoDivisao };
