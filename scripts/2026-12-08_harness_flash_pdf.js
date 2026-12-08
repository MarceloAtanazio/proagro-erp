// Propósito: testar no navegador (pdf.js + jsPDF reais) a tela "Importar prestação (PDF do Flash)" com a API substituída por um registro em memória.
// Entradas: caminho do PDF do Flash (arg 1). Sobe um servidor em http://localhost:8790 com uma página de teste.
// Saídas: a página mostra a conferência; ao confirmar, window.__chamadas traz o que seria enviado à API (despesas e tamanho dos comprovantes).
// Como executar: node scripts/2026-12-08_harness_flash_pdf.js "C:/caminho/OT 203.pdf"   (depois abrir http://localhost:8790/)
const http = require('http'), fs = require('fs'), path = require('path');
const pdf = process.argv[2];
const html = `<!doctype html><meta charset="utf-8"><title>harness flash pdf</title><link rel="stylesheet" href="/styles.css">
<style>body{font:14px sans-serif;margin:20px}.table-wrap{overflow:auto}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:3px 6px}.alert-item{padding:8px;border:1px solid #aaa;margin:6px 0}.field{margin:8px 0}.btn{padding:6px 12px}.fl-aviso{display:block;color:#a60}#modal{border:2px solid #333;padding:12px}</style>
<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
<div class="modal modal-xwide" id="modal" style="max-width:min(1500px,96vw);margin:0 auto"></div>
<script>
window.__chamadas = [];
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = v => 'R$ ' + Number(v).toFixed(2).replace('.', ',');
const brDate = s => String(s).slice(8, 10) + '/' + String(s).slice(5, 7) + '/' + String(s).slice(0, 4);
const DESP_CAT_LABEL = { alimentacao: 'Alimentação', aluguel_carro: 'Aluguel de Carro', combustivel: 'Combustível', estacionamento: 'Estacionamento', hospedagem: 'Hospedagem', outro: 'Outro', passagem_aviao: 'Passagem de Avião', passagem_onibus: 'Passagem de Ônibus', pedagio: 'Pedágio', taxi_uber: 'Táxis / Uber', veiculo: 'Veículo Próprio' };
const toast = t => { window.__toast = t; console.log('TOAST', t); };
const viewSolicitacao = () => { window.__voltou = true; };
const openModal = (t, corpo) => { $('#modal').innerHTML = '<h3>' + t + '</h3>' + corpo; };
async function flashHashArquivo(f) { const d = await crypto.subtle.digest('SHA-256', await f.arrayBuffer()); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); }
function parseFlashFilename(filename) { const x = filename.replace(/.[^.]+$/, ''), m = x.match(/OT[\s_-]*([0-9]+)/i); return { ot: m ? m[1] : null, nome: null }; }
let seq = 100;
async function api(url, o = {}) {
  window.__chamadas.push({ url, metodo: o.method || 'GET', tamanhoB64: o.body && o.body.data ? o.body.data.length : 0, corpo: o.body && o.body.data ? { ...o.body, data: '...' } : o.body });
  if (/\\/despesas$/.test(url) && !o.method) return [{ id: 7, data: '2026-12-03', valor: 48.29, descricao: 'já lançada pelo Excel', flash_exp_id: null }];
  if (/despesas$/.test(url) && o.method === 'POST') return { ok: true, id: ++seq };
  if (/attachments\\/viatico_prestacao\\/1$/.test(url) && !o.method) return [];
  return { ok: true };
}
</script>
<script src="/via-flash-pdf.js"></script>
<script>
window.__pronto = () => viaFlashPdfModal({ id: 1, colaborador_name: 'Dijovano Dal Castel', ordem_trabalho: 'OT 203' });
window.__pronto();
</script>`;
http.createServer((q, r) => {
  if (q.url === '/') { r.setHeader('content-type', 'text/html; charset=utf-8'); return r.end(html); }
  if (q.url === '/via-flash-pdf.js') { r.setHeader('content-type', 'text/javascript; charset=utf-8'); return r.end(fs.readFileSync(path.join(__dirname, '../public/via-flash-pdf.js'))); }
  if (q.url === '/styles.css') { r.setHeader('content-type', 'text/css'); return r.end(fs.readFileSync(path.join(__dirname, '../public/styles.css'))); }
  if (q.url === '/amostra.pdf') { r.setHeader('content-type', 'application/pdf'); return r.end(fs.readFileSync(pdf)); }
  r.statusCode = 404; r.end();
}).listen(8790, () => console.log('harness em http://localhost:8790/'));
