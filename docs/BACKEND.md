# Backend contract

The Collaboration Station frontend is a static site. It reaches every backend
through named **routes** defined in [`js/api.js`](../js/api.js) and configured
in [`js/config.js`](../js/config.js). Any server that serves the routes below
can replace the original AWS backend (API Gateway + Lambda + DynamoDB + S3 +
CloudFront + Chime), whether it uses PostgreSQL, MySQL, SQLite, MongoDB,
Firebase, Supabase or something else.

This document describes the contract from the client's side: the requests the
site sends and the response fields it reads. Fields not listed here are
ignored, so your backend may return more. The original AWS implementation of
these routes is mirrored in [`lambdas/`](../lambdas/); use it as a reference
when a detail here is unclear.

- [How a request is built](#how-a-request-is-built)
- [Services](#services)
- [Routes](#routes)
  - [Accounts](#accounts)
  - [Projects (rooms)](#projects-rooms)
  - [Breakout rooms](#breakout-rooms)
  - [Tasks and the AI helper](#tasks-and-the-ai-helper)
  - [Chat history](#chat-history)
  - [Video meetings](#video-meetings)
  - [Scratch VM, assets and logs](#scratch-vm-assets-and-logs)
  - [Realtime tokens](#realtime-tokens)
- [Asset storage](#asset-storage)
- [Realtime channels](#realtime-channels)
- [Using a database without an HTTP server](#using-a-database-without-an-http-server)
- [CORS](#cors)

## How a request is built

```
<service base URL><route path>?<query>
```

- The **service base URL** is `CS_CONFIG.services.<service>`, or
  `CS_CONFIG.apiBaseUrl` when that service is blank.
- The **route path** is the default listed below, unless overridden in
  `CS_CONFIG.routes`.
- Routes marked **auth** get the signed-in user's email (from the login
  response's `requestId`) and session `token` added to the query string.
- Request bodies are JSON unless noted. Some requests deliberately send no
  `Content-Type` header so that browsers skip the CORS preflight. Parse the
  body as JSON whatever the header says.

## Services

| Service    | Routes                                                         |
| ---------- | -------------------------------------------------------------- |
| `core`     | accounts, projects, breakout rooms, tasks, AI task helper      |
| `messages` | chat history                                                   |
| `video`    | video meeting creation and join                                |
| `scratch`  | Scratch project saves, asset uploads, activity logs, realtime tokens |

A single server can serve all four: set `apiBaseUrl` and leave `services` empty.

## Routes

### Accounts

#### `users`: `/register`

| Method | Used for | Request | Response the client reads |
| --- | --- | --- | --- |
| `GET` | Log in / load profile | query `email`, `password` (or `hashedPassword`, a SHA-256 hex digest) | `200` with `{ requestId, name, role, token, projects }`. `requestId` is the user's email, `projects` is a comma-separated string of project ids (`"12, 15"`). Any non-2xx status means the login failed. |
| `PATCH` | Add a project to a user | `{ email, projects }`, where `projects` is a single project id to append | `2xx` on success |
| `POST` | Admin page: bulk save users | `[{ name, email, projects, role }]`, where `projects` is a comma-separated id string | `2xx` on success |

#### `users.list`: `/getAllItems` (auth, user param `email`)

`GET` returns `{ requests: [User] }`, where each user has `email`, `name`,
`role`, `projects` and optionally `group`. The projects page lists users whose
`group` is `"P1"`.

#### `users.signup`: `/test`

`POST { email, password }`, where `password` is a SHA-256 hex digest. Returns `2xx` on success, or
an error status with `{ Message }`, which is shown to the user.

#### `users.ping`: `/ping`

`PATCH { email }`. Records that the user is active. Any JSON response.

### Projects (rooms)

#### `rooms`: `/roomDB` (auth, user param `user`)

A **room** record:

```jsonc
{
  "room_id": "12",          // breakout rooms use "<baseId>:<n>", e.g. "12:2"
  "name": "Space Game",
  "icon": "default",
  "editors": ["owner@example.com", "student@example.com"], // first entry is the owner
  "tasks": ["task-id-1"],   // ids of tasks assigned to this project
  "breakouts": 3,           // number of breakout rooms
  "shared_vc": false,       // one video call for all breakout rooms
  "view_only": false,       // breakout rooms only
  "meetingID": "..."        // current video meeting id
}
```

| Method | Query | Body | Response |
| --- | --- | --- | --- |
| `GET` | (none) | | `{ requests: [Room] }`, all rooms visible to the user |
| `GET` | `roomId` | | `{ request: Room }`, one room (`404` or `{}` if missing) |
| `POST` | `method=new` | `{ name }` | `{ Item: "<newRoomId>" }`; creates a room |
| `POST` | (none) | `[{ room_id, name }]` | `2xx`; admin bulk save |
| `PATCH` | | `{ roomID, user }` | `2xx`; adds `user` to the room's `editors` |
| `PATCH` | | `{ roomID, shared_vc }` | `2xx`; updates the shared video flag |
| `PUT` | | `{ room_id, meetingID }` | `2xx`; stores the current video meeting id |

### Breakout rooms

#### `rooms.breakouts`: `/rooms/breakouts`

| Method | Query / body | Response |
| --- | --- | --- |
| `GET` | query `room`, `user` | `{ redirect: n }`: the breakout room number the user is assigned to (`0` = main room) |
| `GET` | query `room`, `batch` (comma-separated emails) | `{ assignments: [{ id: "<room>:<email>", redirect: n }], shared_vc }` (a bare array is also accepted) |
| `POST` | `{ room, roomnum, view_only, shared_vc }` | `2xx`; saves the settings of breakout room `roomnum` |
| `POST` | `{ room, user, roomnum, view_only }` | `2xx`; assigns `user` to breakout room `roomnum` (`0` = main room) |

### Tasks and the AI helper

#### `tasks`: `/tasks`

A **task** record:

```jsonc
{
  "task_id": "abc123",
  "task_content": "Make the cat jump",
  "room_assigned": "12",
  "users_assigned": "a@example.com,b@example.com", // string or array
  "emoji": "📝",
  "completed": false,
  "archived": false,
  "time_created": 1718000000          // seconds or milliseconds
}
```

| Method | Query | Body | Response |
| --- | --- | --- | --- |
| `POST` | `batchRequest=true` | `{ ids: "id1,id2" }` | `{ tasks: [Task] }` |
| `POST` | | `{ task_content, room_assigned, users_assigned, emoji }` | `2xx`; creates a task and adds its id to the room's `tasks` |
| `PATCH` | | `{ task_id, completed, room_assigned }` | `2xx` |
| `PATCH` | | `{ task_id, archived: true, room_assigned }` | `2xx` |
| `PATCH` | | `{ task_id, users_assigned: [emails] }` | `2xx`, or `404` if the task does not exist |

#### `tasks.chat`: `/task-chat`

The AI helper. Back it with any LLM.

- `POST` JSON: `{ inputText, dbcontext: { roomAssigned, taskID, username }, ... }`
  (an Amazon Bedrock Agent–style envelope; only `inputText` and `dbcontext` matter)
- `POST` `text/plain`: the prompt as the raw body

Both return `{ response }` (or `{ message }`) holding the model's answer as a string.

#### `tasks.chatShare`: `/task-chat/share`

`PATCH { project_id, message, breakout_id, user, task_id }`. Records that a
teacher shared an AI answer with the room. `2xx`.

### Chat history

#### `messages.list`: `/RetrieveMessage`

`GET` query `id` (project id), `breakout_id`. Returns an array of
`{ Username, Message, color, Time }`, **newest first**.

#### `messages.add`: `/addMessage`

`POST { id, project_id, Username, Message, Time, Date, breakout_id }`, where `Time` is a display string and `Date` an ISO timestamp. `2xx`.

### Video meetings

The browser client uses the [Amazon Chime SDK for JavaScript](https://github.com/aws/amazon-chime-sdk-js)
(bundled in `js/chime-sdk.js`), so these routes must return Chime meeting
objects. They are typically thin wrappers around Chime's `CreateMeeting` and
`CreateAttendee` APIs.

| Route | Path | Request | Response |
| --- | --- | --- | --- |
| `meetings.create` | `/create-meeting` | `POST`, no body | `{ Meeting: { MeetingId, ... } }` |
| `meetings.join` | `/join-meeting` | `POST { meetingId, userId }` | `{ Meeting, Attendee }` |

To use another video provider, replace `js/cogs/video_rooms.js`; the rest of
the site does not depend on Chime.

### Scratch VM, assets and logs

These routes are called by the bundled Scratch GUI in `/vm`, which reads the
same `js/config.js`.

| Route | Path | Request | Response |
| --- | --- | --- | --- |
| `scratch.storage` | `/s3-storage` | `POST` text body `"<roomId>~\|@^\|@\|~<project JSON>"` saves a project version | `2xx` |
| `scratch.storage` | `/s3-storage` | `POST { key: roomId, versionOffset }` loads a version (`0` = latest, `1` = one save back, ...) | `{ versionData, versionOffset }`. A `404` or `versionData: "EMT"` means the room has never been saved |
| `scratch.images` | `/images` | `POST` query `fileName`, `cd=attachment`; body is the raw SVG text, base64 PNG, or `{ file: <base64> }` for sounds | `2xx`. Store the file so it is served at `${assetBaseUrl}/${fileName}` |
| `scratch.assetId` | `/assetID` | `POST [costume]` | (legacy, currently unused) |
| `scratch.mouseClick` | `/mouse-click` | `POST { user, room, x, y, ... }` | analytics, any response |
| `logs.workspace` | `/blockPlacement` | `POST` JSON event (block moves, room events), also sent via `navigator.sendBeacon` | analytics, any response |

## Asset storage

Uploaded costumes, sounds and project thumbnails (`<roomId>.png`) are read
directly from `CS_CONFIG.assetBaseUrl` as `${assetBaseUrl}/${fileName}`. Any
public file host works: S3/CloudFront, Google Cloud Storage, Cloudflare R2,
MinIO, or a folder served by nginx. The `scratch.images` route writes the files; the asset host serves them.

## Realtime channels

Chat, presence, breaks and live Scratch collaboration run over a realtime pub/sub
service, [Ably](https://ably.com) by default. The `realtime.token` route
(`/ablyToken?name=<display name>`) must return an
[Ably TokenRequest](https://ably.com/docs/auth/token) signed with your Ably API key.

To use another provider on the site pages, set `CS_CONFIG.realtime.createClient`
to a function that returns an object with Ably's Realtime interface. The
channels and events used are:

| Channel | Events |
| --- | --- |
| `room:<projectId>[:<breakout>]` | presence (`{ email, name }`), `chat`, `break`, `removeParticipant`, `end_meeting`, `disable_messages` |
| `room:<projectId>[:<breakout>]_inner` | Scratch VM sync |
| `room:<projectId>:control` | `breakout_refresh` |

The Scratch VM bundle imports the Ably SDK directly. It reads its token from
the `realtime.token` route, but swapping the provider there means rebuilding the
[GUI repository](https://github.com/Educating-Autistic-Software-Engineers/CollaborationStationGUI).

## Using a database without an HTTP server

The site pages send every request through `CS.api.fetch`. Setting
`CS_CONFIG.transport` replaces HTTP with your own function, so a browser SDK
(Firebase, Supabase, PocketBase, ...) can serve the routes directly:

```js
// js/config.js
window.CS_CONFIG = {
  // ...
  transport: async (url, init, { route, method, query }) => {
    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), { status });

    if (route === "rooms" && method === "GET" && query.roomId) {
      const { data } = await supabase.from("rooms").select().eq("room_id", query.roomId).single();
      return json({ request: data });
    }
    // ...other routes...
    return fetch(url, init); // fall back to HTTP for anything not handled
  },
};
```

The Scratch VM bundle does not use the transport; it always calls the `scratch`
service over HTTP.

## CORS

When the API is on a different origin from the site, every service must answer
CORS preflights from the site's origin. It must allow the `GET`, `POST`,
`PATCH` and `PUT` methods and the `Content-Type`, `Content-Disposition` and
`Accept` headers.
