// ==UserScript==
// @name         América Elétrica – Frente de Caixa (Bling)
// @namespace    americaeletrica
// @version      3.1.0
// @description  Frente de Caixa do Bling mais simples: vendedor primeiro, forma de pagamento obrigatória, tutoriais na tela (F1), pedidos do balcão aparecem sozinhos no caixa (sem F5) e a NFC-e autorizada já imprime e libera a próxima venda.
// @match        https://www.bling.com.br/pdv.php*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ---------- configuração ----------
  const VERSAO = '3.1.0';
  const CFG = {
    atualizarCaixaSeg: 8,      // de quantos em quantos segundos o caixa procura pedidos novos
    atualizarBalcaoSeg: 20,    // idem no balcão
    fecharNfceSeg: 4,          // depois da NFC-e autorizada, fecha a janela em X segundos
    exigirCliente: true,       // balcão precisa dizer se é consumidor final ou cliente com cadastro
  };
  const K = { perfil: 'ae-pdv-perfil', desligado: 'ae-pdv-desligado', autoImprimir: 'ae-pdv-auto-imprimir' };
  const ler = (k, padrao) => { try { const v = localStorage.getItem(k); return v === null ? padrao : v; } catch (e) { return padrao; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem storage */ } };

  const $id = (id) => document.getElementById(id);
  // janelas do Bling são position:fixed (offsetParent fica nulo), por isso olha o tamanho na tela
  const visivel = (el) => { if (!el) return false; if (el.offsetParent !== null) return true; const cs = getComputedStyle(el); return cs.position === 'fixed' && cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0; };
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  const fc = () => window.frenteCaixa;
  // o Bling declara `store` como variável global (let/const), que não aparece em window
  // eslint-disable-next-line no-undef
  const st = () => { try { return typeof store !== 'undefined' ? store : window.store; } catch (e) { return undefined; } };

  let perfil = ler(K.perfil, 'balcao');               // 'balcao' | 'caixa'
  let desligado = ler(K.desligado, '0') === '1';
  let autoImprimir = ler(K.autoImprimir, perfil === 'caixa' ? '1' : '0') === '1';

  // ---------- estilos ----------
  const CSS = `
  #ae-pdv-barra{position:fixed;right:16px;bottom:62px;z-index:99990;display:flex;gap:4px;align-items:center;background:rgba(30,30,30,.92);color:#fff;padding:4px 6px;border-radius:9px;font:600 11px Inter,system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25);white-space:nowrap}
  #ae-pdv-barra button{border:0;border-radius:6px;padding:4px 7px;font:inherit;cursor:pointer;background:#4A4A4A;color:#fff}
  #ae-pdv-barra button.ativo{background:#C8102E}
  #ae-pdv-barra .ae-st{opacity:.75;font-weight:500;padding:0 4px}
  #ae-pdv-toast{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:99999;max-width:560px;padding:12px 18px;border-radius:10px;font:600 15px Inter,system-ui,sans-serif;color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.25);display:none;cursor:pointer}
  #ae-vendedor-topo{display:flex;flex-direction:column;gap:4px;padding:10px 12px;margin:0 0 10px;border:2px solid #C8102E;border-radius:10px;background:#fff}
  #ae-vendedor-topo label{font:700 12px Inter,system-ui,sans-serif;color:#C8102E;text-transform:uppercase;letter-spacing:.03em}
  #ae-vendedor-topo input{height:40px;border:1px solid #bbb;border-radius:8px;padding:0 10px;font:600 16px Inter,system-ui,sans-serif}
  #ae-vendedor-topo.ok{border-color:#2E7D43}
  #ae-vendedor-topo.ok label{color:#2E7D43}
  #ae-enviar-caixa{height:36px;padding:0 12px;border:0;border-radius:8px;background:#C8102E;color:#fff;font:700 14px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap;width:auto !important;flex:1 1 auto}
  body.ae-pdv-on .ae-rodape{display:flex !important;gap:8px;align-items:center;flex-wrap:nowrap}
  body.ae-pdv-on .ae-rodape > button{width:auto !important;min-width:0 !important;max-width:none !important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 10px !important;margin:0 !important}
  body.ae-pdv-on .ae-rodape > #btn_cancelar_venda{flex:0 0 auto}
  body.ae-pdv-on .ae-rodape > #ae-enviar-caixa{flex:3 1 0}
  body.ae-pdv-on .ae-rodape > #btn_finalizar_venda{flex:2 1 0}
  body.ae-pdv-on #div_imagem_produto, body.ae-pdv-on .favorites-show-button-container,
  body.ae-pdv-on .ChatbotAssistant, body.ae-pdv-on #div_btns_pix{display:none !important}
  #ae-pdv-barra [data-a="ajuda"]{background:#fff;color:#1E1E1E}
  #ae-pdv-barra [hidden]{display:none}
  #ae-pdv-toast button{margin-left:8px;border:1px solid #fff;border-radius:7px;background:transparent;color:#fff;font:inherit;padding:4px 10px;cursor:pointer}
  #ae-conferir{position:fixed;inset:0;z-index:99992;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(20,20,20,.55);font:500 16px/1.45 Inter,system-ui,sans-serif;color:#1E1E1E}
  #ae-conferir .ae-cx{width:min(640px,100%);max-height:100%;overflow:auto;background:#fff;border-radius:14px;padding:24px;outline:0;box-shadow:0 20px 60px rgba(0,0,0,.35)}
  #ae-conferir h2{margin:0 0 16px;font:700 24px/1.2 Inter,system-ui,sans-serif;color:#1E1E1E}
  #ae-conferir h3{margin:0 0 8px;font:700 17px/1.3 Inter,system-ui,sans-serif;color:#1E1E1E}
  #ae-conferir section{margin:0 0 20px}
  #ae-conferir .ae-dica{margin:0 0 10px;color:#555;font-size:14px}
  #ae-conferir .ae-op{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}
  #ae-conferir .ae-op button,#ae-conferir .ae-op select{min-height:54px;padding:8px 12px;border:2px solid #C9C9C9;border-radius:10px;background:#fff;color:#1E1E1E;font:600 16px Inter,system-ui,sans-serif;text-align:left;cursor:pointer}
  #ae-conferir .ae-op button:hover{border-color:#1E1E1E}
  #ae-conferir .ae-op button[aria-pressed="true"]{border-color:#2E7D43;background:#2E7D43;color:#fff}
  #ae-conferir kbd{display:inline-block;min-width:22px;margin-right:8px;padding:1px 5px;border:1px solid currentColor;border-radius:5px;font:600 13px Inter,system-ui,sans-serif;text-align:center;opacity:.7}
  #ae-conferir .ae-erro{min-height:22px;margin:0 0 10px;color:#C8102E;font-weight:700}
  .ae-pdv-ui footer{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
  .ae-pdv-ui footer button,#ae-ajuda .ae-volta{min-height:44px;padding:0 18px;border:1px solid #999;border-radius:9px;background:#fff;color:#1E1E1E;font:700 15px Inter,system-ui,sans-serif;cursor:pointer}
  .ae-pdv-ui footer .ae-ok,#ae-ajuda .ae-volta{border-color:#C8102E;background:#C8102E;color:#fff}
  .ae-pdv-ui footer .ae-link{border-color:transparent;margin-right:auto;padding:0;text-decoration:underline;font-weight:600}
  .ae-pdv-ui button:focus-visible,.ae-pdv-ui select:focus-visible{outline:3px solid #1A73E8;outline-offset:2px}
  #ae-ajuda{position:fixed;right:0;top:0;bottom:0;z-index:99995;width:min(400px,100%);overflow:auto;padding:20px;background:#fff;color:#1E1E1E;font:500 16px/1.5 Inter,system-ui,sans-serif;box-shadow:-10px 0 40px rgba(0,0,0,.3)}
  #ae-ajuda header{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;margin-bottom:16px}
  #ae-ajuda h2{margin:0;font:700 22px/1.25 Inter,system-ui,sans-serif;color:#1E1E1E}
  #ae-ajuda header button{flex:none;width:40px;height:40px;border:0;border-radius:8px;background:#EEE;color:#1E1E1E;font-size:16px;cursor:pointer}
  #ae-ajuda ol{margin:0 0 20px;padding-left:24px;list-style:decimal}
  #ae-ajuda ol li{margin-bottom:12px;padding-left:4px;list-style:decimal}
  #ae-ajuda ul{margin:14px 0 20px;padding:0;list-style:none}
  #ae-ajuda ul button{width:100%;min-height:46px;padding:8px 4px;border:0;border-bottom:1px solid #DDD;background:none;color:#1E1E1E;font:600 16px/1.3 Inter,system-ui,sans-serif;text-align:left;cursor:pointer}
  #ae-ajuda ul button:hover{background:#F4F4F4}
  #ae-ajuda .ae-volta{width:100%}
  .ae-foco{position:fixed;inset:0;z-index:99996;font:500 16px/1.45 Inter,system-ui,sans-serif;color:#1E1E1E}
  .ae-foco .ae-luz{position:fixed;border:3px solid #fff;border-radius:10px;box-shadow:0 0 0 9999px rgba(20,20,20,.65)}
  .ae-foco .ae-luz.ae-sem{inset:0;border:0;border-radius:0;box-shadow:none;background:rgba(20,20,20,.65)}
  .ae-foco .ae-balao{position:fixed;width:min(360px,calc(100vw - 24px));padding:18px;border-radius:12px;background:#fff}
  .ae-foco b{font-size:18px}
  .ae-foco p{margin:6px 0 14px}
  `;

  // ---------- avisos ----------
  const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  function toast(msg, cor = '#2E7D43', ms = 5000, ajuda = '') {
    let t = $id('ae-pdv-toast');
    if (!t) { t = document.createElement('div'); t.id = 'ae-pdv-toast'; t.className = 'ae-pdv-ui'; t.setAttribute('role', 'status'); t.onclick = (e) => { t.style.display = 'none'; if (e.target.dataset.ajuda) abrirAjuda(e.target.dataset.ajuda); }; document.body.appendChild(t); }
    t.innerHTML = msg + (ajuda ? ' <button type="button" data-ajuda="' + ajuda + '">Ver como faz</button>' : ''); t.style.background = cor; t.style.display = 'block';
    clearTimeout(toast._t);
    if (ms) toast._t = setTimeout(() => { t.style.display = 'none'; }, ms);
  }
  let audio = null;
  function bip() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.18].forEach((d) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(audio.destination);
        o.start(audio.currentTime + d); o.stop(audio.currentTime + d + 0.12);
      });
    } catch (e) { /* sem som */ }
  }

  // ---------- 1) pedidos em aberto sem F5 ----------
  // O Bling só atualiza a lista lateral sozinho para pedidos do iFood; aqui chamamos a mesma função dele de tempos em tempos.
  let conhecidos = null;
  let ultimaAtualizacao = 0;
  function atualizarPedidos() {
    if (desligado || !fc() || !st()) return;
    try {
      if (fc().getGlobalVar('isSavingOrder')) return;
      fc().loadOpenOrders();
      ultimaAtualizacao = Date.now();
    } catch (e) { /* tenta na próxima */ }
  }
  function conferirNovos() {
    if (!st() || !st().state) return;
    const lista = st().state.pendingOrders || [];
    const ids = new Set(lista.map((p) => String(p.id)));
    if (conhecidos === null) { conhecidos = ids; return; }
    const novos = lista.filter((p) => !conhecidos.has(String(p.id)));
    conhecidos = ids;
    if (novos.length && perfil === 'caixa' && !desligado) {
      const txt = novos.map((p) => 'Pedido ' + p.numeroPedido + (p.cliente && p.cliente.nome ? ' – ' + escapar(p.cliente.nome) : '')).join('<br>');
      toast('Novo pedido do balcão:<br>' + txt + '<br><small>Clique no pedido na lateral direita para emitir.</small>', '#1F5A30', 9000);
      bip();
    }
  }
  setInterval(conferirNovos, 1000);
  let tPedidos = null;
  function ligarAtualizacao() {
    clearInterval(tPedidos);
    const seg = perfil === 'caixa' ? CFG.atualizarCaixaSeg : CFG.atualizarBalcaoSeg;
    tPedidos = setInterval(atualizarPedidos, seg * 1000);
  }

  // ---------- 2) NFC-e autorizada: imprime e libera a próxima venda ----------
  const tratados = new WeakSet();
  function vigiarNfce() {
    if (desligado) return;
    document.querySelectorAll('.ui-dialog').forEach((dlg) => {
      if (!visivel(dlg) || tratados.has(dlg)) return;
      const txt = dlg.innerText || '';
      const botaoImprimir = dlg.querySelector('.act-print-invoice');
      const erro = !!dlg.querySelector('.alert-box-error') || /Problema no envio da NFC-e|Falha na geração de NFC-e|Rejei|Motivo/i.test(txt);
      if (erro) {
        tratados.add(dlg);
        toast('A NFC-e <b>não</b> foi autorizada. Leia o motivo na janela antes de fechar e chame o responsável.', '#C8102E', 0, 'nota');
        return;
      }
      if (!botaoImprimir || !visivel(botaoImprimir)) return;     // ainda "Enviando..."
      tratados.add(dlg);
      const contingencia = /contingência/i.test(txt);
      if (autoImprimir) { try { botaoImprimir.click(); } catch (e) { /* imprime na mão */ } }
      toast((contingencia ? 'NFC-e salva em contingência (o Bling reenvia sozinho).' : 'NFC-e autorizada.') +
        (autoImprimir ? ' Enviada para a impressora.' : ' Clique em Imprimir se precisar.') +
        '<br>A janela fecha em ' + CFG.fecharNfceSeg + ' s e a tela fica pronta para a próxima venda.', '#2E7D43', (CFG.fecharNfceSeg + 2) * 1000);
      setTimeout(() => fecharDialogo(dlg), CFG.fecharNfceSeg * 1000);
    });
  }
  function fecharDialogo(dlg) {
    if (!visivel(dlg)) { prontoProximaVenda(); return; }
    const x = dlg.querySelector('.ui-dialog-titlebar-close');
    const ok = [...dlg.querySelectorAll('.ui-dialog-buttonset button')].find((b) => /^ok$/i.test(b.innerText.trim()));
    (ok || x) && (ok || x).click();
    setTimeout(prontoProximaVenda, 600);
  }
  function prontoProximaVenda() {
    atualizarPedidos();
    const busca = $id('busca_produto');
    if (busca) { try { busca.focus(); } catch (e) { /* ignora */ } }
    atualizarVendedorTopo();
  }

  // ---------- 3) vendedor primeiro ----------
  function vendedorAtual() {
    try { return (st().state.paymentInfo && st().state.paymentInfo.nomeVendedor) || ''; } catch (e) { return ''; }
  }
  function escolherVendedor(item) {
    // usa a mesma rotina do campo de vendedor do Bling (aba Pagamento)
    const $ = window.jQuery, real = $ && $('#nome_vendedor');
    const inst = real && (real.data('ui-autocomplete') || real.data('autocomplete'));
    if (!inst || typeof inst.options.select !== 'function') { toast('Não consegui marcar o vendedor. Use o campo Vendedor na aba Pagamento.', '#C8102E'); return; }
    inst.options.select.call(real[0], null, { item: { id: item.id, value: item.value, label: item.label || item.value } });
    atualizarVendedorTopo();
  }
  function montarVendedorTopo() {
    if ($id('ae-vendedor-topo') || perfil !== 'balcao') return;
    const busca = $id('busca_produto');
    const painel = busca && busca.closest('.mdc-layout-grid__inner');
    if (!painel || !window.jQuery) return;
    const box = document.createElement('div');
    box.id = 'ae-vendedor-topo';
    box.className = 'mdc-layout-grid__cell mdc-layout-grid__cell--span-12';
    box.innerHTML = '<label for="ae-vendedor-input">1º Vendedor desta venda</label><input id="ae-vendedor-input" autocomplete="off" placeholder="Digite seu nome (2 letras)">';
    painel.insertBefore(box, painel.firstElementChild);
    const $inp = window.jQuery('#ae-vendedor-input');
    try {
      $inp.autocomplete({
        source: 'services/vendedores.lookup.php', minLength: 2, delay: 250,
        select: (ev, ui) => { escolherVendedor(ui.item); $inp.val(ui.item.value); setTimeout(() => $id('busca_produto') && $id('busca_produto').focus(), 50); return false; },
      });
    } catch (e) { box.remove(); }
    atualizarVendedorTopo();
  }
  function atualizarVendedorTopo() {
    const box = $id('ae-vendedor-topo'); if (!box) return;
    const nome = vendedorAtual();
    const inp = $id('ae-vendedor-input');
    box.classList.toggle('ok', !!nome);
    box.querySelector('label').textContent = nome ? 'Vendedor desta venda' : '1º Vendedor desta venda';
    if (inp && document.activeElement !== inp) inp.value = nome;
  }
  setInterval(() => { if (!desligado) { montarVendedorTopo(); atualizarVendedorTopo(); montarBotaoEnviar(); acompanharVenda(); } }, 1500);

  // sem vendedor, não deixa ir para Pagamento/Finalizar; com vendedor, Enviar/Finalizar passam antes pela conferência
  document.addEventListener('click', (ev) => {
    if (desligado || liberado || !fc() || !st()) return;
    const alvo = ev.target.closest('#btn_finalizar_venda, #ae-enviar-caixa, [class*="step"], [class*="tab"]');
    if (!alvo) return;
    const ehPagamento = alvo.id === 'btn_finalizar_venda' || alvo.id === 'ae-enviar-caixa' || /pagamento/i.test(alvo.innerText || '');
    if (!ehPagamento) return;
    const parar = () => { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation(); };
    if (perfil === 'balcao' && !vendedorAtual()) {
      parar();
      const aba = !visivel($id('ae-vendedor-input')) && abaDoBling('Produto'); if (aba) aba.click();
      const inp = $id('ae-vendedor-input'); if (inp) inp.focus();
      travou('vendedor', 'Escolha o <b>vendedor</b> primeiro (campo vermelho no topo).');
      return;
    }
    if (alvo.id && qtdItens()) { parar(); conferirVenda(alvo.id); }
  }, true);

  // ---------- 4) balcão: enviar para o caixa ----------
  function montarBotaoEnviar() {
    if (perfil !== 'balcao' || $id('ae-enviar-caixa')) return;
    const fin = $id('btn_finalizar_venda');
    if (!fin || !fin.parentElement) return;
    const b = document.createElement('button');
    b.id = 'ae-enviar-caixa'; b.type = 'button'; b.textContent = 'Enviar para o caixa';
    b.title = 'Salva o pedido em aberto para o caixa emitir a NFC-e e limpa a tela para a próxima venda';
    fin.parentElement.insertBefore(b, fin);
    fin.parentElement.classList.add('ae-rodape');
    b.addEventListener('click', enviarParaCaixa);
  }
  async function enviarParaCaixa() {
    const f = fc();
    if (!f || !st()) return;
    if (!(st().state.items || []).length) { toast('Coloque pelo menos um produto antes de enviar.', '#C8102E'); return; }
    if (!vendedorAtual()) return; // o vigia de clique já avisou
    const b = $id('ae-enviar-caixa'); if (b) { b.disabled = true; b.textContent = 'Enviando…'; }
    try {
      await new Promise((ok, falha) => { const d = f.saveOrder(); if (d && d.done) d.done(ok).fail(falha); else setTimeout(ok, 2500); });
      await esperar(400);
      const num = numeroPedido();
      const nova = $id('btn_nova_venda'); if (nova) nova.click();
      zerarVenda();
      toast('Pedido ' + (num || '') + ' enviado para o caixa. Tela pronta para a próxima venda.', '#2E7D43', 6000);
      await esperar(600); prontoProximaVenda();
    } catch (e) {
      toast('O Bling não salvou o pedido. Confira a mensagem na tela.', '#C8102E', 8000);
    } finally {
      if (b) { b.disabled = false; b.textContent = 'Enviar para o caixa'; }
    }
  }

  // ---------- 5) conferência antes de enviar/finalizar: cliente e forma de pagamento ----------
  // O Bling já deixa a primeira forma da lista marcada em toda venda, então "ter uma forma na tela" não prova que alguém escolheu.
  // Por isso a escolha é sempre um clique do funcionário, aqui.
  const venda = { numero: '', itens: 0, forma: null, cliente: '' }; // forma: { modo: 'unica' | 'dividida' | 'manual', valor, nome }
  const travas = {};
  function numeroPedido() { const m = (document.body.textContent || '').match(/Venda\s*-\s*Pedido\s*(\d+)/); return m ? m[1] : ''; }
  function qtdItens() { try { return (st().state.items || []).length; } catch (e) { return 0; } }
  function zerarVenda() { venda.forma = null; venda.cliente = ''; Object.keys(travas).forEach((k) => delete travas[k]); }
  // a próxima venda pode começar em menos de um segundo: a escolha da anterior não pode passar para ela
  setInterval(() => { if (!desligado && !qtdItens() && (venda.forma || venda.cliente)) zerarVenda(); }, 250);
  function acompanharVenda() {
    const numero = numeroPedido(), itens = qtdItens();
    // venda vazia ou outro pedido aberto na tela: começa do zero. Ganhar número ao salvar não é venda nova.
    if (!itens || (venda.numero && numero !== venda.numero)) {
      zerarVenda();
    }
    venda.numero = numero; venda.itens = itens;
  }
  // na segunda vez que a pessoa para no mesmo ponto, o tutorial abre sozinho
  function travou(causa, msg) {
    travas[causa] = (travas[causa] || 0) + 1;
    toast(msg, '#C8102E', 9000, causa);
    if (travas[causa] >= 2) abrirAjuda(causa);
  }

  const nomeOpcao = (s) => (s.options[s.selectedIndex] ? s.options[s.selectedIndex].text.trim() : '');
  function linhasForma() {
    return [...document.querySelectorAll('select')].filter((s) =>
      !s.closest('.ui-dialog, .ae-pdv-ui') && visivel(s) && [...s.options].some((o) => /dinheiro/i.test(o.text)));
  }
  function abaDoBling(nome) {
    return [...document.querySelectorAll('a,button,li,div,span,p')].find((e) =>
      !e.children.length && !e.closest('.ae-pdv-ui') && e.textContent.trim() === nome && visivel(e));
  }
  async function irParaPagamento() {
    if (!linhasForma().length) { const aba = abaDoBling('Pagamento'); if (aba) aba.click(); }
    for (let i = 0; i < 12 && !linhasForma().length; i++) await esperar(200);
    return linhasForma();
  }
  async function aplicarForma(valor) {
    linhasForma().forEach((s) => {
      if (s.value === valor) return;
      s.value = valor;
      ['input', 'change'].forEach((t) => s.dispatchEvent(new Event(t, { bubbles: true })));
    });
    await esperar(400); // o Bling pode redesenhar a linha; confere o que ficou de verdade
    const linhas = linhasForma();
    return linhas.length > 0 && linhas.every((s) => s.value === valor);
  }
  function ordenarFormas(opcoes) {
    const peso = (n) => { const i = [/dinheiro/i, /pix/i, /d[ée]bito/i, /cr[ée]dito/i, /cart[ãa]o/i].findIndex((r) => r.test(n)); return i < 0 ? 9 : i; };
    return opcoes.map((o, i) => ({ ...o, i })).sort((a, b) => peso(a.nome) - peso(b.nome) || a.i - b.i);
  }

  let liberado = false;     // deixa passar o clique que nós mesmos repetimos no botão do Bling
  let conferindo = false;
  async function conferirVenda(idBotao) {
    if (conferindo) return;
    conferindo = true;
    try {
      acompanharVenda();
      const linhas = await irParaPagamento();
      abrirConferencia(idBotao, linhas);
    } finally { conferindo = false; }
  }
  function fecharConferencia() { const f = $id('ae-conferir'); if (f) f.remove(); }

  function abrirConferencia(idBotao, linhas) {
    fecharConferencia();
    const envia = idBotao === 'ae-enviar-caixa';
    const pedeCliente = CFG.exigirCliente && perfil === 'balcao';
    const formas = linhas.length ? ordenarFormas([...linhas[0].options]
      .map((o) => ({ valor: o.value, nome: o.text.trim() }))
      .filter((o) => o.nome && o.valor !== '' && o.valor !== '0' && !/^selecion/i.test(o.nome))) : [];
    const botoes = formas.slice(0, 8), resto = formas.slice(8);
    let manual = !formas.length;
    let forma = venda.forma && (venda.forma.modo === 'manual' ? null : venda.forma);

    const fundo = document.createElement('div');
    fundo.id = 'ae-conferir'; fundo.className = 'ae-pdv-ui';
    fundo.innerHTML = `<div class="ae-cx" role="dialog" aria-modal="true" aria-labelledby="ae-cx-t" tabindex="-1">
      <h2 id="ae-cx-t">${envia ? 'Antes de enviar para o caixa' : 'Antes de finalizar'}</h2>
      ${pedeCliente ? `<section><h3>Quem está comprando?</h3><div class="ae-op ae-cli">
        <button type="button" data-cli="consumidor">Consumidor final</button>
        <button type="button" data-cli="cadastro">Cliente com cadastro ou CPF</button></div></section>` : ''}
      <section><h3>${perfil === 'caixa' ? 'Como o cliente pagou?' : 'Como o cliente vai pagar?'}</h3>
        <p class="ae-dica"></p><div class="ae-op ae-formas"></div></section>
      <p class="ae-erro" role="alert"></p>
      <footer><button type="button" class="ae-link" data-a="ajuda">Estou em dúvida</button>
        <button type="button" data-a="voltar">Voltar</button>
        <button type="button" class="ae-ok" data-a="ok">${envia ? 'Enviar para o caixa' : 'Continuar'}</button></footer></div>`;
    document.body.appendChild(fundo);
    const q = (s) => fundo.querySelector(s);
    const erro = (t) => { q('.ae-erro').textContent = t; };

    function pintar() {
      fundo.querySelectorAll('[data-cli]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cli === venda.cliente)));
      const cx = q('.ae-formas'); cx.textContent = '';
      const botao = (nome, ligado, acao, tecla) => {
        const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', String(!!ligado));
        if (tecla) { const k = document.createElement('kbd'); k.textContent = tecla; b.append(k); b.dataset.tecla = tecla; }
        b.append(nome); b.onclick = acao; cx.append(b);
      };
      if (manual) {
        q('.ae-dica').textContent = 'Não consegui marcar a forma daqui. Olhe a linha "Forma" na aba Pagamento e só confirme se ela estiver certa.';
        botao('Já conferi a forma na aba Pagamento', forma && forma.modo === 'manual', () => { forma = { modo: 'manual' }; erro(''); pintar(); });
        return;
      }
      const atuais = linhasForma().map(nomeOpcao);
      q('.ae-dica').textContent = 'No pedido está: ' + (atuais.join(' + ') || 'nada') + '. Clique na forma certa, mesmo que seja essa.';
      botoes.forEach((f, i) => botao(f.nome, forma && forma.valor === f.valor, () => { forma = { modo: 'unica', valor: f.valor, nome: f.nome }; erro(''); pintar(); q('.ae-ok').focus(); }, String(i + 1)));
      if (resto.length) {
        const s = document.createElement('select'); s.id = 'ae-outra-forma'; s.setAttribute('aria-label', 'Outra forma de pagamento');
        s.add(new Option('Outra forma…', ''));
        resto.forEach((f) => s.add(new Option(f.nome, f.valor)));
        const marcada = forma && resto.find((f) => f.valor === forma.valor);
        s.value = marcada ? marcada.valor : '';
        s.onchange = () => { const f = resto.find((x) => x.valor === s.value); forma = f ? { modo: 'unica', valor: f.valor, nome: f.nome } : null; erro(''); pintar(); };
        cx.append(s);
      }
      botao('Duas formas juntas', forma && forma.modo === 'dividida', () => { forma = { modo: 'dividida' }; erro(''); pintar(); });
    }

    async function confirmar() {
      if (pedeCliente && !venda.cliente) { erro('Falta dizer quem está comprando.'); return; }
      if (!forma) { erro('Falta escolher a forma de pagamento.'); return; }
      if (forma.modo === 'dividida') {
        const nomes = linhasForma().map(nomeOpcao);
        if (new Set(nomes).size < 2) {
          venda.forma = forma; fecharConferencia(); abrirAjuda('duas-formas');
          toast('Monte as duas linhas na aba Pagamento e depois clique de novo em <b>' + (envia ? 'Enviar para o caixa' : 'Finalizar venda') + '</b>.', '#8A5A00', 9000);
          return;
        }
      }
      if (forma.modo === 'unica') {
        const ok = q('.ae-ok'); ok.disabled = true;
        const deuCerto = await aplicarForma(forma.valor);
        ok.disabled = false;
        if (!fundo.isConnected) return; // a pessoa clicou em Voltar enquanto gravava
        if (!deuCerto) { manual = true; const nome = forma.nome; forma = null; pintar(); erro('O Bling não aceitou "' + nome + '" por aqui. Clique em Voltar, escolha na linha "Forma" e tente de novo.'); return; }
      }
      venda.forma = forma;
      fecharConferencia();
      const b = $id(idBotao);
      if (!b) { toast('O botão do Bling sumiu da tela. Confira a venda e tente de novo.', '#C8102E'); return; }
      liberado = true;
      try { b.click(); } finally { liberado = false; }
    }

    fundo.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.cli) {
        venda.cliente = b.dataset.cli; erro('');
        if (b.dataset.cli === 'cadastro') {
          fecharConferencia();
          const aba = abaDoBling('Cliente'); if (aba) aba.click();
          toast('Escolha o cliente nesta tela e depois clique de novo em <b>' + (envia ? 'Enviar para o caixa' : 'Finalizar venda') + '</b>.', '#8A5A00', 9000, 'cliente');
          return;
        }
        pintar();
      }
      if (b.dataset.a === 'voltar') fecharConferencia();
      if (b.dataset.a === 'ajuda') abrirAjuda('pagamento');
      if (b.dataset.a === 'ok') confirmar();
    });
    // os atalhos do Bling não podem disparar com esta janela aberta
    fundo.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'F1') { e.preventDefault(); abrirAjuda('pagamento'); }
      if (e.key === 'Escape') fecharConferencia();
      const b = /^[1-8]$/.test(e.key) && e.target.tagName !== 'SELECT' && fundo.querySelector('[data-tecla="' + e.key + '"]');
      if (b) { e.preventDefault(); b.click(); }
      if (e.key === 'Tab') {
        const f = [...fundo.querySelectorAll('button,select')], i = f.indexOf(document.activeElement);
        if ((e.shiftKey && i <= 0) || (!e.shiftKey && i === f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
      }
    });
    pintar();
    q('.ae-cx').focus();
  }

  // atalhos do Bling podem abrir o resumo sem passar pelo botão Finalizar: segura no "Fechar pedido"
  document.addEventListener('click', (ev) => {
    if (desligado) return;
    const b = ev.target.closest('button, a, [role="button"]');
    if (!b || b.closest('.ae-pdv-ui') || !/^fechar pedido$/i.test((b.textContent || '').trim())) return;
    acompanharVenda();
    if (!venda.itens) return;
    if (venda.forma) { setTimeout(zerarVenda, 0); return; } // vale para um fechamento só
    ev.preventDefault(); ev.stopImmediatePropagation();
    travou('pagamento', 'Falta a <b>forma de pagamento</b>. Clique em Cancelar neste resumo e depois em <b>Finalizar venda</b>.');
  }, true);

  // ---------- 6) tutoriais ----------
  const alvos = {
    vendedor: () => $id('ae-vendedor-input'),
    produto: () => $id('busca_produto'),
    cliente: () => abaDoBling('Cliente'),
    pagamento: () => abaDoBling('Pagamento'),
    enviar: () => $id('ae-enviar-caixa'),
    finalizar: () => $id('btn_finalizar_venda'),
    excluir: () => $id('btn_cancelar_venda'),
    nova: () => $id('btn_nova_venda'),
    barra: () => $id('ae-pdv-barra'),
  };
  const TUTORIAIS = [
    { id: 'vendedor', perfil: 'balcao', titulo: 'Meu nome não aparece no vendedor', alvo: 'vendedor', passos: [
      'Clique no campo vermelho "Vendedor desta venda", no topo da aba Produto.',
      'Digite as 2 primeiras letras do seu nome e espere a lista abrir.',
      'Clique no seu nome na lista. Só digitar não vale: o campo precisa ficar verde.',
      'Não apareceu? Apague tudo e digite de novo. Se continuar, chame o responsável. Não venda no nome de outra pessoa.'] },
    { id: 'produto', titulo: 'Não acho o produto', alvo: 'produto', passos: [
      'Procure pelo código da etiqueta ou por uma palavra do nome, como "disjuntor".',
      'Achou muita coisa? Use "Pesquisa avançada", logo abaixo do campo.',
      'Confira nome, preço e quantidade antes de clicar em "Inserir".',
      'Não achou? Chame o responsável. Não lance um produto parecido no lugar, porque o estoque dos dois fica errado.'] },
    { id: 'cliente', titulo: 'Cliente quer CPF ou CNPJ na nota', alvo: 'cliente', passos: [
      'Abra a aba "Cliente", no alto da tela.',
      'Procure pelo nome, CPF ou CNPJ e escolha o cadastro certo.',
      'Não tem cadastro? Peça nome, CPF ou CNPJ e telefone, e cadastre.',
      'Faça isso antes de a nota sair. Se o cliente não quer se identificar, use "Consumidor final".'] },
    { id: 'pagamento', titulo: 'Qual forma de pagamento eu marco?', alvo: 'pagamento', passos: [
      'Pergunte ao cliente: "Vai ser no dinheiro, no Pix, no débito ou no crédito?"',
      'Clique em "Enviar para o caixa" ou "Finalizar venda". A janela mostra as formas do Bling.',
      'Clique na forma certa ou aperte o número dela no teclado.',
      'O Bling já traz uma forma marcada em toda venda. Ela não é a escolha do cliente, por isso a tela sempre pergunta.',
      'O cliente mudou de ideia? O caixa escolhe a forma de novo antes de fechar.'] },
    { id: 'duas-formas', titulo: 'Cliente vai pagar de duas formas', alvo: 'pagamento', passos: [
      'Abra a aba "Pagamento" e desça até a lista de parcelas.',
      'Na primeira linha, coloque o valor e a forma da primeira parte.',
      'Clique em "Adicionar outra parcela" e coloque o restante com a outra forma.',
      'Some as duas linhas: tem que dar o total da venda.',
      'Clique de novo em "Enviar para o caixa" ou "Finalizar venda", marque "Duas formas juntas" e confirme.'] },
    { id: 'nao-chegou', titulo: 'Enviei e não apareceu no caixa', alvo: 'barra', passos: [
      'Espere uns 10 segundos. O caixa procura pedidos novos sozinho.',
      'No computador do caixa, veja se o botão "Caixa" está vermelho na barra preta de baixo.',
      'Anote o número do pedido que apareceu no balcão e use "Buscar venda", no alto da tela do caixa.',
      'Não achou? Volte ao balcão e veja se a venda ainda está aberta lá. Não lance tudo de novo antes de conferir, para não duplicar.'] },
    { id: 'nota', titulo: 'A nota (NFC-e) não foi autorizada', passos: [
      'Não feche a janela do erro. Leia o motivo que o Bling mostra.',
      'Tire uma foto da janela com o número do pedido.',
      'Se o motivo for CPF ou CNPJ, confira o número com o cliente e corrija na aba "Cliente".',
      'Qualquer outro motivo: chame o responsável com a foto. Não faça outra venda igual para tentar de novo.'] },
    { id: 'impressao', titulo: 'A nota saiu, mas não imprimiu', alvo: 'barra', passos: [
      'Veja se a impressora está ligada, com papel e sem luz de erro.',
      'Se o Chrome abriu a janela de impressão, confirme nela.',
      'Na barra preta, "Imprimir auto" precisa estar vermelho no computador do caixa.',
      'A nota já vale mesmo sem o papel. Abra o pedido em "Buscar venda" e imprima de novo. Não emita outra.'] },
    { id: 'desistiu', titulo: 'O cliente desistiu da compra', alvo: 'excluir', passos: [
      'Confira se a venda na tela é mesmo a do cliente que desistiu.',
      'Clique em "Excluir venda". Só abrir uma nova deixa o pedido antigo pendurado no caixa.',
      'A nota já saiu? Não exclua. Chame o responsável, porque a nota precisa ser cancelada.'] },
    { id: 'travou', titulo: 'A tela travou ou ficou estranha', alvo: 'barra', passos: [
      'Anote o número do pedido, se já tiver um.',
      'Aperte F5 para recarregar a página.',
      'Procure o pedido pelo número em "Buscar venda" antes de lançar de novo.',
      'Continua ruim? Clique em "Tela normal" na barra preta. Volta a tela original do Bling e dá para vender. Depois avise o responsável.'] },
  ];
  const VOLTA = {
    balcao: [
      ['vendedor', 'Quem está vendendo', 'Digite 2 letras do seu nome e clique nele na lista. O campo fica verde.'],
      ['produto', 'Os produtos', 'Procure pelo código ou nome, confira a quantidade e insira. Repita para cada item.'],
      ['enviar', 'Enviar para o caixa', 'Terminou? Clique aqui. A tela pergunta quem compra e como vai pagar. Sem responder, a venda não vai.'],
      ['nova', 'Próxima venda', 'Depois de enviar, a tela já fica limpa para o próximo cliente. Não precisa apertar F5.'],
      ['barra', 'Travou?', 'Clique em Ajuda ou aperte F1 a qualquer momento.']],
    caixa: [
      ['barra', 'O pedido chega sozinho', 'O caixa apita quando o balcão envia. Clique no pedido na lateral direita para abrir.'],
      ['finalizar', 'Finalizar venda', 'Clique aqui e marque como o cliente pagou de verdade, mesmo que o balcão já tenha marcado.'],
      [null, 'A nota', 'Confira o resumo e feche o pedido. Quando a nota é autorizada, a janela fecha sozinha. Se der erro, ela fica aberta com o motivo.'],
      ['barra', 'Travou?', 'Clique em Ajuda ou aperte F1 a qualquer momento.']],
  };

  function abrirAjuda(id) {
    let p = $id('ae-ajuda');
    if (!p) { p = document.createElement('aside'); p.id = 'ae-ajuda'; p.className = 'ae-pdv-ui'; p.setAttribute('aria-label', 'Ajuda'); document.body.appendChild(p); p.addEventListener('click', cliqueAjuda); p.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') fecharAjuda(); if (e.key === 'F1') e.preventDefault(); }); }
    const t = TUTORIAIS.find((x) => x.id === id);
    p.innerHTML = '<header><h2>' + (t ? t.titulo : 'Onde você travou?') + '</h2><button type="button" data-h="fechar" aria-label="Fechar ajuda">✕</button></header>' + (t
      ? '<ol>' + t.passos.map((x) => '<li>' + x + '</li>').join('') + '</ol><footer>' + (t.alvo ? '<button type="button" class="ae-ok" data-h="mostrar" data-id="' + t.id + '">Mostrar na tela</button>' : '') + '<button type="button" data-h="lista">Outras dúvidas</button></footer>'
      : '<button type="button" class="ae-ok ae-volta" data-h="volta">Me ensine a fazer uma venda</button><ul>' + TUTORIAIS.filter((x) => !x.perfil || x.perfil === perfil).map((x) => '<li><button type="button" data-h="abrir" data-id="' + x.id + '">' + x.titulo + '</button></li>').join('') + '</ul>' +
        '<footer><button type="button" class="ae-link" data-h="diag">Copiar dados para o suporte</button></footer>');
    p.querySelector('button').focus();
  }
  function fecharAjuda() { const p = $id('ae-ajuda'); if (p) p.remove(); }
  function cliqueAjuda(e) {
    const b = e.target.closest('button'); if (!b) return;
    const h = b.dataset.h;
    if (h === 'fechar') fecharAjuda();
    if (h === 'lista') abrirAjuda();
    if (h === 'abrir') abrirAjuda(b.dataset.id);
    if (h === 'mostrar') { const t = TUTORIAIS.find((x) => x.id === b.dataset.id); fecharAjuda(); fecharConferencia(); passear([[t.alvo, t.titulo, t.passos[0]]]); }
    if (h === 'volta') { fecharAjuda(); passear(VOLTA[perfil]); }
    if (h === 'diag') copiarDiagnostico();
  }
  // destaca um ponto da tela por vez; não clica em nada pela pessoa
  function passear(passos, i = 0) {
    document.querySelectorAll('.ae-foco').forEach((x) => x.remove());
    if (i < 0 || i >= passos.length) return;
    const [alvo, titulo, texto] = passos[i];
    if (alvo === 'vendedor' || alvo === 'produto') { const aba = !visivel(alvos.produto()) && abaDoBling('Produto'); if (aba) aba.click(); }
    const el = alvo && alvos[alvo] && alvos[alvo]();
    const c = document.createElement('div'); c.className = 'ae-foco ae-pdv-ui'; c.tabIndex = -1;
    c.innerHTML = '<div class="ae-luz"></div><div class="ae-balao" role="dialog" aria-label="Tutorial"><b></b><p></p><footer><button type="button" data-v="sair">Sair</button>' +
      (i ? '<button type="button" data-v="antes">Voltar</button>' : '') + '<button type="button" class="ae-ok" data-v="depois">' + (i < passos.length - 1 ? 'Próximo' : 'Entendi') + '</button></footer></div>';
    c.querySelector('b').textContent = (passos.length > 1 ? (i + 1) + ' de ' + passos.length + ': ' : '') + titulo;
    c.querySelector('p').textContent = texto;
    document.body.appendChild(c);
    const luz = c.querySelector('.ae-luz'), balao = c.querySelector('.ae-balao');
    if (visivel(el)) {
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect(), h = balao.offsetHeight, w = balao.offsetWidth;
      Object.assign(luz.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px' });
      const topo = r.bottom + h + 24 < innerHeight ? r.bottom + 16 : r.top - h - 16;
      balao.style.top = Math.max(12, topo) + 'px';
      balao.style.left = Math.max(12, Math.min(r.left, innerWidth - w - 12)) + 'px';
    } else { luz.classList.add('ae-sem'); Object.assign(balao.style, { left: '50%', top: '40%', transform: 'translate(-50%,-50%)' }); }
    c.onclick = (e) => { const v = e.target.dataset.v; if (v) passear(passos, v === 'sair' ? -1 : v === 'antes' ? i - 1 : i + 1); };
    c.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') c.remove(); };
    c.querySelector('.ae-ok').focus();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'F1' && !desligado) { e.preventDefault(); abrirAjuda(); } }, true);

  // só a estrutura da tela (nomes de campos e formas), sem cliente, produto ou valor
  function copiarDiagnostico() {
    const chaves = (f) => { try { return Object.keys(f() || {}); } catch (e) { return []; } };
    const d = {
      versao: VERSAO, perfil, largura: innerWidth, altura: innerHeight, temItens: qtdItens() > 0, temVendedor: !!vendedorAtual(),
      campos: ['busca_produto', 'nome_vendedor', 'btn_finalizar_venda', 'btn_nova_venda', 'btn_cancelar_venda'].filter((x) => $id(x)),
      abas: ['Produto', 'Cliente', 'Pagamento'].filter((x) => abaDoBling(x)),
      formas: linhasForma().map((s) => ({ id: s.id, name: s.name, classe: s.className, opcoes: [...s.options].map((o) => o.text.trim()) })),
      estado: chaves(() => st().state), pagamento: chaves(() => st().state.paymentInfo),
    };
    const texto = JSON.stringify(d, null, 1);
    const feito = () => toast('Dados copiados. Cole na conversa com o suporte.', '#2E7D43');
    const falhou = () => { console.log('[AE PDV]', texto); toast('Não consegui copiar. Os dados estão no console (F12).', '#C8102E'); };
    try { navigator.clipboard.writeText(texto).then(feito, falhou); } catch (e) { falhou(); }
  }

  // ---------- barra de controle ----------
  function montarBarra() {
    if ($id('ae-pdv-barra')) return;
    const st0 = document.createElement('style'); st0.id = 'ae-pdv-css'; st0.textContent = CSS; document.head.appendChild(st0);
    const bar = document.createElement('div'); bar.id = 'ae-pdv-barra'; bar.className = 'ae-pdv-ui';
    bar.innerHTML = '<button data-a="ajuda" title="Tutoriais (F1)">Ajuda</button><button data-p="balcao">Balcão</button><button data-p="caixa">Caixa</button>' +
      '<button data-a="imp" title="Imprimir a NFC-e assim que for autorizada">Imprimir auto</button>' +
      '<button data-a="off" title="Mostra o Frente de Caixa original do Bling">Tela normal</button><span class="ae-st"></span>';
    document.body.appendChild(bar);
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.p) { perfil = b.dataset.p; gravar(K.perfil, perfil); location.reload(); return; }
      if (b.dataset.a === 'ajuda') { abrirAjuda(); return; }
      if (b.dataset.a === 'imp') { autoImprimir = !autoImprimir; gravar(K.autoImprimir, autoImprimir ? '1' : '0'); pintarBarra(); return; }
      if (b.dataset.a === 'off') { desligado = !desligado; gravar(K.desligado, desligado ? '1' : '0'); location.reload(); }
    });
    pintarBarra();
    setInterval(() => {
      const s = bar.querySelector('.ae-st');
      if (desligado) { s.textContent = 'script desligado'; return; }
      const seg = ultimaAtualizacao ? Math.round((Date.now() - ultimaAtualizacao) / 1000) : null;
      s.textContent = seg === null ? '' : 'atualizado há ' + seg + ' s';
    }, 1000);
  }
  function pintarBarra() {
    const bar = $id('ae-pdv-barra'); if (!bar) return;
    bar.querySelectorAll('[data-p]').forEach((b) => b.classList.toggle('ativo', !desligado && b.dataset.p === perfil));
    bar.querySelector('[data-a="imp"]').classList.toggle('ativo', !desligado && autoImprimir);
    bar.querySelector('[data-a="ajuda"]').hidden = desligado;
    bar.querySelector('[data-a="off"]').textContent = desligado ? 'Ligar script' : 'Tela normal';
  }

  // ---------- início ----------
  async function iniciar() {
    for (let i = 0; i < 60 && !(fc() && st() && $id('busca_produto')); i++) await esperar(500);
    montarBarra();
    if (!fc() || !st()) return; // layout do Bling mudou: não mexe em nada
    if (desligado) return;
    document.body.classList.add('ae-pdv-on');
    new MutationObserver(vigiarNfce).observe(document.body, { childList: true, subtree: true });
    ligarAtualizacao();
    atualizarPedidos();
  }
  iniciar();
})();
