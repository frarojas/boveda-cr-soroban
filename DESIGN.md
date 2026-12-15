---
name: Bóveda Pura Vida
description: Dark-mode architectural two-plane Soroban DeFi vault and cross-contract yield desk built on deep slate canvas, docked order rail, hairline dividers, crisp alabaster primary actions, and mineral jade yield cues.
colors:
  pure-white: "#f2f4f7"
  pure-white-hover: "#dde2ea"
  yield-emerald: "#28b873"
  yield-emerald-bright: "#4fd190"
  yield-emerald-tint: "rgba(40, 184, 115, 0.12)"
  pause-amber: "#e09f3e"
  pause-amber-tint: "rgba(224, 159, 62, 0.13)"
  alert-coral: "#f07171"
  alert-coral-tint: "rgba(240, 113, 113, 0.12)"
  obsidian-ground: "#0b0d10"
  slate-surface: "#101318"
  recessed-inset: "#090b0e"
  elevated-slate: "#101318"
  hover-slate: "#171b23"
  crisp-ink: "#f2f4f7"
  cool-slate-ink: "#a4aebc"
  muted-steel-ink: "#8792a3"
  hairline-subtle: "#1f242e"
  hairline-strong: "#2f3746"
  hairline-active: "#f2f4f7"
typography:
  display:
    fontFamily: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "46px"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "-0.035em"
    fontFeature: '"tnum" 1'
  headline:
    fontFamily: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
    fontFeature: '"tnum" 1'
  title:
    fontFamily: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  body:
    fontFamily: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "14.5px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "12.5px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  mono:
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace'
    fontSize: "11.5px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
    fontFeature: '"tnum" 1'
rounded:
  xs: "5px"
  compact: "6px"
  sm: "7px"
  base: "8px"
  input: "9px"
  md: "11px"
  pill: "999px"
spacing:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "18px"
  panel-x: "22px"
  page-x: "24px"
components:
  button-primary:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.obsidian-ground}"
    rounded: "{rounded.sm}"
    padding: "7px 13px"
  button-primary-hover:
    backgroundColor: "{colors.pure-white-hover}"
  button-primary-full:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.obsidian-ground}"
    rounded: "{rounded.base}"
    padding: "12px 16px"
    width: "100%"
  button-secondary:
    backgroundColor: "{colors.elevated-slate}"
    textColor: "{colors.crisp-ink}"
    rounded: "{rounded.sm}"
    padding: "7px 13px"
  button-secondary-hover:
    backgroundColor: "{colors.hover-slate}"
  button-icon:
    backgroundColor: "{colors.slate-surface}"
    textColor: "{colors.cool-slate-ink}"
    rounded: "{rounded.sm}"
    width: "34px"
    height: "34px"
    padding: "0"
  button-amber:
    backgroundColor: "{colors.pause-amber-tint}"
    textColor: "#fbbf24"
    rounded: "{rounded.sm}"
    padding: "7px 13px"
  panel:
    backgroundColor: "{colors.slate-surface}"
    textColor: "{colors.crisp-ink}"
    rounded: "{rounded.md}"
    padding: "16px 22px 18px"
  input-amount:
    backgroundColor: "{colors.recessed-inset}"
    textColor: "{colors.crisp-ink}"
    rounded: "{rounded.input}"
    padding: "14px 16px 12px"
  tab-rail:
    backgroundColor: "{colors.recessed-inset}"
    rounded: "{rounded.base}"
    padding: "3px"
  tab-active:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.obsidian-ground}"
    rounded: "{rounded.compact}"
    padding: "9px 12px"
  chip-code:
    backgroundColor: "{colors.elevated-slate}"
    textColor: "{colors.cool-slate-ink}"
    typography: "{typography.mono}"
    rounded: "{rounded.xs}"
    padding: "2px 8px"
  chip-simulator:
    backgroundColor: "{colors.recessed-inset}"
    textColor: "{colors.cool-slate-ink}"
    rounded: "{rounded.compact}"
    padding: "5px 10px"
  chip-simulator-active:
    backgroundColor: "{colors.elevated-slate}"
    textColor: "{colors.crisp-ink}"
  pill-profit:
    backgroundColor: "{colors.yield-emerald-tint}"
    textColor: "{colors.yield-emerald-bright}"
    rounded: "{rounded.compact}"
    padding: "3px 9px"
  pill-wallet:
    backgroundColor: "{colors.slate-surface}"
    textColor: "{colors.crisp-ink}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
