# Bling por dentro

Tirado do raio-X que o dono da loja baixou em 28/12/2026. Só nomes e estrutura, sem valores.
**VISTO** = estava no raio-X. **DEDUZIDO** = pelo nome parece isso, ninguém executou. Nada aqui foi testado no Bling de verdade.

Condições da captura:
- `pdv.php`: aba Produto, 3.0.3 ligado, **venda sem produto**. Por isso faltam o formato de um item, o de uma parcela e a linha da Forma.
- `orcamentos.php#add`: formulário aberto. A lista de propostas também está no HTML, então há ids repetidos.

## Proibido para todas as telas
- Não chamar (emitem nota ou cobrança, ou são DEDUZIDOS como tal): `createInvoice, gerarNfce, emitirNfe, gerarNfe, sendSat, sendPreOrder, createPayment, showSaleResume`. No clique, evitar `#btn_finalizar_venda`: não sabemos se ele emite nota (existe `store.state.params.emitirNfcAutomaticamente`).
- Nunca ler, gravar ou mostrar `store.state.config.certificado` nem campo oculto ou de senha.
- `#btn_cancelar_venda` e `frenteCaixa.deleteOrder()` apagam venda: não usar.

## pdv.php: geral (VISTO)
- `store` é global, mas não está em `window`: usar `typeof store !== 'undefined'`. Tudo em `store.state`.
- `window.frenteCaixa` tem as funções da venda. Busca é autocomplete do jQuery UI.
- Estrutura: `#app_pdv`, `#main-container`; venda em `div.container-painel-base`, topo `div.cabecalho-painel`, rodapé `div.fixed-bar.rodape-painel`; pedidos à direita em `div.container-menu-checkout`, cartões `div.card-order`.
- Posições numa janela de 1745x788: venda x8 y56 1617x722; topo com 52 de altura; rodapé y710 com 68; pedidos x1633 y56 112x652. Medir na hora com `getBoundingClientRect()`, não fixar.
- `#campo_busca` (topo) busca **contatos**, não produtos. `#btn_nova_venda` abre venda nova.

## Tela 1: vendedor e cliente
- Vendedor: `#nome_vendedor` (services/vendedores.lookup.php), `#id_vendedor`. Estado: `paymentInfo.idVendedor`, `paymentInfo.nomeVendedor`, `orderData.vendedor{id,nome}`. O Bling trata o campo no `focusout`.
- Vendedor do usuário logado: `config.vendedor{id,isVendedor,limiteDesconto}`.
- Cliente: `#contato`, `#cpf_cnpj` e `#codigo` (services/contatos.lookup.php), `#id_contato`. Outros: `#tipo_pessoa #fantasia #ie #contribuinte #rg #cep #cidade #id_cidade #uf #endereco #endereco_nro #complemento #bairro #email #fone #celular #email_nfe #data_nascimento #obs`. Estado: `contactData{id,nome,cpf_cnpj,fone,celular,tipo,vendedor}`.
- Consumidor final: `config.consumidorFinal.id`.
- DEDUZIDO: `loadCustomer(params)`, `getDadosContato(idContato)`, `verificaPrimeiraCompra(idContato, idVenda)`.

## Tela 2: produtos
- `#busca_produto` (services/produtos.lookup.php). Preenchidos pela escolha: `#id_produto #codigo_produto #unidade_produto #formato_produto #gtin_produto`.
- `#qtde`, `#desconto_item` (tipo em `#desconto_item_button`), `#valor_unitario`, `#preco_total`, `#comentario`, `#inserir_produto`, `#listas_precos`, `#leitor_codigo_barras`.
- `#qtde`, `#desconto_item` e `#valor_unitario` ouvem keydown, keyup, keypress e change (delegado em `document`).
- Conferir pelo estado: `store.state.items` (array). **Formato do item: não visto.**
- DEDUZIDO: `loadProduct(params, callback, element)`, `insertItem(leitor)`, `insertProductBarcode(productId, qty, element)`, `editItem(item)`, `clearItemTab()`, `calculateSubTotal()`, `isDiscountPercent()`, `checkDiscountLimit()`.

