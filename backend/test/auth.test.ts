import { describe, expect, it } from "vitest";
import {
  extractBearerToken,
  hashPassword,
  signJwt,
  verifyJwt,
  verifyPassword,
} from "../src/shared/auth.js";

describe("Authentication and JWT security", () => {
  it("hashes and verifies passwords with salted scrypt", () => {
    const hash = hashPassword("WinterHacks2026!");
    expect(hash).not.toContain("WinterHacks2026!");
    expect(verifyPassword("WinterHacks2026!", hash)).toBe(true);
    expect(verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("signs and verifies JWT tokens and rejects tampering", () => {
    const token = signJwt({
      sub: "user-abc-123",
      email: "captain@example.com",
      displayName: "Captain",
    });
    const decoded = verifyJwt(token);
    expect(decoded?.sub).toBe("user-abc-123");

    const parts = token.split(".");
    const tampered = `${parts[0]}.${parts[1]}.invalid_signature`;
    expect(verifyJwt(tampered)).toBeNull();
  });

  it("rejects expired tokens and missing Bearer headers", () => {
    const expired = signJwt(
      { sub: "user-1", email: "a@b.com", displayName: "A" },
      -10
    );
    expect(verifyJwt(expired)).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
    expect(extractBearerToken("Basic abc")).toBeNull();
    expect(extractBearerToken("Bearer my.jwt.token")).toBe("my.jwt.token");
  });
});
