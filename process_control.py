"""Per-request cooperative cancellation, including child process groups."""
from contextvars import ContextVar
import os
import signal
import subprocess
import threading
import time


class ProcessingCancelled(Exception):
    pass


current_cancel = ContextVar('current_cancel', default=None)
_requests = {}
_lock = threading.Lock()


def request_event(token, cancel=False):
    with _lock:
        now = time.monotonic()
        for key, (_, created) in list(_requests.items()):
            if now - created > 900:
                del _requests[key]
        if token not in _requests:
            if len(_requests) >= 1024:
                raise ValueError('Too many requests')
            _requests[token] = (threading.Event(), now)
        event = _requests[token][0]
        if cancel:
            event.set()
        return event


def check_cancelled():
    event = current_cancel.get()
    if event is not None and event.is_set():
        raise ProcessingCancelled('처리를 중지했습니다.')


def run_process(command, **options):
    check_cancelled()
    if current_cancel.get() is None:
        return subprocess.run(command, **options)
    timeout = options.pop('timeout', None)
    data = options.pop('input', None)
    if options.pop('capture_output', False):
        options.update(stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if data is not None:
        options['stdin'] = subprocess.PIPE
    if os.name != 'nt':
        options['start_new_session'] = True
    process = subprocess.Popen(command, **options)
    started = time.monotonic()
    try:
        while True:
            check_cancelled()
            if timeout and time.monotonic() - started >= timeout:
                raise subprocess.TimeoutExpired(command, timeout)
            try:
                stdout, stderr = process.communicate(input=data, timeout=.2)
                check_cancelled()
                return subprocess.CompletedProcess(command, process.returncode, stdout, stderr)
            except subprocess.TimeoutExpired:
                data = None
    finally:
        if process.poll() is None:
            if os.name == 'nt':
                subprocess.run(['taskkill', '/PID', str(process.pid), '/T', '/F'], capture_output=True)
            else:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            process.communicate()
