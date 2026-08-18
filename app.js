const APP_VERSION = "1.1.2";
const STORAGE_ENDPOINT = "roster.endpoint";
const STORAGE_TOKEN = "roster.token";
const STORAGE_SNAPSHOT = "roster.snapshot";

let allProfiles = [];
let currentSnapshot = null;

const refreshButton = document.getElementById("refreshButton");
const installButton = document.getElementById("installButton");
const installStatus = document.getElementById("installStatus");
const settingsButton = document.getElementById("settingsButton");
const settingsPanel = document.getElementById("settingsPanel");
const endpointInput = document.getElementById("endpointInput");
const tokenInput = document.getElementById("tokenInput");
const saveSettingsButton = document.getElementById("saveSettingsButton");
const clearSettingsButton = document.getElementById("clearSettingsButton");

const grid = document.getElementById("grid");
const emptyState = document.getElementById("emptyState");
const statusText = document.getElementById("statusText");
const updatedText = document.getElementById("updatedText");
const offlineText = document.getElementById("offlineText");
const countText = document.getElementById("countText");
const siteStatus = document.getElementById("siteStatus");
const searchInput = document.getElementById("searchInput");
const sourceFilter = document.getElementById("sourceFilter");
const locationFilter = document.getElementById("locationFilter");
const sortSelect = document.getElementById("sortSelect");
const profileTemplate = document.getElementById("profileTemplate");

function money(value) {
  if (value === null || value === undefined || value === "") return "—";
  return `$${value}`;
}

function makeChip(text, className = "chip") {
  const el = document.createElement("span");
  el.className = className;
  el.textContent = text;
  return el;
}

function canonicalEndpoint(value) {
  return (value || "").trim();
}


let deferredInstallPrompt = null;

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
}

function setInstallStatus(text) {
  if (installStatus) installStatus.textContent = `Install status: ${text}`;
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  installButton.hidden = false;
  setInstallStatus("available — tap Install App");
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  installButton.hidden = true;
  setInstallStatus("installed");
});

async function triggerInstall() {
  if (!deferredInstallPrompt) {
    setInstallStatus("browser is not currently offering an install prompt");
    return;
  }

  await deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;

  setInstallStatus(
    choice.outcome === "accepted" ? "install accepted" : "install dismissed"
  );

  deferredInstallPrompt = null;
  installButton.hidden = true;
}

function diagnoseInstallability() {
  if (isStandalone()) {
    installButton.hidden = true;
    setInstallStatus("already running as an installed app");
    return;
  }

  setTimeout(() => {
    if (isStandalone()) {
      setInstallStatus("already installed");
    } else if (deferredInstallPrompt) {
      setInstallStatus("available — tap Install App");
    } else {
      setInstallStatus("not offered by this browser yet");
    }
  }, 3500);
}

function loadSettings() {
  endpointInput.value = localStorage.getItem(STORAGE_ENDPOINT) || "";
  tokenInput.value = localStorage.getItem(STORAGE_TOKEN) || "";
}

function saveSettings() {
  const endpoint = canonicalEndpoint(endpointInput.value);
  const token = tokenInput.value.trim();

  if (!endpoint || !token) {
    alert("Enter both the Apps Script URL and access token.");
    return;
  }

  localStorage.setItem(STORAGE_ENDPOINT, endpoint);
  localStorage.setItem(STORAGE_TOKEN, token);
  settingsPanel.hidden = true;

  statusText.textContent = "Settings saved";
  updatedText.textContent = "Tap “Refresh latest data”.";
}

function clearSettings() {
  localStorage.removeItem(STORAGE_ENDPOINT);
  localStorage.removeItem(STORAGE_TOKEN);

  endpointInput.value = "";
  tokenInput.value = "";

  settingsPanel.hidden = false;
}

function saveCachedSnapshot(snapshot) {
  try {
    localStorage.setItem(
      STORAGE_SNAPSHOT,
      JSON.stringify(snapshot)
    );
  } catch (error) {
    console.warn("Could not cache snapshot", error);
  }
}

