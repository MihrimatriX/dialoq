import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanString, isValidSignal, sanitizeUser } from "../src/validation";

describe("cleanString", () => {
  it("trims, collapses whitespace and strips control characters", () => {
    assert.equal(cleanString("  Ali \n\t Veli\u0000 ", 50), "Ali Veli");
  });

  it("cuts by code point so emoji are never split", () => {
    assert.equal(cleanString("🎉🎉🎉", 2), "🎉🎉");
  });

  it("returns an empty string for non-strings", () => {
    assert.equal(cleanString(42, 10), "");
    assert.equal(cleanString(undefined, 10), "");
    assert.equal(cleanString({}, 10), "");
  });
});

describe("sanitizeUser", () => {
  it("rejects missing or nameless users", () => {
    assert.equal(sanitizeUser(undefined), null);
    assert.equal(sanitizeUser("Ali"), null);
    assert.equal(sanitizeUser([]), null);
    assert.equal(sanitizeUser({ name: "   " }), null);
  });

  it("fills defaults and enforces length limits", () => {
    const user = sanitizeUser({ name: "x".repeat(100), bio: "y".repeat(500) });
    assert.ok(user);
    assert.equal(user.name.length, 24);
    assert.equal(user.bio.length, 160);
    assert.equal(user.avatar, "✨");
    assert.equal(user.profession, "Bilinmiyor");
    assert.equal(user.id, undefined);
  });

  it("drops unknown fields", () => {
    const user = sanitizeUser({ name: "Ali", isAdmin: true, id: "abc" });
    assert.deepEqual(Object.keys(user!).sort(), ["avatar", "bio", "id", "name", "profession"]);
  });
});

describe("isValidSignal", () => {
  it("accepts objects with a string type only", () => {
    assert.equal(isValidSignal({ type: "offer", sdp: {} }), true);
    assert.equal(isValidSignal({ sdp: {} }), false);
    assert.equal(isValidSignal("offer"), false);
    assert.equal(isValidSignal(null), false);
  });
});
