// ==UserScript==
// @name         BETA Frente de Caixa América (só teste, não grava)
// @namespace    americaeletrica-beta
// @version      4.0.0-beta.3
// @description  Telas novas do balcão com dados de exemplo, para experimentar. Não grava no Bling, não chega ao caixa e não emite nota. Funciona ao lado do script 3.0.3.
// @match        https://www.bling.com.br/pdv.php*
// @match        https://www.bling.com.br/orcamentos.php*
// @run-at       document-idle
// @grant        none
// ==/UserScript==
// Núcleo do Frente de Caixa: guarda a venda, troca de tela e chama o Bling. Dono: thread diretor.
(function (raiz) {
  'use strict';
  const telas = {}, ajudas = [], bling = {};
  const ORDEM = { venda: ['inicio', 'produtos', 'pagamento'], orcamento: ['inicio', 'produtos', 'proposta'] };
  const GUARDA = 'ae-beta-venda';

  const novaVenda = () => ({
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
    function encaixar() {
      if (!caixa.isConnected) { window.removeEventListener('resize', encaixar); if (olho) olho.disconnect(); return; }
      const p = document.querySelector(opcoes.sobre), r = p && p.getBoundingClientRect(), d = document.documentElement;
      const cabe = r && r.width >= 860 && r.height >= 440 && r.top >= 0 && r.bottom <= innerHeight + 1;
      caixa.style.inset = cabe ? [r.top + (opcoes.folga || 0), d.clientWidth - r.right, innerHeight - r.bottom, r.left].map((x) => Math.max(0, Math.round(x)) + 'px').join(' ') : '';
      if (opcoes.aoEncaixar) opcoes.aoEncaixar(cabe ? r : null);
    }
    const olho = opcoes.sobre && window.ResizeObserver ? new ResizeObserver(encaixar) : null;
    if (opcoes.sobre) { const p = document.querySelector(opcoes.sobre); if (olho && p) olho.observe(p); window.addEventListener('resize', encaixar); encaixar(); }
    // atalhos do Bling não disparam por baixo da nossa tela
    caixa.addEventListener('keydown', (e) => { if (e.key !== 'F1') e.stopPropagation(); });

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
      avisar(msg, tipo = 'erro', ajuda) {
        aviso.textContent = msg || ''; aviso.dataset.tipo = tipo;
        if (msg && ajuda) aviso.append(' ', el('button', { type: 'button', onclick: () => app.ajuda(ajuda) }, 'Ver como faz'));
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
        opcoes.telaNormal && el('button', { type: 'button', onclick: opcoes.telaNormal }, 'Tela normal do Bling'),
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
    const semResposta = () => new Promise((ok) => setTimeout(() => ok({ ok: false, msg: 'O Bling demorou demais. Procure ' + oQue() + ' no Bling antes de enviar de novo, para não duplicar.' }), opcoes.limiteMs || 60000));
    async function avancar() {
      if (ocupado) return;
      if (raiz.AE.fecharAjuda) raiz.AE.fecharAjuda();
      app.avisar('');
      const lista = passos(), i = lista.indexOf(atual);
      if (i < lista.length - 1) { if (conferir(atual)) irPara(lista[i + 1]); return; }
      if (!lista.every(conferir)) return; // confere todas de novo antes de gravar
      ocupado = true; venda.gravando = true; guardar(); pintar();
      let r;
      try { r = await Promise.race([telas[atual].concluir(venda, bling, app), semResposta()]); } catch (e) { r = { ok: false, msg: (e && e.message) || 'O Bling não respondeu. Confira o pedido antes de tentar de novo.' }; }
      ocupado = false; venda.gravando = false;
      if (r && r.ok) {
        venda.numero = r.numero || '';
        if (r.ficar) { guardar(); pintar(); return; }
        recomecar(); app.avisar(r.msg || 'Pronto.', 'certo');
      } else { guardar(); pintar(); app.avisar((r && r.msg) || 'Não foi salvo. A venda continua na tela.', 'erro', r && r.ajuda); }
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
    return app;
  }

  // coluna da direita, igual à lista de produtos do Bling; a tela 2 desenha a dela, com quantidade e lixeira
  function tabela(venda) {
    const n = (c) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }), td = (t) => el('td', { class: 'ae-num' }, t), th = (t) => el('th', { class: 'ae-num' }, t);
    return el('div', { class: 'ae-dir', tabIndex: 0, role: 'region', 'aria-label': 'Produtos' }, !venda.itens.length ? el('p', { class: 'ae-vazio' }, 'Os produtos aparecem aqui') : el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Produto'), th('Qtde.'), th('Preço'), th('Sub Total'))),
      el('tbody', {}, venda.itens.map((i) => el('tr', {}, el('td', {}, (i.codigo ? i.codigo + ' - ' : '') + i.nome), td(i.qtd.toLocaleString('pt-BR', { minimumFractionDigits: 2 })), td(n(i.preco)), td(n(linha(i))))))));
  }

  raiz.AE = { iniciar, tabela, el, reais, centavos, linha, totais, novaVenda, telas, ajudas, bling,
    tela(t) { telas[t.id] = t; }, ponte(f) { Object.assign(bling, f); }, ajuda(lista) { ajudas.push(...lista.map((a) => ({ tela: raiz.AE.secao, ...a }))); },
    atual: '', secao: '' }; // atual: tela aberta; secao: de que tela é o ajuda.js que está carregando
})(typeof window !== 'undefined' ? window : globalThis);

// Bling de mentira para testar. Não chama a internet. Falhas: AE.falso.falhar = 'nome da função'
(function () {
  const espera = (v, nome) => new Promise((ok, erro) => setTimeout(() => (AE.falso.falhar === nome ? erro(new Error('Falha simulada em ' + nome)) : ok(v)), 150));
  const acha = (lista, t, campos) => lista.filter((x) => campos.some((c) => String(x[c] || '').toLowerCase().includes(String(t).toLowerCase())));
  AE.falso = { falhar: '', pedidos: [], propostas: [],
    vendedores: [{ id: 1, nome: 'Vendedor Um' }, { id: 2, nome: 'Vendedora Dois' }],
    clientes: [{ id: 11, nome: 'Cliente Exemplo', documento: '000.000.000-00', telefone: '(11) 90000-0000' }, { id: 12, nome: 'Obra <b>Teste</b> & Filhos', documento: '', telefone: '' }],
    produtos: [
      { idProduto: 101, codigo: 'DIS-10A', nome: 'Disjuntor DIN 1x10A', unidade: 'UN', preco: 950, estoque: 40 },
      { idProduto: 102, codigo: 'FITA-19', nome: 'Fita isolante 19mm x 10m', unidade: 'PC', preco: 1000, estoque: 3 },
      { idProduto: 103, codigo: 'CABO-25', nome: 'Cabo flexível 2,5mm', unidade: 'M', preco: 279, estoque: 500 },
      { idProduto: 104, codigo: 'REF-100', nome: 'Refletor LED 100W', unidade: 'PC', preco: 11000, estoque: 0 }],
    formas: [{ id: '1', nome: 'Cartão de crédito' }, { id: '2', nome: 'Cartão de débito' }, { id: '3', nome: 'Dinheiro' }, { id: '4', nome: 'Pix' }, { id: '5', nome: 'Boleto' }] };
  AE.ponte({
    buscarVendedores: (t) => espera(acha(AE.falso.vendedores, t, ['nome']), 'buscarVendedores'),
    buscarClientes: (t) => espera(acha(AE.falso.clientes, t, ['nome', 'documento', 'telefone']), 'buscarClientes'),
    buscarProdutos: (t) => espera(acha(AE.falso.produtos, t, ['nome', 'codigo']), 'buscarProdutos'),
    formasPagamento: () => espera(AE.falso.formas, 'formasPagamento'),
    lancarInicio: () => espera(undefined, 'lancarInicio'),
    lancarItens: () => espera(undefined, 'lancarItens'),
    lancarPagamento: () => espera(undefined, 'lancarPagamento'),
    salvarPedido: (v) => { const numero = String(9001 + AE.falso.pedidos.length); return espera({ numero }, 'salvarPedido').then((r) => { AE.falso.pedidos.push(JSON.parse(JSON.stringify(v))); return r; }); },
    salvarProposta: (v) => { const numero = String(7001 + AE.falso.propostas.length); return espera({ numero }, 'salvarProposta').then((r) => { AE.falso.propostas.push(JSON.parse(JSON.stringify(v))); return r; }); },
  });
})();

// Tela 1 do Frente de Caixa: vendedor, cliente e tipo (venda ou só orçamento).
// Só busca no Bling. Quem escreve lá é lancarInicio (bling.js), chamada no envio pela tela 3.
(function () {
  'use strict';
  const el = AE.el;
  const CFG = { minLetras: 2, esperaBusca: 250, limiteBusca: 10000, recentes: 6 };
  const CHAVE_RECENTES = 'ae-beta-vendedores-recentes';
  const CONSUMIDOR = { tipo: 'consumidor', id: null, nome: 'Consumidor Final', documento: '', telefone: '' };
  const NAO_RESPONDEU = 'O Bling não respondeu. Aperte Enter para procurar de novo.';
  const temId = (x) => !!x && x.id != null && String(x.id).trim() !== '' && String(x.id) !== '0' && !!String(x.nome || '').trim();

  function comLimite(promessa, ms) {
    let t;
    return Promise.race([promessa, new Promise((_, falha) => { t = setTimeout(() => falha(new Error(NAO_RESPONDEU)), ms); })])
      .finally(() => clearTimeout(t));
  }

  // vendedores usados neste computador viram botões; sem armazenamento, só perde o atalho
  function recentes() {
    try { const l = JSON.parse(localStorage.getItem(CHAVE_RECENTES)); return Array.isArray(l) ? l.filter(temId).slice(0, CFG.recentes) : []; } catch (e) { return []; }
  }
  function lembrar(v) {
    try { localStorage.setItem(CHAVE_RECENTES, JSON.stringify([v, ...recentes().filter((x) => String(x.id) !== String(v.id))].slice(0, CFG.recentes))); } catch (e) { /* segue sem atalho */ }
  }

  // Campo que procura enquanto digita. Só vale o que for escolhido na lista.
  function campoBusca({ id, rotulo, exemplo, vazio, buscar, detalhe, aoEscolher }) {
    let itens = [], ativo = -1, pedido = 0, timer = null, vivo = true;
    const lista = el('ul', { id: id + '-lista', class: 't1-lista', role: 'listbox', 'aria-label': rotulo, hidden: true });
    const dica = el('p', { class: 'ae-dica t1-dica', role: 'status' });
    const inp = el('input', {
      id, type: 'text', class: 't1-entrada', autocomplete: 'off', spellcheck: false, placeholder: exemplo, role: 'combobox',
      'aria-label': rotulo, 'aria-expanded': 'false', 'aria-controls': id + '-lista', 'aria-autocomplete': 'list',
      oninput: () => agendar(CFG.esperaBusca), onkeydown: tecla,
    });

    function avisar(txt, erro) { dica.textContent = txt; dica.classList.toggle('t1-falhou', !!erro); }
    function fechar() { itens = []; ativo = -1; lista.replaceChildren(); lista.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); }
    function cancelar() { clearTimeout(timer); pedido++; fechar(); }
    function agendar(ms) {
      cancelar(); avisar('');
      const termo = inp.value.trim();
      if (!termo) return;
      if (termo.length < CFG.minLetras) { avisar('Digite pelo menos ' + CFG.minLetras + ' letras.'); return; }
      timer = setTimeout(() => executar(termo), ms);
    }
    async function executar(termo) {
      const meu = ++pedido;
      avisar('Procurando…');
      try {
        const r = await comLimite(new Promise((ok) => ok(buscar(termo))), CFG.limiteBusca);
        if (!vivo || meu !== pedido) return; // chegou atrasada: já existe busca mais nova
        if (!Array.isArray(r)) throw new Error(NAO_RESPONDEU);
        itens = r.filter(temId);
        avisar(itens.length ? '' : vazio);
        desenhar();
      } catch (e) {
        if (vivo && meu === pedido) avisar((e && e.message) || NAO_RESPONDEU, true);
      }
    }
    function desenhar() {
      lista.replaceChildren(...itens.map((it, i) => {
        const d = detalhe && detalhe(it);
        return el('li', { id: id + '-' + i, role: 'option', 'aria-selected': 'false', onmousedown: (e) => e.preventDefault(), onclick: () => escolher(i) }, it.nome, d && el('small', {}, d));
      }));
      lista.hidden = !itens.length;
      inp.setAttribute('aria-expanded', String(!!itens.length));
      marcar(itens.length === 1 ? 0 : -1);
    }
    function marcar(i) {
      ativo = i;
      [...lista.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === i)));
      if (i < 0) { inp.removeAttribute('aria-activedescendant'); return; }
      inp.setAttribute('aria-activedescendant', id + '-' + i);
      lista.children[i].scrollIntoView({ block: 'nearest' });
    }
    function escolher(i) { const it = itens[i]; if (!it) return; cancelar(); inp.value = ''; avisar(''); aoEscolher(it); }
    function tecla(e) {
      if (e.isComposing) return;
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && itens.length) {
        e.preventDefault();
        const p = e.key === 'ArrowDown' ? 1 : -1;
        marcar(ativo < 0 ? (p > 0 ? 0 : itens.length - 1) : (ativo + p + itens.length) % itens.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (ativo >= 0) escolher(ativo);
        else if (itens.length) avisar('Escolha um nome da lista com as setas ou o mouse.');
        else agendar(0);
      } else if (e.key === 'Escape' && itens.length) { e.preventDefault(); cancelar(); }
    }
    return { no: el('div', {}, inp, lista, dica), entrada: inp, focar: () => inp.focus(), desligar: () => { vivo = false; cancelar(); } };
  }

  let desligar = null;

  function montar(raiz, venda, bling, app) {
    let identificando = !!venda.cliente && venda.cliente.tipo === 'cadastrado';
    const areaVend = el('div'), areaCli = el('div', { class: 't1-cliente' });
    const opcao = (id, titulo, sub, clicar) => el('button', { type: 'button', id, 'aria-pressed': 'false', onclick: clicar }, titulo, el('small', {}, sub));
    const focarContinuar = () => { const b = document.getElementById('ae-avancar'); if (b) b.focus(); };
    const detalheCli = (c) => [c.documento, c.telefone].filter(Boolean).join(' · ');

    const bCons = opcao('t1-consumidor', 'Consumidor', 'Sem identificar o cliente', () => { identificando = false; venda.cliente = Object.assign({}, CONSUMIDOR); mudou(); });
    const bIdent = opcao('t1-identificar', 'Identificar cliente', 'Buscar no cadastro do Bling', () => {
      if (!identificando) { identificando = true; venda.cliente = null; mudou(); }
      if (buscaCli.no.isConnected) buscaCli.focar();
    });
    const bVenda = opcao('t1-venda', 'Venda', 'O cliente vai pagar agora', () => { venda.tipo = 'venda'; mudou(); });
    const bOrc = opcao('t1-orcamento', 'Só orçamento', 'Gera a proposta, sem cobrar', () => { venda.tipo = 'orcamento'; mudou(); });

    const buscaVend = campoBusca({
      id: 't1-busca-vendedor', rotulo: 'Nome do vendedor', exemplo: 'Digite 2 letras do nome',
      vazio: 'Nenhum vendedor com esse nome no Bling.', buscar: (t) => bling.buscarVendedores(t), aoEscolher: escolherVendedor,
    });
    const buscaCli = campoBusca({
      id: 't1-busca-cliente', rotulo: 'Buscar cliente', exemplo: 'Nome, CPF ou CNPJ',
      vazio: 'Não achei esse cliente. Confira o que digitou ou marque Consumidor.', buscar: (t) => bling.buscarClientes(t), detalhe: detalheCli,
      aoEscolher(c) { venda.cliente = { tipo: 'cadastrado', id: c.id, nome: c.nome, documento: c.documento || '', telefone: c.telefone || '' }; mudou(); focarContinuar(); },
    });

    function escolherVendedor(v) {
      venda.vendedor = { id: v.id, nome: v.nome };
      lembrar(venda.vendedor); mudou();
      if (venda.cliente) focarContinuar(); else bCons.focus();
    }
    const marcado = (nome, sub, trocar) => el('div', { class: 't1-marcado' },
      el('div', {}, el('b', {}, nome), sub && el('small', {}, sub)), el('button', { type: 'button', onclick: trocar }, 'Trocar'));

    function mudou() { desenhar(); app.avisar(''); app.mudou(); }
    function desenhar() {
      const c = venda.cliente, cadastrado = !!c && c.tipo === 'cadastrado';
      if (temId(venda.vendedor)) areaVend.replaceChildren(marcado(venda.vendedor.nome, '', () => { venda.vendedor = null; mudou(); buscaVend.focar(); }));
      else if (!buscaVend.no.isConnected || !areaVend.firstChild) {
        const r = recentes();
        areaVend.replaceChildren(...(r.length ? [el('div', { class: 't1-atalhos' }, r.map((v) => el('button', { type: 'button', onclick: () => escolherVendedor(v) }, v.nome)))] : []), buscaVend.no);
      }
      if (cadastrado) areaCli.replaceChildren(marcado(c.nome, detalheCli(c), () => { venda.cliente = null; mudou(); buscaCli.focar(); }));
      else if (!identificando) areaCli.replaceChildren();
      else if (!buscaCli.no.isConnected) areaCli.replaceChildren(buscaCli.no);
      const cons = !!c && c.tipo === 'consumidor';
      bCons.setAttribute('aria-pressed', String(cons));
      bIdent.setAttribute('aria-pressed', String(!cons && identificando));
      bVenda.setAttribute('aria-pressed', String(venda.tipo === 'venda'));
      bOrc.setAttribute('aria-pressed', String(venda.tipo === 'orcamento'));
      // para onde o núcleo leva o cursor quando falta o cliente
      bCons.toggleAttribute('data-t1-foco', !identificando);
      buscaCli.entrada.toggleAttribute('data-t1-foco', identificando);
    }

    raiz.append(el('div', { class: 'ae-duas' }, el('div', { class: 'ae-esq' },
      el('section', { id: 't1-vendedor' }, el('h2', {}, 'Quem está vendendo?'), areaVend),
      el('section', { id: 't1-cliente' }, el('h2', {}, 'Quem é o cliente?'), el('div', { class: 'ae-opcoes t1-opcoes' }, bCons, bIdent), areaCli),
      el('section', { id: 't1-tipo' }, el('h2', {}, 'O que vamos fazer?'), el('div', { class: 'ae-opcoes t1-opcoes' }, bVenda, bOrc))), AE.tabela(venda)));
    desenhar();
    desligar = () => { buscaVend.desligar(); buscaCli.desligar(); };
    if (!temId(venda.vendedor)) buscaVend.focar();
  }

  function validar(venda) {
    const p = [], c = venda.cliente;
    if (!temId(venda.vendedor)) p.push({ msg: 'Escolha o vendedor na lista.', foco: '#t1-busca-vendedor', ajuda: 'vendedor' });
    if (!c || !(c.tipo === 'consumidor' || (c.tipo === 'cadastrado' && temId(c)))) p.push({ msg: 'Marque Consumidor ou escolha o cliente na lista.', foco: '[data-t1-foco]', ajuda: 'cliente' });
    if (venda.tipo !== 'venda' && venda.tipo !== 'orcamento') p.push({ msg: 'Escolha entre Venda e Só orçamento.', foco: '#t1-venda', ajuda: 'tipo' });
    return p;
  }

  AE.tela({
    id: 'inicio', titulo: 'Início', rotulo: () => 'Ir para os produtos', montar, validar,
    desmontar() { if (desligar) desligar(); desligar = null; },
  });
})();

