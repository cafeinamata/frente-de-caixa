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
  const CHAVE = 'ae-pdv-gerente', CHAVE_ERROS = 'ae-pdv-gerente-erros';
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
