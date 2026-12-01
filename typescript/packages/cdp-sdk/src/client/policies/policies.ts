/**
 * @module Client
 */

import {
  PoliciesClientInterface,
  CreatePolicyOptions,
  ListPoliciesOptions,
  ListPoliciesResult,
  GetPolicyByIdOptions,
  DeletePolicyOptions,
  UpdatePolicyOptions,
  PausePolicyOptions,
  ResumePolicyOptions,
  SimulatePoliciesOptions,
} from "./policies.types.js";
import { Analytics } from "../../analytics.js";
import {
  CdpOpenApiClient,
  CreatePolicyBody,
  PolicyGroupType,
  PolicySimulationResult,
  SimulatePoliciesRequest,
  UpdatePolicyBody,
} from "../../openapi-client/index.js";
import {
  Policy,
  CreatePolicyBodySchema,
  UpdatePolicyBodySchema,
  PausePolicyBodySchema,
} from "../../policies/types.js";

/**
 * Builds the query params for a policy-engine request, or undefined to send no query parameter.
 *
 * @param groupType - The optional policy group type.
 * @returns The query params carrying `groupType`, or undefined when it is omitted.
 */
function groupTypeParams(groupType?: PolicyGroupType): { groupType: PolicyGroupType } | undefined {
  return groupType === undefined ? undefined : { groupType };
}

/**
 * The namespace containing all Policy methods.
 */
export class PoliciesClient implements PoliciesClientInterface {
  /**
   * Lists policies belonging to the developer's CDP Project.
   * Can be filtered by scope (project or account).
   *
   * @param {ListPoliciesOptions} [options] - Options for filtering and paginating the results
   * @param {string} [options.scope] - Filter policies by scope ('project' or 'account')
   * @param {number} [options.pageSize] - Maximum number of policies to return
   * @param {string} [options.pageToken] - Pagination cursor for fetching next page of results
   *
   * @returns {Promise<ListPoliciesResult>} A paginated list of policies
   *
   * @example **List all policies**
   *          ```ts
   *          const { policies } = await cdp.policies.listPolicies();
   *          ```
   *
   * @example **Filter by scope**
   *          ```ts
   *          const { policies } = await cdp.policies.listPolicies({
   *            scope: 'project'
   *          });
   *          ```
   *
   * @example **With pagination**
   *          ```ts
   *          // Get first page
   *          const firstPage = await cdp.policies.listPolicies({
   *            pageSize: 10
   *          });
   *
   *          // Get next page using cursor
   *          const nextPage = await cdp.policies.listPolicies({
   *            pageSize: 10,
   *            pageToken: firstPage.pageToken
   *          });
   *          ```
   */
  async listPolicies(options: ListPoliciesOptions = {}): Promise<ListPoliciesResult> {
    Analytics.trackAction({
      action: "list_policies",
      properties: {
        scope: options.scope,
      },
    });

    try {
      return CdpOpenApiClient.listPolicies(options) as Promise<ListPoliciesResult>;
    } catch (error) {
      Analytics.trackError(error, "listPolicies");
      throw error;
    }
  }

