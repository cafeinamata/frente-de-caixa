// ==UserScript==
// @name         BETA Frente de Caixa América (só teste, não grava)
// @namespace    americaeletrica-beta
// @version      4.0.0-beta.32
// @description  Telas novas do balcão. Valem de verdade: o pedido vai em aberto para o caixa e a proposta é salva no Bling. Só gera NFC-e quando a pessoa clica em Gerar NFC-e. Funciona ao lado do script 3.0.3.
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
  const GUARDA = 'ae-beta-venda-real'; // nome novo: rascunho do beta 6 tinha produto de exemplo

  const novaVenda = () => ({
    tipo: 'venda',          // 'venda' | 'orcamento'
    vendedor: null,         // { id, nome }
    // já começa em Consumidor; quem quer se identificar troca na tela 1. { tipo: 'consumidor' | 'cadastrado', id, nome, documento, telefone }
    cliente: { tipo: 'consumidor', id: null, nome: 'Consumidor Final', documento: '', telefone: '' },
    itens: [],              // { idProduto, codigo, nome, unidade, preco (centavos), qtd, estoque (número ou null) }
    desconto: { tipo: 'valor', valor: 0 }, // 'pct': valor em % (5 = 5%) | 'valor': centavos
    liberacao: null,        // { retrato, pct, em }: senha do gerente para passar do limite de desconto; só a tela 2 mexe
    pagamento: null,        // { parcelas: [{ forma: { id, nome }, valor (centavos), dias }], recebidoDinheiro (centavos) }
    proposta: null,         // { validadeDias, observacao, pagamentoTexto }
    daProposta: null,       // { id, numero, fora: [nomes], extra (centavos) }: venda gerada no histórico de propostas. Os itens dela têm precoProposta, precoHoje e usaHoje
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

  // ---------- vendas em espera: só neste computador e só até o fim do dia ----------
  const ESPERA = 'ae-beta-espera', MAX_ESPERA = 5;
  const diaDeHoje = () => new Date().toDateString();
  function lerEspera() {
    try { const l = JSON.parse(localStorage.getItem(ESPERA)); return Array.isArray(l) ? l.filter((e) => e && e.dia === diaDeHoje() && e.venda && Array.isArray(e.venda.itens) && e.venda.itens.length) : []; } catch (e) { return []; }
  }
  function gravarEspera(l) { try { if (l.length) localStorage.setItem(ESPERA, JSON.stringify(l)); else localStorage.removeItem(ESPERA); return true; } catch (e) { return false; } }

  // ---------- aplicativo ----------
  function iniciar(onde, opcoes = {}) {
    let venda = novaVenda(), atual = null, ocupado = false, assinatura = '', travas = {}, limpando = 0, pediuLimpar = 0;
    const corpo = el('main', { class: 'ae-corpo' }), aviso = el('p', { class: 'ae-aviso', role: 'alert' });
    // estas peças ficam na tela o tempo todo; pintar() só troca o texto, para o foco e as animações não se perderem
    const fases = [0, 1, 2].map((i) => { const nome = el('span'); const b = el('button', { type: 'button', onclick: () => irAte(passos()[i]) }, nome); return { nome, b, li: el('li', {}, b) }; });
    const titulo = el('strong'), quem = el('span'), soma = el('strong'), conta = el('span'), rotulo = el('span');
    const bDesconto = el('button', { type: 'button', id: 'ae-desconto', onclick: abrirDesconto }), linhaConta = el('div', { class: 'ae-conta' }, bDesconto, conta);
    const bAvancar = el('button', { type: 'button', class: 'ae-ok', id: 'ae-avancar', onclick: avancar }, rotulo, el('kbd', {}, 'F9'));
    const bVoltar = el('button', { type: 'button', id: 'ae-voltar', onclick: voltar }, 'Voltar');
    const bLimpar = el('button', { type: 'button', id: 'ae-limpar', onclick: limpar });
    const bEspera = el('button', { type: 'button', id: 'ae-espera', onclick: () => deixarEmEspera() }, 'Deixar em espera');
    const menu = el('div', { class: 'ae-menu', id: 'ae-menu', hidden: true },
      opcoes.telaNormal && el('button', { type: 'button', onclick: opcoes.telaNormal }, 'Tela normal do Bling'),
      el('button', { type: 'button', onclick: () => { mostrarMenu(false); app.ajuda(); } }, 'Ajuda (F1)'));
    const bMais = el('button', { type: 'button', id: 'ae-mais', 'aria-expanded': 'false', 'aria-controls': 'ae-menu', onclick: () => mostrarMenu(menu.hidden) }, 'Mais opções');
    function mostrarMenu(sim) { menu.hidden = !sim; bMais.setAttribute('aria-expanded', String(sim)); }
    const caixa = el('div', { class: 'ae-app ae-pdv-ui', tabIndex: -1 },
      el('header', { class: 'ae-cab' }, el('ol', { class: 'ae-passos' }, fases.map((f) => f.li))),
      el('div', { class: 'ae-resumo' }, titulo, quem), corpo, aviso, linhaConta,
      el('div', { class: 'ae-total' }, el('span', {}, 'Total'), soma), bAvancar,
      el('footer', { class: 'ae-pe' }, bVoltar, bLimpar, bEspera, el('div', { class: 'ae-mais' }, bMais, menu), opcoes.selo && el('span', { class: 'ae-selo' }, opcoes.selo)));
    onde.append(caixa);
    caixa.addEventListener('click', (e) => { if (!menu.hidden && !menu.parentNode.contains(e.target)) mostrarMenu(false); });
    menu.parentNode.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { mostrarMenu(false); bMais.focus(); } });
    // atalhos do Bling não disparam por baixo da nossa tela
    caixa.addEventListener('keydown', (e) => { if (e.key !== 'F1') e.stopPropagation(); });
    // F9 segue em frente e F2 volta para a busca, de qualquer ponto da tela
    let ultimaLetra = -1e9;
    document.addEventListener('keydown', function atalho(e) {
      if (!caixa.isConnected) { document.removeEventListener('keydown', atalho, true); return; }
      // o leitor de código termina com Enter: em cima de um botão, esse Enter não pode clicar por engano
      const rapido = e.timeStamp - ultimaLetra < 60;
      if (e.key.length === 1) ultimaLetra = e.timeStamp;
      if (e.key === 'Enter' && rapido && e.target.tagName === 'BUTTON' && caixa.contains(e.target)) { e.preventDefault(); e.stopPropagation(); return; }
      if ((e.key !== 'F9' && e.key !== 'F2') || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); e.stopPropagation();
      if (e.repeat || ocupado || tampada() || terminou()) return;
      mostrarMenu(false);
      if (e.key === 'F9') { avancar(); return; }
      if (atual !== 'produtos') irAte('produtos');
      const b = atual === 'produtos' && corpo.querySelector('#t2-busca'); if (b) b.focus();
    }, true);

    const guardar = () => { try { sessionStorage.setItem(GUARDA, JSON.stringify({ venda, tela: atual })); } catch (e) { /* sem storage */ } };
    const passos = () => ORDEM[venda.tipo];
    const rotuloLimpar = () => (venda.tipo === 'orcamento' ? 'Limpar orçamento' : 'Limpar venda');
    const oQue = () => (venda.tipo === 'orcamento' ? 'o orçamento' : 'o pedido');
    const assinar = () => JSON.stringify([venda.itens.map((i) => [i.idProduto, i.qtd, i.preco]), venda.desconto]);
    const terminou = () => { const t = telas[atual]; return !!(t && t.terminou && t.terminou(venda)); }; // já gravou no Bling: só falta o próximo cliente
    const app = {
      get venda() { return venda; },
      // chamar depois de TODA alteração na venda
      mudou() {
        const nova = assinar();
        if (assinatura && nova !== assinatura) venda.pagamento = null; // mudou o total: pagamento antigo não vale
        assinatura = nova;
        if (venda.tipo === 'orcamento') venda.pagamento = null;
        guardar(); pintar();
      },
      // tipo: 'erro', 'certo' (comemora) ou 'info'
      avisar(msg, tipo = 'erro', ajuda) {
        aviso.dataset.tipo = tipo; aviso.textContent = msg || '';
        if (msg && ajuda) aviso.append(' ', el('button', { type: 'button', onclick: () => app.ajuda(ajuda) }, 'Ver como faz'));
      },
      ajuda(id) { const f = opcoes.abrirAjuda || raiz.AE.abrirAjuda; if (f) f(id); },
      irPara, avancar, voltar, novaVenda: recomecar,
      emEspera: lerEspera, continuar,
    };

    const por = (e, t) => { if (e.textContent !== t) e.textContent = t; };
    function pintar() {
      const t = totais(venda), lista = passos(), n = lista.indexOf(atual), tela = telas[atual], itens = venda.itens.length, fim = terminou();
      caixa.dataset.tipo = venda.tipo; if (fim) caixa.dataset.fim = '1'; else delete caixa.dataset.fim;
      fases.forEach((f, i) => {
        por(f.nome, (telas[lista[i]] || {}).titulo || lista[i]); f.b.disabled = ocupado;
        f.li.classList.toggle('ae-feito', i < n); if (i === n) f.li.setAttribute('aria-current', 'step'); else f.li.removeAttribute('aria-current');
      });
      por(titulo, (venda.tipo === 'orcamento' ? 'Este orçamento' : 'Esta venda') + (itens ? ': ' + itens + (itens === 1 ? ' item' : ' itens') : ''));
      const gente = [venda.vendedor && venda.vendedor.nome, venda.cliente && venda.cliente.nome].filter(Boolean); quem.title = gente.join(' · ');
      por(quem, (venda.vendedor ? [String(venda.vendedor.nome).trim().split(/\s+/)[0], ...gente.slice(1)] : gente).join(' · ')); // no espaço curto, o primeiro nome basta
      por(soma, venda.itens.some((i) => !(i.qtd > 0)) || venda.desconto.valor < 0 ? 'confira' : reais(t.total));
      const aberto = atual === 'produtos' && !!tela.descontoAberto && tela.descontoAberto();
      linhaConta.hidden = !itens; bDesconto.hidden = fim; bDesconto.disabled = ocupado; bDesconto.setAttribute('aria-expanded', String(aberto));
      por(bDesconto, aberto ? 'Esconder desconto' : t.desconto ? 'Mudar desconto' : 'Dar desconto');
      por(conta, t.desconto ? reais(t.subtotal) + ' menos ' + reais(t.desconto) : '');
      por(rotulo, ocupado ? 'Aguarde…' : tela && tela.rotulo ? tela.rotulo(venda) : 'Continuar'); bAvancar.disabled = ocupado;
      bVoltar.hidden = !(n > 0) || !!(tela && tela.presa && venda.pedido); bVoltar.disabled = ocupado;
      bLimpar.hidden = fim || !(n > 0 || venda.vendedor || itens); bLimpar.disabled = ocupado; por(bLimpar, limpando ? 'Limpar mesmo?' : rotuloLimpar());
      bEspera.hidden = !itens || fim; bEspera.disabled = ocupado;
    }
    function irPara(id) {
      if (ocupado || !passos().includes(id)) return;
      const velha = telas[atual]; if (velha && velha.desmontar) velha.desmontar();
      atual = id; raiz.AE.atual = id; corpo.replaceChildren(); app.avisar('');
      if (telas[id]) telas[id].montar(corpo, venda, bling, app); else corpo.append(el('p', {}, 'Tela "' + id + '" ainda não entregue.'));
      guardar(); pintar();
      if (!corpo.contains(document.activeElement)) caixa.focus();
    }
    // o desconto mora na tela de produtos; das outras telas o botão leva até lá
    function abrirDesconto() {
      if (ocupado || presa()) return;
      const de = atual; if (de !== 'produtos') irPara('produtos');
      if (atual === 'produtos') telas.produtos.abrirDesconto(de === 'produtos' ? undefined : true);
    }
    // clique nas fases do alto: para trás vai direto; para a frente confere cada tela no caminho e para no primeiro problema
    function irAte(id) {
      const lista = passos(), de = lista.indexOf(atual), para = lista.indexOf(id);
      if (ocupado || para < 0 || para === de) return;
      if (raiz.AE.fecharAjuda) raiz.AE.fecharAjuda();
      app.avisar('');
      if (presa()) return;
      if (para < de || lista.slice(de, para).every(conferir)) irPara(id);
    }
    // o pedido já foi para o Bling: mudar aqui criaria um segundo pedido
    function presa(limpando2) {
      const t = telas[atual], m = t && t.presa ? t.presa(venda, limpando2) : '';
      if (m) app.avisar(m);
      return Boolean(m);
    }
    function voltar() { if (presa()) return; const i = passos().indexOf(atual); if (i > 0) irPara(passos()[i - 1]); }
    // devolve true se a tela está certa; senão mostra o primeiro problema
    function conferir(id) {
      const p = (telas[id] && telas[id].validar ? telas[id].validar(venda) : [])[0];
      if (!p) return true;
      if (id !== atual) irPara(id);
      const prob = typeof p === 'string' ? { msg: p } : p;
      app.avisar(prob.msg, 'erro', prob.ajuda);
      if (prob.foco && telas[id].mostrar) telas[id].mostrar(prob.foco); // o campo pode estar recolhido
      const alvo = prob.foco && corpo.querySelector(prob.foco); if (alvo) alvo.focus();
      // parou duas vezes seguidas no mesmo ponto: o tutorial abre sozinho
      if (prob.ajuda && (travas[prob.ajuda] = (travas[prob.ajuda] || 0) + 1) === 2) app.ajuda(prob.ajuda);
      return false;
    }
    // o Bling pode nunca responder; o envio talvez tenha chegado, então pede para conferir em vez de dizer que falhou
    const semResposta = () => new Promise((ok) => setTimeout(() => ok({ ok: false, incerto: true, msg: 'O Bling demorou demais. Procure ' + oQue() + ' no Bling antes de enviar de novo, para não duplicar.' }), opcoes.limiteMs || 60000));
    async function avancar() {
      if (ocupado) return;
      if (raiz.AE.fecharAjuda) raiz.AE.fecharAjuda();
      app.avisar('');
      const lista = passos(), i = lista.indexOf(atual);
      if (i < lista.length - 1) { if (conferir(atual)) irPara(lista[i + 1]); return; }
      if (!lista.every(conferir)) return; // confere todas de novo antes de gravar
      ocupado = true; venda.gravando = true; guardar(); pintar();
      let r;
      try { r = await Promise.race([telas[atual].concluir(venda, bling, app), semResposta()]); } catch (e) { r = { ok: false, incerto: !!(e && e.incerto), msg: (e && e.message) || 'O Bling não respondeu. Confira o pedido antes de tentar de novo.' }; }
      ocupado = false; venda.gravando = false;
      venda.incerta = !!(r && !r.ok && (r.incerto || r.ajuda === 'nao-confirmou'));
      if (r && r.ok) {
        venda.numero = r.numero || '';
        if (r.ficar) { guardar(); pintar(); return; }
        recomecar(); app.avisar(r.msg || 'Pronto.', 'certo');
      } else { guardar(); pintar(); app.avisar((r && r.msg) || 'Não foi salvo. A venda continua na tela.', 'erro', r && r.ajuda); }
    }
    // cliente desistiu: pede um segundo clique em até 4 segundos
    function limpar() {
      if (presa(true)) return;
      if (limpando) { if (Date.now() - pediuLimpar > 600) recomecar(); return; } // clique duplo sem querer não apaga
      pediuLimpar = Date.now();
      limpando = setTimeout(() => { limpando = 0; pintar(); }, 4000);
      pintar();
    }
    function trocarVenda(nova, tela) { clearTimeout(limpando); limpando = 0; ocupado = false; travas = {}; venda = nova; assinatura = nova.itens.length ? assinar() : ''; irPara(tela); }
    function recomecar() { trocarVenda(novaVenda(), 'inicio'); }

    // ---------- espera ----------
    // '' se a venda da tela pode sair dela; senão, o motivo
    function naoSai() {
      const t = telas[atual];
      if (ocupado || terminou()) return 'Termine esta venda primeiro.';
      if (venda.incerta) return 'O Bling não confirmou se esta venda foi salva. Resolva esta antes de deixar em espera.';
      return (t && t.segura && t.segura(venda)) || '';
    }
    const retratoEspera = () => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), dia: diaDeHoje(), em: Date.now(), total: totais(venda).total, venda: { ...venda, pagamento: null, gravando: false } });
    function deixarEmEspera() {
      if (!venda.itens.length) return;
      const m = naoSai(), l = lerEspera();
      if (m) { app.avisar(m); return; }
      if (l.length >= MAX_ESPERA) { app.avisar('Já há ' + MAX_ESPERA + ' vendas em espera. Termine uma delas primeiro.'); return; }
      if (!gravarEspera([retratoEspera(), ...l])) { app.avisar('Este navegador não deixou guardar a venda. Ela continua na tela.'); return; }
      const nome = venda.tipo === 'orcamento' ? 'O orçamento' : 'A venda';
      recomecar(); app.avisar(nome + ' ficou em espera neste computador, até o fim do dia.', 'info');
    }
    function continuar(id) {
      const m = venda.itens.length ? naoSai() : ocupado ? 'Espere o Bling responder.' : '';
      if (m) { app.avisar(m); return; }
      const l = lerEspera(), k = l.findIndex((e) => e.id === id);
      if (k < 0) { irPara('inicio'); app.avisar('Esta venda não está mais em espera. Ela pode ter sido aberta em outra aba.'); return; }
      const [e] = l.splice(k, 1), troca = venda.itens.length > 0;
      if (troca) l.unshift(retratoEspera()); // havia uma venda na tela: as duas trocam de lugar
      if (!gravarEspera(l)) { app.avisar('Este navegador não deixou trocar de venda.'); return; }
      trocarVenda(Object.assign(novaVenda(), e.venda, { pagamento: null, gravando: false, conferirPrecos: true }), 'produtos');
      if (troca) app.avisar('A outra venda ficou em espera.', 'info');
    }

    // venda pronta que veio de fora (proposta). A que estava na tela vai para a espera. Devolve '' ou o motivo de não abrir
    raiz.AE.abrirVenda = (nova) => {
      const tinha = venda.itens.length > 0, m = tinha ? naoSai() : ocupado ? 'Espere o Bling responder.' : '', l = lerEspera();
      if (m) return m;
      if (tinha && l.length >= MAX_ESPERA) return 'Há uma venda na tela e já são ' + MAX_ESPERA + ' em espera. Termine uma delas primeiro.';
      if (tinha && !gravarEspera([retratoEspera(), ...l])) return 'Este navegador não deixou guardar a venda que está na tela.';
      trocarVenda(Object.assign(novaVenda(), nova, { conferirPrecos: true }), nova.vendedor ? 'produtos' : 'inicio');
      const recados = [!nova.vendedor && 'A proposta não tem vendedor. Escolha quem está vendendo.', tinha && 'A venda que estava na tela ficou em espera.'].filter(Boolean);
      if (recados.length) app.avisar(recados.join(' '), 'info');
      return '';
    };

    gravarEspera(lerEspera()); // joga fora o que ficou de ontem
    let salvo = null;
    try { salvo = JSON.parse(sessionStorage.getItem(GUARDA)); } catch (e) { /* começa vazio */ }
    if (salvo && salvo.venda && salvo.venda.itens) {
      venda = Object.assign(novaVenda(), salvo.venda);
      const cortado = venda.gravando; venda.gravando = false; if (cortado) venda.incerta = true;
      assinatura = assinar();
      irPara(passos().includes(salvo.tela) ? salvo.tela : 'inicio');
      if (cortado) app.avisar('A página recarregou no meio do envio. Procure ' + oQue() + ' no Bling antes de enviar de novo, para não duplicar.', 'erro');
    } else irPara('inicio');
    return app;
  }
  // tem algo por cima da tela da venda? os atalhos do teclado esperam
  const tampada = () => !!document.getElementById('ae-ajuda') || !!document.querySelector('.ae-foco') || !!(raiz.AE.historicoAberto && raiz.AE.historicoAberto());

  // lista da direita, só para ler; a tela de produtos desenha a dela, com quantidade
  function tabela(venda) {
    const q = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    return el('div', { class: 'ae-dir', tabIndex: 0, role: 'region', 'aria-label': 'Produtos da venda' }, !venda.itens.length ? el('p', { class: 'ae-vazio' }, 'Os produtos aparecem aqui')
      : el('ul', { class: 'ae-itens' }, venda.itens.map((i) => el('li', {}, el('b', {}, i.nome), el('span', { class: 'ae-num' }, reais(linha(i))),
        el('small', {}, q(i.qtd) + ' x ' + reais(i.preco) + (i.unidade ? ' por ' + i.unidade : '') + (i.codigo ? ' · ' + i.codigo : ''))))));
  }

  raiz.AE = { iniciar, tabela, tampada, el, reais, centavos, linha, totais, novaVenda, telas, ajudas, bling,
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
    cadastrarCliente: (c) => { const n = { id: 900 + AE.falso.clientes.length, nome: c.nome, documento: c.cpf, telefone: c.celular }; return espera({ cliente: n }, 'cadastrarCliente').then((r) => { AE.falso.clientes.push(n); return r; }); },
    formasPagamento: () => espera(AE.falso.formas, 'formasPagamento'),
    lancarInicio: () => espera(undefined, 'lancarInicio'),
    lancarItens: () => espera(undefined, 'lancarItens'),
    lancarPagamento: () => espera(undefined, 'lancarPagamento'),
    salvarPedido: (v) => { const numero = String(9001 + AE.falso.pedidos.length); return espera({ numero }, 'salvarPedido').then((r) => { AE.falso.pedidos.push(JSON.parse(JSON.stringify(v))); return r; }); },
    salvarProposta: (v) => { const numero = String(501 + AE.falso.propostas.length); return espera({ id: numero, numero }, 'salvarProposta').then((r) => { AE.falso.propostas.push(JSON.parse(JSON.stringify(v))); return r; }); },
  });
})();

