// ============================================================================
// Motor de mesclagem de minutas .docx — protótipo
//
// Estratégia: o REALCE é o marcador, não o texto.
//
// Por que não procurar "[CAMPO]": nesta minuta dois campos diferentes têm o
// MESMO texto -- os dois `DD/MM/AAAA` (fim da experiência e fim da prorrogação)
// e os dois `XXXXXXXXX` (número e série da CTPS). Busca por texto não os
// distingue. Já a ordem dos trechos realçados no documento distingue, e é
// estável: é a ordem de leitura.
//
// Além disso o realce resolve o problema dos runs fatiados de graça: `R$
// XX.XXX,XX` está partido em 2 runs nesta minuta, e como o grupo de runs
// realçados contíguos é colapsado num só, a substituição não depende de o Word
// ter mantido o texto inteiro num run.
//
// Sem dependências: leitor e escritor de zip próprios.
// ============================================================================
const fs = require('fs'), zlib = require('zlib'), path = require('path');

// ---------------------------------------------------------------- zip: ler ---
function zipLer(buf) {
  // Percorre o diretório central (não os headers locais): é lá que estão os
  // tamanhos confiáveis, mesmo quando o header local usa data descriptor.
  const fimCD = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (fimCD < 0) throw new Error('não é um zip: sem End of Central Directory');
  const nEntradas = buf.readUInt16LE(fimCD + 10);
  let off = buf.readUInt32LE(fimCD + 16);
  const entradas = [];
  for (let i = 0; i < nEntradas; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('diretório central corrompido');
    const metodo = buf.readUInt16LE(off + 10);
    const crc = buf.readUInt32LE(off + 16);
    const compTam = buf.readUInt32LE(off + 20);
    const brutoTam = buf.readUInt32LE(off + 24);
    const nomeTam = buf.readUInt16LE(off + 28);
    const extraTam = buf.readUInt16LE(off + 30);
    const comentTam = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const nome = buf.toString('utf8', off + 46, off + 46 + nomeTam);
    // dados: pula o header local (30 + nome + extra do header LOCAL)
    const lNomeTam = buf.readUInt16LE(localOff + 26);
    const lExtraTam = buf.readUInt16LE(localOff + 28);
    const ini = localOff + 30 + lNomeTam + lExtraTam;
    const comp = buf.slice(ini, ini + compTam);
    const dados = metodo === 8 ? zlib.inflateRawSync(comp) : comp;
    if (dados.length !== brutoTam) throw new Error('tamanho divergente em ' + nome);
    entradas.push({ nome, dados, crc });
    off += 46 + nomeTam + extraTam + comentTam;
  }
  return entradas;
}

// -------------------------------------------------------------- zip: crc32 ---
const TAB_CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; }
  return t;
})();
function crc32(buf) {
  let c = 0 ^ -1;
  for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ TAB_CRC[(c ^ buf[i]) & 0xFF];
  return (c ^ -1) >>> 0;
}

// ------------------------------------------------------------ zip: escrever ---
function zipEscrever(entradas) {
  const locais = [], central = [];
  let off = 0;
  for (const e of entradas) {
    const nome = Buffer.from(e.nome, 'utf8');
    const comp = zlib.deflateRawSync(e.dados, { level: 9 });
    const crc = crc32(e.dados);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(8, 8);                       // deflate
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0, 12);   // hora/data
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(e.dados.length, 22);
    lh.writeUInt16LE(nome.length, 26); lh.writeUInt16LE(0, 28);
    locais.push(lh, nome, comp);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(e.dados.length, 24);
    ch.writeUInt16LE(nome.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38);
    ch.writeUInt32LE(off, 42);
    central.push(ch, nome);

    off += lh.length + nome.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entradas.length, 8); eocd.writeUInt16LE(entradas.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(off, 16);
  return Buffer.concat([...locais, cd, eocd]);
}

// --------------------------------------------------- número → texto (pt-BR) ---
const UNI = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
const DEZ_A = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CEM = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

