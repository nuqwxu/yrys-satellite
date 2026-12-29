export function BatteryPic({ soc, cold, dead }: { soc: number; cold: boolean; dead: boolean }) {
  const width = Math.max(0, Math.min(1, soc)) * 184;
  const tone = dead || soc < 0.2 ? 'low' : cold ? 'cold' : 'ok';
  return (
    <svg className={`system-battery ${tone}`} viewBox="0 0 220 52" aria-hidden="true">
      <rect className="system-battery-shell" x="2" y="4" width="200" height="44" rx="4" />
      <path className="system-battery-shell" d="M207 18h9v16h-9" />
      <rect className="system-battery-level" x="10" y="12" width={width} height="28" rx="4" />
    </svg>
  );
}
