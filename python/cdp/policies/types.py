# flake8: noqa: N815
# Ignoring mixed case because underlying library type uses camelCase
# flake8: noqa: N805
# Ignoring first argument of field_validator named cls

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from cdp.errors import UserInputValidationError
from cdp.openapi_client.models.abi_inner import AbiInner
from cdp.openapi_client.models.idl import Idl
from cdp.openapi_client.models.known_abi_type import KnownAbiType
from cdp.openapi_client.models.known_idl_type import KnownIdlType

"""Type representing the action of a policy rule.
Determines whether matching the rule will cause a request to be rejected or accepted."""
Action = Literal["reject", "accept"]


class EthValueCriterion(BaseModel):
    """Type representing a 'ethValue' criterion that can be used to govern the behavior of projects and accounts."""

    type: Literal["ethValue"] = Field(
        "ethValue",
        description="The type of criterion, must be 'ethValue' for Ethereum value-based rules.",
    )
    ethValue: str = Field(
        ...,
        description="The ETH value amount in wei to compare against, as a string. Must contain only digits.",
    )
    operator: Literal[">", "<", ">=", "<=", "==", "!="] = Field(
        ...,
        description="The comparison operator to use for evaluating transaction values against the threshold.",
    )

    @field_validator("ethValue")
    def validate_eth_value(cls, v: str) -> str:
        """Validate that ethValue contains only digits."""
        if not v.isdigit():
            raise UserInputValidationError("ethValue must contain only digits")
        return v


class EvmAddressCriterion(BaseModel):
    """Type representing a 'evmAddress' criterion that can be used to govern the behavior of projects and accounts."""

    type: Literal["evmAddress"] = Field(
        "evmAddress",
        description="The type of criterion, must be 'evmAddress' for EVM address-based rules.",
    )
    addresses: list[str] = Field(
        ...,
        description="The list of EVM addresses to compare against. Each address must be a 0x-prefixed 40-character hexadecimal string. Limited to a maximum of 100 addresses per criterion.",
    )
    operator: Literal["in", "not in"] = Field(
        ...,
        description="The operator to use for evaluating transaction addresses. 'in' checks if an address is in the provided list. 'not in' checks if an address is not in the provided list.",
    )

    @field_validator("addresses")
    def validate_addresses_length(cls, v):
        """Validate the number of addresses."""
        if len(v) > 300:
            raise UserInputValidationError("Maximum of 300 addresses allowed")
        return v

    @field_validator("addresses")
    def validate_addresses_format(cls, v):
        """Validate each address has 0x prefix and is correct length and format."""
        for addr in v:
            if not re.match(r"^0x[0-9a-fA-F]{40}$", addr):
                raise UserInputValidationError(
                    r"must validate the regular expression /^0x[0-9a-fA-F]{40}$/"
                )
        return v


class EvmNetworkCriterion(BaseModel):
    """Type representing a 'evmNetwork' criterion that can be used to govern the behavior of projects and accounts."""

    type: Literal["evmNetwork"] = Field(
        "evmNetwork",
        description="The type of criterion, must be 'evmNetwork' for EVM network-based rules.",
    )
    networks: list[
        Literal[
            "base-sepolia",
            "base",
            "ethereum",
            "ethereum-sepolia",
            "avalanche",
            "polygon",
            "optimism",
            "arbitrum",
            "zora",
            "bnb",
        ]
    ] = Field(
        ...,
        description="The list of EVM networks to compare against. Valid networks are 'base-sepolia', 'base', 'ethereum', 'ethereum-sepolia', 'avalanche', 'polygon', 'optimism', 'arbitrum', 'zora', and 'bnb'",
    )
    operator: Literal["in", "not in"] = Field(
        ...,
        description="The operator to use for evaluating transaction networks. 'in' checks if a network is in the provided list. 'not in' checks if a network is not in the provided list.",
    )


class NetUSDChangeCriterion(BaseModel):
    """Type representing a 'netUSDChange' criterion that can be used to govern the behavior of projects and accounts."""

    type: Literal["netUSDChange"] = Field(
        "netUSDChange",
        description="The type of criterion, must be 'netUSDChange' for USD denominated value restrictions.",
    )

    changeCents: int = Field(
        ...,
        ge=0,
        description="The amount of USD, in cents, that the total value of a transaction's asset transfer should be compared to.",
    )

    operator: Literal[">", ">=", "==", "<", "<="] = Field(
        ...,
        description="The operator to use for the comparison. The total value of a transaction's asset transfer will be on the left-hand side of the operator, and the `changeCents` field will be on the right-hand side.",
    )

    @field_validator("changeCents")
    def validate_change_cents(cls, v: int) -> int:
        """Validate that changeCents is a non-negative integer."""
        if v < 0:
            raise UserInputValidationError("changeCents must be a non-negative integer")
        return v


