// Bling de mentira, com os nomes vistos na captura de 28/12/2026. Roda junto do 3.0.3 e do Vigia. Uso: node teste.js [pasta para as imagens]
const { chromium } = require('playwright'), fs = require('fs'), assert = require('assert');
const B = 'https://www.bling.com.br', P = __dirname + '/../', L = (p) => fs.readFileSync(P + p, 'utf8'), fotos = process.argv[2];
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1366, height: 640 }, deviceScaleFactor: 2 });
  ctx.setDefaultTimeout(8000); const papel = [], pedidos = [], erros = []; let modo = 'ok', demora = 900;
  const iso = (a) => { const d = new Date(); d.setDate(d.getDate() - a); return d.toLocaleDateString('sv-SE'); };
  const nomes = ['Consumidor Final', 'Fulana Exemplo', 'Beltrano Açaí', '<img src=x onerror=alert(1)>', 'Consumidor Final', 'Sicrano Exemplo'];
  const N = (i, a, situacao = '6') => ({ id: String(27830000000 + i), numero: '00' + (5200 + i), data: iso(a) + ' ' + String(8 + (i % 10)).padStart(2, '0') + ':15:00', contato: nomes[i % 6], situacao, valor: (i * 12.5).toFixed(2), chaveAcesso: String(i).padStart(44, '3'), nroVenda: String(5700 + i) });
  let notas = [...[1, 2, 3].map((i) => N(i, 1)), ...[4, 5, 6, 7, 8, 9, 10, 11].map((i) => N(i, 0)), N(12, 0, '5')];
  await ctx.exposeBinding('papel', (s, id) => { papel.push(id); });
  // print de mentira nativo: cada quadro avisa qual nota "saiu"
  await ctx.addInitScript(() => { window.print = () => { window.papel(new URLSearchParams(location.search).get('idNota') || 'PAGINA'); setTimeout(() => window.dispatchEvent(new Event('afterprint')), 100); }; });
  for (const s of ['vigia-nfce/vigia-nfce.user.js', 'vendas-do-dia/vendas-do-dia.user.js']) await ctx.addInitScript({ content: L(s).replace(/^/, 'if(/bling/.test(location.host)){').concat('}') });
  const lista = `<title>Notas</title><select id="situacaoPesq"><option value="5">Rejeitada</option><option value="6">Autorizada</option></select><div id="lista"></div><script>
    setTimeout(function(){var x=new XMLHttpRequest();x.open('POST','/services/nfces.server.php?f=listarNFCes');x.setRequestHeader('Content-Type','application/x-www-form-urlencoded');x.setRequestHeader('X-Teste','1');
      x.send('xajax=listarNFCes&xajaxr=1'+['','undefined','1','','01/12/2026','31/12/2026','<filtro></filtro>'].map(function(v){return '&xajaxargs[]='+encodeURIComponent(v)}).join(''))},400);</script>`;
  const pdv = `<body style="margin:0;font:14px sans-serif;background:#EEF1F4"><div style="height:50px;background:#fff;padding:14px;box-sizing:border-box"><b>AMERICA COMERCIAL ELETRICA</b></div><div class="mdc-layout-grid__inner" style="margin:8px;background:#fff;height:500px"><div style="background:#5BAE6A;color:#fff;padding:14px;font-size:22px">Venda</div><input id="busca_produto" placeholder="Pesquise por código"></div><div><button id="btn_finalizar_venda">Finalizar venda</button></div>
    <script>window.atalhos=0;document.addEventListener('keydown',function(){window.atalhos++});var F={};const store={state:{items:[],paymentInfo:{},pendingOrders:[{id:1,numeroPedido:5748,cliente:{nome:'Cliente Aberto'}},{id:2,numeroPedido:5752}]}};window.frenteCaixa={getGlobalVar:function(){return false},loadOpenOrders:function(){}};</script><script>${L('base/pdv-america-3.0.3.user.js')}</script></body>`;
  await ctx.route('**/*', async (r) => {
    const q = r.request(), u = new URL(q.url()), html = (body, headers) => r.fulfill({ contentType: 'text/html', body, headers: { 'content-type': 'text/html', ...headers } });
    if (u.pathname === '/services/nfces.server.php') {
      const a = new URLSearchParams(q.postData()).getAll('xajaxargs[]'); pedidos.push({ a, cab: q.headers() });
      if (modo === 'login') return html('<html>Entrar</html>');
      if (modo === 'vazio') return r.fulfill({ contentType: 'application/json', body: '{"data":"","paginacao":{}}' });
      const k = (t) => t.split('/').reverse().join('-'), f = notas.filter((n) => n.data.slice(0, 10) >= k(a[4]) && n.data.slice(0, 10) <= k(a[5]));
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: f, paginacao: { totalRegistros: String(f.length) } }) });
    }
    if (u.pathname === '/doc.view.danfe.nfce.php') { const n = notas.find((x) => x.id === u.searchParams.get('idNota')); await new Promise((s) => setTimeout(s, demora === 900 ? 100 : demora));
      return html(modo === 'sem-nota' ? 'erro' : `<body style="font:13px monospace"><div id="container" style="width:290px;margin:auto"><p style="text-align:center"><b>LOJA EXEMPLO</b><br>DANFE NFC-e</p><p>1 Disjuntor DIN 1x10A<br>2 Fita isolante 19mm</p><p>TOTAL R$ ${n.valor}</p><p>NFC-e ${n.numero}<br>Cliente: ${n.contato.replace(/</g, '&lt;')}</p></div><script>setTimeout(function(){window.print()},300);setTimeout(function(){window.print()},700)</script></body>`); }
    if (u.pathname === '/nfces.php') return modo === 'login-topo' ? html('<script>top.location="/login"</script>Entrar') : modo === 'barrado' ? html(lista, { 'x-frame-options': 'DENY' }) : html(lista);
    return html(u.pathname === '/pdv.php' ? pdv : '<body>login</body>');
  });
  const ate = async (f, m, ms = 8000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) throw new Error('não aconteceu: ' + m); await dorme(50); } };
  const dorme = (ms) => new Promise((r) => setTimeout(r, ms)), id = (i) => String(27830000000 + i), ok = (t) => console.log('ok   ' + t);
  const p = await ctx.newPage(); p.on('pageerror', (e) => erros.push(e.message)); p.on('dialog', (d) => { erros.push('dialog ' + d.message()); d.dismiss(); });
  await p.goto(B + '/pdv.php'); await p.waitForSelector('#ae-pdv-barra');
  const linhas = () => p.locator('#ae-vendas tbody tr'), foto = async (n) => { if (fotos) await p.screenshot({ path: fotos + '/' + n + '.png' }); };
  await p.locator('.aba').waitFor(); assert.equal(pedidos.length, 0); await foto('fechada'); ok('fechada: só a aba na tela, nada é consultado');
  await p.focus('#busca_produto'); await p.click('.aba'); await linhas().first().waitFor(); assert.equal(await linhas().count(), 9);
  const h = pedidos.at(-1); assert.equal(h.a[4], new Date().toLocaleDateString('pt-BR')); assert.equal(h.a[5], h.a[4]); assert.equal(h.a[6], '<filtro></filtro>'); assert.equal(h.cab['x-teste'], '1'); ok('lista só as vendas de hoje, com o pedido do próprio Bling');
  assert.match(await linhas().first().innerText(), /5212[\s\S]*5712[\s\S]*Rejeitada[\s\S]*150,00/); assert.match(await p.locator('.abertos').innerText(), /5748 \(Cliente Aberto\), 5752/); ok('mais nova primeiro, com nota, pedido, cliente e valor; mostra pedidos sem nota');
  assert(await p.locator('text=<img src=x').count()); ok('nome de cliente é texto, nunca código');
  const achar = async (t) => { await p.fill('#ae-vendas input', t); return linhas().count(); };
  assert.equal(await achar('acai'), 1); assert.equal(await achar('5206'), 1); assert.equal(await achar('5706'), 1); assert.equal(await achar('62,50'), 1); assert.equal(await achar('https://x?p=' + String(7).padStart(44, '3') + '|2|1'), 1); assert.equal(await achar('zzz'), 0); await achar(''); ok('procura por cliente sem acento, nota, pedido, valor e QR Code do cupom');
  await linhas().nth(1).click(); const botao = p.locator('.dir > .forte'); await ate(() => botao.isEnabled(), 'cupom abrir'); await dorme(1000); assert.deepEqual(papel, []); await foto('aberta'); ok('ver o cupom não imprime, mesmo com o Bling mandando imprimir sozinho');
  await botao.click(); await botao.click({ force: true, timeout: 500 }).catch(() => {}); await ate(() => papel.length, 'imprimir'); await dorme(3200); assert.deepEqual(papel, [id(11)]); ok('imprimir de novo: sai uma via só, mesmo com clique repetido');
  assert.match(await p.locator('.diz').innerText(), /Enviada/); await botao.click(); await ate(() => papel.length === 2, 'segunda'); await dorme(2800); ok('dá para imprimir outra via depois');
  await linhas().first().click(); await p.waitForSelector('text=só para consulta'); assert(await botao.isDisabled()); ok('nota recusada: mostra, mas não imprime');
  demora = 700; await linhas().nth(2).click(); await dorme(250); await linhas().nth(4).click(); await ate(() => botao.isEnabled(), 'abrir'); await botao.click(); await ate(() => papel.length === 3, 'imprimir a certa'); assert.equal(papel[2], id(8)); demora = 900; await dorme(2800); ok('trocar rápido de venda imprime a que está na tela');
  const at = await p.evaluate(() => window.atalhos); await p.focus('#ae-vendas input'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('F2'); assert.equal(await p.evaluate(() => window.atalhos), at); ok('teclas não chegam aos atalhos do Bling');
  await p.click('text=Ontem'); await ate(async () => (await linhas().count()) === 3, 'ontem'); assert(await p.locator('.abertos').isHidden()); ok('ontem: outra lista');
  await p.keyboard.press('Escape'); assert(await p.locator('.painel').isHidden()); assert.equal(await p.evaluate(() => document.activeElement.id), 'busca_produto'); ok('Esc fecha e devolve o cursor ao Bling');
  modo = 'vazio'; await p.click('.aba'); await p.waitForSelector('text=Nenhuma venda com nota hoje'); ok('dia sem venda');
  modo = 'login'; await p.click('text=Atualizar'); await p.waitForSelector('text=Não consegui abrir a lista'); modo = 'ok'; await p.click('button:text-is("Tentar de novo")'); await ate(async () => (await linhas().count()) === 9, 'voltar'); ok('login vencido: avisa, e tentar de novo funciona');
  modo = 'sem-nota'; await linhas().nth(1).click(); await p.waitForSelector('text=O Bling não abriu este cupom'); assert(await botao.isDisabled()); modo = 'ok'; await p.click('button:text-is("Tentar de novo")'); await ate(() => botao.isEnabled(), 'reabrir'); ok('cupom que não abre: avisa e tenta de novo');
  assert.deepEqual(erros, []); assert(!papel.includes('PAGINA')); assert.equal(papel.length, 3);
  // página do Bling que recusa o quadro, ou login que tenta tomar a tela: a venda aberta não pode se perder
  await Promise.all(['barrado', 'login-topo'].map(async (m, i) => { await dorme(i * 1500); modo = m; const q = await ctx.newPage(); await q.goto(B + '/pdv.php'); await q.locator('.aba').click(); await dorme(1200); assert.match(q.url(), /pdv\.php/); await q.waitForSelector('text=Não consegui abrir a lista', { timeout: 40000 }); assert.match(q.url(), /pdv\.php/); ok(m + ': avisa e a página do caixa fica no lugar'); }));
  await b.close(); console.log('tudo certo');
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
