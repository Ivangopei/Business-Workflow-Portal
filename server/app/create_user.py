"""Adds a user, or sets a new password for an existing one.

Run from the server folder:  python -m app.create_user
"""

import sys
from getpass import getpass

import psycopg

from app.db import get_connection
from app.security import MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, hash_password


def ask_password() -> str:
    password = getpass("Password (hidden while you type): ")
    if not MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH:
        sys.exit(f"The password must be {MIN_PASSWORD_LENGTH} to {MAX_PASSWORD_LENGTH} characters.")
    if getpass("Same password again: ") != password:
        sys.exit("The passwords don't match.")
    return password


def main():
    email = input("Email: ").strip()
    name = input("Name: ").strip()
    if not email or not name:
        sys.exit("Email and name are both needed.")

    password_hash = hash_password(ask_password())

    try:
        with get_connection() as conn:
            conn.execute("SELECT users_create(%s, %s, %s)", (email, name, password_hash))
        print(f"Added {email}.")
    except psycopg.errors.UniqueViolation:
        answer = input(f"{email} already exists. Set this as the new password? (y/n) ")
        if answer.strip().lower() != "y":
            sys.exit("Nothing changed.")
        with get_connection() as conn:
            conn.execute("SELECT users_set_password(%s, %s)", (email, password_hash))
        print("Password changed. Any open sessions were signed out.")


if __name__ == "__main__":
    main()
