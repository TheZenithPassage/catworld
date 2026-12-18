#!/usr/bin/env python3
"""Provision the dedicated practice user on an existing Compose database."""

import argparse
import json
import re
import subprocess


PRACTICE_SCHEMAS = tuple(f"catworld_practice_{slot:02d}" for slot in range(1, 11))
PRIVILEGES = ("SELECT", "INSERT", "UPDATE", "DELETE", "CREATE", "DROP", "REFERENCES", "INDEX", "ALTER")
MYSQL = 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot --batch --skip-column-names --raw'


def provision(compose):
    config = subprocess.run(compose + ["config", "--format", "json"], check=True,
                            capture_output=True, text=True)
    services = json.loads(config.stdout)["services"]
    app = services["app"]["environment"]
    db = services["db"]["environment"]
    user, password = app.get("PRACTICE_DB_USER"), app.get("PRACTICE_DB_PASSWORD")
    if not user and not password:
        return False

    ordinary_users = {app["DB_USER"].lower(), db["MYSQL_USER"].lower(), "root"}
    ordinary_schemas = {app["DB_NAME"].lower(), db["MYSQL_DATABASE"].lower()}
    if not user or not re.fullmatch(r"[a-zA-Z0-9_]{1,32}", user) or user.lower() in ordinary_users:
        raise ValueError("Choose a dedicated practice username of 1–32 letters, digits or underscores")
    if not password or not re.fullmatch(r"[a-zA-Z0-9_-]{24,128}", password):
        raise ValueError("Set a 24–128 character URL-safe practice password")
    if password in {app["DB_PASSWORD"], db["MYSQL_PASSWORD"], db["MYSQL_ROOT_PASSWORD"]}:
        raise ValueError("The practice password must differ from the database service passwords")
    if ordinary_schemas.intersection(PRACTICE_SCHEMAS):
        raise ValueError("The ordinary database must use a name outside the practice database pool")

    def sql(query):
        result = subprocess.run(compose + ["exec", "-T", "db", "sh", "-c", MYSQL],
                                input=query, capture_output=True, text=True)
        if result.returncode:
            # Do not expose SQL input or Compose settings in provisioning errors.
            raise ValueError("MySQL refused practice provisioning. Check database health and root access")
        return result.stdout.splitlines()

    partial_revokes, mandatory_roles = sql("SELECT @@partial_revokes, @@mandatory_roles;")[0].split("\t")
    if mandatory_roles:
        raise ValueError("Practice provisioning requires an account without mandatory MySQL roles")
    scopes = {name.replace("_", "\\_") if partial_revokes == "0" else name
              for name in PRACTICE_SCHEMAS}

    target = f"'{user}'@'%'"
    hosts = sql(f"SELECT Host FROM mysql.user WHERE User = '{user}';")
    if hosts:
        if hosts != ["%"]:
            raise ValueError("The practice username already has host-specific MySQL accounts")
        principal = f"`{user}`@`%`"
        usage = f"GRANT USAGE ON *.* TO {principal}"
        schema_grant = re.compile(r"GRANT ([A-Z, ]+) ON `([^`]+)`\.\* TO " + re.escape(principal))
        for grant in sql(f"SHOW GRANTS FOR {target};"):
            if grant == usage:
                continue
            match = schema_grant.fullmatch(grant)
            if not match or match[2] not in scopes or not set(match[1].split(", ")) <= set(PRIVILEGES):
                raise ValueError("The existing practice account has grants outside the practice configuration")
    else:
        sql(f"CREATE USER {target} IDENTIFIED BY '{password}';")

    grants = [f"GRANT {', '.join(PRIVILEGES)} ON `{scope}`.* TO {target};" for scope in sorted(scopes)]
    sql("\n".join(grants + [f"ALTER USER {target} IDENTIFIED BY '{password}';"]))
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--context")
    parser.add_argument("--project-name", required=True)
    parser.add_argument("--env-file", required=True)
    parser.add_argument("-f", "--file", required=True, action="append")
    args = parser.parse_args()
    compose = ["docker"]
    if args.context:
        compose += ["--context", args.context]
    compose += ["compose", "--project-name", args.project_name, "--env-file", args.env_file]
    for filename in args.file:
        compose += ["-f", filename]
    try:
        enabled = provision(compose)
    except subprocess.CalledProcessError:
        parser.exit(1, "Could not read the selected Compose configuration.\n")
    except (OSError, ValueError) as error:
        parser.exit(1, f"Practice provisioning failed. {error}.\n")
    print("Practice account is ready." if enabled else "Practice is disabled in this environment.")


if __name__ == "__main__":
    main()
