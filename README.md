# DropMyInfo — 강의자료 분류와 요약

여러 강의자료를 업로드하면 ChatGPT가 본문을 읽고 **과목 → 주제 → 자료** 순서로 지도에 정리합니다. 상단 **내용 요약** 탭에서 자료를 선택하면 핵심 요약, 핵심 용어, 복습 질문을 생성합니다. 분류 근거와 확신이 낮은 결과도 표시합니다.

화면 위의 **새 지도 만들기**에서 이름을 입력하면 빈 자료 지도가 만들어집니다. **내 자료 지도** 목록에서 지도를 전환할 수 있습니다. 파일·메모·처리 현황·AI 분류는 선택한 지도별로 구분되며, 새로고침 후에도 지도 목록과 마지막 선택이 유지됩니다. 기존 자료는 기본 **내 자료** 지도에 그대로 표시됩니다.

## Docker로 실행

Docker Desktop(WSL 2 백엔드)을 설치하고 실행하세요. WSL을 처음 설치했다면 Windows 재부팅이 필요할 수 있습니다. Docker Desktop 첫 실행 시 약관을 확인하고 엔진이 실행될 때까지 기다리세요.

1. `start-dropmyinfo.cmd`를 실행합니다. 이미지를 빌드하고 컨테이너를 켠 뒤 **http://127.0.0.1:8000** 을 엽니다. 실행 창은 닫아도 됩니다.
2. 최초 한 번 `login-chatgpt.cmd`를 실행하고 표시된 주소와 코드로 구독 중인 ChatGPT 계정을 인증합니다. 기기 코드 인증이 꺼져 있다면 ChatGPT 보안 설정에서 활성화하세요.
3. 웹 화면에서 **연결 확인**을 누르고 파일을 업로드합니다.

다시 열 때는 Docker Desktop을 켜고 `start-dropmyinfo.cmd`를 실행하세요. 종료는 `stop-dropmyinfo.cmd`입니다. 기존 Python 서버가 8000번 포트를 사용한다면 해당 서버를 먼저 종료하세요.

터미널에서도 실행할 수 있습니다:

```powershell
docker compose up -d --build --wait
docker compose run --rm web codex login --device-auth
docker compose logs --tail 100 web
docker compose down
```

`compose.yaml`은 로컬 PC의 8000번 포트만 공개합니다. 컨테이너 내부 웹서버와 Codex는 일반 사용자로 실행됩니다. 코드 수정 후에는 시작 스크립트를 다시 실행하여 이미지를 재빌드하세요. 다른 포트를 쓰려면 PowerShell에서 `$env:DROPMYINFO_PORT='8001'`을 지정한 뒤 실행합니다. 주소/포트가 달라지면 브라우저 보관함도 별개입니다.

ChatGPT 로그인은 `codex-login` Docker 볼륨에 보관되어 재시작과 일반 `docker compose down` 후에도 유지됩니다. `docker compose down -v`는 로그인 볼륨을 삭제합니다. 원본 파일과 분류·요약은 기존과 같이 **현재 브라우저**에 보관됩니다. Docker 볼륨은 자료 백업이 아닙니다.

Docker 없이 개발할 때는 `start-dropmyinfo-local.cmd`를 사용합니다. 이 경우 호스트의 Codex 로그인을 사용하며 서버 창을 열어 두어야 합니다. HTML만 직접 열면 AI 연결은 사용할 수 없습니다.

## ChatGPT 구독 연결

별도 API 키 없이 컨테이너 안의 공식 `codex exec`에 ChatGPT 계정으로 로그인해 사용합니다. 호스트의 기존 로그인과 별도로 최초 인증이 필요합니다. ChatGPT 계정의 Codex 사용 한도가 적용됩니다. API 키 인증으로 자동 전환하지 않습니다. 이 앱은 개인용이며 서버는 `127.0.0.1`에만 열립니다.

앱은 로그인 토큰을 읽거나 복사하지 않습니다. 로그인은 Codex가 관리합니다. 문서 본문은 분석할 때 ChatGPT로 전달됩니다. 분석 작업은 임시 읽기 전용 디렉터리에서 실행하며 명령 실행·브라우저·앱·플러그인·멀티 에이전트 도구를 끕니다. 임시 결과 파일은 작업 후 삭제합니다.

