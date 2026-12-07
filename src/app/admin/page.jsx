"use client";
import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import PricingTab from "./PricingTab";
import "./pricing.css";
const u=process.env.NEXT_PUBLIC_SUPABASE_URL;
const k=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const db=u&&k?createClient(u,k):null;
const days=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const money=n=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(n)||0);
const editableFields={
 store_settings:["accepting_orders","whatsapp_number","opening_time","closing_time","open_days"],
 products:["name","price","is_active"],
 addons:["name","price","is_active"],
 delivery_areas:["name","fee","is_active"]
};
function changedValues(next,original,fields){
 if(!next||!original)return {};
 const changes={};
 for(const field of fields){
   const normalize=v=>{
     if(field==="open_days")return JSON.stringify([...(v||[])].map(Number).sort((a,b)=>a-b));
     if(field==="opening_time"||field==="closing_time")return String(v||"").slice(0,5);
     if(field==="price"||field==="fee")return Number(v);
     return v??"";
   };
   if(normalize(next[field])!==normalize(original[field]))changes[field]=next[field];
 }
 return changes;
}

export default function AdminPage(){
 const [user,setUser]=useState(null),[admin,setAdmin]=useState(false);
 const [email,setEmail]=useState(""),[password,setPassword]=useState("");
 const [info,setInfo]=useState("");
 const [store,setStore]=useState(null),[orders,setOrders]=useState([]);
 const [products,setProducts]=useState([]),[addons,setAddons]=useState([]),[areas,setAreas]=useState([]);
 const [newName,setNewName]=useState(""),[newPrice,setNewPrice]=useState("");
 const [tab,setTab]=useState("pedidos");
 const [busy,setBusy]=useState(false);
 const [savedData,setSavedData]=useState({store_settings:null,products:[],addons:[],delivery_areas:[]});
 const [forgotPassword,setForgotPassword]=useState(false),[recoveryMode,setRecoveryMode]=useState(false);
 const [newPassword,setNewPassword]=useState(""),[confirmPassword,setConfirmPassword]=useState("");
 const unsavedAcrossTabs=Boolean(
   Object.keys(changedValues(store,savedData.store_settings,editableFields.store_settings)).length
   || products.some(r=>Object.keys(changedValues(r,savedData.products.find(x=>x.id===r.id),editableFields.products)).length)
   || addons.some(r=>Object.keys(changedValues(r,savedData.addons.find(x=>x.id===r.id),editableFields.addons)).length)
   || areas.some(r=>Object.keys(changedValues(r,savedData.delivery_areas.find(x=>x.id===r.id),editableFields.delivery_areas)).length)
 );
 useEffect(()=>{
   const warn=event=>{if(unsavedAcrossTabs){event.preventDefault();event.returnValue="";}};
   window.addEventListener("beforeunload",warn);
   return()=>window.removeEventListener("beforeunload",warn);
 },[unsavedAcrossTabs]);
 useEffect(()=>{
   if(!db)return;
   db.auth.getUser().then(({data})=>setUser(data?.user||null));
   const {data:{subscription}}=db.auth.onAuthStateChange((event,session)=>{
     setUser(session?.user||null);
     if(event==="PASSWORD_RECOVERY"){setRecoveryMode(true);setForgotPassword(false);setInfo("");}
   });
   return()=>subscription.unsubscribe();
 },[]);
 useEffect(()=>{
   if(!db||!user){setAdmin(false);return;}
   let alive=true;
   db.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle().then(({data,error})=>{
     if(!alive)return;
     setAdmin(Boolean(data&&!error));
     if(data&&!error)refresh();
   });
   return()=>{alive=false};
 },[user?.id]);
 async function refresh(){
   if(!db)return;
   const [s,o,p,a,z]=await Promise.all([
     db.from("store_settings").select("*").eq("id",1).single(),
     db.from("orders").select("*").order("created_at",{ascending:false}).limit(100),
     db.from("products").select("*").order("sort_order"),
     db.from("addons").select("*").order("sort_order"),
     db.from("delivery_areas").select("*").order("name")
   ]);
   if(s.error||o.error||p.error||a.error||z.error){setInfo("Erro ao carregar dados. Confira o acesso de administrador.");return;}
   setStore(s.data);setOrders(o.data||[]);setProducts(p.data||[]);setAddons(a.data||[]);setAreas(z.data||[]);
   setSavedData({store_settings:s.data,products:p.data||[],addons:a.data||[],delivery_areas:z.data||[]});
 }
 async function login(signUp=false){
   if(!db||busy)return;setBusy(true);setInfo("");
   const res=signUp?await db.auth.signUp({email,password,options:{emailRedirectTo:window.location.origin+"/admin"}}):await db.auth.signInWithPassword({email,password});
   setInfo(res.error?res.error.message:signUp?"Conta solicitada. Confirme seu e-mail e peça autorização de administrador.":"Autenticação realizada.");
   setBusy(false);
 }
 async function requestPasswordReset(){
   if(!email.trim()){setInfo("Informe o e-mail cadastrado.");return;}
   setBusy(true);setInfo("");
   const {error}=await db.auth.resetPasswordForEmail(email.trim(),{
     redirectTo:window.location.origin+"/admin"
   });
   setInfo(error?error.message:"Se este e-mail estiver cadastrado, você receberá um link para definir uma nova senha. Confira também o spam.");
   setBusy(false);
 }
 async function changePassword(){
   if(!user){setInfo("Abra novamente o link de recuperação recebido por e-mail.");return;}
   if(newPassword.length<12){setInfo("Use pelo menos 12 caracteres na nova senha.");return;}
   if(newPassword!==confirmPassword){setInfo("As senhas informadas não coincidem.");return;}
   setBusy(true);setInfo("");
   const {error}=await db.auth.updateUser({password:newPassword});
   if(error){setInfo(error.message);setBusy(false);return;}
   await db.auth.signOut();
   setNewPassword("");setConfirmPassword("");
   setRecoveryMode(false);setForgotPassword(false);
   setInfo("Senha atualizada! Entre usando a nova senha.");
   setBusy(false);
 }
 async function persistChanges(table,row){
   const previous=table==="store_settings"?savedData.store_settings:savedData[table]?.find(r=>r.id===row.id);
   const changes=changedValues(row,previous,editableFields[table]);
   if(!Object.keys(changes).length)return {ok:true,changed:false};
   let query=db.from(table).update(table==="store_settings"?{...changes,updated_at:new Date().toISOString()}:changes).eq("id",row.id);
   if(table==="store_settings"&&previous?.updated_at)query=query.eq("updated_at",previous.updated_at);
   const {data,error}=await query.select("*").single();
   if(error||!data)return {ok:false,message:table==="store_settings"?
     "Não foi possível salvar. A configuração pode ter mudado em outra sessão. Atualize a página e revise.":(error?.message||"Não foi possível confirmar a gravação.")};
   setSavedData(old=>table==="store_settings"?{...old,store_settings:data}:
     {...old,[table]:old[table].map(r=>r.id===data.id?data:r)});
   if(table==="store_settings")setStore(data);
   if(table==="products")setProducts(old=>old.map(r=>r.id===data.id?data:r));
   if(table==="addons")setAddons(old=>old.map(r=>r.id===data.id?data:r));
   if(table==="delivery_areas")setAreas(old=>old.map(r=>r.id===data.id?data:r));
   return {ok:true,changed:true};
 }
 async function deleteOrder(order){
   if(busy)return;
   if(!window.confirm("Excluir permanentemente este pedido de "+order.customer_name+" ("+money(order.total)+")? Ele será removido da lista e deixará de contar nos relatórios. Essa ação não pode ser desfeita."))return;
   setBusy(true);setInfo("Excluindo pedido...");
   try{
     const {data,error}=await db.from("orders").delete().eq("id",order.id).select("id");
     if(error)throw error;
     if(!data||data.length!==1)throw new Error("Pedido não encontrado ou exclusão não autorizada.");
     setOrders(previous=>previous.filter(item=>item.id!==order.id));
     setInfo("Pedido excluído. Ele não será mais contabilizado.");
   }catch(error){setInfo("Não foi possível excluir o pedido: "+(error?.message||"erro desconhecido"));}
   finally{setBusy(false);}
 }
 async function save(table,row){
   if(busy)return;
   setBusy(true);setInfo("Salvando alterações...");
   try{
     if(table==="orders"){
       const {error}=await db.from("orders").update({status:row.status}).eq("id",row.id);
       setInfo(error?"Falha ao salvar status: "+error.message:"Status do pedido salvo.");
       if(!error)await refresh();
     }else{
       const result=await persistChanges(table,row);
       setInfo(result.ok?(result.changed?"Alteração salva e confirmada no banco.":"Não há alterações pendentes."):"Erro: "+result.message);
     }
   }catch(err){setInfo("Não foi possível salvar: "+(err?.message||"erro de rede"));}
   finally{setBusy(false);}
 }
 async function saveCurrentTab(){
   if(busy)return;
   if(tab==="config"){await save("store_settings",store);return;}
   const table=tab==="produtos"?"products":tab==="adicionais"?"addons":tab==="bairros"?"delivery_areas":null;
   if(!table)return;
   const current=table==="products"?products:table==="addons"?addons:areas;
   const pending=current.filter(r=>Object.keys(changedValues(r,savedData[table].find(x=>x.id===r.id),editableFields[table])).length);
   if(!pending.length){setInfo("Não há alterações pendentes.");return;}
   setBusy(true);setInfo("Salvando "+pending.length+" alteração(ões)...");
   let succeeded=0,failures=[];
   for(const row of pending){
     try{
       const res=await persistChanges(table,row);
       if(res.ok)succeeded++;else failures.push(row.name+": "+res.message);
     }catch(err){failures.push(row.name+": "+(err?.message||"erro de rede"));}
   }
   setInfo(failures.length?
     succeeded+" alteração(ões) salva(s). "+failures.length+" não foram salvas: "+failures.join(" | "):
     succeeded+" alteração(ões) salva(s) e confirmada(s) no banco.");
   setBusy(false);
 }
 async function add(){
   if(busy)return;
   if(unsavedAcrossTabs){setInfo("Salve ou descarte as alterações pendentes antes de cadastrar outro item.");return;}
   if(!newName.trim()){setInfo("Informe o nome.");return;}
   const value={name:newName.trim(),price:Number(newPrice)||0};
   if(tab==="bairros"){delete value.price;value.fee=Number(newPrice)||0;}
   if(tab==="produtos"){value.size_ml=0;value.addons_limit=4;}
   setBusy(true);
   const {error}=await db.from(tab==="produtos"?"products":tab==="adicionais"?"addons":"delivery_areas").insert(value);
   setInfo(error?error.message:"Item criado.");setBusy(false);
   if(!error){setNewName("");setNewPrice("");refresh();}
 }
 async function addPricingAddon(rawName){
   const name=String(rawName||"").trim().replace(/\s+/g," ");
   if(name.length<2||name.length>80)return {ok:false,message:"Informe um nome entre 2 e 80 caracteres."};
   const existing=addons.find(a=>a.name.toLocaleLowerCase("pt-BR")===name.toLocaleLowerCase("pt-BR"));
   if(existing){
     return {ok:false,message:existing.pricing_visible===false?
       "Esse complemento já existe. Use a opção Restaurar para voltar a exibi-lo.":
       "Já existe um complemento com este nome."};
   }
   const maxOrder=Math.max(0,...addons.map(a=>Number(a.sort_order)||0));
   const {data,error}=await db.from("addons").insert({
     name,price:0,is_active:false,pricing_visible:true,sort_order:maxOrder+1
   }).select("*").single();
   if(error)return {ok:false,message:error.code==="23505"?
      "Já existe um complemento com este nome. Atualize a página para conferir.":
      "Não foi possível cadastrar: "+error.message};
   setAddons(old=>[...old,data]);
   setSavedData(old=>({...old,addons:[...old.addons,data]}));
   return {ok:true,message:"Complemento cadastrado para precificação. Ele só aparecerá para os clientes se for ativado na aba Adicionais."};
 }
 async function setPricingAddonVisibility(id,visible){
   if(!addons.some(a=>a.id===id))return {ok:false,message:"Complemento não encontrado. Atualize a página."};
   const {data,error}=await db.from("addons").update({pricing_visible:visible}).eq("id",id).select("*").single();
   if(error)return {ok:false,message:"Não foi possível alterar a visibilidade: "+error.message};
   setAddons(old=>old.map(a=>a.id===id?data:a));
   setSavedData(old=>({...old,addons:old.addons.map(a=>a.id===id?data:a)}));
   return {ok:true,message:visible?
      "Complemento restaurado na precificação. Os custos anteriores foram preservados.":
      "Complemento ocultado apenas na precificação. Ele não será incluído nos cálculos enquanto estiver oculto. O cardápio e os custos existentes não foram modificados."};
 }
 if(!db)return <main className="section wrap"><h1>Painel Açaí Moví</h1><div className="status error">Supabase ainda não configurado. Falta definir NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY na Vercel.</div><p><a href="/">Voltar à loja</a></p></main>;
 if(recoveryMode&&user)return <main className="section wrap" style={{maxWidth:520}}><h1>Definir nova senha</h1>
  <div className="panel"><p>Escolha uma senha nova para a sua conta do Açaí Moví.</p>
  <div className="field"><label>Nova senha (mínimo de 12 caracteres)</label><input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></div>
  <div className="field"><label>Confirmar nova senha</label><input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/></div>
  <button className="btn" disabled={busy} onClick={changePassword}>Salvar nova senha</button>
  {info&&<div role="status" className="status">{info}</div>}</div></main>;
 if(!user)return <main className="section wrap" style={{maxWidth:520}}><h1>Painel Açaí Moví</h1><div className="panel">
  {forgotPassword?<><h2>Recuperar acesso</h2><p className="caption">Informe o e-mail da sua conta. Enviaremos um link para criar uma nova senha.</p>
    <div className="field"><label>E-mail</label><input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></div>
    <button disabled={busy} className="btn" onClick={requestPasswordReset}>Enviar link de recuperação</button>
    <button disabled={busy} className="btn secondary" onClick={()=>{setForgotPassword(false);setInfo("");}}>Voltar ao login</button></>:
    <form onSubmit={e=>{e.preventDefault();login();}}><h2>Entrar</h2><div className="field"><label>E-mail</label><input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></div>
    <div className="field"><label>Senha</label><input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></div>
    <button type="submit" disabled={busy} className="btn">Entrar</button> <button type="button" disabled={busy} className="btn secondary" onClick={()=>login(true)}>Criar conta</button>
    <p><button type="button" disabled={busy} className="btn secondary" onClick={()=>{setForgotPassword(true);setInfo("");}}>Esqueci minha senha</button></p>
    <p className="caption">O cadastro não concede automaticamente permissão de administrador.</p></form>}
  {info&&<div role="status" className="status">{info}</div>}
  </div></main>;
 if(!admin)return <main className="section wrap"><h1>Painel Açaí Moví</h1><div className="status">Conta autenticada, mas ainda sem acesso de administrador. Peça ao responsável para cadastrar seu UUID na tabela admin_users do Supabase.<p><code>{user.id}</code></p></div><button className="btn secondary" onClick={()=>db.auth.signOut()}>Sair</button></main>;
 const menu=[["pedidos","Pedidos"],["config","Loja e horários"],["produtos","Produtos"],["adicionais","Adicionais"],["bairros","Bairros"],["precificacao","Precificação"]];
 const rows=tab==="produtos"?products:tab==="adicionais"?addons:areas;
 const changeRow=(id,field,value)=>{const set=tab==="produtos"?setProducts:tab==="adicionais"?setAddons:setAreas;set(old=>old.map(r=>r.id===id?{...r,[field]:value}:r));};
 const storePending=Object.keys(changedValues(store,savedData.store_settings,editableFields.store_settings)).length;
 const pendingRows=(table,current)=>current.filter(r=>Object.keys(changedValues(r,savedData[table].find(x=>x.id===r.id),editableFields[table])).length);
 const productPending=pendingRows("products",products).length;
 const addonsPending=pendingRows("addons",addons).length;
 const areasPending=pendingRows("delivery_areas",areas).length;
 const pendingCount=tab==="config"?storePending:tab==="produtos"?productPending:tab==="adicionais"?addonsPending:tab==="bairros"?areasPending:0;
 const hasUnsaved=unsavedAcrossTabs;
 const switchTab=id=>{
   if(busy||tab===id)return;
   if(hasUnsaved){
     if(!window.confirm("Existem alterações não salvas. Deseja descartá-las e mudar de aba?"))return;
     setStore(savedData.store_settings);
     setProducts(savedData.products);setAddons(savedData.addons);setAreas(savedData.delivery_areas);
   }
   setTab(id);setInfo("");
 };
 return <main className="section wrap"><div className="line"><div><h1>Painel administrativo</h1><p className="muted">Açaí Moví • {user.email}</p></div><button className="btn secondary" onClick={()=>db.auth.signOut()}>Sair</button></div>
  <div className="delivery-choices" style={{margin:"24px 0"}}>{menu.map(([id,label])=><button key={id} className={"btn "+(tab===id?"":"secondary")} onClick={()=>switchTab(id)}>{label}</button>)}</div>
  {info&&<div role="status" className="status">{info}</div>}
  {pendingCount>0&&<div className="status" role="status" style={{borderLeft:"4px solid #c47b15",marginBottom:16}}>
   <strong>{pendingCount} alteração(ões) ainda não salva(s).</strong>
   <p className="small">Os clientes só verão estas mudanças depois da confirmação no banco. Salve antes de sair desta aba.</p>
   <button className="btn" type="button" disabled={busy} onClick={saveCurrentTab}>{busy?"Salvando...":"Salvar "+pendingCount+" alteração(ões)"}</button>
  </div>}
  {tab==="config"&&store&&<div className="panel"><h2>Configurações da loja</h2>
   <p className="caption">Situação gravada: <strong>{savedData.store_settings?.accepting_orders?"Recebimento habilitado":"Recebimento desabilitado"}</strong>. Alterar o interruptor não publica a mudança até você salvar.</p>
   <label className="radio"><input type="checkbox" disabled={busy} checked={store.accepting_orders} onChange={e=>setStore({...store,accepting_orders:e.target.checked})}/> Aceitar pedidos (interruptor geral)</label>
   <div className="field"><label>WhatsApp da loja com DDI 55</label><input placeholder="5546999999999" disabled={busy} value={store.whatsapp_number||""} onChange={e=>setStore({...store,whatsapp_number:e.target.value})}/></div>
   <div className="grid-two"><div className="field"><label>Abre às</label><input type="time" disabled={busy} value={String(store.opening_time||"13:00").slice(0,5)} onChange={e=>setStore({...store,opening_time:e.target.value})}/></div><div className="field"><label>Fecha às</label><input type="time" disabled={busy} value={String(store.closing_time||"22:00").slice(0,5)} onChange={e=>setStore({...store,closing_time:e.target.value})}/></div></div>
   <div className="field"><label>Dias de atendimento</label><div className="delivery-choices">{days.map((name,day)=><label className="radio" key={day}><input type="checkbox" disabled={busy} checked={(store.open_days||[]).includes(day)} onChange={e=>setStore({...store,open_days:e.target.checked?[...(store.open_days||[]),day].sort():(store.open_days||[]).filter(x=>x!==day)})}/>{name}</label>)}</div></div>
   <p className="caption">Fuso: America/Sao_Paulo. Desative o interruptor para fechar a loja imediatamente.</p>
   <button className="btn" disabled={busy||!storePending} onClick={()=>save("store_settings",store)}>{busy?"Salvando...":storePending?"Salvar configurações • alteração pendente":"Configurações salvas"}</button>
  </div>}
  {tab==="pedidos"&&<div className="panel"><div className="line"><h2>Pedidos recentes</h2><button className="btn secondary" disabled={busy} onClick={refresh}>Atualizar</button></div><p className="caption">Pedidos de teste podem ser excluídos individualmente. A exclusão é permanente e impede que sejam considerados nos relatórios; confirme com atenção antes de apagar pedidos reais.</p>{orders.length===0?<p className="empty">Nenhum pedido registrado ainda.</p>:orders.map(o=><div className="cart-item" key={o.id}>
   <div className="line"><strong>{o.customer_name} • {money(o.total)}</strong><small>{new Date(o.created_at).toLocaleString("pt-BR")}</small></div>
   <p className="small">{o.phone} • {o.fulfillment==="delivery"?(o.delivery_area+" — "+o.delivery_address):"Retirada"} • {o.payment_method}</p>
   <p className="small">{(o.items||[]).map(i=>i.quantity+"× "+i.name).join(" · ")}</p>
   <div className="line" style={{flexWrap:"wrap"}}><select aria-label="Status do pedido" value={o.status} onChange={e=>setOrders(old=>old.map(x=>x.id===o.id?{...x,status:e.target.value}:x))}>{["novo","confirmado","preparando","saiu_para_entrega","finalizado","cancelado"].map(x=><option key={x} value={x}>{x}</option>)}</select><button disabled={busy} className="btn secondary" onClick={()=>save("orders",o)}>Salvar status</button><button type="button" disabled={busy} className="btn secondary" style={{color:"#a42335",borderColor:"#dfafba"}} onClick={()=>deleteOrder(o)} aria-label={"Excluir pedido de "+o.customer_name}>Excluir pedido</button></div>
  </div>)}</div>}
  {["produtos","adicionais","bairros"].includes(tab)&&<div className="panel"><h2>{menu.find(m=>m[0]===tab)?.[1]}</h2><p className="caption">{tab==="adicionais"?"Para complemento que acabou, selecione Esgotado e clique em Salvar alterações. O complemento sai do cardápio para novos pedidos, sem alterar os pedidos já recebidos.":"Produtos e bairros indisponíveis deixam de aparecer no cardápio; pedidos anteriores permanecem registrados."}</p>
    {rows.map(r=><div className="cart-item" key={r.id}><div className="grid-two"><div className="field"><label>Nome</label><input disabled={busy} value={r.name} onChange={e=>changeRow(r.id,"name",e.target.value)}/></div><div className="field"><label>Valor (R$)</label><input type="number" min="0" step=".01" disabled={busy} value={tab==="bairros"?r.fee:r.price} onChange={e=>changeRow(r.id,tab==="bairros"?"fee":"price",e.target.value)}/></div></div>
    <div className="line" style={{flexWrap:"wrap"}}>{tab==="adicionais"?<label className="field" style={{margin:0,flex:"1 1 180px"}}><strong>Disponibilidade</strong><select disabled={busy} value={r.is_active?"disponivel":"esgotado"} onChange={e=>changeRow(r.id,"is_active",e.target.value==="disponivel")} aria-label={"Disponibilidade de "+r.name}><option value="disponivel">Disponível para pedidos</option><option value="esgotado">Esgotado — não oferecer</option></select></label>:<label className="radio"><input type="checkbox" disabled={busy} checked={r.is_active} onChange={e=>changeRow(r.id,"is_active",e.target.checked)}/> Ativo</label>}<button disabled={busy||!Object.keys(changedValues(r,savedData[tab==="produtos"?"products":tab==="adicionais"?"addons":"delivery_areas"].find(x=>x.id===r.id),editableFields[tab==="produtos"?"products":tab==="adicionais"?"addons":"delivery_areas"])).length} className="btn secondary" onClick={()=>save(tab==="produtos"?"products":tab==="adicionais"?"addons":"delivery_areas",r)}>{Object.keys(changedValues(r,savedData[tab==="produtos"?"products":tab==="adicionais"?"addons":"delivery_areas"].find(x=>x.id===r.id),editableFields[tab==="produtos"?"products":tab==="adicionais"?"addons":"delivery_areas"])).length?"Salvar alterações":"Salvo"}</button></div>
    </div>)}
    {pendingCount>0&&<p><button type="button" className="btn" disabled={busy} onClick={saveCurrentTab}>Salvar todas as alterações pendentes ({pendingCount})</button></p>}
    <hr className="divider"/><h3>Novo item</h3><div className="grid-two"><div className="field"><label>Nome</label><input value={newName} onChange={e=>setNewName(e.target.value)}/></div><div className="field"><label>Valor (R$)</label><input type="number" min="0" step=".01" value={newPrice} onChange={e=>setNewPrice(e.target.value)}/></div></div><button className="btn" disabled={busy} onClick={add}>Adicionar</button>
  </div>}
  {tab==="precificacao"&&<PricingTab db={db} products={products} addons={addons} onCreateAddon={addPricingAddon} onSetAddonVisibility={setPricingAddonVisibility}/>} 
  <p className="caption">Altere os campos e clique em Salvar. Apenas mudanças confirmadas no Supabase passam a valer para novos pedidos. Pedidos já registrados permanecem no histórico.</p>
 </main>;
}
