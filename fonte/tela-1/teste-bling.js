// node teste-bling.js  Ponte da tela 1 contra uma página de imitação com jQuery UI de verdade. Não acessa o Bling.
// PLAYWRIGHT, CHROME e JQ (pasta node_modules com jquery e jquery-ui) por variável de ambiente.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'); const assert = require('assert'); const fs = require('fs');
const JQ = process.env.JQ || __dirname + '/node_modules', ler = (p) => fs.readFileSync(p, 'utf8');
const vend = (id, value) => ({ id, idField: id, label: value, value, alq_comissao: 1, limDesc: 5 });
const cont = (id, value, cnpj, mais) => ({ id, idField: id, label: value, value, obs: '', email: null, cnpj, fantasia: null, tipo: 'F', tipoContato: null, ...mais });
const V = [vend(7, 'Ana Exemplo'), vend(8, 'Bia Exemplo')];
const C = [cont('50', 'Obra Exemplo', '000.000.000-00', { vend: 8 }), cont('51', 'Loja Exemplo', ''), cont('99', 'Consumidor Final', '')];
const pagina = `<!doctype html><body><input id="nome_vendedor"><input id="id_vendedor" type="hidden"><input id="contato"><input id="id_contato" type="hidden"><button id="btn_nova_venda">n</button><button id="btn_finalizar_venda">f</button>
<script>${ler(JQ + '/jquery/dist/jquery.min.js')}</script><script>${ler(JQ + '/jquery-ui/dist/jquery-ui.min.js')}</script><script>
let store = { state: { config: { consumidorFinal: { id: 99 }, get certificado() { window.leuCertificado = 1; } }, contactData: { id: '', nome: '' }, paymentInfo: { idVendedor: '', nomeVendedor: '' } } };
window.modo = { atraso: 120 }; window.escolhas = [];
const marcarV = (i) => { if (modo.recusaV) return; $('#id_vendedor').val(i.id); store.state.paymentInfo.idVendedor = i.id; store.state.paymentInfo.nomeVendedor = i.value; };
$('#nome_vendedor').autocomplete({ source: 'services/vendedores.lookup.php', select(e, ui) { e.preventDefault(); escolhas.push('v' + ui.item.id); if (!ui.item.limDesc) throw Error('vendedor incompleto'); marcarV(ui.item); } });
$('#contato').autocomplete({ source: 'services/contatos.lookup.php', select(e, ui) { escolhas.push('c' + ui.item.id); if (!ui.item.idField) throw Error('item incompleto'); setTimeout(() => { if (modo.recusaC) return; store.state.contactData = { id: ui.item.id, nome: ui.item.value }; if (ui.item.vend) marcarV({ id: ui.item.vend, value: 'Bia Exemplo' }); }, modo.atraso); } });
$('button').on('click', () => { window.clicou = 1; });
</script></body>`;
(async () => {
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
let ok = 0, ruim = 0;
async function t(nome, f) {
  const c = await b.newContext(), p = await c.newPage(), errs = [], srv = { modo: '' }; p.on('pageerror', (e) => errs.push(String(e)));
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/pdv.php') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: pagina });
    if (!/lookup/.test(u.pathname)) return r.fulfill({ status: 404, body: '' });
    if (srv.modo === 'mudo') return; // nunca responde
    if (srv.modo === '500') return r.fulfill({ status: 500, body: '' });
    if (srv.modo === 'login') return r.fulfill({ contentType: 'text/html', body: '<html>login</html>' });
    if (srv.modo === 'estranho') return r.fulfill({ json: [{ codigo: 1 }] });
    if (srv.modo === 'recado') return r.fulfill({ json: [{ response: 'x', class: 'y', label: '<b>Nenhum</b> registro' }] });
    const q = u.searchParams.get('term').toLowerCase();
    r.fulfill({ json: (/vendedores/.test(u.pathname) ? V : C).filter((x) => x.label.toLowerCase().includes(q)) });
  });
  const abrir = async () => { await p.goto('http://bling.local/pdv.php'); for (const a of ['../base/nucleo.js', 'bling.js']) await p.addScriptTag({ path: __dirname + '/' + a }); };
  await abrir();
  const chamar = (fn, ...a) => p.evaluate(async ([n, x]) => { try { return { r: await AE.bling[n](...x) }; } catch (e) { return { erro: e.message }; } }, [fn, a]);
  const venda = (vend, cli) => ({ vendedor: vend, cliente: cli }); const est = () => p.evaluate(() => ({ c: store.state.contactData.id, v: store.state.paymentInfo.idVendedor, e: escolhas }));
  try { await f({ p, srv, abrir, chamar, venda, est }); assert.deepEqual(errs, []); assert.equal(await p.evaluate(() => window.clicou || window.leuCertificado), undefined); ok++; console.log('ok   ', nome); } catch (e) { ruim++; console.log('FALHA', nome, String(e).slice(0, 500)); }
  await c.close();
}
const ANA = { id: 7, nome: 'Ana Exemplo' }, OBRA = { tipo: 'cadastrado', id: '50', nome: 'Obra Exemplo', documento: '' }, LOJA = { tipo: 'cadastrado', id: '51', nome: 'Loja Exemplo' }, CONS = { tipo: 'consumidor', id: null, nome: 'Consumidor Final' };
const casos = [
['busca vendedor e cliente', async (u) => { assert.deepEqual((await u.chamar('buscarVendedores', 'an')).r, [ANA]); assert.deepEqual((await u.chamar('buscarClientes', 'exemplo')).r, [{ id: '50', nome: 'Obra Exemplo', documento: '000.000.000-00', telefone: '' }, { id: '51', nome: 'Loja Exemplo', documento: '', telefone: '' }]); assert.deepEqual((await u.chamar('buscarClientes', 'zzz')).r, []); }],
['falha, login expirado e formato estranho viram aviso', async (u) => { for (const m of ['500', 'login']) { u.srv.modo = m; assert.match((await u.chamar('buscarClientes', 'ob')).erro, /não respondeu/); assert.match((await u.chamar('buscarVendedores', 'an')).erro, /não respondeu/); } u.srv.modo = 'estranho'; assert.match((await u.chamar('buscarClientes', 'ob')).erro, /não reconheci/); u.srv.modo = 'recado'; for (const n of ['buscarClientes', 'buscarVendedores']) assert.equal((await u.chamar(n, 'ob')).erro, 'Recado do Bling: Nenhum registro'); }],
['cliente com vendedor próprio não troca o nosso', async (u) => { await u.chamar('buscarClientes', 'ob'); assert.equal((await u.chamar('lancarInicio', u.venda(ANA, OBRA))).erro, undefined); const e = await u.est(); assert.equal(e.c, '50'); assert.equal(e.v, 7); }],
['id do vendedor em texto ou número é o mesmo; vendedor que saiu é avisado', async (u) => { assert.equal((await u.chamar('lancarInicio', u.venda({ id: '7', nome: 'Ana Exemplo' }, CONS))).erro, undefined); assert.match((await u.chamar('lancarInicio', u.venda({ id: 70, nome: 'Saiu Daqui' }, CONS))).erro, /Não achei mais o vendedor/); }],
['repetir não marca de novo', async (u) => { await u.chamar('lancarInicio', u.venda(ANA, LOJA)); const n = (await u.est()).e.length; assert.equal((await u.chamar('lancarInicio', u.venda(ANA, LOJA))).erro, undefined); assert.equal((await u.est()).e.length, n); }],
['página recarregada: acha o cadastro de novo', async (u) => { await u.chamar('buscarClientes', 'ob'); await u.abrir(); assert.equal((await u.chamar('lancarInicio', u.venda(ANA, OBRA))).erro, undefined); assert.equal((await u.est()).c, '50'); }],
['consumidor em venda nova não mexe no cliente', async (u) => { assert.equal((await u.chamar('lancarInicio', u.venda(ANA, CONS))).erro, undefined); assert.deepEqual((await u.est()).e, ['v7']); }],
['cliente trocado por consumidor na segunda tentativa', async (u) => { await u.chamar('lancarInicio', u.venda(ANA, LOJA)); assert.equal((await u.chamar('lancarInicio', u.venda(ANA, CONS))).erro, undefined); assert.equal((await u.est()).c, '99'); }],
['Bling recusa cliente ou vendedor: para com aviso', async (u) => { await u.p.evaluate(() => { modo.recusaC = 1; }); assert.match((await u.chamar('lancarInicio', u.venda(ANA, LOJA))).erro, /não aceitou o cliente/); await u.p.evaluate(() => { modo.recusaC = 0; modo.recusaV = 1; }); assert.match((await u.chamar('lancarInicio', u.venda(ANA, CONS))).erro, /não aceitou o vendedor/); }],
['cliente que sumiu e campo que mudou', async (u) => { assert.match((await u.chamar('lancarInicio', u.venda(ANA, { tipo: 'cadastrado', id: '77', nome: 'Sumido' }))).erro, /Não achei mais/); await u.p.evaluate(() => { document.getElementById('contato').remove(); }); assert.match((await u.chamar('buscarClientes', 'ob')).erro, /Não encontrei o campo de cliente/); assert.equal((await u.chamar('lancarInicio', u.venda(ANA, CONS))).erro, undefined); }],
['desiste antes de 8 s e a nova tentativa dá certo', async (u) => {
  const medir = async (cli) => { const i = Date.now(), r = await u.chamar('lancarInicio', u.venda(ANA, cli)); return [r.erro, Date.now() - i]; };
  u.srv.modo = 'mudo'; let [e, ms] = await medir(LOJA); assert.match(e, /demorou/); assert.ok(ms < 7600, 'busca muda: ' + ms); assert.deepEqual((await u.est()).e, []);
  u.srv.modo = ''; await u.p.evaluate(() => { modo.atraso = 4000; modo.recusaV = 1; }); [e, ms] = await medir(LOJA); assert.match(e, /não aceitou o vendedor/); assert.ok(ms < 7600, 'tudo lento: ' + ms);
  await u.p.evaluate(() => { modo.recusaV = 0; }); [e] = await medir(LOJA); assert.equal(e, undefined); const s = await u.est(); assert.equal(s.c, '51'); assert.equal(s.e.filter((x) => x === 'c51').length, 1);
}],
];
await Promise.all(casos.map((c) => t(...c)));
await b.close(); console.log(ok + ' ok, ' + ruim + ' falhas'); process.exit(ruim ? 1 : 0);
})();
