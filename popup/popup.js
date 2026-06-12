import { getProfile } from "../storage/profileManager.js";

const fillButton = document.getElementById("fill-form");
const openSettingsButton = document.getElementById("open-settings");
const fieldCountEl = document.getElementById("field-count");
const statusTextEl = document.getElementById("status-text");
const statusDetailEl = document.getElementById("status-detail");
const lastUpdatedEl = document.getElementById("last-updated");
const fieldsListEl = document.getElementById("fields-list");
const fieldTemplate = document.getElementById("field-template");

function normalizeDomainValue(domain) {
  const rawValue = String(domain == null ? "" : domain).trim().toLowerCase();

  if (!rawValue) {
    return "";
  }

  try {
    return new URL(rawValue).hostname;
  } catch {
    return rawValue
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0]
      .split(":")[0]
      .trim();
  }
}

function getMatchingDomainBucket(profile, hostname) {
  if (!hostname || !profile?.domains || typeof profile.domains !== "object") {
    return null;
  }

  let parts = hostname.split(".");
  while (parts.length > 0) {
    const candidate = parts.join(".");
    const bucket = profile.domains[candidate];
    if (bucket && Array.isArray(bucket.fields)) {
      return { domain: candidate, bucket };
    }
    parts.shift();
  }

  return null;
}

function setStatus(title, detail) {
  statusTextEl.textContent = title;
  statusDetailEl.textContent = detail;
}

function formatLastUpdated(value) {
  if (!value) {
    return "";
  }

  try {
    return `Updated ${new Date(value).toLocaleString()}`;
  } catch {
    return "";
  }
}

function renderFields(profile, hostname = "") {
  const domainMatch = getMatchingDomainBucket(profile, hostname);
  const fields = domainMatch && domainMatch.bucket && Array.isArray(domainMatch.bucket.fields) ? domainMatch.bucket.fields : (profile.fields || []);
  const label = domainMatch ? `Domain: ${domainMatch.domain}` : "Global";

  fieldCountEl.textContent = String(fields.length);
  lastUpdatedEl.textContent = domainMatch ? label : formatLastUpdated(profile.updatedAt);
  fieldsListEl.innerHTML = "";

  if (fields.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = domainMatch
      ? "No domain-specific fields were found for this site. Add fields in Settings for this domain."
      : "Add your profile fields in Settings, then return here to fill forms with one click.";
    fieldsListEl.appendChild(empty);
    return;
  }

  if (domainMatch) {
    const header = document.createElement("div");
    header.className = "field-group-label";
    header.textContent = label;
    fieldsListEl.appendChild(header);
  }

  for (const field of fields) {
    const node = fieldTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector(".field-name").textContent = field.name;
    node.querySelector(".field-meta").textContent = `${field.aliases.length} alias${field.aliases.length === 1 ? "" : "es"}`;
    node.querySelector(".alias-pill").textContent = field.value ? `${String(field.value).slice(0, 22)}${String(field.value).length > 22 ? "…" : ""}` : "No value";
    fieldsListEl.appendChild(node);
  }
}

async function sendFillRequest() {
  setStatus("Working", "Scanning the active tab for matching fields.");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab?.id) {
      throw new Error("No active tab found.");
    }

    const response = await chrome.tabs.sendMessage(tab.id, {
      type: "SMART_FORM_AUTOFILL_FILL_CURRENT_FORM"
    });

    if (!response || !response.ok) {
      throw new Error((response && response.error) || "The page did not respond to the autofill request.");
    }

    setStatus(
      "Filled",
      `Filled ${response.filledCount} field${response.filledCount === 1 ? "" : "s"} from ${response.scannedCount} scanned form controls.`
    );
  } catch (error) {
    setStatus(
      "Not ready",
      error instanceof Error
        ? error.message
        : "This page cannot be autofilled. Open a normal website form and try again."
    );
  }
}

async function initialize() {
  const profile = await getProfile();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const hostname = normalizeDomainValue(tab && tab.url ? tab.url : "");
  renderFields(profile, hostname);
  setStatus(
    ((function () {
      const match = getMatchingDomainBucket(profile, hostname);
      return match && match.bucket && Array.isArray(match.bucket.fields) ? match.bucket.fields.length : profile.fields.length;
    })()) > 0 ? "Ready" : "No fields yet",
    (function () {
      const match = getMatchingDomainBucket(profile, hostname);
      return match && match.bucket && Array.isArray(match.bucket.fields) && match.bucket.fields.length > 0;
    })()
      ? "This site has domain-specific fields stored locally and ready for Quick Fill."
      : profile.fields.length > 0
        ? "Your profile is stored locally and ready to match against form labels, placeholders, IDs, and nearby text."
      : "Open Settings to add your first field before using Fill Current Form."
  );
}

fillButton.addEventListener("click", sendFillRequest);

initialize().catch((error) => {
  setStatus("Error", error instanceof Error ? error.message : "Unable to load your local profile.");
});
