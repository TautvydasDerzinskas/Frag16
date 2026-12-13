"""Write the AMX Mod X gamedata Frag16 Server ships for this platform's 64-bit game library.

Upstream gamedata holds x86 offsets. This module keeps upstream's CS files and member names, but measures every
member offset again by compiling ReGameDLL's own headers, at the revision the game library was built from, for this
machine. Members that the ReGameDLL headers no longer have are left out, so a lookup fails instead of reading the
wrong field.
"""
import os
from pathlib import Path
import platform
import re
import subprocess
import tempfile

# Upstream folders with CS class members. Each class section lists members with an offset per platform.
MEMBER_FOLDERS = ['entities.games/cstrike', 'gamerules.games/cstrike', 'hostages.games/cstrike', 'others.games/cstrike']
VIRTUAL = 'virtual.games/cstrike/offsets-common.txt'
# ReGameDLL's own build definitions (regamedll/CMakeLists.txt), which change its class layouts: common ones, then those
# for MSVC on Windows or for every other compiler.
DEFINES = ['REGAMEDLL_FIXES', 'REGAMEDLL_API', 'REGAMEDLL_ADD', 'UNICODE_FIXES', 'BUILD_LATEST', 'CLIENT_WEAPONS',
           'USE_QSTRING', 'NDEBUG']
MSVC_DEFINES = ['_CRT_SECURE_NO_WARNINGS', '_CRT_NONSTDC_NO_DEPRECATE']
OTHER_DEFINES = ['_LINUX', 'LINUX', '_GLIBCXX_USE_CXX11_ABI=0', '_stricmp=strcasecmp', '_strnicmp=strncasecmp',
                 '_strdup=strdup', '_unlink=unlink', '_snprintf=snprintf', '_vsnprintf=vsnprintf', '_write=write',
                 '_close=close', '_access=access', '_vsnwprintf=vswprintf']


def defines(system=None):
    """ReGameDLL's definitions for the game library of this system, or of the system named as platform.system() would
    name it."""
    return DEFINES + (MSVC_DEFINES if (system or platform.system()) == 'Windows' else OTHER_DEFINES)
# Bytes per element on this machine for gamedata types with a fixed size. Others (class, structure, string,
# function) are not checked.
SIZES = {'boolean': 1, 'character': 1, 'short': 2, 'integer': 4, 'float': 4, 'stringint': 4, 'vector': 12,
         'classptr': 8, 'pointer': 8, 'edict': 8, 'entvars': 8, 'stringptr': 8, 'ehandle': 16}
INCLUDES = ['', 'engine', 'common', 'dlls', 'game_shared', 'pm_shared', 'regamedll', 'public', 'public/regamedll']
MASTER_HEADER = '''/**
 * Frag16 Server: the gamedata this runtime ships, written by native/gamedata.py. Member offsets are measured from
 * ReGameDLL's headers for this platform's 64-bit game library. Upstream's x86 signatures and engine offsets are
 * left out.
 */

"Game Master"
{
'''


def members(text):
    """Yields ((class, member), expected size or None) for every member of every class in an upstream file."""
    for section in re.finditer(r'^\t\t\t"(\w+)"\s*\n\t\t\t\{(.*?)\n\t\t\t\}', text, re.M | re.S):
        for member in re.finditer(r'^\t\t\t\t\t"(\w+)"[^\n]*\n\t\t\t\t\t\{(.*?)\n\t\t\t\t\t\}', section.group(2),
                                  re.M | re.S):
            kind = re.search(r'"type"\s+"(\w+)"', member.group(2))
            count = re.search(r'"size"\s+"(\d+)"', member.group(2))
            size = SIZES.get(kind.group(1)) if kind else None
            yield (section.group(1), member.group(1)), size and size * int(count.group(1) if count else 1)


# The C++ library headers ReGameDLL's headers include. They are included before private members are made public, so
# the redefinition reaches only ReGameDLL's classes: GCC's library declares members private and then public again,
# which the compiler refuses once both say public.
STANDARD = ['algorithm', 'cstddef', 'cstdio', 'deque', 'fstream', 'functional', 'iomanip', 'list', 'map', 'sstream',
            'string', 'type_traits', 'vector']


