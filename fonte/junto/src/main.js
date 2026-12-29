(function () {
  'use strict';

  // ---------- configuração ----------
  const VERSAO = '/*VERSAO*/';
  const CFG = {
    atualizarCaixaSeg: 8,      // de quantos em quantos segundos o caixa procura pedidos novos
    atualizarBalcaoSeg: 20,    // idem no balcão
    fecharNfceSeg: 4,          // depois da NFC-e autorizada, fecha a janela em X segundos
  };
  const K = { perfil: 'ae-pdv-perfil', desligado: 'ae-pdv4-desligado', autoImprimir: 'ae-pdv-auto-imprimir' };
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
  const CSS = `/*CSS*/`;

  // ---------- avisos ----------
  const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  function toast(msg, cor = '#2E7D43', ms = 5000, ajuda = '') {
    let t = $id('ae-pdv-toast');
    if (!t) { t = document.createElement('div'); t.id = 'ae-pdv-toast'; t.className = 'ae-pdv-ui'; t.setAttribute('role', 'status'); t.onclick = (e) => { t.style.display = 'none'; if (e.target.dataset.ajuda) AE.abrirAjuda(e.target.dataset.ajuda); }; document.body.appendChild(t); }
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
    if (desligado || AE.enviando || !fc() || !st()) return; // durante o envio, só a ponte fala com o Bling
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
  }

  // ---------- 3) vendedor da venda aberta no Bling (para o suporte) ----------
  function vendedorAtual() {
    try { return (st().state.paymentInfo && st().state.paymentInfo.nomeVendedor) || ''; } catch (e) { return ''; }
  }

  // ---------- 4) caixa: Finalizar venda passa antes pela conferência do pagamento ----------
  setInterval(() => { if (perfil === 'caixa' && !desligado) acompanharVenda(); }, 1500);
  document.addEventListener('click', (ev) => {
    if (desligado || perfil !== 'caixa' || liberado || !fc() || !st() || !qtdItens()) return;
    const alvo = ev.target.closest('#btn_finalizar_venda'); if (!alvo) return;
    ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation();
    conferirVenda(alvo.id);
  }, true);

  // ---------- 5) conferência antes de finalizar: forma de pagamento ----------
  // O Bling já deixa a primeira forma da lista marcada em toda venda, então "ter uma forma na tela" não prova que alguém escolheu.
  // Por isso a escolha é sempre um clique do funcionário, aqui.
  const venda = { numero: '', itens: 0, forma: null }; // forma: { modo: 'unica' | 'dividida' | 'manual', valor, nome }
  const travas = {};
  function numeroPedido() { const m = (document.body.textContent || '').match(/Venda\s*-\s*Pedido\s*(\d+)/); return m ? m[1] : ''; }
  function qtdItens() { try { return (st().state.items || []).length; } catch (e) { return 0; } }
  function zerarVenda() { venda.forma = null; Object.keys(travas).forEach((k) => delete travas[k]); }
  // a próxima venda pode começar em menos de um segundo: a escolha da anterior não pode passar para ela
  setInterval(() => { if (!desligado && !qtdItens() && venda.forma) zerarVenda(); }, 250);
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
    if (travas[causa] >= 2) AE.abrirAjuda(causa);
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
    const formas = linhas.length ? ordenarFormas([...linhas[0].options]
      .map((o) => ({ valor: o.value, nome: o.text.trim() }))
      .filter((o) => o.nome && o.valor !== '' && o.valor !== '0' && !/^selecion/i.test(o.nome))) : [];
    const botoes = formas.slice(0, 8), resto = formas.slice(8);
    let manual = !formas.length;
    let forma = venda.forma && (venda.forma.modo === 'manual' ? null : venda.forma);

    const fundo = document.createElement('div');
    fundo.id = 'ae-conferir'; fundo.className = 'ae-pdv-ui';
    fundo.innerHTML = `<div class="ae-cx" role="dialog" aria-modal="true" aria-labelledby="ae-cx-t" tabindex="-1">
      <h2 id="ae-cx-t">Antes de finalizar</h2>
      <section><h3>Como o cliente pagou?</h3>
        <p class="ae-dica"></p><div class="ae-op ae-formas"></div></section>
      <p class="ae-erro" role="alert"></p>
      <footer><button type="button" class="ae-link" data-a="ajuda">Estou em dúvida</button>
        <button type="button" data-a="voltar">Voltar</button>
        <button type="button" class="ae-ok" data-a="ok">Continuar</button></footer></div>`;
    document.body.appendChild(fundo);
    const q = (s) => fundo.querySelector(s);
    const erro = (t) => { q('.ae-erro').textContent = t; };

    function pintar() {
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
      if (!forma) { erro('Falta escolher a forma de pagamento.'); return; }
      if (forma.modo === 'dividida') {
        const nomes = linhasForma().map(nomeOpcao);
        if (new Set(nomes).size < 2) {
          venda.forma = forma; fecharConferencia(); AE.abrirAjuda('duas-formas');
          toast('Monte as duas linhas na aba Pagamento e depois clique de novo em <b>Finalizar venda</b>.', '#8A5A00', 9000);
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
      if (b.dataset.a === 'voltar') fecharConferencia();
      if (b.dataset.a === 'ajuda') AE.abrirAjuda('pagamento');
      if (b.dataset.a === 'ok') confirmar();
    });
    // os atalhos do Bling não podem disparar com esta janela aberta
    fundo.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'F1') { e.preventDefault(); AE.abrirAjuda('pagamento'); }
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
    if (desligado || perfil !== 'caixa') return;
    const b = ev.target.closest('button, a, [role="button"]');
    if (!b || b.closest('.ae-pdv-ui') || !/^fechar pedido$/i.test((b.textContent || '').trim())) return;
    acompanharVenda();
    if (!venda.itens) return;
    if (venda.forma) { setTimeout(zerarVenda, 0); return; } // vale para um fechamento só
    ev.preventDefault(); ev.stopImmediatePropagation();
    travou('pagamento', 'Falta a <b>forma de pagamento</b>. Clique em Cancelar neste resumo e depois em <b>Finalizar venda</b>.');
  }, true);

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
  function alternarTela() { desligado = !desligado; gravar(K.desligado, desligado ? '1' : '0'); location.reload(); }
  AE.versao = VERSAO; AE.modo = perfil; AE.ajudaDesligada = desligado; AE.diagnostico = copiarDiagnostico;
  function montarBarra() {
    if ($id('ae-pdv-barra')) return;
    const st0 = document.createElement('style'); st0.id = 'ae-pdv-css'; st0.textContent = CSS; document.head.appendChild(st0);
    const bar = document.createElement('div'); bar.id = 'ae-pdv-barra'; bar.dataset.v4 = '1'; bar.className = 'ae-pdv-ui';
    bar.innerHTML = '<button data-a="ajuda" title="Tutoriais (F1)">Ajuda</button><button data-p="balcao">Balcão</button><button data-p="caixa">Caixa</button>' +
      '<button data-a="imp" title="Imprimir a NFC-e assim que for autorizada">Imprimir auto</button>' +
      '<button data-a="off" title="Mostra o Frente de Caixa original do Bling">Tela normal</button><span class="ae-st"></span>';
    document.body.appendChild(bar);
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.p) { perfil = b.dataset.p; gravar(K.perfil, perfil); location.reload(); return; }
      if (b.dataset.a === 'ajuda') { AE.abrirAjuda(); return; }
      if (b.dataset.a === 'imp') { autoImprimir = !autoImprimir; gravar(K.autoImprimir, autoImprimir ? '1' : '0'); pintarBarra(); return; }
      if (b.dataset.a === 'off') { alternarTela(); }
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
  // dois scripts ao mesmo tempo gravariam a mesma venda duas vezes: se o 3.0.3 estiver ligado, este sai de cena
  const outroScript = () => { const b = $id('ae-pdv-barra'); return !!(b && !b.dataset.v4) || !!$id('ae-vendedor-topo') || !!$id('ae-enviar-caixa') || !!$id('ae-beta-barra'); };
  function pararPorConflito() {
    if ($id('ae-conflito')) return;
    desligado = true; AE.ajudaDesligada = true;
    document.querySelectorAll('.ae-app,#ae-ajuda,.ae-foco,#ae-piloto,#ae-pdv-barra[data-v4]').forEach((x) => x.remove());
    const e = document.createElement('div'); e.id = 'ae-conflito'; e.setAttribute('role', 'alert');
    e.textContent = 'Há outro script do Frente de Caixa ligado (o 3.0.3 ou o BETA). No Tampermonkey, deixe só este ligado e aperte F5. Até lá, a tela nova não abre.';
    e.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:99999;max-width:560px;padding:14px 20px;border-radius:9px;background:#C8102E;color:#fff;font:700 16px/1.4 Inter,system-ui,sans-serif';
    document.body.append(e);
  }
  async function iniciar() {
    // página de propostas: só confere se veio um orçamento do Frente de Caixa; sem isso, não faz nada
    if (/orcamentos\.php/.test(location.pathname)) {
      AE.ajudaDesligada = true; // aqui o F1 é do navegador
      if (desligado || perfil !== 'balcao') return;
      const e = document.createElement('style'); e.id = 'ae-orcamento-css'; e.textContent = `/*CSS_ORCAMENTO*/`; document.head.append(e);
      AE.orcamentoBling.iniciar(); return;
    }
    for (let i = 0; i < 60 && !(fc() && st() && $id('busca_produto')); i++) await esperar(500);
    await esperar(600); // dá tempo de o outro script, se houver, aparecer
    if (outroScript()) { pararPorConflito(); return; }
    montarBarra();
    const vigia = setInterval(() => { if (outroScript()) { clearInterval(vigia); pararPorConflito(); } }, 1000);
    if (!fc() || !st()) return; // layout do Bling mudou: não mexe em nada
    if (desligado) return;
    document.body.classList.add('ae-pdv-on');
    new MutationObserver(vigiarNfce).observe(document.body, { childList: true, subtree: true });
    ligarAtualizacao();
    atualizarPedidos();
    if (perfil === 'balcao') { document.body.classList.add('ae-balcao-on'); 
      const faixa = AE.faixaPiloto && AE.faixaPiloto(); if (faixa) document.body.append(faixa);
      AE.iniciar(document.body, { telaNormal: alternarTela, sobre: 'div.container-painel-base', folga: faixa ? 44 : 0,
        aoEncaixar: (r) => { if (faixa) faixa.style.cssText = r ? 'top:' + Math.round(r.top) + 'px;left:' + Math.round(r.left) + 'px;right:' + Math.round(document.documentElement.clientWidth - r.right) + 'px' : ''; } });
    }
  }
  iniciar();
})();