class EvmDataParameterCondition(BaseModel):
    """EVM data parameter condition."""

    name: str = Field(
        ...,
        description="The name of the parameter to check against a transaction's calldata. If name is unknown, or is not named, you may supply an array index, e.g., `0` for first parameter.",
    )
    operator: str = Field(
        ...,
        description="The operator to use for the comparison. The value resolved at the `name` will be on the left-hand side of the operator, and the `value` field will be on the right-hand side.",
    )
    value: str = Field(
        ...,
        description="A single value to compare the value resolved at `name` to. All values are encoded as strings. Refer to the table in the documentation for how values should be encoded, and which operators are supported for each type.",
    )

    @field_validator("operator")
    def validate_operator_enum(cls, value):
        """Validate the operator enum."""
        if value not in {">", ">=", "<", "<=", "=="}:
            raise UserInputValidationError(
                "must be one of enum values ('>', '>=', '<', '<=', '==')"
            )
        return value


class EvmDataParameterConditionList(BaseModel):
    """EVM data parameter condition list."""

    name: str = Field(
        ...,
        description="The name of the parameter to check against a transaction's calldata. If name is unknown, or is not named, you may supply an array index, e.g., `0` for first parameter.",
    )
    operator: str = Field(
        ...,
        description="The operator to use for the comparison. The value resolved at the `name` will be on the left-hand side of the operator, and the `values` field will be on the right-hand side.",
    )
    values: list[str] = Field(
        ...,
        description="Values to compare against the resolved `name` value. All values are encoded as strings. Refer to the table in the documentation for how values should be encoded, and which operators are supported for each type.",
    )

    @field_validator("operator")
    def validate_operator_enum(cls, value):
        """Validate the operator enum."""
        if value not in {"in", "not in"}:
            raise UserInputValidationError("must be one of enum values ('in', 'not in')")
        return value


class EvmDataCondition(BaseModel):
    """A single condition to apply against the function and encoded arguments in the transaction's `data` field. Each `parameter` configuration must be successfully evaluated against the corresponding function argument in order for a policy to be accepted."""

    function: str = Field(
        ...,
        description="The name of a smart contract function being called.",
    )
    params: None | list[EvmDataParameterCondition | EvmDataParameterConditionList] = Field(
        default=None,
        description="The path to the field to compare against this criterion. To reference deeply nested fields, use dot notation (e.g., 'order.buyer').",
    )


class EvmDataCriterion(BaseModel):
    """Type representing a 'evmData' criterion that can be used to govern the behavior of projects and accounts."""

    type: Literal["evmData"] = Field(
        "evmData",
        description="The type of criterion, must be 'evmData' for EVM transaction data rules.",
    )
    abi: KnownAbiType | AbiInner = Field(
        ...,
        description="The ABI of the smart contract being called. This can be a partial structure with only specific functions.",
    )
    conditions: list[EvmDataCondition] = Field(
        ...,
        description="A list of conditions to apply against the function and encoded arguments in the transaction's `data` field. Each condition must be met in order for this policy to be accepted or rejected.",
    )


class SendEvmTransactionRule(BaseModel):
    """Type representing a 'sendEvmTransaction' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the transaction, 'reject' will block it.",
    )
    operation: Literal["sendEvmTransaction"] = Field(
        "sendEvmTransaction",
        description="The operation to which this rule applies. Must be 'sendEvmTransaction'.",
    )
    criteria: list[
        EthValueCriterion
        | EvmAddressCriterion
        | EvmNetworkCriterion
        | EvmDataCriterion
        | NetUSDChangeCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SignEvmHashRule(BaseModel):
    """Type representing a 'signEvmHash' policy rule that can accept or reject specific operations."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow signing, 'reject' will block it.",
    )
    operation: Literal["signEvmHash"] = Field(
        "signEvmHash",
        description="The operation to which this rule applies. Must be 'signEvmHash'.",
    )


