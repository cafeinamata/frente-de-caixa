// Testes da camada visual. Uso: node teste/teste.js (precisa do playwright)
const { chromium } = require('playwright'); const path = require('path');
const SIM = 'file://' + path.resolve(__dirname, '../simulacao.html');
let ok = 0, mal = 0; const t = (n, c, x) => { c ? ok++ : mal++; console.log((c ? 'ok    ' : 'FALHA ') + n + (c ? '' : ' -> ' + JSON.stringify(x))); };
(async () => {
  const b = await chromium.launch();
  async function caso(nome, f, opcoes = {}) {
    const c = await b.newContext({ viewport: { width: 1240, height: 720 }, ...opcoes }), p = await c.newPage(); p.setDefaultTimeout(5000); p.erros = [];
    p.on('pageerror', (e) => p.erros.push(e.message)); p.on('console', (m) => { if (m.type() === 'warning' && /Visual/.test(m.text())) p.erros.push(m.text()); });
    try { if (opcoes.antes) await p.addInitScript(opcoes.antes); await p.goto(SIM); await f(p); if (!opcoes.antes) t(nome + ': sem erro', !p.erros.length, p.erros); } catch (e) { t(nome, false, String(e).slice(0, 300)); }
    await c.close();
  }
  const inicio = async (p) => { await p.fill('#t1-busca-vendedor', 'ana'); await p.locator('li[role=option]').first().click(); await p.click('#t1-consumidor'); };
  const produto = async (p, x) => { await p.fill('#t2-busca', x); await p.press('#t2-busca', 'Enter'); await p.waitForFunction(() => !document.querySelector('#t2-busca').value); };
  const venda = async (p) => { await inicio(p); await p.click('#ae-avancar'); await produto(p, 'DIS-10A'); await p.click('#ae-avancar'); await p.locator('.t3-formas button', { hasText: 'Pix' }).click(); await p.click('#ae-avancar'); await p.waitForFunction(() => AE.falso.pedidos.length === 1 && AE.atual === 'inicio'); };
  const dado = (p, n) => p.evaluate((x) => document.querySelector('.ae-app').dataset[x] || '', n);
  await Promise.all([
    caso('venda', async (p) => {
      t('apagada no começo', !(await dado(p, 'luz')) && !(await dado(p, 'pronta')));
      await inicio(p); t('acende com vendedor e cliente', await dado(p, 'luz') === '1' && await dado(p, 'pronta') === 'etapa'); t('saudação', (await p.locator('.am-oi').textContent()) === 'Boa venda, Ana!');
      await p.click('#ae-avancar'); await produto(p, 'DIS-10A'); await produto(p, 'FITA-19');
      t('total certo no mostrador', (await p.locator('.ae-resumo strong').textContent()).replace(/\s/g, ' ') === 'R$ 19,50', await p.locator('.ae-resumo strong').textContent());
      await p.fill('#t2-busca', 'xy'); await p.waitForTimeout(50); t('texto solto na busca apaga o botão', !(await dado(p, 'pronta'))); await p.fill('#t2-busca', '');
      await p.click('#ae-avancar'); await p.locator('.t3-formas button', { hasText: 'Pix' }).click(); t('tudo aceso', await dado(p, 'pronta') === 'tudo');
      await p.click('#ae-avancar'); await p.waitForSelector('.am-festa'); t('mostra o pedido', (await p.locator('.am-festa').textContent()).includes('Pedido 9001Enviado para o caixa.'));
      t('campo livre durante a comemoração', await p.evaluate(() => document.activeElement.id) === 't1-busca-vendedor');
      await p.locator('.t1-atalhos button').first().click(); t('próxima venda tira a comemoração', await p.locator('.am-festa').count() === 0);
    }),
    caso('digitar não repete animação', async (p) => {
      await inicio(p); await p.click('#ae-avancar'); await produto(p, 'DIS-10A'); await p.waitForTimeout(1700);
      await p.evaluate(() => { window.n = []; document.addEventListener('animationstart', (e) => n.push(e.animationName), true); });
      await p.click('#t2-desc'); await p.keyboard.type('abc', { delay: 60 }); await p.waitForTimeout(200);
      const n = await p.evaluate(() => window.n); t('digitar texto inválido não anima', n.length <= 1, n);
    }),
    caso('sem animação', async (p) => { await venda(p); t('nada se move com movimento reduzido', await p.evaluate(() => document.getAnimations().length) === 0); t('comemoração aparece parada', await p.locator('.am-festa strong').isVisible()); }, { reducedMotion: 'reduce' }),
    caso('enfeite quebrado', async (p) => { await venda(p); t('venda sai mesmo com o visual falhando', true); }, { antes: () => { const M = window.MutationObserver; window.MutationObserver = class extends M { constructor(f) { if (f.name === 'rodar') throw new Error('quebrado'); super(f); } }; } }),
    caso('larguras', async (p) => {
      for (const w of [1240, 1000, 860, 390]) { await p.setViewportSize({ width: w, height: 640 }); await p.evaluate(() => app.novaVenda()); await inicio(p); await p.click('#ae-avancar'); await produto(p, 'REF-100'); await p.click('#ae-avancar'); await p.waitForTimeout(250);
        const r = await p.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), a = [...document.querySelectorAll('.ae-pe button')].map((e) => e.getBoundingClientRect()), s = q('.ae-resumo strong'); return { lado: document.documentElement.scrollWidth <= innerWidth, bate: a.some((x) => x.right > s.left && x.top < s.bottom && x.bottom > s.top) }; });
        t(w + ': sem rolagem lateral e total sem cobrir botão', r.lado && !r.bate, r); }
    }),
    caso('demonstração', async (p) => { p.setDefaultTimeout(40000); await p.click('#sim-demo'); await p.waitForFunction(() => AE.falso.pedidos.length === 1); t('demonstração chega ao fim', await p.evaluate(() => AE.falso.pedidos[0].itens.length) === 3); }),
    caso('PC lento', async (p) => {
      const c = await p.context().newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 6 });
      await inicio(p); await p.click('#ae-avancar'); await produto(p, 'DIS-10A');
      const ms = await p.evaluate(() => { const i = performance.now(); for (let k = 0; k < 20; k++) { app.venda.itens[0].qtd = k + 2; app.mudou(); } return (performance.now() - i) / 20; });
      t('redesenho em PC 6x mais lento abaixo de 16 ms (' + ms.toFixed(1) + ')', ms < 16, ms);
    }),
  ]);
  console.log(ok + ' ok, ' + mal + ' falhas'); await b.close(); process.exit(mal ? 1 : 0);
})();
