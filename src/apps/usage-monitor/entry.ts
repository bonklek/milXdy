import type { MilxdyContentAppContext } from "../../platform/app-sdk/app-platform";
import * as usageMonitor from "./content";

export function boot(context: MilxdyContentAppContext): Promise<void> {
  return usageMonitor.boot(context);
}

export function enable(): Promise<void> {
  return usageMonitor.enable();
}

export function disable(): Promise<void> {
  return usageMonitor.disable();
}

export function open(): void {
  usageMonitor.open();
}

export function close(): void {
  usageMonitor.close();
}

export function dispose(): Promise<void> {
  return usageMonitor.dispose();
}