---

# Design System: Bóveda Pura Vida

## Overview

**Creative North Star: "The Obsidian Clearinghouse"**

Bóveda Pura Vida is a dark-mode institutional fintech workstation engineered for verifiable Soroban cross-contract treasury operations. Rather than decorating financial mechanics with marketing gradients, ambient glows, or warm retail themes, the interface treats live Testnet balances, share-price trajectories, and contract addresses as precision instruments arranged on quiet, flat obsidian surfaces separated by razor-sharp `1px` hairlines.

Every surface, type step, and accent earns its place through operational clarity. High-contrast pure white owns primary calls to action and active mode switches, while emerald is withheld exclusively for positive yield, realized profit, live network state, and the projected `accrue()` segment of the yield curve. The visual density stays calm and scannable so reviewers and operators can read vault metrics, simulate share-price jumps, execute transactions, and inspect on-chain events without visual fatigue.

The system deliberately rejects warm cream-and-green generic DeFi templates, retro printed-ledger aesthetics, glassmorphic cards, and neon drop shadows in favor of the restrained, crisp craft associated with modern dark financial terminals.

**Key Characteristics:**
- Flat three-tier dark slate luminance hierarchy framed by `1px` structural hairlines and zero drop shadows.
- Pure-white monochrome primary actions paired with strictly earned emerald for positive yield and live state.
- Self-hosted `Manrope` UI typography paired with `JetBrains Mono` strictly for tabular contract IDs, function names, and ledger metadata.
- Interactive three-stage yield curve (`Depósito → Actual → Simulado`) that animates smoothly on simulator input and degrades cleanly to stage cards on narrow screens.
- High-contrast dark-mode legibility throughout, exceeding WCAG AA (`≥4.5:1`) on muted metadata and AAA (`≥7:1`) on primary inks and yield figures.

## Colors

A disciplined dark obsidian-and-slate monochrome foundation accented by pure white for primary interaction and semantic emerald, amber, and coral reserved strictly for financial state.

### Primary
- **Pure White** (`#ffffff`): Reserved for primary calls to action (wallet connect, full-width deposit/withdraw submit) and the active segment in the `Invertir XLM / Retirar Shares` mode switch, paired with Obsidian Ground inverse ink (`~19.8:1` contrast).
- **Pure White Hover** (`#e6eaf0`): Subtle luminance step-down when hovering enabled primary buttons.

### Secondary
- **Yield Emerald** (`#22c55e`): Used exclusively for positive accrued yield KPIs, accrued interest breakdown values, the live Testnet status dot, the dashed `accrue()` projection line, the inner vault emblem hexagon, and text-input carets (`~8.3:1` on Slate Surface).
- **Yield Emerald Bright** (`#4ade80`): Elevated emerald luminance for positive profit pills, projected delta captions, and mobile simulated-price labels over tinted dark fills (`~9.0:1` on Yield Emerald Tint over Slate Surface).
- **Yield Emerald Tint** (`rgba(34, 197, 94, 0.12)`): Translucent wash behind positive profit pills and confirmed transaction notice bars.

### Tertiary
- **Pause Amber** (`#f59e0b`): Reserved for paused-vault status indicators and Testnet Friendbot funding controls.
- **Pause Amber Tint** (`rgba(245, 158, 11, 0.12)`): Background fill for Friendbot action buttons and vault-paused warning banners (paired with `#fbbf24` / `#fcd34d` foreground text).
- **Alert Coral** (`#f87171`): Semantic danger accent reserved for failed transactions, validation errors, and wallet connection failures.
- **Alert Coral Tint** (`rgba(239, 68, 68, 0.12)`): Background fill for error alert banners (paired with `#fca5a5` foreground text).

