<div align="center">
  <a href="https://loophole.honnold.me">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
      <img src="docs/images/logo-light.svg" alt="Loophole logo" height="96">
    </picture>
  </a>
  <h1>Loophole</h1>
  <p>Play Slitherlink, the loop logic puzzle, free in your browser.</p>
  <p>
    <a href="https://loophole.honnold.me"><b>Play now</b></a>
    &middot;
    <a href="https://loophole.honnold.me/how-to-play">How to play</a>
    &middot;
    <a href="https://github.com/jhonnold/loophole/issues">Report a bug</a>
  </p>
  <p>
    <a href="https://github.com/jhonnold/loophole/actions/workflows/ci.yml"><img src="https://github.com/jhonnold/loophole/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  </p>
</div>

<a href="https://loophole.honnold.me">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/play-dark.png">
    <img src="docs/images/play-light.png" alt="A 10×10 Slitherlink puzzle on Loophole, partly solved, with the timer, the hint button and the keyboard shortcuts beside it">
  </picture>
</a>

## About

In Slitherlink you draw one closed loop along the edges of a grid. Each number says how many of its four sides the loop uses.

Loophole makes these puzzles and checks that each one has exactly one solution. You can play them on a phone or a desktop, and you don't need an account.

- Every day there is a new 5×5 and a new 10×10 puzzle, the same for everyone.
- You can ask for a new puzzle at easy, medium or hard.
- A hint shows the next line and the technique that leads to it. If no technique does, the hint takes a line from the solution.
- The [techniques page](https://loophole.honnold.me/techniques) explains each technique with pictures.
- The editor tells you as you place numbers whether your puzzle has one solution.
- With an account you can publish your puzzles, get a rank in the dailies and continue on another device. An admin approves each account.

### Built with

- [TypeScript](https://www.typescriptlang.org) and [Bun](https://bun.sh)
- [SvelteKit](https://svelte.dev/docs/kit) for the web app
- [Hono](https://hono.dev) and SQLite for the API and the job worker
- [Garage](https://garagehq.deuxfleurs.fr) for blob storage

## Getting started

### Prerequisites

- [Bun](https://bun.sh) 1.4.5
- Docker with Compose, for the full stack

### Web app only

This is the quickest way to see a board. It needs no Docker.

```sh
git clone https://github.com/jhonnold/loophole.git
cd loophole
bun install
bun run dev:web
```

Open http://localhost:5173/play/medium-10. The daily puzzles and the puzzle library need the full stack.

### Full stack

1. Start Garage and copy the development settings:

   ```sh
   docker compose up -d
   ./scripts/garage-init.sh
   cp .env.example .env
   ```

2. Start each of these in its own terminal:

   ```sh
   bun run dev:api
   bun run dev:worker
   bun run dev:web
   ```

3. Open http://localhost:5173. The worker makes the daily puzzles when it starts.

[Development](docs/DEVELOPMENT.md) has the rest: accounts, tests and every script.

## Documentation

| Guide | What is in it |
|---|---|
| [Development](docs/DEVELOPMENT.md) | Each part of the local setup, the scripts and the repository layout |
| [Operations](docs/OPERATIONS.md) | Production deployment, monitoring and backups |
| [Product requirements](docs/PRD.md) | What Loophole does, and why |
| [Wire format](docs/FORMAT.md) | How puzzles and boards are written as text |
| [API](openapi.yaml) | The OpenAPI document |
| [Testing](docs/TESTING.md) | How the tests are organized |
| [Design kit](docs/design/README.md) | Colours, type and screens |
| [Decision log](docs/DECISIONS.md) | Decisions made during the build, and the reasons |

## Contributing

To report a bug or suggest an idea, open an [issue](https://github.com/jhonnold/loophole/issues). For a security problem, use a [private report](https://github.com/jhonnold/loophole/security/advisories/new).

Before you open a pull request, run the full check:

```sh
bun run check
```

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org). Each merge to `main` goes live on [loophole.honnold.me](https://loophole.honnold.me).

## License

Loophole is available under the [MIT License](LICENSE).

## Contact

For questions, join the [Loophole server on Discord](https://discord.gg/tBJJxhUNKp).
