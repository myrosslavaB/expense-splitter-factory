# Expense Splitter

A .NET 10 console application built with a minimal Project Factory setup.

## Prerequisites

- .NET SDK 10
- Node.js 22.20 or later
- Git
- Claude Code, signed in, as the maker
- Codex CLI, signed in, as the reviewer
- Docker with a Linux engine, used as the sandbox for building and running candidate code. Pull the pinned images once:
  - `docker pull mcr.microsoft.com/dotnet/sdk@sha256:20ea3ff66cb468380b277c332b64cf816a385e44179a11f43fbd9385de4b0f60`
  - `docker pull mcr.microsoft.com/dotnet/runtime@sha256:5248d1fe87c7a74753b99db96a1509850cd22329285e614a2b58a21956ab785d`

## Commands

```sh
npm ci
npm run build
npm run spec:validate
npm run check:trace
npm run factory:test
npm run factory:preflight
npm run acceptance-test -- --baseline <sha> --candidate <sha>
npm run factory:run -- --baseline <sha> --slice <slice-name>
```

`factory:run` needs a clean working tree and a committed baseline. It creates candidates on a `factory/<run-id>` branch and writes evidence to `evidence/`.
