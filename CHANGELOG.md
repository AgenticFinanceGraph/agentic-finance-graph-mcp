# Changelog

## Package 0.7.0 — January 2027

- **The x402 payee hook and the wallet policy refuse what the guard has refused since 0.6.0.** A wallet that somebody else took over, now or before, and an address nobody can spend from: a burn address, the zero address, the contract of a token. Until now `makePayeeHook` and `afg-ows-policy` asked only whether the address is a planted copy, although the same answer said more ([`wallet.taken_over.v2`](https://agenticfinancegraph.com/def/wallet.taken_over.v2), [`payee.dead_end.v2`](https://agenticfinancegraph.com/def/payee.dead_end.v2)).
- **You change nothing to get it.** `abortOn` has the two new findings by default, `taken_over` and `dead_end`. If you give your own list, your list decides and the finding stands in the log. An address nobody can spend from goes through when you name it in `knownPayees` (`known_payees` in the policy file); a wallet that was taken over does not, because that can happen to a payee you have paid for a year.
- **A spender is not a receiver.** An approval for a contract that everybody uses is an ordinary approval and passes; one for a wallet that was taken over, or for a burn address, does not.
- **What was not read is said.** An answer without these facts is no "no": the hook's log says `WARN` and the policy follows your `on_no_answer`.
- **One text for all three programs.** The reading and the words stand in `bin/payee-facts.mjs`.

## Package 0.6.0 — 1 January 2027

- **The guard refuses a wallet that was taken over.** Somebody who gets hold of a wallet's key can put a program on it that hands every payment on at once. A payment to such a wallet is not passed on, neither is one to an address that collects from such wallets, nor one to a wallet on which such a program stood before: whoever put it there had the key. The refusal says which of the three it is and, for the last one, the date it was first seen ([`wallet.taken_over.v2`](https://agenticfinancegraph.com/def/wallet.taken_over.v2)).
- **The guard refuses an address nobody can spend from.** The zero address, a burn address, the contract of a token, a placeholder ([`payee.dead_end.v2`](https://agenticfinancegraph.com/def/payee.dead_end.v2)). It is asked about the one who is paid, so a swap that names a token, an approval for Permit2 or a call of a token's contract goes through as before.
- **What could not be checked is said.** A receiver given as a name (`alice.base.eth`), something that is no address (`0x1234`) and an address our service had no time to read in full are named on stderr; with `--on-unavailable abort` the call is refused. A list of more than 100 addresses is asked in parts, to the end. A line that breaks is tried a second time inside the same time limit, and our service answers 120 such questions a minute for one caller (it was 12).
- **`write_contract` and `invoke_contract` are read** like the other tools that move value.
- **`recommended-v6`, the new recommended settings, is known to the Gate hook.** Ordinary payments pass: held against 33,320 real payments of one week, 98.5% go through without a stop, and every known fake is stopped as before. The limits for new sellers count their money and not their number, $250 in 24 hours for all of them together, and programs known by name (0x, LI.FI, Relay, Across, Circle, Uniswap, Morpho) are not counted as new ([`gate.new_payee.programs.v1`](https://agenticfinancegraph.com/def/gate.new_payee.programs.v1)). `recommended-v5` keeps working as it is.
- **What the Gate refuses is measured more closely, with no change in your code.** Whether money stays at an address is tried with a payment that is simulated and never sent. A wallet that hands every payment on to somebody else, a wallet that anybody can empty, and an address that empties other people's wallets are a `block` under every named policy but `log-only` ([`payee.facts.v12`](https://agenticfinancegraph.com/def/payee.facts.v12)).

## Package 0.5.3 — 25 December 2026

- **The guard stands in front of command-line wallets, too: `guard --once`.** `afg guard --once -- your-wallet pay --to 0x… --amount 1` checks every address in that one command, in its JSON or base64 bill and in the files it names, and then starts it with exactly the same words, or does not start it (exit code 2, the reason on stderr). On Windows no shell reads the words a second time.
- **It remembers whom you paid: `--remember paid.txt`.** One address a line. A look-alike of an address you paid last week is refused, also after a restart.
- **More tool names are read.** `request_payout`, `make_payment`, `create_payout`, `fetch_with_payment`, `sendusdc` and the like are payments. `get_payment_history` and `payout_status` are questions and go through, so you can still ask your wallet about a fake.
- **Tried with a real wallet: FluxA.** Two payments on Base went through the guard ($0.01 and $0.002), and four payments to a known fake did not, on its command line and through its MCP server. The lines to copy are in the README.
- **An x402 bill in base64 is opened,** as it travels in a header, and every offer in it is checked, not only the first.

## Package 0.5.2 — 25 December 2026

- **What does this shop ask for? `afg offer`.** One ordinary request to any x402 shop, nothing signed. It lists the ways to pay and names what can be seen without paying: test money taken beside real money, an address nobody holds a key for, a wrong address or name for USDC, a misspelt network, an address whose capital letters do not fit, a signature that stays good for days or ends within seconds. In code: `offerNotes` from `agentic-finance-graph/bin/offer.mjs`. The names of USDC on ten networks were read from the token contracts.
- **The shop test looks at the door, too.** `shop-test` asks for your page without any payment in seven other ways (a slash at the end, two slashes, capital letters, a letter written as its code, one more parameter, another method, an empty payment) and shows which ones hand something over. A site that answers every address with the same page is not counted.
- **Payments through Circle's Gateway are read as what they are.** Only the Gateway can use such a signature, it pays out of a balance the buyer keeps there, and it is good for seven days because Circle takes nothing shorter. `afg signature` says so, and `makeGateHook` no longer rings for those seven days. A limit you set yourself (`maxValidSeconds`) still counts.
- **A limit stopped a payment you want.** When only limits stand against it, the reason of the abort, the log (`ask_the_owner`) and the alert (`approve`) carry a link where the owner of the agent can let that one payment through, once ([`gate.approval.v1`](https://agenticfinancegraph.com/def/gate.approval.v1)). It lifts limits, never what is known about an address: a planted copy gets no link.
- **A known fake stops the payment, also when your own policy does not mention fakes.** A policy of your own that says nothing about planted copies gets a decision that does not name one. `makeGateHook` now reads the facts beside the decision and stops (`onKnownFake`, default `"abort"`; `"follow"` does what the policy says and nothing more). Our named policies refuse such addresses already.
- **Two more wrong payments:** one payment sent five times at once, and a payment in the header of the other x402 version. It also says what stands out in your own offer.

## Package 0.5.1 — 24 December 2026

- **Who can use this signature? `afg signature`.** Give it a file with a PAYMENT-SIGNATURE or X-PAYMENT header, or with the JSON a wallet shows before it signs, and it says who can use it, for how much and until when. It reads x402 payments (exact and upto) and the permits of EIP-2612 and Permit2, on your computer. In code: `readSignature` from `agentic-finance-graph/bin/signature.mjs`. The same reader stands on [Agentic Finance Guard](https://agenticfinanceguard.com/ai-agent-security#signature).
- **A shop that asks for a long signature is said.** Whoever holds a signed payment can send it to the chain until it ends. When a shop asks for one that stays good for more than an hour, `makeGateHook` writes it to the log and calls `onAlert` (`long_signature`). `maxValidSeconds` sets another limit, `onLongSignature: "abort"` stops the payment. On 24 December 2026 none of 221 shops asked for more than an hour.
- `afg shop-test --help` prints the help and nothing else.

## Package 0.5.0 — 24 December 2026

- **A free test for sellers: `shop-test`.** `npx agentic-finance-graph shop-test https://shop.example/api/thing` sends about 17 wrong x402 payments to your own shop (one unit less than the price, another receiver, expired, another token or network, the buyer's own lower price in the terms, a wallet without money, the same payment twice) and shows which ones it accepts. No money can move: each payment is signed with a key made up for that run, for an address that holds nothing. A shop on your computer or your local network is tried at once; any other shop has to show one line at `/.well-known/x402-shop-test.txt` first, so nobody can point it at a stranger. It knows the scheme `exact` with a signed USDC transfer (EIP-3009) on EVM networks, x402 versions 1 and 2. A refusal says that nothing was handed over, not which check refused; when every payment gets the same answer as a request without one, the run is called inconclusive.
- **`recommended-v5`** is known to the Gate hook. The hook keeps its own list of names and refuses one it does not know when your program starts; up to 0.4.0 the newest name on that list is `recommended-v4`. Through the API, MCP and `afg gate` the name works in every version.
- **A warning that reaches a person: `onAlert`.** `makeGateHook({ onAlert })` calls your function only for a payment that goes on with a warning, was stopped, or went on without a check, with one plain sentence and the link to the proof. The same address with the same reasons rings once an hour. It is not waited for, and if it fails the payment is not affected.
- Each object passed to `log` carries `facts.good_until`: a yes of the Gate is good for ten minutes ([`gate.answer.validity.v1`](https://agenticfinancegraph.com/def/gate.answer.validity.v1)).

## Package 0.4.0 — 24 December 2026

What was not checked is no longer treated as checked.

- **A payment the hooks cannot check stops.** The Gate and the payee check read USD stablecoins on Base. Until now `makeGateHook` and `makePayeeHook` let a payment in another token or on another network go on, with a line in the log. Now it stops, with the network and the token in the reason. If your agent pays on other networks on purpose, set `onUncheckable: "warn"`: the earlier behaviour, and the log says `WARN not checked`.
- **An answer without a decision is no answer.** `makeGateHook` read a missing decision as `allow`. Now an answer that carries none of `block`, `warn`, `log` or `allow` follows `onUnavailable`, like an outage.
- On the server since 24 December 2026: a check that names another chain or token, an amount of zero or an empty policy is refused with 400 and the reason; when no policy is named, the answer says that `log-only` refuses nothing.

This is 0.4.0 and not 0.3.17, so a range such as `^0.3.16` does not pick it up by itself.

## Package 0.3.16 — 23 December 2026

- **Your own limit.** `makeGateHook({ key })` sends your key for the Gate: its own number of checks a minute and a month, instead of 30 a minute for one internet address. Keep the key where the model you guard cannot read it.
- **Past the limit a payment no longer goes on unchecked.** An agent in a loop reaches the limit first. Now an address the Gate allowed in the last ten minutes goes on, up to that amount and until such payments add up to one dollar in an hour (`uncheckedUsd`); every other payment stops. `onLimit: "abort"` stops all of them, `"warn"` is the earlier behaviour. `onUnavailable` still decides when we cannot be reached.
- `makePayeeHook`: past the limit an address it has not checked before stops, and an address that could not be checked is no longer remembered as a known one.

## Package 0.3.15 — 23 December 2026

- **Where did this payment address come from?** `makeOrigin()` in `bin/origin.mjs`: hand over what the agent read for a task (a page, a mail, an invoice, a tool's answer), the owner's list and earlier payees, and ask before the payment. An address that stands only where no person can see it is refused; one the agent knows only from something it read is held for a person ([`guard.origin.v1`](https://agenticfinancegraph.com/def/guard.origin.v1)). It runs on your side and sends nothing.
- `makePayeeHook({ origin, ownerHosts, onHold })` asks it before the scheme signs.
- `afg origin <file>` lists every payment address in a file and says whether a person can see it.
- When the connection to us fails, both hooks ask a second time after a short pause before they follow `onUnavailable`.
- **`recommended-v4`** is known to the Gate hook and the command line: an address made for one payment is counted by the receiver behind it. `recommended-v3` is unchanged.
- The payee facts are read under [`payee.facts.v8`](https://agenticfinancegraph.com/def/payee.facts.v8) since 23 December 2026 (server side; nothing to install).

## Package 0.3.14 — 13 December 2026

- **Thirteen payee facts.** `payee_facts` and `afg facts` are read under [`payee.facts.v7`](https://agenticfinancegraph.com/def/payee.facts.v7) since 13 December 2026, 04:13 UTC (server side; nothing to install for MCP clients). The thirteenth, `spend_permission`, says whether another address holds a spend permission in force on the payee, so it can take money from it without a new signature, with the spender and the allowance. No named Gate policy acts on it; your own policy may set `refuse_conditions.spend_permission` to `block`, `warn` or `log`. Since 12 December ([`payee.facts.v6`](https://agenticfinancegraph.com/def/payee.facts.v6)) an address with very many transfers is read over the longest stretch the node answers.
- **A Gate check as one sheet.** Every answer of `gate_check` carries `proof_page`: the rule, the check, the signed receipt and, once it is made, the payment on Base, for a person to read and verify in the browser ([an example](https://agenticfinancegraph.com/proof?id=gd_b0ed3868f3e58e3b41c8981b&tx=0x428b91a2f3216b9e6b581857ec257f55643251640e9402793f234bd7eac365d0)).
- README and the help of `afg facts` say thirteen facts.

## Package 0.3.13 — 11 December 2026

- **A guard for any wallet that speaks MCP.** `npx -y agentic-finance-graph guard -- <the command that starts the wallet server>`: the client starts the guard, the guard starts the wallet and passes every message through unchanged. A `tools/call` whose tool name says it moves value is read first: every address in its arguments is checked against the addresses this session already used and your own list (at home, no call) and against our list of planted look-alike copies (one free call to `/api/planted`). A call that names a planted copy or a look-alike is not passed on; the client gets an ordinary tool result marked `isError` with the reason in words. The wallet's maker changes nothing.
- It finds addresses given as values, inside CAIP-10 names, inside ERC-20 calldata (`transfer`, `transferFrom`, `approve`, `transferWithAuthorization`), inside typed data handed over as JSON text and inside a raw signed transaction. It cannot see a payee the wallet server chooses by itself (an x402 payment whose address comes from the seller's answer) or a name the wallet resolves (ENS, Basenames).
- `--dry` refuses nothing and writes what it would have refused; `--allow` lets an address through after you compared it; `--on-unavailable abort` fails closed. Only addresses leave your machine.
- New tests in `test/guard.test.mjs`, with a wallet server and a planted-address service that run on the test machine.

## Package 0.3.12 — 11 December 2026

- **A payee hook for any x402 client, with no account and no configuration.** `makePayeeHook()` in `bin/x402-payee-hook.mjs`: before the scheme signs, it refuses an address that is a planted look-alike copy (one free call to `/api/planted`) and a look-alike of an address the client paid before (at home, no call), and it reports when the public directory lists the site with other pay-to addresses. The Gate hook needs a registered agent; this one does not. `checkPayee()` gives the same answer to a client that is not built on `@x402/core`.
- Only the address and the site's host leave the client. When our service does not answer, the payment goes on and the log says so, unless `onUnavailable: "abort"`.
- 18 new tests (`npm test`: 99 tests).

## Package 0.3.11 — 5 December 2026

- **A client can carry a Builder Code with one line.** `makeServiceCodeExtension()` in `bin/x402-gate-hook.mjs` returns the object an x402 client registers for the `builder-code` extension: your own codes first, ours after them, as service codes of the payment. The facilitator writes them into the settlement on Base (ERC-8021). It is optional, has no dependency, and changes nothing about the price, the receiver or the signature. What it marks is that the paying client uses our check, not that a payment was checked.
- Our own paid checks name our code as the app code since 5 December 2026 (server side; nothing to install).
- 8 new tests (`npm test`: 81 tests).

## Package 0.3.10 — 5 December 2026

- **`npx -y agentic-finance-graph` runs the command line again**, and with it `npx -y agentic-finance-graph mcp`. The package now carries a command of its own name beside `afg` and `afg-ows-policy`: npx needs that as soon as a package has more than one command. 0.3.9 did not start this way (`could not determine executable to run`); `afg` after `npm install -g` was not affected.
- A test reads `package.json` with npm's own rule, so a release that npx cannot start does not pass `npm test`. It also holds the version in `afg --version` to the version of the package (73 tests).

## Server 1.13.1 and package 0.3.9 — 4 December 2026

- **`afg-ows-policy`: a policy program for wallets that follow the Open Wallet Standard.** One request in as JSON, `{"allow": ...}` out, exit code 0, inside the engine's five seconds. On Base it reads who a signature would pay (an x402 authorization, a transfer, a token transfer, a permit, an approval) and refuses a planted look-alike copy: by the wallet's own list of payees without any call, and by one call to the free check `/api/planted`. When the service is silent the operator's `on_no_answer` decides (`allow` by default, with the reason). README has the policy file.
- **`afg planted <address> [...]`** asks the same free check from the command line (1 to 100 addresses; exit 0, 2 or 3), and **`afg lookalike <payee> <known,...>`** makes the comparison at home with no call.
- **An unknown command exits 1** (it printed the help and exited 0). The help lists every command.
- **Server 1.13.0 and 1.13.1** (nothing to install for MCP clients): `payee_facts` takes `payer` (any Base wallet) and carries `planted_lookalike` and `planted_code`; the facts are read under [`payee.facts.v5`](https://agenticfinancegraph.com/def/payee.facts.v5): a contract that three or more other agents pay is not read as a look-alike, an address that three or more agents paid before its first plant is not read as a copy, and a copy planted by a tiny real transfer counts. New route `GET /api/planted?address=` (and `POST` for up to 100).
- README: the rows of `agent_pattern` (v6), `payee_facts` (v5) and `agent_pass` (v3, signed) say what the server answers today.
- 16 new tests for the policy program and 5 for the two commands (`npm test`: 71 tests).

## Server 1.11.0 and package 0.3.8 — 27 November 2026

- **The x402 Gate hook names a pinned policy.** When the owner of an agent's registration has pinned a policy to it (`gate.policy.pin.v1`), the Gate answers with the worse of the decision under the policy the hook asks with and the decision under the pinned policy. When the pin decides, the abort reason says so and gives the pin's reasons (the asked policy's reasons can be empty, for example under `log-only`). Each decision object passed to `log` carries `pin`, `decided_by`, `decision_asked`, `decision_pinned` and `pin_reasons` (`null` without a pin).
- **Server 1.11.0:** `gate_check` answers under a pinned policy, with a receipt of version 3 (`gate.receipt.v3`); new route `GET /api/gate/pin?agent=<number>`. Nothing to install for MCP clients.
- Without a pin the hook behaves as in 0.3.7: the same abort reason, character for character.
- One new test (`npm test`: 50 tests).

## Server 1.10.1 and package 0.3.7 — 17 November 2026

- **The x402 Gate hook sends `client_ref`.** New option of `makeGateHook`: a random string of 16 to 64 characters (letters, digits, `_`, `.`, `-`) that you create once and keep in the hook's configuration. The Gate then counts, beside the agent's counted payments, what it already let through for the same caller in the last 12 hours and has not yet seen on chain, so a payment split into small parts meets the same budget and new-payee caps as one large payment ([`gate.context.v2`](https://agenticfinancegraph.com/def/gate.context.v2), live on the server since 17 Nov 2026, 21:34 UTC). A malformed value throws when the hook is made, before any payment.
- **Each decision object passed to `log` carries `pending`**: what the Gate counted (`decisions`, `usd`), or `{ counted: false }` when no `client_ref` was sent.
- **Server 1.10.1:** the remote server's `gate_check` tool and `POST /api/gate/check` take `client_ref` since the same day (29 tools as before). Nothing to install for MCP clients.
- Without `client_ref` the hook behaves as in 0.3.6.
- Four new assertions and one new test (`npm test`).

## Package 0.3.6 — 14 November 2026 (server unchanged at 1.10.0)

- **On the npm registry.** `npx -y agentic-finance-graph state` runs the CLI, `npm install agentic-finance-graph` installs the package with the x402 Gate hook, and a stdio MCP client takes `"command": "npx", "args": ["-y", "agentic-finance-graph", "mcp"]`. Until today the package installed only from this repository; that form (`github:AgenticFinanceGraph/agentic-finance-graph-mcp`) works as before.
- **New: `afg booksverify --id <books_id>`.** Every signed Agent Books answer now carries `permalink` (`/api/books?id=<books_id>`), which returns that same statement on any later day; a request by agent and period on a later day makes a new statement for that day. `--id` fetches a stored statement by the 32 characters at the end of its link, refuses an answer that is a different statement, and runs the same six checks. One offline test added (48).
- **Fixed on Windows: a command that ended in an error crashed.** With Node 24 on Windows, `afg` printed `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)` after its own error message and exited with code 127 (seen on `afg chaincheck` and `afg booksverify` with an unknown agent, and on `afg gate` with a malformed address). The commands now set the exit code and let Node finish: the message, then exit code 1.
- **Otherwise the same code as 0.3.5:** the version string, the install lines of the README and of the hook's header, and `mcpName` in `package.json` (the name of the server in the official MCP Registry).

## Server 1.10.0 and package 0.3.5 — 13 November 2026

- **New tools `fleet_check` and `payer_check`** (29 tools). `fleet_check`: the self-check for up to 60 agents in one answer, or for the registrations one wallet holds, the agents worth a look first (`GET /api/fleet?agents=…` or `?owner=0x…`). `payer_check`: for a seller or a platform, what the ledger holds about the wallet that is paying (`GET /api/payer?wallet=0x…`); a wallet with no registration says so, which is not a statement about the wallet.
- **The Gate's reasons** (13 Nov, 12:27 UTC). A fact without a value used to give the reason `unavailable` whether its channel had failed or there was nothing to measure; in the 88 checks of the 14 days before, all 250 such reasons were the second kind. Now `unavailable` means a failed read, a fact with nothing to measure is a reason only if the policy sets `refuse_conditions.no_reading` (default `ignore`), and a payment on which nothing fired answers `allow` with no reasons. The `strict` policy no longer warns on payments to established services for that reason alone.
- **Corrected: the import path of the x402 hook.** The README and the hook's header said `agentic-finance-graph-mcp/bin/x402-gate-hook.mjs`, which does not resolve: the package is named `agentic-finance-graph`. Install with `npm install github:AgenticFinanceGraph/agentic-finance-graph-mcp` and import `agentic-finance-graph/bin/x402-gate-hook.mjs` (tested from a clean folder on 13 Nov).
- **The HTTP API answers a browser's preflight for the Gate**, so a web front-end on another origin can POST a check; `/openapi.json` (0.20.0) lists the security routes.
- **New tool `agent_books`**: what one registration paid and received on Base in a closed month (`period: "YYYY-MM"`) or to date, as a statement that is signed, written into the signed statement log and committed to by the daily Base anchor. Also `GET /api/books`. Definition `agent.books.v1`. A record of observed facts, not an audit.
- **New command `afg booksverify <agent> [period]`** and the standalone `bin/booksverify.mjs`: checks a statement's hash, signature, log inclusion and Base anchor without trusting the server. `--selftest` also shows that altered copies are rejected. Six offline tests.
- **The daily Base anchor names the Agent Pass log** since 13 Nov (`anchor.v2`): the newest log entry and a Merkle root over the entries since the previous anchor. First transaction in the new format: `0xb5afc90d0a31fd3005a348038e5cf96a8421c13fb4f73736ce2375812a6822f0` (Base block 56,831,072).

## Server 1.9.1 — 7 November 2026 (package unchanged at 0.3.4)

Nothing to install or change for MCP clients; the remote server changed.

- The remote server reports version 1.9.1 (26 tools, 5 prompts).
- **1.9.0:**
  - `pay_check` is the front door ("start here before your agent pays or hires another agent"), and every tool that overlaps it says when to use it;
  - `agent_record`, `agent_statement` and `evidence_pack_quote` accept `agent` as well as `id`;
  - a not-found answer carries `try_next`;
  - `ladder_dynamics` has a `compact` mode;
  - the canary tools say first that they need a Desk session.
- **1.9.1:** `agent_pass` names the portable forms:
  - the same Pass as a JWT (`/api/pass?agent=<id>&format=jwt`, EdDSA, keys at `/.well-known/jwks.json`);
  - as a W3C Verifiable Credential in the JWT encoding (`&format=vc`, issuer `did:web:agenticfinancegraph.com`, document at `/.well-known/did.json`).

  Both verify offline with standard libraries (jose, did-jwt-vc). Definition: `agent.pass.portable.v1`.
- **The Watch** behind `agent_pattern`, `gate_check`, `agent_pass` and `self_check` is `behaviour.out_of_character.v3` from 7 Nov 08:17 UTC. One change: a payee's EIP-7702 account type no longer counts as a reason when 100 or more registered agents paid that payee before. It was pre-registered, and on the evaluation data it scores exactly as v2.
- **The income figures in `market_state`** were corrected on 7 Nov. The income reader had read 2,640 of 46,509 ranked wallets; from 10:28 UTC every ranked wallet is read, a hop is judged on the agent's own wallet, and a transfer between one agent's wallets is a self-transfer. Income over 30 days moved from $912,254.40 to $13,885,198.37. It is money received, not earned: payments from other agents' wallets were 0.9% of all income. Compare from 8 Nov. Register entries `cp-2026-11-07-income-coverage` and `cp-2026-11-07-income-hop-rule` at https://agenticfinancegraph.com/api/changepoints.

## 0.3.4 — 30 October 2026

Nothing changes for MCP clients.

- README: a "Works with your wallet" section with seven recipes read from the wallets' own documentation on 30 Oct 2026 (Coinbase Agentic Wallet, AgentCash, Circle Agent Wallets, Alchemy CLI wallet, Fireblocks x402 agent, a Turnkey signer with an x402 client, Amazon Bedrock AgentCore Gateway), mirrored from the site's MCP guide; the tools table says payee_facts v2 (nine facts); packs cost 1 to 30 cents.
- `afg facts` help text says nine facts under payee.facts.v2 (the endpoint has served v2 since 24 Oct 2026).
- The remote server reports version 1.8.0 (25 tools, 5 prompts).

## 0.3.3 — 24 October 2026

Nothing changes for MCP clients.

- **`afg editioncheck <period>`**, a reader's check of a State of Agent Money edition (`2026-09`, or `2026-Q4` when quarters exist):
  - the edition file's SHA-256 is found in the statement log as `publication/1|<slug>|<sha>|<at>` (the log's signed head is `afg logwatch`'s job);
  - the registrations minted in the period and the total at its end are re-derived from the ERC-8004 Identity Registry at the period's first and last block, through a public Base RPC we do not run (agent ids are sequential, so the highest id that answers `ownerOf` at a block is the count), and compared with the edition's figures;
  - every definition id the edition cites resolves on `/api/def`;
  - counted payments are not re-derived (they need the ledger's binding set); `afg chaincheck <agent>` does that for one agent.
- On 24 Oct the September 2026 edition passed: 16,013 minted between blocks 50,715,727 and 52,011,727 and 96,637 at the end, both equal to the file.

## 0.3.2 — 23 October 2026

Nothing changes for MCP clients.

- **`afg logwatch [state-file]`**, an outside monitor for the statement log:
  - it checks the signature on the current head;
  - it verifies an RFC 9162 consistency proof from the head kept on the previous run;
  - it reports a rewritten history, a shrinking tree or a changed key, with exit code 1.
- On 23 Oct the live log of 153 entries verified, including proofs from sizes 1, 2, 64, 100, 137 and 152.
- Four new tests, built on a reference tree written from the RFC (`npm test`: 38).

## 0.3.1 — 23 October 2026

Nothing changes for MCP clients.

- **`afg chaincheck <agent-id>`.** It checks an agent's free record against the chain through a public Base RPC we do not run (`AFG_BASE_RPC` to use your own):
  - the mint transaction (account and time);
  - each open binding (`ownerOf`, `getAgentWallet`, minting account);
  - every payment in the money path: a successful stablecoin transfer, matched by contract address, from a bound wallet to the stated recipient, for the stated amount, after the registration.
- A claim the RPC did not return is shown as unread, never as passed. Calls go in batches of 8, and missing answers are retried one by one.
- Exit code 1 only when a claim read from the chain does not hold. On 23 Oct the top 10 ranked agents and five others passed every claim.
- Eight new tests (`npm test`: 34).

## 0.3.0 — 16 October 2026

The security layer, in shadow / log-only mode. Nothing here moves money or blocks a payment; every answer is a measurement with its time and definition id.

- **Seven new tools on the server**, mirrored here: `agent_pattern` (is the agent's newest payment in character, `behaviour.out_of_character.v2`), `payee_facts` (seven measured facts about an address, `payee.facts.v1`), `gate_check` (a decision under a policy in the AP2 constraint vocabulary, recorded log-only), `agent_pass` (eight checks at one moment, `agent.pass.v2`, unsigned in shadow), `blast_radius` (`agent.blast_radius.v1`), and `canary_register` / `canary_status` for signed-in operators (`canary.trigger.v1`).
- **CLI:** `afg pattern`, `afg facts`, `afg gate`, `afg pass`, `afg blast`.
- **`bin/x402-gate-hook.mjs`:** an `onBeforePaymentCreation` hook for `@x402/core` 2.x clients that asks `gate_check` before signing and aborts on the decisions the operator chooses; fail mode is the operator's (`warn` by default, `abort` or `allow`). Ten new tests (`npm test`: 26).
- **Stranger-written text is fenced on the server** (14–16 Oct 2026): `declared_name`, `endpoint`, feedback `uri`/`file_uri`, `tag1`/`tag2` and caller echoes now arrive as `{untrusted: true, source, text}`, cleaned and length-capped; the server's instructions tell every client to quote them as data. The CLI prints answers as JSON, so nothing here changed; a client that read `declared_name` as a string reads `.text` now.

## 0.2.9 — 14 October 2026

Nothing changes for MCP clients.

- **`afg verify <agent-id>`.** Recomputes one agent's record against the signed Merkle-sum head (`sumlog.v1`) with nothing but node:crypto: the leaf hash, the climb to `head.agent_root`, the summed amount against `head.sum_micro`, and the Ed25519 signature on the head. Prints one line per check and exits 1 on any failure. `AFG_SUMLOG_PUBKEY` pins the key instead of taking it from the answer. Tested against a local stand-in server with a hand-built three-leaf tree: one changed byte in a sum, a sibling or the signature fails.
- The lockfile version now matches the package.

## 0.2.8 — 14 October 2026

- **Terminal output is safe from stranger-written text.** Agent names, descriptions and token symbols come from strangers. Control characters (ANSI escape sequences), DEL, C1 controls and Unicode direction overrides in them are now shown as visible `\uXXXX` escapes instead of acting on the terminal (`bin/terminal.mjs`). `afg mcp` still forwards JSON unchanged.
- `afg --version` reported 0.2.2; it now matches the package.
- First tests: `npm test` (node:test, no dependencies), including end-to-end runs of the CLI and the bridge against a local stand-in server.

## 0.2.7 — 13 October 2026, 21:00 UTC (server 1.7.0)

Nothing to install for MCP clients; the CLI is unchanged.

- **Four new tools.** `agent_stability` (stable for N days: the run length since the last break in an agent's own payment behaviour and its heartbeat class; `stability.run_length.v1`, `stability.heartbeat.v1`), `agent_independence` (the seed-based independence score, the operator-set-aware L9 count and the inflation ratio; `rank.independence.v1`, `rank.inflation.v1`, `cluster.ratio.v1`), `ladder_dynamics` (how ranked agents end, the drain ratio per launch platform, the transition matrix, the landmark re-check; `ladder.exit_incidence.v1`, `platform.sdr.v1`, `ladder.transition.v1`, `survival.landmark.v1`) and `verify_sum_log` (the skeptical client over the Merkle-sum log of every counted payment and the statement log; `sumlog.v1`).
- **`pay_check`** now carries the behaviour clock, the independence score and whether the issuer froze the agent's wallet (`issuer.freeze.v1`; a frozen wallet is a refuse condition).
- **A new pack, `trace`** (5 cents), quoted by `evidence_pack_quote`: an agent's exits followed live up to three hops, with each hop's label, kind, issuer freeze, swap out of a freezable token and Tron activity (`check.trace.v1`).
- **Two new detection kinds** in `detections`: `test_then_drain` (a probe payment, then the drain to the same address; `detector.test_then_drain.v1`) and `fleet_sibling_exposure` (a notice to every registration in a drained agent's operator set; `fleet.sibling.v1`).
- **L9 is operator-set aware** from 13 October, 21:22 UTC (`rank.l9.v4`): a shared address counts as independent only when an agent outside the payer's operator set also pays it; measured before the switch, 71 of 72 L9 agents kept the level.
- Free API views behind the tools: `/api/stability`, `/api/independence`, `/api/ladder-dynamics`, `/api/sum-log`, `/api/freezes`, `/api/x402-submitters`.

## 0.2.6 — 13 October 2026 (server 1.6.0)

Nothing to install for MCP clients; the CLI is unchanged.

- **The liveness ladder as the code runs it.** Ranks now follow `rank.l7plus.v2` (money left the agent's control: not into its own lending or vault position, not to its own addresses, not a bridge leg that came back), `rank.l8plus.v3` and `rank.l9.v3` (three independent counterparties: contract code, or paid by two or more agents). L6 is measured (`probe.l6.protocol.v1`: an MCP, A2A or x402 handshake) and L5 reads up to 8 endpoints in any order (`probe.l5.endpoint_live.v2`). `definition` resolves a superseded id to its successor; the dated changes are in `/api/changepoints`.
- **A new pack, `exit`** (3 cents), quoted by `evidence_pack_quote`: every window in which a new payee took most of an agent's outflow within 72 hours, its status under `drain.abandoned.v1` (candidate, pending, resumed, service) and the second hop read live. Candidates, never verdicts.
- **A2A.** The same read-only checks answer at `/api/a2a` (JSON-RPC 0.3 `message/send`); the agent card points there.
- **Builder Codes** are now read inside smart-wallet UserOperations as well (`pay.builder.attribution.v2`).
- The skill `afg-check-agent` (0.3.1) states the rungs as above.

## 0.2.5 — 12 October 2026, night (server 1.5.0)

Nothing to install for MCP clients; the CLI is unchanged.

- **A new tool, `payer_set`.** It returns the wallets observed paying one agent (income into its bound wallets, plus counted payments from other registered agents), up to 250, with payments, USD and first and last paid. It also says how much of the agent's ERC-8004 feedback is payment-grounded, meaning the reviewer paid before rating. `get_summary_input` is ready for the Reputation Registry's `getSummary(agentId, clientAddresses)`, the reviewer filter the standard asks for. It is also served at `/api/payers?agent=`. Paying first does not make a reviewer independent: one agent's 85 reviews all came from one wallet that pays it.
- **Address-poisoning rule v2.** The watch now also counts a look-alike that matches a payee on the first 3 and last 4 hex characters, the threshold of Tsuchiya, Dong, Soska and Christin (USENIX Security 2025), and still counts fake-token plants that match only the last 4. Measured before the change:
  - of 82,132 plants either rule counts, the old rule found 80,509 and the paper's 80,880;
  - a second read from the chain found every one of 300 sampled plants sent by somebody other than the wallet.
  
  `poison.*.v2` definitions; v1 is kept and marked superseded.
- **A statement log that cannot be quietly rewritten.** Every signed statement-window root is a leaf of an append-only log in the shape of Certificate Transparency (RFC 6962), with a signed tree head and consistency and inclusion proofs at `/api/statements/log`.
- **Endpoint-domain verification** in the liveness sweep (ERC-8004's `/.well-known/agent-registration.json`), and a data check for unexplained steps in our own series, with the list at `/api/steps`. Both are listed by `list_metrics` and dated in `/api/changepoints`.

## 0.2.4 — 12 October 2026, evening (server 1.4.0)

After a second outside review worked through every tool. Nothing to install for MCP clients; the CLI is unchanged.

- **Two new tools.** `pay_check`: one free call before paying an agent (statement freshness and chain, live incidents, detections in the last 72 hours, last payment, payments since the statement, which documented refuse conditions are met). `list_metrics`: every metric with key, unit, definition id, first stored sample and `comparable_since`.
- **Our own changes, dated.** A register of coverage, method, label and detector-rule changes at `/api/changepoints`; `metric_history` returns the ones inside the range and `comparable_since`; `since_last` flags `changepoint_in_window`; `market_state` figures carry `comparable_since`. The 27 September sweep (four stablecoins, every bound wallet) is the big one: agent counts compare from 3 October.
- **What counted spending consists of.** `market_state.composition`: ten parts from one pass that add up to the counted total (own positions 52%, bridges 17.5%, work escrow 16.8%, swaps 3.3%, other agents 0.4%, x402 sellers 0.01%, unnamed 9.9% on 12 October), plus `pay_usd_left_control_net_self_bridge` and the labelled share by value; a `data_quality` block; `pay_usd_last_day` names its day and provisional days are listed apart.
- **Definitions.** `rank.l8plus.v2` and `rank.l9.v2` state the four-stablecoin rule the counts have followed since 27 September (v1 said USDC; superseded, still served). Every definition returns dated `revisions` and `body_sha256`; an unknown id returns the nearest ids.
- **Smaller.** `metric_history` links each metric's own definition (it pointed at `/api/state`); `since_last` answers `material` for every metric (`threshold_source` says published or default); `ranked_agents` states its order and takes `sort_by`; `detections` filters by kind, severity, time and live incidents, with `compact`; `find_agent` matches declared names and takes up to 25 ids; `agent_statement` and the statement pack show amounts in dollars beside the signed base units; `x402_seller` is `false` when checked and not a seller, `null` only when not checked; the check before paying also stops on a live incident.
- **For a new user.** A `start_here` prompt, server instructions that tell the client how to give the tour, and three resources (`afg://guide`, `afg://changepoints`, `afg://definitions`).

## 0.2.3 — 12 October 2026, later

- **Prompts on the server** (MCP server 1.3.0): `daily_brief`, `check_before_paying`, `explain_agent` and `where_agents_pay`. Clients such as Claude list them in the prompt menu; nothing to install.
- **Typed results:** `market_state`, `ranked_agents` and `agent_record` return `structuredContent` with an `outputSchema`, so a client can read the fields without parsing text.
- **Protocol:** the server negotiates MCP 2025-11-25 as well as 2025-06-18, 2025-03-26 and 2024-11-05, and declares its prompts and resources.
- `market_state` notes that `actors_l8_plus` moves in steps when an operator funds a fleet of its own registrations, and that `actors_l9` is the steadier measure.
- The bridge and the CLI are unchanged.

## 0.2.2 — 12 October 2026

- **Three new paid packs on the server** (MCP server 1.2.0), quoted by `evidence_pack_quote`:
  - `precheck` (5 cents): the routine check before an agent pays or hires another. Its level and last observed payment, live incidents, how old its latest statement is and whether the chain is intact, and, with `payto`, what the address it gave you is: label and basis, contract or plain key, how many registered agents paid it, whether this agent paid it before, and whether our poisoning watch saw it planted as a look-alike. Facts only, never a verdict.
  - `venue` (3 cents): what one address on Base is, who pays it, and its stablecoin flow over the last 48 hours, read live.
  - `builders` (1 cent): the ERC-8021 Builder Codes on one agent's counted payments.
- `evidence_pack_quote` takes an optional `payto`; the CLI passes it as a third argument: `afg quote precheck 53008 0x…`.
- The skill `afg-check-agent` (0.2.0) names the precheck as the one-call version of its workflow.

## 0.2.1 — 9 October 2026

- **A Dockerfile** for the stdio bridge, so directories that start servers from source (Glama) can introspect it: `docker run -i --rm afg-mcp` serves the same eleven read-only tools by forwarding to the remote endpoint.
- **Where it is listed**, in the README: the official MCP Registry as `com.agenticfinancegraph/agentic-finance-graph` (publisher verified by domain), Smithery, Glama (health-checked), and the paid evidence packs in the Coinbase x402 Bazaar and on x402scan.

## 0.2.0 — 5 October 2026

- **Three new tools on the server**, so nothing to install for MCP clients; this release adds them to the CLI:
  - `since_last` (`afg since <metric> [window]`): a figure beside the stored sample it moved from, with both timestamps, the definition id and whether the move is material. No prior sample is reported as a gap, never as a zero change. `market_state` now also carries its headline figures this way.
  - `counterparty_preview` (`afg payers [address]`): who paid a receiving address, counts only. An address that only received routing hops is not a payee. With no address it lists the endpoints the most ranked agents pay.
  - `agent_statement` (`afg statement <id>`): an agent's latest 3-hour statement, hash-chained to the previous one and provable against an Ed25519-signed Merkle root. Check it before you pay.
- **Two new paid packs**, quoted by `evidence_pack_quote`: `counterparty` (2 cents, the payer list with binding confidence and transaction hashes) and `statement` (1 cent, the last 24 statements with proofs).
- `detections` rows now carry an evidence pointer and the id of the detector's published record; `ranked_agents` and `agent_record` carry the binding method, confidence and wallet set.

## 0.1.1 — 2 October 2026

- **Security scanning on every push and pull request.** The [HOL AI Plugin Scanner](https://github.com/hashgraph-online/ai-plugin-scanner-action) runs in GitHub Actions with read-only permissions, pinned to an exact commit. Its first run scored the repository 88/100 and asked for two things, both done here:
  - a lockfile (`package-lock.json`), so dependency resolution is reproducible. The package still has no dependencies;
  - Dependabot (`.github/dependabot.yml`), which now watches the GitHub Actions and npm manifests weekly.
- **More in `market_state`** (server side, nothing to update in this client): where counted agent money that left Base through bridges arrived, how much of it reached the paying wallet's own address on the other chain, the share of counted money by the paying wallet's account type (contract account, plain key, EIP-7702 delegated), and our own count of ERC-8004 registrations on BNB Smart Chain. Each figure carries its definition id; call `definition` for the method.

## 0.1.0 — 28 September 2026

First release: the remote MCP endpoint, the stdio bridge (`afg mcp`) and the `afg` CLI.
