# JTK

Personal tracker with a FastAPI + MongoDB backend and an Angular dashboard frontend.

## Project structure

| Path | What |
| --- | --- |
| `backend/` | FastAPI API under `/api/v1` (port 5000): `routes/`, `models/`, `db/` (MongoDB), `app/`, `test/` |
| `frontend/` | Angular 21 dashboard (port 4200), built with [Angular CLI](https://github.com/angular/angular-cli) 21.2.1 |
| `data/` | Scripts that export the activity sheet and bank statement PDFs to `data/output/` (statements and output are git ignored) |
| `docker/` | Compose setup and `setup.sh`; Dockerfiles come from git submodules |
| `env/` | Python environment (Poetry) and the git-ignored `env/.env` settings; a git submodule |
| `certs/` | Scripts and output for the self-signed HTTPS certificate |
| `agent.md` | Notes on structure and conventions for contributors and agents |
## Backend

Run from the repository root with MongoDB running and `env/.env` present:

```bash
PYTHONPATH=.:backend python backend/index.py
```

API docs are at `http://localhost:5000/api/v1/docs`. Tests live in `backend/test/` (`pytest`). Note that `backend/test/tests/test_generate.py` **resets the activity database** before importing `data/output/2026-LOG_tracker.json`.

## Running with Docker

[`docker/setup.sh`](docker/setup.sh) builds and starts the frontend, backend and MongoDB containers. It needs Docker with the Compose plugin and Bash.

1. From the repository root, pull the submodules, which contain the Dockerfiles and Python requirements:

   ```bash
   git submodule update --init --recursive
   ```

2. Create `env/.env`. It is not in git, and the backend does not start without it. It can be empty, in which case the defaults match the MongoDB container.

3. Build the images and start the containers. The script uses relative paths, so run it from `docker/`:

   ```bash
   cd docker
   bash setup.sh --build --start
   ```

| Service | Address |
| --- | --- |
| Dashboard | `https://localhost` or `http://localhost:8080` |
| API docs | `http://localhost:5000/api/v1/docs` |
| MongoDB | `localhost:27017` |

The browser warns about the HTTPS certificate because it is self-signed. It is generated in `certs/ssl/` on the first start if there is none.

Options can be combined:

| Option | What it does |
| --- | --- |
| `-b`, `--build` | Build the images. Needed again after changing the frontend |
| `-s`, `--start` | Start the containers |
| `-f`, `--force-recreate` | With `--start`, recreate the containers even if nothing changed |
| `-p`, `--stop` | Stop and remove **all** containers |
| `-c`, `--clean` | Same as `--stop`, and also delete all unused images, networks, volumes and build cache |
| `-h`, `--help` | Show the help |

> **Warning:** `--stop` and `--clean` affect every Docker container on the machine, not only the ones from this project. To stop only this project, run `docker compose down` from `docker/`.

The database is stored in `/datadrive/mongodb` on the host, so it survives all of these.

## Frontend
### Dashboard

Every dashboard has its own folder in `src/app/view/` and uses the shared template in `src/app/shared/dashboard/`. Activities is the first. See [agent.md](agent.md) for the structure and how to add another.

The Transactions overview reports income and expenses separately. Transfers and review items are
excluded from its statistics; the table still shows review items. Period averages use complete
periods when available, otherwise they are projected from the selected date range. The Cash flow
tab groups smaller categories in its Sankey diagram and shows recorded movements, not an allocation
of income to expenses. The trend, breakdown, weekday and Cash flow charts can group by
category or subcategory; subcategory labels include their parent category, and missing values are
shown explicitly. A subcategory filter also applies to the overview charts and transaction table.
The trend, weekday and Cash flow charts group smaller categories for readability.

![Activities dashboard with sample data](frontend/docs/dashboard.png)

### Development server

From `frontend/`. The backend has to be running on port 5000 (set in `src/environments/environment.ts`). Then run:

```bash
npm start
```

Open `http://localhost:4200/`. The application reloads whenever you modify any of the source files.

### Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

### Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

### Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

### Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

### Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.


