import { openNubariaDB } from "./database.js";
import { mountIncomes } from "./incomes.js";
import { mountFixedExpenses } from "./fixed-expenses.js";
import { mountPayments } from "./payments.js";
import { mountBackup } from "./backup.js";
import { mountBalance } from "./balance.js";
import { mountCards } from "./cards.js";
import { mountCredits } from "./credits.js";
import { mountSettings } from "./settings.js";

const screenNames = {
  inicio: "Inicio", ingresos: "Ingresos", "gastos-fijos": "Gastos fijos",
  pagos: "Pagos", tarjetas: "Tarjetas", creditos: "Créditos",
  balance: "Balance mensual", configuracion: "Configuración"
};
const descriptions = {
  tarjetas: "Administrá tus tarjetas, compras en cuotas y suscripciones.",
  creditos: "Llevá el seguimiento de préstamos y cuotas.",
};
const title = document.querySelector("#screen-title");
const content = document.querySelector("#screen-content");
const nav = document.querySelector("#main-nav");
const themeToggle = document.querySelector("#theme-toggle");
const settingsShortcut = document.querySelector("#settings-shortcut");
const money = new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:2});
const today = () => { const d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const monthKey = today().slice(0,7);

function readStore(tx,name) {
  return new Promise((resolve,reject) => {
    const request=tx.objectStore(name).getAll();
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
async function mountHome() {
  content.innerHTML = `<section class="home-screen"><article class="home-hero"><div class="home-hero-copy"><span class="hero-kicker">TU TRANQUILIDAD EMPIEZA ACÁ</span><h2>Ordená tus finanzas.<br><em>Respirá tranquilo.</em></h2><p>Todo lo importante de tu dinero, en un solo lugar.</p><button class="hero-cta" data-go="balance">Ver mi balance <span>↗</span></button></div><div class="hero-orbit"><div class="orbit-core"><span>N</span><small>NUBARIA</small></div><i class="orbit-dot dot-one"></i><i class="orbit-dot dot-two"></i><i class="orbit-dot dot-three"></i></div><div class="hero-glow"></div></article><div class="home-section-head"><div><span class="section-kicker">VISTA GENERAL</span><h2>Tu mes, en perspectiva</h2></div><span class="home-date">${new Intl.DateTimeFormat("es-AR",{month:"long",year:"numeric"}).format(new Date())}</span></div><div class="home-metrics" id="home-metrics"><article class="home-metric"><span>Ingresos</span><strong>—</strong><small>Este mes</small></article><article class="home-metric"><span>Gastos</span><strong>—</strong><small>Este mes</small></article><article class="home-metric"><span>Disponible</span><strong>—</strong><small>Ingresos menos gastos</small></article></div><div class="home-section-head shortcuts-heading"><div><span class="section-kicker">A MANO</span><h2>¿Qué necesitás hacer?</h2></div></div><div class="home-shortcuts"><button class="shortcut-card shortcut-income" data-go="ingresos"><span class="shortcut-icon">↗</span><span><strong>Registrar ingreso</strong><small>Sumá dinero que recibiste</small></span><b>→</b></button><button class="shortcut-card shortcut-payment" data-go="pagos"><span class="shortcut-icon">↘</span><span><strong>Registrar un pago</strong><small>Anotá un gasto realizado</small></span><b>→</b></button><button class="shortcut-card shortcut-fixed" data-go="gastos-fijos"><span class="shortcut-icon">▤</span><span><strong>Ver vencimientos</strong><small>Controlá tus obligaciones</small></span><b>→</b></button><button class="shortcut-card shortcut-balance" data-go="balance"><span class="shortcut-icon">◒</span><span><strong>Analizar mi mes</strong><small>Entendé cómo viene tu dinero</small></span><b>→</b></button></div><p class="home-footnote"><span>✦</span> Un paso a la vez. Tus finanzas, en calma.</p></section>`;
  content.querySelectorAll("[data-go]").forEach(button=>button.addEventListener("click",()=>showScreen(button.dataset.go)));
  try {
    const db=await openNubariaDB();
    const tx=db.transaction(["ingresos","pagos","gastosFijos"],"readonly");
    const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
    const [incomes,payments,fixed]=await Promise.all([readStore(tx,"ingresos"),readStore(tx,"pagos"),readStore(tx,"gastosFijos")]);
    await done; db.close();
    const incomeTotal=incomes.filter(x=>x.date?.slice(0,7)===monthKey).reduce((s,x)=>s+Number(x.amount||0),0);
    const dailyTotal=payments.filter(x=>x.date?.slice(0,7)===monthKey).reduce((s,x)=>s+Number(x.amount||0),0);
    const fixedPaid=fixed.flatMap(x=>x.payments||[]).filter(x=>x.date?.slice(0,7)===monthKey).reduce((s,x)=>s+Number(x.amount||0),0);
    const expenseTotal=dailyTotal+fixedPaid;
    const metrics=content.querySelector("#home-metrics");
    metrics.innerHTML=`<article class="home-metric metric-income"><span><i>↗</i> Ingresos</span><strong>${money.format(incomeTotal)}</strong><small>${incomes.filter(x=>x.date?.slice(0,7)===monthKey).length} movimientos este mes</small></article><article class="home-metric metric-expense"><span><i>↘</i> Gastos</span><strong>${money.format(expenseTotal)}</strong><small>Pagos efectivamente realizados</small></article><article class="home-metric metric-balance"><span><i>◈</i> Disponible</span><strong>${money.format(incomeTotal-expenseTotal)}</strong><small>Ingresos menos gastos</small></article>`;
  } catch(error) { console.error("No se pudo cargar el resumen de inicio:",error); }
}
function showScreen(screen) {
  const name=screenNames[screen]?screen:"inicio";
  title.textContent=screenNames[name];
  document.querySelectorAll("[data-screen]").forEach(button=>button.classList.toggle("active",button.dataset.screen===name));
  if(name==="ingresos") mountIncomes(content);
  else if(name==="gastos-fijos") mountFixedExpenses(content);
  else if(name==="pagos") mountPayments(content);
  else if(name==="tarjetas") mountCards(content);
  else if(name==="creditos") mountCredits(content);
  else if(name==="balance") mountBalance(content);
  else if(name==="configuracion") mountSettings(content);
  else if(name==="inicio") mountHome();
  else content.innerHTML=`<article class="screen-placeholder"><p class="eyebrow">PRÓXIMAMENTE</p><h2>${screenNames[name]}</h2><p>${descriptions[name]||"Estamos preparando esta sección para que sea tan simple y agradable como el resto de Nubaria."}</p></article>`;
  history.replaceState(null,"",`#${name}`);
  document.querySelector(".sidebar").classList.remove("nav-open");
}
nav.addEventListener("click",event=>{const button=event.target.closest("[data-screen]");if(button)showScreen(button.dataset.screen);});
document.querySelector(".settings-link").addEventListener("click",()=>showScreen("configuracion"));
settingsShortcut.addEventListener("click",()=>showScreen("configuracion"));
themeToggle.addEventListener("click",()=>{
  const root=document.documentElement;
  const next=root.dataset.theme==="light"?"dark":"light";
  root.dataset.theme=next;
  themeToggle.innerHTML=next==="light"?"☾ <span>Modo nocturno</span>":"☼ <span>Modo claro</span>";
  localStorage.setItem("nubaria-theme",next);
});
const savedTheme=localStorage.getItem("nubaria-theme");
if(savedTheme==="light")document.documentElement.dataset.theme="light";
themeToggle.innerHTML=(document.documentElement.dataset.theme==="light")?"☾ <span>Modo nocturno</span>":"☼ <span>Modo claro</span>";
showScreen(location.hash.slice(1)||"inicio");
openNubariaDB().then(db=>db.close()).catch(error=>console.error("No se pudo preparar el almacenamiento local:",error));
if("serviceWorker" in navigator&&location.protocol!=="file:")window.addEventListener("load",()=>navigator.serviceWorker.register("./service-worker.js").catch(error=>console.error("No se pudo registrar el modo sin conexión:",error)));
