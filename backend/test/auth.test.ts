// Auth tests against a real PostgreSQL: guest names, the 42 username
// reservation, OAuth sign-in and the password-less account rules. They need the
// disposable database from compose.test.yml (npm run test:db:up) and never run
// with `npm test`.
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import type { Server } from "node:http";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Context } from "../src/api/common.js";
import { createApp } from "../src/app.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import type {
  OAuthProfile,
  OAuthProviderConfig,
} from "../src/auth/oauth.providers.js";

const url = new URL(
  process.env.TEST_DATABASE_URL ??
    "postgresql://wepomodoro_test:local_test_only@127.0.0.1:55432/wepomodoro_test",
);
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  url.pathname !== "/wepomodoro_test" ||
  url.search ||
  url.hash
)
  throw new Error(
    "These tests need the dedicated local wepomodoro_test database",
  );
const connectionString = url.toString();
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// Every name made here starts with this, so cleanup never touches other data.
const prefix = `t${randomBytes(4).toString("hex")}`;
let clock = new Date();
const advance = (hours: number) => {
  clock = new Date(clock.getTime() + hours * 3_600_000);
};
const mails: { to: string; text: string }[] = [];
const profiles = new Map<string, OAuthProfile>(); // fake providers: code -> profile
const lookups: string[] = []; // logins asked of the fake 42
let fortyTwoDown = false;
const real42 = `${prefix}real42`; // the only login the fake 42 knows

const fake = (
  id: OAuthProviderConfig["id"],
  dbValue: OAuthProviderConfig["dbValue"],
): OAuthProviderConfig => ({
  id,
  dbValue,
  authorizeUrl: (state) => `http://provider.test/${id}?state=${state}`,
  profile: (code) => {
    const profile = profiles.get(code);
    return profile
      ? Promise.resolve(profile)
      : Promise.reject(new Error("Unknown fake code"));
  },
});
const fortyTwo: OAuthProviderConfig = {
  ...fake("42", "FORTY_TWO"),
  loginExists: (login) => {
    lookups.push(login);
    return fortyTwoDown
      ? Promise.reject(new Error("42 is down"))
      : Promise.resolve(login === real42);
  },
};
const context = (oauth: OAuthProviderConfig[]): Context => ({
  db,
  now: () => new Date(clock),
  mailer: {
    send: (to, _subject, text) => {
      mails.push({ to, text });
      return Promise.resolve();
    },
  },
  oauth: new Map(oauth.map((provider) => [provider.id, provider])),
});

