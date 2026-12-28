// Propósito: listar links e texto de páginas oficiais (Detran) ao pesquisar o calendário de licenciamento.
// Entradas: página aberta no navegador (detran.pa.gov.br, detran.ro.gov.br, to.gov.br, detran.am.gov.br).
// Saídas: texto inicial da página e links sobre calendário/licenciamento/portaria (somente leitura).
// Como executar: colar no console do navegador com a página aberta.
document.title + '\n' + document.body.innerText.slice(0, 3000) + '\n' +
  [...document.querySelectorAll('a,img,iframe')]
    .map(e => (e.textContent || e.alt || '').trim().replace(/\s+/g, ' ') + ' | ' + (e.href || e.src))
    .filter(s => /licenciam|calend|portaria|\.pdf/i.test(s))
    .join('\n')
