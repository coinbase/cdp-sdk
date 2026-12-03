import os

from cdp.__version__ import __version__
from cdp.analytics import Analytics, track_error
from cdp.api_clients import ApiClients
from cdp.constants import SDK_DEFAULT_SOURCE
from cdp.end_user_client import EndUserClient
from cdp.evm_client import EvmClient
from cdp.lend_client import LendClient
from cdp.openapi_client.cdp_api_client import CdpApiClient
from cdp.policies_client import PoliciesClient
from cdp.solana_client import SolanaClient
from cdp.webhooks_client import WebhooksClient


class CdpClient:
    """The CdpClient class is responsible for configuring and managing the CDP API client."""

    def __init__(
        self,
        api_key_id: str | None = None,
        api_key_secret: str | None = None,
        wallet_secret: str | None = None,
        debugging: bool = False,
        base_path: str = "https://api.cdp.coinbase.com/platform",
        max_network_retries: int = 3,
        source: str = SDK_DEFAULT_SOURCE,
        source_version: str = __version__,
    ):
        """Instantiate the CdpClient.

        Args:
            api_key_id (str, optional): The API key ID. Defaults to the CDP_API_KEY_ID environment variable.
            api_key_secret (str, optional): The API key secret. Defaults to the CDP_API_KEY_SECRET environment variable.
            wallet_secret (str, optional): The wallet secret. Defaults to the CDP_WALLET_SECRET environment variable.
            debugging (bool, optional): Whether to enable debugging. Defaults to False.
            base_path (str, optional): The base path. Defaults to "https://api.cdp.coinbase.com/platform".
            max_network_retries (int, optional): The maximum number of network retries. Defaults to 3.
            source (str, optional): The source. Defaults to SDK_DEFAULT_SOURCE.
            source_version (str, optional): The source version. Defaults to __version__.

        Note:
            The CDP Secret API Key is not required to call public (unauthenticated) endpoints,
            such as the x402 Bazaar discovery endpoints. A CdpClient may be constructed without
            credentials for this purpose; calling an authenticated endpoint without credentials
            will raise a clear error.

        """
        api_key_id = api_key_id or os.getenv("CDP_API_KEY_ID") or os.getenv("CDP_API_KEY_NAME")
        api_key_secret = api_key_secret or os.getenv("CDP_API_KEY_SECRET")
        wallet_secret = wallet_secret or os.getenv("CDP_WALLET_SECRET")

        # api_key_id/api_key_secret are intentionally not required here: a CdpClient with no
        # credentials can still call public (unauthenticated) endpoints. Authenticated endpoints
        # will raise a clear error at request time if credentials are missing.
        self.api_key_id = api_key_id
        self.api_key_secret = api_key_secret
        self.wallet_secret = wallet_secret
        self.debugging = debugging
        self.cdp_api_client = CdpApiClient(
            api_key_id,
            api_key_secret,
            wallet_secret,
            debugging,
            base_path,
            max_network_retries,
            source,
            source_version,
        )
        self.api_clients = ApiClients(self.cdp_api_client)

        self._evm = EvmClient(self.api_clients)
        self._solana = SolanaClient(self.api_clients)
        self._policies = PoliciesClient(self.api_clients)
        self._end_user = EndUserClient(self.api_clients)
        self._webhooks = WebhooksClient(self.api_clients)
        self._lend = LendClient(self.api_clients)
        self._closed = False

        if api_key_id and (
            os.getenv("DISABLE_CDP_ERROR_REPORTING") != "true"
            and os.getenv("DISABLE_CDP_USAGE_TRACKING") != "true"
        ):
            Analytics["identifier"] = api_key_id

    @property
    def evm(self) -> EvmClient:
        """Get the EvmClient instance."""
        self._check_closed()
        return self._evm

    @property
    def solana(self) -> SolanaClient:
        """Get the SolanaClient instance."""
        self._check_closed()
        return self._solana

    @property
    def policies(self) -> PoliciesClient:
        """Get the PoliciesClient instance."""
        self._check_closed()
        return self._policies

    @property
    def end_user(self) -> EndUserClient:
        """Get the EndUserClient instance."""
        self._check_closed()
        return self._end_user

    @property
    def webhooks(self) -> WebhooksClient:
        """Get the WebhooksClient instance."""
        self._check_closed()
        return self._webhooks

    @property
    def lend(self) -> LendClient:
        """Get the LendClient instance."""
        self._check_closed()
        return self._lend

    def _check_closed(self) -> None:
        """Check if the client has been closed and raise an appropriate error."""
        if self._closed:
            raise RuntimeError(
                "Cannot use a closed CDP client. Please create a new client instance. "
                "This error occurs when trying to use a client after calling close()."
            )

    async def __aenter__(self):
        """Enter the context manager."""
        return self

    async def __aexit__(self, exc_type, exc_value, traceback):
        """Exit the context manager."""
        await self.close()

    async def close(self):
        """Close the CDP client."""
        try:
            await self.api_clients.close()
            self._closed = True
            return None
        except Exception as error:
            track_error(error, "close")
            raise
