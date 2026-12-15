/**
 * A page's brief for AI assistants: its figures in plain sentences and labelled tables, in English.
 * It is rendered twice: once in a visible, collapsed "At a glance" block for readers and crawlers
 * that only read HTML, and once in `<template data-agent>` for the Markdown copy (web/markdown.ts
 * unwraps the template and drops the visible copy so the two formats do not duplicate it). A browser
 * can open the details block to read the same figures the model sees.
 *
 * WHY (owner, 2026-11-18: let AI use the site's data points). The visible pages carry their figures in
 * picker rows, heat grids and charts: right for a reader, unlabelled numbers for a model. The brief
 * gives a model what it would quote, with units, the window, the exchanges covered and where the full
 * list is as JSON. English, whatever the reader's language: it is for the model, and figures quoted
 * from it read the same in any answer.
 */

import { esc } from "./format";
import { withLocale } from "./i18n";
import { SITE_ORIGIN } from "./site";

export interface AgentBriefContext {
  /** When the figures on this page were read; defaults to the render time. */
  asOf?: Date | string | null;
  /** The canonical page address to repeat in the visible source line. */
  canonical?: string;
}

/** The brief's markup, rendered in English. `render` builds the inner HTML. */
export function agentBrief(render: () => string, context: AgentBriefContext = {}): string {
  const inner = withLocale("en", render).trim();
  if (!inner) return "";
  const when = utcMinute(context.asOf ?? new Date());
  const canonical = context.canonical ?? SITE_ORIGIN;
  const meta = `<p class="notes agent-glance-meta">Source: exchanges via airrates.net${when ? ` · data as of ${esc(when)}` : ""} · not financial advice · <a href="${esc(canonical)}">this page</a> · <a href="https://member.airrates.net/member/membership">Plans and trial</a></p>`;
  return `<details class="agent-glance"><summary><b>At a glance</b> — the figures in words</summary>${inner}${meta}</details><template data-agent>${inner}</template>`;
}

/** A labelled table: `head` is plain text, `rows` are cells of ready HTML. */
export function agentTable(head: readonly string[], rows: readonly (readonly string[])[]): string {
  if (rows.length === 0) return "";
  const th = head.map((cell) => `<th>${esc(cell)}</th>`).join("");
  const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`);
  return `<table><thead><tr>${th}</tr></thead><tbody>${body.join("")}</tbody></table>`;
}

/** "2026-11-18 04:21 UTC": a moment as a model should quote it, never "3m ago". */
export const utcMinute = (when: Date | string | null): string => {
  if (when === null) return "";
  const time = new Date(when).getTime();
  return Number.isFinite(time)
    ? `${new Date(time).toISOString().slice(0, 16).replace("T", " ")} UTC`
    : "";
};

/** "71%": one part of a whole, rounded; empty when the whole is nothing. */
export const share = (part: number, whole: number): string =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "";
