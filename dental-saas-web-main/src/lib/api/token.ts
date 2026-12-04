/**
 * Token management for the HTTP client
 * Keeps token in memory with sessionStorage/localStorage synchronization.
 */

const TOKEN_KEY = "dental_auth_token";

let inMemoryToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export const tokenStorage = {
  get(): string | null {
    if (inMemoryToken) {
      return inMemoryToken;
    }

    if (typeof window !== "undefined") {
      // Check sessionStorage first (per-tab scope), then localStorage (persistent)
      const sessionToken = sessionStorage.getItem(TOKEN_KEY);
      if (sessionToken) {
        inMemoryToken = sessionToken;
        return sessionToken;
      }

      const localToken = localStorage.getItem(TOKEN_KEY);
      if (localToken) {
        inMemoryToken = localToken;
        return localToken;
      }
    }

    return null;
  },

  set(token: string, remember: boolean = false): void {
    inMemoryToken = token;
    if (typeof window !== "undefined") {
      sessionStorage.setItem(TOKEN_KEY, token);
      if (remember) {
        localStorage.setItem(TOKEN_KEY, token);
      } else {
        localStorage.removeItem(TOKEN_KEY);
      }
    }
  },

  clear(): void {
    inMemoryToken = null;
    if (typeof window !== "undefined") {
      sessionStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TOKEN_KEY);
    }
  },

  onUnauthorized(handler: () => void): () => void {
    unauthorizedHandler = handler;
    return () => {
      if (unauthorizedHandler === handler) {
        unauthorizedHandler = null;
      }
    };
  },

  triggerUnauthorized(): void {
    tokenStorage.clear();
    if (unauthorizedHandler) {
      unauthorizedHandler();
    } else if (typeof window !== "undefined") {
      // Fallback redirect if no React context handler is mounted yet
      if (!window.location.pathname.startsWith("/signin")) {
        window.location.href = "/signin";
      }
    }
  },
};