### Neutral
- **Obsidian Ground** (`#080a0e`): Page canvas, scrollbar track, `<meta name="theme-color">`, and inverse ink inside Pure White buttons and active tabs. Also used at `90%` opacity (`rgba(8, 10, 14, 0.9)`) for the sticky top bar.
- **Slate Surface** (`#0f1218`): Primary elevated container surface for the KPI strip, operational panels, status strip, metadata pills, wallet pill, and icon buttons.
- **Recessed Inset** (`#090c11`): Sunken surface slightly deeper than Slate Surface for numeric amount input wells, segmented tab rails, simulator chips, quick-amount presets, mini contract buttons, and inline account inspection bars.
- **Elevated Slate** (`#151922`): Raised control surface for secondary buttons, Soroban code chips, neutral profit pills, active simulator chips, and hovered inline copy triggers.
- **Hover Slate** (`#1b202b`): Hover fill for secondary slate buttons.
- **Crisp Ink** (`#f5f7fa`): Primary foreground ink for titles, balances, values, and interactive hover text (`~17.0:1` on Slate Surface).
- **Cool Slate Ink** (`#a4aebc`): Secondary foreground ink for KPI labels, navigation links, breakdown keys, tab labels, and chip text (`~8.2:1` on Slate Surface).
- **Muted Steel Ink** (`#8792a3`): Supporting metadata ink for helper text, sync timestamps, available balance hints, contract IDs, ledger numbers, and chart axis ticks (`~5.8:1` on Slate Surface; `~6.1:1` on Recessed Inset).
- **Hairline Subtle** (`#1c212b`): Default `1px` border for all outer panels, KPI cell dividers, breakdown rows, event rows, recessed wells, and unselected chips.
- **Hairline Strong** (`#2b3240`): Emphasized `1px` border for wallet pills, secondary buttons, notice frames, focus borders, and hover states on inset controls.
- **Hairline Active** (`#e2e8f0`): Crisp high-contrast `1px` border indicating the currently selected `accrue()` simulator chip.

### Named Rules
**The Earned Emerald Rule.** Never use emerald for generic buttons, navigation highlights, or decorative chrome. Emerald appears only when communicating live network health, positive realized yield, or simulated yield projection.

**The Monochrome Action Rule.** Primary user actions and active segmented modes use Pure White (`#ffffff`) with Obsidian Ground (`#080a0e`) ink so interactive intent stands apart immediately from financial-state colors.

**The High-Contrast Ledger Rule.** Every readable text role must hold at least WCAG AA (`4.5:1`) against its dark container (`Muted Steel Ink` at `~5.8:1`), while primary figures, labels, and emerald deltas maintain AAA (`≥7:1`).

## Typography

**Display Font:** `Manrope` (self-hosted variable `.woff2`, weights `400–800`, latin + latin-ext, `font-display: swap`; fallback `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`)
**Body Font:** `Manrope` (self-hosted variable `.woff2`, weights `400–800`)
**Label/Mono Font:** `JetBrains Mono` (self-hosted variable `.woff2`, weights `400–700`, latin + latin-ext, `font-display: swap`; fallback `ui-monospace, SFMono-Regular, Menlo, monospace`)

**Character:** Geometric, open-aperture humanist sans-serif (`Manrope`) keeps dense Spanish financial copy crisp and calm at compact sizes, while `JetBrains Mono` isolates machine identifiers—Stellar addresses, Soroban contract IDs, and Rust symbols—so technical proof never visually collides with prose.

