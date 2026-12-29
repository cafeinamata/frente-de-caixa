// node tela-3/teste.js  (precisa do playwright). Usa só o Bling de mentira.
const assert = require('assert'), path = require('path'), { chromium } = require('playwright');
let n = 0; const ok = (nome, c) => { assert(c, nome); n++; console.log('ok', nome); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 760 } }), erros = [];
  p.on('pageerror', (e) => erros.push(e.message)); p.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  await p.goto('file://' + path.join(__dirname, 'simulacao.html'));
  const forma = (t) => p.locator('.t3-formas button', { hasText: t }), enviar = p.locator('#ae-avancar'), aviso = p.locator('.ae-aviso');
  const venda = () => p.evaluate(() => app.venda), pedidos = () => p.evaluate(() => AE.falso.pedidos.length);
  const abrir = async (x) => { await p.evaluate((x) => abrir(x), x || {}); await forma('Pix').waitFor(); };
  const falhar = (f) => p.evaluate((f) => { AE.falso.falhar = f; }, f);
  await forma('Pix').waitFor();
  const total = await p.evaluate(() => AE.totais(app.venda).total);
  ok('tipos de forma', await p.evaluate(() => ['Dinheiro', 'PIX', 'Cartão de Débito', 'Cartao Credito', 'Boleto', 'Crédito Loja', 'Vale'].map(AE.t3.tipoForma).join()) === 'dinheiro,pix,debito,credito,prazo,prazo,outro');
  ok('nenhuma forma vem marcada', await p.locator('.t3-formas [aria-pressed="true"]').count() === 0);
  await enviar.click(); ok('sem forma não envia', /Escolha a forma/.test(await aviso.innerText()) && await pedidos() === 0);
  await p.screenshot({ path: path.join(__dirname, 'imagem-sem-forma.png') });
  await aviso.getByText('Ver como faz').click(); ok('erro leva ao tutorial', await p.evaluate(() => ajudaAberta) === 'pagamento');
  await forma('Dinheiro').click(); await p.keyboard.press('Enter'); ok('Enter do leitor não envia nem desmarca', await pedidos() === 0 && (await venda()).pagamento.parcelas.length === 1);
  await p.fill('#t3-recebido', '10'); await enviar.click(); ok('recebido menor bloqueia', /menos do que/.test(await aviso.innerText()));
  await p.fill('#t3-recebido', '1x'); await enviar.click(); ok('recebido inválido bloqueia', /não está certo/.test(await aviso.innerText()));
  await p.fill('#t3-recebido', '100'); ok('troco', (await p.innerText('.t3-troco')).replace(/\s/g, '') === 'Troco:' + ((10000 - total) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, ''));
  await p.click('.t3-dividir'); await forma('crédito').click(); await p.locator('#t3-valor-0').pressSequentially('20,00');
  let v = await venda(); ok('segunda parte calcula o que falta', v.pagamento.parcelas[1].valor === total - 2000); ok('cursor continua no campo', await p.evaluate(() => document.activeElement.id) === 't3-valor-0');
  await p.fill('#t3-valor-0', '9999'); await enviar.click(); ok('passar do total bloqueia', /passam do total/.test(await aviso.innerText()) && await pedidos() === 0);
  await p.fill('#t3-valor-0', '20'); await p.selectOption('#t3-vezes-1', '3'); await p.screenshot({ path: path.join(__dirname, 'imagem-dividido.png') });
  await enviar.dblclick(); await aviso.getByText('9001 enviado').waitFor(); ok('clique duplo grava uma vez', await pedidos() === 1);
  v = await p.evaluate(() => AE.falso.pedidos[0]); ok('pagamento gravado certo', v.pagamento.parcelas.map((x) => x.valor).join() === '2000,' + (total - 2000) && v.pagamento.parcelas[1].vezes === 3);
  ok('próxima venda começa limpa', (await venda()).itens.length === 0);
  for (const f of ['lancarInicio', 'lancarItens', 'lancarPagamento', 'salvarPedido']) {
    await falhar(''); await abrir(); await forma('Pix').click(); await falhar(f); const antes = await pedidos(); await enviar.click(); await aviso.getByText('não foi enviado').waitFor();
    ok('falha em ' + f + ' não envia e não limpa', await pedidos() === antes && (await venda()).pagamento.parcelas.length === 1);
    await falhar(''); await enviar.click(); await aviso.getByText('enviado para o caixa').waitFor(); ok('  e a nova tentativa funciona', await pedidos() === antes + 1);
  }
  // salvou, mas o Bling não confirmou
  await p.evaluate(() => { window.gravou = 0; window.original = AE.bling.salvarPedido; AE.ponte({ salvarPedido: async () => { gravou++; throw Object.assign(new Error('x'), { incerto: true }); }, procurarPedido: async () => ({ numero: '5555' }) }); });
  await abrir(); await forma('Pix').click(); await enviar.click(); await aviso.getByText('não confirmou').waitFor(); await enviar.click(); await aviso.getByText('5555 enviado').waitFor(); ok('na dúvida procura antes e não duplica', await p.evaluate(() => gravou) === 1);
  await abrir(); await forma('Pix').click(); await enviar.click(); await aviso.getByText('não confirmou').waitFor(); await forma('Dinheiro').click(); await enviar.click(); await aviso.getByText('5555 já foi salvo').waitFor(); ok('mudou depois da dúvida: avisa antes de gravar outro', await p.evaluate(() => gravou) === 2);
  await p.evaluate(() => AE.ponte({ salvarPedido: async () => ({}) })); await abrir(); await forma('Pix').click(); await enviar.click(); await aviso.getByText('não confirmou').waitFor(); ok('sem número nunca diz enviado', true);
  await p.evaluate(() => { AE.ponte({ salvarPedido: original }); delete AE.bling.procurarPedido; });
  // tempo esgotado (1 "segundo" vira 20 ms) e venda de outra pessoa aberta no Bling
  await p.evaluate(() => { AE.t3.segundo = 20; window.salvou = 0; window.itensOrig = AE.bling.lancarItens; AE.ponte({ lancarItens: () => new Promise((r) => { window.soltar = r; }), salvarPedido: async () => { salvou++; return { numero: '7' }; } }); });
  await abrir(); await forma('Pix').click(); await enviar.click(); await aviso.getByText('os produtos no Bling').waitFor(); ok('passo travado diz qual foi', /demorou demais/.test(await aviso.innerText()));
  await enviar.click(); await aviso.getByText('terminando a tentativa anterior').waitFor(); ok('não escreve por cima do passo travado', await p.evaluate(() => salvou) === 0);
  await p.evaluate(() => { soltar(); AE.ponte({ lancarItens: itensOrig }); AE.t3.segundo = 1000; }); await enviar.click(); await aviso.getByText('7 enviado').waitFor(); ok('depois que o passo acaba, envia uma vez', await p.evaluate(() => salvou) === 1);
  await p.evaluate(() => { AE.t3.segundo = 20; AE.ponte({ salvarPedido: () => { salvou++; return new Promise(() => {}); }, procurarPedido: async () => ({ numero: '' }) }); });
  await abrir(); await forma('Pix').click(); await enviar.click(); await aviso.getByText('não confirmou').waitFor(); ok('salvar sem resposta vira dúvida', await p.evaluate(() => salvou) === 2);
  await p.evaluate(() => { AE.ponte({ prepararVenda: async () => { throw new Error('Já existe uma venda aberta no Bling.'); } }); }); await abrir(); await forma('Pix').click(); await enviar.click(); await aviso.getByText('Já existe uma venda').waitFor(); ok('venda de outra pessoa aberta: para antes de escrever', await p.evaluate(() => salvou) === 2);
  await p.evaluate(() => { delete AE.bling.prepararVenda; delete AE.bling.procurarPedido; AE.t3.segundo = 1000; AE.ponte({ salvarPedido: original }); });
  await p.evaluate(() => abrir()); await forma('Pix').waitFor(); ok('resumo sem texto quebrado', !/object/.test(await p.innerText('.t3')) && /Sub total[\s\S]*Desconto/.test(await p.innerText('.t3')));
  await abrir({ cliente: { tipo: 'consumidor', id: null, nome: 'Consumidor Final', documento: '', telefone: '' } }); await forma('Boleto').click(); await p.fill('#t3-dias-0', '30'); await enviar.click(); ok('boleto para consumidor bloqueia', /precisa ter cadastro/.test(await aviso.innerText()));
  await abrir(); await forma('Boleto').click(); await enviar.click(); ok('boleto pede os dias', /quantos dias/.test(await aviso.innerText())); await p.fill('#t3-dias-0', '30'); await enviar.click(); ok('boleto pede a 3ª compra', /2 compras/.test(await aviso.innerText()));
  await p.check('#t3-prazo'); await enviar.click(); await aviso.getByText('enviado para o caixa').waitFor(); ok('boleto confirmado envia', true);
  await falhar('formasPagamento'); await p.evaluate(() => abrir()); await p.getByText('Falha simulada').waitFor(); await enviar.click(); ok('sem lista de formas não envia', /Escolha a forma/.test(await aviso.innerText()));
  await falhar(''); await p.getByText('Tentar de novo').click(); await forma('Pix').waitFor(); ok('tentar de novo busca a lista', true);
  await forma('Pix').click(); await p.evaluate(() => { AE.falso.formas = AE.falso.formas.filter((f) => f.nome !== 'Pix'); app.voltar(); app.avancar(); }); await forma('Dinheiro').waitFor(); ok('forma apagada no Bling é desmarcada', (await venda()).pagamento.parcelas.length === 0);
  await p.evaluate(() => abrir({ cliente: { tipo: 'cadastrado', ...AE.falso.clientes[1] } })); await forma('Dinheiro').waitFor(); ok('nome com HTML aparece como texto', (await p.innerText('.ae-app')).includes('<b>Teste</b>'));
  await p.setViewportSize({ width: 420, height: 800 }); ok('sem rolagem lateral no estreito', await p.evaluate(() => document.querySelector('.ae-corpo').scrollWidth <= document.querySelector('.ae-corpo').clientWidth));
  ok('sem erro no console', erros.length === 0); await b.close(); console.log(n + ' conferências passaram');
})().catch((e) => { console.error('FALHOU:', e.message.slice(0, 600)); process.exit(1); });
