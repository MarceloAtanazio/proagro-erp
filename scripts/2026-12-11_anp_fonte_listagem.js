// Propósito: a ANP mudou o nome dos arquivos semanais (resumo_semanal_lpc_AAAA_MM_DD-AAAA_MM_DD.xlsx); o sistema adivinhava o nome antigo e falhava desde 19/11.
//            Agora lê a página de listagem da ANP, pega o arquivo mais recente e extrai o preço da GASOLINA COMUM (aba BRASIL); plano B: adivinhar o nome nos dois formatos (3 semanas).
// Entradas: api/index.js e scripts/2026-12-11_anp_fonte_listagem_bloco.txt. Saídas: api/index.js alterado. Execução: node scripts/2026-12-11_anp_fonte_listagem.js (raiz do repo)
const fs = require('fs');
const f = 'api/index.js';
let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const ini = s.indexOf('async function buscarPrecoANP() {');
const fim = s.indexOf('// Reconsulta a ANP se o valor estiver desatualizado');
if (ini < 0 || fim < 0) throw new Error('trechos não encontrados');
s = s.slice(0, ini) + fs.readFileSync('scripts/2026-12-11_anp_fonte_listagem_bloco.txt', 'utf8').replace(/\r\n/g, '\n') + '\n' + s.slice(fim);
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s);
console.log('ok');
