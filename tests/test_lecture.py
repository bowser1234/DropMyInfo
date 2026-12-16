import base64
import io
import json
import os
from pathlib import Path
import subprocess
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import zipfile

import lecture_provider as provider
import server


def upload(name='lecture.txt', data='생성형 AI 강의: attention을 학습합니다.'.encode()):
    return {'name': name, 'data': base64.b64encode(data).decode()}


def zip_document(files):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as archive:
        for name, text in files.items():
            archive.writestr(name, text)
    return out.getvalue()


CLASSIFICATION = {'course': '생성형 AI', 'topic': 'Transformer', 'material_type': '강의자료',
                  'week': '3주차', 'tags': ['attention'], 'reason': '본문 주제', 'confidence': .9}
SUMMARY = {'overview': '요약', 'key_points': ['핵심'], 'key_terms': [{'term': '질의', 'definition': 'Query'}],
           'study_questions': ['어떻게 작동하나요?'], 'limitations': ''}


class ExtractionTests(unittest.TestCase):
    def test_text_encodings(self):
        for encoding in ('utf-8', 'utf-16'):
            self.assertEqual(provider.document_text('안녕하세요'.encode(encoding), '.txt')[0], '안녕하세요')

    def test_invalid_inputs(self):
        for payload in (upload('a.hwp'), upload(data=b''), {'name': 'a.txt', 'data': '$$$'}, upload(data=b'\xff')):
            with self.subTest(payload=payload['name']), self.assertRaises(server.ClientError):
                server.file_content(payload)
        with self.assertRaises(provider.ProviderError):
            provider.document_text(b'a' * 160001, '.txt')

    def test_office_formats_and_slide_order(self):
        data = zip_document({'ppt/slides/slide10.xml': '<slide><t>Tenth</t></slide>',
                             'ppt/slides/slide2.xml': '<slide><t>Second</t></slide>'})
        text, warning = provider.document_text(data, '.pptx')
        self.assertLess(text.index('Second'), text.index('Tenth'))
        self.assertTrue(warning)
        for ext, name in (('.docx', 'word/document.xml'), ('.hwpx', 'Contents/section0.xml')):
            self.assertIn('한글', provider.document_text(zip_document({name: '<doc><t>한글</t></doc>'}), ext)[0])

    def test_bad_archives(self):
        for data in (b'not a zip', zip_document({'Contents/section0.xml': '<!DOCTYPE x><doc/>'})):
            with self.assertRaises(provider.ProviderError):
                provider.document_text(data, '.hwpx')

    def test_pdf(self):
        from pypdf import PdfWriter
        from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject
        writer = PdfWriter()
        page = writer.add_blank_page(width=600, height=800)
        font = DictionaryObject({NameObject('/Type'): NameObject('/Font'), NameObject('/Subtype'): NameObject('/Type1'), NameObject('/BaseFont'): NameObject('/Helvetica')})
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): font})})
        stream = DecodedStreamObject(); stream.set_data(b'BT /F1 12 Tf 20 700 Td (Transformer lecture) Tj ET')
        page[NameObject('/Contents')] = writer._add_object(stream)
        out = io.BytesIO(); writer.write(out)
        text, warning = provider.document_text(out.getvalue(), '.pdf')
        self.assertIn('Transformer lecture', text); self.assertTrue(warning)
        blank = PdfWriter(); blank.add_blank_page(width=100, height=100)
        out = io.BytesIO(); blank.write(out)
        with patch('lecture_provider.OCRReader.pdf_page', return_value=''), self.assertRaisesRegex(provider.ProviderError, '읽지 못'):
            provider.document_text(out.getvalue(), '.pdf')

    @patch('lecture_provider.OCRReader.image', return_value='이미지 강의 내용')
    def test_images_and_office_ocr(self, recognize):
        for ext in ('.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tiff'):
            self.assertIn('이미지 강의', server.file_content(upload('image' + ext, b'image'))['text'])
        for ext, body, image in (('.docx', 'word/document.xml', 'word/media/image1.png'),
                                 ('.pptx', 'ppt/slides/slide1.xml', 'ppt/media/image1.png'),
                                 ('.hwpx', 'Contents/section0.xml', 'BinData/image1.png')):
            text, _ = provider.document_text(zip_document({body: '<doc><t>본문</t></doc>', image: b'image'}), ext)
            self.assertIn('본문', text)
            self.assertIn('이미지 강의', text)

    @patch('lecture_provider.OCRReader.pdf_page', return_value='스캔 강의 본문')
    def test_scanned_pdf_ocr(self, recognize):
        from pypdf import PdfWriter
        writer = PdfWriter(); writer.add_blank_page(width=100, height=100)
        out = io.BytesIO(); writer.write(out)
        self.assertIn('스캔 강의 본문', provider.document_text(out.getvalue(), '.pdf')[0])
        recognize.assert_called_once_with(out.getvalue(), 1)

    def test_office_ocr_limit(self):
        files = {'word/document.xml': '<doc><t>본문</t></doc>'}
        files.update({f'word/media/image{i}.png': b'image' for i in range(100)})
        with self.assertRaisesRegex(provider.ProviderError, '너무 많'):
            provider.document_text(zip_document(files), '.docx')


