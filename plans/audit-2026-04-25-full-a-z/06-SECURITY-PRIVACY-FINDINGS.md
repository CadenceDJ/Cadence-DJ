# Security / Privacy Findings

## Findings

1. Desktop cloud/R2 code remains dormant but present.
   - Evidence: `src/lib/cloudBackup.ts`; `prepare_cloud_backup`, `upload_file_to_url`; website R2 routes.
   - Severity: Medium now, high if re-exposed.
   - Impact: Future accidental exposure could reintroduce unclear backup destination and privacy model.
   - Action: keep hidden for 0.9.7; before 1.0 either remove desktop commands or hard-gate with feature flag.
   - Classification: 1.0 should-fix / needs product decision.

2. Website R2 placeholder URLs fail open for unconfigured storage.
   - Evidence: `website/src/app/api/backup/presign/route.ts` and presign-download route return placeholder URLs.
   - Severity: High for cloud launch.
   - Impact: If surfaced, users could see fake cloud success paths.
   - Action: fail closed when R2 is not configured.
   - Classification: 1.1 cloud blocker.

3. Local dev uses file-based credential store.
   - Evidence: `npm run desktop` output: `[credentials] dev mode — using file-based store`.
   - Severity: Low for dev, high if packaged incorrectly.
   - Impact: Fine for dev; release should prove keychain path.
   - Action: include keychain verification in notarized RC smoke.
   - Classification: 0.9.7 validation item.

4. Analytics/version calls from local browser hit production and CORS-fail.
   - Evidence: runtime mocked browser logs.
   - Severity: Low-Medium.
   - Impact: Dev privacy/noise concern; production behavior needs clear boundary.
   - Action: local dev should disable analytics by default or use explicit dev endpoint.
   - Classification: 1.0 should-fix.

5. Crash reporting sends data to feedback endpoint.
   - Evidence: `src/App.tsx` `reportCrash` sends error stack/system info to `/feedback`.
   - Severity: Medium.
   - Impact: Useful, but beta users need visible privacy language and redaction controls.
   - Action: diagnostics export should be user-triggered, redacted, and previewable.
   - Classification: 0.9.7 should-fix.
