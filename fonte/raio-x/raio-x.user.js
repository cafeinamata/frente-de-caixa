// ==UserScript==
// @name         Raio-X do Bling (só leitura)
// @namespace    americaeletrica
// @version      1.2.0
// @description  Baixa um arquivo com os nomes dos campos da tela. Não clica, não salva e não copia valores. Faz três buscas iguais às de quem digita, só para ver o formato da resposta.
// @match        https://www.bling.com.br/pdv.php*
// @match        https://www.bling.com.br/orcamentos.php*
// @run-at       document-idle
// @grant        none
// ==/UserScript==
(function () {
  'use strict';
  // Regra: só entra NOME (id, name, tipo, chave) e código curto de configuração. Exceção: o aviso da busca de produto, em busca(). Nunca entra value, texto de célula, conteúdo de campo oculto ou de senha, nem código da página.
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
    if (Array.isArray(v)) { const u = v.find((x) => x !== null && x !== undefined); return u === undefined ? [] : [forma(u, prof - 1, vistos)]; } // listas do Bling podem ter buracos no começo
    if (typeof v !== 'object') return typeof v;
    if (v.nodeType || v === window || vistos.includes(v) || prof <= 0) return 'objeto';
    const r = {};
    Object.keys(v).slice(0, 80).forEach((k) => { r[limpo(k)] = /certificad|senha|password|token/i.test(k) ? 'não lido' : tentar(() => jeito(k, v[k]) || forma(v[k], prof - 1, vistos.concat([v]))); });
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
  // Nomes que aparecem no código de uma função do Bling (campos, seletores, chaves). Nunca o código nem o texto das mensagens.
  function pistas(f) {
    if (typeof f !== 'function') return null;
    const s = Function.prototype.toString.call(f).slice(0, 60000), sem = s.replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, "''");
    const todos = (txt, re, monta) => [...new Set([...txt.matchAll(re)].map(monta).map(limpo))].slice(0, 120);
    return {
      campos: todos(s, /\b(id|name)\s*=\s*\\?["'`]([A-Za-z_][\w[\]-]{0,40})/g, (m) => m[1] + ' ' + m[2]),
      seletores: todos(s, /["'`]([#.][A-Za-z_][\w-]{0,40})/g, (m) => m[1]),
      chaves: todos(sem, /[{,]\s*([A-Za-z_$][\w$]{0,40})\s*:/g, (m) => m[1]),
      propriedades: todos(sem, /\.([A-Za-z_][\w$]{1,40})\b(?!\s*\()/g, (m) => m[1]),
      chama: todos(sem, /\b([A-Za-z_$][\w$]{2,40})\s*\(/g, (m) => m[1]).filter((k) => !/^(if|for|while|switch|catch|function|return)$/.test(k)),
      espera: /^\s*async\b|\bawait\b|new Promise|\$\.(ajax|post|get|Deferred)/.test(s), enderecos: phps(s),
    };
  }
  const DO_CAIXA = 'saveOrder getData getNumber getParsedInstallments getParsedContactData parseOrderLoadedInstallments callbackSavedSuccess insertItem editItem renderItem loadProduct insertProductBarcode calculateTotal calculateFinalPrice updateStoreInstallmentsAfterChange showAddInstallments eventTabs eventTabSelected initPayment startNewOrder loadCustomer'.split(' ');
  const GLOBAIS = 'montarHtmlParcela adicionarLinhaParcela addParcela createParcelas gerarParcelas gerarParcelasManualmente addDetailsParcelas alterarForma alterarFormaPagamento atualizarParcelas salvarParcelas montarSelectFormasPagamento montarJsonFormasPagamento adicionarLinhaItem addDetailItem addDetail addDetails vincularEnventosCamposLinha getParsedItems totalItem totalGeral salvarOrcamento afterSaveProposal incluirOrcamento'.split(' ');
  const BOTOES = ['btn_finalizar_venda', 'btn_nova_venda', 'inserir_produto', 'pag_aNovaLinhaParcela', 'btn_gerar_parcelas', 'botaoSalvar', 'aNovaLinhaItem', 'aNovaLinhaParcela', 'sParcela', 'button-parcelas'];
  function porDentro() {
    const r = {}, $ = window.jQuery, guarda = (k, f) => { const x = tentar(() => pistas(f)); if (x) r[k] = x; };
    if (window.frenteCaixa) DO_CAIXA.forEach((k) => guarda('frenteCaixa.' + k, window.frenteCaixa[k]));
    GLOBAIS.forEach((k) => guarda(k, window[k]));
    if ($ && $._data) BOTOES.forEach((id) => {
      const e = document.getElementById(id), re = new RegExp('#' + id + '(?![\\w-])');
      const l = [...((e && ($._data(e, 'events') || {}).click) || [])].concat([...(($._data(document, 'events') || {}).click || [])].filter((h) => h.selector && re.test(h.selector)));
      l.forEach((h, i) => guarda('clique #' + id + (i ? ' ' + (i + 1) : ''), h.handler));
    });
    if ($) ['busca_produto', 'produto', 'contato', 'nome_vendedor', 'nomeVendedor'].forEach((id) => {
      const e = document.getElementById(id), a = e && tentar(() => $(e).data('ui-autocomplete') || $(e).data('autocomplete')); if (!a || !a.options) return;
      ['source', 'select', 'change', 'response'].forEach((k) => guarda('busca #' + id + ' ' + k, a.options[k]));
    });
    return r;
  }
  // códigos curtos de configuração das formas de pagamento (ativa, oculta), para saber quais mostrar
  function codigosDasFormas() {
    const l = Object.values(window.formasPagamento || {}).filter((f) => f && typeof f === 'object'), r = { quantas: l.length };
    ['situacao', 'oculta', 'padrao', 'tipo'].forEach((k) => { r[k] = [...new Set(l.map((f) => String(f[k])))].filter((x) => x.length <= 2).slice(0, 30); });
    return r;
  }
  const estaCheio = () => ['numeroProposta', 'id_contato', 'idContato', 'id_vendedor', 'idVendedor', 'id_produto'].reduce((r, id) => { const e = document.getElementById(id); if (e) r[id] = e.value ? 'preenchido' : 'vazio'; return r; }, {});

  // mesma busca que o Bling faz quando alguém digita; guarda só os nomes e os tipos do primeiro resultado
  function busca(id, termo) {
    const $ = window.jQuery, e = document.getElementById(id), a = $ && e && ($(e).data('ui-autocomplete') || $(e).data('autocomplete'));
    if (!a || typeof a.source !== 'function') return Promise.resolve('sem busca');
    return new Promise((ok) => {
      setTimeout(() => ok('não respondeu'), 6000);
      try { a.source({ term: termo }, (l) => ok({ resultados: Array.isArray(l) ? Math.min(l.length, 50) : typeof l, formato: tentar(() => forma(l, 4, [])), semResultado: tentar(() => !!l[0].response || /nenhum|n[aã]o (foi )?encontr/i.test(l[0].label)),
        // única exceção à regra: o aviso do Bling na busca de PRODUTO com o nosso termo (sem id, não é cadastro de ninguém)
        ...(/produto/.test(id) && l && l[0] && !l[0].id && l[0].response ? { aviso: limpo(l[0].label) } : {}) })); } catch (x) { ok('erro ao buscar'); }
    });
  }
  async function buscas() {
    const r = {};
    for (const [id, termo] of [['nome_vendedor', 'a'], ['nomeVendedor', 'a'], ['contato', 'consumidor'], ['busca_produto', 'cabo'], ['produto', 'cabo'], ['busca_produto', 'lampada'], ['produto', 'lampada']]) if (document.getElementById(id) && (!r[id] || r[id].semResultado)) r[id] = await busca(id, termo);
    return r;
  }
  function globais() {
    const f = document.createElement('iframe'); f.style.display = 'none'; document.body.append(f);
    const base = new Set(Object.getOwnPropertyNames(f.contentWindow)); f.remove();
    return Object.getOwnPropertyNames(window).filter((k) => !base.has(k) && !/^\d+$/.test(k)).slice(0, 600).map((k) => limpo(k) + ': ' + tentar(() => typeof window[k]));
  }
  // ---- lista guiada: o arquivo só serve com a tela no ponto certo ----
  const ORC = /orcamentos/.test(location.pathname), MARCA = 'ae-beta-guia', ESPERA = 60000; // depois de um minuto sem avanço, deixa baixar incompleto
  const $id = (x) => document.getElementById(x), vis = (e) => !!e && e.getClientRects().length > 0, visiveis = (sel) => [...document.querySelectorAll(sel)].filter(vis);
  const estado = () => tentar(() => loja().state) || {};
  const semVendedor = () => { const e = $id('id_vendedor'), n = $id('nome_vendedor'); return !(e && e.value && e.value !== '0') && !(n && n.value.trim()); };
  const PASSOS = ORC ? [
    { t: 'Abra uma proposta nova', ok: () => vis($id('botaoSalvar')) },
    { t: 'Coloque dois produtos', ok: () => visiveis('input[name^="produto"]').filter((e) => !/id$/i.test(e.name) && e.value.trim()).length >= 2, alvo: () => visiveis('input[name^="produto"]').find((e) => !e.value.trim()) || $id('aNovaLinhaItem') },
    { t: 'Se der, marque "Parcela" na condição de pagamento', opcional: true, ok: () => visiveis('input[id^="nroDias"]').length >= 1, alvo: () => $id('sParcela') },
  ] : [
    { t: 'Vendedor em branco', opcional: true, aviso: 'Tire o vendedor: com ele, o Bling pode salvar esta venda e mandar para o caixa.', ok: semVendedor },
    { t: 'Coloque dois produtos na venda', ok: () => (estado().items || []).length >= 2, alvo: () => $id('busca_produto') },
    { t: 'Abra a aba Pagamento', ok: () => vis($id('total_venda')), alvo: () => [...document.querySelectorAll('.abas-navegacao a')].find((e) => /pagamento/i.test(e.textContent)) },
    { t: 'Deixe duas parcelas na tela', ok: () => visiveis('input[id^="nroDias"]').length >= 2, alvo: () => $id('pag_aNovaLinhaParcela') },
  ];
  const feito = (p) => tentar(() => p.ok()) === true;
  const etapas = {}, ouvidas = { buscas: {}, parametros: {}, produtoEscolhido: null };
  const cheios = (sel) => Object.fromEntries([...document.querySelectorAll(sel)].filter((e) => e.id && e.type !== 'password' && String(e.value || '').trim() !== '').map((e) => [limpo(e.id), jeito(e.id, e.value) || 'preenchido']));
  function fotografar(nome) { etapas[nome] = { campos: tentar(() => campos().filter((c) => c.visivel)), estado: ORC ? null : tentar(() => forma(estado(), 6, [])) }; }
  // escuta a busca de verdade: só o formato da resposta, o do item escolhido e os NOMES dos parâmetros
  function escutar(ligar) {
    const $ = window.jQuery; if (!$ || !$.fn) return;
    $(document).off('.aeguia'); if (!ligar) return;
    $(document).on('autocompleteresponse.aeguia', (e, ui) => { const k = limpo(e.target.id); (ouvidas.buscas[k] = ouvidas.buscas[k] || {}).resposta = tentar(() => forma(ui.content, 4, [])); })
      .on('autocompleteselect.aeguia', (e, ui) => {
        const k = limpo(e.target.id); (ouvidas.buscas[k] = ouvidas.buscas[k] || {}).escolhido = tentar(() => forma(ui.item, 4, []));
        if (k === 'busca_produto') setTimeout(() => { ouvidas.produtoEscolhido = tentar(() => cheios('#aba_produto input, #aba_produto select')); }, 900);
      })
      .on('ajaxSend.aeguia', (e, x, o) => {
        tentar(() => { const u = new URL(o.url, location.href); if (!/\.lookup\.php$/.test(u.pathname)) return;
          const nomes = [...u.searchParams.keys(), ...(typeof o.data === 'string' ? new URLSearchParams(o.data).keys() : Object.keys(o.data || {}))];
          ouvidas.parametros[limpo(u.pathname)] = [...new Set(nomes.map(limpo))]; });
      });
  }
  function opcoesBatem() {
    const ids = new Set(Object.values(window.formasPagamento || {}).filter(Boolean).map((f) => String(f.id)));
    return [...document.querySelectorAll('select')].filter((x) => [...x.options].some((o) => /dinheiro/i.test(o.text))).map((x) => {
      const v = [...x.options].map((o) => o.value).filter((y) => y && y !== '0'); return { id: limpo(x.id), name: limpo(x.name), opcoes: v.length, batem: v.filter((y) => ids.has(y)).length };
    });
  }

  function baixar() { // abre a lista; quem baixa é gravar()
    if ($id('ae-guia')) return;
    const novo = (t, txt, css) => { const e = document.createElement(t); if (txt) e.textContent = txt; if (css) e.style.cssText = css; return e; };
    const g = novo('div', '', 'position:fixed;width:270px;max-width:calc(100vw - 24px);box-sizing:border-box;z-index:99999;padding:10px 12px;border-radius:8px;background:#fff;color:#222;border:2px solid #1A5FB4;box-shadow:0 4px 18px rgba(0,0,0,.25);font:400 13px/1.35 system-ui');
    g.id = 'ae-guia'; g.setAttribute('role', 'region'); g.setAttribute('aria-label', 'Passos do raio-X');
    const foco = novo('div', '', 'position:fixed;z-index:99998;pointer-events:none;border:3px solid #E8A400;border-radius:6px'); foco.id = 'ae-guia-foco'; foco.hidden = true;
    const lista = novo('ol', '', 'list-style:none;margin:6px 0;padding:0');
    const linhas = PASSOS.map((p) => { const li = novo('li', '', 'display:flex;gap:6px;margin:3px 0'), m = novo('b', '', 'flex:none;width:14px'), x = novo('span', p.t); li.append(m, x); lista.append(li); return { li, m, x }; });
    const botao = (t, css, f) => { const b = novo('button', t, 'font:600 13px system-ui;cursor:pointer;border-radius:6px;padding:7px 10px;' + css); b.type = 'button'; b.addEventListener('click', f); return b; };
    const discreto = 'border:0;background:none;color:#1A5FB4;text-decoration:underline;padding:5px 0;margin-right:12px;font-weight:400;';
    const abrirNova = botao('Abrir proposta nova', 'border:1px solid #1A5FB4;background:#fff;color:#1A5FB4;width:100%;margin-bottom:6px;', () => {
      try { localStorage.setItem(MARCA, String(Date.now() + 120000)); } catch (e) { /* o guia só não reabre sozinho */ }
      location.hash = '#add'; location.reload();
    });
    const pronto = botao('Baixar raio-X', 'border:0;background:#1A5FB4;color:#fff;width:100%;', () => fim([]));
    const assim = botao('Baixar incompleto', discreto, () => fim(falta())), recado = novo('p', '', 'margin:4px 0 0'); recado.setAttribute('role', 'status');
    const CANTOS = [{ left: '12px', bottom: '84px' }, { right: '12px', bottom: '84px' }, { right: '12px', top: '64px' }, { left: '12px', top: '64px' }]; let canto = 0, fixo = false;
    const por = (i) => { canto = i % 4; Object.assign(g.style, { left: 'auto', right: 'auto', top: 'auto', bottom: 'auto' }, CANTOS[canto]); };
    const lugar = botao('Mudar de lugar', discreto, () => { fixo = true; por(canto + 1); });
    const corpo = novo('div'), titulo = novo('b', 'Raio-X: os passos marcam sozinhos');
    const recolher = botao('Recolher', discreto, () => { corpo.hidden = !corpo.hidden; recolher.textContent = corpo.hidden ? 'Mostrar passos' : 'Recolher'; });
    const sair = botao('Fechar', discreto, fechar);
    corpo.append(novo('p', ORC ? 'Proposta nova. Não salve.' : 'Venda nova, sem cliente. Não envie nem finalize.', 'margin:2px 0 0'), lista, abrirNova, pronto, assim);
    g.append(titulo, corpo, recolher, lugar, sair, recado);
    const falta = () => PASSOS.filter((p) => !p.opcional && !feito(p)).map((p) => p.t);
    let antes = '', mudou = Date.now(), vez = 0;
    const cruza = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    function olhar() {
      const f = PASSOS.map(feito), agora = f.join();
      if (agora !== antes) { f.forEach((x, i) => { if (x && !etapas[PASSOS[i].t]) fotografar(PASSOS[i].t); }); antes = agora; mudou = Date.now(); }
      f.forEach((x, i) => { const p = PASSOS[i], l = linhas[i]; l.m.textContent = x ? '✓' : p.aviso ? '!' : '○'; l.m.style.color = x ? '#1b7f3b' : p.aviso ? '#b3261e' : '#666'; const t = !x && p.aviso ? p.aviso : p.t; if (l.x.textContent !== t) l.x.textContent = t; l.li.setAttribute('aria-label', t + (x ? ': feito' : ': falta')); });
      const n = falta().length; pronto.disabled = n > 0; pronto.style.opacity = n ? '.45' : '1'; pronto.style.cursor = n ? 'not-allowed' : 'pointer';
      assim.hidden = !n || Date.now() - mudou < ESPERA; abrirNova.hidden = !ORC || f[0];
      const i = f.findIndex((x, k) => !x && !PASSOS[k].opcional), e = i >= 0 && PASSOS[i].alvo && tentar(PASSOS[i].alvo), c = vis(e) && e.getBoundingClientRect();
      foco.hidden = !c; if (!c) return;
      Object.assign(foco.style, { left: c.left - 5 + 'px', top: c.top - 5 + 'px', width: c.width + 4 + 'px', height: c.height + 4 + 'px' });
      for (let k = 0; !fixo && k < 4 && cruza(g.getBoundingClientRect(), c); k++) por(canto + 1); // sai de cima do campo do passo
    }
    function fechar() { clearInterval(vez); escutar(false); g.remove(); foco.remove(); }
    async function fim(faltou) {
      recado.textContent = 'Lendo a tela, espere alguns segundos.';
      try { await gravar(faltou); recado.textContent = 'Arquivo baixado. Mande na conversa. ' + (ORC ? 'Saia sem salvar.' : 'Depois exclua esta venda de teste.'); } catch (e) { recado.textContent = 'Não consegui ler a tela. Tire um print e mande na conversa.'; }
    }
    document.body.append(foco, g); por(0); escutar(true); olhar(); vez = setInterval(olhar, 700);
  }
  let ocupado = false;
  async function gravar(falta) {
    if (ocupado) return;
    ocupado = true;
    try {
    const r = {
      pagina: location.pathname + (/^#[a-z]+$/i.test(location.hash) ? location.hash : ''), versao: '1.2.0', completo: !falta.length, faltou: falta,
      campos: tentar(campos),
      delegados: tentar(delegados),
      posicoes: tentar(posicoes),
      estado: tentar(() => forma(loja().state, 6, [])),
      frenteCaixa: window.frenteCaixa ? tentar(() => funcoes(window.frenteCaixa)) : 'não existe',
      globais: tentar(globais),
      formasPagamento: tentar(() => forma(window.formasPagamento, 4, [])),
      codigosDasFormas: tentar(codigosDasFormas), opcoesDaForma: tentar(opcoesBatem), etapas, ouvidas, porDentro: tentar(porDentro), preenchidos: tentar(estaCheio),
      editores: tentar(() => (window.tinymce ? [...window.tinymce.editors].map((e) => limpo(e.id)) : [])),
      buscas: await buscas().catch(() => 'erro ao ler'),
      enderecos: tentar(() => [...new Set(performance.getEntriesByType('resource').filter((x) => /xmlhttprequest|fetch/.test(x.initiatorType)).map((x) => limpo(new URL(x.name).pathname)))]),
    };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' }));
    a.download = 'raio-x-' + (location.pathname.includes('orcamentos') ? 'orcamento' : 'caixa') + (falta.length ? '-incompleto' : '') + '.json';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } finally { ocupado = false; }
  }
  // volta com o guia aberto depois de "Abrir proposta nova"
  try { const m = Number(localStorage.getItem(MARCA)); if (ORC && m) { localStorage.removeItem(MARCA); if (m > Date.now()) setTimeout(baixar, 1500); } } catch (e) { /* sem storage */ }
  const b = document.createElement('button');
  b.id = 'ae-raio-x'; b.type = 'button'; b.textContent = 'Baixar raio-X';
  b.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:99999;padding:14px 20px;border:0;border-radius:9px;background:#1A5FB4;color:#fff;font:700 16px system-ui;cursor:pointer';
  b.addEventListener('click', baixar);
  document.body.append(b);
})();
