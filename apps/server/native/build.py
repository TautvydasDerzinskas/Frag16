"""Build the 64-bit AMX Mod X runtime and bundled Pawn plugins for this machine: Apple Silicon, Linux x64 or Windows
x64."""
import concurrent.futures
import contextlib
import os
from pathlib import Path
import platform
import re
import shutil
import struct
import subprocess
import tempfile
from typing import List, NamedTuple
import zlib

import gamedata
import zombie


class Target(NamedTuple):
    name: str
    library: str  # Extension of a shared library.
    module: str  # What follows a module's name: AMX Mod X looks for <name>_amxx_amd64.so on 64-bit Linux.
    platform: str  # The gamedata platform key AMX Mod X reads.
    defines: List[str]  # AMX Mod X's own platform definitions.
    flags: List[str]  # Compiler flags for every library.
    shared: List[str]  # Link flags for a shared library.
    posix: bool = True
    executable: str = ''  # Extension of a program.
    program: List[str] = ['-lm']  # Link flags for a program: the Pawn compiler.


TARGETS = {
    ('Darwin', 'arm64'): Target('darwin-arm64', '.dylib', '_amxx.dylib', 'mac', ['-DOSX', '-D_OSX'], ['-fPIC'],
                                ['-dynamiclib']),
    # As upstream builds for Linux: hidden symbols, so one library's globals never bind to another's. The C++ runtime
    # is linked in and kept private, so the libraries run on older systems than the one that built them.
    ('Linux', 'x86_64'): Target('linux-x64', '.so', '_amxx_amd64.so', 'linux',
                                ['-DLINUX', '-D_LINUX'],
                                ['-fPIC', '-fvisibility=hidden', '-fvisibility-inlines-hidden'],
                                ['-shared', '-static-libstdc++', '-static-libgcc', '-Wl,--exclude-libs,ALL',
                                 '-Wl,--no-undefined', '-ldl', '-lm']),
    # FWGS builds the Windows game library with MSVC. clang targets the same ABI there, with the C runtime linked in.
    # Visual Studio's C++ library refuses a clang older than the one it ships with; this C++14 code needs nothing new.
    # Each library gets a PDB, so the engine's crash handler can name the function and line that crashed.
    ('Windows', 'AMD64'): Target('win32-x64', '.dll', '_amxx.dll', 'windows', ['-DWIN32', '-D_WINDOWS'],
                                 ['-fms-runtime-lib=static', '-D_CRT_SECURE_NO_WARNINGS', '-D_CRT_SECURE_NO_DEPRECATE',
                                  '-D_CRT_NONSTDC_NO_DEPRECATE', '-D_ALLOW_COMPILER_AND_STL_VERSION_MISMATCH', '-g',
                                  '-gcodeview'],
                                 ['-shared', '-fms-runtime-lib=static', '-luser32', '-ladvapi32', '-g'], posix=False,
                                 # The Pawn compiler messages the window that started it, through user32.
                                 executable='.exe', program=['-fms-runtime-lib=static', '-luser32']),
}
TARGET = TARGETS.get((platform.system(), platform.machine()))
HERE = Path(__file__).resolve().parent
CACHE = HERE.parent / '.runtime/amxx-cache'
OUTPUT = HERE.parent / 'build' / ('amxx-' + (TARGET.name if TARGET else 'unsupported'))
# AMTL is the public/amtl gitlink at the pinned AMX Mod X revision.
REPOS = {
    'war3ft': ('wc3mods/war3ft', '31aaf3e434aba9c2a869ef89da5c2885f47efbcb'),
    'amxx': ('alliedmodders/amxmodx', 'b15db3841d5d2b68250a04f9e2d95eaa357765a7'),
    'amxx/public/amtl': ('alliedmodders/amtl', 'bee3fc51a95a6aab4143779316353ed64531fbf3'),
    'metamod-p': ('FWGS/metamod-p', 'd5679e0eab6396f0a2ad6ddd3faab8f3b7136dbf'),
    'hlsdk': ('alliedmodders/hlsdk', 'a0edb7792a96998d349325bebab8ea41ec5cb239'),
    # The revision the CS16Client cs_arm64.dylib was built from. Only its headers are used, to measure gamedata.
    'regamedll': ('Vladislav4KZ/ReGameDLL_CS', '29594522d2426af66cf18f9e5a0f4b3aee21bd95'),
}
# Folders to export from a repository, where not all of it is needed.
PATHS = {
    'regamedll': ['regamedll/' + d for d in
                  ['common', 'dlls', 'engine', 'game_shared', 'pm_shared', 'public', 'regamedll']],
}


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def archive(repo, tree, paths, output):
    """Writes a tree of the repository to the tar file output, with the line ends its files were committed with. Git
    would convert them as it checks out files: to CRLF on a Windows runner, where the patches would not apply."""
    run('git', '-C', repo, '-c', 'core.autocrlf=false', 'archive', '-o', output, tree, *paths)


