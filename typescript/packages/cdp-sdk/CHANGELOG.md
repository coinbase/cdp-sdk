# CDP SDK Changelog

## 1.65.0

### Minor Changes

- afdeed0: Added `batch-settlement` to `createX402Server` and `CdpX402Client`. Server routes accept `scheme: "batch-settlement"` or an ordered list such as `["batch-settlement", "exact"]` (clients pay the first accept they support). Batch is EVM only and facilitator-managed: the facilitator holds and claims the vouchers, so the server runs nothing extra, and a batch route defaults to the EVM network only. Self-managed EVM batch and Solana batch are left to a custom `x402ResourceServer`. `CdpX402Client` registers `batchSettlement` on Base by default, supports Solana via `networkSchemes`, bounds each batch deposit by `depositMultiplier × spendControls.maxAmountPerPayment` and by the remaining `maxCumulativeSpend` budget (defaulting to `$5` on default assets or `5×` the request price when `spendControls` is not configured), and adds `client.refund(url, { network?, amount? })` (`amount` is EVM only). `networkSchemes[].scheme.batchSettlementOptions` is keyed by family (`{ evm?, svm? }`). The CDP Solana signer reads signatures from version-1 (message-first) transactions too. `solana.signMessage` accepts `encoding: "base64"`. Added `getCdpBatchSettlementSchemes` for manual setups. The `@x402/*` peer range is now `^2.33.0` (requires wildcard scheme lookup fix in `@x402/core` 2.33.0). Routes without `batch-settlement` are unchanged on the wire.

### Patch Changes

- 6f78a5e: Documented that a matching reject rule takes precedence over a matching accept rule for the same operation, regardless of rule order.
- d132868: Fixed custodial `transfer` rules to accept only the `in` operator for `evmAddress` and `solAddress` criteria. Transaction rules still accept `not in`.
- 41d1c28: Enforce `allowedPayees` on `extra.splits[].payTo` for Solana `exact` split payments, rejecting missing, empty, non-allowlisted, or malformed split entries with `payee_not_allowed`.

## 1.64.1

### Patch Changes

- 500c117: Enforce `allowedPayees` on `extra.feeRecipient` for fee-bearing x402 requirements (`extra.maxFeeBps > 0`), rejecting missing, zero-address, or non-allowlisted fee recipients and malformed `maxFeeBps` values with `payee_not_allowed`.
- 9653d94: Removed the static `@x402/evm` value import from `account-signers` and switched optional `@x402/*` peer loads in `signX402Payment` to a runtime specifier with bundler ignore hints so `@coinbase/cdp-sdk` consumers without `@x402/*` peers can bundle cleanly across Vite/Rolldown, webpack, Turbopack, esbuild, and Bun. Documented enforcing URL- and host-level x402 payment policy via `x402HTTPClient.onPaymentRequired`.

## 1.64.0

### Minor Changes

- 1f2740b: Upgraded `zod` to `^4.6.7` (fixing GHSA-mrhx-c7xc-m3w5 / CVE-2023-54404) and `abitype` to `1.3.0` for Zod v4 compatibility. Note: the exported policy schemas (`CreatePolicyBodySchema`, `UpdatePolicyBodySchema`, and `PausePolicyBodySchema`) now use Zod v4 types and error shapes (e.g. `ZodError.issues` rather than `.errors`); consumers composing those schemas or catching `ZodError` directly should use `zod@^4`.

## 1.63.0

### Minor Changes

- b9739af: Added `getPolicy`, `updatePolicy` and `deletePolicy` to the custodial accounts client (`GET`, `PUT` and `DELETE /v2/accounts/{accountId}/policy`), plus the `AccountPolicy` and `AppliedAccountPolicy` types.
- b5d233b: Added an optional `groupType` (`project` or `entity`) to the policy-engine methods `createPolicy`, `listPolicies`, `getPolicyById`, `updatePolicy`, `deletePolicy`, `pausePolicy`, `resumePolicy` and `simulate`. Omitting it sends no `groupType` query parameter.
- b5d233b: Synced the OpenAPI spec and regenerated the clients from cdp-api 2d5950f33.
- de9371b: Added the custodial `transfer` rule to the policy schemas, so `createPolicy` and `updatePolicy` accept `transfer` rules with `evmAddress`, `evmNetwork`, `solAddress`, `solNetwork` and `transferAmount` criteria

## 1.62.0

### Minor Changes

- c60906d: Added `cdp.lend.depositToVaultWithEvmAccount` and `cdp.lend.depositToVaultWithEvmSmartAccount` to deposit a Lend vault's underlying asset into the vault.
- f2e2e94: Generated the Lend API client with Fern. `cdp.lend` is now the generated client, like `cdp.accounts`. `listVaults` and `getVault` take the same arguments and return the same fields, and `cdp.lend` also has `redeemVaultFeesWithEvmAccount` and `redeemVaultFeesWithEvmSmartAccount`. Failed `cdp.lend` requests and the account `redeemVaultFees` methods now throw `CoinbaseApiError` instead of `APIError` or `NetworkError`, an invalid `vaultId` is rejected by the API instead of the SDK, and the `ListVaultsOptions`, `ListVaultsResult` and `GetVaultOptions` types are no longer exported. The account `redeemVaultFees` methods keep their arguments and return types.
- 6306666: Added `cdp.lend.listLendPositions` to list the Lend vault positions of an EVM account or EVM smart account in the project.
- 491a0dc: Added `cdp.lend.withdrawFromVaultWithEvmAccount` and `cdp.lend.withdrawFromVaultWithEvmSmartAccount` to withdraw a Lend vault's underlying asset from a vault position, either by amount or with `withdrawAll: true`.

## 1.61.0

### Minor Changes

- 2246678: Added `cdp.lend.listVaults` and `cdp.lend.getVault` to read the Lend vaults a project created, including their APY and TVL metrics. Also added the generated `listVaults` and `getVault` client methods.

## 1.60.0

### Minor Changes

- 3b22f26: Added `pausePolicy` and `resumePolicy` to `cdp.policies` to temporarily skip a policy during evaluation and re-enable it, and added `status`, `pausedAt`, and `resumeAt` to `Policy`.
- 61cb927: Added `redeemVaultFees` to EVM server accounts and EVM smart accounts to redeem the vault fee shares held by a Lend vault's fee recipient account for the vault's underlying asset. Also added the generated `redeemVaultFeesWithEvmAccount` and `redeemVaultFeesWithEvmSmartAccount` client methods.

## 1.59.0

### Minor Changes

- 3caaf09: Regenerate OpenAPI clients from `c3/cdp-api@3312048b`: add `simulatePolicies` (`POST /v2/policy-engine/simulate`) and `createTopUpLink`, add top-up-link and customer-requirement webhook schemas, update disbursement `customerDisplay`, and remove `listCoinbaseAccountBalances`.
- 3caaf09: Added `cdp.policies.simulate` to evaluate policies against an operation without signing or submitting it. Returns a `PolicySimulationResult` with the `accept` or `reject` action, matched rule, and unmatched rules.

## 1.58.0

### Minor Changes

- 4965775: Revoke delegation now calls `POST .../delegation/revoke` and `POST .../address/{address}/delegation/revoke`. The old `DELETE` endpoints remain as `revokeDelegationForEndUserDeprecated` and `revokeDelegationForEndUserAccountDeprecated` until 2026-10-22. The generated request body type for all four operations is now `RevokeDelegationRequest`. Also adds the Mandates API (`createMandate`, `getMandate`, `listMandates`, `cancelMandate`, `approveWalletMandate`, `revokeWalletMandate`, `authorizeMandatePaymentSession`, and related approval and revocation reads) from the cdp-api master spec.

## 1.57.1

### Patch Changes

- 264b88c: Fixed the swap execute path (`sendSwapTransaction` and `sendSwapOperation`) to fail closed on balance issues before broadcasting a swap transaction, not just allowance issues. `simulationIncomplete` is deliberately not treated as a blocking issue since, per the API docs, it does not necessarily mean the trade will revert.

## 1.57.0

### Minor Changes

