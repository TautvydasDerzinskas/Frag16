"""Build the experimental Apple Silicon AMX Mod X runtime and bundled Pawn plugins."""
import concurrent.futures
import os
from pathlib import Path
import platform
import re
import shutil
import struct
import subprocess
import tempfile
import zlib

import gamedata
import zombie

HERE = Path(__file__).resolve().parent
CACHE = HERE.parent / '.runtime/amxx-cache'
OUTPUT = HERE.parent / 'build/amxx-darwin-arm64'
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
        run(*git, 'archive', '-o', Path.cwd() / 'src.tar', tree, *PATHS.get(folder, []))
        run('tar', '-xf', 'src.tar', '-C', folder)
        patch = HERE / (folder + '.patch')
        if patch.exists():
            run('git', 'init', '-q', folder)
            run('git', 'apply', '--whitespace=nowarn', patch, cwd=folder)


def sources(directory):
    base = Path(directory)
    return [base / f for f in re.findall(r"'([^']+?\.c(?:pp)?)'", (base / 'AMBuilder').read_text())]


def build(name, files, flags, link):
    print('Building', name, flush=True)
    sdk = subprocess.check_output(['xcrun', '--show-sdk-path'], text=True).strip()

    def compile_one(item):
        index, source = item
        obj = f'{name}-{index}.o'
        cpp = ['clang++', '-std=c++14', '-isystem', sdk + '/usr/include/c++/v1']
        compiler = cpp if source.suffix == '.cpp' else ['clang', '-std=gnu11']
        run(*compiler, '-w', '-O1', '-DNDEBUG', '-fPIC', '-fno-strict-aliasing',
            *flags, '-c', source, '-o', obj)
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
    build('metamod.dylib', mm_files, sdk + ['-Dlinux', '-DXASH_DLSYM_META',
          '-D__METAMOD_BUILD__', '-DOPT_TYPE="native"'], ['-dynamiclib'])
    includes = ['public', 'public/sdk', 'public/amtl', 'public/amtl/amtl', 'public/memtools',
                'third_party', 'third_party/hashing', 'third_party/utf8rewind']
    pawn = ['-Iamxx/' + d for d in includes] + [
        '-DPAWN_CELL_SIZE=64', '-DHAVE_STDINT_H', '-DHAVE_I64', '-DOSX', '-D_OSX',
        '-DPOSIX', '-DAMX_NOPROPLIST', '-DNO_ASM']
    core = sources('amxx/amxmodx') + sources('amxx/third_party/hashing') + sources('amxx/third_party/utf8rewind')
    build('amxmodx.dylib', core + [HERE / 'war3.cpp'], sdk + pawn + ['-DAMXMODX_BUILD', '-DUTF8REWINDS_EXPORTS',
          '-Iamxx/amxmodx'], ['-dynamiclib', '-lz'])
    csx = 'amxx/modules/cstrike/csx'
    build('csx_amxx.dylib', sources(csx), sdk + pawn + ['-I' + csx], ['-dynamiclib'])
    # The CStrike module reaches the game through the ReGameDLL API. Its x86 detours build but never run.
    cstrike = 'amxx/modules/cstrike/cstrike'
    build('cstrike_amxx.dylib', sources(cstrike), sdk + pawn + ['-I' + cstrike], ['-dynamiclib'])
    for module in ['engine', 'fun', 'fakemeta', 'hamsandwich']:
        base = 'amxx/modules/' + module
        # The x86 LightStyle detour is not used by the ARM64 server.
        files = [f for f in sources(base) if 'CDetour' not in f.parts]
        build(module + '_amxx.dylib', files, sdk + pawn + ['-I' + base], ['-dynamiclib'])
    compiler = [f for f in sources('amxx/compiler/libpc300')
                if f.name not in ('pawncc.c', 'libpawnc.c', 'prefix.c')]
    build('pawncc', compiler, pawn + ['-Iamxx/compiler/libpc300'], [])


