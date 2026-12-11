// Propósito: testar buscarPrecoANP extraída de api/index.js. Execução: NODE_PATH=<repo>/node_modules node anp_teste_func.js <caminho api/index.js>
const fs=require('fs'),XLSX=require('xlsx');
const src=fs.readFileSync(process.argv[2],'utf8').replace(/\r\n/g,'\n');
const a=src.indexOf('async function lerResumoANP'), b=src.indexOf('// Reconsulta a ANP');
const base="const ANP_BASE_URL='https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/arquivos-lpc'; const hojeISO=()=>'2026-12-11';";
const fn=new Function('XLSX','URL','fetch','AbortSignal','Buffer','console',base+src.slice(a,b)+'; return buscarPrecoANP;')(XLSX,URL,fetch,AbortSignal,Buffer,console);
(async()=>{const t=Date.now();console.log(await fn(),Date.now()-t,'ms');})().catch(e=>console.log('ERR',e.message));
