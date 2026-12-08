import {
  ApiError,
  registered,
  type Actor,
  type Context,
} from "../api/common.js";
import { token, tokenHash } from "./auth.service.js";

const MAX_KEYS_PER_USER = 5;

// The plain key is returned only here; the database keeps its hash.
export async function createApiKey(ctx: Context, actor: Actor, name: string) {
  const userId = registered(actor);
  // ponytail: count-then-create can overshoot by one under a race; harmless at 5.
  if ((await ctx.db.apiKey.count({ where: { userId } })) >= MAX_KEYS_PER_USER)
    throw new ApiError(
      409,
      `At most ${MAX_KEYS_PER_USER} API keys per account`,
    );
  const key = `wp_${token()}`;
  const row = await ctx.db.apiKey.create({
    data: { userId, name, keyHash: tokenHash(key) },
    select: { id: true, name: true, createdAt: true },
  });
  return { ...row, key };
}

export function listApiKeys(ctx: Context, actor: Actor) {
  return ctx.db.apiKey.findMany({
    where: { userId: registered(actor) },
    select: { id: true, name: true, createdAt: true, lastUsedAt: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function deleteApiKey(ctx: Context, actor: Actor, id: string) {
  const { count } = await ctx.db.apiKey.deleteMany({
    where: { id, userId: registered(actor) },
  });
  if (count === 0) throw new ApiError(404, "API key not found");
}
