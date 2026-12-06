import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { encode, decode, userKey, SESSION_TTL_MS } from "../lib/session.ts";

function withEnv(vars, fn) {
  const prev = {};
  for (const k of Object.keys(vars)) {
    prev[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  try {
    return fn();
  } finally {
    for (const k of Object.keys(vars)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
}

test("encode and decode roundtrip with default 60-day TTL in dev/test", () => {
  withEnv({ NODE_ENV: "test", SESSION_SECRET: undefined }, () => {
    const before = Date.now();
    const token = encode({
      id: "user-123",
      kind: "user",
      email: "alice@example.com",
      name: "Alice",
    });
    const after = Date.now();

    assert.equal(typeof token, "string");
    assert.equal(token.split(".").length, 2);

    const decoded = decode(token);
    assert.ok(decoded);
    assert.equal(decoded.id, "user-123");
    assert.equal(decoded.kind, "user");
    assert.equal(decoded.email, "alice@example.com");
    assert.equal(decoded.name, "Alice");
    assert.ok(decoded.exp >= before + SESSION_TTL_MS);
    assert.ok(decoded.exp <= after + SESSION_TTL_MS);
    assert.equal(userKey(decoded), "u:alice@example.com");
  });
});

test("encode and decode roundtrip for anonymous sessions", () => {
  withEnv({ NODE_ENV: "development", SESSION_SECRET: undefined }, () => {
    const token = encode({ id: "anon-uuid", kind: "anon" });
    const decoded = decode(token);
    assert.ok(decoded);
    assert.equal(decoded.id, "anon-uuid");
    assert.equal(decoded.kind, "anon");
    assert.equal(userKey(decoded), "a:anon-uuid");
  });
});

test("rejects tokens signed with legacy hardcoded fallback secret", () => {
  withEnv({ NODE_ENV: "test", SESSION_SECRET: undefined }, () => {
    const payload = Buffer.from(
      JSON.stringify({ id: "attacker", kind: "user", exp: Date.now() + 60_000 })
    ).toString("base64url");
    const legacySig = crypto.createHmac("sha256", "dev-only-secret").update(payload).digest("base64url");
    assert.equal(decode(`${payload}.${legacySig}`), null);
  });
});

test("rejects tampered payloads, tampered signatures, and malformed tokens", () => {
  withEnv({ NODE_ENV: "test", SESSION_SECRET: "test-secret-with-at-least-32-chars!" }, () => {
    const token = encode({ id: "user-1", kind: "user", email: "u@example.com" });
    const [payload, sig] = token.split(".");

    // Tamper payload to elevate or change identity
    const tamperedPayload = Buffer.from(
      JSON.stringify({ id: "admin", kind: "user", email: "admin@example.com", exp: Date.now() + 60_000 })
    ).toString("base64url");
    assert.equal(decode(`${tamperedPayload}.${sig}`), null);

    // Tamper signature (flip first char)
    const flipped = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
    assert.equal(decode(`${payload}.${flipped}`), null);

    // Truncated / extended signature
    assert.equal(decode(`${payload}.${sig.slice(0, -1)}`), null);
    assert.equal(decode(`${payload}.${sig}extra`), null);

    // Malformed strings
    assert.equal(decode(undefined), null);
    assert.equal(decode(""), null);
    assert.equal(decode("not-a-token"), null);
    assert.equal(decode(`${payload}.`), null);
    assert.equal(decode(`.${sig}`), null);
    assert.equal(decode(`${payload}.${sig}.extra`), null);
  });
});

test("rejects expired tokens and malformed session claims even when properly signed", () => {
  const secret = "test-secret-with-at-least-32-chars!";
  withEnv({ NODE_ENV: "test", SESSION_SECRET: secret }, () => {
    // Expired via encode()
    const expired = encode({ id: "user-1", kind: "user", exp: Date.now() - 1000 });
    assert.equal(decode(expired), null);

    // Exact boundary (exp <= Date.now())
    const nowExp = encode({ id: "user-1", kind: "user", exp: Date.now() - 1 });
    assert.equal(decode(nowExp), null);

    // Helper to sign arbitrary payload with valid secret
    const signPayload = (obj) => {
      const p = Buffer.from(JSON.stringify(obj)).toString("base64url");
      const s = crypto.createHmac("sha256", secret).update(p).digest("base64url");
      return `${p}.${s}`;
    };

    assert.equal(decode(signPayload({ id: "u1", kind: "user" })), null); // missing exp
    assert.equal(decode(signPayload({ id: "u1", kind: "admin", exp: Date.now() + 60_000 })), null); // bad kind
    assert.equal(decode(signPayload({ id: "", kind: "user", exp: Date.now() + 60_000 })), null); // empty id
  });
});

test("fails closed in production when SESSION_SECRET is missing or shorter than 32 chars", () => {
  withEnv({ NODE_ENV: "production", SESSION_SECRET: undefined }, () => {
    assert.equal(decode(undefined), null);
    assert.throws(() => encode({ id: "user-1", kind: "user" }), /SESSION_SECRET/);
    assert.throws(() => decode("abc.def"), /SESSION_SECRET/);
  });

  withEnv({ NODE_ENV: "production", SESSION_SECRET: "too-short-secret" }, () => {
    assert.throws(() => encode({ id: "user-1", kind: "user" }), /SESSION_SECRET/);
    assert.throws(() => decode("abc.def"), /SESSION_SECRET/);
  });

  withEnv({ NODE_ENV: "production", SESSION_SECRET: "p".repeat(32) }, () => {
    const token = encode({ id: "prod-user", kind: "user", email: "prod@example.com" });
    const decoded = decode(token);
    assert.ok(decoded);
    assert.equal(decoded.id, "prod-user");
    assert.equal(decoded.email, "prod@example.com");
  });
});
