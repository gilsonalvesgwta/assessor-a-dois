/* Entende as mensagens mais comuns sem gastar IA. O que ficar em dúvida vai para a IA (ia.js),
   que devolve exatamente o mesmo formato de ações. */
const { lerNumero } = require('./dinheiro');
const { semAcento, reconhecer, CATEGORIAS, temTermo, nomeCurto } = require('./categorias');
const D = require('./datas');
const { SITUACOES, BRIGA, PERIGO } = require('./conteudo');
const { lerAjuste, porExtenso } = require('./ajustes');
const { pessoaDita, soPessoa } = require('./pessoas');

const NUM = String.raw`(?:r\$|us\$|\$)?\s*\d[\d.,]*\d(?:\s*mil\b|k\b)?|(?:r\$|us\$|\$)?\s*\d(?:\s*mil\b|k\b)?`;
const SUFIXO = String.raw`(?:\s*(?:reais|real|conto|contos|pila|pilas|dolares|dolar|mangos|pau|paus|usd|brl))?`;

function lerData(t, hoje) {
  let m;
  if (/\banteontem\b/.test(t)) return [D.somarDias(hoje, -2), /\banteontem\b/g];
  if (/\bontem\b/.test(t)) return [D.somarDias(hoje, -1), /\b(ontem)( a noite| de manha| a tarde)?\b/g];
  if (/\b(semana que vem|proxima semana)\b/.test(t)) return [D.somarDias(hoje, 7), /\b(na |pra |para a )?(semana que vem|proxima semana)\b/g];
  if (/\b(mes que vem|proximo mes)\b/.test(t) && !/\bdia \d/.test(t)) return [D.somarMesesData(hoje, 1), /\b(no |pro |para o )?(mes que vem|proximo mes)\b/g];
  if (/\bdepois de amanha\b/.test(t)) return [D.somarDias(hoje, 2), /\bdepois de amanha\b/g];
  if (/\bamanha\b/.test(t)) return [D.somarDias(hoje, 1), /\bamanha\b/g];
  if ((m = t.match(/\b(?:dia |em |no dia )?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)) && +m[2] <= 12 && +m[1] <= 31) {
    let a = m[3] ? +(m[3].length === 2 ? '20' + m[3] : m[3]) : +hoje.slice(0, 4);
    const d = `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (D.valida(d)) return [d, m[0]];
  }
  if ((m = t.match(/\b(?:no |do |ate o |ate )?dia (\d{1,2})(?: de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))?\b/)) && +m[1] >= 1 && +m[1] <= 31) {
    let mes = hoje.slice(0, 7);
    if (m[2]) mes = `${mes.slice(0, 4)}-${String(D.MESES.map(semAcento).indexOf(m[2]) + 1).padStart(2, '0')}`;
    return [D.diaDoMes(mes, +m[1]), m[0], !m[2]];
  }
  if (/\bhoje\b/.test(t)) return [hoje, /\bhoje\b/g];
  if ((m = t.match(/\b(?:na |no |nesta |neste |essa |esse )?(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira| feira)?(?: passad[ao])?\b/))) {
    const alvo = D.DIAS.map(semAcento).indexOf(m[1]); let n = (D.diaSemana(hoje) - alvo + 7) % 7; if (n === 0) n = 7;
    return [D.somarDias(hoje, -n), m[0], 'semana'];
  }
  return null;
}
function lerHora(t) {
  const m = t.match(/\b(?:as |a )?(\d{1,2})(?::(\d{2})|\s*h(?:oras?|(\d{2}))?)\b/) || t.match(/\bas (\d{1,2})\b/);
  if (!m || +m[1] > 23) return null;
  let h = +m[1]; if (/da (tarde|noite)/.test(t) && h < 12) h += 12;
  return [`${String(h).padStart(2, '0')}:${m[2] || m[3] || '00'}`, m[0]];
}
function mesDito(nome, ano, hoje) { const i = D.MESES.map(semAcento).indexOf(nome); const mm = String(i + 1).padStart(2, '0'); if (ano) return `${ano}-${mm}`; const m = `${hoje.slice(0, 4)}-${mm}`; return m > hoje.slice(0, 7) ? D.somarMeses(m, -12) : m; }
function periodo(t, hoje) {
  const mes = hoje.slice(0, 7);
  if (/\b(hoje)\b/.test(t)) return { nome: 'hoje', de: hoje, ate: hoje };
  if (/\bontem\b/.test(t)) { const o = D.somarDias(hoje, -1); return { nome: 'ontem', de: o, ate: o }; }
  if (/semana passada/.test(t)) { const s = D.somarDias(D.segundaDaSemana(hoje), -7); return { nome: 'na semana passada', de: s, ate: D.somarDias(s, 6) }; }
  if (/\bsemana\b/.test(t)) { const s = D.segundaDaSemana(hoje); return { nome: 'nesta semana', de: s, ate: D.somarDias(s, 6) }; }
  if (/mes passado|ultimo mes/.test(t)) { const m = D.somarMeses(mes, -1); return { nome: `em ${D.nomeMes(m)}`, de: m + '-01', ate: D.diaDoMes(m, 31) }; }
  const i = D.MESES.map(semAcento).findIndex((x) => temTermo(t, x));
  if (i >= 0) { const m = mesDito(semAcento(D.MESES[i]), (t.match(/\b(20\d\d)\b/) || [])[1], hoje); return { nome: `em ${D.nomeMes(m)}`, de: m + '-01', ate: D.diaDoMes(m, 31) }; }
  return { nome: 'neste mês', de: mes + '-01', ate: D.diaDoMes(mes, 31), mes: true };
}

const FORMAS = [['credito', /\b(no |pelo |com o |com |em )?(cartao de credito|credito|cartao)\b/], ['debito', /\b(no |com |em )?(cartao de )?debito\b/], ['pix', /\b(no |via |por |pelo |fiz um |fiz |de )?pix\b/], ['dinheiro', /\b(em |no )(dinheiro|especie|cash)\b/], ['boleto', /\b(no |por |via )boleto\b/]];
const VERBOS_DESPESA = /\b(gastei|gastamos|gasto|gastos|paguei|pagamos|comprei|compramos|compra|abasteci|abastecemos|torrei|saiu|foram|deu|custou|coloquei)\b/;
const VERBOS_RECEITA = /\b(recebi|recebo|recebe|ganha|(?<!imposto de )(?<!imposto da )renda|recebemos todo|ganho|entra|recebemos|ganhei|ganhamos|entrou|entraram|caiu|caiu o|vendi|vendemos|salario|deposito de|me pagaram)\b/;
const DERAM = /\b(maes?|pais?|sogr[ao]s?|irmao?s?|ti[ao]s?|avos?|vov?[oa]|amig[ao]s?|cunhad[ao]s?|chefe|patrao|madrinha|padrinho)\b.{0,20}\b(me|nos) (deu|deram|emprestou|emprestaram|mandou|mandaram|passou|passaram)\b/;
const ENTROU = /\b(me|nos|pra mim|pra gente) (pagou|pagaram|fez um pix|fez pix|fizeram um pix|fez uma transferencia|transferiu|transferiram|devolveu|devolveram|reembolsou|reembolsaram|depositou|depositaram|estornou|estornaram)\b|\bdevolve(u|ram)\b|\bpix recebido\b|\b(reembolso|estorno|cashback|restituicao|recebi|recebemos)\b|\bcaiu\b.*\bna conta\b|\bentrou\b.*\bna conta\b|\bfoi estornad[oa]\b/;
const RUIDO = /\b(me deve|me devem|esta me devendo|(to|tou|estou|estamos) devendo|depositei|transferi|recebid[oa]|enviad[oa]|me pagou|nos pagou|nos pagaram|(me |nos )?(fez|fizeram|faz) (um |uma )?(pix|transferencia)( de)?|fiz (um |uma )?(pix|transferencia)( de)?|recebi (um |uma )?(pix|transferencia)( de)?|me transferiu|me transferiram|(me |nos )?devolve(?:u|ram)|(me |nos )?reembols(?:ou|aram)|me depositou|depositaram|foi estornad[oa]|na minha conta|na conta|esqueci de anotar|(me |nos )?(fez|fizeram|fiz) (um|uma)\b|anota ai|anota|anotar|lanca ai|lanca|lancar|registra|registrar|tambem|uns|umas|me pagaram|me emprestou|me emprestaram|nos emprestou|me mandou|me mandaram|me|deram|gastei|gastamos|gasto|gastos|de gasto|paguei|pagamos|comprei|compramos|compra de|compra|abasteci|abastecemos|torrei|recebo|recebe|ganha|ganho|entra|recebi|recebemos|ganhei|ganhamos|entrou|entraram|caiu|vendi|vendemos|foram|foi|deu|custou|saiu|coloquei|me pagaram|reais|real|contos?|pilas?|dolares|dolar|eu|a gente|nos|acabei de|agora|assessor|meu|minha|hoje|mais|ai|la|aqui|por favor|pfv|um total de|total|valor)\b/g;

function capital(s) { return s === 'iFood' ? s : s ? s[0].toUpperCase() + s.slice(1) : s; }

function lerLancamento(trecho, original, hoje, ctx, tipoHerdado) {
  let t = trecho.replace(/\b\d+([.,]\d+)?\s*(kg|kgs|quilos?|kilos?|gramas?|litros?|ml|unidades?|pacotes?|caixas?|garrafas?|duzias?)\b( de)?/g, ' ').replace(/\s+/g, ' ').trim(); if ((t.match(/\d[\d.,]*/g) || []).length === 2) t = t.replace(/(^|\s)(\d|1\d|20|um|uma|dois|duas|tres)\s+(?!reais|real|conto|contos|mil|x\b|vezes|parcelas|pila|pilas|de |dolar|mangos)(?=[a-z]{3,})/, '$1'); let parcelas = 1; let valor = null; let m;
  if ((m = t.match(new RegExp(String.raw`(?:em |de |por )?(\d{1,2})\s*(?:x|vezes|parcelas)(?:\s*de\s*(${NUM}))?`)))) {
    const n = +m[1];
    if (n >= 2 && n <= 60) {
      parcelas = n; t = t.replace(m[0], ' ');
      if (m[2]) { const cada = lerNumero(m[2], ctx.moeda); if (cada) valor = cada * n; }
    }
  }
  let data = hoje; const dt = lerData(t, hoje);
  if (dt) { data = dt[0]; if (dt[2] === true && data > hoje) data = D.somarMesesData(data, -1); t = t.replace(dt[1], ' '); }
  if (valor === null) {
    const achados = [...t.matchAll(new RegExp(`(?:^|[\\s(])(${NUM})${SUFIXO}(?=$|[\\s,.;!?)])`, 'g'))];
    if (achados.length !== 1) return null;
    valor = lerNumero(achados[0][1].replace(/r\$|us\$|\$/g, ''), ctx.moeda);
    t = t.replace(achados[0][0], ' ');
  }
  if (!valor) return null;
  let forma = null;
  for (const nome of ctx.formas || []) { const n = semAcento(nome); if (n.length > 2 && temTermo(trecho, n)) { forma = nome; t = t.replace(new RegExp(`(no |na |com o |com a |pelo |pela )?(cartao |conta )?${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), ' '); break; } }
  for (const [f, re] of FORMAS) if (!forma && re.test(t) && !(f === 'credito' && /\bfatura\b/.test(trecho))) { forma = f; t = t.replace(re, ' '); break; }
  if (parcelas > 1 && !forma) forma = 'credito';
  const particular = /\b(particular|so meu|so minha|pessoal|surpresa|segredo)\b/.test(t);
  const tipo = DERAM.test(trecho) || ENTROU.test(trecho) && !/\b(paguei|gastei|comprei|pagamos|gastamos|compramos)\b/.test(trecho) ? 'receita' : VERBOS_RECEITA.test(trecho) && !VERBOS_DESPESA.test(trecho) ? 'receita' : (VERBOS_DESPESA.test(trecho) ? 'despesa' : tipoHerdado || 'despesa');
  t = t.replace(/\b(particular|gasto particular|e particular|segredo)\b/g, ' ');
  const cat = reconhecer(trecho, tipo, ctx);
  let desc = t.replace(RUIDO, ' ').replace(/r\$|us\$|\$/g, ' ').replace(/[^a-z0-9ç&\s-]/g, ' ').replace(/\s+/g, ' ').replace(/\b(de|do|da)\s+(?=(de|do|da)\b)/g, '').trim();
  for (let i = 0; i < 3; i++) desc = desc.replace(/^(de|do|da|dos|das|no|na|nos|nas|com|em|para|pra|pro|o|a|os|as|um|uma|uns|umas|e|ao|que)\s+/, '').replace(/\s+(de|do|da|no|na|com|em|para|pra|pro|o|a|os|as|e|que|por|-)$/, '').replace(/^-\s*/, '');
  if (/^(de|do|da|no|na|com|em|para|pra|o|a|e|que|por)$/.test(desc)) desc = '';
  desc = nomeCurto(recuperarAcentos(desc, original), cat && cat.termo);
  const nomeCat = cat && cat.chave ? CATEGORIAS.find((c) => c.chave === cat.chave).nome : null;
  if (!desc) desc = (/abastec/.test(trecho) && 'Gasolina') || nomeCat || (tipo === 'receita' ? 'Entrada' : '');
  if (/abastec/.test(trecho) && (desc.split(' ').length > 2 || desc === 'Posto')) desc = 'Gasolina';
  if (/\bfatura\b/.test(trecho) && /\b(cartao|credito|nubank|inter|itau|bradesco|santander|caixa)\b/.test(trecho)) desc = 'Fatura do cartão';
  return { tipo, valor, descricao: capital(desc.slice(0, 60)), categoria: cat, data, forma, parcelas, particular, seguro: !!desc && (!!cat || VERBOS_DESPESA.test(trecho) || VERBOS_RECEITA.test(trecho)), reconhecido: !!cat };
}
function recuperarAcentos(desc, original) {
  const mapa = {}; for (const p of original.split(/[\s,.;!?()]+/)) { const k = semAcento(p); const nomeProprio = /^\p{Lu}\p{Ll}/u.test(p) && !original.trim().startsWith(p); mapa[k] = nomeProprio ? p : p.toLowerCase(); }
  return desc.split(' ').map((p) => mapa[p] || p).join(' ');
}
function acharNome(t, itens) {
  let achou = null; let tam = 0;
  for (const i of itens || []) {
    const n = semAcento(i.nome);
    const partes = n.split(/\s+/).filter((p) => p.length > 2 && !/^(conta|contas|para|dos|das|com|casa|nova|novo|plano|parcela|mensalidade|receber|juntar|minha|nossa)$/.test(p));
    if (temTermo(t, n) && n.length + 100 > tam) { achou = i; tam = n.length + 100; }
    else for (const p of partes) if (temTermo(t, p) && p.length > tam) { achou = i; tam = p.length; }
  }
  return achou;
}