function loadCachedSnapshot() {
  try {
    const raw = localStorage.getItem(STORAGE_SNAPSHOT);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function refreshFilters() {
  const currentSource = sourceFilter.value;
  const currentLocation = locationFilter.value;

  const sources = [...new Set(
    allProfiles.map(p => p.source).filter(Boolean)
  )].sort();

  const locations = [...new Set(
    allProfiles.map(p => p.location).filter(Boolean)
  )].sort();

  sourceFilter.innerHTML = `<option value="">All sources</option>`;

  for (const source of sources) {
    const option = document.createElement("option");
    option.value = source;
    option.textContent = source;
    sourceFilter.appendChild(option);
  }

  locationFilter.innerHTML = `<option value="">All locations</option>`;

  for (const loc of locations) {
    const option = document.createElement("option");
    option.value = loc;
    option.textContent = loc;
    locationFilter.appendChild(option);
  }

  if (sources.includes(currentSource)) {
    sourceFilter.value = currentSource;
  }

  if (locations.includes(currentLocation)) {
    locationFilter.value = currentLocation;
  }
}

function renderSiteStatus(sites = {}) {
  siteStatus.innerHTML = "";

  for (const [key, value] of Object.entries(sites)) {
    const pill = document.createElement("div");

    if (value.ok && value.count > 0) {
      pill.className = "status-pill ok";
      pill.textContent =
        `${key}: ✓ ${value.count} match${value.count === 1 ? "" : "es"}`;
    } else if (value.ok) {
      pill.className = "status-pill zero";
      pill.textContent = `${key}: ✓ 0 matches`;
    } else {
      pill.className = "status-pill fail";
      pill.textContent = `${key}: ⚠ ${value.error || "failed"}`;
    }

    siteStatus.appendChild(pill);
  }
}

function renderProfiles() {
  const query = searchInput.value.trim().toLowerCase();
  const source = sourceFilter.value;
  const location = locationFilter.value;

  let profiles = allProfiles.filter(profile => {
    if (source && profile.source !== source) return false;
    if (location && profile.location !== location) return false;

    if (!query) return true;

    const haystack = [
      profile.name,
      profile.source,
      profile.location,
      ...(profile.services || []),
      ...(profile.video?.labels || [])
    ].filter(Boolean).join(" ").toLowerCase();

    return haystack.includes(query);
  });

  if (sortSelect.value === "price") {
    profiles.sort((a, b) => {
      const pa = a.prices?.["1h"] ?? Number.MAX_SAFE_INTEGER;
      const pb = b.prices?.["1h"] ?? Number.MAX_SAFE_INTEGER;
      return pa - pb;
    });
  } else if (sortSelect.value === "source") {
    profiles.sort((a, b) =>
      (a.source || "").localeCompare(b.source || "") ||
      (a.name || "").localeCompare(b.name || "")
    );
  } else {
    profiles.sort((a, b) =>
      (a.name || "").localeCompare(b.name || "")
    );
  }

  grid.innerHTML = "";

  for (const profile of profiles) {
    const node = profileTemplate.content.cloneNode(true);

    const imageLink = node.querySelector(".image-wrap");
    const img = node.querySelector("img");
    const sourceBadge = node.querySelector(".source-badge");
    const title = node.querySelector("h2");
    const locationEl = node.querySelector(".location");
    const stats = node.querySelector(".stats");
    const prices = node.querySelector(".prices");
    const video = node.querySelector(".video-values");
    const services = node.querySelector(".services");
    const original = node.querySelector(".original-link");

    imageLink.href = profile.url;
    original.href = profile.url;

    sourceBadge.textContent = profile.source || "Unknown";
    title.textContent = profile.name || "Unknown";
    locationEl.textContent = profile.location || "";

    if (profile.photo) {
      img.src = profile.photo;
      img.alt = profile.name || "Profile image";
      img.onerror = () => img.remove();
    } else {
      img.remove();
    }

    const s = profile.stats || {};

    if (s.height_cm) stats.appendChild(makeChip(`${s.height_cm} cm`));
    if (s.weight_kg) stats.appendChild(makeChip(`${s.weight_kg} kg`));
    if (s.cup) stats.appendChild(makeChip(`${s.cup} cup`));
    if (s.age) stats.appendChild(makeChip(`Age ${s.age}`));

    const p = profile.prices || {};

    if (p["1h"]) {
      prices.appendChild(
        makeChip(`${money(p["1h"])} / 1h`, "price-chip")
      );
    }

    if (p["2h"]) {
      prices.appendChild(
        makeChip(`${money(p["2h"])} / 2h`, "price-chip")
      );
    }

    const v = profile.video || {};
    const videoParts = [];

    if (Array.isArray(v.labels)) {
      videoParts.push(...v.labels);
    }

    if (v.no_face !== null && v.no_face !== undefined) {
      videoParts.push(`No face +${money(v.no_face)}`);
    }

    if (v.face !== null && v.face !== undefined) {
      videoParts.push(`Face +${money(v.face)}`);
    }

    if (v.filming !== null && v.filming !== undefined) {
      videoParts.push(`+${money(v.filming)}`);
    }

    video.textContent = videoParts.length
      ? [...new Set(videoParts)].join(" · ")
      : "Matched";

    for (const service of (profile.services || []).slice(0, 12)) {
      services.appendChild(makeChip(service));
    }

    grid.appendChild(node);
  }

  countText.textContent =
    `${profiles.length} profile${profiles.length === 1 ? "" : "s"}`;

  emptyState.hidden = profiles.length > 0;
}

function showSnapshot(snapshot, sourceText) {
  currentSnapshot = snapshot;
  allProfiles = snapshot?.profiles || [];

  refreshFilters();
  renderSiteStatus(snapshot?.sites || {});
  renderProfiles();

  const when = snapshot?.updated
    ? new Date(snapshot.updated)
    : null;

  statusText.textContent = sourceText;

  updatedText.textContent = when
    ? `Data scanned ${when.toLocaleString()}`
    : "Snapshot loaded.";

  offlineText.textContent =
    `App v${APP_VERSION} · Snapshot schema ${snapshot?.schema_version ?? "?"}`;
}

function fetchJsonp(endpoint, token, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const callbackName =
      `__rosterCallback_${Date.now()}_${Math.random().toString(36).slice(2)}`;

    const script = document.createElement("script");

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Timed out waiting for snapshot."));
    }, timeoutMs);

    function cleanup() {
      clearTimeout(timer);
      try {
        delete window[callbackName];
      } catch (e) {
        window[callbackName] = undefined;
      }
      script.remove();
    }

    window[callbackName] = data => {
      cleanup();
      resolve(data);
    };

    const url = new URL(endpoint);

    url.searchParams.set("token", token);
    url.searchParams.set("callback", callbackName);
    url.searchParams.set("_", Date.now().toString());

    script.onerror = () => {
      cleanup();
      reject(new Error("Could not load the snapshot endpoint."));
    };

    script.src = url.toString();
    document.head.appendChild(script);
  });
}

