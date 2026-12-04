import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getMessaging,
  getToken,
  deleteToken,
  onMessage,
  isSupported
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js";

const AUTHORIZED_EMAIL = "starexteriorworks@gmail.com";
const TOKEN_STORAGE_KEY = "star_admin_fcm_token";
const STATUS_OPTIONS = ["New", "Contacted", "In Progress", "Completed"];

const fbRoot = window.STAR_FIREBASE_CONFIG || {};
const fbConfig = fbRoot.firebaseConfig || {};
const vapidKey = (fbRoot.vapidKey || "").trim();

const authPill = document.getElementById("auth-pill");
const settingsToggleBtn = document.getElementById("settings-toggle-btn");
const settingsPanel = document.getElementById("settings-panel");
const iosBanner = document.getElementById("ios-install-banner");
const configWarning = document.getElementById("config-warning-banner");
const viewSignedOut = document.getElementById("view-signed-out");
const viewSignedIn = document.getElementById("view-signed-in");
const adminEmailEl = document.getElementById("admin-email");
const permStatusEl = document.getElementById("perm-status");
const regStatusEl = document.getElementById("reg-status");
const deviceLabelInput = document.getElementById("device-label-input");
const statusEl = document.getElementById("admin-status");

const signInBtn = document.getElementById("google-signin-btn");
const signOutBtn = document.getElementById("signout-btn");
const enableBtn = document.getElementById("enable-push-btn");
const renewBtn = document.getElementById("renew-token-btn");
const testBtn = document.getElementById("test-push-btn");
const removeBtn = document.getElementById("remove-device-btn");

const countTotal = document.getElementById("count-total");
const countNew = document.getElementById("count-new");
const countContacted = document.getElementById("count-contacted");
const countCompleted = document.getElementById("count-completed");
const searchInput = document.getElementById("search-input");
const refreshBtn = document.getElementById("refresh-btn");
const filterBtns = Array.from(document.querySelectorAll(".filter-pill"));
const lastSyncEl = document.getElementById("last-sync");
const listEl = document.getElementById("enquiries-list");

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showStatus(msg, type = "") {
  statusEl.hidden = false;
  statusEl.className = "admin-status" + (type ? ` is-${type}` : "");
  statusEl.textContent = msg;
}

const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
if (isIos && !isStandalone && iosBanner) {
  iosBanner.hidden = false;
}

const isConfigReady = Boolean(fbConfig.apiKey && fbConfig.projectId && fbConfig.messagingSenderId && fbConfig.appId && vapidKey);
if (!isConfigReady && configWarning) {
  configWarning.hidden = false;
}

