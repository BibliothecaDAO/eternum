"""One backup file off the box: cut into pieces, each encrypted to the owner's public key and kept as one object in an
S3 bucket (Cloudflare R2), and back again. backup.py decides which files; this module moves one.

The bucket file is JSON, mode 0600: {"endpoint", "bucket", "accessKeyId", "secretAccessKey"}. The box holds only the
public key, so neither the box nor the bucket can read a copy. A piece's object names, in `x-amz-meta-source`, the key
it is encrypted to and the checksum of its plain bytes: a piece already there is not sent again.
"""
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

PIECE_BYTES = 1 << 30
BLOCK_BYTES = 1 << 20
SOURCE = "x-amz-meta-source"


def read_bucket(path):
    return json.loads(path.read_text())


def recipient_fingerprint(public_key):
    with tempfile.TemporaryDirectory() as home:
        listing = subprocess.run(["gpg", "--homedir", home, "--batch", "--quiet", "--with-colons", "--show-keys",
                                  str(public_key)], check=True, stdout=subprocess.PIPE, text=True).stdout
    records = [line.split(":") for line in listing.splitlines()]
    if any(record[0] in ("sec", "ssb") for record in records):
        raise ValueError(f"{public_key} holds a private key: the box takes the public half only")
    return next(record[9] for record in records if record[0] == "fpr")


def send_file(bucket, public_key, fingerprint, name, path):
    """Sends the pieces of `path` the bucket lacks and returns how many were sent."""
    sent = 0
    for index in range(piece_count(path)):
        key = piece_key(name, index)
        source = f"{fingerprint}:{piece_checksum(path, index)}"
        if stored_source(bucket, key) == source:
            continue
        with tempfile.TemporaryDirectory() as scratch:
            encrypted = Path(scratch) / "piece"
            encrypt_piece(public_key, path, index, encrypted)
            put(bucket, key, encrypted, source)
        sent += 1
    return sent


def fetch_file(bucket, name, path):
    """Writes `path` from its pieces, decrypted with the private key in the caller's own keyring."""
    with open(path, "wb") as output, tempfile.TemporaryDirectory() as scratch:
        encrypted = Path(scratch) / "piece"
        index = 0
        while get(bucket, piece_key(name, index), encrypted):
            subprocess.run(["gpg", "--quiet", "--decrypt", str(encrypted)], check=True, stdout=output)
            index += 1
    if index == 0:
        path.unlink()
        raise RuntimeError(f"The bucket holds no {name}")


def piece_key(name, index):
    return f"{name}.{index:04d}.gpg"


def piece_count(path):
    return max(1, -(-path.stat().st_size // PIECE_BYTES))


def piece_blocks(path, index):
    with open(path, "rb") as source:
        source.seek(index * PIECE_BYTES)
        left = PIECE_BYTES
        while block := source.read(min(BLOCK_BYTES, left)):
            left -= len(block)
            yield block


def piece_checksum(path, index):
    digest = hashlib.sha256()
    for block in piece_blocks(path, index):
        digest.update(block)
    return digest.hexdigest()


def encrypt_piece(public_key, path, index, encrypted):
    with tempfile.TemporaryDirectory() as home:
        command = ["gpg", "--homedir", home, "--batch", "--quiet", "--trust-model", "always", "--compress-algo", "none",
                   "--recipient-file", str(public_key), "--output", str(encrypted), "--encrypt"]
        with subprocess.Popen(command, stdin=subprocess.PIPE) as gpg:
            for block in piece_blocks(path, index):
                gpg.stdin.write(block)
    if gpg.returncode != 0:
        raise RuntimeError(f"gpg did not encrypt {path.name}")


def stored_source(bucket, key):
    """The source the bucket's object names, or None without one."""
    status, source = request(bucket, key, "--head", "--output", "/dev/null")
    expect(status, key, "200", "404")
    return source if status == "200" else None


def put(bucket, key, path, source):
    with open(path, "rb") as content:
        digest = base64.b64encode(hashlib.file_digest(content, "md5").digest()).decode()
    status, _ = request(bucket, key, "--upload-file", str(path), "--output", "/dev/null",
                        "--header", f"content-md5: {digest}", "--header", f"{SOURCE}: {source}")
    expect(status, key, "200")


def get(bucket, key, path):
    """Whether the bucket holds the object, written to `path` when it does."""
    status, _ = request(bucket, key, "--output", str(path))
    expect(status, key, "200", "404")
    return status == "200"


def expect(status, key, *accepted):
    if status not in accepted:
        raise RuntimeError(f"The bucket answered {status} for {key}")


def request(bucket, key, *arguments):
    """One signed S3 request: its HTTP status and the source its answer names. The credentials reach curl on standard
    input, never in its arguments."""
    credentials = f'user = "{bucket["accessKeyId"]}:{bucket["secretAccessKey"]}"\naws-sigv4 = "aws:amz:auto:s3"\n'
    answer = subprocess.run(["curl", "--config", "-", "--silent", "--show-error", "--retry", "5", "--speed-limit", "1000",
                             "--speed-time", "120", "--write-out", f"%{{http_code}} %header{{{SOURCE}}}", *arguments,
                             f"{bucket['endpoint']}/{bucket['bucket']}/{key}"],
                            check=True, input=credentials, stdout=subprocess.PIPE, text=True).stdout
    status, source = answer.split(" ", 1)
    return status, source
