# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Evaluadores y compañeros del bootcamp Stellar Soroban** que revisan el proyecto en vivo (en escritorio y mediante un video demo de 60 segundos) para comprobar que el contrato Vault, el contrato Inversor cross-contract y la interfaz web funcionan de extremo a extremo en Stellar Testnet.
- **Cuenta administradora del Vault** que ejecuta `accrue(yield_amount)` y `set_paused(bool)` para demostrar el crecimiento del precio por share y el manejo de errores cross-contract (`try_deposit`).

## Product Purpose

**Bóveda Pura Vida** permite invertir XLM en una bóveda de rendimiento en Stellar Soroban Testnet a través de un contrato inversor independiente y comprobar en tiempo real cómo cambia el valor de la posición cuando el rendimiento se acumula.

El éxito de la primera pantalla se cumple cuando cualquier evaluador entiende y verifica en menos de 60 segundos el flujo completo: **invertir XLM → recibir shares → ejecutar `accrue()` → ver subir el precio por share, el APY estimado y el valor de su posición**.

## Positioning

A diferencia de un panel de depósito directo contra un solo contrato, Bóveda Pura Vida expone explícitamente una arquitectura **cross-contract verificable** en Stellar Testnet:
- `BovedaInvestorContract` invoca a `BovedaVaultContract` mediante `#[contractclient]` y maneja fallos con `try_*`.
- `accrue(yield_amount)` inyecta XLM real en la bóveda (respaldo 100% solvente en Native XLM SAC), elevando `price_per_share` sin emitir nuevas shares.
- Incluso sin conectar una wallet, la página consulta en vivo la posición real ya existente en Testnet (`100 shares` → `105.00 XLM` tras `accrue(5)`).

## Operating Context

- Uso principal en navegador de escritorio durante sesiones de revisión de bootcamp, demostraciones en vivo y grabación del video de 60 segundos (con soporte responsive para móvil).
- Los usuarios operan con wallets de Stellar Testnet (Freighter y compatibles vía `@creit-tech/stellar-wallets-kit`), Friendbot para fondeo de prueba y Stellar CLI para disparar `accrue()` si no conectan la cuenta admin.

## Capabilities and Constraints

- **Funciones obligatorias que deben mantenerse intactas:**
  - Lectura en vivo de **Posición del usuario** (`investor.get_position`), **Precio por Share**, **APY Estimado**, **TVL** y **Rendimiento Acumulado**.
  - Operación de **Invertir XLM** (`investor.invest`) y **Retirar Shares** (`investor.withdraw`) con vista previa exacta antes de firmar.
  - **Simulador interactivo de `accrue(yield)`** sin gas para proyectar el nuevo precio por share y el impacto en la posición.
  - **Panel Admin** para ejecutar `accrue()` y pausar/reanudar la bóveda cuando la wallet conectada es la admin, más comando copiable de `stellar contract invoke`.
  - **Inspección de cualquier dirección Stellar (`G...`)** sin wallet conectada (con la cuenta demo real de Testnet cargada por defecto).
  - **Registro de contratos desplegados** (Vault, Inversor y XLM SAC con enlaces a Stellar Expert y Stellar Lab) y **feed de eventos on-chain** (`server.getEvents()`).
- **Restricciones técnicas:**
  - Mantener intactos los contratos desplegados en Testnet (`CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ` y `CD3WCUSJN5TU5KZUXFNOZ6BMTZRDNA45CMMJV2ZJBP4ZTFC3XVMYO7VL`) y los tests existentes.
  - Stack existente: React 19 + TypeScript + Vite + `@stellar/stellar-sdk` + `@creit-tech/stellar-wallets-kit` + despliegue en GitHub Pages (`/boveda-cr-soroban/`).

## Brand Commitments

- Nombre del producto: **Bóveda Pura Vida** (idioma español costarricense natural y directo, sin clichés turísticos ni jerga promocional inflada).
- Preferencia visual confirmada: estándar fintech oscuro moderno y sobrio (nivel de acabado de **Linear, Mercury Dark y Morpho**), sin estética retro/impresa, con curva interactiva de rendimiento `1.0000 → 1.0500` como pieza central.

## Evidence on Hand

- Dos contratos inteligentes compilados, probados (8 tests Rust) y desplegados en Stellar Soroban Testnet:
  - Vault: `CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ`
  - Investor: `CD3WCUSJN5TU5KZUXFNOZ6BMTZRDNA45CMMJV2ZJBP4ZTFC3XVMYO7VL`
- Transacciones reales ya confirmadas en Testnet: depósito de `100 XLM` (`8846ee81...`) y `accrue(5 XLM)` (`501ac033...`) que subió el precio de `1.0000` a `1.0500 XLM/share` y la posición a `105.00 XLM`.
- No fabricar métricas falsas de TVL global, auditorías externas ni testimonios inexistentes; todas las cifras provienen del estado real on-chain en Testnet.

## Product Principles

1. **El mecanismo es el protagonista:** el paso de `invertir → accrue → sube la posición` debe entenderse de un vistazo sin leer explicaciones largas.
2. **Transparencia verificable:** cada número relevante (precio/share, shares, ganancia, APY, eventos) remite al estado real en Soroban Testnet.
3. **Operación sin fricción para evaluación rápida:** abrir la página ya muestra datos vivos de Testnet y deja operar con wallet o CLI en segundos.
4. **Precisión numérica absoluta:** alineación tabular, unidades claras (`XLM`, `shares`, `%`) y errores cross-contract traducidos a español claro.
