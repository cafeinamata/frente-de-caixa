# Frente de Caixa América: beta 4.0.0-beta.32

Telas novas do balcão, em fase de teste, mas **valendo de verdade**.

- **O pedido é gravado no Bling e aparece na lista em aberto do caixa.** A proposta também é gravada. Depois de enviar, a tela pergunta se é para gerar a NFC-e. Quem recebe do cliente continua sendo o caixa.
- Pedido de treino precisa ser excluído depois no Bling. O nome do script ainda diz "só teste, não grava" para atualizar por cima da versão antiga em vez de criar outra.
- Funciona **ao lado** do script 3.0.3, que continua ligado e igual. Dá para vender por ele a qualquer momento.

## Instalar ou atualizar (em cada computador)
1. No Chrome da loja, que já tem o Tampermonkey, abra [este link de instalação](https://github.com/cafeinamata/frente-de-caixa/raw/claude/project-thread-3koygc/frente-de-caixa-beta.user.js).
2. Confira o nome **BETA Frente de Caixa América** e a versão 4.0.0-beta.32, e clique em **Instalar** (ou **Atualizar**, se já tiver um beta anterior).
   - Se a página não abrir: abra `frente-de-caixa-beta.user.js` aqui no GitHub e clique em **Copy raw file**. No ícone do Tampermonkey > **Painel**, clique no **+** ou, se já existir, no nome do **BETA** (não abra o 3.0.3). Apague tudo, cole e salve com Ctrl+S.
3. Abra ou recarregue o Frente de Caixa do Bling. No alto, à direita, aparece um botão amarelo **BETA**, com as duas opções dentro.

## Usar
- **Abrir a tela nova**: abre as telas novas. A venda vale de verdade. **Tela normal do Bling**, embaixo, volta ao Bling.
- Vendedor, cliente e produto: digite como no Bling. O nome do produto aparece primeiro; preço e estoque chegam logo depois.
- Para o desconto acima de 10%, o gerente cadastra uma senha neste computador.
- **Raio-X com passo a passo**: abre uma lista pequena que marca sozinha o que já está na tela e destaca o próximo campo. O botão **Baixar raio-X** só libera quando tudo estiver marcado. O arquivo leva só nomes e formato dos campos, sem valores nem dados de clientes. Faça em venda nova, sem vendedor, e em proposta nova; não envie, não finalize e não salve. Não publique o arquivo aqui: mande na conversa.

## Tirar o beta e ficar só com o 3.0.3
Ícone do Tampermonkey > **Painel** > desligue a chave do **BETA** (ou clique na lixeira) e recarregue o Bling. O 3.0.3 não foi alterado, então não precisa reinstalar nada.

## O que ainda não funciona
- A conferência da forma de pagamento no caixa não está neste beta: ela mexe no botão "Finalizar venda" de verdade e será testada à parte.
- O beta 1 já abriu na página real do Bling e fez uma venda de exemplo. Orçamento, senha do gerente, pagamento dividido e leitor de código só foram testados em simulação.

## O que mudou no beta 2
- A venda termina com "TESTE: não vale".
- Os dois botões azuis viraram um botão só.
- Saíram do arquivo o CNPJ, o endereço da loja e o nome do gerente.

## O que mudou no beta 3
- A tela de teste cobre o Bling inteiro. O menu e a lista de pedidos voltam ao clicar em "Fechar o teste".
- O raio-X também mostra o formato das buscas e das formas de pagamento.

## O que mudou no beta 4
- Visual com a cara da América: logotipo, fio que acende a cada etapa e animações curtas.

## O que mudou no beta 7
- As buscas de vendedor, cliente e produto, o preço, o estoque e as formas de pagamento vêm do Bling. É só leitura: nada é gravado.
- Em janela pequena, o botão "Fechar o teste" fica à esquerda, longe da aba "Vendas do dia".

## O que mudou no beta 32
- **Gerar venda**, no histórico de propostas: abre a venda com vendedor, cliente, produtos, quantidades e desconto da proposta. Se havia uma venda na tela, ela vai para a espera.
- **Vale o preço da proposta.** Quando o de hoje é outro, a tela mostra os dois e a pessoa escolhe, produto por produto ou todos de uma vez.
- Proposta que já virou venda pede um segundo clique. O Bling não marca a proposta quando o pedido nasce por aqui, então quem lembra é o computador que gerou a venda. O pedido leva "Veio da proposta N" na observação interna.
- Item sem cadastro de produto não entra na venda, e a tela diz qual foi.

## O que mudou no beta 31

- **Quantas unidades?** Ao colocar um produto, a tela pergunta a quantidade, com o cursor já no campo: digitar e Enter, ou clicar em uma quantia pronta. Produto vendido por metro pergunta "Quantos metros?". Mostra o valor e avisa se passar do estoque.
- **Não trava o leitor.** O produto já entra com 1. Passar o próximo no leitor, ou digitar outro nome, segue sem responder.

## O que mudou no beta 30

Etapa 1 da proposta do balcão novo. O que é gravado no Bling não mudou: é igual ao beta 22.

- **Tela nova.** Três lâmpadas no alto acendem conforme a venda anda. A lista de produtos, o total e o botão de seguir ficam sempre à direita, em todas as telas.
- **Busca única.** Os resultados aparecem na própria tela, com código, marca, estoque, preço e a cor do fio, e os que têm estoque vêm primeiro. Substitui a janela da Pesquisa avançada. O leitor continua igual. Produto em falta ganha "Ver parecidos". Sem nada digitado, aparecem os vendidos há pouco neste balcão.
- **Venda em espera.** Guarda até 5 vendas, só neste computador e só até o fim do dia. Ao continuar, confere os preços no Bling e avisa se algum mudou. Um envio que o Bling não confirmou não pode ir para a espera.
- **Pagamento mais rápido.** Teclas 1, 2, 3 escolhem a forma, quantias prontas mostram o troco, e as parcelas aparecem com o valor de cada uma.
- **Teclado.** F9 segue, F2 vai para a busca, F1 abre a ajuda.
- **Mais segurança.** Depois de enviar, o cursor não fica mais em cima de "Gerar NFC-e": um Enter a mais, ou o leitor, não emite nota.

## O que mudou no beta 22
- **Cadastrar cliente** direto na venda: quando a busca não acha o nome, abrem os campos nome, celular e CPF. Confere o CPF, avisa se já existe cadastro e só grava no Bling no clique em "Cadastrar e usar na venda". Só o nome é obrigatório.

## O que mudou no beta 21
- No histórico de vendas, **Imprimir no caixa**: o balcão pede e o Vigia NFC-e 0.5.0 (`vigia-nfce.user.js`, nesta branch) imprime uma via da nota no caixa. O recado vai por um produto inativo do Bling. Se o caixa não responder em 25 segundos, o pedido é retirado e a tela avisa.

## O que mudou no beta 20
- Dois botões no alto da tela nova, cada um com a sua tela: **Vendas** (o antigo Vendas do dia, com cupom e reimpressão) e **Propostas** (produtos, total e impressão da folha). Dá para ver hoje, ontem, outro dia e, nas propostas, os últimos 30 dias. Só lê o Bling. Não precisa mais instalar o Vendas do dia à parte.

## O que mudou no beta 19
- **Pesquisa avançada** na tela de produtos: abre a lista completa do Bling, com código, estoque e preço, e o filtro **Só com estoque**. A janela fica aberta para colocar vários produtos.

## O que mudou no beta 18
- Antes de finalizar a venda para gerar a NFC-e, a tela confere se todos os produtos têm NCM. Se faltar, sugere o NCM mais usado nos produtos parecidos; um clique grava no cadastro do produto e gera a nota. NCM já preenchido nunca é trocado.

## O que mudou no beta 17
- A faixa amarela do alto saiu, e a tela nova ocupa a janela inteira. A versão aparece em letra pequena, embaixo. Para sair, use **Tela normal do Bling**.

## O que mudou no beta 16
- No computador do caixa (onde o Vigia NFC-e está ligado) a proposta é salva, mas não é impressa, porque a impressora de lá é a térmica.

## O que mudou no beta 15
- Quando a NFC-e é autorizada, a tela volta sozinha para o início, pronta para o próximo cliente. Se houver algum aviso para ler, ela espera o clique em Próximo cliente.
- Depois de imprimir a proposta, a tela também volta ao início, 15 segundos depois. Nesse tempo dá para imprimir de novo.

## O que mudou no beta 14
- Depois de enviar o pedido, a tela pergunta se é para **gerar a NFC-e**. No sim, ela finaliza a venda no Bling e emite a nota, que o Vigia NFC-e imprime no caixa. No não, o pedido fica em aberto na lista do caixa, como antes.
- **A nota vale de verdade.** Se o cliente desistir depois dela, é preciso cancelar no Bling.
- Se o Bling não responder, o botão Conferir procura a nota antes de pedir outra. Se alguém mudou o pedido no caixa, a tela não finaliza por cima.
- Depois de enviado, o pedido não volta para edição na tela nova, para não sair em dobro.

## O que mudou no beta 13
- **A venda agora é enviada de verdade**: o pedido fica em aberto no Bling, na lista do caixa, com vendedor, cliente, produtos, desconto e forma de pagamento.
- Se o Bling não confirmar, a tela procura o pedido antes de mandar outro, para não duplicar.
- Vencimentos: débito no dia; dinheiro, Pix e crédito à vista no dia seguinte; crédito parcelado mês a mês; a prazo nos dias digitados. O valor em dinheiro e o troco vão na observação interna.

## O que mudou no beta 12
- Dá para trocar de tela clicando nas fases do alto (Início, Produtos, Pagamento ou Orçamento). Para avançar, a tela confere o que falta, igual ao botão de baixo.

## O que mudou no beta 11
- **A proposta agora é gravada de verdade** em Vendas > Propostas comerciais, e a impressão usa a folha de proposta do próprio Bling. A venda continua de mentira.

## O que mudou no beta 10
- No orçamento, depois de salvar a tela pergunta se é para imprimir e abre a impressão com uma folha A4. Salvar ainda é de mentira, e a folha sai marcada como teste.

## O que mudou no beta 9
- A tela nova ocupa a página inteira, para trabalhar em F11: a barra de cima e a lista de pedidos do Bling somem enquanto ela está aberta.
- A sugestão de endereço do Chrome não deve mais cobrir a lista de clientes. A busca por CPF ou CNPJ pede o número completo.

## O que mudou no beta 8
- A venda já começa com **Consumidor** marcado. Para identificar o cliente, clique em **Identificar cliente**.
