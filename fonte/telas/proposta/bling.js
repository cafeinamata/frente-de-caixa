// Ponte da proposta com o Bling.
(function () {
  'use strict';
  const dois = (n) => String(n).padStart(2, '0');

  // CONFERIDO em 28/12/2026 lendo propostas reais: nomes dos campos, situação "Rascunho", parcelas vazias
  // e itens com valor em reais. O Bling aceita desconto em R$ ou em %; mandamos sempre em R$.
  // Cadastro "Consumidor Final" da loja, lido do Frente de Caixa. VISTO no raio-X só o nome do campo; nunca fixar o número aqui.
  function idConsumidorFinal() {
    // eslint-disable-next-line no-undef
    try { return Number((typeof store !== 'undefined' ? store : window.store).state.config.consumidorFinal.id) || null; } catch (e) { return null; }
  }
  function idCliente(v) {
    const id = v.cliente.tipo === 'consumidor' ? v.proposta.idConsumidor : v.cliente.id;
    if (!id) throw new Error(v.cliente.tipo === 'consumidor' ? 'Não achei o cadastro de Consumidor Final do Bling. Escolha um cliente cadastrado ou use a tela normal do Bling.' : 'O cliente está sem cadastro no Bling. Escolha o cliente de novo.');
    return id;
  }

  function montarProposta(v, hoje = new Date()) {
    const p = v.proposta, obs = ['Orçamento válido até ' + AE.proposta.validoAte(v, hoje) + '.'];
    if (p.pagamentoTexto.trim()) obs.push('Pagamento combinado: ' + p.pagamentoTexto.trim());
    if (p.observacao.trim()) obs.push(p.observacao.trim());
    return {
      data: hoje.getFullYear() + '-' + dois(hoje.getMonth() + 1) + '-' + dois(hoje.getDate()), situacao: 'Rascunho',
      contato: { id: idCliente(v) },
      vendedor: { id: v.vendedor.id }, desconto: AE.totais(v).desconto / 100, observacoes: obs.join('\n'), parcelas: [],
      itens: v.itens.map((i) => ({ codigo: i.codigo || '', unidade: i.unidade, quantidade: i.qtd, valor: i.preco / 100, desconto: 0, produto: { id: i.idProduto || 0, descricao: i.nome } })),
    };
  }
  AE.montarProposta = montarProposta;

  // DESLIGADO até a captura com dois itens. Ligar = true só depois de testar com o gerente.
  const CFG = AE.orcamentoCfg = { ligado: false, bling: '/orcamentos.php#add', pdv: '/pdv.php', bilhete: 'ae-pdv-orcamento' };
  let saindo = false;
  AE.ponte({
    // Deixa um bilhete na aba (sem cliente nem preço) e vai para a página de propostas. Os dados ficam na venda guardada pelo núcleo.
    async abrirProposta(v) {
      if (saindo) return;
      if (!CFG.ligado) throw new Error('Salvar orçamento por aqui ainda não está ligado ao Bling. Use a tela normal do Bling para este orçamento.');
      if (v.cliente.tipo === 'consumidor') v.proposta.idConsumidor = idConsumidorFinal(); // a página de propostas não tem esse dado: vai na venda
      montarProposta(v); // se faltar algum dado, falha aqui, antes de sair
      try { sessionStorage.setItem(CFG.bilhete, JSON.stringify({ etapa: 'abrir', em: Date.now() })); } catch (e) { throw new Error('O navegador não deixou guardar o orçamento. Use a tela normal do Bling.'); }
      saindo = true;
      setTimeout(() => { location.href = CFG.bling; setTimeout(() => { saindo = false; }, 3000); }, 100); // o núcleo guarda a venda antes de a página mudar
    },
  });
})();
