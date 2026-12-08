// Propósito: servidor local de teste da compressão de fotos (public/anexo-compressao.js), página em :8792 que carrega o script.
// Entradas: public/anexo-compressao.js. Saídas: HTML mínimo em http://localhost:8792/.
// Como executar: node 2026-12-08_servidor_teste_compressao.js (a partir da pasta do projeto) e testar window.comprimirAnexoBody no navegador.
const http=require('http'),fs=require('fs');
http.createServer((q,r)=>{if(q.url.startsWith('/c.js')){r.setHeader('content-type','text/javascript');r.end(fs.readFileSync('public/anexo-compressao.js'));}else{r.setHeader('content-type','text/html');r.end('<body>t<script src="https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js"></script><script src="/c.js"></script>');}}).listen(8792);
