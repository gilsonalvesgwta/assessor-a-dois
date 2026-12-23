/* Envio de e-mail por SMTP com TLS (porta 465), sem biblioteca externa. */
const tls = require('tls');
const { cfg } = require('./db');
const pronto = () => !!(cfg('smtp_usuario') && cfg('smtp_senha') && cfg('smtp_servidor'));
const limpar = (s) => String(s).replace(/[\r\n]+/g, ' ').trim();
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const palavra = (s) => `=?UTF-8?B?${b64(limpar(s))}?=`;
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function html(texto) {
  const corpo = esc(texto).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/(https?:\/\/\S+)/g, '<a href="$1" style="color:#1F7A5C">$1</a>').replace(/\n/g, '<br>');
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#EDF2F7;font-family:Arial,sans-serif;color:#14233B"><div style="max-width:560px;margin:24px auto;background:#fff;padding:32px;border-radius:12px;font-size:16px;line-height:1.55"><p style="font-size:18px;font-weight:bold;margin:0 0 20px">${esc(cfg('produto_nome'))}</p>${corpo}</div></body></html>`;
}
function enviar(para, assunto, texto) {
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(para)) return Promise.reject(new Error('E-mail inválido'));
  const usuario = cfg('smtp_usuario'); const de = cfg('smtp_remetente') || usuario;
  return new Promise((ok, falha) => {
    const s = tls.connect({ host: cfg('smtp_servidor'), port: +cfg('smtp_porta') || 465, servername: cfg('smtp_servidor') });
    s.setTimeout(20000, () => s.destroy(new Error('O servidor de e-mail não respondeu')));
    const msg = [`From: ${palavra(cfg('produto_nome'))} <${limpar(de)}>`, `To: <${para}>`, `Subject: ${palavra(assunto)}`, `Date: ${new Date().toUTCString()}`, `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@${limpar(de).split('@')[1] || 'local'}>`, 'MIME-Version: 1.0', 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(html(texto)).replace(/(.{76})/g, '$1\r\n'), '.'].join('\r\n');
    const passos = [[220, 'EHLO assessor'], [250, 'AUTH LOGIN'], [334, b64(usuario)], [334, b64(cfg('smtp_senha'))], [235, `MAIL FROM:<${limpar(de)}>`], [250, `RCPT TO:<${para}>`], [250, 'DATA'], [354, msg], [250, 'QUIT']];
    let i = 0; let buf = '';
    s.on('data', (d) => { buf += d; const ls = buf.split('\r\n'); buf = ls.pop();
      for (const l of ls) { if (!/^\d{3}( |$)/.test(l) || i >= passos.length) continue; const [cod, cmd] = passos[i]; if (+l.slice(0, 3) !== cod) { s.destroy(new Error(`E-mail recusado: ${l.slice(0, 160)}`)); return; } i++; s.write(cmd + '\r\n'); if (i === passos.length) { ok(); s.end(); return; } } });
    s.on('error', falha); s.on('close', () => falha(new Error('Conexão de e-mail encerrada')));
  });
}
module.exports = { pronto, enviar };