### Hierarchy
- **Display** (`700`, `32px` desktop / `28px` mobile, `1.1` line-height, `-0.03em` tracking, tabular numerals): Primary investor position balance (`105.00 XLM`) anchoring the left workspace card.
- **Headline** (`700`, `24px` desktop / `19px` mobile, `1.2` line-height, `-0.025em` tracking, tabular numerals): Four-column KPI strip figures (`1.0500 XLM`, `60.00%`, `105.00 XLM`, `+5.00 XLM`). The numeric trade amount input uses a closely related `28px` / `700` / `1.15` / `-0.025em` treatment.
- **Title** (`700`, `15px` panel titles / `15.5px` brand wordmark, `1.3` line-height, `-0.015em` to `-0.02em` tracking): Card headings (`Posición del Inversor`, `Contratos en Stellar Testnet`, `Eventos On-Chain Recientes`) and topbar brand identity.
- **Body** (`400` base / `500–600` interactive rows, `14.5px` document root / `13.5px` navigation, tabs, and breakdown rows, `1.5` line-height): Default copy, transaction notices (`13px`), breakdown key-value rows, and contract/event headlines (`13px–13.5px`).
- **Label** (`500–600`, `12.5px` KPI/admin labels & status strips / `12px` sub-captions, timestamps, and chart controls, `1.4` line-height): Field metadata, helper copy, simulator labels, and chart captions.
- **Mono** (`500`, `11.5px` code chips, contract IDs, and ledger tags / `12.5px` wallet address and footer copy triggers, `1.4` line-height, tabular numerals): Strictly technical identifiers (`get_position()`, `try_deposit()`, `#[contractclient]`, `Soroban v25`, contract hashes, and ledger `#` numbers).

### Named Rules
**The Tabular Lock Rule.** Apply `font-variant-numeric: tabular-nums` to every balance, share count, percentage, price, input field, SVG chart annotation, and ledger number so live Testnet refreshes and simulator switches never jitter horizontally.

**The Mono Boundary Rule.** Reserve `JetBrains Mono` strictly for machine-readable protocol artifacts (Stellar addresses, contract IDs, Soroban functions, Rust attributes, ledger numbers, and runtime versions). Never use monospace for section headings, card titles, or narrative explanations.

## Layout

All workspace content lives inside a centered `1240px` maximum-width column with `24px` horizontal gutters on desktop (`14px` on mobile) and a vertical stack rhythm of `18px` (`padding: 20px 24px 56px` on `<main>`).

- **Top Navigation Bar:** Full-bleed sticky header (`position: sticky; top: 0; z-index: 30`) with `11px 24px` inner padding, `1px` bottom hairline, and three horizontal zones (brand + badges left, anchor links center, refresh + wallet controls right).
- **Unified KPI Strip:** Single rounded container subdivided into `4` equal `minmax(0, 1fr)` cells by internal `1px` vertical hairlines (`18px 22px` cell padding), avoiding four disconnected floating cards.
- **Asymmetric Operational Workspace:** Two-column grid (`minmax(0, 1.45fr) minmax(0, 1fr)`, roughly `60 / 40`, `18px` gap, `align-items: stretch`) pairing the read-and-simulate Position & Yield Curve panel on the left with the action-and-admin Trade panel on the right.
- **Compact Transparency Strip:** Full-width single-row bar (`12px 20px` padding) beneath the workspace anchoring clickable Vault/Investor contract IDs on the left and the latest live Soroban event on the right.
- **Lower Verification Grid:** Symmetric `2`-column grid (`minmax(0, 1fr) minmax(0, 1fr)`, `18px` gap) presenting the full Contract Registry alongside the On-Chain Event Feed.
- **Responsive Breakpoints:**
  - **Tablet (`≤1020px`):** Center navigation links hide; the 4-column KPI strip folds cleanly into a `2×2` grid with internal cross hairlines; both the `60 / 40` workspace grid and `50 / 50` details grid stack to a single column.
  - **Mobile (`≤600px`):** Outer horizontal padding tightens to `14px` (`16px` inside cards); secondary topbar network badges hide to protect single-row header balance; KPI values scale to `19px` and the position hero scales to `28px`; desktop SVG chart text labels hide while the 3-column HTML stage strip expands into compact recessed cards displaying live prices directly; admin controls switch to a 2-column grid with a full-width yield input spanning the top row.

