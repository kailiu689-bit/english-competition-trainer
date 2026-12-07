# 英语训练场

本仓库是英语竞赛训练器的开发测试版。包括趣味单词比拼和英语综合能力比拼，答题记录保存在本机浏览器。试题比例及教材范围仍需对照正式基准核验。试用题库的数量显示在首页。

```sh
npm ci
npm run build
npm run preview
```

运行浏览器测试前执行 `npx playwright install chromium webkit`。然后执行 `npm test`。

访问锁用于本机界面防误操作。题库和媒体是公开静态资源。训练记录、设置和备份不上传。离线使用前，请联网首次打开页面并等待离线准备完成。

素材来源见 [MEDIA.md](MEDIA.md)。
