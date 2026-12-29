// tenta quebrar o piloto contra um PDV de mentira mais parecido com o real: o pedido salva sozinho no "servidor" e já aparece na lateral
const {chromium}=require('/opt/node22/lib/node_modules/playwright'),fs=require('fs'),path=require('path');
let H=fs.readFileSync(__dirname+'/teste/falso-pdv-completo.html','utf8');
const troca=(a,b)=>{if(!H.includes(a))throw Error('nao achei '+a.slice(0,60));H=H.replace(a,b)};
// servidor persistente (sobrevive ao F5) e autosave que aparece na lista lateral
troca("window.pedidos=[];",`window.pedidos=[];`);
troca("const auto=()=>{",`const X=Object.assign({modoPct:0,selMs:40,insMs:30},window.FX||{});
const srv=()=>JSON.parse(localStorage.getItem('srv')||'{}');
const foto=(final)=>({num:s.orderData.numeroPedido,itens:s.items.map(i=>[i.id,i.q]),cliente:s.contactData.id,vend:s.paymentInfo.nomeVendedor,forma,desc:$('#valor_desconto').val(),total:$('#total_venda').val(),final});
const gravaSrv=(f)=>{if(!s.orderData.numeroPedido)return;const o=srv();o[s.orderData.numeroPedido]=foto(f);localStorage.setItem('srv',JSON.stringify(o));if(!s.pendingOrders.some(p=>p.numeroPedido===s.orderData.numeroPedido))s.pendingOrders.push({id:3,numeroPedido:s.orderData.numeroPedido})};
s.pendingOrders=[{id:1,numeroPedido:4770}];prox=4800+Object.keys(srv()).length;
const auto=()=>{setTimeout(()=>gravaSrv(false),0);`);
troca("d=n($('#valor_desconto').val());","sb=t,d=X.modoPct?sb*n($('#valor_desconto').val())/100:n($('#valor_desconto').val());");
troca("select(e,u){e.preventDefault();setTimeout(()=>{","select(e,u){e.preventDefault();setTimeout(()=>{if(X.semProduto)return;");
troca("$('#preco_total').val(u.item.preco)},40)","$('#preco_total').val(u.item.preco)},X.selMs)");
troca("total();parc()},30)});","total();parc()},X.insMs)});$('#desconto_venda_button').on('click',()=>{X.modoPct=!X.modoPct;total()});");
troca("s.contactData={id:u.item.id,nome:u.item.value};","s.contactData={id:u.item.id,nome:u.item.value};auto();if(X.vendTarde)setTimeout(()=>{s.paymentInfo.nomeVendedor='Bia'},X.vendTarde);");
troca("saveOrder(){F.salvou++;","saveOrder(){F.salvou++;if(X.semRede)return $.Deferred();if(X.saveFalha)fetch('/sumiu').catch(()=>{});if(X.saveNada)return $.Deferred().resolve();");
troca("d.resolve()},60)","gravaSrv(true);if(X.limpaAoSalvar)$('#btn_nova_venda').click();d.resolve()},60)");
troca("parc();\n</script>",`parc();
// atalhos do Bling ligados no document, chamando função interna (não a de window.frenteCaixa)
if(X.poll)setInterval(()=>fetch('/avisos?'+Date.now()).catch(()=>{}),300);
frenteCaixa.loadOpenOrders=()=>{if(X.listaFalha)return;setTimeout(()=>{Object.keys(srv()).forEach(k=>{if(!s.pendingOrders.some(p=>p.numeroPedido==k))s.pendingOrders.push({id:3,numeroPedido:+k})})},50)};
$('#btn_nova_venda').on('click',()=>{if(X.focaBusca)setTimeout(()=>$('#busca_produto').focus(),50)});
$(document).on('keydown',e=>{if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='f')F.finalizou++;if(e.key==='F8')F.excluiu++;if(e.key==='F9')F.finalizou++;F.teclas=(F.teclas||0)+1});
if(X.sujaProduto)P.push({id:104,codigo:'CB4',nome:'Cabo 4mm sem preco',preco:null,unidade:'M'});
if(X.tresCasas)P.push({id:105,codigo:'FIO',nome:'Fio trescasas',preco:'2,795',unidade:'M'});
if(X.muitos)for(let i=0;i<X.muitos;i++)P.push({id:200+i,codigo:'M'+(100+i),nome:'Item '+(100+i),preco:'1,00',unidade:'UN'});
if(X.vendEspaco)V[0].value='Ana Exemplo ';
</script>`);
troca('s.orderData.numeroPedido=prox++',"s.orderData.numeroPedido=(()=>{const k=+(localStorage.getItem('prox')||4800);localStorage.setItem('prox',k+1);return k})()");
const PIL='<script src="/piloto/frente-de-caixa-piloto.user.js"></script>';
const srvr=require('http').createServer((q,r)=>{const u=new URL(q.url,'http://x');r.setHeader('content-type',(/\.js$/.test(u.pathname)?'text/javascript':'text/html')+'; charset=utf-8');if(u.pathname==='/avisos')return r.end('{}');if(u.pathname==='/pdv.php')return r.end(H.replace('<!--SCRIPTS-->',PIL));if(u.pathname==='/orcamentos.php')return r.end('<body><h1>Propostas</h1>'+PIL);try{r.end(fs.readFileSync(path.join(__dirname,u.pathname)))}catch(e){r.statusCode=404;r.end()}}).listen(8790,'127.0.0.1');
const U='http://127.0.0.1:8790/pdv.php',out=[];
const srv=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('srv')||'{}')),aviso=p=>p.innerText('.ae-aviso').catch(()=>'(sem aviso)'),ir=p=>p.click('#ae-avancar');
const msg=(p,ms=40000)=>p.waitForFunction(()=>{const b=document.querySelector('#ae-avancar');return b&&!b.disabled&&document.querySelector('.ae-aviso').textContent},null,{timeout:ms}).then(()=>aviso(p));
async function venda(p,{cli,prods,desc,pix=true}){await p.waitForSelector('.ae-app');if(await p.locator('#t1-busca-vendedor').count()){await p.fill('#t1-busca-vendedor','ana');await p.locator('li[role=option]').first().click()}
 if(cli){await p.click('#t1-identificar');await p.fill('#t1-busca-cliente',cli);await p.locator('li[role=option]').first().click()}else await p.click('#t1-consumidor');await ir(p);
 for(const [x,q] of prods){await p.fill('#t2-busca',x);await p.waitForSelector('.t2-op');await p.press('#t2-busca','Enter');await p.waitForTimeout(120);if(q)await p.locator('[data-qtd]').last().fill(q)}
 if(desc){await p.click('[data-modo=pct]');await p.fill('#t2-desc',desc)}await ir(p);if(pix)await p.locator('.t3-formas button',{hasText:'Pix'}).click()}