공식 문서: [ChatGPT 인증](https://learn.chatgpt.com/docs/auth), [비대화형 실행 및 구조화된 출력](https://learn.chatgpt.com/docs/non-interactive-mode).

## 지원 범위와 보관

- PDF, PPTX, DOCX, HWPX, TXT, MD, PNG, JPG, WEBP, BMP, TIFF. 한 번에 최대 10개, 파일당 20 MB, 추출 본문 16만 자까지 지원합니다.
- 스캔 PDF, 이미지 파일, DOCX/PPTX/HWPX에 삽입된 래스터 이미지의 한국어·영어 글자를 자동 인식합니다. OCR은 파일당 이미지/페이지 99개, 총 5분까지이며 초과하면 파일을 나누라는 오류를 표시합니다. 다중 페이지 TIFF는 PDF 또는 개별 이미지로 변환하세요. 그림 자체나 차트의 의미를 해석하지 않으며 필기·수식·작은 글자는 오인식될 수 있습니다. Office 이미지 OCR은 본문과 별도 목록으로 전달합니다. HWP/PPT는 지원 형식으로 변환하세요.
- OCR은 컨테이너 안의 Tesseract로 실행되고, 인식된 글자가 기존 ChatGPT 분류·요약에 전달됩니다. 별도 OCR API 키는 필요하지 않습니다. Docker 없이 실행하려면 Tesseract 한국어·영어 언어팩과 Poppler를 PATH에 설치해야 합니다. [Tesseract 공식 안내](https://tesseract-ocr.github.io/tessdoc/Command-Line-Usage.html). 기존에 저장된 요약은 그대로 유지되므로 OCR을 적용하려면 자료를 다시 업로드하세요.
- 원본·분류·요약은 현재 브라우저의 IndexedDB에 저장됩니다. 같은 자료를 다시 클릭하면 저장된 요약을 사용합니다. 브라우저 데이터를 삭제하면 보관함도 삭제됩니다.
- 주소(`localhost`와 `127.0.0.1` 포함)나 포트를 바꾸면 브라우저 보관함이 달라집니다. 기존 `file://` HTML 보관함은 새 서버 주소와 별개입니다.
- 분류 실패는 처리 목록에서 재시도할 수 있고 요약 실패는 자료 패널에서 재시도할 수 있습니다. 개별 실패가 다른 파일 처리를 중단하지 않습니다. 기존에 보관한 자료는 문서 패널의 **AI로 분류하기**로 분류합니다.

## 개발 및 검증

소스는 `.atlas-build/`에 있습니다. `node .atlas-build/build.cjs`로 두 HTML 파일을 함께 갱신합니다.

```powershell
node .atlas-build/build.cjs
node .atlas-build/verify.cjs
node .atlas-build/intake-verify.cjs
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

실제 구독 연결을 포함한 Edge 브라우저 검증은 서버를 켠 뒤 `node .atlas-build/lecture-browser-verify.cjs --live`로 실행합니다. 샘플 자료 2개의 분류와 요약을 요청하므로 구독 사용량을 소비합니다. 테스트용 별도 브라우저 프로필을 사용합니다.

지도 생성·전환·기존 보관함 이전 검증은 `node .atlas-build/maps-browser-verify.cjs`로 실행합니다. 별도 브라우저 프로필에서 AI 응답을 모의 처리하므로 구독 사용량을 소비하지 않습니다.

자료 상세, 처리 현황, 내용 요약에서 **위치 이동**으로 대상 지도·분류·하위 주제와 삽입 순서를 지정할 수 있습니다. **↑ 앞 / ↓ 뒤**는 같은 분류 안의 자료 순서를 바꿉니다. 수동 위치는 AI 재처리 후에도 유지됩니다. **삭제**는 확인 후 이 브라우저에 보관된 원본·요약·이전 버전을 제거하며 컴퓨터의 원래 파일은 건드리지 않습니다. 처리 중인 자료는 완료 후 관리할 수 있습니다.

**폴더 ZIP 다운로드**는 현재 지도의 분류 폴더와 원본 파일을 ZIP으로 저장합니다. 파일명을 입력할 수 있고, 비워 두면 `untitled.zip`으로 다운로드됩니다. 메모는 TXT로 포함하며 같은 이름의 파일은 번호를 붙여 보존합니다. 처리 중인 자료가 있으면 완료 후 다운로드하세요. 원본 합계 250 MB까지 지원하며 브라우저에서 ZIP을 생성합니다.

파일 업로드의 **이미지 글자 인식**에서 OCR 사용 여부를, **처리 범위**에서 지도만 반영할지 요약까지 만들지 선택합니다. 기본은 OCR 사용·지도만 반영입니다. OCR을 끈 이미지/스캔 PDF는 읽을 본문이 없으면 오류를 표시합니다. 처리 현황의 중지는 진행 중인 서버 작업을 종료하고 재개를 기다립니다. 재개 시 중단된 단계부터 다시 실행하며 완료한 분류는 재사용합니다. 취소는 원본·이미 완료된 분류를 보관하고 이후 처리를 종료합니다. 삭제는 별도 삭제 버튼을 사용합니다. 내용 요약 탭에서 시작한 요약에도 중지 버튼이 있습니다.
