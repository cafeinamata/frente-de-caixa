// ==UserScript==
// @name         Vigia NFC-e América
// @namespace    americaeletrica
// @version      0.5.0
// @description  Com a lista de NFC-e do Bling aberta no caixa, imprime sozinho duas vias de cada nota nova autorizada. Não emite, não cancela e não altera nota.
// @match        https://www.bling.com.br/nfces.php*
// @match        https://www.bling.com.br/doc.view.danfe.nfce.php*
// @match        https://www.bling.com.br/pdv.php*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(function () {
  'use strict';
// Núcleo do Vigia NFC-e: decide O QUE imprimir. Não sabe nada do Bling: recebe uma ponte.
//   ponte.listar()        -> Promise<[{ id, numero, situacao }]>, só leitura. situacao: 'autorizada' | 'ja-impressa' | 'recusada' | 'outra'
//   ponte.imprimir(nota, vias) -> Promise<{ certeza }>; rejeita se a nota não abriu. certeza falsa: passou pela janela do Chrome e pode ter sido cancelada
// O id do Bling sempre cresce: nota nova é a que tem id maior que a maior de quando ligou (marca).
// Regras: só nota que surgiu depois de ligar; só autorizada; cada nota é tratada uma vez só (sai em cfg.vias vias), mesmo com recarga ou duas abas.
function criarVigia({ ponte, guarda, avisar, agora = () => Date.now(), CFG = {} }) {
  const cfg = { intervalo: 5000, espera: 15000, esperaImpressao: 2 * 3600 * 1000, retomar: 3 * 60 * 1000, recuoMax: 30000, lembrar: 1000, muitas: 20, vias: 2, ...CFG };
  const K = 'ae-vigia-estado';
  // conhecidas: já existiam ou já foram tratadas. pendentes: surgiram depois, mas ainda sem autorização.
  let est = null, ocupado = false, falhas = 0, proxima = 0, parado = false;
  const fila = [], vistas = new Set();
  const ler = () => { try { return JSON.parse(guarda.getItem(K)); } catch (e) { return null; } };
  const salvar = () => { est.conhecidas = est.conhecidas.slice(-cfg.lembrar); guarda.setItem(K, JSON.stringify(est)); };
  const limite = (p, ms, msg) => { let t; return Promise.race([p, new Promise((_, n) => { t = setTimeout(() => n(new Error(msg)), ms); })]).finally(() => clearTimeout(t)); };

  async function conferir() {
    if (parado || ocupado || agora() < proxima) return;
    ocupado = true;
    try {
      const lista = await limite(Promise.resolve().then(() => ponte.listar()), cfg.espera, 'O Bling demorou para responder.');
      if (!Array.isArray(lista)) throw new Error('A lista de notas não veio. O login do Bling pode ter vencido.');
      if (falhas) avisar({ tipo: 'voltou' });
      falhas = 0; proxima = 0;
      if (parado) return;
      const notas = lista.filter((n) => n && Number(n.id) > 0).map((n) => ({ ...n, id: String(n.id) })).sort((a, b) => a.id - b.id);
      if (!est) {
        const antes = ler();
        // recarregou agora há pouco: continua de onde parou. Ficou fechado mais que isso: o que está na lista é antigo.
        if (antes && Array.isArray(antes.conhecidas) && agora() - antes.hora < cfg.retomar) est = antes;
        else {
          const maior = notas.length ? Number(notas[notas.length - 1].id) : 0;
          // saíram enquanto a tela estava fechada: não imprime, mas mostra para a pessoa decidir
          const perdidas = antes && antes.ultima ? notas.filter((n) => Number(n.id) > antes.ultima && n.situacao === 'autorizada') : [];
          est = { hora: agora(), marca: maior, ultima: maior, conhecidas: notas.map((n) => n.id) }; salvar();
          avisar({ tipo: 'ligado', antigas: notas.length, perdidas, ultima: notas.length ? notas[notas.length - 1] : null }); return;
        }
      }
      est.hora = agora();
      const ja = new Set(est.conhecidas);
      const novas = notas.filter((n) => !ja.has(n.id) && Number(n.id) > est.marca);
      const prontas = novas.filter((n) => n.situacao === 'autorizada');
      const demais = prontas.length > cfg.muitas;      // algo estranho: melhor perguntar do que gastar a bobina
      if (demais) avisar({ tipo: 'muitas', notas: prontas });
      novas.forEach((n) => {
        est.ultima = Math.max(est.ultima, Number(n.id));
        if (n.situacao === 'autorizada') { est.conhecidas.push(n.id); if (!demais) fila.push({ n, vias: cfg.vias }); }
        else if (n.situacao === 'ja-impressa') { est.conhecidas.push(n.id); avisar({ tipo: 'ja-impressa', nota: n }); }
        else if (n.situacao === 'recusada' && !vistas.has(n.id)) { vistas.add(n.id); avisar({ tipo: 'recusada', nota: n }); }
      });
      avisar({ tipo: 'conferiu', ultima: notas.length ? notas[notas.length - 1] : null });
      salvar();                         // grava ANTES de imprimir: na dúvida, não sai em dobro
    } catch (e) {
      falhas++; proxima = agora() + Math.min(cfg.intervalo * 2 ** (falhas - 1), cfg.recuoMax);
      if (falhas === 2) avisar({ tipo: 'sem-lista', msg: e.message });
    } finally { ocupado = false; }
    imprimirFila();
  }
  let imprimindo = false;
  async function imprimirFila() {
    if (imprimindo) return; imprimindo = true;
    try {
      while (fila.length && !parado) {
        const { n, vias, fim = () => {} } = fila.shift();
        avisar({ tipo: 'imprimindo', nota: n, vias });
        try { const r = await limite(Promise.resolve().then(() => ponte.imprimir(n, vias)), cfg.esperaImpressao, 'A impressora não respondeu.'); const certeza = !(r && r.certeza === false); avisar({ tipo: 'impressa', nota: n, vias, certeza }); fim(certeza ? 'ok' : 'confira'); }
        catch (e) { avisar({ tipo: 'nao-imprimiu', nota: n, msg: e.message }); fim('erro'); }   // não tenta de novo sozinho: pode já ter saído no papel
      }
    } finally { imprimindo = false; }
  }
  return { conferir, reimprimir: (n, vias = cfg.vias, fim) => { fila.push({ n, vias, fim }); return imprimirFila(); }, parar: () => { parado = true; }, cfg };
}
// Recados do balcão: "Imprimir no caixa", no histórico de vendas da tela nova. O recado mora em um produto inativo do Bling, que só serve para isso.
//   observacoes: escrito pelo balcão, AE-<senha>-<idNota>-<numero>. descricaoComplementar: escrito só pelo caixa, AE-<senha>-<resposta>.
//   resposta: peguei | ok | confira | erro | fora
// Recado que já estava lá ao ligar é velho e não imprime. Cada senha vale uma vez. Antes de imprimir, confere de novo se o balcão não desistiu.
function criarRecados({ caixa, vigia, guarda, avisar = () => {} }) {
  const K = 'ae-vigia-recados', PEDIDO = /AE-([a-z0-9]{8})-(\d{1,18})-(\d{1,12})(?!\d)/g;
  let vistos = null, respostas = [], ocupado = false, escrita = Promise.resolve();
  const pedidos = (t) => [...String(t || '').matchAll(PEDIDO)].map((m) => ({ senha: m[1], id: m[2], numero: m[3] }));
  const lembrar = (senha) => { vistos.push(senha); vistos = vistos.slice(-200); guarda.setItem(K, JSON.stringify(vistos)); };
  function responder(senha, r) {
    respostas = respostas.filter((x) => x.senha !== senha).concat({ senha, r }).slice(-10);
    escrita = escrita.catch(() => {}).then(() => caixa.responder(respostas.map((x) => 'AE-' + x.senha + '-' + x.r).join(' ')));
    return escrita;
  }
  async function conferir() {
    if (ocupado) return; ocupado = true;
    try {
      const l = pedidos(await caixa.ler());
      if (!vistos) { let a = []; try { a = JSON.parse(guarda.getItem(K)) || []; } catch (e) { /* primeira vez */ } vistos = Array.isArray(a) ? a : []; l.forEach((p) => { if (!vistos.includes(p.senha)) lembrar(p.senha); }); return; }
      for (const p of l.filter((x) => !vistos.includes(x.senha))) {
        lembrar(p.senha);                 // grava ANTES: na dúvida, não sai em dobro
        await responder(p.senha, 'peguei');
        if (!pedidos(await caixa.ler()).some((x) => x.senha === p.senha)) { await responder(p.senha, 'fora'); continue; }
        const nota = { id: p.id, numero: p.numero, situacao: 'autorizada' };
        avisar({ tipo: 'recado', nota });
        vigia.reimprimir(nota, 1, (r) => { responder(p.senha, r).catch(() => {}); });
      }
    } catch (e) { /* o balcão percebe a falta de resposta; as notas novas não dependem disto */ } finally { ocupado = false; }
  }
  return { conferir };
}
// Relógio que não dorme: o Chrome segura setInterval de aba escondida em 1 vez por minuto; dentro de um Worker, não.
function relogio(ms, f) {
  try {
    const u = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),' + Number(ms) + ')'])), w = new Worker(u);
    let reserva = null; w.onmessage = f; w.onerror = () => { reserva = reserva || setInterval(f, ms); };
    return () => { w.terminate(); clearInterval(reserva); };
  } catch (e) { const t = setInterval(f, ms); return () => clearInterval(t); }
}
// Só uma aba vigia; se ela fechar, a outra assume.
function umaAbaSo(assumir, esperar) {
  if (!navigator.locks) { assumir(); return; }
  navigator.locks.request('ae-vigia-nfce', { ifAvailable: true }, (l) => { if (l) { assumir(); return new Promise(() => {}); } esperar(); return navigator.locks.request('ae-vigia-nfce', () => { assumir(); return new Promise(() => {}); }); });
}
  // ---------- guardar e ler ----------
  const LIGADO = 'ae-vigia-ligado', PULSO = 'ae-vigia-pulso', AVISO = 'ae-vigia-aviso', ESTADO = 'ae-vigia-estado', ANTES = 'ae-vigia-auto-antes', JANELA = 'ae-vigia-janela', MANUAL = 'ae-vigia-manual';
  const AUTO = 'ae-pdv-auto-imprimir', PERFIL = 'ae-pdv-perfil';        // chaves do Frente de Caixa América
  const ler = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const gravar = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* sem espaço */ } };
  const el = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt !== undefined) e.textContent = txt; return e; };
  const quandoPronto = (f) => { if (document.readyState === 'complete') f(); else window.addEventListener('load', f); };
  const QUADRO = 'ae-vigia-impressao';

  // ---------- dentro do quadro da nota: o DANFE do Bling pode se imprimir sozinho; só o Vigia imprime ----------
  if (window.name === QUADRO && window !== window.top) {
    const nativa = window.print.bind(window);
    window.print = () => {};
    window.aeImprimir = nativa;
    return;
  }
  if (window !== window.top) return;

  // ---------- no Frente de Caixa: só repete os avisos, porque é para lá que o caixa olha ----------
  if (/\/pdv\.php$/.test(location.pathname)) {
    const mostrar = (t) => {
      let f = document.getElementById('ae-vigia-faixa');
      if (!t) { if (f) f.remove(); return; }
      if (!f) {
        f = el('div', 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483000;max-width:560px;padding:12px 18px;border-radius:10px;background:#C8102E;color:#fff;font:600 15px/1.4 Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.3)');
        f.id = 'ae-vigia-faixa'; f.onclick = () => f.remove(); document.body.appendChild(f);
      }
      f.textContent = t;
    };
    window.addEventListener('storage', (e) => { if (e.key === AVISO && ler(LIGADO) === '1') mostrar(e.newValue ? e.newValue.replace(/^\d+\|/, '') : ''); });
    // Com a janela de impressão aberta o Chrome congela a aba da lista: quem avisa é esta aqui.
    let avisou = false, janela = false;
    setInterval(() => {
      const [desde, numero] = (ler(JANELA) || '').split('|'), ha = Date.now() - Number(desde || 0);
      const esperando = ler(LIGADO) === '1' && !!desde && ha > 3000 && ha < 15 * 60000;
      if (esperando && !janela) mostrar('A nota ' + numero + ' está esperando: vá na aba da lista de NFC-e e clique em Imprimir na janela do Chrome.');
      if (!esperando && janela) mostrar('');
      janela = esperando;
      if (esperando) { avisou = false; return; }
      const sumiu = ler(LIGADO) === '1' && Date.now() - Number(ler(PULSO) || 0) > 90000;
      if (sumiu && !avisou) mostrar('A tela de NFC-e do Bling está fechada: as notas novas não estão sendo impressas. Abra a lista de NFC-e.');
      if (!sumiu && avisou) mostrar('');
      avisou = sumiu;
    }, 1500);
    return;
  }
  if (!/\/nfces\.php$/.test(location.pathname)) return;

  // ---------- ponte com o Bling (visto na captura de 28/12/2026) ----------
  // A própria página pede a lista ao abrir (xajax listarNFCes). Guardamos esse pedido e o repetimos igual, só com as datas de ontem e hoje.
  // Assim, filtro ou busca que alguém fizer na tela depois não muda o que o Vigia enxerga.
  let modelo = null;
  const AX = XMLHttpRequest.prototype, abrirX = AX.open, enviarX = AX.send, cabX = AX.setRequestHeader;
  AX.open = function (m, u) { this.aeV = { m, u: String(u), cab: [] }; return abrirX.apply(this, arguments); };
  AX.setRequestHeader = function (k, v) { if (this.aeV) this.aeV.cab.push([k, v]); return cabX.apply(this, arguments); };
  AX.send = function (b) {
    try {
      if (!modelo && this.aeV && /\/nfces\.server\.php/.test(this.aeV.u) && b) {
        const c = typeof b === 'string' || b instanceof URLSearchParams ? [...new URLSearchParams(b)] : b instanceof FormData ? [...b] : [];
        if (c.some(([k, v]) => k === 'xajax' && v === 'listarNFCes')) modelo = { ...this.aeV, campos: c, form: b instanceof FormData };
      }
    } catch (e) { /* nunca atrapalha o Bling */ }
    return enviarX.apply(this, arguments);
  };
  const dia = (d) => [d.getDate(), d.getMonth() + 1].map((x) => String(x).padStart(2, '0')).join('/') + '/' + d.getFullYear();
  const DATA = /^\d{2}\/\d{2}\/\d{4}$/;
  function pedir() {
    return new Promise((ok, erro) => {
      if (!modelo) { erro(new Error('A lista de NFC-e não carregou. Recarregue a página.')); return; }
      const c = modelo.form ? new FormData() : new URLSearchParams();
      let n = 0;
      modelo.campos.forEach(([k, v]) => {
        if (k === 'xajaxr') v = String(Date.now());
        else if (DATA.test(v)) v = dia(n++ ? new Date() : new Date(Date.now() - 864e5));
        c.append(k, v);
      });
      const x = new XMLHttpRequest();
      abrirX.call(x, modelo.m, modelo.u);
      modelo.cab.forEach(([k, v]) => cabX.call(x, k, v));
      x.timeout = 14000;
      x.onload = () => {
        let j = null; try { j = JSON.parse(x.responseText); } catch (e) { /* veio outra coisa */ }
        // sem nota no período o Bling pode mandar data vazia, em lista ou em objeto
        const d = j && j.data;
        if (x.status !== 200 || !j || !('data' in j)) { erro(new Error('O Bling não mandou a lista. O login pode ter vencido: recarregue esta página e entre de novo.')); return; }
        ok(Array.isArray(d) ? d : d && typeof d === 'object' ? Object.values(d) : []);
      };
      x.onerror = x.ontimeout = () => erro(new Error('Sem resposta do Bling. Confira a internet.'));
      enviarX.call(x, c instanceof FormData ? c : c.toString());
    });
  }
  // Códigos da tela do Bling, que não são os da API. Só o 6 (Autorizada) foi visto; os outros são os antigos do Bling e a tela tem a palavra final.
  const PADRAO = { 5: 'Rejeitada', 6: 'Autorizada', 7: 'Emitida DANFE', 10: 'Denegada' };
  function nomeSituacao(cod) {
    const linha = [...document.querySelectorAll('table.tabela-listagem tr[situacao="' + Number(cod) + '"]')][0];
    const t = linha && [...linha.querySelectorAll('td span')].map((s) => s.textContent.trim()).find((s) => /^(autorizada|rejeitada|denegada|cancelada|pendente|emitida)/i.test(s));
    const op = [...document.querySelectorAll('#situacaoPesq option')].find((o) => o.value === String(cod));
    return t || (op && op.textContent.trim()) || PADRAO[cod] || '';
  }
  function situacao(cod) {
    const t = nomeSituacao(cod);
    return /^autorizada/i.test(t) ? 'autorizada' : /emitida danfe/i.test(t) ? 'ja-impressa' : /rejeitada|denegada/i.test(t) ? 'recusada' : 'outra';
  }
  const ponte = {
    listar: async () => (await pedir()).map((n) => ({ id: n.id, numero: String(n.numero || ''), situacao: situacao(n.situacao) })),
    imprimir: (n, vias) => new Promise((ok, erro) => {
      const f = el('iframe', 'position:fixed;left:-2000px;top:0;width:420px;height:900px;border:0');
      f.name = QUADRO; f.src = 'doc.view.danfe.nfce.php?idNota=' + encodeURIComponent(n.id);
      const fim = (g, v) => { clearTimeout(prazo); gravar(JANELA, null); setTimeout(() => f.remove(), 3000); g(v); };
      const prazo = setTimeout(() => fim(erro, new Error('O Bling demorou para abrir a nota.')), 30000);
      f.onload = async () => {
        try {
          const w = f.contentWindow, d = w.document;
          if (!d.querySelector('#container') || (d.body.textContent || '').trim().length < 40) throw new Error('O Bling não abriu a nota.');
          let nativa = w.aeImprimir;
          if (!nativa) { nativa = w.print.bind(w); w.print = () => {}; }
          // espera o QR Code e as imagens
          await Promise.race([Promise.all([...d.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; }))), new Promise((r) => setTimeout(r, 4000))]);
          clearTimeout(prazo);
          // print() volta na hora; quem diz que acabou é o afterprint. Direto leva menos de 1 s; com a janela, só depois que alguém clica.
          // O Chrome não conta se a pessoa imprimiu ou cancelou.
          // Cada via é uma impressão separada, para a guilhotina cortar entre elas.
          let certeza = true;
          for (let via = 1; via <= vias; via++) {
            gravar(JANELA, Date.now() + '|' + n.numero);
            await new Promise((r) => setTimeout(r, via === 1 ? 200 : 800));   // o quadro aparece antes de a janela congelar a página; entre vias, o Chrome fecha a impressão anterior
            const t = Date.now();
            await new Promise((r) => { w.addEventListener('afterprint', r, { once: true }); w.focus(); nativa(); });
            if (Date.now() - t >= 1500) certeza = false;
          }
          gravar(MANUAL, certeza ? null : '1');
          fim(ok, { certeza });
        } catch (e) { fim(erro, e); }
      };
      f.onerror = () => fim(erro, new Error('O Bling não abriu a nota.'));
      document.body.appendChild(f);
    }),
  };

  // ---------- recados do balcão ----------
  const RECADO = '';                 // id do produto inativo que leva os recados; vazio = recurso desligado
  const produto = (settings) => window.FetchAPI({ url: '/Api/v3/produtos/' + RECADO, settings }).then((x) => x.body);
  const caixaDeRecados = {
    ler: async () => { const d = (await produto({ method: 'GET' })).data; return d && d.observacoes; },
    responder: (t) => produto({ method: 'PATCH', body: { descricaoComplementar: t } }),
  };

  // ---------- quadro na tela ----------
  const BOTAO = 'width:100%;margin-top:10px;padding:10px;border:0;border-radius:8px;font:700 14px Inter,system-ui,sans-serif;cursor:pointer;';
  const historico = [];          // { nota, texto, ruim }
  let vigia = null, aviso = '', hora = '', ultima = null, espera = false, titulo = '';
  const alertar = (t) => { aviso = t; gravar(AVISO, t ? Date.now() + '|' + t : null); };
  function anotar(nota, texto, ruim) { const i = historico.findIndex((h) => h.nota.id === nota.id); if (i >= 0) historico.splice(i, 1); historico.unshift({ nota, texto, ruim, hora: new Date().toLocaleTimeString('pt-BR').slice(0, 5) }); historico.length = Math.min(historico.length, 30); }
  function desenhar() {
    let c = document.getElementById('ae-vigia');
    if (!c) { c = el('div', 'position:fixed;right:16px;bottom:16px;z-index:2147483000;width:300px;max-height:80vh;overflow:auto;background:#1e1e1e;color:#fff;border-radius:10px;padding:12px 14px;font:500 14px/1.4 Inter,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.35)'); c.id = 'ae-vigia'; document.body.appendChild(c); }
    c.textContent = '';
    const ligado = ler(LIGADO) === '1';
    if (!titulo) titulo = document.title;
    document.title = (aviso ? '⚠ ' : '') + titulo;
    c.appendChild(el('div', 'font-weight:700', 'Vigia NFC-e: ' + (!ligado ? 'desligado' : espera ? 'em espera' : 'ligado')));
    if (!ligado) c.appendChild(el('div', '', 'Imprime sozinho duas vias de cada nota nova autorizada. Ligue só no computador do caixa.'));
    else if (espera) c.appendChild(el('div', '', 'Outra aba já está vigiando. Se ela fechar, esta assume.'));
    else c.appendChild(el('div', 'opacity:.8', hora ? 'Conferido às ' + hora + (ultima ? '. Última nota: ' + ultima.numero : '. Nenhuma nota desde ontem') : 'Lendo a lista...'));
    if (aviso) { const a = el('div', 'margin-top:8px;padding:8px 10px;border-radius:8px;background:#C8102E;cursor:pointer', aviso); a.title = 'Clique para fechar'; a.onclick = () => { alertar(''); desenhar(); }; c.appendChild(a); }
    if (ligado && ler(MANUAL)) c.appendChild(el('div', 'margin-top:8px;padding:8px 10px;border-radius:8px;background:#FFC400;color:#1e1e1e', 'A última impressão não saiu direto: o Chrome abriu a janela e esperou um clique. Para sair sozinho, abra o Chrome pelo atalho com --kiosk-printing.'));
    historico.slice(0, 5).forEach((h) => {
      const l = el('div', 'display:flex;gap:8px;align-items:center;margin-top:6px'), b = el('button', 'border:0;border-radius:6px;padding:4px 8px;font:600 12px Inter,system-ui,sans-serif;cursor:pointer;background:#444;color:#fff', h.texto === 'não impressa' ? 'Imprimir' : 'Mais 1 via');
      l.appendChild(el('span', 'flex:1;' + (h.ruim ? 'color:#ff9aa8' : ''), h.hora + ' nota ' + h.nota.numero + ' ' + h.texto));
      b.onclick = () => { b.disabled = true; if (vigia) vigia.reimprimir(h.nota, h.texto === 'não impressa' ? undefined : 1); };
      if (h.nota.situacao !== 'recusada') l.appendChild(b);
      c.appendChild(l);
    });
    if (ligado && !espera && ultima && ultima.situacao === 'autorizada') { const t = el('button', BOTAO + 'background:#444;color:#fff', 'Testar: imprimir a nota ' + ultima.numero); t.onclick = () => { t.disabled = true; vigia.reimprimir(ultima); }; c.appendChild(t); }
    const b = el('button', BOTAO + (ligado ? 'background:#444;color:#fff' : 'background:#FFC400;color:#1e1e1e'), ligado ? 'Desligar' : 'Ligar neste computador');
    b.onclick = () => {
      gravar(LIGADO, ligado ? null : '1'); gravar(ESTADO, null); gravar(AVISO, null); gravar(JANELA, null); gravar(MANUAL, null); gravar(PULSO, String(Date.now()));
      // o Frente de Caixa também imprime a nota emitida no caixa: com os dois ligados sairia em dobro
      if (!ligado) { if (ler(PERFIL) === 'caixa' && ler(AUTO) !== '0') { gravar(ANTES, ler(AUTO) || '1'); gravar(AUTO, '0'); } }
      else if (ler(ANTES)) { gravar(AUTO, ler(ANTES)); gravar(ANTES, null); }
      location.reload();
    };
    c.appendChild(b);
    if (ler(ANTES)) c.appendChild(el('div', 'margin-top:8px;opacity:.8;font-size:12px', 'O "Imprimir auto" do Frente de Caixa foi desligado para não sair em dobro. Recarregue o Frente de Caixa uma vez.'));
  }
  const nVias = (v) => v + (v > 1 ? ' vias' : ' via');
  function receber(a) {
    if (a.tipo === 'conferiu' || a.tipo === 'ligado') { hora = new Date().toLocaleTimeString('pt-BR'); gravar(PULSO, String(Date.now())); if (a.ultima) ultima = a.ultima; }
    if (a.tipo === 'ligado' && a.perdidas.length) { a.perdidas.forEach((n) => anotar(n, 'não impressa', true)); alertar(a.perdidas.length + ' nota(s) saíram com esta tela fechada e não foram impressas. Se precisar, clique em Imprimir.'); }
    if (a.tipo === 'imprimindo') anotar(a.nota, 'abrindo ' + nVias(a.vias) + '. Se a janela do Chrome aparecer, clique em Imprimir' + (a.vias > 1 ? ' em cada uma' : ''));
    if (a.tipo === 'impressa') anotar(a.nota, (a.certeza ? 'enviada, ' : 'confira no papel, ') + nVias(a.vias), !a.certeza);
    if (a.tipo === 'ja-impressa') anotar(a.nota, 'já impressa');
    if (a.tipo === 'recusada') { anotar(a.nota, 'recusada', true); alertar('A nota ' + a.nota.numero + ' foi recusada e não será impressa. Veja o motivo no Bling.'); }
    if (a.tipo === 'nao-imprimiu') { anotar(a.nota, 'não impressa', true); alertar('A nota ' + a.nota.numero + ' não foi impressa. ' + a.msg); }
    if (a.tipo === 'muitas') { a.notas.forEach((n) => anotar(n, 'não impressa', true)); alertar('Apareceram ' + a.notas.length + ' notas de uma vez, então nenhuma foi impressa. Chame o responsável.'); }
    if (a.tipo === 'sem-lista') alertar(a.msg + ' As notas novas não estão sendo impressas.');
    if (a.tipo === 'voltou' && /não estão sendo impressas/.test(aviso)) alertar('');
    desenhar();
  }
  quandoPronto(() => {
    desenhar();
    if (ler(LIGADO) !== '1') return;
    umaAbaSo(() => {
      espera = false; alertar(''); gravar(JANELA, null); desenhar();
      vigia = criarVigia({ ponte, guarda: localStorage, avisar: receber });
      // dá tempo de a página pedir a lista dela, que serve de modelo
      const recados = RECADO && typeof window.FetchAPI === 'function' ? criarRecados({ caixa: caixaDeRecados, vigia, guarda: localStorage }) : null;
      let voltas = 0;
      relogio(vigia.cfg.intervalo, () => { if (modelo || ++voltas > 3) vigia.conferir(); if (recados) recados.conferir(); });
    }, () => { espera = true; desenhar(); });
  });
})();
