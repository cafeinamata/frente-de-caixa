// Página de propostas do Bling (orcamentos.php): preenche o orçamento que veio do Frente de Caixa e mostra a faixa de conferência.
// Partida: AE.orcamentoBling.iniciar(), chamada só quando a página é orcamentos.php. Sem bilhete na aba, não faz nada.
// Precisa antes de: base/nucleo.js, tela.js, bling.js. Estilo: orcamento-bling.css.
// NUNCA salva: não toca em #botaoSalvar nem em função de salvar. Quem salva é a pessoa.
// Ids vistos no raio-X de 28/12/2026 (../../bling-por-dentro.md). NÃO CONFERIDO no Bling de verdade: ids da 2ª linha de item,
// formato da resposta das buscas e #desconto em reais. Por isso tudo é relido, e qualquer diferença para com aviso.
(function () {
  'use strict';
  const { el } = AE, CFG = AE.orcamentoCfg;
  const VENDA = 'ae-pdv-venda';               // onde o núcleo guarda a venda desta aba
  const ABRIR_MS = 2 * 60000, FAIXA_MS = 60 * 60000; // bilhete velho não preenche; faixa esquecida some

  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const parar = (msg) => { throw new Error(msg); };
  async function ate(f, ms = 8000) { const fim = Date.now() + ms; for (;;) { const r = f(); if (r) return r; if (Date.now() > fim) return null; await espera(50); } }

  const numeroBR = (n, casas) => Number(n).toFixed(casas).replace('.', ',');
  const lerBR = (t) => { let s = String(t == null ? '' : t).replace(/[^\d.,-]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return s === '' ? NaN : Number(s); };
  const cent = (t) => Math.round(lerBR(t) * 100);

  function escrever(campo, valor) {
    campo.focus(); campo.value = valor;
    ['input', 'keyup', 'change'].forEach((t) => campo.dispatchEvent(new Event(t, { bubbles: true })));
    campo.blur();
  }

  /** Procura pelo autocomplete do próprio Bling e escolhe SÓ pelo id: nome parecido não serve. */
  async function escolher(campo, texto, id, oQue) {
    const $ = window.jQuery, q = $ && $(campo), w = q && (q.data('ui-autocomplete') || q.data('autocomplete'));
    if (!w || typeof w.source !== 'function' || typeof w.options.select !== 'function') parar('Não achei a busca de ' + oQue + ' do Bling.');
    const lista = await Promise.race([new Promise((ok) => w.source({ term: texto }, ok)), espera(10000).then(() => null)]);
    if (!lista) parar('A busca de ' + oQue + ' do Bling não respondeu.');
    const item = [...lista].find((x) => x && String(x.id) === String(id));
    if (!item) parar('O Bling não encontrou ' + oQue + ' "' + texto + '".');
    // mesma escolha que o clique na lista faz
    if (w._trigger('select', $.Event('autocompleteselect'), { item }) !== false) campo.value = item.value || item.label || texto;
  }

  const unico = (id) => { const l = document.querySelectorAll('[id="' + id + '"]'); if (l.length !== 1) parar('O campo "' + id + '" do Bling mudou.'); return l[0]; };
  // o final do id pode mudar na 2ª linha (produtoId, produtoId2, produtoId_2…)
  const naLinha = (tr, nome) => { const l = [...tr.querySelectorAll('input,select,textarea')].filter((c) => new RegExp('^' + nome + '[_\\-\\[]?\\d*\\]?$').test(c.id || '')); if (l.length !== 1) parar('A linha de produto do Bling mudou (' + nome + ').'); return l[0]; };
  const linhas = () => [...document.querySelectorAll('tr')].filter((tr) => !tr.querySelector('tr') && [...tr.querySelectorAll('input')].some((c) => /^produtoId[_\-[]?\d*\]?$/.test(c.id || '')));

  function escreverTexto(id, texto) {
    const ed = window.tinymce && window.tinymce.get && window.tinymce.get(id);
    if (!ed) { escrever(unico(id), texto); return; }
    const d = document.createElement('div'); d.textContent = texto; // o editor recebe HTML: o texto vai escapado
    ed.setContent(d.innerHTML.replace(/\n/g, '<br>')); if (ed.save) ed.save();
  }

  /**
   * p = AE.montarProposta(venda) + contato.nome, vendedor.nome, validadeDias, observacao, total (centavos).
   * Devolve { linhas, total } já conferidos, ou lança erro. Quem salva é a pessoa, no botão do Bling.
   */
  async function preencher(p) {
    if (!location.pathname.endsWith(CFG.bling.split(/[?#]/)[0])) parar('Esta não é a página de propostas.');
    const idContato = unico('idContato'), idVendedor = unico('idVendedor');
    let l = linhas();
    if (l.length !== 1 || !['', '0'].includes(naLinha(l[0], 'produtoId').value) || !['', '0'].includes(idContato.value)) parar('O formulário do Bling já tem alguma coisa preenchida.');

    await escolher(unico('contato'), p.contato.nome, p.contato.id, 'cliente');
    if (!await ate(() => idContato.value === String(p.contato.id))) parar('O Bling não aceitou o cliente.');
    await escolher(unico('nomeVendedor'), p.vendedor.nome, p.vendedor.id, 'vendedor');
    if (!await ate(() => idVendedor.value === String(p.vendedor.id))) parar('O Bling não aceitou o vendedor.');

    for (let i = 0; i < p.itens.length; i++) {
      const it = p.itens[i], nome = it.produto.descricao;
      if (i > 0) {
        const antes = new Set(linhas()); unico('aNovaLinhaItem').click();
        const nova = await ate(() => { const n = linhas().filter((x) => !antes.has(x)); return n.length ? n : null; });
        if (!nova || nova.length !== 1) parar('O Bling não abriu a linha do produto ' + (i + 1) + '.');
      }
      l = linhas(); if (l.length !== i + 1) parar('Apareceu uma linha de produto a mais.');
      const tr = l[i];
      await escolher(naLinha(tr, 'produto'), it.codigo || nome, it.produto.id, 'produto');
      if (!await ate(() => naLinha(tr, 'produtoId').value === String(it.produto.id))) parar('O Bling não aceitou o produto "' + nome + '".');
      escrever(naLinha(tr, 'quantidade'), numeroBR(it.quantidade, Number.isInteger(it.quantidade) ? 0 : 4));
      escrever(naLinha(tr, 'precounitario'), numeroBR(it.valor, 2));
    }
    escrever(unico('desconto'), numeroBR(p.desconto, 2));
    escrever(unico('validade'), String(p.validadeDias));
    escreverTexto('observacao', p.observacao);

    // o Bling pode completar preço depois da escolha: espera assentar e relê tudo
    await ate(() => cent(unico('totalOrcamento').value) === p.total, 3000);
    await espera(300);
    l = linhas();
    if (l.length !== p.itens.length) parar('A quantidade de produtos no Bling não bate.');
    const dif = [], compara = (oQue, certo, tem, igual) => { if (!igual) dif.push(oQue + ': devia ser ' + certo + ', no Bling está ' + (tem || 'vazio')); };
    p.itens.forEach((it, i) => {
      const v = (n) => naLinha(l[i], n).value, d = it.produto.descricao;
      compara('Produto da linha ' + (i + 1), d, naLinha(l[i], 'produto').value, v('produtoId') === String(it.produto.id));
      compara('Quantidade de ' + d, numeroBR(it.quantidade, 2), v('quantidade'), lerBR(v('quantidade')) === it.quantidade);
      compara('Preço de ' + d, numeroBR(it.valor, 2), v('precounitario'), cent(v('precounitario')) === Math.round(it.valor * 100));
    });
    compara('Validade', p.validadeDias + ' dias', unico('validade').value, lerBR(unico('validade').value) === p.validadeDias);
    compara('Total', numeroBR(p.total / 100, 2), unico('totalOrcamento').value, cent(unico('totalOrcamento').value) === p.total);
    if (dif.length) throw Object.assign(new Error('O Bling ficou diferente do orçamento.'), { diferencas: dif });
    return { linhas: l.length, total: p.total };
  }

  // ---------- bilhete e venda guardada (sessionStorage: só esta aba) ----------
  const ler = (k) => { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } };
  const gravar = (k, v) => sessionStorage.setItem(k, JSON.stringify(v));
  const apagar = (k) => sessionStorage.removeItem(k);

  function dados(v) {
    const p = AE.montarProposta(v);
    return { ...p, contato: { id: p.contato.id, nome: v.cliente.nome }, vendedor: { id: v.vendedor.id, nome: v.vendedor.nome },
      validadeDias: Number(v.proposta.validadeDias), observacao: p.observacoes, total: AE.totais(v).total };
  }

  async function iniciar() {
    const b = ler(CFG.bilhete);
    if (!b) return 'nada';
    const guardado = ler(VENDA), v = guardado && guardado.venda;
    const velho = Date.now() - b.em > (b.etapa === 'abrir' ? ABRIR_MS : FAIXA_MS);
    if (velho || !v || v.tipo !== 'orcamento' || !v.proposta || !v.itens.length) { apagar(CFG.bilhete); return 'velho'; }
    const nova = b.etapa === 'abrir';
    // marca ANTES de preencher: recarregar a página nunca preenche pela segunda vez
    if (nova) gravar(CFG.bilhete, { ...b, etapa: 'aberta' });
    const faixa = desenharFaixa(v, guardado);
    if (!nova) { faixa.recarregou(); return 'recarregou'; }
    faixa.preenchendo();
    try {
      if (!await ate(() => document.getElementById('contato') && document.getElementById('idContato') && linhas().length, 15000)) parar('O formulário de proposta do Bling não abriu.');
      await preencher(dados(v));
      faixa.confira(); return 'preenchido';
    } catch (e) { faixa.parou(e); return 'parou'; }
  }

  // ---------- faixa ----------
  function desenharFaixa(v, guardado) {
    const titulo = el('h2', { id: 'tpb-titulo', tabIndex: -1 }), texto = el('p', { role: 'status' }), extra = el('div'), pe = el('div', { class: 'tpb-botoes' });
    const encolher = el('button', { type: 'button', id: 'tpb-encolher', 'aria-expanded': 'true' }, 'Encolher');
    const miolo = el('div', { class: 'tpb-miolo' }, texto, extra, pe);
    const f = el('section', { id: 'tpb-faixa', 'aria-label': 'Orçamento do Frente de Caixa' }, el('div', { class: 'tpb-topo' }, titulo, encolher), miolo);
    encolher.addEventListener('click', () => { miolo.hidden = !miolo.hidden; encolher.textContent = miolo.hidden ? 'Abrir' : 'Encolher'; encolher.setAttribute('aria-expanded', String(!miolo.hidden)); });
    f.addEventListener('keydown', (e) => e.stopPropagation()); // atalhos do Bling não disparam daqui
    document.body.append(f);

    const sair = () => { location.href = CFG.pdv; };
    const voltar = el('button', { type: 'button', id: 'tpb-voltar', onclick: () => { v.proposta.incerta = false; gravar(VENDA, guardado); apagar(CFG.bilhete); sair(); } }, 'Não salvei: voltar e corrigir');
    const pintar = (cor, t, x, ...filhos) => { f.dataset.cor = cor; titulo.textContent = t; texto.textContent = x; extra.replaceChildren(...filhos); };

    function depoisDeSalvar() {
      const info = el('p', { role: 'status', id: 'tpb-info' }), fone = AE.proposta.whats(v.cliente.telefone);
      const num = el('input', { id: 'tpb-numero', inputMode: 'numeric', autocomplete: 'off', maxLength: 10 });
      const comNumero = (faz) => () => {
        const n = num.value.trim();
        if (!/^\d+$/.test(n)) { info.textContent = 'Digite primeiro o número que o Bling deu ao orçamento salvo.'; num.focus(); return; }
        info.textContent = ''; faz({ ...v, proposta: { ...v.proposta, numero: n } });
      };
      const imprimir = (o) => {
        const velho = document.getElementById('tpb-papel'); if (velho) velho.remove();
        const q = el('iframe', { id: 'tpb-papel', title: 'Impressão do orçamento', srcdoc: AE.proposta.papel(o) });
        q.addEventListener('load', () => { try { q.contentWindow.focus(); q.contentWindow.print(); } catch (e) { info.textContent = 'Não consegui abrir a impressão. Imprima pelo Bling.'; } });
        document.body.append(q);
      };
      const copiar = async (o) => {
        const t = AE.proposta.texto(o);
        // a janela abre junto com o clique; depois de esperar a cópia, o Chrome bloquearia como pop-up
        let copia; try { copia = navigator.clipboard.writeText(t); } catch (e) { copia = Promise.reject(e); }
        if (fone) window.open('https://wa.me/' + fone, '_blank', 'noopener');
        try { await copia; info.textContent = 'Texto copiado. Na conversa, cole com Ctrl+V e envie.'; } catch (e) {
          const c = el('textarea', { rows: 6, readOnly: true, value: t }); info.replaceChildren('Não consegui copiar sozinho. Copie com Ctrl+C:', c); c.focus(); c.select();
        }
      };
      let pedido = 0;
      const proximo = el('button', { type: 'button', id: 'tpb-proximo', onclick: () => {
        // sem número, pede um segundo clique: pode ser que ainda não tenha salvo
        if (!num.value.trim() && Date.now() - pedido > 6000) { pedido = Date.now(); info.textContent = 'Já clicou em Salvar no Bling? Se sim, clique de novo em "Próximo cliente".'; return; }
        apagar(VENDA); apagar(CFG.bilhete); sair();
      } }, 'Próximo cliente');
      pe.replaceChildren(voltar, proximo);
      return el('div', { class: 'tpb-depois' }, el('label', {}, 'Depois de salvar, digite o número do orçamento', num),
        el('button', { type: 'button', id: 'tpb-imprimir', onclick: comNumero(imprimir) }, 'Imprimir ou PDF'),
        el('button', { type: 'button', id: 'tpb-whats', onclick: comNumero(copiar) }, fone ? 'Copiar texto e abrir o WhatsApp' : 'Copiar texto para o WhatsApp'), info);
    }
    return {
      preenchendo() { pintar('neutra', 'Preenchendo o orçamento…', 'Não mexa na página. Leva alguns segundos.'); pe.replaceChildren(); },
      confira() { pintar('certa', 'Ainda não está salvo: confira e clique em Salvar no Bling', v.cliente.nome + ' · ' + v.itens.length + (v.itens.length === 1 ? ' produto' : ' produtos') + ' · ' + AE.reais(AE.totais(v).total), depoisDeSalvar()); titulo.focus(); },
      parou(e) {
        pintar('erro', 'Pare: não salve este orçamento', e.message + ' Nada foi salvo. Volte e tente de novo, ou use a tela normal do Bling.', e.diferencas ? el('ul', {}, e.diferencas.map((d) => el('li', {}, d))) : '');
        voltar.textContent = 'Voltar para o orçamento'; pe.replaceChildren(voltar); titulo.focus();
      },
      recarregou() { pintar('neutra', 'Este orçamento já foi aberto no Bling', 'A página mudou ou recarregou, então nada foi preenchido de novo. Se você já salvou, siga abaixo. Se não salvou, volte e abra outra vez.', depoisDeSalvar()); },
    };
  }

  AE.orcamentoBling = { iniciar, preencher, lerBR };
})();
