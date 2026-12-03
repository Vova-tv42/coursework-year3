import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { checklistQuery, type ChecklistItemKey } from "@/api/client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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

// Code and README matches are obvious, but a reviewer should see which document was accepted
const itemsWithShownFiles: ChecklistItemKey[] = [
  "explanatory_note",
  "presentation",
];

export function AdmissionBadge({ admitted }: { admitted: boolean }) {
  const { t } = useTranslation();

  return admitted ? (
    <Badge>{t("checklist.admitted")}</Badge>
  ) : (
    <Badge variant="destructive">{t("checklist.notAdmitted")}</Badge>
  );
}

export function Checklist({ repositoryId }: { repositoryId: number }) {
  const { t } = useTranslation();
  const checklist = useQuery(checklistQuery(repositoryId));

  if (checklist.isPending)
    return <p className="text-muted-foreground">{t("common.loading")}</p>;
  if (checklist.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{checklist.error.message}</AlertDescription>
      </Alert>
    );
  }

  if (!checklist.data.evaluated) {
    return (
      <p className="text-muted-foreground">{t("checklist.notEvaluated")}</p>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("checklist.title")}</CardTitle>
        <CardDescription>{t("checklist.description")}</CardDescription>
        <CardAction>
          <AdmissionBadge admitted={checklist.data.admitted} />
        </CardAction>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("checklist.item")}</TableHead>
              <TableHead>{t("checklist.status")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {checklist.data.items.map((item) => (
              <TableRow key={item.key}>
                <TableCell className="whitespace-normal">
                  <div>{t(`enums.checklistItems.${item.key}`)}</div>
                  {itemsWithShownFiles.includes(item.key) &&
                    item.files.map((file) => (
                      <div
                        key={file}
                        className="break-all text-muted-foreground"
                      >
                        {file}
                      </div>
                    ))}
                </TableCell>
                <TableCell>
                  {item.found ? (
                    <Badge variant="secondary">{t("checklist.found")}</Badge>
                  ) : (
                    <Badge variant="destructive">
                      {t("checklist.missing")}
                    </Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
