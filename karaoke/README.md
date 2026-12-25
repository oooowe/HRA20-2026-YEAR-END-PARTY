# 세이렌의 멜로디 (HRA 송년회 노래방)

HRA 20기 송년회 무대(칵테일 사랑, A Million Dreams)용 노래방식 가사 영상 도구입니다.
원본 작업은 HRA-HAPPY-YEAR 저장소의 `송년회 리얼/karaoke` 브랜치 `karaoke-lyrics-video`에 있습니다.

## 사이트
- 주소: https://kangworkplace.github.io/HRA-KARAOKE/
- 첫 화면에서 노래를 고르면 노래방 화면이 열립니다. 화면을 누르거나 스페이스바로 시작.
- 가사 타이밍은 원곡 싱크 가사(lrclib) 기준입니다. 안 맞으면 첫 화면 아래 "직접 찍기"로 출연자가 다시 찍을 수 있어요.

## 운영자용
- 받은 결과(JSON)를 `karaoke/timings/<곡id>.json`에 저장합니다. (`cocktail`, `million`)
- 미리보기: `node karaoke/serve.js` → http://localhost:5180/karaoke/index.html?song=cocktail
- 녹화: `…index.html?song=cocktail&record=1` (녹화 중엔 그 탭을 계속 띄워 두기)