## Elevation & Depth

This system uses **zero drop shadows** (`box-shadow` is never applied). Depth and hierarchy come strictly from flat luminance layering, recessed wells, and `1px` structural hairlines:

1. **Ground (`#080a0e`):** Deepest obsidian canvas framing the entire application.
2. **Recessed Inset (`#090c11`):** Slightly recessed wells carved inside panels for interactive inputs, tab rails, simulator chips, and preset buttons.
3. **Slate Surface (`#0f1218`):** Primary flat cards, unified KPI strip, and status bars framed by `1px solid #1c212b`.
4. **Elevated Slate (`#151922`) & Hover Slate (`#1b202b`):** Secondary interactive buttons, code chips, and selected control states.

The sticky top bar is the sole translucent surface (`rgba(8, 10, 14, 0.9)` with `backdrop-filter: blur(10px)`), preserving scroll context without adding shadows. Keyboard focus uses an explicit `2px solid rgba(255, 255, 255, 0.78)` ring with `2px` offset (`rgba(255, 255, 255, 0.72)` on `:focus-within` input containers).

### Named Rules
**The Flat Hairline Rule.** Surfaces stay completely flat with zero drop shadows or neon glows. Separate tiers using `1px` borders (`#1c212b` at rest, `#2b3240` on emphasis/hover) and controlled dark-slate luminance steps.

**The Recessed Well Rule.** Interactive entry containers (amount inputs, segmented tab rails, quick presets, and simulator chips) sit darker (`#090c11`) than the card holding them (`#0f1218`) so editable zones read immediately as carved slots.

## Shapes

Corners follow a disciplined, tightly stepped geometric radius scale calibrated to container scale—never overly bulbous pills on rectangular controls, and never raw `0px` brutalist edges:

- **Micro Metadata & Mini Actions (`5px`):** Topbar network badges, Soroban code chips, CLI copy trigger, and Explorer/Lab mini links.
- **Compact Interactive Controls (`6px`):** Profit pills, simulator chips, quick-amount presets, active segmented tab face, chart stage buttons, and account inspector input.
- **Standard Controls & Notices (`7px`):** Primary/secondary/icon/amber buttons, wallet address pill, notice banners, and admin yield input wrapper.
- **Composite Sub-Containers (`8px`–`9px`):** Segmented tab rail, transaction preview summary box, and full-width submit CTA (`8px`); primary numeric amount input well (`9px`).
- **Primary Structural Containers (`11px`):** Outer panels, unified 4-column KPI strip, and transparency status strip.
- **Indicators (`50%` / `999px`):** `6px` circular live/paused status dots (`50%`) and utility pill token (`999px`).

Surfaces avoid gradients altogether; the single permitted gradient in the system is the vertical `16% → 0%` emerald area wash strictly underneath the realized segment (`Depósito → Actual`) of the Yield Curve SVG. The brand emblem uses a crisp nested geometric hexagon (`24×24` SVG in a `28×28` slot) with a white outer perimeter, emerald inner vault chamber, and centered white core dot.

## Components

Interactive controls share a restrained, immediate feel: crisp `1px` borders, `140ms ease` color/border transitions (`120ms ease` transform), explicit `:focus-visible` white focus rings, and `0.45` opacity when disabled.