function trio(n) {                                  // 0..999
  if (n === 0) return '';
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100), d = Math.floor((n % 100) / 10), u = n % 10;
  const p = [];
  if (c) p.push(CEM[c]);
  if (d === 1) p.push(DEZ_A[u]);
  else { if (d) p.push(DEZ[d]); if (u) p.push(UNI[u]); }
  return p.join(' e ');
}
// Escalas em ordem decrescente. `trio` só sabe 0..999, então o número é quebrado
// em grupos de três antes de chegar nele -- foi o que faltava na primeira versão,
// que fazia R$ 1.026.446,01 sair como " e vinte e seis mil...".
const ESCALAS = [
  { valor: 1e9, sing: 'bilhão', plur: 'bilhões' },
  { valor: 1e6, sing: 'milhão', plur: 'milhões' },
  { valor: 1e3, sing: 'mil', plur: 'mil' }
];
function inteiroEmTexto(n) {
  if (n === 0) return 'zero';
  const partes = [];
  let resto = n;
  for (const e of ESCALAS) {
    const q = Math.floor(resto / e.valor);
    if (!q) continue;
    resto -= q * e.valor;
    // "mil" não leva "um" na frente: mil reais, não um mil reais
    if (e.valor === 1e3 && q === 1) partes.push('mil');
    else partes.push(inteiroEmTexto(q) + ' ' + (q === 1 ? e.sing : e.plur));
  }
  if (resto) partes.push(trio(resto));
  if (partes.length === 1) return partes[0];
  // O "e" liga o último grupo só quando ele é menor que 100 ou centena redonda:
  // "oito mil duzentos e trinta e seis", mas "mil e um".
  const ult = partes.pop();
  const ligaComE = resto > 0 && (resto < 100 || resto % 100 === 0);
  return partes.join(', ') + (ligaComE ? ' e ' : ' ') + ult;
}
function reaisEmTexto(valor) {
  const cent = Math.round(valor * 100);
  const r = Math.floor(cent / 100), c = cent % 100;
  const pc = c === 1 ? 'um centavo' : inteiroEmTexto(c) + ' centavos';
  if (!r) return pc;                                  // R$ 0,17 -> "dezessete centavos"
  const pr = r === 1 ? 'um real' : inteiroEmTexto(r) + ' reais';
  return c ? pr + ' e ' + pc : pr;
}
const brl = v => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ------------------------------------------------- mesclagem no document.xml ---
const destag = s => s.replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Localiza os grupos de runs realçados contíguos, na ordem do documento.
function acharSlots(xml) {
  const runs = [];
  const re = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const bruto = m[0];
    const rPr = /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(bruto);
    const realce = /<w:highlight\s+w:val="([^"]+)"/.exec(rPr ? rPr[0] : '');
    runs.push({
      ini: m.index, fim: m.index + bruto.length, bruto,
      realce: realce && realce[1] !== 'none' ? realce[1] : null,
      txt: destag(bruto.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, ''))
    });
  }
  const slots = [];
  let atual = null;
  runs.forEach((r, i) => {
    if (r.realce) {
      if (atual && atual.fimIdx === i - 1) { atual.runs.push(r); atual.fimIdx = i; }
      else { atual = { runs: [r], fimIdx: i }; slots.push(atual); }
    } else if (atual && atual.fimIdx === i - 1 && r.txt.trim() === '' && r.txt.length === 0) {
      atual.runs.push(r); atual.fimIdx = i;      // run vazio não quebra o grupo
    }
  });
  return slots.map((s, i) => ({
    n: i + 1,
    texto: s.runs.map(r => r.txt).join(''),
    nRuns: s.runs.length,
    ini: s.runs[0].ini,
    fim: s.runs[s.runs.length - 1].fim,
    runs: s.runs
  }));
}