// Tela 2: produtos, quantidade e desconto. Serve para venda e para orçamento. Só lê do Bling (buscarProdutos).
(function () {
  'use strict';
  const { el, reais } = AE;

  // ---------- regras da loja: mudar só aqui ----------
  const REGRAS = AE.regrasProdutos = {
    limiteDescontoPct: 10,     // máximo que o funcionário dá sozinho
    acimaDoLimite: 'bloqueia', // 'bloqueia' ou 'avisa'
    esperaBuscaMs: 250,
    limiteBuscaMs: 10000,      // depois disso avisa que o Bling não respondeu
    minimoLetras: 2,
    maximoQtd: 99999,
  };

  // "1.234,56" | "2,5" | "2.5" | "1.500" (mil e quinhentos) -> número; vazio ou inválido -> null
  function lerNumero(txt) {
    let s = String(txt == null ? '' : txt).replace(/R\$|%|\s/g, '');
    if (/^\d{1,3}(\.\d{3})+(,\d*)?$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(',', '.');
    return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
  }
  const numero = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const semPonto = (n) => String(n).replace('.', ',');
  const duasCasas = (n) => Math.round(n * 100) / 100;
  const qtdCerta = (n) => Number.isFinite(n) && n > 0 && n <= REGRAS.maximoQtd && duasCasas(n) === n;

  // ---------- senha do gerente ----------
  // Fica só neste PC e embaralhada (PBKDF2): o script não conhece a senha. Quem entende de computador ainda pode
  // contornar pelo navegador; serve para o dia a dia do balcão, não como cofre.
  const CHAVE = 'ae-beta-gerente', CHAVE_ERROS = 'ae-beta-gerente-erros';
  const SENHA = { minimo: 6, voltas: 200000, tentativas: 5, esperaMs: 60000 };
  const ler = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  async function embaralhar(senha, sal, voltas) {
    const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(sal), iterations: voltas }, chave, 256));
  }
  const gerente = AE.gerente = {
    regras: SENHA,
    temSenha() { const g = ler(CHAVE); return !!(g && g.sal && g.resumo && g.voltas); },
    // '' se a senha está certa; senão, o motivo
    async conferir(senha) {
      const g = ler(CHAVE);
      if (!gerente.temSenha()) return 'Este PC ainda não tem senha do gerente.';
      const e = ler(CHAVE_ERROS) || { n: 0, ate: 0 }, falta = Math.min(e.ate - Date.now(), SENHA.esperaMs);
      if (falta > 0) return 'Muitas tentativas. Espere ' + Math.ceil(falta / 1000) + ' segundos.';
      if (await embaralhar(senha, g.sal, g.voltas) === g.resumo) { localStorage.removeItem(CHAVE_ERROS); return ''; }
      const n = (ler(CHAVE_ERROS) || { n: 0 }).n + 1, trava = n >= SENHA.tentativas;
      localStorage.setItem(CHAVE_ERROS, JSON.stringify({ n: trava ? 0 : n, ate: trava ? Date.now() + SENHA.esperaMs : 0 }));
      return trava ? 'Senha errada. Espere ' + Math.ceil(SENHA.esperaMs / 1000) + ' segundos para tentar de novo.' : 'Senha errada.';
    },
    // cadastra ou troca; para trocar, exige a senha atual
    async cadastrar(nova, repetida, atual) {
      if (nova.length < SENHA.minimo) return 'Use pelo menos ' + SENHA.minimo + ' letras ou números.';
      if (nova !== repetida) return 'As duas senhas estão diferentes.';
      if (gerente.temSenha()) { const erro = await gerente.conferir(atual || ''); if (erro) return erro === 'Senha errada.' ? 'A senha atual está errada.' : erro; }
      const sal = hex(crypto.getRandomValues(new Uint8Array(16)));
      const resumo = await embaralhar(nova, sal, SENHA.voltas);
      localStorage.setItem(CHAVE, JSON.stringify({ sal, resumo, voltas: SENHA.voltas }));
      return gerente.temSenha() ? '' : 'Este navegador não deixou guardar a senha.';
    },
  };
  // a liberação vale só para estes produtos, quantidades, preços e desconto; mudou algo, cai sozinha
  const retrato = (v) => JSON.stringify([v.itens.map((i) => [i.idProduto, i.qtd, i.preco]), v.desconto.tipo, v.desconto.valor]);
  const liberado = (v) => !!v.liberacao && v.liberacao.retrato === retrato(v);

  function passouDoLimite(venda) {
    const d = venda.desconto;
    if (d.tipo === 'pct') return d.valor > REGRAS.limiteDescontoPct;
    return d.valor > Math.round(AE.totais(venda).subtotal * REGRAS.limiteDescontoPct / 100); // em centavos: 10% exato passa
  }
  function problemaDesconto(venda) {
    const d = venda.desconto, ajuda = 'desconto', foco = '#t2-desc';
    if (!d || !Number.isFinite(d.valor) || d.valor < 0) return { msg: 'Confira o desconto digitado.', foco, ajuda };
    const { subtotal } = AE.totais(venda);
    if (!d.valor || !subtotal) return null;
    if (d.tipo === 'pct' ? d.valor >= 100 : d.valor >= subtotal) return { msg: 'O desconto não pode ser igual ou maior que o total dos produtos.', foco, ajuda };
    if (REGRAS.acimaDoLimite === 'bloqueia' && passouDoLimite(venda) && !liberado(venda)) // sem ajuda: o painel abriria por cima do botão de liberar
      return { msg: 'O desconto máximo é ' + numero(REGRAS.limiteDescontoPct) + '%. Diminua o desconto ou chame o gerente para liberar com a senha.', foco, limite: true };
    return null;
  }

  let sobra = '';        // texto na busca que não virou produto (só enquanto a tela está aberta)
  let parar = () => {};  // desliga timers e respostas atrasadas

  function validar(venda) {
    const p = [];
    if (!venda.itens.length) p.push({ msg: 'Coloque pelo menos um produto.', foco: '#t2-busca', ajuda: 'produto' });
    else if (sobra) p.push({ msg: 'Tem um texto na busca que não entrou na lista. Escolha o produto ou apague o texto.', foco: '#t2-busca', ajuda: 'produto' });
    venda.itens.forEach((i) => {
      if (!qtdCerta(i.qtd)) p.push({ msg: 'Confira a quantidade de ' + i.nome + '.', foco: '[data-qtd="' + i.idProduto + '"]', ajuda: 'quantidade' });
      if (!(i.preco > 0)) p.push({ msg: i.nome + ' está sem preço no Bling. Chame o responsável ou tire o produto da lista.', foco: '[data-tirar="' + i.idProduto + '"]', ajuda: 'preco' });
    });
    const d = problemaDesconto(venda); if (d) p.push(d);
    return p;
  }

  function montar(raiz, venda, bling, app) {
    let vivo = true, pedido = 0, espera = null, opcoes = [], marcada = -1, textoDaLista = null, removido = null;
    let modo = venda.desconto.valor > 0 ? venda.desconto.tipo : 'fechar'; // 'fechar' | 'pct' | 'valor'
    sobra = '';

    const busca = el('input', { id: 't2-busca', type: 'text', autocomplete: 'off', spellcheck: false, placeholder: 'Nome, código ou leitor de código de barras', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 't2-lista', 'aria-autocomplete': 'list' });
    const lista = el('div', { class: 't2-lista', id: 't2-lista', role: 'listbox', hidden: true });
    const recado = el('div', { class: 't2-recado', role: 'status' });
    const itensEl = el('div');
    const MODOS = [['fechar', 'Fechar por'], ['pct', '%'], ['valor', 'R$']];
    const botoes = MODOS.map(([m, t]) => el('button', { type: 'button', 'data-modo': m, 'aria-label': { fechar: 'Fechar por um valor', pct: 'Desconto em porcentagem', valor: 'Desconto em reais' }[m], onclick: () => trocarModo(m) }, t));
    const desc = el('input', { id: 't2-desc', type: 'text', inputMode: 'decimal', autocomplete: 'off', 'aria-describedby': 't2-desc-erro', oninput: lerDesconto,
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!problemaDesconto(venda)) document.getElementById('ae-avancar').focus(); } } });
    const descErro = el('p', { class: 't2-erro', id: 't2-desc-erro', hidden: true });
    const contas = el('div');
    const libera = el('div', { class: 't2-libera', hidden: true });
    let painel = ''; // '' fechado | 'liberar' | 'cadastrar'

    raiz.append(el('div', { class: 't2 ae-duas' },
      el('div', { class: 'ae-esq' }, el('label', { class: 't2-rot', htmlFor: 't2-busca' }, 'Procurar produto'), el('div', { class: 't2-busca' }, busca, lista), recado, el('div', { class: 't2-lado' }, el('label', { class: 't2-rot', htmlFor: 't2-desc' }, 'Desconto na compra inteira'), el('div', { class: 't2-modos' }, botoes), desc, descErro, libera, contas)), el('div', { class: 'ae-dir' }, itensEl)));

    parar = () => { vivo = false; clearTimeout(espera); pedido++; sobra = ''; };
    const dizer = (texto, bom, ...resto) => { recado.className = 't2-recado' + (bom ? ' bom' : ''); recado.replaceChildren(texto, ...resto); };
    const mudou = () => { app.avisar(''); app.mudou(); };

    // ---------- busca ----------
    const cancelar = () => { clearTimeout(espera); pedido++; };
    function fecharLista() { lista.hidden = true; marcada = -1; busca.setAttribute('aria-expanded', 'false'); busca.removeAttribute('aria-activedescendant'); }
    function abrirLista(...conteudo) { lista.replaceChildren(...conteudo); lista.hidden = false; marcada = -1; busca.setAttribute('aria-expanded', 'true'); }
    const msgLista = (t) => abrirLista(el('div', { class: 't2-msg' }, t));
    function marcar(n) {
      marcada = n;
      [...lista.children].forEach((o, i) => o.setAttribute('aria-selected', String(i === n)));
      busca.setAttribute('aria-activedescendant', 't2-op-' + n); lista.children[n].scrollIntoView({ block: 'nearest' });
    }
    const semEstoque = (p) => p.estoque != null && p.estoque <= 0;
    function mostrarOpcoes() {
      abrirLista(...opcoes.map((p, i) => el('div', { class: 't2-op', role: 'option', id: 't2-op-' + i, 'aria-selected': 'false', onmousedown: (e) => { e.preventDefault(); incluir(p); } },
        el('b', {}, p.nome), el('strong', {}, p.preco > 0 ? reais(p.preco) : 'sem preço'),
        el('small', {}, p.codigo ? 'Código ' + p.codigo : 'Sem código'),
        el('small', { class: semEstoque(p) ? 't2-alerta' : '' }, p.estoque == null ? '' : semEstoque(p) ? 'sem estoque no Bling' : 'estoque ' + numero(p.estoque)))));
    }
    function comLimite(promessa) {
      let t;
      return Promise.race([promessa, new Promise((_, falha) => { t = setTimeout(() => falha(new Error('O Bling não respondeu.')), REGRAS.limiteBuscaMs); })]).finally(() => clearTimeout(t));
    }
    // true se a resposta ainda vale (o texto não mudou enquanto o Bling respondia)
    async function buscar(texto) {
      cancelar();
      const meu = pedido;
      msgLista('Procurando…');
      try {
        const r = await comLimite(Promise.resolve().then(() => bling.buscarProdutos(texto)));
        if (!vivo || meu !== pedido) return false;
        if (!Array.isArray(r)) throw new Error('O Bling respondeu de um jeito inesperado.');
        opcoes = r; textoDaLista = texto;
        if (r.length) mostrarOpcoes(); else msgLista('Nenhum produto com "' + texto + '". Tente só uma parte do nome, ou o código.');
        return true;
      } catch (e) {
        if (!vivo || meu !== pedido) return false;
        opcoes = []; textoDaLista = null;
        msgLista(((e && e.message) || 'O Bling não respondeu.') + ' Confira a internet e aperte Enter para tentar de novo.');
        return false;
      }
    }
    busca.addEventListener('input', () => {
      cancelar(); sobra = busca.value.trim();
      if (sobra.length < REGRAS.minimoLetras) { fecharLista(); return; }
      const t = sobra; espera = setTimeout(() => buscar(t), REGRAS.esperaBuscaMs);
    });
    busca.addEventListener('keydown', async (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') { cancelar(); fecharLista(); return; }
      const t = busca.value.trim(), vale = !lista.hidden && opcoes.length > 0 && textoDaLista === t;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!vale) return;
        e.preventDefault();
        const n = opcoes.length; marcar(e.key === 'ArrowDown' ? (marcada + 1) % n : marcada <= 0 ? n - 1 : marcada - 1);
        return;
      }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (e.repeat || !t) return;
      if (vale && marcada >= 0) { incluir(opcoes[marcada]); return; }
      if (!vale && !(await buscar(t))) return;
      // código igual, ou um só resultado, entra direto (leitor). Com vários, a pessoa escolhe.
      const igual = opcoes.filter((p) => [p.codigo, p.gtin].some((c) => c && String(c).toLowerCase() === t.toLowerCase()));
      if (igual.length === 1) incluir(igual[0]);
      else if (opcoes.length === 1) incluir(opcoes[0]);
      else if (opcoes.length) dizer('Achei ' + opcoes.length + ' produtos. Escolha um na lista, com o mouse ou com as setas.');
    });
    busca.addEventListener('blur', fecharLista);
    busca.addEventListener('focus', () => { if (opcoes.length && busca.value && textoDaLista === busca.value.trim()) mostrarOpcoes(); });

    // ---------- itens ----------
    // "Fechar por R$ 100" vale para a lista daquele momento: se a lista muda, tira e pede de novo
    function listaMudou() {
      let extra = '';
      if (modo === 'fechar' && desc.value.trim()) { desc.value = ''; venda.desconto = { tipo: 'valor', valor: 0 }; extra = ' A lista mudou: digite de novo o valor em "Fechar por".'; }
      pintarContas(); mudou();
      return extra;
    }
    function incluir(p) {
      cancelar(); fecharLista(); opcoes = []; textoDaLista = null; busca.value = ''; sobra = '';
      const ja = venda.itens.find((i) => String(i.idProduto) === String(p.idProduto));
      let texto;
      if (ja) { ja.qtd = duasCasas((qtdCerta(ja.qtd) ? ja.qtd : 0) + 1); texto = ja.nome + ': agora são ' + numero(ja.qtd) + '.'; }
      else {
        venda.itens.push({ idProduto: p.idProduto, codigo: p.codigo || '', nome: p.nome, unidade: p.unidade || '', preco: Math.round(Number(p.preco) || 0), qtd: 1, estoque: p.estoque == null ? null : Number(p.estoque) });
        texto = p.nome + ' entrou na lista.';
      }
      dizer(texto + listaMudou(), true); pintarItens(); busca.focus();
    }
    function tirar(item) {
      const pos = venda.itens.indexOf(item); if (pos < 0) return;
      venda.itens.splice(pos, 1); removido = { item, pos };
      dizer(item.nome + ' saiu da lista.' + listaMudou(), false, el('button', { type: 'button', onclick: desfazer }, 'Desfazer'));
      pintarItens(); busca.focus();
    }
    function desfazer() {
      if (!removido) return;
      const { item, pos } = removido, ja = venda.itens.find((i) => String(i.idProduto) === String(item.idProduto));
      removido = null;
      if (ja) ja.qtd = duasCasas(ja.qtd + item.qtd); else venda.itens.splice(pos, 0, item);
      dizer(item.nome + ' voltou para a lista.' + listaMudou(), true); pintarItens(); busca.focus();
    }
    function linha(item) {
      const total = el('div', { class: 't2-tot' }), nota = el('small');
      const campo = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', 'aria-label': 'Quantidade de ' + item.nome, 'data-qtd': String(item.idProduto), value: semPonto(item.qtd) });
      const menos = el('button', { type: 'button', 'aria-label': 'Diminuir ' + item.nome, onclick: () => passo(-1) }, '−');
      const mais = el('button', { type: 'button', 'aria-label': 'Aumentar ' + item.nome, onclick: () => passo(1) }, '+');
      function pintar() {
        const certa = qtdCerta(item.qtd), falta = item.estoque != null && item.qtd > item.estoque, semPreco = !(item.preco > 0);
        campo.classList.toggle('ruim', !certa); campo.setAttribute('aria-invalid', String(!certa));
        menos.disabled = !certa || item.qtd <= 1; mais.disabled = !certa || item.qtd + 1 > REGRAS.maximoQtd;
        total.textContent = certa ? reais(AE.linha(item)) : 'confira';
        nota.className = falta || semPreco ? 't2-alerta' : '';
        nota.textContent = semPreco ? 'Sem preço no Bling. Chame o responsável.' : reais(item.preco) + (item.unidade ? ' por ' + item.unidade : ' cada') + (!falta ? '' : item.estoque <= 0 ? ' · sem estoque no Bling' : ' · só ' + numero(item.estoque) + ' no estoque');
      }
      function gravar(n) { item.qtd = n; pintar(); const x = listaMudou(); if (x) dizer(x.trim()); }
      function passo(d) { const n = duasCasas(item.qtd + d); if (!qtdCerta(n)) return; campo.value = semPonto(n); gravar(n); }
      campo.addEventListener('focus', () => campo.select());
      campo.addEventListener('input', () => { const n = lerNumero(campo.value); gravar(n !== null && qtdCerta(n) ? n : 0); }); // 0 = inválida: validar() segura
      campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (qtdCerta(item.qtd)) busca.focus(); } });
      pintar();
      return el('div', { class: 't2-item' }, el('div', {}, el('b', {}, item.nome), nota), el('div', { class: 't2-qtd' }, menos, campo, mais), total,
        el('button', { type: 'button', 'data-tirar': String(item.idProduto), 'aria-label': 'Tirar ' + item.nome, onclick: () => tirar(item) }, 'Tirar'));
    }
    function pintarItens() { itensEl.replaceChildren(...(venda.itens.length ? [el('div', { class: 't2-item t2-cabeca', 'aria-hidden': 'true' }, ...['Produto', 'Qtde.', 'Sub Total', 'Ações'].map((x) => el('span', {}, x))), ...venda.itens.map(linha)] : [el('div', { class: 't2-vazio' }, 'Nenhum produto ainda. Passe o leitor ou digite o nome no campo ao lado.')])); }

    // ---------- desconto ----------
    function trocarModo(m) {
      if (m !== modo) { modo = m; desc.value = ''; if (venda.desconto.valor) { venda.desconto = { tipo: 'valor', valor: 0 }; mudou(); } pintarContas(); }
      desc.focus();
    }
    function lerDesconto() {
      const vazio = !desc.value.trim(), n = lerNumero(desc.value);
      const ruim = !vazio && (n === null || duasCasas(n) !== n);
      const { subtotal } = AE.totais(venda);
      let valor = 0;
      if (ruim) valor = -1; // inválido: validar() segura
      else if (!vazio) {
        const cent = Math.round(n * 100);
        // "Fechar por" acima da soma também é erro: a tela não aumenta preço
        valor = modo === 'pct' ? n : modo === 'valor' ? cent : cent > subtotal ? -1 : subtotal - cent;
      }
      venda.desconto = { tipo: modo === 'pct' && valor > 0 ? 'pct' : 'valor', valor };
      pintarContas(); mudou();
    }
    // campo de texto com bolinhas, e não type=password, para o Chrome não oferecer guardar a senha no PC
    function campoSenha(id, rotulo) { return el('label', { class: 't2-senha' }, rotulo, el('input', { id, type: 'text', class: 't2-oculto', autocomplete: 'off', spellcheck: false })); }
    function abrirPainel(qual, recadoInicial) {
      painel = qual;
      if (!qual) { pintarLibera(); return; }
      const troca = gerente.temSenha();
      const msg = el('p', { class: 't2-erro', role: 'alert' }); msg.textContent = recadoInicial || ''; msg.classList.toggle('bom', !!recadoInicial); // recado inicial é sempre boa notícia
      const campos = qual === 'liberar' ? [campoSenha('t2-senha', 'Senha do gerente')]
        : [troca && campoSenha('t2-atual', 'Senha atual'), campoSenha('t2-nova', 'Senha nova (mínimo ' + SENHA.minimo + ')'), campoSenha('t2-repete', 'Repita a senha nova')].filter(Boolean);
      const val = (id) => { const c = libera.querySelector('#' + id); return c ? c.value : ''; };
      let ocupado = false;
      async function confirmar() {
        if (ocupado) return;
        ocupado = true; ok.disabled = true; msg.textContent = ''; msg.classList.remove('bom');
        const foto = retrato(venda), pct = AE.totais(venda);
        let erro;
        try { erro = qual === 'liberar' ? await gerente.conferir(val('t2-senha')) : await gerente.cadastrar(val('t2-nova'), val('t2-repete'), val('t2-atual')); }
        catch (e) { erro = 'Este navegador não conseguiu conferir a senha.'; }
        ocupado = false; ok.disabled = false;
        if (!vivo || painel !== qual || !ok.isConnected) return;
        if (erro) { msg.textContent = erro; libera.querySelectorAll('input').forEach((c) => { c.value = ''; }); libera.querySelector('input').focus(); return; }
        if (qual === 'cadastrar') { abrirPainel('liberar', 'Senha cadastrada neste PC. Agora digite para liberar.'); return; }
        if (foto !== retrato(venda)) { msg.textContent = 'A venda mudou. Digite a senha de novo.'; return; }
        venda.liberacao = { retrato: foto, pct: duasCasas(pct.desconto * 100 / pct.subtotal), em: new Date().toISOString() };
        painel = ''; pintarContas(); mudou(); document.getElementById('ae-avancar').focus();
      }
      const ok = el('button', { type: 'button', class: 'ae-ok', onclick: confirmar }, qual === 'liberar' ? 'Liberar' : 'Guardar senha');
      libera.replaceChildren(...campos, msg, el('div', { class: 't2-modos' }, ok, el('button', { type: 'button', onclick: () => { abrirPainel(''); desc.focus(); } }, 'Cancelar')),
        ...(qual === 'liberar' ? [el('button', { type: 'button', class: 't2-link', onclick: () => abrirPainel('cadastrar') }, 'Trocar a senha')] : []));
      libera.onkeydown = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); confirmar(); } else if (e.key === 'Escape') { abrirPainel(''); desc.focus(); } };
      libera.querySelector('input').focus();
    }
    function pintarLibera() {
      const p = problemaDesconto(venda), ok = liberado(venda) && passouDoLimite(venda);
      if (!(p && p.limite)) painel = '';
      libera.hidden = !(p && p.limite) && !ok;
      if (ok) libera.replaceChildren(el('p', { class: 't2-ok', role: 'status' }, 'Liberado pelo gerente: ' + numero(venda.liberacao.pct) + '% nesta venda. Se mudar algo, precisa liberar de novo.'));
      else if (!painel) libera.replaceChildren(el('button', { type: 'button', onclick: () => abrirPainel(gerente.temSenha() ? 'liberar' : 'cadastrar') }, gerente.temSenha() ? 'Liberar com a senha do gerente' : 'Cadastrar a senha do gerente (só o gerente)'));
    }
    function pintarContas() {
      pintarLibera();
      const t = AE.totais(venda), n = lerNumero(desc.value), p = problemaDesconto(venda);
      botoes.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === modo)));
      desc.placeholder = modo === 'fechar' ? 'Valor final, ex.: 100,00' : modo === 'pct' ? 'Ex.: 5' : 'Ex.: 10,00';
      let msg = p ? p.msg : '';
      if (venda.desconto.valor === -1) msg = modo === 'fechar' && n !== null && Math.round(n * 100) > t.subtotal ? '"Fechar por" está maior que a soma dos produtos (' + reais(t.subtotal) + ').' : 'Digite só o número, por exemplo ' + (modo === 'pct' ? '5 ou 2,5.' : '100 ou 99,90.');
      if (!msg && t.subtotal && passouDoLimite(venda) && !liberado(venda)) msg = 'Desconto acima de ' + numero(REGRAS.limiteDescontoPct) + '%. Confirme com o gerente.';
      descErro.textContent = msg; descErro.hidden = !msg;
      desc.classList.toggle('ruim', !!p); desc.setAttribute('aria-invalid', String(!!p));
      const lin = (a, b, g) => el('div', { class: 't2-lin' + (g ? ' t2-g' : '') }, el('span', {}, a), el('span', {}, b));
      const ruim = venda.itens.some((i) => !qtdCerta(i.qtd)) || venda.desconto.valor < 0;
      contas.replaceChildren(lin('Produtos', reais(t.subtotal)),
        ...(t.desconto ? [lin('Desconto (' + numero(t.desconto * 100 / t.subtotal) + '%)', '− ' + reais(t.desconto))] : []),
        lin(venda.tipo === 'orcamento' ? 'Total do orçamento' : 'Total', ruim ? 'confira' : reais(t.total), true));
    }

    if (venda.desconto.valor > 0) desc.value = semPonto(modo === 'pct' ? venda.desconto.valor : (venda.desconto.valor / 100).toFixed(2));
    else if (venda.desconto.valor < 0) venda.desconto = { tipo: 'valor', valor: 0 };
    pintarItens(); pintarContas(); busca.focus();
  }

  AE.tela({
    id: 'produtos', titulo: 'Produtos',
    rotulo: (venda) => (venda.tipo === 'orcamento' ? 'Ir para a proposta' : 'Ir para o pagamento'),
    montar, validar, desmontar() { parar(); },
  });
})();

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
  // segundos por passo: tudo somado fica abaixo dos 60 s em que o núcleo para de esperar
  const PASSOS = [['lancarInicio', 'o vendedor e o cliente', 8], ['lancarItens', 'os produtos', 12], ['lancarPagamento', 'o pagamento', 8]];
  const LIMITE = { procurar: 7, preparar: 4, salvar: 18 };
  const escala = () => (AE.t3.segundo || 1000);
  function comLimite(promessa, seg) {
    let t;
    const fim = new Promise((_, erro) => { t = setTimeout(() => erro(Object.assign(new Error('O Bling demorou demais.'), { demorou: true })), seg * escala()); });
    return Promise.race([Promise.resolve(promessa), fim]).finally(() => clearTimeout(t));
  }
  let travado = false;
  let duvida = ''; // venda que o Bling recebeu mas não confirmou
  const impressao = (v) => JSON.stringify([v.vendedor, v.cliente, v.itens, v.desconto, v.pagamento]);
  const enviado = (numero) => ({ ok: true, numero, msg: 'TESTE: esta venda não vale. Nada foi para o caixa nem para o Bling.' });
  const SEM_CONFIRMACAO = 'O Bling não confirmou se salvou. Olhe a lista de pedidos do caixa antes de clicar em enviar de novo.';

  async function concluir(venda, bling) {
    if (validar(venda).length) return { ok: false, msg: validar(venda)[0].msg, ajuda: 'pagamento' };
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
      try { await comLimite(bling.prepararVenda(venda), LIMITE.preparar); } catch (e) { return { ok: false, msg: 'O pedido não foi enviado. ' + ((e && e.message) || ''), ajuda: 'nao-enviou' }; }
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

// Tela da proposta comercial (só orçamento). Encaixe definido em ../../base/BASE.md. Não toca no Bling: usa bling.salvarProposta.
(function () {
  'use strict';
  const EMPRESA = 'AMÉRICA COMERCIAL ELÉTRICA LTDA';
  const EMPRESA_DADOS = 'TESTE: orçamento de exemplo, sem valor';
  const VALIDADE_PADRAO = '7';
  const LIMITE_MS = 30000; // sem resposta nesse tempo = não dá para saber se salvou
  const { el, reais } = AE;

  // Além dos campos da base, venda.proposta guarda: incerta (o envio pode ter salvo), numero, salvaEm e conteudo (o que foi salvo).
  const vazia = () => ({ validadeDias: VALIDADE_PADRAO, observacao: '', pagamentoTexto: '' });
  const dados = (v) => Object.assign(vazia(), v.proposta);

  const conteudo = (v) => { const p = dados(v); return JSON.stringify([v.vendedor, v.cliente, v.itens.map((i) => [i.idProduto, i.nome, i.qtd, i.preco]), v.desconto, p.validadeDias, p.observacao, p.pagamentoTexto]); };
  const salva = (v) => !!(v.proposta && v.proposta.numero && v.proposta.conteudo === conteudo(v));

  const dois = (n) => String(n).padStart(2, '0');
  const dataBR = (d) => dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + '/' + d.getFullYear();
  const quando = (v) => (v.proposta && v.proposta.salvaEm ? new Date(v.proposta.salvaEm) : new Date());
  function validoAte(v, hoje = quando(v)) { return dataBR(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + Number(dados(v).validadeDias))); }
  const qtd = (n) => String(n).replace('.', ',');

  // ---------- papel e WhatsApp ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function texto(v) {
    const p = dados(v), t = AE.totais(v);
    const l = ['*TESTE, SEM VALOR: orçamento nº ' + p.numero + '* – América Elétrica', ''];
    v.itens.forEach((i) => l.push('• ' + qtd(i.qtd) + ' ' + i.unidade + ' ' + i.nome + ' – ' + reais(AE.linha(i))));
    l.push('');
    if (t.desconto) l.push('Produtos: ' + reais(t.subtotal), 'Desconto: ' + reais(t.desconto));
    l.push('*Total: ' + reais(t.total) + '*', 'Válido até ' + validoAte(v));
    if (p.pagamentoTexto.trim()) l.push('Pagamento: ' + p.pagamentoTexto.trim());
    if (p.observacao.trim()) l.push(p.observacao.trim());
    return l.join('\n');
  }

  function papel(v) {
    const p = dados(v), t = AE.totais(v);
    const linhas = v.itens.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.nome)}<small>${esc(i.codigo)}</small></td><td class="n">${qtd(i.qtd)}</td><td>${esc(i.unidade)}</td><td class="n">${reais(i.preco)}</td><td class="n">${reais(AE.linha(i))}</td></tr>`).join('');
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Orçamento ${esc(p.numero)}</title><style>
@page{size:A4;margin:14mm}body{font:12px Arial,sans-serif;color:#111;margin:0}header{border-bottom:3px solid #C8102E;padding-bottom:8px;margin-bottom:14px}header b{display:block;font-size:17px}
h1{font-size:19px;margin:0 0 4px}p{margin:2px 0}table{width:100%;border-collapse:collapse;margin:14px 0}thead{display:table-header-group}tr{break-inside:avoid}
th,td{padding:6px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top}th{border-bottom:2px solid #111}small{display:block;color:#555}.n{text-align:right;white-space:nowrap}
.tot{margin-left:auto;width:260px;break-inside:avoid}.tot p{display:flex;justify-content:space-between}.tot .g{font-size:17px;font-weight:700;border-top:2px solid #111;padding-top:6px}.obs{white-space:pre-wrap;margin-top:10px}</style></head><body>
<header><b>${EMPRESA}</b>${EMPRESA_DADOS}</header><h1>ORÇAMENTO Nº ${esc(p.numero)}</h1><p>Data: ${dataBR(quando(v))} · Válido até ${validoAte(v)}</p>
<p>Cliente: ${esc(v.cliente.nome)}</p><p>Vendedor: ${esc(v.vendedor.nome)}</p>
<table><thead><tr><th>Item</th><th>Descrição</th><th class="n">Qtd</th><th>Un.</th><th class="n">Vlr. unit.</th><th class="n">Total</th></tr></thead><tbody>${linhas}</tbody></table>
<div class="tot">${t.desconto ? `<p><span>Produtos</span><span>${reais(t.subtotal)}</span></p><p><span>Desconto</span><span>${reais(t.desconto)}</span></p>` : ''}<p class="g"><span>TOTAL</span><span>${reais(t.total)}</span></p></div>
${p.pagamentoTexto.trim() ? `<p>Pagamento combinado: ${esc(p.pagamentoTexto.trim())}</p>` : ''}${p.observacao.trim() ? `<p class="obs">${esc(p.observacao.trim())}</p>` : ''}</body></html>`;
  }

  /** Número para o wa.me, ou '' se não parecer telefone brasileiro com DDD. */
  function whats(tel) {
    let n = String(tel || '').replace(/\D/g, '');
    if (n.startsWith('55') && n.length >= 12) n = n.slice(2);
    n = n.replace(/^0/, '');
    return n.length === 10 || n.length === 11 ? '55' + n : '';
  }

  // ---------- desenho ----------
  let onde = null, redesenhar = () => {};

  function resumo(v, app, editar) {
    const t = AE.totais(v);
    return [
      el('section', {}, el('h2', {}, editar ? 'Confira o orçamento' : 'O que foi orçado'),
        el('div', { class: 'tp-quem' }, el('p', {}, 'Cliente: ', el('strong', {}, (v.cliente && v.cliente.nome) || 'não escolhido'), el('br'), 'Vendedor: ', el('strong', {}, (v.vendedor && v.vendedor.nome) || 'não escolhido')),
          editar && el('button', { type: 'button', onclick: () => app.irPara('inicio') }, 'Mudar vendedor ou cliente'))),
      el('section', {}, el('div', { class: 'tp-quem' }, el('h3', {}, v.itens.length + (v.itens.length === 1 ? ' produto' : ' produtos')),
        editar && el('button', { type: 'button', onclick: () => app.irPara('produtos') }, 'Mudar produtos ou desconto')),
      el('table', {}, el('tbody', {}, v.itens.map((i) => el('tr', {}, el('td', {}, i.nome, el('div', { class: 'ae-dica' }, qtd(i.qtd) + ' ' + i.unidade + ' x ' + reais(i.preco))), el('td', { class: 'ae-num' }, reais(AE.linha(i)))))),
        t.desconto ? el('tfoot', {}, el('tr', {}, el('td', {}, 'Desconto'), el('td', { class: 'ae-num' }, '- ' + reais(t.desconto)))) : null)),
    ];
  }

  function formulario(v, app) {
    const p = v.proposta;
    const campo = (nome, rotulo, props) => {
      const { tag = 'input', ...resto } = props;
      return el('label', { class: 'ae-campo' }, rotulo, el(tag, { id: 'tp-' + nome, value: p[nome], autocomplete: 'off', oninput: (e) => { p[nome] = e.target.value; app.mudou(); }, ...resto }));
    };
    return el('section', { class: 'tp-lado' },
      campo('validadeDias', 'Validade em dias', { inputMode: 'numeric', maxLength: 3 }),
      campo('pagamentoTexto', 'Pagamento combinado (opcional)', { maxLength: 120, placeholder: 'Ex.: Pix ou 3x no cartão' }),
      campo('observacao', 'Observação para o cliente (opcional)', { tag: 'textarea', rows: 3, maxLength: 500 }),
      el('p', { class: 'ae-dica' }, 'Orçamento não passa no caixa e não emite nota.'));
  }

  function duvida(v, app) {
    return el('section', { class: 'tp-duvida', id: 'tp-duvida', tabIndex: -1 }, el('h2', {}, 'Confira no Bling antes de salvar de novo'),
      el('p', {}, 'Não dá para saber se este orçamento foi salvo. Abra Vendas > Propostas comerciais no Bling e procure por ', el('strong', {}, v.cliente.nome + ', ' + reais(AE.totais(v).total)), '.'),
      el('div', { class: 'tp-botoes' },
        el('button', { type: 'button', id: 'tp-nao-esta', onclick: () => { v.proposta.incerta = false; app.mudou(); redesenhar(); app.avancar(); } }, 'Não está lá: salvar agora'),
        el('button', { type: 'button', id: 'tp-ja-esta', onclick: () => app.novaVenda() }, 'Já está lá: próximo cliente')));
  }

  function pronta(v, app) {
    const info = el('div', { role: 'status' }), fone = whats(v.cliente.telefone);
    const imprimir = () => {
      const velho = document.getElementById('tp-papel'); if (velho) velho.remove();
      const f = el('iframe', { id: 'tp-papel', title: 'Impressão do orçamento', srcdoc: papel(v) });
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
      f.addEventListener('load', () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { info.textContent = 'Não consegui abrir a impressão. Imprima pela proposta no Bling.'; } });
      document.body.append(f);
    };
    const copiar = async () => {
      const t = texto(v);
      // a janela abre junto com o clique; depois de esperar a cópia, o Chrome bloquearia como pop-up
      let copia; try { copia = navigator.clipboard.writeText(t); } catch (e) { copia = Promise.reject(e); }
      if (fone) window.open('https://wa.me/' + fone, '_blank', 'noopener');
      try { await copia; info.textContent = 'Texto copiado. Na conversa, cole com Ctrl+V e envie.'; } catch (e) {
        const c = el('textarea', { rows: 8, readOnly: true, value: t });
        info.replaceChildren(el('label', { class: 'ae-campo' }, 'Não consegui copiar sozinho. Copie este texto com Ctrl+C:', c)); c.focus(); c.select();
      }
    };
    return el('section', { class: 'tp-pronta' }, el('h2', { id: 'tp-numero', tabIndex: -1 }, 'TESTE: este orçamento não vale (' + v.proposta.numero + ')'),
      el('p', {}, v.cliente.nome + ' · ', el('strong', {}, reais(AE.totais(v).total)), ' · válido até ' + validoAte(v)),
      el('div', { class: 'tp-botoes' }, el('button', { type: 'button', id: 'tp-imprimir', onclick: imprimir }, 'Imprimir ou salvar em PDF'),
        el('button', { type: 'button', id: 'tp-whats', onclick: copiar }, fone ? 'Copiar texto e abrir o WhatsApp' : 'Copiar texto para o WhatsApp')), info);
  }

  // ---------- encaixe ----------
  AE.tela({
    id: 'proposta', titulo: 'Orçamento',
    rotulo: (v) => (salva(v) ? 'Próximo cliente' : 'Salvar orçamento'),
    montar(elemento, v, bling, app) {
      onde = elemento;
      v.proposta = dados(v);
      if (v.proposta.numero && !salva(v)) { delete v.proposta.numero; delete v.proposta.salvaEm; delete v.proposta.conteudo; } // mudou depois de salvo: vira outro orçamento
      redesenhar = () => {
        if (!onde) return;
        if (salva(v)) onde.replaceChildren(el('div', {}, pronta(v, app), resumo(v, app, false)));
        else onde.replaceChildren(el('div', {}, v.proposta.incerta ? duvida(v, app) : null, el('div', { class: 'tp-duas' }, el('div', {}, resumo(v, app, true)), formulario(v, app))));
      };
      redesenhar(); app.mudou();
    },
    validar(v) {
      const d = String(dados(v).validadeDias).trim();
      if (!/^\d+$/.test(d) || +d < 1 || +d > 365) return [{ msg: 'A validade precisa ser de 1 a 365 dias.', foco: '#tp-validadeDias', ajuda: 'orcamento' }];
      if (v.itens.some((i) => !(i.preco > 0) || !(i.qtd > 0)) || AE.totais(v).total <= 0) return [{ msg: 'Há produto sem preço ou sem quantidade, ou o desconto zerou o total. Arrume em Produtos.', ajuda: 'orcamento-mudar' }];
      return [];
    },
    desmontar() { onde = null; const f = document.getElementById('tp-papel'); if (f) f.remove(); },
    async concluir(v, bling, app) {
      if (salva(v)) return { ok: true, numero: v.proposta.numero, msg: 'TESTE: este orçamento não vale. Nada foi salvo no Bling.' };
      const p = v.proposta;
      const parar = () => { redesenhar(); const c = document.getElementById('tp-duvida'); if (c) c.focus(); return { ok: false, msg: 'Não dá para saber se o orçamento foi salvo. Confira no Bling antes de tentar de novo.', ajuda: 'orcamento-duvida' }; };
      if (p.incerta) return parar();
      // marca a dúvida ANTES de enviar: se a página recarregar no meio, ela continua valendo
      p.incerta = true; app.mudou();
      const enviado = conteudo(v);
      const campos = onde ? [...onde.querySelectorAll('input,textarea,button')] : [];
      campos.forEach((c) => { c.disabled = true; });
      let relogio;
      try {
        const r = await Promise.race([bling.salvarProposta(v), new Promise((_, falha) => { relogio = setTimeout(() => falha(new Error('tempo')), LIMITE_MS); })]);
        if (!r || !r.numero) return parar(); // sem número não há prova de que salvou
        Object.assign(p, { incerta: false, numero: String(r.numero), salvaEm: new Date().toISOString(), conteudo: enviado });
        redesenhar(); const h = document.getElementById('tp-numero'); if (h) h.focus();
        return { ok: true, numero: p.numero, ficar: true };
      } catch (e) {
        if (!(e && e.naoSalvou)) return parar(); // só é falha certa quando a ponte garante que nada foi gravado
        p.incerta = false; redesenhar();
        return { ok: false, msg: e.message, ajuda: 'orcamento-duvida' };
      } finally { clearTimeout(relogio); }
    },
  });
  AE.proposta = { texto, papel, whats, validoAte };
})();