class SignEndUserEvmHashRule(BaseModel):
    """Type representing a 'signEndUserEvmHash' policy rule that can accept or reject specific operations."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow signing, 'reject' will block it.",
    )
    operation: Literal["signEndUserEvmHash"] = Field(
        "signEndUserEvmHash",
        description="The operation to which this rule applies. Must be 'signEndUserEvmHash'.",
    )


class EvmMessageCriterion(BaseModel):
    """Type representing a 'evmMessage' criterion that can be used to govern the behavior of projects and accounts."""

    type: Literal["evmMessage"] = Field(
        "evmMessage",
        description="The type of criterion, must be 'evmMessage' for EVM message-based rules.",
    )
    match: str = Field(
        ...,
        description="A regular expression the message is matched against. Accepts valid regular expression syntax described by [RE2](https://github.com/google/re2/wiki/Syntax).",
    )


class SignEvmMessageRule(BaseModel):
    """Type representing a 'signEvmMessage' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow signing, 'reject' will block it.",
    )
    operation: Literal["signEvmMessage"] = Field(
        "signEvmMessage",
        description="The operation to which this rule applies. Must be 'signEvmMessage'.",
    )
    criteria: list[EvmMessageCriterion] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class EvmTypedAddressCondition(BaseModel):
    """Type representing an EVM typed address condition."""

    addresses: list[str] = Field(
        ...,
        description="Array of EVM addresses to compare against. Each address must be a 0x-prefixed 40-character hexadecimal string. Limited to a maximum of 100 addresses per condition.",
    )
    operator: Literal["in", "not in"] = Field(
        ...,
        description="The operator to use for evaluating addresses. 'in' checks if an address is in the provided list. 'not in' checks if an address is not in the provided list.",
    )
    path: str = Field(
        ...,
        description="The path to the field to compare against this criterion. To reference deeply nested fields, use dot notation (e.g., 'order.buyer').",
    )

    @field_validator("addresses")
    def validate_addresses_length(cls, v):
        """Validate the number of addresses."""
        if len(v) > 300:
            raise UserInputValidationError("Maximum of 300 addresses allowed")
        return v

    @field_validator("addresses")
    def validate_addresses_format(cls, v):
        """Validate each address has 0x prefix and is correct length and format."""
        for addr in v:
            if not re.match(r"^0x[0-9a-fA-F]{40}$", addr):
                raise UserInputValidationError(
                    r"must validate the regular expression /^0x[0-9a-fA-F]{40}$/"
                )
        return v


class EvmTypedNumericalCondition(BaseModel):
    """Type representing an EVM typed numerical condition."""

    value: str = Field(
        ...,
        description="The numerical value to compare against, as a string. Must contain only digits.",
    )
    operator: Literal[">", "<", ">=", "<=", "=="] = Field(
        ...,
        description="The comparison operator to use.",
    )
    path: str = Field(
        ...,
        description="The path to the field to compare against this criterion. To reference deeply nested fields, use dot notation (e.g., 'order.price').",
    )

    @field_validator("value")
    def validate_value(cls, v: str) -> str:
        """Validate that value contains only digits."""
        if not v.isdigit():
            raise UserInputValidationError("value must contain only digits")
        return v


class EvmTypedStringCondition(BaseModel):
    """Type representing an EVM typed string condition."""

    match: str = Field(
        ...,
        description="A regular expression the string field is matched against. Accepts valid regular expression syntax described by [RE2](https://github.com/google/re2/wiki/Syntax).",
    )
    path: str = Field(
        ...,
        description="The path to the field to compare against this criterion. To reference deeply nested fields, use dot notation (e.g., 'metadata.description').",
    )


class SignEvmTypedDataTypes(BaseModel):
    """The EIP-712 type definitions for the typed data."""

    types: dict[str, list[dict[str, str]]] = Field(
        ...,
        description="EIP-712 compliant map of model names to model definitions.",
    )
    primaryType: str = Field(
        ...,
        description="The name of the root EIP-712 type. This value must be included in the `types` object.",
    )


class SignEvmTypedDataFieldCriterion(BaseModel):
    """Type representing a 'evmTypedDataField' criterion for SignEvmTypedData rule."""

    type: Literal["evmTypedDataField"] = Field(
        "evmTypedDataField",
        description="The type of criterion, must be 'evmTypedDataField' for typed data field-based rules.",
    )
    types: SignEvmTypedDataTypes = Field(
        ...,
        description="The EIP-712 type definitions for the typed data. Must include at minimum the primary type being signed.",
    )
    conditions: list[
        EvmTypedAddressCondition | EvmTypedNumericalCondition | EvmTypedStringCondition
    ] = Field(
        ...,
        description="Array of conditions to apply against typed data fields. Each condition specifies how to validate a specific field within the typed data.",
    )


