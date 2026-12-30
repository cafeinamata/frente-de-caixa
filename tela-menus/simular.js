// Bling de mentira para conferir a tela inteira. Uso: node simular.js [pasta das fotos]. Nomes e preços inventados.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const ARQ=path.join(__dirname,'..','tela-menus.user.js'),FOTOS=process.argv[2];
let ruins=0;const ok=(n,c,x)=>{if(!c)ruins++;console.log((c?'ok    ':'FALHA ')+n+(c||x===undefined?'':' -> '+JSON.stringify(x)))};
const P=Array.from({length:130},(_,i)=>({id:1000+i,nome:i===5?'<img src=x onerror=window.furo=1> CABO &amp; FIO':i<10?['CABO FLEX 2,5MM AZUL','CABO FLEX 2,5MM PRETO','LAMP. LED 9W 3000K','LAMP. LED 9W 6500K','DISJUNTOR 1P 20A','','TOMADA 10A BRANCA','FITA ISOLANTE 20M','REFLETOR LED 50W','CABO PP 2X1,5'][i]:'ITEM EXEMPLO '+String(i).padStart(3,'0'),codigo:String(i+1).padStart(6,'0'),preco:[2.9,2.9,9.5,9.5,16.9,1,11,8.5,64.9,5.1][i]||10,estoque:i===1?0:50+i,gtin:i===2?'7891000000015':'',unidade:i<2?'MT':'PC',marca:'MARCA'}));
(async()=>{
 const b=await chromium.launch(),cx=await b.newContext({viewport:{width:1366,height:768},locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),pg=await cx.newPage();pg.setDefaultTimeout(5000);
 const erros=[],posts=[],patches=[];pg.on('pageerror',e=>erros.push(e.message));let modo='ok',nPost=0;
 const prop={},lista=[];for(let i=1;i<=105;i++){prop[i]={numero:String(2000+i),data:'2026-12-29',contato:{id:i%2?50:9,nome:i%2?'Consumidor Final':'Construtora Modelo'},vendedor:{id:7},nomeVendedor:'Ana Exemplo',validade:'10 dias',situacao:'Rascunho',observacoes:'Pagamento combinado: Pix\nObra',desconto:i===105?'1,00':'0,00',total:i===105?'28,00':'29,00',itens:[{produto:{id:1000,descricao:'CABO FLEX 2,5MM AZUL'},codigo:'000001',unidade:'MT',quantidade:'10,00',valor:'2,90',precoLista:'2,90',total:'29,00'}]};lista.unshift({id:i,numeroProposta:2000+i,nome:prop[i].contato.nome,idContato:String(prop[i].contato.id),data:'2026-12-29',totalOrcamento:prop[i].total.replace(',','.')})}
 const cad={};const prodD=id=>cad[id]||(cad[id]=(x=>({id:x.id,nome:x.nome.replace('&amp;','&'),codigo:x.codigo,preco:x.preco,unidade:x.unidade,marca:x.marca,gtin:x.gtin,itensPorCaixa:1,pesoBruto:0.01255,pesoLiquido:0,formato:id==1003?'V':'S',situacao:'A',tributacao:{ncm:'8544.49.00',origem:0,cest:''},estoque:{minimo:5,maximo:0,saldoVirtualTotal:x.estoque,localizacao:'A1'},fornecedor:{precoCusto:id==1000?2:0,contato:{nome:'FORN EXEMPLO'}}}))(P.find(p=>p.id==id)));
 await cx.route('**/*',async rt=>{const q=rt.request(),u=new URL(q.url()),t=(u.searchParams.get('term')||'').toLowerCase(),c=q.postData()&&q.method()!=='GET'&&u.pathname.includes('Api')?JSON.parse(q.postData()):null,j=(x,s=200)=>rt.fulfill({status:s,json:x});
  if(u.pathname==='/pdv.php')return rt.fulfill({contentType:'text/html; charset=utf-8',body:'<body><style>button{background:red;width:3px}</style><p>pagina do bling</p></body>'});
  if(u.pathname.includes('impressao'))return rt.fulfill({contentType:'text/html',body:'<div id="slot_orcamento">x</div>'});
  if(u.pathname.includes('vendedores'))return j([{id:7,value:'Ana Exemplo'},{id:8,value:'Bruno Exemplo'}].filter(x=>x.value.toLowerCase().includes(t)));
  if(u.pathname.includes('contatos.lookup'))return j([{id:50,value:'Consumidor Final',cnpj:''},{id:9,value:'Construtora Modelo',cnpj:'11.222.333/0001-81'}].filter(x=>(x.value+x.cnpj.replace(/\D/g,'')).toLowerCase().includes(t)));
  if(u.pathname.includes('produtos.lookup'))return j([...P,...Object.values(cad).filter(x=>x.id>=5000)].filter(x=>[x.nome,x.codigo,x.gtin].some(y=>String(y).toLowerCase().includes(t))).map(x=>({id:x.id,nome:x.nome,codigo:x.codigo})));
  const api=u.pathname.replace('/Api/v3','');
  if(api.endsWith('/obter-sequencia'))return j({data:2106+posts.length});
  if(api.endsWith('/propostas-comerciais/list')){const g=+u.searchParams.get('pagina'),l=+u.searchParams.get('limite');return j({data:lista.slice((g-1)*l,g*l)})}
  if(api==='/propostas-comerciais'&&q.method()==='POST'){nPost++;if(modo==='4xx')return j({error:{fields:[{msg:'Campo inválido'}]}},400);const id=106+posts.length;posts.push(c);prop[id]={...c,numero:c.numero,data:'2026-12-30',nomeVendedor:'Ana Exemplo'};lista.unshift({id,numeroProposta:+c.numero,nome:c.contato.nome,idContato:c.contato.id,totalOrcamento:c.total.replace(',','.')});if(modo==='some'){modo='ok';return j({},502)}return j({data:{id}})}
  let m;if(m=api.match(/^\/propostas-comerciais\/(\d+)$/))return j({data:prop[m[1]]});
  if(m=api.match(/^\/produtos\/(\d+)$/)){const d=prodD(m[1]);if(q.method()==='PATCH'){patches.push(c);for(const k in c)if(typeof c[k]==='object')Object.assign(d[k],c[k]);else d[k]=c[k];return j({data:{}})}return j({data:d})}
  if(api==='/produtos'&&q.method()==='POST'){posts.push(c);cad[5000]={...prodD(1010),marca:'',gtin:'',tributacao:{ncm:'',origem:0},id:5000,estoque:{},fornecedor:{},...c};return j({data:{id:5000}})}
  if(api==='/contatos/tipos')return j({data:[{id:3,tipoContato:'Cliente'}]});
  if(api==='/contatos'){posts.push(c);return j({data:{id:77}})}
  return rt.fulfill({status:204,body:''})});
 await pg.goto('https://www.bling.com.br/pdv.php');
 await pg.evaluate(P=>{window.sc=false;window.store={state:{orderData:{id:0},paymentInfo:{idDeposito:5},priceList:{enabled:false}},getConfigs:()=>({idLojaControleCaixa:sc?0:3,idControleCaixa:sc?0:4})};
  window.junto=0;window.max=0;const um=(f,ms)=>{junto++;max=Math.max(max,junto);setTimeout(()=>{junto--;f()},ms)};
  window.xajax_obterProdutoFrenteCaixa=(p,cb)=>um(()=>{const x=P.find(y=>y.id==p.id);cb({...x,preco:String(x.preco)})},40);
  window.xajax_obterProdutosBuscaAvancada=(t,pg,d,v,s,l,cb)=>um(()=>cb(P.filter(x=>t.toLowerCase().split(' ').every(w=>(x.nome+' '+x.codigo).toLowerCase().includes(w))).slice(pg*100,pg*100+100).map(x=>({...x,preco:String(x.preco)}))),60);
  window.frenteCaixa={getDadosContato:async id=>({body:{data:{id,nome:id==77?'Cliente Novo':'Construtora Modelo',cidade:'Sao Paulo',cpf_cnpj:'11.222.333/0001-81'}}})};
  window.FetchAPI=async({url,settings})=>{const r=await fetch(url,{method:settings.method,body:settings.body&&JSON.stringify(settings.body)});let body=null;try{body=await r.json()}catch(e){}const x={ok:r.ok,status:r.status,body};if(!r.ok)throw x;return x}},P);
 await pg.addScriptTag({content:fs.readFileSync(ARQ,'utf8')});
 const foto=n=>FOTOS&&pg.screenshot({path:path.join(FOTOS,n+'.png')}),t=s=>pg.innerText(s),pronto=()=>pg.waitForSelector('.espera',{state:'detached'}),av=()=>t('#aviso'),menu=async(a,x)=>{await pg.click(`[data-m="${a}"]`);await pg.click(`#lista button:has-text("${x}")`);await pg.waitForTimeout(50);await pronto()},a=x=>pg.click(`[data-a=${x}]`);
 await pg.click('#tm-abrir');await foto('1-inicio');
 await menu('Movimento','Orçamento');
 ok('abre no orçamento mais novo',await pg.inputValue('#ono')==='2105',await pg.inputValue('#ono'));
 ok('desconto geral do balcão entra na conta',await t('.liq b')==='28,00',await t('.liq b'));ok('atendente aparece',await pg.$eval('#oat',e=>e.selectedOptions[0].text)==='Ana Exemplo');
 await foto('2-orcamento');await a('ant');await pronto();ok('anterior',await pg.inputValue('#ono')==='2104');await a('ult');await pronto();ok('ultimo',await pg.inputValue('#ono')==='2105');
 await a('prim');await pronto();await a('ant');await pronto();ok('antes do primeiro busca mais no Bling',await pg.inputValue('#ono')==='2005',await pg.inputValue('#ono'));
 await a('alteracao');ok('alterar orçamento avisa',/ainda não pode/.test(await av()));
 await pg.click('.aviso button');await a('inclusao');
 await pg.fill('#lp','1');await pg.press('#lp','Enter');await pg.waitForSelector('#pq[open]');await pg.press('#pqi','F10');ok('F10 fecha só a janela',!(await pg.$('#pq[open]'))&&await pg.$('#lp'));
 await pg.fill('#lp','000001');await pg.press('#lp','Enter');await pg.waitForFunction(()=>document.querySelector('#tela-menus').shadowRoot.querySelector('#lt').value==='2,90');
 ok('mostra estoque',/Estoque: 50/.test(await t('#est')),await t('#est'));await foto('3-incluindo');
 await pg.fill('#lq','100');await pg.press('#lq','Enter');await pg.fill('#ld','5');await pg.press('#ld','Enter');
 ok('100 x 2,90 - 5% = 276,00',await t('.liq b')==='276,00',await t('.liq b')); // 2,755 arredonda para 2,76
 await pg.fill('#lp','7891000000015');await pg.press('#lp','Enter');await pg.waitForFunction(()=>document.querySelector('#tela-menus').shadowRoot.querySelector('#lt').value==='9,50');
 await a('gravar');ok('não grava com produto pela metade',/Falta clicar em Colocar/.test(await av())&&!nPost);await a('lancar');ok('leitor',await t('.liq b')==='285,50',await t('.liq b'));
 await pg.fill('#lp','cabo flex');await pg.press('#lp','Enter');await pg.waitForSelector('tr[data-p]');await foto('4-pesquisa');await pg.press('#pqi','ArrowDown');await pg.press('#pqi','Enter');await pg.waitForFunction(()=>/Sem estoque/.test(document.querySelector('#tela-menus').shadowRoot.querySelector('#est').textContent));
 await pg.fill('#lq','1.500');await a('lancar');ok('1.500 é mil e quinhentos',await t('.liq b')==='4.635,50',await t('.liq b'));await pg.click('[data-r="2"]');
 await a('gravar');ok('pede atendente',/atendente/.test(await av())&&!nPost);await pg.selectOption('#oat','7');
 await pg.click('[data-t="1"]');await a('proccli');await pg.fill('#pqi','constr');await pg.waitForSelector('tr[data-p]');await pg.press('#pqi','Enter');ok('cliente escolhido',await pg.inputValue('#ocli')==='Construtora Modelo');
 await pg.fill('#ocond','28 dias');await pg.fill('#oval','7 dias');await foto('5-cliente');await pg.click('[data-t="2"]');await pg.fill('#oobs','Entregar cedo');await pg.check('[name=ent][value="1"]');
 modo='4xx';await a('gravar');await pronto();ok('recusa do Bling aparece e nada some',/Campo inválido/.test(await av())&&posts.length===0);
 modo='some';await a('gravar');await pronto();ok('sem resposta: avisa',/não confirmou/.test(await av()),await av());ok('gravou 1',posts.length===1);
 await a('gravar');await pronto();await pg.waitForSelector('#perg[open]');ok('repetir não duplica',posts.length===1&&nPost===2,[posts.length,nPost]);
 const c=posts[0];ok('corpo certo',c.total==='285,50'&&c.desconto==='0,00'&&c.itens[0].valor==='2,76'&&c.itens[0].precoLista==='2,90'&&c.itens[0].valorTotal==='276,00'&&c.vendedor.id==='7'&&c.contato.id==='9'&&c.observacoes==='Pagamento combinado: 28 dias\nEntrega em domicílio.\nEntregar cedo',c);
 await pg.click('#sim');await pronto();ok('imprime a folha do Bling',await pg.$('#tm-folha'));
 ok('relido do Bling igual',await t('.liq b')==='285,50'&&await pg.isChecked('[name=ent][value="1"]')&&await pg.inputValue('#ono')==='2106',await t('.liq b'));
 await menu('Produtos','Cadastro de Produtos');ok('produto abre',await pg.inputValue('#q_c')==='000001'&&await pg.inputValue('#q_mb')==='45,000',await pg.inputValue('#q_mb'));await foto('6-produto');
 await a('ult');await pronto();ok('último dos 100',await pg.inputValue('#q_c')==='000100');await a('prox');await pronto();ok('próximo traz mais 30',await pg.inputValue('#q_c')==='000101');await a('prim');await pronto();
 await a('alteracao');await pronto();await a('gravar');await pronto();ok('sem mudança não grava',/Nada mudou/.test(await av())&&!patches.length,patches);
 await a('alteracao');await pronto();await pg.fill('#q_mb','50');ok('MB muda a venda',await pg.inputValue('#q_p')==='3,00');await pg.fill('#q_ncm','8544.49.1');await a('gravar');ok('NCM curto não grava',/8 números/.test(await av()));await pg.fill('#q_ncm','85444910');ok('aviso vermelho some ao corrigir',!(await pg.isVisible('#aviso')));await a('gravar');await foto('7-preco');await pg.click('#sim');await pronto();
 ok('só manda o que mudou',JSON.stringify(patches)==='[{"preco":3,"tributacao":{"ncm":"8544.49.10"}}]',patches);ok('avisa alterado',/alterado no Bling/.test(await av()),await av());
 await a('alteracao');await pronto();await pg.fill('#q_n','X');cad[1000].preco=99;await a('gravar');await pronto();ok('mudado por outra pessoa: não grava por cima',/outra pessoa/.test(await av())&&patches.length===1);await a('consulta');await pg.click('#sim');
 await a('inclusao');await pg.fill('#q_c','000002');await pg.fill('#q_n','Produto novo');await pg.fill('#q_p','12,34');await a('gravar');await pronto();ok('código repetido não grava',/Já existe/.test(await av())&&posts.length===1);
 await pg.fill('#q_c','999111');await a('gravar');await pronto();ok('inclui produto',posts[1]&&posts[1].codigo==='999111'&&posts[1].preco===12.34&&posts[1].tipo==='P'&&posts[1].formato==='S'&&!('tributacao'in posts[1]),posts[1]);ok('volta aberto',await pg.inputValue('#q_c')==='999111'&&/cadastrado/.test(await av()),await av());
 await a('procurarprod');await pg.fill('#pqi','fio');await pg.waitForFunction(()=>document.querySelector('#tela-menus').shadowRoot.querySelectorAll('tr[data-p]').length===1);ok('nome com HTML é só texto',!(await pg.evaluate(()=>window.furo))&&/<img/.test(await t('#pqg')));await pg.press('#pqi','Enter');await pg.waitForTimeout(50);await pronto();ok('pesquisa abre o cadastro',await pg.inputValue('#q_c')==='000006');
 await a('procurarprod');await pg.fill('#pqi','lamp');await pg.waitForFunction(()=>{const r=document.querySelector('#tela-menus').shadowRoot.querySelectorAll('tr[data-p]');return r.length===2});await pg.press('#pqi','ArrowDown');await pg.press('#pqi','Enter');await pg.waitForTimeout(50);await pronto();await a('alteracao');await pronto();ok('com variação não altera',/variação/.test(await av()),[await av(),await pg.inputValue('#q_c'),await t('.bot .on')]);
 await menu('Cadastros','Clientes');await a('procurarcli');await pg.fill('#pqi','constr');await pg.waitForSelector('tr[data-p]');await pg.press('#pqi','Enter');await pg.waitForTimeout(50);await pronto();ok('cliente abre',await pg.inputValue('#k_cid')==='Sao Paulo');await foto('8-cliente');
 await a('inclusao');await pg.fill('#k_nome','Cliente Novo');await pg.fill('#k_doc','11222333000180');await a('gravar');ok('CNPJ errado',/não confere/.test(await av()));await pg.fill('#k_doc','11222333000181');await a('gravar');await pronto();ok('CNPJ já cadastrado',/já está cadastrado/.test(await av())&&posts.length===2);
 await pg.fill('#k_doc','529.982.247-25');await a('gravar');await pronto();ok('cadastra cliente',posts[2]&&posts[2].tipo==='F'&&posts[2].nome==='Cliente Novo',posts[2]);
 await menu('Movimento','Fechar o Caixa');ok('item sem tela avisa',/ainda não tem/.test(await av()));
 await menu('Movimento','Orçamento');await a('inclusao');await pg.click('[data-m=Cadastros]');await pg.click('#lista button:has-text("Clientes")');ok('trocar de tela pergunta antes',await pg.$('#perg[open]'));await pg.click('#sim');await pg.waitForTimeout(80);
 await pg.click('#normal');ok('volta ao Bling',!(await pg.$('#tela-menus'))&&await pg.isVisible('#tm-abrir'));await pg.click('#tm-abrir');ok('abre de novo',await pg.isVisible('#menu'));
 ok('uma consulta por vez no Bling',await pg.evaluate(()=>max)===1);
 for(const [w,h] of [[1366,768],[1280,650]]){await pg.setViewportSize({width:w,height:h});for(const [m,x] of [['Movimento','Orçamento'],['Produtos','Cadastro de Produtos'],['Cadastros','Clientes']]){await menu(m,x);const s=await pg.evaluate(()=>{const r=document.querySelector('#tela-menus').shadowRoot,b=r.querySelector('.bot').getBoundingClientRect();return[b.bottom<=innerHeight+1,r.querySelector('.app').scrollWidth<=innerWidth]});ok(x+' cabe em '+w+'x'+h,s[0]&&s[1],s)}}
 ok('sem erro na página',!erros.length,erros);await b.close();console.log(ruins?ruins+' FALHA(S)':'tudo certo');
})().catch(e=>{console.log('PAROU',e.message.slice(0,900));process.exit(1)});
