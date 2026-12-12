(() => {
  const host = globalThis.__MILXDY_PAGE_CONTEXT_ACTION__;
  if (host?.appId !== "dev-note" || host.actionId !== "show-note") return;
  const note = document.createElement("div");
  note.setAttribute("role", "status");
  note.textContent = "Developer note opened by the page context menu.";
  Object.assign(note.style, {
    position: "fixed", bottom: "16px", right: "16px", zIndex: "2147483647",
    background: "#202124", color: "white", padding: "12px", borderRadius: "8px"
  });
  document.body.append(note);
  setTimeout(() => note.remove(), 5000);
})();
