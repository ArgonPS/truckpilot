"use client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function PlanRevenueChart({ data }: { data: { plan: string; mrr: number; subscribers: number }[] }) {
  if (data.every((d) => d.mrr === 0)) return <p className="py-8 text-center text-sm text-muted-foreground">No active subscriptions yet.</p>;
  return (
    <div className="h-64" role="img" aria-label={`MRR by plan: ${data.map((d) => `${d.plan} $${d.mrr}`).join(", ")}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="plan" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis tickLine={false} axisLine={false} fontSize={12} tickFormatter={(v) => `$${v}`} width={56} />
          <Tooltip cursor={{ fill: "var(--muted)" }} formatter={(v) => [`$${Number(v).toFixed(2)}`, "MRR"]} />
          <Bar dataKey="mrr" fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={64} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
