"use client";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangleIcon, ArrowLeftIcon, ArrowRightIcon, CheckIcon, Loader2Icon, RotateCcwIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChoiceGroup, HelpText } from "./choice-group";
import { CarrierCard } from "./carrier-card";
import {
  confirmCarrierAction, lookupUsdotAction, saveStepAction, setRecoveryEmailAction, submitAssessmentAction, type LookupState,
} from "@/server/actions/onboarding";
import { CARGO_OPTIONS, HELP, isFieldVisible, validateStep, visibleSteps, type PartialAnswers, type StepKey } from "@/lib/questionnaire";
import { formatCents } from "@/lib/format";
import { pushEvent } from "@/lib/datalayer";

type Found = Extract<LookupState, { status: "found" }>;

export interface WizardProps {
  initialAnswers: PartialAnswers;
  initialStep: StepKey;
  initialCarrier: Found | null;
  initialCarrierConfirmed: boolean;
  prefillUsdot: string | null;
  manual: boolean;
  services: { slug: string; name: string; availability: string; priceCents: number }[];
  settings: { showServicesStep: boolean; offerRecoveryEmail: boolean };
  hasRecoveryEmail: boolean;
}

const TRI = [["yes", "Yes"], ["no", "No"], ["unsure", "Not sure"]] as const;
const RECORDS = [["yes", "Yes, organized"], ["partial", "Some of them"], ["no", "Not yet"], ["unsure", "Not sure"]] as const;