def program(pairs):
    """A program that prints the offset and size of each (class, member), and the line of the first member."""
    lines = [f'#include <{header}>' for header in STANDARD]
    lines += ['#define private public', '#define protected public', '#include "precompiled.h"', 'int main() {']
    first = len(lines) + 1
    lines += [f'\tprintf("%zu %zu\\n", offsetof({c}, {m}), sizeof((({c} *)0)->{m}));' for c, m in pairs]
    lines.append('\treturn 0;\n}')
    return '\n'.join(lines) + '\n', first


def compiler_flags(regamedll, work):
    """clang++ flags that compile against ReGameDLL's headers (at regamedll) as the game library was built. Writes the
    version header they include into work."""
    work = Path(work)
    (work / 'version').mkdir(parents=True, exist_ok=True)
    (work / 'version/appversion.h').write_text('#pragma once\n#define APP_VERSION "frag16-gamedata"\n')
    return ['-I' + str(work), *('-I' + str(Path(regamedll) / d) for d in INCLUDES), *('-D' + d for d in defines())]


def measure(pairs, regamedll, flags=()):
    """Compiles a program that prints each member's offset and size, with the build's compiler flags for this system.
    Returns {(class, member): (offset, size)}."""
    # On macOS the C++ headers are in the SDK. Elsewhere clang++ finds its own.
    if platform.system() == 'Darwin':
        sdk = subprocess.check_output(['xcrun', '--show-sdk-path'], text=True).strip()
        system = ['-isystem', sdk + '/usr/include/c++/v1']
    else:
        system = []
    with tempfile.TemporaryDirectory() as work:
        work = Path(work)
        compiler = ['clang++', '-std=c++14', *system, '-w', '-Wno-invalid-offsetof', '-ferror-limit=0', *flags,
                    *compiler_flags(regamedll, work)]
        # clang targets the MSVC ABI on Windows, as the game library was built with, and Windows runs only .exe files.
        program_file = 'offsets.exe' if platform.system() == 'Windows' else 'offsets'
        wanted = list(pairs)
        while True:
            text, first = program(wanted)
            (work / 'offsets.cpp').write_text(text)
            result = subprocess.run([*compiler, 'offsets.cpp', '-o', program_file], cwd=work, capture_output=True,
                                    text=True)
            if result.returncode == 0:
                break
            # Drop members the headers no longer have (renamed, removed, or in a template) and try again.
            bad = {int(n) - first for n in re.findall(r'^offsets\.cpp:(\d+):\d+: error', result.stderr, re.M)}
            if not bad or any(i < 0 or i >= len(wanted) for i in bad):
                raise SystemExit('Could not measure gamedata offsets:\n' + result.stderr[-4000:])
            wanted = [pair for i, pair in enumerate(wanted) if i not in bad]
        values = subprocess.check_output([work / program_file], text=True).split()
    return {pair: (int(values[2 * i]), int(values[2 * i + 1])) for i, pair in enumerate(wanted)}


def rewrite(text, offsets, key='mac'):
    """Gives each member one offset for the platform key in place of upstream's per-platform values, and removes the
    rest."""
    quoted = f'"{key}"'

    def section(match):
        name, body = match.group(1), match.group(2)

        def member(block):
            offset = offsets.get((name, block.group(2)))
            if offset is None:
                return ''
            inner = re.sub(r'\n\t*"(windows|linux|mac)"\s+"[^"]*"', '', block.group(4)).rstrip()
            return f'{block.group(1)}{inner}\n\t\t\t\t\t\t{quoted:<12}"{offset}"\n\t\t\t\t\t}}\n'

        body = re.sub(r'(^\t\t\t\t\t"(\w+)"[^\n]*\n(\t\t\t\t\t\{))(.*?)\n\t\t\t\t\t\}\n', member, body, flags=re.M | re.S)
        return f'\t\t\t"{name}"\n\t\t\t{{{body}\n\t\t\t}}'
    return re.sub(r'^\t\t\t"(\w+)"\s*\n\t\t\t\{(.*?)\n\t\t\t\}', section, text, flags=re.M | re.S)


