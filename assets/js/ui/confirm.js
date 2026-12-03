// Confirmation dialog in the style of the page (replaces the browser's native confirm()).
import { escapeHtml } from "../lib/format.js";

/**
 * Asks the user to confirm an action.
 * @returns {Promise<boolean>} true if confirmed, false if cancelled (button, Escape or click on the backdrop)
 */
export function confirmDialog({ title, message, confirmLabel = "OK", cancelLabel = "Abbrechen", danger = false }) {
  return new Promise(resolve => {
    const dialog = document.createElement("dialog");
    dialog.className = "confirm";
    dialog.innerHTML = `
      <form method="dialog">
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(message)}</p>
        <div class="actions">
          <button type="submit" value="cancel" autofocus>${escapeHtml(cancelLabel)}</button>
          <button type="submit" value="ok" class="${danger ? "danger" : "primary"}">${escapeHtml(confirmLabel)}</button>
        </div>
      </form>`;
    // A click on the dark backdrop (the dialog element itself) cancels
    dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close("cancel"); });
    dialog.addEventListener("close", () => {
      const confirmed = dialog.returnValue === "ok";
      dialog.remove();
      resolve(confirmed);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
