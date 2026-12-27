import { openNubariaDB } from "./database.js";
import { parseAmount, attachMoneyInput } from "./money.js";
import { showNubariaMessage, showNubariaConfirm } from "./dialogs.js";

const money=new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:2});
const today=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const id=()=>crypto.randomUUID?crypto.randomUUID():`credit-${Date.now()}-${Math.random().toString(16).slice(2)}`;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateLabel=v=>v?new Intl.DateTimeFormat("es-AR").format(new Date(v+"T12:00:00")):"—";
const addMonth=date=>{const d=new Date(date+"T12:00:00");const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+1);const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));return d.toISOString().slice(0,10)};
async function read(name){const db=await openNubariaDB();try{return await new Promise((res,rej)=>{const r=db.transaction(name,"readonly").objectStore(name).getAll();r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}finally{db.close()}}
async function writeMany(records){const db=await openNubariaDB();try{await new Promise((res,rej)=>{const tx=db.transaction(["creditos","gastosFijos"],"readwrite");for(const [store,record] of records)tx.objectStore(store).put(record);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)})}finally{db.close()}}
async function remove(name,key){const db=await openNubariaDB();try{await new Promise((res,rej)=>{const tx=db.transaction(name,"readwrite");tx.objectStore(name).delete(key);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})}finally{db.close()}}

export async function mountCredits(container){
 let credits=[],editingId=null,payingId=null;
 const render=async()=>{
  [credits]=await Promise.all([read("creditos")]);
  const totalOutstanding=credits.reduce((s,c)=>s+Math.max(0,Number(c.installmentAmount||0)*(Number(c.totalInstallments||0)-Number(c.paidInstallments||0))),0);
  container.innerHTML=`<section class="finance-module credits-module">
   <div class="module-intro"><div><span class="section-kicker">PRÉSTAMOS Y FINANCIACIONES</span><h2>Un plan claro para cada cuota</h2><p>Seguí el avance de tus créditos y registrá cada pago sin que el calendario lo marque como abonado automáticamente.</p></div><div class="module-total"><span>Saldo estimado de cuotas</span><strong>${money.format(totalOutstanding)}</strong></div></div>
   <article class="panel module-form-panel"><h3>${editingId?"Editar crédito":"Agregar crédito"}</h3><form id="credit-form" class="module-form credit-form">
    <label>Nombre del crédito<input name="name" maxlength="70" placeholder="Ej. Préstamo personal" required></label>
    <label>Entidad<input name="lender" maxlength="60" placeholder="Ej. Banco / financiera"></label>
    <label>Importe de cada cuota<input name="installmentAmount" id="credit-amount" inputmode="decimal" placeholder="Ej. 85000" required></label>
    <label>Cantidad total de cuotas<input name="totalInstallments" type="number" min="1" max="600" required></label>
    <label>Cuotas ya pagadas<input name="paidInstallments" type="number" min="0" max="600" value="0" required></label>
    <label>Próximo vencimiento<input name="nextDueDate" type="date" value="${today()}" required></label>
    <div class="module-actions"><button class="primary-button" type="submit">${editingId?"Guardar cambios":"Guardar crédito"}</button>${editingId?'<button class="secondary-button" type="button" id="cancel-credit">Cancelar</button>':""}</div>
   </form><p class="module-note">Cuando registrás un pago, Nubaria crea o actualiza la obligación correspondiente en Gastos fijos. Así el Balance lo cuenta en la fecha real en que se abonó.</p></article>
   <div class="module-section-title"><div><span class="section-kicker">SEGUIMIENTO</span><h3>Créditos vigentes</h3></div><span>${credits.length} registrados</span></div>
   <div class="credit-list">${credits.length?credits.map(c=>{
    const total=Number(c.totalInstallments||0),paid=Number(c.paidInstallments||0),remaining=Math.max(0,total-paid),percent=total?Math.min(100,paid/total*100):0;
    return `<article class="panel credit-card"><div class="credit-card-head"><div><span class="commitment-type purchase">CRÉDITO</span><h3>${esc(c.name)}</h3><small>${esc(c.lender||"Entidad no especificada")}</small></div><div class="card-account-actions"><button class="text-button" data-edit-credit="${esc(c.id)}">Editar</button><button class="text-button danger-text" data-delete-credit="${esc(c.id)}">Eliminar</button></div></div>
     <div class="credit-numbers"><div><small>Cuota</small><strong>${money.format(c.installmentAmount)}</strong></div><div><small>Pagadas</small><strong>${paid} / ${total}</strong></div><div><small>Restantes</small><strong>${remaining}</strong></div><div><small>Saldo estimado</small><strong>${money.format(Number(c.installmentAmount||0)*remaining)}</strong></div></div>
     <div class="credit-progress"><span style="width:${percent}%"></span></div>
     <div class="credit-next"><span>${remaining?"Próximo vencimiento: "+dateLabel(c.nextDueDate):"Crédito cancelado"}</span>${remaining?'<button class="primary-button small-button" data-pay-credit="'+esc(c.id)+'">Registrar pago</button>':""}</div>
     ${payingId===c.id?'<form class="credit-pay-form" data-credit-pay="'+esc(c.id)+'"><label>Importe abonado<input name="amount" inputmode="decimal" value="'+String(c.installmentAmount).replace(".",",")+'" required></label><label>Fecha real del pago<input name="date" type="date" value="'+today()+'" required></label><div class="module-actions"><button class="primary-button" type="submit">Confirmar pago</button><button class="secondary-button" type="button" data-cancel-credit-pay>Cancelar</button></div></form>':""}
    </article>`;
   }).join(""):'<article class="panel module-empty"><span>◇</span><h3>Todavía no hay créditos</h3><p>Agregá un préstamo o financiación para empezar a seguir sus cuotas.</p></article>'}</div>
  </section>`;
  const form=container.querySelector("#credit-form");
  if(editingId){const c=credits.find(x=>x.id===editingId);if(c){for(const k of ["name","lender","installmentAmount","totalInstallments","paidInstallments","nextDueDate"])form.elements[k].value=c[k]??"";form.elements.installmentAmount.value=String(c.installmentAmount).replace(".",",")}}
  attachMoneyInput(form.querySelector("#credit-amount"));
  form.addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(form),name=String(f.get("name")||"").trim(),lender=String(f.get("lender")||"").trim(),amount=parseAmount(f.get("installmentAmount")),total=Number(f.get("totalInstallments")),paid=Number(f.get("paidInstallments")),nextDueDate=String(f.get("nextDueDate")||"");if(!name||!Number.isFinite(amount)||amount<=0||!Number.isInteger(total)||total<1||!Number.isInteger(paid)||paid<0||paid>total||!/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)){await showNubariaMessage("Revisá los datos del crédito y sus cuotas.");return}const old=credits.find(x=>x.id===editingId);if(old&&paid<Number(old.paidInstallments||0)){await showNubariaMessage("No podés reducir las cuotas pagadas desde esta edición.");return}await writeMany([["creditos",{id:editingId||id(),name,lender,installmentAmount:amount,totalInstallments:total,paidInstallments:paid,nextDueDate,createdAt:old?.createdAt||Date.now(),updatedAt:Date.now()}]]);editingId=null;await render()});
  container.querySelector("#cancel-credit")?.addEventListener("click",()=>{editingId=null;render()});
  container.querySelectorAll("[data-edit-credit]").forEach(b=>b.addEventListener("click",()=>{editingId=b.dataset.editCredit;payingId=null;render()}));
  container.querySelectorAll("[data-delete-credit]").forEach(b=>b.addEventListener("click",async()=>{const c=credits.find(x=>x.id===b.dataset.deleteCredit);if(c&&await showNubariaConfirm("Se eliminará el seguimiento del crédito. Las obligaciones ya registradas en Gastos fijos no se borrarán. ¿Continuar?","Eliminar crédito")){await remove("creditos",c.id);await render()}}));
  container.querySelectorAll("[data-pay-credit]").forEach(b=>b.addEventListener("click",()=>{payingId=b.dataset.payCredit;render()}));
  container.querySelectorAll("[data-cancel-credit-pay]").forEach(b=>b.addEventListener("click",()=>{payingId=null;render()}));
  container.querySelectorAll("[data-credit-pay]").forEach(formEl=>formEl.addEventListener("submit",async e=>{e.preventDefault();const c=credits.find(x=>x.id===formEl.dataset.creditPay);if(!c)return;const f=new FormData(formEl),amount=parseAmount(f.get("amount")),date=String(f.get("date")||"");const quota=Number(c.installmentAmount);if(!Number.isFinite(amount)||amount<=0||amount>quota+0.004||!/^\d{4}-\d{2}-\d{2}$/.test(date)){await showNubariaMessage("El importe debe ser mayor a cero y no superar el valor de la cuota.");return}const installmentNumber=Number(c.paidInstallments||0)+1,obligationId=`credit-${c.id}-${installmentNumber}`;const existing=(await read("gastosFijos")).find(x=>x.id===obligationId);const previousPaid=(existing?.payments||[]).reduce((s,p)=>s+Number(p.amount||0),0);const remainingQuota=Math.max(0,quota-previousPaid);if(amount>remainingQuota+0.004){await showNubariaMessage("El importe supera el saldo que falta para completar esta cuota.");return}const payments=[...(existing?.payments||[]),{id:id(),amount,date,createdAt:Date.now()}];const paidSum=payments.reduce((s,p)=>s+Number(p.amount||0),0);const obligation={id:obligationId,concept:`${c.name} · Cuota ${installmentNumber}/${c.totalInstallments}`,amount:quota,dueDate:c.nextDueDate,category:"Créditos",payments,registeredAt:existing?.registeredAt||today(),createdAt:existing?.createdAt||Date.now(),updatedAt:Date.now(),creditId:c.id,installmentNumber};const completed=paidSum+0.004>=quota;const updatedCredit={...c,paidInstallments:completed?installmentNumber:Number(c.paidInstallments||0),nextDueDate:completed?addMonth(c.nextDueDate):c.nextDueDate,updatedAt:Date.now()};try{await writeMany([["creditos",updatedCredit],["gastosFijos",obligation]]);payingId=null;await render();}catch(error){console.error(error);await showNubariaMessage("No se pudo registrar el pago. Intentá nuevamente.")}}));
 };
 try{await render()}catch(error){console.error(error);container.innerHTML='<article class="panel"><h2>No pudimos abrir Créditos</h2><p>Intentá recargar Nubaria.</p></article>'}
}
