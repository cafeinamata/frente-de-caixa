# Passagem do Frente de Caixa (29/12/2026)

Para quem continua este trabalho sem ter visto a conversa anterior. Este repositório é **público**, então nomes de pessoas, de computadores e dados da loja ficaram de fora.

## Em uma frase
Scripts do Tampermonkey que rodam por cima do PDV do Bling (`pdv.php`) de uma loja de material elétrico, para todo funcionário vender do mesmo jeito. As telas novas estão prontas em simulação. **A versão que grava no Bling ainda não foi usada no Bling de verdade.**

## Próximo passo
1. Receber do dono da loja os **dois raio-X do beta 6** (pedidos em 28/12, ainda não chegaram). Passo a passo mais abaixo.
2. Escrever o que for novo em `fonte/bling-por-dentro.md` e ajustar `bling.js` das telas 2 e 3 e a proposta: formato do produto na busca, `store.state.items`, linha da forma de pagamento, parcelas, segunda linha da proposta.
3. Conferir também o valor da parcela contra o total, em `conferirPagamento` (item 17 de `fonte/caca-erros/ACHADOS.md`). Com desconto ela pode ficar no valor antigo.
4. Subir o número do piloto (`P` em `fonte/junto/juntar.py`), rodar os testes e fazer outra caça aos erros, de preferência por quem não escreveu o código.
5. Com o ok do dono, fazer o teste em **um** computador, pelo roteiro de `fonte/piloto/LEIA-ME.md`.

## O que existe e onde está instalado

| Script | Versão | Faz | Situação |
|---|---|---|---|
| Frente de Caixa | 3.0.3 | É o que a loja usa hoje para vender | Instalado nos 4 computadores desde 30/11, pelo que o dono contou. Não alterado. Cópia em `fonte/base/` |
| BETA | 4.0.0-beta.6 | Telas novas com dados de exemplo e o raio-X guiado. Não grava | Um computador do balcão teve o beta 1, confirmado, e depois uma versão mais nova. **Não sabemos se já é o beta 6** |
| PILOTO | 4.0.0-piloto.6 | Grava pedido de verdade | **Não instalado em lugar nenhum. Não instalar ainda** |
| Vigia NFC-e | 0.3.0 | No caixa, imprime sozinho cada NFC-e nova | Em uso no computador do caixa. A 0.2.1 imprimiu lá em 28/12, e o dono disse que "funcionou bem". Não sabemos se a 0.3.0 e o atalho com `--kiosk-printing` foram instalados |
| Vendas do dia | 0.1.0 | Aba para ver e reimprimir vendas de hoje e de ontem | Link entregue em 29/12. **Só simulada**, sem retorno dele |

## Links de instalação em uso: não quebrar
- BETA: branch `claude/project-thread-5p0wyt` (é a principal do repositório). O link aponta para a branch, então **subir um arquivo novo nela muda o que as pessoas instalam**.
  `https://github.com/cafeinamata/frente-de-caixa/raw/claude/project-thread-5p0wyt/frente-de-caixa-beta.user.js`
- Vigia: branch `claude/project-thread-4ioht5`, link pelo número do commit `b9df8ae`.
  `https://raw.githubusercontent.com/cafeinamata/frente-de-caixa/b9df8aeadf6afcde3735ef46a1aea50f04c382f5/vigia-nfce.user.js`
- Vendas do dia: branch `claude/project-thread-7vj4pj`, commit `cb8c028`.
  `https://raw.githubusercontent.com/cafeinamata/frente-de-caixa/cb8c0280f4dcc6a1243a0a32d7b3a081abf73fee/vendas-do-dia.user.js`

Não apague essas três branches. Link de branch pode entregar a versão anterior por alguns minutos depois de um envio; link com o número do commit, não.

## Esta branch
`claude/passagem-frente-de-caixa` reúne tudo. Na raiz estão os três scripts instaláveis, iguais aos publicados. Em `fonte/`:

| Pasta | O que é |
|---|---|
| `base/` | Núcleo, ajuda, estilo e **`BASE.md`, as regras de como as telas se encaixam** |
| `tela-1/` `tela-2/` `tela-3/` `telas/proposta/` | Vendedor e cliente; produtos e desconto; pagamento e envio; orçamento. Cada uma com `tela.js`, `bling.js` (a ligação com o Bling), `ajuda.js` e testes |
| `visual-america-2/` | Visual aprovado, com logotipo e letra |
| `junto/` | Montagem do piloto e do beta, e os testes do conjunto |
| `piloto/` | Roteiro do teste com venda real |
| `caca-erros/` | Os 24 erros achados e os scripts que os provocam |
| `raio-x/` | Captura guiada, versão 1.2.0 (já vai dentro do beta 6) |
| `vigia-nfce/` `vendas-do-dia/` | Fontes dos dois scripts separados |
| `rascunho-3.1.0/` | Trava de forma de pagamento para o computador do caixa, que continua na tela do Bling. Já está dentro da montagem. Não instalar o arquivo avulso |
| `bling-por-dentro.md` | Campos e funções do Bling já vistos, e a lista do que é proibido chamar |

