// Propósito: os números das abas de status (Contas a Pagar e a Receber, visual Novo) passam a refletir os filtros ativos (busca, categoria, centro de custo, datas), e não o total geral.
// Entradas: public/app.js (draw de renderPagar/renderReceber) e public/tema-listas.js. Saídas: ambos alterados (idempotente). Como executar: node scripts/2026-12-17_pagar_abas_contagem_filtrada.js
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = fn(s.replace(/\r\n/g, '\n')); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };
edita('public/app.js', s => {
  if (s.includes('ProagroFin.contagens')) return s;
  // pagar
  s = troca(s, "    const filtered = rows.filter(r => {\n      const late = r.status === 'pendente' && r.due_date < today;\n      if (fs === 'pendente' && r.status !== 'pendente') return false;\n      if (fs === 'pago'",
               "    const passa = (r, fs) => {\n      const late = r.status === 'pendente' && r.due_date < today;\n      if (fs === 'pendente' && r.status !== 'pendente') return false;\n      if (fs === 'pago'");
  s = troca(s, "      return !q || (r.description + ' ' + (r.supplier_name || '') + ' ' + (r.document || '')).toLowerCase().includes(q);\n    });\n    lastFiltered = filtered; PAGAR_FILTRADOS",
               "      return !q || (r.description + ' ' + (r.supplier_name || '') + ' ' + (r.document || '')).toLowerCase().includes(q);\n    };\n    const filtered = rows.filter(r => passa(r, fs));\n    // números das abas: respeitam os demais filtros (busca, categoria, centro de custo, datas), cada aba com o seu status\n    window.ProagroFin.contagens = Object.fromEntries(['', 'pendente', 'pendsel', 'enviado', 'vencido', 'pago'].map(k => [k, rows.filter(r => passa(r, k)).length]));\n    window.dispatchEvent(new Event('proagro:contagens'));\n    lastFiltered = filtered; PAGAR_FILTRADOS");
  // receber
  s = troca(s, "    const filtered = rows.filter(r => {\n      const late = r.status === 'pendente' && r.due_date < today;\n      if (fs === 'pendente' && r.status !== 'pendente') return false;\n      if (fs === 'recebido'",
               "    const passa = (r, fs) => {\n      const late = r.status === 'pendente' && r.due_date < today;\n      if (fs === 'pendente' && r.status !== 'pendente') return false;\n      if (fs === 'recebido'");
  s = troca(s, "      return !q || (r.description + ' ' + r.client_name + ' ' + (r.document || '')).toLowerCase().includes(q);\n    });\n    lastFiltered = filtered;",
               "      return !q || (r.description + ' ' + r.client_name + ' ' + (r.document || '')).toLowerCase().includes(q);\n    };\n    const filtered = rows.filter(r => passa(r, fs));\n    window.ProagroFin.contagens = Object.fromEntries(['', 'pendente', 'vencido', 'recebido'].map(k => [k, rows.filter(r => passa(r, k)).length]));\n    window.dispatchEvent(new Event('proagro:contagens'));\n    lastFiltered = filtered;");
  return s;
});
edita('public/tema-listas.js', s => {
  if (s.includes('proagro:contagens')) return s;
  s = troca(s, "    abas.innerHTML = def.map(([v, t, n]) => `<button type=\"button\" role=\"tab\" data-st=\"${v}\">${t}<b>${n}</b></button>`).join('');",
               "    const nDe = (v, n) => (F.contagens && F.contagens[v] != null) ? F.contagens[v] : n;   // número respeita os filtros ativos\n    abas.innerHTML = def.map(([v, t, n]) => `<button type=\"button\" role=\"tab\" data-st=\"${v}\">${t}<b>${nDe(v, n)}</b></button>`).join('');\n    const atualizaContagens = () => { if (!abas.isConnected) { window.removeEventListener('proagro:contagens', atualizaContagens); return; } abas.querySelectorAll('[data-st]').forEach(b => { const n = F.contagens && F.contagens[b.dataset.st]; if (n != null) b.querySelector('b').textContent = n; }); };\n    window.addEventListener('proagro:contagens', atualizaContagens);");
  return s;
});
console.log('ok');
