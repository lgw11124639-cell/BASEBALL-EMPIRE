# 실제 중계 재생 검증

`tests/replay-delivery-complete.browser.cjs`는 `simulateLeagueDay()`로 생성한 국내 경기의 저장 기록을 실제 중계 화면에서 재생한다. 검증용 메모리 복사본의 투구 손과 폼만 바꾸며 운영 서버나 사용자 세이브에 접근하지 않는다.

검증 조합은 우투/좌투 × 오버핸드/쓰리쿼터/사이드암/언더핸드 8개다. 각 조합은 다음을 확인한다.

- 실제 중계 진행 버튼으로 1배속 투구를 시작하고 준비·다리 들기·릴리스·팔로스루·최종 자세까지 캡처한다. 렌더러의 pose 함수를 임의 호출하지 않는다.
- 좌우와 투구폼이 재생 내내 일치하는지, WebGL 오류가 없는지 확인한다.
- 이후 3배속 UI와 가상 시계로 같은 경기 중계를 최종 기록 카드까지 진행한다. 하이라이트 필터는 사용하지 않는다.
- 경기 종료 표시와 저장된 최종 점수가 일치하는지 확인한다.
- 동작 캡처는 큰 PC 화면에서, 종료 검사는 낮은 PC 해상도에서 수행한다.

실행:

```bash
NODE_PATH=/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules node tests/replay-delivery-complete.browser.cjs
```

`REPLAY_AUDIT_FROM`과 `REPLAY_AUDIT_LIMIT`으로 조합을 나눠 실행할 수 있다. `REPLAY_AUDIT_DIR`로 출력 폴더를 지정하며, 기본은 OS 임시 폴더의 `baseball-replay-audit`다. 조합별 JSON, 실제 중계 화면, 투구 동작 캡처, 경기 종료 캡처를 저장한다.

`tests/broadcast-desktop.browser.cjs`는 큰 PC 화면과 모바일에서 카메라 비율, 점수판 열기/닫기, 하단 버튼 가림과 가로 넘침을 추가 검증한다.

2.3.67 검증 결과: 8개 조합 모두 경기 종료와 저장된 최종 점수 일치, 총 1,624구 및 실제 자세 렌더링 8,727회 확인. 모든 조합에서 정상 속도 투구의 phase 0~4 캡처를 확보했고 JS/WebGL 오류는 없었다. PC 1920×1080 영상은 약 1205×870으로, 기존 약 969×700보다 가로·세로 약 24% 커졌다. 1366px PC와 390px 모바일에서도 가로 넘침 및 조작부 가림 검사를 통과했다.
