# Scail LP Builder UI

Brief approved by owner: UI aplikasi saja; LP pengunjung tetap. Minimal, rapi, panel melayang seperlunya. Logo Scail asli dari VPS, warna dan font boleh diganti. Tema terang dan gelap. Antislop sejak pengerjaan.

## Design read

Workspace for Scail operators and brand teams managing landing pages. Minimal neutral surfaces with the existing blue logo as the identity anchor. ENERGY 2 / RHYTHM 2 / MOTION 1.

- Palette: cool neutral paper in light mode, slate surfaces in dark mode. Blue marks primary actions and current navigation, following the logo.
- Type: Plus Jakarta Sans, self-hosted by Next, for readable Indonesian labels and a rounder voice alongside the logo. Existing mono font remains for code.
- Layout: floating sidebar separates cross-brand navigation from work inside a brand. Brand tabs stay above content; mobile moves global navigation to a labelled modal menu.
- Spacing: compact navigation, more space around page actions and content groups. Data rows stay together for scanning.
- Elevation: small shadow on navigation, stronger shadow on login and overlays. Tables and analytics stay flat.
- Icons: retain existing Lucide icons for continuity and function; no decorative icons or new icon dependency.
- Motion: brief state feedback only, with reduced-motion support.
- Branding: existing scail/public/brand/scail-logo.png and scail-motion/public/brand/scail-logo-white.png. No generated logo.

## Boundaries

No edits to authentication, authorization, Server Actions, API handlers, database schema, proxy, CSP policy, analytics calculation, or public LP renderer/styles/runtime/templates. Editor field changes are presentational only. The root layout reads the existing CSP nonce for the theme initializer. Existing form names, handlers, permissions, draft revision guards and publish callbacks remain.

Both themes must be verified across app, editor and image library. Theme selection must persist without changing LP appearance. Preview fixtures are synthetic and kept outside production.
