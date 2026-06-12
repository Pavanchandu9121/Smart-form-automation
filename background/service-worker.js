import { ensureProfile } from "../storage/profileManager.js";

chrome.runtime.onInstalled.addListener(async (details) => {
  await ensureProfile();

  if (details.reason === "install") {
    console.info("Smart Form Autofill installed with an empty local profile.");
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "SMART_FORM_AUTOFILL_OPEN_SETTINGS") {
    chrome.runtime.openOptionsPage()
      .then(() => {
        sendResponse({ ok: true });
      })
      .catch((error) => {
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
      });
    return true;
  }

  if (message?.type === "SMART_FORM_AUTOFILL_PING") {
    sendResponse({ ok: true, alive: true });
    return false;
  }

  return false;
});
