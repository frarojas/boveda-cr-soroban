# Bóveda Pura Vida · Vault DeFi + Contrato Inversor en Stellar Soroban

Aplicación DeFi completa en **Stellar Soroban Testnet** compuesta por **dos contratos inteligentes que interactúan entre sí**:

1. **Vault (`boveda-vault`):** Bóveda de rendimiento basada en *shares* respaldada por **Native XLM SAC**. Permite `deposit`, `withdraw`, consultar `shares_of`, ver el `price_per_share` y ejecutar la función administrativa `accrue(yield_amount)` que inyecta rendimiento real en XLM y eleva el precio por share.
2. **Contrato Inversor (`boveda-investor`):** Se conecta al Vault usando `#[contractclient(name = "VaultClient")]` para invertir (`invest`), retirar (`withdraw`) y leer la posición en tiempo real (`get_position`), manejando todos los errores cross-contract con `try_*` (`try_deposit`, `try_withdraw`, `try_get_vault_state`, `try_convert_to_assets`, `try_price_per_share`).

**Demo en vivo (GitHub Pages):** https://frarojas.github.io/boveda-cr-soroban/

---

## Arquitectura Cross-Contract

```text
Usuario (Wallet Testnet)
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
cargo test
```

Incluye **32 pruebas automatizadas en Rust** (`18` en `contracts/vault/src/test.rs` y `14` en `contracts/investor/src/test.rs`), más **23 pruebas unitarias en el frontend** (**55 tests en total**):
- Flujo completo: invertir `100` → `100` shares a `1.00` → `accrue(5)` → precio sube a `1.05` y posición vale `105` → retiros parciales y totales con solvencia exacta (`token.balance(vault) == total_assets`).
- Múltiples ciclos de `accrue()`, redondeo de stroops impares, vaciado y reinicio limpio del Vault, y stress test de 5 usuarios intercalados.
- Seguridad y fallos controlados: `accrue`, `set_paused`, `deposit`, `withdraw` e `invest` rechazados sin firma real (`require_auth`), depósito polvo (`ZeroSharesMinted`), `VaultPaused` capturado vía `try_deposit` con reversión atómica, `VaultReadFailed` real ante un contrato incompatible, y retiros activos incluso cuando el Vault está pausado.
- Eventos `#[contractevent]` verificados por contrato, tope y anualización calendario de APY (`1 día`, `30 días`, `365 días`, techo `500%`).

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

### 4. Correr la interfaz web (React + Vite)

```bash
cd frontend
pnpm install
pnpm test
pnpm dev
```

Abrí `http://localhost:5173`, conectá Freighter (u otra wallet en Stellar Testnet) y probá invertir, arrastrar el simulador en vivo de `accrue()` sobre la curva histórica, retirar o auditar los eventos on-chain con auto-actualización cada 20 segundos.

---

## Guión para el video demo de 60 segundos

Usá este guión exacto al grabar tu pantalla para mostrar todo el flujo en 1 minuto sin cortes:

- **0:00 – 0:12 · Presentación y estado inicial:**
  Abrí https://frarojas.github.io/boveda-cr-soroban/. Mostrá la barra superior de KPIs: **Precio por Share**, **APY Estimado**, **TVL** y **Rendimiento Acumulado**, más los dos Contract IDs en Testnet (Vault e Inversor).
  > *"Hola, esto es Bóveda Pura Vida: un Vault DeFi y un Contrato Inversor conectados cross-contract con `#[contractclient]` y `try_` en Stellar Soroban Testnet."*
- **0:12 – 0:30 · Paso 1 — Invertir vía Contrato Inversor:**
  Conectá tu wallet Testnet (Freighter), ingresá **`100 XLM`** en la pestaña **Invertir XLM** y hacé clic en **Invertir en la Bóveda**. Firmá la transacción. Mostrá que aparece el aviso verde con el hash de Testnet y cómo sube tu saldo de **Shares acreditadas** y el **Valor actual de la posición**.
  > *"Aquí invierto 100 XLM pasando por el Contrato Inversor, que autoriza el transfer y llama a `try_deposit` del Vault. Ya vemos nuestras shares acreditadas on-chain."*
- **0:30 – 0:48 · Paso 2 — Ejecutar `accrue(5)` (solo Admin):**
  Ejecutá **`accrue(5 XLM)`** desde el **Panel Admin** en la web (si conectaste la cuenta admin) o pegando el comando copiable de `stellar contract invoke ... -- accrue --yield_amount 50000000` en una terminal al lado de la ventana.
  > *"Ahora como admin ejecuto `accrue(5)` en el Vault, inyectando 5 XLM de rendimiento real sin emitir nuevas shares."*
- **0:48 – 1:00 · Paso 3 — Posición y precio por share suben:**
  Hacé clic en **Actualizar** en la interfaz. Señalá cómo subió el **Precio por Share**, el **APY Estimado**, el **Valor actual de tu posición**, la etiqueta verde de **ganancia neta** y el nuevo evento `accrue(+5,00 XLM)` en el feed on-chain.
  > *"Al refrescar desde Testnet, el precio por share sube automáticamente, mi posición vale más y el evento queda registrado en cadena. ¡Pura vida!"*

---

## Estructura del repositorio

```text
boveda-cr-soroban/
├── Cargo.toml
├── contracts/
│   ├── vault/           # Contrato Vault (deposit, withdraw, accrue, shares_of, price_per_share)
│   └── investor/        # Contrato Inversor (#[contractclient] + try_* + get_position)
├── frontend/            # Interfaz web React + TypeScript + Stellar Wallets Kit
│   ├── src/
│   └── tests/
└── .github/workflows/   # CI de contratos Rust + tests/build/deploy en GitHub Pages
```
