/* WhatsApp: Evolution API (QR code) ou API oficial da Meta. A resposta passa por uma fila com novas tentativas. */
const { um, todos, rodar, cfg, registrar, agoraSql } = require('./db');
const { igual, hmac, derivar } = require('./cripto');
const { canonico } = require('./telefone');
const rede = { fetch: (...a) => fetch(...a) };
const MAX = 15 * 1024 * 1024;

async function chamar(url, op = {}) {
  const r = await rede.fetch(url, { ...op, signal: AbortSignal.timeout(30000) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  if (!r.ok) throw new Error(`${r.status} ${(j && (j.error?.message || j.response?.message || j.message)) ? JSON.stringify(j.error?.message || j.response?.message || j.message) : t.slice(0, 200)}`);
  return j;
}
/* ---- Evolution ---- */
const evo = (caminho, corpo, metodo) => { const base = cfg('evolution_url').replace(/\/+$/, ''); if (!base || !cfg('evolution_chave')) throw new Error('Preencha o endereço e a chave da Evolution.'); return chamar(base + caminho, { method: metodo || (corpo ? 'POST' : 'GET'), headers: { apikey: cfg('evolution_chave'), 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined }); };
const inst = () => encodeURIComponent(cfg('evolution_instancia'));
const segredoEvolution = () => derivar('webhook-evolution');
const webhookEvolution = () => ({ enabled: true, url: `${process.env.PUBLIC_URL || 'http://localhost:3000'}/webhook/evolution/${segredoEvolution()}`, byEvents: false, base64: false, events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'] });
async function conectarEvolution() {
  try { await evo(`/instance/connectionState/${inst()}`); await evo(`/webhook/set/${inst()}`, { webhook: webhookEvolution() }); }
  catch (e) { if (!/^404/.test(e.message)) throw e; await evo('/instance/create', { instanceName: cfg('evolution_instancia'), integration: 'WHATSAPP-BAILEYS', qrcode: false, groupsIgnore: true, rejectCall: true, msgCall: 'Eu só converso por mensagem. Me mande um texto ou áudio.', webhook: webhookEvolution() }); }
  const s = await situacao(); if (s.conectado) return s;
  const q = await evo(`/instance/connect/${inst()}`); return { conectado: false, qr: q.base64 || (q.qrcode && q.qrcode.base64) || null, codigo: q.pairingCode || null };
}
async function situacao() {
  if (cfg('canal') === 'meta') { if (!cfg('meta_token') || !cfg('meta_phone_id')) return { conectado: false, motivo: 'Preencha o token e o ID do número.' }; const j = await chamar(`https://graph.facebook.com/${cfg('meta_versao')}/${cfg('meta_phone_id')}?fields=display_phone_number,verified_name,quality_rating`, { headers: { Authorization: `Bearer ${cfg('meta_token')}` } }); return { conectado: true, numero: j.display_phone_number, nome: j.verified_name, qualidade: j.quality_rating }; }
  const j = await evo(`/instance/connectionState/${inst()}`); const st = (j.instance && j.instance.state) || j.state; return { conectado: st === 'open', estado: st };
}
/* Lê o aviso da Evolution e devolve mensagens no formato do assessor */
function lerEvolution(corpo) {
  if (!/messages[._]upsert/i.test(corpo.event || '')) return [];
  if (corpo.instance && corpo.instance !== cfg('evolution_instancia')) return [];
  return [].concat(corpo.data || []).map((d) => {
    const k = d.key || {}; const jid = k.remoteJid || ''; if (k.fromMe || /@(g\.us|broadcast|newsletter)/.test(jid)) return null;
    const real = /@lid$/.test(jid) ? (k.remoteJidAlt || k.senderPn || d.senderPn || '') : jid; if (!real) { registrar('erro', 'WhatsApp', 'Mensagem sem número (só o código @lid). Atualize a Evolution.'); return null; }
    let msg = d.message || {}; msg = msg.ephemeralMessage?.message || msg.viewOnceMessageV2?.message || msg.documentWithCaptionMessage?.message || msg;
    const base = { canal: 'evolution', telefone: real, destino: canonico(real), nome: d.pushName, externo: k.id ? `evo:${k.id}` : null }; const cx = msg.extendedTextMessage?.contextInfo || msg.audioMessage?.contextInfo || msg.imageMessage?.contextInfo || d.contextInfo; const qm = cx?.quotedMessage; if (qm) base.citada = qm.conversation || qm.extendedTextMessage?.text || qm.imageMessage?.caption || '';
    if (msg.audioMessage || msg.imageMessage || msg.documentMessage) {
      const x = msg.audioMessage || msg.imageMessage || msg.documentMessage; const tipo = msg.audioMessage ? 'audio' : msg.imageMessage ? 'imagem' : 'documento';
      if (+(x.fileLength?.low ?? x.fileLength ?? 0) > MAX) return { ...base, tipo: 'texto', texto: '[arquivo grande demais]' };
      return { ...base, tipo, texto: x.caption || '', baixar: async () => { let b64 = msg.base64 || d.base64; let mime = x.mimetype; if (!b64) { const j = await evo(`/chat/getBase64FromMediaMessage/${inst()}`, { message: { key: { id: k.id } }, convertToMp4: false }); b64 = j.base64; mime = j.mimetype || mime; } return { buffer: Buffer.from(b64, 'base64'), mime: mime || '', nome: x.fileName, segundos: x.seconds }; } };
    }
    const ct = msg.contactMessage || (msg.contactsArrayMessage && (msg.contactsArrayMessage.contacts || [])[0]); if (ct) { const v = String(ct.vcard || ''); const n = (v.match(/waid=(\d+)/) || [])[1] || (v.match(/TEL[^:]*:([+\d\s().-]+)/) || [])[1]; return n ? { ...base, tipo: 'texto', texto: `+${n.replace(/\D/g, '')}` } : null; }
    const texto = msg.conversation || msg.extendedTextMessage?.text || msg.buttonsResponseMessage?.selectedDisplayText || msg.listResponseMessage?.title; return texto ? { ...base, tipo: 'texto', texto } : null;
  }).filter(Boolean);
}
/* ---- Meta ---- */
const tokenVerificacao = () => derivar('verificacao-meta').slice(0, 24);
function assinaturaMeta(raw, cab) { const s = cfg('meta_app_secret'); return !!s && !!cab && igual(cab, 'sha256=' + hmac(s, raw)); }
function lerMeta(corpo) {
  const r = [];
  for (const e of corpo.entry || []) for (const ch of e.changes || []) {
    const v = ch.value || {}; if (v.metadata && v.metadata.phone_number_id !== cfg('meta_phone_id')) continue;
    for (const s of v.statuses || []) if (s.status === 'failed') registrar('erro', 'WhatsApp', `Meta não entregou: ${s.errors?.[0]?.title || ''} ${s.errors?.[0]?.message || ''}`);
    for (const m of v.messages || []) {
      const base = { canal: 'meta', telefone: m.from, destino: m.from, nome: v.contacts?.[0]?.profile?.name, externo: `meta:${m.id}` }; if (m.context?.id) base.citada = (um('SELECT texto FROM mensagens WHERE externo=?', `meta:${m.context.id}`) || {}).texto || ''; const x = m.audio || m.image || m.document;
      if (x) r.push({ ...base, tipo: m.audio ? 'audio' : m.image ? 'imagem' : 'documento', texto: x.caption || '', baixar: async () => { const h = { Authorization: `Bearer ${cfg('meta_token')}` }; const i = await chamar(`https://graph.facebook.com/${cfg('meta_versao')}/${x.id}`, { headers: h }); if (i.file_size > MAX) throw new Error('arquivo grande demais'); const a = await rede.fetch(i.url, { headers: h, signal: AbortSignal.timeout(30000) }); if (!a.ok) throw new Error(`mídia ${a.status}`); return { buffer: Buffer.from(await a.arrayBuffer()), mime: i.mime_type || x.mime_type, nome: x.filename }; } });
      else { const cn = m.contacts?.[0]?.phones?.[0]; const texto = (cn && `+${String(cn.wa_id || cn.phone).replace(/\D/g, '')}`) || m.text?.body || m.button?.text || m.interactive?.button_reply?.title; if (texto) r.push({ ...base, tipo: 'texto', texto }); }
    }
  }
  return r;
}
/* ---- envio ---- */
/* Documento com legenda. Na API oficial o arquivo sobe primeiro e a mensagem leva o código dele */
async function enviarArquivo(destino, texto, membro, a) {
  if (cfg('canal') === 'meta') {
    if (membro && !(membro.ultima_entrada && membro.ultima_entrada > agoraSql(-23.9 * 3600))) throw new Error('Fora das 24 horas a API oficial não aceita arquivo.');
    const base = `https://graph.facebook.com/${cfg('meta_versao')}/${cfg('meta_phone_id')}`; const h = { Authorization: `Bearer ${cfg('meta_token')}` }; const fd = new FormData(); fd.append('messaging_product', 'whatsapp'); fd.append('type', a.mime); fd.append('file', new Blob([a.buffer], { type: a.mime }), a.nome);
    const s = await chamar(`${base}/media`, { method: 'POST', headers: h, body: fd }); return chamar(`${base}/messages`, { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to: destino, type: 'document', document: { id: s.id, filename: a.nome, caption: texto.slice(0, 1024) } }) });
  }
  return evo(`/message/sendMedia/${inst()}`, { number: destino, mediatype: 'document', mimetype: a.mime, fileName: a.nome, caption: texto, media: a.buffer.toString('base64') });
}
async function enviarAgora(telefone, texto, membro, arquivo = null) {
  const destino = (membro && membro.canal === cfg('canal') && membro.destino) || telefone;
  if (cfg('canal') === 'meta') {
    if (!cfg('meta_token') || !cfg('meta_phone_id')) throw new Error('API oficial sem token ou ID do número.');
    if (arquivo) return enviarArquivo(destino, texto, membro, arquivo);
    const aberta = !membro || (membro.ultima_entrada && membro.ultima_entrada > agoraSql(-23.9 * 3600));
    // fora das 24 h a Meta só aceita modelo aprovado: {{1}} nome, {{2}} aviso em uma linha
    const corpo = aberta ? { type: 'text', text: { body: texto.slice(0, 4096), preview_url: false } } : { type: 'template', template: { name: cfg('meta_modelo'), language: { code: cfg('meta_idioma') }, components: [{ type: 'body', parameters: [{ type: 'text', text: membro.nome }, { type: 'text', text: texto.replace(/\*/g, '').replace(/\s*\n+\s*/g, ' | ').replace(/\s{2,}/g, ' ').slice(0, 900) }] }] } };
    return chamar(`https://graph.facebook.com/${cfg('meta_versao')}/${cfg('meta_phone_id')}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${cfg('meta_token')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to: destino, ...corpo }) });
  }
  if (arquivo) return enviarArquivo(destino, texto, membro, arquivo);
  return evo(`/message/sendText/${inst()}`, { number: destino, text: texto, linkPreview: false });
}
/* true, false ou null quando não dá para saber (API oficial ou Evolution fora do ar) */
async function temWhatsapp(tel) {
  if (cfg('canal') !== 'evolution') return null;
  try { const r = await evo(`/chat/whatsappNumbers/${inst()}`, { numbers: [tel] }); const x = Array.isArray(r) ? r[0] : null; return x && typeof x.exists === 'boolean' ? x.exists : null; } catch (e) { registrar('erro', 'WhatsApp', `Não conferiu o número: ${e.message}`); return null; }
}
/* prioridade 0: resposta a quem está conversando, sai na hora. 1: lembrete com hora marcada e convite. 2: avisos automáticos */
/* arquivo: só o pedido do relatório (período e pessoa); o PDF é feito na hora de enviar */
function enfileirar(membro, texto, telefone, prioridade = 0, arquivo = null) {
  const tel = telefone || (membro && membro.telefone); if (!tel || !texto) return;
  rodar('INSERT INTO fila(membro_id,telefone,texto,prioridade,arquivo) VALUES(?,?,?,?,?)', membro ? membro.id : null, tel, texto, prioridade, arquivo ? JSON.stringify(arquivo) : null); setImmediate(processarFila);
}
/* Ritmo dos avisos: um de cada vez, com intervalo sorteado e uma pausa maior de tempos em tempos. As respostas nunca esperam por eles. */
const ritmo = { ligado: !process.env.SILENCIO, agora: () => Date.now(), livre: 0, livre1: 0, seguidos: 0, falhas: 0, pausaEm: 15 };
const entre = (a, b) => a + Math.random() * (b - a);
const intervalo = () => Math.min(300, Math.max(20, +cfg('aviso_intervalo') || 40));
function marcarRitmo(ok) {
  if (!ritmo.ligado) return; const t = ritmo.agora(); const oficial = cfg('canal') === 'meta'; const s = intervalo();
  ritmo.falhas = ok ? 0 : ritmo.falhas + 1; ritmo.seguidos += 1; let espera = oficial ? entre(1, 3) : entre(s * 0.6, s * 1.5);
  if (!oficial && ritmo.seguidos >= ritmo.pausaEm) { ritmo.seguidos = 0; ritmo.pausaEm = Math.round(entre(12, 20)); espera += entre(90, 210); }
  if (ritmo.falhas >= 3) { espera = 600; if (ritmo.falhas === 3) registrar('erro', 'WhatsApp', 'Três avisos seguidos falharam. Parei os avisos por 10 minutos; confira se o número está conectado.'); }
  ritmo.livre = t + espera * 1000; ritmo.livre1 = t + (ritmo.falhas >= 3 ? 600 : oficial ? 1 : entre(8, 20)) * 1000;
}
function proximo() {
  const pega = (p) => um("SELECT * FROM fila WHERE situacao='fila' AND proxima<=datetime('now') AND prioridade=? ORDER BY id LIMIT 1", p); const x = pega(0); if (x) return { x };
  const t = ritmo.agora(); const a = pega(1); if (a && t >= ritmo.livre1) return { x: a }; const b = pega(2); if (b && !a && t >= ritmo.livre) return { x: b };
  return { espera: a ? ritmo.livre1 - t : b ? ritmo.livre - t : 0 };
}
let ocupado = false; let relogio = null;
async function processarFila() {
  if (ocupado) return; ocupado = true;
  try {
    for (;;) {
      const { x, espera } = proximo();
      if (!x) { if (espera > 0) { clearTimeout(relogio); relogio = setTimeout(processarFila, Math.min(espera + 50, 60000)); relogio.unref(); } break; }
      const m = x.membro_id ? um('SELECT * FROM membros WHERE id=?', x.membro_id) : null; let ok = true;
      try { await enviarAgora(x.telefone, x.texto, m, x.arquivo && m ? require('./relatorio').montar(m, JSON.parse(x.arquivo)) : null); rodar("UPDATE fila SET situacao='enviada', texto='', arquivo=NULL, erro=NULL WHERE id=?", x.id); }
      catch (e) { ok = false; const n = x.tentativas + 1; const fim = n >= 5;
        // o arquivo não foi: na segunda falha vai o link para baixar, em vez de deixar a pessoa esperando
        if (x.arquivo && m && n === 2) { rodar("UPDATE fila SET arquivo=NULL, tentativas=0, erro=?, texto=? WHERE id=?", e.message.slice(0, 300), `📄 Não consegui mandar o arquivo por aqui. Abra o painel e toque em *Relatório › Baixar PDF*:\n${require('./dominio').linkPainel(m)}`, x.id); registrar('erro', 'WhatsApp', `PDF não foi, mandei o link: ${e.message}`); continue; }
        rodar('UPDATE fila SET tentativas=?, situacao=?, erro=?, proxima=? WHERE id=?', n, fim ? 'falhou' : 'fila', e.message.slice(0, 300), agoraSql([10, 60, 300, 1200][n - 1] || 0), x.id); if (n === 1 || fim) registrar('erro', 'WhatsApp', `Envio falhou (tentativa ${n}): ${e.message}`); }
      if (x.prioridade) marcarRitmo(ok);
      if (cfg('canal') === 'evolution') await new Promise((pronto) => setTimeout(pronto, process.env.SILENCIO ? 0 : 700 + Math.random() * 900));
    }
  } finally { ocupado = false; }
}
/* Avisos ainda não tentados: com três na espera, os próximos nem são escritos, e o texto sai sempre com os números do momento */
const cheia = () => um("SELECT COUNT(*) n FROM fila WHERE situacao='fila' AND prioridade=2 AND tentativas=0").n >= 3;
async function tratar(mensagens) {
  const { receber } = require('./assessor');
  for (const msg of mensagens) receber(msg).then((r) => { if (r && r.texto) enfileirar(r.membro || null, r.texto, r.telefone, 0, r.arquivo); }).catch((e) => registrar('erro', 'conversa', e.stack || e.message));
}
module.exports = { ritmo, proximo, marcarRitmo, intervalo, cheia, temWhatsapp, rede, conectarEvolution, situacao, lerEvolution, lerMeta, assinaturaMeta, tokenVerificacao, segredoEvolution, enviarAgora, enviarArquivo, enfileirar, processarFila, tratar };
