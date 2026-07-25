# Project Context

## Current state

This repository is the clean monorepo snapshot for the Unitree Go2 project.
It combines the current DimOS working tree under `dimos/` with the robot-facing
parts of the friend Agent repository under `agent/`.

The intended product chain is:

`input -> Agent Webhook Gateway :8080 -> MCP Wrapper :9991 -> one
dimos-dog-mcp Runtime :9990 -> DimOS -> Go2`.

Only one process may own the Go2 WebRTC connection and the DimOS robot-control
ports. The DimOS Native hardware mode and the friend `dimos-dog-mcp` product
Runtime are alternative launch paths, not processes that may run together.

## Repository policy

Committed:

- Python, Swift and TypeScript source;
- dependency manifests and lock files;
- tests, configuration templates, documentation and plans;
- original upstream licenses and copyright headers.

Not committed:

- virtual environments, `node_modules`, caches and build output;
- model weights, LFS payloads, replay/robot databases and maps;
- logs, screenshots, videos, Rerun recordings and spatial-memory state;
- compiled `.app` bundles;
- API keys, Unitree AES keys, `.env` files or machine-specific credentials.

Runtime assets must be provisioned locally. The macOS native app is rebuilt from
`dimos/apps/DimOS Native/` using `dimos/scripts/build_dimos_native_app.sh`.

## Source snapshots

- DimOS source: local branch `codex/openai-vision-baseline`, based on
  `0a0e3d1f5`, plus the current working-tree changes.
- Agent source: local `main`, based on `f6c47169`, plus the current working-tree
  changes.
- Destination: `https://github.com/J9HSON/one-commander-one-paw.git`.

## Unresolved issues

- S2 real-robot semantic-place navigation review is not complete.
- Product Go2 mode requires a real premap and stable map ID/version.
- The Agent `go2` extra is currently CUDA 12 / NVIDIA oriented; macOS should use
  the DimOS CPU/Unitree path unless the dependency profile is changed.
- Software test success does not prove current robot connectivity or task
  completion.

## Next recommended actions

1. Clone this repository onto a clean machine and execute the README install.
2. Run focused DimOS, MCP, Wrapper and Gateway tests.
3. Provision a private Go2 environment file and premap outside Git.
4. Perform S2-R1 with one Runtime and fresh odometry/map evidence.

## Recent task log

### 2026-07-25 — Clean monorepo handoff

- Combined the current DimOS and robot-facing Agent source into one repository.
- Added the root dependency/install/operation README and repository-wide ignore
  policy.
- Excluded environments, dependencies, caches, build output, models, replay
  data, robot maps, logs, media, DimSim binary scenes, compiled apps and
  secrets.
- Preserved local relative paths from `agent/components/dimos-mcp` to
  `dimos/` and `dimos/extensions/go2-studio-agent`.
- Added the required shared TypeScript configuration used by the Gateway.
- Removed generated caches and dependencies from the upload snapshot; cleaned
  non-environment caches from both local source repositories through macOS
  Trash so the operation remains recoverable.
- Validation passed:
  - DimOS focused Python tests: `115 passed`;
  - robot MCP: `74 tests`, `OK`;
  - MCP Wrapper: `16 tests`, `OK`;
  - Agent Gateway: TypeScript check/build and `43 tests`, all passed;
  - Swift typecheck and all shipped launcher shell syntax checks passed;
  - no files larger than 5 MiB, committed credentials, local absolute paths,
    nested Git repositories, unresolved Git LFS pointers or generated
    dependency/cache directories found.
- Initial code snapshot committed as `6a466c7` and pushed to the destination
  repository on branch `main`; this documentation update records the completed
  handoff.
