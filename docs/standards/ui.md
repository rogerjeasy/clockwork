# UI standards

## Stack

Custom UI, not UI Kit (ADR-5): React 18, Vite, Compiled 1.x, `@atlaskit/*` components and tokens, `@forge/bridge`. React and Compiled are pinned to what Atlaskit supports (ADR-16); do not upgrade either until Atlaskit's shared dependencies accept the new version. Dense tables use `DataTable` in `ui-shared`, built on Atlaskit's `DynamicTable` (ADR-28); there is no grid library.

Atlaskit injects styles at runtime, so the manifest declares `permissions.content.styles: ['unsafe-inline']` (confirmed in the Forge permissions reference). In `cssMap`, use `token('space.300')`; the `@atlaskit/tokens` Babel plugin, run by Compiled, turns it into a static CSS variable.

## One design system, reused everywhere

- The `ui-shared` package holds every app-level component, including the clock kit built in F4.2: `StateLozenge`, `ClockProgress` (a ten-segment meter: no inline widths), `countdownText`, `ClockExplanation` and `explainObligation`, `useMutation`, and `ConfirmLegalAction` (its own `@clockwork/ui-shared/legal` entry so surfaces lazy-load it). The full list: `PageShell`, `SummaryStrip`, `ClockCountdown`, `StateLozenge`, `StateFill` (a state's colour and icon as a filled span, such as a timeline bar), `SourceChip`, `DataTable` (Atlaskit `DynamicTable` from `xs` up, the same content as stacked cards below it), `StatusIcon`, `counterpartName` and `obligationTitle`, `DialogFrame` (the frame of every modal dialog; `ConfirmLegalAction` builds on it), `WrappingTabs` (tabs whose list wraps instead of clipping a label; the panel and the catalogue use it), `focusIfAllowed` (how an effect moves focus, below), the state components (`LoadingSkeleton`, `EmptyState`, `ErrorState`, `DegradedBanner`, `NoAccess`), `ConfirmLegalAction` and the disclaimer footer. Surface packages compose these and do not restyle Atlaskit locally.
- Every surface renders inside `PageShell`, which provides the title, actions slot, content area, disclaimer footer, error boundary and loading skeleton. Header layout, spacing scale and action placement are the same on every page.
- Clock-state colours, icons and labels come from one map in `ui-shared` (the table in `DESIGN.md` §2). Never declare them again elsewhere.
- Style only with ADS tokens: `token()`, `cssMap` from `@atlaskit/css`, and the Compiled primitives from `@atlaskit/primitives/compiled` (`Box`, `Stack`, `Inline`, `Grid`, passing `xcss={styles.key}`). Do not use the older `xcss()` function. No hex or rgb values, no raw pixel spacing, no custom fonts. `@atlaskit/css`'s strict types reject raw values inside `cssMap` (the typecheck gate); Atlassian's `eslint-plugin-design-system` and `eslint-plugin-ui-styling-standard` enforce token use everywhere else; our lint config bans `style` props and `zIndex` in `cssMap`. Dark mode comes from tokens; test both themes.
- Data access goes through one typed `invoke` client in `ui-shared` that takes a `v1` contract and returns the envelope. Components never call `@forge/bridge` directly.

## Responsive, with no overflow and no overlap

Custom UI runs in an iframe whose width Jira decides. The issue panel can be about 300 px wide on a phone or in a narrow sidebar; global and admin pages run from phone to wide desktop. Design for the container's width, not the device.

- Build mobile-first. Because Custom UI runs in an iframe, media queries measure the container, so use the ADS breakpoints and responsive helpers: compact below `xs` (480 px), medium `xs`–`md` (480–1023 px), wide from `md` (1024 px).
- Content never has a fixed width; use `max-width` and fluid sizing. No lint rule catches a fixed width; review catches it, and the Playwright overflow check catches its effect. Flex and grid children get `min-width: 0`. Long strings (issue keys, citations, hashes, names) wrap with `overflow-wrap: anywhere` or truncate with a tooltip showing the full value. A control's label is never cut off: Atlaskit's `Button` and tab list truncate a label that does not fit, so a long or variable label goes in text beside a short button, and tabs that may not fit one row use `WrappingTabs`. An element that truncates on purpose, with its full value in a tooltip, carries `data-truncated-with-tooltip`.
- On compact widths `DataTable` switches to stacked cards. Horizontal scrolling is allowed only inside a table container, never on the page.
- Dialogs open in a Forge modal (`platform.openModal`, the bridge `Modal`) over the whole Jira page, never as an Atlaskit modal inside a surface's iframe, which Jira boxes into the panel. The modal loads the surface's own resource; its `modal` context, validated by a `v1` schema in `shared`, says which dialog to render, and it closes with the result. Every dialog uses the `medium` size (600 px wide, at least 520 px tall), which fits a small laptop screen; `large` is at least 720 px tall and pushes the buttons off-screen. The form fills the modal: its content scrolls above pinned buttons, and it handles Escape itself, because keys typed inside the modal never reach the Jira page. Sticky bars never cover content.
- `@atlaskit/icon/core/*` ships CommonJS only, and the production bundle hands a default import the whole `exports` object. Wrap every such icon in `coreIcon()` from `ui-shared`; jsdom does not show the problem, the Playwright matrix does.
- Interactive targets are at least 24 × 24 px (WCAG 2.2 AA); primary actions on compact widths are 44 px tall.
- Use Atlaskit's layering for popups and modals; no ad-hoc `z-index` values (lint rejects `zIndex` in `cssMap`).
- Check every screen with Playwright at 360, 768, 1024 and 1440 px, in light and dark. Global and admin pages also run at 280 px: Jira gives a page's iframe 80 px less than its window, so a 360 px phone shows them at 280 px. The issue panel's scenarios also run at 300 px, its iframe's width on a 360 px phone. The test asserts that the root's `scrollWidth` is not greater than its `clientWidth`, that no element extends past the viewport, and that no tab, button or link clips its own label (its `scrollWidth`, or that of an element inside it, exceeds its `clientWidth` by more than 1 px; visually hidden text and `data-truncated-with-tooltip` are exempt). A screen is not done until this passes.

## Every data view has every state

Loading (a skeleton, not a lone spinner), empty (with the next action), error (a user-safe message and a retry; a retryable upstream error is first retried on its own for about a minute, behind the skeleton and the server's message, by `useQuery`), degraded (a banner, keep showing what still works) and no access (say who can grant it). The summary strip renders first, from cached state.

## Accessibility (WCAG 2.1 AA minimum)

Everything works by keyboard, with visible focus and a focus order that follows reading order. Modals trap focus. Focus moved by an effect or after an `await` goes through `focusIfAllowed` from `ui-shared`: Jira's Custom UI iframes do not grant `focus-without-user-activation`, so `focus()` without a user gesture in the same document (a fresh Forge modal, the panel after its modal closes) logs a permissions-policy violation and does nothing. Whatever the focus move would announce is also announced another way: a dialog named by its title, a result in a `role="status"` region. A keyboard or click handler may call `focus()` directly, since its gesture is in the same document. Countdowns use a throttled `aria-live="polite"`. State is shown by icon, text and colour together, never colour alone. Automated axe checks report zero violations.

## Copy and formatting

Follow `DESIGN.md` §7. Each package has one copy catalogue. One helper formats times, as in `2026-11-14 05:44 CET (04:44 UTC)`; relative times appear only next to absolute ones. Countdowns use tabular numerals. Say "Proposal" and "Confirmed by", never "AI decided".

## Performance

Each surface has an initial JavaScript budget, set during the foundation and enforced in CI. Code-split per tab and per page, and drive all countdowns from one shared timer instead of one per component.