def export_sources():
    for folder, (project, revision) in REPOS.items():
        repo = CACHE / project.split('/')[-1]
        git = ['git', '-C', repo]
        if not (repo / '.git').exists():
            run('git', 'init', '-q', repo)
        if subprocess.call([*git, 'cat-file', '-e', revision], stderr=subprocess.DEVNULL):
            run(*git, 'fetch', '--depth=1', 'https://github.com/' + project, revision)
        Path(folder).mkdir(parents=True, exist_ok=True)
        # Export only the War3FT source tree. No custom game media or binaries.
        tree = revision + ':war3ft' if folder == 'war3ft' else revision
        archive(repo, tree, PATHS.get(folder, []), Path.cwd() / 'src.tar')
        run('tar', '-xf', 'src.tar', '-C', folder)
        patch = HERE / (folder + '.patch')
        if patch.exists():
            run('git', 'init', '-q', folder)
            run('git', 'apply', '--whitespace=nowarn', patch, cwd=folder)


def sources(directory):
    base = Path(directory)
    return [base / f for f in re.findall(r"'([^']+?\.c(?:pp)?)'", (base / 'AMBuilder').read_text())]


def cxx_includes():
    """The C++ headers clang++ needs on macOS, where they are in the SDK. Elsewhere it finds its own."""
    if platform.system() != 'Darwin':
        return []
    sdk = subprocess.check_output(['xcrun', '--show-sdk-path'], text=True).strip()
    return ['-isystem', sdk + '/usr/include/c++/v1']


def build(name, files, flags, link):
    print('Building', name, flush=True)
    includes = cxx_includes()

    def compile_one(item):
        # A file given as (source, flags) compiles with those flags in place of the library's.
        index, source = item
        source, own = source if isinstance(source, tuple) else (source, flags)
        obj = f'{name}-{index}.o'
        cpp = ['clang++', '-std=c++14', *includes]
        compiler = cpp if source.suffix == '.cpp' else ['clang', '-std=gnu11']
        run(*compiler, '-w', '-O1', '-DNDEBUG', '-fno-strict-aliasing',
            *own, '-c', source, '-o', obj)
        return obj

    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        objects = list(pool.map(compile_one, enumerate(files)))
    run('clang++', *objects, *link, '-o', name)


