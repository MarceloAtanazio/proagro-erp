// Propósito: a listagem do quadro de admissão (GET /api/rh/admissoes) calcula gestor_efetivo (processo ou vaga) para que a pendência "defina o gestor" do card bata com a do detalhe.
// Entradas: api/index.js. Saídas: o mesmo arquivo alterado. Execução: node scripts/2026-12-11_admissao_gestor_lista.js (raiz do repo)
const fs = require('fs');
let s = fs.readFileSync('api/index.js', 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const a = "    SELECT a.*, c.name AS colaborador_nome, c.sexo, c.nao_possui_cnh, g.name AS gestor_nome, u.name AS responsavel_nome,\n";
const b = "    SELECT a.*, COALESCE(a.gestor_id, (SELECT vg.gestor_id FROM erp_rh_vagas vg WHERE vg.id = a.vaga_id)) AS gestor_efetivo,\n           c.name AS colaborador_nome, c.sexo, c.nao_possui_cnh, g.name AS gestor_nome, u.name AS responsavel_nome,\n";
if (!s.includes(a)) throw new Error('trecho não encontrado');
s = s.replace(a, () => b);
fs.writeFileSync('api/index.js', crlf ? s.replace(/\n/g, '\r\n') : s);
console.log('ok');
