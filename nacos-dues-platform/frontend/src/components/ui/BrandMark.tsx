import { Link } from "react-router-dom";

interface BrandMarkProps {
  size?: "sm" | "md" | "lg";
  subtitle?: string;
  onDark?: boolean;
}

const SIZES = {
  sm: { img: "h-8 w-8", title: "font-semibold text-sm", gap: "gap-2.5" },
  md: { img: "h-10 w-10", title: "font-semibold text-lg", gap: "gap-3" },
  lg: { img: "h-12 w-12", title: "font-semibold text-xl", gap: "gap-3.5" },
};

export function BrandMark({ size = "md", subtitle, onDark = false }: BrandMarkProps) {
  const s = SIZES[size];
  const titleColor = onDark ? "text-white" : "text-ink-900";
  return (
    <Link to="/" className={`flex items-center ${s.gap} hover:opacity-90 transition-opacity`}>
      <img
        src="/logos/delsu-crest.png"
        alt="DELSU"
        className={`${s.img} shrink-0 rounded-full bg-white object-cover ${onDark ? "ring-1 ring-white/30" : ""}`}
      />
      <img
        src="/logos/nacos-logo.jpg"
        alt="NACOS"
        className={`${s.img} shrink-0 rounded-full bg-white object-cover ${onDark ? "ring-1 ring-white/30" : ""}`}
      />
      <div>
        <p className={`font-display tracking-tight ${s.title} ${titleColor} leading-tight`}>NACOS DUES</p>
        {subtitle && (
          <p className={`text-[11px] ${onDark ? "text-accent-200" : "text-ink-400"} leading-tight`}>
            {subtitle}
          </p>
        )}
      </div>
    </Link>
  );
}
