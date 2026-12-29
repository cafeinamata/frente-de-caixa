// Página de mentira (inventada: não é a tela real do Bling) para conferir o guia e que nenhum dado vaza.
const { chromium } = require('playwright'), fs = require('fs'), assert = require('assert');
(async () => {
  const b = await chromium.launch(), p0 = await b.newContext({ viewport: { width: 1366, height: 599 }, acceptDownloads: true });
  const script = fs.readFileSync(__dirname + '/captura-0.1.0.user.js', 'utf8');
  await p0.addInitScript(script);
  const html = `<title>Notas fiscais de consumidor</title><h1>NFC-e</h1><table><thead><tr><th>Número</th><th>Cliente</th></tr></thead><tbody id="lista"></tbody></table><script>
   function listarNotas(){var x=new XMLHttpRequest();x.open('POST','/services/notas.server.php');x.onload=function(){var d=JSON.parse(x.responseText);lista.innerHTML=d.notas.map(function(n){return '<tr id="'+n.id+'" data-nome="'+n.nome+'"><td>'+n.numero+'</td><td title="'+n.nome+'">'+n.nome+'</td><td>28/12/2026</td><td>Autorizada</td><td><a href="#" onclick="imprimirDanfe('+n.id+',\\''+n.nome+'\\');return false">Imprimir</a></td></tr>'}).join('')};x.send('xajax=listarNfce&cliente=Fulana Secreta&cpf=12345678900')}
   function imprimirDanfe(id,nome){window.open('/danfe.nfce.php?id='+id+'&acao=imprimir','danfe')} listarNotas();</script>`;
  await p0.route('**/*', (r) => { const u = r.request().url(); if (/server/.test(u)) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ notas: [{ id: 27829954, numero: '005273', nome: 'Fulana Secreta', situacao: 5 }, { id: 27829955, numero: '005274', nome: 'Beltrano Oculto', situacao: 5 }] }) }); return r.fulfill({ contentType: 'text/html', body: /danfe/.test(u) ? '<body>Fulana Secreta<script>window.print()</script></body>' : html }); });
  const p = await p0.newPage(), erros = []; p.on('pageerror', (e) => erros.push(e.message));
  await p.goto('https://www.bling.com.br/nfce.php');
  await p.click('#ae-vigia button'); await p.waitForSelector('#ae-vigia >> text=✅ A lista');
  assert.equal(await p.locator('[data-b]').count(), 0);
  await p.click('#lista a >> nth=0'); await p.waitForSelector('text=Baixar arquivo');
  await p.waitForTimeout(500); await p.bringToFront(); await p.screenshot({ path: __dirname + '/captura.png' });
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-b]')]);
  const t = fs.readFileSync(await d.path(), 'utf8'), j = JSON.parse(t);
  assert(!/Fulana|Secreta|Beltrano|Oculto|2782995|00527|12345678/i.test(t), 'vazou dado');
  for (const x of ['imprimirDanfe', 'listarNfce', '/danfe.nfce.php', 'window.open', 'Autorizada', 'notas.server.php']) assert(t.includes(x), 'faltou ' + x);
  assert(j.completo && j.listas[0].linhas.length === 2 && JSON.stringify(j.outrasJanelas).includes('window.print'), 'estrutura');
  // segundo caso: "Imprimir" é um link comum que abre outra aba (sem ligação com a lista)
  await p.goto('https://www.bling.com.br/nfce.php'); await p.click('#ae-vigia button'); await p.waitForSelector('#ae-vigia >> text=✅ A lista');
  await p.evaluate(() => { const a = document.querySelector('#lista a'); a.removeAttribute('onclick'); a.target = '_blank'; a.href = '/danfe.nfce.php?id=27829954'; });
  const [nova] = await Promise.all([p0.waitForEvent('page'), p.click('#lista a >> nth=0')]);
  await nova.waitForLoadState(); await nova.waitForTimeout(800); assert.equal(await nova.locator('#ae-vigia').count(), 0, 'painel na janela da nota');
  await p.waitForSelector('text=Baixar arquivo', { timeout: 9000 });
  assert.deepEqual(erros, []); console.log('captura ok,', t.length, 'bytes,', d.suggestedFilename());
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
