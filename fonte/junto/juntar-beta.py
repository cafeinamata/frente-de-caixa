# Monta o beta de um arquivo só (telas novas com dados de exemplo + raio-X). Uso: python3 juntar-beta.py
import re,os
B=os.environ.get('B','../'); X=os.environ.get('X',B+'raio-x/raio-x.user.js')
V='4.0.0-beta.7'
L=lambda p:open(p,encoding='utf-8').read()
T=[('inicio','tela-1'),('produtos','tela-2'),('pagamento','tela-3'),('proposta','telas/proposta')]
css=re.sub(r'/\*.*?\*/','','\n'.join([L(B+'base/visual.css'),L(B+'base/ajuda.css')]+[L(B+p+'/tela.css') for _,p in T]+[L(B+'visual-america-2/america.css'),L('beta.css')]),flags=re.S)
assert '`' not in css and '${' not in css and '\\' not in css
rx=L(X); rx=rx[rx.index('(function () {'):]
a=rx.index("  const b = document.createElement('button');"); rx=rx[:a]+"  AE.raioX = baixar;\n})();"
corpo='\n'.join([L(B+'base/nucleo.js'),L(B+'base/bling-falso.js')]+[L(B+p+'/tela.js') for _,p in T]+["AE.secao = '%s';\n%s"%(i,L(B+p+'/ajuda.js')) for i,p in T]+["AE.secao = '';",L(B+'base/ajuda-painel.js'),L(B+'visual-america-2/america.js'),rx,L('beta.js').replace('/*CSS*/',css).replace('/*VERSAO*/',V)])
# guarda tudo com nome próprio, para não se misturar com o script da loja nem com a versão final
for k in ['venda','gerente-erros','gerente','vendedores-recentes']:
    assert "'ae-pdv-%s'"%k in corpo,k; corpo=corpo.replace("'ae-pdv-%s'"%k,"'ae-beta-%s'"%k)
# o repositório é público e nada do beta pode passar por venda de verdade: tira os dados da loja e escreve TESTE
import re as _r
def troca(a,b,vezes=1):
    global corpo
    assert corpo.count(a)==vezes,(a,corpo.count(a)); corpo=corpo.replace(a,b)
corpo,n=_r.subn(r"const EMPRESA_DADOS = '[^']*';","const EMPRESA_DADOS = 'TESTE: orçamento de exemplo, sem valor';",corpo); assert n==1
troca("msg: 'Pedido ' + numero + ' enviado para o caixa.'","msg: 'TESTE: esta venda não vale. Nada foi para o caixa nem para o Bling.'")
troca("['*Orçamento nº '","['*TESTE, SEM VALOR: orçamento nº '")
assert not re.search(r'\d{2}\.\d{3}\.\d{3}/\d{4}',corpo)  # repositório público: sem CNPJ
cab=f'''// ==UserScript==
// @name         BETA Frente de Caixa América (só teste, não grava)
// @namespace    americaeletrica-beta
// @version      {V}
// @description  Telas novas do balcão com dados de exemplo, para experimentar. Não grava no Bling, não chega ao caixa e não emite nota. Funciona ao lado do script 3.0.3.
// @match        https://www.bling.com.br/pdv.php*
// @match        https://www.bling.com.br/orcamentos.php*
// @run-at       document-idle
// @grant        none
// ==/UserScript==
'''
os.makedirs('beta',exist_ok=True); open('beta/frente-de-caixa-beta.user.js','w',encoding='utf-8').write(cab+corpo)
print(V,len(corpo))
