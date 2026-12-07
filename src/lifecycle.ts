type ShutdownTask = () => Promise<unknown> | unknown;

const tasks: ShutdownTask[] = [];
let shuttingDown = false;

/** Registers cleanup to run on shutdown. Tasks run in reverse order. */
export function onShutdown(task: ShutdownTask): void {
  tasks.push(task);
}

/**
 * Runs the cleanup tasks, then exits. A second call (e.g. pressing Ctrl+C
 * twice) exits immediately.
 */
export async function shutdown(code = 0): Promise<never> {
  if (shuttingDown) process.exit(code);
  shuttingDown = true;

  for (const task of [...tasks].reverse()) {
    try {
      await task();
    } catch (error) {
      console.error("Shutdown task failed:", error);
    }
  }
  process.exit(code);
}
