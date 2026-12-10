// Propósito: analisar gestao_propostas.xlsx — totais de Prêmio por Safra x Situação, datas, duplicidades — para validar a regra de "vendas realizadas" (Safra 2026/2026 ou 2026/2027 + Situação Aprovada).
// Entradas: caminho do xlsx (argumento 1). Saídas: resumo no console (somente leitura). Execução: node scripts/2026-12-10_analisa_gestao_propostas.js "<xlsx>"
const XLSX = require('xlsx');
const wb = XLSX.readFile(process.argv[2], { cellDates: false });
const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { raw: true, defval: null });
const n = v => (typeof v === 'number' ? v : Number(String(v == null ? '' : v).replace(/\./g, '').replace(',', '.')) || 0);
const f = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
console.log('linhas', rows.length);
const cont = (campo) => { const m = {}; rows.forEach(r => { const k = String(r[campo]); m[k] = (m[k] || 0) + 1; }); return m; };
console.log('Safra', cont('Safra')); console.log('Situação', cont('Situação'));
const g = {};
rows.forEach(r => { const k = r['Safra'] + ' | ' + r['Situação']; g[k] = g[k] || { q: 0, pt: 0, pp: 0 }; g[k].q++; g[k].pt += n(r['Prêmio total (R$)']); g[k].pp += n(r['Prêmio pago (R$)']); });
Object.entries(g).sort().forEach(([k, v]) => console.log(k.padEnd(28), String(v.q).padStart(5), 'prêmio total', f(v.pt).padStart(18), 'pago', f(v.pp).padStart(18)));
// datas: formato e ano
const ano = s => { const m = String(s || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? Number(m[3]) : null; };
const porAno = (campo, filtro) => { const m = {}; rows.filter(filtro).forEach(r => { const a = ano(r[campo]); m[a] = (m[a] || 0) + 1; }); return m; };
const apr = r => r['Situação'] === 'Aprovada';
['Vigencia inicio', 'fechaCaratula', 'fechaCreacion', 'fechaSuscripcionProposta'].forEach(c => console.log('ano de', c, '(aprovadas):', porAno(c, apr)));
// aprovadas: cruzamento safra x ano da data de emissão
const x = {}; rows.filter(apr).forEach(r => { const k = r['Safra'] + ' | caratula ' + ano(r['fechaCaratula']) + ' | vig.ini ' + ano(r['Vigencia inicio']); x[k] = (x[k] || 0) + 1; });
console.log('aprovadas safra x ano:', x);
// duplicidades e campos vazios nas aprovadas
const ap = rows.filter(apr), ids = new Set(), dupId = [], apol = new Set(), dupApol = [];
ap.forEach(r => { if (ids.has(r['ID Proposta'])) dupId.push(r['ID Proposta']); ids.add(r['ID Proposta']); const a = r['ApóliceProagro']; if (a) { if (apol.has(a)) dupApol.push(a); apol.add(a); } });
console.log('aprovadas', ap.length, 'ID repetido', dupId.length, 'apólice repetida', dupApol.length, 'sem apólice', ap.filter(r => !r['ApóliceProagro']).length, 'sem prêmio', ap.filter(r => !n(r['Prêmio total (R$)'])).length);
console.log('Prêmio U$ preenchido nas aprovadas:', ap.filter(r => r['Prêmio total (U$)'] !== '' && r['Prêmio total (U$)'] != null).length);
console.log('Aprovadas com cliente/produto/cultura:', { produto: Object.keys(Object.fromEntries(ap.map(r => [r['Produto'], 1]))), tipoCotizacion: Object.keys(Object.fromEntries(ap.map(r => [r['tipoCotizacion'], 1]))) });
// exemplo de datas (últimas aprovadas)
console.log('mais recentes aprovadas:', ap.slice(0, 3).map(r => [r['ID Proposta'], r['Safra'], r['fechaCaratula'], r['fechaSuscripcionProposta'], r['Prêmio total (R$)']]));