// Tela 1 do Frente de Caixa: vendedor, cliente e tipo (venda ou só orçamento).
// Só busca no Bling. Quem escreve lá é lancarInicio (bling.js), chamada no envio pela tela 3.
(function () {
  'use strict';
  const el = AE.el;
  const CFG = { minLetras: 2, esperaBusca: 250, limiteBusca: 10000, recentes: 6 };
  const CHAVE_RECENTES = 'ae-beta-vendedores-reais';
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
  function campoBusca({ id, rotulo, exemplo, vazio, buscar, detalhe, aoEscolher, aoBuscar, aoEnter }) {
    let itens = [], ativo = -1, pedido = 0, timer = null, vivo = true;
    const lista = el('ul', { id: id + '-lista', class: 't1-lista', role: 'listbox', 'aria-label': rotulo, hidden: true });
    const dica = el('p', { class: 'ae-dica t1-dica', role: 'status' });
    const inp = el('input', {
      id, type: 'text', class: 't1-entrada', autocomplete: 'one-time-code' /* com 'off' o Chrome cobre a lista com os endereços salvos */, spellcheck: false, placeholder: exemplo, role: 'combobox',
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
        if (aoBuscar) aoBuscar(termo, itens.length);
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
        else if (!(aoEnter && aoEnter(inp.value.trim()))) agendar(0);
      } else if (e.key === 'Escape' && itens.length) { e.preventDefault(); cancelar(); }
    }
    return { no: el('div', {}, inp, lista, dica), entrada: inp, focar: () => inp.focus(), fechar: () => { cancelar(); avisar(''); }, desligar: () => { vivo = false; cancelar(); } };
  }

  // ---------- cadastro rápido: nome, celular e CPF ----------
  const so = (t) => String(t || '').replace(/\D/g, '');
  const mascaraCpf = (t) => so(t).slice(0, 11).replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2').replace(/(\.\d{3})(\d{1,2})$/, '$1-$2');
  const mascaraCel = (t) => { const d = so(t).slice(0, 11); return d.length < 3 ? d : '(' + d.slice(0, 2) + ') ' + (d.length < 7 ? d.slice(2) : d.slice(2, d.length === 11 ? 7 : 6) + '-' + d.slice(d.length === 11 ? 7 : 6)); };
  const cpfCerto = (t) => { const d = so(t); if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false; const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += d[i] * (n + 1 - i); return (s * 10) % 11 % 10; }; return dv(9) === +d[9] && dv(10) === +d[10]; };
  const celCerto = (t) => /^[1-9]{2}(9\d{8}|[2-5]\d{7})$/.test(so(t));
  function cadastroRapido({ bling, usar }) {
    let salvando = false, meu = '';                     // meu: último nome que a busca pôs; se a pessoa mudou, não troca
    const campo = (id, rotulo, extra) => { const i = el('input', { id, type: 'text', autocomplete: 'one-time-code', spellcheck: false, onkeydown: tecla, ...extra }); return { i, no: el('label', {}, rotulo, i) }; };
    const nome = campo('t1-novo-nome', 'Nome', { maxLength: 120 });
    const cel = campo('t1-novo-celular', 'Celular', { inputMode: 'numeric', placeholder: '(00) 00000-0000', oninput: () => mascarar(cel.i, mascaraCel) });
    const cpf = campo('t1-novo-cpf', 'CPF', { inputMode: 'numeric', placeholder: '000.000.000-00', oninput: () => mascarar(cpf.i, mascaraCpf) });
    const dica = el('p', { class: 'ae-dica t1-dica', role: 'status' }), ja = el('div', { hidden: true });
    const bt = el('button', { type: 'button', id: 't1-novo-salvar', onclick: () => salvar() }, 'Cadastrar e usar na venda');
    const no = el('div', { class: 't1-novo', hidden: true, role: 'group', 'aria-label': 'Cadastrar cliente novo', oninput: () => { if (!salvando) { dizer(''); ja.hidden = true; } } }, el('h3', {}, 'Cadastrar cliente novo'), nome.no, cel.no, cpf.no, dica, ja, bt);
    function mascarar(i, f) { if (i.selectionStart === i.value.length) i.value = f(i.value); }
    function tecla(e) { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); const l = [nome.i, cel.i, cpf.i], n = l.indexOf(e.target); if (n < 2) l[n + 1].focus(); else salvar(); }
    function dizer(t, erro) { dica.textContent = t; dica.classList.toggle('t1-falhou', !!erro); }
    function abrir(termo) {
      if (salvando) return;
      const d = so(termo), numero = /^[\d\s().\-/]+$/.test(termo);
      if (numero) { if (nome.i.value === meu) nome.i.value = meu = ''; if (cpfCerto(d)) cpf.i.value = mascaraCpf(d); else if (celCerto(d)) cel.i.value = mascaraCel(d); } else if (!nome.i.value || nome.i.value === meu) nome.i.value = meu = termo;
      if (no.hidden) { dizer(''); ja.hidden = true; } no.hidden = false;
    }
    async function salvar(mesmoAssim) {
      if (salvando) return;
      const c = { nome: nome.i.value.trim().replace(/\s+/g, ' '), celular: cel.i.value.trim(), cpf: cpf.i.value.trim() };
      const ruim = (t, i) => { dizer(t, true); i.focus(); };
      ja.hidden = true;
      if (c.nome.length < 2) { ruim('Escreva o nome do cliente.', nome.i); return; }
      if (c.celular && !celCerto(c.celular)) { ruim('O celular não está completo. Escreva com o DDD.', cel.i); return; }
      if (c.cpf && !cpfCerto(c.cpf)) { ruim('Este CPF não está certo. Confira os números ou deixe vazio.', cpf.i); return; }
      c.celular = c.celular && mascaraCel(c.celular); c.cpf = c.cpf && mascaraCpf(c.cpf);
      salvando = true; bt.disabled = true; dizer('Cadastrando no Bling…');
      try {
        const x = await bling.cadastrarCliente(c, !!mesmoAssim);
        if (x.existe) {
          dizer(x.porCpf ? 'Este CPF já está cadastrado.' : 'Já existe um cliente com este nome.', true);
          ja.replaceChildren(...[el('button', { type: 'button', onclick: () => usar(x.existe) }, 'Usar ' + x.existe.nome), !x.porCpf && el('button', { type: 'button', onclick: () => salvar(true) }, 'É outra pessoa, cadastrar')].filter(Boolean));
          ja.hidden = false;
        } else if (no.isConnected) usar(x.cliente);
      } catch (e) { dizer((e && e.message) || NAO_RESPONDEU, true); } finally { salvando = false; bt.disabled = false; }
    }
    return { no, abrir, aberto: () => !no.hidden, focar: () => (!nome.i.value ? nome : !cel.i.value ? cel : cpf).i.focus(), limpar: () => { [nome, cel, cpf].forEach((x) => { x.i.value = ''; }); meu = ''; no.hidden = true; }, esconder: () => { if (!salvando) no.hidden = true; } };
  }

  let desligar = null;

  const quando = (em) => { const m = Math.floor((Date.now() - em) / 60000); return m < 1 ? 'agora mesmo' : m < 60 ? 'há ' + m + ' min' : 'às ' + new Date(em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
  // vendas que o cliente deixou pela metade: um clique traz de volta
  function espera(app) {
    const l = app.emEspera();
    return l.length > 0 && el('section', { id: 't1-em-espera' }, el('h2', {}, 'Vendas em espera'), el('div', { class: 't1-espera' }, l.map((e) => el('button', { type: 'button', onclick: () => app.continuar(e.id) },
      el('span', {}, (e.venda.cliente && e.venda.cliente.nome) || 'Consumidor Final'), el('b', {}, AE.reais(e.total)),
      el('small', {}, [(e.venda.tipo === 'orcamento' ? 'Orçamento, ' : '') + e.venda.itens.length + (e.venda.itens.length === 1 ? ' produto' : ' produtos'), quando(e.em), e.venda.vendedor && String(e.venda.vendedor.nome).split(' ')[0]].filter(Boolean).join(', ')), el('u', {}, 'Continuar')))));
  }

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
      id: 't1-busca-cliente', rotulo: 'Buscar cliente', exemplo: 'Nome, ou CPF/CNPJ completo',
      vazio: 'Não achei esse cliente. Complete o cadastro abaixo ou marque Consumidor.', buscar: (t) => bling.buscarClientes(t), detalhe: detalheCli,
      // não achou: o cadastro abre sozinho com o nome digitado. Achou outros: um botão abre
      aoBuscar(termo, n) { bNovo.hidden = !n; if (n) novo.esconder(); else novo.abrir(termo); },
      aoEnter() { if (!novo.aberto()) return false; novo.focar(); return true; },
      aoEscolher: escolherCliente,
    });
    const novo = cadastroRapido({ bling, usar: escolherCliente });
    const bNovo = el('button', { type: 'button', id: 't1-novo', hidden: true, onclick: () => { const t = buscaCli.entrada.value.trim(); buscaCli.fechar(); bNovo.hidden = true; novo.abrir(t); novo.focar(); } }, 'Não é nenhum destes: cadastrar cliente novo');
    const caixaCli = el('div', {}, buscaCli.no, bNovo, novo.no);
    function escolherCliente(c) { novo.limpar(); bNovo.hidden = true; buscaCli.entrada.value = ''; venda.cliente = { tipo: 'cadastrado', id: c.id, nome: c.nome, documento: c.documento || '', telefone: c.telefone || '' }; mudou(); focarContinuar(); }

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
        areaVend.replaceChildren(...(r.length ? [el('div', { class: 't1-atalhos' }, r.map((v) => el('button', { type: 'button', onclick: () => escolherVendedor(v) }, el('i', { 'aria-hidden': 'true' }, String(v.nome).trim()[0].toUpperCase()), v.nome)))] : []), buscaVend.no);
      }
      if (cadastrado) areaCli.replaceChildren(marcado(c.nome, detalheCli(c), () => { venda.cliente = null; mudou(); buscaCli.focar(); }));
      else if (!identificando) areaCli.replaceChildren();
      else if (!buscaCli.no.isConnected) areaCli.replaceChildren(caixaCli);
      const cons = !!c && c.tipo === 'consumidor';
      bCons.setAttribute('aria-pressed', String(cons));
      bIdent.setAttribute('aria-pressed', String(!cons && identificando));
      bVenda.setAttribute('aria-pressed', String(venda.tipo === 'venda'));
      bOrc.setAttribute('aria-pressed', String(venda.tipo === 'orcamento'));
      // para onde o núcleo leva o cursor quando falta o cliente
      bCons.toggleAttribute('data-t1-foco', !identificando);
      buscaCli.entrada.toggleAttribute('data-t1-foco', identificando);
    }

    raiz.append(el('div', { class: 'ae-duas' }, el('div', { class: 'ae-esq' }, espera(app),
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
  let esperando = 0;     // produtos escolhidos cujo preço ainda não chegou
  let parar = () => {};  // desliga timers e respostas atrasadas

  function validar(venda) {
    const p = [];
    if (esperando) p.push({ msg: 'Espere um instante: o preço ainda está chegando do Bling.', foco: '#t2-busca' });
    else if (!venda.itens.length) p.push({ msg: 'Coloque pelo menos um produto.', foco: '#t2-busca', ajuda: 'produto' });
    else if (sobra) p.push({ msg: 'Tem um texto na busca que não entrou na lista. Escolha o produto ou apague o texto.', foco: '#t2-busca', ajuda: 'produto' });
    venda.itens.forEach((i) => {
      if (!qtdCerta(i.qtd)) p.push({ msg: 'Confira a quantidade de ' + i.nome + '.', foco: '[data-qtd="' + i.idProduto + '"]', ajuda: 'quantidade' });
      if (!(i.preco > 0)) p.push({ msg: i.nome + ' está sem preço no Bling. Chame o responsável ou tire o produto da lista.', foco: '[data-tirar="' + i.idProduto + '"]', ajuda: 'preco' });
    });
    const d = problemaDesconto(venda); if (d) p.push(d);
    return p;
  }

  // ---------- vendidos há pouco: só código e nome, só neste computador ----------
  const CHAVE_ULTIMOS = 'ae-beta-ultimos', MAX_ULTIMOS = 8;
  const ultimos = () => { const l = ler(CHAVE_ULTIMOS); return Array.isArray(l) ? l.filter((x) => x && x.id && x.nome).slice(0, MAX_ULTIMOS) : []; };
  AE.lembrarProdutos = (venda) => {
    const novos = venda.itens.map((i) => ({ id: i.idProduto, codigo: i.codigo, nome: i.nome }));
    try { localStorage.setItem(CHAVE_ULTIMOS, JSON.stringify([...novos, ...ultimos().filter((u) => !novos.some((n) => String(n.id) === String(u.id)))].slice(0, MAX_ULTIMOS))); } catch (e) { /* sem storage */ }
  };

  // a cor que está escrita no nome vira cor de verdade; sem certeza, não mostra nada
  const FIO = [['azul', '#1F5FBF'], ['vermelh', '#D8131A'], ['verde', '#2E9A4B'], ['pret', '#232527'], ['amarel', '#F2C400'], ['branc', '#FFF'], ['cinza', '#8D9398'], ['marrom', '#7A4A2A'], ['laranja', '#F07C1E']];
  const LUZ = [[/\b(BQ|2700K|3000K)\b/i, '#FFC46B', 'Luz quente'], [/\b(BN|4000K|4100K)\b/i, '#FFF1CF', 'Luz neutra'], [/\b(BF|6000K|6500K)\b/i, '#CFE6FF', 'Luz fria']];
  function corDe(nome) {
    const l = LUZ.find((x) => x[0].test(nome)), f = /\b(cabo|cabinho|fio|fita)\b/i.test(nome) ? FIO.filter((x) => nome.toLowerCase().includes(x[0])) : [];
    const e = el('i', { class: 't2-cor' + (!l && f.length === 1 ? ' fio' : ''), 'aria-hidden': 'true' });
    if (l) { e.style.background = l[1]; e.title = l[2]; } else if (f.length === 1) e.style.background = f[0][1]; else e.classList.add('nada');
    return e;
  }

  let abrirDesconto = () => {}, descontoAberto = false;

  function montar(raiz, venda, bling, app) {
    let vivo = true, pedido = 0, espera = null, opcoes = [], marcada = -1, ultima = -1, textoDaLista = null, removido = null, consulta = null;
    esperando = 0; descontoAberto = false;
    let modo = venda.desconto.valor > 0 ? venda.desconto.tipo : 'fechar'; // 'fechar' | 'pct' | 'valor'
    sobra = '';

    const busca = el('input', { id: 't2-busca', type: 'text', autocomplete: 'off', spellcheck: false, placeholder: 'Nome, código ou leitor', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 't2-lista', 'aria-autocomplete': 'list' });
    const so = el('input', { type: 'checkbox', id: 't2-so', onchange: () => { const t = busca.value.trim(); if (t.length >= REGRAS.minimoLetras) buscar(t); else if (consulta) buscar(consulta.texto, consulta.titulo); busca.focus(); } });
    const lista = el('div', { class: 't2-lista', id: 't2-lista', role: 'listbox', 'aria-label': 'Produtos encontrados' });
    const cabeca = el('p', { class: 't2-conta', role: 'status' }), rodape = el('div', { class: 't2-rodape' });
    const mais = el('button', { type: 'button', id: 't2-mais', onclick: () => maisResultados() }, 'Mais resultados');
    const recado = el('div', { class: 't2-recado', role: 'status' });
    const origem = el('section', { class: 't2-origem', id: 't2-origem', 'aria-label': 'Proposta desta venda', hidden: true });
    const quantos = el('div', { class: 't2-quantos', id: 't2-quantos', role: 'group', hidden: true });
    let pergunta = null; // { item, base }: base é o que já estava na venda
    const itensEl = el('div');
    const MODOS = [['fechar', 'Fechar por'], ['pct', '%'], ['valor', 'R$']];
    const botoes = MODOS.map(([m, t]) => el('button', { type: 'button', 'data-modo': m, 'aria-label': { fechar: 'Fechar por um valor', pct: 'Desconto em porcentagem', valor: 'Desconto em reais' }[m], onclick: () => trocarModo(m) }, t));
    const desc = el('input', { id: 't2-desc', type: 'text', inputMode: 'decimal', autocomplete: 'off', 'aria-label': 'Desconto na compra inteira', 'aria-describedby': 't2-desc-erro', oninput: lerDesconto,
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!problemaDesconto(venda)) document.getElementById('ae-avancar').focus(); } } });
    const descErro = el('p', { class: 't2-erro', id: 't2-desc-erro', hidden: true });
    const contas = el('p', { class: 't2-pct' });
    const libera = el('div', { class: 't2-libera', hidden: true });
    const lado = el('div', { class: 't2-lado', hidden: true }, el('div', { class: 't2-modos' }, botoes, desc), contas, descErro, libera);
    let painel = ''; // '' fechado | 'liberar' | 'cadastrar'

    raiz.append(el('div', { class: 't2 ae-duas' },
      el('div', { class: 'ae-esq' }, el('label', { class: 't2-rot', htmlFor: 't2-busca' }, 'Procurar produto'),
        el('div', { class: 't2-busca' }, busca, bling.buscarMais && el('label', { class: 't2-so' }, so, 'Só com estoque')), recado, quantos, cabeca, lista, rodape),
      el('div', { class: 'ae-dir' }, itensEl), lado));
    quantos.after(origem);

    const mudouDesdeAProposta = (i) => i.precoProposta != null && i.precoHoje > 0 && i.precoHoje !== i.precoProposta;
    parar = () => { vivo = false; descontoAberto = false; abrirDesconto = () => {}; clearTimeout(espera); pedido++; sobra = ''; esperando = 0; };
    const dizer = (texto, bom, ...resto) => { recado.className = 't2-recado' + (bom ? ' bom' : ''); recado.replaceChildren(texto, ...resto); };
    const mudou = () => { app.avisar(''); app.mudou(); };

    // ---------- busca: os resultados ficam na própria tela ----------
    const cancelar = () => { clearTimeout(espera); pedido++; };
    const semEstoque = (p) => p.estoque != null && p.estoque <= 0;
    const naVenda = (p) => { const i = venda.itens.find((x) => String(x.idProduto) === String(p.idProduto)); return i ? i.qtd : 0; };
    function mostrar(titulo, linhas, ...resto) {
      cabeca.textContent = titulo; lista.replaceChildren(...linhas); rodape.replaceChildren(...resto.filter(Boolean));
      marcada = ultima = -1; busca.setAttribute('aria-expanded', String(linhas.length > 0)); busca.removeAttribute('aria-activedescendant');
    }
    // sem nada digitado: o que este balcão vendeu há pouco
    function mostrarUltimos() {
      opcoes = []; textoDaLista = null; consulta = null;
      const l = bling.produtoPorId ? ultimos() : [];
      mostrar(l.length ? 'Vendidos há pouco neste balcão' : '', [], l.length > 0 && el('div', { class: 't2-ultimos' }, l.map((u) => el('button', { type: 'button', onmousedown: (e) => e.preventDefault(), onclick: () => incluir(bling.produtoPorId(u), true) }, corDe(u.nome), el('span', {}, u.nome)))));
    }
    function desmarcar() { marcada = -1; [...lista.children].forEach((o) => o.setAttribute('aria-selected', 'false')); busca.removeAttribute('aria-activedescendant'); }
    function marcar(n) {
      desmarcar(); marcada = ultima = n; lista.children[n].setAttribute('aria-selected', 'true');
      busca.setAttribute('aria-activedescendant', 't2-op-' + n); lista.children[n].scrollIntoView({ block: 'nearest' });
    }
    function miolo(p) {
      const preco = p.preco !== undefined ? p.preco : p.precoLista, q = naVenda(p);
      return [corDe(p.nome), el('span', { class: 't2-nome' }, el('b', {}, p.nome), el('small', {}, [p.codigo || 'Sem código', p.marca].filter(Boolean).join(' · '))),
        el('span', { class: 't2-est' }, p.estoque == null ? '' : semEstoque(p) ? 'sem estoque' : numero(p.estoque) + (p.unidade ? ' ' + p.unidade : '')),
        el('strong', {}, preco === undefined ? '…' : preco > 0 ? reais(preco) : 'sem preço'),
        el('span', { class: 't2-mais1' + (q ? ' tem' : ''), title: q ? 'Já tem ' + numero(q) + ' na venda' : 'Colocar na venda' }, q ? numero(q) : '+')];
    }
    const linhaDe = (p, i) => el('div', { class: 't2-op' + (semEstoque(p) ? ' zero' : ''), role: 'option', id: 't2-op-' + i, 'aria-selected': 'false', onmousedown: (e) => e.preventDefault(), onclick: () => incluir(p, true) }, ...miolo(p));
    const atualizarLinhas = () => [...lista.children].forEach((o, i) => { if (opcoes[i]) o.replaceChildren(...miolo(opcoes[i])); });
    // preço e estoque de cima para baixo, só na busca simples; para se a lista mudar
    async function completarLista() {
      const estas = opcoes, meu = pedido;
      for (let i = 0; i < estas.length; i++) {
        const p = estas[i]; if (p.preco !== undefined || !p.completar) continue;
        try { await p.completar(); } catch (e) { continue; } // quem escolher este produto tenta de novo
        if (!vivo || meu !== pedido || estas !== opcoes) return;
        const o = lista.children[i]; if (o) { o.classList.toggle('zero', semEstoque(p)); o.replaceChildren(...miolo(p)); }
      }
    }
    function comLimite(promessa) {
      let t;
      return Promise.race([promessa, new Promise((_, falha) => { t = setTimeout(() => falha(new Error('O Bling não respondeu.')), REGRAS.limiteBuscaMs); })]).finally(() => clearTimeout(t));
    }
    const comEstoquePrimeiro = (l) => [...l.filter((p) => !semEstoque(p)), ...l.filter(semEstoque)];
    const conferida = (r) => { if (!Array.isArray(r)) throw new Error('O Bling respondeu de um jeito inesperado.'); return r; };
    const contar = () => (consulta.titulo ? consulta.titulo + ': ' : '') + opcoes.length + (opcoes.length === 1 ? ' produto' : ' produtos') + (consulta.temMais ? ', e tem mais' : '') + (consulta.so ? ', só com estoque' : opcoes.some(semEstoque) ? ', com estoque primeiro' : '');
    // true se a resposta ainda vale (o texto não mudou enquanto o Bling respondia). titulo: busca que não veio do campo
    async function buscar(texto, titulo) {
      cancelar();
      const meu = pedido, c = { texto, titulo: titulo || '', pagina: 0, so: titulo ? true : so.checked, temMais: false };
      cabeca.textContent = 'Procurando…'; lista.classList.add('velha'); rodape.replaceChildren();
      let r = null, erro = null;
      if (bling.buscarMais) { try { const l = await comLimite(bling.buscarMais(texto, 0, c.so)); r = comEstoquePrimeiro(conferida(l.produtos)); c.temMais = !!l.temMais; } catch (e) { erro = e; } }
      if (!vivo || meu !== pedido) return false;
      const simples = !r;
      if (simples && !titulo) { // a lista completa falhou: a busca de antes ainda serve
        c.so = false;
        try { r = conferida(await comLimite(Promise.resolve().then(() => bling.buscarProdutos(texto)))); } catch (e) { erro = e; }
        if (!vivo || meu !== pedido) return false;
      }
      lista.classList.remove('velha');
      if (!r) {
        opcoes = []; textoDaLista = null; consulta = null;
        mostrar(((erro && erro.message) || 'O Bling não respondeu.') + ' Confira a internet e aperte Enter para tentar de novo.', []);
        return false;
      }
      opcoes = r; textoDaLista = busca.value.trim(); consulta = c;
      if (r.length) { mostrar(contar(), r.map(linhaDe), c.temMais && mais); if (simples) completarLista(); }
      else mostrar(titulo ? 'Não achei parecido com estoque.' : 'Nenhum produto ' + (c.so ? 'com estoque ' : '') + 'com "' + texto + '". ' + (c.so ? '' : 'Tente só uma parte do nome, ou o código.'), [], c.so && !titulo && el('button', { type: 'button', onclick: () => { so.checked = false; buscar(texto); busca.focus(); } }, 'Procurar também sem estoque'));
      return true;
    }
    async function maisResultados() {
      const c = consulta, meu = pedido; if (!c || mais.disabled) return;
      mais.disabled = true; mais.textContent = 'Procurando…';
      try {
        const l = await comLimite(bling.buscarMais(c.texto, c.pagina + 1, c.so)); if (!vivo || meu !== pedido || c !== consulta) return;
        const novos = comEstoquePrimeiro(conferida(l.produtos)).filter((p) => !opcoes.some((x) => String(x.idProduto) === String(p.idProduto)));
        c.pagina++; c.temMais = !!l.temMais; const n = opcoes.length; opcoes.push(...novos); lista.append(...novos.map((p, i) => linhaDe(p, n + i)));
        cabeca.textContent = contar(); if (!c.temMais) mais.remove();
      } catch (e) { if (vivo && c === consulta) cabeca.textContent = ((e && e.message) || 'O Bling não respondeu.') + ' Clique de novo em Mais resultados.'; } finally { mais.disabled = false; mais.textContent = 'Mais resultados'; }
    }
    const verParecidos = (item) => { busca.value = ''; sobra = ''; dizer(''); buscar(item.nome.split(/\s+/).slice(0, 3).join(' '), 'Parecidos com ' + item.nome); busca.focus(); };
    busca.addEventListener('input', () => {
      cancelar(); lista.classList.remove('velha'); sobra = busca.value.trim();
      if (sobra.length < REGRAS.minimoLetras) { mostrarUltimos(); return; }
      const t = sobra; espera = setTimeout(() => buscar(t), REGRAS.esperaBuscaMs);
    });
    // Enter (o leitor termina com ele): código igual, ou um só resultado, entra direto. Com vários, a pessoa escolhe
    async function enter(t) {
      const igual = (l) => { const i = l.filter((p) => [p.codigo, p.gtin].some((c) => c && String(c).toLowerCase() === t.toLowerCase())); return i.length === 1 ? i[0] : null; };
      const vale = opcoes.length > 0 && textoDaLista === t, barras = /^\d{8,14}$/.test(t);
      let achou = vale && (igual(opcoes) || (opcoes.length === 1 && !barras && opcoes[0]));
      if (!achou && (!vale || barras)) { // o código de barras só é conhecido pela busca simples do Bling
        cancelar(); const meu = pedido; cabeca.textContent = 'Procurando…';
        let r = null; try { r = conferida(await comLimite(Promise.resolve().then(() => bling.buscarProdutos(t)))); } catch (e) { /* tenta pela lista completa */ }
        if (!vivo || meu !== pedido) return;
        achou = r && (igual(r) || (r.length === 1 && r[0]));
        if (!achou && !(await buscar(t))) return;
        if (!achou && !barras) achou = igual(opcoes) || (opcoes.length === 1 && opcoes[0]);
      }
      if (achou) incluir(achou);
      else if (opcoes.length) dizer('Achei ' + opcoes.length + ' produtos. Escolha um na lista, com o mouse ou com as setas.');
    }
    busca.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') { cancelar(); lista.classList.remove('velha'); busca.value = ''; sobra = ''; mostrarUltimos(); return; }
      const t = busca.value.trim();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!opcoes.length || textoDaLista === null || (t && textoDaLista !== t)) return;
        e.preventDefault();
        const n = opcoes.length, de = marcada >= 0 ? marcada : e.key === 'ArrowDown' ? ultima : ultima + 1;
        marcar(e.key === 'ArrowDown' ? Math.min(de + 1, n - 1) : Math.max(de - 1, 0));
        return;
      }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (e.repeat) return;
      if (marcada >= 0 && opcoes[marcada] && (!t || t === textoDaLista)) { incluir(opcoes[marcada], true); return; }
      if (t) enter(t);
    });

    // ---------- itens ----------
    // "Fechar por R$ 100" vale para a lista daquele momento: se a lista muda, tira e pede de novo
    function listaMudou() {
      let extra = '';
      if (modo === 'fechar' && desc.value.trim()) { desc.value = ''; venda.desconto = { tipo: 'valor', valor: 0 }; extra = ' A lista mudou: digite de novo o valor em "Fechar por".'; }
      if (!venda.itens.length) mostrarDesconto(false);
      pintarContas(); pintarOrigem(); mudou();
      return extra;
    }
    // ficar: a pessoa escolheu na lista; os resultados continuam à vista para pôr outro parecido
    async function incluir(p, ficar) {
      if (pergunta) { const certa = qtdCerta(pergunta.item.qtd); if (!certa) pergunta.item.qtd = duasCasas(pergunta.base + 1); fecharPergunta(true); }
      cancelar(); lista.classList.remove('velha'); busca.value = ''; sobra = '';
      if (ficar && opcoes.includes(p)) { textoDaLista = ''; desmarcar(); } else if (!ficar) mostrarUltimos();
      if (p.preco === undefined && p.completar) { // só entra na venda com o preço do Bling
        esperando++; dizer('Buscando o preço de ' + p.nome + '…');
        try { await p.completar(); } catch (e) {
          if (vivo) { esperando--; dizer(p.nome + ' não entrou. ' + ((e && e.message) || 'O Bling não respondeu.') + ' Procure de novo.'); }
          return;
        }
        if (!vivo) return;
        esperando--;
      }
      let item = venda.itens.find((i) => String(i.idProduto) === String(p.idProduto)), texto;
      if (item) { item.qtd = duasCasas((qtdCerta(item.qtd) ? item.qtd : 0) + 1); texto = item.nome + ': agora são ' + numero(item.qtd) + '.'; }
      else {
        item = { idProduto: p.idProduto, codigo: p.codigo || '', nome: p.nome, unidade: p.unidade || '', preco: Math.round(Number(p.preco) || 0), qtd: 1, estoque: p.estoque == null ? null : Number(p.estoque) };
        venda.itens.push(item); texto = p.nome + ' entrou na lista.';
      }
      dizer(texto + listaMudou(), true); pintarItens(item);
      const f = document.activeElement, livre = f === document.body || f.classList.contains('ae-app') || itensEl.contains(f);
      // só pergunta se ninguém já começou a digitar ou a passar outro produto enquanto o preço chegava
      if ((livre || f === busca) && !busca.value) perguntar(item); else if (livre) busca.focus();
    }

    // ---------- quantas unidades? o produto já entrou com 1; a resposta só muda a quantidade ----------
    const porMetro = (i) => /^(m|mt|mts|metros?)$/i.test(String(i.unidade).trim());
    function fecharPergunta(voltar) {
      if (!pergunta) return;
      pergunta = null; quantos.hidden = true; quantos.replaceChildren(); recado.hidden = false;
      if (voltar) busca.focus();
    }
    function perguntar(item) {
      fecharPergunta();
      const base = duasCasas(item.qtd - 1), metro = porMetro(item), chegou = recado.textContent, eu = { item, base }; pergunta = eu;
      let n = 1, antes = 0, inicio = 0, tamanho = 0;
      const campo = el('input', { id: 't2-quantos-n', type: 'text', inputMode: 'decimal', autocomplete: 'off', value: '1', 'aria-describedby': 't2-quantos-aviso' });
      const aviso = el('p', { id: 't2-quantos-aviso', role: 'status' });
      const cabe = (x) => x !== null && qtdCerta(x) && qtdCerta(duasCasas(base + x));
      function avisar() {
        const q = item.qtd, falta = item.estoque != null && q > item.estoque;
        campo.setAttribute('aria-invalid', String(!(n > 0))); aviso.className = falta || !(n > 0) ? 't2-alerta' : '';
        aviso.textContent = !(n > 0) ? 'Digite a quantidade. Para metro quebrado, use vírgula: 2,5.' : (base ? 'Já tinha ' + numero(base) + ', fica com ' + numero(q) + '. ' : '') + (falta ? (item.estoque <= 0 ? 'Sem estoque no Bling.' : 'Só ' + numero(item.estoque) + ' no estoque.') : item.preco > 0 ? 'Dá ' + reais(AE.linha(item)) + '.' : '');
      }
      // 0 = inválida: validar() segura a venda até arrumar
      function aplicar(x) { n = cabe(x) ? x : 0; item.qtd = n ? duasCasas(base + n) : 0; const extra = listaMudou(); if (extra) dizer(chegou + extra, true); pintarItens(item); avisar(); }
      function pronto() { if (!(n > 0)) { campo.focus(); campo.select(); return; } dizer(item.nome + ': ' + numero(item.qtd) + (metro ? ' m' : '') + ' na venda.', true); fecharPergunta(true); }
      // o que foi digitado aqui não era quantidade: vai para a busca, e o produto fica com a quantidade de antes
      function eraProduto(texto, qtd) { aplicar(cabe(qtd) ? qtd : 1); fecharPergunta(true); busca.value = texto; busca.dispatchEvent(new Event('input')); }
      campo.addEventListener('input', (e) => {
        const v = campo.value; if (/[^\d.,\s]/.test(v)) { eraProduto(v.trim(), 1); return; }
        if (e.timeStamp - antes > 60 || v.length <= tamanho) inicio = Math.max(0, v.length - 1); // começou outra digitação
        antes = e.timeStamp; tamanho = v.length; aplicar(lerNumero(v));
      });
      campo.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (e.key === 'Escape') { e.stopPropagation(); aplicar(1); fecharPergunta(true); return; }
        if (e.key !== 'Enter') return;
        e.preventDefault(); if (e.repeat) return;
        // passou o leitor no próximo produto: números todos em seguida, ou compridos demais para quantidade
        const v = campo.value.trim(), junto = v.slice(inicio), leitor = /^\d{4,}$/.test(junto) && e.timeStamp - antes < 60;
        if (leitor || /^\d{8,14}$/.test(v)) { const cod = leitor ? junto : v; eraProduto(cod, leitor && inicio ? lerNumero(v.slice(0, inicio)) : 1); enter(cod); return; }
        pronto();
      });
      const atalho = (x) => el('button', { type: 'button', onclick: () => { campo.value = semPonto(x); aplicar(x); pronto(); } }, numero(x) + (metro ? ' m' : ''));
      quantos.setAttribute('aria-label', 'Quantidade de ' + item.nome);
      quantos.replaceChildren(el('label', { htmlFor: 't2-quantos-n' }, el('b', {}, (metro ? (base ? 'Mais quantos metros?' : 'Quantos metros?') : (base ? 'Mais quantas unidades?' : 'Quantas unidades?'))), el('span', {}, item.nome)),
        el('div', { class: 't2-quantos-linha' }, campo, el('button', { type: 'button', class: 'ae-ok', onclick: pronto }, 'Pronto'), (metro ? [5, 10, 25, 50, 100] : [2, 3, 5, 10]).map(atalho)), aviso);
      recado.hidden = true; quantos.hidden = false; avisar(); campo.focus(); campo.select();
    }
    // saiu da pergunta para outro lugar: vale o que está escrito
    quantos.addEventListener('focusout', () => { const eu = pergunta; setTimeout(() => { if (vivo && pergunta && pergunta === eu && document.hasFocus() && !quantos.contains(document.activeElement)) fecharPergunta(); }, 0); });
    function tirar(item) {
      const pos = venda.itens.indexOf(item); if (pos < 0) return;
      fecharPergunta(); venda.itens.splice(pos, 1); removido = { item, pos };
      dizer(item.nome + ' saiu da lista.' + listaMudou(), false, el('button', { type: 'button', onclick: desfazer }, 'Desfazer'));
      pintarItens(); busca.focus();
    }
    function desfazer() {
      if (!removido) return;
      const { item, pos } = removido, ja = venda.itens.find((i) => String(i.idProduto) === String(item.idProduto));
      removido = null;
      if (ja) ja.qtd = duasCasas(ja.qtd + item.qtd); else venda.itens.splice(pos, 0, item);
      dizer(item.nome + ' voltou para a lista.' + listaMudou(), true); pintarItens(ja || item); busca.focus();
    }
    function linha(item) {
      const total = el('div', { class: 't2-tot' }), nota = el('small');
      const campo = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', 'aria-label': 'Quantidade de ' + item.nome, 'data-qtd': String(item.idProduto), value: semPonto(item.qtd) });
      const menos = el('button', { type: 'button', 'aria-label': 'Diminuir ' + item.nome, onclick: () => passo(-1) }, '−');
      const maisUm = el('button', { type: 'button', 'aria-label': 'Aumentar ' + item.nome, onclick: () => passo(1) }, '+');
      const outros = bling.buscarMais && el('button', { type: 'button', class: 't2-parecidos', onclick: () => verParecidos(item) }, 'Ver parecidos');
      function pintar() {
        const certa = qtdCerta(item.qtd), falta = item.estoque != null && item.qtd > item.estoque, semPreco = !(item.preco > 0);
        campo.classList.toggle('ruim', !certa); campo.setAttribute('aria-invalid', String(!certa));
        menos.disabled = !certa || item.qtd <= 1; maisUm.disabled = !certa || item.qtd + 1 > REGRAS.maximoQtd;
        total.textContent = certa ? reais(AE.linha(item)) : 'confira';
        nota.className = falta || semPreco ? 't2-alerta' : '';
        nota.textContent = semPreco ? 'Sem preço no Bling. Chame o responsável.' : reais(item.preco) + (item.unidade ? ' por ' + item.unidade : ' cada') + (!falta ? '' : item.estoque <= 0 ? ' · sem estoque' : ' · só ' + numero(item.estoque) + ' no estoque');
        if (outros) outros.hidden = !falta;
      }
      function gravar(n) { fecharPergunta(); item.qtd = n; pintar(); const x = listaMudou(); if (x) dizer(x.trim()); atualizarLinhas(); }
      function passo(d) { const n = duasCasas(item.qtd + d); if (!qtdCerta(n)) return; campo.value = semPonto(n); gravar(n); }
      campo.addEventListener('focus', () => campo.select());
      campo.addEventListener('input', () => { const n = lerNumero(campo.value); gravar(n !== null && qtdCerta(n) ? n : 0); }); // 0 = inválida: validar() segura
      campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (qtdCerta(item.qtd)) busca.focus(); } });
      pintar();
      return el('li', { class: 't2-item' }, el('b', {}, item.nome), total, el('div', { class: 't2-nota' }, nota, outros),
        el('div', { class: 't2-qtd' }, menos, campo, maisUm, el('button', { type: 'button', 'data-tirar': String(item.idProduto), 'aria-label': 'Tirar ' + item.nome, onclick: () => tirar(item) }, 'Tirar')));
    }
    function pintarItens(mostrarEste) {
      itensEl.replaceChildren(venda.itens.length ? el('ul', { class: 'ae-itens' }, venda.itens.map(linha)) : el('div', { class: 't2-vazio' }, 'Os produtos aparecem aqui'));
      const c = mostrarEste && itensEl.querySelector('[data-qtd="' + CSS.escape(String(mostrarEste.idProduto)) + '"]'); if (c) c.closest('li').scrollIntoView({ block: 'nearest' });
      atualizarLinhas();
    }
    // a venda saiu da espera: o preço pode ter mudado no Bling nesse tempo
    async function conferirPrecos() {
      if (!venda.conferirPrecos || !bling.produtoPorId || !venda.itens.length) return;
      esperando++; dizer('Conferindo os preços no Bling…');
      const mudaram = []; let falhou = false;
      for (const i of [...venda.itens]) {
        let p; try { p = await comLimite(bling.produtoPorId({ id: i.idProduto, codigo: i.codigo, nome: i.nome }).completar(true)); } catch (e) { falhou = true; }
        if (!vivo) return;
        if (falhou) break;
        const novo = Math.round(Number(p.preco) || 0);
        if (i.precoProposta != null && !i.usaHoje) i.precoHoje = novo; // vale o combinado; o de hoje só aparece ao lado
        else if (novo !== i.preco) { mudaram.push(i.nome + ' foi de ' + reais(i.preco) + ' para ' + reais(novo)); i.preco = novo; if (i.usaHoje) i.precoHoje = novo; }
        i.estoque = p.estoque == null ? null : Number(p.estoque);
      }
      esperando--;
      if (!falhou) venda.conferirPrecos = false;
      pintarOrigem();
      const daqui = venda.itens.some((i) => i.precoProposta != null), outros = venda.itens.filter(mudouDesdeAProposta).length;
      const extra = mudaram.length ? listaMudou() : (app.mudou(), '');
      if (!itensEl.contains(document.activeElement) || mudaram.length) { const f = itensEl.contains(document.activeElement); pintarItens(); if (f) busca.focus(); }
      dizer((mudaram.length ? 'O preço mudou no Bling: ' + mudaram.join('; ') + '. Avise o cliente.' + extra : '') + (falhou ? (mudaram.length ? ' ' : '') + 'Não consegui conferir todos os preços agora. ' + (daqui ? 'A venda está com os da proposta.' : 'Eles são de quando a venda foi guardada.') : mudaram.length ? '' : outros ? '' : daqui ? 'Preços conferidos: os da proposta são os de hoje.' : 'Preços conferidos: nada mudou.'), !falhou && !mudaram.length);
    }
    // venda gerada de uma proposta: fica com o preço combinado, e a pessoa troca pelo de hoje se quiser
    function pintarOrigem() {
      const o = venda.daProposta, l = venda.itens.filter((i) => i.precoProposta != null);
      origem.hidden = !o || !(l.length || o.fora.length); if (origem.hidden) { origem.replaceChildren(); return; }
      const m = l.filter(mudouDesdeAProposta), todos = m.length > 1 && m.some((i) => !i.usaHoje);
      const usar = (itens, hoje) => { itens.forEach((i) => { i.usaHoje = hoje; i.preco = hoje ? i.precoHoje : i.precoProposta; }); dizer(listaMudou().trim()); pintarItens(); pintarOrigem(); };
      origem.replaceChildren(...[el('b', {}, 'Veio da proposta ' + o.numero),
        o.fora.length > 0 && el('p', { class: 't2-alerta' }, 'Ficou de fora, porque não tem cadastro de produto no Bling: ' + o.fora.join('; ') + '.'),
        o.extra > 0 && el('p', { class: 't2-alerta' }, 'A proposta soma ' + reais(o.extra) + ' além dos produtos (frete ou outra despesa). Esse valor não entrou na venda.'),
        m.length > 0 && el('p', {}, m.length === 1 ? 'Um produto tem outro preço hoje:' : m.length + ' produtos têm outro preço hoje:'),
        m.length > 0 && el('ul', {}, m.map((i) => el('li', {}, el('span', {}, i.nome),
          el('span', { class: 't2-modos', role: 'group', 'aria-label': 'Preço de ' + i.nome },
            el('button', { type: 'button', 'aria-pressed': String(!i.usaHoje), onclick: () => usar([i], false) }, 'Proposta ' + reais(i.precoProposta)),
            el('button', { type: 'button', 'aria-pressed': String(!!i.usaHoje), onclick: () => usar([i], true) }, 'Hoje ' + reais(i.precoHoje)))))),
        todos && el('button', { type: 'button', class: 't2-link', onclick: () => usar(m, true) }, 'Usar o preço de hoje em todos')].filter(Boolean));
    }

    // ---------- desconto: recolhido em cima do total ----------
    function mostrarDesconto(sim) { descontoAberto = sim; lado.hidden = !sim; }
    abrirDesconto = (sim) => {
      if (!venda.itens.length) return;
      mostrarDesconto(sim === undefined ? !descontoAberto : sim); app.mudou();
      if (descontoAberto) { desc.focus(); desc.select(); }
    };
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
      contas.textContent = !msg && t.desconto ? 'Desconto de ' + numero(t.desconto * 100 / t.subtotal) + '% na compra inteira' : '';
    }

    if (venda.desconto.valor > 0) desc.value = semPonto(modo === 'pct' ? venda.desconto.valor : (venda.desconto.valor / 100).toFixed(2));
    else if (venda.desconto.valor < 0) venda.desconto = { tipo: 'valor', valor: 0 };
    pintarItens(); pintarContas(); pintarOrigem(); mostrarUltimos(); busca.focus(); conferirPrecos();
  }

  AE.tela({
    id: 'produtos', titulo: 'Produtos',
    rotulo: (venda) => (venda.tipo === 'orcamento' ? 'Ir para a proposta' : 'Ir para o pagamento'),
    montar, validar, desmontar() { parar(); },
    abrirDesconto: (sim) => abrirDesconto(sim), descontoAberto: () => descontoAberto,
    mostrar(foco) { if (foco === '#t2-desc') abrirDesconto(true); },
    segura: () => (esperando ? 'Espere um instante: o preço ainda está chegando do Bling.' : ''),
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
    if (venda.pedido) return []; // já está no Bling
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
      else if (r > d + TROCO_MAXIMO) falta('Confira o valor que o cliente entregou: o troco daria ' + reais(r - d) + '.', '#t3-recebido', 'pagamento');
      else if (r < d) falta('O cliente vai dar menos do que ' + reais(d) + ' em dinheiro. Confira.', '#t3-recebido', 'pagamento');
    }
    return p;
  }

  // ---------- desenho ----------
  // depois de enviado: pergunta da NFC-e. nota: '' (não pediu), 'gerando', 'pronta', 'existe' (já tinha), 'ncm' (falta NCM em algum produto; nada foi finalizado), 'erro' (o Bling recusou), 'duvida' (não respondeu)
  let redesenhar = () => {};
  function perguntaNota(raiz, venda, bling, app) {
    const p = venda.pedido, dito = String(p.recado || '').replace(/<[^>]*>/g, '').trim(), motivo = dito && !/[.!?]$/.test(dito) ? dito + '.' : dito;
    if (p.nota === 'gerando' && !gerando) { p.nota = 'duvida'; p.recado = 'A tela foi fechada enquanto a nota era gerada.'; perguntaNota(raiz, venda, bling, app); return; }
    async function gerar() {
      if (gerando) return;
      gerando = true; p.nota = 'gerando'; app.avisar(''); app.mudou(); redesenhar();
      let n;
      try { n = await bling.gerarNota(venda); } catch (e) { n = { nota: e && e.incerto ? 'duvida' : 'erro', recado: (e && e.message) || 'O Bling não respondeu.', finalizado: Boolean(e && e.finalizado) }; }
      gerando = false; Object.assign(p, n);
      if (app.venda === venda) app.mudou();
      redesenhar();
      if (app.venda === venda && p.nota === 'pronta' && !p.obs && !p.alerta) app.avancar(); // deu tudo certo: volta sozinha para o início
    }
    // grava o NCM no cadastro de cada produto e só então pede a nota
    async function corrigir() {
      if (gerando) return;
      const campos = [...raiz.querySelectorAll('.t3-ncm input')];
      p.faltam.forEach((f, i) => { f.ncm = campos[i].value.replace(/\D/g, ''); });
      const ruim = p.faltam.findIndex((f) => !/^\d{8}$/.test(f.ncm) || /^0+$/.test(f.ncm));
      if (ruim >= 0) { app.avisar('O NCM tem 8 números. Confira: ' + p.faltam[ruim].nome + '.'); campos[ruim].focus(); return; }
      gerando = true; p.nota = 'gerando'; app.avisar(''); app.mudou(); redesenhar();
      try { while (p.faltam.length) { await bling.gravarNcm(p.faltam[0].id, p.faltam[0].ncm); p.faltam.shift(); } } catch (e) { p.nota = 'ncm'; p.recado = 'Não gravei o NCM de ' + p.faltam[0].nome + '. ' + ((e && e.message) || 'O Bling não respondeu.'); }
      gerando = false;
      if (p.nota === 'ncm') { if (app.venda === venda) app.mudou(); redesenhar(); return; }
      p.recado = ''; await gerar();
    }
    const titulo = { '': 'Pedido ' + p.numero + ' enviado para o caixa', gerando: 'Gerando a NFC-e…', ncm: 'Falta o NCM para gerar a NFC-e', pronta: 'NFC-e autorizada', existe: 'O pedido já tem NFC-e', erro: 'A NFC-e não saiu', duvida: 'Não sei se a NFC-e saiu' }[p.nota];
    const texto = { '': 'Quer gerar a NFC-e agora? Ao gerar, a venda é finalizada no Bling e a nota sai na impressora do caixa.', gerando: 'Não feche a página.',
      ncm: 'Sem o NCM a nota é recusada. Confira o número abaixo: ele fica gravado no cadastro do produto e vale para as próximas vendas. A venda ainda não foi finalizada.',
      pronta: (p.obs ? '' : 'O caixa imprime a nota do pedido ' + p.numero + ' sozinho. ') + 'Falta só receber do cliente.',
      existe: 'Não gerei outra. Veja com o caixa se ela foi autorizada e impressa.',
      erro: motivo + (p.finalizado ? ' A venda já foi finalizada: veja a nota em Vendas > NFC-e antes de tentar de novo.' : ' O pedido ' + p.numero + ' continua em aberto na lista do caixa.'),
      duvida: motivo + ' Clique em Conferir: se a nota já existir, a tela não gera outra.' }[p.nota];
    const total = reais(totais(venda).total), formas = venda.pagamento.parcelas.map((x) => x.forma.nome + ' ' + reais(x.valor) + (x.vezes > 1 ? ' em ' + x.vezes + 'x' : '')).join(' + ');
    const botao = (t, f, ok) => el('button', { type: 'button', class: ok ? 'ae-ok' : '', onclick: f }, t);
    const tentar = !(p.nota === 'erro' && p.finalizado);
    raiz.append(el('div', { class: 't3 ae-duas' }, el('div', { class: 'ae-esq' }, el('section', { class: 'tp-pronta', id: 't3-nota', role: 'status', tabIndex: -1 }, el('h2', {}, titulo),
      p.alerta && el('p', {}, el('strong', {}, p.alerta)), p.obs && el('p', {}, el('strong', {}, p.obs)), p.nota === 'ncm' && motivo && el('p', {}, el('strong', {}, motivo)), el('p', {}, texto),
      p.nota === 'ncm' && el('div', { class: 't3-ncm' }, p.faltam.map((f, i) => el('label', {}, el('strong', {}, f.nome),
        el('input', { type: 'text', id: 't3-ncm-' + i, inputMode: 'numeric', maxLength: 10, placeholder: '0000.00.00', autocomplete: 'off', value: f.ncm ? f.ncm.replace(/\D/g, '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3') : '', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); corrigir(); } } }),
        el('span', {}, f.de || 'Não achei produto parecido com NCM. Digite os 8 números.')))),
      el('p', {}, 'Total: ', el('strong', {}, total), ' · ' + formas),
      !['gerando', 'pronta', 'existe'].includes(p.nota) && el('div', { class: 'tp-botoes' }, tentar && botao({ '': 'Gerar NFC-e', ncm: 'Gravar o NCM e gerar NFC-e', erro: 'Tentar de novo', duvida: 'Conferir' }[p.nota], p.nota === 'ncm' ? corrigir : gerar, true), (!p.nota || p.nota === 'ncm') && botao('Não, o caixa resolve', () => app.avancar())))), AE.tabela(venda)));
    // o foco fica no quadro, e não no botão: um Enter a mais, ou o leitor, nunca pode emitir uma nota
    setTimeout(() => { const b = raiz.querySelector('.t3-ncm input') || raiz.querySelector('#t3-nota'); if (b) b.focus(); }, 0);
  }
  const presa = (venda, limpar) => { const p = venda.pedido; return !p ? '' : p.nota === 'gerando' ? 'Espere o Bling terminar a nota.' : limpar ? '' : 'O pedido ' + p.numero + ' já está no Bling. Clique em Próximo cliente. Para mudar esta venda, peça ao caixa.'; };
  let gerando = false;
  let formas = null, vez = 0; // vez: descarta a resposta de uma tela que já foi fechada
  const CEDULAS = [500, 1000, 2000, 5000, 10000, 20000], TROCO_MAXIMO = 100000, PRAZOS = [15, 30, 45, 60];
  // o valor certo e as próximas quantias que o cliente costuma entregar
  const quantias = (d) => [...new Set(CEDULAS.map((n) => Math.ceil(d / n) * n).filter((c) => c > d))].sort((a, b) => a - b).slice(0, 4);
  function montar(raiz, venda, bling, app) {
    const minha = ++vez;
    redesenhar = () => { if (minha === vez) { raiz.replaceChildren(); montar(raiz, venda, bling, app); } };
    if (venda.pedido) { perguntaNota(raiz, venda, bling, app); return undefined; }
    let dividindo = false, erroLista = '';
    if (!venda.pagamento) venda.pagamento = { parcelas: [], recebidoDinheiro: null, prazoConfirmado: false };
    const pg = venda.pagamento;
    const pagar = el('div', { class: 't3-pagar' });
    raiz.append(el('div', { class: 't3 ae-duas' }, el('div', { class: 'ae-esq' }, pagar), AE.tabela(venda)));

    const mudou = () => { app.avisar(''); app.mudou(); };
    function focar(sel) { const e = pagar.querySelector(sel); if (e) { e.focus(); if (e.select) e.select(); } }
    const seguir = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!validar(venda).length) document.getElementById('ae-avancar').focus(); } };

    // tecla 1, 2, 3… escolhe a forma. O leitor de código também digita números, só que todos em seguida:
    // a tecla vale se veio sozinha, sem outra nos 60 ms antes nem nos 60 ms depois
    let ultima = -1e9, tempo = 0;
    document.addEventListener('keydown', function tecla(e) {
      if (minha !== vez || !raiz.isConnected) { document.removeEventListener('keydown', tecla, true); return; }
      const junto = e.timeStamp - ultima < 60; ultima = e.timeStamp; clearTimeout(tempo);
      if (junto || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !/^[1-9]$/.test(e.key) || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      const b = pagar.querySelector('[data-tecla="' + e.key + '"]');
      if (!b || b.disabled || venda.gravando || AE.tampada()) return;
      tempo = setTimeout(() => { if (minha === vez && b.isConnected && !venda.gravando) b.click(); }, 60);
    }, true);

    function escolher(f) {
      const l = pg.parcelas, ja = l.some((x) => String(x.forma.id) === String(f.id));
      if (dividindo) {
        if (ja) return;
        l[l.length - 1].valor = null;
        l.push(novaParcela(f, 0)); pg.recebidoDinheiro = null; // o que ele entregou era para o total
        dividindo = false; fecharConta(venda); mudou(); desenhar(); focar('#t3-valor-' + (l.length - 2));
        return;
      }
      const t = tipoForma(f.nome), onde = t === 'prazo' ? '#t3-dias-0' : t === 'dinheiro' ? '#t3-recebido' : '.t3-formas [aria-pressed="true"]';
      if (ja) { focar(onde); return; } // Enter do leitor em cima do botão não apaga nada
      pg.parcelas = [novaParcela(f, totais(venda).total)];
      pg.recebidoDinheiro = null; pg.prazoConfirmado = false;
      mudou(); desenhar(); focar(onde);
    }
    function tirar(i) {
      pg.parcelas.splice(i, 1); dividindo = false; fecharConta(venda);
      pg.recebidoDinheiro = null;
      if (!pg.parcelas.some((x) => tipo(x) === 'prazo')) pg.prazoConfirmado = false;
      mudou(); desenhar(); focar('button');
    }
    // atualiza o que é calculado sem recriar o campo em que a pessoa está digitando
    function recalcular() {
      const l = pg.parcelas, u = pagar.querySelector('#t3-valor-' + (l.length - 1));
      if (u && l.length > 1) u.value = l[l.length - 1].valor > 0 ? paraCampo(l[l.length - 1].valor) : '0,00';
      l.forEach((x, i) => { const c = pagar.querySelector('#t3-vezes-' + i); if (c) c.replaceWith(vezes(x, i)); });
      pintarTroco();
    }
    function pintarTroco() {
      const t = pagar.querySelector('.t3-troco'), n = pagar.querySelector('.t3-notas'); if (!t) return;
      const d = emDinheiro(pg), r = pg.recebidoDinheiro, falta = Number.isInteger(r) && r < d;
      t.hidden = !(d > 0 && Number.isInteger(r)); t.classList.toggle('falta', falta);
      t.replaceChildren(el('span', {}, falta ? 'Ainda falta' : 'Troco'), ' ', el('b', {}, t.hidden ? '' : reais(Math.abs(r - d))));
      const por = (v) => () => { pg.recebidoDinheiro = v; pagar.querySelector('#t3-recebido').value = paraCampo(v); pintarTroco(); mudou(); document.getElementById('ae-avancar').focus(); };
      const nota = (v, texto) => el('button', { type: 'button', 'aria-pressed': String(r === v), onclick: por(v) }, texto || reais(v));
      n.replaceChildren(...(d > 0 ? [nota(d, 'Valor certo'), ...quantias(d).map((v) => nota(v))] : []));
    }
    const campo = (nome, ctrl) => el('label', { class: 'ae-campo t3-campo' }, nome, ctrl);
    const vezes = (x, i) => el('div', { class: 't3-op t3-vezes', id: 't3-vezes-' + i, role: 'group', 'aria-label': 'Em quantas vezes', tabIndex: -1 }, Array.from({ length: MAX_VEZES }, (_, n) => el('button', { type: 'button', 'data-vezes': String(n + 1), 'aria-pressed': String(x.vezes === n + 1),
      onclick: () => { x.vezes = n + 1; mudou(); recalcular(); focar('#t3-vezes-' + i + ' [aria-pressed="true"]'); } }, n ? (n + 1) + 'x' : 'À vista', n > 0 && x.valor > 0 && el('small', {}, reais(Math.round(x.valor / (n + 1)))))));
    function parcela(x, i) {
      const l = pg.parcelas, t = tipo(x), partes = [], varias = l.length > 1;
      if (varias) {
        const ultimaParte = i === l.length - 1;
        partes.push(el('div', { class: 't3-linha' }, el('strong', {}, x.forma.nome),
          campo(ultimaParte ? 'O que falta' : 'Valor', el('input', { id: 't3-valor-' + i, inputMode: 'decimal', autocomplete: 'off', placeholder: '0,00', readOnly: ultimaParte, value: paraCampo(x.valor), onkeydown: seguir,
            oninput: (e) => { x.valor = lerValor(e.target.value); fecharConta(venda); recalcular(); mudou(); } })),
          el('button', { type: 'button', 'aria-label': 'Tirar ' + x.forma.nome, onclick: () => tirar(i) }, 'Tirar')));
      }
      if (t === 'credito') partes.push(el('h3', {}, 'Em quantas vezes?'), vezes(x, i));
      if (t === 'prazo') {
        const dias = el('input', { id: 't3-dias-' + i, inputMode: 'numeric', autocomplete: 'off', placeholder: '30', value: x.dias ? String(x.dias) : '', onkeydown: seguir,
          oninput: (e) => { const v = e.target.value.trim(); x.dias = /^\d+$/.test(v) ? Number(v) : null; marcar(); mudou(); } });
        const atalhos = PRAZOS.map((d) => el('button', { type: 'button', 'data-dias': String(d), onclick: () => { x.dias = d; dias.value = String(d); marcar(); mudou(); } }, d + ' dias'));
        const marcar = () => atalhos.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.dias) === x.dias)));
        marcar(); partes.push(el('div', { class: 't3-op t3-prazos' }, campo('Vence em quantos dias', dias), atalhos));
      }
      return partes.length ? el('div', { class: 't3-parte' }, partes) : null;
    }
    function desenhar() {
      const l = pg.parcelas, partes = [el('h2', {}, dividindo ? 'Qual é a outra forma?' : 'Como o cliente vai pagar?')];
      if (erroLista) partes.push(el('p', {}, erroLista), el('button', { type: 'button', onclick: carregar }, 'Tentar de novo'));
      else if (!formas) partes.push(el('p', { class: 'ae-dica' }, 'Buscando as formas de pagamento no Bling…'));
      else if (l.length < 2 || dividindo) {
        partes.push(el('div', { class: 'ae-opcoes t3-formas' }, formas.map((f, i) => {
          const usada = l.some((x) => String(x.forma.id) === String(f.id)), dica = DICA[tipoForma(f.nome)];
          return el('button', { type: 'button', 'data-tecla': i < 9 ? String(i + 1) : null, 'aria-pressed': String(usada), disabled: dividindo && usada, onclick: () => escolher(f) }, f.nome, i < 9 && el('kbd', { title: 'Tecla ' + (i + 1) }, String(i + 1)), dica && el('small', {}, dica));
        })));
      }
      l.forEach((x, i) => partes.push(parcela(x, i)));
      if (emDinheiro(pg) || l.some((x) => tipo(x) === 'dinheiro')) {
        partes.push(el('div', { class: 't3-parte t3-dinheiro' }, el('div', { class: 't3-op' },
          campo('Quanto o cliente entregou? (opcional)', el('input', { id: 't3-recebido', inputMode: 'decimal', autocomplete: 'off', placeholder: '0,00', value: paraCampo(pg.recebidoDinheiro), onkeydown: seguir,
            oninput: (e) => { pg.recebidoDinheiro = lerValor(e.target.value); pintarTroco(); mudou(); } })), el('div', { class: 't3-op t3-notas' })),
          el('p', { class: 't3-troco', 'aria-live': 'polite', hidden: true })));
      }
      if (l.some((x) => tipo(x) === 'prazo')) {
        partes.push(el('label', { class: 't3-check' }, el('input', { type: 'checkbox', id: 't3-prazo', checked: !!pg.prazoConfirmado, onchange: (e) => { pg.prazoConfirmado = e.target.checked; mudou(); } }), 'O cliente já fez pelo menos 2 compras na loja'));
      }
      if (dividindo) partes.push(el('button', { type: 'button', onclick: () => { dividindo = false; desenhar(); focar('button'); } }, 'Não dividir'));
      else if (formas && l.length && l.length < formas.length) partes.push(el('button', { type: 'button', class: 't3-dividir', onclick: () => { dividindo = true; desenhar(); focar('.t3-formas button:not(:disabled)'); } }, 'Dividir com outra forma'));
      pagar.replaceChildren(...partes.filter(Boolean)); pintarTroco();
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
  const textoEnviado = (p) => 'Pedido ' + p.numero + ' enviado para o caixa.' + (p.alerta ? ' ' + p.alerta : '');
  // com o número interno do pedido dá para perguntar da nota; sem ele, termina como antes
  function enviado(venda, bling, r) {
    AE.lembrarProdutos(venda);
    if (!r.id || !bling.gerarNota) return { ok: true, numero: r.numero, msg: textoEnviado(r) };
    venda.pedido = { id: r.id, numero: r.numero, alerta: r.alerta || '', nota: '' };
    setTimeout(redesenhar, 0);
    return { ok: true, ficar: true, numero: r.numero };
  }
  const SEM_CONFIRMACAO = 'O Bling não confirmou se salvou. Olhe a lista de pedidos do caixa antes de clicar em enviar de novo.';

  async function concluir(venda, bling) {
    if (venda.pedido && gerando) return { ok: false, msg: 'Espere o Bling terminar a nota.' };
    if (venda.pedido) return { ok: true, numero: venda.pedido.numero, msg: venda.pedido.nota === 'pronta' ? 'NFC-e do pedido ' + venda.pedido.numero + ' autorizada. O caixa imprime a nota.' : textoEnviado(venda.pedido) };
    if (validar(venda).length) return { ok: false, msg: validar(venda)[0].msg, ajuda: 'pagamento' };
    if (duvida && bling.procurarPedido) { // a tentativa anterior ficou no ar: primeiro procura, não grava por cima
      const mesma = duvida === impressao(venda);
      let achou;
      try { achou = await comLimite(bling.procurarPedido(venda), LIMITE.procurar); } catch (e) { return { ok: false, msg: SEM_CONFIRMACAO, ajuda: 'nao-confirmou' }; }
      if (achou && achou.numero) {
        duvida = '';
        if (mesma) return enviado(venda, bling, achou);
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
    return enviado(venda, bling, r);
  }

  AE.tela({ id: 'pagamento', titulo: 'Pagamento', rotulo: (v) => (v.pedido ? 'Próximo cliente' : 'Enviar para o caixa'), montar, validar, presa, terminou: (v) => !!v.pedido, desmontar() { vez++; }, concluir });
  AE.t3 = { tipoForma };
})();

// Tela da proposta comercial (só orçamento). Encaixe definido em ../../base/BASE.md. Salva por
// bling.salvarProposta, que devolve { id, numero }, e depois pergunta se é para imprimir
// (bling.imprimirProposta: a folha é a do próprio Bling).
(function () {
  'use strict';
  const VALIDADE_PADRAO = '7';
  const { el, reais } = AE;

  // Além dos campos da base, venda.proposta guarda, depois de salva, `numero`, `retrato` (o que foi salvo) e `impressa`.
  const vazia = () => ({ validadeDias: VALIDADE_PADRAO, observacao: '', pagamentoTexto: '' });
  const dados = (v) => Object.assign(vazia(), v.proposta);

  const dois = (n) => String(n).padStart(2, '0');
  const dataBR = (d) => dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + '/' + d.getFullYear();
  function validoAte(v, hoje = new Date()) { return dataBR(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + Number(dados(v).validadeDias))); }
  const qtd = (n) => String(n).replace('.', ',');

  // ---------- WhatsApp ----------

  function texto(v) {
    const p = dados(v), t = AE.totais(v);
    const l = ['*Proposta nº ' + p.numero + '* – América Elétrica', ''];
    v.itens.forEach((i) => l.push('• ' + qtd(i.qtd) + ' ' + i.unidade + ' ' + i.nome + ' – ' + reais(AE.linha(i))));
    l.push('');
    if (t.desconto) l.push('Produtos: ' + reais(t.subtotal), 'Desconto: ' + reais(t.desconto));
    l.push('*Total: ' + reais(t.total) + '*', 'Válido até ' + validoAte(v));
    if (p.pagamentoTexto.trim()) l.push('Pagamento: ' + p.pagamentoTexto.trim());
    if (p.observacao.trim()) l.push(p.observacao.trim());
    return l.join('\n');
  }

  // o que foi salvo; se a pessoa voltar e mudar algo, a proposta conta como nova e recebe outro número
  const retrato = (v) => { const p = dados(v); return JSON.stringify([v.vendedor, v.cliente, v.itens.map((i) => [i.idProduto, i.qtd, i.preco]), v.desconto, p.validadeDias, p.pagamentoTexto, p.observacao]); };
  const salva = (v) => Boolean(dados(v).numero) && dados(v).retrato === retrato(v);

  /** Número para o wa.me, ou '' se não parecer telefone brasileiro com DDD. */
  function whats(tel) {
    let n = String(tel || '').replace(/\D/g, '');
    if (n.startsWith('55') && n.length >= 12) n = n.slice(2);
    n = n.replace(/^0/, '');
    return n.length === 10 || n.length === 11 ? '55' + n : '';
  }

  // ---------- desenho ----------
  // no computador do caixa a impressora é a térmica: a folha A4 da proposta não sai ali
  const noCaixa = () => { try { return localStorage.getItem('ae-vigia-ligado') === '1' || localStorage.getItem('ae-pdv-perfil') === 'caixa'; } catch (e) { return false; } };
  AE.noCaixa = noCaixa;
  let onde = null, redesenhar = () => {}, volta = 0; // volta: depois de imprimir, a tela vai sozinha para o próximo cliente

  function resumo(v, app) {
    return el('section', {}, el('h2', {}, salva(v) ? 'O que foi salvo' : 'Confira o orçamento'),
      el('p', { class: 'tp-quem' }, 'Cliente: ', el('strong', {}, (v.cliente && v.cliente.nome) || 'não escolhido'), el('br'), 'Vendedor: ', el('strong', {}, (v.vendedor && v.vendedor.nome) || 'não escolhido')),
      !salva(v) && el('div', { class: 'tp-botoes' }, el('button', { type: 'button', onclick: () => app.irPara('inicio') }, 'Mudar vendedor ou cliente'), el('button', { type: 'button', onclick: () => app.irPara('produtos') }, 'Mudar produtos ou desconto')));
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
      el('p', { class: 'ae-dica' }, 'Ainda não está salvo. Ao salvar, a proposta vai para o Bling de verdade' + (noCaixa() ? '' : ' e a tela pergunta se é para imprimir') + '. Não passa no caixa e não emite nota.'));
  }

  function pergunta(v, app, bling) {
    const p = v.proposta;
    if (noCaixa()) return el('section', { class: 'tp-pronta', id: 'tp-pronta', role: 'status', tabIndex: -1 }, el('h2', {}, 'Proposta ' + p.numero + ' salva no Bling'),
      el('p', {}, 'O computador do caixa não imprime orçamento. Para imprimir, abra a proposta no Bling em um balcão.'),
      el('div', { class: 'tp-botoes' }, el('button', { type: 'button', id: 'tp-proximo', class: 'ae-ok', onclick: () => app.avancar() }, 'Próximo cliente')));
    const mandar = async () => {
      app.avisar(''); clearTimeout(volta);
      try { await bling.imprimirProposta(p); p.impressa = true; app.mudou(); redesenhar(); foco();
        volta = setTimeout(() => { if (onde && app.venda === v && salva(v)) app.avancar(); }, AE.proposta.voltaMs); } catch (e) { app.avisar((e && e.message) || 'Não consegui abrir a impressão. Tente de novo.'); }
    };
    return el('section', { class: 'tp-pronta', id: 'tp-pronta', role: 'status', tabIndex: -1 },
      el('h2', {}, 'Proposta ' + p.numero + ' salva no Bling'),
      el('p', {}, p.impressa ? 'A folha foi para a janela de impressão. Se não saiu, imprima de novo. A tela volta ao início sozinha em instantes.' : 'Deseja imprimir para o cliente?'),
      el('div', { class: 'tp-botoes' },
        el('button', { type: 'button', id: 'tp-imprimir', class: p.impressa ? '' : 'ae-ok', onclick: mandar }, p.impressa ? 'Imprimir de novo' : 'Sim, imprimir'),
        el('button', { type: 'button', id: 'tp-proximo', class: p.impressa ? 'ae-ok' : '', onclick: () => app.novaVenda() }, p.impressa ? 'Próximo cliente' : 'Não, próximo cliente')));
  }
  const foco = () => { const b = document.getElementById('tp-pronta'); if (b) b.focus(); };

  // ---------- encaixe ----------
  AE.tela({
    id: 'proposta', titulo: 'Orçamento',
    rotulo: (v) => (salva(v) ? 'Próximo cliente' : 'Salvar proposta'),
    montar(elemento, v, bling, app) {
      onde = elemento;
      v.proposta = dados(v);
      redesenhar = () => {
        if (!onde) return;
        onde.replaceChildren(el('div', { class: 'ae-duas' }, el('div', { class: 'ae-esq' }, salva(v) ? pergunta(v, app, bling) : [resumo(v, app), formulario(v, app)]), AE.tabela(v)));
      };
      redesenhar(); app.mudou(); if (salva(v)) foco();
    },
    validar(v) {
      const d = String(dados(v).validadeDias).trim();
      if (!/^\d+$/.test(d) || +d < 1 || +d > 365) return [{ msg: 'A validade precisa ser de 1 a 365 dias.', foco: '#tp-validadeDias', ajuda: 'orcamento' }];
      if (v.itens.some((i) => !(i.preco > 0) || !(i.qtd > 0)) || AE.totais(v).total <= 0) return [{ msg: 'Há produto sem preço ou sem quantidade, ou o desconto zerou o total. Arrume em Produtos.', ajuda: 'orcamento-mudar' }];
      return [];
    },
    terminou: (v) => salva(v),
    desmontar() { onde = null; clearTimeout(volta); },
    async concluir(v, bling, app) {
      const p = v.proposta;
      if (salva(v)) return { ok: true, msg: 'Proposta ' + p.numero + ' salva no Bling.' };
      if (!bling.salvarProposta) return { ok: false, msg: 'Salvar orçamento por aqui ainda não está ligado. Use a tela normal do Bling.' };
      const feito = await bling.salvarProposta(v);
      p.numero = feito.numero; p.idBling = feito.id; p.retrato = retrato(v); p.impressa = false;
      app.mudou(); redesenhar(); setTimeout(foco, 0);
      return { ok: true, ficar: true, numero: feito.numero };
    },
  });
  AE.proposta = { texto, whats, validoAte, voltaMs: 15000 };
})();