AE.secao = 'inicio';
AE.ajuda([
  { id: 'vendedor', titulo: 'Meu nome não aparece', alvo: '#t1-vendedor', passos: ['Digite só as 2 primeiras letras do nome, sem acento.', 'Espere a lista abrir e clique no seu nome.', 'Se aparecer "Nenhum vendedor com esse nome", chame o responsável. O cadastro de vendedor é feito no Bling.'] },
  { id: 'vendedor-errado', titulo: 'Marquei o vendedor errado', alvo: '#t1-vendedor', passos: ['Clique em Trocar, ao lado do nome.', 'Escolha o nome certo.'] },
  { id: 'cliente', titulo: 'Não acho o cliente', alvo: '#t1-cliente', passos: ['Procure pelo CPF ou CNPJ, que é mais certeiro que o nome.', 'Pelo nome, tente só o primeiro nome ou só o sobrenome.', 'Se não achar, marque Consumidor para não parar a venda, ou chame o responsável para cadastrar.'] },
  { id: 'consumidor', titulo: 'Quando marcar Consumidor', alvo: '#t1-cliente', passos: ['Marque Consumidor quando o cliente não quer se identificar.', 'Se ele quer CPF ou CNPJ na nota, clique em Identificar cliente.'] },
  { id: 'tipo', titulo: 'Venda ou só orçamento?', alvo: '#t1-tipo', passos: ['Marque Venda se o cliente vai levar e pagar agora.', 'Marque Só orçamento se ele quer apenas saber o preço. Nada é cobrado.', 'Marcou errado? Volte ao Início e troque. Os produtos continuam na tela.'] },
  { id: 'sem-resposta', titulo: 'Apareceu "O Bling não respondeu"', alvo: '#t1-vendedor', passos: ['Aperte Enter no campo para procurar de novo.', 'Se continuar, veja se a internet está funcionando.', 'Se o Bling pediu login, entre de novo e recomece a venda.'] },
]);

