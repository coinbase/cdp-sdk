# Usage: uv run python evm/policies/create_policy_with_overlapping_rules.py

import asyncio

from dotenv import load_dotenv

from cdp import CdpClient
from cdp.openapi_client.errors import ApiError
from cdp.policies.types import (
    CreatePolicyOptions,
    EthValueCriterion,
    EvmAddressCriterion,
    SignEvmTransactionRule,
)

load_dotenv()


async def _main():
    denied_address = "0x000000000000000000000000000000000000dEaD"
    allowed_address = "0x0000000000000000000000000000000000000001"

    async with CdpClient() as cdp:
        policy = await cdp.policies.create_policy(
            policy=CreatePolicyOptions(
                scope="account",
                description="Accept small txns except to a denied address",
                rules=[
                    SignEvmTransactionRule(
                        action="accept",
                        criteria=[EthValueCriterion(ethValue="1000000000000000000", operator="<=")],
                    ),
                    SignEvmTransactionRule(
                        action="reject",
                        criteria=[EvmAddressCriterion(addresses=[denied_address], operator="in")],
                    ),
                ],
            )
        )
        account = await cdp.evm.create_account(account_policy=policy.id)
        print("Created account:", account.address, "with policy:", policy.id)

        def transaction(to):
            return {
                "to": to,
                "value": 100000000000000000,
                "chainId": 84532,
                "gas": 21000,
                "maxFeePerGas": 20000000000,
                "maxPriorityFeePerGas": 1000000000,
                "nonce": 0,
                "type": "0x2",
            }

        try:
            await account.sign_transaction(transaction_dict=transaction(denied_address))
        except ApiError as error:
            if error.error_type != "policy_violation":
                raise
            print("Denylisted transaction rejected by policy:", error)
        else:
            raise RuntimeError("Denylisted transaction was unexpectedly signed")

        signed = await account.sign_transaction(transaction_dict=transaction(allowed_address))
        print("Allowed transaction signed:", signed.raw_transaction.hex())


asyncio.run(_main())
