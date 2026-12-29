# Vendas do dia 0.1.0: aba no Frente de Caixa

Pedido do dono da loja (29/12/2026): uma aba na tela do Frente de Caixa com as vendas do dia, para conferir uma venda ou imprimir de novo.

**Só passou em simulação.** Falta abrir no Bling de verdade.

## O que faz
- Botão "Vendas do dia" no alto de `pdv.php`, no balcão e no caixa. Funciona ao lado do 3.0.3, do beta, do piloto e do Vigia.
- Lista as NFC-e de hoje ou de ontem: hora, nota, pedido, cliente, valor. Procura por qualquer um deles ou pelo QR Code do cupom.
- Clicar na venda mostra o cupom do Bling. "Imprimir de novo" imprime esse cupom na impressora daquele computador.
- Embaixo, os pedidos em aberto que ainda não têm nota (`store.state.pendingOrders`).
- Nunca emite, cancela ou altera nota. O Vigia não reage: ele só imprime nota com número novo.

## Como fala com o Bling
- Abre `nfces.php` num quadro escondido e repete o pedido `listarNFCes` que a página faz ao abrir, só com a data do dia. O quadro só existe depois do primeiro clique e sai 10 minutos depois de fechar a aba.
- Cupom: `doc.view.danfe.nfce.php?idNota=`. O Bling manda imprimir sozinho ao abrir; o script segura e só imprime no clique.
- O quadro da lista é `sandbox`: se cair no login, não troca a página do caixa nem perde a venda aberta.

## Limites
- Venda com NF-e (nota grande) não aparece. Vendedor também não: a lista do Bling não traz.
- Só vai até 100 notas por dia, a primeira página do Bling; passando disso, avisa.
- Se o Bling proibir abrir `nfces.php` dentro de outra página, aparece "Não consegui abrir a lista". Não foi possível conferir isso daqui.

## Arquivos
`nota.js` (quadros), `tela.js` (aba), `estilo.css`. `python3 montar.py` gera `vendas-do-dia.user.js`. `node teste.js` a cada mudança.
