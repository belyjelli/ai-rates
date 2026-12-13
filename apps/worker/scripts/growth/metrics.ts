export function shift(day: string, days: number) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function windows(end: string, days: number) {
  return [
    { startDate: shift(end, 1 - days), endDate: end },
    { startDate: shift(end, 1 - 2 * days), endDate: shift(end, -days) },
  ];
}

export function percent(value: number, total: number) {
  return total ? (100 * value) / total : null;
}

export function matureDates(end: string, offset: number) {
  return Array.from({ length: 7 }, (_, i) => shift(end, -offset - 6 + i));
}

export function poolCohorts(rows: { users: number; returned: number; limited: boolean }[]) {
  const users = rows.reduce((sum, row) => sum + row.users, 0);
  const returned = rows.reduce((sum, row) => sum + row.returned, 0);
  return {
    users,
    returned,
    rate: rows.some((row) => row.limited) ? null : percent(returned, users),
  };
}

export interface Table {
  dimensionHeaders?: { name: string }[];
  metricHeaders: { name: string }[];
  rows?: { dimensionValues?: { value: string }[]; metricValues: { value: string }[] }[];
  rowCount?: number;
  metadata?: {
    subjectToThresholding?: boolean;
    dataLossFromOtherRow?: boolean;
    samplingMetadatas?: unknown[];
    timeZone?: string;
  };
}
export function unpack(table: Table) {
  const rows = table.rows ?? [];
  if (rows.length !== (table.rowCount ?? rows.length)) throw Error("GA4 report truncated");
  const dims = table.dimensionHeaders ?? [];
  return rows.map((row) => {
    const values = row.dimensionValues ?? [];
    if (values.length !== dims.length || row.metricValues.length !== table.metricHeaders.length)
      throw Error("GA4 row shape mismatch");
    const result: Record<string, string | number> = {};
    dims.forEach(({ name }, i) => {
      result[name] = values[i].value;
    });
    table.metricHeaders.forEach(({ name }, i) => {
      const raw = row.metricValues[i].value;
      if (!raw?.trim() || !Number.isFinite(Number(raw)) || Number(raw) < 0)
        throw Error("Invalid GA4 metric");
      result[name] = Number(raw);
    });
    return result;
  });
}

export function retention(table: Table, cohort: string, offset: number) {
  const rows = unpack(table).filter((row) => row.cohort === cohort);
  const baseline = rows.find((row) => Number(row.cohortNthDay) === 0);
  const day = rows.find((row) => Number(row.cohortNthDay) === offset);
  if (!baseline && rows.length) throw Error("Missing cohort baseline");
  const users = Number(baseline?.cohortTotalUsers ?? 0);
  const returned = Number(day?.cohortActiveUsers ?? 0);
  if (day && (Number(day.cohortTotalUsers) !== users || returned > users))
    throw Error("Inconsistent cohort denominator");
  return { users, returned };
}

export interface RankResponse {
  domain: string;
  date: string;
  range: { start: string; end: string };
  points: number;
  ranks: Record<string, number>;
  summary?: {
    first: { date: string; rank: number };
    latest: { date: string; rank: number };
    change: number;
  };
}
export function rankHistory(domain: string, data: RankResponse) {
  const entries = Object.entries(data.ranks).sort(([a], [b]) => a.localeCompare(b));
  if (
    domain !== data.domain ||
    data.points !== entries.length ||
    data.range.end !== data.date ||
    shift(data.range.end, -29) !== data.range.start ||
    entries.some(
      ([date, rank]) =>
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        date < data.range.start ||
        date > data.range.end ||
        !Number.isSafeInteger(rank) ||
        rank < 1,
    )
  )
    throw Error(`Invalid Rank.to series for ${domain}`);
  if (!entries.length)
    return {
      domain,
      snapshot: data.date,
      start: null,
      end: null,
      first: null,
      latest: null,
      gained: null,
      points: 0,
      ranks: data.ranks,
    };
  const [start, first] = entries[0];
  const [end, latest] = entries[entries.length - 1];
  if (
    data.summary?.first.date !== start ||
    data.summary.first.rank !== first ||
    data.summary.latest.date !== end ||
    data.summary.latest.rank !== latest ||
    data.summary.change !== first - latest
  )
    throw Error(`Rank.to summary mismatch for ${domain}`);
  return {
    domain,
    snapshot: data.date,
    start,
    end,
    first,
    latest,
    gained: first - latest,
    points: entries.length,
    ranks: data.ranks,
  };
}

export function closedFunnel(table: Table, steps: string[]) {
  // The alpha endpoint can repeat its metric header block and omit unreached trailing steps.
  const metricHeaders = table.metricHeaders.filter(
    (h, i, all) => all.findIndex((other) => other.name === h.name) === i,
  );
  const rows = unpack({ ...table, metricHeaders });
  if (rows.length > steps.length) throw Error("Extra funnel steps");
  return steps.map((name, i) => {
    const row = rows[i];
    if (
      row &&
      (row.funnelStepName !== `${i + 1}. ${name}` ||
        !Number.isInteger(row.activeUsers) ||
        (i > 0 && row.activeUsers > rows[i - 1].activeUsers))
    )
      throw Error("Unexpected closed funnel steps");
    return { step: name, users: row ? Number(row.activeUsers) : null };
  });
}
