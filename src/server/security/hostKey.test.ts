import type { NextFunction, Request, Response } from "express";

import { hostKeyHeld, hostKeyMatches, requireHostKey } from "./hostKey";

const withCookie = (cookie?: string): Request =>
  ({ headers: { cookie } }) as Request;

describe("hostKeyMatches", () => {
  it("compares the whole key", () => {
    expect(hostKeyMatches("secret", "secret")).toBe(true);
    expect(hostKeyMatches("secre", "secret")).toBe(false);
    expect(hostKeyMatches("secrets", "secret")).toBe(false);
    expect(hostKeyMatches(undefined, "secret")).toBe(false);
  });
});

describe("hostKeyHeld", () => {
  it("is always true without a configured key", () => {
    expect(hostKeyHeld(withCookie(), undefined)).toBe(true);
  });

  it("wants the key in the cookie when one is configured", () => {
    expect(hostKeyHeld(withCookie("mp_host_key=secret"), "secret")).toBe(true);
    expect(hostKeyHeld(withCookie("mp_host_key=wrong"), "secret")).toBe(false);
    expect(hostKeyHeld(withCookie(), "secret")).toBe(false);
  });
});

describe("requireHostKey", () => {
  const answer = (req: Request, key?: string) => {
    const out: { status?: number; body?: unknown; passed: boolean } = {
      passed: false,
    };
    const res = {
      status: (code: number) => {
        out.status = code;
        return res;
      },
      json: (body: unknown) => {
        out.body = body;
      },
    } as unknown as Response;
    requireHostKey(key)(req, res, (() => {
      out.passed = true;
    }) as NextFunction);
    return out;
  };

  it("lets the host API through when no key is configured", () => {
    expect(answer(withCookie()).passed).toBe(true);
  });

  it("refuses with 401 without the key and passes with it", () => {
    expect(answer(withCookie(), "secret")).toMatchObject({
      status: 401,
      body: { error: "host-key" },
      passed: false,
    });
    expect(answer(withCookie("mp_host_key=secret"), "secret").passed).toBe(
      true,
    );
  });
});
