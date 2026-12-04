# Security Policy

## Scope & Deployment Model

PatentLens is a **local-first research prototype** intended to run on loopback (`127.0.0.1`) on a single user's machine. It is **not** hardened for multi-tenant internet exposure or production enterprise deployment without an external authentication and transport security layer.

### Built-in Local Safeguards

- **Loopback & Origin Enforcement:** State-changing API routes require loopback remote addresses (`127.0.0.1` / `::1`), same-origin `Origin` headers, `X-Patent-Client: workbench`, and a per-session `X-Patent-CSRF` token.
- **Credential Handling:** Temporary xAI API keys entered in the workspace UI are kept in server process memory only, are never echoed back in API responses or audit records, and are cleared when the process restarts.
- **Controlled Paid API Execution:** Paid LLM extraction and summary actions require explicit cost preflight, user confirmation, and a single-use short-lived authorization nonce.
- **Public Repository Hygiene:** Real patent full text, API keys, private datasets, and local user registries are excluded from version control via `.gitignore`.
- **GitHub Pages Demo:** The hosted demo at `https://lyzerh.github.io/PatentLens/` is static, browser-local, uses Synthetic sample records only, and makes zero backend or external API calls.

## Reporting a Vulnerability

Please **do not** disclose security vulnerabilities, leaked credentials, or private patent data in public issues.

1. Use GitHub's **Private Vulnerability Reporting** (under the repository's **Security** tab) if enabled, or contact the maintainer via GitHub (`@lyzerh`).
2. Include reproduction steps, affected files/endpoints, and potential impact.
3. For non-sensitive hardening suggestions or bug reports, standard GitHub Issues are welcome.
