import {
  createDomainField,
  createField,
  deleteDomainField,
  deleteField,
  exportProfile,
  getProfile,
  importProfile,
  updateDomainField,
  updateField
} from "../storage/profileManager.js";

function normalizeDomainValue(domain) {
  const rawValue = String(domain == null ? "" : domain).trim().toLowerCase();

  if (!rawValue) {
    return "";
  }

  try {
    return new URL(rawValue).hostname;
  } catch (error) {
    return rawValue
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0]
      .split(":")[0]
      .trim();
  }
}

const form = document.getElementById("field-form");
const fieldIdInput = document.getElementById("field-id");
const fieldNameInput = document.getElementById("field-name");
const fieldValueInput = document.getElementById("field-value");
const fieldAliasesInput = document.getElementById("field-aliases");
const fieldDomainGroup = document.getElementById("field-domain-group");
const fieldDomainInput = document.getElementById("field-domain");
const fieldScopeInput = document.getElementById("field-scope");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-field");
const deleteButton = document.getElementById("delete-field");
const resetButton = document.getElementById("reset-form");
const scopeGlobalButton = document.getElementById("scope-global");
const scopeDomainButton = document.getElementById("scope-domain");
const exportButton = document.getElementById("export-profile");
const importButton = document.getElementById("import-profile");
const importFileInput = document.getElementById("import-file");
const fieldListEl = document.getElementById("field-list");
const fieldSummaryEl = document.getElementById("field-summary");
const storageStatusEl = document.getElementById("storage-status");
const fieldTemplate = document.getElementById("stored-field-template");

let activeScope = "global";
let editingScope = "global";
let editingDomain = "";
let editingDomainDisplay = "";
let editingCreatedAt = "";

