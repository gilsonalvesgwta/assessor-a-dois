/* A conversa: recebe o que a pessoa mandou e devolve UMA resposta (cada mensagem a mais custa na API oficial). */
const { um, todos, rodar, transacao, cfg, registrar, agoraSql } = require('./db');
const { interpretar, numerosDoSonho, separar, acharNome, lerData, A_PAGAR, A_RECEBER } = require('./interprete');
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
const { porNome } = require('./ajustes');
const cs = require('./conselho');
const cambio = require('./cambio');
const { porExtenso } = require('./ajustes');
const hb = require('./habito');
const nov = require('./novidades');
const kt = require('./cartoes');
const pj = require('./planejar');
const ns = require('./nos');
const ent = require('./entradas');
const ctt = require('./contatos');
const sd = require('./saldos');
const duv = require('./duvidas');
const gs = require('./gastos');
const agd = require('./agenda');

const nomeCat = (casalId, ref, tipo) => dom.resolverCategoria(casalId, ref, tipo).nome;
const lista = (xs) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`;

function fraseLivre(casalId) {
  const m = an.mes(casalId); const f = (v) => fmt(v, dom.casal(casalId).moeda);
  if (!m.tem_renda) return `Em ${m.nome} vocês já gastaram ${f(m.gasto)}.`;
  if (m.livre < 0) return `⚠️ Faltam ${f(-m.livre)} para fechar ${m.nome}. Mande *dicas* e eu mostro por onde começar.`;
  return `Ainda dá para gastar *${f(m.livre)}* até o fim do mês${m.dias > 1 ? `, ${f(m.por_dia)} por dia` : ''}.`;
}

const PERGUNTAS = {
  dupla: '*Você divide a renda ou as contas com alguém?* Pode ser esposa, marido, filho ou outra pessoa.\nResponda *sim* ou *não*.',
  dupla_numero: '*Qual é o WhatsApp dessa pessoa, com DDD?* Pode compartilhar o contato também. Eu confiro o número e já mando uma mensagem explicando tudo.\n\nSe preferir deixar para depois, responda *pular*.',
  renda: '*Quanto entra por mês para você, e em que dia?*\nExemplo: _salário 4200 todo dia 5_. Se recebe por semana: _900 toda sexta_.',
  maisrenda: '*Tem outra renda?* Me mande o valor e o dia, que eu somo. Se não tiver, responda _não_.',
  contas: '*Quais são as contas fixas da casa?* Pode mandar tudo num áudio só.\nExemplo: _aluguel 1500 dia 10, luz 180 dia 15, internet 100 dia 20_.',
  dizimo: '*Vocês separam o dízimo?* Se sim, me diga a porcentagem, como _10%_. Ele vira a primeira linha do orçamento de vocês. Se não, responda _não_.',
  sonho: '*Qual sonho vocês querem realizar juntos?*\nExemplo: _juntar 5 mil para viajar até dezembro_.',
};
const PULAR = '\n\nSe preferir, responda *pular*.';
const pergunta = (e) => PERGUNTAS[e] + (/^(maisrenda|dupla|dupla_numero)$/.test(e) ? '' : PULAR);
function boasVindas(m) {
  const c = dom.casal(m.casal_id);
  if (m.lugar === 2) { const p = dom.parceiro(m); return `Oi, ${m.nome}! Eu sou a ${cfg('assistente_nome')}. Agora você e ${p.nome} cuidam do dinheiro juntos por aqui.\n\nÉ só me contar o que gastou, por texto, áudio ou foto do cupom. Se for algo só seu, diga *particular*: ${p.nome} vê o valor, nunca o detalhe.\n\n${PERGUNTAS.renda}${PULAR}`; }
  return `Oi, ${m.nome}! Eu sou a ${cfg('assistente_nome')}, do ${cfg('produto_nome')}. Vou organizar o dinheiro da sua casa por aqui: você me conta, eu faço as contas.\n\nComeço com ${c.fe ? 'cinco' : 'quatro'} perguntas rápidas.\n\n${pergunta(etapaInicial(m))}`;
}
const semDupla = (m) => !!um('SELECT 1 FROM avisos_enviados WHERE chave=?', `semdupla:${m.casal_id}`);
const etapaInicial = (m) => (m.lugar === 1 && !dom.parceiro(m) && !ctt.chamadoDe(m.casal_id) && !semDupla(m) ? 'dupla' : 'renda');
/* Primeira mensagem, já com a pergunta certa no ar */
function comecar(m) { const e = etapaInicial(m); const t = boasVindas(m); rodar('UPDATE membros SET etapa=? WHERE id=?', e, m.id); m.etapa = e; return t; }
function irPara(m, e) { rodar('UPDATE membros SET etapa=? WHERE id=?', e, m.id); m.etapa = e; return pergunta(e); }
function textoConvite(m) {
  const c = dom.casal(m.casal_id); if (dom.parceiro(m)) return `Você e ${dom.parceiro(m).nome} já estão conectados.`;
  const link = dom.linkConvite(c);
  return `💌 Encaminhe para o seu par entrar com você:\n${link || `Mande para este número a mensagem: *Entrar ${c.convite}*`}`;
}
const origDe = (l) => `${fmt(l.valor_orig, l.moeda_orig)}${l.taxa ? ` a R$ ${l.taxa.toFixed(2).replace('.', ',')}` : ''}`;
const quandoReuniao = (c) => `${[0, 6].includes(c.reuniao_dia) ? 'todo' : 'toda'} ${D.DIAS[c.reuniao_dia]} às ${c.reuniao_hora}h`;
function proximaEtapa(m, atual) {
  atual = base(atual); const ordem = m.lugar === 2 ? ['renda', 'maisrenda'] : dom.casal(m.casal_id).fe ? ['renda', 'maisrenda', 'contas', 'dizimo', 'sonho'] : ['renda', 'maisrenda', 'contas', 'sonho'];
  let prox = ordem[ordem.indexOf(atual) + 1] || null; if (prox === 'maisrenda' && !rendas(m).length) prox = ordem[ordem.indexOf(prox) + 1] || null;
  rodar('UPDATE membros SET etapa=? WHERE id=?', prox, m.id); m.etapa = prox;
  if (prox) return pergunta(prox);
  const conv = m.lugar === 1 && !dom.parceiro(m) && !ctt.chamadoDe(m.casal_id) && !semDupla(m) ? `\n\n${textoConvite(m)}` : '';
  return `Tudo pronto! ${fraseLivre(m.casal_id)}\n\nDaqui para frente, me mande cada gasto na hora: _mercado 85_, um áudio ou a foto do cupom.\n\n🖥️ Tudo o que você me conta também aparece no seu *painel*, com gráficos, para conferir e ajustar. Mande *painel* a qualquer hora e eu envio o link.${m.lugar === 1 ? `\n\nUma vez por semana vocês fazem a *reunião* de 30 minutos. Está marcada para ${quandoReuniao(dom.casal(m.casal_id))}. Para mudar, me diga: _reunião quarta 20h_.` : ''}${conv}`;
}

/* ---------- rendas e contas: outra ou a mesma? ---------- */
const rendas = (m, dono = m.id) => todos("SELECT * FROM contas WHERE casal_id=? AND ativa=1 AND tipo='receita' AND frequencia<>'unica' ORDER BY id", m.casal_id).filter((k) => k.membro_id === dono);
const porMes = (k) => (k.frequencia === 'semanal' ? Math.round((k.valor * 52) / 12) : k.frequencia === 'anual' ? Math.round(k.valor / 12) : k.valor);
const quandoConta = (k) => (k.frequencia === 'semanal' ? `${[0, 6].includes(k.dia) ? 'todo' : 'toda'} ${D.DIAS[k.dia]}` : k.frequencia === 'anual' ? `todo ano, dia ${k.dia}` : k.frequencia === 'unica' ? 'em aberto' : `todo dia ${k.dia}`);
const OUTRA = /\b(outr[ao]s?|tambem|alem d\w+|mais um[a]?|(?:segund|terceir)[ao] (?:renda|salario|emprego|trabalho|fonte)|por fora|(?:duas|dois|tres) (?:rendas|salarios|empregos|trabalhos|fontes)|soma\w*|as duas|os dois)\b/;
const GENERICA = /^(salario|renda|entrada|outra renda|ganho|extra|receita)( \d+)?$/;
const DO_PAR = /\b(minha (esposa|mulher|noiva|namorada)|meu (marido|esposo|noivo|namorado)|(ela|ele) (ganha|recebe))\b/;
/* Devolve null se é claramente nova, 'repetida' se já existe igual, ou a lista com que pode estar se confundindo */
function confere(m, a, feitas) {
  if (a.modo || a.frequencia === 'unica' && !a.valor) return null; const t = semAcento(m._texto || ''); const rec = a.tipo_conta === 'receita'; const nome = semAcento(a.nome); const dono = a.membro_id === undefined ? m.id : a.membro_id;
  const todas = (rec ? todos("SELECT * FROM contas WHERE casal_id=? AND ativa=1 AND tipo='receita'", m.casal_id).filter((k) => k.membro_id === dono) : todos("SELECT * FROM contas WHERE casal_id=? AND ativa=1 AND tipo='despesa'", m.casal_id)).filter((k) => !feitas.has(k.id) && (k.frequencia === 'unica') === (a.frequencia === 'unica') && (k.frequencia !== 'unica' || !dom.contaPaga(k.id)));
  const iguais = todas.filter((k) => semAcento(k.nome) === nome); const generica = rec && a.frequencia !== 'unica' && GENERICA.test(nome) && !/\bsalario\b/.test(t);
  if (iguais.some((k) => k.valor === a.valor && (k.frequencia === 'unica' || k.dia === a.dia && k.frequencia === (a.frequencia || 'mensal'))) && !OUTRA.test(t)) return a.frequencia === 'unica' ? null : 'repetida';
  if (!todas.length || (!iguais.length && !generica)) return null;
  if (OUTRA.test(t) || (generica && base(m.etapa) === 'maisrenda')) { if (generica) a.nome = 'Outra renda'; return null; }
  return iguais.length ? iguais : todas;
}
function perguntarIgual(m, a, ks, resto, f) {
  dom.guardarPendencia(m, 'igual', { a, ids: ks.map((k) => k.id), resto }); const rec = a.tipo_conta === 'receita';
  return `Você já tem ${lista(ks.map((k) => `*${k.nome}*: ${f(k.valor)}, ${quandoConta(k)}`))}.\n\nEstes *${f(a.valor)}*${a.dia !== null && a.dia !== undefined && a.frequencia !== 'unica' ? `, ${quandoConta(a)},` : ''} são:\n1. *${rec ? 'Outra renda' : 'Outra conta'}*, para somar\n${ks.map((k, i) => `${i + 2}. O *novo valor* de ${k.nome}`).join('\n')}\n\nResponda só o número.`;
}
const somaDasRendas = (m, f) => { const ks = rendas(m); return ks.length < 2 ? '' : `➕ Suas ${ks.length} rendas somam ${ks.some((k) => k.frequencia === 'semanal') ? 'cerca de ' : ''}*${f(ks.reduce((s, k) => s + porMes(k), 0))}* por mês.`; };
/* Depois de uma renda, sempre pergunta se há outra; no resto, volta à pergunta aberta */
function seguir(m) {
  if (!m.etapa) return ''; const p = dom.pendencia(m); if (p && /^(vencimento|falta_|igual|duvida_ia|cambio)/.test(p.tipo)) return '';
  if (['renda', 'maisrenda'].includes(base(m.etapa)) && rendas(m).length) { rodar("UPDATE membros SET etapa='maisrenda' WHERE id=?", m.id); m.etapa = 'maisrenda'; return `\n\n${rendas(m).length > 1 ? PERGUNTAS.maisrenda.replace('Tem outra', 'Tem mais alguma') : PERGUNTAS.maisrenda}`; }
  return retomar(m);
}

/* ---------- execução das ações ---------- */
function executar(m, acoes, origem) {
  const feitas = new Set(); let novaRenda = false; for (const a of acoes) { if (!a.orig) { const x = (m._trocas || []).find((y) => y.reais === a.valor || (a.lancamentos || []).some((l) => l.valor === y.reais)); if (x) a.orig = x; } if (a.tipo === 'criar_conta' && a.tipo_conta === 'receita' && a.membro_id === undefined && DO_PAR.test(semAcento(m._texto || ''))) { const p = dom.parceiro(m); a.membro_id = p ? p.id : null; if (GENERICA.test(semAcento(a.nome)) || /^(esposa|mulher|noiva|namorada|marido|esposo|noivo|namorado|ela|ele)\b/.test(semAcento(a.nome))) a.nome = p ? `Salário de ${p.nome}` : 'Renda do par'; } }
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso); const partes = []; let mostraLivre = false;
  for (const a of acoes) {
    try {
      if (a.tipo === 'lancar') {
        const fat = !a.confirmada && a.lancamentos.find((i) => i.descricao === 'Fatura do cartão'); const nCartao = fat ? um("SELECT COUNT(*) n FROM lancamentos WHERE casal_id=? AND tipo='despesa' AND data>=? AND forma IS NOT NULL AND forma NOT IN ('pix','debito','dinheiro','boleto') AND forma NOT LIKE '%conta%' AND forma NOT LIKE '%bito%' AND forma NOT LIKE '%pix%' AND forma NOT LIKE '%dinheiro%' AND forma NOT LIKE '%boleto%'", c.id, D.somarDias(hoje, -40)).n : 0;
        if (nCartao >= 3) { dom.guardarPendencia(m, 'fatura', { itens: a.lancamentos }); partes.push(`Vocês já anotaram ${nCartao} compras no cartão neste período. Se eu lançar a fatura de ${f(fat.valor)}, o gasto conta duas vezes.\n\nLanço mesmo assim? Responda *sim* ou *não*.`); continue; }
        for (const l of a.lancamentos) { const x = (m._trocas || []).find((y) => y.reais === l.valor); if (x && l.tipo !== 'receita') Object.assign(l, { moeda_orig: x.moeda, valor_orig: x.valor, taxa: Math.round(x.taxa * 1e4) / 1e4 }); } const r = lancarComContas(m, a.lancamentos, origem); partes.push(r + (a.orig ? `\n${cambio.nota(a.orig)}` : '')); mostraLivre = true;
        const dica = a.lancamentos.length === 1 && um('SELECT COUNT(DISTINCT lote) n FROM lancamentos WHERE casal_id=? AND membro_id=?', c.id, m.id).n <= 3 && !/responda \*(corrigir|desfazer)/i.test(r) ? `✏️ Errou o valor? Responda _era ${Math.round(a.lancamentos[0].valor / 100) + 15}_. Para mudar outro, mande *editar*.` : ''; if (dica) partes.push(dica); if (a.lancamentos.some((l) => !l.particular)) { const av = nov.contaAoAutor(m); if (av) partes.push(av); } const fogo = hb.marco(c.id); if (fogo) partes.push(fogo);
      } else if (a.tipo === 'pagar_conta') {
        const r = dom.pagarConta(m, a.conta_id, { valor: a.valor, origem }); dom.limparPendencia(m);
        partes.push(`✅ *${r.conta.nome}* de ${D.curta(r.competencia)} ${r.conta.tipo === 'receita' ? 'recebido' : 'paga'}: ${f(r.valor)}.`); mostraLivre = true;
      } else if (a.tipo === 'criar_conta') {
        const ks = confere(m, a, feitas); if (ks === 'repetida') { partes.push(`${a.tipo_conta === 'receita' ? '💰' : '📌'} *${a.nome}* de ${f(a.valor)} já estava anotado, não repeti.`); continue; }
        if (ks) { partes.push(perguntarIgual(m, a, ks, acoes.slice(acoes.indexOf(a) + 1), f)); break; }
        const k = dom.criarConta(m, { ...(a.membro_id !== undefined ? { membro_id: a.membro_id } : {}), completa: !!a.data, tipo: a.tipo_conta, nome: a.nome, valor: a.valor, dia: a.dia, data: a.data, mes: a.mes || (a.frequencia === 'anual' ? +hoje.slice(5, 7) : null), frequencia: a.frequencia, categoria: a.categoria });
        feitas.add(k.id); if (a.orig && !a.orig.dita && a.orig.data) rodar('UPDATE contas SET moeda_orig=?, valor_orig=?, cambio_em=? WHERE id=?', a.orig.moeda, a.orig.valor, `${a.orig.data} ${a.orig.taxa}`, k.id); const cb = a.orig ? `\n${cambio.nota(a.orig)}${k.frequencia === 'unica' ? '' : `\nSe cair outro valor na conta, me diga: _${k.nome} agora é 2000_.`}` : ''; if (k.tipo === 'receita' && k.frequencia !== 'unica') novaRenda = true;
        if (k.frequencia === 'unica') {
          if (!a.data) dom.guardarPendencia(m, 'vencimento', { conta_id: k.id, nome: k.nome });
          partes.push(`${k.tipo === 'receita' ? '💰' : '📌'} *${k.nome}*: ${f(k.valor)}, ${k.tipo === 'receita' ? 'a receber' : 'em aberto'}${a.data ? `, ${k.tipo === 'receita' ? 'previsto para' : 'vence'} ${D.amigavel(k.inicio, hoje)}` : ''}${k.atualizada ? ' (atualizada)' : ''}.${cb}${a.data ? '' : `\n*${k.tipo === 'receita' ? 'Quando deve entrar' : 'Quando vence'}?* Responda só o dia, como _dia 10_.`}`); mostraLivre = !!a.data; continue;
        }
        const quando = k.frequencia === 'semanal' ? `toda ${D.DIAS[k.dia]}`.replace('toda sábado', 'todo sábado').replace('toda domingo', 'todo domingo') : k.frequencia === 'anual' ? `todo ano, dia ${k.dia}` : `todo dia ${k.dia}`;
        partes.push(`${k.tipo === 'receita' ? '💰' : '📌'} *${k.nome}*: ${f(k.valor)}, ${quando}${k.atualizada ? ' (atualizada)' : ''}.${cb}${a.sem_dia ? '\n*Que dia vence?* Usei o dia 10 por enquanto; responda só o dia, como _dia 5_.' : ''}`); if (a.sem_dia) dom.guardarPendencia(m, 'vencimento', { conta_id: k.id, nome: k.nome, mensal: true });
      } else if (a.tipo === 'editar_meta' || a.tipo === 'criar_meta') {
        // o valor gravado tem de ser um dos que a pessoa disse: 5.000,00 nunca vira 50.000
        const ditos = numerosDoSonho(semAcento(porExtenso(m._texto || '')), c.moeda); if (a.valor && ditos.length && !ditos.includes(a.valor) && !a.conferido) { dom.guardarPendencia(m, 'valor_sonho', { a }); partes.push(`Quero gravar o valor certo. *Quanto custa ${a.nome || 'esse sonho'}?* Responda só o valor, como _5000_.`); continue; }
        const mesmo = a.tipo === 'criar_meta' ? dom.metas(c.id).find((y) => !y.realizada && semAcento(y.nome) === semAcento(a.nome)) : dom.metas(c.id).find((y) => y.id === a.meta_id); const conta = (x) => (x.prazo && x.falta ? `\n${x.guardado ? `Faltam ${f(x.falta)}. ` : ''}São ${x.meses} ${x.meses === 1 ? 'mês' : 'meses'} até ${D.nomeMes(x.prazo.slice(0, 7))} de ${x.prazo.slice(0, 4)}: *${f(x.por_mes)} por mês*, ou ${f(x.por_semana)} por semana.` : '');
        if (mesmo) { rodar('UPDATE metas SET alvo=?, prazo=COALESCE(?,prazo) WHERE id=?', a.valor || mesmo.alvo, a.prazo || null, mesmo.id); const x = dom.metas(c.id).find((y) => y.id === mesmo.id); partes.push(`✏️ *${x.nome}* agora é ${f(x.alvo)}${mesmo.alvo !== x.alvo ? ` (antes ${f(mesmo.alvo)})` : ''}.${conta(x)}`); continue; }
        if (a.tipo === 'editar_meta') { partes.push('Não achei esse sonho. Mande *metas* para ver a lista.'); continue; }
        const x = dom.criarMeta(m, a); partes.push(`🎯 Meta criada: *${x.nome}*, ${f(x.alvo)}${x.prazo ? ` até ${D.nomeMes(x.prazo.slice(0, 7))} de ${x.prazo.slice(0, 4)}` : ''}.${conta(x)}\nSe o valor não for esse, me diga: _a ${x.nome.split(' ')[0].toLowerCase()} custa ${Math.round(x.alvo / 100) + 500}_.\nQuando separarem algum valor, me diga: _guardei 200_.`);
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
      } else if (a.tipo === 'corrigir') { const r = ajustar(m, a.valor ? { op: 'valor', valor: a.valor } : a.categoria ? { op: 'categoria', novo: a.categoria } : { op: 'particular', novo: a.particular }, f); partes.push(r.texto); mostraLivre = mostraLivre || !!r.mudou;
      } else if (a.tipo === 'ajustar') { const r = ajustar(m, a, f); partes.push(r.texto); mostraLivre = mostraLivre || !!r.mudou;
      } else if (AJUSTES[a.tipo]) { partes.push(AJUSTES[a.tipo](m, a, f, c));
      } else if (a.tipo === 'nao' && dom.recentes(m).some((x) => x.meu && x.minutos <= 10)) { partes.push(AJUSTES.errado(m, a, f, c));
      } else if (a.tipo === 'desfazer') {
        const r = dom.desfazer(m); if (r[0] && r[0].agenda) { partes.push(`↩️ *${r[0].texto}* voltou para a agenda.`); continue; } if (r[0] && r[0].voltou) { partes.push(`↩️ Desfeito. ${r[0].texto ? `*${r[0].texto}* voltou como estava.` : 'Voltou como estava.'}`); mostraLivre = true; continue; } partes.push(r.length ? `Apagado: ${lista(r.slice(0, 5).map((x) => `${x.descricao} (${f(x.valor)})`))}${r.length > 5 ? ` e mais ${r.length - 5}` : ''}.` : 'Não há nada recente seu para apagar.');
      } else if (a.tipo === 'combinado') {
        rodar('INSERT INTO combinados(casal_id,semana,texto) VALUES(?,?,?)', c.id, D.segundaDaSemana(hoje), a.texto.slice(0, 300)); partes.push(`🤝 Combinado anotado: _${a.texto}_\nNa reunião eu pergunto se deu certo.`);
      } else if (a.tipo === 'consulta') partes.push(consultar(m, a));
      else if (/^agenda_/.test(a.tipo)) partes.push(agd.executar(m, a));
      else if (a.tipo === 'relatorio_pdf') partes.push(pedirPDF(m, a));
      else if (a.tipo === 'reclassificar') partes.push(gs.reclassificar(m, a));
      else if (a.tipo === 'painel') partes.push(duv.textoPainel(dom.linkPainel(m), a.passo));
      else if (a.tipo === 'saldo') { const x = sd.salvar(m, a); const r = sd.resumo(c.id); partes.push(`🏦 *${x.nome}*: ${f(x.valor)}${x.antes !== null && x.antes !== x.valor ? ` (antes ${f(x.antes)}, ${x.valor > x.antes ? 'subiu' : 'baixou'} ${f(Math.abs(x.valor - x.antes))})` : ''}. Guardei em *Relatório › O que vocês têm*${dom.parceiro(m) ? ', e os dois veem' : ''}.\nNão soma na renda do mês.${r.itens.length > 1 ? `\n\nAo todo: *${f(r.total)}*${r.dividas ? `. Descontando as dívidas, ${f(r.liquido)}` : ''}.` : ''}`); }
      else if (a.tipo === 'convidar') { if (dom.parceiro(m)) partes.push(textoConvite(m)); else { dom.guardarPendencia(m, 'convite', {}); const link = dom.linkConvite(c); partes.push(`${PERGUNTAS.dupla_numero.split('\n\n')[0]}${link ? `\n\nSe preferir convidar você mesmo, encaminhe este link:\n${link}` : `\n\nSe preferir, peça para a pessoa me mandar: *Entrar ${c.convite}*`}`); } }
      else if (a.tipo === 'simular') partes.push(simular(c, a));
      else if (a.tipo === 'faturas') partes.push(kt.texto(m, a.nome));
      else if (a.tipo === 'pagar_fatura') partes.push(kt.pagarTexto(m, a));
      else if (a.tipo === 'criar_cartao') { const k = kt.salvar(m, a); partes.push(`💳 *${k.nome}* cadastrado: fecha dia ${k.fecha}, vence dia ${k.vence}${k.limite ? `, limite de ${f(k.limite)}` : ''}.\nAgora é só dizer o cartão ao anotar: _mercado 85 no ${k.nome}_. Para ver, mande *fatura*.`); }
      else if (a.tipo === 'projecao') partes.push(pj.textoProjecao(m));
      else if (a.tipo === 'reserva') partes.push(pj.textoReserva(m));
      else if (a.tipo === 'divisao') partes.push(pj.textoDivisao(m));
      else if (a.tipo === 'encontro') partes.push(ns.textoEncontro(m));
      else if (a.tipo === 'carta') { const k = ns.sortear(c.id); partes.push(`🃏 *${k.tema}*\n\n_${k.texto}_\n\nCada um responde sem pressa. O que vocês conversarem fica entre vocês. Para outra, mande *carta*.`); }
      else if (a.tipo === 'recado') { if (!a.texto) partes.push(dom.parceiro(m) ? `Escreva assim: _recado: obrigado por hoje_. Eu entrego para ${dom.parceiro(m).nome}.` : 'O recado precisa de alguém do outro lado. Mande *convidar*.'); else { const r = ns.mandar(m, a.texto); rodar("UPDATE mensagens SET texto='[recado]' WHERE id=(SELECT MAX(id) FROM mensagens WHERE membro_id=? AND direcao='entrada')", m.id); partes.push(`💛 Recado entregue para ${r.para}. Só vocês dois leem.`); } }
      else if (a.tipo === 'falta_nome') { dom.guardarPendencia(m, 'falta_nome', { valor: a.valor }); partes.push(`${f(a.valor)} de quê? Me diga só o que foi: _mercado_.`); }
      else if (a.tipo === 'falta_valor') { dom.guardarPendencia(m, 'falta_valor', { nome: a.nome, categoria: a.categoria }); partes.push(`Quanto foi *${a.nome}*? Me diga só o valor: _85_.`); }
      else if (a.tipo === 'nada_feito') { const k = acharNome(a.texto, dom.contexto(m).contas); partes.push(k ? `Certo, *${k.nome}* continua em aberto.` : 'Certo, não anotei nada.'); }
      else if (METODO[a.tipo]) partes.push(METODO[a.tipo](m, a, c, f));
      else if (a.tipo === 'conversar' || a.tipo === 'perguntar') partes.push(a.resposta);
      else if (a.tipo === 'dia_ok') partes.push(hb.fechar(m));
      else if (a.tipo === 'avisos') partes.push(hb.escolher(m, a.opcao));
      else if (a.tipo === 'novidades') partes.push(nov.escolher(m, a.opcao));
      else if (a.tipo === 'lembrete_diario') { if (a.ligar) rodar('UPDATE membros SET lembretes=1, silenciado=0 WHERE id=?', m.id); else rodar('UPDATE membros SET lembretes=0 WHERE id=?', m.id); const av = { ...c.avisos, ...(a.ligar ? { diario: true } : {}) }; if (a.ligar && a.hora !== null && a.hora !== undefined) av.hora_diario = Math.min(22, Math.max(6, a.hora)); rodar('UPDATE casais SET avisos=? WHERE id=?', JSON.stringify(av), c.id); partes.push(a.ligar ? `⏰ Combinado. Todo dia, entre ${av.hora_diario}h e ${av.hora_diario + 1}h, eu lembro você de anotar. Para mudar: _lembrete diário às 21h_. Para parar: _parar lembretes_.` : 'Certo, parei as mensagens de todo dia para você: o bom dia e o lembrete da noite. Os avisos de contas e os resumos continuam; para parar tudo, mande *parar avisos*. Para voltar, me diga: _lembrete diário às 19h_.'); }
      else if (a.tipo === 'ajuda') partes.push(AJUDA());
      else if (a.tipo === 'saudacao') partes.push(`Oi, ${m.nome}! ${fraseLivre(c.id)}\n\nMe conte um gasto ou mande *ajuda* para ver o que eu faço.`);
      else if (a.tipo === 'agradecimento') partes.push('Conta comigo. 💚');
      else if (['sim', 'nao', 'pular'].includes(a.tipo)) partes.push('Tudo certo. Quando quiser, me conte um gasto ou mande *resumo*.');
    } catch (e) { if (!(e instanceof dom.Erro)) throw e; partes.push(e.message); }
  }
  if (novaRenda && !/^igual$/.test((dom.pendencia(m) || {}).tipo)) partes.push(somaDasRendas(m, f));
  if (mostraLivre) partes.push(fraseLivre(c.id));
  if (acoes.some((a) => a.tipo === 'lancar' && a.lancamentos.some((l) => l.tipo === 'receita')) && !/^(igual|vencimento|fatura|falta_|reuniao)/.test((dom.pendencia(m) || {}).tipo)) { const q = ent.perguntar(m); if (q) partes.push(q); }
  // várias contas fixas seguidas ficam juntas, sem linhas em branco
  return partes.filter(Boolean).reduce((t, p, i) => t + (i === 0 ? '' : /^[📌💰]/u.test(p) && /^[📌💰]/u.test(partes[i - 1]) ? '\n' : '\n\n') + p, '');
}

/* ---------- mexer no que já foi anotado ---------- */
const comDia = (x, hoje, f) => `*${x.descricao}*, ${f(x.valor)}, ${D.amigavel(x.data, hoje)}`;
/* Qual lançamento a pessoa quer mexer? Devolve itens, ou uma pergunta quando há dúvida de verdade */
function acharAlvo(m, a, f) {
  const hoje = D.hoje(dom.casal(m.casal_id).fuso); const rs = dom.recentes(m); if (a.id) { const x = rs.find((r) => r.id === a.id); if (x) return { itens: [x] }; }
  if (a.nome) {
    let xs = porNome(a.nome, rs); if (!xs.length) return { falta: true }; if (a.de && xs.some((x) => x.valor === a.de)) xs = xs.filter((x) => x.valor === a.de);
    if (xs.some((x) => x.meu) && !a.de) { const meus = xs.filter((x) => x.meu); if (meus[0].minutos <= 60 * 24) xs = meus; }
    const perto = xs.filter((x) => x.minutos <= 60 * 48); if (perto.length > 1 && !(perto[0].minutos <= 5 && perto[1].minutos > 20) && perto.some((x) => x.valor !== perto[0].valor)) return { qual: perto.slice(0, 5) };
    return { itens: [xs[0]] };
  }
  const meus = rs.filter((x) => x.meu); if (a.de) { const xs = meus.filter((x) => x.valor === a.de); if (xs.length) return { itens: [xs[0]] }; }
  if (a.citado) { const x = rs.find((r) => r.id === a.citado); if (x) return { itens: [x] }; }
  const u = dom.pendencia(m); if (u && u.tipo === 'ultimo' && u.dados.antes && Date.now() - Date.parse(u.criado.replace(' ', 'T') + 'Z') < 30 * 60000) { const ids = new Set(u.dados.antes.map((x) => x.id)); const xs = rs.filter((x) => ids.has(x.id)); if (xs.length) return xs.length === 1 || a.op !== 'valor' ? { itens: xs } : { qual: xs.slice(0, 5) }; } // continua falando do que acabou de mudar
  if (!meus.length) return { falta: true }; const lote = meus.filter((x) => x.lote === meus[0].lote); if (lote.length === 1) return { itens: lote };
  return ['data', 'forma', 'quem', 'tipo', 'particular', 'apagar'].includes(a.op) ? { itens: lote } : { qual: lote.slice().reverse().slice(0, 5) };
}
/* Conta fixa ou sonho criado depois do último gasto: "era 1600" fala dele */
function criadoDepois(m, a) {
  const u = dom.recentes(m).find((x) => x.meu); const t = a.nome ? '' : u ? u.criado : '0'; const k = um("SELECT 'conta' de, id, nome, valor, criado FROM contas WHERE casal_id=? AND ativa=1 AND criado>=datetime('now','-1 day') ORDER BY id DESC LIMIT 1", m.casal_id); const g = um("SELECT 'meta' de, id, nome, alvo valor, criado FROM metas WHERE casal_id=? AND ativa=1 AND criado>=datetime('now','-1 day') ORDER BY id DESC LIMIT 1", m.casal_id);
  if (a.nome) return acharNome(semAcento(a.nome), dom.contexto(m).contas.map((x) => ({ ...x, de: 'conta' }))) || null;
  return [k, g].filter((x) => x && x.criado > t).sort((x, y) => (x.criado < y.criado ? 1 : -1))[0] || null;
}
function ajustar(m, a, f) {
  const hoje = D.hoje(dom.casal(m.casal_id).fuso); const par = dom.parceiro(m);
  if (a.op === 'apagar_tudo') return { texto: `Para começar do zero, mande *zerar*. Se é só um ou outro, me diga qual. Os últimos foram:\n${dom.recentes(m).slice(0, 5).map((x) => `• ${comDia(x, hoje, f)}`).join('\n')}\n\nExemplo: _apaga o ${(dom.recentes(m)[0] || { descricao: 'mercado' }).descricao.toLowerCase()}_.` };
  if (a.op === 'repetido') {
    const rs = dom.recentes(m); const n = rs.find((x) => x.meu); if (!n) return { texto: 'Não achei nada recente seu para apagar.' }; const igual = rs.find((x) => x.id !== n.id && x.tipo === n.tipo && x.valor === n.valor && semAcento(x.descricao) === semAcento(n.descricao));
    if (!igual) { const outro = rs.find((x) => x.id !== n.id && rs.some((y) => y.id !== x.id && y.valor === x.valor && y.tipo === x.tipo && semAcento(y.descricao) === semAcento(x.descricao))); if (!outro) return { texto: `${comDia(n, hoje, f)}, está anotado uma vez só. Se quiser tirar, responda *apagar*.` }; return tirar(m, [outro], f, 'Tirei o repetido'); }
    return tirar(m, [n], f, 'Tirei o repetido');
  }
  if (a.op === 'apagar' && !a.nome && !a.id && !a.de) { const u = dom.pendencia(m); if (u && u.tipo === 'ultimo' && u.dados.aporte) { const r = dom.desfazer(m); if (r.length) return { texto: `🗑️ Apaguei o valor guardado de ${f(r[0].valor)}.`, mudou: true }; } }
  if (a.nomes) { const xs = a.nomes.map((n) => porNome(n, dom.recentes(m))[0]).filter(Boolean); return tirar(m, [...new Map(xs.map((x) => [x.id, x])).values()], f); }
  if (a.op === 'apagar' && a.quantos) return tirar(m, dom.recentes(m).filter((x) => x.meu).slice(0, a.quantos), f);
  if (['valor', 'somar', 'subtrair', 'nome'].includes(a.op) && !a.id && !a.citado && !a.de) {
    const k = criadoDepois(m, a); const temGasto = a.nome && porNome(a.nome, dom.recentes(m)).length;
    if (k && !temGasto) { const novo = a.op === 'somar' ? k.valor + a.valor : a.op === 'subtrair' ? k.valor - a.valor : a.valor || k.valor; if (novo > 0) { if (a.op === 'nome') rodar(`UPDATE ${k.de === 'meta' ? 'metas' : 'contas'} SET nome=? WHERE id=?`, a.novo.slice(0, 60), k.id); else rodar(k.de === 'meta' ? 'UPDATE metas SET alvo=? WHERE id=?' : 'UPDATE contas SET valor=? WHERE id=?', novo, k.id); return { texto: `✏️ *${a.op === 'nome' ? a.novo : k.nome}*${a.op === 'nome' ? '' : `: de ${f(k.valor)} para *${f(novo)}*`}.`, mudou: k.de !== 'meta' }; } }
  }
  const alvo = acharAlvo(m, a, f); const nomeado = a.nome || null;
  if (alvo.falta) {
    if (a.op === 'valor' && nomeado) return { texto: lancarComContas(m, [{ tipo: 'despesa', valor: a.valor, descricao: nomeado[0].toUpperCase() + nomeado.slice(1), categoria: reconhecer(nomeado, 'despesa', dom.contexto(m)), data: hoje, parcelas: 1 }], 'texto'), mudou: true };
    const rs = dom.recentes(m).filter((x) => x.meu).slice(0, 4); return { texto: `${nomeado ? `Não achei *${nomeado}* entre os últimos lançamentos.` : 'Não achei nada recente seu para mudar.'}${rs.length ? `\nOs seus últimos:\n${rs.map((x) => `• ${comDia(x, hoje, f)}`).join('\n')}` : ' No painel dá para mudar qualquer um: mande *painel*.'}` };
  }
  if (alvo.qual) { const { id, ...resto } = a; dom.guardarPendencia(m, 'qual', { a: resto, ids: alvo.qual.map((x) => x.id) }); return { texto: `*Qual deles?*\n${alvo.qual.map((x, i) => `${i + 1}. ${comDia(x, hoje, f)}`).join('\n')}\n\nResponda só o número.` }; }
  const x = alvo.itens[0];
  // "o mercado foi 95" horas depois é outra compra, não correção
  if (a.op === 'valor' && a.duvida && (x.minutos > 180 || !x.meu)) return { texto: lancarComContas(m, [{ tipo: x.tipo, valor: a.valor, descricao: x.descricao, categoria: { chave: x.chave }, data: hoje, parcelas: 1 }], 'texto'), mudou: true };
  if (a.op === 'apagar') return tirar(m, alvo.itens, f);
  const muda = {}; let frase; const n = alvo.itens.length; const quem = n > 1 ? `${n} lançamentos` : x.descricao;
  if (a.op === 'valor') { if (a.valor === x.valor) return { texto: `*${x.descricao}* já está com ${f(x.valor)}.` }; muda.valor = a.valor; frase = `✏️ *${x.descricao}*: de ${f(x.valor)} para *${f(a.valor)}*.`; }
  else if (a.op === 'somar') { muda.valor = x.valor + a.valor; frase = `➕ *${x.descricao}*: ${f(x.valor)} + ${f(a.valor)} = *${f(muda.valor)}*.`; }
  else if (a.op === 'subtrair') { muda.valor = x.valor - a.valor; if (muda.valor <= 0) return { texto: `*${x.descricao}* tem ${f(x.valor)}; não dá para tirar ${f(a.valor)}. Para apagar inteiro, responda *apagar*.` }; frase = `➖ *${x.descricao}*: ${f(x.valor)} − ${f(a.valor)} = *${f(muda.valor)}*.`; }
  else if (a.op === 'tipo') { if (alvo.itens.every((y) => y.tipo === a.novo)) return { texto: `*${quem}* já está como ${a.novo === 'receita' ? 'entrada' : 'gasto'}.` }; muda.tipo = a.novo; muda.categoriaNova = a.categoria || reconhecer(x.descricao, a.novo, dom.contexto(m)); frase = `🔄 *${quem}*${n > 1 ? '' : `, ${f(x.valor)},`} agora é ${a.novo === 'receita' ? '*entrada*, não gasto' : '*gasto*, não entrada'}.`; }
  else if (a.op === 'data') { muda.data = a.data; frase = `📅 *${quem}*: ficou para ${D.amigavel(a.data, hoje)}.`; }
  else if (a.op === 'forma') { muda.forma = a.novo; frase = `💳 *${quem}*: pago ${{ pix: 'no Pix', credito: 'no crédito', debito: 'no débito', dinheiro: 'em dinheiro', boleto: 'no boleto' }[a.novo] || `com ${a.novo}`}.`; }
  else if (a.op === 'quem') { const p = a.novo === 'par' ? par : m; if (!p) return { texto: 'Seu par ainda não entrou. Mande *convidar* e eu preparo o convite.' }; muda.membro_id = p.id; frase = `👤 *${quem}*: quem pagou foi ${p.id === m.id ? 'você' : p.nome}.`; }
  else if (a.op === 'particular') { muda.particular = a.novo; frase = `${a.novo ? '🔒' : '👫'} *${quem}* agora é ${a.novo ? 'particular' : 'do casal'}.`; }
  else if (a.op === 'nome') { muda.descricao = capitalizar(a.novo); frase = `✏️ *${x.descricao}* agora se chama *${muda.descricao}*.`; }
  else if (a.op === 'categoria') { muda.categoria = a.novo; frase = `🏷️ *${quem}* agora está em ${nomeCat(m.casal_id, a.novo, x.tipo)}.`; }
  else if (a.op === 'trocar') { const k = a.categoria || reconhecer(a.novoNome, x.tipo, dom.contexto(m)) || reconhecer(a.novoNome, 'receita', dom.contexto(m)); const ehEntrada = k && k.chave && ['salario', 'extra', 'outras_receitas'].includes(k.chave); muda.descricao = capitalizar(a.novoNome); muda.tipo = ehEntrada ? 'receita' : x.tipo; muda.categoria = k || { chave: muda.tipo === 'receita' ? 'outras_receitas' : 'outros' }; if (a.valor) muda.valor = a.valor; frase = `🔄 Troquei *${x.descricao}*, ${f(x.valor)}, por *${muda.descricao}*, ${f(a.valor || x.valor)} · ${nomeCat(m.casal_id, muda.categoria, muda.tipo)}.`; }
  else if (a.op === 'varios') { const ps = []; for (const k of ['valor', 'data', 'forma', 'tipo', 'categoria', 'descricao']) if (a.muda[k] !== undefined) muda[k] = a.muda[k]; if (a.muda.quem && (a.muda.quem === 'eu' || par)) muda.membro_id = a.muda.quem === 'par' ? par.id : m.id; if (typeof a.muda.particular === 'boolean') muda.particular = a.muda.particular; if (muda.tipo && muda.tipo !== x.tipo) { ps.push(muda.tipo === 'receita' ? 'agora é *entrada*' : 'agora é *gasto*'); muda.categoriaNova = muda.categoria; } if (muda.valor && muda.valor !== x.valor) ps.push(`de ${f(x.valor)} para *${f(muda.valor)}*`); if (muda.descricao && muda.descricao !== x.descricao) ps.push(`agora se chama *${muda.descricao}*`); if (muda.categoria) ps.push(`em ${nomeCat(m.casal_id, muda.categoria, muda.tipo || x.tipo)}`); if (muda.data) ps.push(D.amigavel(muda.data, hoje)); if (muda.forma) ps.push(`pago com ${muda.forma}`); if (muda.membro_id) ps.push(`quem pagou foi ${muda.membro_id === m.id ? 'você' : par.nome}`); if (typeof muda.particular === 'boolean') ps.push(muda.particular ? 'particular' : 'do casal'); if (!ps.length) return { texto: `*${x.descricao}* já está assim.` }; frase = `✏️ *${x.descricao}*: ${ps.join(', ')}.`; }
  else if (a.op === 'parcelas') { const antes = dom.apagarLanc(m, x.id); const r = dom.lancar(m, [{ tipo: 'despesa', valor: x.valor, parcelas: a.novo, descricao: x.descricao, categoria_id: antes[0].categoria_id, data: x.data, forma: x.forma || 'credito', particular: !!x.particular, membro_id: x.membro_id }]); dom.guardarPendencia(m, 'ultimo', { antes, remover: r.ids, texto: x.descricao }); return { texto: `💳 *${x.descricao}*: ${f(x.valor)} em ${a.novo}x de ${f(Math.floor(x.valor / a.novo))}.`, mudou: true }; }
  else return { texto: 'Me diga o que mudar: o valor, o dia ou o nome.' };
  const antes = alvo.itens.flatMap((y) => dom.alterar(m, y.id, muda)); dom.guardarPendencia(m, 'ultimo', { antes, texto: n > 1 ? null : x.descricao, ...(a.duvida ? { outra: { valor: a.valor, descricao: x.descricao, chave: x.chave, tipo: x.tipo } } : {}) });
  return { texto: `${frase}${a.duvida ? '\nSe foi outra compra, responda *outra*.' : ''}`, mudou: ['valor', 'tipo', 'data', 'particular'].some((k) => muda[k] !== undefined) };
}
const capitalizar = (s) => { const x = require('./categorias').nomeCurto(s) || String(s); return x[0].toUpperCase() + x.slice(1); };
function tirar(m, itens, f, titulo = 'Apaguei') { if (!itens.length) return { texto: 'Não achei nada recente seu para apagar.' }; const antes = itens.flatMap((x) => dom.apagarLanc(m, x.id)); dom.guardarPendencia(m, 'ultimo', { antes, texto: itens.length === 1 ? itens[0].descricao : null }); return { texto: `🗑️ ${titulo}: ${lista(itens.map((x) => `*${x.descricao}* (${f(x.valor)})`))}. Se foi engano, responda *desfazer*.`, mudou: true }; }
/* Mostra exatamente o que vai sumir antes de apagar */
function avisoZerar(m, tudo, c) {
  dom.guardarPendencia(m, 'zerar', { tudo }); const n = (sql) => um(sql, c.id).n; const par = dom.parceiro(m); const s = (q, um1, ms) => (q ? `• ${q} ${q === 1 ? um1 : ms}` : '');
  const l = [s(n('SELECT COUNT(*) n FROM lancamentos WHERE casal_id=?'), 'lançamento', 'lançamentos'), s(n('SELECT COUNT(*) n FROM combinados WHERE casal_id=?'), 'combinado', 'combinados'), ...(tudo ? [s(n('SELECT COUNT(*) n FROM contas WHERE casal_id=? AND ativa=1'), 'conta ou salário fixo', 'contas e salários fixos'), s(n('SELECT COUNT(*) n FROM metas WHERE casal_id=?'), 'sonho', 'sonhos'), s(n('SELECT COUNT(*) n FROM categorias WHERE casal_id=? AND limite IS NOT NULL'), 'limite', 'limites'), s(n('SELECT COUNT(*) n FROM dividas WHERE casal_id=?'), 'dívida', 'dívidas')] : [])].filter(Boolean);
  return `⚠️ Vou apagar ${tudo ? '*tudo*' : '*os lançamentos*'}${par ? `, seu e de ${par.nome}` : ''}:\n${l.join('\n') || '• não há nada anotado, só as configurações'}\n\n*Não tem volta.* Para guardar uma cópia antes, use *Ajustes › Baixar tudo* no painel.\n\nPosso apagar? Responda *sim* ou *não*.`;
}
const AJUSTES = {
zerar: (m, a, f, c) => { if (a.tudo !== undefined) return avisoZerar(m, a.tudo, c); dom.guardarPendencia(m, 'zerar', {}); return `*O que você quer apagar?*\n1. *Tudo*: volta ao primeiro dia, como se nunca tivessem mandado nada.\n2. *Só os lançamentos*: contas fixas, sonhos, limites e ajustes ficam.\n\nResponda *1* ou *2*. Para desistir, responda *não*.`; },
  tirar_limite: (m, a, f, c) => { const k = dom.definirLimite(c.id, a.categoria, null); return `Tirei o limite de *${k.nome}*.`; },
  apagar_sonho: (m, a, f) => { const x = dom.metas(m.casal_id).find((y) => y.id === a.meta_id); if (!x) return 'Não achei esse sonho.'; if (!a.certo) { dom.guardarPendencia(m, 'confirmar', { acoes: [{ ...a, certo: true }] }); return `Apagar o sonho *${x.nome}*${x.guardado ? ` e o registro dos ${f(x.guardado)} guardados` : ''}? Responda *sim* ou *não*.`; } rodar('DELETE FROM metas WHERE id=? AND casal_id=?', x.id, m.casal_id); return `Apaguei o sonho *${x.nome}*.`; },
  apagar_combinado: (m, a, f, c) => { const x = um('SELECT * FROM combinados WHERE casal_id=? ORDER BY id DESC LIMIT 1', c.id); if (!x) return 'Não há combinado anotado.'; rodar('DELETE FROM combinados WHERE id=?', x.id); return `Apaguei o combinado: _${x.texto}_.`; },
  editar: (m, a, f, c) => {
    const hoje = D.hoje(c.fuso); const rs = dom.recentes(m).filter((x) => x.meu); let x = a.id && rs.find((r) => r.id === a.id); const xs = a.nome ? porNome(a.nome, rs) : rs; if (!x && a.nome && xs.length === 1) x = xs[0];
    if (x) { dom.guardarPendencia(m, 'corrigindo', { id: x.id }); return `✏️ ${comDia(x, hoje, f)}.\n\n*Como é o certo?* Mande só o valor novo, como _115_, ou diga: _soma 15_, _era farmácia_, _foi ontem_, _apagar_.`; }
    if (!xs.length) return a.nome ? `Não achei *${a.nome}* entre os seus últimos lançamentos. Mande *editar* para ver a lista.` : 'Você ainda não anotou nada recente. No painel dá para editar qualquer lançamento: mande *painel*.';
    const l = xs.slice(0, 6); dom.guardarPendencia(m, 'qual', { a: { tipo: 'editar' }, ids: l.map((r) => r.id) }); return `*Qual você quer editar?*\n${l.map((r, i) => `${i + 1}. ${comDia(r, hoje, f)}`).join('\n')}\n\nResponda só o número.`;
  },
  errado: (m, a, f, c) => { const u = dom.recentes(m).find((x) => x.meu); if (!u) return 'Me diga o que ficou errado e como é o certo.'; dom.guardarPendencia(m, 'corrigindo', { id: u.id }); return `O último foi ${comDia(u, D.hoje(c.fuso), f)}, como ${u.tipo === 'receita' ? 'entrada' : 'gasto'}.\n\n*O que está errado?* Me diga o certo, por exemplo: _foi 95_, _era farmácia_, _é entrada_, _foi ontem_ ou _apagar_.`; },
  nao_e_gasto: (m, a, f) => { const r = acharAlvo(m, { ...a, op: 'tipo' }, f); if (!r.itens) return 'Não achei esse lançamento. Me diga o nome dele, assim: _apaga o mercado_.'; const x = r.itens[0]; dom.guardarPendencia(m, 'nao_gasto', { id: x.id }); return `Certo, *${x.descricao}* de ${f(x.valor)} não é gasto. É dinheiro que *entrou* ou quer *apagar*?`; },
  saque: (m, a, f) => { dom.guardarPendencia(m, 'saque', { valor: a.valor }); return `Não anotei os ${f(a.valor)} como gasto: o dinheiro só mudou de lugar. Quando gastar, me conte cada coisa.\n\nSe preferir contar tudo como gasto agora, responda *lançar*.`; },
  atualizar_conta: (m, a, f) => { const k = um('SELECT * FROM contas WHERE id=? AND casal_id=?', a.conta_id, m.casal_id); rodar('UPDATE contas SET valor=?, dia=? WHERE id=?', a.valor || k.valor, a.dia || k.dia, k.id); dom.guardarPendencia(m, 'ultimo', { conta: k }); return `${k.tipo === 'receita' ? '💰' : '📌'} *${k.nome}* atualizado: ${a.valor ? `de ${f(k.valor)} para *${f(a.valor)}*` : `agora é dia *${a.dia}*`}. Não anotei como ${k.tipo === 'receita' ? 'entrada' : 'gasto'}; só mudei a conta fixa.`; },
  encerrar_conta: (m, a, f) => { const k = um('SELECT * FROM contas WHERE id=? AND casal_id=?', a.conta_id, m.casal_id); rodar('UPDATE contas SET ativa=0 WHERE id=?', k.id); dom.guardarPendencia(m, 'ultimo', { conta: k }); return `*${k.nome}* (${f(k.valor)}) saiu das contas fixas. O que já foi pago continua no histórico. Se foi engano, responda *desfazer*.`; },
};
/* Respostas às perguntas que os ajustes fazem. Devolve null quando a pessoa mudou de assunto. */
function responderPergunta(m, texto, lido, pend, origem) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const t = semAcento(texto).replace(/[.!]+$/, '').trim(); const a0 = lido.acoes[0] || {}; const d = pend.dados; const vai = (a) => executar(m, [a], origem); const tipo = pend.tipo;
  if (/^agenda_/.test(tipo)) { const r = agd.responder(m, texto, pend, a0.tipo, dom.contexto(m)); return r && r.marcar_reuniao ? vai({ tipo: 'marcar_reuniao', dia: r.dia, hora: r.hora }) : r; }
  if (tipo === 'ultimo') {
    if (d.substitui && /^(corrigir|corrige|corrija|correcao|era (uma )?correcao|(era |e )?para corrigir|substitui|substituir|trocar|troca|e o mesmo|era o mesmo|mesmo)$/.test(t)) { const v = dom.recentes(m).find((x) => x.id === d.substitui); if (!v) return null; const n = dom.recentes(m).find((x) => x.meu); const antes = dom.apagarLanc(m, v.id); dom.guardarPendencia(m, 'ultimo', { antes, texto: v.descricao }); return `✏️ Corrigido: tirei o de ${f(v.valor)} e ficou só *${n.descricao}*, *${f(n.valor)}*.\n\n${fraseLivre(c.id)}`; }
    if (d.outra && /^(outra|outro|e outra|e outro|foi outra|foi outro|outra compra|sao dois|sao duas|foram dois|foram duas|compra nova|nova|novo)$/.test(t)) { dom.restaurar(m, d.antes); dom.limparPendencia(m); const o = d.outra; return vai({ tipo: 'lancar', lancamentos: [{ tipo: o.tipo, valor: o.valor, descricao: o.descricao, categoria: { chave: o.chave }, data: D.hoje(c.fuso), parcelas: 1 }] }).replace(/\nVocê já tinha anotado[^\n]*/, ''); }
    return null;
  }
  if (tipo === 'valor_sonho') {
    if (['nao', 'pular'].includes(a0.tipo)) { dom.limparPendencia(m); return 'Certo, não gravei.'; } const ns = numerosDoSonho(semAcento(porExtenso(texto)), c.moeda); if (ns.length !== 1 || t.split(' ').length > 8) return null;
    dom.limparPendencia(m); return executar(m, [{ ...d.a, valor: ns[0], conferido: true }], origem);
  }
  if (tipo === 'renda_arquivo') {
    if (a0.tipo === 'sim' || /^(sim|e renda|renda|e salario|salario|soma)\b/.test(t)) { dom.limparPendencia(m); return executar(m, [{ tipo: 'lancar', lancamentos: d.itens }], 'texto'); }
    if (['nao', 'pular'].includes(a0.tipo) || /\b(resgate|transferencia|devolucao|estorno|investimento)\b/.test(t)) { dom.limparPendencia(m); return 'Certo, não somei na renda.'; } return null;
  }
  if (tipo === 'repetida') {
    const sim = a0.tipo === 'sim' || /^(sim|e o mesmo|e a mesma|mesm[oa]|repetid[oa]|e repetid[oa]|duplicad[oa])\b/.test(t); const nao = ['nao', 'pular'].includes(a0.tipo) || /^(nao|sao diferentes|diferentes?|sao dois|sao duas)\b/.test(t); if (!sim && !nao) return null;
    dom.limparPendencia(m); const s = ent.resolver(m, d.chave, sim); const r = !s ? 'Essa entrada já tinha mudado. Está tudo certo.' : sim ? `Certo, agora ${f(s.valor)} conta uma vez só. Entra no mês: *${f(an.mes(c.id).entradas)}*.` : 'Certo, são diferentes. Deixei as duas.'; const mais = ent.perguntar(m); return `${r}\n\n${mais || fraseLivre(c.id)}`;
  }
  if (tipo === 'igual') {
    const ks = d.ids.map((id) => um('SELECT * FROM contas WHERE id=? AND casal_id=? AND ativa=1', id, c.id)).filter(Boolean); const n = t.match(/^(?:o |a |opcao |numero |e )*(\d)$/); let k; const depoisDe = (r) => (d.resto && d.resto.length ? `${r}\n\n${executar(m, d.resto, origem)}` : r);
    if (['nao', 'pular'].includes(a0.tipo)) { dom.limparPendencia(m); return depoisDe('Certo, deixei como estava.'); }
    if (n) { if (+n[1] < 1 || +n[1] > ks.length + 1) return `Responda de 1 a ${ks.length + 1}.`; k = ks[+n[1] - 2]; } else if (t.split(' ').length <= 14 && !/\d/.test(t)) { if (/\b(troc\w+|novo valor|mudou|aument\w+|baixou|atualiz\w+|substitu\w+|corrig\w+|correcao|e o mesmo|e a mesma|mesm[ao])\b/.test(t)) k = ks.length === 1 ? ks[0] : acharNome(t, ks); else if (!/\b(outr[ao]|som\w+|nov[ao]|duas|dois|diferente|separad\w+|adicion\w+|acrescent\w+|alem)\b/.test(t)) return a0.tipo === 'sim' ? 'É outra, para somar, ou o novo valor? Responda *1* para somar ou *2* para trocar.' : null; else k = undefined; if (k === null) return 'De qual delas é o novo valor? Responda só o número.'; } else return null;
    dom.limparPendencia(m); const a = d.a;
    if (k) { rodar('UPDATE contas SET valor=?, dia=COALESCE(?,dia) WHERE id=?', a.valor, a.frequencia === 'unica' ? null : a.dia, k.id); if (a.frequencia === 'unica' && a.data) rodar('UPDATE contas SET inicio=?, dia=? WHERE id=?', a.data, +a.data.slice(8), k.id); const kk = um('SELECT * FROM contas WHERE id=?', k.id); return depoisDe(`✏️ *${kk.nome}*: de ${f(k.valor)} para *${f(kk.valor)}*${kk.frequencia === 'unica' ? '' : `, ${quandoConta(kk)}`}.`); }
    if (a.tipo_conta === 'receita' && GENERICA.test(semAcento(a.nome))) a.nome = 'Outra renda'; return executar(m, [{ ...a, modo: 'nova' }, ...(d.resto || [])], origem);
  }
  if (tipo === 'cambio') {
    if (['nao', 'pular'].includes(a0.tipo)) { dom.limparPendencia(m); return 'Certo, não anotei. Quando souber o valor em reais, me conte.'; } const v = t.match(/^(?:da |e |deu |uns |cerca de |em torno de |mais ou menos |cai |caem |r\$ ?)*(\d[\d.,]*(?:\s*mil)?)(?: reais| por mes)*$/); return v ? { refazer: cambio.comReais(d.texto, lerNumero(v[1], c.moeda)) } : null;
  }
  if (tipo === 'qual') {
    const rs = d.ids.map((id) => dom.recentes(m).find((x) => x.id === id)).filter(Boolean); if (a0.tipo === 'nao' || a0.tipo === 'pular') { dom.limparPendencia(m); return 'Certo, não mudei nada.'; }
    if (/^(os dois|as duas|todos|todas|os tres|tudo)$/.test(t) && d.a.op === 'apagar') { dom.limparPendencia(m); return `${tirar(m, rs, f).texto}\n\n${fraseLivre(c.id)}`; }
    const ord = { primeiro: 0, primeira: 0, segundo: 1, segunda: 1, terceiro: 2, terceira: 2, ultimo: rs.length - 1, ultima: rs.length - 1 }[(t.match(/\b(primeir[oa]|segund[oa]|terceir[oa]|ultim[oa])\b/) || [])[1]]; const num = t.match(/^(?:o |a |numero |opcao )*(\d)$/); const val = (t.match(/\d[\d.,]*/) || [])[0];
    const x = ord !== undefined && t.split(' ').length <= 4 ? rs[ord] : num ? rs[+num[1] - 1] : t.split(' ').length <= 5 ? (val && rs.find((r) => r.valor === lerNumero(val, c.moeda))) || (!val && porNome(t, rs)[0]) : null; if (!x) return null; dom.limparPendencia(m); return vai({ ...d.a, duvida: false, id: x.id });
  }
  if (tipo === 'corrigindo') {
    if (['nao', 'pular'].includes(a0.tipo) || /^(nada|esta certo|ta certo|ta bom)$/.test(t)) { dom.limparPendencia(m); return 'Certo, deixei como estava.'; }
    if (a0.tipo === 'falta_nome') return vai({ tipo: 'ajustar', op: 'valor', valor: a0.valor, id: d.id }); if (a0.tipo === 'desfazer') return vai({ tipo: 'ajustar', op: 'apagar', id: d.id });
    if (a0.tipo === 'falta_valor') return vai({ tipo: 'ajustar', op: 'trocar', novoNome: a0.nome, categoria: a0.categoria, id: d.id }); if (a0.tipo === 'ajustar') return vai(a0.nome || a0.de ? a0 : { ...a0, id: d.id });
    if (/^(o )?valor$/.test(t)) return 'Qual é o valor certo?'; if (/^(entrada|receita|recebi)$/.test(t)) return vai({ tipo: 'ajustar', op: 'tipo', novo: 'receita', id: d.id }); if (/^(gasto|despesa)$/.test(t)) return vai({ tipo: 'ajustar', op: 'tipo', novo: 'despesa', id: d.id });
    return null;
  }
  if (tipo === 'nao_gasto') { if (/\b(entr\w+|receb\w+|ganh\w+|receita|renda)\b/.test(t)) return vai({ tipo: 'ajustar', op: 'tipo', novo: 'receita', id: d.id }); if (/\b(apag\w*|exclu\w*|tira|remov\w*|nenhum|nada)\b/.test(t)) return vai({ tipo: 'ajustar', op: 'apagar', id: d.id }); return null; }
  if (tipo === 'zerar') {
    if (['nao', 'pular'].includes(a0.tipo)) { dom.limparPendencia(m); return 'Certo, não apaguei nada.'; } const par = dom.parceiro(m);
    if (d.tudo === undefined) { const q = /^(o |opcao |a )?(1|um|primeir[oa]|tudo)$/.test(t) ? true : /^(o |opcao |a )?(2|dois|segund[oa]|(so )?(os )?lancamentos)$/.test(t) ? false : a0.tipo === 'zerar' ? a0.tudo : undefined; return q === undefined ? null : avisoZerar(m, q, c); }
    if (!(a0.tipo === 'sim' || /^(sim\b.*|confirmo.*|pode.*|zerar|zera|apaga|apagar|apaga tudo|zera tudo|zerar tudo)$/.test(t))) { dom.limparPendencia(m); return a0.tipo && !['falta_nome', 'falta_valor'].includes(a0.tipo) ? `Não apaguei nada.\n\n${executar(m, lido.acoes, origem)}` : 'Não apaguei nada. Se quiser apagar, mande *zerar tudo* e responda *sim*.'; }
    dom.zerar(c.id, d.tudo); if (par && par.telefone) require('./canais').enfileirar(par, `${m.nome} apagou ${d.tudo ? 'todos os dados' : 'os lançamentos'} de vocês. O controle recomeça do zero.`);
    if (d.tudo) { return `🧹 Pronto, apaguei tudo: lançamentos, contas, salário, sonhos, limites e combinados.\n\n${comecar(m)}`; } return '🧹 Pronto, lançamentos apagados. Contas fixas, sonhos, limites e ajustes continuam. Para apagar isso também, mande *zerar tudo*.\n\nPode mandar o primeiro gasto: _mercado 85_.';
  }
  if (tipo === 'interesse') { if (a0.tipo === 'sim' || /^(pode|sim|autorizo|pode passar|claro|quero)\b/.test(t)) { dom.limparPendencia(m); cs.registrarInteresse(m, d.valor); return `Pronto. ${cfg('oferta_nome')} vai chamar você no WhatsApp.${cfg('link_consultoria') ? `\n\nSe preferir já escolher um horário: ${cfg('link_consultoria')}` : ''}\n\nVá à conversa com calma: pergunte prazos, taxas e o que acontece se vocês precisarem parar. Decidam juntos.`; } if (['nao', 'pular'].includes(a0.tipo)) { dom.limparPendencia(m); cs.pausarOferta(c.id, 90); return 'Certo, não passei nada para ninguém.'; } return null; }
  if (tipo === 'saque') { if (/^(lancar|lanca|gasto|sim|pode lancar)$/.test(t)) { dom.limparPendencia(m); return vai({ tipo: 'lancar', lancamentos: [{ tipo: 'despesa', valor: d.valor, descricao: 'Saque', categoria: null, data: D.hoje(c.fuso), parcelas: 1 }] }); } return null; }
  if (tipo === 'classificar') {
    if (/^(e |foi |um |uma )*(gasto|despesa|saida|paguei|gastei)$/.test(t)) return vai({ tipo: 'falta_nome', valor: d.valor }); if (/^(e |foi |um |uma )*(entrada|receita|recebi|ganhei|entrou)$/.test(t)) { dom.limparPendencia(m); return vai({ tipo: 'lancar', lancamentos: [{ tipo: 'receita', valor: d.valor, descricao: 'Entrada', categoria: null, data: D.hoje(c.fuso), parcelas: 1 }] }); }
    if (/^(e |foi |era |uma? )*(correcao|corrigir|corrige)$/.test(t)) return vai({ tipo: 'ajustar', op: 'valor', valor: d.valor }); if (['nao', 'pular'].includes(a0.tipo)) { dom.limparPendencia(m); return 'Certo, não anotei nada.'; } return null;
  }
  if (tipo === 'confirmar') { if (a0.tipo === 'sim') { dom.limparPendencia(m); return executar(m, d.acoes, origem); } if (a0.tipo === 'nao') { dom.limparPendencia(m); return 'Certo, não anotei. Me conte de novo com o nome e o valor, assim: _mercado 85_.'; } return null; }
  return null;
}

/* "Posso gastar 300 num tênis?" Mostra como fica, sem anotar */
/* O que a compra faz com os próximos meses e com o sonho mais perto */
function verDepois(c, a, f) {
  const s = pj.simular(c.id, { valor: a.total || a.valor * (a.parcelas || 1), parcelas: a.parcelas || 1 }); if (s.falta_renda) return ''; const l = []; const futuro = s.meses.slice(1).find((x) => x.depois < 0) || (s.veredito !== 'cabe' && s.meses.slice(1).find((x) => x.sobra < 0));
  if (futuro) l.push(futuro.depois < 0 ? `⚠️ Em ${futuro.nome} a parcela deixaria faltando ${f(-futuro.depois)}.` : `⚠️ Em ${futuro.nome}, com o gasto do dia a dia, a parcela aperta.`); if (s.veredito !== 'cabe' && s.esperar > 0) l.push(`Guardando o que sobra, dá para pagar à vista em ${s.esperar} ${s.esperar === 1 ? 'mês' : 'meses'}.`); if (s.sonho && s.valor >= 30000) l.push(`Esse valor é o que vocês guardam em ${s.sonho.meses} ${s.sonho.meses === 1 ? 'mês' : 'meses'} para *${s.sonho.nome}*.`); return l.length ? `\n\n${l.join('\n')}` : '';
}
function simular(c, a) {
  const r = an.mes(c.id); const f = (v) => fmt(v, c.moeda); const coisa = a.nome ? ` com ${a.nome.toLowerCase()}` : ''; if (!r.tem_renda) return `Ainda não anotei: entendi que vocês estão pensando em gastar ${f(a.valor)}${coisa}. Me diga quanto entra por mês e eu respondo se cabe.`;
  const fica = r.livre - a.valor; const extra = verDepois(c, a, f); const fim = `${extra}\n\nNão anotei nada. Quando comprar, me diga: _comprei_ e o valor.`; const parc = a.parcelas > 1 ? ` (a parcela deste mês)` : '';
  if (fica < 0) return `Neste mês não cabe. Sobram ${f(Math.max(0, r.livre))} e ${f(a.valor)}${parc}${coisa} deixaria faltando ${f(-fica)}.${fim}`;
  return `Cabe. Sobram ${f(r.livre)}; depois de gastar ${f(a.valor)}${parc}${coisa} ficam *${f(fica)}*${r.dias > 1 ? `, ${f(Math.floor(fica / r.dias))} por dia até o fim do mês` : ''}.${fim}`;
}

/* Se o gasto for de uma conta fixa cadastrada, dá baixa nela em vez de contar duas vezes */
function lancarComContas(m, itens, origem) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const ctx = dom.contexto(m); const hoje = ctx.hoje; const resto = []; const linhas = [];
  dom.limparPendencia(m);
  const abertas = dom.ocorrencias(c.id, D.somarDias(hoje, -20), D.somarDias(hoje, 12)).filter((o) => !o.paga);
  for (const i of itens) {
    let conta = null; let previsto = null;
    if ((i.parcelas || 1) === 1 && !i.particular) {
      const cand = ctx.contas.filter((k) => k.tipo === i.tipo && abertas.some((o) => o.conta_id === k.id) && (i.tipo === 'despesa' || !k.membro_id || k.membro_id === m.id));
      conta = i.tipo === 'despesa' ? cand.find((k) => semAcento(k.nome) === semAcento(i.descricao)) : (previsto = ent.prevista(m, i, { abertas })) ? ctx.contas.find((k) => k.id === previsto.conta_id) : acharNome(semAcento(i.descricao), cand) || (i.categoria && i.categoria.chave === 'salario' && cand.length === 1 ? cand[0] : null);
    }
    if (conta) { const r = dom.pagarConta(m, conta.id, { valor: i.valor, origem, competencia: previsto ? previsto.data : undefined }); linhas.push(`✅ *${conta.nome}* ${i.tipo === 'receita' ? 'recebido' : 'paga'}: ${f(i.valor)}`); } else resto.push(i);
  }
  if (resto.length) {
    const repetidos = resto.filter((i) => i.tipo === 'despesa' && !i.particular && um('SELECT 1 FROM lancamentos l JOIN categorias k ON k.id=l.categoria_id WHERE l.casal_id=? AND l.membro_id<>? AND l.valor=? AND l.data=? AND l.particular=0 AND l.categoria_id=?', c.id, m.id, i.valor, i.data, dom.resolverCategoria(c.id, i.categoria, 'despesa').id));
    const parecido = resto.length === 1 && !resto[0].particular && dom.recentes(m).find((x) => x.meu && x.minutos <= 30 && x.tipo === resto[0].tipo && semAcento(x.descricao) === semAcento(resto[0].descricao || '')); dom.lancar(m, resto, origem);
    for (const i of resto) {
      const cat = i.particular ? 'particular' : nomeCat(c.id, i.categoria, i.tipo);
      const n = i.parcelas || 1; const dia = i.data !== hoje ? `, ${D.amigavel(i.data, hoje)}` : '';
      linhas.push(`${i.tipo === 'receita' ? '💰' : i.particular ? '🔒' : '✅'} *${i.descricao || cat}*: ${f(i.valor)}${n > 1 ? ` em ${n}x de ${f(Math.floor(i.valor / n))}` : ''}${semAcento(cat) !== semAcento(i.descricao) ? ` · ${cat}` : ''}${dia}`);
    }
    if (resto.some((i) => i.descricao === 'Fatura do cartão')) linhas.push('\nSe vocês já anotam cada compra do cartão, responda *desfazer* para não contar duas vezes.');
    const extra = resto.find((i) => i.tipo === 'receita' && i.categoria && i.categoria.chave === 'extra'); if (extra) linhas.push('\nNa reunião, decidam juntos quanto disso vai para os sonhos.');
    if (parecido) { linhas.push(`\nVocê já tinha anotado *${parecido.descricao}* de ${f(parecido.valor)} há pouco, então ficaram os dois. Se era para trocar, responda *corrigir*.`); dom.guardarPendencia(m, 'ultimo', { substitui: parecido.id }); }
    if (repetidos.length && !parecido) linhas.push(`\n${dom.parceiro(m).nome} já anotou ${f(repetidos[0].valor)} igual a este. Se for o mesmo gasto, responda *desfazer*.`);
    const ids = new Set(resto.filter((i) => i.tipo === 'despesa' && !i.particular).map((i) => dom.resolverCategoria(c.id, i.categoria, 'despesa').id));
    for (const l of an.mes(c.id).limites) if (ids.has(l.id) && l.pct >= 80) linhas.push(`\n⚠️ ${l.nome}: ${f(l.gasto)} de ${f(l.limite)} (${l.pct}% do limite).`);
  }
  const pl = mt.plano(c.id, D.segundaDaSemana(hoje));
  if (pl.limite && resto.some((i) => i.tipo === 'despesa' && (i.parcelas || 1) === 1 && i.data >= D.segundaDaSemana(hoje))) { const s = mt.semana(c.id, pl.semana); linhas.push(`\n${s.dentro ? 'Na semana' : '⚠️ Passou do limite da semana'}: ${f(s.variaveis)} de ${f(s.limite)}.`); }
  { const ts = cs.tetos(c.id, D.segundaDaSemana(hoje)); for (const k of ts) if (resto.some((i) => i.tipo === 'despesa' && !i.particular && dom.resolverCategoria(c.id, i.categoria, 'despesa').id === k.categoria_id)) linhas.push(k.ok ? `🎯 Meta de ${k.nome}: ${f(k.gasto)} de ${f(k.teto)}. ${k.teto - k.gasto ? `Restam ${f(k.teto - k.gasto)}.` : 'Chegou no combinado.'}` : `🎯 Meta de ${k.nome}: passou ${f(k.gasto - k.teto)} dos ${f(k.teto)} combinados. Dá para segurar até domingo?`); }
  if (c.dizimo && itens.some((i) => i.tipo === 'receita')) linhas.push(`Dízimo (${c.dizimo}%): ${f(Math.round((an.soma(itens.filter((i) => i.tipo === 'receita')) * c.dizimo) / 100))}. Já separei da conta de vocês; quando entregar, me diga: _dízimo_ e o valor.`);
  if (linhas.length > 14) return `✅ ${itens.length} lançamentos anotados, ${f(an.soma(itens.filter((i) => i.tipo === 'despesa')))} em gastos.`;
  return linhas.join('\n');
}

/* O PDF sai pela fila do WhatsApp; no painel, vai o link para baixar */
function pedirPDF(m, a) {
  const u = gs.ultima(m) || {}; const p = a.periodo || u.periodo || gs.doMes(m.casal_id); const quem = a.quem ? (a.quem === 'eu' || a.quem === 'par' ? a.quem : null) : ['eu', 'par'].includes(u.quem) ? u.quem : null; if (quem === 'par' && !dom.parceiro(m)) return gs.semPar;
  const r = require('./relatorio').montar(m, { periodo: p, quem }); if (!r) return `Não há nada anotado ${p.nome} para montar o relatório.`;
  const so = dom.parceiro(m) ? gs.membroDe(m, quem) : null; const aviso = so ? `Este mostra só ${so.id === m.id ? 'os seus gastos' : `os gastos de ${so.nome}`}. Para o de vocês dois, mande *pdf do casal*.` : dom.parceiro(m) ? `Com a parte de cada um e todos os gastos, um por um. Para um só de uma pessoa: _pdf dos meus gastos_ ou _pdf de ${dom.parceiro(m).nome}_.` : 'Com todos os gastos, um por um.';
  if (m._canal === 'painel') return `📄 *${r.titulo}*\nBaixe aqui: ${process.env.PUBLIC_URL || ''}/api/relatorio.pdf?de=${p.de}&ate=${p.ate}${quem ? `&quem=${quem}` : ''}\n${aviso}`;
  m._arquivo = { periodo: p, quem }; return `📄 *${r.titulo}*\n${aviso}`;
}
function consultar(m, a0) {
  const a = gs.completar(m, a0); const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso);
  const p = a.periodo || { nome: 'neste mês', de: hoje.slice(0, 7) + '-01', ate: D.diaDoMes(hoje.slice(0, 7), 31), mes: true };
  if (a.assunto === 'saldos') return sd.texto(m);
  if (a.assunto === 'estrangeiro') { const xs = an.lancs(c.id, p.de, p.ate).filter((l) => l.tipo === 'despesa' && l.moeda_orig && l.data <= hoje && (!l.particular || l.membro_id === m.id)); if (!xs.length) return `Nenhum gasto em dólar ou euro ${p.nome}. Quando tiver, mande o extrato ou escreva: _uber 40 dólares, cotação 5,60_.`; return [...new Set(xs.map((l) => l.moeda_orig))].map((mo) => { const ys = xs.filter((l) => l.moeda_orig === mo); const o = ys.reduce((s, l) => s + l.valor_orig, 0); const r = an.soma(ys); return `💱 *Gastos em ${cambio.NOMES[mo]} ${p.nome}*\n${fmt(o, mo)} = *${f(r)}*, a ${f(Math.round((r / o) * 100))} em média\n${ys.slice(0, 10).map((l) => `• ${D.curta(l.data)} ${l.descricao}: ${origDe(l)} = ${f(l.valor)}`).join('\n')}${ys.length > 10 ? `\n• e mais ${ys.length - 10}, no painel` : ''}`; }).join('\n\n'); }
  if (a.assunto === 'comparar') {
    const x = an.comparar(c.id, a.meses[0], a.meses[1]); const vazio = [x.a, x.b].find((l) => !l.n); if (vazio) return `Não há nada anotado em ${vazio.nome} para comparar.`; const dif = x.b.saiu - x.a.saiu; const mud = x.categorias.filter((k) => k.dif).sort((p, q) => Math.abs(q.dif) - Math.abs(p.dif)).slice(0, 4);
    return `📊 *${x.a.nome[0].toUpperCase() + x.a.nome.slice(1)} e ${x.b.nome}*\n\n*Entrou:* ${f(x.a.entrou)} → ${f(x.b.entrou)}\n*Saiu:* ${f(x.a.saiu)} → ${f(x.b.saiu)}\n*Resultado:* ${f(x.a.saldo)} → ${f(x.b.saldo)}\n\n${dif === 0 ? 'Vocês gastaram o mesmo nos dois.' : `Em ${x.b.nome} saíram ${f(Math.abs(dif))} ${dif > 0 ? 'a mais' : 'a menos'}.`}${a.meses[1] === hoje.slice(0, 7) ? ` ${x.b.nome[0].toUpperCase() + x.b.nome.slice(1)} ainda não terminou.` : ''}${mud.length ? `\n\nO que mais mudou:\n${mud.map((k) => `• ${k.nome}: ${f(k.a)} → ${f(k.b)}`).join('\n')}` : ''}`;
  }
  if (a.assunto === 'mes') { const r = an.comparar(c.id, a.mes, a.mes); if (!r.a.n) return `Não há nada anotado em ${r.a.nome}.`; return `📅 *${r.a.nome[0].toUpperCase() + r.a.nome.slice(1)} de ${a.mes.slice(0, 4)}*\nEntrou: *${f(r.a.entrou)}*\nSaiu: *${f(r.a.saiu)}*\n${r.a.saldo >= 0 ? 'Sobrou' : 'Faltou'}: *${f(Math.abs(r.a.saldo))}*${r.a.guardado ? `\nGuardado: ${f(r.a.guardado)}` : ''}\n\n${r.categorias.slice(0, 6).map((k) => `• ${k.nome}: ${f(k.a)}`).join('\n')}${a.mes !== hoje.slice(0, 7) ? `\n\nPara comparar com agora, mande _compara ${r.a.nome} com este mês_.` : ''}`; }
  if (a.assunto === 'entradas' && ['eu', 'par'].includes(a.quem) && (a.quem === 'par' || dom.parceiro(m))) return gs.entradasDe(m, p, a.quem);
  if (a.assunto === 'entradas' && p.de === hoje.slice(0, 7) + '-01' && p.ate >= hoje) { const q = ent.perguntar(m); return ent.texto(m, hoje.slice(0, 7)) + (q ? `\n\n${q}` : ''); }
  if (a.assunto === 'entradas') { const xs = an.lancs(c.id, p.de, p.ate).filter((l) => l.tipo === 'receita' && l.data <= hoje); if (!xs.length) return `Nenhuma entrada anotada ${p.nome}.`; return `💰 *Entrou ${p.nome}: ${f(an.soma(xs))}*\n${xs.slice(0, 12).map((l) => `• ${D.curta(l.data)} ${l.descricao}, ${f(l.valor)} (${l.membro})`).join('\n')}`; }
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
  if (a.assunto === 'pessoas') return gs.cadaUm(m, p);
  if (a.assunto === 'categoria' && a.categoria) return gs.categoria(m, p, a.categoria, a.quem, a.herdou);
  if (a.assunto === 'dicas') { const ds = an.dicas(c.id).slice(0, 3); return ds.length ? `💡 *Por onde começar*\n\n${ds.map((d) => `*${d.titulo}*\n${d.texto}`).join('\n\n')}` : 'Ainda tenho pouca informação para uma dica que valha a pena. Continue anotando os gastos por alguns dias e eu volto com sugestões.'; }
  if (a.assunto === 'conversa') return iniciarReuniao(m);
  return gs.resumo(m, p, a.quem, a.lista, p.mes ? fraseLivre(c.id) : '');
}
/* ---------- reunião semanal guiada ----------
   Um passo por mensagem. Quem mudar de assunto no meio é atendido e a pergunta volta. */
function passosReuniao(m, d) {
  const c = dom.casal(m.casal_id); cs.tetos(c.id, mt.semanas(D.hoje(c.fuso)).tras); const r = mt.reuniao(m); const p = [];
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
const COMANDOS = new Set(['reclassificar', 'relatorio_pdf', 'agenda_criar', 'agenda_mudar', 'agenda_apagar', 'agenda_ver', 'agenda_feito', 'lancar', 'pagar_conta', 'criar_conta', 'criar_meta', 'guardar', 'consulta', 'painel', 'ajuda', 'desfazer', 'convidar', 'lembrete', 'corrigir', 'simular', 'limite', 'limite_semana', 'projeto_semana', 'marcar_reuniao', 'nota_paz', 'combinado', 'jornada', 'feito', 'acordos', 'dizimo', 'primicia', 'pergunta', 'nosso_ano', 'situacao', 'reuniao', 'ajustar', 'atualizar_conta', 'encerrar_conta', 'nao_e_gasto', 'saque', 'zerar', 'tirar_limite', 'apagar_sonho', 'apagar_combinado', 'conselho', 'planilha', 'interesse', 'sem_convites', 'saldo', 'editar_meta', 'editar', 'dia_ok', 'lembrete_diario', 'avisos', 'novidades', 'faturas', 'pagar_fatura', 'criar_cartao', 'projecao', 'reserva', 'divisao', 'encontro', 'carta', 'recado']);
/* Lê a resposta do passo. Devolve null quando o que foi dito não responde à pergunta. */
function respostaReuniao(m, d, texto, t, t0) {
  const c = dom.casal(m.casal_id); const aceita = t0 === 'sim' || /^(a |usa a |pode ser a )?sugestao$|^(pode ser|essa|esse|isso|fechado)$/.test(t); const palavras = t.split(/\s+/).length;
  const numero = () => { const n = palavras <= 7 && t.match(/\d[\d.,]*(\s*mil\b)?/g); return n && n.length === 1 && !/\d\s*(h|hs|horas|dias?|%)\b/.test(t) ? lerNumero(n[0], c.moeda) : null; };
  if (d.passo === 'cumprido') return /^(sim|s|cumprimos|conseguimos|deu certo|claro)\b/.test(t) ? { v: 1 } : /^(nao|n|mais ou menos|quase|falhamos)\b/.test(t) ? { v: 0 } : null;
  if (d.passo === 'projeto') { const ms = dom.metas(c.id).filter((x) => x.falta && !x.realizada); const x = /^\d{1,2}$/.test(t) ? ms[+t - 1] : palavras > 6 ? null : acharSonho(t, ms) || (aceita && ms.length === 1 ? ms[0] : null); return x ? { v: x.id } : null; }
  if (d.passo === 'guardar') { if (!aceita && t0 && COMANDOS.has(t0) && t0 !== 'guardar' || /^(ja )?(guardei|guardamos)\b/.test(t)) return null; const x = dom.metas(c.id).find((y) => y.id === d.meta_id); const v = numero() || (aceita && x ? x.por_semana : null); return v ? { v } : null; }
  if (d.passo === 'limite') { if (!aceita && t0 && COMANDOS.has(t0) && !['limite_semana', 'limite'].includes(t0)) return null; const v = numero() || (aceita ? mt.limiteSugerido(c.id, d.frente).valor : null); return v ? { v } : null; }
  if (d.passo === 'paz') { if (t0 && COMANDOS.has(t0) && t0 !== 'nota_paz') return null; const n = palavras <= 6 && t.match(/(?:^|\s)(10|\d)(?:[.,]\d)?(?=\s|$|\/)/); return n && !/\d\s*(dias?|h|reais)\b/.test(t) ? { v: +n[1] } : null; }
  return COMANDOS.has(t0) && !(d.passo === 'combinado' && t0 === 'combinado') && !(t0 === 'situacao' && d.passo !== 'combinado') && !(t0 === 'ajustar' && /^\D+$/.test(texto) && !/^(apaga|exclu|remov|soma|corrig)/.test(t)) ? null : { v: texto }; // passos de texto livre
}
async function seguirReuniao(m, texto, ctx, lido, pend, origem) {
  const c = ctx.casal; const f = (v) => fmt(v, c.moeda); const d = pend.dados; const t = semAcento(texto).trim().replace(/[!.?]+$/, ''); const a0 = lido.acoes[0]; const t0 = a0 && (lido.certeza === 'alta' || a0.tipo === 'situacao') ? a0.tipo : null;
  if (/^(parar|sair|encerrar|cancelar|chega|depois)$/.test(t)) { dom.limparPendencia(m); return 'Paramos por aqui. O que já responderam está guardado. Para voltar, mande *reunião*.'; }
  if (t0 === 'pausa') return executar(m, lido.acoes, origem);
  const pula = (['pular', 'nao'].includes(t0) || /^(nada|nenhum|nenhuma|nao sei|sei la)$/.test(t)) && d.passo !== 'cumprido'; const r = pula ? null : respostaReuniao(m, d, texto, t, t0); let eco = '';
  if (!pula && !r) { // não respondeu: atende o outro assunto e repete a pergunta uma vez
    if (t0 === 'reuniao') return iniciarReuniao(m);
    if (COMANDOS.has(t0)) { const dito = executar(m, lido.acoes, origem); const nova = dom.pendencia(m); if (nova && /^(agenda_|vencimento|escolher_meta|fatura|falta_|qual|nao_gasto|classificar|zerar)/.test(nova.tipo)) return `${dito}\n\nDepois, para voltar à reunião, mande *reunião*.`; dom.guardarPendencia(m, 'reuniao', d); return `${dito}\n\n☕ Voltando à reunião: ${perguntaCurta(m, d)}`; }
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
  conselho: (m) => conselhoTexto(m, false),
  topo: (m, a, c) => { const r = cs.aceitar(c.id); if (!r) return 'Combinado! 💚'; if (r.ja) return `Já está valendo: *${r.titulo}*.`; const quando = r.semana > D.hoje(c.fuso) ? `a partir de segunda, ${D.curta(r.semana)}` : 'nesta semana'; const p = dom.parceiro(m); return `🤝 *${r.titulo}*, ${quando}.${p ? ` Conte para ${p.nome}: vale para os dois.` : ''} A cada gasto eu mostro quanto resta, e no fim da semana digo como foi.`; },
  planilha: (m) => `📊 A planilha de vocês, com tudo o que foi anotado até agora. O link vale por 30 minutos e entra direto (não encaminhe):\n${dom.linkPainel(m)}?ver=planilha`,
  sem_convites: (m, a, c) => { cs.pausarOferta(c.id, 3650); return 'Certo, não faço mais esse convite.'; },
  interesse: (m, a, c, f) => { if (!cs.destino()) return 'Que bom! Por enquanto não há conversa aberta por aqui. Eu aviso quando tiver.'; const s = cs.sobra(c.id); const v = s.valor > 0 ? s.valor : null; dom.guardarPendencia(m, 'interesse', { valor: v }); return `Que bom! Para ${cfg('oferta_nome')} falar com você, preciso da sua autorização.\n\nPosso passar *o seu nome, o seu WhatsApp${v ? ` e o valor que sobrou em ${s.nome} (${f(v)})` : ''}*? Nenhum gasto de vocês é compartilhado.\n\nResponda *pode* ou *não*.`; },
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
function conselhoTexto(m, comReuniao) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso); const r = cs.feedback(c.id); const w = r.semana; const mudou = (k) => (r.antes === null ? '' : k.antes === 0 ? ' (nada na anterior)' : k.antes === k.total ? ' (igual à anterior)' : ` (anterior: ${f(k.antes)})`); const t = [];
  t.push(`📒 *Relatório da semana* (${D.curta(r.de)} a ${D.curta(r.ate)})\n${[w.entrou ? `Entrou: ${f(w.entrou)}` : '', `Saiu: ${f(w.saiu)}${w.saiu - r.total > 0 ? `, sendo ${f(w.saiu - r.total)} de contas fixas e parcelas` : ''}`, `Gastos variáveis: *${f(r.total)}*${r.antes === null ? '' : ` (anterior${r.parcial ? ', até este dia' : ''}: ${f(r.antes)})`}`, ...r.categorias.slice(0, 4).map((k) => `• ${k.nome}: ${f(k.total)}${mudou(k)}`), w.guardado ? `Guardado: ${f(w.guardado)}` : ''].filter(Boolean).join('\n')}`);
  if (r.padroes.length) t.push(`🔁 *Um padrão que apareceu*\n${r.padroes.map((p) => p.texto).join('\n')}`);
  if (r.nota === 'sem') t.push('Ainda há pouco anotado nesta semana para um feedback. Me conte os gastos que faltam, pode ser tudo num áudio só.'); else if (r.bom.length || r.ruim.length) t.push(`${r.nota === 'bom' ? '👏 *Parabéns, semana no rumo*' : r.nota === 'misto' ? '👏 *O que deu certo e o que ajustar*' : '👀 *Saiu do planejado, e dá para ajustar*'}\n${[...r.bom, ...r.ruim].join('\n')}`);
  const k = r.conselho; if (k && r.nota !== 'sem') t.push(`🎯 *${k.aceito ? 'Meta da semana' : 'Conselho'}: ${k.titulo}*\n${k.texto}${['teto', 'limite'].includes(k.tipo) ? '\nSe toparem, responda *topo* e eu acompanho com vocês.' : ''}`);
  if (comReuniao) { const prox = dom.ocorrencias(c.id, D.somarDias(hoje, 1), D.somarDias(hoje, 7), 'despesa').filter((o) => !o.paga); if (prox.length) t.push(`📌 *Vence nos próximos 7 dias:* ${f(an.soma(prox))}\n${prox.slice(0, 5).map((o) => `• ${D.curta(o.data)} ${o.nome}, ${f(o.valor)}`).join('\n')}`); t.push(fraseLivre(c.id), '☕ Hoje é dia da reunião de vocês. Sentem juntos e um dos dois responde *reunião*. São 30 minutos.'); }
  return t.join('\n\n');
}
const semanalTexto = (m) => `${conselhoTexto(m, true)}\n\n🖥️ Para ver os gráficos e conferir tudo, mande *painel*.`;
const linhasSemana = (w, f) => [`Entrou: ${f(w.entrou)}`, `Saiu: ${f(w.saiu)}`, `Gastos variáveis: *${f(w.variaveis)}*${w.limite ? ` de ${f(w.limite)} (${w.dentro ? 'dentro do limite ✅' : 'passou do limite ⚠️'})` : ''}`, w.guardado ? `Guardado: ${f(w.guardado)}` : '', ...w.onde.slice(0, 3).map((k) => `• ${k.nome}: ${f(k.total)}`)].filter(Boolean).join('\n');
function mensalTexto(m, mes) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const r = an.mes(c.id, mes); const s = r.recebido - r.gasto; const ap = r.guardado; const x = an.comparar(c.id, D.somarMeses(mes, -1), mes); const o = cs.oferta(c.id, mes); const mud = x.a.n >= 5 ? x.categorias.filter((k) => Math.abs(k.dif) >= 3000).sort((p, q) => Math.abs(q.dif) - Math.abs(p.dif)).slice(0, 2) : []; const dv = um('SELECT nome, juros FROM dividas WHERE casal_id=? AND quitada=0 AND juros>0 ORDER BY juros DESC LIMIT 1', c.id);
  const fb = s > 0 ? `👏 *O mês fechou no azul.*${mud.length && x.b.saiu < x.a.saiu ? ` Saíram ${f(x.a.saiu - x.b.saiu)} a menos do que em ${x.a.nome}.` : ''}${dv && s - ap > 0 ? ` Antes de guardar, usem a sobra em *${dv.nome}*, que cobra ${String(dv.juros).replace('.', ',')}% ao mês.` : ''}` : s < 0 ? `👀 *Saiu mais do que entrou.* ${mud.filter((k) => k.dif > 0)[0] ? `O que mais subiu foi ${mud.filter((k) => k.dif > 0)[0].nome.toLowerCase()}. ` : ''}Na próxima reunião, escolham uma coisa só para segurar.` : '';
  return `📅 *${r.nome[0].toUpperCase() + r.nome.slice(1)} fechou*\n\nEntrou: ${f(r.recebido)}\nSaiu: ${f(r.gasto)}\n${s >= 0 ? `Sobrou: *${f(s)}*` : `Faltou: *${f(-s)}*`}${ap ? `\nGuardado para os sonhos: ${f(ap)}` : ''}\n\n*Onde mais foi*\n${r.categorias.slice(0, 5).map((k) => `• ${k.nome}: ${f(k.total)}`).join('\n')}${r.acerto && r.acerto.valor > 100 ? `\n\n👫 ${r.acerto.de} acerta ${f(r.acerto.valor)} com ${r.acerto.para}.` : ''}${mud.length ? `\n\n*Mudou em relação a ${x.a.nome}*\n${mud.map((k) => `• ${k.nome}: ${f(k.a)} → ${f(k.b)}`).join('\n')}` : ''}${fb ? `\n\n${fb}` : ''}${o ? `\n\n${cs.textoOferta(o, f)}` : ''}\n\n${(() => { const z = sd.resumo(c.id); return z.itens.length ? `🏦 O que vocês têm: *${f(z.total)}*${z.dividas ? `, ${f(z.liquido)} descontando as dívidas` : ''}. Se mudou, me mande o valor novo.\n\n` : ''; })()}📄 Quer o relatório completo em PDF, com a parte de cada um? Mande *pdf de ${r.nome}*. Também tem *planilha* em Excel e *painel* para ver na tela.`;
}
const AJUDA = () => `Me conte do seu jeito, por texto, áudio ou foto:

