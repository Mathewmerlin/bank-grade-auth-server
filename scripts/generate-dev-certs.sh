#!/bin/sh
set -e
DIR="$(CDPATH= cd -- "$(dirname -- "$0")/../certs" && pwd)"
cd "$DIR"

openssl genrsa -out ca.key 2048 >/dev/null 2>&1
openssl req -x509 -new -nodes -key ca.key -sha256 -days 3650 -subj "/CN=Bank Dev CA" -out ca.crt >/dev/null 2>&1

openssl genrsa -out server.key 2048 >/dev/null 2>&1
openssl req -new -key server.key -subj "/CN=localhost" -out server.csr >/dev/null 2>&1
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out server.crt -days 825 -sha256 -extfile /dev/stdin <<EOT >/dev/null 2>&1
subjectAltName=DNS:localhost,IP:127.0.0.1
extendedKeyUsage=serverAuth
EOT

openssl genrsa -out client.key 2048 >/dev/null 2>&1
openssl req -new -key client.key -subj "/CN=demo-client" -out client.csr >/dev/null 2>&1
openssl x509 -req -in client.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out client.crt -days 825 -sha256 -extfile /dev/stdin <<EOT >/dev/null 2>&1
extendedKeyUsage=clientAuth
EOT

openssl pkcs12 -export -out client.p12 -inkey client.key -in client.crt -password pass:changeit >/dev/null 2>&1
rm -f *.csr *.srl
printf '%s\n' 'Development TLS and client mTLS certs generated in ./certs'
