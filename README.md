# Frente de Caixa América: beta 4.0.0-beta.44

Telas novas do balcão, em fase de teste, mas **valendo de verdade**.

- **O pedido é gravado no Bling e aparece na lista em aberto do caixa.** A proposta também é gravada. Depois de enviar, a tela pergunta se é para gerar a NFC-e. Quem recebe do cliente continua sendo o caixa.
- Pedido de treino precisa ser excluído depois no Bling. O nome do script ainda diz "só teste, não grava" para atualizar por cima da versão antiga em vez de criar outra.
- Funciona **ao lado** do script 3.0.3, que continua ligado e igual. Dá para vender por ele a qualquer momento.

## Instalar ou atualizar (em cada computador)
1. No Chrome da loja, que já tem o Tampermonkey, abra [este link de instalação](https://github.com/cafeinamata/frente-de-caixa/raw/claude/project-thread-3koygc/frente-de-caixa-beta.user.js).
2. Confira o nome **BETA Frente de Caixa América** e a versão 4.0.0-beta.44, e clique em **Instalar** (ou **Atualizar**, se já tiver um beta anterior).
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

## O que mudou no beta 44
- Depois do login, a tela nova confirma sozinha a janela "Selecione uma loja" do Bling, mas só quando ela diz que o caixa já está aberto. Se o caixa não estiver aberto, nada é clicado e aparece o aviso "Falta escolher o caixa", porque ali o Ok abriria um caixa novo.

## O que mudou no beta 43
- A tela nova entra sozinha também na janela que o Chrome cria para o Bling, que ele chama de "minimal-ui". No beta 42 ela esperava só "standalone" e não abria.

## O que mudou no beta 42
- Atalho na área de trabalho: no Chrome, com a tela nova aberta, menu dos três pontos, "Transmitir, salvar e compartilhar", "Instalar página como app". O ícone abre uma janela só do sistema, sem abas, e a tela nova entra sozinha, também depois do login. A senha do Bling não fica no atalho.
- Nas abas comuns nada muda: a tela nova abre pelo botão BETA. Com ela aberta, a aba mostra o nome e o ícone da América.

## O que mudou no beta 41
- O gerente pode mudar o preço de cada produto: "Mudar preço", embaixo do nome, com a senha do gerente (a mesma do desconto, guardada só naquele computador). Digitou uma vez, vale até o próximo cliente.
- O preço novo vale só naquela venda ou naquele orçamento. O cadastro do produto no Bling não muda.
- "Mudar orçamento" aceita a validade que a proposta já tinha, mesmo 0 (antes travava em "A validade precisa ser de 1 a 365 dias").
- "Usar este NCM e gerar NFC-e" passou a gravar como a tela de Produtos do Bling grava (o jeito antigo não existe dentro do Bling). Produto com foto, fornecedor, marcador, variação ou loja virtual é recusado, para não apagar nada: nele, o NCM é preenchido no cadastro.

## O que mudou no beta 40
- Propostas ganhou o botão "Mudar orçamento": abre a proposta salva na tela, muda produtos, quantidades, desconto, vendedor ou cliente e salva na mesma proposta, com o mesmo número. Não vira venda.
- Os produtos que já estavam mantêm o preço da proposta; os que entram depois vêm com o preço de hoje.
- Não abre para mudar: proposta que já virou venda, com produto sem cadastro, frete, parcelas ou anexo (mude pela tela do Bling). Se alguém mudou a proposta em outro lugar no meio, a tela avisa e não grava por cima.
- Correção: proposta com desconto por produto abria com valor menor em "Gerar venda", porque o Bling devolve o total da linha com o desconto aplicado duas vezes. Agora vale quantidade x preço quando fecha com o total dos produtos.
- O Vigia de Propostas só imprime proposta nova. A mudada sai pelo botão "Imprimir neste computador".

## O que mudou no beta 39
- Se o Bling estiver sem caixa escolhido, a tela nova avisa logo ("Falta escolher o caixa"), e não só no envio. O botão mostra a janela do Bling; depois do Ok a tela nova volta sozinha, com a venda guardada.

## O que mudou no beta 38
- A luminária do lado direito virou uma lâmpada de filamento ST64 pendurada pelo fio. Ao escolher o vendedor, o filamento esquenta, a luz abre e a lâmpada balança. É só enfeite: não segura a venda e fica parada com "reduzir movimento" ligado.
- Os botões de baixo não mudam mais de lugar: **Limpar venda** e **Voltar** ficam sempre no mesmo ponto, apagados quando não servem.
- **Troco grande** no pagamento em dinheiro, com botões do valor certo e das notas. Se o valor não cobre, mostra quanto falta.
- A pergunta da NFC-e no fim ficou maior, com o total em destaque. Limpar e Voltar somem depois que o pedido foi enviado.
- **Boleto** não aparece mais entre as formas de pagamento da tela nova. O cadastro do Bling não muda.
- O total aparece só no canto de baixo. Produtos e desconto aparecem quando houver desconto.

## O que mudou no beta 37
- **Imprimir para o cliente?** A pergunta agora vem antes de salvar o orçamento. No sim, a proposta leva uma marca na observação interna e o **Vigia de Propostas** (`vigia-propostas.user.js`) imprime a folha do Bling no BALCAOFE, venha ela do balcão ou do caixa. No não, só salva.
- O Vigia de Propostas roda no computador da impressora de folha, com Vendas > Propostas comerciais aberta, e só imprime depois do clique em **Ligar neste computador**. Só lê o Bling. Para a folha sair sem a janela do Chrome, abra o Chrome pelo atalho com `--kiosk-printing`.
- Instale os dois juntos: sem o Vigia ligado, o "Sim" salva e nada sai no papel.

## O que mudou no beta 36
- Embaixo do campo do NCM aparecem até 3 sugestões, tiradas dos produtos parecidos do cadastro, e o NCM padrão. Cada uma mostra um produto que já usa aquele número, e um clique preenche o campo.

## O que mudou no beta 35
- Produto sem NCM não trava mais a NFC-e: o número já vem preenchido (o mais usado nos produtos parecidos ou, se não houver, o padrão 8536.90.90) e um clique grava no cadastro, fecha a venda e gera a nota.

## O que mudou no beta 34
- Na venda gerada de uma proposta saiu o quadro "Veio da proposta" com a escolha entre o preço dela e o de hoje. Vale sempre o preço da proposta. Só aparece aviso se um item ficou de fora ou se a proposta tinha frete.

## O que mudou no beta 33
Feito sobre o beta 22, com o mesmo visual. Os betas 30 a 32, de visual novo, foram para a loja em 30/12 e voltaram: o pessoal se confundiu mais com eles.

- **Quantas unidades?** Ao colocar um produto, a tela pergunta a quantidade. O produto já entra com 1, e o leitor segue sem responder. Na Pesquisa avançada não pergunta: cada clique soma 1.
- **Gerar venda**, no histórico de propostas: abre a venda com vendedor, cliente, produtos, quantidades e desconto. Vale o preço da proposta. Se já houver uma venda na tela, pede para terminar ou limpar antes. Item sem cadastro de produto fica de fora, e a tela avisa.
- O pedido leva "Veio da proposta N" na observação interna. O Bling não marca a proposta como vendida: só o computador que gerou a venda avisa se tentarem de novo.
- **Mais segurança.** O Enter do leitor, ou um Enter a mais logo depois de enviar, não gera a NFC-e.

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
