// Runs once per server start (Next 16). Node-only maintenance lives behind the
// runtime check so the edge bundle never imports Prisma.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startMaintenance } = await import("@/lib/maintenance");
  await startMaintenance();
}
