// ---------- versão piloto: grava no Bling, só para o teste combinado com o gerente ----------
// Põe um registro de cada passo (para achar o que falhou sem ver a tela) e segura o "Finalizar venda", para nenhum teste virar nota.
(function () {
  'use strict';
  const { el } = AE, CHAVE = 'ae-pdv4-registro';
  // eslint-disable-next-line no-undef
  const st = () => { try { return (typeof store !== 'undefined' ? store : window.store).state; } catch (e) { return null; } };
  const lerReg = () => { try { return JSON.parse(localStorage.getItem(CHAVE)) || []; } catch (e) { return []; } };
  function anotar(passo, ms, erro) {
    const s = st(), linha = { em: new Date().toISOString(), passo, ms, ok: !erro };
    if (erro) linha.erro = String((erro && erro.message) || erro).slice(0, 300);
    if (s) linha.bling = { itens: Array.isArray(s.items) ? s.items.length : null, temNumero: !!(s.orderData && s.orderData.numeroPedido), pedidosAbertos: Array.isArray(s.pendingOrders) ? s.pendingOrders.length : null };
    try { localStorage.setItem(CHAVE, JSON.stringify([...lerReg(), linha].slice(-300))); } catch (e) { /* sem espaço: o registro não pode parar a venda */ }
  }
  AE.anotar = anotar;
  // resultados não entram no registro: só o nome do passo, o tempo e a mensagem de erro
  const vigiar = (onde, nome, rotulo) => {
    const f = onde[nome]; if (typeof f !== 'function') return;
    onde[nome] = async function (...a) { const t = Date.now(); try { const r = await f.apply(this, a); anotar(rotulo || nome, Date.now() - t, r && r.ok === false ? r.msg : null); return r; } catch (e) { anotar(rotulo || nome, Date.now() - t, e); throw e; } };
  };
  Object.keys(AE.bling).forEach((n) => vigiar(AE.bling, n));
  vigiar(AE.telas.pagamento, 'concluir', 'ENVIAR PEDIDO'); vigiar(AE.telas.proposta, 'concluir', 'ABRIR ORÇAMENTO');
  vigiar(AE.orcamentoBling, 'iniciar', 'página de propostas'); vigiar(AE.orcamentoBling, 'preencher', 'preencher proposta');
  AE.orcamentoCfg.ligado = true;

  function baixar() {
    const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ versao: AE.versao, janela: [innerWidth, innerHeight], passos: lerReg() }, null, 1)], { type: 'application/json' })), download: 'registro-do-teste.json' });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  AE.faixaPiloto = () => el('div', { id: 'ae-piloto', role: 'note' },
    el('span', {}, 'TESTE QUE GRAVA NO BLING. Avise o caixa para não finalizar, e exclua o pedido no fim.'),
    el('button', { type: 'button', id: 'ae-piloto-registro', title: 'Baixa a lista de passos e erros do teste', onclick: baixar }, 'Baixar registro'));

  // Trava do "Finalizar venda". O Bling também finaliza por atalho de teclado, que não passa por um clique de verdade.
  // Por isso são três travas: o clique, o botão desligado (o jQuery não entrega clique a botão desligado) e as funções que abrem o fechamento ou emitem nota.
  // Elas nunca são chamadas aqui: só trocadas por um aviso enquanto o teste está ligado.
  const ligado = () => { try { return localStorage.getItem('ae-pdv4-desligado') !== '1'; } catch (x) { return true; } };
  const RECADO = 'Versão de teste: "Finalizar venda" está travado para não emitir nota. Para vender, clique em "Tela normal".';
  let avisou = 0;
  function segurar(onde) {
    anotar('segurado: ' + onde, 0);
    if (Date.now() - avisou < 1500) return;
    window.alert(RECADO); avisou = Date.now();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#btn_finalizar_venda');
    if (!b || !ligado()) return;
    e.preventDefault(); e.stopImmediatePropagation(); segurar('clique em finalizar');
  }, true);
  const FECHAM = ['showSaleResume', 'openSaleResumeDialog', 'createInvoice', 'gerarNfce', 'emitirNfe', 'gerarNfe', 'sendSat'];
  function travar() {
    const f = window.frenteCaixa;
    if (f) FECHAM.concat('saveOrder').forEach((n) => {
      const o = f[n]; if (typeof o !== 'function' || o.aeTrava) return;
      const nova = function (...a) {
        if (!ligado() || (n === 'saveOrder' && !a[0])) return o.apply(this, a);
        if (n === 'saveOrder') anotar('saveOrder com argumento: ' + (/^(string|number|boolean)$/.test(typeof a[0]) ? String(a[0]).slice(0, 20) : typeof a[0]), 0);
        segurar(n); return window.jQuery ? window.jQuery.Deferred() : new Promise(() => {}); // nunca termina: quem esperava o fechamento não segue adiante
      };
      nova.aeTrava = true; try { f[n] = nova; } catch (e) { /* ficam as outras travas */ }
    });
    const b = document.getElementById('btn_finalizar_venda'); if (!b) return;
    if (ligado()) { if (!b.disabled) { b.disabled = true; b.dataset.aeTrava = '1'; b.title = RECADO; } } else if (b.dataset.aeTrava) { b.disabled = false; b.title = ''; delete b.dataset.aeTrava; }
  }
  travar(); setInterval(travar, 300);
})();
