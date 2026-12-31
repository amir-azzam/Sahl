// A paper receipt that comes out of a slim slot, with a serrated lower edge.
import { Wordmark } from "./icons.jsx";

const TEETH = "[mask:conic-gradient(from_-45deg_at_bottom,#0000,#000_1deg_89deg,#0000_90deg)_50%/12px_100%]";

// rows: [label, value, look]. look words: "total" is bold, "mono" is machine text, "cut" draws the tear line above.
export function PaperReceipt({ title, rows }) {
  return (
    <div className="mx-auto w-full max-w-[372px]">
      <div className="relative z-10 h-2.5 rounded-full bg-slot ring-1 ring-ink/15" />
      <div className="mx-4 -mt-1.5 [clip-path:inset(0_-40px_-40px)] drop-shadow-[0_12px_18px_rgb(0_0_0/0.22)]">
        <div className={`animate-print bg-paper px-6 pt-7 pb-8 text-[14px]/[20px] text-on-paper ${TEETH}`}>
          <div className="mb-4 flex items-baseline justify-between gap-4 font-medium">
            <Wordmark className="h-[22px]" />
            <span>{title}</span>
          </div>
          <dl className="grid gap-2">
            {rows.map(([label, value, look = ""]) => {
              const looks = look.split(" ");
              const isTotal = looks.includes("total");
              return (
                <div key={label}
                  className={`flex justify-between gap-3 whitespace-nowrap ${looks.includes("cut") ? "mt-2 border-t border-dashed border-on-paper/30 pt-3" : ""} ${isTotal ? "text-[16px]/[24px] font-semibold" : ""}`}>
                  <dt className={isTotal ? "" : "text-on-paper/70"}>{label}</dt>
                  <dd className={looks.includes("mono") ? "font-mono text-[13px]" : isTotal ? "font-semibold" : "font-medium"}>{value}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      </div>
    </div>
  );
}
