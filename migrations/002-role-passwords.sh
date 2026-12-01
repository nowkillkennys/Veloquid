#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=auth_password="$AUTH_PASSWORD" --set=finance_password="$FINANCE_PASSWORD" <<'SQL'
ALTER ROLE veloquid_auth PASSWORD :'auth_password';
ALTER ROLE veloquid_finance PASSWORD :'finance_password';
SQL