class AnalysisTests(unittest.TestCase):
    @patch('server.generate', return_value=CLASSIFICATION.copy())
    def test_classify(self, generate):
        result = server.analyze({**upload(), 'known_courses': ['생성형 AI']}, 'classify')
        self.assertEqual(result['course'], '생성형 AI')
        self.assertIn('attention', generate.call_args.args[1]['text'])
        self.assertEqual(generate.call_args.args[1]['existing_courses'], ['생성형 AI'])

    @patch('server.generate', return_value={**CLASSIFICATION, 'confidence': .2})
    def test_uncertain_classification(self, _):
        self.assertEqual(server.analyze(upload(), 'classify')['course'], '미분류')

    @patch('server.generate', return_value={'overview': 'wrong schema'})
    def test_invalid_ai_result(self, _):
        with self.assertRaises(server.ClientError):
            server.analyze(upload(), 'classify')

    @patch('server.generate', return_value=SUMMARY.copy())
    def test_summary_extraction_warning(self, _):
        data = zip_document({'word/document.xml': '<doc><t>Lecture text</t></doc>'})
        result = server.analyze(upload('lecture.docx', data), 'summarize')
        self.assertIn('시각 정보', result['limitations'])

    @patch('server.generate', side_effect=provider.ProviderError('사용 한도 초과'))
    def test_provider_error(self, _):
        with self.assertRaisesRegex(server.ClientError, '사용 한도 초과'):
            server.analyze(upload(), 'classify')


class SubscriptionTests(unittest.TestCase):
    @patch.dict(os.environ, {'DROPMYINFO_CONTAINER': '1'})
    @patch('lecture_provider.codex_path', return_value='codex')
    @patch('lecture_provider.subprocess.run')
    def test_container_login_uses_persistent_file_store(self, run, _):
        run.return_value = subprocess.CompletedProcess([], 0, '', 'Logged in using ChatGPT')
        status = provider.connection_status()
        self.assertTrue(status['configured'])
        self.assertIn('cli_auth_credentials_store="file"', run.call_args.args[0])
        self.assertIn('--device-auth', status['login_command'])

    @patch('lecture_provider.codex_path', return_value='codex.exe')
    @patch('lecture_provider.subprocess.run')
    def test_chatgpt_auth_only(self, run, _):
        run.return_value = subprocess.CompletedProcess([], 0, '', 'Logged in using ChatGPT')
        self.assertTrue(provider.connection_status()['configured'])
        run.return_value = subprocess.CompletedProcess([], 0, '', 'Logged in using an API key')
        self.assertFalse(provider.connection_status()['configured'])

    @patch('lecture_provider.codex_path', return_value='codex.exe')
    @patch('lecture_provider.subprocess.run')
    def test_worker_has_no_api_credentials_or_shell(self, run, _):
        def complete(command, **kwargs):
            self.assertIn('forced_login_method="chatgpt"', command)
            self.assertIn('read-only', command)
            self.assertIn('--ignore-user-config', command)
            self.assertIn('--ephemeral', command)
            self.assertIn('shell_tool', command)
            self.assertNotIn('OPENAI_API_KEY', kwargs['env'])
            self.assertNotIn('CODEX_API_KEY', kwargs['env'])
            self.assertIn('자료', kwargs['input'])
            Path(command[command.index('--output-last-message') + 1]).write_text(json.dumps(SUMMARY), encoding='utf-8')
            return subprocess.CompletedProcess(command, 0, '', '')
        run.side_effect = complete
        with patch.dict(os.environ, {'OPENAI_API_KEY': 'test-secret', 'CODEX_API_KEY': 'test-secret'}):
            self.assertEqual(provider.generate('요약', {'text': '자료'}, server.SUMMARY), SUMMARY)

    @patch('lecture_provider.codex_path', return_value='codex.exe')
    @patch('lecture_provider.subprocess.run', side_effect=subprocess.TimeoutExpired('codex', 180))
    def test_timeout(self, *_):
        with self.assertRaisesRegex(provider.ProviderError, '시간이 초과'):
            provider.generate('요약', {'text': '자료'}, server.SUMMARY)


class HTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.environment = patch.dict(os.environ)
        cls.environment.start()
        os.environ.pop('SSLKEYLOGFILE', None)
        cls.http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        cls.thread = threading.Thread(target=cls.http.serve_forever, daemon=True); cls.thread.start()
        cls.base = f'http://127.0.0.1:{cls.http.server_address[1]}'

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown(); cls.http.server_close(); cls.thread.join()
        cls.environment.stop()

    def test_web_page_and_private_paths(self):
        with urlopen(self.base) as response:
            self.assertTrue('파일 업로드'.encode() in response.read())
        for path in ('/.env', '/server.py', '/.git/config'):
            with self.assertRaises(HTTPError) as ctx:
                urlopen(self.base + path)
            self.assertEqual(ctx.exception.code, 404)
            ctx.exception.close()

    @patch('server.generate', return_value=CLASSIFICATION.copy())
    def test_post_and_origin(self, _):
        request = Request(self.base + '/api/classify', data=json.dumps(upload()).encode(), headers={'Content-Type': 'application/json'})
        with urlopen(request) as response:
            self.assertEqual(json.load(response)['course'], '생성형 AI')
        request.add_header('Origin', 'https://example.com')
        with self.assertRaises(HTTPError) as ctx:
            urlopen(request)
        self.assertEqual(ctx.exception.code, 403)
        ctx.exception.close()

    def test_bad_request(self):
        request = Request(self.base + '/api/classify', data=b'[]', headers={'Content-Type': 'application/json'})
        with self.assertRaises(HTTPError) as ctx:
            urlopen(request)
        self.assertEqual(ctx.exception.code, 400)
        ctx.exception.close()

    @patch('server.connection_status', side_effect=AssertionError('Readiness must not launch Codex'))
    def test_container_readiness(self, _):
        with urlopen(self.base + '/api/ready') as response:
            self.assertEqual(json.load(response), {'ready': True})

    @patch('server.generate', side_effect=AssertionError('Cancelled request must not reach AI'))
    def test_cancel_endpoint_before_analysis(self, _):
        token = 'cancel-before-start-test-123456789'
        headers = {'Content-Type': 'application/json'}
        with urlopen(Request(self.base + '/api/cancel', data=json.dumps({'request_id': token}).encode(), headers=headers)) as response:
            self.assertTrue(json.load(response)['cancelled'])
        with self.assertRaises(HTTPError) as ctx:
            urlopen(Request(self.base + '/api/classify', data=json.dumps({**upload(), 'request_id': token}).encode(), headers=headers))
        self.assertEqual(ctx.exception.code, 409)
        ctx.exception.close()

    @patch.dict(os.environ, {'DROPMYINFO_PUBLIC_PORT': '8001'})
    def test_container_forwarded_port_and_origin(self):
        request = Request(self.base + '/api/ready', headers={'Host': '127.0.0.1:8001', 'Origin': 'http://127.0.0.1:8001'})
        with urlopen(request) as response:
            self.assertTrue(json.load(response)['ready'])
        for headers in ({'Host': 'evil.example:8001'}, {'Host': '127.0.0.1:8001', 'Origin': 'http://evil.example:8001'}):
            with self.assertRaises(HTTPError) as ctx:
                urlopen(Request(self.base + '/api/ready', headers=headers))
            self.assertEqual(ctx.exception.code, 403)
            ctx.exception.close()


if __name__ == '__main__':
    unittest.main()