// Na minuta os colchetes ficam FORA do amarelo -- `[` e `]` estão em runs
// vizinhos, não no trecho realçado. Sem tratá-los, o contrato final sai com
// "e de outro, [ANA CAROLINA...], [brasileira], [solteira], portador(a) do RG".
// Estas duas funções comem o colchete do run vizinho, e só quando ele encosta
// num slot que foi realmente preenchido -- um `[` no meio de uma cláusula fica
// onde está.
const CONTEUDO_T = /(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g;
function comerColcheteFinal(gap) {          // remove o `[` no fim do último <w:t>
  const achados = [...gap.matchAll(CONTEUDO_T)];
  for (let i = achados.length - 1; i >= 0; i--) {
    const m = achados[i];
    if (!m[2].length) continue;                        // <w:t/> vazio: olha o anterior
    if (!/\[$/.test(m[2])) return gap;
    return gap.slice(0, m.index) + m[1] + m[2].replace(/\[$/, '') + m[3] + gap.slice(m.index + m[0].length);
  }
  return gap;
}
function comerColcheteInicial(gap) {        // remove o `]` no início do primeiro <w:t>
  for (const m of gap.matchAll(CONTEUDO_T)) {
    if (!m[2].length) continue;
    if (!/^\]/.test(m[2])) return gap;
    return gap.slice(0, m.index) + m[1] + m[2].replace(/^\]/, '') + m[3] + gap.slice(m.index + m[0].length);
  }
  return gap;
}

// Escreve os valores. Colapsa cada grupo num run só, tira o realce, come os
// colchetes que envolviam o campo.
function mesclar(xml, slots, valores) {
  const pedacos = [];
  let cursor = 0;
  let fecharAnterior = false;   // o slot anterior foi preenchido: este gap pode começar com `]`
  slots.forEach((s, i) => {
    const valor = valores[i];
    if (valor === undefined) return;              // slot sem mapeamento: intocado
    let gap = xml.slice(cursor, s.ini);
    if (fecharAnterior) gap = comerColcheteInicial(gap);
    gap = comerColcheteFinal(gap);
    pedacos.push(gap);

    const base = s.runs[0].bruto;
    let rPr = (/<w:rPr>[\s\S]*?<\/w:rPr>/.exec(base) || [''])[0];
    rPr = rPr.replace(/<w:highlight\s+w:val="[^"]*"\s*\/>/g, '');   // sai o amarelo
    const espacos = /^\s|\s$/.test(valor) ? ' xml:space="preserve"' : '';
    pedacos.push('<w:r>' + rPr + '<w:t' + espacos + '>' + esc(valor) + '</w:t></w:r>');
    cursor = s.fim;
    fecharAnterior = true;
  });
  let resto = xml.slice(cursor);
  if (fecharAnterior) resto = comerColcheteInicial(resto);
  pedacos.push(resto);
  return pedacos.join('');
}

// ----------------------------------------------------------------- exportado ---
// ------------------------------------------------------------------- CLI -----
// Exportado como função em vez de ficar solto sob `require.main === module`:
// tools/rh/docx-merge.js é uma ponte para cá, e por ela `require.main` aponta
// para a ponte — o CLI nunca dispararia.
function cli(argv) {
  const [, , modelo, saida, jsonValores] = argv;
  const entradas = zipLer(fs.readFileSync(modelo));
  const doc = entradas.find(e => e.nome === 'word/document.xml');
  const xml = doc.dados.toString('utf8');
  const slots = acharSlots(xml);

  if (!saida) {                                    // só inspecionar
    console.log('SLOTS REALÇADOS: ' + slots.length + '\n');
    slots.forEach(s => console.log(
      String(s.n).padStart(2) + '. "' + s.texto + '"' + (s.nRuns > 1 ? '   [' + s.nRuns + ' runs]' : '')));
    process.exit(0);
  }

  const valores = JSON.parse(fs.readFileSync(jsonValores, 'utf8'));
  const novo = mesclar(xml, slots, valores);
  doc.dados = Buffer.from(novo, 'utf8');
  fs.writeFileSync(saida, zipEscrever(entradas));
  console.log('gerado: ' + path.basename(saida));
}

module.exports = { zipLer, zipEscrever, acharSlots, mesclar, reaisEmTexto, inteiroEmTexto, brl, destag, cli };

if (require.main === module) cli(process.argv);

// ---------------------------------------------------------------------------
// Parágrafos com formatação, para gerar o PDF do documento mesclado.
//
// O alinhamento e o negrito são LIDOS do .docx (w:jc, w:b), não adivinhados por
// heurística de texto. Adivinhar erra: "DO OBJETO" e "CLÁUSULA 1ª: ..." são os
// dois em caixa alta no começo, e só um é título de seção.
// ---------------------------------------------------------------------------
const ehNegrito = s => /<w:b\s*\/>|<w:b\s+w:val="(?:1|true|on)"/.test(s);
const DESENHOS = /<mc:AlternateContent>[\s\S]*?<\/mc:AlternateContent>|<w:drawing>[\s\S]*?<\/w:drawing>|<w:pict>[\s\S]*?<\/w:pict>/g;
const TRACO_ASSINATURA = 63;     // sublinhados do traço de assinatura (o das minutas Presencial e Híbrida)
// Uma forma é "traço" quando é fina (menos de ~0,6 mm de altura) e comprida (mais de ~3 cm).
const ehLinhaDesenhada = p => [...p.matchAll(/<wp:extent\s+cx="(\d+)"\s+cy="(\d+)"/g)].some(m => Number(m[2]) < 21600 && Number(m[1]) > 1080000);

function docxParagrafos(xml) {
  const paras = [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(m => m[1]);
  return paras.map(p => {
    const props = /<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(p);
    const pPr = props ? props[1] : '';
    const jc = /<w:jc\s+w:val="([^"]+)"/.exec(pPr);
    // Os títulos de seção desta minuta ("DO OBJETO", "DO PRAZO"…) não são
    // negrito: são o estilo Título 1 do Word, com sublinhado. Detectar por
    // negrito perdia 8 dos 12.
    const pStyle = /<w:pStyle\s+w:val="([^"]+)"/.exec(pPr);
    const estiloTitulo = !!(pStyle && /^(T[íi]?tulo|Heading)\d?/i.test(pStyle[1]));
    // O negrito NÃO é lido do <w:pPr>: lá dentro o Word guarda um <w:rPr> que
    // formata só a marca de parágrafo (¶), não o texto. Lendo de lá, a cláusula
    // 6ª — que tem apenas o prefixo em negrito — vinha inteira como título.
    const runs = [...p.matchAll(/<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g)]
      .map(m => {
        const rPr = /<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(m[1]);
        // Desenhos (as linhas de assinatura da minuta Externa são formas) guardam números de posição em
        // <wp:posOffset>; sem tirá-los, "1079296" e "204369" saíam no PDF como se fossem texto.
        const t = destag(m[1].replace(DESENHOS, '').replace(/<w:tab\b[^>]*\/>/g, '\t').replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, ''));
        // O estilo Título do Word já é negrito: o run não precisa repetir o <w:b/>.
        return { texto: t, negrito: estiloTitulo || !!(rPr && ehNegrito(rPr[1])) };
      })
      .filter(r => r.texto !== '');
    // Runs vizinhos com a mesma formatação viram um só: o Word fatia texto sem
    // critério, e 15 runs para uma frase viram 15 chamadas de desenho no PDF.
    const juntos = [];
    for (const r of runs) {
      const ult = juntos[juntos.length - 1];
      if (ult && ult.negrito === r.negrito) ult.texto += r.texto;
      else juntos.push({ ...r });
    }
    // Traço de assinatura desenhado como forma (uma linha fina e comprida, sem texto): vira o mesmo traço de
    // sublinhados das outras minutas, para o PDF sair igual em todas.
    if (!juntos.length && ehLinhaDesenhada(p)) juntos.push({ texto: '_'.repeat(TRACO_ASSINATURA), negrito: true });
    // Traço feito de sublinhados: um só comprimento em todas as minutas (a de Confiança usava um mais curto).
    if (juntos.length === 1 && /^_{5,}$/.test(juntos[0].texto.trim())) juntos[0].texto = '_'.repeat(TRACO_ASSINATURA);
    const texto = juntos.map(r => r.texto).join('');
    // Sem <w:jc> no parágrafo, o Título 1 dessas minutas herda o centralizado do ESTILO — que este
    // leitor não resolve. Lido como "left", o título saía encostado na margem em vez de centralizado.
    const alinhamento = jc ? jc[1] : (estiloTitulo ? 'center' : 'left');
    const negrito = juntos.length > 0 && juntos.every(r => r.negrito);
    return {
      texto,
      runs: juntos,
      negrito,
      alinhamento,
      // As seções desta minuta vêm de duas formas: umas com o estilo Título 1
      // do Word (sublinhadas, sem negrito) e outras em negrito centralizado.
      // Só o negrito não basta como sinal — o bloco de assinaturas também é
      // todo negrito, e tratá-lo como seção poria um sublinhado embaixo da
      // linha de assinatura, que já é um traço. O que separa os dois é o
      // CENTRALIZADO: título é centralizado, assinatura é à esquerda.
      // Título com alinhamento explícito à esquerda não é título de seção: é o nome da empresa no bloco
      // de assinaturas, que na minuta Externa também usa o estilo Título 1 e saía sublinhado como seção.
      titulo: alinhamento === 'center' && (estiloTitulo || negrito)
    };
  }).filter((x, i, a) => x.texto !== '' || (i > 0 && a[i - 1].texto !== ''));  // colapsa vazios seguidos
}

