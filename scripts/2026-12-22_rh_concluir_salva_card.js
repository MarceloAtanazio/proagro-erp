// Propósito: RH — "Concluir admissão" passa a gravar os marcos digitados no card (ex.: "Concluído em") antes de verificar as pendências, como já faz "avançar etapa".
// Entradas: public/app.js. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-22_rh_concluir_salva_card.js
const fs = require('fs'); const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const troca = (de, para, marca) => { if (s.includes(marca)) return; if (s.split(de).length !== 2) throw new Error('trecho: ' + de.slice(0, 50)); s = s.replace(de, () => para); };
troca("onClick: () => rhConcluir(id) }]", "onClick: () => rhConcluir(id, a.etapa, a.colaborador_id) }]", 'rhConcluir(id, a.etapa, a.colaborador_id)');
troca("async function rhConcluir(id) {\n  try {\n    await api(`/api/rh/admissoes/${id}/concluir`",
  "// Grava antes de concluir: quem preencheu \"Concluído em\" e clicou em Concluir espera que a data conte (mesma regra de rhMoverCard).\nasync function rhConcluir(id, etapa, colabId) {\n  try {\n    if (etapa && $('#ad-onboarding_concluido_em')) await rhGravarCard(id, etapa, colabId);\n    await api(`/api/rh/admissoes/${id}/concluir`", 'async function rhConcluir(id, etapa, colabId)');
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