AE.secao = 'inicio';
AE.ajuda([
  { id: 'vendedor', titulo: 'Meu nome não aparece', alvo: '#t1-vendedor', passos: ['Digite só as 2 primeiras letras do nome, sem acento.', 'Espere a lista abrir e clique no seu nome.', 'Se aparecer "Nenhum vendedor com esse nome", chame o responsável. O cadastro de vendedor é feito no Bling.'] },
  { id: 'vendedor-errado', titulo: 'Marquei o vendedor errado', alvo: '#t1-vendedor', passos: ['Clique em Trocar, ao lado do nome.', 'Escolha o nome certo.'] },
  { id: 'cliente', titulo: 'Não acho o cliente', alvo: '#t1-cliente', passos: ['Procure pelo CPF ou CNPJ, que é mais certeiro que o nome.', 'Pelo nome, tente só o primeiro nome ou só o sobrenome.', 'Se não achar, o cadastro abre embaixo: escreva nome, celular e CPF. Ou marque Consumidor para não parar a venda, ou chame o responsável para cadastrar.'] },
  { id: 'consumidor', titulo: 'Quando marcar Consumidor', alvo: '#t1-cliente', passos: ['Marque Consumidor quando o cliente não quer se identificar.', 'Se ele quer CPF ou CNPJ na nota, clique em Identificar cliente.'] },
  { id: 'tipo', titulo: 'Venda ou só orçamento?', alvo: '#t1-tipo', passos: ['Marque Venda se o cliente vai levar e pagar agora.', 'Marque Só orçamento se ele quer apenas saber o preço. Nada é cobrado.', 'Marcou errado? Volte ao Início e troque. Os produtos continuam na tela.'] },
  { id: 'sem-resposta', titulo: 'Apareceu "O Bling não respondeu"', alvo: '#t1-vendedor', passos: ['Aperte Enter no campo para procurar de novo.', 'Se continuar, veja se a internet está funcionando.', 'Se o Bling pediu login, entre de novo e recomece a venda.'] },
]);

