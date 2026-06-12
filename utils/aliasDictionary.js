export const DEFAULT_ALIAS_DICTIONARY = Object.freeze({
  name: ["name", "full name", "candidate name", "applicant name", "your name"],
  phone: ["phone", "mobile", "mobile number", "contact number", "telephone", "phone number"],
  email: ["email", "email address", "e-mail"],
  address: ["address", "home address", "mailing address", "street address"],
  school: ["school", "college", "university", "institute", "institution"],
  company: ["company", "employer", "organization", "organisation"],
  city: ["city", "town", "municipality"],
  state: ["state", "province", "region", "county"],
  country: ["country", "nation"],
  zip: ["zip", "postal code", "postcode", "pin code"],
  linkedin: ["linkedin", "linked in", "linkedin profile"],
  github: ["github", "git hub", "github profile"],
  portfolio: ["portfolio", "website", "personal site", "personal website"],
  website: ["website", "web site", "homepage", "url"]
});

export function normalizeText(value) {
  return String(value == null ? "" : value)
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function splitAliases(value) {
  if (Array.isArray(value)) {
    return value.map(normalizeText).filter(Boolean);
  }

  return String(value == null ? "" : value)
    .split(/[\n,;|]/)
    .map((entry) => normalizeText(entry))
    .filter(Boolean);
}

export function getDefaultAliases(fieldName) {
  const normalizedName = normalizeText(fieldName);
  return DEFAULT_ALIAS_DICTIONARY[normalizedName] || [];
}

export function uniqueStrings(values) {
  return [...new Set(values.filter(Boolean))];
}
