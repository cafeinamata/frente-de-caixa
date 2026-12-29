// Ponte da tela 3 com o Frente de Caixa do Bling. Nomes em ../bling-por-dentro.md. O que está marcado NÃO CONFERIDO espera o segundo raio-X.
(function () {
  'use strict';
  const LISTA = 'ae-pdv-formas';
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  // eslint-disable-next-line no-undef
  const st = () => { try { return typeof store !== 'undefined' ? store : window.store; } catch (e) { return undefined; } };
  const nossa = (e) => e.closest('.ae-pdv-ui, .ui-dialog');
  const erro = (msg, incerto) => Object.assign(new Error(msg), { incerto: !!incerto });
  const TELA_NORMAL = ' Clique em "Tela normal do Bling" e faça esta venda por lá.';

  // #pag_grparcelas e #total_venda foram vistos no raio-X de 28/12/2026.
  // NÃO CONFERIDO: que a forma seja um <select> com a opção Dinheiro (o raio-X foi tirado sem produto, e a linha não existia)
  const linhas = () => [...(document.getElementById('pag_grparcelas') || document).querySelectorAll('select')].filter((s) => !nossa(s) && [...s.options].some((o) => /dinheiro/i.test(o.text)));
  function totalNaTela() {
    const c = document.getElementById('total_venda');
    return c ? AE.centavos(c.value === undefined ? c.textContent : c.value) : NaN;
  }
  // só elementos visíveis do título: textContent do body inteiro inclui código da página e a lista lateral
  function numeroNaTela() {
    const t = [...document.querySelectorAll('h1,h2,h3,h4,div,span,p,strong')].find((e) => !e.children.length && !nossa(e) && e.getClientRects().length && /^\s*Venda\s*-\s*Pedido\s*\d+\s*$/.test(e.textContent));
    return t ? t.textContent.match(/\d+/)[0] : '';
  }
  const naLista = (numero) => !!numero && ((st() && st().state && st().state.pendingOrders) || []).some((p) => String(p.numeroPedido) === numero);

  const itensNoBling = () => { const s = st(); return s && s.state && Array.isArray(s.state.items) ? s.state.items.length : null; };
  const pendentes = () => ((st() && st().state && st().state.pendingOrders) || []).map((p) => String(p.numeroPedido));
  const atualizarLista = () => { try { if (!window.frenteCaixa.getGlobalVar('isSavingOrder')) window.frenteCaixa.loadOpenOrders(); } catch (e) { /* tenta na próxima volta */ } };

  // De quem é a venda aberta no Bling. O número fica no diário (AE.envios), que sobrevive ao F5; aqui, só o que vale nesta página.
  let daqui = ''; // id da nossa venda que está sendo escrita, ou que parou no meio, na tela do Bling
  let vigia = 0;
  function verNumero(id) {
    const n = numeroNaTela(), r = AE.envios.ler(id);
    if (n && r && !r.numero && vigia && !(r.antes || []).includes(n)) AE.envios.anotar(id, { numero: n });
    return n;
  }
  // o Bling dá número sozinho no meio do lançamento; durante o envio ninguém abre outro pedido, então o número é o nosso
  const parar = () => { clearInterval(vigia); vigia = 0; }; // parado, número nenhum entra no diário
  function vigiar(id) { daqui = id; parar(); vigia = setInterval(() => verNumero(id), 250); }

  // Pedidos feitos pelo Bling à internet entre o começo e o fim do saveOrder. O salvamento precisa de pelo menos um que deu certo.
  // NÃO CONFERIDO: o endereço do salvamento. Quando o primeiro teste real mostrar (registro "rede ao salvar"), aceitar só ele.
  function ouvirRede() {
    const vistos = [], comeco = performance.now(), casa = (h) => h === location.hostname || /(^|\.)bling\.com\.br$/.test(h);
    let o = null, termino = Infinity;
    const serve = (e) => {
      const u = new URL(e.name), deuCerto = e.responseStatus >= 200 && e.responseStatus < 400; // 0 é queda de internet
      return deuCerto && casa(u.hostname) && e.startTime >= comeco && e.responseEnd <= termino + 50 && !/lookup|locales|notifica|\.(json|js|css|png|svg)$/i.test(u.pathname);
    };
    try { o = new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (/^(xmlhttprequest|fetch|beacon)$/.test(e.initiatorType) && serve(e)) vistos.push(new URL(e.name).pathname.replace(/\d{3,}/g, '#')); })); o.observe({ type: 'resource' }); } catch (e) { return null; }
    return { vistos, terminou() { termino = performance.now(); }, fim: () => o.disconnect() };
  }

  AE.ponte({
    // A venda do Bling por baixo da nossa tela tem que estar vazia, ou ser a nossa tentativa anterior. Não exclui nem limpa nada.
    async prepararVenda(venda) {
      parar();
      const itens = itensNoBling(), numero = numeroNaTela(), reg = AE.envios.ler(venda.id);
      if (itens === null) throw erro('O Frente de Caixa do Bling não carregou. Aperte F5.');
      const comecar = () => { AE.envios.anotar(venda.id, { estado: 'escrevendo', numero: '', antes: pendentes(), liberado: false }); vigiar(venda.id); };
      if (numero) {
        if (reg && reg.numero === numero) { vigiar(venda.id); return; }
        const resto = AE.envios.doNumero(numero);
        if (resto && resto.estado !== 'enviado') throw erro('O pedido ' + numero + ' ainda está aberto no Bling. Ele é de um envio anterior que falhou. Clique em "Tela normal do Bling" e exclua ou termine esse pedido antes.');
        // o Bling pode ter numerado a nossa venda só depois da falha; não dá para provar, então não continua
        if (reg && reg.entrou && !reg.numero && !(reg.antes || []).includes(numero)) throw erro('O pedido ' + numero + ' está aberto no Bling. Ele pode ser o envio desta venda que parou no meio. Clique em "Tela normal do Bling", confira, e exclua se estiver incompleto. Depois envie de novo.');
        throw erro('Já existe uma venda aberta no Bling (pedido ' + numero + '). Clique em "Tela normal do Bling" e termine essa venda antes.');
      }
      if (itens) {
        if (daqui === venda.id) { vigiar(venda.id); return; }
        throw erro('Já existe uma venda aberta no Bling. Clique em "Tela normal do Bling" e termine essa venda antes.');
      }
      if (!reg) { comecar(); return; }
      // Tela do Bling vazia, mas esta venda já começou a ser enviada.
      if (daqui === venda.id && reg.estado === 'escrevendo' && !reg.numero) { vigiar(venda.id); return; } // parou antes de qualquer coisa entrar
      if (reg.liberado) { comecar(); return; }
      atualizarLista(); await esperar(1500);
      for (let i = 0; i < 12 && !pendentes().length; i++) await esperar(500); // depois do F5 a lista demora a chegar
      if (reg.numero && naLista(reg.numero)) throw erro('Esta venda já está no Bling: pedido ' + reg.numero + '. Confira esse pedido na lista do Bling. Se estiver certo, clique em "Limpar venda" aqui. Se estiver incompleto, exclua o pedido e clique em enviar de novo.');
      const lista = pendentes(), novos = lista.filter((n) => !(reg.antes || []).includes(n)).slice(0, 4);
      const msg = (reg.numero ? 'Esta venda já tinha virado o pedido ' + reg.numero + ', que não aparece na lista agora. O caixa pode ter fechado esse pedido. Pergunte a ele.' : 'Um envio desta venda parou no meio' + (novos.length ? ', e apareceram pedidos novos: ' + novos.join(', ') + '. Veja se um deles é desta venda.' : '. Veja se o pedido apareceu na lista do Bling.'))
        + (lista.length ? '' : ' A lista do Bling está vazia, e pode ainda estar carregando.') + ' Se já foi, clique em "Limpar venda".';
      throw Object.assign(erro(msg), { liberar: true }); // só um botão próprio libera: clicar de novo em enviar pergunta de novo
    },
    async encerrarEnvio(venda) { if (vigia) { verNumero(venda.id); AE.envios.anotar(venda.id, { entrou: itensNoBling() || 0 }); } parar(); },
    async formasPagamento() {
      const s = linhas()[0];
      if (s) {
        const lista = [...s.options].map((o) => ({ id: o.value, nome: o.text.trim() })).filter((o) => o.nome && o.id !== '' && o.id !== '0' && !/^selecion/i.test(o.nome));
        try { localStorage.setItem(LISTA, JSON.stringify(lista)); } catch (e) { /* sem storage */ }
        return lista;
      }
      // Antes de lançar os produtos a linha não existe: usa a lista global do Bling. As chaves id, descricao e oculta foram vistas em 28/12/2026.
      // NÃO CONFERIDO: os códigos de "oculta" e "situacao". Uma forma inativa que apareça aqui é barrada em lancarPagamento, que confere no campo do Bling.
      const doBling = Object.values(window.formasPagamento || {}).filter((f) => f && f.id && f.descricao && !/^(1|s|true)$/i.test(String(f.oculta))).map((f) => ({ id: String(f.id), nome: String(f.descricao).trim() }));
      if (doBling.length) return doBling;
      // último recurso: a última lista vista neste computador
      let g = null; try { g = JSON.parse(localStorage.getItem(LISTA)); } catch (e) { /* nada guardado */ }
      if (g && g.length) return g;
      throw erro('Não consegui ler as formas de pagamento do Bling.' + TELA_NORMAL);
    },
    async lancarPagamento(venda) {
      const l = venda.pagamento.parcelas;
      // NÃO CONFERIDO: como criar a segunda linha e onde ficam valor, dias e observação
      if (l.length > 1) throw erro('O pagamento dividido ainda não está ligado ao Bling.' + TELA_NORMAL);
      if (l[0].dias) throw erro('O pagamento a prazo ainda não está ligado ao Bling.' + TELA_NORMAL);
      if (l[0].vezes > 1) throw erro('O crédito parcelado ainda não está ligado ao Bling.' + TELA_NORMAL);
      const s = linhas();
      if (s.length !== 1) throw erro('Não achei a linha de pagamento no Bling.' + TELA_NORMAL);
      const id = String(l[0].forma.id);
      if (![...s[0].options].some((o) => o.value === id)) throw erro('A forma "' + l[0].forma.nome + '" não existe mais no Bling. Volte e escolha outra.');
      if (s[0].value !== id) { s[0].value = id; ['input', 'change'].forEach((t) => s[0].dispatchEvent(new Event(t, { bubbles: true }))); }
      await esperar(500); // o Bling pode redesenhar a linha: relê o que ficou de verdade
      const d = linhas();
      if (d.length !== 1 || d[0].value !== id) throw erro('O Bling não aceitou a forma "' + l[0].forma.nome + '".');
      const total = AE.totais(venda).total, visto = totalNaTela();
      if (visto !== total) throw erro(Number.isNaN(visto) ? 'Não consegui conferir o total no Bling.' : 'O total no Bling é ' + AE.reais(visto) + ', mas aqui é ' + AE.reais(total) + '.');
    },
    async conferirPagamento(venda) {
      const d = linhas(), p = venda.pagamento.parcelas[0];
      if (d.length !== 1 || d[0].value !== String(p.forma.id)) throw erro('A forma de pagamento mudou no Bling durante o envio.');
      if (totalNaTela() !== AE.totais(venda).total) throw erro('O total mudou no Bling durante o envio.');
    },
    async salvarPedido(venda) {
      const f = window.frenteCaixa, b = AE.bling;
      if (!f || !f.saveOrder || !st()) throw erro('O Frente de Caixa do Bling não carregou. Aperte F5.');
      // última conferência, já com tudo lançado
      if (b.conferirInicio) { try { await b.conferirInicio(venda); } catch (e) { await b.lancarInicio(venda); await b.conferirInicio(venda); } }
      if (b.conferirItens) await b.conferirItens(venda);
      await b.conferirPagamento(venda);

      let numero = verNumero(venda.id); // lido antes de salvar: o Bling pode limpar a tela em seguida
      AE.envios.anotar(venda.id, { estado: 'salvando' });
      const rede = ouvirRede();
      try {
        const d = f.saveOrder(); // sem argumento: com ele, o Bling finaliza
        if (d && typeof d.then === 'function') {
          const fim = await Promise.race([new Promise((ok) => d.then(() => ok('salvo'), () => ok('recusado'))), esperar(8000).then(() => 'demorou')]);
          if (rede) rede.terminou();
          if (fim === 'recusado') { AE.envios.anotar(venda.id, { estado: 'escrevendo' }); throw erro('O Bling recusou o pedido. Leia a mensagem dele na tela normal.'); }
          if (fim === 'demorou') throw erro('O Bling não respondeu.', true);
        } else {
          await esperar(500);
          for (let i = 0; i < 38 && f.getGlobalVar('isSavingOrder'); i++) await esperar(200);
        }
        // O pedido estar na lista não prova nada: o Bling já o colocou lá sozinho, com a forma padrão.
        for (let i = 0; rede && !rede.vistos.length && i < 15; i++) await esperar(100);
        if (rede && AE.anotar) AE.anotar('rede ao salvar: ' + ([...new Set(rede.vistos)].slice(0, 6).join(' ') || 'nada'), 0);
        if (rede && !rede.vistos.length) throw erro('O Bling não mandou o pedido.', true);
      } finally { if (rede) rede.fim(); }
      for (let i = 0; i < 8; i++) {
        numero = numero || verNumero(venda.id);
        if (naLista(numero)) break;
        atualizarLista(); await esperar(1000);
      }
      if (!naLista(numero)) throw erro('O Bling não confirmou o pedido.', true);
      AE.envios.anotar(venda.id, { estado: 'enviado', numero });
      daqui = ''; parar();
      const nova = document.getElementById('btn_nova_venda'); if (nova && (numeroNaTela() || itensNoBling())) nova.click();
      return { numero };
    },
  });
})();
