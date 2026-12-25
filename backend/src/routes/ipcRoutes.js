export function registerRoutes(ipc, controller) {
  ipc.handle("oficina:invoke", (_event, action, payload) =>
    controller.invoke(action, payload),
  );
}
