# CDP SDK Changelog

<!-- towncrier release notes start -->

## [1.54.0] - 2026-12-01

### Features

- Added `get_account_policy`, `update_account_policy` and `delete_account_policy` to the generated `AccountsApi`, plus the `AccountPolicy` and `AppliedAccountPolicy` models.
- Added an optional `group_type` (`"project"` or `"entity"`) argument to `cdp.policies.create_policy`, `update_policy`, `get_policy_by_id`, `delete_policy`, `pause_policy`, `resume_policy`, `list_policies`, and `simulate`. Omitting it sends no `groupType` query parameter. Also added the generated `groupType` parameter to `PolicyEngineApi`.
- Synced the OpenAPI spec and regenerated the clients from cdp-api 2d5950f33.

### Bugfixes

- Fixed JWT generation emitting `"aud": null` when no audience was provided; the `aud` claim is now omitted.


## [1.53.0] - 2026-11-10

### Features

- Added `deposit_to_vault` to EVM server accounts and EVM smart accounts to deposit a Lend vault's underlying asset into the vault. Also added the generated `LendApi.deposit_to_vault_with_evm_account` and `LendApi.deposit_to_vault_with_evm_smart_account` client methods.
- Added `withdraw_from_vault` to EVM server accounts and EVM smart accounts to withdraw a Lend vault's underlying asset from the account's vault position, either by amount or with `withdraw_all=True`. Also added the generated `LendApi.withdraw_from_vault_with_evm_account` and `LendApi.withdraw_from_vault_with_evm_smart_account` client methods.
- Added `cdp.lend.list_lend_positions` to list the Lend vault positions of an EVM account or EVM smart account in the project. Also added the generated `LendApi.list_lend_positions` client method.


## [1.52.0] - 2026-11-04

### Features

- Added `cdp.lend.list_vaults` and `cdp.lend.get_vault` to read the Lend vaults a project created, including their APY and TVL metrics. Also added the generated `LendApi.list_vaults` and `LendApi.get_vault` client methods.


## [1.51.0] - 2026-10-22

### Features

- Added `pause_policy` and `resume_policy` to `PoliciesClient` to pause a policy indefinitely or until a time within the next 30 days, and added `status`, `paused_at`, and `resume_at` to `Policy`.
- Added `redeem_vault_fees` to `EvmServerAccount` and `EvmSmartAccount` to redeem the vault fee shares held by a Lend vault's fee recipient account for the vault's underlying asset. Also added the generated `LendApi` client (`redeem_vault_fees_with_evm_account`, `redeem_vault_fees_with_evm_smart_account`).


## [1.50.0] - 2026-10-16

### Features

- Added `cdp.policies.simulate` to evaluate policies against an operation without signing or submitting it. Returns a `PolicySimulationResult` with the `accept` or `reject` action, matched rule, and unmatched rules.
- Regenerate OpenAPI clients from `c3/cdp-api@3312048b`: add `simulatePolicies` (`POST /v2/policy-engine/simulate`) and `createTopUpLink`, add top-up-link and customer-requirement webhook schemas, update disbursement `customerDisplay`, and remove `listCoinbaseAccountBalances`.


## [1.49.0] - 2026-10-06

### Features

- Revoke delegation now calls `POST .../delegation/revoke` and `POST .../address/{address}/delegation/revoke`. The old `DELETE` endpoints remain as `revokeDelegationForEndUserDeprecated` and `revokeDelegationForEndUserAccountDeprecated` until 2026-10-22. The generated request body type for all four operations is now `RevokeDelegationRequest`. Also adds the Mandates API (`createMandate`, `getMandate`, `listMandates`, `cancelMandate`, `approveWalletMandate`, `revokeWalletMandate`, `authorizeMandatePaymentSession`, and related approval and revocation reads) from the cdp-api master spec.


## [1.48.2] - 2026-09-30

### Bugfixes

- Regenerate the OpenAPI client from the latest CDP API spec, adding customer-requirements and borrowing operations, Solana encoding options, and updated policy documentation.

  Webhook subscription create/update metadata values now validate as 1–50 characters instead of 0–500. Requests with empty values or values longer than 50 characters must be updated. The API contract also specifies 1–50 characters for keys and at most 10 pairs. (CDP API spec a308e789)
- Fixed the Python swap quote to surface API issues (allowance, balance, simulationIncomplete) on `QuoteSwapResult`, and made `send_swap_transaction` / `send_swap_operation` fail closed on allowance and balance issues before broadcasting a swap. `simulationIncomplete` is deliberately not blocking since, per the API docs, it does not necessarily mean the trade will revert.


## [1.48.1] - 2026-08-25

### Bugfixes

- Fixed swap quote response deserialization when the API returns a boolean `liquidityAvailable` value.


## [1.48.0] - 2026-08-20