class SignEvmTypedDataVerifyingContractCriterion(BaseModel):
    """Type representing a 'evmTypedDataVerifyingContract' criterion for SignEvmTypedData rule."""

    type: Literal["evmTypedDataVerifyingContract"] = Field(
        "evmTypedDataVerifyingContract",
        description="The type of criterion, must be 'evmTypedDataVerifyingContract' for verifying contract-based rules.",
    )
    addresses: list[str] = Field(
        ...,
        description="Array of EVM addresses allowed or disallowed as verifying contracts. Each address must be a 0x-prefixed 40-character hexadecimal string. Limited to a maximum of 100 addresses per criterion.",
    )
    operator: Literal["in", "not in"] = Field(
        ...,
        description="The operator to use for evaluating verifying contract addresses. 'in' checks if the verifying contract is in the provided list. 'not in' checks if the verifying contract is not in the provided list.",
    )

    @field_validator("addresses")
    def validate_addresses_length(cls, v):
        """Validate the number of addresses."""
        if len(v) > 300:
            raise UserInputValidationError("Maximum of 300 addresses allowed")
        return v

    @field_validator("addresses")
    def validate_addresses_format(cls, v):
        """Validate each address has 0x prefix and is correct length and format."""
        for addr in v:
            if not re.match(r"^0x[0-9a-fA-F]{40}$", addr):
                raise UserInputValidationError(
                    r"must validate the regular expression /^0x[0-9a-fA-F]{40}$/"
                )
        return v


