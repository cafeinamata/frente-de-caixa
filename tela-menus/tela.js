// Tela com menus no alto, ligada de verdade ao Bling. Roda dentro de pdv.php, ao lado do script 3.0.3, e não mexe nele.
// Lê produtos, clientes, vendedores e propostas e notas. Só grava depois do clique em Gravar.
(function () {
  'use strict';
  const VERSAO = '1.0.0-beta.9', LIMITE = 15000;

  // ================= Bling =================
  const LOGIN = 'O Bling pediu login de novo. Recarregue a página.';
  // eslint-disable-next-line no-undef
  const loja = () => (typeof store !== 'undefined' ? store : window.store);
  const cfg = () => loja().getConfigs();
  // o Bling manda alguns nomes com &amp; e parecidos
  const texto = (s) => { const t = String(s == null ? '' : s).trim(); return /&[#\w]+;/.test(t) ? new DOMParser().parseFromString(t.replace(/</g, '&lt;'), 'text/html').documentElement.textContent : t; };
  // número como o Bling manda: 61.2, "61.20", "1.234,56"; NaN se não der para ler
  const lerNum = (s) => { if (typeof s === 'number') return s; let t = String(s ?? '').replace(/[R$\s%]/g, ''); if (!t) return NaN; if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); return /^-?\d*\.?\d+$/.test(t) ? Number(t) : NaN; };
  // número como a pessoa digita: ponto com 3 casas é milhar ("1.500"), senão é decimal ("1.5")
  const num = (s) => { const t = String(s ?? '').trim(); return !t.includes(',') && /^\d{1,3}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, '')) : lerNum(t); };
  const cent = (v) => Math.round(Number((v * 100).toPrecision(12)));
  const prazo = (p, ms = LIMITE) => { let t; return Promise.race([p, new Promise((_, erro) => { t = setTimeout(() => erro(new Error('O Bling não respondeu.')), ms); })]).finally(() => clearTimeout(t)); };

  async function procurar(servico, termo, extra) {
    let x; try { x = await prazo(fetch('/services/' + servico + '.lookup.php?' + new URLSearchParams({ ...extra, term: termo }), { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })); } catch (e) { throw new Error('O Bling não respondeu.'); }
    if (!x.ok) throw new Error('O Bling não respondeu.');
    let l; try { l = JSON.parse(await x.text()); } catch (e) { throw new Error(LOGIN); }
    if (!Array.isArray(l)) throw new Error(LOGIN);
    return l.filter((i) => i && Number(i.id) > 0);
  }
  const RAIZ = (/^\/[ab]\//.test(location.pathname) ? location.pathname.slice(0, 2) : '') + '/Api/v3';
  // nada: true quando o Bling recusou e com certeza nada foi gravado
  const chamar = (method, caminho, body, headers) => prazo(new Promise((ok, erro) => {
    // eslint-disable-next-line no-undef
    if (typeof FetchAPI !== 'function') { erro(Object.assign(new Error('O Bling mudou e não deixou usar por aqui. Use a tela normal do Bling.'), { nada: true })); return; }
    // eslint-disable-next-line no-undef
    FetchAPI({ url: RAIZ + caminho, settings: { method, ...(body && { body }), ...(headers && { headers }) } }).then((x) => ok(x.body), (x) => {
      const c = (x && x.body && (x.body.error || x.body)) || {}, f = c.fields, l = f ? (Array.isArray(f) ? f : Object.values(f)).map((i) => texto(i && (i.msg || i.message || i))).filter(Boolean) : [], st = Number(x && x.status) || 0;
      erro(Object.assign(new Error(st === 401 ? LOGIN : l[0] || texto(c.description || c.message) || 'O Bling não respondeu.'), { nada: st >= 400 && st < 500 }));
    });
  }), 40000);

  // o Bling não responde duas consultas destas ao mesmo tempo: uma espera a outra
  let fila = Promise.resolve();
  const vez = (f) => { const p = fila.then(f, f); fila = p.catch(() => {}); return p; };
  const POR_PAGINA = 100;
  const listarProdutos = (t, pagina) => vez(() => prazo(new Promise((ok, erro) => {
    const s = loja();
    window.xajax_obterProdutosBuscaAvancada(t, pagina, s.state.paymentInfo.idDeposito, s.state.orderData.id, false, s.getConfigs().idLojaControleCaixa, (l) => {
      if (!Array.isArray(l)) { erro(new Error('O Bling respondeu de um jeito inesperado.')); return; }
      ok({ mais: l.length >= POR_PAGINA, l: l.map((p) => { const e = Number(p.estoque) + (Number(p.estoqueMultiempresa) || 0); return { id: String(p.id), c: texto(p.codigo), n: texto(p.nome), un: texto(p.unidade), marca: texto(p.marca), p: cent(Number(p.preco) || 0), e: p.estoque == null || !Number.isFinite(e) ? null : e }; }) });
    });
  })));
  // preço da loja e estoque na hora de colocar no orçamento
  const detalhes = (id) => vez(() => prazo(new Promise((ok, erro) => {
    const s = loja(), e = s.state, p = { id, idLoja: cfg().idLojaControleCaixa, idVenda: e.orderData.id, idDeposito: e.paymentInfo.idDeposito || 0 };
    if (e.priceList && e.priceList.enabled) p.idListaPreco = e.priceList.list.id;
    window.xajax_obterProdutoFrenteCaixa(p, (d) => {
      if (!d || !d.nome || !Number.isFinite(Number(d.preco))) { erro(new Error('O Bling não mostrou o preço.')); return; }
      const q = Number(d.estoque) + (Number(d.estoqueMultiempresa) || 0);
      ok({ id: String(id), c: texto(d.codigo), n: texto(d.nome), un: texto(d.unidade), p: cent(Number(d.preco)), e: d.estoque == null || !Number.isFinite(q) ? null : q });
    });
  })));
  const lerProduto = async (id) => (await chamar('GET', '/produtos/' + encodeURIComponent(id))).data || {};
  async function lerCliente(id) {
    // eslint-disable-next-line no-undef
    const x = await prazo(frenteCaixa.getDadosContato(id)), d = x && ((x.body && x.body.data) || x.data);
    if (!d || String(d.id) !== String(id)) throw new Error('O Bling não abriu o cadastro do cliente.');
    return d;
  }
  const digitos = (t) => String(t || '').replace(/\D/g, '');
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  let vendedores = null;
  const lerVendedores = () => (vendedores = vendedores || (async () => {
    const m = new Map();
    // o Bling só acha vendedor pelo começo do nome: pergunta por todas as letras
    for (const l of await Promise.all([...'abcdefghijklmnopqrstuvwxyz'].map((t) => procurar('vendedores', t)))) for (const v of l) m.set(String(v.id), texto(v.value || v.label));
    return [...m].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome));
  })().catch((e) => { vendedores = null; throw e; }));

  // ---------- propostas ----------
  const dec = (v, casas) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: casas || 2, useGrouping: false }), din = (c) => dec(c / 100);
  const comDesc = (p, d) => (d ? Math.round(Number((p * (100 - d) / 100).toPrecision(12))) : p), cob = (x) => x.v, descDe = (p, v) => (p > 0 && p !== v ? (p - v) / p * 100 : 0), vezes = (p, q) => Math.round(Number((p * q).toPrecision(12))), tot = (x) => vezes(cob(x), x.q);
  function contas(o) {
    const bruto = o.it.reduce((s, x) => s + vezes(x.p, x.q), 0), soma = o.it.reduce((s, x) => s + tot(x), 0), geral = Math.min(soma, o.geral || 0);
    return { bruto, soma, liq: soma - geral, desc: bruto - soma + geral };
  }
  async function consumidor() {
    const l = (await procurar('contatos', 'Consumidor Final')).filter((c) => norm(c.value || c.label) === 'CONSUMIDOR FINAL');
    if (l.length !== 1) throw new Error('Não achei o cadastro "Consumidor Final" no Bling. Procure o cliente.');
    return { id: String(l[0].id), nome: 'Consumidor Final' };
  }
  const listarPropostas = async (pagina) => ((await chamar('GET', '/propostas-comerciais/list?pagina=' + pagina + '&limite=100')).data || []).map((x) => ({ id: String(x.id), no: String(x.numeroProposta ?? x.numero ?? '').trim(), nome: texto(x.nome), data: texto(x.data), total: lerNum(x.totalOrcamento ?? x.total), virou: !!x.existeVenda && x.existeVenda !== 'N' && x.existeVenda !== '0' }));
  const COND = 'Pagamento combinado: ', ENTREGA = 'Entrega em domicílio.';
  // as telas dos balcões já escrevem a forma de pagamento assim, na primeira linha das observações
  function separaObs(t) {
    const r = { cond: '', ent: 0, obs: [] };
    for (const l of String(t || '').split('\n')) if (!r.cond && l.startsWith(COND)) r.cond = l.slice(COND.length).trim(); else if (l.trim() === ENTREGA) r.ent = 1; else r.obs.push(l);
    r.obs = r.obs.join('\n').trim(); return r;
  }
  const juntaObs = (o) => [o.cond && COND + o.cond, o.ent && ENTREGA, o.obs].filter(Boolean).join('\n');
  // prazo de cada item: última linha da descrição detalhada, que o Bling guarda junto do item
  const PRAZO = /(?:^|\r?\n|<br\s*\/?>)Prazo: ([^\r\n<]*)\s*$/;
  function separaPrazo(t) { const s = String(t || ''), m = s.match(PRAZO); return m ? { z: texto(m[1]), det: s.slice(0, m.index) } : { z: '', det: s }; }
  const juntaPrazo = (x) => [x.det, x.z && 'Prazo: ' + x.z].filter(Boolean).join('\n');
  const eConsumidor = (o) => !o.cli.id || norm(o.cli.nome) === 'CONSUMIDOR FINAL';
  // nome só digitado: a proposta fica no Consumidor Final e o nome vai em "aos cuidados de"
  const atendido = (o) => (eConsumidor(o) && o.ac) || o.cli.nome || '';
  const dataBr = (s) => { const m = String(s || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? m[3] + '/' + m[2] + '/' + m[1] : texto(s); };
  const lerCru = async (id) => { const d = (await chamar('GET', '/propostas-comerciais/' + encodeURIComponent(id))).data; if (!d) throw new Error('O Bling não abriu o orçamento.'); return d; };
  // com desconto no produto, itens[].valor já vem com o desconto e itens[].total vem com ele aplicado outra vez: aqui vale sempre quantidade x valor
  async function lerProposta(id) {
    const d = await lerCru(id);
    const it = (d.itens || []).map((i) => {
      const v = cent(lerNum(i.valor) || 0), lista = cent(lerNum(i.precoLista) || 0), p = lista > 0 ? lista : v, dp = separaPrazo(i.descricaoDetalhada);
      return { id: String((i.produto && i.produto.id) || ''), c: texto(i.codigo || (i.produto && i.produto.codigo)), n: texto((i.produto && i.produto.descricao) || i.descricao), un: texto(i.unidade), q: lerNum(i.quantidade) || 0, p, v, z: dp.z, det: dp.det };
    });
    const o = { id: String(id), no: texto(d.numero), ven: { id: String((d.vendedor && d.vendedor.id) || ''), nome: texto(d.nomeVendedor || (d.vendedor && d.vendedor.nome)) }, data: dataBr(d.data), cli: { id: String((d.contato && d.contato.id) || ''), nome: texto(d.contato && d.contato.nome) },
      ac: texto(d.contatoAc), val: texto(d.validade), sit: texto(d.situacao), it, geral: 0, ...separaObs(texto(d.observacoes)) };
    const desc = String(d.desconto ?? ''), soma = contas(o).soma, total = cent(lerNum(d.total));
    o.geral = /%/.test(desc) ? Math.round(soma * (lerNum(desc) || 0) / 100) : cent(lerNum(desc) || 0);
    o.difere = Number.isFinite(total) && total !== contas(o).liq ? total : null; // frete, impostos ou outra despesa que esta tela não mostra
    o.marca = marcaDe(d); o.trava = travaDe(d, o); o.virou = !!(d.params && d.params.existeVendaGerada);
    return o;
  }
  // tudo o que esta tela muda; se está diferente de quando abriu, alguém mexeu em outro lugar
  const marcaDe = (d) => JSON.stringify([d.contato && d.contato.id, d.vendedor && d.vendedor.id, d.validade, d.total, d.desconto, d.observacoes, d.contatoAc || '', (d.itens || []).map((i) => [i.produto && i.produto.id, i.quantidade, i.valor, i.descricaoDetalhada || ''])]);
  // o que esta tela não sabe regravar não abre para alterar
  function travaDe(d, o) {
    const t = d.transporte || {};
    if (d.params && d.params.existeVendaGerada) return 'já virou venda no Bling';
    if ((d.parcelas || []).length) return 'tem parcelas'; if (Number(d.idAnexo) > 0) return 'tem anexo';
    if (Number(t.contato && t.contato.id) > 0 || (t.volumes || []).length || lerNum(t.frete) > 0) return 'tem frete ou transportador';
    if (o.it.some((x) => !Number(x.id))) return 'tem produto sem cadastro'; return o.difere != null ? 'tem imposto ou outra despesa' : '';
  }
  // tentativa anterior sem resposta: a proposta pode ter sido gravada; procura antes de mandar outra
  async function achada(o) {
    const t = contas(o).liq, l = (await chamar('GET', '/propostas-comerciais/list?pagina=1&limite=50')).data || [];
    return l.find((x) => Number(x.numeroProposta) >= o.tentativa && String(x.idContato) === o.cli.id && cent(lerNum(x.totalOrcamento)) === t);
  }
  const itensDe = (o) => o.it.map((x) => ({ produto: { id: x.id, codigo: x.c, descricao: x.n }, unidade: x.un, quantidade: dec(x.q, 4), desconto: '0,00', valor: din(cob(x)), valorTotal: din(tot(x)), descricaoDetalhada: juntaPrazo(x), precoLista: din(x.p), aliquotaIPI: '0,00' }));
  function corpoProposta(o, mais) {
    const t = contas(o);
    return { id: '0', data: '', texto: '', condicao: '', total: din(t.liq), desconto: din(t.soma - t.liq), totalProdutos: din(t.soma), observacoes: juntaObs(o), contatoAc: o.ac || '', validade: o.val,
      introducao: '', prazoEntrega: '', numero: '', numeroManual: '0', totalTexto: '0,00', dataProximoContato: '', observacaoInterna: '', garantia: '', outrasDespesas: '0,00',
      assinatura_responsavel: 'Departamento de vendas', assinatura_saudacao: 'Atenciosamente,', exibe_cond_gerais: 'N', idListaPreco: '0', modelo: 'O', nome_modelo: '', tipo_cond_comerc: 'N', tipo_orcamento: 'T',
      totalICMS: '0,00', totalIPI: '0,00', txt_cond_comerc: '', versao: 'A', ultima_versao: '', contato: { id: o.cli.id, nome: o.cli.nome }, loja: { id: '0', unidadeNegocio: { id: '0' } }, vendedor: { id: o.ven.id },
      itens: itensDe(o), parcelas: [], transporte: { contato: { id: 0, nome: '' }, freteModalidade: 0, frete: 0, quantidadeVolumes: 0, pesoBruto: 0, prazoEntrega: 0, etiqueta: '', volumes: [] }, anexos: { anexos: [] }, ...mais };
  }
  async function incluirProposta(o) {
    if (!o.cli.id) o.cli = await consumidor();
    if (o.tentativa) { const a = await achada(o); if (a) return String(a.id); }
    const numero = Number((await chamar('GET', '/propostas-comerciais/obter-sequencia')).data);
    if (!(numero > 0)) throw new Error('O Bling não informou o número do orçamento. Tente de novo.');
    const corpo = corpoProposta(o, { numero: String(numero), data: new Date().toLocaleDateString('pt-BR') });
    o.tentativa = numero;
    let r; try { r = await chamar('POST', '/propostas-comerciais', corpo); } catch (e) { if (e.nada) { delete o.tentativa; throw e; } throw new Error('O Bling não confirmou. Clique em Gravar de novo: antes de gravar, a tela confere se o orçamento já está lá.'); }
    const d = (r && r.data) || r || {}, id = Number(d.id || d.idOrcamento || d.idProposta) || Number(((await achada(o)) || {}).id);
    if (!id) throw new Error('O orçamento foi enviado, mas não achei o número dele. Clique em Gravar de novo: a tela confere antes.');
    delete o.tentativa; return String(id);
  }
  // o mesmo orçamento, com o mesmo número: o Bling recebe o corpo inteiro de novo, como no botão Salvar dele
  const bate = (d, o) => cent(lerNum(d.total)) === contas(o).liq && String(d.vendedor && d.vendedor.id) === o.ven.id && String(d.contato && d.contato.id) === o.cli.id && (d.itens || []).length === o.it.length && d.itens.every((i, k) => String(i.produto && i.produto.id) === o.it[k].id && lerNum(i.quantidade) === o.it[k].q && cent(lerNum(i.valor)) === cob(o.it[k]));
  async function alterarProposta(o) {
    if (!o.cli.id) o.cli = await consumidor();
    const cru = await lerCru(o.id);
    if (marcaDe(cru) !== o.marca) {
      if (o.tentou && bate(cru, o)) return o.id; // a tentativa sem resposta tinha entrado
      throw new Error('O orçamento ' + o.no + ' foi mudado em outro lugar depois que você abriu. Volte para Consulta e abra de novo.');
    }
    if (cru.params && cru.params.existeVendaGerada) throw new Error('O orçamento ' + o.no + ' já virou venda no Bling e não muda mais.');
    const corpo = corpoProposta(o, { id: o.id, numero: String(cru.numero), data: texto(cru.data), ultima_versao: (cru.params && cru.params.versoesProposta && cru.params.versoesProposta.ultimaVersao) || '' });
    // o que esta tela não mostra continua como estava
    for (const c of ['texto', 'condicao', 'introducao', 'prazoEntrega', 'dataProximoContato', 'garantia', 'assinatura_responsavel', 'assinatura_saudacao', 'exibe_cond_gerais', 'idListaPreco', 'modelo', 'nome_modelo', 'tipo_cond_comerc', 'tipo_orcamento', 'txt_cond_comerc', 'versao', 'loja', 'situacao', 'observacaoInterna']) if (cru[c] != null) corpo[c] = cru[c];
    const velhos = [...(cru.itens || [])];
    for (const i of corpo.itens) {
      const k = velhos.findIndex((x) => x.produto && String(x.produto.id) === i.produto.id); if (k < 0) continue;
      const [x] = velhos.splice(k, 1);
      if (cent(lerNum(x.valor)) === cent(lerNum(i.valor))) { if (x.desconto) i.desconto = x.desconto; if (x.precoLista) i.precoLista = x.precoLista; } // mesmo preço: o desconto mostrado na folha continua
    }
    o.tentou = true;
    try { await chamar('PUT', '/propostas-comerciais/' + o.id, corpo); } catch (e) { if (e.nada) { delete o.tentou; throw e; } }
    let d; try { d = await lerCru(o.id); } catch (e) { d = null; }
    if (!d || !bate(d, o)) throw new Error('O Bling não confirmou a mudança. Clique em Gravar de novo: antes de gravar, a tela confere como o orçamento está lá.');
    delete o.tentou; return o.id;
  }
  // a folha de proposta do próprio Bling; ela abre a janela de imprimir sozinha
  const imprimir = (id) => prazo(new Promise((ok, erro) => {
    const velho = document.getElementById('tm-folha'); if (velho) velho.remove();
    const q = document.createElement('iframe'), f = document.createElement('form');
    q.id = q.name = 'tm-folha'; q.title = 'Folha do orçamento'; q.tabIndex = -1; q.style.cssText = 'position:fixed;left:-3000px;top:0;width:1000px;height:1200px;border:0';
    f.method = 'post'; f.action = '/relatorios/orcamento.impressao.php'; f.target = 'tm-folha'; f.hidden = true;
    for (const [n, v] of [['idOrcamento', id], ['imprimeOrdem', 'I']]) { const i = document.createElement('input'); i.type = 'hidden'; i.name = n; i.value = v; f.append(i); }
    document.body.append(q, f);
    q.onload = () => { let d; try { d = q.contentDocument; } catch (e) { /* outra página */ } if (d && d.URL === 'about:blank') return; f.remove(); if (d && d.getElementById('slot_orcamento')) ok(); else erro(new Error(LOGIN)); };
    f.submit();
  }), 25000);

  // ---------- nota fiscal ----------
  // Quem calcula imposto, numera, grava e envia é a própria página do Bling, aberta num quadro escondido. Aqui só se preenche e se confere.
  const REV = { 'x-api-revision': '3.1.0' }, espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const FORMAS = ['Dinheiro', 'Pix', 'Cartao de Débito', 'Cartao de Crédito', 'Boleto']; // nomes como estão no Bling
  const SIT_NF = { 1: 'Pendente, ainda não enviada', 2: 'Cancelada', 3: 'Aguardando recibo', 4: 'Rejeitada', 5: 'Autorizada', 6: 'Autorizada', 7: 'Registrada', 8: 'Aguardando protocolo', 9: 'Denegada', 10: 'Consultar situação', 11: 'Bloqueada' };
  const listarNotas = async (extra = '') => ((await chamar('GET', '/nfe?pagina=1&limite=100&tipo=1' + extra, null, REV)).data || []).map((x) => ({ id: String(x.id), no: texto(x.numero), nome: texto(x.contato && x.contato.nome), data: texto(x.dataEmissao), sit: Number(x.situacao) }));
  async function lerNota(id) {
    const d = (await chamar('GET', '/nfe/' + encodeURIComponent(id), null, REV)).data; if (!d || String(d.id) !== String(id)) throw new Error('O Bling não abriu a nota.');
    const c = d.contato || {}, e = c.endereco || {}, v = (x) => cent(lerNum(x) || 0);
    const it = (d.itens || []).map((i) => ({ c: texto(i.codigo), n: texto(i.descricao), ncm: texto(i.classificacaoFiscal), cfop: texto(i.cfop), q: lerNum(i.quantidade) || 0, un: texto(i.unidade), v: v(i.valor), t: v(i.valorTotal), icms: v(i.impostos && i.impostos.icms && i.impostos.icms.valor) }));
    const pdf = /^https:\/\/www\.bling\.com\.br\//.test(d.linkPDF || '') ? d.linkPDF : '';
    return { id: String(d.id), no: texto(d.numero), serie: texto(d.serie), sit: Number(d.situacao), data: texto(d.dataEmissao), cli: { id: String(c.id || ''), nome: texto(c.nome), doc: texto(c.numeroDocumento), cid: texto(e.municipio), uf: texto(e.uf) }, it, parc: (d.parcelas || []).map((p) => ({ data: dataBr(p.data), v: v(p.valor) })), prod: it.reduce((s, x) => s + x.t, 0), frete: v(d.valorFrete), total: v(d.valorNota), pdf };
  }
  // a venda que nasceu deste orçamento e, se houver, outra igual feita no balcão, que não guarda de qual orçamento veio
  async function acharVenda(o) {
    const desde = String(o.data || '').split('/').reverse().join('-'), liq = contas(o).liq; let parecida = null;
    for (let pagina = 1; pagina <= 10; pagina++) {
      const l = (await chamar('GET', '/vendasinternal/list?pagina=' + pagina + '&limite=100')).data || [], v = l.find((x) => String(x.idOrigem) === o.id && !['PDV', 'OS'].includes(x.tipoOrigem));
      parecida = parecida || l.find((x) => String(x.idOrigem) === '0' && String(x.data) >= desde && String(x.idContato) === o.cli.id && cent(lerNum(x.totalVenda)) === liq) || null;
      if (v) return { v: { id: String(v.id), no: texto(v.numeroPedido), cancelada: String(v.idSituacao) === '12', nota: v.existeNota && Number(v.idNotaFiscalRef) > 0 ? String(v.idNotaFiscalRef) : '' }, parecida: null };
      if (l.length < 100 || (desde && String(l[l.length - 1].data) < desde)) break;
    }
    return { v: null, parecida: parecida && texto(parecida.numeroPedido) };
  }
  let quadro = null;
  const tiraQuadro = () => { if (quadro) quadro.remove(); quadro = null; const b = document.getElementById('tm-barra'); if (b) b.remove(); };
  // abre uma página do Bling escondida e espera ela terminar de montar
  async function abreQuadro(url, pronta) {
    tiraQuadro(); const q = quadro = document.createElement('iframe'); q.id = 'tm-quadro'; q.title = 'Página do Bling'; q.tabIndex = -1; q.style.cssText = 'position:fixed;left:-3000px;top:0;width:1200px;height:900px;border:0;background:#fff'; q.src = RAIZ.replace('/Api/v3', '') + url; document.body.append(q);
    for (const fim = Date.now() + 45000; Date.now() < fim;) {
      await espera(300); let w; try { w = q.contentWindow; if (/\/login/.test(w.location.pathname)) throw new Error(LOGIN); if (w.location.href !== 'about:blank' && w.document.readyState === 'complete' && pronta(w)) return w; } catch (e) { if (e.message === LOGIN) { tiraQuadro(); throw e; } /* ainda montando */ }
    }
    tiraQuadro(); throw new Error('O Bling demorou demais para abrir. Tente de novo: nada foi gravado neste passo.');
  }
  // mostra a página do Bling por cima da tela até a pessoa voltar
  const mostraQuadro = (t) => new Promise((ok) => {
    const b = document.createElement('div'), s = document.createElement('span'), x = document.createElement('button'); b.id = 'tm-barra'; b.setAttribute('role', 'status');
    b.style.cssText = 'all:initial;position:fixed;inset:0 0 auto 0;height:56px;box-sizing:border-box;z-index:2147483002;background:#232527;color:#fff;display:flex;align-items:center;gap:18px;padding:0 18px;font:600 16px/1.3 system-ui,sans-serif';
    x.style.cssText = 'all:initial;margin-left:auto;flex:none;cursor:pointer;background:#FFD56B;color:#232527;border-radius:8px;padding:10px 18px;font:600 16px system-ui,sans-serif'; s.textContent = t; x.type = 'button'; x.textContent = 'Voltar para a tela'; x.onclick = () => { tiraQuadro(); ok(); };
    b.append(s, x); document.body.append(b); quadro.tabIndex = 0; quadro.style.cssText = 'position:fixed;left:0;top:56px;width:100vw;height:calc(100vh - 56px);border:0;background:#fff;z-index:2147483001'; x.focus();
  });
  async function criarVenda(n) {
    const o = n.prop, w = await abreQuadro('/vendas.php#idOrigem/' + encodeURIComponent(o.id), (w) => w.vendas.apiClient && w.document.querySelector('#nroProposta').value && Number(w.document.querySelector('#idContato').value) > 0 && Object.keys(w.vendas.venda._items).length === o.it.length);
    try {
      await espera(800); const d = await prazo(new Promise((ok) => w.$.when(w.vendas.venda.getParsedData()).done(ok)), 20000), soma = (d.itens || []).reduce((s, i) => s + vezes(cent(lerNum(i.valor) || 0), lerNum(i.quantidade) || 0), 0);
      const geral = String(d.desconto || ''), desc = /%/.test(geral) ? Math.round(soma * (lerNum(geral) || 0) / 100) : cent(lerNum(geral) || 0);
      if (d.id || String(d.idOrigem) !== o.id || d.itens.length !== o.it.length || soma - desc !== contas(o).liq) throw new Error('A venda que o Bling montou não bate com o orçamento ' + o.no + '. Nada foi gravado. Faça esta nota por Notas no Bling.');
      if (String(d.contato.id) !== n.cli.id) Object.assign(d, { contato: { id: n.cli.id }, cnpj: n.cli.doc, tipoPessoa: digitos(n.cli.doc).length === 14 ? 'J' : 'F' });
      await prazo(new Promise((ok, erro) => { w.vendas.apiClient.salvarVenda(d, 'POST').done(ok).fail((x) => { let m = ''; try { const e = JSON.parse(x.responseText).error; m = texto(((e.fields || [])[0] || {}).msg || e.description || e.message); } catch (e) { /* sem explicação */ } erro(Object.assign(new Error(m || 'O Bling não confirmou a venda. Clique em Gravar de novo: a tela confere antes.'), { nada: x.status >= 400 && x.status < 500 })); }); }), 40000);
    } finally { tiraQuadro(); }
  }
  const naLista = (s, nome) => [...s.options].find((x) => norm(x.textContent) === norm(nome));
  async function criarNota(vendaId, n) {
    const o = n.prop, $q = (w, s) => w.document.querySelector(s), itens = (w) => Object.values(w.arrayItens || {}).filter(Boolean);
    const w = await abreQuadro('/notas.fiscais.php?idOrigem=' + encodeURIComponent(vendaId), (w) => w.xajax_salvarNotaFiscal && w.gerarParcelas && Number($q(w, '#idContato').value) > 0 && itens(w).length && $q(w, '#valorNota').value);
    const assenta = async () => { let v = '', igual = 0; for (let i = 0; i < 40 && igual < 4; i++) { await espera(300); const x = [$q(w, '#valorNota').value, itens(w).length, $q(w, '#cnpj').value].join('|'); igual = x === v ? igual + 1 : 0; v = x; } }; // o Bling recalcula aos poucos
    await assenta();
    if (String($q(w, '#idContato').value) !== n.cli.id) { // a venda ficou no Consumidor Final: troca o destinatário na nota, como se faz na página do Bling
      w.setIdContato(n.cli.id); for (let i = 0; i < 40 && digitos($q(w, '#cnpj').value) !== digitos(n.cli.doc); i++) await espera(300); await assenta();
    }
    const falha = async (t) => { await mostraQuadro(t + ' Confira e termine aqui, ou volte sem salvar.'); };
    const total = cent(lerNum($q(w, '#valorNota').value));
    if (String($q(w, '#idContato').value) !== n.cli.id || digitos($q(w, '#cnpj').value) !== digitos(n.cli.doc)) return falha('O cliente da nota não é o que você escolheu.');
    if (itens(w).length !== o.it.length || total !== contas(o).liq) return falha('O total da nota no Bling ficou em ' + rs(total) + ' e o orçamento é de ' + rs(contas(o).liq) + '.');
    if (itens(w).some((x) => digitos(x.cf).length !== 8)) return falha('Falta o NCM de um produto.');
    const dias = n.dias.split(/\D+/).filter(Boolean); $q(w, '#pag_condicao').value = dias.join(' ');
    await prazo(new Promise((ok) => w.gerarParcelas().done(ok)), 20000); await espera(400);
    const ss = [...w.document.querySelectorAll('#pag_grparcelas select[id^=idFormaPagamento]')]; for (const s of ss) { const x = naLista(s, n.forma); if (x) { s.value = x.value; w.$(s).trigger('change'); } }
    await espera(400); const ps = w.framePagamento.getInstallments();
    if (ss.length !== dias.length || ss.some((s) => !s.selectedOptions[0] || norm(s.selectedOptions[0].textContent) !== norm(n.forma)) || cent(ps.reduce((s, p) => s + Number(p.valor), 0)) !== total) return falha('O Bling não aceitou o pagamento como você pediu.');
    if (n.obs) { const a = $q(w, '#observacoes'); a.value = [a.value.trim(), n.obs].filter(Boolean).join('\n'); }
    w.salvarNotaFiscal();
    for (let i = 0; i < 12; i++) { await espera(1500); const a = await acharVenda(o).catch(() => null); if (a && a.v && a.v.nota) return undefined; }
    return falha('O Bling ainda não confirmou a nota.');
  }
  // pode ser repetido: cada passo confere no Bling se o anterior já ficou pronto, então não nasce venda nem nota em dobro
  async function gravarNota(n, diz) {
    diz('Conferindo o orçamento…'); let { v } = await acharVenda(n.prop);
    if (!v) { diz('Criando o pedido de venda…'); await criarVenda(n); for (let i = 0; i < 5 && !v; i++) { ({ v } = await acharVenda(n.prop)); if (!v) await espera(1200); } if (!v) throw new Error('O Bling não confirmou a venda. Clique em Gravar de novo: a tela confere antes.'); }
    if (v.cancelada) throw new Error('A venda ' + v.no + ' deste orçamento está cancelada no Bling. Resolva em Vendas antes de fazer a nota.');
    if (!v.nota) { diz('Montando a nota no Bling…'); await criarNota(v.id, n); ({ v } = await acharVenda(n.prop)); }
    tiraQuadro(); if (!v || !v.nota) throw new Error('A nota não foi gravada. O pedido de venda ' + (v ? v.no : '') + ' já existe e será aproveitado quando você clicar em Gravar de novo.');
    return v.nota;
  }
  async function preparaNota(id) {
    const o = await lerProposta(id); if (!o.it.length) throw new Error('Este orçamento não tem produtos.'); if (o.difere != null) throw new Error('Este orçamento tem frete, imposto ou outra despesa. Faça a nota por Notas no Bling.');
    const [{ v, parecida }, cli] = await Promise.all([acharVenda(o), eConsumidor(o) ? null : lerCliente(o.cli.id).then(clienteTela)]), it = [];
    if (v && v.nota) return { nota: v.nota };
    if (o.virou && !v) throw new Error('O Bling diz que este orçamento já virou venda, mas não achei a venda. Faça a nota por Notas no Bling.');
    for (let i = 0; i < o.it.length; i += 5) it.push(...await Promise.all(o.it.slice(i, i + 5).map(async (x) => ({ ...x, ncm: Number(x.id) ? texto(((await lerProduto(x.id)).tributacao || {}).ncm) : '' }))));
    const c = norm(o.cond), dias = /DIA/.test(c) ? (o.cond.match(/\d{1,3}/g) || []).join(' ') : '', forma = /PIX/.test(c) ? 'Pix' : /DEBITO/.test(c) ? FORMAS[2] : /CREDITO/.test(c) ? FORMAS[3] : /DINHEIRO/.test(c) ? 'Dinheiro' : /BOLETO/.test(c) || dias ? 'Boleto' : '';
    return { prop: o, venda: v, parecida, cli: cli || { id: '', nome: '' }, it, forma, dias: dias || (forma && forma !== 'Boleto' ? '0' : ''), obs: '' };
  }

  // ---------- cadastro de produto ----------
  const fmtNcm = (s) => { const n = digitos(s); return n.length === 8 ? n.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3') : ''; };
  // a categoria chega com os acentos trocados ("ABRAÃ‡ADEIRAS"); se der para consertar, conserta
  const conserta = (s) => { try { return /[\u00c2\u00c3]/.test(s) ? new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, (c) => { if (c.charCodeAt(0) > 255) throw new Error('x'); return c.charCodeAt(0); })) : s; } catch (e) { return s; } };
  function paraTela(d) {
    const t = d.tributacao || {}, e = d.estoque || {}, fs = Array.isArray(d.fornecedores) ? d.fornecedores : [], f = fs.find((x) => x.padrao) || fs[0] || {}, z = (v) => { const n = lerNum(v); return Number.isFinite(n) ? n : 0; };
    return { id: String(d.id), n: texto(d.nome), c: texto(d.codigo), gtin: texto(d.gtin), marca: texto(d.marca), un: texto(d.unidade), emb: z(d.itensPorCaixa), p: cent(z(d.preco)), cu: cent(z(f.precoCusto)), ncm: digitos(t.ncm), cest: digitos(t.cest), ori: String(t.origem ?? '0') || '0',
      pb: z(d.pesoBruto), pl: z(d.pesoLiquido), min: z(e.minimo), max: z(e.maximo), loc: texto(e.localizacao), grupo: conserta(texto(d.categoria && d.categoria.descricao)), gid: Number(d.categoria && d.categoria.id) || 0, alt: fs.map((x) => ({ n: texto(x.contato && x.contato.nome), c: texto(x.codigo) })), e: null, sit: texto(d.situacao) || 'A', fmt: texto(d.formato) || 'S', forn: texto(f.contato && f.contato.nome), trava: travaProduto(d) };
  }
  // campos do cadastro do Bling que mudaram na tela
  function mudancas(novo, velho) {
    const b = {}, t = {}, e = {}, por = (o, k, n, v) => { if (novo[k] !== velho[k]) o[n] = v === undefined ? novo[k] : v; };
    por(b, 'n', 'nome'); por(b, 'c', 'codigo'); por(b, 'gtin', 'gtin'); por(b, 'marca', 'marca'); por(b, 'un', 'unidade'); por(b, 'emb', 'itensPorCaixa'); por(b, 'p', 'preco', novo.p / 100); por(b, 'pb', 'pesoBruto'); por(b, 'pl', 'pesoLiquido'); por(b, 'sit', 'situacao');
    por(t, 'ncm', 'ncm', fmtNcm(novo.ncm)); por(t, 'cest', 'cest'); por(t, 'ori', 'origem', Number(novo.ori));
    por(e, 'min', 'minimo'); por(e, 'max', 'maximo'); por(e, 'loc', 'localizacao');
    if (Object.keys(t).length) b.tributacao = t; if (Object.keys(e).length) b.estoque = e;
    return b;
  }
  // A API de dentro do Bling não altera só um campo (30/12): recebe o cadastro inteiro, como o botão Salvar da tela de Produtos (ProductParser.parseToV3).
  // cru é o que o Bling acabou de devolver; só entra por cima o que mudou.
  function corpoProduto(cru, mud) {
    const c = cru || {}, tr = { origem: 0, nFCI: '', ncm: '', cest: '', codListaServicos: '', spedTipoItem: '', codigoItem: '', percentualTributos: 0, valorBaseStRetencao: 0, valorStRetencao: 0, valorICMSSubstituto: 0, codigoExcecaoTipi: '', classeEnquadramentoIpi: '', valorIpiFixo: 0, valorPisFixo: 0, valorCofinsFixo: 0, codigoANP: '', descricaoANP: '', percentualGLP: 0, percentualGasNacional: 0, percentualGasImportado: 0, valorPartida: 0, tipoArmamento: '', descricaoCompletaArmamento: '', dadosAdicionais: '', ...c.tributacao };
    const lv = c.lojasVirtuais || {}, val = String(c.dataValidade || '').match(/^(\d\d)\/(\d\d)\/(\d{4})$/), pai = c.produtoPai || {};
    const b = { id: c.id || 0, codigo: '', nome: '', unidade: '', tipo: 'P', situacao: 'A', preco: 0, pesoLiquido: 0, pesoBruto: 0, volumes: 0, itensPorCaixa: 0, gtin: '', gtinEmbalagem: '', tipoProducao: 'P', departamento: '', condicao: 0, marca: '', descricaoComplementar: '', descricaoCurta: '', linkExterno: '', observacoes: '', descricaoEmbalagemDiscreta: '', formato: 'S' };
    for (const k of Object.keys(b)) if (c[k] != null) b[k] = c[k];
    Object.assign(b, { dataValidade: val ? val[3] + '-' + val[2] + '-' + val[1] : c.dataValidade || '', freteGratis: !!c.freteGratis, artigoPerigoso: c.artigoPerigoso ? 1 : 0, categoria: { id: (c.categoria && c.categoria.id) || 0 },
      estoque: { minimo: 0, maximo: 0, crossdocking: 0, localizacao: '', ...c.estoque }, dimensoes: { largura: 0, altura: 0, profundidade: 0, unidadeMedida: 0, ...c.dimensoes }, tributacao: { ...tr, alqValorAproxImpostos: tr.percentualTributos, codigoSeloIPI: tr.codigoSeloIpi || '', grupoProduto: { id: Number(tr.grupoProduto && tr.grupoProduto.id) || 0 } },
      lojasVirtuais: { idProdutoIntegracao: lv.idProdutoIntegracao || '', sincronizar: lv.sincronizar ? 1 : 0, produtoVariacao: lv.produtoVariacao || '' }, ecommerceCatalog: [], midia: { video: { url: (c.midia && c.midia.video && c.midia.video.url) || '' }, imagens: { interna: [], externa: [] } },
      linhaProduto: { id: (c.linhaProduto && c.linhaProduto.id) || 0 }, fornecedores: c.fornecedores || [], variacoes: [], actionEstoque: '', tags: [], camposCustomizados: [], nomeVariacao: '', produtoPai: { id: Number(pai.id) || 0, cloneInfo: false }, excluir: false });
    const { tributacao, estoque, ...resto } = mud; Object.assign(b, resto); Object.assign(b.tributacao, tributacao); Object.assign(b.estoque, estoque); return b;
  }
  // o que ainda não foi conferido regravando de verdade não abre para alterar: melhor recusar do que apagar foto ou marca de alguém
  function travaProduto(d) {
    const im = (d.midia && d.midia.imagens) || {}, tem = (l) => Array.isArray(l) && l.length > 0;
    if ((d.formato || 'S') !== 'S' || tem(d.variacoes) || Number(d.produtoPai && d.produtoPai.id)) return 'tem variação ou composição';
    if (tem(im.interna) || tem(im.externa) || (d.midia && d.midia.video && d.midia.video.url)) return 'tem foto ou vídeo';
    if (Object.keys(d.tags || {}).some((k) => k !== 'grupos')) return 'tem marcadores'; if (tem(d.camposCustomizados)) return 'tem campos personalizados'; if (tem(d.listasPrecos)) return 'está em lista de preços'; if (tem(d.duns)) return 'tem código de caixa (DUN)';
    if (Number(d.lojasVirtuais && d.lojasVirtuais.idProdutoIntegracao) || (d.lojasVirtuais && d.lojasVirtuais.sincronizar)) return 'está ligado a uma loja virtual';
    if (tem(d.fornecedores)) return 'tem fornecedor com custo'; return '';
  }
  // depois de alterar, confere se o Bling mexeu em algo que não foi pedido
  const emOrdem = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort((a, b) => (a[0] < b[0] ? -1 : 1))) : x));
  function mexeuEmOutro(antes, depois, corpo) {
    const l = [], ve = (a, d, c, nome) => { for (const k of Object.keys(a || {})) { if (nome === '' && /^(dataAlteracao|tags)$/.test(k)) continue; const v = c && c[k]; if (v !== undefined && (v === null || typeof v !== 'object')) continue; if (a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) ve(a[k], (d || {})[k], v, nome + k + '.'); else if (emOrdem(a[k]) !== emOrdem((d || {})[k])) l.push(nome + k); } };
    ve(antes, depois, corpo, ''); return l;
  }
  const VAZIO = { id: '', n: '', c: '', gtin: '', marca: '', un: 'PC', emb: 0, p: 0, cu: 0, ncm: '', cest: '', ori: '0', pb: 0, pl: 0, min: 0, max: 0, loc: '', grupo: '', gid: 0, alt: [], e: null, sit: 'A', fmt: 'S', forn: '' };
  const mesmoCodigo = async (c) => (await procurar('produtos', c)).find((x) => texto(x.codigo) === c);
  async function gravarProduto(novo, velho) {
    const corpo = mudancas(novo, velho || VAZIO), CAMPOS = ['n', 'c', 'gtin', 'marca', 'un', 'p', 'ncm'];
    if (velho && !Object.keys(corpo).length) return { id: novo.id, igual: true };
    if (novo.c && (!velho || novo.c !== velho.c)) { // também evita o repetido quando a resposta anterior se perdeu
      const ja = await mesmoCodigo(novo.c);
      if (ja) { if (!velho && novo.tentou && norm(ja.nome || ja.value) === norm(novo.n)) return { id: String(ja.id) }; throw new Error('Já existe um produto com o código ' + novo.c + ': ' + texto(ja.nome || ja.value) + '.'); }
    }
    let id = novo.id, cru = null;
    if (velho) {
      cru = await lerProduto(id); const agora = paraTela(cru); // outra pessoa pode ter mudado o mesmo cadastro
      if (JSON.stringify(mudancas(agora, velho)) !== '{}') throw new Error('Este produto foi mudado no Bling por outra pessoa agora há pouco. Volte para Consulta e abra de novo.');
      const trava = travaProduto(cru); if (trava) throw new Error('Este produto ' + trava + '. Altere no cadastro do Bling.');
      try { await chamar('PUT', '/produtos/' + id, corpoProduto(cru, corpo)); } catch (e) { if (e.nada) throw e; throw new Error('O Bling não confirmou. Volte para Consulta e confira o produto antes de tentar de novo.'); }
    } else {
      novo.tentou = true; let r;
      try { r = await chamar('POST', '/produtos', corpoProduto(null, { unidade: novo.un, ...(novo.gid ? { categoria: { id: novo.gid } } : {}), ...corpo })); } catch (e) { if (e.nada) { delete novo.tentou; throw e; } throw new Error('O Bling não confirmou. Clique em Gravar de novo: antes de gravar, a tela confere se o produto já está lá.'); }
      id = String((r && r.data && r.data.id) || (r && r.id) || '');
      if (!Number(id)) { const ja = await mesmoCodigo(novo.c); if (!ja) throw new Error('O Bling não confirmou o cadastro. Procure o produto antes de tentar de novo.'); id = String(ja.id); }
    }
    const depois = await lerProduto(id), g = paraTela(depois), fora = CAMPOS.filter((k) => g[k] !== novo[k]);
    return { id, fora, outros: cru ? mexeuEmOutro(cru, depois, corpo) : [] };
  }

  // NCM mais usado nos produtos da loja que começam com as mesmas palavras; sem parecido, o geral de material elétrico (os mesmos critérios dos balcões)
  const NCM_PADRAO = '85369090';
  async function sugerirNcm(id, nome) {
    const pal = nome.split(/\s+/).filter(Boolean), vistos = new Set([String(id)]);
    for (const q of [3, 2]) {
      if (pal.length < q) continue;
      const l = (await procurar('produtos', pal.slice(0, q).join(' '), { apenasVenda: 'S' })).filter((x) => !vistos.has(String(x.id))).slice(0, 8); l.forEach((x) => vistos.add(String(x.id)));
      const ns = (await Promise.all(l.map((x) => lerProduto(x.id).then((d) => digitos(d.tributacao && d.tributacao.ncm), () => '')))).filter((n) => n.length === 8 && Number(n));
      if (!ns.length) continue;
      const conta = {}; for (const n of ns) conta[n] = (conta[n] || 0) + 1; const [n, k] = Object.entries(conta).sort((a, b) => b[1] - a[1])[0];
      return { ncm: n, de: 'usado em ' + k + ' de ' + ns.length + ' produtos parecidos' };
    }
    return { ncm: NCM_PADRAO, de: 'é o geral de material elétrico, porque não achei produto parecido. Confira antes de gravar' };
  }

  // ---------- cadastro de cliente ----------
  async function cadastrarCliente(c, outraPessoa) {
    const doc = digitos(c.doc);
    if (doc) { const x = (await procurar('contatos', doc)).find((y) => digitos(y.cnpj) === doc); if (x) return { existe: x, porDoc: true }; }
    const igual = (await procurar('contatos', c.nome)).find((y) => norm(y.value || y.label) === norm(c.nome) && !(doc && digitos(y.cnpj)));
    if (igual && !outraPessoa) return { existe: igual };
    const tipos = (await chamar('GET', '/contatos/tipos')).data || [], cli = tipos.find((t) => t.tipoContato === 'Cliente');
    let r;
    try {
      r = await chamar('POST', '/contatos', { id: '0', nome: c.nome, fantasia: c.fan, codigo: '', tipo: doc.length === 14 ? 'J' : 'F', cnpj: c.doc, cpf_cnpj: c.doc, celular: c.cel, fone: c.tel, email: c.mail, situacao: 'A', indIEDest: '9', ie: '', ieIsento: 'N', orgaoPublico: 'N',
        clienteDesde: new Date().toLocaleDateString('pt-BR'), tiposDeContatos: cli ? String(cli.id) : '', idContatoPessoa: [''], camposCustomizados: [], imagens: null, linhasProduto: null, attachments: [], numero: '', obs: c.obs });
    } catch (e) { throw e.nada ? new Error('O Bling não aceitou o cadastro. ' + e.message) : new Error('Não sei se o cadastro foi salvo. Clique em Gravar de novo: se já existir, eu aviso.'); }
    const id = Number((r && r.data && r.data.id) || (r && r.id)) || Number(((await procurar('contatos', doc || c.nome)).find((y) => norm(y.value || y.label) === norm(c.nome)) || {}).id);
    if (!id) throw new Error('O Bling não confirmou o cadastro. Procure o cliente pelo nome antes de tentar de novo.');
    return { id: String(id) };
  }

  // Alterar cliente: o Bling recebe o formulário inteiro (contact.helper.js, parseDataToV3), lido de /contatos/listagem/{id}.
  const FORM_CLI = 'nome fantasia codigo tipo cnpj crt clienteDesde indIEDest ie ieIsento rg orgaoEmissor idPais nomePais im cep uf ufExteriorGeral idMunicipio cidade bairro endereco enderecoNro complemento cepCobranca ufCobranca ufExteriorCobranca idMunicipioCobranca cidadeCobranca bairroCobranca enderecoCobranca enderecoNroCobranca complementoCobranca contatos fone fax celular operadora email email_nfe site skype proxVisita aliqCargaMedia estadoCivil profissao sexo dataNascimento naturalidade nomePai cpfPai nomeMae cpfMae situacao idVendedor nomeVendedor idOperacaoFiscal operacaoFiscal indFinalNfse inscricaoSuframa idSegmentoCliente limiteCredito condicao idCategoria obs'.split(' ');
  const CLI_BLING = { nome: 'nome', fan: 'fantasia', end: 'endereco', num: 'enderecoNro', comp: 'complemento', bai: 'bairro', tel: 'fone', cel: 'celular', mail: 'email', obs: 'obs' };
  const CLI_NOMES = { nome: 'nome', fan: 'nome fantasia', end: 'endereço', num: 'número', comp: 'complemento', bai: 'bairro', tel: 'telefone', cel: 'celular', mail: 'e-mail', obs: 'observação' };
  async function lerContato(id) { const d = (await chamar('GET', '/contatos/listagem/' + encodeURIComponent(id))).data; if (!d || String(d.id) !== String(id)) throw new Error('O Bling não abriu o cadastro do cliente.'); return d; }
  function travaCliente(d) {
    const tem = (l) => Array.isArray(l) && l.length > 0, tipo = (n) => (d.tiposContato || []).some((x) => x.selected && x.descricao === n);
    if (norm(d.nome) === 'CONSUMIDOR FINAL') return 'é o Consumidor Final, usado em todas as vendas'; if (d.situacao === 'E') return 'está excluído'; if (d.tipo === 'E') return 'é de fora do Brasil'; if (tipo('Vendedor')) return 'é um vendedor';
    if (tem(d.contatosPessoa)) return 'tem outras pessoas de contato'; if (tem(d.camposCustomizados)) return 'tem campos personalizados'; if (tem(d.linhaProduto)) return 'tem linhas de produto'; return '';
  }
  function corpoCliente(cru, mud) {
    const b = { id: String(cru.id) }; for (const k of FORM_CLI) b[k] = cru[k] == null ? '' : cru[k];
    b.idUsuarioVendedor = cru.idUsuario || ''; if (/^\d{8}$/.test(b.cep)) b.cep = b.cep.replace(/(\d{5})/, '$1-'); if (!Number(b.idSegmentoCliente)) b.idSegmentoCliente = '';
    b.tiposDeContatos = (cru.tiposContato || []).filter((x) => x.selected && x.descricao !== 'Padrao').map((x) => x.id).join(',');
    Object.assign(b, mud); return { ...b, ieIsento: b.ieIsento || 'N', orgaoPublico: cru.orgaoPublico || 'N', cpf_cnpj: b.cnpj, numero: b.enderecoNro, idContatoPessoa: [''], camposCustomizados: [], imagens: null, linhasProduto: null, attachments: [] };
  }
  async function alterarCliente(novo, velho) {
    const mud = {}; for (const k in CLI_BLING) if (novo[k] !== velho[k]) mud[CLI_BLING[k]] = novo[k];
    if (!Object.keys(mud).length) return { igual: true };
    const cru = await lerContato(novo.id), trava = travaCliente(cru); if (trava) throw new Error('Este cadastro ' + trava + '. Altere em Clientes no Bling.');
    for (const k in CLI_BLING) if (texto(cru[CLI_BLING[k]]) !== velho[k]) throw new Error('Este cliente foi mudado no Bling por outra pessoa agora há pouco. Volte para Consulta e abra de novo.');
    try { await chamar('PUT', '/contatos/' + novo.id, corpoCliente(cru, mud)); } catch (e) { throw new Error(e.nada ? 'O Bling não aceitou a mudança. ' + e.message : 'O Bling não confirmou. Volte para Consulta e confira o cliente antes de tentar de novo.'); }
    const dep = await lerContato(novo.id), IG = /^(dataAlteracao|dataValidacao|nomeUsuario|idUser|i18n|fone_unmasked|celular_unmasked)$/, v = (x) => (x && typeof x === 'object' ? emOrdem(x) : /^\s*0?$/.test(String(x ?? '')) ? '' : String(x).replace(/^(\d{5})-(\d{3})$/, '$1$2'));
    const so = (k, x) => (/^(tel|cel)$/.test(k) ? digitos(x) : texto(x));
    return { outros: Object.keys(cru).filter((k) => !IG.test(k) && !(k in mud) && v(cru[k]) !== v(dep[k])), fora: Object.keys(CLI_BLING).filter((k) => CLI_BLING[k] in mud && so(k, dep[CLI_BLING[k]]) !== so(k, novo[k])).map((k) => CLI_NOMES[k]) };
  }

  // ================= tela =================
  const DESENHOS = { doc: 'M6 2h9l4 4v16H6zM9 11h7M9 15h7', mais: 'M12 4v16M4 12h16', lapis: 'M4 20l1-5L16 4l4 4L9 19z', xis: 'M5 5l14 14M19 5L5 19', cima: 'M12 20V4M5 11l7-7 7 7', esq: 'M20 12H4M11 5l-7 7 7 7', dir: 'M4 12h16M13 5l7 7-7 7', baixo: 'M12 4v16M5 13l7 7 7-7', disco: 'M4 4h13l3 3v13H4zM8 4v5h7V4M8 20v-6h8v6', porta: 'M4 21V3h10v18M4 21h16M18 8l3 4-3 4M21 12h-8', lupa: 'M10 3a7 7 0 100 14 7 7 0 000-14M15 15l6 6', imp: 'M7 8V3h10v5M5 8h14v9H5zM8 14h8v7H8z', caixa: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10', pes: 'M12 3a4 4 0 100 8 4 4 0 000-8M4 21c0-5 4-7 8-7s8 2 8 7', graf: 'M4 20V10M10 20V4M16 20v-7M3 20h18', cad: 'M4 5h16v14H4zM8 10h8M8 14h5', conf: 'M4 12l5 6L20 6' };
  const ic = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${DESENHOS[n]}"/></svg>`;
  // todo texto que vem do Bling ou da pessoa passa por aqui antes de ir para a página
  const esc = (s) => String(s ?? '').replace(/[&<>"'`]/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const br = (v, d = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }), rs = (c) => br(c / 100), qt = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 4 });
  const LEMBRA = 'tm-vendedor';
  // página do Bling para o que não tem tela própria aqui. Preenchido só com endereços conferidos no menu do Bling
  const PAGINA = { 'Fechar o Caixa': 'controle.caixa.php', 'Movimento Geral': 'vendas.php#list', 'Relatórios de Vendas': 'relatorios.php?id=3&nome=Vendas', 'Cupons Fiscais Emitidos': 'nfces.php', 'Entrada de Produtos': 'notas.entrada.php#list', 'Inventário do Estoque': 'estoque.conferencias.php#list',
    'Funcionários': 'funcionarios.php#list', Fornecedores: 'contatos.php#list', Filial: 'empresa.php', 'Notas no Bling': 'notas.fiscais.php#list' };

  let casa = null, raiz = null; // elemento na página e a parte isolada do estilo do Bling
  const $ = (s) => raiz.querySelector(s);
  let tela = '', modo = 'consulta', aba = 0, cur = null, base = null, ocupado = false, pedido = 0;
  const L = { // o que as setas percorrem em cada tela
    orc: { l: [], i: -1, pag: 0, mais: true, atual: null }, prod: { l: [], i: -1, pag: -1, mais: true, atual: null, termo: '' }, cli: { l: [], i: -1, atual: null }, nf: { l: [], i: -1, atual: null },
  };
  const MENUS = {
    Movimento: [['Caixa Compartilhado', 'caixa'], ['Orçamento', 'doc', () => ir('orc')], ['Procurar Orçamento', 'lupa', () => { ir('orc'); if (tela === 'orc' && modo === 'consulta') esperaLivre(() => procOrc()); }], ['Fechar o Caixa', 'conf'], 0, ['Captação de Movimento', 'caixa', 0, 1], ['Baixar Captação', 'caixa', 0, 1], 0, ['Movimento Geral', 'graf'], ['Relatórios de Vendas', 'graf'], 0, ['Cupons Fiscais Emitidos', 'doc']],
    Produtos: [['Cadastro de Produtos', 'caixa', () => ir('prod')], ['Grupos de Produtos', 'cad'], 0, ['Entrada de Produtos', 'baixo'], ['Saída de Produtos', 'cima', 0, 1], 0, ['Corrigir Preços-Manual', 'lapis'], ['Importar Dados Produtos', 'baixo', 0, 1], 0, ['Verificar Validade Promoções', 'conf', 0, 1], ['Inventário do Estoque', 'graf'], ['Estabelecer Saldo Mínimo', 'conf', 0, 1], ['Etiquetas Avulsas', 'cad'], 0, ['Pesquisa de Produtos', 'lupa', () => pesquisa('')]],
    Financeiro: [['Contas a Receber', 'doc', 0, 1], ['Contas Recebidas', 'doc', 0, 1], 0, ['Contas a Pagar', 'doc', 0, 1], ['Contas Pagas', 'doc', 0, 1]],
    Cadastros: [['Clientes', 'pes', () => ir('cli')], ['Funcionários', 'pes'], ['Fornecedores', 'caixa'], ['Filial', 'cad'], ['Formas de Pagamento', 'cad'], ['Fabricantes', 'caixa']],
    'Usuário': [['Licenciado', 'cad'], ['Manutenção', 'lapis'], 0, ['Entrar com Novo Usuário', 'pes'], 0, ['Cadastrar Usuários', 'pes'], ['Grupos', 'pes'], ['Opções de Acesso', 'conf'], 0, ['Expediente', 'cad']],
    Fiscal: [['Natureza de Operação', 'cad'], ['Estados e ICMS', 'cad'], ['Difal', 'cad'], ['Transportadores', 'caixa'], ['Condições de Pagamento', 'cad'], ['Tabela IBGE', 'cad'], ['Tabela MVA', 'cad'], ['Emitir NFE', 'doc', () => ir('nf')], 0, ['Notas no Bling', 'doc']],
  };

  // a primeira abertura da tela ainda está buscando: a janela abre assim que ela terminar
  const esperaLivre = (f, n = 0) => { if (!ocupado) f(); else if (n < 200) setTimeout(() => esperaLivre(f, n + 1), 100); };
  let tA;
  function avisa(t, erro) {
    const a = $('#aviso'), d = [...raiz.querySelectorAll('dialog[open]')].pop(); (d || $('.app')).append(a); // por cima da janela aberta
    clearTimeout(tA); a.className = 'aviso' + (erro ? ' erro' : ''); a.setAttribute('role', erro ? 'alert' : 'status'); a.textContent = t; a.hidden = !t;
    if (erro) { const b = document.createElement('button'); b.textContent = 'Ok'; b.onclick = () => { a.hidden = true; }; a.append(b); } else tA = setTimeout(() => { a.hidden = true; }, 4500);
  }
  function pergunta(t, p, sim, f, nao = 'Não') {
    const d = $('#perg'); d.innerHTML = `<div class="perg" style="display:block"><h2>${esc(t)}</h2><p>${esc(p)}</p><div><button id="nao">${esc(nao)}</button><button class="sim" id="sim">${esc(sim)}</button></div></div>`;
    d.showModal(); $('#nao').onclick = () => d.close(); $('#sim').onclick = () => { d.close(); f(); };
  }
  // trava a tela enquanto o Bling responde: clique repetido não grava duas vezes
  async function comEspera(msg, f) {
    if (ocupado) return undefined; ocupado = true;
    const e = document.createElement('div'); e.className = 'espera'; e.innerHTML = `<b role="status">${esc(msg)}</b>`; $('.app').append(e); $('#main').inert = true; $('#menu').inert = true;
    try { return await f(); } catch (x) { avisa(x.message || 'O Bling não respondeu.', true); return undefined; } finally { ocupado = false; e.remove(); $('#main').inert = false; $('#menu').inert = false; }
  }

  let abertoPor = null;
  function abre(b, itens) {
    fecha(); abertoPor = b; b.setAttribute('aria-expanded', 'true'); const l = $('#lista');
    l.innerHTML = itens.map((m, k) => (m ? `<button data-k="${k}" ${m[3] ? 'disabled' : ''}>${ic(m[1])}${esc(m[0])}</button>` : '<hr>')).join(''); l.hidden = false;
    const r = b.getBoundingClientRect(); l.style.top = r.bottom + 'px'; l.style.left = Math.max(4, Math.min(r.left, innerWidth - l.offsetWidth - 8)) + 'px';
    l.onclick = (e) => { const x = e.target.closest('button'); if (!x || x.disabled) return; const m = itens[x.dataset.k]; fecha(); if (m[2]) m[2](); else naoTem(m[0]); };
  }
  function naoTem(nome) {
    const p = PAGINA[nome]; if (!p) { avisa(nome + ' ainda não tem tela aqui.'); return; }
    window.open('/' + p, '_blank', 'noopener');
  }
  function fecha() { $('#lista').hidden = true; if (abertoPor) abertoPor.setAttribute('aria-expanded', 'false'); abertoPor = null; }
  const largar = (f) => pergunta('Sair sem gravar?', 'O que você digitou será perdido.', 'Sair', () => { modo = 'consulta'; cur = base = null; f(); }, 'Continuar');

  function ir(t) {
    if (ocupado) return; if (modo !== 'consulta') { largar(() => ir(t)); return; }
    if (tela === t) return; tela = t; aba = 0; desenha();
    if (t && !L[t].atual) primeiraVez(t);
  }
  async function primeiraVez(t) {
    if (t === 'orc') { lerVendedores().then(() => { if (tela === 'orc' && modo === 'consulta') desenha(); }, () => {}); await comEspera('Buscando os orçamentos no Bling…', async () => { await maisOrc(); L.orc.i = L.orc.l.length - 1; await mostra(); }); }
    if (t === 'nf') await comEspera('Buscando as notas no Bling…', async () => { await maisNotas(); await mostra(); });
    if (t === 'prod') await comEspera('Buscando os produtos no Bling…', async () => { await maisProd(); if (L.prod.l.length) { L.prod.i = 0; await mostra(); } });
  }
  // propostas: a lista vem da mais nova para a mais antiga; aqui fica como no papel, a última é a mais nova
  async function maisOrc() { const o = L.orc; if (!o.mais) return 0; const l = await listarPropostas(o.pag + 1), novos = l.filter((x) => !o.l.some((y) => y.id === x.id)); o.pag++; o.mais = l.length >= 100; o.l = novos.concat(o.l).sort((a, b) => Number(a.no) - Number(b.no)); return novos.length; }
  async function maisProd() { const o = L.prod; if (!o.mais) return 0; const r = await listarProdutos(o.termo, o.pag + 1), novos = r.l.filter((x) => !o.l.some((y) => y.id === x.id)); o.pag++; o.mais = r.mais; o.l.push(...novos); return novos.length; }
  async function produtoComEstoque(id) { const [d, q] = await Promise.all([lerProduto(id), prazo(detalhes(id), 5000).catch(() => null)]); return { ...paraTela(d), e: q ? q.e : null }; }
  // abre o registro marcado pelas setas ou pela pesquisa; resposta atrasada de outro registro é ignorada
  async function mostra() {
    const t = tela, o = L[t], x = o.l[o.i]; if (!x) { desenha(); return; }
    const meu = ++pedido, r = t === 'orc' ? await lerProposta(x.id) : t === 'prod' ? await produtoComEstoque(x.id) : t === 'nf' ? await lerNota(x.id) : clienteTela(await lerCliente(x.id));
    if (meu !== pedido || tela !== t) return;
    if (t === 'orc' && !r.cli.nome) r.cli.nome = x.nome;
    o.atual = r; if (modo === 'consulta') desenha();
  }
  async function anda(a) {
    const o = L[tela]; if (!o.l.length) return;
    await comEspera('Buscando no Bling…', async () => {
      let v = a === 'prim' ? 0 : a === 'ult' ? o.l.length - 1 : o.i + (a === 'ant' ? -1 : 1);
      if (v < 0) { const n = tela === 'orc' ? await maisOrc() : 0; if (!n) { avisa(tela === 'nf' ? 'Notas mais antigas estão em Notas no Bling.' : 'Este é o primeiro.'); return; } v = n - 1; }
      if (v >= o.l.length) { const n = tela === 'prod' ? await maisProd() : 0; if (!n) { avisa('Este é o último.'); return; } }
      if (v === o.i && a !== 'prim' && a !== 'ult') return;
      o.i = v; await mostra();
    });
  }

  function barra() {
    const ed = modo !== 'consulta', tem = !!L[tela].atual;
    const b = (a, n, ico, off, c = '') => `<button data-a="${a}" class="${c}" ${off ? 'disabled' : ''}>${ic(ico)}${n}</button>`, s = (a, n, ico) => `<button class="s" data-a="${a}" aria-label="${n}" title="${n}" ${ed || !tem ? 'disabled' : ''}>${ic(ico)}</button>`;
    return `<div class="bot">${b('consulta', 'Consulta', 'cad', !ed, ed ? '' : 'on')}${b('inclusao', 'Inclusão', 'mais', ed, modo === 'inclusao' ? 'on' : '')}${b('alteracao', 'Alteração', 'lapis', ed || !tem, modo === 'alteracao' ? 'on' : '')}${b('exclusao', 'Exclusão', 'xis', ed || !tem)}${s('prim', 'Primeiro', 'cima')}${s('ant', 'Anterior', 'esq')}${s('prox', 'Próximo', 'dir')}${s('ult', 'Último', 'baixo')}${b('gravar', 'Gravar', 'disco', !ed, 'g')}${tela === 'orc' ? b('procorc', 'Procurar', 'lupa', ed) : tela === 'prod' ? b('copiaprod', 'Copiar', 'cad', ed || !tem) : ''}${b('sair', 'Sair', 'porta')}</div>`;
  }
  const titulo = (t, m = []) => `<div class="tt"><h1>${t}</h1>${m.map((x) => `<button data-j="${x}" aria-expanded="false">${x}</button>`).join('')}<button class="x" data-a="sair" aria-label="Fechar">×</button></div>`;
  const campo = (id, n, v, w, ro = 1, x = '', mais = '') => `<label class="c ${x}" style="flex:${w}">${n}<input id="${id}" value="${esc(v)}" ${ro ? 'readonly' : ''} ${mais} autocomplete="off"></label>`;
  const abas = (l) => `<div class="abas" role="tablist">${l.map((n, k) => `<button role="tab" data-t="${k}" aria-selected="${k === aba}">${n}</button>`).join('')}</div>`;
  function desenha() {
    fecha(); const m = $('#main');
    if (!tela) { m.innerHTML = '<div class="casa"><i></i><b>América Comercial Elétrica</b><p>Escolha no menu acima para começar.</p></div>'; return; }
    m.innerHTML = { orc: orcTela, prod: prodTela, cli: cliTela, nf: nfTela }[tela]();
  }

  // ---------- Orçamento Balcão ----------
  const listaVend = []; // nomes já lidos, para desenhar sem esperar
  function orcTela() {
    const o = cur || L.orc.atual || { no: '', data: '', ven: {}, cli: {}, ac: '', cond: '', val: '', obs: '', ent: 0, it: [] }, ed = modo !== 'consulta', t = contas(o);
    const vs = listaVend.some((v) => v.id === o.ven.id) || !o.ven.id ? listaVend : [...listaVend, { id: o.ven.id, nome: o.ven.nome || 'Vendedor ' + o.ven.id }];
    const corpo = [() => `${ed ? `<div class="lanca lin" id="lanca">${campo('lp', 'Produto (código ou nome)', '', '1 1 260px', 0)}<button class="lupa" data-a="procprod" aria-label="Pesquisar produtos">${ic('lupa')}Procurar</button>${campo('lq', 'Qtd.', '1', '0 1 90px', 0, '', 'inputmode="decimal"')}${campo('lt', 'Tabela', '', '0 1 110px')}${campo('ld', 'Desc. %', '0', '0 1 90px', 0, '', 'inputmode="decimal"')}${campo('lc', 'Cobrado', '', '0 1 110px', 0, '', 'inputmode="decimal"')}${campo('lz', 'Prazo', 'Imediato', '0 1 130px', 0, '', 'maxlength="40"')}<button class="ok" data-a="lancar">${ic('conf')}Colocar</button><span class="est" id="est" role="status"></span></div>` : ''}
<div class="grade"><table><thead><tr><th class="n">Item<th>Código<th>Descrição do Item<th class="n">Qtd.<th>Un.<th class="n">Tabela<th class="n d">Desc.%<th class="n">Cobrado<th class="n">Total<th>Prazo${ed ? '<th>' : ''}</thead><tbody>${o.it.map((x, k) => `<tr><td class="n">${k + 1}<td>${esc(x.c)}<td>${esc(x.n)}<td class="n">${qt(x.q)}<td>${esc(x.un)}<td class="n">${rs(x.p)}<td class="n ${x.v > x.p ? 'ac' : 'd'}">${x.v > x.p ? '+' + br(-descDe(x.p, x.v)) + ' acima' : br(descDe(x.p, x.v))}<td class="n">${rs(cob(x))}<td class="n t">${rs(tot(x))}<td>${esc(x.z)}${ed ? `<td><button data-r="${k}" aria-label="Tirar ${esc(x.n)}">Tirar</button>` : ''}`).join('')}</tbody></table>${o.it.length || !ed ? '' : '<p class="vazio">Nenhum produto ainda. Digite o código ou o nome acima e aperte Enter.</p>'}</div>`,
    () => `<div class="lin">${campo('ocli', 'Cliente', o.cli.nome || (ed ? 'Consumidor Final' : ''), '1 1 320px')}${ed ? `<button class="lupa" data-a="proccli">${ic('pes')}Procurar cliente</button>${o.cli.id ? '<button class="lupa" data-a="semcli">Consumidor</button>' : ''}` : ''}</div><div class="lin">${campo('ocond', 'Cond. Pagto.', o.cond, '0 1 380px', !ed, '', 'list="conds"')}<datalist id="conds">${['Dinheiro', 'PIX', 'Cartão Débito', 'Cartão Crédito', '28 dias'].map((x) => `<option value="${x}">`).join('')}</datalist>${campo('oval', 'Validade (dias)', o.val, '0 1 160px', !ed)}</div>`,
    () => `<textarea id="oobs" aria-label="Observações" ${ed ? '' : 'readonly'}>${esc(o.obs)}</textarea>`][aba]();
    return titulo('Orçamento Balcão', ['Modo', 'Procurar', 'Imprimir']) + `<div class="corpo"><div class="lin">${campo('ono', 'Número', o.no || (ed ? 'Novo' : ''), '0 1 140px', 1, 'big')}<label class="c big" style="flex:0 1 280px">Atendente<select id="oat" ${ed ? '' : 'disabled'}><option value="">${ed ? 'Escolha' : ''}</option>${vs.map((v) => `<option value="${esc(v.id)}" ${v.id === o.ven.id ? 'selected' : ''}>${esc(v.nome)}</option>`).join('')}</select></label>${campo('oda', 'Data', o.data, '0 1 170px', 1, 'big')}${campo('oac', ed && eConsumidor(o) ? 'Cliente Atendido (pode só digitar o nome)' : 'Cliente Atendido', ed && eConsumidor(o) ? o.ac : atendido(o), '1 1 260px', !(ed && eConsumidor(o)), 'big', 'placeholder="' + (ed ? 'Consumidor Final' : '') + '" maxlength="80"')}${ed ? `<button class="lupa" data-a="proccli">${ic('pes')}Do cadastro</button>` : ''}</div>${abas(['Produtos Vendidos', 'Dados do Cliente', 'Observações'])}${corpo}</div>
<div class="pe"><div class="cx"><small>Entrega Domicílio</small><span>${['Não', 'Sim'].map((n, k) => `<label><input type="radio" name="ent" value="${k}" ${Number(o.ent) === k ? 'checked' : ''} ${ed ? '' : 'disabled'}> ${n}</label>`).join('')}</span></div><div class="cx"><small>Itens</small><b>${o.it.length}</b></div><div class="cx"><small>Volumes</small><b>${qt(o.it.reduce((s, x) => s + x.q, 0))}</b></div><div class="cx"><small>Total Bruto</small><b>${rs(t.bruto)}</b></div><div class="cx"><small>${t.desc < 0 ? 'Acima da tabela' : 'Descontos'}</small><span>${ed ? '<input type="text" id="odesc" aria-label="Desconto em % para todos os itens" placeholder="%" inputmode="decimal"> ' : ''}<b class="${t.desc < 0 ? 'ac' : 'd'}">${t.desc < 0 ? '+' : ''}${br(t.bruto ? Math.abs(t.desc) / t.bruto * 100 : 0)}% &nbsp;${t.desc < 0 ? '+' : ''}${rs(Math.abs(t.desc))}</b></span></div><div class="cx liq"><small>Total Líquido</small><b>${rs(ed || o.difere == null ? t.liq : o.difere)}</b></div></div>${barra()}<div class="st"><span>${{ consulta: 'Consultando', inclusao: 'Incluindo orçamento novo', alteracao: 'Alterando' }[modo]}</span>${o.sit && !ed ? `<span>Situação: ${esc(o.sit)}</span>` : ''}${o.virou && !ed ? '<span>Já virou venda</span>' : ''}${ed && o.geral ? `<span>Tem ${rs(o.geral)} de desconto no total. Digitar um desconto em % troca os dois.</span>` : ''}${!ed && o.difere != null ? '<span>Tem frete, imposto ou outra despesa lançada no Bling.</span>' : ''}<span>F10 Sair</span></div>`;
  }
  let escolhido = null, buscando = 0;
  async function poe(p) { // preço e estoque são sempre os de agora
    if (aba !== 0) { guarda(); aba = 0; desenha(); }
    const meu = ++buscando; escolhido = null; $('#lp').value = p.c || p.n; estoque('Buscando o preço…');
    let d; try { d = await detalhes(p.id); } catch (e) { if (meu === buscando && $('#lp')) { estoque(''); avisa(e.message, true); } return; }
    if (meu !== buscando || !$('#lp')) return;
    escolhido = { ...d, c: d.c || p.c || '' }; $('#lp').value = d.c || d.n; $('#lt').value = $('#lc').value = rs(d.p); $('#ld').value = '0'; // o nome vai na linha de baixo
    estoque(d.n + '. ' + (d.e == null ? 'O Bling não mostrou o estoque.' : d.e > 0 ? 'Estoque: ' + qt(d.e) + ' ' + d.un : 'Sem estoque no Bling (' + qt(d.e) + ').'), d.e != null && d.e <= 0);
    $('#lq').focus(); $('#lq').select();
  }
  function estoque(t, falta) { const e = $('#est'); if (e) { e.textContent = t; e.className = 'est' + (falta ? ' falta' : ''); } }
  const digitado = () => $('#lp').value.trim(), valeEscolhido = () => escolhido && (digitado() === escolhido.c || digitado() === escolhido.n);
  async function achaProd() {
    const v = digitado(); if (!v) { pesquisa(''); return; } if (valeEscolhido()) { $('#lq').focus(); $('#lq').select(); return; }
    const meu = ++buscando; estoque('Procurando…');
    let l; try { l = await procurar('produtos', v, { apenasVenda: 'S' }); } catch (e) { if (meu === buscando) { estoque(''); avisa(e.message, true); } return; }
    if (meu !== buscando || !$('#lp') || digitado() !== v) return; estoque('');
    const exato = l.filter((x) => norm(x.codigo) === norm(v)), leitor = /^\d{8,14}$/.test(v) && l.length === 1; // código de barras vem do leitor
    if (exato.length === 1 || leitor) { const x = exato[0] || l[0]; poe({ id: x.id, c: texto(x.codigo), n: texto(x.nome || x.value) }); } else pesquisa(v);
  }
  function lancar() {
    if (!valeEscolhido()) { achaProd(); return; }
    const q = num($('#lq').value), v = cent(num($('#lc').value));
    if (!(q > 0)) { avisa('Digite a quantidade.', true); return; }
    if (!(escolhido.p > 0)) { avisa('Este produto está sem preço no Bling. Coloque o preço no cadastro antes.', true); return; }
    if (!(v > 0)) { avisa('Confira o preço cobrado.', true); $('#lc').focus(); return; }
    guarda(); cur.it.push({ id: escolhido.id, c: escolhido.c, n: escolhido.n, un: escolhido.un, q, p: escolhido.p, v, z: $('#lz').value.trim(), det: '' }); escolhido = null; buscando++; desenha(); $('#lp').focus();
    const g = $('.grade'); g.scrollTop = g.scrollHeight;
  }

  // ---------- Cadastro de Produtos ----------
  const NOME_CAMPO = { n: 'Nome', c: 'Código', gtin: 'Código de barras', marca: 'Fabricante', un: 'Unidade', emb: 'Embalagem', p: 'Venda', ncm: 'NCM', cest: 'CEST', ori: 'Origem', pb: 'Peso bruto', pl: 'Peso líquido', min: 'Estoque mínimo', max: 'Estoque máximo', loc: 'Localização', sit: 'Situação' };
  const diferencas = (a, b) => Object.keys(NOME_CAMPO).filter((k) => a[k] !== b[k]).map((k) => { const m = (v) => (k === 'p' ? rs(v) : k === 'ncm' ? fmtNcm(v) || v : typeof v === 'number' ? qt(v) : v) || 'vazio'; return NOME_CAMPO[k] + ': de ' + m(b[k]) + ' para ' + m(a[k]); });
  const mb = (x) => (x.cu > 0 ? (x.p / x.cu - 1) * 100 : null);
  const rad = (id, t, l, v, ro, c = '') => `<fieldset class="${c}"><legend>${t}</legend>${l.map(([k, n]) => `<label><input type="radio" name="${id}" value="${k}" ${String(v) === k ? 'checked' : ''} ${ro ? 'disabled' : ''}>${n}</label>`).join('')}</fieldset>`;
  const ORIGEM = [['0', '0-Nacional'], ['1', '1-Importado - Importação Direta'], ['2', '2-Importado - Comprado no Mercado Interno']];
  function prodTela() {
    const x = cur || L.prod.atual || { ...VAZIO, un: '' }, ro = modo === 'consulta', m = mb(x), f = (k, n, w, v = x[k], r = ro, c = '', a = '') => campo('q_' + k, n, v, w, r, c, a);
    const org = ORIGEM.some(([k]) => k === x.ori) ? ORIGEM : [...ORIGEM, [x.ori, x.ori + '-Outra origem']], num2 = 'inputmode="decimal"';
    const temNcm = digitos(x.ncm).length === 8, pronto = x.id || !ro ? `<div class="pronto ${temNcm ? 'sim' : ''}" role="status"><b>${temNcm ? 'Pronto para a nota' : 'Falta o NCM'}</b><span>${temNcm ? 'NCM preenchido.' : 'Sem ele a nota não sai.'}</span>${temNcm ? '' : `<button class="lupa" data-a="sugncm">${ic('lupa')}Sugerir um NCM</button>`}</div>` : '';
    const alt = (x.alt || []).length ? `<div class="grade"><table><thead><tr><th>Fornecedor<th>Código no fornecedor</thead><tbody>${x.alt.map((y) => `<tr><td>${esc(y.n)}<td>${esc(y.c)}`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum fornecedor neste produto.</p>';
    const nfe = `<div class="lin">${f('ncm', 'Classificação Fiscal/NCM', '0 1 190px', fmtNcm(x.ncm) || x.ncm)}${f('cest', 'CEST', '0 1 120px')}${f('un', 'Unidade p/NFE', '0 1 120px')}${f('pb', 'Peso Bruto', '0 1 120px', br(x.pb, 3), ro, '', num2)}${f('pl', 'Peso Líquido', '0 1 120px', br(x.pl, 3), ro, '', num2)}</div><div class="duo"><div>${rad('q_ori', 'Origem', org, x.ori, ro, 'col')}</div><div class="sit"><label>Estoque mínimo<input id="q_min" value="${qt(x.min)}" ${ro ? 'readonly' : ''} ${num2}></label><label>Estoque máximo<input id="q_max" value="${qt(x.max)}" ${ro ? 'readonly' : ''} ${num2}></label><label>Localização<input id="q_loc" value="${esc(x.loc)}" ${ro ? 'readonly' : ''} style="width:150px"></label></div><div><b class="rot">Posição de Estoque</b><div class="grade" style="min-height:90px"><table><thead><tr><th>Filial<th class="n">Estoque<th class="n">Mínimo</thead><tbody>${x.id ? `<tr><td>001<td class="n e">${x.e == null ? '' : qt(x.e)}<td class="n">${qt(x.min)}` : ''}</tbody></table></div></div></div>`;
    return titulo('Cadastro de Produtos', ['Modo', 'Procurar']) + `<div class="corpo prod"><div class="abas"><button aria-selected="true" class="pri">Detalhes do Produto</button><button data-a="procurarprod" class="pri" ${ro ? '' : 'disabled'}>Procurar</button></div><div class="lin">${f('c', 'Produto', '0 1 190px', x.c, ro, 'big')}${f('n', 'Nome', '3 1 340px', x.n, ro, '', 'maxlength="120"')}${f('gtin', 'Cod.Barras', '1 1 180px', x.gtin, ro, 'bar')}</div><div class="lin">${f('grupo', 'Grupo', '1 1 200px', x.grupo, 1)}${f('marca', 'Fabricante', '2 1 260px')}${f('emb', 'Embalagem Fábrica', '0 1 160px', qt(x.emb), ro, '', num2)}${rad('q_sit', 'Situação', [['A', 'Ativo'], ['I', 'Inativo']], x.sit, ro || modo === 'inclusao')}</div><div class="lin preco">${f('cu', 'Custo', '0 1 130px', x.cu ? rs(x.cu) : '', 1)}${campo('q_mb', 'MB %', m == null ? '' : br(m, 3), '0 1 120px', ro || m == null, '', num2)}${f('p', 'Venda', '0 1 150px', rs(x.p), ro, 'big', num2)}<span class="ult">${x.cu ? (x.forn ? 'Custo do fornecedor ' + esc(x.forn) : '') : x.id ? 'Este produto está sem custo no Bling.' : ''}</span></div>${abas(['Informações para NFE', 'Informações RT', 'Códigos Alternativos', 'Compras'])}${[nfe + pronto, '<p class="vazio">No Bling, CST IBS/CBS e cClassTrib ficam na natureza de operação, não no produto.</p>', alt, '<p class="vazio">Ainda não ligada. Veja em Produtos, Entrada de Produtos.</p>'][aba]}</div>${barra()}`;
  }
  const lerLivre = (id) => { const e = $('#q_' + id); return e && e.value !== e.defaultValue ? e.value.trim() : undefined; }; // campo não mexido fica como o Bling mandou
  function guardaProd() {
    for (const k of ['n', 'c', 'gtin', 'marca', 'un', 'loc']) { const v = lerLivre(k); if (v !== undefined) cur[k] = v; }
    for (const k of ['ncm', 'cest']) { const v = lerLivre(k); if (v !== undefined) cur[k] = digitos(v); }
    for (const k of ['emb', 'pb', 'pl', 'min', 'max']) { const v = lerLivre(k); if (v !== undefined) cur[k] = v ? num(v) : 0; }
    const p = lerLivre('p'); if (p !== undefined) cur.p = p ? cent(num(p)) : 0;
    for (const e of raiz.querySelectorAll('[name^=q_]:checked')) cur[e.name.slice(2)] = e.value;
  }
  const gtinCerto = (g) => /^(\d{8}|\d{12,14})$/.test(g) && (10 - [...g].reverse().slice(1).reduce((s, d, i) => s + Number(d) * (i % 2 ? 1 : 3), 0) % 10) % 10 === Number(g.slice(-1));
  function problemaProd(x) {
    if (!x.n) return ['Digite o nome do produto.', '#q_n']; if (!x.c) return ['Digite o código do produto.', '#q_c'];
    if (!(x.p > 0)) return ['Digite o preço de venda.', '#q_p']; if (!x.un) return ['Digite a unidade, por exemplo PC ou MT.', '#q_un'];
    if (x.ncm && x.ncm.length !== 8) return ['O NCM precisa ter 8 números.', '#q_ncm']; if (x.cest && x.cest.length !== 7) return ['O CEST precisa ter 7 números.', '#q_cest'];
    if (x.gtin && (!base || x.gtin !== base.gtin) && !gtinCerto(x.gtin)) return ['O código de barras não confere. Passe o leitor de novo ou deixe vazio.', '#q_gtin'];
    for (const k of ['emb', 'pb', 'pl', 'min', 'max']) if (!(x[k] >= 0)) return ['Confira os números digitados.', '#q_' + k];
    return null;
  }

  // ---------- Cadastro de Clientes ----------
  const clienteTela = (d) => ({ id: String(d.id), cod: texto(d.codigo), nome: texto(d.nome), fan: texto(d.fantasia), end: texto(d.endereco), num: texto(d.numero), comp: texto(d.complemento), bai: texto(d.bairro), cid: texto(d.cidade), uf: texto(d.uf), cep: texto(d.cep), ie: texto(d.ie || d.rg), doc: texto(d.cpf_cnpj), nasc: dataBr(/^0000/.test(d.dataNascimento) ? '' : d.dataNascimento), tel: texto(d.fone), cel: texto(d.celular), mail: texto(d.email), obs: texto(d.obs) });
  const LINHAS = [[['end', 'Endereço', '3 1 300px'], ['num', 'Nº', '0 1 100px'], ['comp', 'Complemento', '1 1 150px']], [['bai', 'Bairro', '1 1 200px'], ['cid', 'Cidade', '1 1 220px'], ['uf', 'UF', '0 1 70px'], ['cep', 'CEP', '0 1 130px']], [['ie', 'RG/IE', '1 1 160px'], ['doc', 'CPF/CNPJ', '1 1 200px'], ['nasc', 'Data Nasc.', '0 1 150px']], [['tel', 'Telefone', '1 1 150px'], ['cel', 'Celular', '1 1 150px'], ['mail', 'E-Mail', '2 1 240px']], [['obs', 'Obs.', '1 1 100%']]];
  const CLI_GRAVA = ['nome', 'fan', 'doc', 'tel', 'cel', 'mail', 'obs']; // o que o cadastro novo manda para o Bling
  const grava = () => (modo === 'alteracao' ? Object.keys(CLI_BLING) : CLI_GRAVA);
  function cliTela() {
    const c = cur || L.cli.atual || {}, ed = modo !== 'consulta', ro = (k) => !(ed && grava().includes(k));
    return titulo('Cadastro de Clientes', ['Modo', 'Procurar']) + `<div class="corpo"><div class="lin">${campo('k_cod', 'Cliente', c.cod, '0 1 120px')}${campo('k_nome', 'Nome', c.nome, '2 1 300px', ro('nome'))}${campo('k_fan', 'Nome Fantasia', c.fan, '1 1 220px', ro('fan'))}</div>${abas(['Dados Básicos'])}${c.id || ed ? LINHAS.map((l) => `<div class="lin">${l.map(([k, n, w]) => campo('k_' + k, n, c[k], w, ro(k))).join('')}</div>`).join('') : `<p class="vazio">Procure o cliente pelo nome, CPF ou CNPJ.</p><div><button class="lupa" data-a="procurarcli">${ic('pes')}Procurar cliente</button></div>`}</div>${barra()}`;
  }
  const docCerto = (s) => {
    const n = digitos(s); if (/^(\d)\1+$/.test(n)) return false;
    const dv = (b, p) => { const r = [...b].reduce((t, d, i) => t + Number(d) * p[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
    if (n.length === 11) { const a = dv(n.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]); return n.slice(9) === '' + a + dv(n.slice(0, 9) + a, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]); }
    if (n.length === 14) { const p = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], a = dv(n.slice(0, 12), p.slice(1)); return n.slice(12) === '' + a + dv(n.slice(0, 12) + a, p); }
    return false;
  };

  // ---------- Emitir Nota Fiscal ----------
  const faltaCli = (c) => [[!c.id, 'cliente do cadastro'], [c.id && !docCerto(c.doc), 'CPF ou CNPJ'], [c.id && !(c.end && c.bai), 'endereço'], [c.id && !(c.cid && c.uf), 'cidade'], [c.id && digitos(c.cep).length !== 8, 'CEP']].filter((x) => x[0]).map((x) => x[1]);
  const diasCertos = (t) => /^\s*\d{1,3}(\s*[\s,/]\s*\d{1,3}){0,11}\s*$/.test(t);
  function confNota(n) {
    const f = faltaCli(n.cli), s = n.it.findIndex((x) => digitos(x.ncm).length !== 8);
    return [[!f.length, f.length ? 'Destinatário: ' + f.join(', ') : 'Cliente do cadastro, com CPF ou CNPJ e endereço'], [s < 0, s < 0 ? 'Todos os produtos têm NCM' : 'Item ' + (s + 1) + ' está sem NCM', s], [!!n.forma && diasCertos(n.dias), n.forma && diasCertos(n.dias) ? 'Pagamento: ' + n.forma : 'Pagamento, na aba Duplicatas']];
  }
  const docBonito = (d) => { const x = digitos(d || ''); return x.length === 14 ? x.replace(/^(..)(...)(...)(....)(..)$/, '$1.$2.$3/$4-$5') : x.length === 11 ? x.replace(/^(...)(...)(...)(..)$/, '$1.$2.$3-$4') : d || ''; };
  const linhaConf = ([k, x]) => `<b class="${k ? 'ok' : 'd'}">${k ? 'Certo' : 'Falta'}</b><span>${esc(x)}</span>`;
  const podeEnviar = (n) => n && [1, 4].includes(n.sit), autorizada = (n) => n && [5, 6, 7].includes(n.sit);
  function nfTela() {
    const ed = modo !== 'consulta', n = ed ? cur : L.nf.atual, o = ed ? n.prop : null, cf = ed ? confNota(n) : [];
    const b = (a, t, i, off, c = '') => `<button data-a="${a}" class="${c}" ${off ? 'disabled' : ''}>${ic(i)}${t}</button>`, s = (a, t, i) => `<button class="s" data-a="${a}" aria-label="${t}" title="${t}" ${ed || !n ? 'disabled' : ''}>${ic(i)}</button>`;
    const topo = `<div class="bot alto">${b('consulta', 'Consulta', 'cad', !ed, ed ? '' : 'on')}${b('inclusao', 'Puxar de um orçamento', 'mais', ed, ed ? 'on' : '')}${s('prim', 'Primeira', 'cima')}${s('ant', 'Anterior', 'esq')}${s('prox', 'Próxima', 'dir')}${s('ult', 'Última', 'baixo')}${b('procnota', 'Procurar', 'lupa', ed)}${b('gravar', 'Gravar', 'disco', !ed, 'g')}${b('sair', 'Sair', 'porta')}</div>`;
    const cab = titulo('Emitir Nota Fiscal') + topo;
    if (!n) return cab + `<div class="corpo"><p class="vazio">Nenhuma nota para mostrar. Clique em Puxar de um orçamento para fazer uma.</p></div>`;
    const it = n.it, t = ed ? contas(o) : null, cfops = ed ? '' : [...new Set(it.map((x) => x.cfop).filter(Boolean))].join(', ');
    const corpo = [() => `<div class="grade"><table><thead><tr><th class="n">Item<th>Código<th>Produto<th>NCM${ed ? '' : '<th>CFOP'}<th class="n">Qtde.<th>Un<th class="n">Unitário<th class="n">Total</thead><tbody>${it.map((x, k) => `<tr><td class="n">${k + 1}<td>${esc(x.c)}<td>${esc(x.n)}<td>${digitos(x.ncm).length === 8 ? esc(fmtNcm(x.ncm)) : '<b class="d">Sem NCM</b>'}${ed ? '' : `<td>${esc(x.cfop)}`}<td class="n">${qt(x.q)}<td>${esc(x.un)}<td class="n">${rs(x.v)}<td class="n t">${rs(ed ? tot(x) : x.t)}`).join('')}</tbody></table></div>`,
      () => (ed ? `<div class="lin"><label class="c" style="flex:0 1 240px">Forma de pagamento<select id="nforma"><option value="">Escolha</option>${FORMAS.map((x) => `<option ${x === n.forma ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${campo('ndias', 'Vencimentos, em dias', n.dias, '0 1 260px', 0, '', 'placeholder="0 à vista, ou 28 56" maxlength="60"')}</div><p class="dica">Escreva 0 para à vista. Para mais de uma parcela, separe os dias com espaço, por exemplo 28 56. O orçamento diz: ${esc(o.cond || 'nada combinado')}.</p>` : n.parc.length ? `<div class="grade"><table><thead><tr><th class="n">Parcela<th>Vencimento<th class="n">Valor</thead><tbody>${n.parc.map((p, k) => `<tr><td class="n">${k + 1}<td>${esc(p.data)}<td class="n t">${rs(p.v)}`).join('')}</tbody></table></div>` : '<p class="vazio">Esta nota não tem parcelas.</p>'),
      () => (ed ? `<p class="dica">Sem frete. Se a nota tiver transportador, faça por Notas no Bling.</p><textarea id="nobs" aria-label="Observações da nota" placeholder="Observações que saem na nota">${esc(n.obs)}</textarea>` : '<p class="vazio">Frete, transportador e observações desta nota estão em Notas no Bling.</p>'),
      () => `<div class="lin nfev">${b('nfcarta', 'Carta de Correção', 'lapis', ed || !autorizada(n), 'lupa')}${b('nfcancela', 'Cancelar a nota', 'xis', ed || !autorizada(n), 'lupa')}${b('nfsit', 'Consultar situação', 'conf', ed, 'lupa')}</div><p class="dica">Carta e cancelamento só acendem depois que a nota é autorizada. Eles abrem a janela do próprio Bling, e nada acontece antes de você confirmar nela.</p>`][aba]();
    const lado = ed ? `<h2>Antes de gravar</h2>${cf.map((c, k) => `<p id="nf${k}">${linhaConf(c)}</p>`).join('')}${cf[1][0] ? '' : `<button class="lupa" data-a="nfncm">${ic('lupa')}Sugerir o NCM</button>`}${n.parecida ? `<p class="alerta">Atenção: já existe a venda ${esc(n.parecida)} para este cliente, com o mesmo valor. Confira se não é a mesma.</p>` : ''}<p class="dica">${n.venda ? 'O pedido de venda ' + esc(n.venda.no) + ' já existe e será usado.' : 'Gravar cria o pedido de venda e a nota no Bling.'} Gravar não envia.</p>`
      : `<h2>${esc(SIT_NF[n.sit] || 'Situação ' + n.sit)}</h2><p class="dica">${podeEnviar(n) ? 'Confira os dados. Enviar abre a janela do Bling, onde você confirma.' : autorizada(n) ? 'Esta nota já foi para a Sefaz.' : ''}</p>${podeEnviar(n) ? `<button class="lupa env" data-a="nfenviar">${ic('conf')}Enviar para a Sefaz</button><button class="lupa" data-a="nfabre">${ic('lapis')}Alterar no Bling</button>` : ''}${n.pdf && autorizada(n) ? `<button class="lupa" data-a="nfdanfe">${ic('imp')}Abrir o DANFE</button>` : ''}`;
    const soma = (k) => it.reduce((x, y) => x + (y[k] || 0), 0), cx = (r, v) => `<div class="cx"><small>${r}</small><b>${v}</b></div>`;
    return cab + `<div class="corpo nf"><div class="lin">${campo('nno', 'Número', ed ? 'Nova' : n.no, '0 1 110px')}${campo('nse', 'Série', ed ? '2' : n.serie, '0 1 60px')}${campo('nda', 'Emissão', ed ? hoje() : dataBr(n.data) + ' ' + n.data.slice(11, 16), '0 1 165px')}${campo('nna', 'Natureza de Operação', ed ? 'Venda (a padrão do Bling)' : cfops ? 'CFOP ' + cfops : '', '0 1 230px')}${campo('nde', 'Destinatário', n.cli.nome || (ed && atendido(o) ? 'Falta escolher: ' + atendido(o) : ''), '1 1 260px')}${campo('ndo', 'CPF/CNPJ', docBonito(n.cli.doc), '0 1 190px')}${ed ? `<button class="lupa" data-a="nfcli">${ic('pes')}Do cadastro</button>` : ''}</div>
<div class="nfd"><div class="nfe">${abas(['Produtos', 'Duplicatas', 'Transportador/Obs', 'Eventos da Nota'])}${corpo}</div><aside aria-label="Conferência da nota">${lado}</aside></div></div>
<div class="pe">${ed ? cx('Orçamento', esc(o.no)) + cx('Itens', it.length) + cx('Total dos Produtos', rs(t.soma)) + cx('Desconto', rs(t.soma - t.liq)) + cx('Impostos', 'O Bling calcula') : cx('ICMS', rs(soma('icms'))) + cx('Frete', rs(n.frete)) + cx('Itens', it.length) + cx('Total dos Produtos', rs(n.prod))}<div class="cx liq"><small>Total da Nota</small><b>${rs(ed ? t.liq : n.total)}</b></div></div><div class="st"><span>${ed ? 'Nota nova, puxada do orçamento ' + esc(o.no) : 'Consultando'}</span><span>F10 Sair</span></div>`;
  }
  async function fazerNota(id) {
    if (ocupado || modo !== 'consulta') return;
    const n = await comEspera('Preparando a nota…', () => preparaNota(id)); if (!n) return;
    tela = 'nf'; aba = 0;
    if (n.nota) { desenha(); await comEspera('Abrindo a nota…', async () => { await maisNotas(n.nota); await mostra(); }); if (L.nf.atual && L.nf.atual.id === n.nota) avisa('Este orçamento já tem esta nota.'); return; }
    modo = 'inclusao'; cur = n; base = null; desenha();
  }
  async function maisNotas(id) {
    const [a, c] = await Promise.all([listarNotas(), listarNotas('&situacao=2').catch(() => [])]), l = a.concat(c.filter((x) => !a.some((y) => y.id === x.id))); if (id && !l.some((x) => x.id === id)) l.push({ id, no: '999999999', nome: '', data: '', sit: 0 });
    l.sort((x, y) => Number(x.no) - Number(y.no)); Object.assign(L.nf, { l, i: id ? l.findIndex((x) => x.id === id) : l.length - 1 });
  }
  const diz = (t) => { const e = $('.espera b'); if (e) e.textContent = t; };
  function gravaNf() {
    const n = cur, k = confNota(n).findIndex((x) => !x[0]); if (k >= 0) { avisa(confNota(n)[k][1] + '. Acerte antes de gravar.', true); if (k === 2) { aba = 1; desenha(); } return; }
    pergunta('Gravar esta nota no Bling?', n.cli.nome + '\nTotal de R$ ' + rs(contas(n.prop).liq) + ', ' + n.forma + '.\n' + (n.venda ? 'Usa o pedido de venda ' + n.venda.no + '.' : 'O Bling cria também um pedido de venda deste orçamento.') + (n.parecida ? '\nAtenção: a venda ' + n.parecida + ' tem o mesmo cliente e o mesmo valor.' : '') + '\nEla ainda não vai para a Sefaz.', 'Gravar', async () => {
      const id = await comEspera('Gravando no Bling…', async () => { try { return await gravarNota(n, diz); } finally { tiraQuadro(); } }); if (!id) return;
      modo = 'consulta'; cur = null; aba = 0; Object.assign(L.nf, { atual: null }); Object.assign(L.orc, { l: [], i: -1, pag: 0, mais: true, atual: null }); desenha();
      await comEspera('Conferindo no Bling…', async () => { await maisNotas(id); await mostra(); }); const a = L.nf.atual; if (a && a.id === id) avisa('Nota ' + a.no + ' gravada. Ainda não foi enviada.');
    }, 'Voltar');
  }
  // envio, cancelamento e carta: quem confirma é a pessoa, dentro da janela do Bling
  async function janelaBling(op, t) {
    const n = L.nf.atual; if (!n) return;
    await comEspera('Abrindo a janela do Bling…', async () => {
      const w = await abreQuadro('/notas.fiscais.php#list', (w) => w.abrirPopupNFe && w.xajax_preValidarXML && w.$ && w.$.history.getCurrent() === 'list'); await espera(1200);
      w.abrirPopupNFe({ idNota: n.id, numero: n.no, nome: n.cli.nome, protocolo: 0, situacao: n.sit, idContato: n.cli.id, dataEmissao: n.data.slice(0, 10) }, op);
      await mostraQuadro(t); diz('Conferindo no Bling…'); await maisNotas(n.id); await mostra();
    });
    const d = L.nf.atual; if (!d || d.id !== n.id) return; if (d.sit === n.sit) avisa('A situação da nota continua: ' + (SIT_NF[d.sit] || d.sit) + '.'); else avisa('Nota ' + d.no + ': ' + (SIT_NF[d.sit] || d.sit) + '.', [4, 9, 11].includes(d.sit));
  }
  async function acaoNf(a) {
    const n = modo === 'consulta' ? L.nf.atual : cur;
    if (a === 'procnota') { escolhe('Procurar Nota', ['Número', 'Data', 'Cliente', 'Situação'], 'Número ou nome', async (t) => { if (!L.nf.l.length) await maisNotas(); return { l: L.nf.l.filter((x) => norm(x.no + ' ' + x.nome).includes(norm(t))).reverse().map((x) => ({ id: x.id, cols: [x.no, dataBr(x.data), x.nome, SIT_NF[x.sit] || ''] })) }; }, (x) => { L.nf.i = L.nf.l.findIndex((y) => y.id === x.id); aba = 0; comEspera('Abrindo a nota…', mostra); }); return; }
    if (!n) return;
    if (a === 'nfcli') { procCli(async (x) => { guarda(); const c = await comEspera('Abrindo o cadastro…', () => lerCliente(x.id).then(clienteTela)); if (c && cur === n) { cur.cli = c; desenha(); } }); return; }
    if (a === 'nfncm') {
      guarda(); const k = n.it.findIndex((x) => digitos(x.ncm).length !== 8), x = n.it[k]; if (!x) return; if (!Number(x.id)) { avisa('Este produto não está no cadastro do Bling.', true); return; }
      const r = await comEspera('Olhando produtos parecidos…', async () => { const d = paraTela(await lerProduto(x.id)); if (d.trava) throw new Error('Este produto ' + d.trava + '. Preencha o NCM no cadastro do Bling e puxe o orçamento de novo.'); return { d, g: await sugerirNcm(x.id, x.n) }; }); if (!r || !r.g || cur !== n) return;
      pergunta('Gravar este NCM no produto?', x.n + '\nNCM ' + fmtNcm(r.g.ncm) + ': ' + r.g.de + '.', 'Gravar', async () => { const f = await comEspera('Gravando no Bling…', () => gravarProduto({ ...r.d, ncm: r.g.ncm }, r.d)); if (!f || cur !== n) return; for (const y of n.it) if (y.id === x.id) y.ncm = r.g.ncm; desenha(); avisa('NCM gravado no cadastro do produto.'); }, 'Voltar'); return;
    }
    if (a === 'nfdanfe') { window.open(n.pdf, '_blank', 'noopener'); return; } if (a === 'nfabre') { window.open('/notas.fiscais.php#edit/' + encodeURIComponent(n.id), '_blank', 'noopener'); return; }
    if (a === 'nfsit') { janelaBling('consultaSituacao', 'Situação da nota ' + n.no); return; } if (a === 'nfcarta') { janelaBling('cartaCorrecao', 'Carta de correção da nota ' + n.no); return; } if (a === 'nfcancela') { janelaBling('cancelamento', 'Cancelar a nota ' + n.no + ', de ' + n.cli.nome); return; }
    if (a === 'nfenviar' && podeEnviar(n)) pergunta('Enviar esta nota de verdade?', n.cli.nome + '\nTotal de R$ ' + rs(n.total) + '.\nVai abrir a janela do Bling. A nota só segue quando você clicar em Enviar nota fiscal. Depois de autorizada, só cancelando.', 'Abrir a janela', () => janelaBling('envio', 'Nota ' + n.no + ', de ' + n.cli.nome + ', total ' + rs(n.total) + '. Quando terminar, clique ao lado.'), 'Voltar');
  }

  function guarda() {
    if (!cur) return; const g = (id, k) => { const e = $('#' + id); if (e) cur[k] = e.value.trim(); };
    if (tela === 'orc') { if (eConsumidor(cur)) g('oac', 'ac'); g('ocond', 'cond'); g('oval', 'val'); g('oobs', 'obs'); const s = $('#oat'); cur.ven = { id: s.value, nome: s.value ? s.selectedOptions[0].textContent : '' }; cur.ent = Number(($('[name=ent]:checked') || { value: 0 }).value); }
    if (tela === 'prod') guardaProd();
    if (tela === 'nf') { g('nforma', 'forma'); g('ndias', 'dias'); g('nobs', 'obs'); }
    if (tela === 'cli') for (const k of grava()) g('k_' + k, k);
  }

  // ---------- pesquisas ----------
  let pqT = '', pqTipo = 'meio', pqOrd = 'n', pqS = 0, pqL = [], pqPag = 0, pqMais = false, pqVez = 0, pqMsg = '';
  function janela(html) { const d = $('#pq'); d.onchange = d.onkeydown = null; d.innerHTML = html; d.showModal(); $('#pqx').onclick = () => d.close(); if ($('#pqs')) $('#pqs').onclick = () => d.close(); return d; }
  const cabeca = (t) => `<div class="tt"><h1>${t}</h1><button class="x" id="pqx" aria-label="Fechar">×</button></div>`;
  function pesquisa(t) {
    if (ocupado) return; pqT = t; pqS = 0; pqL = []; pqMsg = '';
    const radios = (n, tt, l, v) => `<fieldset><legend>${tt}</legend>${l.map(([k, x]) => `<label><input type="radio" name="${n}" value="${k}" ${k === v ? 'checked' : ''}>${x}</label>`).join('')}</fieldset>`;
    const d = janela(`${cabeca('Pesquisar Produtos')}<div class="corpo"><div class="lin"><label class="c" style="flex:1 1 280px">Procurar por<input id="pqi" value="${esc(t)}" autocomplete="off"></label>${radios('pt', 'Tipo de Pesquisa', [['ini', 'Início'], ['meio', 'Meio']], pqTipo)}${radios('po', 'Ordem', [['c', 'Código'], ['n', 'Produto']], pqOrd)}</div><div class="grade" id="pqg"></div></div><div class="bot"><span style="flex:1;align-self:center;color:var(--suave);font-size:15px">${tela === 'orc' && modo !== 'consulta' ? 'Enter ou clique na linha marcada coloca no orçamento.' : modo === 'consulta' ? 'Enter ou clique na linha marcada abre o cadastro.' : 'Setas para andar na lista.'}</span><button id="pqs" style="flex:0 0 130px">${ic('porta')}Saída</button></div>`);
    $('#pqi').focus(); $('#pqi').select(); buscaPq();
    let tb; $('#pqi').oninput = (e) => { pqT = e.target.value; clearTimeout(tb); pqVez++; tb = setTimeout(buscaPq, 350); };
    d.onchange = (e) => { if (e.target.type !== 'radio') return; if (e.target.name === 'pt') pqTipo = e.target.value; if (e.target.name === 'po') pqOrd = e.target.value; pqS = 0; lpq(); };
    d.onkeydown = (e) => {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.type !== 'radio') { e.preventDefault(); const n = achados().length; pqS = Math.max(0, Math.min(n - 1, pqS + (e.key === 'ArrowDown' ? 1 : -1))); lpq(); }
      if (e.key === 'Enter' && e.target.id === 'pqi') { e.preventDefault(); if (pqMsg !== 'Procurando…' && $('#pqi').value === pqFeito) pega(); }
    };
    $('#pqg').onclick = (e) => { if (e.target.closest('[data-mais]')) { buscaPq(true); return; } const r = e.target.closest('[data-p]'); if (r) { const k = Number(r.dataset.p), dup = k === pqS; pqS = k; if (dup) pega(); else lpq(); } };
  }
  let pqFeito = null;
  async function buscaPq(mais) {
    const meu = ++pqVez, t = pqT.trim(); if (!mais) { pqMsg = 'Procurando…'; pqFeito = null; }
    if (!mais) lpq();
    try { const r = await listarProdutos(t, mais ? pqPag + 1 : 0); if (meu !== pqVez || !$('#pqg')) return; pqL = mais ? pqL.concat(r.l.filter((x) => !pqL.some((y) => y.id === x.id))) : r.l; pqPag = mais ? pqPag + 1 : 0; pqMais = r.mais; pqMsg = ''; if (!mais) pqS = 0; pqFeito = pqT; } catch (e) { if (meu !== pqVez) return; pqMsg = e.message; pqL = mais ? pqL : []; pqMais = false; }
    lpq();
  }
  function achados() { const t = norm(pqT); return pqL.filter((x) => pqTipo !== 'ini' || !t || norm(x.n).startsWith(t) || norm(x.c).startsWith(t)).sort((a, b) => a[pqOrd].localeCompare(b[pqOrd], 'pt-BR', { numeric: true })); }
  function lpq() {
    const g = $('#pqg'); if (!g) return; const l = achados();
    g.innerHTML = pqMsg ? `<p class="vazio" role="status">${esc(pqMsg)}</p>` : `<table><thead><tr><th>Código<th>Produto<th>Fabricante<th>Un.<th class="n">Preço<th class="n">Estoq.</thead><tbody>${l.map((x, k) => `<tr data-p="${k}" class="${k === pqS ? 'sel' : ''}"><td>${esc(x.c)}<td>${esc(x.n)}<td>${esc(x.marca)}<td>${esc(x.un)}<td class="n">${rs(x.p)}<td class="n e">${x.e == null ? '' : qt(x.e)}`).join('')}</tbody></table>${l.length ? '' : '<p class="vazio">Nenhum produto encontrado.</p>'}${pqMais ? '<p class="vazio"><button data-mais="1" class="lupa">Mostrar mais produtos</button></p>' : ''}`;
    const s = g.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
  }
  function pega() {
    const l = achados(), x = l[pqS]; if (!x) return;
    if (tela === 'orc' && modo !== 'consulta') { $('#pq').close(); poe(x); return; }
    if (modo !== 'consulta') return;
    $('#pq').close(); tela = 'prod'; aba = 0; Object.assign(L.prod, { l, i: pqS, pag: pqPag, mais: pqMais, termo: pqT.trim(), atual: null }); desenha();
    comEspera('Abrindo o cadastro…', mostra);
  }
  // lista simples com busca opcional: orçamentos (já carregados) e clientes (procura no Bling)
  function escolhe(t, cab, dica, busca, f) {
    let l = [], k = 0, v = 0, tb;
    const d = janela(`${cabeca(t)}<div class="corpo"><label class="c">Procurar por<input id="pqi" autocomplete="off" placeholder="${esc(dica)}"></label><div class="grade" id="pqg"></div></div>`), g = $('#pqg');
    const pinta = (msg) => { g.innerHTML = msg ? `<p class="vazio" role="status">${esc(msg)}</p>` : `<table><thead><tr>${cab.map((x) => `<th>${x}`).join('')}</thead><tbody>${l.map((x, i) => `<tr data-p="${i}" class="${i === k ? 'sel' : ''}" style="cursor:pointer">${x.cols.map((y) => `<td>${esc(y)}`).join('')}`).join('')}</tbody></table>${l.length ? '' : '<p class="vazio">Nada encontrado.</p>'}`; const s = g.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' }); };
    const roda = async () => { const meu = ++v; pinta('Procurando…'); try { const r = await busca($('#pqi').value.trim()); if (meu !== v || !$('#pqg')) return; l = r.l || []; k = 0; pinta(r.msg); } catch (e) { if (meu === v) { l = []; pinta(e.message); } } };
    const vai = (i) => { if (!l[i]) return; d.close(); f(l[i], l, i); };
    $('#pqi').oninput = () => { clearTimeout(tb); v++; l = []; tb = setTimeout(roda, 300); };
    d.onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); k = Math.max(0, Math.min(l.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1))); pinta(); } if (e.key === 'Enter' && e.target.id === 'pqi') { e.preventDefault(); vai(k); } };
    g.onclick = (e) => { const r = e.target.closest('[data-p]'); if (r) vai(Number(r.dataset.p)); };
    $('#pqi').focus(); roda();
  }
  const procCli = (f) => escolhe('Procurar Cliente', ['Nome', 'CPF/CNPJ'], 'Nome, CPF ou CNPJ', async (t) => (t.length < 2 ? { msg: 'Digite pelo menos 2 letras.' } : { l: (await procurar('contatos', t)).map((c) => ({ id: String(c.id), nome: texto(c.value || c.label), cols: [texto(c.value || c.label), texto(c.cnpj)] })) }), f);
  // Procurar Orçamento: a lista em cima e os itens do escolhido embaixo, antes de abrir
  let poC = 3;
  const PO = [['Número', '2740', (o) => o.no], ['Data', '30/12/2026', (o) => dataBr(o.data)], ['Valor', '856,00', (o) => (Number.isFinite(o.total) ? br(o.total) + ' ' + dec(o.total) : '')], ['Nome', 'Parte do nome', (o) => o.nome]];
  function procOrc(nota) {
    if (ocupado || modo !== 'consulta') return; poC = Math.min(poC, PO.length - 1);
    let l = [], k = 0, v = 0, vi = 0, tb, item = null; const lidos = new Map();
    const d = janela(`${cabeca(nota ? 'Escolher o orçamento para a nota' : 'Procurar Orçamento')}<div class="corpo"><div class="lin"><div class="por" role="group" aria-label="Procurar por">${PO.map((c, i) => `<button data-c="${i}">${c[0]}</button>`).join('')}</div><label class="c" style="flex:1 1 240px"><span id="pot"></span><input id="pqi" autocomplete="off"></label></div><div class="grade" id="pqg" style="flex:1.3"></div><b class="rot" id="pon"></b><div class="grade" id="poi"></div></div><div class="bot">${nota ? '' : `<button data-o="abre" class="g">${ic('conf')}Abrir</button><button data-o="copia">${ic('mais')}Copiar para um novo</button><button data-o="imp">${ic('imp')}Imprimir A4</button>`}<button data-o="nota" class="${nota ? 'g' : ''}">${ic('doc')}Fazer a nota</button><button id="pqs">${ic('porta')}Sair</button></div>`), g = $('#pqg');
    const itens = async () => {
      const x = l[k], meu = ++vi; item = null; for (const b of d.querySelectorAll('[data-o]')) b.disabled = !x; $('#pon').textContent = x ? 'Itens do orçamento ' + x.no : ''; $('#poi').innerHTML = ''; if (!x) return;
      await new Promise((ok) => setTimeout(ok, 150)); if (meu !== vi || !$('#poi')) return; // andando rápido com as setas não pergunta ao Bling a cada linha
      let o = lidos.get(x.id); if (!o) { $('#poi').innerHTML = '<p class="vazio" role="status">Buscando os itens…</p>'; try { o = await lerProposta(x.id); lidos.set(x.id, o); } catch (e) { if (meu === vi && $('#poi')) $('#poi').innerHTML = `<p class="vazio">${esc(e.message)}</p>`; return; } }
      if (meu !== vi || !$('#poi')) return; item = o; if (!o.cli.nome) o.cli.nome = x.nome;
      $('#pon').textContent = 'Itens do orçamento ' + x.no + ', ' + (atendido(o) || x.nome);
      $('#poi').innerHTML = `<table><thead><tr><th class="n">Item<th>Código<th>Descrição<th class="n">Qtd.<th>Un.<th class="n">Cobrado<th class="n">Total<th>Prazo</thead><tbody>${o.it.map((y, i) => `<tr><td class="n">${i + 1}<td>${esc(y.c)}<td>${esc(y.n)}<td class="n">${qt(y.q)}<td>${esc(y.un)}<td class="n">${rs(cob(y))}<td class="n t">${rs(tot(y))}<td>${esc(y.z)}`).join('')}</tbody></table>`;
    };
    const pinta = (msg) => { g.innerHTML = msg ? `<p class="vazio" role="status">${esc(msg)}</p>` : `<table><thead><tr><th>Número<th>Data<th>Cliente<th>Situação<th class="n">Total</thead><tbody>${l.map((x, i) => `<tr data-p="${i}" class="${i === k ? 'sel' : ''}" style="cursor:pointer"><td>${esc(x.no)}<td>${esc(dataBr(x.data))}<td>${esc(x.nome)}<td>${x.virou ? '<b class="ok">Virou venda</b>' : 'Em aberto'}<td class="n t">${Number.isFinite(x.total) ? br(x.total) : ''}`).join('')}</tbody></table>${l.length ? '' : '<p class="vazio">Nada encontrado.</p>'}`; const s = g.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' }); };
    const roda = async () => {
      const meu = ++v, t = norm($('#pqi').value); l = []; pinta('Procurando…'); itens();
      const acha = () => L.orc.l.filter((o) => !t || norm(PO[poC][2](o)).includes(t));
      try { if (!L.orc.l.length) await maisOrc(); for (let n = 0; n < 3 && t && meu === v && !acha().length && L.orc.mais; n++) await maisOrc(); } catch (e) { if (meu === v && $('#pqg')) pinta(e.message); return; } // olha até 300 orçamentos a mais
      if (meu !== v || !$('#pqg')) return; l = acha().reverse().slice(0, 200); k = 0; pinta(); itens();
    };
    const campoPor = (c) => { poC = c; for (const b of d.querySelectorAll('[data-c]')) { const on = Number(b.dataset.c) === c; b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on); } $('#pot').textContent = 'Procurar por ' + PO[c][0].toLowerCase(); $('#pqi').placeholder = PO[c][1]; $('#pqi').value = ''; $('#pqi').focus(); roda(); };
    const fazer = async (q) => {
      const x = l[k]; if (!x) return; if (q === 'abre' && nota) q = 'nota';
      if (q === 'nota') { d.close(); fazerNota(x.id); return; }
      if (q === 'abre') { d.close(); aba = 0; L.orc.i = L.orc.l.findIndex((o) => o.id === x.id); comEspera('Abrindo o orçamento…', mostra); return; }
      if (q === 'imp') { d.close(); comEspera('Preparando a folha…', () => imprimir(x.id)); return; }
      d.close(); await comEspera('Copiando…', async () => {
        const o = item && item.id === x.id ? item : await lerProposta(x.id); if (o.it.some((y) => !Number(y.id))) throw new Error('Este orçamento tem produto sem cadastro e não dá para copiar.');
        await lerNomes(); if (!o.cli.nome) o.cli.nome = x.nome;
        const ven = listaVend.find((y) => y.id === lembrado()) || listaVend.find((y) => y.id === o.ven.id);
        modo = 'inclusao'; aba = 0; base = null; escolhido = null; buscando++;
        cur = { id: '', no: '', ven: ven ? { ...ven } : { id: '', nome: '' }, data: hoje(), cli: { ...o.cli }, ac: o.ac, cond: o.cond, val: /^[1-9]\d{0,2}$/.test(o.val) && Number(o.val) <= 365 ? o.val : '10', obs: o.obs, ent: o.ent, geral: o.geral, it: structuredClone(o.it) }; desenha(); $('#lp').focus();
        avisa('Cópia do orçamento ' + x.no + ', com os preços dele. Confira antes de gravar.');
      });
    };
    $('#pqi').oninput = () => { clearTimeout(tb); v++; tb = setTimeout(roda, 300); };
    d.onkeydown = (e) => { if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && l.length) { e.preventDefault(); k = Math.max(0, Math.min(l.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1))); pinta(); itens(); } if (e.key === 'Enter' && e.target.id === 'pqi') { e.preventDefault(); fazer('abre'); } };
    g.onclick = (e) => { const r = e.target.closest('[data-p]'); if (!r) return; const n = Number(r.dataset.p); if (n === k && e.detail > 1) { fazer('abre'); return; } k = n; pinta(); itens(); };
    for (const b of d.querySelectorAll('[data-c]')) b.onclick = () => campoPor(Number(b.dataset.c));
    for (const b of d.querySelectorAll('[data-o]')) b.onclick = () => fazer(b.dataset.o);
    campoPor(poC);
  }
  const procCadCli = () => procCli((x, l, i) => { Object.assign(L.cli, { l, i, atual: null }); comEspera('Abrindo o cadastro…', mostra); });

  // ---------- botões de baixo ----------
  const hoje = () => new Date().toLocaleDateString('pt-BR');
  const lembrado = () => { try { return localStorage.getItem(LEMBRA) || ''; } catch (e) { return ''; } };
  async function acao(a) {
    if (ocupado) return;
    if (a === 'sair') { if (!tela) return; if (modo !== 'consulta') largar(() => { tela = ''; desenha(); }); else { tela = ''; desenha(); } return; }
    if (['prim', 'ant', 'prox', 'ult'].includes(a)) { if (modo === 'consulta') anda(a); return; }
    if (a === 'consulta') { largar(desenha); return; }
    if (tela === 'nf' && /^(nf|procnota)/.test(a)) { await acaoNf(a); return; }
    if (a === 'inclusao') {
      if (tela === 'nf') { procOrc(true); return; }
      if (tela === 'orc' && !listaVend.length) { await comEspera('Buscando os atendentes no Bling…', lerNomes); if (!listaVend.length) return; }
      modo = a; aba = 0; base = null; escolhido = null; buscando++;
      if (tela === 'orc') { const v = listaVend.find((x) => x.id === lembrado()); cur = { id: '', no: '', ven: v ? { ...v } : { id: '', nome: '' }, data: hoje(), cli: { id: '', nome: '' }, ac: '', cond: '', val: '10', obs: '', ent: 0, geral: 0, it: [] }; desenha(); $('#lp').focus(); }
      if (tela === 'prod') { cur = { ...VAZIO }; desenha(); $('#q_c').focus(); }
      if (tela === 'cli') { cur = { nome: '' }; desenha(); $('#k_nome').focus(); }
      return;
    }
    if (a === 'alteracao') {
      if (!L[tela].atual) return;
      if (tela === 'orc') {
        await comEspera('Abrindo para alterar…', async () => { await lerNomes(); await mostra(); }); const o = L.orc.atual; if (!listaVend.length || !o.marca) return;
        if (o.trava) { avisa('Este orçamento ' + o.trava + ' e não pode ser alterado por aqui. Use Propostas Comerciais no Bling.', true); return; }
        modo = a; aba = 0; escolhido = null; buscando++; cur = structuredClone(o); desenha(); $('#lp').focus(); return;
      }
      if (tela === 'cli') {
        const d = await comEspera('Abrindo para alterar…', () => lerContato(L.cli.atual.id)); if (!d || tela !== 'cli') return;
        const trava = travaCliente(d); if (trava) { avisa('Este cadastro ' + trava + '. Por enquanto, altere em Clientes no Bling.', true); return; }
        modo = a; base = { ...L.cli.atual }; for (const k in CLI_BLING) base[k] = texto(d[CLI_BLING[k]]); cur = { ...base }; desenha(); $('#k_nome').focus(); return;
      }
      if (L.prod.atual.trava) { avisa('Este produto ' + L.prod.atual.trava + '. Por enquanto, altere no cadastro do Bling.', true); return; }
      await comEspera('Abrindo para alterar…', mostra); // parte sempre do cadastro de agora
      if (!L.prod.atual || ocupado) return; modo = a; aba = 0; base = { ...L.prod.atual }; cur = { ...base }; desenha(); $('#q_n').focus(); return;
    }
    if (a === 'exclusao') { avisa('A exclusão é feita na tela normal do Bling, para nada sumir por engano.', true); return; }
    if (a === 'gravar') { gravar(); return; }
    if (a === 'procurarprod') { pesquisa(''); return; }
    if (a === 'procurarcli') { procCadCli(); return; }
    if (a === 'procprod') { pesquisa(valeEscolhido() ? '' : digitado()); return; }
    if (a === 'lancar') { lancar(); return; }
    if (a === 'proccli') { procCli((x) => { guarda(); cur.cli = { id: x.id, nome: x.nome }; cur.ac = ''; desenha(); }); return; }
    if (a === 'semcli') { guarda(); cur.cli = { id: '', nome: '' }; cur.ac = ''; desenha(); return; }
    if (a === 'procorc') { procOrc(); return; }
    if (a === 'copiaprod') { const x = L.prod.atual; if (!x || modo !== 'consulta') return; modo = 'inclusao'; aba = 0; base = null; cur = { ...x, id: '', c: '', gtin: '', cu: 0, forn: '', alt: [], e: null, sit: 'A', fmt: 'S', trava: '' }; desenha(); $('#q_c').focus(); avisa('Cópia pronta. Digite o código novo e acerte o nome.'); return; }
    if (a === 'sugncm') {
      if (modo === 'consulta') await acao('alteracao'); if (modo === 'consulta' || tela !== 'prod') return; // o motivo já apareceu na tela
      guarda(); const alvo = cur; if (!alvo.n) { avisa('Digite o nome do produto antes.', true); return; }
      const g = await comEspera('Olhando produtos parecidos…', () => sugerirNcm(alvo.id, alvo.n)); if (!g || cur !== alvo) return;
      cur.ncm = g.ncm; aba = 0; desenha(); avisa('NCM ' + fmtNcm(g.ncm) + ': ' + g.de + '. Só vale depois de Gravar.');
    }
  }
  async function gravar(mesmoAssim) {
    if (modo === 'consulta' || ocupado) return; guarda();
    if (tela === 'nf') { gravaNf(); return; }
    if (tela === 'orc') {
      if ($('#lp') && digitado()) { avisa('Falta clicar em Colocar no produto que você digitou.', true); return; }
      if (!cur.it.length) { avisa('Coloque pelo menos um produto.', true); return; }
      if (!cur.ven.id) { avisa('Escolha o atendente.', true); $('#oat').focus(); return; }
      // os balcões só abrem para mudar com a validade em dias; a que já veio do Bling e não foi mexida continua
      if (!(modo === 'alteracao' && cur.val === L.orc.atual.val) && !(/^\d{1,3}$/.test(cur.val) && Number(cur.val) >= 1 && Number(cur.val) <= 365)) { aba = 1; desenha(); avisa('A validade é em dias, de 1 a 365.', true); $('#oval').focus(); return; }
      const alterando = modo === 'alteracao', id = await comEspera('Gravando no Bling…', () => (alterando ? alterarProposta(cur) : incluirProposta(cur))); if (!id) return;
      if (!alterando) try { localStorage.setItem(LEMBRA, cur.ven.id); } catch (e) { /* só não lembra */ }
      Object.assign(L.orc, { l: [], i: -1, pag: 0, mais: true, atual: { ...cur, id } }); modo = 'consulta'; cur = null; aba = 0; desenha();
      await comEspera('Conferindo no Bling…', async () => { await maisOrc(); L.orc.i = L.orc.l.findIndex((o) => o.id === id); L.orc.atual = await lerProposta(id); desenha(); });
      const o = L.orc.atual; if (o.no && o.marca) gravado(o, alterando); else avisa('Orçamento gravado no Bling.');
      return;
    }
    if (tela === 'prod') {
      const p = problemaProd(cur); if (p) { avisa(p[0], true); const e = $(p[1]); if (e) e.focus(); return; }
      const dif = base ? diferencas(cur, base) : [];
      if (dif.length && !mesmoAssim) { if (cur.p !== base.p) dif.push('O preço vale para a loja toda.'); if (cur.cu > 0 && cur.p < cur.cu) dif.push('Atenção: a venda está abaixo do custo.'); pergunta('Conferir antes de gravar', cur.n + '\n' + dif.join('\n'), 'Gravar', () => gravar(true), 'Voltar'); return; }
      const novo = modo === 'inclusao', r = await comEspera('Gravando no Bling…', () => gravarProduto(cur, base)); if (!r) return;
      modo = 'consulta'; const feito = cur; cur = base = null;
      if (novo) { L.prod.l.push({ id: r.id }); L.prod.i = L.prod.l.length - 1; } L.prod.atual = { ...feito, id: r.id }; desenha();
      await comEspera('Conferindo no Bling…', mostra);
      const NOMES = { n: 'nome', c: 'código', gtin: 'código de barras', marca: 'fabricante', un: 'unidade', p: 'preço', ncm: 'NCM' };
      if (r.igual) avisa('Nada mudou, então nada foi gravado.'); else if (r.outros && r.outros.length) avisa('Gravado, mas o Bling mudou também: ' + r.outros.join(', ') + '. Confira este produto no Bling e avise o suporte.', true); else if (r.fora && r.fora.length) avisa('Gravado, mas o Bling guardou diferente: ' + r.fora.map((k) => NOMES[k]).join(', ') + '. Confira na tela.', true); else avisa(novo ? 'Produto cadastrado no Bling.' : 'Produto alterado no Bling.');
      return;
    }
    cur.nome = cur.nome || ''; if (cur.nome.length < 3) { avisa('Digite o nome do cliente.', true); $('#k_nome').focus(); return; }
    if (modo === 'alteracao') {
      const r = await comEspera('Gravando no Bling…', () => alterarCliente(cur, base)); if (!r) return;
      modo = 'consulta'; cur = base = null; desenha(); await comEspera('Conferindo no Bling…', mostra);
      if (r.igual) avisa('Nada mudou, então nada foi gravado.'); else if (r.outros.length) avisa('Gravado, mas o Bling mudou também: ' + r.outros.join(', ') + '. Confira este cliente no Bling e avise o suporte.', true); else if (r.fora.length) avisa('Gravado, mas o Bling guardou diferente: ' + r.fora.join(', ') + '. Confira na tela.', true); else avisa('Cliente alterado no Bling.');
      return;
    }
    if (cur.doc && !docCerto(cur.doc)) { avisa('O CPF ou CNPJ não confere.', true); $('#k_doc').focus(); return; }
    const r = await comEspera('Gravando no Bling…', () => cadastrarCliente(cur, mesmoAssim)); if (!r) return;
    if (r.existe) {
      const nome = texto(r.existe.value || r.existe.label);
      if (r.porDoc) avisa('Este CPF ou CNPJ já está cadastrado: ' + nome + '.', true); else pergunta('Já existe um cliente com este nome', nome + (r.existe.cnpj ? ', ' + r.existe.cnpj : '') + '. É outra pessoa?', 'É outra pessoa', () => gravar(true), 'Voltar');
      return;
    }
    modo = 'consulta'; Object.assign(L.cli, { l: [{ id: r.id }], i: 0, atual: { ...cur, id: r.id } }); cur = null; desenha(); await comEspera('Conferindo no Bling…', mostra); avisa('Cliente cadastrado no Bling.');
  }
  function gravado(o, alterando) {
    pergunta('Orçamento ' + o.no + (alterando ? ' alterado' : ' gravado'), (atendido(o) || 'Consumidor Final') + '. Total de R$ ' + rs(contas(o).liq) + '. O que fazer agora?', 'Imprimir A4', imprimeAtual, 'Só fechar');
    const d = document.createElement('div'), x = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { $('#perg').close(); f(); }; d.append(b); };
    d.style.marginTop = '10px'; x('Fazer a nota', () => fazerNota(o.id)); x('Novo orçamento', () => acao('inclusao')); $('#perg .perg').append(d);
  }
  const imprimeAtual = () => { const o = L.orc.atual; if (o && modo === 'consulta') comEspera('Preparando a folha…', () => imprimir(o.id)); else avisa('Grave o orçamento antes de imprimir.', true); };
  async function lerNomes() { const l = await lerVendedores(); listaVend.splice(0, listaVend.length, ...l); }

  // ---------- montagem ----------
  function ligar() {
    $('#menu').innerHTML = Object.keys(MENUS).map((k) => `<button data-m="${k}" aria-expanded="false">${k}</button>`).join('');
    $('#menu').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b === abertoPor) fecha(); else abre(b, MENUS[b.dataset.m]); };
    $('#menu').onmouseover = (e) => { const b = e.target.closest('button'); if (b && abertoPor && b !== abertoPor && abertoPor.dataset.m) abre(b, MENUS[b.dataset.m]); };
    const app = $('.app'), m = $('#main');
    // o aviso vermelho some assim que a pessoa segue em frente
    for (const t of ['click', 'input']) app.addEventListener(t, (e) => { const a = $('#aviso'); if (!a.hidden && a.classList.contains('erro') && !a.contains(e.target)) a.hidden = true; }, true);
    app.addEventListener('click', (e) => { if (!e.target.closest('#lista,[aria-expanded]')) fecha(); });
    m.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
      if (d.a) { acao(d.a); return; } if (d.t != null) { guarda(); escolhido = null; buscando++; aba = Number(d.t); desenha(); return; }
      if (d.r != null) { guarda(); cur.it.splice(Number(d.r), 1); desenha(); return; }
      if (!d.j) return; if (b === abertoPor) { fecha(); return; }
      const ed = modo !== 'consulta', z = (n, i, a, x) => [n, i, () => acao(a), x];
      abre(b, d.j === 'Modo' ? [z('Consulta', 'cad', 'consulta', !ed), z('Inclusão', 'mais', 'inclusao', ed), z('Alteração', 'lapis', 'alteracao', ed), z('Exclusão', 'xis', 'exclusao', ed), 0, z('Primeiro', 'cima', 'prim', ed), z('Anterior', 'esq', 'ant', ed), z('Próximo', 'dir', 'prox', ed), z('Último', 'baixo', 'ult', ed), 0, z('Sair', 'porta', 'sair')]
        : d.j === 'Procurar' ? [tela === 'prod' ? ['Produto', 'lupa', () => pesquisa(''), ed] : tela === 'orc' ? ['Orçamento', 'lupa', () => procOrc(), ed] : ['Cliente', 'lupa', procCadCli, ed]] : [['Orçamento - A4', 'imp', imprimeAtual, ed || !L.orc.atual]]);
    });
    m.addEventListener('keydown', (e) => { // o leitor de código termina com Enter
      if (e.key !== 'Enter') return; const id = e.target.id;
      if (id === 'lp') { e.preventDefault(); achaProd(); } if (id === 'lq') { e.preventDefault(); $('#ld').focus(); $('#ld').select(); } if (id === 'ld') { e.preventDefault(); $('#lc').focus(); $('#lc').select(); } if (id === 'lc' || id === 'lz') { e.preventDefault(); lancar(); } if (id === 'odesc') { e.preventDefault(); e.target.blur(); }
    });
    m.addEventListener('input', (e) => {
      if (!cur) return; const id = e.target.id;
      if (id === 'nforma' || id === 'ndias') { guarda(); const c = confNota(cur)[2], q = $('#nf2'); q.innerHTML = linhaConf(c); }
      if (id === 'ld' && valeEscolhido()) { const v = e.target.value.trim() ? num(e.target.value) : 0; $('#lc').value = v < 100 ? rs(comDesc(escolhido.p, v)) : ''; }
      if (id === 'lc' && valeEscolhido()) { const v = cent(num(e.target.value)); $('#ld').value = v > 0 ? br(descDe(escolhido.p, v)) : ''; }
      if (id === 'q_mb') { const v = num(e.target.value); if (Number.isFinite(v)) $('#q_p').value = rs(Math.round(cur.cu * (1 + v / 100))); }
      if (id === 'q_p' && cur.cu > 0) { const v = num(e.target.value); $('#q_mb').value = Number.isFinite(v) ? br((cent(v) / cur.cu - 1) * 100, 3) : ''; }
    });
    m.addEventListener('change', (e) => { if (e.target.id !== 'odesc' || !cur) return; const t = e.target.value.trim(), d = t ? num(t) : 0; if (!(d >= 0 && d < 100)) { avisa('O desconto precisa ficar entre 0 e 99%.', true); return; } guarda(); for (const x of cur.it) x.v = comDesc(x.p, d); cur.geral = 0; desenha(); }); // troca também o desconto dado no total
    // atalhos do Bling não disparam por baixo; F10 sai, como no sistema atual
    casa.addEventListener('keydown', (e) => {
      if (e.key === 'F10') { e.preventDefault(); const p = [...raiz.querySelectorAll('dialog[open]')].pop(); if (p) p.close(); else acao('sair'); } if (e.key === 'Escape') fecha(); if (e.key !== 'F5' && e.key !== 'F11') e.stopPropagation();
    });
    $('#normal').onclick = () => { if (modo !== 'consulta') largar(() => { desenha(); fechar(); }); else fechar(); };
  }
  const F10fora = (e) => { if (e.key === 'F10' && casa && casa.isConnected && document.activeElement !== casa) { e.preventDefault(); e.stopPropagation(); acao('sair'); } };
  // nome e ícone da América na janela, no lugar dos do Bling, enquanto a tela está aberta
  let doBling = null;
  function rosto() {
    if (doBling) return; doBling = { t: document.title, i: [...document.querySelectorAll('link[rel~="icon"]')] };
    const l = document.createElement('link'); l.rel = 'icon'; l.type = 'image/png'; l.setAttribute('sizes', '@@TAM@@'); l.href = '@@ICONE@@'; doBling.i.forEach((x) => x.remove()); document.head.append(l); doBling.l = l; document.title = 'América Elétrica';
  }
  function semRosto() { if (!doBling) return; doBling.l.remove(); document.head.append(...doBling.i); document.title = doBling.t; doBling = null; }
  function abrir() {
    rosto();
    if (casa) { casa.hidden = false; if (!casa.isConnected) document.body.append(casa); botao.hidden = true; document.documentElement.classList.add('tm-aberta'); return; }
    casa = document.createElement('div'); casa.id = 'tela-menus'; raiz = casa.attachShadow({ mode: 'open' });
    raiz.innerHTML = `<style>@@CSS@@</style><div class="app"><header class="topo"><i class="emb"></i><i class="nome" role="img" aria-label="América Elétrica"></i><button id="normal">Tela normal do Bling</button></header><nav class="menu" id="menu" aria-label="Menu principal"></nav><main id="main"></main><div class="lista" id="lista" hidden></div><dialog class="pq" id="pq"></dialog><dialog id="perg"></dialog><div class="aviso" id="aviso" role="status" hidden></div></div>`;
    document.body.append(casa); document.documentElement.classList.add('tm-aberta'); botao.hidden = true; ligar(); desenha(); lerNomes().then(() => { if (tela === 'orc' && modo === 'consulta') desenha(); }, () => {});
    document.addEventListener('keydown', F10fora, true);
  }
  function fechar() { semRosto(); casa.remove(); botao.hidden = false; document.documentElement.classList.remove('tm-aberta'); }
  addEventListener('beforeunload', (e) => { if (modo !== 'consulta') { e.preventDefault(); e.returnValue = ''; } });

  const css = document.createElement('style'); css.textContent = `@@FONTES@@
html.tm-aberta,html.tm-aberta body{overflow:hidden!important}
#tm-abrir{position:fixed;top:10px;right:150px;z-index:99971;width:auto;height:auto;margin:0;padding:7px 14px;border:2px solid #232527;border-radius:7px;background:#FFD56B;color:#232527;font:600 14px/20px "TM Poppins",system-ui,sans-serif;cursor:pointer}
#tm-abrir[hidden]{display:none}`; document.head.append(css);
  const botao = document.createElement('button'); botao.type = 'button'; botao.id = 'tm-abrir'; botao.title = 'Tela de menus ' + VERSAO; botao.textContent = 'Abrir a tela de menus'; botao.onclick = abrir; document.body.append(botao);
  // O atalho da área de trabalho abre o Bling numa janela só dele, sem abas. Ali a tela abre sozinha,
  // mesmo quando o Bling pede login antes e perde o final do endereço.
  // O Chrome chama a janela de "Instalar página como app" de minimal-ui quando o site não se declara aplicativo (visto nos balcões).
  // Em tela cheia (F11) ele deixa de dizer que é essa janela, por isso fica anotado só nela.
  const JANELA = 'tm-janela', soJanela = matchMedia('(display-mode: minimal-ui), (display-mode: standalone), (display-mode: window-controls-overlay)');
  function janelaPropria() {
    let propria = soJanela.matches || !!(window.toolbar && window.toolbar.visible === false);
    try { if (propria) sessionStorage.setItem(JANELA, '1'); else propria = sessionStorage.getItem(JANELA) === '1'; } catch (e) { /* sem storage */ }
    return propria;
  }
  if (new URLSearchParams(location.search).has('menus') || location.hash === '#menus' || janelaPropria()) abrir();
})();