AE.secao = 'produtos';
AE.ajuda([
  { id: 'produto', titulo: 'Não acho o produto', alvo: '#t2-busca', passos: ['Digite só uma parte do nome, por exemplo "disjuntor 20".', 'Se não aparecer, digite o código da etiqueta.', 'Tente a marca, por exemplo "steck" ou "sil".', 'Não apareceu? Chame o responsável, porque pode faltar o cadastro. Não venda com o nome de outro produto.'] },
  { id: 'leitor', titulo: 'O leitor não funciona', alvo: '#t2-busca', passos: ['Clique no campo "Procurar produto".', 'Passe o leitor de novo. O produto entra sozinho na lista.', 'Se nada aparecer no campo, confira o cabo do leitor.', 'Se o número aparecer e o produto não, procure pelo nome.'] },
  { id: 'quantidade', titulo: 'Coloquei a quantidade errada', alvo: '.t2-qtd', passos: ['Use os botões − e + ao lado do produto.', 'Para quantidade grande, clique no número e digite.', 'Para metro quebrado, use vírgula: 2,5.', 'Para tirar o produto, clique em "Tirar". Tirou sem querer? Clique em "Desfazer".'] },
  { id: 'cabo', titulo: 'Cabo: por metro ou por rolo?', alvo: '.t2-item', passos: ['Olhe o preço do produto antes de colocar a quantidade.', 'Se o preço é de 1 metro, 100 metros é quantidade 100.', 'Se o preço é do rolo inteiro, 1 rolo é quantidade 1.', 'O nome "C/100 MTS" não garante que o preço é do rolo. Na dúvida, pergunte ao responsável.'] },
  { id: 'preco', titulo: 'O preço está errado ou zerado', alvo: '.t2-item', passos: ['O preço vem do cadastro do Bling e não muda nesta tela.', 'Chame o responsável para corrigir o cadastro.', 'Depois, tire o produto da lista e coloque de novo.', 'Não use o desconto para acertar preço errado.'] },
  { id: 'estoque', titulo: 'Apareceu "sem estoque"', alvo: '.t2-item', passos: ['O estoque do Bling pode estar desatualizado. Veja se o produto está na prateleira.', 'Está na mão? Pode vender. Avise o responsável para acertar o estoque.', 'Não está? Fale com o responsável antes de prometer prazo ao cliente.'] },
  { id: 'desconto', titulo: 'Como dar desconto', alvo: '#t2-desc', passos: ['Coloque todos os produtos primeiro.', 'Para arredondar, use "Fechar por" e digite o valor final, por exemplo 100.', 'Para porcentagem, clique em "%". Para tirar um valor, clique em "R$".', 'Passou do máximo? Chame o gerente para liberar com a senha.', 'Para tirar o desconto, apague o número.'] },
  { id: 'gerente', titulo: 'Passou do desconto máximo', alvo: '#t2-desc', passos: ['Diminua o desconto, ou chame o gerente.', 'Ele clica em "Liberar com a senha do gerente" e digita a senha.', 'A liberação vale só para esta venda.', 'Mudou produto, quantidade ou desconto? Precisa liberar de novo.'] },
]);

