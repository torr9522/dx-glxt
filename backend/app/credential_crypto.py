import os
from functools import lru_cache
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from .accounting_database import ACCOUNTING_DATA_DIR


class CredentialDecryptionError(RuntimeError):
    pass


def credential_key_path() -> Path:
    return Path(os.getenv("LINEATLAS_ACCOUNTING_KEY_FILE", ACCOUNTING_DATA_DIR / "accounting.key"))


def _load_or_create_key() -> bytes:
    path = credential_key_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        key = path.read_bytes().strip()
    else:
        key = Fernet.generate_key()
        with os.fdopen(descriptor, "wb") as handle:
            handle.write(key + b"\n")
        os.chmod(path, 0o600)
    Fernet(key)
    return key


@lru_cache(maxsize=1)
def credential_cipher() -> Fernet:
    return Fernet(_load_or_create_key())


def encrypt_password(value: str) -> str:
    return credential_cipher().encrypt(value.encode("utf-8")).decode("ascii")


def decrypt_password(value: str) -> str:
    try:
        return credential_cipher().decrypt(value.encode("ascii")).decode("utf-8")
    except (InvalidToken, UnicodeError, ValueError) as exc:
        raise CredentialDecryptionError("accounting credential cannot be decrypted") from exc