### Buttons
- **Shape:** Subtle rounded rectangle (`7px` radius; `8px` on full-width primary submit).
- **Primary:** Pure White (`#ffffff`) fill with Obsidian Ground (`#080a0e`) bold text (`700`), `7px 13px` padding (`12px 16px` full-width at `14px` font size). Shifts to Pure White Hover (`#e6eaf0`) on hover.
- **Secondary:** Elevated Slate (`#151922`) fill, Crisp Ink (`#f5f7fa`) semibold text (`600`), `1px solid #2b3240` border. Hover lightens fill to Hover Slate (`#1b202b`) with a slightly brighter border.
- **Icon:** `34px × 34px` square on Slate Surface (`#0f1218`) with `1px solid #1c212b` border and Cool Slate Ink (`#a4aebc`) `15px` vector icon; elevates to `#151922` and Crisp Ink on hover.
- **Amber (Testnet Friendbot):** Pause Amber Tint (`rgba(245, 158, 11, 0.12)`) fill, `#fbbf24` text, `1px solid rgba(245, 158, 11, 0.34)` border; intensifies tint to `0.20` opacity on hover.

### Chips & Status Pills
- **Meta & Code Chips:** Compact `5px`-radius tags (`3px 8px` on Slate Surface for network/runtime pills with `6px` status dot; `2px 8px` on Elevated Slate in `11.5px` `JetBrains Mono` for Soroban symbols like `get_position()` and `#[contractclient]`).
- **Profit Pill:** `6px`-radius inline badge (`3px 9px`) using Yield Emerald Tint (`rgba(34, 197, 94, 0.12)`), `1px solid rgba(34, 197, 94, 0.25)` border, and Yield Emerald Bright (`#4ade80`) tabular text; falls back to Elevated Slate neutral styling when profit is `≤ 0`.
- **Simulator & Amount Preset Chips:** Recessed Inset (`#090c11`) fill, `1px solid #1c212b` border, `6px` radius (`5px 10px` simulator chips; `7px 6px` 4-column preset grid). Active simulator chip shifts to Elevated Slate (`#151922`) with Crisp Ink and a `1px solid #e2e8f0` active border.

### Cards / Containers
- **Corner Style:** `11px` radius across outer panels, the unified KPI strip, and the transparency status strip; `8px` radius for the internal transaction preview summary box (`#131720` fill).
- **Background & Border:** Flat Slate Surface (`#0f1218`) framed by `1px solid #1c212b`, zero drop shadow.
- **Internal Structure:** Panel headers use `16px 22px 14px` padding; panel bodies use `0 22px 18px` (`18px 22px` on trade panels); internal tables and feeds use `1px solid #1c212b` horizontal hairlines with no double borders.
- **Notice / Status Banners:** Full-width `7px`-radius flex rows (`10px 14px` padding) tinted in semantic ok (emerald), warn (amber), or err (coral) fills with matching `~30–34%` border opacity and an inline dismiss button.

### Inputs / Fields
- **Primary Amount Well:** Recessed Inset (`#090c11`) container, `9px` radius, `1px solid #1c212b` border, `14px 16px 12px` padding. Houses a borderless `28px` bold tabular numeric input alongside a right-aligned `13.5px` unit label (`XLM` / `SHARES`) and a `12px` muted availability caption underneath.
- **Segmented Mode Switch:** Recessed Inset (`#090c11`) 2-column rail (`8px` radius, `3px` inner padding, `1px solid #1c212b`). Inactive tab stays transparent with Cool Slate Ink; active tab fills Pure White (`#ffffff`) with Obsidian Ground bold ink and `6px` radius.
- **Compact Inputs (Admin Yield & Account Inspector):** `7px`-radius recessed admin wrapper (`0 10px` padding, `13.5px` tabular input + muted `XLM` unit) and `6px`-radius Slate Surface monospace address input inside an inset toggleable inspector bar.
- **Focus Treatment:** Composite input wrappers use `:focus-within` to step the border to `#2b3240` and show a `2px solid rgba(255, 255, 255, 0.72)` outer ring (`2px` offset) while clearing inner native outlines.

