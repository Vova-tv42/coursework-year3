import { useQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import {
  commitSizesQuery,
  type CommitSizes as CommitSizeStats,
  type CommitSummary,
} from "@/api/client";
import { Chart, type ChartOption } from "@/components/chart";
import { CommitSizesDialog } from "@/components/settings-dialogs";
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
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLanguage } from "@/lib/hooks";
import { intlLocales } from "@/lib/i18n";
import { firstLine, formatRange } from "@/lib/utils";
import { CommitLink } from "@/pages/commit";

const commitDateFormatOptions: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Kyiv",
};

function bucketChartOption(sizes: CommitSizeStats, t: TFunction): ChartOption {
  return {
    tooltip: { trigger: "axis" },
    grid: { left: 56, right: 24, bottom: 48 },
    xAxis: {
      type: "category",
      name: t("commitSizes.lines"),
      data: sizes.buckets.map((bucket) => bucket.label),
    },
    yAxis: { type: "value", name: t("common.commits"), minInterval: 1 },
    series: [
      {
        name: t("common.commits"),
        type: "bar",
        data: sizes.buckets.map((bucket) => bucket.count),
      },
    ],
  };
}

function LargeCommitsTable({
  repositoryId,
  commits,
}: {
  repositoryId: number;
  commits: CommitSummary[];
}) {
  const { t } = useTranslation();
  const language = useLanguage();
  const commitDateFormat = new Intl.DateTimeFormat(
    intlLocales[language],
    commitDateFormatOptions,
  );

  if (commits.length === 0) {
    return (
      <p className="text-muted-foreground">{t("commitSizes.noLargeCommits")}</p>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("common.date")}</TableHead>
          <TableHead>{t("common.sha")}</TableHead>
          <TableHead>{t("common.message")}</TableHead>
          <TableHead>{t("common.author")}</TableHead>
          <TableHead>{t("common.added")}</TableHead>
          <TableHead>{t("common.deleted")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {commits.map((commit) => (
          <TableRow key={commit.sha}>
            <TableCell>
              {commitDateFormat.format(new Date(commit.authoredAt))}
            </TableCell>
            <TableCell>
              <CommitLink repositoryId={repositoryId} sha={commit.sha} />
            </TableCell>
            <TableCell>{firstLine(commit.message)}</TableCell>
            <TableCell>{commit.authorName}</TableCell>
            <TableCell>{commit.linesAdded}</TableCell>
            <TableCell>{commit.linesDeleted}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function CommitSizes({ repositoryId }: { repositoryId: number }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const lineCountFormat = new Intl.NumberFormat(intlLocales[language], {
    maximumFractionDigits: 1,
  });
  const sizes = useQuery(commitSizesQuery(repositoryId));

  if (sizes.isPending)
    return <p className="text-muted-foreground">{t("common.loading")}</p>;
  if (sizes.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{sizes.error.message}</AlertDescription>
      </Alert>
    );
  }

  if (sizes.data.nonMergeCommits === 0) {
    return (
      <p className="text-muted-foreground">{t("commitSizes.noCommits")}</p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("commitSizes.title")}</CardTitle>
          <CardDescription>
            {t("commitSizes.description", {
              count: sizes.data.nonMergeCommits,
              mean: lineCountFormat.format(sizes.data.mean),
              median: lineCountFormat.format(sizes.data.median),
            })}
          </CardDescription>
          <CardAction>
            <CommitSizesDialog />
          </CardAction>
        </CardHeader>
        <CardContent>
          <Chart option={bucketChartOption(sizes.data, t)} height={280} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("commitSizes.largeCommitsTitle")}</CardTitle>
          <CardDescription>
            {t("commitSizes.largeCommitsDescription", {
              range: formatRange(sizes.data.largeCommitRange),
            })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LargeCommitsTable
            repositoryId={repositoryId}
            commits={sizes.data.largeCommits}
          />
        </CardContent>
      </Card>
    </div>
  );
}