**Montar e testar:** `bash fonte/junto/rodar.sh`. Monta o piloto e o beta e roda tudo em páginas de mentira. O piloto sai idêntico ao aprovado, com SHA-256 começando em `2c7d8c0ea73c`. O beta sai como `beta.7`, que já usa o visual novo e **nunca foi entregue**; o que está no ar é o beta 6.

Vigia: `sh montar.sh`. Vendas do dia: `python3 montar.py`. Cada pasta tem os seus testes.

## Decisões do dono da loja
- Vendedor, cliente e forma de pagamento são obrigatórios. Tutorial na tela para quem travar.
- Tem que dar para fazer só orçamento, que vira proposta comercial.
- Desconto: o funcionário dá até **10%** sozinho. Acima disso, só com a senha do gerente, que é só ele.
- Estrutura parecida com a do Bling, com a cara da América. Aprovou o visual 2 em 28/12 e mandou tirar a transição "com cara de jogo" entre as etapas: não voltar com ela.
- Quer que **o próximo beta já faça venda**. Não gastar uma versão só com visual antes disso.
- Caça aos erros antes de instalar, e ok geral dele no fim.
- Em teste não se emite nota. No fim do teste, excluir tudo o que foi criado.
- No caixa, a lista de NFC-e fica aberta e só nota nova imprime, conferindo a cada 5 segundos ou perto disso.
- Repositório público "por enquanto". Só ele muda isso.
- Método de trabalho: um diretor cuida do conjunto e cada tela tem um responsável.

## Escolhas técnicas nossas (ele pode mudar)
- Nada é gravado no Bling até a última tela, para desistência e orçamento não virarem pedido pendurado.
- As telas novas são do balcão. O caixa continua na tela do Bling.
- Orçamento abre `orcamentos.php` preenchido, e a pessoa confere e salva lá.
- O piloto trava o "Finalizar venda" só no computador onde está. Pagamento dividido, a prazo ou parcelado ainda não grava: avisa e não envia.
- "Enviado" só aparece com prova do salvamento, e existe um diário do envio contra pedido em dobro (fim de `BASE.md`).
- Vigia e "Imprimir auto" juntos imprimem em dobro. Por isso o Vigia grava `'0'` na chave `ae-pdv-auto-imprimir`: não mude o nome dela.
- Vendas do dia não mostra o total do dia (os balcões veriam), nem NF-e, nem vendedor. O dono ainda não opinou.

## Em aberto
- **Os dois raio-X** (acima).
- **Vendas do dia no caixa:** abrir a aba, clicar em uma venda e imprimir uma vez. Maior dúvida: se o Bling deixa abrir `nfces.php` em um quadro escondido. Se não deixar, aparece "Não consegui abrir a lista".
- **Onde o cliente paga, no balcão ou só no caixa?** Ele perguntou se o balcão deveria emitir a NFC-e direto, em vez do pedido. Nossa recomendação: nota só depois do pagamento. Falta a resposta. Não mudar o piloto por isso agora.
- **Depois do primeiro teste real:** filtrar a prova do envio pelo endereço em que o Bling salva, que aparece no registro do piloto (item 20 dos achados).
- **Dados da loja no orçamento impresso:** `EMPRESA_DADOS`, em `fonte/telas/proposta/tela.js`, está vazio de propósito. Pôr CNPJ e endereço em arquivo público é decisão do dono.

## Como pedir os raio-X
No computador do **balcão**, com o beta 6 instalado (conferir "4.0.0-beta.6" no Tampermonkey):
1. No Frente de Caixa, venda nova e sem vendedor: botão amarelo **BETA** > **Raio-X com passo a passo**. Seguir a lista, baixar o arquivo e excluir essa venda.
2. Em Propostas comerciais, proposta nova: o mesmo, e sair sem salvar.
3. Não clicar em "Enviar para o caixa", em finalizar nem em salvar: esses botões são de verdade.
4. Se um passo não marcar, esperar um minuto e usar **Baixar incompleto**.
5. Mandar os arquivos **na conversa**, nunca no GitHub.

As capturas anteriores vieram com a venda vazia. O que elas mostraram já está em `bling-por-dentro.md`.

## O que ficou de fora daqui
- Imagens do Bling real da loja, os raio-X e a captura de NFC-e.
- CNPJ e endereço. Eles ainda aparecem no histórico, no beta 1: tirar do arquivo não apagou o passado.
- O arquivo pronto do piloto, para ninguém instalar por engano. A montagem refaz.
- Versões antigas e cópias: visual 1, rascunhos, demonstrações geradas e prints de simulação.
- Os outros scripts da loja, "Cadastro rápido" e "Chegou mercadoria", que não fazem parte deste projeto.

## O que nunca foi visto funcionando no Bling real
Gravar pedido, buscar vendedor, cliente e produto pelas telas novas, senha do gerente, abrir proposta preenchida e Vendas do dia. "Passou" nos documentos quer dizer passou em simulação, salvo quando está escrito o contrário.