def relative(path, root):
    """path below root, with the forward slashes AMX Mod X's master files use. On Windows a path's own text has
    backslashes, so the game rules master file, which takes the paths that start with "gamerules.games/", got none."""
    return path.relative_to(root).as_posix()


def master(folder, files):
    entries = ''.join(f'\t"{file}"\n\t{{\n\t\t"game"  "cstrike"\n\t}}\n\n' for file in files)
    (folder / 'master.games.txt').write_text(MASTER_HEADER + entries.rstrip('\n') + '\n}\n')


def items_only(text):
    """Upstream's game.cstrike.txt with only its "ItemInfos" block (buy aliases and item data), no signatures."""
    start = text.index('"ItemInfos"')
    depth = 0
    for end in range(text.index('{', start), len(text)):
        depth += {'{': 1, '}': -1}.get(text[end], 0)
        if depth == 0:
            return '"Games"\n{\n\t"#default"\n\t{\n\t\t' + text[start:end + 1] + '\n\t}\n}\n'
    raise ValueError('game.cstrike.txt has an unclosed ItemInfos block')


def write(upstream, regamedll, root, key='mac', flags=()):
    """Writes the gamedata folder at root from upstream (AMX Mod X gamedata/common.games, patched) and ReGameDLL, with
    offsets under the platform key AMX Mod X reads here: mac, linux or windows. Offsets are measured with the compiler
    flags given, the build's for this system."""
    upstream, output = Path(upstream), Path(root) / 'common.games'
    files = sorted(relative(p, upstream) for folder in MEMBER_FOLDERS for p in (upstream / folder).glob('*.txt')
                   if p.name.startswith('offsets-'))
    texts = {f: (upstream / f).read_text() for f in files}
    pairs = dict(item for text in texts.values() for item in members(text))
    measured = measure(pairs, Path(regamedll).resolve(), flags)
    # A member whose size differs from its gamedata type changed type in ReGameDLL, so it is left out too.
    offsets = {pair: offset for pair, (offset, size) in measured.items() if pairs[pair] in (None, size)}
    changed = sorted(f'{c}::{m} ({size} bytes, expected {pairs[(c, m)]})' for (c, m), (_, size) in measured.items()
                     if (c, m) not in offsets)
    shipped = [VIRTUAL]
    (output / VIRTUAL).parent.mkdir(parents=True, exist_ok=True)
    (output / VIRTUAL).write_text((upstream / VIRTUAL).read_text())
    for file, text in texts.items():
        if not any(pair in offsets for pair, _ in members(text)):
            continue
        (output / file).parent.mkdir(parents=True, exist_ok=True)
        (output / file).write_text(rewrite(text, offsets, key))
        shipped.append(file)
    master(output, shipped)
    # fakemeta's get/set_gamerules_* natives read their own master file, with paths from that folder.
    rules = 'gamerules.games/'
    master(output / rules, [file[len(rules):] for file in shipped if file.startswith(rules)])
    # The cstrike module stops unless it can read modules.games. It reaches the game through the ReGameDLL API, so
    # upstream's x86 function signatures there are left out, but not its item data: the buy forwards name what a buy
    # command buys from its buy aliases.
    modules = Path(root) / 'modules.games'
    modules.mkdir()
    cstrike = (upstream.parent / 'modules.games' / 'game.cstrike.txt').read_text()
    (modules / 'game.cstrike.txt').write_text(items_only(cstrike))
    master(modules, ['game.cstrike.txt'])
    missing = sorted(f'{c}::{m}' for c, m in pairs if (c, m) not in measured)
    print(f'gamedata: {len(offsets)} member offsets. Not in ReGameDLL: {", ".join(missing)}. '
          f'Changed type: {", ".join(changed) or "none"}.', flush=True)
    return missing + changed


if __name__ == '__main__':
    import sys
    write(*sys.argv[1:5])
