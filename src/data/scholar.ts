/**
 * Citation count from the public Google Scholar profile, shown once on the
 * Research page. Source of the number: src/data/scholar.json. The committed
 * file is the baseline; in CI, scripts/scholar-fetch.mjs overwrites it inside
 * the runner (never committed) with a fresh, validated read or with the last
 * good value. The number always travels with the date it was read
 * (`fetchedAt`), never the build date. If the record is not valid, `scholar`
 * is null and the page leaves the line out.
 */
import record from './scholar.json';

export { asOf, formatCount, formatReadDate } from '../lib/scholar-format';

const valid =
  Number.isInteger(record.citations) &&
  record.citations > 0 &&
  /^\d{4}-\d{2}-\d{2}$/.test(record.fetchedAt) &&
  !Number.isNaN(Date.parse(record.fetchedAt));

export const scholar = valid ? { citations: record.citations, fetchedAt: record.fetchedAt } : null;
