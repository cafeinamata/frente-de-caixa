// Painel de ajuda (F1) e passeio pela tela. Dono: diretor. Serve o balcão, o caixa e a simulação.
(function () {
  'use strict';
  const { el } = AE;
  const visivel = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const achar = (sel) => { const e = sel && document.querySelector(sel); return visivel(e) ? e : null; };
  AE.modo = 'balcao'; // 'caixa' troca a lista de tutoriais

  const CAIXA = [
    { id: 'cliente', titulo: 'Cliente quer CPF ou CNPJ na nota', alvo: '', passos: [
      'Abra a aba "Cliente", no alto da tela.',
      'Procure pelo nome, CPF ou CNPJ e escolha o cadastro certo.',
      'Não tem cadastro? Peça nome, CPF ou CNPJ e telefone, e cadastre.',
      'Faça isso antes de a nota sair. Se o cliente não quer se identificar, use "Consumidor final".'] },
    { id: 'pagamento', titulo: 'Qual forma de pagamento eu marco?', alvo: '', passos: [
      'Pergunte ao cliente: "Vai ser no dinheiro, no Pix, no débito ou no crédito?"',
      'Clique em "Enviar para o caixa" ou "Finalizar venda". A janela mostra as formas do Bling.',
      'Clique na forma certa ou aperte o número dela no teclado.',
      'O Bling já traz uma forma marcada em toda venda. Ela não é a escolha do cliente, por isso a tela sempre pergunta.',
      'O cliente mudou de ideia? O caixa escolhe a forma de novo antes de fechar.'] },
    { id: 'duas-formas', titulo: 'Cliente vai pagar de duas formas', alvo: '', passos: [
      'Abra a aba "Pagamento" e desça até a lista de parcelas.',
      'Na primeira linha, coloque o valor e a forma da primeira parte.',
      'Clique em "Adicionar outra parcela" e coloque o restante com a outra forma.',
      'Some as duas linhas: tem que dar o total da venda.',
      'Clique de novo em "Enviar para o caixa" ou "Finalizar venda", marque "Duas formas juntas" e confirme.'] },
    { id: 'nao-chegou', titulo: 'Enviei e não apareceu no caixa', alvo: '#ae-pdv-barra', passos: [
      'Espere uns 10 segundos. O caixa procura pedidos novos sozinho.',
      'No computador do caixa, veja se o botão "Caixa" está vermelho na barra preta de baixo.',
      'Anote o número do pedido que apareceu no balcão e use "Buscar venda", no alto da tela do caixa.',
      'Não achou? Volte ao balcão e veja se a venda ainda está aberta lá. Não lance tudo de novo antes de conferir, para não duplicar.'] },
    { id: 'nota', titulo: 'A nota (NFC-e) não foi autorizada', passos: [
      'Não feche a janela do erro. Leia o motivo que o Bling mostra.',
      'Tire uma foto da janela com o número do pedido.',
      'Se o motivo for CPF ou CNPJ, confira o número com o cliente e corrija na aba "Cliente".',
      'Qualquer outro motivo: chame o responsável com a foto. Não faça outra venda igual para tentar de novo.'] },
    { id: 'impressao', titulo: 'A nota saiu, mas não imprimiu', alvo: '#ae-pdv-barra', passos: [
      'Veja se a impressora está ligada, com papel e sem luz de erro.',
      'Se o Chrome abriu a janela de impressão, confirme nela.',
      'Na barra preta, "Imprimir auto" precisa estar vermelho no computador do caixa.',
      'A nota já vale mesmo sem o papel. Abra o pedido em "Buscar venda" e imprima de novo. Não emita outra.'] },
    { id: 'desistiu', titulo: 'O cliente desistiu da compra', alvo: '#btn_cancelar_venda', passos: [
      'Confira se a venda na tela é mesmo a do cliente que desistiu.',
      'Clique em "Excluir venda". Só abrir uma nova deixa o pedido antigo pendurado no caixa.',
      'A nota já saiu? Não exclua. Chame o responsável, porque a nota precisa ser cancelada.'] },
    { id: 'travou', titulo: 'A tela travou ou ficou estranha', alvo: '#ae-pdv-barra', passos: [
      'Anote o número do pedido, se já tiver um.',
      'Aperte F5 para recarregar a página.',
      'Procure o pedido pelo número em "Buscar venda" antes de lançar de novo.',
      'Continua ruim? Clique em "Tela normal" na barra preta. Volta a tela original do Bling e dá para vender. Depois avise o responsável.'] },
  ];
  // dúvidas do balcão que não pertencem a uma tela só
  const GERAIS = [
    { id: 'nao-chegou', titulo: 'Enviei e não apareceu no caixa', passos: ['Espere uns 10 segundos. O caixa procura pedidos novos sozinho.', 'Veja o número que apareceu na mensagem verde e peça para o caixa procurar por ele em "Buscar venda".', 'Não achou? Não lance de novo antes de conferir com o caixa, para não duplicar.'] },
    { id: 'desistiu', titulo: 'O cliente desistiu da compra', passos: ['Ainda não enviou? Clique em "Limpar venda", embaixo. Nada foi gravado no Bling.', 'Já enviou? Avise o caixa para excluir o pedido pelo número.'] },
    { id: 'travou', titulo: 'A tela travou ou ficou estranha', passos: ['Aperte F5. A venda que estava na tela volta sozinha.', 'Continua ruim? Clique em "Tela normal do Bling" e venda por lá. Depois avise o responsável.'] },
  ];
  const PASSEIO = {
    inicio: [['#t1-vendedor', 'Quem está vendendo', 'Digite 2 letras do seu nome e escolha na lista.'], ['#t1-cliente', 'Quem está comprando', 'Marque Consumidor, ou identifique o cliente se ele quer CPF ou CNPJ na nota.'], ['#t1-tipo', 'Venda ou só orçamento', 'Orçamento é para quem só quer saber o preço.'], ['#ae-avancar', 'Continuar', 'Se faltar alguma coisa, a tela avisa o que é.']],
    produtos: [['#t2-busca', 'Procure o produto', 'Digite parte do nome, o código, ou passe o leitor.'], ['.t2-qtd', 'Quantidade', 'Use − e +, ou digite. Para metro quebrado, use vírgula: 2,5.'], ['#t2-desc', 'Desconto', 'Coloque depois de todos os produtos.'], ['#ae-avancar', 'Continuar', 'Confira o total lá em cima antes de seguir.']],
    pagamento: [['.t3-formas', 'Forma de pagamento', 'Pergunte ao cliente e clique na forma certa. É obrigatório.'], ['.t3-dividir', 'Duas formas', 'Use quando o cliente paga uma parte de cada jeito.'], ['.t3-resumo', 'Confira com o cliente', 'Leia os produtos e o total em voz alta.'], ['#ae-avancar', 'Enviar para o caixa', 'Só aqui a venda é gravada no Bling.']],
    proposta: [['.ae-corpo', 'Confira o orçamento', 'Veja os produtos, o total e a validade.'], ['#ae-avancar', 'Salvar', 'Depois de salvar, dá para imprimir ou mandar no WhatsApp.']],
    caixa: [['#ae-pdv-barra', 'O pedido chega sozinho', 'O caixa apita quando o balcão envia. Clique no pedido na lateral direita para abrir.'], ['#btn_finalizar_venda', 'Finalizar venda', 'Clique aqui e marque como o cliente pagou de verdade, mesmo que o balcão já tenha marcado.'], ['', 'A nota', 'Confira o resumo e feche o pedido. Nota autorizada fecha a janela sozinha. Se der erro, ela fica aberta com o motivo.']],
  };

  const lista = () => (AE.modo === 'caixa' ? CAIXA : [...AE.ajudas, ...GERAIS]);
  let voltarPara = null;
  function fechar() { const p = document.getElementById('ae-ajuda'); if (!p) return; p.remove(); if (voltarPara && voltarPara.isConnected) voltarPara.focus(); voltarPara = null; }
  function abrir(id) {
    if (!document.getElementById('ae-ajuda')) voltarPara = document.activeElement; else document.getElementById('ae-ajuda').remove();
    const t = lista().find((x) => x.id === id);
    const botao = (texto, acao, classe) => el('button', { type: 'button', class: classe || '', onclick: acao }, texto);
    const itens = (l) => el('ul', {}, l.map((x) => el('li', {}, botao(x.titulo, () => abrir(x.id)))));
    const corpo = [];
    if (t) {
      const alvo = achar(t.alvo);
      corpo.push(el('ol', {}, t.passos.map((x) => el('li', {}, x))), el('footer', {}, botao('Outras dúvidas', () => abrir()), alvo && botao('Mostrar na tela', () => { fechar(); passear([[t.alvo, t.titulo, t.passos[0]]]); }, 'ae-ok')));
    } else {
      const chave = AE.modo === 'caixa' ? 'caixa' : AE.atual, daqui = lista().filter((x) => x.tela && x.tela === AE.atual), resto = lista().filter((x) => !daqui.includes(x));
      if (PASSEIO[chave]) corpo.push(botao(AE.modo === 'caixa' ? 'Me ensine a fechar uma venda' : 'Me explique esta tela', () => { fechar(); passear(PASSEIO[chave].filter((x) => !x[0] || achar(x[0]))); }, 'ae-ok ae-volta'));
      if (daqui.length) corpo.push(el('h3', {}, 'Nesta tela'), itens(daqui), el('h3', {}, 'Outras dúvidas'));
      corpo.push(itens(resto));
      if (AE.diagnostico) corpo.push(el('footer', {}, botao('Copiar dados para o suporte', AE.diagnostico, 'ae-link')));
    }
    const p = el('aside', { id: 'ae-ajuda', class: 'ae-pdv-ui', 'aria-label': 'Ajuda' }, el('header', {}, el('h2', {}, t ? t.titulo : 'Onde você travou?'), el('button', { type: 'button', 'aria-label': 'Fechar ajuda', onclick: fechar }, '✕')), corpo);
    p.addEventListener('keydown', (e) => { if (e.key !== 'F1') e.stopPropagation(); if (e.key === 'Escape') fechar(); });
    document.body.append(p); p.querySelector('button').focus();
  }
  // destaca um ponto por vez; não clica em nada pela pessoa
  function passear(passos, i = 0) {
    document.querySelectorAll('.ae-foco').forEach((x) => x.remove());
    if (i < 0 || i >= passos.length) return;
    const [sel, titulo, texto] = passos[i], alvo = achar(sel), ir = (n) => () => passear(passos, n);
    const luz = el('div', { class: 'ae-luz' }), balao = el('div', { class: 'ae-balao', role: 'dialog', 'aria-label': 'Tutorial' },
      el('b', {}, (passos.length > 1 ? (i + 1) + ' de ' + passos.length + ': ' : '') + titulo), el('p', {}, texto),
      el('footer', {}, el('button', { type: 'button', onclick: ir(-1) }, 'Sair'), i > 0 && el('button', { type: 'button', onclick: ir(i - 1) }, 'Voltar'),
        el('button', { type: 'button', class: 'ae-ok', onclick: ir(i + 1) }, i < passos.length - 1 ? 'Próximo' : 'Entendi')));
    const c = el('div', { class: 'ae-foco ae-pdv-ui' }, luz, balao);
    c.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') c.remove(); });
    document.body.append(c);
    if (alvo) {
      alvo.scrollIntoView({ block: 'nearest' });
      const r = alvo.getBoundingClientRect(), h = balao.offsetHeight, w = balao.offsetWidth;
      Object.assign(luz.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px' });
      const topo = r.bottom + h + 24 < innerHeight ? r.bottom + 16 : r.top - h - 16;
      balao.style.top = Math.max(12, Math.min(topo, innerHeight - h - 12)) + 'px';
      balao.style.left = Math.max(12, Math.min(r.left, innerWidth - w - 12)) + 'px';
    } else { luz.classList.add('ae-sem'); Object.assign(balao.style, { left: '50%', top: '40%', transform: 'translate(-50%,-50%)' }); }
    c.querySelector('.ae-ok').focus();
  }
  AE.abrirAjuda = abrir; AE.fecharAjuda = fechar;
  document.addEventListener('keydown', (e) => { if (e.key === 'F1' && !AE.ajudaDesligada) { e.preventDefault(); abrir(); } }, true);
})();