- 31ab7a9: Regenerate the clients from the latest CDP API spec, including the optional `owner` field on `accounts.createAccount` for customer-owned accounts. Omitting `owner` continues to create an entity-owned account.

  Generated API migration notes:
  - `Network` is replaced by `PaymentNetwork`. Custodial payment-network values no longer include `aptos`, `arbitrum-sepolia`, `polygon`, `world`, or `world-sepolia`; new values include `monad`, `sui`, `avacchain`, and `tempo`.
  - `CreateTransferSource` now accepts only `TransfersAccount`, not `PaymentMethod`.
  - `OriginatingBankAccountUs` is removed; transfer responses use `AchDepositSource` and `FedwireDepositSource` instead. These have different fields, so this is not a type-only rename.
  - Deposit-destination responses can now be fiat or crypto, and targets can be accounts or onchain addresses. Narrow the union before reading variant-specific fields.
  - Generated webhook label aliases are now `WebhookRequestLabels` and `WebhookResponseLabels`; webhook request metadata uses `WebhookMetadata` (1–50 characters per key/value, at most 10 pairs) rather than generic `Metadata`.

  No compatibility shims are applied to the regenerated API contract.

### Patch Changes

- d6114c7: Raised the maximum number of rules per policy from 10 to 100 to match the server limit.

## 1.56.0

### Minor Changes

