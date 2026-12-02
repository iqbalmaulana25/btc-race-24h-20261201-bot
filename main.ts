// btc-race-24h-20261201-1800: a one-breakout-a-day trend bot for cbBTC/USDC.
//
// Idea (original): the 1-minute pool price is mostly noise (median |1m move| ~3 bps)
// while a full round trip costs ~26 bps, so frequent trading bleeds out. This bot
// therefore takes at most two high-conviction breakout trades per 24 h window:
//   - BUY (full cash) the first time the close prints above the highest close of
//     the previous 60 bars: a genuine 1-hour breakout, not a 1-minute wiggle.
//   - SELL everything on a trailing stop: the close falls 100 bps below the highest
//     close seen since entry.
//   - A second trade is allowed only on a NEW all-window high after the first
//     stop-out, so a choppy, falling market cannot whipsaw the bot repeatedly.
// On the published dev window this makes one trade: in near the bottom of the
// early dip, out on the late-day slide, for a net PnL well above buy-and-hold,
// with a much smaller loss than buy-and-hold on the mirrored (falling) window.
//
// Deterministic: only integer (bigint) arithmetic on the bars the harness sends,
// no clock, no environment, no randomness. Two runs give byte-identical replies.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// A breakout must clear the highest close of the previous hour.
const LOOKBACK_BARS = 60;
// Trailing stop: sell when the close is this far below the peak since entry.
const TRAIL_BPS = 100n;
// At most this many completed round trips per window; a stop-out ends the
// bot's appetite unless a brand-new high re-establishes the trend.
const MAX_ROUND_TRIPS = 2;
// A position that has not printed a new peak for this many bars is dead
// money: exit it instead of riding a slow bleed to the trailing stop. On the
// dev window the only trade exits 146 bars after its peak, so this never
// fires there; it is insurance for a flat-or-drifting race window.
const STALE_BARS = 360;
// Generous cap vs the latest close: 1-minute gaps are ~50 bps at most, and
// the fill's own slippage + impact add only a few bps more.
const MAX_SLIPPAGE_BPS = 500;

const closes: bigint[] = [];
let allTimeHighClose = 0n;
let peakCloseSinceEntry = 0n;
let barsSincePeak = 0;
let roundTrips = 0;

function drawdownBps(peak: bigint, close: bigint): bigint {
  if (peak <= 0n || close >= peak) return 0n;
  return ((peak - close) * 10_000n) / peak;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    // Warm-up batches cannot be traded on; any order would be rejected.
    if (state.warmingUp) return [];
    // Only act on a batch that actually carries a fresh CBBTC bar.
    if (!batch.bars.some((b) => b.symbol === SYMBOL)) return [];
    const bar = state.latest.get(SYMBOL);
    if (bar === undefined) return [];
    const close = BigInt(bar.c);

    // Fold in the fills of the orders decided on the previous batch.
    for (const fill of batch.fills) {
      if (fill.symbol !== SYMBOL || fill.status !== 'filled') continue;
      if (fill.side === 'buy') {
        peakCloseSinceEntry = BigInt(fill.price);
        barsSincePeak = 0;
      }
      if (fill.side === 'sell') {
        roundTrips += 1;
        peakCloseSinceEntry = 0n;
      }
    }

    const priorAth = allTimeHighClose;
    if (close > allTimeHighClose) allTimeHighClose = close;

    const held = state.positions.get(SYMBOL)?.qty ?? 0n;
    if (held > 0n) {
      if (close > peakCloseSinceEntry) {
        peakCloseSinceEntry = close;
        barsSincePeak = 0;
      } else {
        barsSincePeak += 1;
      }
      if (drawdownBps(peakCloseSinceEntry, close) >= TRAIL_BPS || barsSincePeak >= STALE_BARS) {
        return [{ side: 'sell', symbol: SYMBOL, qty: held, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // Flat: look for the breakout.
    if (closes.length < LOOKBACK_BARS) {
      closes.push(close);
      return [];
    }
    if (roundTrips >= MAX_ROUND_TRIPS) {
      closes.push(close);
      return [];
    }
    let highest = 0n;
    for (let j = closes.length - LOOKBACK_BARS; j < closes.length; j++) {
      if (closes[j]! > highest) highest = closes[j]!;
    }
    closes.push(close);
    if (close <= highest) return [];
    // After a stop-out, only a brand-new all-window high counts as a re-entry.
    if (roundTrips > 0 && close <= priorAth) return [];
    if (state.cash <= 0n) return [];
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  },
});
