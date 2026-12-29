# Vigia NFC-e 0.3.0: imprime sozinho cada NFC-e nova

Pedido do dono da loja (28/12/2026): no caixa fica aberta a lista de NFC-e do Bling. Entrou nota nova, imprime. Só novas, conferindo a cada 5 segundos.

**Teste no caixa em 28/12 (0.2.1):** achou sozinho a nota nova e abriu a impressão na MP-4200 TH, mas o Chrome esperou um clique. A 0.3.0 só passou em simulação e no Chromium com a janela de impressão de verdade.

## Arquivos
- `nucleo.js`: quais notas imprimir, fila, relógio, uma aba só. `tela.js`: ponte com o Bling e quadro na tela. `montar.sh` junta os dois em `vigia-nfce.user.js`.
- `teste-nucleo.js` (15), `teste-tela.js` (14) e `teste-janela.js` (`xvfb-run -a node teste-janela.js direto` e `janela`): rodar a cada mudança.
- `captura-0.1.0.user.js`: a captura guiada, caso o Bling mude a tela.

## Regras
- O que já está na lista ao ligar não imprime. Nota nova = id maior que o maior de quando ligou.
- Recarregou em até 3 minutos: continua de onde parou. Mais que isso: as que saíram com a tela fechada aparecem no quadro como "não impressa", com botão.
- Só nota autorizada (código 6 na tela do Bling; na API é 5). Recusada só avisa. Mais de 20 de uma vez: não imprime, avisa.
- Marca antes de imprimir: na dúvida, não sai em dobro.
- Nunca emite, cancela ou altera nota.

## Como fala com o Bling
- Lista: repete o pedido `listarNFCes` que a própria página faz ao abrir (`services/nfces.server.php`), só com as datas de ontem e hoje. Filtro na tela não interfere.
- Impressão: abre `doc.view.danfe.nfce.php?idNota=` num quadro escondido e chama `print()` uma vez.
- Roda também em `pdv.php`, só para mostrar os avisos.

## Janela de impressão do Chrome
- `print()` volta na hora; o fim é o evento `afterprint`. Direto leva menos de 1,5 s. Com a janela, a aba da lista fica congelada até alguém clicar, e a nota seguinte espera a vez.
- Com a aba congelada, quem avisa é o Frente de Caixa, pela chave `ae-vigia-janela`.
- O Chrome não conta se a pessoa imprimiu ou cancelou: o quadro diz "confira no papel", nunca "enviada".

## Limites
- O navegador não conta se faltou papel ou se a impressora está desligada. "Enviada" quer dizer enviada.
- Sem `--kiosk-printing` no atalho do Chrome, cada nota abre a janela de impressão e espera um clique. Com ele, tudo que for impresso nesse Chrome vai direto para a impressora padrão do Windows.
- Ao ligar com perfil caixa, grava '0' em `ae-pdv-auto-imprimir` (3.0.3 e versão 4) e devolve ao desligar. O Frente de Caixa só lê isso ao recarregar.
- Ligar em dois computadores imprime em dobro.
