/* A conversa: recebe o que a pessoa mandou e devolve UMA resposta (cada mensagem a mais custa na API oficial). */
const { um, todos, rodar, transacao, cfg, registrar, agoraSql } = require('./db');
const { interpretar, acharNome, lerData, A_PAGAR, A_RECEBER } = require('./interprete');
const { semAcento, reconhecer, temTermo } = require('./categorias');
const { fmt, lerNumero } = require('./dinheiro');
const { canonico } = require('./telefone');
const D = require('./datas');
const dom = require('./dominio');
const an = require('./analise');
const ia = require('./ia');
const mt = require('./metodo');
const ct = require('./conteudo');
const imp = require('./importar');

const nomeCat = (casalId, ref, tipo) => dom.resolverCategoria(casalId, ref, tipo).nome;
const lista = (xs) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`;

function fraseLivre(casalId) {
  const m = an.mes(casalId); const f = (v) => fmt(v, dom.casal(casalId).moeda);
  if (!m.tem_renda) return `Em ${m.nome} vocês já gastaram ${f(m.gasto)}.`;
  if (m.livre < 0) return `⚠️ Faltam ${f(-m.livre)} para fechar ${m.nome}. Mande *dicas* e eu mostro por onde começar.`;
  return `Ainda dá para gastar *${f(m.livre)}* até o fim do mês${m.dias > 1 ? `, ${f(m.por_dia)} por dia` : ''}.`;
}

const PERGUNTAS = {
  renda: '*Quanto entra por mês para você, e em que dia?*\nExemplo: _salário 4200 todo dia 5_. Se recebe por semana: _900 toda sexta_.',
  contas: '*Quais são as contas fixas da casa?* Pode mandar tudo num áudio só.\nExemplo: _aluguel 1500 dia 10, luz 180 dia 15, internet 100 dia 20_.',
  dizimo: '*Vocês separam o dízimo?* Se sim, me diga a porcentagem, como _10%_. Ele vira a primeira linha do orçamento de vocês. Se não, responda _não_.',
  sonho: '*Qual sonho vocês querem realizar juntos?*\nExemplo: _juntar 5 mil para viajar até dezembro_.',
};
const PULAR = '\n\nSe preferir, responda *pular*.';
function boasVindas(m) {
  const c = dom.casal(m.casal_id);
  if (m.lugar === 2) { const p = dom.parceiro(m); return `Oi, ${m.nome}! Eu sou a ${cfg('assistente_nome')}. Agora você e ${p.nome} cuidam do dinheiro juntos por aqui.\n\nÉ só me contar o que gastou, por texto, áudio ou foto do cupom. Se for algo só seu, diga *particular*: ${p.nome} vê o valor, nunca o detalhe.\n\n${PERGUNTAS.renda}${PULAR}`; }
  return `Oi, ${m.nome}! Eu sou a ${cfg('assistente_nome')}, do ${cfg('produto_nome')}. Vou organizar o dinheiro de vocês dois por aqui: você me conta, eu cuido da planilha.\n\nSão ${c.fe ? 4 : 3} perguntas rápidas.\n\n${PERGUNTAS.renda}${PULAR}`;
}
function textoConvite(m) {
  const c = dom.casal(m.casal_id); if (dom.parceiro(m)) return `Você e ${dom.parceiro(m).nome} já estão conectados.`;
  const link = dom.linkConvite(c);
  return `💌 Encaminhe para o seu par entrar com você:\n${link || `Mande para este número a mensagem: *Entrar ${c.convite}*`}`;
}
const quandoReuniao = (c) => `${[0, 6].includes(c.reuniao_dia) ? 'todo' : 'toda'} ${D.DIAS[c.reuniao_dia]} às ${c.reuniao_hora}h`;
function proximaEtapa(m, atual) {
  atual = base(atual); const ordem = m.lugar === 2 ? ['renda'] : dom.casal(m.casal_id).fe ? ['renda', 'contas', 'dizimo', 'sonho'] : ['renda', 'contas', 'sonho'];
  const prox = ordem[ordem.indexOf(atual) + 1] || null;
  rodar('UPDATE membros SET etapa=? WHERE id=?', prox, m.id); m.etapa = prox;
  if (prox) return `${PERGUNTAS[prox]}${PULAR}`;
  const conv = m.lugar === 1 && !dom.parceiro(m) ? `\n\n${textoConvite(m)}` : '';
  return `Tudo pronto! ${fraseLivre(m.casal_id)}\n\nDaqui para frente, me mande cada gasto na hora: _mercado 85_, um áudio ou a foto do cupom.${m.lugar === 1 ? `\n\nUma vez por semana vocês fazem a *reunião* de 30 minutos. Está marcada para ${quandoReuniao(dom.casal(m.casal_id))}. Para mudar, me diga: _reunião quarta 20h_.` : ''}${conv}`;
}

/* ---------- execução das ações ---------- */
function executar(m, acoes, origem) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso); const partes = []; let mostraLivre = false;
  for (const a of acoes) {
    try {
      if (a.tipo === 'lancar') {
        const fat = !a.confirmada && a.lancamentos.find((i) => i.descricao === 'Fatura do cartão'); const nCartao = fat ? um("SELECT COUNT(*) n FROM lancamentos WHERE casal_id=? AND tipo='despesa' AND data>=? AND forma IS NOT NULL AND forma NOT IN ('pix','debito','dinheiro','boleto') AND forma NOT LIKE '%conta%' AND forma NOT LIKE '%bito%' AND forma NOT LIKE '%pix%' AND forma NOT LIKE '%dinheiro%' AND forma NOT LIKE '%boleto%'", c.id, D.somarDias(hoje, -40)).n : 0;
        if (nCartao >= 3) { dom.guardarPendencia(m, 'fatura', { itens: a.lancamentos }); partes.push(`Vocês já anotaram ${nCartao} compras no cartão neste período. Se eu lançar a fatura de ${f(fat.valor)}, o gasto conta duas vezes.\n\nLanço mesmo assim? Responda *sim* ou *não*.`); continue; }
        const r = lancarComContas(m, a.lancamentos, origem); partes.push(r); mostraLivre = true;
      } else if (a.tipo === 'pagar_conta') {
        const r = dom.pagarConta(m, a.conta_id, { valor: a.valor, origem }); dom.limparPendencia(m);
        partes.push(`✅ *${r.conta.nome}* de ${D.curta(r.competencia)} ${r.conta.tipo === 'receita' ? 'recebido' : 'paga'}: ${f(r.valor)}.`); mostraLivre = true;
      } else if (a.tipo === 'criar_conta') {
        const k = dom.criarConta(m, { tipo: a.tipo_conta, nome: a.nome, valor: a.valor, dia: a.dia, data: a.data, mes: a.mes || (a.frequencia === 'anual' ? +hoje.slice(5, 7) : null), frequencia: a.frequencia, categoria: a.categoria });
        if (k.frequencia === 'unica') {
          if (!a.data) dom.guardarPendencia(m, 'vencimento', { conta_id: k.id, nome: k.nome });
          partes.push(`${k.tipo === 'receita' ? '💰' : '📌'} *${k.nome}*: ${f(k.valor)}, ${k.tipo === 'receita' ? 'a receber' : 'em aberto'}${a.data ? `, ${k.tipo === 'receita' ? 'previsto para' : 'vence'} ${D.amigavel(k.inicio, hoje)}` : ''}${k.atualizada ? ' (atualizada)' : ''}.${a.data ? '' : `\n*${k.tipo === 'receita' ? 'Quando deve entrar' : 'Quando vence'}?* Responda só o dia, como _dia 10_.`}`); mostraLivre = !!a.data; continue;
        }
        const quando = k.frequencia === 'semanal' ? `toda ${D.DIAS[k.dia]}`.replace('toda sábado', 'todo sábado').replace('toda domingo', 'todo domingo') : k.frequencia === 'anual' ? `todo ano, dia ${k.dia}` : `todo dia ${k.dia}`;
        partes.push(`${k.tipo === 'receita' ? '💰' : '📌'} *${k.nome}*: ${f(k.valor)}, ${quando}${k.atualizada ? ' (atualizada)' : ''}.${a.sem_dia ? '\n*Que dia vence?* Usei o dia 10 por enquanto; responda só o dia, como _dia 5_.' : ''}`); if (a.sem_dia) dom.guardarPendencia(m, 'vencimento', { conta_id: k.id, nome: k.nome, mensal: true });
      } else if (a.tipo === 'criar_meta') {
        const x = dom.criarMeta(m, a); partes.push(`🎯 Meta criada: *${x.nome}*, ${f(x.alvo)}${x.prazo ? ` até ${D.nomeMes(x.prazo.slice(0, 7))} de ${x.prazo.slice(0, 4)}. São ${f(x.por_semana)} por semana` : ''}.\nQuando separarem algum valor, me diga: _guardei 200_.`);
      } else if (a.tipo === 'guardar') {
        const ms = dom.metas(c.id); const id = a.meta_id || (ms.length === 1 ? ms[0].id : null);
        if (!ms.length) partes.push(`Vocês ainda não têm uma meta. Me diga assim: _juntar 5 mil para viajar até dezembro_.`);
        else if (!id) { dom.guardarPendencia(m, 'escolher_meta', { valor: a.valor }); partes.push(`Para qual meta vão os ${f(a.valor)}?\n${ms.map((x) => `• ${x.nome}`).join('\n')}`); }
        else { const r = dom.guardar(m, id, a.valor); dom.guardarPendencia(m, 'ultimo', { aporte: r.lote }); const ds = mt.desafio(id); partes.push(`🎯 ${f(a.valor)} guardados para *${r.meta.nome}*. ${r.meta.falta ? `Vocês já têm ${f(r.meta.guardado)} (${r.meta.pct}%), faltam ${f(r.meta.falta)}.` : 'Meta completa. Parabéns para vocês dois! 🎉'}${ds ? `\n${r.riscados ? `Risquei ${r.riscados} ${r.riscados === 1 ? 'quadradinho' : 'quadradinhos'}` : 'Desafio dos 100 depósitos'}: ${ds.feitos} de 100.` : ''}`); }
      } else if (a.tipo === 'limite') {
        const k = dom.definirLimite(c.id, a.categoria, a.valor); const g = an.mes(c.id).limites.find((x) => x.id === k.id);
        partes.push(`Limite de *${k.nome}*: ${f(a.valor)} por mês. ${g ? `Neste mês já foram ${f(g.gasto)}.` : ''} Aviso quando chegar perto.`.replace('  ', ' '));
      } else if (a.tipo === 'lembrete') {
        const quando = D.instante(a.data, a.hora, c.fuso).slice(0, 19).replace('T', ' ');
        if (quando < agoraSql()) { partes.push('Esse horário já passou. Me diga outro dia ou hora.'); continue; }
        rodar('INSERT INTO lembretes(casal_id,membro_id,texto,quando) VALUES(?,?,?,?)', c.id, m.id, a.texto.slice(0, 200), quando); partes.push(`⏰ Combinado. ${D.amigavel(a.data, hoje).replace(/^./, (x) => x.toUpperCase())} às ${a.hora} eu lembro você: ${a.texto}.`);
      } else if (a.tipo === 'corrigir') {
        const r = dom.corrigir(m, a); partes.push(r ? `Corrigido: *${r.descricao}*, ${f(r.valor)}${r.particular ? ' (particular)' : ` em ${r.categoria}`}.` : 'Não achei um lançamento recente seu para corrigir. No painel dá para mudar qualquer um: mande *painel*.');
        mostraLivre = mostraLivre || (r && a.valor);
      } else if (a.tipo === 'desfazer') {
        const r = dom.desfazer(m); partes.push(r.length ? `Apagado: ${lista(r.slice(0, 5).map((x) => `${x.descricao} (${f(x.valor)})`))}${r.length > 5 ? ` e mais ${r.length - 5}` : ''}.` : 'Não há nada recente seu para apagar.');
      } else if (a.tipo === 'combinado') {
        rodar('INSERT INTO combinados(casal_id,semana,texto) VALUES(?,?,?)', c.id, D.segundaDaSemana(hoje), a.texto.slice(0, 300)); partes.push(`🤝 Combinado anotado: _${a.texto}_\nNa reunião eu pergunto se deu certo.`);
      } else if (a.tipo === 'consulta') partes.push(consultar(m, a));
      else if (a.tipo === 'painel') partes.push(`Seu painel, já com a entrada liberada por 30 minutos (não encaminhe este link):\n${dom.linkPainel(m)}`);
      else if (a.tipo === 'convidar') partes.push(textoConvite(m));
      else if (a.tipo === 'simular') partes.push(simular(c, a));
      else if (a.tipo === 'falta_nome') { dom.guardarPendencia(m, 'falta_nome', { valor: a.valor }); partes.push(`${f(a.valor)} de quê? Me diga só o que foi: _mercado_.`); }
      else if (a.tipo === 'falta_valor') { dom.guardarPendencia(m, 'falta_valor', { nome: a.nome, categoria: a.categoria }); partes.push(`Quanto foi *${a.nome}*? Me diga só o valor: _85_.`); }
      else if (a.tipo === 'nada_feito') { const k = acharNome(a.texto, dom.contexto(m).contas); partes.push(k ? `Certo, *${k.nome}* continua em aberto.` : 'Certo, não anotei nada.'); }
      else if (METODO[a.tipo]) partes.push(METODO[a.tipo](m, a, c, f));
      else if (a.tipo === 'conversar') partes.push(a.resposta);
      else if (a.tipo === 'ajuda') partes.push(AJUDA());
      else if (a.tipo === 'saudacao') partes.push(`Oi, ${m.nome}! ${fraseLivre(c.id)}\n\nMe conte um gasto ou mande *ajuda* para ver o que eu faço.`);
      else if (a.tipo === 'agradecimento') partes.push('Conta comigo. 💚');
      else if (['sim', 'nao', 'pular'].includes(a.tipo)) partes.push('Tudo certo. Quando quiser, me conte um gasto ou mande *resumo*.');
    } catch (e) { if (!(e instanceof dom.Erro)) throw e; partes.push(e.message); }
  }
  if (mostraLivre) partes.push(fraseLivre(c.id));
  // várias contas fixas seguidas ficam juntas, sem linhas em branco
  return partes.filter(Boolean).reduce((t, p, i) => t + (i === 0 ? '' : /^[📌💰]/u.test(p) && /^[📌💰]/u.test(partes[i - 1]) ? '\n' : '\n\n') + p, '');
}

/* "Posso gastar 300 num tênis?" Mostra como fica, sem anotar */
function simular(c, a) {
  const r = an.mes(c.id); const f = (v) => fmt(v, c.moeda); const coisa = a.nome ? ` com ${a.nome.toLowerCase()}` : ''; if (!r.tem_renda) return `Ainda não anotei: entendi que vocês estão pensando em gastar ${f(a.valor)}${coisa}. Me diga quanto entra por mês e eu respondo se cabe.`;
  const fica = r.livre - a.valor; const fim = `\n\nNão anotei nada. Quando comprar, me diga: _comprei_ e o valor.`; const parc = a.parcelas > 1 ? ` (a parcela deste mês)` : '';
  if (fica < 0) return `Neste mês não cabe. Sobram ${f(Math.max(0, r.livre))} e ${f(a.valor)}${parc}${coisa} deixaria faltando ${f(-fica)}.${fim}`;
  return `Cabe. Sobram ${f(r.livre)}; depois de gastar ${f(a.valor)}${parc}${coisa} ficam *${f(fica)}*${r.dias > 1 ? `, ${f(Math.floor(fica / r.dias))} por dia até o fim do mês` : ''}.${fim}`;
}

/* Se o gasto for de uma conta fixa cadastrada, dá baixa nela em vez de contar duas vezes */
function lancarComContas(m, itens, origem) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const ctx = dom.contexto(m); const hoje = ctx.hoje; const resto = []; const linhas = [];
  dom.limparPendencia(m);
  const abertas = dom.ocorrencias(c.id, D.somarDias(hoje, -20), D.somarDias(hoje, 12)).filter((o) => !o.paga);
  for (const i of itens) {
    let conta = null;
    if ((i.parcelas || 1) === 1 && !i.particular) {
      const cand = ctx.contas.filter((k) => k.tipo === i.tipo && abertas.some((o) => o.conta_id === k.id) && (i.tipo === 'despesa' || !k.membro_id || k.membro_id === m.id));
      conta = i.tipo === 'despesa' ? cand.find((k) => semAcento(k.nome) === semAcento(i.descricao)) : acharNome(semAcento(i.descricao), cand) || (i.categoria && i.categoria.chave === 'salario' && cand.length === 1 ? cand[0] : null);
    }
    if (conta) { const r = dom.pagarConta(m, conta.id, { valor: i.valor, origem }); linhas.push(`✅ *${conta.nome}* ${i.tipo === 'receita' ? 'recebido' : 'paga'}: ${f(i.valor)}`); } else resto.push(i);
  }
  if (resto.length) {
    const repetidos = resto.filter((i) => i.tipo === 'despesa' && !i.particular && um('SELECT 1 FROM lancamentos l JOIN categorias k ON k.id=l.categoria_id WHERE l.casal_id=? AND l.membro_id<>? AND l.valor=? AND l.data=? AND l.particular=0 AND l.categoria_id=?', c.id, m.id, i.valor, i.data, dom.resolverCategoria(c.id, i.categoria, 'despesa').id));
    dom.lancar(m, resto, origem);
    for (const i of resto) {
      const cat = i.particular ? 'particular' : nomeCat(c.id, i.categoria, i.tipo);
      const n = i.parcelas || 1; const dia = i.data !== hoje ? `, ${D.amigavel(i.data, hoje)}` : '';
      linhas.push(`${i.tipo === 'receita' ? '💰' : i.particular ? '🔒' : '✅'} *${i.descricao || cat}*: ${f(i.valor)}${n > 1 ? ` em ${n}x de ${f(Math.floor(i.valor / n))}` : ''}${semAcento(cat) !== semAcento(i.descricao) ? ` · ${cat}` : ''}${dia}`);
    }
    if (resto.some((i) => i.descricao === 'Fatura do cartão')) linhas.push('\nSe vocês já anotam cada compra do cartão, responda *desfazer* para não contar duas vezes.');
    const extra = resto.find((i) => i.tipo === 'receita' && i.categoria && i.categoria.chave === 'extra'); if (extra) linhas.push('\nNa reunião, decidam juntos quanto disso vai para os sonhos.');
    if (repetidos.length) linhas.push(`\n${dom.parceiro(m).nome} já anotou ${f(repetidos[0].valor)} igual a este. Se for o mesmo gasto, responda *desfazer*.`);
    const ids = new Set(resto.filter((i) => i.tipo === 'despesa' && !i.particular).map((i) => dom.resolverCategoria(c.id, i.categoria, 'despesa').id));
    for (const l of an.mes(c.id).limites) if (ids.has(l.id) && l.pct >= 80) linhas.push(`\n⚠️ ${l.nome}: ${f(l.gasto)} de ${f(l.limite)} (${l.pct}% do limite).`);
  }
  const pl = mt.plano(c.id, D.segundaDaSemana(hoje));
  if (pl.limite && resto.some((i) => i.tipo === 'despesa' && (i.parcelas || 1) === 1 && i.data >= D.segundaDaSemana(hoje))) { const s = mt.semana(c.id, pl.semana); linhas.push(`\n${s.dentro ? 'Na semana' : '⚠️ Passou do limite da semana'}: ${f(s.variaveis)} de ${f(s.limite)}.`); }
  if (c.dizimo && itens.some((i) => i.tipo === 'receita')) linhas.push(`Dízimo (${c.dizimo}%): ${f(Math.round((an.soma(itens.filter((i) => i.tipo === 'receita')) * c.dizimo) / 100))}. Já separei da conta de vocês; quando entregar, me diga: _dízimo_ e o valor.`);
  if (linhas.length > 14) return `✅ ${itens.length} lançamentos anotados, ${f(an.soma(itens.filter((i) => i.tipo === 'despesa')))} em gastos.`;
  return linhas.join('\n');
}

function resumoTexto(m, p) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const xs = an.lancs(c.id, p.de, p.ate).filter((l) => l.data <= D.hoje(c.fuso)); const g = xs.filter((l) => l.tipo === 'despesa'); const e = an.soma(xs.filter((l) => l.tipo === 'receita'));
  if (!xs.length) return `Não há lançamentos ${p.nome}.`;
  const cats = an.porCategoria(g).slice(0, 6); const total = an.soma(g);
  return `📊 *Vocês ${p.nome}*\nGastos: *${f(total)}*${e ? `\nEntradas: ${f(e)}` : ''}\n\n${cats.map((k) => `• ${k.nome}: ${f(k.total)} (${Math.round((k.total / total) * 100)}%)`).join('\n')}${p.mes ? `\n\n${fraseLivre(c.id)}` : ''}`;
}
function consultar(m, a) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso);
  const p = a.periodo || { nome: 'neste mês', de: hoje.slice(0, 7) + '-01', ate: D.diaDoMes(hoje.slice(0, 7), 31), mes: true };
  if (a.assunto === 'livre') {
    const r = an.mes(c.id); if (!r.tem_renda) return `Para calcular quanto sobra, preciso saber quanto entra. Me diga assim: _salário 4200 todo dia 5_.\n\n${fraseLivre(c.id)}`;
    const l = [`Entra no mês: ${f(r.entradas)}`, `Já gastaram: ${f(r.gasto)}`]; if (r.a_pagar) l.push(`Contas a pagar: ${f(r.a_pagar)}`); if (r.programado) l.push(`Parcelas até o fim do mês: ${f(r.programado)}`); if (r.guardado + r.reservar) l.push(`Para os sonhos: ${f(r.guardado + r.reservar)}`);
    return `${fraseLivre(c.id)}\n\n${l.join('\n')}`;
  }
  if (a.assunto === 'contas') {
    const o = dom.ocorrencias(c.id, D.somarDias(hoje, -30), D.somarDias(hoje, 30), 'despesa').filter((x) => !x.paga); if (!o.length) return dom.contexto(m).contas.some((k) => k.tipo === 'despesa') ? 'Nenhuma conta em aberto para os próximos 30 dias. 👏' : 'Vocês ainda não cadastraram contas fixas. Me diga assim: _aluguel 1500 todo dia 10_.';
    return `📌 *Contas em aberto: ${f(an.soma(o))}*\n${o.slice(0, 12).map((x) => `• ${x.data < hoje ? '⚠️ venceu' : D.curta(x.data)}${x.data < hoje ? ' ' + D.curta(x.data) : ''}: ${x.nome}, ${f(x.valor)}`).join('\n')}\n\nPagou? Me diga: _paguei ${o[0].nome.toLowerCase()}_.`;
  }
  if (a.assunto === 'metas') { const ms = dom.metas(c.id); return ms.length ? `🎯 *Sonhos de vocês*\n${ms.map((x) => `• ${x.nome}: ${f(x.guardado)} de ${f(x.alvo)} (${x.pct}%)${x.por_mes ? `, ${f(x.por_mes)} por mês até ${D.nomeMes(x.prazo.slice(0, 7))}` : ''}`).join('\n')}` : 'Vocês ainda não têm uma meta. Me diga assim: _juntar 5 mil para viajar até dezembro_.'; }
  if (a.assunto === 'limites') { const l = an.mes(c.id).limites; return l.length ? `*Limites do mês*\n${l.map((x) => `• ${x.nome}: ${f(x.gasto)} de ${f(x.limite)} (${x.pct}%)`).join('\n')}` : 'Vocês ainda não definiram limites. Me diga assim: _limite de restaurante 400_.'; }
  if (a.assunto === 'parcelas') { const ps = an.parcelas(c.id, hoje).map((x) => dom.mascarar(x, m.id)); return ps.length ? `💳 *Parcelas em aberto: ${f(an.soma(ps, (x) => x.falta))}*\n${ps.slice(0, 12).map((x) => `• ${x.descricao}: faltam ${x.restantes} de ${f(x.valor)}, até ${D.nomeMes(x.fim.slice(0, 7))}`).join('\n')}` : 'Nenhuma compra parcelada em aberto.'; }
  if (a.assunto === 'pessoas') {
    const g = an.lancs(c.id, p.de, p.ate).filter((l) => l.tipo === 'despesa' && l.data <= hoje); const ms = dom.membros(c.id);
    const t = ms.map((x) => { const meu = g.filter((l) => l.membro_id === x.id); return `• ${x.nome} pagou ${f(an.soma(meu))}, sendo ${f(an.soma(meu.filter((l) => l.particular)))} particular`; }).join('\n');
    const ac = p.mes ? an.mes(c.id).acerto : null; return `👫 *Quem pagou o quê ${p.nome}*\n${t}${ac && ac.valor > 100 ? `\n\nPela divisão que vocês escolheram (${ac.regra === 'renda' ? 'proporcional à renda' : 'metade para cada um'}), ${ac.de} acerta ${f(ac.valor)} com ${ac.para}.` : ''}`;
  }
  if (a.assunto === 'categoria' && a.categoria) {
    const k = dom.resolverCategoria(c.id, a.categoria, 'despesa'); const g = an.lancs(c.id, p.de, p.ate).filter((l) => l.categoria_id === k.id && !l.particular && l.data <= hoje);
    if (!g.length) return `Nada em *${k.nome}* ${p.nome}.`;
    return `*${k.nome}* ${p.nome}: *${f(an.soma(g))}* em ${g.length} ${g.length === 1 ? 'gasto' : 'gastos'}.${k.limite && p.mes ? ` O limite é ${f(k.limite)}.` : ''}\n${g.slice(0, 5).map((l) => `• ${D.curta(l.data)} ${l.descricao}, ${f(l.valor)}`).join('\n')}`;
  }
  if (a.assunto === 'dicas') { const ds = an.dicas(c.id).slice(0, 3); return ds.length ? `💡 *Por onde começar*\n\n${ds.map((d) => `*${d.titulo}*\n${d.texto}`).join('\n\n')}` : 'Ainda tenho pouca informação para uma dica que valha a pena. Continue anotando os gastos por alguns dias e eu volto com sugestões.'; }
  if (a.assunto === 'conversa') return iniciarReuniao(m);
  return resumoTexto(m, p);
}
/* ---------- reunião semanal guiada ----------
   Um passo por mensagem. Quem mudar de assunto no meio é atendido e a pergunta volta. */
function passosReuniao(m, d) {
  const c = dom.casal(m.casal_id); const r = mt.reuniao(m); const p = [];
  if (!r.primeira) { p.push('deu_certo', 'escapou'); if (r.tras.combinados.some((x) => x.cumprido === null)) p.push('cumprido'); }
  if (r.metas.length) p.push('projeto', 'guardar'); p.push('limite', 'combinado', 'paz'); return p;
}
function perguntaReuniao(m, d) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const r = mt.reuniao(m); const sg = r.frente.sugestao;
  if (d.passo === 'deu_certo') return '*O que deu certo nesta semana?*';
  if (d.passo === 'escapou') return `*Onde o dinheiro escapou sem vocês perceberem?*${r.tras.onde.length ? `\nO que mais pesou: ${lista(r.tras.onde.slice(0, 3).map((k) => `${k.nome.toLowerCase()} (${f(k.total)})`))}.` : ''}`;
  if (d.passo === 'cumprido') return `*Vocês cumpriram o combinado?*\n_${r.tras.combinados.find((x) => x.cumprido === null).texto}_\nResponda _sim_ ou _não_.`;
  if (d.passo === 'projeto') return `Agora, olhar para frente.\n\n*Para qual sonho vocês vão guardar na semana?*\n${r.metas.filter((x) => x.falta).slice(0, 6).map((x, i) => `${i + 1}. ${x.nome}${x.por_semana ? ` (${f(x.por_semana)} por semana)` : ''}`).join('\n')}`;
  if (d.passo === 'guardar') { const x = r.metas.find((y) => y.id === d.meta_id); return `*Quanto vão guardar${x ? ` para ${x.nome}` : ''} nesta semana?*${x && x.por_semana ? `\nPara chegar na data, a conta pede ${f(x.por_semana)}. Pode ser mais ou menos: vale o que cabe na semana de vocês.` : ''}`; }
  if (d.passo === 'limite') {
    const oque = 'mercado, delivery, lazer e combustível'; let s = '';
    if (sg.motivo === 'renda') s = 'Ainda não sei quanto entra por mês, por isso não consigo sugerir.'; else if (sg.motivo === 'fixas') s = 'As contas fixas passam do que entra. Vale olhar uma por uma no painel.'; else if (sg.motivo === 'metas') s = `As metas pedem mais do que cabe: sem elas sobrariam ${f(sg.sem_metas)} por semana. Aumentem o prazo ou reduzam o valor de alguma.`; else s = `Minha sugestão: *${f(sg.valor)}*, o que sobra depois ${c.dizimo ? 'do dízimo, ' : ''}das contas fixas e dos sonhos.`;
    return `*Qual o limite da semana para ${oque}?*\n${s}${sg.comeco ? '\nNas duas primeiras semanas, se preferirem, só anotem tudo e respondam _pular_.' : ''}`;
  }
  if (d.passo === 'combinado') return '*Qual é o combinado da semana?* Uma ação concreta, como _sem delivery até sexta_ ou _levar marmita 3 dias_.';
  return `Fechamento. Cada um diz ao outro *um agradecimento*.\n\nPergunta da semana, para os dois responderem com calma:\n💬 _${r.pergunta.texto}_${c.fe ? '\n\nTerminem entregando a semana e os sonhos a Deus, em oração.' : ''}\n\n*De 0 a 10, quanta paz você sentiu com o dinheiro nesta semana?*`;
}
function iniciarReuniao(m) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const r = mt.reuniao(m); const passos = passosReuniao(m); const d = { passo: passos[0], passos, tras: r.tras.semana, frente: r.frente.semana, meta_id: null, inicio: Date.now() };
  dom.guardarPendencia(m, 'reuniao', d); const abre = r.primeira ? '☕ *Primeira reunião de vocês*\nAinda não há semana para olhar. Vamos planejar a próxima.' : `☕ *Reunião da semana* (${D.curta(r.tras.semana)} a ${D.curta(r.tras.fim)})\nAqui ninguém acusa ninguém: vocês dois contra o problema.\n\n${linhasSemana(r.tras, f)}\n\nSe faltou anotar algo, me mande agora mesmo.`;
  return `${abre}\n\n${perguntaReuniao(m, d)}\n\nResponda *pular* para seguir ou *parar* para sair.`;
}
/* Repetição curta da pergunta, depois de outro assunto */
function perguntaCurta(m, d) { const t = perguntaReuniao(m, d).replace(/^Agora, olhar para frente\.\n\n/, ''); const n = t.match(/\*[^*]+\*/g) || [t]; return ['projeto', 'cumprido'].includes(d.passo) ? t : d.passo === 'paz' ? n.pop() : n[0]; }
/* "viagem" encontra o sonho "Viajar" */
function acharSonho(t, ms) { const raiz = (w) => w.slice(0, 4).replace(/j$/, 'g'); const ps = t.split(/\s+/).filter((w) => w.length > 3).map(raiz); return acharNome(t, ms) || ms.find((y) => semAcento(y.nome).split(/\s+/).some((w) => w.length > 3 && ps.includes(raiz(w)))) || null; }
const COMANDOS = new Set(['lancar', 'pagar_conta', 'criar_conta', 'criar_meta', 'guardar', 'consulta', 'painel', 'ajuda', 'desfazer', 'convidar', 'lembrete', 'corrigir', 'simular', 'limite', 'limite_semana', 'projeto_semana', 'marcar_reuniao', 'nota_paz', 'combinado', 'jornada', 'feito', 'acordos', 'dizimo', 'primicia', 'pergunta', 'nosso_ano', 'situacao', 'reuniao']);
/* Lê a resposta do passo. Devolve null quando o que foi dito não responde à pergunta. */
function respostaReuniao(m, d, texto, t, t0) {
  const c = dom.casal(m.casal_id); const aceita = t0 === 'sim' || /^(a |usa a |pode ser a )?sugestao$|^(pode ser|essa|esse|isso|fechado)$/.test(t); const palavras = t.split(/\s+/).length;
  const numero = () => { const n = palavras <= 7 && t.match(/\d[\d.,]*(\s*mil\b)?/g); return n && n.length === 1 && !/\d\s*(h|hs|horas|dias?|%)\b/.test(t) ? lerNumero(n[0], c.moeda) : null; };
  if (d.passo === 'cumprido') return /^(sim|s|cumprimos|conseguimos|deu certo|claro)\b/.test(t) ? { v: 1 } : /^(nao|n|mais ou menos|quase|falhamos)\b/.test(t) ? { v: 0 } : null;
  if (d.passo === 'projeto') { const ms = dom.metas(c.id).filter((x) => x.falta && !x.realizada); const x = /^\d{1,2}$/.test(t) ? ms[+t - 1] : palavras > 6 ? null : acharSonho(t, ms) || (aceita && ms.length === 1 ? ms[0] : null); return x ? { v: x.id } : null; }
  if (d.passo === 'guardar') { if (!aceita && t0 && COMANDOS.has(t0) && t0 !== 'guardar' || /^(ja )?(guardei|guardamos)\b/.test(t)) return null; const x = dom.metas(c.id).find((y) => y.id === d.meta_id); const v = numero() || (aceita && x ? x.por_semana : null); return v ? { v } : null; }
  if (d.passo === 'limite') { if (!aceita && t0 && COMANDOS.has(t0) && !['limite_semana', 'limite'].includes(t0)) return null; const v = numero() || (aceita ? mt.limiteSugerido(c.id, d.frente).valor : null); return v ? { v } : null; }
  if (d.passo === 'paz') { if (t0 && COMANDOS.has(t0) && t0 !== 'nota_paz') return null; const n = palavras <= 6 && t.match(/(?:^|\s)(10|\d)(?:[.,]\d)?(?=\s|$|\/)/); return n && !/\d\s*(dias?|h|reais)\b/.test(t) ? { v: +n[1] } : null; }
  return COMANDOS.has(t0) && !(d.passo === 'combinado' && t0 === 'combinado') && !(t0 === 'situacao' && d.passo !== 'combinado') ? null : { v: texto }; // passos de texto livre
}
async function seguirReuniao(m, texto, ctx, lido, pend, origem) {
  const c = ctx.casal; const f = (v) => fmt(v, c.moeda); const d = pend.dados; const t = semAcento(texto).trim().replace(/[!.?]+$/, ''); const a0 = lido.acoes[0]; const t0 = a0 && (lido.certeza === 'alta' || a0.tipo === 'situacao') ? a0.tipo : null;
  if (/^(parar|sair|encerrar|cancelar|chega|depois)$/.test(t)) { dom.limparPendencia(m); return 'Paramos por aqui. O que já responderam está guardado. Para voltar, mande *reunião*.'; }
  if (t0 === 'pausa') return executar(m, lido.acoes, origem);
  const pula = (['pular', 'nao'].includes(t0) || /^(nada|nenhum|nenhuma|nao sei|sei la)$/.test(t)) && d.passo !== 'cumprido'; const r = pula ? null : respostaReuniao(m, d, texto, t, t0); let eco = '';
  if (!pula && !r) { // não respondeu: atende o outro assunto e repete a pergunta uma vez
    if (t0 === 'reuniao') return iniciarReuniao(m);
    if (COMANDOS.has(t0)) { const dito = executar(m, lido.acoes, origem); const nova = dom.pendencia(m); if (nova && /^(vencimento|escolher_meta|fatura|falta_)/.test(nova.tipo)) return `${dito}\n\nDepois, para voltar à reunião, mande *reunião*.`; dom.guardarPendencia(m, 'reuniao', d); return `${dito}\n\n☕ Voltando à reunião: ${perguntaCurta(m, d)}`; }
    if (!d.erro) { d.erro = true; dom.guardarPendencia(m, 'reuniao', d); return `Não entendi como resposta. ${perguntaCurta(m, d)}\n\nSe preferir, responda *pular*.`; }
    eco = 'Vamos seguir; dá para completar depois no painel.';
  }
  delete d.erro;
  if (r) {
    if (d.passo === 'deu_certo' || d.passo === 'escapou') mt.salvarPlano(c.id, d.tras, { [d.passo]: r.v });
    else if (d.passo === 'cumprido') { rodar('UPDATE combinados SET cumprido=? WHERE casal_id=? AND semana=? AND cumprido IS NULL', r.v, c.id, d.tras); eco = r.v ? 'Muito bom. Palavra cumprida.' : 'Tudo bem. O próximo pode ser menor e mais fácil de cumprir.'; }
    else if (d.passo === 'projeto') { d.meta_id = r.v; mt.salvarPlano(c.id, d.frente, { meta_id: r.v }); }
    else if (d.passo === 'guardar') { mt.salvarPlano(c.id, d.frente, { guardar: r.v }); eco = `Combinado: ${f(r.v)}.`; }
    else if (d.passo === 'limite') { mt.salvarPlano(c.id, d.frente, { limite: r.v }); eco = `Limite da semana: ${f(r.v)}. Eu mostro quanto resta a cada gasto.`; }
    else if (d.passo === 'combinado') { const txt = texto.replace(/^\s*(combinamos|combinado)( que|:)?\s*/i, '').trim(); rodar('INSERT INTO combinados(casal_id,semana,texto) VALUES(?,?,?)', c.id, d.frente, (txt[0] || '').toUpperCase() + txt.slice(1, 300)); }
    else if (d.passo === 'paz') mt.darNota(m, r.v, d.tras);
  } else if (d.passo === 'projeto') d.passos = d.passos.filter((x) => x !== 'guardar');
  const prox = d.passos[d.passos.indexOf(d.passo) + 1];
  if (prox) { d.passo = prox; dom.guardarPendencia(m, 'reuniao', d); return `${eco ? eco + '\n\n' : ''}${perguntaReuniao(m, d)}`; }
  dom.limparPendencia(m); mt.salvarPlano(c.id, d.tras, { feita: true }); const w = mt.semana(c.id, d.frente); const par = dom.parceiro(m);
  const plano = [w.projeto ? `🎯 ${w.projeto}${w.guardar ? `: guardar ${f(w.guardar)}` : ''}` : '', w.limite ? `🛒 Limite de gastos variáveis: ${f(w.limite)}` : '', w.combinados[0] ? `🤝 ${w.combinados[0].texto}` : ''].filter(Boolean).join('\n');
  if (par && par.telefone) { const txt = `☕ *Reunião feita.* O plano da semana:\n${plano || 'Sem plano definido.'}\n\nE a sua nota de paz com o dinheiro, de 0 a 10? Responda assim: _nota de paz 8_.`; require('./canais').enfileirar(par, txt); rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,tipo,texto) VALUES(?,?,?,?,?,?,?)', c.id, par.id, par.telefone, cfg('canal'), 'saida', 'aviso', txt); }
  return `✅ *Reunião feita. Parabéns para vocês dois.*\n\nO plano da semana:\n${plano || 'Sem plano definido por enquanto.'}\n\nA próxima é ${quandoReuniao(c)}.`;
}

/* ---------- comandos do método ---------- */
function textoSituacao(s) { return `*${s.titulo}*\n${s.acontece}\n\nUm jeito de começar a conversa:\n_${s.fala}_\n\n*Caminho:* ${s.caminho}\n\nEscolham uma hora calma. Se esquentar, qualquer um diz *pausa*.`; }
function textoDia(m, n) {
  const d = ct.DIAS[n - 1]; const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); let extra = '';
  if (d.mostra === 'fase') { const x = mt.fase(c.id); extra = `\n\nA fase de vocês hoje: *${x.nome}*. ${x.texto}`; }
  if (d.mostra === 'dizimo') { const r = mt.renda(c.id); extra = r.valor ? `\n\nPara a renda de vocês, 10% são ${f(Math.round(r.valor / 10))} por mês. Se decidirem, me diga: _nosso dízimo é 10%_.` : ''; }
  if (d.mostra === 'primicia') { const p = mt.primicia(c.id); extra = p.valor ? `\n\nA primícia de vocês seria *${f(p.valor)}*: ${p.como}.` : ''; }
  if (d.mostra === 'antes') { const a = (mt.jornada(m).respostas[1] || {}); extra = a.retrato || a.nota_paz !== undefined ? `\n\nNo Dia 1 você escreveu: _${a.retrato || 'sem frase'}_${a.nota_paz !== undefined ? `. Nota de paz: ${a.nota_paz}` : ''}. E hoje?` : ''; const cv = mt.convites(); if (cv.aula) extra += `\n\nAula ao vivo: como construir patrimônio usando o crédito de forma inteligente. ${cv.aula}`; }
  return `✨ *Dia ${n} de 7. ${d.titulo}*\n\n${d.gancho}\n\n${d.ideia.join('\n')}\n\n_${d.verso[1]}_\n${d.verso[0]}${extra}\n\n*Atividade de hoje: ${d.atividade.toLowerCase()}*\n${d.campos.map(([, q]) => `• ${q}`).join('\n')}${d.paz ? '\n• Sua nota de paz com o dinheiro, de 0 a 10' : ''}\n\nResponda com calma no painel, em *7 dias* (só você vê). Quando terminar, me mande *feito*.`;
}
const METODO = {
  reuniao: (m) => iniciarReuniao(m),
  marcar_reuniao: (m, a, c) => { const h = a.hora !== null && a.hora >= 6 && a.hora <= 22 ? a.hora : c.reuniao_hora; rodar('UPDATE casais SET reuniao_dia=?, reuniao_hora=? WHERE id=?', a.dia, h, c.id); return `☕ Reunião marcada: ${quandoReuniao({ reuniao_dia: a.dia, reuniao_hora: h })}. Eu chamo vocês dois.`; },
  nota_paz: (m, a) => { const n = mt.darNota(m, a.valor); const p = dom.parceiro(m); return `Anotado: *${n}* de paz nesta semana.${n <= 4 ? ' Obrigada por ser sincero. Levem isso para a conversa: o que tirou a paz de vocês?' : n >= 8 ? ' Que bom. O que ajudou? Vale repetir.' : ''}${p ? '' : ''}`; },
  pausa: () => '⏸️ *Pausa.* Está tudo bem parar.\n\nVocês estão do mesmo lado. O problema é o problema, não a pessoa.\n\nNada de decidir com raiva. Respirem, façam outra coisa e voltem a este assunto em até 24 horas. Se quiser, me diga: _me lembra de conversar amanhã às 20h_.',
  pergunta: (m) => { const p = mt.reuniao(m).pergunta; return `💬 *Pergunta da semana* (${p.tema.toLowerCase()})\n\n_${p.texto}_\n\nOs dois respondem. Quem não estiver falando só escuta. Não existe resposta certa.`; },
  nosso_ano: (m, a, c, f) => { const y = mt.ano(c.id, D.hoje(c.fuso).slice(0, 4)); const vs = y.meses.filter((x) => x.entrou || x.saiu || x.guardado || x.paz !== null); if (!vs.length) return 'O ano de vocês começa a aparecer aqui depois dos primeiros lançamentos.'; return `📖 *Nosso ano, ${y.ano}*\nGuardado: *${f(y.total.guardado)}*${y.total.paz !== null ? `\nNota de paz média: ${String(y.total.paz).replace('.', ',')}` : ''}\n${y.total.sobrou >= 0 ? 'Sobrou' : 'Faltou'}: ${f(Math.abs(y.total.sobrou))}\n\n${vs.slice(-6).map((x) => `• ${x.nome}: guardaram ${f(x.guardado)}${x.paz !== null ? `, paz ${String(x.paz).replace('.', ',')}` : ''}`).join('\n')}${y.padroes[0] ? `\n\n*${y.padroes[0].titulo}.* ${y.padroes[0].texto}` : ''}\n\nO ano inteiro está no painel: mande *painel*.`; },
  jornada: (m, a, c) => { if (!c.fe) return 'Os 7 dias são de princípios bíblicos sobre dinheiro. Para receber, ligue o conteúdo de fé em Ajustes, no painel.'; mt.comecarJornada(c.id); const j = mt.jornada(m); const n = Array.from({ length: j.liberado }, (_, i) => i + 1).find((x) => !j.feitos.includes(x)); return n ? textoDia(m, n) : j.liberado < 7 ? `Você está em dia. O dia ${j.liberado + 1} chega amanhã de manhã.` : 'Você completou os 7 dias. 💚 Tudo o que escreveu está no painel, em *7 dias*.'; },
  feito: (m, a, c) => { const j = mt.jornada(m); const n = Array.from({ length: j.liberado }, (_, i) => i + 1).find((x) => !j.feitos.includes(x)); if (!n) return 'Tudo certo por aqui. 💚'; mt.salvarDia(m, n, {}, true); return n === 7 ? '✨ *Você completou os 7 dias.* Obrigada por caminhar até aqui.\n\nAgora é o básico bem feito: anotar todo dia e a reunião toda semana.' : `✨ Dia ${n} concluído. ${n < j.liberado ? 'Mande *7 dias* para o próximo.' : `Amanhã: _${ct.DIAS[n].titulo}_.`}`; },
  acordos: (m, a, c, f) => { const ac = c.acordos.itens || {}; const vs = ct.ACORDOS.filter((x) => ac[x.id] && ac[x.id].sim && (c.fe || !x.fe)); return vs.length ? `🤝 *Combinados do Casal*\n${c.acordos.proposito ? `Nosso dinheiro existe para: _${c.acordos.proposito}_\n` : ''}\n${vs.map((x) => `• ${fraseAcordo(x, ac[x.id], f)}`).join('\n')}` : 'Vocês ainda não preencheram os Combinados do Casal. É uma noite tranquila que evita muita discussão: mande *painel* e abra *Reunião › Combinados*.'; },
  primicia: (m, a, c, f) => { const p = mt.primicia(c.id); return p.valor ? `A primícia de vocês é *${f(p.valor)}*: ${p.como}.` : 'Preciso saber quanto entra por mês para calcular. Me diga assim: _salário 4200 todo dia 5_.'; },
  dizimo: (m, a, c, f) => { if (a.pct !== undefined) { if (a.pct > 50) return 'Confira a porcentagem. O comum é 10%.'; rodar('UPDATE casais SET dizimo=? WHERE id=?', a.pct, c.id); if (!a.pct) return 'Certo, não vou separar o dízimo da conta.'; } const d = an.mes(c.id).dizimo; return d ? `Dízimo (${d.pct}%): ${f(d.total)} em ${an.mes(c.id).nome}. ${d.doado ? `Já entregaram ${f(d.doado)}. ` : ''}${d.falta ? `Faltam *${f(d.falta)}*, que já estão separados da conta de vocês.` : 'Tudo entregue.'}` : 'Vocês não definiram o dízimo. Para eu separar todo mês, me diga: _nosso dízimo é 10%_.'; },
  projeto_semana: (m, a, c, f) => { const x = acharSonho(semAcento(a.nome), dom.metas(c.id)); if (!x) return `Não achei esse sonho.${dom.metas(c.id).length ? ` Vocês têm: ${lista(dom.metas(c.id).map((y) => y.nome))}.` : ' Crie primeiro, assim: _juntar 5 mil para viajar até dezembro_.'}`; mt.salvarPlano(c.id, D.segundaDaSemana(D.hoje(c.fuso)), { meta_id: x.id }); return `🎯 O sonho desta semana é *${x.nome}*.${x.por_semana ? ` A conta pede ${f(x.por_semana)} por semana.` : ''}`; },
  limite_semana: (m, a, c, f) => { const seg = D.segundaDaSemana(D.hoje(c.fuso)); if (a.valor) mt.salvarPlano(c.id, seg, { limite: a.valor }); const w = mt.semana(c.id, seg); if (w.limite) return `🛒 Limite da semana: ${f(w.limite)}. Vocês usaram ${f(w.variaveis)}; ${w.dentro ? `restam *${f(w.limite - w.variaveis)}* até domingo` : `passou ${f(w.variaveis - w.limite)}`}.`; const s = mt.limiteSugerido(c.id, seg); return `Nesta semana os gastos variáveis somam *${f(w.variaveis)}*.${s.valor ? ` Minha sugestão de limite é ${f(s.valor)}. Para definir: _limite da semana ${Math.floor(s.valor / 100)}_.` : ''}`; },
  situacao: (m, a) => { if (a.perigo) return 'O que você contou é sério, e não é culpa sua. Aqui eu não vou sugerir uma conversa sobre dinheiro.\n\nSe você está em perigo agora, ligue *190*. Para orientação, de graça e em sigilo, ligue *180*. Se puder, conte para alguém de confiança.\n\nSe a pessoa tem acesso ao seu celular, apague esta conversa.'; const s = ct.SITUACOES.find((x) => x.chave === a.chave); if (s) return textoSituacao(s); return `Falar de dinheiro em casal é difícil mesmo, e se aprende.\n\n${ct.PRINCIPIOS.slice(0, 4).map(([t, x]) => `*${t}.* ${x}`).join('\n')}\n\nTerminem com um combinado e me mandem: _combinamos que…_`; },
};
function fraseAcordo(x, v, f) { return `${x.antes}${x.campo ? ` ${x.campo === 'valor' ? f(+v.valor || 0) : v.valor || '…'}` : ''}${x.depois ? ` ${x.depois}` : x.campo ? '.' : ''}`; }
function semanalTexto(m) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso); const w = mt.semana(c.id, mt.semanas(hoje).tras);
  const prox = dom.ocorrencias(c.id, D.somarDias(hoje, 1), D.somarDias(hoje, 7), 'despesa').filter((o) => !o.paga); const dica = an.dicas(c.id)[0];
  let t = `📒 *A semana de vocês*\n${linhasSemana(w, f)}`;
  if (prox.length) t += `\n\n*Vence nos próximos 7 dias:* ${f(an.soma(prox))}\n${prox.slice(0, 5).map((o) => `• ${D.curta(o.data)} ${o.nome}, ${f(o.valor)}`).join('\n')}`;
  if (dica) t += `\n\n💡 *${dica.titulo}*\n${dica.texto}`;
  if (w.combinados[0]) t += `\n\n🤝 Combinado da semana: _${w.combinados[0].texto}_`;
  return `${t}\n\n${fraseLivre(c.id)}\n\n☕ Está na hora da reunião de vocês. Sentem juntos e um dos dois responde *reunião*. São 30 minutos.`;
}
const linhasSemana = (w, f) => [`Entrou: ${f(w.entrou)}`, `Saiu: ${f(w.saiu)}`, `Gastos variáveis: *${f(w.variaveis)}*${w.limite ? ` de ${f(w.limite)} (${w.dentro ? 'dentro do limite ✅' : 'passou do limite ⚠️'})` : ''}`, w.guardado ? `Guardado: ${f(w.guardado)}` : '', ...w.onde.slice(0, 3).map((k) => `• ${k.nome}: ${f(k.total)}`)].filter(Boolean).join('\n');
function mensalTexto(m, mes) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const r = an.mes(c.id, mes); const s = r.recebido - r.gasto; const ap = r.guardado;
  return `📅 *${r.nome[0].toUpperCase() + r.nome.slice(1)} fechou*\n\nEntrou: ${f(r.recebido)}\nSaiu: ${f(r.gasto)}\n${s >= 0 ? `Sobrou: *${f(s)}*` : `Faltou: *${f(-s)}*`}${ap ? `\nGuardado para os sonhos: ${f(ap)}` : ''}\n\n*Onde mais foi*\n${r.categorias.slice(0, 5).map((k) => `• ${k.nome}: ${f(k.total)}`).join('\n')}${r.acerto && r.acerto.valor > 100 ? `\n\n👫 ${r.acerto.de} acerta ${f(r.acerto.valor)} com ${r.acerto.para}.` : ''}\n\nO relatório completo está no painel: mande *painel*.`;
}
const AJUDA = () => `Me conte do seu jeito, por texto, áudio ou foto:

