import { format, formatDuration, intervalToDuration, parseISO } from "date-fns";
import i18n from "i18next";

import type { CommitSizeRange, RapidSeriesSettings } from "@/api/client";
import { dateFnsLocales, type Language } from "@/lib/i18n";

export { cn } from "cn";

export function firstLine(message: string) {
  return message.split("\n", 1)[0];
}

const shownDateFormat = "d MMM yyyy";

export function toApiDate(date: Date) {
  return format(date, "yyyy-MM-dd");
}

export function formatPeriodDates(
  startDate: string | null,
  endDate: string | null,
  language: Language,
) {
  if (startDate === null || endDate === null) {
    return i18n.t("calendar.datesNotSet", { lng: language });
  }

  const formatOptions = { locale: dateFnsLocales[language] };
  const shownStart = format(
    parseISO(startDate),
    shownDateFormat,
    formatOptions,
  );
  if (startDate === endDate) return shownStart;

  const shownEnd = format(parseISO(endDate), shownDateFormat, formatOptions);
  return `${shownStart} - ${shownEnd}`;
}

export function formatRange(range: CommitSizeRange) {
  return range.to === null ? `${range.from}+` : `${range.from}-${range.to}`;
}

function formatSeconds(seconds: number, language: Language) {
  return formatDuration(intervalToDuration({ start: 0, end: seconds * 1000 }), {
    locale: dateFnsLocales[language],
  });
}

export function describeRapidSeriesRules(
  settings: RapidSeriesSettings,
  language: Language,
) {
  const rules: string[] = [];
  if (settings.consecutive.enabled) {
    rules.push(
      i18n.t("settings.consecutiveRule", {
        lng: language,
        count: settings.consecutive.minCommits,
        gap: formatSeconds(settings.consecutive.maxGapSeconds, language),
      }),
    );
  }
  if (settings.window.enabled) {
    rules.push(
      i18n.t("settings.windowRule", {
        lng: language,
        count: settings.window.minCommits,
        window: formatSeconds(settings.window.windowSeconds, language),
      }),
    );
  }

  const sentence = rules.join(
    i18n.t("settings.ruleSeparator", { lng: language }),
  );
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}
