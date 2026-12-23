"""Makes the part models a character needs (step 5.6, ADR 100): horns, tails, wings, lower bodies and so on are built by
Blender from make_parts.py into <project>/Parts the first time they are needed, and again when Inkwright brings a newer
make_parts.py. A model that Inkwright did not make itself is first copied to Parts/old."""
import hashlib
import json
import os
import shutil
import subprocess
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, 'make_parts.py')
MADE = 'made.json'  # in Parts: which make_parts.py made each model, and the model's own hash


def _hash(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def _version(script):
    """One hash of the scripts that shape the models; line endings don't count."""
    both = hashlib.sha256()
    for path in (script, os.path.join(os.path.dirname(script), 'make_heads.py')):
        if os.path.exists(path):
            with open(path, 'rb') as f:
                both.update(f.read().replace(b'\r\n', b'\n'))
    return both.hexdigest()


def ensure(ids, folder, blender, script=SCRIPT, run=subprocess.run):
    """Makes the missing and outdated models of `ids`. Returns what went wrong as one sentence, or None."""
    version = _version(script)
    try:
        with open(os.path.join(folder, MADE), encoding='utf8') as f:
            made = json.load(f)
    except (OSError, ValueError):
        made = {}
    want = [i for i in dict.fromkeys(ids)
            if not (os.path.exists(os.path.join(folder, i + '.fbx')) and made.get(i, {}).get('by') == version)]
    if not want:
        return None
    missing = [i for i in want if not os.path.exists(os.path.join(folder, i + '.fbx'))]
    if blender is None:  # models that are there already still do
        return f"Studio needs Blender (free, blender.org) to make {', '.join(missing)}." if missing else None
    os.makedirs(folder, exist_ok=True)
    fresh = os.path.join(folder, 'new')
    os.makedirs(fresh, exist_ok=True)
    done = run([blender, '-b', '--factory-startup', '--python', script, '--', fresh, *want], capture_output=True, text=True, timeout=600)
    failed = []
    for i in want:
        new, at = os.path.join(fresh, i + '.fbx'), os.path.join(folder, i + '.fbx')
        if not os.path.exists(new):
            failed.append(i)
            continue
        if os.path.exists(at) and _hash(at) != made.get(i, {}).get('is'):  # not ours, or changed by hand
            old = os.path.join(folder, 'old')
            os.makedirs(old, exist_ok=True)
            shutil.copy2(at, os.path.join(old, f"{i}-{time.strftime('%Y-%m-%d-%H%M%S')}.fbx"))
        os.replace(new, at)
        made[i] = {'by': version, 'is': _hash(at)}
    with open(os.path.join(folder, MADE), 'w', encoding='utf8') as f:
        json.dump(made, f, indent=1, sort_keys=True)
    if failed:
        why = (done.stderr or done.stdout or '').strip().splitlines()[-1:]
        return f"Blender could not make {', '.join(failed)}{': ' + why[0] if why else ''}."
    return None
