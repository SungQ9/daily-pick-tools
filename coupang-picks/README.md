# coupang-picks — 쿠팡 파트너스 단축 URL 넣는 방법

이 폴더는 `https://sungq9.github.io/daily-pick-tools/coupang-picks/` 로 배포되는
**자취·일상 꿀템 가성비 비교기** 페이지입니다. 모든 추천 카드 버튼에는
`data-coupang-slot="키"` 속성이 붙어 있고, HTML의 기본 `href`는 쿠팡 검색 URL입니다. 2026-12-22에 30개 슬롯 모두 쿠팡 파트너스 단축 URL(`https://link.coupang.com/a/...`)을 발급받아 `COUPANG_PARTNER_LINKS`에 반영했으므로, 페이지 로드 시 각 버튼의 `href`가 파트너스 링크로 바뀝니다.

## 1. 파트너스 단축 URL 발급
1. 쿠팡 파트너스 로그인 → **링크 생성** → 상품 URL(또는 검색 URL)을 넣고 **추적 코드**를 선택해 짧은 링크(`https://link.coupang.com/a/xxxxx`)를 만듭니다.
2. 카테고리/상품을 바꿀 때는 새 단축 URL을 다시 발급받으세요.

## 2. 붙여넣을 위치 (가장 쉬운 방법)
`index.html` 맨 아래 `<script>` 안의 `COUPANG_PARTNER_LINKS` 객체에서 해당 키의 빈 문자열 `''` 자리에
단축 URL을 붙여넣고 저장하면 됩니다. 페이지가 열릴 때 모든 해당 버튼의 `href`가 자동으로 그 링크로 바뀝니다.

```js
var COUPANG_PARTNER_LINKS = {
  'winter-electric-blanket': 'https://link.coupang.com/a/예시링크',
  ...
};
```

또는 HTML에서 `<a ... data-coupang-slot="winter-electric-blanket" href="https://link.coupang.com/a/예시링크">`
처럼 `href`를 직접 바꿔도 됩니다(둘 다 있으면 JS의 값이 우선).

> 고지 문구(*"이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."*)는 상단·하단에 이미 들어 있으니 지우지 마세요.

## 3. 슬롯 목록 (30개)

| `data-coupang-slot` 키 | 추천 상품 | 기본 검색어 |
| --- | --- | --- |
| `winter-electric-blanket` | 전기요 · 담요형 (60W 이하) | `전기요 담요형` |
| `winter-humidifier` | 가열식 가습기 (300W) | `가열식 가습기` |
| `winter-heater` | 전기히터 · 세라믹/석영 (1,200W) | `전기히터 세라믹` |
| `winter-fan-heater` | 온풍기 · PTC (1,500W) | `PTC 온풍기` |
| `micro-20l` | 20L 전자레인지 · 700W | `20L 전자레인지 700W` |
| `micro-23l` | 23L 전자레인지 · 800W | `23L 전자레인지 800W` |
| `micro-26l` | 25~26L 전자레인지 · 1,000W | `25L 전자레인지 1000W` |
| `rice-3p-4p` | 미니 전기밥솥 3~4인용 · 400~600W | `미니 전기밥솥 3~4인용` |
| `rice-6p` | 6인용 소형 밥솥 · 800W | `6인용 소형 전기밥솥` |
| `rice-ih` | 미니 IH 압력밥솥 · 1,000W+ | `미니 IH 압력밥솥` |
| `af-35l` | 3.5L 에어프라이어 · 1,000W | `3.5L 에어프라이어` |
| `af-5l` | 4.5~5L 에어프라이어 · 1,300W | `5L 에어프라이어 1300W` |
| `af-6l` | 6L+ 대용량 에어프라이어 · 1,700W | `6L 대용량 에어프라이어` |
| `dog-food` | 강아지 사료 (소형견 1~2kg) | `강아지 사료 소형견` |
| `dog-pads` | 배변패드 | `강아지 배변패드` |
| `dog-heartworm` | 심장사상충 예방약 | `강아지 심장사상충 예방약` |
| `dog-dewormer` | 구충제 | `강아지 구충제` |
| `dog-ear-cleaner` | 귀 세정제 | `강아지 귀 세정제` |
| `dog-shampoo` | 저자극 샴푸 | `강아지 저자극 샴푸` |
| `dog-nail-clipper` | 발톱깎이 · 그라인더 | `강아지 발톱깎이` |
| `dog-toothbrush` | 칫솔 · 덴탈껌 | `강아지 칫솔 덴탈껌` |
| `reptile-calcium` | 칼슘 + D3 보충제 | `레오파드 게코 칼슘 D3` |
| `reptile-multivitamin` | 멀티비타민 | `파충류 멀티비타민` |
| `reptile-thermostat` | 온도조절기 (서모스탯) | `파충류 온도조절기 서모스탯` |
| `reptile-thermo-hygro` | 디지털 온습도계 | `파충류 디지털 온습도계` |
| `reptile-humid-hide` | 습식 은신처 | `레오파드 게코 습식 은신처` |
| `reptile-substrate` | 바닥재 (타일·매트) | `레오파드 게코 바닥재 타일` |
| `reptile-ceramic-heater` | 세라믹 히터 · 보온등 | `파충류 세라믹 히터` |
| `reptile-uvb` | UVB 램프 (선택) | `파충류 UVB 램프` |
| `reptile-feeder` | 밀웜 · 귀뚜라미 | `레오파드 게코 밀웜 귀뚜라미` |

