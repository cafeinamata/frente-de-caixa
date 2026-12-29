const { criarVigia } = require('./nucleo.js'), assert = require('assert');
const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; } }; };
const N = (id, situacao = 'autorizada') => ({ id, numero: id, situacao });
function caso(guarda = mem(), t = { v: 1e6 }) {
  const c = { lista: [], papel: [], avisos: [], t, guarda, falhaImp: null, falhaLista: null };
  c.v = criarVigia({ ponte: { listar: async () => { if (c.falhaLista) throw new Error(c.falhaLista); return c.lista; }, imprimir: async (n) => { if (c.falhaImp) throw new Error(c.falhaImp); if (c.trava) await new Promise(() => {}); c.papel.push(n.id); } }, guarda, avisar: (a) => c.avisos.push(a.tipo), agora: () => t.v, CFG: { espera: 30, esperaImpressao: 30 } });
  c.passo = async () => { t.v += 5000; await c.v.conferir(); await new Promise((r) => setTimeout(r, 5)); };
  return c;
}
const testes = {
  'antigas não imprimem': async () => { const c = caso(); c.lista = [N(2), N(1)]; await c.passo(); await c.passo(); assert.deepEqual(c.papel, []); },
  'nova imprime uma vez': async () => { const c = caso(); c.lista = [N(1)]; await c.passo(); c.lista = [N(2), N(1)]; await c.passo(); await c.passo(); assert.deepEqual(c.papel, ['2']); },
  'lista vazia no começo do dia': async () => { const c = caso(); await c.passo(); c.lista = [N(1)]; await c.passo(); assert.deepEqual(c.papel, ['1']); },
  'nota antiga que aparece depois (filtro, outra página) não imprime': async () => { const c = caso(); c.lista = [N(50)]; await c.passo(); c.lista = [N(50), N(40), N(30)]; await c.passo(); assert.deepEqual(c.papel, []); },
  'enxurrada não gasta a bobina': async () => { const c = caso(); c.lista = [N(1)]; await c.passo(); c.lista = Array.from({ length: 30 }, (_, i) => N(i + 2)); await c.passo(); await c.passo(); assert.deepEqual(c.papel, []); assert.equal(c.avisos.filter((a) => a === 'muitas').length, 1); },
  'já impressa em outro lugar não sai de novo': async () => { const c = caso(); await c.passo(); c.lista = [N(1, 'ja-impressa')]; await c.passo(); assert.deepEqual(c.papel, []); },
  'várias juntas, na ordem': async () => { const c = caso(); await c.passo(); c.lista = [N(3), N(2), N(1)]; await c.passo(); assert.deepEqual(c.papel, ['1', '2', '3']); },
  'só depois de autorizada': async () => { const c = caso(); await c.passo(); c.lista = [N(1, 'outra')]; await c.passo(); assert.deepEqual(c.papel, []); c.lista = [N(1)]; await c.passo(); assert.deepEqual(c.papel, ['1']); },
  'recusada avisa uma vez e não imprime': async () => { const c = caso(); await c.passo(); c.lista = [N(1, 'recusada')]; await c.passo(); await c.passo(); assert.deepEqual(c.papel, []); assert.equal(c.avisos.filter((a) => a === 'recusada').length, 1); },
  'recarregar não repete nem perde': async () => { const a = caso(); await a.passo(); a.lista = [N(1)]; await a.passo(); const b = caso(a.guarda, a.t); b.lista = [N(2), N(1)]; await b.passo(); assert.deepEqual(b.papel, ['2']); },
  'abrir horas depois não solta as antigas': async () => { const a = caso(); await a.passo(); a.t.v += 3600e3; const b = caso(a.guarda, a.t); b.lista = [N(9), N(8)]; await b.passo(); await b.passo(); assert.deepEqual(b.papel, []); },
  'impressora fora: avisa e não insiste': async () => { const c = caso(); await c.passo(); c.falhaImp = 'x'; c.lista = [N(1)]; await c.passo(); await c.passo(); assert.equal(c.avisos.filter((a) => a === 'nao-imprimiu').length, 1); c.falhaImp = null; await c.v.reimprimir(N('1')); assert.deepEqual(c.papel, ['1']); },
  'impressora travada não segura a fila': async () => { const c = caso(); await c.passo(); c.trava = true; c.lista = [N(1)]; await c.passo(); c.trava = false; await new Promise((r) => setTimeout(r, 40)); c.lista = [N(2), N(1)]; await c.passo(); assert.deepEqual(c.papel, ['2']); },
  'janela do Chrome: não afirma que imprimiu': async () => { const a = []; let l = []; const t = { v: 1e6 }; const v = criarVigia({ ponte: { listar: async () => l, imprimir: async () => ({ certeza: false }) }, guarda: mem(), avisar: (x) => a.push(x), agora: () => t.v }); await v.conferir(); l = [N(1)]; await v.conferir(); await new Promise((r) => setTimeout(r, 5)); assert.equal(a.find((x) => x.tipo === 'impressa').certeza, false); assert(a.some((x) => x.tipo === 'imprimindo')); },
  'login vencido avisa, volta e imprime o que entrou': async () => { const c = caso(); await c.passo(); c.falhaLista = 'login'; await c.passo(); await c.passo(); assert(c.avisos.includes('sem-lista')); c.falhaLista = null; c.lista = [N(1)]; c.t.v += 30000; await c.passo(); assert(c.avisos.includes('voltou')); assert.deepEqual(c.papel, ['1']); },
};
(async () => { let ruim = 0; for (const [n, f] of Object.entries(testes)) { try { await f(); console.log('ok   ' + n); } catch (e) { ruim++; console.log('ERRO ' + n + ': ' + e.message); } } console.log(Object.keys(testes).length - ruim + ' de ' + Object.keys(testes).length); process.exit(ruim ? 1 : 0); })();
