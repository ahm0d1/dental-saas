import Echo from "laravel-echo";
import Pusher from "pusher-js";

declare global {
  interface Window {
    Pusher: typeof Pusher;
  }
}

export type EchoInstance = Echo<"pusher" | "reverb">;

function getBroadcastAuthEndpoint(): string {
  const explicit = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (explicit) {
    return `${explicit.replace(/\/+$/, "")}/broadcasting/auth`;
  }
  const apiBase =
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://127.0.0.1:8000/api/v1";
  const origin = apiBase.replace(/\/api\/v1\/?$/, "");
  return `${origin}/broadcasting/auth`;
}

function createEcho(token: string): EchoInstance {
  window.Pusher = Pusher;

  const authEndpoint = getBroadcastAuthEndpoint();
  const authHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };

  const driver = process.env.NEXT_PUBLIC_BROADCAST_DRIVER?.trim() || "reverb";

  if (driver === "pusher") {
    return new Echo({
      broadcaster: "pusher",
      key: process.env.NEXT_PUBLIC_PUSHER_KEY,
      cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER,
      forceTLS: true,
      authEndpoint,
      auth: { headers: authHeaders },
    });
  }

  const wsPort = Number(process.env.NEXT_PUBLIC_REVERB_PORT || "8080");
  return new Echo({
    broadcaster: "reverb",
    key: process.env.NEXT_PUBLIC_REVERB_APP_KEY,
    wsHost: process.env.NEXT_PUBLIC_REVERB_HOST || "127.0.0.1",
    wsPort,
    wssPort: wsPort,
    forceTLS: false,
    enabledTransports: ["ws", "wss"],
    authEndpoint,
    auth: { headers: authHeaders },
  });
}

let echoInstance: EchoInstance | null = null;
let echoToken: string | null = null;

export function getEcho(token: string): EchoInstance {
  if (typeof window === "undefined") {
    throw new Error("getEcho must be called on the client");
  }

  if (echoInstance && echoToken !== token) {
    destroyEcho();
  }

  if (!echoInstance) {
    echoInstance = createEcho(token);
    echoToken = token;
  }

  return echoInstance;
}

export function destroyEcho(): void {
  if (echoInstance) {
    echoInstance.disconnect();
    echoInstance = null;
    echoToken = null;
  }
}
