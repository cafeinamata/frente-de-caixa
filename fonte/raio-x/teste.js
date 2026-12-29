// Precisa de playwright e jquery (npm i jquery).
// Página de mentira com dados "secretos" em todo lugar: nenhum pode sair no arquivo.
const assert = require('assert'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(), p = await b.newPage(), pedidos = [];
  await p.route('**/*', (r) => { pedidos.push(r.request().url()); return r.fulfill({ contentType: 'text/html; charset=utf-8', body: `<body><h1>SEGREDO</h1><section id=painel><h2>Venda - Pedido 987654</h2><p>SEGREDO</p></section><aside class='col lista'><div>Pedido 987654</div><i>SEGREDO</i></aside><input type=hidden name=senhaCertificado value=SEGREDO><input id=busca_produto value=SEGREDO><input type=password id=senha value=SEGREDO><label>Cliente <b>SEGREDO</b><input id=cliente value=SEGREDO></label>
    <button id=pedido_123456>Pedido SEGREDO</button><a id=x title=SEGREDO>SEGREDO</a><table><td>SEGREDO</td></table><select id=vend><option>SEGREDO</option></select><select name=forma><option value=9>Dinheiro</option><option value=8>Pix</option></select>
    <script>var senhaGlobal='SEGREDO';const store={state:{items:[{descricao:'SEGREDO',valor:10}],pendingOrders:[{id:1,cliente:{nome:'SEGREDO'}}]}};store.state.eu=store.state;function montarHtmlParcela(n){const senha='SEGREDO';enviar({forma:n,valor:'SEGREDO'});return '<select id="forma'+n+'" name="idForma" title="SEGREDO">SEGREDO</select>'+$('#pag_x').val()}
    var formasPagamento={'123456':{descricao:'SEGREDO',taxa:'2,50'}};var jQuery=(e)=>({data:()=>e&&e.id==='busca_produto'?{source(q,ok){setTimeout(()=>ok([{id:123456,value:'SEGREDO',preco:'1.234,50',cpf:'123456',extra:{unidade:'UN'}}]),20)}}:null});jQuery._data=(e)=>e===document?{click:Object.assign([{selector:'.forma select',handler(){return 'SEGREDO'}},{}],{delegateCount:1})}:null;var clicou=0;document.addEventListener('submit',()=>clicou++);var frenteCaixa={saveOrder(a,b='SEGREDO'){const s='SEGREDO';return fetch('services/pedido.save.php?t=SEGREDO')},token:'SEGREDO'}</script>` }); });
  await p.goto('https://www.bling.com.br/pdv.php'); const antes = pedidos.length;
  await p.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'raio-x.user.js'), 'utf8') });
  await p.clock.install(); await p.click('#ae-raio-x'); assert(await p.isHidden('#ae-guia button:has-text("incompleto")'), 'incompleto só depois de um minuto'); await p.clock.runFor(62000); assert(await p.isDisabled('#ae-guia button:text-is("Baixar raio-X")'), 'venda incompleta não pode baixar pelo botão principal');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#ae-guia button:has-text("incompleto")')]);
  const t = fs.readFileSync(await d.path(), 'utf8'), j = JSON.parse(t);
  assert(!t.includes('SEGREDO'), 'vazou valor: ' + t.slice(Math.max(0, t.indexOf('SEGREDO') - 200), t.indexOf('SEGREDO') + 20)); assert(!/123456|987654/.test(t), 'vazou número');
  assert(j.posicoes.painelVenda.some((x) => x.seletor === 'section#painel' && x.largura > 0) && j.posicoes.colunaPedidos.some((x) => x.seletor === 'aside.col.lista'), 'posições');
  assert.deepStrictEqual(j.buscas, { busca_produto: { resultados: 1, formato: [{ id: 'number', value: 'string', preco: 'texto 9.999,99', cpf: 'string', extra: { unidade: 'string' } }], semResultado: false } });
  const m = j.porDentro.montarHtmlParcela; assert(m.campos.join() === 'id forma,name idForma' && m.seletores.join() === '#pag_x' && m.chaves.join() === 'forma,valor', JSON.stringify(m)); assert(!j.completo && /incompleto/.test(d.suggestedFilename()) && j.faltou.length === 3, 'diz o que faltou');
  assert.deepStrictEqual(j.formasPagamento, { '#': { descricao: 'string', taxa: 'string' } });
  assert.deepStrictEqual(j.estado.items, [{ descricao: 'string', valor: 'number' }]);
  assert(j.campos.some((c) => c.name === 'forma' && c.formasDePagamento.join() === 'Dinheiro,Pix')); assert.deepStrictEqual(j.delegados, [{ onde: 'document', eventos: ['click .forma select'] }]); const s = j.frenteCaixa.find((f) => f.nome === 'saveOrder');
  assert(s.parametros.join() === 'a,b' && s.chama.join() === 'services/pedido.save.php'); assert(pedidos.length === antes, 'o raio-X chamou a internet');
  const k0 = (c) => c.x >= 0 && c.y >= 0 && c.x + c.width <= 1366 && c.y + c.height <= 599;
  // com a tela no ponto certo, o botão principal libera e o arquivo sai completo
  for (const [url, corpo, certo] of [['pdv.php', `<div id=aba_produto><input id=busca_produto><input id=valor_unitario value='12,50'></div><input id=total_venda><input id=nroDias1><input id=nroDias2><script>const store={state:{items:[{},{}]}};var formasPagamento=[,{id:'1',situacao:'1',oculta:'0',descricao:'SEGREDO'}]</script>`, 1], ['orcamentos.php', `<button id=botaoSalvar></button><input name=produto value=a><input name=produto value=b><input name=produtoId><input id=nroDias>`, 1], ['orcamentos.php', `<div hidden><button id=botaoSalvar></button><input name=produto value=a><input name=produto value=b><input id=nroDias></div>`, 0]]) {
    const q = await b.newPage({ viewport: { width: 1366, height: 599 } }); await q.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<body>' + corpo }));
    await q.goto('https://www.bling.com.br/' + url); await q.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'raio-x.user.js'), 'utf8') }); await q.click('#ae-raio-x');
    const bt = q.locator('#ae-guia button:text-is("Baixar raio-X")'); assert(await bt.isEnabled() === !!certo, url + ' liberou errado'); if (!certo) continue;
    assert(k0(await q.locator('#ae-guia').boundingBox()), 'painel fora da janela'); await q.screenshot({ path: '/tmp/guia.png' });
    const [x] = await Promise.all([q.waitForEvent('download'), bt.click()]), k = JSON.parse(fs.readFileSync(await x.path(), 'utf8'));
    assert(k.completo && !JSON.stringify(k).includes('SEGREDO')); if (url === 'pdv.php') assert(k.formasPagamento[0].descricao === 'string' && k.codigosDasFormas.situacao.join() === '1');
  }
  // aviso da busca de produto entra; o texto de um cadastro (com id) nunca
  const z = await b.newPage(); await z.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: `<body><input id=busca_produto><input id=contato><script>const store={state:{items:[{},{}]}};var jQuery=(e)=>({data:()=>({source(q,ok){ok(e.id==='contato'?[{response:'x',class:'y',label:'SEGREDO'}]:[{response:'x',class:'y',label:'Digite mais letras'}])}})})</script><input id=total_venda><input id=nroDias1><input id=nroDias2>` }));
  await z.goto('https://www.bling.com.br/pdv.php'); await z.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'raio-x.user.js'), 'utf8') }); await z.click('#ae-raio-x');
  const [zd] = await Promise.all([z.waitForEvent('download'), z.click('#ae-guia button:text-is("Baixar raio-X")')]), zt = fs.readFileSync(await zd.path(), 'utf8');
  assert(!zt.includes('SEGREDO') && JSON.parse(zt).buscas.busca_produto.aviso === 'Digite mais letras', 'aviso da busca');
  // busca de verdade: só formato e nomes de parâmetro; e o painel sai de cima do campo do passo
  const w = await b.newPage({ viewport: { width: 1366, height: 599 } });
  await w.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<body><div id=aba_produto style="position:absolute;left:40px;top:430px"><input id=busca_produto><input id=valor_unitario></div><script>const store={state:{items:[]}}</script>' }));
  await w.goto('https://www.bling.com.br/pdv.php'); await w.addScriptTag({ path: require.resolve('jquery') }); await w.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'raio-x.user.js'), 'utf8') }); await w.click('#ae-raio-x');
  assert(await w.evaluate(() => { const a = document.getElementById('ae-guia').getBoundingClientRect(), c = document.getElementById('busca_produto').getBoundingClientRect(); return !(a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom); }), 'painel cobre o campo');
  await w.evaluate(async () => { const e = $('#busca_produto'), it = { id: 1, value: 'SEGREDO', preco: '7,90' }; await $.ajax({ url: 'services/produtos.lookup.php?term=SEGREDO', data: { idLista: 'SEGREDO' } }).catch(() => 0); e.trigger('autocompleteresponse', { content: [it] }); $('#valor_unitario').val('7,90'); e.val('SEGREDO').trigger('autocompleteselect', { item: it }); });
  await w.waitForTimeout(1100); 
  const [y] = await Promise.all([w.waitForEvent('download'), w.evaluate(() => [...document.querySelectorAll('#ae-guia button')].find((x) => /incompleto/.test(x.textContent)).click())]), o = fs.readFileSync(await y.path(), 'utf8'), u = JSON.parse(o).ouvidas;
  assert(!o.includes('SEGREDO')); assert.deepStrictEqual(u, { buscas: { busca_produto: { resposta: [{ id: 'number', value: 'string', preco: 'texto 9,99' }], escolhido: { id: 'number', value: 'string', preco: 'texto 9,99' } } }, parametros: { '/services/produtos.lookup.php': ['term', 'idLista'] }, produtoEscolhido: { busca_produto: 'preenchido', valor_unitario: 'texto 9,99' } });
  await b.close(); console.log('raio-X: nenhum valor vaza, estrutura certa, nenhuma chamada à internet');
})().catch((e) => { console.error('FALHOU:', e.message.slice(0, 600)); process.exit(1); });
