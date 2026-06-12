import { getDefaultAliases, normalizeText, splitAliases, uniqueStrings } from "../utils/aliasDictionary.js";

const STORAGE_KEY = "smart-form-autofill-profile";
const PROFILE_VERSION = 1;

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

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `field_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function normalizeField(field) {
  const name = String(field && field.name != null ? field.name : "").trim();
  const value = String(field && field.value != null ? field.value : "");
  const aliases = uniqueStrings([
    ...splitAliases(field?.aliases),
    ...getDefaultAliases(name),
    normalizeText(name)
  ]);

  return {
    id: String(field && field.id != null ? field.id : createId()),
    name,
    value,
    aliases,
    scopeType: field && field.scopeType === "domain" ? "domain" : "global",
    scopeValue: field && field.scopeValue != null ? String(field.scopeValue) : "",
    createdAt: field && field.createdAt != null ? field.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function normalizeProfile(rawProfile) {
  if (!rawProfile || typeof rawProfile !== "object") {
    return {
      version: PROFILE_VERSION,
      fields: [],
      domains: {},
      updatedAt: null
    };
  }

  if (Array.isArray(rawProfile.fields)) {
    return {
      version: PROFILE_VERSION,
      fields: rawProfile.fields.map((field) => normalizeField(field)),
      domains: rawProfile.domains || {},
      updatedAt: rawProfile.updatedAt != null ? rawProfile.updatedAt : new Date().toISOString()
    };
  }

  const fields = Object.entries(rawProfile)
    .filter(([key]) => key !== "version" && key !== "updatedAt")
    .map(([name, value]) => {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        return normalizeField({
          name,
          value: value.value != null ? value.value : "",
          aliases: value.aliases || []
        });
      }

      return normalizeField({ name, value });
    });

  return {
    version: PROFILE_VERSION,
    fields,
    domains: {},
    updatedAt: new Date().toISOString()
  };
}

async function readProfile() {
  const storage = await chrome.storage.local.get(STORAGE_KEY);
  return normalizeProfile(storage[STORAGE_KEY]);
}

async function writeProfile(profile) {
  const normalized = normalizeProfile(profile);
  normalized.updatedAt = new Date().toISOString();
  await chrome.storage.local.set({ [STORAGE_KEY]: normalized });
  return normalized;
}

export async function ensureProfile() {
  return writeProfile(await readProfile());
}

export async function getProfile() {
  return readProfile();
}

export async function getFields(domain) {
  const profile = await readProfile();
  const hostname = normalizeDomainValue(domain);
  if (!hostname) return profile.fields;

  const domainFields = [];

  if (profile.domains && typeof profile.domains === "object") {
    // try exact match then try parent domains (sub.example.com -> example.com)
    let parts = hostname.split(".");
    while (parts.length > 0) {
      const candidate = parts.join(".");
      const dp = profile.domains[candidate];
      if (dp && Array.isArray(dp.fields)) {
        domainFields.push(...dp.fields.map((f) => normalizeField(f)));
        break;
      }
      parts.shift();
    }
  }

  return [...domainFields, ...(profile.fields || [])];
}

export async function getFieldById(fieldId) {
  const profile = await readProfile();
  const globalField = profile.fields.find((field) => field.id === fieldId) || null;
  if (globalField) {
    return globalField;
  }

  const domainField = Object.values(profile.domains || {})
    .flatMap((bucket) => bucket.fields || [])
    .find((field) => field.id === fieldId) || null;

  return domainField;
}

export async function createField(fieldInput) {
  const profile = await readProfile();
  const nextField = normalizeField(fieldInput);
  const nextProfile = {
    ...profile,
    fields: [...profile.fields, nextField]
  };

  return writeProfile(nextProfile);
}

export async function createDomainField/*FOUND*/(domain, fieldInput) {
  const profile = await readProfile();
  const nextField = normalizeField({
    ...fieldInput,
    scopeType: "domain",
    scopeValue: fieldInput && fieldInput.scopeValue != null ? fieldInput.scopeValue : domain
  });
  const hostname = normalizeDomainValue(domain);
  if (!hostname) {
    return profile;
  }
  const nextDomains = { ...(profile.domains || {}) };
  const bucket = nextDomains[hostname] || { fields: [], updatedAt: null };
  bucket.fields = [...(bucket.fields || []), nextField];
  bucket.updatedAt = new Date().toISOString();
  nextDomains[hostname] = bucket;

  return writeProfile({ ...profile, domains: nextDomains });
}

export async function updateField(fieldId, updates) {
  const profile = await readProfile();
  const nextFields = profile.fields.map((field) => {
    if (field.id !== fieldId) {
      return field;
    }

    return normalizeField({
      ...field,
      ...updates,
      id: field.id,
      createdAt: field.createdAt
    });
  });

  return writeProfile({ ...profile, fields: nextFields });
}

export async function updateDomainField(domain, fieldId, updates) {
  const profile = await readProfile();
  const hostname = normalizeDomainValue(domain);
  if (!hostname) {
    return profile;
  }
  const nextDomains = { ...(profile.domains || {}) };
  const bucket = nextDomains[hostname];
  if (!bucket || !Array.isArray(bucket.fields)) return profile;

  const nextFields = bucket.fields.map((field) => {
    if (field.id !== fieldId) return field;
    return normalizeField({
      ...field,
      ...updates,
      id: field.id,
      createdAt: field.createdAt,
      scopeType: "domain",
      scopeValue: updates && updates.scopeValue != null ? updates.scopeValue : field.scopeValue || domain
    });
  });

  nextDomains[hostname] = { ...bucket, fields: nextFields, updatedAt: new Date().toISOString() };
  return writeProfile({ ...profile, domains: nextDomains });
}

export async function deleteField(fieldId) {
  const profile = await readProfile();
  return writeProfile({
    ...profile,
    fields: profile.fields.filter((field) => field.id !== fieldId)
  });
}

export async function deleteDomainField(domain, fieldId) {
  const profile = await readProfile();
  const hostname = normalizeDomainValue(domain);
  const nextDomains = { ...(profile.domains || {}) };
  let deleted = false;

  if (hostname) {
    const bucket = nextDomains[hostname];
    if (bucket && Array.isArray(bucket.fields)) {
      const filtered = bucket.fields.filter((f) => f.id !== fieldId);
      if (filtered.length !== bucket.fields.length) {
        deleted = true;
        if (filtered.length === 0) {
          delete nextDomains[hostname];
        } else {
          nextDomains[hostname] = { ...bucket, fields: filtered, updatedAt: new Date().toISOString() };
        }
      }
    }
  }

  if (!deleted) {
    for (const [domainKey, bucket] of Object.entries(nextDomains)) {
      if (!bucket || !Array.isArray(bucket.fields)) continue;
      const filtered = bucket.fields.filter((f) => f.id !== fieldId);
      if (filtered.length !== bucket.fields.length) {
        deleted = true;
        if (filtered.length === 0) {
          delete nextDomains[domainKey];
        } else {
          nextDomains[domainKey] = { ...bucket, fields: filtered, updatedAt: new Date().toISOString() };
        }
        break;
      }
    }
  }

  if (!deleted) {
    return profile;
  }

  return writeProfile({ ...profile, domains: nextDomains });
}

export async function replaceProfile(profileLike) {
  return writeProfile(normalizeProfile(profileLike));
}

export async function upsertField(fieldInput) {
  const profile = await readProfile();
  const incoming = normalizeField(fieldInput);

  if (fieldInput?.id) {
    const nextFields = profile.fields.some((field) => field.id === fieldInput.id)
      ? profile.fields.map((field) => (field.id === fieldInput.id ? { ...incoming, id: fieldInput.id, createdAt: field.createdAt } : field))
      : [...profile.fields, incoming];

    return writeProfile({ ...profile, fields: nextFields });
  }

  return createField(incoming);
}

export async function exportProfile() {
  const profile = await readProfile();
  return {
    exportedAt: new Date().toISOString(),
    profile
  };
}

export async function importProfile(profileLike) {
  const importedProfile = normalizeProfile(profileLike);
  return writeProfile(importedProfile);
}
