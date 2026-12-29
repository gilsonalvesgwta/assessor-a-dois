/* Agenda: cada um tem a sua e há a da família. Nada aqui é dinheiro. */
const { um, todos, rodar, transacao, agoraSql, registrar } = require('./db');
const { semAcento, temTermo } = require('./categorias');
const D = require('./datas'); const dom = require('./dominio');
const maius = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const MES = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro'; const SEM = 'segunda|terca|quarta|quinta|sexta|sabado|domingo';
const COISAS = 'consultas?|dentista|medic[oa]|pediatra|ginecologista|obstetra|oftalmo\\w*|psicolog[oa]|terapia|fisioterapia|exames?|vacinas?|ultrassom|cirurgia|retorno|reuni(?:ao|oes)|entrevista|audiencia|compromissos?|eventos?|tarefas?|festa|festinha|aniversario|casamento|batizado|formatura|confraternizacao|churrasco|almoco|jantar|cafe com|culto|missa|celula|ensaio|treino|jogo|aula|prova|vestibular|apresentacao|palestra|curso|viagem|voo|embarque|passeio|visita|vistoria|mudanca|cabeleireir[oa]|barbeiro|barbearia|manicure|salao|encontro|show|cinema|ligacao|call|buscar|levar|entregar|entrega|passaporte|cartorio|detran|banco|revisao do carro|oficina|veterinari[oa]';
const COISA = new RegExp(`\\b(?:${COISAS})\\b`);
const MANDA = /^(?:por favor |pode |favor |quero |queria |preciso |vamos )*(?:agenda|agendar|agende|marca|marcar|marque|anota|anotar|anote|coloca|colocar|coloque|poe|bota|adiciona|adicionar|adicione|inclui|incluir|cria|criar|crie|registra|registrar|novo|nova|cadastra|cadastrar)\b/;
const FAMILIA = /\b(familia|filh[oa]s?|filhinh[oa]|bebe|nenem|criancas?|pediatra|nos dois|os dois|juntos|casal|a gente|nossa|nosso|nossos|nossas|nos|temos|vamos|iremos|todos|todo mundo|de casa|escola d[ao])\b/;
const MEU = /\b(tenho|preciso|vou|irei|eu|so (?:eu|meu|minha)|pra mim|para mim|comigo|meu|minha)\b/;