  /**
   * Creates a new policy that can be used to govern the behavior of projects and accounts.
   *
   * @param {CreatePolicyOptions} options - Options for creating the policy
   * @param {CreatePolicyBody} options.policy - The policy configuration to create
   * @param {string} [options.policy.description] - Description of the policy's purpose
   * @param {Rule[]} options.policy.rules - Rules that define the policy behavior
   * @param {string} [options.idempotencyKey] - An idempotency key to prevent duplicate policy creation
   *
   * @returns {Promise<Policy>} The created policy
   * @throws {ZodError<typeof CreatePolicyBodySchema>} When the policy is invalid
   *
   * @example **Creating a new EVM policy**
   *          ```ts
   *          const policy = await cdp.policies.createPolicy({
   *            policy: {
   *              scope: "account",
   *              description: "Limits the amount of ETH in transaction",
   *              rules: [
   *                {
   *                  action: "reject",
   *                  operation: "signEvmTransaction",
   *                  criteria: [
   *                    {
   *                      type: "ethValue",
   *                      ethValue: "1000000000000000000",
   *                      operator: ">",
   *                    },
   *                  ],
   *                },
   *              ],
   *            }
   *          });
   *          ```
   *
   * @example **Creating a new Solana policy**
   *          ```ts
   *          const policy = await cdp.policies.createPolicy({
   *            policy: {
   *              scope: "account",
   *              description: "Limits SOL transfers and SPL token operations",
   *              rules: [
   *                {
   *                  action: "reject",
   *                  operation: "signSolTransaction",
   *                  criteria: [
   *                    {
   *                      type: "solValue",
   *                      solValue: "1000000000", // 1 SOL in lamports
   *                      operator: ">",
   *                    },
   *                    {
   *                      type: "solAddress",
   *                      addresses: ["9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin"],
   *                      operator: "in",
   *                    },
   *                  ],
   *                },
   *                {
   *                  action: "accept",
   *                  operation: "sendSolTransaction",
   *                  criteria: [
   *                    {
   *                      type: "mintAddress",
   *                      addresses: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"], // USDC mint
   *                      operator: "in",
   *                    },
   *                  ],
   *                },
   *              ],
   *            }
   *          });
   *          ```
   *
   * @example **With idempotency key**
   *          ```ts
   *          const idempotencyKey = uuidv4();
   *
   *          // First call creates the policy
   *          const policy = await cdp.policies.createPolicy({
   *            policy: {
   *              scope: "account",
   *              description: "Limits the amount of ETH in transaction",
   *              rules: [
   *                {
   *                  action: "reject",
   *                  operation: "signEvmTransaction",
   *                  criteria: [
   *                    {
   *                      type: "ethValue",
   *                      ethValue: "1000000000000000000",
   *                      operator: ">",
   *                    },
   *                  ],
   *                },
   *              ],
   *            },
   *            idempotencyKey
   *          });
   *
   *          // Second call with same key returns the same policy
   *          const samePolicy = await cdp.policies.createPolicy({
   *            policy: { ... },
   *            idempotencyKey
   *          });
   *          ```
   */
  async createPolicy(options: CreatePolicyOptions): Promise<Policy> {
    Analytics.trackAction({
      action: "create_policy",
      properties: {
        scope: options.policy.scope,
      },
    });

    try {
      CreatePolicyBodySchema.parse(options.policy);
      return CdpOpenApiClient.createPolicy(
        // There are arbitrary differences between the abitype Abi and the openapi Abi
        options.policy as CreatePolicyBody,
        groupTypeParams(options.groupType),
        options.idempotencyKey,
      ) as Promise<Policy>;
    } catch (error) {
      Analytics.trackError(error, "createPolicy");
      throw error;
    }
  }

  /**
   * Retrieves a policy by its unique identifier.
   *
   * @param {GetPolicyByIdOptions} options - Options containing the policy ID to retrieve
   * @param {string} options.id - The unique identifier of the policy to retrieve
   *
   * @returns {Promise<Policy>} The requested policy
   *
   * @example **Retrieving a policy by ID**
   *          ```ts
   *          const policy = await cdp.policies.getPolicyById({
   *            id: "__ID__"
   *          });
   *
   *          console.log(policy.name);
   *          console.log(policy.rules);
   *          ```
   */
  async getPolicyById(options: GetPolicyByIdOptions): Promise<Policy> {
    Analytics.trackAction({
      action: "get_policy_by_id",
    });

    try {
      return CdpOpenApiClient.getPolicyById(
        options.id,
        groupTypeParams(options.groupType),
      ) as Promise<Policy>;
    } catch (error) {
      Analytics.trackError(error, "getPolicyById");
      throw error;
    }
  }