AE.secao = 'pagamento';
AE.ajuda([
  { id: 'pagamento', titulo: 'Qual forma de pagamento eu marco?', alvo: '.t3-formas', passos: [
    'Pergunte ao cliente: "Vai ser no dinheiro, no Pix, no débito ou no crédito?"',
    'Clique na forma certa. Ela fica verde.',
    'No dinheiro, se o cliente disser com quanto vai pagar, digite o valor e veja o troco. Não é obrigatório.',
    'Sem forma escolhida, a venda não vai para o caixa.'] },
  { id: 'duas-formas', titulo: 'O cliente vai pagar de duas formas', alvo: '.t3-dividir', passos: [
    'Clique na primeira forma.',
    'Clique em "Dividir com outra forma" e escolha a segunda.',
    'Digite o valor da primeira. A tela calcula o que falta na segunda.',
    'Errou? Clique em "Tirar" e escolha de novo.'] },
  { id: 'a-prazo', titulo: 'O cliente quer boleto ou pagar a prazo', alvo: '#t3-prazo', passos: [
    'Só vale a partir da 3ª compra. Antes disso, o pagamento é à vista.',
    'O cliente precisa ter cadastro. Se está como Consumidor Final, volte para a primeira tela.',
    'Coloque em quantos dias vence e marque a confirmação.',
    'Na dúvida, chame o responsável antes de marcar.'] },
  { id: 'nao-enviou', titulo: 'Cliquei em enviar e deu erro', alvo: '#ae-avancar', passos: [
    'Leia o aviso vermelho. Ele diz o que não entrou no Bling.',
    'A venda continua na tela. Clique em "Enviar para o caixa" mais uma vez.',
    'Deu erro de novo? Clique em "Tela normal do Bling", faça a venda por lá e avise o responsável.'] },
  { id: 'nao-confirmou', titulo: 'O Bling não confirmou se salvou', alvo: '#ae-avancar', passos: [
    'Peça para o caixa olhar se o pedido chegou.',
    'Clique em "Enviar para o caixa". A tela primeiro procura o pedido, para não duplicar.',
    'O caixa recebeu e a tela não achou? Não envie de novo. Chame o responsável.'] },
]);

AE.secao = 'proposta';
AE.ajuda([
  { id: 'orcamento', titulo: 'O cliente só quer saber o preço', alvo: '#ae-avancar', passos: ['Confira os produtos e o total.', 'Veja se a validade está certa.', 'Clique em "Salvar orçamento".', 'Imprima ou copie o texto para o WhatsApp. Orçamento não passa no caixa e não emite nota.'] },
  { id: 'orcamento-mudar', titulo: 'Preciso mudar um produto, a quantidade ou o desconto', passos: ['Clique em "Mudar produtos ou desconto".', 'Arrume e siga em frente até a tela do orçamento.', 'A validade e a observação que você escreveu continuam guardadas.'] },
  { id: 'orcamento-whats', titulo: 'Quero mandar o orçamento no WhatsApp', alvo: '#tp-whats', passos: ['Salve o orçamento primeiro.', 'Clique no botão do WhatsApp. O texto já fica copiado.', 'Na conversa do cliente, cole com Ctrl+V.', 'Confira e envie. Nada é enviado sozinho.'] },
  { id: 'orcamento-errado', titulo: 'Salvei e vi um erro no orçamento', passos: ['Clique em "Voltar" e arrume.', 'Salve de novo. Ele sai com um número novo.', 'Anote o número antigo e peça ao responsável para excluir no Bling.'] },
  { id: 'orcamento-duvida', titulo: 'Deu erro ou demorou para salvar', passos: ['Leia a mensagem vermelha.', 'Se ela pedir para conferir, abra Vendas > Propostas comerciais no Bling.', 'Procure pelo cliente e pelo valor.', 'Se não estiver lá, clique em "Não está lá: salvar agora".'] },
  { id: 'orcamento-levou', titulo: 'O cliente resolveu levar agora', passos: ['Se ainda não salvou, clique em "Mudar vendedor ou cliente" e troque de orçamento para venda.', 'Se já salvou, abra a proposta no Bling e gere o pedido de venda por lá.'] },
]);

