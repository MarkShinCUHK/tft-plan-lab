# TFT 플랜 연습실

상점 운영, 기물 배치, 장비 선택을 연습하고 AI 상대와 전력을 비교하는 브라우저 도구입니다. 세트 19.1 기물의 공개 메타데이터를 사용합니다. 실제 경기 규칙과의 차이는 [시뮬레이터 안내](simulator/README.md)에 정리했습니다.

## 실행과 테스트

[단일 HTML](simulator/orbital-arena.html)을 내려받아 Edge 또는 Chrome에서 열면 바로 실행됩니다. 소스를 실행하거나 수정한 뒤 HTML을 다시 만들려면 Node.js 22 이상에서 다음 명령을 사용합니다.

```powershell
node simulator/serve.mjs
node simulator/pack.mjs
node --test "simulator/*.test.js"
```

서버를 실행하면 `http://127.0.0.1:4173`에서 열립니다. 서버 실행 명령은 터미널을 계속 사용하므로, 빌드와 테스트는 별도 터미널에서 실행할 수 있습니다.

## 프로젝트 문서

- [프로젝트 목표](PROJECT_VISION.md)
- [시뮬레이터 사용법과 패치 업데이트](simulator/README.md)
