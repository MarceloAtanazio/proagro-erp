// Idioma dos relatórios do Orçamento Anual (PDF e Excel): português do Brasil (padrão) ou espanhol do México.
// Propósito: traduzir, na SAÍDA, os textos que o relatório já monta em português — sem duplicar o código de montagem.
// Entradas: window.ORC_IDIOMA ('pt' | 'es'); textos em português vindos de public/app.js e public/orcamento-extra.js.
// Saídas: window.orcIdioma = { traduz(texto), pdf(doc), excel(wb), sufixo() } (e module.exports para os testes).
// Como usar: gerarOrcamentoRelatorio (app.js) define window.ORC_IDIOMA; relatorioPDF chama orcIdioma.pdf(doc) e
//   exportOrcamentoExcel chama orcIdioma.excel(wb) antes de gravar. Para ajustar uma tradução, edite FRASES/FRAGMENTOS abaixo.
// Testes: node scripts/2026-12-22_testa_orcamento_idioma.js
// Observação: nomes de categorias/centros de custo digitados pelo usuário só são traduzidos se constarem em FRAGMENTOS; os demais saem como cadastrados.
(function () {
  'use strict';

  // Frases dinâmicas: a ordem das palavras muda de um idioma para o outro, então cada uma tem seu padrão.
  // Rodam ANTES dos fragmentos; $1.. são os trechos capturados (números e nomes, ainda em formato brasileiro).
  const FRASES = [
    [/^Gerado em (.+) às (.+) por (.+)$/, 'Generado el $1 a las $2 por $3'],
    [/^Exercício de (\d+) · gerado em (.+) às (.+) por (.+)$/, 'Ejercicio de $1 · generado el $2 a las $3 por $4'],
    [/^(\d+) mês\(es\) com despesa orçada acima da receita: (.*)\.$/, '$1 mes(es) con gasto presupuestado superior al ingreso: $2.'],
    [/^Não há receita orçada para o ano — o resultado é integralmente negativo\.$/, 'No hay ingreso presupuestado para el año: el resultado es totalmente negativo.'],
    [/^(\d+) de (\d+) categorias concentram 80% da despesa orçada \((.*)\)\.$/, '$1 de $2 categorías concentran el 80% del gasto presupuestado ($3).'],
    [/^(\d+) categoria\(s\) de despesa não têm valor nos 12 meses — confira se é sazonal ou se ficou faltando lançar\.$/, '$1 categoría(s) de gasto no tienen valor en los 12 meses: verifique si es estacional o si faltó registrarlo.'],
    [/^A despesa orçada cabe na meta, com folga de (.+) sobre o teto de (.+)\.$/, 'El gasto presupuestado cabe en la meta, con holgura de $1 sobre el techo de $2.'],
    [/^Para caber na meta de (.+), a despesa orçada precisa cair (.+) \((.+)\) ou as vendas do BP precisariam chegar a (.+) \(hoje (.+)\)\.$/, 'Para caber en la meta de $1, el gasto presupuestado necesita bajar $2 ($3) o las ventas del BP tendrían que llegar a $4 (hoy $5).'],
    [/^Despesa orçada de (.+) é (.+)% do Business Plan, acima da meta de (.+)% \(excesso de (.+) sobre o teto\)\.$/, 'El gasto presupuestado de $1 es el $2% del Business Plan, por encima de la meta de $3% (excedente de $4 sobre el techo).'],
    [/^Despesa orçada está (.+)% do Business Plan: até 10% acima da meta de (.+)%\.$/, 'El gasto presupuestado está en $1% del Business Plan: hasta 10% por encima de la meta de $2%.'],
    [/^Embora o ano feche dentro da meta do BP, a despesa acumulada passa o teto proporcional já em (.+)\.$/, 'Aunque el año cierre dentro de la meta del BP, el gasto acumulado supera el techo proporcional ya en $1.'],
    [/^Business Plan não informado para o ano: não foi possível comparar as despesas orçadas com a meta\.$/, 'Business Plan no informado para el año: no fue posible comparar los gastos presupuestados con la meta.'],
    [/^(\d+) categoria\(s\) de despesa acima do orçado até (.+?): (.*)\.$/, '$1 categoría(s) de gasto por encima de lo presupuestado hasta $2: $3.'],
    [/^(\d+) categoria\(s\) com gasto e sem orçamento no ano: (.*)\.$/, '$1 categoría(s) con gasto y sin presupuesto en el año: $2.'],
    [/^No ritmo atual \(média de (.+)\/mês\), a despesa fecharia o ano em (.+)% do orçado\.$/, 'Al ritmo actual (promedio de $1/mes), el gasto cerraría el año en $2% de lo presupuestado.'],
    [/^A despesa realizada equivale a (.+)% das vendas realizadas, acima da meta de (.+)% do BP\.$/, 'El gasto real equivale al $1% de las ventas realizadas, por encima de la meta de $2% del BP.'],
    [/^Viáticos: no ritmo atual, o ano fecharia em (.+)% do orçado\.$/, 'Viáticos: al ritmo actual, el año cerraría en $1% de lo presupuestado.'],
    [/^Maior variação em dinheiro contra o realizado de (\d+): (.+) \((.+)%\)\.$/, 'Mayor variación en dinero contra lo real de $1: $2 ($3%).'],
    [/^(\d+) categoria\(s\) de receita · (\d+) de despesa · média mensal de despesa (.+) · (\d+) mês\(es\) no vermelho$/, '$1 categoría(s) de ingreso · $2 de gasto · promedio mensual de gasto $3 · $4 mes(es) en rojo'],
    [/^(\d+) viagem\(ns\) · (.+) liberados$/, '$1 viaje(s) · $2 liberados'],
    [/^Realizado = despesas pagas no ano \(Contas a Pagar\) mais os Viáticos comprovados; o repasse à carteira Flash não conta como despesa\. Mesma base da tela Orçado × Realizado\.$/, 'Real = gastos pagados en el año (Cuentas por Pagar) más los Viáticos comprobados; la transferencia a la cartera Flash no cuenta como gasto. Misma base de la pantalla Presupuestado × Real.'],
    [/^O BP é anual: o teto de cada mês é o teto anual ÷ 12\. A barra mostra a despesa do mês; o traço preto marca o teto do mês\.$/, 'El BP es anual: el techo de cada mes es el techo anual ÷ 12. La barra muestra el gasto del mes; la marca negra señala el techo del mes.'],
    [/^O BP é anual: o teto de cada mês é o teto anual ÷ 12\. A barra mostra a despesa do mês \(vermelha quando passa de 1\/12 do teto anual\)\.$/, 'El BP es anual: el techo de cada mes es el techo anual ÷ 12. La barra muestra el gasto del mes (roja cuando supera 1/12 del techo anual).'],
    [/^Nenhum ponto de atenção identificado no orçamento deste exercício\.$/, 'Ningún punto de atención identificado en el presupuesto de este ejercicio.'],
    [/^O exercício ainda não começou: não há realizado\.$/, 'El ejercicio aún no comienza: no hay real.'],
    [/^Documento de uso interno — gerado automaticamente pelo ERP Financeiro\.$/, 'Documento de uso interno — generado automáticamente por el ERP Financiero.']
  ];

  // Fragmentos (chave em minúsculas, sempre como palavra inteira). Casos: "Receita" → "Ingreso", "RECEITA" → "INGRESO".
  // Plurais e femininos são listados à parte porque a concordância muda (despesa é feminino; gasto, masculino).
  const FRAGMENTOS = {
    // --- meses (também abreviados) ---
    'janeiro': 'enero', 'fevereiro': 'febrero', 'março': 'marzo', 'abril': 'abril', 'maio': 'mayo', 'junho': 'junio', 'julho': 'julio',
    'agosto': 'agosto', 'setembro': 'septiembre', 'outubro': 'octubre', 'novembro': 'noviembre', 'dezembro': 'diciembre',
    'jan': 'ene', 'fev': 'feb', 'mai': 'may', 'set': 'sep', 'out': 'oct', 'dez': 'dic',
    // --- orçamento ---
    'orçamento anual': 'presupuesto anual', 'orçamento': 'presupuesto', 'orçamentos': 'presupuestos',
    'receitas orçadas': 'ingresos presupuestados', 'receita orçada': 'ingreso presupuestado',
    'despesas orçadas': 'gastos presupuestados', 'despesa orçada': 'gasto presupuestado',
    'resultado orçado': 'resultado presupuestado', 'margem orçada': 'margen presupuestado',
    'orçado': 'presupuestado', 'orçados': 'presupuestados', 'orçada': 'presupuestada', 'orçadas': 'presupuestadas',
    'do orçado': 'de lo presupuestado', 'acima do orçado': 'por encima de lo presupuestado',
    'abaixo do orçado': 'por debajo de lo presupuestado', 'dentro do orçado': 'dentro de lo presupuestado',
    'sem orçamento': 'sin presupuesto', 'sem detalhamento': 'sin detalle', 'detalhamento': 'detalle',
    'previsto × realizado': 'Previsto × real', 'previsto x realizado': 'Previsto x real', 'previsto': 'previsto',
    'realizado': 'real', 'realizados': 'reales', 'realizada': 'real', 'realizadas': 'reales',
    'exercício de': 'ejercicio de', 'exercício': 'ejercicio',
    // --- receita / despesa / resultado ---
    'receitas': 'ingresos', 'receita': 'ingreso', 'despesas': 'gastos', 'despesa': 'gasto',
    'reembolso de despesas': 'reembolso de gastos', 'categoria de despesa': 'categoría de gasto',
    'resultado mês a mês': 'resultado mes a mes', 'mês a mês': 'mes a mes', 'mês': 'mes', 'mês(es)': 'mes(es)',
    'margem': 'margen', 'acumulada': 'acumulado', 'média mensal': 'promedio mensual', 'média': 'promedio',
    'ano anterior': 'año anterior', 'do ano': 'del año', 'no ano': 'en el año', 'ano': 'año', 'anual': 'anual',
    'categoria(s)': 'categoría(s)', 'categorias': 'categorías', 'categoria': 'categoría',
    'total no ano': 'total del año', '% do total': '% del total', 'meses com valor': 'meses con valor', 'maior mês': 'mayor mes',
    'meses com resultado negativo': 'meses con resultado negativo', 'resultado mensal': 'resultado mensual',
    'grade mensal': 'cuadrícula mensual', 'valores em r$': 'valores en R$',
    'análise completa': 'análisis completo', 'análise detalhada': 'análisis detallado', 'análise-chave': 'análisis clave', 'análise': 'análisis',
    'resumo': 'resumen', 'observações da análise': 'observaciones del análisis', 'observações': 'observaciones',
    'ponto de atenção': 'punto de atención', 'nenhum ponto de atenção.': 'Ningún punto de atención.',
    'atenção (±10%)': 'atención (±10%)', 'atenção': 'atención', 'aviso': 'aviso', 'situação': 'situación',
    'dentro da meta': 'dentro de la meta', 'até 10% acima da meta': 'hasta 10% por encima de la meta',
    'acima da meta': 'por encima de la meta', 'abaixo da meta': 'por debajo de la meta', 'meta (% do bp)': 'meta (% del BP)',
    'meta proporcional': 'meta proporcional', 'meta de despesas (% do bp)': 'meta de gastos (% del BP)',
    // --- Business Plan ---
    'vendas previstas no bp': 'ventas previstas en el BP', 'vendas previstas': 'ventas previstas',
    'base de cálculo da meta': 'base de cálculo de la meta', 'o máximo que o bp comporta': 'el máximo que admite el BP',
    'teto de despesas (bp × meta)': 'techo de gastos (BP × meta)', 'teto de despesas do bp': 'techo de gastos del BP',
    'teto de despesas': 'techo de gastos', 'teto acumulado': 'techo acumulado', 'teto do bp': 'techo del BP',
    'teto do mês': 'techo del mes', 'teto': 'techo', 'folga em relação ao teto': 'holgura respecto al techo',
    'excesso em relação ao teto': 'excedente respecto al techo', 'folga sobre o teto': 'holgura sobre el techo',
    'excesso sobre o teto': 'excedente sobre el techo', 'sobre o teto': 'sobre el techo', 'do teto': 'del techo',
    'folga / excesso': 'holgura / excedente', 'folga': 'holgura', 'excesso': 'excedente',
    'acima do que cabe no teto': 'por encima de lo que cabe en el techo',
    'despesa orçada em % do business plan': 'gasto presupuestado en % del Business Plan',
    'despesa orçada sobre o bp': 'gasto presupuestado sobre el BP', 'despesa orçada no ano': 'gasto presupuestado en el año',
    'orçado sobre o business plan': 'presupuestado sobre el Business Plan', 'orçado sobre o teto de despesas do bp': 'presupuestado sobre el techo de gastos del BP',
    'peso na despesa orçada total': 'peso en el gasto presupuestado total', 'peso na despesa': 'peso en el gasto', 'peso (barra)': 'peso (barra)',
    'orçado no ano': 'presupuestado en el año', '% do teto': '% del techo', 'reduzir p/ caber': 'reducir para caber',
    'vendas necessárias p/ caber': 'ventas necesarias para caber',
    'vendas necessárias para a despesa caber na meta': 'ventas necesarias para que el gasto quepa en la meta',
    'vendas realizadas': 'ventas realizadas', 'vendas': 'ventas', 'sobre vendas realizadas': 'sobre ventas realizadas',
    'quanto a despesa orçada excede o teto (%)': 'cuánto excede el gasto presupuestado al techo (%)',
    'e se a meta fosse outra? sensibilidade da meta de despesas': '¿Y si la meta fuera otra? Sensibilidad de la meta de gastos',
    'onde a despesa pesa sobre o bp — por categoria': 'Dónde pesa el gasto sobre el BP — por categoría',
    'mês a mês: despesa orçada × teto do bp (teto anual ÷ 12)': 'Mes a mes: gasto presupuestado × techo del BP (techo anual ÷ 12)',
    'mês a mês: despesa orçada × teto do bp': 'Mes a mes: gasto presupuestado × techo del BP',
    'mês × teto do mês': 'mes × techo del mes', 'mês × teto': 'mes × techo',
    'despesas orçadas × business plan': 'gastos presupuestados × Business Plan',
    'indicadores de viáticos': 'indicadores de Viáticos', 'indicadores': 'indicadores',
    'maiores pesos': 'mayores pesos', '(atual)': '(actual)', 'do bp': 'del BP', 'no bp': 'en el BP', 'ao bp': 'al BP',
    // --- previsto × realizado ---
    'despesa orçada até o mês': 'gasto presupuestado hasta el mes', 'despesa realizada até o mês': 'gasto real hasta el mes',
    'despesa realizada sobre vendas realizadas': 'gasto real sobre ventas realizadas',
    'despesa realizada': 'gasto real', 'diferença (realizado - orçado)': 'diferencia (real - presupuestado)',
    'diferença (realizado − orçado)': 'diferencia (real − presupuestado)', 'diferença': 'diferencia',
    'orçado até': 'presupuestado hasta', 'realizado até': 'real hasta', 'jan a': 'ene a',
    'execução do orçado até o mês': 'ejecución de lo presupuestado hasta el mes', 'uso do orçamento do ano': 'uso del presupuesto del año',
    'média mensal realizada': 'promedio mensual real', 'projeção de fechamento (média x 12)': 'proyección de cierre (promedio x 12)',
    'projeção de fechamento (média × 12)': 'proyección de cierre (promedio × 12)',
    'projeção de fechamento (média mensal × 12)': 'proyección de cierre (promedio mensual × 12)',
    'projeção x orçado do ano': 'proyección x presupuestado del año', 'projeção × orçado do ano': 'proyección × presupuestado del año',
    'projeção × teto do bp': 'proyección × techo del BP', 'projeção − teto do bp': 'proyección − techo del BP',
    'projeção': 'proyección', 'fechamento': 'cierre', '% exec.': '% ejec.', '% do ano usado': '% del año usado', '% do ano': '% del año',
    'variação': 'variación', 'orçado acumulado': 'presupuestado acumulado', 'realizado acumulado': 'real acumulado',
    'sem permissão para ler o realizado.': 'Sin permiso para leer lo real.', 'orçado sem detalhamento': 'presupuestado sin detalle',
    // --- viáticos ---
    'orçado de viáticos no ano': 'presupuestado de Viáticos en el año', 'orçado de viáticos por categoria e mês': 'presupuestado de Viáticos por categoría y mes',
    'realizado de viáticos por categoria e mês': 'real de Viáticos por categoría y mes', 'orçado de viáticos': 'presupuestado de Viáticos',
    'viáticos por categoria de despesa': 'Viáticos por categoría de gasto', 'viáticos mês a mês': 'Viáticos mes a mes',
    'viáticos — análise detalhada': 'Viáticos — análisis detallado',
    'orçado: participação de cada categoria no total do mês (% sobre o mês)': 'presupuestado: participación de cada categoría en el total del mes (% sobre el mes)',
    'participação de cada categoria no total do mês (% sobre o mês)': 'participación de cada categoría en el total del mes (% sobre el mes)',
    'participação': 'participación', 'por categoria e mês': 'por categoría y mes', 'por categoria': 'por categoría',
    'comprovado nas viagens': 'comprobado en los viajes', 'comprovado': 'comprobado', 'comprovação': 'comprobación',
    'aguardando comprovação (viagens)': 'esperando comprobación (viajes)', 'aguardando comprovação': 'esperando comprobación',
    'valor liberado aguardando comprovação': 'valor liberado esperando comprobación',
    'reembolsos pagos (contas a pagar)': 'reembolsos pagados (Cuentas por Pagar)', 'reembolsos pagos em contas a pagar': 'reembolsos pagados en Cuentas por Pagar',
    'contas a pagar': 'cuentas por pagar', 'contas a receber': 'cuentas por cobrar', 'viagem(ns)': 'viaje(s)', 'viagens': 'viajes',
    'liberados': 'liberados', 'sazonalidade da despesa orçada': 'estacionalidad del gasto presupuestado', 'sazonalidade': 'estacionalidad',
    'desvio da média mensal': 'desviación del promedio mensual', 'desvio': 'desviación',
    'despesas por categoria': 'gastos por categoría', 'receitas por categoria': 'ingresos por categoría', 'despesas mês a mês': 'gastos mes a mes',
    'despesas x bp': 'gastos x BP', 'meses negativos': 'meses negativos', 'no vermelho': 'en rojo', 'de receita': 'de ingreso', 'de despesa': 'de gasto',
    // --- rodapé / cabeçalho ---
    'erp financeiro': 'ERP Financiero', 'documento de uso interno': 'documento de uso interno',
    // --- categorias de Viáticos (DESP_CAT_LABEL) ---
    'alimentação': 'alimentación', 'aluguel de carro': 'renta de auto', 'caução (locadora)': 'depósito en garantía (arrendadora)',
    'combustível': 'combustible', 'estacionamento': 'estacionamiento', 'hospedagem': 'hospedaje', 'outro': 'otro',
    'passagem de avião': 'boleto de avión', 'passagem de ônibus': 'boleto de autobús', 'pedágio': 'casetas', 'táxis / uber': 'taxis / Uber',
    'veículo próprio': 'vehículo propio',
    // --- categorias comuns do orçamento ---
    'folha de pagamento': 'nómina', 'rh / benefícios': 'RR. HH. / Beneficios', 'tecnologia': 'tecnología', 'bonificação': 'bonificación',
    'assinaturas digitais': 'firmas digitales', 'confraternização anual': 'convivio anual', 'controle de jornada': 'control de jornada',
    'equipamentos de campo': 'equipos de campo', 'auxílio home-office': 'apoyo home office', 'auxilio home-office': 'apoyo home office',
  };

  const L = '\\p{L}\\p{N}';
  const chaves = Object.keys(FRAGMENTOS).sort((a, b) => b.length - a.length);
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const RE_FRAG = new RegExp('(?<![' + L + '])(?:' + chaves.map(esc).join('|') + ')(?![' + L + '])', 'giu');
  const mapa = {}; chaves.forEach(k => { mapa[k] = FRAGMENTOS[k]; });

  function casar(orig, es) {
    // Preserva a caixa: TUDO MAIÚSCULO, Primeira Maiúscula ou minúscula.
    const letras = orig.replace(/[^\p{L}]/gu, '');
    if (letras.length > 1 && letras === letras.toUpperCase()) return es.toUpperCase();
    const palavras = orig.split(/\s+/).filter(w => /\p{L}/u.test(w));
    // "Orçamento Anual" (todas as palavras com inicial maiúscula) → "Presupuesto Anual"; conectores ficam minúsculos.
    if (palavras.length > 1 && palavras.every(w => /^\p{Lu}/u.test(w)))
      return es.split(' ').map((w, i) => (i > 0 && /^(de|del|la|el|en|y|por|a|al|los|las|con|para)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
    if (/^\p{Lu}/u.test(orig)) return es.charAt(0).toUpperCase() + es.slice(1);
    return es;
  }

  // Formato numérico: 1.234.567,89 (pt-BR) → 1,234,567.89 (es-MX). Só mexe em números que "parecem" brasileiros.
  const RE_NUM = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+,\d+)(?![\d])/g;
  const trocaNum = s => s.replace(RE_NUM, m => m.replace(/[.,]/g, c => (c === '.' ? ',' : '.')));

  const feitos = new Set(); // saídas já traduzidas: tratar de novo não pode desfazer a troca de separadores
  function traduz(txt) {
    if (typeof txt !== 'string' || !txt || window.ORC_IDIOMA !== 'es') return txt;
    if (feitos.has(txt)) return txt;
    // marcador de lista ("•  ") não faz parte da frase: sai antes de casar o padrão e volta depois
    const marca = (txt.match(/^[•·\-–\s]+/) || [''])[0];
    let s = txt.slice(marca.length);
    for (const [re, rep] of FRASES) { if (re.test(s)) { s = s.replace(re, rep); break; } }
    s = s.replace(RE_FRAG, m => { const es = mapa[m.toLowerCase()]; return es === undefined ? m : casar(m, es); });
    s = marca + trocaNum(s);
    feitos.add(s);
    return s;
  }
  const traduzLista = v => Array.isArray(v) ? v.map(x => (typeof x === 'string' ? traduz(x) : x)) : traduz(v);

  // PDF: troca os textos nos pontos de saída e de medição do jsPDF, para a quebra de linha usar o texto já traduzido.
  function pdf(doc) {
    if (window.ORC_IDIOMA !== 'es' || doc.__orcIdioma) return doc;
    doc.__orcIdioma = true;
    ['text', 'getTextWidth'].forEach(nome => {
      const orig = doc[nome].bind(doc);
      doc[nome] = function (t, ...resto) { return orig(traduzLista(t), ...resto); };
    });
    const split = doc.splitTextToSize.bind(doc);
    doc.splitTextToSize = function (t, ...resto) {
      const linhas = split(traduzLista(t), ...resto);
      linhas.forEach(l => feitos.add(l));
      return linhas;
    };
    if (typeof doc.autoTable === 'function') {
      const tab = doc.autoTable.bind(doc);
      const cel = c => (typeof c === 'string' ? traduz(c) : (c && typeof c === 'object' && typeof c.content === 'string') ? Object.assign({}, c, { content: traduz(c.content) }) : c);
      const linhas = bloco => Array.isArray(bloco) ? bloco.map(l => Array.isArray(l) ? l.map(cel) : l) : bloco;
      doc.autoTable = function (opc) {
        if (opc && typeof opc === 'object') opc = Object.assign({}, opc, { head: linhas(opc.head), body: linhas(opc.body), foot: linhas(opc.foot) });
        return tab(opc);
      };
    }
    return doc;
  }

  // Excel: percorre as abas depois de montadas (texto, texto formatado, nome da aba) e traduz o que for texto.
  function excel(wb) {
    if (window.ORC_IDIOMA !== 'es') return wb;
    const usados = new Set();
    wb.eachSheet(ws => {
      ws.eachRow({ includeEmpty: false }, row => row.eachCell({ includeEmpty: false }, cell => {
        const v = cell.value;
        if (typeof v === 'string') cell.value = traduz(v);
        else if (v && typeof v === 'object' && Array.isArray(v.richText)) cell.value = { richText: v.richText.map(p => Object.assign({}, p, { text: traduz(p.text) })) };
      }));
      let nome = traduz(ws.name).replace(/[\\/?*[\]:]/g, '-').slice(0, 31) || ws.name;
      while (usados.has(nome.toLowerCase())) nome = nome.slice(0, 28) + '_' + (usados.size % 10);
      usados.add(nome.toLowerCase());
      ws.name = nome;
    });
    return wb;
  }

  const api = { traduz, pdf, excel, sufixo: () => (window.ORC_IDIOMA === 'es' ? '_es' : ''), FRASES, FRAGMENTOS };
  if (typeof window !== 'undefined') window.orcIdioma = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
