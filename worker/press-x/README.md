# 热点 · 国际社交平台

国际版默认提供 X 与 Instagram 的官网入口。点击链接会打开官方页面，可能需要登录。只有在授权表单里手动提交后，小手机才会请求对应的内容。表单提交后清空，收起时丢弃本次结果。授权查询不会自动刷新，也不转发角色资料或写入聊天、记忆与新闻快照。

## X 全球趋势

这里提供独立的 Cloudflare Worker 示例，项目不会自动部署。使用前先确认 [X 趋势 API](https://docs.x.com/x-api/trends/get-trends-by-woeid) 的访问权限及费用。

1. 在自己的 Cloudflare 账号新建独立 Worker，粘贴同目录的 `index.js`，使用当前兼容日期。无需绑定数据库和主代理。
2. 添加文本环境变量 `ALLOWED_ORIGIN`，填小手机站点的 HTTPS 来源，如 `https://example.org`，不带路径或末尾斜杠。选用自己信任的独立站点来源。
3. 在 Worker 的加密变量中设置 `X_BEARER_TOKEN`（X 开发者令牌）和 `PRESS_ACCESS_KEY`（用密码管理器独立随机生成的 32 至 128 位口令，仅用大小写字母、数字、下划线和短横线）。两者不能相同。避免在日志中收集请求头，根据个人配额限制请求频率。
4. 部署后打开「热点 → 国际 → X → 授权查询」，仅填写自己的 Worker 地址和专用口令。不要把 X 开发者令牌填入网页，也不要使用他人的服务地址。

每次提交只请求一次全球趋势，最多返回 10 项。仅服务端保存 X 开发者令牌。口令泄漏后需更换 Worker 的 `PRESS_ACCESS_KEY`。

## Instagram 话题热门帖

按 [Meta 话题查询文档](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/hashtag-search) 获取已授权的专业账号 ID 和访问令牌。需要相应公开内容权限。填写单个标签后，浏览器直接向 Meta 查询标签 ID 和该标签的热门公开帖子，每次最多展示 10 条。平台限制每个专业账号在滚动 7 天内查询 30 个不同话题。此入口提供指定话题的热门内容，独立于「ins」中的虚拟动态。
