import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import {
  ApiError,
  profileSelect,
  registered,
  transaction,
  type Actor,
  type Context,
} from "../api/common.js";
import { assertNotFortyTwoLogin } from "./reserved.service.js";
import { startChallenge } from "./twofactor.service.js";

// Matches the lifetime of the emailed code.
export const VERIFY_WINDOW_MS = 10 * 60_000;
const DAY_IN_MS = 86400000;
export const SESSION_EXPIRES_AT = 7 * DAY_IN_MS; // 7 days, for auth sessions

export function password(value: unknown): string {
  if (typeof value !== "string" || value.length < 8 || value.length > 128)
    throw new ApiError(400, "Password must be 8–128 characters");
  return value;
}

function derive(value: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      value,
      salt,
      64,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}

export async function hashPassword(value: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${(await derive(value, salt)).toString("hex")}`;
}

const dummyHash = `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`;
export async function verifyPassword(value: string, hash: string | null) {
  const [algorithm, salt, key] = (hash ?? dummyHash).split("$");
  if (algorithm !== "scrypt" || !salt || !key || !/^[0-9a-f]{128}$/.test(key))
    return false;
  const actual = await derive(value, salt);
  return timingSafeEqual(actual, Buffer.from(key, "hex"));
}

export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function token() {
  return randomBytes(32).toString("base64url");
}

export async function login(ctx: Context, address: string, value: string) {
  const user = await ctx.db.user.findUnique({ where: { username: address } });
  const valid = await verifyPassword(value, user?.passwordHash ?? null);
  if (!user || !valid) throw new ApiError(401, "Invalid username or password");
  // With two-factor on, the password only earns a challenge, not a session.
  if (user.twoFactorEnabledAt) return startChallenge(ctx, user.id, user.email);
  const bearer = token();
  const now = ctx.now();
  const expiresAt = new Date(now.getTime() + SESSION_EXPIRES_AT);
  // Check the hash again inside the write transaction to avoid a password-change race.
  const profile = await transaction(ctx, async (tx) => {
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (current?.passwordHash !== user.passwordHash)
      throw new ApiError(401, "Invalid username or password");
    await tx.authSession.create({
      data: {
        userId: user.id,
        tokenHash: tokenHash(bearer),
        expiresAt,
      },
    });
    return tx.user.findUniqueOrThrow({
      where: { id: user.id },
      select: profileSelect,
    });
  });
  return { token: bearer, expiresAt, user: profile };
}

async function assertGuestNameAvailable(
  db: Pick<Context["db"], "user" | "guestSession">,
  displayName: string,
  now: Date,
) {
  // A guest must not pose as a registered user in chat or member lists.
  if (
    await db.user.findFirst({
      where: { username: { equals: displayName, mode: "insensitive" } },
    })
  )
    throw new ApiError(409, "That name belongs to a registered user");
  if (
    await db.guestSession.findFirst({
      where: {
        displayName: { equals: displayName, mode: "insensitive" },
        expiresAt: { gt: now },
      },
    })
  )
    throw new ApiError(409, "That name is already being used by another guest");
}

export async function createGuest(ctx: Context, displayName: string) {
  const name = displayName.trim();
  await assertGuestNameAvailable(ctx.db, name, ctx.now());
  if (/^[a-z0-9_-]{1,32}$/i.test(name))
    await assertNotFortyTwoLogin(ctx, name.toLowerCase());
  const bearer = token();
  // Serializable predicate reads make concurrent claims conflict and retry;
  // the losing request then observes the active guest and returns 409.
  const guest = await transaction(ctx, async (tx) => {
    const now = ctx.now();
    await assertGuestNameAvailable(tx, name, now);
    return tx.guestSession.create({
      data: {
        displayName: name,
        tokenHash: tokenHash(bearer),
        expiresAt: new Date(now.getTime() + DAY_IN_MS),
      },
      select: { id: true, displayName: true, expiresAt: true },
    });
  });
  return { token: bearer, guest };
}

export async function authenticate(ctx: Context, req: Request): Promise<Actor> {
  const apiKey = req.headers["x-api-key"];
  if (apiKey !== undefined) {
    if (typeof apiKey !== "string" || !/^wp_[A-Za-z0-9_-]{43}$/.test(apiKey))
      throw new ApiError(401, "A valid API key is required");
    const row = await ctx.db.apiKey.findUnique({
      where: { keyHash: tokenHash(apiKey) },
    });
    if (!row) throw new ApiError(401, "Invalid API key");
    await ctx.db.apiKey.update({
      where: { id: row.id },
      data: { lastUsedAt: ctx.now() },
    });
    return { userId: row.userId, guestSessionId: null, apiKeyId: row.id };
  }
  const authorization = req.headers.authorization;
  if (!authorization || !/^Bearer [A-Za-z0-9_-]{43}$/.test(authorization))
    throw new ApiError(401, "A valid Bearer token is required");
  const hash = tokenHash(authorization.slice(7));
  const session = await ctx.db.authSession.findUnique({
    where: { tokenHash: hash },
  });
  if (session && session.expiresAt > ctx.now())
    return {
      userId: session.userId,
      guestSessionId: null,
      authSessionId: session.id,
    };
  const guest = await ctx.db.guestSession.findUnique({
    where: { tokenHash: hash },
  });
  if (guest && guest.expiresAt > ctx.now())
    return { userId: null, guestSessionId: guest.id };
  throw new ApiError(401, "Session expired or invalid");
}

export async function me(ctx: Context, actor: Actor) {
  if (actor.userId !== null)
    return {
      type: "user",
      profile: await ctx.db.user.findUniqueOrThrow({
        where: { id: actor.userId },
        select: profileSelect,
      }),
    };
  return {
    type: "guest",
    profile: await ctx.db.guestSession.findUniqueOrThrow({
      where: { id: actor.guestSessionId ?? "" },
      select: { id: true, displayName: true, expiresAt: true },
    }),
  };
}

export async function updateProfile(
  ctx: Context,
  actor: Actor,
  input: {
    email?: string;
    username?: string;
    password?: string;
    currentPassword?: string;
  },
) {
  const userId = registered(actor);
  const user = await ctx.db.user.findUniqueOrThrow({ where: { id: userId } });
  if (input.username !== undefined && input.username !== user.username)
    await assertNotFortyTwoLogin(ctx, input.username);
  if (
    (input.email !== undefined || input.password !== undefined) &&
    (!input.currentPassword ||
      !(await verifyPassword(input.currentPassword, user.passwordHash)))
  )
    throw new ApiError(401, "Current password is required");
  const newHash =
    input.password === undefined
      ? undefined
      : await hashPassword(input.password);
  return transaction(ctx, async (tx) => {
    const current = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (current.passwordHash !== user.passwordHash)
      throw new ApiError(409, "Profile changed; please try again");
    const profile = await tx.user.update({
      where: { id: userId },
      data: {
        email: input.email,
        // A new address hasn't been proven yet.
        emailVerifiedAt:
          input.email !== undefined && input.email !== current.email
            ? null
            : undefined,
        username: input.username,
        passwordHash: newHash,
      },
      select: profileSelect,
    });
    if (newHash)
      await tx.authSession.deleteMany({
        where: { userId, id: { not: actor.authSessionId } },
      });
    return profile;
  });
}
// Only server-validated actor identities are allowed into the API services.
