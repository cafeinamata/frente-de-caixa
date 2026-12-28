# Frente de Caixa América: beta 4.0.0-beta.1

Telas novas do balcão para **experimentar**, com vendedores, clientes e produtos de exemplo.

- **Não grava nada no Bling, não chega ao caixa e não emite nota.** Os pedidos de teste saem com número "TESTE-1", "TESTE-2"…
- Funciona **ao lado** do script 3.0.3, que continua ligado e igual. As vendas de verdade seguem por ele.

## Instalar (uma vez em cada computador)
1. No Chrome que já tem o Tampermonkey, abra [este link de instalação](https://github.com/cafeinamata/frente-de-caixa/raw/claude/project-thread-5p0wyt/frente-de-caixa-beta.user.js).
2. O Tampermonkey abre uma página de instalação. Confira o nome **BETA Frente de Caixa América (só teste, não grava)** e clique em **Instalar**.
   - Se não abrir: ícone do Tampermonkey > **Criar um novo script**, apague tudo, cole o conteúdo do arquivo e salve com Ctrl+S.
3. Abra ou recarregue o Frente de Caixa do Bling. No alto, à direita, aparecem dois botões azuis.

## Usar
- **Testar tela nova (beta)**: abre as telas novas. A faixa amarela avisa que é teste. **Fechar o beta** volta ao Bling.
- Vendedor: digite "vend". Produtos: digite "disjuntor", "fita", "cabo" ou "refletor". Cliente: "exemplo".
- Para o desconto acima de 10%, cadastre uma senha **inventada só para o teste**. A senha verdadeira será cadastrada na versão final.
- **Baixar raio-X**: baixa um arquivo com os nomes dos campos da tela, sem valores nem dados de clientes. É o que falta para ligar as telas no Bling de verdade. Abra uma venda antes de clicar e mande o arquivo na conversa. Faça o mesmo na tela de propostas comerciais.

## Tirar o beta e ficar só com o 3.0.3
Ícone do Tampermonkey > **Painel** > desligue a chave do **BETA** (ou clique na lixeira) e recarregue o Bling. O 3.0.3 não foi alterado, então não precisa reinstalar nada.

## O que ainda não funciona
- Buscar vendedor, cliente e produto de verdade, e gravar pedido ou proposta.
- A conferência da forma de pagamento no caixa não está neste beta: ela mexe no botão "Finalizar venda" de verdade e será testada à parte.
- O beta só foi testado em simulação, ainda não na página real do Bling.