def compile_native():
    mm = Path('metamod-p/metamod')
    sdk = ['-Ihlsdk/' + d for d in 'common dlls engine game_shared public pm_shared'.split()]
    sdk += ['-I' + str(mm), '-Imetamod-p/hlsdk/common']
    # Select Metamod's POSIX implementations, patched for Darwin and the matching SDK.
    mm_files = [mm / f for f in re.findall(r'\b\w+\.cpp', (mm / 'CMakeLists.txt').read_text())]
    lib, shared = TARGET.library, TARGET.shared
    posix = ['-Dlinux'] if TARGET.posix else []
    build('metamod' + lib, mm_files, sdk + TARGET.flags + posix + ['-DXASH_DLSYM_META', '-D__METAMOD_BUILD__',
          '-DOPT_TYPE="native"'], shared)
    includes = ['public', 'public/sdk', 'public/amtl', 'public/amtl/amtl', 'public/memtools',
                'third_party', 'third_party/hashing', 'third_party/utf8rewind']
    pawn = ['-Iamxx/' + d for d in includes] + TARGET.defines + TARGET.flags + [
        '-DPAWN_CELL_SIZE=64', '-DHAVE_STDINT_H', '-DHAVE_I64', '-DAMX_NOPROPLIST', '-DNO_ASM'] + (
        ['-DPOSIX'] if TARGET.posix else [])
    core = sources('amxx/amxmodx') + sources('amxx/third_party/hashing') + sources('amxx/third_party/utf8rewind')
    # Windows has no system zlib, so the core gets the copy AMX Mod X carries, as upstream builds it there.
    zlib = ['-lz'] if TARGET.posix else []
    if not TARGET.posix:
        core += sources('amxx/third_party/zlib')
    # War3FT's calls into the game compile against the game library's own ReGameDLL headers, apart from AMX Mod X's.
    game = gamedata.compiler_flags(Path('regamedll/regamedll').resolve(), Path('war3_game').resolve())
    war3 = [HERE / 'war3.cpp', (HERE / 'war3_game.cpp', TARGET.flags + game)]
    build('amxmodx' + lib, core + war3, sdk + pawn + ['-DAMXMODX_BUILD', '-DUTF8REWINDS_EXPORTS', '-Iamxx/amxmodx'],
          shared + zlib)
    csx = 'amxx/modules/cstrike/csx'
    build('csx' + TARGET.module, sources(csx), sdk + pawn + ['-I' + csx], shared)
    # The CStrike module reaches the game through the ReGameDLL API. Its x86 detours build but never run.
    cstrike = 'amxx/modules/cstrike/cstrike'
    build('cstrike' + TARGET.module, sources(cstrike), sdk + pawn + ['-I' + cstrike], shared)
    for module in ['engine', 'fun', 'fakemeta', 'hamsandwich']:
        base = 'amxx/modules/' + module
        # The x86 LightStyle detour is not used by a 64-bit server.
        files = [f for f in sources(base) if 'CDetour' not in f.parts]
        build(module + TARGET.module, files, sdk + pawn + ['-I' + base], shared)
    # War3FT saves XP through SQLx's SQLite driver, with the copy of SQLite AMX Mod X carries. Its worker thread runs
    # threaded queries, on this system's threads.
    sqlite = 'amxx/modules/sqlite'
    other = 'WinThreads.cpp' if TARGET.posix else 'PosixThreads.cpp'
    files = [f for f in sources(sqlite) if f.name != other]
    flags = ['-I' + sqlite + d for d in ('', '/sqlitepp', '/thread')]
    flags += ['-Iamxx/third_party/sqlite', '-DSM_DEFAULT_THREADER'] + (['-Dstricmp=strcasecmp'] if TARGET.posix else [])
    build('sqlite' + TARGET.module, files, sdk + pawn + flags, shared + (['-lpthread'] if TARGET.posix else []))
    compiler = [f for f in sources('amxx/compiler/libpc300')
                if f.name not in ('pawncc.c', 'libpawnc.c', 'prefix.c')]
    build('pawncc' + TARGET.executable, compiler, pawn + ['-Iamxx/compiler/libpc300'], TARGET.program)


def compile_plugin(source, includes=()):
    name = source.stem
    shutil.copy(source, source.name)
    # pawncc exits with 1 when it printed only warnings (upstream War3FT has some) and 2 on errors.
    pawncc = str(Path.cwd() / ('pawncc' + TARGET.executable))
    args = [pawncc, source.name, '-iamxx/plugins/include', '-i' + str(source.parent),
            *['-i' + str(folder) for folder in includes], '-o' + name + '.amx', '-d0']
    code = subprocess.call(args)
    if code not in (0, 1):
        raise subprocess.CalledProcessError(code, args)
    image = Path(name + '.amx').read_bytes()
    packed = zlib.compress(image)
    # One AMXX v3 section with 8-byte cells. AMX_HEADER.stp gives the VM memory size.
    memory = struct.unpack_from('<I', image, 24)[0]
    header = struct.pack('<IHBBIIII', 0x414d5858, 0x0300, 1, 8, len(packed), len(image), memory, 24)
    Path(name + '.amxx').write_bytes(header + packed)


@contextlib.contextmanager
def inside(folder):
    """Works in folder, then goes back to the folder it was in, also when the work fails. Windows can't delete the
    folder a program is in, so a failed build would otherwise leave its temporary sources in the cache."""
    before = os.getcwd()
    os.chdir(folder)
    try:
        yield
    finally:
        os.chdir(before)


