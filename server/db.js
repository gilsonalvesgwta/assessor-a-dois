const { DatabaseSync } = require('node:sqlite');
const fs = require('fs'); const path = require('path');
const { cifrar, decifrar } = require('./cripto');
const DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'dados');
if (DIR !== ':memory:') fs.mkdirSync(DIR, { recursive: true });
const ARQ = DIR === ':memory:' ? ':memory:' : path.join(DIR, 'assessor.db');
const db = new DatabaseSync(ARQ);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;');

const MIGRACOES = [`
CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT);
CREATE TABLE casais (
  id INTEGER PRIMARY KEY, nome TEXT NOT NULL, moeda TEXT NOT NULL DEFAULT 'BRL', fuso TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  divisao TEXT NOT NULL DEFAULT 'renda', status TEXT NOT NULL DEFAULT 'ativo', acesso_ate TEXT, origem TEXT NOT NULL DEFAULT 'manual',
  guardar INTEGER NOT NULL DEFAULT 0, convite TEXT UNIQUE,
  avisos TEXT NOT NULL DEFAULT '{"contas":true,"semanal":true,"mensal":true,"incentivo":true,"hora":8}',
  criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE membros (
  id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, lugar INTEGER NOT NULL DEFAULT 1,
  nome TEXT NOT NULL, telefone TEXT UNIQUE, email TEXT, etapa TEXT, ultima_entrada TEXT, canal TEXT, destino TEXT,
  criado TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(casal_id, lugar));
CREATE INDEX i_membros_email ON membros(email);
CREATE TABLE categorias (
  id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, chave TEXT, nome TEXT NOT NULL, icone TEXT NOT NULL DEFAULT 'outros',
  tipo TEXT NOT NULL DEFAULT 'despesa', essencial INTEGER NOT NULL DEFAULT 0, limite INTEGER, UNIQUE(casal_id, nome));
CREATE TABLE aprendizado (casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, termo TEXT NOT NULL, categoria_id INTEGER NOT NULL REFERENCES categorias(id) ON DELETE CASCADE, PRIMARY KEY(casal_id, termo));
CREATE TABLE contas (
  id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, tipo TEXT NOT NULL DEFAULT 'despesa', nome TEXT NOT NULL,
  valor INTEGER NOT NULL, frequencia TEXT NOT NULL DEFAULT 'mensal', dia INTEGER NOT NULL, mes INTEGER, categoria_id INTEGER REFERENCES categorias(id) ON DELETE SET NULL,
  membro_id INTEGER REFERENCES membros(id) ON DELETE SET NULL, avisar INTEGER NOT NULL DEFAULT 3, inicio TEXT NOT NULL, fim TEXT, ativa INTEGER NOT NULL DEFAULT 1);
CREATE INDEX i_contas ON contas(casal_id, ativa);
CREATE TABLE lancamentos (
  id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER REFERENCES membros(id) ON DELETE SET NULL,
  tipo TEXT NOT NULL CHECK(tipo IN ('despesa','receita')), valor INTEGER NOT NULL CHECK(valor > 0), descricao TEXT NOT NULL, categoria_id INTEGER REFERENCES categorias(id) ON DELETE SET NULL,
  data TEXT NOT NULL, forma TEXT, particular INTEGER NOT NULL DEFAULT 0, grupo TEXT, parcela INTEGER, parcelas INTEGER, conta_id INTEGER REFERENCES contas(id) ON DELETE SET NULL,
  competencia TEXT, origem TEXT NOT NULL DEFAULT 'texto', lote TEXT NOT NULL, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX i_lanc ON lancamentos(casal_id, data);
CREATE UNIQUE INDEX u_conta_paga ON lancamentos(conta_id, competencia) WHERE conta_id IS NOT NULL;
CREATE TABLE metas (
  id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, nome TEXT NOT NULL, icone TEXT NOT NULL DEFAULT 'metas', alvo INTEGER NOT NULL,
  prazo TEXT, ativa INTEGER NOT NULL DEFAULT 1, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE aportes (id INTEGER PRIMARY KEY, meta_id INTEGER NOT NULL REFERENCES metas(id) ON DELETE CASCADE, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER REFERENCES membros(id) ON DELETE SET NULL, valor INTEGER NOT NULL, data TEXT NOT NULL, lote TEXT);
CREATE TABLE lembretes (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, texto TEXT NOT NULL, quando TEXT NOT NULL, enviado INTEGER NOT NULL DEFAULT 0);
CREATE INDEX i_lembretes ON lembretes(enviado, quando);
CREATE TABLE combinados (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, semana TEXT NOT NULL, texto TEXT NOT NULL, cumprido INTEGER, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE conversas_casal (casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, semana TEXT NOT NULL, feita TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY(casal_id, semana));
CREATE TABLE mensagens (
  id INTEGER PRIMARY KEY, casal_id INTEGER REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER REFERENCES membros(id) ON DELETE CASCADE, telefone TEXT, canal TEXT NOT NULL,
  direcao TEXT NOT NULL, tipo TEXT NOT NULL DEFAULT 'texto', texto TEXT, externo TEXT UNIQUE, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX i_msg ON mensagens(membro_id, id);
CREATE TABLE pendencias (membro_id INTEGER PRIMARY KEY REFERENCES membros(id) ON DELETE CASCADE, tipo TEXT NOT NULL, dados TEXT NOT NULL, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE fila (id INTEGER PRIMARY KEY, membro_id INTEGER REFERENCES membros(id) ON DELETE CASCADE, telefone TEXT NOT NULL, texto TEXT NOT NULL, tentativas INTEGER NOT NULL DEFAULT 0, proxima TEXT NOT NULL DEFAULT (datetime('now')), situacao TEXT NOT NULL DEFAULT 'fila', erro TEXT, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX i_fila ON fila(situacao, proxima);
CREATE TABLE avisos_enviados (chave TEXT PRIMARY KEY, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE sessoes (hash TEXT PRIMARY KEY, membro_id INTEGER REFERENCES membros(id) ON DELETE CASCADE, admin INTEGER NOT NULL DEFAULT 0, expira TEXT NOT NULL);
CREATE TABLE acessos (hash TEXT PRIMARY KEY, membro_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, tipo TEXT NOT NULL, tentativas INTEGER NOT NULL DEFAULT 0, expira TEXT NOT NULL);
CREATE TABLE uso_ia (id INTEGER PRIMARY KEY, casal_id INTEGER REFERENCES casais(id) ON DELETE SET NULL, tipo TEXT NOT NULL, modelo TEXT, entrada INTEGER DEFAULT 0, saida INTEGER DEFAULT 0, segundos REAL DEFAULT 0, custo_usd REAL DEFAULT 0, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX i_uso ON uso_ia(casal_id, criado);
CREATE TABLE vendas (id INTEGER PRIMARY KEY, chave TEXT UNIQUE, tipo TEXT, status TEXT, email TEXT, telefone TEXT, resultado TEXT, corpo TEXT, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE registros (id INTEGER PRIMARY KEY, nivel TEXT NOT NULL, onde TEXT NOT NULL, texto TEXT NOT NULL, criado TEXT NOT NULL DEFAULT (datetime('now')));
`,
/* 2: número que sobe a cada mudança do casal, para o painel aberto se atualizar sozinho */
`ALTER TABLE casais ADD COLUMN versao INTEGER NOT NULL DEFAULT 0;
` + [['lancamentos', ''], ['contas', ''], ['metas', ''], ['aportes', ''], ['categorias', ''], ['combinados', ''], ['conversas_casal', ''], ['lembretes', ''], ['membros', ' OF nome, email, telefone']].map(([t, col]) =>
    `CREATE TRIGGER v_${t}_i AFTER INSERT ON ${t} BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.casal_id; END;
CREATE TRIGGER v_${t}_u AFTER UPDATE${col} ON ${t} BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.casal_id; END;
CREATE TRIGGER v_${t}_d AFTER DELETE ON ${t} BEGIN UPDATE casais SET versao=versao+1 WHERE id=OLD.casal_id; END;`).join('\n')
  + `CREATE TRIGGER v_casais AFTER UPDATE OF divisao, guardar, moeda, fuso, avisos, status, acesso_ate ON casais BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.id; END;`,
/* 3: método Riqueza a Dois */
`ALTER TABLE casais ADD COLUMN dizimo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE casais ADD COLUMN fe INTEGER NOT NULL DEFAULT 1;
ALTER TABLE casais ADD COLUMN reuniao_dia INTEGER NOT NULL DEFAULT 0;
ALTER TABLE casais ADD COLUMN reuniao_hora INTEGER NOT NULL DEFAULT 18;
ALTER TABLE casais ADD COLUMN formas TEXT NOT NULL DEFAULT '[]';
ALTER TABLE casais ADD COLUMN acordos TEXT NOT NULL DEFAULT '{}';
ALTER TABLE casais ADD COLUMN jornada_inicio TEXT;
ALTER TABLE categorias ADD COLUMN variavel INTEGER NOT NULL DEFAULT 1;
UPDATE categorias SET variavel=0 WHERE chave IN ('moradia','contas_casa','educacao','assinaturas','doacoes','dividas','patrimonio') OR tipo='receita';
UPDATE categorias SET nome='Dívidas e parcelas' WHERE chave='dividas' AND nome='Dívidas e juros' AND NOT EXISTS (SELECT 1 FROM categorias x WHERE x.casal_id=categorias.casal_id AND x.nome='Dívidas e parcelas');
UPDATE categorias SET nome='Dízimo e ofertas' WHERE chave='doacoes' AND nome='Dízimo e doações' AND NOT EXISTS (SELECT 1 FROM categorias x WHERE x.casal_id=categorias.casal_id AND x.nome='Dízimo e ofertas');
INSERT OR IGNORE INTO categorias(casal_id,chave,nome,icone,tipo,essencial,variavel) SELECT id,'presentes','Presentes','presente','despesa',0,1 FROM casais;
ALTER TABLE metas ADD COLUMN realizada TEXT;
CREATE TABLE fotos (meta_id INTEGER PRIMARY KEY REFERENCES metas(id) ON DELETE CASCADE, mime TEXT NOT NULL, dados BLOB NOT NULL, versao INTEGER NOT NULL DEFAULT 1);
CREATE TABLE semanas (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, semana TEXT NOT NULL, meta_id INTEGER REFERENCES metas(id) ON DELETE SET NULL, guardar INTEGER, limite INTEGER, deu_certo TEXT, escapou TEXT, feita TEXT, UNIQUE(casal_id, semana));
CREATE TABLE paz (casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, semana TEXT NOT NULL, nota INTEGER NOT NULL, PRIMARY KEY(membro_id, semana));
CREATE TABLE quadros (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, meta_id INTEGER NOT NULL REFERENCES metas(id) ON DELETE CASCADE, n INTEGER NOT NULL, valor INTEGER NOT NULL, aporte_id INTEGER REFERENCES aportes(id) ON DELETE SET NULL, UNIQUE(meta_id, n));
CREATE INDEX i_quadros_aporte ON quadros(aporte_id);
CREATE TABLE dividas (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, nome TEXT NOT NULL, saldo INTEGER NOT NULL, parcela INTEGER, juros REAL, quitada INTEGER NOT NULL DEFAULT 0);
CREATE TABLE jornada (casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, dia INTEGER NOT NULL, respostas TEXT NOT NULL DEFAULT '{}', feito INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(membro_id, dia));
DROP TRIGGER v_casais;
CREATE TRIGGER v_casais AFTER UPDATE OF divisao, guardar, moeda, fuso, avisos, status, acesso_ate, dizimo, fe, reuniao_dia, reuniao_hora, formas, acordos, jornada_inicio ON casais BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.id; END;
` + ['semanas', 'paz', 'quadros', 'dividas', 'jornada'].map((t) => `CREATE TRIGGER v_${t}_i AFTER INSERT ON ${t} BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.casal_id; END;
CREATE TRIGGER v_${t}_u AFTER UPDATE ON ${t} BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.casal_id; END;
CREATE TRIGGER v_${t}_d AFTER DELETE ON ${t} BEGIN UPDATE casais SET versao=versao+1 WHERE id=OLD.casal_id; END;`).join('\n'),
/* 4: saber quando a conta fixa foi criada ou mudada, para corrigir pela conversa */
`ALTER TABLE contas ADD COLUMN criado TEXT;`,
/* 5: conselho aceito vira meta de gasto da semana; interessados em patrimônio */
`ALTER TABLE combinados ADD COLUMN categoria_id INTEGER REFERENCES categorias(id) ON DELETE SET NULL;
ALTER TABLE combinados ADD COLUMN teto INTEGER;
ALTER TABLE casais ADD COLUMN oferta_pausa TEXT;
CREATE TABLE interesses (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER REFERENCES membros(id) ON DELETE SET NULL, nome TEXT NOT NULL, telefone TEXT, valor INTEGER, situacao TEXT NOT NULL DEFAULT 'novo', criado TEXT NOT NULL DEFAULT (datetime('now')));`,
/* 6: renda em moeda estrangeira e cotação */
`CREATE TABLE cambio (moeda TEXT PRIMARY KEY, reais REAL NOT NULL, data TEXT NOT NULL);
ALTER TABLE contas ADD COLUMN moeda_orig TEXT;
ALTER TABLE contas ADD COLUMN valor_orig INTEGER;
ALTER TABLE contas ADD COLUMN cambio_em TEXT;
CREATE TRIGGER contas_valor_manual AFTER UPDATE OF valor ON contas WHEN NEW.valor<>OLD.valor AND NEW.moeda_orig IS NOT NULL AND NEW.cambio_em IS OLD.cambio_em BEGIN UPDATE contas SET moeda_orig=NULL, valor_orig=NULL WHERE id=NEW.id; END;`,
/* 7: quem ainda não é cliente, convite pelo número, lembretes por pessoa. O "bom dia" com a dica passa a valer para todos */
`CREATE TABLE leads (telefone TEXT PRIMARY KEY, nome TEXT, canal TEXT, situacao TEXT NOT NULL DEFAULT 'novo', historico TEXT NOT NULL DEFAULT '[]', externo TEXT, dia TEXT, hoje INTEGER NOT NULL DEFAULT 0, ia INTEGER NOT NULL DEFAULT 0, criado TEXT NOT NULL DEFAULT (datetime('now')), ultima TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE chamados (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, telefone TEXT NOT NULL, relacao TEXT, situacao TEXT NOT NULL DEFAULT 'enviado', respostas INTEGER NOT NULL DEFAULT 0, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX i_chamados ON chamados(telefone, situacao);
ALTER TABLE membros ADD COLUMN lembretes INTEGER NOT NULL DEFAULT 1;
UPDATE casais SET avisos=json_remove(avisos,'$.manha');`,
/* 8: dinheiro que veio do extrato não é renda até a pessoa dizer (fica visível, fora da conta); valor em dólar com a cotação; saldos e investimentos */
`ALTER TABLE lancamentos ADD COLUMN fora INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lancamentos ADD COLUMN moeda_orig TEXT;
ALTER TABLE lancamentos ADD COLUMN valor_orig INTEGER;
ALTER TABLE lancamentos ADD COLUMN taxa REAL;
UPDATE lancamentos SET fora=1 WHERE tipo='receita' AND origem='arquivo' AND conta_id IS NULL;
CREATE TRIGGER lanc_taxa AFTER UPDATE OF valor ON lancamentos WHEN NEW.valor<>OLD.valor AND NEW.valor_orig>0 BEGIN UPDATE lancamentos SET taxa=ROUND(NEW.valor*1.0/NEW.valor_orig,4) WHERE id=NEW.id; END;
CREATE TABLE saldos (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER REFERENCES membros(id) ON DELETE SET NULL, nome TEXT NOT NULL, tipo TEXT NOT NULL, valor INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE saldos_hist (saldo_id INTEGER NOT NULL REFERENCES saldos(id) ON DELETE CASCADE, data TEXT NOT NULL, valor INTEGER NOT NULL, PRIMARY KEY(saldo_id, data));
CREATE TRIGGER v_saldos_i AFTER INSERT ON saldos BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.casal_id; END;
CREATE TRIGGER v_saldos_u AFTER UPDATE ON saldos BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.casal_id; END;
CREATE TRIGGER v_saldos_d AFTER DELETE ON saldos BEGIN UPDATE casais SET versao=versao+1 WHERE id=OLD.casal_id; END;`,/* 9: resposta sai na hora (0); lembrete pedido e convite (1) e avisos automáticos (2) saem espaçados */
`ALTER TABLE fila ADD COLUMN prioridade INTEGER NOT NULL DEFAULT 0;`,
/* 10: quem pediu para não receber nenhum aviso. membros.lembretes: 0 parou o de todo dia, 1 todo dia, 2 uma vez por semana */
`ALTER TABLE membros ADD COLUMN silenciado INTEGER NOT NULL DEFAULT 0;`,
/* 11: avisar um quando o outro anota. membros.novidades: 0 não, 1 na hora, 2 uma vez por dia */
`ALTER TABLE membros ADD COLUMN novidades INTEGER NOT NULL DEFAULT 1;
CREATE TABLE novidades (id INTEGER PRIMARY KEY, para_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, autor_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, lanc_id INTEGER NOT NULL REFERENCES lancamentos(id) ON DELETE CASCADE, criado TEXT NOT NULL);
CREATE INDEX i_novidades ON novidades(para_id);`,
/* 12: o sininho do painel */
`CREATE TABLE notificacoes (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, chave TEXT NOT NULL, tipo TEXT NOT NULL, titulo TEXT NOT NULL DEFAULT '', texto TEXT NOT NULL DEFAULT '', tela TEXT NOT NULL DEFAULT 'inicio', icone TEXT NOT NULL DEFAULT 'sino', viva INTEGER NOT NULL DEFAULT 0, lida INTEGER NOT NULL DEFAULT 0, lanc_id INTEGER REFERENCES lancamentos(id) ON DELETE CASCADE, autor_id INTEGER REFERENCES membros(id) ON DELETE CASCADE, criado TEXT NOT NULL, UNIQUE(membro_id, chave));
CREATE INDEX i_notif_lanc ON notificacoes(lanc_id);`,
/* 13: cartões e faturas, reserva, área do casal, documentos legais com aceite, pedidos e convite por e-mail */
`ALTER TABLE metas ADD COLUMN reserva INTEGER NOT NULL DEFAULT 0;
CREATE TABLE cartoes (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, membro_id INTEGER REFERENCES membros(id) ON DELETE SET NULL, nome TEXT NOT NULL, limite INTEGER, fecha INTEGER NOT NULL, vence INTEGER NOT NULL, desde TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 1);
CREATE INDEX i_cartoes ON cartoes(casal_id, ativo);
CREATE TABLE faturas (casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, cartao_id INTEGER NOT NULL REFERENCES cartoes(id) ON DELETE CASCADE, mes TEXT NOT NULL, valor INTEGER NOT NULL, pago_em TEXT NOT NULL, membro_id INTEGER REFERENCES membros(id) ON DELETE SET NULL, PRIMARY KEY(cartao_id, mes));
CREATE TABLE cartas (casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, n INTEGER NOT NULL, em TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY(casal_id, n));
CREATE TABLE encontros (casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, mes TEXT NOT NULL, celebrar TEXT, feito TEXT, PRIMARY KEY(casal_id, mes));
CREATE TABLE decisoes (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, mes TEXT NOT NULL, texto TEXT NOT NULL, feita INTEGER);
CREATE INDEX i_decisoes ON decisoes(casal_id, mes);
CREATE TABLE recados (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, de_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, para_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, tipo TEXT NOT NULL, texto TEXT NOT NULL, lido INTEGER NOT NULL DEFAULT 0, zap INTEGER NOT NULL DEFAULT 0, criado TEXT NOT NULL);
CREATE INDEX i_recados ON recados(casal_id, id);
CREATE TABLE documentos (id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, versao INTEGER NOT NULL, texto TEXT NOT NULL, nota TEXT, aceite INTEGER NOT NULL DEFAULT 1, publicado TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(tipo, versao));
CREATE TABLE rascunhos (tipo TEXT PRIMARY KEY, texto TEXT NOT NULL, salvo TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE aceites (membro_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, tipo TEXT NOT NULL, versao INTEGER NOT NULL, em TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY(membro_id, tipo, versao));
CREATE TABLE pedidos (id INTEGER PRIMARY KEY, protocolo TEXT NOT NULL UNIQUE, casal_id INTEGER REFERENCES casais(id) ON DELETE SET NULL, nome TEXT NOT NULL, contato TEXT, tipo TEXT NOT NULL, motivo TEXT, situacao TEXT NOT NULL DEFAULT 'novo', criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE convites_email (hash TEXT PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, de_id INTEGER NOT NULL REFERENCES membros(id) ON DELETE CASCADE, email TEXT NOT NULL, nome TEXT, telefone TEXT, codigo TEXT, tentativas INTEGER NOT NULL DEFAULT 0, codigo_ate TEXT, expira TEXT NOT NULL);
` + ['cartoes', 'faturas', 'cartas', 'encontros', 'decisoes', 'recados'].map((t) => `CREATE TRIGGER v_${t}_i AFTER INSERT ON ${t} BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.casal_id; END;
CREATE TRIGGER v_${t}_u AFTER UPDATE ON ${t} BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.casal_id; END;
CREATE TRIGGER v_${t}_d AFTER DELETE ON ${t} BEGIN UPDATE casais SET versao=versao+1 WHERE id=OLD.casal_id; END;`).join('\n'),
/* 14: nome novo do produto; quem já tinha escolhido outro nome fica como está */
"UPDATE config SET valor='Dá e Sobra' WHERE chave='produto_nome' AND valor='Assessor a Dois';",
/* 15: contato deixado na página de venda */
'ALTER TABLE leads ADD COLUMN email TEXT;',
/* 16: última pergunta sobre gastos, arquivo pela fila do WhatsApp e a agenda. membro_id vazio: é da família toda */
`ALTER TABLE membros ADD COLUMN ultima_consulta TEXT;
ALTER TABLE fila ADD COLUMN arquivo TEXT;
CREATE TABLE agenda (id INTEGER PRIMARY KEY, casal_id INTEGER NOT NULL REFERENCES casais(id) ON DELETE CASCADE, criado_por INTEGER REFERENCES membros(id) ON DELETE SET NULL, membro_id INTEGER REFERENCES membros(id) ON DELETE CASCADE, titulo TEXT NOT NULL, data TEXT NOT NULL, hora TEXT, fim TEXT, local TEXT, avisos TEXT NOT NULL DEFAULT '[]', feito INTEGER NOT NULL DEFAULT 0, criado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX i_agenda ON agenda(casal_id, data);
CREATE TABLE agenda_avisos (id INTEGER PRIMARY KEY, agenda_id INTEGER NOT NULL REFERENCES agenda(id) ON DELETE CASCADE, minutos INTEGER NOT NULL, quando TEXT NOT NULL, enviado INTEGER NOT NULL DEFAULT 0);
CREATE INDEX i_agenda_avisos ON agenda_avisos(enviado, quando);
CREATE TRIGGER v_agenda_i AFTER INSERT ON agenda BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.casal_id; END;
CREATE TRIGGER v_agenda_u AFTER UPDATE ON agenda BEGIN UPDATE casais SET versao=versao+1 WHERE id=NEW.casal_id; END;
CREATE TRIGGER v_agenda_d AFTER DELETE ON agenda BEGIN UPDATE casais SET versao=versao+1 WHERE id=OLD.casal_id; END;`,
];
let versao = db.prepare('PRAGMA user_version').get().user_version;
for (; versao < MIGRACOES.length; versao++) {
  db.exec('BEGIN'); try { db.exec(MIGRACOES[versao]); db.exec(`PRAGMA user_version=${versao + 1}`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const cache = new Map();
const prep = (sql) => { let s = cache.get(sql); if (!s) { s = db.prepare(sql); cache.set(sql, s); } return s; };
const um = (sql, ...p) => prep(sql).get(...p);
const todos = (sql, ...p) => prep(sql).all(...p);
const rodar = (sql, ...p) => prep(sql).run(...p);
let nivel = 0;
function transacao(fn) {
  if (nivel) return fn();
  db.exec('BEGIN IMMEDIATE'); nivel++;
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } finally { nivel--; }
}

const SECRETAS = new Set(['ia_chave', 'evolution_chave', 'meta_token', 'meta_app_secret', 'smtp_senha', 'pixel_token']);
const PADRAO = {
  produto_nome: 'Dá e Sobra', assistente_nome: 'Duda', link_venda: '', suporte: '', whatsapp_numero: '',
  canal: 'evolution', evolution_url: '', evolution_instancia: 'assessor-a-dois', meta_phone_id: '', meta_versao: 'v24.0', meta_modelo: 'aviso_assessor', meta_idioma: 'pt_BR',
  ia_url: 'https://api.openai.com/v1', ia_modelo: 'gpt-5.6-luna', ia_audio: 'gpt-transcribe', ia_preco_entrada: '0.20', ia_preco_saida: '1.20', ia_preco_minuto: '0.0045', ia_limite_dia: '80',
  link_consultoria: '', link_aula: '', link_principios: '', oferta_ligada: '1', oferta_whatsapp: '', oferta_nome: 'Rhus Moreira', oferta_descricao: 'especialista em construir patrimônio com consórcio', oferta_minimo: '200', venda_preco: '', aviso_intervalo: '40', fe_padrao: '1', greenn_produtos: '', greenn_moeda_usd: '', teste_dias: '0',
  emp_razao: '', emp_fantasia: '', emp_cnpj: '', emp_endereco: '', emp_cidade: '', emp_email: '', emp_whatsapp: '', emp_encarregado: '', emp_encarregado_email: '', emp_hospedagem: '',
  plano_nome: 'Plano do casal', plano_de: '', plano_por: '', plano_avista: '', plano_nota: '', plano_renovacao: '', link_checkout: '', pagina_venda: '0', venda_oferta: '1', venda_titulo: '', venda_texto: '', pixel_id: '', pixel_teste: '', pixel_formulario: '0', pixel_dominio: '',
  smtp_servidor: 'smtp.hostinger.com', smtp_porta: '465', smtp_usuario: '', smtp_remetente: '',
};
function cfg(chave) {
  const l = um('SELECT valor FROM config WHERE chave=?', chave);
  if (!l) return PADRAO[chave] ?? '';
  return SECRETAS.has(chave) ? (decifrar(l.valor) || '') : l.valor;
}
function gravarCfg(chave, valor) {
  if (!(chave in PADRAO) && !SECRETAS.has(chave)) return;
  const v = SECRETAS.has(chave) ? cifrar(valor) : String(valor);
  rodar('INSERT INTO config(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor', chave, v);
}
function registrar(nivelTxt, onde, texto) {
  rodar('INSERT INTO registros(nivel,onde,texto) VALUES(?,?,?)', nivelTxt, onde, String(texto).slice(0, 600));
  if (nivelTxt === 'erro' && !process.env.SILENCIO) console.error(`[${onde}] ${texto}`);
}
const agoraSql = (seg = 0) => new Date(Date.now() + seg * 1000).toISOString().slice(0, 19).replace('T', ' ');

/* Cópia diária consistente, guarda as 7 últimas */
function copiar() {
  if (DIR === ':memory:') return null;
  const pasta = path.join(DIR, 'copias'); fs.mkdirSync(pasta, { recursive: true });
  const destino = path.join(pasta, `assessor-${new Date().toISOString().slice(0, 10)}.db`);
  if (fs.existsSync(destino)) fs.unlinkSync(destino);
  db.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`);
  fs.readdirSync(pasta).filter((f) => f.endsWith('.db')).sort().slice(0, -7).forEach((f) => fs.unlinkSync(path.join(pasta, f)));
  return destino;
}
module.exports = { db, um, todos, rodar, transacao, cfg, gravarCfg, registrar, agoraSql, copiar, SECRETAS, PADRAO };