  /**
   * Simulates policies for an operation without signing or submitting it.
   * A rejected operation is returned as a result, not thrown as an error.
   *
   * @param {SimulatePoliciesOptions} options - The operation and its inputs to evaluate
   * @returns {Promise<PolicySimulationResult>} The policy action and evaluation details
   *
   * @example **Simulate signing an EVM transaction**
   *          ```ts
   *          const result = await cdp.policies.simulate({
   *            operation: "signEvmTransaction",
   *            address: account.address,
   *            transaction: serializedTransaction,
   *          });
   *          ```
   *
   * @example **Inspect the evaluation**
   *          ```ts
   *          console.log(result.action, result.reason);
   *          console.log(result.matchedRule);
   *          for (const rule of result.unmatchedRules) {
   *            console.log(rule.criterion, rule.observed);
   *          }
   *          ```
   */
  async simulate(options: SimulatePoliciesOptions): Promise<PolicySimulationResult> {
    Analytics.trackAction({
      action: "simulate_policies",
      properties: {
        operation: options.operation,
      },
    });

    try {
      const { groupType, ...request } = options;
      return await CdpOpenApiClient.simulatePolicies(
        request as SimulatePoliciesRequest,
        groupTypeParams(groupType),
      );
    } catch (error) {
      Analytics.trackError(error, "simulate");
      throw error;
    }
  }

  /**
   * Deletes a policy by its unique identifier.
   * If a policy is referenced by an active project or account, this operation will fail.
   *
   * @param {DeletePolicyOptions} options - Options containing the policy ID to delete
   * @param {string} options.id - The unique identifier of the policy to delete
   * @param {string} [options.idempotencyKey] - An idempotency key to prevent duplicate deletion
   *
   * @returns {Promise<void>} Void on successful deletion
   *
   * @example **Deleting a policy**
   *          ```ts
   *          await cdp.policies.deletePolicy({
   *            id: "__ID__"
   *          });
   *          ```
   *
   * @example **With idempotency key**
   *          ```ts
   *          const idempotencyKey = uuidv4();
   *
   *          // This operation is idempotent with the key
   *          await cdp.policies.deletePolicy({
   *            id: "__ID__",
   *            idempotencyKey
   *          });
   *          ```
   */
  async deletePolicy(options: DeletePolicyOptions): Promise<void> {
    Analytics.trackAction({
      action: "delete_policy",
    });

    try {
      return CdpOpenApiClient.deletePolicy(
        options.id,
        groupTypeParams(options.groupType),
        options.idempotencyKey,
      );
    } catch (error) {
      Analytics.trackError(error, "deletePolicy");
      throw error;
    }
  }

  /**
   * Updates an existing policy by its unique identifier.
   * This will apply the updated policy to any project or accounts that are currently using it.
   *
   * @param {UpdatePolicyOptions} options - Options containing the policy ID and updated policy data
   * @param {string} options.id - The unique identifier of the policy to update
   * @param {UpdatePolicyBody} options.policy - The updated policy configuration
   * @param {string} [options.policy.description] - Updated description of the policy's purpose
   * @param {Rule[]} [options.policy.rules] - Updated rules that define the policy behavior
   * @param {string} [options.idempotencyKey] - An idempotency key to prevent duplicate updates
   *
   * @returns {Promise<Policy>} The updated policy
   * @throws {ZodError<typeof UpdatePolicyBodySchema>} When the updated policy is invalid
   *
   * @example **Updating an EVM policy**
   *          ```ts
   *          const updatedPolicy = await cdp.policies.updatePolicy({
   *            id: "__ID__",
   *            policy: {
   *              description: "Now with lower transaction limits",
   *              rules: [
   *                {
   *                  action: "reject",
   *                  operation: "signEvmTransaction",
   *                  criteria: [
   *                    {
   *                      type: "ethValue",
   *                      ethValue: "1000000000",
   *                      operator: ">",
   *                    },
   *                  ],
   *                },
   *              ],
   *            },
   *          });
   *          ```
   *
   * @example **Updating a Solana policy**
   *          ```ts
   *          const updatedPolicy = await cdp.policies.updatePolicy({
   *            id: "__ID__",
   *            policy: {
   *              description: "Updated Solana transaction limits",
   *              rules: [
   *                {
   *                  action: "reject",
   *                  operation: "signSolTransaction",
   *                  criteria: [
   *                    {
   *                      type: "splValue",
   *                      splValue: "1000000", // SPL token amount
   *                      operator: ">=",
   *                    },
   *                    {
   *                      type: "mintAddress",
   *                      addresses: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"], // USDC mint
   *                      operator: "in",
   *                    },
   *                  ],
   *                },
   *              ],
   *            },
   *          });
   *          ```
   *
   * @example **With idempotency key**
   *          ```ts
   *          const idempotencyKey = uuidv4();
   *
   *          // This operation is idempotent with the key
   *          await cdp.policies.updatePolicy({
   *            id: "__ID__",
   *            policy: {
   *              description: "Modified Policy",
   *              rules: { ... }
   *            },
   *            idempotencyKey
   *          });
   *          ```
   */
  async updatePolicy(options: UpdatePolicyOptions): Promise<Policy> {
    Analytics.trackAction({
      action: "update_policy",
    });

    try {
      UpdatePolicyBodySchema.parse(options.policy);
      return CdpOpenApiClient.updatePolicy(
        options.id,
        // There are arbitrary differences between the abitype Abi and the openapi Abi
        options.policy as UpdatePolicyBody,
        groupTypeParams(options.groupType),
        options.idempotencyKey,
      ) as Promise<Policy>;
    } catch (error) {
      Analytics.trackError(error, "updatePolicy");
      throw error;
    }
  }

