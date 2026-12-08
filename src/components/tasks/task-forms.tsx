"use client";
import { useRef, useState, useTransition } from "react";
import { CheckIcon, Trash2Icon } from "lucide-react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField, TextAreaField, TextField } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { assignTaskAction, commentTaskAction, completeTaskAction, createTaskAction, deleteTaskAction, linkEvidenceAction, setTaskStatusAction } from "@/server/actions/tasks";

type Opt = { id: string; label: string };

export function CompleteTaskForm({ taskId, anchor, evidenceRequired }: { taskId: string; anchor: { label: string; hint: string } | null; evidenceRequired: boolean }) {
  const [state, action, pending] = useAction(completeTaskAction.bind(null, taskId));
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-3" data-testid="complete-task-form">
      {anchor && <TextField name="anchorDate" label={anchor.label} type="date" hint={anchor.hint} error={e.anchorDate} />}
      <TextAreaField name="note" label={evidenceRequired ? "Note (required if you don't attach a document)" : "Note (optional)"} rows={2} maxLength={2000} error={e.note} placeholder="e.g. Renewed at the DMV, copy in the cab binder" />
      <div className="flex justify-end"><SubmitButton pending={pending} variant="accent"><CheckIcon /> Mark complete</SubmitButton></div>
    </form>
  );
}

const STATUS_OPTIONS = [["NOT_STARTED", "Not started"], ["IN_PROGRESS", "In progress"], ["AWAITING_DOCUMENTATION", "Waiting on paperwork"], ["NOT_APPLICABLE", "Doesn't apply to us"]] as const;

export function TaskStatusForm({ taskId, current }: { taskId: string; current: string }) {
  const [status, setStatus] = useState(STATUS_OPTIONS.some(([v]) => v === current) ? current : "IN_PROGRESS");
  const [, action, pending] = useAction(setTaskStatusAction.bind(null, taskId));
  return (
    <form action={action} className="grid gap-3">
      <SelectField name="status" label="Status" value={status} onChange={(e) => setStatus(e.target.value)} options={STATUS_OPTIONS} />
      {status === "NOT_APPLICABLE" && <TextField name="reason" label="Why doesn't it apply?" required maxLength={1000} hint="Kept with the task history." />}
      <div className="flex justify-end"><SubmitButton pending={pending} variant="secondary">Update status</SubmitButton></div>
    </form>
  );
}

export function AssignTaskForm({ taskId, members, current }: { taskId: string; members: Opt[]; current: string }) {
  const [, action, pending] = useAction(assignTaskAction.bind(null, taskId));
  return (
    <form action={action} className="flex items-end gap-2">
      <SelectField name="assigneeId" label="Assigned to" defaultValue={current} options={[["", "Unassigned"], ...members.map((m) => [m.id, m.label] as const)]} className="flex-1" />
      <SubmitButton pending={pending} variant="secondary">Save</SubmitButton>
    </form>
  );
}

export function CommentForm({ taskId }: { taskId: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [, action, pending] = useAction(commentTaskAction.bind(null, taskId), { onSuccess: () => ref.current?.reset() });
  return (
    <form ref={ref} action={action} className="grid gap-2">
      <TextAreaField name="body" label="Add a comment" rows={2} maxLength={4000} required />
      <div className="flex justify-end"><SubmitButton pending={pending} variant="secondary" size="sm">Comment</SubmitButton></div>
    </form>
  );
}

export function LinkEvidenceForm({ taskId, documents }: { taskId: string; documents: Opt[] }) {
  const [, action, pending] = useAction(linkEvidenceAction.bind(null, taskId));
  if (!documents.length) return null;
  return (
    <form action={action} className="flex items-end gap-2">
      <SelectField name="documentId" label="Or attach an existing document" options={documents.map((d) => [d.id, d.label] as const)} className="flex-1" />
      <SubmitButton pending={pending} variant="secondary">Attach</SubmitButton>
    </form>
  );
}

export function DeleteTaskButton({ taskId }: { taskId: string }) {
  const [pending, start] = useTransition();
  return (
    <ConfirmDialog
      trigger={<Button variant="outline" size="sm" className="text-destructive"><Trash2Icon /> Delete task</Button>}
      title="Delete this task?"
      description="This removes the task and its history. Future occurrences of a repeating task stop."
      confirmLabel="Delete"
      destructive
      pending={pending}
      onConfirm={() => start(async () => {
        const r = await deleteTaskAction(taskId);
        if (r && !r.ok) toast.error(r.message ?? "Couldn't delete.");
      })}
    />
  );
}

export function NewTaskForm({ drivers, vehicles }: { drivers: Opt[]; vehicles: Opt[] }) {
  const [state, action, pending] = useAction(createTaskAction);
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" data-testid="new-task-form">
      <TextField name="title" label="Task" required maxLength={200} error={e.title} placeholder="e.g. File quarterly fuel tax return" className="sm:col-span-2" />
      <TextField name="dueOn" label="Due date" type="date" error={e.dueOn} />
      <SelectField name="repeat" label="Repeats" error={e.repeat} options={[["none", "Does not repeat"], ["monthly", "Monthly"], ["quarterly", "Quarterly"], ["yearly", "Yearly"], ["every_2_years", "Every 2 years"]]} />
      {drivers.length > 0 && <SelectField name="driverId" label="Driver (optional)" error={e.driverId} options={[["", "None"], ...drivers.map((d) => [d.id, d.label] as const)]} />}
      {vehicles.length > 0 && <SelectField name="vehicleId" label="Vehicle (optional)" error={e.vehicleId} options={[["", "None"], ...vehicles.map((v) => [v.id, v.label] as const)]} />}
      <TextAreaField name="instructions" label="Notes" rows={3} maxLength={2000} error={e.instructions} className="sm:col-span-2" />
      <div className="flex justify-end sm:col-span-2"><SubmitButton pending={pending}>Add task</SubmitButton></div>
    </form>
  );
}
