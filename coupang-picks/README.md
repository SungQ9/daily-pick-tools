# coupang-picks — 쿠팡 파트너스 단축 URL 넣는 방법

이 폴더는 `https://sungq9.github.io/daily-pick-tools/coupang-picks/` 로 배포되는
**자취·일상 꿀템 가성비 비교기** 페이지입니다. 모든 추천 카드 버튼에는
`data-coupang-slot="키"` 속성이 붙어 있고, 기본 `href`는 쿠팡 검색 URL(제휴 아님)입니다.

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
