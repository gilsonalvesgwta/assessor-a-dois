/* Medição dos anúncios do Meta, só na página de venda e só com a permissão da pessoa.
   Navegador (pixel) e servidor (API de Conversões) mandam o mesmo event_id, e o Meta conta uma vez.
   A compra não sai daqui: quem envia é a Greenn, que tem o pagamento confirmado. O painel do casal nunca carrega o pixel. */
const { cfg, um, rodar, registrar } = require('./db');
const { hash } = require('./cripto'); const { canonico } = require('./telefone');
const { HttpError, json, send, parseCookies, clientIp, rateLimit } = require('./http');
const rede = { fetch: (...a) => fetch(...a) }; const VERSAO = 'v26.0';
const EVENTOS = new Set(['PageView', 'ViewContent', 'Lead', 'Contact', 'CliqueComprar']);
const id = () => (/^\d{6,20}$/.test(cfg('pixel_id')) ? cfg('pixel_id') : '');
const token = () => cfg('pixel_token');
const PASSA = /^(o|utm_\w+|fbclid)$/;

/* Regras do Meta: minúsculas, sem espaço nas pontas; telefone só com dígitos e código do país; depois SHA-256 */
function identidade({ nome, email, telefone }) {
  const r = {}; const e = String(email || '').trim().toLowerCase(); const t = canonico(telefone); const n = String(nome || '').trim().toLowerCase().replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) r.em = hash(e); if (t) { r.ph = hash(t); if (t.startsWith('55')) r.country = hash('br'); } if (n[0]) r.fn = hash(n[0]); if (n.length > 1) r.ln = hash(n[n.length - 1]); return r;
}
const HEX = /^[a-f0-9]{64}$/; const limpa = (d) => Object.fromEntries(['em', 'ph', 'fn', 'ln', 'country'].filter((k) => d && HEX.test(d[k])).map((k) => [k, d[k]]));
function endereco(url) { const b = new URL(`${process.env.PUBLIC_URL || 'http://localhost:3000'}/conhecer`); try { for (const [k, v] of new URL(url, b).searchParams) if (PASSA.test(k)) b.searchParams.set(k, v.slice(0, 500)); } catch { /* endereço estranho: vai só a página */ } return b.href; }

async function mandar(evento) {
  const corpo = { data: [evento] }; if (cfg('pixel_teste')) corpo.test_event_code = cfg('pixel_teste');
  const r = await rede.fetch(`https://graph.facebook.com/${VERSAO}/${id()}/events`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(8000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && (j.error.error_user_msg || j.error.message)) || `O Meta respondeu ${r.status}`); return j;
}
const montar = ({ nome, evento, url, dados, ip, ua, fbp, fbc, visitante, oferta }) => ({ event_name: nome, event_time: Math.floor(Date.now() / 1000), event_id: evento, action_source: 'website', event_source_url: endereco(url), user_data: { ...Object.fromEntries(Object.entries(limpa(dados)).map(([k, v]) => [k, [v]])), ...(visitante ? { external_id: [visitante] } : {}), ...(ip ? { client_ip_address: ip } : {}), client_user_agent: ua, ...(fbp ? { fbp } : {}), ...(fbc ? { fbc } : {}) }, ...(oferta ? { custom_data: { content_name: oferta } } : {}) });

let avisado = 0;
module.exports = (r) => {
  r.post('/api/venda/evento', async (req, res) => {
    rateLimit('px:' + clientIp(req), 60, 60000); const b = await json(req, 8000); const ck = parseCookies(req);
    if (cfg('pagina_venda') !== '1' || !id() || !token() || ck.medir !== '1') return send(res, 200, { ok: false });
    if (!EVENTOS.has(b.nome) || !/^[\w-]{8,64}$/.test(b.evento || '')) throw new HttpError(422, 'Evento inválido.'); send(res, 200, { ok: true });
    const fb = (v) => (/^fb\.\d\.\d{10,16}\..{1,500}$/.test(v || '') ? v : ''); const ua = String(req.headers['user-agent'] || '').slice(0, 500);
    try { await mandar(montar({ nome: b.nome, evento: b.evento, url: b.url, dados: b.dados, ip: clientIp(req), ua, fbp: fb(ck._fbp), fbc: fb(ck._fbc), visitante: HEX.test(b.visitante || '') ? b.visitante : '', oferta: /^[\w-]{1,30}$/.test(b.oferta || '') ? b.oferta : '' })); }
    catch (e) { if (Date.now() - avisado > 3600e3) { avisado = Date.now(); registrar('erro', 'Meta', `Evento da página de venda não foi aceito: ${e.message}`); } }
  });
  /* Formulário curto antes da compra: guarda o contato e devolve os dados já codificados para o pixel */
  r.post('/api/venda/contato', async (req, res) => {
    rateLimit('vc:' + clientIp(req), 10, 600000); if (cfg('pagina_venda') !== '1' || cfg('pixel_formulario') !== '1') throw new HttpError(404, 'Não encontrado'); const b = await json(req, 8000);
    const nome = String(b.nome || '').trim().replace(/\s+/g, ' ').slice(0, 80); const email = String(b.email || '').trim().toLowerCase().slice(0, 160); const tel = canonico(b.telefone);
    if (nome.length < 2) throw new HttpError(422, 'Escreva o seu nome.'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(422, 'Confira o e-mail.'); if (!tel) throw new HttpError(422, 'Confira o WhatsApp, com DDD.');
    if (!um('SELECT 1 FROM membros WHERE telefone=?', tel)) rodar("INSERT INTO leads(telefone,nome,canal,email,situacao) VALUES(?,?,'pagina',?,'compra') ON CONFLICT(telefone) DO UPDATE SET nome=excluded.nome, email=excluded.email, situacao=CASE WHEN situacao IN ('cliente','teste') THEN situacao ELSE 'compra' END, ultima=datetime('now')", tel, nome, email);
    send(res, 200, { ok: true, dados: parseCookies(req).medir === '1' && id() ? identidade({ nome, email, telefone: tel }) : null });
  });
};
async function testar() {
  if (!id()) throw new Error('Cole o ID do pixel e salve primeiro.'); if (!token()) throw new Error('Cole o token da API de Conversões e salve primeiro.'); if (!cfg('pixel_teste')) throw new Error('Cole o código de teste do Meta e salve primeiro. Sem ele, o teste entraria nos seus números.');
  const j = await mandar(montar({ nome: 'PageView', evento: `teste-${Date.now()}`, url: '', dados: identidade({ nome: 'Teste Interno', email: 'teste@example.com', telefone: '11999990000' }), ip: '', ua: 'Mozilla/5.0 (teste do servidor)', oferta: 'teste' })); return { ok: true, recebidos: j.events_received || 0 };
}
/* Só a página de venda, e só com pixel cadastrado, pode falar com o Meta */
const seguranca = () => "default-src 'self'; script-src 'self' https://connect.facebook.net; connect-src 'self' https://connect.facebook.net https://www.facebook.com; img-src 'self' data: blob: https://www.facebook.com; frame-src https://www.facebook.com; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://www.facebook.com";
Object.assign(module.exports, { id, token, identidade, montar, endereco, testar, seguranca, rede });