def main():
    if not TARGET:
        raise SystemExit('This AMX Mod X port builds on Apple Silicon macOS, Linux x64 and Windows x64.')
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as work, inside(work):
        export_sources()
        shutil.copy(HERE / 'war3.inc', 'war3ft')
        compile_native()
        # Frag16 Server's player key (player_id.inc) names a player's saved XP.
        compile_plugin(Path('war3ft/war3ft.sma'), [HERE / 'plugins'])
        compile_plugin(Path('amxx/plugins/cstrike/statsx.sma'))
        compile_plugin(Path('amxx/plugins/cstrike/csstats.sma'))
        for source in sorted((HERE / 'plugins').glob('*.sma')):
            compile_plugin(source)
        OUTPUT.mkdir(parents=True, exist_ok=True)
        (OUTPUT / 'sprites').mkdir(parents=True, exist_ok=True)
        shutil.copy2(HERE / 'sprites/frag16_smoke.spr', OUTPUT / 'sprites/frag16_smoke.spr')
        shutil.copy2(HERE / 'sprites/frag16_advert.spr', OUTPUT / 'sprites/frag16_advert.spr')
        (OUTPUT / 'adverts').mkdir(parents=True, exist_ok=True)
        shutil.copy2(HERE / 'adverts/spots.ini', OUTPUT / 'adverts/spots.ini')
        shutil.copy('amxx/plugins/lang/statsx.txt', OUTPUT)
        shutil.copy('war3ft/data/lang/war3FT.txt', OUTPUT)
        shutil.copy('war3ft/wc3.css', OUTPUT)
        shutil.copytree('war3ft/configs/war3ft', OUTPUT / 'war3ft', dirs_exist_ok=True)
        # The core and its modules read gamedata, measured here for this platform's game library.
        shutil.rmtree(OUTPUT / 'gamedata', ignore_errors=True)
        gamedata.write('amxx/gamedata/common.games', 'regamedll/regamedll', OUTPUT / 'gamedata', TARGET.platform,
                       TARGET.flags)
        # Frag16 Server installs the gamedata only for a game library built from this revision.
        (OUTPUT / 'regamedll.txt').write_text(REPOS['regamedll'][1] + '\n')
        zombie.build(CACHE, HERE / 'zp508.patch', HERE / 'zombie_plague', compile_plugin, OUTPUT / 'zombie_plague')
        for pattern in ['*' + TARGET.library, '*.amxx']:
            for file in Path.cwd().glob(pattern):
                shutil.copy2(file, OUTPUT)
        # The libraries' debug symbols, where the build writes them (Windows), for crash reports.
        shutil.rmtree(OUTPUT / 'symbols', ignore_errors=True)
        for file in Path.cwd().glob('*.pdb'):
            (OUTPUT / 'symbols').mkdir(exist_ok=True)
            shutil.copy2(file, OUTPUT / 'symbols')
        # Runtime checks for tests/amxx-runtime.ts, kept apart from the plugins Frag16 Server installs.
        os.mkdir('checks')
        os.chdir('checks')
        shutil.copy('../pawncc' + TARGET.executable, 'pawncc' + TARGET.executable)
        shutil.copytree('../amxx/plugins/include', 'amxx/plugins/include')
        # The vote kick's and the admin plugin's checks test the rules their plugins include.
        for source in sorted((HERE / 'checks').glob('*.sma')):
            compile_plugin(source, [HERE / 'plugins'])
        # Each game mode's checks run in a server of their own, with the mode installed. Zombie Plague's use its
        # includes; CSDM's and GunGame's, the plugins'. War3FT's read its database through SQLx.
        modes = {
            'zombie_plague': [Path('../zp/scripting/include').resolve(), HERE / 'zombie_plague'],
            'csdm': [HERE / 'plugins'],
            'gungame': [HERE / 'plugins'],
            'war3ft': [],
            # Warmup's checks, each in a server of its own.
            'warmup': [],
            'warmup_stop': [],
            'warmup_off': [],
            'war3ft_warmup': [],
        }
        for mode, includes in modes.items():
            os.mkdir(mode)
            for source in sorted((HERE / 'checks' / mode).glob('*.sma')):
                compile_plugin(source, [HERE / 'checks', *includes])
                shutil.move(source.stem + '.amxx', mode)
        os.chdir('..')
        shutil.rmtree(OUTPUT / 'checks', ignore_errors=True)
        (OUTPUT / 'checks').mkdir()
        for file in Path('checks').glob('*.amxx'):
            shutil.copy2(file, OUTPUT / 'checks')
        for mode in modes:
            shutil.copytree('checks/' + mode, OUTPUT / 'checks' / mode)
        shutil.copytree('amxx/public/licenses', OUTPUT / 'licenses', dirs_exist_ok=True)
        shutil.copy('metamod-p/GPL.txt', OUTPUT / 'licenses/metamod-GPL.txt')
        shutil.copy('hlsdk/LICENSE', OUTPUT / 'licenses/hlsdk.txt')
        shutil.copytree(HERE, OUTPUT / 'source', dirs_exist_ok=True)
        # Keep the modified sources with these local builds, including AMTL.
        # A relative path: GNU tar on Windows reads the drive letter in an absolute one as a host name.
        run('tar', '-czf', os.path.relpath(OUTPUT / 'source/native-sources.tar.gz'),
            '--exclude=.git', '--exclude=war3ft/web', 'metamod-p', 'amxx', 'war3ft', 'zp/scripting')


if __name__ == '__main__':
    main()
