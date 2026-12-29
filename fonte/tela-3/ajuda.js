AE.ajuda([
  { id: 'pagamento', titulo: 'Qual forma de pagamento eu marco?', alvo: '.t3-formas', passos: [
    'Pergunte ao cliente: "Vai ser no dinheiro, no Pix, no débito ou no crédito?"',
    'Clique na forma certa. Ela fica verde.',
    'No dinheiro, se o cliente disser com quanto vai pagar, digite o valor e veja o troco. Não é obrigatório.',
    'Sem forma escolhida, a venda não vai para o caixa.'] },
  { id: 'duas-formas', titulo: 'O cliente vai pagar de duas formas', alvo: '.t3-dividir', passos: [
    'Clique na primeira forma.',
    'Clique em "Dividir com outra forma" e escolha a segunda.',
    'Digite o valor da primeira. A tela calcula o que falta na segunda.',
    'Errou? Clique em "Tirar" e escolha de novo.'] },
  { id: 'a-prazo', titulo: 'O cliente quer boleto ou pagar a prazo', alvo: '#t3-prazo', passos: [
    'Só vale a partir da 3ª compra. Antes disso, o pagamento é à vista.',
    'O cliente precisa ter cadastro. Se está como Consumidor Final, volte para a primeira tela.',
    'Coloque em quantos dias vence e marque a confirmação.',
    'Na dúvida, chame o responsável antes de marcar.'] },
  { id: 'nao-enviou', titulo: 'Cliquei em enviar e deu erro', alvo: '#ae-avancar', passos: [
    'Leia o aviso vermelho. Ele diz o que não entrou no Bling.',
    'A venda continua na tela. Clique em "Enviar para o caixa" mais uma vez.',
    'Deu erro de novo? Clique em "Tela normal do Bling", faça a venda por lá e avise o responsável.'] },
  { id: 'nao-confirmou', titulo: 'O Bling não confirmou se salvou', alvo: '#ae-avancar', passos: [
    'Peça para o caixa olhar se o pedido chegou.',
    'Clique em "Enviar para o caixa". A tela primeiro procura o pedido, para não duplicar.',
    'O caixa recebeu e a tela não achou? Não envie de novo. Chame o responsável.'] },
]);
