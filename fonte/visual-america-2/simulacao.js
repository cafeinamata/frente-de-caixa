// Só da simulação: lista de pedidos do Bling de mentira e a demonstração automática.
(function () {
  'use strict';
  const { el } = AE, lado = document.querySelector('.sim-pedidos'), botao = document.getElementById('sim-demo');
  const salvar = AE.bling.salvarPedido;
  AE.ponte({ salvarPedido: async (v) => { const r = await salvar(v); const p = lado.querySelector('p'); if (p) p.remove(); lado.prepend(el('div', { class: 'sim-pedido' }, 'Pedido', el('b', {}, r.numero))); return r; } });

  AE.ponte({ abrirProposta: async () => { throw new Error('A simulação para aqui. Na loja, este botão abre a proposta do Bling já preenchida, para conferir e salvar.'); } });

  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  let vez = 0;
  async function achar(sel, texto) {
    for (let i = 0; i < 40; i++) {
      const e = [...document.querySelectorAll(sel)].find((x) => !x.disabled && (!texto || x.textContent.includes(texto)));
      if (e) return e;
      await espera(100);
    }
    throw new Error('demo: ' + sel);
  }
  async function demo() {
    const minha = ++vez, parou = () => minha !== vez;
    const clicar = async (sel, texto, ms) => { await espera(ms || 900); if (parou()) throw 0; (await achar(sel, texto)).click(); };
    const digitar = async (sel, texto) => {
      await espera(600); const c = await achar(sel); c.focus({ preventScroll: true });
      for (const l of texto) { if (parou()) throw 0; c.value += l; c.dispatchEvent(new Event('input', { bubbles: true })); await espera(90); }
    };
    const produto = async (texto) => { await digitar('#t2-busca', texto); const nome = { painel: 'Painel', 'fita isol': 'Fita isolante', cabo: 'Cabo' }[texto], o = await achar('#t2-lista:not([hidden]) .t2-op', nome); await espera(500); if (parou()) throw 0; o.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); };
    botao.textContent = 'Parar demonstração';
    try {
      app.novaVenda();
      await digitar('#t1-busca-vendedor', 'ana'); await clicar('#t1-busca-vendedor-lista li');
      await clicar('#t1-consumidor'); await clicar('#ae-avancar', '', 1500);
      await produto('painel'); await produto('fita isol'); await produto('cabo');
      await clicar('[aria-label^="Aumentar Cabo"]', '', 600); await clicar('[aria-label^="Aumentar Cabo"]', '', 300);
      await clicar('#ae-avancar'); await clicar('#ae-avancar', '', 1100);
      await clicar('.t3-formas button', 'Pix', 1500); await clicar('#ae-avancar', '', 1300);
      await espera(2500);
    } catch (e) { if (e) console.warn(e); }
    if (!parou()) { vez++; botao.textContent = 'Ver demonstração'; }
  }
  botao.onclick = () => { if (botao.textContent.startsWith('Parar')) { vez++; botao.textContent = 'Ver demonstração'; } else demo(); };
  // a pessoa assumiu: a demonstração sai da frente
  document.addEventListener('pointerdown', (e) => { if (e.isTrusted && e.target !== botao && botao.textContent.startsWith('Parar')) { vez++; botao.textContent = 'Ver demonstração'; } }, true);
})();
