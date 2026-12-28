# Expense Splitter

A .NET 10 console application built with a minimal Project Factory setup.

## Prerequisites

- .NET SDK 10
- Node.js 22.20 or later
- Git
- Claude Code, signed in, as the maker
- Codex CLI, signed in, as the reviewer

## Commands

```sh
npm ci
npm run build
npm run spec:validate
npm run check:trace
npm run factory:test
npm run factory:preflight
npm run acceptance-test -- --baseline <sha> --candidate <sha>
npm run factory:run -- --baseline <sha>
```

`factory:run` needs a clean working tree and a committed baseline. It creates candidates on a `factory/<run-id>` branch and writes evidence to `evidence/`.
