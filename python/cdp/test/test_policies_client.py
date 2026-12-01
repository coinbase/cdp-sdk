from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest

from cdp.api_clients import ApiClients
from cdp.openapi_client.cdp_api_client import CdpApiClient
from cdp.openapi_client.exceptions import ApiException
from cdp.openapi_client.models.create_policy_request import CreatePolicyRequest
from cdp.openapi_client.models.idl import Idl
from cdp.openapi_client.models.known_idl_type import KnownIdlType
from cdp.openapi_client.models.list_policies200_response import ListPolicies200Response
from cdp.openapi_client.models.pause_policy_request import PausePolicyRequest
from cdp.openapi_client.models.policy_simulation_result import PolicySimulationResult
from cdp.openapi_client.models.sign_evm_transaction_simulation_input import (
    SignEvmTransactionSimulationInput,
)
from cdp.openapi_client.models.simulate_policies_request import SimulatePoliciesRequest
from cdp.openapi_client.models.unmatched_policy_rule import UnmatchedPolicyRule
from cdp.openapi_client.models.update_policy_request import UpdatePolicyRequest
from cdp.policies.request_transformer import map_request_rules_to_openapi_format
from cdp.policies.types import (
    CreatePolicyOptions,
    EvmAddressCriterion,
    EvmNetworkCriterion,
    MintAddressCriterion,
    NetUSDChangeCriterion,
    PrepareUserOperationRule,
    ProgramIdCriterion,
    SendEndUserEvmTransactionRule,
    SendEndUserOperationRule,
    SendEndUserSolTransactionRule,
    SendEvmTransactionRule,
    SendSolanaTransactionRule,
    SignEndUserEvmMessageRule,
    SignEndUserEvmTransactionRule,
    SignEndUserSolMessageRule,
    SignEndUserSolTransactionRule,
    SignEvmTransactionRule,
    SignSolanaTransactionRule,
    SignSolMessageRule,
    SolAddressCriterion,
    SolDataCondition,
    SolDataCriterion,
    SolDataParameterCondition,
    SolDataParameterConditionList,
    SolMessageCriterion,
    SolNetworkCriterion,
    SolValueCriterion,
    SplAddressCriterion,
    SplValueCriterion,
    UpdatePolicyOptions,
)
from cdp.policies_client import PoliciesClient


def test_init():
    """Test the initialization of the EvmClient."""
    client = PoliciesClient(
        api_clients=ApiClients(
            CdpApiClient(
                api_key_id="test_api_key_id",
                api_key_secret="test_api_key_secret",
                wallet_secret="test_wallet_secret",
            )
        )
    )

    assert client.api_clients._cdp_client.api_key_id == "test_api_key_id"
    assert client.api_clients._cdp_client.api_key_secret == "test_api_key_secret"
    assert client.api_clients._cdp_client.wallet_secret == "test_wallet_secret"
    assert hasattr(client, "api_clients")