*Anotar:* _mercado 85_ · _tv 1200 em 10x_ · _recebi 300 de comissão_
*Editar:* _o mercado foi 115_ · _soma 15 no mercado_ · *editar*
*Só seu:* _perfume 150 particular_
*Contas fixas:* _luz 180 todo dia 15_ · _paguei a luz_
*Sonhos:* _juntar 5 mil para viajar até dezembro_ · _guardei 200_
*Limite:* _limite de restaurante 400_
*Agenda:* _consulta no pediatra dia 5 às 14h_ · _remarca a consulta para sexta 10h_ · _cancela a consulta_ · *agenda*
*Lembrete:* _me lembra de pagar o IPTU dia 20_ · _lembrete diário às 19h_
*Extrato ou fatura:* mande o PDF, a foto ou o arquivo
*Guardado ou investido:* _tenho 15 mil investidos no Nubank_
*Em dólar:* _uber 40 dólares, cotação 5,60_

*Perguntar:* quanto podemos gastar? · resumo da semana · quanto entrou em agosto? · compara agosto com este mês · contas · metas · parcelas · quem pagou · *conselho* · dicas · *planilha*
*Por pessoa:* _meus gastos_ · _gastos da minha esposa_ · _nossos gastos_
*Conferir um por um:* _detalhe outros_ · _lista tudo_ · _aldemir é mercado_
*Relatório em PDF:* *pdf* · _pdf de novembro_ · _pdf dos meus gastos_
*Limite da semana:* _limite da semana 500_
*Cartão:* _cartão Nubank fecha dia 3 vence dia 10_ · *fatura* · _paguei a fatura_
*Olhar para frente:* _posso comprar uma geladeira de 3600 em 6x?_ · *próximos meses* · *reserva* · *como dividir*
*Nós dois:* *carta* · *encontro do mês* · _recado: obrigado por hoje_
*Para os dois:* reunião · pergunta da semana · nota de paz 8 · combinados · nosso ano · 7 dias · convidar
*Ver na tela:* mande *painel* e eu envio o link
*Dúvida:* pergunte, como em _posso mandar a fatura do cartão?_