AE.secao = '';
// Painel de ajuda (F1) e passeio pela tela. Dono: diretor. Serve o balcão, o caixa e a simulação.
(function () {
  'use strict';
  const { el } = AE;
  const visivel = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const achar = (sel) => { const e = sel && document.querySelector(sel); return visivel(e) ? e : null; };
  AE.modo = 'balcao'; // 'caixa' troca a lista de tutoriais

  const CAIXA = [
    { id: 'cliente', titulo: 'Cliente quer CPF ou CNPJ na nota', alvo: '', passos: [
      'Abra a aba "Cliente", no alto da tela.',
      'Procure pelo nome, CPF ou CNPJ e escolha o cadastro certo.',
      'Não tem cadastro? Peça nome, CPF ou CNPJ e telefone, e cadastre.',
      'Faça isso antes de a nota sair. Se o cliente não quer se identificar, use "Consumidor final".'] },
    { id: 'pagamento', titulo: 'Qual forma de pagamento eu marco?', alvo: '', passos: [
      'Pergunte ao cliente: "Vai ser no dinheiro, no Pix, no débito ou no crédito?"',
      'Clique em "Enviar para o caixa" ou "Finalizar venda". A janela mostra as formas do Bling.',
      'Clique na forma certa ou aperte o número dela no teclado.',
      'O Bling já traz uma forma marcada em toda venda. Ela não é a escolha do cliente, por isso a tela sempre pergunta.',
      'O cliente mudou de ideia? O caixa escolhe a forma de novo antes de fechar.'] },
    { id: 'duas-formas', titulo: 'Cliente vai pagar de duas formas', alvo: '', passos: [
      'Abra a aba "Pagamento" e desça até a lista de parcelas.',
      'Na primeira linha, coloque o valor e a forma da primeira parte.',
      'Clique em "Adicionar outra parcela" e coloque o restante com a outra forma.',
      'Some as duas linhas: tem que dar o total da venda.',
      'Clique de novo em "Enviar para o caixa" ou "Finalizar venda", marque "Duas formas juntas" e confirme.'] },
    { id: 'nao-chegou', titulo: 'Enviei e não apareceu no caixa', alvo: '#ae-pdv-barra', passos: [
      'Espere uns 10 segundos. O caixa procura pedidos novos sozinho.',
      'No computador do caixa, veja se o botão "Caixa" está vermelho na barra preta de baixo.',
      'Anote o número do pedido que apareceu no balcão e use "Buscar venda", no alto da tela do caixa.',
      'Não achou? Volte ao balcão e veja se a venda ainda está aberta lá. Não lance tudo de novo antes de conferir, para não duplicar.'] },
    { id: 'nota', titulo: 'A nota (NFC-e) não foi autorizada', passos: [
      'Não feche a janela do erro. Leia o motivo que o Bling mostra.',
      'Tire uma foto da janela com o número do pedido.',
      'Se o motivo for CPF ou CNPJ, confira o número com o cliente e corrija na aba "Cliente".',
      'Qualquer outro motivo: chame o responsável com a foto. Não faça outra venda igual para tentar de novo.'] },
    { id: 'impressao', titulo: 'A nota saiu, mas não imprimiu', alvo: '#ae-pdv-barra', passos: [
      'Veja se a impressora está ligada, com papel e sem luz de erro.',
      'Se o Chrome abriu a janela de impressão, confirme nela.',
      'Na barra preta, "Imprimir auto" precisa estar vermelho no computador do caixa.',
      'A nota já vale mesmo sem o papel. Abra o pedido em "Buscar venda" e imprima de novo. Não emita outra.'] },
    { id: 'desistiu', titulo: 'O cliente desistiu da compra', alvo: '#btn_cancelar_venda', passos: [
      'Confira se a venda na tela é mesmo a do cliente que desistiu.',
      'Clique em "Excluir venda". Só abrir uma nova deixa o pedido antigo pendurado no caixa.',
      'A nota já saiu? Não exclua. Chame o responsável, porque a nota precisa ser cancelada.'] },
    { id: 'travou', titulo: 'A tela travou ou ficou estranha', alvo: '#ae-pdv-barra', passos: [
      'Anote o número do pedido, se já tiver um.',
      'Aperte F5 para recarregar a página.',
      'Procure o pedido pelo número em "Buscar venda" antes de lançar de novo.',
      'Continua ruim? Clique em "Tela normal" na barra preta. Volta a tela original do Bling e dá para vender. Depois avise o responsável.'] },
  ];
  // dúvidas do balcão que não pertencem a uma tela só
  const GERAIS = [
    { id: 'nao-chegou', titulo: 'Enviei e não apareceu no caixa', passos: ['Espere uns 10 segundos. O caixa procura pedidos novos sozinho.', 'Veja o número que apareceu na mensagem verde e peça para o caixa procurar por ele em "Buscar venda".', 'Não achou? Não lance de novo antes de conferir com o caixa, para não duplicar.'] },
    { id: 'desistiu', titulo: 'O cliente desistiu da compra', passos: ['Ainda não enviou? Clique em "Limpar venda", embaixo. Nada foi gravado no Bling.', 'Já enviou? Avise o caixa para excluir o pedido pelo número.'] },
    { id: 'travou', titulo: 'A tela travou ou ficou estranha', passos: ['Aperte F5. A venda que estava na tela volta sozinha.', 'Continua ruim? Clique em "Tela normal do Bling" e venda por lá. Depois avise o responsável.'] },
  ];
  const PASSEIO = {
    inicio: [['#t1-vendedor', 'Quem está vendendo', 'Digite 2 letras do seu nome e escolha na lista.'], ['#t1-cliente', 'Quem está comprando', 'Marque Consumidor, ou identifique o cliente se ele quer CPF ou CNPJ na nota.'], ['#t1-tipo', 'Venda ou só orçamento', 'Orçamento é para quem só quer saber o preço.'], ['#ae-avancar', 'Continuar', 'Se faltar alguma coisa, a tela avisa o que é.']],
    produtos: [['#t2-busca', 'Procure o produto', 'Digite parte do nome, o código, ou passe o leitor.'], ['.t2-qtd', 'Quantidade', 'Use − e +, ou digite. Para metro quebrado, use vírgula: 2,5.'], ['#t2-desc', 'Desconto', 'Coloque depois de todos os produtos.'], ['#ae-avancar', 'Continuar', 'Confira o total lá em cima antes de seguir.']],
    pagamento: [['.t3-formas', 'Forma de pagamento', 'Pergunte ao cliente e clique na forma certa. É obrigatório.'], ['.t3-dividir', 'Duas formas', 'Use quando o cliente paga uma parte de cada jeito.'], ['.t3-resumo', 'Confira com o cliente', 'Leia os produtos e o total em voz alta.'], ['#ae-avancar', 'Enviar para o caixa', 'Só aqui a venda é gravada no Bling.']],
    proposta: [['.ae-corpo', 'Confira o orçamento', 'Veja os produtos, o total e a validade.'], ['#ae-avancar', 'Salvar', 'Depois de salvar, dá para imprimir ou mandar no WhatsApp.']],
    caixa: [['#ae-pdv-barra', 'O pedido chega sozinho', 'O caixa apita quando o balcão envia. Clique no pedido na lateral direita para abrir.'], ['#btn_finalizar_venda', 'Finalizar venda', 'Clique aqui e marque como o cliente pagou de verdade, mesmo que o balcão já tenha marcado.'], ['', 'A nota', 'Confira o resumo e feche o pedido. Nota autorizada fecha a janela sozinha. Se der erro, ela fica aberta com o motivo.']],
  };

  const lista = () => (AE.modo === 'caixa' ? CAIXA : [...AE.ajudas, ...GERAIS]);
  let voltarPara = null;
  function fechar() { const p = document.getElementById('ae-ajuda'); if (!p) return; p.remove(); if (voltarPara && voltarPara.isConnected) voltarPara.focus(); voltarPara = null; }
  function abrir(id) {
    if (!document.getElementById('ae-ajuda')) voltarPara = document.activeElement; else document.getElementById('ae-ajuda').remove();
    const t = lista().find((x) => x.id === id);
    const botao = (texto, acao, classe) => el('button', { type: 'button', class: classe || '', onclick: acao }, texto);
    const itens = (l) => el('ul', {}, l.map((x) => el('li', {}, botao(x.titulo, () => abrir(x.id)))));
    const corpo = [];
    if (t) {
      const alvo = achar(t.alvo);
      corpo.push(el('ol', {}, t.passos.map((x) => el('li', {}, x))), el('footer', {}, botao('Outras dúvidas', () => abrir()), alvo && botao('Mostrar na tela', () => { fechar(); passear([[t.alvo, t.titulo, t.passos[0]]]); }, 'ae-ok')));
    } else {
      const chave = AE.modo === 'caixa' ? 'caixa' : AE.atual, daqui = lista().filter((x) => x.tela && x.tela === AE.atual), resto = lista().filter((x) => !daqui.includes(x));
      if (PASSEIO[chave]) corpo.push(botao(AE.modo === 'caixa' ? 'Me ensine a fechar uma venda' : 'Me explique esta tela', () => { fechar(); passear(PASSEIO[chave].filter((x) => !x[0] || achar(x[0]))); }, 'ae-ok ae-volta'));
      if (daqui.length) corpo.push(el('h3', {}, 'Nesta tela'), itens(daqui), el('h3', {}, 'Outras dúvidas'));
      corpo.push(itens(resto));
      if (AE.diagnostico) corpo.push(el('footer', {}, botao('Copiar dados para o suporte', AE.diagnostico, 'ae-link')));
    }
    const p = el('aside', { id: 'ae-ajuda', class: 'ae-pdv-ui', 'aria-label': 'Ajuda' }, el('header', {}, el('h2', {}, t ? t.titulo : 'Onde você travou?'), el('button', { type: 'button', 'aria-label': 'Fechar ajuda', onclick: fechar }, '✕')), corpo);
    p.addEventListener('keydown', (e) => { if (e.key !== 'F1') e.stopPropagation(); if (e.key === 'Escape') fechar(); });
    document.body.append(p); p.querySelector('button').focus();
  }
  // destaca um ponto por vez; não clica em nada pela pessoa
  function passear(passos, i = 0) {
    document.querySelectorAll('.ae-foco').forEach((x) => x.remove());
    if (i < 0 || i >= passos.length) return;
    const [sel, titulo, texto] = passos[i], alvo = achar(sel), ir = (n) => () => passear(passos, n);
    const luz = el('div', { class: 'ae-luz' }), balao = el('div', { class: 'ae-balao', role: 'dialog', 'aria-label': 'Tutorial' },
      el('b', {}, (passos.length > 1 ? (i + 1) + ' de ' + passos.length + ': ' : '') + titulo), el('p', {}, texto),
      el('footer', {}, el('button', { type: 'button', onclick: ir(-1) }, 'Sair'), i > 0 && el('button', { type: 'button', onclick: ir(i - 1) }, 'Voltar'),
        el('button', { type: 'button', class: 'ae-ok', onclick: ir(i + 1) }, i < passos.length - 1 ? 'Próximo' : 'Entendi')));
    const c = el('div', { class: 'ae-foco ae-pdv-ui' }, luz, balao);
    c.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') c.remove(); });
    document.body.append(c);
    if (alvo) {
      alvo.scrollIntoView({ block: 'nearest' });
      const r = alvo.getBoundingClientRect(), h = balao.offsetHeight, w = balao.offsetWidth;
      Object.assign(luz.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px' });
      const topo = r.bottom + h + 24 < innerHeight ? r.bottom + 16 : r.top - h - 16;
      balao.style.top = Math.max(12, Math.min(topo, innerHeight - h - 12)) + 'px';
      balao.style.left = Math.max(12, Math.min(r.left, innerWidth - w - 12)) + 'px';
    } else { luz.classList.add('ae-sem'); Object.assign(balao.style, { left: '50%', top: '40%', transform: 'translate(-50%,-50%)' }); }
    c.querySelector('.ae-ok').focus();
  }
  AE.abrirAjuda = abrir; AE.fecharAjuda = fechar;
  document.addEventListener('keydown', (e) => { if (e.key === 'F1' && !AE.ajudaDesligada) { e.preventDefault(); abrir(); } }, true);
})();

(function () {
  'use strict';
  // Regra: só entra NOME (id, name, tipo, chave). Nunca entra value, texto de célula, conteúdo de campo oculto ou de senha, nem código da página.
  const limpo = (s) => String(s || '').replace(/\d{4,}/g, '#').slice(0, 80);
  const phps = (t) => [...new Set((String(t).match(/[\w/.-]+\.php/g) || []))].slice(0, 30);
  const tentar = (f) => { try { return f(); } catch (e) { return 'erro ao ler'; } };
  // eslint-disable-next-line no-undef
  const loja = () => (typeof store !== 'undefined' ? store : window.store);

  // número escrito como texto: guarda só o jeito de escrever ("9.999,99"), para saber se é vírgula ou ponto
  const NUMERICO = /pre[cç]o|valor|quant|qtd|desc|total|estoque|saldo|unit/i;
  const jeito = (k, x) => (typeof x === 'string' && NUMERICO.test(k) && /^\s*-?[\d.,]{1,14}\s*$/.test(x) ? 'texto ' + x.trim().replace(/\d/g, '9') : null);
  function forma(v, prof, vistos) {
    if (v === null) return 'null';
    if (Array.isArray(v)) return v.length ? [forma(v[0], prof - 1, vistos)] : [];
    if (typeof v !== 'object') return typeof v;
    if (v.nodeType || v === window || vistos.includes(v) || prof <= 0) return 'objeto';
    const r = {};
    Object.keys(v).slice(0, 80).forEach((k) => { r[limpo(k)] = tentar(() => jeito(k, v[k]) || forma(v[k], prof - 1, vistos.concat([v]))); });
    return r;
  }
  function campos() {
    const $ = window.jQuery;
    return [...document.querySelectorAll('input,select,textarea,button,[role="button"],a[id],[contenteditable="true"]')].filter((e) => e.id !== 'ae-raio-x').slice(0, 900).map((e) => {
      const d = { tag: e.tagName.toLowerCase(), id: limpo(e.id), name: limpo(e.getAttribute('name')), tipo: e.getAttribute('type') || '', classe: limpo(e.className), visivel: e.getClientRects().length > 0 };
      if (d.tipo === 'hidden' || d.tipo === 'password') return { tag: d.tag, id: d.id, name: d.name, tipo: d.tipo };
      d.dica = limpo(e.getAttribute('placeholder'));
      const rot = e.labels && e.labels[0]; if (rot) d.rotulo = limpo([...rot.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' '));
      let pai = []; for (let x = e.parentElement, i = 0; x && i < 3; x = x.parentElement, i++) pai.push(x.tagName.toLowerCase() + (x.id ? '#' + limpo(x.id) : '') + (x.className && typeof x.className === 'string' ? '.' + limpo(x.className).split(/\s+/)[0] : ''));
      d.dentroDe = pai;
      if (d.tag === 'select') { const o = [...e.options]; d.opcoes = o.length; if (o.some((x) => /dinheiro/i.test(x.text))) d.formasDePagamento = o.map((x) => limpo(x.text.trim())); }
      if ($) { const a = tentar(() => $(e).data('ui-autocomplete') || $(e).data('autocomplete')); if (a && a.options) d.busca = typeof a.options.source === 'string' ? a.options.source.split('?')[0] : phps(a.options.source); }
      if ($ && $._data) { const ev = tentar(() => $._data(e, 'events')); if (ev && typeof ev === 'object') d.eventos = Object.keys(ev); }
      return d;
    });
  }
  // eventos que o Bling liga no documento ou em um contêiner, e não no próprio campo: só tipo e seletor
  function delegados() {
    const $ = window.jQuery; if (!$ || !$._data) return 'sem jQuery';
    return [document, document.body, ...document.querySelectorAll('[id]')].slice(0, 3000).map((e) => {
      const ev = tentar(() => $._data(e, 'events')); if (!ev || typeof ev !== 'object') return null;
      const l = Object.keys(ev).flatMap((t) => [...ev[t]].filter((h) => h.selector).map((h) => t + ' ' + limpo(h.selector)));
      return l.length ? { onde: e === document ? 'document' : e.tagName.toLowerCase() + '#' + limpo(e.id), eventos: [...new Set(l)] } : null;
    }).filter(Boolean);
  }
  // onde ficam o painel verde "Venda" e a coluna de pedidos: só seletor, posição e tamanho dos blocos, sem o texto
  function posicoes() {
    const folha = (re) => [...document.querySelectorAll('body *')].find((e) => !/^(SCRIPT|STYLE)$/.test(e.tagName) && e.getClientRects().length && re.test((e.textContent || '').trim()) && ![...e.children].some((c) => re.test((c.textContent || '').trim())));
    const subir = (e) => {
      const l = [];
      for (let x = e, i = 0; x && x !== document.documentElement && i < 10; x = x.parentElement, i++) {
        const c = x.getBoundingClientRect();
        l.push({ seletor: x.tagName.toLowerCase() + (x.id ? '#' + limpo(x.id) : '') + (typeof x.className === 'string' && x.className.trim() ? '.' + limpo(x.className.trim()).split(/\s+/).join('.') : ''),
          x: Math.round(c.left), y: Math.round(c.top), largura: Math.round(c.width), altura: Math.round(c.height), posicao: getComputedStyle(x).position });
      }
      return l;
    };
    return { janela: { largura: innerWidth, altura: innerHeight, rolagem: Math.round(scrollY) },
      painelVenda: subir(folha(/^Venda(\s*-\s*Pedido\s*\d+)?$/)), botaoFinalizar: subir(document.getElementById('btn_finalizar_venda')),
      colunaPedidos: subir(folha(/^Pedido\s*\d+$|^Nenhum\s+pedido\s+cadastrado$/i)) };
  }
  function funcoes(o) {
    const nomes = new Set(); for (let x = o; x && x !== Object.prototype; x = Object.getPrototypeOf(x)) Object.getOwnPropertyNames(x).forEach((k) => nomes.add(k));
    return [...nomes].slice(0, 400).map((k) => tentar(() => {
      const v = o[k]; if (typeof v !== 'function') return k + ': ' + typeof v;
      const s = Function.prototype.toString.call(v), par = (s.match(/^[^(]*\(([^)]*)\)/) || [])[1] || '';
      return { nome: k, parametros: par.split(',').map((x) => x.split('=')[0].trim()).filter((x) => /^[\w$.]+$/.test(x)), chama: phps(s) };
    }));
  }
  // mesma busca que o Bling faz quando alguém digita; guarda só os nomes e os tipos do primeiro resultado
  function busca(id, termo) {
    const $ = window.jQuery, e = document.getElementById(id), a = $ && e && ($(e).data('ui-autocomplete') || $(e).data('autocomplete'));
    if (!a || typeof a.source !== 'function') return Promise.resolve('sem busca');
    return new Promise((ok) => {
      setTimeout(() => ok('não respondeu'), 6000);
      try { a.source({ term: termo }, (l) => ok({ resultados: Array.isArray(l) ? Math.min(l.length, 50) : typeof l, formato: tentar(() => forma(l, 4, [])) })); } catch (x) { ok('erro ao buscar'); }
    });
  }
  async function buscas() {
    const r = {};
    for (const [id, termo] of [['nome_vendedor', 'a'], ['nomeVendedor', 'a'], ['contato', 'consumidor'], ['busca_produto', 'cabo'], ['produto', 'cabo']]) if (document.getElementById(id)) r[id] = await busca(id, termo);
    return r;
  }
  function globais() {
    const f = document.createElement('iframe'); f.style.display = 'none'; document.body.append(f);
    const base = new Set(Object.getOwnPropertyNames(f.contentWindow)); f.remove();
    return Object.getOwnPropertyNames(window).filter((k) => !base.has(k) && !/^\d+$/.test(k)).slice(0, 600).map((k) => limpo(k) + ': ' + tentar(() => typeof window[k]));
  }
  let ocupado = false;
  async function baixar() {
    if (ocupado) return;
    ocupado = true;
    const r = {
      pagina: location.pathname + (/^#[a-z]+$/i.test(location.hash) ? location.hash : ''), versao: '1.1.0',
      campos: tentar(campos),
      delegados: tentar(delegados),
      posicoes: tentar(posicoes),
      estado: tentar(() => forma(loja().state, 6, [])),
      frenteCaixa: window.frenteCaixa ? tentar(() => funcoes(window.frenteCaixa)) : 'não existe',
      globais: tentar(globais),
      formasPagamento: tentar(() => forma(window.formasPagamento, 4, [])),
      buscas: await buscas().catch(() => 'erro ao ler'),
      enderecos: tentar(() => [...new Set(performance.getEntriesByType('resource').filter((x) => /xmlhttprequest|fetch/.test(x.initiatorType)).map((x) => limpo(new URL(x.name).pathname)))]),
    };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' }));
    a.download = 'raio-x-' + (location.pathname.includes('orcamentos') ? 'orcamento' : 'caixa') + '.json';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    ocupado = false;
  }
  AE.raioX = baixar;
})();
// ---------- partida do beta ----------
// Roda ao lado do script 3.0.3 e não mexe nele: só põe dois botões na página.
// As telas usam dados de exemplo (AE.falso); nenhuma função do Bling é chamada.
(function () {
  'use strict';
  const VERSAO = '4.0.0-beta.3', el = AE.el;
  AE.falso.clientes.forEach((c) => { c.telefone = ''; });
  AE.falso.produtos.forEach((p) => { p.gtin = p.codigo; });
  let n = 0;
  const fingir = (lista) => (v) => new Promise((ok) => setTimeout(() => { lista.push(JSON.parse(JSON.stringify(v))); ok({ numero: 'TESTE-' + (++n) }); }, 150));
  AE.ponte({ salvarPedido: fingir(AE.falso.pedidos), salvarProposta: fingir(AE.falso.propostas) });
  AE.telas.pagamento.rotulo = () => 'Terminar o teste';
  AE.telas.proposta.rotulo = ((r) => (v) => { const t = typeof r === 'function' ? r(v) : r; return t + (/salvar/i.test(t) ? ' (teste)' : ''); })(AE.telas.proposta.rotulo);
  AE.ajudaDesligada = true; // F1 só vale com o beta aberto

  const css = document.createElement('style'); css.id = 'ae-beta-css'; css.textContent = `
.ae-app :where(button,input,select,textarea,label,table,th,td,h2,h3,p,ul,ol,li){float:none;letter-spacing:normal;text-transform:none;text-indent:0;text-shadow:none}
.ae-app :where(button,input,select,textarea){width:auto;height:auto;max-width:100%;margin:0;box-shadow:none}
.ae-app :where(label){width:auto;color:inherit}
.ae-app :where(table,tr,th,td){background:none}

.ae-app{--ae-vermelho:#C8102E;--ae-verde:#2E7D43;--ae-tinta:#1E1E1E;--ae-suave:#555;--ae-linha:#C9C9C9;--ae-fundo:#F4F4F4;position:fixed;inset:0;z-index:99980;display:flex;flex-direction:column;background:#fff;color:var(--ae-tinta);font:500 16px/1.45 Inter,system-ui,sans-serif}
.ae-app *{box-sizing:border-box}
.ae-cab{display:flex;gap:24px;align-items:center;justify-content:space-between;padding:12px 24px;background:var(--ae-tinta);color:#fff}
.ae-passos{display:flex;gap:24px;margin:0;padding:0;list-style:none;font-weight:600}
.ae-passos li{opacity:.65;padding:4px 0;border-bottom:3px solid transparent}
.ae-passos li.ae-feito{opacity:.9}
.ae-passos li[aria-current]{opacity:1;border-color:var(--ae-vermelho)}
.ae-resumo{display:flex;gap:16px;align-items:baseline;min-width:0}
.ae-resumo span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ae-resumo strong{font-size:26px;white-space:nowrap}
.ae-corpo{flex:1;min-height:0;overflow:auto;padding:24px;outline:0}
.ae-corpo>*{max-width:1100px;margin-inline:auto}
.ae-pe{display:flex;gap:10px;align-items:center;padding:12px 24px;border-top:1px solid var(--ae-linha);background:#fff}
.ae-espaco{flex:1}
.ae-aviso{margin:0;padding:12px 24px;background:var(--ae-vermelho);color:#fff;font-weight:700}
.ae-aviso:empty{display:none}
.ae-aviso[data-tipo="certo"]{background:var(--ae-verde)}
.ae-app .ae-aviso button{margin-left:8px;min-height:32px;background:transparent;color:#fff;border-color:#fff}
.ae-app h2{margin:0 0 12px;font:700 22px/1.25 Inter,system-ui,sans-serif}
.ae-app h3{margin:0 0 8px;font:700 17px/1.3 Inter,system-ui,sans-serif}
.ae-app section{margin-bottom:28px}
.ae-app button{min-height:46px;padding:0 18px;border:1px solid #999;border-radius:9px;background:#fff;color:var(--ae-tinta);font:700 16px Inter,system-ui,sans-serif;cursor:pointer}
.ae-app button:disabled{opacity:.55;cursor:default}
.ae-app button.ae-ok{border-color:var(--ae-vermelho);background:var(--ae-vermelho);color:#fff}
.ae-app .ae-campo{display:flex;flex-direction:column;gap:6px;margin-bottom:16px;font-weight:600}
.ae-app input,.ae-app select,.ae-app textarea{min-height:46px;padding:8px 12px;border:1px solid #888;border-radius:9px;background:#fff;color:var(--ae-tinta);font:500 17px Inter,system-ui,sans-serif}
.ae-app :focus-visible{outline:3px solid #1A73E8;outline-offset:2px}
.ae-app .ae-opcoes{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
.ae-app .ae-opcoes button{min-height:58px;border:2px solid var(--ae-linha);text-align:left}
.ae-app .ae-opcoes button[aria-pressed="true"]{border-color:var(--ae-verde);background:var(--ae-verde);color:#fff}
.ae-app table{width:100%;border-collapse:collapse}
.ae-app th,.ae-app td{padding:10px 8px;border-bottom:1px solid #DDD;text-align:left}
.ae-app .ae-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.ae-app .ae-dica{color:var(--ae-suave);font-size:14px}
@media(max-width:800px){.ae-cab{flex-wrap:wrap;gap:8px;padding:10px 14px}.ae-passos{gap:14px}.ae-corpo{padding:16px 14px}.ae-pe{flex-wrap:wrap;padding:10px 14px}}


.ae-app{--ae-verde:#2E7D43;--bl:#3A8449;--ae-tinta:#3D4754;--ae-suave:#5B6673;--ae-linha:#CDD3DA;--ae-fundo:#F0F2F5;display:grid;grid-template:58px 60px minmax(0,1fr) auto 76px/minmax(0,48fr) minmax(0,52fr);border-radius:6px;overflow:hidden;box-shadow:0 1px 4px #0002}

.ae-app[data-tipo="orcamento"]::before{content:"Orçamento"}
.ae-app::before{content:"Venda";grid-area:1/1/2/-1;padding-left:20px;background:var(--bl);color:#fff;font:700 24px/58px Inter,system-ui,sans-serif}
.ae-cab,.ae-resumo{display:contents}
.ae-resumo span{grid-area:1/2;align-self:center;justify-self:end;max-width:100%;padding-right:20px;color:#fff;font-weight:700}
.ae-resumo strong{grid-area:5/2;color:var(--ae-tinta);z-index:1;align-self:center;justify-self:end;padding-right:20px;font-size:34px;font-weight:800;pointer-events:none}
.ae-resumo strong::before{content:"Total ";font-size:18px;font-weight:500}

.ae-passos{grid-area:2/1;z-index:1;align-self:center;gap:0;padding:0 14px}
.ae-passos li{flex:1;margin-left:-10px;padding:9px 6px 9px 20px;border:0;background:#D3D8DF;color:var(--ae-tinta);opacity:1;font-size:15px;font-weight:700;text-align:center;clip-path:polygon(0 0,calc(100% - 13px) 0,100% 50%,calc(100% - 13px) 100%,0 100%,13px 50%)}
.ae-passos li:first-child{margin-left:0;clip-path:polygon(0 0,calc(100% - 13px) 0,100% 50%,calc(100% - 13px) 100%,0 100%)}
.ae-passos li:last-child{clip-path:polygon(0 0,100% 0,100% 100%,0 100%,13px 50%)}
.ae-passos li.ae-feito{opacity:1}
.ae-passos li[aria-current]{background:var(--bl);color:#fff}

.ae-corpo{grid-area:2/1/4/-1;padding:0}
.ae-corpo>*{max-width:none}
.ae-corpo>:not(.ae-duas){padding:68px 20px 20px}
.ae-duas{display:grid;grid-template-columns:minmax(0,48fr) minmax(0,52fr);height:100%}
.ae-esq{overflow:auto;margin-top:60px;padding:6px 20px 20px}
.ae-dir{overflow:auto;border-left:1px solid #E1E5EA;padding:8px 14px}
.ae-aviso{grid-area:4/1/5/-1}

.ae-pe{grid-area:5/1/6/-1;padding:0 20px;border-color:#E1E5EA}
.ae-pe .ae-espaco,.ae-pe button{order:3}
.ae-pe #ae-limpar{order:0}.ae-pe #ae-avancar{order:2;min-width:220px}.ae-pe .ae-espaco{display:none}
.ae-pe button:not([id]){order:1}.ae-pe button:first-child{order:3;border-color:transparent;background:none;text-decoration:underline}

.ae-app h2{font-size:19px}
.ae-app section{margin-bottom:22px}
.ae-app button{min-height:42px;border-color:var(--bl);border-radius:7px;color:var(--ae-verde);font-size:15px}
.ae-app button.ae-ok{border-color:var(--bl);background:var(--bl);color:#fff}
.ae-app .ae-campo{font-size:14px}
.ae-app input,.ae-app select,.ae-app textarea{min-height:42px;border-color:#B9C1CA;border-radius:7px}
.ae-app .ae-opcoes button{min-height:62px;border:1px solid var(--ae-linha);color:var(--ae-tinta);box-shadow:0 1px 3px #0001}
.ae-app .ae-opcoes button[aria-pressed="true"]{border-color:var(--ae-verde);background:var(--ae-verde);color:#fff}
.ae-app th{font-size:15px}.ae-app td{font-size:15px;border-color:#E1E5EA}
.ae-valor{display:flex;flex-direction:column;gap:6px;min-width:0}
.ae-valor span{font-size:14px;font-weight:600}
.ae-valor strong{padding:7px 12px;border:1px solid var(--ae-linha);border-radius:7px;background:var(--ae-fundo);font-size:21px;font-weight:800}
@media(max-width:800px){.ae-app{display:flex}.ae-app::before{flex:none}.ae-resumo span{display:none}.ae-resumo strong{order:3;align-self:flex-end;padding:6px 14px}.ae-passos{align-self:stretch;padding:10px 14px;order:0}.ae-corpo{order:1}.ae-aviso{order:2}.ae-pe{order:4;padding:10px 14px}.ae-duas{grid-template-columns:minmax(0,1fr);height:auto}.ae-esq{margin:0}.ae-dir{border:0}.ae-corpo>:not(.ae-duas){padding:16px}}

.ae-vazio{margin:0;padding:22vh 16px 0;color:var(--ae-suave);text-align:center}


.ae-pdv-ui footer:not(.ae-pe){display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.ae-pdv-ui footer:not(.ae-pe) button,#ae-ajuda .ae-volta{min-height:44px;padding:0 18px;border:1px solid #999;border-radius:9px;background:#fff;color:#1E1E1E;font:700 15px Inter,system-ui,sans-serif;cursor:pointer}
.ae-pdv-ui footer:not(.ae-pe) .ae-ok,#ae-ajuda .ae-volta{border-color:#3A8449;background:#3A8449;color:#fff}
.ae-pdv-ui footer:not(.ae-pe) .ae-link{border-color:transparent;margin-right:auto;padding:0;text-decoration:underline;font-weight:600}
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
#ae-ajuda h3{margin:18px 0 0;font:700 15px Inter,system-ui,sans-serif;color:#555}
.ae-app~#ae-ajuda{bottom:71px}
@media(max-width:800px){.ae-app~#ae-ajuda{bottom:0}}

.ae-app .t1-opcoes{grid-template-columns:repeat(2,minmax(0,1fr))}
.ae-app .t1-opcoes small{display:block;font-size:14px;font-weight:500}
.ae-app .t1-entrada{display:block;width:100%;margin:0}
.ae-app .t1-cliente{margin-top:12px}
.ae-app .t1-atalhos{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
.ae-app .t1-lista{list-style:none;margin:4px 0 0;padding:4px;border:1px solid var(--ae-linha);border-radius:9px;background:#fff;max-height:280px;overflow:auto}
.ae-app .t1-lista[hidden]{display:none}
.ae-app .t1-lista li{min-height:44px;margin:0;padding:10px 12px;border-radius:6px;cursor:pointer}
.ae-app .t1-lista li[aria-selected="true"]{background:#E8E8E8}
.ae-app .t1-lista small,.ae-app .t1-marcado small{display:block;color:var(--ae-suave);font-size:14px}
.ae-app .t1-dica{margin:8px 0 0;min-height:21px;font-size:15px}
.ae-app .t1-dica.t1-falhou{color:#A50D26;font-weight:700}
.ae-app .t1-marcado{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 14px;border:2px solid var(--ae-verde);border-radius:9px;background:#F1F8F3}
.ae-app .t1-marcado b{display:block;font-size:17px;overflow-wrap:anywhere}
.ae-app .t1-marcado button{flex:none}
@media(max-width:520px){.ae-app .t1-opcoes{grid-template-columns:1fr}}


.t2 [hidden]{display:none!important}
.t2 input{width:100%}
.t2 input.ruim{border:2px solid var(--ae-vermelho)}
.t2-rot{display:block;margin:0 0 6px;font-weight:700}
.t2-busca{position:relative}
.ae-app .t2-busca input{height:48px;font-size:17px}
.t2-lista{position:absolute;z-index:20;left:0;right:0;top:100%;margin-top:4px;background:#fff;border:1px solid var(--ae-linha);border-radius:9px;box-shadow:0 10px 28px rgba(0,0,0,.18);max-height:min(380px,50vh);overflow:auto}
.t2-op{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 14px;padding:10px 14px;cursor:pointer;border-bottom:1px solid #EEE}
.t2-op>:nth-child(even){text-align:right}
.t2-op:hover,.t2-op[aria-selected=true]{background:#ECECEC}
.t2 b{font-weight:600;overflow-wrap:anywhere}
.t2 small{font-size:14px;color:var(--ae-suave)}
.t2 small.t2-alerta{color:#8A4B00;font-weight:600}
.t2-msg{padding:14px;color:var(--ae-suave)}
.t2-recado{display:flex;flex-wrap:wrap;gap:12px;align-items:center;min-height:26px;margin:10px 0;font-weight:600}
.t2-recado.bom{color:var(--ae-verde)}
.t2-item{display:grid;grid-template-columns:minmax(0,1fr) 150px 92px 66px;gap:10px;align-items:center;padding:12px 0;border-top:1px solid var(--ae-linha)}
.t2-item b{display:block}
.t2-cabeca{border:0;padding:6px 0 10px;font-weight:700}.t2-cabeca span:nth-child(n+2){text-align:center}
.ae-app .t2-item [data-tirar]{padding:0;border-color:transparent;color:#B3261E}
.t2-qtd{display:flex;gap:4px}
.ae-app .t2-qtd button{width:38px;padding:0;font-size:22px}
.ae-app .t2-qtd input{width:66px;padding:0 4px;text-align:center}
.t2-tot{text-align:right;font-weight:700;white-space:nowrap}
.t2-vazio{padding:22vh 16px 0;color:var(--ae-suave);text-align:center}
.t2-lado{border-top:1px solid #E1E5EA;padding-top:16px}
.t2-modos{display:flex;gap:6px;margin-bottom:8px}
.ae-app .t2-modos button{flex:1 1 auto;padding:0 10px;white-space:nowrap}
.ae-app .t2-modos button[aria-pressed=true]{background:var(--ae-tinta);border-color:var(--ae-tinta);color:#fff}
.t2-erro{margin:8px 0 0;color:#A50D26;font-weight:600;font-size:15px}
.t2-lin{display:flex;justify-content:space-between;gap:10px;padding:5px 0}
.t2-modos~div{margin-top:12px}
.t2-g{margin-top:6px;padding-top:12px;border-top:1px solid var(--ae-linha);font-size:22px;font-weight:800}
.t2-erro.bom{color:var(--ae-verde)}
.t2-libera{margin-top:10px}
.t2-libera>button{width:100%}
.t2-senha{display:block;margin-bottom:8px;font-weight:600}
.t2-oculto{-webkit-text-security:disc}
.t2-ok{margin:0;color:var(--ae-verde);font-weight:600;font-size:15px}
.t2-libera .t2-modos{margin:8px 0 0}
.ae-app .t2-libera .t2-link{min-height:40px;margin-top:4px;border:0;background:none;text-decoration:underline;font-weight:500;font-size:15px}
@media(max-width:620px){.t2-item{grid-template-columns:minmax(0,1fr) auto}.t2-cabeca{display:none}.t2-item>:first-child{grid-column:1/-1}.t2-item>:last-child{grid-column:1/-1;justify-self:start}}

.t3-tres{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.t3-pagar>*+*{margin-top:14px}
.ae-app .t3-formas{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
.ae-app .t3-formas button{padding:8px 14px}
.t3-formas small{display:block;font-weight:500;font-size:13px}
.t3-linha{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:end;padding-top:12px;border-top:1px solid #E1E5EA}
.t3-linha>strong{flex:1 1 110px;align-self:center}
.ae-app .t3-campo{margin:0}
.t3-campo input,.t3-campo select{width:126px}
.t3-campo input[readonly]{background:var(--ae-fundo)}
.t3-troco{font-size:20px}
.t3-check{display:flex;gap:12px;align-items:center;font-weight:600}
.ae-app .t3-check input{width:24px;height:24px;min-height:0}

.ae-app:has(.t3) #ae-avancar{border-color:var(--ae-vermelho);background:var(--ae-vermelho)}


.ae-app .tp-duas{display:flex;flex-wrap:wrap;gap:0 40px}
.ae-app .tp-duas>div{flex:2 1 480px;min-width:0}
.ae-app .tp-lado{flex:1 1 280px;min-width:0}
.ae-app .tp-quem{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}
.ae-app .tp-quem p,.ae-app .tp-quem h3{margin:0;overflow-wrap:anywhere}
.ae-app td{overflow-wrap:anywhere}
.ae-app .tp-botoes{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0}
.ae-app .tp-duvida{padding:18px;border:3px solid #C8102E;border-radius:12px}
.ae-app .tp-pronta{padding:18px;border:3px solid #2E7D43;border-radius:12px}
.ae-app .tp-pronta h2{color:#1F6B35;font-size:28px}
.ae-app .tp-pronta textarea{width:100%}
.ae-app #tp-numero:focus-visible,.ae-app #tp-duvida:focus-visible{outline:0}

.ae-app .tp-duas{flex-direction:row-reverse}

#ae-beta-barra{position:fixed;top:10px;right:64px;z-index:99970;display:flex;gap:6px}
#ae-beta-barra[hidden]{display:none}
#ae-beta-barra #ae-beta-botao{padding:5px 10px;border:2px solid #1E1E1E;background:#FFD84A;color:#1E1E1E;font-size:13px}
#ae-beta-menu{position:absolute;top:44px;right:0;width:290px;padding:14px;border-radius:9px;background:#fff;box-shadow:0 8px 28px rgba(0,0,0,.3)}
#ae-beta-menu[hidden]{display:none}
#ae-beta-menu p{margin:0 0 10px;color:#1E1E1E;font:600 14px/20px Inter,system-ui,sans-serif}
#ae-beta-menu button+button{margin-top:8px}
#ae-beta-barra button:focus-visible,#ae-beta-faixa button:focus-visible{outline:3px solid #1E1E1E;outline-offset:2px}
#ae-beta-barra button,#ae-beta-faixa button{width:auto;height:auto;margin:0;padding:8px 14px;border:0;border-radius:7px;background:#1A5FB4;color:#fff;font:700 14px/20px Inter,system-ui,sans-serif;text-transform:none;letter-spacing:normal;cursor:pointer}
#ae-beta-barra #ae-beta-menu button{display:block;width:100%}
#ae-beta-faixa{position:fixed;left:0;right:0;top:0;z-index:99981;display:flex;gap:14px;align-items:center;justify-content:center;height:44px;padding:0 14px;background:#FFD84A;color:#1E1E1E;font:600 14px/18px Inter,system-ui,sans-serif}
#ae-beta-faixa button{padding:5px 12px;background:#1E1E1E}
.ae-app{inset:44px 0 0 0;border-radius:0}
body:has(.ae-app) #ae-pdv-barra{display:none!important}
`; document.head.append(css);
  const barra = el('div', { id: 'ae-beta-barra' }), faixa = el('div', { id: 'ae-beta-faixa', role: 'note' },
    el('span', {}, 'TESTE: venda feita aqui não vale. Nada vai para o Bling nem para o caixa. (beta ' + VERSAO.split('beta.')[1] + ')'), el('button', { type: 'button', onclick: fechar }, 'Fechar o teste'));
  function abrir() {
    if (document.querySelector('.ae-app')) return;
    mostrarMenu(false); barra.hidden = true; AE.ajudaDesligada = false;
    document.body.append(faixa); AE.iniciar(document.body, { telaNormal: fechar, sobre: 'div.container-painel-base', folga: 44,
      aoEncaixar: (r) => { faixa.style.cssText = r ? 'top:' + Math.round(r.top) + 'px;left:' + Math.round(r.left) + 'px;right:' + Math.round(document.documentElement.clientWidth - r.right) + 'px' : ''; } });
  }
  function fechar() {
    if (AE.fecharAjuda) AE.fecharAjuda();
    document.querySelectorAll('.ae-app, .ae-foco').forEach((x) => x.remove());
    faixa.remove(); barra.hidden = false; AE.ajudaDesligada = true;
  }
  // um botão só, discreto; as opções ficam dentro, para ninguém abrir o teste achando que é venda
  const menu = el('div', { id: 'ae-beta-menu', hidden: true }, el('p', {}, 'Isto é só teste. Para vender, use a tela normal do Bling.'));
  const abre = el('button', { type: 'button', id: 'ae-beta-botao', 'aria-expanded': 'false', 'aria-controls': 'ae-beta-menu', onclick: () => mostrarMenu(menu.hidden) }, 'BETA');
  function mostrarMenu(sim) { menu.hidden = !sim; abre.setAttribute('aria-expanded', String(sim)); }
  document.addEventListener('click', (e) => { if (!barra.contains(e.target)) mostrarMenu(false); });
  barra.addEventListener('keydown', (e) => { if (e.key === 'Escape') { mostrarMenu(false); abre.focus(); } });
  barra.append(abre, menu);
  if (/pdv\.php/.test(location.pathname)) menu.append(el('button', { type: 'button', id: 'ae-beta-abrir', onclick: abrir }, 'Testar a tela nova (não vale venda)'));
  menu.append(el('button', { type: 'button', id: 'ae-beta-raio-x', title: 'Baixa um arquivo com os nomes dos campos da tela, sem valores nem dados de clientes', onclick: AE.raioX }, 'Baixar raio-X (para o suporte)'));
  document.body.append(barra);
})();
