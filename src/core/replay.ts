import { getSongById } from '../songs/index.ts';
import { MatchEngine } from './match_engine.ts';
import type { MatchResult, ReplayData } from './types.ts';

/**
 * Deterministically replays a recorded ReplayData through a fresh MatchEngine
 * using the exact recorded inputs (ignoring live Bot AI randomness since events are pre-recorded).
 */
export function runReplay(replay: ReplayData, stepMs = 10): MatchResult {
  const song = getSongById(replay.songId);
  const engine = new MatchEngine({
    song,
    matchSeed: replay.matchSeed,
    mode: replay.mode ?? 'battle',
    playbackRate: replay.playbackRate ?? 1.0,
    p1: { label: 'Player 1' },
    p2: { label: 'Player 2' },
    p1PickId: replay.p1PickId,
    p2PickId: replay.p2PickId,
    config: replay.balanceSnapshot,
    recordReplay: false,
  });

  const events = replay.events.slice().sort((a, b) => a.timeMs - b.timeMs);
  let cursor = 0;

  for (let t = 0; t <= song.durationMs + stepMs; t += stepMs) {
    while (cursor < events.length && events[cursor].timeMs <= t) {
      const ev = events[cursor++];
      if (ev.type === 'lane_down' && ev.lane !== undefined) {
        engine.handleInputDown(ev.playerIndex, ev.lane, ev.timeMs);
      } else if (ev.type === 'lane_up' && ev.lane !== undefined) {
        engine.handleInputUp(ev.playerIndex, ev.lane, ev.timeMs);
      } else if (ev.type === 'fire') {
        engine.triggerFire(ev.playerIndex, ev.timeMs);
      }
    }
    engine.step(t);
    if (engine.isFinished()) break;
  }

  return engine.finalizeMatch();
}
