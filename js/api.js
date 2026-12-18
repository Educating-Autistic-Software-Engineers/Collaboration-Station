/**
 * Collaboration Station API layer.
 *
 * All network access to the backend goes through this file, so the backend
 * can be replaced without touching page code. Configure it in js/config.js;
 * the contract each route must serve is in docs/BACKEND.md.
 *
 * Exposes window.CS:
 *   CS.api.url(route, query)             -> absolute URL string for a route
 *   CS.api.fetch(route, { query, ...init }) -> Promise<Response>
 *   CS.api.beacon(route, body, query)    -> fire-and-forget POST that survives page unload
 *   CS.assets.url(fileName)              -> public URL of a stored asset
 *   CS.assets.baseUrl()                  -> asset base URL, with trailing slash
 *   CS.assets.thumbnailUrl(projectId)    -> project thumbnail URL
 *   CS.site.url(path)                    -> public URL of a page on this site
 *   CS.realtime.createClient({ name })   -> realtime (Ably-compatible) client
 */
(function (global) {
  "use strict";

  const config = global.CS_CONFIG || {};

  /**
   * Route table: route name -> service and path.
   * `auth` names the query parameter that carries the signed-in user's email;
   * routes that set it also get a `token` parameter with the session token.
   */
  const ROUTES = {
    // Accounts
    users: { service: "core", path: "/register" },
    "users.list": { service: "core", path: "/getAllItems", auth: "email" },
    "users.signup": { service: "core", path: "/test" },
    "users.ping": { service: "core", path: "/ping" },

    // Projects (rooms) and breakout rooms
    rooms: { service: "core", path: "/roomDB", auth: "user" },
    "rooms.breakouts": { service: "core", path: "/rooms/breakouts" },

    // Tasks and the AI task helper
    tasks: { service: "core", path: "/tasks" },
    "tasks.chat": { service: "core", path: "/task-chat" },
    "tasks.chatShare": { service: "core", path: "/task-chat/share" },

    // Chat history
    "messages.list": { service: "messages", path: "/RetrieveMessage" },
    "messages.add": { service: "messages", path: "/addMessage" },

    // Video meetings
    "meetings.create": { service: "video", path: "/create-meeting" },
    "meetings.join": { service: "video", path: "/join-meeting" },

    // Realtime tokens, activity logs and the Scratch VM
    "realtime.token": { service: "scratch", path: "/ablyToken" },
    "logs.workspace": { service: "scratch", path: "/blockPlacement" },
    "scratch.storage": { service: "scratch", path: "/s3-storage" },
    "scratch.images": { service: "scratch", path: "/images" },
    "scratch.assetId": { service: "scratch", path: "/assetID" },
    "scratch.mouseClick": { service: "scratch", path: "/mouse-click" },
  };

  const ABSOLUTE_URL = /^[a-z][a-z0-9+.-]*:\/\//i;

  function stripTrailingSlash(value) {
    return String(value).replace(/\/+$/, "");
  }

  function session(key) {
    try {
      return global.sessionStorage.getItem(key) || "";
    } catch (e) {
      return "";
    }
  }

  function resolveRoute(name) {
    const base = ROUTES[name];
    const override = (config.routes || {})[name];
    if (!base && !override) {
      throw new Error(`[CS] Unknown API route "${name}"`);
    }
    if (typeof override === "string") {
      return { ...base, path: override };
    }
    return { ...base, ...(override || {}) };
  }

  function serviceUrl(service) {
    const services = config.services || {};
    const base = services[service] || config.apiBaseUrl;
    if (!base) {
      throw new Error(
        `[CS] No URL configured for service "${service}". ` +
          `Set CS_CONFIG.apiBaseUrl or CS_CONFIG.services.${service} in js/config.js.`,
      );
    }
    return stripTrailingSlash(base);
  }

  function url(name, query = {}) {
    const route = resolveRoute(name);
    const raw = ABSOLUTE_URL.test(route.path)
      ? route.path
      : serviceUrl(route.service) + route.path;
    const target = new URL(raw, global.location.href);

    if (route.auth) {
      target.searchParams.set(route.auth, session("email"));
      target.searchParams.set("token", session("token"));
    }
    Object.entries(query || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        target.searchParams.set(key, String(value));
      }
    });
    return target.toString();
  }

  function apiFetch(name, options = {}) {
    const { query, ...init } = options;
    const target = url(name, query);
    const method = (init.method || "GET").toUpperCase();
    if (config.debug) {
      console.debug(`[CS] ${method} ${name}`, target);
    }
    if (typeof config.transport === "function") {
      return Promise.resolve(
        config.transport(target, init, { route: name, method, query: query || {} }),
      );
    }
    return global.fetch(target, init);
  }

  function beacon(name, body, query) {
    if (typeof config.transport !== "function" && global.navigator?.sendBeacon) {
      return global.navigator.sendBeacon(url(name, query), body);
    }
    apiFetch(name, { method: "POST", body, query, keepalive: true }).catch(() => {});
    return true;
  }

  function assetBaseUrl() {
    return stripTrailingSlash(config.assetBaseUrl || "") + "/";
  }

  const assets = {
    baseUrl: assetBaseUrl,
    url: (fileName) => assetBaseUrl() + fileName,
    thumbnailUrl: (projectId) => assetBaseUrl() + `${projectId}.png`,
  };

  const site = {
    url(path) {
      const base = config.siteUrl
        ? stripTrailingSlash(config.siteUrl) + "/"
        : global.location.href;
      return new URL(path, base).toString();
    },
  };

  const realtime = {
    createClient(options = {}) {
      const settings = config.realtime || {};
      if (typeof settings.createClient === "function") {
        return settings.createClient(options);
      }
      if (!global.Ably) {
        throw new Error(
          "[CS] Ably is not loaded. Include the Ably script or set CS_CONFIG.realtime.createClient.",
        );
      }
      return new global.Ably.Realtime({
        authUrl: url("realtime.token", { name: options.name }),
        ...(settings.options || {}),
      });
    },
  };

  global.CS = {
    config,
    routes: ROUTES,
    api: { url, fetch: apiFetch, beacon, serviceUrl },
    assets,
    site,
    realtime,
  };
})(window);
