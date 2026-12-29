// ==UserScript==
// @name         América Elétrica – Frente de Caixa (Bling)
// @namespace    americaeletrica
// @version      3.0.3
// @description  Frente de Caixa do Bling mais simples: vendedor primeiro, pedidos do balcão aparecem sozinhos no caixa (sem F5) e a NFC-e autorizada já imprime e libera a próxima venda.
// @match        https://www.bling.com.br/pdv.php*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ---------- configuração ----------
  const CFG = {
    atualizarCaixaSeg: 8,      // de quantos em quantos segundos o caixa procura pedidos novos
    atualizarBalcaoSeg: 20,    // idem no balcão
    fecharNfceSeg: 4,          // depois da NFC-e autorizada, fecha a janela em X segundos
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
  `;

  // ---------- avisos ----------
  function toast(msg, cor = '#2E7D43', ms = 5000) {
    let t = $id('ae-pdv-toast');
    if (!t) { t = document.createElement('div'); t.id = 'ae-pdv-toast'; t.onclick = () => { t.style.display = 'none'; }; document.body.appendChild(t); }
    t.innerHTML = msg; t.style.background = cor; t.style.display = 'block';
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
  function dialogoAberto() { return [...document.querySelectorAll('.ui-dialog')].some(visivel); }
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
      const txt = novos.map((p) => 'Pedido ' + p.numeroPedido + (p.cliente && p.cliente.nome ? ' – ' + p.cliente.nome : '')).join('<br>');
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
        toast('A NFC-e <b>não</b> foi autorizada. Leia o motivo na janela antes de fechar e chame o responsável.', '#C8102E', 0);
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
  setInterval(() => { if (!desligado) { montarVendedorTopo(); atualizarVendedorTopo(); montarBotaoEnviar(); } }, 1500);

  // sem vendedor, não deixa ir para Pagamento/Finalizar: avisa e leva para o campo do topo
  document.addEventListener('click', (ev) => {
    if (desligado || perfil !== 'balcao') return;
    const alvo = ev.target.closest('#btn_finalizar_venda, #ae-enviar-caixa, [class*="step"], [class*="tab"]');
    if (!alvo) return;
    const ehPagamento = alvo.id === 'btn_finalizar_venda' || alvo.id === 'ae-enviar-caixa' || /pagamento/i.test(alvo.innerText || '');
    if (!ehPagamento || vendedorAtual()) return;
    ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation();
    toast('Escolha o <b>vendedor</b> primeiro (campo vermelho no topo).', '#C8102E');
    const inp = $id('ae-vendedor-input'); if (inp) inp.focus();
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
      const num = (document.body.innerText.match(/Pedido\s+(\d+)/) || [])[1];
      const nova = $id('btn_nova_venda'); if (nova) nova.click();
      toast('Pedido ' + (num || '') + ' enviado para o caixa. Tela pronta para a próxima venda.', '#2E7D43', 6000);
      await esperar(600); prontoProximaVenda();
    } catch (e) {
      toast('O Bling não salvou o pedido. Confira a mensagem na tela.', '#C8102E', 8000);
    } finally {
      if (b) { b.disabled = false; b.textContent = 'Enviar para o caixa'; }
    }
  }

  // ---------- barra de controle ----------
  function montarBarra() {
    if ($id('ae-pdv-barra')) return;
    const st0 = document.createElement('style'); st0.id = 'ae-pdv-css'; st0.textContent = CSS; document.head.appendChild(st0);
    const bar = document.createElement('div'); bar.id = 'ae-pdv-barra';
    bar.innerHTML = '<button data-p="balcao">Balcão</button><button data-p="caixa">Caixa</button>' +
      '<button data-a="imp" title="Imprimir a NFC-e assim que for autorizada">Imprimir auto</button>' +
      '<button data-a="off" title="Mostra o Frente de Caixa original do Bling">Tela normal</button><span class="ae-st"></span>';
    document.body.appendChild(bar);
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.p) { perfil = b.dataset.p; gravar(K.perfil, perfil); location.reload(); return; }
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
