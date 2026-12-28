# Frente de Caixa América: beta 4.0.0-beta.5

Telas novas do balcão para **experimentar**, com vendedores, clientes e produtos de exemplo.

- **Não grava nada no Bling, não chega ao caixa e não emite nota.** No fim aparece "TESTE: esta venda não vale".
- Funciona **ao lado** do script 3.0.3, que continua ligado e igual. As vendas de verdade seguem por ele.

## Instalar ou atualizar (em cada computador)
1. No Chrome da loja, que já tem o Tampermonkey, abra [este link de instalação](https://github.com/cafeinamata/frente-de-caixa/raw/claude/project-thread-5p0wyt/frente-de-caixa-beta.user.js).
2. Confira o nome **BETA Frente de Caixa América** e a versão 4.0.0-beta.5, e clique em **Instalar** (ou **Atualizar**, se já tiver um beta anterior).
   - Se a página não abrir: abra `frente-de-caixa-beta.user.js` aqui no GitHub e clique em **Copy raw file**. No ícone do Tampermonkey > **Painel**, clique no **+** ou, se já existir, no nome do **BETA** (não abra o 3.0.3). Apague tudo, cole e salve com Ctrl+S.
3. Abra ou recarregue o Frente de Caixa do Bling. No alto, à direita, aparece um botão amarelo **BETA**, com as duas opções dentro.

## Usar
- **Testar a tela nova (não vale venda)**: abre as telas novas. A faixa amarela avisa que é teste. **Fechar o teste** volta ao Bling.
- Vendedor: digite "vend". Produtos: digite "disjuntor", "fita", "cabo" ou "refletor". Cliente: "exemplo".
- Para o desconto acima de 10%, cadastre uma senha **inventada só para o teste**. A senha verdadeira será cadastrada na versão final.
- **Baixar raio-X**: baixa um arquivo com os nomes dos campos da tela, sem valores nem dados de clientes. É o que falta para ligar as telas no Bling de verdade. Ele também faz três buscas (vendedor, cliente e produto) só para ver o formato da resposta. Não publique o arquivo aqui: mande na conversa.

## Tirar o beta e ficar só com o 3.0.3
Ícone do Tampermonkey > **Painel** > desligue a chave do **BETA** (ou clique na lixeira) e recarregue o Bling. O 3.0.3 não foi alterado, então não precisa reinstalar nada.

## O que ainda não funciona
- Buscar vendedor, cliente e produto de verdade, e gravar pedido ou proposta.
- A conferência da forma de pagamento no caixa não está neste beta: ela mexe no botão "Finalizar venda" de verdade e será testada à parte.
- O beta 1 já abriu na página real do Bling e fez uma venda de exemplo. Orçamento, senha do gerente, pagamento dividido e leitor de código só foram testados em simulação.

## O que mudou no beta 2
- A venda e o orçamento de exemplo terminam com "TESTE: não vale". Impressão e texto do WhatsApp também saem marcados como teste.
- Os dois botões azuis viraram um botão só.
- Saíram do arquivo o CNPJ, o endereço da loja e o nome do gerente.

## O que mudou no beta 3
- A tela de teste fica só sobre o painel "Venda": o menu e a lista de pedidos do Bling continuam à vista.
- O raio-X também mostra o formato das buscas e das formas de pagamento.

## O que mudou no beta 4
- Visual com a cara da América: logotipo, fio que acende a cada etapa e animações curtas.
- No fim do orçamento, a versão final vai abrir a página de propostas do Bling já preenchida, para conferir e salvar lá.
