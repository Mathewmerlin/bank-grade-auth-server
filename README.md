# Bank-Grade Auth Server Foundation

This repository is a deployable **financial-grade auth foundation** built with Node.js, Fastify, PostgreSQL, Redis, Docker, Nginx, TLS, mTLS support, OAuth2 Authorization Code + PKCE, Client Credentials, JWT (RS256), JWKS rotation, consent management, and audit logging.

## Important

This is a **production-oriented foundation**, not a certified bank deployment by itself. Before real-world regulated use, you still need:
- HSM/KMS or Vault-backed key custody
- externalized secrets management
- independent penetration testing
- secure SDLC, SAST/DAST, dependency scanning
- threat modeling and abuse-case testing
- regulatory and compliance sign-off
- hardened CI/CD and runtime monitoring

## Architecture

- `gateway/` equivalent: Nginx entrypoint with TLS + optional mTLS
- `services/auth-server`: OAuth2/OIDC orchestration
- `services/token-service`: JWT issuance, rotation, introspection
- `services/jwks-service`: JWKS exposure from shared signing key volume
- `services/identity-service`: users + password verify + OTP-based SCA challenge/verify
- `services/consent-service`: consent lifecycle
- `services/client-registry`: OAuth client registration and validation
- `services/audit-service`: immutable-style audit event storage API
- `database/init`: PostgreSQL schema

## Quick start

```bash
cp .env.example .env
./scripts/generate-dev-certs.sh
docker compose up --build
```

The gateway exposes:
- `http://localhost:4100/authorize`
- `http://localhost:4100/token`
- `http://localhost:4101/.well-known/jwks.json`
- `http://localhost:4103/identity/...`
- `http://localhost:4104/consents/...`
- `http://localhost:4105/clients/...`
- `http://localhost:4106/audit/...`

## Demo credentials

Demo user:
- email: `demo.user@example.com`
- password: `DemoBank!123`
- user_id: `user-demo`

Demo client:
- client_id: `demo-web`
- client_secret: `DemoClientSecret!123`
- redirect_uri: `https://oauthdebugger.com/debug`

## Headless demo auth flow

This package is intentionally API-first. For local testing, the authorization endpoint expects a login UI or upstream session to already have performed password + SCA. In demo mode, you can emulate that with headers:
- `x-user-id: user-demo`
- `x-sca-passed: true`
- `x-acr: urn:bank:sca:otp`

Typical sequence:
1. `POST /identity/auth/password/verify`
2. `POST /identity/auth/sca/challenge`
3. `POST /identity/auth/sca/verify`
4. `GET /authorize?...` with the demo headers above
5. `POST /token` with code + PKCE verifier, optionally using mTLS certs

## Key features included

- Authorization Code + PKCE
- Client Credentials
- RS256 JWT access tokens + ID tokens
- JWKS endpoint with active and previous keys
- automatic key rotation timer in token service
- Redis-backed auth code storage and rate limiting
- PostgreSQL-backed audit, user, consent, client data
- Nginx TLS termination and mTLS pass-through signal header
- demo OTP-based SCA flow

## Suggested next upgrades

- plug in HSM/Vault for signing keys
- replace demo OTP with SMS/TOTP/WebAuthn
- add PAR/JAR/JARM for stricter FAPI profiles
- add admin UI and operator RBAC
- add SIEM forwarding and tamper-evident audit pipeline
- add refresh token rotation and revocation lists
- add device binding / certificate-bound access tokens
