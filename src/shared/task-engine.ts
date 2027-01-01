export type FleetTaskStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface FleetTaskSnapshot {
  id: string;
  label: string;
  status: FleetTaskStatus;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
}

interface InternalTask {
  snapshot: FleetTaskSnapshot;
  execute: (signal: AbortSignal) => Promise<void>;
  controller?: AbortController;
  resourceKey?: string;
}

/**
 * Small in-process task engine for operator-approved device maintenance jobs.
 * It deliberately accepts an explicit executor rather than arbitrary shell input.
 */
export class FleetTaskEngine {
  private readonly tasks = new Map<string, InternalTask>();
  private readonly queue: string[] = [];
  private active = 0;
  private sequence = 0;
  private readonly lockedResources = new Set<string>();

  constructor(
    private readonly concurrency = 3,
    private readonly maxQueued = 500,
    private readonly maxRetained = 1_000,
    private readonly onChange?: (tasks: FleetTaskSnapshot[]) => void,
    private readonly taskTimeoutMs = 60_000
  ) {
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 3) {
      throw new Error("Fleet task concurrency must be between 1 and 3.");
    }
    if (!Number.isInteger(maxQueued) || maxQueued < 1 || maxQueued > 10_000) {
      throw new Error("Fleet task queue limit must be between 1 and 10,000.");
    }
    if (!Number.isInteger(maxRetained) || maxRetained < 100 || maxRetained > 10_000) {
      throw new Error("Fleet task history limit must be between 100 and 10,000.");
    }
    if (!Number.isInteger(taskTimeoutMs) || taskTimeoutMs < 10 || taskTimeoutMs > 300_000) {
      throw new Error("Fleet task timeout must be between 10 and 300,000 milliseconds.");
    }
  }

  restore(snapshots: FleetTaskSnapshot[]): void {
    const valid = snapshots.filter((task) => task && typeof task.id === "string" &&
      typeof task.label === "string" && typeof task.createdAt === "string" &&
      ["queued", "running", "completed", "failed", "cancelled"].includes(task.status));
    for (const source of valid.slice(-this.maxRetained)) {
      const snapshot = { ...source };
      if (snapshot.status === "queued" || snapshot.status === "running") {
        snapshot.status = "cancelled";
        snapshot.error = "App closed before this task completed.";
        snapshot.finishedAt = new Date().toISOString();
      }
      this.tasks.set(snapshot.id, { snapshot, execute: async () => undefined });
    }
    this.pruneFinished();
    this.notify();
  }

  enqueue(label: string, execute: (signal: AbortSignal) => Promise<void>, resourceKey?: string): FleetTaskSnapshot {
    const cleanLabel = label.trim().slice(0, 120);
    if (!cleanLabel) throw new Error("A task label is required.");
    if (this.queue.length + this.active >= this.maxQueued) {
      throw new Error("The fleet task queue is full.");
    }

    const id = `fleet-task-${Date.now()}-${++this.sequence}`;
    const snapshot: FleetTaskSnapshot = {
      id,
      label: cleanLabel,
      status: "queued",
      createdAt: new Date().toISOString()
    };
    const cleanResourceKey = resourceKey?.trim().slice(0, 256) || undefined;
    this.tasks.set(id, { snapshot, execute, resourceKey: cleanResourceKey });
    this.queue.push(id);
    this.pruneFinished();
    this.pump();
    this.notify();
    return { ...snapshot };
  }

  cancel(id: string): boolean {
    const task = this.tasks.get(id);
    if (!task || ["completed", "failed", "cancelled"].includes(task.snapshot.status)) return false;

    if (task.snapshot.status === "queued") {
      const index = this.queue.indexOf(id);
      if (index >= 0) this.queue.splice(index, 1);
      task.snapshot.status = "cancelled";
      task.snapshot.finishedAt = new Date().toISOString();
      this.pruneFinished();
      this.notify();
      return true;
    }

    task.controller?.abort();
    task.snapshot.status = "cancelled";
    task.snapshot.finishedAt = new Date().toISOString();
    this.notify();
    return true;
  }

  list(): FleetTaskSnapshot[] {
    return Array.from(this.tasks.values(), ({ snapshot }) => ({ ...snapshot }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private notify(): void {
    try { this.onChange?.(this.list()); } catch { /* Persistence failure must not stop device work. */ }
  }

  private pruneFinished(): void {
    const terminal = Array.from(this.tasks.values()).filter(({ snapshot }) =>
      ["completed", "failed", "cancelled"].includes(snapshot.status));
    let excess = this.tasks.size - this.maxRetained;
    for (const task of terminal) {
      if (excess <= 0) break;
      this.tasks.delete(task.snapshot.id);
      excess--;
    }
  }

  private pump(): void {
    while (this.active < this.concurrency && this.queue.length > 0) {
      const runnableIndex = this.queue.findIndex((queuedId) => {
        const queuedTask = this.tasks.get(queuedId);
        return Boolean(queuedTask && (!queuedTask.resourceKey || !this.lockedResources.has(queuedTask.resourceKey)));
      });
      if (runnableIndex < 0) break;
      const [id] = this.queue.splice(runnableIndex, 1);
      if (!id) continue;
      const task = this.tasks.get(id);
      if (!task || task.snapshot.status !== "queued") continue;
      this.active++;
      if (task.resourceKey) this.lockedResources.add(task.resourceKey);
      const controller = new AbortController();
      task.controller = controller;
      task.snapshot.status = "running";
      task.snapshot.startedAt = new Date().toISOString();
      const timeout = setTimeout(() => {
        if (task.snapshot.status !== "running") return;
        task.snapshot.status = "failed";
        task.snapshot.error = `Task timed out after ${this.taskTimeoutMs} ms.`;
        task.snapshot.finishedAt = new Date().toISOString();
        controller.abort();
        this.notify();
      }, this.taskTimeoutMs);

      void task.execute(controller.signal)
        .then(() => {
          if (task.snapshot.status === "running") task.snapshot.status = "completed";
        })
        .catch((error: unknown) => {
          if (task.snapshot.status !== "cancelled") {
            task.snapshot.status = "failed";
            task.snapshot.error = error instanceof Error ? error.message.slice(0, 300) : "Task failed.";
          }
        })
        .finally(() => {
          clearTimeout(timeout);
          if (task.snapshot.status !== "cancelled" && !task.snapshot.finishedAt) task.snapshot.finishedAt = new Date().toISOString();
          this.active--;
          if (task.resourceKey) this.lockedResources.delete(task.resourceKey);
          this.pruneFinished();
          this.notify();
          this.pump();
        });
    }
  }
}
