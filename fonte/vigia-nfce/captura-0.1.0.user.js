// ==UserScript==
// @name         Vigia NFC-e América
// @namespace    americaeletrica
// @version      0.1.0
// @description  Passo 1 de 2: aprende como o Bling lista e imprime a NFC-e. Ainda não imprime sozinho. Não emite, não cancela e não altera nota.
// @match        https://www.bling.com.br/*
// @exclude      https://www.bling.com.br/pdv.php*
// @exclude      https://www.bling.com.br/orcamentos.php*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(function () {
  'use strict';
  // Só observa. Entram no arquivo nomes de campo, de função e de endereço; número vira 9 e texto vira "a".
  const CHAVE = 'ae-vigia-captura', NOTAS = 'ae-vigia-registro', PRAZO = 15 * 60 * 1000;
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem espaço */ } };
  const ler = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const tentar = (f, padrao) => { try { return f(); } catch (e) { return padrao; } };
  const inicio = Number(ler(CHAVE) || 0);
  const capturando = inicio > 0 && Date.now() - inicio < PRAZO;
  // a aba em que a pessoa clicou em Começar; as outras janelas (a da nota, por exemplo) só anotam
  const dona = (() => { try { return sessionStorage.getItem(CHAVE) === '1'; } catch (e) { return false; } })();
  const principal = window.top === window && !window.opener && (dona || !capturando);

  // ---------- tirar os dados e deixar só o formato ----------
  const mascara = (s) => String(s === null || s === undefined ? '' : s).slice(0, 120).replace(/\d/g, '9').replace(/[^\W\d_]|[À-ÿ]/g, 'a');
  const nome = (s) => { s = String(s || '').slice(0, 80); return /^[\w$.:\-[\]]*$/.test(s) ? s.replace(/\d{3,}/g, '#') : mascara(s); };
  const SITUACAO = /^(pendentes?|canceladas?|aguardando( recibo| protocolo)?|rejeitadas?|autorizadas?|emitida danfe|registradas?|denegadas?|consulta situa[cç][aã]o|bloqueadas?|imprimir|imprimir danfe( nfc-?e)?|visualizar danfe|danfe|situa[cç][aã]o|n[uú]mero|data|cliente|valor)$/i;
  const texto = (s) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return !s ? '' : SITUACAO.test(s) ? s : mascara(s).slice(0, 40); };
  // código curto (onclick, href): mantém nomes de função, esconde o que está entre aspas e números longos
  const codigo = (s) => String(s || '').slice(0, 300)
    .replace(/(["'])(.*?)\1/g, (m, q, t) => q + (/^[a-z_./#-]{1,40}$/.test(t) ? t : mascara(t)) + q).replace(/\d{3,}/g, '#');
  function endereco(u) {
    return tentar(() => {
      const x = new URL(u, location.href), p = {};
      x.searchParams.forEach((v, k) => { p[nome(k)] = valor(k, v); });
      return { host: x.host, caminho: x.pathname.split('/').map((t) => (/^[a-z_.-]{1,60}$/i.test(t) ? t : mascara(t))).join('/'), parametros: p, ancora: x.hash ? codigo(x.hash) : '' };
    }, 'endereço ilegível');
  }
  function valor(k, v) {
    if (typeof v !== 'string') return typeof v;
    if (/^(xajax|xjxfun|acao|action|method|metodo|func|funcao|situacao|pagina|limite|tipo|modelo)$/i.test(k) && /^[\w.-]{0,40}$/.test(v)) return v.replace(/\d{3,}/g, '#');
    return mascara(v);
  }
  function forma(v, prof, k) {
    if (v === null) return 'null';
    if (Array.isArray(v)) return v.length ? { lista: v.length, item: forma(v[0], prof - 1) } : [];
    if (typeof v === 'object') {
      if (prof <= 0) return 'objeto';
      const r = {};
      Object.keys(v).slice(0, 80).forEach((c) => { r[nome(c)] = /certificad|senha|password|token|csc/i.test(c) ? 'não lido' : forma(v[c], prof - 1, c); });
      return r;
    }
    if (/situa|status/i.test(k || '') && String(v).length < 30) return typeof v + ' ' + (/^\d{1,2}$/.test(v) ? v : texto(v));
    if (typeof v === 'string' && /^\s*</.test(v)) return { html: esqueletoHtml(v) };
    return typeof v === 'string' ? 'texto ' + mascara(v).slice(0, 30) : typeof v;
  }
  function esqueleto(e, prof) {
    if (!e || e.nodeType !== 1 || /^(script|style|svg|path)$/i.test(e.tagName)) return null;
    const a = {};
    [...e.attributes].forEach((x) => {
      if (/^on|^href$/.test(x.name)) a[x.name] = codigo(x.value);
      else if (/^(id|name|class|type|role|for|target)$/.test(x.name)) a[x.name] = x.value.split(/\s+/).map(nome).join(' ');
      else if (!/^(style|src)$/.test(x.name)) a[nome(x.name)] = /situa|status|title|aria-label/i.test(x.name) ? texto(x.value) : mascara(x.value).slice(0, 40);
    });
    const proprio = texto([...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' '));
    const r = { tag: e.tagName.toLowerCase(), atributos: a };
    if (proprio) r.texto = proprio;
    if (prof > 0) { const f = [...e.children].slice(0, 30).map((c) => esqueleto(c, prof - 1)).filter(Boolean); if (f.length) r.dentro = f; }
    return r;
  }
  function esqueletoHtml(t) {
    return tentar(() => { const d = new DOMParser().parseFromString(t, 'text/html'); return [...d.body.children].slice(0, 3).map((e) => esqueleto(e, 5)); }, 'html ilegível');
  }
  function resposta(t) {
    if (typeof t !== 'string') return typeof t;
    const r = { tamanho: t.length }, s = t.trim();
    if (/^[[{]/.test(s)) { const j = tentar(() => JSON.parse(s)); if (j) { r.json = forma(j, 7); return r; } }
    if (/<xjx|<cmd/.test(s)) {
      const d = tentar(() => new DOMParser().parseFromString(s, 'text/xml'));
      r.comandos = d ? [...d.querySelectorAll('cmd')].slice(0, 30).map((c) => {
        const o = {}; [...c.attributes].forEach((x) => { o[x.name] = nome(x.value); });
        const b = (c.textContent || '').trim().replace(/^S(?=[<[{])/, '');
        const j = /^[[{]/.test(b) ? tentar(() => JSON.parse(b)) : undefined;
        o.conteudo = j ? forma(j, 7) : /^</.test(b) ? esqueletoHtml(b) : codigo(b); return o;
      }) : 'xml ilegível';
      return r;
    }
    r.formato = /^</.test(s) ? esqueletoHtml(s) : mascara(s);
    return r;
  }
  function corpo(b) {
    if (!b) return null;
    const ler1 = (p) => { const r = []; p.forEach((v, k) => r.push([nome(k), valor(k, v)])); return r.slice(0, 60); };
    if (typeof b === 'string') { const j = /^\s*[[{]/.test(b) ? tentar(() => JSON.parse(b)) : null; return j ? forma(j, 5) : ler1(new URLSearchParams(b)); }
    if (b instanceof URLSearchParams || b instanceof FormData) return ler1(b);
    return 'outro';
  }

  // ---------- registro (também junta o que acontecer na janela da nota) ----------
  const registro = [];
  const sinal = { impressao: false, clique: 0 };
  const IMPRIME = /imprim|print|danfe|pdf|cupom|qz/i;
  function anotar(tipo, d) {
    if (registro.length > 250) return;
    registro.push({ ms: Date.now() - inicio, tipo, ...d });
    if (!principal) guardar(NOTAS + '-' + window.name.replace(/\W/g, '').slice(0, 20) + '-' + aba, JSON.stringify(registro).slice(0, 300000));
  }
  const aba = Math.random().toString(36).slice(2, 8);
  let imprimindo = false;               // só vale depois que a pessoa clicou em algo

  function escutar() {
    const abrir = XMLHttpRequest.prototype.open, enviar = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.aeVigia = { m, u }; return abrir.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (b) {
      const v = this.aeVigia;
      if (v) tentar(() => {
        const e = endereco(v.u), c = corpo(b);
        if (imprimindo && IMPRIME.test(JSON.stringify([e, c]))) sinal.impressao = true;
        this.addEventListener('load', () => tentar(() => anotar('xhr', { metodo: v.m, endereco: e, corpo: c, codigo: this.status, resposta: this.responseType === '' || this.responseType === 'text' ? resposta(this.responseText) : this.responseType === 'json' ? { json: forma(this.response, 7) } : this.responseType })));
      });
      return enviar.apply(this, arguments);
    };
    const buscar = window.fetch;
    if (buscar) window.fetch = function (u, o) {
      const p = buscar.apply(this, arguments);
      tentar(() => {
        const e = endereco(u && u.url ? u.url : u), c = corpo(o && o.body);
        if (imprimindo && IMPRIME.test(JSON.stringify([e, c]))) sinal.impressao = true;
        p.then((r) => (/json|text|xml/.test(r.headers.get('content-type') || '') ? r.clone().text() : '')
          .then((t) => anotar('fetch', { metodo: (o && o.method) || 'GET', endereco: e, corpo: c, codigo: r.status, resposta: resposta(t) }))).catch(() => {});
      });
      return p;
    };
    const janela = window.open;
    window.open = function (u) { tentar(() => { anotar('window.open', { endereco: u ? endereco(u) : 'vazio', nome: nome(arguments[1]), opcoes: nome(arguments[2]) }); if (imprimindo) sinal.impressao = true; }); return janela.apply(window, arguments); };
    const imprimir = window.print;
    window.print = function () { tentar(() => { anotar('window.print', {}); sinal.impressao = true; }); return imprimir.apply(window, arguments); };
    const WS = window.WebSocket;
    if (WS) window.WebSocket = new Proxy(WS, { construct(C, a) {
      const w = new C(...a);
      tentar(() => {
        anotar('websocket', { endereco: tentar(() => { const x = new URL(a[0]); return x.protocol + '//' + (/^(localhost|127\.|\[::1)/.test(x.hostname) ? x.host : nome(x.hostname)); }, '?') });
        const s = w.send.bind(w);
        w.send = (d) => { tentar(() => { const j = typeof d === 'string' && /^\{/.test(d) ? JSON.parse(d) : null; if (j) { anotar('websocket envio', { chamada: nome(j.call), formato: forma(j, 5) }); if (/print/i.test(j.call || '')) sinal.impressao = true; } }); return s(d); };
      });
      return w;
    } });
    document.addEventListener('click', (ev) => tentar(() => {
      if (ev.target.closest('#ae-vigia')) return;
      imprimindo = true;
      const t = []; for (let e = ev.target, i = 0; e && e.nodeType === 1 && i < 7; e = e.parentElement, i++) t.push(esqueleto(e, 0));
      anotar('clique', { trilha: t });
      const alvo = ev.target.closest('a,button,li,[onclick],[role="button"]') || ev.target;
      if ((alvo.textContent || '').length < 80 && IMPRIME.test([alvo.textContent, alvo.title, alvo.id, alvo.className, alvo.getAttribute('onclick'), alvo.getAttribute('href')].join(' '))) sinal.clique = Date.now();
    }), true);
    document.addEventListener('submit', (ev) => tentar(() => { const f = ev.target; anotar('formulário', { endereco: endereco(f.action), alvo: nome(f.target), campos: [...f.elements].map((x) => nome(x.name)).slice(0, 60) }); }), true);
    new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => {
      if (n.nodeType !== 1) return;
      if (n.tagName === 'IFRAME') { anotar('iframe', { id: nome(n.id), endereco: n.src ? endereco(n.src) : 'vazio' }); if (imprimindo && IMPRIME.test(n.src + n.id)) sinal.impressao = true; }
      else if (n.matches('.ui-dialog,[role="dialog"],.modal')) anotar('janela interna', { estrutura: esqueleto(n, 7) });
    }))).observe(document, { childList: true, subtree: true });
  }

  // ---------- nomes das funções do Bling que tratam de lista e impressão ----------
  function funcoes() {
    const RE = /nfc|nota|danfe|imprim|print|list|atualiz|carreg|pesquis|filtr|cupom|recib|^qz$|datatable/i, r = {};
    const resumo = (f) => {
      const s = tentar(() => Function.prototype.toString.call(f), ''); if (/\[native code\]/.test(s)) return null;
      return { parametros: (s.match(/^[^(]*\(([^)]{0,200})\)/) || [])[1] || '', php: [...new Set(s.match(/[\w/.-]+\.php/g) || [])].slice(0, 15),
        chama: [...new Set((s.match(/[\w$.]+(?=\()/g) || []).filter((x) => x.length > 3 && !/^(function|return|switch|while)$/.test(x)))].slice(0, 50),
        chaves: [...new Set((s.match(/["']?[a-zA-Z_]\w{1,30}["']?(?=\s*:)/g) || []).map((x) => x.replace(/["']/g, '')))].slice(0, 40) };
    };
    Object.getOwnPropertyNames(window).filter((k) => RE.test(k) && !/^(on|webkit)/.test(k)).slice(0, 250).forEach((k) => tentar(() => {
      const v = window[k];
      if (typeof v === 'function') { const x = resumo(v); if (x) r[nome(k)] = x; }
      else if (v && typeof v === 'object' && !v.nodeType && v !== window) r[nome(k)] = { objeto: Object.keys(v).slice(0, 60).map((c) => nome(c) + (typeof v[c] === 'function' ? '()' : '')) };
    }));
    return r;
  }
  function linhas() {
    // a lista: o bloco com mais linhas parecidas
    const grupos = [...document.querySelectorAll('tbody,table,ul,div')].filter((e) => !e.closest('#ae-vigia')).map((e) => {
      const f = [...e.children].filter((c) => c.getClientRects().length && /\d{3,}/.test(c.textContent) && c.textContent.length < 1500);
      return { e, f, nota: f.length * (/autorizad|\d{2}\/\d{2}\/\d{4}/i.test(e.textContent) ? 3 : 1) };
    }).filter((g) => g.f.length >= 2 && g.f.every((c) => c.tagName === g.f[0].tagName)).sort((a, b) => b.nota - a.nota);
    return grupos.slice(0, 2);
  }
  const temLista = () => linhas().length > 0;

  function baixar(completo) {
    const partes = [];
    Object.keys(localStorage).filter((k) => k.startsWith(NOTAS + '-')).forEach((k) => { partes.push(tentar(() => JSON.parse(ler(k)), null)); localStorage.removeItem(k); });
    const d = {
      ferramenta: 'vigia-nfce', versao: '0.1.0', completo, pagina: endereco(location.href), titulo: texto(document.title),
      escondida: document.hidden, jquery: tentar(() => window.jQuery.fn.jquery, null), worker: tentar(() => { const w = new Worker(URL.createObjectURL(new Blob(['']))); w.terminate(); return true; }, false),
      listas: linhas().map((g) => { const dono = []; for (let e = g.e, i = 0; e && i < 5; e = e.parentElement, i++) dono.push(esqueleto(e, 0)); return { dono, quantas: g.f.length, cabecalho: esqueleto((g.e.closest('table') || g.e).querySelector('thead'), 4), linhas: g.f.slice(0, 3).map((x) => esqueleto(x, 6)) }; }),
      campos: [...document.querySelectorAll('input,select,button')].filter((e) => !e.closest('#ae-vigia')).slice(0, 400).map((e) => ({ tag: e.tagName.toLowerCase(), id: nome(e.id), name: nome(e.name), tipo: e.type, visivel: e.getClientRects().length > 0, texto: e.tagName === 'BUTTON' ? texto(e.textContent) : '' })),
      funcoes: funcoes(), registro, outrasJanelas: partes.filter(Boolean),
    };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' }));
    a.download = 'vigia-nfce' + (completo ? '' : '-incompleto') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- tela ----------
  const paginaDaNfce = () => /nfc|consumidor/i.test(location.pathname + location.hash + ' ' + document.title) || [...document.querySelectorAll('h1,h2,h3,.breadcrumb,[class*="title"]')].some((e) => e.getClientRects().length && /NFC-?e|notas? fisca(l|is) (de|do|ao) consumidor/i.test(e.textContent.slice(0, 200)));
  function painel() {
    let c = document.getElementById('ae-vigia');
    if (!c) {
      c = document.createElement('div'); c.id = 'ae-vigia';
      c.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;width:300px;background:#1e1e1e;color:#fff;border-radius:10px;padding:12px 14px;font:500 14px/1.4 Inter,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.35)';
      document.body.appendChild(c);
    }
    return c;
  }
  const BOTAO = 'width:100%;margin-top:10px;padding:10px;border:0;border-radius:8px;font:700 14px Inter,system-ui,sans-serif;cursor:pointer;background:#FFC400;color:#1e1e1e';
  function telaInicial() {
    if (!paginaDaNfce() || document.getElementById('ae-vigia')) return;
    const c = painel();
    c.innerHTML = '<b>Vigia NFC-e</b><div>Falta aprender como o Bling imprime a nota. Leva um minuto.</div><button style="' + BOTAO + '">Começar</button>';
    c.querySelector('button').onclick = () => {
      Object.keys(localStorage).filter((k) => k.startsWith(NOTAS)).forEach((k) => localStorage.removeItem(k));
      guardar(CHAVE, String(Date.now())); tentar(() => sessionStorage.setItem(CHAVE, '1')); location.reload();
    };
  }
  let ultimo = '', relogioTela = null;
  function telaCaptura() {
    const lista = temLista();
    const outra = Object.keys(localStorage).some((k) => k.startsWith(NOTAS + '-') && /window\.print|websocket envio/.test(ler(k) || ''));
    // clicou em algo com nome de imprimir: espera um pouco, para pegar também o que vier depois do clique
    const impressa = sinal.impressao || outra || (sinal.clique > 0 && Date.now() - sinal.clique > 6000);
    const pronto = lista && impressa, demorou = Date.now() - inicio > 60000;
    const chave = [lista, impressa, demorou].join();
    if (chave === ultimo) return; ultimo = chave;
    const c = painel(), m = (ok, t) => '<div style="margin-top:6px">' + (ok ? '✅ ' : '⬜ ') + t + '</div>';
    c.innerHTML = '<b>Vigia NFC-e</b>' + m(lista, 'A lista de NFC-e está na tela') + m(impressa, 'Imprima <b>uma</b> nota já autorizada, do jeito de sempre') +
      (pronto ? '<div style="margin-top:8px">Pronto. Baixe e mande na conversa.</div>' : '<div style="margin-top:8px;opacity:.8">Não emita nem cancele nada.</div>') +
      (pronto || demorou ? '<button data-b style="' + BOTAO + '">' + (pronto ? 'Baixar arquivo' : 'Baixar incompleto') + '</button>' : '') +
      '<button data-s style="' + BOTAO.replace('#FFC400', '#444').replace('#1e1e1e', '#fff') + '">Sair</button>';
    const b = c.querySelector('[data-b]'); if (b) b.onclick = () => { baixar(pronto); if (pronto) { localStorage.removeItem(CHAVE); clearInterval(relogioTela); c.innerHTML = '<b>Vigia NFC-e</b><div>Arquivo baixado. Mande na conversa.</div>'; } };
    c.querySelector('[data-s]').onclick = () => { localStorage.removeItem(CHAVE); Object.keys(localStorage).filter((k) => k.startsWith(NOTAS)).forEach((k) => localStorage.removeItem(k)); location.reload(); };
  }

  if (capturando) escutar();
  const comecar = () => {
    if (!principal) { if (capturando && document.body) anotar('página', { endereco: endereco(location.href), estrutura: esqueleto(document.body, 3), funcoes: Object.keys(funcoes()) }); return; }
    if (capturando) { relogioTela = setInterval(() => tentar(telaCaptura), 700); return; }
    telaInicial(); setInterval(() => tentar(telaInicial), 2000);
  };
  if (document.readyState === 'complete') comecar(); else window.addEventListener('load', comecar);
})();
