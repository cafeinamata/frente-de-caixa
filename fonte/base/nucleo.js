// Núcleo do Frente de Caixa: guarda a venda, troca de tela e chama o Bling. Dono: thread diretor.
(function (raiz) {
  'use strict';
  const telas = {}, ajudas = [], bling = {};
  const ORDEM = { venda: ['inicio', 'produtos', 'pagamento'], orcamento: ['inicio', 'produtos', 'proposta'] };
  const GUARDA = 'ae-pdv-venda', ULTIMO = 'ae-pdv-ultimo';

  // ---------- diário do envio: sobrevive a F5 e vale para todas as guias deste computador ----------
  // { [venda.id]: { estado: 'escrevendo' | 'salvando' | 'enviado', numero, antes: [pedidos que já existiam], avisado, em } }
  const DIARIO = 'ae-pdv-envios';
  const lerDiario = () => { try { return JSON.parse(localStorage.getItem(DIARIO)) || {}; } catch (e) { return {}; } };
  const envios = {
    ler: (id) => lerDiario()[id] || null,
    doNumero: (numero) => Object.values(lerDiario()).find((r) => r.numero && r.numero === String(numero)) || null,
    anotar(id, dados) {
      const d = lerDiario(); d[id] = { ...d[id], ...dados, em: Date.now() };
      const ficam = Object.entries(d).sort((a, b) => b[1].em - a[1].em).slice(0, 60);
      try { localStorage.setItem(DIARIO, JSON.stringify(Object.fromEntries(ficam))); } catch (e) { /* sem storage: fica só a memória da página */ }
    },
  };

  const novaVenda = () => ({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 10), // identifica a venda no diário do envio
    tipo: 'venda',          // 'venda' | 'orcamento'
    vendedor: null,         // { id, nome }
    cliente: null,          // { tipo: 'consumidor' | 'cadastrado', id, nome, documento, telefone }
    itens: [],              // { idProduto, codigo, nome, unidade, preco (centavos), qtd, estoque (número ou null) }
    desconto: { tipo: 'valor', valor: 0 }, // 'pct': valor em % (5 = 5%) | 'valor': centavos
    liberacao: null,        // { retrato, pct, em }: senha do gerente para passar do limite de desconto; só a tela 2 mexe
    pagamento: null,        // { parcelas: [{ forma: { id, nome }, valor (centavos), dias }], recebidoDinheiro (centavos) }
    proposta: null,         // { validadeDias, observacao, pagamentoTexto }
    numero: '',             // número que o Bling devolveu
    gravando: false,        // true enquanto o Bling está sendo escrito
  });

  // ---------- dinheiro: sempre centavos inteiros; esta é a única conta de total ----------
  const linha = (i) => Math.round(Number((i.preco * i.qtd).toPrecision(12)));
  function totais(v) {
    const subtotal = v.itens.reduce((s, i) => s + linha(i), 0);
    const d = v.desconto || { tipo: 'valor', valor: 0 };
    const desconto = Math.max(0, Math.min(subtotal, d.tipo === 'pct' ? Math.round(Number((subtotal * d.valor / 100).toPrecision(12))) : d.valor));
    return { subtotal, desconto, total: subtotal - desconto };
  }
  const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  function centavos(texto) { // '1.234,56' | '12,5' | '12' -> centavos; NaN se não for número
    const t = String(texto).replace(/[R$\s]/g, '');
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)) return NaN;
    return Math.round(parseFloat(t.replace(/\./g, '').replace(',', '.')) * 100);
  }

  // cria elemento sem innerHTML: nome de cliente e de produto é texto, nunca HTML
  function el(tag, props = {}, ...filhos) {
    const e = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
      if (v === undefined || v === null || v === false) return;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
    });
    e.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
    return e;
  }

  // ---------- aplicativo ----------
  function iniciar(onde, opcoes = {}) {
    let venda = novaVenda(), atual = null, ocupado = false, assinatura = '', travas = {}, limpando = 0, pediuLimpar = 0;
    const cab = el('header', { class: 'ae-cab' }), corpo = el('main', { class: 'ae-corpo', tabIndex: -1 }), pe = el('footer', { class: 'ae-pe' });
    const aviso = el('p', { class: 'ae-aviso', role: 'alert' });
    const caixa = el('div', { class: 'ae-app ae-pdv-ui' }, cab, corpo, aviso, pe);
    onde.append(caixa);
    // no Bling, a tela fica só sobre o painel "Venda": menu e lista de pedidos continuam à vista
    // opcoes.sobre = seletor do painel; opcoes.folga = altura reservada no alto. Painel ausente ou pequeno: página inteira
    let coberto = null; // o que a nossa tela tampa: o painel "Venda" ou a página inteira
    function encaixar() {
      if (!caixa.isConnected) { window.removeEventListener('resize', encaixar); if (olho) olho.disconnect(); return; }
      const p = document.querySelector(opcoes.sobre), r = p && p.getBoundingClientRect(), d = document.documentElement;
      const cabe = r && r.width >= 860 && r.height >= 440 && r.top >= 0 && r.bottom <= innerHeight + 1;
      coberto = cabe ? p : document.body;
      caixa.style.inset = cabe ? [r.top + (opcoes.folga || 0), d.clientWidth - r.right, innerHeight - r.bottom, r.left].map((x) => Math.max(0, Math.round(x)) + 'px').join(' ') : '';
      if (opcoes.aoEncaixar) opcoes.aoEncaixar(cabe ? r : null);
    }
    const olho = opcoes.sobre && window.ResizeObserver ? new ResizeObserver(encaixar) : null;
    if (opcoes.sobre) { const p = document.querySelector(opcoes.sobre); if (olho && p) olho.observe(p); window.addEventListener('resize', encaixar); encaixar(); }
    // atalhos do Bling não disparam por baixo da nossa tela
    caixa.addEventListener('keydown', (e) => { if (e.key !== 'F1') e.stopPropagation(); });

    // Tecla e clique que caem fora da nossa tela chegariam aos atalhos do Bling (finalizar, excluir, nova venda).
    // Só vale para gente: o que as pontes fazem não é isTrusted.
    const NOSSO = '.ae-pdv-ui, #ae-piloto, #ae-guia';
    const dentro = (e, sel) => !!(e.target.closest && e.target.closest(sel));
    const parar = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    function tecla(e) {
      if (!caixa.isConnected) { soltar(); return; }
      if (!e.isTrusted || ['F1', 'F11', 'F12', 'Tab', 'Shift'].includes(e.key)) return;
      if (ocupado) { if (!dentro(e, '.ui-dialog')) parar(e); return; } // inclui o F5: recarregar no meio deixa o pedido pela metade
      if (e.key === 'Enter' && e.repeat && dentro(e, 'button')) { parar(e); return; } // Enter segurado não atravessa as telas
      if (dentro(e, NOSSO)) return;
      const campo = dentro(e, 'input, textarea, select, [contenteditable="true"]'), funcao = /^F\d+$/.test(e.key) && e.key !== 'F5';
      if (funcao) parar(e); else if (!campo || e.altKey || e.ctrlKey || e.metaKey) e.stopImmediatePropagation(); // copiar e colar continuam: são do navegador
    }
    function clique(e) {
      if (!caixa.isConnected) { soltar(); return; }
      if (e.isTrusted && ocupado && !dentro(e, NOSSO + ', .ui-dialog')) parar(e);
    }
    // o Bling pode pôr o cursor em um campo que está tampado; o leitor de código digitaria por baixo
    function foco(e) {
      if (!caixa.isConnected) { soltar(); return; }
      if (!opcoes.sobre || ocupado || !coberto || !coberto.contains(e.target) || dentro(e, NOSSO + ', .ui-dialog')) return;
      setTimeout(() => { if (!ocupado && caixa.isConnected && coberto.contains(document.activeElement) && !document.activeElement.closest(NOSSO + ', .ui-dialog')) corpo.focus(); }, 0);
    }
    function sair(e) { if (caixa.isConnected && ocupado && venda.tipo === 'venda') { e.preventDefault(); e.returnValue = ''; } }
    const ESCUTAS = [['keydown', tecla], ['keypress', tecla], ['keyup', tecla], ['pointerdown', clique], ['mousedown', clique], ['click', clique], ['focusin', foco]];
    const soltar = () => { ESCUTAS.forEach(([t, f]) => window.removeEventListener(t, f, true)); window.removeEventListener('beforeunload', sair); };
    ESCUTAS.forEach(([t, f]) => window.addEventListener(t, f, true)); window.addEventListener('beforeunload', sair);

    const guardar = () => { try { sessionStorage.setItem(GUARDA, JSON.stringify({ venda, tela: atual })); } catch (e) { /* sem storage */ } };
    const passos = () => ORDEM[venda.tipo];
    const rotuloLimpar = () => (venda.tipo === 'orcamento' ? 'Limpar orçamento' : 'Limpar venda');
    const oQue = () => (venda.tipo === 'orcamento' ? 'o orçamento' : 'o pedido');
    const app = {
      get venda() { return venda; },
      // chamar depois de TODA alteração na venda
      mudou() {
        const nova = JSON.stringify([venda.itens.map((i) => [i.idProduto, i.qtd, i.preco]), venda.desconto]);
        if (assinatura && nova !== assinatura) venda.pagamento = null; // mudou o total: pagamento antigo não vale
        assinatura = nova;
        if (venda.tipo === 'orcamento') venda.pagamento = null;
        guardar(); pintar();
      },
      // acao: { texto, fazer }, para uma decisão que não pode ser o mesmo botão de sempre
      avisar(msg, tipo = 'erro', ajuda, acao) {
        aviso.textContent = msg || ''; aviso.dataset.tipo = tipo;
        if (msg && ajuda) aviso.append(' ', el('button', { type: 'button', onclick: () => app.ajuda(ajuda) }, 'Ver como faz'));
        if (msg && acao) aviso.append(' ', el('button', { type: 'button', id: 'ae-acao', onclick: acao.fazer }, acao.texto));
      },
      ajuda(id) { const f = opcoes.abrirAjuda || raiz.AE.abrirAjuda; if (f) f(id); },
      irPara, avancar, voltar, novaVenda: recomecar,
    };

    function pintar() {
      const t = totais(venda), lista = passos(), n = lista.indexOf(atual), tela = telas[atual];
      caixa.dataset.tipo = venda.tipo;
      cab.replaceChildren(
        el('ol', { class: 'ae-passos' }, lista.map((id, i) => el('li', { 'aria-current': i === n ? 'step' : null, class: i < n ? 'ae-feito' : '' }, (telas[id] || {}).titulo || id))),
        el('div', { class: 'ae-resumo' }, el('span', {}, [venda.vendedor && venda.vendedor.nome, venda.cliente && venda.cliente.nome].filter(Boolean).join(' · ')), el('strong', {}, reais(t.total))));
      const rotulo = tela && tela.rotulo ? tela.rotulo(venda) : 'Continuar';
      pe.replaceChildren(...[
        el('button', { type: 'button', onclick: () => app.ajuda() }, 'Ajuda (F1)'),
        opcoes.telaNormal && el('button', { type: 'button', disabled: ocupado, onclick: opcoes.telaNormal }, 'Tela normal do Bling'),
        (n > 0 || venda.vendedor || venda.itens.length > 0) && el('button', { type: 'button', id: 'ae-limpar', disabled: ocupado, onclick: limpar }, limpando ? 'Limpar mesmo?' : rotuloLimpar()),
        el('span', { class: 'ae-espaco' }),
        n > 0 && el('button', { type: 'button', disabled: ocupado, onclick: voltar }, 'Voltar'),
        el('button', { type: 'button', class: 'ae-ok', id: 'ae-avancar', disabled: ocupado, onclick: avancar }, ocupado ? 'Aguarde…' : rotulo)].filter(Boolean));
    }
    function irPara(id) {
      if (ocupado || !passos().includes(id)) return;
      const velha = telas[atual]; if (velha && velha.desmontar) velha.desmontar();
      atual = id; raiz.AE.atual = id; corpo.replaceChildren(); app.avisar('');
      if (telas[id]) telas[id].montar(corpo, venda, bling, app); else corpo.append(el('p', {}, 'Tela "' + id + '" ainda não entregue.'));
      guardar(); pintar(); corpo.scrollTop = 0;
      if (!corpo.contains(document.activeElement)) corpo.focus();
    }
    function voltar() { const i = passos().indexOf(atual); if (i > 0) irPara(passos()[i - 1]); }
    // devolve true se a tela está certa; senão mostra o primeiro problema
    function conferir(id) {
      const p = (telas[id] && telas[id].validar ? telas[id].validar(venda) : [])[0];
      if (!p) return true;
      if (id !== atual) irPara(id);
      const prob = typeof p === 'string' ? { msg: p } : p;
      app.avisar(prob.msg, 'erro', prob.ajuda);
      const alvo = prob.foco && corpo.querySelector(prob.foco); if (alvo) alvo.focus();
      // parou duas vezes seguidas no mesmo ponto: o tutorial abre sozinho
      if (prob.ajuda && (travas[prob.ajuda] = (travas[prob.ajuda] || 0) + 1) === 2) app.ajuda(prob.ajuda);
      return false;
    }
    // o Bling pode nunca responder; o envio talvez tenha chegado, então pede para conferir em vez de dizer que falhou
    const semResposta = () => new Promise((ok) => setTimeout(() => ok({ ok: false, msg: 'O Bling demorou demais. Procure ' + oQue() + ' no Bling antes de enviar de novo, para não duplicar.' }), opcoes.limiteMs || 110000));
    async function avancar(e) {
      if (ocupado) return;
      if (e && e.detail > 1) return; // segundo clique de um clique duplo: a tela já mudou debaixo do mouse
      if (raiz.AE.fecharAjuda) raiz.AE.fecharAjuda();
      app.avisar('');
      const lista = passos(), i = lista.indexOf(atual);
      if (i < lista.length - 1) { if (conferir(atual)) irPara(lista[i + 1]); return; }
      if (!lista.every(conferir)) return; // confere todas de novo antes de gravar
      ocupado = true; raiz.AE.enviando = true; venda.gravando = true; guardar(); pintar(); corpo.focus();
      let r;
      try { r = await Promise.race([telas[atual].concluir(venda, bling, app), semResposta()]); } catch (e) { r = { ok: false, msg: (e && e.message) || 'O Bling não respondeu. Confira o pedido antes de tentar de novo.' }; }
      ocupado = false; raiz.AE.enviando = false; venda.gravando = false;
      if (r && r.ok) {
        venda.numero = r.numero || '';
        if (r.ficar) { guardar(); pintar(); return; }
        if (r.numero) try { sessionStorage.setItem(ULTIMO, JSON.stringify({ numero: r.numero, em: Date.now() })); } catch (x) { /* só o aviso depois do F5 se perde */ }
        recomecar(); app.avisar(r.msg || 'Pronto.', 'certo');
      } else { guardar(); pintar(); app.avisar((r && r.msg) || 'Não foi salvo. A venda continua na tela.', 'erro', r && r.ajuda, r && r.acao); }
    }
    // cliente desistiu: pede um segundo clique em até 4 segundos
    function limpar() {
      if (limpando) { if (Date.now() - pediuLimpar > 600) recomecar(); return; } // clique duplo sem querer não apaga
      pediuLimpar = Date.now();
      limpando = setTimeout(() => { limpando = 0; const b = pe.querySelector('#ae-limpar'); if (b) b.textContent = rotuloLimpar(); }, 4000);
      pe.querySelector('#ae-limpar').textContent = 'Limpar mesmo?';
    }
    function recomecar() { clearTimeout(limpando); limpando = 0; ocupado = false; venda = novaVenda(); assinatura = ''; travas = {}; irPara('inicio'); }

    let salvo = null;
    try { salvo = JSON.parse(sessionStorage.getItem(GUARDA)); } catch (e) { /* começa vazio */ }
    if (salvo && salvo.venda && salvo.venda.itens) {
      venda = Object.assign(novaVenda(), salvo.venda);
      const cortado = venda.gravando; venda.gravando = false;
      assinatura = JSON.stringify([venda.itens.map((i) => [i.idProduto, i.qtd, i.preco]), venda.desconto]);
      irPara(passos().includes(salvo.tela) ? salvo.tela : 'inicio');
      if (cortado) app.avisar('A página recarregou no meio do envio. Procure ' + oQue() + ' no Bling antes de enviar de novo, para não duplicar.', 'erro');
    } else irPara('inicio');
    // recarregou logo depois de enviar: a tela volta vazia, e sem o número pareceria que nada foi
    try { const u = JSON.parse(sessionStorage.getItem(ULTIMO)); if (u && Date.now() - u.em < 120000 && !venda.vendedor && !venda.itens.length) app.avisar('O último pedido enviado para o caixa foi o ' + u.numero + '.', 'certo'); } catch (e) { /* nada guardado */ }
    return app;
  }

  // coluna da direita, igual à lista de produtos do Bling; a tela 2 desenha a dela, com quantidade e lixeira
  function tabela(venda) {
    const n = (c) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }), td = (t) => el('td', { class: 'ae-num' }, t), th = (t) => el('th', { class: 'ae-num' }, t);
    return el('div', { class: 'ae-dir', tabIndex: 0, role: 'region', 'aria-label': 'Produtos' }, !venda.itens.length ? el('p', { class: 'ae-vazio' }, 'Os produtos aparecem aqui') : el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Produto'), th('Qtde.'), th('Preço'), th('Sub Total'))),
      el('tbody', {}, venda.itens.map((i) => el('tr', {}, el('td', {}, (i.codigo ? i.codigo + ' - ' : '') + i.nome), td(i.qtd.toLocaleString('pt-BR', { minimumFractionDigits: 2 })), td(n(i.preco)), td(n(linha(i))))))));
  }

  raiz.AE = { iniciar, tabela, el, reais, centavos, linha, totais, novaVenda, telas, ajudas, bling, envios, enviando: false,
    tela(t) { telas[t.id] = t; }, ponte(f) { Object.assign(bling, f); }, ajuda(lista) { ajudas.push(...lista.map((a) => ({ tela: raiz.AE.secao, ...a }))); },
    atual: '', secao: '' }; // atual: tela aberta; secao: de que tela é o ajuda.js que está carregando
})(typeof window !== 'undefined' ? window : globalThis);