  /**
   * Pauses a policy so it is skipped during evaluation while keeping its ID, scope, and rules.
   *
   * @param {PausePolicyOptions} options - Options for pausing the policy
   * @param {string} options.id - The unique identifier of the policy to pause
   * @param {string | Date} [options.resumeAt] - Automatic resume time, in the future and at most 30 days ahead
   * @param {string} [options.idempotencyKey] - Idempotency key for safely retrying the request
   *
   * @returns {Promise<Policy>} The paused policy
   * @throws {ZodError<typeof PausePolicyBodySchema>} When the resume time is invalid
   *
   * @example **Pause indefinitely**
   *          ```ts
   *          const policy = await cdp.policies.pausePolicy({ id: "__ID__" });
   *          ```
   *
   * @example **Pause for one hour**
   *          ```ts
   *          const policy = await cdp.policies.pausePolicy({
   *            id: "__ID__",
   *            resumeAt: new Date(Date.now() + 60 * 60 * 1000),
   *          });
   *          ```
   *
   * @example **With idempotency key**
   *          ```ts
   *          const policy = await cdp.policies.pausePolicy({
   *            id: "__ID__",
   *            idempotencyKey: uuidv4(),
   *          });
   *          ```
   */
  async pausePolicy(options: PausePolicyOptions): Promise<Policy> {
    Analytics.trackAction({ action: "pause_policy" });
    try {
      const resumeAt =
        options.resumeAt instanceof Date ? options.resumeAt.toISOString() : options.resumeAt;
      const body = PausePolicyBodySchema.parse(resumeAt === undefined ? {} : { resumeAt });
      return (await CdpOpenApiClient.pausePolicy(
        options.id,
        body,
        groupTypeParams(options.groupType),
        options.idempotencyKey,
      )) as Policy;
    } catch (error) {
      Analytics.trackError(error, "pausePolicy");
      throw error;
    }
  }

  /**
   * Resumes a paused policy or returns an already active policy unchanged.
   *
   * @param {ResumePolicyOptions} options - Options for resuming the policy
   * @param {string} options.id - The unique identifier of the policy to resume
   * @param {string} [options.idempotencyKey] - Idempotency key for safely retrying the request
   *
   * @returns {Promise<Policy>} The active policy
   *
   * @example **Resume a policy**
   *          ```ts
   *          const policy = await cdp.policies.resumePolicy({ id: "__ID__" });
   *          ```
   *
   * @example **With idempotency key**
   *          ```ts
   *          const policy = await cdp.policies.resumePolicy({
   *            id: "__ID__",
   *            idempotencyKey: uuidv4(),
   *          });
   *          ```
   */
  async resumePolicy(options: ResumePolicyOptions): Promise<Policy> {
    Analytics.trackAction({ action: "resume_policy" });
    try {
      return (await CdpOpenApiClient.resumePolicy(
        options.id,
        groupTypeParams(options.groupType),
        options.idempotencyKey,
      )) as Policy;
    } catch (error) {
      Analytics.trackError(error, "resumePolicy");
      throw error;
    }
  }
}
