import { isIP } from "node:net";
import { resolve } from "node:path";
import { z } from "zod";

/** A single origin such as `https://notes.example.app` (scheme, host, optional port; nothing else). */
const OriginString = z.string().refine(
  (value) => {
    try {
      const url = new URL(value);
      return (url.protocol === "https:" || url.protocol === "http:") && url.origin === value;
    } catch {
      return false;
    }
  },
  { message: 'Expected an origin like "https://notes.example.app" (no path, no trailing slash)' },
);

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/** Comma-separated IP addresses or CIDR ranges, e.g. "172.16.0.0/12,127.0.0.1". */
const ProxyList = z
  .string()
  .default("")
  .transform((value) =>
    value
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  )
  .refine(
    (entries) =>
      entries.every((entry) => {
        const [address, bits, ...rest] = entry.split("/");
        if (rest.length > 0 || !address) return false;
        const family = isIP(address);
        if (family === 0) return false;
        if (bits === undefined) return true;
        if (!/^\d{1,3}$/.test(bits)) return false;
        return Number(bits) <= (family === 4 ? 32 : 128);
      }),
    { message: "Expected comma-separated IP addresses or CIDR ranges" },
  );

/** A VAPID key as `npx web-push generate-vapid-keys` prints it: URL-safe base64 of a fixed number of bytes. */
function vapidKey(bytes: number, name: string) {
  return z
    .string()
    .optional()
    .transform((value) => (value?.trim() ? value.trim() : undefined))
    .refine(
      (value) =>
        value === undefined ||
        (/^[A-Za-z0-9_-]+$/.test(value) && Buffer.from(value, "base64url").length === bytes),
      { message: `Expected the ${name} that \`npx web-push generate-vapid-keys\` prints` },
    );
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    /** Uploaded originals and page images. Must hold the `.notes-storage` marker. */
    DATA_DIR: z.string().min(1).default("./data/storage"),
    /** SQLite database file; kept apart from DATA_DIR. */
    DB_PATH: z.string().min(1).default("./data/notes.db"),
    WEB_DIST: z.string().min(1).optional(),
    /** The origin the web app is served from; state-changing browser requests must match it. */
    APP_ORIGIN: OriginString.optional(),
    /** Reverse proxies whose X-Forwarded-For is believed. Empty: use the socket address only. */
    TRUSTED_PROXIES: ProxyList,
    /**
     * "1" switches the drug-name check on: concept names of type drug (the name itself, never notes or
     * user data) are sent to the US National Library of Medicine's RxNav service. Anything else (or
     * unset): off, and nothing leaves the server.
     */
    RXNORM_CHECK: z
      .string()
      .default("0")
      .refine((value) => ["", "0", "1"].includes(value), {
        message: 'Expected "1" (on) or "0" (off, the default)',
      })
      .transform((value) => value === "1"),
    /**
     * Push notifications for updates (docs/push.md). Both keys, or neither: without them push is simply off.
     * Make the pair once with `npx web-push generate-vapid-keys`. The private key is a secret.
     */
    VAPID_PUBLIC_KEY: vapidKey(65, "public key"),
    VAPID_PRIVATE_KEY: vapidKey(32, "private key"),
    /**
     * Who is sending, told to the push services so they can reach whoever runs the app. An https address;
     * defaults to APP_ORIGIN. Only needed when APP_ORIGIN is not https (local development).
     */
    VAPID_SUBJECT: z
      .string()
      .optional()
      .transform((value) => (value?.trim() ? value.trim() : undefined))
      .refine((value) => value === undefined || isHttpsUrl(value), {
        message: 'Expected an https address, e.g. "https://notes.example.app"',
      }),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && !env.APP_ORIGIN) {
      ctx.addIssue({
        code: "custom",
        path: ["APP_ORIGIN"],
        message: 'Required in production, e.g. "https://notes.example.app"',
      });
    }
    if (!env.VAPID_PUBLIC_KEY !== !env.VAPID_PRIVATE_KEY) {
      ctx.addIssue({
        code: "custom",
        path: [env.VAPID_PUBLIC_KEY ? "VAPID_PRIVATE_KEY" : "VAPID_PUBLIC_KEY"],
        message: "Set both VAPID keys, or neither (push notifications are then off)",
      });
    }
    // Push services only accept an https sender address, so a key pair without one would fail at every send.
    if (env.VAPID_PUBLIC_KEY && !env.VAPID_SUBJECT && !isHttpsUrl(env.APP_ORIGIN ?? "")) {
      ctx.addIssue({
        code: "custom",
        path: ["VAPID_SUBJECT"],
        message:
          'APP_ORIGIN is not https, so set VAPID_SUBJECT to an https address, e.g. "https://notes.example.app"',
      });
    }
  })
  .transform((env) => ({
    ...env,
    // Vite's dev server (which proxies /api) is the browser origin during development.
    APP_ORIGIN: env.APP_ORIGIN ?? "http://localhost:5173",
    VAPID_SUBJECT: env.VAPID_SUBJECT ?? (env.VAPID_PUBLIC_KEY ? env.APP_ORIGIN : undefined),
  }));

export type Config = z.infer<typeof envSchema>;

export class ConfigError extends Error {}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  ${issue.path.join(".") || "(env)"}: ${issue.message}`)
      .join("\n");
    throw new ConfigError(`Invalid environment configuration:\n${problems}`);
  }
  return parsed.data;
}

/** Directory holding the built web app. */
export function webDistDir(config: Config): string {
  return resolve(config.WEB_DIST ?? new URL("../../web/dist", import.meta.url).pathname);
}
