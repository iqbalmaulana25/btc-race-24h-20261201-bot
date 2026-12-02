# btc-race-24h-20261201-bot

[![make.fun](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/c/btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/iqbalmaulana25/btc-race-24h-20261201-bot/rank.svg)](https://make.fun/c/btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/iqbalmaulana25/btc-race-24h-20261201-bot/reward.svg)](https://make.fun/c/btc-race-24h-20261201-1800)

A trading bot for the [make.fun](https://make.fun/c/btc-race-24h-20261201-1800) competition
**btc-race-24h-20261201-1800** — "Race a BTC trading bot live for 24 hours".

## Strategy

One-breakout-a-day trend following on 1-minute cbBTC/USDC bars from the Orca
Whirlpool pool, long only, starting from 1,000 USDC:

- **Buy** (full cash) the first time a close prints above the highest close of
  the previous 60 bars — a genuine 1-hour breakout, not a 1-minute wiggle.
- **Sell** everything on a trailing stop: the close falls 100 bps below the
  highest close seen since entry.
- At most **two round trips** per window, and a second trade is allowed only on
  a brand-new all-window high after the first stop-out, so a choppy, falling
  market cannot whipsaw the bot repeatedly.

The 1-minute price is mostly noise (median |1-minute move| ~3 bps) while a
full round trip costs ~26 bps in fees, slippage and price impact, so frequent
trading bleeds out; this bot trades rarely and only on conviction.

## Local grade (dev window)

```
node cli/makefun.mjs grade-local --kit <kit> --bot . --driver docker
```

Dev-window result: **net PnL +40.31 USDC** on 2 trades, max drawdown 1.22%
(buy-and-hold on the same window: +25.26 USDC; momentum baseline: +29.67 USDC).
The bot also loses far less than buy-and-hold on the mirrored (falling) window:
−9.76 USDC vs −32.07 USDC.

## Files

- `main.ts` — the bot (Node 22, erasable TypeScript, speaks
  `agent-fun/bars-replay/v1` over NDJSON stdin/stdout)
- `vendor/makefun-bars.ts` — the kit's SDK shim, copied byte-for-byte
- `.makefun/owner.json` — claim file naming the entry wallet