if (!isConfigReady) {
  if (signInBtn) signInBtn.disabled = true;
} else {
  const app = initializeApp(fbConfig);
  const auth = getAuth(app);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  let messaging = null;
  let currentUser = null;
  let swReg = null;
  let allEnquiries = [];
  let activeFilter = "All";
  let autoRefreshTimer = null;
  let highlightId = new URLSearchParams(window.location.search).get("enquiryId") || "";

  function detectPlatform() {
    if (isIos) return isStandalone ? "ios-pwa" : "ios-safari";
    if (/android/i.test(navigator.userAgent)) return "android";
    return "desktop";
  }

  function updateUIState() {
    const perm = "Notification" in window ? Notification.permission : "unsupported";
    if (permStatusEl) permStatusEl.textContent = perm;
    const savedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (regStatusEl) {
      regStatusEl.textContent = savedToken ? `Registered (${savedToken.slice(0, 12)}...)` : "Not registered";
    }
    const hasToken = Boolean(savedToken);
    if (renewBtn) renewBtn.disabled = !hasToken;
    if (testBtn) testBtn.disabled = !hasToken;
    if (removeBtn) removeBtn.disabled = !hasToken;
  }

  async function callAdminApi(endpoint, method = "POST", body = null) {
    if (!currentUser) throw new Error("Not signed in.");
    const idToken = await currentUser.getIdToken();
    const opts = {
      method,
      headers: { "Authorization": `Bearer ${idToken}` }
    };
    if (body !== null) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(endpoint, opts);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.success !== true) {
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    return data;
  }

  function formatDateTime(iso, fallbackIst = "") {
    if (!iso) return fallbackIst || "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return fallbackIst || String(iso);
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true
    }).formatToParts(d);
    const map = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }
    const dayPeriod = (map.dayPeriod || "").toUpperCase();
    return `${map.day} ${map.month} ${map.year}, ${map.hour}:${map.minute}:${map.second} ${dayPeriod} IST`.trim();
  }

  function updateCounters() {
    const counts = { total: allEnquiries.length, New: 0, Contacted: 0, Completed: 0 };
    for (const item of allEnquiries) {
      if (item.status === "New") counts.New += 1;
      else if (item.status === "Contacted") counts.Contacted += 1;
      else if (item.status === "Completed") counts.Completed += 1;
    }
    countTotal.textContent = String(counts.total);
    countNew.textContent = String(counts.New);
    countContacted.textContent = String(counts.Contacted);
    countCompleted.textContent = String(counts.Completed);
  }

  function renderEnquiries() {
    const query = (searchInput.value || "").trim().toLowerCase();
    const filtered = allEnquiries.filter((item) => {
      if (activeFilter !== "All" && item.status !== activeFilter) return false;
      if (!query) return true;
      const hay = `${item.name} ${item.mobile} ${item.location} ${item.purpose} ${item.enquiryId}`.toLowerCase();
      return hay.includes(query);
    });

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state">No enquiries match the current filter.</div>`;
      return;
    }

    listEl.innerHTML = filtered.map((item) => {
      const cleanDigits = String(item.mobile || "").replace(/\D/g, "");
      const waDigits = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
      const telHref = cleanDigits ? `tel:+${waDigits}` : "#";
      const waMsg = encodeURIComponent(`Hello ${item.name}, thank you for contacting Star Exteriors regarding ${item.purpose}.`);
      const waHref = waDigits ? `https://wa.me/${waDigits}?text=${waMsg}` : "#";
      const isHighlighted = highlightId && item.enquiryId === highlightId;

      return `
        <article class="enquiry-card ${isHighlighted ? "is-highlighted" : ""}" data-enquiry-id="${escapeHtml(item.enquiryId)}">
          <div class="card-top">
            <div>
              <h3 class="card-name">${escapeHtml(item.name)}</h3>
              <div class="card-id">${escapeHtml(item.enquiryId)}</div>
            </div>
            <div class="card-date">${escapeHtml(formatDateTime(item.date, item.submittedAtIst))}</div>
          </div>

          <div class="card-details">
            <div class="card-field"><strong>Mobile</strong><span>${escapeHtml(item.mobile)}</span></div>
            <div class="card-field"><strong>Location</strong><span>${escapeHtml(item.location)}</span></div>
            <div class="card-field"><strong>Purpose of Work</strong><span>${escapeHtml(item.purpose)}</span></div>
            <div class="card-field"><strong>Status</strong><span>${escapeHtml(item.status)}</span></div>
          </div>

          ${item.details ? `<p class="card-notes">${escapeHtml(item.details)}</p>` : ""}

          <div class="card-actions">
            <a class="action-link is-call" href="${telHref}">Call</a>
            <a class="action-link" target="_blank" rel="noopener noreferrer" href="${waHref}">WhatsApp</a>
            <select class="status-select" aria-label="Update status for ${escapeHtml(item.name)}" data-id="${escapeHtml(item.enquiryId)}">
              ${STATUS_OPTIONS.map((opt) => `<option value="${opt}" ${item.status === opt ? "selected" : ""}>${opt}</option>`).join("")}
            </select>
          </div>
        </article>
      `;
    }).join("");

    if (highlightId) {
      const targetCard = listEl.querySelector(`.enquiry-card[data-enquiry-id="${CSS.escape(highlightId)}"]`);
      if (targetCard) {
        targetCard.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }

  let hasSynced = false;

  async function fetchEnquiries(silent = false) {
    if (!currentUser) return;
    if (!silent) lastSyncEl.textContent = "Refreshing...";
    try {
      const data = await callAdminApi("/api/admin/enquiries", "GET");
      allEnquiries = (Array.isArray(data.enquiries) ? data.enquiries : []).slice().sort((a, b) => {
        const ta = a && a.date ? new Date(a.date).getTime() : 0;
        const tb = b && b.date ? new Date(b.date).getTime() : 0;
        return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
      });
      hasSynced = true;
      updateCounters();
      renderEnquiries();
      lastSyncEl.textContent = `Updated ${new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
    } catch (err) {
      const message = err.message || "Failed to load enquiries.";
      lastSyncEl.textContent = "Sync failed";
      if (!hasSynced) {
        countTotal.textContent = "—";
        countNew.textContent = "—";
        countContacted.textContent = "—";
        countCompleted.textContent = "—";
        listEl.innerHTML = `
          <div class="empty-state">
            <strong>Unable to sync enquiries</strong>
            <p style="margin: 0.45rem 0 0.85rem;">${escapeHtml(message)}</p>
            <button type="button" class="btn btn-secondary retry-sync-btn" style="max-width: 180px; margin: 0 auto;">Retry Sync</button>
          </div>
        `;
      }
      if (!hasSynced || !silent) showStatus(message, "error");
    }
  }

  listEl.addEventListener("click", (e) => {
    if (e.target.closest(".retry-sync-btn")) {
      fetchEnquiries(false);
    }
  });

  listEl.addEventListener("change", async (e) => {
    const sel = e.target.closest(".status-select");
    if (!sel) return;
    const enquiryId = sel.dataset.id;
    const newStatus = sel.value;
    sel.disabled = true;
    try {
      await callAdminApi("/api/admin/enquiry-status", "POST", { enquiryId, status: newStatus });
      const target = allEnquiries.find((x) => x.enquiryId === enquiryId);
      if (target) target.status = newStatus;
      updateCounters();
      renderEnquiries();
      showStatus(`Updated ${enquiryId} to ${newStatus}.`, "success");
    } catch (err) {
      showStatus(err.message || "Failed to update status.", "error");
      fetchEnquiries(true);
    }
  });

  async function ensureMessaging() {
    const supported = await isSupported();
    if (!supported) {
      throw new Error("Push notifications are not supported in this browser mode.");
    }
    if (!swReg) {
      swReg = await navigator.serviceWorker.register("/admin/firebase-messaging-sw.js", { scope: "/admin/" });
    }
    if (!messaging) {
      messaging = getMessaging(app);
      onMessage(messaging, (payload) => {
        if (payload && payload.data && payload.data.enquiryId) {
          highlightId = payload.data.enquiryId;
        }
        showStatus("New customer enquiry received.", "success");
        fetchEnquiries(true);
      });
    }
    return messaging;
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data && event.data.type === "OPEN_ENQUIRY" && event.data.enquiryId) {
        highlightId = event.data.enquiryId;
        fetchEnquiries(true);
      }
    });
  }

  async function registerDevice(forceRenew = false) {
    enableBtn.disabled = true;
    try {
      const m = await ensureMessaging();
      const permission = await Notification.requestPermission();
      updateUIState();
      if (permission !== "granted") {
        throw new Error("Notification permission was not granted.");
      }
      if (forceRenew) {
        try { await deleteToken(m); } catch {}
      }
      const token = await getToken(m, { vapidKey, serviceWorkerRegistration: swReg });
      if (!token) throw new Error("Could not obtain FCM registration token.");

      await callAdminApi("/api/admin/register-token", "POST", {
        token,
        platform: detectPlatform(),
        deviceLabel: (deviceLabelInput.value || detectPlatform()).trim()
      });

      localStorage.setItem(TOKEN_STORAGE_KEY, token);
      updateUIState();
      showStatus("Device registered for Star Exteriors enquiry notifications.", "success");
    } catch (err) {
      showStatus(err.message || "Failed to enable notifications.", "error");
    } finally {
      enableBtn.disabled = false;
    }
  }

  onAuthStateChanged(auth, async (user) => {
    if (user && (user.email || "").toLowerCase() !== AUTHORIZED_EMAIL) {
      await signOut(auth);
      currentUser = null;
      showStatus("Access denied. Only starexteriorworks@gmail.com is authorized.", "error");
      return;
    }

    currentUser = user;
    if (autoRefreshTimer) clearInterval(autoRefreshTimer);

    if (user) {
      authPill.textContent = "AUTHORIZED";
      authPill.className = "status-pill is-ok";
      settingsToggleBtn.hidden = false;
      viewSignedOut.hidden = true;
      viewSignedIn.hidden = false;
      adminEmailEl.textContent = user.email;
      updateUIState();
      fetchEnquiries(false);
      autoRefreshTimer = setInterval(() => fetchEnquiries(true), 30000);
    } else {
      authPill.textContent = "SIGNED OUT";
      authPill.className = "status-pill is-muted";
      settingsToggleBtn.hidden = true;
      viewSignedOut.hidden = false;
      viewSignedIn.hidden = true;
    }
  });

  settingsToggleBtn.addEventListener("click", () => {
    const isOpen = !settingsPanel.hidden;
    settingsPanel.hidden = isOpen;
    settingsToggleBtn.setAttribute("aria-expanded", String(!isOpen));
  });

  searchInput.addEventListener("input", renderEnquiries);
  refreshBtn.addEventListener("click", () => fetchEnquiries(false));

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      filterBtns.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      activeFilter = btn.dataset.filter || "All";
      renderEnquiries();
    });
  });

  signInBtn.addEventListener("click", async () => {
    try { await signInWithPopup(auth, provider); } catch (err) { showStatus(err.message || "Sign-in failed.", "error"); }
  });

  signOutBtn.addEventListener("click", async () => {
    await signOut(auth);
    showStatus("Signed out.", "");
  });

  enableBtn.addEventListener("click", () => registerDevice(false));
  renewBtn.addEventListener("click", () => registerDevice(true));

  testBtn.addEventListener("click", async () => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return;
    testBtn.disabled = true;
    try {
      await callAdminApi("/api/admin/test-notification", "POST", { token });
      showStatus("Authorized test notification triggered.", "success");
    } catch (err) {
      showStatus(err.message || "Test notification failed.", "error");
    } finally {
      testBtn.disabled = false;
    }
  });

  removeBtn.addEventListener("click", async () => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return;
    removeBtn.disabled = true;
    try {
      await callAdminApi("/api/admin/unregister-token", "POST", { token });
      if (messaging) { try { await deleteToken(messaging); } catch {} }
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      updateUIState();
      showStatus("Device removed from notifications.", "success");
    } catch (err) {
      showStatus(err.message || "Failed to remove device.", "error");
    } finally {
      updateUIState();
    }
  });
}
