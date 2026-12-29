#!/bin/sh
# Junta nucleo.js e tela.js no script que vai para o Tampermonkey.
cd "$(dirname "$0")" || exit 1
{ cat <<'H'
// ==UserScript==
// @name         Vigia NFC-e América
// @namespace    americaeletrica
// @version      0.3.0
// @description  Com a lista de NFC-e do Bling aberta no caixa, imprime sozinho cada nota nova autorizada. Não emite, não cancela e não altera nota.
// @match        https://www.bling.com.br/nfces.php*
// @match        https://www.bling.com.br/doc.view.danfe.nfce.php*
// @match        https://www.bling.com.br/pdv.php*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(function () {
  'use strict';
H
grep -v "typeof module" nucleo.js; cat tela.js; echo '})();'; } > vigia-nfce.user.js
