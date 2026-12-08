"""Extract local lecture text and use the user's ChatGPT-authenticated Codex CLI."""
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile


class ProviderError(Exception):
    pass


def codex_path():
    found = shutil.which('codex.exe') or shutil.which('codex')
    if found:
        return found
    installed = Path(os.environ.get('LOCALAPPDATA', '')) / 'Programs/OpenAI/Codex/bin/codex.exe'
    return str(installed) if installed.is_file() else None


def cli_env():
    # Explicitly prevent an API-key fallback. Authentication stays in the CLI's own store.
    return {key: value for key, value in os.environ.items()
            if key not in {'OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_THREAD_ID'}}


def process_options():
    return {'encoding': 'utf-8', 'errors': 'replace', 'capture_output': True,
            'env': cli_env(), 'creationflags': subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0}


def connection_status():
    exe = codex_path()
    if not exe:
        return {'configured': False, 'message': 'Codex를 설치하고 ChatGPT 계정으로 로그인해 주세요.'}
    try:
        result = subprocess.run([exe, 'login', 'status'], timeout=15, **process_options())
    except (OSError, subprocess.TimeoutExpired):
        return {'configured': False, 'message': 'ChatGPT 로그인 상태를 확인하지 못했습니다.'}
    ready = result.returncode == 0 and 'logged in using chatgpt' in (result.stdout + result.stderr).lower()
    return {'configured': ready, 'message': 'ChatGPT 구독 연결됨 · Codex 사용량 적용' if ready
            else 'Codex에서 ChatGPT 계정으로 로그인해 주세요. API 키 로그인은 사용하지 않습니다.'}