export function AssessmentWizard(props: WizardProps) {
  const steps = visibleSteps(props.settings);
  const [stepIndex, setStepIndex] = useState(() => Math.max(0, steps.findIndex((s) => s.key === props.initialStep)));
  const [answers, setAnswers] = useState<PartialAnswers>(() => ({
    cargo: [], servicesNeeded: [],
    ...props.initialAnswers,
    ...(props.prefillUsdot && !props.initialAnswers.usdotNumber ? { usdotNumber: props.prefillUsdot, hasUsdot: "yes" as const } : {}),
    ...(props.manual && !props.initialAnswers.hasUsdot ? { hasUsdot: "no" as const } : {}),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [lookup, setLookup] = useState<LookupState | null>(props.initialCarrier);
  const [confirmed, setConfirmed] = useState(props.initialCarrierConfirmed);
  const [pending, start] = useTransition();
  const [lookingUp, startLookup] = useTransition();
  const [wantsReminder, setWantsReminder] = useState(props.hasRecoveryEmail);
  const [reminderEmail, setReminderEmail] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const autoLookedUp = useRef(false);
  const ids = { usdot: useId(), name: useId(), units: useId(), drivers: useId(), email: useId() };

  const step = steps[stepIndex];
  const isLast = stepIndex === steps.length - 1;
  const set = <K extends keyof PartialAnswers>(k: K, v: PartialAnswers[K]) => {
    setAnswers((a) => ({ ...a, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };

  useEffect(() => {
    headingRef.current?.focus();
  }, [stepIndex]);

  function runLookup(value = answers.usdotNumber ?? "") {
    const v = value.replace(/\D/g, "");
    if (!v) return setErrors((e) => ({ ...e, usdotNumber: "Enter your USDOT number (digits only)" }));
    setConfirmed(false);
    startLookup(async () => {
      try {
        const r = await lookupUsdotAction(v);
        setLookup(r);
      } catch {
        setLookup({ status: "error", message: "We couldn't reach the lookup service. Please try again." });
      }
    });
  }

  // Coming from the homepage lookup (?usdot=…): look it up once automatically.
  useEffect(() => {
    if (props.prefillUsdot && !props.initialCarrier && !autoLookedUp.current) {
      autoLookedUp.current = true;
      runLookup(props.prefillUsdot);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  function confirmCarrier(yes: boolean) {
    start(async () => {
      await confirmCarrierAction(yes);
      setConfirmed(yes);
      if (yes && lookup?.status === "found" && lookup.record.legalName && !answers.companyName) set("companyName", lookup.record.legalName);
      if (!yes) {
        setLookup(null);
        set("usdotNumber", "");
      }
    });
  }

  function next() {
    const errs = validateStep(step.key, answers);
    if (step.key === "company" && answers.hasUsdot === "yes" && lookup?.status === "found" && !confirmed) {
      errs.carrier = "Please confirm whether this is your company, or choose \"Not my company\".";
    }
    if (isLast && wantsReminder && props.settings.offerRecoveryEmail && !/^\S+@\S+\.\S+$/.test(reminderEmail) && !props.hasRecoveryEmail) {
      errs.reminderEmail = "Enter a valid email address, or untick the box";
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    start(async () => {
      const res = await saveStepAction(step.key, answers);
      if (!res.ok) return setErrors(res.errors ?? {});
      if (stepIndex === 0) pushEvent("assessment_start", { has_usdot: answers.hasUsdot === "yes" });
      if (!isLast) {
        setStepIndex((i) => i + 1);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (props.settings.offerRecoveryEmail && wantsReminder && reminderEmail) {
        const r = await setRecoveryEmailAction(reminderEmail);
        if (!r.ok) return setErrors({ reminderEmail: r.error ?? "Couldn't save your email" });
      }
      pushEvent("assessment_complete", {});
      const done = await submitAssessmentAction();
      if (done && !done.ok) setErrors(done.errors ?? { form: "Please check your answers." });
    });
  }

  function back() {
    setErrors({});
    setStepIndex((i) => Math.max(0, i - 1));
  }

  const progress = Math.round(((stepIndex + 1) / steps.length) * 100);
  const err = (k: string) => errors[k] || undefined;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="mb-6">
        <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
          <span>Step {stepIndex + 1} of {steps.length}</span>
          <span>About {Math.max(1, steps.length - stepIndex - 1)} min left</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Assessment progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
        <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold text-primary outline-none sm:text-2xl">{step.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{step.intro}</p>

        <div className="mt-6 grid gap-6">
          {step.key === "company" && (
            <>
              <ChoiceGroup
                name="hasUsdot" legend="Do you have a USDOT number?" value={answers.hasUsdot} error={err("hasUsdot")} columns={3}
                options={[["yes", "Yes"], ["applying", "Applied / waiting"], ["no", "Not yet"]] as const}
                onChange={(v) => { set("hasUsdot", v as PartialAnswers["hasUsdot"]); if (v === "no") { setLookup(null); setConfirmed(false); } }}
              />
              {isFieldVisible("usdotNumber", answers) && (
                <div className="grid gap-2">
                  <Label htmlFor={ids.usdot}>USDOT number{answers.hasUsdot === "applying" ? " (if you have it)" : ""}</Label>
                  <HelpText text={HELP.usdotNumber!} />
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id={ids.usdot} inputMode="numeric" autoComplete="off" maxLength={10} placeholder="e.g. 1234567" className="h-12 text-base sm:flex-1"
                      value={answers.usdotNumber ?? ""} aria-invalid={err("usdotNumber") ? true : undefined}
                      aria-describedby={err("usdotNumber") ? `${ids.usdot}-err` : undefined}
                      onChange={(e) => { set("usdotNumber", e.target.value.replace(/\D/g, "")); if (lookup) { setLookup(null); setConfirmed(false); } }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); runLookup(); } }}
                    />
                    {answers.hasUsdot === "yes" && (
                      <Button type="button" size="lg" variant="outline" onClick={() => runLookup()} disabled={lookingUp}>
                        {lookingUp ? <Loader2Icon className="animate-spin" /> : <SearchIcon />} Look up
                      </Button>
                    )}
                  </div>
                  {err("usdotNumber") && <p id={`${ids.usdot}-err`} role="alert" className="text-xs font-medium text-destructive">{err("usdotNumber")}</p>}
                </div>
              )}

              <div aria-live="polite" className="grid gap-3">
                {lookingUp && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" /> Looking up public records…</p>}
                {!lookingUp && lookup?.status === "found" && (
                  <CarrierCard record={lookup.record} isTestData={lookup.isTestData} retrievedAt={lookup.retrievedAt} sourceLabel={lookup.sourceLabel}>
                    {confirmed ? (
                      <p className="mt-4 flex items-center gap-2 text-sm font-medium text-success"><CheckIcon className="size-4" /> Confirmed as your company</p>
                    ) : (
                      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                        <Button type="button" variant="accent" onClick={() => confirmCarrier(true)} disabled={pending}>Yes, this is my company</Button>
                        <Button type="button" variant="outline" onClick={() => confirmCarrier(false)} disabled={pending}>Not my company</Button>
                      </div>
                    )}
                    {err("carrier") && <p role="alert" className="mt-2 text-xs font-medium text-destructive">{err("carrier")}</p>}
                  </CarrierCard>
                )}
                {!lookingUp && lookup?.status === "not_found" && (
                  <div className="rounded-xl border bg-muted/40 p-4 text-sm" data-testid="lookup-not-found">
                    <p className="font-medium">We couldn&apos;t find USDOT {lookup.usdot} in the public data we checked.</p>
                    <p className="mt-1 text-muted-foreground">Double-check the number, or just continue: we&apos;ll use your answers instead. Your USDOT number is kept.</p>
                  </div>
                )}
                {!lookingUp && (lookup?.status === "unavailable" || lookup?.status === "error") && (
                  <div className="flex gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm" data-testid="lookup-unavailable">
                    <AlertTriangleIcon className="size-5 shrink-0 text-warning" aria-hidden />
                    <div>
                      <p className="font-medium">{lookup.status === "error" ? lookup.message : "Public carrier data is temporarily unavailable."}</p>
                      <p className="mt-1">You can try again, or continue and enter your details yourself. Your USDOT number is kept.</p>
                      <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => runLookup()}><RotateCcwIcon /> Try again</Button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor={ids.name}>Company name</Label>
                <Input id={ids.name} autoComplete="organization" value={answers.companyName ?? ""} onChange={(e) => set("companyName", e.target.value)} aria-invalid={err("companyName") ? true : undefined} aria-describedby={err("companyName") ? `${ids.name}-err` : undefined} />
                {err("companyName") && <p id={`${ids.name}-err`} role="alert" className="text-xs font-medium text-destructive">{err("companyName")}</p>}
              </div>
            </>
          )}

          {step.key === "fleet" && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField id={ids.units} label="Trucks / power units" help={HELP.powerUnits} value={answers.powerUnits} onChange={(v) => set("powerUnits", v)} error={err("powerUnits")} />
                <NumberField id={ids.drivers} label="Drivers (including you)" value={answers.drivers} onChange={(v) => set("drivers", v)} error={err("drivers")} />
              </div>
              <ChoiceGroup name="cdlDrivers" legend="Do any drivers need a CDL?" help={HELP.cdlDrivers} options={TRI} columns={3} value={answers.cdlDrivers} onChange={(v) => set("cdlDrivers", v as PartialAnswers["cdlDrivers"])} error={err("cdlDrivers")} />
            </>
          )}

          {step.key === "operations" && (
            <>
              <ChoiceGroup name="operationScope" legend="Where do you operate?" help={HELP.operationScope} value={answers.operationScope} onChange={(v) => set("operationScope", v as PartialAnswers["operationScope"])} error={err("operationScope")}
                options={[["interstate", "Across state lines (interstate)"], ["intrastate", "Only within one state"], ["both", "Both"], ["unsure", "Not sure"]] as const} />
              <ChoiceGroup name="operationType" legend="Whose freight do you haul?" help={HELP.operationType} columns={3} value={answers.operationType} onChange={(v) => set("operationType", v as PartialAnswers["operationType"])} error={err("operationType")}
                options={[["for_hire", "Other people's (for-hire)"], ["private", "Only my own company's"], ["unsure", "Not sure"]] as const} />
              <ChoiceGroup name="cargo" multiple legend="What do you haul? (pick all that apply)" options={CARGO_OPTIONS} value={answers.cargo as string[]} onChange={(v) => set("cargo", v as PartialAnswers["cargo"])} error={err("cargo")} />
              <ChoiceGroup name="hazmat" legend="Do you haul hazardous materials?" help={HELP.hazmat} options={TRI} columns={3} value={answers.hazmat} onChange={(v) => set("hazmat", v as PartialAnswers["hazmat"])} error={err("hazmat")} />
            </>
          )}

          {step.key === "history" && (
            <>
              <ChoiceGroup name="newEntrant" legend="Did you get your USDOT number in the last 18 months?" help={HELP.newEntrant} options={TRI} columns={3} value={answers.newEntrant} onChange={(v) => set("newEntrant", v as PartialAnswers["newEntrant"])} error={err("newEntrant")} />
              {isFieldVisible("safetyAuditNotice", answers) && (
                <ChoiceGroup name="safetyAuditNotice" legend="Have you received a safety audit notice?" help={HELP.safetyAuditNotice} options={TRI} columns={3} value={answers.safetyAuditNotice} onChange={(v) => set("safetyAuditNotice", v as PartialAnswers["safetyAuditNotice"])} error={err("safetyAuditNotice")} />
              )}
            </>
          )}

          {step.key === "records" && (
            <>
              {isFieldVisible("dqFiles", answers) && (
                <ChoiceGroup name="dqFiles" legend="Do you keep a qualification file for each driver?" help={HELP.dqFiles} value={answers.dqFiles} onChange={(v) => set("dqFiles", v as PartialAnswers["dqFiles"])} error={err("dqFiles")}
                  options={[["complete", "Yes, complete"], ["partial", "Partly"], ["none", "Not yet"], ["unsure", "Not sure"]] as const} />
              )}
              {isFieldVisible("drugTesting", answers) && (
                <ChoiceGroup name="drugTesting" legend="Are you enrolled in a drug and alcohol testing program?" help={HELP.drugTesting} columns={3} value={answers.drugTesting} onChange={(v) => set("drugTesting", v as PartialAnswers["drugTesting"])} error={err("drugTesting")}
                  options={[["enrolled", "Yes"], ["not_enrolled", "Not yet"], ["unsure", "Not sure"]] as const} />
              )}
              <ChoiceGroup name="inspectionRecords" legend="Do you have vehicle inspection records?" help={HELP.inspectionRecords} options={RECORDS} value={answers.inspectionRecords} onChange={(v) => set("inspectionRecords", v as PartialAnswers["inspectionRecords"])} error={err("inspectionRecords")} />
              <ChoiceGroup name="maintenanceRecords" legend="Do you keep maintenance records for each vehicle?" help={HELP.maintenanceRecords} options={RECORDS} value={answers.maintenanceRecords} onChange={(v) => set("maintenanceRecords", v as PartialAnswers["maintenanceRecords"])} error={err("maintenanceRecords")} />
            </>
          )}

          {step.key === "services" && (
            <ChoiceGroup name="servicesNeeded" multiple legend="Services you might want help with (optional)" columns={1}
              options={props.services.map((s) => [s.slug, `${s.name}${s.availability === "AVAILABLE" ? ` · ${formatCents(s.priceCents)} service fee` : " · coming soon"}`] as const)}
              value={answers.servicesNeeded} onChange={(v) => set("servicesNeeded", v as string[])} />
          )}

          {isLast && props.settings.offerRecoveryEmail && (
            <div className="grid gap-2 rounded-lg border border-dashed p-4">
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-0.5 size-4" checked={wantsReminder} onChange={(e) => setWantsReminder(e.target.checked)} />
                <span>Email me a copy of my results and, if I don&apos;t finish, one reminder with a link to resume. <span className="text-muted-foreground">(Optional. We won&apos;t use it for anything else.)</span></span>
              </label>
              {wantsReminder && !props.hasRecoveryEmail && (
                <div className="grid gap-1.5">
                  <Label htmlFor={ids.email}>Email</Label>
                  <Input id={ids.email} type="email" autoComplete="email" value={reminderEmail} onChange={(e) => setReminderEmail(e.target.value)} aria-invalid={err("reminderEmail") ? true : undefined} />
                  {err("reminderEmail") && <p role="alert" className="text-xs font-medium text-destructive">{err("reminderEmail")}</p>}
                </div>
              )}
            </div>
          )}

          {errors.form && <p role="alert" className="text-sm font-medium text-destructive">{errors.form}</p>}
          {Object.keys(errors).some((k) => errors[k] && !step.fields.includes(k as never) && !["form", "carrier", "reminderEmail"].includes(k)) && (
            <p role="alert" className="text-sm font-medium text-destructive">Some earlier answers need attention. Go back to review them.</p>
          )}
        </div>

        <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          {stepIndex > 0 ? (
            <Button type="button" variant="ghost" onClick={back} disabled={pending}><ArrowLeftIcon /> Back</Button>
          ) : (
            <span />
          )}
          <Button type="button" size="lg" variant="accent" onClick={next} disabled={pending || lookingUp} data-testid="wizard-next">
            {pending ? <Loader2Icon className="animate-spin" /> : null}
            {isLast ? "See my assessment" : "Continue"} {!pending && <ArrowRightIcon />}
          </Button>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-muted-foreground">
        Your answers are saved as you go on this device. Free, no credit card. <Link href="/privacy" className="underline">Privacy</Link>
      </p>
    </div>
  );
}

function NumberField({ id, label, help, value, onChange, error }: { id: string; label: string; help?: string; value: number | undefined; onChange: (v: number | undefined) => void; error?: string }) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id} type="number" inputMode="numeric" min={0} max={10000} className="h-12 text-base" value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
        aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined}
      />
      {help && <HelpText text={help} />}
      {error && <p id={`${id}-err`} role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
