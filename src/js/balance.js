import { openNubariaDB } from "./database.js";

const STORE_NAMES = ["ingresos", "pagos", "gastosFijos"];
const money = new Intl.NumberFormat("es-AR", {
  style: "currency", currency: "ARS", maximumFractionDigits: 2
});
const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const currentMonth = () => today().slice(0, 7);
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadData() {
  const db = await openNubariaDB();
  try {
    const tx = db.transaction(STORE_NAMES, "readonly");
    const completed = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("No se pudieron leer los movimientos."));
    });
    const results = await Promise.all(STORE_NAMES.map(name =>
      requestResult(tx.objectStore(name).getAll())
    ));
    await completed;
    return Object.fromEntries(STORE_NAMES.map((name, index) => [name, results[index]]));
  } finally {
    db.close();
  }
}

function monthLabel(month) {
  const [year, number] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric" })
    .format(new Date(year, number - 1, 1));
}

function sum(values) {
  return values.reduce((total, value) => total + Number(value || 0), 0);
}

export async function mountBalance(container) {
  let selectedMonth = currentMonth();

  const render = async () => {
    const data = await loadData();
    const { ingresos, pagos, gastosFijos } = data;
    const endOfMonth = selectedMonth + "-31";

    const monthIncomes = ingresos.filter(item => item.date?.slice(0, 7) === selectedMonth);
    const monthPayments = pagos.filter(item => item.date?.slice(0, 7) === selectedMonth);

    const fixedPayments = gastosFijos.flatMap(item =>
      (item.payments || [])
        .filter(payment => payment.date?.slice(0, 7) === selectedMonth)
        .map(payment => ({ ...payment, concept: item.concept, category: item.category || "Sin categoría" }))
    );

    const incomeTotal = sum(monthIncomes.map(item => item.amount));
    const dailyExpenses = sum(monthPayments.map(item => item.amount));
    const fixedPaid = sum(fixedPayments.map(item => item.amount));
    const expenseTotal = dailyExpenses + fixedPaid;
    const difference = incomeTotal - expenseTotal;

    // Pendiente al cierre del mes consultado: solo obligaciones ya vencidas
    // para esa fecha y descontando los pagos realizados hasta ese día.
    const pendingItems = gastosFijos.filter(item => item.dueDate && item.dueDate <= endOfMonth)
      .map(item => {
        const paidByMonthEnd = sum((item.payments || [])
          .filter(payment => payment.date && payment.date <= endOfMonth)
          .map(payment => payment.amount));
        return { ...item, balance: Math.max(0, Number(item.amount || 0) - paidByMonthEnd) };
      })
      .filter(item => item.balance > 0.004);
    const pendingTotal = sum(pendingItems.map(item => item.balance));

    const categoryTotals = new Map();
    for (const item of monthPayments) {
      const category = item.category || "Sin categoría";
      categoryTotals.set(category, (categoryTotals.get(category) || 0) + Number(item.amount || 0));
    }
    for (const item of fixedPayments) {
      const category = item.category || "Sin categoría";
      categoryTotals.set(category, (categoryTotals.get(category) || 0) + Number(item.amount || 0));
    }
    const categoryData = [...categoryTotals.entries()]
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);
    const chartColors = ["#7798f8", "#55c6a0", "#f0b46b", "#d58be8", "#e58a9d", "#63b8d5", "#a6b77b"];
    let chartAngle = 0;
    const chartStops = categoryData.map((item, index) => {
      const start = chartAngle;
      chartAngle += expenseTotal > 0 ? item.amount / expenseTotal * 360 : 0;
      return `${chartColors[index % chartColors.length]} ${start.toFixed(2)}deg ${chartAngle.toFixed(2)}deg`;
    }).join(", ");


    const months = [
      currentMonth(),
      ...ingresos.map(item => item.date?.slice(0, 7)),
      ...pagos.map(item => item.date?.slice(0, 7)),
      ...gastosFijos.map(item => item.dueDate?.slice(0, 7)),
      ...gastosFijos.flatMap(item => (item.payments || []).map(payment => payment.date?.slice(0, 7)))
    ].filter(Boolean);
    const monthOptions = [...new Set(months)].sort((a, b) => b.localeCompare(a));

    const recentActivity = [
      ...monthIncomes.map(item => ({ date: item.date, createdAt: Number(item.createdAt || item.updatedAt || 0), concept: item.concept, amount: Number(item.amount || 0), type: "income" })),
      ...monthPayments.map(item => ({ date: item.date, createdAt: Number(item.createdAt || item.updatedAt || 0), concept: item.concept, amount: Number(item.amount || 0), type: "expense" })),
      ...fixedPayments.map(item => ({ date: item.date, createdAt: Number(item.createdAt || 0), concept: item.concept, amount: Number(item.amount || 0), type: "expense" }))
    ].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

    container.innerHTML = `
      <section class="balance-screen">
        <div class="balance-toolbar">
          <div><p class="eyebrow">TUS NÚMEROS, CLAROS</p><h2>${escapeHTML(monthLabel(selectedMonth))}</h2></div>
          <label class="month-picker">Consultar mes
            <select id="balance-month">${monthOptions.map(month => `<option value="${month}" ${month === selectedMonth ? "selected" : ""}>${escapeHTML(monthLabel(month))}</option>`).join("")}</select>
          </label>
        </div>

        <div class="balance-section-heading"><h3>Movimientos del mes</h3><span>${recentActivity.length} registrados</span></div>
        <div class="balance-activity">
          ${recentActivity.length ? recentActivity.map(item => `
            <article class="balance-activity-row">
              <span class="balance-activity-icon ${item.type}">${item.type === "income" ? "↗" : "↘"}</span>
              <div><strong>${escapeHTML(item.concept)}</strong><small>${new Intl.DateTimeFormat("es-AR").format(new Date(item.date + "T12:00:00"))}</small></div>
              <strong class="balance-activity-amount ${item.type}">${item.type === "income" ? "+" : "−"} ${money.format(item.amount)}</strong>
            </article>`).join("") : '<div class="panel income-empty"><div class="empty-icon">▥</div><h3>Sin movimientos este mes</h3><p>Cuando registres ingresos y pagos, vas a ver acá el resumen.</p></div>'}
        </div>


        <article class="balance-main-card">
          <span>Diferencia del mes</span>
          <strong class="${difference < 0 ? "negative" : "positive"}">${money.format(difference)}</strong>
          <small>Ingresos cobrados menos gastos efectivamente pagados</small>
        </article>

        <div class="balance-stats">
          <article class="balance-stat income"><span>Ingresos cobrados</span><strong>${money.format(incomeTotal)}</strong><small>${monthIncomes.length} movimientos</small></article>
          <article class="balance-stat expense"><span>Gastos pagados</span><strong>${money.format(expenseTotal)}</strong><small>${monthPayments.length + fixedPayments.length} pagos realizados</small></article>
          <article class="balance-stat pending"><span>Pendiente de pago</span><strong>${money.format(pendingTotal)}</strong><small>${pendingItems.length} obligaciones con saldo al cierre del mes</small></article>
        </div>

        <article class="panel balance-breakdown">
          <h3>¿En qué se fue el dinero?</h3>
          <div class="balance-line"><span>Gastos cotidianos</span><strong>${money.format(dailyExpenses)}</strong></div>
          <div class="balance-line"><span>Gastos fijos abonados</span><strong>${money.format(fixedPaid)}</strong></div>
          <div class="balance-line total"><span>Total de gastos</span><strong>${money.format(expenseTotal)}</strong></div>
        </article>

        <article class="panel balance-category-panel">
          <div class="balance-panel-heading"><div><span class="section-kicker">DISTRIBUCIÓN</span><h3>¿A dónde fue tu dinero?</h3></div><span class="balance-category-total">${money.format(expenseTotal)}</span></div>
          ${categoryData.length ? `<div class="balance-category-layout">
            <div class="balance-donut" style="background:conic-gradient(${chartStops})"><div><strong>${categoryData.length}</strong><small>categorías</small></div></div>
            <div class="balance-legend">${categoryData.map((item,index)=>`<div class="balance-legend-row"><i style="--legend-color:${chartColors[index % chartColors.length]}"></i><span>${escapeHTML(item.name)}</span><strong>${money.format(item.amount)}</strong><small>${expenseTotal>0?Math.round(item.amount/expenseTotal*100):0}%</small></div>`).join("")}</div>
          </div>` : '<p class="balance-empty-note">Cuando registres pagos con categorías, vas a ver acá cómo se distribuyen tus gastos.</p>'}
        </article>

        <p class="balance-note">Las compras con tarjeta y las cuotas de créditos no se descuentan hasta que registres su pago. Los pagos parciales de gastos fijos se cuentan en la fecha en que los abonaste.</p>
      </section>`;

    container.querySelector("#balance-month").addEventListener("change", event => {
      selectedMonth = event.target.value;
      render();
    });
  };

  try {
    await render();
  } catch (error) {
    console.error(error);
    container.innerHTML = '<article class="panel"><h2>No pudimos calcular el balance</h2><p>Revisá que el navegador permita el almacenamiento local e intentá recargar Nubaria.</p></article>';
  }
}
