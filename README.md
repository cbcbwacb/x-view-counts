# X 浏览量

一个 Chrome 扩展，把浏览量显示在 X（Twitter）网页的帖子操作栏里。刷首页、看搜索结果或浏览个人主页时，可以直接看数字。鼠标悬停可查看完整浏览量。

[前往 GitHub Releases 下载](https://github.com/cbcbwacb/x-view-counts/releases/latest)

## 安装

1. 在 Releases 的 **Assets** 中下载 `x-view-counts-v1.1.0.zip`，解压到一个方便保留的位置。
2. 打开 Chrome，在地址栏输入 `chrome://extensions`。
3. 打开右上角的「开发者模式」，点击「加载已解压的扩展程序」。
4. 选择解压后的 `x-view-counts` 文件夹。该文件夹中应直接包含 `manifest.json`。
5. 刷新 X 网页。浏览量会显示在点赞附近。

也可以下载或克隆本仓库，然后选择仓库里的 `x-view-counts` 子文件夹。[Chrome 官方安装说明](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

## 显示效果

- 评论、转发、点赞和浏览量依次排列，浏览量图标跟随 X 原有按钮的颜色。
- 帖子栏较窄时，Grok、书签和分享会换到第二行。
- X 已经显示浏览量时会保留网站原有的数字。网页没有收到某条帖子的浏览量时，该帖会留空。

## 更新或停用

- **更新**：解压新版 ZIP，把文件覆盖到 Chrome 正在使用的 `x-view-counts` 文件夹。在 `chrome://extensions` 点击该扩展的「重新加载」，再刷新 X。
- **停用**：在 `chrome://extensions` 关闭「X 浏览量」的开关，然后刷新 X。

## 数据与权限

扩展只在 `x.com` 和 `twitter.com` 运行，读取 X 网页收到的浏览量。显示过程在本机完成，扩展不发起额外网络请求。

如果刷新后仍未出现数字，可以[提交 Issue](https://github.com/cbcbwacb/x-view-counts/issues)，说明 Chrome 版本、X 页面类型和遇到的问题。

X 网页数据格式参考 [X View Counts Back](https://github.com/SamuelZ12/x-view-counts-back) 和 [X 网页架构说明](https://blog.x.com/en/engineering/rebuilding-the-global-town-square-from-scratch)。
