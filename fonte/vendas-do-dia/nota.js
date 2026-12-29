  // Dois quadros escondidos, abertos pelo Frente de Caixa: a lista de NFC-e e o cupom. Estas funções preparam a janela de cada um.
  // Rodam de dentro do quadro (o Tampermonkey injeta o script lá) ou de fora, pelo caixa: quem chegar primeiro. Repetir não faz nada.
  const CUPOM = /\/doc\.view\.danfe\.nfce\.php$/, LISTA = /\/nfces\.php$/;

  // O DANFE do Bling chama print() sozinho; aqui só imprime quem clicar.
  function prepararCupom(w) {
    if (w.aeImprimir) return;
    w.aeImprimir = w.print.bind(w);
    w.print = () => {};
  }

  // Repete o pedido que a própria página de NFC-e faz ao abrir. Mesmo caminho do Vigia NFC-e, já provado no Bling em 28/12/2026. Só leitura.
  function prepararLista(w) {
    if (w.aeVendas) return;
    let modelo = null;
    const AX = w.XMLHttpRequest.prototype, abrirX = AX.open, enviarX = AX.send, cabX = AX.setRequestHeader;
    AX.open = function (m, u) { this.aeD = { m, u: String(u), cab: [] }; return abrirX.apply(this, arguments); };
    AX.setRequestHeader = function (k, v) { if (this.aeD) this.aeD.cab.push([k, v]); return cabX.apply(this, arguments); };
    AX.send = function (b) {
      try {
        if (!modelo && this.aeD && /\/nfces\.server\.php/.test(this.aeD.u) && b) {
          const c = typeof b === 'string' || b instanceof w.URLSearchParams ? [...new URLSearchParams(b)] : b instanceof w.FormData ? [...b] : [];
          if (c.some(([k, v]) => k === 'xajax' && v === 'listarNFCes')) modelo = { ...this.aeD, campos: c, form: b instanceof w.FormData };
        }
      } catch (e) { /* nunca atrapalha o Bling */ }
      return enviarX.apply(this, arguments);
    };
    const DATA = /^\d{2}\/\d{2}\/\d{4}$/;
    w.aeVendas = {
      pronto: () => !!modelo,
      // dia: 'dd/mm/aaaa'. Devolve { notas, total } do jeito que o Bling mandou.
      pedir: (dia) => new Promise((ok, erro) => {
        const c = modelo.form ? new w.FormData() : new URLSearchParams();
        modelo.campos.forEach(([k, v]) => c.append(k, k === 'xajaxr' ? String(Date.now()) : DATA.test(v) ? dia : v));
        const x = new w.XMLHttpRequest();
        abrirX.call(x, modelo.m, modelo.u);
        modelo.cab.forEach(([k, v]) => cabX.call(x, k, v));
        x.timeout = 15000;
        x.onload = () => {
          let j = null; try { j = JSON.parse(x.responseText); } catch (e) { /* veio outra coisa */ }
          if (x.status !== 200 || !j || !('data' in j)) { erro(new Error('login')); return; }
          const d = j.data; // sem nota no dia o Bling pode mandar vazio, lista ou objeto
          ok({ notas: Array.isArray(d) ? d : d && typeof d === 'object' ? Object.values(d) : [], total: Number(j.paginacao && j.paginacao.totalRegistros) || 0 });
        };
        x.onerror = x.ontimeout = () => erro(new Error('rede'));
        enviarX.call(x, modelo.form ? c : c.toString());
      }),
      // nomes das situações, lidos do filtro da própria tela
      situacoes: () => Object.fromEntries([...w.document.querySelectorAll('#situacaoPesq option')].map((o) => [o.value, o.textContent.trim()])),
    };
  }

  if (window !== window.top) {
    if (window.name === 'ae-vendas-nota' && CUPOM.test(location.pathname)) prepararCupom(window);
    if (window.name === 'ae-vendas-lista' && LISTA.test(location.pathname)) prepararLista(window);
    return;
  }
  if (!/\/pdv\.php$/.test(location.pathname)) return;
