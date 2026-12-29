# Junta base + telas + main em um script só e na simulação. Uso: python3 juntar.py
import re,datetime
import os
B=os.environ.get('B','../')
L=lambda p:open(p).read()
SECOES=[('inicio','tela-1'),('produtos','tela-2'),('pagamento','tela-3'),('proposta','telas/proposta')]
css=lambda *a:re.sub(r'/\*.*?\*/','','\n'.join(a),flags=re.S)
base_css=css(L(B+'base/visual.css'),L(B+'base/ajuda.css'),*[L(B+p+'/tela.css') for _,p in SECOES],L(B+'visual-america-2/america.css'))
telas='\n'.join(L(B+p+'/tela.js') for _,p in SECOES)
ajudas='\n'.join("AE.secao = '%s';\n%s"%(i,L(B+p+'/ajuda.js')) for i,p in SECOES)+"\nAE.secao = '';"
pontes='\n'.join(L(B+p+'/bling.js') for _,p in SECOES)
orc=L(B+'telas/proposta/orcamento-bling.js'); css_orc=css(L(B+'telas/proposta/orcamento-bling.css'))
assert '`' not in css_orc and '\\' not in css_orc
nucleo=L(B+'base/nucleo.js'); painel=L(B+'base/ajuda-painel.js')+'\n'+L(B+'visual-america-2/america.js')
m=L('src/main.js'); velho=L('src/pdv-3.0.3.js')
i=velho.index("  #ae-pdv-barra{"); j=velho.index("  #ae-vendedor-topo{")
k=velho.index("  body.ae-pdv-on #div_imagem_produto"); fim=velho.index("  `;",k)
todo=css(velho[i:j],velho[k:fim],L('src/caixa.css'),base_css)
assert '`' not in todo and '${' not in todo and '\\' not in todo
m=m.replace('/*CSS*/',lambda _:todo) if False else m.replace('/*CSS*/',todo)
m=m.replace('/*CSS_ORCAMENTO*/',css_orc)
cab='''// ==UserScript==
// @name         América Elétrica – Frente de Caixa (Bling)
// @namespace    americaeletrica
// @version      4.0.0
// @description  EM TESTE. Balcão: venda e orçamento em três telas, com pagamento obrigatório. Caixa: confere a forma de pagamento. Tutoriais no F1.
// @match        https://www.bling.com.br/pdv.php*
// @match        https://www.bling.com.br/orcamentos.php*
// @run-at       document-idle
// @grant        none
// ==/UserScript==
'''
open('frente-de-caixa-4.0.0-teste.user.js','w').write('\n'.join([cab,nucleo,telas,pontes,orc,ajudas,painel,m.replace('/*VERSAO*/','4.0.0-teste')]))
# piloto: a mesma coisa, com registro dos passos, "Finalizar venda" travado e nome próprio, para não substituir o 3.0.3 no Tampermonkey
P='4.0.0-piloto.6'
css_p='''#ae-piloto{position:fixed;left:0;right:0;top:0;z-index:99981;display:flex;gap:14px;align-items:center;justify-content:center;height:44px;padding:0 14px;background:#FFD84A;color:#1E1E1E;font:700 14px/18px Inter,system-ui,sans-serif}
#ae-piloto button{width:auto;height:auto;margin:0;padding:5px 12px;border:0;border-radius:7px;background:#1E1E1E;color:#fff;font:700 14px/20px Inter,system-ui,sans-serif;text-transform:none;cursor:pointer}
body:has(#ae-piloto) .ae-app{inset:44px 0 0 0}
'''
cab_p=cab.replace('América Elétrica – Frente de Caixa (Bling)','PILOTO Frente de Caixa 4 (grava no Bling)').replace('@namespace    americaeletrica','@namespace    americaeletrica-4').replace('@version      4.0.0','@version      '+P)
assert cab_p.count('PILOTO')==1 and 'americaeletrica-4' in cab_p and P in cab_p
telas_p,n=re.subn(r"const EMPRESA_DADOS = '[^']*';","const EMPRESA_DADOS = '';",telas); assert n==1
i=m.index('.ae-app{'); assert i>0
mp=m.replace('/*VERSAO*/',P)
mp=mp.replace(todo,todo+css_p); assert css_p in mp
os.makedirs('piloto',exist_ok=True)
corpo='\n'.join([cab_p,nucleo,telas_p,pontes,orc,ajudas,painel,L('src/piloto.js'),mp])
# pode ir para repositório público: sem nome de pessoa nem dado de cadastro
assert not re.search(r'\d{2}\.\d{3}\.\d{3}/\d{4}',corpo)  # repositório público: sem CNPJ
open('piloto/frente-de-caixa-piloto.user.js','w').write(corpo)
esc=lambda s:s.replace('</script','<\\/script')
fim="AE.telas.proposta.concluir = (o => async (v, bling, app) => { const r = await o(v, bling, app); return r.ok ? { ok: true, msg: 'Simulação: aqui abriria a página de propostas do Bling já preenchida, para conferir e salvar.' } : r; })(AE.telas.proposta.concluir);"
extra="AE.falso.produtos.forEach((p) => { p.gtin = p.codigo; });"
demo=f'''<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Simulação do Frente de Caixa</title>
<meta name="claude:search" content="Simulação das telas novas do balcão: vendedor e cliente, produtos, pagamento e orçamento. Dá para fazer uma venda inteira com dados de exemplo, sem gravar nada.">
<meta name="viewport" content="width=device-width">
<style>{base_css}
body{{margin:0;background:#F1F3F5;font:500 14px Inter,system-ui,sans-serif;color:#46505C}}
.sim-topo{{height:56px;display:flex;align-items:center;gap:14px;background:#fff;padding-right:16px}}.sim-topo i{{width:46px;height:56px;border-radius:0 0 8px 0;background:#3A8449;color:#fff;font:700 20px/56px system-ui;text-align:center}}.sim-topo b{{font-size:17px}}.sim-topo span{{margin-left:auto;font-size:13px}}
.sim-pedidos{{position:fixed;top:66px;right:10px;bottom:10px;width:112px;border-radius:6px;background:#fff;box-shadow:0 1px 4px #0002;overflow:hidden}}.sim-pedidos:before{{content:"";display:block;height:58px;background:#3A8449}}.sim-pedidos p{{margin:12px 10px;padding:14px 4px;border:2px dotted #3A8449;border-radius:6px;color:#2E7D43;font-weight:700;text-align:center}}
.ae-app{{inset:66px 132px 10px 10px}}@media(max-width:800px){{.sim-pedidos{{display:none}}.ae-app{{inset:66px 0 0 0}}}}</style></head><body>
<div class="sim-topo"><i>≡</i><b>AMERICA COMERCIAL ELETRICA</b><span>Simulação: nada é gravado no Bling</span></div><div class="sim-pedidos"><p>Nenhum pedido cadastrado</p></div>
<script>{esc(nucleo)}</script><script>{esc(L(B+'base/bling-falso.js'))}
{extra}</script><script>{esc(telas)}</script><script>{esc(ajudas)}</script><script>{esc(painel)}</script>
<script>{fim}
window.app = AE.iniciar(document.body, {{}});</script></body></html>'''
open('simulacao.html','w').write(demo)
print('ok',len(demo))
