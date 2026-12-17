// Propósito: Contas a Pagar — filtro pelo status que aparece na linha. Hoje "Pendentes" traz tudo que ainda não foi baixado (inclui enviados à tesouraria e vencidos).
//            Passa a haver: "Em aberto" (tudo não baixado), "Pendentes" (selo Pendente: não enviado e no prazo), "Enviados" (à tesouraria) e "Vencidos"; vale no visual Novo (abas) e no Clássico (select).
// Entradas: public/app.js (renderPagar) e public/tema-listas.js. Saídas: ambos alterados (idempotente). Como executar: node scripts/2026-12-17_pagar_filtro_status_pendente.js
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = fn(s.replace(/\r\n/g, '\n')); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };
edita('public/app.js', s => {
  if (s.includes('pendsel')) return s;
  s = troca(s, `<option value="pendente" \${saved.status === 'pendente' ? 'selected' : ''}>Pendentes</option>
        <option value="aenviar"`, `<option value="pendente" \${saved.status === 'pendente' ? 'selected' : ''}>Em aberto (não baixados)</option>
        <option value="pendsel" \${saved.status === 'pendsel' ? 'selected' : ''}>Pendentes (selo Pendente)</option>
        <option value="aenviar"`);
  s = troca(s, "      if (fs === 'aenviar' && !(r.status === 'pendente' && !r.enviado_tesouraria_em)) return false;", "      if (fs === 'aenviar' && !(r.status === 'pendente' && !r.enviado_tesouraria_em)) return false;\n      if (fs === 'pendsel' && !(r.status === 'pendente' && !r.enviado_tesouraria_em && !late)) return false;   // exatamente o selo \"Pendente\" da linha");
  return s;
});
edita('public/tema-listas.js', s => {
  if (s.includes('pendsel')) return s;
  return troca(s, "    const def = [['', 'Todos', rows.length], ['pendente', 'Pendentes', abertos.length], ['vencido', 'Vencidos', vencidos.length], [FEITO, pagar ? 'Pagos' : 'Recebidos', rows.filter(r => r.status === FEITO).length]];",
`    const def = pagar
      ? [['', 'Todos', rows.length], ['pendente', 'Em aberto', abertos.length],
         ['pendsel', 'Pendentes', abertos.filter(r => !r.enviado_tesouraria_em && r.due_date >= hoje).length],
         ['enviado', 'Enviados', abertos.filter(r => r.enviado_tesouraria_em).length],
         ['vencido', 'Vencidos', vencidos.length], [FEITO, 'Pagos', rows.filter(r => r.status === FEITO).length]]
      : [['', 'Todos', rows.length], ['pendente', 'Pendentes', abertos.length], ['vencido', 'Vencidos', vencidos.length], [FEITO, 'Recebidos', rows.filter(r => r.status === FEITO).length]];`);
});
console.log('ok');
