import { describe, expect, it } from "vitest";
import { createLimiter } from "../../src/lib/limiter";

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 1));
}

describe("createLimiter", () => {
  it("never runs more than the limit at once, and runs everything", async () => {
    const limit = createLimiter(2);
    let running = 0;
    let peak = 0;
    const work = (value: number) =>
      limit(async () => {
        running += 1;
        peak = Math.max(peak, running);
        await tick();
        running -= 1;
        return value;
      });

    const results = await Promise.all(Array.from({ length: 7 }, (_, index) => work(index)));
    expect(results).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(peak).toBe(2);
  });

  it("frees the slot when the work fails", async () => {
    const limit = createLimiter(1);
    await expect(limit(() => Promise.reject(new Error("ffmpeg failed")))).rejects.toThrow(
      "ffmpeg failed",
    );
    await expect(limit(() => Promise.resolve("next"))).resolves.toBe("next");
  });
});
