// Propósito: simula (jsdom) o fluxo do botão "Importar CRLV e validar": escolher arquivo -> abrir a caixa de conferência. Entradas: JSDOM_DIR (pasta com node_modules/jsdom). Saída: texto da caixa ou o erro. Execução: JSDOM_DIR=<pasta> node scripts/2026-12-22_testa_crlv_dialogo.js
const fs = require('fs'), path = require('path');
const { JSDOM } = require(path.join(process.env.JSDOM_DIR, 'node_modules/jsdom'));
const dom = new JSDOM('<body></body>', { runScripts: 'outside-only', url: 'https://x.test/' });
const w = dom.window; w.alert = m => console.log('ALERT', m); w.toast = m => console.log('TOAST', m);
w.eval(fs.readFileSync('public/licenciamento-calendario.js', 'utf8')); w.eval(fs.readFileSync('public/licenciamento.js', 'utf8')); w.eval(fs.readFileSync('public/via-crlv.js', 'utf8'));
w.pdfjsLib = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items: [{ str: 'ABC1D25 2026 2025 2026 MARCA/MODELO TESTE 11111111111 *** MARCA/MODELO TESTE MISTO CAMIONETA CURITIBA PR 28/08/2026' }] }) }) }) }) };
let input; const orig = w.document.createElement.bind(w.document);
w.document.createElement = t => { const e = orig(t); if (t === 'input') { input = e; e.click = () => {}; } return e; };
w.viaCrlvImportar({ colab: { veiculo_placa: 'ABC1D25' }, aplicar: async d => console.log('APLICAR', JSON.stringify({ ...d, file: !!d.file })) });
const file = new w.File([new Uint8Array(100)], 'crlv.pdf', { type: 'application/pdf' }); file.arrayBuffer = async () => new ArrayBuffer(8);
Object.defineProperty(input, 'files', { value: [file] });
input.onchange().then(() => 0).catch(e => console.log('ERRO onchange', e));
setTimeout(() => { const b = w.document.querySelector('.crlv-box'); console.log(b ? 'CAIXA ABERTA: ' + b.textContent.replace(/\s+/g, ' ').slice(0, 600) : 'CAIXA NAO ABRIU'); }, 300);