## 4. 2026-12-22 발급된 파트너스 단축 URL (30개)

| 슬롯 키 | 매칭 상품 | 단축 URL |
| --- | --- | --- |
| `winter-electric-blanket` | 보들보들 털빠짐 제로 극세사 전기담요 1인용 USB 온열 숄 담요 스마트 발열 무릎담요 (29,950원) | https://link.coupang.com/a/jFUU1mCVVI |
| `winter-humidifier` | 르젠 모래시계 가열식 가습기, LZHD-1600, 화이트 (74,900원) | https://link.coupang.com/a/jFUytCNvNs |
| `winter-heater` | 신일 세라믹 히터, SEH-GD100CR, 화이트 (51,900원) | https://link.coupang.com/a/jFUAcEoiHY |
| `winter-fan-heater` | 그래핀 PTC 온풍기 가정용 사무실 전기 히터 절전형, 화이트 (102,800원) | https://link.coupang.com/a/jFUBUKoy04 |
| `micro-20l` | 윌즈 전자레인지 터치식 20L, P70J20AP-VB (65,800원) | https://link.coupang.com/a/jFUDufpZkW |
| `micro-23l` | 현대큐밍 전자레인지 플랫형 23리터 MFE923TWL18 (99,100원) | https://link.coupang.com/a/jFUFmJhEjI |
| `micro-26l` | 매직쉐프 디지털 버튼식 다이얼식 25L 전자레인지 올블랙 MMW-W25TDB (133,500원) | https://link.coupang.com/a/jFUIchOQqi |
| `rice-3p-4p` | 풍년 3~4인용 마이콤 미니전기밥솥, 블랙, MPCKA-03M(B) (49,900원) | https://link.coupang.com/a/jFUJ4PNxcq |
| `rice-6p` | 쿠쿠 전기보온 에그밥솥 6인용, CR-0675FW (69,900원) | https://link.coupang.com/a/jFULM3bmTc |
| `rice-ih` | 쿠첸 브레인 미니 IH 압력밥솥 3인용, CRT-TWK0370W, 밀크쉐이크화이트 (179,450원) | https://link.coupang.com/a/jFUNCaRQ3E |
| `af-35l` | 버뮤다 글라스 에어프라이어 3.5L, VM-AF5000, 아이보리 (44,900원) | https://link.coupang.com/a/jFUPmzmKE8 |
| `af-5l` | 쿠첸 에어프라이어 5L, COV-D050G, GRAY (66,930원) | https://link.coupang.com/a/jFUQSDrdWm |
| `af-6l` | 테팔 이지프라이 인프라레드 비전 에어프라이어 6L, EY8218K0, 블랙 (105,560원) | https://link.coupang.com/a/jFUSBgEys0 |
| `dog-food` | 로얄캐닌 미니 인도어 어덜트 건식사료, 3kg, 1개, 닭+오리 (41,990원) | https://link.coupang.com/a/jFUW88ov1g |
| `dog-pads` | 노마크 패드 슈퍼드라이 강아지 배변패드 배변유도제 함유, 4개, 100개입 (35,190원) | https://link.coupang.com/a/jFUYMSF3gO |
| `dog-heartworm` | 바르는 강아지사상충예방 약5ml 모기퇴치 회 강아지진드기증상 충약 외부구충제 퇴치제 개 (28,900원) | https://link.coupang.com/a/jFU07GEMlo |
| `dog-dewormer` | 필루 네츄럴 외부기생충 예방 스팟온 골드 소형견, 1ml, 3개 (21,000원) | https://link.coupang.com/a/jFU3mlhzKS |
| `dog-ear-cleaner` | 버박 에피오틱 귀세정제, 125ml, 1개 (15,940원) | https://link.coupang.com/a/jFU5cnStUG |
| `dog-shampoo` | 더마벳 저자극 강아지 샴푸 반려동물용 pH6.9 더마샴푸, 1개, 500ml (20,900원) | https://link.coupang.com/a/jFU6Wnh4TI |
| `dog-nail-clipper` | 일본 페티오 강아지 발톱깎이 니퍼형 안전 스토퍼 장착 안심 손질 FIXCARE, 1개 (16,830원) | https://link.coupang.com/a/jFU8oOWrsG |
| `dog-toothbrush` | 리스펫 반려동물 덴탈클린 치약 + 덴탈 딥 브러쉬 2p 세트, 1세트 (15,900원) | https://link.coupang.com/a/jFVaCApTYi |
| `reptile-calcium` | 쿠팡 검색 '레오파드 게코 칼슘 D3' 결과 페이지 (개별 칼슘+D3 상품은 파트너스 링크 생성 제한) (-) | https://link.coupang.com/a/jFVM5gwPSK |
| `reptile-multivitamin` | 에스엘아쿠아 아쿠아 바이탈 고농축 비타민 영양제 거북이 개구리용, 150ml, 1개 (17,190원) | https://link.coupang.com/a/jFVjCzlcoC |
| `reptile-thermostat` | NRC자동온도조절기 외부형 2채널 수족관 파충류전용, 1개, 혼합색상 (28,160원) | https://link.coupang.com/a/jFVlaNdk60 |
| `reptile-thermo-hygro` | [1+1] 테라돔 테라리움 파충류 부착식 디지털 온습도계, 화이트, 2개 (10,650원) | https://link.coupang.com/a/jFVmDedEVE |
| `reptile-humid-hide` | 수도 습식은신처 대사이즈 파충류 습도조절, 1개, 황토색 (15,500원) | https://link.coupang.com/a/jFVob8wZbg |
| `reptile-substrate` | 두렙 어메이징패드 파충류바닥재, 혼합, 1개 (13,200원) | https://link.coupang.com/a/jFVpLzLMwm |
| `reptile-ceramic-heater` | 당장켜바 장수세라믹스팟 작동확인 여부가능, 100w, 1개 (16,000원) | https://link.coupang.com/a/jFVrJKKrjo |
| `reptile-uvb` | SUNVIA UVB램프 26W 게코 도마뱀 거북이 파충류 램프, 15%(고UVB), 1개 (17,080원) | https://link.coupang.com/a/jFVtThHKbQ |
| `reptile-feeder` | 럽타일 쌍별귀뚜라미 파충류먹이 도마뱀먹이 50마리 100마리 200마리, 50개, 소 (7,000원) | https://link.coupang.com/a/jFVvAuatif |

> 참고: `reptile-calcium`은 쿠팡 파트너스 상품검색에 칼슘+D3 단일 상품이 없고 개별 상품 링크 생성도 제한되어, 쿠팡 검색 결과(‘레오파드 게코 칼슘 D3’)로 연결되는 파트너스 링크로 발급했습니다.
