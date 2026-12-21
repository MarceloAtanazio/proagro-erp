// Propósito: Contas a Pagar — na listagem, títulos de mesma descrição (e mesmo vencimento) saem juntos e em ordem alfabética de fornecedor. Ordem: vencimento, descrição, fornecedor, id.
// Entradas: api/index.js (GET /api/payables). Saídas: api/index.js alterado (idempotente). Como executar: node scripts/2026-12-21_pagar_ordem_descricao_fornecedor.js
const fs = require('fs');
const f = 'api/index.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const a = "    FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id = p.supplier_id\n    ORDER BY p.due_date`);\n  res.json(rows);";
if (s.includes(a)) s = s.replace(a, () => "    FROM erp_payables p LEFT JOIN erp_suppliers s ON s.id = p.supplier_id\n    -- mesma descrição fica agrupada e, dentro dela, em ordem alfabética de fornecedor (id desempata: a lista não troca de ordem a cada consulta)\n    ORDER BY p.due_date, lower(p.description), lower(s.name), p.id`);\n  res.json(rows);");
else if (!s.includes('lower(p.description), lower(s.name)')) throw new Error('trecho não encontrado');
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