const servers: Server[] = [];
async function start(ctx: Context) {
  const app = createApp(ctx, {
    // The fixtures sign up many users from one IP.
    rateLimits: {
      authPerMinute: 100000,
      loginFailures: 100000,
      resetRequests: 100000,
      apiKeyPerMinute: 3,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => {
    server.once("listening", resolve);
  });
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no address");
  return `http://127.0.0.1:${String(address.port)}`;
}
// `base` has Google and a 42 whose answers the tests control; `base42Less` has
// no 42 credentials at all.
let base = "";
let base42Less = "";

interface Auth {
  token: string;
  user: { id: number; username: string; email: string; hasPassword?: boolean };
}
async function call<T = unknown>(
  path: string,
  method = "GET",
  token?: string,
  input?: unknown,
  expected = 200,
  at = base,
): Promise<T> {
  const response = await fetch(`${at}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(input === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: input === undefined ? undefined : JSON.stringify(input),
  });
  const result: unknown =
    response.status === 204 ? undefined : await response.json();
  expect(response.status, `${method} ${path}: ${JSON.stringify(result)}`).toBe(
    expected,
  );
  return result as T;
}
const guestPost = (displayName: string, expected: number, at = base) =>
  call("/api/auth/guest", "POST", undefined, { displayName }, expected, at);
const activeGuests = (name: string) =>
  db.guestSession.count({
    where: {
      displayName: { equals: name.trim(), mode: "insensitive" },
      expiresAt: { gt: clock },
    },
  });

const codeFor = (to: string) => {
  const mail = [...mails].reverse().find((m) => m.to === to);
  const code = /code is (\d{6})/.exec(mail?.text ?? "")?.[1];
  expect(code, `no code was emailed to ${to}`).toBeDefined();
  return code ?? "";
};
let count = 0;
const password = "Correct-password-42";
// A registered account with a password: signup, then the emailed code.
async function user() {
  const name = `${prefix}u${String(++count)}`;
  const email = `${name}@example.test`;
  const { pendingToken } = await call<{ pendingToken: string }>(
    "/api/auth/signup",
    "POST",
    undefined,
    { username: name, email, password },
    202,
  );
  return call<Auth>(
    "/api/auth/signup/verify",
    "POST",
    undefined,
    { pendingToken, code: codeFor(email) },
    201,
  );
}

async function oauth(provider: string, profile: OAuthProfile) {
  const code = `code-${randomBytes(6).toString("hex")}`;
  profiles.set(code, profile);
  const begun = await fetch(`${base}/api/auth/oauth/${provider}`, {
    redirect: "manual",
  });
  const state = new URL(begun.headers.get("location") ?? "").searchParams.get(
    "state",
  );
  const cookie = (begun.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  const done = await fetch(
    `${base}/api/auth/oauth/${provider}/callback?code=${code}&state=${state ?? ""}`,
    { redirect: "manual", headers: { cookie } },
  );
  expect(done.status).toBe(302);
  return new URL(done.headers.get("location") ?? "");
}
const who = (name: string, over: Partial<OAuthProfile> = {}): OAuthProfile => {
  const login = `${prefix}${name}`;
  return {
    providerUserId: login,
    email: `${login}@example.test`,
    emailVerified: true,
    login,
    ...over,
  };
};
const exchange = (done: URL, expected = 200) =>
  call<Auth>(
    "/api/auth/oauth/exchange",
    "POST",
    undefined,
    { code: done.searchParams.get("code") },
    expected,
  );

beforeAll(async () => {
  const pool = new Pool({ connectionString });
  try {
    const result = await pool.query<{ name: string }>(
      "SELECT current_database() AS name",
    );
    expect(result.rows[0]?.name).toBe("wepomodoro_test");
  } finally {
    await pool.end();
  }
  execFileSync(
    process.execPath,
    [
      "node_modules/prisma/build/index.js",
      "migrate",
      "deploy",
      "--config",
      "prisma7.config.ts",
    ],
    { env: { ...process.env, DATABASE_URL: connectionString }, stdio: "pipe" },
  );
  base = await start(context([fake("google", "GOOGLE"), fortyTwo]));
  base42Less = await start(context([fake("google", "GOOGLE")]));
}, 60_000);

afterAll(async () => {
  for (const server of servers)
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  try {
    await db.$transaction(async (tx) => {
      await tx.guestSession.deleteMany({
        where: { displayName: { startsWith: prefix, mode: "insensitive" } },
      });
      await tx.pendingSignup.deleteMany({
        where: { email: { startsWith: prefix } },
      });
      await tx.user.deleteMany({ where: { username: { startsWith: prefix } } });
    });
  } finally {
    await db.$disconnect();
  }
});

describe("guest names", () => {
  test("case and whitespace variants of a taken name are refused", async () => {
    const name = `${prefix}Ann`;
    await guestPost(name, 201);

    for (const variant of [name.toLowerCase(), name.toUpperCase(), ` ${name} `])
      await guestPost(variant, 409);

    expect(await activeGuests(name)).toBe(1);
  });

  test("a guest cannot take a registered username", async () => {
    const owner = await user();

    await guestPost(owner.user.username, 409);
    await guestPost(owner.user.username.toUpperCase(), 409);
    await guestPost(`${owner.user.username}x`, 201);
  });

  test("simultaneous claims of one name create exactly one guest", async () => {
    for (const batch of ["a", "b"]) {
      const name = `${prefix}race${batch}`;
      const variants = Array.from({ length: 8 }, (_, i) => {
        const cased = i % 2 ? name.toUpperCase() : name;
        return i % 3 === 0 ? ` ${cased} ` : cased;
      });

      const statuses = await Promise.all(
        variants.map(
          async (displayName) =>
            (
              await fetch(`${base}/api/auth/guest`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ displayName }),
              })
            ).status,
        ),
      );

      expect(statuses.filter((status) => status === 201)).toHaveLength(1);
      expect(statuses.filter((status) => status === 409)).toHaveLength(7);
      expect(await activeGuests(name)).toBe(1);
    }
  });

  test("a name can be reused once its guest session expired", async () => {
    const name = `${prefix}reuse`;
    await guestPost(name, 201);
    await guestPost(name, 409);

    advance(25); // guest sessions last 24 hours

    await guestPost(name, 201);
    expect(await activeGuests(name)).toBe(1);
  });
});

describe("42 username reservation", () => {
  test("a failing lookup answers 503 and creates nothing", async () => {
    const guestName = `${prefix}down1`;
    const signupName = `${prefix}down2`;
    fortyTwoDown = true;
    try {
      await guestPost(guestName, 503);
      await call(
        "/api/auth/signup",
        "POST",
        undefined,
        { username: signupName, email: `${signupName}@example.test`, password },
        503,
      );
    } finally {
      fortyTwoDown = false;
    }

    expect(await activeGuests(guestName)).toBe(0);
    expect(
      await db.pendingSignup.count({ where: { username: signupName } }),
    ).toBe(0);
  });

  test("the same name works once 42 answers again", async () => {
    const name = `${prefix}retry`;
    fortyTwoDown = true;
    try {
      await guestPost(name, 503);
    } finally {
      fortyTwoDown = false;
    }

    await guestPost(name, 201); // the failure was not remembered

    expect(await activeGuests(name)).toBe(1);
  });

  test("without 42 credentials, plain names are refused but spaced ones are not", async () => {
    await guestPost(`${prefix}nocreds`, 503, base42Less);
    await guestPost(`Ana ${prefix}`, 201, base42Less);
  });

  test("a real 42 login cannot be claimed by a guest, signup or rename", async () => {
    await guestPost(real42, 409);
    await call(
      "/api/auth/signup",
      "POST",
      undefined,
      { username: real42, email: `${prefix}x@example.test`, password },
      409,
    );
    const other = await user();
    await call(
      "/api/users/me",
      "PATCH",
      other.token,
      { username: real42 },
      409,
    );

    // 42 was asked once: the answer is remembered.
    expect(lookups.filter((login) => login === real42)).toHaveLength(1);
  });

  test("an existing OAuth account can still sign in during a 42 outage", async () => {
    const profile = who("outage");
    const first = await exchange(await oauth("google", profile));
    fortyTwoDown = true;
    try {
      const again = await exchange(await oauth("google", profile));
      expect(again.user.id).toBe(first.user.id);

      // A brand new account would claim a name, so it must wait for 42.
      const fresh = await oauth("google", who("outage2"));
      expect(fresh.searchParams.get("code")).toBeNull();
      expect(fresh.searchParams.get("error")).toBe("failed");
    } finally {
      fortyTwoDown = false;
    }

    expect(
      await db.user.count({ where: { username: `${prefix}outage2` } }),
    ).toBe(0);
  });

  test("a verified 42 sign-up gets its login, even during an outage", async () => {
    fortyTwoDown = true;
    try {
      const login = `${prefix}fortytwo`;
      const session = await exchange(
        await oauth("42", who("fortytwo", { login })),
      );

      expect(session.user.username).toBe(login);
      expect(
        await db.oAuthAccount.count({
          where: { userId: session.user.id, provider: "FORTY_TWO" },
        }),
      ).toBe(1);
    } finally {
      fortyTwoDown = false;
    }
  });

  test("the real 42 user gets the login, a Google user with it gets another name", async () => {
    const real = await exchange(
      await oauth("42", who("real42", { login: real42 })),
    );
    expect(real.user.username).toBe(real42);

    const google = await exchange(
      await oauth(
        "google",
        who("gg", { login: real42, providerUserId: `${prefix}gg` }),
      ),
    );
    expect(google.user.username).not.toBe(real42);
    expect(google.user.username).toMatch(/^[a-z0-9_-]{3,32}$/);
  });

  test("an unverified Google login with a 42 login gets a suffix after the emailed code", async () => {
    const profile = who("gp", {
      login: real42,
      emailVerified: false,
      providerUserId: `${prefix}gp`,
    });
    const done = await oauth("google", profile);
    const pendingToken = done.searchParams.get("pending");
    expect(pendingToken).not.toBeNull();

    const session = await call<Auth>(
      "/api/auth/signup/verify",
      "POST",
      undefined,
      { pendingToken, code: codeFor(profile.email ?? "") },
      201,
    );

    expect(session.user.username).not.toBe(real42);
  });
});

describe("accounts without a password", () => {
  test("/users/me says whether the account has a password", async () => {
    const withPassword = await user();
    const viaOAuth = await exchange(await oauth("google", who("nopw")));

    const mine = await call<{ hasPassword: boolean }>(
      "/api/users/me",
      "GET",
      withPassword.token,
    );
    const theirs = await call<{ hasPassword: boolean }>(
      "/api/users/me",
      "GET",
      viaOAuth.token,
    );
    const renamed = await call<{ hasPassword: boolean }>(
      "/api/users/me",
      "PATCH",
      viaOAuth.token,
      { username: `${prefix}nopw2` },
    );

    expect(mine).toMatchObject({ hasPassword: true });
    expect(theirs).toMatchObject({ hasPassword: false });
    expect(renamed).toMatchObject({ hasPassword: false });
    expect(JSON.stringify(mine)).not.toContain("passwordHash");
  });

  test("deleting an account needs the password, unless there is none", async () => {
    const withPassword = await user();
    const viaOAuth = await exchange(await oauth("google", who("delete")));

    await call(
      "/api/users/me",
      "DELETE",
      withPassword.token,
      { password: "Wrong-password-42" },
      401,
    );
    await call(
      "/api/users/me",
      "DELETE",
      withPassword.token,
      { password },
      204,
    );
    await call("/api/users/me", "DELETE", viaOAuth.token, {}, 204);

    for (const gone of [withPassword, viaOAuth])
      await call("/api/users/me", "GET", gone.token, undefined, 401);
  });

  test("two-factor changes ask for the password", async () => {
    const account = await user();

    await call(
      "/api/auth/2fa/enable/request",
      "POST",
      account.token,
      { password: "Wrong-password-42" },
      401,
    );
    await call(
      "/api/auth/2fa/enable/request",
      "POST",
      account.token,
      { password },
      204,
    );

    expect(codeFor(account.user.email)).toMatch(/^\d{6}$/);
  });
});

describe("API keys", () => {
  const withKey = async (key: string, path: string, method = "GET") =>
    fetch(`${base}${path}`, { method, headers: { "X-API-Key": key } });

  test("create, use, limit and revoke", async () => {
    const { token } = await user();
    const made = await call<{ id: string; key: string }>(
      "/api/users/me/api-keys",
      "POST",
      token,
      { name: "script" },
      201,
    );
    expect(made.key).toMatch(/^wp_[A-Za-z0-9_-]{43}$/);

    // Only the hash is stored, and listing never shows the key.
    const listed = await call<Record<string, unknown>[]>(
      "/api/users/me/api-keys",
      "GET",
      token,
    );
    expect(listed).toHaveLength(1);
    expect(listed[0]).not.toHaveProperty("key");
    expect(listed[0]).not.toHaveProperty("keyHash");

    expect((await withKey(made.key, "/api/users/me")).status).toBe(200);
    expect(
      (await withKey("wp_" + "a".repeat(43), "/api/users/me")).status,
    ).toBe(401);
    // A key can't change the account, reach admin or mint more keys.
    expect((await withKey(made.key, "/api/users/me", "DELETE")).status).toBe(
      403,
    );
    expect((await withKey(made.key, "/api/admin/users")).status).toBe(403);
    expect(
      (await withKey(made.key, "/api/users/me/api-keys", "POST")).status,
    ).toBe(403);

    // The test limit is 3 requests per minute per key; one is used already.
    expect((await withKey(made.key, "/api/friends")).status).toBe(200);
    expect((await withKey(made.key, "/api/friends")).status).toBe(200);
    expect((await withKey(made.key, "/api/friends")).status).toBe(429);

    await call(
      `/api/users/me/api-keys/${made.id}`,
      "DELETE",
      token,
      undefined,
      204,
    );
    expect((await withKey(made.key, "/api/users/me")).status).toBe(401);
  });
});
