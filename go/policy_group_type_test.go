package cdp

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/coinbase/cdp-sdk/go/openapi"
)

func TestPolicyEngineGroupTypeQuery(t *testing.T) {
	policyID := "123e4567-e89b-12d3-a456-426614174000"
	entity := openapi.PolicyGroupTypeEntity
	project := openapi.PolicyGroupTypeProject

	calls := map[string]func(c *openapi.CDPClient, g *openapi.PolicyGroupType) error{
		"ListPolicies": func(c *openapi.CDPClient, g *openapi.PolicyGroupType) error {
			_, err := c.ListPolicies(context.Background(), &openapi.ListPoliciesParams{GroupType: g})
			return err
		},
		"CreatePolicy": func(c *openapi.CDPClient, g *openapi.PolicyGroupType) error {
			_, err := c.CreatePolicy(context.Background(), &openapi.CreatePolicyParams{GroupType: g}, openapi.CreatePolicyJSONRequestBody{})
			return err
		},
		"GetPolicyById": func(c *openapi.CDPClient, g *openapi.PolicyGroupType) error {
			_, err := c.GetPolicyById(context.Background(), policyID, &openapi.GetPolicyByIdParams{GroupType: g})
			return err
		},
		"UpdatePolicy": func(c *openapi.CDPClient, g *openapi.PolicyGroupType) error {
			_, err := c.UpdatePolicy(context.Background(), policyID, &openapi.UpdatePolicyParams{GroupType: g}, openapi.UpdatePolicyJSONRequestBody{})
			return err
		},
		"DeletePolicy": func(c *openapi.CDPClient, g *openapi.PolicyGroupType) error {
			_, err := c.DeletePolicy(context.Background(), policyID, &openapi.DeletePolicyParams{GroupType: g})
			return err
		},
		"PausePolicy": func(c *openapi.CDPClient, g *openapi.PolicyGroupType) error {
			_, err := c.PausePolicy(context.Background(), policyID, &openapi.PausePolicyParams{GroupType: g}, openapi.PausePolicyJSONRequestBody{})
			return err
		},
		"ResumePolicy": func(c *openapi.CDPClient, g *openapi.PolicyGroupType) error {
			_, err := c.ResumePolicy(context.Background(), policyID, &openapi.ResumePolicyParams{GroupType: g})
			return err
		},
		"SimulatePolicies": func(c *openapi.CDPClient, g *openapi.PolicyGroupType) error {
			_, err := c.SimulatePolicies(context.Background(), &openapi.SimulatePoliciesParams{GroupType: g}, openapi.SimulatePoliciesJSONRequestBody{})
			return err
		},
	}

	groups := map[string]struct {
		groupType *openapi.PolicyGroupType
		want      string
	}{
		"omitted": {groupType: nil, want: ""},
		"entity":  {groupType: &entity, want: "groupType=entity"},
		"project": {groupType: &project, want: "groupType=project"},
	}

	for op, call := range calls {
		for name, g := range groups {
			t.Run(op+"/"+name, func(t *testing.T) {
				var gotQuery string
				var gotHas bool
				srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					gotQuery = r.URL.RawQuery
					gotHas = r.URL.Query().Has("groupType")
					w.WriteHeader(http.StatusOK)
				}))
				defer srv.Close()

				client, err := openapi.NewClient(srv.URL)
				if err != nil {
					t.Fatalf("failed to create client: %v", err)
				}
				if err := call(client, g.groupType); err != nil {
					t.Fatalf("request failed: %v", err)
				}
				if g.groupType == nil && gotHas {
					t.Fatalf("expected no groupType query parameter, got %q", gotQuery)
				}
				if g.groupType != nil && gotQuery != g.want {
					t.Fatalf("query = %q, want %q", gotQuery, g.want)
				}
			})
		}
	}
}
