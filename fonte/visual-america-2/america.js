// Visual da América, versão painel de comando: barramento que acende a cada etapa, chave geral, sons e a faixa do pedido enviado.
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
  // chave geral vista de frente: placa amarela, punho vermelho que gira de O para I
  const RISCOS = Array.from({ length: 14 }, (_, i) => '<path d="M170 14V-26" transform="rotate(' + (i * 360 / 14 + 8) + ' 170 170)"/>').join('');
  const chave = () => svg('am-chave', '0 0 340 340',
    '<defs><linearGradient id="am-punho" x1="0" x2="1"><stop offset="0" stop-color="#FF5A60"/><stop offset=".18" stop-color="#E51C23"/><stop offset=".78" stop-color="#C30E15"/><stop offset="1" stop-color="#7C090D"/></linearGradient>' +
    '<linearGradient id="am-placa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD452"/><stop offset="1" stop-color="#F0AE0C"/></linearGradient></defs>' +
    '<g class="f" stroke="#FFF1C4" stroke-width="8">' + RISCOS + '</g>' +
    '<g class="placa"><rect x="26" y="40" width="288" height="288" rx="14" fill="#0E0F10"/><rect x="26" y="26" width="288" height="288" rx="14" fill="#B37E00"/><rect x="26" y="26" width="288" height="280" rx="14" fill="url(#am-placa)"/>' +
    [[50, 50], [290, 50], [50, 282], [290, 282]].map(([x, y]) => '<g transform="translate(' + x + ' ' + y + ')"><circle r="11" fill="#6B7177"/><circle r="9" cy="-1" fill="#C9CDD0"/><path d="M-6 -5L6 3" stroke="#3B3F43" stroke-width="3"/></g>').join('') +
    '<path d="M170 34V52" stroke="#1B1D1F" stroke-width="8"/><circle cx="43" cy="170" r="8" fill="none" stroke="#1B1D1F" stroke-width="6"/>' +
    '<circle cx="170" cy="176" r="112" fill="#A87500"/><circle cx="170" cy="170" r="112" fill="#1B1D1F"/><circle cx="170" cy="170" r="101" fill="#33373A"/><circle class="on" cx="170" cy="170" r="106" fill="none" stroke="#FFF1C4" stroke-width="9"/>' +
    '<g class="punho"><rect x="135" y="72" width="82" height="208" rx="20" fill="#0B0C0D" opacity=".55"/><rect x="129" y="62" width="82" height="214" rx="20" fill="#6B070B"/><rect x="129" y="62" width="82" height="206" rx="20" fill="url(#am-punho)"/>' +
    '<path d="M170 74L186 100H154Z" fill="#fff"/><g fill="#4E0508"><circle cx="170" cy="196" r="10"/><circle cx="170" cy="222" r="10"/><circle cx="170" cy="248" r="10"/></g></g></g>');

  // sons curtos feitos na hora, sem arquivo. Começam desligados e cada PC guarda a sua escolha
  let audio = null, som = !!AE.som;
  try { const g = localStorage.getItem('ae-som'); if (g) som = g === '1'; } catch (e) { /* sem memória: vale o padrão */ }
  function tocar(partes) {
    if (!som) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume();
      partes.forEach(([de, ate, dura, volume, espera, chiado]) => {
        const t = audio.currentTime + (espera || 0), g = audio.createGain(); let fonte;
        g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(.0008, t + dura); g.connect(audio.destination);
        if (chiado) {
          const b = audio.createBuffer(1, audio.sampleRate * dura | 0, audio.sampleRate), x = b.getChannelData(0), f = audio.createBiquadFilter();
          for (let k = 0; k < x.length; k++) x[k] = Math.random() * 2 - 1;
          fonte = audio.createBufferSource(); fonte.buffer = b; f.type = 'bandpass'; f.frequency.value = de; fonte.connect(f).connect(g);
        } else { fonte = audio.createOscillator(); fonte.type = ate ? 'sine' : 'triangle'; fonte.frequency.setValueAtTime(de, t); if (ate) fonte.frequency.exponentialRampToValueAtTime(ate, t + dura); fonte.connect(g); }
        fonte.start(t); fonte.stop(t + dura);
      });
    } catch (e) { som = false; }
  }
  const SONS = {
    disjuntor: [[170, 70, .09, .35], [2300, 0, .05, .5, 0, 1]],
    chave: [[1500, 0, .06, .5, 0, 1], [95, 38, .3, .6, .16], [700, 0, .14, .6, .16, 1]],
    item: [[210, 110, .07, .22], [3000, 0, .03, .3, 0, 1]],
    erro: [[130, 0, .1, .3], [105, 0, .16, .3, .12]],
    pedido: [[80, 34, .4, .7, .14], [600, 0, .16, .7, .14, 1], [392, 0, .3, .14, .4], [587, 0, .3, .14, .5], [784, 0, .55, .16, .6]],
  };

  function vestir(caixa, app) {
    const anel = emblema(), tipo = el('span', { class: 'am-tipo' }), aceso = el('div', { class: 'am-aceso' });
    const fio = el('div', { class: 'am-fio', 'aria-hidden': 'true' }, aceso, el('div', { class: 'am-corre' }, el('i')));
    const botaoSom = el('button', { class: 'am-som', type: 'button' },
      svg('', '0 0 24 24', '<path d="M3 9V15H7L12 20V4L7 9Z" fill="currentColor"/><path class="onda" d="M15 8.5Q18 12 15 15.5M18 5.5Q23 12 18 18.5" fill="none" stroke="currentColor" stroke-width="2"/><path class="mudo" d="M15.5 9.5L21 15M21 9.5L15.5 15" stroke="currentColor" stroke-width="2"/>'));
    const pintarSom = () => { botaoSom.setAttribute('aria-pressed', String(som)); botaoSom.title = som ? 'Desligar o som' : 'Ligar o som'; botaoSom.setAttribute('aria-label', 'Som'); };
    botaoSom.addEventListener('click', () => { som = !som; try { localStorage.setItem('ae-som', som ? '1' : '0'); } catch (e) { /* vale só agora */ } pintarSom(); tocar(SONS.disjuntor); });
    pintarSom();
    caixa.classList.add('am');
    caixa.append(el('div', { class: 'am-topo' }, anel, el('span', { class: 'am-nome', role: 'img', 'aria-label': 'América Elétrica' }), tipo, botaoSom), fio);
    caixa.addEventListener('click', (e) => { const b = e.target.closest('.ae-opcoes button'); if (b && b.getAttribute('aria-pressed') !== 'true') tocar(SONS.disjuntor); }, true);

    let etapa = -1, total = null, luz = null, pronta = null, aviso = '', quantidades = null, fimFesta = 0;
    const relogios = {};
    // liga uma classe pelo tempo de uma animação; chamar de novo recomeça
    function piscar(classe, ms) {
      clearTimeout(relogios[classe]); caixa.classList.remove(classe); void caixa.offsetWidth; caixa.classList.add(classe);
      relogios[classe] = setTimeout(() => caixa.classList.remove(classe), ms);
    }
    const marcar = (nome, valor) => { if (valor) caixa.dataset[nome] = valor; else delete caixa.dataset[nome]; };

    // o valor certo aparece na hora; só os algarismos que mudaram sobem
    function virarTotal() {
      const s = caixa.querySelector('.ae-resumo strong'); if (!s) return;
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
          tocar(SONS.item);
          linha.classList.remove('am-novo'); void linha.offsetWidth; linha.classList.add('am-novo');
        });
      }
      quantidades = agora;
    }
    function ligarChave() {
      const v = app.venda, ligada = AE.atual !== 'inicio' || (!!v.vendedor && !!v.cliente);
      caixa.querySelectorAll('.ae-vazio,.t2-vazio').forEach((p) => {
        if (!p.querySelector('.am-chave')) p.prepend(chave());
        const nome = AE.atual === 'inicio' && v.vendedor ? 'Boa venda, ' + String(v.vendedor.nome).trim().split(/\s+/)[0] + '!' : '';
        let oi = p.querySelector('.am-oi');
        if (!nome) { if (oi) oi.remove(); return; }
        if (!oi) { oi = el('span', { class: 'am-oi' }); p.querySelector('.am-chave').after(oi); }
        if (oi.textContent !== nome) oi.textContent = nome;
      });
      if (luz === false && ligada) { piscar('am-acende', 900); tocar(SONS.chave); }
      luz = ligada; marcar('luz', ligada ? '1' : '');
    }
    function acabarFesta() { clearTimeout(fimFesta); fimFesta = 0; const f = caixa.querySelector('.am-festa'); if (f) f.remove(); }
    // ocupa só a lista vazia da direita: os campos da próxima venda já estão livres
    function festejar(texto) {
      acabarFesta();
      const lado = caixa.querySelector('.ae-dir'); if (!lado) return;
      const partes = /^(Pedido \S+|Orçamento nº \S+) (.+)$/.exec(texto) || /^(.+?)\. (.+)$/.exec(texto), resto = partes ? partes[2] : '';
      const raios = el('div', { class: 'am-raios' }, Array.from({ length: 12 }, (_, i) => { const r = el('i'); r.style.setProperty('--r', i * 30 + 'deg'); return r; }));
      lado.prepend(el('div', { class: 'am-festa', 'aria-hidden': 'true' }, raios, emblema(), el('strong', {}, partes ? partes[1] : texto), resto && el('span', {}, resto[0].toUpperCase() + resto.slice(1))));
      tocar(SONS.pedido);
      fimFesta = setTimeout(acabarFesta, 6000);
    }
    function lerAviso() {
      const a = caixa.querySelector('.ae-aviso'), t = a.textContent;
      if (t === aviso) return;
      aviso = t;
      if (t && a.dataset.tipo === 'certo') festejar(t); else if (t) { piscar('am-treme', 300); tocar(SONS.erro); }
    }

    function atualizar() {
      const v = app.venda, abas = [...caixa.querySelectorAll('.ae-passos li')], n = abas.findIndex((a) => a.hasAttribute('aria-current'));
      const enviando = !!v.gravando, tela = AE.telas[AE.atual];
      const certa = enviando || !!(tela && tela.validar && !tela.validar(v).length), nivel = !certa ? '' : n === abas.length - 1 ? 'tudo' : 'etapa';
      if (n !== etapa) {
        if (etapa >= 0) piscar(n > etapa ? 'am-ida' : 'am-volta', n > etapa ? 580 : 200);
        if (etapa >= 0) caixa.classList.remove(n > etapa ? 'am-volta' : 'am-ida');
        etapa = n; anel.firstChild.style.transform = 'rotate(' + n * 90 + 'deg)';
      }
      const nome = v.tipo === 'orcamento' ? 'Orçamento' : 'Venda';
      if (tipo.textContent !== nome) tipo.textContent = nome;
      aceso.style.transform = 'scaleX(' + (n + (certa ? 1 : 0)) / abas.length + ')';
      if (nivel && !pronta && pronta !== null) piscar('am-pronta-agora', 620);
      pronta = nivel; marcar('pronta', nivel); marcar('enviando', enviando ? '1' : '');
      virarTotal(); clarearItens(); ligarChave(); lerAviso();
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
