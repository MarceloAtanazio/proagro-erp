// Propósito: registro do ajuste feito em produção: vale-refeição/dia dos vínculos com R$ 31,00 passou para R$ 33,00 (valor da aba Benefícios), autorizado pelo Marcelo.
// Foi executado no console do Chrome logado no ERP (PUT /api/rh/vinculos/:id altera só vr_dia, com trilha de auditoria). Entradas: sessão logada de admin. Saídas: 17 vínculos atualizados.
// Como executar (console do navegador, na tela do RH):
//   const r = await api('/api/rh/beneficios/mensal?mes=2027-01');
//   for (const l of r.linhas.filter(l => Math.abs(l.vr_cadastro - 31) < 0.001)) await api('/api/rh/vinculos/' + l.vinculo_id, { method: 'PUT', body: { vr_dia: 33 } });
// Vínculos alterados: 6, 8, 20, 10, 5, 4, 12, 13, 14, 18, 3, 26, 15, 1, 16, 19, 21.
