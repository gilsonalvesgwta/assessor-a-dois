/* Avisos automáticos, no horário do casal. Cada aviso tem uma chave única: nunca sai duas vezes. */
const { createHash } = require('node:crypto');
const { um, todos, rodar, cfg, registrar, agoraSql, copiar } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const as = require('./assessor');
const canais = require('./canais');
const email = require('./email');
const hb = require('./habito');
const nov = require('./novidades');
const sino = require('./sino');
const nos = require('./nos');
const kt = require('./cartoes');
const cambio = require('./cambio');
const ent = require('./entradas');
const agd = require('./agenda');
const umaVez = (chave) => rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', chave).changes === 1;
function avisar(m, texto, assunto, prioridade = 2) {
  if (m.telefone) { canais.enfileirar(m, texto, null, prioridade); rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,tipo,texto) VALUES(?,?,?,?,?,?,?)', m.casal_id, m.id, m.telefone, cfg('canal'), 'saida', 'aviso', texto); }
  if (assunto && m.email && email.pronto()) email.enviar(m.email, assunto, texto).catch((e) => registrar('erro', 'e-mail', e.message));
}
/* ---------- cada pessoa no seu minuto ----------
   Quem escolheu 8h recebe entre 8h e 9h, num minuto sorteado que muda todo dia. Com muita gente no mesmo horário, a faixa cresce até 3 horas. */
