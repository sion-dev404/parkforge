# ParkForge – Crazy Coaster Park (Roblox Studio)

`CrazyCoasterPark.rbxlx` 을 Roblox Studio 에서 열면 됩니다. (파일 > 다른 이름으로 저장 하면 `.rbxl` 로 저장할 수 있습니다.)

- **Tower**: 약 353m(1,060스터드) 까지 올라가는 나선 리프트 → 거의 수직 낙하 → 시속 약 235km 주행
- **Rocket**: 출발 직후 시속 약 245km 로 발사되는 코스터, 길이 약 570m
- 1m = 3스터드. 승강장에서 열차 좌석에 앉으면(좌석에 닿으면 자동 착석) 8초 뒤 출발합니다.
- 운행 중에는 점프가 막히고, 도착하면 자동으로 내려 줍니다. 앉아 있는 동안 속도·높이가 화면 위에 표시됩니다.

## 구성
| 위치 | 내용 |
|---|---|
| Workspace/Park/Track_* | 레일·척추·침목 부품 |
| Workspace/Park/Supports_* | 강철 지지탑 |
| Workspace/Park/Station_* | 승강장·계단·지붕·간판 |
| ServerScriptService/CoasterData | 트랙 데이터(자동 생성) |
| ServerScriptService/CoasterRunner | 열차 생성과 운행 |
| StarterPlayerScripts/Speedometer | 속도계 |

## 다시 만들기
웹 게임의 코스터 해석 코드(`src/coaster.js`)를 그대로 써서 만듭니다.

```
node roblox/gen.mjs
```

코스터 노드를 바꾸려면 `roblox/gen.mjs` 의 `A`, `B` 배열을 수정하세요. 스크립트 원본은 `roblox/src/*.lua` 입니다.
