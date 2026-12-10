// Propósito: detalhar pontos de atenção de gestao_propostas.xlsx: apólices repetidas entre as Aprovadas, linhas Endossada/Suscrito/sem safra, e o total da regra proposta.
// Entradas: caminho do xlsx (argumento 1). Saídas: console (somente leitura). Execução: node scripts/2026-12-10_analisa_gestao_propostas_detalhes.js "<xlsx>"
const XLSX = require('xlsx');
const wb = XLSX.readFile(process.argv[2]);
const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { raw: true, defval: null });
const n = v => (typeof v === 'number' ? v : Number(String(v == null ? '' : v).replace(/\./g, '').replace(',', '.')) || 0);
const f = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const safra26 = r => r['Safra'] === '2026/2026' || r['Safra'] === '2026/2027';
const regra = rows.filter(r => safra26(r) && r['Situação'] === 'Aprovada');
console.log('REGRA safra 2026/2026+2026/2027 + Aprovada:', regra.length, 'prêmio total', f(regra.reduce((t, r) => t + n(r['Prêmio total (R$)']), 0)), 'pago', f(regra.reduce((t, r) => t + n(r['Prêmio pago (R$)']), 0)));
console.log('\n-- Endossada / Suscrito / safra vazia (exceto Cancelada/Rejeitado) --');
rows.filter(r => ['Endossada', 'Suscrito'].includes(r['Situação'])).forEach(r => console.log(r['ID Proposta'], '|', r['Safra'], '|', r['Situação'], '|', r['ApóliceProagro'], '| carat', r['fechaCaratula'], '| prêmio', r['Prêmio total (R$)'], '| cliente', r['Nome Do Cliente']));
console.log('safra vazia por situação:', rows.filter(r => !r['Safra']).reduce((m, r) => (m[r['Situação']] = (m[r['Situação']] || 0) + 1, m), {}));
console.log('\n-- Apólices repetidas entre as Aprovadas da regra --');
const por = {}; regra.forEach(r => { (por[r['ApóliceProagro']] = por[r['ApóliceProagro']] || []).push(r); });
const reps = Object.entries(por).filter(([, v]) => v.length > 1);
console.log('apólices repetidas:', reps.length, 'linhas envolvidas', reps.reduce((t, [, v]) => t + v.length, 0));
reps.slice(0, 6).forEach(([a, v]) => console.log(a, v.map(r => [r['ID Proposta'], r['Safra'], r['Itens'], r['Prêmio total (R$)'], r['Nome Do Cliente']].join('/')).join('  ||  ')));
const premioRep = reps.reduce((t, [, v]) => t + v.reduce((s, r) => s + n(r['Prêmio total (R$)']), 0), 0);
console.log('prêmio dessas linhas', f(premioRep));
const mesmoValor = reps.filter(([, v]) => new Set(v.map(r => n(r['Prêmio total (R$)']))).size === 1).length;
console.log('repetidas com prêmio IDÊNTICO (possível duplicação):', mesmoValor);
console.log('\n-- data mais recente / mais antiga (fechaCaratula) da regra --');
const d = s => { const m = String(s).match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + m[2] + m[1] : ''; };
const ds = regra.map(r => d(r['fechaCaratula'])).filter(Boolean).sort(); console.log(ds[0], ds[ds.length - 1]);
const porMes = {}; regra.forEach(r => { const k = d(r['fechaCaratula']).slice(0, 6); porMes[k] = (porMes[k] || 0) + n(r['Prêmio total (R$)']); });
console.log('prêmio por mês de emissão:', Object.fromEntries(Object.entries(porMes).sort().map(([k, v]) => [k, f(v)])));
