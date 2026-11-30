/**
 * Formatting for the citation sentence on Research (CitationCount.astro).
 * Pure, with erasable types only: scripts/scholar-format.test.mjs imports it with Node.
 */
import type { Lang } from '../i18n/ui';

const locale = (lang: Lang) => (lang === 'it' ? 'it-IT' : 'en-GB');

/** "179", "1,204" (en-GB), "1204" / "12.345" (it-IT). */
export const formatCount = (n: number, lang: Lang): string => new Intl.NumberFormat(locale(lang)).format(n);

/**
 * "30 November 2026" / "30 novembre 2026". The stored value is a calendar date
 * in Rome; noon UTC keeps it on the same day in the Europe/Rome formatter.
 */
export const formatReadDate = (isoDate: string, lang: Lang): string =>
  new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' }).format(
    new Date(`${isoDate}T12:00:00Z`),
  );

/**
 * "as of " / "al ", elided before 1, 8 and 11: "all’1 dicembre", "all’8 dicembre", "all’11 dicembre"
 * (typographic apostrophe, as elsewhere on the site). `isoDate` is already the Rome date, so its day
 * is the day the page shows. The trailing space is part of the string, because "all’" takes none.
 */
export const asOf = (isoDate: string, lang: Lang): string => {
  if (lang === 'en') return 'as of ';
  const day = Number(isoDate.slice(8, 10));
  return day === 1 || day === 8 || day === 11 ? 'all’' : 'al ';
};
