# Gera america.css (com logotipo e letra embutidos) e as simulações. Uso: python3 montar.py
import base64, os, re, struct
A = os.path.dirname(os.path.abspath(__file__)) + '/'
B = os.environ.get('B', A + '../')
L = lambda p: open(p, encoding='utf-8').read()
def dado(nome, tipo): return 'data:%s;base64,%s' % (tipo, base64.b64encode(open(A + 'marca/' + nome, 'rb').read()).decode())
larg, alt = struct.unpack('>II', open(A + 'marca/nome.png', 'rb').read()[16:24])
css = L(A + 'estilo.css')
PARAFUSO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="13" r="11" fill="#0E0F10"/><circle cx="12" cy="11.5" r="10" fill="#8D9398"/><circle cx="12" cy="12" r="8.6" fill="#B9BFC4"/><path d="M6.5 8.5L17.5 15.5" stroke="#33373A" stroke-width="3"/></svg>'
for k, v in {'%SAIRA600%': dado('saira-condensed-latin-600-normal.woff2', 'font/woff2'), '%SAIRA800%': dado('saira-condensed-latin-800-normal.woff2', 'font/woff2'),
             '%PARAFUSO%': 'data:image/svg+xml;base64,' + base64.b64encode(PARAFUSO.encode()).decode(),
             '%EMBLEMA%': dado('emblema.png', 'image/png'), '%NOME%': dado('nome.png', 'image/png'), '%NOME_W%': str(round(24 * larg / alt))}.items(): css = css.replace(k, v)
assert not re.search(r'%[A-Z_0-9]+%', css) and '`' not in css and '${' not in css and '\\' not in css  # o script guarda o CSS entre crases
open(A + 'america.css', 'w', encoding='utf-8').write(css)

T = [('inicio', 'tela-1'), ('produtos', 'tela-2'), ('pagamento', 'tela-3'), ('proposta', 'telas/proposta')]
base = '\n'.join([L(B + 'base/visual.css'), L(B + 'base/ajuda.css')] + [L(B + p + '/tela.css') for _, p in T])
js = lambda s: '<script>' + s.replace('</script', '<\\/script') + '</script>'
EXEMPLOS = '''AE.falso.vendedores = [{ id: 1, nome: 'Ana Exemplo' }, { id: 2, nome: 'Bruno Exemplo' }];
AE.falso.produtos = [['DIS-10A','Disjuntor DIN 1x10A','UN',950,40],['DIS-32B','Disjuntor DIN bipolar 32A','UN',3890,12],['FITA-19','Fita isolante 19mm x 10m','PC',1000,3],['CABO-25','Cabo flexível 2,5mm','M',279,500],['PNL-24','Painel LED de embutir quadrado 24W','PC',4990,26],['SPT-08','Spot LED de embutir 8W','PC',2490,34],['FLED-5','Fita LED 5m','PC',5900,9],['TOM-10','Tomada 10A com placa','UN',1290,80],['REF-100','Refletor LED 100W','PC',11000,0]]
  .map(([codigo, nome, unidade, preco, estoque], i) => ({ idProduto: 101 + i, codigo, nome, unidade, preco, estoque }));'''
def pagina(exemplos):
    return f'''<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Frente de Caixa América</title>
<meta name="claude:search" content="Simulação clicável do Frente de Caixa da América Elétrica, com cara de painel de comando: chave geral que gira, disjuntores pesados e uma faixa com o número do pedido no fim. Dá para fazer uma venda ou um orçamento inteiro com dados de exemplo, ou ver a demonstração automática. Nada é gravado.">
<meta name="viewport" content="width=device-width">
<style>{base}
{css}
:root{{color-scheme:light}}body{{margin:0;background:#F1F3F5;font:500 14px/1.35 Inter,system-ui,sans-serif;color:#46505C}}
.sim-topo{{height:56px;display:flex;align-items:center;gap:14px;background:#fff;padding-right:16px}}.sim-topo i{{flex:none;width:46px;height:56px;border-radius:0 0 8px 0;background:#3A8449;color:#fff;font:700 20px/56px system-ui;text-align:center}}.sim-topo b{{font-size:16px}}
.sim-topo span{{margin-left:auto;font-size:13px;text-align:right}}.sim-topo button{{flex:none;min-height:40px;padding:0 16px;border:0;border-radius:7px;background:#1A5FB4;color:#fff;font:700 14px Inter,system-ui,sans-serif;cursor:pointer}}
.sim-pedidos{{position:fixed;top:66px;right:10px;bottom:10px;width:112px;padding-top:58px;border-radius:6px;background:linear-gradient(#3A8449 58px,#fff 0);box-shadow:0 1px 4px #0002;overflow:hidden}}.sim-pedidos p,.sim-pedido{{margin:12px 10px;padding:14px 4px;border:2px dotted #3A8449;border-radius:6px;color:#2E7D43;font-weight:700;text-align:center}}.sim-pedido{{border-style:solid}}.sim-pedido b{{display:block;font-size:18px}}
.ae-app{{inset:66px 132px 10px 10px}}@media(max-width:800px){{.sim-pedidos,.sim-topo b{{display:none}}.sim-topo{{padding-right:10px}}.sim-topo{{height:76px}}.sim-topo i{{height:76px;line-height:76px}}.sim-topo span{{margin:0;text-align:left;font-size:12px}}.sim-topo button{{margin-left:auto}}.ae-app{{inset:76px 0 0 0}}}}</style></head><body>
<div class="sim-topo"><i>≡</i><b>AMERICA COMERCIAL ELETRICA</b><span>Simulação: nada é gravado no Bling.<br>Vendedor: digite “ana”. Produto: “led” ou “cabo”.</span><button type="button" id="sim-demo">Ver demonstração</button></div><div class="sim-pedidos"><p>Nenhum pedido cadastrado</p></div>
{js(L(B + 'base/nucleo.js'))}{js(L(B + 'base/bling-falso.js') + exemplos + "AE.falso.produtos.forEach((p) => { p.gtin = p.codigo; });")}
{js(chr(10).join(L(B + p + '/tela.js') for _, p in T))}{js(chr(10).join("AE.secao = '%s';%s%s" % (i, chr(10), L(B + p + '/ajuda.js')) for i, p in T) + "AE.secao = '';")}{js(L(B + 'base/ajuda-painel.js'))}
{js('AE.som = true;' + L(A + 'america.js'))}
<script>window.app = AE.iniciar(document.body, {{}});</script>{js(L(A + 'simulacao.js'))}</body></html>'''
semCnpj = lambda t: re.sub(r"const EMPRESA_DADOS = '[^']*'", "const EMPRESA_DADOS = 'Orçamento de exemplo, sem valor'", t)
open(A + 'simulacao.html', 'w', encoding='utf-8').write(semCnpj(pagina(EXEMPLOS)))
open(A + 'teste/simulacao.html', 'w', encoding='utf-8').write(pagina(''))  # dados antigos, que os testes do diretor conhecem
print('ok', len(css), len(pagina(EXEMPLOS)))
