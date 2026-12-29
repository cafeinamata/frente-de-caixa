// Ponte da tela 2 com o Frente de Caixa do Bling. Nomes dos campos em ../bling-por-dentro.md (raio-X de 28/12/2026).
// Os campos foram VISTOS; o comportamento deles é NÃO CONFERIDO: nada aqui rodou no Bling de verdade.
// Por isso cada passo confere o resultado na tela do Bling e, se não bater, para com aviso. Nunca segue no escuro.
(function () {
  'use strict';
  const TELA_NORMAL = ' Clique em "Tela normal do Bling" e confira por lá.';
  const LIMITE = AE.limitesTela2 = { busca: 9000, passo: 10000, conta: 4000, atraso: 3000, total: 33000 }; // total: a tela 3 desiste em 35 s
  const $id = (id) => document.getElementById(id);
  // eslint-disable-next-line no-undef
  const st = () => { try { return typeof store !== 'undefined' ? store : window.store; } catch (e) { return undefined; } };
  const itens = () => { const s = st(); return s && s.state && Array.isArray(s.state.items) ? s.state.items : null; };
  const pedido = () => { const s = st(), o = s && s.state && s.state.orderData; return String((o && o.numeroPedido) || ''); };

  // "21,90" | "1.234,56" | "21.9" | 21.9 -> número; o que não for número -> NaN
  function num(v) {
    if (typeof v === 'number') return v;
    let s = String(v == null ? '' : v).replace(/[R$\s%]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  }
  const campo = (id) => { const c = $id(id); return c ? num(c.value) : NaN; };
  const zero = (id) => { const c = $id(id); return !!c && (!c.value.trim() || num(c.value) === 0); };
  const vale = (id, centavos) => Math.abs(campo(id) * 100 - centavos) < 0.001;
  const br = (n) => n.toFixed(2).replace('.', ',');
  // Acabou o tempo do lançamento inteiro: para entre um passo e outro. Clicar de novo continua daqui.
  let prazo = Infinity;
  const semTempo = () => new Error('O Bling está demorando. ' + (feito && feito.n ? 'Já entraram ' + feito.n + ' produto(s). ' : '') + 'Clique de novo para continuar de onde parou, sem repetir produto.');
  async function ate(teste, ms) {
    for (const fim = Date.now() + ms; ;) {
      if (teste()) return true;
      if (Date.now() > prazo) throw semTempo();
      if (Date.now() > fim) return false;
      await new Promise((ok) => setTimeout(ok, 60));
    }
  }
  function escrever(id, texto) { const $c = window.jQuery($id(id)); $c.val(texto).trigger('input').trigger('change').trigger('blur'); }
  // janela aberta pelo Bling (lote, variação, aviso) costuma ser o motivo de um passo não terminar
  const janela = () => ([...document.querySelectorAll('.ui-dialog')].some((d) => d.getClientRects().length) ? ' O Bling abriu uma janela com um aviso.' : '');

  function autocompletar() {
    const $ = window.jQuery, c = $ && $id('busca_produto') && $('#busca_produto');
    const i = c && (c.data('ui-autocomplete') || c.data('autocomplete'));
    if (!i || typeof i.options.source !== 'function' || typeof i.options.select !== 'function') throw new Error('Não encontrei a busca de produtos do Bling.');
    return i;
  }

  // ---------- busca: a mesma função que o campo de produto do Bling usa ----------
  const crus = new Map(); // idProduto -> resultado original, que o Bling precisa receber de volta na escolha
  const primeiro = (o, nomes) => { const n = nomes.find((k) => o[k] !== undefined && o[k] !== null && o[k] !== ''); return n === undefined ? undefined : o[n]; };
  const idDe = (r) => primeiro(r, ['idProduto', 'id']);
  // não diz "não existe": o aviso pode ser outra coisa, como pedir um nome mais completo
  function soAviso(texto, r) {
    const dito = r ? String(r.label).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    const e = new Error('O Bling não listou produtos para "' + texto + '".' + (dito ? ' Aviso dele: "' + dito + '".' : '') + ' Tente um nome mais completo ou o código.');
    e.soAviso = true;
    return e;
  }
  // NÃO CONFERIDO: nomes das chaves de cada resultado. Sem id, nome ou preço, a busca falha em vez de mostrar errado.
  function traduzir(r) {
    const id = idDe(r), nome = primeiro(r, ['nome', 'descricao', 'value']), bruto = primeiro(r, ['preco', 'valor', 'precoVenda']);
    // "1.500" em texto pode ser 1,50 ou 1500: não adivinha, recusa
    const preco = typeof bruto === 'string' && /^\D*\d{1,3}(\.\d{3})+$/.test(bruto.trim()) ? NaN : num(bruto);
    if (id === undefined || !nome) return null;
    // preço ausente, ilegível ou com 3 casas: aparece como "sem preço" e a tela não deixa vender
    const semPreco = Number.isNaN(preco) || Math.abs(preco * 100 - Math.round(preco * 100)) > 0.001;
    const estoque = num(primeiro(r, ['estoque', 'estoqueAtual', 'saldo']));
    return { idProduto: id, codigo: String(primeiro(r, ['codigo', 'sku']) || ''), nome: String(nome), unidade: String(primeiro(r, ['unidade', 'un']) || ''), preco: semPreco ? 0 : Math.round(Number((preco * 100).toPrecision(12))), estoque: Number.isNaN(estoque) ? null : estoque, gtin: String(primeiro(r, ['gtin', 'ean']) || '') };
  }
  async function buscarProdutos(texto) {
    const i = autocompletar();
    let t;
    const lista = await Promise.race([
      new Promise((ok) => { i.options.source.call(i, { term: texto }, ok); }),
      new Promise((_, falha) => { const resta = prazo - Date.now(); t = setTimeout(() => falha(resta < LIMITE.busca ? semTempo() : new Error('O Bling não respondeu. Veja se ele pediu login.')), Math.max(0, Math.min(LIMITE.busca, resta))); }),
    ]).finally(() => clearTimeout(t));
    if (!Array.isArray(lista)) return [];
    // o Bling mistura avisos na lista: { response, class, label }, sem id (visto em 28/12/2026). Aviso nunca vira produto
    const produtos = lista.filter((r) => r && ![undefined, null, '', 0, '0'].includes(idDe(r)));
    if (lista.length && !produtos.length) throw soAviso(texto, lista.find((r) => r && r.label));
    const lidos = produtos.map((r) => { const p = traduzir(r); if (p) crus.set(String(p.idProduto), r); return p; }).filter(Boolean);
    if (produtos.length && !lidos.length) throw new Error('Achei produtos, mas não consegui ler o nome deles no Bling.' + TELA_NORMAL); // um produto ruim não derruba os outros
    return lidos;
  }
  async function original(item) {
    const id = String(item.idProduto);
    // depois de recarregar a página a memória some: procura de novo pelo código ou pelo nome
    for (const t of [item.codigo, item.nome]) { if (crus.has(id)) break; if (t) await buscarProdutos(t).catch((e) => { if (!e.soAviso) throw e; }); }
    if (!crus.has(id)) throw new Error('Não achei ' + item.nome + ' no Bling. Volte aos produtos, tire e coloque de novo.');
    return crus.get(id);
  }

  // ---------- lançamento ----------
  // Lembra o que ESTA venda já lançou, para uma nova tentativa continuar de onde parou sem duplicar.
  let feito = null; // { retrato, n, pedido, pendente: clicou em Inserir e ainda não viu o produto entrar }
  const retrato = (v) => JSON.stringify([v.id, v.itens.map((i) => [i.idProduto, i.qtd, i.preco])]);

  async function lancarUm(item) {
    const i = autocompletar(), cru = await original(item), id = String(item.idProduto);
    if (!zero('id_linha_produto')) throw new Error('O Bling está com um produto aberto para edição.' + TELA_NORMAL);
    i.options.select.call(i.element[0], window.jQuery.Event('autocompleteselect'), { item: cru });
    const certo = () => $id('id_produto').value === id;
    if (!await ate(() => certo() && campo('valor_unitario') > 0, LIMITE.passo)) throw new Error('O Bling não abriu o produto ' + item.nome + '.' + janela() + TELA_NORMAL);
    if (!vale('valor_unitario', item.preco)) throw new Error('O preço de ' + item.nome + ' no Bling é R$ ' + $id('valor_unitario').value + ', mas aqui é ' + AE.reais(item.preco) + '. Volte aos produtos, tire e coloque de novo.');
    if (!zero('desconto_item')) throw new Error('O Bling colocou um desconto em ' + item.nome + ' sozinho.' + TELA_NORMAL);
    escrever('qtde', br(item.qtd));
    // conferidos juntos, no mesmo instante do clique
    const pronto = () => certo() && campo('qtde') === item.qtd && vale('valor_unitario', item.preco) && vale('preco_total', AE.linha(item));
    if (!await ate(pronto, LIMITE.conta)) throw new Error('A conta de ' + item.nome + ' no Bling não bateu com a daqui.' + TELA_NORMAL);
    if (Date.now() > prazo) throw semTempo();
    if (itens().length !== feito.n) throw new Error('A lista do Bling mudou durante o envio.' + TELA_NORMAL);
    feito.pendente = true;
    $id('inserir_produto').click();
    if (!await ate(() => itens().length > feito.n, LIMITE.passo)) throw new Error('O Bling não incluiu ' + item.nome + '.' + janela() + TELA_NORMAL);
  }
  const soma = (v, n) => v.itens.slice(0, n).reduce((s, i) => s + AE.linha(i), 0);

  async function aplicarDesconto(venda) {
    const { desconto, total } = AE.totais(venda), certo = () => vale('total_venda', total);
    if (!desconto && zero('valor_desconto')) { if (await ate(certo, LIMITE.conta)) return; throw new Error('O total no Bling não bateu com o daqui.' + TELA_NORMAL); }
    // sempre em R$, já calculado aqui, para o arredondamento ser um só. NÃO CONFERIDO: como o botão % / R$ guarda o tipo
    for (let volta = 0; volta < 2; volta++) {
      escrever('valor_desconto', br(desconto / 100));
      if (await ate(() => certo() && (vale('valor_desconto', desconto) || (!desconto && zero('valor_desconto'))), LIMITE.conta)) return;
      if (!volta) $id('desconto_venda_button').click(); // estava em %: troca e tenta uma vez
    }
    escrever('valor_desconto', '0,00');
    throw new Error('O Bling não aceitou o desconto de ' + AE.reais(desconto) + '. Ele pode ter um limite próprio para o vendedor, que a senha do gerente daqui não muda.' + TELA_NORMAL);
  }

  // um lançamento por vez: se a tela desistir de esperar e a pessoa clicar de novo, o segundo não corre junto com o primeiro
  let rodando = false;
  async function lancarItens(venda) {
    if (rodando) throw new Error('O Bling ainda está recebendo os produtos. Espere alguns segundos e clique de novo.');
    rodando = true; prazo = Date.now() + LIMITE.total;
    try { await lancarTudo(venda); } finally { rodando = false; prazo = Infinity; }
  }
  async function lancarTudo(venda) {
    const faltam = ['id_produto', 'id_linha_produto', 'qtde', 'valor_unitario', 'desconto_item', 'preco_total', 'inserir_produto', 'sub_total', 'valor_desconto', 'desconto_venda_button', 'total_venda'].filter((c) => !$id(c));
    if (faltam.length || !itens()) throw new Error('A tela do Bling mudou ou não carregou. Aperte F5. Se continuar, use a "Tela normal do Bling".');
    const leitor = $id('leitor_codigo_barras'); // ligado, o Bling pode incluir o produto sozinho com quantidade 1
    if (leitor && leitor.checked) throw new Error('O "Leitor de código de barras" do Bling está ligado. Abra a "Tela normal do Bling", desligue e tente de novo.');

    const foto = retrato(venda);
    // o último Inserir pode estar chegando atrasado: espera antes de decidir que não entrou
    if (feito && feito.pendente) { await ate(() => itens().length > feito.n, LIMITE.atraso); feito.pendente = false; }
    const ja = itens().length;
    if (!ja) feito = { retrato: foto, n: 0, pedido: '' };
    else {
      // só continua uma lista que esta mesma venda começou; um item a mais é o que entrou depois do tempo limite
      const nosso = feito && feito.retrato === foto && (!feito.pedido || feito.pedido === pedido()) && (ja === feito.n || ja === feito.n + 1) && ja <= venda.itens.length;
      if (!nosso) throw new Error('Já há produtos nesta venda do Bling, e eles podem não ser os mesmos daqui.' + TELA_NORMAL);
      feito.n = ja;
    }
    const somaCerta = () => ate(() => vale('sub_total', soma(venda, feito.n)), LIMITE.conta);
    if (feito.n && !await somaCerta()) throw new Error('Os produtos que já estão no Bling não batem com os daqui.' + TELA_NORMAL);
    while (feito.n < venda.itens.length) {
      await lancarUm(venda.itens[feito.n]);
      feito.n++; feito.pendente = false; feito.pedido = pedido();
      if (itens().length !== feito.n || !await somaCerta()) throw new Error('A soma dos produtos no Bling não bateu com a daqui.' + TELA_NORMAL);
    }
    await aplicarDesconto(venda);
  }

  // chamada logo antes de salvar
  async function conferirItens(venda) {
    const l = itens();
    if (!l || l.length !== venda.itens.length || !vale('sub_total', soma(venda, venda.itens.length)) || !vale('total_venda', AE.totais(venda).total)) throw new Error('Os produtos ou o total mudaram no Bling durante o envio.' + TELA_NORMAL);
  }

  AE.ponte({ buscarProdutos, lancarItens, conferirItens });
})();
