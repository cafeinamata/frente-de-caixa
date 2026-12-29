// Bling de mentira, montado com os nomes vistos na captura de 28/12/2026. Confere o caminho inteiro, até o print().
const { chromium } = require('playwright'), fs = require('fs'), assert = require('assert');
const B = 'https://www.bling.com.br';
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1366, height: 599 } });
  const papel = [], pedidos = [], erros = []; let notas = [], modo = 'ok', autoDanfe = true;
  const N = (id, situacao = '6') => ({ id: String(27830000000 + id), numero: '00' + (5000 + id), data: '2026-12-28 10:00:00', contato: 'Fulana', situacao, valor: '10.00' });
  await ctx.exposeBinding('papel', (s, id) => { papel.push(id); });
  await ctx.addInitScript(() => { window.print = () => { window.papel(new URLSearchParams(location.search).get('idNota') || 'PAGINA'); setTimeout(() => window.dispatchEvent(new Event('afterprint')), 100); }; });
  await ctx.addInitScript(fs.readFileSync(__dirname + '/vigia-nfce.user.js', 'utf8'));
  const lista = `<title>Notas</title><select id="situacaoPesq"><option value="5">Rejeitada</option><option value="6">Autorizada</option></select><div id="lista"></div><script>
    function xajax_listarNFCes(){var a=[].slice.call(arguments),x=new XMLHttpRequest();x.open('POST','/services/nfces.server.php?f=listarNFCes');x.setRequestHeader('Content-Type','application/x-www-form-urlencoded');x.setRequestHeader('X-Teste','1');
      x.onload=function(){try{lista.innerHTML='<table class="tabela-listagem"><tbody>'+JSON.parse(x.responseText).data.map(function(n){return '<tr id="'+n.id+'" numero="'+n.numero+'" situacao="'+n.situacao+'"><td><span>'+n.numero+'</span></td></tr>'}).join('')+'</tbody></table>'}catch(e){}};
      x.send('xajax=listarNFCes&xajaxr=1'+a.map(function(v){return '&xajaxargs[]='+encodeURIComponent(v)}).join(''))}
    xajax_listarNFCes('','undefined','1','','01/12/2026','31/12/2026','<filtro></filtro>');</script>`;
  await ctx.route('**/*', (r) => {
    const q = r.request(), u = new URL(q.url());
    if (u.pathname === '/services/nfces.server.php') { pedidos.push({ corpo: q.postData(), cab: q.headers() }); return modo === 'login' ? r.fulfill({ contentType: 'text/html', body: '<html>Entrar</html>' }) : r.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [...notas].reverse(), paginacao: {} }) }); }
    if (u.pathname === '/doc.view.danfe.nfce.php') return r.fulfill({ contentType: 'text/html', body: modo === 'sem-nota' ? '<body>erro</body>' : '<body><div id="container">' + 'DANFE NFC-e '.repeat(10) + '</div>' + (autoDanfe ? '<script>setTimeout(function(){window.print()},900)</script>' : '') + '</body>' });
    return r.fulfill({ contentType: 'text/html', body: u.pathname === '/nfces.php' ? lista : '<body>pdv</body>' });
  });
  const olhar = (p) => p.on('pageerror', (e) => erros.push(e.message));
  const ate = async (f, m, ms = 13000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) throw new Error('não aconteceu: ' + m); await new Promise((r) => setTimeout(r, 100)); } };
  const id = (n) => String(27830000000 + n), dorme = (ms) => new Promise((r) => setTimeout(r, ms));
  const ok = (t) => console.log('ok   ' + t);

  const pdv = await ctx.newPage(); olhar(pdv); await pdv.goto(B + '/pdv.php');
  await pdv.evaluate(() => { localStorage['ae-pdv-perfil'] = 'caixa'; });
  notas = [N(1), N(2)];
  const p = await ctx.newPage(); olhar(p); await p.goto(B + '/nfces.php');
  await dorme(6000); assert.equal(pedidos.length, 1); ok('desligado: não consulta nem imprime');
  await p.click('text=Ligar neste computador');
  await p.waitForSelector('text=Última nota: 005002', { timeout: 15000 }); assert.deepEqual(papel, []); ok('ligou: as notas da lista não imprimem');
  assert.equal(await p.evaluate(() => localStorage['ae-pdv-auto-imprimir']), '0'); ok('desliga o Imprimir auto do Frente de Caixa');
  const c = new URLSearchParams(pedidos.at(-1).corpo), a = c.getAll('xajaxargs[]'), h = new Date(), d = (x) => x.toLocaleDateString('pt-BR');
  assert.equal(a[5], d(h)); assert.equal(a[4], d(new Date(h - 864e5))); assert.equal(a[6], '<filtro></filtro>'); assert.equal(pedidos.at(-1).cab['x-teste'], '1'); ok('repete o pedido do Bling, de ontem a hoje');
  notas.push(N(3)); await ate(() => papel.length, 'imprimir a 3'); await dorme(2500); assert.deepEqual(papel, [id(3)]); ok('nota nova imprime uma vez, mesmo se o DANFE se imprimir sozinho');
  await p.evaluate(() => window.xajax_listarNFCes('busca', 'undefined', '3', '', '01/01/2020', '31/01/2020', ''));
  notas.push(N(4), N(5)); await ate(() => papel.length >= 3, 'imprimir 4 e 5'); assert.deepEqual(papel, [3, 4, 5].map(id)); ok('mudar o filtro da tela não atrapalha; duas juntas saem na ordem');
  notas.push(N(6, '5')); await p.waitForSelector('text=foi recusada', { timeout: 9000 }); await pdv.waitForSelector('#ae-vigia-faixa >> text=foi recusada'); assert.equal(papel.length, 3); ok('recusada: avisa aqui e no Frente de Caixa, não imprime');
  assert.equal(await p.locator('text=Testar').count(), 0); assert.equal(await p.locator('button:text-is("Imprimir")').count(), 3); ok('nota recusada não tem botão de imprimir');
  await p.screenshot({ path: __dirname + '/vigia.png' });
  const p2 = await ctx.newPage(); olhar(p2); await p2.goto(B + '/nfces.php'); await p2.waitForSelector('text=Outra aba já está vigiando');
  notas.push(N(7)); await ate(() => papel.length >= 4, 'imprimir a 7'); await dorme(6000); assert.equal(papel.length, 4); ok('duas abas: sai uma via só');
  await p.close(); notas.push(N(8)); await ate(() => papel.length >= 5, 'a segunda aba assumir', 25000); assert.equal(papel[4], id(8)); ok('fechou a primeira aba: a segunda assume sem perder nem repetir');
  await p2.reload(); await p2.waitForSelector('text=Última nota: 005008', { timeout: 15000 }); await dorme(5500); assert.equal(papel.length, 5); ok('recarregar não repete');
  modo = 'login'; await p2.waitForSelector('text=login pode ter vencido', { timeout: 30000 }); modo = 'ok'; notas.push(N(9)); await ate(() => papel.length >= 6, 'voltar', 40000); assert.equal(await p2.locator('text=login pode ter vencido').count(), 0); ok('login caiu: avisa; voltou: imprime a que entrou');
  modo = 'sem-nota'; notas.push(N(10)); await p2.waitForSelector('text=não foi impressa', { timeout: 15000 }); assert.equal(papel.length, 6); modo = 'ok'; await p2.click('button:text-is("Imprimir") >> nth=0'); await ate(() => papel.length === 7, 'reimprimir'); assert.equal(papel[6], id(10)); ok('nota não abriu: avisa e o botão imprime de novo');
  await p2.click('text=Desligar'); await p2.waitForSelector('text=Ligar neste computador'); notas.push(N(11)); await dorme(6500); assert.equal(papel.length, 7); assert.equal(await p2.evaluate(() => localStorage['ae-pdv-auto-imprimir']), '1'); ok('desligar para tudo e devolve o Imprimir auto');
  assert.deepEqual(erros, []); assert(!papel.includes('PAGINA')); await b.close(); console.log('tudo certo');
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
