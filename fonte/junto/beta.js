// ---------- partida do beta ----------
// Roda ao lado do script 3.0.3 e não mexe nele: só põe dois botões na página.
// As telas usam dados de exemplo (AE.falso); nenhuma função do Bling é chamada.
(function () {
  'use strict';
  const VERSAO = '/*VERSAO*/', el = AE.el;
  AE.falso.clientes.forEach((c) => { c.telefone = ''; });
  AE.falso.produtos.forEach((p) => { p.gtin = p.codigo; });
  let n = 0;
  const fingir = (lista) => (v) => new Promise((ok) => setTimeout(() => { lista.push(JSON.parse(JSON.stringify(v))); ok({ numero: 'TESTE-' + (++n) }); }, 150));
  AE.ponte({ salvarPedido: fingir(AE.falso.pedidos) });
  AE.telas.proposta.concluir = (o => async (v, bling, app) => { const r = await o(v, bling, app); return r.ok ? { ok: true, msg: 'TESTE: este orçamento não vale. Na versão final, aqui abre a página de propostas do Bling já preenchida, para conferir e salvar.' } : r; })(AE.telas.proposta.concluir);
  AE.telas.pagamento.rotulo = () => 'Terminar o teste';
  AE.telas.proposta.rotulo = () => 'Terminar o teste';
  AE.ajudaDesligada = true; // F1 só vale com o beta aberto

  const css = document.createElement('style'); css.id = 'ae-beta-css'; css.textContent = `/*CSS*/`; document.head.append(css);
  const barra = el('div', { id: 'ae-beta-barra' }), faixa = el('div', { id: 'ae-beta-faixa', role: 'note' },
    el('span', {}, 'TESTE: venda feita aqui não vale. Nada vai para o Bling nem para o caixa. (beta ' + VERSAO.split('beta.')[1] + ')'), el('button', { type: 'button', onclick: fechar }, 'Fechar o teste'));
  function abrir() {
    if (document.querySelector('.ae-app')) return;
    const guia = document.getElementById('ae-guia'); if (guia) [...guia.querySelectorAll('button')].find((b) => b.textContent === 'Fechar').click();
    mostrarMenu(false); barra.hidden = true; AE.ajudaDesligada = false;
    document.body.append(faixa); AE.iniciar(document.body, { telaNormal: fechar, sobre: 'div.container-painel-base', folga: 44,
      aoEncaixar: (r) => { faixa.style.cssText = r ? 'top:' + Math.round(r.top) + 'px;left:' + Math.round(r.left) + 'px;right:' + Math.round(document.documentElement.clientWidth - r.right) + 'px' : ''; } });
  }
  function fechar() {
    if (AE.fecharAjuda) AE.fecharAjuda();
    document.querySelectorAll('.ae-app, .ae-foco').forEach((x) => x.remove());
    faixa.remove(); barra.hidden = false; AE.ajudaDesligada = true;
  }
  // um botão só, discreto; as opções ficam dentro, para ninguém abrir o teste achando que é venda
  const menu = el('div', { id: 'ae-beta-menu', hidden: true }, el('p', {}, 'Isto é só teste. Para vender, use a tela normal do Bling.'));
  const abre = el('button', { type: 'button', id: 'ae-beta-botao', 'aria-expanded': 'false', 'aria-controls': 'ae-beta-menu', onclick: () => mostrarMenu(menu.hidden) }, 'BETA');
  function mostrarMenu(sim) { menu.hidden = !sim; abre.setAttribute('aria-expanded', String(sim)); }
  document.addEventListener('click', (e) => { if (!barra.contains(e.target)) mostrarMenu(false); });
  barra.addEventListener('keydown', (e) => { if (e.key === 'Escape') { mostrarMenu(false); abre.focus(); } });
  barra.append(abre, menu);
  if (/pdv\.php/.test(location.pathname)) menu.append(el('button', { type: 'button', id: 'ae-beta-abrir', onclick: abrir }, 'Testar a tela nova (não vale venda)'));
  menu.append(el('button', { type: 'button', id: 'ae-beta-raio-x', title: 'Mostra o que falta na tela e baixa um arquivo com os nomes dos campos da tela, sem valores nem dados de clientes', onclick: () => { mostrarMenu(false); AE.raioX(); } }, 'Raio-X com passo a passo (para o suporte)'));
  document.body.append(barra);
})();
