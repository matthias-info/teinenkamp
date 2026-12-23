// Installs the offline copy (sw.js), shows the loaded version and tells the user when a newer release has been deployed.
// The page itself may be cached for a few minutes by the host; version.json is always fetched fresh.

const loadedVersion = document.querySelector('meta[name="app-version"]')?.content;

async function latestVersion() {
  try {
    const response = await fetch("version.json", { cache: "no-store" });
    return (await response.json()).version;
  } catch {
    return null;   // offline: nothing to report
  }
}

function showBanner(latest) {
  if (document.getElementById("update-banner")) return;
  const banner = document.createElement("div");
  banner.id = "update-banner";
  banner.className = "update-banner";
  banner.setAttribute("role", "status");
  banner.innerHTML = `<span>Neue Version verfügbar.</span><button type="button" class="primary">Neu laden</button>`;
  // A changed query string bypasses the cached copy of the page itself
  banner.querySelector("button").addEventListener("click", () => {
    location.replace(`${location.pathname}?v=${encodeURIComponent(latest)}`);
  });
  document.body.append(banner);
}

/** Offline copy of this version; without service worker support the app simply stays online-only. */
function registerOfflineCopy() {
  navigator.serviceWorker?.register(`sw.js?v=${encodeURIComponent(loadedVersion)}`).catch(() => {});
}

export function initUpdateCheck() {
  if (!loadedVersion) return;
  registerOfflineCopy();
  const label = document.getElementById("app-version");
  if (label) label.textContent = "Version " + loadedVersion.split("-")[0];
  const check = async () => {
    const latest = await latestVersion();
    if (latest && latest !== loadedVersion) showBanner(latest);
  };
  check();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
}
