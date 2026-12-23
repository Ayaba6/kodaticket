"use client";
import { useState } from "react";
import { day } from "@/lib/format";
import type { Point } from "./Overview";

/** Échelle propre : 0, puis des pas de 1, 2 ou 5. */
function scale(max: number) {
  const raw = Math.max(max, 4) / 4, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
  const top = Math.ceil(Math.max(max, 1) / step) * step;
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}
const short = (n: number) => (n < 10000 ? n.toLocaleString("fr-FR") : n.toLocaleString("fr-FR", { notation: "compact" }));

export default function Chart({ points, measure, label, format }: { points: Point[]; measure: "tickets" | "collected" | "margin"; label: string; format: (n: number) => string }) {
  const [at, setAt] = useState<number>();
  const [table, setTable] = useState(false);
  const values = points.map((p) => p[measure]);
  const { top, ticks } = scale(Math.max(...values));
  const every = Math.ceil(points.length / 6);
  const middle = (i: number) => ((i + 0.5) / points.length) * 100;
  const active = at !== undefined && at < points.length ? at : undefined;

  return (
    <div className="chart">
      {table ? <div className="scroll plain"><table><thead><tr><th>Jour</th><th className="num">{label}</th></tr></thead>
        <tbody>{[...points].reverse().map((p) => <tr key={p.date}><td>{day(p.date)}</td><td className="num">{format(p[measure])}</td></tr>)}</tbody></table></div> : <>
        <div className="plot" tabIndex={0} role="group" aria-label={`${label} par jour. Flèches gauche et droite pour lire chaque jour.`}
          onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.min(points.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * points.length)))); }}
          onPointerLeave={() => setAt(undefined)} onBlur={() => setAt(undefined)} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setAt(points.length - 1); }}
          onKeyDown={(e) => { const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (move) { e.preventDefault(); setAt((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length) + move))); } }}>
          {ticks.map((t) => <span key={t} className="rule" style={{ bottom: `${(t / top) * 100}%` }}><em>{short(t)}</em></span>)}
          <div className={`cols ${points.length > 45 ? "tight" : ""}`} aria-hidden="true">{values.map((v, i) => <i key={points[i].date} className={active === i ? "on" : ""}><b style={{ height: `${(v / top) * 100}%` }} /></i>)}</div>
          {active !== undefined && <p className="tip" role="status" style={{ left: `clamp(80px, ${middle(active)}%, calc(100% - 80px))` }}><strong>{format(values[active])}</strong>{day(points[active].date)}</p>}
        </div>
        <div className="dates" aria-hidden="true">{points.map((p, i) => ((points.length - 1 - i) % every === 0 ? <span key={p.date} style={{ left: `${middle(i)}%` }}>{i === points.length - 1 ? "Auj." : new Date(`${p.date}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })}</span> : null))}</div>
      </>}
      <button className="link" onClick={() => setTable(!table)}>{table ? "Voir le graphique" : "Voir en tableau"}</button>
    </div>
  );
}
