// Chromium de verdade, com tela (xvfb-run -a node teste-janela.js direto|janela). Confere a janela de impressão, que o modo sem tela não tem.
const { chromium } = require('playwright'), fs = require('fs'), assert = require('assert'), { execSync } = require('child_process');
const direto = process.argv[2] === 'direto', B = 'https://www.bling.com.br', dorme = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ headless: false, args: direto ? ['--kiosk-printing'] : [] }), ctx = await b.newContext({ viewport: null });
  let notas = [];
  const N = (id) => ({ id: String(27830000000 + id), numero: '00' + (5000 + id), situacao: '6' });
  await ctx.addInitScript(fs.readFileSync(__dirname + '/vigia-nfce.user.js', 'utf8'));
  await ctx.route('**/*', (r) => { const u = new URL(r.request().url());
    if (/server/.test(u.pathname)) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [...notas].reverse() }) });
    return r.fulfill({ contentType: 'text/html', body: /danfe/.test(u.pathname) ? '<div id="container">' + 'DANFE '.repeat(20) + '</div>' : /nfces/.test(u.pathname) ? '<title>Notas</title><script>var x=new XMLHttpRequest();x.open("POST","/services/nfces.server.php");x.send("xajax=listarNFCes&a=01/01/2026&b=02/01/2026")</script>' : '<title>PDV</title>pdv' }); });
  const pdv = await ctx.newPage(); await pdv.goto(B + '/pdv.php');
  await pdv.evaluate(() => { localStorage['ae-vigia-ligado'] = '1'; localStorage['ae-vigia-pulso'] = Date.now(); });
  const p = await ctx.newPage(); await p.goto(B + '/nfces.php'); notas = [N(1)];
  await p.waitForSelector('text=Última nota: 005001', { timeout: 15000 }); notas.push(N(2));
  if (direto) {
    await p.waitForSelector('text=nota 005002 enviada', { timeout: 12000 }); notas.push(N(3), N(4));
    await p.waitForSelector('text=nota 005004 enviada', { timeout: 12000 }); await p.waitForSelector('text=nota 005003 enviada'); assert.equal(await p.locator('text=kiosk').count(), 0); console.log('ok   direto: três notas enviadas sem clique');
  } else {
    await pdv.waitForSelector('text=A nota 005002 está esperando', { timeout: 20000 }); console.log('ok   janela aberta: o Frente de Caixa avisa que falta o clique');
    notas.push(N(3)); await dorme(500); execSync('import -window root ' + __dirname + '/janela.png');
    if (process.argv[3]) {   // fecha a janela pelo teclado
      execSync(process.argv[3]);
      await p.waitForSelector('text=nota 005002 confira no papel', { timeout: 10000 }); console.log('ok   cancelou: não diz que imprimiu');
      await pdv.waitForSelector('text=A nota 005003 está esperando', { timeout: 20000 }); console.log('ok   a nota seguinte não se perdeu');
    }
  }
  process.exit(0);
})().catch((e) => { console.error('ERRO', String(e).slice(0, 500)); process.exit(1); });
