const fs = require('fs');
const { um, todos, rodar, cfg, gravarCfg, SECRETAS, PADRAO, copiar, agoraSql, registrar } = require('./db');
const { HttpError, json, send, parseCookies, clientIp, rateLimit } = require('./http');
const { token, hash, igual, derivar } = require('./cripto');
const { bonito, canonico } = require('./telefone');
const D = require('./datas'); const dom = require('./dominio'); const as = require('./assessor'); const canais = require('./canais'); const ia = require('./ia'); const email = require('./email');
const cookie = (v, h) => `admin=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${h * 3600}${(process.env.PUBLIC_URL || '').startsWith('https') ? '; Secure' : ''}`;
const base = () => process.env.PUBLIC_URL || 'http://localhost:3000';

module.exports = (r) => {
  const rota = (metodo, caminho, fn) => r[metodo](caminho, async (req, res, params) => {
    const t = parseCookies(req).admin; if (!t || !um('SELECT 1 FROM sessoes WHERE hash=? AND admin=1 AND expira>?', hash(t), agoraSql())) throw new HttpError(401, 'Entre de novo.');
    const out = await fn({ params, corpo: metodo === 'get' ? {} : await json(req), res }); if (out !== undefined) send(res, 200, out);
  });
  r.post('/api/admin/entrar', async (req, res) => {
    rateLimit('adm:' + clientIp(req), 8, 600000); const b = await json(req); const e = process.env.ADMIN_EMAIL || ''; const s = process.env.ADMIN_PASSWORD || '';
    if (!e || s.length < 8) throw new HttpError(503, 'Defina ADMIN_EMAIL e ADMIN_SENHA (mínimo 8 caracteres) na stack.');
    const a = igual(String(b.email || '').trim().toLowerCase(), e.trim().toLowerCase()); const p = igual(b.senha || '', s); if (!a || !p) throw new HttpError(401, 'E-mail ou senha incorretos.');
    const t = token(); rodar('INSERT INTO sessoes(hash,admin,expira) VALUES(?,1,?)', hash(t), agoraSql(12 * 3600)); res.setHeader('Set-Cookie', cookie(t, 12)); send(res, 200, { ok: true });
  });
  r.post('/api/admin/sair', (req, res) => { const t = parseCookies(req).admin; if (t) rodar('DELETE FROM sessoes WHERE hash=?', hash(t)); res.setHeader('Set-Cookie', cookie('', 0)); send(res, 200, { ok: true }); });

  rota('get', '/api/admin/visao', () => {
    const casais = todos('SELECT * FROM casais').map((c) => ({ ...c, ativo: dom.acessoAtivo(c) })); const n = (s, ...p) => um(s, ...p).n;
    return { produto: cfg('produto_nome'), casais: casais.length, ativos: casais.filter((c) => c.ativo).length, testes: casais.filter((c) => c.ativo && c.origem === 'teste').length, completos: n('SELECT COUNT(*) n FROM (SELECT casal_id FROM membros GROUP BY casal_id HAVING COUNT(*)=2)'), usaram_7d: n("SELECT COUNT(DISTINCT casal_id) n FROM mensagens WHERE direcao='entrada' AND criado>=datetime('now','-7 days')"), recebidas_30d: n("SELECT COUNT(*) n FROM mensagens WHERE direcao='entrada' AND canal<>'painel' AND criado>=datetime('now','-30 days')"), enviadas_30d: n("SELECT COUNT(*) n FROM mensagens WHERE direcao='saida' AND canal<>'painel' AND criado>=datetime('now','-30 days')"), ia_30d: um("SELECT COALESCE(SUM(custo_usd),0) n FROM uso_ia WHERE criado>=datetime('now','-30 days')").n, fila: n("SELECT COUNT(*) n FROM fila WHERE situacao='fila'"), falhas: n("SELECT COUNT(*) n FROM fila WHERE situacao='falhou' AND criado>=datetime('now','-7 days')"),
      por_dia: todos("SELECT date(criado,'-3 hours') dia, COUNT(*) n FROM mensagens WHERE direcao='entrada' AND criado>=datetime('now','-13 days') GROUP BY dia ORDER BY dia"), registros: todos('SELECT * FROM registros ORDER BY id DESC LIMIT 12'),
      passos: { numero: !!cfg('whatsapp_numero'), canal: cfg('canal') === 'meta' ? !!(cfg('meta_token') && cfg('meta_phone_id') && cfg('meta_app_secret')) : !!(cfg('evolution_url') && cfg('evolution_chave')), ia: ia.ligada(), greenn: !!cfg('greenn_produtos'), email: email.pronto() } };
  });
  rota('get', '/api/admin/casais', () => ({ itens: todos('SELECT * FROM casais ORDER BY id DESC').map((c) => ({ id: c.id, nome: c.nome, origem: c.origem, status: c.status, acesso_ate: c.acesso_ate, ativo: dom.acessoAtivo(c), moeda: c.moeda, criado: c.criado, convite: dom.membros(c.id).length < 2 ? c.convite : null, pessoas: dom.membros(c.id).map((m) => ({ id: m.id, nome: m.nome, telefone: bonito(m.telefone), email: m.email, etapa: m.etapa, ultima: m.ultima_entrada })), mensagens_30d: um("SELECT COUNT(*) n FROM mensagens WHERE casal_id=? AND canal<>'painel' AND criado>=datetime('now','-30 days')", c.id).n, ia_30d: um("SELECT COALESCE(SUM(custo_usd),0) n FROM uso_ia WHERE casal_id=? AND criado>=datetime('now','-30 days')", c.id).n })) }));
  rota('post', '/api/admin/casais', ({ corpo }) => { if (corpo.acesso_ate && !D.valida(corpo.acesso_ate)) throw new HttpError(422, 'Data inválida.'); const usd = corpo.moeda === 'USD'; const c = dom.criarCasal({ nome: corpo.nome, telefone: corpo.telefone, email: corpo.email, moeda: usd ? 'USD' : 'BRL', fuso: usd ? 'America/New_York' : 'America/Sao_Paulo', acesso_ate: corpo.acesso_ate || null }); const m = dom.membros(c.id)[0]; if (corpo.avisar && m.telefone) { rodar("UPDATE membros SET etapa='renda' WHERE id=?", m.id); canais.enfileirar(m, as.boasVindas(m)); } return { id: c.id, link: dom.linkPainel(m) }; });
  rota('patch', '/api/admin/casais/:id', ({ params, corpo }) => { if (corpo.status && ['ativo', 'bloqueado'].includes(corpo.status)) rodar('UPDATE casais SET status=? WHERE id=?', corpo.status, params.id); if (corpo.acesso_ate !== undefined) { if (corpo.acesso_ate && !D.valida(corpo.acesso_ate)) throw new HttpError(422, 'Data inválida.'); rodar('UPDATE casais SET acesso_ate=? WHERE id=?', corpo.acesso_ate || null, params.id); } return { ok: true }; });
  rota('delete', '/api/admin/casais/:id', ({ params, corpo }) => { if (corpo.confirmar !== 'APAGAR') throw new HttpError(422, 'Digite APAGAR para confirmar.'); rodar('DELETE FROM casais WHERE id=?', params.id); return { ok: true }; });
  rota('get', '/api/admin/interesses', () => ({ itens: todos('SELECT i.*, c.nome casal, c.moeda FROM interesses i JOIN casais c ON c.id=i.casal_id ORDER BY i.id DESC LIMIT 300').map((x) => ({ ...x, zap: x.telefone, telefone: bonito(x.telefone) })) }));
  rota('patch', '/api/admin/interesses/:id', ({ params, corpo }) => { if (!['novo', 'conversando', 'fechou', 'nao'].includes(corpo.situacao)) throw new HttpError(422, 'Situação inválida.'); rodar('UPDATE interesses SET situacao=? WHERE id=?', corpo.situacao, params.id); return { ok: true }; });
  rota('post', '/api/admin/casais/:id/zerar', ({ params, corpo }) => { if (corpo.confirmar !== 'ZERAR') throw new HttpError(422, 'Digite ZERAR para confirmar.'); if (!um('SELECT 1 FROM casais WHERE id=?', params.id)) throw new HttpError(404, 'Casal não encontrado.'); dom.zerar(+params.id, corpo.tudo === true); return { ok: true }; });
  rota('patch', '/api/admin/membros/:id', ({ params, corpo }) => { const t = canonico(corpo.telefone); if (!t) throw new HttpError(422, 'WhatsApp inválido.'); if (um('SELECT 1 FROM membros WHERE telefone=? AND id<>?', t, params.id)) throw new HttpError(422, 'Esse número já está em uso.'); rodar('UPDATE membros SET telefone=?, destino=NULL, canal=NULL WHERE id=?', t, params.id); rodar('DELETE FROM sessoes WHERE membro_id=?', params.id); return { ok: true }; });

  rota('get', '/api/admin/config', () => { const v = {}; for (const k of Object.keys(PADRAO)) v[k] = cfg(k); const secretas = {}; for (const k of SECRETAS) secretas[k] = !!cfg(k); return { valores: v, secretas, enderecos: { greenn: `${base()}/webhook/greenn/${derivar('webhook-greenn')}`, meta: `${base()}/webhook/meta`, meta_verificacao: canais.tokenVerificacao() } }; });
  rota('put', '/api/admin/config', ({ corpo }) => {
    for (const [k, v] of Object.entries(corpo)) { if (!(k in PADRAO) && !SECRETAS.has(k)) continue; if (SECRETAS.has(k) && v === '') continue; // vazio mantém a senha gravada
      if (/_url$/.test(k) && v && !/^https?:\/\//.test(v)) throw new HttpError(422, 'Os endereços precisam começar com https://'); if (k === 'canal' && !['evolution', 'meta'].includes(v)) continue; if (['whatsapp_numero', 'oferta_whatsapp'].includes(k) && v && !canonico(v)) throw new HttpError(422, 'Número do WhatsApp inválido.'); gravarCfg(k, String(v).trim()); }
    return { ok: true };
  });
  const tentar = async (fn) => { try { return await fn(); } catch (e) { throw new HttpError(422, e.message); } };
  rota('get', '/api/admin/whatsapp', async () => { try { return await canais.situacao(); } catch (e) { return { conectado: false, motivo: e.message }; } });
  rota('post', '/api/admin/whatsapp/conectar', () => tentar(canais.conectarEvolution));
  rota('post', '/api/admin/testar/whatsapp', ({ corpo }) => tentar(async () => { const t = canonico(corpo.telefone); if (!t) throw new Error('Número inválido.'); await canais.enviarAgora(t, `Teste do ${cfg('produto_nome')}: o envio está funcionando.`, null); return { ok: true }; }));
  rota('post', '/api/admin/testar/ia', () => tentar(async () => { if (!ia.ligada()) throw new Error('Cole a chave da IA primeiro.'); const hoje = D.hoje('America/Sao_Paulo'); const a = await ia.entender('levei as crianças no cinema e deixei 72 lá, e a mensalidade da natação é 130 todo dia 8', { casal: { id: null }, membro: { nome: 'Teste' }, hoje, moeda: 'BRL', contas: [], metas: [], proprias: [], aprendizado: [] }); return { ok: a.length > 0, entendeu: a.map((x) => x.tipo === 'lancar' ? x.lancamentos.map((l) => `gasto: ${l.descricao}, ${l.valor / 100}`).join('; ') : x.tipo === 'criar_conta' ? `conta fixa: ${x.nome}, ${x.valor / 100}, dia ${x.dia}` : x.tipo) }; }));
  rota('post', '/api/admin/testar/email', ({ corpo }) => tentar(async () => { await email.enviar(String(corpo.email || ''), 'Teste de envio', 'O envio de e-mail está funcionando.'); return { ok: true }; }));
  rota('get', '/api/admin/vendas', () => ({ itens: todos('SELECT id,tipo,status,email,telefone,resultado,criado FROM vendas ORDER BY id DESC LIMIT 100') }));
  rota('get', '/api/admin/copia', ({ res }) => { const f = copiar(); if (!f) throw new HttpError(422, 'Sem banco em disco.'); registrar('info', 'cópia de segurança', 'Cópia baixada pelo administrador.'); send(res, 200, fs.readFileSync(f), { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${require('path').basename(f)}"` }); });
};