### Features

- Added support for calling public OpenAPI endpoints without API credentials and reporting missing credentials for authenticated endpoints at request time.

### Bugfixes

- Fixed swap quote response deserialization when the API returns nullable `gasFee`, `protocolFee`, allowance, balance, gas, or `permit2` values.


## [1.47.1] - 2026-06-18

### Bugfixes

- Added paymasterContext and expiresAt for UserOperation methods


## [1.47.0] - 2026-05-28

### Features

- Added SendEndUserOperationRule for the sendEndUserOperation operation, supporting ethValue, evmAddress, evmNetwork, evmData, and netUSDChange criteria.
- Added SignEndUserEvmHashRule for the signEndUserEvmHash operation.


## [1.46.0] - 2026-05-21

### Features

- Added idempotency_key parameter to all end user client and account operation methods for safe request retries.


## [1.45.2] - 2026-05-20

### Bugfixes

- Add missing `/embedded-wallet-api/` path check to wallet auth header generation, ensuring X-Wallet-Auth is sent for all embedded wallet API operations


## [1.45.1] - 2026-05-12

### Bugfixes

- Bumped API spec and re-generated clients


## [1.45.0] - 2026-05-11

### Features

- Add support for SendEndUserEvmAsset, SendEndUserSolAsset, and CreateEndUserEvmSwap policy rules and criteria
- Added account-scoped delegation methods to EndUserAccount: get_delegation_for_account and revoke_delegation_for_account


## [1.44.0] - 2026-04-22

### Features

- Add get_delegation method to EndUserClient for retrieving active delegation details

### Bugfixes

- Added new webhook events for signing and delegated signing


## [1.43.0] - 2026-04-20

### Features

- Added delegated signing and sending methods to EndUserClient and EndUserAccount for EVM and Solana operations

### Bugfixes

- Removed upper bound pin on web3.py dependency


## [1.42.0] - 2026-04-15

### Features

- Added CreateSubscription for Webhooks Client

### Bugfixes

- Removed nest_asyncio dependency


## [1.41.0] - 2026-04-09

### Features

- Added solana fee sponsorship

### Bugfixes

- Added EIP-6492 signature wrapping for undeployed smart accounts

### Misc

