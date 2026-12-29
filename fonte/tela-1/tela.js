// Tela 1 do Frente de Caixa: vendedor, cliente e tipo (venda ou só orçamento).
// Só busca no Bling. Quem escreve lá é lancarInicio (bling.js), chamada no envio pela tela 3.
(function () {
  'use strict';
  const el = AE.el;
  const CFG = { minLetras: 2, esperaBusca: 250, limiteBusca: 10000, recentes: 6 };
  const CHAVE_RECENTES = 'ae-pdv-vendedores-recentes';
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