### Navigation
- **Top Bar:** Sticky full-width translucent Obsidian bar (`rgba(8, 10, 14, 0.9)`, `backdrop-filter: blur(10px)`), `1px` subtle bottom border. Left zone anchors the geometric vault SVG mark, `15.5px` bold `Bóveda Pura Vida` title, and `Testnet` / `Soroban v25` pills; center zone holds `13.5px` Cool Slate Ink anchor links (`22px` gap) that brighten to Crisp Ink on hover; right zone pairs the `34px` Refresh icon button with either the Pure White `Conectar Wallet` CTA or a `7px`-radius Slate Surface wallet pill (`G…` mono address `·` tabular XLM balance) plus Disconnect icon button.
- **Mobile Treatment:** Center anchor links collapse at `≤1020px`; brand status badges collapse at `≤600px` so the logo and wallet CTA remain cleanly aligned on one row.

### Interactive Yield Curve
A custom responsive SVG + HTML hybrid component (`YieldCurveChart.tsx`) visualizing the three-stage share-price progression (`1.0000 Depósito → Actual → Simulado`).
- **Visual Encoding:** `560×152` SVG viewBox with three subtle horizontal gridlines, a `2px` solid crisp-white realized line (`Depósito → Actual`) above a subtle vertical emerald gradient wash (`16% → 0%`), and a `2px` dashed emerald (`stroke-dasharray="3 4"`) projected line (`Actual → Simulado`). Nodes differentiate state: muted/white dot at `Depósito`, white dot inside a translucent emerald halo at `Actual`, and hollow Slate Surface node with `2px` emerald stroke at `Simulado`.
- **Motion:** Line coordinates, area fill, and node radii transition over `320ms cubic-bezier(0.16, 1, 0.3, 1)` when simulator presets or stage focus change, honoring `@media (prefers-reduced-motion: reduce)` by disabling transitions completely.
- **Interactive Stage Strip:** Three focusable/clickable HTML buttons beneath the SVG (`Depósito`, `Actual`, `Simulado (+N)`) synchronize stage focus and update a live tabular caption showing the exact position value and emerald gain delta. Below `600px`, SVG desktop text labels hide and each stage button becomes a recessed card surfacing its price directly so annotations never shrink below legibility.

## Do's and Don'ts

### Do:
- **Do** preserve the flat three-tier dark surface hierarchy (`#080a0e` ground, `#0f1218` surface, `#090c11` recessed inset) separated by crisp `1px` hairlines (`#1c212b` / `#2b3240`).
- **Do** use Pure White (`#ffffff`) with Obsidian Ground (`#080a0e`) ink for primary calls to action and active segmented tabs so interactive actions stay visually distinct from yield state.
- **Do** reserve Yield Emerald (`#22c55e` / `#4ade80`) strictly for live network status, realized profit, accrued yield metrics, and simulated `accrue()` projections.
- **Do** apply `font-variant-numeric: tabular-nums` to all numeric balances, share prices, percentages, inputs, chart readouts, and ledger numbers.
- **Do** confine `JetBrains Mono` to addresses, contract IDs, Soroban function signatures, Rust attributes, ledger numbers, and runtime badges while keeping UI copy and headings in `Manrope`.
- **Do** pair SVG chart annotations with responsive HTML stage controls so narrow mobile screens keep every price readout legible without shrinking SVG text.
- **Do** respect `@media (prefers-reduced-motion: reduce)` on all chart and state animations and preserve visible `2px` white `:focus-visible` / `:focus-within` rings on every interactive element.

### Don't:
- **Don't** add drop shadows (`box-shadow`), glowing neon card borders, or multi-color marketing gradients to panels or buttons.
- **Don't** color primary buttons, navigation tabs, or neutral chrome in emerald—green loses its financial meaning if it stops signaling positive yield.
- **Don't** break the unified 4-column hairline KPI strip into disconnected floating cards with inconsistent padding or radii.
- **Don't** use warm parchment/cream palettes, retro paper textures, or generic retail crypto aesthetics that contradict the obsidian clearinghouse identity.
- **Don't** drop supporting metadata or chart axis labels below WCAG AA (`4.5:1`) contrast against `#0f1218` or `#090c11`.
- **Don't** use monospace fonts for prose headings, marketing taglines, or body descriptions.
