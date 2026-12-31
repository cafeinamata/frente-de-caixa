# Junta tela.js, tela.css, as fontes e os logos (tirados do script dos balcões) em ../tela-menus.user.js
# Uso: python3 montar.py /caminho/frente-de-caixa-beta.user.js
import re, sys, pathlib, base64, struct
aqui = pathlib.Path(__file__).parent
b = pathlib.Path(sys.argv[1]).read_text()
logos = re.findall(r'url\((data:image/png;base64,[A-Za-z0-9+/=]+)\)', b)
fontes = '\n'.join(l.strip().replace('AE Poppins', 'TM Poppins') for l in b.splitlines() if l.strip().startswith('@font-face') and 'AE Poppins' in l)
js = (aqui / 'tela.js').read_text()
css = (aqui / 'tela.css').read_text().replace('@@EMB@@', logos[0]).replace('@@NOME@@', logos[1])
v = re.search(r"VERSAO = '([^']+)'", js).group(1)
cab = f'''// ==UserScript==
// @name         Tela de menus América
// @namespace    americaeletrica-menus
// @version      {v}
// @description  Orçamento, nota fiscal, produtos e clientes com menus no alto, ligados ao Bling. Grava de verdade quando a pessoa clica em Gravar.
// @match        https://www.bling.com.br/pdv.php*
// @run-at       document-idle
// @grant        none
// ==/UserScript==
'''
emb = logos[0]; tam = '%dx%d' % struct.unpack('>II', base64.b64decode(emb.split(',')[1])[16:24])
out = cab + js.replace('@@ICONE@@', emb).replace('@@TAM@@', tam).replace('@@CSS@@', css.replace('\\', '\\\\').replace('`', '\\`')).replace('@@FONTES@@', fontes)
assert '@@' not in out
(aqui.parent / 'tela-menus.user.js').write_text(out)
print(v, len(out))
