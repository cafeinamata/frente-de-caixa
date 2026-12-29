// Tela da proposta comercial (só orçamento). Encaixe definido em ../../base/BASE.md. Não toca no Bling: usa bling.abrirProposta,
// que abre a página de propostas já preenchida. Quem salva é a pessoa, no botão do Bling (ver orcamento-bling.js).
(function () {
  'use strict';
  const EMPRESA = 'AMÉRICA COMERCIAL ELÉTRICA LTDA';
  const EMPRESA_DADOS = '';
  const VALIDADE_PADRAO = '7';
  const { el, reais } = AE;

  // Além dos campos da base, venda.proposta guarda `incerta`: já foi aberta no Bling, então pode ter sido salva lá.
  // `numero` só existe na faixa da página do Bling, quando a pessoa digita o número que o Bling deu.
  const vazia = () => ({ validadeDias: VALIDADE_PADRAO, observacao: '', pagamentoTexto: '' });
  const dados = (v) => Object.assign(vazia(), v.proposta);

  const dois = (n) => String(n).padStart(2, '0');
  const dataBR = (d) => dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + '/' + d.getFullYear();
  function validoAte(v, hoje = new Date()) { return dataBR(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + Number(dados(v).validadeDias))); }
  const qtd = (n) => String(n).replace('.', ',');

  // ---------- papel e WhatsApp ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function texto(v) {
    const p = dados(v), t = AE.totais(v);
    const l = ['*Orçamento nº ' + p.numero + '* – América Elétrica', ''];
    v.itens.forEach((i) => l.push('• ' + qtd(i.qtd) + ' ' + i.unidade + ' ' + i.nome + ' – ' + reais(AE.linha(i))));
    l.push('');
    if (t.desconto) l.push('Produtos: ' + reais(t.subtotal), 'Desconto: ' + reais(t.desconto));
    l.push('*Total: ' + reais(t.total) + '*', 'Válido até ' + validoAte(v));
    if (p.pagamentoTexto.trim()) l.push('Pagamento: ' + p.pagamentoTexto.trim());
    if (p.observacao.trim()) l.push(p.observacao.trim());
    return l.join('\n');
  }

  function papel(v) {
    const p = dados(v), t = AE.totais(v);
    const linhas = v.itens.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.nome)}<small>${esc(i.codigo)}</small></td><td class="n">${qtd(i.qtd)}</td><td>${esc(i.unidade)}</td><td class="n">${reais(i.preco)}</td><td class="n">${reais(AE.linha(i))}</td></tr>`).join('');
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Orçamento ${esc(p.numero)}</title><style>
@page{size:A4;margin:14mm}body{font:12px Arial,sans-serif;color:#111;margin:0}header{border-bottom:3px solid #C8102E;padding-bottom:8px;margin-bottom:14px}header b{display:block;font-size:17px}
h1{font-size:19px;margin:0 0 4px}p{margin:2px 0}table{width:100%;border-collapse:collapse;margin:14px 0}thead{display:table-header-group}tr{break-inside:avoid}
th,td{padding:6px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top}th{border-bottom:2px solid #111}small{display:block;color:#555}.n{text-align:right;white-space:nowrap}
.tot{margin-left:auto;width:260px;break-inside:avoid}.tot p{display:flex;justify-content:space-between}.tot .g{font-size:17px;font-weight:700;border-top:2px solid #111;padding-top:6px}.obs{white-space:pre-wrap;margin-top:10px}</style></head><body>
<header><b>${EMPRESA}</b>${EMPRESA_DADOS}</header><h1>ORÇAMENTO Nº ${esc(p.numero)}</h1><p>Data: ${dataBR(new Date())} · Válido até ${validoAte(v)}</p>
<p>Cliente: ${esc(v.cliente.nome)}</p><p>Vendedor: ${esc(v.vendedor.nome)}</p>
<table><thead><tr><th>Item</th><th>Descrição</th><th class="n">Qtd</th><th>Un.</th><th class="n">Vlr. unit.</th><th class="n">Total</th></tr></thead><tbody>${linhas}</tbody></table>
<div class="tot">${t.desconto ? `<p><span>Produtos</span><span>${reais(t.subtotal)}</span></p><p><span>Desconto</span><span>${reais(t.desconto)}</span></p>` : ''}<p class="g"><span>TOTAL</span><span>${reais(t.total)}</span></p></div>
${p.pagamentoTexto.trim() ? `<p>Pagamento combinado: ${esc(p.pagamentoTexto.trim())}</p>` : ''}${p.observacao.trim() ? `<p class="obs">${esc(p.observacao.trim())}</p>` : ''}</body></html>`;
  }

  /** Número para o wa.me, ou '' se não parecer telefone brasileiro com DDD. */
  function whats(tel) {
    let n = String(tel || '').replace(/\D/g, '');
    if (n.startsWith('55') && n.length >= 12) n = n.slice(2);
    n = n.replace(/^0/, '');
    return n.length === 10 || n.length === 11 ? '55' + n : '';
  }

  // ---------- desenho ----------
  let onde = null, redesenhar = () => {};

  function resumo(v, app) {
    const t = AE.totais(v);
    return [
      el('section', {}, el('h2', {}, 'Confira o orçamento'),
        el('div', { class: 'tp-quem' }, el('p', {}, 'Cliente: ', el('strong', {}, (v.cliente && v.cliente.nome) || 'não escolhido'), el('br'), 'Vendedor: ', el('strong', {}, (v.vendedor && v.vendedor.nome) || 'não escolhido')),
          el('button', { type: 'button', onclick: () => app.irPara('inicio') }, 'Mudar vendedor ou cliente'))),
      el('section', {}, el('div', { class: 'tp-quem' }, el('h3', {}, v.itens.length + (v.itens.length === 1 ? ' produto' : ' produtos')),
        el('button', { type: 'button', onclick: () => app.irPara('produtos') }, 'Mudar produtos ou desconto')),
      el('table', {}, el('tbody', {}, v.itens.map((i) => el('tr', {}, el('td', {}, i.nome, el('div', { class: 'ae-dica' }, qtd(i.qtd) + ' ' + i.unidade + ' x ' + reais(i.preco))), el('td', { class: 'ae-num' }, reais(AE.linha(i)))))),
        t.desconto ? el('tfoot', {}, el('tr', {}, el('td', {}, 'Desconto'), el('td', { class: 'ae-num' }, '- ' + reais(t.desconto)))) : null)),
    ];
  }

  function formulario(v, app) {
    const p = v.proposta;
    const campo = (nome, rotulo, props) => {
      const { tag = 'input', ...resto } = props;
      return el('label', { class: 'ae-campo' }, rotulo, el(tag, { id: 'tp-' + nome, value: p[nome], autocomplete: 'off', oninput: (e) => { p[nome] = e.target.value; app.mudou(); }, ...resto }));
    };
    return el('section', { class: 'tp-lado' },
      campo('validadeDias', 'Validade em dias', { inputMode: 'numeric', maxLength: 3 }),
      campo('pagamentoTexto', 'Pagamento combinado (opcional)', { maxLength: 120, placeholder: 'Ex.: Pix ou 3x no cartão' }),
      campo('observacao', 'Observação para o cliente (opcional)', { tag: 'textarea', rows: 3, maxLength: 500 }),
      el('p', { class: 'ae-dica' }, 'Ainda não está salvo. O próximo passo abre o Bling com tudo preenchido: você confere e clica em Salvar lá. Não passa no caixa e não emite nota.'));
  }

  function duvida(v, app) {
    return el('section', { class: 'tp-duvida', id: 'tp-duvida', tabIndex: -1 }, el('h2', {}, 'Este orçamento já foi aberto no Bling'),
      el('p', {}, 'Você chegou a clicar em Salvar lá? Na dúvida, olhe em Vendas > Propostas comerciais e procure por ', el('strong', {}, v.cliente.nome + ', ' + reais(AE.totais(v).total)), '.'),
      el('div', { class: 'tp-botoes' },
        el('button', { type: 'button', id: 'tp-nao-salvei', onclick: () => { v.proposta.incerta = false; app.mudou(); redesenhar(); app.avancar(); } }, 'Não salvei: abrir de novo'),
        el('button', { type: 'button', id: 'tp-ja-salvei', onclick: () => app.novaVenda() }, 'Já salvei: próximo cliente')));
  }

  // ---------- encaixe ----------
  AE.tela({
    id: 'proposta', titulo: 'Orçamento',
    rotulo: () => 'Abrir no Bling para salvar',
    montar(elemento, v, bling, app) {
      onde = elemento;
      v.proposta = dados(v);
      redesenhar = () => {
        if (!onde) return;
        onde.replaceChildren(el('div', {}, v.proposta.incerta ? duvida(v, app) : null, el('div', { class: 'tp-duas' }, formulario(v, app), el('div', {}, resumo(v, app)))));
      };
      redesenhar(); app.mudou();
    },
    validar(v) {
      const d = String(dados(v).validadeDias).trim();
      if (!/^\d+$/.test(d) || +d < 1 || +d > 365) return [{ msg: 'A validade precisa ser de 1 a 365 dias.', foco: '#tp-validadeDias', ajuda: 'orcamento' }];
      if (v.itens.some((i) => !(i.preco > 0) || !(i.qtd > 0)) || AE.totais(v).total <= 0) return [{ msg: 'Há produto sem preço ou sem quantidade, ou o desconto zerou o total. Arrume em Produtos.', ajuda: 'orcamento-mudar' }];
      return [];
    },
    desmontar() { onde = null; },
    async concluir(v, bling, app) {
      const p = v.proposta;
      if (p.incerta) { redesenhar(); const c = document.getElementById('tp-duvida'); if (c) c.focus(); return { ok: false, msg: 'Este orçamento já foi aberto no Bling. Responda acima se ele foi salvo, para não ficar repetido.', ajuda: 'orcamento-duvida' }; }
      if (!bling.abrirProposta) return { ok: false, msg: 'Salvar orçamento por aqui ainda não está ligado. Use a tela normal do Bling.' };
      await bling.abrirProposta(v); // lança erro se não puder abrir; a página só muda depois que a venda estiver guardada
      p.incerta = true; app.mudou();
      return { ok: true, ficar: true };
    },
  });
  AE.proposta = { texto, papel, whats, validoAte };
})();
