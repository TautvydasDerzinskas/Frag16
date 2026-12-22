"""Downloads from frag16-other-assets, our copies of other people's files, each pinned by its SHA-256."""
import hashlib
from pathlib import Path
import urllib.request

RELEASES = 'https://github.com/TautvydasDerzinskas/frag16-other-assets/releases/download/'


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def fetch(cache, name, url, digest):
    """The file from the cache, downloaded when missing. Raises when its hash is not the pinned one."""
    target = Path(cache) / name
    if target.exists() and sha256(target.read_bytes()) == digest:
        return target
    request = urllib.request.Request(url, headers={'User-Agent': 'frag16-build'})
    with urllib.request.urlopen(request, timeout=120) as response:
        data = response.read()
    if sha256(data) != digest:
        raise SystemExit(f'{name} does not match its pinned SHA-256. Its download may have changed.')
    target.write_bytes(data)
    return target
