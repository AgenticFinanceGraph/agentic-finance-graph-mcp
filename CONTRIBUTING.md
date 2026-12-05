# Contributing

Thank you for looking. Anyone can open an issue or a pull request here; changes are merged by the maintainers after review. Please never include private keys, API keys, seed phrases or personal data in an issue or a pull request.

Last revised 5 December 2026.

## Where we need help

These are open and welcome. Open an issue first if you plan something large, so two people do not build the same thing.

1. **The check where agents pay.** The package already has a hook for x402 clients (`bin/x402-gate-hook.mjs`) and a policy program for wallets that follow the Open Wallet Standard (`afg-ows-policy`). Wanted: the same check as a thin, read-only tool for LangChain, CrewAI, the OpenAI Agents SDK, ElizaOS and GOAT, each tested against the framework version you name. An action provider for Coinbase AgentKit is open upstream as [coinbase/agentkit#1553](https://github.com/coinbase/agentkit/pull/1553).
2. **A planted address the check misses, or an honest address it flags.** `afg planted <0xaddress>` answers whether an address is a planted look-alike copy, and `afg lookalike <payee> <0xknown,...>` compares a payee with addresses you know, without a call. If you hold a case that either gets wrong, open an issue with the addresses and the transaction that planted the copy. The rule and its measured blind spots are in the definition [`payee.facts.v5`](https://agenticfinancegraph.com/def/payee.facts.v5).
3. **More MCP clients, tested.** A short, verified setup for Cursor, Windsurf, VS Code, Cline, Zed or any other client, added to the README with the client version you tested.
4. **A Python client.** The tools and the CLI commands that the README lists, standard library only if possible.
5. **Figures you reproduce differently.** If you count an agent's payments, float or level from Base yourself and get a different number, open an issue with your source, window and method. If the difference is ours, it is corrected publicly with a date.
6. **Recipes that were run.** Short, working examples: "alert me when an agent I watch stops paying", "check an address before my agent pays it", "verify an agent's monthly statement from outside".
7. **Docs and translations** of the README and the setup guide.

## How a change is reviewed

- The CLI and bridge stay dependency-free and read-only. Nothing in this repository may sign, hold or move funds.
- Every figure shown to a user keeps its definition id and measurement time.
- A check answers with what was measured and what could not be read. It never calls an agent or an address safe.
- `npm test` passes. It runs Node's own test runner; nothing has to be installed.
- Small, focused pull requests are merged fastest.

## Reporting a problem with the server

If a tool returns an error, a wrong figure or a slow answer, open an issue with the tool name, the arguments and the time (UTC). For anything security-related, see [SECURITY.md](SECURITY.md) instead of opening a public issue.
