# Junta tudo em vendas-do-dia.user.js. Uso: python3 montar.py
import base64, os
A = os.path.dirname(os.path.abspath(__file__)) + '/'
L = lambda p: open(A + p, encoding='utf-8').read()
letra = ''.join('@font-face{font-family:"AE Vendas";font-weight:%s;font-display:swap;src:url(data:font/woff2;base64,%s) format("woff2")}' % (p, base64.b64encode(open(A + '../visual-america-2/marca/saira-condensed-latin-%d-normal.woff2' % n, 'rb').read()).decode()) for p, n in (('600', 600), ('700 800', 800)))
css = L('estilo.css')
assert '`' not in css and '${' not in css and '\\' not in css
cab = '''// ==UserScript==
// @name         Vendas do dia América
// @namespace    americaeletrica
// @version      0.1.0
// @description  Aba no Frente de Caixa com as vendas de hoje e de ontem: ver o cupom e imprimir de novo. Não emite, não cancela e não altera nada no Bling.
// @match        https://www.bling.com.br/pdv.php*
// @match        https://www.bling.com.br/nfces.php*
// @match        https://www.bling.com.br/doc.view.danfe.nfce.php*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(function () {
  'use strict';
'''
open(A + 'vendas-do-dia.user.js', 'w', encoding='utf-8').write(cab + L('nota.js') + '  const LETRA = `' + letra + '`;\n  const CSS = `' + css + '`;\n' + L('tela.js') + '})();\n')
