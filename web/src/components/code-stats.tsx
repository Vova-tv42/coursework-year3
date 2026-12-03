import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { codeStatsQuery, type LineCounts } from "@/api/client";
import { JunkPatternsDialog } from "@/components/settings-dialogs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLanguage } from "@/lib/hooks";
import { intlLocales } from "@/lib/i18n";

const lineCategories: Exclude<keyof LineCounts, "total">[] = [
  "code",
  "comments",
  "docs",
  "tests",
  "config",
];

const sizeUnits = ["byte", "kilobyte", "megabyte", "gigabyte"];

function formatBytes(bytes: number, locale: string) {
  let unitIndex = 0;
  let size = bytes;
  while (size >= 1024 && unitIndex < sizeUnits.length - 1) {
    size /= 1024;
    unitIndex++;
  }

  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: sizeUnits[unitIndex],
    unitDisplay: "short",
    maximumFractionDigits: 1,
  }).format(size);
}

export function CodeStats({ repositoryId }: { repositoryId: number }) {
  const { t } = useTranslation();
  const locale = intlLocales[useLanguage()];
  const numberFormat = new Intl.NumberFormat(locale);
  const codeStats = useQuery(codeStatsQuery(repositoryId));

  if (codeStats.isPending)
    return <p className="text-muted-foreground">{t("common.loading")}</p>;
  if (codeStats.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{codeStats.error.message}</AlertDescription>
      </Alert>
    );
  }

  const { lines, junk } = codeStats.data;
  const hiddenSamplePaths = junk.files - junk.samplePaths.length;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t("codeStats.linesTitle")}</CardTitle>
          <CardDescription>{t("codeStats.linesDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("codeStats.category")}</TableHead>
                <TableHead>{t("codeStats.lines")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lineCategories.map((category) => (
                <TableRow key={category}>
                  <TableCell>{t(`codeStats.categories.${category}`)}</TableCell>
                  <TableCell>{numberFormat.format(lines[category])}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>{t("codeStats.total")}</TableCell>
                <TableCell>{numberFormat.format(lines.total)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("codeStats.junkTitle")}</CardTitle>
          <CardDescription>
            {t("codeStats.junkSummary", {
              files: t("codeStats.fileCount", {
                count: junk.files,
                formattedCount: numberFormat.format(junk.files),
              }),
              size: formatBytes(junk.bytes, locale),
              lines: t("codeStats.lineCount", {
                count: junk.lines,
                formattedCount: numberFormat.format(junk.lines),
              }),
            })}
          </CardDescription>
          <CardAction>
            <JunkPatternsDialog />
          </CardAction>
        </CardHeader>
        <CardContent>
          {junk.files === 0 ? (
            <p className="text-muted-foreground">{t("codeStats.noJunk")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("common.path")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {junk.samplePaths.map((path) => (
                  <TableRow key={path}>
                    <TableCell className="break-all whitespace-normal">
                      {path}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              {hiddenSamplePaths > 0 && (
                <TableFooter>
                  <TableRow>
                    <TableCell className="text-muted-foreground">
                      {t("codeStats.moreFiles", {
                        count: hiddenSamplePaths,
                        formattedCount: numberFormat.format(hiddenSamplePaths),
                      })}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