def compile_plugin(source, includes=()):
    name = source.stem
    shutil.copy(source, source.name)
    # pawncc exits with 1 when it printed only warnings (upstream War3FT has some) and 2 on errors.
    args = ['./pawncc', source.name, '-iamxx/plugins/include', '-i' + str(source.parent),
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


def main():
    if platform.system() != 'Darwin' or platform.machine() != 'arm64':
        raise SystemExit('This AMX Mod X port requires Apple Silicon macOS.')
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as work:
        os.chdir(work)
        export_sources()
        shutil.copy(HERE / 'war3.inc', 'war3ft')
        compile_native()
        compile_plugin(Path('war3ft/war3ft.sma'))
        compile_plugin(Path('amxx/plugins/cstrike/statsx.sma'))
        compile_plugin(Path('amxx/plugins/cstrike/csstats.sma'))
        for source in sorted((HERE / 'plugins').glob('*.sma')):
            compile_plugin(source)
        OUTPUT.mkdir(parents=True, exist_ok=True)
        shutil.copy('amxx/plugins/lang/statsx.txt', OUTPUT)
        shutil.copy('war3ft/data/lang/war3FT.txt', OUTPUT)
        shutil.copy('war3ft/wc3.css', OUTPUT)
        shutil.copytree('war3ft/configs/war3ft', OUTPUT / 'war3ft', dirs_exist_ok=True)
        # The core and its modules read gamedata, measured here for the Apple Silicon game library.
        shutil.rmtree(OUTPUT / 'gamedata', ignore_errors=True)
        gamedata.write('amxx/gamedata/common.games', 'regamedll/regamedll', OUTPUT / 'gamedata')
        # Outpost installs the gamedata only for a game library built from this revision.
        (OUTPUT / 'regamedll.txt').write_text(REPOS['regamedll'][1] + '\n')
        zombie.build(CACHE, HERE / 'zp508.patch', HERE / 'zombie_plague', compile_plugin, OUTPUT / 'zombie_plague')
        for pattern in ['*.dylib', '*.amxx']:
            for file in Path.cwd().glob(pattern):
                shutil.copy2(file, OUTPUT)
        # Runtime checks for tests/amxx-runtime.ts, kept apart from the plugins Outpost installs.
        os.mkdir('checks')
        os.chdir('checks')
        shutil.copy('../pawncc', 'pawncc')
        shutil.copytree('../amxx/plugins/include', 'amxx/plugins/include')
        for source in sorted((HERE / 'checks').glob('*.sma')):
            compile_plugin(source)
        # Zombie Plague's checks use its includes and run in a server of their own.
        os.mkdir('zombie_plague')
        for source in sorted((HERE / 'checks/zombie_plague').glob('*.sma')):
            compile_plugin(source, [HERE / 'checks', Path('../zp/scripting/include').resolve(), HERE / 'zombie_plague'])
            shutil.move(source.stem + '.amxx', 'zombie_plague')
        os.chdir('..')
        shutil.rmtree(OUTPUT / 'checks', ignore_errors=True)
        (OUTPUT / 'checks').mkdir()
        for file in Path('checks').glob('*.amxx'):
            shutil.copy2(file, OUTPUT / 'checks')
        shutil.copytree('checks/zombie_plague', OUTPUT / 'checks/zombie_plague')
        shutil.copytree('amxx/public/licenses', OUTPUT / 'licenses', dirs_exist_ok=True)
        shutil.copy('metamod-p/GPL.txt', OUTPUT / 'licenses/metamod-GPL.txt')
        shutil.copy('hlsdk/LICENSE', OUTPUT / 'licenses/hlsdk.txt')
        shutil.copytree(HERE, OUTPUT / 'source', dirs_exist_ok=True)
        # Keep the modified sources with these local builds, including AMTL.
        run('tar', '-czf', OUTPUT / 'source/native-sources.tar.gz',
            '--exclude=.git', '--exclude=war3ft/web', 'metamod-p', 'amxx', 'war3ft', 'zp/scripting')
        os.chdir(HERE)


if __name__ == '__main__':
    main()