class SignEvmTypedDataRule(BaseModel):
    """Type representing a 'signEvmTypedData' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the signing, 'reject' will block it.",
    )
    operation: Literal["signEvmTypedData"] = Field(
        "signEvmTypedData",
        description="The operation to which this rule applies. Must be 'signEvmTypedData'.",
    )
    criteria: list[SignEvmTypedDataFieldCriterion | SignEvmTypedDataVerifyingContractCriterion] = (
        Field(
            ...,
            description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
        )
    )


class SignEvmTransactionRule(BaseModel):
    """Type representing a 'signEvmTransaction' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the transaction, 'reject' will block it.",
    )
    operation: Literal["signEvmTransaction"] = Field(
        "signEvmTransaction",
        description="The operation to which this rule applies. Must be 'signEvmTransaction'.",
    )
    criteria: list[
        EthValueCriterion | EvmAddressCriterion | EvmDataCriterion | NetUSDChangeCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SolAddressCriterion(BaseModel):
    """Type for Solana address criterions."""

    type: Literal["solAddress"] = Field(
        "solAddress",
        description="The type of criterion, must be 'solAddress' for Solana address-based rules.",
    )
    addresses: list[str] = Field(
        ...,
        description="The list of Solana addresses to compare against. Each address must be a valid Base58-encoded Solana address (32-44 characters).",
    )
    operator: Literal["in", "not in"] = Field(
        ...,
        description="The operator to use for evaluating transaction addresses. 'in' checks if an address is in the provided list. 'not in' checks if an address is not in the provided list.",
    )

    @field_validator("addresses")
    def validate_address_format(cls, v):
        """Validate the address format."""
        sol_address_regex = re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")
        for address in v:
            if not sol_address_regex.match(address):
                raise UserInputValidationError(f"Invalid address format: {address}")
        return v


class SolValueCriterion(BaseModel):
    """Type representing a 'solValue' criterion for SOL value-based rules."""

    type: Literal["solValue"] = Field(
        "solValue",
        description="The type of criterion, must be 'solValue' for SOL value-based rules.",
    )
    solValue: str = Field(
        ...,
        description="The SOL value amount in lamports to compare against, as a string. Must contain only digits.",
    )
    operator: Literal[">", ">=", "<", "<=", "=="] = Field(
        ...,
        description="The comparison operator to use for evaluating transaction SOL values against the threshold.",
    )

    @field_validator("solValue")
    def validate_sol_value(cls, v: str) -> str:
        """Validate that solValue contains only digits."""
        if not v.isdigit():
            raise UserInputValidationError("solValue must contain only digits")
        return v


class SplAddressCriterion(BaseModel):
    """Type representing a 'splAddress' criterion for SPL address-based rules."""

    type: Literal["splAddress"] = Field(
        "splAddress",
        description="The type of criterion, must be 'splAddress' for SPL address-based rules.",
    )
    addresses: list[str] = Field(
        ...,
        description="Array of Solana addresses to compare against for SPL token transfer recipients. Each address must be a valid Base58-encoded Solana address (32-44 characters).",
    )
    operator: Literal["in", "not in"] = Field(
        ...,
        description="The operator to use for evaluating SPL token transfer recipient addresses. 'in' checks if an address is in the provided list. 'not in' checks if an address is not in the provided list.",
    )

    @field_validator("addresses")
    def validate_address_format(cls, v):
        """Validate the address format."""
        sol_address_regex = re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")
        for address in v:
            if not sol_address_regex.match(address):
                raise UserInputValidationError(f"Invalid address format: {address}")
        return v


class SplValueCriterion(BaseModel):
    """Type representing a 'splValue' criterion for SPL token value-based rules."""

    type: Literal["splValue"] = Field(
        "splValue",
        description="The type of criterion, must be 'splValue' for SPL token value-based rules.",
    )
    splValue: str = Field(
        ...,
        description="The SPL token value amount to compare against, as a string. Must contain only digits.",
    )
    operator: Literal[">", ">=", "<", "<=", "=="] = Field(
        ...,
        description="The comparison operator to use for evaluating SPL token values against the threshold.",
    )

    @field_validator("splValue")
    def validate_spl_value(cls, v: str) -> str:
        """Validate that splValue contains only digits."""
        if not v.isdigit():
            raise UserInputValidationError("splValue must contain only digits")
        return v


class MintAddressCriterion(BaseModel):
    """Type representing a 'mintAddress' criterion for token mint address-based rules."""

    type: Literal["mintAddress"] = Field(
        "mintAddress",
        description="The type of criterion, must be 'mintAddress' for token mint address-based rules.",
    )
    addresses: list[str] = Field(
        ...,
        description="Array of Solana addresses to compare against for token mint addresses. Each address must be a valid Base58-encoded Solana address (32-44 characters).",
    )
    operator: Literal["in", "not in"] = Field(
        ...,
        description="The operator to use for evaluating token mint addresses. 'in' checks if an address is in the provided list. 'not in' checks if an address is not in the provided list.",
    )

    @field_validator("addresses")
    def validate_address_format(cls, v):
        """Validate the address format."""
        sol_address_regex = re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")
        for address in v:
            if not sol_address_regex.match(address):
                raise UserInputValidationError(f"Invalid address format: {address}")
        return v


class SolDataParameterCondition(BaseModel):
    """Solana data parameter condition for single value comparisons."""

    name: str = Field(
        ...,
        description="The parameter name",
    )
    operator: Literal[">", ">=", "<", "<=", "=="] = Field(
        ...,
        description="The operator to use for the comparison",
    )
    value: str = Field(
        ...,
        description="The value to compare against",
    )


class SolDataParameterConditionList(BaseModel):
    """Solana data parameter condition for list value comparisons."""

    name: str = Field(
        ...,
        description="The parameter name",
    )
    operator: Literal["in", "not in"] = Field(
        ...,
        description="The operator to use for the comparison",
    )
    values: list[str] = Field(
        ...,
        description="The values to compare against",
    )


class SolDataCondition(BaseModel):
    """Solana data condition."""

    instruction: str = Field(
        ...,
        description="The instruction name",
    )
    params: list[SolDataParameterCondition | SolDataParameterConditionList] | None = Field(
        default=None,
        description="Parameter conditions for the instruction",
    )


class SolDataCriterion(BaseModel):
    """Type representing a 'solData' criterion for Solana data-based rules."""

    type: Literal["solData"] = Field(
        "solData",
        description="The type of criterion, must be 'solData' for Solana data-based rules.",
    )
    idls: list[KnownIdlType | Idl] = Field(
        ...,
        description="List of IDL specifications. Can contain known program names (strings) or custom IDL objects.",
    )
    conditions: list[SolDataCondition] = Field(
        ...,
        description="A list of conditions to apply against the transaction instruction. Only one condition must evaluate to true for this criterion to be met.",
    )


class ProgramIdCriterion(BaseModel):
    """Type representing a 'programId' criterion for program ID-based rules."""

    type: Literal["programId"] = Field(
        "programId",
        description="The type of criterion, must be 'programId' for program ID-based rules.",
    )
    programIds: list[str] = Field(
        ...,
        description="Array of Solana program IDs to compare against. Each program ID must be a valid Base58-encoded Solana address (32-44 characters).",
    )
    operator: Literal["in", "not in"] = Field(
        ...,
        description="The operator to use for evaluating transaction program IDs. 'in' checks if a program ID is in the provided list. 'not in' checks if a program ID is not in the provided list.",
    )

    @field_validator("programIds")
    def validate_program_id_format(cls, v):
        """Validate the program ID format."""
        sol_address_regex = re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")
        for program_id in v:
            if not sol_address_regex.match(program_id):
                raise UserInputValidationError(f"Invalid program ID format: {program_id}")
        return v


class SolNetworkCriterion(BaseModel):
    """Type representing a 'solNetwork' criterion for network-based rules."""

    type: Literal["solNetwork"] = Field(
        "solNetwork",
        description="The type of criterion, must be 'solNetwork' for network-based rules.",
    )
    networks: list[Literal["solana-devnet", "solana"]] = Field(
        ...,
        description="Array of Solana networks to compare against.",
    )
    operator: Literal["in", "not in"] = Field(
        ...,
        description="The operator to use for evaluating transaction network. 'in' checks if the network is in the provided list. 'not in' checks if the network is not in the provided list.",
    )


class SolMessageCriterion(BaseModel):
    """Type representing a 'solMessage' criterion for message-based rules."""

    type: Literal["solMessage"] = Field(
        "solMessage",
        description="The type of criterion, must be 'solMessage' for message-based rules.",
    )
    match: str = Field(
        ...,
        description="A regular expression pattern to match against the message.",
    )


class SignSolanaTransactionRule(BaseModel):
    """Type representing a 'signSolTransaction' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the transaction, 'reject' will block it.",
    )
    operation: Literal["signSolTransaction"] = Field(
        "signSolTransaction",
        description="The operation to which this rule applies. Must be 'signSolTransaction'.",
    )
    criteria: list[
        SolAddressCriterion
        | SolValueCriterion
        | SplAddressCriterion
        | SplValueCriterion
        | MintAddressCriterion
        | SolDataCriterion
        | ProgramIdCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SendSolanaTransactionRule(BaseModel):
    """Type representing a 'sendSolTransaction' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the transaction, 'reject' will block it.",
    )
    operation: Literal["sendSolTransaction"] = Field(
        "sendSolTransaction",
        description="The operation to which this rule applies. Must be 'sendSolTransaction'.",
    )
    criteria: list[
        SolAddressCriterion
        | SolValueCriterion
        | SplAddressCriterion
        | SplValueCriterion
        | MintAddressCriterion
        | SolDataCriterion
        | ProgramIdCriterion
        | SolNetworkCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SignSolMessageRule(BaseModel):
    """Type representing a 'signSolMessage' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the message signing, 'reject' will block it.",
    )
    operation: Literal["signSolMessage"] = Field(
        "signSolMessage",
        description="The operation to which this rule applies. Must be 'signSolMessage'.",
    )
    criteria: list[SolMessageCriterion] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SignEndUserEvmTransactionRule(BaseModel):
    """Type representing a 'signEndUserEvmTransaction' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the transaction, 'reject' will block it.",
    )
    operation: Literal["signEndUserEvmTransaction"] = Field(
        "signEndUserEvmTransaction",
        description="The operation to which this rule applies. Must be 'signEndUserEvmTransaction'.",
    )
    criteria: list[
        EthValueCriterion | EvmAddressCriterion | EvmDataCriterion | NetUSDChangeCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SendEndUserEvmTransactionRule(BaseModel):
    """Type representing a 'sendEndUserEvmTransaction' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the transaction, 'reject' will block it.",
    )
    operation: Literal["sendEndUserEvmTransaction"] = Field(
        "sendEndUserEvmTransaction",
        description="The operation to which this rule applies. Must be 'sendEndUserEvmTransaction'.",
    )
    criteria: list[
        EthValueCriterion
        | EvmAddressCriterion
        | EvmNetworkCriterion
        | EvmDataCriterion
        | NetUSDChangeCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SignEndUserEvmMessageRule(BaseModel):
    """Type representing a 'signEndUserEvmMessage' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow signing, 'reject' will block it.",
    )
    operation: Literal["signEndUserEvmMessage"] = Field(
        "signEndUserEvmMessage",
        description="The operation to which this rule applies. Must be 'signEndUserEvmMessage'.",
    )
    criteria: list[EvmMessageCriterion] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SignEndUserEvmTypedDataRule(BaseModel):
    """Type representing a 'signEndUserEvmTypedData' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the signing, 'reject' will block it.",
    )
    operation: Literal["signEndUserEvmTypedData"] = Field(
        "signEndUserEvmTypedData",
        description="The operation to which this rule applies. Must be 'signEndUserEvmTypedData'.",
    )
    criteria: list[SignEvmTypedDataFieldCriterion | SignEvmTypedDataVerifyingContractCriterion] = (
        Field(
            ...,
            description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
        )
    )


class SignEndUserSolTransactionRule(BaseModel):
    """Type representing a 'signEndUserSolTransaction' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the transaction, 'reject' will block it.",
    )
    operation: Literal["signEndUserSolTransaction"] = Field(
        "signEndUserSolTransaction",
        description="The operation to which this rule applies. Must be 'signEndUserSolTransaction'.",
    )
    criteria: list[
        SolAddressCriterion
        | SolValueCriterion
        | SplAddressCriterion
        | SplValueCriterion
        | MintAddressCriterion
        | SolDataCriterion
        | ProgramIdCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SendEndUserSolTransactionRule(BaseModel):
    """Type representing a 'sendEndUserSolTransaction' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the transaction, 'reject' will block it.",
    )
    operation: Literal["sendEndUserSolTransaction"] = Field(
        "sendEndUserSolTransaction",
        description="The operation to which this rule applies. Must be 'sendEndUserSolTransaction'.",
    )
    criteria: list[
        SolAddressCriterion
        | SolValueCriterion
        | SplAddressCriterion
        | SplValueCriterion
        | MintAddressCriterion
        | SolDataCriterion
        | ProgramIdCriterion
        | SolNetworkCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SignEndUserSolMessageRule(BaseModel):
    """Type representing a 'signEndUserSolMessage' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the message signing, 'reject' will block it.",
    )
    operation: Literal["signEndUserSolMessage"] = Field(
        "signEndUserSolMessage",
        description="The operation to which this rule applies. Must be 'signEndUserSolMessage'.",
    )
    criteria: list[SolMessageCriterion] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SendEndUserEvmAssetRule(BaseModel):
    """Type representing a 'sendEndUserEvmAsset' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the operation, 'reject' will block it.",
    )
    operation: Literal["sendEndUserEvmAsset"] = Field(
        "sendEndUserEvmAsset",
        description="The operation to which this rule applies. Must be 'sendEndUserEvmAsset'.",
    )
    criteria: list[EvmNetworkCriterion | EvmDataCriterion | NetUSDChangeCriterion] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SendEndUserSolAssetRule(BaseModel):
    """Type representing a 'sendEndUserSolAsset' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the operation, 'reject' will block it.",
    )
    operation: Literal["sendEndUserSolAsset"] = Field(
        "sendEndUserSolAsset",
        description="The operation to which this rule applies. Must be 'sendEndUserSolAsset'.",
    )
    criteria: list[
        SplAddressCriterion | SplValueCriterion | SolDataCriterion | SolNetworkCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class CreateEndUserEvmSwapRule(BaseModel):
    """Type representing a 'createEndUserEvmSwap' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the operation, 'reject' will block it.",
    )
    operation: Literal["createEndUserEvmSwap"] = Field(
        "createEndUserEvmSwap",
        description="The operation to which this rule applies. Must be 'createEndUserEvmSwap'.",
    )
    criteria: list[EvmNetworkCriterion | EvmDataCriterion | NetUSDChangeCriterion] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class PrepareUserOperationRule(BaseModel):
    """Type representing a 'prepareUserOperation' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the user operation preparation, 'reject' will block it.",
    )
    operation: Literal["prepareUserOperation"] = Field(
        "prepareUserOperation",
        description="The operation to which this rule applies. Must be 'prepareUserOperation'.",
    )
    criteria: list[
        EthValueCriterion
        | EvmAddressCriterion
        | EvmNetworkCriterion
        | EvmDataCriterion
        | NetUSDChangeCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SendUserOperationRule(BaseModel):
    """Type representing a 'sendUserOperation' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the user operation, 'reject' will block it.",
    )
    operation: Literal["sendUserOperation"] = Field(
        "sendUserOperation",
        description="The operation to which this rule applies. Must be 'sendUserOperation'.",
    )
    criteria: list[
        EthValueCriterion | EvmAddressCriterion | EvmDataCriterion | NetUSDChangeCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


class SendEndUserOperationRule(BaseModel):
    """Type representing a 'sendEndUserOperation' policy rule that can accept or reject specific operations based on a set of criteria."""

    action: Action = Field(
        ...,
        description="Determines whether matching the rule will cause a request to be rejected or accepted. 'accept' will allow the user operation, 'reject' will block it.",
    )
    operation: Literal["sendEndUserOperation"] = Field(
        "sendEndUserOperation",
        description="The operation to which this rule applies. Must be 'sendEndUserOperation'.",
    )
    criteria: list[
        EthValueCriterion
        | EvmAddressCriterion
        | EvmNetworkCriterion
        | EvmDataCriterion
        | NetUSDChangeCriterion
    ] = Field(
        ...,
        description="The set of criteria that must be matched for this rule to apply. Must be compatible with the specified operation type.",
    )


"""Type representing the scope of a policy.
Determines whether the policy applies at the project level or account level."""
PolicyScope = Literal["project", "account"]


"""Type selecting whether a policy request uses the project or the entity policy group.
Omitting it sends no groupType and uses the project."""
PolicyGroupType = Literal["project", "entity"]


"""Type representing a policy rule that can accept or reject specific operations based on a set of criteria."""
Rule = (
    SendEvmTransactionRule
    | SignEvmTransactionRule
    | SignEvmHashRule
    | SignEvmMessageRule
    | SignEvmTypedDataRule
    | SignSolanaTransactionRule
    | SendSolanaTransactionRule
    | SignSolMessageRule
    | PrepareUserOperationRule
    | SendUserOperationRule
    | SendEndUserOperationRule
    | SignEndUserEvmTransactionRule
    | SendEndUserEvmTransactionRule
    | SignEndUserEvmMessageRule
    | SignEndUserEvmTypedDataRule
    | SignEndUserEvmHashRule
    | SignEndUserSolTransactionRule
    | SendEndUserSolTransactionRule
    | SignEndUserSolMessageRule
    | SendEndUserEvmAssetRule
    | SendEndUserSolAssetRule
    | CreateEndUserEvmSwapRule
)


class Policy(BaseModel):
    """A single Policy that can be used to govern the behavior of projects and accounts."""

    id: str = Field(..., description="The unique identifier for the policy.")
    description: str | None = Field(
        None, description="An optional human-readable description of the policy."
    )
    scope: PolicyScope = Field(
        ...,
        description="The scope of the policy. Only one project-level policy can exist at any time.",
    )
    status: Literal["active", "paused"] = Field(
        "active", description="The current evaluation status of the policy."
    )
    paused_at: str | None = Field(
        None,
        description="The ISO 8601 timestamp at which the Policy was paused. Present only when status is paused.",
    )
    resume_at: str | None = Field(
        None,
        description="The ISO 8601 timestamp at which a paused Policy resumes automatically. Absent for an indefinite pause.",
    )
    rules: list[Rule] = Field(..., description="A list of rules that comprise the policy.")
    created_at: str = Field(
        ..., description="The ISO 8601 timestamp at which the Policy was created."
    )
    updated_at: str = Field(
        ..., description="The ISO 8601 timestamp at which the Policy was last updated."
    )


class ListPoliciesResult(BaseModel):
    """The result of listing policies."""

    policies: list[Policy] = Field(description="The policies.")
    next_page_token: str | None = Field(
        None,
        description="The next page token to paginate through the policies. "
        "If None, there are no more policies to paginate through.",
    )


class CreatePolicyOptions(BaseModel):
    """The options to create a policy."""

    scope: PolicyScope = Field(
        ...,
        description="The scope of the policy. Only one project-level policy can exist at any time.",
    )
    description: str | None = Field(
        None,
        description="An optional human-readable description of the policy.",
    )
    rules: list[Rule] = Field(
        ...,
        description="A list of rules that comprise the policy.",
    )


class UpdatePolicyOptions(BaseModel):
    """The options to update a policy."""

    description: str | None = Field(
        None,
        description="An optional human-readable description of the policy.",
    )
    rules: list[Rule] = Field(
        ...,
        description="A list of rules that comprise the policy.",
    )
