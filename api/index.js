// ============================================================
// ProAgro ERP — API (Módulo Financeiro)
// Versão Vercel (serverless) + Supabase (Postgres)
//
// Diferenças em relação à versão local (Express + SQLite):
//  - better-sqlite3  -> pg (Postgres / Supabase), tudo assíncrono
//  - express-session -> cookie httpOnly com JWT assinado (stateless,
//    necessário pois funções serverless não compartilham memória
//    entre execuções)
//  - rate limit de login em Map()  -> tabela erp_login_attempts
//  - toda a lógica de negócio (validações, regras de conciliação,
//    relatórios) foi preservada
// ============================================================
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');
const XLSX = require('xlsx');
const { query, n } = require('../src/db');
const lote = require('../src/lote-santander');

const app = express();

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.warn('[auth] Variável JWT_SECRET não definida. Configure-a nas variáveis de ambiente da Vercel (string aleatória longa).');
}
const COOKIE_NAME = 'proagro_token';
const SESSION_HOURS = 8;

// Domínios corporativos autorizados
const ALLOWED_DOMAINS = ['proagroseguros.com', 'proagroinsur.tech'];
const MES_ABREV = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

// Super-administrador: ÚNICO usuário que gerencia contas e permissões.
// Para transferir essa função, altere o e-mail abaixo (e faça deploy).
const SUPER_ADMIN_EMAIL = 'm.atanazio@proagroseguros.com';

app.use(express.json({ limit: '12mb' }));
app.use(cookieParser());

// ------------------------------------------------------------
// Segurança / utilitários
// ------------------------------------------------------------
function emailDomainAllowed(email) {
  const m = String(email || '').toLowerCase().trim().match(/^[^@\s]+@([^@\s]+)$/);
  return !!m && ALLOWED_DOMAINS.includes(m[1]);
}

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: `${SESSION_HOURS}h` });
}

function setAuthCookie(res, user) {
  res.cookie(COOKIE_NAME, signToken(user), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_HOURS * 60 * 60 * 1000,
    path: '/'
  });
}

// Páginas cujo acesso é configurável por usuário.
// "usuarios" não entra aqui: é exclusiva do administrador.
const PERM_PAGES = ['dashboard','pagar','receber','fluxo','conciliacao','fornecedores','orcamento','orcadoreal','relatorios','viaticos','suprimentos','contratos','rh'];

// Travas finas DENTRO de Recursos Humanos. "Pode ver a página" não basta ali:
// um gestor precisa ver a ficha da equipe sem ver CPF, endereço, filiação nem
// salário. São guardadas como se fossem páginas só para reusar o mesmo
// armazenamento e o mesmo canView — não aparecem no menu.
const PERM_EXTRAS = ['rh_sensivel', 'rh_remuneracao', 'rh_beneficios'];

// Normaliza o objeto de permissões recebido do frontend para o formato
// { pagina: 'view' | 'edit' }, descartando páginas desconhecidas e níveis inválidos.
function normalizePermissions(input) {
  const out = {};
  const src = (input && typeof input === 'object') ? input : {};
  for (const page of [...PERM_PAGES, ...PERM_EXTRAS]) {
    const lvl = src[page];
    if (lvl === 'view' || lvl === 'edit') out[page] = lvl;
  }
  return out;
}

function levelOf(user, page) {
  if (user.role === 'admin') return 'edit';
  const p = (user.permissions || {})[page];
  return (p === 'edit' || p === 'view') ? p : 'none';
}
const canView = (user, page) => { const l = levelOf(user, page); return l === 'view' || l === 'edit'; };
const canEdit = (user, page) => levelOf(user, page) === 'edit';

// requireAuth agora carrega o usuário completo do banco a CADA requisição.
// Assim, mudanças de permissão ou desativação de conta têm efeito imediato,
// sem depender do que estava no token (que só guarda o id).
async function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: 'Não autenticado. Faça login para continuar.' });
  let payload;
  try { payload = jwt.verify(token, JWT_SECRET); }
  catch { return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' }); }
  try {
    const rows = await query(
      'SELECT id, name, email, role, status, active, permissions, must_change_password FROM erp_users WHERE id = $1',
      [payload.sub]
    );
    const u = rows[0];
    if (!u || u.active !== true || u.status !== 'ativo') {
      return res.status(401).json({ error: 'Sessão inválida. Faça login novamente.' });
    }
    u.permissions = u.permissions || {};
    req.user = u;
    // Heartbeat de presença: marca atividade no máximo 1x por minuto
    // (fire-and-forget — não atrasa nem derruba a requisição).
    query(`UPDATE erp_users SET last_seen_at = now(), ultimo_acesso_em = now()
           WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '60 seconds')`,
      [u.id]).catch(() => {});
    next();
  } catch (e) {
    console.error('[requireAuth]', e);
    return res.status(500).json({ error: 'Erro interno de autenticação.' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user && req.user.role === 'admin') return next();
  return res.status(403).json({ error: 'Acesso restrito ao administrador.' });
}

// Trava da administração de usuários: somente o super-administrador (por e-mail).
function requireSuperAdmin(req, res, next) {
  if (req.user && String(req.user.email).toLowerCase() === SUPER_ADMIN_EMAIL) return next();
  return res.status(403).json({ error: 'Apenas o administrador principal pode gerenciar usuários.' });
}

// Exige permissão de LEITURA em ao menos uma das páginas que consomem o dado.
// (alguns endpoints alimentam mais de uma tela — ex.: /api/suppliers também
// abastece o seletor de fornecedores em Contas a Pagar.)
function requireViewAny(pages) {
  return (req, res, next) => {
    if (req.user.role === 'admin') return next();
    if (pages.some(p => canView(req.user, p))) return next();
    return res.status(403).json({ error: 'Você não tem permissão para visualizar estes dados.' });
  };
}
// Exige permissão de EDIÇÃO na página dona do recurso. Esta é a trava de
// segurança real: um usuário "somente leitura" não consegue gravar nada,
// mesmo que envie a requisição manualmente.
function requireEdit(page) {
  return (req, res, next) => {
    if (req.user.role === 'admin') return next();
    if (canEdit(req.user, page)) return next();
    return res.status(403).json({ error: 'Você não tem permissão para editar nesta seção.' });
  };
}

// Gerador de senha forte no servidor (usado como fallback/garantia).
function generateStrongPassword(len = 16) {
  const U = 'ABCDEFGHJKLMNPQRSTUVWXYZ', L = 'abcdefghijkmnopqrstuvwxyz', D = '23456789', S = '!@#$%&*?-_+=';
  const all = U + L + D + S;
  const crypto = require('crypto');
  const pick = set => set[crypto.randomInt(set.length)];
  let out = [pick(U), pick(L), pick(D), pick(S)];
  for (let i = out.length; i < len; i++) out.push(pick(all));
  for (let i = out.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}
function passwordStrongEnough(pw) {
  return typeof pw === 'string' && pw.length >= 10 &&
    /[a-z]/.test(pw) && /[A-Z]/.test(pw) && /\d/.test(pw) && /[^A-Za-z0-9]/.test(pw);
}

// Rate limit de login usando tabela Postgres (funções serverless não
// compartilham memória entre execuções, então um Map() local não funciona).
//
// Só o erro conta, em três contadores de 15 minutos: a conta nesta rede (10), a rede (50) e a conta vinda de qualquer rede (50). Assim quem erra a
// senha fica barrado sozinho, sem impedir a entrada dos colegas. A coluna `ip` guarda a chave do contador.
const loginChaveConta = email => 'conta:' + String(sanitize(email) || '').toLowerCase().slice(0, 120);
function loginContadores(req) {
  // Na Vercel, req.ip é o proxy interno, igual para todo mundo; o endereço de quem acessa vem neste cabeçalho, que ela mesma reescreve.
  const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64) || 'desconhecida';
  const rede = 'rede:' + (ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip);   // em IPv6, a rede (/64) e não o aparelho
  const conta = loginChaveConta(req.body && req.body.email);
  return { rede, conta, contaNaRede: conta + '@' + rede };
}
async function loginRateLimit(req, res, next) {
  try {
    const c = loginContadores(req), chaves = [c.rede, c.conta, c.contaNaRede];
    const limites = { [c.rede]: 50, [c.conta]: 50, [c.contaNaRede]: 10 };
    const barrar = () => res.status(429).json({ error: 'Muitas tentativas de login com erro. Aguarde 15 minutos ou peça ao administrador para redefinir a sua senha.' });
    // Já barrado não conta de novo: insistir não prolonga o bloqueio nem gasta o limite dos colegas da mesma rede.
    const atuais = await query(`SELECT ip, count FROM erp_login_attempts
      WHERE ip = ANY($1::text[]) AND first_attempt > now() - interval '15 minutes'`, [chaves]);
    if (atuais.some(l => l.count >= limites[l.ip])) return barrar();
    const linhas = await query(`
      INSERT INTO erp_login_attempts (ip, count, first_attempt)
      SELECT k, 1, now() FROM unnest($1::text[]) AS k
      ON CONFLICT (ip) DO UPDATE SET
        count = CASE WHEN now() - erp_login_attempts.first_attempt > interval '15 minutes'
                     THEN 1 ELSE erp_login_attempts.count + 1 END,
        first_attempt = CASE WHEN now() - erp_login_attempts.first_attempt > interval '15 minutes'
                     THEN now() ELSE erp_login_attempts.first_attempt END
      RETURNING ip, count
    `, [chaves]);
    if (linhas.some(l => l.count > limites[l.ip])) return barrar();   // várias tentativas ao mesmo tempo
    req.loginContadores = c;
    next();
  } catch (e) {
    console.error('[loginRateLimit]', e);
    next(); // não bloqueia o login por falha do rate limiter
  }
}
// Entrou: zera os contadores da conta e devolve a tentativa à rede. Aproveita para apagar os contadores vencidos.
async function loginAcertou(req) {
  const c = req.loginContadores; if (!c) return;
  try {
    await query("DELETE FROM erp_login_attempts WHERE ip = ANY($1::text[]) OR first_attempt < now() - interval '1 day'", [[c.conta, c.contaNaRede]]);
    await query('UPDATE erp_login_attempts SET count = GREATEST(count - 1, 0) WHERE ip = $1', [c.rede]);
  } catch (e) { console.error('[loginAcertou]', e); }
}
// O administrador trocou a senha: a pessoa entra com a nova sem esperar os 15 minutos.
const loginDesbloquear = email => query('DELETE FROM erp_login_attempts WHERE ip = $1 OR starts_with(ip, $2)', [loginChaveConta(email), loginChaveConta(email) + '@'])
  .catch(e => console.error('[loginDesbloquear]', e));

// O cifrão do placeholder do Postgres vive nesta constante. Escrito direto
// dentro de template literal (`$` seguido de `${i+1}`) ele já se perdeu duas
// vezes em edição automatizada, e o SQL saiu "coluna=1" em vez de "coluna=$1" —
// erro que não aparece na revisão do código, só quando o banco recusa a query.
const D = String.fromCharCode(36);
const consultaCnpj = require('../src/consulta-cnpj');
const bancosLista = require('../src/bancos');
const sanitize = v => (typeof v === 'string' ? v.trim() : v);
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

// "Hoje" no fuso do Brasil. A função serverless roda em UTC, então
// new Date().toISOString() vira o DIA SEGUINTE depois das 21h (BRT),
// deslocando vencimentos, status de viagem e datas padrão dos formulários.
// 'en-CA' formata como YYYY-MM-DD.
const TZ_BR = 'America/Sao_Paulo';
const hojeISO = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ_BR });
// Data em ISO a N dias de hoje, ou da data `de` (N pode ser negativo), sem passar por UTC.
const isoMaisDias = (dias, de = hojeISO()) => {
  const [y, m, d] = de.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d) + dias * 86400000);
  return base.toISOString().slice(0, 10);
};

// Envolve handlers async para propagar erros ao Express corretamente.
// ------------------------------------------------------------
// Log de auditoria
// ------------------------------------------------------------
// Registra a ação no banco (silenciosamente — uma falha ao logar nunca deve
// quebrar a requisição principal).
async function logAudit(user, action) {
  try {
    await query('INSERT INTO erp_audit_log (user_id, user_name, action) VALUES ($1,$2,$3)',
      [user.id, user.name, action]);
  } catch (e) { console.error('[audit]', e.message); }
}

// Traduz "MÉTODO padrão-da-rota" para uma descrição legível em português.
// Cobre toda escrita da plataforma (criação, edição, exclusão e ações como
// baixar/estornar/conciliar) sem precisar instrumentar cada rota manualmente.
const AUDIT_MAP = {
  'POST /api/auth/change-password': () => 'Alterou a própria senha',
  'POST /api/suppliers': req => `Cadastrou o fornecedor "${req.body.name}"`,
  'PUT /api/suppliers/:id': req => `Editou o fornecedor "${req.body.name}" (ID ${req.params.id})`,
  'DELETE /api/suppliers/:id': req => `Excluiu o fornecedor ID ${req.params.id}`,
  'POST /api/contratos': (req, body) => `Cadastrou o contrato "${req.body.titulo}" (ID ${body && body.id})`,
  'PUT /api/contratos/:id': req => `Editou o contrato "${req.body.titulo}" (ID ${req.params.id})`,
  'POST /api/contratos/:id/status': req => `Alterou o status do contrato ID ${req.params.id} para "${req.body.status}"`,
  'POST /api/contratos/:id/gerar-agora': (req, body) => `Gerou manualmente a parcela do contrato ID ${req.params.id}` + (body && body.venc ? ` (venc. ${body.venc})` : ''),
  'DELETE /api/contratos/:id': req => `Excluiu o contrato ID ${req.params.id}`,
  'POST /api/payables': (req, body) => `Criou o título a pagar "${req.body.description}" (ID ${body && body.id})`,
  'PUT /api/payables/:id': req => `Editou o título a pagar "${req.body.description}" (ID ${req.params.id})`,
  'POST /api/payables/:id/pay': req => `Baixou o pagamento do título a pagar ID ${req.params.id}`,
  'POST /api/payables/:id/unpay': req => `Estornou a baixa do título a pagar ID ${req.params.id}`,
  'DELETE /api/payables/:id': req => `Excluiu o título a pagar ID ${req.params.id}`,
  'POST /api/payables/aprovacoes/vincular': (req, body) => `Vinculou a aprovação (anexo ID ${req.body.attachment_id}) a ${body && body.vinculados} título(s) a pagar (IDs ${(req.body.payable_ids || []).join(', ')})`,
  'DELETE /api/payables/:id/aprovacoes/:attId': req => `Desvinculou o título a pagar ID ${req.params.id} da aprovação (anexo ID ${req.params.attId})`,
  'POST /api/receivables': (req, body) => `Criou o recebível "${req.body.description}" (ID ${body && body.id})`,
  'PUT /api/receivables/:id': req => `Editou o recebível "${req.body.description}" (ID ${req.params.id})`,
  'POST /api/receivables/:id/receive': req => `Baixou o recebimento do recebível ID ${req.params.id}`,
  'POST /api/receivables/:id/unreceive': req => `Estornou a baixa do recebível ID ${req.params.id}`,
  'DELETE /api/receivables/:id': req => `Excluiu o recebível ID ${req.params.id}`,
  'POST /api/attachments/:type/:id': req => {
    const onde = {
      payable: 'ao título a pagar', receivable: 'ao título a receber', viatico: 'à despesa de viático',
      colab_cnh: 'à CNH do colaborador', colab_veiculo: 'ao veículo do colaborador', colab_seguro: 'à apólice de seguro do colaborador',
      contrato: 'ao contrato', rh_doc: 'ao dossiê de RH do colaborador'
    }[req.params.type] || `ao registro (${req.params.type})`;
    const tipoRH = req.params.type === 'rh_doc' && req.body.doc_tipo ? ` [${req.body.doc_tipo}]` : '';
    return `Anexou um documento (${req.body.file_name || ''})${tipoRH} ${onde} ID ${req.params.id}`;
  },
  // Recursos Humanos — dados pessoais e remuneração deixam rastro nomeado.
  'PUT /api/rh/colaboradores/:id/declaracao-documento': req => `${req.body && req.body.nao_possui === true ? 'Declarou que NÃO POSSUI' : 'Desfez a declaração de que não possui'} ${req.body && req.body.doc} — colaborador ID ${req.params.id}`,
  'PUT /api/rh/colaboradores/:id': req => `Editou a ficha de RH do colaborador ID ${req.params.id} (${Object.keys(req.body || {}).length} campo(s))`,
  'POST /api/rh/colaboradores/:id/vinculos': (req, body) => `Abriu vínculo (${req.body.cargo || 'sem cargo'}, admissão ${req.body.admissao}) para o colaborador ID ${req.params.id}${body && body.id ? ` — vínculo ${body.id}` : ''}`,
  'POST /api/rh/colaboradores/:id/movimentacoes': req => `Registrou ${req.body.tipo || 'movimentação'} (vigência ${req.body.vigencia_inicio}) do colaborador ID ${req.params.id}`,
  'DELETE /api/rh/movimentacoes/:id': req => `Cancelou a movimentação de carreira ID ${req.params.id}`,
  'POST /api/rh/dissidio': req => `Registrou dissídio (vigência ${req.body.vigencia_inicio}) para ${(req.body.itens || []).length} colaborador(es)`,
  'PUT /api/rh/sobreaviso': req => `Atualizou a escala de sobreaviso de ${req.body.mes}`,
  'PUT /api/rh/vinculos/:id': req => `Editou o vínculo ID ${req.params.id}${req.body.desligamento ? ` — DESLIGAMENTO em ${req.body.desligamento}` : ''}`,
  'DELETE /api/rh/vinculos/:id': req => `Excluiu o vínculo ID ${req.params.id}`,
  'POST /api/rh/colaboradores/:id/dependentes': req => `Cadastrou dependente do colaborador ID ${req.params.id}`,
  // Arquivar e excluir mexem em registro trabalhista: ficam nomeados no log.
  'POST /api/rh/vagas': req => `Abriu a vaga "${req.body.cargo}"${req.body.departamento ? ` — ${req.body.departamento}` : ''} (${req.body.posicoes || 1} posição/ões)`,
  'PUT /api/rh/vagas/:id': req => `Editou a vaga ID ${req.params.id}`
    + (req.body.situacao ? ` — situação: ${req.body.situacao.toUpperCase()}` : '')
    + (req.body.fechamento_motivo ? ` (${req.body.fechamento_motivo})` : ''),
  'DELETE /api/rh/vagas/:id': req => `Excluiu a vaga ID ${req.params.id}`,
  'POST /api/rh/cargos': req => `Criou o cargo "${req.body.nome}"${req.body.tem_nivel ? ' (com níveis)' : ''}`,
  // Renomear cargo reescreve o cargo de quem o ocupa: o log diz o de-para, senão
  // não há como reconstruir por que a ficha de alguém mudou sozinha.
  'PUT /api/rh/cargos/:id': (req, body) => `Editou o cargo ID ${req.params.id}${req.body.nome ? ` → "${req.body.nome}"` : ''}`
    + (req.body.ativo === false ? ' (DESATIVADO)' : '')
    + (body && body.renomeado_em ? ` — renomeado em ${body.renomeado_em} registro(s)` : ''),
  // Desligamento é registro trabalhista: o log diz a data e o motivo, não só que
  // alguém arquivou. É por ele que se reconstrói quem decidiu o quê e quando.
  'POST /api/rh/colaboradores/:id/arquivar': req => `DESLIGOU e arquivou o colaborador ID ${req.params.id}`
    + (req.body.desligamento_tipo ? ` — ${req.body.desligamento_tipo}` : '')
    + (req.body.desligamento ? `, saída em ${req.body.desligamento}` : '')
    + (req.body.desligamento_aviso ? `, aviso ${req.body.desligamento_aviso}` : '')
    + (req.body.motivo ? ` (${req.body.motivo})` : ''),
  'POST /api/rh/colaboradores/:id/desarquivar': req => `Desarquivou o colaborador ID ${req.params.id}`,
  'DELETE /api/rh/colaboradores/:id': req => `EXCLUIU o colaborador ID ${req.params.id}`,
  'POST /api/rh/admissoes/:id/encerrar': req => `ENCERROU a candidatura do processo ID ${req.params.id} — ${req.body.tipo || 'sem motivo'}${req.body.motivo ? ` (${req.body.motivo})` : ''}`,
  'POST /api/rh/admissoes/:id/reabrir': req => `Reabriu o processo de admissão ID ${req.params.id}`,
  'PUT /api/rh/encargos': req => `Atualizou a tabela de encargos para a competência ${req.body.competencia}${req.body.confirmada ? ' (confirmada)' : ''}`,
  'POST /api/rh/colaboradores/:id/treinamentos': req => `Registrou o treinamento "${req.body.titulo}" para o colaborador ID ${req.params.id}`,
  'DELETE /api/rh/treinamentos/:id': req => `Excluiu o treinamento ID ${req.params.id}`,
  'POST /api/rh/clima': req => `Registrou resposta da pesquisa de clima do ciclo ${req.body.ciclo}`,
  // A flag de IRRF mexe no líquido de quem recebe: fica dita no log, não só "editou".
  'PUT /api/rh/dependentes/:id': req => `Editou o dependente ID ${req.params.id} — ${req.body.nome || 'sem nome'}, ${req.body.irrf === true ? 'ABATE' : 'não abate'} IRRF`,
  'POST /api/rh/ferias/periodos/:id/gozos': req => `Programou férias (${req.body.inicio} a ${req.body.fim}) no período ID ${req.params.id}`,
  'PUT /api/rh/ferias/gozos/:id': req => `Atualizou a programação de férias ID ${req.params.id} (${Object.keys(req.body || {}).join(', ')})`,
  'POST /api/rh/ferias/gozos/:id/cancelar': req => `CANCELOU a programação de férias ID ${req.params.id} — ${req.body.motivo}`,
  'DELETE /api/rh/ferias/gozos/:id': req => `Excluiu o registro de férias ID ${req.params.id}`,
  'POST /api/rh/ferias/comprovantes/aplicar': (req, body) => `Importou comprovante de férias do Flash (${req.body.acao}) — ${req.body.dados && req.body.dados.nome}, ${req.body.dados && req.body.dados.inicio} a ${req.body.dados && req.body.dados.fim}${body && body.id ? ` (registro ${body.id})` : ''}`,
  'DELETE /api/rh/dependentes/:id': req => `Excluiu o dependente ID ${req.params.id}`,
  'DELETE /api/attachments/:id': req => `Excluiu o anexo ID ${req.params.id}`,
  'POST /api/settings/categories': req => `Criou a categoria "${req.body.name}" (${req.body.type})`,
  'PUT /api/settings/categories/:id': req => `Editou a categoria ID ${req.params.id}`,
  'DELETE /api/settings/categories/:id': req => `Excluiu a categoria ID ${req.params.id}`,
  'POST /api/settings/cost-centers': req => `Criou o centro de custo "${req.body.name}"`,
  'PUT /api/settings/cost-centers/:id': req => `Editou o centro de custo ID ${req.params.id}`,
  'DELETE /api/settings/cost-centers/:id': req => `Excluiu o centro de custo ID ${req.params.id}`,
  'POST /api/bank': () => 'Lançou uma movimentação bancária manual',
  'POST /api/bank/import': () => 'Importou lançamentos bancários (extrato)',
  'POST /api/bank/:id/reconcile': req => `Conciliou a movimentação bancária ID ${req.params.id}`,
  'POST /api/bank/:id/unreconcile': req => `Desfez a conciliação da movimentação bancária ID ${req.params.id}`,
  'DELETE /api/bank/:id': req => `Excluiu a movimentação bancária ID ${req.params.id}`,
  'POST /api/budgets/:year': req => `Atualizou o orçamento de ${req.params.year}`,
  'PUT /api/budgets/:year/bp/vendas-realizadas': req => `Atualizou as vendas realizadas de ${req.params.year} (R$ ${req.body && req.body.valor})`,
  'PUT /api/budgets/:year/bp': req => `Atualizou o Business Plan de ${req.params.year} (vendas previstas R$ ${req.body && req.body.vendas_previstas}, meta de despesas ${req.body && req.body.meta_pct}% do BP)`,
  'DELETE /api/budgets/:year/category': req => `Removeu uma categoria do orçamento de ${req.params.year}`,
  'POST /api/users': req => `Criou o usuário "${req.body.name}" (${req.body.email})`,
  'PUT /api/users/:id/permissions': req => `Alterou permissões/perfil do usuário ID ${req.params.id}`,
  'POST /api/users/:id/reset-password': req => `Redefiniu a senha do usuário ID ${req.params.id}`,
  'POST /api/users/:id/toggle': req => `Ativou/desativou o usuário ID ${req.params.id}`,
  'PUT /api/company': () => 'Atualizou os dados cadastrais da empresa',

  // Viáticos
  'POST /api/colaboradores': req => `Cadastrou o colaborador de viáticos "${req.body.name}" (Tier ${req.body.tier})`,
  'PUT /api/colaboradores/:id/dispensa-cnh-veiculo': req => `${req.body && req.body.dispensa === true ? 'Dispensou' : 'Reativou'} o cadastro de CNH, CRLV e seguro do colaborador de viáticos ID ${req.params.id}`,
  'PUT /api/colaboradores/:id': req => `Editou o colaborador de viáticos ID ${req.params.id} ("${req.body.name}", Tier ${req.body.tier}${req.body.ativo === false ? ', inativado' : ''})`,
  'DELETE /api/colaboradores/:id': req => `Excluiu o colaborador de viáticos ID ${req.params.id}`,
  'POST /api/viaticos/tud': req => `Atualizou a TUD (Tier ${req.body.tier}, ${req.body.categoria_local}, ${req.body.tipo_despesa}) para ${fmtBRL(req.body.valor_diaria)}/dia`,
  'PUT /api/viaticos/config': req => `Atualizou a margem sobre o preço ANP do combustível para ${req.body.margem_pct}%`,
  'POST /api/viaticos/config/atualizar-anp': (req, body) => `Atualizou manualmente o preço do combustível via ANP${body && body.combustivel_anp_valor ? ` (R$ ${body.combustivel_anp_valor}/L, semana ${body.combustivel_anp_semana_fim})` : ''}`,
  'DELETE /api/viaticos/tud/:id': req => `Excluiu uma faixa da TUD (ID ${req.params.id})`,
  'POST /api/viaticos/solicitacoes': (req, body) =>
    `Criou solicitação de viático (ID ${body && body.id}) para o colaborador ID ${req.body.colaborador_id}` + auditPendencia(req.body.pendencia_info),
  'POST /api/viaticos/solicitacoes/:id/cancelar': req => `Cancelou a solicitação de viático ID ${req.params.id}: ${String(req.body && req.body.motivo || '').slice(0, 200)}`,
  'POST /api/viaticos/solicitacoes/autosservico': (req, body) => `Colaborador enviou uma solicitação de viático via autosserviço (ID ${body && body.id})`,
  'PUT /api/viaticos/solicitacoes/:id': req => `Editou a solicitação de viático ID ${req.params.id}` + auditPendencia(req.body.pendencia_info),
  'POST /api/viaticos/solicitacoes/:id/status': req => `Alterou manualmente o status da solicitação de viático ID ${req.params.id} para "${req.body.status}"` +
    (req.body.valor_liberado ? ` e registrou o valor liberado de R$ ${Number(req.body.valor_liberado).toFixed(2)}` : '') + auditPendencia(req.body.pendencia_info),
  'POST /api/viaticos/solicitacoes/:id/fechar': (req, body) => `Fechou/conferiu a solicitação de viático ID ${req.params.id} — resultado: ${body && body.status}` +
    (body && body.status === 'divergente' ? ` (pendência de ${fmtBRL(body.valor_pendencia)})` : body && body.status === 'devolvido' ? ` (${fmtBRL(body.valor_devolvido)} devolvido à carteira)` : ''),
  'POST /api/viaticos/solicitacoes/:id/km': (req, body) => `Registrou quilometragem na viagem ID ${req.params.id} (${req.body.km_inicial} → ${req.body.km_final} km${body && body.valor_reembolso ? `, R$ ${body.valor_reembolso}` : ''})`,
  'POST /api/viaticos/km/:id/enviar': req => `Enviou a comprovação de quilometragem ID ${req.params.id} para aprovação`,
  'POST /api/viaticos/km/:id/decidir': (req, body) => `${req.body.aprovar ? 'APROVOU' : 'Rejeitou'} a comprovação de quilometragem ID ${req.params.id}${body && body.payable_id ? ` — gerou a conta a pagar ${body.payable_id} (R$ ${body.valor})` : ''}${req.body.motivo ? ` — ${req.body.motivo}` : ''}`,
  'DELETE /api/viaticos/km/:id': req => `Excluiu a comprovação de quilometragem ID ${req.params.id}`,
  'POST /api/viaticos/solicitacoes/:id/arquivar': req => `Arquivou a solicitação de viático ID ${req.params.id}`,
  'POST /api/viaticos/solicitacoes/:id/trocar-carro-proprio': req => `Trocou de aluguel para CARRO PRÓPRIO (uso do veículo do colaborador) na solicitação de viático ID ${req.params.id}: ${String(req.body && req.body.motivo || '').slice(0, 200)}`,
  'POST /api/viaticos/solicitacoes/:id/liberar-comprovacao': req => `Liberou (admin) a comprovação em atraso da solicitação de viático ID ${req.params.id}: ${String(req.body && req.body.motivo || '').slice(0, 200)}`,
  'POST /api/viaticos/solicitacoes/:id/reabrir': req => `Reabriu (admin) a solicitação de viático ID ${req.params.id}`,
  'POST /api/viaticos/solicitacoes/:id/excesso-status': req => `${req.body.status === 'aprovado' ? 'Aprovou' : req.body.status === 'pendente' ? 'Desfez a decisão sobre' : 'Reprovou'} o excesso da TUD ("${req.body.chave}") na solicitação de viático ID ${req.params.id}` +
    (req.body.status === 'reprovado' && Number(req.body.valor) > 0 ? ` — ${fmtBRL(req.body.valor)} viram pendência a descontar na próxima OT do colaborador` : ''),
  'DELETE /api/viaticos/solicitacoes/:id': req => `Excluiu a solicitação de viático ID ${req.params.id}`,
  'POST /api/viaticos/solicitacoes/:id/despesas': req => `Lançou despesa de viático (${req.body.categoria}, ${fmtBRL(req.body.valor)}) na solicitação ID ${req.params.id}`,
  'PUT /api/viaticos/despesas/:id': req => `Editou a despesa de viático ID ${req.params.id} (${req.body.categoria}, ${fmtBRL(req.body.valor)})`,
  'PATCH /api/viaticos/despesas/:id/flash': req => `Vinculou a despesa de viático ID ${req.params.id} ao ${req.body.flash_exp_id} do Flash (${req.body.flash_status})`,
  'DELETE /api/viaticos/despesas/:id': req => `Excluiu a despesa de viático ID ${req.params.id}`,
  'DELETE /api/viaticos/solicitacoes/:id/despesas': (req, body) => body && body.removidas
    ? `Limpou as despesas da solicitação de viático ID ${req.params.id}: ${body.removidas} lançamento(s), ${fmtBRL(body.total)}`
    : null,

  // Suprimentos (estoque é área sensível: todo movimento fica registrado)
  'POST /api/suprimentos/itens': (req, body) => `Cadastrou o item de estoque "${req.body.nome}" (ID ${body && body.id})`,
  'PUT /api/suprimentos/itens/:id': req => `Editou o item de estoque ID ${req.params.id} ("${req.body.nome}"${req.body.ativo === false ? ', inativado' : ''})`,
  'POST /api/suprimentos/itens/:id/excluir': req => `Excluiu o item de estoque ID ${req.params.id} — justificativa: "${String(req.body && req.body.motivo || '').slice(0, 200)}"`,
  'PUT /api/suprimentos/movimentos/:id': req => `Editou o lançamento de estoque ID ${req.params.id}: ${req.body && req.body.quantidade} un${req.body && req.body.custo_unitario !== undefined && req.body.custo_unitario !== '' ? ', custo R$ ' + req.body.custo_unitario : ''}, data ${req.body && req.body.data} — justificativa: "${String(req.body && req.body.motivo || '').slice(0, 200)}"`,
  'POST /api/suprimentos/movimentos/:id/excluir': (req, body) => `Excluiu o lançamento de estoque ID ${req.params.id}${body && body.resumo ? ' (' + body.resumo + ')' : ''} — justificativa: "${String(req.body && req.body.motivo || '').slice(0, 200)}"`,
  'POST /api/suprimentos/requisicoes': (req, body) => `Criou a requisição de compra ID ${body && body.id}: "${String(req.body && req.body.titulo || '').slice(0, 120)}"`,
  'PUT /api/suprimentos/requisicoes/:id': req => `Editou a requisição de compra ID ${req.params.id}`,
  'POST /api/suprimentos/requisicoes/:id/orcamentos': req => `Adicionou orçamento (${req.body && (req.body.fornecedor_nome || 'fornecedor ' + req.body.supplier_id)}, R$ ${req.body && req.body.valor_total}) à requisição de compra ID ${req.params.id}`,
  'PUT /api/suprimentos/requisicoes/:id/orcamentos/:oid': req => `Alterou o orçamento ID ${req.params.oid} da requisição de compra ID ${req.params.id} (R$ ${req.body && req.body.valor_total})`,
  'DELETE /api/suprimentos/requisicoes/:id/orcamentos/:oid': req => `Removeu o orçamento ID ${req.params.oid} da requisição de compra ID ${req.params.id}`,
  'POST /api/suprimentos/requisicoes/:id/escolher': req => `Escolheu o orçamento ID ${req.body && req.body.orcamento_id} na requisição de compra ID ${req.params.id} — justificativa: "${String(req.body && req.body.justificativa || '').slice(0, 200)}"`,
  'POST /api/suprimentos/requisicoes/:id/enviar-aprovacao': req => `Enviou a requisição de compra ID ${req.params.id} para aprovação`,
  'POST /api/suprimentos/requisicoes/:id/decidir': req => `${req.body && req.body.aprovar === true ? 'APROVOU' : 'REPROVOU'} a requisição de compra ID ${req.params.id}${req.body && req.body.motivo ? ' — ' + String(req.body.motivo).slice(0, 200) : ''}`,
  'POST /api/suprimentos/requisicoes/:id/reabrir': req => `Reabriu para cotação a requisição de compra ID ${req.params.id} — ${String(req.body && req.body.motivo || '').slice(0, 200)}`,
  'POST /api/suprimentos/requisicoes/:id/comprar': req => `Marcou como comprada a requisição de compra ID ${req.params.id}`,
  'POST /api/suprimentos/requisicoes/:id/cancelar': req => `Cancelou a requisição de compra ID ${req.params.id} — ${String(req.body && req.body.motivo || '').slice(0, 200)}`,
  'POST /api/suprimentos/requisicoes/:id/excluir': (req, body) => `Excluiu a requisição de compra ID ${req.params.id}${body && body.resumo ? ' (' + body.resumo + ')' : ''} — justificativa: "${String(req.body && req.body.motivo || '').slice(0, 200)}"`,
  'POST /api/suprimentos/termos': (req, body) => `Gerou o termo único de responsabilidade TR-${body && body.id} com ${body && body.itens} equipamento(s) (envios ${(req.body && req.body.envio_ids || []).join(', ')})`,
  'POST /api/suprimentos/termos/:id/desfazer': req => `Desfez o termo de responsabilidade ID ${req.params.id} — motivo: "${String(req.body && req.body.motivo || '').slice(0, 200)}"`,
  'DELETE /api/suprimentos/itens/:id': req => `Excluiu o item de estoque ID ${req.params.id}`,
  'POST /api/suprimentos/compras': (req, body) => `Registrou compra de ${req.body.quantidade} un. do item ID ${req.body.item_id} a ${fmtBRL(req.body.custo_unitario)}/un` +
    (body && body.payable_id ? ` — lançada em Contas a Pagar (título ID ${body.payable_id})` : ''),
  'POST /api/suprimentos/envios': (req, body) => `Registrou envio de ${req.body.quantidade} un. do item ID ${req.body.item_id} ao colaborador ID ${req.body.colaborador_id} (movimento ID ${body && body.id})`,
  'POST /api/suprimentos/envios/:id/status': req => `Marcou o envio ID ${req.params.id} como "${req.body.status}"${req.body.status === 'devolvido' ? ' (item retornou ao estoque)' : ''}`,
  'PUT /api/suprimentos/envios/:id': req => `Editou o envio ID ${req.params.id} (série "${req.body.numero_serie || ''}", rastreio "${req.body.codigo_rastreio || ''}")`,
  'DELETE /api/suprimentos/envios/:id': req => `Excluiu o envio ID ${req.params.id} (item voltou ao estoque, termo anexado removido)`,
  'POST /api/suprimentos/unidades': (req, body) => `Cadastrou a unidade de série "${req.body.numero_serie || ''}" / patrimônio "${req.body.patrimonio || ''}" do item ID ${req.body.item_id} (unidade ID ${body && body.id})`,
  'PUT /api/suprimentos/unidades/:id': req => `Editou a unidade ID ${req.params.id} (série "${req.body.numero_serie || ''}", patrimônio "${req.body.patrimonio || ''}")`,
  'POST /api/suprimentos/unidades/:id/baixar': req => `Deu baixa na unidade ID ${req.params.id} — motivo: "${req.body.motivo}"`,
  'POST /api/suprimentos/ajustes': req => `Ajustou o estoque do item ID ${req.body.item_id}: ${req.body.tipo === 'saida' ? '−' : '+'}${req.body.quantidade} un. — motivo: "${req.body.notes}"`
};

// Texto da decisão sobre pendência de estouro (descontar/dispensar) para o log de auditoria.
function auditPendencia(pi) {
  if (!pi || !(pi.valor > 0)) return '';
  return pi.decisao === 'descontar'
    ? ` — descontou pendência de ${fmtBRL(pi.valor)} de viagem(ns) anterior(es) (ID ${(pi.ids || []).join(', ')}) do valor liberado`
    : ` — optou por NÃO descontar a pendência de ${fmtBRL(pi.valor)} (encerrada sem desconto, não aparece mais; viagem(ns) ID ${(pi.ids || []).join(', ')})`;
}

// Intercepta res.json em toda requisição autenticada de escrita (POST/PUT/
// DELETE) e grava um registro no log de auditoria com a descrição da ação.
app.use((req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = body => {
    try {
      if (req.method !== 'GET' && req.user && res.statusCode < 400 && req.route) {
        const describe = AUDIT_MAP[`${req.method} ${req.route.path}`];
        const action = req.auditAction || (describe && describe(req, body));
        if (action) logAudit(req.user, action).catch(() => {});
      }
    } catch (e) { console.error('[audit-mw]', e.message); }
    return originalJson(body);
  };
  next();
});

const fmtBRL = v => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
const brDateBR = d => { if (!d) return ''; const s = (d instanceof Date) ? d.toISOString().slice(0, 10) : String(d).slice(0, 10); const [y, m, day] = s.split('-'); return `${day}/${m}/${y}`; };
const PM_LABEL_PT = { boleto: 'Boleto', pix: 'PIX', transferencia: 'Transferência' };

// Compara valores antigos x novos e devolve uma lista de mudanças legíveis
// (ex.: "Centro de custo: "Administrativo" → "Operação a Campo""), para o
// log de auditoria citar exatamente o que foi alterado em vez de uma frase genérica.
function describeFieldChanges(oldRow, newRow, fields) {
  const changes = [];
  for (const [key, label] of fields) {
    const ov = oldRow[key] ?? '', nv = newRow[key] ?? '';
    if (String(ov) !== String(nv)) changes.push(`${label}: "${ov || '—'}" → "${nv || '—'}"`);
  }
  return changes;
}

const h = fn => (req, res) => fn(req, res).catch(err => {
  console.error(err);
  res.status(500).json({ error: 'Erro interno. Tente novamente.' });
});

// ------------------------------------------------------------
// Autenticação
// ------------------------------------------------------------

// Autocadastro DESATIVADO: novos usuários são criados exclusivamente pelo
// super-administrador, em Administração > Usuários.
app.post('/api/auth/register', (req, res) =>
  res.status(403).json({ error: 'Cadastro indisponível. Solicite seu acesso ao administrador.' }));

app.post('/api/auth/login', loginRateLimit, h(async (req, res) => {
  const email = String(sanitize(req.body.email) || '').toLowerCase();
  const password = String(req.body.password || '');
  if (!emailDomainAllowed(email)) {
    return res.status(403).json({ error: 'Acesso permitido apenas para e-mails @proagroseguros.com ou @proagroinsur.tech.' });
  }
  const rows = await query('SELECT * FROM erp_users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }
  if (user.status === 'pendente') {
    return res.status(403).json({ error: 'Sua solicitação de acesso ainda não foi aprovada pelo administrador.' });
  }
  if (user.status === 'recusado' || user.active !== true) {
    return res.status(403).json({ error: 'Conta inativa. Contate o administrador.' });
  }
  setAuthCookie(res, user);
  await loginAcertou(req);
  query('UPDATE erp_users SET last_seen_at = now(), ultimo_acesso_em = now() WHERE id = $1', [user.id]).catch(() => {});
  logAudit(user, 'Login realizado');
  res.json({ ok: true, user: {
    id: user.id, name: user.name, email: user.email, role: user.role,
    status: user.status, permissions: user.permissions || {},
    must_change_password: !!user.must_change_password,
    is_super: String(user.email).toLowerCase() === SUPER_ADMIN_EMAIL
  }});
}));

app.post('/api/auth/logout', (req, res) => {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      // Zera a presença para o usuário aparecer offline imediatamente.
      query('UPDATE erp_users SET last_seen_at = NULL WHERE id=$1', [payload.sub]).catch(() => {});
      query('SELECT id, name FROM erp_users WHERE id=$1', [payload.sub])
        .then(rows => { if (rows[0]) logAudit(rows[0], 'Logout realizado'); })
        .catch(() => {});
    } catch { /* token inválido/expirado — nada a registrar */ }
  }
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, h(async (req, res) => {
  const u = req.user;
  res.json({ user: {
    id: u.id, name: u.name, email: u.email, role: u.role,
    status: u.status, permissions: u.permissions || {},
    must_change_password: !!u.must_change_password,
    is_super: String(u.email).toLowerCase() === SUPER_ADMIN_EMAIL
  }});
}));

// Troca de senha do próprio usuário (usada também na troca obrigatória do
// primeiro acesso, quando o administrador gerou a senha inicial).
app.post('/api/auth/change-password', requireAuth, h(async (req, res) => {
  const current = String(req.body.current_password || '');
  const next = String(req.body.new_password || '');
  if (!passwordStrongEnough(next)) {
    return res.status(400).json({ error: 'A nova senha deve ter ao menos 10 caracteres, com maiúscula, minúscula, número e símbolo.' });
  }
  const rows = await query('SELECT password_hash, must_change_password FROM erp_users WHERE id = $1', [req.user.id]);
  const u = rows[0];
  // Na troca obrigatória de primeiro acesso não exigimos a senha atual.
  if (!u.must_change_password) {
    if (!bcrypt.compareSync(current, u.password_hash)) {
      return res.status(400).json({ error: 'Senha atual incorreta.' });
    }
  }
  await query('UPDATE erp_users SET password_hash = $1, must_change_password = false WHERE id = $2',
    [bcrypt.hashSync(next, 10), req.user.id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Fornecedores
// ------------------------------------------------------------
app.get('/api/suppliers', requireAuth, requireViewAny(['fornecedores','pagar']), h(async (req, res) => {
  res.json(await query('SELECT * FROM erp_suppliers ORDER BY name'));
}));

// Só id e nome, e sob a permissão de FORNECEDORES: quem cadastra fornecedor
// precisa dizer de quem ele é, e exigir a permissão de RH para isso deixaria o
// campo inalcançável justamente para quem o usa. Nada além do nome sai daqui.
app.get('/api/suppliers/colaboradores', requireAuth, requireViewAny(['fornecedores']), h(async (req, res) => {
  res.json(await query(
    `SELECT c.id, c.name,
            (SELECT s.id FROM erp_suppliers s WHERE s.colaborador_id = c.id LIMIT 1) AS fornecedor_id
       FROM erp_colaboradores c
      WHERE c.ativo = true AND c.arquivado_em IS NULL
      ORDER BY c.name`));
}));

// Tipo da chave PIX: só os cinco que o banco reconhece; vazio = deduzir pelo formato na hora de gerar o lote.
const fornecedorBanco = b => {
  const so = v => String(v == null ? '' : v).replace(/\D/g, '');
  const cod = so(b.banco_numero).slice(0, 3);
  return { forma: PAYMENT_METHODS.includes(b.forma_pagamento) ? b.forma_pagamento : null, cod: cod ? cod.padStart(3, '0') : null,
    nome: cod ? (sanitize(b.banco_nome) || bancosLista.nomeDe(cod) || null) : null, ispb: so(b.banco_ispb).slice(0, 8) || null,
    agencia: String(b.agencia || '').replace(/[^0-9xX-]/g, '') || null, conta: String(b.conta || '').replace(/[^0-9xX-]/g, '') || null,
    tipo: ['corrente', 'poupanca', 'pagamento'].includes(b.conta_tipo) ? b.conta_tipo : null };
};
const pixTipoValido = v => (lote.TIPOS_CHAVE.includes(String(v || '')) ? String(v) : null);

// Consulta o documento digitado no cadastro: valida os dígitos, avisa se já existe fornecedor com ele e, sendo CNPJ, busca os dados
// abertos da Receita (BrasilAPI, reserva ReceitaWS). CPF só tem os dígitos conferidos: não há consulta gratuita de pessoa física.
// Só o número do CNPJ sai para o serviço externo.
app.get('/api/suppliers/consulta-documento/:doc', requireAuth, requireEdit('fornecedores'), h(async (req, res) => {
  const d = consultaCnpj.digitos(req.params.doc);
  const tipo = d.length === 14 ? 'cnpj' : d.length === 11 ? 'cpf' : null;
  if (!tipo) return res.status(400).json({ error: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).' });
  const valido = tipo === 'cnpj' ? consultaCnpj.cnpjValido(d) : consultaCnpj.cpfValido(d);
  const existente = (await query("SELECT id, name FROM erp_suppliers WHERE regexp_replace(COALESCE(cnpj,''), '\\D', '', 'g') = $1 LIMIT 1", [d]))[0] || null;
  const out = { tipo, valido, existente };
  if (tipo === 'cnpj' && valido && !existente) {
    const r = await consultaCnpj.consultarCnpj(d);
    if (r.ok) out.dados = r.dados; else out.motivo = r.motivo;
  }
  res.json(out);
}));

app.post('/api/suppliers', requireAuth, requireEdit('fornecedores'), h(async (req, res) => {
  const b = req.body;
  if (!sanitize(b.name)) return res.status(400).json({ error: 'Razão social é obrigatória.' });
  // A mesma trava do PUT: dois fornecedores para a mesma pessoa partiriam o
  // histórico financeiro dela em dois, e cada tela mostraria um pedaço.
  if (Number(b.colaborador_id) > 0) {
    const outro = await query('SELECT name FROM erp_suppliers WHERE colaborador_id=$1', [Number(b.colaborador_id)]);
    if (outro.length) {
      return res.status(409).json({
        error: `Este colaborador já está ligado ao fornecedor “${outro[0].name}”. ` +
               'Edite aquele em vez de criar outro — dois fornecedores para a mesma pessoa partem o histórico dela em dois.' });
    }
  }
  // `colaborador_id` liga o fornecedor à PESSOA. A coluna existia desde 15/09,
  // mas nenhum endpoint a escrevia: a única ligação possível era a semeadura por
  // nome daquela migração, e quem foi cadastrado depois ficava fora para sempre.
  // Sem essa ligação, a aba Financeiro da ficha não acha título nenhum.
  const bk = fornecedorBanco(b);
  const rows = await query(`INSERT INTO erp_suppliers (name, cnpj, category, contact_name, email, phone, payment_terms, pix_key, status, notes, colaborador_id, pix_key_tipo, forma_pagamento, banco_numero, banco_nome, banco_ispb, agencia, conta, conta_tipo)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id`,
    [sanitize(b.name), rhFormatarDocumento(sanitize(b.cnpj)), sanitize(b.category), sanitize(b.contact_name),
     sanitize(b.email), rhFormatarTelefone(sanitize(b.phone)), sanitize(b.payment_terms), sanitize(b.pix_key), b.status === 'inativo' ? 'inativo' : 'ativo', sanitize(b.notes),
     Number(b.colaborador_id) > 0 ? Number(b.colaborador_id) : null, pixTipoValido(b.pix_key_tipo), bk.forma, bk.cod, bk.nome, bk.ispb, bk.agencia, bk.conta, bk.tipo]);
  res.json({ ok: true, id: rows[0].id });
}));

app.put('/api/suppliers/:id', requireAuth, requireEdit('fornecedores'), h(async (req, res) => {
  const b = req.body;
  if (!sanitize(b.name)) return res.status(400).json({ error: 'Razão social é obrigatória.' });
  // Dois fornecedores apontando para a mesma pessoa partiriam o histórico
  // financeiro dela em dois, e cada tela mostraria um pedaço.
  const dono = Number(b.colaborador_id) > 0 ? Number(b.colaborador_id) : null;
  if (dono) {
    const outro = await query('SELECT id, name FROM erp_suppliers WHERE colaborador_id=$1 AND id<>$2', [dono, req.params.id]);
    if (outro.length) {
      return res.status(409).json({
        error: `Este colaborador já está ligado ao fornecedor “${outro[0].name}”. ` +
               'Desfaça a ligação lá antes de criar outra — dois fornecedores para a mesma pessoa partem o histórico dela em dois.' });
    }
  }
  const bk = fornecedorBanco(b);
  await query(`UPDATE erp_suppliers SET name=$1, cnpj=$2, category=$3, contact_name=$4, email=$5, phone=$6, payment_terms=$7, pix_key=$8, status=$9, notes=$10, colaborador_id=$11, pix_key_tipo=$13, forma_pagamento=$14, banco_numero=$15, banco_nome=$16, banco_ispb=$17, agencia=$18, conta=$19, conta_tipo=$20 WHERE id=$12`,
    [sanitize(b.name), rhFormatarDocumento(sanitize(b.cnpj)), sanitize(b.category), sanitize(b.contact_name),
     sanitize(b.email), rhFormatarTelefone(sanitize(b.phone)), sanitize(b.payment_terms), sanitize(b.pix_key), b.status === 'inativo' ? 'inativo' : 'ativo', sanitize(b.notes), dono, req.params.id, pixTipoValido(b.pix_key_tipo), bk.forma, bk.cod, bk.nome, bk.ispb, bk.agencia, bk.conta, bk.tipo]);
  res.json({ ok: true });
}));

app.delete('/api/suppliers/:id', requireAuth, requireEdit('fornecedores'), h(async (req, res) => {
  const usedRows = await query('SELECT COUNT(*)::int AS n FROM erp_payables WHERE supplier_id = $1', [req.params.id]);
  const used = usedRows[0].n;
  if (used > 0) return res.status(409).json({ error: `Fornecedor possui ${used} título(s) vinculado(s). Inative-o em vez de excluir.` });
  await query('DELETE FROM erp_suppliers WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Contratos (aluguel, contabilidade, meteorologia etc.) — fornecedores com
// vínculo recorrente. Cada contrato pode gerar sozinho as parcelas em Contas
// a Pagar, no ciclo definido (mensal/bimestral/.../anual).
//
// Duplicidade é travada em DUAS camadas: (1) "proxima_geracao" é o portão de
// entrada — o usuário decide a partir de qual competência o sistema pode
// gerar sozinho, então parcelas já lançadas manualmente antes disso nunca são
// tocadas; (2) o índice único (contract_id, due_date) no banco (ver migração)
// garante, via ON CONFLICT DO NOTHING, que mesmo duas chamadas concorrentes
// da rotina de geração não dupliquem uma parcela.
// ------------------------------------------------------------
const PERIODO_MESES = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };

function proximoCiclo(dataISO, periodicidade) {
  const [y, m, d] = dataISO.split('-').map(Number);
  const meses = PERIODO_MESES[periodicidade] || 1;
  const base = new Date(Date.UTC(y, m - 1 + meses, d));
  // Meses com menos dias (ex.: vencimento dia 31 e o próximo mês só tem 30):
  // Date normaliza rolando pro mês seguinte — corrige voltando pro último dia do mês pretendido.
  if (base.getUTCDate() !== d) base.setUTCDate(0);
  return base.toISOString().slice(0, 10);
}

// Gera as parcelas vencidas/a vencer nos próximos 5 dias, para contratos
// ativos com geração automática ligada — chamada sempre que a lista de
// contratos é aberta (mesmo padrão usado no status automático de viáticos).
// Idempotente: ON CONFLICT DO NOTHING é a garantia real, não apenas o filtro
// de datas.
async function gerarParcelasPendentes() {
  const horizonte = isoMaisDias(5);
  const contratos = await query(
    `SELECT * FROM erp_contratos WHERE status='ativo' AND gerar_parcelas=true AND proxima_geracao IS NOT NULL AND proxima_geracao <= $1`,
    [horizonte]);
  for (const ct of contratos) {
    let venc = ct.proxima_geracao;
    let seguranca = 0; // nunca gera mais que 24 parcelas numa única passada (proteção contra loop)
    while (venc && venc <= horizonte && seguranca < 24) {
      if (ct.data_fim && venc > ct.data_fim) { venc = null; break; }
      const desc = `${ct.titulo} — parcela ${brDateBR(venc)}`;
      await query(
        `INSERT INTO erp_payables (supplier_id, description, category, cost_center, amount, due_date, contract_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (contract_id, due_date) WHERE contract_id IS NOT NULL DO NOTHING`,
        [ct.supplier_id, desc, ct.categoria, ct.cost_center, ct.valor, venc, ct.id]);
      venc = proximoCiclo(venc, ct.periodicidade);
      seguranca++;
    }
    await query('UPDATE erp_contratos SET proxima_geracao=$1 WHERE id=$2', [venc, ct.id]);
  }
}

app.get('/api/contratos', requireAuth, requireViewAny(['contratos']), h(async (req, res) => {
  await gerarParcelasPendentes().catch(e => console.error('[contratos] geração automática:', e.message));
  const rows = await query(`
    SELECT c.*, s.name AS supplier_name,
      (SELECT COUNT(*)::int FROM erp_payables p WHERE p.contract_id = c.id) AS parcelas_geradas,
      (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='contrato' AND a.entity_id = c.id) AS attachment_count
    FROM erp_contratos c JOIN erp_suppliers s ON s.id = c.supplier_id
    ORDER BY CASE WHEN c.status='ativo' THEN 0 ELSE 1 END, c.data_fim NULLS LAST, c.titulo`);
  res.json(rows);
}));

function validContrato(b) {
  if (!b.supplier_id) return 'Selecione o fornecedor.';
  if (!sanitize(b.titulo)) return 'Título do contrato é obrigatório.';
  if (!sanitize(b.categoria)) return 'Categoria é obrigatória.';
  if (!Object.keys(PERIODO_MESES).includes(b.periodicidade)) return 'Periodicidade inválida.';
  const valor = Number(b.valor);
  if (!isFinite(valor) || valor <= 0) return 'Valor deve ser maior que zero.';
  if (!isDate(b.data_inicio)) return 'Data de início inválida.';
  if (b.data_fim && !isDate(b.data_fim)) return 'Data de fim inválida.';
  if (b.data_fim && b.data_fim < b.data_inicio) return 'Data de fim não pode ser antes do início.';
  if (b.gerar_parcelas && !isDate(b.proxima_geracao)) return 'Informe a partir de quando o sistema deve gerar as parcelas automaticamente.';
  return null;
}

app.post('/api/contratos', requireAuth, requireEdit('contratos'), h(async (req, res) => {
  const b = req.body, err = validContrato(b);
  if (err) return res.status(400).json({ error: err });
  const rows = await query(
    `INSERT INTO erp_contratos (supplier_id, titulo, categoria, cost_center, valor, periodicidade, data_inicio, data_fim,
       renovacao_automatica, gerar_parcelas, proxima_geracao, documento, observacoes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
    [b.supplier_id, sanitize(b.titulo), sanitize(b.categoria), sanitize(b.cost_center), Number(b.valor), b.periodicidade,
     b.data_inicio, b.data_fim || null, b.renovacao_automatica === true, b.gerar_parcelas !== false,
     b.gerar_parcelas !== false ? b.proxima_geracao : null, sanitize(b.documento), sanitize(b.observacoes), req.user.id]);
  res.json({ ok: true, id: rows[0].id });
}));

app.put('/api/contratos/:id', requireAuth, requireEdit('contratos'), h(async (req, res) => {
  const b = req.body, err = validContrato(b);
  if (err) return res.status(400).json({ error: err });
  await query(
    `UPDATE erp_contratos SET supplier_id=$1, titulo=$2, categoria=$3, cost_center=$4, valor=$5, periodicidade=$6,
       data_inicio=$7, data_fim=$8, renovacao_automatica=$9, gerar_parcelas=$10, proxima_geracao=$11,
       documento=$12, observacoes=$13 WHERE id=$14`,
    [b.supplier_id, sanitize(b.titulo), sanitize(b.categoria), sanitize(b.cost_center), Number(b.valor), b.periodicidade,
     b.data_inicio, b.data_fim || null, b.renovacao_automatica === true, b.gerar_parcelas !== false,
     b.gerar_parcelas !== false ? b.proxima_geracao : null, sanitize(b.documento), sanitize(b.observacoes), req.params.id]);
  res.json({ ok: true });
}));

app.post('/api/contratos/:id/status', requireAuth, requireEdit('contratos'), h(async (req, res) => {
  const status = req.body.status;
  if (!['ativo', 'suspenso', 'encerrado'].includes(status)) return res.status(400).json({ error: 'Status inválido.' });
  await query('UPDATE erp_contratos SET status=$1 WHERE id=$2', [status, req.params.id]);
  res.json({ ok: true });
}));

// Gera manualmente a PRÓXIMA parcela pendente deste contrato, sem esperar o
// horizonte de 5 dias — mesma trava de idempotência (ON CONFLICT). Gera uma
// parcela por clique; se o usuário estiver atrasado em vários ciclos, repetir
// o clique avança um ciclo de cada vez.
app.post('/api/contratos/:id/gerar-agora', requireAuth, requireEdit('contratos'), h(async (req, res) => {
  const ct = (await query('SELECT * FROM erp_contratos WHERE id=$1', [req.params.id]))[0];
  if (!ct) return res.status(404).json({ error: 'Contrato não encontrado.' });
  if (!ct.proxima_geracao) return res.status(400).json({ error: 'Este contrato não tem geração automática configurada.' });
  const venc = ct.proxima_geracao;
  if (ct.data_fim && venc > ct.data_fim) return res.status(400).json({ error: 'O contrato já encerrou o período de geração de parcelas.' });
  const desc = `${ct.titulo} — parcela ${brDateBR(venc)}`;
  const ins = await query(
    `INSERT INTO erp_payables (supplier_id, description, category, cost_center, amount, due_date, contract_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (contract_id, due_date) WHERE contract_id IS NOT NULL DO NOTHING RETURNING id`,
    [ct.supplier_id, desc, ct.categoria, ct.cost_center, ct.valor, venc, ct.id]);
  const proximo = proximoCiclo(venc, ct.periodicidade);
  await query('UPDATE erp_contratos SET proxima_geracao=$1 WHERE id=$2', [(ct.data_fim && proximo > ct.data_fim) ? null : proximo, ct.id]);
  res.json({ ok: true, gerou: ins.length > 0, venc });
}));

app.delete('/api/contratos/:id', requireAuth, requireEdit('contratos'), h(async (req, res) => {
  const used = (await query('SELECT COUNT(*)::int AS n FROM erp_payables WHERE contract_id=$1', [req.params.id]))[0].n;
  if (used > 0) return res.status(409).json({ error: `Contrato possui ${used} parcela(s) já geradas em Contas a Pagar. Encerre-o em vez de excluir.` });
  await query('DELETE FROM erp_contratos WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Contas a Pagar
// ------------------------------------------------------------
app.get('/api/payables', requireAuth, requireViewAny(['pagar']), h(async (req, res) => {
  const rows = await query(`
    SELECT p.*, s.name AS supplier_name,
      (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='payable' AND a.entity_id=p.id)
        + (SELECT COUNT(*)::int FROM erp_payable_aprovacoes l WHERE l.payable_id=p.id) AS attachment_count,
      (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='payable' AND a.entity_id=p.id AND a.kind='aprovacao')
        + (SELECT COUNT(*)::int FROM erp_payable_aprovacoes l JOIN erp_attachments a ON a.id = l.attachment_id WHERE l.payable_id=p.id AND a.kind='aprovacao') AS aprovacao_count,
      (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='payable' AND a.entity_id=p.id AND a.kind='comprovante')
        + (SELECT COUNT(*)::int FROM erp_payable_aprovacoes l JOIN erp_attachments a ON a.id = l.attachment_id WHERE l.payable_id=p.id AND a.kind='comprovante') AS comprovante_count,
      -- Conciliado = existe movimentacao bancaria conciliada apontando para este
      -- titulo. EXISTS e nao JOIN: hoje nenhum titulo tem mais de uma linha do
      -- extrato conciliada, mas nada no schema impede -- e com JOIN o titulo
      -- apareceria duplicado na listagem no dia em que acontecer.
      EXISTS (SELECT 1 FROM erp_bank_transactions b
              WHERE b.matched_type='payable' AND b.matched_id=p.id AND b.reconciled=true) AS reconciled
    FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id = p.supplier_id
    -- mesma descrição fica agrupada e, dentro dela, em ordem alfabética de fornecedor (id desempata: a lista não troca de ordem a cada consulta)
    ORDER BY p.due_date, lower(p.description), lower(s.name), p.id`);
  res.json(rows);
}));

const PAYMENT_METHODS = ['boleto', 'pix', 'transferencia'];

// Linha digitável do boleto: só dígitos. 47 = boleto bancário; 48 = conta de consumo/tributo.
// Só vale para a forma "boleto"; nas outras formas o campo é descartado (como a chave PIX).
function boletoLinhaDigitos(b, pm) {
  if (pm !== 'boleto') return null;
  return String(b.boleto_line == null ? '' : b.boleto_line).replace(/\D/g, '') || null;
}

function validateTitle(b) {
  if (!sanitize(b.description)) return 'Descrição é obrigatória.';
  if (!sanitize(b.category)) return 'Categoria é obrigatória.';
  const amount = Number(b.amount);
  if (!isFinite(amount) || amount <= 0) return 'Valor deve ser maior que zero.';
  if (!isDate(b.due_date)) return 'Data de vencimento inválida.';
  if (b.payment_method && !PAYMENT_METHODS.includes(b.payment_method)) return 'Forma de pagamento inválida.';
  if (b.payment_method === 'pix' && !sanitize(b.pix_key)) return 'Informe a chave PIX para essa forma de pagamento.';
  // A linha é opcional (o boleto pode ainda não ter chegado), mas, se informada, tem de estar completa.
  const linha = boletoLinhaDigitos(b, b.payment_method);
  if (linha && linha.length !== 47 && linha.length !== 48) {
    return 'Linha digitável inválida: informe os 47 dígitos (boleto bancário) ou os 48 (conta de consumo/tributo).';
  }
  return null;
}

const recorrenciaTitulos = require('../src/recorrencia-titulos');
app.post('/api/payables', requireAuth, requireEdit('pagar'), h(async (req, res) => {
  const b = req.body, err = validateTitle(b);
  if (err) return res.status(400).json({ error: err });
  const pm = b.payment_method || null;
  // Recorrência mensal: cria a série inteira de uma vez (o 1º título leva a linha digitável do boleto; os demais não, pois cada boleto é um).
  if (b.recorrencia && Number(b.recorrencia.quantidade) > 1) {
    let serie;
    try { serie = recorrenciaTitulos.gerarVencimentos(b.due_date, b.recorrencia.quantidade, b.recorrencia.ajuste); }
    catch (e) { return res.status(400).json({ error: e.message }); }
    const ids = [];
    for (let i = 0; i < serie.length; i++) {
      const desc = sanitize(b.description) + (b.recorrencia.mes_na_descricao ? ' – ' + serie[i].rotulo : '');
      const r = await query(`INSERT INTO erp_payables (supplier_id, description, category, cost_center, document, amount, due_date, payment_method, pix_key, boleto_line, notes, created_by, pix_key_tipo)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [b.supplier_id || null, desc, sanitize(b.category), sanitize(b.cost_center), sanitize(b.document), Number(b.amount), serie[i].vencimento, pm,
         pm === 'pix' ? sanitize(b.pix_key) : null, i === 0 ? boletoLinhaDigitos(b, pm) : null, sanitize(b.notes), req.user.id, pm === 'pix' ? pixTipoValido(b.pix_key_tipo) : null]);
      ids.push(r[0].id);
    }
    req.auditAction = `Criou ${ids.length} títulos a pagar recorrentes "${b.description}" (IDs ${ids[0]} a ${ids[ids.length - 1]}), de ${brDateBR(serie[0].vencimento)} a ${brDateBR(serie[serie.length - 1].vencimento)}`;
    return res.json({ ok: true, id: ids[0], ids, criados: ids.length });
  }
  const rows = await query(`INSERT INTO erp_payables (supplier_id, description, category, cost_center, document, amount, due_date, payment_method, pix_key, boleto_line, notes, created_by, pix_key_tipo)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [b.supplier_id || null, sanitize(b.description), sanitize(b.category), sanitize(b.cost_center),
     sanitize(b.document), Number(b.amount), b.due_date, pm, pm === 'pix' ? sanitize(b.pix_key) : null, boletoLinhaDigitos(b, pm), sanitize(b.notes), req.user.id, pm === 'pix' ? pixTipoValido(b.pix_key_tipo) : null]);
  res.json({ ok: true, id: rows[0].id });
}));

app.put('/api/payables/:id', requireAuth, requireEdit('pagar'), h(async (req, res) => {
  const b = req.body, err = validateTitle(b);
  if (err) return res.status(400).json({ error: err });
  const pm = b.payment_method || null;

  // Registra exatamente o que mudou (para o log de auditoria).
  const oldRows = await query('SELECT p.*, s.name AS supplier_name FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id=p.supplier_id WHERE p.id=$1', [req.params.id]);
  const old = oldRows[0];
  if (old) {
    let newSupplierName = '';
    if (b.supplier_id) newSupplierName = (await query('SELECT name FROM erp_suppliers WHERE id=$1', [b.supplier_id]))[0]?.name || '';
    const changes = describeFieldChanges(
      { ...old, supplier_name: old.supplier_name || '', boleto_line: old.boleto_line || '', amount: fmtBRL(old.amount), due_date: brDateBR(old.due_date), payment_method: PM_LABEL_PT[old.payment_method] || '' },
      { supplier_name: newSupplierName, description: sanitize(b.description), category: sanitize(b.category), cost_center: sanitize(b.cost_center),
        document: sanitize(b.document), amount: fmtBRL(b.amount), due_date: brDateBR(b.due_date), payment_method: PM_LABEL_PT[pm] || '', pix_key: pm === 'pix' ? sanitize(b.pix_key) : '', boleto_line: boletoLinhaDigitos(b, pm) || '', notes: sanitize(b.notes) },
      [['supplier_name','Fornecedor'],['description','Descrição'],['category','Categoria'],['cost_center','Centro de custo'],
       ['document','Documento'],['amount','Valor'],['due_date','Vencimento'],['payment_method','Forma de pagamento'],['pix_key','Chave PIX'],['boleto_line','Linha digitável'],['notes','Observações']]
    );
    req.auditAction = changes.length
      ? `Editou o título a pagar "${old.description}" (ID ${req.params.id}) — ${changes.join('; ')}`
      : `Editou o título a pagar "${old.description}" (ID ${req.params.id}) sem alterações de campo`;
  }

  await query(`UPDATE erp_payables SET supplier_id=$1, description=$2, category=$3, cost_center=$4, document=$5, amount=$6, due_date=$7, payment_method=$8, pix_key=$9, boleto_line=$10, notes=$11, pix_key_tipo=$13 WHERE id=$12`,
    [b.supplier_id || null, sanitize(b.description), sanitize(b.category), sanitize(b.cost_center),
     sanitize(b.document), Number(b.amount), b.due_date, pm, pm === 'pix' ? sanitize(b.pix_key) : null, boletoLinhaDigitos(b, pm), sanitize(b.notes), req.params.id, pm === 'pix' ? pixTipoValido(b.pix_key_tipo) : null]);
  res.json({ ok: true });
}));

app.post('/api/payables/:id/pay', requireAuth, requireEdit('pagar'), h(async (req, res) => {
  const d = req.body.payment_date;
  if (!isDate(d)) return res.status(400).json({ error: 'Data de pagamento inválida.' });
  const p = (await query('SELECT description, amount FROM erp_payables WHERE id=$1', [req.params.id]))[0];
  if (!p) return res.status(404).json({ error: 'Título não encontrado.' });
  await query(`UPDATE erp_payables SET status='pago', payment_date=$1 WHERE id=$2`, [d, req.params.id]);
  // Não criamos lançamento bancário aqui: o saldo (Dashboard/Fluxo de Caixa) já é
  // calculado direto do status de Contas a Pagar/Receber. Conciliação Bancária
  // fica reservada só para lançamentos manuais e para o extrato importado de
  // verdade — assim ele bate exatamente com o que o banco mostra.
  res.json({ ok: true });
}));

app.post('/api/payables/:id/unpay', requireAuth, requireEdit('pagar'), h(async (req, res) => {
  await query(`DELETE FROM erp_bank_transactions WHERE matched_type='payable' AND matched_id=$1 AND auto_generated=true`, [req.params.id]);
  await query(`UPDATE erp_payables SET status='pendente', payment_date=NULL WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
}));

// ---- Lote de pagamento Santander: gera os arquivos de PIX e de boleto dos títulos informados ----
// simular=true só confere e devolve contagens e problemas (sem CSV e sem marcar nada). Sem simular, gera os CSV e marca os títulos
// incluídos como "enviados à tesouraria"; quem não está completo fica de fora e volta na lista de problemas.
app.post('/api/payables/lote-santander', requireAuth, requireEdit('pagar'), h(async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger))];
  if (!ids.length) return res.status(400).json({ error: 'Nenhum título informado.' });
  if (ids.length > 1000) return res.status(400).json({ error: 'Selecione no máximo 1000 títulos por lote.' });
  const dp = req.body.data_pagamento ? String(req.body.data_pagamento).slice(0, 10) : '';
  if (dp && !isDate(dp)) return res.status(400).json({ error: 'Data de pagamento inválida.' });
  const rows = await query(`SELECT p.id, p.amount, p.due_date, p.status, p.description, p.payment_method, p.pix_key, p.pix_key_tipo, p.boleto_line, p.enviado_tesouraria_em,
      s.name AS supplier_name, s.cnpj AS supplier_doc, s.pix_key AS supplier_pix_key, s.pix_key_tipo AS supplier_pix_key_tipo,
      s.banco_numero AS supplier_banco_numero, s.banco_ispb AS supplier_banco_ispb, s.agencia AS supplier_agencia, s.conta AS supplier_conta, s.conta_tipo AS supplier_conta_tipo
    FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id = p.supplier_id WHERE p.id = ANY($1::int[])`, [ids]);
  rows.forEach(r => { r.due_date = r.due_date instanceof Date ? r.due_date.toLocaleDateString('en-CA', { timeZone: TZ_BR }) : r.due_date; r.amount = n(r.amount); });
  const out = lote.montarLote(rows, { dataPagamento: dp || null, hoje: hojeISO(), reenviar: !!req.body.reenviar });
  const resumo = x => ({ qtd: x.qtd, total: x.total });
  if (req.body.simular) return res.json({ simular: true, pix: resumo(out.pix), transf: resumo(out.transf), boleto: resumo(out.boleto), problemas: out.problemas, ignorados: out.ignorados });
  const incluidos = out.pix.ids.concat(out.boleto.ids, out.transf.ids);
  if (!incluidos.length) return res.status(400).json({ error: 'Nenhum título está completo para entrar no lote. Confira a lista de pendências.' });
  await query(`UPDATE erp_payables SET enviado_tesouraria_em = now(), enviado_tesouraria_por = $1 WHERE id = ANY($2::int[]) AND status = 'pendente'`, [req.user.id, incluidos]);
  req.auditAction = `Gerou o lote Santander: ${out.pix.qtd} PIX, ${out.transf.qtd} por dados bancários e ${out.boleto.qtd} boleto(s) (títulos ${incluidos.join(', ')}), marcados como enviados à tesouraria`;
  res.json({ ok: true, pix: { ...resumo(out.pix), csv: out.pix.csv }, transf: { ...resumo(out.transf), csv: out.transf.csv }, boleto: { ...resumo(out.boleto), csv: out.boleto.csv }, problemas: out.problemas, ignorados: out.ignorados });
}));

// Desfaz a marca de enviado (ex.: o lote não foi para o banco).
app.post('/api/payables/:id/desenviar', requireAuth, requireEdit('pagar'), h(async (req, res) => {
  await query('UPDATE erp_payables SET enviado_tesouraria_em = NULL, enviado_tesouraria_por = NULL WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---- Anexo compartilhado: um mesmo anexo "Aprovação" ou "Comprovante" vale para vários títulos ----
// O arquivo fica guardado uma vez só (no título onde foi anexado); estes vínculos ligam os outros títulos a ele. A tabela
// erp_payable_aprovacoes serve aos dois tipos (o tipo é o `kind` do próprio anexo).
app.post('/api/payables/aprovacoes/vincular', requireAuth, requireEdit('pagar'), h(async (req, res) => {
  const attId = Number(req.body.attachment_id);
  const ids = [...new Set((Array.isArray(req.body.payable_ids) ? req.body.payable_ids : []).map(Number).filter(Number.isInteger))];
  if (!Number.isInteger(attId)) return res.status(400).json({ error: 'Anexo inválido.' });
  if (!ids.length) return res.status(400).json({ error: 'Selecione ao menos um título.' });
  if (ids.length > 500) return res.status(400).json({ error: 'Selecione no máximo 500 títulos por vez.' });
  const att = (await query(`SELECT id, entity_id FROM erp_attachments WHERE id=$1 AND entity_type='payable' AND kind IN ('aprovacao','comprovante')`, [attId]))[0];
  if (!att) return res.status(404).json({ error: 'Anexo não encontrado. Só anexos do tipo Aprovação ou Comprovante de pagamento podem ser compartilhados.' });
  const validos = (await query('SELECT id FROM erp_payables WHERE id = ANY($1::int[])', [ids]))
    .map(r => r.id).filter(id => id !== att.entity_id);
  if (validos.length) {
    await query(`INSERT INTO erp_payable_aprovacoes (payable_id, attachment_id, created_by)
      SELECT unnest($1::int[]), $2, $3 ON CONFLICT DO NOTHING`, [validos, attId, req.user.id]);
  }
  res.json({ ok: true, vinculados: validos.length });
}));

app.delete('/api/payables/:id/aprovacoes/:attId', requireAuth, requireEdit('pagar'), h(async (req, res) => {
  const r = await query('DELETE FROM erp_payable_aprovacoes WHERE payable_id=$1 AND attachment_id=$2 RETURNING payable_id',
    [Number(req.params.id), Number(req.params.attId)]);
  if (!r.length) return res.status(404).json({ error: 'Este título não está vinculado a esse anexo.' });
  res.json({ ok: true });
}));

app.get('/api/payables/aprovacoes/existentes', requireAuth, requireViewAny(['pagar']), h(async (req, res) => {
  const kind = req.query.kind === 'comprovante' ? 'comprovante' : 'aprovacao';
  res.json(await query(`
    SELECT a.id, a.file_name, a.created_at, a.entity_id AS dono_id, p.description AS dono_descricao,
           (SELECT COUNT(*)::int FROM erp_payable_aprovacoes l WHERE l.attachment_id = a.id) + 1 AS titulos
      FROM erp_attachments a LEFT JOIN erp_payables p ON p.id = a.entity_id
     WHERE a.entity_type='payable' AND a.kind=$1
     ORDER BY a.created_at DESC LIMIT 200`, [kind]));
}));

// Pacote da tesouraria: boletos e aprovações (inclusive as compartilhadas) dos títulos informados. Só metadados;
// os arquivos são baixados um a um por /api/attachments/file/:id (que já confere a permissão).
app.post('/api/payables/pacote', requireAuth, requireViewAny(['pagar']), h(async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger))];
  if (!ids.length) return res.status(400).json({ error: 'Nenhum título informado.' });
  if (ids.length > 1000) return res.status(400).json({ error: 'Filtre menos títulos (máximo 1000 por pacote).' });
  res.json(await query(`
    SELECT a.entity_id AS payable_id, a.id, a.kind, a.file_name, a.mime_type, a.byte_size, a.created_at
      FROM erp_attachments a
     WHERE a.entity_type='payable' AND a.kind IN ('boleto','aprovacao') AND a.entity_id = ANY($1::int[])
    UNION ALL
    SELECT l.payable_id, a.id, a.kind, a.file_name, a.mime_type, a.byte_size, a.created_at
      FROM erp_payable_aprovacoes l JOIN erp_attachments a ON a.id = l.attachment_id
     WHERE l.payable_id = ANY($1::int[]) AND a.kind IN ('boleto','aprovacao')
    ORDER BY payable_id, created_at, id`, [ids]));
}));

app.delete('/api/payables/:id', requireAuth, requireEdit('pagar'), h(async (req, res) => {
  await query(`DELETE FROM erp_bank_transactions WHERE matched_type='payable' AND matched_id=$1 AND auto_generated=true`, [req.params.id]);
  await query('UPDATE erp_bank_transactions SET reconciled=false, matched_type=NULL, matched_id=NULL WHERE matched_type=$1 AND matched_id=$2', ['payable', req.params.id]);
  await query('DELETE FROM erp_payables WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Contas a Receber
// ------------------------------------------------------------
app.get('/api/receivables', requireAuth, requireViewAny(['receber']), h(async (req, res) => {
  res.json(await query(`
    SELECT r.*,
      (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='receivable' AND a.entity_id=r.id) AS attachment_count,
      -- Conciliado = existe movimentacao bancaria conciliada apontando para este
      -- recebivel. EXISTS e nao JOIN: hoje nenhum recebivel tem mais de uma
      -- linha do extrato conciliada, mas nada no schema impede -- e com JOIN o
      -- recebivel apareceria duplicado na listagem no dia em que acontecer.
      EXISTS (SELECT 1 FROM erp_bank_transactions b
              WHERE b.matched_type='receivable' AND b.matched_id=r.id AND b.reconciled=true) AS reconciled
    FROM erp_receivables r
    -- mesma descrição agrupada e, dentro dela, em ordem alfabética de cliente (id desempata)
    ORDER BY r.due_date, lower(r.description), lower(r.client_name), r.id`));
}));

app.post('/api/receivables', requireAuth, requireEdit('receber'), h(async (req, res) => {
  const b = req.body, err = validateTitle(b);
  if (err) return res.status(400).json({ error: err });
  if (!sanitize(b.client_name)) return res.status(400).json({ error: 'Cliente é obrigatório.' });
  const rows = await query(`INSERT INTO erp_receivables (client_name, description, category, document, amount, due_date, notes, created_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [sanitize(b.client_name), sanitize(b.description), sanitize(b.category),
     sanitize(b.document), Number(b.amount), b.due_date, sanitize(b.notes), req.user.id]);
  res.json({ ok: true, id: rows[0].id });
}));

app.put('/api/receivables/:id', requireAuth, requireEdit('receber'), h(async (req, res) => {
  const b = req.body, err = validateTitle(b);
  if (err) return res.status(400).json({ error: err });
  if (!sanitize(b.client_name)) return res.status(400).json({ error: 'Cliente é obrigatório.' });

  const oldRows = await query('SELECT * FROM erp_receivables WHERE id=$1', [req.params.id]);
  const old = oldRows[0];
  if (old) {
    const changes = describeFieldChanges(
      { ...old, amount: fmtBRL(old.amount), due_date: brDateBR(old.due_date) },
      { client_name: sanitize(b.client_name), description: sanitize(b.description), category: sanitize(b.category),
        document: sanitize(b.document), amount: fmtBRL(b.amount), due_date: brDateBR(b.due_date), notes: sanitize(b.notes) },
      [['client_name','Cliente'],['description','Descrição'],['category','Categoria'],['document','Documento'],
       ['amount','Valor'],['due_date','Vencimento'],['notes','Observações']]
    );
    req.auditAction = changes.length
      ? `Editou o recebível "${old.description}" (ID ${req.params.id}) — ${changes.join('; ')}`
      : `Editou o recebível "${old.description}" (ID ${req.params.id}) sem alterações de campo`;
  }

  await query(`UPDATE erp_receivables SET client_name=$1, description=$2, category=$3, document=$4, amount=$5, due_date=$6, notes=$7 WHERE id=$8`,
    [sanitize(b.client_name), sanitize(b.description), sanitize(b.category),
     sanitize(b.document), Number(b.amount), b.due_date, sanitize(b.notes), req.params.id]);
  res.json({ ok: true });
}));

app.post('/api/receivables/:id/receive', requireAuth, requireEdit('receber'), h(async (req, res) => {
  const d = req.body.receipt_date;
  if (!isDate(d)) return res.status(400).json({ error: 'Data de recebimento inválida.' });
  const r = (await query('SELECT description, amount FROM erp_receivables WHERE id=$1', [req.params.id]))[0];
  if (!r) return res.status(404).json({ error: 'Recebível não encontrado.' });
  await query(`UPDATE erp_receivables SET status='recebido', receipt_date=$1 WHERE id=$2`, [d, req.params.id]);
  // Idem: sem lançamento bancário automático — o saldo já vem direto do status
  // de Contas a Receber. Conciliação Bancária fica só para manual + extrato real.
  res.json({ ok: true });
}));

app.post('/api/receivables/:id/unreceive', requireAuth, requireEdit('receber'), h(async (req, res) => {
  await query(`DELETE FROM erp_bank_transactions WHERE matched_type='receivable' AND matched_id=$1 AND auto_generated=true`, [req.params.id]);
  await query(`UPDATE erp_receivables SET status='pendente', receipt_date=NULL WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
}));

app.delete('/api/receivables/:id', requireAuth, requireEdit('receber'), h(async (req, res) => {
  await query(`DELETE FROM erp_bank_transactions WHERE matched_type='receivable' AND matched_id=$1 AND auto_generated=true`, [req.params.id]);
  await query('UPDATE erp_bank_transactions SET reconciled=false, matched_type=NULL, matched_id=NULL WHERE matched_type=$1 AND matched_id=$2', ['receivable', req.params.id]);
  await query('DELETE FROM erp_receivables WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Anexos (boletos, notas fiscais, comprovantes) — armazenados no banco
// ------------------------------------------------------------
// Documentos de colaborador (CNH, veículo/CRLV, apólice de seguro) usam a mesma
// máquina de anexos dos títulos — validação de MIME, conferência da assinatura
// do arquivo, download e log de auditoria já vêm de graça.
const ATTACH_TYPES = {
  payable: 'pagar', receivable: 'receber', viatico: 'viaticos',
  colab_cnh: 'viaticos', colab_veiculo: 'viaticos', colab_seguro: 'viaticos',
  viatico_km: 'viaticos',   // fotos do odômetro; qual é qual vai em doc_tipo
  viatico_prestacao: 'viaticos', // PDF de prestação de contas do Flash importado, guardado uma vez por solicitação
  viatico_cotacao: 'viaticos',   // evidência da cotação do carro locado (ou da indisponibilidade), anexada à solicitação
  contrato: 'contratos',
  rh_doc: 'rh',   // dossiê do colaborador; o tipo do documento vai em doc_tipo
  rh_admissao_doc: 'rh',   // laudo da avaliação técnica/psicotécnico; o tipo vai em doc_tipo
  envio_termo: 'suprimentos',   // termo de responsabilidade assinado do envio a colaborador
  rc_orcamento: 'suprimentos',   // orçamento (PDF/foto) de uma requisição de compra
  termo_lote: 'suprimentos'   // termo único de responsabilidade assinado (vale para todos os equipamentos do termo)
};
const ATTACH_TIPOS_COLAB = { colab_cnh: 'CNH', colab_veiculo: 'veículo (CRLV)', colab_seguro: 'apólice de seguro' };
// CNH e apólice são documentos pessoais: quem tem apenas leitura em Viáticos
// (o próprio colaborador de campo) enxerga suas viagens, mas não pode baixar
// documento de colega. Por isso estes tipos exigem permissão de EDIÇÃO até
// para visualizar — diferente dos comprovantes de despesa.
const ehAnexoColaborador = type => Object.prototype.hasOwnProperty.call(ATTACH_TIPOS_COLAB, type);
const ATTACH_KINDS = ['boleto', 'nota_fiscal', 'comprovante', 'contrato', 'aprovacao', 'outro'];
const MAX_ATTACH_BYTES = 3 * 1024 * 1024; // 3 MB por arquivo (limite seguro p/ Vercel)
// Formatos aceitos como comprovante: os que a operação realmente usa
// (comprovante em PDF/foto, XML de NFe, planilha e documento). Ficam de fora
// justamente os que o navegador EXECUTA: SVG e HTML são marcação com script e
// rodariam na origem do ERP ao abrir o anexo (auditoria 2026-07-29, C4).
const ATTACH_MIMES = [
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'text/xml', 'application/xml',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',       // .xlsx
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
  'application/vnd.ms-excel'                                                 // .xls
];
// Só estes são exibidos embutidos (o resto é baixado) — nenhum executa script.
const ATTACH_MIMES_PREVIEW = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

// Confere o tipo pela assinatura do próprio arquivo, em vez de confiar no MIME
// que o cliente informou. Devolve o MIME confirmado ou null se o conteúdo não
// corresponder a nada permitido (um SVG renomeado para .png cai aqui).
function mimeDoConteudo(buf, mimeInformado) {
  if (buf.length < 8) return null;
  const hex = buf.subarray(0, 12).toString('hex').toLowerCase();
  if (hex.startsWith('25504446')) return 'application/pdf';                   // %PDF
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';                          // JPEG
  if (hex.startsWith('89504e470d0a1a0a')) return 'image/png';                 // PNG
  if (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') return 'image/webp';
  // XLSX/DOCX são ZIP ("PK\x03\x04"); o formato exato vem do MIME informado,
  // que aqui já passou pela whitelist.
  if (hex.startsWith('504b0304')) {
    return ATTACH_MIMES.includes(mimeInformado) && mimeInformado.includes('openxmlformats')
      ? mimeInformado : 'application/vnd.ms-excel';
  }
  // XML (NFe): texto que começa com declaração ou tag. Recusa marcação
  // executável disfarçada de XML.
  const inicio = buf.subarray(0, 512).toString('utf8').trim().toLowerCase();
  if (inicio.startsWith('<?xml') || inicio.startsWith('<nfe') || inicio.startsWith('<nfeproc')) {
    if (/<svg|<html|<script|<!doctype html/.test(inicio)) return null;
    return 'text/xml';
  }
  return null;
}

function pageForType(type) { return ATTACH_TYPES[type] || null; }

// Um anexo de viático pertence a uma DESPESA, que pertence a uma SOLICITAÇÃO
// de um colaborador. Quem tem apenas leitura em Viáticos vê somente as próprias
// viagens (viaticosEscopo) — e a mesma trava precisa valer para os anexos,
// senão bastava trocar o id na URL para baixar o comprovante de outra pessoa
// (auditoria 2026-07-29, achado C2). Devolve true quando não há restrição
// (admin ou quem edita Viáticos) ou quando o anexo é do próprio colaborador.
async function anexoViaticoNoEscopo(user, despesaId) {
  const escopo = await viaticosEscopo(user);
  if (!escopo) return true;
  const r = await query(
    `SELECT 1 FROM erp_viaticos_despesas d
       JOIN erp_viaticos_solicitacoes s ON s.id = d.solicitacao_id
      WHERE d.id = $1 AND s.colaborador_id = ANY($2)`, [Number(despesaId), escopo]);
  return r.length > 0;
}

// Mesma trava, para a foto do odômetro: ela pende do registro de km, que pende
// da solicitação. Sem isso bastaria trocar o id na URL para ver a viagem de um
// colega — o mesmo buraco que a auditoria apontou nos comprovantes de despesa.
async function anexoKmNoEscopo(user, kmId) {
  const escopo = await viaticosEscopo(user);
  if (!escopo) return true;
  const r = await query(
    `SELECT 1 FROM erp_viaticos_km k
       JOIN erp_viaticos_solicitacoes s ON s.id = k.solicitacao_id
      WHERE k.id = $1 AND s.colaborador_id = ANY($2)`, [Number(kmId), escopo]);
  return r.length > 0;
}

// A evidência da cotação pertence a uma SOLICITAÇÃO de viagem: quem só tem leitura em Viáticos (o colaborador de campo) vê e anexa só as das próprias solicitações.
async function anexoSolicitacaoNoEscopo(user, solicitacaoId) {
  const escopo = await viaticosEscopo(user);
  if (!escopo) return true;
  const r = await query('SELECT 1 FROM erp_viaticos_solicitacoes WHERE id = $1 AND colaborador_id = ANY($2)', [Number(solicitacaoId), escopo]);
  return r.length > 0;
}

// IMPORTANTE: rotas com segmento literal ("file", "count") precisam vir ANTES
// da rota genérica "/:type/:id" — senão o Express casa "file"/"count" como se
// fossem o próprio :type, e a rota certa nunca é alcançada.

// Download / visualização de um anexo.
// Retornamos em base64 dentro de um JSON (texto puro) em vez de enviar o
// binário cru: funções serverless da Vercel às vezes corrompem respostas
// binárias dependendo do Content-Type — texto nunca tem esse problema.
// O arquivo já vem do banco em base64: lido direto (bytea), ele viaja em hexadecimal, com o dobro do tamanho.
app.get('/api/attachments/file/:id', requireAuth, h(async (req, res) => {
  const rows = await query("SELECT entity_type, entity_id, file_name, mime_type, encode(data, 'base64') AS data_b64 FROM erp_attachments WHERE id=$1", [Number(req.params.id)]);
  const a = rows[0];
  if (!a) return res.status(404).json({ error: 'Anexo não encontrado.' });
  const page = pageForType(a.entity_type);
  if (req.user.role !== 'admin' && !canView(req.user, page)) return res.status(403).json({ error: 'Sem permissão.' });
  if (ehAnexoColaborador(a.entity_type) && req.user.role !== 'admin' && !canEdit(req.user, page)) {
    return res.status(403).json({ error: 'Documentos pessoais de colaborador só podem ser abertos por quem administra Viáticos.' });
  }
  // O dossiê de RH guarda RG, CPF, certidão e ASO. Ver a página não basta:
  // exige a trava fina de dado sensível, ou ser o próprio colaborador.
  if (a.entity_type === 'rh_doc' && !(await podeVerDossieRH(req.user, a.entity_id))) {
    return res.status(403).json({ error: 'Este documento é dado pessoal sensível.' });
  }
  if (a.entity_type === 'viatico' && !(await anexoViaticoNoEscopo(req.user, a.entity_id))) {
    return res.status(403).json({ error: 'Este anexo pertence à viagem de outro colaborador.' });
  }
  if (a.entity_type === 'viatico_km' && !(await anexoKmNoEscopo(req.user, a.entity_id))) {
    return res.status(403).json({ error: 'Esta foto pertence à viagem de outro colaborador.' });
  }
  if ((a.entity_type === 'viatico_cotacao' || a.entity_type === 'viatico_prestacao') && !(await anexoSolicitacaoNoEscopo(req.user, a.entity_id))) {
    return res.status(403).json({ error: 'Este anexo pertence à solicitação de outro colaborador.' });
  }
  // o Postgres quebra o base64 em linhas de 76 caracteres; o navegador espera uma linha só
  res.json({ file_name: a.file_name, mime_type: a.mime_type || 'application/octet-stream', data: String(a.data_b64 || '').replace(/\n/g, '') });
}));

// Contagem de anexos por título (para exibir o total na listagem).
app.get('/api/attachments/count/:type', requireAuth, h(async (req, res) => {
  const page = pageForType(req.params.type);
  if (!page) return res.status(400).json({ error: 'Tipo inválido.' });
  if (req.user.role !== 'admin' && !canView(req.user, page)) return res.status(403).json({ error: 'Sem permissão.' });
  if (ehAnexoColaborador(req.params.type) && req.user.role !== 'admin' && !canEdit(req.user, page)) {
    return res.status(403).json({ error: 'Sem permissão.' });
  }
  // Em viáticos a contagem também respeita o escopo do colaborador — antes
  // devolvia o total da empresa inteira (achado C2).
  const escopoViatico = req.params.type === 'viatico' ? await viaticosEscopo(req.user) : null;
  const rows = escopoViatico
    ? await query(
        `SELECT a.entity_id, COUNT(*)::int AS n FROM erp_attachments a
           JOIN erp_viaticos_despesas d ON d.id = a.entity_id
           JOIN erp_viaticos_solicitacoes s ON s.id = d.solicitacao_id
          WHERE a.entity_type='viatico' AND s.colaborador_id = ANY($1)
          GROUP BY a.entity_id`, [escopoViatico])
    : await query(
        'SELECT entity_id, COUNT(*)::int AS n FROM erp_attachments WHERE entity_type=$1 GROUP BY entity_id',
        [req.params.type]
      );
  const map = {};
  rows.forEach(r => { map[r.entity_id] = r.n; });
  res.json(map);
}));

// Lista de anexos (metadados, sem o binário) de um título específico.
app.get('/api/attachments/:type/:id', requireAuth, h(async (req, res) => {
  const page = pageForType(req.params.type);
  if (!page) return res.status(400).json({ error: 'Tipo inválido.' });
  if (req.user.role !== 'admin' && !canView(req.user, page)) return res.status(403).json({ error: 'Sem permissão para visualizar.' });
  if (ehAnexoColaborador(req.params.type) && req.user.role !== 'admin' && !canEdit(req.user, page)) {
    return res.status(403).json({ error: 'Documentos pessoais de colaborador só podem ser vistos por quem administra Viáticos.' });
  }
  if (req.params.type === 'rh_doc' && !(await podeVerDossieRH(req.user, req.params.id))) {
    return res.status(403).json({ error: 'O dossiê é dado pessoal sensível.' });
  }
  if (req.params.type === 'viatico' && !(await anexoViaticoNoEscopo(req.user, req.params.id))) {
    return res.status(403).json({ error: 'Esta despesa pertence à viagem de outro colaborador.' });
  }
  if ((req.params.type === 'viatico_cotacao' || req.params.type === 'viatico_prestacao') && !(await anexoSolicitacaoNoEscopo(req.user, req.params.id))) {
    return res.status(403).json({ error: 'Esta solicitação pertence a outro colaborador.' });
  }
  const rows = await query(
    `SELECT id, kind, doc_tipo, file_name, mime_type, byte_size, created_at
       FROM erp_attachments WHERE entity_type=$1 AND entity_id=$2 ORDER BY created_at DESC`,
    [req.params.type, Number(req.params.id)]
  );
  if (req.params.type !== 'payable') return res.json(rows);
  // Contas a Pagar: uma aprovação pode valer para vários títulos. Para o dono do arquivo, informa para
  // quantos OUTROS títulos ele vale; para os demais, devolve a aprovação marcada como compartilhada.
  const donas = rows.filter(r => r.kind === 'aprovacao' || r.kind === 'comprovante').map(r => r.id);
  const contagem = donas.length
    ? await query('SELECT attachment_id, COUNT(*)::int AS n FROM erp_payable_aprovacoes WHERE attachment_id = ANY($1::int[]) GROUP BY attachment_id', [donas])
    : [];
  const mapa = Object.fromEntries(contagem.map(c => [c.attachment_id, c.n]));
  const comp = await query(
    `SELECT a.id, a.kind, a.doc_tipo, a.file_name, a.mime_type, a.byte_size, a.created_at,
            a.entity_id AS dono_id, p.description AS dono_descricao
       FROM erp_payable_aprovacoes l
       JOIN erp_attachments a ON a.id = l.attachment_id
       LEFT JOIN erp_payables p ON p.id = a.entity_id
      WHERE l.payable_id = $1`, [Number(req.params.id)]);
  const todos = [
    ...rows.map(r => ({ ...r, vale_para_outros: mapa[r.id] || 0 })),
    ...comp.map(r => ({ ...r, compartilhada: true }))
  ];
  todos.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  res.json(todos);
}));

// Upload de um anexo (arquivo enviado em base64).
app.post('/api/attachments/:type/:id', requireAuth, h(async (req, res) => {
  const page = pageForType(req.params.type);
  if (!page) return res.status(400).json({ error: 'Tipo inválido.' });
  // A foto do odômetro é a exceção à regra de edição: quem comprova a própria
  // quilometragem é o colaborador de campo, que tem só LEITURA em Viáticos.
  // Exigir permissão de edição dele tornaria a comprovação impossível — a
  // trava aqui é ser dono da viagem, conferida logo abaixo.
  const ehFotoKmPropria = req.params.type === 'viatico_km' && await anexoKmNoEscopo(req.user, req.params.id);
  const ehEvidenciaPropria = req.params.type === 'viatico_cotacao' && await anexoSolicitacaoNoEscopo(req.user, req.params.id);
  if (req.user.role !== 'admin' && !canEdit(req.user, page) && !ehFotoKmPropria && !ehEvidenciaPropria) {
    return res.status(403).json({ error: 'Sem permissão para anexar nesta seção.' });
  }

  if (req.params.type === 'viatico' && !(await anexoViaticoNoEscopo(req.user, req.params.id))) {
    return res.status(403).json({ error: 'Esta despesa pertence à viagem de outro colaborador.' });
  }
  if (req.params.type === 'viatico_km') {
    if (!(await anexoKmNoEscopo(req.user, req.params.id))) {
      return res.status(403).json({ error: 'Esta viagem é de outro colaborador.' });
    }
    // Foto anexada depois do envio não seria olhada por ninguém: a aprovação
    // já está na fila com o que existia no momento do envio.
    const st = (await query('SELECT status FROM erp_viaticos_km WHERE id=$1', [Number(req.params.id)]))[0];
    if (st && !['rascunho', 'rejeitado'].includes(st.status)) {
      return res.status(409).json({ error: 'Este registro já foi enviado — não dá para trocar as fotos agora.' });
    }
  }
  if (req.params.type === 'rc_orcamento') {
    const st = (await query('SELECT r.status FROM erp_compra_req_orcamentos o JOIN erp_compra_requisicoes r ON r.id = o.requisicao_id WHERE o.id=$1', [Number(req.params.id)]))[0];
    if (st && st.status !== 'em_cotacao') return res.status(409).json({ error: 'A requisição já saiu da cotação: os anexos dos orçamentos ficam congelados.' });
  }

  const fileName = sanitize(req.body.file_name);
  // O MIME vem do cliente e antes era aceito como veio: um anexo
  // "image/svg+xml" era servido de volta e renderizado em <iframe>, e SVG
  // executa script na origem do ERP (auditoria 2026-07-29, achado C4).
  // Só formatos de comprovante, e o tipo real é conferido pela assinatura
  // do arquivo — nome e MIME informados não são fonte de verdade.
  const mimeInformado = (sanitize(req.body.mime_type) || '').toLowerCase();
  if (!ATTACH_MIMES.includes(mimeInformado)) {
    return res.status(415).json({ error: 'Formato não permitido. Envie PDF, imagem (JPG/PNG/WEBP), XML de NFe, planilha ou documento Word.' });
  }
  const kind = ATTACH_KINDS.includes(req.body.kind) ? req.body.kind : 'outro';
  const b64 = String(req.body.data || '');
  if (!fileName) return res.status(400).json({ error: 'Nome do arquivo é obrigatório.' });
  if (!b64) return res.status(400).json({ error: 'Arquivo vazio.' });

  let buf;
  try { buf = Buffer.from(b64, 'base64'); } catch { return res.status(400).json({ error: 'Arquivo inválido.' }); }
  if (!buf.length) return res.status(400).json({ error: 'Arquivo vazio.' });
  if (buf.length > MAX_ATTACH_BYTES) return res.status(413).json({ error: 'Arquivo acima do limite de 3 MB.' });

  const mime = mimeDoConteudo(buf, mimeInformado);
  if (!mime) return res.status(415).json({ error: 'O conteúdo do arquivo não corresponde a um formato permitido. Verifique se o arquivo não está corrompido ou renomeado.' });

  // Confirma que o registro dono do anexo existe.
  const table = {
    payable: 'erp_payables', receivable: 'erp_receivables', viatico: 'erp_viaticos_despesas',
    colab_cnh: 'erp_colaboradores', colab_veiculo: 'erp_colaboradores', colab_seguro: 'erp_colaboradores',
    viatico_km: 'erp_viaticos_km', viatico_cotacao: 'erp_viaticos_solicitacoes', viatico_prestacao: 'erp_viaticos_solicitacoes',
    contrato: 'erp_contratos', rh_doc: 'erp_colaboradores', rh_admissao_doc: 'erp_rh_admissoes',
    envio_termo: 'erp_estoque_movimentos', rc_orcamento: 'erp_compra_req_orcamentos', termo_lote: 'erp_estoque_termos'
  }[req.params.type];
  const own = await query(`SELECT id FROM ${table} WHERE id=$1`, [Number(req.params.id)]);
  if (!own.length) return res.status(404).json({ error: (ehAnexoColaborador(req.params.type) || req.params.type === 'rh_doc') ? 'Colaborador não encontrado.' : req.params.type === 'contrato' ? 'Contrato não encontrado.' : req.params.type === 'rh_admissao_doc' ? 'Processo de admissão não encontrado.' : 'Título não encontrado.' });

  // No dossiê de RH o que identifica o documento é o TIPO (rg, cpf, ctps…),
  // não o `kind` — que é a lista fechada compartilhada com boletos e notas.
  const docTipo = req.params.type === 'rh_doc'
    ? (RH_DOC_TIPOS.some(d => d.cod === req.body.doc_tipo) ? req.body.doc_tipo : 'outro')
    : req.params.type === 'rh_admissao_doc'
    // Currículo é um tipo à parte, fora do catálogo de avaliações — fica
    // sempre acessível no card, em toda etapa, e não some no meio do funil.
    ? (req.body.doc_tipo === 'curriculo' || RH_AVAL_TIPOS.some(d => d.cod === req.body.doc_tipo) ? req.body.doc_tipo : 'outro')
    : req.params.type === 'viatico_km'
    ? (['odometro_inicial', 'odometro_final'].includes(req.body.doc_tipo) ? req.body.doc_tipo : 'outro')
    // Impressão digital (SHA-256) do PDF do Flash importado: uma nova importação reconhece o mesmo arquivo e não o guarda duas vezes.
    : req.params.type === 'viatico_prestacao' && typeof req.body.doc_tipo === 'string' && /^[0-9a-f]{64}$/.test(req.body.doc_tipo)
    ? req.body.doc_tipo
    : null;

  const ins = await query(
    `INSERT INTO erp_attachments (entity_type, entity_id, kind, file_name, mime_type, byte_size, data, uploaded_by, doc_tipo)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [req.params.type, Number(req.params.id), kind, fileName, mime, buf.length, buf, req.user.id, docTipo]
  );
  res.json({ ok: true, id: ins[0].id });
}));

// Excluir um anexo.
app.delete('/api/attachments/:id', requireAuth, h(async (req, res) => {
  const rows = await query('SELECT entity_type, entity_id FROM erp_attachments WHERE id=$1', [Number(req.params.id)]);
  const a = rows[0];
  if (!a) return res.status(404).json({ error: 'Anexo não encontrado.' });
  const page = pageForType(a.entity_type);
  // Mesma exceção do upload: o colaborador troca a própria foto do odômetro
  // enquanto o registro é rascunho, mesmo tendo só leitura em Viáticos.
  const kmPropria = a.entity_type === 'viatico_km' && await anexoKmNoEscopo(req.user, a.entity_id);
  if (req.user.role !== 'admin' && !canEdit(req.user, page) && !kmPropria) {
    return res.status(403).json({ error: 'Sem permissão para excluir.' });
  }
  if (a.entity_type === 'viatico' && !(await anexoViaticoNoEscopo(req.user, a.entity_id))) {
    return res.status(403).json({ error: 'Este anexo pertence à viagem de outro colaborador.' });
  }
  if (a.entity_type === 'viatico_km') {
    if (!(await anexoKmNoEscopo(req.user, a.entity_id))) {
      return res.status(403).json({ error: 'Esta foto pertence à viagem de outro colaborador.' });
    }
    const st = (await query('SELECT status FROM erp_viaticos_km WHERE id=$1', [a.entity_id]))[0];
    if (st && !['rascunho', 'rejeitado'].includes(st.status)) {
      return res.status(409).json({ error: 'Este registro já foi enviado — a foto faz parte da comprovação.' });
    }
  }
  if (a.entity_type === 'rc_orcamento') {
    const st = (await query('SELECT r.status FROM erp_compra_req_orcamentos o JOIN erp_compra_requisicoes r ON r.id = o.requisicao_id WHERE o.id=$1', [a.entity_id]))[0];
    if (st && st.status !== 'em_cotacao') return res.status(409).json({ error: 'A requisição já saiu da cotação: os anexos dos orçamentos ficam congelados.' });
  }
  await query('DELETE FROM erp_attachments WHERE id=$1', [Number(req.params.id)]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Configurações: categorias (despesa/receita/fornecedor) e centros de custo
// ------------------------------------------------------------
const CAT_TYPES = ['despesa', 'receita', 'fornecedor'];

// Leitura: qualquer usuário autenticado (precisa para popular os formulários).
// Só itens ATIVOS — o que está desativado some das opções de novos lançamentos,
// mas continua valendo para os lançamentos já existentes.
app.get('/api/settings', requireAuth, h(async (req, res) => {
  const cats = await query('SELECT id, type, name FROM erp_categories WHERE active = true ORDER BY type, name');
  const ccs = await query('SELECT id, name FROM erp_cost_centers WHERE active = true ORDER BY name');
  const grouped = { despesa: [], receita: [], fornecedor: [] };
  cats.forEach(c => grouped[c.type].push(c.name));
  res.json({ categories: grouped, costCenters: ccs.map(c => c.name) });
}));

// Gestão completa (inclui inativos) — somente o super-administrador.
app.get('/api/settings/manage', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const cats = await query('SELECT id, type, name, active FROM erp_categories ORDER BY type, name');
  const ccs = await query('SELECT id, name, active FROM erp_cost_centers ORDER BY name');
  res.json({ categories: cats, costCenters: ccs });
}));

app.post('/api/settings/categories', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const type = req.body.type, name = sanitize(req.body.name);
  if (!CAT_TYPES.includes(type)) return res.status(400).json({ error: 'Tipo de categoria inválido.' });
  if (!name) return res.status(400).json({ error: 'Informe o nome da categoria.' });
  const dup = await query('SELECT id FROM erp_categories WHERE type=$1 AND lower(name)=lower($2)', [type, name]);
  if (dup.length) return res.status(409).json({ error: 'Já existe uma categoria com este nome.' });
  const ins = await query('INSERT INTO erp_categories (type, name) VALUES ($1,$2) RETURNING id', [type, name]);
  res.json({ ok: true, id: ins[0].id });
}));

// Renomear (propaga para os lançamentos já cadastrados) e/ou ativar/desativar.
app.put('/api/settings/categories/:id', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query('SELECT * FROM erp_categories WHERE id=$1', [id]);
  const cat = rows[0];
  if (!cat) return res.status(404).json({ error: 'Categoria não encontrada.' });

  const name = sanitize(req.body.name);
  const active = req.body.active;
  if (name && name !== cat.name) {
    const dup = await query('SELECT id FROM erp_categories WHERE type=$1 AND lower(name)=lower($2) AND id<>$3', [cat.type, name, id]);
    if (dup.length) return res.status(409).json({ error: 'Já existe uma categoria com este nome.' });
    await query('UPDATE erp_categories SET name=$1 WHERE id=$2', [name, id]);
    // Propaga o novo nome para os lançamentos que já usam a categoria antiga.
    if (cat.type === 'despesa') {
      await query('UPDATE erp_payables SET category=$1 WHERE category=$2', [name, cat.name]);
      await query("UPDATE erp_budgets SET category=$1 WHERE category=$2 AND type='despesa'", [name, cat.name]);
    } else if (cat.type === 'receita') {
      await query('UPDATE erp_receivables SET category=$1 WHERE category=$2', [name, cat.name]);
      await query("UPDATE erp_budgets SET category=$1 WHERE category=$2 AND type='receita'", [name, cat.name]);
    } else {
      await query('UPDATE erp_suppliers SET category=$1 WHERE category=$2', [name, cat.name]);
    }
  }
  if (typeof active === 'boolean') await query('UPDATE erp_categories SET active=$1 WHERE id=$2', [active, id]);
  res.json({ ok: true });
}));

// Exclui a categoria — só se não estiver em uso em nenhum lançamento
// (caso contrário, oriente a desativar em vez de excluir).
app.delete('/api/settings/categories/:id', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query('SELECT * FROM erp_categories WHERE id=$1', [id]);
  const cat = rows[0];
  if (!cat) return res.status(404).json({ error: 'Categoria não encontrada.' });

  let used = 0;
  if (cat.type === 'despesa') {
    used = (await query('SELECT COUNT(*)::int AS n FROM erp_payables WHERE category=$1', [cat.name]))[0].n
         + (await query("SELECT COUNT(*)::int AS n FROM erp_budgets WHERE category=$1 AND type='despesa'", [cat.name]))[0].n;
  } else if (cat.type === 'receita') {
    used = (await query('SELECT COUNT(*)::int AS n FROM erp_receivables WHERE category=$1', [cat.name]))[0].n
         + (await query("SELECT COUNT(*)::int AS n FROM erp_budgets WHERE category=$1 AND type='receita'", [cat.name]))[0].n;
  } else {
    used = (await query('SELECT COUNT(*)::int AS n FROM erp_suppliers WHERE category=$1', [cat.name]))[0].n;
  }
  if (used > 0) return res.status(409).json({ error: `Esta categoria está em uso em ${used} registro(s). Desative-a em vez de excluir.` });
  await query('DELETE FROM erp_categories WHERE id=$1', [id]);
  res.json({ ok: true });
}));

app.post('/api/settings/cost-centers', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const name = sanitize(req.body.name);
  if (!name) return res.status(400).json({ error: 'Informe o nome do centro de custo.' });
  const dup = await query('SELECT id FROM erp_cost_centers WHERE lower(name)=lower($1)', [name]);
  if (dup.length) return res.status(409).json({ error: 'Já existe um centro de custo com este nome.' });
  const ins = await query('INSERT INTO erp_cost_centers (name) VALUES ($1) RETURNING id', [name]);
  res.json({ ok: true, id: ins[0].id });
}));

app.put('/api/settings/cost-centers/:id', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query('SELECT * FROM erp_cost_centers WHERE id=$1', [id]);
  const cc = rows[0];
  if (!cc) return res.status(404).json({ error: 'Centro de custo não encontrado.' });

  const name = sanitize(req.body.name);
  const active = req.body.active;
  if (name && name !== cc.name) {
    const dup = await query('SELECT id FROM erp_cost_centers WHERE lower(name)=lower($1) AND id<>$2', [name, id]);
    if (dup.length) return res.status(409).json({ error: 'Já existe um centro de custo com este nome.' });
    await query('UPDATE erp_cost_centers SET name=$1 WHERE id=$2', [name, id]);
    await query('UPDATE erp_payables SET cost_center=$1 WHERE cost_center=$2', [name, cc.name]);
  }
  if (typeof active === 'boolean') await query('UPDATE erp_cost_centers SET active=$1 WHERE id=$2', [active, id]);
  res.json({ ok: true });
}));

app.delete('/api/settings/cost-centers/:id', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query('SELECT * FROM erp_cost_centers WHERE id=$1', [id]);
  const cc = rows[0];
  if (!cc) return res.status(404).json({ error: 'Centro de custo não encontrado.' });
  const used = (await query('SELECT COUNT(*)::int AS n FROM erp_payables WHERE cost_center=$1', [cc.name]))[0].n;
  if (used > 0) return res.status(409).json({ error: `Este centro de custo está em uso em ${used} título(s). Desative-o em vez de excluir.` });
  await query('DELETE FROM erp_cost_centers WHERE id=$1', [id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Configurações gerais da empresa
// ------------------------------------------------------------
// Leitura liberada para qualquer usuário autenticado (o relatório em PDF de
// Contas a Pagar usa esses dados no cabeçalho, mesmo para quem não é super-admin).
app.get('/api/company', requireAuth, h(async (req, res) => {
  const rows = await query('SELECT legal_name, trade_name, cnpj, address, phone, email FROM erp_company_settings WHERE id=1');
  res.json(rows[0] || {});
}));

app.put('/api/company', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const b = req.body;
  await query(`INSERT INTO erp_company_settings (id, legal_name, trade_name, cnpj, address, phone, email, updated_at)
    VALUES (1,$1,$2,$3,$4,$5,$6,now())
    ON CONFLICT (id) DO UPDATE SET legal_name=$1, trade_name=$2, cnpj=$3, address=$4, phone=$5, email=$6, updated_at=now()`,
    [sanitize(b.legal_name), sanitize(b.trade_name), rhFormatarDocumento(sanitize(b.cnpj)),
     sanitize(b.address), rhFormatarTelefone(sanitize(b.phone)), sanitize(b.email)]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Log de auditoria (somente o super-administrador)
// ------------------------------------------------------------
app.get('/api/audit-log', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const conds = [], params = [];
  if (req.query.de) { params.push(req.query.de); conds.push(`created_at >= $${params.length}::date`); }
  if (req.query.ate) { params.push(req.query.ate); conds.push(`created_at < ($${params.length}::date + interval '1 day')`); }
  if (req.query.q) { params.push('%' + req.query.q + '%'); conds.push(`(user_name ILIKE $${params.length} OR action ILIKE $${params.length})`); }
  const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
  const rows = await query(`SELECT id, user_name, action, created_at FROM erp_audit_log ${where} ORDER BY created_at DESC LIMIT 500`, params);
  res.json(rows);
}));

// ------------------------------------------------------------
// Conciliação Bancária
// ------------------------------------------------------------
app.get('/api/bank', requireAuth, requireViewAny(['conciliacao']), h(async (req, res) => {
  res.json(await query('SELECT * FROM erp_bank_transactions ORDER BY txn_date DESC, id DESC'));
}));

// Extrato x ERP: os dois saldos só são comparáveis no mesmo dia, o do último lançamento importado. A diferença sai de duas causas: título baixado até esse
// dia sem linha do extrato ligada a ele (`semExtrato`) e linha do extrato ainda não conciliada (`aConciliar`).
app.get('/api/bank/resumo', requireAuth, requireViewAny(['conciliacao']), h(async (req, res) => {
  const ext = (await query(`SELECT MAX(txn_date) AS ate, COALESCE(SUM(amount),0) AS total, COUNT(*) FILTER (WHERE NOT reconciled)::int AS n,
    COALESCE(SUM(amount) FILTER (WHERE NOT reconciled),0) AS pendente FROM erp_bank_transactions WHERE auto_generated=false OR reconciled`))[0];
  if (!ext.ate) return res.json({ ate: null });
  const cx = await caixaAtual(), erp = ext.ate < cx.hoje ? cx.saldoEm(ext.ate) : cx.saldo;
  const semExtrato = await query(`
    SELECT payment_date AS dia, description AS descricao, -amount AS valor FROM erp_payables p WHERE status='pago' AND payment_date <= $1
       AND NOT EXISTS (SELECT 1 FROM erp_bank_transactions b WHERE b.reconciled AND b.matched_type='payable' AND b.matched_id=p.id)
    UNION ALL
    SELECT receipt_date, description, amount FROM erp_receivables r WHERE status='recebido' AND receipt_date <= $1
       AND NOT EXISTS (SELECT 1 FROM erp_bank_transactions b WHERE b.reconciled AND b.matched_type='receivable' AND b.matched_id=r.id)
    ORDER BY 1, 2`, [ext.ate]);
  res.json({ ate: ext.ate, dias: Math.round((Date.parse(cx.hoje) - Date.parse(ext.ate)) / 86400000), extrato: centavos(n(ext.total)), erp,
    diferenca: centavos(erp - n(ext.total)), aConciliar: { n: ext.n, v: centavos(n(ext.pendente)) }, semExtrato: semExtrato.map(r => ({ ...r, valor: n(r.valor) })) });
}));

app.post('/api/bank', requireAuth, requireEdit('conciliacao'), h(async (req, res) => {
  const b = req.body;
  if (!isDate(b.txn_date)) return res.status(400).json({ error: 'Data inválida.' });
  if (!sanitize(b.description)) return res.status(400).json({ error: 'Descrição é obrigatória.' });
  const amount = Number(b.amount);
  if (!isFinite(amount) || amount === 0) return res.status(400).json({ error: 'Valor inválido.' });
  const rows = await query('INSERT INTO erp_bank_transactions (txn_date, description, amount, imported_batch) VALUES ($1,$2,$3,$4) RETURNING id',
    [b.txn_date, sanitize(b.description), amount, 'manual']);
  res.json({ ok: true, id: rows[0].id });
}));

// Importação de extrato CSV: colunas data;descricao;valor (ou data,descricao,valor)
app.post('/api/bank/import', requireAuth, requireEdit('conciliacao'), h(async (req, res) => {
  const text = String(req.body.csv || '');
  if (!text.trim()) return res.status(400).json({ error: 'Arquivo vazio.' });
  const batch = 'import-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '');
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  const parseAmount = s => {
    s = String(s).trim().replace(/["'R$\s]/g, '');
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // formato BR
    return Number(s);
  };
  const toISO = s => {
    s = String(s).trim().replace(/"/g, '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
  };
  let ok = 0, skipped = 0, duplicated = 0;
  for (const line of lines) {
    const sep = line.includes(';') ? ';' : ',';
    const parts = line.split(sep);
    if (parts.length < 3) { skipped++; continue; }
    const date = toISO(parts[0]);
    const amount = parseAmount(parts[parts.length - 1]);
    const desc = parts.slice(1, parts.length - 1).join(' ').replace(/"/g, '').trim();
    if (!date || !desc || !isFinite(amount) || amount === 0) { skipped++; continue; }
    // Evita duplicar: se já existe um lançamento idêntico (mesma data,
    // descrição e valor), pula — assim reimportar o mesmo extrato (ou um
    // período que se sobrepõe a uma importação anterior) não duplica linhas.
    const dup = await query(
      'SELECT id FROM erp_bank_transactions WHERE txn_date=$1 AND amount=$2 AND description=$3 LIMIT 1',
      [date, amount, desc]
    );
    if (dup.length) { duplicated++; continue; }
    await query('INSERT INTO erp_bank_transactions (txn_date, description, amount, imported_batch) VALUES ($1,$2,$3,$4)', [date, desc, amount, batch]);
    ok++;
  }
  res.json({ ok: true, imported: ok, skipped, duplicated });
}));

// Sugestões de conciliação: títulos com mesmo valor, em janela de ±7 dias
app.get('/api/bank/:id/suggestions', requireAuth, requireViewAny(['conciliacao']), h(async (req, res) => {
  const rows0 = await query('SELECT * FROM erp_bank_transactions WHERE id = $1', [req.params.id]);
  const t = rows0[0];
  if (!t) return res.status(404).json({ error: 'Lançamento não encontrado.' });
  const abs = Math.abs(t.amount);
  let rows;
  if (t.amount < 0) {
    rows = await query(`
      SELECT p.id, p.description, p.amount, p.due_date AS ref_date, p.status, s.name AS party, 'payable' AS kind
      FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id = p.supplier_id
      WHERE ABS(p.amount - $1) < 0.01
        AND ABS(p.due_date - $2::date) <= 7
      ORDER BY ABS(p.due_date - $2::date)`, [abs, t.txn_date]);
  } else {
    rows = await query(`
      SELECT r.id, r.description, r.amount, r.due_date AS ref_date, r.status, r.client_name AS party, 'receivable' AS kind
      FROM erp_receivables r
      WHERE ABS(r.amount - $1) < 0.01
        AND ABS(r.due_date - $2::date) <= 7
      ORDER BY ABS(r.due_date - $2::date)`, [abs, t.txn_date]);
  }
  res.json(rows);
}));

app.post('/api/bank/:id/reconcile', requireAuth, requireEdit('conciliacao'), h(async (req, res) => {
  const { matched_type, matched_id } = req.body;
  const rows0 = await query('SELECT * FROM erp_bank_transactions WHERE id = $1', [req.params.id]);
  const t = rows0[0];
  if (!t) return res.status(404).json({ error: 'Lançamento não encontrado.' });

  if (matched_type === 'payable' && matched_id) {
    await query(`UPDATE erp_payables SET status='pago', payment_date=COALESCE(payment_date, $1) WHERE id=$2`, [t.txn_date, matched_id]);
  } else if (matched_type === 'receivable' && matched_id) {
    await query(`UPDATE erp_receivables SET status='recebido', receipt_date=COALESCE(receipt_date, $1) WHERE id=$2`, [t.txn_date, matched_id]);
  }
  await query('UPDATE erp_bank_transactions SET reconciled=true, matched_type=$1, matched_id=$2 WHERE id=$3',
    [matched_type || 'manual', matched_id || null, req.params.id]);
  // Se já existia um lançamento automático (gerado ao Baixar/Receber) para o
  // mesmo título, ele foi substituído por este de verdade — remove o duplicado
  // para não sobrar um "pendente" fantasma na lista.
  if (matched_type && matched_id) {
    await query(`DELETE FROM erp_bank_transactions WHERE matched_type=$1 AND matched_id=$2 AND auto_generated=true AND id<>$3`,
      [matched_type, matched_id, req.params.id]);
  }
  res.json({ ok: true });
}));

app.post('/api/bank/:id/unreconcile', requireAuth, requireEdit('conciliacao'), h(async (req, res) => {
  await query('UPDATE erp_bank_transactions SET reconciled=false, matched_type=NULL, matched_id=NULL WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

app.delete('/api/bank/:id', requireAuth, requireEdit('conciliacao'), h(async (req, res) => {
  await query('DELETE FROM erp_bank_transactions WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Orçamento
// ------------------------------------------------------------
app.get('/api/budgets/:year', requireAuth, requireViewAny(['orcamento','orcadoreal']), h(async (req, res) => {
  const year = Number(req.params.year);
  res.json(await query('SELECT * FROM erp_budgets WHERE year = $1 ORDER BY type, category, month', [year]));
}));

// Upsert em lote: [{month, type, category, cost_center, amount}, ...]. Sem
// cost_center (ou vazio) grava '' — "Geral", a mesma convenção do banco.
app.post('/api/budgets/:year', requireAuth, requireEdit('orcamento'), h(async (req, res) => {
  const year = Number(req.params.year);
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!year || year < 2000 || year > 2100) return res.status(400).json({ error: 'Ano inválido.' });
  for (const it of items) {
    const m = Number(it.month), a = Number(it.amount);
    if (m < 1 || m > 12 || !['receita', 'despesa'].includes(it.type) || !sanitize(it.category) || !isFinite(a) || a < 0) continue;
    await query(`INSERT INTO erp_budgets (year, month, type, category, cost_center, amount) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (year, month, type, category, cost_center) DO UPDATE SET amount = excluded.amount`,
      [year, m, it.type, sanitize(it.category), sanitize(it.cost_center) || '', a]);
  }
  res.json({ ok: true });
}));

// Business Plan do ano: vendas previstas (digitadas à mão) e a meta de despesas em % do BP (padrão 8%).
app.get('/api/budgets/:year/bp', requireAuth, requireViewAny(['orcamento','orcadoreal']), h(async (req, res) => {
  const year = Number(req.params.year);
  // tenta com o detalhe das vendas (por mês, qtd, fonte); se o banco ainda não tiver as colunas, recua para as versões antigas
  const SELS = [
    'vendas_previstas, meta_pct, observacao, updated_at, vendas_realizadas, vendas_realizadas_ate, vendas_realizadas_meses, vendas_realizadas_qtd, vendas_realizadas_fonte',
    'vendas_previstas, meta_pct, observacao, updated_at, vendas_realizadas, vendas_realizadas_ate',
    'vendas_previstas, meta_pct, observacao, updated_at'];
  let r;
  for (let i = 0; i < SELS.length; i++) {
    try { r = (await query('SELECT ' + SELS[i] + ' FROM erp_budget_bp WHERE year = $1', [year]))[0]; break; }
    catch (e) { if (i === SELS.length - 1 || !(e.code === '42703' || /vendas_realizadas/.test(String(e.message || '')))) throw e; }
  }
  res.json(r
    ? { year, vendas_previstas: Number(r.vendas_previstas), meta_pct: Number(r.meta_pct), observacao: r.observacao, updated_at: r.updated_at,
        vendas_realizadas: r.vendas_realizadas == null ? null : Number(r.vendas_realizadas), vendas_realizadas_ate: r.vendas_realizadas_ate ? String(r.vendas_realizadas_ate).slice(0, 10) : null,
        vendas_meses: r.vendas_realizadas_meses || null, vendas_realizadas_qtd: r.vendas_realizadas_qtd == null ? null : Number(r.vendas_realizadas_qtd), vendas_realizadas_fonte: r.vendas_realizadas_fonte || null }
    : { year, vendas_previstas: null, meta_pct: 8, observacao: null, updated_at: null, vendas_realizadas: null, vendas_realizadas_ate: null, vendas_meses: null, vendas_realizadas_qtd: null, vendas_realizadas_fonte: null });
}));
app.put('/api/budgets/:year/bp', requireAuth, requireEdit('orcamento'), h(async (req, res) => {
  const year = Number(req.params.year);
  if (!year || year < 2000 || year > 2100) return res.status(400).json({ error: 'Ano inválido.' });
  const vendas = Number(req.body.vendas_previstas), meta = Number(req.body.meta_pct);
  if (!isFinite(vendas) || vendas < 0) return res.status(400).json({ error: 'Informe as vendas previstas do BP (valor maior ou igual a zero).' });
  if (!isFinite(meta) || meta < 0 || meta > 100) return res.status(400).json({ error: 'A meta de despesas deve ficar entre 0% e 100% do BP.' });
  const obs = sanitize(req.body.observacao) || null;
  await query(`INSERT INTO erp_budget_bp (year, vendas_previstas, meta_pct, observacao, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5, now())
    ON CONFLICT (year) DO UPDATE SET vendas_previstas = excluded.vendas_previstas, meta_pct = excluded.meta_pct, observacao = excluded.observacao,
      updated_by = excluded.updated_by, updated_at = now()`, [year, vendas, meta, obs, req.user.id]);
  res.json({ ok: true });
}));

// Vendas realizadas do ano até o momento (digitadas à mão enquanto não há integração com o sistema de vendas). valor vazio/null limpa.
app.put('/api/budgets/:year/bp/vendas-realizadas', requireAuth, requireEdit('orcamento'), h(async (req, res) => {
  const year = Number(req.params.year);
  if (!year || year < 2000 || year > 2100) return res.status(400).json({ error: 'Ano inválido.' });
  const bruto = req.body.valor, valor = (bruto === null || bruto === undefined || bruto === '') ? null : Number(bruto);
  if (valor !== null && (!isFinite(valor) || valor < 0)) return res.status(400).json({ error: 'Informe as vendas realizadas (valor maior ou igual a zero).' });
  const ate = valor === null ? null : (/^\d{4}-\d{2}-\d{2}$/.test(String(req.body.ate || '')) ? req.body.ate : new Date().toISOString().slice(0, 10));
  // detalhe opcional (importação da planilha): prêmio e nº de apólices por mês. Salvar à mão (sem detalhe) apaga o detalhe anterior.
  let meses = null, qtd = null, fonte = null;
  const m = req.body.meses;
  if (valor !== null && m && Array.isArray(m.valores) && m.valores.length === 12) {
    const vs = m.valores.map(Number), qs = (Array.isArray(m.qtds) ? m.qtds : []).slice(0, 12).map(Number);
    if (vs.some(v => !isFinite(v) || v < 0) || qs.length !== 12 || qs.some(q => !isFinite(q) || q < 0)) return res.status(400).json({ error: 'Detalhe mensal inválido.' });
    meses = JSON.stringify({ valores: vs.map(v => Math.round(v * 100) / 100), qtds: qs.map(q => Math.round(q)) });
    qtd = Number.isFinite(Number(req.body.qtd)) ? Math.round(Number(req.body.qtd)) : null;
    fonte = sanitize(req.body.fonte) || null;
  }
  try {
    await query(`INSERT INTO erp_budget_bp (year, vendas_realizadas, vendas_realizadas_ate, vendas_realizadas_meses, vendas_realizadas_qtd, vendas_realizadas_fonte, updated_by, updated_at)
      VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7, now())
      ON CONFLICT (year) DO UPDATE SET vendas_realizadas = excluded.vendas_realizadas, vendas_realizadas_ate = excluded.vendas_realizadas_ate,
        vendas_realizadas_meses = excluded.vendas_realizadas_meses, vendas_realizadas_qtd = excluded.vendas_realizadas_qtd, vendas_realizadas_fonte = excluded.vendas_realizadas_fonte,
        updated_by = excluded.updated_by, updated_at = now()`, [year, valor, ate, meses, qtd, fonte, req.user.id]);
  } catch (e) {
    if (!(e.code === '42703' || /vendas_realizadas/.test(String(e.message || '')))) throw e;
    // banco sem as colunas do detalhe: o valor total ainda pode ser salvo (só não dá para guardar o mês a mês)
    if (meses) return res.status(409).json({ error: 'O banco ainda não tem as colunas do detalhe mensal das vendas. Rode a migração supabase/migrations/2026-12-10-vendas-realizadas-detalhe.sql.' });
    try {
      await query(`INSERT INTO erp_budget_bp (year, vendas_realizadas, vendas_realizadas_ate, updated_by, updated_at) VALUES ($1,$2,$3,$4, now())
        ON CONFLICT (year) DO UPDATE SET vendas_realizadas = excluded.vendas_realizadas, vendas_realizadas_ate = excluded.vendas_realizadas_ate, updated_by = excluded.updated_by, updated_at = now()`, [year, valor, ate, req.user.id]);
    } catch (e2) {
      if (e2.code === '42703' || /vendas_realizadas/.test(String(e2.message || ''))) return res.status(409).json({ error: 'O banco ainda não tem as colunas de vendas realizadas. Rode a migração supabase/migrations/2026-12-10-vendas-realizadas.sql.' });
      throw e2;
    }
  }
  res.json({ ok: true });
}));
// Detalhamento de uma linha do orçamento em sub-categorias (ex.: Viáticos > Alimentação, Hospedagem...).
// A linha continua existindo em erp_budgets com o TOTAL de cada mês (a soma das sub-categorias), então
// Orçado x Realizado, KPIs e exportações seguem iguais; erp_budget_subs guarda só o detalhe.
const ORC_DETALHAVEIS = ['Viáticos'];
const orcSemTabela = e => e && (e.code === '42P01' || /erp_budget_subs/.test(String(e.message || '')));
app.get('/api/budgets/:year/subs', requireAuth, requireViewAny(['orcamento','orcadoreal']), h(async (req, res) => {
  try {
    res.json(await query('SELECT type, category, cost_center, sub, month, amount FROM erp_budget_subs WHERE year = $1 ORDER BY category, cost_center, sub, month', [Number(req.params.year)]));
  } catch (e) { if (orcSemTabela(e)) return res.json([]); throw e; }
}));
// Substitui o detalhamento de UMA linha (categoria + centro de custo) e regrava o total dela em erp_budgets.
// Corpo: { category, cost_center, subs: [{ sub, valores: [12 números] }] }. subs vazio = remove o detalhamento (o total fica como está).
app.post('/api/budgets/:year/subs', requireAuth, requireEdit('orcamento'), h(async (req, res) => {
  const year = Number(req.params.year);
  if (!year || year < 2000 || year > 2100) return res.status(400).json({ error: 'Ano inválido.' });
  const category = sanitize(req.body.category), cc = sanitize(req.body.cost_center) || '';
  if (!ORC_DETALHAVEIS.includes(category)) return res.status(400).json({ error: 'Esta categoria não aceita detalhamento.' });
  const subs = Array.isArray(req.body.subs) ? req.body.subs : [];
  const limpas = [], vistos = new Set();
  for (const x of subs) {
    const nome = String(sanitize(x && x.sub) || '').slice(0, 60);
    if (!nome) return res.status(400).json({ error: 'Toda sub-categoria precisa de um nome.' });
    if (vistos.has(nome.toLowerCase())) return res.status(400).json({ error: 'Sub-categoria repetida: ' + nome + '.' });
    vistos.add(nome.toLowerCase());
    const v = Array.isArray(x.valores) ? x.valores.slice(0, 12).map(Number) : [];
    while (v.length < 12) v.push(0);
    if (v.some(n => !isFinite(n) || n < 0)) return res.status(400).json({ error: 'Valores inválidos em ' + nome + '.' });
    limpas.push({ nome, v });
  }
  try {
    await query('DELETE FROM erp_budget_subs WHERE year=$1 AND type=$2 AND category=$3 AND cost_center=$4', [year, 'despesa', category, cc]);
    for (const x of limpas) for (let m = 1; m <= 12; m++) {
      await query('INSERT INTO erp_budget_subs (year, type, category, cost_center, sub, month, amount) VALUES ($1,$2,$3,$4,$5,$6,$7)', [year, 'despesa', category, cc, x.nome, m, x.v[m - 1]]);
    }
  } catch (e) {
    if (orcSemTabela(e)) return res.status(409).json({ error: 'O detalhamento do orçamento precisa de uma atualização do banco (migração 2026-12-08-orcamento-subcategorias.sql). Peça para aplicá-la e tente de novo.' });
    throw e;
  }
  if (limpas.length) for (let m = 1; m <= 12; m++) {
    const total = limpas.reduce((q, x) => q + x.v[m - 1], 0);
    await query(`INSERT INTO erp_budgets (year, month, type, category, cost_center, amount) VALUES ($1,$2,'despesa',$3,$4,$5)
      ON CONFLICT (year, month, type, category, cost_center) DO UPDATE SET amount = excluded.amount`, [year, m, category, cc, total]);
  }
  res.json({ ok: true });
}));
// Apagar a linha/categoria do orçamento leva o detalhamento junto.
const orcLimpaSubs = async (year, category, cc) => {
  try {
    if (cc === undefined) await query("DELETE FROM erp_budget_subs WHERE year=$1 AND type='despesa' AND category=$2", [year, category]);
    else await query("DELETE FROM erp_budget_subs WHERE year=$1 AND type='despesa' AND category=$2 AND cost_center=$3", [year, category, cc]);
  } catch (e) { if (!orcSemTabela(e)) throw e; }
};

// Remove a categoria inteira — todos os centros de custo dela junto. É a
// ação do cabeçalho do grupo, não de uma linha só.
app.delete('/api/budgets/:year/category', requireAuth, requireEdit('orcamento'), h(async (req, res) => {
  const { type, category } = req.body;
  await query('DELETE FROM erp_budgets WHERE year=$1 AND type=$2 AND category=$3', [Number(req.params.year), type, category]);
  if (type === 'despesa') await orcLimpaSubs(Number(req.params.year), category);
  res.json({ ok: true });
}));

// Remove só UMA linha (um centro de custo dentro de uma categoria) — pra
// tirar um departamento sem apagar a categoria toda.
app.delete('/api/budgets/:year/line', requireAuth, requireEdit('orcamento'), h(async (req, res) => {
  const { type, category, cost_center } = req.body;
  await query('DELETE FROM erp_budgets WHERE year=$1 AND type=$2 AND category=$3 AND cost_center=$4',
    [Number(req.params.year), type, category, sanitize(cost_center) || '']);
  if (type === 'despesa') await orcLimpaSubs(Number(req.params.year), category, sanitize(cost_center) || '');
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Relatórios / agregações
// ------------------------------------------------------------

// ---- Viáticos no realizado: custo de viagem, sem o dinheiro em trânsito ----
//
// São duas categorias com papéis opostos em Contas a Pagar:
//
//   "Repasse de Viáticos" -> carga da carteira Flash. NÃO é custo: o dinheiro
//        troca de lugar (conta -> cartão) e continua sendo da empresa. Fica
//        só no Fluxo de Caixa, onde a pergunta é quando o dinheiro saiu.
//   "Viáticos"            -> reembolso ao colaborador que pagou do bolso
//        (cartão recusado, pedágio, adiantamento). Isso É custo, e muitas
//        dessas viagens não têm comprovante lançado na seção Viáticos.
//
// Então o realizado soma as DUAS fontes:
//
//   realizado(Viáticos) = despesas comprovadas na seção Viáticos
//                       + reembolsos pagos na categoria "Viáticos"
//
// A data é a da DESPESA (e a do pagamento, no reembolso), não a do repasse: um
// almoço em 05/08 é custo de agosto, tenha o cartão sido carregado em julho.
//
// Consequência que precisa estar visível na tela: viagem paga por cartão e sem
// comprovante lançado entra como R$ 0. O número depende da comprovação em dia.
const CAT_VIATICOS = 'Viáticos';
const CAT_REPASSE_VIATICOS = 'Repasse de Viáticos';

const SQL_VIATICOS_POR_MES = `
  SELECT EXTRACT(MONTH FROM d.data)::int AS month, SUM(d.valor) AS total
    FROM erp_viaticos_despesas d
   WHERE EXTRACT(YEAR FROM d.data) = $1
   GROUP BY month`;

// Mesmo universo de SQL_VIATICOS_POR_MES (todas as despesas lançadas), aberto por categoria da despesa:
// é o realizado de cada sub-categoria do orçamento de Viáticos (alimentação, hospedagem, combustível...).
const SQL_VIATICOS_POR_CATEGORIA = `
  SELECT EXTRACT(MONTH FROM d.data)::int AS month, d.categoria AS categoria, SUM(d.valor) AS total
    FROM erp_viaticos_despesas d
   WHERE EXTRACT(YEAR FROM d.data) = $1
   GROUP BY 1, 2`;

// Somar por (mês, categoria) ANTES de responder. Viáticos passa a chegar por
// duas fontes, e há consumidor que faz `.find(...)` por categoria em vez de
// acumular — com duas linhas, esse pegaria só a primeira e perderia a outra.
function somarPorMesCategoria(linhas) {
  const m = new Map();
  linhas.forEach(r => {
    const k = r.month + '|' + r.category;
    m.set(k, (m.get(k) || 0) + n(r.total));
  });
  return [...m].map(([k, total]) => {
    const i = k.indexOf('|');
    return { month: Number(k.slice(0, i)), category: k.slice(i + 1), total };
  });
}

// Realizado por mês e categoria entre duas datas (pago e recebido, no dia em que aconteceu): a conta ÚNICA de receita e despesa do Dashboard, de
// Orçado x Realizado e dos Relatórios. A despesa segue a regra acima: sem o repasse à Flash e com o gasto comprovado nas viagens.
async function realizadoPorMes(de, ate) {
  const somar = linhas => [...linhas.reduce((m, r) => { const k = r.ym + '|' + r.category; return m.set(k, (m.get(k) || 0) + n(r.total)); }, new Map())]
    .map(([k, total]) => ({ ym: k.slice(0, 7), month: Number(k.slice(5, 7)), category: k.slice(8), total: centavos(total) }));
  const pagas = await query(`SELECT to_char(payment_date,'YYYY-MM') AS ym, COALESCE(category,'Sem categoria') AS category, SUM(amount) AS total FROM erp_payables
    WHERE status='pago' AND payment_date BETWEEN $1 AND $2 AND category IS DISTINCT FROM $3 GROUP BY 1, 2`, [de, ate, CAT_REPASSE_VIATICOS]);
  const viagens = await query(`SELECT to_char(data,'YYYY-MM') AS ym, $3::text AS category, SUM(valor) AS total FROM erp_viaticos_despesas
    WHERE data BETWEEN $1 AND $2 GROUP BY 1`, [de, ate, CAT_VIATICOS]);
  const recebidas = await query(`SELECT to_char(receipt_date,'YYYY-MM') AS ym, COALESCE(category,'Sem categoria') AS category, SUM(amount) AS total FROM erp_receivables
    WHERE status='recebido' AND receipt_date BETWEEN $1 AND $2 GROUP BY 1, 2`, [de, ate]);
  return { rec: somar(recebidas), desp: somar(pagas.concat(viagens)) };
}

// Realizado por mês/categoria/tipo em um ano (para Orçado x Realizado e DRE)
app.get('/api/reports/actuals/:year', requireAuth, requireViewAny(['orcadoreal','relatorios']), h(async (req, res) => {
  const y = Number(req.params.year);
  // O repasse à carteira Flash sai do realizado. E sai da resposta inteira, não
  // só da soma: sem orçamento próprio, ele apareceria na tela como uma
  // categoria "Sem orçamento" de seis dígitos.
  const real = await realizadoPorMes(`${y}-01-01`, `${y}-12-31`);
  const viaticosCat = await query(SQL_VIATICOS_POR_CATEGORIA, [y]);

  // Contexto para a tela explicar o número em vez de só mostrá-lo: as duas
  // fontes do custo, e o repasse que ficou de fora.
  const reembolsado = n((await query(
    `SELECT COALESCE(SUM(amount),0) AS v FROM erp_payables
      WHERE status='pago' AND category=$1 AND EXTRACT(YEAR FROM payment_date)=$2`, [CAT_VIATICOS, y]))[0].v);
  const repassado = n((await query(
    `SELECT COALESCE(SUM(amount),0) AS v FROM erp_payables
      WHERE status='pago' AND category=$1 AND EXTRACT(YEAR FROM payment_date)=$2`, [CAT_REPASSE_VIATICOS, y]))[0].v);
  const pend = (await query(
    `SELECT COUNT(*) FILTER (WHERE s.solicitacao_pai_id IS NULL)::int AS n, COALESCE(SUM(s.valor_liberado),0) AS v
       FROM erp_viaticos_solicitacoes s
      WHERE s.status = 'aguardando_comprovacao'`))[0];

  res.json({
    despesas: real.desp,
    receitas: real.rec,
    viaticos: {
      categoria: CAT_VIATICOS,
      comprovado: centavos(viaticosCat.reduce((s, r) => s + n(r.total), 0)),
      por_categoria: viaticosCat.map(r => ({ month: r.month, categoria: r.categoria || 'outro', total: n(r.total) })),
      reembolsado,
      repassado,
      categoria_repasse: CAT_REPASSE_VIATICOS,
      aguardando_comprovacao: { solicitacoes: pend.n, valor_liberado: n(pend.v) }
    }
  });
}));

// ---- DRE gerencial (Relatórios Gerenciais, visual Novo) ----
// regime 'caixa': pago/recebido, na data do pagamento/recebimento. 'competencia': pelo vencimento, incluindo o que ainda está pendente (previsto).
// O repasse à carteira Flash fica de fora (não é despesa) e Viáticos entra pelo comprovado, como em /api/reports/actuals.
async function dreBase(y, regime) {
  if (regime !== 'competencia') return realizadoPorMes(`${y}-01-01`, `${y}-12-31`);
  const despesas = await query(`SELECT EXTRACT(MONTH FROM due_date)::int AS month, COALESCE(category,'Sem categoria') AS category, SUM(amount) AS total
    FROM erp_payables WHERE status IN ('pago','pendente') AND EXTRACT(YEAR FROM due_date) = $1 AND category IS DISTINCT FROM $2 GROUP BY 1, 2`, [y, CAT_REPASSE_VIATICOS]);
  const viaticos = await query(SQL_VIATICOS_POR_MES, [y]);
  const receitas = await query(`SELECT EXTRACT(MONTH FROM due_date)::int AS month, COALESCE(category,'Sem categoria') AS category, SUM(amount) AS total
    FROM erp_receivables WHERE status IN ('recebido','pendente') AND EXTRACT(YEAR FROM due_date) = $1 GROUP BY 1, 2`, [y]);
  return {
    rec: somarPorMesCategoria(receitas),
    desp: somarPorMesCategoria(despesas.concat(viaticos.map(r => ({ month: r.month, category: CAT_VIATICOS, total: r.total }))))
  };
}
app.get('/api/reports/dre/:year', requireAuth, requireViewAny(['relatorios']), h(async (req, res) => {
  const y = Number(req.params.year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) return res.status(400).json({ error: 'Ano inválido.' });
  const regime = req.query.regime === 'competencia' ? 'competencia' : 'caixa', caixa = regime === 'caixa';
  const hoje = hojeISO();
  const [atual, anterior] = [await dreBase(y, regime), await dreBase(y - 1, regime)];
  const orc = await query(`SELECT month, type, COALESCE(category,'Sem categoria') AS category, SUM(amount) AS total FROM erp_budgets
      WHERE year=$1 AND COALESCE(category,'') <> $2 GROUP BY 1, 2, 3`, [y, CAT_REPASSE_VIATICOS]);
  const orcado = { rec: somarPorMesCategoria(orc.filter(r => r.type === 'receita')), desp: somarPorMesCategoria(orc.filter(r => r.type === 'despesa')) };
  const cx = await caixaAtual();
  const posicao = {
    saldoCaixa: cx.saldo, folego: cx.folego,
    receberAberto: cx.receber.aberto.v, receberVencido: cx.receber.vencido.v, receber30: cx.receber.d30.v,
    pagarAberto: cx.pagar.aberto.v, pagarVencido: cx.pagar.vencido.v, pagar30: cx.pagar.d30.v, repasseAberto: cx.pagar.repasse.v
  };
  const clientes = await query(caixa
    ? `SELECT COALESCE(NULLIF(TRIM(client_name),''),'Sem cliente') AS nome, SUM(amount) AS total FROM erp_receivables
        WHERE status='recebido' AND EXTRACT(YEAR FROM receipt_date) = $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 6`
    : `SELECT COALESCE(NULLIF(TRIM(client_name),''),'Sem cliente') AS nome, SUM(amount) AS total FROM erp_receivables
        WHERE status IN ('recebido','pendente') AND EXTRACT(YEAR FROM due_date) = $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 6`, [y]);
  const fornecedores = await query(caixa
    ? `SELECT COALESCE(s.name,'Sem fornecedor') AS nome, SUM(p.amount) AS total FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id = p.supplier_id
        WHERE p.status='pago' AND EXTRACT(YEAR FROM p.payment_date) = $1 AND p.category IS DISTINCT FROM $2 GROUP BY 1 ORDER BY 2 DESC LIMIT 8`
    : `SELECT COALESCE(s.name,'Sem fornecedor') AS nome, SUM(p.amount) AS total FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id = p.supplier_id
        WHERE p.status IN ('pago','pendente') AND EXTRACT(YEAR FROM p.due_date) = $1 AND p.category IS DISTINCT FROM $2 GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, [y, CAT_REPASSE_VIATICOS]);
  res.json({
    ano: y, regime, hoje, mesAtual: y === Number(hoje.slice(0, 4)) ? Number(hoje.slice(5, 7)) : 0,
    atual, anterior, orcado, posicao,
    clientes: clientes.map(r => ({ nome: r.nome, total: n(r.total) })),
    fornecedores: fornecedores.map(r => ({ nome: r.nome, total: n(r.total) }))
  });
}));

// Fluxo de caixa: realizado (pagos/recebidos) + projetado (pendentes por vencimento)
app.get('/api/reports/cashflow/:year', requireAuth, requireViewAny(['dashboard','fluxo']), h(async (req, res) => {
  const y = Number(req.params.year);
  const q = async (table, dateCol, statusVal, statusPend) => {
    const realizado = await query(`SELECT EXTRACT(MONTH FROM ${dateCol})::int AS month, SUM(amount) AS total
      FROM ${table} WHERE status='${statusVal}' AND EXTRACT(YEAR FROM ${dateCol}) = $1 GROUP BY month`, [y]);
    const projetado = await query(`SELECT EXTRACT(MONTH FROM due_date)::int AS month, SUM(amount) AS total
      FROM ${table} WHERE status='${statusPend}' AND EXTRACT(YEAR FROM due_date) = $1 GROUP BY month`, [y]);
    return {
      realizado: realizado.map(r => ({ ...r, total: n(r.total) })),
      projetado: projetado.map(r => ({ ...r, total: n(r.total) }))
    };
  };
  res.json({
    entradas: await q('erp_receivables', 'receipt_date', 'recebido', 'pendente'),
    saidas: await q('erp_payables', 'payment_date', 'pago', 'pendente')
  });
}));

// ------------------------------------------------------------
// Posição de caixa: a conta ÚNICA de saldo, contas em aberto, projeção, alerta e fôlego. Dashboard, Fluxo de Caixa, Relatórios e Conciliação leem
// daqui; nenhuma tela refaz essa conta. Regras:
//   · saldo = recebido − pago + linhas do extrato conciliadas SEM título (tarifa, rendimento). Linha importada e ainda não conciliada fica de fora:
//     pode ser um pagamento já baixado em Contas a Pagar, e contaria duas vezes;
//   · conta a pagar vencida em aberto sai do caixa hoje; recebimento vencido só entra quando o dinheiro chegar;
//   · o Repasse de Viáticos entra: não é despesa, mas é dinheiro que sai da conta.
// ------------------------------------------------------------
const centavos = v => Math.round(v * 100) / 100;
const SQL_MOVIMENTOS_CAIXA = `
  SELECT 'pagar' AS lado, status='pendente' AS aberto, CASE WHEN status='pago' THEN COALESCE(payment_date, due_date) ELSE due_date END AS dia,
         COALESCE(category,'Sem categoria') AS categoria, COALESCE(cost_center,'') AS centro, SUM(amount) AS total, COUNT(*)::int AS n
    FROM erp_payables WHERE status IN ('pago','pendente') GROUP BY 2, 3, 4, 5
  UNION ALL
  SELECT 'receber', status='pendente', CASE WHEN status='recebido' THEN COALESCE(receipt_date, due_date) ELSE due_date END, COALESCE(category,'Sem categoria'), '', SUM(amount), COUNT(*)::int
    FROM erp_receivables WHERE status IN ('recebido','pendente') GROUP BY 2, 3, 4
  UNION ALL
  SELECT 'extrato', false, txn_date, 'Extrato sem título', '', SUM(amount), COUNT(*)::int
    FROM erp_bank_transactions WHERE reconciled AND auto_generated=false AND COALESCE(matched_type,'') NOT IN ('payable','receivable') GROUP BY 3, amount < 0`;

function posicaoDeCaixa(linhas, hoje) {
  const movimentos = linhas.map(l => {
    const valor = l.lado === 'pagar' ? -n(l.total) : n(l.total), vencido = l.aberto && l.dia < hoje;
    return { dia: vencido ? (l.lado === 'pagar' ? hoje : null) : l.dia, valor, categoria: l.categoria, centro: l.centro,
      situacao: vencido ? 'vencido' : l.aberto ? 'pendente' : valor < 0 ? 'pago' : 'recebido' };
  }).filter(m => m.dia);
  const feito = {}, previsto = {};
  movimentos.forEach(m => {
    const mapa = m.dia <= hoje && (m.situacao === 'pago' || m.situacao === 'recebido') ? feito : previsto;
    mapa[m.dia] = (mapa[m.dia] || 0) + m.valor;
  });
  const ate = (mapa, dia) => Object.keys(mapa).reduce((t, d) => (d <= dia ? t + mapa[d] : t), 0);
  const saldo = centavos(ate(feito, hoje));
  // Saldo no fim do dia: até ontem, o que aconteceu; de hoje em diante, o saldo real mais o que está lançado (hoje já sem os vencidos e os do dia).
  const saldoEm = dia => centavos(dia < hoje ? ate(feito, dia) : saldo + ate(previsto, dia));

  const lado = nome => {
    const abertos = linhas.filter(l => l.aberto && l.lado === nome);
    const soma = cond => abertos.filter(cond).reduce((t, l) => ({ v: centavos(t.v + n(l.total)), n: t.n + l.n }), { v: 0, n: 0 });
    const proximos = dias => soma(l => l.dia >= hoje && l.dia <= isoMaisDias(dias, hoje));
    return { aberto: soma(() => true), vencido: soma(l => l.dia < hoje), hoje: proximos(0), d7: proximos(7), d15: proximos(15), d30: proximos(30),
      repasse: soma(l => l.categoria === CAT_REPASSE_VIATICOS) };
  };

  // Primeiro dia com saldo negativo e pior dia, de hoje até `dias` à frente. Não depende dos filtros da tela.
  const alerta = (dias = 90) => {
    let pior = Infinity, diaPior = hoje, diaCritico = null, dia = hoje;
    for (let i = 0; i <= dias; i++) {
      dia = isoMaisDias(i, hoje);
      const v = saldoEm(dia);
      if (v < pior) { pior = v; diaPior = dia; }
      if (v < 0 && !diaCritico) diaCritico = dia;
    }
    return { diaCritico, necessidade: pior < 0 ? -pior : 0, diaPior, horizonte: dia };
  };

  // Fôlego: primeiro dia em que o caixa não cobre o que já está lançado (nulo = cobre tudo, até `ultimo`).
  const datas = [hoje, ...Object.keys(previsto).filter(d => d > hoje).sort()], fim = datas.find(d => saldoEm(d) < 0) || null;
  const folego = { ate: fim, dias: fim && Math.round((Date.parse(fim) - Date.parse(hoje)) / 86400000), ultimo: datas[datas.length - 1] };
  return { hoje, saldo, saldoEm, movimentos, pagar: lado('pagar'), receber: lado('receber'), alerta, folego };
}
const caixaAtual = async () => posicaoDeCaixa(await query(SQL_MOVIMENTOS_CAIXA), hojeISO());

// ------------------------------------------------------------
// Fluxo de Caixa — endpoint único e completo:
// resumo financeiro, fluxo por período (dia/semana/mês/ano), projeção,
// alertas de saldo negativo e distribuição por categoria.
// ------------------------------------------------------------
app.get('/api/reports/fluxo-caixa', requireAuth, requireViewAny(['dashboard', 'fluxo']), h(async (req, res) => {
  const iso = d => d.toISOString().slice(0, 10);
  const hoje = hojeISO(); // fuso do Brasil (ver hojeISO)

  const de = isDate(req.query.de) ? req.query.de : hoje.slice(0, 8) + '01';
  const ate = isDate(req.query.ate) ? req.query.ate : iso(new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), 0)));
  const granularidade = ['dia', 'semana', 'mes', 'ano'].includes(req.query.granularidade) ? req.query.granularidade : 'dia';
  const centroCusto = sanitize(req.query.centro_custo) || '';
  const situacao = ['pago', 'recebido', 'pendente', 'vencido'].includes(req.query.situacao) ? req.query.situacao : '';

  // Todo saldo desta tela (inicial, atual, de cada linha, previsto) vem da posição de caixa e é o da empresa inteira. Os filtros de situação e de
  // centro de custo só escolhem o que aparece em entradas, saídas e categorias; recebimento não tem centro de custo e aparece sempre.
  const cx = await caixaAtual();
  const movimentos = cx.movimentos.filter(m => (!situacao || m.situacao === situacao) && (!centroCusto || m.valor > 0 || m.centro === centroCusto));
  const dailyOut = {}, dailyIn = {};
  movimentos.forEach(m => { const mapa = m.valor < 0 ? dailyOut : dailyIn; mapa[m.dia] = (mapa[m.dia] || 0) + Math.abs(m.valor); });

  // ---- Agrupa em buckets conforme a granularidade escolhida, dentro de [de, ate] ----
  const bucketKey = dstr => {
    const d = new Date(dstr + 'T00:00:00');
    if (granularidade === 'dia') return { key: dstr, label: brDateBR(dstr) };
    if (granularidade === 'semana') {
      const monday = new Date(d); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const key = iso(monday);
      return { key, label: 'Sem. ' + brDateBR(key) };
    }
    if (granularidade === 'mes') {
      const key = dstr.slice(0, 7);
      return { key, label: MES_ABREV[d.getMonth()] + '/' + d.getFullYear() };
    }
    const key = String(d.getFullYear());
    return { key, label: key };
  };

  const diasNoPeriodo = [];
  for (let d = new Date(de + 'T00:00:00'); iso(d) <= ate; d.setDate(d.getDate() + 1)) diasNoPeriodo.push(iso(d));

  const bucketsMap = new Map();
  diasNoPeriodo.forEach(dstr => {
    const { key, label } = bucketKey(dstr);
    if (!bucketsMap.has(key)) bucketsMap.set(key, { key, label, entradas: 0, saidas: 0, ultimoDia: dstr });
    const b = bucketsMap.get(key);
    b.entradas += (dailyIn[dstr] || 0);
    b.saidas += (dailyOut[dstr] || 0);
    b.ultimoDia = dstr; // como percorremos em ordem, o último atribuído é o último dia do bucket
  });
  const buckets = [...bucketsMap.values()].sort((a, b) => a.key.localeCompare(b.key)).map(b => ({
    key: b.key, label: b.label, entradas: centavos(b.entradas), saidas: centavos(b.saidas),
    saldo: cx.saldoEm(b.ultimoDia)
  }));

  const totalEntradas = centavos(buckets.reduce((s, b) => s + b.entradas, 0));
  const totalSaidas = centavos(buckets.reduce((s, b) => s + b.saidas, 0));

  // ---- Contas a pagar / receber futuras (próximos títulos pendentes) ----
  const pagarFuturasQ = centroCusto
    ? await query(`SELECT p.description, p.amount, p.due_date, p.cost_center, s.name AS party FROM erp_payables p
        LEFT JOIN erp_suppliers s ON s.id=p.supplier_id WHERE p.status='pendente' AND p.cost_center=$1 ORDER BY p.due_date LIMIT 20`, [centroCusto])
    : await query(`SELECT p.description, p.amount, p.due_date, p.cost_center, s.name AS party FROM erp_payables p
        LEFT JOIN erp_suppliers s ON s.id=p.supplier_id WHERE p.status='pendente' ORDER BY p.due_date LIMIT 20`);
  const receberFuturasQ = await query(`SELECT description, amount, due_date, client_name FROM erp_receivables
    WHERE status='pendente' ORDER BY due_date LIMIT 20`);

  // ---- Pendentes com vencimento DENTRO do período filtrado ----
  // Usado pela Solicitação de Aporte: ali a relação precisa ser a lista
  // completa do que vence no período escolhido, sem LIMIT — `futuras` acima é
  // outra coisa (os 20 próximos pendentes de qualquer data, para os cards da
  // tela) e mostrava 20 de 97 títulos no relatório. Só `status='pendente'`:
  // pago e baixado ficam de fora. A data usada é a mesma da posição de caixa
  // (conta vencida em aberto conta como hoje; recebimento vencido não conta),
  // então a soma daqui é exatamente a saída projetada do período que sustenta
  // o valor do aporte.
  const pagarPeriodoQ = centroCusto
    ? await query(`SELECT p.description, p.amount, p.due_date, p.cost_center, p.category, s.name AS party
         FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id=p.supplier_id
        WHERE p.status='pendente' AND GREATEST(p.due_date, $3::date) BETWEEN $1 AND $2 AND p.cost_center=$4
        ORDER BY p.due_date, s.name NULLS LAST, p.description`, [de, ate, hoje, centroCusto])
    : await query(`SELECT p.description, p.amount, p.due_date, p.cost_center, p.category, s.name AS party
         FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id=p.supplier_id
        WHERE p.status='pendente' AND GREATEST(p.due_date, $3::date) BETWEEN $1 AND $2
        ORDER BY p.due_date, s.name NULLS LAST, p.description`, [de, ate, hoje]);
  const receberPeriodoQ = await query(`SELECT description, amount, due_date, client_name FROM erp_receivables
    WHERE status='pendente' AND due_date >= $3 AND due_date BETWEEN $1 AND $2 ORDER BY due_date, client_name NULLS LAST, description`, [de, ate, hoje]);

  // ---- Distribuição por categoria dentro do período filtrado (mesmos registros de entradas e saídas) ----
  const porCategoria = lista => Object.entries(lista.reduce((o, m) => { o[m.categoria] = (o[m.categoria] || 0) + Math.abs(m.valor); return o; }, {}))
    .map(([category, total]) => ({ category, total: centavos(total) })).sort((a, b) => b.total - a.total);
  const doPeriodo = movimentos.filter(m => m.dia >= de && m.dia <= ate);

  // ---- Aporte necessário DENTRO do período filtrado ----
  // Diferente do `alerta` (que olha 90 dias fixos à frente, para nunca
  // esconder um risco fora do filtro), aqui a conta acompanha o período que o
  // usuário escolheu: é o valor que zera o pior momento de caixa até a data
  // final do filtro — a base da Solicitação de Aporte à matriz. Calculado dia
  // a dia (e não por bucket) para não perder o pior dia quando a
  // granularidade é semanal/mensal e o fundo do poço cai no meio do bucket.
  let piorSaldoPeriodo = null, diaPiorPeriodo = null;
  diasNoPeriodo.forEach(dstr => {
    const v = cx.saldoEm(dstr);
    if (piorSaldoPeriodo === null || v < piorSaldoPeriodo) { piorSaldoPeriodo = v; diaPiorPeriodo = dstr; }
  });
  const saldoInicial = cx.saldoEm(isoMaisDias(-1, de));
  const saldoFinalPeriodo = diasNoPeriodo.length ? cx.saldoEm(ate) : saldoInicial;
  const aporteNecessario = (piorSaldoPeriodo !== null && piorSaldoPeriodo < 0) ? Math.abs(piorSaldoPeriodo) : 0;

  res.json({
    hoje, de, ate, granularidade, centroCusto, situacao,
    // previsto = saldo de hoje mais tudo o que está lançado, de qualquer data; vencidos = o que explica a diferença entre o saldo e a projeção
    resumo: { saldoInicial, totalEntradas, totalSaidas, saldoAtual: cx.saldo, saldoPrevisto: cx.saldoEm('9999-12-31'),
      pagarVencido: cx.pagar.vencido.v, pagarHoje: cx.pagar.hoje.v, receberVencido: cx.receber.vencido.v },
    buckets,
    aporte: { necessario: aporteNecessario, piorSaldo: piorSaldoPeriodo ?? 0, diaPior: diaPiorPeriodo, saldoFinalPeriodo },
    alerta: cx.alerta(),
    futuras: {
      pagar: pagarFuturasQ.map(r => ({ ...r, amount: n(r.amount) })),
      receber: receberFuturasQ.map(r => ({ ...r, amount: n(r.amount) }))
    },
    pendentesPeriodo: {
      pagar: pagarPeriodoQ.map(r => ({ ...r, amount: n(r.amount) })),
      receber: receberPeriodoQ.map(r => ({ ...r, amount: n(r.amount) })),
      // Arredondado: a soma de dezenas de valores acumula erro de ponto
      // flutuante (…,0500000005) e o número vai cru para a célula do Excel.
      totalPagar: Number(pagarPeriodoQ.reduce((s, r) => s + n(r.amount), 0).toFixed(2)),
      totalReceber: Number(receberPeriodoQ.reduce((s, r) => s + n(r.amount), 0).toFixed(2))
    },
    categorias: {
      despesas: porCategoria(doPeriodo.filter(m => m.valor < 0)),
      receitas: porCategoria(doPeriodo.filter(m => m.valor > 0))
    }
  });
}));

// KPIs e análises do dashboard
app.get('/api/reports/dashboard', requireAuth, requireViewAny(['dashboard']), h(async (req, res) => {
  const iso = d => d.toISOString().slice(0, 10);
  const today = hojeISO(); // fuso do Brasil (ver hojeISO)
  const in30 = isoMaisDias(30);
  const mesAtual = today.slice(0, 7);
  const anoAtual = Number(today.slice(0, 4)), mesNum = Number(today.slice(5, 7));
  const monthStart = mesAtual + '-01';
  const monthEnd = iso(new Date(Date.UTC(anoAtual, mesNum, 0)));
  // "Hoje" à meia-noite (em UTC) derivado da data brasileira — base para as
  // contas de calendário abaixo, sem risco de virar o dia por causa do fuso.
  const todayD = new Date(Date.UTC(anoAtual, mesNum - 1, Number(today.slice(8, 10))));
  // Janela móvel dos últimos 12 meses (inclui o mês corrente).
  const start12 = new Date(Date.UTC(anoAtual, mesNum - 12, 1));
  const start12ISO = iso(start12);

  const one = async (sql, params) => (await query(sql, params))[0];
  const wrap = r => ({ v: n(r.v), n: r.c });

  // Saldo, contas em aberto e projeção; receita e despesa por mês e categoria: as mesmas contas de Fluxo de Caixa, Relatórios e Orçado x Realizado.
  const cx = await caixaAtual();
  const real = await realizadoPorMes(start12ISO, monthEnd);
  const somaTotal = linhas => centavos(linhas.reduce((s, r) => s + r.total, 0));

  // ---- Contas a receber com vencimento no mês atual (indicador principal) ----
  const receberMesAtual = await one(`SELECT COALESCE(SUM(amount),0) AS v, COUNT(*)::int AS c FROM erp_receivables WHERE due_date BETWEEN $1 AND $2`, [monthStart, monthEnd]);
  const receberMesRecebido = await one(`SELECT COALESCE(SUM(amount),0) AS v, COUNT(*)::int AS c FROM erp_receivables WHERE due_date BETWEEN $1 AND $2 AND status='recebido'`, [monthStart, monthEnd]);

  // ---- Caixa / bancos ----
  const naoConciliados = await one(`SELECT COUNT(*)::int AS c, COALESCE(SUM(amount),0) AS v FROM erp_bank_transactions WHERE reconciled=false`);

  // ---- Pago no mês: tudo o que saiu da conta por Contas a Pagar, inclusive o repasse à Flash (a despesa do mês é outra coisa: ver `real`) ----
  const pagoMes = await one(`SELECT COALESCE(SUM(amount),0) AS v FROM erp_payables WHERE status='pago' AND to_char(payment_date,'YYYY-MM')=$1`, [mesAtual]);

  // ---- Evolução últimos 12 meses (receitas x despesas, regime de caixa) ----
  const last12 = [];
  for (let i = 11; i >= 0; i--) {
    // getUTC*: todayD é meia-noite UTC da data brasileira — usar os getters
    // locais faria o mês virar quando o servidor não roda em UTC.
    const d = new Date(Date.UTC(anoAtual, mesNum - 1 - i, 1));
    const ym = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
    const label = MES_ABREV[d.getUTCMonth()] + '/' + String(d.getUTCFullYear()).slice(2);
    last12.push({
      ym, label,
      receitas: somaTotal(real.rec.filter(r => r.ym === ym)),
      despesas: somaTotal(real.desp.filter(r => r.ym === ym))
    });
  }

  // ---- Despesas por categoria (últimos 12 meses — gráfico de Receitas x Despesas) ----
  const despesasPorCategoria = [...new Set(real.desp.map(r => r.category))].map(category => ({ category, total: somaTotal(real.desp.filter(r => r.category === category)) }))
    .sort((a, b) => b.total - a.total);

  // ---- Análise por categoria: orçado x realizado do mês atual ----
  // Desde que o orçamento passou a aceitar centro de custo, uma categoria
  // pode ter mais de uma linha no mesmo mês (uma por centro de custo) — por
  // isso soma por categoria ANTES do `.find` abaixo. Mesma régua de Orçado x
  // Realizado: reembolso conta, repasse à Flash não; as duas telas respondem
  // a mesma pergunta e não podem divergir.
  const orcadoCatRows = somarPorMesCategoria(
    (await query(`SELECT category, amount AS total FROM erp_budgets WHERE year=$1 AND month=$2 AND type='despesa'`, [anoAtual, mesNum]))
      .map(r => ({ ...r, month: mesNum })));
  const realCatRows = real.desp.filter(r => r.ym === mesAtual);
  const catSet = new Set([...orcadoCatRows.map(r => r.category), ...realCatRows.map(r => r.category)]);
  const categoriaMes = [...catSet].map(cat => {
    const orcado = n((orcadoCatRows.find(r => r.category === cat) || {}).total);
    const realizado = n((realCatRows.find(r => r.category === cat) || {}).total);
    return { category: cat, orcado, realizado, variacao: realizado - orcado,
      variacaoPct: orcado > 0 ? ((realizado - orcado) / orcado) * 100 : (realizado > 0 ? null : 0) };
  }).sort((a, b) => b.realizado - a.realizado);
  const orcadoDespesaMes = orcadoCatRows.reduce((s, r) => s + n(r.total), 0);

  // ---- Análise por centro de custo (últimos 12 meses, ranking completo) ----
  const centrosRows = await query(`SELECT cost_center, SUM(amount) AS total FROM erp_payables
    WHERE status='pago' AND payment_date >= $1 AND cost_center IS NOT NULL AND cost_center <> ''
    GROUP BY cost_center ORDER BY total DESC`, [start12ISO]);
  const centrosCusto = centrosRows.map(r => ({ centro: r.cost_center, total: n(r.total) }));
  const centrosCustoTotal = centrosCusto.reduce((s, c) => s + c.total, 0);

  // ---- Projeção diária de caixa (30 dias) ----
  const projecaoDiaria = Array.from({ length: 31 }, (_, i) => isoMaisDias(i, today)).map(date => ({ date, saldo: cx.saldoEm(date) }));
  // Em 7, 15 e 30 dias: o que ainda sai (com os vencidos) e entra, e o saldo que resulta.
  const horizontes = [7, 15, 30].map(dias => ({ dias, saidas: centavos(cx.pagar.vencido.v + cx.pagar['d' + dias].v), entradas: cx.receber['d' + dias].v, saldo: cx.saldoEm(isoMaisDias(dias, today)) }));

  // ---- Contas a pagar: vencimentos próximos e maiores títulos em aberto ----
  const vencendoPagar = await query(`
    SELECT p.description, p.amount, p.due_date, p.category, s.name AS party
    FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id=p.supplier_id
    WHERE p.status='pendente' AND p.due_date BETWEEN $1 AND $2
    ORDER BY p.due_date LIMIT 12`, [today, in30]);
  const maioresPagarAbertos = await query(`
    SELECT p.description, p.category, p.cost_center, p.amount, p.due_date, s.name AS fornecedor
    FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id=p.supplier_id
    WHERE p.status='pendente' ORDER BY p.amount DESC LIMIT 8`);

  // ---- Aging de contas a pagar vencidas ----
  const pagarVencidas = await query(`SELECT due_date, amount FROM erp_payables WHERE status='pendente' AND due_date < $1`, [today]);
  const agingPagar = { '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
  pagarVencidas.forEach(r => {
    // Ambos em UTC (o 'Z') — misturar com hora local deslocaria o aging em 1 dia.
    const dias = Math.floor((todayD - new Date(String(r.due_date).slice(0, 10) + 'T00:00:00Z')) / 86400000);
    const b = dias <= 30 ? '1-30' : dias <= 60 ? '31-60' : dias <= 90 ? '61-90' : '90+';
    agingPagar[b] += n(r.amount);
  });

  // ---- Insights para os Alertas ----
  const maiorClienteRows = await query(`SELECT client_name, SUM(amount) AS total, MIN(due_date) AS desde
    FROM erp_receivables WHERE status='pendente' AND due_date < $1 GROUP BY client_name ORDER BY total DESC LIMIT 1`, [today]);
  const maiorFornecedorRows = await query(`SELECT s.name AS fornecedor, SUM(p.amount) AS total
    FROM erp_payables p JOIN erp_suppliers s ON s.id=p.supplier_id
    WHERE p.status='pendente' GROUP BY s.name ORDER BY total DESC LIMIT 1`);

  res.json({
    // KPIs principais
    pagoMes: n(pagoMes.v),
    despesaMes: somaTotal(realCatRows),
    pagarVencido: cx.pagar.vencido,
    pagarAVencer: { v: centavos(cx.pagar.aberto.v - cx.pagar.vencido.v), n: cx.pagar.aberto.n - cx.pagar.vencido.n },
    receberMesAtual: wrap(receberMesAtual), receberMesRecebido: wrap(receberMesRecebido),

    // Posição de caixa e projeção
    saldoAtual: cx.saldo, saldoFimMes: { dia: monthEnd, saldo: cx.saldoEm(monthEnd) },
    pagarHoje: cx.pagar.hoje, pagar7: cx.pagar.d7, pagar15: cx.pagar.d15, pagar30: cx.pagar.d30,
    receberHoje: cx.receber.hoje, receber7: cx.receber.d7, receber15: cx.receber.d15, receber30: cx.receber.d30, receberVencido: cx.receber.vencido,
    projecaoDiaria, horizontes, saldoNegativoEm: cx.alerta().diaCritico,

    // Receitas x despesas
    last12, despesasPorCategoria,

    // Contas a pagar (detalhado)
    pagarPend: cx.pagar.aberto,
    vencendoPagar: vencendoPagar.map(v => ({ ...v, amount: n(v.amount) })),
    maioresPagarAbertos: maioresPagarAbertos.map(v => ({ ...v, amount: n(v.amount) })),
    agingPagar,

    // Análises por categoria e centro de custo
    categoriaMes, orcadoDespesaMes,
    centrosCusto, centrosCustoTotal,

    // Conciliação (usado apenas no alerta)
    naoConciliados: naoConciliados.c, naoConciliadosValor: n(naoConciliados.v),

    // Insights para os alertas
    maiorClienteInadimplente: maiorClienteRows[0] ? { cliente: maiorClienteRows[0].client_name, total: n(maiorClienteRows[0].total), desde: maiorClienteRows[0].desde } : null,
    maiorFornecedorAberto: maiorFornecedorRows[0] ? { fornecedor: maiorFornecedorRows[0].fornecedor, total: n(maiorFornecedorRows[0].total) } : null
  });
}));

// ------------------------------------------------------------
// Administração de usuários (SOMENTE o super-administrador)
// ------------------------------------------------------------
app.get('/api/users', requireAuth, requireSuperAdmin, h(async (req, res) => {
  res.json(await query(`SELECT id, name, email, role, status, active, permissions, must_change_password, created_at,
      last_seen_at, ultimo_acesso_em,
      (last_seen_at IS NOT NULL AND last_seen_at > now() - interval '5 minutes') AS online
    FROM erp_users ORDER BY CASE WHEN active THEN 0 ELSE 1 END, name`));
}));

// Cria um usuário diretamente, já ativo, com senha e permissões definidas.
app.post('/api/users', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const name = sanitize(req.body.name);
  const email = String(sanitize(req.body.email) || '').toLowerCase();
  const password = String(req.body.password || '');
  const role = req.body.role === 'admin' ? 'admin' : 'usuario';

  if (!name || name.length < 3) return res.status(400).json({ error: 'Informe o nome completo.' });
  if (!emailDomainAllowed(email)) {
    return res.status(400).json({ error: 'E-mail deve ser @proagroseguros.com ou @proagroinsur.tech.' });
  }
  if (!passwordStrongEnough(password)) {
    return res.status(400).json({ error: 'A senha gerada não atende ao mínimo de segurança (10+ caracteres, com maiúscula, minúscula, número e símbolo).' });
  }
  const exists = await query('SELECT id FROM erp_users WHERE email = $1', [email]);
  if (exists.length) return res.status(409).json({ error: 'Já existe um usuário com este e-mail.' });

  const perms = role === 'admin' ? {} : normalizePermissions(req.body.permissions);
  const inserted = await query(
    `INSERT INTO erp_users (name, email, password_hash, role, status, active, permissions, must_change_password)
     VALUES ($1,$2,$3,$4,'ativo',true,$5::jsonb,true) RETURNING id`,
    [name, email, bcrypt.hashSync(password, 10), role, JSON.stringify(perms)]
  );
  res.json({ ok: true, id: inserted[0].id });
}));

// Atualizar perfil e permissões de um usuário.
app.put('/api/users/:id/permissions', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query('SELECT id, email FROM erp_users WHERE id = $1', [id]);
  if (!rows.length) return res.status(404).json({ error: 'Usuário não encontrado.' });
  if (String(rows[0].email).toLowerCase() === SUPER_ADMIN_EMAIL) {
    return res.status(400).json({ error: 'O administrador principal tem acesso total e não pode ser restringido.' });
  }
  const role = req.body.role === 'admin' ? 'admin' : 'usuario';
  const perms = role === 'admin' ? {} : normalizePermissions(req.body.permissions);
  await query('UPDATE erp_users SET role=$1, permissions=$2::jsonb WHERE id=$3',
    [role, JSON.stringify(perms), id]);
  res.json({ ok: true });
}));

// Redefinir a senha de um usuário (gera nova; troca obrigatória no acesso).
app.post('/api/users/:id/reset-password', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const id = Number(req.params.id);
  const password = String(req.body.password || '');
  if (!passwordStrongEnough(password)) {
    return res.status(400).json({ error: 'A senha gerada não atende ao mínimo de segurança.' });
  }
  const rows = await query('SELECT id, email FROM erp_users WHERE id=$1', [id]);
  if (!rows.length) return res.status(404).json({ error: 'Usuário não encontrado.' });
  await query('UPDATE erp_users SET password_hash=$1, must_change_password=true WHERE id=$2',
    [bcrypt.hashSync(password, 10), id]);
  await loginDesbloquear(rows[0].email);
  res.json({ ok: true });
}));

app.post('/api/users/:id/toggle', requireAuth, requireSuperAdmin, h(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query('SELECT email FROM erp_users WHERE id = $1', [id]);
  if (rows.length && String(rows[0].email).toLowerCase() === SUPER_ADMIN_EMAIL) {
    return res.status(400).json({ error: 'Não é possível desativar o administrador principal.' });
  }
  await query("UPDATE erp_users SET active = NOT active WHERE id = $1", [id]);
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Viáticos — controle interno (Colaboradores, TUD, Solicitações, Despesas)
// Sem integração com o Flash: tudo alimentado manualmente. A "Carteira Flash"
// é só um saldo calculado (repasses via Contas a Pagar categoria "Viáticos"
// menos o que já foi liberado/gasto em solicitações).
// ------------------------------------------------------------

// ---- Colaboradores ----
// Escopo de visão em Viáticos: admin ou quem tem EDIÇÃO na página vê tudo;
// quem tem apenas LEITURA vê somente o que é do colaborador vinculado ao seu
// usuário. Retorna null (sem restrição) ou a lista de ids de colaborador
// permitidos — [-1] quando o usuário não tem colaborador vinculado, para que
// nenhum registro apareça.
async function viaticosEscopo(user) {
  if (user.role === 'admin' || canEdit(user, 'viaticos')) return null;
  const rows = await query('SELECT id FROM erp_colaboradores WHERE usuario_id = $1', [user.id]);
  return rows.length ? rows.map(r => r.id) : [-1];
}

// ---- Validação de documentos do colaborador ----
// A CNH tem 11 dígitos, com os dois últimos verificadores. O BACKEND só barra o
// que é inequívoco (quantidade de dígitos e repetição óbvia): existem variações
// de implementação do dígito verificador, e recusar o cadastro de uma CNH
// legítima seria pior que deixar passar um dígito trocado. A conferência dos
// verificadores é feita na tela, como AVISO visível (viaConferirCNH em app.js).
function cnhFormatoValido(bruto) {
  const d = String(bruto || '').replace(/\D/g, '');
  if (d.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(d)) return false; // 00000000000, 11111111111...
  return true;
}
// Placa: modelo antigo (ABC-1234) e Mercosul (ABC1D23). Normaliza para
// maiúsculas sem separador, para a comparação não depender de como foi digitada.
function placaNormalizada(bruto) {
  const p = String(bruto || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[A-Z]{3}\d{4}$/.test(p) || /^[A-Z]{3}\d[A-Z]\d{2}$/.test(p)) return p;
  return null;
}
// Valida só o que foi preenchido: campo vazio continua sendo opcional.
function validarDocsColaborador(b) {
  if (sanitize(b.cnh_numero) && !cnhFormatoValido(b.cnh_numero)) {
    return 'Nº da CNH deve ter 11 dígitos.';
  }
  if (sanitize(b.veiculo_placa) && !placaNormalizada(b.veiculo_placa)) {
    return 'Placa inválida — use ABC-1234 (modelo antigo) ou ABC1D23 (Mercosul).';
  }
  if (sanitize(b.veiculo_ano)) {
    const ano = Number(String(b.veiculo_ano).replace(/\D/g, ''));
    const limite = new Date().getFullYear() + 1;
    if (!isFinite(ano) || ano < 1950 || ano > limite) return `Ano do veículo inválido (use um valor entre 1950 e ${limite}).`;
  }
  if (b.veiculo_consumo_kml) {
    const c = Number(b.veiculo_consumo_kml);
    if (!isFinite(c) || c <= 0 || c > 100) return 'Consumo (km/L) inválido — informe um valor entre 0 e 100.';
  }
  // Marcou que tem seguro: a apólice precisa ter identificação e vigência,
  // senão o "possui seguro" não serve de controle nenhum.
  if (b.veiculo_possui_seguro === true) {
    if (!sanitize(b.veiculo_seguradora)) return 'Informe a seguradora (ou desmarque "possui seguro").';
    if (!sanitize(b.veiculo_apolice)) return 'Informe o nº da apólice (ou desmarque "possui seguro").';
    if (!b.veiculo_seguro_validade) return 'Informe a validade do seguro (ou desmarque "possui seguro").';
  }
  return null;
}

app.get('/api/colaboradores', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  const escopo = await viaticosEscopo(req.user);
  const rows = await query(
    `SELECT c.*,
       (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='colab_cnh'     AND a.entity_id=c.id) AS anexos_cnh,
       (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='colab_veiculo' AND a.entity_id=c.id) AS anexos_veiculo,
       (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='colab_seguro'  AND a.entity_id=c.id) AS anexos_seguro
     FROM erp_colaboradores c ${escopo ? 'WHERE c.id = ANY($1)' : ''} ORDER BY c.ativo DESC, c.name`,
    escopo ? [escopo] : []);
  res.json(rows);
}));

// Só o necessário para o campo "Vincular a um usuário" da ficha do colaborador. /api/users é do administrador
// principal; quem edita Viáticos não pode depender dele para abrir as Configurações.
app.get('/api/viaticos/usuarios', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  res.json(await query('SELECT id, name, email FROM erp_users ORDER BY CASE WHEN active THEN 0 ELSE 1 END, name'));
}));

app.post('/api/colaboradores', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const b = req.body;
  if (!sanitize(b.name)) return res.status(400).json({ error: 'Nome é obrigatório.' });
  if (!['A', 'B'].includes(b.tier)) return res.status(400).json({ error: 'Tier inválido (A ou B).' });
  const erroDoc = validarDocsColaborador(b);
  if (erroDoc) return res.status(400).json({ error: erroDoc });
  if (b.veiculo_placa) b.veiculo_placa = placaNormalizada(b.veiculo_placa);
  const ins = await query(`INSERT INTO erp_colaboradores
    (name, cargo, tier, usuario_id, cidade_base_uf, cidade_base_municipio, veiculo_placa, veiculo_modelo, veiculo_consumo_kml,
     veiculo_ano, veiculo_crlv_validade, veiculo_possui_seguro, veiculo_seguradora, veiculo_apolice, veiculo_seguro_validade,
     veiculo_apto, veiculo_observacao, cnh_numero, cnh_categoria, cnh_validade, cnh_restricoes, motorista_apto, motorista_observacao)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING id`,
    [sanitize(b.name), sanitize(b.cargo), b.tier, b.usuario_id || null, b.cidade_base_uf || null, sanitize(b.cidade_base_municipio) || null,
     sanitize(b.veiculo_placa) || null, sanitize(b.veiculo_modelo) || null, b.veiculo_consumo_kml ? Number(b.veiculo_consumo_kml) : null,
     sanitize(b.veiculo_ano) || null, b.veiculo_crlv_validade || null, b.veiculo_possui_seguro === true,
     sanitize(b.veiculo_seguradora) || null, sanitize(b.veiculo_apolice) || null, b.veiculo_seguro_validade || null,
     b.veiculo_apto !== false, sanitize(b.veiculo_observacao) || null, sanitize(b.cnh_numero) || null,
     sanitize(b.cnh_categoria) || null, b.cnh_validade || null, sanitize(b.cnh_restricoes) || null,
     b.motorista_apto !== false, sanitize(b.motorista_observacao) || null]);
  res.json({ ok: true, id: ins[0].id });
}));

app.put('/api/colaboradores/:id', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const b = req.body;
  if (!sanitize(b.name)) return res.status(400).json({ error: 'Nome é obrigatório.' });
  if (!['A', 'B'].includes(b.tier)) return res.status(400).json({ error: 'Tier inválido (A ou B).' });
  const erroDoc = validarDocsColaborador(b);
  if (erroDoc) return res.status(400).json({ error: erroDoc });
  if (b.veiculo_placa) b.veiculo_placa = placaNormalizada(b.veiculo_placa);
  await query(`UPDATE erp_colaboradores SET name=$1, cargo=$2, tier=$3, ativo=$4, usuario_id=$5,
    cidade_base_uf=$6, cidade_base_municipio=$7, veiculo_placa=$8, veiculo_modelo=$9, veiculo_consumo_kml=$10,
    veiculo_ano=$11, veiculo_crlv_validade=$12, veiculo_possui_seguro=$13, veiculo_seguradora=$14, veiculo_apolice=$15,
    veiculo_seguro_validade=$16, veiculo_apto=$17, veiculo_observacao=$18, cnh_numero=$19, cnh_categoria=$20,
    cnh_validade=$21, cnh_restricoes=$22, motorista_apto=$23, motorista_observacao=$24 WHERE id=$25`,
    [sanitize(b.name), sanitize(b.cargo), b.tier, b.ativo !== false, b.usuario_id || null, b.cidade_base_uf || null,
     sanitize(b.cidade_base_municipio) || null, sanitize(b.veiculo_placa) || null, sanitize(b.veiculo_modelo) || null,
     b.veiculo_consumo_kml ? Number(b.veiculo_consumo_kml) : null, sanitize(b.veiculo_ano) || null,
     b.veiculo_crlv_validade || null, b.veiculo_possui_seguro === true, sanitize(b.veiculo_seguradora) || null,
     sanitize(b.veiculo_apolice) || null, b.veiculo_seguro_validade || null, b.veiculo_apto !== false,
     sanitize(b.veiculo_observacao) || null, sanitize(b.cnh_numero) || null, sanitize(b.cnh_categoria) || null,
     b.cnh_validade || null, sanitize(b.cnh_restricoes) || null, b.motorista_apto !== false,
     sanitize(b.motorista_observacao) || null, req.params.id]);
  res.json({ ok: true });
}));

// Dispensa do cadastro de CNH, CRLV e seguro (a pessoa não usa carro a serviço). Rota própria, e não mais um campo no PUT do colaborador:
// o PUT regrava todas as colunas a partir do corpo, e quem chama sem o campo (como o botão Inativar) zeraria a dispensa sem querer.
app.put('/api/colaboradores/:id/dispensa-cnh-veiculo', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const dispensa = !!req.body && req.body.dispensa === true;
  const r = await query('UPDATE erp_colaboradores SET dispensa_cnh_veiculo=$1 WHERE id=$2 RETURNING id', [dispensa, req.params.id]);
  if (!r.length) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  res.json({ ok: true, dispensa });
}));

app.delete('/api/colaboradores/:id', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const used = (await query('SELECT COUNT(*)::int AS n FROM erp_viaticos_solicitacoes WHERE colaborador_id=$1', [req.params.id]))[0].n;
  if (used > 0) return res.status(409).json({ error: `Este colaborador tem ${used} solicitação(ões) vinculada(s). Inative-o em vez de excluir.` });
  await query('DELETE FROM erp_colaboradores WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// ============================================================
// RECURSOS HUMANOS — fase 1: ficha, vínculo, dependentes, dossiê
// Desenho em docs/rh-desenho.md. Migração: 2026-09-08-rh-fase1.sql
// ============================================================

// Tipos de documento do dossiê. Os marcados `obrigatorio` são os exigidos pela empresa; os demais existem para arquivar sem virar
// pendência. `posAdmissao`: o documento só passa a existir depois de uma etapa do processo (o ASO no exame admissional, o contrato
// na assinatura), então é cobrado do colaborador, mas NÃO do candidato em admissão — não trava a Documentação.
const RH_DOC_TIPOS = [
  { cod: 'rg',                   nome: 'RG',                                  obrigatorio: true },
  { cod: 'cpf',                  nome: 'CPF',                                 obrigatorio: true },
  { cod: 'certidao',             nome: 'Certidão de Nascimento ou Casamento', obrigatorio: true },
  // CNH: nem todo cidadão tem habilitação. Não é falta — fica "pendente" (brando) até haver arquivo ou a declaração "não possui".
  { cod: 'cnh',                  nome: 'CNH',                                 obrigatorio: true, brando: true, declaravel: 'nao_possui_cnh' },
  { cod: 'titulo_eleitor',       nome: 'Título de Eleitor',                   obrigatorio: true },
  { cod: 'pis',                  nome: 'PIS',                                 obrigatorio: true },
  { cod: 'ctps',                 nome: 'Carteira de Trabalho (CTPS)',         obrigatorio: true },
  // Só é exigido de homens. Cobrar de uma funcionária é ruído; deixar de
  // cobrar de um funcionário é falha. A regra vem do campo sexo da ficha.
  { cod: 'reservista',           nome: 'Certificado de Reservista',           obrigatorio: true, somenteSexo: 'M' },
  { cod: 'comprovante_endereco', nome: 'Comprovante de Endereço',             obrigatorio: true },
  { cod: 'diploma',              nome: 'Diploma ou certificado de conclusão', obrigatorio: true },
  // Este não é anexo, é campo: fica cumprido quando banco, agência e conta
  // estiverem preenchidos na ficha — exigir um PDF seria burocracia inútil.
  { cod: 'dados_bancarios',      nome: 'Dados Bancários',                     obrigatorio: true, porCampos: ['banco_numero', 'agencia', 'conta'] },
  { cod: 'aso',                  nome: 'ASO (saúde ocupacional)',             obrigatorio: true, posAdmissao: true },
  { cod: 'contrato_assinado',    nome: 'Contrato de trabalho assinado',       obrigatorio: true, posAdmissao: true },
  { cod: 'carta_oferta',         nome: 'Carta oferta assinada',               obrigatorio: false },
  { cod: 'termo_equipamento',    nome: 'Termo de entrega de equipamento',     obrigatorio: false },
  { cod: 'ferias_comprovante',   nome: 'Comprovante de férias (Flash)',       obrigatorio: false },
  { cod: 'declaracao',           nome: 'Declaração ou termo',                 obrigatorio: false },
  { cod: 'outro',                nome: 'Outro',                               obrigatorio: false }
];

// Anexos da etapa Avaliações: laudo/relatório da prova técnica e do
// psicotécnico, cada um com seu próprio tipo — igual ao dossiê, mas preso ao
// PROCESSO (erp_rh_admissoes), não ao colaborador, porque um candidato pode
// abrir mais de um processo ao longo do tempo.
const RH_AVAL_TIPOS = [
  { cod: 'avaliacao_tecnica', nome: 'Avaliação técnica' },
  { cod: 'psicotecnico',      nome: 'Psicotécnico' },
  { cod: 'outro',             nome: 'Outro' }
];

// Campos que a LGPD trata como sensíveis e o que é remuneração. Quem não tem
// a permissão fina recebe o campo AUSENTE da resposta — não em branco, ausente:
// campo em branco é indistinguível de "não preenchido" e mentiria na tela.
const RH_SENSIVEIS = ['cpf', 'rg', 'rg_orgao', 'rg_uf', 'rg_emissao', 'pis', 'titulo_eleitor',
  'titulo_zona', 'titulo_secao', 'titulo_uf', 'reservista', 'ctps_numero', 'ctps_serie', 'ctps_uf',
  'ctps_emissao', 'endereco', 'endereco_numero', 'endereco_complemento', 'bairro', 'municipio',
  'uf', 'cep', 'nome_mae', 'nome_pai', 'raca_cor', 'banco_numero', 'banco_nome', 'agencia',
  'conta', 'conta_tipo', 'pix_chave'];
const RH_REMUNERACAO = ['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia', 'vt_dia'];
// Dos campos acima, os que a permissão "RH · benefícios" também libera (salário e periculosidade ficam só com "remuneração").
const RH_BENEF_VINC = ['vr_dia', 'home_office_dia', 'vt_dia'];

// CPF e RG normalizados no SERVIDOR também: a máscara da tela é conveniência,
// mas quem chama a API direto passaria por fora dela e o banco acabaria com
// "41412929822" e "414.129.298-22" convivendo — dois formatos para a mesma
// pessoa quebram o índice único e a busca.
const rhDigitos = v => String(v == null ? '' : v).replace(/\D+/g, '');

function rhCPFValido(v) {
  const d = rhDigitos(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const [ate, pos] of [[9, 10], [10, 11]]) {
    let soma = 0;
    for (let i = 0; i < ate; i++) soma += Number(d[i]) * (pos - i);
    let dv = (soma * 10) % 11;
    if (dv === 10) dv = 0;
    if (dv !== Number(d[ate])) return false;
  }
  return true;
}
const rhFormatarCPF = v => {
  const d = rhDigitos(v);
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : String(v || '').trim();
};
// RG não tem padrão nacional e em SP termina em "X": formata quando tem 8 ou 9
// caracteres, e deixa como veio quando não tem — melhor guardar o que o
// documento diz do que forçá-lo numa máscara errada.
const rhFormatarRG = v => {
  const b = String(v == null ? '' : v).toUpperCase().replace(/[^0-9X]/g, '');
  if (b.length < 8 || b.length > 9) return String(v || '').trim();
  const corpo = b.slice(0, b.length - 1), dv = b.slice(-1);
  return corpo.length === 8
    ? `${corpo.slice(0, 2)}.${corpo.slice(2, 5)}.${corpo.slice(5, 8)}-${dv}`
    : `${corpo.slice(0, 1)}.${corpo.slice(1, 4)}.${corpo.slice(4, 7)}-${dv}`;
};
const rhFormatarCEP = v => {
  const d = rhDigitos(v);
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : String(v || '').trim();
};
const rhFormatarCNPJ = v => {
  const d = rhDigitos(v);
  return d.length === 14
    ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
    : String(v || '').trim();
};
// Fornecedor pode ser pessoa física: o campo se chama "cnpj" mas guarda os dois.
// Quem decide o formato é a quantidade de dígitos, não o nome da coluna.
const rhFormatarDocumento = v => {
  const d = rhDigitos(v);
  if (d.length === 11) return rhFormatarCPF(v);
  if (d.length === 14) return rhFormatarCNPJ(v);
  return String(v || '').trim();
};
const rhFormatarPIS = v => {
  const d = rhDigitos(v);
  return d.length === 11
    ? `${d.slice(0, 3)}.${d.slice(3, 8)}.${d.slice(8, 10)}-${d.slice(10)}`
    : String(v || '').trim();
};
const rhFormatarTitulo = v => {
  const d = rhDigitos(v);
  return d.length === 12 ? `${d.slice(0, 4)} ${d.slice(4, 8)} ${d.slice(8)}` : String(v || '').trim();
};
// Celular (11) e fixo (10). Com DDI 55 na frente, tira o DDI antes de formatar.
const rhFormatarTelefone = v => {
  let d = rhDigitos(v);
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return String(v || '').trim();
};

const rhVeSensivel = u => u.role === 'admin' || canView(u, 'rh_sensivel');
const rhVeRemuneracao = u => u.role === 'admin' || canView(u, 'rh_remuneracao');
const rhVeBeneficios = u => rhVeRemuneracao(u) || canView(u, 'rh_beneficios');

// O colaborador sempre enxerga a própria ficha inteira — é dele o dado.
const rhEhProprio = (u, colab) => !!colab && colab.usuario_id === u.id;

function rhFiltrar(obj, user, colab) {
  if (!obj) return obj;
  if (rhEhProprio(user, colab || obj)) return obj;
  const out = { ...obj };
  if (!rhVeSensivel(user)) RH_SENSIVEIS.forEach(c => { delete out[c]; });
  if (!rhVeRemuneracao(user)) RH_REMUNERACAO.forEach(c => { if (!(RH_BENEF_VINC.includes(c) && rhVeBeneficios(user))) delete out[c]; });
  return out;
}

// Quem pode abrir os arquivos do dossiê: admin, quem tem a trava fina de dados
// sensíveis, ou o próprio colaborador. Ver a página de RH não basta.
async function podeVerDossieRH(user, colaboradorId) {
  if (user.role === 'admin' || canView(user, 'rh_sensivel')) return true;
  const r = await query('SELECT usuario_id FROM erp_colaboradores WHERE id=$1', [Number(colaboradorId)]);
  return !!r.length && r[0].usuario_id === user.id;
}

// `opcoes.semPosAdmissao`: deixa de fora os documentos que só existem depois do processo de admissão (ver RH_DOC_TIPOS).
function rhChecklist(colab, anexos, opcoes = {}) {
  const porTipo = {};
  (anexos || []).forEach(a => { if (a.doc_tipo) porTipo[a.doc_tipo] = (porTipo[a.doc_tipo] || 0) + 1; });
  return RH_DOC_TIPOS
    .filter(d => d.obrigatorio)
    .filter(d => !(opcoes.semPosAdmissao && d.posAdmissao))
    .filter(d => !d.somenteSexo || d.somenteSexo === colab.sexo)
    .map(d => {
      const nAnexos = porTipo[d.cod] || 0;
      const viaCampos = !!(d.porCampos && d.porCampos.every(c => String(colab[c] == null ? '' : colab[c]).trim()));
      const viaDeclaracao = !!(d.declaravel && colab[d.declaravel] === true);
      return { cod: d.cod, nome: d.nome, anexos: nAnexos, ok: nAnexos > 0 || viaCampos || viaDeclaracao,
               via: d.porCampos ? 'campos' : (viaDeclaracao && nAnexos === 0 ? 'declaracao' : 'anexo'),
               brando: !!d.brando, declaravel: !!d.declaravel };
    });
}

// Campos da ficha que o PUT aceita. Lista fechada: o corpo da requisição não
// pode escolher que coluna gravar, senão daria para escrever em `ativo`,
// `tier` ou `usuario_id` por aqui e escapar das travas de Viáticos.
const RH_CAMPOS_FICHA = ['nome_social', 'data_nascimento', 'sexo', 'estado_civil', 'nacionalidade',
  'naturalidade', 'naturalidade_uf', 'grau_instrucao', 'raca_cor', 'nome_mae', 'nome_pai',
  'cpf', 'rg', 'rg_orgao', 'rg_uf', 'rg_emissao', 'ctps_numero', 'ctps_serie', 'ctps_uf',
  'ctps_emissao', 'pis', 'titulo_eleitor', 'titulo_zona', 'titulo_secao', 'titulo_uf', 'reservista',
  'endereco', 'endereco_numero', 'endereco_complemento', 'bairro', 'municipio', 'uf', 'cep',
  'celular', 'email_pessoal', 'email_corporativo', 'emergencia_nome', 'emergencia_telefone',
  'emergencia_parentesco', 'banco_numero', 'banco_nome', 'agencia', 'conta', 'conta_tipo', 'pix_chave'];
const RH_CAMPOS_DATA = ['data_nascimento', 'rg_emissao', 'ctps_emissao'];

// Os motivos de saída, num vocabulário só. Os seis primeiros são exatamente os
// `cod` de RH_RESCISAO_MOTIVOS: o que se compara no quadro de rescisão é o que
// fica registrado no histórico, sem tradução no meio. Os dois últimos não são
// decisão de ninguém e por isso não têm coluna no comparativo — mas acontecem,
// e um histórico que não sabe dizer "faleceu" força quem registra a escolher
// uma dispensa que não houve.
const RH_DESLIGAMENTO_TIPOS = ['sem_justa_causa', 'pedido', 'justa_causa', 'acordo',
  'experiencia_fim', 'experiencia_antes', 'aposentadoria', 'falecimento'];
const RH_DESLIGAMENTO_AVISOS = ['trabalhado', 'indenizado', 'dispensado', 'nao_aplicavel'];

// `matricula` NÃO está aqui de propósito: ela é o ID do colaborador, gravada
// pelo servidor quando o vínculo nasce. Fora desta lista, nenhum corpo de
// requisição consegue alterá-la — nem o formulário, nem uma tela antiga em
// cache, nem alguém chamando a API na mão.
const RH_CAMPOS_VINCULO = ['tipo', 'admissao', 'desligamento', 'desligamento_motivo',
  'desligamento_tipo', 'desligamento_aviso', 'desligamento_aviso_em', 'desligamento_obs',
  'cargo', 'nivel', 'departamento', 'centro_custo', 'gestor_id', 'unidade',
  'regime', 'modelo_trabalho', 'controle_ponto', 'experiencia_fim', 'prorrogacao_fim', 'salario',
  'periculosidade_pct', 'vr_dia', 'home_office_dia', 'home_office_dias', 'vt_opcao', 'vt_dia', 'totalpass', 'clube_saude',
  'seguro_vida', 'cct', 'sindicato', 'observacao'];
const RH_VINC_DATA = ['admissao', 'desligamento', 'desligamento_aviso_em', 'experiencia_fim', 'prorrogacao_fim'];
const RH_VINC_NUM = ['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia', 'vt_dia', 'gestor_id'];
const RH_VINC_BOOL = ['controle_ponto', 'totalpass', 'clube_saude', 'seguro_vida'];

// Monta SET/valores a partir de uma lista fechada de colunas.
function rhMontarSet(body, permitidos, datas, numeros, booleanos) {
  const cols = [], vals = [];
  for (const c of permitidos) {
    if (!Object.prototype.hasOwnProperty.call(body, c)) continue;
    let v = sanitize(body[c]);
    if (v === '' ) v = null;
    if (v !== null && (datas || []).includes(c) && !isDate(v)) continue;   // data inválida: ignora
    if (v !== null && (numeros || []).includes(c)) { v = Number(v); if (!isFinite(v)) continue; }
    if ((booleanos || []).includes(c)) v = v === true || v === 'true' || v === 1 || v === '1';
    cols.push(c); vals.push(v);
  }
  return { cols, vals };
}

// A data em que a experiência termina é derivada da admissão, não digitada:
// 45 dias, prorrogáveis por mais 45. Errar isso efetiva o empregado sozinho.
function rhDatasExperiencia(admissaoISO) {
  if (!isDate(admissaoISO)) return { experiencia_fim: null, prorrogacao_fim: null };
  const [a, m, d] = admissaoISO.split('-').map(Number);
  const soma = n => {
    const dt = new Date(Date.UTC(a, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
  };
  return { experiencia_fim: soma(45), prorrogacao_fim: soma(90) };
}

// Aplica as movimentações de carreira cuja data já chegou. Vale para qualquer tela de RH: quem abre a ficha no dia
// 1º já vê o cargo e o salário novos. No máximo uma vez a cada 30s por instância; falha aqui nunca derruba a tela.
let rhMovUltimaRodada = 0;
app.use(['/api/rh', '/api/colaboradores', '/api/viaticos'], (req, res, next) => {
  if (Date.now() - rhMovUltimaRodada < 30000) return next();
  rhMovUltimaRodada = Date.now();
  rhAplicarMovimentacoes().catch(e => console.error('[rhAplicarMovimentacoes]', e)).then(() => next());
});

// ---- Lista de colaboradores (tela de RH) ----
app.get('/api/rh/colaboradores', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const rows = await query(`
    SELECT c.id, c.name, c.nome_social, c.ativo, c.usuario_id, c.sexo, c.email_corporativo, c.celular,
           c.cpf, c.banco_numero, c.agencia, c.conta, c.nao_possui_cnh, c.arquivado_em, c.arquivado_motivo,
           v.id AS vinculo_id, v.tipo, v.matricula, v.admissao, v.desligamento, v.cargo, v.nivel,
           v.departamento, v.regime, v.modelo_trabalho, v.experiencia_fim, v.prorrogacao_fim,
           v.salario, v.periculosidade_pct, v.vr_dia, v.home_office_dia,
           (SELECT COUNT(*)::int FROM erp_attachments a
             WHERE a.entity_type='rh_doc' AND a.entity_id=c.id) AS docs,
           (SELECT COALESCE(json_agg(DISTINCT a.doc_tipo), '[]'::json) FROM erp_attachments a
             WHERE a.entity_type='rh_doc' AND a.entity_id=c.id AND a.doc_tipo IS NOT NULL) AS tipos
      FROM erp_colaboradores c
      LEFT JOIN LATERAL (
        SELECT * FROM erp_rh_vinculos w WHERE w.colaborador_id = c.id
         ORDER BY (w.desligamento IS NULL) DESC, w.admissao DESC LIMIT 1
      ) v ON true
     -- Candidato não é colaborador: quem está em admissão (ativo=false, sem
     -- vínculo) vive no Quadro, não nesta lista. Quem já foi funcionário e foi
     -- desativado continua aqui — tem vínculo, é histórico.
     -- Arquivado só aparece quando pedido: ?arquivados=1 mostra APENAS eles,
     -- que é como se consulta um ex-funcionário — não misturado à equipe atual.
     -- E o MESMO "v.id IS NOT NULL" da outra vista vale aqui: candidato cuja
     -- candidatura foi encerrada também fica com arquivado_em preenchido, mas
     -- nunca teve vínculo — pertence ao Quadro (aba "Encerrados"), não a esta
     -- lista de gente que já trabalhou aqui. Sem essa condição ele aparecia
     -- nos dois lugares como se fosse ex-funcionário.
     WHERE ${req.query.arquivados === '1'
       ? 'c.arquivado_em IS NOT NULL AND v.id IS NOT NULL'
       : 'c.arquivado_em IS NULL AND (c.ativo = true OR v.id IS NOT NULL)'}
     ORDER BY c.ativo DESC, c.name`);
  const out = rows.map(r => {
    const tipos = Array.isArray(r.tipos) ? r.tipos : [];
    const check = rhChecklist(r, tipos.map(t => ({ doc_tipo: t })));
    const base = rhFiltrar(r, req.user, r);
    delete base.tipos;
    return { ...base, checklist_total: check.length, checklist_ok: check.filter(x => x.ok || x.brando).length,
             checklist_faltam: check.filter(x => !x.ok && !x.brando).map(x => x.nome),
             checklist_pendentes: check.filter(x => !x.ok && x.brando).map(x => x.nome) };
  });
  res.json(out);
}));

// ---- Organograma ----
//
// Não é tabela nova: `gestor_id` já existia em erp_rh_vinculos desde que o
// vínculo foi desenhado, mas nenhuma tela jamais deixou preenchê-lo — a
// aresta que faz um organograma existir estava pronta e nunca foi usada. A
// árvore em si é montada no CLIENTE, a partir da lista plana: é o mesmo
// desenho que o resto do RH já usa (a tela recebe linhas e monta a estrutura),
// e evita mandar uma árvore serializada que ninguém mais consome.
// ---- Aniversários ----
//
// Quem faz aniversário e quando: a próxima ocorrência de cada colaborador ATIVO (não arquivado, não candidato em admissão), já com
// os dias que faltam, calculada no servidor com a data de Brasília — a tela e os avisos em pop-up leem o mesmo número. A idade que
// a pessoa faz é dado de nascimento completo, então só vai para quem tem a permissão de dados sensíveis; os demais veem dia e mês.
// 29/02 comemora em 28/02 nos anos que não são bissextos.
const rhBissexto = a => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
function rhProximoAniversario(nascimentoISO, hojeISO_) {
  const [ny, nm, nd] = nascimentoISO.split('-').map(Number);
  const [hy] = hojeISO_.split('-').map(Number);
  const ocorrencia = ano => {
    const d = (nm === 2 && nd === 29 && !rhBissexto(ano)) ? 28 : nd;
    return `${ano}-${String(nm).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  let ano = hy, prox = ocorrencia(ano);
  if (prox < hojeISO_) { ano++; prox = ocorrencia(ano); }
  const dias = Math.round((Date.parse(prox + 'T00:00:00Z') - Date.parse(hojeISO_ + 'T00:00:00Z')) / 86400000);
  return { proximo: prox, dias, idade: ano - ny, dia: Number(prox.slice(8, 10)), mes: nm };
}

app.get('/api/rh/aniversarios', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const hoje = hojeISO();
  const verIdade = rhVeSensivel(req.user);
  const rows = await query(
    `SELECT c.id, c.name, c.data_nascimento, v.cargo, v.nivel, v.departamento
       FROM erp_colaboradores c
       LEFT JOIN erp_rh_vinculos v ON v.colaborador_id = c.id AND v.desligamento IS NULL
      WHERE c.ativo = true AND c.arquivado_em IS NULL AND c.data_nascimento IS NOT NULL
      ORDER BY c.name`);
  const lista = rows
    .filter(r => /^\d{4}-\d{2}-\d{2}/.test(String(r.data_nascimento)))
    .map(r => {
      const p = rhProximoAniversario(String(r.data_nascimento).slice(0, 10), hoje);
      return { id: r.id, name: r.name, cargo: r.cargo || null, nivel: r.nivel || null, departamento: r.departamento || null,
        dia: p.dia, mes: p.mes, proximo: p.proximo, dias: p.dias, ...(verIdade ? { idade: p.idade } : {}) };
    })
    .sort((a, b) => a.dias - b.dias || a.name.localeCompare(b.name, 'pt-BR'));
  res.json({ hoje, aniversariantes: lista });
}));

app.get('/api/rh/organograma', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const pessoas = await query(`
    SELECT c.id, c.name, v.cargo, v.nivel, v.departamento, v.gestor_id
      FROM erp_colaboradores c
      JOIN erp_rh_vinculos v ON v.colaborador_id = c.id AND v.desligamento IS NULL
     WHERE c.ativo = true AND c.arquivado_em IS NULL
     ORDER BY c.name`);
  // gestor_id pode apontar para alguém que SAIU da lista (foi desligado,
  // arquivado) sem que ninguém tenha atualizado quem essa pessoa passou a
  // reportar. O organograma não pode inventar uma caixa vazia para o
  // ex-gestor — melhor tratar como "sem gestor" e AVISAR, do mesmo jeito que
  // o Painel já avisa "sem vínculo" e "sem fornecedor".
  const idsAtivos = new Set(pessoas.map(p => p.id));
  const gestorInativo = pessoas.filter(p => p.gestor_id && !idsAtivos.has(p.gestor_id));
  // Vagas abertas com "a quem reporta" preenchido: candidatas a aparecer no
  // organograma como a posição que ainda não virou gente — só as que TÊM
  // gestor, porque uma vaga sem gestor não tem onde entrar na árvore.
  const vagas = await query(
    `SELECT id, cargo, nivel, departamento, posicoes, gestor_id
       FROM erp_rh_vagas WHERE situacao='aberta' AND gestor_id IS NOT NULL
      ORDER BY cargo`);
  res.json({
    pessoas,
    gestor_inativo: gestorInativo.map(p => ({ id: p.id, name: p.name })),
    vagas
  });
}));

// Simulação de rescisão. Fica em rota própria, e não junto da ficha, porque os
// parâmetros mudam na tela (data da saída, férias vencidas, saldo do FGTS) e o
// cálculo tem de vir sempre do servidor -- a aba Vínculo e qualquer outro lugar
// que mostre rescisão precisam ler o MESMO número.
app.get('/api/rh/colaboradores/:id/rescisao', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const id = Number(req.params.id);
  const colab = (await query('SELECT * FROM erp_colaboradores WHERE id=$1', [id]))[0];
  if (!colab) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  // A rescisão expõe salário: mesma trava da remuneração.
  if (!(rhVeRemuneracao(req.user) || rhEhProprio(req.user, colab)))
    return res.status(403).json({ error: 'Sem acesso à remuneração deste colaborador.' });

  const vinculo = (await query(
    'SELECT * FROM erp_rh_vinculos WHERE colaborador_id=$1 AND desligamento IS NULL ORDER BY admissao DESC LIMIT 1',
    [id]))[0];
  if (!vinculo) return res.status(404).json({ error: 'Sem vínculo em vigor para simular.' });

  const dep = ((await query(
    'SELECT count(*)::int AS n FROM erp_rh_dependentes WHERE colaborador_id=$1 AND irrf=true', [id]))[0] || {}).n || 0;

  const sim = rhRescisaoDoVinculo(vinculo, await rhEncargos(), {
    saida: req.query.saida, ferias_vencidas: req.query.ferias_vencidas,
    fgts_saldo: req.query.fgts_saldo, dependentes: dep
  });
  if (!sim) return res.status(400).json({ error: 'Data de saída anterior à admissão.' });
  res.json(sim);
}));

// Histórico financeiro. Rota própria porque é caro (varre meses e quatro
// origens de movimento) e a ficha já é pesada -- quem não abre a aba não paga.
app.get('/api/rh/colaboradores/:id/financeiro', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const id = Number(req.params.id);
  const colab = (await query('SELECT * FROM erp_colaboradores WHERE id=$1', [id]))[0];
  if (!colab) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  if (!(rhVeRemuneracao(req.user) || rhEhProprio(req.user, colab)))
    return res.status(403).json({ error: 'Sem acesso à remuneração deste colaborador.' });

  const ate = hojeISO();
  const vinculos = await query(
    'SELECT * FROM erp_rh_vinculos WHERE colaborador_id=$1 ORDER BY admissao', [id]);
  const vigencias = vinculos.length
    ? await query(`SELECT * FROM erp_rh_salario_hist WHERE vinculo_id = ANY($1::int[])
                    ORDER BY vinculo_id, vigencia_inicio`, [vinculos.map(v => v.id)])
    : [];
  const dep = ((await query(
    'SELECT count(*)::int AS n FROM erp_rh_dependentes WHERE colaborador_id=$1 AND irrf=true', [id]))[0] || {}).n || 0;
  const cfg = await rhEncargos();

  let meses = [];
  for (const v of vinculos)
    meses.push(...rhFinanceiroDoVinculo(v, vigencias.filter(g => g.vinculo_id === v.id), cfg, dep, ate));
  meses.sort((a, b) => (a.mes < b.mes ? -1 : a.mes > b.mes ? 1 : 0));

  // O que foi de fato LANÇADO, mês a mês. Entra na MESMA linha da reconstituição
  // para que previsto e lançado se olhem de frente; mês que só existe num dos
  // lados (ex-funcionário sem vínculo, ou mês sem título) aparece assim mesmo.
  const { meses: pagamentos, lancamentos } = await rhPagamentosDoColaborador(id);
  const porMes = new Map(meses.map(m => [m.mes, m]));
  for (const p of pagamentos) {
    if (!porMes.has(p.mes)) porMes.set(p.mes, { mes: p.mes, sem_contrato: true, dias: 0, dias_no_mes: 0,
      bruto: 0, inss: 0, irrf: 0, liquido: 0, provisoes: 0, encargos: 0, beneficios: 0, custo: 0 });
    Object.assign(porMes.get(p.mes), {
      lancado: p.total, lancado_pago: p.pago, lancado_aberto: p.aberto,
      lancado_folha: p.folha, lancado_beneficio: p.beneficio,
      lancado_titulos: p.titulos, lancado_detalhe: p.detalhe.join('\n')
    });
  }
  meses = [...porMes.values()].sort((a, b) => (a.mes < b.mes ? -1 : a.mes > b.mes ? 1 : 0));

  const movimentos = await rhMovimentosDoColaborador(id, lancamentos);
  const porNatureza = nat => r2(movimentos.filter(m => m.natureza === nat)
    .reduce((s, m) => s + n(m.valor), 0));
  const folha = rhSomar(meses, RH_FIN_CAMPOS);
  const reembolso = porNatureza('reembolso');
  const adiantado = porNatureza('adiantamento');
  const investimento = porNatureza('investimento');
  const lancado = rhSomar(pagamentos, ['pago', 'aberto', 'total']);

  res.json({
    desde: meses.length ? meses[0].mes : null, ate,
    meses, vinculos: vinculos.length, titulos: pagamentos.reduce((s, p) => s + p.titulos, 0),
    // A reconstituição só é fiel onde houve vigência registrada. Sem nenhuma,
    // o mês cai no valor do contrato de hoje -- e a tela precisa poder dizer.
    vigencias: vigencias.map(g => ({ vinculo_id: g.vinculo_id, desde: String(g.vigencia_inicio).slice(0, 10),
      salario: r2(n(g.salario)), periculosidade_pct: g.periculosidade_pct == null ? null : n(g.periculosidade_pct),
      motivo: g.motivo })),
    folha, movimentos, lancado,
    totais: {
      ...folha, reembolso, adiantado, investimento,
      lancado_pago: lancado.pago, lancado_aberto: lancado.aberto,
      // Ao colaborador: o que foi de fato PAGO nos títulos, mais o reembolso de
      // quilometragem. Adiantamento de viático não entra -- não é renda dele.
      pago_ao_colaborador: r2(lancado.pago + reembolso),
      // O custo da empresa não sai dos títulos: FGTS, INSS patronal e RAT são
      // lançados em guia única para a empresa inteira, sem rateio por pessoa.
      // Por isso ele continua vindo do CÁLCULO do contrato -- e é por isso que
      // a tela não pode apresentar os dois números como se fossem da mesma
      // natureza.
      custo_empresa: r2(folha.custo + reembolso + adiantado + investimento)
    },
    competencia: cfg && cfg.competencia, tabela_confirmada: !!(cfg && cfg.confirmada)
  });
}));

// ---- Ficha completa ----
app.get('/api/rh/colaboradores/:id', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query('SELECT * FROM erp_colaboradores WHERE id=$1', [id]);
  if (!rows.length) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  const colab = rows[0];
  // Quem registrou o desligamento vem junto: "registrado por ID 3" não é
  // histórico para ninguém ler, e o log de auditoria é outro lugar.
  const vinculos = await query(
    `SELECT v.*, u.name AS desligamento_registrado_nome
       FROM erp_rh_vinculos v
       LEFT JOIN erp_users u ON u.id = v.desligamento_registrado_por
      WHERE v.colaborador_id=$1 ORDER BY v.admissao DESC`, [id]);
  const dependentes = rhVeSensivel(req.user) || rhEhProprio(req.user, colab)
    ? await query('SELECT * FROM erp_rh_dependentes WHERE colaborador_id=$1 ORDER BY data_nascimento', [id])
    : [];
  const podeDossie = await podeVerDossieRH(req.user, id);
  const anexos = podeDossie
    ? await query(`SELECT id, doc_tipo, file_name, mime_type, byte_size, created_at
                     FROM erp_attachments WHERE entity_type='rh_doc' AND entity_id=$1
                    ORDER BY created_at DESC`, [id])
    : [];
  // Custo so para quem ve remuneracao: ele expoe salario, liquido e encargos.
  const verRemunFicha = rhVeRemuneracao(req.user) || rhEhProprio(req.user, colab);
  const vinculoVigente = vinculos.find(v => !v.desligamento) || null;
  const custo = verRemunFicha && vinculoVigente
    ? rhCustoDoVinculo({
        ...vinculoVigente,
        // O catálogo de Benefícios não vem na SELECT de vínculos — é somado
        // aqui, na mesma foto de "hoje" que o resto do custo já é.
        beneficios_catalogo: ((await query(
          `SELECT COALESCE(sum(b.custo_empresa), 0) AS n FROM erp_rh_beneficio_colab bc
             JOIN erp_rh_beneficios b ON b.id = bc.beneficio_id
            WHERE bc.colaborador_id=$1 AND bc.ate IS NULL AND b.ativo = true`, [id]))[0] || {}).n || 0
      }, await rhEncargos(),
        // COUNT sempre devolve linha em Postgres, mas indexar [0] sem guarda faz
        // a ficha inteira responder 500 se algum dia nao devolver.
        ((await query('SELECT count(*)::int AS n FROM erp_rh_dependentes WHERE colaborador_id=$1 AND irrf=true', [id]))[0] || {}).n || 0)
    : null;

  res.json({
    colaborador: rhFiltrar(colab, req.user, colab),
    // As métricas vão DEPOIS do filtro: elas não têm remuneração dentro, e
    // calcular antes faria rhFiltrar podá-las junto por não conhecer o campo.
    vinculos: vinculos.map(v => ({ ...rhFiltrar(v, req.user, colab), metricas: rhMetricasVinculo(v) })),
    dependentes,
    custo,
    dossie: anexos,
    checklist: rhChecklist(colab, anexos),
    tipos_documento: RH_DOC_TIPOS,
    pode: {
      sensivel: rhVeSensivel(req.user) || rhEhProprio(req.user, colab),
      remuneracao: rhVeRemuneracao(req.user) || rhEhProprio(req.user, colab),
      beneficios: rhVeBeneficios(req.user),
      dossie: podeDossie,
      editar: req.user.role === 'admin' || canEdit(req.user, 'rh')
    }
  });
}));

// ---- Gravar a ficha ----
app.put('/api/rh/colaboradores/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const existe = await query('SELECT id FROM erp_colaboradores WHERE id=$1', [id]);
  if (!existe.length) return res.status(404).json({ error: 'Colaborador não encontrado.' });

  // Sem a trava fina, não se grava o que não se pode ver — senão bastaria
  // enviar o PUT para sobrescrever um CPF que a tela nem mostrou.
  const permitidos = RH_CAMPOS_FICHA.filter(c => rhVeSensivel(req.user) || !RH_SENSIVEIS.includes(c));

  // Normaliza antes de montar o SET, para o banco receber sempre o mesmo
  // formato venha de onde vier.
  const corpo = { ...req.body };
  if (corpo.cpf) {
    if (!rhCPFValido(corpo.cpf)) return res.status(400).json({ error: 'CPF inválido — confira os dígitos.' });
    corpo.cpf = rhFormatarCPF(corpo.cpf);
  }
  if (corpo.rg) corpo.rg = rhFormatarRG(corpo.rg);
  if (corpo.cep) corpo.cep = rhFormatarCEP(corpo.cep);
  if (corpo.pis) corpo.pis = rhFormatarPIS(corpo.pis);
  if (corpo.titulo_eleitor) corpo.titulo_eleitor = rhFormatarTitulo(corpo.titulo_eleitor);
  if (corpo.celular) corpo.celular = rhFormatarTelefone(corpo.celular);
  if (corpo.banco_numero) corpo.banco_numero = rhDigitos(corpo.banco_numero).slice(0, 3).padStart(3, '0');

  const { cols, vals } = rhMontarSet(corpo, permitidos, RH_CAMPOS_DATA, [], []);
  if (!cols.length) return res.status(400).json({ error: 'Nada para salvar.' });

  if (corpo.cpf) {
    const dup = await query(
      "SELECT id, name FROM erp_colaboradores WHERE regexp_replace(COALESCE(cpf,''),'\D','','g')=$1 AND id<>$2",
      [rhDigitos(corpo.cpf), id]);
    if (dup.length) return res.status(409).json({ error: `Este CPF já está em ${dup[0].name}.` });
  }
  const set = cols.map((c, i) => c + '=' + D + (i + 1)).join(', ');
  await query(`UPDATE erp_colaboradores SET ${set} WHERE id=` + D + (cols.length + 1), [...vals, id]);
  res.json({ ok: true, campos: cols.length });
}));

// ---- Declaração "não possui" de um documento do dossiê ----
// Hoje só a CNH (nem todo cidadão tem habilitação). A coluna vem de uma lista fechada: o corpo da requisição não escolhe o que gravar.
const RH_DOC_DECLARAVEIS = { cnh: 'nao_possui_cnh' };
app.put('/api/rh/colaboradores/:id/declaracao-documento', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const b = req.body || {};
  const coluna = Object.prototype.hasOwnProperty.call(RH_DOC_DECLARAVEIS, b.doc) ? RH_DOC_DECLARAVEIS[b.doc] : null;
  if (!coluna) return res.status(400).json({ error: 'Este documento não aceita a declaração "não possui".' });
  const naoPossui = b.nao_possui === true;
  const r = await query(`UPDATE erp_colaboradores SET ${coluna}=$1 WHERE id=$2 RETURNING id`, [naoPossui, Number(req.params.id)]);
  if (!r.length) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  res.json({ ok: true, doc: b.doc, nao_possui: naoPossui });
}));

// ---- Vínculos ----

// Vigências de remuneração. O salário mora no vínculo, e um aumento
// sobrescreveria o campo levando junto TODO o passado: o histórico financeiro
// passaria a afirmar que a pessoa sempre ganhou o valor de hoje. Por isso cada
// mudança vira uma linha aqui, e é dela que o histórico lê.
const RH_REMUN_VIGENCIA = ['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia'];

// Campo em branco no formulário chega como STRING VAZIA, e '' numa coluna
// numeric o Postgres recusa -- "invalid input syntax for type numeric". A
// normalização mora aqui, e não em quem chama, porque a função aceita tanto uma
// linha do banco (já tipada) quanto um corpo de requisição (texto puro).
const rhNumOuNulo = v => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const x = Number(v);
  return isFinite(x) ? x : null;
};

async function rhRegistrarVigencia(vinculoId, valores, desde, motivo, userId) {
  await query(`INSERT INTO erp_rh_salario_hist
      (vinculo_id, vigencia_inicio, salario, periculosidade_pct, vr_dia, home_office_dia, motivo, registrado_por)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [vinculoId, desde, rhNumOuNulo(valores.salario), rhNumOuNulo(valores.periculosidade_pct),
     rhNumOuNulo(valores.vr_dia), rhNumOuNulo(valores.home_office_dia), motivo, userId]);
}

// Só grava quando algum valor MUDOU de fato: salvar a ficha sem mexer na
// remuneração não pode encher o histórico de linhas iguais.
function rhRemuneracaoMudou(antes, depois) {
  return RH_REMUN_VIGENCIA.some(c => {
    if (!(c in depois)) return false;
    const a = antes[c] == null ? null : Number(antes[c]);
    const b = depois[c] == null || depois[c] === '' ? null : Number(depois[c]);
    return a !== b;
  });
}

// Ninguém reporta para si mesmo, e a cadeia de gestores não pode fechar um
// ciclo (A reporta pra B que reporta pra A) — o organograma não sabe desenhar
// isso, só travaria numa recursão sem fim. Anda a cadeia ACIMA do gestor
// escolhido; se ela voltar para quem está sendo editado, é ciclo.
async function rhValidarGestor(colaboradorId, gestorIdBruto) {
  if (gestorIdBruto === undefined || gestorIdBruto === null || gestorIdBruto === '') return null;
  const gestorId = Number(gestorIdBruto);
  if (!Number.isFinite(gestorId)) return null;   // valor inválido: rhMontarSet descarta, nada a validar aqui
  if (gestorId === colaboradorId) return 'Ninguém pode reportar para si mesmo.';
  let atualId = gestorId, guarda = 0;
  while (atualId && guarda++ < 100) {             // 100: nenhuma empresa real tem cadeia hierárquica tão funda
    if (atualId === colaboradorId) {
      return 'Essa escolha criaria um ciclo — quem seria o gestor já está, direta ou indiretamente, subordinado a esta pessoa.';
    }
    const acima = await query(
      'SELECT gestor_id FROM erp_rh_vinculos WHERE colaborador_id=$1 AND desligamento IS NULL LIMIT 1', [atualId]);
    atualId = acima.length ? acima[0].gestor_id : null;
  }
  return null;
}

app.post('/api/rh/colaboradores/:id/vinculos', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const existe = await query('SELECT id FROM erp_colaboradores WHERE id=$1', [id]);
  if (!existe.length) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  if (!isDate(req.body.admissao)) return res.status(400).json({ error: 'Data de admissão é obrigatória.' });
  const erroGestor = await rhValidarGestor(id, req.body.gestor_id);
  if (erroGestor) return res.status(400).json({ error: erroGestor });

  const aberto = await query('SELECT id FROM erp_rh_vinculos WHERE colaborador_id=$1 AND desligamento IS NULL', [id]);
  if (aberto.length) return res.status(409).json({ error: 'Já existe um vínculo aberto. Registre o desligamento do atual antes de abrir outro.' });

  const corpo = { ...req.body, ...rhDatasExperiencia(req.body.admissao) };
  const permitidos = RH_CAMPOS_VINCULO.filter(c => rhVeRemuneracao(req.user) || !RH_REMUNERACAO.includes(c) || (RH_BENEF_VINC.includes(c) && rhVeBeneficios(req.user)));
  const { cols, vals } = rhMontarSet(corpo, permitidos, RH_VINC_DATA, RH_VINC_NUM, RH_VINC_BOOL);
  // A matrícula é o ID do colaborador, e é o servidor que a escreve.
  //
    // Ela identifica a PESSOA, não o contrato: quem sai e volta reabre com a
  // mesma matrícula, e é isso que se espera de um número de matrícula. Sai sem
  // zeros à esquerda para ser idêntica à coluna ID da lista — número que
  // aparece de dois jeitos diferentes deixa de servir para conferir.
  cols.push('colaborador_id', 'matricula', 'created_by'); vals.push(id, String(id), req.user.id);
  const ph = cols.map((_, i) => D + (i + 1)).join(',');
  // RETURNING * e não só o id: a vigência é registrada a partir da LINHA
  // GRAVADA, não do corpo da requisição. O corpo é texto de formulário; a linha
  // já passou pela normalização e tem os tipos certos, que é o mesmo caminho
  // que a edição do vínculo usa.
  const ins = await query(`INSERT INTO erp_rh_vinculos (${cols.join(',')}) VALUES (${ph}) RETURNING *`, vals);
  // O contrato nasce com a sua vigência inicial, na data da admissão.
  await rhRegistrarVigencia(ins[0].id, ins[0], String(corpo.admissao).slice(0, 10),
    'Vigência inicial (admissão)', req.user.id);
  if (ins[0].cargo) await viaticosSincronizarCargo(id);
  res.json({ ok: true, id: ins[0].id });
}));

// ---- Movimentações de carreira: promoção, mérito, dissídio ----
//
// O vínculo guarda o cargo e o salário DE HOJE, e editar por lá sobrescreve e carimba a vigência com a data
// do dia — não dá para registrar uma promoção que começa no mês que vem, nem um dissídio que vale desde
// agosto, e o cargo antigo não deixava rastro. Aqui cada mudança é uma linha com a data em que passa a
// valer: se já chegou, é aplicada na hora (atualiza o vínculo e grava a vigência de salário na data
// certa, que é o que o histórico financeiro lê); se está no futuro, fica agendada e é aplicada sozinha
// quando a data chega.
const RH_MOV_TIPOS = ['promocao', 'merito', 'dissidio', 'ajuste'];
const RH_MOV_ROTULO = { promocao: 'Promoção', merito: 'Mérito', dissidio: 'Dissídio', ajuste: 'Ajuste' };
const rhMovValor = v => { const x = rhNumOuNulo(v); return x != null && x > 0 && x < 10000000 ? Math.round(x * 100) / 100 : null; };

// Cargo de viáticos acompanha o RH: o cadastro de viáticos (erp_colaboradores.cargo) é copiado do contrato em vigor
// sempre que o cargo do vínculo muda (edição do vínculo, admissão ou movimentação de carreira aplicada).
async function viaticosSincronizarCargo(colabId) {
  try {
    await query(
      `UPDATE erp_colaboradores c SET cargo = v.cargo
         FROM (SELECT cargo FROM erp_rh_vinculos WHERE colaborador_id=$1 AND desligamento IS NULL ORDER BY admissao DESC LIMIT 1) v
        WHERE c.id=$1 AND COALESCE(btrim(v.cargo),'') <> '' AND c.cargo IS DISTINCT FROM v.cargo`, [colabId]);
  } catch (e) { console.error('[viaticosSincronizarCargo]', e); }
}

async function rhAplicarMovimentacoes() {
  const hoje = hojeISO();
  const vencidas = await query(
    `SELECT id FROM erp_rh_movimentacoes WHERE status='agendada' AND vigencia_inicio <= $1
      ORDER BY vigencia_inicio, id`, [hoje]);
  let aplicadas = 0;
  for (const { id } of vencidas) {
    // Reivindica a linha antes de mexer: duas requisições simultâneas não aplicam a mesma duas vezes.
    const m = (await query(
      `UPDATE erp_rh_movimentacoes SET status='aplicada', aplicada_em=now()
        WHERE id=$1 AND status='agendada' RETURNING *`, [id]))[0];
    if (!m) continue;
    try {
      const v = (await query('SELECT * FROM erp_rh_vinculos WHERE id=$1', [m.vinculo_id]))[0];
      const vig = String(m.vigencia_inicio).slice(0, 10);
      if (!v || (v.desligamento && String(v.desligamento).slice(0, 10) < vig)) {
        await query(`UPDATE erp_rh_movimentacoes SET status='cancelada', obs=$2 WHERE id=$1`,
          [m.id, 'Vínculo encerrado antes da vigência.']);
        continue;
      }
      const ult = (await query('SELECT max(vigencia_inicio) AS d FROM erp_rh_salario_hist WHERE vinculo_id=$1', [v.id]))[0];
      // Uma movimentação com data anterior a uma vigência já existente entra no histórico, mas não
      // sobrescreve o que está em vigor hoje.
      const maisRecente = !ult || !ult.d || vig >= String(ult.d).slice(0, 10);
      const emForca = (await query(
        `SELECT salario FROM erp_rh_salario_hist WHERE vinculo_id=$1 AND vigencia_inicio <= $2
          ORDER BY vigencia_inicio DESC, id DESC LIMIT 1`, [v.id, vig]))[0];
      const salAnt = emForca && emForca.salario != null ? emForca.salario : v.salario;
      await query(`UPDATE erp_rh_movimentacoes SET salario_anterior=$2, cargo_anterior=$3, departamento_anterior=$4 WHERE id=$1`,
        [m.id, salAnt, v.cargo, v.departamento]);
      await query('UPDATE erp_rh_movimentacoes SET tier_anterior=(SELECT tier FROM erp_colaboradores WHERE id=$2) WHERE id=$1', [m.id, m.colaborador_id]);
      if (maisRecente) {
        await query(
          `UPDATE erp_rh_vinculos SET cargo=COALESCE($2,cargo), departamento=COALESCE($3,departamento),
                  salario=COALESCE($4,salario), updated_at=now() WHERE id=$1`,
          [v.id, m.cargo_novo, m.departamento_novo, m.salario_novo]);
        // Viáticos acompanha o RH: o cargo (e o Tier, se a promoção trouxe) passam a valer no cadastro de viáticos.
        await query('UPDATE erp_colaboradores SET cargo=COALESCE($2,cargo), tier=COALESCE($3,tier) WHERE id=$1', [m.colaborador_id, m.cargo_novo, m.tier_novo]);
      }
      if (m.salario_novo != null) {
        await rhRegistrarVigencia(v.id, { ...v, salario: m.salario_novo }, vig,
          `${RH_MOV_ROTULO[m.tipo] || 'Alteração'}${m.motivo ? ' — ' + m.motivo : ''}`, m.registrado_por);
      }
      aplicadas++;
    } catch (e) {
      // Falhou no meio: devolve para a fila em vez de deixar "aplicada" sem efeito.
      await query(`UPDATE erp_rh_movimentacoes SET status='agendada', aplicada_em=NULL WHERE id=$1`, [m.id]).catch(() => {});
      throw e;
    }
  }
  return aplicadas;
}

const rhMovPodeEscrever = (req, res) => {
  if (!rhVeRemuneracao(req.user)) { res.status(403).json({ error: 'Exige a permissão “RH · remuneração e benefícios”.' }); return false; }
  return true;
};

// Viáticos > Configurações: confere o cargo dos colaboradores ativos com o do contrato em vigor no RH e, se pedido, corrige.
const VIA_CARGOS_DIVERGENTES_SQL = `
  SELECT c.id, c.name, c.cargo AS cargo_viaticos, v.cargo AS cargo_rh
    FROM erp_colaboradores c
    JOIN LATERAL (SELECT cargo FROM erp_rh_vinculos WHERE colaborador_id=c.id AND desligamento IS NULL ORDER BY admissao DESC LIMIT 1) v ON true
   WHERE c.ativo IS NOT FALSE AND c.arquivado_em IS NULL AND COALESCE(btrim(v.cargo),'') <> '' AND c.cargo IS DISTINCT FROM v.cargo
   ORDER BY c.name`;
app.get('/api/viaticos/cargos-divergentes', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  res.json(await query(VIA_CARGOS_DIVERGENTES_SQL));
}));
app.post('/api/viaticos/sincronizar-cargos', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const dif = await query(VIA_CARGOS_DIVERGENTES_SQL);
  const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids.map(Number) : dif.map(d => d.id);
  const alvo = dif.filter(d => ids.includes(d.id));
  for (const d of alvo) await query('UPDATE erp_colaboradores SET cargo=$1 WHERE id=$2', [d.cargo_rh, d.id]);
  req.auditAction = `Sincronizou o cargo de viáticos com o RH para ${alvo.length} colaborador(es): ${alvo.map(d => `${d.name} (${d.cargo_viaticos || 'sem cargo'} → ${d.cargo_rh})`).join('; ')}`;
  res.json({ ok: true, atualizados: alvo.length });
}));

app.get('/api/rh/colaboradores/:id/movimentacoes', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const id = Number(req.params.id);
  const colab = (await query('SELECT id, usuario_id FROM erp_colaboradores WHERE id=$1', [id]))[0];
  if (!colab) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  if (!(rhVeRemuneracao(req.user) || rhEhProprio(req.user, colab))) return res.status(403).json({ error: 'Sem acesso à remuneração.' });
  res.json(await query(
    `SELECT m.id, m.tipo, m.vigencia_inicio, m.status, m.cargo_novo, m.cargo_anterior, m.departamento_novo,
            m.departamento_anterior, m.salario_novo, m.salario_anterior, m.percentual, m.motivo, m.obs, m.aplicada_em, m.tier_novo, m.tier_anterior
       FROM erp_rh_movimentacoes m WHERE m.colaborador_id=$1 AND m.status <> 'cancelada'
      ORDER BY m.vigencia_inicio DESC, m.id DESC`, [id]));
}));

app.post('/api/rh/colaboradores/:id/movimentacoes', requireAuth, requireEdit('rh'), h(async (req, res) => {
  if (!rhMovPodeEscrever(req, res)) return;
  const id = Number(req.params.id);
  const b = req.body || {};
  if (!RH_MOV_TIPOS.includes(b.tipo)) return res.status(400).json({ error: 'Escolha o tipo da movimentação.' });
  if (!isDate(b.vigencia_inicio)) return res.status(400).json({ error: 'Informe a data a partir da qual vale.' });
  const v = (await query('SELECT * FROM erp_rh_vinculos WHERE colaborador_id=$1 AND desligamento IS NULL ORDER BY admissao DESC LIMIT 1', [id]))[0];
  if (!v) return res.status(409).json({ error: 'Este colaborador não tem contrato em vigor.' });
  if (b.vigencia_inicio < String(v.admissao).slice(0, 10)) return res.status(400).json({ error: 'A data não pode ser anterior à admissão.' });
  const cargo = sanitize(b.cargo_novo) || null, depto = sanitize(b.departamento_novo) || null;
  const salario = b.salario_novo === undefined || b.salario_novo === null || b.salario_novo === '' ? null : rhMovValor(b.salario_novo);
  if (b.salario_novo !== undefined && b.salario_novo !== null && b.salario_novo !== '' && salario == null)
    return res.status(400).json({ error: 'Salário novo inválido.' });
  const mudaCargo = cargo && cargo !== v.cargo, mudaDepto = depto && depto !== v.departamento;
  const tierNovo = ['A', 'B'].includes(b.tier_novo) ? b.tier_novo : null;
  const tierAtual = (await query('SELECT tier FROM erp_colaboradores WHERE id=$1', [id]))[0];
  const mudaTier = tierNovo && (!tierAtual || tierNovo !== tierAtual.tier);
  if (!mudaCargo && !mudaDepto && salario == null && !mudaTier) return res.status(400).json({ error: 'Informe o que muda: cargo, departamento, salário ou Tier de viáticos.' });
  const dup = await query(
    `SELECT 1 FROM erp_rh_movimentacoes WHERE vinculo_id=$1 AND tipo=$2 AND vigencia_inicio=$3 AND status <> 'cancelada'`,
    [v.id, b.tipo, b.vigencia_inicio]);
  if (dup.length) return res.status(409).json({ error: 'Já existe uma movimentação deste tipo para esta pessoa nesta data.' });
  const perc = rhNumOuNulo(b.percentual);
  const ins = await query(
    `INSERT INTO erp_rh_movimentacoes (vinculo_id, colaborador_id, tipo, vigencia_inicio, cargo_novo, departamento_novo,
        salario_novo, percentual, motivo, registrado_por, tier_novo)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [v.id, id, b.tipo, b.vigencia_inicio, mudaCargo ? cargo : null, mudaDepto ? depto : null, salario,
     perc != null && Math.abs(perc) < 1000 ? perc : null, sanitize(b.motivo) || null, req.user.id, mudaTier ? tierNovo : null]);
  const aplicadas = await rhAplicarMovimentacoes();
  res.json({ ok: true, id: ins[0].id, aplicada: b.vigencia_inicio <= hojeISO() && aplicadas > 0 });
}));

app.delete('/api/rh/movimentacoes/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  if (!rhMovPodeEscrever(req, res)) return;
  const r = await query(`UPDATE erp_rh_movimentacoes SET status='cancelada', obs='Cancelada antes de valer.'
                          WHERE id=$1 AND status='agendada' RETURNING id`, [Number(req.params.id)]);
  if (!r.length) return res.status(409).json({ error: 'Só dá para cancelar uma movimentação ainda agendada.' });
  res.json({ ok: true });
}));

// Base da tela de dissídio: quem tem contrato em vigor e o salário de hoje.
app.get('/api/rh/dissidio/base', requireAuth, requireEdit('rh'), h(async (req, res) => {
  if (!rhMovPodeEscrever(req, res)) return;
  res.json(await query(
    `SELECT c.id AS colaborador_id, v.id AS vinculo_id, c.name, v.cargo, v.admissao, v.salario, v.sindicato, v.cct
       FROM erp_rh_vinculos v JOIN erp_colaboradores c ON c.id = v.colaborador_id
      WHERE v.desligamento IS NULL AND c.ativo = true AND c.arquivado_em IS NULL
      ORDER BY v.admissao, c.name`));
}));

// Dissídio coletivo: uma movimentação por pessoa, todas com a mesma vigência e o mesmo motivo. O percentual
// é informativo (cada pessoa tem o seu, proporcional à admissão); o que vale é o salário novo.
app.post('/api/rh/dissidio', requireAuth, requireEdit('rh'), h(async (req, res) => {
  if (!rhMovPodeEscrever(req, res)) return;
  const b = req.body || {};
  if (!isDate(b.vigencia_inicio)) return res.status(400).json({ error: 'Informe a data-base do dissídio (desde quando vale).' });
  const motivo = sanitize(b.motivo);
  if (!motivo) return res.status(400).json({ error: 'Informe o motivo (ex.: Dissídio EAA 2025/2026).' });
  const itens = Array.isArray(b.itens) ? b.itens : [];
  if (!itens.length) return res.status(400).json({ error: 'Nenhuma pessoa selecionada.' });
  if (itens.length > 500) return res.status(400).json({ error: 'Itens demais.' });
  const prontos = [];
  for (const it of itens) {
    const v = (await query(
      `SELECT v.id, v.admissao, v.salario, c.name FROM erp_rh_vinculos v JOIN erp_colaboradores c ON c.id=v.colaborador_id
        WHERE v.colaborador_id=$1 AND v.desligamento IS NULL ORDER BY v.admissao DESC LIMIT 1`, [Number(it.colaborador_id)]))[0];
    if (!v) return res.status(409).json({ error: `Colaborador ${it.colaborador_id} não tem contrato em vigor.` });
    const sal = rhMovValor(it.salario_novo);
    if (sal == null) return res.status(400).json({ error: `Salário novo inválido para ${v.name}.` });
    if (String(v.admissao).slice(0, 10) > b.vigencia_inicio) return res.status(400).json({ error: `${v.name} foi admitido(a) depois da data-base.` });
    const dup = await query(
      `SELECT 1 FROM erp_rh_movimentacoes WHERE vinculo_id=$1 AND tipo='dissidio' AND vigencia_inicio=$2 AND status <> 'cancelada'`,
      [v.id, b.vigencia_inicio]);
    if (dup.length) return res.status(409).json({ error: `${v.name} já tem dissídio registrado nesta data-base.` });
    prontos.push({ v, colaborador_id: Number(it.colaborador_id), sal, perc: rhNumOuNulo(it.percentual) });
  }
  for (const p of prontos) {
    await query(
      `INSERT INTO erp_rh_movimentacoes (vinculo_id, colaborador_id, tipo, vigencia_inicio, salario_novo, percentual, motivo, registrado_por)
       VALUES ($1,$2,'dissidio',$3,$4,$5,$6,$7)`,
      [p.v.id, p.colaborador_id, b.vigencia_inicio, p.sal, p.perc != null && Math.abs(p.perc) < 1000 ? p.perc : null, motivo, req.user.id]);
  }
  const aplicadas = await rhAplicarMovimentacoes();
  res.json({ ok: true, registrados: prontos.length, aplicadas });
}));

app.put('/api/rh/vinculos/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const atual = await query('SELECT * FROM erp_rh_vinculos WHERE id=$1', [id]);
  if (!atual.length) return res.status(404).json({ error: 'Vínculo não encontrado.' });
  const erroGestor = await rhValidarGestor(atual[0].colaborador_id, req.body.gestor_id);
  if (erroGestor) return res.status(400).json({ error: erroGestor });

  // Mudou a admissão? As datas de experiência acompanham — são derivadas dela.
  const corpo = { ...req.body };
  if (isDate(corpo.admissao) && corpo.admissao !== String(atual[0].admissao).slice(0, 10)) {
    Object.assign(corpo, rhDatasExperiencia(corpo.admissao));
  }
  // Fechar contrato por AQUI também precisa arquivar.
  //
  // Havia duas portas para encerrar um vínculo — este PUT genérico e o registro
  // de término — e só uma arquivava. Deu no que tinha de dar: um colaborador
  // desligado em 14/09 continuou aparecendo na lista, contando como gente da
  // casa. E o motivo gravado foi `fim_contrato`, um código que o cálculo de
  // rescisão nem conhece, porque a tela que enviou era uma versão antiga ainda
  // no cache do navegador. Validar no servidor é o que protege disso: cliente
  // velho existe, e não adianta corrigir só a tela.
  const fechandoAgora = !atual[0].desligamento && isDate(corpo.desligamento);
  const mexeNoDesligamento = fechandoAgora || (atual[0].desligamento &&
    ['desligamento', 'desligamento_tipo', 'desligamento_aviso', 'desligamento_aviso_em']
      .some(c => corpo[c] !== undefined));
  if (mexeNoDesligamento) {
    const tipo = corpo.desligamento_tipo !== undefined ? corpo.desligamento_tipo : atual[0].desligamento_tipo;
    if (!RH_DESLIGAMENTO_TIPOS.includes(tipo)) {
      return res.status(400).json({ error: 'Informe um motivo de desligamento válido.' });
    }
    const aviso = corpo.desligamento_aviso !== undefined ? corpo.desligamento_aviso : atual[0].desligamento_aviso;
    if (aviso && !RH_DESLIGAMENTO_AVISOS.includes(aviso)) {
      return res.status(400).json({ error: 'Situação do aviso prévio desconhecida.' });
    }
    const adm = String(corpo.admissao || atual[0].admissao).slice(0, 10);
    const saida = isDate(corpo.desligamento) ? corpo.desligamento : String(atual[0].desligamento || '').slice(0, 10);
    if (saida && saida < adm) {
      return res.status(400).json({ error: `A saída (${saida}) não pode ser anterior à admissão (${adm}).` });
    }
    const avisoEm = isDate(corpo.desligamento_aviso_em) ? corpo.desligamento_aviso_em
      : String(atual[0].desligamento_aviso_em || '').slice(0, 10);
    if (saida && avisoEm && avisoEm > saida) {
      return res.status(400).json({ error: 'O aviso não pode ser comunicado depois da data de saída.' });
    }
  }

  const permitidos = RH_CAMPOS_VINCULO.filter(c => rhVeRemuneracao(req.user) || !RH_REMUNERACAO.includes(c) || (RH_BENEF_VINC.includes(c) && rhVeBeneficios(req.user)));
  const { cols, vals } = rhMontarSet(corpo, permitidos, RH_VINC_DATA, RH_VINC_NUM, RH_VINC_BOOL);
  if (!cols.length) return res.status(400).json({ error: 'Nada para salvar.' });

  // A comparação é feita ANTES de gravar, com o estado antigo ainda em mãos:
  // decidir depois do UPDATE obrigaria a reler e a confiar que a releitura não
  // é a mesma linha já alterada.
  const mudouRemuneracao = rhRemuneracaoMudou(atual[0], corpo);

  const set = cols.map((c, i) => c + '=' + D + (i + 1)).join(', ');
  await query(`UPDATE erp_rh_vinculos SET ${set}, updated_at=now() WHERE id=` + D + (cols.length + 1), [...vals, id]);
  if (corpo.cargo !== undefined) await viaticosSincronizarCargo(atual[0].colaborador_id);

  // Vigência nova vale a partir de HOJE — o passado continua valendo o que
  // valia, que é a razão de a tabela existir.
  if (mudouRemuneracao) {
    const novo = (await query('SELECT * FROM erp_rh_vinculos WHERE id=$1', [id]))[0];
    if (novo) await rhRegistrarVigencia(id, novo, hojeISO(), 'Alteração de remuneração', req.user.id);
  }

  // Quem sai, sai inteiro: carimba quem registrou e arquiva o colaborador. O
  // `arquivado_em IS NULL` é o que torna isto idempotente — reeditar um vínculo
  // já encerrado não mexe em quem já está arquivado.
  let arquivou = false;
  if (fechandoAgora) {
    await query(
      `UPDATE erp_rh_vinculos SET desligamento_registrado_em=now(), desligamento_registrado_por=$1
        WHERE id=$2 AND desligamento_registrado_em IS NULL`, [req.user.id, id]);
    const r = await query(
      `UPDATE erp_colaboradores SET arquivado_em=now(), arquivado_por=$1,
          arquivado_motivo=COALESCE(arquivado_motivo, $2), ativo=false
        WHERE id=$3 AND arquivado_em IS NULL RETURNING id`,
      [req.user.id, sanitize(corpo.desligamento_motivo) || null, atual[0].colaborador_id]);
    arquivou = r.length > 0;
  }
  res.json({ ok: true, arquivou });
}));

app.delete('/api/rh/vinculos/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  await query('DELETE FROM erp_rh_vinculos WHERE id=$1', [Number(req.params.id)]);
  res.json({ ok: true });
}));

// O fornecedor de quem entra na folha.
//
// A folha é lançada em Contas a Pagar, um título por pessoa por mês, e a pessoa
// aparece lá como FORNECEDOR. A aba Financeiro da ficha lê por essa ligação
// (erp_suppliers.colaborador_id). Sem fornecedor, o título simplesmente não tem
// onde ser lançado — e a aba Financeiro mostra R$ 0,00 desde a admissão, com
// cara de certo, para sempre. Número com aparência de oficial e errado é pior
// que número nenhum, e este some sem nem um aviso.
//
// A ligação só existia por causa da semeadura por nome da migração de 15/09.
// Quem foi cadastrado DEPOIS dela ficava permanentemente fora — quatro pessoas
// já estavam assim quando isto foi escrito, e seriam todas as próximas.
//
// Idempotente e em três tempos: se já há fornecedor ligado, não faz nada; se há
// um com o mesmo nome e sem dono, ADOTA em vez de duplicar (é o fornecedor
// criado à mão); só então cria.
async function rhGarantirFornecedor(colabId, userId) {
  const id = Number(colabId);
  if (!id) return null;
  const ja = await query('SELECT id FROM erp_suppliers WHERE colaborador_id=$1 LIMIT 1', [id]);
  if (ja.length) return ja[0].id;

  const c = (await query('SELECT id, name, cpf, pix_chave FROM erp_colaboradores WHERE id=$1', [id]))[0];
  if (!c || !c.name) return null;

  // Adoção só quando o nome bate INTEIRO e não há ambiguidade dos dois lados —
  // a mesma regra conservadora da semeadura original. Na dúvida, cria novo:
  // fornecedor duplicado se resolve editando; ligação errada contamina o
  // histórico financeiro de duas pessoas.
  const orfao = await query(
    `SELECT id FROM erp_suppliers s
      WHERE s.colaborador_id IS NULL
        AND lower(btrim(s.name)) = lower(btrim($1))
        AND (SELECT count(*) FROM erp_suppliers s2
              WHERE s2.colaborador_id IS NULL AND lower(btrim(s2.name)) = lower(btrim($1))) = 1
      LIMIT 1`, [c.name]);
  if (orfao.length) {
    await query('UPDATE erp_suppliers SET colaborador_id=$1 WHERE id=$2', [id, orfao[0].id]);
    return orfao[0].id;
  }

  const ins = await query(
    `INSERT INTO erp_suppliers (name, cnpj, category, status, pix_key, colaborador_id, notes)
     VALUES ($1,$2,'Folha de Pagamento','ativo',$3,$4,$5) RETURNING id`,
    [c.name, c.cpf || null, c.pix_chave || c.cpf || null, id,
     'Criado junto com o cadastro do colaborador, para a folha poder ser lançada em Contas a Pagar.']);
  return ins[0].id;
}

// ---- Vagas ----
//
// A vaga é uma POSIÇÃO, não uma pessoa: tem cargo, departamento, número de
// posições e vários candidatos. Por isso não é card de kanban — ao avançar de
// "recebendo currículos" para "entrevista" ela teria de virar N cards, e coluna
// de kanban não faz isso. A vaga aponta para os candidatos; o quadro continua
// sendo um quadro de pessoas.
const RH_VAGA_SITUACOES = ['aberta', 'pausada', 'fechada'];
const RH_VAGA_CAMPOS = ['cargo', 'nivel', 'departamento', 'posicoes', 'regime', 'modelo_trabalho',
  'salario_previsto', 'vr_dia', 'dias_presenciais', 'dias_home_office', 'home_office_dia',
  'observacao', 'descricao', 'divulgada_em', 'aberta_em', 'gestor_id'];

// A contagem de candidatos vem junto com a lista: sem ela, "vaga aberta" não
// diz se o processo está parado ou fervendo, que é a pergunta que se faz olhando
// para uma lista de vagas. O nome do gestor vem junto pelo mesmo motivo que
// admissão já traz `gestor_nome`: ninguém quer decorar id pra ler "reporta a".
const RH_SQL_VAGAS = `
  SELECT v.*, g.name AS gestor_nome,
         (SELECT count(*)::int FROM erp_rh_admissoes a
           WHERE a.vaga_id = v.id AND a.situacao = 'andamento') AS candidatos,
         (SELECT count(*)::int FROM erp_rh_admissoes a
           WHERE a.vaga_id = v.id AND a.situacao = 'concluida')    AS contratados
    FROM erp_rh_vagas v
    LEFT JOIN erp_colaboradores g ON g.id = v.gestor_id`;

app.get('/api/rh/vagas', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  // Fechadas por último: a lista serve para trabalhar nas abertas.
  res.json(await query(`${RH_SQL_VAGAS}
     ORDER BY (v.situacao = 'fechada'), v.aberta_em DESC, v.id DESC`));
}));

app.get('/api/rh/vagas/:id', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const id = Number(req.params.id);
  const v = await query(`${RH_SQL_VAGAS} WHERE v.id=$1`, [id]);
  if (!v.length) return res.status(404).json({ error: 'Vaga não encontrada.' });
  const candidatos = await query(
    `SELECT a.id, a.etapa, a.situacao, a.entrevista_em, a.admissao_prevista,
            c.id AS colaborador_id, c.name, c.celular, c.email_pessoal
       FROM erp_rh_admissoes a JOIN erp_colaboradores c ON c.id = a.colaborador_id
      WHERE a.vaga_id=$1 ORDER BY a.created_at`, [id]);
  res.json({ ...v[0], candidatos, etapas: RH_ETAPAS });
}));

app.post('/api/rh/vagas', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const cargo = sanitize(req.body.cargo);
  if (!cargo) return res.status(400).json({ error: 'Informe o cargo da vaga.' });
  const pos = Number(req.body.posicoes);
  // A vaga costuma ser anunciada antes de virar registro aqui — cadastrar só
  // no dia em que alguém "lembrou" faria o histórico contar dias de processo
  // que na prática já correram. isDate() cai pro dia de hoje se vier vazio ou
  // inválido, do jeito que o banco já fazia sozinho antes deste campo existir.
  const abertaEm = isDate(req.body.aberta_em) ? req.body.aberta_em : hojeISO();
  const ins = await query(
    `INSERT INTO erp_rh_vagas (cargo, nivel, departamento, posicoes, regime, modelo_trabalho,
        salario_previsto, vr_dia, dias_presenciais, dias_home_office, home_office_dia,
        observacao, descricao, divulgada_em, aberta_em, gestor_id, criado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
    [cargo, sanitize(req.body.nivel) || null, sanitize(req.body.departamento) || null,
     Number.isFinite(pos) && pos > 0 ? Math.round(pos) : 1,
     sanitize(req.body.regime) || 'regular', sanitize(req.body.modelo_trabalho) || 'presencial',
     req.body.salario_previsto ? Number(req.body.salario_previsto) : null,
     req.body.vr_dia ? Number(req.body.vr_dia) : null,
     Number.isFinite(Number(req.body.dias_presenciais)) && req.body.dias_presenciais !== '' ? Number(req.body.dias_presenciais) : null,
     Number.isFinite(Number(req.body.dias_home_office)) && req.body.dias_home_office !== '' ? Number(req.body.dias_home_office) : null,
     req.body.home_office_dia ? Number(req.body.home_office_dia) : null,
     sanitize(req.body.observacao) || null, sanitize(req.body.descricao) || null,
     sanitize(req.body.divulgada_em) || null, abertaEm,
     Number(req.body.gestor_id) > 0 ? Number(req.body.gestor_id) : null, req.user.id]);
  res.json(ins[0]);
}));

app.put('/api/rh/vagas/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const atual = await query('SELECT * FROM erp_rh_vagas WHERE id=$1', [id]);
  if (!atual.length) return res.status(404).json({ error: 'Vaga não encontrada.' });

  const corpo = { ...req.body };
  if (corpo.situacao !== undefined) {
    if (!RH_VAGA_SITUACOES.includes(corpo.situacao)) {
      return res.status(400).json({ error: 'Situação de vaga desconhecida.' });
    }
    // Fechar uma vaga com candidato em andamento deixaria gente no quadro sem
    // vaga viva por trás — o processo continua, mas ninguém mais olha a origem.
    if (corpo.situacao === 'fechada') {
      const vivos = (await query(
        `SELECT count(*)::int AS n FROM erp_rh_admissoes
          WHERE vaga_id=$1 AND situacao='andamento'`, [id]))[0].n;
      if (vivos && req.body.forcar !== true) {
        return res.status(409).json({
          error: `Esta vaga tem ${vivos} candidato(s) em andamento no quadro. ` +
                 'Encerre ou conclua os processos antes de fechá-la.', candidatos: vivos });
      }
    }
  }
  const { cols, vals } = rhMontarSet(corpo, RH_VAGA_CAMPOS, ['aberta_em'],
    ['posicoes', 'salario_previsto', 'vr_dia', 'dias_presenciais', 'dias_home_office', 'home_office_dia', 'gestor_id'], []);
  if (corpo.situacao !== undefined) { cols.push('situacao'); vals.push(corpo.situacao); }
  if (corpo.fechamento_motivo !== undefined) { cols.push('fechamento_motivo'); vals.push(sanitize(corpo.fechamento_motivo) || null); }
  // A data de fechamento acompanha a situação, e some ao reabrir: vaga aberta
  // com data de fechamento no passado é o tipo de contradição que ninguém nota.
  if (corpo.situacao === 'fechada') { cols.push('fechada_em'); vals.push(hojeISO()); }
  else if (corpo.situacao) { cols.push('fechada_em'); vals.push(null); }
  if (!cols.length) return res.status(400).json({ error: 'Nada para salvar.' });

  const set = cols.map((c, i) => c + '=' + D + (i + 1)).join(', ');
  await query(`UPDATE erp_rh_vagas SET ${set} WHERE id=` + D + (cols.length + 1), [...vals, id]);
  res.json({ ok: true });
}));

// Carta oferta da vaga: textos e condições que alimentam a carta emitida no card do candidato (a emissão em si é feita no navegador, em PDF).
const RH_CARTA_CAMPOS = ['sobre_empresa', 'cargo_titulo', 'departamento', 'atribuicoes', 'tipo_vinculo', 'jornada', 'remuneracao_fixa',
  'remuneracao_variavel', 'periodo_experiencia', 'beneficios', 'validade_dias', 'assinante_nome', 'assinante_cargo', 'observacoes'];
app.put('/api/rh/vagas/:id/carta-oferta', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  if (!(await query('SELECT 1 FROM erp_rh_vagas WHERE id=$1', [id])).length) return res.status(404).json({ error: 'Vaga não encontrada.' });
  const src = (req.body && req.body.carta_oferta) || {}, out = {};
  for (const c of RH_CARTA_CAMPOS) {
    const v = String(src[c] == null ? '' : src[c]).replace(/\r/g, '').trim().slice(0, 6000);
    if (v) out[c] = v;
  }
  await query('UPDATE erp_rh_vagas SET carta_oferta=$1 WHERE id=$2', [Object.keys(out).length ? JSON.stringify(out) : null, id]);
  res.json({ ok: true, carta_oferta: out });
}));

app.delete('/api/rh/vagas/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  // Vaga com candidato não se apaga: fechar preserva o histórico de por onde
  // aquelas pessoas entraram. Excluir é para a vaga criada por engano.
  const usada = (await query('SELECT count(*)::int AS n FROM erp_rh_admissoes WHERE vaga_id=$1', [id]))[0].n;
  if (usada) {
    return res.status(409).json({
      error: `Esta vaga já teve ${usada} candidato(s). Feche-a em vez de excluir — ` +
             'assim o histórico continua dizendo por onde essas pessoas entraram.' });
  }
  await query('DELETE FROM erp_rh_vagas WHERE id=$1', [id]);
  res.json({ ok: true });
}));

// ---- Cargos ----
//
// Catálogo, não chave estrangeira. O cargo continua gravado como texto no
// vínculo: quem ocupou um cargo que a empresa depois extinguiu tem de continuar
// aparecendo com aquele cargo no histórico.
//
// Ler exige só ver RH — o select precisa da lista para qualquer um que abra uma
// ficha. Criar e editar exigem editar RH.
app.get('/api/rh/cargos', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  res.json(await query('SELECT id, nome, tem_nivel, ativo FROM erp_rh_cargos ORDER BY ativo DESC, nome'));
}));

app.post('/api/rh/cargos', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const nome = sanitize(req.body.nome);
  if (!nome) return res.status(400).json({ error: 'Informe o nome do cargo.' });
  if (nome.length > 80) return res.status(400).json({ error: 'O nome do cargo é longo demais.' });
  // O 409 DIZ qual é o cargo existente, e com a grafia dele: quem digitou
  // "analista de riscos" precisa saber que já existe "Analista de Riscos", não
  // levar um "já existe" e ficar procurando na lista.
  const jaTem = await query('SELECT id, nome, ativo FROM erp_rh_cargos WHERE lower(nome)=lower($1)', [nome]);
  if (jaTem.length) {
    return res.status(409).json({ error: `Este cargo já existe como “${jaTem[0].nome}”` +
      (jaTem[0].ativo ? '.' : ', mas está desativado — reative-o em Cargos.'), id: jaTem[0].id });
  }
  const ins = await query(
    'INSERT INTO erp_rh_cargos (nome, tem_nivel, criado_por) VALUES ($1,$2,$3) RETURNING id, nome, tem_nivel, ativo',
    [nome, req.body.tem_nivel === true, req.user.id]);
  res.json(ins[0]);
}));

app.put('/api/rh/cargos/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const atual = await query('SELECT * FROM erp_rh_cargos WHERE id=$1', [id]);
  if (!atual.length) return res.status(404).json({ error: 'Cargo não encontrado.' });

  // O nome antigo é guardado ANTES do UPDATE. Lê-lo de `atual[0]` depois de
  // gravar só funciona porque o driver devolve uma cópia da linha — e depender
  // disso é depender de um detalhe do driver para uma renomeação em cascata.
  const nomeAntigo = atual[0].nome;
  const nome = req.body.nome !== undefined ? sanitize(req.body.nome) : nomeAntigo;
  if (!nome) return res.status(400).json({ error: 'Informe o nome do cargo.' });
  const outro = await query('SELECT id FROM erp_rh_cargos WHERE lower(nome)=lower($1) AND id<>$2', [nome, id]);
  if (outro.length) return res.status(409).json({ error: 'Já existe outro cargo com esse nome.' });

  await query(
    `UPDATE erp_rh_cargos SET nome=$1, tem_nivel=$2, ativo=$3 WHERE id=$4`,
    [nome, req.body.tem_nivel !== undefined ? req.body.tem_nivel === true : atual[0].tem_nivel,
     req.body.ativo !== undefined ? req.body.ativo === true : atual[0].ativo, id]);

  // Renomear o catálogo sem renomear quem o usa deixaria a ficha de todo mundo
  // com o nome antigo e o select com o novo — e o antigo voltaria ao catálogo
  // na próxima migração que recolhe "cargo em uso". Corrigir um cargo é
  // corrigi-lo onde ele está escrito.
  let atualizados = 0;
  if (nome !== nomeAntigo) {
    for (const [tabela, coluna] of [['erp_rh_vinculos', 'cargo'], ['erp_colaboradores', 'cargo'],
                                    ['erp_rh_admissoes', 'cargo_pretendido']]) {
      const r = await query(`UPDATE ${tabela} SET ${coluna}=$1 WHERE ${coluna}=$2 RETURNING 1`, [nome, nomeAntigo]);
      atualizados += r.length;
    }
  }
  res.json({ ok: true, renomeado_em: atualizados });
}));

// ---- Férias ----
//
// Controle completo: período aquisitivo (gerado sozinho), PROGRAMAÇÃO (o que ainda vai acontecer, vinda do comprovante do Flash ou digitada), gozo realizado, abono em dias,
// adiantamento do 13º, pagamento (art. 145 CLT: até 2 dias antes do início), prazos legais, conflito de cobertura da equipe e custo estimado (só para quem vê remuneração).
// As regras (puras, testadas em Node) ficam em src/ferias-regras.js; aqui só a leitura/gravação no banco e as permissões.
// O VALOR EXATO da folha de férias continua vindo da contabilidade: o custo aqui é estimativa para provisão e fluxo de caixa.
const feriasRegras = require('../src/ferias-regras');
const beneficiosMensal = require('../src/beneficios-mensal');

//
// O período aquisitivo nasce sozinho a cada 12 meses de vínculo — ninguém
// "cria" um período, ele existe pelo simples fato de a pessoa ter completado o
// ano. Por isso é GERADO sob demanda (idempotente), em vez de alguém precisar
// lembrar de abrir um a cada aniversário de casa.
function rhSomaAnoISO(iso, nAnos) {
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(a + nAnos, m - 1, d)).toISOString().slice(0, 10);
}

// Os períodos de um vínculo, da admissão até hoje (ou até o desligamento), sem gravar nada.
function rhPeriodosAquisitivos(vinculo, hoje = hojeISO()) {
  // O período em aquisição (ainda não completou o ano) entra também — é o que
  // deixa a tela mostrar "em aquisição", em vez de a pessoa só aparecer no
  // sistema no dia seguinte ao aniversário de casa.
  const limite = vinculo.desligamento ? String(vinculo.desligamento).slice(0, 10) : hoje, out = [];
  let inicio = String(vinculo.admissao).slice(0, 10);
  for (let guarda = 0; guarda < 60 && inicio <= limite; guarda++) {   // 60 anos: trava contra laço infinito
    const fim = rhSomaDiasISO(rhSomaAnoISO(inicio, 1), -1);
    out.push({ periodo_inicio: inicio, periodo_fim: fim, limite_gozo: rhSomaAnoISO(fim, 1) });
    inicio = rhSomaAnoISO(inicio, 1);
  }
  return out;
}

async function rhSincronizarFerias(vinculo) {
  const existentes = await query(
    'SELECT periodo_inicio FROM erp_rh_ferias_periodos WHERE vinculo_id=$1', [vinculo.id]);
  const jaTem = new Set(existentes.map(p => String(p.periodo_inicio).slice(0, 10)));
  for (const p of rhPeriodosAquisitivos(vinculo)) {
    if (jaTem.has(p.periodo_inicio)) continue;
    await query(
      `INSERT INTO erp_rh_ferias_periodos (vinculo_id, colaborador_id, periodo_inicio, periodo_fim, limite_gozo)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (vinculo_id, periodo_inicio) DO NOTHING`,
      [vinculo.id, vinculo.colaborador_id, p.periodo_inicio, p.periodo_fim, p.limite_gozo]);
  }
}

const RH_FERIAS_VINC_SQL = `
  SELECT v.id, v.colaborador_id, v.admissao, v.desligamento, v.salario, v.periculosidade_pct, v.departamento, v.cargo, v.gestor_id,
         c.name AS colaborador_nome, c.cpf
    FROM erp_rh_vinculos v
    JOIN erp_colaboradores c ON c.id = v.colaborador_id`;

// Remuneração não sai do servidor para quem não tem a permissão fina (o campo some, não vem zerado).
function rhFeriasSemRemuneracao(u, linhas) {
  if (rhVeRemuneracao(u)) return linhas;
  return linhas.map(l => { const { valor_pago, ...resto } = l; return resto; });
}

async function rhFeriasCarregar(vinculos) {
  for (const v of vinculos) await rhSincronizarFerias(v);
  const periodos = vinculos.length ? await query(
    `SELECT * FROM erp_rh_ferias_periodos WHERE vinculo_id = ANY($1::int[]) ORDER BY periodo_inicio`,
    [vinculos.map(v => v.id)]) : [];
  const ids = periodos.map(p => p.id);
  const gozos = ids.length ? await query(
    `SELECT * FROM erp_rh_ferias_gozos WHERE periodo_id = ANY($1::int[]) ORDER BY inicio, id`, [ids]) : [];
  return { periodos, gozos };
}

app.get('/api/rh/ferias', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const hoje = hojeISO();
  const vinculos = await query(`${RH_FERIAS_VINC_SQL}
     WHERE v.desligamento IS NULL AND c.ativo = true AND c.arquivado_em IS NULL
     ORDER BY c.name`);
  const { periodos, gozos } = await rhFeriasCarregar(vinculos);
  const gestores = [...new Set(vinculos.map(v => v.gestor_id).filter(Boolean))];
  const nomes = gestores.length ? await query('SELECT id, name FROM erp_colaboradores WHERE id = ANY($1::int[])', [gestores]) : [];
  const nomeGestor = Object.fromEntries(nomes.map(x => [x.id, x.name]));
  const verCusto = rhVeRemuneracao(req.user);
  const painel = feriasRegras.montarPainel({
    hoje, vinculos, periodos, gozos: rhFeriasSemRemuneracao(req.user, gozos), verCusto, nomeGestor });
  res.json({ ...painel, ver_custo: verCusto });
}));

// O histórico completo de uma pessoa — todos os vínculos dela, não só o atual,
// porque quem foi readmitido tem períodos de antes também.
app.get('/api/rh/colaboradores/:id/ferias', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const id = Number(req.params.id);
  const vinculos = await query(`${RH_FERIAS_VINC_SQL} WHERE v.colaborador_id=$1 ORDER BY v.admissao`, [id]);
  if (!vinculos.length) return res.json({ periodos: [] });
  const hoje = hojeISO(), verCusto = rhVeRemuneracao(req.user);
  const { periodos, gozos } = await rhFeriasCarregar(vinculos);
  const gozosPor = {};
  rhFeriasSemRemuneracao(req.user, gozos).forEach(g => { (gozosPor[g.periodo_id] ||= []).push(g); });
  const vinc = Object.fromEntries(vinculos.map(v => [v.id, v]));
  const out = periodos.slice().reverse().map(p => {
    const r = feriasRegras.resumoPeriodo(p, gozosPor[p.id] || [], hoje);
    r.gozos = r.gozos.map(g => ({
      ...g, estado: feriasRegras.estadoGozo(g, hoje), pagar_ate: feriasRegras.soma(g.inicio, -2),
      custo: verCusto ? feriasRegras.custoDoGozo(g, vinc[p.vinculo_id]) : null,
      alertas: feriasRegras.alertasDoGozo(g, p, hoje)
    }));
    return r;
  });
  res.json({ periodos: out, ver_custo: verCusto });
}));

app.put('/api/rh/ferias/periodos/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const atual = (await query('SELECT * FROM erp_rh_ferias_periodos WHERE id=$1', [id]))[0];
  if (!atual) return res.status(404).json({ error: 'Período não encontrado.' });
  const dias = req.body.dias_direito !== undefined ? Number(req.body.dias_direito) : atual.dias_direito;
  if (!Number.isFinite(dias) || dias < 0 || dias > 30) {
    return res.status(400).json({ error: 'Dias de direito deve estar entre 0 e 30.' });
  }
  // Reduzir o direito é sempre por um motivo legal (faltas do art. 130 CLT) —
  // sem a justificativa escrita, ninguém vai saber por quê daqui a um ano.
  if (dias !== atual.dias_direito && !sanitize(req.body.observacao)) {
    return res.status(400).json({ error: 'Para mudar os dias de direito, explique o motivo.' });
  }
  await query('UPDATE erp_rh_ferias_periodos SET dias_direito=$1, observacao=$2 WHERE id=$3',
    [dias, sanitize(req.body.observacao) || atual.observacao, id]);
  res.json({ ok: true });
}));

// Valida uma programação (avaliarProgramacao) com tudo que precisa vir do banco.
async function rhFeriasAvaliar(periodoId, { inicio, fim, abonoDias, comprovanteEm, ignorarIds }) {
  const periodo = (await query('SELECT * FROM erp_rh_ferias_periodos WHERE id=$1', [periodoId]))[0];
  if (!periodo) return { naoAchou: true };
  const vinculo = (await query('SELECT * FROM erp_rh_vinculos WHERE id=$1', [periodo.vinculo_id]))[0];
  const gozosVinculo = await query(
    `SELECT g.* FROM erp_rh_ferias_gozos g JOIN erp_rh_ferias_periodos p ON p.id = g.periodo_id WHERE p.vinculo_id = $1`, [periodo.vinculo_id]);
  const av = feriasRegras.avaliarProgramacao({ periodo, vinculo, inicio, fim, abonoDias, comprovanteEm, gozosVinculo, ignorarIds, hoje: hojeISO() });
  return { periodo, vinculo, av };
}

app.post('/api/rh/ferias/periodos/:id/gozos', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const periodoId = Number(req.params.id);
  if (!isDate(req.body.inicio) || !isDate(req.body.fim)) return res.status(400).json({ error: 'Informe início e fim.' });
  const abonoDias = Math.max(0, Math.floor(Number(req.body.abono_dias) || 0));
  const r = await rhFeriasAvaliar(periodoId, { inicio: req.body.inicio, fim: req.body.fim, abonoDias });
  if (r.naoAchou) return res.status(404).json({ error: 'Período não encontrado.' });
  if (r.av.erros.length) return res.status(409).json({ error: r.av.erros[0], erros: r.av.erros });
  const ins = await query(
    `INSERT INTO erp_rh_ferias_gozos (periodo_id, inicio, fim, dias, abono_dias, adiantamento_13, origem, observacao, registrado_por)
     VALUES ($1,$2,$3,$4,$5,$6,'manual',$7,$8) RETURNING id`,
    [periodoId, req.body.inicio, req.body.fim, r.av.dias, abonoDias, req.body.adiantamento_13 === true,
     sanitize(req.body.observacao) || null, req.user.id]);
  res.json({ ok: true, id: ins[0].id, dias: r.av.dias, avisos: r.av.avisos });
}));

// Pagamento, adiantamento do 13º, abono e observação de uma programação já gravada.
app.put('/api/rh/ferias/gozos/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const g = (await query('SELECT * FROM erp_rh_ferias_gozos WHERE id=$1', [id]))[0];
  if (!g) return res.status(404).json({ error: 'Registro não encontrado.' });
  if (g.cancelado_em) return res.status(409).json({ error: 'Esta programação foi cancelada: não dá para alterar.' });
  const b = req.body || {};
  const sets = [], vals = [];
  const poe = (col, v) => { vals.push(v); sets.push(`${col}=$${vals.length}`); };
  if (b.pago_em !== undefined) {
    if (b.pago_em && !isDate(b.pago_em)) return res.status(400).json({ error: 'Data de pagamento inválida.' });
    poe('pago_em', b.pago_em || null);
  }
  if (b.valor_pago !== undefined) {
    if (!rhVeRemuneracao(req.user)) return res.status(403).json({ error: 'Valores de remuneração só podem ser lançados por quem tem acesso a eles.' });
    const v = b.valor_pago === null || b.valor_pago === '' ? null : Number(b.valor_pago);
    if (v !== null && (!Number.isFinite(v) || v < 0)) return res.status(400).json({ error: 'Valor pago inválido.' });
    poe('valor_pago', v);
  }
  if (b.adiantamento_13 !== undefined) poe('adiantamento_13', b.adiantamento_13 === true);
  if (b.observacao !== undefined) poe('observacao', sanitize(b.observacao) || null);
  if (b.abono_dias !== undefined) {
    const abonoDias = Math.max(0, Math.floor(Number(b.abono_dias) || 0));
    const r = await rhFeriasAvaliar(g.periodo_id, { inicio: String(g.inicio).slice(0, 10), fim: String(g.fim).slice(0, 10), abonoDias, ignorarIds: [id] });
    if (r.av.erros.length) return res.status(409).json({ error: r.av.erros[0] });
    poe('abono_dias', abonoDias);
  }
  if (!sets.length) return res.json({ ok: true });
  vals.push(id);
  await query(`UPDATE erp_rh_ferias_gozos SET ${sets.join(', ')} WHERE id=$${vals.length}`, vals);
  res.json({ ok: true });
}));

// Cancelar NÃO apaga: a programação fica no histórico, marcada com o motivo.
app.post('/api/rh/ferias/gozos/:id/cancelar', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const motivo = sanitize(req.body.motivo);
  if (!motivo) return res.status(400).json({ error: 'Explique o motivo do cancelamento.' });
  const up = await query(
    `UPDATE erp_rh_ferias_gozos SET cancelado_em=now(), cancelado_por=$1, cancelado_motivo=$2
      WHERE id=$3 AND cancelado_em IS NULL RETURNING id`, [req.user.id, motivo, id]);
  if (!up.length) return res.status(404).json({ error: 'Programação não encontrada ou já cancelada.' });
  res.json({ ok: true });
}));

// Exclusão de verdade só para o que foi digitado à mão e nunca teve comprovante; o resto se cancela (fica o histórico).
app.delete('/api/rh/ferias/gozos/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const g = (await query('SELECT origem, comprovante_anexo_id FROM erp_rh_ferias_gozos WHERE id=$1', [Number(req.params.id)]))[0];
  if (!g) return res.status(404).json({ error: 'Registro não encontrado.' });
  if (g.origem === 'flash' || g.comprovante_anexo_id) return res.status(409).json({ error: 'Esta programação veio de um comprovante do Flash: use "Cancelar", que mantém o histórico.' });
  await query('DELETE FROM erp_rh_ferias_gozos WHERE id=$1', [Number(req.params.id)]);
  res.json({ ok: true });
}));

// ---- Comprovante do Flash ----
// O navegador lê o PDF (public/ferias-comprovante.js) e manda só os DADOS para conferir; nada é gravado nesta chamada.
async function rhFeriasConferirDados(dados, user) {
  const cpf = String((dados && dados.cpf) || '').replace(/\D/g, '');
  if (cpf.length !== 11) return { erros: ['CPF do comprovante não lido ou inválido.'], avisos: [], acao_sugerida: 'criar' };
  const vinculos = await query(`${RH_FERIAS_VINC_SQL}
     WHERE regexp_replace(COALESCE(c.cpf,''), '\\D', '', 'g') = $1 AND v.desligamento IS NULL AND c.ativo = true AND c.arquivado_em IS NULL
     ORDER BY v.admissao DESC`, [cpf]);
  if (!vinculos.length) return feriasRegras.conferirComprovante(dados, [], hojeISO());
  const { periodos, gozos } = await rhFeriasCarregar([vinculos[0]]);
  const r = feriasRegras.conferirComprovante(dados, [{ vinculo: vinculos[0], periodos, gozos }], hojeISO());
  if (!rhVeRemuneracao(user)) r.custo = null;
  return r;
}

app.post('/api/rh/ferias/comprovantes/conferir', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const lote = Array.isArray(req.body.itens) ? req.body.itens.slice(0, 60) : [];
  const out = [];
  for (const dados of lote) out.push(await rhFeriasConferirDados(dados, req.user));
  res.json({ itens: out });
}));

// Aplica UM comprovante já conferido: cria a programação, mantém a existente ou substitui (a antiga fica cancelada, ligada à nova).
app.post('/api/rh/ferias/comprovantes/aplicar', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const dados = req.body.dados || {};
  const acao = req.body.acao;
  if (!['criar', 'substituir', 'manter'].includes(acao)) return res.status(400).json({ error: 'Ação inválida.' });
  const conf = await rhFeriasConferirDados(dados, req.user);
  if (conf.erros.length) return res.status(409).json({ error: conf.erros[0], erros: conf.erros });
  if (acao === 'manter') return res.json({ ok: true, mantido: true });
  if (conf.acao_sugerida === 'ignorar') return res.json({ ok: true, ignorado: true, motivo: 'Este comprovante já foi importado.' });
  if (conf.acao_sugerida === 'decidir' && acao !== 'substituir') return res.status(409).json({ error: 'Já existe programação nesse período: escolha manter a atual ou substituir.' });
  if (acao === 'substituir' && !conf.existentes.length) return res.status(409).json({ error: 'Não há programação anterior para substituir.' });

  const abonoDias = req.body.abono_dias !== undefined ? Math.max(0, Math.floor(Number(req.body.abono_dias) || 0)) : conf.abono_dias_sugerido;
  const substituidos = acao === 'substituir' ? conf.existentes.map(e => e.id) : [];
  const r = await rhFeriasAvaliar(conf.periodo_id, { inicio: dados.inicio, fim: dados.fim, abonoDias, comprovanteEm: dados.geradoEm, ignorarIds: substituidos });
  if (r.av.erros.length) return res.status(409).json({ error: r.av.erros[0], erros: r.av.erros });

  // PDF do comprovante no dossiê (dado pessoal: o mesmo acesso restrito do dossiê). Opcional: sem arquivo, grava só a programação.
  let anexoId = null;
  if (req.body.arquivo_b64) {
    const buf = Buffer.from(String(req.body.arquivo_b64), 'base64');
    if (buf.length > MAX_ATTACH_BYTES) return res.status(413).json({ error: 'O PDF do comprovante passa de 3 MB.' });
    if (mimeDoConteudo(buf, 'application/pdf') !== 'application/pdf') return res.status(415).json({ error: 'O arquivo do comprovante não é um PDF válido.' });
    const nome = sanitize(req.body.arquivo_nome) || `Comprovante de férias ${dados.inicio}.pdf`;
    const ins = await query(
      `INSERT INTO erp_attachments (entity_type, entity_id, kind, file_name, mime_type, byte_size, data, uploaded_by, doc_tipo)
       VALUES ('rh_doc',$1,'outro',$2,'application/pdf',$3,$4,$5,'ferias_comprovante') RETURNING id`,
      [conf.colaborador.id, nome, buf.length, buf, req.user.id]);
    anexoId = ins[0].id;
  }
  const novo = await query(
    `INSERT INTO erp_rh_ferias_gozos (periodo_id, inicio, fim, dias, abono_dias, adiantamento_13, origem, comprovante_em, comprovante_anexo_id, observacao, registrado_por)
     VALUES ($1,$2,$3,$4,$5,$6,'flash',$7,$8,$9,$10) RETURNING id`,
    [conf.periodo_id, dados.inicio, dados.fim, r.av.dias, abonoDias, dados.adiantamento13 === true, dados.geradoEm || null, anexoId,
     sanitize(req.body.observacao) || null, req.user.id]);
  if (substituidos.length) {
    await query(
      `UPDATE erp_rh_ferias_gozos SET cancelado_em=now(), cancelado_por=$1, cancelado_motivo=$2, substituido_por=$3
        WHERE id = ANY($4::int[]) AND cancelado_em IS NULL`,
      [req.user.id, `Substituída por novo comprovante do Flash (emitido em ${rhDataBR(dados.geradoEm)})`, novo[0].id, substituidos]);
  }
  res.json({ ok: true, id: novo[0].id, substituidos, avisos: r.av.avisos });
}));

// ---- Benefícios ----
//
// Catálogo (o que a empresa oferece, com o custo) mais adesão (quem está
// inscrito). Substitui, para o que vier daqui pra frente, os três booleans
// fixos que o vínculo já tinha (totalpass, clube_saude, seguro_vida) — que
// continuam existindo e não são tocados por este bloco.
//
// `custo_empresa` é por PESSOA inscrita: o custo total do benefício é ele
// multiplicado por quantos estão ativos, não um valor fixo do catálogo.
// Dinheiro é dado sensível como salário — quem não vê remuneração não vê custo.
//
// `periodicidade`: "dia" é o mesmo padrão de vr_dia/home_office_dia no
// vínculo (valor por dia útil × 22) — não um cálculo novo, só a mesma conta
// aplicada aqui pra quem cadastra vale-refeição ou auxílio home office como
// item de catálogo em vez de campo fixo do vínculo. "ano" é o caso do seguro
// de vida: o valor cadastrado é o da APÓLICE anual, e vira mensal dividindo
// por 12 — sem isso o "custo total/mês" contaria o valor do ano inteiro
// como se fosse de um mês só.
const DIAS_UTEIS_MES = 22;
const RH_BENEF_FATOR_MENSAL = { dia: DIAS_UTEIS_MES, ano: 1 / 12, mensal: 1 };
// Quanto pagar de benefício por dia (vale-refeição e auxílio home office) no mês: dias úteis (sem feriados nacionais) × valor/dia de cada vínculo ativo,
// com o home office conforme o modelo de trabalho (home office = todos os dias; híbrido = os dias fixos marcados no vínculo). Só quem vê remuneração.
// Admissão, desligamento e férias no mês não alteram o valor: vêm como avisos. Registrada antes de /api/rh/beneficios para não haver ambiguidade de rota.
app.get('/api/rh/beneficios/mensal', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  if (!rhVeBeneficios(req.user)) return res.status(403).json({ error: 'Os valores de benefício exigem a permissão “RH · benefícios”.' });
  const mes = String(req.query.mes || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  const cal = beneficiosMensal.calendarioMes(mes);
  const catalogo = beneficiosMensal.valoresDoCatalogo(await query('SELECT id, nome, categoria, periodicidade, custo_empresa, ativo FROM erp_rh_beneficios'));
  const vinculos = await query(`
    SELECT v.*, c.name AS colaborador_nome
      FROM erp_rh_vinculos v JOIN erp_colaboradores c ON c.id = v.colaborador_id
     WHERE c.ativo = true AND c.arquivado_em IS NULL AND v.admissao <= $2::date AND (v.desligamento IS NULL OR v.desligamento >= $1::date)
       AND (COALESCE(v.vr_dia,0) > 0 OR COALESCE(v.home_office_dia,0) > 0 OR v.vt_opcao = 'sim' OR v.modelo_trabalho IN ('hibrido','home_office'))`, [cal.primeiro, cal.ultimo]);
  const gozos = vinculos.length ? await query(`
    SELECT p.vinculo_id, g.inicio, g.fim FROM erp_rh_ferias_gozos g JOIN erp_rh_ferias_periodos p ON p.id = g.periodo_id
     WHERE p.vinculo_id = ANY($1::int[]) AND g.cancelado_em IS NULL AND COALESCE(g.abono_pecuniario,false) = false AND g.inicio <= $3::date AND g.fim >= $2::date`,
    [vinculos.map(v => v.id), cal.primeiro, cal.ultimo]).catch(() => []) : [];
  const sobreRows = vinculos.length ? await query('SELECT vinculo_id, data FROM erp_rh_sobreaviso WHERE vinculo_id = ANY($1::int[]) AND data BETWEEN $2::date AND $3::date', [vinculos.map(v => v.id), cal.primeiro, cal.ultimo]) : [];
  const sobre = {};
  sobreRows.forEach(r => { (sobre[r.vinculo_id] ||= []).push(String(r.data).slice(0, 10)); });
  const ferias = {};
  gozos.forEach(g => { (ferias[g.vinculo_id] ||= []).push({ inicio: g.inicio, fim: g.fim }); });
  const calc = { catalogo, ...beneficiosMensal.calcularMes(mes, vinculos.map(v => beneficiosMensal.aplicarCatalogo({ ...v, admissao: String(v.admissao).slice(0, 10), desligamento: v.desligamento ? String(v.desligamento).slice(0, 10) : null }, catalogo)), ferias, sobre) };
  // O desconto de 6% do VT revela o salário (desconto ÷ 0,06): quem vê só benefícios não recebe o desconto nem o aviso de salário ausente.
  if (!rhVeRemuneracao(req.user)) {
    calc.totais.desconto_vt = null;
    calc.linhas = calc.linhas.map(l => ({ ...l, desconto_vt: null, memoria: l.memoria.replace(/, desconto do colaborador [^(]*\(até 6% do salário\)/, ''), avisos: l.avisos.filter(a => !/Sem salário base/.test(a)) }));
  }
  // CPF por linha só quando pedido (planilha do Flash) e só para quem tem a permissão de dados sensíveis: o CPF não trafega na tela comum.
  if (req.query.cpf === '1') {
    if (!rhVeSensivel(req.user)) return res.status(403).json({ error: 'O CPF dos colaboradores exige a permissão “RH · dados pessoais sensíveis”.' });
    const cp = calc.linhas.length ? await query('SELECT id, cpf FROM erp_colaboradores WHERE id = ANY($1::int[])', [calc.linhas.map(l => l.colaborador_id)]) : [];
    const mapa = new Map(cp.map(x => [x.id, x.cpf]));
    calc.linhas = calc.linhas.map(l => ({ ...l, cpf: mapa.get(l.colaborador_id) || null }));
  }
  res.json(calc);
}));

// Escala de sobreaviso do mês: matriz pessoa x dias não úteis (fim de semana e feriado). Dia marcado soma VR e home office no Pagamento do mês.
async function rhSobreavisoPessoas(mes) {
  const cal = beneficiosMensal.calendarioMes(mes);
  const vinculos = await query(`
    SELECT v.id, v.departamento, v.modelo_trabalho, c.name AS colaborador_nome
      FROM erp_rh_vinculos v JOIN erp_colaboradores c ON c.id = v.colaborador_id
     WHERE c.ativo = true AND c.arquivado_em IS NULL AND v.admissao <= $2::date AND (v.desligamento IS NULL OR v.desligamento >= $1::date)`, [cal.primeiro, cal.ultimo]);
  const marcados = vinculos.length ? await query('SELECT vinculo_id, data FROM erp_rh_sobreaviso WHERE vinculo_id = ANY($1::int[]) AND data BETWEEN $2::date AND $3::date', [vinculos.map(v => v.id), cal.primeiro, cal.ultimo]) : [];
  const por = {};
  marcados.forEach(r => { (por[r.vinculo_id] ||= []).push(String(r.data).slice(0, 10)); });
  const pessoas = vinculos.map(v => ({ vinculo_id: v.id, nome: v.colaborador_nome, departamento: v.departamento || '', modelo: v.modelo_trabalho || 'presencial',
    campo: v.modelo_trabalho === 'externo' || /campo/i.test(v.departamento || ''), dias: (por[v.id] || []).sort() })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { cal, pessoas };
}
app.get('/api/rh/sobreaviso', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  if (!rhVeBeneficios(req.user)) return res.status(403).json({ error: 'A escala de sobreaviso exige a permissão “RH · benefícios”.' });
  const mes = String(req.query.mes || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  const { cal, pessoas } = await rhSobreavisoPessoas(mes);
  res.json({ mes, dias_possiveis: cal.naoUteis, pessoas });
}));
// Grava a escala do mês das pessoas enviadas: { mes, escala: { [vinculo_id]: ['AAAA-MM-DD', ...] } }. Substitui o mês dessas pessoas; só aceita dias não úteis do mês.
app.put('/api/rh/sobreaviso', requireAuth, requireEdit('rh'), h(async (req, res) => {
  if (!rhVeBeneficios(req.user)) return res.status(403).json({ error: 'A escala de sobreaviso exige a permissão “RH · benefícios”.' });
  const mes = String((req.body || {}).mes || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  const escala = (req.body || {}).escala;
  if (!escala || typeof escala !== 'object') return res.status(400).json({ error: 'Escala inválida.' });
  const { cal, pessoas } = await rhSobreavisoPessoas(mes);
  const validos = new Set(pessoas.map(p => p.vinculo_id)), permitidos = new Set(cal.naoUteis.map(d => d.data));
  let salvos = 0, dias = 0;
  for (const [idTxt, lista] of Object.entries(escala)) {
    const id = Number(idTxt);
    if (!validos.has(id) || !Array.isArray(lista)) continue;
    const novos = [...new Set(lista.map(String))].filter(d => isDate(d) && permitidos.has(d));
    await query('DELETE FROM erp_rh_sobreaviso WHERE vinculo_id=$1 AND data BETWEEN $2::date AND $3::date', [id, cal.primeiro, cal.ultimo]);
    if (novos.length) await query('INSERT INTO erp_rh_sobreaviso (vinculo_id, data, criado_por) SELECT $1, unnest($2::date[]), $3', [id, novos, req.user.id]);
    salvos++; dias += novos.length;
  }
  res.json({ ok: true, pessoas: salvos, dias });
}));

// Valores por dia da aba Benefícios (vale-refeição e home office), para pré-preencher o vínculo conforme o modelo de trabalho. Só quem vê remuneração.
app.get('/api/rh/beneficios/valores-dia', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  if (!rhVeBeneficios(req.user)) return res.status(403).json({ error: 'Os valores de benefício exigem a permissão “RH · benefícios”.' });
  res.json(beneficiosMensal.valoresDoCatalogo(await query('SELECT id, nome, categoria, periodicidade, custo_empresa, ativo FROM erp_rh_beneficios')));
}));

app.get('/api/rh/beneficios', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const verCusto = rhVeBeneficios(req.user);
  const rows = await query(`
    SELECT b.*, (b.logo_data IS NOT NULL) AS tem_logo,
           (SELECT count(*)::int FROM erp_rh_beneficio_colab bc
             WHERE bc.beneficio_id=b.id AND bc.ate IS NULL) AS inscritos
      FROM erp_rh_beneficios b
     ORDER BY b.ativo DESC, b.nome`);
  res.json(rows.map(b => {
    const out = { ...b };
    delete out.logo_data; delete out.logo_mime;
    if (verCusto) {
      const fator = RH_BENEF_FATOR_MENSAL[b.periodicidade] ?? 1;
      out.custo_total_mensal = r2(Number(b.custo_empresa) * fator * b.inscritos);
    } else { delete out.custo_empresa; delete out.custo_colaborador; }
    return out;
  }));
}));

// Logo do fornecedor: mesmo padrão de erp_attachments (binário no Postgres,
// tipo conferido pela ASSINATURA do arquivo, não pelo MIME que o cliente
// informou — SVG fica de fora de propósito, executa script na origem do ERP).
const LOGO_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_LOGO_BYTES = 512 * 1024; // 512 KB — sobra pra um logo, e mantém a linha leve

app.post('/api/rh/beneficios/:id/logo', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const existe = await query('SELECT id FROM erp_rh_beneficios WHERE id=$1', [id]);
  if (!existe.length) return res.status(404).json({ error: 'Benefício não encontrado.' });

  const mimeInformado = (sanitize(req.body.mime_type) || '').toLowerCase();
  if (!LOGO_MIMES.includes(mimeInformado)) {
    return res.status(415).json({ error: 'Formato não permitido. Envie uma imagem JPG, PNG ou WEBP.' });
  }
  const b64 = String(req.body.data || '');
  if (!b64) return res.status(400).json({ error: 'Imagem vazia.' });
  let buf;
  try { buf = Buffer.from(b64, 'base64'); } catch { return res.status(400).json({ error: 'Imagem inválida.' }); }
  if (!buf.length) return res.status(400).json({ error: 'Imagem vazia.' });
  if (buf.length > MAX_LOGO_BYTES) return res.status(413).json({ error: 'Imagem acima do limite de 512 KB.' });

  const mime = mimeDoConteudo(buf, mimeInformado);
  if (!mime || !LOGO_MIMES.includes(mime)) {
    return res.status(415).json({ error: 'O conteúdo do arquivo não corresponde a uma imagem JPG, PNG ou WEBP.' });
  }
  await query('UPDATE erp_rh_beneficios SET logo_mime=$1, logo_data=$2 WHERE id=$3', [mime, buf, id]);
  res.json({ ok: true });
}));

app.get('/api/rh/beneficios/:id/logo', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const rows = await query('SELECT logo_mime, logo_data FROM erp_rh_beneficios WHERE id=$1', [Number(req.params.id)]);
  const b = rows[0];
  if (!b || !b.logo_data) return res.status(404).end();
  res.set('Content-Type', b.logo_mime || 'application/octet-stream');
  res.set('Cache-Control', 'private, max-age=3600');
  res.send(b.logo_data);
}));

app.delete('/api/rh/beneficios/:id/logo', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const r = await query('UPDATE erp_rh_beneficios SET logo_mime=NULL, logo_data=NULL WHERE id=$1 RETURNING id', [Number(req.params.id)]);
  if (!r.length) return res.status(404).json({ error: 'Benefício não encontrado.' });
  res.json({ ok: true });
}));

app.post('/api/rh/beneficios', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const nome = sanitize(req.body.nome);
  if (!nome) return res.status(400).json({ error: 'Informe o nome do benefício.' });
  const custoEmpresa = Number(req.body.custo_empresa) || 0;
  const custoColab = Number(req.body.custo_colaborador) || 0;
  if (custoEmpresa < 0 || custoColab < 0) return res.status(400).json({ error: 'Custo não pode ser negativo.' });
  const ins = await query(
    `INSERT INTO erp_rh_beneficios (nome, categoria, fornecedor, custo_empresa, custo_colaborador, periodicidade, observacao, criado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [nome, sanitize(req.body.categoria) || null, sanitize(req.body.fornecedor) || null,
     custoEmpresa, custoColab, sanitize(req.body.periodicidade) || 'mensal',
     sanitize(req.body.observacao) || null, req.user.id]);
  res.json({ ok: true, id: ins[0].id });
}));

app.put('/api/rh/beneficios/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const atual = (await query('SELECT * FROM erp_rh_beneficios WHERE id=$1', [id]))[0];
  if (!atual) return res.status(404).json({ error: 'Benefício não encontrado.' });
  const nome = req.body.nome !== undefined ? sanitize(req.body.nome) : atual.nome;
  if (!nome) return res.status(400).json({ error: 'Informe o nome do benefício.' });
  const custoEmpresa = req.body.custo_empresa !== undefined ? Number(req.body.custo_empresa) : atual.custo_empresa;
  const custoColab = req.body.custo_colaborador !== undefined ? Number(req.body.custo_colaborador) : atual.custo_colaborador;
  if (custoEmpresa < 0 || custoColab < 0) return res.status(400).json({ error: 'Custo não pode ser negativo.' });
  const ativo = req.body.ativo !== undefined ? req.body.ativo === true : atual.ativo;

  await query(
    `UPDATE erp_rh_beneficios SET nome=$1, categoria=$2, fornecedor=$3, custo_empresa=$4,
        custo_colaborador=$5, periodicidade=$6, ativo=$7, observacao=$8 WHERE id=$9`,
    [nome, req.body.categoria !== undefined ? sanitize(req.body.categoria) : atual.categoria,
     req.body.fornecedor !== undefined ? sanitize(req.body.fornecedor) : atual.fornecedor,
     custoEmpresa, custoColab,
     req.body.periodicidade !== undefined ? sanitize(req.body.periodicidade) || 'mensal' : atual.periodicidade,
     ativo, req.body.observacao !== undefined ? sanitize(req.body.observacao) : atual.observacao, id]);

  // Desativar é a empresa dizendo "paramos de oferecer isto": quem estava
  // inscrito sai, com a data de hoje — senão o benefício desativado
  // continuaria contando no custo de pessoal para sempre.
  let encerrados = 0;
  if (atual.ativo && !ativo) {
    const r = await query(
      `UPDATE erp_rh_beneficio_colab SET ate=CURRENT_DATE WHERE beneficio_id=$1 AND ate IS NULL RETURNING id`, [id]);
    encerrados = r.length;
  }
  res.json({ ok: true, adesoes_encerradas: encerrados });
}));

app.delete('/api/rh/beneficios/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const usado = await query('SELECT 1 FROM erp_rh_beneficio_colab WHERE beneficio_id=$1 LIMIT 1', [id]);
  if (usado.length) {
    return res.status(409).json({ error: 'Este benefício já teve gente inscrita — desative-o em vez de excluir, para preservar o histórico.' });
  }
  const del = await query('DELETE FROM erp_rh_beneficios WHERE id=$1 RETURNING id', [id]);
  if (!del.length) return res.status(404).json({ error: 'Benefício não encontrado.' });
  res.json({ ok: true });
}));

app.get('/api/rh/beneficios/:id/colaboradores', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query(`
    SELECT bc.id, bc.colaborador_id, c.name AS colaborador_nome, bc.desde, bc.ate,
           bc.valor_colaborador, bc.observacao, bc.pendente
      FROM erp_rh_beneficio_colab bc
      JOIN erp_colaboradores c ON c.id = bc.colaborador_id
     WHERE bc.beneficio_id=$1
     ORDER BY (bc.ate IS NULL) DESC, bc.desde DESC`, [id]);
  res.json(rhVeRemuneracao(req.user) ? rows : rows.map(r => { const { valor_colaborador, ...o } = r; return o; }));
}));

// A data de início da adesão é atrelada à ENTRADA da pessoa na empresa —
// inscrever alguém desde antes da admissão não faz sentido, e o padrão (sem
// `desde` informado) é a própria admissão, não hoje: a pessoa pode estar
// sendo inscrita num benefício que já tinha desde que ela chegou, só o
// cadastro no ERP é que está sendo feito agora.
async function rhVinculoAbertoDe(colabId) {
  const r = await query('SELECT admissao FROM erp_rh_vinculos WHERE colaborador_id=$1 AND desligamento IS NULL', [colabId]);
  return r[0] ? String(r[0].admissao).slice(0, 10) : null;
}

app.post('/api/rh/beneficios/:id/colaboradores', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const beneficioId = Number(req.params.id);
  const beneficio = (await query('SELECT * FROM erp_rh_beneficios WHERE id=$1', [beneficioId]))[0];
  if (!beneficio) return res.status(404).json({ error: 'Benefício não encontrado.' });
  if (!beneficio.ativo) return res.status(400).json({ error: 'Este benefício está desativado — reative-o antes de inscrever alguém.' });
  const colabId = Number(req.body.colaborador_id);
  if (!colabId) return res.status(400).json({ error: 'Informe o colaborador.' });
  const colab = (await query('SELECT id, name FROM erp_colaboradores WHERE id=$1', [colabId]))[0];
  if (!colab) return res.status(404).json({ error: 'Colaborador não encontrado.' });

  const ativa = await query(
    'SELECT id FROM erp_rh_beneficio_colab WHERE beneficio_id=$1 AND colaborador_id=$2 AND ate IS NULL',
    [beneficioId, colabId]);
  if (ativa.length) return res.status(409).json({ error: `${colab.name} já está inscrito(a) neste benefício.` });

  const admissao = await rhVinculoAbertoDe(colabId);
  const desde = isDate(req.body.desde) ? req.body.desde : (admissao || hojeISO());
  if (admissao && desde < admissao) {
    return res.status(400).json({ error: `A adesão não pode começar antes da admissão (${admissao}).` });
  }
  const ins = await query(
    `INSERT INTO erp_rh_beneficio_colab (beneficio_id, colaborador_id, desde, valor_colaborador, observacao, pendente, registrado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [beneficioId, colabId, desde,
     req.body.valor_colaborador !== undefined && req.body.valor_colaborador !== '' ? Number(req.body.valor_colaborador) : null,
     sanitize(req.body.observacao) || null, req.body.pendente !== false, req.user.id]);
  res.json({ ok: true, id: ins[0].id });
}));

// Inscrever vários de uma vez — pedido explícito pra não ter que abrir o
// formulário pessoa por pessoa. Cada um usa a PRÓPRIA admissão como início
// (não é uma data compartilhada do lote); quem já está inscrito é ignorado em
// silêncio (a tela já os mostra desabilitados, então chegar aqui é só reenvio
// de um clique duplo, não um erro do usuário).
app.post('/api/rh/beneficios/:id/colaboradores/bulk', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const beneficioId = Number(req.params.id);
  const beneficio = (await query('SELECT * FROM erp_rh_beneficios WHERE id=$1', [beneficioId]))[0];
  if (!beneficio) return res.status(404).json({ error: 'Benefício não encontrado.' });
  if (!beneficio.ativo) return res.status(400).json({ error: 'Este benefício está desativado — reative-o antes de inscrever alguém.' });
  const ids = Array.isArray(req.body.colaborador_ids) ? [...new Set(req.body.colaborador_ids.map(Number).filter(Boolean))] : [];
  if (!ids.length) return res.status(400).json({ error: 'Selecione ao menos um colaborador.' });

  const valor = req.body.valor_colaborador !== undefined && req.body.valor_colaborador !== '' ? Number(req.body.valor_colaborador) : null;
  const observacao = sanitize(req.body.observacao) || null;
  const pendente = req.body.pendente !== false;

  const inscritos = [], jaInscritos = [];
  for (const colabId of ids) {
    const ativa = await query(
      'SELECT id FROM erp_rh_beneficio_colab WHERE beneficio_id=$1 AND colaborador_id=$2 AND ate IS NULL',
      [beneficioId, colabId]);
    if (ativa.length) { jaInscritos.push(colabId); continue; }
    const admissao = await rhVinculoAbertoDe(colabId);
    const ins = await query(
      `INSERT INTO erp_rh_beneficio_colab (beneficio_id, colaborador_id, desde, valor_colaborador, observacao, pendente, registrado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [beneficioId, colabId, admissao || hojeISO(), valor, observacao, pendente, req.user.id]);
    inscritos.push({ colaborador_id: colabId, id: ins[0].id });
  }
  res.json({ ok: true, inscritos: inscritos.length, ja_inscritos: jaInscritos.length });
}));

app.put('/api/rh/beneficio_colab/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const atual = (await query('SELECT * FROM erp_rh_beneficio_colab WHERE id=$1', [id]))[0];
  if (!atual) return res.status(404).json({ error: 'Inscrição não encontrada.' });

  const desde = req.body.desde !== undefined ? (isDate(req.body.desde) ? req.body.desde : null) : String(atual.desde).slice(0, 10);
  if (!desde) return res.status(400).json({ error: 'Informe a data de início.' });
  const admissao = await rhVinculoAbertoDe(atual.colaborador_id);
  if (admissao && desde < admissao) {
    return res.status(400).json({ error: `O início não pode ser antes da admissão (${admissao}).` });
  }
  // ate: string vazia LIMPA (volta a ficar em vigor); undefined mantém; data válida define.
  const ate = req.body.ate === '' || req.body.ate === null ? null
    : req.body.ate !== undefined ? (isDate(req.body.ate) ? req.body.ate : atual.ate) : atual.ate;
  if (ate && ate < desde) return res.status(400).json({ error: 'O fim não pode ser antes do início.' });

  try {
    await query(
      `UPDATE erp_rh_beneficio_colab SET desde=$1, ate=$2, valor_colaborador=$3, observacao=$4, pendente=$5 WHERE id=$6`,
      [desde, ate,
       req.body.valor_colaborador !== undefined ? (req.body.valor_colaborador === '' ? null : Number(req.body.valor_colaborador)) : atual.valor_colaborador,
       req.body.observacao !== undefined ? sanitize(req.body.observacao) || null : atual.observacao,
       req.body.pendente !== undefined ? req.body.pendente === true : atual.pendente, id]);
  } catch (e) {
    // Reabrir (ate=null) enquanto já existe outra adesão em vigor da mesma
    // pessoa no mesmo benefício esbarra no índice único — é exatamente o que
    // ele existe para evitar, então vira mensagem clara, não erro 500.
    if (String(e.message).includes('erp_rh_beneficio_colab_ativa_ux')) {
      return res.status(409).json({ error: 'Já existe uma adesão em vigor desta pessoa neste benefício — encerre a outra antes.' });
    }
    throw e;
  }
  res.json({ ok: true });
}));

app.post('/api/rh/beneficio_colab/:id/encerrar', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const atual = (await query('SELECT * FROM erp_rh_beneficio_colab WHERE id=$1', [id]))[0];
  if (!atual) return res.status(404).json({ error: 'Inscrição não encontrada.' });
  if (atual.ate) return res.status(409).json({ error: 'Esta inscrição já foi encerrada.' });
  const ate = isDate(req.body.ate) ? req.body.ate : hojeISO();
  if (ate < String(atual.desde).slice(0, 10)) return res.status(400).json({ error: 'O fim não pode ser antes do início.' });
  await query('UPDATE erp_rh_beneficio_colab SET ate=$1 WHERE id=$2', [ate, id]);
  res.json({ ok: true });
}));

// Para a ficha (e uma futura aba de benefícios nela): tudo que a pessoa já
// teve, inscrição atual e histórico juntos.
app.get('/api/rh/colaboradores/:id/beneficios', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query(`
    SELECT bc.id, bc.beneficio_id, b.nome, b.categoria, bc.desde, bc.ate, bc.valor_colaborador
      FROM erp_rh_beneficio_colab bc
      JOIN erp_rh_beneficios b ON b.id = bc.beneficio_id
     WHERE bc.colaborador_id=$1
     ORDER BY (bc.ate IS NULL) DESC, bc.desde DESC`, [id]);
  res.json(rhVeRemuneracao(req.user) ? rows : rows.map(r => { const { valor_colaborador, ...o } = r; return o; }));
}));

// ---- Dependentes ----
app.post('/api/rh/colaboradores/:id/dependentes', requireAuth, requireEdit('rh'), h(async (req, res) => {
  if (!rhVeSensivel(req.user)) return res.status(403).json({ error: 'Dependentes são dado pessoal sensível.' });
  const id = Number(req.params.id);
  const nome = sanitize(req.body.nome);
  if (!nome) return res.status(400).json({ error: 'Nome do dependente é obrigatório.' });
  // O CPF do dependente e' um CPF como qualquer outro: mesma validacao e mesmo
  // formato do titular. Entrava cru, e a tela mostrava onze digitos colados.
  let cpfDep = sanitize(req.body.cpf) || null;
  if (cpfDep) {
    if (!rhCPFValido(cpfDep)) return res.status(400).json({ error: 'CPF do dependente inválido — confira os dígitos.' });
    cpfDep = rhFormatarCPF(cpfDep);
  }
  const ins = await query(
    `INSERT INTO erp_rh_dependentes (colaborador_id, nome, cpf, parentesco, data_nascimento, sexo, irrf, salario_familia)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [id, nome, cpfDep, sanitize(req.body.parentesco) || null,
     isDate(req.body.data_nascimento) ? req.body.data_nascimento : null,
     sanitize(req.body.sexo) || null, req.body.irrf === true, req.body.salario_familia === true]);
  res.json({ ok: true, id: ins[0].id });
}));

// Editar em vez de apagar e recadastrar: um dependente errado costuma ser um
// dígito de CPF ou uma data, e apagar leva junto o `created_at` — o registro de
// desde quando aquele dependente abate imposto. As mesmas regras do cadastro,
// porque um CPF continua sendo um CPF depois de corrigido.
app.put('/api/rh/dependentes/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  if (!rhVeSensivel(req.user)) return res.status(403).json({ error: 'Dependentes são dado pessoal sensível.' });
  const nome = sanitize(req.body.nome);
  if (!nome) return res.status(400).json({ error: 'Nome do dependente é obrigatório.' });
  let cpfDep = sanitize(req.body.cpf) || null;
  if (cpfDep) {
    if (!rhCPFValido(cpfDep)) return res.status(400).json({ error: 'CPF do dependente inválido — confira os dígitos.' });
    cpfDep = rhFormatarCPF(cpfDep);
  }
  const upd = await query(
    `UPDATE erp_rh_dependentes SET nome=$2, cpf=$3, parentesco=$4, data_nascimento=$5, sexo=$6,
        irrf=$7, salario_familia=$8 WHERE id=$1 RETURNING id`,
    [Number(req.params.id), nome, cpfDep, sanitize(req.body.parentesco) || null,
     isDate(req.body.data_nascimento) ? req.body.data_nascimento : null,
     sanitize(req.body.sexo) || null, req.body.irrf === true, req.body.salario_familia === true]);
  if (!upd.length) return res.status(404).json({ error: 'Dependente não encontrado.' });
  res.json({ ok: true });
}));

app.delete('/api/rh/dependentes/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  if (!rhVeSensivel(req.user)) return res.status(403).json({ error: 'Dependentes são dado pessoal sensível.' });
  await query('DELETE FROM erp_rh_dependentes WHERE id=$1', [Number(req.params.id)]);
  res.json({ ok: true });
}));

// ============================================================
// RH — processo de admissão (Kanban), minutas e emissão de contrato
// Migração: 2026-09-08-rh-fase2-admissao.sql
// ============================================================
const { zipLer, zipEscrever, acharSlots, mesclar, reaisEmTexto, inteiroEmTexto, brl: docxBrl, docxParagrafos, padronizarTitulos, buscarTrecho, marcarTrecho } = require('../src/docx-merge');

// As seis etapas, na ordem que a empresa segue. `exige` é o que precisa estar
// resolvido para SAIR da etapa — é isso que impede o processo de avançar com
// buraco atrás.
const RH_ETAPAS = [
  // Triagem e entrevista vêm antes da oferta porque o processo começa antes
  // dela — e sem essas duas etapas quem foi entrevistado e não foi escolhido
  // não deixava rastro nenhum. Elas cobram CONTATO, não documento: guardar CPF
  // e comprovante de quem talvez não seja contratado é exatamente o que o
  // sistema evita na exclusão de candidato.
  { cod: 'triagem',           nome: 'Triagem' },
  // Prova técnica e psicotécnico, com resultado e laudo por tipo — fica
  // registrado no processo (não no colaborador), então sobrevive mesmo se o
  // candidato não for contratado.
  { cod: 'avaliacoes',        nome: 'Avaliações' },
  { cod: 'entrevista',        nome: 'Entrevista' },
  { cod: 'carta_oferta',      nome: 'Carta Oferta' },
  { cod: 'documentacao',      nome: 'Documentação' },
  { cod: 'exame_admissional', nome: 'Exame admissional' },
  { cod: 'contrato',          nome: 'Contrato' },
  { cod: 'contas_acessos',    nome: 'Contas e Acessos' },
  { cod: 'onboarding',        nome: 'Onboarding' }
];
const RH_ETAPA_COD = RH_ETAPAS.map(e => e.cod);
const rhEtapaIdx = c => RH_ETAPA_COD.indexOf(c);

// O mapa da minuta ativa para a combinação regime × modelo — só o `slots`
// gravado, sem o binário. É o que diz quais campos o contrato daquela pessoa
// vai pedir, e por isso é o que a etapa Documentação precisa cobrar.
async function rhMapaPara(regime, modelo) {
  const m = (await query(
    `SELECT id, nome, slots FROM erp_rh_minutas
      WHERE ativa=true AND regime=$1 AND modelo_trabalho=$2 LIMIT 1`,
    [regime || 'regular', modelo || 'presencial']))[0];
  return m && Array.isArray(m.slots) && m.slots.length ? m.slots : null;
}

// Quando não há minuta cadastrada ainda, o que se cobra é o núcleo que TODA
// minuta da empresa pede — melhor cobrar isso do que deixar a etapa passar em
// branco e descobrir na emissão.
const RH_NUCLEO_CONTRATO = ['cpf', 'rg', 'estado_civil', 'endereco_completo', 'ctps_numero',
  'ctps_serie', 'cargo_maiusculo', 'salario', 'experiencia_fim'];

// Campos do contrato ainda em branco. Ignora o que não vem da ficha nem do
// processo: assinatura (preenchida na emissão), textos fixos da minuta e a razão
// social da empresa.
function rhDadosContratoFaltando(adm, colab, mapa) {
  const efetivo = mapa || RH_NUCLEO_CONTRATO.map((cod, i) => ({ n: i + 1, texto: cod, campo: cod }));
  const ass = { municipio: 'x', uf: 'XX', data: '2000-01-01', ano: 2000, mes: 1, dia: 1 };
  const { valores } = rhResolverMapa(efetivo, colab, adm, ass);
  const vistos = new Set();
  return valores
    .filter(v => v.valor === '' && v.campo && !/^assinatura_/.test(v.campo)
      && !['fixo', 'ignorar', 'empresa'].includes(v.campo))
    .map(v => v.rotulo || v.campo)
    .filter(r => !vistos.has(r) && vistos.add(r));
}

// O que falta para sair da etapa atual. Devolve lista vazia quando está liberado.
function rhPendencias(adm, colab, checklist, mapa) {
  switch (adm.etapa) {
    // Sem contato não há como chamar ninguém para entrevista — é a única coisa
    // que a triagem realmente precisa ter.
    case 'triagem':
      // A mensagem diz onde resolver, e o lugar tem de EXISTIR: mandava ir "na
      // aba Contato", que fica na ficha do colaborador — e candidato não
      // aparece em Colaboradores. Era uma exigência impossível de cumprir pela
      // tela. Agora os campos estão no próprio card, e a frase aponta para lá.
      return colab && (colab.celular || colab.email_pessoal || colab.email_corporativo)
        ? [] : ['Informe o celular ou o e-mail do candidato no quadro “Contato do candidato”, aqui mesmo.'];
    // Avaliações fica só para REGISTRO — técnica e psicotécnico nem sempre se
    // aplicam à vaga, então não trava quem não tem o que preencher aqui.
    case 'avaliacoes':
      return [];
    // A data da entrevista é o que transforma "vamos entrevistar" em registro.
    // Sem ela, o card avança e ninguém sabe se a conversa aconteceu.
    case 'entrevista':
      return adm.entrevista_em ? [] : ['Registre a data da entrevista.'];
    case 'carta_oferta':
      return adm.oferta_aceita_em ? [] : ['A carta oferta ainda não foi registrada como aceita.'];
    case 'documentacao': {
      // A Documentação é onde tudo o que o contrato vai pedir precisa estar
      // pronto: os documentos anexados E os dados da ficha preenchidos. Sair
      // daqui com CPF em branco só adiaria o erro para a emissão.
      const p = [];
      const faltam = (checklist || []).filter(x => !x.ok && !x.brando).map(x => x.nome);
      if (faltam.length) p.push('Documentos obrigatórios pendentes: ' + faltam.join(', '));
      const dados = rhDadosContratoFaltando(adm, colab, mapa);
      if (dados.length) p.push('Dados do contrato em branco: ' + dados.join(', '));
      return p;
    }
    case 'exame_admissional': {
      const p = [];
      if (!adm.exame_realizado_em) p.push('O exame admissional ainda não foi realizado.');
      if (adm.exame_resultado === 'inapto') p.push('O resultado do exame é INAPTO — o processo não pode avançar.');
      if (adm.exame_realizado_em && !adm.exame_resultado) p.push('Falta registrar o resultado do exame.');
      return p;
    }
    case 'contrato': {
      const p = [];
      if (!adm.contrato_emitido_em) p.push('O contrato ainda não foi emitido.');
      if (!adm.contrato_assinado_em) p.push('O contrato ainda não foi registrado como assinado.');
      if (!adm.admissao_prevista) p.push('Falta a data de admissão — é ela que abre o vínculo.');
      if (!adm.gestor_efetivo) p.push('Defina a quem o colaborador reporta (campo “A quem reporta”, em Dados do processo) — é o que o coloca no organograma.');
      return p;
    }
    case 'contas_acessos':
      return adm.acessos_concluidos_em ? [] : ['As contas e acessos ainda não foram concluídos.'];
    case 'onboarding':
      return adm.onboarding_concluido_em ? [] : ['O onboarding ainda não foi concluído.'];
    default:
      return [];
  }
}

const RH_ADM_CAMPOS = ['cargo_pretendido', 'nivel_pretendido', 'departamento', 'centro_custo',
  'dias_presenciais', 'dias_home_office', 'vr_dia', 'home_office_dia',
  'regime', 'modelo_trabalho', 'salario_previsto', 'admissao_prevista', 'gestor_id', 'responsavel_id',
  'vaga_id', 'avaliacao_tecnica_em', 'avaliacao_tecnica_resultado', 'psicotecnico_em', 'psicotecnico_resultado',
  'entrevista_em', 'entrevista_notas',
  'oferta_enviada_em', 'oferta_aceita_em', 'exame_agendado_para', 'exame_realizado_em', 'exame_resultado',
  'contrato_emitido_em', 'contrato_assinado_em', 'acessos_solicitados_em', 'acessos_concluidos_em',
  'onboarding_iniciado_em', 'onboarding_concluido_em', 'observacao'];
const RH_ADM_DATA = ['admissao_prevista', 'avaliacao_tecnica_em', 'psicotecnico_em',
  'entrevista_em', 'oferta_enviada_em', 'oferta_aceita_em', 'exame_agendado_para',
  'exame_realizado_em', 'contrato_emitido_em', 'contrato_assinado_em', 'acessos_solicitados_em',
  'acessos_concluidos_em', 'onboarding_iniciado_em', 'onboarding_concluido_em'];
const RH_ADM_NUM = ['salario_previsto', 'gestor_id', 'responsavel_id', 'vaga_id',
  'dias_presenciais', 'dias_home_office', 'vr_dia', 'home_office_dia'];

// Carrega a admissão com o colaborador e o checklist já resolvidos — as três
// coisas que qualquer decisão sobre o card precisa.
// Gestor "efetivo" do processo: o escolhido no card; se ainda não foi, o da vaga vinculada (é de onde ele vinha — a vaga tem "A quem reporta", o card não tinha).
async function rhGestorEfetivo(adm) {
  if (adm.gestor_id) return adm.gestor_id;
  if (!adm.vaga_id) return null;
  const v = await query('SELECT gestor_id FROM erp_rh_vagas WHERE id=$1', [adm.vaga_id]);
  return v.length ? v[0].gestor_id : null;
}
// Põe a pessoa no organograma: grava o gestor efetivo no processo (se vazio) e no vínculo aberto (se o vínculo ainda não tem gestor).
async function rhPosicionarNoOrganograma(adm) {
  const g = await rhGestorEfetivo(adm);
  if (!g || await rhValidarGestor(adm.colaborador_id, g)) return null;
  if (!adm.gestor_id) await query('UPDATE erp_rh_admissoes SET gestor_id=$1 WHERE id=$2', [g, adm.id]);
  await query('UPDATE erp_rh_vinculos SET gestor_id=$1 WHERE colaborador_id=$2 AND desligamento IS NULL AND gestor_id IS NULL', [g, adm.colaborador_id]);
  return g;
}

async function rhCarregarAdmissao(id) {
  const r = await query('SELECT * FROM erp_rh_admissoes WHERE id=$1', [Number(id)]);
  if (!r.length) return null;
  const adm = r[0];
  adm.gestor_efetivo = await rhGestorEfetivo(adm);
  const c = await query('SELECT * FROM erp_colaboradores WHERE id=$1', [adm.colaborador_id]);
  const colab = c[0] || {};
  const anexos = await query(
    `SELECT doc_tipo FROM erp_attachments WHERE entity_type='rh_doc' AND entity_id=$1`, [adm.colaborador_id]);
  const mapa = await rhMapaPara(adm.regime, adm.modelo_trabalho);
  return { adm, colab, checklist: rhChecklist(colab, anexos, { semPosAdmissao: true }), mapa };
}

// ---- Criar colaborador a PARTIR DO RH ----
// RH é o cadastro-mãe. Viáticos passa a consumir o que é registrado aqui, em
// vez de ser a porta de entrada da pessoa.
app.post('/api/rh/colaboradores', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const nome = sanitize(req.body.name);
  if (!nome) return res.status(400).json({ error: 'Nome é obrigatório.' });
  let cpf = sanitize(req.body.cpf) || null;
  if (cpf) {
    if (!rhCPFValido(cpf)) return res.status(400).json({ error: 'CPF inválido — confira os dígitos.' });
    cpf = rhFormatarCPF(cpf);
    const dup = await query(
      "SELECT id, name FROM erp_colaboradores WHERE regexp_replace(COALESCE(cpf,''),'\D','','g')=$1",
      [rhDigitos(cpf)]);
    if (dup.length) return res.status(409).json({ error: `Este CPF já está em ${dup[0].name} (ID ${dup[0].id}).` });
  }
  // Quem entra pelo Quadro de admissão é CANDIDATO, não colaborador: nasce com
  // ativo=false e só vira ativo quando o contrato é assinado (ao sair da etapa
  // "contrato"). É o mesmo flag que Viáticos, o autosserviço e Suprimentos já
  // usam para filtrar — então o candidato fica fora dessas telas sem que
  // nenhuma delas precise saber o que é uma admissão.
  const abrirAdmissao = req.body.abrir_admissao !== false;
  // O e-mail do candidato é o PESSOAL: o corporativo só existe depois da
  // contratação, e era o que a tela pedia — por isso o contato chegava vazio e a
  // triagem travava logo depois. O cadastro direto de quem já é funcionário
  // continua gravando o corporativo.
  const ins = await query(
    `INSERT INTO erp_colaboradores (name, cargo, tier, ativo, sexo, cpf, email_corporativo, email_pessoal, celular)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [nome, sanitize(req.body.cargo) || null, ['A', 'B'].includes(req.body.tier) ? req.body.tier : 'B',
     !abrirAdmissao,
     ['M', 'F', 'O'].includes(req.body.sexo) ? req.body.sexo : null, cpf,
     sanitize(req.body.email_corporativo) || null, sanitize(req.body.email_pessoal) || null,
     rhFormatarTelefone(sanitize(req.body.celular)) || null]);
  const colabId = ins[0].id;

  // Abrir o processo de admissão junto é o caminho normal: quem cadastra uma
  // pessoa nova está admitindo alguém. Sem admissão, entra direto como
  // colaborador ativo — é o caso de quem já é funcionário e está sendo
  // cadastrado depois do fato.
  let admissaoId = null;
  if (abrirAdmissao) {
    const a = await query(
      // `vaga_id` amarra o candidato à posição que o originou. É nulo quando
      // alguém é cadastrado direto, sem vaga aberta — acontece, e forçar uma
      // vaga fantasma só para ter o campo preenchido seria pior.
      `INSERT INTO erp_rh_admissoes (colaborador_id, cargo_pretendido, nivel_pretendido, departamento,
         regime, modelo_trabalho, salario_previsto, vr_dia, dias_presenciais, dias_home_office, home_office_dia,
         admissao_prevista, vaga_id, responsavel_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14) RETURNING id`,
      [colabId, sanitize(req.body.cargo) || null, sanitize(req.body.nivel) || null,
       sanitize(req.body.departamento) || null, sanitize(req.body.regime) || 'regular',
       sanitize(req.body.modelo_trabalho) || 'presencial',
       req.body.salario_previsto ? Number(req.body.salario_previsto) : null,
       req.body.vr_dia ? Number(req.body.vr_dia) : null,
       Number.isFinite(Number(req.body.dias_presenciais)) && req.body.dias_presenciais !== '' ? Number(req.body.dias_presenciais) : null,
       Number.isFinite(Number(req.body.dias_home_office)) && req.body.dias_home_office !== '' ? Number(req.body.dias_home_office) : null,
       req.body.home_office_dia ? Number(req.body.home_office_dia) : null,
       isDate(req.body.admissao_prevista) ? req.body.admissao_prevista : null,
       Number(req.body.vaga_id) > 0 ? Number(req.body.vaga_id) : null, req.user.id]);
    admissaoId = a[0].id;
    // A primeira etapa sai de RH_ETAPAS, não escrita à mão: o card e o histórico
    // têm de nascer na MESMA etapa, e o dia em que a primeira mudar — como
    // acabou de acontecer, de carta_oferta para triagem — os dois mudam juntos.
    await query('UPDATE erp_rh_admissoes SET etapa=$1 WHERE id=$2', [RH_ETAPAS[0].cod, admissaoId]);
    await query('INSERT INTO erp_rh_admissao_hist (admissao_id, de_etapa, para_etapa, movido_por) VALUES ($1,NULL,$2,$3)',
      [admissaoId, RH_ETAPAS[0].cod, req.user.id]);
  }
  // Quem entra JÁ como funcionário entra na folha agora. Candidato não ganha
  // fornecedor: pode não ser contratado, e fornecedor de quem nunca trabalhou
  // é lixo em Contas a Pagar. O dele nasce quando o contrato for assinado.
  if (!abrirAdmissao) await rhGarantirFornecedor(colabId, req.user.id);
  res.json({ ok: true, id: colabId, admissao_id: admissaoId });
}));

// ---- O quadro ----
app.get('/api/rh/admissoes', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const rows = await query(`
    SELECT a.*, COALESCE(a.gestor_id, (SELECT vg.gestor_id FROM erp_rh_vagas vg WHERE vg.id = a.vaga_id)) AS gestor_efetivo,
           c.name AS colaborador_nome, c.sexo, c.nao_possui_cnh, g.name AS gestor_nome, u.name AS responsavel_nome,
           (SELECT COALESCE(json_agg(DISTINCT x.doc_tipo), '[]'::json) FROM erp_attachments x
             WHERE x.entity_type='rh_doc' AND x.entity_id=c.id AND x.doc_tipo IS NOT NULL) AS tipos,
           -- Currículo e avaliações vivem presos ao PROCESSO (rh_admissao_doc),
           -- não ao colaborador — é o que a Triagem e a Avaliação olham, bem
           -- antes de a Documentação (que cobra os docs de tipos acima) existir.
           (SELECT COALESCE(json_agg(DISTINCT y.doc_tipo), '[]'::json) FROM erp_attachments y
             WHERE y.entity_type='rh_admissao_doc' AND y.entity_id=a.id AND y.doc_tipo IS NOT NULL) AS tipos_avaliacao
      FROM erp_rh_admissoes a
      JOIN erp_colaboradores c ON c.id = a.colaborador_id
      LEFT JOIN erp_colaboradores g ON g.id = a.gestor_id
      LEFT JOIN erp_users u ON u.id = a.responsavel_id
     WHERE a.situacao = $1
     ORDER BY (a.situacao = 'andamento') DESC, a.encerrada_em DESC NULLS LAST,
              a.admissao_prevista NULLS LAST, a.created_at`,
    [['andamento', 'cancelada', 'concluida'].includes(req.query.situacao) ? req.query.situacao : 'andamento']);

  // As minutas ativas de uma vez só: uma consulta para o quadro inteiro, em vez
  // de uma por card. O mapa de cada uma é o que define quais dados a etapa
  // Documentação cobra daquela pessoa.
  const minutas = await query('SELECT regime, modelo_trabalho, slots FROM erp_rh_minutas WHERE ativa=true');
  const mapaDe = (regime, modelo) => {
    const m = minutas.find(x => x.regime === (regime || 'regular') && x.modelo_trabalho === (modelo || 'presencial'));
    return m && Array.isArray(m.slots) && m.slots.length ? m.slots : null;
  };
  // Avaliações que realmente contam pro indicador do card: técnica e
  // psicotécnico. "Outro" é anexo livre, não uma etapa que se cobra.
  const AVAL_CONTAM = ['avaliacao_tecnica', 'psicotecnico'];
  const cards = rows.map(r => {
    const tipos = Array.isArray(r.tipos) ? r.tipos : [];
    const chk = rhChecklist(r, tipos.map(t => ({ doc_tipo: t })), { semPosAdmissao: true });
    const pend = rhPendencias(r, r, chk, mapaDe(r.regime, r.modelo_trabalho));
    const base = rhFiltrar(r, req.user, r);
    delete base.tipos;
    delete base.tipos_avaliacao;
    const mot = rhMotivoEncerrar(r.cancelamento_tipo);
    const tiposAval = Array.isArray(r.tipos_avaliacao) ? r.tipos_avaliacao : [];
    return { ...base, checklist_total: chk.length, checklist_ok: chk.filter(x => x.ok || x.brando).length,
             pendencias: pend, liberado: pend.length === 0,
             motivo_nome: mot ? mot.nome : null, parte: mot ? mot.parte : null,
             tem_curriculo: tiposAval.includes('curriculo'),
             avaliacoes_ok: AVAL_CONTAM.filter(t => tiposAval.includes(t)).length,
             avaliacoes_total: AVAL_CONTAM.length };
  });
  // As três contagens vão sempre juntas: a aba "Encerrados" precisa mostrar
  // quantos são ANTES de ser aberta, senão ninguém descobre que existe.
  const cont = await query(`SELECT situacao, count(*)::int AS n FROM erp_rh_admissoes GROUP BY situacao`);
  const contagem = { andamento: 0, cancelada: 0, concluida: 0 };
  cont.forEach(x => { if (x.situacao in contagem) contagem[x.situacao] = x.n; });
  res.json({ etapas: RH_ETAPAS, cards, contagem, motivos: RH_MOTIVO_ENCERRAR });
}));

// ---- Um card ----
app.get('/api/rh/admissoes/:id', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const dados = await rhCarregarAdmissao(req.params.id);
  if (!dados) return res.status(404).json({ error: 'Processo de admissão não encontrado.' });
  const { adm, colab, checklist, mapa } = dados;
  const hist = await query(
    `SELECT h.*, u.name AS usuario FROM erp_rh_admissao_hist h
       LEFT JOIN erp_users u ON u.id = h.movido_por
      WHERE h.admissao_id=$1 ORDER BY h.movido_em DESC`, [adm.id]);
  const minuta = await query(
    `SELECT id, nome, file_name FROM erp_rh_minutas
      WHERE ativa=true AND regime=$1 AND modelo_trabalho=$2 LIMIT 1`,
    [adm.regime || 'regular', adm.modelo_trabalho || 'presencial']);
  // Presos ao PROCESSO, não ao colaborador — sobrevivem no histórico da
  // admissão mesmo que a pessoa abra um novo processo depois.
  const anexosAvaliacao = await query(
    `SELECT id, doc_tipo, file_name, mime_type, byte_size, created_at
       FROM erp_attachments WHERE entity_type='rh_admissao_doc' AND entity_id=$1 ORDER BY created_at DESC`,
    [adm.id]);
  res.json({
    admissao: rhFiltrar(adm, req.user, colab),
    colaborador: rhFiltrar(colab, req.user, colab),
    etapas: RH_ETAPAS,
    // O catálogo de motivos vem do servidor, e não de uma cópia no app.js: são
    // dois arquivos que se editam em momentos diferentes, e um código gravado
    // que a tela não sabe traduzir vira linha em branco no funil.
    motivos: RH_MOTIVO_ENCERRAR,
    tipos_avaliacao: RH_AVAL_TIPOS,
    anexos_avaliacao: anexosAvaliacao,
    checklist,
    historico: hist,
    minuta: minuta[0] || null,
    pendencias: rhPendencias(adm, colab, checklist, mapa),
    pode: {
      editar: req.user.role === 'admin' || canEdit(req.user, 'rh'),
      remuneracao: rhVeRemuneracao(req.user) || rhEhProprio(req.user, colab),
      sensivel: rhVeSensivel(req.user) || rhEhProprio(req.user, colab)
    }
  });
}));

app.put('/api/rh/admissoes/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const dados = await rhCarregarAdmissao(req.params.id);
  if (!dados) return res.status(404).json({ error: 'Processo não encontrado.' });
  const permitidos = RH_ADM_CAMPOS.filter(c => rhVeRemuneracao(req.user) || c !== 'salario_previsto');
  const { cols, vals } = rhMontarSet(req.body, permitidos, RH_ADM_DATA, RH_ADM_NUM, []);
  if (!cols.length) return res.status(400).json({ error: 'Nada para salvar.' });

  // Trocar de vaga é normal (nível corrigido, remanejamento pra outra posição)
  // e não pode exigir encerrar e reabrir o processo do zero — mas a vaga
  // informada tem de existir de verdade, e a troca fica no histórico do card,
  // do mesmo jeito que uma mudança de etapa fica.
  const iVaga = cols.indexOf('vaga_id');
  let vagaLog = null;
  if (iVaga >= 0) {
    const novaId = vals[iVaga];
    const nomeDe = async vid => {
      if (!vid) return null;
      const v = await query('SELECT cargo, nivel FROM erp_rh_vagas WHERE id=$1', [vid]);
      return v.length ? v[0].cargo + (v[0].nivel ? ' (' + v[0].nivel + ')' : '') : null;
    };
    if (novaId != null) {
      const nomeNova = await nomeDe(novaId);
      if (!nomeNova) return res.status(400).json({ error: 'Vaga não encontrada.' });
      const nomeAntiga = await nomeDe(dados.adm.vaga_id);
      if (nomeAntiga !== nomeNova) vagaLog = `Vaga alterada: ${nomeAntiga || '— nenhuma —'} → ${nomeNova}`;
    } else if (dados.adm.vaga_id) {
      vagaLog = `Vaga alterada: ${(await nomeDe(dados.adm.vaga_id)) || '— nenhuma —'} → — nenhuma —`;
    }
  }

  const set = cols.map((c, i) => c + '=' + D + (i + 1)).join(', ');
  await query(`UPDATE erp_rh_admissoes SET ${set}, updated_at=now() WHERE id=` + D + (cols.length + 1),
    [...vals, Number(req.params.id)]);
  // Trocou o gestor no card com o vínculo já aberto: o organograma lê o vínculo, então ele acompanha.
  const iGestor = cols.indexOf('gestor_id');
  if (iGestor >= 0 && vals[iGestor] != null && !(await rhValidarGestor(dados.adm.colaborador_id, vals[iGestor]))) {
    await query('UPDATE erp_rh_vinculos SET gestor_id=$1 WHERE colaborador_id=$2 AND desligamento IS NULL', [vals[iGestor], dados.adm.colaborador_id]);
  }
  if (vagaLog) {
    await query(
      `INSERT INTO erp_rh_admissao_hist (admissao_id, de_etapa, para_etapa, movido_por, observacao)
       VALUES ($1,$2,$2,$3,$4)`,
      [Number(req.params.id), dados.adm.etapa, req.user.id, vagaLog]);
  }
  res.json({ ok: true, campos: cols.length });
}));

// ---- Mover de etapa ----
app.post('/api/rh/admissoes/:id/mover', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const dados = await rhCarregarAdmissao(req.params.id);
  if (!dados) return res.status(404).json({ error: 'Processo não encontrado.' });
  const { adm, colab, checklist, mapa } = dados;
  if (adm.situacao !== 'andamento') return res.status(409).json({ error: 'Este processo já foi encerrado.' });

  const destino = sanitize(req.body.etapa);
  const iAtual = rhEtapaIdx(adm.etapa), iDestino = rhEtapaIdx(destino);
  if (iDestino < 0) return res.status(400).json({ error: 'Etapa inválida.' });
  if (iDestino === iAtual) return res.json({ ok: true, etapa: destino });

  // Voltar é sempre permitido — corrigir engano não pode depender de checklist.
  // Avançar passa pelas exigências da etapa em que o processo está.
  if (iDestino > iAtual) {
    if (iDestino > iAtual + 1) return res.status(400).json({ error: 'Só é possível avançar uma etapa por vez.' });
    const pend = rhPendencias(adm, colab, checklist, mapa);
    if (pend.length && !req.body.forcar) {
      return res.status(409).json({ error: 'Há pendências nesta etapa.', pendencias: pend });
    }
    if (pend.length && req.body.forcar && !sanitize(req.body.observacao)) {
      return res.status(400).json({ error: 'Para avançar com pendência, explique o motivo.' });
    }
  }

  // Ao SAIR de "contrato", o contrato está assinado: é aí que nasce o vínculo.
  // Antes disso não existe emprego, e criá-lo mais cedo mostraria a pessoa como
  // ativa sem contrato.
  let vinculoId = adm.vinculo_id;
  if (adm.etapa === 'contrato' && iDestino > iAtual && !vinculoId) {
    const aberto = await query('SELECT id FROM erp_rh_vinculos WHERE colaborador_id=$1 AND desligamento IS NULL', [adm.colaborador_id]);
    if (!aberto.length) {
      const d = rhDatasExperiencia(String(adm.admissao_prevista).slice(0, 10));
      const v = await query(
        // A matrícula sai do ID do colaborador aqui também: o vínculo que nasce
        // da admissão é tão vínculo quanto o criado à mão, e deixar um dos dois
        // caminhos sem matrícula é como o desligamento tinha duas portas e só
        // uma arquivava.
        `INSERT INTO erp_rh_vinculos (colaborador_id, matricula, tipo, admissao, cargo, nivel, departamento,
            centro_custo, gestor_id, regime, modelo_trabalho, controle_ponto, experiencia_fim,
            prorrogacao_fim, salario, vr_dia, home_office_dia, created_by)
         VALUES ($1,$17,'clt',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
        [adm.colaborador_id, String(adm.admissao_prevista).slice(0, 10), adm.cargo_pretendido,
         adm.nivel_pretendido, adm.departamento, adm.centro_custo, adm.gestor_efetivo || null,
         adm.regime, adm.modelo_trabalho, adm.modelo_trabalho !== 'externo' && adm.regime !== 'confianca',
         d.experiencia_fim, d.prorrogacao_fim, adm.salario_previsto, adm.vr_dia, adm.home_office_dia, req.user.id, String(adm.colaborador_id)]);
      vinculoId = v[0].id;
      await query('UPDATE erp_rh_admissoes SET vinculo_id=$1 WHERE id=$2', [vinculoId, adm.id]);
    }
    // É AQUI que o candidato vira colaborador. Até então ele estava com
    // ativo=false — fora da lista de Colaboradores, de Viáticos e de
    // Suprimentos. Com o contrato assinado, passa a existir para o resto do
    // sistema. Nada é copiado: a ficha preenchida na Documentação é a mesma
    // linha, só deixa de estar escondida.
    await query('UPDATE erp_colaboradores SET ativo=true WHERE id=$1', [adm.colaborador_id]);
    // Entrou na folha: ganha o fornecedor por onde o salário será lançado. É a
    // SEGUNDA porta por onde alguém vira colaborador — deixar só a outra
    // repetiria o erro do desligamento, em que uma das duas não arquivava.
    await rhGarantirFornecedor(adm.colaborador_id, req.user.id);
  }
  // A etapa só muda depois do vínculo: se ele falhar, o processo continua em "Contrato" e dá para repetir.
  await query('UPDATE erp_rh_admissoes SET etapa=$1, updated_at=now() WHERE id=$2', [destino, adm.id]);
  // Chegou em Contas e Acessos: a pessoa já é colaboradora — garante que ela esteja no organograma, abaixo do gestor.
  if (destino === 'contas_acessos') await rhPosicionarNoOrganograma(adm);
  const nota = (iDestino > iAtual && req.body.forcar ? '[avançou com pendência] ' : '') + (sanitize(req.body.observacao) || '');
  await query(
    'INSERT INTO erp_rh_admissao_hist (admissao_id, de_etapa, para_etapa, observacao, movido_por) VALUES ($1,$2,$3,$4,$5)',
    [adm.id, adm.etapa, destino, nota || null, req.user.id]);

  res.json({ ok: true, etapa: destino, vinculo_id: vinculoId });
}));

app.post('/api/rh/admissoes/:id/concluir', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const dados = await rhCarregarAdmissao(req.params.id);
  if (!dados) return res.status(404).json({ error: 'Processo não encontrado.' });
  const { adm, colab, checklist, mapa } = dados;
  if (adm.etapa !== 'onboarding') return res.status(409).json({ error: 'O processo só encerra a partir do Onboarding.' });
  const pend = rhPendencias(adm, colab, checklist, mapa);
  if (pend.length && !req.body.forcar) return res.status(409).json({ error: 'Há pendências.', pendencias: pend });
  await query(`UPDATE erp_rh_admissoes SET situacao='concluida', updated_at=now() WHERE id=$1`, [adm.id]);
  await query('INSERT INTO erp_rh_admissao_hist (admissao_id, de_etapa, para_etapa, observacao, movido_por) VALUES ($1,$2,$3,$4,$5)',
    [adm.id, adm.etapa, 'concluida', sanitize(req.body.observacao) || null, req.user.id]);
  res.json({ ok: true });
}));

// ---- Encerrar a candidatura ----
// Uma admissão que não vira contratação termina por parte do CANDIDATO ou por
// parte da EMPRESA, e essa é a distinção que o funil precisa: "perdemos quatro"
// é problema de proposta, "reprovamos quatro" é problema de triagem. Por isso o
// motivo é catálogo, e não texto livre — a parte sai daqui, não de uma coluna,
// para que reclassificar um motivo leve junto as linhas antigas.
const RH_MOTIVO_ENCERRAR = [
  { cod: 'desistiu',          nome: 'Desistiu do processo',              parte: 'candidato' },
  { cod: 'recusou_oferta',    nome: 'Recusou a proposta',                parte: 'candidato' },
  { cod: 'outra_proposta',    nome: 'Aceitou outra proposta',            parte: 'candidato' },
  { cod: 'nao_compareceu',    nome: 'Não compareceu / parou de responder', parte: 'candidato' },
  { cod: 'reprovado_selecao', nome: 'Reprovado na seleção',              parte: 'empresa' },
  { cod: 'reprovado_exame',   nome: 'Inapto no exame admissional',       parte: 'empresa' },
  { cod: 'sem_documentacao',  nome: 'Não apresentou a documentação',     parte: 'empresa' },
  { cod: 'outro_candidato',   nome: 'Escolhemos outro candidato',        parte: 'empresa' },
  { cod: 'vaga_cancelada',    nome: 'Vaga cancelada pela empresa',       parte: 'empresa' },
  { cod: 'outro',             nome: 'Outro motivo',                      parte: 'nenhuma' }
];
const rhMotivoEncerrar = cod => RH_MOTIVO_ENCERRAR.find(m => m.cod === cod) || null;

// A pessoa por trás do card nunca foi funcionária: ativo=false, sem vínculo e
// sem admissão concluída. É o que separa "encerrar candidatura" de "demitir" —
// e o que autoriza arquivar (ou excluir) sem tocar em registro trabalhista.
async function rhEhCandidato(colabId) {
  const c = (await query('SELECT ativo FROM erp_colaboradores WHERE id=$1', [colabId]))[0];
  if (!c || c.ativo) return false;
  const v = await query('SELECT 1 FROM erp_rh_vinculos WHERE colaborador_id=$1 LIMIT 1', [colabId]);
  if (v.length) return false;
  const a = await query(`SELECT 1 FROM erp_rh_admissoes WHERE colaborador_id=$1 AND situacao='concluida' LIMIT 1`, [colabId]);
  return !a.length;
}

// Histórico completo de um candidato na empresa: TODOS os processos que ele já
// teve, não só o mais recente — quem tentou duas vagas em épocas diferentes
// tem duas linhas aqui, cada uma com a vaga, até onde chegou e o motivo de ter
// parado. Sem isso, reabrir "a vaga anterior" dependia de a pessoa lembrar o ID
// do processo certo em vez de ver a lista.
app.get('/api/rh/colaboradores/:id/candidaturas', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const id = Number(req.params.id);
  const colab = (await query('SELECT id, name FROM erp_colaboradores WHERE id=$1', [id]))[0];
  if (!colab) return res.status(404).json({ error: 'Não encontrado.' });

  const admissoes = await query(`
    SELECT a.id, a.etapa, a.situacao, a.cargo_pretendido, a.nivel_pretendido, a.departamento,
           a.vaga_id, vg.cargo AS vaga_cargo, vg.departamento AS vaga_departamento,
           a.admissao_prevista, a.created_at, a.encerrada_em, a.cancelamento_tipo,
           a.cancelamento_motivo, a.vinculo_id, u.name AS responsavel_nome
      FROM erp_rh_admissoes a
      LEFT JOIN erp_rh_vagas vg ON vg.id = a.vaga_id
      LEFT JOIN erp_users u ON u.id = a.responsavel_id
     WHERE a.colaborador_id = $1
     ORDER BY a.created_at DESC`, [id]);

  // O passo a passo de cada processo, numa consulta só para todos eles — uma
  // pessoa com quatro tentativas não vira quatro idas ao banco.
  const ids = admissoes.map(a => a.id);
  const hist = ids.length ? await query(`
    SELECT h.admissao_id, h.de_etapa, h.para_etapa, h.observacao, h.movido_em, u.name AS usuario
      FROM erp_rh_admissao_hist h
      LEFT JOIN erp_users u ON u.id = h.movido_por
     WHERE h.admissao_id = ANY($1::int[])
     ORDER BY h.movido_em`, [ids]) : [];
  const historicoPor = {};
  hist.forEach(h => { (historicoPor[h.admissao_id] ||= []).push(h); });

  const processos = admissoes.map(a => {
    const mot = rhMotivoEncerrar(a.cancelamento_tipo);
    return { ...a, motivo_nome: mot ? mot.nome : null, parte: mot ? mot.parte : null,
             historico: historicoPor[a.id] || [] };
  });
  res.json({ colaborador: colab, processos });
}));

app.post('/api/rh/admissoes/:id/encerrar', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const motivo = rhMotivoEncerrar(sanitize(req.body.tipo));
  if (!motivo) return res.status(400).json({ error: 'Escolha o motivo do encerramento.' });
  const obs = sanitize(req.body.motivo) || null;
  if (motivo.cod === 'outro' && !obs) return res.status(400).json({ error: 'Em "Outro motivo", descreva o que houve.' });
  const r = await query('SELECT etapa, situacao, colaborador_id, vinculo_id FROM erp_rh_admissoes WHERE id=$1', [id]);
  if (!r.length) return res.status(404).json({ error: 'Processo não encontrado.' });
  if (r[0].situacao !== 'andamento') {
    return res.status(409).json({ error: 'Este processo já está encerrado.' });
  }
  const data = isDate(req.body.data) ? req.body.data : hojeISO();
  const texto = motivo.nome + (obs ? ' — ' + obs : '');

  // Se a admissão já tinha CRIADO um vínculo (a pessoa passou pela etapa
  // Contrato antes de o processo ser encerrado), esse vínculo tem de ir junto:
  // o emprego que ele representa nunca aconteceu. Sem isso a pessoa fica ATIVA,
  // com vínculo aberto e salário entrando na folha — um candidato de teste
  // encerrado chegou a responder por metade da folha do painel de RH.
  //
  // Apagar, e não fechar com desligamento: fechar inventaria um emprego de zero
  // dia, que sujaria turnover e permanência média com uma admissão que não foi.
  // O id é lido ANTES do DELETE: apagar o vínculo zera `vinculo_id` na admissão
  // (ON DELETE SET NULL), e ler depois devolveria nulo.
  const vinculoRemovido = r[0].vinculo_id || null;
  if (vinculoRemovido) {
    await query('DELETE FROM erp_rh_vinculos WHERE id=$1', [vinculoRemovido]);
    await query('UPDATE erp_colaboradores SET ativo=false WHERE id=$1', [r[0].colaborador_id]);
  }

  await query(
    `UPDATE erp_rh_admissoes SET situacao='cancelada', cancelamento_tipo=$1, cancelamento_motivo=$2,
        encerrada_em=$3, encerrada_por=$4, updated_at=now() WHERE id=$5`,
    [motivo.cod, obs, data, req.user.id, id]);
  await query('INSERT INTO erp_rh_admissao_hist (admissao_id, de_etapa, para_etapa, observacao, movido_por) VALUES ($1,$2,$3,$4,$5)',
    [id, r[0].etapa, 'encerrada', texto, req.user.id]);

  // Só cancelar a admissão deixaria a pessoa em lugar nenhum: ativo=false sem
  // processo aberto não aparece nem em Colaboradores nem no Quadro. Arquivar
  // junto é o que dá a ela um lugar — o filtro Arquivados — e o que permite
  // reencontrá-la numa vaga futura.
  let arquivado = false;
  if (req.body.arquivar !== false && await rhEhCandidato(r[0].colaborador_id)) {
    await query(
      `UPDATE erp_colaboradores SET arquivado_em=now(), arquivado_por=$1, arquivado_motivo=$2
        WHERE id=$3 AND arquivado_em IS NULL`,
      [req.user.id, 'Candidatura encerrada: ' + texto, r[0].colaborador_id]);
    arquivado = true;
  }
  res.json({ ok: true, arquivado, parte: motivo.parte, vinculo_removido: vinculoRemovido });
}));

// Reabrir devolve o card ao quadro na etapa em que parou. É o inverso exato do
// encerramento — inclusive desarquivando quem foi arquivado por ele, porque
// deixar a pessoa arquivada com processo aberto recria o mesmo limbo.
app.post('/api/rh/admissoes/:id/reabrir', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const r = await query('SELECT etapa, situacao, colaborador_id FROM erp_rh_admissoes WHERE id=$1', [id]);
  if (!r.length) return res.status(404).json({ error: 'Processo não encontrado.' });
  if (r[0].situacao !== 'cancelada') {
    return res.status(409).json({ error: 'Só um processo encerrado pode ser reaberto.' });
  }
  // O índice único deixa um só processo aberto por pessoa: sem esta checagem o
  // reabrir estouraria com erro de banco em vez de explicar o que houve.
  const outro = await query(
    `SELECT id FROM erp_rh_admissoes WHERE colaborador_id=$1 AND situacao='andamento' LIMIT 1`, [r[0].colaborador_id]);
  if (outro.length) {
    return res.status(409).json({ error: `Esta pessoa já tem um processo em andamento (ID ${outro[0].id}).` });
  }
  await query(
    `UPDATE erp_rh_admissoes SET situacao='andamento', cancelamento_tipo=NULL, cancelamento_motivo=NULL,
        encerrada_em=NULL, encerrada_por=NULL, updated_at=now() WHERE id=$1`, [id]);
  await query('INSERT INTO erp_rh_admissao_hist (admissao_id, de_etapa, para_etapa, observacao, movido_por) VALUES ($1,$2,$3,$4,$5)',
    [id, 'encerrada', r[0].etapa, sanitize(req.body.motivo) || 'Processo reaberto', req.user.id]);
  await query(
    `UPDATE erp_colaboradores SET arquivado_em=NULL, arquivado_por=NULL, arquivado_motivo=NULL
      WHERE id=$1 AND ativo=false`, [r[0].colaborador_id]);
  res.json({ ok: true, etapa: r[0].etapa });
}));

// ---- Minutas ----
app.get('/api/rh/minutas', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  res.json(await query(
    `SELECT id, nome, regime, modelo_trabalho, file_name, byte_size, ativa, created_at,
            jsonb_array_length(slots) AS n_slots,
            -- Trechos sem campo definido: é o que impede a minuta de emitir, e
            -- a lista mostra isso sem obrigar a abrir o mapa de cada uma.
            (SELECT count(*)::int FROM jsonb_array_elements(slots) s
              WHERE s->>'campo' IS NULL) AS pendentes
       FROM erp_rh_minutas ORDER BY ativa DESC, nome`));
}));

app.post('/api/rh/minutas', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const nome = sanitize(req.body.nome), fileName = sanitize(req.body.file_name);
  if (!nome || !fileName) return res.status(400).json({ error: 'Nome e arquivo são obrigatórios.' });
  let buf;
  try { buf = Buffer.from(String(req.body.data || ''), 'base64'); } catch { buf = null; }
  if (!buf || !buf.length) return res.status(400).json({ error: 'Arquivo vazio.' });
  if (buf.length > MAX_ATTACH_BYTES) return res.status(413).json({ error: 'Arquivo acima do limite de 3 MB.' });
  // .docx é um zip: os dois primeiros bytes são "PK". Vale conferir antes de
  // tentar abrir, para o erro ser claro em vez de uma exceção de zip.
  if (buf[0] !== 0x50 || buf[1] !== 0x4B) return res.status(415).json({ error: 'Envie a minuta em .docx (o arquivo enviado não é um .docx).' });

  let slots;
  try {
    const entradas = zipLer(buf);
    const doc = entradas.find(e => e.nome === 'word/document.xml');
    if (!doc) return res.status(415).json({ error: 'O .docx não tem word/document.xml — arquivo corrompido?' });
    slots = acharSlots(doc.dados.toString('utf8'));
  } catch (e) {
    return res.status(415).json({ error: 'Não consegui ler o .docx: ' + e.message });
  }
  if (!slots.length) return res.status(400).json({ error: 'Nenhum trecho em REALCE AMARELO nesta minuta. São os realces que marcam os campos a preencher.' });

  const regime = sanitize(req.body.regime) || null;
  const modelo = sanitize(req.body.modelo_trabalho) || null;
  // Uma minuta ativa por combinação: a anterior é aposentada, não apagada —
  // contratos já emitidos precisam continuar rastreáveis ao modelo que os gerou.
  if (regime && modelo) {
    await query('UPDATE erp_rh_minutas SET ativa=false WHERE ativa=true AND regime=$1 AND modelo_trabalho=$2', [regime, modelo]);
  }
  // O mapa nasce sugerido pelo texto de cada realce e fica gravado com a
  // minuta. Cada modelo tem uma quantidade diferente de trechos — 18 na
  // presencial, 21 na híbrida — então o mapa é por minuta, não global.
  const mapa = rhSugerirMapa(slots);
  const ins = await query(
    `INSERT INTO erp_rh_minutas (nome, regime, modelo_trabalho, file_name, byte_size, data, slots, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [nome, regime, modelo, fileName, buf.length, buf, JSON.stringify(mapa), req.user.id]);
  res.json({ ok: true, id: ins[0].id, slots: slots.length,
             reconhecidos: mapa.filter(s => s.campo).length,
             pendentes: mapa.filter(s => !s.campo).map(s => `#${s.n} “${s.texto}”`) });
}));

// O mapa da minuta: quais trechos realçados existem e a que campo cada um
// corresponde. É aqui que se corrige o que a sugestão automática errou.
app.get('/api/rh/minutas/:id/mapa', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const r = await query('SELECT id, nome, file_name, slots, data FROM erp_rh_minutas WHERE id=$1', [Number(req.params.id)]);
  if (!r.length) return res.status(404).json({ error: 'Minuta não encontrada.' });
  const m = r[0];
  // Confere o mapa contra o ARQUIVO: se a minuta foi trocada, o mapa gravado
  // pode ter ficado com um número de slots diferente do documento.
  let slotsReais = [];
  try {
    const doc = zipLer(m.data).find(e => e.nome === 'word/document.xml');
    slotsReais = doc ? acharSlots(doc.dados.toString('utf8')) : [];
  } catch { slotsReais = []; }
  const mapa = Array.isArray(m.slots) ? m.slots : [];
  res.json({
    id: m.id, nome: m.nome, file_name: m.file_name,
    mapa: mapa.length === slotsReais.length ? mapa : rhSugerirMapa(slotsReais),
    campos: RH_CAMPOS_MINUTA.map(c => ({ cod: c.cod, nome: c.nome })),
    desatualizado: mapa.length !== slotsReais.length
  });
}));

// Pré-visualização da minuta como ela é: os trechos de preenchimento ficam do jeito que estão no modelo. Passa pelo mesmo
// padrão de títulos da emissão, então o que se vê aqui é o que sai no contrato.
app.get('/api/rh/minutas/:id/previa', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const r = await query('SELECT id, nome, file_name, data FROM erp_rh_minutas WHERE id=$1', [Number(req.params.id)]);
  if (!r.length) return res.status(404).json({ error: 'Minuta não encontrada.' });
  let xml = null;
  try {
    const doc = zipLer(r[0].data).find(e => e.nome === 'word/document.xml');
    xml = doc ? doc.dados.toString('utf8') : null;
  } catch { xml = null; }
  if (!xml) return res.status(415).json({ error: 'Não consegui ler o .docx da minuta.' });
  res.json({
    minuta: { id: r[0].id, nome: r[0].nome, file_name: r[0].file_name },
    paragrafos: docxParagrafos(padronizarTitulos(xml)).filter(p => p.texto)
  });
}));

app.put('/api/rh/minutas/:id/mapa', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const r = await query('SELECT slots FROM erp_rh_minutas WHERE id=$1', [Number(req.params.id)]);
  if (!r.length) return res.status(404).json({ error: 'Minuta não encontrada.' });
  const entrada = Array.isArray(req.body.mapa) ? req.body.mapa : null;
  if (!entrada) return res.status(400).json({ error: 'Mapa inválido.' });
  // Lista fechada de campos: o corpo não escolhe função para rodar.
  const mapa = entrada.map(s => ({
    n: Number(s.n), texto: String(s.texto || ''), nRuns: Number(s.nRuns) || 1,
    campo: RH_CAMPO_POR_COD[s.campo] ? s.campo : null,
    valor_fixo: s.campo === 'fixo' ? (sanitize(s.valor_fixo) || '') : null
  }));
  await query('UPDATE erp_rh_minutas SET slots=$1 WHERE id=$2', [JSON.stringify(mapa), Number(req.params.id)]);
  res.json({ ok: true, pendentes: mapa.filter(s => !s.campo).length });
}));

// Acrescentar um campo a uma minuta já cadastrada, sem reenviar o arquivo: o trecho do contrato que a pessoa indica
// recebe o realce amarelo no próprio .docx guardado e entra no mapa na posição certa (pela ordem do documento);
// os campos já mapeados não mudam de lugar.
async function rhMinutaXml(id) {
  const r = await query('SELECT id, nome, slots, data FROM erp_rh_minutas WHERE id=$1', [id]);
  if (!r.length) return null;
  const entradas = zipLer(r[0].data);
  const doc = entradas.find(e => e.nome === 'word/document.xml');
  if (!doc) return null;
  return { m: r[0], entradas, doc, xml: doc.dados.toString('utf8') };
}
app.post('/api/rh/minutas/:id/campo/buscar', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  let d; try { d = await rhMinutaXml(Number(req.params.id)); } catch { d = null; }
  if (!d) return res.status(404).json({ error: 'Minuta não encontrada ou ilegível.' });
  const trecho = String(req.body.texto || '');
  if (!trecho.trim()) return res.status(400).json({ error: 'Digite o trecho do contrato que vai virar campo.' });
  const ach = buscarTrecho(d.xml, trecho);
  res.json({ total: ach.length, ocorrencias: ach.slice(0, 30).map((a, i) => ({ i, antes: a.antes, trecho: a.trecho, depois: a.depois })) });
}));
app.post('/api/rh/minutas/:id/campo', requireAuth, requireEdit('rh'), h(async (req, res) => {
  let d; try { d = await rhMinutaXml(Number(req.params.id)); } catch { d = null; }
  if (!d) return res.status(404).json({ error: 'Minuta não encontrada ou ilegível.' });
  const trecho = String(req.body.texto || '');
  if (!trecho.trim()) return res.status(400).json({ error: 'Digite o trecho do contrato que vai virar campo.' });
  const campo = RH_CAMPO_POR_COD[req.body.campo] ? req.body.campo : null;
  const antes = acharSlots(d.xml);
  const gravado = Array.isArray(d.m.slots) ? d.m.slots : [];
  if (gravado.length !== antes.length) return res.status(409).json({ error: 'O mapa desta minuta está desatualizado em relação ao arquivo. Abra o Mapa, confira e salve antes de acrescentar campos.' });
  const mk = marcarTrecho(d.xml, trecho, req.body.ocorrencia);
  if (!mk) return res.status(404).json({ error: 'Não encontrei esse trecho (ou ele já é um campo, ou atravessa uma tabulação/quebra de linha). Busque de novo.' });
  const depois = acharSlots(mk.xml);
  // posição do novo campo entre os existentes = quantos realces já vinham antes dele no documento
  const idx = antes.filter(s => s.ini < mk.posicao).length;
  if (depois.length !== antes.length + 1 || depois[idx].texto !== trecho) {
    return res.status(409).json({ error: 'Esse trecho encosta em outro campo já realçado e se confundiria com ele. Escolha um trecho que não esteja colado a outro campo.' });
  }
  const mapa = gravado.slice();
  mapa.splice(idx, 0, { n: 0, texto: trecho, nRuns: depois[idx].nRuns, campo, valor_fixo: campo === 'fixo' ? (sanitize(req.body.valor_fixo) || '') : null });
  mapa.forEach((s, i) => { s.n = i + 1; });
  d.doc.dados = Buffer.from(mk.xml, 'utf8');
  const docx = zipEscrever(d.entradas);
  await query('UPDATE erp_rh_minutas SET data=$1, byte_size=$2, slots=$3 WHERE id=$4', [docx, docx.length, JSON.stringify(mapa), d.m.id]);
  res.json({ ok: true, n: idx + 1, total: mapa.length, pendentes: mapa.filter(s => !s.campo).length });
}));

app.delete('/api/rh/minutas/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  await query('UPDATE erp_rh_minutas SET ativa=false WHERE id=$1', [Number(req.params.id)]);
  res.json({ ok: true });
}));

// ---- Emissão do contrato ----
// ---------------- Mapa de preenchimento das minutas ----------------
//
// Cada minuta tem um número DIFERENTE de trechos realçados: 18 na presencial,
// 20 na externa e na de confiança, 21 na híbrida e na de home office, 6 na
// carta oferta. Um mapa fixo por ordem só servia para uma delas — por isso o
// mapa vive na própria minuta, um campo por slot.
//
// Além dos dados do funcionário há trechos que são texto da EMPRESA ("inserir
// nome da política expressa sobre saúde e segurança do trabalho"), que não vêm
// de ficha nenhuma: esses recebem um valor fixo definido no cadastro da minuta.

const RH_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
                  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const rhNumExtenso = n => (n == null || n === '' ? '' : `${n} (${inteiroEmTexto(Number(n))})`);

// Catálogo de campos que uma minuta pode pedir. `f` recebe { colab, adm, ass }.
const RH_CAMPOS_MINUTA = [
  { cod: 'nome_maiusculo',   nome: 'Nome do empregado (MAIÚSCULAS)', f: c => String(c.colab.name || '').toUpperCase() },
  { cod: 'nome',             nome: 'Nome do empregado',              f: c => c.colab.name || '' },
  { cod: 'nacionalidade',    nome: 'Nacionalidade (concordando com o sexo)',
    f: c => c.colab.nacionalidade || (c.colab.sexo === 'F' ? 'brasileira' : 'brasileiro') },
  { cod: 'estado_civil',     nome: 'Estado civil (concordando com o sexo)',
    f: c => (c.colab.estado_civil ? (c.colab.sexo === 'F' ? String(c.colab.estado_civil).replace(/o$/, 'a') : c.colab.estado_civil) : '') },
  // Formatados aqui e não só no cadastro: contrato com "41412929822" no lugar
  // do CPF é documento com defeito, mesmo que a ficha tenha sido salva torta.
  { cod: 'rg',               nome: 'RG',  f: c => rhFormatarRG(c.colab.rg) },
  { cod: 'cpf',              nome: 'CPF', f: c => rhFormatarCPF(c.colab.cpf) },
  { cod: 'endereco_completo', nome: 'Endereço completo', f: c => [
      [c.colab.endereco, c.colab.endereco_numero].filter(Boolean).join(', '),
      c.colab.endereco_complemento, c.colab.bairro,
      [c.colab.municipio, c.colab.uf].filter(Boolean).join('/'),
      c.colab.cep ? 'CEP ' + rhFormatarCEP(c.colab.cep) : null
    ].filter(Boolean).join(', ') },
  { cod: 'ctps_numero',      nome: 'CTPS — número', f: c => c.colab.ctps_numero || '' },
  { cod: 'ctps_serie',       nome: 'CTPS — série',  f: c => c.colab.ctps_serie || '' },
  { cod: 'pis',              nome: 'PIS/PASEP',     f: c => c.colab.pis || '' },
  { cod: 'cargo_maiusculo',  nome: 'Cargo (MAIÚSCULAS)', f: c => rhCargoTexto(c.adm).toUpperCase() },
  { cod: 'cargo',            nome: 'Cargo',              f: c => rhCargoTexto(c.adm) },
  { cod: 'departamento',     nome: 'Departamento',       f: c => c.adm.departamento || '' },
  { cod: 'admissao',         nome: 'Data de admissão',   f: c => rhDataBR(c.adm.admissao_prevista) },
  { cod: 'experiencia_fim',  nome: 'Fim da experiência (admissão + 45 dias)', f: c => rhSomaDiasBR(c.adm.admissao_prevista, 45) },
  { cod: 'prorrogacao_fim',  nome: 'Fim da prorrogação (admissão + 90 dias)', f: c => rhSomaDiasBR(c.adm.admissao_prevista, 90) },
  { cod: 'salario',          nome: 'Salário (R$)',            f: c => (c.adm.salario_previsto ? docxBrl(Number(c.adm.salario_previsto)) : '') },
  { cod: 'salario_extenso',  nome: 'Salário por extenso',     f: c => (c.adm.salario_previsto ? reaisEmTexto(Number(c.adm.salario_previsto)) : '') },
  { cod: 'vr_dia',           nome: 'Vale-refeição por dia (R$)', f: c => (c.adm.vr_dia ? docxBrl(Number(c.adm.vr_dia)) : '') },
  { cod: 'home_office_dia',  nome: 'Ajuda de custo home office por dia (R$)', f: c => (c.adm.home_office_dia ? docxBrl(Number(c.adm.home_office_dia)) : '') },
  { cod: 'home_office_dia_extenso', nome: 'Ajuda de custo por dia, por extenso', f: c => (c.adm.home_office_dia ? reaisEmTexto(Number(c.adm.home_office_dia)) : '') },
  { cod: 'dias_presenciais_extenso', nome: 'Dias presenciais por semana — "3 (três)"', f: c => rhNumExtenso(c.adm.dias_presenciais) },
  { cod: 'dias_home_office_extenso', nome: 'Dias em home office por semana — "2 (dois)"', f: c => rhNumExtenso(c.adm.dias_home_office) },
  { cod: 'assinatura_cidade', nome: 'Cidade da assinatura', f: c => c.ass.municipio },
  { cod: 'assinatura_uf_dia', nome: 'UF + dia da assinatura — "SP, 08"', f: c => `${c.ass.uf}, ${String(c.ass.dia).padStart(2, '0')}` },
  { cod: 'assinatura_dia',   nome: 'Dia da assinatura', f: c => String(c.ass.dia).padStart(2, '0') },
  { cod: 'assinatura_mes',   nome: 'Mês da assinatura por extenso', f: c => RH_MESES[c.ass.mes - 1] },
  { cod: 'assinatura_ano',   nome: 'Ano da assinatura + ponto — "2026."', f: c => `${c.ass.ano}.` },
  { cod: 'empresa',          nome: 'Razão social da empregadora', f: () => 'PROTEÇÃO AGROPECUÁRIA SERVIÇOS TÉCNICOS E CORRETAGEM DE SEGUROS LTDA.' },
  // Os dois de tratamento especial
  { cod: 'fixo',             nome: '— texto fixo desta minuta —', fixo: true },
  { cod: 'ignorar',          nome: '— deixar como está no modelo —', ignorar: true }
];
const RH_CAMPO_POR_COD = Object.fromEntries(RH_CAMPOS_MINUTA.map(c => [c.cod, c]));

function rhCargoTexto(adm) {
  const nivel = { junior: 'Júnior', pleno: 'Pleno', senior: 'Sênior' }[adm.nivel_pretendido] || '';
  return [adm.cargo_pretendido, nivel].filter(Boolean).join(' ');
}
function rhDataBR(iso) {
  if (!iso) return '';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}
function rhSomaDiasBR(iso, n) {
  if (!iso) return '';
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + n));
  return String(dt.getUTCDate()).padStart(2, '0') + '/' +
         String(dt.getUTCMonth() + 1).padStart(2, '0') + '/' + dt.getUTCFullYear();
}

// Adivinha o campo pelo TEXTO do trecho realçado. Os modelos usam sempre os
// mesmos marcadores, então o acerto é alto — mas é só um palpite: o cadastro da
// minuta mostra o mapa e deixa corrigir antes de qualquer emissão.
function rhSugerirMapa(slots) {
  let ctps = 0, datas = 0, nomes = 0;
  return slots.map(s => {
    const t = String(s.texto || '').trim();
    const baixo = t.toLowerCase();
    let campo = null;
    if (/^NOME DO\(A\) EMPREGADO\(A\)$/i.test(t)) campo = 'nome_maiusculo', nomes++;
    else if (baixo === 'inserir nome') campo = 'nome';
    else if (baixo === 'nacionalidade') campo = 'nacionalidade';
    else if (baixo === 'estado civil') campo = 'estado_civil';
    else if (/^XX\.XXX\.XXX-X$/i.test(t)) campo = 'rg';
    else if (/^XXX\.XXX\.XXX-XX$/i.test(t)) campo = 'cpf';
    else if (baixo === 'endereço completo') campo = 'endereco_completo';
    else if (/^X{6,}$/i.test(t)) campo = (ctps++ === 0 ? 'ctps_numero' : 'ctps_serie');
    else if (/NOME DO CARGO/i.test(t)) campo = 'cargo_maiusculo';
    else if (/^DD\/MM\/AAAA$/i.test(t)) campo = (datas++ === 0 ? 'experiencia_fim' : 'prorrogacao_fim');
    else if (/^XX \(por extenso\)$/i.test(t)) campo = 'dias_presenciais_extenso';
    else if (/^YY \(por extenso\)$/i.test(t)) campo = 'dias_home_office_extenso';
    else if (/^R\$ XX\.XXX,XX$/i.test(t)) campo = 'salario';
    else if (/^R\$ XX,XX$/i.test(t)) campo = 'home_office_dia';
    else if (baixo === 'valor por extenso') campo = 'salario_extenso';
    else if (t === 'CIDADE') campo = 'assinatura_cidade';
    else if (/^UF, ?DD$/i.test(t)) campo = 'assinatura_uf_dia';
    else if (baixo === 'mês') campo = 'assinatura_mes';
    else if (/^20[0-9X]{2}\.$/i.test(t)) campo = 'assinatura_ano';
    else if (t === 'DD') campo = 'assinatura_dia';
    else if (t === 'EMPRESA') campo = 'empresa';
    // Trechos entre aspas curvas são texto da empresa, não dado de pessoa.
    else if (/^[“"].*[”"]$/.test(t)) campo = 'fixo';
    return { n: s.n, texto: t, nRuns: s.nRuns, campo, valor_fixo: null };
  });
}

// Resolve o mapa em valores. Devolve também o que ficou sem campo e o que ficou
// vazio — a tela precisa dos dois para avisar antes de gerar o documento.
function rhResolverMapa(mapa, colab, adm, ass) {
  const ctx = { colab, adm, ass };
  const valores = mapa.map(s => {
    const def = RH_CAMPO_POR_COD[s.campo];
    let valor = '';
    if (!s.campo) valor = null;                          // sem campo definido
    else if (def && def.ignorar) valor = s.texto;        // mantém o texto do modelo
    else if (def && def.fixo) valor = s.valor_fixo || '';
    else if (def) { try { valor = String(def.f(ctx) == null ? '' : def.f(ctx)); } catch { valor = ''; } }
    return { n: s.n, texto: s.texto, campo: s.campo,
             rotulo: def ? def.nome : null, valor };
  });
  return {
    valores,
    semCampo: valores.filter(v => v.valor === null).map(v => `#${v.n} “${v.texto}”`),
    vazios: valores.filter(v => v.valor === '').map(v => v.rotulo || `#${v.n} “${v.texto}”`)
  };
}

// Carrega a minuta e resolve o mapa dela contra a ficha e o processo. Devolve
// null quando não há minuta para a combinação.
async function rhPrepararEmissao(adm, colab, ass) {
  const minuta = (await query(
    `SELECT id, nome, file_name, slots, data FROM erp_rh_minutas
      WHERE ativa=true AND regime=$1 AND modelo_trabalho=$2 LIMIT 1`,
    [adm.regime || 'regular', adm.modelo_trabalho || 'presencial']))[0];
  if (!minuta) return null;

  let xml = null, slotsReais = [];
  try {
    const entradas = zipLer(minuta.data);
    const doc = entradas.find(e => e.nome === 'word/document.xml');
    xml = doc ? doc.dados.toString('utf8') : null;
    slotsReais = xml ? acharSlots(xml) : [];
  } catch { /* minuta ilegível: cai no descompasso abaixo */ }

  // O mapa gravado precisa corresponder ao arquivo. Se não corresponder, a
  // minuta foi trocada por fora e o mapa não vale mais — recair na sugestão é
  // melhor do que preencher os campos deslocados.
  const gravado = Array.isArray(minuta.slots) ? minuta.slots : [];
  const casa = gravado.length === slotsReais.length;
  const mapa = casa ? gravado : rhSugerirMapa(slotsReais);
  const r = rhResolverMapa(mapa, colab, adm, ass);
  return { minuta, xml, slotsReais, mapa, mapaDesatualizado: !casa, ...r };
}

function rhAssinaturaDe(fonte) {
  const data = isDate(fonte.data) ? fonte.data : hojeISO();
  const [ano, mes, dia] = data.split('-').map(Number);
  return { municipio: sanitize(fonte.municipio) || 'São Paulo',
           uf: sanitize(fonte.uf) || 'SP', data, ano, mes, dia };
}

app.get('/api/rh/admissoes/:id/contrato/previa', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const dados = await rhCarregarAdmissao(req.params.id);
  if (!dados) return res.status(404).json({ error: 'Processo não encontrado.' });
  if (!rhVeSensivel(req.user)) return res.status(403).json({ error: 'A emissão usa CPF, RG e endereço — exige a permissão de dados sensíveis.' });
  const { adm, colab } = dados;
  const ass = rhAssinaturaDe(req.query);
  const p = await rhPrepararEmissao(adm, colab, ass);
  if (!p) return res.json({ minuta: null, valores: [], vazios: [], semCampo: [], pronta: false, hoje: hojeISO() });
  res.json({
    minuta: { id: p.minuta.id, nome: p.minuta.nome, file_name: p.minuta.file_name },
    valores: p.valores, vazios: p.vazios, semCampo: p.semCampo,
    mapaDesatualizado: p.mapaDesatualizado,
    // "Pronta" é o mapa completo, não a contagem de trechos: o que impede a
    // emissão é trecho sem campo definido, e isso o cadastro da minuta resolve.
    pronta: p.semCampo.length === 0,
    hoje: hojeISO()
  });
}));

// Pré-visualização do contrato preenchido: o mesmo caminho da emissão (mesmo mapa, mesmos valores, mesmo padrão de
// títulos), mas SEM registrar nada — não grava "contrato emitido em" nem mexe no processo. O que se vê é o que a emissão entrega.
app.get('/api/rh/admissoes/:id/contrato/documento', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const dados = await rhCarregarAdmissao(req.params.id);
  if (!dados) return res.status(404).json({ error: 'Processo não encontrado.' });
  if (!rhVeSensivel(req.user)) return res.status(403).json({ error: 'A emissão usa CPF, RG e endereço — exige a permissão de dados sensíveis.' });
  const { adm, colab } = dados;
  const p = await rhPrepararEmissao(adm, colab, rhAssinaturaDe(req.query));
  if (!p) return res.status(400).json({ error: 'Não há minuta cadastrada para esta combinação de regime e modelo de trabalho. Cadastre em Recursos Humanos → Minutas.' });
  if (!p.xml) return res.status(415).json({ error: 'Não consegui ler o .docx da minuta.' });
  if (p.semCampo.length) {
    return res.status(409).json({
      error: `Esta minuta tem ${p.semCampo.length} trecho(s) em realce sem campo definido. Abra Recursos Humanos → Minutas → Mapa e diga o que entra em cada um.`,
      semCampo: p.semCampo
    });
  }
  const novoXml = padronizarTitulos(mesclar(p.xml, p.slotsReais, p.valores.map(v => v.valor)));
  res.json({
    ok: true,
    minuta: { id: p.minuta.id, nome: p.minuta.nome },
    vazios: p.vazios,
    paragrafos: docxParagrafos(novoXml).filter(x => x.texto)
  });
}));

app.post('/api/rh/admissoes/:id/contrato', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const dados = await rhCarregarAdmissao(req.params.id);
  if (!dados) return res.status(404).json({ error: 'Processo não encontrado.' });
  if (!rhVeSensivel(req.user)) return res.status(403).json({ error: 'A emissão usa CPF, RG e endereço — exige a permissão de dados sensíveis.' });
  const { adm, colab } = dados;

  const assinatura = rhAssinaturaDe(req.body);
  const p = await rhPrepararEmissao(adm, colab, assinatura);
  if (!p) return res.status(400).json({ error: 'Não há minuta cadastrada para esta combinação de regime e modelo de trabalho. Cadastre em Recursos Humanos → Minutas.' });
  if (!p.xml) return res.status(415).json({ error: 'Não consegui ler o .docx da minuta.' });

  // O que impede a emissão é trecho SEM CAMPO definido — não a contagem. Cada
  // minuta tem a sua (18 na presencial, 21 na híbrida), e é o mapa da minuta
  // que diz o que vai em cada um.
  if (p.semCampo.length) {
    return res.status(409).json({
      error: `Esta minuta tem ${p.semCampo.length} trecho(s) em realce sem campo definido. Abra Recursos Humanos → Minutas → Mapa e diga o que entra em cada um.`,
      semCampo: p.semCampo
    });
  }

  const entradas = zipLer(p.minuta.data);
  const doc = entradas.find(e => e.nome === 'word/document.xml');
  // Títulos de seção no padrão da empresa, qualquer que seja a minuta (ver padronizarTitulos).
  const novoXml = padronizarTitulos(mesclar(p.xml, p.slotsReais, p.valores.map(v => v.valor)));
  doc.dados = Buffer.from(novoXml, 'utf8');
  const docx = zipEscrever(entradas);
  const valores = p.valores;
  const minuta = p.minuta;

  await query(`UPDATE erp_rh_admissoes SET contrato_emitido_em=$1, updated_at=now() WHERE id=$2`,
    [assinatura.data, adm.id]);

  // Acento vira a letra sem acento (NFD separa a marca, o replace a remove) em
  // vez de a letra sumir junto: "Atanázio" precisa virar "Atanazio", não
  // "Atanzio". A faixa do replace é U+0300–U+036F (marcas combinantes).
  const base = String(colab.name || 'contrato')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '').trim().replace(/\s+/g, '-');
  res.json({
    ok: true,
    file_name: `Contrato de Trabalho - ${base}.docx`,
    docx: docx.toString('base64'),
    // Os parágrafos com formatação vão junto para o navegador montar o PDF —
    // converter .docx em PDF no servidor exigiria LibreOffice, que não existe
    // na função serverless.
    paragrafos: docxParagrafos(novoXml).filter(p => p.texto),
    valores,
    minuta: { id: minuta.id, nome: minuta.nome }
  });
}));

// ============================================================
// RH — painel de indicadores
//
// Sete famílias: headcount, recrutamento, turnover, custo de pessoal,
// desenvolvimento, clima e compliance trabalhista.
//
// Regra que atravessa o painel inteiro: TODO indicador vem acompanhado da sua
// COBERTURA — de quantas pessoas ele foi calculado. Hoje 9 dos 11 ativos não
// têm vínculo registrado, e sem isso a folha soma dois salários e pareceria
// uma folha de R$ 16 mil. Número sem cobertura, aqui, mente.
// ============================================================

// Colaborador de verdade: não arquivado e não candidato em admissão.
const RH_SQL_COLAB_ATIVO = `
  c.arquivado_em IS NULL AND c.ativo = true`;

// Vínculo vigente de uma pessoa (o aberto; na falta dele, o mais recente).
const RH_SQL_VINCULO_ATUAL = `
  LEFT JOIN LATERAL (
    SELECT * FROM erp_rh_vinculos w WHERE w.colaborador_id = c.id
     ORDER BY (w.desligamento IS NULL) DESC, w.admissao DESC LIMIT 1
  ) v ON true`;

app.get('/api/rh/painel', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const hoje = hojeISO();
  const verCusto = rhVeRemuneracao(req.user);

  // ---------- headcount ----------
  const base = await query(`
    SELECT c.id, c.name, c.sexo, c.data_nascimento, c.ativo, c.arquivado_em,
           c.cidade_base_uf, c.cidade_base_municipio, c.uf AS res_uf, c.municipio AS res_municipio,
           v.id AS vinculo_id, v.admissao, v.desligamento, v.departamento, v.cargo, v.nivel,
           v.modelo_trabalho, v.regime, v.tipo, v.salario, v.periculosidade_pct,
           v.vr_dia, v.home_office_dia,
           v.experiencia_fim, v.prorrogacao_fim,
           -- Soma do catálogo de benefícios em que a pessoa está inscrita hoje.
           -- Junto com vr_dia/home_office_dia, é o que compõe "Benefícios/mês".
           (SELECT COALESCE(sum(b.custo_empresa), 0) FROM erp_rh_beneficio_colab bc
              JOIN erp_rh_beneficios b ON b.id = bc.beneficio_id
             WHERE bc.colaborador_id = c.id AND bc.ate IS NULL AND b.ativo = true) AS beneficios_catalogo
      FROM erp_colaboradores c ${RH_SQL_VINCULO_ATUAL}
     WHERE c.arquivado_em IS NULL`);

  const ativos = base.filter(r => r.ativo);
  const comVinculo = ativos.filter(r => r.vinculo_id && !r.desligamento);
  const semVinculo = ativos.filter(r => !r.vinculo_id);

  const contarPor = (linhas, campo) => {
    const m = {};
    linhas.forEach(r => { const k = r[campo] || '— não informado —'; m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).map(([k, n]) => ({ chave: k, n })).sort((a, b) => b.n - a.n);
  };
  const mediaDias = (linhas, campo) => {
    const ds = linhas.map(r => r[campo]).filter(Boolean)
      .map(d => (Date.parse(hoje) - Date.parse(String(d).slice(0, 10))) / 86400000)
      .filter(x => isFinite(x) && x >= 0);
    return ds.length ? Math.round(ds.reduce((a, b) => a + b, 0) / ds.length) : null;
  };
  const idade = d => {
    if (!d) return null;
    const [a, m, x] = String(d).slice(0, 10).split('-').map(Number);
    const [ha, hm, hx] = hoje.split('-').map(Number);
    return ha - a - ((hm < m || (hm === m && hx < x)) ? 1 : 0);
  };
  const idades = ativos.map(r => idade(r.data_nascimento)).filter(x => x != null);

  // ---------- movimentação dos últimos 12 meses ----------
  const mov = await query(`
    SELECT to_char(d.mes, 'YYYY-MM') AS mes,
           (SELECT count(*) FROM erp_rh_vinculos v
             WHERE date_trunc('month', v.admissao) = d.mes) AS admissoes,
           (SELECT count(*) FROM erp_rh_vinculos v
             WHERE v.desligamento IS NOT NULL AND date_trunc('month', v.desligamento) = d.mes) AS desligamentos
      FROM generate_series(date_trunc('month', CURRENT_DATE) - interval '11 months',
                           date_trunc('month', CURRENT_DATE), interval '1 month') AS d(mes)
     ORDER BY d.mes`);

  // ---------- turnover ----------
  // (desligamentos no período ÷ headcount médio) — a fórmula usual. Com
  // headcount médio zero o resultado seria divisão por zero, então vira null:
  // "não dá para calcular" é diferente de "zero".
  const desl12 = mov.reduce((s, m) => s + Number(m.desligamentos), 0);
  const adm12 = mov.reduce((s, m) => s + Number(m.admissoes), 0);
  const hcMedio = comVinculo.length + desl12 / 2;
  const desligados = await query(`
    SELECT v.desligamento, v.desligamento_tipo, v.departamento, v.admissao
      FROM erp_rh_vinculos v
     WHERE v.desligamento IS NOT NULL
       AND v.desligamento >= (CURRENT_DATE - interval '12 months')`);
  const voluntario = desligados.filter(d => d.desligamento_tipo === 'pedido').length;
  const permanencia = desligados
    .map(d => (Date.parse(String(d.desligamento).slice(0, 10)) - Date.parse(String(d.admissao).slice(0, 10))) / 86400000)
    .filter(x => isFinite(x) && x >= 0);

  // ---------- custo de pessoal ----------
  const soma = (linhas, campo) => linhas.reduce((s, r) => s + Number(r[campo] || 0), 0);
  // Periculosidade é parte da REMUNERAÇÃO, não um extra à margem: entra na folha,
  // no 13º, nas férias e no FGTS. Somar só `salario` subestimava a folha em 30%
  // de quem tem o adicional — e é justamente o pessoal de campo.
  const salarioCheio = r => Number(r.salario || 0) * (1 + Number(r.periculosidade_pct || 0) / 100);
  const folha = comVinculo.reduce((s, r) => s + salarioCheio(r), 0);
  const periculosidade = comVinculo.reduce((s, r) =>
    s + Number(r.salario || 0) * (Number(r.periculosidade_pct || 0) / 100), 0);
  // VR e ajuda de custo são por DIA trabalhado: 22 dias úteis é a média usada
  // em folha. É estimativa, e a tela diz isso. O catálogo de benefícios entra
  // pelo valor mensal fixo de cada um — não tem "por dia trabalhado".
  const beneficios = comVinculo.reduce((s, r) =>
    s + Number(r.vr_dia || 0) * 22 + Number(r.home_office_dia || 0) * 22 + Number(r.beneficios_catalogo || 0), 0);
  const porDepto = {};
  comVinculo.forEach(r => {
    const k = r.departamento || '— não informado —';
    porDepto[k] = porDepto[k] || { chave: k, n: 0, salario: 0 };
    porDepto[k].n++; porDepto[k].salario += salarioCheio(r);
  });

  // ---------- recrutamento ----------
  const adms = await query(`
    SELECT a.id, a.etapa, a.situacao, a.admissao_prevista, a.created_at,
           a.oferta_enviada_em, a.contrato_assinado_em, a.onboarding_concluido_em,
           a.cancelamento_tipo, a.encerrada_em
      FROM erp_rh_admissoes a`);
  const emAndamento = adms.filter(a => a.situacao === 'andamento');
  // Quem ainda está em Triagem ou Entrevista pode nunca ser contratado — não é
  // gente "a caminho de virar colaborador", é candidato sendo avaliado. O card
  // de Headcount conta só quem já aceitou a proposta (chegou em Documentação
  // ou adiante); o funil inteiro, da Triagem em diante, continua em
  // recrutamento.em_andamento — as duas coisas não são a mesma pergunta.
  const emFormalizacao = emAndamento.filter(a => rhEtapaIdx(a.etapa) >= rhEtapaIdx('documentacao'));
  const concluidas = adms.filter(a => a.situacao === 'concluida');
  const canceladas = adms.filter(a => a.situacao === 'cancelada');
  // Quem encerrou muda o diagnóstico: perder candidatos é problema de proposta,
  // reprovar candidatos é problema de triagem. Somar os dois num "canceladas: 4"
  // apaga justamente a informação que faria alguém agir.
  const encPorParte = { candidato: 0, empresa: 0, nenhuma: 0 };
  const encPorMotivo = {};
  canceladas.forEach(a => {
    const m = rhMotivoEncerrar(a.cancelamento_tipo);
    encPorParte[m ? m.parte : 'nenhuma']++;
    const k = m ? m.nome : '— não classificado —';
    encPorMotivo[k] = (encPorMotivo[k] || 0) + 1;
  });
  // Tempo de admissão: da abertura do processo até o contrato assinado.
  const tempos = adms.filter(a => a.contrato_assinado_em)
    .map(a => (Date.parse(String(a.contrato_assinado_em).slice(0, 10)) - Date.parse(a.created_at)) / 86400000)
    .filter(x => isFinite(x) && x >= 0);

  // ---------- vagas ----------
  // Recrutamento não é só sobre quem está sendo avaliado — é também sobre a
  // POSIÇÃO em si: quantas estão abertas, quanto tempo elas levam para fechar,
  // e quais estão paradas sem ninguém sequer olhando. Sem isso, "Recrutamento"
  // só respondia perguntas sobre candidatos.
  const vagasRows = await query(`${RH_SQL_VAGAS} ORDER BY v.aberta_em`);
  const vagasAbertas = vagasRows.filter(v => v.situacao === 'aberta');
  const vagasPausadas = vagasRows.filter(v => v.situacao === 'pausada');
  // Uma vaga de 3 posições com 1 contratado ainda tem 2 em aberto — a soma é
  // por POSIÇÃO, não por vaga, que é a unidade que o RH realmente precisa
  // preencher.
  const posicoesAbertas = vagasAbertas.reduce((s, v) => s + Math.max(0, Number(v.posicoes) - v.contratados), 0);
  // Parada é a vaga ABERTA sem NENHUM candidato há um tempo — é a que ninguém
  // está sequer avaliando, diferente da que só está demorando a fechar.
  const DIAS_VAGA_PARADA = 15;
  const vagasParadas = vagasAbertas.filter(v =>
    v.candidatos === 0 && String(v.aberta_em).slice(0, 10) <= rhSomaDiasISO(hoje, -DIAS_VAGA_PARADA));
  // Tempo até preencher: da ABERTURA DA VAGA ao contrato assinado — diferente
  // do "tempo médio de admissão" logo abaixo, que conta a partir do processo
  // do CANDIDATO e existe mesmo para quem entrou sem vaga nenhuma.
  const preenchimentos = await query(`
    SELECT a.contrato_assinado_em, v.aberta_em
      FROM erp_rh_admissoes a
      JOIN erp_rh_vagas v ON v.id = a.vaga_id
     WHERE a.situacao = 'concluida' AND a.contrato_assinado_em IS NOT NULL`);
  const temposVaga = preenchimentos
    .map(p => (Date.parse(String(p.contrato_assinado_em).slice(0, 10)) - Date.parse(String(p.aberta_em).slice(0, 10))) / 86400000)
    .filter(x => isFinite(x) && x >= 0);

  // ---------- desenvolvimento ----------
  const trein = await query(`
    SELECT t.colaborador_id, t.carga_horaria, t.custo, t.obrigatorio, t.validade, t.concluido_em
      FROM erp_rh_treinamentos t
      JOIN erp_colaboradores c ON c.id = t.colaborador_id AND c.arquivado_em IS NULL`);
  const trein12 = trein.filter(t => t.concluido_em && String(t.concluido_em).slice(0, 10) >= mov[0].mes + '-01');
  const horas12 = trein12.reduce((s, t) => s + Number(t.carga_horaria || 0), 0);
  const vencidos = trein.filter(t => t.validade && String(t.validade).slice(0, 10) < hoje);
  const aVencer = trein.filter(t => t.validade && String(t.validade).slice(0, 10) >= hoje
    && String(t.validade).slice(0, 10) <= rhSomaDiasISO(hoje, 60));
  const comTreino = new Set(trein12.map(t => t.colaborador_id));

  // ---------- clima ----------
  const clima = await query(`
    SELECT ciclo, count(*)::int AS respostas,
           count(*) FILTER (WHERE enps >= 9)::int AS promotores,
           count(*) FILTER (WHERE enps BETWEEN 7 AND 8)::int AS neutros,
           count(*) FILTER (WHERE enps <= 6)::int AS detratores,
           round(avg(satisfacao)::numeric, 2) AS satisfacao,
           max(respondido_em) AS ultima
      FROM erp_rh_clima WHERE enps IS NOT NULL OR satisfacao IS NOT NULL
     GROUP BY ciclo ORDER BY max(respondido_em) DESC LIMIT 6`);
  const climaAtual = clima[0] || null;
  // eNPS = %promotores − %detratores, numa escala de −100 a +100.
  const enps = climaAtual && climaAtual.respostas
    ? Math.round(100 * (climaAtual.promotores - climaAtual.detratores) / climaAtual.respostas) : null;

  // ---------- compliance trabalhista ----------
  const docs = await query(`
    SELECT c.id, c.sexo, c.banco_numero, c.agencia, c.conta, c.nao_possui_cnh,
           COALESCE(json_agg(DISTINCT a.doc_tipo) FILTER (WHERE a.doc_tipo IS NOT NULL), '[]'::json) AS tipos
      FROM erp_colaboradores c
      LEFT JOIN erp_attachments a ON a.entity_type='rh_doc' AND a.entity_id = c.id
     WHERE ${RH_SQL_COLAB_ATIVO}
     GROUP BY c.id`);
  const semDocCompleto = docs.filter(d => {
    const chk = rhChecklist(d, (Array.isArray(d.tipos) ? d.tipos : []).map(t => ({ doc_tipo: t })), { semPosAdmissao: true });
    return chk.some(x => !x.ok && !x.brando);
  }).length;
  const expVencendo = comVinculo.filter(r => r.prorrogacao_fim
    && String(r.prorrogacao_fim).slice(0, 10) >= hoje
    && String(r.prorrogacao_fim).slice(0, 10) <= rhSomaDiasISO(hoje, 30));
  const expVencida = comVinculo.filter(r => r.prorrogacao_fim && String(r.prorrogacao_fim).slice(0, 10) < hoje);
  const aso = await query(`
    SELECT count(DISTINCT c.id)::int AS n FROM erp_colaboradores c
     WHERE ${RH_SQL_COLAB_ATIVO}
       AND NOT EXISTS (SELECT 1 FROM erp_attachments a
                        WHERE a.entity_type='rh_doc' AND a.entity_id=c.id AND a.doc_tipo='aso')`);
  const contratoNoDossie = await query(`
    SELECT count(DISTINCT c.id)::int AS n FROM erp_colaboradores c
     WHERE ${RH_SQL_COLAB_ATIVO}
       AND EXISTS (SELECT 1 FROM erp_rh_vinculos v WHERE v.colaborador_id=c.id AND v.desligamento IS NULL)
       AND NOT EXISTS (SELECT 1 FROM erp_attachments a
                        WHERE a.entity_type='rh_doc' AND a.entity_id=c.id AND a.doc_tipo='contrato_assinado')`);

  // Colaborador ativo sem FORNECEDOR não tem por onde receber: a folha é
  // lançada em Contas a Pagar e a pessoa aparece lá como fornecedor. Pior, a
  // aba Financeiro dele mostra R$ 0,00 desde a admissão — e parece certo.
  // Isso ficou meses invisível porque nada olhava para o estado; agora olha.
  const semFornecedor = await query(`
    SELECT c.id, c.name FROM erp_colaboradores c
     WHERE ${RH_SQL_COLAB_ATIVO}
       AND NOT EXISTS (SELECT 1 FROM erp_suppliers s WHERE s.colaborador_id = c.id)
     ORDER BY c.name`);

  res.json({
    hoje,
    cobertura: {
      ativos: ativos.length,
      com_vinculo: comVinculo.length,
      sem_vinculo: semVinculo.length,
      sem_vinculo_nomes: semVinculo.slice(0, 12).map(r => r.name),
      sem_fornecedor: semFornecedor.length,
      sem_fornecedor_nomes: semFornecedor.slice(0, 12).map(r => r.name),
      com_nascimento: ativos.filter(r => r.data_nascimento).length,
      com_sexo: ativos.filter(r => r.sexo).length,
      com_salario: comVinculo.filter(r => r.salario != null).length
    },
    headcount: {
      ativos: ativos.length,
      // A MESMA condição de Colaboradores > Arquivados (v.id IS NOT NULL): um
      // candidato cuja candidatura foi encerrada também ganha arquivado_em,
      // mas nunca foi colaborador. Contar os dois juntos aqui reabriria o
      // mesmo furo que a lista já corrigiu — só que escondido num número.
      arquivados: (await query(
        `SELECT count(*)::int AS n FROM erp_colaboradores c
          WHERE c.arquivado_em IS NOT NULL
            AND EXISTS (SELECT 1 FROM erp_rh_vinculos v WHERE v.colaborador_id = c.id)`))[0].n,
      candidatos: emFormalizacao.length,
      por_departamento: contarPor(comVinculo, 'departamento'),
      por_cargo: contarPor(comVinculo, 'cargo'),
      por_modelo: contarPor(comVinculo, 'modelo_trabalho'),
      por_sexo: contarPor(ativos, 'sexo'),
      // Onde cada colaborador ativo está alocado (mapa do Brasil): cidade-base (a mesma de Viáticos); sem ela, a cidade de residência do cadastro de RH.
      localizacao: ativos.map(r => {
        const ufB = String(r.cidade_base_uf || '').trim().toUpperCase(), munB = String(r.cidade_base_municipio || '').trim();
        const temBase = ufB.length === 2 && !!munB;
        const uf = temBase ? ufB : String(r.res_uf || '').trim().toUpperCase(), mun = temBase ? munB : String(r.res_municipio || '').trim();
        return { id: r.id, nome: r.name, uf: uf.length === 2 ? uf : null, municipio: mun || null, origem: temBase ? 'base' : (uf.length === 2 ? 'residencia' : null),
          departamento: r.departamento || null, modelo: r.modelo_trabalho || null };
      }),
      tempo_casa_dias: mediaDias(comVinculo, 'admissao'),
      idade_media: idades.length ? Math.round(idades.reduce((a, b) => a + b, 0) / idades.length) : null,
      movimentacao: mov.map(m => ({ mes: m.mes, admissoes: Number(m.admissoes), desligamentos: Number(m.desligamentos) }))
    },
    recrutamento: {
      vagas: {
        abertas: vagasAbertas.length,
        pausadas: vagasPausadas.length,
        posicoes_abertas: posicoesAbertas,
        paradas: vagasParadas.length,
        paradas_nomes: vagasParadas.map(v => v.cargo),
        tempo_medio_preenchimento_dias: temposVaga.length
          ? Math.round(temposVaga.reduce((a, b) => a + b, 0) / temposVaga.length) : null
      },
      em_andamento: emAndamento.length,
      por_etapa: contarPor(emAndamento, 'etapa'),
      concluidas_12m: concluidas.length,
      canceladas: canceladas.length,
      encerradas_por_parte: encPorParte,
      encerradas_por_motivo: Object.entries(encPorMotivo)
        .map(([chave, n]) => ({ chave, n })).sort((a, b) => b.n - a.n),
      taxa_conclusao: (concluidas.length + canceladas.length)
        ? Math.round(100 * concluidas.length / (concluidas.length + canceladas.length)) : null,
      tempo_medio_dias: tempos.length ? Math.round(tempos.reduce((a, b) => a + b, 0) / tempos.length) : null,
      previstas_30d: adms.filter(a => a.situacao === 'andamento' && a.admissao_prevista
        && String(a.admissao_prevista).slice(0, 10) <= rhSomaDiasISO(hoje, 30)).length
    },
    turnover: {
      desligamentos_12m: desl12,
      admissoes_12m: adm12,
      headcount_medio: Math.round(hcMedio * 10) / 10,
      taxa_12m: hcMedio > 0 ? Math.round(1000 * desl12 / hcMedio) / 10 : null,
      voluntario: voluntario,
      involuntario: desligados.length - voluntario,
      permanencia_media_dias: permanencia.length
        ? Math.round(permanencia.reduce((a, b) => a + b, 0) / permanencia.length) : null,
      por_departamento: contarPor(desligados, 'departamento')
    },
    custo: verCusto ? {
      folha_mensal: Math.round(folha * 100) / 100,
      // Quanto da folha e adicional de periculosidade: quem olha o numero quer
      // saber se ele subiu por contratacao ou por exposicao a risco.
      periculosidade_mensal: Math.round(periculosidade * 100) / 100,
      com_periculosidade: comVinculo.filter(r => Number(r.periculosidade_pct || 0) > 0).length,
      beneficios_mensais: Math.round(beneficios * 100) / 100,
      custo_medio: comVinculo.length ? Math.round(100 * (folha + beneficios) / comVinculo.length) / 100 : null,
      por_departamento: Object.values(porDepto).sort((a, b) => b.salario - a.salario),
      base_dias_uteis: 22
    } : null,
    desenvolvimento: {
      registros: trein.length,
      horas_12m: Math.round(horas12 * 10) / 10,
      horas_per_capita: ativos.length ? Math.round(10 * horas12 / ativos.length) / 10 : null,
      pessoas_treinadas_12m: comTreino.size,
      cobertura_pct: ativos.length ? Math.round(100 * comTreino.size / ativos.length) : null,
      investimento_12m: verCusto ? Math.round(trein12.reduce((s, t) => s + Number(t.custo || 0), 0) * 100) / 100 : null,
      certificacoes_vencidas: vencidos.length,
      certificacoes_a_vencer: aVencer.length
    },
    clima: {
      ciclos: clima.map(c => ({ ...c, respostas: Number(c.respostas) })),
      ciclo_atual: climaAtual ? climaAtual.ciclo : null,
      enps,
      satisfacao: climaAtual ? Number(climaAtual.satisfacao) : null,
      respostas: climaAtual ? Number(climaAtual.respostas) : 0,
      participacao_pct: climaAtual && ativos.length
        ? Math.round(100 * Number(climaAtual.respostas) / ativos.length) : null
    },
    compliance: {
      dossie_incompleto: semDocCompleto,
      sem_aso: aso[0].n,
      sem_contrato_assinado: contratoNoDossie[0].n,
      experiencia_vencendo_30d: expVencendo.map(r => ({ nome: r.name, ate: r.prorrogacao_fim })),
      experiencia_vencida: expVencida.map(r => ({ nome: r.name, ate: r.prorrogacao_fim })),
      sem_vinculo: semVinculo.length
    }
  });
}));

// Data ISO somada de N dias, no fuso do Brasil.
function rhSomaDiasISO(iso, n) {
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

// ============================================================
// RH — custo real do colaborador
//
// Duas naturezas, tratadas de forma diferente de propósito:
//
//   O CUSTO DA EMPRESA é aritmética — provisões e percentuais fixos sobre a
//   remuneração. Sai com certeza, e é o número que interessa para orçar.
//
//   O SALÁRIO LÍQUIDO depende das tabelas de INSS e IRRF, que mudam todo ano.
//   Elas são DADO editável (erp_rh_encargos), e enquanto ninguém confirmar a
//   competência a tela mostra o líquido com aviso. Chutar faixa seria pior que
//   não mostrar: o número sai com cara de oficial e vira base de decisão.
//
// FGTS, INSS patronal e RAT incidem sobre remuneração + PROVISÕES (férias, o
// terço e o 13º), não só sobre o salário — é assim que o encargo de fato se
// acumula ao longo do ano, e é o que a tabela de referência da empresa faz.
// ============================================================
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;

async function rhEncargos() {
  const r = await query('SELECT * FROM erp_rh_encargos WHERE id=1');
  return r[0] || null;
}

// INSS progressivo: cada faixa incide só sobre a parte do salário dentro dela.
// Acima do teto a contribuição para de subir — é o que faz dois salários muito
// diferentes descontarem o mesmo valor.
function rhINSS(bruto, faixas) {
  let restante = Number(bruto) || 0, anterior = 0, total = 0;
  for (const f of faixas) {
    const teto = f.ate == null ? Infinity : Number(f.ate);
    const base = Math.min(restante, teto - anterior);
    if (base <= 0) break;
    total += base * (Number(f.aliquota) / 100);
    restante -= base; anterior = teto;
    if (restante <= 0) break;
  }
  return r2(total);
}

// O redutor da Lei 15.270/2025, em vigor desde 01/01/2026.
//
// O IRRF deixou de terminar na tabela progressiva. O imposto apurado por ela
// ainda passa por uma segunda etapa: quem ganha até o piso tem o imposto
// zerado, e daí até o teto a redução decresce em linha reta até sumir.
//
// Isso merece atenção porque é invisível na tabela. Atualizar as faixas para o
// ano novo — alíquotas, parcelas a deduzir, dependente, simplificado, tudo
// certo — não traz o redutor junto, e o líquido continua saindo errado para
// todo mundo que está na rampa. Foi assim aqui: a tabela estava correta e o
// IRRF saía R$ 103,92 acima do holerite.
//
// Dois detalhes que a lei fixa e são fáceis de errar: o valor que entra na
// fórmula é o RENDIMENTO TRIBUTÁVEL (o bruto, antes do INSS), não a base de
// cálculo; e a redução é limitada ao imposto apurado, nunca virando crédito.
function rhReducaoIRRF(rendimento, imposto, cfg) {
  const red = cfg && cfg.irrf_reducao;
  if (!red || !(Number(red.teto) > 0)) return 0;
  const rend = Number(rendimento) || 0;
  if (rend > Number(red.teto)) return 0;
  const bruta = rend <= Number(red.piso)
    ? Number(red.maxima) || 0
    : Number(red.constante) - Number(red.fator) * rend;
  return r2(Math.min(Math.max(0, bruta), Math.max(0, Number(imposto) || 0)));
}

// IRRF pelo modelo dedução-por-faixa: alíquota sobre a base menos a parcela a
// deduzir. A base é o bruto menos INSS e menos as deduções legais — ou menos o
// desconto simplificado, o que for MAIS VANTAJOSO para o colaborador, que é o
// que a lei manda aplicar. Sobre o resultado incide o redutor acima.
function rhIRRF(bruto, inss, dependentes, cfg) {
  const legais = inss + (Number(dependentes) || 0) * n(cfg.irrf_dependente);
  const base = Math.max(0, Number(bruto) - Math.max(legais, n(cfg.irrf_simplificado)));
  const faixas = Array.isArray(cfg.irrf_faixas) ? cfg.irrf_faixas : [];
  const f = faixas.find(x => x.ate == null || base <= Number(x.ate)) || faixas[faixas.length - 1];
  if (!f) return { imposto: 0, base: r2(base), aliquota: 0, tabela: 0, reducao: 0 };
  const tabela = r2(Math.max(0, base * (Number(f.aliquota) / 100) - Number(f.deducao || 0)));
  const reducao = rhReducaoIRRF(bruto, tabela, cfg);
  return { imposto: r2(tabela - reducao), base: r2(base), aliquota: Number(f.aliquota),
           tabela, reducao,
           usou_simplificado: n(cfg.irrf_simplificado) > legais };
}

function rhCustoDoVinculo(v, cfg, nDependentes) {
  if (!v || !cfg) return null;
  const salario = n(v.salario);
  const periculosidade = r2(salario * (n(v.periculosidade_pct) / 100));
  const bruto = r2(salario + periculosidade);

  const inss = rhINSS(bruto, Array.isArray(cfg.inss_faixas) ? cfg.inss_faixas : []);
  const irrf = rhIRRF(bruto, inss, nDependentes, cfg);
  const liquido = r2(bruto - inss - irrf.imposto);

  // Provisões: 1/12 por mês de férias e de 13º, mais o terço sobre as férias.
  const ferias = r2(bruto / 12);
  const terco = r2(ferias / 3);
  const decimo = r2(bruto / 12);
  const baseEncargos = r2(bruto + ferias + terco + decimo);

  const fgts = r2(baseEncargos * n(cfg.fgts_pct) / 100);
  const inssPatronal = r2(baseEncargos * n(cfg.inss_patronal_pct) / 100);
  const rat = r2(baseEncargos * n(cfg.rat_pct) / 100);
  const terceiros = r2(baseEncargos * n(cfg.terceiros_pct) / 100);

  // Benefícios não são encargo e não entram na base — são custo direto.
  // `beneficios_catalogo` (quando o chamador o preenche) é a soma do que a
  // pessoa recebe do catálogo de Benefícios — não tem histórico de vigência
  // como salário e vr_dia, então só entra na foto de HOJE, nunca em meses
  // passados calculados por `rhFinanceiroDoVinculo`.
  const beneficios = r2((n(v.vr_dia) + n(v.home_office_dia)) * 22 + n(v.beneficios_catalogo));

  const custoMensal = r2(bruto + ferias + terco + decimo + fgts + inssPatronal + rat + terceiros + beneficios);

  return {
    competencia: cfg.competencia, tabela_confirmada: cfg.confirmada === true,
    salario, periculosidade_pct: v.periculosidade_pct != null ? n(v.periculosidade_pct) : null,
    periculosidade, bruto,
    inss, irrf: irrf.imposto, irrf_base: irrf.base, irrf_aliquota: irrf.aliquota,
    irrf_tabela: irrf.tabela, irrf_reducao: irrf.reducao,
    irrf_simplificado: irrf.usou_simplificado === true,
    dependentes: Number(nDependentes) || 0, liquido,
    ferias, terco_ferias: terco, decimo_terceiro: decimo, base_encargos: baseEncargos,
    fgts, inss_patronal: inssPatronal, rat, terceiros,
    fgts_pct: n(cfg.fgts_pct), inss_patronal_pct: n(cfg.inss_patronal_pct),
    rat_pct: n(cfg.rat_pct), terceiros_pct: n(cfg.terceiros_pct),
    beneficios, beneficios_base_dias: 22,
    custo_mensal: custoMensal, custo_anual: r2(custoMensal * 12)
  };
}

// ------------------------------------------------------------
// Simulação de rescisão
// ------------------------------------------------------------
//
// Para que serve: decidir. A pergunta real não é "quanto ele recebe", é
// "quanto CUSTA cada saída possível" — por isso o resultado sai com todas as
// modalidades juntas, para comparar de um olhar.
//
// O que muda de uma modalidade para outra não é percentual, é DIREITO: justa
// causa tira o 13º e as férias proporcionais (Súmula 171 do TST), pedido de
// demissão mantém as duas mas ainda deve o aviso à empresa, e a multa do FGTS
// existe só na dispensa (40%) e no acordo do art. 484-A (20%).
//
// Simulação, não rescisão: nada aqui grava, e o número final depende de
// convenção coletiva, verbas variáveis e horas extras, que o sistema não tem.

const DIA_MS = 86400000;
const emDias = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
const emISO = ms => new Date(ms).toISOString().slice(0, 10);

// Ano completo de casa: o aniversário da admissão precisa ter PASSADO.
function rhAnosDeCasa(admissao, ate) {
  const [ay, am, ad] = String(admissao).slice(0, 10).split('-').map(Number);
  const [sy, sm, sd] = String(ate).slice(0, 10).split('-').map(Number);
  let anos = sy - ay;
  if (sm < am || (sm === am && sd < ad)) anos--;
  return Math.max(0, anos);
}

// Aviso prévio proporcional (Lei 12.506/2011): 30 dias, mais 3 por ano completo
// de serviço, travado em 90. A proporcionalidade é direito DO EMPREGADO — na
// demissão pedida a empresa só pode cobrar os 30 dias base.
function rhAvisoDias(admissao, ate) {
  return Math.min(30 + 3 * rhAnosDeCasa(admissao, ate), 90);
}

// As métricas de um vínculo, calculadas no SERVIDOR.
//
// Tempo de casa e aviso proporcional já viviam aqui, para a rescisão. Repetir a
// conta na tela criaria duas definições da mesma coisa, e o dia em que uma
// mudasse a outra ficaria para trás sem ninguém notar — foi assim que os
// motivos de desligamento viraram dois vocabulários. Uma definição só, e a tela
// só formata.
function rhMetricasVinculo(v) {
  if (!v || !v.admissao) return null;
  const dia = s => Math.round(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
  const hoje = hojeISO();
  const adm = String(v.admissao).slice(0, 10);
  const saida = v.desligamento ? String(v.desligamento).slice(0, 10) : null;
  const ate = saida || hoje;
  const termo = v.prorrogacao_fim || v.experiencia_fim || null;
  const termoISO = termo ? String(termo).slice(0, 10) : null;

  // No encerrado o tempo é o que foi; no aberto, o que já corre. O +1 conta o
  // dia da admissão: quem entra e sai no mesmo dia trabalhou um dia, não zero.
  const dias = Math.max(0, dia(ate) - dia(adm)) + (saida ? 1 : 0);
  const emExperiencia = !!(termoISO && ate <= termoISO);

  // O aviso prévio sai do MOTIVO, lido de RH_RESCISAO_MOTIVOS — a mesma tabela
  // que o quadro comparativo usa.
  //
  // Eu tinha exibido o proporcional da Lei 12.506 direto, e num contrato de
  // experiência encerrado no termo isso mostrava "aviso prévio devido: 30 dias"
  // ao lado de um comparativo que dizia zero, na mesma ficha. Aviso prévio é
  // instituto do contrato por prazo INDETERMINADO: no contrato a termo que
  // chega ao fim não há aviso, e na rescisão antecipada o que existe é o art.
  // 479, não aviso. Terceira vez que recalcular o que já existia produziu
  // contradição — a regra mora num lugar só, e este código lê de lá.
  const mot = saida ? RH_RESCISAO_MOTIVOS.find(m => m.cod === v.desligamento_tipo) : null;
  const base = rhAvisoDias(adm, ate);
  // Contrato ainda a termo não tem aviso a projetar: o que importa nele é o
  // termo, e o aviso só passa a existir quando vira prazo indeterminado.
  const avisoVale = saida ? !!(mot && mot.aviso !== 0) : !emExperiencia;

  return {
    admissao: adm, saida, referencia: ate, em_curso: !saida,
    dias, anos_completos: rhAnosDeCasa(adm, ate),
    aviso_aplicavel: avisoVale,
    // Proporcional cheio da Lei 12.506, antes da fração do motivo.
    aviso_base_dias: base,
    // O devido de fato: integral, metade no acordo, 30 dias fixos quando é o
    // colaborador que deve à empresa (pedido de demissão não é proporcional).
    aviso_dias: !avisoVale ? 0
      : !mot ? base
      : mot.aviso < 0 ? 30
      : Math.round(base * mot.aviso),
    aviso_de_quem: !avisoVale ? null : (mot && mot.aviso < 0 ? 'colaborador' : 'empresa'),
    fase: emExperiencia ? (v.prorrogacao_fim && termoISO === String(v.prorrogacao_fim).slice(0, 10)
      && v.experiencia_fim && ate > String(v.experiencia_fim).slice(0, 10) ? 'prorrogacao' : 'experiencia') : 'efetivo',
    termo_experiencia: termoISO,
    // Dias entre a referência e o termo: positivo no aberto é quanto falta;
    // no encerrado é quanto se antecipou, que é o que o art. 479 cobra.
    dias_ate_o_termo: termoISO && ate <= termoISO ? dia(termoISO) - dia(ate) : null,
    saiu_na_experiencia: !!(saida && emExperiencia),
    // Antecedência do aviso: distância entre comunicar e sair.
    aviso_antecedencia_dias: saida && v.desligamento_aviso_em
      ? Math.max(0, dia(saida) - dia(String(v.desligamento_aviso_em).slice(0, 10))) : null
  };
}

// Avos contados pela regra dos 15 dias: mês em que se trabalhou 15 dias ou mais
// conta inteiro; abaixo disso não conta.
function rhAvosNoAno(inicio, fim) {
  const ano = Number(String(fim).slice(0, 4));
  let avos = 0;
  for (let m = 1; m <= 12; m++) {
    const de = Math.max(Date.UTC(ano, m - 1, 1), emDias(inicio));
    const ate = Math.min(Date.UTC(ano, m, 0), emDias(fim));
    if (ate >= de && (ate - de) / DIA_MS + 1 >= 15) avos++;
  }
  return avos;
}

// Avos de férias do período aquisitivo EM CURSO — o que já venceu e não foi
// gozado é outro número, e o sistema não controla gozo: entra como parâmetro.
function rhAvosFerias(admissao, ate) {
  const [ay, am, ad] = String(admissao).slice(0, 10).split('-').map(Number);
  const anos = rhAnosDeCasa(admissao, ate);
  let avos = 0;
  for (let i = 0; i < 12; i++) {
    const de = Date.UTC(ay + anos, am - 1 + i, ad);
    const ate2 = Math.min(Date.UTC(ay + anos, am - 1 + i + 1, ad) - DIA_MS, emDias(ate));
    if (ate2 < de) break;
    if ((ate2 - de) / DIA_MS + 1 >= 15) avos++;
  }
  return Math.min(12, avos);
}

// As modalidades, e o que cada uma dá ou tira. `aviso` é a fração do aviso
// prévio devida PELA EMPRESA (negativa quando é o empregado que deve).
const RH_RESCISAO_MOTIVOS = [
  { cod: 'sem_justa_causa', nome: 'Dispensa sem justa causa', curto: 'Sem justa causa',
    aviso: 1, decimo: true, ferias_prop: true, multa_fgts: 40, saque_fgts: 100, projeta: true,
    nota: 'Aviso prévio proporcional indenizado, multa de 40% e saque integral do FGTS.' },
  { cod: 'pedido', nome: 'Pedido de demissão', curto: 'Pedido do colaborador',
    aviso: -1, decimo: true, ferias_prop: true, multa_fgts: 0, saque_fgts: 0, projeta: false,
    nota: 'O aviso é devido À empresa: se não for cumprido, desconta-se 30 dias. Sem multa e sem saque.' },
  { cod: 'justa_causa', nome: 'Dispensa por justa causa', curto: 'Justa causa',
    aviso: 0, decimo: false, ferias_prop: false, multa_fgts: 0, saque_fgts: 0, projeta: false,
    nota: 'Perde 13º e férias proporcionais (Súmula 171 do TST). Férias já VENCIDAS continuam devidas.',
    // A coluna mais barata é a de maior risco, e um quadro feito para decidir
    // não pode calar isso: revertida em juízo, ela volta a custar como dispensa
    // sem justa causa, com correção e honorários por cima.
    risco: 'É sempre a saída mais barata da tabela — e a de maior risco: exige motivo do art. 482 e prova. '
         + 'Revertida em juízo, volta a custar como dispensa sem justa causa, com correção por cima.' },
  { cod: 'acordo', nome: 'Acordo entre as partes (art. 484-A)', curto: 'Acordo',
    aviso: 0.5, decimo: true, ferias_prop: true, multa_fgts: 20, saque_fgts: 80, projeta: true,
    nota: 'Metade do aviso, multa de 20% e saque de 80%. Não dá direito ao seguro-desemprego.' },
  { cod: 'experiencia_fim', nome: 'Término normal da experiência', curto: 'Fim da experiência',
    aviso: 0, decimo: true, ferias_prop: true, multa_fgts: 0, saque_fgts: 100, projeta: false,
    so_experiencia: true,
    nota: 'Contrato chega ao termo: sem aviso e sem multa, mas com saque do FGTS.' },
  { cod: 'experiencia_antes', nome: 'Rescisão antecipada da experiência', curto: 'Antecipar experiência',
    aviso: 0, decimo: true, ferias_prop: true, multa_fgts: 40, saque_fgts: 100, projeta: false,
    so_experiencia: true, art479: true,
    nota: 'A empresa rompe antes do termo: deve metade dos salários do período que faltava (art. 479 da CLT).' }
];

// Uma modalidade. `base` traz o que não muda entre elas (bruto, datas, avos).
function rhRescisaoDe(mot, base, cfg, nDependentes) {
  const { bruto, admissao, saida, avisoDias, feriasVencidas, diaDoMes, diasRestantesExp } = base;
  const diario = bruto / 30;

  const saldoSalario = r2(diario * diaDoMes);

  // Aviso indenizado projeta o contrato para frente: os avos de 13º e de férias
  // são contados até o fim do aviso, não até o último dia trabalhado.
  const diasAviso = mot.aviso > 0 ? Math.round(avisoDias * mot.aviso) : 0;
  const avisoValor = mot.aviso > 0 ? r2(diario * diasAviso)
    : mot.aviso < 0 ? -r2(diario * 30) : 0;
  const dataBase = mot.projeta && diasAviso ? emISO(emDias(saida) + diasAviso * DIA_MS) : saida;

  const avosDecimo = mot.decimo ? rhAvosNoAno(admissao, dataBase) : 0;
  const decimo = r2(bruto / 12 * avosDecimo);

  const avosFerias = mot.ferias_prop ? rhAvosFerias(admissao, dataBase) : 0;
  const feriasProp = r2(bruto / 12 * avosFerias);
  const tercoProp = r2(feriasProp / 3);

  // Férias vencidas são devidas SEMPRE, justa causa inclusive.
  const feriasVenc = r2(bruto * feriasVencidas);
  const tercoVenc = r2(feriasVenc / 3);

  // Art. 479: metade do que o empregado receberia até o fim do contrato a termo.
  const indenizacao479 = mot.art479 ? r2(diario * diasRestantesExp / 2) : 0;

  // FGTS do mês incide sobre salário, 13º e aviso indenizado (Súmula 305 do
  // TST). Férias indenizadas e o terço são indenizatórios: não têm FGTS nem
  // contribuição previdenciária.
  const baseFgts = r2(saldoSalario + decimo + Math.max(0, avisoValor));
  const fgtsMes = r2(baseFgts * n(cfg.fgts_pct) / 100);
  const fgtsSaldo = r2(base.fgtsSaldo + fgtsMes);
  const multaFgts = r2(fgtsSaldo * mot.multa_fgts / 100);

  // Patronal e RAT só sobre o que é salário: saldo e 13º.
  const basePatronal = r2(saldoSalario + decimo);
  const inssPatronal = r2(basePatronal * n(cfg.inss_patronal_pct) / 100);
  const rat = r2(basePatronal * n(cfg.rat_pct) / 100);
  const terceiros = r2(basePatronal * n(cfg.terceiros_pct) / 100);

  // Descontos do colaborador. O 13º tem tributação própria, separada do salário
  // do mês — por isso as duas bases não se somam.
  const faixas = Array.isArray(cfg.inss_faixas) ? cfg.inss_faixas : [];
  const inssSalario = rhINSS(saldoSalario, faixas);
  const inssDecimo = rhINSS(decimo, faixas);
  const irrfSalario = rhIRRF(saldoSalario, inssSalario, nDependentes, cfg).imposto;
  const irrfDecimo = decimo ? rhIRRF(decimo, inssDecimo, nDependentes, cfg).imposto : 0;

  const bruta = r2(saldoSalario + Math.max(0, avisoValor) + decimo
    + feriasProp + tercoProp + feriasVenc + tercoVenc + indenizacao479);
  const legais = r2(inssSalario + inssDecimo + irrfSalario + irrfDecimo);

  // O aviso não cumprido desconta ATÉ ZERAR o que há a receber, e não além.
  // Sem essa trava, quem sai com pouco tempo de casa produz um "custo negativo"
  // -- e a tela sugeriria que a empresa GANHA com o pedido de demissão, quando
  // na verdade o que sobra vira cobrança à parte, que quase nunca se faz.
  const avisoDevido = Math.max(0, -avisoValor);
  const avisoDescontado = r2(Math.min(avisoDevido, Math.max(0, bruta - legais)));
  const avisoNaoAbsorvido = r2(avisoDevido - avisoDescontado);

  const descontos = r2(legais + avisoDescontado);
  const liquido = r2(bruta - descontos);

  // Custo da empresa: o que sai do caixa. O saque do FGTS não entra — já foi
  // depositado mês a mês; a multa sim, é dinheiro novo.
  const custo = r2(bruta + fgtsMes + multaFgts + inssPatronal + rat + terceiros - avisoDescontado);

  return {
    cod: mot.cod, nome: mot.nome, curto: mot.curto, nota: mot.nota, risco: mot.risco || null,
    saldo_salario: saldoSalario, saldo_dias: diaDoMes,
    aviso: avisoValor, aviso_dias: mot.aviso < 0 ? 30 : diasAviso, aviso_projetado: !!(mot.projeta && diasAviso),
    aviso_descontado: avisoDescontado, aviso_nao_absorvido: avisoNaoAbsorvido,
    decimo, decimo_avos: avosDecimo,
    ferias_prop: feriasProp, terco_prop: tercoProp, ferias_avos: avosFerias,
    ferias_vencidas: feriasVenc, terco_vencidas: tercoVenc,
    indenizacao_479: indenizacao479,
    bruta, inss: r2(inssSalario + inssDecimo), irrf: r2(irrfSalario + irrfDecimo),
    descontos, liquido,
    fgts_mes: fgtsMes, fgts_saldo: fgtsSaldo, multa_fgts: multaFgts, multa_fgts_pct: mot.multa_fgts,
    fgts_a_sacar: r2(fgtsSaldo * mot.saque_fgts / 100 + multaFgts), saque_fgts_pct: mot.saque_fgts,
    inss_patronal: inssPatronal, rat, terceiros,
    custo_empresa: custo
  };
}

// A simulação inteira: todas as modalidades cabíveis na data pedida.
function rhRescisaoDoVinculo(v, cfg, opcoes) {
  if (!v || !cfg || !v.admissao) return null;
  const o = opcoes || {};
  const saida = String(o.saida || new Date().toISOString().slice(0, 10)).slice(0, 10);
  if (saida < String(v.admissao).slice(0, 10)) return null;

  const bruto = r2(n(v.salario) * (1 + n(v.periculosidade_pct) / 100));
  const anos = rhAnosDeCasa(v.admissao, saida);
  const meses = Math.max(1, Math.round((emDias(saida) - emDias(v.admissao)) / DIA_MS / 30.44));

  // Saldo do FGTS: o sistema não guarda o extrato da Caixa. Na falta dele,
  // estima 8% do bruto ATUAL por mês de contrato — serve para ordem de
  // grandeza, e é por isso que o campo é editável na tela.
  const fgtsSaldo = o.fgts_saldo != null && o.fgts_saldo !== ''
    ? r2(Number(o.fgts_saldo))
    : r2(bruto * n(cfg.fgts_pct) / 100 * meses);

  // Termo do contrato de experiência: a prorrogação, quando houver.
  const termo = v.prorrogacao_fim || v.experiencia_fim || null;
  const emExperiencia = !!(termo && saida < String(termo).slice(0, 10));

  const base = {
    bruto, admissao: String(v.admissao).slice(0, 10), saida,
    avisoDias: rhAvisoDias(v.admissao, saida),
    feriasVencidas: Math.max(0, Number(o.ferias_vencidas) || 0),
    diaDoMes: Math.min(30, Number(saida.slice(8, 10))),
    diasRestantesExp: emExperiencia ? (emDias(termo) - emDias(saida)) / DIA_MS : 0,
    fgtsSaldo
  };

  const nDep = Number(o.dependentes) || 0;
  const motivos = RH_RESCISAO_MOTIVOS.filter(m => !m.so_experiencia || emExperiencia);

  return {
    saida, admissao: base.admissao, bruto,
    anos_de_casa: anos, meses_de_casa: meses,
    aviso_dias: base.avisoDias, ferias_vencidas_periodos: base.feriasVencidas,
    fgts_saldo_base: fgtsSaldo, fgts_estimado: o.fgts_saldo == null || o.fgts_saldo === '',
    em_experiencia: emExperiencia, termo_experiencia: emExperiencia ? String(termo).slice(0, 10) : null,
    competencia: cfg.competencia, tabela_confirmada: cfg.confirmada === true,
    dependentes: nDep,
    modalidades: motivos.map(m => rhRescisaoDe(m, base, cfg, nDep))
  };
}

// O destino de uma viagem mora no jsonb `destinos`; a coluna `destino` é legado
// e vem nula. Uma definição só, porque a ficha e o histórico leem o mesmo dado.
const rhDestinoDe = s => {
  const lista = Array.isArray(s.destinos) ? s.destinos : [];
  const txt = lista.filter(d => d && d.municipio).map(d => `${d.municipio}/${d.uf || ''}`.replace(/\/$/, ''));
  return txt.length ? txt.join(', ') : (s.destino || null);
};

// ------------------------------------------------------------
// Histórico financeiro do colaborador
// ------------------------------------------------------------
//
// O que é, e o que NÃO é: o sistema não tem folha de pagamento. Não existe
// lançamento dizendo "em maio pagamos tanto". O que existe é o contrato, com a
// remuneração e as datas — e é dele que este histórico é RECONSTITUÍDO, mês a
// mês, usando o mesmo cálculo da aba Vínculo.
//
// Isso torna a reconstituição exata enquanto a remuneração for a que está
// registrada; por isso as vigências (erp_rh_salario_hist) existem: cada mês usa
// o valor que valia NAQUELE mês, não o de hoje.
//
// Ao lado dela ficam os movimentos REGISTRADOS — viáticos, reembolso de
// quilometragem, treinamentos, equipamentos. Esses têm data e valor de verdade.
// A tela mantém os dois separados, porque têm confiabilidades diferentes.

// A vigência em força numa data: a última que começou até ali.
function rhVigenciaEm(vigencias, dataISO) {
  let achada = null;
  for (const v of vigencias) if (String(v.vigencia_inicio).slice(0, 10) <= dataISO) achada = v;
  return achada;
}

// Um vínculo, mês a mês. Mês incompleto (o da admissão, o do desligamento e o
// corrente) entra proporcional aos dias — inclusive no INSS e no IRRF, que
// incidem sobre o bruto menor, como de fato acontece.
function rhFinanceiroDoVinculo(v, vigencias, cfg, nDep, ateISO) {
  const inicio = String(v.admissao).slice(0, 10);
  const fim = v.desligamento ? String(v.desligamento).slice(0, 10) : ateISO;
  if (!inicio || fim < inicio) return [];

  const meses = [];
  let ano = Number(inicio.slice(0, 4)), mes = Number(inicio.slice(5, 7));
  for (let guarda = 0; guarda < 720; guarda++) {          // 60 anos: trava contra laço infinito
    const priDia = Date.UTC(ano, mes - 1, 1), ultDia = Date.UTC(ano, mes, 0);
    const de = Math.max(priDia, emDias(inicio));
    const ate = Math.min(ultDia, emDias(fim));
    if (de > emDias(fim)) break;

    const diasNoMes = (ultDia - priDia) / DIA_MS + 1;
    const dias = (ate - de) / DIA_MS + 1;
    const fator = Math.min(1, dias / diasNoMes);

    // A remuneração do mês é a que valia no ÚLTIMO dia trabalhado dele. Regra
    // simples e dita em voz alta: reajuste no meio do mês vale para o mês todo.
    const vig = rhVigenciaEm(vigencias, emISO(ate)) || v;
    const c = rhCustoDoVinculo({
      salario: n(vig.salario) * fator,
      periculosidade_pct: vig.periculosidade_pct,
      vr_dia: n(vig.vr_dia) * fator,
      home_office_dia: n(vig.home_office_dia) * fator
    }, cfg, nDep);

    if (c) meses.push({
      mes: ano + '-' + String(mes).padStart(2, '0'),
      vinculo_id: v.id, dias, dias_no_mes: diasNoMes, parcial: fator < 1,
      salario_vigente: r2(n(vig.salario)),
      bruto: c.bruto, inss: c.inss, irrf: c.irrf, liquido: c.liquido,
      provisoes: r2(c.ferias + c.terco_ferias + c.decimo_terceiro),
      encargos: r2(c.fgts + c.inss_patronal + c.rat + c.terceiros),
      beneficios: c.beneficios, custo: c.custo_mensal
    });

    if (ultDia >= emDias(fim)) break;
    mes++; if (mes > 12) { mes = 1; ano++; }
  }
  return meses;
}

function rhSomar(lista, campos) {
  const t = {};
  for (const c of campos) t[c] = r2(lista.reduce((s, x) => s + n(x[c]), 0));
  return t;
}

const RH_FIN_CAMPOS = ['bruto', 'inss', 'irrf', 'liquido', 'provisoes', 'encargos', 'beneficios', 'custo'];

// Formato curto, para a coluna de detalhe.
const brlSeco = v => 'R$ ' + n(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---- O que foi LANÇADO em Contas a Pagar ----
//
// A folha é lançada título a título, um por pessoa por mês, e a pessoa entra
// como fornecedor. `erp_suppliers.colaborador_id` faz a ponte.
//
// Isto aqui é a fonte de VERDADE do que saiu do caixa. A reconstituição do
// contrato continua ao lado porque responde outra pergunta -- quanto o contrato
// prevê, e quanto custa com encargos, que os títulos não mostram. As duas juntas
// deixam a divergência à vista.
const RH_PAG_CLASSE = {
  'Folha de Pagamento': 'folha',
  'RH / Benefícios': 'beneficio',
  'Reembolso de Despesas': 'reembolso'
};
// Viático já vem da sua própria origem, com liberado e devolvido. Ler também o
// título seria contar o mesmo dinheiro duas vezes.
const RH_PAG_IGNORAR = ['Viáticos', 'Repasse de Viáticos'];

// A competência é o MÊS DO VENCIMENTO, não o que está escrito na descrição:
// "Salário - Maio 2026" vence em 29/05, e a base tem um "Jullho" digitado
// errado. Data é dado; descrição é texto livre.
async function rhPagamentosDoColaborador(id) {
  const rows = await query(`
    SELECT to_char(p.due_date, 'YYYY-MM') AS mes, p.category, p.description,
           p.amount, p.status, p.due_date, p.payment_date
      FROM erp_payables p
      JOIN erp_suppliers s ON s.id = p.supplier_id
     WHERE s.colaborador_id = $1 AND NOT (p.category = ANY($2::text[]))
     ORDER BY p.due_date`, [id, RH_PAG_IGNORAR]);

  const porMes = new Map();
  for (const r of rows) {
    if (!porMes.has(r.mes)) porMes.set(r.mes, {
      mes: r.mes, folha: 0, beneficio: 0, reembolso: 0, outros: 0,
      pago: 0, aberto: 0, total: 0, titulos: 0, detalhe: []
    });
    const m = porMes.get(r.mes);
    const v = n(r.amount);
    m[RH_PAG_CLASSE[r.category] || 'outros'] += v;
    m[r.status === 'pago' ? 'pago' : 'aberto'] += v;
    m.total += v; m.titulos++;
    m.detalhe.push(`${r.description} — ${brlSeco(v)}${r.status === 'pago' ? '' : ' (em aberto)'}`);
  }
  for (const m of porMes.values())
    for (const c of ['folha', 'beneficio', 'reembolso', 'outros', 'pago', 'aberto', 'total']) m[c] = r2(m[c]);

  // Devolve os dois recortes da MESMA leitura: o mês a mês para a tabela de
  // cima, e o título a título para o histórico. Duas consultas ao mesmo dado
  // seria só uma chance a mais de elas divergirem.
  return {
    meses: [...porMes.values()].sort((a, b) => (a.mes < b.mes ? -1 : 1)),
    lancamentos: rows.map(r => ({
      data: String(r.payment_date || r.due_date).slice(0, 10),
      natureza: RH_PAG_CLASSE[r.category] || 'outros',
      tipo: RH_PAG_TIPO[r.category] || r.category,
      descricao: r.description || r.category,
      detalhe: r.status === 'pago'
        ? (r.payment_date ? 'pago em ' + rhDataBR(r.payment_date) : 'pago')
        : 'vence em ' + rhDataBR(r.due_date),
      pendente: r.status !== 'pago',
      valor: r2(n(r.amount)), ref: 'titulo:' + r.category + ':' + r.description
    }))
  };
}

// O rótulo que a tela mostra para cada categoria de título.
const RH_PAG_TIPO = {
  'Folha de Pagamento': 'Salário',
  'RH / Benefícios': 'Benefício',
  'Reembolso de Despesas': 'Reembolso'
};

// ---- Movimentos de verdade: têm data, valor e origem ----
//
// Três naturezas, que a tela não pode misturar:
//   reembolso     -- dinheiro DELE, devolvendo o que gastou do próprio bolso;
//   adiantamento  -- dinheiro da empresa que passou pela mão dele, líquido do
//                    que voltou (não é renda, mas é caixa que saiu);
//   investimento  -- gasto COM ele, que nunca passou pela mão dele.
async function rhMovimentosDoColaborador(id, lancamentos) {
  // Os títulos de Contas a Pagar entram na MESMA linha do tempo dos viáticos e
  // treinamentos. O histórico é um só: separar por origem obrigaria o leitor a
  // juntar de cabeça o que aconteceu em cada mês.
  const mov = (lancamentos || []).slice();

  const viaticos = await query(
    `SELECT id, data_inicio, created_at, destino, destinos, status,
            COALESCE(valor_liberado,0) AS liberado, COALESCE(valor_devolvido,0) AS devolvido
       FROM erp_viaticos_solicitacoes
      WHERE colaborador_id=$1 AND COALESCE(valor_liberado,0) <> 0`, [id]);
  for (const s of viaticos) {
    const liquido = r2(n(s.liberado) - n(s.devolvido));
    mov.push({
      data: String(s.data_inicio || s.created_at).slice(0, 10),
      natureza: 'adiantamento', tipo: 'Viático',
      descricao: rhDestinoDe(s) || 'Viagem a serviço',
      detalhe: `liberado ${brlSeco(s.liberado)}` + (n(s.devolvido) ? `, devolveu ${brlSeco(s.devolvido)}` : ''),
      valor: liquido, ref: 'viatico:' + s.id
    });
  }

  const kms = await query(
    `SELECT k.id, k.decidido_em, k.created_at, k.valor_reembolso, k.km_rodado, s.destino, s.destinos
       FROM erp_viaticos_km k JOIN erp_viaticos_solicitacoes s ON s.id = k.solicitacao_id
      WHERE s.colaborador_id=$1 AND k.status='aprovado'`, [id]);
  for (const k of kms) mov.push({
    data: String(k.decidido_em || k.created_at).slice(0, 10),
    natureza: 'reembolso', tipo: 'Quilometragem',
    descricao: rhDestinoDe(k) || 'Uso de veículo próprio',
    detalhe: `${n(k.km_rodado).toLocaleString('pt-BR')} km`,
    valor: r2(n(k.valor_reembolso)), ref: 'km:' + k.id
  });

  const trein = await query(
    `SELECT id, titulo, instituicao, custo, concluido_em, created_at
       FROM erp_rh_treinamentos WHERE colaborador_id=$1 AND COALESCE(custo,0) <> 0`, [id]);
  for (const t of trein) mov.push({
    data: String(t.concluido_em || t.created_at).slice(0, 10),
    natureza: 'investimento', tipo: 'Treinamento',
    descricao: t.titulo || 'Treinamento', detalhe: t.instituicao || '',
    valor: r2(n(t.custo)), ref: 'treino:' + t.id
  });

  const equip = await query(
    `SELECT m.id, m.data, m.tipo, m.valor_total, m.status, i.nome
       FROM erp_estoque_movimentos m JOIN erp_estoque_itens i ON i.id = m.item_id
      WHERE m.colaborador_id=$1 AND COALESCE(m.valor_total,0) <> 0`, [id]);
  for (const e of equip) mov.push({
    data: String(e.data).slice(0, 10),
    natureza: 'investimento', tipo: 'Equipamento',
    descricao: e.nome || 'Item de estoque', detalhe: e.status || e.tipo || '',
    valor: r2(n(e.valor_total)), ref: 'estoque:' + e.id
  });

  mov.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
  return mov;
}

// ---- Ficha completa para impressão ----
//
// Endpoint próprio, e não um "?completo=1" no GET da ficha: a tela carrega
// aquele a cada troca de aba, e pendurar nele viáticos, quilometragem e
// treinamentos pagaria seis consultas a mais em toda navegação.
//
// A redação por permissão é a MESMA da tela (rhFiltrar, rhVeSensivel,
// rhVeRemuneracao). Aqui ela importa mais: o PDF é um arquivo que sai do
// sistema e circula — o que a tela esconde não pode reaparecer impresso.
app.get('/api/rh/colaboradores/:id/ficha', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query('SELECT * FROM erp_colaboradores WHERE id=$1', [id]);
  if (!rows.length) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  const colab = rows[0];
  const hoje = hojeISO();
  const verRemun = rhVeRemuneracao(req.user) || rhEhProprio(req.user, colab);
  const verSens = rhVeSensivel(req.user) || rhEhProprio(req.user, colab);
  const podeDossie = await podeVerDossieRH(req.user, id);

  // Quem registrou o desligamento vem junto: "registrado por ID 3" não é
  // histórico para ninguém ler, e o log de auditoria é outro lugar.
  const vinculos = await query(
    `SELECT v.*, u.name AS desligamento_registrado_nome
       FROM erp_rh_vinculos v
       LEFT JOIN erp_users u ON u.id = v.desligamento_registrado_por
      WHERE v.colaborador_id=$1 ORDER BY v.admissao DESC`, [id]);
  const dependentes = verSens
    ? await query('SELECT * FROM erp_rh_dependentes WHERE colaborador_id=$1 ORDER BY data_nascimento', [id]) : [];
  const anexos = podeDossie
    ? await query(`SELECT id, doc_tipo, file_name, byte_size, created_at FROM erp_attachments
                    WHERE entity_type='rh_doc' AND entity_id=$1 ORDER BY created_at DESC`, [id]) : [];
  const treinos = await query(
    'SELECT * FROM erp_rh_treinamentos WHERE colaborador_id=$1 ORDER BY concluido_em DESC NULLS LAST', [id]);
  // `destino` é a coluna antiga e está nula em tudo que foi criado pelo fluxo
  // atual: o destino de verdade mora em `destinos` (jsonb), que aceita mais de
  // um município. Montar aqui, e não na tela, mantém o PDF e a lista iguais.
  const viagens = await query(`
    SELECT s.id, s.ordem_trabalho, s.destino, s.destinos, s.data_inicio, s.data_fim, s.status,
           s.valor_solicitado, s.valor_liberado, s.valor_devolvido, s.valor_pendencia,
           COALESCE((SELECT SUM(d.valor) FROM erp_viaticos_despesas d WHERE d.solicitacao_id=s.id),0) AS comprovado
      FROM erp_viaticos_solicitacoes s WHERE s.colaborador_id=$1 ORDER BY s.data_inicio DESC`, [id]);
  const kms = await query(`
    SELECT k.km_rodado, k.valor_reembolso, k.modelo, k.status
      FROM erp_viaticos_km k JOIN erp_viaticos_solicitacoes s ON s.id = k.solicitacao_id
     WHERE s.colaborador_id=$1`, [id]);

  // ---------- métricas ----------
  const vinculoAtual = vinculos.find(v => !v.desligamento) || vinculos[0] || null;
  const diasEntre = (a, b) => (!a || !b ? null :
    Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 86400000));
  const idade = (() => {
    if (!colab.data_nascimento) return null;
    const [a, m, d] = String(colab.data_nascimento).slice(0, 10).split('-').map(Number);
    const [ha, hm, hd] = hoje.split('-').map(Number);
    return ha - a - ((hm < m || (hm === m && hd < d)) ? 1 : 0);
  })();
  // Tempo de casa soma TODAS as passagens, não só a atual: quem saiu e voltou
  // tem duas linhas, e contar só a última esconderia metade da história.
  const tempoCasaDias = vinculos.reduce((s, v) =>
    s + (diasEntre(v.admissao, v.desligamento || hoje) || 0), 0);

  const checklist = rhChecklist(colab, anexos);
  const somaViagens = campo => viagens.reduce((s, v) => s + n(v[campo]), 0);
  const solicitado = somaViagens('valor_solicitado'), comprovado = somaViagens('comprovado');
  const kmAprovado = kms.filter(k => k.status === 'aprovado');

  const metricas = {
    idade,
    tempo_casa_dias: vinculos.length ? tempoCasaDias : null,
    passagens: vinculos.length,
    experiencia_fim: vinculoAtual && vinculoAtual.prorrogacao_fim ? vinculoAtual.prorrogacao_fim : null,
    experiencia_dias_restantes: vinculoAtual && vinculoAtual.prorrogacao_fim
      ? diasEntre(hoje, vinculoAtual.prorrogacao_fim) : null,
    documentacao: {
      entregues: checklist.filter(x => x.ok).length, total: checklist.length,
      faltantes: checklist.filter(x => !x.ok).map(x => x.nome)
    },
    dependentes: dependentes.length,
    viaticos: {
      viagens: viagens.length,
      solicitado, comprovado,
      devolvido: somaViagens('valor_devolvido'),
      pendencia: somaViagens('valor_pendencia'),
      // Só faz sentido com liberado > 0: dividir por zero daria Infinity, e
      // "0% comprovado" numa viagem sem dinheiro liberado seria acusação falsa.
      taxa_comprovacao: somaViagens('valor_liberado') > 0
        ? Math.round(100 * comprovado / somaViagens('valor_liberado')) : null
    },
    quilometragem: {
      registros: kms.length,
      km_rodados: Math.round(kms.reduce((s, k) => s + n(k.km_rodado), 0) * 10) / 10,
      ressarcido: Math.round(kmAprovado.reduce((s, k) => s + n(k.valor_reembolso), 0) * 100) / 100
    },
    desenvolvimento: {
      registros: treinos.length,
      horas: Math.round(treinos.reduce((s, t) => s + n(t.carga_horaria), 0) * 10) / 10,
      investimento: verRemun ? Math.round(treinos.reduce((s, t) => s + n(t.custo), 0) * 100) / 100 : null,
      certificacoes_vencidas: treinos.filter(t => t.validade && String(t.validade).slice(0, 10) < hoje).length
    },
    // O custo completo (liquido, provisoes e encargos) vem de rhCustoDoVinculo,
    // a MESMA funcao que a aba Vinculo usa -- os dois nao podem divergir. O
    // catalogo de beneficios entra do mesmo jeito que entra la, senao os dois
    // custos "iguais" divergiriam bem aqui.
    custo_mensal: verRemun && vinculoAtual && !vinculoAtual.desligamento
      ? rhCustoDoVinculo({
          ...vinculoAtual,
          beneficios_catalogo: ((await query(
            `SELECT COALESCE(sum(b.custo_empresa), 0) AS n FROM erp_rh_beneficio_colab bc
               JOIN erp_rh_beneficios b ON b.id = bc.beneficio_id
              WHERE bc.colaborador_id=$1 AND bc.ate IS NULL AND b.ativo = true`, [id]))[0] || {}).n || 0
        }, await rhEncargos(), dependentes.filter(d => d.irrf).length)
      : null
  };

  res.json({
    gerado_em: hoje,
    colaborador: rhFiltrar(colab, req.user, colab),
    // As métricas vão DEPOIS do filtro: elas não têm remuneração dentro, e
    // calcular antes faria rhFiltrar podá-las junto por não conhecer o campo.
    vinculos: vinculos.map(v => ({ ...rhFiltrar(v, req.user, colab), metricas: rhMetricasVinculo(v) })),
    dependentes, dossie: anexos, checklist,
    treinamentos: treinos.map(t => (verRemun ? t : { ...t, custo: null })),
    viagens: viagens.map(v => ({ ...v, destino: rhDestinoDe(v), valor_solicitado: n(v.valor_solicitado),
      valor_liberado: n(v.valor_liberado), valor_devolvido: n(v.valor_devolvido),
      valor_pendencia: n(v.valor_pendencia), comprovado: n(v.comprovado) })),
    metricas,
    pode: { sensivel: verSens, remuneracao: verRemun, dossie: podeDossie }
  });
}));

// ---- Tabela de encargos ----
// Ler exige ver remuneração; editar exige editar RH. São as faixas que definem
// o líquido de todo mundo — não é configuração de tela.
app.get('/api/rh/encargos', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  if (!rhVeRemuneracao(req.user)) return res.status(403).json({ error: 'Exige a permissão “RH · remuneração e benefícios”.' });
  const c = await rhEncargos();
  if (!c) return res.status(404).json({ error: 'Tabela de encargos não configurada.' });
  res.json({ ...c, irrf_dependente: n(c.irrf_dependente), irrf_simplificado: n(c.irrf_simplificado),
    fgts_pct: n(c.fgts_pct), inss_patronal_pct: n(c.inss_patronal_pct),
    rat_pct: n(c.rat_pct), terceiros_pct: n(c.terceiros_pct) });
}));

// A calculadora recebe o líquido desejado; `rhCustoDoVinculo` só sabe ir de
// bruto para líquido. As faixas de INSS/IRRF são em degrau, então não existe
// fórmula fechada para inverter — mas o líquido cresce (nunca cai) conforme o
// salário sobe, porque nenhuma alíquota chega a 100%. Isso garante que a busca
// binária converge, e ela chama a MESMA `rhCustoDoVinculo` de sempre — não há
// uma segunda conta de INSS/IRRF só para a calculadora.
function rhBrutoAPartirDoLiquido(liquidoAlvo, cfg, nDependentes, periculosidadePct) {
  const alvo = Math.max(0, Number(liquidoAlvo) || 0);
  const custoDe = salario => rhCustoDoVinculo({ salario, periculosidade_pct: periculosidadePct }, cfg, nDependentes);
  let lo = 0, hi = Math.max(alvo * 2, 1000);
  for (let i = 0; i < 40 && custoDe(hi).liquido < alvo; i++) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const meio = (lo + hi) / 2;
    if (custoDe(meio).liquido < alvo) lo = meio; else hi = meio;
  }
  return custoDe(r2((lo + hi) / 2));
}

// ---- Calculadora salarial ----
// Mesmo cálculo do "Custo do Vínculo" (mesma tabela de encargos, mesmas
// faixas), só que sem exigir um colaborador cadastrado — para simular ANTES
// de abrir uma vaga ou fazer uma proposta. Aceita `liquido` (acha o bruto por
// aproximação) ou `salario` (calcula direto, como o Custo do Vínculo).
app.get('/api/rh/calculadora-salarial', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  if (!rhVeRemuneracao(req.user)) return res.status(403).json({ error: 'Exige a permissão “RH · remuneração e benefícios”.' });
  const cfg = await rhEncargos();
  if (!cfg) return res.status(404).json({ error: 'Tabela de encargos não configurada.' });

  const dependentes = Math.max(0, Math.trunc(n(req.query.dependentes)));
  const periculosidade_pct = Math.max(0, n(req.query.periculosidade_pct));
  const temLiquido = req.query.liquido !== undefined && req.query.liquido !== '';
  const temSalario = req.query.salario !== undefined && req.query.salario !== '';
  if (!temLiquido && !temSalario) return res.status(400).json({ error: 'Informe o salário líquido desejado ou o salário bruto (base).' });

  let custo;
  if (temLiquido) {
    const liquido = Number(req.query.liquido);
    if (!(liquido > 0)) return res.status(400).json({ error: 'Informe um salário líquido maior que zero.' });
    custo = rhBrutoAPartirDoLiquido(liquido, cfg, dependentes, periculosidade_pct);
    custo.liquido_alvo = r2(liquido);
  } else {
    const salario = Number(req.query.salario);
    if (!(salario > 0)) return res.status(400).json({ error: 'Informe um salário maior que zero.' });
    custo = rhCustoDoVinculo({ salario, periculosidade_pct }, cfg, dependentes);
  }
  res.json(custo);
}));

app.put('/api/rh/encargos', requireAuth, requireEdit('rh'), h(async (req, res) => {
  if (!rhVeRemuneracao(req.user)) return res.status(403).json({ error: 'Exige a permissão “RH · remuneração e benefícios”.' });
  const b = req.body;
  const competencia = sanitize(b.competencia);
  if (!competencia) return res.status(400).json({ error: 'Informe a competência da tabela (ex.: 2026).' });

  // As faixas são o coração do cálculo: entram conferidas ou não entram.
  const faixasINSS = Array.isArray(b.inss_faixas) ? b.inss_faixas : null;
  if (!faixasINSS || !faixasINSS.length) return res.status(400).json({ error: 'Informe as faixas do INSS.' });
  for (const f of faixasINSS) {
    if (!(Number(f.ate) > 0) || !(Number(f.aliquota) >= 0)) {
      return res.status(400).json({ error: 'Cada faixa do INSS precisa de um teto e uma alíquota.' });
    }
  }
  // Progressivo só faz sentido com os tetos em ordem crescente; fora de ordem,
  // o cálculo para na primeira faixa e o desconto sai menor que o devido.
  for (let i = 1; i < faixasINSS.length; i++) {
    if (Number(faixasINSS[i].ate) <= Number(faixasINSS[i - 1].ate)) {
      return res.status(400).json({ error: 'As faixas do INSS precisam estar em ordem crescente de teto.' });
    }
  }
  const faixasIRRF = Array.isArray(b.irrf_faixas) ? b.irrf_faixas : null;
  if (!faixasIRRF || !faixasIRRF.length) return res.status(400).json({ error: 'Informe as faixas do IRRF.' });
  if (faixasIRRF[faixasIRRF.length - 1].ate != null) {
    return res.status(400).json({ error: 'A última faixa do IRRF não tem teto — deixe o campo vazio.' });
  }
  const pct = (v, padrao) => (v === undefined || v === '' || !isFinite(Number(v)) ? padrao : Number(v));

  // O redutor é opcional: teto zerado (ou ausente) significa "não existe
  // redutor nesta competência", que é a regra até 2025. Com teto, a rampa
  // precisa ser uma rampa — piso abaixo do teto, ou a fórmula não descreve
  // nada e o desconto sairia de qualquer jeito.
  const red = b.irrf_reducao && typeof b.irrf_reducao === 'object' ? b.irrf_reducao : {};
  const reducao = Number(red.teto) > 0
    ? { piso: pct(red.piso, 0), teto: Number(red.teto), maxima: pct(red.maxima, 0),
        constante: pct(red.constante, 0), fator: pct(red.fator, 0) }
    : {};
  if (reducao.teto != null && !(reducao.piso < reducao.teto)) {
    return res.status(400).json({ error: 'No redutor do IRRF, o piso precisa ser menor que o teto.' });
  }

  await query(
    `UPDATE erp_rh_encargos SET competencia=$1, confirmada=$2, inss_faixas=$3, irrf_faixas=$4,
        irrf_dependente=$5, irrf_simplificado=$6, fgts_pct=$7, inss_patronal_pct=$8,
        rat_pct=$9, terceiros_pct=$10, irrf_reducao=$11,
        atualizado_em=now(), atualizado_por=$12 WHERE id=1`,
    [competencia, b.confirmada === true, JSON.stringify(faixasINSS), JSON.stringify(faixasIRRF),
     pct(b.irrf_dependente, 189.59), pct(b.irrf_simplificado, 607.20), pct(b.fgts_pct, 8),
     pct(b.inss_patronal_pct, 20), pct(b.rat_pct, 1), pct(b.terceiros_pct, 0),
     JSON.stringify(reducao), req.user.id]);
  res.json({ ok: true });
}));

// ---- Desligar e arquivar ----
// Arquivar é o caminho normal para quem saiu: preserva vínculo, dossiê e
// histórico, e tira a pessoa de todas as listas. Excluir apaga tudo.
//
// O ato é um só — desliga, registra e arquiva — porque separar em dois botões
// deixa existir o estado incoerente: fora das listas mas ainda "empregado" para
// headcount e folha, ou desligado e ainda aparecendo como gente da casa. O que
// NÃO entra aqui é dinheiro: os valores da rescisão vêm da contabilidade e
// entram em Contas a Pagar no nome do colaborador.
app.post('/api/rh/colaboradores/:id/arquivar', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const r = await query('SELECT id, name, arquivado_em FROM erp_colaboradores WHERE id=$1', [id]);
  if (!r.length) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  if (r[0].arquivado_em) return res.status(409).json({ error: 'Este colaborador já está arquivado.' });

  const aberto = await query(
    'SELECT id, admissao FROM erp_rh_vinculos WHERE colaborador_id=$1 AND desligamento IS NULL', [id]);
  const dataSaida = isDate(req.body.desligamento) ? req.body.desligamento : hojeISO();
  const tipo = sanitize(req.body.desligamento_tipo) || null;
  const aviso = sanitize(req.body.desligamento_aviso) || null;
  const avisoEm = isDate(req.body.desligamento_aviso_em) ? req.body.desligamento_aviso_em : null;

  // Arquivar com vínculo aberto deixaria a pessoa fora das listas mas "empregada"
  // para o cálculo de headcount e de folha. Fecha-se o vínculo junto.
  if (aberto.length) {
    // As validações valem só quando há contrato a encerrar. Arquivar candidato
    // que nunca foi contratado não tem motivo de saída para informar.
    if (!tipo) return res.status(400).json({ error: 'Informe o motivo do desligamento.' });
    if (!RH_DESLIGAMENTO_TIPOS.includes(tipo)) {
      return res.status(400).json({ error: 'Motivo de desligamento desconhecido.' });
    }
    if (aviso && !RH_DESLIGAMENTO_AVISOS.includes(aviso)) {
      return res.status(400).json({ error: 'Situação do aviso prévio desconhecida.' });
    }
    // Saída antes da admissão vira tempo de casa negativo e contamina turnover,
    // tempo médio de permanência e o histórico do colaborador de uma vez.
    const adm = String(aberto[0].admissao).slice(0, 10);
    if (dataSaida < adm) {
      return res.status(400).json({ error: `A saída (${dataSaida}) não pode ser anterior à admissão (${adm}).` });
    }
    if (avisoEm && avisoEm > dataSaida) {
      return res.status(400).json({ error: 'O aviso não pode ser comunicado depois da data de saída.' });
    }
    await query(
      `UPDATE erp_rh_vinculos SET desligamento=$1, desligamento_tipo=$2, desligamento_motivo=$3,
          desligamento_aviso=$4, desligamento_aviso_em=$5, desligamento_obs=$6,
          desligamento_registrado_em=now(), desligamento_registrado_por=$7, updated_at=now()
        WHERE id=$8`,
      [dataSaida, tipo, sanitize(req.body.motivo) || null, aviso, avisoEm,
       sanitize(req.body.observacao) || null, req.user.id, aberto[0].id]);
    // A saída da empresa é a saída do benefício também — sem isso, o TotalPass
    // de alguém desligado continuaria "em vigor" no ERP pra sempre, contando
    // no custo de pessoal de quem nem trabalha mais aqui.
    await query(
      'UPDATE erp_rh_beneficio_colab SET ate=$1 WHERE colaborador_id=$2 AND ate IS NULL', [dataSaida, id]);
  }
  await query(
    `UPDATE erp_colaboradores SET arquivado_em=now(), arquivado_por=$1, arquivado_motivo=$2, ativo=false WHERE id=$3`,
    [req.user.id, sanitize(req.body.motivo) || null, id]);
  res.json({ ok: true, vinculo_fechado: aberto.length > 0, desligamento: dataSaida });
}));

app.post('/api/rh/colaboradores/:id/desarquivar', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  // Desarquivar NÃO reabre o vínculo: quem volta à empresa entra por uma
  // admissão nova, e o vínculo anterior fica no histórico onde deve ficar.
  await query(
    `UPDATE erp_colaboradores SET arquivado_em=NULL, arquivado_por=NULL, arquivado_motivo=NULL WHERE id=$1`, [id]);
  res.json({ ok: true });
}));

// ---- Excluir ----
// Só quando não há história: viático, vínculo ou documento no dossiê tornam a
// exclusão uma perda de registro trabalhista. Nesses casos o caminho é arquivar.
app.delete('/api/rh/colaboradores/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  const r = await query('SELECT id, name FROM erp_colaboradores WHERE id=$1', [id]);
  if (!r.length) return res.status(404).json({ error: 'Colaborador não encontrado.' });

  // Candidato não contratado: nunca houve emprego, então não há registro
  // trabalhista a preservar. O dossiê dele deixa de ser impedimento e passa a
  // ser motivo A MAIS para excluir — RG, CPF e comprovante de quem não foi
  // contratado não devem ficar guardados para sempre. Para quem é (ou foi)
  // funcionário, a proteção continua inteira.
  const candidato = await rhEhCandidato(id);

  const impedimentos = [];
  const conta = async (sql, rotulo) => {
    const n = (await query(sql, [id]))[0].n;
    if (n > 0) impedimentos.push(`${n} ${rotulo}`);
  };
  await conta('SELECT count(*)::int AS n FROM erp_viaticos_solicitacoes WHERE colaborador_id=$1', 'solicitação(ões) de viáticos');
  // Vínculo que nasceu de uma admissão CANCELADA não é registro trabalhista: é
  // resíduo de um processo que foi desfeito. Ele existe porque a pessoa passou
  // pela etapa Contrato antes de a candidatura ser encerrada, e travava a
  // exclusão de um cadastro que nunca chegou a ser funcionário.
  await conta(`SELECT count(*)::int AS n FROM erp_rh_vinculos v
                WHERE v.colaborador_id=$1
                  AND NOT EXISTS (SELECT 1 FROM erp_rh_admissoes a
                                   WHERE a.vinculo_id = v.id AND a.situacao = 'cancelada')`,
              'vínculo(s) registrado(s)');
  if (!candidato) {
    await conta(`SELECT count(*)::int AS n FROM erp_attachments WHERE entity_type='rh_doc' AND entity_id=$1`, 'documento(s) no dossiê');
  }
  await conta('SELECT count(*)::int AS n FROM erp_rh_treinamentos WHERE colaborador_id=$1', 'treinamento(s)');

  if (impedimentos.length) {
    return res.status(409).json({
      error: `${r[0].name} tem ${impedimentos.join(', ')}. Excluir apagaria registro trabalhista — arquive em vez de excluir.`,
      impedimentos
    });
  }
  // erp_attachments não tem FK para o colaborador (entity_id é genérico), então
  // o CASCADE não alcança o dossiê: sem apagar aqui, os arquivos ficariam órfãos
  // no banco, apontando para um ID que não existe mais.
  const docs = await query(
    `DELETE FROM erp_attachments WHERE entity_type='rh_doc' AND entity_id=$1 RETURNING id`, [id]);
  // O ON DELETE CASCADE cuida de admissões, histórico e dependentes.
  await query('DELETE FROM erp_colaboradores WHERE id=$1', [id]);
  res.json({ ok: true, candidato, documentos_apagados: docs.length });
}));

// ---- Treinamentos ----
app.get('/api/rh/colaboradores/:id/treinamentos', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  res.json(await query(
    'SELECT * FROM erp_rh_treinamentos WHERE colaborador_id=$1 ORDER BY concluido_em DESC NULLS LAST, id DESC',
    [Number(req.params.id)]));
}));

app.post('/api/rh/colaboradores/:id/treinamentos', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const titulo = sanitize(req.body.titulo);
  if (!titulo) return res.status(400).json({ error: 'O título do treinamento é obrigatório.' });
  const num = v => (v === '' || v == null || !isFinite(Number(v)) ? null : Number(v));
  const ins = await query(
    `INSERT INTO erp_rh_treinamentos (colaborador_id, titulo, tipo, instituicao, carga_horaria,
        concluido_em, validade, custo, obrigatorio, observacao, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [Number(req.params.id), titulo, sanitize(req.body.tipo) || null, sanitize(req.body.instituicao) || null,
     num(req.body.carga_horaria), isDate(req.body.concluido_em) ? req.body.concluido_em : null,
     isDate(req.body.validade) ? req.body.validade : null,
     rhVeRemuneracao(req.user) ? num(req.body.custo) : null,
     req.body.obrigatorio === true, sanitize(req.body.observacao) || null, req.user.id]);
  res.json({ ok: true, id: ins[0].id });
}));

app.delete('/api/rh/treinamentos/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {
  await query('DELETE FROM erp_rh_treinamentos WHERE id=$1', [Number(req.params.id)]);
  res.json({ ok: true });
}));

// ---- Clima ----
app.get('/api/rh/clima', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  const ciclos = await query(`
    SELECT ciclo, count(*)::int AS respostas,
           count(*) FILTER (WHERE enps >= 9)::int AS promotores,
           count(*) FILTER (WHERE enps BETWEEN 7 AND 8)::int AS neutros,
           count(*) FILTER (WHERE enps <= 6)::int AS detratores,
           round(avg(satisfacao)::numeric, 2) AS satisfacao,
           min(respondido_em) AS inicio, max(respondido_em) AS fim
      FROM erp_rh_clima GROUP BY ciclo ORDER BY max(respondido_em) DESC`);
  // Comentários só para quem tem a trava fina: em pesquisa de clima o texto
  // livre é o que mais identifica quem escreveu.
  const comentarios = rhVeSensivel(req.user)
    ? await query(`SELECT ciclo, departamento, enps, satisfacao, comentario, respondido_em
                     FROM erp_rh_clima WHERE comentario IS NOT NULL AND comentario <> ''
                    ORDER BY respondido_em DESC LIMIT 50`)
    : [];
  res.json({ ciclos, comentarios });
}));

app.post('/api/rh/clima', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const ciclo = sanitize(req.body.ciclo);
  if (!ciclo) return res.status(400).json({ error: 'Informe o ciclo da pesquisa (ex.: 2026-S1).' });
  const nota = (v, min, max) => {
    const n = Number(v);
    return (v === '' || v == null || !isFinite(n) || n < min || n > max) ? null : Math.round(n);
  };
  const enps = nota(req.body.enps, 0, 10), sat = nota(req.body.satisfacao, 1, 5);
  if (enps == null && sat == null) return res.status(400).json({ error: 'Informe ao menos o eNPS ou a satisfação.' });
  const ins = await query(
    `INSERT INTO erp_rh_clima (ciclo, colaborador_id, departamento, enps, satisfacao, comentario, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [ciclo, req.body.anonimo === false && req.body.colaborador_id ? Number(req.body.colaborador_id) : null,
     sanitize(req.body.departamento) || null, enps, sat, sanitize(req.body.comentario) || null, req.user.id]);
  res.json({ ok: true, id: ins[0].id });
}));

// ---- Autosserviço (colaborador solicitando por conta própria) ----
// Disponível para QUALQUER usuário autenticado vinculado a um colaborador —
// não passa pela permissão de página 'viaticos' (essa é a de administração).
// Lançado em 2026-07-30, embutido na própria tela de Viáticos (não é mais
// rota solta). Continua exigindo vínculo com um colaborador ativo.
function requireAutosservico(req, res, next) { return next(); }

// Tabela de capitais e a regra de "categoria do local" — precisa ser IDÊNTICA
// à de public/app.js (CAPITAIS_BR / viaCategoriaDestino / viaCalcularCategoriaLocal).
// Duplicada aqui porque o projeto não tem bundler/módulo compartilhado entre
// front (script solto no navegador) e back (CommonJS) — se um dia um dos dois
// mudar, o outro precisa acompanhar manualmente.
const VIA_CAPITAIS_BR = {
  AC: 'Rio Branco', AL: 'Maceió', AP: 'Macapá', AM: 'Manaus', BA: 'Salvador', CE: 'Fortaleza',
  DF: 'Brasília', ES: 'Vitória', GO: 'Goiânia', MA: 'São Luís', MT: 'Cuiabá', MS: 'Campo Grande',
  MG: 'Belo Horizonte', PA: 'Belém', PB: 'João Pessoa', PR: 'Curitiba', PE: 'Recife', PI: 'Teresina',
  RJ: 'Rio de Janeiro', RN: 'Natal', RS: 'Porto Alegre', RO: 'Porto Velho', RR: 'Boa Vista',
  SC: 'Florianópolis', SE: 'Aracaju', SP: 'São Paulo', TO: 'Palmas'
};
const VIA_CATEGORIA_TOPO = new Set(['SP:São Paulo', 'RJ:Rio de Janeiro', 'DF:Brasília']);
const VIA_CATEGORIA_PRIORIDADE = { interior: 0, capital: 1, sp_df_rj_intl: 2 };
function viaCategoriaDestinoServer(uf, municipio) {
  if (VIA_CATEGORIA_TOPO.has(`${uf}:${municipio}`)) return 'sp_df_rj_intl';
  if (VIA_CAPITAIS_BR[uf] === municipio) return 'capital';
  return 'interior';
}
function viaCalcularCategoriaLocalServer(destinos, internacional) {
  let cat = internacional ? 'sp_df_rj_intl' : 'interior';
  (destinos || []).forEach(d => {
    const c = viaCategoriaDestinoServer(d.uf, d.municipio);
    if (VIA_CATEGORIA_PRIORIDADE[c] > VIA_CATEGORIA_PRIORIDADE[cat]) cat = c;
  });
  return cat;
}
function viaMesmaCidadeServer(ufA, munA, ufB, munB) {
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  return !!norm(munA) && norm(ufA) === norm(ufB) && norm(munA) === norm(munB);
}
function viaHospedagemDevidaServer(destinos, cidadeBaseUf, cidadeBaseMunicipio) {
  const lista = Array.isArray(destinos) ? destinos : [];
  if (!cidadeBaseMunicipio || !cidadeBaseUf || !lista.length) return true;
  return lista.some(d => !viaMesmaCidadeServer(d.uf, d.municipio, cidadeBaseUf, cidadeBaseMunicipio));
}
function viaPedagioPonderadoServer(trechos) {
  return (trechos || []).reduce((s, t) => s + (Number(t && t.pedagio) || 0) * (Number(t && t.repeticoes) || 1), 0);
}
function viaPedagioTotalServer(bloco) {
  const porTrecho = viaPedagioPonderadoServer(bloco && bloco.trechos);
  return porTrecho > 0 ? porTrecho : (Number(bloco && bloco.pedagio_valor) || 0);
}

// Recalcula categoria_local e a previsão por categoria a partir dos dados
// BRUTOS enviados (destinos, período, itens de transporte) — nunca a partir
// dos totais que o navegador já somou. O front usa exatamente as mesmas
// fórmulas (viaComputeResumo/viaMemoriaCategorias em app.js) só para o
// colaborador ver o número antes de enviar; a fonte da verdade do que fica
// gravado — e do que a aprovação vê — é este cálculo aqui (auditoria
// 2026-07-29, achado A4: o servidor aceitava a previsão pronta do cliente).
// Habilitação para dirigir a serviço, no servidor. Espelha viaAvaliarDocumentacao
// de public/app.js: aluguel exige CNH em dia; carro próprio exige CNH em dia mais
// a documentação do veículo. A tela já bloqueia os cartões, mas quem monta a
// requisição na mão passaria por cima — e é o servidor que grava.
// Alterar a regra aqui pede a mesma alteração lá.
function viaBloqueiosDirecao(colab) {
  // Cadastro de CNH, CRLV e seguro DISPENSADO pelo administrador (a pessoa não usa carro a serviço): não há o que cobrar, e o carro
  // (próprio e alugado) fica indisponível até o cadastro ser reativado. Avião, ônibus e táxi/Uber não passam por esta regra.
  if (colab && colab.dispensa_cnh_veiculo === true) {
    const m = 'cadastro de CNH, CRLV e seguro desativado — a pessoa não usa carro a serviço';
    return { cnh: [m], proprio: [m], podeAlugar: false, podeCarroProprio: false };
  }
  const hoje = hojeISO();
  const txt = v => (v == null ? '' : String(v).trim());
  // Coluna DATE não tem fuso: o pg a entrega como meia-noite UTC. Convertê-la
  // para America/Sao_Paulo jogaria a data um dia para trás (e uma CNH que vence
  // HOJE apareceria como vencida). Aqui se lê o dia do calendário como está —
  // diferente de hojeISO(), onde o fuso importa de verdade.
  const dataISO = v => {
    if (!v) return null;
    if (typeof v === 'string') return v.slice(0, 10);
    return new Date(v).toISOString().slice(0, 10);
  };
  const cnhVal = dataISO(colab.cnh_validade), crlvVal = dataISO(colab.veiculo_crlv_validade), segVal = dataISO(colab.veiculo_seguro_validade);

  const cnh = [];
  if (!txt(colab.cnh_numero)) cnh.push('nº da CNH não cadastrado');
  if (!cnhVal) cnh.push('validade da CNH não cadastrada');
  else if (cnhVal < hoje) cnh.push('CNH vencida');
  if (colab.motorista_apto === false) cnh.push('motorista marcado como inapto');

  const proprio = cnh.slice();
  if (colab.veiculo_apto === false) proprio.push('veículo marcado como inapto');
  if (!txt(colab.veiculo_placa)) proprio.push('placa do veículo não cadastrada');
  if (!txt(colab.veiculo_modelo)) proprio.push('modelo do veículo não cadastrado');
  if (!(Number(colab.veiculo_consumo_kml) > 0)) proprio.push('consumo (km/L) do veículo não cadastrado');
  if (!crlvVal) proprio.push('validade do CRLV não cadastrada');
  else if (crlvVal < hoje) proprio.push('CRLV vencido');
  // Seguro é obrigatório para carro próprio a serviço, independente de CNH e
  // CRLV estarem em dia: o risco da viagem é da empresa. Mesma regra da tela
  // (viaAvaliarDocumentacao em app.js) — aqui é a que de fato barra o envio.
  if (!colab.veiculo_possui_seguro) {
    proprio.push('veículo sem seguro (obrigatório para usar carro próprio a serviço)');
  } else {
    if (!txt(colab.veiculo_seguradora) || !txt(colab.veiculo_apolice)) proprio.push('apólice de seguro incompleta');
    if (!segVal) proprio.push('vigência do seguro não cadastrada');
    else if (segVal < hoje) proprio.push('seguro do veículo vencido');
  }
  return { cnh, proprio, podeAlugar: cnh.length === 0, podeCarroProprio: proprio.length === 0 };
}

function viaRecalcularPrevisao(b, colab, tud, complementar) {
  const categoriaLocal = viaCalcularCategoriaLocalServer(b.destinos, !!b.internacional);
  const ini = new Date(b.data_inicio), fim = new Date(b.data_fim);
  // OT complementar: o dia de saída é o último dia da OT de origem, cuja alimentação já foi prevista lá. Conta-se só o que vem depois
  // (alimentação de cada dia seguinte e a hospedagem de cada noite, inclusive a do último dia da origem). Mesma regra em viaDiasNoites (app.js).
  const diff = Math.max(0, Math.round((fim - ini) / 86400000));
  const dias = complementar ? diff : Math.max(1, diff + 1);
  const noitesPeriodo = complementar ? diff : Math.max(0, dias - 1);
  const hospDevida = viaHospedagemDevidaServer(b.destinos, colab.cidade_base_uf, colab.cidade_base_municipio);
  const noites = hospDevida ? noitesPeriodo : 0;

  const tudTier = (tipo) => {
    const r = tud.find(t => t.tier === colab.tier && t.categoria_local === categoriaLocal && t.tipo_despesa === tipo);
    return r ? Number(r.valor_diaria) : 0;
  };
  const cat = {};
  const add = (k, v) => { if (v > 0) cat[k] = Number(((cat[k] || 0) + v).toFixed(2)); };
  add('hospedagem', tudTier('hospedagem') * noites);
  add('alimentacao', tudTier('alimentacao') * dias);

  const t = (b.transporte_detalhes && typeof b.transporte_detalhes === 'object') ? b.transporte_detalhes : {};
  const somaValor = arr => (Array.isArray(arr) ? arr : []).reduce((s, x) => s + (Number(x && x.valor) || 0), 0);
  if (t.aviao) add('passagem_aviao', somaValor(t.aviao_trechos));
  if (t.onibus) add('passagem_onibus', somaValor(t.onibus_trechos));
  if (t.aluguel_carro) (Array.isArray(t.alugueis) ? t.alugueis : []).forEach(a => {
    const diaria = String(a && a.valor_diaria || '').includes(',')
      ? Number(String(a.valor_diaria).replace(/\./g, '').replace(',', '.')) : Number(a && a.valor_diaria);
    add('aluguel_carro', (isFinite(diaria) ? diaria : 0) * (Number(a && a.dias) || 0));
    const caucao = String(a && a.caucao_valor || '').includes(',') ? Number(String(a.caucao_valor).replace(/\./g, '').replace(',', '.')) : Number(a && a.caucao_valor);
    add('caucao', isFinite(caucao) ? caucao : 0);
    add('combustivel', Number(a && a.combustivel_valor) || 0);
    add('pedagio', viaPedagioTotalServer(a));
    add('estacionamento', (Number(a && a.estacionamento_qtd) || 0) * (Number(a && a.estacionamento_valor) || 0));
  });
  if (t.carro_proprio && t.carro_proprio_rota) {
    const r = t.carro_proprio_rota;
    add('combustivel', Number(r.combustivel_valor) || 0);
    add('pedagio', viaPedagioTotalServer(r));
    add('estacionamento', (Number(r.estacionamento_qtd) || 0) * (Number(r.estacionamento_valor) || 0));
  }
  if (t.taxi_uber) add('taxi_uber', somaValor(t.taxi_uber_corridas));

  return { categoriaLocal, cat };
}

app.get('/api/viaticos/autosservico/meu-colaborador', requireAuth, requireAutosservico, h(async (req, res) => {
  const rows = await query('SELECT * FROM erp_colaboradores WHERE usuario_id=$1 AND ativo=true', [req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Nenhum colaborador de viáticos vinculado a este usuário.' });
  res.json(rows[0]);
}));

// Tipos de custo extra → categoria da despesa que a comprovação já conhece (assim a nota entra como passagem, pedágio etc., sem categoria nova).
const CUSTO_EXTRA_TIPOS = {
  remarcacao_aviao: { label: 'Remarcação de passagem aérea', categoria: 'passagem_aviao' },
  remarcacao_onibus: { label: 'Remarcação de passagem de ônibus', categoria: 'passagem_onibus' },
  bagagem: { label: 'Bagagem extra', categoria: 'outro' },
  taxa_multa: { label: 'Taxa ou multa', categoria: 'outro' },
  pedagio: { label: 'Pedágio extra', categoria: 'pedagio' },
  estacionamento: { label: 'Estacionamento extra', categoria: 'estacionamento' },
  outro: { label: 'Outro custo', categoria: 'outro' }
};
app.post('/api/viaticos/solicitacoes/autosservico', requireAuth, requireAutosservico, h(async (req, res) => {
  const colabRows = await query('SELECT * FROM erp_colaboradores WHERE usuario_id=$1 AND ativo=true', [req.user.id]);
  if (!colabRows.length) return res.status(403).json({ error: 'Seu usuário não está vinculado a um colaborador de viáticos.' });
  const colab = colabRows[0];
  const b = req.body;
  { const paiRaiz = b.solicitacao_pai_id != null && b.solicitacao_pai_id !== '' ? await raizFamilia(b.solicitacao_pai_id) : null;
    if (await respondeSeColaboradorBloqueado(colab.id, res, 'fazer uma nova solicitação', paiRaiz)) return; }
  // OT complementar: parte de uma OT do próprio colaborador que ainda está de pé. O servidor impõe o número, a data de saída e (na extensão) os
  // destinos — o que vem do navegador não decide isso.
  let pai = null, complTipo = null, partida = null, custoExtra = null;
  if (b.solicitacao_pai_id != null && b.solicitacao_pai_id !== '') {
    const iso = v => (v == null ? '' : typeof v === 'string' ? v.slice(0, 10) : new Date(v).toISOString().slice(0, 10));
    const pr = await query('SELECT id, colaborador_id, ordem_trabalho, status, destinos, data_fim, data_inicio, motivo, categoria_local, complementar_tipo FROM erp_viaticos_solicitacoes WHERE id=$1', [b.solicitacao_pai_id]);
    if (!pr.length || pr[0].colaborador_id !== colab.id) return res.status(404).json({ error: 'OT de origem não encontrada.' });
    pai = pr[0];
    complTipo = b.complementar_tipo;
    const ehCustoExtra = complTipo === 'custo_extra';
    if (pai.complementar_tipo === 'custo_extra') return res.status(400).json({ error: 'Uma OT de custo extra não tem complementar: peça pela OT de origem da viagem.' });
    // O custo extra também vale depois da viagem (multa e taxa às vezes só aparecem no fim): aceita OT aguardando comprovação.
    const statusOk = ehCustoExtra ? ['transferencia_agendada', 'liberado', 'em_viagem', 'aguardando_comprovacao'] : ['transferencia_agendada', 'liberado', 'em_viagem'];
    if (!statusOk.includes(pai.status)) {
      return res.status(400).json({ error: ehCustoExtra ? 'Só dá para pedir custo extra de uma OT liberada, em viagem ou aguardando comprovação.' : 'Só dá para criar complementar de uma OT em curso (liberada ou em viagem).' });
    }
    if (!['extensao', 'novo_destino', 'custo_extra'].includes(complTipo)) return res.status(400).json({ error: 'Informe o tipo da complementar: estender no local, novo destino ou custo extra.' });
    const dpai = Array.isArray(pai.destinos) ? pai.destinos : [];
    if (!dpai.length) return res.status(400).json({ error: 'A OT de origem não tem destino cadastrado.' });
    const ult = dpai[dpai.length - 1];
    partida = { uf: ult.uf, municipio: ult.municipio };
    const raizOt = String(pai.ordem_trabalho || pai.id).replace(/ - (Complementar|Custo extra)( \d+)?$/i, '');
    const rotuloOt = ehCustoExtra ? ' - Custo extra' : ' - Complementar';
    const ja = await query('SELECT id FROM erp_viaticos_solicitacoes WHERE colaborador_id=$1 AND ordem_trabalho LIKE $2',
      [colab.id, raizOt.replace(/[\\%_]/g, '\\$&') + rotuloOt + '%']);
    b.ordem_trabalho = raizOt + rotuloOt + (ja.length ? ' ' + (ja.length + 1) : '');
    if (ehCustoExtra) {
      // Custo avulso: sem diárias, sem transporte, sem rota. Só o tipo, o valor e a justificativa; o resto o servidor define.
      const ce = CUSTO_EXTRA_TIPOS[b.custo_extra_tipo];
      if (!ce) return res.status(400).json({ error: 'Escolha o tipo do custo extra.' });
      const valor = Math.round(Number(b.custo_extra_valor) * 100) / 100;
      if (!isFinite(valor) || valor <= 0) return res.status(400).json({ error: 'Informe o valor do custo extra.' });
      if (valor > 50000) return res.status(400).json({ error: 'Valor acima de R$ 50.000,00 para um custo extra: fale com o administrador.' });
      const desc = sanitize(b.custo_extra_descricao) || '', just = sanitize(b.custo_extra_justificativa) || '';
      if (b.custo_extra_tipo === 'outro' && desc.length < 3) return res.status(400).json({ error: 'Descreva qual é o custo extra.' });
      if (just.length < 5) return res.status(400).json({ error: 'Explique por que o custo extra é necessário.' });
      // Período = o da OT de origem, esticado até hoje se preciso: a comprovação só aceita nota com data dentro do período da OT.
      const hoje = hojeISO(), ini0 = iso(pai.data_inicio), fim0 = iso(pai.data_fim);
      b.data_inicio = hoje < ini0 ? hoje : ini0;
      b.data_fim = hoje > fim0 ? hoje : fim0;
      b.destinos = dpai; b.transporte_detalhes = {};
      b.motivo = MOTIVO_OPTIONS.includes(pai.motivo) ? pai.motivo : MOTIVO_OPTIONS[0];
      b.objetivo = ('Custo extra — ' + ce.label + (desc ? ' (' + desc + ')' : '') + ': ' + just).slice(0, 600);
      custoExtra = { tipo: b.custo_extra_tipo, categoria: ce.categoria, valor };
    } else {
      b.data_inicio = iso(pai.data_fim);
      if (complTipo === 'extensao') b.destinos = dpai;
    }
  }
  // No autosserviço todos os campos são obrigatórios — a solicitação vai direto
  // para aprovação e uma sem OT, motivo ou objetivo chega sem contexto nenhum.
  // A tela já barra, mas a regra não pode depender só dela.
  if (!sanitize(b.ordem_trabalho)) return res.status(400).json({ error: 'Informe o nº da Ordem de Trabalho.' });
  if (!pai && !OT_SO_NUMEROS.test(String(b.ordem_trabalho).trim())) return res.status(400).json({ error: OT_MSG });
  if (!b.motivo) return res.status(400).json({ error: 'Selecione o motivo da viagem.' });
  if (!MOTIVO_OPTIONS.includes(b.motivo)) return res.status(400).json({ error: 'Motivo inválido.' });
  if (!sanitize(b.objetivo)) return res.status(400).json({ error: 'Descreva o objetivo da viagem.' });
  if (!isDate(b.data_inicio) || !isDate(b.data_fim)) return res.status(400).json({ error: 'Datas do período inválidas.' });
  if (b.data_fim < b.data_inicio) return res.status(400).json({ error: 'Data final não pode ser antes da inicial.' });
  if (pai && !custoExtra && b.data_fim <= b.data_inicio) return res.status(400).json({ error: 'A complementar precisa terminar depois da data final da OT de origem (' + b.data_inicio.split('-').reverse().join('/') + ').' });
  if (!Array.isArray(b.destinos) || !b.destinos.length) return res.status(400).json({ error: 'Informe ao menos um destino.' });
  for (const d of b.destinos) {
    if (!d || typeof d.uf !== 'string' || d.uf.length !== 2 || !sanitize(d.municipio)) return res.status(400).json({ error: 'Lista de destinos inválida.' });
  }
  // Ao menos um meio de transporte, senão a previsão sai só com diárias. Na extensão no local a pessoa já está lá: o transporte é opcional.
  const tp = (b.transporte_detalhes && typeof b.transporte_detalhes === 'object') ? b.transporte_detalhes : {};
  if (complTipo !== 'extensao' && complTipo !== 'custo_extra' && !['aviao', 'onibus', 'aluguel_carro', 'carro_proprio', 'taxi_uber'].some(k => tp[k])) {
    return res.status(400).json({ error: 'Selecione ao menos um meio de transporte.' });
  }
  // Documentação: só dirige a serviço quem está habilitado. Vale para carro
  // próprio (documentação completa do veículo) e aluguel (CNH em dia).
  const hab = viaBloqueiosDirecao(colab);
  if (tp.carro_proprio && !hab.podeCarroProprio) {
    return res.status(403).json({ error: `Carro próprio não liberado para você: ${hab.proprio.join('; ')}. Procure o administrador para regularizar o cadastro.` });
  }
  if (tp.aluguel_carro && !hab.podeAlugar) {
    return res.status(403).json({ error: `Aluguel de carro não liberado para você: ${hab.cnh.join('; ')}. Procure o administrador para regularizar a CNH.` });
  }
  // categoria_local e previsao_por_categoria NUNCA vêm do cliente: o front só
  // usa esses cálculos para o colaborador ver o número antes de enviar — quem
  // grava e quem a aprovação vê é o recálculo abaixo, a partir dos destinos,
  // período e itens de transporte brutos (auditoria 2026-07-29, achado A4).
  const tud = await query('SELECT tier, categoria_local, tipo_despesa, valor_diaria FROM erp_viaticos_tud');
  const { categoriaLocal, cat } = custoExtra
    ? { categoriaLocal: pai.categoria_local || 'interior', cat: { [custoExtra.categoria]: custoExtra.valor } }
    : viaRecalcularPrevisao(b, colab, tud, !!pai);
  // O total da previsão é o `valor_solicitado`: é o que o colaborador pediu e o
  // número que a Tesouraria precisa ver para agendar a transferência. Sem isso
  // gravado, a solicitação aparecia zerada na lista (o cálculo ficava só dentro
  // de `previsao_por_categoria`, que nenhuma tela lia). `valor_liberado` segue
  // 0 de propósito: só recebe valor quando a transferência sai no Flash.
  const totalSolicitado = Number(Object.values(cat).reduce((s, v) => s + (Number(v) || 0), 0).toFixed(2));

  const ins = await query(`INSERT INTO erp_viaticos_solicitacoes
    (colaborador_id, tier, categoria_local, ordem_trabalho, destinos, motivo, objetivo, data_inicio, data_fim,
     valor_solicitado, valor_liberado, previsao_por_categoria, transporte_detalhes, notes, created_by, origem,
     solicitacao_pai_id, complementar_tipo, partida_uf, partida_municipio, custo_extra_tipo)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,$11,$12,$13,$14,'colaborador',$15,$16,$17,$18,$19) RETURNING id`,
    [colab.id, colab.tier, categoriaLocal, sanitize(b.ordem_trabalho), JSON.stringify(b.destinos || []), sanitize(b.motivo),
     sanitize(b.objetivo), b.data_inicio, b.data_fim, totalSolicitado, JSON.stringify(cat), JSON.stringify(b.transporte_detalhes || {}),
     sanitize(b.notes), req.user.id, pai ? pai.id : null, complTipo, partida ? partida.uf : null, partida ? partida.municipio : null, custoExtra ? custoExtra.tipo : null]);
  res.json({ ok: true, id: ins[0].id });
}));

// ---- TUD (Tarifa Única Diária) ----
app.get('/api/viaticos/tud', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  res.json(await query('SELECT * FROM erp_viaticos_tud ORDER BY tier, categoria_local, tipo_despesa'));
}));

app.post('/api/viaticos/tud', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const b = req.body;
  if (!['A', 'B'].includes(b.tier)) return res.status(400).json({ error: 'Tier inválido.' });
  if (!['interior', 'capital', 'sp_df_rj_intl'].includes(b.categoria_local)) return res.status(400).json({ error: 'Categoria de local inválida.' });
  if (!['hospedagem', 'alimentacao'].includes(b.tipo_despesa)) return res.status(400).json({ error: 'Tipo de despesa inválido.' });
  const valor = Number(b.valor_diaria);
  if (!isFinite(valor) || valor < 0) return res.status(400).json({ error: 'Valor inválido.' });
  await query(`INSERT INTO erp_viaticos_tud (tier, categoria_local, tipo_despesa, valor_diaria) VALUES ($1,$2,$3,$4)
    ON CONFLICT (tier, categoria_local, tipo_despesa) DO UPDATE SET valor_diaria=excluded.valor_diaria`,
    [b.tier, b.categoria_local, b.tipo_despesa, valor]);
  res.json({ ok: true });
}));

app.delete('/api/viaticos/tud/:id', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  await query('DELETE FROM erp_viaticos_tud WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// ---- Solicitações ----
// O traçado da rota (rota_geometry, milhares de pontos do mapa) só serve ao PDF da viagem, mas era quase todo o peso da lista. Ele é retirado
// DENTRO do banco, para nem trafegar; o PDF busca o transporte completo em /:id/transporte. `s` continua sendo a linha inteira da tabela (s.*),
// com todas as colunas: só transporte_detalhes vem aliviado. As checagens de tipo existem porque esse JSON é gravado como o navegador enviou.
const SOLICITACOES_SEM_TRACADO = `erp_viaticos_solicitacoes s0
    CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(s0.transporte_detalhes->'carro_proprio_rota') = 'object'
      THEN s0.transporte_detalhes #- '{carro_proprio_rota,rota_geometry}' ELSE s0.transporte_detalhes END AS d OFFSET 0) t
    CROSS JOIN LATERAL jsonb_populate_record(s0, jsonb_build_object('transporte_detalhes', CASE WHEN jsonb_typeof(t.d->'alugueis') = 'array'
      THEN jsonb_set(t.d, '{alugueis}', (SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(x.a) = 'object' THEN x.a - 'rota_geometry' ELSE x.a END ORDER BY x.ord), '[]'::jsonb)
        FROM jsonb_array_elements(t.d->'alugueis') WITH ORDINALITY x(a, ord))) ELSE t.d END)) s`;

app.get('/api/viaticos/solicitacoes', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  // Atualiza sozinho o status pelas datas: antes da viagem = Liberado, dentro
  // do período = Em viagem, depois do fim = Aguardando comprovação.
  //
  // "Transferência Agendada" é a ÚNICA marcação manual desta faixa (o
  // agendamento é feito na plataforma do Flash, fora do ERP), então ela é
  // preservada enquanto a viagem não começou. A partir da data de início, o
  // registro volta a seguir as datas como os demais.
  //
  // Não existe mais trava por `status_manual`: antes, um único ajuste manual
  // congelava o registro para sempre, e como "Transferência Agendada" é
  // sempre marcada à mão, essas ordens nunca evoluíam — ficavam com o status
  // errado depois do fim da viagem. `status_manual` volta a false quando a
  // regra assume o registro, para a tela não seguir dizendo "definido
  // manualmente". `em_approvals` continua fora desta faixa: é decisão de
  // aprovação, não de calendário.
  // COMPROVAÇÃO ÚNICA: a família de OTs (origem + complementares) só entra em "Aguardando comprovação" depois do fim da ÚLTIMA OT dela. Antes, cada
  // OT mudava de status só pelas próprias datas, e a OT de origem entrava em comprovação com a complementar ainda em viagem. Complementar em
  // aprovação ou cancelada não estica o prazo da família.
  const today = hojeISO();
  await query(`${VIA_SITUACAO_CTE}
    UPDATE erp_viaticos_solicitacoes s
       SET status = a.novo,
           status_manual = CASE WHEN a.manter_manual THEN s.status_manual ELSE false END
      FROM alvo a
     WHERE s.id = a.id AND s.status <> a.novo`, [today]);

  const escopo = await viaticosEscopo(req.user);
  const rows = await query(`
    ${FAMILIA_CTE}
    SELECT s.*, TO_CHAR(COALESCE(s.data_expiracao_flash, s.data_fim + 1), 'YYYY-MM-DD') AS data_expiracao_efetiva,
      (s.comprovacao_fechada_em AT TIME ZONE 'America/Sao_Paulo')::date::text AS comprov_fechada_dia, f.raiz_id AS familia_raiz_id, c.name AS colaborador_name, c.cargo AS colaborador_cargo,
      c.cidade_base_uf AS colaborador_cidade_base_uf, c.cidade_base_municipio AS colaborador_cidade_base_municipio,
      c.veiculo_consumo_kml AS colaborador_veiculo_consumo_kml,
      -- Placa e modelo já cadastrados: o formulário de quilometragem chega
      -- preenchido, e ninguém digita a própria placa errado.
      c.veiculo_placa AS colaborador_veiculo_placa, c.veiculo_modelo AS colaborador_veiculo_modelo,
      (SELECT v.departamento FROM erp_rh_vinculos v WHERE v.colaborador_id = c.id ORDER BY v.admissao DESC NULLS LAST, v.id DESC LIMIT 1) AS colaborador_departamento,
      -- Reembolso de km (veículo próprio) da OT: aprovado entra no custo; enviado ainda aguarda aprovação.
      COALESCE((SELECT SUM(k.valor_reembolso) FROM erp_viaticos_km k WHERE k.solicitacao_id=s.id AND k.status='aprovado'), 0) AS km_reembolso,
      COALESCE((SELECT SUM(k.km_rodado) FROM erp_viaticos_km k WHERE k.solicitacao_id=s.id AND k.status='aprovado' AND k.modelo='proprio'), 0) AS km_rodado,
      COALESCE((SELECT SUM(k.valor_reembolso) FROM erp_viaticos_km k WHERE k.solicitacao_id=s.id AND k.status='enviado'), 0) AS km_a_aprovar,
      COALESCE((SELECT SUM(d.valor) FROM erp_viaticos_despesas d WHERE d.solicitacao_id=s.id), 0) AS valor_comprovado,
      (SELECT COUNT(*)::int FROM erp_attachments a JOIN erp_viaticos_despesas d ON d.id=a.entity_id AND a.entity_type='viatico' WHERE d.solicitacao_id=s.id) AS anexos_count
    FROM ${SOLICITACOES_SEM_TRACADO}
    JOIN erp_colaboradores c ON c.id=s0.colaborador_id
    LEFT JOIN fam f ON f.id = s0.id
    ${escopo ? 'WHERE s0.colaborador_id = ANY($1)' : ''}
    ORDER BY s0.data_inicio DESC, s0.id DESC`, escopo ? [escopo] : []);
  res.json(anexarPrazoComprovacao(rows, hojeISO()).map(r => ({ ...r, valor_solicitado: n(r.valor_solicitado), valor_liberado: n(r.valor_liberado),
    valor_devolvido: n(r.valor_devolvido), valor_pendencia: n(r.valor_pendencia), valor_comprovado: n(r.valor_comprovado),
    km_reembolso: n(r.km_reembolso), km_rodado: n(r.km_rodado), km_a_aprovar: n(r.km_a_aprovar) })));
}));

// Transporte completo de UMA solicitação, com o traçado do mapa que a lista não traz: é o que o PDF da viagem precisa para desenhar a rota.
app.get('/api/viaticos/solicitacoes/:id/transporte', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  const s = (await query('SELECT colaborador_id, transporte_detalhes FROM erp_viaticos_solicitacoes WHERE id=$1', [req.params.id]))[0];
  if (!s) return res.status(404).json({ error: 'Solicitação não encontrada.' });
  const escopo = await viaticosEscopo(req.user);
  if (escopo && !escopo.includes(s.colaborador_id)) return res.status(403).json({ error: 'Acesso restrito às suas próprias solicitações.' });
  res.json({ transporte_detalhes: s.transporte_detalhes || {} });
}));

const MOTIVO_OPTIONS = ['Comercial', 'Monitoramento', 'Prévia', 'Reinspeção', 'Sinistro'];

// Nº da OT de Viáticos: só dígitos; complementar / custo extra levam o sufixo gerado pelo sistema (ex.: "42 - Complementar 2").
const OT_SO_NUMEROS = /^\d+$/;
const OT_COM_SUFIXO = /^\d+ - (Complementar|Custo extra)( \d+)?$/i;
const OT_MSG = 'O nº da Ordem de Trabalho deve conter somente números.';

function validateSolicitacao(b) {
  if (!b.colaborador_id) return 'Selecione o colaborador.';
  if (!['A', 'B'].includes(b.tier)) return 'Tier inválido.';
  if (!['interior', 'capital', 'sp_df_rj_intl'].includes(b.categoria_local)) return 'Categoria de local inválida.';
  if (b.motivo && !MOTIVO_OPTIONS.includes(b.motivo)) return 'Motivo inválido.';
  if (!isDate(b.data_inicio) || !isDate(b.data_fim)) return 'Datas do período inválidas.';
  if (b.data_fim < b.data_inicio) return 'Data final não pode ser antes da inicial.';
  if (b.data_expiracao_flash && !isDate(b.data_expiracao_flash)) return 'Data de expiração no Flash inválida.';
  const liberado = Number(b.valor_liberado);
  if (!isFinite(liberado) || liberado < 0) return 'Valor liberado inválido.';
  if (b.destinos !== undefined) {
    if (!Array.isArray(b.destinos)) return 'Lista de destinos inválida.';
    for (const d of b.destinos) {
      if (!d || typeof d.uf !== 'string' || d.uf.length !== 2 || !sanitize(d.municipio)) return 'Lista de destinos inválida.';
    }
  }
  return null;
}

// Verifica se o colaborador tem alguma pendência (estouro) de viagem anterior
// ainda não descontada — usado para avisar/auto-preencher ao criar uma nova solicitação.
app.get('/api/viaticos/colaboradores/:id/pendencia', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  const escopo = await viaticosEscopo(req.user);
  if (escopo && !escopo.includes(Number(req.params.id))) {
    return res.status(403).json({ error: 'Acesso restrito às suas próprias solicitações.' });
  }
  // Duas origens: viagem que estourou o valor liberado (status "divergente") e viagem fechada SEM estouro em que um
  // excesso da TUD foi reprovado (valor_pendencia guarda a soma dos excessos reprovados).
  const rows = await query(`SELECT id, destino, ordem_trabalho, status, data_fim, valor_pendencia, excessos_status, excessos_valores,
      (SELECT COALESCE(SUM(r.valor),0) FROM erp_viaticos_reprovadas r WHERE r.solicitacao_id = erp_viaticos_solicitacoes.id) AS reprovadas_flash,
      (SELECT COALESCE(SUM(a.valor),0) FROM erp_viaticos_pendencia_abatimentos a WHERE a.solicitacao_origem_id = erp_viaticos_solicitacoes.id AND a.decisao='descontada') AS abatido
    FROM erp_viaticos_solicitacoes
    WHERE colaborador_id=$1 AND pendencia_resolvida=false AND (status='divergente' OR valor_pendencia > 0) ORDER BY data_fim`, [req.params.id]);
  // O que resta de cada uma depois dos descontos parciais já feitos; a que não tem mais nada a descontar não entra.
  const abertas = rows.map(r => ({ ...r, restante: Math.round((n(r.valor_pendencia) - n(r.abatido)) * 100) / 100 })).filter(r => r.restante > 0.005);
  const total = Math.round(abertas.reduce((s, r) => s + r.restante, 0) * 100) / 100;
  res.json({ total, solicitacoes: abertas.map(r => {
    const fl = n(r.reprovadas_flash), ex = somaExcessosReprovados(r.excessos_status, r.excessos_valores);
    const origem = r.status === 'cancelada' ? 'cancelamento' : r.status === 'divergente' ? (fl > 0 ? 'estouro+flash' : 'estouro')
      : fl > 0 ? (ex > 0 ? 'excesso+flash' : 'flash') : 'excesso';
    return { id: r.id, destino: r.destino, ordem_trabalho: r.ordem_trabalho, status: r.status, data_fim: r.data_fim,
      valor_pendencia: r.restante, valor_original: n(r.valor_pendencia), ja_abatido: n(r.abatido), valor_reprovado_flash: fl, origem };
  }) });
}));

// A pendência de viagem anterior é decidida UMA vez — descontar do valor liberado ou dispensar — e
// nas duas decisões ela é encerrada e registrada: não pode voltar a aparecer depois, porque descontar
// tanto tempo depois não faz sentido. Só encerra pendências ABERTAS do próprio colaborador.
async function encerrarPendencias(b, colaboradorId, naSolicitacaoId) {
  const ids = (Array.isArray(b.pendencia_ids) ? b.pendencia_ids : (Array.isArray(b.descontar_pendencia_ids) ? b.descontar_pendencia_ids : []))
    .map(Number).filter(Number.isInteger);
  if (!ids.length) return;
  const decisao = b.pendencia_decisao === 'dispensar' ? 'dispensada' : 'descontada';
  // DESCONTO PARCIAL: quando o valor da transferência não cobre toda a pendência, desconta-se só o que cabe (`pendencia_desconto`, em R$) e o resto
  // CONTINUA EM ABERTO para a próxima transferência. Cada desconto fica em erp_viaticos_pendencia_abatimentos; o que resta é valor_pendencia − abatido.
  // Sem `pendencia_desconto` (chamadas antigas) desconta tudo, como antes. Dispensar sempre encerra o que resta.
  const sobraInicial = (b.pendencia_desconto === undefined || b.pendencia_desconto === null || b.pendencia_desconto === '') ? Infinity
    : (isFinite(Number(b.pendencia_desconto)) ? Math.max(0, Number(b.pendencia_desconto)) : 0);
  let sobra = sobraInicial;
  const abertas = await query(
    `SELECT id, valor_pendencia, (SELECT COALESCE(SUM(a.valor),0) FROM erp_viaticos_pendencia_abatimentos a
        WHERE a.solicitacao_origem_id = erp_viaticos_solicitacoes.id AND a.decisao='descontada') AS abatido
       FROM erp_viaticos_solicitacoes
      WHERE id = ANY($1::int[]) AND colaborador_id=$2 AND (status='divergente' OR valor_pendencia > 0) AND pendencia_resolvida=false
      ORDER BY data_fim, id`, [ids, colaboradorId]);
  for (const r of abertas) {
    const restante = Math.round((n(r.valor_pendencia) - n(r.abatido)) * 100) / 100;
    let aplicado = decisao === 'dispensada' ? restante : Math.min(restante, sobra);
    aplicado = Math.round(aplicado * 100) / 100;
    if (decisao === 'descontada' && restante > 0.005 && aplicado <= 0.005) continue;   // nada coube: segue em aberto
    if (restante > 0.005 && aplicado > 0.005) {
      await query(`INSERT INTO erp_viaticos_pendencia_abatimentos (solicitacao_origem_id, solicitacao_destino_id, valor, decisao) VALUES ($1,$2,$3,$4)`,
        [r.id, naSolicitacaoId, aplicado, decisao]);
    }
    if (decisao === 'descontada' && sobra !== Infinity) sobra = Math.round((sobra - aplicado) * 100) / 100;
    if (aplicado >= restante - 0.005) {
      await query(`UPDATE erp_viaticos_solicitacoes
          SET pendencia_resolvida=true, pendencia_decisao=$2, pendencia_decidida_em=now(), pendencia_decidida_na=$3 WHERE id=$1`,
        [r.id, decisao, naSolicitacaoId]);
    }
  }
}

// O valor liberado é o dinheiro transferido no Flash: só administrador registra ou muda, como a tela já diz no painel Transferência. Quem edita
// Viáticos segue mudando o status e os demais dados (na edição, o valor vem junto no formulário e passa quando não mudou).
const MSG_SO_ADMIN_LIBERA = 'Somente um administrador registra ou altera o valor liberado no Flash.';

app.post('/api/viaticos/solicitacoes', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const b = req.body, err = validateSolicitacao(b);
  if (err) return res.status(400).json({ error: err });
  if (req.user.role !== 'admin' && Number(b.valor_liberado) > 0) return res.status(403).json({ error: MSG_SO_ADMIN_LIBERA });
  { const ot = String(sanitize(b.ordem_trabalho) || '').trim(); if (ot && !OT_SO_NUMEROS.test(ot) && !OT_COM_SUFIXO.test(ot)) return res.status(400).json({ error: OT_MSG }); }
  if (Number(b.valor_liberado) > 0 && await respondeSeColaboradorBloqueado(b.colaborador_id, res, 'registrar o repasse', null)) return;
  const ins = await query(`INSERT INTO erp_viaticos_solicitacoes
    (colaborador_id, tier, categoria_local, ordem_trabalho, destinos, motivo, data_inicio, data_fim, data_expiracao_flash, valor_solicitado, valor_liberado, notes, created_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [b.colaborador_id, b.tier, b.categoria_local, sanitize(b.ordem_trabalho), JSON.stringify(b.destinos || []), sanitize(b.motivo), b.data_inicio, b.data_fim,
     b.data_expiracao_flash || null, b.valor_solicitado ? Number(b.valor_solicitado) : null, Number(b.valor_liberado), sanitize(b.notes), req.user.id]);
  await encerrarPendencias(b, b.colaborador_id, ins[0].id);
  res.json({ ok: true, id: ins[0].id });
}));

app.put('/api/viaticos/solicitacoes/:id', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const b = req.body, err = validateSolicitacao(b);
  if (err) return res.status(400).json({ error: err });
  {
    const ot = String(sanitize(b.ordem_trabalho) || '').trim();
    if (ot && !OT_SO_NUMEROS.test(ot) && !OT_COM_SUFIXO.test(ot)) {
      const atualOt = (await query('SELECT ordem_trabalho FROM erp_viaticos_solicitacoes WHERE id=$1', [req.params.id]))[0];
      if (!atualOt || String(atualOt.ordem_trabalho || '').trim() !== ot) return res.status(400).json({ error: OT_MSG });
    }
  }
  { const at = (await query('SELECT colaborador_id, valor_liberado FROM erp_viaticos_solicitacoes WHERE id=$1', [req.params.id]))[0];
    if (at && req.user.role !== 'admin' && Math.abs(Number(b.valor_liberado) - n(at.valor_liberado)) > 0.005) return res.status(403).json({ error: MSG_SO_ADMIN_LIBERA });
    if (at && Number(b.valor_liberado) > n(at.valor_liberado) + 0.005 && await respondeSeColaboradorBloqueado(at.colaborador_id, res, 'registrar o repasse', await raizFamilia(req.params.id))) return; }
  // Decidir sobre a pendência é liberar (ou abrir mão de) valor: só administrador, e só antes da transferência.
  const querDecidir = Array.isArray(b.pendencia_ids) && b.pendencia_ids.length;
  let donoPend = null;
  if (querDecidir) {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Somente um administrador pode decidir sobre a pendência de viagem anterior.' });
    const atual = (await query('SELECT colaborador_id, status FROM erp_viaticos_solicitacoes WHERE id=$1', [req.params.id]))[0];
    if (!atual) return res.status(404).json({ error: 'Solicitação não encontrada.' });
    if (atual.status !== 'em_approvals') return res.status(400).json({ error: 'A decisão sobre a pendência só pode ser tomada enquanto a solicitação está em Em Approvals.' });
    donoPend = atual.colaborador_id;
  }
  await query(`UPDATE erp_viaticos_solicitacoes SET colaborador_id=$1, tier=$2, categoria_local=$3, ordem_trabalho=$4, destinos=$5, motivo=$6,
    data_inicio=$7, data_fim=$8, data_expiracao_flash=$9, valor_solicitado=$10, valor_liberado=$11, notes=$12 WHERE id=$13`,
    [b.colaborador_id, b.tier, b.categoria_local, sanitize(b.ordem_trabalho), JSON.stringify(b.destinos || []), sanitize(b.motivo), b.data_inicio, b.data_fim,
     b.data_expiracao_flash || null, b.valor_solicitado ? Number(b.valor_solicitado) : null, Number(b.valor_liberado), sanitize(b.notes), req.params.id]);
  if (querDecidir) await encerrarPendencias(b, donoPend, Number(req.params.id));
  res.json({ ok: true });
}));

// Atualiza o status manualmente (Liberado / Em viagem / Aguardando comprovação,
// em qualquer direção — não só avançando). A partir daqui, o recálculo
// automático por data para de mexer nesta solicitação (status_manual=true).
app.post('/api/viaticos/solicitacoes/:id/status', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const status = req.body.status;
  if (!['em_approvals', 'transferencia_agendada', 'liberado', 'em_viagem', 'aguardando_comprovacao'].includes(status)) return res.status(400).json({ error: 'Status inválido para esta transição.' });
  // Agendar a transferência é o momento em que o dinheiro passa a existir (é
  // feito na plataforma do Flash), então a tela pode enviar junto o valor
  // efetivamente transferido. Só é aceito nesta transição, e só de administrador:
  // sem um valor já registrado, agendar também é registrar a transferência.
  const informouValor = req.body.valor_liberado !== undefined && req.body.valor_liberado !== null && req.body.valor_liberado !== '';
  if (req.user.role !== 'admin' && status === 'transferencia_agendada') {
    const at = (await query('SELECT valor_liberado FROM erp_viaticos_solicitacoes WHERE id=$1', [req.params.id]))[0];
    if (informouValor || !(at && n(at.valor_liberado) > 0)) return res.status(403).json({ error: MSG_SO_ADMIN_LIBERA });
  }
  if (informouValor) {
    if (status !== 'transferencia_agendada') return res.status(400).json({ error: 'O valor liberado só pode ser informado ao agendar a transferência.' });
    const lib = Number(req.body.valor_liberado);
    if (!isFinite(lib) || lib < 0) return res.status(400).json({ error: 'Valor liberado inválido.' });
    if (Array.isArray(req.body.pendencia_ids) && req.body.pendencia_ids.length && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Somente um administrador pode decidir sobre a pendência de viagem anterior.' });
    }
    { const dono0 = (await query('SELECT colaborador_id FROM erp_viaticos_solicitacoes WHERE id=$1', [req.params.id]))[0];
      if (dono0 && lib > 0 && await respondeSeColaboradorBloqueado(dono0.colaborador_id, res, 'registrar o repasse (transferência)', await raizFamilia(req.params.id))) return; }
    await query('UPDATE erp_viaticos_solicitacoes SET status=$1, status_manual=true, valor_liberado=$2 WHERE id=$3', [status, lib, req.params.id]);
    if (Array.isArray(req.body.pendencia_ids) && req.body.pendencia_ids.length) {
      const dono = (await query('SELECT colaborador_id FROM erp_viaticos_solicitacoes WHERE id=$1', [req.params.id]))[0];
      if (dono) await encerrarPendencias(req.body, dono.colaborador_id, Number(req.params.id));
    }
    return res.json({ ok: true });
  }
  await query('UPDATE erp_viaticos_solicitacoes SET status=$1, status_manual=true WHERE id=$2', [status, req.params.id]);
  res.json({ ok: true });
}));

// Cancelamento pelo solicitante (ou por quem edita Viáticos): só ANTES de a viagem começar. Em Approvals vale sempre (não há dinheiro);
// Transferência Agendada e Liberado só antes da data de saída. O valor já transferido, se houver, vira pendência de devolução — o mesmo
// mecanismo das demais (aparece no painel Transferência da próxima OT, para descontar ou dispensar). Não apaga nada: fica no histórico.
app.post('/api/viaticos/solicitacoes/:id/cancelar', requireAuth, h(async (req, res) => {
  const motivo = sanitize(req.body && req.body.motivo);
  if (!motivo) return res.status(400).json({ error: 'Informe o motivo do cancelamento.' });
  const s = (await query(`SELECT s.id, s.colaborador_id, s.status, s.data_inicio, s.valor_liberado, c.usuario_id
      FROM erp_viaticos_solicitacoes s JOIN erp_colaboradores c ON c.id=s.colaborador_id WHERE s.id=$1`, [req.params.id]))[0];
  if (!s) return res.status(404).json({ error: 'Solicitação não encontrada.' });
  if (!(s.usuario_id === req.user.id || req.user.role === 'admin' || canEdit(req.user, 'viaticos'))) {
    return res.status(403).json({ error: 'Só o solicitante ou quem edita Viáticos pode cancelar esta OT.' });
  }
  const admin = req.user.role === 'admin';
  // O administrador também cancela com a viagem em curso (ex.: colaborador afastado por atestado); os demais, só antes da saída.
  const cancelaveis = admin ? ['em_approvals', 'transferencia_agendada', 'liberado', 'em_viagem', 'aguardando_comprovacao'] : ['em_approvals', 'transferencia_agendada', 'liberado'];
  if (!cancelaveis.includes(s.status)) {
    return res.status(400).json({ error: s.status === 'cancelada' ? 'Esta OT já está cancelada.' : (admin ? 'Esta OT já foi comprovada ou fechada e não pode mais ser cancelada.' : 'Só dá para cancelar antes da viagem começar. Para esta OT, fale com o administrador.') });
  }
  const iso = v => (v == null ? '' : typeof v === 'string' ? v.slice(0, 10) : new Date(v).toISOString().slice(0, 10));
  if (!admin && s.status !== 'em_approvals' && hojeISO() >= iso(s.data_inicio)) {
    return res.status(400).json({ error: 'A viagem já começou: só dá para cancelar antes da data de saída. Fale com o administrador.' });
  }
  if (admin && !['em_approvals', 'transferencia_agendada', 'liberado'].includes(s.status)) {
    const dsp = n((await query('SELECT COUNT(*) AS c FROM erp_viaticos_despesas WHERE solicitacao_id = ANY($1::int[])', [await idsFamilia(s.id)]))[0].c);
    if (dsp > 0) return res.status(400).json({ error: `Esta OT já tem ${dsp} despesa(s) lançada(s). Resolva a comprovação (exclua as despesas ou feche a OT) antes de cancelar.` });
  }
  const lib = n(s.valor_liberado);
  // O valor transferido pode já ter sido devolvido (estorno feito à mão no Flash): nesse caso informa-se quanto, e só o resto vira pendência.
  let dev = 0;
  if (req.body && req.body.valor_devolvido !== undefined && req.body.valor_devolvido !== null && req.body.valor_devolvido !== '') {
    dev = Math.round(Number(req.body.valor_devolvido) * 100) / 100;
    if (!Number.isFinite(dev) || dev < 0 || dev > lib + 0.005) return res.status(400).json({ error: `O valor devolvido deve ficar entre R$ 0,00 e o valor transferido (${fmtBRL(lib)}).` });
  }
  const pend = Math.max(0, Math.round((lib - dev) * 100) / 100);
  await query(`UPDATE erp_viaticos_solicitacoes SET status='cancelada', status_manual=true, cancelada_em=now(), cancelada_por=$2, cancelamento_motivo=$3,
      valor_devolvido=$6, valor_pendencia=$4, pendencia_resolvida=$5 WHERE id=$1`, [s.id, req.user.id, motivo, pend, pend <= 0.005, dev]);
  res.json({ ok: true, pendencia: pend, devolvido: dev });
}));

// Soma dos excessos da TUD que foram REPROVADOS e tiveram o valor guardado na reprovação. Reprovações antigas, de
// antes de o excesso virar pendência, não têm valor guardado e portanto não contam (sem cobrança retroativa).
function somaExcessosReprovados(statusPorChave, valoresPorChave) {
  const st = (statusPorChave && typeof statusPorChave === 'object') ? statusPorChave : {};
  const vl = (valoresPorChave && typeof valoresPorChave === 'object') ? valoresPorChave : {};
  return Math.round(Object.keys(vl).reduce((t, k) => t + (st[k] === 'reprovado' ? Number(vl[k]) || 0 : 0), 0) * 100) / 100;
}

// ---- Comprovação ÚNICA da família de OTs ----
//
// FAMÍLIA = a OT de origem (raiz) + todas as complementares ligadas a ela por solicitacao_pai_id, em qualquer profundidade. Cada OT da família segue com
// aprovação, transferência e cancelamento PRÓPRIOS, mas a comprovação é uma só: despesas, notas, reprovadas do Flash, estorno e excessos ficam
// gravados na OT RAIZ; liberado = soma das OTs da família (sem as canceladas); o fechamento é um só e as complementares acompanham o status final.
// A raiz é calculada na hora (CTE recursiva), sem coluna extra: se a OT de origem for apagada, a complementar vira raiz sozinha (ON DELETE SET NULL).
const FAMILIA_CTE = `WITH RECURSIVE fam AS (
    SELECT id, id AS raiz_id FROM erp_viaticos_solicitacoes WHERE solicitacao_pai_id IS NULL
    UNION ALL
    SELECT s.id, f.raiz_id FROM erp_viaticos_solicitacoes s JOIN fam f ON s.solicitacao_pai_id = f.id)`;
// Situação da viagem PELAS DATAS ($1 = hoje), em `alvo.novo`. A lista de Viáticos grava o resultado; a página Pendências só lê.
const VIA_SITUACAO_CTE = `${FAMILIA_CTE},
    fim AS (SELECT f.raiz_id, MAX(m.data_fim) AS fim_fam FROM fam f JOIN erp_viaticos_solicitacoes m ON m.id = f.id
             WHERE m.status NOT IN ('cancelada','em_approvals') GROUP BY f.raiz_id),
    alvo AS (
      SELECT s.id,
             CASE
               WHEN s.status = 'transferencia_agendada' AND $1 < s.data_inicio THEN 'transferencia_agendada'
               WHEN $1 < s.data_inicio THEN 'liberado'
               WHEN $1 > GREATEST(s.data_fim, COALESCE(fi.fim_fam, s.data_fim)) THEN 'aguardando_comprovacao'
               ELSE 'em_viagem'
             END AS novo,
             (s.status = 'transferencia_agendada' AND $1 < s.data_inicio) AS manter_manual
        FROM erp_viaticos_solicitacoes s
        JOIN fam f ON f.id = s.id
        LEFT JOIN fim fi ON fi.raiz_id = f.raiz_id
       WHERE s.status IN ('liberado','em_viagem','aguardando_comprovacao','transferencia_agendada'))`;
async function raizFamilia(id) {
  const i = Number(id);
  if (!Number.isInteger(i)) return id;
  const r = await query(`${FAMILIA_CTE} SELECT raiz_id FROM fam WHERE id=$1`, [i]);
  return r.length ? r[0].raiz_id : i;
}
async function idsFamilia(id) {
  const raiz = Number(await raizFamilia(id));
  if (!Number.isInteger(raiz)) return [];
  const r = await query(`${FAMILIA_CTE} SELECT id FROM fam WHERE raiz_id=$1 ORDER BY id`, [raiz]);
  return r.length ? r.map(x => x.id) : [raiz];
}
// Quem enxerga as despesas e as reprovadas: a raiz enxerga as da família toda; uma complementar, só as próprias (que, com a comprovação única,
// já não existem). Assim os relatórios que somam OT por OT não contam a mesma despesa duas vezes.
async function idsComprovacao(id) {
  const raiz = Number(await raizFamilia(id));
  return raiz === Number(id) ? idsFamilia(raiz) : [Number(id)];
}
// Liberado da família: soma das OTs, sem as canceladas (o valor transferido de uma cancelada já virou pendência de devolução à parte).
async function liberadoFamilia(ids) {
  const r = await query(`SELECT COALESCE(SUM(valor_liberado),0) AS v FROM erp_viaticos_solicitacoes WHERE id = ANY($1::int[]) AND status <> 'cancelada'`, [ids]);
  return Math.round(n(r[0].v) * 100) / 100;
}
async function comprovadoFamilia(ids) {
  return n((await query('SELECT COALESCE(SUM(valor),0) AS v FROM erp_viaticos_despesas WHERE solicitacao_id = ANY($1::int[])', [ids]))[0].v);
}
// As complementares acompanham o status final da comprovação (fechar, reabrir, arquivar). Só a raiz carrega devolução e pendência.
async function propagarStatusFamilia(ids, raizId, status, deStatus) {
  if (ids.length < 2) return;
  await query(`UPDATE erp_viaticos_solicitacoes SET status=$1, valor_devolvido=0, valor_pendencia=0, pendencia_resolvida=true
      WHERE id = ANY($2::int[]) AND id <> $3 AND status = ANY($4::text[])`, [status, ids, raizId, deStatus]);
}

// ---- Prazo de comprovação (3 dias úteis após o fim da ÚLTIMA OT da família) ----
// Dias úteis = segunda a sexta (feriados não são descontados). Prazo = fim da família + 3 dias úteis; "dias" = prazo − hoje em dias corridos
// (positivo: faltam; 0: último dia; negativo: em atraso). Comprovação em atraso fica BLOQUEADA até um administrador liberar (com justificativa).
const PRAZO_COMPROVACAO_DIAS_UTEIS = 3;
const diaISO = v => String(v || '').slice(0, 10);
function somaDiasUteis(iso, qtd) {
  const [y, m, d] = diaISO(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  for (let c = 0; c < qtd;) { dt.setUTCDate(dt.getUTCDate() + 1); const w = dt.getUTCDay(); if (w !== 0 && w !== 6) c++; }
  return dt.toISOString().slice(0, 10);
}
function diasEntre(deISO, ateISO) {   // ate − de, em dias corridos
  const a = diaISO(deISO).split('-').map(Number), b = diaISO(ateISO).split('-').map(Number);
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
}
// Acrescenta a cada linha da lista os campos comprov_* (prazo, dias, atraso, bloqueio, liberação, entrega). A família inteira usa a mesma conta.
function anexarPrazoComprovacao(rows, hoje) {
  const res = anexarPrazoBase(rows, hoje), bloq = {};
  res.forEach(r => { if (r.comprov_bloqueada && (r.familia_raiz_id || r.id) === r.id) (bloq[r.colaborador_id] = bloq[r.colaborador_id] || []).push(r.ordem_trabalho || r.id); });
  return res.map(r => ({ ...r, colab_bloqueios: bloq[r.colaborador_id] || [] }));
}
function anexarPrazoBase(rows, hoje) {
  const fimFam = {}, porId = new Map(rows.map(r => [r.id, r]));
  rows.forEach(r => {
    if (['cancelada', 'em_approvals'].includes(r.status)) return;
    const raiz = r.familia_raiz_id || r.id, f = diaISO(r.data_fim);
    if (!fimFam[raiz] || f > fimFam[raiz]) fimFam[raiz] = f;
  });
  const fechados = ['comprovado', 'devolvido', 'divergente', 'arquivado'];
  return rows.map(r => {
    const raizId = r.familia_raiz_id || r.id, raiz = porId.get(raizId) || r;
    const fim = fimFam[raizId] || diaISO(r.data_fim), prazo = somaDiasUteis(fim, PRAZO_COMPROVACAO_DIAS_UTEIS);
    const lib = !!raiz.comprovacao_liberada_em, extra = { comprov_liberada: lib, comprov_liberada_por: lib ? raiz.comprovacao_liberada_por : null, comprov_liberada_motivo: lib ? raiz.comprovacao_liberada_motivo : null };
    if (r.status === 'aguardando_comprovacao') {
      const dias = diasEntre(hoje, prazo);
      return { ...r, ...extra, comprov_prazo: prazo, comprov_dias: dias, comprov_atraso: dias < 0 ? -dias : 0, comprov_bloqueada: dias < 0 && !lib };
    }
    if (fechados.includes(r.status) && raiz.comprov_fechada_dia) {
      const entrega = raiz.comprov_fechada_dia;
      return { ...r, ...extra, comprov_prazo: prazo, comprov_entrega: entrega, comprov_tempo: Math.max(0, diasEntre(fim, entrega)), comprov_atraso: Math.max(0, diasEntre(prazo, entrega)), comprov_bloqueada: false };
    }
    return { ...r, ...extra, comprov_prazo: fechados.includes(r.status) ? prazo : null, comprov_bloqueada: false };
  });
}
// Bloqueio do COLABORADOR (não da comprovação): com comprovação sua vencida (3 dias úteis) e sem liberação do administrador, ele não pode fazer nova solicitação
// e não se registra novo repasse para ele, até regularizar. A comprovação em si NUNCA trava: é feita pela equipe a partir do Flash. `ignorarRaiz` = a própria
// família (complementar / custo extra da OT atrasada não deve ser barrado por ela mesma).
async function bloqueioDoColaborador(colabId, ignorarRaiz) {
  const rows = await query(`${FAMILIA_CTE},
    fim AS (SELECT f.raiz_id, MAX(m.data_fim) AS fim FROM fam f JOIN erp_viaticos_solicitacoes m ON m.id = f.id WHERE m.status NOT IN ('cancelada','em_approvals') GROUP BY f.raiz_id)
    SELECT r.id, r.ordem_trabalho, fi.fim FROM erp_viaticos_solicitacoes r JOIN fim fi ON fi.raiz_id = r.id
     WHERE r.colaborador_id = $1 AND r.status = 'aguardando_comprovacao' AND r.comprovacao_liberada_em IS NULL`, [colabId]);
  const hoje = hojeISO();
  const venc = rows.filter(r => r.id !== Number(ignorarRaiz)).map(r => ({ ot: r.ordem_trabalho || r.id, prazo: somaDiasUteis(r.fim, PRAZO_COMPROVACAO_DIAS_UTEIS) })).filter(r => r.prazo < hoje).sort((a, b) => a.prazo.localeCompare(b.prazo));
  return venc.length ? venc[0] : null;
}
async function respondeSeColaboradorBloqueado(colabId, res, acao, ignorarRaiz) {
  const b = await bloqueioDoColaborador(colabId, ignorarRaiz);
  if (!b) return false;
  const [y, m, d] = b.prazo.split('-');
  res.status(423).json({ error: `Há comprovação em atraso (OT ${b.ot}, o prazo venceu em ${d}/${m}/${y}). Enquanto ela não for regularizada, não é possível ${acao}. Um administrador pode liberar com justificativa.` });
  return true;
}

// ---- Despesas reprovadas no Flash ----
//
// No Excel do Flash a coluna "Prestação de contas" traz "Finalizada" ou "Reprovado". A reprovada NÃO é comprovada: fica
// fora do comprovado (então já está dentro do "a devolver ao Flash" = liberado − comprovado), mas o colaborador USOU o
// valor — por isso ela é registrada aqui e vira pendência a descontar na próxima OT dele.
async function somaReprovadasFlash(solId) {
  const r = await query('SELECT COALESCE(SUM(valor),0) AS v FROM erp_viaticos_reprovadas WHERE solicitacao_id = ANY($1::int[])', [await idsFamilia(solId)]);
  return Math.round(n(r[0].v) * 100) / 100;
}

// Viagem já fechada SEM estouro: quando as reprovadas mudam, a pendência é recalculada na hora (excesso da TUD reprovado +
// reprovadas do Flash). Pendência já decidida (descontada/dispensada) não é reaberta. Viagem com estouro (divergente) só é
// recalculada ao fechar de novo — o estouro tem regra própria.
async function recalcularPendenciaReprovadas(solId) {
  const s = (await query('SELECT status, pendencia_decisao, excessos_status, excessos_valores, valor_liberado FROM erp_viaticos_solicitacoes WHERE id=$1', [solId]))[0];
  if (!s || !['comprovado', 'devolvido'].includes(s.status)) return;
  const repr = await somaReprovadasFlash(solId);
  if (!s.pendencia_decisao) {
    const total = Math.round((somaExcessosReprovados(s.excessos_status, s.excessos_valores) + repr) * 100) / 100;
    await query('UPDATE erp_viaticos_solicitacoes SET valor_pendencia=$1, pendencia_resolvida=$2 WHERE id=$3', [total, total === 0, solId]);
  }
  // A reprovada não volta ao saldo: o devolvido acompanha o que ela consome.
  const idsFam = await idsFamilia(solId);
  const comp = await comprovadoFamilia(idsFam);
  const dv = saldoDevolvivel(await liberadoFamilia(idsFam), comp, repr);
  const novoStatus = dv > 0.005 ? 'devolvido' : 'comprovado';
  await query('UPDATE erp_viaticos_solicitacoes SET valor_devolvido=$1, status=$2 WHERE id=$3', [dv, novoStatus, solId]);
  await propagarStatusFamilia(idsFam, solId, novoStatus, ['comprovado', 'devolvido']);
  await recalcularSaldoConferir(solId);
}

// Saldo devolvível = liberado − comprovado − reprovadas do Flash. A reprovada saiu da conta do Flash e será abatida na próxima OT,
// então NÃO volta ao saldo (ela vive só na pendência). Só vale sem estouro: no estouro (comprovado > liberado) a regra é a do estouro.
function saldoDevolvivel(liberado, comprovado, reprovadas) {
  return Math.max(0, Math.round((liberado - comprovado - reprovadas) * 100) / 100);
}

// "A conferir" = parte do devolvido que NÃO voltou como estorno no extrato do Flash. Sem estorno importado (NULL) não há o que
// conferir. Enquanto um administrador não decidir, fica visível; decidido (justificado/cobrado) não é recalculado.
async function recalcularSaldoConferir(solId) {
  const s = (await query('SELECT status, valor_devolvido, estorno_flash, conferir_decisao FROM erp_viaticos_solicitacoes WHERE id=$1', [solId]))[0];
  if (!s || s.conferir_decisao || !['comprovado', 'devolvido'].includes(s.status)) return;
  const conf = (s.estorno_flash === null || s.estorno_flash === undefined) ? 0 : Math.max(0, Math.round((n(s.valor_devolvido) - n(s.estorno_flash)) * 100) / 100);
  await query('UPDATE erp_viaticos_solicitacoes SET conferir_valor=$1 WHERE id=$2', [conf, solId]);
}

app.get('/api/viaticos/solicitacoes/:id/reprovadas', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  const escopo = await viaticosEscopo(req.user);
  if (escopo) {
    const dona = await query('SELECT 1 FROM erp_viaticos_solicitacoes WHERE id=$1 AND colaborador_id = ANY($2)', [req.params.id, escopo]);
    if (!dona.length) return res.status(403).json({ error: 'Acesso restrito às suas próprias solicitações.' });
  }
  const rows = await query('SELECT id, data, descricao, categoria, valor FROM erp_viaticos_reprovadas WHERE solicitacao_id = ANY($1::int[]) ORDER BY data, id', [await idsComprovacao(req.params.id)]);
  res.json(rows.map(r => ({ ...r, valor: n(r.valor) })));
}));

app.post('/api/viaticos/solicitacoes/:id/reprovadas', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const b = req.body || {};
  if (!isDate(b.data)) return res.status(400).json({ error: 'Data inválida.' });
  const valor = Math.round(Number(b.valor) * 100) / 100;
  if (!isFinite(valor) || valor <= 0 || valor >= 1000000) return res.status(400).json({ error: 'Valor inválido.' });
  const sol = await query('SELECT id FROM erp_viaticos_solicitacoes WHERE id=$1', [req.params.id]);
  if (!sol.length) return res.status(404).json({ error: 'Solicitação não encontrada.' });
  const rid = await raizFamilia(req.params.id); // comprovação única: a reprovada fica na OT raiz da família
  // Mesma idempotência da importação das despesas: o par (arquivo, linha) identifica a ORIGEM, então reimportar o mesmo
  // arquivo não duplica, e o índice parcial é a garantia real (não uma consulta prévia).
  const lote = typeof b.import_batch === 'string' && /^[a-f0-9]{16,64}$/.test(b.import_batch) ? b.import_batch : null;
  const linha = lote !== null && Number.isInteger(Number(b.import_linha)) ? Number(b.import_linha) : null;
  if (lote !== null && linha === null) return res.status(400).json({ error: 'Importação inválida: lote informado sem o número da linha.' });
  const ins = await query(
    `INSERT INTO erp_viaticos_reprovadas (solicitacao_id, data, descricao, categoria, valor, import_batch, import_linha, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (solicitacao_id, import_batch, import_linha) WHERE import_batch IS NOT NULL DO NOTHING
     RETURNING id`,
    [rid, b.data, sanitize(b.descricao) || null, sanitize(b.categoria) || null, valor, lote, linha, req.user.id]);
  if (!ins.length) return res.json({ ok: true, duplicada: true });
  await recalcularPendenciaReprovadas(Number(rid));
  res.json({ ok: true, id: ins[0].id, duplicada: false });
}));

app.delete('/api/viaticos/reprovadas/:id', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const r = await query('DELETE FROM erp_viaticos_reprovadas WHERE id=$1 RETURNING solicitacao_id', [req.params.id]);
  if (!r.length) return res.status(404).json({ error: 'Registro não encontrado.' });
  await recalcularPendenciaReprovadas(r[0].solicitacao_id);
  res.json({ ok: true });
}));

// ---- Estorno do Flash e diferença "a conferir" ----
// O extrato traz "Estorno de saldo de pessoa": o que voltou de fato à carteira. SUBSTITUI (não soma) o valor guardado, então
// reimportar o mesmo arquivo dá o mesmo resultado.
app.get('/api/viaticos/solicitacoes/:id/conferir', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  const rid = await raizFamilia(req.params.id);
  const escopo = await viaticosEscopo(req.user);
  if (escopo) {
    const dona = await query('SELECT 1 FROM erp_viaticos_solicitacoes WHERE id=$1 AND colaborador_id = ANY($2)', [rid, escopo]);
    if (!dona.length) return res.status(403).json({ error: 'Acesso restrito às suas próprias solicitações.' });
  }
  const r = (await query('SELECT estorno_flash, conferir_valor, conferir_decisao, conferir_nota, conferir_decidida_em FROM erp_viaticos_solicitacoes WHERE id=$1', [rid]))[0];
  if (!r) return res.status(404).json({ error: 'Solicitação não encontrada.' });
  res.json({ estorno_flash: r.estorno_flash === null ? null : n(r.estorno_flash), conferir_valor: n(r.conferir_valor),
    conferir_decisao: r.conferir_decisao, conferir_nota: r.conferir_nota, conferir_decidida_em: r.conferir_decidida_em });
}));

app.post('/api/viaticos/solicitacoes/:id/estorno', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const rid = await raizFamilia(req.params.id);
  const valor = Math.round(Number(req.body && req.body.valor) * 100) / 100;
  if (!isFinite(valor) || valor < 0 || valor >= 1000000) return res.status(400).json({ error: 'Valor de estorno inválido.' });
  const up = await query('UPDATE erp_viaticos_solicitacoes SET estorno_flash=$1 WHERE id=$2 RETURNING id', [valor, rid]);
  if (!up.length) return res.status(404).json({ error: 'Solicitação não encontrada.' });
  await recalcularSaldoConferir(Number(rid));
  res.json({ ok: true });
}));

// Decisão sobre a diferença: "justificar" (conferido no Flash; a nota é obrigatória e fica registrada) ou "cobrar" (o valor vira
// pendência a descontar na próxima OT). Só administrador: justificar é abrir mão de um valor.
app.post('/api/viaticos/solicitacoes/:id/conferir-decisao', requireAuth, requireAdmin, h(async (req, res) => {
  const rid = await raizFamilia(req.params.id);
  const b = req.body || {};
  const decisao = b.decisao === 'cobrar' ? 'cobrado' : (b.decisao === 'justificar' ? 'justificado' : null);
  const nota = sanitize(b.nota);
  if (!decisao) return res.status(400).json({ error: 'Decisão inválida.' });
  if (!nota || String(nota).trim().length < 5) return res.status(400).json({ error: 'Informe a justificativa (mínimo de 5 caracteres).' });
  const s = (await query('SELECT status, conferir_valor, conferir_decisao FROM erp_viaticos_solicitacoes WHERE id=$1', [rid]))[0];
  if (!s) return res.status(404).json({ error: 'Solicitação não encontrada.' });
  if (s.conferir_decisao) return res.status(400).json({ error: 'Esta diferença já foi decidida.' });
  if (n(s.conferir_valor) <= 0) return res.status(400).json({ error: 'Não há diferença a conferir nesta OT.' });
  if (decisao === 'cobrado') {
    await query(`UPDATE erp_viaticos_solicitacoes SET conferir_decisao=$1, conferir_nota=$2, conferir_decidida_em=now(),
      valor_pendencia = valor_pendencia + conferir_valor, pendencia_resolvida=false WHERE id=$3`, [decisao, nota, rid]);
  } else {
    await query('UPDATE erp_viaticos_solicitacoes SET conferir_decisao=$1, conferir_nota=$2, conferir_decidida_em=now() WHERE id=$3', [decisao, nota, rid]);
  }
  res.json({ ok: true });
}));

// ---- Painel "Transferência" da OT ----
//
// O que cerca o valor a transferir no Flash: (1) o que já foi descontado/dispensado NESTA transferência, quando a OT já teve o valor registrado
// (a decisão grava em `pendencia_decidida_na` a OT em que foi tomada); (2) as OUTRAS OTs do colaborador ainda não fechadas — a pendência delas
// só nasce no fechamento e passa a valer para a PRÓXIMA transferência feita depois disso (pode acumular mais de uma). As pendências ABERTAS, que
// podem ser descontadas agora, continuam vindo de GET /api/viaticos/colaboradores/:id/pendencia.
function viaOrigemPendenciaServer(status, flash, excesso) {
  return status === 'cancelada' ? 'cancelamento' : status === 'divergente' ? (flash > 0 ? 'estouro+flash' : 'estouro')
    : flash > 0 ? (excesso > 0 ? 'excesso+flash' : 'flash') : 'excesso';
}
app.get('/api/viaticos/solicitacoes/:id/transferencia', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const s = (await query('SELECT id, colaborador_id FROM erp_viaticos_solicitacoes WHERE id=$1', [req.params.id]))[0];
  if (!s) return res.status(404).json({ error: 'Solicitação não encontrada.' });
  const campos = `o.id, o.ordem_trabalho, o.status, o.valor_pendencia, o.excessos_status, o.excessos_valores,
            (SELECT COALESCE(SUM(r.valor),0) FROM erp_viaticos_reprovadas r WHERE r.solicitacao_id = o.id) AS reprovadas_flash`;
  // Descontos (inclusive parciais) registrados nesta OT + os antigos, de antes dos descontos parciais, que só têm a marca pendencia_decidida_na.
  const novas = await query(`SELECT ${campos}, a.valor AS valor_abatido, a.decisao AS decisao_abat FROM erp_viaticos_pendencia_abatimentos a
      JOIN erp_viaticos_solicitacoes o ON o.id = a.solicitacao_origem_id WHERE a.solicitacao_destino_id=$1 ORDER BY o.data_fim, o.id`, [s.id]);
  const antigas = await query(`SELECT ${campos}, o.pendencia_decisao AS decisao_ant FROM erp_viaticos_solicitacoes o WHERE o.pendencia_decidida_na=$1
      AND NOT EXISTS (SELECT 1 FROM erp_viaticos_pendencia_abatimentos a WHERE a.solicitacao_origem_id = o.id AND a.solicitacao_destino_id=$1) ORDER BY o.data_fim, o.id`, [s.id]);
  const decididas = [...novas.map(r => ({ ...r, valor_efetivo: n(r.valor_abatido), decisao: r.decisao_abat })),
                     ...antigas.map(r => ({ ...r, valor_efetivo: n(r.valor_pendencia), decisao: r.decisao_ant }))];
  const abertas = await query(
    `SELECT id, ordem_trabalho, status, valor_liberado, data_inicio, data_fim FROM erp_viaticos_solicitacoes
      WHERE colaborador_id=$1 AND id <> $2 AND status IN ('transferencia_agendada','liberado','em_viagem','aguardando_comprovacao')
      ORDER BY data_inicio, id`, [s.colaborador_id, s.id]);
  res.json({
    descontadas: decididas.map(r => ({
      id: r.id, ordem_trabalho: r.ordem_trabalho, valor: r.valor_efetivo, decisao: r.decisao,
      origem: viaOrigemPendenciaServer(r.status, n(r.reprovadas_flash), somaExcessosReprovados(r.excessos_status, r.excessos_valores))
    })),
    outras_abertas: abertas.map(r => ({ id: r.id, ordem_trabalho: r.ordem_trabalho, status: r.status, valor_liberado: n(r.valor_liberado), data_inicio: r.data_inicio, data_fim: r.data_fim }))
  });
}));

// Fecha a solicitação: compara valor liberado x comprovado e resolve automaticamente
// (devolvido / comprovado exato / divergente com pendência registrada).
app.post('/api/viaticos/solicitacoes/:id/fechar', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  // COMPROVAÇÃO ÚNICA: a OT de origem e as complementares fecham juntas, numa conta só. liberado = soma das OTs da família (sem as canceladas);
  // comprovado = despesas da família; o resultado (comprovado/devolvido/divergente, devolução, pendência) fica na raiz e as complementares acompanham.
  const rid = await raizFamilia(req.params.id);
  const s = (await query('SELECT * FROM erp_viaticos_solicitacoes WHERE id=$1', [rid]))[0];
  if (!s) return res.status(404).json({ error: 'Solicitação não encontrada.' });
  const ids = await idsFamilia(rid);
  // Complementar ainda em aprovação: o valor dela ainda vai ser liberado (ou a OT cancelada). Fechar agora fecharia a conta errada.
  const emAprovacao = ids.length > 1 ? await query(`SELECT ordem_trabalho FROM erp_viaticos_solicitacoes WHERE id = ANY($1::int[]) AND id <> $2 AND status='em_approvals'`, [ids, rid]) : [];
  if (emAprovacao.length) {
    return res.status(400).json({ error: 'Há complementar(es) ainda em aprovação (' + emAprovacao.map(x => 'OT ' + x.ordem_trabalho).join(', ') + '). Aprove ou cancele antes de fechar a comprovação: ela é única para a OT e as complementares.' });
  }
  const comprovado = await comprovadoFamilia(ids);
  const liberado = await liberadoFamilia(ids);
  const dif = liberado - comprovado; // >0 sobrou, <0 estourou
  const reprFlash = await somaReprovadasFlash(rid);
  let status, valor_devolvido = 0, valor_pendencia = 0, pendencia_resolvida = true;
  if (Math.abs(dif) < 0.005) { status = 'comprovado'; }
  else if (dif > 0) { valor_devolvido = saldoDevolvivel(liberado, comprovado, reprFlash); status = valor_devolvido > 0.005 ? 'devolvido' : 'comprovado'; }
  else { status = 'divergente'; valor_pendencia = Math.abs(dif); pendencia_resolvida = false; }
  // Sem estouro, mas com excesso reprovado: o valor reprovado fica como pendência a descontar na próxima OT. No
  // estouro o valor já está contido em valor_pendencia (comprovado − liberado), então não se soma de novo.
  if (status !== 'divergente' && !s.pendencia_decisao) {
    const ex = somaExcessosReprovados(s.excessos_status, s.excessos_valores);
    if (ex > 0) { valor_pendencia = ex; pendencia_resolvida = false; }
  }
  // Despesas reprovadas no Flash: o colaborador usou o valor, então se somam à pendência (com ou sem estouro).
  if (!s.pendencia_decisao) {
    const fl = reprFlash;
    if (fl > 0) { valor_pendencia = Math.round((valor_pendencia + fl) * 100) / 100; pendencia_resolvida = false; }
  }
  await query(`UPDATE erp_viaticos_solicitacoes SET status=$1, valor_devolvido=$2, valor_pendencia=$3, pendencia_resolvida=$4, comprovacao_fechada_em=NOW() WHERE id=$5`,
    [status, valor_devolvido, valor_pendencia, pendencia_resolvida, rid]);
  await propagarStatusFamilia(ids, rid, status, ['transferencia_agendada', 'liberado', 'em_viagem', 'aguardando_comprovacao']);
  await recalcularSaldoConferir(Number(rid));
  const conferir = n((await query('SELECT conferir_valor FROM erp_viaticos_solicitacoes WHERE id=$1', [rid]))[0].conferir_valor);
  res.json({ ok: true, status, comprovado, liberado, valor_devolvido, valor_pendencia, conferir_valor: conferir, familia: ids.length });
}));

app.post('/api/viaticos/solicitacoes/:id/arquivar', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const rid = await raizFamilia(req.params.id);
  const up = await query(`UPDATE erp_viaticos_solicitacoes SET status='arquivado' WHERE id=$1 AND status IN ('comprovado','devolvido','divergente') RETURNING id`, [rid]);
  if (up.length) await propagarStatusFamilia(await idsFamilia(rid), rid, 'arquivado', ['comprovado', 'devolvido', 'divergente']);
  res.json({ ok: true });
}));

// Reabre uma comprovação já finalizada, para corrigir/editar despesas.
// Restrito a administradores (não basta ter permissão de edição em Viáticos).
app.post('/api/viaticos/solicitacoes/:id/reabrir', requireAuth, requireAdmin, h(async (req, res) => {
  const rid = await raizFamilia(req.params.id);
  const up = await query(`UPDATE erp_viaticos_solicitacoes SET status='aguardando_comprovacao', valor_devolvido=0, valor_pendencia=0, pendencia_resolvida=true,
      conferir_valor=0, conferir_decisao=NULL, conferir_nota=NULL, conferir_decidida_em=NULL, comprovacao_fechada_em=NULL,
      comprovacao_liberada_em=COALESCE(comprovacao_liberada_em, NOW()), comprovacao_liberada_por=COALESCE(comprovacao_liberada_por, $2),
      comprovacao_liberada_motivo=COALESCE(comprovacao_liberada_motivo, 'Comprovação reaberta pelo administrador')
    WHERE id=$1 AND status IN ('comprovado','devolvido','divergente') RETURNING id`, [rid, req.user.name]);
  if (up.length) await propagarStatusFamilia(await idsFamilia(rid), rid, 'aguardando_comprovacao', ['comprovado', 'devolvido', 'divergente']);
  res.json({ ok: true });
}));

// Registra a decisão (Aprovar ou Reprovar) sobre um excesso específico da
// TUD. Aprovar = Diretoria autorizou o gasto a mais, resolvendo também a
// pendência de estouro da viagem. Reprovar = mantém a pendência (o valor
// segue precisando ser descontado/cobrado do colaborador).
// Restrito a administradores: aprovar um excesso é autorizar gasto acima da TUD
// e, junto com isso, perdoar a pendência que o colaborador teria de devolver.
// Com `requireEdit('viaticos')` apenas, quem lança a despesa aprovava o próprio
// estouro — não havia segundo par de olhos em nenhum ponto do fluxo
// (auditoria 2026-09-01, P0-3(c)). Mesma trava que `reabrir` já usava.
app.post('/api/viaticos/solicitacoes/:id/excesso-status', requireAuth, requireAdmin, h(async (req, res) => {
  const rid = await raizFamilia(req.params.id);
  const chave = String(req.body.chave || '').trim();
  const status = req.body.status;
  if (!chave || !['aprovado', 'reprovado', 'pendente'].includes(status)) return res.status(400).json({ error: 'Dados inválidos.' });
  const s = (await query('SELECT excessos_status, excessos_valores, status AS sol_status, pendencia_decisao FROM erp_viaticos_solicitacoes WHERE id=$1', [rid]))[0];
  if (!s) return res.status(404).json({ error: 'Solicitação não encontrada.' });
  const atual = (s.excessos_status && typeof s.excessos_status === 'object') ? s.excessos_status : {};
  const valores = (s.excessos_valores && typeof s.excessos_valores === 'object') ? { ...s.excessos_valores } : {};
  if (status === 'pendente') delete atual[chave]; else atual[chave] = status;   // 'pendente' = desfazer a decisão: volta a aguardar análise
  // Reprovar guarda o valor do excesso (é ele que vira pendência); aprovar apaga. Quem manda o valor é um
  // administrador (a rota exige admin), mas ele precisa ser um número razoável.
  if (status === 'reprovado') {
    const v = Number(req.body.valor);
    if (isFinite(v) && v > 0 && v < 1000000) valores[chave] = Math.round(v * 100) / 100;
  } else {
    delete valores[chave];   // aprovado ou desfeito: sem valor guardado
  }
  await query('UPDATE erp_viaticos_solicitacoes SET excessos_status=$1, excessos_valores=$2 WHERE id=$3', [JSON.stringify(atual), JSON.stringify(valores), rid]);
  if (status === 'aprovado' && s.sol_status === 'divergente') {
    await query(`UPDATE erp_viaticos_solicitacoes SET pendencia_resolvida=true WHERE id=$1`, [rid]);
  }
  // Viagem já fechada SEM estouro: o excesso reprovado vira (ou deixa de ser) pendência na hora. Se ela ainda está
  // em andamento, quem aplica é o fechamento. Pendência já decidida (descontada/dispensada) não é reaberta.
  if (['comprovado', 'devolvido'].includes(s.sol_status) && !s.pendencia_decisao) {
    const total = somaExcessosReprovados(atual, valores);
    await query('UPDATE erp_viaticos_solicitacoes SET valor_pendencia=$1, pendencia_resolvida=$2 WHERE id=$3', [total, total === 0, rid]);
  }
  res.json({ ok: true });
}));

app.delete('/api/viaticos/solicitacoes/:id', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  // A comprovação da família (despesas, reprovadas, estorno) mora na OT raiz: apagá-la com complementares penduradas levaria tudo junto.
  const filhas = await query('SELECT COUNT(*)::int AS n FROM erp_viaticos_solicitacoes WHERE solicitacao_pai_id=$1', [req.params.id]);
  if (filhas[0] && filhas[0].n > 0) return res.status(400).json({ error: 'Esta OT tem complementar(es) ligada(s) a ela e a comprovação é única: exclua primeiro as complementares.' });
  await query('DELETE FROM erp_viaticos_solicitacoes WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// Libera uma comprovação em atraso (só administrador, com justificativa). O atraso continua contando nos indicadores.
// Trocar de aluguel para carro próprio (admin e quem edita Viáticos). Caso real: o colaborador pediu aluguel, não havia carro na locadora e rodou com o
// próprio. O valor do aluguel que o Flash já repassou continua na solicitação — sem comprovação nesse item ele volta ao Flash em "a devolver". A
// quilometragem passa a ser comprovada e reembolsada como carro próprio. A documentação do veículo NÃO bloqueia (a justificativa fica no histórico), mas
// a resposta avisa o que está pendente. Previsão de km = soma das distâncias do aluguel; combustível/pedágio/estacionamento seguem nos itens do aluguel
// (zerados na rota própria para não contar duas vezes se a solicitação for recalculada).
app.post('/api/viaticos/solicitacoes/:id/trocar-carro-proprio', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const motivo = String(sanitize(req.body && req.body.motivo) || '').trim();
  if (motivo.length < 5) return res.status(400).json({ error: 'Informe a justificativa da troca.' });
  const solId = Number(req.params.id);
  const sol = (await query('SELECT * FROM erp_viaticos_solicitacoes WHERE id=$1', [solId]))[0];
  if (!sol) return res.status(404).json({ error: 'Viagem não encontrada.' });
  if (sol.status !== 'aguardando_comprovacao') return res.status(409).json({ error: 'A troca só é possível enquanto a viagem aguarda comprovação.' });
  const t = (sol.transporte_detalhes && typeof sol.transporte_detalhes === 'object') ? { ...sol.transporte_detalhes } : {};
  if (t.troca_veiculo) return res.status(409).json({ error: 'Esta viagem já foi trocada para carro próprio.' });
  if (!t.aluguel_carro) return res.status(409).json({ error: 'Esta viagem não foi solicitada com aluguel de carro.' });
  if (t.carro_proprio) return res.status(409).json({ error: 'Esta viagem já tem carro próprio.' });
  const kmAlugados = await query("SELECT id, km_rodado, status FROM erp_viaticos_km WHERE solicitacao_id=$1 AND modelo='alugado' ORDER BY id", [solId]);

  const alugueis = Array.isArray(t.alugueis) ? t.alugueis : [];
  const dist = alugueis.reduce((a, x) => a + (Number(x && x.distancia_km) || 0), 0);
  const diaria = a => (String(a && a.valor_diaria || '').includes(',') ? Number(String(a.valor_diaria).replace(/\./g, '').replace(',', '.')) : Number(a && a.valor_diaria)) || 0;
  const aluguelValor = Number(alugueis.reduce((a, x) => a + diaria(x) * (Number(x && x.dias) || 0), 0).toFixed(2));
  t.carro_proprio = true;
  t.carro_proprio_rota = { distancia_km: dist > 0 ? Number(dist.toFixed(1)) : '', combustivel_valor: 0, pedagio_valor: 0, estacionamento_qtd: 0, estacionamento_valor: 0, trechos: [], manual_override: false, de_aluguel: true };
  t.troca_veiculo = { de: 'aluguel_carro', para: 'carro_proprio', em: new Date().toISOString(), por: req.user.name, motivo: motivo.slice(0, 500), aluguel_valor_mantido: aluguelValor };
  await query('UPDATE erp_viaticos_solicitacoes SET transporte_detalhes=$2 WHERE id=$1', [solId, JSON.stringify(t)]);
  // Km já lançado como "alugado" (sem reembolso) vira carro próprio: taxa vigente, valor recalculado, previsto da rota própria. Um registro já aprovado como
  // alugado volta para a fila (status enviado) para poder gerar a conta a pagar; os demais mantêm o status (rascunho, enviado ou devolvido).
  let kmConvertidos = 0, kmValor = 0;
  if (kmAlugados.length) {
    const taxa = await kmTaxaVigente(), previsto = kmPrevistoDe({ transporte_detalhes: t }, 'proprio');
    for (const k of kmAlugados) {
      const valor = Number((n(k.km_rodado) * taxa).toFixed(2));
      await query(`UPDATE erp_viaticos_km SET modelo='proprio', taxa_km=$2, valor_reembolso=$3, km_previsto=$4,
          status = CASE WHEN status='aprovado' THEN 'enviado' ELSE status END,
          decisao_motivo = CASE WHEN status='aprovado' THEN NULL ELSE decisao_motivo END, updated_at=now() WHERE id=$1`, [k.id, taxa, valor, previsto]);
      kmConvertidos++; kmValor += valor;
    }
  }

  const colab = (await query('SELECT * FROM erp_colaboradores WHERE id=$1', [sol.colaborador_id]))[0];
  const hab = colab ? viaBloqueiosDirecao(colab) : { proprio: [] };
  res.json({ ok: true, km_convertidos: kmConvertidos, km_valor_reembolso: Number(kmValor.toFixed(2)), aluguel_valor_mantido: aluguelValor, km_previsto: dist > 0 ? Number(dist.toFixed(1)) : null, avisos: hab.podeCarroProprio === false ? hab.proprio : [] });
}));

app.post('/api/viaticos/solicitacoes/:id/liberar-comprovacao', requireAuth, requireAdmin, h(async (req, res) => {
  const motivo = String(sanitize(req.body && req.body.motivo) || '');
  if (motivo.length < 5) return res.status(400).json({ error: 'Informe a justificativa do atraso.' });
  const rid = await raizFamilia(req.params.id);
  const up = await query(`UPDATE erp_viaticos_solicitacoes SET comprovacao_liberada_em=NOW(), comprovacao_liberada_por=$2, comprovacao_liberada_motivo=$3
    WHERE id=$1 AND status='aguardando_comprovacao' RETURNING id`, [rid, req.user.name, motivo.slice(0, 500)]);
  if (!up.length) return res.status(400).json({ error: 'Esta solicitação não está aguardando comprovação.' });
  res.json({ ok: true });
}));

// ---- Despesas (itens de comprovação) ----
// As colunas flash_exp_id/flash_status vêm da migração 2026-12-08-viaticos-despesa-flash-pdf.sql. Enquanto ela não foi aplicada, o
// lançamento comum segue como sempre e só a importação do PDF do Flash é recusada, com a explicação (consulta cacheada por 1 min).
let _flashCols = { ok: false, em: 0 };
async function despesaTemColunasFlash() {
  if (_flashCols.ok) return true;
  if (Date.now() - _flashCols.em < 60000) return false;
  const r = await query(`SELECT COUNT(*)::int AS c FROM information_schema.columns WHERE table_name='erp_viaticos_despesas' AND column_name IN ('flash_exp_id','flash_status')`);
  _flashCols = { ok: r[0].c === 2, em: Date.now() };
  return _flashCols.ok;
}
const MSG_SEM_COLUNAS_FLASH = 'A importação do PDF do Flash precisa de uma atualização do banco (migração 2026-12-08-viaticos-despesa-flash-pdf.sql). Peça para aplicá-la e tente de novo.';
app.get('/api/viaticos/solicitacoes/:id/despesas', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  const escopo = await viaticosEscopo(req.user);
  if (escopo) {
    const dona = await query('SELECT 1 FROM erp_viaticos_solicitacoes WHERE id=$1 AND colaborador_id = ANY($2)', [req.params.id, escopo]);
    if (!dona.length) return res.status(403).json({ error: 'Acesso restrito às suas próprias solicitações.' });
  }
  const rows = await query('SELECT * FROM erp_viaticos_despesas WHERE solicitacao_id = ANY($1::int[]) ORDER BY data', [await idsComprovacao(req.params.id)]);
  res.json(rows.map(r => ({ ...r, valor: n(r.valor) })));
}));

app.post('/api/viaticos/solicitacoes/:id/despesas', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const b = req.body;
  if (!['alimentacao', 'aluguel_carro', 'caucao', 'combustivel', 'estacionamento', 'hospedagem', 'outro', 'passagem_aviao', 'passagem_onibus', 'pedagio', 'taxi_uber', 'veiculo'].includes(b.categoria)) return res.status(400).json({ error: 'Categoria inválida.' });
  if (!isDate(b.data)) return res.status(400).json({ error: 'Data inválida.' });
  const valor = Number(b.valor);
  if (!isFinite(valor) || valor <= 0) return res.status(400).json({ error: 'Valor deve ser maior que zero.' });
  // Importação do PDF do Flash: o ID da despesa (EXP-xxxx) é único; reenviar o mesmo PDF não duplica (o índice parcial é a garantia).
  const expId = typeof b.flash_exp_id === 'string' && /^EXP-\d{1,12}$/.test(b.flash_exp_id) ? b.flash_exp_id : null;
  const fStatus = expId && ['Finalizada', 'Aberta', 'Reprovada', 'Cancelada'].includes(b.flash_status) ? b.flash_status : null;
  if (expId && !(await despesaTemColunasFlash())) return res.status(409).json({ error: MSG_SEM_COLUNAS_FLASH });
  const ins = expId
    ? await query(`INSERT INTO erp_viaticos_despesas (solicitacao_id, categoria, data, valor, descricao, flash_exp_id, flash_status)
        VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (flash_exp_id) WHERE flash_exp_id IS NOT NULL DO NOTHING RETURNING id`,
        [await raizFamilia(req.params.id), b.categoria, b.data, valor, sanitize(b.descricao), expId, fStatus])
    : await query(`INSERT INTO erp_viaticos_despesas (solicitacao_id, categoria, data, valor, descricao)
        VALUES ($1,$2,$3,$4,$5) RETURNING id`, [await raizFamilia(req.params.id), b.categoria, b.data, valor, sanitize(b.descricao)]);
  if (!ins.length) return res.json({ ok: true, duplicada: true });
  res.json({ ok: true, id: ins[0].id });
}));

app.put('/api/viaticos/despesas/:id', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const b = req.body;
  if (!['alimentacao', 'aluguel_carro', 'caucao', 'combustivel', 'estacionamento', 'hospedagem', 'outro', 'passagem_aviao', 'passagem_onibus', 'pedagio', 'taxi_uber', 'veiculo'].includes(b.categoria)) return res.status(400).json({ error: 'Categoria inválida.' });
  if (!isDate(b.data)) return res.status(400).json({ error: 'Data inválida.' });
  const valor = Number(b.valor);
  if (!isFinite(valor) || valor <= 0) return res.status(400).json({ error: 'Valor deve ser maior que zero.' });
  await query(`UPDATE erp_viaticos_despesas SET categoria=$1, data=$2, valor=$3, descricao=$4 WHERE id=$5`,
    [b.categoria, b.data, valor, sanitize(b.descricao), req.params.id]);
  res.json({ ok: true });
}));

// Vincula uma despesa já lançada (ex.: pelo Excel) ao ID e status do Flash lidos do PDF, sem lançar de novo.
app.patch('/api/viaticos/despesas/:id/flash', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const b = req.body || {};
  if (typeof b.flash_exp_id !== 'string' || !/^EXP-\d{1,12}$/.test(b.flash_exp_id)) return res.status(400).json({ error: 'ID do Flash inválido.' });
  if (!['Finalizada', 'Aberta', 'Reprovada', 'Cancelada'].includes(b.flash_status)) return res.status(400).json({ error: 'Status do Flash inválido.' });
  if (!(await despesaTemColunasFlash())) return res.status(409).json({ error: MSG_SEM_COLUNAS_FLASH });
  try {
    const up = await query('UPDATE erp_viaticos_despesas SET flash_exp_id=$1, flash_status=$2 WHERE id=$3 AND flash_exp_id IS NULL RETURNING id', [b.flash_exp_id, b.flash_status, req.params.id]);
    if (!up.length) return res.status(409).json({ error: 'A despesa não existe ou já está ligada a um ID do Flash.' });
  } catch (e) { if (e && e.code === '23505') return res.status(409).json({ error: 'Este ID do Flash já está em outra despesa.' }); throw e; }
  res.json({ ok: true });
}));

app.delete('/api/viaticos/despesas/:id', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  await query('DELETE FROM erp_viaticos_despesas WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// Limpa TODAS as despesas de uma solicitacao, para refazer a comprovacao do
// zero. Existe porque uma importacao que saiu errada deixava o usuario
// excluindo linha por linha: na solicitacao 60, um duplo clique no confirmar
// gerou 94 linhas de um arquivo de 47, e a pessoa apagou 9 na mao antes de
// desistir. Devolve quantas sairam e a soma, que e o que a tela mostra na
// confirmacao e o que vai para o log de auditoria.
app.delete('/api/viaticos/solicitacoes/:id/despesas', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  // Sem checagem de escopo aqui, de proposito: requireEdit('viaticos') so passa
  // admin ou quem tem nivel 'edit' na pagina, e viaticosEscopo devolve null
  // justamente nesses dois casos. Um if (escopo) neste ponto seria codigo morto
  // se passando por guarda de seguranca. E o mesmo motivo pelo qual o POST e o
  // DELETE de despesa individual tambem nao checam.
  const apagadas = await query('DELETE FROM erp_viaticos_despesas WHERE solicitacao_id = ANY($1::int[]) RETURNING valor', [await idsFamilia(req.params.id)]);
  const total = apagadas.reduce((acc, r) => acc + n(r.valor), 0);
  res.json({ ok: true, removidas: apagadas.length, total });
}));

// ---- Dashboard / KPIs ----
// ---- Configuração global (preço do combustível p/ cálculo de rota) ----
//
// O preço não é mais digitado: é buscado automaticamente no Levantamento de
// Preços de Combustíveis da ANP (média nacional, Gasolina Comum, planilha
// semanal oficial em gov.br) e recebe uma margem (10% por padrão, ajustável)
// para cobrir a variação entre postos. Guardamos a decomposição completa
// (valor bruto da ANP, margem aplicada, semana de referência) para exibir
// discriminado na tela, como pedido — nada fica "escondido" no valor final.
//
// A ANP publica um arquivo por semana (domingo a sábado) num nome previsível
// (resumo_semanal_lpc_AAAA-MM-DD_AAAA-MM-DD.xlsx). Não existe uma API JSON
// oficial; buscamos esse XLSX diretamente e lemos a aba "BRASIL". Como o dia
// exato da publicação pode variar, tentamos a semana mais recente já
// concluída e, se ainda não publicada, recuamos semana a semana (até 6).
const ANP_BASE_URL = 'https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/arquivos-lpc';
const ANP_RETENTAR_APOS_FALHA_H = 6; // após falha automática, só tenta de novo depois disso
const ANP_REFRESH_DIAS = 3; // ANP atualiza 1x/semana; conferir a cada poucos dias evita bater no site à toa

// Lê o resumo semanal (XLSX) da ANP e devolve o preço médio da gasolina comum no Brasil (aba BRASIL), ou null se o arquivo não servir.
async function lerResumoANP(url) {
  const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) return null;
  const wb = XLSX.read(Buffer.from(await resp.arrayBuffer()), { type: 'buffer' });
  const ws = wb.Sheets['BRASIL'];
  if (!ws) return null;
  const linhas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, blankrows: false });
  const linha = linhas.find(r => String(r[3] || '').trim().toUpperCase() === 'GASOLINA COMUM');
  const valor = linha ? Number(linha[6]) : NaN;
  return isFinite(valor) && valor > 0 ? valor : null;
}

// Fonte principal: a própria página "últimas semanas pesquisadas" da ANP lista os arquivos semanais. O padrão do nome mudou ao longo do tempo
// (resumo_semanal_lpc_2026-10-04_2026-10-10.xlsx → resumo_semanal_lpc_2026_11_29-2026_12_05.xlsx, misturando "_" e "-"), então não dá para adivinhar:
// lê-se a listagem, extrai-se a data final de cada link e usa-se o mais recente.
const ANP_PAGINA_SEMANAS = 'https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas';
async function buscarPrecoANPPelaListagem() {
  const resp = await fetch(ANP_PAGINA_SEMANAS, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
  if (!resp.ok) throw new Error('listagem da ANP respondeu ' + resp.status);
  const html = await resp.text();
  const links = [...new Set([...html.matchAll(/href="([^"]*resumo_semanal_lpc[^"]*\.xlsx)"/gi)].map(m => m[1]))]
    .map(u => { const m = u.match(/lpc_(\d{4})[-_](\d{2})[-_](\d{2})[-_]+(\d{4})[-_](\d{2})[-_](\d{2})/); return m ? { u: new URL(u, ANP_PAGINA_SEMANAS).href, fim: `${m[4]}-${m[5]}-${m[6]}` } : null; })
    .filter(Boolean).sort((a, b) => b.fim.localeCompare(a.fim));
  for (const l of links.slice(0, 3)) {   // o mais recente; se vier ilegível, tenta as duas semanas anteriores
    try { const valor = await lerResumoANP(l.u); if (valor) return { valor, semanaFim: l.fim }; } catch (e) { /* tenta o próximo */ }
  }
  throw new Error('nenhum arquivo semanal legível na listagem da ANP');
}

async function buscarPrecoANP() {
  try { return await buscarPrecoANPPelaListagem(); } catch (e) { console.error('[anp] listagem:', e.message); }
  // Plano B: adivinha o nome do arquivo (padrão antigo, com hífens) nas últimas semanas.
  const [Y, M, D] = hojeISO().split('-').map(Number);
  const hojeUTC = Date.UTC(Y, M - 1, D);
  const dow = new Date(hojeUTC).getUTCDay(); // 0=domingo .. 6=sábado
  let sabado = hojeUTC - ((dow - 6 + 7) % 7) * 86400000; // sábado da última semana já concluída
  const iso = ms => new Date(ms).toISOString().slice(0, 10);

  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const domingo = sabado - 6 * 86400000;
    const anosPossiveis = [...new Set([new Date(domingo).getUTCFullYear(), new Date(sabado).getUTCFullYear()])];
    for (const ano of anosPossiveis) {
      const nomes = [`${iso(domingo)}_${iso(sabado)}`, `${iso(domingo).replace(/-/g, '_')}-${iso(sabado).replace(/-/g, '_')}`];
      for (const nome of nomes) {
        try {
          const valor = await lerResumoANP(`${ANP_BASE_URL}/${ano}/resumo_semanal_lpc_${nome}.xlsx`);
          if (valor) return { valor, semanaFim: iso(sabado) };
        } catch (e) { /* tenta a próxima combinação */ }
      }
    }
    sabado -= 7 * 86400000;
  }
  throw new Error('não foi possível obter o preço da ANP (site fora do ar ou formato do arquivo alterado)');
}

// Reconsulta a ANP se o valor estiver desatualizado (ou se forcar=true, usado
// pelo botão "Atualizar agora"). Em falha automática, mantém o último valor
// bom e só registra o erro para diagnóstico — nunca deixa o cálculo de rota
// sem preço por causa de uma falha temporária do site da ANP.
async function atualizarPrecoANPSeNecessario(forcar) {
  const cfg = (await query('SELECT * FROM erp_viaticos_config WHERE id=1'))[0] || {};
  const stale = !cfg.combustivel_anp_atualizado_em ||
    (Date.now() - new Date(cfg.combustivel_anp_atualizado_em).getTime()) > ANP_REFRESH_DIAS * 86400000;
  if (!forcar && !stale) return cfg;
  // última tentativa automática falhou há pouco: não insiste (cada tentativa pode levar dezenas de segundos com a ANP fora do ar)
  if (!forcar && cfg.combustivel_anp_erro && cfg.updated_at && Date.now() - new Date(cfg.updated_at).getTime() < ANP_RETENTAR_APOS_FALHA_H * 3600000) return cfg;

  try {
    const { valor, semanaFim } = await buscarPrecoANP();
    const margem = cfg.combustivel_margem_pct != null ? n(cfg.combustivel_margem_pct) : 10;
    const final = Number((valor * (1 + margem / 100)).toFixed(2));
    await query(`INSERT INTO erp_viaticos_config (id, preco_combustivel_litro, combustivel_anp_valor, combustivel_margem_pct, combustivel_anp_semana_fim, combustivel_anp_atualizado_em, combustivel_anp_erro, updated_at)
      VALUES (1,$1,$2,$3,$4,now(),NULL,now())
      ON CONFLICT (id) DO UPDATE SET preco_combustivel_litro=excluded.preco_combustivel_litro, combustivel_anp_valor=excluded.combustivel_anp_valor,
        combustivel_margem_pct=excluded.combustivel_margem_pct, combustivel_anp_semana_fim=excluded.combustivel_anp_semana_fim,
        combustivel_anp_atualizado_em=excluded.combustivel_anp_atualizado_em, combustivel_anp_erro=NULL, updated_at=now()`,
      [final, valor, margem, semanaFim]);
  } catch (e) {
    console.error('[anp]', e.message);
    await query(`INSERT INTO erp_viaticos_config (id, combustivel_anp_erro, updated_at) VALUES (1,$1,now())
      ON CONFLICT (id) DO UPDATE SET combustivel_anp_erro=excluded.combustivel_anp_erro, updated_at=now()`, [e.message]);
    if (forcar) throw e; // acionado manualmente: o usuário precisa saber que falhou agora
  }
  return (await query('SELECT * FROM erp_viaticos_config WHERE id=1'))[0];
}

app.get('/api/viaticos/config', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  // espera no máx. 4 s pela atualização da ANP; passou disso, responde com o último valor conhecido (a tela de viáticos não pode travar por causa do site da ANP)
  const cfg = (await Promise.race([atualizarPrecoANPSeNecessario(false).catch(() => null), new Promise(r => setTimeout(() => r(null), 4000))]))
    || (await query('SELECT * FROM erp_viaticos_config WHERE id=1'))[0] || {};
  res.json({
    preco_combustivel_litro: cfg.preco_combustivel_litro != null ? n(cfg.preco_combustivel_litro) : null,
    combustivel_anp_valor: cfg.combustivel_anp_valor != null ? n(cfg.combustivel_anp_valor) : null,
    combustivel_margem_pct: cfg.combustivel_margem_pct != null ? n(cfg.combustivel_margem_pct) : 10,
    combustivel_anp_semana_fim: cfg.combustivel_anp_semana_fim || null,
    combustivel_anp_atualizado_em: cfg.combustivel_anp_atualizado_em || null,
    combustivel_anp_erro: cfg.combustivel_anp_erro || null,
    km_taxa_reembolso: cfg.km_taxa_reembolso != null ? n(cfg.km_taxa_reembolso) : KM_TAXA_PADRAO
  });
}));

// Força a busca agora, ignorando a janela de atualização — usado pelo botão
// "Atualizar agora" na tela de Configurações. Ao contrário da checagem
// automática, aqui a falha é reportada ao usuário (ele pediu a ação).
app.post('/api/viaticos/config/atualizar-anp', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  try {
    const cfg = await atualizarPrecoANPSeNecessario(true);
    res.json({
      ok: true,
      preco_combustivel_litro: n(cfg.preco_combustivel_litro),
      combustivel_anp_valor: n(cfg.combustivel_anp_valor),
      combustivel_anp_semana_fim: cfg.combustivel_anp_semana_fim
    });
  } catch (e) {
    res.status(502).json({ error: `Não foi possível buscar o preço na ANP agora (${e.message}). O último valor conhecido continua sendo usado nos cálculos.` });
  }
}));

// Ajusta apenas a margem sobre o valor da ANP (o preço final é sempre
// recalculado a partir do último valor bruto conhecido — não se digita mais
// o preço final diretamente).
app.put('/api/viaticos/config', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const margem = Number(req.body.margem_pct);
  if (!isFinite(margem) || margem < 0 || margem > 200) return res.status(400).json({ error: 'Margem inválida (use um percentual entre 0 e 200).' });
  const cfg = (await query('SELECT * FROM erp_viaticos_config WHERE id=1'))[0];
  const anpValor = cfg && cfg.combustivel_anp_valor != null ? n(cfg.combustivel_anp_valor) : null;
  const final = anpValor != null ? Number((anpValor * (1 + margem / 100)).toFixed(2)) : (cfg ? n(cfg.preco_combustivel_litro) : null);
  // A taxa por km é opcional no corpo: a tela de configurações manda as duas
  // juntas, mas quem só mexe na margem não pode zerar a taxa sem querer.
  let taxa = cfg && cfg.km_taxa_reembolso != null ? n(cfg.km_taxa_reembolso) : KM_TAXA_PADRAO;
  if (req.body.km_taxa_reembolso !== undefined && req.body.km_taxa_reembolso !== '') {
    const t = Number(req.body.km_taxa_reembolso);
    if (!isFinite(t) || t < 0 || t > 20) return res.status(400).json({ error: 'Taxa por km inválida (use um valor entre 0 e 20).' });
    taxa = Number(t.toFixed(2));
  }
  await query(`INSERT INTO erp_viaticos_config (id, combustivel_margem_pct, preco_combustivel_litro, km_taxa_reembolso, updated_at) VALUES (1,$1,$2,$3,now())
    ON CONFLICT (id) DO UPDATE SET combustivel_margem_pct=excluded.combustivel_margem_pct, preco_combustivel_litro=excluded.preco_combustivel_litro, km_taxa_reembolso=excluded.km_taxa_reembolso, updated_at=now()`,
    [margem, final, taxa]);
  res.json({ ok: true });
}));

// ============================================================
// VIÁTICOS — comprovação de quilometragem
//
// O ressarcimento por km NÃO é combustível: a empresa custeia o combustível de
// qualquer forma, e ele já entra na previsão da viagem. Os R$ 0,70/km ressarcem
// o USO do carro próprio — seguro, manutenção, depreciação, pneus. Daí a taxa
// valer só para 'proprio'.
//
// No ALUGADO o registro existe igual, com valor zero: o desgaste é da locadora.
// Serve de base de dados e de comparativo com o km previsto — e é o que permite
// conferir franquia e km excedente na fatura.
// ============================================================
const KM_TAXA_PADRAO = 0.70;
// Acima disso o número é erro de digitação, não viagem: 1.200 virando 12.000 é
// o engano típico do odômetro. Recusar é melhor que mandar para aprovação um
// reembolso de cinco dígitos que alguém pode aprovar no automático.
const KM_TETO_ABSOLUTO = 20000;
const KM_FATOR_TETO = 3;        // ou 3x o previsto, o que for menor
const KM_TOLERANCIA_PCT = 20;   // acima disso, justificativa obrigatória

// Vencimento do reembolso: SEMPRE dia 5 do mês seguinte ao da aprovação. Assim
// tudo que foi aprovado no mês é apurado junto e pago de uma vez, em vez de
// pingar um reembolso por viagem ao longo do mês.
//
// Aritmética em string, não em Date: `new Date('2026-01-31')` mais um mês
// escorrega para março, e qualquer conversão de fuso muda o dia. Aqui o dia é
// fixo (5), então só o par ano/mês precisa avançar.
const KM_DIA_VENCIMENTO = 5;
function kmVencimentoReembolso(hoje) {
  const [a, m] = String(hoje).slice(0, 10).split('-').map(Number);
  const ano = m === 12 ? a + 1 : a;
  const mes = m === 12 ? 1 : m + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(KM_DIA_VENCIMENTO).padStart(2, '0')}`;
}

async function kmTaxaVigente() {
  const c = (await query('SELECT km_taxa_reembolso FROM erp_viaticos_config WHERE id=1'))[0];
  return c && c.km_taxa_reembolso != null ? n(c.km_taxa_reembolso) : KM_TAXA_PADRAO;
}

// O km previsto na solicitação vive em transporte_detalhes, em lugares
// diferentes conforme o modelo: o carro próprio tem uma rota só; o aluguel é
// uma lista, e a distância prevista é a soma dela.
function kmPrevistoDe(sol, modelo) {
  const t = (sol && sol.transporte_detalhes && typeof sol.transporte_detalhes === 'object') ? sol.transporte_detalhes : {};
  if (modelo === 'proprio') {
    const r = t.carro_proprio_rota || {};
    const v = Number(r.distancia_km);
    return isFinite(v) && v > 0 ? v : null;
  }
  const soma = (Array.isArray(t.alugueis) ? t.alugueis : [])
    .reduce((s, a) => s + (Number(a && a.distancia_km) || 0), 0);
  return soma > 0 ? soma : null;
}

// Quem pode mexer na comprovação daquela viagem: o próprio colaborador (mesmo
// que só tenha leitura em Viáticos — é a viagem dele) ou quem edita a seção.
async function kmPodeMexer(user, solicitacaoId) {
  if (user.role === 'admin' || canEdit(user, 'viaticos')) return true;
  const escopo = await viaticosEscopo(user);
  if (!escopo) return true;
  const r = await query('SELECT 1 FROM erp_viaticos_solicitacoes WHERE id=$1 AND colaborador_id = ANY($2)',
    [Number(solicitacaoId), escopo]);
  return r.length > 0;
}

// Trava do odômetro: ele não anda para trás. O km inicial informado precisa ser
// pelo menos o km final da última leitura daquela placa. Pega dígito trocado e
// tira o espaço para número inventado — quem informa um km inicial menor que o
// último conhecido está contradizendo o próprio histórico.
async function kmUltimaLeitura(placa, ignorarId) {
  if (!placa) return null;
  const r = await query(
    `SELECT k.id, k.km_final, k.solicitacao_id, s.data_fim
       FROM erp_viaticos_km k JOIN erp_viaticos_solicitacoes s ON s.id = k.solicitacao_id
      WHERE k.veiculo_placa = $1 AND k.status <> 'rejeitado' AND ($2::int IS NULL OR k.id <> $2)
      ORDER BY k.km_final DESC LIMIT 1`, [placa, ignorarId || null]);
  return r[0] || null;
}

function kmFotos(anexos) {
  const tem = t => anexos.some(a => a.doc_tipo === t);
  return { inicial: tem('odometro_inicial'), final: tem('odometro_final') };
}

async function kmCarregar(id) {
  const r = await query('SELECT * FROM erp_viaticos_km WHERE id=$1', [Number(id)]);
  if (!r.length) return null;
  const km = r[0];
  const anexos = await query(
    `SELECT id, doc_tipo, file_name, mime_type, byte_size, created_at
       FROM erp_attachments WHERE entity_type='viatico_km' AND entity_id=$1 ORDER BY id`, [km.id]);
  const sol = (await query('SELECT * FROM erp_viaticos_solicitacoes WHERE id=$1', [km.solicitacao_id]))[0] || null;
  return { km, anexos, sol, fotos: kmFotos(anexos) };
}

function kmSerializar(km, anexos) {
  return {
    ...km,
    km_inicial: n(km.km_inicial), km_final: n(km.km_final), km_rodado: n(km.km_rodado),
    km_previsto: km.km_previsto != null ? n(km.km_previsto) : null,
    taxa_km: km.taxa_km != null ? n(km.taxa_km) : null,
    valor_reembolso: n(km.valor_reembolso),
    fotos: kmFotos(anexos || []),
    anexos: anexos || []
  };
}

// ---- Listar / fila de aprovação ----
app.get('/api/viaticos/km', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  const escopo = await viaticosEscopo(req.user);
  const cond = [], params = [];
  if (escopo) { params.push(escopo); cond.push(`s.colaborador_id = ANY($${params.length})`); }
  if (req.query.solicitacao_id) { params.push(Number(req.query.solicitacao_id)); cond.push(`k.solicitacao_id = $${params.length}`); }
  if (['rascunho', 'enviado', 'aprovado', 'rejeitado'].includes(req.query.status)) {
    params.push(req.query.status); cond.push(`k.status = $${params.length}`);
  }
  const rows = await query(`
    SELECT k.*, TO_CHAR(k.data_trajeto, 'YYYY-MM-DD') AS data_trajeto, s.ordem_trabalho, s.destino, s.data_inicio, s.data_fim, c.name AS colaborador_nome,
           (SELECT COALESCE(json_agg(json_build_object('id', a.id, 'doc_tipo', a.doc_tipo,
                     'file_name', a.file_name, 'mime_type', a.mime_type, 'byte_size', a.byte_size)
                     ORDER BY a.id), '[]'::json)
              FROM erp_attachments a WHERE a.entity_type='viatico_km' AND a.entity_id=k.id) AS anexos
      FROM erp_viaticos_km k
      JOIN erp_viaticos_solicitacoes s ON s.id = k.solicitacao_id
      JOIN erp_colaboradores c ON c.id = s.colaborador_id
     ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
     ORDER BY (k.status = 'enviado') DESC, k.enviado_em DESC NULLS LAST, k.data_trajeto NULLS LAST, k.id DESC`, params);
  // Quem pode o quê vem do SERVIDOR, não da permissão da página. Comprovar a
  // própria quilometragem é do colaborador de campo, que tem só LEITURA em
  // Viáticos — a tela não tem como deduzir isso de `READONLY` sem repetir aqui
  // a regra que já existe no `kmPodeMexer`, e repetir é o que sai do lugar.
  const pode = {
    informar: req.query.solicitacao_id ? await kmPodeMexer(req.user, req.query.solicitacao_id) : false,
    aprovar: req.user.role === 'admin' || canEdit(req.user, 'viaticos')
  };
  res.json({
    taxa_vigente: await kmTaxaVigente(),
    tolerancia_pct: KM_TOLERANCIA_PCT,
    // O vencimento do reembolso vem junto para a tela dizer a data ao aprovar,
    // em vez de prometer "hoje" e gravar outra coisa.
    vencimento_reembolso: kmVencimentoReembolso(hojeISO()),
    pode,
    registros: rows.map(r => kmSerializar(r, Array.isArray(r.anexos) ? r.anexos : []))
  });
}));

// ---- Criar/editar o rascunho ----
// Nasce como RASCUNHO de propósito: as fotos só podem ser anexadas depois que a
// linha existe (o anexo precisa de um id), e enviar sem foto não pode passar.
app.post('/api/viaticos/solicitacoes/:id/km', requireAuth, h(async (req, res) => {
  const solId = Number(req.params.id);
  if (!(await kmPodeMexer(req.user, solId))) return res.status(403).json({ error: 'Esta viagem é de outro colaborador.' });
  const sol = (await query('SELECT * FROM erp_viaticos_solicitacoes WHERE id=$1', [solId]))[0];
  if (!sol) return res.status(404).json({ error: 'Viagem não encontrada.' });

  const modelo = req.body.modelo === 'alugado' ? 'alugado' : 'proprio';
  const t = (sol.transporte_detalhes && typeof sol.transporte_detalhes === 'object') ? sol.transporte_detalhes : {};
  if (modelo === 'proprio' && !t.carro_proprio) {
    return res.status(409).json({ error: 'Esta viagem não foi solicitada com carro próprio.' });
  }
  if (modelo === 'alugado' && t.troca_veiculo) {
    return res.status(409).json({ error: 'Esta viagem foi trocada de aluguel para carro próprio: informe a quilometragem como carro próprio.' });
  }
  if (modelo === 'alugado' && !t.aluguel_carro) {
    return res.status(409).json({ error: 'Esta viagem não foi solicitada com carro alugado.' });
  }
  // Comprovar quilometragem antes do fim da viagem não faz sentido: o odômetro
  // final ainda vai mudar.
  if (hojeISO() < String(sol.data_fim).slice(0, 10)) {
    return res.status(409).json({ error: `A viagem termina em ${brDateBR(sol.data_fim)}. A quilometragem se comprova depois do retorno.` });
  }

  const ini = Number(req.body.km_inicial), fim = Number(req.body.km_final);
  if (!isFinite(ini) || ini < 0) return res.status(400).json({ error: 'Informe o odômetro inicial.' });
  if (!isFinite(fim) || fim < 0) return res.status(400).json({ error: 'Informe o odômetro final.' });
  if (fim <= ini) return res.status(400).json({ error: 'O odômetro final tem de ser maior que o inicial.' });
  const rodado = Number((fim - ini).toFixed(1));

  const previsto = kmPrevistoDe(sol, modelo);
  const teto = Math.min(KM_TETO_ABSOLUTO, previsto ? previsto * KM_FATOR_TETO : KM_TETO_ABSOLUTO);
  if (rodado > teto) {
    return res.status(400).json({
      error: `${rodado} km é muito acima do previsto para esta viagem (${previsto ? previsto + ' km previstos' : 'sem previsão'}). Confira os números do odômetro — o limite aceito aqui é ${Math.round(teto)} km.`
    });
  }

  // Data do trajeto: obrigatória em registro novo e dentro do período da OT (uma viagem pode ter vários trajetos, cada um no seu dia).
  const dataTraj = String(req.body.data_trajeto || '').slice(0, 10);
  if (dataTraj && !/^\d{4}-\d{2}-\d{2}$/.test(dataTraj)) return res.status(400).json({ error: 'Data do trajeto inválida.' });
  if (!dataTraj && !req.body.id) return res.status(400).json({ error: 'Informe a data do trajeto.' });
  if (dataTraj && (dataTraj < String(sol.data_inicio).slice(0, 10) || dataTraj > String(sol.data_fim).slice(0, 10))) {
    return res.status(400).json({ error: `A data do trajeto deve estar dentro do período da viagem (${brDateBR(sol.data_inicio)} a ${brDateBR(sol.data_fim)}).` });
  }
  const trajetoTxt = (sanitize(req.body.trajeto) || '').slice(0, 120) || null;

  const placa = sanitize(req.body.veiculo_placa) || null;
  const ultima = await kmUltimaLeitura(placa, req.body.id ? Number(req.body.id) : null);
  if (ultima && ini < n(ultima.km_final)) {
    return res.status(409).json({
      error: `O odômetro deste veículo já marcava ${n(ultima.km_final)} km na viagem ${ultima.solicitacao_id}. Um odômetro não anda para trás — confira a leitura inicial.`
    });
  }

  const taxa = modelo === 'proprio' ? await kmTaxaVigente() : null;
  const valor = modelo === 'proprio' ? Number((rodado * taxa).toFixed(2)) : 0;
  const just = sanitize(req.body.justificativa) || null;

  // Edição de um rascunho já existente (ou de um rejeitado, que volta a ser
  // editável para o colaborador corrigir e reenviar).
  if (req.body.id) {
    const atual = (await query('SELECT * FROM erp_viaticos_km WHERE id=$1 AND solicitacao_id=$2', [Number(req.body.id), solId]))[0];
    if (!atual) return res.status(404).json({ error: 'Registro de quilometragem não encontrado.' });
    if (!['rascunho', 'rejeitado'].includes(atual.status)) {
      return res.status(409).json({ error: 'Só um rascunho ou um registro rejeitado pode ser editado.' });
    }
    await query(
      `UPDATE erp_viaticos_km SET modelo=$1, veiculo_placa=$2, veiculo_modelo=$3, km_inicial=$4, km_final=$5,
          km_rodado=$6, km_previsto=$7, taxa_km=$8, valor_reembolso=$9, justificativa=$10,
          data_trajeto=COALESCE($12::date, data_trajeto), trajeto=$13,
          status='rascunho', decisao_motivo=NULL, updated_at=now() WHERE id=$11`,
      [modelo, placa, sanitize(req.body.veiculo_modelo) || null, ini, fim, rodado, previsto, taxa, valor, just, atual.id, dataTraj || null, trajetoTxt]);
    return res.json({ ok: true, id: atual.id, km_rodado: rodado, valor_reembolso: valor });
  }

  const ins = await query(
    `INSERT INTO erp_viaticos_km (solicitacao_id, modelo, veiculo_placa, veiculo_modelo, km_inicial, km_final,
        km_rodado, km_previsto, taxa_km, valor_reembolso, justificativa, created_by, data_trajeto, trajeto)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
    [solId, modelo, placa, sanitize(req.body.veiculo_modelo) || null, ini, fim, rodado, previsto, taxa, valor, just, req.user.id, dataTraj, trajetoTxt]);
  res.json({ ok: true, id: ins[0].id, km_rodado: rodado, valor_reembolso: valor });
}));

// ---- Enviar para aprovação ----
app.post('/api/viaticos/km/:id/enviar', requireAuth, h(async (req, res) => {
  const dados = await kmCarregar(req.params.id);
  if (!dados) return res.status(404).json({ error: 'Registro não encontrado.' });
  if (!(await kmPodeMexer(req.user, dados.km.solicitacao_id))) return res.status(403).json({ error: 'Esta viagem é de outro colaborador.' });
  if (!['rascunho', 'rejeitado'].includes(dados.km.status)) {
    return res.status(409).json({ error: 'Este registro já foi enviado.' });
  }
  // As fotos são a prova. Sem elas o número é só uma afirmação.
  const faltam = [];
  if (!dados.fotos.inicial) faltam.push('foto do odômetro no início');
  if (!dados.fotos.final) faltam.push('foto do odômetro no fim');
  if (faltam.length) return res.status(409).json({ error: `Falta anexar: ${faltam.join(' e ')}.`, faltam });

  // Justificativa é cobrada só quando o rodado estoura o previsto — pedir
  // sempre transforma o campo em formalidade preenchida no automático.
  const prev = dados.km.km_previsto != null ? n(dados.km.km_previsto) : null;
  const rodado = n(dados.km.km_rodado);
  const excedeu = prev != null && rodado > prev * (1 + KM_TOLERANCIA_PCT / 100);
  if (excedeu && !sanitize(dados.km.justificativa)) {
    return res.status(409).json({
      error: `Rodou ${rodado} km contra ${prev} km previstos (${Math.round(100 * (rodado / prev - 1))}% a mais). Explique o que aconteceu antes de enviar.`
    });
  }

  await query(`UPDATE erp_viaticos_km SET status='enviado', enviado_por=$1, enviado_em=now(), updated_at=now() WHERE id=$2`,
    [req.user.id, dados.km.id]);
  res.json({ ok: true, excedeu });
}));

// ---- Aprovar / rejeitar ----
// Aprovar um reembolso de carro próprio GERA a conta a pagar: é isso que
// "aprovado" significa para quem recebe. A categoria é "Viáticos" — a mesma dos
// demais reembolsos, que contam no realizado (o repasse à Flash é que não conta).
app.post('/api/viaticos/km/:id/decidir', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const dados = await kmCarregar(req.params.id);
  if (!dados) return res.status(404).json({ error: 'Registro não encontrado.' });
  if (dados.km.status !== 'enviado') return res.status(409).json({ error: 'Só um registro enviado pode ser aprovado ou rejeitado.' });
  const aprovar = req.body.aprovar === true;
  const motivo = sanitize(req.body.motivo) || null;
  if (!aprovar && !motivo) return res.status(400).json({ error: 'Diga o que precisa ser corrigido — o colaborador vai reenviar.' });

  if (!aprovar) {
    await query(`UPDATE erp_viaticos_km SET status='rejeitado', decisao_motivo=$1, decidido_por=$2, decidido_em=now(), updated_at=now() WHERE id=$3`,
      [motivo, req.user.id, dados.km.id]);
    return res.json({ ok: true, status: 'rejeitado' });
  }

  let payableId = null, vencimentoPag = null;
  const valor = n(dados.km.valor_reembolso);
  if (dados.km.modelo === 'proprio' && valor > 0) {
    const colab = (await query('SELECT name, pix_chave FROM erp_colaboradores WHERE id=$1', [dados.sol.colaborador_id]))[0];
    const nome = (colab && colab.name) || 'Colaborador';
    // O reembolso é pago À PESSOA, então o fornecedor é ela. Os reembolsos que
    // já existem em Contas a Pagar seguem esse mesmo padrão.
    let forn = (await query('SELECT id, cnpj, pix_key FROM erp_suppliers WHERE lower(name)=lower($1) LIMIT 1', [nome]))[0];
    if (!forn) {
      forn = (await query(
        `INSERT INTO erp_suppliers (name, category, status) VALUES ($1,'Viáticos','ativo') RETURNING id, cnpj, pix_key`, [nome]))[0];
    }
    // Viagem com vários trajetos: o reembolso é um pagamento só. Se outro trajeto da mesma viagem já gerou título que
    // ainda está pendente e não foi para a tesouraria, soma nele; senão (já pago/enviado) cria um título novo.
    const irmao = (await query(
      `SELECT p.id, p.amount, p.notes FROM erp_viaticos_km k JOIN erp_payables p ON p.id = k.payable_id
        WHERE k.solicitacao_id=$1 AND k.id<>$2 AND k.status='aprovado' AND p.status='pendente' AND p.enviado_tesouraria_em IS NULL
        ORDER BY p.id LIMIT 1`, [dados.km.solicitacao_id, dados.km.id]))[0];
    const dt = dados.km.data_trajeto ? new Date(dados.km.data_trajeto).toISOString().slice(0, 10).split('-').reverse().join('/') : null;
    const linhaNota = `${n(dados.km.km_rodado)} km x R$ ${n(dados.km.taxa_km).toFixed(2)}/km${dt ? ` (trajeto de ${dt})` : ''}`;
    if (irmao) {
      const novoTotal = Number((n(irmao.amount) + valor).toFixed(2));
      await query('UPDATE erp_payables SET amount=$1, notes=$2 WHERE id=$3',
        [novoTotal, `${irmao.notes || ''} + ${linhaNota} — viagem ${dados.km.solicitacao_id}`, irmao.id]);
      await query(`UPDATE erp_viaticos_km SET status='aprovado', decisao_motivo=$1, decidido_por=$2, decidido_em=now(), payable_id=$3, updated_at=now() WHERE id=$4`,
        [motivo, req.user.id, irmao.id, dados.km.id]);
      return res.json({ ok: true, status: 'aprovado', payable_id: irmao.id, valor, vencimento: null, somado_em: irmao.id, total_titulo: novoTotal });
    }
    const ot = dados.sol.ordem_trabalho ? ` - OT ${dados.sol.ordem_trabalho}` : '';
    // A chave PIX é a do cadastro do colaborador; na falta dela, a do fornecedor. Sem nenhuma, o título nasce sem forma e a revisão completa.
    const chavePix = (colab && String(colab.pix_chave || '').trim()) || String(forn.pix_key || '').trim();
    const vencimento = kmVencimentoReembolso(hojeISO());
    const p = await query(
      `INSERT INTO erp_payables (supplier_id, description, category, amount, due_date, status, notes, created_by, payment_method, pix_key, pix_key_tipo)
       VALUES ($1,$2,'Viáticos',$3,$4,'pendente',$5,$6,$7,$8,$9) RETURNING id`,
      [forn.id, `Reembolso km - ${nome}${ot}`, valor, vencimento,
       `${linhaNota} — viagem ${dados.km.solicitacao_id}`,
       req.user.id, chavePix ? 'pix' : null, chavePix || null, chavePix ? lote.pixTipoDeduzir(chavePix, String(forn.cnpj || '').replace(/\D/g, '')) : null]);
    payableId = p[0].id;
    vencimentoPag = vencimento;
  }

  await query(`UPDATE erp_viaticos_km SET status='aprovado', decisao_motivo=$1, decidido_por=$2, decidido_em=now(), payable_id=$3, updated_at=now() WHERE id=$4`,
    [motivo, req.user.id, payableId, dados.km.id]);
  res.json({ ok: true, status: 'aprovado', payable_id: payableId, valor, vencimento: vencimentoPag });
}));

// ---- Excluir (só rascunho) ----
app.delete('/api/viaticos/km/:id', requireAuth, h(async (req, res) => {
  const dados = await kmCarregar(req.params.id);
  if (!dados) return res.status(404).json({ error: 'Registro não encontrado.' });
  if (!(await kmPodeMexer(req.user, dados.km.solicitacao_id))) return res.status(403).json({ error: 'Esta viagem é de outro colaborador.' });
  if (dados.km.status === 'aprovado') return res.status(409).json({ error: 'Um registro aprovado não pode ser excluído — ele já gerou reembolso.' });
  // entity_id de erp_attachments não é FK: sem apagar aqui, as fotos ficariam
  // órfãs apontando para um registro que não existe mais.
  await query(`DELETE FROM erp_attachments WHERE entity_type='viatico_km' AND entity_id=$1`, [dados.km.id]);
  await query('DELETE FROM erp_viaticos_km WHERE id=$1', [dados.km.id]);
  res.json({ ok: true });
}));

app.get('/api/viaticos/dashboard', requireAuth, requireViewAny(['viaticos']), h(async (req, res) => {
  const today = hojeISO();
  const mesAtual = today.slice(0, 7);
  const escopo = await viaticosEscopo(req.user);
  const filtroColab = escopo ? ' AND colaborador_id = ANY($1)' : '';
  const paramsColab = escopo ? [escopo] : [];

  // Carteira Flash = total já repassado menos o que está alocado em solicitações
  // (liberado - devolvido). O repasse vive na categoria "Repasse de Viáticos":
  // ler "Viáticos" aqui traria os REEMBOLSOS ao colaborador, que não passam pela
  // carteira — e o saldo apareceria negativo, como se a empresa devesse à Flash.
  // São números globais da empresa — usuários restritos (só leitura, vendo
  // apenas as próprias solicitações) não recebem esses valores.
  let saldoCarteira = null, transferido = null, transferidoMes = null;
  if (!escopo) {
    transferido = n((await query(`SELECT COALESCE(SUM(amount),0) AS v FROM erp_payables WHERE status='pago' AND category=$1`, [CAT_REPASSE_VIATICOS]))[0].v);
    transferidoMes = n((await query(`SELECT COALESCE(SUM(amount),0) AS v FROM erp_payables WHERE status='pago' AND category=$1 AND to_char(payment_date,'YYYY-MM')=$2`, [CAT_REPASSE_VIATICOS, mesAtual]))[0].v);
    const alocado = n((await query(`SELECT COALESCE(SUM(valor_liberado - valor_devolvido),0) AS v FROM erp_viaticos_solicitacoes WHERE status NOT IN ('arquivado','em_approvals')`))[0].v);
    saldoCarteira = transferido - alocado;
  }

  const aguardando = await query(`SELECT id, destino, COALESCE(data_expiracao_flash, data_fim + 1) AS data_expiracao_flash, valor_liberado, solicitacao_pai_id FROM erp_viaticos_solicitacoes
    WHERE status IN ('liberado','em_viagem','aguardando_comprovacao')${filtroColab}`, paramsColab);
  const vencidas = aguardando.filter(r => r.data_expiracao_flash && r.data_expiracao_flash < today);
  const divergentes = await query(`SELECT COUNT(*)::int AS n, COALESCE(SUM(valor_pendencia - COALESCE((SELECT SUM(a.valor) FROM erp_viaticos_pendencia_abatimentos a WHERE a.solicitacao_origem_id = erp_viaticos_solicitacoes.id AND a.decisao='descontada'),0)),0) AS v FROM erp_viaticos_solicitacoes WHERE status='divergente' AND solicitacao_pai_id IS NULL AND pendencia_resolvida=false${filtroColab}`, paramsColab);

  // Fila de aprovação de quilometragem. Só para quem aprova (mesma regra do
  // saldo da carteira): para o colaborador, "3 a aprovar" seria ruído sobre uma
  // ação que não é dele.
  //
  // `dias_no_mes_restantes` existe porque o vencimento do reembolso é o dia 5 do
  // mês SEGUINTE ao da aprovação: deixar virar o mês empurra o pagamento em
  // trinta dias. O número só vira aviso perto do fim do mês, senão o alerta
  // ficaria permanentemente ligado e deixaria de significar alguma coisa.
  let kmPendentes = null;
  if (!escopo) {
    const r = (await query(`
      SELECT COUNT(*)::int AS n, COALESCE(SUM(k.valor_reembolso),0) AS v,
             MIN(k.enviado_em) AS mais_antigo
        FROM erp_viaticos_km k WHERE k.status = 'enviado'`))[0];
    const [ano, mes] = today.split('-').map(Number);
    const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    kmPendentes = {
      n: r.n, valor: n(r.v), mais_antigo: r.mais_antigo || null,
      dias_para_virar_o_mes: ultimoDia - Number(today.slice(8, 10)),
      vencimento_se_aprovar_hoje: kmVencimentoReembolso(today)
    };
  }

  res.json({
    saldoCarteira, transferido, transferidoMes, kmPendentes,
    aguardandoComprovacao: { n: aguardando.filter(r => !r.solicitacao_pai_id).length, v: aguardando.reduce((s, r) => s + n(r.valor_liberado), 0) },
    vencidas: { n: vencidas.length, v: vencidas.reduce((s, r) => s + n(r.valor_liberado), 0) },
    divergentes: { n: divergentes[0].n, v: n(divergentes[0].v) }
  });
}));

// ============================================================
// SUPRIMENTOS — Estoque, Compras e Envios a funcionários
// O estoque é DERIVADO do livro de movimentos (erp_estoque_movimentos):
// tipo 'entrada' soma, 'saida' subtrai. Assim a quantidade nunca fica
// dessincronizada. Compra = entrada; Envio = saída; Devolução = entrada;
// Ajuste manual = entrada/saída com motivo.
// ============================================================
const SUP_VIEW = requireViewAny(['suprimentos']);
const SUP_EDIT = requireEdit('suprimentos');
const SUP_ESTOQUE_SELECT = `
  SELECT i.*,
    COALESCE((SELECT SUM(CASE WHEN m.tipo='entrada' THEN m.quantidade ELSE -m.quantidade END)
              FROM erp_estoque_movimentos m WHERE m.item_id = i.id), 0) AS estoque_atual,
    COALESCE((SELECT json_object_agg(x.t, x.q) FROM (SELECT COALESCE(m.tamanho, '') AS t, SUM(CASE WHEN m.tipo='entrada' THEN m.quantidade ELSE -m.quantidade END) AS q
              FROM erp_estoque_movimentos m WHERE m.item_id = i.id GROUP BY COALESCE(m.tamanho, '')) x WHERE x.q <> 0), '{}'::json) AS estoque_por_tamanho
  FROM erp_estoque_itens i`;

// Custo médio ponderado após uma entrada. Com CMP zero (estoque sem custo) o saldo anterior NÃO entra na média: senão diluiria o custo real da compra.
function cmpNovo(cmpAtual, baseQtd, qtd, valorEntrada) {
  const base = Number(cmpAtual) > 0 ? baseQtd : 0;
  return (base + qtd) > 0 ? ((Number(cmpAtual) * base) + valorEntrada) / (base + qtd) : valorEntrada / (qtd || 1);
}
// ---- Grade de tamanhos (uniformes, calçados etc.) ----
// O item pode controlar o estoque por tamanho: `grade_tamanhos` (lista) e `minimos_tamanho` (mapa tamanho -> mínimo). Cada movimentação guarda `tamanho`. O saldo por
// tamanho é a soma dos movimentos por (item, tamanho); o CMP segue único por item. Item sem grade ignora o tamanho.
const gradeDe = item => { const g = item && item.grade_tamanhos; return Array.isArray(g) ? g.map(String) : []; };
// Tamanho de um lançamento: item com grade exige um tamanho da grade; item sem grade ignora o que vier.
function tamanhoDoLancamento(item, bruto) {
  const g = gradeDe(item);
  if (!g.length) return { tamanho: null, grade: false };
  const t = String(sanitize(bruto) || '').trim();
  if (!t) return { erro: `Informe o tamanho: este item controla o estoque por tamanho (${g.join(', ')}).` };
  const ach = g.find(x => x.toLowerCase() === t.toLowerCase());
  if (!ach) return { erro: `O tamanho "${t}" não existe na grade deste item (${g.join(', ')}).` };
  return { tamanho: ach, grade: true };
}
const tamQ = tm => (tm.grade ? tm.tamanho : undefined);   // argumento de estoqueAtualItem: indefinido = saldo total do item
const rotTam = tm => (tm.grade ? ` no tamanho ${tm.tamanho}` : '');
// Grade e mínimos que vieram no corpo do cadastro (equipamento não tem grade).
function gradeDoCorpo(b) {
  if (b.tipo === 'equipamento' || !Array.isArray(b.grade_tamanhos)) return { grade: [], minimos: {} };
  const grade = b.grade_tamanhos.map(t => String(t == null ? '' : t).trim()).filter(Boolean), minimos = {};
  grade.forEach(t => { const v = Number((b.minimos_tamanho || {})[t]); minimos[t] = isFinite(v) && v > 0 ? v : 0; });
  return { grade, minimos };
}
// Item abaixo do mínimo: com grade, qualquer tamanho com mínimo > 0 e saldo menor; sem grade, o saldo total contra o mínimo do item.
function itemAbaixoMinimo(i) {
  const g = gradeDe(i);
  if (g.length) { const mn = i.minimos_tamanho || {}, st = i.estoque_por_tamanho || {}; return g.some(t => Number(mn[t]) > 0 && Number(st[t] || 0) < Number(mn[t])); }
  return n(i.estoque_atual) < n(i.estoque_minimo);
}
async function estoqueAtualItem(itemId, tamanho) {
  if (tamanho !== undefined) {   // saldo de UM tamanho (nulo = lançamentos sem tamanho)
    const rt = await query(`SELECT COALESCE(SUM(CASE WHEN tipo='entrada' THEN quantidade ELSE -quantidade END),0) AS q
      FROM erp_estoque_movimentos WHERE item_id=$1 AND tamanho IS NOT DISTINCT FROM $2`, [itemId, tamanho]);
    return Number(rt[0].q);
  }
  const r = await query(`SELECT COALESCE(SUM(CASE WHEN tipo='entrada' THEN quantidade ELSE -quantidade END),0) AS q
    FROM erp_estoque_movimentos WHERE item_id=$1`, [itemId]);
  return Number(r[0].q);
}
app.get('/api/suprimentos/itens', requireAuth, SUP_VIEW, h(async (req, res) => {
  res.json(await query(`${SUP_ESTOQUE_SELECT} ORDER BY i.ativo DESC, i.nome`));
}));

app.get('/api/suprimentos/colaboradores', requireAuth, SUP_VIEW, h(async (req, res) => {
  res.json(await query('SELECT id, name, cargo FROM erp_colaboradores WHERE ativo = true ORDER BY name'));
}));

app.get('/api/suprimentos/resumo', requireAuth, SUP_VIEW, h(async (req, res) => {
  const itens = await query(`${SUP_ESTOQUE_SELECT} WHERE i.ativo = true`);
  const custodia = await query(`SELECT COALESCE(SUM(quantidade),0) AS q FROM erp_estoque_movimentos WHERE origem='envio' AND status <> 'devolvido' AND finalidade IS DISTINCT FROM 'brinde'`);
  res.json({
    totalItens: itens.length,
    valorEstoque: itens.reduce((s, i) => s + n(i.estoque_atual) * n(i.custo_medio), 0),
    abaixoMinimo: itens.filter(itemAbaixoMinimo).length,
    emCustodia: n(custodia[0].q)
  });
}));

function validItemEstoque(b) {
  if (!sanitize(b.nome)) return 'Nome do item é obrigatório.';
  if (b.tipo && !['material', 'equipamento'].includes(b.tipo)) return 'Tipo inválido.';
  const naoNeg = (v, label) => (v != null && v !== '' && !(Number(v) >= 0)) ? `${label} inválido(a).` : null;
  for (const [f, l] of [['estoque_minimo', 'Estoque mínimo'], ['estoque_maximo', 'Estoque máximo'],
      ['peso_liquido', 'Peso líquido'], ['peso_bruto', 'Peso bruto'], ['dim_altura', 'Altura'],
      ['dim_largura', 'Largura'], ['dim_profundidade', 'Profundidade'], ['preco_ultima_compra', 'Preço de custo']]) {
    const e = naoNeg(b[f], l); if (e) return e;
  }
  const mn = Number(b.estoque_minimo), mx = Number(b.estoque_maximo);
  if (b.estoque_maximo != null && b.estoque_maximo !== '' && isFinite(mx) && isFinite(mn) && mx > 0 && mx < mn)
    return 'Estoque máximo não pode ser menor que o mínimo.';
  if (b.grade_tamanhos != null && !Array.isArray(b.grade_tamanhos)) return 'Grade de tamanhos inválida.';
  if (Array.isArray(b.grade_tamanhos) && b.grade_tamanhos.length) {
    if (b.tipo === 'equipamento') return 'A grade de tamanhos vale só para material de consumo.';
    if (b.grade_tamanhos.length > 40) return 'A grade aceita no máximo 40 tamanhos.';
    const vistos = new Set();
    for (const t of b.grade_tamanhos) {
      const x = String(t == null ? '' : t).trim();
      if (!x || x.length > 12) return 'Cada tamanho precisa ter de 1 a 12 caracteres.';
      if (vistos.has(x.toLowerCase())) return `Tamanho repetido na grade: ${x}.`;
      vistos.add(x.toLowerCase());
    }
    for (const k of Object.keys(b.minimos_tamanho || {})) if (!(Number((b.minimos_tamanho || {})[k]) >= 0)) return `Estoque mínimo inválido para o tamanho ${k}.`;
  }
  if (sanitize(b.ncm) && String(b.ncm).replace(/\D/g, '').length !== 8) return 'NCM deve ter 8 dígitos.';
  if (sanitize(b.cest) && String(b.cest).replace(/\D/g, '').length !== 7) return 'CEST deve ter 7 dígitos.';
  return null;
}

// Monta o objeto de campos do item na ordem das colunas. As chaves são
// nomes fixos internos (não vêm do usuário), então é seguro interpolá-las.
function itemValues(b) {
  const num = v => (v == null || v === '' || isNaN(Number(v))) ? null : Number(v);
  const gr = gradeDoCorpo(b);   // com grade, o mínimo do item é a soma dos mínimos por tamanho
  return {
    nome: sanitize(b.nome), sku: sanitize(b.sku), categoria: sanitize(b.categoria),
    subcategoria: sanitize(b.subcategoria), marca: sanitize(b.marca),
    tipo: b.tipo === 'equipamento' ? 'equipamento' : 'material',
    exige_termo: b.tipo === 'equipamento' ? false : !!b.exige_termo,
    unidade: sanitize(b.unidade) || 'un', descricao: sanitize(b.descricao),
    estoque_minimo: gr.grade.length ? Object.values(gr.minimos).reduce((a, x) => a + x, 0) : (Number(b.estoque_minimo) || 0), estoque_maximo: num(b.estoque_maximo),
    grade_tamanhos: gr.grade.length ? JSON.stringify(gr.grade) : null, minimos_tamanho: gr.grade.length ? JSON.stringify(gr.minimos) : null,
    peso_liquido: num(b.peso_liquido), peso_bruto: num(b.peso_bruto),
    dim_altura: num(b.dim_altura), dim_largura: num(b.dim_largura), dim_profundidade: num(b.dim_profundidade),
    preco_ultima_compra: num(b.preco_ultima_compra),
    ncm: sanitize(b.ncm), cest: sanitize(b.cest),
    origem_mercadoria: sanitize(b.origem_mercadoria), numero_serie: sanitize(b.numero_serie),
    notes: sanitize(b.notes)
  };
}

app.post('/api/suprimentos/itens', requireAuth, SUP_EDIT, h(async (req, res) => {
  const b = req.body, err = validItemEstoque(b);
  if (err) return res.status(400).json({ error: err });
  const v = itemValues(b);
  // Preço de custo informado no cadastro serve como custo médio inicial —
  // senão o item entraria com custo 0 e o "Valor em estoque" ficaria zerado
  // até a primeira compra. As compras seguintes recalculam a média.
  if (n(v.preco_ultima_compra) > 0) v.custo_medio = n(v.preco_ultima_compra);
  const cols = Object.keys(v), vals = Object.values(v);
  const ph = cols.map((_, i) => '$' + (i + 1)).join(',');
  const rows = await query(`INSERT INTO erp_estoque_itens (${cols.join(',')}) VALUES (${ph}) RETURNING id`, vals);
  res.json({ ok: true, id: rows[0].id });
}));

app.put('/api/suprimentos/itens/:id', requireAuth, SUP_EDIT, h(async (req, res) => {
  const b = req.body, err = validItemEstoque(b);
  if (err) return res.status(400).json({ error: err });
  const v = itemValues(b); v.ativo = b.ativo !== false;
  const gradeNova = JSON.parse(v.grade_tamanhos || '[]').map(t => String(t).toLowerCase());
  const porTam = await query("SELECT tamanho, SUM(CASE WHEN tipo='entrada' THEN quantidade ELSE -quantidade END) AS q FROM erp_estoque_movimentos WHERE item_id=$1 AND tamanho IS NOT NULL GROUP BY tamanho", [req.params.id]);
  const preso = porTam.find(r => Number(r.q) !== 0 && !gradeNova.includes(String(r.tamanho).toLowerCase()));
  if (preso) return res.status(409).json({ error: `O tamanho ${preso.tamanho} ainda tem ${Number(preso.q)} em estoque. Zere-o (ajuste ou envio) antes de tirá-lo da grade.` });
  // Item ainda sem custo médio (nunca comprado): adota o preço de custo
  // informado, para o estoque passar a ser valorizado. Se já há custo médio
  // calculado por compras, ele é preservado.
  const atual = (await query('SELECT custo_medio FROM erp_estoque_itens WHERE id=$1', [req.params.id]))[0];
  if (atual && !(n(atual.custo_medio) > 0) && n(v.preco_ultima_compra) > 0) v.custo_medio = n(v.preco_ultima_compra);
  const cols = Object.keys(v), vals = Object.values(v);
  const set = cols.map((c, i) => `${c}=$${i + 1}`).join(', ');
  vals.push(req.params.id);
  await query(`UPDATE erp_estoque_itens SET ${set} WHERE id=$${vals.length}`, vals);
  res.json({ ok: true });
}));

app.delete('/api/suprimentos/itens/:id', requireAuth, SUP_EDIT, h(async (req, res) => {
  const used = (await query('SELECT COUNT(*)::int AS n FROM erp_estoque_movimentos WHERE item_id=$1', [req.params.id]))[0].n;
  if (used > 0) return res.status(409).json({ error: `Item possui ${used} movimentação(ões). Inative-o em vez de excluir.` });
  await query('DELETE FROM erp_estoque_itens WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// Excluir item com justificativa. Sem movimentação nem unidade: apaga de vez. Com histórico: inativa e preserva tudo (o saldo restante sai por ajuste, as
// unidades em estoque são baixadas e a justificativa fica nas observações do item e na auditoria). Equipamento em custódia com colaborador barra.
app.post('/api/suprimentos/itens/:id/excluir', requireAuth, SUP_EDIT, h(async (req, res) => {
  const motivo = String(sanitize(req.body && req.body.motivo) || '').trim();
  if (motivo.length < 5) return res.status(400).json({ error: 'Informe a justificativa da exclusão.' });
  const item = (await query('SELECT * FROM erp_estoque_itens WHERE id=$1', [req.params.id]))[0];
  if (!item) return res.status(404).json({ error: 'Item não encontrado.' });
  if (!item.ativo && /^\[Excluído/.test(String(item.notes || ''))) return res.status(409).json({ error: 'Este item já foi excluído.' });
  const env = (await query("SELECT COUNT(*)::int AS n FROM erp_estoque_movimentos WHERE item_id=$1 AND origem='envio' AND status <> 'devolvido' AND finalidade IS DISTINCT FROM 'brinde'", [item.id]))[0].n;
  const cust = (await query("SELECT COUNT(*)::int AS n FROM erp_estoque_unidades WHERE item_id=$1 AND estado='em_custodia'", [item.id]))[0].n;
  if (env > 0 || cust > 0) return res.status(409).json({ error: `Há ${Math.max(env, cust)} unidade(s) em custódia com colaboradores. Registre a devolução em "Envios a funcionários" antes de excluir.` });
  const movs = (await query('SELECT COUNT(*)::int AS n FROM erp_estoque_movimentos WHERE item_id=$1', [item.id]))[0].n;
  const unids = (await query('SELECT COUNT(*)::int AS n FROM erp_estoque_unidades WHERE item_id=$1', [item.id]))[0].n;
  if (!movs && !unids) {
    await query('DELETE FROM erp_estoque_itens WHERE id=$1', [item.id]);
    return res.json({ ok: true, modo: 'removido' });
  }
  const saldo = await estoqueAtualItem(item.id);
  if (saldo > 0) {
    await query(`INSERT INTO erp_estoque_movimentos (item_id, tipo, origem, quantidade, data, notes, created_by)
      VALUES ($1,'saida','ajuste',$2,$3,$4,$5)`, [item.id, saldo, hojeISO(), `Exclusão do item: ${motivo}`, req.user.id]);
  }
  await query("UPDATE erp_estoque_unidades SET estado='baixado' WHERE item_id=$1 AND estado='em_estoque'", [item.id]);
  const marca = `[Excluído em ${brDateBR(hojeISO())} por ${req.user.name}] ${motivo}`;
  await query("UPDATE erp_estoque_itens SET ativo=false, notes = CASE WHEN COALESCE(notes,'')='' THEN $2::text ELSE $2::text || E'\\n' || notes END WHERE id=$1", [item.id, marca]);
  res.json({ ok: true, modo: 'inativado', saldo_baixado: saldo });
}));

// ---- Corrigir lançamentos errados (editar / excluir) ----
// Recalcula o CMP repetindo o histórico do item em ordem. Sem nenhuma entrada com custo no histórico, mantém o CMP gravado (itens que só têm o custo do cadastro).
async function recalcularCmpItem(itemId) {
  const movs = await query('SELECT tipo, quantidade, custo_unitario FROM erp_estoque_movimentos WHERE item_id=$1 ORDER BY data, id', [itemId]);
  let qtd = 0, cmp = 0, tem = false;
  for (const m of movs) {
    const q = Number(m.quantidade);
    if (m.tipo === 'entrada') { const c = Number(m.custo_unitario); if (c > 0) { cmp = cmpNovo(cmp, Math.max(0, qtd), q, q * c); tem = true; } qtd += q; }
    else qtd -= q;
  }
  if (!tem) return null;
  cmp = Number(cmp.toFixed(2));
  await query('UPDATE erp_estoque_itens SET custo_medio=$1 WHERE id=$2', [cmp, itemId]);
  return cmp;
}
// Depois de corrigir ou apagar uma compra: o preço da última compra do item passa a ser o da compra mais recente que restou (sem apagar o preço do cadastro se não restar nenhuma).
async function atualizaPrecoUltimaCompra(itemId) {
  await query("UPDATE erp_estoque_itens SET preco_ultima_compra = COALESCE((SELECT custo_unitario FROM erp_estoque_movimentos WHERE item_id=$1 AND origem='compra' ORDER BY data DESC, id DESC LIMIT 1), preco_ultima_compra) WHERE id=$1", [itemId]);
}
async function carregaLancamentoEditavel(id) {
  const mov = (await query('SELECT * FROM erp_estoque_movimentos WHERE id=$1', [id]))[0];
  if (!mov) return { st: 404, erro: 'Lançamento não encontrado.' };
  if (!['ajuste', 'compra'].includes(mov.origem)) return { st: 409, erro: 'Envios e devoluções se corrigem na aba "Envios a funcionários". Aqui só dá para corrigir compras e ajustes.' };
  if (mov.payable_id) {
    const pg = await query('SELECT 1 FROM erp_payables WHERE id=$1', [mov.payable_id]);
    if (pg.length) return { st: 409, erro: `Esta compra gerou o título #${mov.payable_id} em Contas a Pagar. Resolva o título primeiro (exclua ou ajuste lá) e depois corrija o lançamento.` };
  }
  const item = (await query('SELECT * FROM erp_estoque_itens WHERE id=$1', [mov.item_id]))[0];
  return { mov, item };
}
const efeitoEstoque = (tipo, q) => (tipo === 'entrada' ? q : -q);
// Estoque não pode ficar negativo ao corrigir um lançamento (item com grade: por tamanho). `tamNovo` indefinido = item sem grade. Devolve o texto do problema ou null.
async function saldoNegativoNaCorrecao(item, mov, qtdNova, tamNovo) {
  const antigo = efeitoEstoque(mov.tipo, Number(mov.quantidade)), novo = efeitoEstoque(mov.tipo, qtdNova), un = item.unidade || 'un';
  if (tamNovo === undefined) { const r = (await estoqueAtualItem(item.id)) - antigo + novo; return r < 0 ? `o estoque ficaria negativo (${r} ${un}).` : null; }
  const tamAnt = mov.tamanho == null ? null : mov.tamanho;
  if (tamAnt === tamNovo) { const r = (await estoqueAtualItem(item.id, tamNovo)) - antigo + novo; return r < 0 ? `o tamanho ${tamNovo || '(sem tamanho)'} ficaria negativo (${r} ${un}).` : null; }
  const ra = (await estoqueAtualItem(item.id, tamAnt)) - antigo;
  if (ra < 0) return `o tamanho ${tamAnt || '(sem tamanho)'} ficaria negativo (${ra} ${un}).`;
  const rn = (await estoqueAtualItem(item.id, tamNovo)) + novo;
  return rn < 0 ? `o tamanho ${tamNovo} ficaria negativo (${rn} ${un}).` : null;
}

app.put('/api/suprimentos/movimentos/:id', requireAuth, SUP_EDIT, h(async (req, res) => {
  const c = await carregaLancamentoEditavel(req.params.id);
  if (c.erro) return res.status(c.st).json({ error: c.erro });
  const { mov, item } = c, b = req.body || {};
  if (mov.unidade_id) return res.status(409).json({ error: 'Esta é a baixa de uma unidade específica. Exclua o lançamento (a unidade volta ao estoque) e refaça a baixa.' });
  const motivo = String(sanitize(b.motivo) || '').trim();
  if (motivo.length < 5) return res.status(400).json({ error: 'Informe a justificativa da alteração.' });
  const qtd = Number(b.quantidade);
  if (!isFinite(qtd) || qtd <= 0) return res.status(400).json({ error: 'Quantidade deve ser maior que zero.' });
  let custo = mov.custo_unitario != null ? Number(mov.custo_unitario) : null;
  if (mov.tipo === 'entrada') {
    if (b.custo_unitario === '' || b.custo_unitario == null) {
      if (mov.origem === 'compra') return res.status(400).json({ error: 'Informe o custo unitário da compra.' });
      custo = null;
    } else { custo = Number(b.custo_unitario); if (!isFinite(custo) || custo < 0) return res.status(400).json({ error: 'Custo unitário inválido.' }); }
  }
  if (mov.origem === 'ajuste' && !sanitize(b.notes)) return res.status(400).json({ error: 'Descreva o motivo do ajuste.' });
  const tm = tamanhoDoLancamento(item, b.tamanho === undefined ? mov.tamanho : b.tamanho);
  if (tm.erro) return res.status(400).json({ error: tm.erro });
  const neg = await saldoNegativoNaCorrecao(item, mov, qtd, tm.grade ? tm.tamanho : undefined);
  if (neg) return res.status(409).json({ error: `Com essa alteração ${neg}` });
  let fornecedor = mov.supplier_id == null ? null : mov.supplier_id, documento = mov.documento == null ? null : mov.documento;
  if (mov.origem === 'compra') {
    if (b.supplier_id !== undefined) {
      fornecedor = (b.supplier_id === '' || b.supplier_id == null) ? null : Number(b.supplier_id);
      if (fornecedor != null && !(await query('SELECT id FROM erp_suppliers WHERE id=$1', [fornecedor])).length) return res.status(400).json({ error: 'Fornecedor inválido.' });
    }
    if (b.documento !== undefined) documento = sanitize(b.documento) || null;
  }
  const trilha = `[Editado em ${brDateBR(hojeISO())} por ${req.user.name}: ${motivo}]`;
  const notes = [sanitize(b.notes) || '', trilha].filter(Boolean).join(' ');
  await query('UPDATE erp_estoque_movimentos SET quantidade=$1, custo_unitario=$2, valor_total=$3, data=COALESCE($4::date, data), notes=$5, tamanho=$6 WHERE id=$7',
    [qtd, custo, custo != null ? Number((qtd * custo).toFixed(2)) : null, isDate(b.data) ? b.data : null, notes, tm.grade ? tm.tamanho : (mov.tamanho == null ? null : mov.tamanho), mov.id]);
  if (mov.origem === 'compra') {
    await query('UPDATE erp_estoque_movimentos SET documento=$1, supplier_id=$2 WHERE id=$3', [documento, fornecedor, mov.id]);
    await atualizaPrecoUltimaCompra(item.id);
  }
  const cmp = await recalcularCmpItem(item.id);
  res.json({ ok: true, custo_medio: cmp });
}));

app.post('/api/suprimentos/movimentos/:id/excluir', requireAuth, SUP_EDIT, h(async (req, res) => {
  const c = await carregaLancamentoEditavel(req.params.id);
  if (c.erro) return res.status(c.st).json({ error: c.erro });
  const { mov, item } = c;
  const motivo = String(sanitize(req.body && req.body.motivo) || '').trim();
  if (motivo.length < 5) return res.status(400).json({ error: 'Informe a justificativa da exclusão.' });
  const neg = await saldoNegativoNaCorrecao(item, mov, 0, gradeDe(item).length ? (mov.tamanho == null ? null : mov.tamanho) : undefined);
  if (neg) return res.status(409).json({ error: `Excluir este lançamento: ${neg} Há saídas posteriores que dependem dele.` });
  const resumo = `${mov.tipo} por ${mov.origem}, ${Number(mov.quantidade)} ${item.unidade}${mov.custo_unitario != null ? ' a R$ ' + Number(mov.custo_unitario) : ''}, ${brDateBR(mov.data)}, item "${item.nome}"${mov.notes ? ', obs.: ' + String(mov.notes).slice(0, 120) : ''}`;
  if (mov.unidade_id) await query("UPDATE erp_estoque_unidades SET estado='em_estoque' WHERE id=$1 AND estado='baixado'", [mov.unidade_id]);
  await query('DELETE FROM erp_estoque_movimentos WHERE id=$1', [mov.id]);
  if (mov.origem === 'compra') await atualizaPrecoUltimaCompra(item.id);
  const cmp = await recalcularCmpItem(item.id);
  res.json({ ok: true, custo_medio: cmp, resumo });
}));

app.get('/api/suprimentos/movimentos', requireAuth, SUP_VIEW, h(async (req, res) => {
  const cond = [], params = [];
  if (req.query.item_id) { params.push(req.query.item_id); cond.push(`m.item_id=$${params.length}`); }
  if (req.query.origem) { params.push(req.query.origem); cond.push(`m.origem=$${params.length}`); }
  const where = cond.length ? 'WHERE ' + cond.join(' AND ') : '';
  res.json(await query(`
    SELECT m.*, i.nome AS item_nome, i.unidade, i.tipo AS item_tipo, i.exige_termo AS item_exige_termo,
      s.name AS supplier_name, c.name AS colaborador_name, c.cargo AS colaborador_cargo, u.name AS created_by_name,
      un.numero_serie AS unidade_serie, un.patrimonio AS unidade_patrimonio,
      i.marca AS item_marca, i.sku AS item_sku, i.subcategoria AS item_subcategoria, i.grade_tamanhos AS item_grade,
      (SELECT COUNT(*)::int FROM erp_attachments a WHERE (a.entity_type='envio_termo' AND a.entity_id = m.id) OR (a.entity_type='termo_lote' AND a.entity_id = m.termo_id)) AS termos
    FROM erp_estoque_movimentos m
    JOIN erp_estoque_itens i ON i.id = m.item_id
    LEFT JOIN erp_estoque_unidades un ON un.id = m.unidade_id
    LEFT JOIN erp_suppliers s ON s.id = m.supplier_id
    LEFT JOIN erp_colaboradores c ON c.id = m.colaborador_id
    LEFT JOIN erp_users u ON u.id = m.created_by
    ${where} ORDER BY m.data DESC, m.id DESC`, params));
}));

// Compra: entrada no estoque + custo médio ponderado + (opcional) Conta a Pagar
app.post('/api/suprimentos/compras', requireAuth, SUP_EDIT, h(async (req, res) => {
  const b = req.body;
  const item = (await query('SELECT * FROM erp_estoque_itens WHERE id=$1', [b.item_id]))[0];
  if (!item) return res.status(400).json({ error: 'Item inválido.' });
  const qtd = Number(b.quantidade), custo = Number(b.custo_unitario);
  if (!isFinite(qtd) || qtd <= 0) return res.status(400).json({ error: 'Quantidade deve ser maior que zero.' });
  if (!isFinite(custo) || custo < 0) return res.status(400).json({ error: 'Custo unitário inválido.' });
  const data = isDate(b.data) ? b.data : hojeISO();
  const valorTotal = Number((qtd * custo).toFixed(2));
  const tm = tamanhoDoLancamento(item, b.tamanho);
  if (tm.erro) return res.status(400).json({ error: tm.erro });

  let payableId = null;
  if (b.lancar_pagar) {
    if (!isDate(b.due_date)) return res.status(400).json({ error: 'Informe o vencimento para lançar em Contas a Pagar.' });
    const desc = `Compra de material: ${item.nome} (${qtd} ${item.unidade})`;
    const pr = await query(`INSERT INTO erp_payables (supplier_id, description, category, document, amount, due_date, notes, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [b.supplier_id || null, desc, sanitize(b.categoria_pagar) || 'Materiais/Suprimentos', sanitize(b.documento), valorTotal, b.due_date, sanitize(b.notes), req.user.id]);
    payableId = pr[0].id;
  }

  const mov = await query(`INSERT INTO erp_estoque_movimentos
    (item_id, tipo, origem, quantidade, custo_unitario, valor_total, supplier_id, documento, data, payable_id, notes, created_by, tamanho)
    VALUES ($1,'entrada','compra',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [item.id, qtd, custo, valorTotal, b.supplier_id || null, sanitize(b.documento), data, payableId, sanitize(b.notes), req.user.id, tm.tamanho]);

  // Custo médio ponderado sobre o estoque ANTES desta entrada.
  const baseQtd = Math.max(0, (await estoqueAtualItem(item.id)) - qtd);
  const novoCusto = cmpNovo(item.custo_medio, baseQtd, qtd, valorTotal);
  await query('UPDATE erp_estoque_itens SET custo_medio=$1, preco_ultima_compra=$2 WHERE id=$3', [Number(novoCusto.toFixed(2)), custo, item.id]);

  res.json({ ok: true, id: mov[0].id, payable_id: payableId });
}));

// Acha a unidade pelo nº de série digitado no envio; se for a primeira vez que
// esse aparelho aparece, cria. Devolve { unidade } ou { erro }.
async function unidadePorSerie(item, serie, patrimonio, userId, soExistente) {
  serie = sanitize(serie) || ''; patrimonio = sanitize(patrimonio) || '';
  if (!serie) return { erro: 'Informe o número de série do equipamento enviado.' };
  let u = (await query('SELECT * FROM erp_estoque_unidades WHERE item_id=$1 AND numero_serie=$2', [item.id, serie]))[0];
  if (u) {
    if (u.estado === 'baixado') return { erro: 'Esta unidade foi baixada do estoque e não pode ser enviada.' };
    if (u.estado !== 'em_estoque') return { erro: 'Este nº de série já está em custódia com outro colaborador. Registre a devolução antes de enviar de novo.' };
    return { unidade: u };
  }
  if (soExistente) return { erro: 'Unidade não encontrada.' };
  if (patrimonio) {
    const dup = await query('SELECT id FROM erp_estoque_unidades WHERE patrimonio=$1', [patrimonio]);
    if (dup.length) return { erro: 'Já existe uma unidade com este patrimônio.' };
  }
  const r = await query(`INSERT INTO erp_estoque_unidades (item_id, numero_serie, patrimonio, created_by)
    VALUES ($1,$2,$3,$4) RETURNING id`, [item.id, serie, patrimonio, userId]);
  return { unidade: { id: r[0].id, item_id: item.id, numero_serie: serie, patrimonio, estado: 'em_estoque' } };
}

const SUP_BRINDE_MOTIVOS = ['Boas-vindas', 'Aniversário', 'Reconhecimento / premiação', 'Datas comemorativas', 'Outro'];
// Envio a colaborador: saída do estoque (checa saldo). Equipamento entra em custódia. Finalidade 'brinde' = presente: baixa definitiva, sem custódia, devolução nem termo.
app.post('/api/suprimentos/envios', requireAuth, SUP_EDIT, h(async (req, res) => {
  const b = req.body;
  const item = (await query('SELECT * FROM erp_estoque_itens WHERE id=$1', [b.item_id]))[0];
  if (!item) return res.status(400).json({ error: 'Item inválido.' });
  if (!b.colaborador_id) return res.status(400).json({ error: 'Selecione o colaborador destinatário.' });
  const colab = (await query('SELECT id FROM erp_colaboradores WHERE id=$1', [b.colaborador_id]))[0];
  if (!colab) return res.status(400).json({ error: 'Colaborador inválido.' });
  const brinde = b.finalidade === 'brinde';
  if (brinde && item.tipo === 'equipamento') return res.status(400).json({ error: 'Brinde é só para material de consumo. Equipamento sai como envio, com nº de série e termo.' });
  if (brinde && !SUP_BRINDE_MOTIVOS.includes(b.motivo_brinde)) return res.status(400).json({ error: 'Escolha a ocasião do brinde.' });
  let qtd = Number(b.quantidade);
  // Equipamento sai por UNIDADE FÍSICA: é o número de série que permite
  // rastrear quem está com qual aparelho. Material de consumo só dá baixa.
  const estadoSaida = item.tipo === 'equipamento' ? estadoSaidaValido(b.estado_saida) : null;
  if (item.tipo === 'equipamento' && !estadoSaida) return res.status(400).json({ error: 'Informe o estado do equipamento na saída (Novo, Seminovo, Usado ou Recondicionado).' });
  let unidade = null;
  if (item.tipo === 'equipamento') {
    const r = await unidadePorSerie(item, b.numero_serie, b.patrimonio, req.user.id);
    if (r.erro) return res.status(400).json({ error: r.erro });
    unidade = r.unidade;
    qtd = 1;
  }
  if (!isFinite(qtd) || qtd <= 0) return res.status(400).json({ error: 'Quantidade deve ser maior que zero.' });
  const tm = tamanhoDoLancamento(item, b.tamanho);
  if (tm.erro) return res.status(400).json({ error: tm.erro });
  const saldo = await estoqueAtualItem(item.id, tamQ(tm));
  if (qtd > saldo) return res.status(400).json({ error: `Estoque insuficiente${rotTam(tm)}: disponível ${saldo} ${item.unidade}, solicitado ${qtd}.` });
  const data = isDate(b.data) ? b.data : hojeISO();
  const mov = await query(`INSERT INTO erp_estoque_movimentos
    (item_id, tipo, origem, quantidade, colaborador_id, status, data, notes, created_by,
     unidade_id, forma_envio, codigo_rastreio, condicao_saida, linha_telefonica, operadora, estado_saida, tamanho)
    VALUES ($1,'saida','envio',$2,$3,'enviado',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
    [item.id, qtd, b.colaborador_id, data, sanitize(b.notes), req.user.id,
     unidade ? unidade.id : null, sanitize(b.forma_envio), sanitize(b.codigo_rastreio), sanitize(b.condicao_saida),
     sanitize(b.linha_telefonica), sanitize(b.operadora), estadoSaida, tm.tamanho]);
  if (unidade) await query(`UPDATE erp_estoque_unidades SET estado='em_custodia' WHERE id=$1`, [unidade.id]);
  if (brinde) await query("UPDATE erp_estoque_movimentos SET finalidade='brinde', motivo_brinde=$1, status='entregue', data_entrega=$2 WHERE id=$3", [b.motivo_brinde, data, mov[0].id]);
  res.json({ ok: true, id: mov[0].id });
}));

// Edita um envio já registrado. O item não muda (para trocar, exclua e registre
// de novo); o resto sim — e o estoque/unidade acompanham a mudança.
app.put('/api/suprimentos/envios/:id', requireAuth, SUP_EDIT, h(async (req, res) => {
  const b = req.body;
  const env = (await query(`SELECT m.*, i.tipo AS item_tipo FROM erp_estoque_movimentos m JOIN erp_estoque_itens i ON i.id=m.item_id
    WHERE m.id=$1 AND m.origem='envio'`, [req.params.id]))[0];
  if (!env) return res.status(404).json({ error: 'Envio não encontrado.' });
  const item = (await query('SELECT * FROM erp_estoque_itens WHERE id=$1', [env.item_id]))[0];
  const devolvido = env.status === 'devolvido', equip = env.item_tipo === 'equipamento';

  let colabId = env.colaborador_id;
  if (b.colaborador_id && Number(b.colaborador_id) !== env.colaborador_id) {
    const c = (await query('SELECT id FROM erp_colaboradores WHERE id=$1', [b.colaborador_id]))[0];
    if (!c) return res.status(400).json({ error: 'Colaborador inválido.' });
    colabId = c.id;
  }
  const data = isDate(b.data) ? b.data : env.data;

  let qtd = Number(env.quantidade);
  if (!equip && b.quantidade != null && b.quantidade !== '' && Number(b.quantidade) !== qtd) {
    const nova = Number(b.quantidade);
    if (!isFinite(nova) || nova <= 0) return res.status(400).json({ error: 'Quantidade deve ser maior que zero.' });
    const extra = nova - qtd;
    if (extra > 0) {
      const saldo = await estoqueAtualItem(env.item_id, gradeDe(item).length ? (env.tamanho == null ? null : env.tamanho) : undefined);
      if (extra > saldo) return res.status(400).json({ error: `Estoque insuficiente: disponível ${saldo} ${item.unidade}.` });
    }
    qtd = nova;
  }

  let tamanhoEnv = env.tamanho == null ? null : env.tamanho;
  if (b.tamanho !== undefined && gradeDe(item).length) {
    const tt = tamanhoDoLancamento(item, b.tamanho);
    if (tt.erro) return res.status(400).json({ error: tt.erro });
    if (tt.tamanho !== tamanhoEnv) {
      const sd = await estoqueAtualItem(item.id, tt.tamanho);
      if (qtd > sd) return res.status(400).json({ error: `Estoque insuficiente no tamanho ${tt.tamanho}: disponível ${sd} ${item.unidade}.` });
      tamanhoEnv = tt.tamanho;
    }
  }

  let unidadeId = env.unidade_id;
  if (equip) {
    const atual = env.unidade_id ? (await query('SELECT * FROM erp_estoque_unidades WHERE id=$1', [env.unidade_id]))[0] : null;
    const serieNova = sanitize(b.numero_serie) || '';
    if (serieNova && (!atual || serieNova !== atual.numero_serie)) {
      if (devolvido) return res.status(400).json({ error: 'Envio já devolvido: o nº de série não pode mais ser trocado.' });
      const r = await unidadePorSerie(item, serieNova, b.patrimonio, req.user.id);
      if (r.erro) return res.status(400).json({ error: r.erro });
      await query(`UPDATE erp_estoque_unidades SET estado='em_custodia' WHERE id=$1`, [r.unidade.id]);
      if (atual) await query(`UPDATE erp_estoque_unidades SET estado='em_estoque' WHERE id=$1 AND estado='em_custodia'`, [atual.id]);
      unidadeId = r.unidade.id;
    } else if (atual && b.patrimonio !== undefined) {
      const pat = sanitize(b.patrimonio) || '';
      if (pat !== atual.patrimonio) {
        if (pat) {
          const dup = await query('SELECT id FROM erp_estoque_unidades WHERE patrimonio=$1 AND id <> $2', [pat, atual.id]);
          if (dup.length) return res.status(400).json({ error: 'Já existe uma unidade com este patrimônio.' });
        }
        await query('UPDATE erp_estoque_unidades SET patrimonio=$1 WHERE id=$2', [pat, atual.id]);
      }
    }
  }

  let estadoNovo = null;
  if (equip && b.estado_saida !== undefined) {
    estadoNovo = estadoSaidaValido(b.estado_saida);
    if (!estadoNovo) return res.status(400).json({ error: 'Informe o estado do equipamento (Novo, Seminovo, Usado ou Recondicionado).' });
  }
  await query(`UPDATE erp_estoque_movimentos SET colaborador_id=$1, data=$2, quantidade=$3, unidade_id=$4, forma_envio=$5,
      codigo_rastreio=$6, condicao_saida=$7, condicao_devolucao=$8, linha_telefonica=$9, operadora=$10, notes=$11, tamanho=$12 WHERE id=$13`,
    [colabId, data, qtd, unidadeId, sanitize(b.forma_envio), sanitize(b.codigo_rastreio), sanitize(b.condicao_saida),
     devolvido ? sanitize(b.condicao_devolucao) : env.condicao_devolucao,
     sanitize(b.linha_telefonica), sanitize(b.operadora), sanitize(b.notes), tamanhoEnv, env.id]);
  if (tamanhoEnv !== (env.tamanho == null ? null : env.tamanho)) await query('UPDATE erp_estoque_movimentos SET tamanho=$1 WHERE devolucao_de=$2', [tamanhoEnv, env.id]);
  if (colabId !== env.colaborador_id) await query('UPDATE erp_estoque_movimentos SET colaborador_id=$1 WHERE devolucao_de=$2', [colabId, env.id]);
  if (estadoNovo) await query('UPDATE erp_estoque_movimentos SET estado_saida=$1 WHERE id=$2', [estadoNovo, env.id]);
  res.json({ ok: true });
}));

// Exclui o envio inteiro: some a saída, a devolução ligada a ela e o termo anexado;
// a unidade volta ao estoque e o saldo se recompõe (ele é a soma dos movimentos).
app.delete('/api/suprimentos/envios/:id', requireAuth, SUP_EDIT, h(async (req, res) => {
  const env = (await query(`SELECT * FROM erp_estoque_movimentos WHERE id=$1 AND origem='envio'`, [req.params.id]))[0];
  if (!env) return res.status(404).json({ error: 'Envio não encontrado.' });
  await query(`DELETE FROM erp_attachments WHERE entity_type='envio_termo' AND entity_id=$1`, [env.id]);
  await query('DELETE FROM erp_estoque_movimentos WHERE devolucao_de=$1', [env.id]);
  await query('DELETE FROM erp_estoque_movimentos WHERE id=$1', [env.id]);
  if (env.unidade_id && env.status !== 'devolvido') {
    await query(`UPDATE erp_estoque_unidades SET estado='em_estoque' WHERE id=$1 AND estado='em_custodia'`, [env.unidade_id]);
  }
  if (env.termo_id) {
    const resta = (await query('SELECT COUNT(*)::int AS n FROM erp_estoque_movimentos WHERE termo_id=$1', [env.termo_id]))[0].n;
    if (!resta) {
      await query("DELETE FROM erp_attachments WHERE entity_type='termo_lote' AND entity_id=$1", [env.termo_id]);
      await query('DELETE FROM erp_estoque_termos WHERE id=$1', [env.termo_id]);
    }
  }
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// TERMO ÚNICO de responsabilidade: vários equipamentos de um mesmo colaborador em um só termo (um PDF e um anexo assinado).
// Cada envio aponta para o termo (erp_estoque_movimentos.termo_id); o anexo assinado fica no termo (entity_type 'termo_lote').
// Os dados do termo (CPF, e-mail, gestor...) são pessoais: só quem edita Suprimentos lê, como a etiqueta de envio.
// ------------------------------------------------------------
const ESTADOS_SAIDA = ['Novo', 'Seminovo', 'Usado', 'Recondicionado'];
const estadoSaidaValido = v => ESTADOS_SAIDA.includes(String(v || '').trim()) ? String(v).trim() : null;

app.post('/api/suprimentos/termos', requireAuth, SUP_EDIT, h(async (req, res) => {
  const b = req.body || {};
  const ids = [...new Set((Array.isArray(b.envio_ids) ? b.envio_ids : []).map(Number).filter(Number.isInteger))];
  if (!ids.length) return res.status(400).json({ error: 'Selecione ao menos um envio de equipamento.' });
  if (ids.length > 30) return res.status(400).json({ error: 'Um termo aceita no máximo 30 equipamentos.' });
  const envs = await query(`SELECT m.*, i.tipo AS item_tipo, i.exige_termo AS item_exige_termo, i.nome AS item_nome FROM erp_estoque_movimentos m JOIN erp_estoque_itens i ON i.id = m.item_id
    WHERE m.id = ANY($1::int[]) AND m.origem='envio' ORDER BY m.id`, [ids]);
  if (envs.length !== ids.length) return res.status(404).json({ error: 'Algum envio selecionado não foi encontrado.' });
  if (envs.some(e => e.item_tipo !== 'equipamento' && !e.item_exige_termo)) return res.status(400).json({ error: 'O termo de responsabilidade é só para equipamentos e itens marcados como "exige termo" (EPI, uniformes).' });
  if (envs.some(e => e.status === 'devolvido')) return res.status(400).json({ error: 'Há um envio já devolvido na seleção: ele não entra no termo.' });
  if (new Set(envs.map(e => e.colaborador_id)).size !== 1) return res.status(400).json({ error: 'Os equipamentos do termo precisam ser do mesmo colaborador.' });
  const ja = envs.find(e => e.termo_id);
  if (ja) return res.status(409).json({ error: `O envio de "${ja.item_nome}" já faz parte do termo TR-${String(ja.termo_id).padStart(4, '0')}. Abra esse termo ou desfaça-o antes.` });
  // O estado de saída é obrigatório: os envios antigos que ainda não o têm recebem o informado agora.
  const estados = b.estados && typeof b.estados === 'object' ? b.estados : {};
  for (const e of envs) {
    if (estadoSaidaValido(e.estado_saida)) continue;
    const novo = estadoSaidaValido(estados[e.id]);
    if (!novo) return res.status(400).json({ error: `Informe o estado de saída (Novo, Seminovo, Usado ou Recondicionado) de "${e.item_nome}".` });
    await query('UPDATE erp_estoque_movimentos SET estado_saida=$1 WHERE id=$2', [novo, e.id]);
  }
  const ins = await query('INSERT INTO erp_estoque_termos (colaborador_id, justificativa, observacoes, emitido_por, emitido_por_nome) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [envs[0].colaborador_id, sanitize(b.justificativa) || null, sanitize(b.observacoes) || null, req.user.id, req.user.name]);
  await query('UPDATE erp_estoque_movimentos SET termo_id=$1 WHERE id = ANY($2::int[])', [ins[0].id, ids]);
  res.json({ ok: true, id: ins[0].id, itens: ids.length });
}));

app.get('/api/suprimentos/termos/:id', requireAuth, SUP_EDIT, h(async (req, res) => {
  const t = (await query('SELECT * FROM erp_estoque_termos WHERE id=$1', [Number(req.params.id)]))[0];
  if (!t) return res.status(404).json({ error: 'Termo não encontrado.' });
  const colaborador = (await query(`SELECT c.id, c.name, c.cpf, c.cargo, c.email_corporativo, c.celular, c.cidade_base_municipio, c.cidade_base_uf, c.municipio, c.uf,
      v.matricula, v.cargo AS cargo_vinculo, v.departamento, v.unidade, g.name AS gestor
    FROM erp_colaboradores c
    LEFT JOIN erp_rh_vinculos v ON v.id = (SELECT x.id FROM erp_rh_vinculos x WHERE x.colaborador_id = c.id ORDER BY (x.desligamento IS NULL) DESC, x.admissao DESC NULLS LAST, x.id DESC LIMIT 1)
    LEFT JOIN erp_colaboradores g ON g.id = v.gestor_id
    WHERE c.id=$1`, [t.colaborador_id]))[0] || null;
  const itens = await query(`SELECT m.id, m.data, m.quantidade, m.tamanho, i.tipo AS item_tipo, m.estado_saida, m.condicao_saida, m.notes, m.linha_telefonica, m.operadora, m.forma_envio, m.codigo_rastreio, m.status,
      i.nome AS item_nome, i.categoria, i.subcategoria, i.marca, i.sku, i.numero_serie AS modelo_numero, i.unidade, un.numero_serie AS serie, un.patrimonio
    FROM erp_estoque_movimentos m JOIN erp_estoque_itens i ON i.id = m.item_id LEFT JOIN erp_estoque_unidades un ON un.id = m.unidade_id
    WHERE m.termo_id=$1 ORDER BY m.id`, [t.id]);
  res.json({ ...t, colaborador, itens });
}));

// Desfazer um termo (ex.: equipamentos agrupados por engano). Barra se já há termo assinado anexado ou se algum envio já foi entregue.
app.post('/api/suprimentos/termos/:id/desfazer', requireAuth, SUP_EDIT, h(async (req, res) => {
  const t = (await query('SELECT * FROM erp_estoque_termos WHERE id=$1', [Number(req.params.id)]))[0];
  if (!t) return res.status(404).json({ error: 'Termo não encontrado.' });
  const motivo = String(sanitize(req.body && req.body.motivo) || '').trim();
  if (motivo.length < 5) return res.status(400).json({ error: 'Informe o motivo de desfazer o termo.' });
  const anexos = (await query("SELECT COUNT(*)::int AS n FROM erp_attachments WHERE entity_type='termo_lote' AND entity_id=$1", [t.id]))[0].n;
  if (anexos > 0) return res.status(409).json({ error: 'Este termo já tem documento anexado (assinado). Remova o anexo antes de desfazê-lo.' });
  const entregues = (await query("SELECT COUNT(*)::int AS n FROM erp_estoque_movimentos WHERE termo_id=$1 AND status='entregue'", [t.id]))[0].n;
  if (entregues > 0) return res.status(409).json({ error: 'Há envio já entregue neste termo: ele não pode ser desfeito.' });
  await query('UPDATE erp_estoque_movimentos SET termo_id=NULL WHERE termo_id=$1', [t.id]);
  await query('DELETE FROM erp_estoque_termos WHERE id=$1', [t.id]);
  res.json({ ok: true });
}));

// Dados da etiqueta de envio: endereço do colaborador (ficha do RH) + remetente (Configurações > Empresa).
// Só devolve o endereço do destinatário DESTE envio, a quem tem edição em Suprimentos.
app.get('/api/suprimentos/envios/:id/etiqueta', requireAuth, SUP_EDIT, h(async (req, res) => {
  const env = (await query(`SELECT m.id, m.data, m.quantidade, m.forma_envio, m.codigo_rastreio, m.colaborador_id,
      i.nome AS item_nome, un.numero_serie, un.patrimonio
    FROM erp_estoque_movimentos m JOIN erp_estoque_itens i ON i.id = m.item_id
    LEFT JOIN erp_estoque_unidades un ON un.id = m.unidade_id
    WHERE m.id=$1 AND m.origem='envio'`, [req.params.id]))[0];
  if (!env) return res.status(404).json({ error: 'Envio não encontrado.' });
  const dest = (await query(`SELECT name, endereco, endereco_numero, endereco_complemento, bairro, municipio, uf, cep, celular
    FROM erp_colaboradores WHERE id=$1`, [env.colaborador_id]))[0] || {};
  const rem = (await query('SELECT legal_name, trade_name, cnpj, address, phone, email FROM erp_company_settings WHERE id=1'))[0] || {};
  res.json({ envio: env, destinatario: dest, remetente: rem });
}));

// ---- Unidades físicas (nº de série / patrimônio) dos equipamentos ----
app.get('/api/suprimentos/unidades', requireAuth, SUP_VIEW, h(async (req, res) => {
  const cond = [], params = [];
  if (req.query.item_id) { params.push(req.query.item_id); cond.push(`un.item_id=$${params.length}`); }
  if (req.query.estado) { params.push(req.query.estado); cond.push(`un.estado=$${params.length}`); }
  const where = cond.length ? 'WHERE ' + cond.join(' AND ') : '';
  res.json(await query(`
    SELECT un.*, i.nome AS item_nome,
      (SELECT c.name FROM erp_estoque_movimentos m JOIN erp_colaboradores c ON c.id = m.colaborador_id
        WHERE m.unidade_id = un.id AND m.origem='envio' AND m.status <> 'devolvido' ORDER BY m.id DESC LIMIT 1) AS com_colaborador
    FROM erp_estoque_unidades un JOIN erp_estoque_itens i ON i.id = un.item_id
    ${where} ORDER BY i.nome, un.numero_serie, un.id`, params));
}));

function validUnidade(b) {
  if (!sanitize(b.numero_serie) && !sanitize(b.patrimonio)) return 'Informe o número de série ou o patrimônio.';
  return null;
}
async function unidadeDuplicada(b, ignoreId) {
  const serie = sanitize(b.numero_serie) || '', pat = sanitize(b.patrimonio) || '';
  if (serie) {
    const r = await query('SELECT id FROM erp_estoque_unidades WHERE item_id=$1 AND numero_serie=$2 AND id <> $3', [b.item_id, serie, ignoreId || 0]);
    if (r.length) return 'Já existe uma unidade com este número de série neste item.';
  }
  if (pat) {
    const r = await query('SELECT id FROM erp_estoque_unidades WHERE patrimonio=$1 AND id <> $2', [pat, ignoreId || 0]);
    if (r.length) return 'Já existe uma unidade com este patrimônio.';
  }
  return null;
}

app.post('/api/suprimentos/unidades', requireAuth, SUP_EDIT, h(async (req, res) => {
  const b = req.body, err = validUnidade(b);
  if (err) return res.status(400).json({ error: err });
  const item = (await query('SELECT id, tipo FROM erp_estoque_itens WHERE id=$1', [b.item_id]))[0];
  if (!item) return res.status(400).json({ error: 'Item inválido.' });
  if (item.tipo !== 'equipamento') return res.status(400).json({ error: 'Só equipamentos têm controle por unidade.' });
  const dup = await unidadeDuplicada(b, 0);
  if (dup) return res.status(409).json({ error: dup });
  const r = await query(`INSERT INTO erp_estoque_unidades (item_id, numero_serie, patrimonio, notes, created_by)
    VALUES ($1,$2,$3,$4,$5) RETURNING id`, [item.id, sanitize(b.numero_serie) || '', sanitize(b.patrimonio) || '', sanitize(b.notes), req.user.id]);
  res.json({ ok: true, id: r[0].id });
}));

app.put('/api/suprimentos/unidades/:id', requireAuth, SUP_EDIT, h(async (req, res) => {
  const b = req.body, err = validUnidade(b);
  if (err) return res.status(400).json({ error: err });
  const u = (await query('SELECT * FROM erp_estoque_unidades WHERE id=$1', [req.params.id]))[0];
  if (!u) return res.status(404).json({ error: 'Unidade não encontrada.' });
  const dup = await unidadeDuplicada({ ...b, item_id: u.item_id }, u.id);
  if (dup) return res.status(409).json({ error: dup });
  await query('UPDATE erp_estoque_unidades SET numero_serie=$1, patrimonio=$2, notes=$3 WHERE id=$4',
    [sanitize(b.numero_serie) || '', sanitize(b.patrimonio) || '', sanitize(b.notes), u.id]);
  res.json({ ok: true });
}));

// Baixa (perda, descarte, quebra): tira a unidade de circulação e dá saída no
// estoque, para o saldo continuar batendo com as unidades.
app.post('/api/suprimentos/unidades/:id/baixar', requireAuth, SUP_EDIT, h(async (req, res) => {
  const u = (await query('SELECT * FROM erp_estoque_unidades WHERE id=$1', [req.params.id]))[0];
  if (!u) return res.status(404).json({ error: 'Unidade não encontrada.' });
  if (u.estado !== 'em_estoque') return res.status(400).json({ error: 'Só dá para baixar uma unidade que está em estoque (devolva-a antes, se estiver em custódia).' });
  const motivo = sanitize(req.body.motivo);
  if (!motivo) return res.status(400).json({ error: 'Descreva o motivo da baixa.' });
  await query(`INSERT INTO erp_estoque_movimentos (item_id, tipo, origem, quantidade, data, notes, created_by, unidade_id)
    VALUES ($1,'saida','ajuste',1,$2,$3,$4,$5)`,
    [u.item_id, hojeISO(), `Baixa da unidade ${u.numero_serie || u.patrimonio}: ${motivo}`, req.user.id, u.id]);
  await query(`UPDATE erp_estoque_unidades SET estado='baixado' WHERE id=$1`, [u.id]);
  res.json({ ok: true });
}));

// Custódia do envio: entregue | devolvido (a devolução repõe o estoque).
app.post('/api/suprimentos/envios/:id/status', requireAuth, SUP_EDIT, h(async (req, res) => {
  const novo = req.body.status;
  if (!['entregue', 'devolvido'].includes(novo)) return res.status(400).json({ error: 'Status inválido.' });
  const env = (await query(`SELECT * FROM erp_estoque_movimentos WHERE id=$1 AND origem='envio'`, [req.params.id]))[0];
  if (!env) return res.status(404).json({ error: 'Envio não encontrado.' });
  if (env.status === 'devolvido') return res.status(400).json({ error: 'Este envio já foi devolvido.' });
  if (novo === 'devolvido') {
    const data = isDate(req.body.data) ? req.body.data : hojeISO();
    await query(`INSERT INTO erp_estoque_movimentos (item_id, tipo, origem, quantidade, colaborador_id, data, devolucao_de, notes, created_by, unidade_id, tamanho)
      VALUES ($1,'entrada','devolucao',$2,$3,$4,$5,$6,$7,$8,$9)`,
      [env.item_id, env.quantidade, env.colaborador_id, data, env.id, sanitize(req.body.notes), req.user.id, env.unidade_id, env.tamanho == null ? null : env.tamanho]);
    await query(`UPDATE erp_estoque_movimentos SET status='devolvido', data_devolucao=$1, condicao_devolucao=$2 WHERE id=$3`,
      [data, sanitize(req.body.condicao_devolucao), env.id]);
    if (env.unidade_id) await query(`UPDATE erp_estoque_unidades SET estado='em_estoque' WHERE id=$1`, [env.unidade_id]);
  } else {
    // Equipamento só vira "Entregue" com o termo assinado anexado: é ele que
    // comprova que o colaborador recebeu e assumiu a responsabilidade.
    const item = (await query('SELECT tipo FROM erp_estoque_itens WHERE id=$1', [env.item_id]))[0];
    if (item && item.tipo === 'equipamento') {
      const termos = (await query(`SELECT COUNT(*)::int AS n FROM erp_attachments WHERE (entity_type='envio_termo' AND entity_id=$1) OR (entity_type='termo_lote' AND entity_id=$2)`, [env.id, env.termo_id]))[0].n;
      if (!termos) return res.status(400).json({ error: 'Anexe o termo de responsabilidade assinado antes de marcar como entregue.' });
    }
    const dataEntrega = isDate(req.body.data) ? req.body.data : hojeISO();
    await query(`UPDATE erp_estoque_movimentos SET status='entregue', data_entrega=$1 WHERE id=$2`, [dataEntrega, env.id]);
  }
  res.json({ ok: true });
}));

// Ajuste manual de estoque (entrada/saída com motivo obrigatório).
app.post('/api/suprimentos/ajustes', requireAuth, SUP_EDIT, h(async (req, res) => {
  const b = req.body;
  const item = (await query('SELECT * FROM erp_estoque_itens WHERE id=$1', [b.item_id]))[0];
  if (!item) return res.status(400).json({ error: 'Item inválido.' });
  const tipo = b.tipo === 'saida' ? 'saida' : 'entrada';
  const qtd = Number(b.quantidade);
  if (!isFinite(qtd) || qtd <= 0) return res.status(400).json({ error: 'Quantidade deve ser maior que zero.' });
  if (!sanitize(b.notes)) return res.status(400).json({ error: 'Descreva o motivo do ajuste.' });
  const tm = tamanhoDoLancamento(item, b.tamanho);
  if (tm.erro) return res.status(400).json({ error: tm.erro });
  if (tipo === 'saida') {
    const saldo = await estoqueAtualItem(item.id, tamQ(tm));
    if (qtd > saldo) return res.status(400).json({ error: `Estoque insuficiente${rotTam(tm)}: disponível ${saldo} ${item.unidade}.` });
  }
  // Entrada por ajuste também precisa valorizar o estoque: sem custo, o item
  // ficava com custo médio 0 e o "Valor em estoque" zerado. Se o usuário não
  // informar, usa o custo médio atual ou o preço da última compra do cadastro.
  let custo = null;
  if (tipo === 'entrada') {
    const informado = Number(b.custo_unitario);
    custo = (b.custo_unitario != null && b.custo_unitario !== '' && isFinite(informado) && informado >= 0)
      ? informado
      : (n(item.custo_medio) > 0 ? n(item.custo_medio) : n(item.preco_ultima_compra));
    if (!(custo > 0)) custo = null;
  }
  const data = isDate(b.data) ? b.data : hojeISO();
  await query(`INSERT INTO erp_estoque_movimentos (item_id, tipo, origem, quantidade, custo_unitario, valor_total, data, notes, created_by, tamanho)
    VALUES ($1,$2,'ajuste',$3,$4,$5,$6,$7,$8,$9)`,
    [item.id, tipo, qtd, custo, custo != null ? Number((qtd * custo).toFixed(2)) : null, data, sanitize(b.notes), req.user.id, tm.tamanho]);

  if (tipo === 'entrada' && custo != null) {
    const baseQtd = Math.max(0, (await estoqueAtualItem(item.id)) - qtd);
    const novoCusto = cmpNovo(item.custo_medio, baseQtd, qtd, qtd * custo);
    await query('UPDATE erp_estoque_itens SET custo_medio=$1 WHERE id=$2', [Number(novoCusto.toFixed(2)), item.id]);
  }
  res.json({ ok: true });
}));

// ------------------------------------------------------------
// Suprimentos: REQUISIÇÃO DE COMPRA — do pedido até a aprovação, antes de efetivar a compra.
// Quem pediu e por quê, os itens, os orçamentos (valor, prazo, condição, anexo), a escolha de um orçamento com a justificativa, a aprovação/reprovação e a efetivação,
// com a linha do tempo de tudo. Fluxo: em_cotacao -> em_aprovacao -> aprovada | reprovada; aprovada -> comprada; cancelada a qualquer momento antes de comprada.
// Orçamentos e itens só mudam em cotação; depois de enviada para aprovação ficam congelados (anexos também). Leitura: quem vê Suprimentos; escrita: quem edita.
// ------------------------------------------------------------
async function rcEvento(reqId, user, evento, detalhe) {
  await query('INSERT INTO erp_compra_req_eventos (requisicao_id, evento, detalhe, usuario_id, usuario_nome) VALUES ($1,$2,$3,$4,$5)', [reqId, evento, detalhe || null, user.id, user.name]);
}
const rcCarregar = async id => (await query('SELECT * FROM erp_compra_requisicoes WHERE id=$1', [Number(id)]))[0];
const rcMoeda = v => 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// Itens da requisição: do estoque (item_id; com grade exige o tamanho) ou texto livre.
async function rcLerItens(lista) {
  if (!Array.isArray(lista) || !lista.length) return { erro: 'Inclua ao menos um item na requisição.' };
  if (lista.length > 60) return { erro: 'A requisição aceita no máximo 60 itens.' };
  const out = [];
  for (const it of lista) {
    const qtd = Number(it && it.quantidade);
    if (!isFinite(qtd) || qtd <= 0) return { erro: 'Cada item precisa de quantidade maior que zero.' };
    let item = null, descricao = String(sanitize(it.descricao) || '').trim(), tamanho = String(sanitize(it.tamanho) || '').trim() || null, unidade = sanitize(it.unidade) || null;
    if (it.item_id) {
      item = (await query('SELECT * FROM erp_estoque_itens WHERE id=$1', [Number(it.item_id)]))[0];
      if (!item) return { erro: 'Item de estoque inválido na requisição.' };
      if (!descricao) descricao = item.nome;
      if (!unidade) unidade = item.unidade;
      const tm = tamanhoDoLancamento(item, tamanho);
      if (tm.erro) return { erro: `${item.nome}: ${tm.erro}` };
      tamanho = tm.grade ? tm.tamanho : tamanho;
    }
    if (!descricao) return { erro: 'Descreva cada item da requisição.' };
    out.push({ item_id: item ? item.id : null, descricao: descricao.slice(0, 200), tamanho, quantidade: qtd, unidade, observacao: sanitize(it.observacao) || null });
  }
  return { itens: out };
}
async function rcGravarItens(reqId, itens) {
  await query('DELETE FROM erp_compra_req_itens WHERE requisicao_id=$1', [reqId]);
  for (const i of itens) {
    await query('INSERT INTO erp_compra_req_itens (requisicao_id, item_id, descricao, tamanho, quantidade, unidade, observacao) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [reqId, i.item_id, i.descricao, i.tamanho, i.quantidade, i.unidade, i.observacao]);
  }
}
async function rcLerOrcamento(b) {
  let fornecedorId = null, nome = String(sanitize(b.fornecedor_nome) || '').trim();
  if (b.supplier_id !== undefined && b.supplier_id !== null && b.supplier_id !== '') {
    const f = (await query('SELECT id, name FROM erp_suppliers WHERE id=$1', [Number(b.supplier_id)]))[0];
    if (!f) return { erro: 'Fornecedor inválido.' };
    fornecedorId = f.id; if (!nome) nome = f.name;
  }
  if (!nome) return { erro: 'Informe o fornecedor do orçamento.' };
  const valor = Number(b.valor_total);
  if (!isFinite(valor) || valor <= 0) return { erro: 'Informe o valor total do orçamento.' };
  let prazo = null;
  if (b.prazo_entrega_dias !== undefined && b.prazo_entrega_dias !== null && b.prazo_entrega_dias !== '') {
    prazo = Number(b.prazo_entrega_dias);
    if (!Number.isInteger(prazo) || prazo < 0) return { erro: 'Prazo de entrega inválido (em dias).' };
  }
  return { v: { supplier_id: fornecedorId, nome: nome.slice(0, 160), valor: Number(valor.toFixed(2)), prazo, condicao: sanitize(b.condicao_pagamento) || null, validade: isDate(b.validade) ? b.validade : null, obs: sanitize(b.observacao) || null } };
}
const rcSoEmCotacao = (r, res, o) => {
  if (!r) { res.status(404).json({ error: 'Requisição não encontrada.' }); return true; }
  if (r.status !== 'em_cotacao') { res.status(409).json({ error: `Esta requisição está "${r.status}". ${o || 'Itens e orçamentos só mudam enquanto ela está em cotação; reabra-a para alterar.'}` }); return true; }
  return false;
};

app.get('/api/suprimentos/requisicoes', requireAuth, SUP_VIEW, h(async (req, res) => {
  res.json(await query(`
    SELECT r.*,
      (SELECT COUNT(*)::int FROM erp_compra_req_itens i WHERE i.requisicao_id = r.id) AS itens_qtd,
      (SELECT string_agg(i.descricao, ' · ' ORDER BY i.id) FROM erp_compra_req_itens i WHERE i.requisicao_id = r.id) AS itens_resumo,
      (SELECT COUNT(*)::int FROM erp_compra_req_orcamentos o WHERE o.requisicao_id = r.id) AS orcamentos_qtd,
      (SELECT MIN(o.valor_total) FROM erp_compra_req_orcamentos o WHERE o.requisicao_id = r.id) AS menor_valor,
      (SELECT o.valor_total FROM erp_compra_req_orcamentos o WHERE o.id = r.orcamento_escolhido_id) AS valor_escolhido,
      (SELECT o.fornecedor_nome FROM erp_compra_req_orcamentos o WHERE o.id = r.orcamento_escolhido_id) AS fornecedor_escolhido
    FROM erp_compra_requisicoes r ORDER BY r.id DESC`));
}));

app.get('/api/suprimentos/requisicoes/:id', requireAuth, SUP_VIEW, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (!r) return res.status(404).json({ error: 'Requisição não encontrada.' });
  const itens = await query('SELECT * FROM erp_compra_req_itens WHERE requisicao_id=$1 ORDER BY id', [r.id]);
  const orcamentos = await query(`SELECT o.*, (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='rc_orcamento' AND a.entity_id = o.id) AS anexos
    FROM erp_compra_req_orcamentos o WHERE o.requisicao_id=$1 ORDER BY o.valor_total, o.id`, [r.id]);
  const eventos = await query('SELECT * FROM erp_compra_req_eventos WHERE requisicao_id=$1 ORDER BY created_at, id', [r.id]);
  res.json({ ...r, itens, orcamentos, eventos });
}));

app.post('/api/suprimentos/requisicoes', requireAuth, SUP_EDIT, h(async (req, res) => {
  const b = req.body || {};
  let solId = null, solNome = String(sanitize(b.solicitante_nome) || '').trim();
  if (b.solicitante_id) {
    const c = (await query('SELECT id, name FROM erp_colaboradores WHERE id=$1', [Number(b.solicitante_id)]))[0];
    if (!c) return res.status(400).json({ error: 'Solicitante inválido.' });
    solId = c.id; solNome = c.name;
  }
  if (!solNome) return res.status(400).json({ error: 'Informe quem está solicitando.' });
  const titulo = String(sanitize(b.titulo) || '').trim(), just = String(sanitize(b.justificativa) || '').trim();
  if (titulo.length < 3) return res.status(400).json({ error: 'Descreva o que está sendo solicitado (título).' });
  if (just.length < 5) return res.status(400).json({ error: 'Informe por que a compra é necessária (justificativa).' });
  const urg = ['baixa', 'normal', 'alta'].includes(b.urgencia) ? b.urgencia : 'normal';
  const li = await rcLerItens(b.itens);
  if (li.erro) return res.status(400).json({ error: li.erro });
  const ins = await query(`INSERT INTO erp_compra_requisicoes (data_solicitacao, solicitante_id, solicitante_nome, titulo, justificativa, urgencia, created_by, created_by_nome)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [isDate(b.data_solicitacao) ? b.data_solicitacao : hojeISO(), solId, solNome.slice(0, 160), titulo.slice(0, 200), just, urg, req.user.id, req.user.name]);
  await rcGravarItens(ins[0].id, li.itens);
  await rcEvento(ins[0].id, req.user, 'criada', `Solicitante: ${solNome}. ${li.itens.length} item(ns). Urgência: ${urg}.`);
  res.json({ ok: true, id: ins[0].id });
}));

app.put('/api/suprimentos/requisicoes/:id', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (rcSoEmCotacao(r, res)) return;
  const b = req.body || {};
  let solId = r.solicitante_id, solNome = r.solicitante_nome;
  if (b.solicitante_id !== undefined || b.solicitante_nome !== undefined) {
    if (b.solicitante_id) {
      const c = (await query('SELECT id, name FROM erp_colaboradores WHERE id=$1', [Number(b.solicitante_id)]))[0];
      if (!c) return res.status(400).json({ error: 'Solicitante inválido.' });
      solId = c.id; solNome = c.name;
    } else { solId = null; solNome = String(sanitize(b.solicitante_nome) || '').trim(); }
  }
  if (!solNome) return res.status(400).json({ error: 'Informe quem está solicitando.' });
  const titulo = String(sanitize(b.titulo) || '').trim(), just = String(sanitize(b.justificativa) || '').trim();
  if (titulo.length < 3) return res.status(400).json({ error: 'Descreva o que está sendo solicitado (título).' });
  if (just.length < 5) return res.status(400).json({ error: 'Informe por que a compra é necessária (justificativa).' });
  const li = await rcLerItens(b.itens);
  if (li.erro) return res.status(400).json({ error: li.erro });
  await query(`UPDATE erp_compra_requisicoes SET solicitante_id=$1, solicitante_nome=$2, titulo=$3, justificativa=$4, urgencia=$5, data_solicitacao=COALESCE($6::date, data_solicitacao), updated_at=now() WHERE id=$7`,
    [solId, solNome.slice(0, 160), titulo.slice(0, 200), just, ['baixa', 'normal', 'alta'].includes(b.urgencia) ? b.urgencia : r.urgencia, isDate(b.data_solicitacao) ? b.data_solicitacao : null, r.id]);
  await rcGravarItens(r.id, li.itens);
  await rcEvento(r.id, req.user, 'editada', `Requisição alterada (${li.itens.length} item(ns)).`);
  res.json({ ok: true });
}));

app.post('/api/suprimentos/requisicoes/:id/orcamentos', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (rcSoEmCotacao(r, res)) return;
  const o = await rcLerOrcamento(req.body || {});
  if (o.erro) return res.status(400).json({ error: o.erro });
  const v = o.v;
  const ins = await query(`INSERT INTO erp_compra_req_orcamentos (requisicao_id, supplier_id, fornecedor_nome, valor_total, prazo_entrega_dias, condicao_pagamento, validade, observacao, created_by, created_by_nome)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [r.id, v.supplier_id, v.nome, v.valor, v.prazo, v.condicao, v.validade, v.obs, req.user.id, req.user.name]);
  await rcEvento(r.id, req.user, 'orcamento_adicionado', `${v.nome}: ${rcMoeda(v.valor)}`);
  res.json({ ok: true, id: ins[0].id });
}));

app.put('/api/suprimentos/requisicoes/:id/orcamentos/:oid', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (rcSoEmCotacao(r, res)) return;
  const atual = (await query('SELECT * FROM erp_compra_req_orcamentos WHERE id=$1 AND requisicao_id=$2', [Number(req.params.oid), r.id]))[0];
  if (!atual) return res.status(404).json({ error: 'Orçamento não encontrado.' });
  const o = await rcLerOrcamento(req.body || {});
  if (o.erro) return res.status(400).json({ error: o.erro });
  const v = o.v;
  await query(`UPDATE erp_compra_req_orcamentos SET supplier_id=$1, fornecedor_nome=$2, valor_total=$3, prazo_entrega_dias=$4, condicao_pagamento=$5, validade=$6, observacao=$7 WHERE id=$8`,
    [v.supplier_id, v.nome, v.valor, v.prazo, v.condicao, v.validade, v.obs, atual.id]);
  await rcEvento(r.id, req.user, 'orcamento_alterado', `${v.nome}: ${rcMoeda(v.valor)}${Number(atual.valor_total) !== v.valor ? ` (antes ${rcMoeda(atual.valor_total)})` : ''}`);
  res.json({ ok: true });
}));

app.delete('/api/suprimentos/requisicoes/:id/orcamentos/:oid', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (rcSoEmCotacao(r, res)) return;
  const atual = (await query('SELECT * FROM erp_compra_req_orcamentos WHERE id=$1 AND requisicao_id=$2', [Number(req.params.oid), r.id]))[0];
  if (!atual) return res.status(404).json({ error: 'Orçamento não encontrado.' });
  await query("DELETE FROM erp_attachments WHERE entity_type='rc_orcamento' AND entity_id=$1", [atual.id]);
  await query('DELETE FROM erp_compra_req_orcamentos WHERE id=$1', [atual.id]);
  if (r.orcamento_escolhido_id === atual.id) {
    await query('UPDATE erp_compra_requisicoes SET orcamento_escolhido_id=NULL, justificativa_escolha=NULL, escolhido_por=NULL, escolhido_em=NULL, updated_at=now() WHERE id=$1', [r.id]);
  }
  await rcEvento(r.id, req.user, 'orcamento_removido', `${atual.fornecedor_nome}: ${rcMoeda(atual.valor_total)}${r.orcamento_escolhido_id === atual.id ? ' (era o escolhido: a escolha foi desfeita)' : ''}`);
  res.json({ ok: true });
}));

// Escolha do orçamento. Se não é o de menor valor (ou é o único), a justificativa da escolha é obrigatória.
app.post('/api/suprimentos/requisicoes/:id/escolher', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (rcSoEmCotacao(r, res)) return;
  const orcs = await query('SELECT id, fornecedor_nome, valor_total FROM erp_compra_req_orcamentos WHERE requisicao_id=$1', [r.id]);
  const esc = orcs.find(o => o.id === Number(req.body && req.body.orcamento_id));
  if (!esc) return res.status(400).json({ error: 'Escolha um dos orçamentos desta requisição.' });
  const menor = Math.min(...orcs.map(o => Number(o.valor_total)));
  const exige = orcs.length === 1 || Number(esc.valor_total) > menor;
  const just = String(sanitize(req.body.justificativa) || '').trim();
  if (exige && just.length < 5) return res.status(400).json({ error: orcs.length === 1 ? 'Só há um orçamento: justifique a escolha (por que não buscar outros?).' : `Este não é o orçamento de menor valor (${rcMoeda(menor)}): explique por que ele foi o escolhido.` });
  await query('UPDATE erp_compra_requisicoes SET orcamento_escolhido_id=$1, justificativa_escolha=$2, escolhido_por=$3, escolhido_em=now(), updated_at=now() WHERE id=$4', [esc.id, just || null, req.user.name, r.id]);
  await rcEvento(r.id, req.user, 'orcamento_escolhido', `${esc.fornecedor_nome}: ${rcMoeda(esc.valor_total)}${just ? '. Justificativa: ' + just : ''}`);
  res.json({ ok: true, justificativa_obrigatoria: exige });
}));

app.post('/api/suprimentos/requisicoes/:id/enviar-aprovacao', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (rcSoEmCotacao(r, res)) return;
  if (!r.orcamento_escolhido_id) return res.status(409).json({ error: 'Registre os orçamentos e escolha um deles antes de enviar para aprovação.' });
  await query("UPDATE erp_compra_requisicoes SET status='em_aprovacao', enviada_aprovacao_em=now(), updated_at=now() WHERE id=$1", [r.id]);
  await rcEvento(r.id, req.user, 'enviada_aprovacao', 'Enviada para aprovação.');
  res.json({ ok: true });
}));

app.post('/api/suprimentos/requisicoes/:id/decidir', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (!r) return res.status(404).json({ error: 'Requisição não encontrada.' });
  if (r.status !== 'em_aprovacao') return res.status(409).json({ error: 'Só uma requisição enviada para aprovação pode ser aprovada ou reprovada.' });
  const aprovar = req.body && req.body.aprovar === true, motivo = String(sanitize(req.body && req.body.motivo) || '').trim();
  if (!aprovar && motivo.length < 5) return res.status(400).json({ error: 'Diga por que a requisição foi reprovada.' });
  await query('UPDATE erp_compra_requisicoes SET status=$1, decidido_por=$2, decidido_por_nome=$3, decidido_em=now(), decisao_motivo=$4, updated_at=now() WHERE id=$5',
    [aprovar ? 'aprovada' : 'reprovada', req.user.id, req.user.name, motivo || null, r.id]);
  await rcEvento(r.id, req.user, aprovar ? 'aprovada' : 'reprovada', motivo || null);
  res.json({ ok: true, status: aprovar ? 'aprovada' : 'reprovada' });
}));

app.post('/api/suprimentos/requisicoes/:id/reabrir', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (!r) return res.status(404).json({ error: 'Requisição não encontrada.' });
  if (!['em_aprovacao', 'reprovada'].includes(r.status)) return res.status(409).json({ error: 'Só uma requisição em aprovação ou reprovada pode voltar para cotação.' });
  const motivo = String(sanitize(req.body && req.body.motivo) || '').trim();
  if (motivo.length < 5) return res.status(400).json({ error: 'Informe por que a requisição volta para cotação.' });
  await query("UPDATE erp_compra_requisicoes SET status='em_cotacao', decidido_por=NULL, decidido_por_nome=NULL, decidido_em=NULL, decisao_motivo=NULL, enviada_aprovacao_em=NULL, updated_at=now() WHERE id=$1", [r.id]);
  await rcEvento(r.id, req.user, 'reaberta', motivo);
  res.json({ ok: true });
}));

app.post('/api/suprimentos/requisicoes/:id/comprar', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (!r) return res.status(404).json({ error: 'Requisição não encontrada.' });
  if (r.status !== 'aprovada') return res.status(409).json({ error: 'Só uma requisição aprovada pode ser marcada como comprada.' });
  const b = req.body || {}, data = isDate(b.data) ? b.data : hojeISO(), doc = sanitize(b.documento) || null, obs = sanitize(b.observacao) || null;
  await query("UPDATE erp_compra_requisicoes SET status='comprada', comprada_em=$1, compra_documento=$2, compra_obs=$3, updated_at=now() WHERE id=$4", [data, doc, obs, r.id]);
  await rcEvento(r.id, req.user, 'comprada', [`Compra efetivada em ${brDateBR(data)}`, doc ? `Documento/NF ${doc}` : '', obs || ''].filter(Boolean).join('. '));
  res.json({ ok: true });
}));

app.post('/api/suprimentos/requisicoes/:id/cancelar', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (!r) return res.status(404).json({ error: 'Requisição não encontrada.' });
  if (['comprada', 'cancelada'].includes(r.status)) return res.status(409).json({ error: `Esta requisição já está "${r.status}".` });
  const motivo = String(sanitize(req.body && req.body.motivo) || '').trim();
  if (motivo.length < 5) return res.status(400).json({ error: 'Informe o motivo do cancelamento.' });
  await query("UPDATE erp_compra_requisicoes SET status='cancelada', cancelada_motivo=$1, updated_at=now() WHERE id=$2", [motivo, r.id]);
  await rcEvento(r.id, req.user, 'cancelada', motivo);
  res.json({ ok: true });
}));

// Exclusão definitiva (erro de lançamento): só em cotação, reprovada ou cancelada, com justificativa; o resumo vai para a auditoria.
app.post('/api/suprimentos/requisicoes/:id/excluir', requireAuth, SUP_EDIT, h(async (req, res) => {
  const r = await rcCarregar(req.params.id);
  if (!r) return res.status(404).json({ error: 'Requisição não encontrada.' });
  if (!['em_cotacao', 'reprovada', 'cancelada'].includes(r.status)) return res.status(409).json({ error: 'Só dá para excluir uma requisição em cotação, reprovada ou cancelada. Se já foi aprovada ou comprada, cancele-a.' });
  const motivo = String(sanitize(req.body && req.body.motivo) || '').trim();
  if (motivo.length < 5) return res.status(400).json({ error: 'Informe a justificativa da exclusão.' });
  const orcs = await query('SELECT id FROM erp_compra_req_orcamentos WHERE requisicao_id=$1', [r.id]);
  for (const o of orcs) await query("DELETE FROM erp_attachments WHERE entity_type='rc_orcamento' AND entity_id=$1", [o.id]);
  await query('DELETE FROM erp_compra_requisicoes WHERE id=$1', [r.id]);
  res.json({ ok: true, resumo: `RC ${r.id} "${r.titulo}" de ${r.solicitante_nome}, status ${r.status}, ${orcs.length} orçamento(s)` });
}));

// ============================================================
// PENDÊNCIAS — o que espera uma ação, num lugar só
//
// Só leitura. As listas de Viáticos, Férias e Contratos acertam dados ao abrir (situação da viagem, períodos, parcelas); aqui nada é gravado: a situação e os
// períodos saem das mesmas regras, calculados na hora. O endereço fica fora de /api/viaticos e de /api/rh porque aquelas rotas aplicam movimentações.
// Cada área só é consultada para quem pode vê-la, e por conta própria: se uma falhar, as outras aparecem e a tela diz qual faltou (`falhas`).
// Prazos, textos e grupos estão em src/pendencias.js.
// ============================================================
const pendencias = require('../src/pendencias');

async function pendViaticos(user, hoje) {
  const escopo = await viaticosEscopo(user);   // nulo = vê todos (administra Viáticos); senão, só o que é da própria pessoa
  const [viagens, pessoas, km] = await Promise.all([
    query(`${VIA_SITUACAO_CTE}
      SELECT s.id, s.data_inicio, s.data_fim, s.destino, s.destinos, s.valor_solicitado, s.previsao_por_categoria, c.name AS nome, fi.fim_fam,
             COALESCE(a.novo, s.status) AS situacao, (f.raiz_id = s.id) AS origem, (s.comprovacao_liberada_em IS NOT NULL) AS liberada,
             TO_CHAR(s.created_at::timestamptz AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS pedido_em,
             (SELECT SUM(m.valor_liberado) FROM fam x JOIN erp_viaticos_solicitacoes m ON m.id = x.id WHERE x.raiz_id = f.raiz_id AND m.status <> 'cancelada') AS valor_liberado
        FROM erp_viaticos_solicitacoes s
        JOIN erp_colaboradores c ON c.id = s.colaborador_id
        JOIN fam f ON f.id = s.id
        LEFT JOIN fim fi ON fi.raiz_id = f.raiz_id
        LEFT JOIN alvo a ON a.id = s.id
       WHERE ${escopo ? "a.novo IN ('em_viagem', 'aguardando_comprovacao') AND s.colaborador_id = ANY($2)" : "(s.status = 'em_approvals' OR a.novo = 'aguardando_comprovacao')"}
       ORDER BY s.data_inicio, s.id`, escopo ? [hoje, escopo] : [hoje]),
    query(`SELECT c.name AS nome, c.cnh_validade, c.veiculo_crlv_validade AS crlv_validade, c.veiculo_seguro_validade AS seguro_validade, c.veiculo_possui_seguro AS possui_seguro,
             c.dispensa_cnh_veiculo AS dispensado
        FROM erp_colaboradores c WHERE c.ativo = true${escopo ? ' AND c.id = ANY($1)' : ''} ORDER BY c.name`, escopo ? [escopo] : []),
    // Para quem administra, o que chegou para aprovar; para quem viaja, o que falta enviar (o rejeitado sai quando há outro mais novo, já enviado ou aprovado)
    escopo ? query(`SELECT s.id, s.destino, s.destinos, x.voltou FROM erp_viaticos_solicitacoes s
        JOIN (SELECT k.solicitacao_id, BOOL_OR(k.status = 'rejeitado') AS voltou FROM erp_viaticos_km k
               WHERE k.status = 'rascunho' OR (k.status = 'rejeitado' AND NOT EXISTS
                 (SELECT 1 FROM erp_viaticos_km n WHERE n.solicitacao_id = k.solicitacao_id AND n.id > k.id AND n.status IN ('enviado', 'aprovado')))
               GROUP BY k.solicitacao_id) x ON x.solicitacao_id = s.id
       WHERE s.colaborador_id = ANY($1) AND s.status <> 'cancelada' ORDER BY s.data_inicio, s.id`, [escopo])
      : query("SELECT COUNT(*)::int AS n, COALESCE(SUM(valor_reembolso), 0) AS valor FROM erp_viaticos_km WHERE status = 'enviado'")
  ]);
  // A comprovação é uma por família de OTs, na OT de origem. Quem viaja também recebe a viagem em curso, para o lembrete dos últimos dias.
  const comprovar = viagens.filter(v => v.origem && v.situacao !== 'em_approvals').map(v => {
    const fim = diaISO(v.fim_fam || v.data_fim);
    return { ...v, data_fim: fim, prazo: somaDiasUteis(fim, PRAZO_COMPROVACAO_DIAS_UTEIS) };
  });
  if (escopo) return { viajante: { comprovar, pessoas, km_enviar: km } };
  const pagoEm = kmVencimentoReembolso(hoje);
  return { viaticos: { comprovar, pessoas, aprovar: viagens.filter(v => v.situacao === 'em_approvals'), km_aprovar: { ...km[0], pago_em: pagoEm, pago_se_atrasar: kmVencimentoReembolso(pagoEm) } } };
}

async function pendFinanceiro(hoje) {
  const temAnexo = kind => `(EXISTS (SELECT 1 FROM erp_attachments a WHERE a.entity_type = 'payable' AND a.entity_id = p.id AND a.kind = '${kind}')
      OR EXISTS (SELECT 1 FROM erp_payable_aprovacoes l JOIN erp_attachments a ON a.id = l.attachment_id WHERE l.payable_id = p.id AND a.kind = '${kind}'))`;
  const [abertos, semComprovante] = await Promise.all([
    query(`SELECT p.amount AS valor, p.due_date AS vence, (p.enviado_tesouraria_em IS NOT NULL) AS enviado, ${temAnexo('aprovacao')} AS aprovado
        FROM erp_payables p WHERE p.status = 'pendente' AND p.due_date <= $1 ORDER BY p.due_date, p.id`, [isoMaisDias(pendencias.JANELA_DIAS, hoje)]),
    query(`SELECT COUNT(*)::int AS n, COALESCE(SUM(p.amount), 0) AS valor
        FROM erp_payables p WHERE p.status = 'pago' AND p.payment_date >= $1 AND NOT ${temAnexo('comprovante')}`, [isoMaisDias(-pendencias.ACUMULO_DIAS, hoje)])
  ]);
  return { financeiro: { abertos, sem_comprovante: semComprovante[0] } };
}

async function pendPessoas(hoje) {
  const [gente, admissoes, periodos, gozos] = await Promise.all([
    // as mesmas pessoas da lista de Recursos Humanos: não arquivadas, sem os candidatos em admissão
    query(`SELECT c.id, c.name AS nome, c.ativo, c.sexo, c.banco_numero, c.agencia, c.conta, c.nao_possui_cnh,
             v.id AS vinculo_id, v.admissao, v.desligamento, v.experiencia_fim, v.prorrogacao_fim,
             (SELECT COALESCE(json_agg(DISTINCT a.doc_tipo), '[]'::json) FROM erp_attachments a
               WHERE a.entity_type = 'rh_doc' AND a.entity_id = c.id AND a.doc_tipo IS NOT NULL) AS tipos
        FROM erp_colaboradores c ${RH_SQL_VINCULO_ATUAL}
       WHERE c.arquivado_em IS NULL AND (c.ativo = true OR v.id IS NOT NULL) ORDER BY c.name`),
    query(`SELECT a.id, a.etapa, a.admissao_prevista AS prevista, c.name AS nome
        FROM erp_rh_admissoes a JOIN erp_colaboradores c ON c.id = a.colaborador_id
       WHERE a.situacao = 'andamento' ORDER BY a.admissao_prevista NULLS LAST, a.created_at`),
    query('SELECT * FROM erp_rh_ferias_periodos ORDER BY periodo_inicio'),
    query('SELECT * FROM erp_rh_ferias_gozos ORDER BY inicio, id')
  ]);
  const vinculos = gente.filter(p => p.ativo && p.vinculo_id && !p.desligamento);
  const ferias = vinculos.flatMap(p => {
    const gravados = periodos.filter(x => x.vinculo_id === p.vinculo_id), tem = new Set(gravados.map(x => diaISO(x.periodo_inicio)));
    const novos = rhPeriodosAquisitivos(p, hoje).filter(x => !tem.has(x.periodo_inicio)).map(x => ({ ...x, dias_direito: 30 }));   // 30 = o padrão da tabela
    return gravados.concat(novos).map(x => ({ ...x, nome: p.nome, gozos: gozos.filter(g => x.id && g.periodo_id === x.id) }));
  });
  const dossies = gente.map(p => ({ id: p.id, nome: p.nome,
    faltam: rhChecklist(p, (Array.isArray(p.tipos) ? p.tipos : []).map(t => ({ doc_tipo: t }))).filter(x => !x.ok && !x.brando).map(x => x.nome) })).filter(p => p.faltam.length);
  return { pessoas: { vinculos, ferias, dossies, admissoes: admissoes.map(a => ({ ...a, etapa: (RH_ETAPAS.find(e => e.cod === a.etapa) || { nome: a.etapa }).nome })) } };
}

async function pendSuprimentos() {
  const [compras, itens, semTermo] = await Promise.all([
    query(`SELECT r.id, r.titulo, r.status AS situacao, r.urgencia,
             (SELECT COUNT(*)::int FROM erp_compra_req_orcamentos o WHERE o.requisicao_id = r.id) AS orcamentos,
             (SELECT o.valor_total FROM erp_compra_req_orcamentos o WHERE o.id = r.orcamento_escolhido_id) AS valor
        FROM erp_compra_requisicoes r WHERE r.status IN ('em_cotacao', 'em_aprovacao', 'aprovada') ORDER BY r.data_solicitacao, r.id`),
    query(`${SUP_ESTOQUE_SELECT} WHERE i.ativo = true ORDER BY i.nome`),
    query(`SELECT COUNT(*)::int AS n, COUNT(DISTINCT m.colaborador_id)::int AS pessoas, MIN(m.data) AS mais_antigo
        FROM erp_estoque_movimentos m JOIN erp_estoque_itens i ON i.id = m.item_id
       WHERE m.origem = 'envio' AND m.status IS DISTINCT FROM 'devolvido' AND m.finalidade IS DISTINCT FROM 'brinde' AND (i.tipo = 'equipamento' OR i.exige_termo = true)
         AND NOT EXISTS (SELECT 1 FROM erp_attachments a WHERE (a.entity_type = 'envio_termo' AND a.entity_id = m.id) OR (a.entity_type = 'termo_lote' AND a.entity_id = m.termo_id))`)
  ]);
  return { suprimentos: { compras, abaixo_do_minimo: itens.filter(itemAbaixoMinimo).map(i => i.nome), sem_termo: semTermo[0] } };
}

async function pendContratos(hoje) {
  const contratos = await query("SELECT titulo, data_fim AS fim, renovacao_automatica AS renova FROM erp_contratos WHERE status = 'ativo' AND data_fim <= $1 ORDER BY data_fim, titulo",
    [isoMaisDias(pendencias.AVISO_CONTRATO_DIAS, hoje)]);
  return { contratos: { contratos } };
}

app.get('/api/pendencias', requireAuth, h(async (req, res) => {
  const u = req.user, hoje = hojeISO(), dados = { hoje }, falhas = [];
  const areas = [['viaticos', 'viaticos', () => pendViaticos(u, hoje)], ['financeiro', 'pagar', () => pendFinanceiro(hoje)], ['pessoas', 'rh', () => pendPessoas(hoje)],
    ['suprimentos', 'suprimentos', pendSuprimentos], ['contratos', 'contratos', () => pendContratos(hoje)]];
  // cada área é montada sozinha antes de entrar na lista: um registro fora do padrão derruba só a área dele
  await Promise.all(areas.filter(([, pagina]) => canView(u, pagina)).map(([area, , busca]) => busca().then(d => { pendencias.montar({ hoje, ...d }); Object.assign(dados, d); })
    .catch(e => { console.error('[pendencias] ' + area, e); falhas.push(area); })));
  res.json({ ...pendencias.montar(dados), falhas });
}));

// ------------------------------------------------------------
// Rota não encontrada dentro de /api
// (o arquivo estático index.html é servido pela própria Vercel via
// vercel.json — não é preciso express.static aqui)
// ------------------------------------------------------------
app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));


// ------------------------------------------------------------
// Frontend (servido pelo próprio Express, dentro da função)
// A detecção automática de arquivos estáticos da Vercel não estava
// servindo index.html/app.js/styles.css neste projeto, então servimos
// nós mesmos — mais garantido.
// ------------------------------------------------------------
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Rota não encontrada.' });
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

module.exports = app;
