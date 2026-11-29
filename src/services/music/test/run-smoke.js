'use strict';

/**
 * 纯 Node 环境 smoke 运行器（访客模式，无登录态）：
 *   node src/services/music/test/run-smoke.js
 * 可选环境变量：
 *   RIPPLE_SMOKE_QUERY      搜索关键词（默认 周杰伦）
 *
 * 登录态相关的完整测试请在应用内运行：npm start -- --smoke
 */

const path = require('path');
const os = require('os');
const { pathToFileURL } = require('url');
const { createMusicService } = require('../index');
const { createHttp } = require('../http');
const { runSmokeSuite } = require('./smoke-suite');

async function main() {
  // 访客模式：没有任何平台 Cookie，酷狗应返回 LOGIN_REQUIRED，
  // 使用官方平台接口。
  const service = createMusicService({
    getCookies: async () => [],
    cookieHeaderFor: async () => '',
    cacheDir: path.join(os.tmpdir(), 'ripple-smoke-cache'),
    fileUrlFor: (file) => pathToFileURL(file).href,
    log: (message) => console.log(message)
  });
  const http = createHttp({});
  const result = await runSmokeSuite(service, {
    http,
    query: process.env.RIPPLE_SMOKE_QUERY || '周杰伦',
  });
  process.exit(result.failed ? 1 : 0);
}

main().catch((error) => {
  console.error(`[SMOKE] fatal ${error?.stack || error}`);
  process.exit(1);
});
