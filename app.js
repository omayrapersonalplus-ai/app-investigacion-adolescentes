
"use strict";

// Configuración de la aplicación
const STORAGE_KEY = "investigacion_adolescentes_v1";
const MAX_PARTICIPANTS = 100;

// Funciones principales
const $ = (selector) => document.querySelector(selector);

let database = loadDatabase();
let currentId = null;
let compressedFoodPhoto = "";
let foodAIAnalysis = null;
let foodAIRequestId = 0;


function loadDatabase() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));

    if (
      saved &&
      typeof saved === "object" &&
      Array.isArray(saved.participants)
    ) {
      saved.participants.forEach(ensureArrays);
      return saved;
    }
  } catch (error) {
    console.warn("No se pudo leer la base de datos.", error);
  }

  return { participants: [] };
}

function persist(message = "Cambios guardados en este navegador.") {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(database));

    const status = $("#status");
    if (status) status.textContent = message;

    return true;
  } catch (error) {
    const status = $("#status");

    if (status) {
      status.textContent =
        "No se pudieron guardar los datos. Exporta una copia de seguridad.";
    }

    console.error(error);

    alert(
      "No se han podido guardar los cambios. El almacenamiento puede estar lleno, " +
      "especialmente si hay fotografías. Exporta una copia de seguridad."
    );

    return false;
  }
}

function uid() {
  return "p_" + Date.now().toString(36) +
    "_" + Math.random().toString(36).slice(2, 8);
}

function today() {
  const now = new Date();
  const local = new Date(
    now.getTime() - now.getTimezoneOffset() * 60000
  );

  return local.toISOString().slice(0, 10);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function numberOrNull(value) {
  if (value === "" || value === null || value === undefined) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
}

function average(values) {
  const valid = values.filter(value =>
    typeof value === "number" && Number.isFinite(value)
  );

  if (!valid.length) return null;

  return valid.reduce((sum, value) => sum + value, 0) /
    valid.length;
}

function formatNumber(value, digits = 2) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(Number(value))
  ) {
    return "—";
  }

  return Number(value).toLocaleString("es-ES", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

function safeFilename(value) {
  return String(value || "datos")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_");
}

function getCurrent() {
  return database.participants.find(
    participant => participant.id === currentId
  ) || null;
}

function ensureArrays(participant) {
  if (!participant || typeof participant !== "object") return;

  if (!Array.isArray(participant.paqRecords)) {
    participant.paqRecords = [];
  }

  if (!Array.isArray(participant.kidmedRecords)) {
    participant.kidmedRecords = [];
  }

  if (!Array.isArray(participant.daily)) {
    participant.daily = [];
  }

  if (!Array.isArray(participant.food)) {
    participant.food = [];
  }
}

/* =========================================================
   UTILIDADES DE FORMULARIOS
   ========================================================= */

function fillForm(form, data) {
  if (!form) return;

  [...form.elements].forEach(element => {
    if (!element.name || !(element.name in data)) return;

    if (element.type === "checkbox") {
      element.checked = Boolean(data[element.name]);
    } else if (element.type !== "file") {
      element.value = data[element.name] ?? "";
    }
  });
}

function formObject(form) {
  const result = {};

  [...form.elements].forEach(element => {
    if (!element.name || element.type === "file") return;

    result[element.name] = element.type === "checkbox"
      ? element.checked
      : element.value;
  });

  return result;
}

function requireParticipant() {
  const participant = getCurrent();

  if (!participant) {
    alert("Primero crea o selecciona un participante.");
    return null;
  }

  ensureArrays(participant);

  return participant;
}


function validDate(value) {
  if (value === null || value === undefined) {
    return false;
  }

  const text = String(value).trim();

  let year;
  let month;
  let day;

  // Formato de fecha: AAAA-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    [year, month, day] = text.split("-").map(Number);
  }
  // Formato de fecha: DD/MM/AAAA
  else if (/^\d{2}\/\d{2}\/\d{4}$/.test(text)) {
    [day, month, year] = text.split("/").map(Number);
  }
  else {
    return false;
  }

  const date = new Date(year, month - 1, day);

  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}


/* =========================================================
   PARTICIPANTES
   ========================================================= */

function refreshParticipantSelect() {
  const select = $("#participantSelect");
  const search = $("#participantSearch");

  if (!select) return;

  const term = (search?.value || "")
    .trim()
    .toLocaleLowerCase("es");

  select.innerHTML =
    '<option value="">Selecciona un participante</option>';

  database.participants
    .filter(participant => {
      const code = participant.basal?.code || "";

      return !term ||
        code.toLocaleLowerCase("es").includes(term);
    })
    .forEach(participant => {
      const option = document.createElement("option");

      option.value = participant.id;
      option.textContent =
        participant.basal?.code || "Participante sin código";

      select.appendChild(option);
    });

  select.value = currentId || "";

  updateParticipantCounter();
}

function updateParticipantCounter() {
  const counter = $("#participantCounter");

  if (!counter) return;

  const total = database.participants.length;

  counter.textContent =
    `Participantes registrados: ${total}/${MAX_PARTICIPANTS}`;

  counter.style.fontWeight = "700";
  counter.style.color =
    total >= MAX_PARTICIPANTS ? "#b42318" : "#18794e";
}

function installResearchTools() {
  const select = $("#participantSelect");

  if (!select || $("#researchTools")) return;

  const panel = document.createElement("div");

  panel.id = "researchTools";

  panel.style.cssText =
    "display:grid;gap:8px;margin:12px 0;padding:12px;" +
    "border:1px solid #dce4ef;border-radius:10px;";

  panel.innerHTML = `
    <label for="participantSearch">
      <strong>Buscar participante por código</strong>
    </label>

    <input
      id="participantSearch"
      type="search"
      placeholder="Escribe el código..."
      autocomplete="off"
    >

    <p id="participantCounter" aria-live="polite" style="margin:0"></p>

    <small>La aplicación admite hasta ${MAX_PARTICIPANTS} participantes.</small>

    <div style="display:flex;flex-wrap:wrap;gap:8px">
      <button type="button" id="exportAllCsvBtn">
        Exportar toda la muestra (CSV)
      </button>

      <button type="button" id="backupAllBtn">
        Copia de seguridad completa (JSON)
      </button>

      <button type="button" id="importBackupBtn">
        Restaurar copia JSON
      </button>

      <input
        id="backupFileInput"
        type="file"
        accept=".json,application/json"
        hidden
      >
    </div>
  `;

  select.insertAdjacentElement("afterend", panel);

  $("#participantSearch").addEventListener(
    "input",
    refreshParticipantSelect
  );

  $("#exportAllCsvBtn").addEventListener(
    "click",
    exportAllCsv
  );

  $("#backupAllBtn").addEventListener("click", () => {
    downloadFile(
      "copia_completa_tesis.json",
      JSON.stringify(database, null, 2),
      "application/json;charset=utf-8"
    );
  });

  $("#importBackupBtn").addEventListener("click", () => {
    $("#backupFileInput").click();
  });

  $("#backupFileInput").addEventListener(
    "change",
    importBackup
  );
}

