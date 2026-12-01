"""Keep dependency copies usable on Windows without changing machine policy.

The component manager copies complete archives, including deeply nested unused
examples. Prefix copy paths with the documented extended Windows path syntax.
This hook is enabled only for this project's build processes via PYTHONPATH.
SDK sources and downloaded components remain unchanged.
"""

import os
import shutil
import builtins
import io

if os.name == "nt":
    _copytree = shutil.copytree

    def _extended(value):
        if isinstance(value, int):
            return value
        path = os.path.abspath(os.fspath(value))
        if path.startswith("\\\\?\\"):
            return path
        if path.startswith("\\\\"):
            return "\\\\?\\UNC\\" + path[2:]
        return "\\\\?\\" + path

    def _copy_with_long_paths(src, dst, *args, **kwargs):
        _copytree(_extended(src), _extended(dst), *args, **kwargs)
        return dst

    shutil.copytree = _copy_with_long_paths

    # Integrity checking also probes individual deep paths through pathlib.
    # Keep logical project paths unchanged; extend only the filesystem calls.
    def _filesystem_call(function):
        def wrapped(path=".", *args, **kwargs):
            return function(_extended(path), *args, **kwargs)

        return wrapped

    for _name in ("stat", "lstat", "scandir", "listdir", "chmod", "utime", "mkdir", "unlink", "rmdir"):
        setattr(os, _name, _filesystem_call(getattr(os, _name)))
    builtins.open = _filesystem_call(builtins.open)
    io.open = _filesystem_call(io.open)
