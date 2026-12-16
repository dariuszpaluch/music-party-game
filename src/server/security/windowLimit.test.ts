import { createWindowLimit } from "./windowLimit";

describe("createWindowLimit", () => {
  it("refuses the event over the cap and counts again when the window has passed", () => {
    let now = 0;
    const limit = createWindowLimit(2, 1000, () => now);
    expect([limit.take(), limit.take(), limit.take()]).toEqual([
      true,
      true,
      false,
    ]);
    now = 999;
    expect(limit.take()).toBe(false);
    now = 1001;
    expect(limit.take()).toBe(true);
  });
});