AE.secao = 'produtos';
AE.ajuda([
  { id: 'produto', titulo: 'Não acho o produto', alvo: '#t2-busca', passos: ['Digite só uma parte do nome, por exemplo "disjuntor 20". Os que têm estoque aparecem primeiro.', 'Não está na tela? Desça até o fim e clique em "Mais resultados", ou desmarque "Só com estoque".', 'Se não aparecer, digite o código da etiqueta.', 'Tente a marca, por exemplo "steck" ou "sil".', 'Não apareceu? Chame o responsável, porque pode faltar o cadastro. Não venda com o nome de outro produto.'] },
  { id: 'leitor', titulo: 'O leitor não funciona', alvo: '#t2-busca', passos: ['Clique no campo "Procurar produto".', 'Passe o leitor de novo. O produto entra sozinho na lista.', 'Se nada aparecer no campo, confira o cabo do leitor.', 'Se o número aparecer e o produto não, procure pelo nome.'] },
  { id: 'quantidade', titulo: 'Coloquei a quantidade errada', alvo: '.t2-item .t2-qtd', passos: ['Na lista da direita, use os botões − e + ao lado do produto.', 'Para quantidade grande, clique no número e digite.', 'Para metro quebrado, use vírgula: 2,5.', 'Para tirar o produto, clique em "Tirar". Tirou sem querer? Clique em "Desfazer".'] },
  { id: 'cabo', titulo: 'Cabo: por metro ou por rolo?', alvo: '.t2-item', passos: ['Olhe o preço do produto antes de colocar a quantidade.', 'Se o preço é de 1 metro, 100 metros é quantidade 100.', 'Se o preço é do rolo inteiro, 1 rolo é quantidade 1.', 'O nome "C/100 MTS" não garante que o preço é do rolo. Na dúvida, pergunte ao responsável.'] },
  { id: 'preco', titulo: 'O preço está errado ou zerado', alvo: '.t2-item', passos: ['O preço vem do cadastro do Bling e não muda nesta tela.', 'Chame o responsável para corrigir o cadastro.', 'Depois, tire o produto da lista e coloque de novo.', 'Não use o desconto para acertar preço errado.'] },
  { id: 'estoque', titulo: 'Apareceu "sem estoque"', alvo: '.t2-item', passos: ['O estoque do Bling pode estar desatualizado. Veja se o produto está na prateleira.', 'Está na mão? Pode vender. Avise o responsável para acertar o estoque.', 'Não está? Clique em "Ver parecidos", embaixo do nome do produto, para oferecer outro.'] },
  { id: 'desconto', titulo: 'Como dar desconto', alvo: '#ae-desconto', passos: ['Coloque todos os produtos primeiro.', 'Clique em "Dar desconto", em cima do total.', 'Para arredondar, use "Fechar por" e digite o valor final, por exemplo 100.', 'Para porcentagem, clique em "%". Para tirar um valor, clique em "R$".', 'Passou do máximo? Chame o gerente para liberar com a senha.', 'Para tirar o desconto, apague o número.'] },
  { id: 'gerente', titulo: 'Passou do desconto máximo', alvo: '#ae-desconto', passos: ['Diminua o desconto, ou chame o gerente.', 'Ele clica em "Liberar com a senha do gerente" e digita a senha.', 'A liberação vale só para esta venda.', 'Mudou produto, quantidade ou desconto? Precisa liberar de novo.'] },
]);

AE.secao = 'pagamento';
AE.ajuda([
  { id: 'pagamento', titulo: 'Qual forma de pagamento eu marco?', alvo: '.t3-formas', passos: [
    'Pergunte ao cliente: "Vai ser no dinheiro, no Pix, no débito ou no crédito?"',
    'Clique na forma certa, ou aperte o número dela no teclado. Ela fica preta, com a chave vermelha.',
    'No dinheiro, clique na quantia que o cliente entregou, ou digite, e veja o troco. Não é obrigatório.',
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
    'Deu erro de novo? Clique em "Mais opções", depois em "Tela normal do Bling", faça a venda por lá e avise o responsável.'] },
  { id: 'nao-confirmou', titulo: 'O Bling não confirmou se salvou', alvo: '#ae-avancar', passos: [
    'Peça para o caixa olhar se o pedido chegou.',
    'Clique em "Enviar para o caixa". A tela primeiro procura o pedido, para não duplicar.',
    'O caixa recebeu e a tela não achou? Não envie de novo. Chame o responsável.'] },
]);

AE.ajuda([
  { id: 'nota', titulo: 'Gerar a NFC-e ou deixar para o caixa?', alvo: '#t3-nota', passos: [
    'Confira o total e a forma de pagamento antes. Depois da nota, a venda não muda mais.',
    'Clique em "Gerar NFC-e". A nota sai na impressora do caixa.',
    'Se o cliente ainda está em dúvida, clique em "Não, o caixa resolve".',
    'O cliente desistiu depois da nota? Chame o responsável na hora para cancelar.'] },
]);

