import type { FundAssetUse } from '@cf-workbench/domain-rules';

interface FundAssetControlProps {
  readonly value: FundAssetUse | undefined;
  readonly onChange: (next: FundAssetUse | undefined) => void;
}

const OPTIONS: readonly { readonly value: FundAssetUse; readonly label: string }[] = [
  { value: 'Collateral_For_Others', label: 'Yes: as collateral for another’s debt or guarantee' },
  { value: 'Lending_To_Federal_Government', label: 'Yes: to lend to the Federal Government' },
];

/** Asked only for Sovereign Wealth Fund entities; s.31(1) applies only when Fund assets are put up. */
export function FundAssetControl({ value, onChange }: FundAssetControlProps) {
  return (
    <label className="block text-[12.5px] font-medium text-muted sm:col-span-2">
      Does the action put Sovereign Wealth Fund assets up?
      <select
        value={value ?? ''}
        onChange={(e) => onChange(OPTIONS.find((o) => o.value === e.target.value)?.value)}
        className="mt-0.5 w-full rounded-sm border border-line bg-page px-2 py-1 text-[14px] font-normal text-ink focus:border-treasury focus:outline-none"
      >
        <option value="">Not stated</option>
        {OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}