function parseAliasText(value) {
  return String(value == null ? "" : value)
    .split(/[\n,;|]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function setStorageStatus(message) {
  storageStatusEl.textContent = message;
}

function setScope(scope, domain = "") {
  activeScope = scope;
  editingDomainDisplay = scope === "domain" ? String(domain || fieldDomainInput.value || "").trim() : "";
  editingDomain = scope === "domain" ? normalizeDomainValue(editingDomainDisplay) : "";
  fieldScopeInput.value = activeScope;
  fieldDomainGroup.classList.toggle("is-hidden", activeScope !== "domain");
  scopeGlobalButton.classList.toggle("is-active", activeScope === "global");
  scopeDomainButton.classList.toggle("is-active", activeScope === "domain");
  scopeGlobalButton.setAttribute("aria-pressed", String(activeScope === "global"));
  scopeDomainButton.setAttribute("aria-pressed", String(activeScope === "domain"));
  formTitle.textContent = activeScope === "domain" ? "Add Domain Field" : "Add Field";
  saveButton.textContent = fieldIdInput.value ? "Update Field" : activeScope === "domain" ? "Save Domain Field" : "Save Field";
  if (activeScope === "domain" && domain) {
    fieldDomainInput.value = String(domain).trim();
  }
}

function resetForm() {
  fieldIdInput.value = "";
  fieldNameInput.value = "";
  fieldValueInput.value = "";
  fieldAliasesInput.value = "";
  fieldDomainInput.value = "";
  editingScope = "global";
  editingDomain = "";
  editingDomainDisplay = "";
  editingCreatedAt = "";
  deleteButton.disabled = true;
  setScope("global");
}

function hydrateForm(field, scope = { type: "global", domain: "" }) {
  fieldIdInput.value = field.id;
  fieldNameInput.value = field.name;
  fieldValueInput.value = field.value;
  fieldAliasesInput.value = (field.aliases || []).join(", ");
  editingScope = scope.type;
  editingDomain = normalizeDomainValue(scope.domain || "");
  editingDomainDisplay = String(scope.domainDisplay || scope.domain || "").trim();
  setScope(scope.type, scope.domainDisplay || scope.domain);
  formTitle.textContent = scope.type === "domain" ? "Edit Domain Field" : "Edit Field";
  saveButton.textContent = "Update Field";
  deleteButton.disabled = false;
  fieldNameInput.focus();
}

function renderEmptyState() {
  const empty = document.createElement("div");
  empty.className = "empty-state";
  empty.textContent = "No saved fields yet. Add your first profile field on the left to start autofilling forms.";
  fieldListEl.innerHTML = "";
  fieldListEl.appendChild(empty);
}

function createStoredFieldNode(field, scopeLabel, scope) {
  const node = fieldTemplate.content.firstElementChild.cloneNode(true);
  node.querySelector(".stored-field-title").textContent = field.name;
  node.querySelector(".stored-field-meta").textContent = field.value;
  node.querySelector(".stored-field-aliases").textContent = field.aliases.length > 0 ? `Aliases: ${field.aliases.join(", ")}` : "Aliases: none";

  if (scope.type === "domain") {
    const domainEl = document.createElement("p");
    domainEl.className = "stored-field-domain";
    domainEl.textContent = `Domain: ${scope.domainDisplay || scope.domainKey || "unknown"}`;
    node.querySelector(".stored-field-main").appendChild(domainEl);
    scopeLabel = "Domain";
  }

  const titleEl = document.createElement("p");
  titleEl.className = "stored-field-scope";
  titleEl.textContent = scopeLabel;
  node.querySelector(".stored-field-main").appendChild(titleEl);

  node.querySelector(".edit-button").addEventListener("click", () => hydrateForm(field, scope));
  node.querySelector(".delete-button").addEventListener("click", async () => {
    if (!confirm(`Delete ${field.name}?`)) {
      return;
    }

    setStorageStatus("Deleting...");
    if (scope.type === "domain") {
      const domainKey = scope.domainKey || normalizeDomainValue(scope.domainDisplay || "");
      await deleteDomainField(domainKey, field.id);
    } else {
      await deleteField(field.id);
    }
    resetForm();
    await refresh();
    setStorageStatus("Field deleted");
  });

  return node;
}

function renderFieldList(profile) {
  const globalFields = profile.fields || [];
  const domainEntries = Object.entries(profile.domains || {});
  const domainFields = domainEntries.flatMap(([domain, bucket]) => {
    const fields = bucket && Array.isArray(bucket.fields) ? bucket.fields : [];
    return fields.map((field) => ({ field, domainKey: domain, domainDisplay: field.scopeValue || domain }));
  });
  const totalFields = globalFields.length + domainFields.length;

  fieldSummaryEl.textContent = `${totalFields} saved field${totalFields === 1 ? "" : "s"} stored locally.`;
  fieldListEl.innerHTML = "";

  if (totalFields === 0) {
    renderEmptyState();
    return;
  }

  if (globalFields.length > 0) {
    const heading = document.createElement("div");
    heading.className = "field-group-label";
    heading.textContent = "Global fields";
    fieldListEl.appendChild(heading);

    for (const field of globalFields) {
      fieldListEl.appendChild(createStoredFieldNode(field, "Global", { type: "global" }));
    }
  }

  if (domainFields.length > 0) {
    const heading = document.createElement("div");
    heading.className = "field-group-label";
    heading.textContent = "Domain fields";
    fieldListEl.appendChild(heading);

    for (const { field, domainKey, domainDisplay } of domainFields) {
      fieldListEl.appendChild(createStoredFieldNode(field, "Domain", { type: "domain", domainKey, domainDisplay }));
    }
  }
}

async function refresh() {
  const profile = await getProfile();
  renderFieldList(profile);
}

async function handleSave(event) {
  event.preventDefault();

  const name = fieldNameInput.value.trim();
  const value = fieldValueInput.value;
  const aliases = parseAliasText(fieldAliasesInput.value);
  const domainInputValue = String(fieldDomainInput.value || editingDomainDisplay || editingDomain || "").trim();
  const domain = normalizeDomainValue(domainInputValue);

  if (!name || !String(value).trim()) {
    setStorageStatus("Name and value are required");
    return;
  }

  if (activeScope === "domain" && !domain) {
    setStorageStatus("Domain is required for domain fields");
    return;
  }

  setStorageStatus("Saving...");

  try {
    if (fieldIdInput.value) {
      const payload = {
        id: fieldIdInput.value,
        createdAt: editingCreatedAt || undefined,
        name,
        value,
        aliases,
        scopeType: activeScope === "domain" ? "domain" : "global",
        scopeValue: activeScope === "domain" ? domainInputValue : ""
      };

      const scopeChanged = editingScope !== activeScope;
      const domainChanged = activeScope === "domain" && editingScope === "domain" && editingDomain !== domain;

      if (!scopeChanged && !domainChanged) {
        if (activeScope === "domain") {
          await updateDomainField(domain, fieldIdInput.value, payload);
        } else {
          await updateField(fieldIdInput.value, payload);
        }
      } else {
        if (editingScope === "domain") {
          await deleteDomainField(editingDomain, fieldIdInput.value);
        } else {
          await deleteField(fieldIdInput.value);
        }

        if (activeScope === "domain") {
          await createDomainField(domain, payload);
        } else {
          await createField(payload);
        }
      }
      setStorageStatus("Field updated");
    } else {
      if (activeScope === "domain") {
        await createDomainField(domain, { name, value, aliases, scopeType: "domain", scopeValue: domainInputValue });
      } else {
        await createField({ name, value, aliases });
      }
      setStorageStatus("Field added");
    }

    resetForm();
    await refresh();
  } catch (error) {
    setStorageStatus(error instanceof Error ? error.message : "Unable to save field");
  }
}

async function handleDeleteSelected() {
  if (!fieldIdInput.value) {
    return;
  }

  const currentName = fieldNameInput.value.trim() || "this field";
  if (!confirm(`Delete ${currentName}?`)) {
    return;
  }

  setStorageStatus("Deleting...");
  if (editingScope === "domain") {
    const domainKey = editingDomain || normalizeDomainValue(fieldDomainInput.value || editingDomainDisplay || "");
    await deleteDomainField(domainKey, fieldIdInput.value);
  } else {
    await deleteField(fieldIdInput.value);
  }
  resetForm();
  await refresh();
  setStorageStatus("Field deleted");
}

async function handleExport() {
  const payload = await exportProfile();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "profile.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setStorageStatus("Profile exported");
}

async function handleImportFile(file) {
  const contents = await file.text();
  const parsed = JSON.parse(contents);
  const profile = parsed.profile && parsed.profile.fields ? parsed.profile : parsed;
  await importProfile(profile);
  resetForm();
  await refresh();
  setStorageStatus("Profile imported");
}

form.addEventListener("submit", handleSave);
deleteButton.addEventListener("click", handleDeleteSelected);
resetButton.addEventListener("click", () => {
  resetForm();
  setStorageStatus("Form reset");
});
scopeGlobalButton.addEventListener("click", () => {
  setScope("global");
});
scopeDomainButton.addEventListener("click", () => {
  setScope("domain");
  fieldDomainInput.focus();
});
exportButton.addEventListener("click", () => {
  handleExport().catch((error) => setStorageStatus(error instanceof Error ? error.message : "Export failed"));
});
importButton.addEventListener("click", () => importFileInput.click());
importFileInput.addEventListener("change", async () => {
  const file = importFileInput.files?.[0];
  importFileInput.value = "";

  if (!file) {
    return;
  }

  try {
    setStorageStatus("Importing...");
    await handleImportFile(file);
  } catch (error) {
    setStorageStatus(error instanceof Error ? error.message : "Import failed");
  }
});

fieldNameInput.addEventListener("input", () => {
  if (!fieldIdInput.value) {
    return;
  }

  saveButton.textContent = "Update Field";
});

fieldDomainInput.addEventListener("input", () => {
  if (activeScope === "domain" && !fieldIdInput.value) {
    saveButton.textContent = "Save Domain Field";
  }
});

resetForm();
refresh().catch((error) => {
  setStorageStatus(error instanceof Error ? error.message : "Unable to load profile");
});