const limpar=async p=>{await p.click('#ae-limpar');await p.waitForTimeout(700);await p.click('#ae-limpar')};
const RED=p=>msg(p).then(async a=>({a,srv:await srv(p)}));
const C={
R1a_outra_requisicao_engana:[{saveNada:1,poll:1},async p=>{await venda(p,{prods:[['disj','3']]});await p.evaluate(()=>{});await ir(p);return RED(p)}],
R1b_requisicao_que_falhou_engana:[{saveNada:1,saveFalha:1},async(p,c)=>{await c.route('**/sumiu',r=>r.abort('internetdisconnected'));await venda(p,{prods:[['disj','3']]});await ir(p);return RED(p)}],
R2_F5_e_lista_que_nao_carrega:[{insMs:900,listaFalha:1},async p=>{await venda(p,{prods:[['disj','3'],['cabo','2']]});await ir(p);await p.waitForFunction(()=>store.state.items.length===1);await p.waitForTimeout(500);await p.reload();const r=[await msg(p)];for(let i=0;i<2;i++){await ir(p);await p.waitForTimeout(300);r.push(await msg(p))}return {r,srv:await srv(p)}}],
R3_duas_guias_juntas:[{insMs:900},async(p,c)=>{await venda(p,{prods:[['disj'],['cabo'],['quadro']]});const g=await p.evaluate(()=>sessionStorage.getItem('ae-pdv-venda'));const p2=await c.newPage();p2.on('dialog',d=>d.accept().catch(()=>{}));await p2.addInitScript(g=>{if(!sessionStorage.getItem('ae-pdv-venda'))sessionStorage.setItem('ae-pdv-venda',g)},g);await p2.goto(U);await p2.waitForSelector('.ae-app');await ir(p);await p.waitForTimeout(200);await ir(p2);const b1=await msg(p2);await ir(p2);const b2=await msg(p2);const a=await msg(p);return {a,b1,b2,srv:await srv(p)}}],
R3b_duas_guias_mesmo_instante:[{},async(p,c)=>{await venda(p,{prods:[['disj']]});const g=await p.evaluate(()=>sessionStorage.getItem('ae-pdv-venda'));const p2=await c.newPage();await p2.addInitScript(g=>{if(!sessionStorage.getItem('ae-pdv-venda'))sessionStorage.setItem('ae-pdv-venda',g)},g);await p2.goto(U);await p2.waitForSelector('.ae-app');await Promise.all([ir(p),ir(p2)]);const [a,b]=await Promise.all([msg(p),msg(p2)]);return {a,b,srv:await srv(p)}}],
R6_foco_no_campo_do_Bling_depois_da_venda:[{focaBusca:1},async p=>{await venda(p,{prods:[['disj']]});await ir(p);const a=await msg(p);await p.waitForTimeout(300);const foco=await p.evaluate(()=>document.activeElement.id);await p.keyboard.press('Control+Shift+F');await p.keyboard.type('789');return {a,foco,campoBling:await p.inputValue('#busca_produto'),finalizou:await p.evaluate(()=>F.finalizou)}}],

A_rede_cai_no_salvar:[{semRede:1},async p=>{await venda(p,{cli:'obra',prods:[['disj','3']],desc:'5'});await ir(p);const a=await msg(p);await ir(p);await p.waitForTimeout(300);const b=await msg(p);return {a,b,srv:await srv(p)}}],
A2_salvar_nao_salva:[{saveNada:1},async p=>{await venda(p,{prods:[['disj','3']],desc:'5'});await ir(p);return {a:await msg(p),srv:await srv(p)}}],
B_F5_no_meio:[{insMs:900},async p=>{await venda(p,{prods:[['disj','3'],['cabo','2']]});await ir(p);await p.waitForFunction(()=>store.state.items.length===1);await p.waitForTimeout(100);await p.reload();const a=await msg(p);await ir(p);await p.waitForTimeout(300);const b=await msg(p);return {a,b,srv:await srv(p)}}],
B2_F5_depois_de_salvar:[{},async p=>{await venda(p,{prods:[['disj','3']]});await p.evaluate(()=>{const o=frenteCaixa.saveOrder;frenteCaixa.saveOrder=function(){const r=o();setTimeout(()=>location.reload(),200);return r}});await ir(p);await p.waitForTimeout(3000);const x=await p.evaluate(()=>[AE.atual,document.querySelector('.ae-aviso').textContent,localStorage.getItem('ae-pdv-envios')]);const a=await msg(p,4000).catch(()=>'(nada)');return {x,a,srv:await srv(p)};await ir(p);await p.waitForTimeout(300);const b=await msg(p);return {a,b,srv:await srv(p)}}],
C_bling_limpa_ao_salvar:[{limpaAoSalvar:1},async p=>{await venda(p,{prods:[['disj','3']]});await ir(p);const a=await msg(p);await ir(p);await p.waitForTimeout(300);const b=await msg(p);return {a,b,srv:await srv(p)}}],
D_limpar_e_outro_cliente_mesmo_produto:[{},async p=>{await venda(p,{cli:'obra',prods:[['disj','3']]});await p.evaluate(()=>{const f=frenteCaixa.saveOrder;let n=0;frenteCaixa.saveOrder=function(){return n++?f():Promise.reject()}});await ir(p);const a=await msg(p),s1=await srv(p);await limpar(p);await venda(p,{prods:[['disj','3']]});await ir(p);await p.waitForTimeout(300);const b=await msg(p);return {a,s1,b,srv:await srv(p)}}],
D2_limpar_e_outro_produto:[{},async p=>{await venda(p,{cli:'obra',prods:[['disj','3']]});await p.evaluate(()=>{frenteCaixa.saveOrder=()=>Promise.reject()});await ir(p);const a=await msg(p),s1=await srv(p);await limpar(p);await venda(p,{prods:[['cabo','2']]});await ir(p);await p.waitForTimeout(300);const b=await msg(p);await p.waitForTimeout(100);return {a,s1,b,srv:await srv(p)}}],
E_abre_pedido_de_outro_depois_de_falha:[{semProduto:1},async p=>{await venda(p,{cli:'obra',prods:[['disj','3']]});await ir(p);const a=await msg(p);await p.evaluate(()=>{const s=store.state;s.items=[{id:'103',q:1,t:1234.56}];s.orderData={numeroPedido:4770};s.contactData={id:'77',nome:'Cliente do Joao'};s.paymentInfo={idVendedor:'9',nomeVendedor:'Joao'};tit.textContent='Venda - Pedido 4770'});await ir(p);await p.waitForTimeout(300);const b=await msg(p);await ir(p);await p.waitForTimeout(300);const c3=await msg(p);return {a,b,c3,diario:await p.evaluate(()=>localStorage.getItem('ae-pdv-envios')),estado:await p.evaluate(()=>[store.state.orderData.numeroPedido,store.state.contactData,store.state.paymentInfo])}}],
F_vendedor_com_espaco:[{vendEspaco:1},async p=>{await venda(p,{prods:[['disj']]});await ir(p);return {a:await msg(p),srv:await srv(p)}}],
G_um_produto_sem_preco_na_busca:[{sujaProduto:1},async p=>{await p.waitForSelector('.ae-app');return p.evaluate(()=>AE.bling.buscarProdutos('cabo').then(r=>r.map(x=>x.nome),e=>'ERRO '+e.message))}],
Q_preco_tres_casas:[{tresCasas:1},async p=>{await venda(p,{prods:[['fio tres','2']]});await ir(p);return {a:await msg(p),srv:await srv(p)}}],
H_20_produtos_bling_lento:[{muitos:20,selMs:450,insMs:450},async p=>{await venda(p,{prods:Array.from({length:20},(_,i)=>['M'+(100+i)])});const r=[];for(let k=0;k<4;k++){const t=Date.now();await ir(p);await p.waitForTimeout(300);r.push([(await msg(p)).slice(0,150),Date.now()-t]);if(await p.evaluate(()=>AE.atual==='inicio'))break}return {r,srv:Object.values(await srv(p)).map(x=>[x.num,x.itens.length,x.final])}}],
I_clique_duplo_manda_sem_conferir:[{},async p=>{await venda(p,{prods:[['disj']]});await p.click('text=Voltar');await p.dblclick('#ae-avancar',{delay:30});await p.waitForTimeout(2500);return {a:await aviso(p),srv:await srv(p)}}],
I2_clique_duplo_orcamento:[{},async p=>{await p.waitForSelector('.ae-app');await p.click('#t1-orcamento');await p.fill('#t1-busca-vendedor','ana');await p.locator('li[role=option]').first().click();await p.click('#t1-consumidor');await ir(p);await p.fill('#t2-busca','disj');await p.waitForSelector('.t2-op');await p.press('#t2-busca','Enter');await p.dblclick('#ae-avancar',{delay:30});await p.waitForTimeout(1500);return {url:p.url()}}],
J_atalho_do_Bling_por_baixo:[{insMs:600},async p=>{await venda(p,{prods:[['disj'],['cabo']]});const f0=await p.evaluate(()=>document.activeElement.tagName+'#'+document.activeElement.id);await p.focus('#ae-avancar');await p.waitForTimeout(100);await p.keyboard.press('Enter');await p.waitForTimeout(400);const f1=await p.evaluate(()=>document.activeElement.tagName+'#'+document.activeElement.id);await p.keyboard.press('F9');await p.keyboard.press('F8');const m=await msg(p);return {f0,f1,F:await p.evaluate(()=>({finalizou:F.finalizou,excluiu:F.excluiu})),m}}],
K_vendedor_trocado_tarde:[{vendTarde:900,insMs:300},async p=>{await venda(p,{cli:'obra',prods:[['disj']]});await ir(p);return {a:await msg(p),srv:await srv(p)}}],
L_guia_duplicada:[{},async(p,c)=>{await venda(p,{prods:[['disj']]});const g=await p.evaluate(()=>sessionStorage.getItem('ae-pdv-venda'));const p2=await c.newPage();await p2.addInitScript(g=>{if(!sessionStorage.getItem('ae-pdv-venda'))sessionStorage.setItem('ae-pdv-venda',g)},g);await p2.goto(U);await p2.waitForSelector('.ae-app');await ir(p);const a=await msg(p);await p2.reload();await p2.waitForSelector('#ae-avancar');await ir(p2);await p2.waitForTimeout(300);const b=await msg(p2);return {a,b,srv:await srv(p)}}],
N_desconto_com_campo_em_pct:[{modoPct:1},async p=>{await venda(p,{prods:[['quadro','2']],desc:'7'});await ir(p);return {a:await msg(p),srv:await srv(p)}}],
P_tela_normal_libera:[{},async p=>{await p.waitForSelector('.ae-app');await p.click('text=Tela normal do Bling');await p.waitForTimeout(3500);await p.click('#btn_finalizar_venda');return p.evaluate(()=>({finalizou:F.finalizou,apps:document.querySelectorAll('.ae-app').length}))}],
};
(async()=>{const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});const so=process.argv.slice(2);
await Promise.all(Object.entries(C).filter(([n])=>!so.length||so.some(x=>n.startsWith(x))).map(async([n,[fx,f]])=>{const c=await b.newContext({viewport:{width:1366,height:720}}),p=await c.newPage(),er=[];p.setDefaultTimeout(9000);p.on('pageerror',e=>er.push(e.message));p.on('dialog',d=>d.accept().catch(()=>{}));await c.addInitScript(x=>{window.FX=x},fx);
 let r;try{await p.goto(U);r=await f(p,c)}catch(e){r='TESTE QUEBROU '+String(e).slice(0,300)+' | '+await aviso(p)}out.push([n,r,er]);await c.close()}));
out.sort((a,b)=>a[0]<b[0]?-1:1).forEach(([n,r,er])=>console.log('### '+n+'\n'+JSON.stringify(r,null,0)+(er.length?'\nERRO PAGINA '+er:'')));await b.close();srvr.close()})();