@pytest.mark.asyncio
async def test_create_policy(openapi_policy_model_factory, policy_model_factory):
    """Test the creation of a policy."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()

    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope=policy_model.scope,
        description=policy_model.description,
        rules=policy_model.rules,
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_sign_end_user_evm_transaction_rule(
    openapi_policy_model_factory, policy_model_factory
):
    """Test that a policy can be created with a SignEndUserEvmTransactionRule."""
    openapi_policy_model = openapi_policy_model_factory()

    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="EndUser EVM Transaction Policy",
        rules=[
            SignEndUserEvmTransactionRule(
                action="accept",
                operation="signEndUserEvmTransaction",
                criteria=[
                    EvmAddressCriterion(
                        type="evmAddress",
                        addresses=["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
                        operator="in",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_send_end_user_evm_transaction_rule(
    openapi_policy_model_factory, policy_model_factory
):
    """Test that a policy can be created with a SendEndUserEvmTransactionRule."""
    openapi_policy_model = openapi_policy_model_factory()

    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="EndUser EVM Send Transaction Policy",
        rules=[
            SendEndUserEvmTransactionRule(
                action="reject",
                operation="sendEndUserEvmTransaction",
                criteria=[
                    EvmAddressCriterion(
                        type="evmAddress",
                        addresses=["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
                        operator="not in",
                    ),
                    NetUSDChangeCriterion(
                        type="netUSDChange",
                        changeCents=10000,
                        operator=">=",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_sign_end_user_sol_transaction_rule(
    openapi_policy_model_factory, policy_model_factory
):
    """Test that a policy can be created with a SignEndUserSolTransactionRule."""
    openapi_policy_model = openapi_policy_model_factory()

    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="EndUser SOL Transaction Policy",
        rules=[
            SignEndUserSolTransactionRule(
                action="accept",
                operation="signEndUserSolTransaction",
                criteria=[
                    SolAddressCriterion(
                        type="solAddress",
                        addresses=["HpabPRRCFbBKSuJr5PdkVvQc85FyxyTWkFM2obBRSvHT"],
                        operator="in",
                    ),
                    ProgramIdCriterion(
                        type="programId",
                        programIds=["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"],
                        operator="in",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_sign_end_user_sol_message_rule(
    openapi_policy_model_factory, policy_model_factory
):
    """Test that a policy can be created with a SignEndUserSolMessageRule."""
    openapi_policy_model = openapi_policy_model_factory()

    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="EndUser SOL Message Policy",
        rules=[
            SignEndUserSolMessageRule(
                action="reject",
                operation="signEndUserSolMessage",
                criteria=[
                    SolMessageCriterion(
                        type="solMessage",
                        match="^hello ([a-z]+)$",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_multiple_end_user_rules(
    openapi_policy_model_factory, policy_model_factory
):
    """Test that a policy can be created with multiple EndUser rules."""
    openapi_policy_model = openapi_policy_model_factory()

    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Multiple EndUser Rules Policy",
        rules=[
            SignEndUserEvmTransactionRule(
                action="accept",
                operation="signEndUserEvmTransaction",
                criteria=[
                    EvmAddressCriterion(
                        type="evmAddress",
                        addresses=["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
                        operator="in",
                    ),
                ],
            ),
            SendEndUserSolTransactionRule(
                action="reject",
                operation="sendEndUserSolTransaction",
                criteria=[
                    SolAddressCriterion(
                        type="solAddress",
                        addresses=["HpabPRRCFbBKSuJr5PdkVvQc85FyxyTWkFM2obBRSvHT"],
                        operator="not in",
                    ),
                    SolNetworkCriterion(
                        type="solNetwork",
                        networks=["solana"],
                        operator="in",
                    ),
                ],
            ),
            SignEndUserEvmMessageRule(
                action="accept",
                operation="signEndUserEvmMessage",
                criteria=[],
            ),
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_update_policy(openapi_policy_model_factory, policy_model_factory):
    """Test the update of a policy."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.update_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()

    client = PoliciesClient(api_clients=mock_api_clients)

    update_options = UpdatePolicyOptions(
        description=policy_model.description,
        rules=policy_model.rules,
    )

    result = await client.update_policy(openapi_policy_model.id, update_options)

    mock_policies_api.update_policy.assert_called_once_with(
        policy_id=openapi_policy_model.id,
        update_policy_request=UpdatePolicyRequest(
            description=policy_model.description,
            rules=map_request_rules_to_openapi_format(update_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id == policy_model.id
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
@pytest.mark.parametrize("resume_at_format", [None, "datetime", "iso_z", "iso_lower_z"])
async def test_pause_policy(openapi_policy_model_factory, resume_at_format):
    """Forward optional resume times and idempotency keys and return pause metadata."""
    future_resume_at = datetime.now(timezone.utc) + timedelta(days=1)
    expected_resume_at = future_resume_at if resume_at_format is not None else None
    resume_at = expected_resume_at
    if resume_at_format == "iso_z":
        resume_at = future_resume_at.isoformat().replace("+00:00", "Z")
    if resume_at_format == "iso_lower_z":
        resume_at = future_resume_at.isoformat().replace("+00:00", "z")
    paused_at = datetime(2025, 1, 1, tzinfo=timezone.utc)
    openapi_policy_model = openapi_policy_model_factory(
        status="paused", paused_at=paused_at, resume_at=expected_resume_at
    )
    mock_api_clients = AsyncMock()
    mock_api_clients.policies.pause_policy.return_value = openapi_policy_model
    client = PoliciesClient(api_clients=mock_api_clients)

    with patch("cdp.policies_client.track_action") as track_action:
        result = await client.pause_policy(
            openapi_policy_model.id, resume_at=resume_at, idempotency_key="pause-key"
        )

    track_action.assert_called_once_with(action="pause_policy")
    mock_api_clients.policies.pause_policy.assert_awaited_once_with(
        policy_id=openapi_policy_model.id,
        pause_policy_request=(
            PausePolicyRequest(resume_at=expected_resume_at)
            if expected_resume_at is not None
            else None
        ),
        x_idempotency_key="pause-key",
        group_type=None,
    )
    assert result.status == "paused"
    assert result.paused_at == paused_at.isoformat()
    assert result.resume_at == (
        expected_resume_at.isoformat() if expected_resume_at is not None else None
    )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "resume_at,message",
    [
        (datetime.now(timezone.utc) - timedelta(days=1), "must be in the future"),
        ((datetime.now(timezone.utc) - timedelta(days=1)).isoformat(), "must be in the future"),
        (datetime.now() + timedelta(days=1), "timezone"),
        ((datetime.now() + timedelta(days=1)).isoformat(), "timezone"),
        ("invalid", "not a valid ISO 8601 timestamp"),
    ],
)
async def test_pause_policy_rejects_invalid_resume_at(resume_at, message):
    """Reject and track invalid resume times before awaiting the API."""
    mock_api_clients = AsyncMock()
    client = PoliciesClient(api_clients=mock_api_clients)

    with (
        patch("cdp.policies_client.track_error") as track_error,
        pytest.raises(ValueError, match=message) as raised,
    ):
        await client.pause_policy("123", resume_at=resume_at)

    mock_api_clients.policies.pause_policy.assert_not_awaited()
    track_error.assert_called_once_with(raised.value, "pause_policy")


@pytest.mark.asyncio
async def test_resume_policy(openapi_policy_model_factory):
    """Forward the idempotency key and return an active policy without pause metadata."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies.resume_policy.return_value = openapi_policy_model
    client = PoliciesClient(api_clients=mock_api_clients)

    with patch("cdp.policies_client.track_action") as track_action:
        result = await client.resume_policy(openapi_policy_model.id, idempotency_key="resume-key")

    track_action.assert_called_once_with(action="resume_policy")
    mock_api_clients.policies.resume_policy.assert_awaited_once_with(
        policy_id=openapi_policy_model.id,
        x_idempotency_key="resume-key",
        group_type=None,
    )
    assert result.status == "active"
    assert result.paused_at is None
    assert result.resume_at is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "method", ["create_policy", "update_policy", "get_policy_by_id", "list_policies"]
)
async def test_return_paused_policy(openapi_policy_model_factory, policy_model_factory, method):
    """Preserve pause metadata on every policy response path."""
    paused_at = datetime(2025, 1, 1, tzinfo=timezone.utc)
    resume_at = datetime.now(timezone.utc) + timedelta(days=1)
    openapi_policy_model = openapi_policy_model_factory(
        status="paused", paused_at=paused_at, resume_at=resume_at
    )
    expected = policy_model_factory(
        status="paused", paused_at=paused_at.isoformat(), resume_at=resume_at.isoformat()
    )
    mock_api_clients = AsyncMock()
    api_method = getattr(mock_api_clients.policies, method)
    api_method.return_value = (
        ListPolicies200Response(policies=[openapi_policy_model], next_page_token="next")
        if method == "list_policies"
        else openapi_policy_model
    )
    client = PoliciesClient(api_clients=mock_api_clients)

    if method == "create_policy":
        result = await client.create_policy(
            CreatePolicyOptions(scope=expected.scope, rules=expected.rules)
        )
    elif method == "update_policy":
        result = await client.update_policy(expected.id, UpdatePolicyOptions(rules=expected.rules))
    elif method == "get_policy_by_id":
        result = await client.get_policy_by_id(expected.id)
    else:
        listed = await client.list_policies()
        assert listed.next_page_token == "next"
        result = listed.policies[0]

    api_method.assert_awaited_once()
    assert result == expected


@pytest.mark.asyncio
async def test_get_policy_defaults_to_active(openapi_policy_model_factory):
    """Default missing API status to active for older policy responses."""
    openapi_policy_model = openapi_policy_model_factory(status=None)
    mock_api_clients = AsyncMock()
    mock_api_clients.policies.get_policy_by_id.return_value = openapi_policy_model
    client = PoliciesClient(api_clients=mock_api_clients)

    result = await client.get_policy_by_id(openapi_policy_model.id)

    assert result.status == "active"
    assert result.paused_at is None
    assert result.resume_at is None


@pytest.mark.asyncio
@pytest.mark.parametrize("method", ["pause_policy", "resume_policy"])
async def test_pause_resume_policy_api_exception(method):
    """Track and propagate pause and resume API exceptions."""
    error = ApiException(status=400, reason="Bad Request")
    mock_api_clients = AsyncMock()
    getattr(mock_api_clients.policies, method).side_effect = error
    client = PoliciesClient(api_clients=mock_api_clients)

    with (
        patch("cdp.policies_client.track_error") as track_error,
        pytest.raises(ApiException) as raised,
    ):
        await getattr(client, method)("123")

    assert raised.value is error
    track_error.assert_called_once_with(error, method)


@pytest.mark.asyncio
async def test_delete_policy():
    """Test the deletion of a policy."""
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.delete_policy = AsyncMock(return_value=None)

    client = PoliciesClient(api_clients=mock_api_clients)

    result = await client.delete_policy("123")

    mock_policies_api.delete_policy.assert_called_once_with(
        policy_id="123",
        x_idempotency_key=None,
        group_type=None,
    )
    assert result is None


@pytest.mark.asyncio
async def test_get_policy_by_id(openapi_policy_model_factory, policy_model_factory):
    """Test the retrieval of a policy by ID."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.get_policy_by_id = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()

    client = PoliciesClient(api_clients=mock_api_clients)

    result = await client.get_policy_by_id(openapi_policy_model.id)

    mock_policies_api.get_policy_by_id.assert_called_once_with(
        policy_id=openapi_policy_model.id,
        group_type=None,
    )
    assert result.id == policy_model.id
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.fixture
def simulation_input():
    """Return a concrete transaction simulation input."""
    return SignEvmTransactionSimulationInput(
        operation="signEvmTransaction",
        address="0x1234567890123456789012345678901234567890",
        transaction="0x02c0",
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("wrapped", [False, True])
@pytest.mark.parametrize(
    "action,reason", [("accept", "no_rule_for_operation"), ("reject", "no_rule_matched")]
)
async def test_simulate(simulation_input, wrapped, action, reason):
    """Return policy decisions unchanged and normalize simulation inputs."""
    unmatched_rule = UnmatchedPolicyRule.from_dict(
        {
            "policy": {
                "id": "12345678-1234-1234-1234-123456789012",
                "scope": "account",
                "updatedAt": "2026-01-01T00:00:00Z",
            },
            "ruleIndex": 0,
            "criterionIndex": 0,
            "criterion": {"type": "ethValue", "ethValue": "100", "operator": "<="},
            "observed": {"type": "ethValue", "ethValue": "101"},
        }
    )
    expected = PolicySimulationResult(
        action=action,
        reason=reason,
        unmatched_rules=[unmatched_rule] if action == "reject" else [],
        evaluated_policies=[unmatched_rule.policy],
    )
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.simulate_policies = AsyncMock(return_value=expected)
    client = PoliciesClient(api_clients=mock_api_clients)
    request = (
        SimulatePoliciesRequest(actual_instance=simulation_input) if wrapped else simulation_input
    )

    with patch("cdp.policies_client.track_action") as track_action:
        result = await client.simulate(request)

    track_action.assert_called_once_with(action="simulate_policies")
    assert result is expected
    mock_policies_api.simulate_policies.assert_awaited_once_with(
        simulate_policies_request=SimulatePoliciesRequest(actual_instance=simulation_input),
        group_type=None,
    )
    forwarded = mock_policies_api.simulate_policies.call_args.kwargs["simulate_policies_request"]
    assert isinstance(forwarded, SimulatePoliciesRequest)
    assert forwarded.actual_instance is simulation_input
    if wrapped:
        assert forwarded is request


@pytest.mark.asyncio
async def test_simulate_api_exception(simulation_input):
    """Track and propagate API exceptions."""
    error = ApiException(status=400, reason="Bad Request")
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.simulate_policies = AsyncMock(side_effect=error)
    client = PoliciesClient(api_clients=mock_api_clients)

    with (
        patch("cdp.policies_client.track_error") as track_error,
        pytest.raises(ApiException) as raised,
    ):
        await client.simulate(simulation_input)

    assert raised.value is error
    track_error.assert_called_once_with(error, "simulate_policies")


def test_simulate_request_round_trip(simulation_input):
    """Round-trip the operation discriminator through generated serialization."""
    payload = simulation_input.to_dict()

    request = SimulatePoliciesRequest.from_dict(payload)

    assert isinstance(request.actual_instance, SignEvmTransactionSimulationInput)
    assert request.to_dict() == payload


@pytest.mark.asyncio
async def test_list_policies(openapi_policy_model_factory, policy_model_factory):
    """Test the listing of policies."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.list_policies = AsyncMock(
        return_value=ListPolicies200Response(
            policies=[openapi_policy_model],
            next_page_token=None,
        )
    )

    policy_model = policy_model_factory()

    client = PoliciesClient(api_clients=mock_api_clients)

    # Test without scope
    result = await client.list_policies()

    mock_policies_api.list_policies.assert_called_with(
        page_size=None,
        page_token=None,
        scope=None,
        group_type=None,
    )
    assert result.policies == [policy_model]
    assert result.next_page_token is None

    # Test with scope
    result = await client.list_policies(scope="account")

    mock_policies_api.list_policies.assert_called_with(
        page_size=None,
        page_token=None,
        scope="account",
        group_type=None,
    )
    assert result.policies == [policy_model]
    assert result.next_page_token is None


@pytest.mark.asyncio
async def test_create_policy_with_sol_address_and_value_criteria(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with SOL value criterion."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Limit SOL transactions to 1 SOL and address",
        rules=[
            SignSolanaTransactionRule(
                action="reject",
                operation="signSolTransaction",
                criteria=[
                    SolValueCriterion(
                        type="solValue",
                        solValue="1000000000",
                        operator=">",
                    ),
                    SolAddressCriterion(
                        type="solAddress",
                        addresses=["9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin"],
                        operator="in",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_spl_address_value_and_mint_criteria(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with SPL address criterion."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Block SPL tokens, values and mint addresses",
        rules=[
            SendSolanaTransactionRule(
                action="reject",
                operation="sendSolTransaction",
                criteria=[
                    SplAddressCriterion(
                        type="splAddress",
                        addresses=["9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin"],
                        operator="in",
                    ),
                    SplValueCriterion(
                        type="splValue",
                        splValue="1000000",
                        operator=">=",
                    ),
                    MintAddressCriterion(
                        type="mintAddress",
                        addresses=["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"],
                        operator="in",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_netusdchange_criteria(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with netUSDChange criterion."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="netusd change",
        rules=[
            SignEvmTransactionRule(
                action="reject",
                operation="signEvmTransaction",
                criteria=[
                    NetUSDChangeCriterion(
                        type="netUSDChange",
                        changeCents=10000,
                        operator=">",
                    ),
                ],
            ),
            SendEvmTransactionRule(
                action="reject",
                operation="sendEvmTransaction",
                criteria=[
                    NetUSDChangeCriterion(
                        type="netUSDChange",
                        changeCents=10000,
                        operator=">",
                    ),
                ],
            ),
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_evmnetwork_criteria(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with evmNetwork criterion."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="evmnetwork",
        rules=[
            PrepareUserOperationRule(
                action="reject",
                operation="prepareUserOperation",
                criteria=[
                    EvmNetworkCriterion(
                        type="evmNetwork",
                        networks=[
                            "base-sepolia",
                            "base",
                            "arbitrum",
                            "optimism",
                            "zora",
                            "polygon",
                            "bnb",
                            "avalanche",
                            "ethereum",
                            "ethereum-sepolia",
                        ],
                        operator="in",
                    ),
                ],
            ),
            SendEvmTransactionRule(
                action="reject",
                operation="sendEvmTransaction",
                criteria=[
                    EvmNetworkCriterion(
                        type="evmNetwork",
                        networks=[
                            "base",
                            "base-sepolia",
                            "ethereum",
                            "ethereum-sepolia",
                            "avalanche",
                            "polygon",
                            "optimism",
                            "arbitrum",
                        ],
                        operator="in",
                    ),
                ],
            ),
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_send_end_user_operation_rule(
    openapi_policy_model_factory, policy_model_factory
):
    """Test that a policy can be created with a SendEndUserOperationRule."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="sendEndUserOperation policy",
        rules=[
            SendEndUserOperationRule(
                action="reject",
                operation="sendEndUserOperation",
                criteria=[
                    EvmNetworkCriterion(
                        type="evmNetwork",
                        networks=[
                            "base-sepolia",
                            "base",
                            "arbitrum",
                            "optimism",
                            "zora",
                            "polygon",
                            "bnb",
                            "avalanche",
                            "ethereum",
                            "ethereum-sepolia",
                        ],
                        operator="in",
                    ),
                ],
            ),
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_sol_data_known_idls(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with solData criterion using known IDLs."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Set limits on known Solana program instructions",
        rules=[
            SignSolanaTransactionRule(
                action="accept",
                operation="signSolTransaction",
                criteria=[
                    SolDataCriterion(
                        type="solData",
                        idls=[
                            KnownIdlType.SYSTEMPROGRAM,
                            KnownIdlType.TOKENPROGRAM,
                            KnownIdlType.ASSOCIATEDTOKENPROGRAM,
                        ],
                        conditions=[
                            SolDataCondition(
                                instruction="transfer",
                                params=[
                                    SolDataParameterCondition(
                                        name="lamports",
                                        operator="<=",
                                        value="1000000",
                                    ),
                                ],
                            ),
                            SolDataCondition(
                                instruction="transfer_checked",
                                params=[
                                    SolDataParameterCondition(
                                        name="amount",
                                        operator="<=",
                                        value="100000",
                                    ),
                                    SolDataParameterCondition(
                                        name="decimals",
                                        operator="==",
                                        value="6",
                                    ),
                                ],
                            ),
                            SolDataCondition(
                                instruction="create",
                            ),
                        ],
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_sol_data_custom_idls(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with solData criterion using custom IDLs."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Set limits on custom Solana program instructions",
        rules=[
            SignSolanaTransactionRule(
                action="accept",
                operation="signSolTransaction",
                criteria=[
                    SolDataCriterion(
                        type="solData",
                        idls=[
                            Idl(
                                address="11111111111111111111111111111111",
                                instructions=[
                                    {
                                        "name": "transfer",
                                        "discriminator": [163, 52, 200, 231, 140, 3, 69, 186],
                                        "args": [
                                            {
                                                "name": "lamports",
                                                "type": "u64",
                                            },
                                        ],
                                    }
                                ],
                            ),
                            Idl(
                                address="TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
                                instructions=[
                                    {
                                        "name": "transfer_checked",
                                        "discriminator": [119, 250, 202, 24, 253, 135, 244, 121],
                                        "args": [
                                            {
                                                "name": "amount",
                                                "type": "u64",
                                            },
                                            {
                                                "name": "decimals",
                                                "type": "u8",
                                            },
                                        ],
                                    }
                                ],
                            ),
                        ],
                        conditions=[
                            SolDataCondition(
                                instruction="transfer",
                                params=[
                                    SolDataParameterCondition(
                                        name="lamports",
                                        operator="<=",
                                        value="1000000",
                                    ),
                                ],
                            ),
                            SolDataCondition(
                                instruction="transfer_checked",
                                params=[
                                    SolDataParameterCondition(
                                        name="amount",
                                        operator="<=",
                                        value="100000",
                                    ),
                                ],
                            ),
                        ],
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_sol_data_list_parameter_conditions(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with solData criterion using list parameter conditions."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Set limits on token program instruction data",
        rules=[
            SignSolanaTransactionRule(
                action="accept",
                operation="signSolTransaction",
                criteria=[
                    SolDataCriterion(
                        type="solData",
                        idls=[KnownIdlType.TOKENPROGRAM],
                        conditions=[
                            SolDataCondition(
                                instruction="transfer_checked",
                                params=[
                                    SolDataParameterConditionList(
                                        name="decimals",
                                        operator="in",
                                        values=["6", "9"],
                                    ),
                                    SolDataParameterCondition(
                                        name="amount",
                                        operator="<=",
                                        value="1000000",
                                    ),
                                ],
                            ),
                        ],
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_sol_data_no_params(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with solData criterion without parameter conditions."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Allow instructions without params",
        rules=[
            SignSolanaTransactionRule(
                action="accept",
                operation="signSolTransaction",
                criteria=[
                    SolDataCriterion(
                        type="solData",
                        idls=[KnownIdlType.ASSOCIATEDTOKENPROGRAM],
                        conditions=[
                            SolDataCondition(
                                instruction="create",
                            ),
                            SolDataCondition(
                                instruction="create_idempotent",
                            ),
                        ],
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_sign_sol_transaction_program_id_criterion(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with signSolTransaction programId criterion."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Block transactions with specific program IDs",
        rules=[
            SignSolanaTransactionRule(
                action="reject",
                operation="signSolTransaction",
                criteria=[
                    ProgramIdCriterion(
                        type="programId",
                        programIds=[
                            "11111111111111111111111111111112",
                            "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
                        ],
                        operator="in",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_send_sol_transaction_program_id_criterion(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with sendSolTransaction programId criterion."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Allow only System Program transactions",
        rules=[
            SendSolanaTransactionRule(
                action="accept",
                operation="sendSolTransaction",
                criteria=[
                    ProgramIdCriterion(
                        type="programId",
                        programIds=["11111111111111111111111111111112"],
                        operator="in",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_send_sol_transaction_network_criterion(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with sendSolTransaction solNetwork criterion."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Restrict transactions to devnet only",
        rules=[
            SendSolanaTransactionRule(
                action="accept",
                operation="sendSolTransaction",
                criteria=[
                    SolNetworkCriterion(
                        type="solNetwork",
                        networks=["solana-devnet"],
                        operator="in",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


@pytest.mark.asyncio
async def test_create_policy_with_sign_sol_message_rule(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with signSolMessage rule."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Allow only messages starting with hello",
        rules=[
            SignSolMessageRule(
                action="accept",
                operation="signSolMessage",
                criteria=[
                    SolMessageCriterion(
                        type="solMessage",
                        match="^hello ([a-z]+)$",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


# ---- EndUser rule tests ----


@pytest.mark.asyncio
async def test_create_policy_with_multiple_new_criteria(
    openapi_policy_model_factory, policy_model_factory
):
    """Test the creation of a policy with multiple new Solana criteria."""
    openapi_policy_model = openapi_policy_model_factory()
    mock_policies_api = AsyncMock()
    mock_api_clients = AsyncMock()
    mock_api_clients.policies = mock_policies_api
    mock_policies_api.create_policy = AsyncMock(return_value=openapi_policy_model)

    policy_model = policy_model_factory()
    client = PoliciesClient(api_clients=mock_api_clients)

    create_options = CreatePolicyOptions(
        scope="account",
        description="Policy with program and network restrictions",
        rules=[
            SendSolanaTransactionRule(
                action="reject",
                operation="sendSolTransaction",
                criteria=[
                    ProgramIdCriterion(
                        type="programId",
                        programIds=["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"],
                        operator="not in",
                    ),
                    SolNetworkCriterion(
                        type="solNetwork",
                        networks=["solana"],
                        operator="in",
                    ),
                ],
            )
        ],
    )

    result = await client.create_policy(create_options)

    mock_policies_api.create_policy.assert_called_once_with(
        create_policy_request=CreatePolicyRequest(
            scope=create_options.scope,
            description=create_options.description,
            rules=map_request_rules_to_openapi_format(create_options.rules),
        ),
        x_idempotency_key=None,
        group_type=None,
    )
    assert result.id is not None
    assert result.scope == policy_model.scope
    assert result.description == policy_model.description
    assert result.rules == policy_model.rules
    assert result.created_at == policy_model.created_at
    assert result.updated_at == policy_model.updated_at


class _RequestCapturedError(Exception):
    pass


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("method", "args", "http_method", "path"),
    [
        ("list_policies", (), "GET", "/v2/policy-engine/policies"),
        ("get_policy_by_id", ("pid",), "GET", "/v2/policy-engine/policies/pid"),
        ("delete_policy", ("pid",), "DELETE", "/v2/policy-engine/policies/pid"),
        ("resume_policy", ("pid",), "POST", "/v2/policy-engine/policies/pid/resume"),
        ("pause_policy", ("pid",), "POST", "/v2/policy-engine/policies/pid/pause"),
    ],
)
@pytest.mark.parametrize(
    ("group_type", "query"),
    [(None, ""), ("entity", "?groupType=entity"), ("project", "?groupType=project")],
)
async def test_group_type_query_on_request_url(method, args, http_method, path, group_type, query):
    """Test groupType is sent as a query parameter only when provided."""
    cdp_client = CdpApiClient(api_key_id="id", api_key_secret="secret", wallet_secret="wallet")
    client = PoliciesClient(api_clients=ApiClients(cdp_client))
    captured = {}

    async def fake_call_api(method_, url, *a, **kw):
        captured["method"] = method_
        captured["url"] = url
        raise _RequestCapturedError

    kwargs = {} if group_type is None else {"group_type": group_type}
    with (
        patch.object(cdp_client, "call_api", side_effect=fake_call_api),
        patch("cdp.policies_client.track_action"),
        patch("cdp.policies_client.track_error"),
        pytest.raises(_RequestCapturedError),
    ):
        await getattr(client, method)(*args, **kwargs)

    assert captured["method"] == http_method
    assert captured["url"] == f"{cdp_client.configuration.host}{path}{query}"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("method", "http_method", "path"),
    [
        ("create_policy", "POST", "/v2/policy-engine/policies"),
        ("update_policy", "PUT", "/v2/policy-engine/policies/pid"),
        ("simulate", "POST", "/v2/policy-engine/simulate"),
    ],
)
@pytest.mark.parametrize(
    ("group_type", "query"),
    [(None, ""), ("entity", "?groupType=entity")],
)
async def test_group_type_query_on_body_request_url(
    simulation_input, method, http_method, path, group_type, query
):
    """Test groupType is sent as a query parameter on requests with a body."""
    cdp_client = CdpApiClient(api_key_id="id", api_key_secret="secret", wallet_secret="wallet")
    client = PoliciesClient(api_clients=ApiClients(cdp_client))
    captured = {}

    async def fake_call_api(method_, url, *a, **kw):
        captured["method"] = method_
        captured["url"] = url
        raise _RequestCapturedError

    args = {
        "create_policy": (CreatePolicyOptions(scope="account", rules=[]),),
        "update_policy": ("pid", UpdatePolicyOptions(rules=[])),
        "simulate": (simulation_input,),
    }[method]
    kwargs = {} if group_type is None else {"group_type": group_type}
    with (
        patch.object(cdp_client, "call_api", side_effect=fake_call_api),
        patch("cdp.policies_client.track_action"),
        patch("cdp.policies_client.track_error"),
        pytest.raises(_RequestCapturedError),
    ):
        await getattr(client, method)(*args, **kwargs)

    assert captured["method"] == http_method
    assert captured["url"] == f"{cdp_client.configuration.host}{path}{query}"
