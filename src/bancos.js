// Bancos mais usados (código COMPE de 3 dígitos → nome e ISPB de 8 dígitos). O ISPB é o que a planilha de PIX do Santander pede
// nos dados bancários. Banco fora da lista: o cadastro do fornecedor aceita o ISPB digitado à mão.
const BANCOS = [
  ['001', 'Banco do Brasil', '00000000'], ['033', 'Santander', '90400888'], ['104', 'Caixa Econômica Federal', '00360305'],
  ['237', 'Bradesco', '60746948'], ['341', 'Itaú Unibanco', '60701190'], ['260', 'Nubank', '18236120'], ['077', 'Banco Inter', '00416968'],
  ['756', 'Sicoob', '02038232'], ['748', 'Sicredi', '01181521'], ['336', 'C6 Bank', '31872495'], ['422', 'Safra', '58160789'],
  ['212', 'Banco Original', '92894922'], ['623', 'Banco Pan', '59285411'], ['655', 'Votorantim', '59588111'], ['041', 'Banrisul', '92702067'],
  ['070', 'BRB', '00000208'], ['380', 'PicPay', '22896431'], ['290', 'PagBank', '08561701'], ['323', 'Mercado Pago', '10573521'],
  ['197', 'Stone', '16501555'], ['136', 'Unicred', '00315557'], ['085', 'Ailos', '05463212'], ['133', 'Cresol', '10398952']
].map(([cod, nome, ispb]) => ({ cod, nome, ispb }));
const porCod = Object.fromEntries(BANCOS.map(b => [b.cod, b]));
const ispbDe = cod => (porCod[String(cod || '').padStart(3, '0')] || {}).ispb || '';
const nomeDe = cod => (porCod[String(cod || '').padStart(3, '0')] || {}).nome || '';
module.exports = { BANCOS, ispbDe, nomeDe };