/* =========================================================
   IMPORTACIÓN SEGURA DE COPIAS JSON
   ========================================================= */

async function importBackup(event) {
  const file = event.target.files?.[0];

  if (!file) return;

  try {
    if (file.size > 50 * 1024 * 1024) {
      throw new Error("El archivo supera el límite de 50 MB.");
    }

    const imported = JSON.parse(await file.text());

    if (
      !imported ||
      typeof imported !== "object" ||
      !Array.isArray(imported.participants)
    ) {
      throw new Error("El archivo JSON no tiene un formato válido.");
    }

    if (imported.participants.length > MAX_PARTICIPANTS) {
      throw new Error(
        `La copia contiene más de ${MAX_PARTICIPANTS} participantes.`
      );
    }

    const ids = new Set();
    const codes = new Set();

    for (const participant of imported.participants) {
      if (
        !participant ||
        typeof participant !== "object" ||
        typeof participant.id !== "string"
      ) {
        throw new Error("Hay un participante con estructura incorrecta.");
      }

      if (ids.has(participant.id)) {
        throw new Error("Hay identificadores de participante duplicados.");
      }

      ids.add(participant.id);

      if (
        participant.basal &&
        typeof participant.basal !== "object"
      ) {
        throw new Error("Hay datos basales con formato incorrecto.");
      }

      const code = String(
        participant.basal?.code || ""
      ).trim().toLocaleLowerCase("es");

      if (code && codes.has(code)) {
        throw new Error("Hay códigos de participante duplicados.");
      }

      if (code) codes.add(code);

      ensureArrays(participant);

      for (const collection of [
        "paqRecords",
        "kidmedRecords",
        "daily",
        "food"
      ]) {
        if (!Array.isArray(participant[collection])) {
          throw new Error("Hay registros con estructura incorrecta.");
        }
      }
    }

    if (!confirm(
      `Se reemplazará la base actual por ` +
      `${imported.participants.length} participantes. ¿Continuar?`
    )) {
      return;
    }

    const previous = database;

    const newDatabase = {
      ...imported,
      participants: imported.participants
    };

    database = newDatabase;

    if (!persist("Copia de seguridad restaurada.")) {
      database = previous;
      return;
    }

    currentId = null;

    refreshParticipantSelect();

    selectParticipant(
      database.participants[0]?.id || null
    );

    renderDashboard();

  } catch (error) {
    alert(error.message || "No se pudo restaurar la copia.");
  } finally {
    event.target.value = "";
  }
}

/* =========================================================
   SELECCIÓN DE PARTICIPANTES
   ========================================================= */

function selectParticipant(id) {
  currentId = id || null;

  const participant = getCurrent();

  if (!participant) {
    $("#basalForm")?.reset();
    $("#paqForm")?.reset();
    $("#kidmedForm")?.reset();
    $("#dailyForm")?.reset();
    $("#foodForm")?.reset();

    clearPhotoPreview();

    if ($("#dailyList")) $("#dailyList").innerHTML = "";
    if ($("#foodList")) $("#foodList").innerHTML = "";

    if ($("#reportContent")) {
      $("#reportContent").innerHTML =
        "<p>Selecciona o crea un participante para ver sus datos.</p>";
    }

    if ($("#paqHistory")) $("#paqHistory").innerHTML = "";
    if ($("#kidmedHistory")) $("#kidmedHistory").innerHTML = "";

    if ($("#status")) {
      $("#status").textContent =
        "Crea un participante para empezar.";
    }

  } else {
    ensureArrays(participant);

    fillForm($("#basalForm"), participant.basal || {});

    renderPaqRecords(participant);
    renderKidmedRecords(participant);
    renderDaily(participant);
    renderFood(participant);
    renderReport(participant);

    if ($("#status")) {
      $("#status").textContent =
        "Participante activo: " +
        (participant.basal?.code || "sin código");
    }
  }

  refreshParticipantSelect();

  updateBmi();
  updatePaqScore();
  updateKidmedScore();

  renderDashboard();
}

$("#participantSelect")?.addEventListener("change", event => {
  selectParticipant(event.target.value);
});

/* CREAR PARTICIPANTE */

$("#newParticipantBtn")?.addEventListener("click", () => {
  if (database.participants.length >= MAX_PARTICIPANTS) {
    alert(
      `Has alcanzado el límite de ${MAX_PARTICIPANTS} participantes.`
    );
    return;
  }

  const participant = {
    id: uid(),
    createdAt: new Date().toISOString(),
    basal: {
      assessmentDate: today()
    },
    kidmedRecords: [],
    paqRecords: [],
    daily: [],
    food: []
  };

  database.participants.push(participant);
  currentId = participant.id;

  if (!persist("Nuevo participante creado.")) {
    database.participants.pop();
    currentId = null;
    refreshParticipantSelect();
    return;
  }

  selectParticipant(participant.id);

  if ($("#basalForm")?.elements.code) {
    $("#basalForm").elements.code.focus();
  }
});

/* ELIMINAR PARTICIPANTE */

$("#deleteParticipantBtn")?.addEventListener("click", () => {
  const participant = getCurrent();

  if (!participant) {
    alert("Selecciona primero un participante.");
    return;
  }

  const code = participant.basal?.code || "sin código";

  if (!confirm(
    `¿Eliminar a ${code} y todos sus registros, incluidas sus fotos? ` +
    "Esta acción no se puede deshacer."
  )) return;

  const previous = database.participants;

  database.participants = previous.filter(
    item => item.id !== participant.id
  );

  if (!persist("Participante eliminado.")) {
    database.participants = previous;
    return;
  }

  currentId = null;

  selectParticipant(null);
  renderDashboard();
});

/* =========================================================
   NAVEGACIÓN
   ========================================================= */

document.querySelectorAll(".tab").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(tab => {
      tab.classList.toggle("active", tab === button);
    });

    document.querySelectorAll(".tab-panel").forEach(panel => {
      panel.classList.toggle(
        "hidden",
        panel.id !== "tab-" + button.dataset.tab
      );
    });
  });
});

$("#dashboardGroupFilter")?.addEventListener(
  "change",
  renderDashboard
);

/* =========================================================
   DASHBOARD
   ========================================================= */

function latestRecord(records, scoreField = "score") {
  return (records || [])
    .filter(record =>
      record &&
      record[scoreField] !== null &&
      record[scoreField] !== undefined &&
      record[scoreField] !== "" &&
      Number.isFinite(Number(record[scoreField]))
    )
    .slice()
    .sort((a, b) =>
      String(b.date || "").localeCompare(String(a.date || ""))
    )[0] || null;
}

function isBasalComplete(basal = {}) {
  return Boolean(
    String(basal.code || "").trim() &&
    basal.assessmentDate &&
    numberOrNull(basal.age) !== null &&
    numberOrNull(basal.weight) !== null &&
    numberOrNull(basal.height) !== null
  );
}

function dashboardMetric(label, value, detail = "") {
  return `
    <div class="metric dashboard-metric">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
      ${detail ? `<small>${escapeHtml(detail)}</small>` : ""}
    </div>
  `;
}

