import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import type { TFunction } from "i18next";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useMemo, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { toast } from "sonner";

import {
  api,
  queryClient,
  statusBadgeVariants,
  streams,
  studentsQuery,
  supervisorsQuery,
  type NewStudentInput,
  type Stream,
  type StudentOverview,
} from "@/api/client";
import { AdmissionBadge } from "@/components/checklist";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCurrentUser, useLanguage } from "@/lib/hooks";
import { intlLocales, type Language } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function streamItemsOf(t: TFunction) {
  return streams.map((value) => ({
    value,
    label: t(`enums.streams.${value}`),
  }));
}

const lastCommitFormatOptions: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeZone: "Europe/Kyiv",
};

const fullNameCollator = new Intl.Collator("uk");

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns,
});
const columnHelper = createColumnHelper<typeof features, StudentOverview>();

function createColumns(
  t: TFunction,
  language: Language,
  onEdit: (student: StudentOverview) => void,
  onDelete: (student: StudentOverview) => void,
) {
  const lastCommitFormat = new Intl.DateTimeFormat(
    intlLocales[language],
    lastCommitFormatOptions,
  );

  return columnHelper.columns([
    columnHelper.accessor("fullName", {
      header: t("common.fullName"),
      sortFn: (rowA, rowB) =>
        fullNameCollator.compare(
          rowA.original.fullName,
          rowB.original.fullName,
        ),
      cell: (info) => (
        <Link
          to={`/students/${info.row.original.id}`}
          className={cn(buttonVariants({ variant: "link" }), "px-0")}
        >
          {info.getValue()}
        </Link>
      ),
    }),
    columnHelper.accessor("stream", {
      header: t("common.stream"),
      cell: (info) => t(`enums.streams.${info.getValue()}`),
    }),
    columnHelper.accessor("supervisorName", {
      header: t("common.supervisor"),
    }),
    columnHelper.accessor(
      (student) => student.repository.lastCommitAt ?? undefined,
      {
        id: "lastCommitAt",
        header: t("common.lastCommit"),
        sortUndefined: "last",
        cell: (info) => {
          const lastCommitAt = info.getValue();
          return lastCommitAt
            ? lastCommitFormat.format(new Date(lastCommitAt))
            : "-";
        },
      },
    ),
    columnHelper.accessor((student) => student.repository.status, {
      id: "status",
      header: t("students.analysis"),
      cell: (info) => (
        <Badge variant={statusBadgeVariants[info.getValue()]}>
          {t(`enums.statuses.${info.getValue()}`)}
        </Badge>
      ),
    }),
    columnHelper.accessor((student) => student.flags.admitted ?? undefined, {
      id: "admitted",
      header: t("students.checklist"),
      sortUndefined: "last",
      cell: (info) => {
        const admitted = info.getValue();
        return admitted === undefined ? (
          "-"
        ) : (
          <AdmissionBadge admitted={admitted} />
        );
      },
    }),
    columnHelper.accessor((student) => student.flags.noPracticeActivity, {
      id: "noPracticeActivity",
      header: t("students.practice"),
      cell: (info) =>
        info.getValue() && (
          <Badge variant="destructive">{t("students.noActivity")}</Badge>
        ),
    }),
    columnHelper.accessor((student) => student.flags.rapidSeries, {
      id: "rapidSeries",
      header: t("common.signals"),
      cell: (info) =>
        info.getValue() && (
          <Badge variant="secondary">{t("students.rapidSeries")}</Badge>
        ),
    }),
    columnHelper.display({
      id: "actions",
      cell: ({ row }) =>
        row.original.canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" />}
            >
              <MoreHorizontal />
              <span className="sr-only">{t("students.actions")}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onEdit(row.original)}>
                <Pencil />
                {t("common.edit")}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDelete(row.original)}
              >
                <Trash2 />
                {t("common.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
    }),
  ]);
}

