import { openNubariaDB } from "./database.js";
import { showNubariaMessage, showNubariaConfirm } from "./dialogs.js";

const STORE_NAMES = ["ingresos", "gastosFijos", "pagos", "tarjetas", "creditos", "categorias", "configuracion"];
const BACKUP_FORMAT = "nubaria-backup";
const BACKUP_VERSION = 1;

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readAllData() {
  const db = await openNubariaDB();
  try {
    const tx = db.transaction(STORE_NAMES, "readonly");
    const data = {};
    await Promise.all(STORE_NAMES.map(async name => {
      data[name] = await requestResult(tx.objectStore(name).getAll());
    }));
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return data;
  } finally {
    db.close();
  }
}

function countRecords(data) {
  return STORE_NAMES.reduce((total, name) => total + data[name].length, 0);
}

function downloadBackup(backup, suffix = "copia") {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const date = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `nubaria-${suffix}-${date}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function createBackup() {
  const data = await readAllData();
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: "Nubaria",
    createdAt: new Date().toISOString(),
    theme: localStorage.getItem("nubaria-theme") || "dark",
    counts: Object.fromEntries(STORE_NAMES.map(name => [name, data[name].length])),
    data
  };
}

function validateBackup(value) {
  if (!value || value.format !== BACKUP_FORMAT || value.version !== BACKUP_VERSION || !value.data || typeof value.data !== "object") {
    throw new Error("El archivo no es una copia de seguridad válida de Nubaria o pertenece a una versión incompatible.");
  }
  for (const name of STORE_NAMES) {
    if (!Array.isArray(value.data[name])) throw new Error(`La copia está incompleta: falta la sección ${name}.`);
    for (const record of value.data[name]) {
      if (!record || typeof record !== "object" || !("id" in record)) {
        throw new Error(`Hay un registro inválido en la sección ${name}. No se modificó ningún dato.`);
      }
    }
  }
  return value;
}

async function restoreData(data) {
  const db = await openNubariaDB();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAMES, "readwrite");
      for (const name of STORE_NAMES) {
        const store = tx.objectStore(name);
        store.clear();
        for (const record of data[name]) store.put(record);
      }
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("La restauración fue cancelada."));
    });
  } finally {
    db.close();
  }
}

export async function mountBackup(container) {
  let selectedBackup = null;
  container.innerHTML = `
    <section class="backup-screen">
      <article class="panel backup-panel">
        <p class="eyebrow">PROTEGÉ TU INFORMACIÓN</p>
        <h2>Copias de seguridad</h2>
        <p>Guardá todos tus movimientos y preferencias en un archivo que podés conservar o pasar a otro teléfono.</p>
        <div class="backup-action">
          <div><strong>Crear una copia</strong><small>Descarga un archivo con tus datos actuales.</small></div>
          <button type="button" class="primary-button" id="backup-export">Descargar copia</button>
        </div>
      </article>
      <article class="panel backup-panel">
        <p class="eyebrow">RECUPERAR INFORMACIÓN</p>
        <h3>Restaurar una copia</h3>
        <p>Elegí un archivo de Nubaria. Antes de restaurar vas a ver cuántos registros contiene y se descargará una copia de tus datos actuales como protección.</p>
        <label class="backup-file-label">Seleccionar archivo JSON
          <input type="file" id="backup-file" accept=".json,application/json">
        </label>
        <div id="backup-preview" class="backup-preview" aria-live="polite">Todavía no seleccionaste ningún archivo.</div>
        <button type="button" class="primary-button" id="backup-restore" disabled>Restaurar datos</button>
        <p class="fixed-hint">La restauración reemplaza los datos guardados en este dispositivo por los del archivo seleccionado. No se puede deshacer desde Nubaria.</p>
      </article>
    </section>`;

  const exportButton = container.querySelector("#backup-export");
  const fileInput = container.querySelector("#backup-file");
  const preview = container.querySelector("#backup-preview");
  const restoreButton = container.querySelector("#backup-restore");

  exportButton.addEventListener("click", async () => {
    exportButton.disabled = true;
    exportButton.textContent = "Preparando…";
    try {
      const backup = await createBackup();
      downloadBackup(backup);
      await showNubariaMessage(`Copia creada correctamente. Incluye ${countRecords(backup.data)} registros.`, "Copia descargada");
    } catch (error) {
      console.error(error);
      await showNubariaMessage("No se pudo crear la copia. Revisá el almacenamiento e intentá nuevamente.");
    } finally {
      exportButton.disabled = false;
      exportButton.textContent = "Descargar copia";
    }
  });

  fileInput.addEventListener("change", async () => {
    selectedBackup = null;
    restoreButton.disabled = true;
    preview.textContent = "Leyendo archivo…";
    const file = fileInput.files?.[0];
    if (!file) {
      preview.textContent = "Todavía no seleccionaste ningún archivo.";
      return;
    }
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("El archivo supera el límite de 10 MB.");
      const parsed = validateBackup(JSON.parse(await file.text()));
      selectedBackup = parsed;
      const lines = STORE_NAMES.map(name => `${name}: ${parsed.data[name].length}`);
      preview.innerHTML = `<strong>Archivo válido · ${countRecords(parsed.data)} registros</strong><small>${lines.join(" · ")}</small><small>Creada: ${new Date(parsed.createdAt).toLocaleString("es-AR")}</small>`;
      restoreButton.disabled = false;
    } catch (error) {
      preview.textContent = error.message || "No se pudo leer el archivo.";
    }
  });

  restoreButton.addEventListener("click", async () => {
    if (!selectedBackup) return;
    const total = countRecords(selectedBackup.data);
    const accepted = await showNubariaConfirm(
      `Se van a reemplazar los datos actuales por ${total} registros del archivo. Primero descargaremos una copia de seguridad de lo que tenés ahora. ¿Querés continuar?`,
      "Confirmar restauración"
    );
    if (!accepted) return;

    restoreButton.disabled = true;
    restoreButton.textContent = "Restaurando…";
    try {
      const safetyCopy = await createBackup();
      downloadBackup(safetyCopy, "antes-de-restaurar");
      await restoreData(selectedBackup.data);
      if (selectedBackup.theme === "light" || selectedBackup.theme === "dark") {
        localStorage.setItem("nubaria-theme", selectedBackup.theme);
      }
      await showNubariaMessage(`Restauración completada. Se recuperaron ${total} registros. Recargá Nubaria para actualizar todas las secciones.`, "Datos restaurados");
      selectedBackup = null;
      fileInput.value = "";
      preview.textContent = "Restauración completada. Podés recargar Nubaria.";
    } catch (error) {
      console.error(error);
      await showNubariaMessage("No se pudo completar la restauración. Los datos no se dieron por restaurados; conservá la copia de seguridad descargada.");
    } finally {
      restoreButton.disabled = !selectedBackup;
      restoreButton.textContent = "Restaurar datos";
    }
  });
}
