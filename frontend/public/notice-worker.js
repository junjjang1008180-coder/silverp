// Only foreground test notifications; no caching or background tracking.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((tabs) => {
        const app = tabs.find((tab) => new URL(tab.url).pathname === "/");
        return app ? app.focus() : self.clients.openWindow("/");
      }),
  );
});