## Tela 3: pagamento e envio
- `#sub_total`, `#valor_desconto` (tipo em `#desconto_venda_button`), `#outras_despesas`, `#frete`, `#valor_recebido`, `#valor_troco`, `#total_venda`.
- `#pag_condicao` (services/lookups.php), `#idFormaPagamento` (oculto), `#btn_gerar_parcelas`, `#pag_conta`, `#pag_categoria`.
- Parcelas ficam em `#pag_grparcelas`; dias em `input[id^="nroDias"]` (o Bling ouve `change`). Linha nova: `#pag_aNovaLinhaParcela`. **Campos de forma, valor e observação da linha: não vistos.**
- Estado: `paymentInfo{condicao,desconto,frete,outrasDespesas,parcelas[],totalRecebido,troco,observacoes,observacaoInterna}`; número em `orderData.numeroPedido` (já é um número mesmo com a venda vazia, então não usar sozinho para saber se há pedido); lista em `pendingOrders[{id,blingId,numeroPedido,status,cliente{id,nome}}]`.
- `#observacoes`, `#observacao_interna`, `#data_prevista`, `#deposito_estoque`.
- Globais `formasPagamento` e `optionsFormasPagamento` (objetos) e `selectFormasPagamento` (texto): **formato não visto**.
- DEDUZIDO: `saveOrder(actionfinalizeSale)` (chamar sem argumento, como faz o 3.0.3), `getNumber()`, `loadOpenOrders()`, `calculateTotal()`, `calculateFinalPrice(updateParcelas)`, `hasItems()`, `eventTabs(tab)`.

## Proposta: orcamentos.php#add
Aqui não existe `frenteCaixa` nem o PDV.
- Cabeçalho: `#data`, `#contato` (services/contatos.lookup.php) + `#idContato`, `#contato_ac`, `#loja`, `#idListaPreco`, `#numeroProposta`, `#nomeVendedor` (services/vendedores.lookup.php) + `#idVendedor`, `#dataProximoContato`, `#introducao`.
- Linha de item (dentro de `td`): `#produto` (services/produtos.lookup.php), `#produtoId`, `#codigo`, `#un`, `#quantidade`, `#precoLista` (sem name), `#descontoItem`, `#precounitario`, `#precototal`. Nova linha: `#aNovaLinhaItem`. O raio-X mostra uma linha só: **não sabemos como ficam os ids da segunda**.
- **Id repetido:** `#codigo` e `#obs` também existem no cadastro de contato, e `#id` aparece duas vezes. Procurar sempre dentro da linha ou do bloco.
- Totais: `#subtotal`, `#desconto`, `#outrasDespesas`, `#totalOrcamento`, `#numeroItens`, `#campoTotalQtds`.
- Condição comercial: `#sNenhum`, `#sParcela`, `#sTexto`, `#tipo_cond_comerc`, `#condicao`, `#idFormaPagamento`, `#button-parcelas`; parcela `#nroDias #dataVencimento #valor #obs`; nova `#aNovaLinhaParcela`; texto livre `#txt_cond_comerc` (há editor TinyMCE).
- Também: `#validade` (dias), `#prazo_entrega`, `#garantia`, `#observacao`, `#observacaoInterna`.
- Salvar: `#botaoSalvar`. DEDUZIDO: `salvarOrcamento()`, `afterSaveProposal()`, `incluirOrcamento()`, `adicionarLinhaItem()`, `totalGeral()`, `validarLimiteDescontoVendedor()`. **Não sabemos como o Bling devolve o número salvo.**
- Não usar: `enviar`, `alterarSituacaoOrcamento`, `alterarSituacaoPropostasSelecionadas`, `salvarParametro`.

## Segunda captura (28/12, raio-X 1.1.0): o que veio de novo
A venda e o formulário de proposta estavam vazios de novo. VISTO nas buscas:
- Vendedor: `{id, idField, label, value, alq_comissao, limDesc}`; `id` e `idField` são números.
- Contato: `{id, idField, label, value, obs, email, cnpj, fantasia, tipo, tipoContato}`; `id` e `idField` são texto; `email`, `fantasia` e `tipoContato` podem vir `null`. Não há telefone nem cidade.
- Produto: "cabo" devolveu um só resultado `{response, class, label}`, sem id nem preço. DEDUZIDO: é um aviso, não um produto. Nunca aceitar resultado sem `id`. **Formato do produto: ainda não visto.**
- `formasPagamento` (visto na página de propostas): lista de `{id, descricao, codigoFiscal, destino, condicao, padrao, tipo, situacao, oculta, aliquotaTaxa, valorTaxa, juros, multa, ...}`; `id`, `situacao` e `oculta` são texto. No caixa a lista começa com posição vazia: pular os vazios.
- `paymentInfo.desconto` é texto no jeito `9,99`.
- Na proposta, item fica em `tr#itens` e parcela em `tr#trh`. `#observacao` é um textarea; se há editor nele, não vimos.

## O que falta ver
O raio-X 1.2.0 (beta 6) guia a pessoa e também tira nomes do código das funções do Bling, mesmo com a venda vazia.

Formato de `items`, `parcelas`, do produto na busca e os campos da linha de pagamento; na proposta, os ids da segunda linha de item.
