"""Downloads from frag16-other-assets, our copies of other people's files, each pinned by its SHA-256."""
import hashlib
import http.client
from pathlib import Path
import urllib.request

RELEASES = 'https://github.com/TautvydasDerzinskas/frag16-other-assets/releases/download/'
# The second copy of those releases, for when GitHub fails. scripts/backup.ts fills it.
BACKUP = 'https://downloads.frag16.com/'


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def addresses(url):
    """Where to look for a file: its own address, then the backup's for a file of our releases."""
    return [url, BACKUP + url[len(RELEASES):]] if url.startswith(RELEASES) else [url]


def fetch(cache, name, url, digest):
    """The file from the cache, downloaded when missing. Raises when no address has it with its pinned hash."""
    target = Path(cache) / name
    if target.exists() and sha256(target.read_bytes()) == digest:
        return target
    failures = []
    for address in addresses(url):
        request = urllib.request.Request(address, headers={'User-Agent': 'frag16-build'})
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                data = response.read()
        except (OSError, http.client.HTTPException) as error:
            failures.append(f'{address}: {error}')
            continue
        if sha256(data) == digest:
            target.write_bytes(data)
            return target
        failures.append(f'{address}: {name} does not match its pinned SHA-256. Its download may have changed.')
    raise SystemExit('\n'.join(failures))
