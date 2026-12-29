# Base do Frente de Caixa

> Escrito em 28/12/2026, no projeto antigo. As regras técnicas valem. O que fala de threads, de `imagens/`, de `novo-visual/`, de `visual-america/` (versão 1) ou de ok pendente do visual ficou para trás: vale o `PASSAGEM.md`, na raiz.

Diretor: thread "Padronizar a frente de caixa". Só ele altera `base/`. Precisa mudar algo aqui? Peça.

## Como a tela nova convive com o Bling

- **Balcão:** nossas telas cobrem o Frente de Caixa do Bling. O funcionário só vê as nossas. "Tela normal do Bling" sempre volta ao original.
- **Nada é escrito no Bling até a última tela.** O Bling salva um pedido em aberto assim que há vendedor e um produto. Se escrevêssemos ao longo do caminho, todo orçamento e toda desistência virariam pedido pendurado. Até o fim, só buscas (leitura).
- **Caixa:** não usa estas telas. Continua na tela do Bling, abrindo o pedido que chegou, com a trava de forma de pagamento de `rascunho-3.1.0/`.
- A nota fiscal é sempre emitida pelo Bling. Nenhuma tela emite nota.

## Ordem

| Tipo | Telas (id) |
|---|---|
| venda | `inicio` > `produtos` > `pagamento` |
| orcamento | `inicio` > `produtos` > `proposta` |

## A venda

Está em `novaVenda()`, no começo de `nucleo.js`, com cada campo comentado. Regras:

- Dinheiro é sempre **inteiro em centavos**. `qtd` é número e pode ter decimal (cabo por metro).
- Total só por `AE.totais(venda)` (`subtotal`, `desconto`, `total`). Texto para valor: `AE.centavos('1.234,56')`. Valor para texto: `AE.reais(123456)`.
- Cada tela grava só os seus campos: 1 = `tipo`, `vendedor`, `cliente`; 2 = `itens`, `desconto`; 3 = `pagamento`; proposta = `proposta`.
- Depois de cada alteração, chame `app.mudou()`. Se itens ou desconto mudam, o núcleo apaga `pagamento` e a pessoa escolhe de novo.
- Consumidor final: `{ tipo: 'consumidor', id: null, nome: 'Consumidor Final', documento: '', telefone: '' }`.

## Como uma tela se encaixa

Um arquivo `tela.js`, em JavaScript puro, sem import e sem biblioteca:

```js
AE.tela({
  id: 'produtos', titulo: 'Produtos',
  rotulo: (venda) => 'Ir para o pagamento',        // texto do botão principal
  montar(elemento, venda, bling, app) {},          // desenha dentro de elemento
  validar(venda) { return []; },                   // problemas: { msg, foco: '#campo', ajuda: 'id-do-tutorial' }
  desmontar() {},                                  // limpa timers e escutas globais
  async concluir(venda, bling, app) {},            // só na última tela (pagamento e proposta)
});
```

- `concluir` devolve `{ ok: true, numero, msg }` (limpa e começa outra), `{ ok: true, numero, ficar: true }` (continua na tela, para a proposta oferecer imprimir e WhatsApp) ou `{ ok: false, msg, ajuda }` (nada se perde).
- `validar` não pode depender do que está desenhado: o núcleo chama todas de novo antes de gravar.
- `app`: `mudou()`, `avancar()`, `voltar()`, `irPara(id)`, `novaVenda()`, `avisar(msg, 'erro' | 'certo', idAjuda)`, `ajuda(id)`.
- O núcleo já desenha os passos, o total, os avisos, Voltar, Ajuda e o botão principal. Não repita.
- Monte elementos com `AE.el(tag, props, ...filhos)`. Nada de `innerHTML` com nome de cliente ou produto.
- Estilo: classes de `visual.css`. O que for só seu começa com `t1-`, `t2-`, `t3-` ou `tp-`, em `tela.css`. Tem que dar para fazer tudo só com o teclado, porque o balcão usa leitor de código de barras.