def document_text(data, suffix):
    limitations = []
    if suffix == '.pdf':
        try:
            from pypdf import PdfReader
        except ImportError as error:
            raise ProviderError('PDF 지원을 설치해 주세요: python -m pip install -r requirements.txt') from error
        try:
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted and not reader.decrypt(''):
                raise ProviderError('암호화된 PDF입니다. 암호를 해제한 파일을 올려 주세요.')
            pages = []
            length = 0
            empty = 0
            for i, page in enumerate(reader.pages, 1):
                text = page.extract_text() or ''
                length += len(text)
                if length > 160000:
                    raise ProviderError('본문이 16만 자를 초과합니다. 파일을 나누어 올려 주세요.')
                if not text.strip():
                    empty += 1
                pages.append(f'[페이지 {i}]\n{text}')
            if not length or empty == len(pages):
                raise ProviderError('텍스트가 없는 스캔 PDF입니다. OCR로 텍스트를 인식한 뒤 올려 주세요.')
            if empty:
                limitations.append(f'{empty}개 페이지에서 텍스트를 추출하지 못했습니다.')
            text = '\n\n'.join(pages)
        except ProviderError:
            raise
        except Exception as error:
            raise ProviderError('PDF를 읽을 수 없습니다. 손상 또는 암호화 여부를 확인해 주세요.') from error
        limitations.append('텍스트 기준 분석입니다. 그림과 도표의 시각 정보는 포함하지 않습니다.')
    elif suffix in {'.docx', '.pptx', '.hwpx'}:
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                pattern = {'.docx': r'word/document\.xml', '.pptx': r'ppt/slides/slide\d+\.xml',
                           '.hwpx': r'Contents/section\d+\.xml'}[suffix]
                parts = [item for item in archive.infolist() if re.fullmatch(pattern, item.filename)]
                if not parts or sum(item.file_size for item in parts) > 20 * 1024 * 1024:
                    raise ProviderError('문서 본문이 없거나 압축 해제 크기가 너무 큽니다.')
                sort_key = lambda item: int(re.search(r'(\d+)\.xml$', item.filename).group(1)) if re.search(r'(\d+)\.xml$', item.filename) else 0
                texts = []
                for index, part in enumerate(sorted(parts, key=sort_key), 1):
                    xml = archive.read(part)
                    if b'<!DOCTYPE' in xml.upper() or b'<!ENTITY' in xml.upper():
                        raise ProviderError('지원하지 않는 문서 구조입니다. PDF로 변환해 주세요.')
                    tree = ET.fromstring(xml)
                    paragraphs = [''.join(node.itertext()) for node in tree.iter()
                                  if node.tag.rsplit('}', 1)[-1] == 't']
                    if suffix == '.pptx':
                        texts.append(f'[슬라이드 {index}]')
                    texts.append('\n'.join(paragraphs))
                text = '\n\n'.join(texts)
                limitations.append('텍스트 기준 분석입니다. 그림과 도표의 시각 정보는 포함하지 않습니다.')
        except ProviderError:
            raise
        except (zipfile.BadZipFile, ET.ParseError, RuntimeError, NotImplementedError, KeyError) as error:
            raise ProviderError('문서를 읽을 수 없습니다. PDF로 변환해 주세요.') from error
    else:
        try:
            text = data.decode('utf-16' if data.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig')
        except UnicodeError as error:
            raise ProviderError('텍스트 인코딩을 읽을 수 없습니다. UTF-8로 저장해 주세요.') from error
    if not text.strip() or '\x00' in text:
        raise ProviderError('읽을 수 있는 텍스트 본문이 없습니다.')
    if len(text) > 160000:
        raise ProviderError('본문이 16만 자를 초과합니다. 파일을 나누어 올려 주세요.')
    return text, ' '.join(limitations)


def generate(instructions, document, schema):
    exe = codex_path()
    if not exe:
        raise ProviderError('Codex를 설치하고 ChatGPT 계정으로 로그인해 주세요.')
    # This is a text inference worker, with tools disabled, in an empty read-only directory.
    # No account tokens are read, copied, or sent to the browser by this application.
    with tempfile.TemporaryDirectory(prefix='dropmyinfo-ai-') as directory:
        schema_path = Path(directory) / 'schema.json'
        result_path = Path(directory) / 'result.json'
        schema_path.write_text(json.dumps(schema), encoding='utf-8')
        command = [exe, 'exec', '--ignore-user-config', '--ephemeral', '--skip-git-repo-check',
                   '--sandbox', 'read-only', '--cd', directory, '--output-schema', str(schema_path),
                   '--output-last-message', str(result_path), '--color', 'never',
                   '-c', 'forced_login_method="chatgpt"', '-c', 'web_search="disabled"',
                   '-c', 'project_doc_max_bytes=0']
        for feature in ('shell_tool', 'apps', 'plugins', 'multi_agent', 'browser_use',
                        'browser_use_external', 'computer_use', 'image_generation', 'view_image',
                        'skill_search', 'hooks', 'goals', 'sleep_tool'):
            command.extend(['--disable', feature])
        command.append('-')
        prompt = instructions + '\n도구를 사용하지 말고 아래 JSON의 자료만 분석하여 결과 JSON만 출력한다.\n' + json.dumps(document, ensure_ascii=False)
        try:
            result = subprocess.run(command, input=prompt, timeout=180, **process_options())
        except subprocess.TimeoutExpired as error:
            raise ProviderError('ChatGPT 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.') from error
        except OSError as error:
            raise ProviderError('Codex를 실행하지 못했습니다. 설치 상태를 확인해 주세요.') from error
        if result.returncode or not result_path.is_file():
            diagnostic = (result.stdout + result.stderr).lower()
            if any(word in diagnostic for word in ('usage limit', 'rate limit', 'quota', 'credits')):
                raise ProviderError('ChatGPT/Codex 사용 한도에 도달했습니다. 한도가 회복된 뒤 다시 시도해 주세요.')
            if any(word in diagnostic for word in ('unauthorized', 'login', 'authentication', '401')):
                raise ProviderError('ChatGPT 로그인이 필요합니다. 터미널에서 codex login을 실행해 주세요.')
            raise ProviderError('ChatGPT 분석에 실패했습니다. Codex 연결을 확인하고 다시 시도해 주세요.')
        try:
            return json.loads(result_path.read_text(encoding='utf-8'))
        except (ValueError, OSError) as error:
            raise ProviderError('ChatGPT 응답을 읽지 못했습니다. 다시 시도해 주세요.') from error
