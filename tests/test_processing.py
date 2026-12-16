import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import document_ocr
import lecture_provider
from process_control import current_cancel, request_event, run_process, ProcessingCancelled


class ProcessingTests(unittest.TestCase):
    def test_ocr_five_minute_budget(self):
        with patch('document_ocr.time.monotonic', return_value=10):
            self.assertEqual(document_ocr.OCRReader().deadline, 310)

    def test_disabled_ocr_does_not_read_images(self):
        with patch('lecture_provider.OCRReader.image', side_effect=AssertionError('OCR disabled')):
            with self.assertRaisesRegex(lecture_provider.ProviderError, 'OCR을 켜야'):
                lecture_provider.document_text(b'image', '.png', use_ocr=False)
        from pypdf import PdfWriter
        writer = PdfWriter(); writer.add_blank_page(width=100, height=100)
        buffer = io.BytesIO(); writer.write(buffer)
        with patch('lecture_provider.OCRReader.pdf_page', side_effect=AssertionError('OCR disabled')):
            with self.assertRaisesRegex(lecture_provider.ProviderError, 'OCR을 켜거나'):
                lecture_provider.document_text(buffer.getvalue(), '.pdf', use_ocr=False)

    def test_cancel_terminates_active_process(self):
        event = threading.Event()
        token = current_cancel.set(event)
        timer = threading.Timer(.5, event.set)
        with tempfile.TemporaryDirectory() as directory:
            marker = Path(directory) / 'completed'
            command = [sys.executable, '-c', 'import time,pathlib; time.sleep(2); pathlib.Path(' + repr(str(marker)) + ').write_text("late result")']
            timer.start()
            started = time.monotonic()
            try:
                with self.assertRaises(ProcessingCancelled):
                    run_process(command, capture_output=True, encoding='utf-8', timeout=10)
                self.assertLess(time.monotonic() - started, 2)
                self.assertFalse(marker.exists())
            finally:
                timer.cancel(); current_cancel.reset(token)

    def test_cancel_before_start_and_isolation(self):
        event = request_event('a' * 32, cancel=True)
        self.assertTrue(request_event('a' * 32).is_set())
        self.assertFalse(request_event('b' * 32).is_set())
        token = current_cancel.set(event)
        try:
            with patch('process_control.subprocess.Popen') as spawn:
                with self.assertRaises(ProcessingCancelled):
                    run_process(['unused'])
                spawn.assert_not_called()
        finally:
            current_cancel.reset(token)

    def test_cancellable_process_receives_input(self):
        token = current_cancel.set(threading.Event())
        try:
            result = run_process([sys.executable, '-c', 'import sys,time; text=sys.stdin.read(); time.sleep(.4); print(text)'],
                                 input='input text', capture_output=True, encoding='utf-8', timeout=3)
            self.assertEqual(result.stdout.strip(), 'input text')
        finally:
            current_cancel.reset(token)
