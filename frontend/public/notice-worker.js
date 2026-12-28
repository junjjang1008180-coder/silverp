// Only foreground test notifications; no caching or background tracking.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((tabs) => {
        const app = tabs.find((tab) => tab.url.startsWith(self.registration.scope));
        return app ? app.focus() : self.clients.openWindow(self.registration.scope);
      }),
  );
});
