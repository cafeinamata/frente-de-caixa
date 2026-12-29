// Ponte da tela 1 com o Frente de Caixa do Bling. Nomes em ../bling-por-dentro.md (raio-X de 28/12/2026).
// VISTO funcionando no 3.0.3: marcar o vendedor pela busca de #nome_vendedor.
// VISTO só no raio-X: #contato, a busca dele e contactData. Marcar o cliente do mesmo jeito é DEDUÇÃO; por isso
// só damos por feito quando o próprio Bling mostra o cliente e o vendedor certos em store.state.
(function () {
  'use strict';
  const NAO_RESPONDEU = 'O Bling não respondeu. Aperte Enter para procurar de novo. Se continuar, veja se o Bling pediu login.';
  const TELA_NORMAL = ' Clique em "Tela normal do Bling" e faça esta venda por lá.';
  const LIMITE = 10000;      // uma busca
  const LIMITE_LANCAR = 7000; // lancarInicio inteiro; a tela 3 espera 8 s
  // o Bling declara `store` com let/const, que não aparece em window
  // eslint-disable-next-line no-undef
  const estado = () => (typeof store !== 'undefined' && store && store.state) || {};
  const igual = (a, b) => String(a) === String(b);
  const vazio = (id) => id === undefined || id === null || String(id).trim() === '' || String(id) === '0';
  const clienteNoBling = () => (estado().contactData || {}).id;
  const idConsumidor = () => ((estado().config || {}).consumidorFinal || {}).id;

  function campo(seletor, nome) {
    const $ = window.jQuery, c = $ && $(seletor);
    const inst = c && c.length && (c.data('ui-autocomplete') || c.data('autocomplete'));
    if (!inst || !inst.options || typeof inst.options.select !== 'function') throw new Error('Não encontrei o campo de ' + nome + ' do Bling.' + TELA_NORMAL);
    return { $, c, inst };
  }
  // Pergunta do mesmo jeito que o campo do Bling pergunta. Falha vira erro, para não parecer "não achei".
  function procurar(seletor, nome, texto, limite = LIMITE) {
    const { $, inst } = campo(seletor, nome), fonte = inst.options.source;
    return new Promise((ok, falha) => {
      const errar = () => falha(new Error(NAO_RESPONDEU)), t = setTimeout(errar, limite);
      const receber = (r) => { clearTimeout(t); if (Array.isArray(r)) ok(r); else errar(); };
      if (typeof fonte === 'string') $.ajax({ url: fonte, data: { term: texto }, dataType: 'json', timeout: limite }).then(receber, errar);
      else if (typeof fonte === 'function') { try { fonte.call(inst, { term: texto }, receber); } catch (e) { errar(); } }
      else errar();
    });
  }
  // Faz a escolha pela rotina do próprio Bling, como um clique na lista dele
  function escolher(seletor, nome, item) {
    const { $, c, inst } = campo(seletor, nome);
    const r = inst.options.select.call(c[0], $.Event('autocompleteselect'), { item });
    if (r !== false) c.val(item.value);
  }
  async function ate(condicao, fim) {
    for (;;) { if (condicao()) return true; if (Date.now() > fim) return false; await new Promise((r) => setTimeout(r, 50)); }
  }

  // ---------- respostas das buscas (chaves vistas na segunda captura de 28/12/2026) ----------
  // vendedor: id, idField (números), label, value, alq_comissao, limDesc
  // contato: id, idField (texto), label, value, obs, email, cnpj, fantasia, tipo, tipoContato. Não vem telefone.
  const VENDEDOR = { seletor: '#nome_vendedor', nome: 'vendedor', vistos: new Map() };
  const CONTATO = { seletor: '#contato', nome: 'cliente', vistos: new Map() }; // vistos: id -> resposta inteira do Bling
  const texto = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
  const serve = (r) => !!r && !vazio(r.id) && !!texto(r.value);
  const paraVendedor = (r) => ({ id: r.id, nome: texto(r.value) });
  const paraCliente = (r) => ({ id: r.id, nome: texto(r.value), documento: texto(r.cnpj), telefone: '' });
  const semTags = (t) => (new DOMParser().parseFromString(texto(t), 'text/html').body.textContent || '').trim();

  async function resultados(tipo, termo, limite) {
    const lista = await procurar(tipo.seletor, tipo.nome, termo, limite), bons = lista.filter(serve);
    if (lista.length && !bons.length) {
      // linha sem id é um recado do Bling, e não um cadastro (visto na busca de produto)
      const recado = lista.map((r) => semTags(r && r.label)).find(Boolean);
      throw new Error(recado ? 'Recado do Bling: ' + recado.slice(0, 120) : 'O Bling respondeu de um jeito que não reconheci. Confira o que digitou.');
    }
    bons.forEach((r) => tipo.vistos.set(String(r.id), r));
    return bons;
  }
  // A rotina do Bling recebe a resposta inteira (o vendedor traz limite de desconto e comissão).
  // Quem veio do atalho ou de antes de recarregar a página só tem id e nome: procura de novo o mesmo cadastro.
  async function original(tipo, id, termos, fim) {
    for (const t of termos) {
      if (tipo.vistos.has(String(id))) break;
      const resta = fim - Date.now();
      if (t && resta > 0) await resultados(tipo, t, resta).catch((e) => { if (e.message === NAO_RESPONDEU) throw new Error('O Bling demorou ou não respondeu. Tente de novo.'); });
    }
    return tipo.vistos.get(String(id));
  }

  async function lancarCliente(cliente, fim) {
    const atual = clienteNoBling(), consumidor = cliente.tipo === 'consumidor';
    // venda nova do Bling já nasce sem cliente: para consumidor não há o que marcar
    if (consumidor && (vazio(atual) || igual(atual, idConsumidor()))) return;
    const id = consumidor ? idConsumidor() : cliente.id;
    if (!consumidor && igual(atual, id)) return;
    const item = vazio(id) ? null : await original(CONTATO, id, consumidor ? ['Consumidor Final'] : [cliente.nome, cliente.documento], fim);
    if (!item) throw new Error(consumidor ? 'A venda do Bling está com outro cliente e não consegui trocar para Consumidor.' + TELA_NORMAL : 'Não achei mais o cliente ' + cliente.nome + ' no Bling. Volte ao Início e escolha o cliente de novo.');
    escolher('#contato', 'cliente', item);
    if (!await ate(() => igual(clienteNoBling(), id), Math.min(fim, Date.now() + 5000))) throw new Error('O Bling não aceitou o cliente ' + cliente.nome + '.' + TELA_NORMAL);
  }
  function vendedorCerto(v) {
    const p = estado().paymentInfo || {};
    return texto(p.nomeVendedor) === texto(v.nome) && (vazio(p.idVendedor) || igual(p.idVendedor, v.id));
  }
  function clienteCerto(cliente) {
    const id = clienteNoBling();
    return cliente.tipo === 'consumidor' ? vazio(id) || igual(id, idConsumidor()) : igual(id, cliente.id);
  }

  AE.ponte({
    buscarVendedores: async (t) => (await resultados(VENDEDOR, t)).map(paraVendedor),
    buscarClientes: async (t) => (await resultados(CONTATO, t)).map(paraCliente),
    // chamada logo antes de salvar: uma resposta atrasada do Bling pode ter trocado um dos dois depois do lançamento
    async conferirInicio(venda) {
      if (!vendedorCerto(venda.vendedor)) throw new Error('O Bling trocou o vendedor da venda.');
      if (!clienteCerto(venda.cliente)) throw new Error('O Bling trocou o cliente da venda.');
    },
    // Pode rodar de novo na mesma venda. Não clica em "Nova venda" e não salva nada.
    async lancarInicio(venda) {
      const v = venda.vendedor, fim = Date.now() + LIMITE_LANCAR - 300;
      // o cliente vem antes: o cadastro dele tem vendedor próprio, e o Bling pode trocar o nosso ao marcar o cliente
      await lancarCliente(venda.cliente, fim);
      if (!vendedorCerto(v)) {
        const item = await original(VENDEDOR, v.id, [v.nome], fim);
        if (!item) throw new Error('Não achei mais o vendedor ' + v.nome + ' no Bling. Volte ao Início e escolha o vendedor de novo.');
        escolher('#nome_vendedor', 'vendedor', item);
      }
      if (!await ate(() => vendedorCerto(v), fim)) throw new Error('O Bling não aceitou o vendedor ' + v.nome + '. Volte ao Início e escolha o vendedor de novo.');
      await new Promise((r) => setTimeout(r, 300)); // resposta atrasada do Bling ainda pode mexer nos dois
      if (!vendedorCerto(v)) throw new Error('O Bling trocou o vendedor da venda. Tente de novo.');
      if (!clienteCerto(venda.cliente)) throw new Error('O Bling trocou o cliente da venda. Tente de novo.');
    },
  });
})();
