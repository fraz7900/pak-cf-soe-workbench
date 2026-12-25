/** Plain names for the figures the guarantee screen cites. */
const FIELD_NAMES: Readonly<Record<string, string>> = {
  frdla_annual_flow_cap_pct: 'Yearly limit on new guarantees',
  frdla_stock_cap_pct: 'Limit on total guarantees',
  nominal_gdp_pkr_b: 'Nominal GDP',
  total_public_debt_pkr_b: 'Total public debt',
  public_debt_to_gdp_pct: 'Public debt to GDP',
  total_new_guarantees_flow_pkr_b: 'New guarantees in the year',
  total_guarantee_stock_pkr_b: 'Guarantees outstanding',
  usd_pkr_avg: 'USD/PKR, year average',
  usd_pkr_eop: 'USD/PKR, year end',
  sbp_policy_rate_pct: 'SBP policy rate',
  kibor_6m_pct: '6-month KIBOR',
  sofr_6m_pct: 'SOFR 180-day average',
};

export function fieldName(field: string): string {
  return FIELD_NAMES[field] ?? field.replace(/_/g, ' ');
}
