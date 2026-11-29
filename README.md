# moker-hud

Claude Code 和 Antigravity CLI 的状态栏：用量和重置时间一眼看清，精确到 1%。

![moker-hud 演示：一个 5 小时窗口里，用量条增长、重置时间线缩短，超速时徽章变红](docs/demo.gif)

上面的粗条是用量，下面的细线是距离重置的剩余时间。用量伸到了细线上方，就是用得比时间走得快。细线分了段：5H 每段 1 小时，7D 每段 1 天，数剩下几段就知道还剩多久。

超速时徽章会变红，并告诉你按目前的速度多久用完。TMP 方块的颜色是提示缓存的热度，最下面的横线里是本次会话的花费、token 总消耗和输出速度。

想自己拖动试试，打开[在线演示](https://mokeryes.github.io/moker-hud/)。

## 安装

把这句话发给你的 agent：

```
按照 https://github.com/mokeryes/moker-hud/blob/main/INSTALL.md 安装 moker-hud
```

## 许可证

代码 [MIT](LICENSE)，字体 [OFL 1.1](font/OFL.txt)。
