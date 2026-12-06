# TFT 플랜 연습실

빈 보드에서 기물을 사고 배치해 AI 상대와 전력을 비교하는 오프라인 연습 도구입니다. 현재 기물 목록은 세트 19.1, Data Dragon 16.23.1을 사용합니다. [Riot Data Dragon](https://developer.riotgames.com/docs/tft#data-dragon)

## 시작

- 기존 `orbital-arena.html`을 Edge 또는 Chrome에서 엽니다. 이미 열려 있다면 새로고침합니다.
- 소스 실행은 `node simulator/serve.mjs`를 실행한 뒤 `http://127.0.0.1:4173`에 접속합니다. 단일 파일은 `node simulator/pack.mjs`로 만듭니다.
- 자동 검증은 `npm --prefix simulator test`로 실행합니다.

## 플랜 연습

새 연습은 2레벨, 5골드, 빈 보드와 첫 상점으로 시작합니다. 이는 바로 구매를 시작할 수 있도록 만든 연습용 초기 상태입니다. 클릭으로 상점에서 구매한 뒤 대기석 기물을 골라 보드에 놓습니다. 데스크톱에서는 상점에서 빈칸으로 바로 끌어 구매할 수도 있습니다. 판매·교대·장비 변경·경험치 구매·리롤·잠금이 가능하고, 같은 성급 기물 3개는 합성됩니다. 다음 연습 라운드는 수입과 자동 XP를 반영하고, 잠금 상태에 따라 상점을 유지하거나 무료로 갱신합니다.

키보드에서 `1–5`는 구매, `R`은 리롤, `X`는 XP 구매, `L`은 잠금, `Delete`는 선택 기물 판매, `Space`는 다음 연습 라운드입니다. 같은 시드에서 같은 행동을 하면 상점 결과가 같습니다. 상태와 직접 입력한 프로필은 지원되는 브라우저의 로컬 저장소에 저장합니다.

기물 도감에서는 94종을 이름 또는 ID로 검색할 수 있습니다. **직접 배치(연습)**는 기물을 대기석에 추가합니다. 도감에서 공식 해금 조건 32종을 확인하고 **해금 연습**을 누르면 다음 상점 갱신 때 맨 오른쪽 칸에 기물이 등장합니다. 여러 기물을 수동 해금하면 연습에서는 한 갱신에 하나씩 처리합니다. 해금 조건 자동 판정과 미구매·보유량에 따른 등장 가중치는 현재 연습 모델에서 생략합니다. [Riot 19.1 패치](https://teamfighttactics.leagueoflegends.com/ko-kr/news/game-updates/teamfight-tactics-patch-19-1/)

**AI 상대**는 연습 라운드에 따라 레벨과 기물 등급을 올리고, 확인된 특성 28개의 소속과 활성 기준으로 조합을 고릅니다. **다른 상대**를 누르면 현재 라운드에서 새 조합을 뽑습니다. 상대의 별·장비·해금 진행은 연습 모델에서 결정됩니다. 초기 기물과 상점이 같은 시드라면 상대 조합도 재현할 수 있습니다. 상대는 독립적인 보드이며, 상점 공유 풀과 골드는 플레이어의 연습 상태를 따릅니다. [Riot 세트 19 개요](https://teamfighttactics.leagueoflegends.com/ko-kr/news/media/tft-set-19-prismatic-tour-overview/)

**일반전 라운드 및 연습 규칙**에서 공식 일반전 진행 표식과 증강 선택 시점(2-1, 3-2, 4-2)을 볼 수 있습니다. 연습 라운드는 현재 상점과 조합을 바꿔 보는 단위입니다. 시작 조우, 전리품, 무작위 증강 제시와 전투를 포함한 일반전 전체 진행은 참조 범위입니다. [공식 라운드 데이터](https://ddragon.leagueoflegends.com/cdn/16.23.1/data/ko_KR/tft-stage-round-data.json) [Riot 증강 설명](https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/runeterra-reforged-mechanics-overview/)

## 패치 데이터 갱신

기물 이름·등급·구매가, 해금 메타데이터, 라운드 표식과 증강·특성 이름은 `tft-economy-catalog.js` 한곳에서 불러옵니다. 프로젝트 루트에서 아래 예시의 두 버전 값을 새 패치에 맞춰 갱신합니다. `--check`를 끝에 추가하면 CDN 결과와 기존 파일을 바이트 단위로 대조합니다.

```powershell
node simulator/update-tft-patch.mjs --source-version 16.23.1 --game-patch 19.1
node simulator/pack.mjs
```

공개 카탈로그에 없는 1성 전투 수치는 `tft-patch-profiles.js`의 `PATCH_CHAMPION_PROFILES`에 기물 ID별로 모아 수정할 수 있습니다. 예를 들어 `DA_Vayne19: { hp: 800, range: 4 }` 형태로 추가하면 됩니다. 이 값은 입력 형식 예시입니다. 편집 후 단일 HTML을 다시 만듭니다. 브라우저에서 개별 입력한 수치가 패치 파일보다 우선합니다. 특성 소속과 활성 기준(`tft-set19-traits.js`), 해금 설명 요약(`tft-set19-unlock-summaries.js`)은 공식 안내를 바탕으로 작성한 별도 자료이며 패치에서 해당 규칙이 바뀌면 함께 검토합니다.

## 능력치와 전력 비교

모든 기물의 체력·공격력·마나를 편집할 수 있습니다. 공식 기물 목록에는 이 전투 수치가 없으므로 초기값은 등급별 연습 예시입니다. 직접 저장한 값이 있으면 전력 비교에 그 값을 우선 사용합니다. 성급 상승은 체력·공격력·스킬 피해에 각각 명시적인 연습 배율을 적용합니다. 2성은 각각 1.6·1.45·1.5배, 3성은 2.5·2.1·2.25배입니다.

**AI 상대와 전력 비교**는 양쪽의 기물·장비·배치를 넘겨 첫 표적·지속 DPS·첫 시전 시간·예상 우세를 계산합니다. 최초 및 후속 표적은 육각 거리와 동거리 역할 우선순위로 추정합니다. 특성 효과, 개별 스킬 동작, 추격, 충돌, 군중 제어는 현재 비교 범위 밖입니다. [Riot 타기팅 설명](https://teamfighttactics.leagueoflegends.com/en-sg/news/game-updates/teamfight-tactics-patch-15-1-notes-2025/)

## 경제 실험

즉시 리롤, 다음 레벨 도달 후 리롤, 라운드 수입 후 리롤을 같은 시드로 비교합니다. 승률 대신 목표 기물 확보율과 골드 분포를 보여 줍니다. 상점 확률은 [Riot 17.1](https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-17-1/) 및 [Riot 16.1](https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-16-1/) 같은 과거 공개값과 연습용 가정을 사용하며, 경제 실험의 입력에서 수정할 수 있습니다.