async function refreshStudents(studentId?: number) {
  await queryClient.invalidateQueries({ queryKey: ["students"] });
  if (studentId !== undefined) {
    queryClient.removeQueries({ queryKey: ["student", String(studentId)] });
  }
}

function StudentFormDialog({
  student,
  onClose,
}: {
  student: StudentOverview | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const streamItems = streamItemsOf(t);
  const isEditing = student !== null;
  const isChoosingSupervisor = !isEditing && user.role !== "supervisor";
  const isStreamFixed = user.role === "coordinator";
  const [stream, setStream] = useState<Stream>(
    student?.stream ?? user.stream ?? "bachelor",
  );
  const [supervisorId, setSupervisorId] = useState<number | null>(null);

  const supervisors = useQuery({
    ...supervisorsQuery,
    enabled: isChoosingSupervisor,
  });
  const supervisorItems = (supervisors.data ?? []).map((supervisor) => ({
    value: supervisor.id,
    label: supervisor.displayName,
  }));

  const save = useMutation({
    mutationFn: (input: NewStudentInput) =>
      student ? api.updateStudent(student.id, input) : api.createStudent(input),
    onSuccess: async (saved) => {
      await refreshStudents(saved.id);
      toast.success(
        isEditing ? t("students.studentUpdated") : t("students.studentAdded"),
      );
      onClose();
    },
  });

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save.mutate({
      fullName: String(form.get("fullName")).trim(),
      stream,
      cloneUrl: String(form.get("cloneUrl")).trim(),
      supervisorId: supervisorId ?? undefined,
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isEditing ? t("students.editStudent") : t("students.addStudent")}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? t("students.editDescription")
              : t("students.addDescription")}
          </DialogDescription>
        </DialogHeader>
        <form id="student-form" onSubmit={handleSubmit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="fullName">{t("common.fullName")}</FieldLabel>
              <Input
                id="fullName"
                name="fullName"
                defaultValue={student?.fullName}
                required
                maxLength={200}
                autoFocus
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="stream">{t("common.stream")}</FieldLabel>
              <Select
                items={streamItems}
                value={stream}
                onValueChange={(value) => value && setStream(value)}
                disabled={isStreamFixed}
              >
                <SelectTrigger id="stream" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {streamItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            {isChoosingSupervisor && (
              <Field>
                <FieldLabel htmlFor="supervisor">
                  {t("common.supervisor")}
                </FieldLabel>
                <Select
                  items={supervisorItems}
                  value={supervisorId}
                  onValueChange={setSupervisorId}
                  required
                >
                  <SelectTrigger id="supervisor" className="w-full">
                    <SelectValue placeholder={t("students.selectSupervisor")} />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {supervisorItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="cloneUrl">
                {t("students.cloneUrl")}
              </FieldLabel>
              <Input
                id="cloneUrl"
                name="cloneUrl"
                defaultValue={student?.repository.cloneUrl}
                placeholder="https://github.com/user/thesis.git"
                required
              />
            </Field>
            <FieldError>{save.error?.message}</FieldError>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="student-form" disabled={save.isPending}>
            {isEditing ? t("common.save") : t("common.add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteStudentDialog({
  student,
  onClose,
}: {
  student: StudentOverview;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const remove = useMutation({
    mutationFn: () => api.deleteStudent(student.id),
    onSuccess: async () => {
      await refreshStudents(student.id);
      toast.success(t("students.studentDeleted"));
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("students.deleteTitle", { name: student.fullName })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("students.deleteDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {t("common.delete")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function SortIcon({ direction }: { direction: false | "asc" | "desc" }) {
  if (direction === "asc") return <ArrowUp />;
  if (direction === "desc") return <ArrowDown />;
  return <ArrowUpDown />;
}

export function StudentsPage() {
  const { t } = useTranslation();
  const language = useLanguage();
  const [streamFilter, setStreamFilter] = useState<Stream | null>(null);
  const [rapidSeriesFilter, setRapidSeriesFilter] = useState<boolean | null>(
    null,
  );
  const [admittedFilter, setAdmittedFilter] = useState<boolean | null>(null);
  const [practiceFilter, setPracticeFilter] = useState<boolean | null>(null);
  const [formStudent, setFormStudent] = useState<StudentOverview | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [deletingStudent, setDeletingStudent] =
    useState<StudentOverview | null>(null);

  const students = useQuery({
    ...studentsQuery({
      stream: streamFilter,
      rapidSeries: rapidSeriesFilter,
      admitted: admittedFilter,
      noPracticeActivity: practiceFilter,
    }),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo(
    () =>
      createColumns(
        t,
        language,
        (student) => {
          setFormStudent(student);
          setIsFormOpen(true);
        },
        setDeletingStudent,
      ),
    [t, language],
  );
  const table = useTable({ features, columns, data: students.data ?? [] });

  function openAddDialog() {
    setFormStudent(null);
    setIsFormOpen(true);
  }

  const isFiltered =
    streamFilter !== null ||
    rapidSeriesFilter !== null ||
    admittedFilter !== null ||
    practiceFilter !== null;
  const emptyMessage = isFiltered
    ? t("students.noMatches")
    : t("students.empty");

  const streamFilterItems = [
    { value: null, label: t("students.allStreams") },
    ...streamItemsOf(t),
  ];
  const rapidSeriesFilterItems = [
    { value: null, label: t("students.anyCommitPattern") },
    { value: true, label: t("students.withRapidSeries") },
    { value: false, label: t("students.withoutRapidSeries") },
  ];
  const practiceFilterItems = [
    { value: null, label: t("students.anyPracticeActivity") },
    { value: true, label: t("students.noPracticeActivity") },
    { value: false, label: t("students.withPracticeActivity") },
  ];
  const admittedFilterItems = [
    { value: null, label: t("students.anyChecklistStatus") },
    { value: true, label: t("checklist.admitted") },
    { value: false, label: t("checklist.notAdmitted") },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("students.title")}</CardTitle>
        <CardAction className="flex gap-2">
          <Select
            items={admittedFilterItems}
            value={admittedFilter}
            onValueChange={(value) => setAdmittedFilter(value)}
          >
            <SelectTrigger aria-label={t("students.checklistFilter")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {admittedFilterItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select
            items={practiceFilterItems}
            value={practiceFilter}
            onValueChange={(value) => setPracticeFilter(value)}
          >
            <SelectTrigger aria-label={t("students.practiceFilter")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {practiceFilterItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select
            items={rapidSeriesFilterItems}
            value={rapidSeriesFilter}
            onValueChange={(value) => setRapidSeriesFilter(value)}
          >
            <SelectTrigger aria-label={t("students.rapidSeriesFilter")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {rapidSeriesFilterItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select
            items={streamFilterItems}
            value={streamFilter}
            onValueChange={(value) => setStreamFilter(value)}
          >
            <SelectTrigger aria-label={t("students.streamFilter")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {streamFilterItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button onClick={openAddDialog}>
            <Plus />
            {t("students.addStudent")}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {students.isError && (
          <Alert variant="destructive">
            <AlertDescription>{students.error.message}</AlertDescription>
          </Alert>
        )}
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.column.getCanSort() ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        <table.FlexRender header={header} />
                        <SortIcon direction={header.column.getIsSorted()} />
                      </Button>
                    ) : (
                      <table.FlexRender header={header} />
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id}>
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {students.isSuccess && students.data.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-24 text-center text-muted-foreground"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
            {students.isPending && (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-24 text-center text-muted-foreground"
                >
                  {t("common.loading")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>

      {isFormOpen && (
        <StudentFormDialog
          student={formStudent}
          onClose={() => setIsFormOpen(false)}
        />
      )}
      {deletingStudent && (
        <DeleteStudentDialog
          student={deletingStudent}
          onClose={() => setDeletingStudent(null)}
        />
      )}
    </Card>
  );
}
