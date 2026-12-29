# Caça aos erros do piloto (lote 1, sobre o 4.0.0-piloto.2, 28/12/2026)

Tudo em simulação. Rodar: montar o piloto (`junto/juntar.py`), copiar `junto/teste`, `junto/src` e `junto/piloto` para uma pasta, pôr `ataque.js` ao lado, `npm i jquery@3 jquery-ui-dist`, `node ataque.js` (ou `node ataque.js A B` para só alguns casos).
O PDV de mentira daqui muda uma coisa em relação ao original: o pedido salva sozinho e **já aparece na lateral** com vendedor e produto. Isso foi visto no Bling (numa imagem de novembro, que ficou fora do repositório).

## Graves
1. **A, A2: diz "enviado" sem ter salvo.** `confirmar()` aceita o número só por ele estar em `pendingOrders`, mas o salvamento automático já o põe lá. Com a rede caindo em `saveOrder` (A) ou ele voltando sem gravar (A2), a tela diz "Pedido 4800 enviado" e o servidor ficou com Cartão em vez de Pix.
2. **B, B2: F5 no meio do envio duplica.** `duvida`, `nossaVenda` e `feito` só existem na memória. Depois do F5 o segundo clique cria o 4801 ao lado do 4800. Guardar o número em sessionStorage ao começar a escrever e procurar por ele antes de gravar.
3. **C: se o Bling limpar a tela ao salvar, duplica.** O número é lido da tela só depois de `saveOrder`. Fica vazio, `procurarPedido` não acha, `duvida` é apagada e grava outro. Ler o número antes de salvar. Se o Bling limpa mesmo a tela: não sabemos.
4. **D: a venda de um cliente some.** Envio da Obra (3 disjuntores) falha, "Limpar venda", próximo cliente leva os mesmos 3: grava por cima do 4800, que passa de Obra para Consumidor. `nossaVenda`/`feito` sobrevivem ao Limpar.
5. **D2: com produtos diferentes**, avisa e para, mas já trocou cliente e forma do 4800.
6. **E: mexe em pedido de outra pessoa.** Depois de uma falha, `nossaVenda.numero` é '' e `prepararVenda` adota qualquer pedido aberto pela lateral (que fica à vista): cliente e vendedor do 4770 foram trocados antes de os produtos barrarem.
7. **J: atalhos do Bling passam por baixo.** Ao enviar, o foco cai no BODY (o botão é recriado) e a tecla chega ao `document`. No falso, "finalizar" e "excluir" rodaram no meio do envio. A trava troca só `window.frenteCaixa.*`; se o atalho chamar a função interna, ela não vê. O Bling tem atalhos configuráveis `finalizar`, `excluir`, `novaVenda`, `trocarLoja` (store.state.params.shortcuts). Segurar keydown na captura de `window` enquanto a tela nova estiver aberta.

## Médios
8. **Pedido pela metade fica à vista do caixa.** Em toda falha depois do 1º produto, a tela diz "não foi enviado", mas o pedido parcial já está na lateral com a forma padrão. O aviso precisa dar o número e mandar não cobrar.
9. **K: vendedor trocado depois da conferência** (resposta atrasada do cliente, 900 ms) é gravado errado. Reconferir vendedor, cliente, itens, total e forma logo antes de `saveOrder`.
10. **I: clique duplo em "Ir para o pagamento" envia sem conferir**, se a forma já estava escolhida (Voltar e avançar). **I2:** no orçamento, o clique duplo pula a conferência e abre o Bling.
11. **L: guia duplicada** no Chrome copia a venda: dois pedidos iguais.
12. **F: vendedor com espaço no fim do nome no Bling nunca é aceito** (`paraVendedor` tira o espaço, `vendedorCerto` compara com o nome cru).
13. **G: um produto sem preço derruba a busca inteira** (`traduzir` lança erro para a lista toda). O certo é mostrar os outros e marcar esse.

## Leves
14. **Q:** preço com 3 casas (2,795) só é recusado no envio, com "tire e coloque de novo", o que não resolve.
15. **H:** 20 produtos com o Bling a 0,9 s cada pedem um segundo clique. Funcionou sem repetir, mas a tela diz que falhou.