module.exports.docxParagrafos = docxParagrafos;

// ---------------------------------------------------------------------------
// Padrão dos títulos de seção.
//
// Cada minuta chega de um jeito: na Presencial e na Híbrida os títulos trazem a formatação escrita no
// próprio parágrafo (centralizado, Trebuchet MS 11 pt, negrito, sublinhado); na Externa eles dependem
// do estilo "Título 1" do Word, com recuos, espaçamentos e fonte diferentes e o sublinhado desligado.
// Como o contrato emitido tem de sair igual em todas, a emissão passa os títulos pelo mesmo padrão —
// o que vale também para qualquer minuta cadastrada daqui para frente.
// ---------------------------------------------------------------------------
const ORDEM_PPR = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr',
  'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct',
  'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind',
  'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment',
  'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];
// Marca de parágrafo e texto do título: a mesma formatação, conforme a Presencial.
const RPR_TITULO = '<w:rPr><w:rFonts w:ascii="Trebuchet MS" w:hAnsi="Trebuchet MS" w:cs="Times New Roman"/><w:b/><w:bCs/>'
  + '<w:color w:val="000000"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:u w:val="single"/><w:lang w:val="pt-BR"/></w:rPr>';
const PPR_PROPRIAS = {
  spacing: '<w:spacing w:before="0" w:line="276" w:lineRule="auto"/>',
  ind: '<w:ind w:left="0" w:right="0" w:firstLine="0"/>',
  contextualSpacing: '<w:contextualSpacing/>',
  jc: '<w:jc w:val="center"/>',
  rPr: RPR_TITULO
};
// "DO OBJETO", "DA REMUNERAÇÃO", "DAS DISPOSIÇÕES FINAIS", "CONTRATO DE TRABALHO", "FOLHA DE ASSINATURAS"…
// Cláusulas ("CLÁUSULA 1ª: …") e o nome da empresa no bloco de assinaturas não entram.
const RE_TITULO_SECAO = /^(CONTRATO DE TRABALHO|FOLHA DE ASSINATURAS|D[AOE]S?\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9][A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9 ,.\-–\/()ºª]*)$/;

