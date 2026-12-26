import { BackendUser } from "./types";

export const LIMITS = {
  id: 64,
  name: 24,
  avatar: 8,
  profession: 40,
  bio: 160,
  filter: 40,
  roomTitle: 60,
  roomTopic: 30,
  roomEmoji: 8,
  socketId: 64,
  blockedIds: 500,
} as const;

export type Payload = Record<string, unknown>;

export function isPlainObject(value: unknown): value is Payload {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Trims, collapses whitespace/control characters and cuts the string to
 * `max` code points (so emoji are never split in half). Non-strings become "".
 */
export function cleanString(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const normalized = value
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(normalized).slice(0, max).join("").trim();
}

export function sanitizeUser(raw: unknown): BackendUser | null {
  if (!isPlainObject(raw)) return null;
  const name = cleanString(raw.name, LIMITS.name);
  if (!name) return null;

  const user: BackendUser = {
    name,
    avatar: cleanString(raw.avatar, LIMITS.avatar) || "✨",
    profession: cleanString(raw.profession, LIMITS.profession) || "Bilinmiyor",
    bio: cleanString(raw.bio, LIMITS.bio),
  };
  const id = cleanString(raw.id, LIMITS.id);
  if (id) user.id = id;
  return user;
}

/** WebRTC signals are opaque to the server, but must at least be objects with a type. */
export function isValidSignal(value: unknown): value is Payload {
  return isPlainObject(value) && typeof value.type === "string";
}

/** Reads up to `maxItems` non-empty strings; anything that is not a list becomes []. */
export function getStringList(
  payload: Payload,
  key: string,
  maxItems: number,
  maxLength: number,
): string[] {
  const value = payload[key];
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, maxItems)
    .map((item) => cleanString(item, maxLength))
    .filter(Boolean);
}

export function getString(payload: Payload, key: string, max: number): string {
  return cleanString(payload[key], max);
}
