/* Quem ainda não é cliente: apresenta o serviço, tira dúvidas e convida. E o convite para a pessoa que divide as contas. */
const { um, rodar, cfg, registrar } = require('./db');
const { semAcento } = require('./categorias');
const { fmt } = require('./dinheiro');
const { canonico, bonito } = require('./telefone');
const D = require('./datas');
const dom = require('./dominio');
const nomeDe = (s) => { const n = String(s || '').trim().split(/\s+/)[0].replace(/[^\p{L}'-]/gu, ''); return n.length > 1 ? n[0].toUpperCase() + n.slice(1).toLowerCase() : ''; };

/* ---------- telefone dito na conversa ---------- */
const DDD = new Set('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99'.split(' '));
/* { tel } válido, { erro } parece telefone mas não é, null se não há telefone */
function lerTelefone(texto) {
  const x = String(texto || '').match(/\+?\d[\d\s().-]{6,20}\d/g); if (!x) return null;
  for (const bruto of x) {
    const d = bruto.replace(/\D/g, ''); if (d.length < 8 || d.length > 15) continue; const inter = bruto.trim().startsWith('+');
    if (d.length === 8 || d.length === 9) return { erro: 'Faltou o DDD.' };
    const tel = canonico(inter ? bruto.trim() : d.replace(/^0(?=\d{10,11}$)/, '')); if (!tel) return { erro: 'Esse número está incompleto.' };
    if (tel.startsWith('55') && (!inter || tel.length <= 13)) { if (tel.length !== 13 || !DDD.has(tel.slice(2, 4)) || tel[4] !== '9') return { erro: 'Esse número não parece um celular do Brasil.' }; return { tel }; }
    return inter || (d.length === 11 && d[0] === '1') || d.length > 11 ? { tel } : { erro: 'Não reconheci esse número. Se for de outro país, comece com + e o código do país.' };
  }
  return null;
}
const RELACOES = [['esposa', /\b(esposa|mulher)\b/, 'dela'], ['marido', /\b(marido|esposo)\b/, 'dele'], ['namorada', /\b(namorada|noiva)\b/, 'dela'], ['namorado', /\b(namorado|noivo)\b/, 'dele'], ['filha', /\bfilhas?\b/, 'dela'], ['filho', /\bfilhos?\b/, 'dele'], ['mãe', /\bmae\b/, 'dela'], ['pai', /\bpais?\b/, 'dele'], ['irmã', /\birma\b/, 'dela'], ['irmão', /\birmaos?\b/, 'dele'], ['cônjuge', /\b(conjuge|companheir[oa]|parceir[oa]|par)\b/, 'dessa pessoa'], ['outra pessoa', /\b(soci[oa]|amig[oa]|cunhad[oa]|sogr[oa]|av[oó]|ti[oa]|prim[oa]|outr[oa])\b/, 'dessa pessoa']];
const relacao = (t) => RELACOES.find(([, re]) => re.test(semAcento(t))) || null;

/* ---------- convite para quem divide as contas ---------- */
const pendente = (tel) => um("SELECT v.*, m.nome quem, m.telefone tel_quem FROM chamados v JOIN membros m ON m.id=v.membro_id WHERE v.telefone=? AND v.situacao='enviado' ORDER BY v.id DESC LIMIT 1", tel);
const chamadoDe = (casalId) => um("SELECT * FROM chamados WHERE casal_id=? AND situacao='enviado' ORDER BY id DESC LIMIT 1", casalId);
function textoChamado(m) {
  return `Oi! Eu sou a ${cfg('assistente_nome')}, assistente virtual do *${cfg('produto_nome')}*. 💚\n\n*${m.nome}*, do número com final ${m.telefone.slice(-4)}, me passou o seu contato porque vocês dividem as contas e quer organizar o dinheiro junto com você.\n\n*Como funciona*\n• Cada um me conta o que gasta e o que recebe, por texto, áudio ou foto do cupom.\n• Eu somo tudo, lembro das contas e mostro quanto ainda dá para gastar.\n• O que for só seu fica *particular*: o outro vê o valor, nunca o detalhe.\n\nÉ tudo por aqui, sem baixar aplicativo, e você não paga nada. Nunca peço senha nem acesso ao seu banco.\n\n*Vamos começar?* Responda *sim* e eu já faço a primeira pergunta. Se não quiser ou se foi engano, responda *não* e eu não escrevo mais.`;
}
/* Confere e chama. Devolve { ok, texto } */
async function chamar(m, tel, rel) {
  const canais = require('./canais'); const c = dom.casal(m.casal_id); const nao = (texto, final) => ({ ok: false, final, texto });
  if (dom.parceiro(m)) return nao(`Você e ${dom.parceiro(m).nome} já estão conectados. Por enquanto, cada conta aceita duas pessoas.`, true);
  if (tel === m.telefone) return nao('Esse é o seu próprio número. Me mande o da outra pessoa, com DDD.');
  if (um('SELECT 1 FROM membros WHERE telefone=?', tel)) return nao(`O número ${bonito(tel)} já usa o ${cfg('produto_nome')} em outra conta. Confira se é esse mesmo ou me mande outro.`);
  if (um("SELECT 1 FROM chamados WHERE telefone=? AND situacao='recusado'", tel)) return nao('Essa pessoa pediu para eu não escrever. Se ela mudar de ideia, basta ela me chamar por aqui.', true);
  if (um("SELECT 1 FROM chamados WHERE casal_id=? AND telefone=? AND situacao='enviado' AND criado>=datetime('now','-3 days')", c.id, tel)) return nao(`Já mandei a mensagem para ${bonito(tel)}. Falta só a pessoa responder *sim*.`, true);
  if (um("SELECT COUNT(*) n FROM chamados WHERE casal_id=? AND criado>=datetime('now','-1 day')", c.id).n >= 3) return nao('Já chamei três números hoje. Amanhã eu tento outro.', true);
  const tem = await canais.temWhatsapp(tel); if (tem === false) return nao(`Conferi e o número ${bonito(tel)} *não tem WhatsApp*. Me mande de novo, com DDD, assim: _(41) 99999-0000_.`);
  rodar("UPDATE chamados SET situacao='trocado' WHERE casal_id=? AND situacao='enviado'", c.id); rodar('INSERT INTO chamados(casal_id,membro_id,telefone,relacao) VALUES(?,?,?,?)', c.id, m.id, tel, rel || null);
  canais.enfileirar(null, textoChamado(m), tel, 1);
  return { ok: true, texto: `📨 Pronto! ${tem ? 'Conferi o número e já' : 'Já'} mandei uma mensagem para *${bonito(tel)}* explicando tudo. Quando a pessoa aceitar, eu aviso você.` };
}
/* A pessoa chamada respondeu. Só entra na conta depois de aceitar: um número errado nunca vê os dados. */
async function respostaDoChamado(v, msg, tel) {
  const as = require('./assessor'); const canais = require('./canais'); const { interpretar } = require('./interprete'); const t = semAcento(msg.texto || '').replace(/[^a-z0-9\s?]/g, ' ').replace(/\s+/g, ' ').trim(); const c = dom.casal(v.casal_id); const quem = dom.membro(v.membro_id); const lido = interpretar(msg.texto || '', { hoje: D.hoje(c.fuso), moeda: c.moeda, contas: [], metas: [], proprias: [], aprendizado: [] }); const k = (lido.acoes[0] || {}).tipo;
  const entrar = () => { const m = dom.entrarNoCasal(c.convite, tel, msg.nome); rodar("UPDATE chamados SET situacao='aceito' WHERE id=?", v.id); rodar("UPDATE membros SET etapa='renda', ultima_entrada=datetime('now'), canal=?, destino=? WHERE id=?", msg.canal, msg.destino || tel, m.id); canais.enfileirar(quem, `💚 ${m.nome} aceitou e entrou. Agora vocês cuidam do dinheiro juntos.`); return dom.membro(m.id); };
  if (!dom.acessoAtivo(c) || dom.membros(c.id).length > 1) { rodar("UPDATE chamados SET situacao='trocado' WHERE id=?", v.id); return null; }
  if (/\b(nao conheco|engano|numero errado|quem e (esse|essa)|nao sei quem)\b/.test(t) || k === 'nao' || /^(nao|n|nunca|pare|para|sair|stop|nao quero.*|agora nao.*|nao tenho interesse.*)$/.test(t)) { rodar("UPDATE chamados SET situacao='recusado' WHERE id=?", v.id); canais.enfileirar(quem, `A pessoa do número ${bonito(tel)} respondeu que não quer participar${/engano|errado|conheco|sei quem/.test(t) ? ' e disse que pode ser engano. Confira o número' : ' agora'}. Você continua normalmente. Para chamar outra, mande *convidar*.`); return { telefone: tel, texto: 'Tudo bem, não escrevo mais. Desculpe o incômodo e um ótimo dia!' }; }
  if (k === 'sim' || /^(sim|quero|topo|vamos|bora|claro|pode|aceito|ok|beleza|com certeza|comecar)\b/.test(t)) { const m = entrar(); const r = as.comecar(m); rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,texto,externo) VALUES(?,?,?,?,?,?,?)', m.casal_id, m.id, tel, msg.canal, 'entrada', msg.texto, msg.externo || null); rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,texto) VALUES(?,?,?,?,?,?)', m.casal_id, m.id, tel, msg.canal, 'saida', r); return { membro: m, texto: r }; }
  if (['lancar', 'criar_conta'].includes(k)) { const m = entrar(); return { membro: m, texto: await as.responder(m, { texto: msg.texto, canal: msg.canal, externo: msg.externo }) }; }
  const n = v.respostas + 1; rodar('UPDATE chamados SET respostas=? WHERE id=?', n, v.id); if (n > 5) return { telefone: tel, texto: null };
  const duv = duvida(t); return { telefone: tel, texto: `${duv ? `${duv}\n\n` : `Eu ajudo você e ${quem.nome} a organizar o dinheiro por aqui, sem planilha e sem aplicativo. Cada um conta os seus gastos e eu faço as contas.\n\n`}Quer participar? Responda *sim* para começar ou *não* se preferir ficar de fora.` };
}

/* ---------- quem chama sem cadastro ---------- */
const dias = () => +cfg('teste_dias') || 0;
const podeTestar = (tel) => dias() > 0 && !um('SELECT 1 FROM avisos_enviados WHERE chave=?', `teste:${tel}`);
function chamada(tel) { return podeTestar(tel) ? `*Quer testar por ${dias()} dias, de graça?* Responda *quero* e a gente começa agora. Não pede cartão.` : cfg('link_venda') ? `*Para começar, é só entrar aqui:*\n${cfg('link_venda')}` : '*Quer começar?* Responda *quero* e a nossa equipe fala com você.'; }
function apresentacao(nome, tel) {
  return `Oi${nome ? `, ${nome}` : ''}! Que bom ter você aqui. 💚\nEu sou a ${cfg('assistente_nome')}, assistente virtual do *${cfg('produto_nome')}*, e cuido do dinheiro da sua casa aqui pelo WhatsApp.\n\nSabe quando o mês acaba e ninguém sabe para onde foi o dinheiro? Muitas vezes o que falta é só enxergar. É nisso que eu ajudo, só com você ou junto com quem divide as contas.\n\n*Você só me conta, do seu jeito*\n🎙️ Texto, áudio, foto do cupom, extrato ou fatura\n\n*E eu cuido do resto*\n💰 Mostro quanto ainda dá para gastar, por dia\n📌 Aviso das contas antes de vencer\n📊 Comparo as semanas e os meses e mostro onde o dinheiro escapa\n🎯 Ajudo a juntar para um sonho e a sair das dívidas\n💬 Dou um conselho por semana, com número\n👫 Ajudo o casal a conversar sobre dinheiro com calma\n🔒 Gasto particular fica particular\n📄 Entrego painel e planilha prontos\n\nNão tem aplicativo para baixar e eu nunca peço senha de banco.\n\n${chamada(tel)}\n\nSe tiver dúvida, pode perguntar.`;
}
function duvida(t) {
  if (/\b(robo|bot|humano|pessoa de verdade|inteligencia artificial|atendente|quem e voce|quem ta falando|quem fala)\b/.test(t)) return `Sou uma assistente virtual do ${cfg('produto_nome')}: leio o que você manda e faço as contas na hora, a qualquer hora do dia.`;
  if (/\b(seguro|seguranca|golpe|confiavel|confiar|senha|dados|privacidade|sigilo|fraude|banco)\b/.test(t)) return '🔒 Eu não entro no seu banco, não peço senha e não movimento dinheiro. Só guardo o que você me conta, e você pode baixar ou apagar tudo quando quiser. Gasto particular aparece para o outro só com o valor.';
  if (/\b(preco|valor|quanto custa|quanto e|custa|paga|pagar|mensalidade|plano|planos|gratis|gratuito|assinatura)\b/.test(t)) return cfg('venda_preco') ? `${cfg('venda_preco')}` : null;
  if (/\b(como funciona|como que funciona|o que (voce )?faz|o que e|do que se trata|explica|funciona|como usa|como uso)\b/.test(t)) return 'É simples:\n1. Você me diz quanto entra e quais são as contas fixas.\n2. A cada gasto, me manda na hora: _mercado 85_, um áudio ou a foto do cupom.\n3. Eu classifico, somo e digo quanto ainda dá para gastar.\n4. Toda semana você recebe um relatório com um conselho.';
  if (/\b(casado|casada|solteir\w+|sozinh\w+|filho|filha|marido|esposa|namorad\w+|familia)\b/.test(t)) return 'Funciona para uma pessoa sozinha e também para duas que dividem as contas: casal, pai e filho, irmãos. Cada um usa o próprio WhatsApp e a conta é uma só.';
  if (/\b(aplicativo|app|baixar|instalar|celular|computador)\b/.test(t)) return 'Não precisa baixar nada. É tudo nesta conversa, e quem quiser ver gráficos abre o painel pelo celular ou pelo computador.';
  return null;
}
const lead = (tel) => um('SELECT * FROM leads WHERE telefone=?', tel);
async function atender(msg, tel) {
  const ia = require('./ia'); const { interpretar } = require('./interprete'); let l = lead(tel); let texto = String(msg.texto || '').trim();
  if (!l) { rodar('INSERT INTO leads(telefone,nome,canal) VALUES(?,?,?)', tel, nomeDe(msg.nome) || null, msg.canal || null); l = lead(tel); }
  if (msg.externo && l.externo === msg.externo) return null;
  // no máximo 12 respostas por dia: dois robôs nunca ficam conversando
  const hoje = new Date().toISOString().slice(0, 10); const n = l.dia === hoje ? l.hoje + 1 : 1; const antes = JSON.parse(l.historico);
  const salvar = (resposta, situacao) => { rodar("UPDATE leads SET externo=?, dia=?, hoje=?, situacao=COALESCE(?,situacao), historico=?, ultima=datetime('now') WHERE telefone=?", msg.externo || null, hoje, n, situacao || null, JSON.stringify([...antes, { p: texto.slice(0, 400) || `[${msg.tipo}]` }, ...(resposta ? [{ a: resposta.slice(0, 400) }] : [])].slice(-12)), tel); return resposta ? { telefone: tel, texto: resposta } : null; };
  if (n > 12) return salvar(null);
  if (msg.tipo === 'audio' && msg.baixar && ia.ligada()) { try { const b = await msg.baixar(); texto = await ia.transcrever(b.buffer, b.mime, null, b.segundos); } catch (e) { registrar('erro', 'IA', e.message); } }
  const t = semAcento(texto).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); const primeira = !antes.length;
  const quer = /^(eu )?(quero|quero sim|sim|sim quero|bora|vamos|topo|aceito|comecar|vamos comecar|quero (testar|comecar|experimentar|participar|assinar|sim|fazer o teste).*|testar|teste|teste gratis|pode ser|claro|com certeza|ok|tenho interesse|gostei quero.*)$/.test(t);
  if (!primeira && quer) {
    if (podeTestar(tel)) { salvar('começou o teste', 'teste'); return { comecar: true }; }
    if (cfg('link_venda')) return salvar(`Que ótimo! ${chamada(tel)}\n\nAssim que confirmar, eu mesma chamo você por aqui.`, 'quer');
    return salvar('Que ótimo! Anotei o seu contato e a equipe vai falar com você por aqui.', 'quer');
  }
  if (/^(nao|n|nao quero|nao obrigad[oa]|sem interesse|nao tenho interesse|pare|parar|sair|foi engano|engano|numero errado)$/.test(t)) return salvar('Tudo bem! Se um dia quiser organizar o dinheiro da casa, é só me chamar aqui. Um abraço!', 'nao');
  if (primeira) return salvar(apresentacao(l.nome, tel), 'novo');
  const lido = interpretar(texto, { hoje: D.hoje('America/Sao_Paulo'), moeda: 'BRL', contas: [], metas: [], proprias: [], aprendizado: [] }); const a = lido.certeza === 'alta' && lido.acoes[0]; const g = a && a.tipo === 'lancar' && a.lancamentos[0];
  if (g) return salvar(`É assim mesmo que funciona! Eu anotaria:\n✅ *${g.descricao}*: ${fmt(g.valor)}\n\nE já diria quanto ainda dá para gastar no mês. ${chamada(tel)}`, 'conversa');
  const d = duvida(t); if (d) return salvar(`${d}\n\n${chamada(tel)}`, 'conversa');
  if (/\b(preco|valor|quanto|custa|pagar|mensalidade|planos?|gratis)\b/.test(t)) return salvar(`${podeTestar(tel) ? `Os primeiros ${dias()} dias são grátis e sem cartão. ` : ''}${cfg('link_venda') ? `O valor atualizado está aqui: ${cfg('link_venda')}` : 'O valor do plano a equipe informa para você antes de qualquer cobrança.'}${podeTestar(tel) ? '\n\nQuer testar? Responda *quero*.' : ''}`, 'conversa');
  if (ia.ligada() && l.ia < 30 && t.length > 2) { try { rodar('UPDATE leads SET ia=ia+1 WHERE telefone=?', tel); const r = await ia.vender(texto, antes, { nome: l.nome, chamada: chamada(tel) }); if (r) return salvar(r, 'conversa'); } catch (e) { registrar('erro', 'IA', e.message); } }
  return salvar(`Posso ajudar você a saber para onde vai o dinheiro, sem planilha e sem aplicativo. Você me conta os gastos por aqui e eu faço as contas.\n\n${chamada(tel)}`, 'conversa');
}
const limpar = () => { rodar("DELETE FROM leads WHERE ultima<datetime('now','-90 days')"); rodar("DELETE FROM chamados WHERE situacao<>'recusado' AND criado<datetime('now','-90 days')"); };
module.exports = { bonitoDe: bonito, lerTelefone, relacao, pendente, chamadoDe, chamar, respostaDoChamado, atender, podeTestar, apresentacao, limpar, nomeDe };
