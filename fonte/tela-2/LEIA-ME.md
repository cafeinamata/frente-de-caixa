# Tela 2: produtos, quantidade e desconto

Encaixe conforme `base/BASE.md`. Grava só `itens` e `desconto`; do Bling usa só `buscarProdutos`.

- Limite de desconto: `REGRAS` no alto de `tela.js`. Até 10%, acima bloqueia. Definido pelo dono da loja em 28/12/2026.
- Enquanto a pessoa digita algo inválido, `qtd` fica 0 e `desconto.valor` fica -1. `validar()` barra os dois, então nunca chegam à próxima tela.
- "Fechar por" vira desconto em R$. Se a lista mudar depois, o desconto sai e a tela pede o valor de novo.
- `buscarProdutos` pode devolver também `gtin`, para o leitor acertar em cheio quando há vários resultados.
- Teste: `node teste.js` (41 casos, em simulação). Para experimentar: `simulacao.html`.

## Senha do gerente (pedido do dono da loja em 28/12/2026)
- Acima do limite, a tela oferece "Liberar com a senha do gerente". Grava `venda.liberacao = { retrato, pct, em }`.
- `retrato` são os produtos, quantidades, preços e desconto. Mudou algo, a liberação não vale mais. `validar()` confere, e o núcleo roda `validar()` de novo antes de gravar, então vale para venda e orçamento sem código nas outras telas.
- A senha é cadastrada em cada PC, na própria tela, e fica no `localStorage` embaralhada (PBKDF2, chave `ae-pdv-gerente`). Trocar exige a senha atual. 5 erros seguidos travam por 1 minuto.
- **Na instalação, o dono da loja deve cadastrar a senha na hora.** Enquanto não houver senha, qualquer pessoa pode cadastrar.
- Esqueceu a senha: apagar `ae-pdv-gerente` nas ferramentas do navegador daquele PC e cadastrar de novo.
- É uma trava de balcão, não um cofre: quem entende de computador consegue contornar.

## Ponte com o Bling (`bling.js`)
Escrita com os campos vistos no raio-X de 28/12/2026. Testada só no PDV de mentira: `node teste-bling.js` (25 casos, `falso-pdv.html`).
- `buscarProdutos` chama a função de busca do próprio `#busca_produto`. Resultado sem id é aviso do Bling (visto com "cabo" em 28/12): é descartado, e se só vier aviso a tela mostra o texto dele.
- `lancarItens` escolhe o produto, confere preço, quantidade e subtotal na tela do Bling, clica em `#inserir_produto` e espera `store.state.items` crescer. No fim aplica o desconto em R$ e confere `#total_venda`.
- Não altera preço, não apaga item e não toca em nada da lista "Proibido". O que não bate vira aviso e para.
- Tempo: para sozinho em 11 s (`AE.limitesTela2.total`), dizendo quantos entraram. Só um envio por vez.
- Nova tentativa: continua de onde parou. Se a lista mudou, ou se a venda do Bling já tinha outros produtos, para e manda para a tela normal.

## NÃO CONFERIDO (depende do próximo raio-X ou de um teste no Bling)
1. Nomes das chaves e formato do preço em cada resultado da busca (`traduzir`). Na imagem de novembro o preço da lista aparece carregando à parte; se não vier no resultado, a busca falha com aviso.
2. Formato de um item em `store.state.items`. Hoje só a quantidade de itens e a soma são conferidas.
3. Se `#qtde`, `#valor_desconto`, `#sub_total` e `#total_venda` recalculam com a aba Pagamento fechada.
4. O que `#desconto_venda_button` faz ao clicar, e se o limite de desconto do vendedor no Bling barra os nossos 10%.
