# 英语训练场

这是英语竞赛训练器的首批正式版，收录 550 道题。A、B 模拟分别采用 35 题和 20 题，各限时 600 秒。训练记录保存在本机。公开页面的两赛项只从 `content/approved.json` 中抽取有审核记录且已启用的题。库存不满足固定子型数量时页面会说明缺项。

## 构建和验证

```sh
npm ci
npm run audit
npm run build
npx playwright install chromium webkit
npm test
```

生产构建在 `dist`。更新 GitHub Pages 时保留 `assets/` 内已发布的带哈希文件，供仍持有旧入口页面的浏览器加载。浏览器测试会另建 `dist-verification`，只在本机加载可答题样例。样例用来测试交互、判分和素材，独立于已审核题库和正式成绩。

审核后增补题目时，把脱敏题目和审核引用纳入 `content/approved.json`，把合法素材放在 `public/media`，检查模式、答案、资源引用和重复情况。用稳定题目 ID 和版本号保留历史答卷。生产构建前先运行题库校验。家庭记录、原始私人资料和备份留在本机。

访问锁用于本机界面防误操作。首次联网打开后等待「离线可用」，已启动的模拟可断网续答。备份只导出已提交记录、错题及非秘密设置，导入先预检再按 ID 合并。

素材来源见 [MEDIA.md](MEDIA.md)。
