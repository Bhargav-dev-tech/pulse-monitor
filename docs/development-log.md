# Development log

## M1 · Workspace foundation

Introduced private npm workspaces for the frontend and backend, a React preview
and shared lint and formatting rules. A single lockfile keeps both workspaces
installable from the repository root.

Verified the production build, linting and local Vite responses for the HTML,
JSX and CSS.

## M1 · Express health endpoint

Separated Express setup from the listening server. Added a local health route,
bounded JSON parsing and consistent error responses. The endpoint reports API
availability only until the database connection is implemented.

Six Vitest and Supertest cases passed for health, unknown routes, malformed JSON,
oversized payloads, unsupported encoding and unexpected asynchronous errors.
Starting the server separately also returned HTTP 200 from the health route.
