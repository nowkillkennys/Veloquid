"""Host-only Terminal regression; synthetic key, no network or user secrets."""
import os
import pathlib
import pty
import select
import shutil
import subprocess
import tempfile
import time

key = 'AQ.Ab' + 'Synthetic-Only_12345.' * 24
source = pathlib.Path(__file__).resolve().parents[2] / 'scripts/gemini-connection.mjs'
with tempfile.TemporaryDirectory(prefix='veloquid-prompt-test-') as temp:
    folder = pathlib.Path(temp).resolve()
    (folder / 'scripts').mkdir()
    shutil.copyfile(source, folder / 'scripts/gemini-connection.mjs')
    master, slave = pty.openpty()
    process = subprocess.Popen(
        ['node', str(folder / 'scripts/gemini-connection.mjs'), 'setup'],
        stdin=slave, stdout=slave, stderr=slave, close_fds=True)
    os.close(slave)
    output, sent = b'', False
    try:
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            if select.select([master], [], [], 0.1)[0]:
                try:
                    output += os.read(master, 8192)
                except OSError:
                    break
                if b'cancels:' in output and not sent:
                    os.write(master, (key + '\r').encode())
                    sent = True
            if process.poll() is not None:
                break
        process.wait(timeout=2)
        file = folder / '.local/gemini.key'
        assert process.returncode == 0, 'Synthetic setup failed'
        assert file.exists() and file.read_text() == key, 'Synthetic paste changed'
        assert key.encode() not in output, 'Synthetic key was echoed'
        print('Terminal regression passed: exact paste, hidden input, private save.')
    finally:
        if process.poll() is None:
            process.kill()
            process.wait()
        os.close(master)
