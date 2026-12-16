# Pulse

Pulse is an API monitoring project for developers who need to see which endpoints
are available, how quickly they respond and how their health changes over time.

The current milestone provides a local React preview and an Express health
endpoint. MongoDB integration and endpoint monitoring are planned.

## Run locally

Use Node.js 24 or newer with npm. From the repository root, run

```sh
npm ci
npm run dev:backend
```

In a second terminal, run `npm run dev:frontend` and open the URL printed by
Vite. The two processes run independently and require no environment variables
or database yet. Stop each with Ctrl+C.

## API

Run `curl http://127.0.0.1:5000/api/v1/health` to check that Express is
responding. A successful request returns HTTP 200 with the following body.

```json
{ "data": { "status": "ok" } }
```

This reports API availability only. Errors use `{ "error": { "code": "...", "message": "..." } }`.
Unknown routes return 404. The JSON parser rejects malformed bodies (400),
bodies over 16 KiB (413) and unsupported encodings including compression (415).

## Development

| Command                | Purpose                                  |
| ---------------------- | ---------------------------------------- |
| `npm test`             | Run all available workspace test suites  |
| `npm run test:backend` | Run the API integration tests            |
| `npm run lint`         | Check JavaScript and JSX with ESLint     |
| `npm run format:check` | Check formatting with Prettier           |
| `npm run format`       | Apply Prettier formatting                |
| `npm run build`        | Build the frontend into `frontend/dist/` |

The root npm workspace manages a single lockfile for `frontend/` (React and Vite)
and `backend/` (Express). Vitest runs the API tests. Supertest sends requests
directly to the Express application using temporary ports, so you can run tests
with the development server stopped.

## Project notes

- [Architecture and design decisions](docs/architecture.md)
- [Development log](docs/development-log.md)
- [Code0 experience](docs/code0-experience.md)
