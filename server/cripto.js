const c = require('crypto');
const SEGREDO = process.env.APP_SECRET || 'desenvolvimento';
const CHAVE = c.scryptSync(SEGREDO, 'assessor-a-dois', 32);
function cifrar(txt) {
  const iv = c.randomBytes(12); const e = c.createCipheriv('aes-256-gcm', CHAVE, iv);
  const b = Buffer.concat([e.update(String(txt), 'utf8'), e.final()]);
  return 'v1:' + Buffer.concat([iv, e.getAuthTag(), b]).toString('base64');
}
function decifrar(txt) {
  if (!txt || !String(txt).startsWith('v1:')) return null;
  try {
    const b = Buffer.from(txt.slice(3), 'base64');
    const d = c.createDecipheriv('aes-256-gcm', CHAVE, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { return null; }
}
const token = (n = 32) => c.randomBytes(n).toString('base64url');
const hash = (t) => c.createHash('sha256').update(String(t)).digest('hex');
const derivar = (rotulo) => c.createHmac('sha256', CHAVE).update(rotulo).digest('hex').slice(0, 40);
function igual(a, b) { const x = Buffer.from(hash(a)); const y = Buffer.from(hash(b)); return c.timingSafeEqual(x, y); }
const codigo = (n = 6) => Array.from({ length: n }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[c.randomInt(31)]).join('');
const numerico = () => String(c.randomInt(100000, 1000000));
const hmac = (chave, corpo) => c.createHmac('sha256', chave).update(corpo).digest('hex');
module.exports = { cifrar, decifrar, token, hash, derivar, igual, codigo, numerico, hmac };
