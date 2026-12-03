import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { toast } from "sonner";

import {
  analysisResultsKey,
  api,
  isAnalysisInProgress,
  queryClient,
  repositoryQuery,
  statusBadgeVariants,
  studentQuery,
  type Repository,
} from "@/api/client";
import { ActivityChart } from "@/components/activity-chart";
import { Checklist } from "@/components/checklist";
import { CodeStats } from "@/components/code-stats";
import { CommitSizes } from "@/components/commit-sizes";
import { TopFiles } from "@/components/top-files";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/lib/hooks";
import { intlLocales } from "@/lib/i18n";

const statusPollIntervalMs = 2000;

const dateTimeFormatOptions: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Kyiv",
};

type DateTimeFormatter = (value: string | null | undefined) => string;

function hostingDescription(
  repository: Repository,
  t: TFunction,
  formatDateTime: DateTimeFormatter,
) {
  const hosting = repository.hosting;
  if (!hosting?.available) return t("student.hostingUnavailable");

  const lastPush = hosting.pushedAt
    ? t("student.hostingLastPush", { date: formatDateTime(hosting.pushedAt) })
    : "";
  const branch = hosting.defaultBranch ?? "-";
  return `${t("student.hostingGitHub", { branch })}${lastPush}`;
}

async function refreshAfterAnalysis(studentId: string, repositoryId: number) {
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: analysisResultsKey(repositoryId),
    }),
    queryClient.invalidateQueries({ queryKey: ["students"] }),
    queryClient.invalidateQueries({ queryKey: ["student", studentId] }),
  ]);
}

function RepositoryDetails({ repository }: { repository: Repository }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const dateTimeFormat = new Intl.DateTimeFormat(
    intlLocales[language],
    dateTimeFormatOptions,
  );
  const formatDateTime: DateTimeFormatter = (value) =>
    value ? dateTimeFormat.format(new Date(value)) : "-";

  const details = [
    { label: t("student.cloneUrl"), value: repository.cloneUrl },
    {
      label: t("student.defaultBranch"),
      value: repository.defaultBranch ?? "-",
    },
    {
      label: t("student.hosting"),
      value: hostingDescription(repository, t, formatDateTime),
    },
    {
      label: t("common.lastCommit"),
      value: formatDateTime(repository.lastCommitAt),
    },
    {
      label: t("student.lastAnalysis"),
      value: formatDateTime(repository.analysisFinishedAt),
    },
  ];

  return (
    <dl className="grid gap-2 sm:grid-cols-[max-content_1fr] sm:gap-x-6">
      {details.map((detail) => (
        <div key={detail.label} className="contents">
          <dt className="text-muted-foreground">{detail.label}</dt>
          <dd className="break-all">{detail.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function AnalysisResults({ repository }: { repository: Repository }) {
  const { t } = useTranslation();
  const isInProgress = isAnalysisInProgress(repository.status);
  const hasNoResults =
    repository.status !== "done" && repository.lastCommitAt === null;

  if (hasNoResults) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("student.noResultsTitle")}</CardTitle>
          <CardDescription>
            {isInProgress
              ? t("student.noResultsInProgress")
              : t("student.noResultsIdle")}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Tabs defaultValue="activity">
      <TabsList>
        <TabsTrigger value="activity">{t("student.tabs.activity")}</TabsTrigger>
        <TabsTrigger value="commit-sizes">
          {t("student.tabs.commitSizes")}
        </TabsTrigger>
        <TabsTrigger value="checklist">
          {t("student.tabs.checklist")}
        </TabsTrigger>
        <TabsTrigger value="code-stats">
          {t("student.tabs.codeStats")}
        </TabsTrigger>
        <TabsTrigger value="files">{t("student.tabs.files")}</TabsTrigger>
      </TabsList>
      <TabsContent value="activity">
        <ActivityChart repositoryId={repository.id} />
      </TabsContent>
      <TabsContent value="commit-sizes">
        <CommitSizes repositoryId={repository.id} />
      </TabsContent>
      <TabsContent value="checklist">
        <Checklist repositoryId={repository.id} />
      </TabsContent>
      <TabsContent value="code-stats">
        <CodeStats repositoryId={repository.id} />
      </TabsContent>
      <TabsContent value="files">
        <TopFiles repositoryId={repository.id} />
      </TabsContent>
    </Tabs>
  );
}

export function StudentPage() {
  const { t } = useTranslation();
  const { studentId = "" } = useParams();
  const { data: student } = useSuspenseQuery(studentQuery(studentId));
  const repositoryId = student.repository.id;

  const { data: repository } = useQuery({
    ...repositoryQuery(repositoryId),
    initialData: student.repository,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && isAnalysisInProgress(status)
        ? statusPollIntervalMs
        : false;
    },
  });

  const previousStatus = useRef(repository.status);
  useEffect(() => {
    const hasAnalysisFinished =
      isAnalysisInProgress(previousStatus.current) &&
      !isAnalysisInProgress(repository.status);
    previousStatus.current = repository.status;
    if (hasAnalysisFinished) void refreshAfterAnalysis(studentId, repositoryId);
  }, [repository.status, studentId, repositoryId]);

  const analyze = useMutation({
    mutationFn: () => api.analyzeRepository(repositoryId),
    onSuccess: (queuedRepository) =>
      queryClient.setQueryData(
        repositoryQuery(repositoryId).queryKey,
        queuedRepository,
      ),
    onError: (error) => toast.error(error.message),
  });

  const isAnalyzeDisabled =
    analyze.isPending || isAnalysisInProgress(repository.status);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{student.fullName}</CardTitle>
          <CardDescription>
            {t("student.description", {
              stream: t(`enums.streams.${student.stream}`),
              supervisor: student.supervisorName,
            })}
          </CardDescription>
          <CardAction className="flex gap-2">
            <Link to="/" className={buttonVariants({ variant: "outline" })}>
              <ArrowLeft />
              {t("layout.students")}
            </Link>
            <Button
              disabled={isAnalyzeDisabled}
              onClick={() => analyze.mutate()}
            >
              <RefreshCw />
              {t("student.analyze")}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div>
            <Badge variant={statusBadgeVariants[repository.status]}>
              {t(`enums.statuses.${repository.status}`)}
            </Badge>
          </div>
          {repository.status === "failed" && (
            <Alert variant="destructive">
              <AlertTitle>{t("student.analysisFailed")}</AlertTitle>
              <AlertDescription>
                {repository.statusReason ?? t("student.unknownReason")}
              </AlertDescription>
            </Alert>
          )}
          <RepositoryDetails repository={repository} />
        </CardContent>
      </Card>
      <AnalysisResults repository={repository} />
    </div>
  );
}
