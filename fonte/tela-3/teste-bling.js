// A ponte de verdade contra uma página que imita o que se conhece do Frente de Caixa. NÃO prova que o Bling real é assim.
const assert = require('assert'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
let n = 0; const ok = (nome, c) => { assert(c, nome); n++; console.log('ok', nome); };
(async () => {
  const b = await chromium.launch();
  const nova = async (cfg) => {
    const p = await b.newPage(); await p.route('**/*', (r) => /cai$/.test(r.request().url()) ? r.abort() : r.fulfill({ contentType: 'text/html; charset=utf-8', body: `<h1 id=tit>Venda</h1><div id=lateral>Pedido 4772</div><button id=btn_nova_venda></button><div><label>Total da venda</label><input id=total_venda value="28,50"></div><select id=filtro><option value=3>Dinheiro</option></select>
      <div id=pag_grparcelas><select id=forma><option value=0>Selecione</option><option value=2>Cartão de débito</option><option value=3>Dinheiro</option></select></div><script>const cfg=${JSON.stringify(cfg)};var salvos=0;const store={state:{items:cfg.itens||[],pendingOrders:[{id:1,numeroPedido:4772}]}};
      if(cfg.titulo)tit.textContent=cfg.titulo;btn_nova_venda.onclick=()=>{tit.textContent='Venda';store.state.items=[]};
      var frenteCaixa={getGlobalVar:()=>false,loadOpenOrders(){if(cfg.outro)store.state.pendingOrders.push({id:9,numeroPedido:4999})},saveOrder(){salvos++;if(!cfg.semRede)fetch(cfg.rede||'/salvar').catch(()=>{});if(cfg.recusa)return Promise.reject();if(!cfg.semNumero){tit.textContent='Venda - Pedido 4800';store.state.pendingOrders.push({id:2,numeroPedido:4800})}return cfg.semPromessa?undefined:Promise.resolve()}}</script>` }));
    await p.goto('https://exemplo.test/pdv.php'); for (const f of ['../base/nucleo.js', 'bling.js']) await p.addScriptTag({ content: fs.readFileSync(path.join(__dirname, f), 'utf8') });
    p.chama = (f, v) => p.evaluate(([f, v]) => AE.bling[f](v).then((r) => ({ r }), (e) => ({ erro: e.message, incerto: !!e.incerto })), [f, v]); return p;
  };
  const venda = (x) => ({ id: 'v1', itens: [{ preco: 950, qtd: 3 }], desconto: { tipo: 'valor', valor: 0 }, pagamento: { parcelas: [{ forma: { id: '3', nome: 'Dinheiro' }, valor: 2850, dias: 0, vezes: 1, ...x }] } });
  // o caminho real: prepara, marca a forma e salva
  const salvar = async (p) => { await p.chama('prepararVenda', venda()); await p.chama('lancarPagamento', venda()); return p.chama('salvarPedido', venda()); };
  let p = await nova({});
  ok('lista de formas sem "Selecione"', (await p.chama('formasPagamento')).r.map((f) => f.nome).join() === 'Cartão de débito,Dinheiro');
  ok('venda vazia passa', !(await p.chama('prepararVenda', venda())).erro); ok('forma aplicada e conferida', !(await p.chama('lancarPagamento', venda())).erro && await p.inputValue('#forma') === '3');
  ok('parcelado recusa com clareza', /parcelado/.test((await p.chama('lancarPagamento', venda({ vezes: 3 }))).erro));
  await p.fill('#total_venda', '30,00'); ok('total diferente bloqueia', /total no Bling/.test((await p.chama('lancarPagamento', venda())).erro));
  await p.fill('#total_venda', '28,50'); ok('número é o da nossa venda', (await salvar(p)).r.numero === '4800');
  p = await nova({ semPromessa: true }); ok('sem promessa confirma pela lista', (await salvar(p)).r.numero === '4800');
  p = await nova({ recusa: true }); let r = await salvar(p); ok('recusa é certeza de não salvou', /recusou/.test(r.erro) && !r.incerto);
  p = await nova({ semNumero: true, outro: true }); r = await salvar(p); ok('pedido de outro balcão não confirma o nosso', r.incerto);
  p = await nova({ itens: [{}], titulo: 'Venda - Pedido 4772' }); ok('venda alheia aberta bloqueia', /4772/.test((await p.chama('prepararVenda', venda())).erro) && await p.evaluate(() => salvos) === 0);
  p = await nova({ semRede: true }); r = await salvar(p); ok('nada saiu para a internet: não diz que salvou', r.incerto && /não mandou/.test(r.erro));
  p = await nova({}); await p.chama('prepararVenda', venda()); await p.chama('lancarPagamento', venda()); await p.evaluate(() => { document.getElementById('forma').value = '2'; });
  ok('forma trocada depois da conferência não salva', /forma de pagamento mudou/.test((await p.chama('salvarPedido', venda())).erro) && await p.evaluate(() => salvos) === 0);
  p = await nova({}); await p.evaluate(() => AE.envios.anotar('v1', { estado: 'salvando', numero: '4772', antes: [] }));
  ok('venda interrompida que já está na lista não vira outro pedido', /pedido 4772/.test((await p.chama('prepararVenda', venda())).erro) && /pedido 4772/.test((await p.chama('prepararVenda', venda())).erro));
  await p.evaluate(() => { AE.envios.anotar('v1', { numero: '4600' }); });
  const some = async () => (await p.chama('prepararVenda', venda())).erro || '';
  ok('se o pedido saiu da lista, pergunta sempre, até liberar pelo botão próprio', /não aparece na lista/.test(await some()) && /não aparece na lista/.test(await some()));
  await p.evaluate(() => AE.envios.anotar('v1', { liberado: true })); ok('liberado, começa outro', !(await some()));
  p = await nova({}); await p.chama('prepararVenda', venda()); await p.chama('encerrarEnvio', venda()); await p.evaluate(() => { tit.textContent = 'Venda - Pedido 4772'; store.state.items = [{}]; });
  const adota = async () => { const r = await p.chama('prepararVenda', venda()); await p.chama('encerrarEnvio', venda()); return !r.erro; };
  ok('pedido de outro aberto depois da falha nunca vira nosso', !(await adota()) && !(await adota()) && await p.evaluate(() => AE.envios.ler('v1').numero) === '');
  p = await nova({}); await p.chama('prepararVenda', venda()); await p.evaluate(() => { store.state.items = [{}]; }); await p.chama('encerrarEnvio', venda()); await p.evaluate(() => { tit.textContent = 'Venda - Pedido 4801'; });
  ok('número que chega depois da falha: avisa que pode ser o nosso e não continua', /pode ser o envio desta venda/.test((await p.chama('prepararVenda', venda())).erro));
  p = await nova({ rede: '/cai' }); r = await salvar(p); ok('requisição que não chegou não conta como prova', r.incerto);
  p = await nova({}); await p.evaluate(() => { document.getElementById('pag_grparcelas').remove(); document.getElementById('filtro').remove(); window.formasPagamento = [, { id: '3', descricao: 'Dinheiro', oculta: '0' }, { id: '9', descricao: 'Antiga', oculta: '1' }]; });
  ok('sem linha na tela, usa a lista global do Bling', JSON.stringify((await p.chama('formasPagamento')).r) === '[{"id":"3","nome":"Dinheiro"}]');
  await b.close(); console.log(n + ' conferências passaram');
})().catch((e) => { console.error('FALHOU:', e.message.slice(0, 600)); process.exit(1); });
