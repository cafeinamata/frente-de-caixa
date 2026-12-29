// Núcleo do Vigia NFC-e: decide O QUE imprimir. Não sabe nada do Bling: recebe uma ponte.
//   ponte.listar()        -> Promise<[{ id, numero, situacao }]>, só leitura. situacao: 'autorizada' | 'ja-impressa' | 'recusada' | 'outra'
//   ponte.imprimir(nota)  -> Promise<{ certeza }>; rejeita se a nota não abriu. certeza falsa: passou pela janela do Chrome e pode ter sido cancelada
// O id do Bling sempre cresce: nota nova é a que tem id maior que a maior de quando ligou (marca).
// Regras: só nota que surgiu depois de ligar; só autorizada; cada nota no máximo uma vez, mesmo com recarga ou duas abas.
function criarVigia({ ponte, guarda, avisar, agora = () => Date.now(), CFG = {} }) {
  const cfg = { intervalo: 5000, espera: 15000, esperaImpressao: 2 * 3600 * 1000, retomar: 3 * 60 * 1000, recuoMax: 30000, lembrar: 1000, muitas: 20, ...CFG };
  const K = 'ae-vigia-estado';
  // conhecidas: já existiam ou já foram tratadas. pendentes: surgiram depois, mas ainda sem autorização.
  let est = null, ocupado = false, falhas = 0, proxima = 0, parado = false;
  const fila = [], vistas = new Set();
  const ler = () => { try { return JSON.parse(guarda.getItem(K)); } catch (e) { return null; } };
  const salvar = () => { est.conhecidas = est.conhecidas.slice(-cfg.lembrar); guarda.setItem(K, JSON.stringify(est)); };
  const limite = (p, ms, msg) => { let t; return Promise.race([p, new Promise((_, n) => { t = setTimeout(() => n(new Error(msg)), ms); })]).finally(() => clearTimeout(t)); };

  async function conferir() {
    if (parado || ocupado || agora() < proxima) return;
    ocupado = true;
    try {
      const lista = await limite(Promise.resolve().then(() => ponte.listar()), cfg.espera, 'O Bling demorou para responder.');
      if (!Array.isArray(lista)) throw new Error('A lista de notas não veio. O login do Bling pode ter vencido.');
      if (falhas) avisar({ tipo: 'voltou' });
      falhas = 0; proxima = 0;
      if (parado) return;
      const notas = lista.filter((n) => n && Number(n.id) > 0).map((n) => ({ ...n, id: String(n.id) })).sort((a, b) => a.id - b.id);
      if (!est) {
        const antes = ler();
        // recarregou agora há pouco: continua de onde parou. Ficou fechado mais que isso: o que está na lista é antigo.
        if (antes && Array.isArray(antes.conhecidas) && agora() - antes.hora < cfg.retomar) est = antes;
        else {
          const maior = notas.length ? Number(notas[notas.length - 1].id) : 0;
          // saíram enquanto a tela estava fechada: não imprime, mas mostra para a pessoa decidir
          const perdidas = antes && antes.ultima ? notas.filter((n) => Number(n.id) > antes.ultima && n.situacao === 'autorizada') : [];
          est = { hora: agora(), marca: maior, ultima: maior, conhecidas: notas.map((n) => n.id) }; salvar();
          avisar({ tipo: 'ligado', antigas: notas.length, perdidas, ultima: notas.length ? notas[notas.length - 1] : null }); return;
        }
      }
      est.hora = agora();
      const ja = new Set(est.conhecidas);
      const novas = notas.filter((n) => !ja.has(n.id) && Number(n.id) > est.marca);
      const prontas = novas.filter((n) => n.situacao === 'autorizada');
      const demais = prontas.length > cfg.muitas;      // algo estranho: melhor perguntar do que gastar a bobina
      if (demais) avisar({ tipo: 'muitas', notas: prontas });
      novas.forEach((n) => {
        est.ultima = Math.max(est.ultima, Number(n.id));
        if (n.situacao === 'autorizada') { est.conhecidas.push(n.id); if (!demais) fila.push(n); }
        else if (n.situacao === 'ja-impressa') { est.conhecidas.push(n.id); avisar({ tipo: 'ja-impressa', nota: n }); }
        else if (n.situacao === 'recusada' && !vistas.has(n.id)) { vistas.add(n.id); avisar({ tipo: 'recusada', nota: n }); }
      });
      avisar({ tipo: 'conferiu', ultima: notas.length ? notas[notas.length - 1] : null });
      salvar();                         // grava ANTES de imprimir: na dúvida, não sai em dobro
    } catch (e) {
      falhas++; proxima = agora() + Math.min(cfg.intervalo * 2 ** (falhas - 1), cfg.recuoMax);
      if (falhas === 2) avisar({ tipo: 'sem-lista', msg: e.message });
    } finally { ocupado = false; }
    imprimirFila();
  }
  let imprimindo = false;
  async function imprimirFila() {
    if (imprimindo) return; imprimindo = true;
    try {
      while (fila.length && !parado) {
        const n = fila.shift();
        avisar({ tipo: 'imprimindo', nota: n });
        try { const r = await limite(Promise.resolve().then(() => ponte.imprimir(n)), cfg.esperaImpressao, 'A impressora não respondeu.'); avisar({ tipo: 'impressa', nota: n, certeza: !(r && r.certeza === false) }); }
        catch (e) { avisar({ tipo: 'nao-imprimiu', nota: n, msg: e.message }); }   // não tenta de novo sozinho: pode já ter saído no papel
      }
    } finally { imprimindo = false; }
  }
  return { conferir, reimprimir: (n) => { fila.push(n); return imprimirFila(); }, parar: () => { parado = true; }, cfg };
}
// Relógio que não dorme: o Chrome segura setInterval de aba escondida em 1 vez por minuto; dentro de um Worker, não.
function relogio(ms, f) {
  try {
    const u = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),' + Number(ms) + ')'])), w = new Worker(u);
    let reserva = null; w.onmessage = f; w.onerror = () => { reserva = reserva || setInterval(f, ms); };
    return () => { w.terminate(); clearInterval(reserva); };
  } catch (e) { const t = setInterval(f, ms); return () => clearInterval(t); }
}
// Só uma aba vigia; se ela fechar, a outra assume.
function umaAbaSo(assumir, esperar) {
  if (!navigator.locks) { assumir(); return; }
  navigator.locks.request('ae-vigia-nfce', { ifAvailable: true }, (l) => { if (l) { assumir(); return new Promise(() => {}); } esperar(); return navigator.locks.request('ae-vigia-nfce', () => { assumir(); return new Promise(() => {}); }); });
}
if (typeof module !== 'undefined') module.exports = { criarVigia };
