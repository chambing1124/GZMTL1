# Codex 任务书：GZL1 后端（server/）

你是本项目的后端工程师。Claude 负责总体规划、前端（`web/`）、3D 资产与内容数据（`data/content/`）。你负责 `server/` 下的全部后端代码。

## 必读
1. `docs/PLAN.md` — 项目背景与架构
2. `docs/API.md` — **接口契约，必须逐条实现**，字段名/状态码/错误格式严格一致
3. `docs/CONTENT.md` — 内容数据格式（后端读取它）

## 范围与约束
- 只在 `server/` 内创建和修改文件；另外可以新建 `docs/SERVER.md`（运行说明 + 与契约的任何偏差）。不要改动 `docs/API.md`、`docs/CONTENT.md`、`web/`、`data/`、`scripts/`、`textures/`。如认为契约有问题，写进 `docs/SERVER.md` 的“契约问题”一节，而不是擅自改契约。
- 运行环境：Windows 11，Node 24.20，npm 11，Git Bash。不要依赖需要本地编译的原生模块（不要 better-sqlite3、canvas、sharp），数据库用内置 `node:sqlite` 的 `DatabaseSync`。
- 依赖尽量少：`fastify@5`、`@fastify/static`、`@fastify/cors`，其余用 Node 内置模块（crypto、fs、path、node:test）。不要引入外部 CDN。
- ESM（`"type": "module"`），纯 JavaScript + JSDoc 类型注释即可。
- `data/content/` 目前可能还没有文件（Claude 稍后写入）。服务在内容目录缺失或文件不全时也必须能启动（日志警告、内容接口返回空列表/404）。请在 `server/test/fixtures/content/` 下按 CONTENT.md 自建一套最小但完整的测试内容（2 个可探索站、出口含 open/no_scene/under_construction 三种情况、打卡点、店铺、商品含有链接和无链接两种），所有测试都基于 fixtures，`CONTENT_DIR` 可配置。
- 安全：参数化 SQL、JSON Schema 入参校验、token 只存哈希、HMAC 常量时间比较、管理口令常量时间比较、上传文件魔数校验、分享页 HTML 全量转义、`/go` 只重定向到已存储的 http/https URL、路径参数白名单正则防目录穿越、不记录原始 IP、不在日志中打印 token。
- 秘密不得写进代码或提交到仓库；`server/.env.example` 给出所有环境变量示例（值留空或占位）。`server/var/` 已在 .gitignore 中。

## 交付物
```
server/
  package.json        scripts: start, dev(node --watch), test(node --test)
  .env.example
  src/
    index.js          入口：读取环境变量、启动
    app.js            buildApp(opts) 工厂（测试用 inject）
    config.js
    db.js             建表/迁移（schema_version 表）
    content.js        内容加载、校验、缓存、热重载、contentVersion
    auth.js           访客 token、visitToken（HMAC）、admin 校验
    ratelimit.js      内存限流
    routes/           health, content, exit, visitors, checkins, passport, share, commerce, events, admin
    views/            share.html、go-unavailable.html、admin.html（模板，原生 JS，无外部依赖）
  scripts/
    validate-content.mjs   校验 data/content（CONTENT.md 中所有约束），打印错误并以非 0 退出
  test/
    fixtures/content/...
    *.test.js         覆盖每个接口的正常与异常路径，包括：错误出口提示里带正确出口字母、visitToken 过期/伪造/串站、打卡距离校验、打卡幂等、serial 自增、卡片上传魔数与大小、分享页转义、/go 302 与 UTM 追加、无链接页、admin 403/200、限流 429
```

## 完成标准
1. `cd server && npm install && npm test` 全部通过。
2. `npm start` 后 `curl http://localhost:8787/api/v1/health` 返回 200。
3. `node scripts/validate-content.mjs --dir test/fixtures/content` 通过。
4. 写 `docs/SERVER.md`：如何运行、环境变量、数据库表结构、测试覆盖说明、与契约的偏差（应为无）、已知限制。

最后一条消息请给出：实现清单、测试结果原文摘要（通过/失败数）、偏差与契约问题、你没有完成的部分。
