# Vendored packages

## xlsx-0.20.3.tgz (SheetJS Community Edition, Apache-2.0)

- Source: <https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz>, downloaded 2026-12-24.
- SHA-256: `8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8`
- Why it is here: the public npm registry stops at 0.18.5, which has two high-severity
  advisories (CVE-2023-30533 and CVE-2024-22363). The vendor publishes fixed versions only on
  its own site. Keeping the file here means a build does not depend on that site.
- `pnpm audit` may not report future advisories for a package installed from a file.
  Check <https://cdn.sheetjs.com/> from time to time.
