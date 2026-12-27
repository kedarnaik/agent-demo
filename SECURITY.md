# Security policy

This is a portfolio demo. Only the latest commit on `main` is maintained.

## Reporting a problem

Please report privately through [GitHub's vulnerability form](https://github.com/kedarnaik/agent-demo/security/advisories/new), not in a public issue. Include the steps to reproduce it. Never include real passwords or API keys.

## Known limits

`/api/chat` has no authentication or rate limiting, so anyone who can reach a deployment can spend its OpenAI credit. Add both before sharing a deployment widely.