function renderDashboard() {
  const metrics = $("#dashboardMetrics");

  if (!metrics) return;

  const filter = $("#dashboardGroupFilter");
  const selectedGroup = filter?.value || "";

  const allGroups = [...new Set(
    database.participants
      .map(p => String(p.basal?.group || "").trim())
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "es"));

  if (filter) {
    filter.innerHTML =
      '<option value="">Todos los grupos</option>' +
      allGroups.map(group =>
        `<option value="${escapeHtml(group)}">${escapeHtml(group)}</option>`
      ).join("");

    filter.value = allGroups.includes(selectedGroup)
      ? selectedGroup
      : "";
  }

  const participants = database.participants.filter(p =>
    !filter?.value ||
    String(p.basal?.group || "").trim() === filter.value
  );

  const total = participants.length;

  const basalComplete = participants.filter(
    p => isBasalComplete(p.basal)
  ).length;

  const latestPaq = participants
    .map(p => latestRecord(p.paqRecords))
    .filter(Boolean);

  const latestKidmed = participants
    .map(p => latestRecord(p.kidmedRecords))
    .filter(Boolean);

  const meanPaq = average(
    latestPaq.map(r => Number(r.score))
  );

  const meanKidmed = average(
    latestKidmed.map(r => Number(r.score))
  );

  const activityMinutes = participants.reduce(
    (sum, p) =>
      sum + p.daily.reduce(
        (s, r) => s + (numberOrNull(r.minutes) || 0),
        0
      ),
    0
  );

  const dailyCount = participants.reduce(
    (sum, p) => sum + p.daily.length,
    0
  );

  const foodCount = participants.reduce(
    (sum, p) => sum + p.food.length,
    0
  );

  const photoCount = participants.reduce(
    (sum, p) =>
      sum + p.food.filter(r => Boolean(r.photo)).length,
    0
  );

  metrics.innerHTML = [
    dashboardMetric(
      "Participantes",
      `${total}/${MAX_PARTICIPANTS}`,
      "Capacidad máxima"
    ),
    dashboardMetric(
      "Ficha basal completa",
      `${basalComplete}/${total}`,
      total
        ? `${formatNumber(100 * basalComplete / total, 1)} %`
        : "Sin participantes"
    ),
    dashboardMetric(
      "Con PAQ-A",
      `${latestPaq.length}/${total}`
    ),
    dashboardMetric(
      "Media PAQ-A",
      formatNumber(meanPaq),
      "Último registro puntuable"
    ),
    dashboardMetric(
      "Con KIDMED",
      `${latestKidmed.length}/${total}`
    ),
    dashboardMetric(
      "Media KIDMED",
      formatNumber(meanKidmed),
      "Último registro puntuable"
    )
  ].join("");

  const categoryCounts = {
    "Alta adherencia": 0,
    "Adherencia media": 0,
    "Baja adherencia": 0
  };

  latestKidmed.forEach(record => {
    if (
      Object.prototype.hasOwnProperty.call(
        categoryCounts,
        record.category
      )
    ) {
      categoryCounts[record.category]++;
    }
  });

  const categoryColors = {
    "Alta adherencia": "var(--success)",
    "Adherencia media": "var(--warning)",
    "Baja adherencia": "var(--danger)"
  };

  const categoryTotal = latestKidmed.length;

  if ($("#kidmedDistribution")) {
    $("#kidmedDistribution").innerHTML = categoryTotal
      ? Object.entries(categoryCounts).map(([label, count]) => `
          <div class="distribution-row">
            <div class="distribution-label">
              <span>${escapeHtml(label)}</span>
              <strong>
                ${count} (${formatNumber(100 * count / categoryTotal, 1)}%)
              </strong>
            </div>
            <div class="bar-track">
              <span style="
                width:${100 * count / categoryTotal}%;
                background:${categoryColors[label]}
              "></span>
            </div>
          </div>
        `).join("")
      : '<p class="muted">Todavía no hay cuestionarios KIDMED completos.</p>';
  }

  const groupMap = new Map();

  participants.forEach(p => {
    const group =
      String(p.basal?.group || "Sin grupo").trim() || "Sin grupo";

    const record = latestRecord(p.paqRecords);

    if (!groupMap.has(group)) {
      groupMap.set(group, []);
    }

    if (record) {
      groupMap.get(group).push(Number(record.score));
    }
  });

  const groupAverages = [...groupMap.entries()]
    .map(([group, values]) => ({
      group,
      mean: average(values),
      n: values.length
    }))
    .filter(item => item.mean !== null)
    .sort((a, b) => a.group.localeCompare(b.group, "es"));

  if ($("#paqByGroup")) {
    $("#paqByGroup").innerHTML = groupAverages.length
      ? groupAverages.map(item => `
          <div class="horizontal-bar-row">
            <div class="horizontal-bar-label">
              <span>${escapeHtml(item.group)}</span>
              <strong>
                ${formatNumber(item.mean)} / 5 · n=${item.n}
              </strong>
            </div>
            <div class="bar-track">
              <span style="
                width:${Math.max(0, Math.min(100, item.mean / 5 * 100))}%
              "></span>
            </div>
          </div>
        `).join("")
      : '<p class="muted">No hay puntuaciones PAQ-A para agrupar.</p>';
  }

  if ($("#activitySummary")) {
    $("#activitySummary").innerHTML = [
      dashboardMetric("Minutos registrados", activityMinutes),
      dashboardMetric("Registros de actividad", dailyCount),
      dashboardMetric("Registros alimentarios", foodCount),
      dashboardMetric("Fotografías", photoCount)
    ].join("");
  }

  if ($("#dashboardCount")) {
    $("#dashboardCount").textContent =
      `${total} participante(s)`;
  }

  if ($("#dashboardParticipants")) {
    const rows = participants
      .slice()
      .sort((a, b) =>
        String(a.basal?.code || "").localeCompare(
          String(b.basal?.code || ""),
          "es"
        )
      )
      .map(p => {
        const basal = p.basal || {};

        const paq = latestRecord(p.paqRecords);
        const kidmed = latestRecord(p.kidmedRecords);

        const missing = [];

        if (!String(basal.code || "").trim()) {
          missing.push("código");
        }

        if (!basal.assessmentDate) {
          missing.push("fecha basal");
        }

        if (numberOrNull(basal.age) === null) {
          missing.push("edad");
        }

        if (numberOrNull(basal.weight) === null) {
          missing.push("peso");
        }

        if (numberOrNull(basal.height) === null) {
          missing.push("talla");
        }

        return `
          <tr>
            <td>${escapeHtml(basal.code || "Sin código")}</td>
            <td>${escapeHtml(basal.group || "—")}</td>
            <td>
              ${isBasalComplete(basal)
                ? '<span class="status-ok">Completa</span>'
                : '<span class="status-pending">Incompleta</span>'}
            </td>
            <td>${paq ? formatNumber(Number(paq.score)) : "—"}</td>
            <td>
              ${kidmed
                ? `${escapeHtml(kidmed.score)} · ${escapeHtml(kidmed.category || "—")}`
                : "—"}
            </td>
            <td>
              ${missing.length ? escapeHtml(missing.join(", ")) : "—"}
            </td>
          </tr>
        `;
      });

    $("#dashboardParticipants").innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Código</th>
            <th>Grupo</th>
            <th>Ficha basal</th>
            <th>Último PAQ-A</th>
            <th>Último KIDMED</th>
            <th>Datos pendientes</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length
            ? rows.join("")
            : '<tr><td colspan="6">No hay participantes.</td></tr>'}
        </tbody>
      </table>
    `;
  }
}

/* =========================================================
   DATOS BASALES E IMC
   ========================================================= */

function bmi(weight, heightCm) {
  const w = numberOrNull(weight);
  const h = numberOrNull(heightCm);

  if (w === null || h === null || w <= 0 || h <= 0) {
    return null;
  }

  return w / Math.pow(h / 100, 2);
}

function updateBmi() {
  const form = $("#basalForm");
  const output = $("#bmiResult");

  if (!form || !output) return;

  const result = bmi(
    form.elements.weight?.value,
    form.elements.height?.value
  );

  output.textContent =
    "IMC: " + formatNumber(result) + " kg/m²";
}


$("#basalForm")?.addEventListener("submit", event => {
  event.preventDefault();

  const form = event.currentTarget;
  const data = formObject(form);

  const code = String(data.code || "").trim();

  if (!code) {
    alert("Introduce un código para el participante.");
    return;
  }

  if (!validDate(data.assessmentDate)) {
    alert("Introduce una fecha de evaluación válida.");
    return;
  }

  const age = numberOrNull(data.age);
  const weight = numberOrNull(data.weight);
  const height = numberOrNull(data.height);

  if (
    age === null || age < 10 || age > 19 ||
    weight === null || weight <= 0 || weight > 300 ||
    height === null || height < 50 || height > 250
  ) {
    alert("Comprueba la edad, el peso y la talla introducidos.");
    return;
  }

  const duplicate = database.participants.find(other =>
    other.id !== currentId &&
    String(other.basal?.code || "").trim().toLowerCase() ===
      code.toLowerCase()
  );

  if (duplicate) {
    alert("Ese código ya está asignado a otro participante.");
    return;
  }

  let participant = getCurrent();
  let isNew = false;

  if (!participant) {
    if (database.participants.length >= MAX_PARTICIPANTS) {
      alert("Has alcanzado el límite de participantes.");
      return;
    }

    participant = {
      id: uid(),
      createdAt: new Date().toISOString(),
      kidmedRecords: [],
      paqRecords: [],
      daily: [],
      food: []
    };

    database.participants.push(participant);
    currentId = participant.id;
    isNew = true;
  }

  const oldBasal = participant.basal;

  participant.basal = {
    ...data,
    code,
    age,
    weight,
    height
  };

  ensureArrays(participant);

  if (!persist("Participante y datos basales guardados correctamente.")) {
    participant.basal = oldBasal;

    if (isNew) {
      database.participants =
        database.participants.filter(p => p.id !== participant.id);
      currentId = null;
    }

    return;
  }

  refreshParticipantSelect();
  selectParticipant(participant.id);

  alert("¡Participante guardado correctamente!");
});


/* =========================================================
   KIDMED
   ========================================================= */

const KIDMED_ITEMS = [
  { id: 1, text: "Toma una fruta o un zumo de fruta todos los días", sign: "positivo" },
  { id: 2, text: "Toma una segunda fruta todos los días", sign: "positivo" },
  { id: 3, text: "Toma verduras frescas o cocinadas a diario (una vez al día)", sign: "positivo" },
  { id: 4, text: "Toma verduras más de una vez al día", sign: "positivo" },
  { id: 5, text: "Consume pescado con regularidad (al menos 2–3 veces por semana)", sign: "positivo" },
  { id: 6, text: "Acude más de una vez a la semana a un fast food (hamburguesería)", sign: "negativo" },
  { id: 7, text: "Le gustan las legumbres y las toma más de una vez por semana", sign: "positivo" },
  { id: 8, text: "Toma pasta o arroz casi a diario (5 o más veces por semana)", sign: "positivo" },
  { id: 9, text: "Desayuna cereales o derivados", sign: "positivo" },
  { id: 10, text: "Toma frutos secos con regularidad (al menos 2–3 veces por semana)", sign: "positivo" },
  { id: 11, text: "Se usa aceite de oliva en casa", sign: "positivo" },
  { id: 12, text: "No desayuna", sign: "negativo" },
  { id: 13, text: "Toma un lácteo en el desayuno (leche, yogur, etc.)", sign: "positivo" },
  { id: 14, text: "Toma dulces y golosinas varias veces al día", sign: "negativo" },
  { id: 15, text: "Toma un yogur o queso a diario", sign: "positivo" },
  { id: 16, text: "Desayuna bollería industrial", sign: "negativo" }
];

function buildKidmedQuestions() {
  const container = $("#kidmedQuestions");

  if (!container) return;

  container.innerHTML = KIDMED_ITEMS.map(item => `
    <div class="question">
      <label for="kid_${item.id}">
        ${item.id}. ${escapeHtml(item.text)}
      </label>

      <select id="kid_${item.id}" name="item_${item.id}">
        <option value="">Sin respuesta</option>
        <option value="1">Sí</option>
        <option value="0">No</option>
      </select>
    </div>
  `).join("");
}

function kidmedScore(data) {
  let total = 0;
  let answered = 0;

  KIDMED_ITEMS.forEach(item => {
    const answer = data["item_" + item.id];

    if (answer !== "1" && answer !== "0") return;

    answered++;

    if (answer === "1") {
      total += item.sign === "positivo" ? 1 : -1;
    }
  });

  const complete = answered === KIDMED_ITEMS.length;

  return {
    score: complete ? total : null,
    answered,
    category: complete ? kidmedCategory(total) : null
  };
}

function kidmedCategory(score) {
  if (score >= 8) return "Alta adherencia";
  if (score >= 4) return "Adherencia media";

  return "Baja adherencia";
}

function updateKidmedScore() {
  const form = $("#kidmedForm");
  const output = $("#kidmedResult");

  if (!form || !output) return;

  const result = kidmedScore(formObject(form));

  output.textContent = result.score === null
    ? `Respuestas registradas: ${result.answered}/${KIDMED_ITEMS.length}.`
    : `Puntuación: ${result.score} (${result.category})`;
}

$("#kidmedForm")?.addEventListener(
  "change",
  updateKidmedScore
);

$("#kidmedForm")?.addEventListener("submit", event => {
  event.preventDefault();

  const participant = requireParticipant();

  if (!participant) return;

  const form = event.currentTarget;
  const answers = {};

  KIDMED_ITEMS.forEach(item => {
    answers["item_" + item.id] =
      form.elements["item_" + item.id].value;
  });

  const result = kidmedScore(answers);

  if (result.answered !== KIDMED_ITEMS.length) {
    alert(
      `Completa las ${KIDMED_ITEMS.length} respuestas antes de guardar.`
    );
    return;
  }

  const record = {
    id: uid(),
    date: today(),
    answers,
    notes: formObject(form).notes || "",
    score: result.score,
    category: result.category,
    savedAt: new Date().toISOString()
  };

  participant.kidmedRecords.push(record);

  if (!persist("Registro KIDMED guardado.")) {
    participant.kidmedRecords.pop();
    return;
  }

  form.reset();

  updateKidmedScore();
  renderKidmedRecords(participant);
  renderReport(participant);
  renderDashboard();
});

/* =========================================================
   PAQ-A
   ========================================================= */

function buildPaqQuestions() {
  const container = $("#paqQuestions");

  if (!container) return;

  const labels = [
    "Actividad física en el tiempo libre",
    "Actividad física durante educación física",
    "Actividad física durante el recreo",
    "Actividad física después de clase",
    "Actividad física durante las tardes",
    "Actividad física durante el fin de semana",
    "Descripción general de la actividad física semanal",
    "Actividad física en cada día de la semana"
  ];

  container.innerHTML = labels.map((label, index) => `
    <div class="question">
      <label for="paq_${index + 1}">
        ${index + 1}. ${escapeHtml(label)}
      </label>

      <small>Introduce la puntuación correspondiente (1–5).</small>

      <select id="paq_${index + 1}" name="q${index + 1}">
        <option value="">Sin registrar</option>
        <option value="1">1</option>
        <option value="2">2</option>
        <option value="3">3</option>
        <option value="4">4</option>
        <option value="5">5</option>
      </select>
    </div>
  `).join("");
}

function paqScore(data) {
  const values = [];

  for (let i = 1; i <= 8; i++) {
    const value = numberOrNull(data["q" + i]);

    if (value !== null && value >= 1 && value <= 5) {
      values.push(value);
    }
  }

  return {
    score: values.length === 8 ? average(values) : null,
    answered: values.length
  };
}

function updatePaqScore() {
  const form = $("#paqForm");
  const output = $("#paqResult");

  if (!form || !output) return;

  const result = paqScore(formObject(form));

  output.textContent = result.score === null
    ? `Puntuación media PAQ-A: — (${result.answered}/8 ítems puntuados)`
    : `Puntuación media PAQ-A: ${formatNumber(result.score)} / 5`;
}

$("#paqForm")?.addEventListener("change", updatePaqScore);

$("#paqForm")?.addEventListener("submit", event => {
  event.preventDefault();

  const participant = requireParticipant();

  if (!participant) return;

  const data = formObject(event.currentTarget);

  if (!validDate(data.date)) {
    alert("Introduce una fecha válida para el cuestionario PAQ-A.");
    return;
  }

  const result = paqScore(data);

  if (result.answered !== 8) {
    alert(
      "Registra las puntuaciones de los ítems 1–8 para calcular la media."
    );
    return;
  }

  const record = {
    id: uid(),
    date: data.date,
    answers: data,
    score: result.score,
    q9: data.q9 || "",
    q9Details: data.q9Details || "",
    savedAt: new Date().toISOString()
  };

  participant.paqRecords.push(record);

  if (!persist("Registro PAQ-A guardado.")) {
    participant.paqRecords.pop();
    return;
  }

  renderPaqRecords(participant);
  renderReport(participant);
  renderDashboard();
});

/* =========================================================
   ACTIVIDAD DIARIA
   ========================================================= */

$("#dailyForm")?.addEventListener("submit", event => {
  event.preventDefault();

  const participant = requireParticipant();

  if (!participant) return;

  const data = formObject(event.currentTarget);
  const minutes = numberOrNull(data.minutes);

  if (!validDate(data.date)) {
    alert("Introduce una fecha válida.");
    return;
  }

  if (
    minutes === null ||
    minutes < 0 ||
    minutes > 1440
  ) {
    alert("Introduce una duración válida en minutos.");
    return;
  }

  const record = {
    id: uid(),
    ...data,
    minutes,
    savedAt: new Date().toISOString()
  };

  participant.daily.push(record);

  if (!persist("Registro diario añadido.")) {
    participant.daily.pop();
    return;
  }

  event.currentTarget.reset();
  event.currentTarget.elements.date.value = today();

  renderDaily(participant);
  renderReport(participant);
  renderDashboard();
});

/* =========================================================
   FOTOGRAFÍAS
   ========================================================= */

function clearPhotoPreview() {
  compressedFoodPhoto = "";
  foodAIAnalysis = null;
  foodAIRequestId++;

  const fileInput = $("#foodPhoto");
  const preview = $("#photoPreview");
  const image = $("#photoPreviewImg");
  const results = $("#foodAIResults");
  const button = $("#analyzeFoodAI");

  if (fileInput) fileInput.value = "";
  if (image) image.removeAttribute("src");
  if (preview) preview.classList.add("hidden");

  if (results) {
    results.innerHTML = "";
    results.classList.add("hidden");
  }

  if (button) {
    button.disabled = false;
    button.textContent = "Analizar calorías con IA";
  }
}

function compressFoodPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Selecciona un archivo de imagen válido."));
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      reject(new Error(
        "La foto supera los 15 MB. Elige una imagen más pequeña."
      ));
      return;
    }

    const reader = new FileReader();

    reader.onerror = () => {
      reject(new Error("No se pudo leer la fotografía."));
    };

    reader.onload = () => {
      const img = new Image();

      img.onerror = () => {
        reject(new Error("No se pudo abrir la imagen seleccionada."));
      };

      img.onload = () => {
        const maxDimension = 900;

        const scale = Math.min(
          1,
          maxDimension / Math.max(img.width, img.height)
        );

        const canvas = document.createElement("canvas");

        canvas.width = Math.max(
          1,
          Math.round(img.width * scale)
        );

        canvas.height = Math.max(
          1,
          Math.round(img.height * scale)
        );

        const context = canvas.getContext("2d");

        if (!context) {
          reject(new Error("No se pudo procesar la fotografía."));
          return;
        }

        context.drawImage(
          img,
          0,
          0,
          canvas.width,
          canvas.height
        );

        try {
          resolve(canvas.toDataURL("image/jpeg", 0.68));
        } catch {
          reject(new Error("No se pudo convertir la fotografía."));
        }
      };

      img.src = reader.result;
    };

    reader.readAsDataURL(file);
  });
}

$("#foodPhoto")?.addEventListener("change", async event => {
  const input = event.target;
  const file = input.files?.[0];

  foodAIAnalysis = null;
  foodAIRequestId++;

  compressedFoodPhoto = "";

  $("#photoPreview")?.classList.add("hidden");
  $("#photoPreviewImg")?.removeAttribute("src");

  const results = $("#foodAIResults");

  if (results) {
    results.innerHTML = "";
    results.classList.add("hidden");
  }

  if (!file) return;

  input.disabled = true;

  try {
    const photo = await compressFoodPhoto(file);

    if (input.files?.[0] !== file) return;

    compressedFoodPhoto = photo;

    $("#photoPreviewImg").src = photo;
    $("#photoPreview").classList.remove("hidden");

  } catch (error) {
    alert(error.message || "No se pudo procesar la fotografía.");

    input.value = "";
    compressedFoodPhoto = "";

  } finally {
    input.disabled = false;
  }
});

$("#removePhotoBtn")?.addEventListener(
  "click",
  clearPhotoPreview
);

/* =========================================================
   INTERFAZ DE ANÁLISIS IA
   ========================================================= */

function installFoodAI() {
  const preview = $("#photoPreview");

  if (!preview || $("#analyzeFoodAI")) return;

  const button = document.createElement("button");

  button.type = "button";
  button.id = "analyzeFoodAI";
  button.textContent = "Analizar calorías con IA";

  button.style.cssText =
    "margin-top:10px;padding:12px;width:100%;" +
    "border-radius:8px;cursor:pointer;font-weight:bold;";

  const results = document.createElement("div");

  results.id = "foodAIResults";

  results.style.cssText =
    "margin-top:12px;padding:12px;border-radius:10px;" +
    "border:1px solid #dce4ef;";

  results.classList.add("hidden");

  preview.insertAdjacentElement("afterend", button);
  button.insertAdjacentElement("afterend", results);

  button.addEventListener("click", analyzeFoodWithAI);
}

async function analyzeFoodWithAI() {
  const button = $("#analyzeFoodAI");
  const results = $("#foodAIResults");

  if (!compressedFoodPhoto) {
    alert("Primero selecciona una fotografía de comida.");
    return;
  }

  const photoToAnalyze = compressedFoodPhoto;
  const requestId = ++foodAIRequestId;

  button.disabled = true;
  button.textContent = "Analizando fotografía...";

  results.classList.remove("hidden");
  results.textContent = "La IA está analizando la fotografía...";

  try {
    const response = await fetch("/api/analyze-food", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        photo: photoToAnalyze
      })
    });

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error(
        "El servidor no devolvió una respuesta JSON válida."
      );
    }

    if (!response.ok) {
      throw new Error(
        data?.error || `Error del servidor (${response.status}).`
      );
    }

    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data)
    ) {
      throw new Error("La respuesta de IA tiene un formato incorrecto.");
    }

    if (
      requestId !== foodAIRequestId ||
      photoToAnalyze !== compressedFoodPhoto
    ) {
      return;
    }

    foodAIAnalysis = data;

    displayFoodAIAnalysis(data);

  } catch (error) {
    if (requestId === foodAIRequestId) {
      foodAIAnalysis = null;

      results.classList.remove("hidden");
      results.textContent =
        error.message || "No se pudo analizar la fotografía.";
    }

  } finally {
    if (requestId === foodAIRequestId) {
      button.disabled = false;
      button.textContent = "Analizar calorías con IA";
    }
  }
}

function displayFoodAIAnalysis(data) {
  const results = $("#foodAIResults");

  if (!results) return;

  const foods = Array.isArray(data.foods)
    ? data.foods
    : [];

  results.classList.remove("hidden");

  results.innerHTML = `
    <h3>Resultado del análisis de IA</h3>

    <p>
      <strong>Calorías estimadas totales:</strong>
      ${escapeHtml(data.total_estimated_kcal ?? "No estimadas")} kcal
    </p>

    <h4>Alimentos identificados</h4>

    ${
      foods.length
        ? `<ul>
            ${foods.map(food => `
              <li>
                <strong>${escapeHtml(food.name)}</strong>:
                ${escapeHtml(food.estimated_grams ?? "—")} g,
                ${escapeHtml(food.estimated_kcal ?? "—")} kcal
                <br>
                <small>
                  Confianza: ${escapeHtml(food.confidence || "No indicada")}
                </small>
                <br>
                <small>
                  ${escapeHtml(food.notes || "")}
                </small>
              </li>
            `).join("")}
          </ul>`
        : "<p>No se han identificado alimentos con suficiente confianza.</p>"
    }

    <p>
      <strong>Limitaciones:</strong>
      ${escapeHtml(
        data.limitations ||
        "Estimación visual orientativa."
      )}
    </p>

    <small>
      Estimación automatizada a partir de una fotografía.
      No equivale a una medición nutricional.
    </small>
  `;
}

/* =========================================================
   GUARDAR ALIMENTACIÓN Y ANÁLISIS IA
   ========================================================= */

$("#foodForm")?.addEventListener("submit", event => {
  event.preventDefault();

  const participant = requireParticipant();

  if (!participant) return;

  const form = event.currentTarget;
  const data = formObject(form);

  if (!validDate(data.date)) {
    alert("Introduce una fecha válida.");
    return;
  }

  if (
    !String(data.meal || "").trim() ||
    !String(data.items || "").trim()
  ) {
    alert("Completa el tipo de comida y los alimentos.");
    return;
  }

  // El análisis queda asociado a la fotografía y comida actuales.
  const analysisCopy = foodAIAnalysis
    ? JSON.parse(JSON.stringify(foodAIAnalysis))
    : null;

  const record = {
    id: uid(),
    date: data.date,
    meal: data.meal,
    items: data.items.trim(),
    notes: data.notes || "",
    photo: compressedFoodPhoto || "",
    hasPhoto: Boolean(compressedFoodPhoto),
    aiAnalysis: analysisCopy,
    savedAt: new Date().toISOString()
  };

  participant.food.push(record);

  if (!persist("Registro alimentario guardado.")) {
    participant.food.pop();
    return;
  }

  form.reset();
  form.elements.date.value = today();

  clearPhotoPreview();

  renderFood(participant);
  renderReport(participant);
  renderDashboard();
});

/* =========================================================
   TABLAS Y REGISTROS
   ========================================================= */

function tableHtml(headers, rows) {
  if (!rows.length) {
    return '<p class="muted">Todavía no hay registros.</p>';
  }

  return `
    <table>
      <thead>
        <tr>
          ${headers.map(header =>
            `<th>${escapeHtml(header)}</th>`
          ).join("")}
        </tr>
      </thead>
      <tbody>${rows.join("")}</tbody>
    </table>
  `;
}

function renderPaqRecords(participant) {
  const rows = participant.paqRecords.map(record => `
    <tr>
      <td>${escapeHtml(record.date)}</td>
      <td>${formatNumber(record.score)}</td>
      <td>${escapeHtml(record.q9 || "—")}</td>
      <td>
        <button type="button"
          data-remove="paq"
          data-id="${escapeHtml(record.id)}">
          Eliminar
        </button>
      </td>
    </tr>
  `);

  const output = $("#paqResult");

  if (output) {
    output.textContent = participant.paqRecords.length
      ? "Última puntuación media PAQ-A: " +
        formatNumber(
          latestRecord(participant.paqRecords)?.score
        ) + " / 5"
      : "Puntuación media PAQ-A: —";
  }

  let history = $("#paqHistory");

  if (!history) {
    history = document.createElement("div");
    history.id = "paqHistory";
    history.className = "table-wrap";

    $("#paqForm")?.after(history);
  }

  if (history) {
    history.innerHTML = tableHtml(
      ["Fecha", "Media PAQ-A", "Pregunta 9", "Acción"],
      rows
    );
  }
}

function renderKidmedRecords(participant) {
  const rows = participant.kidmedRecords.map(record => `
    <tr>
      <td>${escapeHtml(record.date)}</td>
      <td>${escapeHtml(record.score)}</td>
      <td>${escapeHtml(record.category || "—")}</td>
      <td>
        <button type="button"
          data-remove="kidmed"
          data-id="${escapeHtml(record.id)}">
          Eliminar
        </button>
      </td>
    </tr>
  `);

  let history = $("#kidmedHistory");

  if (!history) {
    history = document.createElement("div");
    history.id = "kidmedHistory";
    history.className = "table-wrap";

    $("#kidmedForm")?.after(history);
  }

  if (history) {
    history.innerHTML = tableHtml(
      ["Fecha", "Puntuación", "Categoría", "Acción"],
      rows
    );
  }
}

function renderDaily(participant) {
  const rows = participant.daily.map(record => `
    <tr>
      <td>${escapeHtml(record.date)}</td>
      <td>${escapeHtml(record.activity)}</td>
      <td>${escapeHtml(record.minutes)}</td>
      <td>${escapeHtml(record.intensity || "—")}</td>
      <td>
        <button type="button"
          data-remove="daily"
          data-id="${escapeHtml(record.id)}">
          Eliminar
        </button>
      </td>
    </tr>
  `);

  if ($("#dailyList")) {
    $("#dailyList").innerHTML = tableHtml(
      ["Fecha", "Actividad", "Minutos", "Intensidad", "Acción"],
      rows
    );
  }
}

function renderFood(participant) {
  const rows = participant.food.map(record => {
    const photoCell = record.photo
      ? `
        <a href="${record.photo}" target="_blank" rel="noopener">
          <img
            src="${record.photo}"
            alt="Fotografía de ${escapeHtml(record.meal || "la comida")}"
            loading="lazy"
            style="
              width:90px;
              height:90px;
              object-fit:cover;
              border-radius:8px;
              border:1px solid #dce4ef;
            "
          >
        </a>
      `
      : "Sin foto";

    const calories =
      record.aiAnalysis?.total_estimated_kcal;

    return `
      <tr>
        <td>${escapeHtml(record.date)}</td>
        <td>${escapeHtml(record.meal)}</td>
        <td>${escapeHtml(record.items)}</td>
        <td>${photoCell}</td>
        <td>
          ${calories !== undefined && calories !== null
            ? escapeHtml(calories) + " kcal"
            : "—"}
        </td>
        <td>
          <button type="button"
            data-remove="food"
            data-id="${escapeHtml(record.id)}">
            Eliminar
          </button>
        </td>
      </tr>
    `;
  });

  if ($("#foodList")) {
    $("#foodList").innerHTML = tableHtml(
      [
        "Fecha",
        "Comida",
        "Alimentos",
        "Fotografía",
        "Estimación IA",
        "Acción"
      ],
      rows
    );
  }
}

/* =========================================================
   INFORME DEL PARTICIPANTE
   ========================================================= */

function renderReport(participant) {
  const basal = participant.basal || {};

  const latestPaq = latestRecord(participant.paqRecords);
  const latestKidmed = latestRecord(participant.kidmedRecords);

  const totalMinutes = participant.daily.reduce(
    (sum, record) =>
      sum + (numberOrNull(record.minutes) || 0),
    0
  );

  const photoCount = participant.food.filter(
    record => Boolean(record.photo)
  ).length;

  const imc = bmi(basal.weight, basal.height);

  const kidmedText = latestKidmed
    ? `${latestKidmed.score} (${latestKidmed.category})`
    : "—";

  const output = $("#reportContent");

  if (!output) return;

  output.innerHTML = `
    <h3>Participante: ${escapeHtml(basal.code || "Sin código")}</h3>

    <div class="report-grid">
      <div class="metric">
        <span>Edad</span>
        <strong>${escapeHtml(basal.age ?? "—")}</strong>
      </div>

      <div class="metric">
        <span>IMC (kg/m²)</span>
        <strong>${formatNumber(imc)}</strong>
      </div>

      <div class="metric">
        <span>Registros diarios</span>
        <strong>${participant.daily.length}</strong>
      </div>

      <div class="metric">
        <span>Última media PAQ-A</span>
        <strong>${formatNumber(latestPaq?.score)}</strong>
      </div>

      <div class="metric">
        <span>Último KIDMED</span>
        <strong>${escapeHtml(kidmedText)}</strong>
      </div>

      <div class="metric">
        <span>Minutos registrados</span>
        <strong>${totalMinutes}</strong>
      </div>

      <div class="metric">
        <span>Registros alimentarios</span>
        <strong>${participant.food.length}</strong>
      </div>

      <div class="metric">
        <span>Comidas con foto</span>
        <strong>${photoCount}</strong>
      </div>
    </div>

    <p>
      <strong>Fecha de evaluación:</strong>
      ${escapeHtml(basal.assessmentDate || "—")}
    </p>

    <p>
      <strong>Grupo:</strong>
      ${escapeHtml(basal.group || "—")}
    </p>

    <p>
      <strong>Registros PAQ-A:</strong>
      ${participant.paqRecords.length}
    </p>

    <p>
      <strong>Registros KIDMED:</strong>
      ${participant.kidmedRecords.length}
    </p>

    <p>
      <strong>Observaciones:</strong>
      ${escapeHtml(basal.notes || "—")}
    </p>

    <p class="muted">
      El IMC se calcula como peso/talla². En adolescentes,
      su interpretación requiere referencias específicas por edad y sexo.
      No debe utilizarse el valor aislado como diagnóstico.
    </p>
  `;
}

/* =========================================================
   ELIMINAR REGISTROS
   ========================================================= */

document.addEventListener("click", event => {
  const button = event.target.closest("[data-remove]");

  if (!button) return;

  const participant = requireParticipant();

  if (!participant) return;

  const type = button.dataset.remove;
  const id = button.dataset.id;

  const collectionMap = {
    paq: "paqRecords",
    kidmed: "kidmedRecords",
    daily: "daily",
    food: "food"
  };

  const collection = collectionMap[type];

  if (!collection) return;

  const original = participant[collection];

  const recordToDelete = original.find(
    record => record.id === id
  );

  if (!recordToDelete) return;

  const message = recordToDelete.photo
    ? "¿Eliminar este registro y su fotografía?"
    : "¿Eliminar este registro?";

  if (!confirm(message)) return;

  const updated = original.filter(
    record => record.id !== id
  );

  participant[collection] = updated;

  if (!persist("Registro eliminado.")) {
    participant[collection] = original;
    return;
  }

  renderPaqRecords(participant);
  renderKidmedRecords(participant);
  renderDaily(participant);
  renderFood(participant);
  renderReport(participant);
  renderDashboard();
});

/* =========================================================
   DESCARGAS Y EXPORTACIONES
   ========================================================= */

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  const text = value == null ? "" : String(value);

  return '"' + text.replace(/"/g, '""') + '"';
}

function makeCsv(headers, rows) {
  return "\uFEFF" +
    [headers, ...rows]
      .map(row => row.map(csvCell).join(";"))
      .join("\r\n");
}

/* EXPORTAR PARTICIPANTE JSON */

$("#exportParticipantBtn")?.addEventListener("click", () => {
  const participant = requireParticipant();

  if (!participant) return;

  const code = safeFilename(
    participant.basal?.code || "participante"
  );

  downloadFile(
    `${code}.json`,
    JSON.stringify(participant, null, 2),
    "application/json;charset=utf-8"
  );
});

/* EXPORTAR PARTICIPANTE CSV */

$("#exportCsvBtn")?.addEventListener("click", () => {
  const participant = requireParticipant();

  if (!participant) return;

  const basal = participant.basal || {};

  const headers = [
    "codigo",
    "edad",
    "sexo",
    "fecha_evaluacion",
    "peso_kg",
    "talla_cm",
    "imc",
    "fecha_paq",
    "paq_media",
    "paq_pregunta9",
    "fecha_kidmed",
    "kidmed_puntuacion",
    "kidmed_categoria",
    "fecha_diario",
    "actividad",
    "minutos",
    "intensidad",
    "fecha_alimentacion",
    "comida",
    "alimentos",
    "tiene_foto",
    "calorias_estimadas_ia",
    "alimentos_identificados_ia",
    "limitaciones_ia"
  ];

  const base = [
    basal.code,
    basal.age,
    basal.sex,
    basal.assessmentDate,
    basal.weight,
    basal.height,
    bmi(basal.weight, basal.height)
  ];

  const paqRecords = participant.paqRecords.length
    ? participant.paqRecords : [null];

  const kidmedRecords = participant.kidmedRecords.length
    ? participant.kidmedRecords : [null];

  const dailyRecords = participant.daily.length
    ? participant.daily : [null];

  const foodRecords = participant.food.length
    ? participant.food : [null];

  const count = Math.max(
    paqRecords.length,
    kidmedRecords.length,
    dailyRecords.length,
    foodRecords.length
  );

  const rows = [];

  for (let i = 0; i < count; i++) {
    const paq = paqRecords[i] || {};
    const kidmed = kidmedRecords[i] || {};
    const daily = dailyRecords[i] || {};
    const food = foodRecords[i] || {};

    rows.push([
      ...base,
      paq.date,
      paq.score,
      paq.q9,
      kidmed.date,
      kidmed.score,
      kidmed.category,
      daily.date,
      daily.activity,
      daily.minutes,
      daily.intensity,
      food.date,
      food.meal,
      food.items,
      food.photo ? "Sí" : "No",
      food.aiAnalysis?.total_estimated_kcal ?? "",
      JSON.stringify(food.aiAnalysis?.foods || []),
      food.aiAnalysis?.limitations || ""
    ]);
  }

  downloadFile(
    `${safeFilename(basal.code || "participante")}.csv`,
    makeCsv(headers, rows),
    "text/csv;charset=utf-8"
  );
});

/* EXPORTAR TODA LA MUESTRA CSV */

function exportAllCsv() {
  if (!database.participants.length) {
    alert("Todavía no hay participantes para exportar.");
    return;
  }

  const participants = database.participants;

  const baseRows = participants.map(p => {
    const b = p.basal || {};

    return [
      b.code,
      b.age,
      b.sex,
      b.assessmentDate,
      b.weight,
      b.height,
      bmi(b.weight, b.height),
      b.group,
      b.notes
    ];
  });

  const paqRows = participants.flatMap(p =>
    p.paqRecords.map(r => [
      p.basal?.code,
      r.date,
      r.score,
      r.q9,
      r.q9Details
    ])
  );

  const kidmedRows = participants.flatMap(p =>
    p.kidmedRecords.map(r => [
      p.basal?.code,
      r.date,
      r.score,
      r.category,
      ...KIDMED_ITEMS.map(item =>
        r.answers?.["item_" + item.id] ?? ""
      )
    ])
  );

  const dailyRows = participants.flatMap(p =>
    p.daily.map(r => [
      p.basal?.code,
      r.date,
      r.activity,
      r.minutes,
      r.intensity,
      r.context,
      r.notes
    ])
  );

  const foodRows = participants.flatMap(p =>
    p.food.map(r => [
      p.basal?.code,
      r.date,
      r.meal,
      r.items,
      r.notes,
      r.photo ? "Sí" : "No",
      r.aiAnalysis?.total_estimated_kcal ?? "",
      JSON.stringify(r.aiAnalysis?.foods || []),
      r.aiAnalysis?.limitations || ""
    ])
  );

  const files = [
    {
      name: "01_datos_basales.csv",
      headers: [
        "codigo", "edad", "sexo", "fecha_evaluacion",
        "peso_kg", "talla_cm", "imc", "grupo", "observaciones"
      ],
      rows: baseRows
    },
    {
      name: "02_registros_paq_a.csv",
      headers: [
        "codigo", "fecha", "media_paq_a",
        "pregunta_9", "detalle_pregunta_9"
      ],
      rows: paqRows
    },
    {
      name: "03_registros_kidmed.csv",
      headers: [
        "codigo", "fecha", "puntuacion", "categoria",
        ...KIDMED_ITEMS.map(i => "item_" + i.id)
      ],
      rows: kidmedRows
    },
    {
      name: "04_actividad_diaria.csv",
      headers: [
        "codigo", "fecha", "actividad",
        "minutos", "intensidad", "contexto", "observaciones"
      ],
      rows: dailyRows
    },
    {
      name: "05_registros_alimentarios.csv",
      headers: [
        "codigo", "fecha", "comida", "alimentos",
        "observaciones", "tiene_fotografia",
        "calorias_estimadas_ia",
        "alimentos_identificados_ia",
        "limitaciones_ia"
      ],
      rows: foodRows
    }
  ];

  files.forEach(file => {
    downloadFile(
      file.name,
      makeCsv(file.headers, file.rows),
      "text/csv;charset=utf-8"
    );
  });

  alert("Se han preparado los cinco archivos CSV de la muestra.");
}

/* EXPORTAR BASE COMPLETA JSON */

$("#exportJsonBtn")?.addEventListener("click", () => {
  downloadFile(
    "base_completa_participantes.json",
    JSON.stringify(database, null, 2),
    "application/json;charset=utf-8"
  );
});

/* =========================================================
   COPIA DE SEGURIDAD COMPLETA
   ========================================================= */

function exportFullBackup() {
  downloadFile(
    "copia_completa_tesis.json",
    JSON.stringify(database, null, 2),
    "application/json;charset=utf-8"
  );
}

/* =========================================================
   INICIALIZACIÓN
   ========================================================= */

function initializeApplication() {
  buildKidmedQuestions();
  buildPaqQuestions();
  installResearchTools();
  installFoodAI();

  if ($("#basalForm")?.elements.assessmentDate) {
    $("#basalForm").elements.assessmentDate.value = today();
  }

  if ($("#paqForm")?.elements.date) {
    $("#paqForm").elements.date.value = today();
  }

  if ($("#dailyForm")?.elements.date) {
    $("#dailyForm").elements.date.value = today();
  }

  if ($("#foodForm")?.elements.date) {
    $("#foodForm").elements.date.value = today();
  }

  refreshParticipantSelect();

  if (database.participants.length > 0) {
    selectParticipant(database.participants[0].id);
  } else {
    selectParticipant(null);
  }

  updateBmi();
  updatePaqScore();
  updateKidmedScore();

  renderDashboard();
}

initializeApplication();