function padronizarTitulos(xml) {
  return xml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, p => {
    const texto = destag((p.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/g, ''))).replace(/\s+/g, ' ').trim();
    if (!RE_TITULO_SECAO.test(texto)) return p;
    const pPr = /<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(p);
    const estilo = pPr && /<w:pStyle\s+w:val="([^"]+)"/.exec(pPr[1]);
    const ehTitulo = !!(estilo && /^(T[íi]?tulo|Heading)\d?/i.test(estilo[1]))
      || (/<w:jc\s+w:val="center"/.test(pPr ? pPr[1] : '') && /<w:b\s*\/>/.test(p));
    if (!ehTitulo) return p;

    // Mantém o que não é formatação visual do título (estilo, numeração, quebra, seção…) e refaz o resto.
    const filhos = pPr ? [...pPr[1].matchAll(/<w:([A-Za-z]+)\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/w:\1>)/g)].map(m => ({ nome: m[1], xml: m[0] })) : [];
    const mantidos = filhos.filter(f => !PPR_PROPRIAS[f.nome] && !['tabs', 'mirrorIndents'].includes(f.nome));
    const novos = [...mantidos, ...Object.entries(PPR_PROPRIAS).map(([nome, x]) => ({ nome, xml: x }))]
      .sort((a, b) => (ORDEM_PPR.indexOf(a.nome) < 0 ? 99 : ORDEM_PPR.indexOf(a.nome)) - (ORDEM_PPR.indexOf(b.nome) < 0 ? 99 : ORDEM_PPR.indexOf(b.nome)));
    const novoPPr = '<w:pPr>' + novos.map(f => f.xml).join('') + '</w:pPr>';
    let q = pPr ? p.replace(pPr[0], () => novoPPr) : p.replace(/^(<w:p(?:\s[^>]*)?>)/, (_, ab) => ab + novoPPr);
    // Cada trecho de texto do título recebe a mesma formatação (sem espaçamento de caracteres, que o
    // conversor de PDF deixou nos runs da minuta Externa).
    q = q.replace(/(<w:r(?:\s[^>]*)?>)(<w:rPr>[\s\S]*?<\/w:rPr>)?/g, (_, ab) => ab + RPR_TITULO);
    return q;
  });
}

module.exports.padronizarTitulos = padronizarTitulos;

