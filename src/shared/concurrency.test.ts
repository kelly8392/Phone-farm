import { describe, expect, it } from "vitest";
import { mapWithConcurrency } from "./concurrency";

describe("mapWithConcurrency", () => {
  it("preserves input order while limiting active workers", async () => {
    let active = 0;
    let peak = 0;
    const result = await mapWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (value) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
      return value * 10;
    });
    expect(result).toEqual([10, 20, 30, 40, 50, 60]);
    expect(peak).toBe(2);
  });

  it("handles empty input and clamps invalid concurrency to one", async () => {
    expect(await mapWithConcurrency([], 3, async (value: number) => value)).toEqual([]);
    expect(await mapWithConcurrency([1, 2], 0, async (value) => value + 1)).toEqual([2, 3]);
  });
});
