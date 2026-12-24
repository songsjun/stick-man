# 游戏平台的上传包

```sh
node portals/build.mjs --name "One-Line Legion"
```

在 `portals/dist/` 里生成四个 ZIP：itch.io、Newgrounds、CrazyGames、GameDistribution。只读取游戏自己的文件，不改它们，所以正式站不受影响。

- **四个包都一样：** 只有人机对战和练习。没有联机、排行榜和比赛记录，不联系你的服务器，文字全是英文。
- **itch：** 多一个保存战绩图片和视频的按钮，图上没有网址。
- **CrazyGames：** 保留它的 SDK（加载、游戏时间、静音）。别的包都去掉了。
- **GameDistribution：** 多了它的广告代码。先在它的后台添加游戏，拿到编号，再加上 `--gd-id 编号` 重新生成。

每处改动都要在原文里刚好找到一次。游戏改版后找不到时，脚本会停下并说出是哪一处，改好 `build.mjs` 里对应的那条再跑。
