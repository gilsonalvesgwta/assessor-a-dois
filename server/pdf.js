/* Escreve PDF sem depender de biblioteca: texto com as fontes da marca, linhas, caixas e círculos. A origem é o canto de cima. */
const fs = require('node:fs'); const path = require('node:path'); const zlib = require('node:zlib');
const L = 595.28; const A = 841.89;
const EXTRA = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, '−': 150 };
const cod = (ch) => { const c = ch.codePointAt(0); return EXTRA[ch] || (c >= 32 && c < 127) || (c >= 160 && c < 256 && c !== 173) ? EXTRA[ch] || c : null; };
const limpo = (t) => [...String(t ?? '').normalize('NFC').replace(/\s+/g, ' ')].filter((ch) => cod(ch)).join('').replace(/ {2,}/g, ' ').trim();
function lerFonte(nome) {
  const b = fs.readFileSync(path.join(__dirname, 'fontes', nome + '.ttf')); const tab = {}; for (let i = 0; i < b.readUInt16BE(4); i++) { const o = 12 + i * 16; tab[b.toString('latin1', o, o + 4)] = b.readUInt32BE(o + 8); }
  const un = b.readUInt16BE(tab.head + 18); const nh = b.readUInt16BE(tab.hhea + 34); const larg = (g) => b.readUInt16BE(tab.hmtx + Math.min(g, nh - 1) * 4); let sub = 0; for (let i = 0; i < b.readUInt16BE(tab.cmap + 2); i++) { const o = tab.cmap + 4 + i * 8; const s = tab.cmap + b.readUInt32BE(o + 4); if (b.readUInt16BE(s) === 4) sub = s; }
  const seg = b.readUInt16BE(sub + 6) / 2; const glifo = (c) => { for (let i = 0; i < seg; i++) { const fim = b.readUInt16BE(sub + 14 + i * 2); if (c > fim) continue; const ini = b.readUInt16BE(sub + 16 + seg * 2 + i * 2); if (c < ini) return 0; const d = b.readInt16BE(sub + 16 + seg * 4 + i * 2); const po = sub + 16 + seg * 6 + i * 2; const r = b.readUInt16BE(po); if (!r) return (c + d) & 65535; const g = b.readUInt16BE(po + r + (c - ini) * 2); return g ? (g + d) & 65535 : 0; } return 0; };
  const w = Array(256).fill(0); const inv = Object.fromEntries(Object.entries(EXTRA).filter(([k]) => k !== '−').map(([k, v]) => [v, k.codePointAt(0)])); for (let i = 32; i < 256; i++) { const u = inv[i] || (i < 127 || i >= 160 ? i : 0); if (u) w[i] = Math.round((larg(glifo(u)) / un) * 1000); }
  return { b, w, sobe: Math.round((b.readInt16BE(tab.hhea + 4) / un) * 1000), desce: Math.round((b.readInt16BE(tab.hhea + 6) / un) * 1000), caixa: [0, 2, 4, 6].map((k) => Math.round((b.readInt16BE(tab.head + 36 + k) / un) * 1000)) };
}
let fontes = null; const cor = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' '); const r = (v) => (Math.round(v * 100) / 100).toString();
function novo({ titulo = '', autor = '' } = {}) {
  fontes = fontes || { texto: lerFonte('texto'), forte: lerFonte('forte'), titulo: lerFonte('titulo') }; const nomes = Object.keys(fontes); const pags = []; let p = null;
  const largura = (t, tam, f = 'texto') => [...limpo(t)].reduce((s, ch) => s + fontes[f].w[cod(ch)], 0) * tam / 1000;
  const cabe = (t, max, tam, f = 'texto') => { let s = limpo(t); if (largura(s, tam, f) <= max) return s; while (s && largura(s + '…', tam, f) > max) s = s.slice(0, -1); return s.trim() + '…'; };
  const doc = {
    L, A, largura, cabe, pagina() { p = []; pags.push(p); return doc; }, ir(i) { p = pags[i]; return doc; }, total: () => pags.length,
    texto(t, x, y, { tam = 10, f = 'texto', c = '#1B2B29', al = 'esq' } = {}) { const s = limpo(t); if (!s) return doc; const w = largura(s, tam, f); const x0 = al === 'dir' ? x - w : al === 'meio' ? x - w / 2 : x; const hex = Buffer.from([...s].map(cod)).toString('hex'); p.push(`BT /F${nomes.indexOf(f)} ${r(tam)} Tf ${cor(c)} rg ${r(x0)} ${r(A - y)} Td <${hex}> Tj ET`); return doc; },
    /* parágrafo com quebra; devolve o y depois da última linha */
    corrido(t, x, y, max, { tam = 10, f = 'texto', c, entre = 1.45 } = {}) { let l = ''; for (const w of limpo(t).split(' ')) { if (l && largura(`${l} ${w}`, tam, f) > max) { doc.texto(l, x, y, { tam, f, c }); y += tam * entre; l = w; } else l = l ? `${l} ${w}` : w; } if (l) { doc.texto(l, x, y, { tam, f, c }); y += tam * entre; } return y; },
    caixa(x, y, w, h, c, raio = 0) { if (w <= 0) return doc; const q = Math.min(raio, w / 2, h / 2); const y0 = A - y - h; if (!q) p.push(`${cor(c)} rg ${r(x)} ${r(y0)} ${r(w)} ${r(h)} re f`); else { const k = q * 0.4477; const X = x + w; const Y = y0 + h; p.push(`${cor(c)} rg ${r(x + q)} ${r(y0)} m ${r(X - q)} ${r(y0)} l ${r(X - k)} ${r(y0)} ${r(X)} ${r(y0 + k)} ${r(X)} ${r(y0 + q)} c ${r(X)} ${r(Y - q)} l ${r(X)} ${r(Y - k)} ${r(X - k)} ${r(Y)} ${r(X - q)} ${r(Y)} c ${r(x + q)} ${r(Y)} l ${r(x + k)} ${r(Y)} ${r(x)} ${r(Y - k)} ${r(x)} ${r(Y - q)} c ${r(x)} ${r(y0 + q)} l ${r(x)} ${r(y0 + k)} ${r(x + k)} ${r(y0)} ${r(x + q)} ${r(y0)} c f`); } return doc; },
    linha(x1, y, x2, c = '#DDD8CB', g = 0.6) { p.push(`${cor(c)} RG ${g} w ${r(x1)} ${r(A - y)} m ${r(x2)} ${r(A - y)} l S`); return doc; },
    bola(x, y, raio, c) { return doc.caixa(x - raio, y - raio, raio * 2, raio * 2, c, raio); },
    /* desenho em coordenadas próprias (y para baixo), só com M, L e C */
    forma(cam, x, y, esc, c) { const n = (s) => s.map((v, i) => r(i % 2 ? A - y - v * esc : x + v * esc)).join(' '); p.push(`${cor(c)} rg ${cam.map(([o, ...v]) => `${n(v)} ${{ M: 'm', L: 'l', C: 'c' }[o]}`).join(' ')} f`); return doc; },
    fechar() {
      const objs = []; const por = (s) => objs.push(Buffer.isBuffer(s) ? s : Buffer.from(s, 'latin1')); const fluxo = (b, ex = '') => { const z = zlib.deflateSync(b); return Buffer.concat([Buffer.from(`<< /Length ${z.length} /Filter /FlateDecode${ex} >>\nstream\n`), z, Buffer.from('\nendstream')]); };
      const u16 = (t) => `<feff${Buffer.from(String(t), 'utf16le').swap16().toString('hex')}>`; const nf = nomes.length; const base = 4 + nf * 3; // 1 catálogo, 2 páginas, 3 dados, fontes, páginas
      por('<< /Type /Catalog /Pages 2 0 R /Lang (pt-BR) /ViewerPreferences << /DisplayDocTitle true >> >>'); por(`<< /Type /Pages /Count ${pags.length} /Kids [${pags.map((_, i) => `${base + i * 2} 0 R`).join(' ')}] >>`); const d = new Date(); por(`<< /Title ${u16(titulo)} /Author ${u16(autor)} /Producer ${u16(autor)} /CreationDate (D:${d.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z) >>`);
      nomes.forEach((k, i) => { const f = fontes[k]; const o = 4 + i * 3; por(`<< /Type /Font /Subtype /TrueType /BaseFont /DESOBR+${k} /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 255 /Widths [${f.w.slice(32).join(' ')}] /FontDescriptor ${o + 1} 0 R >>`); por(`<< /Type /FontDescriptor /FontName /DESOBR+${k} /Flags 32 /FontBBox [${f.caixa.join(' ')}] /ItalicAngle 0 /Ascent ${f.sobe} /Descent ${f.desce} /CapHeight ${Math.round(f.sobe * 0.72)} /StemV 80 /FontFile2 ${o + 2} 0 R >>`); por(fluxo(f.b, ` /Length1 ${f.b.length}`)); });
      const fs1 = nomes.map((_, i) => `/F${i} ${4 + i * 3} 0 R`).join(' '); pags.forEach((q, i) => { por(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${L} ${A}] /Resources << /Font << ${fs1} >> >> /Contents ${base + i * 2 + 1} 0 R >>`); por(fluxo(Buffer.from(q.join('\n')))); });
      const partes = [Buffer.from('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n', 'latin1')]; let pos = partes[0].length; const xs = []; objs.forEach((o, i) => { xs.push(pos); const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')]); partes.push(b); pos += b.length; });
      partes.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${xs.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${pos}\n%%EOF\n`)); return Buffer.concat(partes);
    },
  }; return doc;
}
module.exports = { novo };
