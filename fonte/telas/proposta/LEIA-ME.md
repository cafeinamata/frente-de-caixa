# Orçamento: tela e página de propostas do Bling

- **Frente de Caixa:** `tela.js`, `tela.css`, `bling.js`, `ajuda.js`. O botão deixa um bilhete na aba e vai para `orcamentos.php#add`.
- **Página de propostas:** `orcamento-bling.js` e `orcamento-bling.css`. Partida: `AE.orcamentoBling.iniciar()`, só quando a página é `orcamentos.php`. Precisa antes de `nucleo.js`, `tela.js` e `bling.js`. Sem bilhete, não faz nada.
- **Nunca salva.** Preenche, relê tudo e mostra a faixa. Quem clica em Salvar é a pessoa. Imprimir e WhatsApp ficam na faixa e pedem o número que o Bling deu.
- **Dados:** a venda continua onde o núcleo a guarda (`ae-pdv-venda`, sessionStorage). O bilhete (`ae-pdv-orcamento`) só tem etapa e hora: vale 2 minutos para preencher, uma vez só. "Próximo cliente" apaga os dois.
- `venda.proposta.incerta` = já foi aberta no Bling e pode ter sido salva lá.

**DESLIGADO:** `AE.orcamentoCfg.ligado = false` em `bling.js`. Ligar só depois da captura com dois itens e de um teste com o dono da loja.

**NÃO CONFERIDO:** se `store.state.config.consumidorFinal.id` é o mesmo id que a busca de clientes devolve (se não for, para com aviso); ids da 2ª linha de item; o que as buscas devolvem (suponho `id`, `value`, `label`); `#desconto` recebendo reais; editor em `#observacao`; o que a página faz depois de salvar; se a faixa cobre algum botão do Bling.

Testes: `NODE_PATH=<playwright> node teste.js` (25, com páginas de mentira). `experimentar-orcamento.html` e `tela-orcamento.png` mostram o caminho antigo, de antes desta mudança.
