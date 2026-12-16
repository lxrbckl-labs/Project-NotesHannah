import type { PushSubscriptionInput } from "@notes/schema";
import { api } from "../../lib/api";

/**
 * Push notifications for updates, on this device (docs/push.md). The browser holds the sign-up: it asks
 * her permission, makes a "subscription" with the browser maker's push service, and the server keeps a copy
 * so it can send the "Notes was updated" message. Everything here is about this one browser; each device is
 * turned on by itself.
 */

/** What the switch can show for this browser. */
export type PushState =
  /** This browser has no push notifications at all. */
  | "unsupported"
  /** An iPhone or iPad with the app open in Safari: push works only once it is on the Home Screen. */
  | "install"
  /** She (or the browser) said no to notifications for this site; only the browser's settings can undo it. */
  | "blocked"
  | "on"
  | "off";

/** iPhone, iPod or iPad. A newer iPad says it is a Mac, but a Mac has no touch screen. */
export function isAppleMobile(): boolean {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
}

/** Opened from the Home Screen (or installed as an app), not in a browser tab. */
export function isInstalled(): boolean {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standalone || window.matchMedia("(display-mode: standalone)").matches;
}

function hasPush(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** The sign-up this browser already has, if any. Never registers the service worker by itself. */
async function existingSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Where this browser stands right now. */
export async function pushState(): Promise<PushState> {
  // Safari on an iPhone has no push in a tab, so ask for the Home Screen before saying "not supported".
  if (isAppleMobile() && !isInstalled()) return "install";
  if (!hasPush()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  try {
    return (await existingSubscription()) ? "on" : "off";
  } catch {
    return "off";
  }
}

/** The server's public key, from URL-safe base64 to the bytes the browser wants. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const view = new Uint8Array(a);
  return view.every((byte, i) => byte === b[i]);
}

/**
 * Turn it on: ask permission, start the service worker, sign up with the server's key and tell the server.
 * Returns where things stand afterwards ("off" if she did not answer the browser's question).
 */
export async function turnOn(publicKey: string): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission === "denied") return "blocked";
  if (permission !== "granted") return "off";
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const registration = await navigator.serviceWorker.ready;
  const key = keyBytes(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  // A sign-up made with another key (the server's keys were changed) cannot receive messages any more.
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  try {
    await api.subscribePush(subscription.toJSON() as PushSubscriptionInput);
  } catch (error) {
    // The server does not know this browser, so do not leave it half on.
    await subscription.unsubscribe().catch(() => {});
    throw error;
  }
  return "on";
}

/** Turn it off on this device: in the browser, and on the server. */
export async function turnOff(): Promise<PushState> {
  const subscription = await existingSubscription();
  if (!subscription) return "off";
  try {
    await api.unsubscribePush(subscription.endpoint);
  } finally {
    // Even if the server cannot be reached: once the browser lets go, the push service tells the server
    // the next time it sends, and the server forgets this browser then.
    await subscription.unsubscribe().catch(() => {});
  }
  return "off";
}
