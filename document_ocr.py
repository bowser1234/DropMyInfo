"""Bounded Korean/English OCR in a temporary local workspace."""
import io
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import warnings
from process_control import run_process, check_cancelled


class ProviderError(Exception):
    pass


IMAGE_SUFFIXES = {'.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff'}
OCR_NOTICE = '이미지의 글자는 한국어·영어 OCR로 읽었습니다. 작은 글자·필기·수식은 오인식될 수 있으며 그림 자체의 시각 정보는 해석하지 않습니다.'


class OCRReader:
    def __init__(self):
        self.count = 0
        self.deadline = time.monotonic() + 300

    def run(self, command):
        remaining = self.deadline - time.monotonic()
        if remaining <= 0:
            raise ProviderError('이미지 글자 인식 시간이 초과되었습니다. 자료를 나누어 올려 주세요.')
        try:
            result = run_process(command, capture_output=True, encoding='utf-8', errors='replace',
                                    timeout=remaining, env={**os.environ, 'OMP_THREAD_LIMIT': '1'},
                                    creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        except subprocess.TimeoutExpired as error:
            raise ProviderError('이미지 글자 인식 시간이 초과되었습니다. 자료를 나누어 올려 주세요.') from error
        except OSError as error:
            raise ProviderError('OCR 실행에 실패했습니다. Docker 이미지를 다시 빌드해 주세요.') from error
        if result.returncode:
            raise ProviderError('이미지를 읽지 못했습니다. PNG/JPG 또는 PDF로 변환해 주세요.')
        return result.stdout.strip()

    def image(self, data):
        check_cancelled()
        from PIL import Image, ImageOps, UnidentifiedImageError
        if self.count >= 99:
            raise ProviderError('OCR은 자료 하나당 이미지 또는 스캔 페이지 99개까지 지원합니다. 파일을 나누어 주세요.')
        if not shutil.which('tesseract'):
            raise ProviderError('OCR이 설치되지 않았습니다. Docker로 실행하거나 Tesseract 한국어·영어 언어팩을 설치해 주세요.')
        self.count += 1
        try:
            with warnings.catch_warnings():
                warnings.simplefilter('error', Image.DecompressionBombWarning)
                with Image.open(io.BytesIO(data)) as original:
                    if original.width * original.height > 25_000_000:
                        raise ProviderError('이미지가 2,500만 화소를 초과합니다. 크기를 줄여 주세요.')
                    if getattr(original, 'n_frames', 1) > 1:
                        raise ProviderError('여러 장의 TIFF는 PDF 또는 개별 이미지로 나누어 올려 주세요.')
                    picture = ImageOps.exif_transpose(original).convert('RGBA')
                    background = Image.new('RGBA', picture.size, 'white')
                    picture = Image.alpha_composite(background, picture).convert('RGB')
                    picture.thumbnail((3000, 3000))
                    with tempfile.TemporaryDirectory(prefix='dropmyinfo-ocr-') as directory:
                        path = Path(directory) / 'image.png'
                        picture.save(path)
                        return self.run(['tesseract', str(path), 'stdout', '-l', 'kor+eng', '--psm', '11'])
        except ProviderError:
            raise
        except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning) as error:
            raise ProviderError('손상되었거나 너무 큰 이미지입니다. PNG/JPG로 변환하거나 크기를 줄여 주세요.') from error

    def pdf_page(self, data, number):
        if not shutil.which('pdftoppm'):
            raise ProviderError('스캔 PDF 인식 도구가 없습니다. Docker 이미지를 다시 빌드해 주세요.')
        with tempfile.TemporaryDirectory(prefix='dropmyinfo-page-') as directory:
            source = Path(directory) / 'source.pdf'
            source.write_bytes(data)
            output = Path(directory) / 'page'
            self.run(['pdftoppm', '-f', str(number), '-l', str(number), '-singlefile',
                      '-scale-to', '2400', '-png', str(source), str(output)])
            return self.image(output.with_suffix('.png').read_bytes())
