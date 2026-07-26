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

## Product direction

The repository is now publicly framed as an embodied care-agent prototype for
bedridden older adults, post-operative recovery users and people with limited
mobility. The robot is expected to go and look, find a person or object,
confirm a situation and relay the result when the user cannot physically do so.

The intended loop is:

`ring or computer input -> Agent intent/risk classification -> DimOS mapping,
navigation and avoidance -> Go2 on-site observation or messenger task -> user
and caregiver feedback`.

Human operators retain final authority over privacy, physical contact, medical
judgement and emergency response. The current prototype must not be described
as a medical device or as unattended home care. Ring control is a target input,
while the current stable ingress remains computer text or the Gateway webhook.
Controlled waypoint navigation and basic tasks were demonstrated in earlier
staged hardware tests, but the published checkout still needs a fresh full
hardware regression. Dynamic person tracking, sustained observation,
complex-environment relocalization, reliable image-to-3D spatial grounding and
the complete care-notification loop remain development gaps.

The first buyer hypothesis is a younger family member who has an older adult at
home. The buyer deploys the robot for an older relative who lives alone, spends
part of the day alone or has limited mobility. The target product should
proactively look for emergency indicators such as a fall, a call for help,
prolonged non-response or unusual inactivity, then return scene, location and
robot-state evidence to the family or a designated caregiver. This is a product
goal, not a currently validated medical or security capability, and it must not
be presented as the household's only emergency-alert channel.

An adjacent opportunity is assisted outdoor livestreaming and remote life
sharing for older adults, with the robot acting as a mobile camera and
first-person presence. Outdoor person following, terrain safety, endurance,
network reliability and public privacy remain prerequisites rather than proven
capabilities.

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

### 2026-07-26 — Buyer hypothesis refined

- Replaced post-operative recovery providers with younger family members who
  purchase the robot for an older relative at home.
- Defined proactive emergency-indicator recognition and timely family feedback
  as the primary target value while keeping it explicitly unvalidated.
- Added older-adult outdoor livestreaming as an adjacent opportunity, with
  following, terrain, endurance, network and privacy constraints recorded.

### 2026-07-26 — Product positioning and honest capability boundary

- Added the care-agent role, target users and customer hypothesis to the root
  README.
- Documented the ring/computer-to-Agent-to-DimOS-to-Go2 loop and the required
  human decision boundary.
- Separated reused DimOS mapping/navigation/avoidance capabilities from the
  custom Pi Agent task, notification and completion logic.
- Recorded the team's non-robotics background and the unresolved spatial
  grounding problem behind visual-model integration.
- Kept current capability claims bounded to controlled waypoint navigation and
  basic tasks; dynamic tracking, sustained observation, relocalization and
  unattended care remain explicitly unproven.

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
