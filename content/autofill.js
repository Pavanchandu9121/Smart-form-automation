(() => {
  const STORAGE_KEY = "smart-form-autofill-profile";

  function getScanner() {
    return globalThis.SmartFormAutofillScanner;
  }

  function getMatcher() {
    return globalThis.SmartFormAutofillMatcher;
  }

  async function getStoredProfile() {
    const storage = await chrome.storage.local.get(STORAGE_KEY);
    const profile = storage[STORAGE_KEY];

    if (!profile || typeof profile !== "object") {
      return { version: 1, fields: [] };
    }

    // if domains supported, merge domain-specific fields (most specific) with global fields
    try {
      const hostname = (location.hostname || "").toLowerCase();
      const merged = { ...profile };
      merged.fields = merged.fields || [];

      if (profile.domains && typeof profile.domains === "object") {
        let parts = hostname.split(".");
        while (parts.length > 0) {
          const candidate = parts.join(".");
          const bucket = profile.domains[candidate];
          if (bucket && Array.isArray(bucket.fields)) {
            // domain-specific fields take precedence
            merged.fields = bucket.fields.concat(merged.fields);
            break;
          }
          parts.shift();
        }
      }

      return merged;
    } catch (err) {
      return { version: 1, fields: profile.fields || [] };
    }
  }

  function normalizeDomainValue(domain) {
    const rawValue = String(domain ?? "").trim().toLowerCase();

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

  function isFillableElement(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    if (element.matches("input[type='hidden'], input[type='submit'], input[type='button'], input[type='reset'], input[type='image'], input[type='file']")) {
      return false;
    }

    return !element.hasAttribute("disabled") && !element.getAttribute("readonly");
  }

  function setNativeValue(element, value) {
    const descriptor = Object.getOwnPropertyDescriptor(element.__proto__, "value")
      || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")
      || Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");

    if (descriptor?.set) {
      descriptor.set.call(element, value);
    } else {
      element.value = value;
    }
  }

  function triggerFrameworkEvents(element) {
    const inputEvent = new InputEvent("input", {
      bubbles: true,
      cancelable: true,
      composed: true,
      data: null,
      inputType: "insertText"
    });
    element.dispatchEvent(inputEvent);
    element.dispatchEvent(new Event("change", { bubbles: true }));
    element.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
    element.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  }

  function fillElement(element, value) {
    if (!isFillableElement(element)) {
      return false;
    }

    if (element instanceof HTMLSelectElement) {
      element.value = value;
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
      element.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
      element.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      return true;
    }

    if (element.isContentEditable) {
      element.textContent = value;
      triggerFrameworkEvents(element);
      return true;
    }

    setNativeValue(element, value);
    triggerFrameworkEvents(element);
    return true;
  }

  async function fillCurrentForm() {
    const scanner = getScanner();
    const matcher = getMatcher();

    if (!scanner || !matcher) {
      throw new Error("Autofill engine is not ready yet.");
    }

    const profile = await getStoredProfile();
    const fieldsToMatch = profile.fields || [];
    const scannedFields = scanner.scanDocument(document);
    const matches = matcher.matchFields(scannedFields, fieldsToMatch);

    let filledCount = 0;
    const filledFields = [];

    for (const match of matches) {
      if (!match.bestMatch) {
        continue;
      }

      const target = match.fieldMetadata.element;

      if (!target) {
        continue;
      }

      const filled = fillElement(target, match.bestMatch.value);
      if (filled) {
        filledCount += 1;
        filledFields.push({
          name: match.bestMatch.fieldName,
          score: match.bestMatch.score,
          matchedKeyword: match.bestMatch.matchedKeyword
        });
      }
    }

    return {
      scannedCount: scannedFields.length,
      filledCount,
      filledFields
    };
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "SMART_FORM_AUTOFILL_FILL_CURRENT_FORM") {
      fillCurrentForm()
        .then((result) => sendResponse({ ok: true, ...result }))
        .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      return true;
    }

    if (message?.type === "SMART_FORM_AUTOFILL_SCAN_CURRENT_FORM") {
      try {
        const scanner = getScanner();
        const scannedFields = scanner && scanner.scanDocument ? scanner.scanDocument(document) : [];
        sendResponse({
          ok: true,
          scannedCount: scannedFields.length,
          scannedFields: scannedFields.map(({ element, ...metadata }) => metadata)
        });
      } catch (error) {
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
      }
      return true;
    }

    return false;
  });

  globalThis.SmartFormAutofillAutofill = {
    fillCurrentForm,
    fillElement,
    triggerFrameworkEvents,
    setNativeValue,
    isFillableElement
  };
})();
