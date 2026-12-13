/**
 * The activity-log timeline: time on the left, a rail of dots down the middle, the entry on the
 * right, newest first. Two pages draw it, the Chart page's mentions panel (web/mentions.ts) and the
 * Press releases page (web/press.ts), and both take every structural rule from here, so the rail
 * cannot be right on one and broken on the other.
 *
 * ONE GRID, NOT ONE PER ROW. The bug this file exists for (owner, 2026-12-13): the list was a flex
 * column of entries, and each entry was its own grid, so its first column was sized `auto` from that
 * entry's own time. "Dec 1, 2026" is a character narrower than "Nov 30, 2026", so the middle column
 * and its dot and line sat 6.6px further right on every row whose day has two digits, and the rail
 * stepped sideways where the two met: the line broke between Dec 1 and Nov 30. The list itself is
 * the grid now, with a first column sized to the widest time in it (`max-content`), and every entry
 * spans the list's columns and takes its own from them with `subgrid`. Every time is therefore as
 * wide as the widest, and the rail is one straight line, whatever the dates or the reader's zone.
 * Browsers without subgrid get the old per-row columns back, which still reads, just with the step.
 *
 * The line is also sized to the seams: it runs from its dot to the next one by covering this entry's
 * bottom padding and the next entry's top padding, so changing `--tl-pad` (or the type around it)
 * cannot leave a gap between two entries.
 *
 * The markup and class names are the mentions panel's (product-app packages/mormv1 components/agent
 * /AgentActivityLogTimeline.tsx), itself the trading app's activity log, so the pages read like the
 * site's other event lists. Its terminal colours are exchanged for the site's theme variables, so
 * every theme re-colours the rail, and each page adds only its own type and badges on top.
 */
export const TIMELINE_CSS = `.agent-activity-log-timeline{list-style:none;margin:0;padding:0 4px;display:grid;grid-template-columns:max-content var(--tl-rail,20px) minmax(0,1fr);column-gap:8px;--tl-pad:12px}
.agent-activity-log-item{grid-column:1/-1;display:grid;grid-template-columns:auto var(--tl-rail,20px) minmax(0,1fr);grid-template-columns:subgrid;column-gap:8px;padding:var(--tl-pad) 0;align-items:start;position:relative}
.agent-activity-log-track{position:relative;display:flex;justify-content:center;align-self:stretch;padding-top:6px}
.agent-activity-log-track-line{position:absolute;top:10px;left:50%;width:1px;transform:translateX(-50%);background:rgba(var(--ink-rgb),.5);pointer-events:none;z-index:0;bottom:calc(-10px - 2*var(--tl-pad))}
.agent-activity-log-dot{position:relative;width:8px;height:8px;border-radius:50%;flex-shrink:0;z-index:1;background:rgba(var(--ink-rgb),.5)}
.agent-activity-log-dot--latest{background:var(--accent)}
.agent-activity-log-body{min-width:0;display:flex;flex-direction:column;gap:6px}
.agent-activity-log-time{font:11px var(--mono);font-variant-numeric:tabular-nums;color:rgba(var(--ink-rgb),.75);white-space:nowrap;text-align:right;justify-self:end}`;