## Ponte com o Bling

Tela nenhuma toca na página do Bling. Ela chama `bling.funcao()`. O dono escreve a função verdadeira em `bling.js`, na sua pasta, com `AE.ponte({ ... })`.

| Função | Devolve | Dono |
|---|---|---|
| `buscarVendedores(texto)` | `[{ id, nome }]` | tela 1 |
| `buscarClientes(texto)` | `[{ id, nome, documento, telefone }]` | tela 1 |
| `lancarInicio(venda)` | nada, ou erro | tela 1 |
| `buscarProdutos(texto)` | itens sem `qtd` | tela 2 |
| `lancarItens(venda)` | nada, ou erro (inclui o desconto) | tela 2 |
| `formasPagamento()` | `[{ id, nome }]` | tela 3 |
| `lancarPagamento(venda)` | nada, ou erro | tela 3 |
| `salvarPedido(venda)` | `{ numero }` | tela 3 |
| `abrirProposta(venda)` | nada; abre orcamentos.php preenchido, e a pessoa salva lá | proposta |

- `concluir` da tela 3 chama, nesta ordem: `lancarInicio`, `lancarItens`, `lancarPagamento`, `salvarPedido`. Antes de salvar, confere se o total do Bling é igual a `AE.totais(venda).total`. Se qualquer passo falhar, para, diz qual foi e não limpa a tela.
- Cada `lancar...` precisa poder rodar de novo sem duplicar, porque a pessoa vai tentar outra vez depois de uma falha.
- Toda função lança `Error` com mensagem em português que o funcionário entenda. Nunca diga "enviado" sem confirmação do Bling.
- Campo do Bling que ninguém viu fica marcado `// NÃO CONFERIDO` e a função falha com mensagem clara. Não invente seletor.

## Ajuda

`ajuda.js` na sua pasta: `AE.ajuda([{ id: 'vendedor', titulo: 'Meu nome não aparece', alvo: '#campo', passos: ['...'] }])`. Passos curtos, no imperativo, com os nomes que aparecem na tela. O diretor junta e revisa. Já existem no rascunho: vendedor, produto, cliente, pagamento, duas-formas, nao-chegou, nota, impressao, desistiu, travou.

## Pastas

`tela-1/`, `tela-2/`, `tela-3/`, `telas/proposta/`, cada uma com `tela.js`, `tela.css`, `bling.js`, `ajuda.js` e os testes. Teste com `base/bling-falso.js` (`AE.falso.falhar = 'lancarItens'` simula falha) e `base/teste.html`.

## O que se sabe do Frente de Caixa do Bling

**Visto funcionando no script 3.0.3 (novembro):**
- `window.frenteCaixa` com `loadOpenOrders()`, `saveOrder()`, `getGlobalVar('isSavingOrder')`. `store` é variável global e não aparece em `window`.
- `store.state.items` (só a quantidade foi usada), `store.state.pendingOrders` (`id`, `numeroPedido`, `cliente.nome`), `store.state.paymentInfo.nomeVendedor`.
- Vendedor: `#nome_vendedor`, autocomplete do jQuery UI, busca em `services/vendedores.lookup.php`; a escolha é feita chamando `options.select`.
- `#busca_produto`, `#btn_finalizar_venda`, `#btn_cancelar_venda` (Excluir venda), `#btn_nova_venda`. Janelas são `.ui-dialog` com `position: fixed`.