*Mudar o que já anotou:* _era 45_ · _o mercado foi 95_ · _soma mais 20 no mercado_ · _tira 10_ · _troca por gasolina 100_ · _isso é entrada_ · _foi ontem_ · _apaga o uber_ · _desfazer_`;

/* ---------- entrada ---------- */
const filas = new Map();
/* Uma mensagem por vez para cada pessoa, na ordem em que chegaram */
function emOrdem(chave, fn) { const p = (filas.get(chave) || Promise.resolve()).then(fn, fn); const fim = p.catch(() => {}).then(() => { if (filas.get(chave) === fim) filas.delete(chave); }); filas.set(chave, fim); return p; }

/* A pessoa respondeu puxando uma mensagem: descobre de qual lançamento ela fala */
function acharCitado(ctx) {
  if (!ctx.texto_citado) return null; const q = semAcento(ctx.texto_citado); const ns = (q.match(/\d[\d.,]*/g) || []).map((n) => lerNumero(n, ctx.moeda)); let melhor = null; let nota = 1;
  for (const r of ctx.recentes) { const p = (temTermo(q, semAcento(r.descricao)) ? 2 : 0) + (ns.includes(r.valor) ? 1 : 0); if (p > nota) { melhor = r.id; nota = p; } } return melhor;
}
async function responder(m, { texto = '', midia = null, tipo = 'texto', canal = 'painel', externo = null, citada = '' }) {
  m._canal = canal; let c = dom.casal(m.casal_id); let dito = texto; const origem = tipo === 'audio' ? 'audio' : midia ? 'arquivo' : canal === 'painel' ? 'painel' : 'texto';
  const guardar = (t) => rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,tipo,texto,externo) VALUES(?,?,?,?,?,?,?,?)', c.id, m.id, m.telefone, canal, 'entrada', tipo, String(t || '').slice(0, 4000), externo);
  const sair = (t) => { rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,tipo,texto) VALUES(?,?,?,?,?,?,?)', c.id, m.id, m.telefone, canal, 'saida', 'texto', t); return t; };
  if (!dom.acessoAtivo(c)) { guardar(dito || `[${tipo}]`); return sair(`${m.nome}, o acesso de vocês terminou. Tudo o que anotaram continua guardado.${cfg('link_venda') ? `\n\nPara voltar: ${cfg('link_venda')}` : ''}`); }
  let acoes = null; const ctx = dom.contexto(m); ctx.texto_citado = String(citada || '').slice(0, 500); ctx.citado = acharCitado(ctx);
  try {
    if (tipo === 'audio') {
      if (!ia.ligada()) { guardar('[áudio]'); registrar('erro', 'IA', 'Chegou um áudio, mas a chave da IA não está configurada.'); return sair('Ainda não consigo ouvir áudios por aqui. Me mande por texto: _mercado 85_.'); }
      dito = await ia.transcrever(midia.buffer, midia.mime, c.id, midia.segundos); if (!dito) { guardar('[áudio sem fala]'); return sair('Não consegui ouvir esse áudio. Pode mandar de novo ou escrever?'); }
    } else if (midia) {
      m._texto = texto || ''; const nome = String(midia.nome || '').toLowerCase(); guardar(`[${tipo}]${texto ? ' ' + texto : ''}`);
      let itens = null;
      if (/\.ofx$/.test(nome) || /ofx/.test(midia.mime)) itens = imp.lerOFX(midia.buffer.toString('latin1'), ctx);
      else if (/\.csv$/.test(nome) || /csv/.test(midia.mime)) itens = imp.lerCSV(midia.buffer.toString('utf8'), ctx);
      if (itens) acoes = itens.length ? [{ tipo: 'lancar', lancamentos: itens }] : [];
      else if (/image\/(jpe?g|png|webp|gif)|pdf/.test(midia.mime)) {
        if (!ia.ligada()) { registrar('erro', 'IA', 'Chegou uma foto, mas a chave da IA não está configurada.'); return sair('Ainda não consigo ler fotos por aqui. Me mande por texto: _mercado 85_.'); }
        m._texto = texto || ''; const tr = await cambio.converter(texto || '', c.moeda); m._trocas = tr.trocas; acoes = await ia.lerArquivo(midia.buffer, midia.mime.split(';')[0], tr.texto, ctx);
        const q = acoes.find((a) => a.tipo === 'perguntar'); if (q) dom.guardarPendencia(m, 'duvida_ia', { texto: `[arquivo] ${texto || ''}`.slice(0, 500), pergunta: q.resposta });
      } else return sair('Esse tipo de arquivo eu não consigo ler. Mande foto, PDF, OFX ou CSV.');
      if (!acoes.length) return sair('Não achei valores nesse arquivo. Se for um cupom, tente uma foto mais de perto e com luz.');
      // compra que só mostra o dólar: entra pela cotação do dia
      let semCotacao = 0; for (const a of acoes) if (a.lancamentos) { for (const l of a.lancamentos) if (l.sem_taxa) { const g = c.moeda === 'BRL' ? await cambio.taxa(l.moeda_orig) : null; if (g) { l.taxa = g.reais; l.valor = Math.round(l.valor_orig * g.reais); l.estimado = true; } else semCotacao += 1; delete l.sem_taxa; } a.lancamentos = a.lancamentos.filter((l) => l.valor); }
      acoes = acoes.filter((a) => a.tipo !== 'lancar' || a.lancamentos.length); if (!acoes.length && semCotacao) return sair('Achei compras em dólar, mas sem o valor em reais, e não consegui a cotação agora. Me diga quanto foi cobrado: _uber 40 dólares, deu 224 reais_.');
      // dinheiro que entrou no extrato não é renda até a pessoa dizer
      const lanc = acoes.filter((a) => a.tipo === 'lancar').flatMap((a) => a.lancamentos); const disse = /\b(salario|renda|receb\w+|ganh\w+|entrada|comissao|freela|proventos)\b/.test(semAcento(texto)); const g = lanc.filter((l) => l.tipo === 'despesa'); const e = lanc.filter((l) => l.tipo === 'receita');
      if (lanc.length > 1 && (!disse || g.length)) return sair(proporImportacao(m, g, e));
      if (lanc.length > 1) return sair(proporImportacao(m, lanc, []));
      if (!disse) { const kr = acoes.filter((a) => a.tipo === 'criar_conta' && a.tipo_conta === 'receita'); const itens = [...e, ...kr.map((k) => ({ tipo: 'receita', valor: k.valor, descricao: k.nome, categoria: k.categoria, data: ctx.hoje, parcelas: 1 }))]; if (itens.length && acoes.every((a) => kr.includes(a) || a.tipo === 'lancar')) { dom.guardarPendencia(m, 'renda_arquivo', { itens }); return sair(`Vi ${itens.length === 1 ? 'uma entrada' : 'entradas'} de ${lista(itens.map((l) => `*${fmt(l.valor, c.moeda)}* (${l.descricao})`))}. *É renda?* Responda *sim* para somar no mês. Se for resgate, transferência ou devolução, responda *não*.`); } }
      return sair(executar(m, acoes, origem) + (m.etapa && m.etapa !== 'inicio' ? seguir(m) : ''));
    }
    if (tipo === 'audio' || !midia) guardar(dito);
    return sair(await conversar(m, dito, ctx, origem));
  } catch (e) {
    if (e instanceof ia.LimiteIA) return sair('Vocês usaram bastante hoje e chegaram ao limite de áudios e fotos do dia. Até amanhã, me mande por texto simples: _mercado 85_.');
    if (e instanceof dom.Erro) return sair(e.message);
    registrar('erro', 'conversa', e.message); return sair('Tive um problema para entender agora. Pode mandar de novo em um minuto, ou por texto simples: _mercado 85_?');
  }
}
function proporImportacao(m, lanc, entradas = []) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const usados = new Map();
  const naoSomei = entradas.length ? `💰 Vi ${entradas.length === 1 ? '1 entrada' : `${entradas.length} entradas`} (${f(an.soma(entradas))}) e *não somei na renda*, porque pode ser resgate, transferência ou devolução. Se alguma for renda, me diga: _recebi 300 de comissão_.\n` : '';
  const novos = lanc.filter((l) => { const k = `${l.data}|${l.valor}|${l.tipo}`; const ja = um('SELECT COUNT(*) n FROM lancamentos WHERE casal_id=? AND data=? AND valor=? AND tipo=?', c.id, l.data, l.valor, l.tipo).n; const n = usados.get(k) || 0; usados.set(k, n + 1); return n >= ja; });
  const jaEstavam = lanc.length - novos.length;
  // pagar a fatura e aplicar dinheiro saem da conta, mas não são gasto novo: contar os dois dobraria
  const tira = (re) => { const xs = novos.filter((l) => l.tipo === 'despesa' && re.test(semAcento(l.descricao))); xs.forEach((l) => novos.splice(novos.indexOf(l), 1)); return xs; }; const fat = tira(/\b(fatura|pagamento (de |do )?cartao|pgto cartao)\b/); const apl = tira(/\b(aplicacao|aplic|cdb|rdb|tesouro direto|poupanca|investimento)\b/);
  const deFora = `${fat.length ? `💳 Deixei de fora o pagamento da fatura (${f(an.soma(fat))}), para não contar as compras duas vezes. Mande também a fatura do cartão e eu anoto compra por compra.\n` : ''}${apl.length ? `🏦 Deixei de fora ${f(an.soma(apl))} aplicados em investimento: o dinheiro continua sendo de vocês.\n` : ''}`; const entre = novos.filter((l) => ent.entreOsDois(c.id, l) && (l.tipo === 'receita' || !l.categoria || l.categoria.chave === 'outros')); const forem = entre.length ? `Deixei de fora ${entre.length === 1 ? '1 transferência' : `${entre.length} transferências`} entre vocês (${f(an.soma(entre))}), porque o dinheiro só mudou de conta.\n` : ''; entre.forEach((l) => novos.splice(novos.indexOf(l), 1));
  if (!novos.length) return `Li ${lanc.length} lançamentos e não há nada novo para anotar.${forem || naoSomei || deFora ? `\n${(forem + deFora + naoSomei).trim()}` : ''}`.replace('Li 0 lançamentos e não', 'Não');
  dom.guardarPendencia(m, 'importar', { lancamentos: novos }); const g = novos.filter((l) => l.tipo === 'despesa'); const e = novos.filter((l) => l.tipo === 'receita');
  return `Achei *${novos.length} lançamentos* novos${jaEstavam ? ` (${jaEstavam} já estavam anotados)` : ''}:\n${g.length ? `Gastos: ${f(an.soma(g))} em ${g.length}\n` : ''}${e.length ? `Entradas: ${f(an.soma(e))} em ${e.length}\n` : ''}${forem}${deFora}${naoSomei}\n${novos.slice(0, 8).map((l) => `• ${D.curta(l.data)} ${l.descricao}, ${f(l.valor)}${l.moeda_orig ? ` (${origDe(l)}${l.estimado ? ', cotação do dia' : ''})` : ''}`).join('\n')}${novos.length > 8 ? `\n• e mais ${novos.length - 8}` : ''}\n\nPosso anotar tudo? Responda *sim* ou *não*.`;
}

/* "era em dólar", "o mercado foi em dólar", "não é real, é dólar" */
const ERA = /^(?:(?:nao|opa|errado|na verdade|corrige|corrigir)[, ]+)*(?:nao (?:e|foi|era|sao|foram|eram) (?:em )?(?:real|reais|dolar|dolares|euros?)[, ]*(?:(?:e|foi|era|mas) )?(?:sim )?)?(?:(?:o |a |os |as |esse |essa |isso |valor |gasto |compra |do |da |no |na )*([a-z ]{3,30}?) )?(?:(?:foi|era|e|eh|sao|foram|eram|esta|estava|estao|tudo|gastei|paguei) )*(?:em )?(dolar|dolares|euros?|real|reais)(?:[, ]+(?:e )?nao (?:e |era |foi |sao )?(?:em )?(?:real|reais|dolar|dolares|euros?))?$/;
const LEVE = /^(?:(?:nao(?=,)|opa|ta errado|esta errado|errado|errou|ei|mas|eu|te|ja|disse|falei|que)[, ]+)+(?=\S)/;
const VAZIO = /^(?:(?:o|a|os|as|dois|duas|todos|todas|e|eh|era|eram|foi|foram|sao|esta|estava|em|isso|esse|essa|este|esta|aquele|valor|gasto|gastei|paguei|compra|tudo|ultimo|ultima|nao|mas|sim|na|verdade|real|reais|dolar)(?: |$))+$/;
const ASK_MOEDA = (vs) => `Só para anotar certo: *${lista(vs.map((v) => (v / 100).toFixed(2).replace('.', ',').replace(/,00$/, '')))}* ${vs.length === 1 ? 'é' : 'são'} em *dólar* ou em *real*?`;
async function conversar(m, texto, ctx, origem) {
  const pend = dom.pendencia(m); const novo = pend && Date.now() - Date.parse(pend.criado.replace(' ', 'T') + 'Z') < 2 * 3600e3; const t = semAcento(texto).replace(/[.!?]+$/, '').replace(/[;:.]/g, ' ').replace(/\s+/g, ' ').trim(); m._texto = texto; m._trocas = [];
  const antigas = novo && ['duvida_ia', 'confirmar', 'falta_nome', 'classificar', 'qual', 'valor_sonho'].includes(pend.tipo) ? pend.dados.trocas || [] : []; const era = ctx.casal.moeda === 'BRL' && t.split(' ').length <= 10 && !/\d/.test(t) ? t.replace(LEVE, '').match(ERA) : null; const varios = era && (/\b(os dois|as duas)\b/.test(t) ? 2 : /\b(tudo|todos|todas)\b/.test(t) ? 20 : 0); const qual = era && (/^dolar/.test(era[2]) ? 'USD' : /^euro/.test(era[2]) ? 'EUR' : 'BRL');
  if (novo && pend.tipo === 'moeda') {
    const nome = qual ? { USD: 'dólares', EUR: 'euros', BRL: 'reais' }[qual] : null; dom.limparPendencia(m);
    if (nome) return conversar(m, pend.dados.modelo.replace(/\[\[(.+?)\]\]/g, `$1 ${nome}`), ctx, origem); if (/^(nao|cancela|cancelar|deixa|esquece|pular)\b/.test(t) && t.split(' ').length <= 3) return 'Certo, não anotei.';
    const r = await conversar(m, texto, ctx, origem); if (pend.dados.repetiu || dom.pendencia(m) && !['ultimo'].includes(dom.pendencia(m).tipo)) return r; dom.guardarPendencia(m, 'moeda', { ...pend.dados, repetiu: true }); return `${r}\n\n${ASK_MOEDA(pend.dados.valores)}`;
  }
  if (qual && novo && !antigas.length && qual !== 'BRL' && !(era[1] && !VAZIO.test(era[1])) && pend.tipo === 'duvida_ia' && /\d/.test(pend.dados.texto)) { dom.limparPendencia(m); return conversar(m, `${pend.dados.texto.replace(/[.!\s]+$/, '')}, tudo em ${qual === 'EUR' ? 'euro' : 'dólar'}`, ctx, origem); }
  if (varios && m.etapa !== 'inicio' && qual !== 'BRL') { const r = await trocarVarios(m, varios, qual, ctx); if (r) return r + seguir(m); }
  if (qual && m.etapa !== 'inicio') { const r = await trocarMoeda(m, era[1] && !VAZIO.test(era[1]) ? era[1] : null, qual, ctx); if (r) return r + seguir(m); }
  const r = await conversarNaMoeda(m, texto, ctx, origem, antigas);
  // a moeda acompanha a conversa: se ainda há uma pergunta no ar, a próxima resposta sabe que era dólar
  if (m._trocas.length) { const p = dom.pendencia(m); if (p && ['duvida_ia', 'confirmar', 'falta_nome', 'classificar', 'qual', 'valor_sonho'].includes(p.tipo)) dom.guardarPendencia(m, p.tipo, { ...p.dados, trocas: m._trocas }); }
  return r;
}
/* "tudo em dólar", "os dois são em dólar": os anotados há pouco, cada um pela cotação */
async function trocarVarios(m, n, moeda, ctx) {
  const xs = (ctx.recentes || []).filter((x) => x.meu && x.tipo === 'despesa' && x.minutos <= 60).slice(0, n).map((x) => um('SELECT * FROM lancamentos WHERE id=? AND casal_id=?', x.id, m.casal_id)).filter((l) => l && !l.moeda_orig && !l.grupo); if (xs.length < 2) return null;
  const g = await cambio.taxa(moeda); if (!g) return `Não consegui a cotação do ${cambio.NOMES[moeda]} agora. Tente de novo daqui a pouco; ainda não mudei nada.`;
  const antes = xs.flatMap((l) => cambio.mudarMoeda(l, moeda, g)); dom.guardarPendencia(m, 'ultimo', { antes, texto: null });
  return `✏️ Corrigido, tudo em ${cambio.NOMES[moeda]}:\n${xs.map((l) => `• *${l.descricao}*: ${fmt(l.valor, moeda)} = ${fmt(Math.round(l.valor * g.reais), 'BRL')}`).join('\n')}\n\nCotação: R$ ${g.reais.toFixed(2).replace('.', ',')} (Banco Central, ${D.curta(g.data)}). Se algum não era, responda *desfazer*.\n\n${fraseLivre(m.casal_id)}`;
}
async function trocarMoeda(m, nome, moeda, ctx) {
  const f = (v) => fmt(v, 'BRL'); const rs = (ctx.recentes || []).filter((x) => x.meu); const xs = nome ? porNome(nome, rs) : rs.filter((x) => x.minutos <= 24 * 60); if (!xs.length) return null; const x = xs[0]; const l = um('SELECT * FROM lancamentos WHERE id=? AND casal_id=?', x.id, m.casal_id); if (!l) return null;
  if (moeda === 'BRL') { if (!l.moeda_orig) return `*${l.descricao}* já está em reais: ${f(l.valor)}.`; const antes = cambio.mudarMoeda(l, 'BRL'); dom.guardarPendencia(m, 'ultimo', { antes, texto: l.descricao }); return `✏️ *${l.descricao}* agora está em reais: *${f(l.valor_orig)}*.\n\n${fraseLivre(m.casal_id)}`; }
  if (l.moeda_orig) return `*${l.descricao}* já está em ${cambio.NOMES[l.moeda_orig]}: ${origDe(l)}, que dá ${f(l.valor)}.`;
  const g = await cambio.taxa(moeda); if (!g) return `Não consegui a cotação do ${cambio.NOMES[moeda]} agora. Quanto deu *${l.descricao}* em reais? Responda assim: _corrige ${l.descricao.toLowerCase()} para 240_.`;
  const antes = cambio.mudarMoeda(l, moeda, g); const tot = antes.reduce((s, y) => s + y.valor, 0); dom.guardarPendencia(m, 'ultimo', { antes, texto: l.descricao });
  return `✏️ Corrigido: *${l.descricao}* foi ${fmt(tot, moeda)}, e não ${f(tot)}.\n${cambio.nota({ moeda, valor: tot, reais: antes.reduce((s, y) => s + Math.round(y.valor * g.reais), 0), taxa: g.reais, data: g.data })}\n\nSe o cartão cobrou outro valor, me diga: _corrige ${l.descricao.toLowerCase()} para 240_.\n\n${fraseLivre(m.casal_id)}`;
}
async function conversarNaMoeda(m, texto, ctx, origem, antigas) {
  if (m.etapa !== 'inicio') { const r = duv.achar(texto); if (r) return r + (m.etapa ? retomar(m) : ''); } // dúvida sobre o serviço: responde antes de procurar valores
  if (m.etapa !== 'inicio' && (cambio.tem(texto) || /\$/.test(texto)) && /\d|\b(cem|cento|\w+entos|mil|\w+enta|vinte|trinta|dez)\b/.test(semAcento(texto))) {
    const r = await cambio.entender(texto, ctx.casal.moeda);
    if (r.duvida) { dom.guardarPendencia(m, 'moeda', r.duvida); return ASK_MOEDA(r.duvida.valores); }
    if (r.falta) { dom.guardarPendencia(m, 'cambio', { texto: texto.slice(0, 500) }); return `Não consegui a cotação do ${cambio.NOMES[r.falta.moeda]} agora. *Quanto dão ${fmt(r.falta.valor, r.falta.moeda)} em reais?* Responda só o valor, como _2100_.`; }
    m._trocas = r.trocas; texto = r.texto;
  }
  m._trocas = [...antigas, ...m._trocas]; ctx.trocas = m._trocas;
  return conversarEmReais(m, texto, ctx, origem);
}
async function conversarEmReais(m, texto, ctx, origem) {
  const c = ctx.casal;
  if (m.etapa === 'inicio') return comecar(m);
  const pend = dom.pendencia(m); const lido0 = interpretar(texto, ctx);
  if (lido0.acoes[0] && lido0.acoes[0].tipo === 'sim' && (!pend || pend.tipo === 'ultimo') && !m.etapa) { const x = um("SELECT texto FROM mensagens WHERE membro_id=? AND direcao='saida' AND criado>=datetime('now','-2 hours') ORDER BY id DESC LIMIT 1", m.id); if (x && /Responda \*pdf\*/.test(x.texto)) return pedirPDF(m, {}); } if (ctx.citado) lido0.acoes.forEach((a) => { if (a.tipo === 'ajustar' && !a.nome && !a.de) a.citado = ctx.citado; }); const primeiro = lido0.acoes[0] && lido0.acoes[0].tipo;
  if (primeiro === 'situacao' && lido0.acoes[0].perigo) return executar(m, lido0.acoes, origem); // segurança vem antes de qualquer pergunta
  // resposta a "quer continuar recebendo?", mesmo dias depois. Se falou de outra coisa, segue a conversa
  if (pend && pend.tipo === 'avisos') {
    dom.limparPendencia(m); const t = semAcento(texto).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); const n = t.replace(/\bum\b/, '1').replace(/\bdois\b/, '2').replace(/\btres\b/, '3').match(/^(?:opcao |numero |a |o )*([123])$/);
    const op = n ? +n[1] : primeiro === 'avisos' ? lido0.acoes[0].opcao : /^(so |apenas |somente |pode ser |prefiro )*(uma vez |1 vez )?(por semana|na semana|semanal|semanalmente)$/.test(t) ? 2 : /^(nao|n|nao quero|nao quero mais|nao obrigad[oa]|nao precisa|(nao )?pode parar|prefiro parar|prefiro que pare|para|parar)( por favor| obrigad[oa])?$/.test(t) ? 3 : primeiro === 'sim' || /^(sim )?(quero|quero sim|quero continuar|quero continuar recebendo|continue|continua|continuar|pode continuar|todo dia|todos os dias|claro|por favor)( sim| por favor| obrigad[oa])?$/.test(t) ? 1 : 0;
    if (op) return hb.escolher(m, op) + (m.etapa ? retomar(m) : '');
  }
  // "nada hoje" responde ao lembrete da noite, mesmo no meio das primeiras perguntas
  if (m.etapa && primeiro === 'dia_ok' && (/\b(hoje|gast\w+)\b/.test(semAcento(texto)) || hb.ultimaFoiLembrete(m))) return hb.fechar(m) + retomar(m);
  { const r = await chamarPessoa(m, texto, lido0, pend); if (r) return r; }
  if (pend && pend.tipo === 'importar') {
    if (primeiro === 'sim') { const ls = pend.dados.lancamentos; dom.limparPendencia(m); const r = ent.importar(m, ls); const q = ent.perguntar(m); return `✅ ${ls.length} lançamentos anotados.${r.ligados ? ` ${r.ligados} ${r.ligados === 1 ? 'já estava previsto' : 'já estavam previstos'} nas contas e rendas fixas, e não ${r.ligados === 1 ? 'conta' : 'contam'} duas vezes.` : ''} Se algo ficou na categoria errada, ajuste no painel.\n\n${fraseLivre(c.id)}${q ? `\n\n${q}` : ''}`; }
    if (primeiro === 'nao') { dom.limparPendencia(m); return 'Certo, não anotei nada desse arquivo.'; }
  }
  if (pend && pend.tipo === 'escolher_meta') { const x = acharNome(semAcento(texto), ctx.metas); if (x) { dom.limparPendencia(m); return executar(m, [{ tipo: 'guardar', valor: pend.dados.valor, meta_id: x.id }], origem); } if (primeiro === 'nao') { dom.limparPendencia(m); return 'Certo, não guardei nada.'; } }
  if (pend && pend.tipo === 'reuniao' && Date.now() - pend.dados.inicio < 6 * 3600e3) return seguirReuniao(m, texto, ctx, lido0, pend, origem);
  if (pend && pend.tipo === 'fatura') { if (primeiro === 'sim' || /^(lancar|lanca)/.test(semAcento(texto))) { dom.limparPendencia(m); return executar(m, [{ tipo: 'lancar', lancamentos: pend.dados.itens, confirmada: true }], origem); } if (primeiro === 'nao') { dom.limparPendencia(m); return 'Certo, a fatura não entrou como gasto. As compras já estão anotadas uma a uma. Se pagou juros, multa ou anuidade, me diga só esse valor.'; } }
  const recente = pend && Date.now() - Date.parse(pend.criado.replace(' ', 'T') + 'Z') < (pend.tipo === 'ultimo' ? 24 : 2) * 3600e3;
  if (recente) { const r = responderPergunta(m, texto, lido0, pend, origem); if (r && r.refazer) { dom.limparPendencia(m); m._texto = r.refazer; return conversarEmReais(m, r.refazer, ctx, origem); } if (r) return r + seguir(m); if (['qual', 'corrigindo', 'nao_gasto', 'saque', 'classificar', 'confirmar', 'zerar', 'interesse', 'repetida', 'valor_sonho', 'renda_arquivo'].includes(pend.tipo) || /^agenda_/.test(pend.tipo)) dom.limparPendencia(m); }
  if (pend && pend.tipo === 'falta_valor') { const v = semAcento(texto).match(/^(?:foi|foram|deu|era|e|custou|uns|de)?\s*((?:r\$\s*)?\d[\d.,]*(?:\s*mil)?)(?:\s*reais)?[.!]?$/); if (v) { dom.limparPendencia(m); return executar(m, [{ tipo: 'lancar', lancamentos: [{ tipo: 'despesa', valor: lerNumero(v[1], c.moeda), descricao: pend.dados.nome, categoria: pend.dados.categoria, data: ctx.hoje, parcelas: 1 }] }], origem) + (m.etapa ? retomar(m) : ''); } }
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
  if (pend && pend.tipo === 'duvida_ia' && recente && ia.ligada()) { dom.limparPendencia(m); return (await entenderEExecutar(m, texto, ctx, { acoes: lido0.acoes, certeza: ['nao', 'pular', 'painel', 'ajuda', 'desfazer'].includes(primeiro) ? 'alta' : 'baixa', aproveitavel: lido0.acoes.length > 0 }, origem, `\nVocê tinha perguntado: "${pend.dados.pergunta}" sobre a mensagem "${pend.dados.texto}", que ainda NÃO foi registrada. Junte as duas mensagens para entender e registre agora o que faltou.`)) + seguir(m); }
  { const d = semAcento(texto).trim().match(/^(?:nao,? ?)?(?:e |eh )?(?:todo )?dia (\d{1,2})[.!]?$/); if (d && +d[1] >= 1 && +d[1] <= 31 && !(pend && pend.tipo === 'vencimento')) { const k = um("SELECT id, criado FROM contas WHERE casal_id=? AND ativa=1 AND frequencia='mensal' AND criado>=datetime('now','-30 minutes') ORDER BY criado DESC, id DESC LIMIT 1", c.id); const u = ctx.recentes.find((x) => x.meu); if (k && !(u && u.criado > k.criado)) return executar(m, [{ tipo: 'atualizar_conta', conta_id: k.id, dia: +d[1] }], origem) + (m.etapa ? retomar(m) : ''); } }
  if (m.etapa && ['ajustar', 'atualizar_conta', 'encerrar_conta', 'nao_e_gasto', 'saque', 'zerar', 'tirar_limite', 'apagar_sonho', 'apagar_combinado', 'relatorio_pdf', 'reclassificar'].includes(primeiro) || m.etapa && /^agenda_/.test(primeiro || '')) return executar(m, lido0.acoes, origem) + retomar(m);
  if (m.etapa) return etapa(m, texto, ctx, lido0, origem);
  return entenderEExecutar(m, texto, ctx, lido0, origem);
}
/* A pessoa que divide as contas: pergunta, número, conferência e mensagem para ela */
async function chamarPessoa(m, texto, lido, pend) {
  const t = semAcento(texto).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); const e = base(m.etapa); const naEtapa = e === 'dupla' || e === 'dupla_numero'; const esperando = pend && pend.tipo === 'convite' && Date.now() - Date.parse(pend.criado.replace(' ', 'T') + 'Z') < 24 * 3600e3; const tel = ctt.lerTelefone(texto);
  const pedido = /\b(convid\w+|cadastr\w+|adicion\w+|inclu\w+|cham[ae]r?)\b/.test(t);
  if (tel && tel.tel && !naEtapa && !esperando && !pedido && !/[a-z]{3,}/.test(t)) return `${ctt.bonitoDe(tel.tel)} parece um telefone, então não anotei como gasto.${dom.parceiro(m) ? '' : ' Para eu chamar essa pessoa, mande *convidar* e o número.'}`;
  if (!naEtapa && !esperando && !(tel && pedido)) return null;
  const k = (lido.acoes[0] || {}).tipo; const rel = ctt.relacao(texto) || (pend && pend.dados && pend.dados.rel ? [pend.dados.rel] : null); const seguirPara = (r) => (naEtapa ? `${r}\n\n${irPara(m, 'renda')}` : r);
  if (tel && tel.tel) {
    if (cfg('canal') === 'meta') { dom.limparPendencia(m); return seguirPara(textoConvite(m)); }
    const r = await ctt.chamar(m, tel.tel, rel && rel[0]); if (r.ok || r.final) { dom.limparPendencia(m); return seguirPara(r.texto); } if (e === 'dupla') irPara(m, 'dupla_numero'); return r.texto;
  }
  if (tel && tel.erro) { if (e === 'dupla') irPara(m, 'dupla_numero'); return `${tel.erro} Me mande com DDD, assim: _(41) 99999-0000_.${naEtapa ? ' Para deixar para depois, responda *pular*.' : ''}`; }
  const nega = ['nao', 'pular'].includes(k) || /^(nao|so eu|sou so eu|sozinh[oa]|moro sozinh[oa]|sou solteir[oa]|solteir[oa]|depois|agora nao|mais tarde)\b/.test(t) && !/\d/.test(t);
  if (nega) { if (esperando) dom.limparPendencia(m); if (e === 'dupla' && k !== 'pular') rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', `semdupla:${m.casal_id}`); return naEtapa ? seguirPara(`${e === 'dupla' ? 'Certo, começamos só com você.' : 'Sem problema, fica para depois.'} Quando quiser chamar alguém, mande *convidar*.`) : 'Certo. Quando quiser, mande *convidar*.'; }
  if (e === 'dupla' && !/\d/.test(t) && (k === 'sim' || rel || /^(sim|divido|dividimos|tenho|temos|com)\b/.test(t))) { const r = rel || ctt.relacao('outra pessoa'); irPara(m, 'dupla_numero'); dom.guardarPendencia(m, 'convite', { rel: r[0] }); return PERGUNTAS.dupla_numero.replace('dessa pessoa', r[2] || 'dessa pessoa').replace(/^/, 'Ótimo, com os dois juntos a conta fecha de verdade. '); }
  return null;
}
/* As regras resolvem o que é curto e claro. O resto vai para a IA, que recebe a lista do que já foi anotado. */
const LIGA = /\b(mas|porem|so que|menos|tirando|exceto|metade|cada um|dividi\w*|juntos?|deles|delas|dele|dela|desse|dessa|disso|nesse|nessa|nisso|aquele|aquela|anterior|antes|tambem|junto com|sendo que|dos quais|vai reembolsar|me deve|devolv\w+|era|eram|errad[oa]|errei|corrig\w+|troc\w+|mud\w+|substitu\w+|som[ae]\w*|acrescent\w+)\b/;
function claro(lido, texto) {
  if (lido.certeza !== 'alta') return false; const ls = lido.acoes.filter((a) => ['lancar', 'criar_conta', 'criar_meta', 'pagar_conta', 'guardar'].includes(a.tipo)); if (!ls.length) return true;
  return !LIGA.test(semAcento(texto)) && !texto.split(/[,;\n]| e /).some((p) => p.trim().split(/\s+/).length > 6);
}
/* Todo valor que a IA quer gravar precisa sair da frase; senão, pergunta antes */
function valoresConferem(texto, acoes, moeda) {
  const ns = (semAcento(require('./ajustes').porExtenso(texto)).match(/\d[\d.,]*(\s*mil\b|k\b)?/g) || []).map((n) => lerNumero(n, moeda)).filter(Boolean); if (!ns.length) return !acoes.some((a) => a.tipo === 'lancar');
  const pode = new Set(ns); for (const [i, a] of ns.entries()) for (const [k, b] of ns.entries()) if (i !== k) { pode.add(a + b); pode.add(Math.abs(a - b)); const n = a / 100; if (Number.isInteger(n) && n >= 2 && n <= 60) { pode.add(n * b); pode.add(Math.round(b / n)); } } pode.add(ns.reduce((x, y) => x + y, 0)); ns.forEach((a) => { pode.add(Math.round(a / 2)); pode.add(a * 2); });
  return acoes.filter((a) => a.tipo === 'lancar').every((a) => a.lancamentos.every((l) => pode.has(l.valor)));
}
/* Se a IA devolver um valor só em dólar, entra a cotação do dia; nunca o número do dólar como se fosse real */
async function comCotacao(acoes, c) {
  for (const a of acoes) if (a.lancamentos) for (const l of a.lancamentos) if (l.sem_taxa) { const g = c.moeda === 'BRL' ? await cambio.taxa(l.moeda_orig) : null; delete l.sem_taxa; if (!g) return [{ tipo: 'perguntar', resposta: `Quanto deu ${fmt(l.valor_orig, l.moeda_orig)} em reais? Não consegui a cotação agora.` }]; l.taxa = g.reais; l.valor = Math.round(l.valor_orig * g.reais); }
  return acoes;
}
async function entenderEExecutar(m, texto, ctx, lido, origem, extra = '') {
  const c = ctx.casal;
  if (claro(lido, texto) || (lido.certeza === 'alta' && !ia.ligada())) return executar(m, lido.acoes, origem);
  if (ia.ligada()) {
    try {
      const acoes = await comCotacao(await ia.entender(texto, ctx, extra), c); const fp = (ctx.formas || []).find((x) => temTermo(semAcento(texto), semAcento(x))); if (fp) acoes.forEach((a) => (a.lancamentos || []).forEach((l) => { l.forma = fp; }));
      const pergunta = acoes.find((a) => a.tipo === 'perguntar'); if (pergunta) for (const x of m._trocas) pergunta.resposta = pergunta.resposta.replace(new RegExp(`R\\$\\s?${(x.reais / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d)\.)/g, '.?').replace(/\.(\d\d)$/, '[.,]$1')}`, 'g'), fmt(x.valor, x.moeda));
      if (pergunta) { const outras = acoes.filter((a) => a.tipo !== 'perguntar'); const dito = outras.length && valoresConferem(texto, outras, ctx.moeda) ? executar(m, outras, origem) + '\n\n' : ''; dom.guardarPendencia(m, 'duvida_ia', { texto: texto.slice(0, 500), pergunta: pergunta.resposta }); return dito + pergunta.resposta; }
      const somem = acoes.filter((a) => a.tipo === 'ajustar' && a.op === 'apagar'); if (somem.length > 3) return executar(m, [{ tipo: 'zerar' }], origem); // apagar muita coisa sempre passa pela confirmação
      if (acoes.length) {
        if (!extra && !valoresConferem(texto, acoes, ctx.moeda)) { const ls = acoes.filter((a) => a.tipo === 'lancar').flatMap((a) => a.lancamentos); dom.guardarPendencia(m, 'confirmar', { acoes }); return `Quero ter certeza antes de anotar. Entendi assim:\n${ls.map((l) => `• ${l.descricao}, ${fmt(l.valor, c.moeda)}, ${l.tipo === 'receita' ? 'entrada' : 'gasto'}`).join('\n')}\n\nEstá certo? Responda *sim* ou *não*.`; }
        return executar(m, acoes, origem);
      }
    } catch (e) { if (e instanceof ia.LimiteIA && !(lido.acoes.length && (lido.certeza === 'alta' || lido.aproveitavel))) throw e; if (!(e instanceof ia.LimiteIA)) registrar('erro', 'IA', e.message); }
  }
  if (lido.certeza === 'alta') return executar(m, lido.acoes, origem);
  if (lido.certeza === 'baixa' && lido.aproveitavel) return executar(m, lido.acoes, origem) + (lido.acoes.every((a) => a.tipo !== 'lancar' || a.lancamentos.every((l) => l.categoria || l.tipo === 'receita')) ? '' : '\n\nSe a categoria não for essa, me diga: _muda para lazer_.');
  return naoEntendi(m, texto, ctx);
}
/* Nunca adivinha: mostra o que entendeu e pergunta o que falta */
function naoEntendi(m, texto, ctx) {
  const f = (v) => fmt(v, ctx.moeda); const ns = semAcento(texto).match(/\d[\d.,]*(\s*mil\b)?/g) || []; const u = (ctx.recentes || []).find((x) => x.meu && x.minutos <= 720);
  if (ns.length === 1 && !/\?$/.test(texto.trim())) { const v = lerNumero(ns[0], ctx.moeda); if (v) { dom.guardarPendencia(m, 'classificar', { valor: v }); return `Entendi *${f(v)}*, mas não o que fazer com esse valor. É *gasto*, *entrada* ou *correção*${u ? ` de ${u.descricao} (${f(u.valor)})` : ''}?`; } }
  if (ns.length > 1) return 'Tem mais de um valor aí e eu não quero anotar errado. Me mande uma coisa por linha, com o nome e o valor:\n_mercado 85_\n_uber 23_';
  return 'Não entendi bem. Me conte o que foi e o valor, assim: _mercado 85_. Para mudar algo já anotado: _o mercado foi 95_, _apaga o uber_. Ou mande *ajuda*.';
}
/* ---------- perguntas do começo ----------
   A pergunta nunca manda na interpretação: primeiro se entende o que foi dito, depois se vê se respondeu. */
const DESEJO = /\b(juntar|sonho|sonhamos|realizar|viajar|viagem|casa propria|apartamento|apto|entrada d[aeo]|carro novo|trocar de carro|moto nova|casamento|lua de mel|reserva|faculdade|abrir (um|uma|o|nosso)|terreno|reformar|quitar tudo|aposentar|conhecer)\b/;
const base = (e) => String(e || '').split(':')[0]; const vezes = (e) => +(String(e || '').split(':')[1] || 0);
function perguntar(m) { return `Voltando: ${pergunta(base(m.etapa))}`; }
/* Falou de outra coisa: repete a pergunta no máximo duas vezes e depois deixa a pessoa em paz */
function retomar(m) {
  if (!m.etapa) return ''; const e = base(m.etapa); const n = vezes(m.etapa) + 1;
  if (dom.pendencia(m) && /^(agenda_|vencimento|falta_|igual|duvida_ia|cambio|classificar|confirmar|qual|repetida|valor_sonho|renda_arquivo|importar)/.test(dom.pendencia(m).tipo)) return ''; // já há uma pergunta no ar
  if (n > 2 && /^dupla/.test(e)) return `\n\n${irPara(m, 'renda')}`;
  if (n > 2) { rodar('UPDATE membros SET etapa=NULL WHERE id=?', m.id); m.etapa = null; return `\n\nDepois, quando quiser, me conte ${e === 'renda' ? 'quanto entra por mês' : /^dupla/.test(e) ? 'se divide as contas com alguém' : e === 'maisrenda' ? 'se tem outra renda' : e === 'contas' ? 'as contas fixas' : e === 'dizimo' ? 'se separam o dízimo' : 'o sonho de vocês'}.`; }
  rodar('UPDATE membros SET etapa=? WHERE id=?', `${e}:${n}`, m.id); m.etapa = `${e}:${n}`; return `\n\n${perguntar(m)}`;
}
/* Estas ações respondem à pergunta feita? */
function respondeu(e, acoes) {
  if (e === 'renda' || e === 'maisrenda') return acoes.some((a) => a.tipo === 'criar_conta' && a.tipo_conta === 'receita' && a.frequencia !== 'unica');
  if (e === 'dizimo') return false;
  if (e === 'contas') return acoes.some((a) => a.tipo === 'criar_conta' && a.tipo_conta === 'despesa' && a.frequencia !== 'unica');
  if (/^dupla/.test(e)) return false;
  return acoes.some((a) => a.tipo === 'criar_meta');
}
/* Leitura sem IA de respostas soltas: "4200", "aluguel 1500 dia 10", "viagem 5 mil" */
function lerResposta(e, texto, ctx, solta = false) {
  const t = semAcento(texto); const primeira = e === 'renda' && !OUTRA.test(t); const mais = e === 'maisrenda'; if (mais) e = 'renda';
  if (e === 'dizimo' || /^dupla/.test(e)) return [];
  if (A_PAGAR.test(t) || A_RECEBER.test(t) || /\b(gastei|gastamos|comprei|compramos|paguei|pagamos|abasteci|recebi|recebemos|nao)\b/.test(t)) return [];
  if (e === 'renda' || e === 'contas') {
    const r = interpretar(texto.replace(/\b(todo |todos os |no |cada )?dia (\d{1,2})\b/gi, 'todo dia $2'), ctx); let ks = r.acoes.filter((a) => a.tipo === 'criar_conta' && a.frequencia !== 'unica');
    if (e === 'renda' && !solta) { // "recebo 3000 dia 5 e 1500 dia 20": nenhuma pode sumir
      const ps = separar(texto); if (ps.length > 1 && ks.length < ps.length) { const xs = ps.map((p, i) => lerResposta(mais || i ? 'maisrenda' : 'renda', p, ctx, true)); if (xs.every((x) => x.length)) return xs.flat(); return []; }
    }
    if (e === 'renda' && !ks.length && !/^(recebo|ganho)\b/.test(t) && !reconhecer(t, 'despesa', ctx) && /\b(toda|dia \d)/.test(t)) ks = interpretar(`recebo ${texto.replace(/^\s*(mais|e|tem|tenho|também|tambem)\s+/i, '')}`.replace(/\b(todo |todos os |no |cada )?dia (\d{1,2})\b/gi, 'todo dia $2'), ctx).acoes.filter((a) => a.tipo === 'criar_conta' && a.frequencia !== 'unica');
    if (mais) ks.forEach((a) => { if (a.tipo_conta === 'receita' && GENERICA.test(semAcento(a.nome)) && !/\bsalario\b/.test(t)) a.nome = 'Outra renda'; });
    if (e === 'renda') ks.forEach((a) => { if (!a.categoria) { a.tipo_conta = 'receita'; if (GENERICA.test(semAcento(a.nome)) || primeira && !a.fonte) a.nome = mais ? 'Outra renda' : 'Salário'; } });
    if (ks.length) return ks;
    if (e === 'renda' && !/\btoda\b/.test(t)) { const dd = t.match(/\b(?:todo )?dia (\d{1,2})\b/); const dia = dd && +dd[1] >= 1 && +dd[1] <= 31 ? +dd[1] : null; const n = (dia ? t.replace(dd[0], ' ') : t).match(/\d[\d.,]*(\s*mil\b)?/g); if (n && n.length === 1 && !reconhecer(t, 'despesa', ctx) && !DESEJO.test(t)) { const v = lerNumero(n[0], ctx.moeda); if (v) return [{ tipo: 'criar_conta', nome: mais ? 'Outra renda' : 'Salário', valor: v, dia: dia || 5, frequencia: 'mensal', tipo_conta: 'receita', supus: !dia }]; } }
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
  if (/^dupla/.test(e) && ['pular', 'nao'].includes(t0)) return irPara(m, 'renda');
  if (['pular', 'nao'].includes(t0) || /^(nao sei|sei la|qualquer coisa|nada|nao temos?|nao pensei|ainda nao)\b/.test(semAcento(texto)) && !/\d/.test(texto)) return proximaEtapa(m, e);
  if (e === 'maisrenda' && (t0 === 'dia_ok' || /^(e )?(so|somente|apenas)\b.{0,25}$|^nao\b/.test(semAcento(texto).trim()) && !/\d/.test(texto))) return proximaEtapa(m, e);
  if (['renda', 'maisrenda'].includes(e) && !/\d/.test(texto) && /\b(duas|dois|tres|varias|varios|mais de uma?) (rendas|fontes|salarios|empregos|trabalhos|entradas)\b/.test(semAcento(texto))) return 'Ótimo, eu somo todas. Me mande uma por vez, com o valor e o dia: _salário 3000 todo dia 5_.';
  if (e === 'maisrenda' && (t0 === 'sim' || /^(sim|tenho|temos)\b.{0,30}$/.test(semAcento(texto).trim()) && !/\d/.test(texto))) return 'Me diga o valor, o dia e de onde vem: _1500 todo dia 10, freela_.';
  if (['saudacao', 'agradecimento', 'sim'].includes(t0)) return perguntar(m);
  if (e !== 'renda' && t0 === 'falta_nome') return executar(m, lido.acoes, origem);
  let acoes = lerResposta(e, texto, ctx);
  if (!respondeu(e, acoes)) { // não é resposta: vale o que foi dito
    if (acoes.length) { /* conta de gasto dita na hora da renda, por exemplo */ }
    else if (lido.certeza === 'alta' && palavras <= 8) acoes = lido.acoes;
  }
  const semDuvida = ['renda', 'maisrenda'].includes(e) && respondeu(e, acoes) && acoes.length === 1 && (semAcento(texto).replace(/\bdia \d+/g, '').match(/\d[\d.,]*/g) || []).length === 1 && !LIGA.test(semAcento(texto).replace(/\btambem\b/g, ''));
  if ((!acoes.length || palavras > 8) && !semDuvida && ia.ligada()) {
    try { const r = await ia.entender(texto, ctx, `\nA última pergunta do assistente foi: "${PERGUNTAS[e].replace(/[*_]/g, '')}" A mensagem pode ser a resposta ou outro assunto qualquer. Decida pelo conteúdo. ${e === 'renda' || e === 'maisrenda' ? 'Se for uma renda e não disser o dia, use dia 5. Cada fonte de renda é uma ação separada.' : /^dupla/.test(e) ? 'Se falaram de quem divide as contas, use conversar.' : e === 'dizimo' ? 'Se responderam sobre o dízimo, use conversar.' : e === 'contas' ? 'Contas que se repetem são criar_conta mensal; sem dia dito, use dia 10.' : 'Só use criar_meta se for mesmo um sonho ou objetivo.'}`); const q = r.find((a) => a.tipo === 'perguntar'); if (q) { const outras = r.filter((a) => a.tipo !== 'perguntar'); const dito = outras.length ? `${executar(m, outras, origem)}\n\n` : ''; dom.guardarPendencia(m, 'duvida_ia', { texto: texto.slice(0, 500), pergunta: q.resposta }); return dito + q.resposta; } if (r.length) acoes = r; }
    catch (x) { if (!(x instanceof ia.LimiteIA)) registrar('erro', 'IA', x.message); }
  }
  if (!acoes.length && lido.acoes.length && (lido.certeza === 'alta' || lido.aproveitavel)) acoes = lido.acoes;
  if (!acoes.length) return /^dupla/.test(e) ? `Não peguei.\n\n${pergunta(e)}` : `Não peguei. ${e === 'sonho' ? 'Me diga o sonho e quanto custa.' : 'Me diga o valor e o dia.'}\n\n${pergunta(e)}`;
  const supus = acoes.some((a) => a.supus) ? '\nUsei o dia 5. Se for outro, me diga: _salário 4200 todo dia 10_.' : ''; const dito = executar(m, acoes, origem) + supus;
  if (!dito.trim()) return naoEntendi(m, texto, ctx) + retomar(m);
  if (/^(igual|vencimento)$/.test((dom.pendencia(m) || {}).tipo)) return dito;
  if (e === 'maisrenda' && !respondeu(e, acoes) && respondeu('contas', acoes)) return `${dito}\n\n${proximaEtapa(m, 'contas')}`;
  if (['renda', 'maisrenda'].includes(e) && respondeu(e, acoes)) return dito + seguir(m);
  if (respondeu(e, acoes)) { return `${dito}\n\n${proximaEtapa(m, e)}`; }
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
      rodar("UPDATE membros SET ultima_entrada=datetime('now'), destino=? WHERE id=?", msg.destino || tel, m.id); rodar("UPDATE chamados SET situacao='aceito' WHERE telefone=? AND casal_id=? AND situacao='enviado'", tel, m.casal_id); m = dom.membro(m.id);
      const p = dom.parceiro(m); const canais = require('./canais'); canais.enfileirar(p, `💚 ${m.nome} entrou. Agora vocês cuidam do dinheiro juntos.`);
      rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,texto,externo) VALUES(?,?,?,?,?,?,?)', m.casal_id, m.id, tel, msg.canal, 'entrada', msg.texto, msg.externo || null);
      const t = comecar(m); rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,texto) VALUES(?,?,?,?,?,?)', m.casal_id, m.id, tel, msg.canal, 'saida', t); return { membro: m, texto: t };
    }
    if (!m) { const v = ctt.pendente(tel); if (v) { const r = await ctt.respostaDoChamado(v, msg, tel); if (r) return r; } }
    if (!m) {
      const r = await ctt.atender(msg, tel); if (!r || !r.comecar) return r;
      const usa = tel.startsWith('1') && tel.length === 11; rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', `teste:${tel}`);
      const c = dom.criarCasal({ nome: ctt.nomeDe(msg.nome) || 'Você', telefone: tel, moeda: usa ? 'USD' : 'BRL', fuso: usa ? 'America/New_York' : 'America/Sao_Paulo', origem: 'teste', acesso_ate: D.somarDias(D.hoje('America/Sao_Paulo'), +cfg('teste_dias') || 0) }); m = dom.membros(c.id)[0];
    }
    rodar("UPDATE membros SET ultima_entrada=datetime('now'), canal=?, destino=? WHERE id=?", msg.canal, msg.destino || tel, m.id);
    let midia = null;
    if (msg.baixar) { try { midia = await msg.baixar(); } catch (e) { registrar('erro', 'WhatsApp', `Não baixou o arquivo: ${e.message}`); return { membro: m, texto: 'Não consegui abrir esse arquivo. Pode mandar de novo?' }; } }
    const eu = dom.membro(m.id); const dito = await responder(eu, { texto: msg.texto, midia, tipo: msg.tipo, canal: msg.canal, externo: msg.externo, citada: msg.citada }); return { membro: m, texto: dito, arquivo: eu._arquivo || null };
  });
}
module.exports = { receber, responder, emOrdem, semanalTexto, mensalTexto, textoDia, fraseAcordo, quandoReuniao, fraseLivre, executar, comecar, boasVindas, textoConvite, AJUDA };
