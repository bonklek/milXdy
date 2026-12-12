import { budgetForPerformanceMode, type PerformanceMode } from "../../platform/settings/performance-mode";

export function performanceModeSummary(mode: PerformanceMode): string {
  const budget = budgetForPerformanceMode(mode);
  const preload = budget.idlePreloadDelayMs === null
    ? "no idle preload"
    : `idle preload after ${Math.round(budget.idlePreloadDelayMs / 1000)}s`;
  const safety = budget.safetyScanIntervalMs === null
    ? "no safety scans"
    : `safety scan ${Math.round(budget.safetyScanIntervalMs / 1000)}s`;
  const diagnostics = budget.diagnostics ? ", diagnostics on" : "";
  const label = mode === "fast"
    ? "Fast keeps X responsive"
    : mode === "balanced"
      ? "Balanced is the default"
      : mode === "full"
        ? "Full warms more apps"
        : "Developer records extra diagnostics";
  return `${label}: ${budget.maxIdleTasksPerFrame} idle tasks/frame, ${budget.networkConcurrency} network slots, ${preload}, ${safety}${diagnostics}.`;
}
