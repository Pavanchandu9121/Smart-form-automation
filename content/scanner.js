(() => {
  const TAGS = "input, textarea, select, [contenteditable='true']";

  function normalizeText(value) {
    return String(value == null ? "" : value)
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isVisibleElement(element) {
    const style = window.getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  }

  function getLabelText(element) {
    const labelParts = [];

    if (typeof element.labels !== "undefined" && element.labels) {
      for (const label of Array.from(element.labels)) {
        labelParts.push(label.textContent ?? "");
        labelParts.push(label.textContent || "");
      }
    }

    const directLabel = element.closest("label");
    if (directLabel) {
      labelParts.push(directLabel.textContent || "");
    }

    const ariaLabelledBy = element.getAttribute("aria-labelledby");
    if (ariaLabelledBy) {
      for (const id of ariaLabelledBy.split(/\s+/).filter(Boolean)) {
        const target = document.getElementById(id);
        if (target) {
          labelParts.push(target.textContent || "");
        }
      }
    }

    return labelParts.map((entry) => entry.trim()).filter(Boolean).join(" ");
  }

  function getAssociatedText(element) {
    const nearbyParts = [];
    const parent = element.parentElement;

    if (parent) {
      const parentText = String(parent.textContent || "").replace(String(element.value || ""), " ").trim();
      if (parentText) {
        nearbyParts.push(parentText);
      }
    }

    const container = element.closest("fieldset, .field, .form-group, .form-control, .input-group, .row, .col, li, td, th");
    if (container) {
      const containerClone = container.cloneNode(true);
      const elementClone = containerClone.querySelector(element.tagName.toLowerCase());
      if (elementClone) {
        elementClone.remove();
      }
      const containerText = String(containerClone.textContent || "").trim();
      if (containerText) {
        nearbyParts.push(containerText);
      }
    }

    const previous = element.previousElementSibling;
    if (previous && previous.textContent) {
      nearbyParts.push(previous.textContent);
    }

    return nearbyParts.map((entry) => entry.trim()).filter(Boolean).join(" ");
  }

  function getFieldMetadata(element, index) {
    const tagName = element.tagName.toLowerCase();
    return {
      element,
      id: element.id || "",
      index,
      tagName,
      type: element.type || "",
      name: element.getAttribute("name") || "",
      placeholder: element.getAttribute("placeholder") || "",
      ariaLabel: element.getAttribute("aria-label") || "",
      autocomplete: element.getAttribute("autocomplete") || "",
      labelText: getLabelText(element),
      associatedText: getAssociatedText(element),
      title: element.getAttribute("title") || "",
      value: typeof element.value === "string" ? element.value : ""
    };
  }

  function scanDocument(root = document) {
    const elements = Array.from(root.querySelectorAll(TAGS));
    return elements
      .filter((element) => {
        if (!(element instanceof HTMLElement)) {
          return false;
        }

        if (element.matches("input[type='hidden'], input[type='submit'], input[type='button'], input[type='reset'], input[type='image'], input[type='file']")) {
          return false;
        }

        return isVisibleElement(element) || element.hasAttribute("contenteditable");
      })
      .map((element, index) => getFieldMetadata(element, index));
  }

  globalThis.SmartFormAutofillScanner = {
    scanDocument,
    getFieldMetadata,
    getLabelText,
    getAssociatedText,
    normalizeText
  };
})();
