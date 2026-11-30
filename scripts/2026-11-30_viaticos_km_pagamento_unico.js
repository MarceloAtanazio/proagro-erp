// Proposito: ao aprovar um trajeto de km, se a mesma viagem ja tem outro trajeto aprovado cujo titulo ainda esta
//   pendente e fora da tesouraria, soma o valor nesse titulo em vez de criar outro (um pagamento unico por viagem).
// Entradas: api/index.js (relativo a raiz do repo). Saidas: api/index.js alterado no lugar (preserva CRLF/LF).
// Como executar: node scripts/2026-11-30_viaticos_km_pagamento_unico.js
const fs = require('fs');
const p = 'api/index.js';
let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const a = `    const ot = dados.sol.ordem_trabalho ? \` - OT \${dados.sol.ordem_trabalho}\` : '';
    // A chave PIX é a do cadastro`;
const novo = `    // Viagem com vários trajetos: o reembolso é um pagamento só. Se outro trajeto da mesma viagem já gerou título que
    // ainda está pendente e não foi para a tesouraria, soma nele; senão (já pago/enviado) cria um título novo.
    const irmao = (await query(
      \`SELECT p.id, p.amount, p.notes FROM erp_viaticos_km k JOIN erp_payables p ON p.id = k.payable_id
        WHERE k.solicitacao_id=$1 AND k.id<>$2 AND k.status='aprovado' AND p.status='pendente' AND p.enviado_tesouraria_em IS NULL
        ORDER BY p.id LIMIT 1\`, [dados.km.solicitacao_id, dados.km.id]))[0];
    const dt = dados.km.data_trajeto ? new Date(dados.km.data_trajeto).toISOString().slice(0, 10).split('-').reverse().join('/') : null;
    const linhaNota = \`\${n(dados.km.km_rodado)} km x R$ \${n(dados.km.taxa_km).toFixed(2)}/km\${dt ? \` (trajeto de \${dt})\` : ''}\`;
    if (irmao) {
      const novoTotal = Number((n(irmao.amount) + valor).toFixed(2));
      await query('UPDATE erp_payables SET amount=$1, notes=$2 WHERE id=$3',
        [novoTotal, \`\${irmao.notes || ''} + \${linhaNota} — viagem \${dados.km.solicitacao_id}\`, irmao.id]);
      await query(\`UPDATE erp_viaticos_km SET status='aprovado', decisao_motivo=$1, decidido_por=$2, decidido_em=now(), payable_id=$3, updated_at=now() WHERE id=$4\`,
        [motivo, req.user.id, irmao.id, dados.km.id]);
      return res.json({ ok: true, status: 'aprovado', payable_id: irmao.id, valor, vencimento: null, somado_em: irmao.id, total_titulo: novoTotal });
    }
    const ot = dados.sol.ordem_trabalho ? \` - OT \${dados.sol.ordem_trabalho}\` : '';
    // A chave PIX é a do cadastro`;
if (s.split(a).length !== 2) throw new Error('ancora 1');
s = s.replace(a, () => novo);
const b = "`${n(dados.km.km_rodado)} km x R$ ${n(dados.km.taxa_km).toFixed(2)}/km — viagem ${dados.km.solicitacao_id}`,";
if (s.split(b).length !== 2) throw new Error('ancora 2');
s = s.replace(b, () => "`${linhaNota} — viagem ${dados.km.solicitacao_id}`,");
if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(p, s); console.log('ok');