**Visto só em imagem (pasta `imagens/`), sem seletor conhecido:**
- Aba Produto: lista de preço, leitor de código de barras, busca, Pesquisa avançada, quantidade com − e +, desconto com botão %, valor unitário, subtotal, comentário, Inserir.
- Aba Pagamento: subtotal, desconto com %, outras despesas, recebido em dinheiro, troco, total; condição + "Gerar parcelas"; linhas com Dias, Data, Valor, Forma, Observação e lixeira; "Adicionar outra parcela"; vendedor, data prevista, depósito, frete, observações.
- **A linha de parcela já nasce com uma forma marcada ("Cartao…"), mesmo com "Método de pagamento padrão: Nenhum".** Forma preenchida não prova que alguém escolheu. A tela 3 nunca pode pré-marcar.
- Sem vendedor válido o Bling recusa salvar: "Um vendedor válido deve ser informado".
- "Resumo de pedido": Gerar NFC-e já marcado, comprovante não fiscal, NF-e simplificada, "Fechar pedido".

**Não vimos:** a aba Cliente por dentro, o formato de cada item em `store.state.items`, o elemento da coluna Forma e a página `orcamentos.php#add`.

O bling.com.br está bloqueado nos dois navegadores que o Claude alcança. Ninguém tenta outro caminho. A tela 3 está preparando o raio-X para o dono da loja rodar uma vez; ele deve cobrir as quatro telas.

## Combinados

- Teste só em simulação. Ninguém cria pedido, proposta ou nota de verdade, nem instala nos PCs da loja.
- Uma pergunta por assunto ao dono da loja: limite de desconto = tela 2; raio-X = tela 3.
- Terminou? Avise o diretor com a lista do que foi testado e do que ficou `NÃO CONFERIDO`.

## Acréscimos de 28/12 (tarde)
- `lancarInicio` e `lancarItens` não clicam em "Nova venda" e podem ser chamados de novo na mesma venda sem duplicar nada.
- O núcleo já tem "Limpar venda" (dois cliques) e abre o tutorial sozinho na segunda parada no mesmo ponto. Não façam isso nas telas.
- Desconto: até 10% o funcionário dá sozinho; acima disso bloqueia e manda chamar o dono da loja (decisão dele).
- Visual novo em `novo-visual/`, à espera do ok do dono da loja. Ver o LEIA-ME de lá.

## Fonte única desde 28/12, 10h (horário de Brasília)
- O visual com a estrutura do Bling já está em `base/` e nas pastas das telas. `novo-visual/` é só uma cópia igual, usada pela camada `visual-america/`. Mudem sempre a pasta da sua tela.
- A camada `visual-america/` depende das classes `ae-cab`, `ae-passos`, `ae-resumo`, `ae-corpo`, `ae-duas`, `ae-esq`, `ae-dir`, `ae-aviso`, `ae-pe`. Não mudem esses nomes.
- `AE.iniciar(onde, { sobre: 'div.container-painel-base' })`: a tela fica só sobre o painel "Venda" e acompanha a janela.
- Pontes: escrevam a partir de `bling-por-dentro.md`. Leitura (buscas, formas) e gravação ficam em funções separadas, porque a próxima etapa liga só a leitura. Formato inesperado na resposta: erro claro, nunca adivinhar.
- Orçamento: "Salvar orçamento" abre orcamentos.php já preenchido e o funcionário confere e salva no próprio Bling. Gravação automática fica para depois.
- O repositório é público: nada de CNPJ, endereço, raio-X, id de cadastro ou nome de gente no que vai para `beta/`.

## Diário do envio (desde o piloto.4)
Cada venda tem `venda.id`. `AE.envios.ler(id)`, `.anotar(id, dados)` e `.doNumero(numero)` guardam no localStorage em que ponto o envio parou e que número o Bling deu. Regras:
- O pedido estar na lista do Bling não prova que foi salvo com os nossos dados: ele entra lá sozinho. Só `salvarPedido` marca `estado: 'enviado'`.
- Só se continua um pedido aberto se o número dele for o do diário desta venda. Qualquer outro é de outra pessoa.
- `AE.enviando` é true durante a gravação. Nesse tempo, tecla e clique de gente fora da nossa tela são segurados no núcleo.
- Logo antes de salvar rodam `conferirInicio`, `conferirItens` e `conferirPagamento`.
