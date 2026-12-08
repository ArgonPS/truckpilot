"use client";
import { useState } from "react";
import { useAction } from "@/components/app/use-action";
import { SubmitButton } from "@/components/app/submit-button";
import { SelectField } from "@/components/app/fields";
import { updateMemberAccessAction } from "@/server/actions/team";

type Props = {
  memberId: string;
  role: string;
  canSetOwner: boolean;
  extras: string[];
  grantable: { key: string; label: string }[];
  drivers: { id: string; label: string }[];
  vehicles: { id: string; label: string }[];
  scopedDrivers: string[];
  scopedVehicles: string[];
};

export function AccessForm(p: Props) {
  const [state, action, pending] = useAction(updateMemberAccessAction.bind(null, p.memberId));
  const [role, setRole] = useState(p.role);
  const [limitD, setLimitD] = useState(p.scopedDrivers.length > 0);
  const [limitV, setLimitV] = useState(p.scopedVehicles.length > 0);
  const roles: [string, string][] = [["org.fleet_manager", "Fleet manager"], ["org.driver", "Driver"], ...(p.canSetOwner ? [["org.owner", "Owner"] as [string, string]] : [])];
  return (
    <form action={action} className="grid gap-6" data-testid="access-form">
      <SelectField name="roleKey" label="Role" value={role} onChange={(e) => setRole(e.target.value)} options={roles} className="max-w-xs" error={state.errors?.roleKey} />
      {role === "org.fleet_manager" && (
        <>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Extra permissions</legend>
            {p.grantable.map((g) => (
              <label key={g.key} className="flex items-center gap-2 text-sm"><input type="checkbox" name="extraPermissions" value={g.key} defaultChecked={p.extras.includes(g.key)} /> {g.label}</label>
            ))}
          </fieldset>
          {([["Drivers", "limitDrivers", "driverIds", p.drivers, p.scopedDrivers, limitD, setLimitD], ["Vehicles", "limitVehicles", "vehicleIds", p.vehicles, p.scopedVehicles, limitV, setLimitV]] as const).map(([label, toggle, field, list, selected, on, set]) => (
            <fieldset key={field} className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">{label} they can see</legend>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={toggle} checked={on} onChange={(e) => set(e.target.checked)} data-testid={toggle} /> Limit to selected {label.toLowerCase()} (otherwise all)</label>
              {on && (
                <div className="grid max-h-60 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
                  {list.length === 0 ? <p className="text-xs text-muted-foreground">None yet.</p> : list.map((x) => (
                    <label key={x.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name={field} value={x.id} defaultChecked={selected.includes(x.id)} /> {x.label}</label>
                  ))}
                </div>
              )}
            </fieldset>
          ))}
        </>
      )}
      <SubmitButton pending={pending} className="w-fit">Save access</SubmitButton>
    </form>
  );
}
