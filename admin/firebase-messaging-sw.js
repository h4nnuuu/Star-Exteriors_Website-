/* Scoped strictly to /admin/ — never interferes with public website */
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");
importScripts("/admin/firebase-config.js");

const cfg = self.STAR_FIREBASE_CONFIG && self.STAR_FIREBASE_CONFIG.firebaseConfig;
if (cfg && cfg.apiKey && cfg.projectId && cfg.messagingSenderId && cfg.appId) {
  firebase.initializeApp(cfg);
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    // Privacy-safe lock-screen notification: no customer PII
    const enquiryId = (payload && payload.data && payload.data.enquiryId) ? String(payload.data.enquiryId) : "";
    const submittedTime = (payload && payload.data && payload.data.submittedTime) ? String(payload.data.submittedTime) : "";
    const targetUrl = enquiryId
      ? `/admin/notifications?enquiryId=${encodeURIComponent(enquiryId)}`
      : "/admin/notifications";
    const bodyText = submittedTime
      ? `A new customer enquiry arrived at ${submittedTime}. Open Admin to view.`
      : "A new customer enquiry was received. Open Admin to view.";

    self.registration.showNotification("Star Exteriors — New Enquiry", {
      body: bodyText,
      icon: "/assets/icons/icon-192.png",
      badge: "/assets/icons/icon-192.png",
      tag: enquiryId ? `star-enquiry-${enquiryId}` : "star-exteriors-enquiry",
      data: { url: targetUrl, enquiryId }
    });
  });
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || "/admin/notifications";
  const enquiryId = data.enquiryId || "";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.includes("/admin/notifications") && "focus" in client) {
          if (enquiryId) {
            client.postMessage({ type: "OPEN_ENQUIRY", enquiryId });
          }
          return client.focus();
        }
      }
      return clients.openWindow(targetUrl);
    })
  );
});
