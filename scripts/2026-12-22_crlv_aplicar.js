// Propósito: coloca o botão "Importar CRLV e validar" no cadastro do colaborador (Viáticos › Configurações › Veículo próprio) e carrega os módulos novos no index.html.
// Entradas: public/app.js, public/index.html. Saídas: os mesmos arquivos alterados (idempotente). Como executar: node scripts/2026-12-22_crlv_aplicar.js
const fs = require('fs');
function edita(f, pares) {
  let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  for (const [de, para, marca] of pares) { if (s.includes(marca)) continue; if (s.split(de).length !== 2) throw new Error(f + ': trecho não único: ' + de.slice(0, 60)); s = s.replace(de, () => para); }
  fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s);
}
edita('public/app.js', [
  ["      <div class=\"field-row\">\n        ${fld('ec-placa', 'Placa',",
   "      <div class=\"ec-crlv-bar\" style=\"display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 12px\">\n        <button class=\"btn sm\" type=\"button\" id=\"ec-crlv-importar\">📄 Importar CRLV e validar</button>\n        <small class=\"hint\" style=\"margin:0\">Lê o CRLV (PDF digital), confere com o cadastro e calcula até quando o licenciamento vale, pelo estado e final da placa.</small>\n      </div>\n      <div class=\"field-row\">\n        ${fld('ec-placa', 'Placa',", 'id="ec-crlv-importar"'],
  ["  colabAnexosInline('colab_veiculo', c.id, 'ec-anexos-veiculo', 'outro');\n  colabAnexosInline('colab_seguro'",
   "  colabAnexosInline('colab_veiculo', c.id, 'ec-anexos-veiculo', 'outro');\n  // Importar o CRLV: a caixa de conferência (public/via-crlv.js) devolve os dados aprovados e aqui eles entram no formulário.\n  const btnCrlv = $('#ec-crlv-importar');\n  if (btnCrlv) btnCrlv.onclick = () => window.viaCrlvImportar && window.viaCrlvImportar({\n    colab: { ...c, veiculo_placa: $('#ec-placa').value, veiculo_modelo: $('#ec-modelo').value, veiculo_ano: $('#ec-ano').value },\n    aplicar: async d => {\n      $('#ec-placa').value = d.placa; if (d.modelo) $('#ec-modelo').value = d.modelo; if (d.ano) $('#ec-ano').value = d.ano;\n      $('#ec-crlv-validade').value = d.validade;\n      const obs = $('#ec-veiculo-obs');\n      obs.value = (obs.value.split('\\n').filter(l => !/^CRLV \\d{4} conferido e aprovado/.test(l)).join('\\n').trim() + '\\n' + d.obs).trim();\n      pintarBadges();\n      if (d.file) {\n        await api(`/api/attachments/colab_veiculo/${c.id}`, { method: 'POST', body: { file_name: d.file.name, mime_type: d.file.type || 'application/pdf', kind: 'outro', data: await readFileAsBase64(d.file) } });\n        colabAnexosInline('colab_veiculo', c.id, 'ec-anexos-veiculo', 'outro');\n      }\n      toast('Dados do CRLV aplicados no formulário. Clique em Salvar para gravar.');\n    }\n  });\n  colabAnexosInline('colab_seguro'", 'viaCrlvImportar({']
]);
edita('public/index.html', [['  <script src="/orcamento-idioma.js"></script>\n', '  <script src="/orcamento-idioma.js"></script>\n  <script src="/licenciamento-calendario.js"></script>\n  <script src="/licenciamento.js"></script>\n  <script src="/via-crlv.js"></script>\n', 'via-crlv.js']]);
console.log('ok');
