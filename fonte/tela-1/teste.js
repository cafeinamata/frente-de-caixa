// node teste.js  (precisa do Playwright; PLAYWRIGHT=caminho e CHROME=caminho se não estiverem no padrão)
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'); const assert = require('assert');
(async () => {
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
let ok = 0, ruim = 0;
async function t(nome, f) {
  const c = await b.newContext({ viewport: { width: 1100, height: 820 } }), p = await c.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(String(e))); p.setDefaultTimeout(4000);
  await p.goto('file://' + __dirname + '/simulacao.html');
  const u = { p, k: p.keyboard, av: () => p.click('#ae-avancar'), aviso: () => p.locator('.ae-aviso').textContent(), v: () => p.evaluate(() => app.venda),
    passo: () => p.locator('.ae-passos [aria-current]').textContent(), vend: async () => { await p.fill('#t1-busca-vendedor', 'um'); await p.locator('li[role=option]').first().click(); } };
  try { await f(u); assert.deepEqual(errs, []); ok++; console.log('ok   ', nome); } catch (e) { ruim++; console.log('FALHA', nome, String(e).slice(0, 500)); }
  await c.close();
}
const casos = [
['não avança vazia e leva o cursor ao que falta', async (u) => { await u.av(); assert.match(await u.aviso(), /vendedor/); assert.equal(await u.p.evaluate(() => document.activeElement.id), 't1-busca-vendedor'); await u.vend(); assert.equal(await u.aviso(), ''); await u.av(); assert.match(await u.aviso(), /Consumidor/); assert.equal(await u.p.evaluate(() => document.activeElement.id), 't1-consumidor'); await u.p.click('#t1-identificar'); await u.av(); assert.equal(await u.p.evaluate(() => document.activeElement.id), 't1-busca-cliente'); await u.p.click('#t1-consumidor'); await u.av(); assert.equal(await u.passo(), 'produtos'); }],
['só teclado', async (u) => { await u.k.type('um'); await u.p.waitForSelector('li[role=option]'); await u.k.press('Enter'); await u.k.press('Space'); await u.p.keyboard.press('Tab'); await u.k.press('Tab'); await u.k.press('Tab'); await u.k.press('Space'); assert.equal((await u.v()).tipo, 'orcamento'); await u.p.focus('#ae-avancar'); await u.k.press('Enter'); assert.equal(await u.passo(), 'produtos'); assert.deepEqual(await u.p.locator('.ae-passos li').allTextContents(), ['Início', 'produtos', 'proposta']); }],
['consumidor igual ao da base', async (u) => { await u.p.click('#t1-consumidor'); assert.deepEqual((await u.v()).cliente, { tipo: 'consumidor', id: null, nome: 'Consumidor Final', documento: '', telefone: '' }); }],
['resposta atrasada não troca a lista', async (u) => { await u.p.evaluate(() => { AE.ponte({ buscarVendedores: (x) => new Promise((r) => setTimeout(() => r([{ id: 1, nome: 'R ' + x }]), x === 've' ? 900 : 50)) }); window.n = 0; }); await u.k.type('ve'); await u.p.waitForTimeout(350); await u.k.type('n'); await u.p.waitForSelector('li[role=option]'); await u.p.waitForTimeout(900); assert.deepEqual(await u.p.locator('li[role=option]').allTextContents(), ['R ven']); }],
['falha na busca e tentar de novo', async (u) => { await u.p.evaluate(() => { AE.falso.falhar = 'buscarVendedores'; }); await u.k.type('ve'); await u.p.waitForSelector('.t1-falhou'); await u.p.evaluate(() => { AE.falso.falhar = ''; }); await u.k.press('Enter'); await u.p.waitForSelector('li[role=option]'); }],
['resposta que não é lista vira erro', async (u) => { await u.p.evaluate(() => AE.ponte({ buscarVendedores: () => '<html>' })); await u.k.type('ve'); await u.p.waitForSelector('.t1-falhou'); }],
['digitar sem escolher não vale', async (u) => { await u.k.type('Vendedor Um'); await u.p.click('#t1-consumidor'); await u.av(); assert.match(await u.aviso(), /vendedor/); assert.equal(await u.p.inputValue('#t1-busca-vendedor'), 'Vendedor Um'); }],
['cliente: escolhe, troca, vira consumidor', async (u) => { await u.vend(); await u.p.click('#t1-identificar'); await u.k.type('obra'); await u.p.locator('li[role=option]').first().click(); assert.equal((await u.v()).cliente.nome, 'Obra <b>Teste</b> & Filhos'); assert.equal(await u.p.locator('.t1-marcado b b').count(), 0); await u.p.locator('.t1-cliente button').click(); assert.equal((await u.v()).cliente, null); await u.p.click('#t1-consumidor'); assert.equal((await u.v()).cliente.tipo, 'consumidor'); }],
['voltar, recarregar e venda nova', async (u) => { await u.vend(); await u.p.click('#t1-consumidor'); await u.p.click('#t1-orcamento'); await u.av(); await u.p.getByRole('button', { name: 'Voltar' }).click(); assert.equal(await u.p.locator('.t1-marcado').count(), 1); assert.equal(await u.p.getAttribute('#t1-orcamento', 'aria-pressed'), 'true'); await u.p.reload(); assert.equal((await u.v()).vendedor.nome, 'Vendedor Um'); await u.p.evaluate(() => app.novaVenda()); assert.equal(await u.p.getAttribute('#t1-consumidor', 'aria-pressed'), 'false'); await u.p.locator('.t1-atalhos button').click(); assert.equal((await u.v()).vendedor.id, 1); }],
['trocar o tipo no Início mantém os produtos', async (u) => { await u.p.evaluate(() => { app.venda.itens.push({ idProduto: 1, nome: 'x', preco: 100, qtd: 2 }); app.mudou(); }); await u.p.click('#t1-orcamento'); assert.equal((await u.v()).itens.length, 1); }],
['validar funciona sem a tela desenhada', async (u) => { const r = await u.p.evaluate(() => { AE.telas.inicio.desmontar(); document.body.replaceChildren(); return AE.telas.inicio.validar(AE.novaVenda()); }); assert.equal(r.length, 2); }],
['ajudas citadas existem', async (u) => { const f = await u.p.evaluate(() => { const v = AE.novaVenda(); v.tipo = ''; return AE.telas.inicio.validar(v).map((x) => x.ajuda).filter((i) => !AE.ajudas.some((a) => a.id === i)); }); assert.deepEqual(f, []); assert.ok(await u.p.evaluate(() => AE.ajudas.every((a) => document.querySelector(a.alvo)))); }],
['tela estreita sem rolagem lateral', async (u) => { await u.p.setViewportSize({ width: 380, height: 760 }); assert.equal(await u.p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); }],
];
await Promise.all([0, 1, 2].map(async (n) => { for (let i = n; i < casos.length; i += 3) await t(...casos[i]); }));
await b.close(); console.log(ok + ' ok, ' + ruim + ' falhas'); process.exit(ruim ? 1 : 0);
})();