AE.secao = 'proposta';
AE.ajuda([
  { id: 'orcamento', titulo: 'O cliente só quer saber o preço', alvo: '#ae-avancar', passos: ['Confira os produtos, o total e a validade.', 'Clique em "Salvar proposta".', 'Escolha se quer imprimir.', 'Orçamento não passa no caixa e não emite nota.'] },
  { id: 'orcamento-mudar', titulo: 'Preciso mudar um produto, a quantidade ou o desconto', passos: ['Clique em "Mudar produtos ou desconto".', 'Arrume e siga em frente até a tela do orçamento.', 'A validade e a observação que você escreveu continuam guardadas.'] },
  { id: 'orcamento-whats', titulo: 'Quero imprimir o orçamento', passos: ['Salve o orçamento.', 'Clique em "Sim, imprimir".', 'Na janela que abre, escolha a impressora e confirme.', 'Se o papel não sair, clique em "Imprimir de novo".'] },
  { id: 'orcamento-errado', titulo: 'Salvei e vi um erro no orçamento', passos: ['Peça ao responsável para arrumar ou excluir a proposta no Bling.', 'Se for fazer outro, anote o número antigo para ele excluir.'] },
  { id: 'orcamento-duvida', titulo: 'Não sei se o orçamento foi salvo', passos: ['Abra Vendas > Propostas comerciais no Bling.', 'Procure pelo cliente e pelo valor.', 'Se estiver lá, não salve de novo: limpe o orçamento e siga.', 'Se não estiver, salve de novo.'] },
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
    { id: 'espera', titulo: 'O cliente foi buscar algo e chegou outro', alvo: '#ae-espera', passos: ['Clique em "Deixar em espera", embaixo. A tela fica livre para o próximo.', 'Para voltar, vá ao Início e clique na venda, em "Vendas em espera".', 'A tela confere os preços de novo e avisa se algum mudou.', 'Cabem até 5. Elas ficam só neste computador e somem no fim do dia.'] },
    { id: 'teclado', titulo: 'Usar só o teclado', passos: ['F9 é o botão grande da direita: segue para a próxima etapa.', 'F2 volta para a busca de produto. As setas andam na lista e Enter coloca o produto.', 'No pagamento, aperte o número que aparece na forma.', 'F1 abre esta ajuda.'] },
    { id: 'nao-chegou', titulo: 'Enviei e não apareceu no caixa', passos: ['Espere uns 10 segundos. O caixa procura pedidos novos sozinho.', 'Veja o número que apareceu na mensagem verde e peça para o caixa procurar por ele em "Buscar venda".', 'Não achou? Não lance de novo antes de conferir com o caixa, para não duplicar.'] },
    { id: 'desistiu', titulo: 'O cliente desistiu da compra', passos: ['Ainda não enviou? Clique em "Limpar venda", embaixo. Nada foi gravado no Bling.', 'Já enviou? Avise o caixa para excluir o pedido pelo número.'] },
    { id: 'travou', titulo: 'A tela travou ou ficou estranha', passos: ['Aperte F5. A venda que estava na tela volta sozinha.', 'Continua ruim? Clique em "Mais opções", depois em "Tela normal do Bling", e venda por lá. Depois avise o responsável.'] },
  ];
  const PASSEIO = {
    inicio: [['#t1-vendedor', 'Quem está vendendo', 'Digite 2 letras do seu nome e escolha na lista.'], ['#t1-cliente', 'Quem está comprando', 'Marque Consumidor, ou identifique o cliente se ele quer CPF ou CNPJ na nota.'], ['#t1-tipo', 'Venda ou só orçamento', 'Orçamento é para quem só quer saber o preço.'], ['#ae-avancar', 'Continuar', 'Se faltar alguma coisa, a tela avisa o que é.']],
    produtos: [['#t2-busca', 'Procure o produto', 'Digite parte do nome, o código, ou passe o leitor. Os que têm estoque aparecem primeiro.'], ['.t2-qtd', 'Quantidade', 'Ao colocar um produto, a tela pergunta quantas unidades. Para mudar depois, use − e +, ou digite. Para metro quebrado, use vírgula: 2,5.'], ['#ae-desconto', 'Desconto', 'Coloque depois de todos os produtos.'], ['#ae-avancar', 'Continuar', 'Confira o total, logo em cima do botão, antes de seguir.']],
    pagamento: [['.t3-formas', 'Forma de pagamento', 'Pergunte ao cliente e clique na forma certa, ou aperte o número dela. É obrigatório.'], ['.t3-dividir', 'Duas formas', 'Use quando o cliente paga uma parte de cada jeito.'], ['.ae-dir', 'Confira com o cliente', 'Leia os produtos e o total em voz alta.'], ['#ae-avancar', 'Enviar para o caixa', 'Só aqui a venda é gravada no Bling.']],
    proposta: [['.ae-dir', 'Confira o orçamento', 'Veja os produtos, o total e a validade.'], ['#ae-avancar', 'Salvar', 'Depois de salvar, a tela pergunta se é para imprimir.']],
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

// Visual da América: logotipo, lâmpadas que acendem a cada etapa, luminária da venda e comemoração do pedido enviado.
// Só lê a venda e a tela. Não altera a venda, não chama o Bling e não segura nenhum clique. Entra antes de AE.iniciar ser chamado.
(function () {
  'use strict';
  const { el } = AE;
  const NS = 'http://www.w3.org/2000/svg';
  const iniciar = AE.iniciar;

  AE.iniciar = function (onde, opcoes) {
    const app = iniciar(onde, opcoes);
    // enfeite nunca pode impedir uma venda: se algo falhar aqui, a tela segue sem ele
    try { vestir([...onde.querySelectorAll('.ae-app')].pop(), app); } catch (e) { console.warn('Visual da América:', e); }
    return app;
  };

  // desenho fixo do script, sem texto de cliente nem de produto
  function svg(classe, caixa, dentro) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('class', classe); s.setAttribute('viewBox', caixa); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = dentro;
    return s;
  }
  const emblema = () => el('span', { class: 'am-emb', 'aria-hidden': 'true' }, el('i'), el('i'));
  const lampada = () => svg('am-lampada', '0 0 420 360',
    '<defs><linearGradient id="am-cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD56B" stop-opacity=".8"/><stop offset="1" stop-color="#FFD56B" stop-opacity="0"/></linearGradient></defs>' +
    '<g class="balanca"><path class="c" d="M128 172H292L420 360H0Z"/><path d="M210 0V84" stroke="#232527" stroke-width="4"/><rect x="196" y="78" width="28" height="20" rx="4" fill="#232527"/>' +
    '<circle class="g" cx="210" cy="170" r="25"/><path d="M190 96H230C234 126 288 130 296 172H124C132 130 186 126 190 96Z" fill="#D8131A"/><path d="M124 166H296V175H124Z" fill="#A80D13"/></g>');
  const bulbo = () => svg('am-bulbo', '0 0 36 36',
    '<circle class="h" cx="18" cy="15" r="19"/><path class="v" d="M13 26C13 21 8.5 19 8.5 13A9.5 9.5 0 0 1 27.5 13C27.5 19 23 21 23 26Z"/><path d="M13.5 29.500H22.500M15 33H21" stroke="#A9AEB3" stroke-width="2.6"/>');
  const raios = () => el('div', { class: 'am-raios' }, Array.from({ length: 12 }, (_, i) => { const r = el('i'); r.style.setProperty('--r', i * 30 + 'deg'); return r; }));

  function vestir(caixa, app) {
    const anel = emblema(), cab = caixa.querySelector('.ae-cab');
    caixa.classList.add('am');
    cab.prepend(anel, el('span', { class: 'am-nome', role: 'img', 'aria-label': 'América Elétrica' }));
    const fases = [...cab.querySelectorAll('.ae-passos li')]; fases.forEach((li) => li.firstChild.prepend(bulbo()));

    let etapa = -1, total = null, luz = null, pronta = null, aviso = '', quantidades = null, fimFesta = 0, vazia = null, comemorado = '';
    const relogios = {};
    // liga uma classe pelo tempo de uma animação; chamar de novo recomeça
    function piscar(classe, ms) {
      clearTimeout(relogios[classe]); caixa.classList.remove(classe); void caixa.offsetWidth; caixa.classList.add(classe);
      relogios[classe] = setTimeout(() => caixa.classList.remove(classe), ms);
    }
    const marcar = (nome, valor) => { if (valor) caixa.dataset[nome] = valor; else delete caixa.dataset[nome]; };

    // o valor certo aparece na hora; só os algarismos que mudaram sobem
    function virarTotal() {
      const s = caixa.querySelector('.ae-total strong'); if (!s) return;
      const novo = s.textContent, velho = total; total = novo;
      if (velho === null || velho === novo) return;
      const d = novo.length - velho.length;
      s.replaceChildren(...[...novo].map((c, i) => (c !== velho[i - d] ? el('b', { class: 'am-d' }, c) : c)));
    }
    function clarearItens() {
      const agora = new Map(app.venda.itens.map((i) => [String(i.idProduto), i.qtd]));
      if (quantidades && AE.atual === 'produtos') {
        caixa.querySelectorAll('[data-qtd]').forEach((campo) => {
          const id = campo.dataset.qtd, linha = campo.closest('.t2-item');
          if (!(agora.get(id) > (quantidades.get(id) || 0)) || document.activeElement === campo) return;
          linha.classList.remove('am-novo'); void linha.offsetWidth; linha.classList.add('am-novo'); if (!quantidades.has(id)) linha.classList.add('am-entra');
        });
      }
      quantidades = agora;
    }
    function acenderLampada() {
      const v = app.venda, ligada = AE.atual !== 'inicio' || (!!v.vendedor && !!v.cliente), agora = !v.itens.length;
      caixa.querySelectorAll('.ae-vazio,.t2-vazio').forEach((p) => {
        if (!p.querySelector('.am-lampada')) p.prepend(lampada());
        const nome = AE.atual === 'inicio' && v.vendedor ? 'Boa venda, ' + String(v.vendedor.nome).trim().split(/\s+/)[0] + '!' : '';
        let oi = p.querySelector('.am-oi');
        if (!nome) { if (oi) oi.remove(); return; }
        if (!oi) { oi = el('span', { class: 'am-oi' }); p.querySelector('.am-lampada').after(oi); }
        if (oi.textContent !== nome) oi.textContent = nome;
      });
      if (luz === false && ligada && agora) piscar('am-acende', 1600);
      // primeiro produto: a luminária sobe e a lista já está pronta por baixo
      if (vazia && !agora && AE.atual === 'produtos') { const s = el('div', { class: 'am-sobe', 'aria-hidden': 'true' }, el('div', {}, lampada())); caixa.append(s); setTimeout(() => s.remove(), 340); }
      vazia = agora; marcar('vazia', agora ? '1' : '');
      luz = ligada; marcar('luz', ligada ? '1' : '');
    }
    function acabarFesta() { clearTimeout(fimFesta); fimFesta = 0; const f = caixa.querySelector('.am-festa'); if (f) f.remove(); }
    // ocupa só a lista vazia da direita: os campos da próxima venda já estão livres
    function festejar(texto) {
      acabarFesta();
      const lado = caixa.querySelector('.ae-dir'); if (!lado) return;
      const partes = /^(Pedido \S+|Orçamento nº \S+) (.+)$/.exec(texto) || /^(.+?)\. (.+)$/.exec(texto), resto = partes ? partes[2] : '';
      lado.prepend(el('div', { class: 'am-festa', 'aria-hidden': 'true' }, raios(), emblema(), el('strong', {}, partes ? partes[1] : texto), resto && el('span', {}, resto[0].toUpperCase() + resto.slice(1))));
      fimFesta = setTimeout(acabarFesta, 6000);
    }
    // o pedido ou a proposta acabou de ser gravado: o emblema comemora uma vez e fica
    function selarFim() {
      const f = caixa.querySelector('#t3-nota,#tp-pronta'); if (!f || f.querySelector('.am-selo')) return;
      const v = app.venda, qual = v.pedido ? 'v' + v.pedido.numero : 'p' + ((v.proposta && v.proposta.numero) || ''), nova = qual !== comemorado; comemorado = qual;
      f.prepend(el('div', { class: 'am-selo' + (nova ? ' am-chegou' : ''), 'aria-hidden': 'true' }, nova && raios(), emblema()));
    }
    function lerAviso() {
      const a = caixa.querySelector('.ae-aviso'), t = a.textContent;
      if (t === aviso) return;
      aviso = t;
      if (t && a.dataset.tipo === 'certo') festejar(t); else if (t && a.dataset.tipo === 'erro') piscar('am-treme', 340);
    }

    function atualizar() {
      const v = app.venda, n = fases.findIndex((a) => a.hasAttribute('aria-current'));
      const enviando = !!v.gravando, tela = AE.telas[AE.atual];
      const certa = enviando || !!(tela && tela.validar && !tela.validar(v).length), nivel = !certa ? '' : n === fases.length - 1 ? 'tudo' : 'etapa';
      if (n !== etapa) {
        if (etapa >= 0) piscar(n > etapa ? 'am-ida' : 'am-volta', 220);
        if (etapa >= 0) caixa.classList.remove(n > etapa ? 'am-volta' : 'am-ida');
        etapa = n; anel.firstChild.style.transform = 'rotate(' + n * 90 + 'deg)';
      }
      if (nivel && !pronta && pronta !== null) piscar('am-pronta-agora', 620);
      pronta = nivel; marcar('pronta', nivel); marcar('enviando', enviando ? '1' : '');
      virarTotal(); clarearItens(); acenderLampada(); lerAviso(); selarFim();
      if (fimFesta && (v.vendedor || AE.atual !== 'inicio')) acabarFesta();
    }
    // o que esta função muda na tela não pode chamá-la de novo
    const olho = new MutationObserver(rodar);
    function rodar() {
      try { atualizar(); } catch (e) { olho.disconnect(); console.warn('Visual da América:', e); return; }
      olho.takeRecords();
    }
    olho.observe(caixa, { childList: true, subtree: true, characterData: true });
    caixa.addEventListener('input', () => queueMicrotask(rodar)); // texto na busca muda o que falta sem redesenhar nada
    rodar();
  }
})();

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
  AE.raioX = baixar;
})();
// ---------- ligação real com o Bling: buscas, proposta e pedido ----------
// Usa os mesmos endereços que a tela do Frente de Caixa usa quando alguém digita. Não toca na venda aberta nem nos campos da página.
// Grava a proposta comercial e o pedido em aberto. Não finaliza venda, não recebe e não emite nota: isso é do caixa.
// As exceções são gerarNota (finaliza e emite a NFC-e, só depois do clique em "Gerar NFC-e") gravarNcm (preenche o NCM vazio de um produto, só depois do clique) e cadastrarCliente (cria o contato, só depois do clique).
(function () {
  'use strict';
  const LIMITE = 10000, GUARDAR = 60000; // preço e estoque valem por 1 minuto
  const LOGIN = 'O Bling pediu login de novo. Recarregue a página.';
  // eslint-disable-next-line no-undef
  const loja = () => (typeof store !== 'undefined' ? store : window.store);
  // o Bling manda alguns nomes com &amp; e parecidos
  const texto = (s) => { const t = String(s == null ? '' : s).trim(); return /&[#\w]+;/.test(t) ? new DOMParser().parseFromString(t.replace(/</g, '&lt;'), 'text/html').documentElement.textContent : t; };
  async function procurar(servico, termo, extra) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), LIMITE);
    try {
      const x = await fetch('services/' + servico + '.lookup.php?' + new URLSearchParams({ ...extra, term: termo }), { signal: c.signal, credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
      if (!x.ok) throw new Error('O Bling não respondeu.');
      let l; const corpo = await x.text();
      try { l = JSON.parse(corpo); } catch (e) { throw new Error(LOGIN); }
      if (!Array.isArray(l)) throw new Error(LOGIN);
      return l.filter((i) => i && Number(i.id) > 0);
    } catch (e) { throw e.name === 'AbortError' || e instanceof TypeError ? new Error('O Bling não respondeu.') : e; } finally { clearTimeout(t); }
  }
  const vistos = new Map();
  // preço da loja e estoque: a mesma consulta que o Bling faz quando o produto é escolhido
  function detalhes(id, denovo) {
    const g = vistos.get(id); if (!denovo && g && Date.now() - g.em < GUARDAR) return g.promessa;
    const promessa = new Promise((ok, erro) => {
      const t = setTimeout(() => erro(new Error('O Bling não respondeu.')), LIMITE), s = loja(), e = s.state, p = { id, idLoja: s.getConfigs().idLojaControleCaixa, idVenda: e.orderData.id, idDeposito: e.paymentInfo.idDeposito || 0 };
      if (e.priceList && e.priceList.enabled) p.idListaPreco = e.priceList.list.id;
      window.xajax_obterProdutoFrenteCaixa(p, (d) => { clearTimeout(t); if (d && d.nome && Number.isFinite(Number(d.preco))) ok(d); else erro(new Error('O Bling não mostrou o preço.')); });
    });
    vistos.set(id, { em: Date.now(), promessa });
    promessa.catch(() => vistos.delete(id));
    return promessa;
  }

  // ---------- proposta comercial: gravação real ----------
  // Mesmo endereço e mesmos campos que o botão Salvar de Vendas > Propostas comerciais usa.
  const RAIZ = (/^\/[ab]\//.test(location.pathname) ? location.pathname.slice(0, 2) : '') + '/Api/v3', API = RAIZ + '/propostas-comerciais', PDV = RAIZ + '/pdv';
  const chamar = (method, caminho, body, api) => new Promise((ok, erro) => {
    // eslint-disable-next-line no-undef
    if (typeof FetchAPI !== 'function') { erro(Object.assign(new Error('O Bling mudou e não deixou salvar por aqui. Use a tela normal do Bling.'), { nada: true })); return; }
    // eslint-disable-next-line no-undef
    FetchAPI({ url: (api || API) + caminho, settings: body ? { method, body } : { method } }).then((x) => ok(x.body), (x) => {
      const c = (x && x.body && (x.body.error || x.body)) || {}, f = c.fields, l = f ? (Array.isArray(f) ? f : Object.values(f)).map((i) => texto(i && (i.msg || i.message || i))).filter(Boolean) : [];
      const st = Number(x && x.status) || 0;
      erro(Object.assign(new Error(st === 401 ? LOGIN : l[0] || texto(c.description || c.message) || 'O Bling não respondeu.'), { nada: st >= 400 && st < 500 }));
    });
  });
  const br = (n, casas) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: casas || 2, useGrouping: false });
  const din = (c) => br(c / 100);
  async function consumidor() {
    const l = (await procurar('contatos', 'Consumidor Final')).filter((c) => texto(c.value || c.label).toLowerCase() === 'consumidor final');
    if (l.length !== 1) throw new Error('Não achei o cadastro "Consumidor Final" no Bling. Identifique o cliente para salvar.');
    return l[0].id;
  }
  // tentativa anterior sem resposta: a proposta pode ter sido gravada; procura antes de mandar outra
  async function achada(p, idContato, total) {
    const l = (await chamar('GET', '/list?pagina=1&limite=50')).data || [];
    return l.find((x) => Number(x.numeroProposta) >= p.tentativa && String(x.idContato) === String(idContato) && Math.round(Number(x.totalOrcamento) * 100) === total);
  }
  async function salvarProposta(v) {
    const p = v.proposta, t = AE.totais(v), idContato = v.cliente.tipo === 'consumidor' ? await consumidor() : v.cliente.id;
    if (p.tentativa) { const a = await achada(p, idContato, t.total); if (a) { delete p.tentativa; return { id: a.id, numero: String(a.numeroProposta).trim() }; } }
    const numero = Number((await chamar('GET', '/obter-sequencia')).data), hoje = new Date().toLocaleDateString('pt-BR');
    if (!(numero > 0)) throw new Error('O Bling não informou o número da proposta. Tente de novo.');
    const obs = [p.pagamentoTexto.trim() && 'Pagamento combinado: ' + p.pagamentoTexto.trim(), p.observacao.trim()].filter(Boolean).join('\n');
    const corpo = { id: '0', data: hoje, texto: '', condicao: '', total: din(t.total), desconto: din(t.desconto), totalProdutos: din(t.subtotal), observacoes: obs, contatoAc: '', validade: String(p.validadeDias).trim(),
      introducao: '', prazoEntrega: '', numero: String(numero), numeroManual: '0', totalTexto: '0,00', dataProximoContato: '', observacaoInterna: '', garantia: '', outrasDespesas: '0,00',
      assinatura_responsavel: 'Departamento de vendas', assinatura_saudacao: 'Atenciosamente,', exibe_cond_gerais: 'N', idListaPreco: '0', modelo: 'O', nome_modelo: '', tipo_cond_comerc: 'N', tipo_orcamento: 'T',
      totalICMS: '0,00', totalIPI: '0,00', txt_cond_comerc: '', versao: 'A', ultima_versao: '', contato: { id: String(idContato), nome: v.cliente.nome }, loja: { id: '0', unidadeNegocio: { id: '0' } }, vendedor: { id: String(v.vendedor.id) },
      itens: v.itens.map((i) => ({ produto: { id: String(i.idProduto), codigo: i.codigo, descricao: i.nome }, unidade: i.unidade, quantidade: br(i.qtd, 4), desconto: '0,00', valor: din(i.preco), valorTotal: din(AE.linha(i)), descricaoDetalhada: '', precoLista: din(i.preco), aliquotaIPI: '0,00' })),
      parcelas: [], transporte: { contato: { id: 0, nome: '' }, freteModalidade: 0, frete: 0, quantidadeVolumes: 0, pesoBruto: 0, prazoEntrega: 0, etiqueta: '', volumes: [] }, anexos: { anexos: [] } };
    p.tentativa = numero;
    let r;
    try { r = await chamar('POST', '', corpo); } catch (e) { if (e.nada) { delete p.tentativa; throw e; } throw new Error('O Bling não confirmou. Clique em Salvar de novo: antes de gravar, a tela confere se a proposta já está lá.'); }
    AE.ultimaProposta = r;
    const d = (r && r.data) || r || {}, id = Number(d.id || d.idOrcamento || d.idProposta) || Number(((await achada(p, idContato, t.total)) || {}).id);
    if (!id) throw new Error('A proposta foi enviada, mas não achei o número dela. Confira em Propostas comerciais.');
    const g = (await chamar('GET', '/' + id)).data;
    delete p.tentativa;
    return { id: String(id), numero: String(g.numero).trim() };
  }
  // a página de impressão do Bling abre a janela de imprimir sozinha
  function imprimirProposta(p) {
    return new Promise((ok, erro) => {
      const velho = document.getElementById('ae-folha'); if (velho) velho.remove();
      const q = AE.el('iframe', { id: 'ae-folha', name: 'ae-folha', title: 'Folha da proposta', 'aria-hidden': 'true', tabIndex: -1 });
      q.style.cssText = 'position:fixed;left:-3000px;top:0;width:1000px;height:1200px;border:0';
      const f = AE.el('form', { method: 'post', action: 'relatorios/orcamento.impressao.php', target: 'ae-folha', hidden: true },
        AE.el('input', { type: 'hidden', name: 'idOrcamento', value: p.idBling }), AE.el('input', { type: 'hidden', name: 'imprimeOrdem', value: 'I' }));
      const t = setTimeout(() => erro(new Error('O Bling não abriu a folha. Tente de novo.')), 20000);
      document.body.append(q, f);
      q.onload = () => {
        let d; try { d = q.contentDocument; } catch (e) { /* outra página */ }
        if (d && d.URL === 'about:blank') return;
        clearTimeout(t); f.remove();
        if (d && d.getElementById('slot_orcamento')) ok(); else erro(new Error(LOGIN));
      };
      f.submit();
    });
  }

  // ---------- pedido para o caixa: gravação real ----------
  // Mesmo endereço e mesmos campos que a tela do Frente de Caixa usa para guardar a venda "em aberto", que é a lista que o caixa vê.
  // A venda aberta na tela normal, por baixo, não é lida nem alterada.
  let preparo = null, antes = null; // preparo: cadastro do cliente e dos produtos; antes: pedidos que já estavam abertos na tentativa sem resposta
  const cfg = () => loja().getConfigs();
  const VAZIO = { bairro: '', celular: '', cep: '', cidade: '', clienteDesde: '', cpf_cnpj: '', codigo: '', complemento: '', condicaoPagamento: '', contatosPessoa: [], contribuinte: 9, dataAlteracao: '', dataInclusao: '', dataNascimento: '', email: '', email_nfe: '', endereco: '', fantasia: '', fone: '',
    idCategoria: 0, idMunicipio: 0, idPais: 0, idVendedor: 0, ie: '', informacoesContato: '', limiteCredito: 0, nomePais: '', nomeVendedor: '', numero: '', obs: '', rg: '', sexo: '', site: '', situacao: '', tiposContato: [], uf: '', vendedor: { id: 0, nome: '' },
    dadosFinanceiro: { lancamentosAtrasados: false, saldoFichaFinanceira: 0, saldoFuturoFichaFinanceira: 0, restante: 0 } };
  // o Bling regrava o cadastro junto com o pedido: o do cliente vai completo, como ele mesmo devolve, para não apagar nada
  async function contato(v) {
    if (v.cliente.tipo === 'consumidor') {
      const c = cfg().consumidorFinal, id = Number(c && c.id);
      if (!id) throw new Error('Não achei o cadastro "Consumidor Final" no Bling. Identifique o cliente.');
      return { ...VAZIO, id, nome: 'Consumidor Final', tipo: 'F' };
    }
    // eslint-disable-next-line no-undef
    const fc = frenteCaixa, x = await fc.getDadosContato(v.cliente.id), d = x && ((x.body && x.body.data) || x.data);
    if (!d || String(d.id) !== String(v.cliente.id)) throw new Error('O Bling não abriu o cadastro do cliente.');
    return { ...d, tipo: { 'Pessoa Jurídica': 'J', Estrangeiro: 'E' }[d.tipo] || 'F', dadosFinanceiro: await fc.getContactFinancialData(v.cliente.id) };
  }
  async function lancarInicio(v) {
    preparo = null;
    const c = cfg();
    if (!Number(c.idControleCaixa) || !Number(c.idLojaControleCaixa)) throw new Error('O Bling não mostrou um caixa aberto. Recarregue a página e confira o caixa.');
    preparo = { contato: await contato(v), itens: [] };
  }
  async function lancarItens(v) {
    const itens = [];
    for (const i of v.itens) { // um por vez: o Bling não responde vários juntos
      const d = await detalhes(i.idProduto);
      itens.push({ id: 0, quantidade: String(i.qtd), valor: us(i.preco), dataCriacao: d.dataHoraAtual || '', desconto: '0.00', descricaoDetalhada: d.informacoesAdicionais || '', obs: '', unidade: d.unidade || i.unidade,
        produto: { id: String(i.idProduto), idLinhaProduto: d.idLinhaProduto, precoLista: String(Number(d.preco)), codigo: d.codigo, descricao: d.nome, formato: d.formatoProduto, precoOriginal: d.precoOriginal || '', precoLoja: d.precoLoja || '', gtin: d.gtin, gtinEmbalagem: d.gtinEmbalagem, localizacao: d.localizacao } });
    }
    preparo.itens = itens;
  }
  const us = (cent) => (cent / 100).toFixed(2);
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const maisDias = (h, n) => new Date(h.getFullYear(), h.getMonth(), h.getDate() + n);
  const maisMeses = (h, n) => new Date(h.getFullYear(), h.getMonth() + n, Math.min(h.getDate(), new Date(h.getFullYear(), h.getMonth() + n + 1, 0).getDate())); // 29/12 + 2 = 28/02
  // vencimentos como a loja já grava: débito no dia; dinheiro, Pix e crédito à vista no dia seguinte; crédito parcelado mês a mês
  function parcelas(v, hoje) {
    return v.pagamento.parcelas.flatMap((p) => {
      const t = AE.t3.tipoForma(p.forma.nome), n = t === 'credito' ? p.vezes : 1, base = Math.floor(p.valor / n);
      return Array.from({ length: n }, (_, k) => ({ id: 0, valor: (base + (k === n - 1 ? p.valor - base * n : 0)) / 100, valorPago: 0, obs: '', formaPagamento: { id: String(p.forma.id) },
        dataVencimento: iso(n > 1 ? maisMeses(hoje, k + 1) : maisDias(hoje, t === 'prazo' ? p.dias : t === 'debito' ? 0 : 1)) }));
    });
  }
  function recado(v) {
    const r = v.pagamento.recebidoDinheiro, d = v.pagamento.parcelas.filter((p) => AE.t3.tipoForma(p.forma.nome) === 'dinheiro').reduce((s, p) => s + p.valor, 0);
    return d && Number.isInteger(r) && r > d ? 'Cliente vai dar ' + AE.reais(r) + ' em dinheiro. Troco: ' + AE.reais(r - d) + '.' : '';
  }
  const abertos = async () => { const c = cfg(), l = (await chamar('GET', '/list/open?' + new URLSearchParams({ idControleCaixa: c.idControleCaixa, idLoja: c.idLojaControleCaixa, idVendedor: (c.vendedor && c.vendedor.id) || 0, numeroMesa: 0 }), null, PDV)).data; return Array.isArray(l) ? l : Object.values(l || {}); };
  const confere = (g, v) => { const total = Math.round(Number(g.total) * 100), certo = AE.totais(v).total; return total === certo && g.itens.length === v.itens.length ? '' : 'Atenção: no Bling o pedido ficou com ' + g.itens.length + ' produto(s) e total de ' + AE.reais(total) + '. Confira com o caixa.'; };
  function montarPedido(v) {
    const c = cfg(), s = loja().state, t = AE.totais(v), hoje = new Date(), dia = iso(hoje), k = preparo;
    if (!k || k.itens.length !== v.itens.length) throw new Error('Faltou preparar os produtos. Clique de novo.');
    return { data: dia, dataSaida: dia, dataPrevista: '', id: 0, idMagento: 0, numero: '', tipoOrigem: null, primeiraCompra: null, idCategoria: Number(k.contato.idCategoria) || 0, idListaPreco: s.priceList && s.priceList.enabled ? s.priceList.list.id : 0,
      contato: k.contato, cpf_cnpj: k.contato.cpf_cnpj || '', tipoPessoa: k.contato.tipo, limiteCredito: k.contato.limiteCredito ? String(k.contato.limiteCredito).replace('.', ',') : 0,
      outrasDespesas: 0, desconto: din(t.desconto), observacoes: '', observacaoInterna: [usouProposta(v) && 'Veio da proposta ' + v.daProposta.numero + '.', recado(v)].filter(Boolean).join(' '), mesa: { numero: 0, quantidadePessoas: '' }, transporte: { frete: 0, pesoBruto: '', fretePorConta: 'S' },
      vendedor: { id: v.vendedor.id, nome: v.vendedor.nome }, itens: k.itens, parcelas: parcelas(v, hoje), totalICMS: 0, totalIPI: 0, idControleCaixa: c.idControleCaixa, modulo: 'PDV', idDeposito: s.paymentInfo.idDeposito,
      hasPix: false, hasPos: false, isFinalizeSale: false, troco: 0, loja: { id: c.idLojaControleCaixa, unidadeNegocio: { id: c.idUnidadeNegocio } } };
  }
  // o Bling não marca a proposta quando o pedido nasce aqui: este computador lembra, para avisar antes de vender duas vezes
  const VENDIDAS = 'ae-beta-propostas-vendidas';
  const vendidas = () => { try { const o = JSON.parse(localStorage.getItem(VENDIDAS)); return Array.isArray(o) ? o : []; } catch (e) { return []; } };
  const usouProposta = (v) => !!v.daProposta && v.itens.some((i) => i.precoProposta != null);
  function lembrarVendida(v, numero) { if (usouProposta(v)) try { localStorage.setItem(VENDIDAS, JSON.stringify([[String(v.daProposta.id), String(numero)], ...vendidas()].slice(0, 300))); } catch (e) { /* só não avisa */ } }
  async function salvarPedido(v) {
    const corpo = montarPedido(v);
    const ja = new Set((await abertos()).map((x) => String(x.id)));
    let r;
    try { r = await chamar('POST', '', corpo, PDV); } catch (e) { if (e.nada) throw e; antes = ja; throw Object.assign(e, { incerto: true }); }
    preparo = null;
    const d = (r && r.data) || r || {}, p = d.venda || d;
    if (!Number(p.id)) { antes = ja; throw Object.assign(new Error('O Bling não informou o número.'), { incerto: true }); }
    // daqui em diante o pedido existe: nenhuma falha de leitura pode virar "não enviado"
    let numero = p.numero || p.numeroPedido, alerta = '';
    try { const g = (await chamar('GET', '/' + p.id, null, PDV)).data; numero = g.numero || numero; alerta = confere(g, v); } catch (e) { alerta = 'Não consegui conferir o total. Confira com o caixa.'; }
    // eslint-disable-next-line no-undef
    try { frenteCaixa.loadOpenOrders(); } catch (e) { /* a lista ao lado atualiza sozinha depois */ }
    lembrarVendida(v, numero || p.id);
    return { id: p.id, numero: String(numero || p.id), alerta };
  }
  // tentativa anterior sem resposta: olha só os pedidos que apareceram depois dela
  async function procurarPedido(v) {
    if (!antes) return null;
    const idContato = v.cliente.tipo === 'consumidor' ? cfg().consumidorFinal.id : v.cliente.id;
    for (const x of (await abertos()).filter((a) => !antes.has(String(a.id)) && String(a.cliente && a.cliente.id) === String(idContato))) {
      const g = (await chamar('GET', '/' + x.id, null, PDV)).data;
      if (String(g.vendedor && g.vendedor.id) === String(v.vendedor.id) && !confere(g, v)) { lembrarVendida(v, g.numero); return { id: g.id, numero: String(g.numero) }; }
    }
    return null;
  }

  // ---------- finalizar e gerar a NFC-e ----------
  // Os mesmos dois passos do botão "Finalizar venda" com "Gerar NFC-e" marcado: fecha o pedido e manda a nota para a SEFAZ.
  // Sempre lê o pedido antes: se já tem nota, não gera outra; se alguém mexeu nele no caixa, não finaliza por cima.
  const falha = (msg, mais) => Object.assign(new Error(msg), mais);
  const lerPedido = async (id) => (await chamar('GET', '/' + id, null, PDV)).data;
  const temNota = (g) => Number(g.notaFiscal && g.notaFiscal.id) > 0;
  const JA_TEM = { nota: 'existe' }, ESPERA_NOTA = 180000; // depois de um pedido de nota sem resposta, só pede outra após 3 minutos sem aparecer nenhuma
  // NCM: sem ele o Bling cria a nota e a SEFAZ não aceita. Confere antes de finalizar; se não conseguir ler, segue como antes.
  const PRODUTOS = RAIZ + '/produtos';
  const lerProduto = async (id) => (await chamar('GET', '/' + id, null, PRODUTOS)).data || {};
  const ncmDe = (d) => { const n = String((d.tributacao && d.tributacao.ncm) || '').replace(/\D/g, ''); return n.length === 8 && Number(n) ? n : ''; };
  // sugere o NCM mais comum entre os produtos que começam com as mesmas palavras
  async function sugerirNcm(id, nome) {
    const palavras = nome.split(/\s+/).filter(Boolean);
    for (const q of [3, 2]) { // uma palavra só engana: "LAMP" traz interruptor e parafuso
      if (palavras.length < q) continue;
      let l; try { l = await procurar('produtos', palavras.slice(0, q).join(' '), { apenasVenda: 'S' }); } catch (e) { return {}; }
      const ns = (await Promise.all(l.filter((x) => String(x.id) !== String(id)).slice(0, 8).map((x) => lerProduto(x.id).then(ncmDe, () => '')))).filter(Boolean);
      if (!ns.length) continue;
      const conta = (n) => ns.filter((x) => x === n).length, ncm = ns.reduce((a, b) => (conta(b) > conta(a) ? b : a));
      return { ncm, de: 'Sugestão: usado em ' + conta(ncm) + ' de ' + ns.length + ' produtos parecidos.' };
    }
    return {};
  }
  async function semNcm(itens) {
    const l = [];
    for (const i of itens) {
      if (l.some((x) => x.id === i.idProduto)) continue;
      let d; try { d = await lerProduto(i.idProduto); } catch (e) { continue; }
      if (d.tributacao && !ncmDe(d)) l.push({ id: i.idProduto, nome: i.nome, ncm: '', de: '', ...(await sugerirNcm(i.idProduto, i.nome)) });
    }
    return l;
  }
  async function gravarNcm(id, ncm) {
    const d = await lerProduto(id); if (ncmDe(d)) return; // alguém já preencheu: não troca
    await chamar('PATCH', '/' + id, { tributacao: { ncm: ncm.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3') } }, PRODUTOS);
    if (ncmDe(await lerProduto(id)) !== ncm) throw new Error('O Bling não guardou o número. Preencha no cadastro do produto.');
  }
  // Cadastro rápido do balcão: só nome, celular e CPF, com os mesmos campos que a tela Contatos do Bling manda. Só depois do clique em Cadastrar.
  const CONTATOS = RAIZ + '/contatos', digitos = (t) => String(t || '').replace(/\D/g, '');
  const igualar = (t) => texto(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').toLowerCase();
  async function acharCliente(c) {
    const formato = (x) => ({ id: x.id, nome: texto(x.value || x.label), documento: texto(x.cnpj), telefone: '' });
    if (c.cpf) { const x = (await procurar('contatos', digitos(c.cpf))).find((y) => digitos(y.cnpj) === digitos(c.cpf)); if (x) return { existe: formato(x), porCpf: true }; }
    const iguais = (await procurar('contatos', c.nome)).filter((y) => igualar(y.value || y.label) === igualar(c.nome) && !(c.cpf && digitos(y.cnpj))); // com outro CPF é outra pessoa
    return iguais.length ? { existe: formato(iguais[0]), porCpf: false } : null;
  }
  async function cadastrarCliente(c, outraPessoa) {
    const ja = await acharCliente(c); if (ja && (ja.porCpf || !outraPessoa)) return ja;
    const tipos = (await chamar('GET', '/tipos', null, CONTATOS)).data || [], cliente = tipos.find((t) => t.tipoContato === 'Cliente');
    let r;
    try {
      r = await chamar('POST', '', { id: '0', nome: c.nome, fantasia: '', codigo: '', tipo: 'F', cnpj: c.cpf, cpf_cnpj: c.cpf, celular: c.celular, fone: '', email: '', situacao: 'A', indIEDest: '9', ie: '', ieIsento: 'N', orgaoPublico: 'N',
        clienteDesde: new Date().toLocaleDateString('pt-BR'), tiposDeContatos: cliente ? String(cliente.id) : '', idContatoPessoa: [''], camposCustomizados: [], imagens: null, linhasProduto: null, attachments: [], numero: '', obs: '' }, CONTATOS);
    } catch (e) {
      if (e.nada) throw new Error('O Bling não aceitou o cadastro. ' + e.message);
      throw new Error('Não sei se o cadastro foi salvo. Clique de novo: se já existir, eu aviso.'); // a busca antes de gravar evita o repetido
    }
    const id = Number((r && r.data && r.data.id) || (r && r.id)) || Number(((await acharCliente(c)) || { existe: {} }).existe.id);
    if (!id) throw new Error('O Bling não confirmou o cadastro. Procure o cliente pelo nome antes de tentar de novo.');
    return { cliente: { id, nome: c.nome, documento: c.cpf, telefone: c.celular } };
  }
  // "Imprimir no caixa": o recado vai por um produto inativo do Bling, que só serve para isso (formato no Vigia NFC-e, criarRecados).
  // O balcão só escreve observacoes e o caixa só escreve descricaoComplementar. Nota, venda e estoque não mudam.
  const RECADO = '', pausar = (ms) => new Promise((ok) => setTimeout(ok, ms)); // vazio = recurso desligado
  const lerRecados = async () => { const d = await lerProduto(RECADO); return { pedidos: String(d.observacoes || '').match(/AE-[a-z0-9]{8}-\d+-\d+/g) || [], respostas: String(d.descricaoComplementar || '') }; };
  const gravarRecados = (l) => chamar('PATCH', '/' + RECADO, { observacoes: l.slice(-10).join(' ') }, PRODUTOS);
  async function imprimirNoCaixa(nota, dizer) {
    const senha = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join(''), meu = 'AE-' + senha + '-' + nota.id + '-' + nota.numero;
    const tirar = async () => { const l = (await lerRecados()).pedidos; if (l.includes(meu)) await gravarRecados(l.filter((x) => x !== meu)); };
    const resposta = (r) => (r.respostas.match(new RegExp('AE-' + senha + '-([a-z]+)')) || [])[1];
    let foi = false;
    for (let i = 0; i < 3 && !foi; i++) { // outro balcão pode ter gravado no mesmo instante
      await gravarRecados([...(await lerRecados()).pedidos.filter((x) => x !== meu), meu]); await pausar(400);
      const r = await lerRecados(); foi = r.pedidos.includes(meu) || !!resposta(r);
    }
    if (!foi) throw new Error('O Bling não guardou o recado. Tente de novo.');
    const ate = Date.now() + 25000; let r, tirou = false, limite = ate;
    for (;;) {
      await pausar(2000);
      try { r = resposta(await lerRecados()); } catch (e) { r = r || ''; }
      if (r === 'peguei' && limite === ate) { limite = Date.now() + 90000; dizer('O caixa recebeu e está imprimindo…'); }
      if (['ok', 'confira', 'erro', 'fora'].includes(r)) break;
      if (Date.now() < limite) continue;
      if (r === 'peguei' || tirou) break;
      try { await tirar(); } catch (e) { throw new Error('Perdi o contato com o Bling. Veja no caixa se a nota saiu.'); }
      tirou = true; limite = Date.now() + 5000; // o caixa pode ter pego no último instante: olha mais uma vez
    }
    if (!tirou) tirar().catch(() => {});
    if (r === 'ok') return 'Impressa no caixa.';
    if (r === 'confira' || r === 'peguei') return 'O caixa recebeu. Confira lá se a nota saiu no papel.';
    throw new Error(r === 'erro' ? 'O caixa recebeu, mas não conseguiu imprimir.' : 'O caixa não respondeu e a nota não foi impressa. Veja se o Vigia está ligado lá.');
  }
  async function gerarNota(v) {
    const id = v.pedido.id, incerto = { incerto: true };
    let g;
    try { g = await lerPedido(id); } catch (e) { throw falha('Não consegui ler o pedido. ' + e.message, v.pedido.pediu ? incerto : {}); }
    if (temNota(g)) return JA_TEM;
    if (v.pedido.pediu && Date.now() - v.pedido.pediu < ESPERA_NOTA) throw falha('Ainda não apareceu nota neste pedido. Espere uns 3 minutos.', incerto);
    const faltam = v.pedido.pediu ? [] : await semNcm(v.itens);
    if (faltam.length) return { nota: 'ncm', recado: '', faltam };
    if (Number(g.situacao && g.situacao.valor) === 0) {
      await lancarInicio(v); await lancarItens(v);
      const corpo = montarPedido(v), ps = g.parcelas || [];
      const igual = !confere(g, v) && corpo.itens.every((x, i) => String(g.itens[i].produto.id) === x.produto.id && Number(g.itens[i].quantidade) === Number(x.quantidade)) && ps.length === corpo.parcelas.length && corpo.parcelas.every((x, i) => String(ps[i].formaPagamento.id) === x.formaPagamento.id && Math.round(ps[i].valor * 100) === Math.round(x.valor * 100));
      if (!igual) throw falha('O pedido foi mudado no Bling depois do envio. Termine pelo caixa.');
      corpo.id = g.id; corpo.numero = g.numero; corpo.tipoOrigem = g.tipoOrigem; corpo.observacoes = g.observacoes || ''; corpo.observacaoInterna = g.observacaoInterna || '';
      corpo.itens.forEach((x, i) => { x.id = g.itens[i].id; }); corpo.parcelas.forEach((x, i) => { x.id = ps[i].id; });
      corpo.actionfinalizeSale = 'createInvoice'; corpo.isFinalizeSale = true;
      try { await chamar('PUT', '/' + id, corpo, PDV); } catch (e) { if (e.nada) throw falha('O Bling não finalizou a venda. ' + e.message); }
      try { g = await lerPedido(id); } catch (e) { throw falha('O Bling não confirmou se finalizou a venda.', incerto); }
      if (Number(g.situacao && g.situacao.valor) === 0) throw falha('O Bling não finalizou a venda.');
      try { frenteCaixa.loadOpenOrders(); } catch (e) { /* a lista ao lado atualiza depois */ } // eslint-disable-line no-undef
      if (temNota(g)) return JA_TEM;
    } else if (Number(g.situacao && g.situacao.valor) !== 1) throw falha('O pedido não está mais em aberto no Bling. Confira com o caixa.', { finalizado: true });
    let lote;
    try { lote = (await chamar('GET', '/' + id + '/need-launch-lots', null, PDV)).data; } catch (e) { lote = null; }
    if (lote && lote.needLaunchLots) throw falha('Um produto desta venda precisa do número do lote. Gere a nota no caixa.', { finalizado: true });
    v.pedido.pediu = Date.now();
    const d = await new Promise((ok) => {
      const t = setTimeout(() => ok(null), 60000), s = loja().state;
      try { window.xajax_gerarNFCe(id, s.paymentInfo.idDeposito, s.isContingenciaAtividada, (x) => { clearTimeout(t); ok(x); }); } catch (e) { clearTimeout(t); ok(null); }
    });
    if (!d || typeof d !== 'object') throw falha('O Bling não respondeu se a nota saiu.', incerto);
    const ruins = Object.values(d.nroPedidosErro || {}), er = d.erros || {};
    if (ruins.length) throw falha(texto((ruins[0] && ruins[0].msg) || 'O Bling não gerou a nota.'), { finalizado: true });
    if (d.contingencia && d.contingencia.length) return { nota: 'pronta', obs: 'A SEFAZ está fora do ar e a nota saiu em contingência. Confira se o caixa imprimiu.' };
    if (d.a3) throw falha('A nota precisa ser assinada com o certificado do caixa.', { finalizado: true });
    if (er.rejeicao || er.msg) throw falha('A SEFAZ recusou: ' + texto(er.rejeicao + ' ' + er.msg) + '.', { finalizado: true });
    if (!Number(d.id) && !d.linkImpressaoNfce) throw falha('O Bling respondeu sem dizer se a nota saiu.', incerto);
    return { nota: 'pronta', recado: '' };
  }

  function produto(p) {
    const item = { idProduto: p.id, codigo: texto(p.codigo), nome: texto(p.nome || p.value), unidade: '', preco: undefined, estoque: null };
    item.completar = async (denovo) => { // denovo: pergunta ao Bling mesmo que tenha acabado de perguntar
      const d = await detalhes(p.id, denovo), e = Number(d.estoque) + (Number(d.estoqueMultiempresa) || 0);
      Object.assign(item, { preco: Math.round(Number((Number(d.preco) * 100).toPrecision(12))), unidade: texto(d.unidade), codigo: texto(d.codigo) || item.codigo, gtin: texto(d.gtin), estoque: d.estoque == null || !Number.isFinite(e) ? null : e });
      return item;
    };
    return item;
  }
  // a mesma consulta da "Pesquisa avançada" do Bling, 100 produtos por vez. O preço da venda continua vindo de completar()
  const POR_PAGINA = 100;
  const buscarMais = (t, pagina, soEstoque) => new Promise((ok, erro) => {
    const s = loja(), z = setTimeout(() => erro(new Error('O Bling não respondeu.')), LIMITE);
    window.xajax_obterProdutosBuscaAvancada(t, pagina, s.state.paymentInfo.idDeposito, s.state.orderData.id, soEstoque, s.getConfigs().idLojaControleCaixa, (l) => {
      clearTimeout(z);
      if (!Array.isArray(l)) { erro(new Error('O Bling respondeu de um jeito inesperado.')); return; }
      ok({ temMais: l.length >= POR_PAGINA, produtos: l.map((p) => { const e = Number(p.estoque) + (Number(p.estoqueMultiempresa) || 0); return Object.assign(produto(p), { unidade: texto(p.unidade), marca: texto(p.marca), estoque: p.estoque == null || !Number.isFinite(e) ? null : e, precoLista: Math.round(Number((Number(p.preco) * 100).toPrecision(12))) }); }) });
    });
  });

  AE.ponte({
    gerarNota, gravarNcm, lancarInicio, lancarItens, lancarPagamento: async () => {}, salvarPedido, procurarPedido,
    buscarVendedores: async (t) => (await procurar('vendedores', t)).map((v) => ({ id: v.id, nome: texto(v.value || v.label) })),
    buscarClientes: async (t) => (await procurar('contatos', t)).map((c) => ({ id: c.id, nome: texto(c.value || c.label), documento: texto(c.cnpj), telefone: '' })),
    // devolve logo os nomes; preço e estoque chegam em completar(), um produto por vez (o Bling não responde vários juntos)
    buscarProdutos: async (t) => (await procurar('produtos', t, { apenasVenda: 'S' })).map(produto),
    buscarMais, produtoPorId: (x) => produto(x),
    cadastrarCliente, salvarProposta, imprimirProposta, imprimirNoCaixa, temRecado: () => !!RECADO,
    listarPropostas: async (pagina) => ((await chamar('GET', '/list?pagina=' + pagina + '&limite=100')).data || []).map((x) => ({ ...x, nome: texto(x.nome) })),
    lerProposta: async (id) => {
      const d = (await chamar('GET', '/' + encodeURIComponent(id))).data;
      return { data: texto(d.data), cliente: texto(d.contato && d.contato.nome), vendedor: texto(d.nomeVendedor), validade: texto(d.validade), total: texto(d.total), desconto: texto(d.desconto), observacoes: texto(d.observacoes),
        idCliente: Number(d.contato && d.contato.id) || 0, documento: texto(d.contato && d.contato.cnpj), telefone: texto(d.contato && d.contato.fone), idVendedor: Number(d.vendedor && d.vendedor.id) || 0,
        itens: (d.itens || []).map((i) => ({ idProduto: Number(i.produto && i.produto.id) || 0, nome: texto(i.produto && i.produto.descricao), codigo: texto(i.codigo), unidade: texto(i.unidade), qtd: texto(i.quantidade), valor: texto(i.valor), total: texto(i.total) })) };
    },
    pedidoDaProposta: (id) => (vendidas().find((x) => x[0] === String(id)) || [])[1] || '',
    formasPagamento: async () => Object.values(window.formasPagamento || {}).filter((f) => f && String(f.situacao) === '1' && String(f.oculta) !== '1').map((f) => ({ id: String(f.id), nome: texto(f.descricao) })),
  });
})();

// ---------- histórico: vendas com nota e propostas, por cima da tela nova ----------
// Veio do Vendas do dia 0.1.0. Só lê o Bling: não emite, não cancela e não altera nada.
// Tudo mora num shadow DOM: o estilo do Bling não entra e o nosso não sai.
(function () {
  'use strict';
  const el = AE.el, CUPOM = /\/doc\.view\.danfe\.nfce\.php$/, LISTA = /\/nfces\.php$/;

  // O DANFE do Bling chama print() sozinho; aqui só imprime quem clicar.
  function prepararCupom(w) {
    if (w.aeImprimir) return;
    w.aeImprimir = w.print.bind(w);
    w.print = () => {};
  }
  // Repete o pedido que a própria página de NFC-e faz ao abrir, trocando só a data. Mesmo caminho do Vigia NFC-e.
  function prepararLista(w) {
    if (w.aeVendas) return;
    let modelo = null;
    const AX = w.XMLHttpRequest.prototype, abrirX = AX.open, enviarX = AX.send, cabX = AX.setRequestHeader;
    AX.open = function (m, u) { this.aeD = { m, u: String(u), cab: [] }; return abrirX.apply(this, arguments); };
    AX.setRequestHeader = function (k, v) { if (this.aeD) this.aeD.cab.push([k, v]); return cabX.apply(this, arguments); };
    AX.send = function (b) {
      try {
        if (!modelo && this.aeD && /\/nfces\.server\.php/.test(this.aeD.u) && b) {
          const c = typeof b === 'string' || b instanceof w.URLSearchParams ? [...new URLSearchParams(b)] : b instanceof w.FormData ? [...b] : [];
          if (c.some(([k, v]) => k === 'xajax' && v === 'listarNFCes')) modelo = { ...this.aeD, campos: c, form: b instanceof w.FormData };
        }
      } catch (e) { /* nunca atrapalha o Bling */ }
      return enviarX.apply(this, arguments);
    };
    const DATA = /^\d{2}\/\d{2}\/\d{4}$/;
    w.aeVendas = {
      pronto: () => !!modelo,
      pedir: (dia) => new Promise((ok, erro) => {
        const c = modelo.form ? new w.FormData() : new URLSearchParams();
        modelo.campos.forEach(([k, v]) => c.append(k, k === 'xajaxr' ? String(Date.now()) : DATA.test(v) ? dia : v));
        const x = new w.XMLHttpRequest();
        abrirX.call(x, modelo.m, modelo.u);
        modelo.cab.forEach(([k, v]) => cabX.call(x, k, v));
        x.timeout = 15000;
        x.onload = () => {
          let j = null; try { j = JSON.parse(x.responseText); } catch (e) { /* veio outra coisa */ }
          if (x.status !== 200 || !j || !('data' in j)) { erro(new Error('login')); return; }
          const d = j.data; // sem nota no dia o Bling pode mandar vazio, lista ou objeto
          ok({ notas: Array.isArray(d) ? d : d && typeof d === 'object' ? Object.values(d) : [], total: Number(j.paginacao && j.paginacao.totalRegistros) || 0 });
        };
        x.onerror = x.ontimeout = () => erro(new Error('rede'));
        enviarX.call(x, modelo.form ? c : c.toString());
      }),
      situacoes: () => Object.fromEntries([...w.document.querySelectorAll('#situacaoPesq option')].map((o) => [o.value, o.textContent.trim()])),
    };
  }

  const CSS = `:host{all:initial;font:500 15px/1.4 Inter,system-ui,sans-serif;color:#232527}
*{box-sizing:border-box}[hidden]{display:none!important}
button{min-height:40px;padding:0 16px;border:1px solid #8A9095;border-radius:6px;background:#fff;color:#232527;font:600 15px/1 "AE Poppins",Inter,sans-serif;cursor:pointer;white-space:nowrap}
button:hover:not(:disabled){background:#F1F2F3}button:disabled{opacity:.5;cursor:default}
:focus-visible{outline:3px solid #1A73E8;outline-offset:1px}
.forte{border-color:#D8131A;background:#D8131A;color:#fff}.forte:hover:not(:disabled){background:#B70F15}
.abas{position:fixed;top:16px;right:18px;z-index:99985;display:flex;gap:6px}
@media(max-height:720px),(max-width:900px){.abas{top:13px}}@media(max-width:900px){.aba{padding:0 9px}}
.aba{min-height:44px;border-color:#63686D;background:none;color:#fff}.aba:hover:not(:disabled){background:#3B3F43}
.balao{position:fixed;top:52px;right:20px;z-index:99996;max-width:420px;margin:0;padding:12px 16px;border-radius:6px;background:#1F6B34;color:#fff;font-weight:600;cursor:pointer}.balao[data-tipo=erro]{background:#A50D13}
.fundo{position:fixed;inset:0;z-index:99993;background:rgba(20,22,24,.6)}
.painel{position:fixed;inset:24px max(24px,calc(50vw - 640px));z-index:99994;display:grid;grid-template:auto auto minmax(0,1fr)/minmax(0,1fr) 380px;border-radius:8px;overflow:hidden;background:#fff}
header{grid-column:1/-1;min-height:60px;display:flex;align-items:center;gap:20px;padding:0 16px 0 20px;background:#232527;color:#fff}
h2,h3{margin:0;font:600 21px/1.2 "AE Poppins",Inter,sans-serif}h3{font-size:18px}
header h2{flex:1}
header .x{border-color:#6A6F74;background:none;color:#fff}header .x:hover{background:#3A3E42}
.filtro{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 20px;border-bottom:1px solid #CDD0D3}
.filtro [aria-pressed=true]{border-color:#232527;background:#232527;color:#fff}
input{min-width:0;height:40px;padding:0 12px;border:1px solid #8A9095;border-radius:6px;background:#fff;color:#232527;font:500 16px Inter,system-ui,sans-serif}
input[type=search]{flex:1 1 200px;max-width:340px}
.conta{flex:1 1 120px;font-weight:600;color:#565B60}
.esq{display:flex;flex-direction:column;min-height:0}
.lista{flex:1;min-height:0;overflow:auto;outline:0}
table{width:100%;border-collapse:collapse}
th{position:sticky;top:0;padding:10px 12px;background:#fff;box-shadow:inset 0 -2px 0 #CDD0D3;font:600 15px/1.2 "AE Poppins",Inter,sans-serif;text-align:left}
td{padding:6px 12px;border-bottom:1px solid #E6E8EA;font-variant-numeric:tabular-nums}
th:first-child,td:first-child{padding-left:20px}th:last-child,td:last-child{padding-right:20px;text-align:right;white-space:nowrap}td:last-child{font-weight:700}
tbody tr{cursor:pointer}tbody tr:hover{background:#F6F7F8}tbody tr.sim{background:#FFF3CF}
.nota{min-height:32px;padding:0 10px}
em{display:inline-block;margin-left:8px;padding:1px 8px;border-radius:4px;background:#A50D13;color:#fff;font-style:normal;font-size:13px;font-weight:600}em.bom{background:#2E7D43}
.abertos{margin:0;max-height:84px;overflow:auto;padding:10px 20px;border-top:1px solid #CDD0D3;background:#FFF6DC}
.dir{display:flex;flex-direction:column;gap:10px;min-height:0;padding:14px 16px;border-left:1px solid #CDD0D3;background:#F1F2F3}
.papel{position:relative;flex:1;min-height:0;overflow:auto;border:1px solid #CDD0D3;border-radius:4px;background:#fff}
.papel iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff}
.recado{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;height:100%;padding:24px;text-align:center;color:#565B60;font-size:16px}
.papel .recado{position:absolute;inset:0;z-index:1;background:#fff}.recado p{margin:0;max-width:44ch}
.folha{padding:14px}.folha p{margin:0 0 6px;overflow-wrap:anywhere}
.item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;padding:9px 0;border-top:1px solid #E6E8EA}.item small{grid-column:1/-1;color:#565B60;font-size:14px}
.soma{display:flex;justify-content:space-between;padding-top:8px;border-top:2px solid #CDD0D3;font-size:18px;font-weight:700}
.diz{margin:0;font-weight:600}.diz:empty{display:none}.diz[data-tipo=certo]{color:#1F6B34}.diz[data-tipo=erro],.diz[data-tipo=atencao]{color:#A50D13}
.dir .forte,.dir .caixa{min-height:48px;font-size:17px}
@media(max-width:1000px){.painel{inset:8px;grid-template-columns:minmax(0,1fr) 300px}header{gap:10px}}`;

  const dois = (n) => String(n).padStart(2, '0');
  const dataDe = (d) => ({ br: dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + '/' + d.getFullYear(), iso: d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate()) });
  const diaDe = (atras) => { const d = new Date(); d.setDate(d.getDate() - atras); return dataDe(d); };
  const isoDe = (br) => String(br || '').trim().split('/').reverse().join('-');
  const reais = (v) => { const n = Number(v); return Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : String(v || ''); };
  const nro = (s) => Number(String(s || '0').replace(/\./g, '').replace(',', '.'));
  const simples = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const semZeros = (s) => String(s || '').trim().replace(/^0+/, '');
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  // códigos da tela do Bling (não são os da API); o filtro da própria tela tem a palavra final
  const PADRAO = { 5: 'Rejeitada', 6: 'Autorizada', 7: 'Emitida DANFE', 10: 'Denegada' };
  const NAO_ABRE = 'Não consegui abrir a lista do Bling. Confira se o Bling não pediu login de novo e clique em Tentar de novo.';
  const DIAS_LISTA = 30, MAX_PAGINAS = 15; // propostas: o Bling manda 100 por página, da mais nova para a mais velha

  let casa = null, raiz = null, painel = null, quadro = null, nomes = {}, linhas = [], total = 0, aviso = '', escolhida = null, vez = 0, tApagar = 0, tNota = 0, imprimindo = false, volta = null;
  let modo = 'vendas', periodo = 'hoje'; // 'hoje' | 'ontem' | '30' (só propostas) | 'aaaa-mm-dd'
  const ref = {};
  const intervalo = () => {
    if (periodo === '30') return { de: diaDe(DIAS_LISTA - 1).iso, ate: diaDe(0).iso, nome: 'nos últimos ' + DIAS_LISTA + ' dias' };
    const d = periodo === 'hoje' ? diaDe(0) : periodo === 'ontem' ? diaDe(1) : dataDe(new Date(periodo + 'T12:00'));
    return { de: d.iso, ate: d.iso, br: d.br, nome: periodo === 'hoje' ? 'hoje' : periodo === 'ontem' ? 'ontem' : 'em ' + d.br };
  };

  // prepara o quadro assim que a página dele começa a abrir, antes de o Bling pedir a lista ou mandar imprimir
  function prepararCedo(f, caminho, preparar) {
    const t = setInterval(() => {
      if (!f.isConnected) { clearInterval(t); return; }
      try { const w = f.contentWindow; if (caminho.test(w.location.pathname)) { preparar(w); clearInterval(t); } } catch (e) { clearInterval(t); }
    }, 20);
  }

  // ---------- vendas: a lista de NFC-e, em um quadro escondido. O sandbox impede que ela troque a página do caixa ----------
  async function lerVendas() {
    const i = intervalo();
    if (!quadro || !quadro.isConnected) {
      quadro = el('iframe', { name: 'ae-hist-lista', title: 'Lista de notas', tabIndex: -1, 'aria-hidden': 'true' });
      quadro.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
      quadro.style.cssText = 'position:fixed;left:-3000px;top:0;width:1200px;height:800px;border:0;visibility:hidden';
      quadro.onload = (e) => { e.target.dataset.abriu = '1'; }; quadro.src = 'nfces.php'; document.body.append(quadro); prepararCedo(quadro, LISTA, prepararLista);
    }
    const q = quadro, porta = () => { try { return q.contentWindow.aeVendas; } catch (e) { return null; } };
    const perdido = () => { try { return !q.isConnected || (q.dataset.abriu === '1' && !LISTA.test(q.contentWindow.location.pathname)); } catch (e) { return true; } };
    for (let n = 0; n < 150 && !perdido() && !(porta() && porta().pronto()); n++) await espera(200);
    if (!porta() || !porta().pronto()) { largarQuadro(); throw new Error(NAO_ABRE); }
    let r;
    try { r = await porta().pedir(i.br); nomes = porta().situacoes(); } catch (e) {
      largarQuadro();
      throw new Error(e.message === 'rede' ? 'Sem resposta do Bling. Confira a internet e clique em Tentar de novo.' : NAO_ABRE);
    }
    const doDia = (n) => { const d = String(n.data || '').slice(0, 10); return !/^\d{4}-\d\d-\d\d$/.test(d) || d === i.de; };
    const l = r.notas.filter((n) => n && Number(n.id) > 0 && doDia(n)).map((n) => ({ id: String(n.id), quando: String(n.data || '').slice(11, 16), numero: semZeros(n.numero), pedido: String(n.nroVenda || ''), cliente: String(n.contato || ''), valor: Number(n.valor), chave: String(n.chaveAcesso || ''), situacao: nomes[n.situacao] || PADRAO[n.situacao] || 'Situação ' + n.situacao }));
    return { linhas: l, total: Math.max(r.total, l.length), aviso: '' };
  }
  function largarQuadro() { if (quadro) quadro.remove(); quadro = null; }
  const imprimivel = (n) => /^(autorizada|emitida danfe)/i.test(n.situacao);

  // ---------- propostas ----------
  async function lerPropostas(minha) {
    const i = intervalo(), l = [];
    for (let p = 1; p <= MAX_PAGINAS; p++) {
      const d = await AE.bling.listarPropostas(p); if (minha !== vez) return null;
      d.forEach((x) => { const dia = isoDe(x.data); if (dia >= i.de && dia <= i.ate && !l.some((y) => y.id === String(x.id))) l.push({ id: String(x.id), quando: String(x.data).slice(0, 5), numero: semZeros(x.numeroProposta), cliente: String(x.nome || ''), valor: Number(x.totalOrcamento), virou: Boolean(x.existeVenda), situacao: String(x.situacao || '') }); });
      if (!d.length || isoDe(d[d.length - 1].data) < i.de) return { linhas: l, total: l.length, aviso: '' };
    }
    return { linhas: l, total: l.length, aviso: 'Data antiga demais para esta lista. Procure em Vendas > Propostas comerciais, no Bling.' };
  }

  async function carregar() {
    const minha = ++vez, i = intervalo();
    escolher(null); linhas = []; total = 0; aviso = '';
    ref.dias.forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.dia === periodo)); b.hidden = b.dataset.dia === '30' && modo === 'vendas'; });
    ref.data.value = /^\d/.test(periodo) && periodo !== '30' ? periodo : ''; ref.data.max = diaDe(0).iso;
    ref.busca.placeholder = modo === 'vendas' ? 'Cliente, nota, pedido ou valor' : 'Cliente, número ou valor';
    ref.conta.textContent = ''; ref.abertos.hidden = true;
    ref.corpo.replaceChildren(recado('Procurando ' + modo + ' ' + i.nome + '…'));
    try {
      const r = await (modo === 'vendas' ? lerVendas() : lerPropostas(minha));
      if (minha !== vez) return;
      linhas = r.linhas.sort((a, b) => Number(b.id) - Number(a.id)); total = r.total; aviso = r.aviso;
      pintar();
    } catch (e) {
      if (minha !== vez) return;
      ref.corpo.replaceChildren(recado((e && e.message) || 'O Bling não respondeu.', el('button', { type: 'button', class: 'forte', onclick: carregar }, 'Tentar de novo')));
    }
  }
  const recado = (t, ...mais) => el('div', { class: 'recado', role: 'status' }, el('p', {}, t), ...mais);

  function filtradas() {
    const t = simples(ref.busca.value); if (!t) return linhas;
    const chave = (t.match(/\d{44}/) || [])[0];       // leitor passado no QR Code do cupom
    if (chave) return linhas.filter((n) => n.chave === chave);
    if (/^\d+$/.test(t)) return linhas.filter((n) => n.numero.includes(semZeros(t)) || (n.pedido || '').includes(t) || String(Math.trunc(n.valor)) === t);
    if (/^(r\$\s*)?[\d.]+,\d{2}$/.test(t)) { const v = nro(t.replace(/[^\d,]/g, '')); return linhas.filter((n) => Math.abs(n.valor - v) < 0.005); }
    return linhas.filter((n) => simples(n.cliente).includes(t));
  }
  function pintar() {
    const f = filtradas(), v = modo === 'vendas', um = v ? ' venda' : ' proposta';
    ref.conta.textContent = linhas.length ? (f.length === linhas.length ? '' : f.length + ' de ') + linhas.length + um + (linhas.length === 1 ? '' : 's') + (total > linhas.length ? ' (há mais ' + (total - linhas.length) + ' na lista do Bling)' : '') : '';
    pintarAbertos();
    if (!f.length) { ref.corpo.replaceChildren(recado(aviso || (linhas.length ? 'Nada com "' + ref.busca.value.trim() + '" ' + intervalo().nome + '.' : (v ? 'Nenhuma venda com nota ' : 'Nenhuma proposta ') + intervalo().nome + '.'))); return; }
    ref.corpo.replaceChildren(el('table', {},
      el('thead', {}, el('tr', {}, (v ? ['Hora', 'Nota', 'Pedido', 'Cliente', 'Valor'] : ['Data', 'Proposta', 'Cliente', 'Valor']).map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, f.map((n) => el('tr', { 'data-id': n.id, onclick: () => escolher(n) },
        el('td', {}, n.quando),
        el('td', {}, el('button', { type: 'button', class: 'nota', 'aria-label': (v ? 'Ver a nota ' : 'Ver a proposta ') + n.numero }, n.numero)),
        v && el('td', {}, n.pedido),
        el('td', {}, n.cliente, v && !imprimivel(n) && el('em', {}, n.situacao), n.virou && el('em', { class: 'bom' }, 'virou venda')),
        el('td', {}, reais(n.valor)))))));
    marcar();
  }
  // pedidos que o balcão mandou e ainda não viraram nota. A lista da página do Bling pode estar velha: tira os que já têm nota
  function pintarAbertos() {
    let p = [];
    // eslint-disable-next-line no-undef
    try { p = ((typeof store !== 'undefined' ? store : window.store).state.pendingOrders || []).filter((o) => o && o.numeroPedido && !linhas.some((n) => n.pedido === String(o.numeroPedido))); } catch (e) { /* a lista só some */ }
    ref.abertos.hidden = !p.length || modo !== 'vendas' || periodo !== 'hoje';
    if (p.length) ref.abertos.replaceChildren(el('b', {}, 'Em aberto, ainda sem nota: '), p.map((o) => o.numeroPedido + (o.cliente && o.cliente.nome ? ' (' + o.cliente.nome + ')' : '')).join(', '));
  }
  function marcar() { ref.corpo.querySelectorAll('tbody tr').forEach((tr) => tr.classList.toggle('sim', !!escolhida && tr.dataset.id === escolhida.id)); }

  // ---------- venda ou proposta escolhida ----------
  function dizer(t, tipo) { ref.diz.textContent = t || ''; ref.diz.dataset.tipo = tipo || ''; }
  function escolher(n) {
    if (imprimindo || (n && escolhida && n.id === escolhida.id && !ref.papel.querySelector('.forte'))) return;
    const v = modo === 'vendas';
    escolhida = n; clearTimeout(tNota); marcar(); dizer('');
    ref.noCaixa.hidden = !v || !AE.bling.temRecado() || AE.noCaixa(); ref.noCaixa.disabled = true;
    lida = null; certeza = false; ref.gerar.hidden = v; ref.gerar.disabled = true; ref.gerar.textContent = 'Gerar venda'; ref.imprimir.className = v ? 'forte' : 'caixa';
    ref.imprimir.disabled = true; ref.imprimir.textContent = v ? 'Imprimir de novo' : 'Imprimir proposta';
    ref.titulo.textContent = n ? (v ? 'Nota ' : 'Proposta ') + n.numero : v ? 'Cupom' : 'Proposta';
    ref.papel.replaceChildren(recado(n ? 'Abrindo…' : v ? 'Clique em uma venda para ver o cupom.' : 'Clique em uma proposta para ver os produtos.'));
    if (n) tNota = setTimeout(() => (v ? abrirNota(n) : abrirProposta(n)), 150);
  }
  const falhouPapel = (n, t) => { if (escolhida === n) ref.papel.replaceChildren(recado(t, el('button', { type: 'button', class: 'forte', onclick: () => escolher(n) }, 'Tentar de novo'))); };
  function abrirNota(n) {
    const f = el('iframe', { name: 'ae-hist-nota', title: 'Cupom da nota ' + n.numero });
    const falhou = () => { clearTimeout(prazo); falhouPapel(n, 'O Bling não abriu este cupom.'); };
    const prazo = setTimeout(falhou, 30000);
    f.src = 'doc.view.danfe.nfce.php?idNota=' + encodeURIComponent(n.id);
    f.onload = () => {
      if (escolhida !== n) { clearTimeout(prazo); return; }
      try {
        const w = f.contentWindow, d = w.document;
        if (!d.querySelector('#container') || (d.body.textContent || '').trim().length < 40) { falhou(); return; }
        prepararCupom(w); clearTimeout(prazo);
        ref.papel.querySelectorAll('.recado').forEach((r) => r.remove());
        if (imprimivel(n)) { ref.imprimir.disabled = false; ref.noCaixa.disabled = mandando.has(n.id); if (mandando.has(n.id)) dizer(mandando.get(n.id)); } else dizer('Nota ' + n.situacao.toLowerCase() + ': só para consulta.', 'atencao');
      } catch (e) { falhou(); }
    };
    ref.papel.append(f); prepararCedo(f, CUPOM, prepararCupom);
  }
  async function abrirProposta(n) {
    let d; try { d = await AE.bling.lerProposta(n.id); } catch (e) { falhouPapel(n, (e && e.message) || 'O Bling não respondeu.'); return; }
    if (escolhida !== n) return;
    const p = (a, b) => b && el('p', {}, el('b', {}, a + ': '), b);
    ref.papel.replaceChildren(el('div', { class: 'folha' }, p('Cliente', d.cliente), p('Data', d.data), p('Vendedor', d.vendedor), p('Validade', d.validade && d.validade + ' dias'), n.virou && p('Situação', 'virou venda'),
      d.itens.map((i) => el('div', { class: 'item' }, el('span', {}, i.nome), el('b', {}, 'R$ ' + i.total), el('small', {}, i.qtd.replace(/,00$/, '') + ' ' + i.unidade + ' × R$ ' + i.valor + (i.codigo ? ' · ' + i.codigo : '')))),
      nro(d.desconto) > 0 && el('div', { class: 'item' }, el('span', {}, 'Desconto'), el('b', {}, '− R$ ' + d.desconto)),
      el('div', { class: 'soma' }, el('span', {}, 'Total'), el('span', {}, 'R$ ' + d.total)), d.observacoes && el('p', {}, el('br'), el('b', {}, 'Observações: '), d.observacoes)));
    lida = d; ref.gerar.disabled = !d.itens.length;
    if (AE.noCaixa()) dizer('O computador do caixa não imprime proposta.', 'atencao'); else ref.imprimir.disabled = false;
  }
  // ---------- gerar a venda ----------
  // Só monta a venda na tela, com o preço da proposta (escolha do Alisson, 30/12); nada vai ao Bling antes de enviar para o caixa.
  let lida = null, certeza = false;
  function vendaDe(n, d) {
    const cent = (t) => Math.round(nro(t) * 100), itens = [], fora = [];
    let certo = cent(d.total);
    d.itens.forEach((i) => {
      const qtd = nro(i.qtd), valor = Number((nro(i.valor) * 100).toPrecision(12)), total = cent(i.total);
      if (!i.idProduto) { fora.push(i.nome || i.codigo || 'item sem nome'); certo -= total; return; }
      // desconto no item ou preço com mais de 2 casas: arredonda para cima e a diferença vira desconto na venda
      const preco = Math.ceil(total > 0 && qtd > 0 && Math.round(valor * qtd) > total ? Number((total / qtd).toPrecision(12)) : valor);
      const igual = itens.find((x) => x.idProduto === i.idProduto && x.preco === preco);
      if (igual) igual.qtd = Number((igual.qtd + qtd).toFixed(4)); else itens.push({ idProduto: i.idProduto, codigo: i.codigo, nome: i.nome, unidade: i.unidade, preco, precoProposta: preco, precoHoje: null, usaHoje: false, qtd, estoque: null });
    });
    const soma = AE.totais({ itens }).subtotal, dif = cent(d.total) > 0 ? soma - certo : 0;
    const avulso = !d.idCliente || simples(d.cliente) === 'consumidor final';
    return { tipo: 'venda', itens, desconto: { tipo: 'valor', valor: Math.min(soma, Math.max(0, dif)) }, daProposta: { id: n.id, numero: n.numero, fora, extra: Math.max(0, -dif) },
      vendedor: d.idVendedor && d.vendedor ? { id: d.idVendedor, nome: d.vendedor } : null,
      cliente: avulso ? AE.novaVenda().cliente : { tipo: 'cadastrado', id: d.idCliente, nome: d.cliente, documento: d.documento, telefone: d.telefone } };
  }
  function gerar() {
    const n = escolhida; if (imprimindo || !n || !lida) return;
    const ja = AE.bling.pedidoDaProposta(n.id);
    if ((n.virou || ja) && !certeza) {
      certeza = true; ref.gerar.textContent = 'Gerar outra venda';
      dizer(ja ? 'Esta proposta já virou o pedido ' + ja + ' neste computador.' : 'Esta proposta já virou venda no Bling.', 'atencao'); return;
    }
    const v = vendaDe(n, lida);
    if (!v.itens.length) { dizer('Nenhum produto desta proposta tem cadastro no Bling.', 'erro'); return; }
    const m = AE.abrirVenda(v); if (m) { dizer(m, 'erro'); return; }
    volta = null; fechar(); const b = document.querySelector(v.vendedor ? '#t2-busca' : '#t1-busca-vendedor'); if (b) b.focus();
  }
  async function imprimir() {
    const n = escolhida, f = ref.papel.querySelector('iframe'), v = modo === 'vendas';
    if (imprimindo || !n || (v && !f)) return;
    imprimindo = true; ref.imprimir.disabled = true; dizer(v ? 'Imprimindo a nota ' + n.numero + '…' : 'Abrindo a folha…');
    try {
      if (!v) { await AE.bling.imprimirProposta({ idBling: n.id }); dizer('Folha enviada para a janela de impressão.', 'certo'); } else {
        const w = f.contentWindow;
        await Promise.race([Promise.all([...w.document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; }))), espera(4000)]);
        const t = Date.now();
        // print() volta na hora; o fim é o afterprint. O Chrome não conta se a pessoa cancelou.
        await Promise.race([new Promise((r) => { w.addEventListener('afterprint', r, { once: true }); w.focus(); w.aeImprimir(); }), espera(120000)]);
        dizer(Date.now() - t < 1500 ? 'Enviada para a impressora deste computador.' : 'Confira no papel se a nota saiu.', 'certo');
      }
      await espera(2500);                               // clique repetido não vira segunda via
    } catch (e) { dizer((!v && e && e.message) || 'Não consegui imprimir. Feche o histórico e tente de novo.', 'erro'); }
    imprimindo = false; ref.imprimir.disabled = !escolhida;
  }

  // não prende a tela: dá para fechar ou ver outra nota enquanto o caixa imprime; a resposta aparece mesmo assim
  const mandando = new Map(); // id da nota -> último texto
  async function mandarAoCaixa() {
    const n = escolhida; if (imprimindo || !n || mandando.has(n.id)) return;
    const contar = (t, tipo, fim) => {
      if (fim) mandando.delete(n.id); else mandando.set(n.id, t);
      if (!painel.hidden && escolhida && escolhida.id === n.id) { dizer(t, tipo); ref.noCaixa.disabled = !fim; } else if (fim) balao('Nota ' + n.numero + ': ' + t, tipo);
    };
    contar('Mandando a nota ' + n.numero + ' para o caixa…');
    try { contar(await AE.bling.imprimirNoCaixa(n, (t) => contar(t)), 'certo', true); } catch (e) { contar((e && e.message) || 'O Bling não respondeu.', 'erro', true); }
  }
  let tBalao = 0;
  function balao(t, tipo) { ref.balao.textContent = t; ref.balao.dataset.tipo = tipo; ref.balao.hidden = false; clearTimeout(tBalao); tBalao = setTimeout(() => { ref.balao.hidden = true; }, tipo === 'erro' ? 20000 : 8000); }

  // ---------- abrir e fechar ----------
  function montar() {
    const trocar = (f) => () => { if (imprimindo) return; f(); carregar(); };
    casa = el('div', { id: 'ae-historico', class: 'ae-pdv-ui' });
    raiz = casa.attachShadow({ mode: 'open' });
    const css = el('style'); css.textContent = CSS;
    // duas telas separadas, uma por botão: vendas e propostas (pedido do Alisson, 29/12)
    ref.abas = [['vendas', 'Vendas'], ['propostas', 'Propostas']].map(([m, t]) => el('button', { type: 'button', class: 'aba', 'data-modo': m, 'aria-expanded': 'false', onmousedown: (e) => e.preventDefault(), onclick: () => abrir(m) }, t));
    ref.nome = el('h2');
    ref.dias = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['30', DIAS_LISTA + ' dias']].map(([d, t]) => el('button', { type: 'button', 'data-dia': d, onclick: trocar(() => { periodo = d; }) }, t));
    ref.data = el('input', { type: 'date', 'aria-label': 'Outro dia', title: 'Outro dia', onchange: () => { if (imprimindo || !/^20\d\d-\d\d-\d\d$/.test(ref.data.value) || ref.data.value > diaDe(0).iso) return; periodo = ref.data.value; carregar(); } });
    ref.busca = el('input', { type: 'search', 'aria-label': 'Procurar no histórico', autocomplete: 'off', oninput: () => { if (linhas.length) pintar(); } });
    ref.conta = el('span', { class: 'conta', role: 'status' });
    ref.corpo = el('div', { class: 'lista', tabIndex: -1 });
    ref.abertos = el('p', { class: 'abertos', hidden: true });
    ref.titulo = el('h3'); ref.papel = el('div', { class: 'papel' }); ref.diz = el('p', { class: 'diz', role: 'status' });
    ref.imprimir = el('button', { type: 'button', class: 'forte', disabled: true, onclick: (e) => { if (e.detail < 2) imprimir(); } });
    ref.gerar = el('button', { type: 'button', class: 'forte', id: 'gerar', hidden: true, disabled: true, onclick: (e) => { if (e.detail < 2) gerar(); } }, 'Gerar venda');
    ref.noCaixa = el('button', { type: 'button', class: 'caixa', hidden: true, disabled: true, onclick: (e) => { if (e.detail < 2) mandarAoCaixa(); } }, 'Imprimir no caixa');
    painel = el('section', { class: 'painel', hidden: true, role: 'dialog', 'aria-label': 'Histórico' },
      el('header', {}, ref.nome, el('button', { type: 'button', class: 'x', onclick: fechar }, 'Fechar (Esc)')),
      el('div', { class: 'filtro' }, ref.dias, ref.data, ref.busca, ref.conta, el('button', { type: 'button', onclick: trocar(() => {}) }, 'Atualizar')),
      el('div', { class: 'esq' }, ref.corpo, ref.abertos),
      el('div', { class: 'dir' }, ref.titulo, ref.papel, ref.diz, ref.gerar, ref.noCaixa, ref.imprimir));
    ref.balao = el('p', { class: 'balao', role: 'status', hidden: true, onclick: () => { ref.balao.hidden = true; } });
    raiz.append(css, ref.balao, el('div', { class: 'abas' }, ref.abas), el('div', { class: 'fundo', hidden: true, onclick: fechar }), painel);
    casa.addEventListener('keydown', tecla);
    // o botão em foco pode sumir (Tentar de novo): com a tela aberta, o teclado continua sendo dela
    document.addEventListener('keydown', (e) => { if (casa.isConnected && !painel.hidden && !e.composedPath().includes(casa)) tecla(e); }, true);
    ['keyup', 'keypress'].forEach((t) => casa.addEventListener(t, (e) => e.stopPropagation()));
  }
  function tecla(e) {
    e.stopPropagation();                                // atalhos do Bling não disparam por baixo
    if (painel.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); fechar(); return; }
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || raiz.activeElement === ref.data) return;
    e.preventDefault();
    const f = filtradas(), i = f.findIndex((n) => escolhida && n.id === escolhida.id), n = f[Math.max(0, Math.min(f.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { escolher(n); const tr = ref.corpo.querySelector('tr.sim'); if (tr) tr.scrollIntoView({ block: 'nearest' }); }
  }
  function abrir(m) {
    clearTimeout(tApagar); volta = document.activeElement; modo = m; periodo = m === 'vendas' ? 'hoje' : '30'; ref.busca.value = '';
    ref.nome.textContent = m === 'vendas' ? 'Histórico de vendas' : 'Histórico de propostas'; painel.setAttribute('aria-label', ref.nome.textContent);
    painel.hidden = false; raiz.querySelector('.fundo').hidden = false; ref.abas.forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.modo === m)));
    ref.busca.focus(); carregar();
  }
  function fechar() {
    if (imprimindo) return;
    vez++; painel.hidden = true; raiz.querySelector('.fundo').hidden = true; ref.abas.forEach((b) => b.setAttribute('aria-expanded', 'false')); escolher(null);
    if (volta && volta.isConnected && volta.focus) volta.focus();
    clearTimeout(tApagar); tApagar = setTimeout(largarQuadro, 10 * 60000); // aberto de novo logo, responde na hora; depois, não pesa
  }
  AE.historicoAberto = () => !!casa && casa.isConnected && !painel.hidden;
  // só existe junto com a tela nova
  AE.historico = (sim) => { if (sim) { if (!casa) montar(); document.body.append(casa); } else if (casa) { imprimindo = false; if (!painel.hidden) fechar(); largarQuadro(); casa.remove(); } };
})();