const espalhar = { ligado: !process.env.SILENCIO };
let contagem = { em: 0, mapa: new Map() };
function pessoasNaHora(tipo, hora) {
  if (Date.now() - contagem.em > 600000 || !contagem.em) {
    const mapa = new Map(); const soma = (k, n) => mapa.set(k, (mapa.get(k) || 0) + n); const ativos = todos("SELECT id FROM casais WHERE status='ativo'").map((x) => dom.casal(x.id)).filter((c) => dom.acessoAtivo(c));
    for (const c of ativos) { const n = dom.membros(c.id).filter((m) => m.telefone).length; soma('todos', n); soma(`manha:${c.avisos.hora}`, n); soma(`noite:${c.avisos.hora_diario}`, n); soma(`semana:${c.reuniao_hora}`, n); } contagem = { em: Date.now(), mapa };
  }
  return contagem.mapa.get(`${tipo}:${hora}`) || contagem.mapa.get('todos') || 0;
}
const faixa = (pessoas, hora) => Math.min(Math.max(55, Math.ceil((pessoas * canais.intervalo() * 1.4) / 60)), 180, Math.max(55, (23 - hora) * 60));
const minutoDe = (m, tipo, dia, largura) => parseInt(createHash('sha256').update(`${m.id}|${tipo}|${dia}`).digest('hex').slice(0, 8), 16) % largura;
/* Já chegou o minuto desta pessoa? E faz pelo menos 20 minutos do último aviso dela? */
function naVez(m, tipo, p, hora, largura) {
  if (p.h < hora) return false; if (!espalhar.ligado) return true;
  if ((p.h - hora) * 60 + p.m < minutoDe(m, tipo, p.data, largura || faixa(pessoasNaHora(tipo, hora), hora))) return false;
  return !um("SELECT 1 FROM mensagens WHERE membro_id=? AND direcao='saida' AND tipo='aviso' AND criado>datetime('now','-20 minutes')", m.id);
}
const embaralhar = (xs) => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; };
function rodada() {
  try { require('./reparos').nomes(); } catch (e) { registrar('erro', 'reparo', e.message); }
  require('./reparos').dolar((m, t) => avisar(m, t, null, 1)).catch((e) => registrar('erro', 'reparo', e.message));
  try { nov.rodada((m, t) => { canais.enfileirar(m, t, null, 1); rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,tipo,texto) VALUES(?,?,?,?,?,?,?)', m.casal_id, m.id, m.telefone, cfg('canal'), 'saida', 'novidade', t); }); } catch (e) { registrar('erro', 'avisos', `novidades: ${e.message}`); }
  try { nos.entregar((m) => cfg('canal') !== 'meta' || (m.ultima_entrada && m.ultima_entrada > agoraSql(-23 * 3600)), (m, t) => { canais.enfileirar(m, t, null, 1); rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,tipo,texto) VALUES(?,?,?,?,?,?,?)', m.casal_id, m.id, m.telefone, cfg('canal'), 'saida', 'recado', '💛 Você recebeu um recado. Leia em *Nós dois*, no painel.'); }); } catch (e) { registrar('erro', 'avisos', `recados: ${e.message}`); }
  for (const l of todos('SELECT l.* FROM lembretes l WHERE enviado=0 AND quando<=?', agoraSql())) { rodar('UPDATE lembretes SET enviado=1 WHERE id=?', l.id); const c = dom.casal(l.casal_id); if (dom.acessoAtivo(c)) { const m = dom.membro(l.membro_id); avisar(m, `⏰ Lembrete: ${l.texto}`, null, 1); sino.por(m, { chave: `lembrete:${l.id}`, tipo: 'lembrete', titulo: 'Lembrete', texto: l.texto }); } }
  try { agd.rodada((m, t) => avisar(m, t, null, 1)); } catch (e) { registrar('erro', 'avisos', `agenda: ${e.message}`); }
  for (const { id } of embaralhar(todos("SELECT id FROM casais WHERE status='ativo'"))) { if (espalhar.ligado && canais.cheia()) break; try { doCasal(id); } catch (e) { registrar('erro', 'avisos', `casal ${id}: ${e.message}`); } }
}
function doCasal(id) {
  const c = dom.casal(id); if (!dom.acessoAtivo(c)) return; const p = D.partes(c.fuso); const hoje = p.data; const f = (v) => fmt(v, c.moeda); const a = c.avisos; const ms = dom.membros(id).filter((m) => (m.telefone || m.email) && !m.silenciado); if (!ms.length) return; const calado = new Set(ms.filter((m) => hb.ritmoDe(hb.silencio(m).dias) > 1).map((m) => m.id)); const pode = new Map(ms.map((m) => [m.id, m.lembretes ? hb.hojeRecebe(m) : null]));
  // de manhã: contas, quanto dá para gastar e uma dica, tudo numa mensagem só, para cada pessoa com WhatsApp
  if (p.h >= a.hora && p.h < a.hora + 4) {
    const o = !a.contas ? [] : dom.ocorrencias(id, D.somarDias(hoje, -1), D.somarDias(hoje, 10), 'despesa').filter((x) => !x.paga && (x.data === hoje || x.data === D.somarDias(hoje, -1) || (x.avisar > 0 && x.data === D.somarDias(hoje, x.avisar)))).concat(kt.emAberto(id).filter((x) => [-1, 0, 3].includes(D.diferenca(hoje, x.vence))).map((x) => ({ nome: `Fatura do ${x.cartao.nome}`.replace('do Cartão', 'do cartão'), valor: x.total, data: x.vence, membro_id: null })));
    const t = (m) => (o.length ? hb.contas(m, o, hoje, f) : '');
    const dono = o.length && o.every((x) => x.membro_id && x.membro_id === o[0].membro_id) ? o[0].membro_id : null;
    for (const m of ms) { const bom = a.manha && m.lembretes === 1 && pode.get(m.id) === 'normal'; const dele = !dono || dono === m.id ? t(m) : ''; if ((bom || dele) && naVez(m, 'manha', p, a.hora) && umaVez(`manha:${m.id}:${hoje}`)) avisar(m, bom ? hb.manha(m, [agd.deHoje(m), dele].filter(Boolean).join('\n\n')) : dele); }
  }
  const ja = (chave) => um('SELECT 1 FROM avisos_enviados WHERE chave=?', chave); // chave antiga, por casal
  const temUso = () => um('SELECT 1 FROM lancamentos WHERE casal_id=? AND data>=? LIMIT 1', id, D.somarDias(hoje, -7));
  if (a.semanal && D.diaSemana(hoje) === c.reuniao_dia && p.h >= c.reuniao_hora && p.h < c.reuniao_hora + 3 && !ja(`semana:${id}:${hoje}`) && temUso()) for (const m of ms) if (!calado.has(m.id) && naVez(m, 'semana', p, c.reuniao_hora) && umaVez(`semana-m:${m.id}:${hoje}`)) avisar(m, hb.abertura(m, hoje) + as.semanalTexto(m), 'A semana de vocês');
  if (a.mensal && +hoje.slice(8) === 1 && p.h >= 9 && p.h < 21) { const mes = D.somarMeses(hoje.slice(0, 7), -1); if (!ja(`mes:${id}:${mes}`) && um('SELECT 1 FROM lancamentos WHERE casal_id=? AND data LIKE ? LIMIT 1', id, mes + '%')) for (const m of ms) if (naVez(m, 'mes', p, 9, 180) && umaVez(`mes-m:${m.id}:${mes}`)) avisar(m, hb.abertura(m, hoje) + as.mensalTexto(m, mes), `O fechamento de ${D.nomeMes(mes)}`); }
  if (c.fe && c.jornada_inicio && p.h >= 7 && p.h < 11) { const n = D.diferenca(c.jornada_inicio, hoje) + 1; if (n >= 2 && n <= 7) for (const m of ms) if (!calado.has(m.id) && naVez(m, 'jornada', p, 7) && umaVez(`jornada:${m.id}:${n}`)) avisar(m, hb.abertura(m, hoje) + as.textoDia(m, n)); }
  // à noite: todos os cadastrados com acesso ativo, mesmo quem ainda não terminou as primeiras perguntas
  if (a.diario && p.h >= a.hora_diario && p.h < Math.min(24, a.hora_diario + 3)) for (const m of ms) {
    if (!m.telefone || !m.lembretes || !naVez(m, 'noite', p, a.hora_diario) || um("SELECT 1 FROM mensagens WHERE membro_id=? AND direcao='entrada' AND criado>=datetime('now','-3 minutes')", m.id)) continue; // no meio de uma conversa: espera
    const tom = pode.get(m.id); if (!tom) continue;
    if (umaVez(`noite:${m.id}:${hoje}`)) { if (tom === 'pergunta' && m.etapa !== 'inicio') { umaVez(`toque:${m.id}:${hoje}`); avisar(m, hb.pergunta(m)); } else { if (tom === 'pergunta') umaVez(`toque:${m.id}:${hoje}`); lembrar(m); } }
  }
  // quem tinha dinheiro de extrato somado na renda fica sabendo da mudança, uma vez
  if (p.h >= 9 && p.h < 21) for (const m of ms) if (m.telefone && um("SELECT 1 FROM lancamentos WHERE casal_id=? AND fora=1 AND data>=? LIMIT 1", id, hoje.slice(0, 7) + '-01') && naVez(m, 'mudou', p, 9, 180) && umaVez(`mudou-entradas:${m.id}`)) { const t = ent.avisoDaMudanca(m); if (t) avisar(m, t); }
  // o que parece contado duas vezes nas entradas: pergunta uma vez só
  if (p.h >= 10 && p.h < 18) { const s = ent.suspeitas(id)[0]; const m = s && ms.find((x) => x.telefone && pode.get(x.id) === 'normal' && !x.etapa && !dom.pendencia(x)); if (m && naVez(m, 'rep', p, 10, 180) && umaVez(`rep:${id}:${s.chave}`)) avisar(m, hb.abertura(m, hoje) + ent.perguntar(m)); }
  if (c.acesso_ate && c.origem === 'teste' && D.diferenca(hoje, c.acesso_ate) === 1 && p.h >= 10 && p.h < 21 && cfg('link_venda') && !ja(`fimteste:${id}`)) for (const m of ms) if (naVez(m, 'fimteste', p, 10, 180) && umaVez(`fimteste-m:${m.id}`)) avisar(m, hb.fimTeste(m, hoje, cfg('link_venda')));
}
/* Quem nunca conversou recebe a apresentação; os outros, o lembrete do dia */
function lembrar(m, prioridade = 2) { const t = m.etapa === 'inicio' ? as.comecar(m) : hb.noite(m); if (t) avisar(m, t, null, prioridade); return !!t; }
function diario() {
  const h = new Date().toISOString().slice(0, 10); if (!umaVez(`diario:${h}`)) return;
  rodar("DELETE FROM mensagens WHERE criado<datetime('now','-90 days')"); rodar("DELETE FROM fila WHERE situacao<>'fila' AND criado<datetime('now','-7 days')"); rodar("DELETE FROM registros WHERE criado<datetime('now','-30 days')"); rodar("DELETE FROM sessoes WHERE expira<datetime('now')"); rodar("DELETE FROM acessos WHERE expira<datetime('now')"); rodar("DELETE FROM avisos_enviados WHERE criado<datetime('now','-100 days') AND chave NOT LIKE 'teste:%' AND chave NOT LIKE 'semdupla:%' AND chave NOT LIKE 'mudou-entradas:%' AND chave NOT LIKE 'dicapainel:%' AND chave NOT LIKE 'novidade1:%' AND chave NOT LIKE 'novidadeautor:%' AND chave NOT LIKE 'reparo:%'"); require('./contatos').limpar(); rodar("DELETE FROM vendas WHERE criado<datetime('now','-400 days')");
  try { copiar(); } catch (e) { registrar('erro', 'cópia de segurança', e.message); }
}
function iniciar() { const t = () => { try { rodada(); diario(); canais.processarFila(); cambio.atualizar().catch((e) => registrar('erro', 'câmbio', e.message)); } catch (e) { registrar('erro', 'agendador', e.message); } }; setTimeout(t, 3000).unref(); setInterval(t, 30000).unref(); }
module.exports = { espalhar, faixa, minutoDe, naVez, lembrar, rodada, doCasal, iniciar, diario };
