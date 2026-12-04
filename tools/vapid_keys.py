#!/usr/bin/env python3
"""Make the key pair for Web Push (the daily summary, migration 025). Run it yourself:

    python3 tools/vapid_keys.py

It prints two keys and saves nothing:
  - PUBLIC  → assets/js/config.js (VAPID_PUBLIC_KEY) and the Supabase secret VAPID_PUBLIC_KEY
  - PRIVATE → ONLY the Supabase secret VAPID_PRIVATE_KEY. Never in the repo, a file or a chat.

Uses the openssl command that comes with macOS (no pip installs). The keys are an EC P-256 pair,
base64url-encoded the way browsers and the web-push library expect.
"""
import base64
import re
import subprocess
import tempfile
from pathlib import Path


def b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def main():
    with tempfile.TemporaryDirectory() as d:
        pem = Path(d) / "k.pem"
        subprocess.run(["openssl", "ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", str(pem)], check=True)
        text = subprocess.run(["openssl", "ec", "-in", str(pem), "-text", "-noout"], check=True,
                              capture_output=True, text=True).stdout
    hexes = lambda label: bytes.fromhex("".join(re.search(rf"{label}:\s*\n((?:\s+[0-9a-f:]+\n)+)", text).group(1).split()).replace(":", ""))
    priv, pub = hexes("priv"), hexes("pub")
    priv = priv[-32:].rjust(32, b"\0")          # openssl may print a leading 00
    assert len(pub) == 65 and pub[0] == 4, "unexpected public key format"
    print("PUBLIC  (config.js VAPID_PUBLIC_KEY, and Supabase secret VAPID_PUBLIC_KEY):")
    print("  " + b64url(pub))
    print("PRIVATE (Supabase secret VAPID_PRIVATE_KEY only, never anywhere else):")
    print("  " + b64url(priv))


if __name__ == "__main__":
    main()
