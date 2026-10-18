# Scail LP Builder UI

Brief approved by owner: UI aplikasi saja; LP pengunjung tetap. Minimal, rapi, panel melayang seperlunya. Logo Scail asli dari VPS, warna dan font boleh diganti. Tema terang dan gelap. Antislop sejak pengerjaan.

## Design read

Revision after owner review: the first pass felt too similar to the old interface. Change the composition, not only spacing. Restore the original Geist font. Workspace for Scail operators and brand teams managing landing pages. ENERGY 3 / RHYTHM 3 / MOTION 1.

- Palette: cool neutral paper in light mode, slate surfaces in dark mode. Blue marks primary actions and current navigation, following the logo.
- Type: original Geist, explicitly preferred by the owner, self-hosted by Next. Existing mono font remains for code.
- Layout: top navigation replaces the permanent global sidebar. Brand switching moves into a labelled workspace dialog. A separate compact brand dock carries local navigation. The workspace gets the full width.
- Page collection: owner approved the new shell but found previews wasteful. Use one compact list panel with row separators, title/status together, URL/date underneath, aligned lifetime metrics and edit/menu actions. Search and status filtering remain. No preview, thumbnail, gallery toggle, or replacement decoration.
- Spacing: large page titles contrast with compact navigation and list rows. On phones, metrics/actions move below page identity; analytics and lead tables retain their data-focused composition.
- Elevation: the navigation dock and collection panel float lightly above a neutral canvas. Individual rows stay flat. No gradients or decorative illustrations.
- Icons: retain existing Lucide icons for continuity and function; no decorative icons or new icon dependency.
- Motion: brief state feedback only, with reduced-motion support.
- Branding: existing scail/public/brand/scail-logo.png and scail-motion/public/brand/scail-logo-white.png. No generated logo.

## Boundaries

No edits to authentication, authorization, Server Actions, API handlers, database schema, proxy, CSP policy, analytics calculation, or public LP renderer/styles/runtime/templates. Editor field changes are presentational only. The root layout reads the existing CSP nonce for the theme initializer. Existing form names, handlers, permissions, draft revision guards and publish callbacks remain.

Both themes must be verified across app, editor and image library. Theme selection must persist without changing LP appearance. Preview fixtures are synthetic and kept outside production.
