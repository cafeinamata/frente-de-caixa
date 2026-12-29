# Tela 3: pagamento, conferência e envio

- `tela.js`, `tela.css`, `ajuda.js`, `bling.js`; `simulacao.html` abre direto na tela 3 com uma venda de exemplo.
- Testes: `node teste.js` (tela com o Bling de mentira) e `node teste-bling.js` (a ponte contra uma página que imita o que se conhece).
- Funções extras da ponte, além das combinadas: `prepararVenda()` (a venda do Bling por baixo precisa estar vazia; não exclui nada) e `procurarPedido()` (só procura). A tela funciona sem elas, para o Bling de mentira.
- Tempo máximo antes do fim do núcleo (60 s): procurar 7, preparar 4, início 8, itens 12, pagamento 8, salvar 18 segundos.
- `lancarInicio` e `lancarItens` precisam poder rodar de novo na mesma venda e não podem clicar em "Nova venda".

## NÃO CONFERIDO (espera o raio-X)

- A coluna Forma ser um `<select>`, e aceitar a troca por `change`.
- Onde ficam o campo "Total da venda" e o título "Venda - Pedido N".
- Dividir em duas formas, crédito parcelado e a prazo: a tela aceita, mas a ponte recusa com aviso e manda para a tela normal.
- Se `saveOrder()` devolve promessa.
- A lista de formas antes de haver produto no Bling: hoje usa a última lista vista naquele computador.