## Lido no código, sem teste
16. A trava devolve `new Promise(() => {})`. Se o Bling salvar sozinho chamando `saveOrder` com argumento, o salvamento some, e quem espera `.done` do jQuery quebra. Melhor devolver um Deferred e registrar o argumento.
17. O valor da parcela no Bling não é conferido contra o total (só `#total_venda`). Com desconto, a parcela pode ficar no valor antigo.
18. PC sem senha cadastrada: qualquer funcionário cadastra a primeira e libera o desconto.

## O que aguentou
Desconto com o campo do Bling em % (N), "Tela normal" devolve o Finalizar (P), 3.0.3 ligado antes ou depois (teste do diretor). Os 39 do diretor não foram repetidos por mim no piloto.2; no piloto.1 deram 37 de 37.

# Lote 2 (sobre o 4.0.0-piloto.4, 28/12/2026): ainda reprovado, faltam 4
Script: `ataque2.js` (mesmo jeito de rodar). Aqui o F5 recarrega a lista a partir do "servidor".

Não se repetiram: 1 (A, A2), 2 (B, B2), 3 (C), 4 e 5 (D, D2), 7 (J), 9 (K), 10 (I, I2), 11 (L, R3), 12 (F), 13 (G), 14 (Q), 15 (H). 39 de 39 no teste-piloto.js.

## Graves
19. **E, com um terceiro clique: ainda mexe no pedido de outra pessoa.** Falha sem número; alguém abre o 4770 pela lateral; o 1º clique recusa certo, mas o `finally` de `concluir` chama `encerrarEnvio`, que faz `verNumero` e anota 4770 no diário como nosso. O clique seguinte adota e troca cliente e vendedor. Só anotar número entre `vigiar()` e o fim do envio que passou por `prepararVenda`, e nunca um número que está em `antes`.
20. **R1a, R1b: a prova pela rede engana.** Com `saveOrder` voltando sem gravar, basta outra requisição do Bling terminar no mesmo instante (R1a), ou uma que falhou por falta de internet: `responseStatus` vem 0 e `!(0 >= 400)` passa (R1b). Resultado: "enviado", com Cartão no lugar de Pix. Mínimo: exigir status 200 a 399 e início depois de `saveOrder`. O certo é filtrar pelo endereço do salvamento, que ainda não conhecemos.
21. **R6: atalho do Bling depois da venda.** Se o Bling puser o foco no `#busca_produto` coberto ao abrir a venda nova (suposição), Ctrl+Shift+letra passa, porque `tecla()` só segura Alt e F1 a F12 dentro de campo. O Bling usa esse formato: a busca de venda é Ctrl+Shift+P. O "finalizar" rodou. E o leitor digita no Bling, por baixo. Segurar Ctrl também e devolver o foco para a nossa tela.

## Médio
22. **R2: F5 e lista que não carrega (internet ruim): dois pedidos.** Lista vazia é lida como "não está mais na lista, o caixa pode ter fechado", e o clique seguinte grava o 4801. Sem a prova de que a lista carregou, não oferecer novo envio. E trocar o "clique de novo" por um botão próprio, como "Não foi enviado: criar outro pedido".

## Leve
23. F5 logo depois de salvar: a venda foi, mas a tela volta vazia, sem dizer o número.

# Lote 3 (sobre o 4.0.0-piloto.5, 28/12/2026): aprovado em simulação, com condições
19, 20 (R1a, R1b), 21, 22 e 23 não se repetiram. Os casos anteriores continuam certos. teste-piloto.js: 39 de 39. Orçamento (telas/proposta/teste.js): 25 de 25. O botão "criar outro pedido" com clique duplo cria um só (R2b, em `ataque3.js`).

24. **Médio, não segura o teste (S): número que chega tarde.** Se o Bling numerar o pedido depois que o envio já falhou, o diário fica sem número. Nada é gravado errado, mas a tela não avisa que há um pedido incompleto à vista do caixa, e o clique seguinte fala em "venda aberta" como se fosse de outra pessoa. Se já entrou produto, avisar mesmo sem número.

**Condições para instalar no PC do teste:**
1. Captura do beta 6, ajuste de produto, itens e parcela (inclui o 17) e nova passada aqui sobre a versão ajustada.
2. No teste, comparar no Bling a forma, o total, o vendedor e os produtos de cada pedido, sem confiar só no "enviado" (ressalva do 20). O registro mostra o endereço do salvamento, e a partir dele a prova fica fechada.
3. O gerente cadastra a senha antes (18).
