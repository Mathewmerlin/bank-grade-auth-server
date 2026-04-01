#!/bin/sh
set -e
BASE="https://localhost"
CA="./certs/ca.crt"
CLIENT_CERT="./certs/client.crt"
CLIENT_KEY="./certs/client.key"

printf '\n1) Password verify\n'
curl -sk --cacert "$CA" -X POST "$BASE/identity/auth/password/verify" \
  -H 'content-type: application/json' \
  -d '{"email":"demo.user@example.com","password":"DemoBank!123"}'

printf '\n\n2) OTP challenge\n'
curl -sk --cacert "$CA" -X POST "$BASE/identity/auth/sca/challenge" \
  -H 'content-type: application/json' \
  -d '{"user_id":"user-demo","method":"otp"}'

printf '\n\n3) Verify OTP (replace challenge_id and otp_code from previous output)\n'
printf '%s\n' "curl -sk --cacert $CA -X POST $BASE/identity/auth/sca/verify -H 'content-type: application/json' -d '{\"challenge_id\":\"...\",\"otp_code\":\"...\"}'"

printf '\n\n4) Start authorization (replace state/code_challenge as needed)\n'
printf '%s\n' "curl -skI --cacert $CA '$BASE/authorize?response_type=code&client_id=demo-web&redirect_uri=https%3A%2F%2Foauthdebugger.com%2Fdebug&scope=openid%20accounts%20payments&state=abc&code_challenge=QHkrXu4C3BnnAzw4v4VjgsA8rYvsgcZzFY6P6f4Yt8Y&code_challenge_method=S256' -H 'x-user-id: user-demo' -H 'x-sca-passed: true' -H 'x-acr: urn:bank:sca:otp'"

printf '\n\n5) Exchange code for token over mTLS\n'
printf '%s\n' "curl -sk --cacert $CA --cert $CLIENT_CERT --key $CLIENT_KEY -X POST $BASE/token -H 'content-type: application/x-www-form-urlencoded' --data 'grant_type=authorization_code&client_id=demo-web&client_secret=DemoClientSecret!123&code=AUTH_CODE&redirect_uri=https%3A%2F%2Foauthdebugger.com%2Fdebug&code_verifier=YOUR_VERIFIER'"
