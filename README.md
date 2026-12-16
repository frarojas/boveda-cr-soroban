# Bóveda Pura Vida · Vault DeFi + Contrato Inversor en Stellar Soroban

[![Soroban Contract Tests](https://github.com/frarojas/boveda-cr-soroban/actions/workflows/contract-tests.yml/badge.svg)](https://github.com/frarojas/boveda-cr-soroban/actions/workflows/contract-tests.yml)
[![Deploy GitHub Pages](https://github.com/frarojas/boveda-cr-soroban/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/frarojas/boveda-cr-soroban/actions/workflows/deploy-pages.yml)
![Automated Tests](https://img.shields.io/badge/tests-170%20passing%20(90%20Rust%20%2B%2080%20TS)-28b873)
![Network](https://img.shields.io/badge/Stellar%20Soroban-Testnet%20Live-101318)

Aplicación DeFi completa en **Stellar Soroban Testnet** compuesta por **dos contratos inteligentes que interactúan entre sí** y una interfaz web en vivo lista para probar **en 1 clic sin instalar wallet**:

1. **Vault (`boveda-vault`):** Bóveda de rendimiento basada en *shares* respaldada al 100% por **Native XLM SAC**. Permite `deposit`, `withdraw`, consultar `shares_of`, ver el `price_per_share` y ejecutar la función administrativa `accrue(yield_amount)` que inyecta rendimiento real en XLM y eleva el precio por share.
2. **Contrato Inversor (`boveda-investor`):** Se conecta al Vault usando `#[contractclient(name = "VaultClient")]` para invertir (`invest`), retirar (`withdraw`) y leer la posición en tiempo real (`get_position`), manejando todos los errores cross-contract con `try_*` (`try_deposit`, `try_withdraw`, `try_get_vault_state`, `try_convert_to_assets`, `try_price_per_share`).

**Demo en vivo (GitHub Pages):** https://frarojas.github.io/boveda-cr-soroban/

![Bóveda Pura Vida — Mesa de rendimiento y trazador cross-contract en Stellar Soroban Testnet](./docs/preview.png)

---

## Qué hace diferente a esta submission

- **Prueba instantánea en Testnet en 1 clic (`Probar sin wallet`):** Genera una cuenta efímera local (`Keypair.random()`), la fondea automáticamente con **Friendbot** y permite firmar `invest()` y `withdraw()` reales en Stellar Testnet sin tener Freighter instalado. También soporta wallets reales vía `@creit.tech/stellar-wallets-kit`.
- **Verificación de solvencia on-chain en vivo:** La mesa consulta directamente `balance(VAULT_CONTRACT_ID)` en el contrato **Native XLM SAC** y lo cruza contra `vault.total_assets`, mostrando el respaldo real (`100.0% en XLM SAC`) bajo *Activos en bóveda*.
- **Trazador cross-contract + verificador interactivo de `try_*` + Telemetría Soroban RPC en vivo:** Sin gastar gas, cualquier evaluador puede disparar tres simulaciones reales contra Soroban Testnet RPC (**`Monto 0`**, **`Retiro excedido`**, **`accrue sin admin`**), inspeccionar en vivo el **ledger, fee en XLM, instrucciones de CPU y footprint `R/W`** devueltos por `simulateTransaction()`, y abrir el JSON real de `get_vault_state()` y `get_position()` desde **`Ver RPC`**.
- **Curva histórica + simulador de `accrue()`, Proyección APY y Equidad entre 2 inversores:** Incluye pestaña dedicada que demuestra con aritmética exacta por qué un segundo inversor que entra tras `accrue(5)` a `1.05 XLM/share` recibe `95.2381 shares` sin diluir al inversor inicial.
- **Guía interactiva para el jurado (`Guía · 0/3`) + auditoría CLI en 1 comando (`pnpm verify:testnet`):** Permite completar todo el flujo de evaluación en menos de 45 segundos en la web o auditar solvencia SAC y errores `try_*` desde consola contra Testnet en 3 segundos.

---

## Arquitectura Cross-Contract

```text
Usuario (Wallet Freighter o Cuenta Efímera Testnet)
   │
   │  invest(user, 100 XLM) / withdraw(user, shares) / get_position(user)
   ▼
┌──────────────────────────────────────────────────────────┐
│  BovedaInvestorContract (boveda-investor)                │
│  · #[contractclient(name = "VaultClient")]               │
│  · env.authorize_as_current_contract(...)                │
│  · Manejo de errores con try_deposit / try_withdraw      │
└──────────────────────────┬───────────────────────────────┘
                           │ cross-contract
                           ▼
┌──────────────────────────────────────────────────────────┐
│  BovedaVaultContract (boveda-vault)                      │
│  · deposit / withdraw / shares_of / price_per_share      │
│  · accrue(yield_amount)  ← solo Admin (require_auth)     │
│  · set_paused(bool)      ← solo Admin                    │
└──────────────────────────┬───────────────────────────────┘
                           │ token::Client
                           ▼
                Native XLM SAC (Testnet)
```

### Ejemplo verificado en cadena (Testnet)

1. El usuario invierte **`100 XLM`** mediante `BovedaInvestorContract::invest`.
2. Recibe **`100.00 shares`** a un precio inicial de **`1.0000 XLM/share`**.
3. El administrador ejecuta **`vault.accrue(5 XLM)`** (`50_000_000` stroops).
4. El precio por share sube a **`1.0500 XLM/share`** y `investor.get_position(user)` muestra que la posición vale **`105.00 XLM`** (**`+5.00 XLM`** de ganancia neta).

---

## Decisiones de Ingeniería & Seguridad Soroban

- **Autorización cross-contract segura (`authorize_as_current_contract`):** El Contrato Inversor recibe primero los XLM del usuario y autoriza con alcance exacto la sub-invocación `token.transfer(investor -> vault, amount)` hacia el Vault, evitando aprobaciones abiertas o delegaciones innecesarias.
- **Rendimiento respaldado con XLM reales (cero inflación contable):** `accrue(yield_amount)` exige `admin.require_auth()` y transfiere XLM reales desde el admin al Vault vía SAC, manteniendo el invariante estricto `token.balance(vault) == total_assets`.
- **Retiros siempre abiertos ante pausa de emergencia:** `set_paused(true)` bloquea únicamente nuevos depósitos (`VaultError::VaultPaused`, capturado por `try_deposit` con reversión atómica), garantizando que los usuarios siempre puedan retirar sus fondos.
- **Protección contra polvo y pérdida de TTL:** Se bloquean depósitos que acuñarían `0` shares (`VaultError::ZeroSharesMinted`) y cada operación extiende los TTL tanto del almacenamiento `instance` como del `persistent` por usuario.

### Presupuesto de Recursos Soroban (medido con `env.cost_estimate().budget()`)

| Operación | Flujo | CPU (instrucciones) | % Límite (100M) | Memoria (RAM) | % Límite (40 MiB) |
|---|---|---:|---:|---:|---:|
| **`investor.invest()`** | Cross-contract `Investor → Vault → XLM SAC` | `804,277` | `0.80%` | `235.6 KB` | `0.56%` |
| **`investor.withdraw()`** | Cross-contract `Investor → Vault → XLM SAC` | `788,736` | `0.79%` | `225.7 KB` | `0.54%` |
| **`vault.accrue()`** | Admin `require_auth` → Vault → XLM SAC | `435,270` | `0.44%` | `132.0 KB` | `0.31%` |
| **`investor.get_position()`** | Lectura cross-contract `Investor → Vault` | `389,716` | `0.39%` | `107.4 KB` | `0.26%` |

*(Verificado automáticamente en cada corrida de CI mediante `test_soroban_resource_budget_cross_contract_operations`.)*

---

## Direcciones de Contratos (Stellar Testnet)

| Recurso | Dirección / ID | Explorador |
|---|---|---|
| **Vault (`BovedaVaultContract`)** | `CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ) · [Stellar Lab](https://lab.stellar.org/r/testnet/contract/CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ) |
| **Inversor (`BovedaInvestorContract`)** | `CD3WCUSJN5TU5KZUXFNOZ6BMTZRDNA45CMMJV2ZJBP4ZTFC3XVMYO7VL` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CD3WCUSJN5TU5KZUXFNOZ6BMTZRDNA45CMMJV2ZJBP4ZTFC3XVMYO7VL) · [Stellar Lab](https://lab.stellar.org/r/testnet/contract/CD3WCUSJN5TU5KZUXFNOZ6BMTZRDNA45CMMJV2ZJBP4ZTFC3XVMYO7VL) |
| **Token Nativo XLM (SAC)** | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC) |
| **Cuenta Admin del Vault** | `GCJLYYUL76PUNEYTUMAQHDUHZQEVGUDODZVDE2H6ZFN3KWH4OCUQ5UKS` | [Stellar Expert](https://stellar.expert/explorer/testnet/account/GCJLYYUL76PUNEYTUMAQHDUHZQEVGUDODZVDE2H6ZFN3KWH4OCUQ5UKS) |

### Transacciones de verificación en vivo

- **Deploy Vault:** [`9011b166...73c335`](https://stellar.expert/explorer/testnet/tx/9011b166609cbfb9976bfaf21eb6b37254bcf9388f34cc37c64fb7af5373c335)
- **Deploy Inversor:** [`aff81bc7...4c71ba8`](https://stellar.expert/explorer/testnet/tx/aff81bc71dfd6dac65d2439a8a5ae99c969687f6d51fc6253834a97ac4c71ba8)
- **Inversión inicial (`100 XLM -> 100 shares @ 1.0000`):** [`8846ee81...890df7`](https://stellar.expert/explorer/testnet/tx/8846ee818c32fae6ff1974a8236c4f5f175cf6ef4e2436597b02309413890df7)
- **Rendimiento `accrue(5 XLM)` (`precio -> 1.0500`, `posición -> 105 XLM`):** [`501ac033...8a97d2b`](https://stellar.expert/explorer/testnet/tx/501ac033253fd1312578fda7989926591c286230e787b9759e7b2b7938a97d2b)

---

## Cómo correr el proyecto localmente

### Requisitos previos

- **Rust** (`stable` + target `wasm32v1-none`)
- **Stellar CLI** (`stellar` v25+)
- **Node.js 22+** y **pnpm 9+**

### 1. Ejecutar tests de los contratos (Rust / Soroban)

```bash
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

Incluye **170 pruebas automatizadas en total** (**90 pruebas en Rust**: `48` en `contracts/vault/src/test.rs` y `42` en `contracts/investor/src/test.rs`, más **80 pruebas en TypeScript** en `frontend/tests/`):
- **Fuzzing determinista de invariantes y solvencia 1:1:** 80 pasos multi-usuario en `boveda-vault` y 60 pasos cross-contract mixtos (usuarios vía `BovedaInvestor` + usuarios directos en `BovedaVault` + dos contratos inversores compartiendo el mismo Vault) verificando `token.balance(vault) == total_assets`, `token.balance(investor) == 0` y conservación exacta de shares en cada paso.
- **Resiliencia DeFi, Equidad Multi-Inversor y Presupuesto Soroban:** inmunidad ante donaciones directas al Vault, montos ballena (`100M XLM`), stroops impares, `1 stroop`, saltos largos de TTL (`+100,000` ledgers), bordes exactos de APY (`1d`, `15d`, `365d`, tope `500%`), equidad sin dilución entre 2 inversores, profiling de presupuesto CPU/RAM (`env.cost_estimate()`), verificación de `env.auths()` y mocks dedicados para `VaultDepositFailed`, `VaultWithdrawFailed` y `VaultReadFailed` con reversión atómica.
- **Frontend & SDK:** verificación criptográfica Ed25519 real del firmante efímero XDR, mocks de Horizon/Friendbot, extracción de telemetría Soroban RPC (ledger, fee, CPU, footprint `R/W`), inspección JSON en vivo, equidad multi-inversor, decodificación pura de los 6 eventos Soroban, exportación JSON auditable, solvencia SAC en `BigInt`, proyección APY (`30d / 90d / 1 año`) y validación pre-vuelo de órdenes.

### 2. Compilar Wasm de ambos contratos

```bash
stellar contract build
```

### 3. Probar interacción directa en Testnet con Stellar CLI

```bash
# Invertir 100 XLM (100 * 10^7 = 1000000000 stroops)
stellar contract invoke \
  --id CD3WCUSJN5TU5KZUXFNOZ6BMTZRDNA45CMMJV2ZJBP4ZTFC3XVMYO7VL \
  --source <TU_IDENTIDAD_TESTNET> \
  --network testnet \
  -- invest \
  --user <TU_DIRECCION_G> \
  --amount 1000000000

# Simular rendimiento de +5 XLM (solo cuenta admin)
stellar contract invoke \
  --id CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ \
  --source <ADMIN_IDENTIDAD> \
  --network testnet \
  -- accrue \
  --yield_amount 50000000

# Consultar posición actual (shares, valor actual, ganancia, precio/share y APY)
stellar contract invoke \
  --id CD3WCUSJN5TU5KZUXFNOZ6BMTZRDNA45CMMJV2ZJBP4ZTFC3XVMYO7VL \
  --source <TU_IDENTIDAD_TESTNET> \
  --network testnet \
  -- get_position \
  --user <TU_DIRECCION_G>
```

### 4. Auditar contratos en vivo en Testnet en 1 comando

```bash
cd frontend
pnpm install
pnpm verify:testnet
```

Verifica automáticamente contra Soroban Testnet RPC (sin gastar gas): estado vivo de ambos contratos, solvencia 1:1 contra el SAC nativo de XLM, consistencia de `investor.get_position()`, y las tres simulaciones de errores `try_*` / `admin.require_auth()`.

### 5. Correr la interfaz web (React + Vite)

```bash
cd frontend
pnpm test
pnpm dev
```

Abrí `http://localhost:5173`, hacé clic en **`Probar sin wallet`** (o conectá Freighter en Testnet) y probá invertir, arrastrar el simulador en vivo de `accrue()`, verificar los tres errores `try_*` en RPC o auditar los eventos on-chain con **Auto 20s**.

---

## Guión para el video demo de 60 segundos

Usá este guión exacto con los botones actuales de la interfaz para mostrar el flujo completo en 1 minuto sin cortes:

- **0:00 – 0:12 · Apertura y estado en vivo en Testnet:**
  Abrí https://frarojas.github.io/boveda-cr-soroban/. Señalá **Tu posición en la bóveda**, **Precio por share**, **APY estimado**, la solvencia **`100.0% en XLM SAC`** y la barra cross-contract inferior (`Cuenta → BovedaInvestor → authorize_as_current_contract + try_* → BovedaVault + XLM SAC`).
  > *"Esto es Bóveda Pura Vida: un Vault DeFi en XLM y un Contrato Inversor conectados cross-contract con `#[contractclient]` y `try_*` en Stellar Soroban Testnet."*
- **0:12 – 0:28 · Paso 1 — Invertir vía `BovedaInvestorContract`:**
  Conectá tu wallet Testnet (o hacé clic en **`Probar sin wallet`** para crear y fondear una cuenta efímera en 1 clic). En la pestaña **`Invertir`**, dejá **`100.00 XLM`** y presioná **`Invertir 100.00 XLM`**. Mostrá el aviso verde con el enlace a la transacción y las **shares acreditadas** actualizadas.
  > *"Invierto 100 XLM pasando por el Contrato Inversor, que autoriza el transfer y ejecuta `try_deposit()` en el Vault. Ya tenemos nuestras shares acreditadas on-chain."*
- **0:28 – 0:46 · Paso 2 — Ejecutar `accrue(5)` (solo Admin) y ver subir la posición:**
  En la sección **`Distribuir rendimiento`**, hacé clic en **`Ejecutar accrue`** (si estás con la cuenta admin) o en **`Copiar accrue CLI`** para ejecutarlo desde tu terminal. Con **`Auto 20s`** activo (o al presionar actualizar), mostrá el pulso verde del salto de **`Precio por share`**, el banner de rendimiento detectado, el nuevo valor de **Tu posición en la bóveda** y el nuevo evento `accrue(+5.00 XLM)` en **`Actividad reciente en cadena`**.
  > *"Ahora el admin ejecuta `accrue(5)` inyectando 5 XLM reales al Vault sin emitir nuevas shares. La interfaz detecta el salto en el precio por share y nuestra posición sube al instante."*
- **0:46 – 1:00 · Paso 3 — Prueba en vivo de `try_*` y cierre:**
  Hacé clic en **`Retiro excedido`** (o **`accrue sin admin`**) en **`Probar captura en RPC`** para mostrar en pantalla el error capturado en tiempo real contra Soroban Testnet RPC sin gastar gas, y cerrá mostrando los links de Stellar Expert en **`Contratos desplegados en Testnet`**.
  > *"Además validamos el manejo de errores `try_*` directo contra el RPC de Testnet con telemetría real de Soroban y mantenemos 170 tests automatizados en verde. ¡Pura vida!"*

---

## Estructura del repositorio

```text
boveda-cr-soroban/
├── Cargo.toml
├── docs/
│   └── preview.png      # Captura HD en vivo de la interfaz en Stellar Testnet
├── contracts/
│   ├── vault/           # Contrato Vault (deposit, withdraw, accrue, shares_of, price_per_share)
│   └── investor/        # Contrato Inversor (#[contractclient] + try_* + get_position)
├── frontend/            # Interfaz web React + TypeScript + Stellar Wallets Kit + Cuenta Efímera
│   ├── public/          # og-preview.png + favicon.svg
│   ├── src/
│   └── tests/           # 68 pruebas unitarias TypeScript (node:test)
└── .github/workflows/   # CI de contratos Rust + tests/build/deploy en GitHub Pages
```
