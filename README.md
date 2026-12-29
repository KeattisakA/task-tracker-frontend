# Frontend

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.3.0.

## Docker with the Laravel backend

The two repositories have separate Compose projects. Start the configured backend first so it creates the `task-tracker_default` network and runs the Laravel `app` and `queue` services. From the frontend repository, assuming the backend is in `../backend`:

```sh
docker compose -f ../backend/docker-compose.yml up -d
docker compose up -d --build --wait
docker compose ps
```

If the backend is already running, skip the first command. Open [Task Tracker](http://localhost:8080/). The port is bound to loopback. Set `FRONTEND_PORT` in the shell before starting Compose to choose a different host port.

Node.js 22 builds Angular in the first stage. The final image runs unprivileged Nginx and serves the production bundle. Rebuild with `docker compose up -d --build --wait` after editing the app. For live reload, keep using `ng serve` on port 4200.

Nginx serves Angular routes such as `/register` even on refresh. It proxies `/api` to `http://app:8000` through the shared Docker network, preserving the original host, port and query string for signed links. The browser uses the same origin for the UI and API. Nginx accepts request bodies up to 8 MB so Laravel can handle 5 MB attachments plus multipart headers.

### Verify and stop

The frontend health check verifies that Nginx serves the Angular entry page. To check Laravel separately, run these commands without an authentication token:

```sh
curl -i http://localhost:8080/register
curl -i -H "Accept: application/json" http://localhost:8080/api/user
```

Expect HTML with status 200 for the first request and a JSON 401 response for the second. A 502 usually means the `app` service is unavailable. Check `docker compose -f ../backend/docker-compose.yml ps` and `docker compose logs frontend`.

Run `docker compose down` from the frontend folder to remove only the frontend. If stopping both projects, bring the frontend down first so the backend can remove its network.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## API configuration

- `ng serve` uses `src/environments/environment.development.ts`. The dev server forwards `/api/**` to Laravel at `http://127.0.0.1:8000` through `proxy.conf.json`.
- `ng build` uses `src/environments/environment.ts`. The default `/api` points to Laravel on the same origin. For a separate production API host, set `apiUrl` to its full API base URL without a trailing slash before building.

Environment values are bundled into the frontend. Keep credentials and secrets on the server.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
