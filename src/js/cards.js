import { openNubariaDB } from "./database.js";
import { parseAmount } from "./money.js";
import { showNubariaMessage, showNubariaConfirm } from "./dialogs.js";

const money=new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:2});
const today=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const monthNow=()=>today().slice(0,7);
const id=()=>crypto.randomUUID?crypto.randomUUID():`card-${Date.now()}-${Math.random().toString(16).slice(2)}`;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const monthDiff=(a,b)=>{const [ay,am]=a.split("-").map(Number),[by,bm]=b.split("-").map(Number);return (by-ay)*12+bm-am};
async function read(name){const db=await openNubariaDB();try{return await new Promise((res,rej)=>{const r=db.transaction(name,"readonly").objectStore(name).getAll();r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}finally{db.close()}}
async function write(name,record){const db=await openNubariaDB();try{await new Promise((res,rej)=>{const tx=db.transaction(name,"readwrite");tx.objectStore(name).put(record);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)})}finally{db.close()}}
async function remove(name,key){const db=await openNubariaDB();try{await new Promise((res,rej)=>{const tx=db.transaction(name,"readwrite");tx.objectStore(name).delete(key);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})}finally{db.close()}}

export async function mountCards(container){
 let cards=[],editingCard=null,editingItem=null;
 const load=async()=>{cards=await read("tarjetas");};
 const render=async()=>{
  await load();
  const current=monthNow();
  const activeItems=cards.flatMap(card=>(card.items||[]).filter(item=>item.type==="subscription"||Number(item.installments||0)>Number(item.paidInstallments||0)).map(item=>({...item,cardName:card.name,cardId:card.id})));
  const monthly=activeItems.reduce((s,item)=>s+Number(item.monthlyAmount||item.amount||0),0);
  container.innerHTML=`<section class="finance-module cards-module">
   <div class="module-intro"><div><span class="section-kicker">TUS MEDIOS DE CRÉDITO</span><h2>Tarjetas bajo control</h2><p>Registrá compras en cuotas y suscripciones sin perder de vista lo que falta.</p></div><div class="module-total"><span>Compromisos mensuales estimados</span><strong>${money.format(monthly)}</strong></div></div>
   <div class="module-grid">
    <article class="panel module-form-panel"><h3>${editingCard?"Editar tarjeta":"Agregar tarjeta"}</h3><form id="card-form" class="module-form">
     <label>Nombre o identificación<input name="name" maxlength="50" placeholder="Ej. Visa Platinum" required></label>
     <label>Banco o entidad<input name="bank" maxlength="50" placeholder="Ej. Banco Nación"></label>
     <label>Red<select name="brand"><option>Visa</option><option>Mastercard</option><option>American Express</option><option>Naranja</option><option>Otra</option></select></label>
     <div class="module-actions"><button class="primary-button" type="submit">${editingCard?"Guardar tarjeta":"Agregar tarjeta"}</button>${editingCard?'<button class="secondary-button" type="button" id="cancel-card">Cancelar</button>':""}</div>
    </form></article>
    <article class="panel module-form-panel"><h3>${editingItem?"Editar compromiso":"Registrar compra o suscripción"}</h3><form id="card-item-form" class="module-form">
     <label>Tarjeta<select name="cardId" required>${cards.map(c=>`<option value="${esc(c.id)}" ${editingItem?.cardId===c.id?"selected":""}>${esc(c.name)}</option>`).join("")}</select></label>
     <label>Tipo<select name="type" id="card-item-type"><option value="purchase">Compra en cuotas</option><option value="subscription">Suscripción mensual</option></select></label>
     <label>Concepto<input name="concept" maxlength="80" placeholder="Ej. Heladera / Streaming" required></label>
     <label>Importe total<input name="amount" id="card-item-amount" type="text" inputmode="decimal" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ej. 120000" required></label>
     <label class="purchase-only">Cantidad de cuotas<input name="installments" id="card-item-installments" type="number" min="1" max="120" value="1"></label>
     <label class="purchase-only">Cuotas ya abonadas<input name="paidInstallments" type="number" min="0" max="120" value="0"></label>
     <label>Mes de inicio<input name="startMonth" type="month" value="${current}" required></label>
     <div class="module-actions"><button class="primary-button" type="submit">${editingItem?"Guardar cambios":"Guardar compromiso"}</button>${editingItem?'<button class="secondary-button" type="button" id="cancel-item">Cancelar</button>':""}</div>
    </form></article>
   </div>
   <div class="module-section-title"><div><span class="section-kicker">RESUMEN</span><h3>Mis tarjetas</h3></div><span>${cards.length} registradas</span></div>
   <div class="card-list">${cards.length?cards.map(card=>{
    const items=card.items||[];
    return `<article class="panel card-account"><div class="card-account-head"><div class="card-chip">▦</div><div class="card-account-title"><strong>${esc(card.name)}</strong><small>${esc(card.brand||"Tarjeta")} · ${esc(card.bank||"Sin banco")}</small></div><div class="card-account-actions"><button class="text-button" data-edit-card="${esc(card.id)}">Editar</button><button class="text-button danger-text" data-delete-card="${esc(card.id)}">Eliminar</button></div></div>
    <div class="card-commitments">${items.length?items.map(item=>{
      const isSub=item.type==="subscription",monthsElapsed=Math.max(0,monthDiff(item.startMonth||current,current)+1),paid=Number(item.paidInstallments||0),total=Number(item.installments||1),remaining=Math.max(0,total-paid),monthlyAmount=Number(item.monthlyAmount|| (Number(item.amount||0)/Math.max(1,total)));
      const currentInstallment=isSub?0:Math.min(total,Math.max(1,monthsElapsed));
      return `<div class="commitment-row"><div class="commitment-copy"><span class="commitment-type ${isSub?"subscription":"purchase"}">${isSub?"SUSCRIPCIÓN":"COMPRA EN CUOTAS"}</span><strong>${esc(item.concept)}</strong><small>${isSub?"Importe mensual":"Cuota "+currentInstallment+" de "+total+" · "+paid+" abonadas"} · Desde ${esc(item.startMonth||"—")}</small></div><div class="commitment-value"><strong>${money.format(isSub?monthlyAmount:monthlyAmount)}</strong><small>${isSub?"Mensual":remaining+" cuotas pendientes"}</small></div><div class="commitment-actions">${!isSub&&remaining>0?'<button class="text-button" data-paid-item="'+esc(card.id)+'|'+esc(item.id)+'">Marcar cuota abonada</button>':""}<button class="text-button" data-edit-item="${esc(card.id)}|${esc(item.id)}">Editar</button><button class="text-button danger-text" data-delete-item="${esc(card.id)}|${esc(item.id)}">Quitar</button></div></div>`;
    }).join(""):'<p class="module-empty-note">Todavía no hay compras ni suscripciones asociadas.</p>'}</div></article>`;
   }).join(""):'<article class="panel module-empty"><span>▣</span><h3>Empezá por agregar tu tarjeta</h3><p>Después vas a poder registrar cuotas y suscripciones.</p></article>'}</div>
   <p class="module-note">Este registro es de seguimiento: las compras no se descuentan del Balance automáticamente. Cuando pagues el resumen de la tarjeta, registralo en Gastos fijos para que impacte en tu balance.</p>
  </section>`;
  const cardForm=container.querySelector("#card-form");
  if(editingCard){cardForm.elements.name.value=editingCard.name;cardForm.elements.bank.value=editingCard.bank||"";cardForm.elements.brand.value=editingCard.brand||"Visa";}
  cardForm.addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(cardForm),name=String(f.get("name")||"").trim();if(!name)return;const old=editingCard;await write("tarjetas",{id:old?.id||id(),name,bank:String(f.get("bank")||"").trim(),brand:String(f.get("brand")||"Visa"),items:old?.items||[],createdAt:old?.createdAt||Date.now(),updatedAt:Date.now()});editingCard=null;await render()});
  container.querySelector("#cancel-card")?.addEventListener("click",()=>{editingCard=null;render()});
  const itemForm=container.querySelector("#card-item-form");
  const typeSelect=itemForm.elements.type;
  const toggleType=()=>{container.querySelectorAll(".purchase-only").forEach(el=>el.hidden=typeSelect.value==="subscription")};
  typeSelect.addEventListener("change",toggleType);toggleType();
  const amountInput=itemForm.querySelector("#card-item-amount");
  if(editingItem){const item=editingItem.item;if(item){itemForm.elements.cardId.value=editingItem.cardId;itemForm.elements.type.value=item.type;itemForm.elements.concept.value=item.concept;amountInput.value=String(item.amount??"");itemForm.elements.installments.value=item.installments||1;itemForm.elements.paidInstallments.value=item.paidInstallments||0;itemForm.elements.startMonth.value=item.startMonth||current;toggleType()}}
  itemForm.addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(itemForm),card=cards.find(c=>c.id===String(f.get("cardId"))),type=String(f.get("type")),amount=parseAmount(amountInput.value),concept=String(f.get("concept")||"").trim(),installments=type==="subscription"?0:Number(f.get("installments")),paid=type==="subscription"?0:Number(f.get("paidInstallments")),startMonth=String(f.get("startMonth")||"");if(!card||!concept||!Number.isFinite(amount)||amount<=0||!/^\d{4}-\d{2}$/.test(startMonth)||(type==="purchase"&&(!Number.isInteger(installments)||installments<1||paid<0||paid>installments))){await showNubariaMessage("Revisá el concepto, el importe y los datos de las cuotas.");amountInput.focus();return}
   const old=editingItem?.item;const amountHistory=[...(old?.amountHistory||[])];if(type==="subscription"&&old&&Number(old.amount)!==amount)amountHistory.push({amount:Number(old.amount),fromMonth:old.startMonth||current,untilMonth:monthNow()});const item={...(old||{}),id:old?.id||id(),type,concept,amount,installments,paidInstallments:paid,startMonth,monthlyAmount:type==="subscription"?amount:amount/installments,amountHistory,createdAt:old?.createdAt||Date.now(),updatedAt:Date.now()};
   try{await write("tarjetas",{...card,items:[...(card.items||[]).filter(x=>x.id!==item.id),item],updatedAt:Date.now()});editingItem=null;await render();await showNubariaMessage("El compromiso se actualizó correctamente.","Cambios guardados")}catch(error){console.error("No se pudo guardar el compromiso de la tarjeta:",error);await showNubariaMessage("No pudimos guardar los cambios. El compromiso original sigue guardado. Intentá nuevamente.","No se guardaron los cambios")}});
  container.querySelector("#cancel-item")?.addEventListener("click",()=>{editingItem=null;render()});
  container.querySelectorAll("[data-edit-card]").forEach(b=>b.addEventListener("click",()=>{editingCard=cards.find(c=>c.id===b.dataset.editCard);editingItem=null;render()}));
  container.querySelectorAll("[data-delete-card]").forEach(b=>b.addEventListener("click",async()=>{const card=cards.find(c=>c.id===b.dataset.deleteCard);if(card&&await showNubariaConfirm("Se eliminará la tarjeta y sus compromisos guardados. ¿Querés continuar?","Eliminar tarjeta")){await remove("tarjetas",card.id);await render()}}));
  container.querySelectorAll("[data-edit-item]").forEach(b=>b.addEventListener("click",()=>{const [cid,iid]=b.dataset.editItem.split("|"),card=cards.find(c=>c.id===cid),item=card?.items?.find(x=>x.id===iid);if(item){editingCard=null;editingItem={cardId:cid,item};render()}}));
  container.querySelectorAll("[data-delete-item]").forEach(b=>b.addEventListener("click",async()=>{const [cid,iid]=b.dataset.deleteItem.split("|"),card=cards.find(c=>c.id===cid);if(card&&await showNubariaConfirm("¿Quitar este compromiso de la tarjeta?","Confirmar")){await write("tarjetas",{...card,items:card.items.filter(x=>x.id!==iid)});await render()}}));
  container.querySelectorAll("[data-paid-item]").forEach(b=>b.addEventListener("click",async()=>{const [cid,iid]=b.dataset.paidItem.split("|"),card=cards.find(c=>c.id===cid),item=card?.items?.find(x=>x.id===iid);if(!item)return;if(item.paidInstallments>=item.installments)return;await write("tarjetas",{...card,items:card.items.map(x=>x.id===iid?{...x,paidInstallments:Number(x.paidInstallments||0)+1,updatedAt:Date.now()}:x)});await render()}));
 };
 try{await render()}catch(error){console.error(error);container.innerHTML='<article class="panel"><h2>No pudimos abrir Tarjetas</h2><p>Intentá recargar Nubaria.</p></article>'}
}
