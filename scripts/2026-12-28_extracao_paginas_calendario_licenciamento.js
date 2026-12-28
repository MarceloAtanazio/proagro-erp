// Proposito: trechos usados para ler paginas oficiais na pesquisa do calendario de licenciamento.
// Entradas: DOM da pagina aberta. Saidas: listas de links/imagens ou trecho de texto.
// Como executar: colar um bloco no console do navegador, na pagina indicada.

// ce.gov.br (noticia do calendario): localizar a imagem da tabela
[...document.querySelectorAll('img')].map(i => i.src + ' | ' + i.alt);

// detran.se.gov.br: localizar o seletor de exercicio
[...document.querySelectorAll('select,a,option,form')].map(e => e.outerHTML.slice(0,600)).filter(h => /2027|calen|exerc/i.test(h));

// detran.pe.gov.br: localizar links e imagens dos calendarios
[...document.querySelectorAll('a,img')].map(e => (e.href||e.src) + ' | ' + (e.alt||e.textContent.trim().slice(0,80))).filter(s => /licenc|calend|crlv|ipva|2026|2027/i.test(s));

// pi.gov.br: links sobre IPVA e texto da noticia
[...document.querySelectorAll('a')].map(a => a.textContent.trim().slice(0,120) + ' | ' + a.href).filter(s => /ipva|licenciamento/i.test(s));
document.body.innerText.slice(document.body.innerText.indexOf('confira'), document.body.innerText.indexOf('confira') + 4000);

// legis.alepe.pe.gov.br (Decreto 55.937/2023): Anexo Unico
document.body.innerText.slice(document.body.innerText.indexOf('PRAZO PARA RECOLHIMENTO') - 200, document.body.innerText.indexOf('PRAZO PARA RECOLHIMENTO') + 2500);
