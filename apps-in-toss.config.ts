import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  // 앱인토스 콘솔의 미니앱 slug와 같아야 한다 (intoss://money-top, money-top.apps.tossmini.com).
  appName: 'money-top',

  // SDK 3.x는 앱 이름(동전쌓기)과 아이콘을 콘솔 앱 정보에서 가져온다. 설정 파일에는 넣지 않는다.
  // brand는 deprecated지만 TDSMobileAITProvider가 primaryColor를 읽어 버튼 색을 정하므로 남긴다.
  brand: {
    primaryColor: '#4E5968',
  },

  webView: {},
  permissions: [],
  webBundleDir: 'dist',
});
