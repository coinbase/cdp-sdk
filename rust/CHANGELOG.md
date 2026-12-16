# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.13.1] - 2026-12-16

### 📚 Documentation

- Documented that a matching reject rule takes precedence over a matching accept rule for the same operation, regardless of rule order.

## [0.13.0] - 2026-12-01

### 🚀 Features

- Added `get_account_policy`, `update_account_policy` and `delete_account_policy` for the custodial accounts API (`GET`, `PUT` and `DELETE /v2/accounts/{accountId}/policy`), plus the `AccountPolicy` and `AppliedAccountPolicy` types.
- Synced the OpenAPI spec and regenerated the clients from cdp-api 2d5950f33.

## [0.12.0] - 2026-11-10

### 🚀 Features

- Regenerate the OpenAPI client to add the Lend `depositToVaultWithEvmAccount` and `depositToVaultWithEvmSmartAccount` operations
- Regenerate the OpenAPI client to add the Lend `withdrawFromVaultWithEvmAccount` and `withdrawFromVaultWithEvmSmartAccount` operations
- Regenerate the OpenAPI client to add the Lend `listLendPositions` operation

## [0.11.0] - 2026-11-04

### 🚀 Features

- Regenerate the OpenAPI client to add the Lend `listVaults` and `getVault` operations

## [0.10.0] - 2026-10-22

### 🚀 Features

- Regenerate OpenAPI clients from `c3/cdp-api@68ac40d4`: add `pausePolicy` (`POST /v2/policy-engine/policies/{policyId}/pause`) and `resumePolicy` (`POST /v2/policy-engine/policies/{policyId}/resume`), add `status`, `pausedAt`, and `resumeAt` to `Policy`, and add the onramp mobile session and iOS attestation operations ([#118](https://github.com/coinbase/cdp-sdk/pull/118))
- Regenerate the OpenAPI client to add the EOA and smart account vault redeem-fees operations (`redeemVaultFeesWithEvmAccount`, `redeemVaultFeesWithEvmSmartAccount`), and send `X-Wallet-Auth` for smart account lend requests ([#112](https://github.com/coinbase/cdp-sdk/pull/112))

## [0.9.0] - 2026-10-16

### 🚀 Features

- Regenerate OpenAPI clients from `c3/cdp-api@3312048b`: add `simulatePolicies` (`POST /v2/policy-engine/simulate`) and `createTopUpLink`, add top-up-link and customer-requirement webhook schemas, update disbursement `customerDisplay`, and remove `listCoinbaseAccountBalances` ([#111](https://github.com/coinbase/cdp-sdk/pull/111))

## [0.8.0] - 2026-10-06

### 🚀 Features

- (**sdk**) Regenerate clients for customer-owned accounts ([#92](https://github.com/coinbase/cdp-sdk/pull/92))
- (**CDPSDK-4054**) Regenerate clients for POST revoke delegation endpoints ([#89](https://github.com/coinbase/cdp-sdk/pull/89))

### 🐛 Bug Fixes

- (**rust**) Use released progenitor 0.12.5 ([#63](https://github.com/coinbase/cdp-sdk/pull/63))

### ⚙️ Miscellaneous Tasks

- Fix rust build for latest openapi spec ([#727](https://github.com/coinbase/cdp-sdk/pull/727))
- (**openapi**) Sync latest CDP API spec ([#57](https://github.com/coinbase/cdp-sdk/pull/57))

## [0.7.0] - 2026-05-28

### 🚀 Features

- (**CDPSDK-2731**) Update all SDK's to latest spec, add SendEndUserOperationRule, SignEndUserEvmHash schema to TS, Python ([#704](https://github.com/coinbase/cdp-sdk/pull/704))

## [0.6.0] - 2026-05-20

### 🚀 Features

- (**rust**) Expose public JWT generation for standalone use ([#667](https://github.com/coinbase/cdp-sdk/pull/667))
- (**rust**) Add Cargo features to switch TLS backend ([#669](https://github.com/coinbase/cdp-sdk/pull/669))
- Add getDelegationForEndUser to TypeScript, Python, and Java SDKs ([#668](https://github.com/coinbase/cdp-sdk/pull/668))
- Add account-scoped delegation methods ([#689](https://github.com/coinbase/cdp-sdk/pull/689))
- Add support for end-user asset/swap policy rules ([#687](https://github.com/coinbase/cdp-sdk/pull/687))

### 🐛 Bug Fixes

- (**python,rust**) Add missing path checks to requires_wallet_auth ([#711](https://github.com/coinbase/cdp-sdk/pull/711))

### ⚙️ Miscellaneous Tasks

- Bump all SDKs - TS 1.48.2, Python 1.44.0, Rust 0.5.0, Java 0.4.0 ([#676](https://github.com/coinbase/cdp-sdk/pull/676))
- Bump openapi spec and regenerate all clients ([#697](https://github.com/coinbase/cdp-sdk/pull/697)) ([#699](https://github.com/coinbase/cdp-sdk/pull/699))

## [0.5.0] - 2026-04-22

### 🚀 Features

- (**rust**) Expose public JWT generation for standalone use ([#667](https://github.com/coinbase/cdp-sdk/pull/667))
- (**rust**) Add Cargo features to switch TLS backend ([#669](https://github.com/coinbase/cdp-sdk/pull/669))
- Add getDelegationForEndUser to TypeScript, Python, and Java SDKs ([#668](https://github.com/coinbase/cdp-sdk/pull/668))

## [0.4.0] - 2026-04-20

### 🚀 Features

- Add EndUser client with delegated signing/sending to Python and Java SDKs ([#663](https://github.com/coinbase/cdp-sdk/pull/663))

### 🐛 Bug Fixes

- Patch security issues ([#622](https://github.com/coinbase/cdp-sdk/pull/622))

## [0.3.0] - 2026-03-06

### 🚀 Features

- (**CDPSDK-2237**) Implement end user policy rules for all languages ([#608](https://github.com/coinbase/cdp-sdk/pull/608))

### 🐛 Bug Fixes

- (**rust**) Bump progenitor to 0.12.3 to unblock openapi generation ([#551](https://github.com/coinbase/cdp-sdk/pull/551))
- Bump progenitor to 0.12.4 to fix lints, latest openapi ([#603](https://github.com/coinbase/cdp-sdk/pull/603))

### ⚙️ Miscellaneous Tasks

- (**rust**) Fix rust build/publish, add env var check to prevent unnecessary regenerations by toolchain ([#487](https://github.com/coinbase/cdp-sdk/pull/487))
- (**rust**) Update to progenitor 0.12.2 with openapi 3.x support ([#514](https://github.com/coinbase/cdp-sdk/pull/514))
- Update OpenAPI spec, all clients, add rust to check workflow ([#515](https://github.com/coinbase/cdp-sdk/pull/515))
- Update openapi, all clients ([#517](https://github.com/coinbase/cdp-sdk/pull/517))
- (**rust**) Update cdp-sdk to 0.2.0 ([#531](https://github.com/coinbase/cdp-sdk/pull/531))

## [0.2.0]

### 🚀 Features

- Support OAuth2 Embedded Wallet authentication
- Add x402 V2 support

## [0.1.1]

### Patch Changes

- Removed default audience claim from JWT generation

## [0.1.0]

### 🚀 Features

- Initial release of CDP SDK for Rust
- Complete EVM and Solana account management
- JWT-based authentication with automatic middleware
- Trait-based architecture for easy testing and mocking
- Comprehensive mock implementations for all APIs
- Type-safe OpenAPI client integration
- Support for account creation, signing, and transaction management
- Policy engine integration for operation controls

<!-- generated by git-cliff -->
