// ==UserScript==
// @name         Vigia de Propostas América
// @namespace    americaeletrica
// @version      0.1.0
// @description  Com a lista de Propostas comerciais do Bling aberta no computador da impressora de folha, imprime sozinho os orçamentos em que a pessoa pediu para imprimir. Só lê o Bling: não cria, não altera e não exclui proposta.
// @match        https://www.bling.com.br/orcamentos.php*
// @match        https://www.bling.com.br/relatorios/orcamento.impressao.php*
// @match        https://www.bling.com.br/pdv.php*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(function () {
  'use strict';
// Núcleo: decide O QUE imprimir. Não sabe nada do Bling: recebe uma ponte.
//   ponte.listar()    -> Promise<[{ id, numero, cliente }]>, as propostas mais recentes, só leitura
//   ponte.marca(id)   -> Promise<senha da marca "imprimir", ou ''>, só leitura
//   ponte.imprimir(p) -> Promise<{ certeza }>; rejeita se a folha não abriu
// Regras: só proposta que surgiu depois de ligar; só com a marca; cada proposta e cada senha saem uma vez só, mesmo com recarga ou duas abas.
function criarVigia({ ponte, guarda, avisar, agora = () => Date.now(), CFG = {} }) {
  const cfg = { intervalo: 5000, espera: 15000, esperaImpressao: 2 * 3600 * 1000, retomar: 5 * 60 * 1000, recuoMax: 30000, lembrar: 1000, muitas: 10, tentar: 6, ...CFG };
  const K = 'ae-vprop-estado';
  let est = null, ocupado = false, falhas = 0, proxima = 0, imprimindo = false;
  const fila = [], erros = new Map();
  const ler = () => { try { return JSON.parse(guarda.getItem(K)); } catch (e) { return null; } };
  const salvar = () => { est.conhecidas = est.conhecidas.slice(-cfg.lembrar); est.senhas = est.senhas.slice(-cfg.lembrar); guarda.setItem(K, JSON.stringify(est)); };
  const limite = (p, ms, msg) => { let t; return Promise.race([p, new Promise((_, n) => { t = setTimeout(() => n(new Error(msg)), ms); })]).finally(() => clearTimeout(t)); };

  async function conferir() {
    if (ocupado || agora() < proxima) return;
    ocupado = true;
    try {
      const lista = await limite(Promise.resolve().then(() => ponte.listar()), cfg.espera, 'O Bling demorou para responder.');
      if (!Array.isArray(lista)) throw new Error('A lista de propostas não veio. O login do Bling pode ter vencido.');
      const l = lista.filter((p) => p && Number(p.id) > 0).map((p) => ({ ...p, id: String(p.id) })).sort((a, b) => a.id - b.id);
      if (falhas) avisar({ tipo: 'voltou' });
      falhas = 0; proxima = 0;
      let atrasadas = false;
      if (!est) {
        const antes = ler();
        if (antes && Array.isArray(antes.conhecidas) && Array.isArray(antes.senhas)) {
          est = antes;
          atrasadas = agora() - antes.hora >= cfg.retomar; // ficou fechado muito tempo: o cliente já foi, a pessoa decide
        } else {
          est = { hora: agora(), marca: l.length ? Number(l[l.length - 1].id) : 0, conhecidas: l.map((p) => p.id), senhas: [] };
          salvar(); avisar({ tipo: 'ligado' }); return;
        }
        avisar({ tipo: 'ligado' });
      }
      const ja = new Set(est.conhecidas), prontas = [];
      for (const p of l.filter((x) => !ja.has(x.id) && Number(x.id) > est.marca)) {
        let senha;
        try { senha = await limite(Promise.resolve().then(() => ponte.marca(p.id)), cfg.espera, 'O Bling demorou para responder.'); } catch (e) {
          const n = (erros.get(p.id) || 0) + 1; erros.set(p.id, n);
          if (n < cfg.tentar) continue;       // tenta de novo na próxima volta
          est.conhecidas.push(p.id); avisar({ tipo: 'nao-imprimiu', p, msg: 'Não consegui ler se era para imprimir.' }); continue;
        }
        est.conhecidas.push(p.id);
        if (!senha || est.senhas.includes(senha)) continue; // sem pedido, ou cópia de outra proposta
        est.senhas.push(senha); prontas.push(p);
      }
      est.hora = agora();
      salvar();                               // grava ANTES de imprimir: na dúvida, não sai em dobro
      if (prontas.length && (atrasadas || prontas.length > cfg.muitas)) avisar({ tipo: 'paradas', lista: prontas });
      else fila.push(...prontas);
      avisar({ tipo: 'conferiu' });
    } catch (e) {
      falhas++; proxima = agora() + Math.min(cfg.intervalo * 2 ** (falhas - 1), cfg.recuoMax);
      if (falhas === 2) avisar({ tipo: 'sem-lista', msg: e.message });
    } finally { ocupado = false; }
    imprimirFila();
  }
  async function imprimirFila() {
    if (imprimindo) return; imprimindo = true;
    try {
      while (fila.length) {
        const p = fila.shift();
        avisar({ tipo: 'imprimindo', p });
        try { const r = await limite(Promise.resolve().then(() => ponte.imprimir(p)), cfg.esperaImpressao, 'A impressora não respondeu.'); avisar({ tipo: 'impressa', p, certeza: !(r && r.certeza === false) }); }
        catch (e) { avisar({ tipo: 'nao-imprimiu', p, msg: e.message }); } // não tenta de novo sozinho: pode já ter saído no papel
      }
    } finally { imprimindo = false; }
  }
  return { conferir, imprimir: (p) => { fila.push(p); return imprimirFila(); }, cfg };
}
// Relógio que não dorme: o Chrome segura setInterval de aba escondida em 1 vez por minuto; dentro de um Worker, não.
function relogio(ms, f) {
  try {
    const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),' + Number(ms) + ')'])));
    let reserva = null; w.onmessage = f; w.onerror = () => { reserva = reserva || setInterval(f, ms); };
  } catch (e) { setInterval(f, ms); }
}
// Só uma aba vigia; se ela fechar, a outra assume.
function umaAbaSo(assumir, esperar) {
  if (!navigator.locks) { assumir(); return; }
  navigator.locks.request('ae-vigia-propostas', { ifAvailable: true }, (l) => { if (l) { assumir(); return new Promise(() => {}); } esperar(); return navigator.locks.request('ae-vigia-propostas', () => { assumir(); return new Promise(() => {}); }); });
}
  const LIGADO = 'ae-vprop-ligado', PULSO = 'ae-vprop-pulso', JANELA = 'ae-vprop-janela', MANUAL = 'ae-vprop-manual', ESTADO = 'ae-vprop-estado', QUADRO = 'ae-vprop-folha';
  const ler = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const gravar = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* sem espaço */ } };
  const el = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt !== undefined) e.textContent = txt; return e; };
  const quandoPronto = (f) => { if (document.readyState === 'complete') f(); else window.addEventListener('load', f); };
  const FONTE = 'Inter,system-ui,sans-serif';

  // ---------- dentro da folha: a página do Bling manda imprimir sozinha; só o Vigia imprime ----------
  if (window !== window.top) {
    if (window.name === QUADRO) { window.aeImprimir = window.print.bind(window); window.print = () => {}; }
    return;
  }

  // ---------- no Frente de Caixa deste computador: só avisa se a lista de propostas fechou ----------
  if (/\/pdv\.php$/.test(location.pathname)) {
    let avisou = '', dispensado = '';
    setInterval(() => {
      if (!document.body) return;
      const [desde, numero] = (ler(JANELA) || '').split('|'), ha = Date.now() - Number(desde || 0), ligado = ler(LIGADO) === '1';
      const t = !ligado ? '' : desde && ha > 3000 && ha < 15 * 60000 ? 'O orçamento ' + numero + ' está esperando: vá na aba Propostas e clique em Imprimir na janela do Chrome.'
        : Date.now() - Number(ler(PULSO) || 0) > 90000 ? 'A lista de Propostas do Bling está fechada: os orçamentos não estão sendo impressos. Abra Vendas > Propostas comerciais.' : '';
      if (t === avisou) return; avisou = t;
      let f = document.getElementById('ae-vprop-faixa'); if (f) f.remove();
      if (!t) { dispensado = ''; return; }
      if (t === dispensado) return;
      f = el('div', 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483000;max-width:560px;padding:12px 18px;border-radius:10px;background:#C8102E;color:#fff;font:600 15px/1.4 ' + FONTE + ';cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.3)', t);
      f.id = 'ae-vprop-faixa'; f.title = 'Clique para fechar'; f.onclick = () => { dispensado = t; f.remove(); }; document.body.appendChild(f);
    }, 1500);
    return;
  }
  if (!/\/orcamentos\.php$/.test(location.pathname)) return;

  // ---------- ponte com o Bling: a mesma leitura que a tela nova usa no histórico de propostas ----------
  const API = '/Api/v3/propostas-comerciais';
  const pedir = async (caminho) => {
    // eslint-disable-next-line no-undef
    if (typeof FetchAPI !== 'function') throw new Error('O Bling mudou ou pediu login. Recarregue esta página.');
    // eslint-disable-next-line no-undef
    try { return (await FetchAPI({ url: API + caminho, settings: { method: 'GET' } })).body.data; } catch (e) { throw new Error(Number(e && e.status) === 401 ? 'O Bling pediu login de novo. Recarregue esta página.' : 'O Bling não respondeu.'); }
  };
  const ponte = {
    listar: async () => { const l = await pedir('/list?pagina=1&limite=50'); return Array.isArray(l) ? l.map((x) => ({ id: x.id, numero: String(x.numeroProposta || '').trim(), cliente: String(x.nome || '') })) : l; },
    marca: async (id) => { const d = await pedir('/' + encodeURIComponent(id)); if (!d) throw new Error('A proposta não veio.'); return (String(d.observacaoInterna || '').match(/AE-IMPRIMIR-([a-z0-9]{8})/) || [])[1] || ''; },
    imprimir: (p) => new Promise((ok, erro) => {
      const q = el('iframe', 'position:fixed;left:-3000px;top:0;width:1000px;height:1200px;border:0');
      q.name = QUADRO; q.title = 'Folha da proposta';
      const f = el('form'); f.method = 'post'; f.action = '/relatorios/orcamento.impressao.php'; f.target = QUADRO; f.hidden = true;
      [['idOrcamento', p.id], ['imprimeOrdem', 'I']].forEach(([n, v]) => { const i = el('input'); i.type = 'hidden'; i.name = n; i.value = v; f.append(i); });
      const fim = (g, v) => { clearTimeout(prazo); gravar(JANELA, null); f.remove(); setTimeout(() => q.remove(), 3000); g(v); };
      const prazo = setTimeout(() => fim(erro, new Error('O Bling demorou para abrir a folha.')), 30000);
      let foi = false;
      q.onload = async () => {
        try {
          const w = q.contentWindow, d = w.document;
          if (d.URL === 'about:blank' || foi) return; foi = true;
          if (!d.getElementById('slot_orcamento')) throw new Error('O Bling não abriu a folha. O login pode ter vencido.');
          // sem o preparo da folha, a página do Bling já mandou imprimir sozinha: mandar de novo sairia em dobro
          if (!w.aeImprimir) { fim(ok, { certeza: false }); return; }
          await Promise.race([Promise.all([...d.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; }))), new Promise((r) => setTimeout(r, 4000))]);
          clearTimeout(prazo); gravar(JANELA, Date.now() + '|' + p.numero);
          await new Promise((r) => setTimeout(r, 200)); // o aviso aparece antes de a janela congelar a página
          const t = Date.now();
          await new Promise((r) => { w.addEventListener('afterprint', r, { once: true }); w.focus(); w.aeImprimir(); });
          // direto leva pouco; com a janela, só depois que alguém clica, e o Chrome não conta se imprimiu ou cancelou
          const certeza = Date.now() - t < 2500; gravar(MANUAL, certeza ? null : '1');
          fim(ok, { certeza });
        } catch (e) { fim(erro, e); }
      };
      document.body.append(q, f); f.submit();
    }),
  };

  // ---------- quadro na tela ----------
  const BOTAO = 'width:100%;margin-top:10px;padding:10px;border:0;border-radius:8px;font:700 14px ' + FONTE + ';cursor:pointer;';
  const historico = [];
  let vigia = null, aviso = '', hora = '', espera = false;
  function anotar(p, texto, ruim) { const i = historico.findIndex((h) => h.p.id === p.id); if (i >= 0) historico.splice(i, 1); historico.unshift({ p, texto, ruim, hora: new Date().toLocaleTimeString('pt-BR').slice(0, 5) }); historico.length = Math.min(historico.length, 30); }
  function desenhar() {
    let c = document.getElementById('ae-vprop');
    if (!c) { c = el('div', 'position:fixed;right:16px;bottom:16px;z-index:2147483000;width:300px;max-height:80vh;overflow:auto;box-sizing:border-box;background:#1e1e1e;color:#fff;border-radius:10px;padding:12px 14px;font:500 14px/1.4 ' + FONTE + ';box-shadow:0 6px 20px rgba(0,0,0,.35)'); c.id = 'ae-vprop'; document.body.appendChild(c); }
    c.textContent = '';
    const ligado = ler(LIGADO) === '1';
    c.appendChild(el('div', 'font-weight:700', 'Vigia de Propostas: ' + (!ligado ? 'desligado' : espera ? 'em espera' : 'ligado')));
    if (!ligado) c.appendChild(el('div', '', 'Imprime sozinho os orçamentos marcados para imprimir. Ligue só no computador da impressora de folha.'));
    else if (espera) c.appendChild(el('div', '', 'Outra aba já está vigiando. Se ela fechar, esta assume.'));
    else c.appendChild(el('div', 'opacity:.8', hora ? 'Conferido às ' + hora + '. Deixe esta tela aberta.' : 'Lendo a lista...'));
    if (aviso) { const a = el('div', 'margin-top:8px;padding:8px 10px;border-radius:8px;background:#C8102E;cursor:pointer', aviso); a.title = 'Clique para fechar'; a.onclick = () => { aviso = ''; desenhar(); }; c.appendChild(a); }
    if (ligado && ler(MANUAL)) c.appendChild(el('div', 'margin-top:8px;padding:8px 10px;border-radius:8px;background:#FFC400;color:#1e1e1e', 'A última folha não saiu direto: o Chrome pode ter aberto a janela de impressão. Para sair sozinha, abra o Chrome pelo atalho com --kiosk-printing.'));
    historico.slice(0, 5).forEach((h) => {
      const l = el('div', 'display:flex;gap:8px;align-items:center;margin-top:6px');
      l.appendChild(el('span', 'flex:1;' + (h.ruim ? 'color:#ff9aa8' : ''), h.hora + ' proposta ' + h.p.numero + ' ' + h.texto));
      if (vigia && h.texto !== 'imprimindo') { const b = el('button', 'border:0;border-radius:6px;padding:4px 8px;font:600 12px ' + FONTE + ';cursor:pointer;background:#444;color:#fff', h.texto === 'não impressa' ? 'Imprimir' : 'De novo'); b.onclick = () => { b.disabled = true; vigia.imprimir(h.p); }; l.appendChild(b); }
      c.appendChild(l);
    });
    const b = el('button', BOTAO + (ligado ? 'background:#444;color:#fff' : 'background:#FFC400;color:#1e1e1e'), ligado ? 'Desligar' : 'Ligar neste computador');
    b.onclick = () => { [ESTADO, JANELA, MANUAL].forEach((k) => gravar(k, null)); gravar(LIGADO, ligado ? null : '1'); gravar(PULSO, String(Date.now())); location.reload(); };
    c.appendChild(b);
  }
  const PARADO = ' Os orçamentos não estão sendo impressos.';
  function receber(a) {
    if (a.tipo === 'conferiu' || a.tipo === 'ligado') { hora = new Date().toLocaleTimeString('pt-BR'); gravar(PULSO, String(Date.now())); }
    if (a.tipo === 'imprimindo') anotar(a.p, 'imprimindo');
    if (a.tipo === 'impressa') anotar(a.p, a.certeza ? 'enviada' : 'confira no papel', !a.certeza);
    if (a.tipo === 'nao-imprimiu') { anotar(a.p, 'não impressa', true); aviso = 'A proposta ' + a.p.numero + ' não foi impressa. ' + a.msg; }
    if (a.tipo === 'paradas') { a.lista.forEach((p) => anotar(p, 'não impressa', true)); aviso = a.lista.length + ' orçamento(s) ficaram sem imprimir, porque esta tela estava fechada ou vieram muitos de uma vez. Se precisar, clique em Imprimir.'; }
    if (a.tipo === 'sem-lista') aviso = a.msg + PARADO;
    if (a.tipo === 'voltou' && aviso.endsWith(PARADO)) aviso = '';
    desenhar();
  }
  quandoPronto(() => {
    desenhar();
    if (ler(LIGADO) !== '1') return;
    umaAbaSo(() => {
      espera = false; gravar(JANELA, null); desenhar();
      vigia = criarVigia({ ponte, guarda: localStorage, avisar: receber });
      vigia.conferir(); relogio(vigia.cfg.intervalo, () => vigia.conferir());
    }, () => { espera = true; desenhar(); });
  });
})();