- [#622](https://github.com/coinbase/cdp-sdk/pull/622)


## [1.40.0] - 2026-03-06

### Features

- Added createEvmEip7702Delegation to upgrade EOAs with smart account capabilities
- Added support for new end user embedded wallet policy rules, reusing existing criteria - signEndUserEvmTransaction, sendEndUserEvmTransaction, signEndUserEvmMessage, signEndUserEvmTypedData, signEndUserSolTransaction, sendEndUserSolTransaction, and signEndUserSolMessage.
- Added get_evm_eip7702_delegation_operation_by_id and wait_for_evm_eip7702_delegation_operation_status methods

### Bugfixes

- Fixed a bug where concurrent async method calls on the same object were short-circuited by the analytics error tracking wrapper, causing only the first call to execute and subsequent calls to return the input parameters instead of the actual result.
- Simplified analytics


## [1.39.1] - 2026-01-29

### Bugfixes

- Removed BaseAccount inheritance of EvmServerAccount


## [1.39.0] - 2026-01-29

### Features

- Added new methods for the end user client to add additional EVM accounts, EVM Smart Accounts, and Solana accounts.
- Added convenience methods to the EndUserAccount object for adding accounts.


## [1.38.0] - 2026-01-22

### Features

- Makes create_facilitator_config compatible with python x402 v2 sdk


## [1.37.1] - 2026-01-20

### Bugfixes

- Relaxed dependency version constraints


## [1.37.0] - 2026-01-09

### Features

- Added importEndUser to the end user client

### Bugfixes

- Improved handling of ECDSA-formatted API keys.


## [1.36.0] - 2026-01-08

### Features

- Added spend permissions for pre-generated smart accounts


## [1.35.0] - 2025-12-08

### Features

- Added optional EIP-8021 dataSuffix to send_user_operation


## [1.34.0] - 2025-12-04

### Features

- Added createEndUser method to EndUser client


## [1.33.3] - 2025-11-21

### Bugfixes

- Replaced error-tracking wrappers with a WeakSet-based recursion guard to prevent memory leaks from strong references to wrapped instances.


## [1.33.2] - 2025-11-03

- Removed default audience claim from JWT generation


## [1.33.1] - 2025-10-06

### Bugfixes

- Fixed python client retries
- Fixed Solana mainnet USDC sends


## [1.33.0] - 2025-09-23

### Features

- Added netUSDChange policy criteria to send+prepareUserOperation

### Bugfixes

- Fixed uvloop compatibility issue


## [1.32.0] - 2025-09-09

### Features

- Added programId, solNetwork, and solMessage policy criteria


## [1.31.2] - 2025-09-05

### Bugfixes

- Support non-checksum addresses in transfers.

## [1.31.1] - 2025-09-03

### Bugfixes

- Removed approval in transfer method for Smart Accounts and EOAs


## [1.31.0] - 2025-08-19

### Features

- Added solData criterion to policy engine

### Bugfixes

- Added check to validate smart account owner

### Misc

- [#402](https://github.com/coinbase/cdp-sdk/pull/402)


## [1.30.0] - 2025-08-13

### Features

- Added access token validation to SDK
- Migrated listTokenBalances to use new data endpoint with significantly improved performance: <1sec data freshness, <500ms query latency, and 100% token balance completeness across all addresses on Base and Base Sepolia networks
- Added additional network support for sendEvmTransaction and prepareUserOperation evmNetwork policy criteria

### Misc

- [#388](https://github.com/coinbase/cdp-sdk/pull/388)


## [1.29.1] - 2025-08-09

### Bugfixes

- Added discovery layer disclaimer notice to x402 subpackage


## [1.29.0] - 2025-08-07

### Features

- Promoted Spend Permissions out of experimental mode. For more info, see: https://docs.cdp.coinbase.com/wallet-api/v2/evm-features/spend-permissions


## [1.28.0] - 2025-08-05

### Features

- Added netUSDChange criteria for sign/sendEvmTransaction rules


## [1.27.0] - 2025-08-04

### Features

- Added SendSolTransaction rule and updated SignSolTransaction rule with new criteria


## [1.26.0] - 2025-07-31

### Features

- SendEvmTransaction support for new EVM networks - arbitrum, polygon, optimism, avalanche

### Bugfixes

- Fixed evmData in python request/response transformer


## [1.25.0] - 2025-07-23

### Features

- Added Solana onramp

### Bugfixes

- Updated transfer to use SendSolanaTransaction


## [1.24.0] - 2025-07-18

### Features

- Added sendTransaction function for Solana accounts
- Improved network error handling

### Bugfixes

- Gracefully handle closed client connections


## [1.23.0] - 2025-07-16

### Features

- Added signTypedData on EvmSmartAccount

### Bugfixes

- Made solana mainnet default network for listTokenBalances


## [1.22.0] - 2025-07-10

### Features

- Added list_token_balances on Solana to get SOL and SPL token balances


## [1.21.0] - 2025-07-09

### Features

- Added updateSmartAccount to EvmClient
- Added sendUserOperation, prepareUserOperation policy rules and EVM Smart Account policies


## [1.20.0] - 2025-07-08

### Features

- Added support for policy creation on signTypedData operations


## [1.19.0] - 2025-07-01

### Features

- Added ethereum mainnet support for wallet fund and quote_fund operations


## [1.18.0] - 2025-06-27

### Features

- Added importAccount method for Solana client

### Bugfixes

- Fixed EvmLocalAccount sign typed data compatibility with eth-account.

  - Convert bytes32 to hex string to make it serializable
  - Include EIP712 domain if missing from types
  - Return SignedMessage

 


## [1.17.0] - 2025-06-26

### Features

- Added ethereum & ethereum-sepolia to SendEvmTransaction


## [1.16.0] - 2025-06-25

### Features

- Added support for EvmDataCriterion in policies, which can restrict smart contract interactions

### Bugfixes

- Hash req body in wallet jwt claims


## [1.15.0] - 2025-06-18

### Features

- Added the CDP facilitator configuration export for the x402 payment protocol


## [1.14.0] - 2025-06-17

### Features

- **Added swap support for EVM Smart Accounts** ([#200](https://github.com/coinbase/cdp-sdk/pull/200)):
  
    - Added the following EVM Smart Account methods: `evm_smart_account.quote_swap()`, `evm_smart_account.swap()`
    - Added `swap_quote.execute()` method for executing swap quotes generated for EVM Smart Accounts

- Added idempotency support for get_swap_price and create_swap_quote

### Bugfixes

  - Fixed usage of optional idempotency keys for one-line swap approach

## [1.13.0] - 2025-06-13

### Features

- Added get_or_create_smart_account and added optional name argument to get_smart_account and create_smart_account


## [1.12.0] - 2025-06-12

### Features

- Added evm and solana account export by address or name

### Bugfixes

- Log response body for unexpected error scenarios


## [1.11.1] - 2025-06-04

### Bugfixes

- **Fixed taker parameter logic to align Python SDK with TypeScript SDK behavior:**

  - **Removed `taker` parameter from `SwapOptions`** - Account swap methods now always use the account address as taker, preventing confusion about which address receives the swapped tokens
  - **Updated `account.swap()`** - Always uses `self.address` as taker instead of allowing custom taker via SwapOptions  
  - **Updated `account.quote_swap()`** - Always uses `self.address` as taker (previously could be overridden)
  - **Maintained explicit `taker` requirement** - Global methods (`cdp.evm.get_swap_price()`, `cdp.evm.create_swap_quote()`) still require explicit taker parameter for flexibility
  - **Updated examples and documentation** - All examples now reflect the simplified taker logic

  This change provides a cleaner API where account-level convenience methods always swap to the account address, while global methods require explicit specification for external wallet integrations.

 


## [1.11.0] - 2025-06-03

### Features

- Added comprehensive token swap functionality for EVM accounts

  - Added multiple swap approaches:
    - Direct swap with `account.swap()` using `SwapOptions` with parameters
    - Get pricing information with `get_swap_price()` 
    - Create quotes with `create_swap_quote()` and execute separately
    - Account convenience method `account.quote_swap()` that auto-sets taker
  - Added ability to execute quotes directly with `quote.execute()` when `from_account` is provided
  - Support for swapping tokens using contract addresses
  - Configurable slippage protection (slippage_bps) with automatic optimal routing
  - Returns `SwapUnavailableResult` when liquidity is insufficient
  - Consistent parameter naming: `from_token`, `to_token`, `from_amount`
  - Support for multiple amount formats (decimal strings and atomic units)
  - Comprehensive test coverage including unit tests and E2E tests
  - Updated documentation with examples for all swap patterns

 
- Added support for signEvmHash and signEvmMessage policy rules


## [1.10.0] - 2025-05-30

### Features

- Added support for funding an EVM account with eth or usdc using a linked debit card
- Added eth-account compatibility
- Added ability to create account with policy


## [1.9.0] - 2025-05-29

### Features

- Added import account to evm client


## [1.8.1] - 2025-05-16

### Misc

- [#151](https://github.com/coinbase/cdp-sdk/pull/151)


## [1.8.0] - 2025-05-15

### Features

- Added policy CRUD methods
- Added updateAccount to evm and solana clients


## [1.7.0] - 2025-05-14

### Features

- Added transfer method to Solana account to easily send tokens on Solana
- Updated Transfer API to allow users to wait for receipt and pass in a parsed amount to transfer


## [1.6.0] - 2025-05-09

### Features

- Added support for eip-712 signing
- Added SolanaAccount with convenience methods to easily perform actions on a returned account


## [1.5.0] - 2025-05-07

### Features

- Added additional options to transfer methods ([#105](https://github.com/coinbase/cdp-sdk/pull/105)):

  - Added `paymaster_url` and `wait_options` to EvmSmartAccount.transfer
  - Added `wait_options` to EvmAccount.transfer

  
- Added account actions for evm server and smart accounts


## [1.4.0] - 2025-05-02

### Features

- Added transfer methods to EvmAccount and EvmSmartAccount
- Added a get_or_create_account function to the EVM and Solana clients


## [1.3.0] - 2025-04-29

### Features

- Updated send_transaction to allow omission of nonce and gas parameters, deferring to Coinbase API to fill these in
- Added the ability to generate JWTs intended for Websocket connections
- Added the ability to pass "audience" JWT claim as an optional param


## [1.2.2] - 2025-04-28

### Bugfixes

- Fix circular dependency when importing cdp-sdk


## [1.2.1] - 2025-04-24

### Patch Changes

- This patch contains a README update to accomodate the new home for CDP SDK examples.

## [1.2.0] - 2025-04-23

### Features

- Added list_token_balances to the evm client to retrieve ERC-20 and native token balances for an address on a given network.
- Added send_transaction to the evm client to sign and send a transaction on a given network.

### Misc

- [#56](https://github.com/coinbase/cdp-sdk/pull/56)

## [1.1.1] - 2025-04-17

### Bugfixes

- Correctly implement aenter and aexit on CdpClient

## [1.1.0] - 2025-04-16

### Features

- Add support for configuring `CdpClient` via environment variables.

  Developers can now simply set the following environment variables in their shell:

  ```bash
  export CDP_API_KEY_ID=your-api-key-id
  export CDP_API_KEY_SECRET=your-api-key-secret
  export CDP_WALLET_SECRET=your-wallet-secret
  ```

  And configure the `CdpClient` like so:

  ```python
  from cdp import CdpClient

  cdp = CdpClient()
  ```

  Or, load from a `.env` file:

  ```bash
  # .env
  CDP_API_KEY_ID=your-api-key-id
  CDP_API_KEY_SECRET=your-api-key-secret
  CDP_WALLET_SECRET=your-wallet-secret
  ```

  And configure the `CdpClient` like so:

  ```python
  from cdp import CdpClient
  from dotenv import load_dotenv

  load_dotenv()

  cdp = CdpClient()
  ```

## [1.0.1] - 2025-04-14

### Features

- Initial release of the CDP SDK.
