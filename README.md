# Pulse

Pulse is an API monitoring project for developers who need to see which endpoints
are available, how quickly they respond and how their health changes over time.

The current milestone provides a local React preview and shared development tools.
The API, database and scheduled checks are planned.

## Run locally

Use Node.js 24 or newer with npm. From the repository root, run

```sh
npm ci
npm run dev:frontend
```

Open the local URL printed by Vite. The preview needs no environment variables
or database. Stop the server with Ctrl+C.

## Development

| Command                | Purpose                                  |
| ---------------------- | ---------------------------------------- |
| `npm run lint`         | Check JavaScript and JSX with ESLint     |
| `npm run format:check` | Check formatting with Prettier           |
| `npm run format`       | Apply Prettier formatting                |
| `npm run build`        | Build the frontend into `frontend/dist/` |

The root npm workspace manages a single lockfile for `frontend/` (React and Vite)
and `backend/` (reserved for Express and Mongoose). The first automated tests
will accompany the Express health endpoint.

## Project notes

- [Architecture and design decisions](docs/architecture.md)
- [Development log](docs/development-log.md)
- [Code0 experience](docs/code0-experience.md)
