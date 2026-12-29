AE.ajuda([
  { id: 'vendedor', titulo: 'Meu nome não aparece', alvo: '#t1-vendedor', passos: ['Digite só as 2 primeiras letras do nome, sem acento.', 'Espere a lista abrir e clique no seu nome.', 'Se aparecer "Nenhum vendedor com esse nome", chame o responsável. O cadastro de vendedor é feito no Bling.'] },
  { id: 'vendedor-errado', titulo: 'Marquei o vendedor errado', alvo: '#t1-vendedor', passos: ['Clique em Trocar, ao lado do nome.', 'Escolha o nome certo.'] },
  { id: 'cliente', titulo: 'Não acho o cliente', alvo: '#t1-cliente', passos: ['Procure pelo CPF ou CNPJ, que é mais certeiro que o nome.', 'Pelo nome, tente só o primeiro nome ou só o sobrenome.', 'Se não achar, marque Consumidor para não parar a venda, ou chame o responsável para cadastrar.'] },
  { id: 'consumidor', titulo: 'Quando marcar Consumidor', alvo: '#t1-cliente', passos: ['Marque Consumidor quando o cliente não quer se identificar.', 'Se ele quer CPF ou CNPJ na nota, clique em Identificar cliente.'] },
  { id: 'tipo', titulo: 'Venda ou só orçamento?', alvo: '#t1-tipo', passos: ['Marque Venda se o cliente vai levar e pagar agora.', 'Marque Só orçamento se ele quer apenas saber o preço. Nada é cobrado.', 'Marcou errado? Volte ao Início e troque. Os produtos continuam na tela.'] },
  { id: 'sem-resposta', titulo: 'Apareceu "O Bling não respondeu"', alvo: '#t1-vendedor', passos: ['Aperte Enter no campo para procurar de novo.', 'Se continuar, veja se a internet está funcionando.', 'Se o Bling pediu login, entre de novo e recomece a venda.'] },
]);
