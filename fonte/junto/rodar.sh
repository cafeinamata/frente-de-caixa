#!/bin/bash
# Monta o piloto e o beta e roda todas as suítes, só em simulação. Uso: bash junto/rodar.sh
# Precisa de Python 3, Node, Playwright e um Chrome. Ajuste os caminhos abaixo se o seu ambiente for outro.
cd "$(dirname "$0")" || exit 1
MODS=${MODS:-/opt/node22/lib/node_modules}; export CHROME=${CHROME:-/usr/bin/google-chrome} PLAYWRIGHT=$MODS/playwright
[ -d node_modules/jquery-ui-dist ] || npm i --no-save --silent jquery@3 jquery-ui-dist
export NODE_PATH=$MODS:$PWD/node_modules JQ=/tmp/jq-caixa
mkdir -p /tmp/w "$JQ/jquery-ui/dist"; cp -r node_modules/jquery "$JQ/"; cp node_modules/jquery-ui-dist/jquery-ui.min.js "$JQ/jquery-ui/dist/"
python3 juntar.py && python3 juntar-beta.py || exit 1
rm -rf /tmp/t; mkdir /tmp/t; cp -r ../base ../tela-1 ../tela-2 ../tela-3 ../telas /tmp/t/
for d in tela-1 tela-2 tela-3 telas/proposta; do for f in teste teste-bling; do [ -f "/tmp/t/$d/$f.js" ] && (cd "/tmp/t/$d" && echo "$d/$f: $(node $f.js 2>&1 | grep -vE '^ok' | cut -c1-500)") & done; done
for x in piloto 4 beta guia; do (echo "$x: $(node teste/teste-$x.js 2>&1 | grep -vE '^ok')") & done; wait
