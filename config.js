// 매주 바꿀 필요 없음. 시트를 처음 연결할 때 한 번만 설정.
window.BRACKET_CONFIG = {
  // 구글 시트 > 파일 > 공유 > 웹에 게시 > (대진표 탭) > 쉼표로 구분된 값(.csv) 주소
  // 비워 두면 sample.csv(예시 이름)로 보여줌
  SHEET_CSV_URL: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQBwuiLGCQJYz0Grn3YXcWHf4PMgYebzFowgrHNKXCeyYGfrzpksw1_hlOLEVxVPx3j_q2yNGBUdux9/pub?gid=1732796435&single=true&output=csv',
  // 참가 신청: 시트의 Apps Script를 웹 앱으로 배포한 주소(https://script.google.com/macros/s/…/exec)
  // 비워 두면 "참가 신청" 탭이 보이지 않음
  JOIN_API_URL: 'https://script.google.com/macros/s/AKfycbziqsgPOaVbGe9Jo-X48YQ7M-M6-hRocLOQzlnpNu5Mkyn0q2_5IxXZuDovSY3FWM8NEg/exec',
  TITLE: '비바테니스모임',
  WHEN: '매주 금요일 저녁 8시~11시',
  WHERE: '테니스 엠파이어',
};
