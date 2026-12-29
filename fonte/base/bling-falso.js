// Bling de mentira para testar. Não chama a internet. Falhas: AE.falso.falhar = 'nome da função'
(function () {
  const espera = (v, nome) => new Promise((ok, erro) => setTimeout(() => (AE.falso.falhar === nome ? erro(new Error('Falha simulada em ' + nome)) : ok(v)), 150));
  const acha = (lista, t, campos) => lista.filter((x) => campos.some((c) => String(x[c] || '').toLowerCase().includes(String(t).toLowerCase())));
  AE.falso = { falhar: '', pedidos: [], propostas: [],
    vendedores: [{ id: 1, nome: 'Vendedor Um' }, { id: 2, nome: 'Vendedora Dois' }],
    clientes: [{ id: 11, nome: 'Cliente Exemplo', documento: '000.000.000-00', telefone: '(11) 90000-0000' }, { id: 12, nome: 'Obra <b>Teste</b> & Filhos', documento: '', telefone: '' }],
    produtos: [
      { idProduto: 101, codigo: 'DIS-10A', nome: 'Disjuntor DIN 1x10A', unidade: 'UN', preco: 950, estoque: 40 },
      { idProduto: 102, codigo: 'FITA-19', nome: 'Fita isolante 19mm x 10m', unidade: 'PC', preco: 1000, estoque: 3 },
      { idProduto: 103, codigo: 'CABO-25', nome: 'Cabo flexível 2,5mm', unidade: 'M', preco: 279, estoque: 500 },
      { idProduto: 104, codigo: 'REF-100', nome: 'Refletor LED 100W', unidade: 'PC', preco: 11000, estoque: 0 }],
    formas: [{ id: '1', nome: 'Cartão de crédito' }, { id: '2', nome: 'Cartão de débito' }, { id: '3', nome: 'Dinheiro' }, { id: '4', nome: 'Pix' }, { id: '5', nome: 'Boleto' }] };
  AE.ponte({
    buscarVendedores: (t) => espera(acha(AE.falso.vendedores, t, ['nome']), 'buscarVendedores'),
    buscarClientes: (t) => espera(acha(AE.falso.clientes, t, ['nome', 'documento', 'telefone']), 'buscarClientes'),
    buscarProdutos: (t) => espera(acha(AE.falso.produtos, t, ['nome', 'codigo']), 'buscarProdutos'),
    formasPagamento: () => espera(AE.falso.formas, 'formasPagamento'),
    lancarInicio: () => espera(undefined, 'lancarInicio'),
    lancarItens: () => espera(undefined, 'lancarItens'),
    lancarPagamento: () => espera(undefined, 'lancarPagamento'),
    salvarPedido: (v) => { const numero = String(9001 + AE.falso.pedidos.length); return espera({ numero }, 'salvarPedido').then((r) => { AE.falso.pedidos.push(JSON.parse(JSON.stringify(v))); return r; }); },
    // no Bling, abre orcamentos.php já preenchido; aqui só anota
    abrirProposta: (v) => espera(undefined, 'abrirProposta').then(() => { AE.falso.propostas.push(JSON.parse(JSON.stringify(v))); }),
  });
})();
