export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    (await import("./lib/server/push/scheduler")).startPushScheduler();
    (await import("./lib/server/endute/scheduler")).startEnduteScheduler();
  }
}