// ---------- partida do beta ----------
// Roda ao lado do script 3.0.3 e não mexe nele: só põe dois botões na página.
// Buscas, proposta e pedido são reais. O pedido fica em aberto para o caixa, ou já sai com a NFC-e se a pessoa pedir.
(function () {
  'use strict';
  const VERSAO = '4.0.0-beta.32', el = AE.el;
  AE.ajudaDesligada = true; // F1 só vale com o beta aberto

  const css = document.createElement('style'); css.id = 'ae-beta-css'; css.textContent = `
.ae-app :where(button,input,select,textarea,label,table,th,td,h2,h3,p,ul,ol,li){float:none;letter-spacing:normal;text-transform:none;text-indent:0;text-shadow:none}
.ae-app :where(button,input,select,textarea){width:auto;height:auto;max-width:100%;margin:0;box-shadow:none}
.ae-app :where(label){width:auto;color:inherit}
.ae-app :where(table,tr,th,td){background:none}
@font-face{font-family:"AE Poppins";font-weight:600;font-display:swap;src:url(data:font/woff2;base64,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) format("woff2")}
@font-face{font-family:"AE Poppins";font-weight:700 800;font-display:swap;src:url(data:font/woff2;base64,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) format("woff2")}
.am-emb i{position:absolute;inset:0;background:url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPAAAADwCAMAAAAJixmgAAAWfmNhQlgAABZ+anVtYgAAAB5qdW1kYzJwYQARABCAAACqADibcQNjMnBhAAAAFlhqdW1iAAAAR2p1bWRjMm1hABEAEIAAAKoAOJtxA3VybjpjMnBhOmRiNDFiZjRkLWVhZjEtNGJiZS04ZTJhLWZhZTMzNGY4ODE0OAAAAAOTanVtYgAAAClqdW1kYzJhcwARABCAAACqADibcQNjMnBhLmFzc2VydGlvbnMAAAAAuGp1bWIAAABEanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5pbmdyZWRpZW50LnYzAAAAABhjMnNoYOFA5xqiIN0S5Kxo2I9iJQAAAGxjYm9yo2lkYzpmb3JtYXRpaW1hZ2UvcG5namluc3RhbmNlSUR4LHhtcDppaWQ6YjMyNjJjODktZjY2NS00NGEzLWI5YTMtYTcwMTg4ZDAwYWY1bHJlbGF0aW9uc2hpcGhwYXJlbnRPZgAAAeJqdW1iAAAAQWp1bWRjYm9yABEAEIAAAKoAOJtxE2MycGEuYWN0aW9ucy52MgAAAAAYYzJzaDvMgXKkqWWDgHCHO0yuTe4AAAGZY2JvcqJnYWN0aW9uc4KiZmFjdGlvbmtjMnBhLm9wZW5lZGpwYXJhbWV0ZXJzoWtpbmdyZWRpZW50c4GiY3VybHgtc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5pbmdyZWRpZW50LnYzZGhhc2hYIPIl7FZuUa2x8AqR4zFkqIhcxkImzTYpcxgukAO/Fg1vpGZhY3Rpb254HWNvbS5hbnRocm9waWMuY2xhdWRlLnByb3ZpZGVkanBhcmFtZXRlcnOheB9jb20uYW50aHJvcGljLm9yaWdpbi1jb25maWRlbmNlZ3Vua25vd25rZGVzY3JpcHRpb254ZkNsYXVkZSBwcm92aWRlZCB0aGlzIGZpbGUgYXQgdGhlIHJlcXVlc3Qgb2YgYSB1c2VyIGFuZCBtYXkgaGF2ZSBjcmVhdGVkIG9yIG1vZGlmaWVkIHRoZSBmaWxlIGNvbnRlbnRzLm1zb2Z0d2FyZUFnZW50oWRuYW1lZkNsYXVkZXJhbGxBY3Rpb25zSW5jbHVkZWT1AAAAyGp1bWIAAABAanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5oYXNoLmRhdGEAAAAAGGMyc2jMGEwtaaOE+NJyvecODUZMAAAAgGNib3KlY2FsZ2ZzaGEyNTZjcGFkTQAAAAAAAAAAAAAAAABkaGFzaFggasCVd+PWivI6dOr+eh9CtghVBIBmMitF+LZWmG5HvcdkbmFtZW5qdW1iZiBtYW5pZmVzdGpleGNsdXNpb25zgaJlc3RhcnQYIWZsZW5ndGgZFooAAAI+anVtYgAAACdqdW1kYzJjbAARABCAAACqADibcQNjMnBhLmNsYWltLnYyAAAAAg9jYm9ypWNhbGdmc2hhMjU2aXNpZ25hdHVyZXhNc2VsZiNqdW1iZj0vYzJwYS91cm46YzJwYTpkYjQxYmY0ZC1lYWYxLTRiYmUtOGUyYS1mYWUzMzRmODgxNDgvYzJwYS5zaWduYXR1cmVqaW5zdGFuY2VJRHgseG1wOmlpZDoyYzllNWQ4Zi1iMDkxLTQ3MWMtODRkZS00MDA5ZjRiNjBmMzlyY3JlYXRlZF9hc3NlcnRpb25zg6JjdXJseC1zZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmluZ3JlZGllbnQudjNkaGFzaFgg8iXsVm5RrbHwCpHjMWSoiFzGQibNNilzGC6QA78WDW+iY3VybHgqc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5hY3Rpb25zLnYyZGhhc2hYIDYerCPapPB5sE5rncZMgn5rIiTUbrRoIL/Oo918F4pwomN1cmx4KXNlbGYjanVtYmY9YzJwYS5hc3NlcnRpb25zL2MycGEuaGFzaC5kYXRhZGhhc2hYIBvbda9NhHV0MFGQ9Vz7dpur/XjRiD4zvFTJ52QLqsz1dGNsYWltX2dlbmVyYXRvcl9pbmZvo2RuYW1lb0FudGhyb3BpYyBGaWxlc2d2ZXJzaW9uZTEuMC4wa3NwZWNWZXJzaW9uZTIuNC4wAAAQOGp1bWIAAAAoanVtZGMyY3MAEQAQgAAAqgA4m3EDYzJwYS5zaWduYXR1cmUAAAAQCGNib3LShFkCEqIBJhghWQIKMIICBjCCAY2gAwIBAgIUQOWgCu7COdC+uIP6BkIFPWdVEwAwCgYIKoZIzj0EAwMwSTEXMBUGA1UEChMOQW50aHJvcGljLCBQQkMxLjAsBgNVBAMTJUFudGhyb3BpYyBDb250ZW50IENyZWRlbnRpYWxzIFJvb3QgQ0EwHhcNMjYwODA3MTg0MzU2WhcNMjgwODA2MTk0MzU2WjBEMRcwFQYDVQQKEw5BbnRocm9waWMsIFBCQzEpMCcGA1UEAxMgQW50aHJvcGljIENsYXVkZSBDb250ZW50IFNpZ25pbmcwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASYegpry1AYBRTVNL1CpTlbROnY3dey+UrsF9C3phYrATN3ZHf93Mo8RQN0KOUuOn19P4oWNFWe5n2/She9N7eTo1gwVjAOBgNVHQ8BAf8EBAMCB4AwFQYDVR0lBA4wDAYKKwYBBAGD6F4CATAMBgNVHRMBAf8EAjAAMB8GA1UdIwQYMBaAFM5R4gSBTmRbI/jjxM+aPpzB11zCMAoGCCqGSM49BAMDA2cAMGQCMDFzHRSeAXrSy1WOzkbhPZ6Km2wGTmZ/2gK18k8BQGXyqz88Rdrz6CTX9flAnYNVxgIwcF9c3fVhqmJKpi+UhasNUMko69cyX6STPfta3Q8EjyzDjzoyrol46FP6VFHhvUcJoWNwYWRZDZ4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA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) center/100% no-repeat}
.am-nome{flex:none;width:240px;height:24px;background:url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAn8AAABACAMAAABcI+GYAAAWfmNhQlgAABZ+anVtYgAAAB5qdW1kYzJwYQARABCAAACqADibcQNjMnBhAAAAFlhqdW1iAAAAR2p1bWRjMm1hABEAEIAAAKoAOJtxA3VybjpjMnBhOmZhNzEzMGIyLWI4OWYtNDExYy04MGE0LWNmZTJhYTE2OTU2NAAAAAOTanVtYgAAAClqdW1kYzJhcwARABCAAACqADibcQNjMnBhLmFzc2VydGlvbnMAAAAAuGp1bWIAAABEanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5pbmdyZWRpZW50LnYzAAAAABhjMnNo0EUTRi1lv/YF8LqYi/7juAAAAGxjYm9yo2lkYzpmb3JtYXRpaW1hZ2UvcG5namluc3RhbmNlSUR4LHhtcDppaWQ6NDk5YjgxMTItZmRhNy00MTQ2LWE0NWUtY2VkYTYxOGU3NGQzbHJlbGF0aW9uc2hpcGhwYXJlbnRPZgAAAeJqdW1iAAAAQWp1bWRjYm9yABEAEIAAAKoAOJtxE2MycGEuYWN0aW9ucy52MgAAAAAYYzJzaJ+iCxbL69ALr0nJjlXWShoAAAGZY2JvcqJnYWN0aW9uc4KiZmFjdGlvbmtjMnBhLm9wZW5lZGpwYXJhbWV0ZXJzoWtpbmdyZWRpZW50c4GiY3VybHgtc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5pbmdyZWRpZW50LnYzZGhhc2hYIJQszC6492bhGaVgeFB8ctPYEIifwFHJ1QWYdNuvSLnwpGZhY3Rpb254HWNvbS5hbnRocm9waWMuY2xhdWRlLnByb3ZpZGVkanBhcmFtZXRlcnOheB9jb20uYW50aHJvcGljLm9yaWdpbi1jb25maWRlbmNlZ3Vua25vd25rZGVzY3JpcHRpb254ZkNsYXVkZSBwcm92aWRlZCB0aGlzIGZpbGUgYXQgdGhlIHJlcXVlc3Qgb2YgYSB1c2VyIGFuZCBtYXkgaGF2ZSBjcmVhdGVkIG9yIG1vZGlmaWVkIHRoZSBmaWxlIGNvbnRlbnRzLm1zb2Z0d2FyZUFnZW50oWRuYW1lZkNsYXVkZXJhbGxBY3Rpb25zSW5jbHVkZWT1AAAAyGp1bWIAAABAanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5oYXNoLmRhdGEAAAAAGGMyc2jP1BiRs9WpREZxv6K9OmPOAAAAgGNib3KlY2FsZ2ZzaGEyNTZjcGFkTQAAAAAAAAAAAAAAAABkaGFzaFgg0z0np+5jgYmg+p95YYM2/Eucx84Yun8Qj10U3jJk0HVkbmFtZW5qdW1iZiBtYW5pZmVzdGpleGNsdXNpb25zgaJlc3RhcnQYIWZsZW5ndGgZFooAAAI+anVtYgAAACdqdW1kYzJjbAARABCAAACqADibcQNjMnBhLmNsYWltLnYyAAAAAg9jYm9ypWNhbGdmc2hhMjU2aXNpZ25hdHVyZXhNc2VsZiNqdW1iZj0vYzJwYS91cm46YzJwYTpmYTcxMzBiMi1iODlmLTQxMWMtODBhNC1jZmUyYWExNjk1NjQvYzJwYS5zaWduYXR1cmVqaW5zdGFuY2VJRHgseG1wOmlpZDphN2E3MzY0OC1kMTEyLTQxYTUtYmEyNC05NTA0YzlkNTM1ZmNyY3JlYXRlZF9hc3NlcnRpb25zg6JjdXJseC1zZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmluZ3JlZGllbnQudjNkaGFzaFgglCzMLrj3ZuEZpWB4UHxy09gQiJ/AUcnVBZh0269IufCiY3VybHgqc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5hY3Rpb25zLnYyZGhhc2hYIGA/Pr9vOG4xx6laoqkBHP2cr4BKyB4qyTSHt8Lu6QkOomN1cmx4KXNlbGYjanVtYmY9YzJwYS5hc3NlcnRpb25zL2MycGEuaGFzaC5kYXRhZGhhc2hYIMFeSox+tfXZp0UOx7B3WC9Lp9DxZBREbVSDnNjEGZU5dGNsYWltX2dlbmVyYXRvcl9pbmZvo2RuYW1lb0FudGhyb3BpYyBGaWxlc2d2ZXJzaW9uZTEuMC4wa3NwZWNWZXJzaW9uZTIuNC4wAAAQOGp1bWIAAAAoanVtZGMyY3MAEQAQgAAAqgA4m3EDYzJwYS5zaWduYXR1cmUAAAAQCGNib3LShFkCEqIBJhghWQIKMIICBjCCAY2gAwIBAgIUQOWgCu7COdC+uIP6BkIFPWdVEwAwCgYIKoZIzj0EAwMwSTEXMBUGA1UEChMOQW50aHJvcGljLCBQQkMxLjAsBgNVBAMTJUFudGhyb3BpYyBDb250ZW50IENyZWRlbnRpYWxzIFJvb3QgQ0EwHhcNMjYwODA3MTg0MzU2WhcNMjgwODA2MTk0MzU2WjBEMRcwFQYDVQQKEw5BbnRocm9waWMsIFBCQzEpMCcGA1UEAxMgQW50aHJvcGljIENsYXVkZSBDb250ZW50IFNpZ25pbmcwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASYegpry1AYBRTVNL1CpTlbROnY3dey+UrsF9C3phYrATN3ZHf93Mo8RQN0KOUuOn19P4oWNFWe5n2/She9N7eTo1gwVjAOBgNVHQ8BAf8EBAMCB4AwFQYDVR0lBA4wDAYKKwYBBAGD6F4CATAMBgNVHRMBAf8EAjAAMB8GA1UdIwQYMBaAFM5R4gSBTmRbI/jjxM+aPpzB11zCMAoGCCqGSM49BAMDA2cAMGQCMDFzHRSeAXrSy1WOzkbhPZ6Km2wGTmZ/2gK18k8BQGXyqz88Rdrz6CTX9flAnYNVxgIwcF9c3fVhqmJKpi+UhasNUMko69cyX6STPfta3Q8EjyzDjzoyrol46FP6VFHhvUcJoWNwYWRZDZ4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2WEA4tlCA5vs9LhDF8OI3q7SF3Gh5v3vFZ2CiOJaCCxdtYBHcdXHI76ZGyOYOQBf1uppod4Wv3JqHcfPV57348fNz0yjJdQAAAEhQTFRFAAAA////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAhgpgiwAAABh0Uk5TAP4OMW/QUK2PAAAAAAAAAAAAAAAAAAAAoJs2jwAADHFJREFUeJztnVeiozAMRYNN2/+KJyEUlStZgAnJzOjrveAiS8fdhsfjFyS36W4VvlJSm+9W4R+QPDbd3Tp8o6S2a/7zd7U86Wua4Vjc1Ldt/5e6KPXd0zBXFC7ltm3z/x7nJelF30H+Xu3DFPkvJPBN3yX85WFKuevrJ/1rMtN3jL81ctP9bQAu9F3BX79YrWmrp/1bsrRfB/lrV0M23a90JmkVp/9L/bCWrDp/ebNa80+3gIS+Q/wlYsifqcp9QGVC3wX8jSTxn6m29YXRd4i//mT8W4S02QZ/mdJXn7/UXZl6UAcq92jQMzMc4qel8W9ev0kFWQOW2j9B3wX8sdTv6YDHjsgdKiRp5fGAmb+Jv75zZVgBLPDXCrt0PW4fcr/KTstx/m5p/7gK4+0aHKLvu/pfyY3EKMrfyKINBn2RbtwS3v/e0vsxx92iA+WvO7r1xix580zuCv68WnmcP6bqcAt/ovO7wXUbf1YHE5H+bkNuUp8/v084wR+ttl/Q/d7SdS0q2B1MSFYv3I1fbf6KfcIJ/h55BfCeTkPZ6vO14M3f+W2z90rZ4R68nlTlL1CeM/w90tjVMf8hUXPPG9ZuX/wdm3SolHL+ho30ivyF+oRT/L2s1t9mtexY51OSvqDJqirV+As2Sif5u1OAqT7eEN+06n2dUKN22sDh9b+oXX6XvwTM82NF+EKhPJza/ziQ33ntPym6+93VAT/HW681d6MB85/CwOHgS6zX2GVX6CmP0HBnCby/dQ7zEOBv0dnTYzd/+0Z8mwaBOGmXG/kK+yzYoWlY5V3I1I9L69mNapic2sF5KiRvgZ/BjTF3vykwLxXkSYF5yyarx0KhTd2nDIUTv0+NaFiVhevnavyVdZ6MQsJ0i4JjsnROU9HmViaNg4zBNcgjmaGWPJn6TZc1LM1Chgfdr7UHR5rK4aFOrDyzo5plAbY3w0i9moPD1QDp1WVzflaX+BIUII+qqI5Oat//PT33s7A1NcXnL6IzbEAmWfgjRn39vxzTXfjrVAwi0sm+1ZLU932agK4w2+UncXEHzAsiT6y8ZNUsgVmNebJB+XrOQxHIvbrlEeAvYTcZOsHQr8J9lD9TZ+advfytfovwh5zcED9zfdGs/zXVcvgj2tMWC7qFFQSvMMwTO4Mo3L7bBpTFZF4l65Zl/jK2o6GTEfpZuE/yZ/i+Eds7O/nbNCvzp5eG17igdzJCP6u4zR950iXZUEuhz60Frsk0prfBvphdxkbBwWaVJF6RP285TuvUW0G79EH+PJ2p+/fxp+8o2PzZlbYBLZQdurf5Y8X3RwJ4qqzk6U48ppxEtTZO2Dk17JKenQxRheFw+KvBcrBh4vca+lhZCDnPn43VJDkQEPBHy1bir+BuAaDnSJorj0QakcyKgqwW4o+3TPppXOtJGIDEqyyPAn8OUDqPYCmv5q+wgUIA3MNfR81d4M9t/ZgGUyqe06mw0tOqkfRMSUjQM37N5VoXannDvWI5xeevrDYNXawRKJKSs/yVqgxptffwh1Iw+CvboYuNQoV4ZiocBYu2DK54LVM3jOPoXHg4xJ8yZNcp05K+JGzIK/mTOk92Eb8t+V/En0wWWI1YoFxfFqGFV7z5ZlMFGdo+59zrRSrvqVnHxnltVawGkt7xEH880tBP+189N+9WlWUZu9Eq4pX8Me2WxfgkllSXJfGXguTJmBc5wx+P1LV5uqIsFgPXpkHWF9tqjD/R/fKhgp6BiIIM61o8WvjZVu/EU8PMdErHY2yNk8Vfq3y5wcFO15JM+PBmzUNw2dtFjPLnH+qE/DFD00UopjQdtnq8W/wNDn98OLepwAdMqwl487ctUKtrjZw/Nd/wO2BekNEdrPKnoNgPceuD4w7maQ/N37uarRUd8mder2YmHmBbwQshBgZR/l59JxdKJOSP6szxTcZV9F38vTumxWqQPxaHqcAABEmI6Zwa4dNnOmd3fcHACBVysHFqIE6S9h49E/zJ5WnEHzMNz4S1jBnkIOfqHMAof1poTMQfVUzSRMuDBxkl/uQ5X8hfsAa0IAe5nipMgRUb9E+6A2bZSGB4NjLuCGLSkuhBkl5eljd8VQON+KMcy0xa9YzRqvfw+HBVqWxaQ0iJP/KbdgJ+GOdPDQcQf7QGyJUQmtysgf8KD94C4geLVpQJvcJt2FCprJ+il9yEB5vrU+ZVPT5A/I0gmVXlYbsRPio1SwPg6/jzfGAMkcL86YqO+IO9zyKjvEfv9DHqcYN/R32iC5HOxn1JDmrr/L0spB31KogCEqSpuBPRJFOA8waw6YLlDH+FbSi4SRDlD1QqlB3JA22Zbn/JWStcN2ajL/jzFoumJXP2nnGT66d0gUD/hHwNWgFvwPjA/PkxHC3hESC3B6Byhr/CLgB0W5Q/UAcBf/7IyNMIGpk1gNvPsJn3OmDaJbpaAN8BNmghey3ABoUX/IE8fKWUodCgkwXAo38tZ/ijgAG70Kk16rZc/tCxFcDfvivpxfcu0m5jy5f8iFeSnJEnqJj+U81GeKML8ldoGQB/gWv1VCW8bAeacShn+Ctu/a4CV6Zc/gAegL9CDMco2Mjw/IEx0jOwFGrt5o883c/fol/h9AngL3peRauE6/2B8y9ajI3e5efwDiAetnv8oebJ5y9yFajYW1Oe12ytjtZOrTJ/YSsjmlBBz/NH8sT8HTn/J+++sSscn+UPNU838WfmYb/F5wf5i/aXWqVq/O3ef/tl/ozrDERloPFoBuZO+M/fR87f/zJ/uLCAPzbU5lejzeRuG/+Bkfk1/e8V478L+ds9//ie/pctSg5M6F1S62TwZ/kD63/7+btr/rubv/j8d/f6y37+ds5/sVHA/DdYyVgrUJc/Wm1y7HXd+/mrvf5XCrDIGf7oT9HXmNflb+eqfXH9j9YonaknzMiV+aNXP8uFFOUI8ne8JkNLUsdcxh8wVVEq81fsB6wyYE/SrVkdxRPmhcr87X9nzn7+KDABS7aF4IUN6LCmUOd1/9cw/9H89vMHDx/ZUtqVZAcg3j+Fx7g9TqcGf6XrxloO8Dc4mSSyq5WVpdDGu3s8a4emUOeVP34pMSSV+XP38sm3Hnp9/sU/MTHzF1/7MC6S1eDPnW1qNh5H+HOPLOh6W3iFPpsZXHf/wz8ETOxy1fjPPbKQ9PyUAqarLT9/KEtdkgQTqsGfe8oHHsA9wJ/TorGTvL3O1j2TfSV/3oEBqgMxc2X+vBN9YAzCDOPx2sz8RS8LN6wVqM2fM24o3v+I8oeOizt58LqazfBaYy6n+KM6ixGg1UB760wH+GOQOdfzM9BKLhqLme4UnvwPvw+Fc6/NH2OD3fUxKtQB/kRSCYbGYy8eXl2kufD+JasZtBIw9TqjMM4wI8wfG6BRABlO+GA6daW+ACeCd3BdCRenNn/i3opxnTN4y+Fh3b/kl4mNu7QJpDFl3k6LbOrmaxPn78D9S+P2o3CmMTVcLuuuy4NH+BNXbRYVxC3UVQM5n3hf5U7ovY6ieMaGHTy2Xp0/+XkzeGEd9zJh/uT1r25s21ZejLZcP0XgW0IoCy0tjy9lRLyTInGd59vcogrwa45AQzCmiPOn38DwtJqwjfdmAMtqzcMf384CF2Lr8xdYBo/esn6YhwPKa02sgymGBlkoKeyhFb+/ENiD455DI/oz/EWmqPSNAeEZxUN0v9h+ENH6/JW9zRQ8xl/ZNsyV0e3XS/kr6yy6dYTLKf7KdmAuCFfb2J0wGOYC/krVrLPQ2MFfsZUVrvTayyrn7yPfnynprFY5ALDn+Cu9m8xZsVBByd+h7hd3wFfw5wMo7pgf5K/gTDlBcAzfHzj/B8tV5K/QAurigwboHH8FANWbRG1Hjvz8n3+5ExQn69/q8ee959B5lcMu/jxngjcZm4Zvj5w/hZmW+XPdj+bU2v8n+XNLAexvATgmxl/sSja6aXgNf467Ze04zB9+NfukKqyB0JSvd+V/kL+H+QJy45twSunT/JltA3r9+MN46/zTi4y/4mkZZcHYRP4wf4biwMrH+TMox9+pwaGnDuej/KGPb6jPLxCRn1w5z5+hgfUBEBB68iLjj54IcY730A64Vz/V5e+hPrTSwa+xnuFPW8f/lA/XaNHns/w95i8VEfG/xsq+IrWfP3g9U64huxoIG89hGX85yxdk4pR0OPqTH8F9inNNuR3f7wMaRuvLWIVEAnn0xTyYRkvg7TWUMeMxYyBJIKDVqKw6D23gU8ApyQR9xyBHWxpQS9gln/2IrZb/AIOidEvX0/cUAAAAAElFTkSuQmCC) center/100% no-repeat}
/* ---------- a tela: trabalho à esquerda, a comanda sempre à direita ---------- */
.ae-app{--ae-vermelho:#D8131A;--ae-verde:#2E7D43;--ae-tinta:#232527;--ae-suave:#565B60;--ae-linha:#CDD0D3;--ae-fundo:#F1F2F3;--am-preto:#232527;--am-vermelho:#D8131A;--am-prata:#E4E7E9;--am-luz:#FFD56B;--am-luz2:#FFF3CF;--am-titulo:"AE Poppins",Poppins,Inter,system-ui,sans-serif;--am-mola:cubic-bezier(.3,1.6,.5,1);--am-corre:cubic-bezier(.6,0,.2,1);
position:fixed;inset:0;z-index:99980;overflow:hidden;text-align:left;background:#fff;color:var(--ae-tinta);font:500 16px/1.4 Inter,system-ui,sans-serif;display:grid;
grid-template:"topo topo" 76px "esq cabeca" auto "esq lista" minmax(0,1fr) "esq aviso" auto "esq conta" auto "esq desc" auto "esq total" auto "pe ir" 66px/minmax(0,1fr) minmax(400px,34%)}
.ae-app:focus{outline:0}
.ae-app *{box-sizing:border-box}
.ae-app [hidden]{display:none!important}
.ae-corpo,.ae-duas{display:contents}
.ae-esq{grid-area:esq;min-width:0;overflow:auto;padding:20px 26px 12px}
.ae-dir{grid-area:lista;position:relative;min-width:0;overflow:auto;padding:0 12px 8px;background:var(--am-prata);outline-offset:-3px}
.ae-app h2{margin:0 0 10px;font:600 20px/1.25 var(--am-titulo);letter-spacing:-.01em}
.ae-app h3{margin:0 0 8px;font:600 17px/1.3 var(--am-titulo);letter-spacing:-.01em}
.ae-app p{margin:0}
.ae-app section{margin-bottom:24px}
.ae-app button{min-height:44px;padding:0 16px;border:1px solid #8D9398;border-radius:6px;background:#fff;color:var(--ae-tinta);font:600 15px/1.25 var(--am-titulo);cursor:pointer}
.ae-app button:hover:not(:disabled){background-color:#F1F2F3}
.ae-app button:active:not(:disabled){opacity:.8}
.ae-app button:disabled{opacity:.55;cursor:default}
.ae-app button.ae-ok,.ae-app button.ae-ok:hover:not(:disabled){border-color:var(--am-preto);background:var(--am-preto);color:#fff}
.ae-app input,.ae-app select,.ae-app textarea{min-height:46px;padding:8px 12px;border:1px solid #8D9398;border-radius:6px;background:#fff;color:var(--ae-tinta);font:500 17px Inter,system-ui,sans-serif}
.ae-app input:focus,.ae-app textarea:focus{border-color:var(--am-preto)}
.ae-app input.ruim{border:2px solid var(--ae-vermelho)}
.ae-app :focus-visible{outline:3px solid #1A73E8;outline-offset:2px}
.ae-app .ae-campo{display:flex;flex-direction:column;gap:6px;margin-bottom:16px;font-size:15px;font-weight:600}
.ae-app .ae-dica{color:var(--ae-suave);font-size:14px}
.ae-app .ae-num{font-variant-numeric:tabular-nums;white-space:nowrap}
.ae-app kbd{display:inline-block;margin-left:9px;padding:1px 7px;border:1px solid currentColor;border-radius:4px;font:600 12px/1.4 Inter,system-ui,sans-serif;opacity:.75}

/* alto: marca e as três lâmpadas. As abas Vendas e Propostas moram no canto direito, por cima */
.ae-cab{grid-area:topo;display:flex;align-items:center;gap:14px;min-width:0;padding:0 232px 0 18px;background:var(--am-preto);color:#fff}
.am-emb{position:relative;flex:none;display:block;width:48px;height:48px}
.am-emb i:first-child{transition:transform .55s cubic-bezier(.3,1.5,.5,1)}
.am-emb i:last-child{clip-path:circle(40.2%)}
.ae-app .am-nome{width:200px;height:20px}
.ae-passos{flex:1;display:flex;align-self:stretch;max-width:690px;margin:0 auto;padding:0;list-style:none}
.ae-passos li{flex:1;position:relative;display:flex;margin:0;padding:0}
.ae-passos li:not(:first-child)::before,.ae-passos li:not(:first-child)::after{content:"";position:absolute;top:27px;right:calc(50% + 21px);width:calc(100% - 42px);height:3px;border-radius:2px;background:#4A4E52}
.ae-passos li:not(:first-child)::after{background:var(--am-luz);transform:scaleX(0);transform-origin:0 50%;transition:transform .35s var(--am-corre)}
.ae-passos li.ae-feito+li::after{transform:none}
.ae-app .ae-passos button,.ae-app .ae-passos button:hover:not(:disabled),.ae-app .ae-passos button:disabled{position:relative;flex:1;display:grid;justify-items:center;align-content:start;min-height:0;padding:9px 4px 0;border:0;border-radius:0;background:none;color:#C9CDD0;font-size:14px;line-height:1.2;opacity:1}
.ae-app .ae-passos button:hover:not(:disabled),.ae-app .ae-passos [aria-current] button{color:#fff}
.ae-app .ae-passos button:focus-visible{outline-offset:-4px;outline-color:#fff}
.ae-passos [aria-current] button::after{content:"";position:absolute;left:50%;bottom:0;width:112px;height:4px;margin-left:-56px;background:var(--am-vermelho)}
.am-bulbo{width:36px;height:36px;margin-bottom:3px;overflow:visible}
.am-bulbo .v{fill:#3B3F43;stroke:#8D9398;stroke-width:1.6;transition:fill .2s .22s,stroke .2s .22s}
.am-bulbo .h{fill:var(--am-luz);opacity:0;transition:opacity .25s .22s}
.ae-feito .am-bulbo .v,.am[data-pronta] [aria-current] .am-bulbo .v{fill:#FFE9AE;stroke:var(--am-luz)}
.ae-feito .am-bulbo .h,.am[data-pronta] [aria-current] .am-bulbo .h{opacity:.26}
.am[data-enviando] .ae-cab .am-emb i:first-child{animation:am-gira 1s linear infinite}

/* pé da esquerda: o que se usa pouco */
.ae-pe{grid-area:pe;display:flex;align-items:center;gap:4px;min-width:0;padding:0 14px;border-top:1px solid var(--ae-linha);background:#fff}
.ae-app .ae-pe button{padding:0 12px;border-color:transparent;background:none;color:var(--ae-suave);font-size:14px;white-space:nowrap}
.ae-app .ae-pe button:hover:not(:disabled){background:#F1F2F3;color:var(--ae-tinta)}
.ae-app .ae-pe #ae-espera{color:var(--ae-tinta)}
.ae-mais{position:relative}
.ae-menu{position:absolute;left:0;bottom:50px;z-index:5;display:grid;width:230px;padding:6px;border-radius:6px;background:#fff;box-shadow:0 0 0 1px var(--ae-linha),0 10px 28px rgba(35,37,39,.25)}
.ae-app .ae-menu button{color:var(--ae-tinta);text-align:left}
.ae-selo{margin-left:auto;padding-right:6px;color:#6A6F74;font-size:13px;white-space:nowrap}

/* comanda */
.ae-resumo{grid-area:cabeca;display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;min-height:52px;padding:6px 20px;background:var(--am-prata)}
.ae-resumo strong{flex:none;font:600 17px/1.25 var(--am-titulo)}
.ae-resumo span{min-width:0;overflow:hidden;color:var(--ae-suave);font-size:14px;text-align:right;text-overflow:ellipsis;white-space:nowrap}
.ae-app .ae-itens{margin:0;padding:0;list-style:none}
.ae-app .ae-itens li{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 12px;margin:0 0 6px;padding:9px 12px;border-radius:6px;background:#fff;overflow:hidden}
.ae-itens li>*{position:relative}
.ae-itens b{font-weight:600;line-height:1.25;overflow-wrap:anywhere}
.ae-itens .ae-num,.t2-tot{font:600 17px/1.3 var(--am-titulo);text-align:right;white-space:nowrap}
.ae-itens small{color:var(--ae-suave);font-size:14px}
.ae-itens li>small{grid-column:1/-1}
.ae-itens small.t2-alerta{color:#8A4B00;font-weight:600}
.t2-nota{align-self:center}
.ae-app .t2-parecidos,.ae-app .t2-parecidos:hover:not(:disabled){display:block;min-height:30px;padding:0;border:0;background:none;font-size:14px;text-decoration:underline;text-underline-offset:3px}
.t2-qtd{display:flex;gap:4px;align-self:end}
.ae-app .t2-qtd button{width:40px;min-height:40px;padding:0;border-color:#A9AEB3;font-size:19px;line-height:1}
.ae-app .t2-qtd input{width:58px;height:40px;min-height:0;padding:0 4px;border-color:#A9AEB3;font-size:16px;font-weight:600;text-align:center}
.ae-app .t2-qtd [data-tirar]{width:auto;padding:0 6px;border-color:transparent;color:#B01016;font-size:14px}
.ae-aviso{grid-area:aviso;padding:11px 20px;background:#FFC629;color:#1B1C1D;font:600 15px/1.35 var(--am-titulo)}
.ae-aviso:empty{display:none}
.ae-aviso[data-tipo="certo"]{background:var(--ae-verde);color:#fff}
.ae-aviso[data-tipo="info"]{background:#fff;box-shadow:inset 6px 0 0 var(--am-luz)}
.ae-app .ae-aviso button{min-height:32px;margin-left:8px;border-color:currentColor;background:none;color:inherit}
.am-treme .ae-aviso{animation:am-treme .32s linear}
.ae-conta{grid-area:conta;display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px;padding:0 20px;background:var(--am-preto);color:#D5D8DA;font-size:15px}
.ae-conta span{margin-left:auto}
.ae-app .ae-conta button,.ae-app .ae-conta button:hover:not(:disabled){padding:0;border:0;background:none;color:#fff;text-decoration:underline;text-underline-offset:4px}
.ae-total{grid-area:total;display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:8px 20px 12px;background:var(--am-preto);color:#fff;font:600 18px/1 var(--am-titulo)}
.ae-total strong{color:#FFE9AE;font-size:46px;font-weight:600;white-space:nowrap}
.am-d{display:inline-block;font:inherit;animation:am-digito .22s ease-out backwards}
.ae-app #ae-avancar,.ae-app #ae-avancar:hover:not(:disabled){grid-area:ir;position:relative;overflow:hidden;min-height:0;border:0;border-radius:0;background:#5C6166;color:#fff;font-size:20px;transition:background .2s}
.ae-app.am[data-pronta] #ae-avancar{background:var(--am-vermelho)}
.ae-app.am[data-pronta] #ae-avancar:hover:not(:disabled){background:#B90E15}
.ae-app.am[data-fim] #ae-avancar,.ae-app.am[data-fim] #ae-avancar:hover:not(:disabled){background:var(--ae-verde)}
.ae-app[data-fim] #ae-avancar kbd,.ae-app[data-enviando] #ae-avancar kbd{display:none}
.ae-app.am[data-enviando] #ae-avancar{opacity:1}
.ae-app #ae-avancar:focus-visible{outline-color:#fff;outline-offset:-6px}
.am-pronta-agora #ae-avancar::after,.am[data-enviando] #ae-avancar::after{content:"";position:absolute;inset:0 auto 0 0;width:40%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.5),transparent);animation:am-brilho .6s ease-out both}
.am[data-enviando] #ae-avancar::after{animation:am-brilho .7s linear infinite}

/* lista vazia: a luminária acende quando a venda pode começar e sobe com o primeiro produto */
.ae-vazio,.t2-vazio{display:flex;flex-direction:column;align-items:center;height:100%;padding:0 24px;color:var(--ae-suave);text-align:center}
.am[data-vazia] .ae-dir,.am[data-vazia] .ae-resumo{background:#D5D8DA;transition:background .3s}
.am[data-vazia] .ae-dir{padding:0;overflow:hidden}
.ae-app.am .ae-dir:has(.am-festa),.ae-app.am:has(.am-festa) .ae-resumo,.am[data-vazia][data-luz] .ae-dir,.am[data-vazia][data-luz] .ae-resumo,.am-sobe>div{background:#FFF8E6}
.am-lampada{flex:0 1 auto;width:min(100%,420px);height:66%;overflow:visible}
.am-lampada .c{fill:url(#am-cone);opacity:0}
.am-lampada .g{fill:#C3C7CA;transition:fill .15s}
.am[data-luz] .am-lampada .c{opacity:1}
.am[data-luz] .am-lampada .g{fill:#FFE08A}
.am-acende .am-lampada .c{animation:am-pisca .5s linear}
.am-acende .am-lampada .balanca{animation:am-balanca 1.5s ease-out;transform-origin:210px 0}
.am-oi{display:block;margin:4px 0;color:var(--am-preto);font:600 26px/1.2 var(--am-titulo)}
.am-sobe{grid-area:lista;position:relative;z-index:3;overflow:hidden;pointer-events:none}
.am-sobe>div{display:flex;justify-content:center;height:100%;animation:am-some .32s var(--am-corre) both}
.am-novo::before{content:"";position:absolute!important;inset:0;background:var(--am-luz);pointer-events:none;animation:am-clarao .8s ease-out both}
.am-entra{animation:am-chega-item .22s ease-out}

/* escolhas do tipo "um ou outro": o disjuntor */
.ae-app .ae-opcoes{display:grid;grid-template-columns:repeat(auto-fit,minmax(212px,1fr));gap:10px}
.ae-app .ae-opcoes button{position:relative;min-height:72px;padding:8px 58px 8px 16px;border:1px solid #B4B9BD;font-size:17px;text-align:left}
.ae-app .ae-opcoes button small{display:block;margin-top:2px;color:var(--ae-suave);font:500 14px/1.3 Inter,system-ui,sans-serif}
.ae-opcoes button::before,.ae-opcoes button::after{content:"";position:absolute;top:50%;pointer-events:none}
.ae-opcoes button::before{right:15px;width:30px;height:50px;margin-top:-25px;border-radius:4px;background:#E4E6E8;box-shadow:inset 0 0 0 1px #A9AEB3}
.ae-opcoes button::after{right:20px;width:20px;height:22px;margin-top:-22px;border-radius:3px;background:var(--am-preto);transform:translateY(22px);transition:transform .2s var(--am-mola),background .1s}
.ae-app .ae-opcoes button:hover:not(:disabled){border-color:var(--am-preto)}
.ae-app .ae-opcoes button[aria-pressed="true"],.ae-app .ae-opcoes button[aria-pressed="true"]:hover:not(:disabled){border-color:var(--am-preto);background:var(--am-preto);color:#fff;opacity:1}
.ae-app .ae-opcoes button[aria-pressed="true"] small{color:#D5D8DA}
.ae-opcoes button[aria-pressed="true"]::before{background:var(--am-luz2);box-shadow:inset 0 0 0 1px var(--am-luz)}
.ae-opcoes button[aria-pressed="true"]::after{background:var(--am-vermelho);transform:none}

/* Início */
.ae-app .t1-atalhos{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:10px}
.ae-app .t1-atalhos button{display:flex;align-items:center;gap:12px;min-height:62px;padding:8px 14px;border-color:#B4B9BD;font-size:16px;text-align:left}
.t1-atalhos i{flex:none;display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:var(--am-prata);font-style:normal}
.t1-atalhos button:hover i{background:var(--am-luz)}
.ae-app .t1-lista li[aria-selected="true"]{background:var(--am-luz2)}
.t1-espera{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px}
.ae-app .t1-espera button,.ae-app .t1-espera button:hover:not(:disabled){display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;align-items:center;min-height:70px;padding:9px 14px;border-color:#D9B44A;background:var(--am-luz2);font-size:16px;text-align:left}
.ae-app .t1-espera button:hover:not(:disabled){border-color:var(--am-preto)}
.t1-espera span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.t1-espera small{color:#4A4D50;font:500 14px/1.35 Inter,system-ui,sans-serif}
.t1-espera b{font-size:18px;font-weight:600;text-align:right}
.t1-espera u{font-size:14px;text-align:right;text-underline-offset:3px}

/* Produtos */
.t2-rot{display:block;margin:0 0 6px;font:600 20px/1.25 var(--am-titulo)}
.t2-busca{display:flex;gap:14px;align-items:center}
.ae-app .t2-busca #t2-busca{flex:1;min-width:0;height:58px;border:2px solid var(--am-preto);font-size:19px}
.t2-so{flex:none;display:flex;align-items:center;gap:9px;min-height:44px;font-weight:600;cursor:pointer}
.ae-app .t2-so input{width:22px;height:22px;min-height:0;accent-color:var(--am-preto)}
.t2-recado{display:flex;flex-wrap:wrap;gap:12px;align-items:center;min-height:24px;margin:10px 0 4px;font-weight:600}
.t2-recado:empty{display:none}
.ae-app .t2-origem{flex:none;max-height:38vh;overflow:auto;margin:10px 0 6px;padding:10px 14px;border:1px solid #E2C36B;border-radius:6px;background:#FFF6DC}
.t2-origem p{margin:4px 0 0}.t2-origem .t2-alerta{color:#8A4B00;font-weight:600}
.t2-origem ul{margin:0;padding:0;list-style:none}.t2-origem li{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 12px;padding:8px 0}.t2-origem li+li{border-top:1px solid #EBD9A4}
.t2-origem li>span:first-child{flex:1 1 180px;font-weight:600}
.ae-app .t2-origem .t2-modos button,.ae-app .t2-origem .t2-modos button:hover:not(:disabled){min-height:40px;border-color:#8D9398;background:#fff;color:var(--am-preto)}
.ae-app .t2-origem .t2-modos button[aria-pressed=true]{border-color:var(--am-preto);background:var(--am-preto);color:#fff}
.ae-app .t2-origem .t2-link{padding:4px 0;border:0;background:none;text-decoration:underline}
.t2-recado:empty,.ae-app .t2-recado[hidden],.ae-app .t2-quantos[hidden]{display:none}
.ae-app .t2-quantos{margin:12px 0 4px;padding:12px 16px;border-radius:6px;background:var(--am-luz2)}
.t2-quantos label b{display:block;font:600 20px/1.25 var(--am-titulo)}.t2-quantos label span{font-weight:600}
.t2-quantos-linha{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 6px}
.ae-app .t2-quantos-linha input{width:120px;height:52px;border:2px solid var(--am-preto);font:600 24px var(--am-titulo);text-align:center}
.ae-app .t2-quantos-linha button{min-width:56px;min-height:52px;padding:0 12px;font-size:17px}
.ae-app .t2-quantos p{min-height:22px;color:var(--ae-suave);font-weight:600}.ae-app .t2-quantos p.t2-alerta{color:#8A4B00}
.t2-recado.bom{color:var(--ae-verde)}
.t2-conta{min-height:22px;margin:10px 0 4px!important;color:var(--ae-suave)}
.t2-lista.velha{opacity:.45}
.t2-op{display:grid;grid-template-columns:28px minmax(0,1fr) 104px 104px 44px;gap:12px;align-items:center;min-height:58px;padding:6px 8px;border-bottom:1px solid #E3E5E7;cursor:pointer}
.t2-op:hover,.t2-op[aria-selected=true]{background:var(--am-luz2)}
.t2-op[aria-selected=true]{box-shadow:inset 4px 0 0 var(--am-preto)}
.t2-op b{display:block;font-weight:600;line-height:1.25;overflow-wrap:anywhere}
.t2-op small{color:var(--ae-suave);font-size:13.5px}
.t2-op strong{font:600 17px var(--am-titulo);text-align:right;white-space:nowrap}
.t2-est{font-size:15px;text-align:right}
.t2-op.zero b,.t2-op.zero strong{color:#63686D}.t2-op.zero .t2-est{color:#8A4B00;font-weight:600}.t2-op.zero .t2-cor{opacity:.45}
.t2-mais1{justify-self:end;display:grid;place-items:center;min-width:40px;height:40px;padding:0 4px;border:1px solid #8D9398;border-radius:6px;background:#fff;font:600 17px/1 var(--am-titulo)}
.t2-mais1.tem{border-color:var(--am-preto);background:var(--am-preto);color:var(--am-luz)}
.t2-cor{display:block;flex:none;width:26px;height:26px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(35,37,39,.35)}
.t2-cor.fio{height:12px;border-radius:6px}.t2-cor.nada{box-shadow:none}
.t2-rodape{padding:12px 0}
.t2-ultimos{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px}
.ae-app .t2-ultimos button{display:flex;align-items:center;gap:10px;min-height:54px;padding:6px 12px;border-color:#B4B9BD;font:600 15px/1.25 Inter,system-ui,sans-serif;text-align:left}
.t2-ultimos .nada{display:none}
.t2-lado{grid-area:desc;max-height:46vh;overflow:auto;padding:2px 20px 10px;background:var(--am-preto);color:#fff}
.t2-modos{display:flex;flex-wrap:wrap;gap:8px}
.ae-app .t2-modos button,.ae-app .t2-libera>button,.ae-app .t2-modos button:hover:not(:disabled),.ae-app .t2-libera>button:hover:not(:disabled){flex:none;padding:0 13px;border-color:#8D9398;background:none;color:#fff;white-space:nowrap}
.ae-app .t2-modos button[aria-pressed=true],.ae-app .t2-modos button.ae-ok{background:#fff;color:var(--am-preto)}
.ae-app .t2-lado #t2-desc{flex:1 1 90px;width:90px;min-width:0;min-height:44px}
.ae-app .t2-pct:empty{display:none}
.ae-app .t2-pct{margin-top:8px;color:#D5D8DA;font-size:14px}
.ae-app .t2-erro{margin-top:8px;color:var(--am-luz);font-size:14px;font-weight:600}
.ae-app .t2-erro.bom,.ae-app .t2-ok{color:#A9E0B6}
.t2-libera{margin-top:10px}
.ae-app .t2-libera>button{width:100%}
.t2-senha{display:block;margin-bottom:8px;font-size:15px;font-weight:600}
.ae-app .t2-senha input{display:block;width:100%;min-height:42px;margin-top:3px}
.t2-oculto{-webkit-text-security:disc}
.t2-ok{font-size:14px;font-weight:600}
.t2-libera .t2-modos{margin-top:8px}
.ae-app .t2-libera .t2-link{margin-top:2px;border:0;text-decoration:underline;font-size:14px}

/* Pagamento */
.ae-app .t3-formas button{font-size:16px}
.ae-app .t3-formas kbd{margin-left:7px;padding:0 6px}
.t3-pagar>*+*{margin-top:18px}
.t3-parte{padding-top:16px;border-top:1px solid #E3E5E7}
.ae-app .t3-parte>*+*{margin-top:14px}
.t3-op,.t3-linha{display:flex;flex-wrap:wrap;gap:8px;align-items:end}
.t3-linha{gap:10px 14px}
.t3-linha>strong{flex:1 1 130px;align-self:center;font:600 17px var(--am-titulo)}
.ae-app .t3-op button{min-height:50px;font-size:16px}
.ae-app .t3-op small{display:block;font:500 13px Inter,system-ui,sans-serif}
.ae-app .t3-op [aria-pressed=true],.ae-app .t3-op [aria-pressed=true]:hover:not(:disabled){border-color:var(--am-preto);background:var(--am-preto);color:#fff}
.ae-app .t3-vezes{display:grid;grid-template-columns:repeat(auto-fill,minmax(98px,1fr))}
.ae-app .t3-vezes button{padding:4px 6px}
.ae-app .t3-campo{margin:0}
.ae-app .t3-campo input{width:180px;min-height:50px;font:600 19px var(--am-titulo)}
.t3-campo input[readonly]{background:var(--ae-fundo)}
.ae-app .t3-dinheiro>.t3-op{gap:8px 14px}
.ae-app .t3-troco{display:flex;align-items:baseline;gap:14px;font:600 18px var(--am-titulo)}
.t3-troco b{font-size:44px;font-weight:600;line-height:1.1}
.t3-troco.falta b{color:#B90E15}
.t3-check{display:flex;gap:12px;align-items:center;font-weight:600;cursor:pointer}
.ae-app .t3-check input{width:24px;height:24px;min-height:0;accent-color:var(--am-preto)}

/* fim: o que falta decidir fica à esquerda, em cima da luz */
.ae-esq:has(.tp-pronta){display:flex;padding:24px;background:#FFF8E6}
.ae-app .tp-pronta{display:flex;flex-direction:column;align-items:center;gap:10px;max-width:640px;margin:auto;text-align:center;font-size:17px}
.ae-app .tp-pronta:focus{outline:0}
.ae-app .tp-pronta h2{margin:0;font-size:32px;font-weight:700}
.ae-app .tp-pronta p{color:#4A4D50}.ae-app .tp-pronta p strong{color:var(--ae-tinta)}
.ae-app .tp-botoes{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0}
.ae-app .tp-pronta .tp-botoes{justify-content:center}
.ae-app .tp-pronta button{min-height:56px;padding:0 24px;border-color:var(--am-preto);font-size:17px}
.ae-app .tp-quem{overflow-wrap:anywhere;line-height:1.6}
.ae-app .tp-lado textarea,.ae-app .tp-lado input{width:100%}
.ae-app .tp-lado #tp-validadeDias{width:120px}
.am-selo{position:relative;margin-bottom:8px}
.am-selo .am-emb{width:124px;height:124px}
.am-chegou .am-emb,.am-festa .am-emb{animation:am-chega .4s var(--am-mola) backwards}
.am-chegou .am-emb i:first-child,.am-festa .am-emb i:first-child{animation:am-volta-anel 1.1s cubic-bezier(.2,.7,.2,1) backwards}
.ae-app .t3-ncm{justify-items:center;text-align:center}
.am-festa~*{display:none!important}
.am-festa{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;padding:20px;color:var(--ae-suave);font-size:17px;text-align:center}
.am-festa .am-emb{width:132px;height:132px;margin-bottom:22px}
.am-festa strong{color:var(--am-preto);font:700 34px/1.15 var(--am-titulo);animation:am-sobe .3s .15s ease-out backwards}
.am-raios{position:absolute;left:50%;top:50%;width:0;height:0}.am-festa .am-raios{margin-top:-54px}
.am-raios i{position:absolute;left:-2px;top:-14px;width:5px;height:26px;border-radius:3px;background:var(--am-vermelho);opacity:0;animation:am-raio .75s .12s ease-out}
.am-raios i:nth-child(2n){background:var(--am-luz)}

@keyframes am-digito{from{transform:translateY(55%);opacity:0}}
@keyframes am-brilho{from{transform:translateX(-120%)}to{transform:translateX(300%)}}
@keyframes am-treme{20%{transform:translateX(-7px)}45%{transform:translateX(6px)}70%{transform:translateX(-4px)}}
@keyframes am-gira{to{transform:rotate(360deg)}}
@keyframes am-pisca{0%{opacity:0}12%{opacity:.9}22%{opacity:.1}38%{opacity:.8}48%{opacity:.3}100%{opacity:1}}
@keyframes am-balanca{0%{transform:rotate(0)}20%{transform:rotate(2.6deg)}45%{transform:rotate(-1.7deg)}70%{transform:rotate(.8deg)}100%{transform:rotate(0)}}
@keyframes am-some{to{transform:translateY(-101%)}}
@keyframes am-clarao{from{opacity:.85}to{opacity:0}}
@keyframes am-chega-item{from{transform:translateX(-34px);opacity:0}}
@keyframes am-raio{0%{opacity:0;transform:rotate(var(--r)) translateY(-70px) scaleY(.4)}35%{opacity:1}100%{opacity:0;transform:rotate(var(--r)) translateY(-150px)}}
@keyframes am-chega{from{transform:scale(.6);opacity:0}}
@keyframes am-volta-anel{from{transform:rotate(-540deg)}}
@keyframes am-sobe{from{transform:translateY(14px);opacity:0}}
@keyframes am-ida{from{transform:translateX(26px);opacity:0}}
@keyframes am-vem{from{transform:translateX(-26px);opacity:0}}
.am-ida .ae-esq>*{animation:am-ida .18s ease-out}
.am-volta .ae-esq>*{animation:am-vem .18s ease-out}

.ae-app .t1-opcoes{grid-template-columns:repeat(2,minmax(0,1fr))}
.ae-app .t1-entrada{display:block;width:100%;margin:0}
.ae-app .t1-cliente{margin-top:12px}
.ae-app .t1-lista{list-style:none;margin:4px 0 0;padding:4px;border:1px solid var(--ae-linha);border-radius:9px;background:#fff;max-height:280px;overflow:auto}
.ae-app .t1-lista[hidden]{display:none}
.ae-app .t1-lista li{min-height:44px;margin:0;padding:10px 12px;border-radius:6px;cursor:pointer}
.ae-app .t1-lista small,.ae-app .t1-marcado small{display:block;color:var(--ae-suave);font-size:14px}
.ae-app .t1-dica{margin:8px 0 0;min-height:21px;font-size:15px}
.ae-app .t1-dica.t1-falhou{color:#A50D26;font-weight:700}
.ae-app #t1-novo{margin-top:8px}
.ae-app .t1-novo{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;margin-top:10px;padding:14px;border:1px solid var(--ae-linha);border-left:8px solid var(--am-luz,#FFD56B);border-radius:6px;background:#fff}
.ae-app .t1-novo[hidden],.ae-app .t1-novo [hidden],.ae-app #t1-novo[hidden]{display:none}
.ae-app .t1-novo h3,.ae-app .t1-novo label:first-of-type,.ae-app .t1-novo p,.ae-app .t1-novo div,.ae-app #t1-novo-salvar{grid-column:1/-1;margin:0}
.ae-app .t1-novo h3{font-size:17px}
.ae-app .t1-novo label{display:grid;gap:4px;margin:0;font-weight:600}
.ae-app .t1-novo input{width:100%;margin:0}
.ae-app .t1-novo div{display:flex;flex-wrap:wrap;gap:8px}
.ae-app .t1-novo p:empty{display:none}
.ae-app #t1-novo-salvar{border-color:#232527;background:#232527;color:#fff}
.ae-app .t1-marcado{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 14px;border:2px solid var(--ae-verde);border-radius:9px;background:#F1F8F3}
.ae-app .t1-marcado b{display:block;font-size:17px;overflow-wrap:anywhere}
.ae-app .t1-marcado button{flex:none}
@media(max-width:520px){.ae-app .t1-opcoes{grid-template-columns:1fr}}
.ae-app.am .t1-marcado{border:1px solid var(--am-preto);border-left:8px solid var(--am-luz);border-radius:6px;background:#fff}
.ae-app.am .t1-marcado b{font-family:var(--am-titulo);font-weight:600}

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
.am~#ae-ajuda .ae-volta,.am~.ae-foco .ae-ok{border-color:#232527!important;background:#232527!important}
.am~#ae-ajuda h2,.am~.ae-foco b{font-family:"AE Poppins",Poppins,Inter,system-ui,sans-serif}
.am~.ae-foco .ae-luz:not(.ae-sem){border-color:#FFD56B}
#ae-beta-barra{position:fixed;top:10px;right:64px;z-index:99970;display:flex;gap:6px}
#ae-beta-barra[hidden]{display:none}
#ae-beta-barra #ae-beta-botao{padding:5px 10px;border:2px solid #1E1E1E;background:#FFD84A;color:#1E1E1E;font-size:13px}
#ae-beta-menu{position:absolute;top:44px;right:0;width:290px;padding:14px;border-radius:9px;background:#fff;box-shadow:0 8px 28px rgba(0,0,0,.3)}
#ae-beta-menu[hidden]{display:none}
#ae-beta-menu p{margin:0 0 10px;color:#1E1E1E;font:600 14px/20px Inter,system-ui,sans-serif}
#ae-beta-menu button+button{margin-top:8px}
#ae-beta-barra button:focus-visible{outline:3px solid #1E1E1E;outline-offset:2px}
#ae-beta-barra button{width:auto;height:auto;margin:0;padding:8px 14px;border:0;border-radius:7px;background:#1A5FB4;color:#fff;font:700 14px/20px Inter,system-ui,sans-serif;text-transform:none;letter-spacing:normal;cursor:pointer}
#ae-beta-barra #ae-beta-menu button{display:block;width:100%}
.t3-ncm{display:grid;gap:14px;margin:4px 0 14px}
.t3-ncm label{display:grid;gap:5px}
.ae-app .t3-ncm input{width:190px;height:46px;padding:0 12px;border:2px solid #1E1E1E;border-radius:6px;font:600 20px/1 Inter,system-ui,sans-serif}
.t3-ncm span{color:#555;font-size:14px}
body:has(.ae-app) #ae-vendas{display:none}
body:has(.ae-app) #ae-pdv-barra{display:none!important}
#ae-guia [hidden],#ae-guia-foco[hidden]{display:none!important}
#ae-guia button{width:auto;height:auto;min-height:0;margin-top:0;margin-left:0;margin-bottom:0;text-transform:none;letter-spacing:normal;float:none}
#ae-ajuda{border-top:6px solid #D8131A}
.am~#ae-ajuda{bottom:66px}
@media(max-width:1180px){.am-nome{display:none}.ae-selo{display:none}}
@media(max-height:720px){.ae-app{grid-template-rows:70px auto minmax(0,1fr) auto auto auto auto 58px}.ae-esq{padding-top:14px}.ae-app section{margin-bottom:16px}.ae-app .ae-opcoes button{min-height:62px}.ae-app .ae-total strong{font-size:38px}.ae-app .ae-total{padding:5px 20px 8px}.ae-resumo{min-height:44px}.am-selo .am-emb{width:92px;height:92px}.ae-app .t2-busca #t2-busca{height:50px}.t3-pagar>*+*{margin-top:12px}.t3-troco b{font-size:36px}}
/* janela estreita: a comanda vai para baixo do trabalho */
@media(max-width:900px){.ae-app{display:block;overflow:auto}.ae-cab{position:sticky;top:0;z-index:4;height:70px;padding:0 200px 0 10px}.ae-cab .am-emb{display:none}.ae-passos li:not(:first-child)::before,.ae-passos li:not(:first-child)::after{display:none}.ae-esq{overflow:visible;padding:16px}.ae-dir{overflow:visible}.am[data-vazia] .ae-dir{height:300px}.ae-app #ae-avancar{position:sticky;bottom:0;z-index:3;display:block;width:100%;min-height:62px}.ae-pe{flex-wrap:wrap;padding:8px}.t2-op{grid-template-columns:26px minmax(0,1fr) 92px 42px;gap:8px}.t2-est{display:none}.t2-busca{flex-wrap:wrap}.am-sobe{display:none}.am~#ae-ajuda{bottom:0}}
@media(prefers-reduced-motion:reduce){.ae-app *,.ae-app *::before,.ae-app *::after{animation:none!important;transition:none!important}.am-raios,.am-sobe,.am-pronta-agora #ae-avancar::after{display:none}}
`; document.head.append(css);
  const barra = el('div', { id: 'ae-beta-barra' }), selo = 'beta ' + VERSAO.split('beta.')[1];
  function abrir() {
    if (document.querySelector('.ae-app')) return;
    const guia = document.getElementById('ae-guia'); if (guia) [...guia.querySelectorAll('button')].find((b) => b.textContent === 'Fechar').click();
    mostrarMenu(false); barra.hidden = true; AE.ajudaDesligada = false;
    AE.iniciar(document.body, { telaNormal: fechar, selo }); AE.historico(true); // página inteira: menu e pedidos do Bling voltam ao fechar
  }
  function fechar() {
    if (AE.fecharAjuda) AE.fecharAjuda();
    AE.historico(false);
    document.querySelectorAll('.ae-app, .ae-foco').forEach((x) => x.remove());
    barra.hidden = false; AE.ajudaDesligada = true;
  }
  // um botão só, discreto; as opções ficam dentro, para não disputar espaço com a tela do Bling
  const menu = el('div', { id: 'ae-beta-menu', hidden: true }, el('p', {}, 'A tela nova vale de verdade: o pedido vai para o caixa e a proposta é salva no Bling.'));
  const abre = el('button', { type: 'button', id: 'ae-beta-botao', 'aria-expanded': 'false', 'aria-controls': 'ae-beta-menu', onclick: () => mostrarMenu(menu.hidden) }, 'BETA');
  function mostrarMenu(sim) { menu.hidden = !sim; abre.setAttribute('aria-expanded', String(sim)); }
  document.addEventListener('click', (e) => { if (!barra.contains(e.target)) mostrarMenu(false); });
  barra.addEventListener('keydown', (e) => { if (e.key === 'Escape') { mostrarMenu(false); abre.focus(); } });
  barra.append(abre, menu);
  if (/pdv\.php/.test(location.pathname)) menu.append(el('button', { type: 'button', id: 'ae-beta-abrir', onclick: abrir }, 'Abrir a tela nova'));
  menu.append(el('button', { type: 'button', id: 'ae-beta-raio-x', title: 'Mostra o que falta na tela e baixa um arquivo com os nomes dos campos da tela, sem valores nem dados de clientes', onclick: () => { mostrarMenu(false); AE.raioX(); } }, 'Raio-X com passo a passo (para o suporte)'));
  document.body.append(barra);
})();
