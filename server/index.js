const http = require('http'); const fs = require('fs'); const path = require('path');
if (process.env.NODE_ENV === 'production' && (process.env.APP_SECRET || '').length < 20) { console.error('Defina SEGREDO_APP na stack (mínimo 20 caracteres).'); process.exit(1); }
const { Router, HttpError, send, urlOf, jsonComBruto, clientIp, rateLimit } = require('./http');
const { um, registrar } = require('./db'); const { igual, derivar } = require('./cripto');
const dom = require('./dominio'); const canais = require('./canais');
const r = new Router(); require('./api-app')(r); require('./api-admin')(r); require('./pixel')(r);

r.get('/health', (req, res) => { um('SELECT 1 a'); send(res, 200, { ok: true }); });
r.post('/webhook/evolution/:segredo', async (req, res, p) => { if (!igual(p.segredo, canais.segredoEvolution())) throw new HttpError(403, 'Negado'); const { corpo } = await jsonComBruto(req, 25 * 1024 * 1024); send(res, 200, { ok: true }); canais.tratar(canais.lerEvolution(corpo)); });
r.get('/webhook/meta', (req, res) => { const q = urlOf(req).searchParams; if (q.get('hub.mode') === 'subscribe' && igual(q.get('hub.verify_token') || '', canais.tokenVerificacao())) return send(res, 200, q.get('hub.challenge') || ''); throw new HttpError(403, 'Negado'); });
r.post('/webhook/meta', async (req, res) => { const { raw, corpo } = await jsonComBruto(req, 3 * 1024 * 1024); if (!canais.assinaturaMeta(raw, req.headers['x-hub-signature-256'])) throw new HttpError(403, 'Assinatura inválida'); send(res, 200, { ok: true }); canais.tratar(canais.lerMeta(corpo)); });
r.post('/webhook/greenn/:segredo', async (req, res, p) => { rateLimit('g:' + clientIp(req), 300, 60000); if (!igual(p.segredo, derivar('webhook-greenn'))) throw new HttpError(403, 'Negado'); const { corpo } = await jsonComBruto(req); send(res, 200, require('./greenn').tratar(corpo)); });

const PUB = path.join(__dirname, '..', 'public'); const TIPOS = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webp: 'image/webp', jpg: 'image/jpeg', webmanifest: 'application/manifest+json' };
const pg = require('./paginas'); const tm = require('./termos'); const memo = new Map(); const VERSAO = Date.now().toString(36);
function arquivo(res, rel) {
  if (/^\/?venda\/index\.html$/.test(rel)) return false; // tem lacunas: só sai pronta por /conhecer
  const f = path.normalize(path.join(PUB, rel)); if (!f.startsWith(PUB + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return false;
  const ext = f.split('.').pop(); let b = process.env.NODE_ENV === 'production' && memo.get(f);
  if (!b) { b = fs.readFileSync(f); if (ext === 'html' || ext === 'webmanifest') { const { cfg } = require('./db'); b = Buffer.from(b.toString().replace(/__V__/g, VERSAO).replace(/__PRODUTO__/g, cfg('produto_nome').replace(/[<>&"]/g, ''))); } else memo.set(f, b); }
  send(res, 200, b, { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Cache-Control': ext === 'html' || ext === 'webmanifest' ? 'no-store' : 'public, max-age=31536000' }); return true;
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('Permissions-Policy', 'geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"); if ((process.env.PUBLIC_URL || '').startsWith('https')) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    const u = urlOf(req); if (u.pathname.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(req.method) && u.pathname.startsWith('/api/') && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new HttpError(403, 'Origem não permitida');
    const m = r.match(req.method, u.pathname); if (m) return await m.handler(req, res, m.params);
    if (req.method === 'GET') { if (/^\/admin\/?$/.test(u.pathname)) return arquivo(res, 'admin/index.html'); const pub = u.pathname.replace(/^\/|\/$/g, ''); const doc = tm.porCaminho(pub); if (doc && pg.documento(res, doc, VERSAO)) return; if (pub === 'conhecer' && pg.venda(res, VERSAO, false, u.searchParams)) return; if (doc) throw new HttpError(404, 'Este documento ainda não foi publicado.'); if (/\.[a-z0-9]+$/.test(u.pathname)) { if (arquivo(res, decodeURIComponent(u.pathname))) return; } else if (!u.pathname.startsWith('/api/') && !u.pathname.startsWith('/webhook/')) return arquivo(res, 'app/index.html'); }
    throw new HttpError(404, 'Não encontrado');
  } catch (e) {
    const st = e.status || (e instanceof dom.Erro ? 422 : e instanceof URIError ? 400 : 500); if (st === 500) registrar('erro', 'servidor', `${req.method} ${req.url.split('?')[0].replace(/\/webhook\/(\w+)\/.*/, '/webhook/$1').slice(0, 80)}: ${e.stack || e}`);
    send(res, st, { erro: st === 500 ? 'Algo deu errado aqui. Tente de novo.' : e.message });
  }
});
if (require.main === module) {
  const porta = +process.env.PORT || 3000; if (process.env.DEMO) require('./demo').semear();
  server.listen(porta, () => { console.log(`Dá e Sobra na porta ${porta}`); require('./agendador').iniciar(); });
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });
}
module.exports = { server };
