// Propósito: Contas a Receber — na listagem, títulos de mesma descrição (e mesmo vencimento) saem juntos e em ordem alfabética de cliente. Ordem: vencimento, descrição, cliente, id.
// Entradas: api/index.js (GET /api/receivables). Saídas: api/index.js alterado (idempotente). Como executar: node scripts/2026-12-21_receber_ordem_descricao_cliente.js
const fs = require('fs');
const f = 'api/index.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const a = "    FROM erp_receivables r ORDER BY r.due_date`));";
if (s.includes(a)) s = s.replace(a, () => "    FROM erp_receivables r\n    -- mesma descrição agrupada e, dentro dela, em ordem alfabética de cliente (id desempata)\n    ORDER BY r.due_date, lower(r.description), lower(r.client_name), r.id`));");
else if (!s.includes('lower(r.description), lower(r.client_name)')) throw new Error('trecho não encontrado');
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