- f15e64f: Bumped the `@x402/core`, `@x402/evm`, `@x402/extensions`, and `@x402/svm` peer dependencies to `^2.25.0`. `CdpX402Client` now supports the `upto` scheme on Solana when explicitly enabled via `networkSchemes` and registers the `authCapture` scheme by default on Base, alongside `exact` and `upto`. `createX402Server` also gained `upto` (usage-based billing) support on Solana; `upto` was previously EVM-only server-side because the resource server had to sign an arbitrary-bytes settlement voucher, and `@x402/svm@2.25.0` makes the voucher-signing key optional, so `createX402Server` delegates the payment channel's `authorized_signer` role to the CDP Facilitator.

  As a result, a simplified route with `scheme: "upto"` and no explicit `networks` now expands to Base **and** Solana (previously Base only), matching `scheme: "exact"`, and `getCdpDefaultSchemes()` returns four registrations instead of three. Routes that should stay EVM-only need an explicit `networks` list. `upto` on a Solana network is also no longer rejected when requested explicitly, in either the simplified or the full x402 route format. This requires a CDP Facilitator that advertises a `receiverAuthorizer` for `upto` on `solana:*`.

  Also gave `CdpRouteConfig` (the simplified route shape — `price` + optional fields, accepted alongside the full x402 `RouteConfig` in `createX402Server`'s `routes` map) an optional `paymentFlow` shorthand (`"authorization"` | `"upfront"`, exact-scheme only), applied to every network the route expands to. Invalid scheme/network and scheme/`paymentFlow` combinations are now rejected up front, before `createX402Server` provisions any receiver wallets.

### Patch Changes

- 9f9eee1: Widen the `axios` dependency to `^1.18.0` to pick up vulnerability fixes while staying permissive on minor and patch updates.
- f6c01c5: `CdpX402Client` now emits a `console.warn` on construction when no `spendControls.maxAmountPerPayment` is configured. Unlike upstream `x402Client` (which defaults to a $1 per-payment cap), `CdpX402Client` disables that upstream default and applies no per-payment cap of its own unless one is set via `spendControls`. Without an explicit cap, a malicious or misconfigured resource server can request an arbitrarily large payment and the client will sign it — set `spendControls: { maxAmountPerPayment: { atomic: ..., asset: ... } }` to bound payment size. If you're migrating code that relied on upstream's default $1 cap, add this explicitly; it is not preserved.
- 1ff5a14: Hardened x402 spend control guardrails: a `PaymentRequirements` object carrying both `amount` (v2) and `maxAmountRequired` (v1) is now rejected outright as malformed instead of selecting one field, each requirement is validated against the version-specific `@x402/core/schemas` shape before its amount is read, and `maxTimeoutSeconds` is bounded against a server-independent ceiling before it can influence a signed authorization's validity window.
- 616112b: Fixed x402 spend control guardrails to select the amount field by negotiated protocol version instead of field presence, and to always confirm (never roll back) provisional spend once a payment response is observed, since a self-reported settlement failure is not a trustworthy signal once the payment authorization has already been transmitted.

## 1.55.0

### Minor Changes

- [#768](https://github.com/coinbase/cdp-sdk/pull/768) [`3fb682a`](https://github.com/coinbase/cdp-sdk/commit/3fb682ab2e50f136f2d5e8c83ae68c4a7f229229) Thanks [@ethanoroshiba](https://github.com/ethanoroshiba)! - Add optional `builderCode` on `CdpX402Client` and `createX402Server` to attach the x402 `builder-code` extension for ERC-8021 on-chain attribution. The client accepts a single service code or an array of them; the server advertises its app code on every route with an EVM payment option. Independently of this option, every `CdpX402Client` and every EVM route on `createX402Server` now also always attaches the SDK's own service code, for attributing on-chain activity to the CDP SDK.

### Patch Changes

- [#768](https://github.com/coinbase/cdp-sdk/pull/768) [`3fb682a`](https://github.com/coinbase/cdp-sdk/commit/3fb682ab2e50f136f2d5e8c83ae68c4a7f229229) Thanks [@ethanoroshiba](https://github.com/ethanoroshiba)! - Bump the `@x402/core`, `@x402/evm`, `@x402/extensions`, and `@x402/svm` peer dependencies to `^2.21.0`.

## 1.54.0

### Minor Changes

- [#757](https://github.com/coinbase/cdp-sdk/pull/757) [`8cd04bd`](https://github.com/coinbase/cdp-sdk/commit/8cd04bd70abdf6df88cfbceb7f1a06757b4ea4ea) Thanks [@CarsonRoscoe](https://github.com/CarsonRoscoe)! - Bump the `@x402/core`, `@x402/evm`, `@x402/extensions`, and `@x402/svm` peer dependencies to `^2.19.0`, rework `CdpX402Client`'s network/RPC configuration, and add client-side `batch-settlement` scheme support.
  - `CdpX402Client`'s `rpcUrls` config option and the `CDP_X402_RPC_URLS` env var are replaced by `networkSchemes`, which configures a network's RPC URL and enabled schemes (`exact`/`upto`/`batchSettlement`) together. A new `environment` option (`"production"` default / `"development"`, falls back to `CDP_X402_CLIENT_ENVIRONMENT`) controls whether Base mainnet or Base Sepolia is prescribed by default. If you were setting `rpcUrls` or `CDP_X402_RPC_URLS`, switch to `networkSchemes[].rpcUrl`.
  - `createX402Server`'s `batch-settlement` scheme support (and the `getCdpBatchSettlementScheme` helper) is temporarily removed: it registered the scheme but never ran the channel-manager settle lifecycle, so a client's payment could be accepted without the receiver actually getting paid. Client-side `CdpX402Client` `batch-settlement` support is unaffected. Re-enabling the server side is planned once that lifecycle is implemented.

### Patch Changes

- [#756](https://github.com/coinbase/cdp-sdk/pull/756) [`d6897c7`](https://github.com/coinbase/cdp-sdk/commit/d6897c7532bffeafe5d16978ae11be7e76d610e9) Thanks [@milan-cb](https://github.com/milan-cb)! - Added nextPageToken to listSpendPermissions

## 1.53.0

### Minor Changes

- [#745](https://github.com/coinbase/cdp-sdk/pull/745) [`11a7c24`](https://github.com/coinbase/cdp-sdk/commit/11a7c24fbfe6688fca7e0e856857400662146e4a) Thanks [@ethanoroshiba](https://github.com/ethanoroshiba)! - Added support for calling public OpenAPI endpoints without API credentials and reporting missing credentials for authenticated endpoints at request time.

- [#743](https://github.com/coinbase/cdp-sdk/pull/743) [`595e2cc`](https://github.com/coinbase/cdp-sdk/commit/595e2cc72755db79a3758b213bce7e0eaba54fc7) Thanks [@ethanoroshiba](https://github.com/ethanoroshiba)! - Added first-class x402 payment protocol support. Introduced the `@coinbase/cdp-sdk/x402` subpath exporting `CdpX402Client` for paying x402-protected APIs with CDP-managed wallets, `createX402Server` for gating HTTP endpoints, `createCdpFacilitatorClient` for the CDP-hosted facilitator, SDK-managed spend controls, and CDP-account-to-x402 signer adapters. Added a `signX402Payment` action to CDP EVM server accounts, EVM smart accounts, and Solana accounts for signing x402 payment payloads directly.

  The `@x402/core`, `@x402/evm`, `@x402/extensions`, and `@x402/svm` packages are optional peer dependencies rather than regular dependencies, so installing `@coinbase/cdp-sdk` doesn't pull them in unless you use x402 functionality. Install them yourself (e.g. `npm install @x402/core @x402/evm @x402/svm`) to use `signX402Payment`, `@coinbase/cdp-sdk/x402`, or the x402 examples.

## 1.52.0

### Minor Changes

- [#744](https://github.com/coinbase/cdp-sdk/pull/744) [`26e9e07`](https://github.com/coinbase/cdp-sdk/commit/26e9e0727b1f9ec26894b1a6a4d49f28c5bb5378) Thanks [@0xRAG](https://github.com/0xRAG)! - Added custodial account support.

  `CdpClient` exposes four new namespaces:
  - **`client.accounts`** — create, get, and list custodial accounts and their balances
  - **`client.depositDestinations`** — create, get, and list deposit destinations for an account
  - **`client.paymentMethods`** — get and list payment methods for an account
  - **`client.transfers`** — create, get, and list transfers; execute fund transfers and submit deposit travel-rule data

## 1.51.2

### Patch Changes

- Added paymasterContext and expiresAt for UserOperation methods

## 1.51.1

### Patch Changes

- [#729](https://github.com/coinbase/cdp-sdk/pull/729) [`4cdbf7b`](https://github.com/coinbase/cdp-sdk/commit/4cdbf7b5f2cab35a2a5ee9b3f671c43bf2f74cd3) Thanks [@sddioulde](https://github.com/sddioulde)! - Removed erroneous call from network-scoped EVM account ERC-20 transfers

## 1.51.0

### Minor Changes

- [#704](https://github.com/coinbase/cdp-sdk/pull/704) [`73197ee`](https://github.com/coinbase/cdp-sdk/commit/73197ee7e4aeaaa5616f6184cb72053c26493f18) Thanks [@sammccord](https://github.com/sammccord)! - Added SendEndUserOperationRule schema for the sendEndUserOperation operation, supporting ethValue, evmAddress, evmNetwork, evmData, and netUSDChange criteria.

- [#704](https://github.com/coinbase/cdp-sdk/pull/704) [`73197ee`](https://github.com/coinbase/cdp-sdk/commit/73197ee7e4aeaaa5616f6184cb72053c26493f18) Thanks [@sammccord](https://github.com/sammccord)! - Added SignEndUserEvmHashRule schema for the signEndUserEvmHash operation.

## 1.50.0

### Minor Changes

- [#713](https://github.com/coinbase/cdp-sdk/pull/713) [`db0adb8`](https://github.com/coinbase/cdp-sdk/commit/db0adb801ff8a185aba7c441bb9a3fbd5b4a3ddd) Thanks [@sammccord](https://github.com/sammccord)! - Added idempotencyKey option to all end user operation methods for safe request retries.

## 1.49.2

### Patch Changes

- [#701](https://github.com/coinbase/cdp-sdk/pull/701) [`7439b21`](https://github.com/coinbase/cdp-sdk/commit/7439b21efc6f52c5870144317fefa9498afbc231) Thanks [@sddioulde](https://github.com/sddioulde)! - Updated axios dep to 1.16.0

## 1.49.1

### Patch Changes

- Bumped API spec and re-generated clients

## 1.49.0

### Minor Changes

- [#689](https://github.com/coinbase/cdp-sdk/pull/689) [`cc3fca1`](https://github.com/coinbase/cdp-sdk/commit/cc3fca178aad31de7c148afe31173b5ac0fbf478) Thanks [@0xRAG](https://github.com/0xRAG)! - Added account-scoped delegation methods to EndUserAccount: getDelegationForAccount and revokeDelegationForAccount

- [#687](https://github.com/coinbase/cdp-sdk/pull/687) [`d73f1f8`](https://github.com/coinbase/cdp-sdk/commit/d73f1f864689e5a8df218859c3ae43c2f5e8b0d8) Thanks [@sammccord](https://github.com/sammccord)! - Add support for SendEndUserEvmAsset, SendEndUserSolAsset, and CreateEndUserEvmSwap policy rules and criteria

## 1.48.3

### Patch Changes

- [#691](https://github.com/coinbase/cdp-sdk/pull/691) [`dfba138`](https://github.com/coinbase/cdp-sdk/commit/dfba138cd67a157317ada8831930245a172ff719) Thanks [@sddioulde](https://github.com/sddioulde)! - Added bs58 to dependencies in typescript/src/package.json

## 1.48.2

### Patch Changes

- e937588: Add getDelegationForEndUser method to EndUserClient for retrieving active delegation details

## 1.48.1

### Patch Changes

- [#671](https://github.com/coinbase/cdp-sdk/pull/671) [`04dfba1`](https://github.com/coinbase/cdp-sdk/commit/04dfba190ee410d8f5f52cc340b4039a3e526290) Thanks [@milan-cb](https://github.com/milan-cb)! - Added new webhook events for signing and delegated signing

## 1.48.0

### Minor Changes

- [#634](https://github.com/coinbase/cdp-sdk/pull/634) [`ed47c82`](https://github.com/coinbase/cdp-sdk/commit/ed47c821eca763742137500e3380371dd1b78ec1) Thanks [@milan-cb](https://github.com/milan-cb)! - Added CreateSubscription for Webhooks Client

- [#659](https://github.com/coinbase/cdp-sdk/pull/659) [`48ea200`](https://github.com/coinbase/cdp-sdk/commit/48ea20026283f10aa094af66dab4fc1d8feb051e) Thanks [@sammccord](https://github.com/sammccord)! - Consume refactored end user operations for delegated signing in end user client

## 1.47.0

### Minor Changes

- [#645](https://github.com/coinbase/cdp-sdk/pull/645) [`413b179`](https://github.com/coinbase/cdp-sdk/commit/413b179ff853f2786c5a5ab8f421eb09b035c9e7) Thanks [@sddioulde](https://github.com/sddioulde)! - Added solana fee sponsorship

## [1.46.1] - 2026-03-30

### Security fix

- Pinned `axios` dependency to `1.13.6` to prevent installation of the compromised `axios@1.14.1` release.

## 1.46.0

### Minor Changes

- [#624](https://github.com/coinbase/cdp-sdk/pull/624) [`0c0c1c8`](https://github.com/coinbase/cdp-sdk/commit/0c0c1c8d4202dc24bd07b926de2d81144fba8599) Thanks [@sammccord](https://github.com/sammccord)! - Add revokeDelegation, and delegated signing operations to end user client

### Patch Changes

- [#627](https://github.com/coinbase/cdp-sdk/pull/627) [`4a10b49`](https://github.com/coinbase/cdp-sdk/commit/4a10b4940c825a77e7af2378e1cb9f8e6d4db956) Thanks [@0xRAG](https://github.com/0xRAG)! - Removed @solana/web3.js dependency to avoid transitive LGPL license

- [#622](https://github.com/coinbase/cdp-sdk/pull/622) [`03d0b68`](https://github.com/coinbase/cdp-sdk/commit/03d0b680b0a5d3758a9092a8cf9abaeb2ae4790a) Thanks [@0xRAG](https://github.com/0xRAG)! - Patched security vulnerabilities across several dependencies.

- [#623](https://github.com/coinbase/cdp-sdk/pull/623) [`ec2866f`](https://github.com/coinbase/cdp-sdk/commit/ec2866ff0423130a3a6ed948ab7e3c741e376b90) Thanks [@milan-cb](https://github.com/milan-cb)! - Added EIP-6492 signature wrapping for undeployed smart accounts

## 1.45.0

### Minor Changes

- [#606](https://github.com/coinbase/cdp-sdk/pull/606) [`3fef84a`](https://github.com/coinbase/cdp-sdk/commit/3fef84a828ee897fcbdc9bb920fcc3641eac8641) Thanks [@milan-cb](https://github.com/milan-cb)! - Added createEvmEip7702Delegation to upgrade EOAs with smart account capabilities

- [#612](https://github.com/coinbase/cdp-sdk/pull/612) [`7ed8a11`](https://github.com/coinbase/cdp-sdk/commit/7ed8a1177e5fddc70929ee7ec339887c780657b1) Thanks [@milan-cb](https://github.com/milan-cb)! - Added getEvmEip7702DelegationOperationById and waitForEvmEip7702DelegationOperationStatus

- [#608](https://github.com/coinbase/cdp-sdk/pull/608) [`8fcfac3`](https://github.com/coinbase/cdp-sdk/commit/8fcfac348487f586b224b77074f52594ad44198b) Thanks [@sammccord](https://github.com/sammccord)! - Added support for new end user embedded wallet policy rules, reusing existing criteria - signEndUserEvmTransaction, sendEndUserEvmTransaction, signEndUserEvmMessage, signEndUserEvmTypedData, signEndUserSolTransaction, sendEndUserSolTransaction, and signEndUserSolMessage.

### Patch Changes

- [#607](https://github.com/coinbase/cdp-sdk/pull/607) [`21244e3`](https://github.com/coinbase/cdp-sdk/commit/21244e32384fb189facbea96668087d24ded035a) Thanks [@0xRAG](https://github.com/0xRAG)! - Simplify analytics

## 1.44.1

### Patch Changes

- [#594](https://github.com/coinbase/cdp-sdk/pull/594) [`80547d1`](https://github.com/coinbase/cdp-sdk/commit/80547d1803cc991121564cdd802f3d5245bef18d) Thanks [@jazz-cb](https://github.com/jazz-cb)! - Fixed a bug where concurrent async method calls on the same object were short-circuited by the analytics error tracking wrapper, causing only the first call to execute and subsequent calls to return the input parameters instead of the actual result.

## 1.44.0

### Minor Changes

- [#577](https://github.com/coinbase/cdp-sdk/pull/577) [`142499a`](https://github.com/coinbase/cdp-sdk/commit/142499abc3ea8d9835b5d953e8d1e22d4922e663) Thanks [@marcin-cb](https://github.com/marcin-cb)! - Added new methods for the end user client to add additional EVM accounts, EVM Smart Accounts, and Solana accounts.

- [#579](https://github.com/coinbase/cdp-sdk/pull/579) [`fe9d065`](https://github.com/coinbase/cdp-sdk/commit/fe9d065c6cd547497d2ab3534a84ff43d752d2cd) Thanks [@marcin-cb](https://github.com/marcin-cb)! - Added convenience methods to the EndUserAccount object for adding accounts.

### Patch Changes

- [#571](https://github.com/coinbase/cdp-sdk/pull/571) [`a5546d1`](https://github.com/coinbase/cdp-sdk/commit/a5546d1d4132f7703b4625dcd9b218039775e8d9) Thanks [@0xRAG](https://github.com/0xRAG)! - Improve typing and make tsconfig stricter

## 1.43.1

### Patch Changes

- [#565](https://github.com/coinbase/cdp-sdk/pull/565) [`80dd120`](https://github.com/coinbase/cdp-sdk/commit/80dd120d255c3aa6880af02d7fd320d392431ed3) Thanks [@0xRAG](https://github.com/0xRAG)! - Fixed bug in transfer method to support transfers on non-Base networks

## 1.43.0

### Minor Changes

- [#545](https://github.com/coinbase/cdp-sdk/pull/545) [`9a532bc`](https://github.com/coinbase/cdp-sdk/commit/9a532bcd0770bd7239e042c2dfd14022ab6ce4cd) Thanks [@marcin-cb](https://github.com/marcin-cb)! - Added importEndUser to the end user client

## 1.42.0

### Minor Changes

- [#547](https://github.com/coinbase/cdp-sdk/pull/547) [`bccbced`](https://github.com/coinbase/cdp-sdk/commit/bccbceda35fd141fb327514be5ab24b573a4dba8) Thanks [@milan-cb](https://github.com/milan-cb)! - Added getEndUser method for End User operations

## 1.41.0

### Minor Changes

- [#541](https://github.com/coinbase/cdp-sdk/pull/541) [`3d25993`](https://github.com/coinbase/cdp-sdk/commit/3d25993cd6d1b5c0ac0e48539695ee167b3b2d0e) Thanks [@milan-cb](https://github.com/milan-cb)! - Added spend permissions for pre-generated smart accounts

## 1.40.2

### Patch Changes

- [#539](https://github.com/coinbase/cdp-sdk/pull/539) [`b08076c`](https://github.com/coinbase/cdp-sdk/commit/b08076cf688f3f2bc3186ad9406062808007cb2c) Thanks [@tmm](https://github.com/tmm)! - Upgraded internal `@solana/kit` version to 5.1.0

## 1.40.1

### Patch Changes

- [#510](https://github.com/coinbase/cdp-sdk/pull/510) [`ae7ddf4`](https://github.com/coinbase/cdp-sdk/commit/ae7ddf4137dab319cc4e80ed832477951c13d25c) Thanks [@0xRAG](https://github.com/0xRAG)! - Fixed bug in EOA signMessage method

## 1.40.0

### Minor Changes

- [#506](https://github.com/coinbase/cdp-sdk/pull/506) [`56af347`](https://github.com/coinbase/cdp-sdk/commit/56af347209a82cbdee10c09cd77403250da19d8f) Thanks [@milan-cb](https://github.com/milan-cb)! - Added optional EIP-8021 dataSuffix to prepareUserOperation and sendUserOperation

## 1.39.0

### Minor Changes

- [#499](https://github.com/coinbase/cdp-sdk/pull/499) [`af70f6e`](https://github.com/coinbase/cdp-sdk/commit/af70f6e64ca6fd3b5349db4e4295c5f726fa9c2d) Thanks [@marcin-cb](https://github.com/marcin-cb)! - Added createEndUser method to EndUser client

## 1.38.6

### Patch Changes

- [#492](https://github.com/coinbase/cdp-sdk/pull/492) [`60e6a1a`](https://github.com/coinbase/cdp-sdk/commit/60e6a1a5ae6da6b704c33fd7f72ee334108deb76) Thanks [@0xRAG](https://github.com/0xRAG)! - Replaced error-tracking wrappers with a WeakSet-based recursion guard to prevent memory leaks from strong references to wrapped instances.

## 1.38.5

### Patch Changes

- [#482](https://github.com/coinbase/cdp-sdk/pull/482) [`71a7184`](https://github.com/coinbase/cdp-sdk/commit/71a71844d8b39628632f59121d0cb61c7e951367) Thanks [@0xRAG](https://github.com/0xRAG)! - Improved error handling by surfacing UserInputValidationErrors, particularly when performing wallet operations that require a wallet secret
- Removed default audience claim from JWT generation

## 1.38.4

### Patch Changes

- [#462](https://github.com/coinbase/cdp-sdk/pull/462) [`8f5f7a4`](https://github.com/coinbase/cdp-sdk/commit/8f5f7a4d17d2e058ce01ea94864c756067c2d47d) Thanks [@sddioulde](https://github.com/sddioulde)! - Removed @solana/spl-token

## 1.38.3

### Patch Changes

- [#458](https://github.com/coinbase/cdp-sdk/pull/458) [`93410df`](https://github.com/coinbase/cdp-sdk/commit/93410df3e912066eed9fc9d7e6fe92f7c3775050) Thanks [@sddioulde](https://github.com/sddioulde)! - Fixed empty object hash in TS

## 1.38.2

### Patch Changes

- override dependency on bigint-buffer

## 1.38.1

### Patch Changes

- [#443](https://github.com/coinbase/cdp-sdk/pull/443) [`cc0df2d`](https://github.com/coinbase/cdp-sdk/commit/cc0df2d5f0f74081fbcc0ece8b31c3620bc472e2) Thanks [@jazz-cb](https://github.com/jazz-cb)! - Update dependencies with critical/high vulnerability

## 1.38.0

### Minor Changes

- [#440](https://github.com/coinbase/cdp-sdk/pull/440) [`46ca8e0`](https://github.com/coinbase/cdp-sdk/commit/46ca8e01799416dfb2d202957c94e77b223d2487) Thanks [@sammccord](https://github.com/sammccord)! - Added netUSDChange policy criteria to send+prepareUserOperation

## 1.37.0

### Minor Changes

- [#435](https://github.com/coinbase/cdp-sdk/pull/435) [`e03b68d`](https://github.com/coinbase/cdp-sdk/commit/e03b68dcb21352ebbadc4600d87d7e631efaba94) Thanks [@sddioulde](https://github.com/sddioulde)! - Added programId, solNetwork, and solMessage policy criteria

## 1.36.1

### Patch Changes

- [#427](https://github.com/coinbase/cdp-sdk/pull/427) [`f3c2e70`](https://github.com/coinbase/cdp-sdk/commit/f3c2e70dab1b3f7d70c2e906a6cd9137b111338c) Thanks [@0xRAG](https://github.com/0xRAG)! - Removed approval in transfer method for Smart Accounts and EOAs

## 1.36.0

### Minor Changes

- [#412](https://github.com/coinbase/cdp-sdk/pull/412) [`22348cd`](https://github.com/coinbase/cdp-sdk/commit/22348cd05bf214cfb2128569cc6d8bf13de1596f) Thanks [@sddioulde](https://github.com/sddioulde)! - Added solData criterion to policy engine

### Patch Changes

- [#411](https://github.com/coinbase/cdp-sdk/pull/411) [`4ab0bb5`](https://github.com/coinbase/cdp-sdk/commit/4ab0bb5a9c8568d889cb407199c9c02363a26185) Thanks [@0xRAG](https://github.com/0xRAG)! - Added check to validate smart account owner

- [#402](https://github.com/coinbase/cdp-sdk/pull/402) [`d8943db`](https://github.com/coinbase/cdp-sdk/commit/d8943dbebc771a31a9989876bcc6fb985e76df29) Thanks [@github-actions](https://github.com/apps/github-actions)! - Added network in ListSpendPermissions response

## 1.35.0

### Minor Changes

- [#379](https://github.com/coinbase/cdp-sdk/pull/379) [`3e5a0ba`](https://github.com/coinbase/cdp-sdk/commit/3e5a0ba7f3be43ad9a142bd91e9e26043d2eab19) Thanks [@sabrinahirani](https://github.com/sabrinahirani)! - Added support for swaps on optimism and arbitrum with code examples

- [#394](https://github.com/coinbase/cdp-sdk/pull/394) [`726b392`](https://github.com/coinbase/cdp-sdk/commit/726b3921b6e871539e1c9d708af255f5ba8178e4) Thanks [@rebelArtists](https://github.com/rebelArtists)! - Migrated listTokenBalances to use new data endpoint with significantly improved performance: <1sec data freshness, <500ms query latency, and 100% token balance completeness across all addresses on Base and Base Sepolia networks

- [#387](https://github.com/coinbase/cdp-sdk/pull/387) [`bae7b30`](https://github.com/coinbase/cdp-sdk/commit/bae7b30d97d44418ab4b18a06020c79f532add5b) Thanks [@sammccord](https://github.com/sammccord)! - Added additional network support for sendEvmTransaction and prepareUserOperation evmNetwork policy criteria

## 1.34.1

### Patch Changes

- [#388](https://github.com/coinbase/cdp-sdk/pull/388) [`f0523e6`](https://github.com/coinbase/cdp-sdk/commit/f0523e6c5f457dccb9ce3a4c87ca65f7cd86711c) Thanks [@github-actions](https://github.com/apps/github-actions)! - Update generated openapi client

- [#369](https://github.com/coinbase/cdp-sdk/pull/369) [`f0c9904`](https://github.com/coinbase/cdp-sdk/commit/f0c99041a227e248175ceabf32d3e631b0e24d46) Thanks [@avidreder](https://github.com/avidreder)! - Adds validateAccessToken method to CDP SDK

## 1.34.0

### Minor Changes

- [#376](https://github.com/coinbase/cdp-sdk/pull/376) [`47f3cf1`](https://github.com/coinbase/cdp-sdk/commit/47f3cf18b200a3a9c8b7539989d77c8d44695965) Thanks [@0xRAG](https://github.com/0xRAG)! - Promoted Spend Permissions out of experimental mode. For more info, see: https://docs.cdp.coinbase.com/wallet-api/v2/evm-features/spend-permissions

## 1.33.0

### Minor Changes

- [#355](https://github.com/coinbase/cdp-sdk/pull/355) [`07bb282`](https://github.com/coinbase/cdp-sdk/commit/07bb2822671b7592987e1bdb7a52015a78ff5d1d) Thanks [@sammccord](https://github.com/sammccord)! - Added netUSDChange to sign/sendEvmTransaction policy rules

## 1.32.0

### Minor Changes

- [#343](https://github.com/coinbase/cdp-sdk/pull/343) [`ce09b05`](https://github.com/coinbase/cdp-sdk/commit/ce09b056690d77eab289599182f883f6df77fad7) Thanks [@sddioulde](https://github.com/sddioulde)! - Added SendSolTransaction rule and updated SignSolTransaction rule with new criteria

## 1.31.1

### Patch Changes

- [#347](https://github.com/coinbase/cdp-sdk/pull/347) [`ad9f725`](https://github.com/coinbase/cdp-sdk/commit/ad9f725f5f4ba4e1dd8879433de0f271a4893af3) Thanks [@sddioulde](https://github.com/sddioulde)! - Added token symbol and name to EVM token balances response in TypeScript

## 1.31.0

### Minor Changes

- SendEvmTransaction support for new EVM networks - arbitrum, polygon, optimism, avalanche

## 1.30.0

### Minor Changes

- [#326](https://github.com/coinbase/cdp-sdk/pull/326) [`483beb3`](https://github.com/coinbase/cdp-sdk/commit/483beb391063293d4e8f6a0e6c3474aa596b00f9) Thanks [@0xRAG](https://github.com/0xRAG)! - Added sendTransaction method to SolanaAccount

### Patch Changes

- [#326](https://github.com/coinbase/cdp-sdk/pull/326) [`483beb3`](https://github.com/coinbase/cdp-sdk/commit/483beb391063293d4e8f6a0e6c3474aa596b00f9) Thanks [@0xRAG](https://github.com/0xRAG)! - Fixed solana signing methods return type to match the API

## 1.29.0

### Minor Changes

- [#292](https://github.com/coinbase/cdp-sdk/pull/292) [`9db681c`](https://github.com/coinbase/cdp-sdk/commit/9db681c54e60231588b7ebfab260d605c4c09187) Thanks [@sddioulde](https://github.com/sddioulde)! - Added Solana onramp

## 1.28.0

### Minor Changes

- [#304](https://github.com/coinbase/cdp-sdk/pull/304) [`d6363f6`](https://github.com/coinbase/cdp-sdk/commit/d6363f667457e172474c3aadcfb7cbdaadb536f2) Thanks [@sammccord](https://github.com/sammccord)! - Increased address criterion validation to 300 from 100

### Patch Changes

- [#309](https://github.com/coinbase/cdp-sdk/pull/309) [`ee7601c`](https://github.com/coinbase/cdp-sdk/commit/ee7601ce9700272162684435721f42bc9e0af3b5) Thanks [@sddioulde](https://github.com/sddioulde)! - Updated transfer to use SendSolanaTransaction

- [#299](https://github.com/coinbase/cdp-sdk/pull/299) [`d5e6e20`](https://github.com/coinbase/cdp-sdk/commit/d5e6e206d760e2b72d46ea9676d3a0b9306877b3) Thanks [@0xRAG](https://github.com/0xRAG)! - Fixed managed methods not being available when using custom RPC URLs with EVM server accounts

## 1.27.0

### Minor Changes

- [#291](https://github.com/coinbase/cdp-sdk/pull/291) [`2f91319`](https://github.com/coinbase/cdp-sdk/commit/2f91319c3e74a4d5a437222e16b4b891cda74a97) Thanks [@marcin-cb](https://github.com/marcin-cb)! - Added SendTransaction method to the Solana client

- [#293](https://github.com/coinbase/cdp-sdk/pull/293) [`da89fd1`](https://github.com/coinbase/cdp-sdk/commit/da89fd120f37788d9f917d0cc0969396fba98d78) Thanks [@0xRAG](https://github.com/0xRAG)! - Improved network error handling

## 1.26.0

### Minor Changes

- [#284](https://github.com/coinbase/cdp-sdk/pull/284) [`8f62c03`](https://github.com/coinbase/cdp-sdk/commit/8f62c039acebdee3bc2d40abe9fcb02f301d4b8d) Thanks [@0xRAG](https://github.com/0xRAG)! - Added signTypedData on EvmSmartAccount

### Patch Changes

- [#282](https://github.com/coinbase/cdp-sdk/pull/282) [`d125258`](https://github.com/coinbase/cdp-sdk/commit/d125258c2dcf3fe6104cf9df0290d9904c2019fb) Thanks [@sddioulde](https://github.com/sddioulde)! - Made solana mainnet default network for listTokenBalances

- [#281](https://github.com/coinbase/cdp-sdk/pull/281) [`8a8d687`](https://github.com/coinbase/cdp-sdk/commit/8a8d687e4410abe277f932afd19f0e19cc5a5bf6) Thanks [@0xRAG](https://github.com/0xRAG)! - Fixed network scoped server account transfer

## 1.25.0

### Minor Changes

- [#275](https://github.com/coinbase/cdp-sdk/pull/275) [`64073d0`](https://github.com/coinbase/cdp-sdk/commit/64073d09dc620117b25a3a981f7d52fa3b0db755) Thanks [@sddioulde](https://github.com/sddioulde)! - Added listTokenBalances to retrieve SOL and SPL token balances for a Solana account

## 1.24.0

### Minor Changes

- [#267](https://github.com/coinbase/cdp-sdk/pull/267) [`a0030c7`](https://github.com/coinbase/cdp-sdk/commit/a0030c7753611457082b13d953f09358ac1b3f29) Thanks [@superadi04](https://github.com/superadi04)! - Added updateSmartAccount to EvmClient

- [#270](https://github.com/coinbase/cdp-sdk/pull/270) [`dc7ee1a`](https://github.com/coinbase/cdp-sdk/commit/dc7ee1a07862f79f3db8541e6327b3f0fffb34fe) Thanks [@sammccord](https://github.com/sammccord)! - Added support for sendUserOperation, prepareUserOperation policy rules, and added policies to EVM Smart Account models

### Patch Changes

- [#271](https://github.com/coinbase/cdp-sdk/pull/271) [`ce4771c`](https://github.com/coinbase/cdp-sdk/commit/ce4771c95f52e11c1ab0911d9c49a52fbe3bac69) Thanks [@0xRAG](https://github.com/0xRAG)! - Added ability to pass address in getUserOperation on EvmClient

## 1.23.0

### Minor Changes

- [#264](https://github.com/coinbase/cdp-sdk/pull/264) [`09ce300`](https://github.com/coinbase/cdp-sdk/commit/09ce300a773d1b9b63c97677ee1a5e4e4ee27c60) Thanks [@0xRAG](https://github.com/0xRAG)! - Added support for policy creation on signTypedData operations

### Patch Changes

- [#262](https://github.com/coinbase/cdp-sdk/pull/262) [`d4039e9`](https://github.com/coinbase/cdp-sdk/commit/d4039e9d5b0910c601e649f60506559c9b6205b3) Thanks [@0xRAG](https://github.com/0xRAG)! - Update smartAccount#transfer type to include optional paymasterUrl

## 1.22.0

### Minor Changes

- [#250](https://github.com/coinbase/cdp-sdk/pull/250) [`a11ecd2`](https://github.com/coinbase/cdp-sdk/commit/a11ecd2ebb59a4a9d475323322cb40d9c40911f1) Thanks [@0xRAG](https://github.com/0xRAG)! - Swapped built-in crypto library for uncrypto in auth subpackage to allow it to work in Next.js Edge runtime

- [#251](https://github.com/coinbase/cdp-sdk/pull/251) [`57aa371`](https://github.com/coinbase/cdp-sdk/commit/57aa3717a9356f89031c1cf20c83f8b0f310dad7) Thanks [@suryatejamandadi-cb](https://github.com/suryatejamandadi-cb)! - Added ethereum mainnet support for the wallet fund and quoteFund operations for server/smart accounts

### Patch Changes

- [#194](https://github.com/coinbase/cdp-sdk/pull/194) [`b65c416`](https://github.com/coinbase/cdp-sdk/commit/b65c41678f717c1d25162cb8e2f1fb1f205b8051) Thanks [@0xRAG](https://github.com/0xRAG)! - Added check to ensure minimum required Node.js version

## 1.21.0

### Minor Changes

- [#242](https://github.com/coinbase/cdp-sdk/pull/242) [`bcc21c1`](https://github.com/coinbase/cdp-sdk/commit/bcc21c1cb6880b7a31ec6731d3e8f434e1fff324) Thanks [@0xRAG](https://github.com/0xRAG)! - Automatically set paymasterUrl to Base Node URL on Smart Accounts scoped to Base

- [#241](https://github.com/coinbase/cdp-sdk/pull/241) [`938233f`](https://github.com/coinbase/cdp-sdk/commit/938233f7e5db52f249fe15bdde1e22ff89a776fa) Thanks [@0xRAG](https://github.com/0xRAG)! - Added type-safe network hoisted methods to EvmSmartAccount

- [#245](https://github.com/coinbase/cdp-sdk/pull/245) [`babe262`](https://github.com/coinbase/cdp-sdk/commit/babe262bac81249393133a77b8b4c7985bf2b537) Thanks [@0xRAG](https://github.com/0xRAG)! - Added automatic paymasterUrl when sending user operations

  This will work with scoped and un-scoped smart accounts, as long as the network is `base`.

- [#233](https://github.com/coinbase/cdp-sdk/pull/233) [`9d02af8`](https://github.com/coinbase/cdp-sdk/commit/9d02af82ce02ca541a3c05fbe7666dc6da42c31f) Thanks [@0xRAG](https://github.com/0xRAG)! - Added all methods to network-hoisted EvmServerAccount

- [#239](https://github.com/coinbase/cdp-sdk/pull/239) [`cd87b8a`](https://github.com/coinbase/cdp-sdk/commit/cd87b8a87a720124d22fed567dbb8c3134849023) Thanks [@milan-cb](https://github.com/milan-cb)! - Added a importAccount method to the Solana client

### Patch Changes

- [#247](https://github.com/coinbase/cdp-sdk/pull/247) [`111b95b`](https://github.com/coinbase/cdp-sdk/commit/111b95b3529b376517242f54a63bec47922bfa8e) Thanks [@milan-cb](https://github.com/milan-cb)! - Fixed a bug that breaks dev E2E tests due to using wrong RSA public key

## 1.20.0

### Minor Changes

- [#234](https://github.com/coinbase/cdp-sdk/pull/234) [`f66893d`](https://github.com/coinbase/cdp-sdk/commit/f66893d173fa35e58d97ece8d9db04b918873cc4) Thanks [@github-actions](https://github.com/apps/github-actions)! - Added ethereum & ethereum-sepolia to SendEvmTransaction

- [#232](https://github.com/coinbase/cdp-sdk/pull/232) [`7193c6f`](https://github.com/coinbase/cdp-sdk/commit/7193c6fe15b072523cb2fd6fea3744001fb99235) Thanks [@superadi04](https://github.com/superadi04)! - Added transfer function to managed EvmServerAccount

## 1.19.0

### Minor Changes

- [#227](https://github.com/coinbase/cdp-sdk/pull/227) [`7593f22`](https://github.com/coinbase/cdp-sdk/commit/7593f228aae4a2d6993b47e4168289b002456060) Thanks [@0xRAG](https://github.com/0xRAG)! - Added automatic fetching of Base Node URL when scoping an account to Base or Base Sepolia

- [#228](https://github.com/coinbase/cdp-sdk/pull/228) [`2105a10`](https://github.com/coinbase/cdp-sdk/commit/2105a10d7ff643b946b8068091ad6ffc5229c202) Thanks [@0xRAG](https://github.com/0xRAG)! - Added ability to pass full transaction result into managed waitForTransactionReceipt

### Patch Changes

- [#210](https://github.com/coinbase/cdp-sdk/pull/210) [`ca57197`](https://github.com/coinbase/cdp-sdk/commit/ca57197a45891c3f8c85e43d45b7de3511196ab2) Thanks [@sddioulde](https://github.com/sddioulde)! - Updated wallet jwt claim to use hash of request body

## 1.18.0

### Minor Changes

- [#224](https://github.com/coinbase/cdp-sdk/pull/224) [`5d6e5a1`](https://github.com/coinbase/cdp-sdk/commit/5d6e5a164a23424444998cf51970836ee57ca659) Thanks [@0xRAG](https://github.com/0xRAG)! - Added useNetwork function on EvmServerAccount to enable node management and network hoisting

## 1.17.0

### Minor Changes

- [#220](https://github.com/coinbase/cdp-sdk/pull/220) [`c91b8da`](https://github.com/coinbase/cdp-sdk/commit/c91b8da383f747de683019a011cbe3453684d6aa) Thanks [@sammccord](https://github.com/sammccord)! - Added support for `EvmDataCriterion` in policies, which can restrict smart contract interactions

## 1.16.0

### Minor Changes

- [#165](https://github.com/coinbase/cdp-sdk/pull/165) [`b39c739`](https://github.com/coinbase/cdp-sdk/commit/b39c739979e92f97f7dd232e2932442bd0251436) Thanks [@derek-cb](https://github.com/derek-cb)! - Added swap support for EVM Smart Accounts.

- [#165](https://github.com/coinbase/cdp-sdk/pull/165) [`b39c739`](https://github.com/coinbase/cdp-sdk/commit/b39c739979e92f97f7dd232e2932442bd0251436) Thanks [@derek-cb](https://github.com/derek-cb)! - Added idempotency support for getSwapPrice and createSwapQuote

### Patch Changes

- [#165](https://github.com/coinbase/cdp-sdk/pull/165) [`b39c739`](https://github.com/coinbase/cdp-sdk/commit/b39c739979e92f97f7dd232e2932442bd0251436) Thanks [@derek-cb](https://github.com/derek-cb)! - Fix usage of optional idempotency keys for one-line swap approach.

- [#211](https://github.com/coinbase/cdp-sdk/pull/211) [`3a497cf`](https://github.com/coinbase/cdp-sdk/commit/3a497cfee26cd5f143940cb067fa5d438e79c590) Thanks [@0xRAG](https://github.com/0xRAG)! - Updated types for signTypedData to fix TypeError when wrapping CDP Account in viem's toAccount helper

## 1.15.0

### Minor Changes

- [#189](https://github.com/coinbase/cdp-sdk/pull/189) [`8f829cd`](https://github.com/coinbase/cdp-sdk/commit/8f829cd4f340968dcb5d8721d83c2b7fc487c176) Thanks [@sddioulde](https://github.com/sddioulde)! - Added evm and solana account export by address or name

## 1.14.0

### Minor Changes

- [#183](https://github.com/coinbase/cdp-sdk/pull/183) [`c3c0d4c`](https://github.com/coinbase/cdp-sdk/commit/c3c0d4ccb332cf573924c9a3b5a5c3da4fbcf9f3) Thanks [@superadi04](https://github.com/superadi04)! - Added getOrCreateSmartAccount by name to the EVM client.

  Also updated getSmartAccount to allow getting a smart account by name and createSmartAccount to allow creating a smart account with a name.

### Patch Changes

- [#190](https://github.com/coinbase/cdp-sdk/pull/190) [`040551a`](https://github.com/coinbase/cdp-sdk/commit/040551af8f8b64d39cb2ce774f39e0420e21db45) Thanks [@0xRAG](https://github.com/0xRAG)! - Updated type of EvmTokenAmount.decimals to be number instead of bigint

- [#188](https://github.com/coinbase/cdp-sdk/pull/188) [`1ff0dd3`](https://github.com/coinbase/cdp-sdk/commit/1ff0dd371185ba8f659a116fb58105e7c26139e4) Thanks [@0xRAG](https://github.com/0xRAG)! - Fixed signTypedData to automatically infer EIP712Domain

- [#191](https://github.com/coinbase/cdp-sdk/pull/191) [`334cc47`](https://github.com/coinbase/cdp-sdk/commit/334cc47ea564aefcf6bc06c6e05676d21121f5dd) Thanks [@derek-cb](https://github.com/derek-cb)! - Log response body for unexpected error scenarios

## 1.13.0

### Minor Changes

- [#176](https://github.com/coinbase/cdp-sdk/pull/176) [`ee515c0`](https://github.com/coinbase/cdp-sdk/commit/ee515c0b9daefe92e6de178bee5cf2289ac41bfe) Thanks [@sddioulde](https://github.com/sddioulde)! - Added support for signEvmHash and signEvmMessage policy rules

- [#184](https://github.com/coinbase/cdp-sdk/pull/184) [`467283c`](https://github.com/coinbase/cdp-sdk/pull/184/commits/467283ccdfb4df4f2f4d89b15c343b4756a5e0a8) Removed taker field parameter from account.swap() method

## 1.12.0

### Minor Changes

- [#150](https://github.com/coinbase/cdp-sdk/pull/150) - Added support for swaps on EVM networks for EOAs.

## 1.11.0

### Minor Changes

- [#156](https://github.com/coinbase/cdp-sdk/pull/156) [`6e696cf`](https://github.com/coinbase/cdp-sdk/commit/6e696cf75e8e1f69180f192bc82103ca1b5dd6a9) Thanks [@rohan-agarwal-coinbase](https://github.com/rohan-agarwal-coinbase)! - Added support for funding an EVM account with eth or usdc using a linked debit card

- [#168](https://github.com/coinbase/cdp-sdk/pull/168) [`81e4de1`](https://github.com/coinbase/cdp-sdk/commit/81e4de18222108248d2230d77f4e1ac05e6a6aba) Thanks [@sddioulde](https://github.com/sddioulde)! - Added ability to create account with policy

## 1.10.0

### Minor Changes

- [#148](https://github.com/coinbase/cdp-sdk/pull/148) [`c894aba`](https://github.com/coinbase/cdp-sdk/commit/c894aba9facb6c64a6a7e3a5537592ae591ce7e8) Thanks [@marcin-cb](https://github.com/marcin-cb)! - Added an ImportAccount method to the EVM client

## 1.9.0

### Minor Changes

- [#128](https://github.com/coinbase/cdp-sdk/pull/128) [`bd4d1d6`](https://github.com/coinbase/cdp-sdk/commit/bd4d1d6855627e24bd4b51937e40df27a2595559) Thanks [@0xRAG](https://github.com/0xRAG)! - Added transfer method to Solana account to easily send tokens on Solana

- [#133](https://github.com/coinbase/cdp-sdk/pull/133) [`438d967`](https://github.com/coinbase/cdp-sdk/commit/438d967401c06469bfc44c581a6c0994f77c0f9e) Thanks [@0xRAG](https://github.com/0xRAG)! - Updated Transfer API to allow users to wait for receipt and pass in a parsed amount to transfer

- [#141](https://github.com/coinbase/cdp-sdk/pull/141) [`c0273f9`](https://github.com/coinbase/cdp-sdk/commit/c0273f96769f74c78cddbbf0b109dc47cc16b7ca) Thanks [@sammccord](https://github.com/sammccord)! - Added SendEvmTransactionRule to Policy Rules

## 1.8.0

### Minor Changes

- [#124](https://github.com/coinbase/cdp-sdk/pull/124) [`9b874f8`](https://github.com/coinbase/cdp-sdk/commit/9b874f85b8b21fa8f5ab2b724413cdd41a5423ea) Thanks [@sammccord](https://github.com/sammccord)! - Added all Policy Engine functionality; CRUD operations and zod schemas

- [#130](https://github.com/coinbase/cdp-sdk/pull/130) [`3274e09`](https://github.com/coinbase/cdp-sdk/commit/3274e099612209daf756e0c06857ea29f880318c) Thanks [@sammccord](https://github.com/sammccord)! - Added updateAccount for evm and solana namespaces, as well as account.policies on response types

- [#129](https://github.com/coinbase/cdp-sdk/pull/129) [`b4f6b43`](https://github.com/coinbase/cdp-sdk/commit/b4f6b43d936a9e87eed488ea236bf74851241d65) Thanks [@sddioulde](https://github.com/sddioulde)! - Added support for eip-712 signing

## 1.7.0

### Minor Changes

- [#116](https://github.com/coinbase/cdp-sdk/pull/116) [`97678d6`](https://github.com/coinbase/cdp-sdk/commit/97678d675358bb8d0b6195fd31933a32926cdd44) Thanks [@sddioulde](https://github.com/sddioulde)! - Added getUserOperation smart account action

- [#122](https://github.com/coinbase/cdp-sdk/pull/122) [`ee41d98`](https://github.com/coinbase/cdp-sdk/commit/ee41d986406e3e8666d1d1a1b1525e7ff7435a2b) Thanks [@sddioulde](https://github.com/sddioulde)! - Added account actions to Solana

- [#103](https://github.com/coinbase/cdp-sdk/pull/103) [`2777cde`](https://github.com/coinbase/cdp-sdk/commit/2777cde93e4f10579a4ca31e140720067799cf66) Thanks [@0xRAG](https://github.com/0xRAG)! - Added additional options to transfer methods:
  - Added `paymasterUrl` and `waitOptions` to EvmSmartAccount.transfer
  - Added `waitOptions` to EvmAccount.transfer

## 1.6.0

### Minor Changes

- [#99](https://github.com/coinbase/cdp-sdk/pull/99) [`0fd6d2b`](https://github.com/coinbase/cdp-sdk/commit/0fd6d2ba56b2da52c96eb19278dc782560b7680b) Thanks [@0xRAG](https://github.com/0xRAG)! - Added actions to EvmAccount and EvmSmartAccount:
  - listTokenBalances
  - requestFaucet
  - sendTransaction (EvmAccount only)
  - sendUserOperation (EvmSmartAccount only)
  - waitForUserOperation (EvmSmartAccount only)

## 1.5.0

### Minor Changes

- [#94](https://github.com/coinbase/cdp-sdk/pull/94) [`071515e`](https://github.com/coinbase/cdp-sdk/commit/071515e5c8222ba277e207e1c5507d73379ebe5e) Thanks [@sddioulde](https://github.com/sddioulde)! - Added a getOrCreateAccount function to the EVM and Solana clients

- [#90](https://github.com/coinbase/cdp-sdk/pull/90) [`2bf3dfb`](https://github.com/coinbase/cdp-sdk/commit/2bf3dfbd60a5a6b2f127454a5ce67ade5463eff9) Thanks [@0xRAG](https://github.com/0xRAG)! - Added transfer methods EvmAccount and EvmSmartAccount

## 1.4.0

### Minor Changes

- [#75](https://github.com/coinbase/cdp-sdk/pull/75) [`bb056f6`](https://github.com/coinbase/cdp-sdk/commit/bb056f60c3873a399f8721a953edeaed2a868d76) Thanks [@derek-cb](https://github.com/derek-cb)! - Added the ability to generate JWTs intended for Websocket connections Added the ability to pass the "audience" JWT claim as an optional param

## 1.3.2

### Patch Changes

- [#76](https://github.com/coinbase/cdp-sdk/pull/76) [`24463f0`](https://github.com/coinbase/cdp-sdk/commit/24463f0e5a3c4463a287cc5305bcc0d07f4f9654) Thanks [@0xRAG](https://github.com/0xRAG)! - Fix circular dependency when importing @coinbase/cdp-sdk

## 1.3.1

### Patch Changes

- This patch contains a README update to accomodate the new home for CDP SDK examples.

## 1.3.0

### Minor Changes

- [#55](https://github.com/coinbase/cdp-sdk/pull/55) [`7692260`](https://github.com/coinbase/cdp-sdk/commit/7692260e465d5887629519b75e7d27d26bd372f0) Thanks [@yuga-cb](https://github.com/yuga-cb)! - Added listTokenBalances to the EVM client to retrieve ERC-20 and native token balances for an address on a given network.

- [#58](https://github.com/coinbase/cdp-sdk/pull/58) [`29765e8`](https://github.com/coinbase/cdp-sdk/commit/29765e8146ef3b44985a5dbbe9d23023a2acffc1) Thanks [@0xRAG](https://github.com/0xRAG)! - Added sendTransaction to the EVM client to sign and send a transaction on a given network.

### Patch Changes

- [#56](https://github.com/coinbase/cdp-sdk/pull/56) [`381c430`](https://github.com/coinbase/cdp-sdk/commit/381c43039013cec7799d02df00247fa8256d16b1) Thanks [@0xRAG](https://github.com/0xRAG)! - Improved error handling and reporting.

## 1.2.0

### Minor Changes

- [#49](https://github.com/coinbase/cdp-sdk/pull/49) [`6d05130`](https://github.com/coinbase/cdp-sdk/commit/6d05130d9dc1db182bfeb2e2212979b7ab47cff4) Thanks [@0xRAG](https://github.com/0xRAG)! - Implement dual builds: output both CJS and ESM code

### Patch Changes

- [#51](https://github.com/coinbase/cdp-sdk/pull/51) [`1343a3e`](https://github.com/coinbase/cdp-sdk/commit/1343a3eb2b33df236fab883f50c8f9a5e13acd9c) Thanks [@0xRAG](https://github.com/0xRAG)! - Bump @solana/web3.js to v1.98.1 which includes a fix for a security vulnerability

## 1.1.2

### Patch Changes

- [#41](https://github.com/coinbase/cdp-sdk/pull/41) [`3006fe0`](https://github.com/coinbase/cdp-sdk/commit/3006fe03bc50a2d3b9869d08c9c0690d7bc6bd4d) Thanks [@0xRAG](https://github.com/0xRAG)! - Return transactionHash in getUserOperation

## 1.1.1

### Patch Changes

- [#36](https://github.com/coinbase/cdp-sdk/pull/36) [`3a24e74`](https://github.com/coinbase/cdp-sdk/commit/3a24e74b07551023a5fbe542759f7fbe27c15201) Thanks [@0xRAG](https://github.com/0xRAG)! - Accept CDP_API_KEY_ID over CDP_API_KEY_NAME

## 1.1.0

### Minor Changes

- [#29](https://github.com/coinbase/cdp-sdk/pull/29) [`b9455ce`](https://github.com/coinbase/cdp-sdk/commit/b9455ce88dc7f8340637bd617757af0571b7558a) Thanks [@0xRAG](https://github.com/0xRAG)! - Add support for configuring `CdpClient` via environment variables.

  Developers can now simply set the following environment variables in their shell:

  ```bash
  export CDP_API_KEY_NAME=your-api-key-id
  export CDP_API_KEY_SECRET=your-api-key-secret
  export CDP_WALLET_SECRET=your-wallet-secret
  ```

  And configure the `CdpClient` like so:

  ```typescript
  import { CdpClient } from "@coinbase/cdp-sdk";

  const cdp = new CdpClient();
  ```

  Or, load from a `.env` file:

  ```bash
  # .env
  CDP_API_KEY_NAME=your-api-key-id
  CDP_API_KEY_SECRET=your-api-key-secret
  CDP_WALLET_SECRET=your-wallet-secret
  ```

  And configure the `CdpClient` like so:

  ```typescript
  import { CdpClient } from "@coinbase/cdp-sdk";
  import { config } from "dotenv";

  config();

  const cdp = new CdpClient();
  ```

- [#27](https://github.com/coinbase/cdp-sdk/pull/27) [`3e11b51`](https://github.com/coinbase/cdp-sdk/commit/3e11b5115eb822c8b904c6d842f27460a8f28356) Thanks [@0xRAG](https://github.com/0xRAG)! - Export auth subpackage

## 1.0.1

### Patch Changes

- [#23](https://github.com/coinbase/cdp-sdk/pull/23) [`dd7b5ef`](https://github.com/coinbase/cdp-sdk/commit/dd7b5ef474987db55462a734cab484e00e0c4825) Thanks [@0xRAG](https://github.com/0xRAG)! - Use TransactionSerializable to improve compatability with toAccount from viem

## 1.0.0

### Major Changes

- Initial release of the CDP SDK.