// -------------------------------------------------- acrescentar campo (realce) ---
// Marca de amarelo um trecho de texto do contrato, transformando-o num campo a preencher, sem reenviar o arquivo.
// O trecho pode estar partido em vários runs: os runs das pontas são fatiados e só o miolo recebe o realce.
// Só mexe em runs simples (propriedades + um <w:t>); runs com tabulação, quebra ou desenho nunca entram no trecho.
const RUN_SIMPLES = /^(<w:r(?:\s[^>]*)?>)(<w:rPr>[\s\S]*?<\/w:rPr>)?<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t><\/w:r>$/;
const decTxt = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&');
const APOS_HIGHLIGHT = /<w:(?:u|effect|bdr|shd|fitText|vertAlign|rtl|cs|em|lang|eastAsianLayout|specVanish|oMath)\b/;

function runDe(bruto, ini) {
  const m = RUN_SIMPLES.exec(bruto);
  const rPr = m && m[2] ? m[2] : '';
  const realce = /<w:highlight\s+w:val="([^"]+)"/.exec(rPr);
  return m
    ? { ini, fim: ini + bruto.length, abre: m[1], rPr, texto: decTxt(m[3]), simples: true, realce: !!(realce && realce[1] !== 'none') }
    : { ini, fim: ini + bruto.length, texto: '\u0000', simples: false, realce: false };
}
function paragrafosComRuns(xml) {
  const out = [];
  for (const pm of xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)) {
    const runs = [];
    for (const rm of pm[0].matchAll(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g)) runs.push(runDe(rm[0], pm.index + rm.index));
    let pos = 0;
    runs.forEach(r => { r.de = pos; pos += r.texto.length; r.ate = pos; });
    out.push({ runs, texto: runs.map(r => r.texto).join('') });
  }
  return out;
}
// Ocorrências do trecho que ainda NÃO são campo (não tocam run realçado nem run complexo).
function buscarTrecho(xml, trecho) {
  const alvo = String(trecho || '');
  if (!alvo.trim()) return [];
  const achados = [];
  paragrafosComRuns(xml).forEach(p => {
    let i = p.texto.indexOf(alvo);
    while (i >= 0) {
      const fim = i + alvo.length;
      const cobertos = p.runs.filter(r => r.ate > i && r.de < fim);
      if (cobertos.length && cobertos.every(r => r.simples && !r.realce)) {
        const lim = s => s.replace(/\u0000/g, ' ');
        achados.push({ posicao: cobertos[0].ini, p, i, fim,
          antes: lim(p.texto.slice(Math.max(0, i - 45), i)), trecho: alvo, depois: lim(p.texto.slice(fim, fim + 45)) });
      }
      i = p.texto.indexOf(alvo, i + 1);
    }
  });
  return achados;
}
function comRealceAmarelo(rPr) {
  if (!rPr) return '<w:rPr><w:highlight w:val="yellow"/></w:rPr>';
  let r = rPr.replace(/<w:highlight\s+w:val="[^"]*"\s*\/>/g, '');
  const outro = APOS_HIGHLIGHT.exec(r);
  const tag = '<w:highlight w:val="yellow"/>';
  return outro ? r.slice(0, outro.index) + tag + r.slice(outro.index) : r.replace(/<\/w:rPr>$/, tag + '</w:rPr>');
}
// Devolve { xml, posicao } com a n-ésima ocorrência (0, 1, …) realçada, ou null se não existir.
function marcarTrecho(xml, trecho, ocorrencia) {
  const ach = buscarTrecho(xml, trecho)[Number(ocorrencia) || 0];
  if (!ach) return null;
  const run = (r, txt, realce) => txt === '' ? '' :
    r.abre + (realce ? comRealceAmarelo(r.rPr) : r.rPr) + '<w:t xml:space="preserve">' + esc(txt) + '</w:t></w:r>';
  const pedacos = []; let cursor = 0;
  ach.p.runs.filter(r => r.ate > ach.i && r.de < ach.fim).forEach(r => {
    const a = Math.max(ach.i, r.de) - r.de, b = Math.min(ach.fim, r.ate) - r.de;
    pedacos.push(xml.slice(cursor, r.ini), run(r, r.texto.slice(0, a), false), run(r, r.texto.slice(a, b), true), run(r, r.texto.slice(b), false));
    cursor = r.fim;
  });
  pedacos.push(xml.slice(cursor));
  return { xml: pedacos.join(''), posicao: ach.posicao };
}
module.exports.buscarTrecho = buscarTrecho;
module.exports.marcarTrecho = marcarTrecho;