/* ---------- datas para a frente ---------- */
function lerDia(t, hoje) {
  let m; if (/\bdepois de amanha\b/.test(t)) return [D.somarDias(hoje, 2), /\bdepois de amanha\b/]; if (/\bamanha\b/.test(t)) return [D.somarDias(hoje, 1), /\bamanha\b(?: (?:cedo|de manha|a tarde|a noite))?/]; if (/\b(hoje|hj)\b/.test(t)) return [hoje, /\b(hoje|hj)\b/];
  if ((m = t.match(/\b(?:daqui a|em) (\d{1,3}) (dias?|semanas?)\b/))) return [D.somarDias(hoje, +m[1] * (/sem/.test(m[2]) ? 7 : 1)), m[0]];
  if ((m = t.match(/\b(?:no dia |dia |em |para |pra )?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)) && +m[1] <= 31 && +m[2] <= 12) { const a = m[3] ? +(m[3].length === 2 ? '20' + m[3] : m[3]) : +hoje.slice(0, 4); let d = `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; if (!D.valida(d)) return null; if (!m[3] && d < hoje) d = `${a + 1}${d.slice(4)}`; return [d, m[0]]; }
  if ((m = t.match(new RegExp(`\\b(?:no |pro |para o |pra o )?dia (\\d{1,2})(?: de (${MES})(?: de (20\\d\\d))?| do mes que vem| do proximo mes)?\\b`))) && +m[1] >= 1 && +m[1] <= 31 || (m = t.match(new RegExp(`\\b(\\d{1,2}) de (${MES})(?: de (20\\d\\d))?\\b`)))) {
    let mes = hoje.slice(0, 7); if (m[2]) { mes = `${m[3] || hoje.slice(0, 4)}-${String(D.MESES.map(semAcento).indexOf(m[2]) + 1).padStart(2, '0')}`; if (!m[3] && D.diaDoMes(mes, +m[1]) < hoje) mes = D.somarMeses(mes, 12); } else if (/que vem|proximo/.test(m[0])) mes = D.somarMeses(mes, 1); else if (D.diaDoMes(mes, +m[1]) < hoje) mes = D.somarMeses(mes, 1); return [D.diaDoMes(mes, +m[1]), m[0]];
  }
  if ((m = t.match(new RegExp(`\\b(?:na |no |nesta |neste |essa |esse |proxima |proximo |pra |para |toda |todo )*(${SEM})(?:-feira| feira)?( da semana que vem| da proxima semana| que vem)?\\b`)))) { const alvo = D.DIAS.map(semAcento).indexOf(m[1]); if (/semana/.test(m[2] || '')) return [D.somarDias(D.somarDias(D.segundaDaSemana(hoje), 7), (alvo + 6) % 7), m[0], /tod[oa]/.test(m[0])]; let n = (alvo - D.diaSemana(hoje) + 7) % 7; if (!n) n = 7; return [D.somarDias(hoje, n), m[0], /\btod[oa]\b/.test(m[0])]; }
  return null;
}
const hh = (h, m) => (h >= 0 && h < 24 && m < 60 ? `${String(h).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}` : null);
/* "às 14h", "14h30", "3 da tarde", "meio-dia", "das 14h às 16h". De 1 a 6 sem dizer "da manhã", é à tarde */
function lerHora(t) {
  let m = t.match(/\b(?:ao |a |as )?meio[- ]dia(?: e (meia|trinta|30))?\b/); if (m) return { hora: m[1] ? '12:30' : '12:00', trechos: [m[0]] };
  const H = '(\\d{1,2})(?:\\s*[:h]\\s*(\\d{2})(?!\\d)|\\s*(?:horas?|hrs?|hs|h)\\b)?(?:\\s*e (meia))?'; const per = '(?:\\s*(?:da|de|a) (manha|tarde|noite|madrugada))?'; const vira = (h, p) => (p === 'tarde' || p === 'noite' ? (h < 12 ? h + 12 : h) : p ? h : h >= 1 && h <= 6 ? h + 12 : h);
  if ((m = t.match(new RegExp(`\\b(?:das|de) ${H} (?:as|ate as|ate|a) ${H}${per}(?![\\d/])`))) && (/[h:]/.test(m[0]) || /^das/.test(m[0]))) { const a = hh(vira(+m[1], m[7]), +(m[2] || (m[3] ? 30 : 0))); let b = hh(vira(+m[4], m[7]), +(m[5] || (m[6] ? 30 : 0))); if (a && b) return { hora: a, fim: b > a ? b : null, trechos: [m[0]] }; }
  m = t.match(new RegExp(`\\b(?:as|a partir das|pelas) ${H}${per}(?![\\d/])`)) || t.match(new RegExp(`\\b(\\d{1,2})(?:\\s*[:h]\\s*(\\d{2})|\\s*(?:horas?|hrs?|hs|h))\\b(?:\\s*e (meia))?${per}`)) || t.match(/\b(\d{1,2})()()\s*da (manha|tarde|noite|madrugada)\b/); if (!m) return null;
  const h = hh(vira(+m[1], m[4]), +(m[2] || (m[3] ? 30 : 0))); return h ? { hora: h, trechos: [m[0]] } : null;
}
/* "1 dia antes", "2 horas e 30 min", "na hora". Devolve minutos, do maior para o menor */
function lerAntes(txt) {
  const t = semAcento(require('./ajustes').porExtenso(txt)).replace(/\bmeia hora\b/g, '30 min').replace(/\b(uma|um)\b/g, '1').replace(/\bduas\b/g, '2').replace(/\bde vespera\b|\bna vespera\b|\bvespera\b/g, '1 dia'); const r = new Set(); const soma = t.match(/(\d{1,2})\s*(?:h|horas?)\s*e?\s*(\d{1,2})(?:\s*(?:min\w*))?\b(?! *(?:h|dia|sem))/); if (soma) return [+soma[1] * 60 + +soma[2]];
  for (const m of t.matchAll(/(\d{1,3})\s*(minutos?|mins?|horas?|hrs?|h|dias?|semanas?)\b/g)) r.add(+m[1] * (/^min/.test(m[2]) ? 1 : /^h/.test(m[2]) ? 60 : /^d/.test(m[2]) ? 1440 : 10080)); if (/\b(na hora|no horario|no dia)\b/.test(t)) r.add(0);
  return [...r].filter((x) => x <= 43200).sort((a, b) => b - a).slice(0, 4);
}
const LEMBRA = /[,.;]?\s*(?:e )?(?:me |nos )?(?:lembr\w+|avis\w+|com (?:um )?(?:lembrete|aviso)(?: de)?)(?: (?:me|nos|a gente|todos?))?((?: (?:de|com|um|uma|meia|e|na|no|dia|dias|hora|horas|minutos?|min|semana|vespera|duas|dois|tres|\d+h?|antes|antecedencia))+)$/;

/* ---------- entender ---------- */
function limparTitulo(t, original, par = null) {
  if (par) t = t.replace(new RegExp(`^(?:a |o )?(?:${semAcento(par).split(' ')[0]}|minha (?:esposa|mulher)|meu (?:marido|esposo)) (?:tem|vai ter|vai|precisa)\\b(?: (?:de|que|ir|em|na|no|ao|a))*`), ' ');
  let s = ` ${t.trim().replace(MANDA, ' ')} `.replace(/\b(?:na|no|em|a|para a|pra)? ?(?:minha |nossa )?agenda(?: (?:da familia|de casa|do casal))?\b/g, ' ').replace(/\b(?:um|uma|o|a) (?:compromisso|evento|tarefa|lembrete)\b(?: (?:de|da|do|para|pra))?/g, ' ').replace(/^\s*(?:compromisso|evento|tarefa|lembrete)\b\s*:?(?: (?:de|da|do|para|pra))?/, ' ').replace(/^\s*:/, ' ');
  s = s.replace(/^\s*(?:por favor|entao|ola|oi)\b/, ' ').replace(/^\s*(?:que )?(?:eu |a gente |nos |ele |ela )?(?:tenho|temos|tem|teremos|terei|vou ter|vamos ter|vai ter|preciso|precisamos|vou|vamos|marquei|marcamos|agendei|agendamos)\b(?: (?:que|de|ir|em|na|no|a|ao))*/, ' ').replace(/\b(?:pra|para) (?:mim|nos|a gente|todos|os dois|a familia(?: toda| inteira)?|nos dois)\b/g, ' ').replace(/\bso (?:meu|minha|pra mim|para mim|eu)\b/g, ' ');
  s = s.replace(/[,;.!?]+/g, ' ').replace(/\s+/g, ' ').trim(); for (let a; a !== s;) { a = s; s = s.replace(/^(?:de|da|do|um|uma|o|a|para|pra|que|e|no|na|ao|meu|minha|nossa|nosso) (?=\S{3})/, '').replace(/\s+(?:as|a|no|na|em|de|do|da|dia|para|pra|e|ate|que|vai ser|sera|foi|ficou|e|com|o)$/, '').trim(); }
  const mapa = {}; for (const p of String(original).split(/[\s,.;!?()]+/)) { const k = semAcento(p); if (!mapa[k]) mapa[k] = /^\p{Lu}\p{Ll}/u.test(p) && !original.trim().startsWith(p) ? p : p.toLowerCase(); } return maius(s.split(' ').map((p) => mapa[p] || p).join(' ')).slice(0, 80);
}
/* 'familia', 'eu', 'par' ou null (não dá para saber: pergunta) */
function deQuem(t, ctx) {
  if (!ctx.par) return 'eu'; const nome = semAcento(ctx.par).split(' ')[0]; if (/\bso (meu|minha|eu|pra mim|para mim)\b|\bna minha agenda\b/.test(t)) return 'eu'; if (FAMILIA.test(t)) return 'familia';
  if (new RegExp(`\\b(?:a |o |d[ao] |para a |pra )?${nome}\\b`).test(t) || /\b(minha (esposa|mulher|noiva|namorada)|meu (marido|esposo|noivo|namorado))\b/.test(t)) return /\bcom (a |o )?/.test(t) && new RegExp(`com (?:a |o )?(?:${nome}|minha|meu)`).test(t) ? 'familia' : 'par';
  return MEU.test(t.replace(/\b(meu|minha) (mae|pai|sogr[ao]|irma|irmao|ti[ao]|avo|prim[ao]|amig[ao])\b/g, ' ')) ? 'eu' : null;
}
const visiveis = (m, de, ate, feitos = false) => todos(`SELECT a.*, p.nome dono, q.nome autor FROM agenda a LEFT JOIN membros p ON p.id=a.membro_id LEFT JOIN membros q ON q.id=a.criado_por WHERE a.casal_id=? AND (a.membro_id IS NULL OR a.membro_id=? OR a.criado_por=?) AND a.data BETWEEN ? AND ?${feitos ? '' : ' AND a.feito=0'} ORDER BY a.data, COALESCE(a.hora,'00:00'), a.id`, m.casal_id, m.id, m.id, de, ate).map((x) => ({ ...x, familia: !x.membro_id, avisos: JSON.parse(x.avisos) }));
const proximos = (m, dias = 400) => { const h = D.hoje(dom.casal(m.casal_id).fuso); return visiveis(m, h, D.somarDias(h, dias)); };
const FRACAS = new Set('de da do das dos com para pra no na em um uma o a os as e ao meu minha nosso nossa'.split(' '));
/* Compromissos cujo nome aparece na frase, os que mais combinam primeiro */
function achar(t, itens) {
  const ns = itens.map((x) => { const ps = semAcento(x.titulo).split(/[^a-z0-9]+/).filter((p) => p.length > 2 && !FRACAS.has(p)); return { x, n: ps.filter((p) => temTermo(t, p) || p.length > 5 && t.includes(p.slice(0, -1))).length }; }).filter((y) => y.n); if (!ns.length) return []; const top = Math.max(...ns.map((y) => y.n)); return ns.filter((y) => y.n === top).map((y) => y.x);
}
const APAGA = /^(?:por favor |pode |quero |preciso |vamos )*(?:cancela|cancelar|cancele|desmarca|desmarcar|desmarque|apaga|apagar|apague|exclui|excluir|exclua|remove|remover|remova|tira|tirar|tire|deleta|deletar|delete)\b/;
const MUDA = /\b(?:remarc\w+|reagend\w+|adi[ae]\w*|antecip\w+|transfer\w+|mud[aeo]\w*|alter\w+|pass[ae]\w*|edit\w+|troc\w+|ficou|fica|vai ser|agora e|corrig\w+)\b/;
/* Lê a frase sem acento; devolve uma ação ou null. ctx.agenda são os próximos que a pessoa vê */
function ler(t0, original, ctx) {
  const hoje = ctx.hoje; const so = t0.replace(/[^a-z0-9/\s]/g, ' ').replace(/\s+/g, ' ').trim(); let t = t0.replace(/[!?]+$/, '').trim(); const ag = ctx.agenda || [];
  // ver
  const per = periodoVer(so, hoje);
  if (/^(?:me )?(?:(?:ver|mostra|mostre|abre|abrir|quero ver|manda|lista|listar|qual e?|como (?:esta|ta)|o que tem n?a?) )?(?:a |na )?(?:minha |nossa )?agenda(?: (?:da familia|do casal|de casa|completa))?(?: (?:de |da |do |para |pra |desta |dessa |deste |desse |nesta |neste )?(?:hoje|amanha|semana(?: que vem)?|proxima semana|mes(?: que vem)?|proximo mes|fim de semana|(?:a )?semana toda|dia \d{1,2}|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))?$/.test(so) && !new RegExp(`agenda .*\\b(?:${COISAS})\\b`).test(so)) return { tipo: 'agenda_ver', ...per, so: /\bminha agenda\b/.test(so) ? 'eu' : /\b(?:familia|casal|de casa)\b/.test(so) ? 'familia' : null };
  if (/^(?:e )?(?:(?:quais|qual|que|os|meus|nossos|ver|mostra|lista|tenho|temos|tem|algum|sao|proximos?|o que|eu|a gente|quando e|quando|sera|vai ser) )+(?:os |meus |nossos |proximos |algum |a |o |tem |temos |tenho |marcado )*(?:compromissos?|eventos?|tarefas?|marcad[oa]s?|agendad[oa]s?|na agenda|para fazer|pra fazer)\b/.test(so) && !/\bgast|\bcontas?\b/.test(so) || /^(?:o que )?(?:eu )?(?:tenho|temos)(?: marcado)?(?: para| pra)? (?:hoje|amanha|n?est[ae] semana|semana que vem)$/.test(so) || /^(?:meus |nossos |proximos )*compromissos?$/.test(so)) { const q = /\bquando\b/.test(so) ? achar(so, ag) : []; return { tipo: 'agenda_ver', ...per, ids: q.length ? q.map((x) => x.id) : null }; }
  if (/^(?:quando|que dia|que horas|qual (?:o )?(?:dia|horario))\b/.test(so)) { const q = achar(so, ag); if (q.length) return { tipo: 'agenda_ver', ...per, ids: q.map((x) => x.id) }; }
  if (/\br\$|\breais\b|\bdolar/.test(t) || /^(paguei|gastei|comprei|recebi|ganhei|guardei)\b/.test(t)) return null;
  // apagar
  if (APAGA.test(t) && !/\b(?:gasto|lancamento|conta|limite|sonho|meta|combinado|cartao|lembretes?|avisos?)\b/.test(t)) { const q = achar(t.replace(APAGA, ' '), ag); const dia = lerDia(t, hoje); const f = dia && q.length > 1 ? q.filter((x) => x.data === dia[0]) : q; const xs = f.length ? f : q; const certo = /^(?:\w+ )*?desmar/.test(t) || /\b(?:agenda|compromisso|evento|tarefa)\b/.test(t) || COISA.test(t); if (xs.length && (certo || !(ctx.recentes || []).some((r) => temTermo(t, semAcento(r.descricao))))) return { tipo: 'agenda_apagar', ids: xs.map((x) => x.id) }; if (/\b(?:agenda|compromisso|evento)\b|^desmar/.test(t)) return { tipo: 'agenda_apagar', ids: [] }; }
  const lb = t.match(LEMBRA); let antes = null; if (lb) { const a = lerAntes(lb[1]); if (a.length) { antes = a; t = t.slice(0, lb.index).trim(); } } if (/\bsem lembrete\b/.test(t)) { antes = []; t = t.replace(/[,.]?\s*\bsem lembrete\b/, '').trim(); }
  if (antes && !t) return null; const semDinheiro = (s) => !/\d/.test(s); let resto = t; const h = lerHora(resto); if (h) for (const x of h.trechos) resto = resto.replace(x, ' '); const dia = lerDia(resto, hoje); if (dia) resto = resto.replace(dia[1], ' '); resto = resto.replace(/\b(?:cedo|de manha|a tarde|a noite|da manha|da tarde|da noite)\b/g, ' ');
  // já foi
  let m; if ((m = t.match(/^(?:ja )?(?:fiz|fui|conclui|terminei|resolvi|feito|concluido)\s*:?\s+(?:a |o |na |no |ao )?(.{3,})/)) && semDinheiro(t)) { const q = achar(m[1], ag.concat(ctx.agenda_hoje || [])); if (q.length === 1 && !COISA.test('')) return { tipo: 'agenda_feito', id: q[0].id }; }
  // mudar
  if (MUDA.test(t) && ag.length && semDinheiro(resto)) { const q = achar(t, ag); const lc = t.match(/\b(?:o local|o lugar|o endereco) (?:da|do|de) .+? (?:e|para|pra|mudou para|agora e) (.{3,60})$/); if (q.length && (dia || h || lc)) { const xs = dia && q.length > 1 && !h ? q : q; return { tipo: 'agenda_mudar', ids: xs.map((x) => x.id), muda: { ...(dia ? { data: dia[0] } : {}), ...(h ? { hora: h.hora, fim: h.fim || null } : {}), ...(lc ? { local: maius(lc[1]) } : {}) }, antes }; } if (/^(?:\w+ )?(?:remarc|reagend)/.test(t) && q.length) return { tipo: 'agenda_mudar', ids: q.map((x) => x.id), muda: {}, antes }; }
  // criar
  const explicito = /\b(?:agendar?|agende|compromisso|evento)\b/.test(t) || /^(?:nova |novo )?tarefa\b/.test(t) || MANDA.test(t) && /\bagenda\b/.test(t) || /^(?:marca|marcar|marque|marquei|marcamos)\b/.test(t); const casalReuniao = /\breuniao\b/.test(t) && /\b(?:papo de grana|do casal|semanal|nossa reuniao)\b/.test(t); if (casalReuniao) return null;
  const pedeLembrar = /^(?:me |nos )?(?:lembra|lembre|lembrar|avisa|avise)\b/.test(t); const coisa = COISA.test(t); if (!semDinheiro(resto.replace(/\b(?:sala|numero|n|apto|apartamento|bloco|rua|quadra|andar|loja|turma|serie|ano)\s*\d+\w*/g, ' '))) return null;
  if (!explicito && /\b(?:pagar|pago|pagamento|boleto|vencimento|vence|fatura|comprar|receber|gastar|transferir)\b/.test(t)) return null; if (!(explicito || coisa && (dia || h) && (!pedeLembrar || h))) return null; if (!explicito && /^(?:como|quanto|qual|posso|podemos|da pra|sera que|fui|fomos|foi|teve)\b/.test(t)) return null; if (!explicito && !h && dia[0] === hoje && !/\b(tenho|temos|tem|vou|vamos|preciso|levar|buscar)\b/.test(t)) return null;
  // "reunião sexta às 10h": pode ser um compromisso ou a conversa semanal do casal
  if (/^(?:mudar |marcar |marca )?(?:a )?reuniao(?: para| pra| vai ser| sera| e| fica| na| no| de)*\s+(?:domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira| feira)?\b/.test(t) && ctx.par && !antes) { const r0 = resto.replace(/\b(?:mudar|marcar|marca|a|reuniao|para|pra|vai|ser|sera|e|fica|na|no|de|as)\b/g, ' ').trim(); if (!r0) return { tipo: 'agenda_reuniao', data: dia[0], hora: h ? h.hora : null, fim: h ? h.fim || null : null }; }
  if (!original._parte) { const ps = original.split(/\n|;|, (?=\p{L})| e (?=\p{L})/u).map((x) => x.trim()).filter(Boolean); if (ps.length > 1) { const rs = ps.map((x) => { const o = new String(x); o._parte = true; return ler(semAcento(x).toLowerCase(), o, ctx); }); if (rs.every((r) => r && r.tipo === 'agenda_criar' && r.itens[0].titulo && r.itens[0].data)) return { tipo: 'agenda_criar', itens: rs.flatMap((r) => r.itens), antes, repete: rs.some((r) => r.repete) }; } }
  const lm = resto.match(/\b(?:no|na|em) ((?:rua|avenida|av|hospital|clinica|shopping|igreja|restaurante|escritorio|escola|predio|salao|parque|cartorio|laboratorio|posto|sala|casa d[aeo])\b.{0,50})$/); const local = lm ? maius(limparTitulo(lm[1], original)) : null; if (lm) resto = resto.slice(0, lm.index);
  const titulo = limparTitulo(resto.replace(pedeLembrar ? /^(?:me |nos )?(?:lembra|lembre|lembrar|avisa|avise)(?:-me)?\b(?: (?:de|que|da|do))?/ : /^$/, ' '), original, ctx.par); return { tipo: 'agenda_criar', itens: [{ titulo: titulo || (local ? local : ''), data: dia ? dia[0] : null, hora: h ? h.hora : null, fim: h ? h.fim || null : null, local: titulo ? local : null, quem: deQuem(t, ctx) }], antes, repete: !!(dia && dia[2]) || /\btod[oa]s? (?:as |os )?(?:dia|semana|mes|segunda|terca|quarta|quinta|sexta|sabado|domingo)/.test(t) };
}
function periodoVer(so, hoje) {
  if (/\bhoje\b/.test(so)) return { nome: 'hoje', de: hoje, ate: hoje }; if (/\bamanha\b/.test(so)) { const d = D.somarDias(hoje, 1); return { nome: 'amanhã', de: d, ate: d }; }
  const seg = D.segundaDaSemana(hoje); if (/\b(?:semana que vem|proxima semana)\b/.test(so)) return { nome: 'na semana que vem', de: D.somarDias(seg, 7), ate: D.somarDias(seg, 13) }; if (/\bfim de semana\b/.test(so)) return { nome: 'no fim de semana', de: D.somarDias(seg, 5), ate: D.somarDias(seg, 6) }; if (/\bsemana\b/.test(so)) return { nome: 'nesta semana', de: hoje, ate: D.somarDias(seg, 6) };
  const i = D.MESES.map(semAcento).findIndex((x) => temTermo(so, x)); if (i >= 0) { let mes = `${hoje.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`; if (mes < hoje.slice(0, 7)) mes = D.somarMeses(mes, 12); return { nome: `em ${D.nomeMes(mes)}`, de: mes + '-01', ate: D.diaDoMes(mes, 31) }; }
  if (/\b(?:mes que vem|proximo mes)\b/.test(so)) { const mes = D.somarMeses(hoje.slice(0, 7), 1); return { nome: `em ${D.nomeMes(mes)}`, de: mes + '-01', ate: D.diaDoMes(mes, 31) }; } if (/\bmes\b/.test(so)) return { nome: 'neste mês', de: hoje, ate: D.diaDoMes(hoje.slice(0, 7), 31) };
  const d = lerDia(so, hoje); if (d) return { nome: `em ${D.curta(d[0])}`, de: d[0], ate: d[0] }; return { nome: 'nos próximos 30 dias', de: hoje, ate: D.somarDias(hoje, 30) };
}

/* ---------- gravar ---------- */
const inicioDe = (x, fuso) => D.instante(x.data, x.hora || '08:00', fuso); const sql = (d) => new Date(d).toISOString().slice(0, 19).replace('T', ' ');
function conferir(m, x) {
  const titulo = String(x.titulo || '').replace(/\s+/g, ' ').trim().slice(0, 80); if (!titulo) throw new dom.Erro('Diga o que é o compromisso.'); if (!D.valida(x.data)) throw new dom.Erro('Escolha o dia.'); const hora = x.hora || null; const fim = x.fim || null; for (const h of [hora, fim]) if (h && !/^([01]\d|2[0-3]):[0-5]\d$/.test(h)) throw new dom.Erro('Hora inválida.');
  const dono = x.membro_id ? um('SELECT id FROM membros WHERE id=? AND casal_id=?', +x.membro_id, m.casal_id) : null; if (x.membro_id && !dono) throw new dom.Erro('Pessoa inválida.'); return { titulo, data: x.data, hora, fim: hora && fim > hora ? fim : null, local: String(x.local || '').replace(/\s+/g, ' ').trim().slice(0, 120) || null, membro_id: dono ? dono.id : null };
}
const ver = (m, id) => { const x = todos('SELECT a.*, p.nome dono, q.nome autor FROM agenda a LEFT JOIN membros p ON p.id=a.membro_id LEFT JOIN membros q ON q.id=a.criado_por WHERE a.id=? AND a.casal_id=? AND (a.membro_id IS NULL OR a.membro_id=? OR a.criado_por=?)', id, m.casal_id, m.id, m.id)[0]; if (!x) throw new dom.Erro('Não achei esse compromisso.', 404); return { ...x, familia: !x.membro_id, avisos: JSON.parse(x.avisos) }; };
/* minutos antes; refaz os avisos que ainda vão acontecer */
function lembrar(m, id, minutos) {
  const x = ver(m, id); const ms = [...new Set((minutos || []).filter((n) => Number.isInteger(n) && n >= 0 && n <= 43200).map((n) => (!x.hora && n < 1440 ? 0 : n)))].sort((a, b) => b - a).slice(0, 4); const t0 = Date.parse(inicioDe(x, dom.casal(m.casal_id).fuso)); const agora = D.relogio.agora().getTime();
  transacao(() => { rodar('DELETE FROM agenda_avisos WHERE agenda_id=? AND enviado=0', id); rodar('UPDATE agenda SET avisos=? WHERE id=?', JSON.stringify(ms), id); if (!x.feito) for (const n of ms) { const q = t0 - n * 60000; if (q > agora) rodar('INSERT INTO agenda_avisos(agenda_id,minutos,quando) VALUES(?,?,?)', id, n, sql(q)); } }); return ms.filter((n) => t0 - n * 60000 > agora);
}
function criar(m, d, avisos = []) { const x = conferir(m, d); if (um('SELECT COUNT(*) n FROM agenda WHERE casal_id=?', m.casal_id).n >= 5000) throw new dom.Erro('A agenda está cheia. Apaguem os antigos.'); const id = Number(rodar('INSERT INTO agenda(casal_id,criado_por,membro_id,titulo,data,hora,fim,local) VALUES(?,?,?,?,?,?,?,?)', m.casal_id, m.id, x.membro_id, x.titulo, x.data, x.hora, x.fim, x.local).lastInsertRowid); lembrar(m, id, avisos); contar(m, ver(m, id), 'marcou'); return ver(m, id); }
function mudar(m, id, d, avisos) { const a = ver(m, id); const x = conferir(m, { ...a, ...d }); rodar('UPDATE agenda SET membro_id=?,titulo=?,data=?,hora=?,fim=?,local=? WHERE id=?', x.membro_id, x.titulo, x.data, x.hora, x.fim, x.local, id); lembrar(m, id, avisos || a.avisos); const n = ver(m, id); if (['membro_id', 'titulo', 'data', 'hora', 'fim', 'local'].some((k) => a[k] !== n[k])) contar(m, n, 'mudou', a); return n; }
function apagar(m, id) { const x = ver(m, id); rodar('DELETE FROM agenda WHERE id=?', id); contar(m, x, 'cancelou'); return x; }
/* desfazer: volta como estava, com os avisos */
function restaurar(m, linhas) { for (const x of linhas || []) { if (x.casal_id !== m.casal_id) continue; rodar('INSERT INTO agenda(id,casal_id,criado_por,membro_id,titulo,data,hora,fim,local,avisos,feito,criado) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET membro_id=excluded.membro_id,titulo=excluded.titulo,data=excluded.data,hora=excluded.hora,fim=excluded.fim,local=excluded.local,feito=excluded.feito', x.id, x.casal_id, x.criado_por, x.membro_id, x.titulo, x.data, x.hora, x.fim, x.local, JSON.stringify(x.avisos), x.feito, x.criado); lembrar(m, x.id, x.avisos); contar(m, ver(m, x.id), 'marcou de novo'); } }
function feito(m, id, sim = true) { const x = ver(m, id); rodar('UPDATE agenda SET feito=? WHERE id=?', sim ? 1 : 0, id); lembrar(m, id, x.avisos); return ver(m, id); }
/* A outra pessoa fica sabendo do que é da família ou dela: no sininho sempre, no WhatsApp se ela aceita novidades */
function contar(m, x, fez, antes = null) {
  const p = dom.parceiro(m); if (!p || (x.membro_id && x.membro_id !== p.id)) return; const hoje = D.hoje(dom.casal(m.casal_id).fuso); const t = `${m.nome} ${fez} ${x.familia ? 'na agenda da família' : 'na sua agenda'}`;
  require('./sino').por(p, { chave: `agenda:${x.id}:${fez}:${D.relogio.agora().getTime()}`, tipo: 'agenda', titulo: fez === 'cancelou' ? `${m.nome} cancelou um compromisso` : t, texto: `${x.titulo}, ${quando(x, hoje)}`, tela: 'agenda', icone: 'calendario' });
  if (!p.telefone || !p.novidades || p.silenciado) return; const txt = `📅 *${m.nome} ${fez === 'cancelou' ? 'cancelou' : fez}*${x.familia ? ' na agenda da família' : ' na sua agenda'}:\n${cartao(x, hoje)}${antes && (antes.data !== x.data || antes.hora !== x.hora) ? `\nAntes era ${quando(antes, hoje)}.` : ''}`;
  require('./canais').enfileirar(p, txt, null, 1); rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,tipo,texto) VALUES(?,?,?,?,?,?,?)', p.casal_id, p.id, p.telefone, require('./db').cfg('canal'), 'saida', 'novidade', txt);
}

/* ---------- textos ---------- */
const horaBr = (h) => (h ? `${+h.slice(0, 2)}h${h.slice(3) === '00' ? '' : h.slice(3)}` : ''); const horas = (x) => (x.hora ? (x.fim ? `das ${horaBr(x.hora)} às ${horaBr(x.fim)}` : `às ${horaBr(x.hora)}`) : '');
const diaBr = (d, hoje) => { const n = D.diferenca(hoje, d); const s = `${D.DIAS[D.diaSemana(d)]}, ${+d.slice(8)} de ${D.nomeMes(d.slice(0, 7))}${d.slice(0, 4) !== hoje.slice(0, 4) && n > 60 ? ` de ${d.slice(0, 4)}` : ''}`; return n === 0 ? `hoje, ${s}` : n === 1 ? `amanhã, ${s}` : s; };
const quando = (x, hoje) => `${diaBr(x.data, hoje)}${x.hora ? `, ${horas(x)}` : ''}`;
const cartao = (x, hoje) => `*${x.titulo}*\n🗓️ ${maius(quando(x, hoje))}${x.local ? `\n📍 ${x.local}` : ''}`;
const minBr = (n) => (n === 0 ? 'na hora' : n % 10080 === 0 ? `${n / 10080} ${n === 10080 ? 'semana' : 'semanas'} antes` : n % 1440 === 0 ? `${n / 1440} ${n === 1440 ? 'dia' : 'dias'} antes` : n % 60 === 0 ? `${n / 60} ${n === 60 ? 'hora' : 'horas'} antes` : `${n} minutos antes`);
const junta = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
const avisosBr = (ms, x) => junta(ms.map((n) => (n === 0 && x && !x.hora ? 'no dia, às 8h' : minBr(n))));
/* Quem recebe o lembrete */
const participantes = (x) => dom.membros(x.casal_id).filter((p) => !x.membro_id || p.id === x.membro_id);
const paraQuem = (m, x) => { const ps = participantes(x); return ps.length === 1 ? (ps[0].id === m.id ? 'para você' : `para ${ps[0].nome}`) : `para todos da família: ${junta(ps.map((p) => p.nome))}`; };
const calados = (x) => participantes(x).filter((p) => p.silenciado || !p.telefone);
const OPCOES = [[1440], [120], [30]]; const SEM_HORA = [[1440], [0]];
function opcoes(m, xs) { const c = dom.casal(m.casal_id); const agora = D.relogio.agora().getTime(); const comHora = xs.every((x) => x.hora); const max = Math.max(...xs.map((x) => (Date.parse(inicioDe(x, c.fuso)) - agora) / 60000)); return (comHora ? OPCOES : SEM_HORA).filter(([n]) => n < max); }
/* Sempre pergunta depois de marcar ou mudar */
function perguntaLembrete(m, ids, mudou = false) {
  const xs = ids.map((id) => ver(m, id)); const ops = opcoes(m, xs); const x = xs[0]; if (!ops.length) { dom.limparPendencia(m); return ''; } const tem = mudou && x.avisos.length ? x.avisos : null; dom.guardarPendencia(m, 'agenda_aviso', { ids, ops: ops.map((o) => o[0]), tem: !!tem });
  return `🔔 *${tem ? `O lembrete continua ${avisosBr(tem, x)}. Quer deixar assim?` : 'Quer um lembrete antes?'}*\nEle vai no WhatsApp ${xs.every((y) => y.familia === x.familia && y.membro_id === x.membro_id) ? paraQuem(m, x) : 'de quem tem o compromisso'}.\n\n${ops.map(([n], i) => `${i + 1}. ${maius(avisosBr([n], x))}`).join('\n')}\n${ops.length + 1}. Sem lembrete\n\n${tem ? 'Responda *sim* para deixar assim, ou escolha outro.' : 'Responda o número, ou diga do seu jeito: _3 horas antes_, _1 dia e 1 hora antes_.'}`;
}
function responderLembrete(m, texto, d, prim) {
  const t = semAcento(texto).replace(/[.!]+$/, '').trim(); const ids = d.ids.filter((id) => { try { ver(m, id); return true; } catch { return false; } }); if (!ids.length) { dom.limparPendencia(m); return null; } const n = t.match(/^(?:opcao |numero |a |o )*(\d)$/); let ms = null;
  if (n) { if (+n[1] === d.ops.length + 1) ms = []; else if (d.ops[+n[1] - 1] !== undefined) ms = [d.ops[+n[1] - 1]]; else return null; } else if (/^(nao|sem lembrete|nao precisa|nenhum|sem|dispensa|nao quero|agora nao|deixa)\b/.test(t) && t.split(' ').length <= 5) ms = d.tem && !/lembrete|precisa|quero/.test(t) ? null : [];
  else if (prim === 'sim' || /^(sim|quero|pode|deixa assim|mantem)\b/.test(t) && !/\d|hora|dia|meia/.test(t)) { if (d.tem) { dom.limparPendencia(m); return `Certo. O lembrete continua ${avisosBr(ver(m, ids[0]).avisos, ver(m, ids[0]))}.`; } return `Quanto tempo antes? ${d.ops.map((k, i) => `*${i + 1}* ${avisosBr([k], ver(m, ids[0]))}`).join(', ')}. Ou diga do seu jeito: _3 horas antes_.`; }
  else { const a = lerAntes(t); if (a.length && t.split(' ').length <= 12 && !COISA.test(t)) ms = a; }
  if (ms === null) { if (d.tem && prim === 'nao') return `Qual você prefere? ${d.ops.map((k, i) => `*${i + 1}* ${avisosBr([k], ver(m, ids[0]))}`).join(', ')}, ou *${d.ops.length + 1}* sem lembrete.`; return null; }
  if (!ms.length) { ids.forEach((id) => lembrar(m, id, [])); dom.limparPendencia(m); return 'Certo, sem lembrete. O compromisso está na *agenda*.'; }
  const x = ver(m, ids[0]); const valem = ids.map((id) => lembrar(m, id, ms))[0]; if (!valem.length) return `Falta menos do que isso para *${x.titulo}*. Escolha um tempo menor, como _30 minutos antes_, ou responda *sem lembrete*.`; dom.limparPendencia(m); const mudos = [...new Set(ids.flatMap((id) => calados(ver(m, id))).map((p) => p.nome))];
  return `🔔 Combinado. O lembrete vai ${avisosBr(valem, x)}, no WhatsApp ${ids.length > 1 && new Set(ids.map((id) => ver(m, id).membro_id)).size > 1 ? 'de quem tem o compromisso' : paraQuem(m, x)}.${mudos.length ? `\n${junta(mudos)} ${mudos.length === 1 ? 'pediu para não receber mensagens ou está sem WhatsApp, então vê' : 'pediram para não receber mensagens, então veem'} só no painel.` : ''}`;
}
function textoDe(m, a) {
  const hoje = D.hoje(dom.casal(m.casal_id).fuso); let xs = a.ids ? proximos(m).filter((x) => a.ids.includes(x.id)) : visiveis(m, a.de, a.ate); if (a.so === 'eu' && dom.parceiro(m)) xs = xs.filter((x) => x.familia || x.membro_id === m.id); if (a.so === 'familia') xs = xs.filter((x) => x.familia);
  if (!xs.length) return `Nada marcado ${a.nome}${a.so === 'familia' ? ' na agenda da família' : ''}. Para marcar, me diga assim: _consulta no pediatra dia 5 às 14h_.`; const dois = !!dom.parceiro(m); const r = []; let d = null;
  for (const x of xs.slice(0, 40)) { if (x.data !== d) { r.push(`${d ? '\n' : ''}*${maius(diaBr(x.data, hoje))}*`); d = x.data; } r.push(`• ${x.hora ? `${horaBr(x.hora)}${x.fim ? ` às ${horaBr(x.fim)}` : ''} ` : ''}${x.titulo}${x.local ? `, ${x.local}` : ''}${dois ? ` (${x.familia ? 'família' : x.membro_id === m.id ? 'só você' : x.dono})` : ''}${x.avisos.length ? ` 🔔` : ''}`); }
  return `📅 *${a.ids ? 'Está marcado' : a.so === 'familia' ? `Agenda da família ${a.nome}` : `Agenda ${a.nome}`}*\n\n${r.join('\n')}${xs.length > 40 ? `\n\nE mais ${xs.length - 40}, no painel.` : ''}${a.ids ? '' : '\n\nPara mudar: _remarca a consulta para sexta às 10h_. Para tirar: _cancela a consulta_.'}`;
}
/* Os de hoje, para o bom dia */
function deHoje(m) { const h = D.hoje(dom.casal(m.casal_id).fuso); const xs = visiveis(m, h, h).filter((x) => x.familia || x.membro_id === m.id); return xs.length ? `📅 *Hoje na agenda*\n${xs.slice(0, 8).map((x) => `• ${x.hora ? horaBr(x.hora) + ' ' : ''}${x.titulo}${x.local ? `, ${x.local}` : ''}`).join('\n')}` : ''; }

/* ---------- execução pelo WhatsApp ---------- */
const donoDe = (m, quem) => { const p = dom.parceiro(m); return !p || quem === 'eu' ? m.id : quem === 'par' ? p.id : null; };
function executar(m, a, f) {
  const c = dom.casal(m.casal_id); const hoje = D.hoje(c.fuso);
  if (a.tipo === 'agenda_ver') return textoDe(m, a);
  if (a.tipo === 'agenda_reuniao') { dom.guardarPendencia(m, 'agenda_reuniao', a); return `*Qual reunião?*\n1. Um compromisso para a agenda, ${quando(a, hoje)}\n2. A nossa reunião semanal sobre dinheiro, toda ${D.DIAS[D.diaSemana(a.data)]}${a.hora ? ` às ${horaBr(a.hora)}` : ''}`.replace('toda domingo', 'todo domingo').replace('toda sábado', 'todo sábado'); }
  if (a.tipo === 'agenda_feito') { const x = ver(m, a.id); feito(m, a.id); return `✅ *${x.titulo}* marcado como feito.`; }
  if (a.tipo === 'agenda_criar') {
    const its = a.itens; const falta = its.find((x) => !x.titulo || !x.data); if (falta) { dom.guardarPendencia(m, 'agenda_falta', { a, falta: !falta.titulo ? 'titulo' : 'data' }); return !falta.titulo ? '📅 *O que é o compromisso?* Me diga só o nome, como _reunião com o contador_.' : `📅 *${falta.titulo}*: *que dia${falta.hora ? '' : ' e que horas'}?*\nResponda como _sexta às 10h_ ou _dia 5 às 14h_.`; }
    const passou = its.find((x) => Date.parse(D.instante(x.data, x.hora || '23:59', c.fuso)) < D.relogio.agora().getTime()); if (passou) return `${maius(quando(passou, hoje))} já passou. Me diga outro dia ou horário para *${passou.titulo}*.`;
    if (dom.parceiro(m) && its.some((x) => !x.quem)) { dom.guardarPendencia(m, 'agenda_quem', { a }); const x = its.find((y) => !y.quem); return `📅 *${x.titulo}*, ${quando(x, hoje)}.\n\n*É só seu ou da família?*\n1. Só meu\n2. Da família (os dois veem e recebem o lembrete)\n3. Só de ${dom.parceiro(m).nome}`; }
    const novos = its.map((x) => criar(m, { ...x, membro_id: donoDe(m, x.quem) }, a.antes || [])); const dois = !!dom.parceiro(m); const dono = (x) => (dois ? `\n👥 ${x.familia ? 'Da família' : x.membro_id === m.id ? 'Só seu' : `De ${x.dono}`}` : '');
    const topo = `✅ ${novos.length > 1 ? 'Marcados' : 'Marcado'} na agenda\n\n${novos.map((x) => cartao(x, hoje) + dono(x)).join('\n\n')}${a.repete ? '\n\nAinda não repito compromisso toda semana: marquei só o próximo.' : ''}`;
    if (a.antes) { dom.limparPendencia(m); const x = novos[0]; return `${topo}\n\n${a.antes.length ? `🔔 Lembrete ${avisosBr(a.antes, x)}, ${paraQuem(m, x)}.` : 'Sem lembrete, como você pediu.'}`; }
    const q = perguntaLembrete(m, novos.map((x) => x.id)); return q ? `${topo}\n\n${q}` : topo;
  }
  if (a.tipo === 'agenda_mudar' || a.tipo === 'agenda_apagar') {
    const xs = (a.ids || []).map((id) => { try { return ver(m, id); } catch { return null; } }).filter(Boolean); if (!xs.length) return `Não achei esse compromisso. ${textoDe(m, { nome: 'nos próximos 30 dias', de: hoje, ate: D.somarDias(hoje, 30) })}`;
    if (xs.length > 1) { dom.guardarPendencia(m, 'agenda_qual', { a, ids: xs.slice(0, 9).map((x) => x.id) }); return `*Qual deles?*\n${xs.slice(0, 9).map((x, i) => `${i + 1}. ${x.titulo}, ${quando(x, hoje)}`).join('\n')}\n\nResponda o número.`; } const x = xs[0];
    if (a.tipo === 'agenda_apagar') { apagar(m, x.id); dom.guardarPendencia(m, 'ultimo', { agenda: [x], texto: x.titulo }); return `🗑️ Tirei da agenda: *${x.titulo}*, ${quando(x, hoje)}.\nFoi engano? Mande *desfazer*.`; }
    if (!Object.keys(a.muda || {}).length) { dom.guardarPendencia(m, 'agenda_nova', { id: x.id }); return `📅 *${x.titulo}* está para ${quando(x, hoje)}. *Para quando muda?* Responda como _sexta às 10h_.`; }
    const n = { ...x, ...a.muda }; if (Date.parse(D.instante(n.data, n.hora || '23:59', c.fuso)) < D.relogio.agora().getTime()) return `${maius(quando(n, hoje))} já passou. Me diga outro dia ou horário para *${x.titulo}*.`; const y = mudar(m, x.id, a.muda, a.antes || undefined); const q = a.antes ? '' : perguntaLembrete(m, [y.id], true); return `✏️ Agenda atualizada\n\n${cartao(y, hoje)}${x.data !== y.data || x.hora !== y.hora ? `\nAntes era ${quando(x, hoje)}.` : ''}${q ? `\n\n${q}` : a.antes ? `\n\n🔔 Lembrete ${avisosBr(a.antes, y)}.` : ''}`;
  }
  return '';
}
/* Respostas às perguntas da agenda. null: a pessoa falou de outra coisa */
function responder(m, texto, pend, prim, ctx) {
  const d = pend.dados; const t = semAcento(require('./ajustes').porExtenso(texto)).replace(/[.!]+$/, '').trim(); const curto = t.split(' ').length <= 10; const nega = prim === 'nao' || prim === 'pular' || /^(cancela|esquece|deixa)$/.test(t);
  if (pend.tipo === 'agenda_aviso') return responderLembrete(m, texto, d, prim);
  if (pend.tipo === 'agenda_reuniao') { if (nega) { dom.limparPendencia(m); return 'Certo, não marquei.'; } const um1 = /^(?:opcao |a |o )*1$|\b(compromisso|agenda|outra)\b/.test(t); const dois = /^(?:opcao |a |o )*2$|\b(semanal|nossa|casal|dinheiro)\b/.test(t); if (!curto || !um1 && !dois) return null; dom.limparPendencia(m); return um1 ? executar(m, { tipo: 'agenda_criar', itens: [{ titulo: 'Reunião', data: d.data, hora: d.hora, fim: d.fim, quem: null }] }) : { marcar_reuniao: true, dia: D.diaSemana(d.data), hora: d.hora ? +d.hora.slice(0, 2) : null }; }
  if (pend.tipo === 'agenda_quem') { const q = /^(?:opcao |a |o )*1$|\b(so meu|so minha|so eu|so pra mim|meu|minha|eu|pessoal|individual)\b/.test(t) ? 'eu' : /^(?:opcao |a |o )*3$/.test(t) || ctx.par && temTermo(t, semAcento(ctx.par)) || /\b(d[ae]l[ae]|minha esposa|meu marido)\b/.test(t) ? 'par' : /^(?:opcao |a |o )*2$|\b(familia|nosso|nossa|nos|dois|todos|casal|juntos|ambos)\b/.test(t) ? 'familia' : null; if (nega) { dom.limparPendencia(m); return 'Certo, não marquei.'; } if (!q || !curto) return null; dom.limparPendencia(m); d.a.itens.forEach((x) => { x.quem = x.quem || q; }); return executar(m, d.a); }
  if (pend.tipo === 'agenda_qual') { const n = t.match(/^(?:opcao |numero |o |a )*(\d)$/); let id = n ? d.ids[+n[1] - 1] : null; if (nega) { dom.limparPendencia(m); return 'Certo, não mudei nada.'; } if (!id && curto) { const q = achar(t, d.ids.map((i) => ver(m, i))); const dia = lerDia(t, ctx.hoje); const z = q.length === 1 ? q : dia ? d.ids.map((i) => ver(m, i)).filter((x) => x.data === dia[0]) : []; if (z.length === 1) id = z[0].id; } if (!id) return null; dom.limparPendencia(m); return executar(m, { ...d.a, ids: [id] }); }
  if (nega) { dom.limparPendencia(m); return pend.tipo === 'agenda_nova' ? 'Certo, ficou como estava.' : 'Certo, não marquei.'; }
  if (pend.tipo === 'agenda_falta' && d.falta === 'titulo') { if (/\d{3,}|r\$/.test(t) || !curto) return null; dom.limparPendencia(m); const x = d.a.itens.find((y) => !y.titulo); x.titulo = limparTitulo(semAcento(texto), texto, ctx.par); x.quem = x.quem === 'eu' || x.quem === 'familia' ? x.quem : deQuem(semAcento(texto), ctx); return executar(m, d.a); }
  const h = lerHora(t); const dia = lerDia(h ? t.replace(h.trechos[0], ' ') : t, ctx.hoje) || (/^\d{1,2}$/.test(t) ? lerDia(`dia ${t}`, ctx.hoje) : null); if (!curto || !dia && !h) return null;
  if (pend.tipo === 'agenda_nova') { dom.limparPendencia(m); return executar(m, { tipo: 'agenda_mudar', ids: [d.id], muda: { ...(dia ? { data: dia[0] } : {}), ...(h ? { hora: h.hora, fim: h.fim || null } : {}) } }); }
  const x = d.a.itens.find((y) => !y.data); if (dia) x.data = dia[0]; if (h) { x.hora = h.hora; x.fim = h.fim || null; } if (!x.data) { dom.guardarPendencia(m, 'agenda_falta', d); return `E o *dia* de *${x.titulo}*? Responda como _sexta_ ou _dia 5_.`; } dom.limparPendencia(m); return executar(m, d.a);
}
/* ---------- lembretes na hora certa ---------- */
function rodada(avisar) {
  const agora = agoraSql(); for (const l of todos('SELECT l.id lid, l.minutos, l.quando, a.* FROM agenda_avisos l JOIN agenda a ON a.id=l.agenda_id WHERE l.enviado=0 AND l.quando<=?', sql(D.relogio.agora()))) {
    rodar('UPDATE agenda_avisos SET enviado=1 WHERE id=?', l.lid); const c = dom.casal(l.casal_id); if (l.feito || !dom.acessoAtivo(c)) continue; const hoje = D.hoje(c.fuso); const passou = (D.relogio.agora().getTime() - Date.parse(inicioDe(l, c.fuso))) / 60000; if (passou > (l.hora ? 30 : 960)) { registrar('info', 'agenda', `Lembrete de ${l.titulo} não saiu: o horário já tinha passado.`); continue; }
    const x = { ...l, familia: !l.membro_id }; for (const p of participantes(x)) { require('./sino').por(p, { chave: `lembrete-agenda:${l.lid}`, tipo: 'lembrete', titulo: x.titulo, texto: maius(quando(x, hoje)), tela: 'agenda', icone: 'calendario' }); if (!p.silenciado || p.id === l.criado_por) avisar(p, `🔔 *Lembrete${x.familia && participantes(x).length > 1 ? ' da família' : ''}*\n\n${cartao(x, hoje)}`); }
  } return agora;
}
module.exports = { achar, ler, lerDia, lerHora, lerAntes, criar, mudar, apagar, restaurar, feito, lembrar, ver, visiveis, proximos, executar, responder, rodada, deHoje, textoDe, cartao, quando, avisosBr, conferir };