async function refreshLatest() {
  const endpoint = localStorage.getItem(STORAGE_ENDPOINT) || "";
  const token = localStorage.getItem(STORAGE_TOKEN) || "";

  if (!endpoint || !token) {
    settingsPanel.hidden = false;
    statusText.textContent = "Setup required";
    updatedText.textContent =
      "Enter your Google Apps Script endpoint and token.";
    return;
  }

  refreshButton.disabled = true;
  refreshButton.textContent = "Refreshing…";
  statusText.textContent = "Refreshing";
  updatedText.textContent = "Downloading latest snapshot…";

  try {
    const snapshot = await fetchJsonp(endpoint, token);

    if (!snapshot || !Array.isArray(snapshot.profiles)) {
      throw new Error(
        snapshot?.error || "Invalid snapshot returned."
      );
    }

    saveCachedSnapshot(snapshot);
    showSnapshot(snapshot, "Latest snapshot");
    offlineText.textContent += " · Online";

  } catch (error) {
    console.error(error);

    const cached = loadCachedSnapshot();

    if (cached) {
      showSnapshot(cached, "Cached snapshot");
      offlineText.textContent +=
        ` · Could not refresh: ${error.message}`;
    } else {
      statusText.textContent = "Refresh failed";
      updatedText.textContent = error.message;
    }

  } finally {
    refreshButton.disabled = false;
    refreshButton.textContent = "Refresh latest data";
  }
}

installButton.addEventListener("click", triggerInstall);

settingsButton.addEventListener("click", () => {
  settingsPanel.hidden = !settingsPanel.hidden;
});

saveSettingsButton.addEventListener("click", saveSettings);
clearSettingsButton.addEventListener("click", clearSettings);
refreshButton.addEventListener("click", refreshLatest);

searchInput.addEventListener("input", renderProfiles);
sourceFilter.addEventListener("change", renderProfiles);
locationFilter.addEventListener("change", renderProfiles);
sortSelect.addEventListener("change", renderProfiles);

loadSettings();
diagnoseInstallability();

const cached = loadCachedSnapshot();

if (cached) {
  showSnapshot(cached, "Cached snapshot");
  offlineText.textContent += navigator.onLine
    ? " · Ready to refresh"
    : " · Offline";
} else {
  emptyState.hidden = false;

  if (
    !localStorage.getItem(STORAGE_ENDPOINT)
    || !localStorage.getItem(STORAGE_TOKEN)
  ) {
    settingsPanel.hidden = false;
  }
}

// Register PWA service worker.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./service-worker.js?v=1.1.2")
    .then(registration => {
      registration.update().catch(() => {});
    })
    .catch(error => {
      console.warn("Service worker registration failed", error);
    });

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!window.__reloadingForUpdate) {
      window.__reloadingForUpdate = true;
      window.location.reload();
    }
  });
}
