# Development log

## M1 · Workspace foundation

Introduced private npm workspaces for the frontend and backend, a React preview
and shared lint and formatting rules. A single lockfile keeps both workspaces
installable from the repository root.

Verified the production build, linting and local Vite responses for the HTML,
JSX and CSS. The backend workspace currently contains only its package manifest.
