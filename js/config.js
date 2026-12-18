/**
 * Collaboration Station runtime configuration.
 *
 * This is the only file you need to edit to point the site at your own
 * backend. Every page, and the bundled Scratch VM in /vm, loads it before
 * any other script, followed by js/api.js, which reads it.
 *
 * - The URL of every API call is built from `apiBaseUrl`, `services` and `routes`.
 * - Every route, and the request and response each one expects, is listed in
 *   docs/BACKEND.md. Any server that serves that contract works, whatever
 *   database it uses.
 * - To skip HTTP altogether (for example, to call Firebase or Supabase from
 *   the browser), set `transport` (see below).
 *
 * The values below point at the EdASE hosted deployment. Replace them with
 * your own when you self-host.
 */
window.CS_CONFIG = {
  /**
   * Default base URL for every API route. A service in `services` left
   * blank falls back to this, so a single backend only needs this line.
   * May be relative ("/api") when the backend is served from the same origin.
   */
  apiBaseUrl: "",

  /**
   * Base URLs per service, for when the API is split across servers.
   * Route names and the service each one belongs to are in js/api.js and docs/BACKEND.md.
   *   core     - accounts, projects (rooms), breakout rooms, tasks, AI task chat
   *   scratch  - Scratch VM: project saves, asset uploads, event logs, realtime tokens
   *   messages - chat history
   *   video    - video meeting creation and join
   */
  services: {
    core: "https://p497lzzlxf.execute-api.us-east-2.amazonaws.com/v1",
    scratch: "https://0dhyl8bktg.execute-api.us-east-2.amazonaws.com/scratchBlock",
    messages: "https://lo4iehk4j4.execute-api.us-east-2.amazonaws.com/messages",
    video: "https://peagtcdu93.execute-api.us-east-2.amazonaws.com/Stage1",
  },

  /**
   * Optional per-route overrides, keyed by route name. A value may be
   *   - a path, resolved against the route's service:   "rooms": "/projects"
   *   - an absolute URL, used as is:                     "tasks.chat": "https://ai.example.com/chat"
   *   - an object:                                       "messages.list": { service: "core", path: "/messages" }
   */
  routes: {},

  /**
   * Public base URL of the file store that holds uploaded Scratch assets and
   * project thumbnails. Files are read from `${assetBaseUrl}/${fileName}`
   * (an S3 bucket behind CloudFront, a GCS or R2 bucket, MinIO, nginx, ...).
   */
  assetBaseUrl: "https://d3pl0tx5n82s71.cloudfront.net",

  /**
   * Public URL of this site, used in "Share" links. Leave blank to use the
   * address the site is currently served from.
   */
  siteUrl: "",

  /**
   * Realtime messaging (chat, presence, live Scratch sync).
   * The default provider is Ably: the browser gets a token from the
   * `realtime.token` route. To use another provider, set `createClient` to a
   * function ({ name }) => client that returns an object with Ably's
   * Realtime interface (connection.on/once, channels.get, publish,
   * subscribe, presence.enter/get/subscribe).
   * The Scratch VM bundle always uses Ably.
   */
  realtime: {
    provider: "ably",
    createClient: null,
  },

  /**
   * Optional replacement for HTTP. When set, every API call made by the site
   * pages goes through this function instead of window.fetch:
   *
   *   transport: async (url, init, { route, method, query }) => Response
   *
   * `route` is the route name (see docs/BACKEND.md), `query` the parameters
   * already in `url`, and `init` the usual fetch options. Return a standard
   * Response, e.g. `new Response(JSON.stringify(data), { status: 200 })`.
   * The Scratch VM bundle still makes its own HTTP calls to the `scratch`
   * service.
   */
  transport: null,

  /** Log API calls to the browser console. */
  debug: false,
};
