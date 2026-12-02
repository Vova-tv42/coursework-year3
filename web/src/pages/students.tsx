import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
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
import { Link } from "react-router";
import { toast } from "sonner";

import {
  api,
  queryClient,
  statusBadgeVariants,
  statusLabels,
  streamLabels,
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
import { useCurrentUser } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const streamItems = Object.entries(streamLabels).map(([value, label]) => ({
  value: value as Stream,
  label,
}));
const streamFilterItems = [
  { value: null, label: "All streams" },
  ...streamItems,
];
const rapidSeriesFilterItems = [
  { value: null, label: "Any commit pattern" },
  { value: true, label: "With rapid series" },
  { value: false, label: "Without rapid series" },
];
const practiceFilterItems = [
  { value: null, label: "Any practice activity" },
  { value: true, label: "No practice activity" },
  { value: false, label: "With practice activity" },
];
const admittedFilterItems = [
  { value: null, label: "Any checklist status" },
  { value: true, label: "Admitted" },
  { value: false, label: "Not admitted" },
];

const lastCommitFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "Europe/Kyiv",
});

const fullNameCollator = new Intl.Collator("uk");

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns,
});
const columnHelper = createColumnHelper<typeof features, StudentOverview>();

function createColumns(
  onEdit: (student: StudentOverview) => void,
  onDelete: (student: StudentOverview) => void,
) {
  return columnHelper.columns([
    columnHelper.accessor("fullName", {
      header: "Full name",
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
      header: "Stream",
      cell: (info) => streamLabels[info.getValue()],
    }),
    columnHelper.accessor("supervisorName", { header: "Supervisor" }),
    columnHelper.accessor(
      (student) => student.repository.lastCommitAt ?? undefined,
      {
        id: "lastCommitAt",
        header: "Last commit",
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
      header: "Analysis",
      cell: (info) => (
        <Badge variant={statusBadgeVariants[info.getValue()]}>
          {statusLabels[info.getValue()]}
        </Badge>
      ),
    }),
    columnHelper.accessor((student) => student.flags.admitted ?? undefined, {
      id: "admitted",
      header: "Checklist",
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
      header: "Practice",
      cell: (info) =>
        info.getValue() && <Badge variant="destructive">No activity</Badge>,
    }),
    columnHelper.accessor((student) => student.flags.rapidSeries, {
      id: "rapidSeries",
      header: "Signals",
      cell: (info) =>
        info.getValue() && <Badge variant="secondary">Rapid series</Badge>,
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
              <span className="sr-only">Student actions</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onEdit(row.original)}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDelete(row.original)}
              >
                <Trash2 />
                Delete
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
  const user = useCurrentUser();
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
      toast.success(isEditing ? "Student updated" : "Student added");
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
            {isEditing ? "Edit student" : "Add student"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Changing the clone URL removes the collected analysis of the old repository."
              : "The repository is analyzed after you start the analysis on the student page."}
          </DialogDescription>
        </DialogHeader>
        <form id="student-form" onSubmit={handleSubmit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="fullName">Full name</FieldLabel>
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
              <FieldLabel htmlFor="stream">Stream</FieldLabel>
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
                <FieldLabel htmlFor="supervisor">Supervisor</FieldLabel>
                <Select
                  items={supervisorItems}
                  value={supervisorId}
                  onValueChange={setSupervisorId}
                  required
                >
                  <SelectTrigger id="supervisor" className="w-full">
                    <SelectValue placeholder="Select a supervisor" />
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
              <FieldLabel htmlFor="cloneUrl">Clone URL</FieldLabel>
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
            Cancel
          </Button>
          <Button type="submit" form="student-form" disabled={save.isPending}>
            {isEditing ? "Save" : "Add"}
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
  const remove = useMutation({
    mutationFn: () => api.deleteStudent(student.id),
    onSuccess: async () => {
      await refreshStudents(student.id);
      toast.success("Student deleted");
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {student.fullName}?</AlertDialogTitle>
          <AlertDialogDescription>
            The student, the repository and all collected analysis are removed.
            This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Delete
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
      createColumns((student) => {
        setFormStudent(student);
        setIsFormOpen(true);
      }, setDeletingStudent),
    [],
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
    ? "No students match the filters."
    : "No students yet. Add the first one to start tracking a thesis repository.";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Students</CardTitle>
        <CardAction className="flex gap-2">
          <Select
            items={admittedFilterItems}
            value={admittedFilter}
            onValueChange={(value) => setAdmittedFilter(value)}
          >
            <SelectTrigger aria-label="Checklist filter">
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
            <SelectTrigger aria-label="Practice activity filter">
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
            <SelectTrigger aria-label="Rapid series filter">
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
            <SelectTrigger aria-label="Stream filter">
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
            Add student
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
                  Loading...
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
