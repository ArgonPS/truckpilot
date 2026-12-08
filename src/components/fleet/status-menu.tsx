"use client";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { setDriverStatusAction, setVehicleStatusAction } from "@/server/actions/fleet";

type DriverStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
type VehicleStatus = "ACTIVE" | "OUT_OF_SERVICE" | "SOLD" | "ARCHIVED";

const DRIVER_ACTIONS: Record<DriverStatus, { label: string; description: string }> = {
  ACTIVE: { label: "Reactivate", description: "Reminders and tasks for this driver resume." },
  INACTIVE: { label: "Mark inactive", description: "Open tasks for this driver close and reminders stop. Records stay in your account." },
  ARCHIVED: { label: "Archive", description: "The driver is hidden from lists. Their documents and history stay available for your records." },
};
const VEHICLE_ACTIONS: Record<VehicleStatus, { label: string; description: string }> = {
  ACTIVE: { label: "Return to service", description: "Reminders and tasks for this unit resume." },
  OUT_OF_SERVICE: { label: "Mark out of service", description: "The unit stays in your fleet and keeps its reminders." },
  SOLD: { label: "Mark sold", description: "Open tasks for this unit close and reminders stop. Records stay in your account." },
  ARCHIVED: { label: "Archive", description: "The unit is hidden from lists. Documents and maintenance history stay available." },
};

export function FleetStatusButtons({ kind, id, current }: { kind: "driver" | "vehicle"; id: string; current: string }) {
  const [pending, start] = useTransition();
  const entries = (kind === "driver" ? Object.entries(DRIVER_ACTIONS) : Object.entries(VEHICLE_ACTIONS)).filter(([s]) => s !== current);
  return (
    <div className="flex flex-wrap gap-2">
      {entries.map(([status, a]) => (
        <ConfirmDialog
          key={status}
          trigger={<Button variant="outline" size="sm" disabled={pending}>{a.label}</Button>}
          title={`${a.label}?`}
          description={a.description}
          confirmLabel={a.label}
          destructive={status === "ARCHIVED"}
          pending={pending}
          onConfirm={() => start(async () => {
            const r = kind === "driver" ? await setDriverStatusAction(id, status as DriverStatus) : await setVehicleStatusAction(id, status as VehicleStatus);
            if (r.ok) toast.success(r.message ?? "Saved.");
            else toast.error(r.message ?? "Couldn't update.");
          })}
        />
      ))}
    </div>
  );
}
