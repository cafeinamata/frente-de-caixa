  // ---------- aba "Vendas do dia", por cima do Frente de Caixa ----------
  // Tudo mora num shadow DOM: o estilo do Bling não entra e o nosso não sai. Nada é gravado no Bling.
  const el = (tag, props = {}, ...filhos) => {
    const e = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
      if (v === null || v === undefined || v === false) return;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e) e[k] = v; else e.setAttribute(k, v === true ? '' : v);
    });
    e.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
    return e;
  };
  const dois = (n) => String(n).padStart(2, '0');
  const diaDe = (atras) => { const d = new Date(); d.setDate(d.getDate() - atras); return { br: dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + '/' + d.getFullYear(), iso: d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate()) }; };
  const reais = (v) => { const n = Number(v); return Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : String(v || ''); };
  const simples = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const semZeros = (s) => String(s || '').replace(/^0+/, '');
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  // códigos da tela do Bling (não são os da API); só o 6 foi visto, o filtro da tela tem a palavra final
  const PADRAO = { 5: 'Rejeitada', 6: 'Autorizada', 7: 'Emitida DANFE', 10: 'Denegada' };
  const NAO_ABRE = 'Não consegui abrir a lista de notas do Bling. Confira se o Bling não pediu login de novo e clique em Tentar de novo.';

  let raiz = null, painel = null, quadro = null, nomes = {}, notas = [], total = 0, atras = 0, escolhida = null, vez = 0, tApagar = 0, tNota = 0, imprimindo = false, volta = null;
  const ref = {};

  // prepara o quadro assim que a página dele começa a abrir, antes de o Bling pedir a lista ou mandar imprimir
  function prepararCedo(f, caminho, preparar) {
    const t = setInterval(() => {
      if (!f.isConnected) { clearInterval(t); return; }
      try { const w = f.contentWindow; if (caminho.test(w.location.pathname)) { preparar(w); clearInterval(t); } } catch (e) { clearInterval(t); /* outra origem: o aviso vem de quem espera */ }
    }, 20);
  }

  // ---------- lista ----------
  // O quadro abre a lista de NFC-e escondida. O sandbox impede que ela troque a página do caixa ou abra janelas.
  async function lista(dia) {
    if (!quadro || !quadro.isConnected) {
      quadro = el('iframe', { name: 'ae-vendas-lista', title: 'Lista de notas', tabIndex: -1, 'aria-hidden': 'true' });
      quadro.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
      quadro.style.cssText = 'position:fixed;left:-3000px;top:0;width:1200px;height:800px;border:0;visibility:hidden';
      quadro.onload = (e) => { e.target.dataset.abriu = '1'; }; quadro.src = 'nfces.php'; document.body.append(quadro); prepararCedo(quadro, LISTA, prepararLista);
    }
    const q = quadro, porta = () => { try { return q.contentWindow.aeVendas; } catch (e) { return null; } };
    // carregou outra página (login, por exemplo) ou o Bling recusou o quadro: não adianta esperar
    const perdido = () => { try { return q.dataset.abriu === '1' && !LISTA.test(q.contentWindow.location.pathname); } catch (e) { return true; } };
    for (let i = 0; i < 150 && !perdido() && !(porta() && porta().pronto()); i++) await espera(200);
    if (!porta() || !porta().pronto()) { largarQuadro(); throw new Error(NAO_ABRE); }
    try { const r = await porta().pedir(dia.br); nomes = porta().situacoes(); return r; } catch (e) {
      largarQuadro();
      throw new Error(e.message === 'rede' ? 'Sem resposta do Bling. Confira a internet e clique em Tentar de novo.' : NAO_ABRE);
    }
  }
  function largarQuadro() { if (quadro) quadro.remove(); quadro = null; }
  const situacao = (n) => nomes[n.situacao] || PADRAO[n.situacao] || 'Situação ' + n.situacao;
  const imprimivel = (n) => /^(autorizada|emitida danfe)/i.test(situacao(n));

  async function carregar() {
    const minha = ++vez, dia = diaDe(atras);
    escolher(null); notas = []; total = 0;
    ref.dias.forEach((b, i) => b.setAttribute('aria-pressed', String(i === atras)));
    ref.conta.textContent = ''; ref.abertos.hidden = true;
    ref.corpo.replaceChildren(recado('Lendo as vendas de ' + dia.br + '…'));
    try {
      const r = await lista(dia);
      if (minha !== vez) return;
      const doDia = (n) => { const d = String(n.data || '').slice(0, 10); return !/^\d{4}-\d\d-\d\d$/.test(d) || d === dia.iso; };
      notas = r.notas.filter((n) => n && Number(n.id) > 0 && doDia(n)).sort((a, b) => Number(b.id) - Number(a.id));
      total = Math.max(r.total, notas.length);
      pintar();
    } catch (e) {
      if (minha !== vez) return;
      ref.corpo.replaceChildren(recado(e.message, el('button', { type: 'button', className: 'forte', onclick: carregar }, 'Tentar de novo')));
    }
  }
  const recado = (t, ...mais) => el('div', { className: 'recado', role: 'status' }, el('p', {}, t), ...mais);

  function filtradas() {
    const t = simples(ref.busca.value); if (!t) return notas;
    const chave = (t.match(/\d{44}/) || [])[0];       // leitor passado no QR Code do cupom
    if (chave) return notas.filter((n) => String(n.chaveAcesso) === chave);
    if (/^\d+$/.test(t)) return notas.filter((n) => semZeros(n.numero).includes(semZeros(t)) || String(n.nroVenda || '').includes(t) || String(Math.trunc(Number(n.valor))) === t);
    if (/^(r\$\s*)?[\d.]+,\d{2}$/.test(t)) { const v = Number(t.replace(/[^\d,]/g, '').replace(',', '.')); return notas.filter((n) => Math.abs(Number(n.valor) - v) < 0.005); }
    return notas.filter((n) => simples(n.contato).includes(t));
  }
  function pintar() {
    const f = filtradas();
    ref.conta.textContent = notas.length ? (f.length === notas.length ? '' : f.length + ' de ') + notas.length + (notas.length === 1 ? ' venda' : ' vendas') + (total > notas.length ? ' (há mais ' + (total - notas.length) + ' na lista do Bling)' : '') : '';
    pintarAbertos();
    if (!f.length) { ref.corpo.replaceChildren(recado(notas.length ? 'Nenhuma venda com "' + ref.busca.value.trim() + '" neste dia.' : 'Nenhuma venda com nota ' + (atras ? 'ontem.' : 'hoje, por enquanto.'))); return; }
    ref.corpo.replaceChildren(el('table', {},
      el('thead', {}, el('tr', {}, ['Hora', 'Nota', 'Pedido', 'Cliente', 'Valor'].map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, f.map((n) => {
        const ruim = !imprimivel(n), tr = el('tr', { onclick: () => escolher(n) },
          el('td', {}, String(n.data || '').slice(11, 16)),
          el('td', {}, el('button', { type: 'button', className: 'nota', 'aria-label': 'Ver a nota ' + semZeros(n.numero) }, semZeros(n.numero))),
          el('td', {}, String(n.nroVenda || '')),
          el('td', {}, String(n.contato || ''), ruim && el('em', {}, situacao(n))),
          el('td', {}, reais(n.valor)));
        tr.dataset.id = n.id; tr.dataset.ruim = ruim ? '1' : ''; return tr;
      }))));
    marcar();
  }
  // pedidos que o balcão mandou e ainda não viraram nota: o Bling já tem essa lista na página
  function pintarAbertos() {
    let p = [];
    // eslint-disable-next-line no-undef
    try { p = ((typeof store !== 'undefined' ? store : window.store).state.pendingOrders || []).filter((o) => o && o.numeroPedido); } catch (e) { /* a lista só some */ }
    ref.abertos.hidden = !p.length || atras > 0;
    if (p.length) ref.abertos.replaceChildren(el('b', {}, 'Em aberto, ainda sem nota: '), p.map((o) => o.numeroPedido + (o.cliente && o.cliente.nome ? ' (' + o.cliente.nome + ')' : '')).join(', '));
  }
  function marcar() { ref.corpo.querySelectorAll('tbody tr').forEach((tr) => tr.classList.toggle('sim', !!escolhida && tr.dataset.id === String(escolhida.id))); }

  // ---------- nota escolhida ----------
  function dizer(t, tipo) { ref.diz.textContent = t || ''; ref.diz.dataset.tipo = tipo || ''; }
  function escolher(n) {
    if (imprimindo || (n && escolhida && n.id === escolhida.id && ref.papel.querySelector('iframe'))) return;
    escolhida = n; clearTimeout(tNota); marcar(); dizer('');
    ref.imprimir.disabled = true;
    ref.titulo.textContent = n ? 'Nota ' + semZeros(n.numero) : 'Cupom';
    ref.papel.replaceChildren(recado(n ? 'Abrindo o cupom…' : 'Clique em uma venda para ver o cupom.'));
    if (n) tNota = setTimeout(() => abrirNota(n), 150);
  }
  function abrirNota(n) {
    const f = el('iframe', { name: 'ae-vendas-nota', title: 'Cupom da nota ' + semZeros(n.numero) });
    f.src = 'doc.view.danfe.nfce.php?idNota=' + encodeURIComponent(n.id);
    const falhou = () => { if (escolhida !== n) return; clearTimeout(prazo); ref.papel.replaceChildren(recado('O Bling não abriu este cupom.', el('button', { type: 'button', className: 'forte', onclick: () => { escolhida = null; escolher(n); } }, 'Tentar de novo'))); };
    const prazo = setTimeout(falhou, 30000);
    f.onload = () => {
      if (escolhida !== n) return;
      try {
        const w = f.contentWindow, d = w.document;
        if (!d.querySelector('#container') || (d.body.textContent || '').trim().length < 40) { falhou(); return; }
        prepararCupom(w);
        clearTimeout(prazo);
        ref.papel.querySelectorAll('.recado').forEach((r) => r.remove());
        if (imprimivel(n)) ref.imprimir.disabled = false; else dizer('Nota ' + situacao(n).toLowerCase() + ': só para consulta.', 'atencao');
      } catch (e) { falhou(); }
    };
    ref.papel.append(f); prepararCedo(f, CUPOM, prepararCupom);
  }
  async function imprimir() {
    const n = escolhida, f = ref.papel.querySelector('iframe');
    if (imprimindo || !n || !f) return;
    imprimindo = true; ref.imprimir.disabled = true; dizer('Imprimindo a nota ' + semZeros(n.numero) + '…');
    try {
      const w = f.contentWindow;
      await Promise.race([Promise.all([...w.document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; }))), espera(4000)]);
      const t = Date.now();
      // print() volta na hora; o fim é o afterprint. O Chrome não conta se a pessoa cancelou.
      await Promise.race([new Promise((r) => { w.addEventListener('afterprint', r, { once: true }); w.focus(); w.aeImprimir(); }), espera(120000)]);
      dizer(Date.now() - t < 1500 ? 'Enviada para a impressora deste computador.' : 'Confira no papel se a nota saiu.', 'certo');
      await espera(2500);                               // clique repetido não vira segunda via
    } catch (e) { dizer('Não consegui imprimir. Feche esta aba e tente de novo.', 'erro'); }
    imprimindo = false; ref.imprimir.disabled = !escolhida;
  }

  // ---------- abrir e fechar ----------
  function montar() {
    const fonte = el('style', { id: 'ae-vendas-letra' }); fonte.textContent = LETRA; document.head.append(fonte); // @font-face não vale dentro do shadow
    const casa = el('div', { id: 'ae-vendas', className: 'ae-pdv-ui' });   // classe que o núcleo da versão 4 reconhece como nossa
    raiz = casa.attachShadow({ mode: 'open' });
    const css = el('style'); css.textContent = CSS;
    ref.aba = el('button', { type: 'button', className: 'aba', 'aria-expanded': 'false', onmousedown: (e) => e.preventDefault(), onclick: () => (painel.hidden ? abrir() : fechar()) }, 'Vendas do dia');
    ref.dias = ['Hoje', 'Ontem'].map((t, i) => el('button', { type: 'button', onclick: () => { if (imprimindo) return; atras = i; carregar(); } }, t));
    ref.busca = el('input', { type: 'search', placeholder: 'Cliente, nota, pedido ou valor', 'aria-label': 'Procurar venda', autocomplete: 'off', oninput: () => { if (notas.length) pintar(); } });
    ref.conta = el('span', { className: 'conta', role: 'status' });
    ref.corpo = el('div', { className: 'lista', tabIndex: -1 });
    ref.abertos = el('p', { className: 'abertos', hidden: true });
    ref.titulo = el('h3', {}, 'Cupom');
    ref.papel = el('div', { className: 'papel' });
    ref.diz = el('p', { className: 'diz', role: 'status' });
    ref.imprimir = el('button', { type: 'button', className: 'forte', disabled: true, onclick: (e) => { if (e.detail < 2) imprimir(); } }, 'Imprimir de novo');
    painel = el('section', { className: 'painel', hidden: true, role: 'dialog', 'aria-label': 'Vendas do dia' },
      el('header', {}, el('h2', {}, 'Vendas do dia'), el('div', { className: 'dias' }, ref.dias), ref.busca, ref.conta,
        el('button', { type: 'button', onclick: () => { if (!imprimindo) carregar(); } }, 'Atualizar'), el('button', { type: 'button', onclick: fechar }, 'Fechar')),
      el('div', { className: 'esq' }, ref.corpo, ref.abertos),
      el('div', { className: 'dir' }, ref.titulo, ref.papel, ref.diz, ref.imprimir));
    raiz.append(css, ref.aba, el('div', { className: 'fundo', hidden: true, onclick: fechar }), painel);
    casa.addEventListener('keydown', tecla);
    ['keyup', 'keypress'].forEach((t) => casa.addEventListener(t, (e) => e.stopPropagation()));
    document.body.append(casa);
  }
  function tecla(e) {
    e.stopPropagation();                                // atalhos do Bling não disparam por baixo
    if (painel.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); fechar(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const f = filtradas(), i = f.findIndex((n) => escolhida && n.id === escolhida.id), n = f[Math.max(0, Math.min(f.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { escolher(n); const tr = ref.corpo.querySelector('tr.sim'); if (tr) tr.scrollIntoView({ block: 'nearest' }); }
  }
  function abrir() {
    clearTimeout(tApagar); volta = document.activeElement; atras = 0; ref.busca.value = '';
    painel.hidden = false; raiz.querySelector('.fundo').hidden = false; ref.aba.setAttribute('aria-expanded', 'true');
    ref.busca.focus(); carregar();
  }
  function fechar() {
    if (imprimindo) return;
    vez++; painel.hidden = true; raiz.querySelector('.fundo').hidden = true; ref.aba.setAttribute('aria-expanded', 'false'); escolher(null);
    if (volta && volta.isConnected && volta.focus) volta.focus();
    clearTimeout(tApagar); tApagar = setTimeout(largarQuadro, 10 * 60000); // aberta de novo logo, responde na hora; depois, não pesa no caixa
  }
  if (document.readyState === 'complete') montar(); else window.addEventListener('load', montar);
