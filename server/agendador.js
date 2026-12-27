/* Avisos automáticos, no horário do casal. Cada aviso tem uma chave única: nunca sai duas vezes. */
const { um, todos, rodar, cfg, registrar, agoraSql, copiar } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const as = require('./assessor');
const canais = require('./canais');
const email = require('./email');
const hb = require('./habito');
const cambio = require('./cambio');
const ent = require('./entradas');
const umaVez = (chave) => rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', chave).changes === 1;
function avisar(m, texto, assunto) {
  if (m.telefone) { canais.enfileirar(m, texto); rodar('INSERT INTO mensagens(casal_id,membro_id,telefone,canal,direcao,tipo,texto) VALUES(?,?,?,?,?,?,?)', m.casal_id, m.id, m.telefone, cfg('canal'), 'saida', 'aviso', texto); }
  if (assunto && m.email && email.pronto()) email.enviar(m.email, assunto, texto).catch((e) => registrar('erro', 'e-mail', e.message));
}
function rodada() {
  for (const l of todos('SELECT l.* FROM lembretes l WHERE enviado=0 AND quando<=?', agoraSql())) { rodar('UPDATE lembretes SET enviado=1 WHERE id=?', l.id); const c = dom.casal(l.casal_id); if (dom.acessoAtivo(c)) avisar(dom.membro(l.membro_id), `⏰ Lembrete: ${l.texto}`); }
  for (const { id } of todos("SELECT id FROM casais WHERE status='ativo'")) { try { doCasal(id); } catch (e) { registrar('erro', 'avisos', `casal ${id}: ${e.message}`); } }
}
function doCasal(id) {
  const c = dom.casal(id); if (!dom.acessoAtivo(c)) return; const p = D.partes(c.fuso); const hoje = p.data; const f = (v) => fmt(v, c.moeda); const a = c.avisos; const ms = dom.membros(id);
  // de manhã: contas, quanto dá para gastar e uma dica, tudo numa mensagem só, para cada pessoa com WhatsApp
  if (p.h >= a.hora && p.h < a.hora + 4) {
    const o = !a.contas ? [] : dom.ocorrencias(id, D.somarDias(hoje, -1), D.somarDias(hoje, 10), 'despesa').filter((x) => !x.paga && (x.data === hoje || x.data === D.somarDias(hoje, -1) || (x.avisar > 0 && x.data === D.somarDias(hoje, x.avisar))));
    const t = o.length ? `📌 *Contas para ficar de olho*\n${o.map((x) => `• ${x.nome}, ${f(x.valor)}: ${x.data === hoje ? '*vence hoje*' : x.data < hoje ? 'venceu ontem' : `vence ${D.amigavel(x.data, hoje)}`}`).join('\n')}\n\nQuando pagar, me diga: _paguei ${o[0].nome.toLowerCase()}_.` : '';
    const dono = o.length && o.every((x) => x.membro_id && x.membro_id === o[0].membro_id) ? o[0].membro_id : null;
    for (const m of ms) { const bom = a.manha && m.lembretes; const dele = !dono || dono === m.id ? t : ''; if ((bom || dele) && umaVez(`manha:${m.id}:${hoje}`)) avisar(m, bom ? hb.manha(m, dele) : dele); }
  }
  const temUso = () => um('SELECT 1 FROM lancamentos WHERE casal_id=? AND data>=? LIMIT 1', id, D.somarDias(hoje, -7));
  if (a.semanal && D.diaSemana(hoje) === c.reuniao_dia && p.h >= c.reuniao_hora && p.h < c.reuniao_hora + 3 && temUso() && umaVez(`semana:${id}:${hoje}`)) ms.forEach((m) => avisar(m, as.semanalTexto(m), 'A semana de vocês'));
  if (a.mensal && +hoje.slice(8) === 1 && p.h >= 9 && p.h < 21) { const mes = D.somarMeses(hoje.slice(0, 7), -1); if (um('SELECT 1 FROM lancamentos WHERE casal_id=? AND data LIKE ? LIMIT 1', id, mes + '%') && umaVez(`mes:${id}:${mes}`)) ms.forEach((m) => avisar(m, as.mensalTexto(m, mes), `O fechamento de ${D.nomeMes(mes)}`)); }
  if (c.fe && c.jornada_inicio && p.h >= 7 && p.h < 11) { const n = D.diferenca(c.jornada_inicio, hoje) + 1; if (n >= 2 && n <= 7) ms.forEach((m) => { if (umaVez(`jornada:${m.id}:${n}`)) avisar(m, as.textoDia(m, n)); }); }
  // à noite: todos os cadastrados com acesso ativo, mesmo quem ainda não terminou as primeiras perguntas
  if (a.diario && p.h >= a.hora_diario && p.h < Math.min(24, a.hora_diario + 3)) for (const m of ms) {
    if (!m.telefone || !m.lembretes || um("SELECT 1 FROM mensagens WHERE membro_id=? AND direcao='entrada' AND criado>=datetime('now','-3 minutes')", m.id)) continue; // no meio de uma conversa: espera
    if (umaVez(`noite:${m.id}:${hoje}`)) lembrar(m);
  }
  // quem tinha dinheiro de extrato somado na renda fica sabendo da mudança, uma vez
  if (p.h >= 8 && p.h < 21) for (const m of ms) if (m.telefone && um("SELECT 1 FROM lancamentos WHERE casal_id=? AND fora=1 AND data>=? LIMIT 1", id, hoje.slice(0, 7) + '-01') && umaVez(`mudou-entradas:${m.id}`)) { const t = ent.avisoDaMudanca(m); if (t) avisar(m, t); }
  // o que parece contado duas vezes nas entradas: pergunta uma vez só
  if (p.h >= 10 && p.h < 18) { const s = ent.suspeitas(id)[0]; const m = s && ms.find((x) => x.telefone && x.lembretes && !x.etapa && !dom.pendencia(x)); if (m && umaVez(`rep:${id}:${s.chave}`)) avisar(m, ent.perguntar(m)); }
  if (a.incentivo && !a.diario && p.h === 19) { const u = um('SELECT MAX(criado) c FROM lancamentos WHERE casal_id=?', id).c; if (u && u < agoraSql(-3 * 86400) && u > agoraSql(-10 * 86400) && umaVez(`incentivo:${id}:${u.slice(0, 10)}`)) ms.slice(0, 1).forEach((m) => avisar(m, `Oi, ${m.nome}! Faz alguns dias que vocês não anotam nada. Me conte de uma vez só, num áudio: o que lembrar já ajuda.`)); }
  if (c.acesso_ate && c.origem === 'teste' && D.diferenca(hoje, c.acesso_ate) === 1 && p.h >= 10 && cfg('link_venda') && umaVez(`fimteste:${id}`)) ms.forEach((m) => avisar(m, `${m.nome}, o teste de vocês termina amanhã. Para continuar de onde pararam: ${cfg('link_venda')}`));
}
/* Quem nunca conversou recebe a apresentação; os outros, o lembrete do dia */
function lembrar(m) { const t = m.etapa === 'inicio' ? as.comecar(m) : hb.noite(m); if (t) avisar(m, t); return !!t; }
function diario() {
  const h = new Date().toISOString().slice(0, 10); if (!umaVez(`diario:${h}`)) return;
  rodar("DELETE FROM mensagens WHERE criado<datetime('now','-90 days')"); rodar("DELETE FROM fila WHERE situacao<>'fila' AND criado<datetime('now','-7 days')"); rodar("DELETE FROM registros WHERE criado<datetime('now','-30 days')"); rodar("DELETE FROM sessoes WHERE expira<datetime('now')"); rodar("DELETE FROM acessos WHERE expira<datetime('now')"); rodar("DELETE FROM avisos_enviados WHERE criado<datetime('now','-100 days') AND chave NOT LIKE 'teste:%' AND chave NOT LIKE 'semdupla:%' AND chave NOT LIKE 'mudou-entradas:%' AND chave NOT LIKE 'dicapainel:%'"); require('./contatos').limpar(); rodar("DELETE FROM vendas WHERE criado<datetime('now','-400 days')");
  try { copiar(); } catch (e) { registrar('erro', 'cópia de segurança', e.message); }
}
function iniciar() { const t = () => { try { rodada(); diario(); canais.processarFila(); cambio.atualizar().catch((e) => registrar('erro', 'câmbio', e.message)); } catch (e) { registrar('erro', 'agendador', e.message); } }; setTimeout(t, 3000).unref(); setInterval(t, 30000).unref(); }
module.exports = { lembrar, rodada, doCasal, iniciar, diario };
