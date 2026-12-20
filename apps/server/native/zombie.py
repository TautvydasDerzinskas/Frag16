"""Fetch Zombie Plague 5.0.8, patch it for the Apple Silicon runtime and lay out its files for the bundle."""
import hashlib
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import urllib.request
import zipfile

# The 5.0.8 release as the AMXX.pl mirror published it, which now asks for a login to download it. Frag16's
# frag16-other-assets repository holds the same archives. They have no publisher signature, so each is pinned by its hash.
RELEASE = 'https://github.com/TautvydasDerzinskas/frag16-other-assets/releases/download/zombie-plague-5.0.8/'
ARCHIVES = {
    'zp508.zip': (RELEASE + 'zp508.zip', '2483b6eb9ac73c3a4e6a7cca6aa02c4530d5091d4a0ca269ffb1516b75fee842'),
    'zp_resources.zip': (RELEASE + 'zp_resources.zip', '0a57efaf9159eacca03da3cef17e0cf41dcbceeaf0200cfcf44495f284cd29cf'),
}
# The release's text files have Windows line endings. They are stored with LF so the patch applies.
TEXT = {'.sma', '.inc', '.ini', '.cfg', '.txt'}
# Release folders kept from zp508.zip, by their place in the build. Its compiled plugins are not used.
FOLDERS = {'addons/amxmodx/scripting': 'scripting', 'addons/amxmodx/configs': 'configs',
           'addons/amxmodx/data/lang': 'lang'}
MEDIA = ('models', 'sound', 'sprites')
CONFIGS = ['zombieplague.cfg', 'zombieplague.ini', 'zp_extraitems.ini', 'zp_humanclasses.ini', 'zp_zombieclasses.ini']
# The ammo packs edition's plugin list, renamed for the mode that installs it.
PLUGIN_LIST = ('plugins-zp50_ammopacks.ini', 'plugins-zombie_plague.ini')


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def fetch(cache, name):
    """The archive from the cache, downloaded when missing. Raises when its hash is not the pinned one."""
    url, digest = ARCHIVES[name]
    target = Path(cache) / name
    if target.exists() and sha256(target.read_bytes()) == digest:
        return target
    request = urllib.request.Request(url, headers={'User-Agent': 'frag16-build'})
    with urllib.request.urlopen(request, timeout=120) as response:
        data = response.read()
    if sha256(data) != digest:
        raise SystemExit(f'{name} does not match its pinned SHA-256. The mirror may have changed it.')
    target.write_bytes(data)
    return target


def extract(archive, folder, place):
    """Writes the members place() maps to a relative path into folder. Text files get LF line endings."""
    with zipfile.ZipFile(archive) as files:
        for info in files.infolist():
            name = PurePosixPath(info.filename)
            if name.is_absolute() or '..' in name.parts:
                raise SystemExit(f'{archive.name} has an unsafe path: {info.filename}')
            relative = None if info.is_dir() else place(name)
            if relative is None:
                continue
            data = files.read(info)
            if name.suffix.lower() in TEXT:
                data = data.replace(b'\r\n', b'\n')
            target = Path(folder) / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)


def release_path(name):
    if name.suffix == '.amxx':
        return None
    for prefix, folder in FOLDERS.items():
        if name.is_relative_to(prefix):
            return Path(folder) / name.relative_to(prefix)
    return None


def media_path(name):
    return Path(*name.parts) if name.parts[0] in MEDIA else None


def build(cache, patch, own, compile_plugin, output):
    """
    Builds the release in ./zp, with Frag16 Server's plugins for it from the folder own, and writes output/amxmodx (plugins,
    configs, lang) and output/cstrike (media).
    """
    work = Path('zp')
    extract(fetch(cache, 'zp508.zip'), work, release_path)
    subprocess.run(['git', 'init', '-q'], cwd=work, check=True)
    subprocess.run(['git', 'apply', '--whitespace=nowarn', patch], cwd=work, check=True)
    shutil.rmtree(output, ignore_errors=True)
    plugins = Path(output) / 'amxmodx/plugins'
    plugins.mkdir(parents=True)
    extra = sorted(Path(own).glob('*.sma'))
    # The patch has the release include Frag16 Server's own files, such as frag16_hud.inc.
    for source in sorted((work / 'scripting').rglob('*.sma')) + extra:
        compile_plugin(source, [work / 'scripting/include', Path(own)])
        shutil.move(source.stem + '.amxx', plugins / (source.stem + '.amxx'))
    configs = Path(output) / 'amxmodx/configs'
    shutil.copytree(work / 'configs/csdm', configs / 'csdm')
    for name in CONFIGS:
        shutil.copy(work / 'configs' / name, configs / name)
    # Frag16 Server's plugins load after the release's.
    release = (work / 'configs' / PLUGIN_LIST[0]).read_text()
    (configs / PLUGIN_LIST[1]).write_text(release + '\n; Frag16 Server\n\n' + ''.join(s.stem + '.amxx\n' for s in extra))
    shutil.copytree(work / 'lang', Path(output) / 'amxmodx/data/lang')
    extract(fetch(cache, 'zp_resources.zip'), Path(output) / 'cstrike', media_path)
