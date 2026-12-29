# Piloto 4.0.0-piloto.6: a versão que grava no Bling

O arquivo pronto não está no repositório de propósito: `bash fonte/junto/rodar.sh` monta em `fonte/junto/piloto/`.

**Não instalar ainda.** Até aqui só passou em simulação, com uma página de mentira. Faltam: os dois arquivos novos do raio-X, o ajuste dos campos por eles, a caça aos erros e o ok do gerente.

## O que ele faz de diferente
- Grava pedido de verdade no Bling, a partir das telas novas. Em orçamento, abre a página de propostas preenchida para a pessoa conferir e salvar.
- Trava o "Finalizar venda" (clique, atalho de teclado e emissão de nota) **só no computador onde está instalado**, para o teste não virar nota. Clicar em "Tela normal" desliga o piloto e a trava junto.
- Anota cada passo (nome, tempo e mensagem de erro). **Baixar registro** gera o arquivo. A anotação não guarda preço nem o resultado das buscas, mas uma mensagem de erro pode citar o nome do cliente ou do vendedor. Não publique o arquivo.
- Se o 3.0.3 ou o BETA estiver ligado junto, ele avisa e não abre.

## Antes do teste
1. Escolha **um** computador do balcão, num horário calmo, e avise o caixa: **o pedido de teste não pode ser finalizado**. A trava não existe no computador do caixa.
2. Confira que não há venda aberta nesse computador.
3. Tampermonkey > Painel: desligue o 3.0.3 e o BETA. Não apague o 3.0.3.
4. Cole o piloto como script novo (**+**), salve com Ctrl+S e recarregue o Frente de Caixa. Deve aparecer a faixa amarela "TESTE QUE GRAVA NO BLING".
5. O gerente cadastra a senha dele nesse computador, na tela de produtos. Não mande a senha por mensagem.

## O teste
| | Fazer | Certo quando |
|---|---|---|
| 1 | Venda para Consumidor, 2 produtos baratos, uma forma só (Dinheiro ou Pix), Enviar para o caixa | Aparece o número do pedido, e ele chega ao caixa com os mesmos produtos, total, vendedor e forma |
| 2 | Outra venda, com 20% de desconto | Trava em 10%. Com a senha do gerente, passa, e o total no Bling é o mesmo da tela |
| 3 | Orçamento com 2 produtos, Abrir no Bling para salvar | A página de propostas abre preenchida. Confira produtos, preços e total e salve |

**Não confie só na mensagem "enviado".** Em cada pedido, abra no Bling e compare produtos, quantidades, desconto, total, vendedor, cliente e forma de pagamento com o que estava na tela.

Pagamento dividido, a prazo ou parcelado ainda não grava: a tela avisa e não envia.
Se algo falhar, não insista: clique em **Baixar registro** e tire uma foto da tela. Se a mensagem disser que não confirmou o envio, veja no caixa se o pedido chegou antes de tentar de novo.

## Depois
1. **Baixar registro** e mandar na conversa.
2. O gerente exclui no Bling os 2 pedidos e a proposta, conferindo os números antes.
3. Tampermonkey: desligue o PILOTO, ligue o 3.0.3 e recarregue. A loja volta a trabalhar como antes.
