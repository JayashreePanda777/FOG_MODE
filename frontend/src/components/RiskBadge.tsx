import type { RiskLevel } from '../types';
import { RISK_COPY } from '../utils/risk';

export function RiskBadge({
  risk,
  showDescription = false,
}: {
  risk: RiskLevel;
  showDescription?: boolean;
}) {
  const cfg = RISK_COPY[risk] || RISK_COPY.UNKNOWN;
  return (
    <div className="inline-flex flex-col gap-1">
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.badgeClass}`}
      >
        <span className={`w-2 h-2 rounded-full ${cfg.dotClass}`} />
        {cfg.label}
      </span>
      {showDescription && <p className="text-xs text-slate-600">{cfg.description}</p>}
    </div>
  );
}
