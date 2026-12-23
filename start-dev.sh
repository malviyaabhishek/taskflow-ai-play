#!/usr/bin/env bash
set -e

# Kill both background processes cleanly on Ctrl+C
trap 'echo "Stopping TaskFlow..."; kill 0' SIGINT SIGTERM EXIT

echo "Starting Spring Boot Backend (PostgreSQL, Keycloak, Redis)..."
./mvnw spring-boot:run &

echo "Starting React + TypeScript Frontend..."
(cd taskflow-ui && npm run dev) &

wait
