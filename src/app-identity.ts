/**
 * 앱마다 바뀌는 이름표. 공통 모듈(promotion, conversion-events, ait)은 이 값만 읽는다.
 * 새 앱을 만들 때는 이 파일부터 바꾼다 (TEMPLATE.md 체크리스트 참고).
 */

/** localStorage/Storage 키 접두어. 출시 뒤에 바꾸면 저장된 사용자 상태를 잃는다. */
export const APP_STORAGE_PREFIX = 'coin-tower';

/** 앱 안에서 모으는 재화 이름. 안내 문구에 그대로 들어간다. */
export const CURRENCY_NAME = '은동전';

/** 재화를 모으는 그릇(탑, 항아리 등). 전환 이벤트 이름에도 쓴다. */
export const CONTAINER_EVENT_KEY = 'tower';
