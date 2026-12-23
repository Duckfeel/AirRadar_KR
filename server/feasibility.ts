import { FeasibilityItem } from '../src/types/flight';

export const FEASIBILITY_REPORT: FeasibilityItem[] = [
  {
    id: 1,
    topic: '1. 현재 이용 가능한 항공권 가격 검색 API 목록 및 비교',
    category: '구현 완료',
    initialFeasibility: '초기 평가: 외부 API 연동 필요',
    summary:
      'Travelpayouts(Aviasales Data API) 무료 광역 탐색 + SerpApi(Google Flights 실시간 월 250회) 정밀 검증 이중 연동이 완료되어 실제 운영 중입니다.',
    details:
      '• Travelpayouts / Aviasales Data API: 무료 API Token 연동 완료. 노선별 월 단위 직항 최저가 캐시를 수집해 전체 탐색·달력·지도에 반영.\n• SerpApi Google Flights Engine: 무료 키 연동 완료. 실시간 잔여 좌석과 확정 가격, Google Flights 예약 링크를 직접 조회.\n• Amadeus Enterprise(무료 종료) 및 네이버/항공사 무단 스크래핑은 정책·안정성 사유로 제외.',
    implementedFeatures: [
      'Travelpayouts(Aviasales) v3 직항 최저가 수집 파이프라인 연동 완료',
      'SerpApi Google Flights 실시간 직항 조회(/api/flights/live-search, /api/flights/verify) 연동 완료',
      '환경변수 상태 진단(integrationStatus) 및 검색 로그(SearchLogs) 자동 기록',
    ],
    alternativeOrArchitecture:
      '광역 시세 스캔은 Travelpayouts 무료 토큰으로, 좌석·가격 정밀 검증은 SerpApi(Google Flights)로 분리 운영하는 하이브리드 구조.',
  },
  {
    id: 2,
    topic: '2. API별 실제 결제 가능 가격 조회 및 예약 확인 여부',
    category: '제한적 구현 완료',
    initialFeasibility: '초기 평가: 제한적으로 구현 가능',
    summary:
      'Google Flights(SerpApi) 실시간 좌석·가격 검증과 매진 자동 제외, 출처/공식 사이트 2종 예약 링크 제공까지 구현 완료했습니다. 단, Google Flights 미연동 일부 LCC는 직접 확인이 필요합니다.',
    details:
      '• Travelpayouts 캐시 운임은 수집 시점 이후 매진·요금 변동 가능성이 있어 목록·상세 화면에 Aviasales 캐시 기준일과 안내 경고를 명시.\n• Google Flights 연동 항공사(대한항공·아시아나·진에어·티웨이·제주·이스타·에어서울·피치·집에어 등)는 상세 창 "Google Flights 실시간 좌석·가격 검증" 버튼 및 알림 발송 전 사전 검증으로 실시간 잔여 좌석 확인 가능.\n• 에어로케이(RF) 등 Google Flights에 직접 좌석을 공급하지 않는 지방 LCC는 실시간 재고 API가 없어 Aviasales 또는 공식몰(aerok.com) 직접 조회가 필요.',
    implementedFeatures: [
      '항공권 상세 창 내 Google Flights 실시간 좌석·가격 검증 버튼 구현',
      '알림 발송 전 Google Flights 사전 검증(매진 시 알림 차단 및 목록 자동 제외)',
      '수동 "매진/품절 제외" 처리 및 탐색 목록 "실시간 좌석 확인됨만" 필터 제공',
      '가격 출처 링크(Aviasales/Google Flights) + 항공사 공식 사이트 2종 예약 버튼 및 결제 가이드',
    ],
    limitationsOrNextAction:
      '제한 사항: 에어로케이(RF) 등 Google Flights 미연동 LCC는 실시간 잔여 좌석 자동 검증 불가(Aviasales/공식몰 확인 필요). 판단 포인트: 현재 수준으로 유지할지, 유료 실시간 GDS/NDC API를 추가 연동할지 결정 가능.',
    alternativeOrArchitecture:
      'Google Flights 실시간 검증 + 미연동 LCC 수동 매진 제외 및 출처별 예약 가이드를 병행해 오예약·허위 특가 노출을 최소화했습니다.',
  },
  {
    id: 3,
    topic: '3. 인천(ICN)·김포(GMP)·청주(CJJ)·김해(PUS) 출발 노선 지원 여부',
    category: '구현 완료',
    initialFeasibility: '초기 평가: 외부 API 연동 필요',
    summary:
      'ICN·GMP·CJJ·PUS 4개 출발 공항 독립 쿼리 파이프라인을 구축했고, 청주(CJJ)·김해(PUS)발 일본·중화권·동남아 직항 노선까지 확장 반영 완료했습니다.',
    details:
      '• 인천(ICN)·김포(GMP)·청주(CJJ)·김해(PUS) 모두 복수 선택 및 공항별 탐색·관심 노선 추적 지원.\n• 청주(CJJ) → 일본 노선 확장: 도쿄(NRT)·오사카(KIX)·후쿠오카(FUK)·삿포로(CTS)·나고야(NGO)·오키나와(OKA)·기타큐슈(KKJ)·히로시마(HIJ)·이바라키(IBR)·구마모토(KMJ)·마쓰야마(MYJ)·후쿠시마(FKS)·오비히로(OBO) 공항 데이터 및 직항 매핑 완료.\n• 김해(PUS) → 직항 23개 도시 확장: 일본 9개(도쿄·오사카·후쿠오카·삿포로·나고야·오키나와·구마모토·마쓰야마·다카마쓰), 대만(타이베이·가오슝), 중국(상하이·칭다오), 베트남(다낭·나트랑·호치민), 태국(방콕·치앙마이), 필리핀(세부·클락), 홍콩·마카오·싱가포르 반영.\n• 실제 직항이 없는 노선은 관심 노선 등록 단계에서 사전 차단.',
    implementedFeatures: [
      'ICN·GMP·CJJ·PUS 4대 공항 복수 선택 필터 및 동시 스캔 지원 (스캔 한도 100노선 확장)',
      '청주(CJJ)발 일본 13개 공항 및 김해(PUS)발 해외 23개 직항 도시 데이터베이스 반영',
      '존재하지 않는 비직항 조합 등록 방지 검증 적용',
    ],
    alternativeOrArchitecture:
      '공항별(`ICN`, `GMP`, `CJJ`, `PUS`) 직항 가능 도시 매핑(`directAirportsFromKr`)을 기준으로 실제 취항 노선만 탐색·추적합니다.',
  },
  {
    id: 4,
    topic: '4. 직항(Non-stop) 검색 필터 지원 여부',
    category: '구현 완료',
    initialFeasibility: '초기 평가: 즉시 구현 가능',
    summary:
      'API 요청 파라미터(`direct=true`, `stops=1`)와 서버·클라이언트 이중 검증으로 경유편 혼입을 원천 차단했습니다.',
    details:
      'Travelpayouts 요청 시 `direct=true` 및 `transfers === 0 && return_transfers === 0` 조건을 강제하고, SerpApi 요청 시 `stops=1` 및 단일 구간(`segments.length === 1`)만 허용합니다.',
    implementedFeatures: [
      'Travelpayouts `direct=true` + 왕복/편도 `transfers === 0` 서버 필터',
      'SerpApi Google Flights `stops=1` + 단일 세그먼트 검증',
      '클라이언트 탐색·대시보드·지도·달력 전역 `isDirect === true` 강제',
    ],
    alternativeOrArchitecture:
      '수집 파이프라인과 화면 렌더링 단계 양쪽에서 직항 여부를 이중 검증합니다.',
  },
  {
    id: 5,
    topic: '5. 날짜별 최저가 달력 및 전체 탐색 검색 지원 여부',
    category: '구현 완료',
    initialFeasibility: '초기 평가: 즉시 구현 가능',
    summary:
      '전체 특가 탐색(A/B 모드), 날짜별 최저가 달력, 목적지 지도 뷰를 모두 구현했으며 출발 10일 이후·제외 국가 필터가 통합 연동됩니다.',
    details:
      '• 전체 특가 탐색: 출발 공항, 국가/도시, 항공사, 수하물, 등급, 최대 예산, 일정 기간(2~55일/+1일) 및 빠른 프리셋(단기 2~5일/중기 6~10일/장기 11일+), 단기 요일 조합 추천, 실시간 좌석 확인됨 필터 지원.\n• 최저가 달력: 월별 날짜별 최저 직항가 및 특가 등급 색상 시각화.\n• 지도 뷰: 출발 공항·특가 등급별 목적지 마커 및 오키나와 포함 권역 시각화.',
    implementedFeatures: [
      '전체 특가 탐색(30·60·90·180일 확장 + 빠른 일정 프리셋 + 단기 요일 조합 요약)',
      '날짜별 최저가 달력 뷰 및 일자별 항공편 상세 연동',
      '목적지 지도 뷰(오키나와 폴리곤 및 권역 확대 포함)',
    ],
    alternativeOrArchitecture:
      'Travelpayouts 월간 조회로 30·60·90·180일치(최대 7개월) 날짜별 최저가를 배치 수집해 화면 전역에서 즉시 필터링합니다.',
  },
  {
    id: 6,
    topic: '6. API 사용료 및 무료 이용 한도',
    category: '구현 완료',
    initialFeasibility: '초기 평가: 즉시 구현 가능',
    summary:
      'Travelpayouts 무료 토큰과 SerpApi 월 250회 무료 한도 보호 로직(출발 10일 미만 제외, 스캔당 사전 검증 최대 3건 제한)을 구현해 월 0원 운영이 가능합니다.',
    details:
      '• Travelpayouts Data API: 분당 600회 내 무료 운영(배치 크기 8, 스캔 노선 상한 80).\n• SerpApi: 스캔당 자동 사전 검증 예산을 최대 3회로 제한하고, 상세 창의 수동 "Google Flights 실시간 좌석·가격 검증" 버튼으로 필요한 노선만 정밀 호출하도록 한도 절감.',
    implementedFeatures: [
      '10일 미만 임박 항공편 원천 제외로 불필요한 API 조회 절감',
      '스캔당 SerpApi 자동 검증 상한(최대 3건) 및 수동 온디맨드 검증 분리',
      'SearchLogs 테이블에서 호출 건수·소요시간·오류 추적 지원',
    ],
    alternativeOrArchitecture:
      '광역 탐색(무료 무제한 캐시)과 정밀 검증(월 250회 무료 실시간)의 역할 분리로 추가 과금 없이 개인 운영이 가능합니다.',
  },
  {
    id: 7,
    topic: '7. 시간별·일별 가격 이력(7일/30일/60일) 수집 및 특가 판별',
    category: '구현 완료',
    initialFeasibility: '초기 평가: 즉시 구현 가능',
    summary:
      '노선·날짜별 가격 시계열 이력(`priceHistory`)과 시즌·체류기간 그룹별 다층 기준 평균가(`effectiveBaselinePrice`) 기반 S/A/B/C급 및 실결제가 등급 판별 엔진이 구현 완료되었습니다.',
    details:
      '동일 노선·출발일 시계열 이력과 함께 동일 노선·시즌(연말/설 성수기 vs 비수기)·체류기간 그룹(단기 2~5일/중기 6~10일/장기 11일+) 표본을 우선 비교하고, 부족 시 동일 노선 전체 표본으로 fallback합니다. 표본이 부족한 경우 단순 "데이터 부족" 대신 `노선/기간 표본 부족` 등 산출 근거(`baselineSourceLabel`)와 검색 결과 내 최저가 대비 차이를 함께 표기합니다.',
    implementedFeatures: [
      '노선·출발일별 일별 가격 이력(`priceHistory`) 누적 및 직전 대비 하락률 계산',
      '시즌·체류기간 그룹 4단계 우선순위 기준 평균가 및 실결제가 기준 등급 산출(`enrichFlights`)',
      '목록·상세 모달 내 기준 근거(`baselineSourceLabel`), 검색 최저가 대비 차이 및 신뢰도 표시',
    ],
    alternativeOrArchitecture:
      '시계열 이력(`priceHistory`)과 현재 노선·시즌·기간 그룹 분포를 결합해 성수기/비수기 왜곡과 과도한 데이터 부족 판정을 줄였습니다.',
  },
  {
    id: 8,
    topic: '8. 항공사 공식 프로모션 자동 수집 가능 여부',
    category: '제한적 구현 완료',
    initialFeasibility: '초기 평가: 제한적으로 구현 가능',
    summary:
      '구글 뉴스 RSS 기반 항공사 특가 기사 자동 수집 + 조건 추출 + Travelpayouts/Google Flights 실운임 교차 검증을 구현 완료했습니다. 단, 항공사 자체 배너 이미지 직접 크롤링 대신 합법적 공개 RSS·기사 파싱 방식을 채택했습니다.',
    details:
      '• 구현된 기능: 구글 뉴스 RSS(`POST /api/promotions/scan`) 정기 수집, 항공사·노선·탑승기간·할인금액 자동 추출, 실제 운임과의 교차 검증(`실제 특가 확인됨` 여부 판별), `기사 자동 추출` 프로모션 자동 등록 및 클릭 1회 운임 반영 토글.\n• 제한 사항: 항공사 이벤트 페이지 내 이미지 배너 단독 특가는 RSS 기사/보도자료가 발행된 경우에만 자동 포착되며, 기사 미발행 이벤트는 수동 등록 가능.',
    implementedFeatures: [
      '구글 뉴스 RSS 기반 항공사·국제선 행사 기사 자동 수집 및 노선/기간/할인 추출(`server/promoFeed.ts`)',
      '수집 행사와 Travelpayouts·Google Flights 실좌석/가격 교차 검증 및 탐색 목록 "행사 연동" 표기',
      '카드 및 프로모션 관리 내 자동 등록 프로모션의 실결제가 반영 토글 및 수동 관리 지원',
    ],
    limitationsOrNextAction:
      '제한 사항: 항공사 홈페이지 이미지 배너 직접 크롤링은 WAF 차단 회피를 위해 미사용(RSS/기사 기반 수집으로 전환 완료). 판단 포인트: 현재 기사 RSS+실좌석 교차 검증 수준으로 운영할지, 추가 RSS 피드 URL을 더 등록할지 결정 가능.',
    alternativeOrArchitecture:
      '봇 차단 위험이 있는 항공사 본 사이트 무단 스크래핑 대신, 공개 RSS 기사 파싱과 실제 항공권 API 교차 검증을 결합한 안전 자동화 구조입니다.',
  },
  {
    id: 9,
    topic: '9. 카드사(KB국민·삼성·현대) 할인 정보 자동 수집 및 실결제가 계산',
    category: '제한적 구현 완료',
    initialFeasibility: '초기 평가: 제한적으로 구현 가능',
    summary:
      '보유 카드 간편 등록(카드사·상품명만 입력) + 카드사 제휴 프로모션 자동 연결 + 항공권별 연관 카드 표시 및 할인 가능 여부 체크까지 구현 완료했습니다. 단, 카드사 실시간 혜택 API 부재로 제휴 이벤트는 기본 등록+기사 수집+수동 확인 방식으로 운영합니다.',
    details:
      '• 구현된 기능: 카드사·카드명만 입력하는 보유 카드 간편 등록, 진행 중인 카드사 제휴 프로모션/혜택이 있는 카드에만 혜택 안내 및 할인 가능 여부 체크박스 표시, 전체 탐색·대시보드·상세 모달에서 내 보유 카드와 연관된 항공권 자동 표시 및 필터링(`보유 카드 혜택 연관만`).\n• 제한 사항: 카드사 공용 실시간 혜택 API가 없어 신규 이벤트나 카드 혜택 변경 시 제휴 프로모션 목록/기사 수집 결과를 통해 보완해야 함.',
    implementedFeatures: [
      '보유 카드 간편 등록(카드사+상품명) 및 제휴 프로모션 유무에 따른 조건부 할인 가능 여부 체크',
      '탐색 목록·대시보드·상세 계산기 내 보유 카드 연관 항공권 표시 및 필터링(`associatedCards`)',
      '실결제 예상 금액 계산기(`calculateRealPayBreakdown`): 할인 가능 체크된 카드만 확정 차감',
    ],
    limitationsOrNextAction:
      '제한 사항: 카드사 혜택 자동 수집 API 미지원(기본 제휴 DB + 기사 RSS 감지 보완). 판단 포인트: 현재 간편 보유 카드 등록 + 제휴 매칭 구조로 유지할지, 추가 카드사 이벤트 RSS/공지 연동을 확장할지 결정 가능.',
    alternativeOrArchitecture:
      '보유 카드 등록 부담을 없애고, 실제 프로모션이 있는 카드만 할인 가능 여부를 확인해 항공권에 연관 표시하는 사용자 중심 구조로 개선했습니다.',
  },
  {
    id: 10,
    topic: '10. 백그라운드 자동 검색 및 이메일·브라우저·텔레그램 알림',
    category: '제한적 구현 완료',
    initialFeasibility: '초기 평가: 즉시 구현 가능',
    summary:
      '텔레그램 Bot 실발송(Chat ID 영구 보존·S/A급 자동 감지·중복 방지)·웹브라우저 알림은 구현 완료했습니다. 단, 무인 상시 크론 스케줄러와 이메일 SMTP 발송은 외부 상시 서버/웹훅 설정이 필요합니다.',
    details:
      '• 구현 완료: 텔레그램 Bot Token + Chat ID 연동, Chat ID 자동 조회(discover), 테스트 발송, S급·A급 특가 자동 알림 등급 선택, 동일 노선/출발일/가격 중복 알림 방지, 출발~귀국 일정(N일) 및 Google Flights 사전 검증 연동, 브라우저 localStorage 백업 동기화.\n• 제한 사항: 현재 컨테이너 실행 환경은 유휴 시 절전될 수 있어 24시간 무인 크론 대신 수동 점검("전체 탐색" / "지금 관심 노선 점검") 중심으로 동작하며, 이메일 발송은 `EMAIL_WEBHOOK_URL` 설정 전까지 웹/텔레그램으로 대체.',
    implementedFeatures: [
      '텔레그램 Bot 실메시지 발송, Chat ID 자동 찾기, 설정 영구 보존(7378310960 등 유실 방지)',
      'S급·A급 특가 자동 알림 등급 선택 및 중복 알림 방지 발송 이력 관리',
      '웹브라우저 Notification API 알림 및 발송 이력 내 테스트 가짜 데이터 자동 차단',
    ],
    limitationsOrNextAction:
      '제한 사항: 24시간 무인 자동 크론(절전 환경 한계) 및 이메일 웹훅(`EMAIL_WEBHOOK_URL` 미설정)은 제한적. 판단 포인트: 상시 클라우드 서버/외부 크론 트리거(`POST /api/search/run`) 연동 및 이메일 웹훅을 추가 진행할지, 현재 텔레그램+수동/호출형 스캔으로 확정할지 결정 필요.',
    alternativeOrArchitecture:
      '텔레그램 Bot 실시간 푸시와 중복 방지 로직이 가동 중이며, 외부 크론 서비스(예: GitHub Actions/Cloud Scheduler)로 `/api/search/run`을 주기 호출하면 무인 자동화 확장이 즉시 가능합니다.',
  },
  {
    id: 11,
    topic: '11. [추가 구현] 예상치 못한 저렴한 대체 목적지 추천 & 제외 국가 전역 연동',
    category: '구현 완료',
    initialFeasibility: '추가 구현 기능',
    summary:
      '대시보드의 "예상하지 못한 저렴한 대체 목적지 추천"을 포함해 탐색·지도·달력·관심노선 전체에서 제외 국가가 일관되게 차단·저장되도록 구현 완료했습니다.',
    details:
      '탐색 대상 및 제외 국가에서 선택한 국가(예: 중국 등)가 서버 상태와 브라우저 저장소에 동기화되며, 대시보드 추천 카드·전체 탐색·달력·지도에서 모두 즉시 제외됩니다.',
    implementedFeatures: [
      '대시보드 대체 목적지 추천(`buildUnexpectedRecommendations`) 내 제외 국가 필터링 반영',
      '제외 국가 설정 서버/브라우저(`localStorage`) 이중 동기화',
    ],
    alternativeOrArchitecture:
      '전역 `excludedSet` 단일 기준을 대시보드 추천 엔진과 모든 조회 뷰에 공통 적용했습니다.',
  },
  {
    id: 12,
    topic: '12. [추가 구현] 지정 관심 노선 관리 확장(최대 50개) 및 저장 안정화',
    category: '구현 완료',
    initialFeasibility: '추가 구현 기능',
    summary:
      '관심 노선 최대 등록 한도를 5개에서 최대 50개까지 확장 가능하도록 개선했고, 입력 레이스 컨디션·비직항 등록·새로고침 유실 문제를 모두 수정 완료했습니다.',
    details:
      '상한 입력 시 즉시 덮어쓰기 버그를 드래프트 저장 방식으로 수정했고, 일괄 등록(`POST /api/watchlist/batch`) 및 "한도 늘리고 추가" 단축 버튼, `localStorage` 백업·자동 복구까지 적용했습니다.',
    implementedFeatures: [
      '관심 노선 상한 설정 5~50개 확장 및 즉시 적용/엔터 저장 안정화',
      '직항 가능 도시만 필터링·등록 및 일괄 등록 지원',
      '관심 노선 목록 및 상한 값 `localStorage` 백업·자동 복구 구현',
    ],
    alternativeOrArchitecture:
      '서버 JSON 저장소와 브라우저 로컬 백업을 이중화해 한도와 등록 노선이 유실되지 않도록 보완했습니다.',
  },
  {
    id: 13,
    topic: '13. [추가 구현] 현지 시각 기준 출발/귀국 날짜, 전체 일정 일수(N일) 및 기간 필터(+1일)',
    category: '구현 완료',
    initialFeasibility: '추가 구현 기능',
    summary:
      '출발·도착 공항 현지 시각과 한국 도착일 기준으로 전체 여행 일수(`(5일)` 등)를 계산·표시하고, 기간 필터 및 `+1일` 유연 검색(예: 3~4일)을 구현 완료했습니다.',
    details:
      '• 출발/귀국일 컬럼, 달력, 상세 모달, 알림 발송 이력, 텔레그램 메시지에 모두 포함 일수(`(N일)`) 및 현지 출발→한국 도착 시각 표시.\n• 전체 특가 탐색에 기간 선택(`2일`~`N일`) + `+1일` 체크박스 추가 및 중복 ID로 인한 React 행 잔존 버그 수정 완료.',
    implementedFeatures: [
      '공항별 타임존(`getAirportTimeZone`) 반영 출발/도착/귀국 현지·한국 시각 계산',
      '한국 출발일~한국 귀국 도착일 기준 전체 일정 일수(`getTripDurationDays`) 전역 표시',
      '전체 특가 탐색 기간 필터 + `+1일` 체크박스 및 고유 Flight ID 보장 수정',
    ],
    alternativeOrArchitecture:
      '출국·귀국 각 구간의 타임존 오프셋과 비행시간을 반영해 야간 귀국편 날짜 변경(+1일)까지 정확히 일수에 합산합니다.',
  },
  {
    id: 14,
    topic: '14. [추가 구현] 허위 테스트 알림 제거, 실시간 좌석 검증 및 예약·결제 가이드 UI',
    category: '구현 완료',
    initialFeasibility: '추가 구현 기능',
    summary:
      '라이브 API 모드에서 샘플 테스트 알림을 자동 제거하고, Google Flights 실시간 좌석·가격 재검증 API, 매진 제외 처리, 출처별 예약 링크 및 결제 가이드를 구현 완료했습니다.',
    details:
      '초기 시드 테스트 알림(`168,000원` 등)이 실시간 이력에 혼입되지 않도록 정리했고, 상세 모달과 탐색 화면에서 Aviasales 캐시 기준일·Google Flights 실시간 확인 상태·공식 사이트/출처 사이트 이동 버튼을 명확히 구분 제공합니다.',
    implementedFeatures: [
      '라이브 모드 전환 시 `isTestData` 알림 자동 제거',
      '`POST /api/flights/verify` 및 `POST /api/flights/mark-sold-out` 구현',
      '상세 모달 가격 근거·실시간 검증·매진 제외·예약/결제 가이드 UI 구현',
    ],
    alternativeOrArchitecture:
      '캐시 데이터(Travelpayouts)와 실시간 확정 좌석(Google Flights)을 UI와 알림 필터에서 명확히 구분해 신뢰도를 높였습니다.',
  },
  {
    id: 15,
    topic: '15. [추가 구현] 180일 탐색·단기 프리셋·시즌/체류기간별 등급 현실화·요일 조합 요약·캐시/실시간 UX 고도화',
    category: '구현 완료',
    initialFeasibility: '추가 구현 기능',
    summary:
      '1월 중순~2월 초 비수기 단기 특가 탐색을 위해 180일 탐색 확장, 일정 프리셋, 시즌·기간 그룹별 등급 현실화, 실시간/캐시 안내 배너, 단기 요일 조합 추천까지 5단계 전체 구현을 완료했습니다.',
    details:
      '• 1단계(탐색 기간·일정 프리셋): 설정 및 탐색 상단에 `180일` 기간 선택 및 즉시 180일 스캔 실행을 추가하고, [단기 2~5일]·[중기 6~10일]·[장기 11일+]·[초기화] 프리셋과 일수 드롭다운·`+1일`을 양방향 동기화.\n• 2단계(등급 현실화): 연말·설 연휴 성수기 vs 비수기 및 단기·중기·장기 그룹별 기준 평균가를 우선 산출(부족 시 노선 전체 fallback)하고, 표본 부족 사유·기준가 출처·검색 최저가 대비 차이·실결제 예상가 기준 등급을 병기.\n• 3단계(실시간/캐시 UX): `실시간 좌석 확인됨만` 결과가 0건 또는 소수(3건 이하)일 때 실시간 vs 캐시 건수, [캐시 데이터 포함 보기] 원클릭 전환, 일정/예산/180일 완화 제안, 캐시 경과일 경고 및 Google Flights 검증 유도 배너를 제공.\n• 4단계(요일 조합 요약): 2~5일 단기 일정 대상 출발×귀국 요일 조합별 최저가·평균가 요약 카드와 [최저 추천]/[가성비 추천] 배지를 제공해 클릭 시 해당 요일 조합으로 즉시 필터링.',
    implementedFeatures: [
      '탐색 기간 180일 확장(최대 7개월 배치 수집) 및 일정 기간 빠른 프리셋 양방향 동기화',
      '시즌·체류기간 그룹 4단계 우선순위 기준 평균가 및 실결제가 등급(`realPayDealGrade`) 도입',
      '실시간 좌석 0건/소수 안내 배너 + 원클릭 조건 완화 + 캐시 기준일/마지막 스캔 시각 상단 강조',
      '2~5일 단기 일정 출발·귀국 요일 조합 요약(`buildWeekdayComboSummaries`) 및 원클릭 필터',
    ],
    alternativeOrArchitecture:
      '기존 왕복/편도·직항·제외국가·추적 기능을 유지한 채 180일 비수기 단기 특가 탐색력과 가격 등급 설명력을 동시에 고도화했습니다.',
  },
  {
    id: 16,
    topic: '16. [추가 구현] 항공사 특가 기사 RSS 자동 수집 · 조건 추출 · 실운임 교차 검증 및 알림 연동',
    category: '구현 완료',
    initialFeasibility: '추가 구현 기능',
    summary:
      '구글 뉴스 RSS에서 항공사·국제선 특가 기사를 정기 수집해 노선·탑승기간·할인 조건을 자동 추출하고, 실제 항공권 API(Travelpayouts·Google Flights)와 교차 검증해 특가 목록·프로모션·텔레그램 알림까지 연동 완료했습니다.',
    details:
      '• RSS 수집·파싱: 한국어 항공/여행 뉴스 RSS를 조회해 국내선 전용·비관련 기사를 걸러내고 항공사, 출발공항, 도착 도시/국가, 탑승 기간, 할인율·쿠폰·특가 운임을 자동 추출.\n• 실운임 교차 검증: 추출된 조건이 실제 직항 운임(Travelpayouts 및 선택 시 Google Flights)과 일치하고 S~C급 특가로 확인되면 대시보드·탐색 목록("행사 연동")에 표시하고 알림 조건 충족 시 텔레그램 발송.\n• 정기/수동 트리거: `POST /api/promotions/scan` 엔드포인트와 서버 내 하루 2회(10:00·18:00 KST) 자동 스케줄러 및 UI 점검 버튼 연동.',
    implementedFeatures: [
      '`server/promoFeed.ts` 구글 뉴스 RSS 수집·한국어 프로모션 파서·중복 캠페인 제거 구현',
      '`POST /api/promotions/scan` 및 하루 2회 자동 프로모션 확인 스케줄러(`promoChecksPerDay`) 가동',
      '대시보드·카드/프로모션 화면 교차 검증 현황, 원클릭 매칭 항공편 보기, 탐색 목록 `행사 연동` 표시',
    ],
    alternativeOrArchitecture:
      '기사 제목의 단순 홍보 문구만 믿지 않고 실제 직항 재고·가격 API와 교차 검증한 뒤에만 특가 확인 상태와 알림을 발생시킵니다.',
  },
  {
    id: 17,
    topic: '17. [고도화 1단계] 특정 날짜 고정 및 내 조건 맞춤 레이더 추적',
    category: '구현 완료',
    initialFeasibility: '고도화 계획 1단계',
    summary:
      '사용자가 지정한 특정 출발~귀국 날짜 고정 추적(`fixed_date`) 및 요일·일정·알짜 시간대·연차·예산 조건 맞춤 레이더(`condition`) 생성·저장·실시간 점검·텔레그램/웹 알림 연동을 완료했습니다.',
    details:
      '• 진행 상태: [구현 완료] (1단계 완료)\n• 구현 내용: 관심 노선 추적 화면에 맞춤 레이더 빌더 및 저장 목록(`POST/PATCH/DELETE /api/radars`, `POST /api/radars/:id/check-now`) 구축, 상세 모달 1클릭 "이 일정(날짜)만 가격 추적" 핀 버튼 연동, `localStorage` 백업·자동 복구 및 목표가 달성·가격 하락 시 자동 알림 발송.',
    implementedFeatures: [
      '특정 날짜 고정 추적(`fixed_date`) 및 조건 맞춤 레이더(`condition`) CRUD API 및 UI 빌더 구현',
      '상세 모달 원클릭 "이 일정(날짜)만 가격 추적" 핀 기능 및 레이더별 즉시 점검(`지금 점검`) 지원',
      '스캔 시 활성 맞춤 레이더 자동 대조 및 목표가 도달/가격 하락 텔레그램·웹 알림 연동',
    ],
    alternativeOrArchitecture:
      '노선 단위 관심 목록과 분리된 `CustomRadarRule` 엔진과 `localStorage` 백업을 구축해 재빌드 시에도 개인 맞춤 추적 조건이 유지됩니다.',
  },
  {
    id: 18,
    topic: '18. [고도화 2단계] 한국 LCC 공식 홈페이지 특가·이벤트 직접 감지 모니터링',
    category: '제한적 구현 완료',
    initialFeasibility: '고도화 계획 2단계',
    summary:
      '국내 7대 LCC(에어로케이·제주항공·티웨이·진에어·이스타·에어서울·에어부산) 공식 프로모션 페이지 직접 HTML 추출과 WAF 차단 구간 항공사별 공식 공지·기사 RSS 연동을 통합 완료했습니다.',
    details:
      '• 진행 상태: [구현 완료] (2단계 완료, WAF 차단 구간은 공식 피드 보완)\n• 구현 내용: `server/lccMonitor.ts` 및 `POST /api/promotions/lcc-scan` 구현. 티웨이·제주항공·에어서울 등 직접 접근 가능한 공홈 페이지에서는 HTML 특가 제목·키워드를 직접 추출하고, 봇 차단(WAF 403/타임아웃)이 걸리는 에어로케이·진에어·이스타·에어부산은 타깃 RSS 공지 연동 + 1클릭 공홈 특가 페이지 이동 동선으로 보완했습니다.',
    implementedFeatures: [
      '`server/lccMonitor.ts` 국내 7대 LCC 공홈 직접 HTML 추출 + WAF 폴백 타깃 RSS 파서 구현',
      '`POST /api/promotions/lcc-scan` 및 프로모션 정기 스캔 파이프라인 통합',
      '대시보드·카드/프로모션 화면 내 7대 LCC 실시간 상태 표시, 매칭 직항 바로보기 및 원클릭 공홈 이동',
    ],
    limitationsOrNextAction:
      '제한 사항: 에어로케이·진에어 등 일부 항공사 공홈은 클라우드 서버 IP에 대해 WAF(403/타임아웃) 차단을 적용해 공식 공지·특가 피드 연동 및 원클릭 공홈 이동으로 보완했습니다.',
    alternativeOrArchitecture:
      '공식 페이지 직접 HTML 파싱과 항공사 타깃 RSS를 결합하고, WAF 차단 여부를 UI에 정직하게 구분 표시합니다.',
  },
  {
    id: 19,
    topic: '19. [고도화 3단계] 알짜 비행 시간대 필터 · 한국 공휴일/연차 효율 연동',
    category: '구현 완료',
    initialFeasibility: '고도화 계획 3단계',
    summary:
      '오전 출발·오후/저녁 귀국 "알짜 일정", 금요일 "퇴근 후 출발", 2026~2028년 한국 공휴일·대체공휴일 기반 필요 연차 일수 필터 및 "실속 추천순" 정렬을 탐색·달력·상세 화면에 통합 완료했습니다.',
    details:
      '• 진행 상태: [구현 완료] (3단계 완료)\n• 구현 내용: `evaluateFlightSchedule`, `KOREAN_HOLIDAYS`, `computeTripLeaveStats` 구현 및 `enrichFlights` 통합. 탐색 화면에서 [알짜 시간대만], [무연차/연차 1~2일 이하], [실속 추천순] 필터링과 공휴일명 표시를 지원하며, 달력 화면에서도 공휴일과 연차 효율을 즉시 확인할 수 있습니다.',
    implementedFeatures: [
      '2026~2028 한국 법정공휴일·대체공휴일 캘린더 및 여행별 필요 연차 일수(`requiredAnnualLeaveDays`) 자동 계산',
      '출국·귀국 시간대 실속 등급(`알짜 일정`, `퇴근 후 출발`, `새벽/심야 등`) 자동 판별',
      '전체 특가 탐색 알짜 시간대·연차 효율 필터·실속 추천순 정렬 및 달력 내 공휴일/연차 표시',
    ],
    alternativeOrArchitecture:
      '출발·귀국 현지 시각과 한국 공휴일 캘린더를 클라이언트 계산 유틸리티에 통합해 모든 조회 뷰에서 지연 없이 즉시 필터링합니다.',
  },
  {
    id: 20,
    topic: '20. [고도화 4단계] 특정 일정 가격 추이 기록 및 LCC(수하물 포함) vs FSC 1:1 실체감 비교',
    category: '구현 완료',
    initialFeasibility: '고도화 계획 4단계',
    summary:
      '맞춤 레이더·고정 일정별 가격 추이 시계열 그래프 및 지금 예매 타이밍 판단과, 상세 모달 내 동일 노선 LCC(위탁수하물 포함) vs FSC 1:1 실체감 비교를 구현 완료했습니다.',
    details:
      '• 진행 상태: [구현 완료] (4단계 완료)\n• 구현 내용: 맞춤 레이더 점검 및 스캔 시마다 `priceHistory`를 누적해 SVG 변동 그래프와 `assessPriceTiming` 매수/대기 가이드를 제공합니다. 상세 모달에서는 동일 노선 LCC(수하물 포함 총액)와 FSC(대형항공사) 최저가를 1:1 비교해 차액이 4만원 이내일 때 FSC 대안 검토를 자동 안내합니다.',
    implementedFeatures: [
      '고정 일정·맞춤 레이더별 누적 가격 시계열(`priceHistory`) SVG 추이 그래프 및 매수 타이밍 판단(`assessPriceTiming`)',
      '상세 모달 내 동일 노선 LCC(수하물 포함) vs FSC(대형항공사) 1:1 비교 카드(`buildFscLccComparison`)',
      '비교 대상 항공편 1클릭 전환 보기 및 수하물 포함 총액 차액 계산 지원',
    ],
    alternativeOrArchitecture:
      '고정 일정 점검 시마다 실측 가격을 시계열에 누적하고, 동일 노선 내 FSC 최저가와 LCC 수하물 포함가를 자동 대조해 실질 가성비 판단을 지원합니다.',
  },
];

