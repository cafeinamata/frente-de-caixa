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