*Anotar:* _mercado 85_ · _tv 1200 em 10x_ · _recebi 300 de comissão_
*Só seu:* _perfume 150 particular_
*Contas fixas:* _luz 180 todo dia 15_ · _paguei a luz_
*Sonhos:* _juntar 5 mil para viajar até dezembro_ · _guardei 200_
*Limite:* _limite de restaurante 400_
*Lembrete:* _me lembra de pagar o IPTU dia 20_
*Extrato ou fatura:* mande o PDF, a foto ou o arquivo

*Perguntar:* quanto podemos gastar? · resumo da semana · contas · metas · parcelas · quem pagou · dicas
*Limite da semana:* _limite da semana 500_
*Para os dois:* reunião · pergunta da semana · nota de paz 8 · combinados · nosso ano · 7 dias · convidar · painel

Errou? Responda *desfazer* ou só o valor certo: _era 45_.`;

/* ---------- entrada ---------- */
const filas = new Map();
/* Uma mensagem por vez para cada pessoa, na ordem em que chegaram */
function emOrdem(chave, fn) { const p = (filas.get(chave) || Promise.resolve()).then(fn, fn); const fim = p.catch(() => {}).then(() => { if (filas.get(chave) === fim) filas.delete(chave); }); filas.set(chave, fim); return p; }

async function responder(m, { texto = '', midia = null, tipo = 'texto', canal = 'painel', externo = null }) {
  let c = dom.casal(m.casal_id); let dito = texto; const origem = tipo === 'audio' ? 'audio' : midia ? 'arquivo' : canal === 'painel' ? 'painel' : 'texto';
  const guardar = (t) => rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,tipo,texto,externo) VALUES(?,?,?,?,?,?,?,?)', c.id, m.id, m.telefone, canal, 'entrada', tipo, String(t || '').slice(0, 4000), externo);
  const sair = (t) => { rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,tipo,texto) VALUES(?,?,?,?,?,?,?)', c.id, m.id, m.telefone, canal, 'saida', 'texto', t); return t; };
  if (!dom.acessoAtivo(c)) { guardar(dito || `[${tipo}]`); return sair(`${m.nome}, o acesso de vocês terminou. Tudo o que anotaram continua guardado.${cfg('link_venda') ? `\n\nPara voltar: ${cfg('link_venda')}` : ''}`); }
  let acoes = null; const ctx = dom.contexto(m);
  try {
    if (tipo === 'audio') {
      if (!ia.ligada()) { guardar('[áudio]'); registrar('erro', 'IA', 'Chegou um áudio, mas a chave da IA não está configurada.'); return sair('Ainda não consigo ouvir áudios por aqui. Me mande por texto: _mercado 85_.'); }
      dito = await ia.transcrever(midia.buffer, midia.mime, c.id, midia.segundos); if (!dito) { guardar('[áudio sem fala]'); return sair('Não consegui ouvir esse áudio. Pode mandar de novo ou escrever?'); }
    } else if (midia) {
      const nome = String(midia.nome || '').toLowerCase(); guardar(`[${tipo}]${texto ? ' ' + texto : ''}`);
      let itens = null;
      if (/\.ofx$/.test(nome) || /ofx/.test(midia.mime)) itens = imp.lerOFX(midia.buffer.toString('latin1'), ctx);
      else if (/\.csv$/.test(nome) || /csv/.test(midia.mime)) itens = imp.lerCSV(midia.buffer.toString('utf8'), ctx);
      if (itens) acoes = itens.length ? [{ tipo: 'lancar', lancamentos: itens }] : [];
      else if (/image\/(jpe?g|png|webp|gif)|pdf/.test(midia.mime)) {
        if (!ia.ligada()) { registrar('erro', 'IA', 'Chegou uma foto, mas a chave da IA não está configurada.'); return sair('Ainda não consigo ler fotos por aqui. Me mande por texto: _mercado 85_.'); }
        acoes = await ia.lerArquivo(midia.buffer, midia.mime.split(';')[0], texto, ctx);
      } else return sair('Esse tipo de arquivo eu não consigo ler. Mande foto, PDF, OFX ou CSV.');
      if (!acoes.length) return sair('Não achei valores nesse arquivo. Se for um cupom, tente uma foto mais de perto e com luz.');
      const lanc = acoes.filter((a) => a.tipo === 'lancar').flatMap((a) => a.lancamentos);
      if (lanc.length > 1) return sair(proporImportacao(m, lanc));
      return sair(executar(m, acoes, origem));
    }
    if (tipo === 'audio' || !midia) guardar(dito);
    return sair(await conversar(m, dito, ctx, origem));
  } catch (e) {
    if (e instanceof ia.LimiteIA) return sair('Vocês usaram bastante hoje e chegaram ao limite de áudios e fotos do dia. Até amanhã, me mande por texto simples: _mercado 85_.');
    if (e instanceof dom.Erro) return sair(e.message);
    registrar('erro', 'conversa', e.message); return sair('Tive um problema para entender agora. Pode mandar de novo em um minuto, ou por texto simples: _mercado 85_?');
  }
}
function proporImportacao(m, lanc) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const usados = new Map();
  const novos = lanc.filter((l) => { const k = `${l.data}|${l.valor}|${l.tipo}`; const ja = um('SELECT COUNT(*) n FROM lancamentos WHERE casal_id=? AND data=? AND valor=? AND tipo=?', c.id, l.data, l.valor, l.tipo).n; const n = usados.get(k) || 0; usados.set(k, n + 1); return n >= ja; });
  if (!novos.length) return `Li ${lanc.length} lançamentos e todos já estavam anotados.`;
  dom.guardarPendencia(m, 'importar', { lancamentos: novos }); const g = novos.filter((l) => l.tipo === 'despesa'); const e = novos.filter((l) => l.tipo === 'receita');
  return `Achei *${novos.length} lançamentos* novos${lanc.length > novos.length ? ` (${lanc.length - novos.length} já estavam anotados)` : ''}:\n${g.length ? `Gastos: ${f(an.soma(g))} em ${g.length}\n` : ''}${e.length ? `Entradas: ${f(an.soma(e))} em ${e.length}\n` : ''}\n${novos.slice(0, 5).map((l) => `• ${D.curta(l.data)} ${l.descricao}, ${f(l.valor)}`).join('\n')}${novos.length > 5 ? '\n• …' : ''}\n\nPosso anotar tudo? Responda *sim* ou *não*.`;
}

async function conversar(m, texto, ctx, origem) {
  const c = ctx.casal;
  if (m.etapa === 'inicio') { rodar("UPDATE membros SET etapa='renda' WHERE id=?", m.id); return boasVindas(m); }
  const pend = dom.pendencia(m); const lido0 = interpretar(texto, ctx); const primeiro = lido0.acoes[0] && lido0.acoes[0].tipo;
  if (primeiro === 'situacao' && lido0.acoes[0].perigo) return executar(m, lido0.acoes, origem); // segurança vem antes de qualquer pergunta
  if (pend && pend.tipo === 'importar') {
    if (primeiro === 'sim') { const ls = pend.dados.lancamentos; dom.limparPendencia(m); dom.lancar(m, ls, 'arquivo'); return `✅ ${ls.length} lançamentos anotados. Se algo ficou na categoria errada, ajuste no painel.\n\n${fraseLivre(c.id)}`; }
    if (primeiro === 'nao') { dom.limparPendencia(m); return 'Certo, não anotei nada desse arquivo.'; }
  }
  if (pend && pend.tipo === 'escolher_meta') { const x = acharNome(semAcento(texto), ctx.metas); if (x) { dom.limparPendencia(m); return executar(m, [{ tipo: 'guardar', valor: pend.dados.valor, meta_id: x.id }], origem); } if (primeiro === 'nao') { dom.limparPendencia(m); return 'Certo, não guardei nada.'; } }
  if (pend && pend.tipo === 'reuniao' && Date.now() - pend.dados.inicio < 6 * 3600e3) return seguirReuniao(m, texto, ctx, lido0, pend, origem);
  if (pend && pend.tipo === 'fatura') { if (primeiro === 'sim' || /^(lancar|lanca)/.test(semAcento(texto))) { dom.limparPendencia(m); return executar(m, [{ tipo: 'lancar', lancamentos: pend.dados.itens, confirmada: true }], origem); } if (primeiro === 'nao') { dom.limparPendencia(m); return 'Certo, a fatura não entrou como gasto. As compras já estão anotadas uma a uma. Se pagou juros, multa ou anuidade, me diga só esse valor.'; } }
  // completa "50 reais" + "mercado" ou "gasolina" + "100"
  const vale = pend && Date.now() - Date.parse(pend.criado.replace(' ', 'T') + 'Z') < 30 * 60000;
  if (vale && pend.tipo === 'falta_nome' && !/\d/.test(texto) && texto.trim().split(/\s+/).length <= 8 && !['nao', 'pular', 'consulta', 'desfazer', 'ajuda', 'painel', 'saudacao', 'convidar'].includes(primeiro)) { const r = interpretar(`gastei ${(pend.dados.valor / 100).toFixed(2).replace('.', ',')} de ${texto}`, ctx); dom.limparPendencia(m); if (r.acoes.length) return executar(m, r.acoes, origem) + (m.etapa ? retomar(m) : ''); }
  if (vale && pend.tipo === 'falta_valor' && primeiro === 'falta_nome') { dom.limparPendencia(m); return executar(m, [{ tipo: 'lancar', lancamentos: [{ tipo: 'despesa', valor: lido0.acoes[0].valor, descricao: pend.dados.nome, categoria: pend.dados.categoria, data: ctx.hoje, parcelas: 1 }] }], origem) + (m.etapa ? retomar(m) : ''); }
  if (pend && /^falta_/.test(pend.tipo) && ['nao', 'pular'].includes(primeiro)) { dom.limparPendencia(m); return `Certo, não anotei nada.${m.etapa ? `\n\n${perguntar(m)}` : ''}`; }
  if (pend && pend.tipo === 'vencimento') {
    const dt = lerData(semAcento(texto), ctx.hoje) || (/^\s*\d{1,2}\s*$/.test(texto) ? lerData(`dia ${texto.trim()}`, ctx.hoje) : null);
    if (dt && texto.trim().split(/\s+/).length <= 5 && !/\d{3,}|r\$/i.test(texto.replace(/\d+\/\d+(\/\d+)?/, ''))) { let d = dt[0]; if (dt[2] === true && d < ctx.hoje) d = D.somarMesesData(d, 1); if (dt[2] === 'semana') d = D.somarDias(d, 7); if (pend.dados.mensal) rodar('UPDATE contas SET dia=? WHERE id=? AND casal_id=?', +d.slice(8), pend.dados.conta_id, c.id); else rodar('UPDATE contas SET inicio=?, dia=? WHERE id=? AND casal_id=?', d, +d.slice(8), pend.dados.conta_id, c.id); dom.limparPendencia(m); return `📌 *${pend.dados.nome}* fica para ${pend.dados.mensal ? `todo dia ${+d.slice(8)}` : D.amigavel(d, ctx.hoje)}. Eu aviso antes.\n\n${fraseLivre(c.id)}${m.etapa ? `\n\n${perguntar(m)}` : ''}`; }
    if (['pular', 'nao'].includes(primeiro)) { dom.limparPendencia(m); return `Sem problema. Deixei *${pend.dados.nome}* para ${pend.dados.mensal ? 'o dia 10' : 'o fim do mês'}.${m.etapa ? `\n\n${perguntar(m)}` : ''}`; }
  }
  if (m.etapa) return etapa(m, texto, ctx, lido0, origem);
  return entenderEExecutar(m, texto, ctx, lido0, origem);
}
async function entenderEExecutar(m, texto, ctx, lido, origem, extra = '') {
  // frase comprida vai para a IA mesmo quando as regras acham que entenderam
  const comprida = texto.split(/[,;\n]| e /).some((p) => p.trim().split(/\s+/).length > 7) && lido.acoes.some((a) => ['lancar', 'criar_conta', 'criar_meta', 'pagar_conta', 'guardar'].includes(a.tipo));
  if (lido.certeza === 'alta' && !(comprida && ia.ligada())) return executar(m, lido.acoes, origem);
  if (ia.ligada()) {
    try { const acoes = await ia.entender(texto, ctx, extra); const fp = (ctx.formas || []).find((x) => temTermo(semAcento(texto), semAcento(x))); if (fp) acoes.forEach((a) => (a.lancamentos || []).forEach((l) => { l.forma = fp; })); if (acoes.length) return executar(m, acoes, origem); }
    catch (e) { if (e instanceof ia.LimiteIA && !(lido.certeza === 'baixa' && lido.aproveitavel)) throw e; if (!(e instanceof ia.LimiteIA)) registrar('erro', 'IA', e.message); }
  }
  if (lido.certeza === 'alta') return executar(m, lido.acoes, origem);
  if (lido.certeza === 'baixa' && lido.aproveitavel) return executar(m, lido.acoes, origem) + (lido.acoes.every((a) => a.tipo !== 'lancar' || a.lancamentos.every((l) => l.categoria)) ? '' : '\n\nSe a categoria não for essa, me diga: _muda para lazer_.');
  return 'Não entendi bem. Me conte o que foi e o valor, assim: _mercado 85_. Ou mande *ajuda*.';
}
/* ---------- perguntas do começo ----------
   A pergunta nunca manda na interpretação: primeiro se entende o que foi dito, depois se vê se respondeu. */
const DESEJO = /\b(juntar|sonho|sonhamos|realizar|viajar|viagem|casa propria|apartamento|apto|entrada d[aeo]|carro novo|trocar de carro|moto nova|casamento|lua de mel|reserva|faculdade|abrir (um|uma|o|nosso)|terreno|reformar|quitar tudo|aposentar|conhecer)\b/;
const base = (e) => String(e || '').split(':')[0]; const vezes = (e) => +(String(e || '').split(':')[1] || 0);
function perguntar(m) { return `Voltando: ${PERGUNTAS[base(m.etapa)]}${PULAR}`; }
/* Falou de outra coisa: repete a pergunta no máximo duas vezes e depois deixa a pessoa em paz */
function retomar(m) {
  if (!m.etapa) return ''; const e = base(m.etapa); const n = vezes(m.etapa) + 1;
  if (dom.pendencia(m) && /^(vencimento|falta_)/.test(dom.pendencia(m).tipo)) return ''; // já há uma pergunta no ar
  if (n > 2) { rodar('UPDATE membros SET etapa=NULL WHERE id=?', m.id); m.etapa = null; return `\n\nDepois, quando quiser, me conte ${e === 'renda' ? 'quanto entra por mês' : e === 'contas' ? 'as contas fixas' : e === 'dizimo' ? 'se separam o dízimo' : 'o sonho de vocês'}.`; }
  rodar('UPDATE membros SET etapa=? WHERE id=?', `${e}:${n}`, m.id); m.etapa = `${e}:${n}`; return `\n\n${perguntar(m)}`;
}
/* Estas ações respondem à pergunta feita? */
function respondeu(e, acoes) {
  if (e === 'renda') return acoes.some((a) => a.tipo === 'criar_conta' && a.tipo_conta === 'receita' && a.frequencia !== 'unica');
  if (e === 'dizimo') return false;
  if (e === 'contas') return acoes.some((a) => a.tipo === 'criar_conta' && a.tipo_conta === 'despesa' && a.frequencia !== 'unica');
  return acoes.some((a) => a.tipo === 'criar_meta');
}
/* Leitura sem IA de respostas soltas: "4200", "aluguel 1500 dia 10", "viagem 5 mil" */
function lerResposta(e, texto, ctx) {
  const t = semAcento(texto);
  if (e === 'dizimo') return [];
  if (A_PAGAR.test(t) || A_RECEBER.test(t) || /\b(gastei|gastamos|comprei|compramos|paguei|pagamos|abasteci|recebi|recebemos|nao)\b/.test(t)) return [];
  if (e === 'renda' || e === 'contas') {
    const r = interpretar(texto.replace(/\b(todo |todos os |no |cada )?dia (\d{1,2})\b/gi, 'todo dia $2'), ctx); const ks = r.acoes.filter((a) => a.tipo === 'criar_conta' && a.frequencia !== 'unica');
    if (e === 'renda') ks.forEach((a) => { if (!a.categoria) { a.tipo_conta = 'receita'; a.nome = 'Salário'; } });
    if (ks.length) return ks;
    if (e === 'renda' && !/\btoda\b/.test(t)) { const n = t.match(/\d[\d.,]*(\s*mil\b)?/g); if (n && n.length === 1 && !reconhecer(t, 'despesa', ctx) && !DESEJO.test(t)) { const v = lerNumero(n[0], ctx.moeda); if (v) return [{ tipo: 'criar_conta', nome: 'Salário', valor: v, dia: 5, frequencia: 'mensal', tipo_conta: 'receita', supus: true }]; } }
    return [];
  }
  const cat = reconhecer(t, 'despesa', ctx); const chave = cat && cat.chave;
  if (!DESEJO.test(t) && chave && !['lazer', 'compras', 'educacao', 'patrimonio'].includes(chave)) return []; // luz, mercado, aluguel: não é sonho
  return interpretar(/^(quero|queremos|meta|juntar)/i.test(texto) ? texto.replace(/^juntar/i, 'quero juntar').replace(/^(quero|queremos) (?!juntar|guardar)/i, 'meta ') : `meta ${texto}`, ctx).acoes.filter((a) => a.tipo === 'criar_meta');
}
async function etapa(m, texto, ctx, lido, origem) {
  if (base(m.etapa) === 'dizimo') { // a resposta é curta: "10%", "sim", "não"
    const t = semAcento(texto).trim(); const n = t.match(/^(?:sim[, ]*)?(?:e |de |uns |nosso dizimo e )?(\d{1,2})\s*(%|por cento)?$/); const k = lido.acoes[0] && lido.acoes[0].tipo;
    const pct = n ? +n[1] : k === 'sim' ? 10 : k === 'dizimo' && lido.acoes[0].pct !== undefined ? lido.acoes[0].pct : null;
    if (pct !== null && pct <= 50) { rodar('UPDATE casais SET dizimo=? WHERE id=?', pct, m.casal_id); return `${pct ? `Dízimo de ${pct}% separado antes de tudo.` : 'Certo, sem dízimo na conta.'}\n\n${proximaEtapa(m, 'dizimo')}`; }
  }
  const e = base(m.etapa); const t0 = lido.acoes[0] && lido.acoes[0].tipo; const palavras = texto.trim().split(/\s+/).length;
  if (['pular', 'nao'].includes(t0) || /^(nao sei|sei la|qualquer coisa|nada|nao temos?|nao pensei|ainda nao)\b/.test(semAcento(texto)) && !/\d/.test(texto)) return proximaEtapa(m, e);
  if (['saudacao', 'agradecimento', 'sim'].includes(t0)) return perguntar(m);
  if (e !== 'renda' && t0 === 'falta_nome') return executar(m, lido.acoes, origem);
  let acoes = lerResposta(e, texto, ctx);
  if (!respondeu(e, acoes)) { // não é resposta: vale o que foi dito
    if (acoes.length) { /* conta de gasto dita na hora da renda, por exemplo */ }
    else if (lido.certeza === 'alta' && palavras <= 8) acoes = lido.acoes;
  }
  if ((!acoes.length || palavras > 8) && ia.ligada()) {
    try { const r = await ia.entender(texto, ctx, `\nA última pergunta do assistente foi: "${PERGUNTAS[e].replace(/[*_]/g, '')}" A mensagem pode ser a resposta ou outro assunto qualquer. Decida pelo conteúdo. ${e === 'renda' ? 'Se for a renda e não disser o dia, use dia 5.' : e === 'dizimo' ? 'Se responderam sobre o dízimo, use conversar.' : e === 'contas' ? 'Contas que se repetem são criar_conta mensal; sem dia dito, use dia 10.' : 'Só use criar_meta se for mesmo um sonho ou objetivo.'}`); if (r.length) acoes = r; }
    catch (x) { if (!(x instanceof ia.LimiteIA)) registrar('erro', 'IA', x.message); }
  }
  if (!acoes.length && lido.acoes.length && (lido.certeza === 'alta' || lido.aproveitavel)) acoes = lido.acoes;
  if (!acoes.length) return `Não peguei. ${e === 'sonho' ? 'Me diga o sonho e quanto custa.' : 'Me diga o valor e o dia.'}\n\n${PERGUNTAS[e]}${PULAR}`;
  const supus = acoes.some((a) => a.supus) ? '\nUsei o dia 5. Se for outro, me diga: _salário 4200 todo dia 10_.' : ''; const dito = executar(m, acoes, origem) + supus;
  if (respondeu(e, acoes)) { const pend = dom.pendencia(m); if (pend && pend.tipo === 'vencimento') return dito; return `${dito}\n\n${proximaEtapa(m, e)}`; }
  return dito + retomar(m);
}

/* Porta de entrada do WhatsApp */
async function receber(msg) {
  const tel = canonico(msg.telefone); if (!tel) return null;
  return emOrdem(tel, async () => {
    if (msg.externo && um('SELECT 1 FROM mensagens WHERE externo=?', msg.externo)) return null; // reenvio do canal
    let m = um('SELECT * FROM membros WHERE telefone=?', tel);
    const conv = String(msg.texto || '').match(/^\s*entrar\s+([a-z0-9]{8})\b/i);
    if (!m && conv) {
      try { m = dom.entrarNoCasal(conv[1], tel, msg.nome); } catch (e) { if (e instanceof dom.Erro) return { telefone: tel, texto: e.message }; throw e; }
      rodar("UPDATE membros SET etapa='renda', ultima_entrada=datetime('now'), destino=? WHERE id=?", msg.destino || tel, m.id); m = dom.membro(m.id);
      const p = dom.parceiro(m); const canais = require('./canais'); canais.enfileirar(p, `💚 ${m.nome} entrou. Agora vocês cuidam do dinheiro juntos.`);
      rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,texto,externo) VALUES(?,?,?,?,?,?,?)', m.casal_id, m.id, tel, msg.canal, 'entrada', msg.texto, msg.externo || null);
      const t = boasVindas(m); rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,texto) VALUES(?,?,?,?,?,?)', m.casal_id, m.id, tel, msg.canal, 'saida', t); return { membro: m, texto: t };
    }
    if (!m) {
      const dias = +cfg('teste_dias') || 0;
      if (dias > 0 && !um('SELECT 1 FROM avisos_enviados WHERE chave=?', `teste:${tel}`)) {
        const usa = tel.startsWith('1') && tel.length === 11; rodar('INSERT INTO avisos_enviados(chave) VALUES(?)', `teste:${tel}`);
        const c = dom.criarCasal({ nome: msg.nome || 'Você', telefone: tel, moeda: usa ? 'USD' : 'BRL', fuso: usa ? 'America/New_York' : 'America/Sao_Paulo', origem: 'teste', acesso_ate: D.somarDias(D.hoje('America/Sao_Paulo'), dias) }); m = dom.membros(c.id)[0];
      } else {
        const k = `desconhecido:${tel}:${new Date().toISOString().slice(0, 10)}`; if (um('SELECT 1 FROM avisos_enviados WHERE chave=?', k)) return null; rodar('INSERT INTO avisos_enviados(chave) VALUES(?)', k);
        return { telefone: tel, texto: `Oi! Eu sou a ${cfg('assistente_nome')}, do ${cfg('produto_nome')}. Este número ainda não tem acesso.${cfg('link_venda') ? `\n\nConheça e comece aqui: ${cfg('link_venda')}` : ''}\n\nSe o seu par já usa, peça o convite dele.` };
      }
    }
    rodar("UPDATE membros SET ultima_entrada=datetime('now'), canal=?, destino=? WHERE id=?", msg.canal, msg.destino || tel, m.id);
    let midia = null;
    if (msg.baixar) { try { midia = await msg.baixar(); } catch (e) { registrar('erro', 'WhatsApp', `Não baixou o arquivo: ${e.message}`); return { membro: m, texto: 'Não consegui abrir esse arquivo. Pode mandar de novo?' }; } }
    return { membro: m, texto: await responder(dom.membro(m.id), { texto: msg.texto, midia, tipo: msg.tipo, canal: msg.canal, externo: msg.externo }) };
  });
}
module.exports = { receber, responder, emOrdem, semanalTexto, mensalTexto, textoDia, fraseAcordo, quandoReuniao, executar, boasVindas, textoConvite, AJUDA };
