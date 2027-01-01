import { describe, expect, it, vi } from "vitest";
import { FleetTaskEngine } from "./task-engine";

describe("FleetTaskEngine", () => {
  it("runs no more than the configured three workers", async () => {
    const engine = new FleetTaskEngine(3);
    let active = 0;
    let peak = 0;
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    for (let i = 0; i < 7; i++) {
      engine.enqueue("diagnostic " + i, async () => {
        active++;
        peak = Math.max(peak, active);
        await gate;
        active--;
      });
    }
    expect(peak).toBe(3);
    finish();
    await vi.waitFor(() => expect(engine.list().filter((task) => task.status === "completed")).toHaveLength(7));
    expect(peak).toBe(3);
  });

  it("cancels queued work without executing it", () => {
    const engine = new FleetTaskEngine(1);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    engine.enqueue("active", async () => gate);
    const queued = engine.enqueue("queued", async () => { throw new Error("must not run"); });
    expect(engine.cancel(queued.id)).toBe(true);
    expect(engine.list().find((task) => task.id === queued.id)?.status).toBe("cancelled");
    release();
  });

  it("passes an abort signal to running work", async () => {
    const engine = new FleetTaskEngine(1);
    let observedSignal: AbortSignal | undefined;
    const task = engine.enqueue("cancellable", async (signal) => {
      observedSignal = signal;
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    });
    expect(engine.cancel(task.id)).toBe(true);
    expect(observedSignal?.aborted).toBe(true);
  });

  it("rejects unsafe concurrency settings and blank labels", () => {
    expect(() => new FleetTaskEngine(4)).toThrow();
    const engine = new FleetTaskEngine();
    expect(() => engine.enqueue(" ", async () => undefined)).toThrow();
  });
  it("serialises work for the same device while allowing other devices to run", async () => {
    const engine = new FleetTaskEngine(3);
    let activeForDevice = 0;
    let peakForDevice = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const first = engine.enqueue("device A first", async () => {
      activeForDevice++;
      peakForDevice = Math.max(peakForDevice, activeForDevice);
      await gate;
      activeForDevice--;
    }, "device-A");
    engine.enqueue("device A second", async () => {
      activeForDevice++;
      peakForDevice = Math.max(peakForDevice, activeForDevice);
      activeForDevice--;
    }, "device-A");
    const other = engine.enqueue("device B", async () => undefined, "device-B");
    expect(engine.list().find((task) => task.id === first.id)?.status).toBe("running");
    expect(engine.list().find((task) => task.id === other.id)?.status).toBe("running");
    expect(engine.list().find((task) => task.label === "device A second")?.status).toBe("queued");
    release();
    await vi.waitFor(() => expect(engine.list().filter((task) => task.label.startsWith("device A") && task.status === "completed")).toHaveLength(2));
    expect(peakForDevice).toBe(1);
  });

  it("times out a task, aborts its executor, and releases the worker", async () => {
    const engine = new FleetTaskEngine(1, 500, 1_000, undefined, 20);
    let observedAbort = false;
    const timed = engine.enqueue("slow diagnostic", async (signal) => {
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => {
        observedAbort = true;
        resolve();
      }, { once: true }));
    });
    const following = engine.enqueue("next diagnostic", async () => undefined);
    await vi.waitFor(() => expect(engine.list().find((task) => task.id === timed.id)?.status).toBe("failed"));
    await vi.waitFor(() => expect(engine.list().find((task) => task.id === following.id)?.status).toBe("completed"));
    expect(observedAbort).toBe(true);
    expect(engine.list().find((task) => task.id === timed.id)?.error).toContain("timed out");
  });

  it("rejects invalid task timeout settings", () => {
    expect(() => new FleetTaskEngine(1, 500, 1_000, undefined, 9)).toThrow();
  });

});
