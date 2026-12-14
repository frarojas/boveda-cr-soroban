---
version: 1
slug: "frontend-src-app-tsx"
primary_target: "frontend/src/App.tsx"
related_targets: ["frontend/src/styles/treasury.css"]
---

# Surface Brief — Bóveda Pura Vida Main App

- **Scope:** Primary single-page DeFi Vault & Cross-Contract Investor workspace (`frontend/src/App.tsx`, `frontend/src/styles/treasury.css`, `frontend/src/components/YieldCurveChart.tsx`).
- **Visitor Mode:** `Operate` (stellar Soroban bootcamp reviewers and Testnet users investing XLM, running admin `accrue()`, inspecting positions, and verifying on-chain events).
- **Approved Comp:** `.impeccable/mocks/decision/r2-canon.png`

## Direction contract

**THESIS:** Bóveda Pura Vida owns the live cross-contract yield jump (`1.0000 → 1.0500 → proyectado`) as an interactive dark-mode fintech workstation at Linear/Mercury/Morpho craft level, refusing both warm cream/green AI templates and retro print costumes.

**OWN-WORLD:** Deep neutral obsidian-slate ground (`#080a0e`), elevated flat cards (`#0f1218`) framed by razor-sharp `1px` borders (`#1d222c`), recessed inset controls (`#090c11`), pure crisp white ink (`#f8fafc`) and pure-white primary CTAs (`#ffffff` with `#080a0e` ink), neutral cool-slate labels (`#8b95a5`), and emerald (`#22c55e`) reserved strictly for positive yield, profit deltas, and the dashed `accrue()` projection segment. Typography pairs `Manrope` for UI/headings with `JetBrains Mono` strictly for tabular numbers, addresses, and contract symbols.

**STORY:** Within 3 seconds the visitor sees live Testnet vault rates (`1.0500 XLM/share`, `60.00% APY`, `105.00 XLM TVL`, `+5.00 XLM` accrued), understands their current position (`105.00 XLM`, `+5.00%`) directly tied to the interactive `Depósito → Actual → Simulado` yield curve, tests projected `accrue()` impacts live on the chart, invests/withdraws via `BovedaInvestorContract` (`try_deposit`/`try_withdraw`), or triggers admin `accrue()` / CLI copy and audits live Soroban events.

**FIRST VIEWPORT:** Full-width 58px top bar (geometric vault mark, `Bóveda Pura Vida`, Testnet + Soroban v25 badges, section anchors, Refresh icon button, and wallet pill with balance); unified 4-column hairline-divided KPI bar (`Precio por Share`, `APY Estimado`, `TVL en Bóveda`, `Rendimiento Acumulado`); 60/40 asymmetric workspace with Left Card (`Posición del Inversor` + `get_position()` pill, `105.00 XLM` + `+5.00 XLM (+5.00%)` pill, live interactive SVG Yield Curve with solid white→emerald actual line and dashed emerald simulated projection, inline `+1 / +5 / +10 / +25 XLM` simulator chips, and 4 hairline breakdown rows) and Right Card (pure-white active `Invertir XLM` / `Retirar Shares` segmented switch, recessed `100.00 XLM` input with `Disponible`, 4 quick buttons `10 / 50 / 100 / Máx`, recessed preview block, full-width pure-white `Invertir en la Bóveda` primary CTA, and compact `Controles de Simulación / Admin` row below); compact transparency footer strip showing Vault & Investor Contract IDs and latest on-chain event right at the bottom edge of 1440×900, expanding cleanly into the full contract registry & event ledger on scroll.

**FORM:** Fintech Sobrio (Canon benchmarked against Linear, Mercury Dark, and Morpho), position: canon, seed:865c57c76f194e37.

**FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
