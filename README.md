# DropMyInfo — 강의자료 분류와 요약

여러 강의자료를 업로드하면 ChatGPT가 본문을 읽고 **과목 → 주제 → 자료** 순서로 지도에 정리합니다. 지도나 오른쪽 목록에서 자료를 클릭하면 핵심 요약, 핵심 용어, 복습 질문을 생성합니다. 분류 근거와 확신이 낮은 결과도 표시합니다.

화면 위의 **새 지도 만들기**에서 이름을 입력하면 빈 자료 지도가 만들어집니다. **내 자료 지도** 목록에서 지도를 전환할 수 있습니다. 파일·메모·처리 현황·AI 분류는 선택한 지도별로 구분되며, 새로고침 후에도 지도 목록과 마지막 선택이 유지됩니다. 기존 자료는 기본 **내 자료** 지도에 그대로 표시됩니다.

## 실행

1. Codex CLI에 구독 중인 ChatGPT 계정으로 로그인합니다. 로그인이 필요하면 `codex login`을 실행하고 ChatGPT 로그인을 선택하세요.
2. Windows에서는 `start-dropmyinfo.cmd`를 실행합니다. 최초 실행 시 PDF 추출용 `pypdf`를 프로젝트의 `.venv`에 설치합니다.
3. 브라우저에서 **http://127.0.0.1:8000** 을 엽니다. 서버 창은 사용 중 열어 두세요.
4. **강의자료 업로드**에서 여러 파일을 선택하거나 화면에 끌어다 놓습니다. 처리 완료 후 **지도에서 요약 보기**를 누르거나 자료 지도에서 문서를 클릭합니다.

수동 실행:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe server.py
```

다른 포트는 `server.py --port 8001`로 지정할 수 있습니다. HTML 파일을 직접 더블클릭하면 지도는 열리지만 AI 연결에는 위 로컬 서버가 필요합니다.

## ChatGPT 구독 연결

별도 API 키 없이 공식 `codex exec`의 기존 ChatGPT 로그인을 재사용합니다. ChatGPT 계정의 Codex 사용 한도가 적용됩니다. API 키 인증으로 자동 전환하지 않습니다. 이 앱은 개인용이며 서버는 `127.0.0.1`에만 열립니다.

앱은 로그인 토큰을 읽거나 복사하지 않습니다. 로그인은 Codex가 관리합니다. 문서 본문은 분석할 때 ChatGPT로 전달됩니다. 분석 작업은 임시 읽기 전용 디렉터리에서 실행하며 명령 실행·브라우저·앱·플러그인·멀티 에이전트 도구를 끕니다. 임시 결과 파일은 작업 후 삭제합니다.

공식 문서: [ChatGPT 인증](https://learn.chatgpt.com/docs/auth), [비대화형 실행 및 구조화된 출력](https://learn.chatgpt.com/docs/non-interactive-mode).

## 지원 범위와 보관

- PDF, PPTX, DOCX, HWPX, TXT, MD. 파일당 20 MB, 추출 본문 16만 자까지 지원합니다.
- 문서의 텍스트를 분석합니다. 그림·차트의 시각 정보, 이미지 속 글자는 포함되지 않습니다. 스캔 PDF는 OCR 후 올리고, HWP/PPT는 지원 형식으로 변환하세요. 비어 있거나 암호화된 문서는 오류를 안내합니다.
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
