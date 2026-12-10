// Read-only completed pilot edition for the results preview. Never writes a run or an award.
import { boards } from '../../design/spojky/boards.js';
import { mountCompletedResult } from '../../design/spojky/game.js?v=spojky-result1';

export function mountSample(screen, { onPlay, onBack }) {
  const board = boards[0];
  const stats = { elapsedMs: 74000, moves: 5, hints: 1, calmMode: false, legacy: false, attemptId: null };
  const rows = [
    { rank: 1, name: 'Sova v tisku', avatar: '😎', elapsedMs: 61000, moves: 4, hintsUsed: 0 },
    { rank: 2, name: 'Ty', avatar: '🙂', isMe: true, elapsedMs: stats.elapsedMs, moves: stats.moves, hintsUsed: stats.hints },
    { rank: 3, name: 'Modrá pastelka', avatar: '🧩', elapsedMs: 85000, moves: 6, hintsUsed: 1 },
  ];
  const standings = { status: 'ready', preview: true, rows, mine: rows[1], total: rows.length };
  return mountCompletedResult(screen, {
    board, week: 1, stats, onBack,
    resultActions: {
      onResult: () => ({ primaryLabel: 'Zahrát dnešní Spojky', xpLabel: '+200 XP', firstAward: true, standings }),
      onPrimary: onPlay,
      onShare: () => window.shareProplet('Takhle vypadá nová výsledkovka Spojek v Propletu.\n\n' + location.origin + '/?open=spojky&spojkySample=1'),
    },
  }, board.answers.map(answer => answer.path));
}