/* "apaga tudo da minha conta", "quero zerar", "começar do zero": tudo; "zera os lançamentos": só eles */
function lerZerar(t) {
  if (/\?$/.test(t) || /\d/.test(t) || /\b(nao|nunca) (quero |precisa |e pra |era pra |)?(zer|apag|limp|come)/.test(t)) return null; const V = '(?:zer(?:a|ar|e|em)|reset(?:a|ar|e)|reinici(?:a|ar|e)|limp(?:a|ar|e)|apag(?:a|ar|ue|uem)|exclu(?:i|ir|a)|delet(?:a|ar|e)|remov(?:e|er|a))';
  const forte = /\b(comeca|comecar|comece|recomeca|recomecar|recomece|voltar|volta)\b.{0,25}\b(do zero|de novo|como no (primeiro dia|comeco|inicio))\b/.test(t); const so = new RegExp(`^(?:${V}|zerar ele|zera ele)$`).test(t) && /^(zer|reset|reinic)/.test(t);
  const lanc = new RegExp(`\\b${V}\\b.{0,20}\\b(?:(?:todos? )?(?:os )?|meus |nossos )(?:lancamentos|gastos|registros|entradas)\\b`).test(t) && /\b(tod[oa]s?|zer\w*|reset\w*|limp\w*)\b/.test(t);
  const alvo = '(?:tudo|todos os (?:meus |nossos )?dados|todas as informacoes|(?:a |as |o |os |minha |minhas |meu |meus |nossa |nossos |esta |essa )*(?:conta|dados|informacoes|historico|painel|sistema|cadastro))'; const resto = '(?: (?:isso|ai|la|mesmo|da|do|de|dos|das|na|no|nos|minha|meu|nossa|nosso|conta|contas|dados|painel|sistema|que|eu|a gente|lancei|anotei|coloquei|mandei|tem|tinha|esta|registrado|anotado|agora|por favor|pfv|completamente|geral|gilson))*';
  const tudo = new RegExp(`\\b${V}\\s+${alvo}${resto}(?:$|[,.;!]| e )`).test(t) && !(/\bconta\b/.test(t) && !/\btudo|tod[oa]s\b/.test(t) && !/^.{0,40}\b(zer|reset|limp|reinici)/.test(t));
  if (lanc && !forte && !/\btudo\b.*\b(conta|dados)\b/.test(t)) return { tipo: 'zerar', tudo: false }; if (forte || tudo) return { tipo: 'zerar', tudo: true }; if (so) return { tipo: 'zerar' }; return null;
}
function interpretar(texto, ctx) {
  const original = juntarLinhas(porExtenso(String(texto || ''))).replace(/[*_~]/g, '').replace(/\b(\d{1,3}) mil e (\d{1,3})\b/gi, (_, a, b) => String(+a * 1000 + (+b))).replace(/\s+/g, ' ').trim().replace(/^(?:quero )?(?:edita|editar|edite)\s+(?=.*\d)/i, 'corrige ');
  const t = semAcento(original).replace(/^(oi|ola|bom dia|boa tarde|boa noite|opa|e ai|hey|ei|duda|assessor)[\s,!.]+(?=\S{3,})/, '').trim();
  const so = t.replace(/[^a-z0-9$/\s]/g, '').trim();
  const { hoje, moeda = 'BRL' } = ctx;
  const ok = (...acoes) => ({ acoes, certeza: 'alta' });
  let m;
  if (!so) return { acoes: [], certeza: null };
  if (/^(sim|s|isso|pode|pode sim|claro|confirmo|confirma|ok|beleza|certo|isso mesmo|pode lancar|lanca|lanca tudo)$/.test(so)) return ok({ tipo: 'sim' });
  if (/^(nao|n|agora nao|deixa|cancela|cancelar|nao precisa|melhor nao)$/.test(so)) return ok({ tipo: 'nao' });
  if (/^(pular|pula|depois|depois eu vejo|proxima|proximo|nao sei|nao tenho|nenhuma|nenhum)$/.test(so)) return ok({ tipo: 'pular' });
  if (/^(oi+|ola|bom dia|boa tarde|boa noite|opa|e ai|tudo bem|hey|ei|hello)$/.test(so)) return ok({ tipo: 'saudacao' });
  if (/^(obrigad[oa]|valeu|vlw|show|top|perfeito|otimo|legal|muito obrigad[oa]|gratidao)$/.test(so)) return ok({ tipo: 'agradecimento' });
  if (/^(ajuda|menu|help|comandos|opcoes|como funciona|o que voce faz|o que vc faz|como usar)$/.test(so)) return ok({ tipo: 'ajuda' });
{ const z = lerZerar(t); if (z) return ok(z); }
  { const x = t.match(/^(?:pode |quero |por favor |favor )*(?:apaga|apagar|apague|exclui|excluir|exclua|remove|remover|remova|tira|tirar|deleta|deletar|cancela|cancelar)\s+(?:o |a |os |as |meu |minha |nosso |nossa )*(contas?|limites?|sonhos?|metas?|combinados?)(?: fixas?)?(?: d[aeo]s?| para| pra)?\s*(.*)$/);
    if (x && !/\d/.test(t)) { const nome = x[2].trim(); if (/^conta/.test(x[1])) { const k = acharNome(nome, ctx.contas || []); if (k) return ok({ tipo: 'encerrar_conta', conta_id: k.id }); } else if (/^limite/.test(x[1])) { const c = categoriaPorNome(nome, ctx); if (c) return ok({ tipo: 'tirar_limite', categoria: c }); } else if (/^(sonho|meta)/.test(x[1])) { const g = acharNome(nome, ctx.metas || []) || ((ctx.metas || []).length === 1 && !nome ? ctx.metas[0] : null); if (g) return ok({ tipo: 'apagar_sonho', meta_id: g.id }); } else return ok({ tipo: 'apagar_combinado' }); } }
  if (/^(apaga|apagar|apaga isso|apaga o ultimo|apagar o ultimo|exclui|excluir|remove|cancela o ultimo|apaga esse)$/.test(so) && (ctx.recentes || []).length) return ok({ tipo: 'ajustar', op: 'apagar' });
  if (/^(desfazer|desfaz|volta|voltar|volta atras|apaga|apagar|apaga isso|apaga o ultimo|apagar o ultimo|exclui|excluir|remove|cancela o ultimo|apaga esse)$/.test(so)) return ok({ tipo: 'desfazer' });
  if ((m = original.match(/^\s*(?:manda(?:r)? |envia(?:r)? |deixa(?:r)? )?(?:um )?(?:recado|recadinho|bilhete)(?: (?:para|pra|pro)(?: (?:o|a|meu|minha))?(?: [a-zà-ú]+))?\s*[:,-]\s*(.{2,500})$/i))) return ok({ tipo: 'recado', texto: m[1].trim() });
  if (/^(?:manda(?:r)? |envia(?:r)? |deixa(?:r)? )?(?:um )?(?:recado|recadinho)(?: (?:para|pra|pro)(?: (?:o|a|meu|minha))?(?: [a-z]+)?)?$/.test(so)) return ok({ tipo: 'recado', texto: '' });
  if (/^(cartas?|(sortear?|tira|tirar|vira|virar|puxa|puxar|manda|quero|outra|nova|mais uma) (uma |outra |a )?(carta|pergunta)|carta (para|pra) conversar)$/.test(so)) return ok({ tipo: 'carta' });
  if (/^(encontro( do mes| mensal)?|nosso (encontro|momento)( do mes)?|(fazer|vamos fazer|comecar) (o |nosso )?encontro( do mes)?|conversa do mes)$/.test(so)) return ok({ tipo: 'encontro' });
  if (/^((quero )?ver )?(os )?(proximos meses|meses seguintes|projec(ao|oes)|previsao|futuro)( do mes| de voces| nossos?| financeir[ao])?$|^como (vao ficar|ficam|vai ser|serao) (os )?(proximos meses|meses seguintes)$/.test(so)) return ok({ tipo: 'projecao' });
  if (/^((a )?(nossa |minha )?reserva( de (emergencia|seguranca)| do casal)?|quanto (devemos|precisamos|preciso|devo) (ter |guardar )?(de|na|para a|pra) reserva( de (emergencia|seguranca))?|(quanto|quantos meses) (temos|tem|dura) (de |a |na )?(nossa )?reserva)$/.test(so)) return ok({ tipo: 'reserva' });
  if (/^(como (podemos |devemos |vamos )?(dividir|dividimos)( as| os| nossas| nossos)?( contas| despesas| gastos)?( do mes| da casa)?|divisao( das contas| das despesas| do mes)?|quanto cada um (paga|deve pagar|poe))$/.test(so)) return ok({ tipo: 'divisao' });
  if ((m = t.match(/^(?:novo |cadastra(?:r)? (?:o )?|adiciona(?:r)? (?:o )?|criar? )?cartao (?:de credito )?(?:do |da |o |a )?(.+?)[,\s]+fecha(?:mento)?(?: no| em)?(?: dia)? (\d{1,2})[,\s]+(?:e )?vence(?:mento)?(?: no| em)?(?: dia)? (\d{1,2})(?:[,\s]+(?:e |com )?limite(?: de)? (.+))?$/))) { const n = m[1].replace(/[^a-z0-9ç\s]/g, ' ').trim(); const lim = m[4] ? lerNumero((m[4].match(new RegExp(NUM)) || [''])[0], moeda) : null; return ok({ tipo: 'criar_cartao', nome: capital(recuperarAcentos(n, original)), fecha: +m[2], vence: +m[3], limite: lim ? (/\bmil\b/.test(m[4]) && lim < 100000 ? lim * 1000 : lim) : null }); }
  if (/^((as |a |nossas |minhas |minha |nossa |ver (as |a )?)?faturas?( em aberto)?|(os |nossos |meus |ver (os )?)?cartoes)$/.test(so)) return ok({ tipo: 'faturas', nome: '' });
  if ((m = so.match(/^(?:quanto (?:esta|ta|deu|e|vai dar) (?:a )?|(?:a |ver a |qual a )?)fatura (?:do |da |de )?(?:cartao )?(?:do |da )?(.+)$/)) && (ctx.cartoes || []).length && !/\d/.test(m[1])) return ok({ tipo: 'faturas', nome: m[1] });
  if ((ctx.cartoes || []).length && (m = t.match(/^(?:ja )?(?:paguei|pagamos|quitei|quitamos|paga)\s+(?:a |minha |nossa )?fatura\b\s*(.*)$/))) { const n = m[1].match(new RegExp(NUM)); return ok({ tipo: 'pagar_fatura', nome: m[1].replace(new RegExp(NUM), ' ').replace(/\b(de|do|da|no|na|o|a|cartao|valor|reais|foi|deu|hoje)\b|[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(), valor: n ? lerNumero(n[0], moeda) : null }); }
  if (/^(entradas|minhas entradas|nossas entradas|rendas|minhas rendas|nossas rendas|renda|o que entra|quanto entra( no mes| neste mes| por mes)?)$/.test(so) || /\b(de onde (vem|vieram|veio|saiu)|por ?que|pq)\b.*\b(entra|entradas?|rendas?|receitas?|salarios?)\b/.test(so)) return ok({ tipo: 'consulta', assunto: 'entradas' });
  if (/^(editar|edita|edite|quero editar|como edito|editar (um |o |a )?(gasto|lancamento|conta|valor|anotacao|ultimo))$/.test(so)) return ok({ tipo: 'editar' });
  if ((m = t.match(/^(?:quero )?(?:editar|edita|edite)\s+(?:o |a )?([^\d]+)$/))) return ok({ tipo: 'editar', nome: m[1].trim() });
  if (/^(nada|nada hoje|hoje nada|hoje nao|nada mais|mais nada|so isso|so isso mesmo|e so isso|foi so isso|era so isso|(nao )?faltou nada|nao faltou( nenhum| nada)?|(hoje )?(eu )?nao (gastei|gastamos|teve|tive)( nada| gastos?| nenhum gasto)?( hoje)?|(hoje )?sem gastos?( hoje)?|dia sem gastos?)$/.test(so)) return ok({ tipo: 'dia_ok' });
  if (/^(parar?|pare|sair|stop|parar? tudo|(pode )?parar?( de)? (me )?(mandar|enviar|escrever)( mensagens?| avisos?| isso)?|(parar?|pare|cancela|cancelar|desliga|desligar|tira|tirar|sem|nao quero( mais)?( receber)?)( com)?( os| as| de receber| receber)? (avisos?|notificac(ao|oes)|mensagens?|mensagem)( automatic[oa]s)?|nao quero mais receber( nada)?|nao me mand[ae] mais( nada| mensagens?| mensagem)?)$/.test(so)) return ok({ tipo: 'avisos', opcao: 3 });
  { const quem = '(?:(?:o|a) )?(?:que )?(?:ele|ela|(?:o |a |do |da |de |meu |minha )*(?:outr[oa]|par|esposa|mulher|marido|esposo|conjuge|[a-z]{3,}))(?: (?:anota|anotar|lanca|lancar|gasta|gastar|registra|registrar|anotou|gastou|recebe|receber))';
    if (/^((parar?|pare|desliga|desligar|cancela|cancelar|sem|nao quero( mais)?( receber)?)( as| os)? novidades?)$/.test(so) || new RegExp(`^(?:nao (?:me )?(?:avis\\w+|cont\\w+|notific\\w+)|parar? de (?:me )?avisar)(?: mais)?(?: quando| do que| o que) ${quem}$`).test(so)) return ok({ tipo: 'novidades', opcao: 0 });
    if (/^((so )?(as )?novidades? (so )?(uma|1) vez (por|ao) dia|novidades? (so )?(a noite|no fim do dia))$/.test(so)) return ok({ tipo: 'novidades', opcao: 2 });
    if (/^((voltar?|liga|ligar|ativa|ativar|quero)( com)?( as)? novidades?|novidades?( na hora)?)$/.test(so) || new RegExp(`^(?:me )?(?:avis\\w+|cont\\w+|notific\\w+)(?: sempre)?(?: quando| do que| o que) ${quem}$`).test(so)) return ok({ tipo: 'novidades', opcao: 1 }); }
  if (/^((so |apenas |somente )?(uma|1) vez (por|na) semana|(lembretes?|avisos?) (so )?(uma vez por semana|semana(l|is)|1 vez por semana)|(me )?(lembr\w+|avis\w+|escrev\w+) (so )?(uma|1) vez por semana)$/.test(so)) return ok({ tipo: 'avisos', opcao: 2 });
  if (/^((voltar?|liga|ligar|ativa|ativar|quero|retomar?)( com| a receber| receber)?( os| as)? (avisos?|notificac(ao|oes)|mensagens)( todo dia)?|voltar todo dia)$/.test(so)) return ok({ tipo: 'avisos', opcao: 1 });
  if (/^(parar?|desliga|desligar|cancela|cancelar|sem|tira|tirar|nao quero( mais)?)( o| os| com os| com o)? lembretes?( diarios?| da noite| de todo dia)?$/.test(so)) return ok({ tipo: 'lembrete_diario', ligar: false });
  if (/^(ligar?|liga|ativar?|quero|voltar?)( o| os| com os| com o)? lembretes?( diarios?| da noite| de todo dia)?$/.test(so)) return ok({ tipo: 'lembrete_diario', ligar: true });
  if (/\b(lembr\w+|avis\w+|notifica\w*)\b/.test(t) && /\b(todo dia|todos os dias|diari\w+|toda noite)\b/.test(t)) { const hr = lerHora(t.replace(/\bdiario (?=\d)/, 'diario as ')); const resto = (hr ? t.replace(hr[1], ' ') : t).replace(/\b(lembr\w+|avis\w+|notifica\w*|todo dia|todos os dias|diari\w+|toda noite|me|mim|manda|quero|um|uma|o|a|de|da|do|que|pra|para|eu|as|os|muda|mudar|coloca|marca|noite|manha|tarde|gastos?|anot\w+|lanc\w+|registr\w+|no|na|em|e|meus|minhas|despesas|contas)\b/g, ' ').replace(/[^a-z]/g, ''); if (!resto) return ok({ tipo: 'lembrete_diario', ligar: true, hora: hr ? +hr[0].slice(0, 2) : null }); if (/^(me )?(lembr|avis)/.test(t)) return ok({ tipo: 'conversar', resposta: 'Todo dia, eu só lembro de anotar os gastos. Para outra coisa, me diga uma data: _me lembra de pagar o IPTU dia 20 às 9h_.' }); }
  { const pp = require('./duvidas').pedePainel(original); if (pp) return ok({ tipo: 'painel', passo: pp.passo }); }
  if (/^(planilha|minha planilha|nossa planilha|a planilha|excel|(me )?(manda|envia|quero|baixar|gerar|ver) (a |minha |nossa |o )?(planilha|excel)( atualizada)?|planilha atualizada|exportar)$/.test(so)) return ok({ tipo: 'planilha' });
  if (/^((me )?(da|de|quero|preciso de) (um |uns )?(conselhos?|feedback)|conselhos?|conselho da semana|feedback|feedback da semana|como (fomos|foi|estamos indo)( n?a?esta| na| a)? semana|como foi (a |nossa |a nossa )?semana|relatorio da semana)$/.test(so)) return ok({ tipo: 'conselho' });
  if (/^((nos )?topo|topamos|aceito|aceitamos|bora|combinado|fechado|vamos nessa|topo sim)$/.test(so)) return ok({ tipo: 'topo' });
  if (/^(tenho interesse|temos interesse|tenho interesse sim|sim,? tenho interesse|me interessa|quero saber mais|tenho sim interesse|interesse)$/.test(so)) return ok({ tipo: 'interesse' });
  if (/^(sem convites?|nao tenho interesse|sem interesse|nao me ofereca mais|nao quero (receber )?convites?|parar convites?)$/.test(so)) return ok({ tipo: 'sem_convites' });
  if (/^(convidar|convite|convida|(convidar|convida|adicionar|adiciona|cadastrar|cadastra|incluir|inclui|chamar|chama) (o |a )?(meu |minha )?(esposa|mulher|marido|esposo|namorad[oa]|noiv[oa]|filh[oa]|mae|pai|irma|irmao|par|parceir[oa]|companheir[oa]|conjuge)( .*)?|(quero )?(convidar|adicionar|cadastrar|incluir) (alguem|outra pessoa|mais alguem|uma pessoa)|link do convite)$/.test(so)) return ok({ tipo: 'convidar' });
  if (/^(dica|dicas|sugestao|sugestoes|onde posso economizar|como economizar|onde economizar|onde cortar|me da uma dica)$/.test(so)) return ok({ tipo: 'consulta', assunto: 'dicas' });
  { const g = require('./agenda').ler(t, original, ctx); if (g) return ok(g); }
  // método Riqueza a Dois
  if (/^(conversa|conversa do casal|pauta|(comecar |iniciar |fazer )?(a )?(nossa )?reuniao( do casal| semanal)?|hora da conversa|papo de grana|vamos comecar a reuniao)$/.test(so)) return ok({ tipo: 'reuniao' });
  if ((m = t.match(/^(?:mudar |marcar |marca )?(?:a )?(?:nossa )?(?:reuniao|papo de grana)(?: do casal| semanal)?(?: para| pra| vai ser| sera| e| fica| todo| toda| na| no| de)*\s+(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira| feira)?(.*)$/))) { const h = lerHora(m[2]); return ok({ tipo: 'marcar_reuniao', dia: D.DIAS.map(semAcento).indexOf(m[1]), hora: h ? +h[0].slice(0, 2) : null }); }
  if ((m = t.match(/^(?:minha |nossa |a )?(?:nota(?: de paz| da paz)?|paz)(?: (?:hoje|da semana|desta semana|e|foi|de|=|:))*\s*:?\s*(10|\d)(?:[.,]\d)?(?:\s*\/\s*10)?$/))) return ok({ tipo: 'nota_paz', valor: +m[1] });
  if (/^(pausa|pausa na conversa)$/.test(so)) return ok({ tipo: 'pausa' });
  if (/^(pergunta|pergunta da semana|perguntas)$/.test(so)) return ok({ tipo: 'pergunta' });
  if (/^(nosso ano|resumo do ano|relatorio do ano|ano)$/.test(so)) return ok({ tipo: 'nosso_ano' });
  if (/^((comecar |iniciar |quero |fazer )?(o |os )?(desafio( dos| de)? )?(7|sete) dias|principios( biblicos)?|jornada)$/.test(so)) return ok({ tipo: 'jornada' });
  if (/^(feito|terminei|concluido|fiz a atividade)$/.test(so)) return ok({ tipo: 'feito' });
  if (/^(acordos|combinados|nossos (acordos|combinados)|combinados do casal|manual|manual do casal)$/.test(so)) return ok({ tipo: 'acordos' });
  if (/^(primicia|primicias|(qual|quanto) (e |da |fica )?(a |o )?(minha |nossa )?primicia.*)$/.test(so)) return ok({ tipo: 'primicia' });
  if ((m = t.match(/^(?:nosso |meu |o )?dizimo (?:e |de |sera |vai ser |= ?)*(\d{1,2})\s*(?:%|por cento)$/))) return ok({ tipo: 'dizimo', pct: +m[1] });
  if (/^(dizimo|(qual|quanto) (e |de |falta |da )?(o |do )?(nosso |meu )?dizimo.*)$/.test(so)) return ok({ tipo: 'dizimo' });
  if ((m = t.match(new RegExp(`^(?:limite|teto)(?: da| de| desta| por| para a)? semana(?: e| de| :)?\\s*(${NUM})?`)))) return ok({ tipo: 'limite_semana', valor: m[1] ? lerNumero(m[1].replace(/r\$|us\$|\$/g, ''), moeda) : null });
  if ((m = t.match(/^(?:o )?(?:projeto|sonho|foco)(?: da| de| desta) semana(?: e| sera| vai ser| :)? ?:?\s*(.+)$/))) return ok({ tipo: 'projeto_semana', nome: m[1] });
  if (/^(limite semanal|(quanto|ainda) .*(gastar|gastamos|sobra).* semana)\??$/.test(so) && !/\d/.test(so) && !/ganstamos com|gastamos com/.test(so)) return ok({ tipo: 'limite_semana', valor: null });
  { const s = !/\d/.test(t) && (PERIGO.test(t) ? { perigo: true } : SITUACOES.find((x) => x.re.test(t)) || (BRIGA.test(t) ? { geral: true } : null)); if (s) return { acoes: [{ tipo: 'situacao', chave: s.chave || null, perigo: !!s.perigo }], certeza: s.perigo ? 'alta' : 'baixa', aproveitavel: true }; }
  if (/^(combinamos|combinado|nosso combinado|ficou combinado|fica combinado)( que|:)?\s+.{4,}/.test(t)) return ok({ tipo: 'combinado', texto: capital(original.replace(/^.*?(combinamos|combinado)\s*(que|:)?\s*:?\s*/i, '')) });

  { const per0 = periodo(t, hoje); const disse = !per0.mes || /\b(este|esse|deste|desse|neste|nesse|do) mes\b|\bmes atual\b/.test(t); const quem = pessoaDita(t, ctx); const semNum = !/\d/.test(t.replace(/\b20\d\d\b/g, ''));
    // relatório em PDF
    if (/\bpdf\b|\brelatorio (detalhado|completo)\b/.test(t) && semNum && !/\b(posso|consegue|aceita|le|ler|leia|fatura|extrato|boleto|comprovante|nota|cupom)\b/.test(t)) return ok({ tipo: 'relatorio_pdf', periodo: disse ? per0 : null, quem });
    // continuação da pergunta anterior: "e da minha esposa?", "e em novembro?", "lista tudo"
    if (semNum && !/\b(gast\w+|despesas?|pag\w+|contas?)\b/.test(t) && (/^e /.test(t) || /\?$/.test(original)) || semNum && /^e (?!hoje$)/.test(t)) { const sp = soPessoa(t, ctx); if (sp) return ok({ tipo: 'consulta', assunto: 'seguir', quem: sp }); }
    if (ctx.ultima && semNum && /^e (hoje|ontem|(n?est[ae] |n?ess[ae] |na |a )?semana( passada)?|(n?o |em )?mes passado|(em |de |no mes de )?(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)( de 20\d\d)?)$/.test(so)) return ok({ tipo: 'consulta', assunto: 'seguir', periodo: per0 });
    if (ctx.ultima && /^(me )?((pode )?(lista|listar|liste|mostra|mostrar|mostre|manda|ver|veja|quero ver|detalha|detalhar|detalhe|abre)( me)?( (tudo|todos|todas|eles|elas|isso|esses?|essas?|os (gastos|itens)|um por um|completo|completa|a lista( completa)?|o resto|mais|mais detalhes))*|lista completa|(quero )?(mais )?detalhes|(e )?(o|os) (resto|outros|demais)|e o resto|quais (sao|foram)( eles| elas| esses| esses gastos| os gastos)?|um por um|tudo detalhado|ver mais)$/.test(so) && !/^(mostra|ver|manda|quero ver) me?$/.test(so)) return ok({ tipo: 'consulta', assunto: 'seguir', lista: true });
    // abrir uma categoria: "detalhe o que é esse outros", "o que tem em lazer"
    if (semNum && t.split(' ').length <= 12 && /\b(detalh\w+|especific\w+|discrimin\w+|list[ae]\w*|mostr[ae]\w*|abr[ae]|explic\w+|quais|o que (e|foi|foram|sao|tem|teve|entra|entrou|esta))\b/.test(t) && !/\b(contas|metas|sonhos?|limites?|parcelas|faturas?|cartao|cartoes|entradas|rendas?|agenda|compromissos?)\b/.test(t)) { const c = /\boutr[oa]s\b/.test(t) ? { chave: 'outros' } : /\bparticular(es)?\b/.test(t) ? { chave: 'particular' } : categoriaPorNome(t, ctx); if (c && !/^o que (e|sao) (?!ess[ea]s?|est[ea]s?|o |a |os |as )/.test(t)) return ok({ tipo: 'consulta', assunto: 'categoria', categoria: c, periodo: disse ? per0 : null, quem, lista: true, segue: !disse }); } 
    // "aldemir é mercado": tira de Outros e aprende
    if (semNum && (ctx.outros || []).length && (m = t.match(/^(?:(?:passa|passe|muda|mude|coloca|coloque|poe|bota|troca) )?(?:o |a |os |as )?(.{3,40}?)(?:,)? (?:e|eh|sao|foi|era|vai (?:para|em)|fica em|entra em|para|pra|em|como) (?:a categoria |categoria )?(?:o |a )?([a-z ]{3,30})$/))) { const c = CATEGORIAS.filter((k) => k.tipo === 'despesa' && k.chave !== 'outros').find((k) => [semAcento(k.nome), k.chave.replace('_', ' '), semAcento(k.nome).split(' ')[0]].includes(m[2].trim())) || (ctx.proprias || []).filter((k) => k.tipo === 'despesa' && k.chave !== 'outros').map((k) => ({ ...k, nome: k.nome })).find((k) => semAcento(k.nome) === m[2].trim()); const alvo = c && ctx.outros.find((n) => { const x = semAcento(n); return x === m[1].trim() || m[1].trim().length >= 4 && temTermo(x, m[1].trim()); }); if (alvo) return ok({ tipo: 'reclassificar', termo: m[1].trim(), categoria: c.id ? { id: c.id } : { chave: c.chave } }); } }

  // lembrete
  if ((m = t.match(/^(?:me )?(?:lembra|lembre|lembrar|lembrete|avisa|avise)(?:-me|r)?\b(?: me)?(?: de| que| para| pra|:)?\s*(.+)/))) {
    let resto = m[1]; const hr = lerHora(resto); if (hr) resto = resto.replace(hr[1], ' ');
    const dt = lerData(resto, hoje); let data = null;
    if (dt) { data = dt[0]; resto = resto.replace(dt[1], ' '); if (dt[2] === 'semana') data = D.somarDias(data, 7); else if (dt[2] === true && data < hoje) data = D.somarMesesData(data, 1); }
    const txt = recuperarAcentos(resto.replace(/\b(da manha|da tarde|da noite)\b/g, '').replace(/\s+/g, ' ').trim().replace(/^(de|que|para|pra)\s+/, '').replace(/\s+(as|a|no|na|em|de|ate)$/, ''), original);
    if (data && txt && data >= hoje) return ok({ tipo: 'lembrete', texto: txt, data, hora: hr ? hr[0] : '09:00' });
    return { acoes: [], certeza: null };
  }
  // mudar o valor de um sonho que já existe
  if ((ctx.metas || []).length && !/\b(guardei|guardamos|separei|gastei|paguei|comprei|custou|recebi)\b/.test(t)) {
    const x = acharNome(t, ctx.metas) || (/\b(sonho|meta)\b/.test(t) && ctx.metas.length === 1 ? ctx.metas[0] : null);
    if (x && !(ctx.recentes || []).some((r) => temTermo(t, semAcento(r.descricao)) && r.minutos <= 60) && (/\b(custa|vai custar|custam|vai dar|fica em|sai por|agora e|na verdade|nao (e|sao)|valor (certo|correto)?|errad\w+|corrig\w+|corrij\w+|muda\w*|altera\w*|troca\w*|atualiza\w*|ajusta\w*)\b/.test(t) || /^(o |a )?(sonho|meta)\b.*\b(e|sao|de)\b/.test(t))) {
      const ns = numerosDoSonho(t.replace(/\b(e )?nao (?:e |sao |de )?(?:r\$ ?)?\d[\d.,]*(?: ?mil| ?k)?\b/, ' '), moeda); const v = ns[ns.length - 1]; const prazo = prazoDoSonho(t, hoje); if (v || prazo) return ok({ tipo: 'editar_meta', meta_id: x.id, valor: v || null, prazo: prazo ? prazo.data : null });
    }
  }
  // fala de algo já anotado: corrigir, somar, tirar, trocar, apagar
  if ((m = t.match(new RegExp(`^(?:entrou|entraram|teve|tinha|foi|foram|deu|veio|passou|gastei|paguei|era|eram)\\s+(?:mais )?(${NUM})${SUFIXO} a mais(?: (?:no|na|nesse|nessa|em|do|da) ?(.*))?$`)))) { const rs = ctx.recentes || []; const x = m[2] && acharNome(m[2], rs.map((r) => ({ id: r.id, nome: r.descricao }))); if (rs.length && (!m[2] || x)) return ok({ tipo: 'ajustar', op: 'somar', valor: lerNumero(m[1].replace(/r\$|us\$|\$/g, ''), moeda), ...(x ? { nome: semAcento(x.nome) } : {}) }); }
  if (/\d.*\s(na verdade|na real|alias)$/.test(t) && (ctx.recentes || []).length) { const r = interpretar(original.replace(/,?\s+(na verdade|na real|ali[áa]s)[.!]?$/i, '').replace(/^/, 'na verdade '), ctx); if (r.acoes[0] && ['ajustar', 'corrigir'].includes(r.acoes[0].tipo)) return r; }
  { const aj = lerAjuste(original, ctx, { lerData, categoriaPorNome, FORMAS }); if (aj && aj.tipo === 'relancar') return interpretar(aj.texto, ctx); if (aj) for (const k of ['novoNome', ...(aj.op === 'nome' ? ['novo'] : [])]) if (typeof aj[k] === 'string') aj[k] = recuperarAcentos(aj[k], original); if (aj && (aj.tipo !== 'ajustar' || (ctx.recentes || []).length || ['somar', 'subtrair', 'apagar', 'repetido', 'apagar_tudo', 'trocar'].includes(aj.op))) return ok(aj); }
  // conta fixa que mudou ou acabou
  { const k = acharNome(t, ctx.contas || []); let x;
    if (k && (x = t.match(new RegExp(`\\b(?:aumentou|subiu|baixou|diminuiu|mudou|passou|agora e|agora esta|agora vai ser|foi reajustad[oa]|reajustou|vai ser)\\b(?: para| pra| de| em| e| por)*\\s+(${NUM})${SUFIXO}(?: por mes)?$`))) && k.frequencia !== 'unica') return ok({ tipo: 'atualizar_conta', conta_id: k.id, valor: lerNumero(x[1].replace(/r\$|us\$|\$/g, ''), moeda) });
    if (k && k.frequencia !== 'unica' && (x = t.match(new RegExp(`^(?:o |a |meu |minha |nosso |nossa )?(?:valor d[oa] )?(.+?) (?:e|sao|e de) (${NUM})${SUFIXO}(?: por mes)?$`))) && acharNome(x[1], [k]) && x[1].split(' ').length <= 3) return ok({ tipo: 'atualizar_conta', conta_id: k.id, valor: lerNumero(x[2].replace(/r\$|us\$|\$/g, ''), moeda) });
    if (k && (x = t.match(/\b(?:agora vence|passou a vencer|mudou|agora e|vence agora|passou)\b(?: para| pra| no| o)*\s+(?:todo )?dia (\d{1,2})$/)) && +x[1] >= 1 && +x[1] <= 31 && k.frequencia !== 'unica') return ok({ tipo: 'atualizar_conta', conta_id: k.id, dia: +x[1] });
    if (k && /^(cancelei|cancelamos|encerrei|encerramos|nao (tenho|temos|pago|pagamos) mais|acabou|terminei de pagar|quitei de vez|sai d[aoe])\b/.test(t) && !/\d/.test(t)) return ok({ tipo: 'encerrar_conta', conta_id: k.id }); }
  // mudou de lugar, não é gasto
  if ((m = t.match(new RegExp(`^(?:transferi|transferimos|passei|mandei|coloquei|botei|apliquei|investi|depositei|guardei|separei)\\s+(${NUM})${SUFIXO}\\b.*\\b(poupanca|cofrinho|caixinha|reserva|investimento|investimentos|cdb|tesouro)\\b`)))) { const x = acharNome(t, ctx.metas); return ok({ tipo: 'guardar', valor: lerNumero(m[1].replace(/r\$|us\$|\$/g, ''), moeda), meta_id: x ? x.id : null }); }
  if ((m = t.match(new RegExp(`^(?:saquei|sacamos|fiz um saque de|tirei|retirei|transferi|passei)\\s+(${NUM})${SUFIXO}(.*)$`))) && (/^(saquei|sacamos|fiz um saque)/.test(t) || /\b(caixa|banco|24 horas|lotérica|loterica|(minha|nossa) (outra )?conta|outra conta|de uma conta)\b/.test(m[2])) && !/\b(paguei|pra pagar|para pagar)\b/.test(t)) return ok({ tipo: 'saque', valor: lerNumero(m[1].replace(/r\$|us\$|\$/g, ''), moeda) });
  // correções do último lançamento
  if ((m = t.match(new RegExp(`^(?:na verdade |nao[, ]+|opa[, ]+|corrige[, ]+|corrigir[, ]+|errei[, ]+)?(?:era|foi|foram|sao|e|para|o valor e|o valor era|o certo e)\\s*(${NUM})${SUFIXO}$`)))) { const v = lerNumero(m[1], moeda); if (v) return ok({ tipo: 'corrigir', valor: v }); }
  if (/^(foi |e |era |marca como |esse e |esse foi )?(um )?(gasto )?(particular|pessoal|so meu|so minha)$/.test(so)) return ok({ tipo: 'corrigir', particular: true });
  if (/^(foi |e |era |marca como )?(um )?(gasto )?(do casal|da casa|nosso)$/.test(so)) return ok({ tipo: 'corrigir', particular: false });
  if ((m = t.match(/^(?:muda|mudar|troca|trocar|coloca|poe|categoria|passa)(?: a categoria)?(?: isso)?(?: para| pra| em| e|:)?\s+(.+)$/))) { const c = categoriaPorNome(m[1], ctx); if (c) return ok({ tipo: 'corrigir', categoria: c }); }
  // limite
  if ((m = t.match(new RegExp(`^(?:limite|teto|orcamento|quero gastar no maximo|quero gastar ate|define limite|colocar limite|gastar no maximo|no maximo)\\b(.*)$`)))) {
    const n = m[1].match(new RegExp(NUM)); const c = categoriaPorNome(m[1], ctx);
    if (n && c) return ok({ tipo: 'limite', categoria: c, valor: lerNumero(n[0], moeda) });
    if (!n) return ok({ tipo: 'consulta', assunto: 'limites' });
  }
  // quanto tem guardado ou investido: é saldo, não é renda
  if (/^(patrimonio|meu patrimonio|nosso patrimonio|saldos?|meus saldos|nossos saldos|investimentos|meus investimentos|nossos investimentos|o que (nos |a gente )?(temos|tem)|quanto (eu |nos |a gente )?(temos|tenho|tem) (guardado|investido|no banco|na conta|em conta|aplicado|no total|ao todo)( .*)?)$/.test(so)) return ok({ tipo: 'consulta', assunto: 'saldos' });
  { const nx = t.match(new RegExp(NUM, 'g')) || []; const guardei = '(investid[oa]s?|aplicad[oa]s?|guardad[oa]s?|parad[oa]s?|na conta|em conta|no banco|na poupanca|n[oa] cdb|em cdb|no tesouro|na caixinha|em investimentos?|em acoes|na corretora)'; let s;
    if (nx.length === 1 && !acharNome(t, ctx.metas) && ((s = t.match(new RegExp(`^(?:eu |hoje |ja |nos |a gente )*(?:tenho|temos|tem|estou com|to com|estamos com)\\s+(?:uns |cerca de |hoje )*(${NUM})${SUFIXO}\\s+${guardei}\\b\\s*(.*)$`))) || (s = t.match(new RegExp(`^(?:o |meu |nosso )*(saldo|investimentos?)\\s+(?:d[aoe]|n[ao]|em)?\\s*([a-z][a-z\\s]*?)?\\s*(?:e |eh |esta |esta em |ta |ta em |de |agora e |agora |em |:|= )*(${NUM})${SUFIXO}$`))))) {
      const saldo = /^(saldo|investimento)/.test(s[1]); const v = lerNumero(String(saldo ? s[3] : s[1]).replace(/r\$|us\$|\$/g, ''), moeda); const onde = String((saldo ? s[2] : s[3]) || '').replace(/^(n[ao]|d[aoe]|em|pel[ao])\s+/, '').replace(/^banco (?!do |da )/, '').replace(/\s+(e|esta|ta|agora)$/, '').replace(/[^a-z0-9\s]/g, '').trim(); const inv = saldo ? /^inv/.test(s[1]) : !/conta|banco/.test(s[2]); const tipo = !saldo && /poupanca|cdb|tesouro|caixinha|acoes/.test(s[2]) ? capital(recuperarAcentos(s[2].replace(/^(na|no|em) /, ''), original)) : inv ? 'Investimentos' : 'Conta';
      if (v) return ok({ tipo: 'saldo', nome: `${tipo}${onde ? ` ${onde.split(' ').slice(0, 3).map((p) => capital(recuperarAcentos(p, original))).join(' ')}` : ''}`, valor: v });
    } }
  if (/\b(quanto|total|gastos?|compras?)\b.*\b(dolar|dolares|euro|euros)\b/.test(t) && !/\d/.test(t) && !/\b(custa|esta|ta|vale|cotacao)\b/.test(t)) return ok({ tipo: 'consulta', assunto: 'estrangeiro' });
  // guardar em meta
  if ((m = t.match(new RegExp(`^(?:guardei|guardamos|guardar|guarda|poupei|juntei|juntamos|depositei|separei|separamos|coloquei|investi)\\s*(${NUM})${SUFIXO}(.*)$`)))) {
    const v = lerNumero(m[1], moeda); const meta = acharNome(m[2], ctx.metas);
    if (v && (meta || !/^coloquei|^depositei|^investi/.test(t))) return ok({ tipo: 'guardar', valor: v, meta_id: meta ? meta.id : null });
  }
  // "viagem para o Fazzenda Park, 5 mil até outubro": com data à frente e sem verbo no passado, é sonho
  if (/\b(viagem|viajar|ferias|lua de mel|passeio)\b/.test(t) && prazoDoSonho(t, hoje) && numerosDoSonho(t, moeda).length === 1 && !/\b(gastei|gastamos|paguei|pagamos|comprei|compramos|foi|custou|deu|parcel\w+|\d+x|vence|dia \d+|juntar|guardar|economizar|meta|sonho|recebi)\b/.test(t)) { if (/\b(ate|20\d{2})\b/.test(t)) return interpretar(`quero juntar ${original}`, ctx); return ok({ tipo: 'conversar', resposta: 'Isso você *já gastou* ou *quer juntar*?\n\nSe já gastou: _gastei 5000 na viagem_.\nSe é para juntar: _juntar 5000 para a viagem até outubro_.' }); }
  // nova meta
  if ((m = t.match(new RegExp(`^(?:quero juntar|queremos juntar|vamos juntar|juntar|quero economizar|economizar|nova meta|criar meta|meta|quero guardar|queremos guardar|nosso sonho e|meu sonho e|sonho)\\b:?\\s*(.*)$`)))) {
    const px = prazoDoSonho(m[1], hoje); const semPrazo = px ? m[1].replace(px.trecho, ' ') : m[1]; const n = semPrazo.match(new RegExp(`(${NUM})${SUFIXO}`));
    if (n) {
      const v = lerNumero(n[1], moeda); let resto = semPrazo.replace(n[0], ' ').replace(/\b(custos?|valor|preco|total|no|na) de\b/g, ' ').replace(/\b(que )?(custa|vai custar|custam)\b/g, ' '); let prazo = px ? px.data : null; let p;
      if (!prazo && (p = resto.match(/\b(?:ate|para|em|pra)\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?: de (\d{4}))?/))) {
        const i = D.MESES.map(semAcento).indexOf(p[1]) + 1; let a = p[2] ? +p[2] : +hoje.slice(0, 4); if (!p[2] && i <= +hoje.slice(5, 7)) a++;
        prazo = D.diaDoMes(`${a}-${String(i).padStart(2, '0')}`, 31); resto = resto.replace(p[0], ' ');
      } else if (!prazo && (p = resto.match(/\bem (\d{1,2}) (meses|mes|anos|ano)\b/))) { prazo = D.somarMesesData(hoje, +p[1] * (/ano/.test(p[2]) ? 12 : 1)); resto = resto.replace(p[0], ' '); }
      let nome = resto.replace(/[^a-z0-9ç\s]/g, ' ').replace(/\s+/g, ' ').trim(); for (let i = 0; i < 3; i++) nome = nome.replace(/^(de|do|da|para|pra|pro|a|o|um|uma|nossa|nosso|minha|meu|com)\s+/, '').replace(/\s+(de|com|em|ate|para|pra)$/, '');
      if (v) return ok({ tipo: 'criar_meta', nome: capital(recuperarAcentos(nome, original)) || 'Nosso sonho', valor: v, prazo });
    } else if (/^metas?$/.test(so)) return ok({ tipo: 'consulta', assunto: 'metas' });
  }
  // intenção: ainda não gastou, só está pensando
  if (/\b(vou|vamos|quero|queria|queremos|pretendo|penso em|pensando em|to querendo|estou querendo|sera que|posso|podemos|da pra|da para)\s+(a )?(gastar|comprar|pagar por|trocar|fazer uma compra)\b/.test(t) && !A_PAGAR.test(t.replace(/\bpagar por\b/, ''))) {
    const x = lerLancamento(t.replace(/\b(vou|vamos|quero|queria|queremos|pretendo|penso em|pensando em|to querendo|estou querendo|sera que|posso|podemos|da pra|da para|gastar|comprar|trocar)\b/g, ' '), original, hoje, { ...ctx, moeda }, 'despesa');
    if (x) return ok({ tipo: 'simular', valor: x.parcelas > 1 ? Math.ceil(x.valor / x.parcelas) : x.valor, total: x.valor, parcelas: x.parcelas, nome: x.descricao });
  }
  // só o valor ou só o nome: pergunta o que falta
  if ((m = t.match(new RegExp(`^(?:gastei |foi |foram |paguei )?(${NUM})${SUFIXO}$`)))) { const v = lerNumero(m[1].replace(/r\$|us\$|\$/g, ''), moeda); if (v) return ok({ tipo: 'falta_nome', valor: v }); }
  if (!/\d/.test(t) && !/\?$/.test(original) && t.split(' ').length <= 5 && !/^(quanto|quantos|qual|quais|como|onde|quem|o que|resumo|relatorio|extrato|saldo|mostra|ver|meta|metas|limite|limites|contas|parcelas|nao)\b/.test(t)) {
    const c = reconhecer(t, 'despesa', ctx); const conta = acharNome(t, (ctx.contas || []).filter((k) => k.tipo === 'despesa'));
    if (c && !/^((os |as )?(meus|minhas|nossos|nossas) |todos os |todas as )?(gastos|despesas|compras) (d[aeo]s?|com|em|n[ao]s?) /.test(t) && !(conta && /\b(paguei|pagamos|pago|paga|quitei)\b/.test(t)) && !A_PAGAR.test(t)) return ok({ tipo: 'falta_valor', nome: nomeCurto(recuperarAcentos(t, original), c.termo), categoria: c });
  }
  // conferir e comparar meses
  { const ms = [...t.matchAll(/\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b(?: de (20\d\d))?/g)].map((x) => mesDito(x[1], x[2], hoje)); if (/\bmes passado\b/.test(t)) ms.push(D.somarMeses(hoje.slice(0, 7), -1)); if (/\b(este|esse|deste|desse) mes\b|\bmes atual\b|\bagora\b|\bhoje\b/.test(t)) ms.push(hoje.slice(0, 7));
    if (/\b(compar\w+|diferenca|versus|vs|contra|mais do que em|menos do que em|em relacao a)\b/.test(t) && !/\d{3,}/.test(t.replace(/20\d\d/g, '')) && (ms.length || /\bmes(es)?\b/.test(t))) { const u = [...new Set(ms)]; if (!u.length) u.push(D.somarMeses(hoje.slice(0, 7), -1)); if (u.length < 2) u.push(u[0] === hoje.slice(0, 7) ? D.somarMeses(u[0], -1) : hoje.slice(0, 7)); u.sort(); return ok({ tipo: 'consulta', assunto: 'comparar', meses: u.slice(0, 2) }); }
    if (/^(e )?(?:o mes de |como foi |resumo de |relatorio de |ver |mostra |em )?(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?: de 20\d\d)?$/.test(so)) return ok({ tipo: 'consulta', assunto: 'mes', mes: ms[0] }); }
  // aperto e desabafo: a IA conversa; sem IA, mostra por onde começar
  if (/\b(preocupad[ao]|apertad[ao]|endividad[ao]|sufoco|no vermelho|sem dinheiro|gastei demais|gastamos demais|gastei muito|gastamos muito|nao sobra)\b/.test(t) && !/\d|\?$/.test(t)) return { acoes: [{ tipo: 'consulta', assunto: 'dicas' }], certeza: 'baixa', aproveitavel: true };
  // perguntas
  const pergunta = /\?$/.test(original) || /^(e )?(ja |eu |a gente |me )*(quanto|quantos|qual|quais|como|onde|quem|o que|oq|resumo|relatorio|extrato|saldo|mostra|mostre|ver|quero ver|lista|liste|detalh\w+|(os |as )?(meus|minhas|nossos|nossas) (gastos|despesas)|despesas (da|do|dela|dele|de)|gastos (da|do|de|com|em|no|na|dela|dele)|despesas (com|em)|me mostra|estamos|to |estou|da pra|posso|podemos|lista|contas|metas|limites|parcelas|gastos|balanco|fechamento)\b/.test(t);
  if (pergunta) {
    const per = periodo(t, hoje); const quem = pessoaDita(t, ctx); const lista = /\b(quais|list\w+|detalh\w+|mostr\w+|especific\w+|discrimin\w+|gastos|despesas|compras)\b/.test(t) && !/\bquanto\b/.test(t);
    if (/\b(posso gastar|podemos gastar|da pra gastar|da para gastar|ainda tenho|sobra|sobrou|sobrando|saldo|disponivel|resta|falta pra acabar)\b/.test(t) && !/meta/.test(t)) return ok({ tipo: 'consulta', assunto: 'livre' });
    if (/\b(vence|vencem|vencer|a pagar|contas|boletos|conta fixa|contas fixas|falta pagar)\b/.test(t)) return ok({ tipo: 'consulta', assunto: 'contas' });
    if (/\b(meta|metas|sonho|sonhos|juntamos|guardamos|falta para|falta pra)\b/.test(t)) return ok({ tipo: 'consulta', assunto: 'metas' });
    if (/\b(limite|limites|orcamento|teto)\b/.test(t)) return ok({ tipo: 'consulta', assunto: 'limites' });
    if (/\b(parcelas|parcelado|parcelamentos|parcelada)\b/.test(t)) return ok({ tipo: 'consulta', assunto: 'parcelas' });
    if (/\b(quem gastou|quem pagou|cada um|dividir|divisao|acerto)\b/.test(t) || quem === 'cada' && /\b(gast|despesa)/.test(t)) return ok({ tipo: 'consulta', assunto: 'pessoas', periodo: per });
    const c = /\b(gast|resumo|pag|foi|quanto|relatorio)/.test(t) ? categoriaPorNome(t.replace(/^(quanto|qual|quais)\b/, ''), ctx, true) : null;
    if (c && /\b(gast|quanto|foi|total)/.test(t)) return ok({ tipo: 'consulta', assunto: 'categoria', categoria: c, periodo: per, quem, lista });
    if (/\b(entrou|entraram|recebi|recebemos|recebeu|ganhou|receita|receitas|entradas|ganhei|ganhamos)\b/.test(t) && !/\bgast/.test(t)) return ok({ tipo: 'consulta', assunto: 'entradas', periodo: per, quem });
    if (/^((os |as )?(meus|minhas|nossos|nossas) )?(resumo|relatorio|extrato|balanco|fechamento|gastos|despesas)\b/.test(t) || quem && /\b(gast\w+|despesas?)\b/.test(t) || lista && !/\b(mostr\w+|list\w+)\b/.test(t) && /\b(gastos|despesas)\b/.test(t) || /\b(list\w+|mostr\w+)\b.*\b(gastos|despesas|compras)\b/.test(t) || /\b(quanto (que |foi que |a gente |nos |eu |ja )*(gast|recebe)|^(ja |eu |a gente )*(gastei|gastamos) (muito|demais|quanto)|quanto (que )?(saiu|foi gasto)|como (estamos|estao|vai|esta)|onde (foi|esta indo))/.test(t)) return ok({ tipo: 'consulta', assunto: 'resumo', periodo: per, quem, lista });
    if (/\?$/.test(original)) return { acoes: [], certeza: null };
  }
  // negação: "não paguei a luz", "não gastei nada"
  if (/^(ainda )?(eu |a gente |nos )?(ainda )?nao (gastei|gastamos|paguei|pagamos|comprei|compramos|recebi|recebemos)\b/.test(t) && !/,| mas /.test(t)) return { acoes: [{ tipo: 'nada_feito', texto: t }], certeza: 'alta' };
  // conta fixa nova: "aluguel 1500 todo dia 10"
  if (/\b(todo dia|todos os dias|todo mes|por mes|mensal|conta fixa|vence todo|toda semana|toda (segunda|terca|quarta|quinta|sexta|sabado|domingo)|por semana|semanal)\b/.test(t)) {
    const lista = separar(original).map((x) => lerContaFixa(x, ctx)).filter(Boolean);
    if (lista.length && lista.length === separar(original).length) return ok(...lista);
    return { acoes: lista, certeza: lista.length ? 'baixa' : null };
  }
  // pagou uma conta cadastrada
  if ((m = t.match(/^(?:ja )?(?:paguei|pagamos|foi pag[ao]|pago|quitei|esta paga?|ta pag[ao])\b\s*(.*)$/)) || (m = t.match(/^(.*)\b(?:paga|pago|pagas|quitad[ao])$/))) {
    const conta = acharNome(m[1], (ctx.contas || []).filter((c) => c.tipo === 'despesa'));
    if (conta && !/,|\be\b.*\d.*\d/.test(m[1])) {
      const n = m[1].replace(/\bdia \d+\b/, '').match(new RegExp(`(?:^|\\s)(${NUM})${SUFIXO}(?=$|\\s)`));
      return ok({ tipo: 'pagar_conta', conta_id: conta.id, valor: n ? lerNumero(n[1], moeda) : null });
    }
  }
  // lançamentos e contas em aberto (um ou vários na mesma mensagem)
  if (/\d/.test(t)) {
    const dito = original.replace(new RegExp(`(${NUM})${SUFIXO}\\s*(?:,\\s*n[ãa]o\\s*,|,?\\s*(?:e\\s+)?(?:digo|quer dizer|ali[áa]s|ops|opa|na verdade|era (?:pra|para) ser|n[ãa]o\\s*,?\\s*(?=foi|foram|era|é))[,\\s]*)(?:foi |foram |era |é |s[ãa]o )?(${NUM})`, 'i'), ' $2').replace(new RegExp(`(${NUM})(${SUFIXO}),?\\s+(?:e\\s+)?n[ãa]o\\s+(?:foi |era |é )?(?:${NUM})`, 'i'), '$1$2');
    // "mercado 85 uber 23 farmácia 30": sem vírgula nenhuma
    const grudado = /^(?:[^\d,;]*[a-zà-ú]\s+(?:r\$\s*)?\d[\d.,]*(?:\s*reais)?\s*){2,}$/i.test(dito) ? dito.match(/[^\d,;]*[a-zà-ú]\s+(?:r\$\s*)?\d[\d.,]*(?:\s*reais)?/gi).map((x) => x.trim()) : [];
    const pedacos = grudado.length > 1 && grudado.every((x) => reconhecer(semAcento(x), 'despesa', ctx) && !/\bdia \d+$/i.test(x)) ? grudado : separar(dito); const lidos = []; const abertas = []; let herdado = null; const futuro = (p) => { const s = semAcento(p); const d = lerData(s, hoje); return d && d[0] > hoje && d[2] !== true && !/\d\s*(x|vezes)\b/.test(s); };
    for (const p of pedacos) {
      if (A_PAGAR.test(semAcento(p)) || A_RECEBER.test(semAcento(p)) || futuro(p)) { const k = lerContaAvulsa(p, { ...ctx, moeda }); if (!k) return { acoes: [], certeza: null }; abertas.push(k); continue; }
      const x = lerLancamento(semAcento(p), p, hoje, { ...ctx, moeda }, herdado); if (!x) return { acoes: [], certeza: null }; herdado = x.tipo; lidos.push(x); }
    if (lidos.length > 2) { const i = lidos.findIndex((x) => !x.descricao); if (i >= 0 && lidos[i].valor === lidos.reduce((s, x, k) => s + (k === i ? 0 : x.valor), 0)) lidos.splice(i, 1); } // "gastei 120: 70 no mercado e 50 na farmácia"
    lidos.forEach((x, i) => { if (!x.descricao || (x.descricao === 'Entrada' && lidos.length > 1)) { const y = lidos.slice(i + 1).find((z) => z.descricao && z.descricao !== 'Entrada'); if (y) Object.assign(x, { descricao: y.descricao, categoria: y.categoria, seguro: y.seguro, reconhecido: y.reconhecido }); } });
    if (lidos.length || abertas.length) {
      const alta = lidos.every((x) => x.seguro && x.reconhecido) && abertas.every((k) => k.categoria) && pedacos.every((p) => p.split(' ').length <= 8);
      return { acoes: [...(lidos.length ? [{ tipo: 'lancar', lancamentos: lidos }] : []), ...abertas], certeza: alta ? 'alta' : 'baixa', aproveitavel: lidos.every((x) => x.descricao) && abertas.every((k) => k.nome) };
    }
  }
  return { acoes: [], certeza: null };
}
/* Separa "mercado 50, gasolina 100 e farmácia 30" só quando cada pedaço tem o seu número */
/* Uma coisa por linha: cada linha com número é um item; linha solta se junta à vizinha */
function juntarLinhas(texto) {
  const ls = texto.split(/\n+/).map((l) => l.replace(/^\s*[-•·]\s*/, '').trim()).filter(Boolean); if (ls.filter((l) => /\d/.test(l)).length < 2) return ls.join(' ');
  const r = []; let antes = ''; ls.forEach((l, i) => { if (/\d/.test(l)) { r.push(antes ? `${antes} ${l}` : l); antes = ''; } else if (!r.length || /^(r\$\s*)?[\d.,]+( reais)?$/i.test(ls[i + 1] || '')) antes = `${antes} ${l}`.trim(); else r[r.length - 1] += ` ${l}`; });
  return r.map((l) => l.replace(/[;,.]+$/, '')).join('; ');
}
function separar(texto) {
  let partes = texto.split(/\n+|;|,\s+(?=\D)|,\s+(?=\d[\d.,]*\s+(?:reais\s+)?(?:no|na|de|do|da|em|com|pro|pra)\b)|,(?=\s*[a-zA-ZÀ-ú])/).map((p) => p.trim()).filter(Boolean);
  const comNumero = (p) => /\d/.test(p.replace(/\b\d{1,2}\s*(x|vezes)\b/gi, '').replace(/\bdia \d+\b/gi, ''));
  partes = partes.flatMap((p) => { const s = p.replace(/^e\s+/i, '').split(/\s+e\s+/i); if (s.length < 2) return s; if (s.every(comNumero)) return s; if (!comNumero(s[0])) return [p]; const g = []; let solto = ''; for (const x of s) { const y = solto ? `${solto} e ${x}` : x; if (comNumero(x)) { g.push(y); solto = ''; } else solto = y; } if (solto) g[g.length - 1] += ` e ${solto}`; return g; });
  if (partes.length > 1 && partes.every(comNumero)) return partes;
  return [texto];
}
/* Ainda não foi pago: vira conta em aberto, nunca gasto */
const A_PAGAR = /\b(em aberto|para pagar|pra pagar|a pagar|por pagar|(tenho|temos|tem|preciso|precisamos|falta|faltam|vou|vamos|devo) (que |de )?(pagar|quitar|acertar)|falta(m)? pagar|(faltou|esqueci de|esquecemos de|tem que) pagar|nao paguei|nao foi pag[ao]|ainda nao pag\w+|ta(o)? pendente|pendente|atrasad[ao]s?|vencid[ao]s?|vence(m|u)?|chegou (a conta|o boleto|a fatura|uma conta)|devendo|devo|estou devendo|(tenho|temos) (uma?|a|o) (conta|boleto|fatura|divida)|boleto (de|da|do) .* (dia|ate))\b/;
const A_RECEBER = /\b(vou receber|vamos receber|(tenho|temos|falta) (que |a |pra |para )?receber|a receber|(pra|para) receber|me deve(m)?|me devendo|vai(o)? (me |nos )?pagar|vao (me |nos )?pagar|vai cair|vai entrar)\b/;
function lerContaAvulsa(trecho, ctx) {
  let t = semAcento(trecho); const receber = A_RECEBER.test(t); let data = null; const dt = lerData(t, ctx.hoje);
  if (dt) { data = dt[0]; if (dt[2] === 'semana' && data < ctx.hoje) data = D.somarDias(data, 7); if (dt[2] === true && data < ctx.hoje && !/venceu|vencid|atrasad/.test(t)) data = D.somarMesesData(data, 1); t = t.replace(dt[1], ' '); }
  t = t.replace(/\b(vence|venceu|vencimento|no dia|dia|ate)\b(?!\s*\d)/g, ' ').replace(/\s+/g, ' ').trim();
  const l = lerLancamento(t, trecho, ctx.hoje, ctx, receber ? 'receita' : 'despesa'); if (!l || !l.valor) return null;
  const cat = reconhecer(t, receber ? 'receita' : 'despesa', ctx);
  return { tipo: 'criar_conta', nome: l.descricao || (receber ? 'A receber' : 'Conta'), valor: l.valor, frequencia: 'unica', data, tipo_conta: receber ? 'receita' : 'despesa', categoria: cat };
}
/* De onde vem a renda: "ganho 2000 dia 20 referente a trabalhar com BJJ Charleston como estrategista" → "BJJ Charleston" */
function fonteDaRenda(trecho) {
  const t = semAcento(trecho); if (t.length !== trecho.length || /\bsalario\b/.test(t)) return null;
  const m = t.match(/\b(?:referente a[o]?|trabalh\w+|presto servicos?|prestando servicos?|clientes?|empresa)\b(?:\s+(?:um|uma|trabalh\w+|com|para|pra|pro|na|no|em|a|o|da|do|de|clientes?|empresa|meu|minha))*\s+/)|| t.match(/\bdia \d{1,2},? (?:d[aoe]|n[ao]|pel[ao]) (?!mes\b|cada\b)/); if (!m) return null;
  const ini = m.index + m[0].length; const resto = t.slice(ini); const fim = resto.search(/\s*(?:[,.;(]|\b(?:como|todo|toda|no dia|dia|por mes|por semana|que|onde|recebo|ganho|e)\b|\d)/); const nome = trecho.slice(ini, fim < 0 ? undefined : ini + fim).trim().split(/\s+/).slice(0, 4).join(' ');
  return nome.length > 1 ? capital(nome.slice(0, 40)) : null;
}
/* "até outubro de 2027", "em outubro/2027", "10/2027", "outubro" → último dia do mês */
function prazoDoSonho(t, hoje) {
  const meses = D.MESES.map(semAcento).join('|'); let p = t.match(new RegExp(`\\b(?:(?:ate|para|em|pra|no mes de|por volta de)\\s+)?(${meses})(?:\\s*(?:de |do ano de |/)\\s*(20\\d{2}))?\\b`)); let i; let a;
  if (p) { i = D.MESES.map(semAcento).indexOf(p[1]) + 1; a = p[2] ? +p[2] : null; } else if ((p = t.match(/\b(?:(?:ate|para|em|pra)\s+)?(0?[1-9]|1[0-2])\s?\/\s?(20\d{2})\b/))) { i = +p[1]; a = +p[2]; } else return null;
  if (!a) a = +hoje.slice(0, 4) + (i <= +hoje.slice(5, 7) ? 1 : 0); const data = D.diaDoMes(`${a}-${String(i).padStart(2, '0')}`, 31); return data > hoje ? { data, trecho: p[0] } : null;
}
/* Os valores ditos, sem contar datas */
function numerosDoSonho(t, moeda) { const px = t.replace(/\b(0?[1-9]|1[0-2])\s?\/\s?20\d{2}\b/g, ' ').replace(/\b(de|em|ate|para) 20\d{2}\b/g, ' ').replace(/\bdia \d{1,2}\b/g, ' ').replace(/\b\d{1,3} (meses|mes|anos|ano|semanas|dias|pessoas|vezes)\b/g, ' '); return (px.match(new RegExp(NUM, 'g')) || []).map((n) => lerNumero(n.replace(/r\$|us\$|\$/g, ''), moeda)).filter(Boolean); }
function lerContaFixa(trecho, ctx) {
  let t = semAcento(trecho); let m; let frequencia = 'mensal'; let dia = null;
  if ((m = t.match(/\btoda (segunda|terca|quarta|quinta|sexta|sabado|domingo)(-feira| feira)?\b/))) { frequencia = 'semanal'; dia = D.DIAS.map(semAcento).indexOf(m[1]); t = t.replace(m[0], ' '); }
  else if ((m = t.match(/\b(?:vence |todo |no |do )*(?:todo )?dia (\d{1,2})\b/))) { dia = +m[1]; t = t.replace(m[0], ' '); }
  let semDia = false; if (dia === null && /\b(todo mes|por mes|mensal|conta fixa)\b/.test(t)) { dia = 10; semDia = true; }
  if (dia === null || (frequencia === 'mensal' && (dia < 1 || dia > 31))) return null;
  t = t.replace(/\b(por mes|mensal|todo mes|de todo mes|conta fixa|por semana|semanal|do mes|pago|pagamos|pagando)\b/g, ' ');
  const l = lerLancamento(t.replace(/\s+/g, ' ').trim(), trecho, ctx.hoje, ctx, null);
  if (!l || !l.descricao) return null; const fonte = l.tipo === 'receita' ? fonteDaRenda(trecho) : null; if (fonte) l.descricao = fonte; else if (l.tipo === 'receita' && /\brenda\b/.test(t) && /^(tenho |temos |mais |outra |uma |segunda )*renda$/.test(semAcento(l.descricao))) l.descricao = 'Outra renda';
  return { tipo: 'criar_conta', fonte: !!fonte, nome: l.descricao, valor: l.valor, dia, frequencia, sem_dia: semDia, tipo_conta: l.tipo === 'receita' || (l.categoria && ['salario'].includes(l.categoria.chave)) || /\bsalario\b/.test(t) ? 'receita' : 'despesa', categoria: l.categoria };
}
function categoriaPorNome(txt, ctx) {
  const t = semAcento(txt);
  for (const c of ctx.proprias || []) if (temTermo(t, semAcento(c.nome))) return { id: c.id };
  for (const c of CATEGORIAS) if (temTermo(t, semAcento(c.nome)) || temTermo(t, c.chave.replace('_', ' '))) return { chave: c.chave };
  return reconhecer(t, 'despesa', ctx) || null;
}
module.exports = { numerosDoSonho, FORMAS, A_PAGAR, A_RECEBER, interpretar, separar, acharNome, categoriaPorNome, periodo, lerData };
