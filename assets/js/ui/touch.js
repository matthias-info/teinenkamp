// App-like touch behaviour for iOS Safari.
// `touch-action: manipulation` is not applied to double taps on plain text there, so the second tap
// of a quick double tap is cancelled explicitly. Input fields keep their normal double-tap behaviour.
const DOUBLE_TAP_MS = 350;
const EDITABLE = "input, textarea, select, [contenteditable]";

export function initTouchBehaviour() {
  let lastTouchEnd = 0;
  document.addEventListener("touchend", event => {
    const now = Date.now();
    if (now - lastTouchEnd < DOUBLE_TAP_MS && !event.target.closest?.(EDITABLE)) event.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
}
