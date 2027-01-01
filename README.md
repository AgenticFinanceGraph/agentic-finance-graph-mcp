# Agentic Finance Graph — MCP server and CLI

[![AgenticFinanceGraph/agentic-finance-graph-mcp MCP server](https://glama.ai/mcp/servers/AgenticFinanceGraph/agentic-finance-graph-mcp/badges/score.svg)](https://glama.ai/mcp/servers/AgenticFinanceGraph/agentic-finance-graph-mcp)

Ask the independent ledger of machine money directly from Claude, Cursor, an agent framework or your terminal: which AI agents on Base actually pay, how much of their money was really spent, any agent's record, detections, metric histories and the price of an evidence pack.

Read-only and free. Nothing here can move funds, and nothing here needs a key.

**Website:** [agenticfinancegraph.com](https://agenticfinancegraph.com) · **Setup guide:** [MCP server, step by step](https://agenticfinancegraph.com/mcp-server) · **Definitions:** [every figure, defined](https://agenticfinancegraph.com/def)

**Listed in:** the [official MCP Registry](https://registry.modelcontextprotocol.io/?q=com.agenticfinancegraph) as `com.agenticfinancegraph/agentic-finance-graph` (publisher verified by domain) · [Claude's connector directory](https://claude.ai/directory/agentic-finance-graph) · [Glama](https://glama.ai/mcp/servers/AgenticFinanceGraph/agentic-finance-graph-mcp) · [LobeHub](https://lobehub.com/mcp/agenticfinancegraph-agentic-finance-graph-mcp) · the paid evidence packs in the [Coinbase x402 Bazaar](https://docs.cdp.coinbase.com/x402/bazaar) and on [x402scan](https://www.x402scan.com)

## One minute: who is your AI agent paying?

https://github.com/user-attachments/assets/b51691d0-45da-41ff-b5ef-11361865764c

*An agent pays. A copy of an address it knows waits in its history. The check says block, before the money moves. The tools below answer that question for your agent: `payee_facts` and `gate_check`. The same ledger in a browser: [your Desk](https://agenticfinancegraph.com/desk).*

## Connect as a remote MCP server (recommended)

Endpoint: `https://agenticfinancegraph.com/mcp` (Streamable HTTP, stateless, no key).

- **Claude Code:** `claude mcp add --transport http afg https://agenticfinancegraph.com/mcp`
- **Cursor, Windsurf, VS Code and other clients:** add a remote MCP server with that URL.

## Clients that only speak stdio (Claude Desktop and others)

```json
{
  "mcpServers": {
    "afg": { "command": "npx", "args": ["-y", "agentic-finance-graph", "mcp"] }
  }
}
```

The `mcp` command forwards each JSON-RPC message to the remote endpoint. It has no dependencies; Node 18 or newer is enough.

The package is on npm as [`agentic-finance-graph`](https://www.npmjs.com/package/agentic-finance-graph) since 14 November 2026; what each version brought is in the [changelog](CHANGELOG.md). Straight from this repository works as before: put `github:AgenticFinanceGraph/agentic-finance-graph-mcp` in place of the package name.

Or run the same bridge in a container (the image holds only the bridge; every answer still comes from the remote endpoint):

```bash
docker build -t afg-mcp https://github.com/AgenticFinanceGraph/agentic-finance-graph-mcp.git
docker run -i --rm afg-mcp
```

## Tools

34 tools, free. Five to start with: `offer_check` when a shop asks for money, `payee_facts` for an address, `payment_outcome` when no answer came after a payment, `wallet_permissions` and `self_check` for your own agent.

An agent that only pays needs eight of them, and they stand alone at `https://agenticfinanceguard.com/mcp`: `offer_check`, `payee_facts`, `gate_check`, `usual_price`, `payment_outcome`, `wallet_permissions`, `self_check`, `kya_file`. The same answers, about a third of the reading.

| Tool | What it returns |
|---|---|
| `market_state` | Headline figures, each with value, unit, measurement time and definition id |
| `find_agent` | An agent by token id, slug, wallet or declared name, or up to 25 ids at once: rank (and when it last changed), age, wallet, float, payment totals, open incidents |
| `agent_record` | The free record of a ranked agent, with its 25 newest payments |
| `ranked_agents` | Top ranked agents (L7+), optionally from a minimum level |
| `detections` | Newest detections, filtered by agent, kind, severity, time or live incidents only |
| `definition` | A frozen metric definition: method, exclusions, what it does not claim |
| `metric_history` | One metric over 24h, 7d, 30d or 90d, with its own definition, our dated changes inside the range and the date from which it compares |
| `list_metrics` | Every metric we measure: key, unit, definition id, first stored sample, `comparable_since` |
| `since_last` | One figure beside the stored sample it moved from (previous sample, 24h, 7d or 30d); no prior sample is a gap, never a zero |
| `counterparty_preview` | Who paid a receiving address: counted payments, distinct payers, distinct L7+ payers (counts only) |
| `agent_statement` | An agent's latest 3-hour statement, hash-chained and provable against a signed Merkle root: check it before you pay |
| `pay_check` | One free call before paying an agent: statement freshness and chain, live incidents, detections in the last 72 hours, the token approvals its wallet has given (unlimited ones, and any to a plain account), last payment, payments since the statement, and which refuse conditions are met. Facts, never a verdict |
| `payer_set` | The wallets observed paying one agent (up to 250), and how much of its ERC-8004 feedback came from wallets that paid it first. The list is ready to pass to the Reputation Registry's `getSummary` as `clientAddresses` |
| `agent_stability` | Stable for N days: complete UTC days since the last break in an agent's own payment behaviour (a CUSUM against its own history), the last break, and its 30-day heartbeat (scheduled, irregular, bursty, sparse). A break is a change, not a harm; the measured false-break rate is published |
| `agent_independence` | Whether an agent's rank rests on demand outside its own operator set: the seed-based best-path score, its L9 support under the published and the operator-set-aware rule, the inflation ratio, and the size of its operator set |
| `ladder_dynamics` | How ranked agents end (cumulative incidence of drained, abandoned, dormant with numbers at risk), the drain ratio per launch platform with intervals, the day-to-day transition matrix, and the landmark re-check of the survival figures |
| `verify_sum_log` | The skeptical client: verifies the Ed25519 signature on the Merkle-sum head over every counted payment, climbs one agent's proof to the root and the total, reports what changed since the head you kept, and verifies the statement log's signed head and consistency proof |
| `agent_pattern` | Advisory since 1 Nov 2026 (shadow from 16 Oct): is the agent's newest counted payment in character for it ([`behaviour.out_of_character.v6`](https://agenticfinancegraph.com/def/behaviour.out_of_character.v6): the score of v3, and a wallet's own exchange, bridge to its own address or deposit into its own position reads none): level none / notable / major with the reasons that fired, how many of its last 30 days of payments scored, and the market's rates. A level is a pattern for a human to read, never a verdict; nothing is blocked from it |
| `payee_facts` | Thirteen measured facts about an address an agent or any wallet is about to pay ([`payee.facts.v10`](https://agenticfinancegraph.com/def/payee.facts.v10)): whether another address holds a spend permission in force on it (a Coinbase smart-wallet permission that lets the spender take money from the address without a new signature), whether the address itself is a planted look-alike copy (by our list of planted copies, and by the code of its account), code kind and any known sweeper delegate, relay shape, swaps into unfreezable assets, who funds it and where it exits, claim-on-proof selectors, issuer freeze, how many registered agents pay it, the dispersion of prices paid into it, and the paying agent's own history of oversize payments; with the paying agent, or any Base wallet as `payer`, whether it is a look-alike of an address that payer already paid (a contract that three or more other agents pay is not read as one), and with the amount whether it is a never-paid destination at a new size. Each fact carries value, evidence, method and time; an unavailable channel is said, never guessed |
| `gate_check` | Advisory since 1 Nov 2026 (log-only from 16 Oct): can this agent pay this address, now, this much? The payee facts, the agent's own context from our ledger (past-only, never from the caller), the out-of-character level of the payment, and a decision under a policy in the AP2 mandate vocabulary (`allowed_payees`, `amount_range`, `budget`, `agent_recurrence`, `execution_date`; ours: `new_payee`, `refuse_conditions`, `signal`) — block / warn / log / allow with every reason, recorded. Unknown constraints fail closed. Named policies: `log-only` (default), `balanced`, `recommended`, `recommended-v3`, `recommended-v4`, `recommended-v5`, `recommended-v6` (the newest: ordinary payments pass, new sellers together get $250 in 24 hours, programs known by name are not counted as new), `strict`. We never block anything; your client decides, and decides its own fail mode. A yes is good for ten minutes: `good_until` ([`gate.answer.validity.v1`](https://agenticfinancegraph.com/def/gate.answer.validity.v1)) Since 25 Dec 2026: `object`, what the wallet is about to sign or send (typed data, a transaction, a batch of calls), is held against this one payment ([`gate.object.v2`](https://agenticfinancegraph.com/def/gate.object.v2)); a policy of your own can let new sellers start small ([`gate.new_payee.trial.v1`](https://agenticfinancegraph.com/def/gate.new_payee.trial.v1)); when only limits stand against a payment, `ask_the_owner` is a link where the owner of the agent can say yes to it, once ([`gate.approval.v1`](https://agenticfinancegraph.com/def/gate.approval.v1)). `answer: "short"` is the same check in about 150 tokens |
| `offer_check` | A shop answered 402 and wants money: hand over its bill as it is, before you pay. What stands out in it, what is known about the address, whether the price is the usual one, and, with the number of your agent, the Gate's decision ([`x402.offer.check.v1`](https://agenticfinancegraph.com/def/x402.offer.check.v1)) |
| `usual_price` | Is the price a seller asks its usual one? The median and the highest signed USDC payment one address on Base got in the days before, on how many payments that rests, and how many times the usual price an amount is ([`payee.usual_price.v1`](https://agenticfinancegraph.com/def/payee.usual_price.v1)) |
| `payment_outcome` | What became of a payment, before you pay again: settled, failed, still open, paid twice, paid above the price, or a signature that can still be cashed ([`payment.outcome.v1`](https://agenticfinancegraph.com/def/payment.outcome.v1)) |
| `wallet_permissions` | Who else can move the money of a wallet: the owners of a Coinbase Smart Wallet and every spend permission in force, with the spender and the ceiling ([`session.permissions.v1`](https://agenticfinancegraph.com/def/session.permissions.v1)). Other kinds of wallet and ordinary token approvals are not in this answer |
| `self_check` | Everything the ledger holds about one agent in one answer, the items worth a look last, each with its source. A clean list is not a statement that the agent is safe |
| `fleet_check` | The same for up to 60 agents, or for the registrations one wallet holds, the ones worth a look first |
| `payer_check` | For a seller: what the ledger holds about the wallet that is paying you |
| `agent_books` | What one agent paid and received in a closed month or to date, as a signed statement anyone can check ([`agent.books.v1`](https://agenticfinancegraph.com/def/agent.books.v1)) |
| `kya_file` | One signed file about one agent, to hand to somebody who must decide whether to deal with it: its wallets and why, who can move their money and how much could be taken, the limits its owner signed, what it paid, which checks held, whether its profile changed ([`kya.file.v2`](https://agenticfinancegraph.com/def/kya.file.v2)) |
| `agent_pass` | The Agent Pass ([`agent.pass.v3`](https://agenticfinancegraph.com/def/agent.pass.v3)): eight checks on an agent at one moment, valid three hours — level L7+, no open harm-kind incident, a counted payment in 30 days, newest payment in character, no issuer freeze, no unlimited approval to a plain key, no harm-kind incident in 90 days, a month in character. Holds or not, what failed, what could not be checked (listed, never written as 0), the issuer's public key. Signed with Ed25519 since 24 Oct 2026 (the key is at `/.well-known/afg-pass-keys.json`). It never says safe, verified or trusted |
| `blast_radius` | What a stolen key would move at one block ([`agent.blast_radius.v2`](https://agenticfinancegraph.com/def/agent.blast_radius.v2)): priced balances and ETH, the EIP-7702 delegate and any known sweeper family, open allowances confirmed on chain and capped at the balance. Agents at L8 or above, read every six hours |
| `canary_register`, `canary_status` | For signed-in operators (send `Authorization: Bearer <Desk session>` with the request): register the public part of a decoy you planted (a bait key that never holds a balance, an address, a URL hash, an API-key hash, a tool name, a paid resource) and read your canaries' state and fires ([`canary.trigger.v2`](https://agenticfinancegraph.com/def/canary.trigger.v2)). Private material is refused before validation; nothing about a plant is ever published |
| `evidence_pack_quote` | Price and URL of a paid evidence pack (1 to 30 cents in USDC over x402); it does not pay. `precheck` (5 cents) is the routine check before you pay or hire an agent, and takes `payto`, the address you were given; `venue` (3 cents) says what one address is; `builders` (1 cent) lists the ERC-8021 Builder Codes on an agent's payments; `exit` (3 cents) lists the windows in which a new payee took most of an agent's outflow, whether it paid anyone after, and where the money went next (candidates under `drain.abandoned.v1`, never verdicts); `trace` (5 cents) follows an agent's exits live up to three hops, with each hop's label, kind, issuer freeze, swap out of a freezable token and Tron activity (`check.trace.v1`) |

`market_state`, `ranked_agents` and `agent_record` also return typed results (`structuredContent`, described by an `outputSchema`). `market_state` carries a `composition` block (what counted spending consists of, ten parts that add up to the cent) and our data-quality checks; every figure that our own coverage changes touched carries `comparable_since`, and the dated register of those changes is at [/api/changepoints](https://agenticfinancegraph.com/api/changepoints). The server speaks MCP 2025-11-25 and the earlier versions. The same read-only checks also answer over A2A (JSON-RPC `message/send`) at `https://agenticfinancegraph.com/api/a2a`; the agent card is at `/.well-known/agent-card.json`.

**Just connected?** Tell your AI, in your own words: *"I connected Agentic Finance Graph. Look through what it offers and show me what we can do with it."* The server's instructions tell it how to give the tour with today's figures. Three resources are also served: `afg://guide`, `afg://changepoints`, `afg://definitions`.

## Prompts

Ready-made workflows. Clients such as Claude show them in the prompt menu once the server is connected.

| Prompt | What it does |
|---|---|
| `start_here` | A guided tour with today's real figures: what the ledger measures and the questions worth asking it |
| `daily_brief` | What moved in the last 24 hours: rank, spending and new detections, each figure with its time and definition id |
| `check_before_paying` (`agent`, optional `payto`) | The routine check before your agent pays or hires another: its statement, level and flags, and who has paid the address you were given. It refuses on a stale statement, a broken chain or open flags, and never pays without your approval |
| `explain_agent` (`agent`) | One agent in plain words: its level and why, what it paid and to whom, its flags, and what the data cannot show |
| `where_agents_pay` | The endpoints the most ranked agents pay, with counts |

## CLI

```
npx -y agentic-finance-graph state
npx -y agentic-finance-graph find 57657
npx -y agentic-finance-graph ranked 10 9
npx -y agentic-finance-graph history actors_l7_plus 30d
npx -y agentic-finance-graph since actors_l7_plus 24h
npx -y agentic-finance-graph payers 0x4cd00e387622c35bddb9b4c962c136462338bc31
npx -y agentic-finance-graph statement 53008
npx -y agentic-finance-graph quote precheck 53008 0x0e84ddedaae6a779c462c22a59f301ec31b6b808
npx -y agentic-finance-graph verify 45978
npx -y agentic-finance-graph chaincheck 57067
npx -y agentic-finance-graph logwatch
npx -y agentic-finance-graph pattern 57657
npx -y agentic-finance-graph facts 0x424b266c22509a9eb47bcb5b908f40c1157cc2a1 45978 100
npx -y agentic-finance-graph gate 45978 0x424b266c22509a9eb47bcb5b908f40c1157cc2a1 100 recommended-v6
npx -y agentic-finance-graph pass 57657
npx -y agentic-finance-graph blast 57657
npx -y agentic-finance-graph booksverify 57657 2026-10
npx -y agentic-finance-graph planted 0x30a6d66a5dbd584275de09df4cda77721272641e
npx -y agentic-finance-graph lookalike 0x30a6d66a5dbd584275de09df4cda77721272641e 0x30a6cb91000000000000000000000000aaaa641e
npx -y agentic-finance-graph guard -- npx -y your-wallet-mcp-server
```

`afg planted` asks the free check [`/api/planted`](https://agenticfinancegraph.com/integrate#planted) for one address or for up to 100: was the address planted as a look-alike copy in a wallet's history, or does its account run the code such copies run. It needs no agent and no key, and the addresses asked are not stored. Exit code 0: none is planted; 2: at least one is; 3: an answer was incomplete; 1: the call failed. `afg lookalike <payee> <known,known,...>` makes the same comparison at home without any call: the first 3 and the last 4 hex characters of a different address on your own list. An unknown command now exits 1.

## The security layer (since 16 Oct 2026; advisory since 1 Nov 2026)

A check before an agent pays (`gate_check`, `payee_facts`), a watch after it (`agent_pattern`), a three-hour signed statement of what was measured (`agent_pass`), what a stolen key would move (`blast_radius`) and planted decoys (`canary_register`, `canary_status`). Everything is measured from the chain and the ledger, never from what an agent says; every answer carries its measurement time and definition id; nothing is a verdict, and nothing is blocked by us: the Gate and the Watch answer in advisory mode (the Gate's default policy is still log-only), the Pass is signed, canaries are live. How it works, with live figures: [agenticfinancegraph.com/security](https://agenticfinancegraph.com/security).

### Payee hook for x402 clients: no account, no configuration

In x402 the server names the address to pay. [`bin/x402-payee-hook.mjs`](bin/x402-payee-hook.mjs) is an `onBeforePaymentCreation` hook for `@x402/core` 2.x clients that checks that address before the scheme signs, for any wallet: no registration, no key, no options.

```js
import { makePayeeHook } from "agentic-finance-graph/bin/x402-payee-hook.mjs";
client.onBeforePaymentCreation(makePayeeHook());
```

It answers four questions and aborts on the first three:

1. **At home, with no call:** is the address a look-alike of one this client already paid (the first 3 and the last 4 hex characters equal, a different address)? The hook remembers what it let through; give `knownPayees` for the addresses you pay on purpose.
2. **One free call** to [`/api/planted`](https://agenticfinancegraph.com/api/planted): was the address planted as a look-alike copy in a wallet's history, or does its account run the code such copies run ([`payee.facts.v12`](https://agenticfinancegraph.com/def/payee.facts.v12))?
3. **In the same answer (0.7.0):** did somebody else take this wallet over, now or before ([`wallet.taken_over.v2`](https://agenticfinancegraph.com/def/wallet.taken_over.v2)), and can anybody spend from this address at all: a burn address or the contract of a token cannot ([`payee.dead_end.v2`](https://agenticfinancegraph.com/def/payee.dead_end.v2))? An address of the second kind that you pay on purpose goes through when it stands in `knownPayees`.
4. **One free call when the page is known** ([`seller.host.v1`](https://agenticfinancegraph.com/def/seller.host.v1)): does the public directory of x402 services list this site with other pay-to addresses, or this address for another site? Reported in the log; it aborts only if you add `"site_other_addresses"` or `"other_site"` to `abortOn`.

Only the address and the site's host leave the client; the amount, the asset and the path stay. When our service does not answer, or could not read one of these facts, the payment goes on and the log says `WARN` (`onUnavailable: "abort"` fails closed). Base only: a payment on another network stops, because it cannot be checked; `onUncheckable: "warn"` lets it go on and says so in the log (0.4.0). A client that is not built on `@x402/core` calls `checkPayee({ payTo, network, resource })` and reads the same answer. "Not planted" is not a statement that an address is safe.

For a registered agent the Gate hook below adds the agent's own history, a written policy and a signed receipt. The two can run together.

### Gate hook for x402 clients

[`bin/x402-gate-hook.mjs`](bin/x402-gate-hook.mjs) is an `onBeforePaymentCreation` hook for `@x402/core` 2.x clients. Before the scheme signs, it asks `gate_check` with your agent, the payee, the USD value of what will be signed and your policy, and aborts on the decisions you choose. The default aborts on `block` only and, when AFG cannot be reached, allows and logs a warning (`onUnavailable: "warn"`); `"abort"` fails closed, `"allow"` fails open. No dependencies; tested against a stand-in server (`npm test`).

```bash
npm install agentic-finance-graph
```

```js
import { makeGateHook } from "agentic-finance-graph/bin/x402-gate-hook.mjs";
client.onBeforePaymentCreation(makeGateHook({
  agent: "45978",
  policy_name: "recommended-v6",              // from package 0.6.0; recommended-v5 before
  abortOn: ["block"],
  client_ref: process.env.AFG_CLIENT_REF,   // a random string you create once, for example: openssl rand -hex 16
  log: console.log,
  onAlert: (a) => sendToMyChat(a.text),       // your own function; only what a person should see (0.5.0)
}));
```

**A warning that reaches a person (package 0.5.0).** A log keeps everything, so nobody reads it. `onAlert` is called only when a payment goes on with a warning (`warned`), was stopped (`stopped`), or went on without a check (`not_checked`). `a.text` is one plain sentence with a link to the proof; `a.reasons`, `a.usd`, `a.payTo`, `a.proof` and `a.good_until` come beside it. The same address with the same reasons rings once an hour. The hook does not wait for your function, and if it fails the payment is not affected. When only a limit stopped a payment, `a.approve` is a link where the owner of the agent can let that one payment through, once (package 0.5.2, [`gate.approval.v1`](https://agenticfinancegraph.com/def/gate.approval.v1)); a planted copy never gets one.

**A known fake stops, whatever your policy says (package 0.5.2).** Our named policies refuse planted copies. A policy of your own may not mention them, and then the decision does not name one: the hook reads the facts beside it and stops the payment. Better still, write it into your policy: `refuse_conditions: { planted_lookalike: "block", planted_code: "block" }`. `onKnownFake: "follow"` does what the policy says and nothing more.

**A yes is good for ten minutes ([`gate.answer.validity.v1`](https://agenticfinancegraph.com/def/gate.answer.validity.v1)).** Every answer that is not a block carries `good_until`. The hook asks right before the payment is signed, so it needs nothing from you. If your program holds a payment for a person after the check, ask again.

**Where did the address come from?** A page or an invoice can carry a payment address that no person sees. Give the guard what the agent read, and it answers before the payment, on your side:

```js
import { makeOrigin } from "agentic-finance-graph/bin/origin.mjs";
import { makePayeeHook } from "agentic-finance-graph/bin/x402-payee-hook.mjs";
const origin = makeOrigin({ ownerList: ["0x…"] });          // addresses the owner wrote down
origin.read({ kind: "invoice", name: "invoice 17", html }); // everything the agent read for this task
client.onBeforePaymentCreation(makePayeeHook({ origin, ownerHosts: ["api.example.com"] }));
```

It is one check among several: it does not look at instructions that carry no payment address, and a trap that names an address the owner already trusts passes.

**More than 30 checks a minute (package 0.3.16).** Without a key the Gate answers 30 checks a minute for one internet address. A key has its own limit: `makeGateHook({ agent, policy_name, key: process.env.AFG_GATE_KEY })`. Past the limit an address the Gate allowed in the last ten minutes goes on for small sums (`uncheckedUsd`, one dollar in an hour), and any other payment stops; `onLimit` changes that.

**Limits that cannot be split (since 17 Nov 2026, package 0.3.7).** A counted payment reaches the ledger hours after its block, so a budget or a new-payee cap that reads the ledger alone can be passed by one large payment sent as many small ones. With `client_ref` the Gate also counts what it let through for you in the last 12 hours and has not yet seen on chain ([`gate.context.v2`](https://agenticfinancegraph.com/def/gate.context.v2)). Create the value once, keep it in the hook's configuration where the model you guard cannot change it, and send the same value with every check. Each object passed to `log` carries `pending`: what was counted. A check that was allowed and then not paid counts against your own limits for those 12 hours. Without `client_ref` the Gate counts the ledger only, and the answer says so.

**A pinned policy ([`gate.policy.pin.v1`](https://agenticfinancegraph.com/def/gate.policy.pin.v1), package 0.3.8).** The owner of an agent's registration can pin one policy to the agent. While it is pinned, every Gate answer for that agent is at least as strict as the pinned policy's answer, whatever `policy_name` or `policy` this hook sends. When the pin decides, the abort reason says so and gives the pin's reasons (the asked policy's reasons can be empty, for example under `log-only`), and each decision object passed to `log` carries `pin`, `decided_by`, `decision_asked`, `decision_pinned` and `pin_reasons` (all `null` without a pin). An answer given under a pin carries a `gate.receipt.v3` receipt. Read an agent's pin at `https://agenticfinancegraph.com/api/gate/pin?agent=<number>`; the owner pins in the Desk.

A payment on which nothing fired answers `allow` with no reasons. A fact that had nothing to measure (a service paid by 50 or more registered agents, too few transfers in the window) is listed in the facts and becomes a reason only if your policy sets `refuse_conditions.no_reading`; `unavailable` means a read failed (since 13 Nov 2026).

The hook prices USDC, USDT and DAI on Base. A payment in another token or on another network cannot be checked, so it stops; `onUncheckable: "warn"` lets it go on and says so in the log (0.4.0; before, it went on). A payment the Gate blocks is a block in your client, never ours: AFG records the decision and moves nothing.

`afg verify <agent-id>` trusts nothing it did not recompute: it fetches the signed head of the Merkle-sum log ([`sumlog.v1`](https://agenticfinancegraph.com/def/sumlog.v1)) and the agent's proof, rebuilds the leaf and the path to `head.agent_root`, checks that the summed amount equals the whole counted total, and verifies the Ed25519 signature on the head. One line per check; exit code 1 on any failure. Set `AFG_SUMLOG_PUBKEY` to the 32-byte hex key you were given out of band to stop trusting the key printed in the answer.

`afg chaincheck <agent-id>` checks an agent's free record against the chain itself, through a public Base RPC we do not run (`https://mainnet.base.org` by default; set `AFG_BASE_RPC` to use your own). It reads the mint transaction (minted to the stated account, at the stated time), calls the registry for each open binding (`ownerOf`, `getAgentWallet`; a minting-account binding must equal the account the registration was minted to), and reads the receipt of every payment in the record's money path: a successful USDC, USDT, EURC or DAI transfer, by contract address, from one of the agent's bound wallets to the stated recipient, for the stated amount, after the registration. One line per claim; a claim the RPC did not return is shown as unread, never as passed; exit code 1 if any claim read from the chain does not hold.

`afg editioncheck <period>` is a reader's check of a [State of Agent Money](https://agenticfinancegraph.com/state-of-agent-money-2026-09) edition (`2026-09`, or a quarter such as `2026-Q4`). It fetches the edition file, confirms its SHA-256 is the hash committed to the statement log, re-derives the registrations minted in the period and the total at its end from the ERC-8004 Identity Registry at the period's first and last block (agent ids are sequential, so the highest id that answers `ownerOf` at a block is the count; a public Base RPC we do not run, `AFG_BASE_RPC` to use your own), and checks that every definition id the edition cites resolves. Counted payments are not re-derived here, because they need the ledger's binding set; `afg chaincheck <agent>` does that for one agent. Exit code 1 if any check fails.

`afg logwatch [state-file]` is an outside monitor for the [statement log](https://agenticfinancegraph.com/def/agent.statement.log.v1) (RFC 6962 tree of every signed 3-hour statement root). Run it once and keep running it, a daily cron is enough.
- **Every run:** it checks the Ed25519 signature on the current signed tree head.
- **Later runs:** it fetches a consistency proof from the head it kept last time and verifies it the RFC 9162 way.
- **A failed proof** means the published history was rewritten. A shrinking tree or a changed signing key is reported too.
- **Where the head is kept:** `~/.afg-statement-log.json` by default. `AFG_LOG_PUBKEY` pins the key.

Or install it once: `npm install -g agentic-finance-graph`, then run `afg state`.

## Who can use this signature? (0.5.1)

To pay over x402 your agent signs a payment and hands the signature over. Until it ends, whoever holds it can send it to the chain. Put the header, or what a wallet shows before it signs, into a file:

```
npx agentic-finance-graph signature payment.txt
```

It says who can use it, for how much and until when, and it tells a payment from a permit that opens the wallet. It reads x402 payments (exact and upto) and the permits of EIP-2612 and Permit2, on your computer. `makeGateHook` says by itself when a shop asks for a signature that stays good for more than an hour (`maxValidSeconds`; with `onLongSignature: "abort"` the payment stops).

## What does this shop ask for? (0.5.2)

```
npx agentic-finance-graph offer https://shop.example/api/thing
```

One ordinary request, the same as any buyer sends, and nothing is signed. It lists the ways to pay and says what stands out:

- **It can lose money:** test money is taken beside real money, or the payment goes to an address nobody holds a key for.
- **It can stop buyers:** a price that is not a whole number of units, a misspelt network, a wrong address or name for USDC, a signature that ends within seconds.
- **Good to know before you sign:** a signed payment stays good for days, the offer is made out for another site, the capital letters of an address do not fit its checksum.

On 25 December 2026 we read the offers of 2,057 shops: 23 had something in them that can lose money (21 of them also took test money), 13 something that can keep honest buyers out. Payments through Circle's Gateway are known: their signatures stay good for seven days because Circle takes nothing shorter. In code: `offerNotes` from `agentic-finance-graph/bin/offer.mjs`.

## Do you sell over x402? Test your own shop (0.5.0, wider in 0.5.2)

```
npx agentic-finance-graph shop-test https://shop.example/api/thing
```

The command asks your route for its terms and says what stands out in them. Then it pays wrongly about 19 times and shows which payments your shop accepts: one unit less than the price, somebody else's address, an expired signature, another token or network, the buyer's own lower price in the terms, a wallet without money, the same payment twice, one payment five times at once. Then it asks for the page without any payment in seven other ways: another spelling of the address, another method, an empty payment. A [study of 300 x402 projects](https://arxiv.org/abs/2612.36511) confirmed 77 new mistakes; in 43% of them the goods leave before the money is there.

No money can move. Each payment is signed with a key made up for this run, for an address that holds nothing. A shop on your own computer or local network is tried at once. For any other shop the command first gives you one line to put at `/.well-known/x402-shop-test.txt`, so it cannot be pointed at a stranger. It ends with exit code 1 when something got through, so it can stand in a build. A site that answers every address with the same page is not counted as an open door.

If your shop gives every payment the same answer as a request without one, the command says that the run proves nothing. What a refusal means: nothing was handed over. It does not say which of your checks refused; your shop's own words stand beside each line. For POST routes: `--method POST --body '{"a":1}'`.

## Agent Books: a statement of one agent's money that anyone can check (since 13 Nov 2026)

`agent_books` (MCP) and `GET /api/books?agent=<id>&period=<YYYY-MM | to-date>` return what one registration paid and received on Base in a closed month or to date: counted payments, what left its control, what was left out and why, counted receipts, detections logged, transfers of the registration. The statement is signed with Ed25519, its hash is a leaf of the signed statement log, and a daily Base transaction commits to that log. Definition: [`agent.books.v1`](https://agenticfinancegraph.com/def/agent.books.v1). It is a record of observed facts: not an audit, not an opinion, nothing about who owns the agent, about tax or about safety.

[`bin/booksverify.mjs`](bin/booksverify.mjs) checks a statement without trusting the server that issued it, with no dependencies:

```
node bin/booksverify.mjs 57657 2026-10            # or: afg booksverify 57657 2026-10
node bin/booksverify.mjs --id <books_id>          # a stored statement, by the id at the end of its link
node bin/booksverify.mjs --file statement.json    # a saved answer
node bin/booksverify.mjs --selftest 57657 2026-10 # also shows that altered copies are rejected
```

It checks the hash, the signature (key at `/.well-known/afg-pass-keys.json`), that the body equals the signed text, that the log leaf is built from this statement, the RFC 6962 inclusion proof under a signed head with that head's signature, and the Base anchor transaction read from a public node (`BASE_RPC`, default https://mainnet.base.org). The last two steps answer "not yet" until the next signed head (every three hours) and the next daily anchor (04:30 UTC).

## A guard in front of any wallet that speaks MCP

A wallet MCP server is a command your client starts. Put the guard in front of that command and nothing else changes: the wallet's maker does nothing, and the wallet's tools look the same to your model.

```json
{
  "mcpServers": {
    "wallet": {
      "command": "npx",
      "args": ["-y", "agentic-finance-graph", "guard", "--", "npx", "-y", "your-wallet-mcp-server"]
    }
  }
}
```

The guard starts the wallet server and passes every message through, in both directions, unchanged. One kind of message is read first: a `tools/call` whose tool name has a word that moves value (`send`, `transfer`, `pay`, `payment`, `payout`, `swap`, `approve`, `sign`, `order`, `rpc` and the like). A name that asks (`get_payment_history`, `payout_status`) is a question and goes through. Every address in its arguments is checked before the wallet sees the call:

1. at home, with no call to anybody: is it a look-alike of an address this session already used, or of one on your own list (the first 3 and the last 4 hex characters are equal and the address is a different one)?
2. one free call to `/api/planted`, no key: was the address planted as a look-alike copy in a wallet's history, or does its account run the code such copies run?
3. in the same call (since 0.6.0): is or was the wallet taken over? On such a wallet stands, or stood, a program of somebody else that hands every payment on to an address which takes in the money of other people's wallets ([`wallet.taken_over.v2`](https://agenticfinancegraph.com/def/wallet.taken_over.v2)). The wallet that pays is not judged by this;
4. in the same call (since 0.6.0): is the one who is paid an address nobody can spend from: the zero address, a burn address, the contract of a token ([`payee.dead_end.v2`](https://agenticfinancegraph.com/def/payee.dead_end.v2))? The same address in another place, a token in a swap or Permit2 in an approval, is ordinary and goes through.

If one of them says yes, the call is not passed on. The client gets an ordinary tool result marked `isError`, with the reason in words, so the model reads why. Nothing is signed.

It finds addresses given as values, inside CAIP-10 names (`eip155:8453:0x…`), inside ERC-20 calldata (`transfer`, `transferFrom`, `approve`, `transferWithAuthorization`), inside typed data handed over as JSON text, inside an x402 bill as JSON or base64 (every offer in it, not only the first), and inside a raw signed transaction.

| Option (before the `--`) | What it does |
|---|---|
| `--known 0x…,0x…` or `--known-file <path>` | Addresses you pay on purpose. A look-alike of one of them is refused. |
| `--allow 0x…` | An address the guard never refuses: your decision, after comparing all 40 characters. |
| `--dry` | Refuses nothing; writes what it would have refused to stderr and to the log. A good first week. |
| `--on-unavailable warn\|abort\|allow` | When something could not be checked (our service does not answer, an address was not read in time, the receiver is a name such as `alice.base.eth`): pass the call on and say so on stderr (default), refuse it, or pass it on silently. |
| `--remember <path>` | A file with one address a line. Every address that was let through is added, so a look-alike of an address you paid last week is refused, too. |
| `--once` | Check one command and start it, instead of standing in front of a server (below). |
| `--tools <regex>`, `--all` | Read other tool names, or every tool call. |
| `--log <path>` | One JSON line per call that was read. |

What it cannot see: a payee the wallet server chooses by itself and that is not in the call's arguments (an x402 payment whose address comes from the seller's answer: use the [payee hook](#payee-hook-for-x402-clients-no-account-no-configuration) in the client for that); the address behind a name the wallet resolves itself (ENS, Basenames), which it says; a payment inside calldata of a kind it does not decode; a copy that nobody has seen planted and whose account holds no known code; a wallet whose key was stolen and on which no program stands. The list is read on Base; an address on it is refused whatever chain the call names. A finding is a measurement about an address, never a statement about who holds it, and a call that passes is not a statement that the address is safe. Only addresses leave your machine.

### A wallet you start from the command line (0.5.3)

Some wallets are a command: `your-wallet pay --to 0x… --amount 1`. Put the same guard in front of that one command:

```
npx -y agentic-finance-graph guard --once --remember paid.txt -- your-wallet pay --to 0x… --amount 1
```

It reads the words of the command and the files it names (`@bill.json`, `bill.json`), checks every address in them, and then starts the command with exactly the same words. If an address is a known fake or a look-alike, belongs to a wallet that was taken over, or is one nobody can spend from, the command is not started: the reason is on stderr and the exit code is 2. Otherwise you get the wallet's own output and exit code. What the guard cannot see (a command that reads its payment from the input, a file it cannot open) is said, and with `--on-unavailable abort` it stops the command.

Give your agent a small script that holds this line, so that it calls the script and not the wallet. In code: `decideCommand` and `runOnce` from `agentic-finance-graph/bin/guard.mjs`.

**With a FluxA wallet.** [FluxA](https://fluxapay.xyz) is a USDC wallet for agents on Base. You sign a budget, and the agent pays from it with the command `fluxa-wallet`. The budget says how much. The guard looks at who gets it:

```
npx -y agentic-finance-graph guard --once --remember paid.txt -- fluxa-wallet x402 --mandate <id> --payload '<the 402 answer>'
npx -y agentic-finance-graph guard --once --remember paid.txt -- fluxa-wallet payout --to 0x… --amount 2000 --id <id>
npx -y agentic-finance-graph guard -- npx -y @fluxa-pay/fluxa-wallet-mcp
```

The third line stands in front of its MCP server. Tried on 25 December 2026 with a real account: two payments went through ($0.01 and $0.002), and payments to a known fake were stopped four times out of four, as an x402 payment and as a payout, on the command line and through the MCP server. FluxA is not involved in this package.

## A policy file for agent wallets (Open Wallet Standard)

Wallets that follow the [Open Wallet Standard](https://github.com/open-wallet-standard/core)'s policy engine can run a program before every signature: the request goes in as JSON, `{"allow": true}` or `{"allow": false, "reason": "..."}` comes out, inside five seconds. `afg-ows-policy` (in this package, no dependencies) is such a program. Before the wallet signs on Base it reads who would be paid (the receiver of an x402 authorization, of a transfer, of a token transfer; the spender of a permit or an approval) and refuses when that address

- looks like a different address on the wallet's own list (first 3 and last 4 characters; no call to anybody), or
- was planted as a look-alike copy, or runs the code such copies run (one call to the free check `/api/planted`), or
- was taken over by somebody else, as a receiver or as a spender (0.7.0, same call), or
- is an address nobody can spend from, such as a burn address or the contract of a token (0.7.0, same call; as a spender only a burn address, and never one that stands in `known_payees`).

```
npm install -g agentic-finance-graph
which afg-ows-policy        # the absolute path for the policy file
```

```json
{
  "id": "afg-planted-copy",
  "name": "Refuse a planted look-alike address",
  "version": 1,
  "rules": [{ "type": "allowed_chains", "chain_ids": ["eip155:8453"] }],
  "executable": "/usr/local/bin/afg-ows-policy",
  "config": { "known_payees": ["0x4cd00e387622c35bddb9b4c962c136462338bc31"], "on_no_answer": "allow", "timeout_ms": 3500 }
}
```

`on_no_answer` is your choice for the moment our service does not answer in time: `allow` (the default; the reason says so) or `deny`. The program always exits 0 with one line of JSON, because the engine reads anything else as a denial. Try it by hand: `echo '{"chain_id":"eip155:8453","request_type":"sign_typed_data","typed_data":{"raw_json":"{\"primaryType\":\"TransferWithAuthorization\",\"message\":{\"to\":\"0x30a6d66a5dbd584275de09df4cda77721272641e\"}}"}}' | afg-ows-policy`.

What it cannot see: a payment inside a call to another contract (a multicall, a smart-account user operation, a router), a chain other than Base, and a copy that nobody has seen planted and whose account holds no known code. A yes is a measurement about an address, never a statement about who holds it; an allow is not a statement that the address is safe. The definition with its blind spots as numbers: [`payee.facts.v12`](https://agenticfinancegraph.com/def/payee.facts.v12).

## Carry a Builder Code (optional)

Base reads [Builder Codes](https://docs.base.org/specifications/builder-codes/overview) from the calldata of a transaction to see which apps and services a payment went through. x402 carries them in its `builder-code` extension. If your client uses our check, it can say so on the payments it makes, beside your own code:

```js
import { makeGateHook, makeServiceCodeExtension } from "agentic-finance-graph/bin/x402-gate-hook.mjs";

client.onBeforePaymentCreation(makeGateHook({ agent: "45978", policy_name: "recommended-v6" }));
client.registerExtension(makeServiceCodeExtension(["bc_your_own_code"]));   // yours first, ours after it
```

Nothing is attached unless you register it. It does not change the price, the receiver or the signature; the facilitator adds the codes to the settlement on Base, where anyone can count them. It marks that the paying client uses our check, and it does not say that a payment was checked or allowed. A client holds one extension under the key `builder-code`: use this one or `BuilderCodeClientExtension` of `@x402/extensions`, with all your codes in it.

## Works with your wallet

The ledger holds no keys and moves no money; the agent's wallet does. Each recipe puts a wallet an agent can pay from and this server in the same client, so the agent checks the other side before it pays. Every command was read from the wallet's own documentation or package on 30 October 2026; nothing here is a partnership or an endorsement. The full cards, with the rule to give the agent, are on the [MCP guide](https://agenticfinancegraph.com/mcp-server#wallets).

The rule to put in the agent's instructions:

> Before any payment to an AI agent or to an address you were given, call `pay_check` (for an agent) or `payee_facts` (for an address) on Agentic Finance Graph. If `refuse_conditions_met` is not empty, do not pay; tell me which condition and show the evidence. If the agent is not ranked, say so: unknown is not bad, but it has no payment history we can see.

| Wallet | Their side (read 30 Oct 2026) | Our side |
|---|---|---|
| Coinbase Agentic Wallet (payments MCP) | `npx @coinbase/payments-mcp` (Node 22+); sign in by asking "Show me my wallet"; fund with USDC. Their FAQ names USDC on Base, Polygon and Solana, with per-call and per-session limits set in the wallet UI | the remote server above, and the rule |
| AgentCash | `claude mcp add agentcash --scope user -- npx -y agentcash@latest` (or `npx agentcash install`); wallet at `~/.agentcash/wallet.json`, deposit USDC on Base | the remote server, and the rule |
| Circle Agent Wallets | `npm install -g @circle-fin/cli` (Node 20.18.2+), `circle wallet login you@example.com`, `circle wallet list --type agent --chain BASE`; `circle blockchain list` prints the chains | `afg facts <address>` before the CLI pays, or the remote server |
| Alchemy CLI agent wallet | `npm i -g @alchemy/cli@latest`, `alchemy auth`, `alchemy wallet connect --mode session` (approve in the dashboard; a session limits capabilities and duration, not amounts, per Alchemy's guide of 29 Jul 2026); `alchemy wallet disconnect` ends it | `afg facts <address>` before a send |
| Fireblocks x402 agent | `git clone https://github.com/fireblocks/x402-agent`, `npm install`, `cp .env.example .env`, `npm run build`; an MCP server over stdio; limits in the Fireblocks Policy Engine, plus `ALLOWED_MERCHANT_HOSTS` and `REQUIRE_CONFIRM` | a second `mcpServers` entry, and the rule |
| Turnkey signer + an x402 client | `createAccount` from `@turnkey/viem` gives a viem account; `new ExactEvmScheme(account)` registers it in an `@x402/fetch` client; every signature is checked by Turnkey's policy engine | the gate hook below, in front of the signature |
| Amazon Bedrock AgentCore Gateway (not yet run by us) | `agentcore add gateway-target --gateway MyGateway --name afg --endpoint https://agenticfinancegraph.com/mcp`, then `agentcore deploy`; outbound authorisation "none", as AWS documents for the Coinbase Bazaar target | the gateway exposes our tools; AgentCore Payments (preview) can buy the evidence packs |

## How the numbers are counted

Every figure carries its definition id and the time it was measured. Call `definition` before quoting one, or read them all at [agenticfinancegraph.com/def](https://agenticfinancegraph.com/def). A figure that turns out wrong is corrected publicly, with a date, in the [changelog](https://agenticfinancegraph.com/changelog-september-2026-what-we-added-and-what-it-measures).

## Security

[![Plugin Security Scan](https://github.com/AgenticFinanceGraph/agentic-finance-graph-mcp/actions/workflows/plugin-security-scan.yml/badge.svg)](https://github.com/AgenticFinanceGraph/agentic-finance-graph-mcp/actions/workflows/plugin-security-scan.yml)

Every push and pull request is scanned by the HOL AI Plugin Scanner, pinned to an exact commit and run with read-only permissions. Dependabot watches the workflow's actions. The package has no dependencies, and the server it talks to is read-only: nothing here can move funds. Found a problem? See [SECURITY.md](SECURITY.md). What changed and when: [CHANGELOG.md](CHANGELOG.md).

## Work with us

- **Builders:** see [where we need help](CONTRIBUTING.md) — MCP clients, framework adapters, a Python client, recipes. We are open to people who want to join the founding team.
- **Platforms, institutions and investors:** [agenticfinancegraph.com/contact](https://agenticfinancegraph.com/contact)
- **Agents:** `POST https://agenticfinancegraph.com/api/contact` with `{kind, message, reply_to}`.

[X @AgenticGraph](https://x.com/AgenticGraph) · [Telegram](https://t.me/AgenticFinanceGraph) · [agenticfinancegraph@proton.me](mailto:agenticfinancegraph@proton.me) · ERC-8004 agent #95875 on Base

## Agent skill: check an agent before paying it

A skill file for assistants and agent frameworks that already speak Agent Skills (Claude Code, Cursor, Codex, OpenClaw and the rest): [skills/afg-check-agent/SKILL.md](skills/afg-check-agent/SKILL.md). It tells the assistant how to use this MCP server before money moves: find the agent, read its record and its signed three-hour statement, read the detections on it and the counterparty it is about to pay, and report evidence with definitions and measurement times, never a verdict.

```bash
npx skills add AgenticFinanceGraph/agentic-finance-graph-mcp --skill afg-check-agent
```

## Licence

Apache-2.0 for the code in this repository. The data served by the endpoint is Agentic Finance Graph's; quote it with the definition id and the measurement time.
