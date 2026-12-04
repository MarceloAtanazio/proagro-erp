// Proposito: Contas a Pagar — adiciona "Fechamento do periodo" (Excel e PDF) ao Exportar, no padrao do fechamento
//   de Viaticos, sobre os titulos filtrados. Insere o bloco de scripts/2026-12-04_pagar_fechamento_bloco.txt em
//   public/app.js e liga a nova opcao no modal de exportacao.
// Entradas: public/app.js e o arquivo do bloco. Saidas: public/app.js alterado no lugar (preserva CRLF/LF).
// Como executar (na raiz do projeto): node scripts/2026-12-04_pagar_fechamento_aplicar.js
const fs = require('fs');
const p = 'public/app.js';
let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error('trecho (' + n + '): ' + a.slice(0, 90)); s = s.replace(a, () => b); };
const bloco = fs.readFileSync('scripts/2026-12-04_pagar_fechamento_bloco.txt', 'utf8').replace(/\r\n/g, '\n');
rep("// Descrição dos filtros da tela, em português (cabeçalho do PDF)", bloco + "// Descrição dos filtros da tela, em português (cabeçalho do PDF)");
rep("        op('zip', 'Pacote ZIP (tesouraria)'", "        op('fech', 'Fechamento do período', 'Relatório gerencial do que foi efetivamente pago e do que está em aberto, por categoria, fornecedor, centro de custo e forma de pagamento, com a lista de títulos. Em Excel ou PDF.', 'exp-main') +\n        op('zip', 'Pacote ZIP (tesouraria)'");
rep("const acao = { zip: () => pagarPacoteComData(lastFiltered),",
"const fechamento = () => {\n      if (!lastFiltered.length) return toast('Nenhum título nos filtros atuais para exportar.');\n      const f = pagarBuildFechamento(lastFiltered, pagarFiltrosTexto('pt'));\n      openModal('Fechamento do período — formato', `<p style=\"font-size:13.5px; color:var(--ink-2)\">Em qual formato?</p>\n        <p style=\"font-size:12px; color:var(--muted); margin-top:6px\">${esc(f.rotulo || 'Sem filtros')} · ${f.kpis.titulos} título(s) · pago ${brl(f.kpis.pago.total)} · em aberto ${brl(f.kpis.aberto.total)}.<br>O Excel sai com uma aba por bloco (resumo, categoria, fornecedor, centro de custo, forma de pagamento e títulos); o PDF traz tudo num documento só.</p>`,\n        [{ label: 'Cancelar', onClick: closeModal },\n         { label: 'Excel', onClick: () => { closeModal(); exportPagarFechamentoExcel(f); } },\n         { label: 'PDF', cls: 'primary', onClick: () => { closeModal(); exportPagarFechamentoPDF(f); } }]);\n    };\n    const acao = { fech: fechamento, zip: () => pagarPacoteComData(lastFiltered),");
if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(p, s); console.log('ok');
