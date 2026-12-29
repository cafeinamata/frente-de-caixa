# Visual da América, versão 2: painel de comando

Pedido do dono da loja em 28/12: mais bonito, capricho de jogo, "mais comercial, talvez mais bruto".
**Aprovada por ele em 28/12, 13:48 UTC**, com um pedido: troca de etapa sem cara de jogo (a chapa vermelha que cortava a tela saiu, não voltar com ela).

- Já adotado: `junto/juntar.py` e `junto/juntar-beta.py` usam esta pasta.
- Mesmos nomes de classe, mesma estrutura e mesmo ponto de entrada da versão 1. Para adotar: trocar `visual-america/america.css` e `america.js` pelos daqui (ou apontar juntar.py e juntar-beta.py para `visual-america-2/`).
- Chave geral gira quando vendedor e cliente estão escolhidos; barramento de cobre acende por etapa; escolhas são disjuntores; faixa com o número do pedido no fim.
- Som: feito na hora, sem arquivo. Nasce desligado; o botão no topo liga e cada PC guarda a escolha (`ae-som`). Na simulação nasce ligado (`AE.som = true` antes de america.js).
- `estilo.css` é a fonte; `america.css` é gerado por `python3 montar.py`. Não editar o gerado. CSS sem crase, `${` ou barra invertida.
- Só anima transform e opacity. Botão nunca anda durante o clique. Com "movimento reduzido" nada se move.
- Letra: Saira Condensed (licença OFL em marca/). Textos corridos seguem em Inter.
- Testes: `node teste/teste.js`.
