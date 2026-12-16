import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, type Mock, vi } from "vitest";
import { ToastProvider } from "../../components/ui/toast";
import { UpdatePushSetting } from "./UpdatePushSetting";
import { keyBytes } from "./updatePush";

// A stand-in of the right length only: not a real key, and nothing is sent anywhere.
const PUBLIC_KEY = btoa(String.fromCharCode(...new Array(65).fill(4)))
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/, "");
const ENDPOINT = "https://push.example.com/send/this-device";

interface Fake {
  calls: Array<{ path: string; body: unknown }>;
  subscription: { endpoint: string; unsubscribe: ReturnType<typeof vi.fn> } | null;
  register: ReturnType<typeof vi.fn>;
  requestPermission: Mock<() => Promise<NotificationPermission>>;
}

/** Stub the server and the browser's push pieces. Leave out `push` for a browser without them. */
function stub(options: {
  available?: boolean;
  push?: boolean;
  permission?: NotificationPermission;
  subscribed?: boolean;
  answer?: NotificationPermission;
  userAgent?: string;
}): Fake {
  const fake: Fake = {
    calls: [],
    subscription: null,
    register: vi.fn(async () => ({})),
    requestPermission: vi.fn(
      async (): Promise<NotificationPermission> => options.answer ?? "granted",
    ),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL, init?: RequestInit) => {
      const path = new URL(url).pathname;
      fake.calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (path === "/api/push") {
        const available = options.available ?? true;
        return Response.json({ available, publicKey: available ? PUBLIC_KEY : null });
      }
      if (path === "/api/push/subscribe") return Response.json({ subscribed: true });
      if (path === "/api/push/unsubscribe") return Response.json({ removed: 1 });
      return Response.json(
        { error: { code: "not_found", message: "No such route." } },
        { status: 404 },
      );
    }),
  );
  if (options.userAgent) {
    Object.defineProperty(navigator, "userAgent", { value: options.userAgent, configurable: true });
  }
  if (options.push === false) return fake;

  const makeSubscription = () => {
    const sub = {
      endpoint: ENDPOINT,
      options: { applicationServerKey: keyBytes(PUBLIC_KEY).buffer },
      unsubscribe: vi.fn(async () => {
        fake.subscription = null;
        return true;
      }),
      toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: "BNkey", auth: "secret" } }),
    };
    fake.subscription = sub;
    return sub;
  };
  if (options.subscribed) makeSubscription();
  const pushManager = {
    getSubscription: async () => fake.subscription,
    subscribe: vi.fn(async () => makeSubscription()),
  };
  const registration = { pushManager };
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: fake.register,
      ready: Promise.resolve(registration),
      getRegistration: async () =>
        fake.subscription || fake.register.mock.calls.length ? registration : undefined,
    },
  });
  vi.stubGlobal("PushManager", class {});
  const permission = { value: options.permission ?? "default" };
  vi.stubGlobal(
    "Notification",
    Object.assign(class {}, {
      get permission() {
        return permission.value;
      },
      requestPermission: async () => {
        permission.value = await fake.requestPermission();
        return permission.value;
      },
    }),
  );
  return fake;
}

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <UpdatePushSetting />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const theSwitch = () => screen.findByRole("switch", { name: "Tell me when the app is updated" });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // Remove the own properties the stubs added, back to jsdom's.
  delete (navigator as unknown as Record<string, unknown>).serviceWorker;
  delete (navigator as unknown as Record<string, unknown>).userAgent;
});

describe("the update notifications switch", () => {
  it("is hidden when the server cannot send push notifications", async () => {
    const fake = stub({ available: false });
    const { container } = show();
    await waitFor(() => expect(fake.calls.map((c) => c.path)).toContain("/api/push"));
    await new Promise((r) => setTimeout(r, 20));
    expect(container.querySelector("[data-testid=update-push]")).toBeNull();
  });

  it("says so when this browser has no push notifications", async () => {
    stub({ push: false });
    show();
    const sw = await theSwitch();
    expect(sw).toBeDisabled();
    expect(screen.getByText(/This browser cannot show notifications/)).toBeInTheDocument();
  });

  it("on an iPhone in Safari, says to add the app to the Home Screen first", async () => {
    stub({
      push: false,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
    });
    show();
    expect(await theSwitch()).toBeDisabled();
    expect(screen.getByText(/tap Share, then Add to Home Screen/)).toBeInTheDocument();
  });

  it("says where to allow them when the browser blocks them", async () => {
    stub({ permission: "denied" });
    show();
    expect(await theSwitch()).toBeDisabled();
    expect(screen.getByText(/allow them in the browser's settings/)).toBeInTheDocument();
  });

  it("turning it on asks permission, signs up with the server's key and tells the server", async () => {
    const fake = stub({});
    show();
    const sw = await theSwitch();
    expect(sw).not.toBeChecked();
    expect(screen.getByText(/For this device only/)).toBeInTheDocument();
    // Nothing is registered until she turns it on.
    expect(fake.register).not.toHaveBeenCalled();
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toBeChecked());
    expect(fake.requestPermission).toHaveBeenCalled();
    expect(fake.register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    expect(fake.calls.find((c) => c.path === "/api/push/subscribe")?.body).toEqual({
      endpoint: ENDPOINT,
      keys: { p256dh: "BNkey", auth: "secret" },
    });
  });

  it("stays off when she does not allow it, and shows blocked when she refuses", async () => {
    stub({ answer: "default" });
    show();
    let sw = await theSwitch();
    fireEvent.click(sw);
    await waitFor(() => expect(sw).not.toBeDisabled());
    expect(sw).not.toBeChecked();

    cleanup();
    vi.unstubAllGlobals();
    const fake = stub({ answer: "denied" });
    show();
    sw = await theSwitch();
    fireEvent.click(sw);
    await screen.findByText(/allow them in the browser's settings/);
    expect(fake.calls.some((c) => c.path === "/api/push/subscribe")).toBe(false);
  });

  it("turning it off signs off in the browser and on the server", async () => {
    const fake = stub({ permission: "granted", subscribed: true });
    const unsubscribe = fake.subscription?.unsubscribe;
    show();
    const sw = await theSwitch();
    await waitFor(() => expect(sw).toBeChecked());
    fireEvent.click(sw);
    await waitFor(() => expect(sw).not.toBeChecked());
    expect(fake.calls.find((c) => c.path === "/api/push/unsubscribe")?.body).toEqual({
      endpoint: ENDPOINT,
    });
    expect(unsubscribe).toHaveBeenCalled();
  });
});
