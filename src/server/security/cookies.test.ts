import type { Request } from "express";

import { readCookie } from "./cookies";

const withCookie = (cookie?: string): Request =>
  ({ headers: { cookie } }) as Request;

describe("readCookie", () => {
  it("finds a cookie among others and decodes it", () => {
    expect(readCookie(withCookie("a=1; key=x%20y; b=2"), "key")).toBe("x y");
  });

  it("returns undefined for a missing cookie, a missing header and a broken value", () => {
    expect(readCookie(withCookie("a=1"), "key")).toBeUndefined();
    expect(readCookie(withCookie(), "key")).toBeUndefined();
    expect(readCookie(withCookie("key=%E0%A4%A"), "key")).toBeUndefined();
  });
});
