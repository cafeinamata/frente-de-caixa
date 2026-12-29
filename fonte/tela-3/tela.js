// Tela 3 do Frente de Caixa: forma de pagamento obrigatória, conferência e envio para o caixa.
// Grava só venda.pagamento = { parcelas: [{ forma: { id, nome }, valor, dias, vezes }], recebidoDinheiro, prazoConfirmado }
(function () {
  'use strict';
  const { el, reais, centavos, linha, totais } = AE;
  const MAX_VEZES = 12;

  function tipoForma(nome) {
    const n = String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/dinheiro|especie/.test(n)) return 'dinheiro';
    if (/\bpix\b/.test(n)) return 'pix';
    if (/boleto|a prazo|faturad|duplicata|crediario|credito (da )?loja/.test(n)) return 'prazo';
    if (/debito/.test(n)) return 'debito';
    if (/credito/.test(n)) return 'credito';
    return 'outro';
  }
  const DICA = { dinheiro: 'O caixa recebe e dá o troco', pix: 'O caixa confere se caiu na conta', debito: 'O caixa passa na maquininha', credito: 'À vista ou parcelado', prazo: 'Só a partir da 3ª compra' };
  const PESO = ['dinheiro', 'pix', 'debito', 'credito', 'prazo', 'outro'];
  const tipo = (p) => tipoForma(p.forma.nome);
  const paraCampo = (c) => (Number.isInteger(c) ? (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
  const lerValor = (t) => (t.trim() ? centavos(t) : null);
  const emDinheiro = (pg) => pg.parcelas.filter((p) => tipo(p) === 'dinheiro').reduce((s, p) => s + (p.valor || 0), 0);

  function novaParcela(forma, valor) {
    const t = tipoForma(forma.nome);
    return { forma: { id: forma.id, nome: forma.nome }, valor, dias: t === 'prazo' ? null : 0, vezes: 1 };
  }
  // a última parcela é sempre "o que falta"
  function fecharConta(venda) {
    const l = venda.pagamento.parcelas; if (!l.length) return;
    l[l.length - 1].valor = totais(venda).total - l.slice(0, -1).reduce((s, p) => s + (Number.isInteger(p.valor) ? p.valor : 0), 0);
  }

  function validar(venda) {
    const p = [], falta = (msg, foco, ajuda) => p.push({ msg, foco, ajuda });
    const total = totais(venda).total, pg = venda.pagamento, l = (pg && pg.parcelas) || [];
    if (!(total > 0)) falta('O total da venda está zerado. Volte e confira os produtos e o desconto.');
    if (!l.length) { falta('Escolha a forma de pagamento.', '.t3-formas button', 'pagamento'); return p; }
    const certo = (x) => Number.isInteger(x.valor) && x.valor > 0;
    const ruim = l.slice(0, -1).findIndex((x) => !certo(x));
    if (ruim >= 0) falta('Coloque o valor de ' + l[ruim].forma.nome + '. Exemplo: 50,00.', '#t3-valor-' + ruim, 'duas-formas');
    else if (!certo(l[l.length - 1])) falta(l.length > 1 ? 'Os valores já fecham ou passam do total. Diminua a primeira parte ou tire uma forma.' : 'O valor do pagamento não está certo.', '#t3-valor-0', 'duas-formas');
    else {
      const soma = l.reduce((s, x) => s + x.valor, 0);
      if (soma !== total) falta('A soma dos pagamentos (' + reais(soma) + ') não dá o total (' + reais(total) + ').', '#t3-valor-0', 'duas-formas');
    }
    l.forEach((x, i) => {
      if (tipo(x) === 'credito' && !(Number.isInteger(x.vezes) && x.vezes >= 1 && x.vezes <= MAX_VEZES)) falta('Escolha em quantas vezes vai no crédito.', '#t3-vezes-' + i, 'pagamento');
      if (tipo(x) === 'prazo' && !(Number.isInteger(x.dias) && x.dias >= 1 && x.dias <= 365)) falta('Coloque em quantos dias vence: ' + x.forma.nome + '.', '#t3-dias-' + i, 'a-prazo');
    });
    if (l.some((x) => tipo(x) === 'prazo')) {
      if (!venda.cliente || venda.cliente.tipo !== 'cadastrado' || !venda.cliente.id) falta('Para vender a prazo, o cliente precisa ter cadastro. Volte para a primeira tela e escolha o cliente.', null, 'a-prazo');
      else if (!pg.prazoConfirmado) falta('Confirme que o cliente já fez pelo menos 2 compras.', '#t3-prazo', 'a-prazo');
    }
    const r = pg.recebidoDinheiro, d = emDinheiro(pg);
    if (d && r !== null && r !== undefined) {
      if (!Number.isInteger(r)) falta('O valor em dinheiro não está certo. Exemplo: 50,00. Se não souber, deixe vazio.', '#t3-recebido', 'pagamento');
      else if (r < d) falta('O cliente vai dar menos do que ' + reais(d) + ' em dinheiro. Confira.', '#t3-recebido', 'pagamento');
    }
    return p;
  }

  // ---------- desenho ----------
  let formas = null, vez = 0; // vez: descarta a resposta de uma tela que já foi fechada
  function montar(raiz, venda, bling, app) {
    const minha = ++vez;
    let dividindo = false, erroLista = '';
    if (!venda.pagamento) venda.pagamento = { parcelas: [], recebidoDinheiro: null, prazoConfirmado: false };
    const pg = venda.pagamento;
    const pagar = el('div', { class: 't3-pagar' });
    raiz.append(el('div', { class: 't3 ae-duas' }, el('div', { class: 'ae-esq' }, blocoTotais(venda), pagar), tabela(venda)));

    const mudou = () => { app.avisar(''); app.mudou(); };
    function focar(sel) { const e = pagar.querySelector(sel); if (e) { e.focus(); if (e.select) e.select(); } }

    function escolher(f) {
      const l = pg.parcelas, ja = l.some((x) => String(x.forma.id) === String(f.id));
      if (dividindo) {
        if (ja) return;
        l[l.length - 1].valor = null;
        l.push(novaParcela(f, 0));
        dividindo = false; fecharConta(venda); mudou(); desenhar(); focar('#t3-valor-' + (l.length - 2));
        return;
      }
      if (ja) return; // Enter do leitor em cima do botão não apaga nada
      pg.parcelas = [novaParcela(f, totais(venda).total)];
      pg.recebidoDinheiro = null; pg.prazoConfirmado = false;
      mudou(); desenhar(); focar(tipoForma(f.nome) === 'prazo' ? '#t3-dias-0' : '.t3-formas [aria-pressed="true"]');
    }
    function tirar(i) {
      pg.parcelas.splice(i, 1); dividindo = false; fecharConta(venda);
      if (!emDinheiro(pg)) pg.recebidoDinheiro = null;
      if (!pg.parcelas.some((x) => tipo(x) === 'prazo')) pg.prazoConfirmado = false;
      mudou(); desenhar(); focar('button');
    }
    function troco() {
      const d = emDinheiro(pg), r = pg.recebidoDinheiro;
      return Number.isInteger(r) && r >= d ? 'Troco: ' + reais(r - d) : '';
    }
    // atualiza o que é calculado sem recriar o campo em que a pessoa está digitando
    function recalcular() {
      const l = pg.parcelas, u = pagar.querySelector('#t3-valor-' + (l.length - 1)), t = pagar.querySelector('.t3-troco');
      if (u && l.length > 1) u.value = l[l.length - 1].valor > 0 ? paraCampo(l[l.length - 1].valor) : '0,00';
      if (t) t.textContent = troco();
    }
    const campo = (nome, ctrl) => el('label', { class: 'ae-campo t3-campo' }, nome, ctrl);
    function parcela(x, i) {
      const l = pg.parcelas, t = tipo(x), partes = [];
      if (l.length > 1) {
        const ultima = i === l.length - 1;
        partes.push(campo(ultima ? 'O que falta' : 'Valor', el('input', { id: 't3-valor-' + i, inputMode: 'decimal', autocomplete: 'off', placeholder: '0,00', readOnly: ultima, value: paraCampo(x.valor),
          oninput: (e) => { x.valor = lerValor(e.target.value); fecharConta(venda); recalcular(); mudou(); } })));
      }
      if (t === 'credito') {
        partes.push(campo('Vezes', el('select', { id: 't3-vezes-' + i, onchange: (e) => { x.vezes = Number(e.target.value); mudou(); } },
          Array.from({ length: MAX_VEZES }, (_, n) => el('option', { value: String(n + 1), selected: n + 1 === x.vezes }, n ? (n + 1) + 'x' : 'À vista')))));
      }
      if (t === 'prazo') {
        partes.push(campo('Vence em quantos dias', el('input', { id: 't3-dias-' + i, inputMode: 'numeric', autocomplete: 'off', placeholder: '30', value: x.dias ? String(x.dias) : '',
          oninput: (e) => { const v = e.target.value.trim(); x.dias = /^\d+$/.test(v) ? Number(v) : null; mudou(); } })));
      }
      if (!partes.length) return null;
      return el('div', { class: 't3-linha' }, el('strong', {}, x.forma.nome), partes,
        l.length > 1 && el('button', { type: 'button', 'aria-label': 'Tirar ' + x.forma.nome, onclick: () => tirar(i) }, 'Tirar'));
    }
    function desenhar() {
      const l = pg.parcelas, partes = [el('h2', {}, dividindo ? 'Qual é a outra forma?' : 'Forma de Pagamento')];
      if (erroLista) partes.push(el('p', {}, erroLista), el('button', { type: 'button', onclick: carregar }, 'Tentar de novo'));
      else if (!formas) partes.push(el('p', { class: 'ae-dica' }, 'Buscando as formas de pagamento no Bling…'));
      else if (l.length < 2 || dividindo) {
        partes.push(el('div', { class: 'ae-opcoes t3-formas' }, formas.map((f) => {
          const usada = l.some((x) => String(x.forma.id) === String(f.id)), dica = DICA[tipoForma(f.nome)];
          return el('button', { type: 'button', 'aria-pressed': String(usada), disabled: dividindo && usada, onclick: () => escolher(f) }, f.nome, dica && el('small', {}, dica));
        })));
      }
      l.forEach((x, i) => partes.push(parcela(x, i)));
      if (emDinheiro(pg) || l.some((x) => tipo(x) === 'dinheiro')) {
        partes.push(el('div', { class: 't3-linha' },
          campo('Recebido em dinheiro (opcional)', el('input', { id: 't3-recebido', inputMode: 'decimal', autocomplete: 'off', placeholder: '0,00', value: paraCampo(pg.recebidoDinheiro),
            oninput: (e) => { pg.recebidoDinheiro = lerValor(e.target.value); recalcular(); mudou(); } })),
          el('strong', { class: 't3-troco', 'aria-live': 'polite' }, troco())));
      }
      if (l.some((x) => tipo(x) === 'prazo')) {
        partes.push(el('label', { class: 't3-check' }, el('input', { type: 'checkbox', id: 't3-prazo', checked: !!pg.prazoConfirmado, onchange: (e) => { pg.prazoConfirmado = e.target.checked; mudou(); } }), 'O cliente já fez pelo menos 2 compras na loja'));
      }
      if (dividindo) partes.push(el('button', { type: 'button', onclick: () => { dividindo = false; desenhar(); focar('button'); } }, 'Não dividir'));
      else if (formas && l.length && l.length < formas.length) partes.push(el('button', { type: 'button', class: 't3-dividir', onclick: () => { dividindo = true; desenhar(); focar('.t3-formas button:not(:disabled)'); } }, 'Dividir com outra forma'));
      pagar.replaceChildren(...partes.filter(Boolean));
    }
    async function carregar() {
      erroLista = ''; formas = null; desenhar();
      let lista = null, erro = '';
      try { lista = await bling.formasPagamento(); } catch (e) { erro = (e && e.message) || ''; }
      if (minha !== vez) return;
      if (!lista || !lista.length) erroLista = erro || 'O Bling não mostrou nenhuma forma de pagamento.';
      else {
        formas = lista.map((f, i) => ({ ...f, i })).sort((a, b) => PESO.indexOf(tipoForma(a.nome)) - PESO.indexOf(tipoForma(b.nome)) || a.i - b.i);
        // forma que saiu do Bling não pode continuar escolhida
        if (pg.parcelas.some((x) => !formas.some((f) => String(f.id) === String(x.forma.id)))) { pg.parcelas = []; pg.recebidoDinheiro = null; pg.prazoConfirmado = false; app.mudou(); }
      }
      desenhar();
    }
    if (pg.parcelas.length) fecharConta(venda);
    return carregar();
  }

  // mesmos blocos do Bling: "Totais" à esquerda e a lista de produtos à direita
  function blocoTotais(venda) {
    const t = totais(venda), caixa = (nome, valor) => el('div', { class: 'ae-valor' }, el('span', {}, nome), el('strong', {}, valor));
    return el('section', { class: 't3-totais' }, el('h2', {}, 'Totais'), el('div', { class: 't3-tres' },
      caixa('Sub total', paraCampo(t.subtotal)), caixa('Desconto', paraCampo(t.desconto)), caixa('Total da venda', paraCampo(t.total))));
  }
  function tabela(venda) {
    const th = (t, num) => el('th', { class: num ? 'ae-num' : '' }, t), td = (t) => el('td', { class: 'ae-num' }, t);
    return el('div', { class: 'ae-dir', tabIndex: 0, role: 'region', 'aria-label': 'Produtos da venda' }, el('table', {},
      el('thead', {}, el('tr', {}, th('Produto'), th('Qtde.', true), th('Preço', true), th('Sub Total', true))),
      el('tbody', {}, venda.itens.map((i) => el('tr', {}, el('td', {}, (i.codigo ? i.codigo + ' - ' : '') + i.nome), td(i.qtd.toLocaleString('pt-BR', { minimumFractionDigits: 2 })), td(paraCampo(i.preco)), td(paraCampo(linha(i))))))));
  }

  // ---------- envio ----------
  // segundos por passo: tudo somado fica abaixo dos 110 s em que o núcleo para de esperar
  const PASSOS = [['lancarInicio', 'o vendedor e o cliente', 8], ['lancarItens', 'os produtos', 35], ['lancarPagamento', 'o pagamento', 8]];
  const LIMITE = { procurar: 7, preparar: 10, salvar: 32 };
  const escala = () => (AE.t3.segundo || 1000);
  function comLimite(promessa, seg) {
    let t;
    const fim = new Promise((_, erro) => { t = setTimeout(() => erro(Object.assign(new Error('O Bling demorou demais.'), { demorou: true })), seg * escala()); });
    return Promise.race([Promise.resolve(promessa), fim]).finally(() => clearTimeout(t));
  }
  let travado = false;
  let duvida = ''; // venda que o Bling recebeu mas não confirmou
  const impressao = (v) => JSON.stringify([v.vendedor, v.cliente, v.itens, v.desconto, v.pagamento]);
  const enviado = (numero) => ({ ok: true, numero, msg: 'Pedido ' + numero + ' enviado para o caixa.' });
  const SEM_CONFIRMACAO = 'O Bling não confirmou se salvou. Olhe a lista de pedidos do caixa antes de clicar em enviar de novo.';

  // o Bling salva sozinho no meio do lançamento: o pedido incompleto já pode estar à vista do caixa
  function comNumero(venda, r) {
    const reg = AE.envios.ler(venda.id);
    if (r.ok || r.antes || !reg || !(reg.numero || reg.entrou)) return r;
    if (!reg.numero) return { ...r, msg: r.msg + ' Um pedido incompleto pode aparecer para o caixa: avise para não cobrar ainda.' };
    return { ...r, msg: r.msg + ' O pedido ' + reg.numero + ' pode aparecer incompleto para o caixa: avise para não cobrar ainda.' };
  }
  async function concluir(venda, bling, app) {
    const ja = AE.envios.ler(venda.id);
    if (ja && ja.estado === 'enviado') return { ok: true, numero: ja.numero, msg: 'Esta venda já tinha sido enviada: pedido ' + ja.numero + '. Nada foi gravado de novo.' };
    let r;
    try { r = await enviar(venda, bling, app); } finally { if (bling.encerrarEnvio) await bling.encerrarEnvio(venda); }
    return comNumero(venda, r);
  }
  async function enviar(venda, bling, app) {
    if (validar(venda).length) return { ok: false, antes: true, msg: validar(venda)[0].msg, ajuda: 'pagamento' };
    if (duvida && bling.procurarPedido) { // a tentativa anterior ficou no ar: primeiro procura, não grava por cima
      const mesma = duvida === impressao(venda);
      let achou;
      try { achou = await comLimite(bling.procurarPedido(venda), LIMITE.procurar); } catch (e) { return { ok: false, msg: SEM_CONFIRMACAO, ajuda: 'nao-confirmou' }; }
      if (achou && achou.numero) {
        duvida = '';
        if (mesma) return enviado(achou.numero);
        return { ok: false, msg: 'O pedido ' + achou.numero + ' já foi salvo antes da mudança que você fez. Avise o caixa para não cobrar os dois. Para enviar este também, clique de novo.', ajuda: 'nao-confirmou' };
      }
      duvida = '';
    }
    if (travado) return { ok: false, msg: 'O Bling ainda está terminando a tentativa anterior. Espere um pouco e clique de novo.', ajuda: 'nao-enviou' };
    if (bling.prepararVenda) { // a venda aberta por baixo precisa ser nova e vazia, ou a nossa tentativa anterior
      try { await comLimite(bling.prepararVenda(venda), LIMITE.preparar); } catch (e) { 
        const acao = e && e.liberar && app && { texto: 'Já conferi, não foi: criar outro pedido', fazer: () => { AE.envios.anotar(venda.id, { liberado: true }); app.avancar(); } };
        return { ok: false, antes: true, msg: 'O pedido não foi enviado. ' + ((e && e.message) || ''), ajuda: 'nao-enviou', acao };
      }
    }
    for (const [funcao, oque, seg] of PASSOS) {
      const acao = Promise.resolve().then(() => bling[funcao](venda));
      try { await comLimite(acao, seg); } catch (e) {
        // um passo que passou do tempo ainda pode estar escrevendo: a próxima tentativa espera ele acabar
        if (e && e.demorou) { travado = true; acao.catch(() => {}).then(() => { travado = false; }); }
        return { ok: false, msg: 'Não consegui colocar ' + oque + ' no Bling. O pedido não foi enviado. ' + ((e && e.message) || ''), ajuda: 'nao-enviou' };
      }
    }
    let r;
    try { r = await comLimite(bling.salvarPedido(venda), LIMITE.salvar); } catch (e) {
      if (e && (e.incerto || e.demorou)) { duvida = impressao(venda); return { ok: false, msg: SEM_CONFIRMACAO, ajuda: 'nao-confirmou' }; }
      return { ok: false, msg: 'O pedido não foi enviado. ' + ((e && e.message) || ''), ajuda: 'nao-enviou' };
    }
    if (!r || !r.numero) { duvida = impressao(venda); return { ok: false, msg: SEM_CONFIRMACAO, ajuda: 'nao-confirmou' }; }
    duvida = '';
    return enviado(r.numero);
  }

  AE.tela({ id: 'pagamento', titulo: 'Pagamento', rotulo: () => 'Enviar para o caixa', montar, validar, desmontar() { vez++; }, concluir });
  AE.t3 = { tipoForma };
})();
