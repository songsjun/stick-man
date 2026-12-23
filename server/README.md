# 比赛记录：Cloudflare Worker + D1

一个 Worker 做两件事：`/v1/` 下面是接口，写入 D1；其他地址是游戏网页，直接当静态文件提供。

```
stickman.kapy.bar、stick-man.filda.workers.dev ── Worker stick-man ─┬─ 游戏文件
                                                                    └─ /v1/ ── server/src/index.js ── D1
toktokfly.github.io ── recorder.js ── 调用 https://stickman.kapy.bar/v1/
stick-man-fork.filda.workers.dev ── Worker stick-man-fork（测试站，代码和 D1 都一样）
```

`recorder.js` 只旁观，不改变战斗。联机对战仍走原来的服务器，这里没有改动。

## 部署

配置是仓库根目录的 `wrangler.jsonc`，命令都在根目录运行，需要 Node.js 22.19 以上。如果 Cloudflare 后台把 `stick-man` 连到了这个仓库，合并到它的生产分支就会自动部署，不用敲命令。

1. 登录：`npx wrangler@4 login`，选 D1 数据库 `stickman` 和 Worker `stick-man` 所在的账号
2. 建表：`npx wrangler@4 d1 migrations apply stickman --remote`
3. 部署：`npx wrangler@4 deploy`
4. 检查：打开 `https://stickman.kapy.bar/`、`/economy/` 和 `/v1/health`，最后一个应看到 `{"ok":true}`

### 正式站和测试站

两个 Worker 用同一份 `wrangler.jsonc`，后台 **Settings > Build** 里只有这几项不同：

| | 正式站 | 测试站 |
| --- | --- | --- |
| Worker | `stick-man` | `stick-man-fork` |
| 仓库 | `toktokfly/stick-man` | `songsjun/stick-man` |
| 分支 | `gh-pages` | 要测试的分支 |
| 根目录 | 仓库根目录 | 仓库根目录 |
| 构建命令 | 留空 | 留空 |
| 部署命令 | `npx wrangler deploy` | `npx wrangler deploy --name stick-man-fork` |
| 预览命令 | 保持默认 | `npx wrangler deploy --name stick-man-fork` |

测试站漏写 `--name` 也能部署，因为 Cloudflare 会自动换成后台里的名字，但它可能会在 fork 上开一个改名的 PR，不要合并。

预览命令也写成部署后，fork 的任何分支一推送就会替换测试站，最后推送的那个生效。正式站的预览命令不要这样改。

两边的比赛写进同一个 D1，用 `reports.site` 区分。清掉测试记录：

```sql
DELETE FROM reports WHERE site = 'stick-man-fork.filda.workers.dev';
```

### 注意

**表已经在后台的 Console 里手动建过，当时还没有 `site` 这一列。** 要在 Console 里补一次，只运行一次：

```sql
ALTER TABLE reports ADD COLUMN site TEXT;
```

没补之前 `/v1/health` 会报错，比赛也存不进去，会留在玩家的浏览器里等下次。Wrangler 不知道手动建过表，仍会把 `0001_init.sql` 列为未执行。它的语句都带 `IF NOT EXISTS`，补过列之后运行第 2 步不会改动已有的表和数据，只是补上执行记录。

练习用的 `practice` 表在 `0002_practice.sql` 里，同样带 `IF NOT EXISTS`，可以整段贴进 Console 运行。没建它之前，`/v1/health` 和比赛记录照常，练习的画留在玩家的浏览器里等下次。

**部署会覆盖什么。** 部署用 `wrangler.jsonc` 替换 Worker 的代码、文件、绑定和普通变量，后台里手动加的变量和绑定会消失，加密的 secret 会保留。配置里没有写 `routes`，所以后台设的自定义域名 `stickman.kapy.bar` 不受影响。

**出了问题怎么退回。** 在后台打开 `stick-man` 的 **Deployments**，在上一个版本右边的菜单里选 **Rollback**，或者运行 `npx wrangler@4 rollback`。退回不会改动 D1 里的数据。之后还要撤销仓库里的合并，否则下次自动部署又会换上新版本。

`wrangler.jsonc` 里的两个设置：

- `ALLOWED_ORIGINS`：允许调用接口的网页。用逗号隔开，要带 `https://`，结尾不带斜杠。游戏换域名时，这里和 `recorder.js` 开头的 `homes` 都要改。
- `IP_DAYS`：原始 IP 保留几天，默认 30。填 0 就一直保留。地理位置和比赛记录不受影响。

改完要重新部署。

`.assetsignore` 列出不对外提供的文件，比如 `server/`。新加的游戏文件不用登记。

接口连不上时游戏照常能玩，没送出的记录留在玩家的浏览器里，下次再送。把 `recorder.js` 里的 `homes` 改成空的 `[]` 就会关掉记录：不发请求，也不显示提示。在其他地址打开游戏，比如预览版或 fork，也不会记录。

## 记录了什么

每个浏览器每场比赛交一份 `reports`：

| 内容 | 字段 |
| --- | --- |
| 结果 | `ended`（打完或中途离开）、`winner`、`hp0/1`、`recruits0/1`、`frames`、`seconds` |
| 过程 | `timeline` |
| 画图 | `drawings`，包括被拒绝的画 |
| 当时的参数 | `ruleset`，指向 `rulesets.params` |
| 玩家 | `player_id`，浏览器里存的随机编号 |
| 设备 | `browser`、`os`、`device`、`pen`（手指、鼠标、触控笔或键盘）、`view_w/h` |
| 网站 | `site`，在哪个地址玩的 |
| 连接 | `ip`、`country`、`region`、`city`、`latitude`、`longitude` |

0 号位是房主，或人机对战里的人。1 号位是客人，或 AI。

**参数版本是自动的。** 网页把兵种数值、伤害表、阵型、AI 速度等，加上战斗代码和识别代码的摘要一起交上来。任何一项改了，就会成为一个新的 `ruleset`，不用手动改版本号。摘要按整段脚本算，所以只改这段里的说明文字也会产生新版本，但不会漏掉藏在函数里的倍率。联机的规则由原来的服务器执行，这里记的是网页上的那份，两边不同步时会不准。

`timeline` 是一个数组，每项开头是帧号（每秒 60 帧）和事件名：

```
[帧, "recruit", 位, 兵种, 编号]      出兵
[帧, "lost", 位, 兵种, 编号]         阵亡，编号对应出兵时的编号
[帧, "formation", 位, 阵型]
[帧, "order", 位, "charge" | "retreat" | "hold"]
[帧, "hammer", 位]                   使用 Hammer & Anvil
[帧, "mine", 位, 等级]               经济模式升级金矿
[帧, "state", [血0, 血1], [各兵种数0, 各兵种数1], [金0, 金1]]   每 2 秒一次，金币只在经济模式有
```

玩家战斗中只画图，冲锋和阵型由游戏自动下令，所以人这一方的 `order` 和 `formation` 不是玩家的选择。参数里有 `autoOrders` 的是这种比赛，没有的是以前有按钮时的比赛：

```sql
SELECT m.*, json_extract(s.params, '$.autoOrders') IS NOT NULL AS auto_orders
FROM matches m JOIN rulesets s ON s.hash = m.ruleset;
```

参数里的 `bonus` 为 `members` 时，阵型的攻击、减伤和射程只给组成阵型的兵种，速度给全军；没有这一项的是以前全军都有加成时的比赛。人人对战由外部服务器结算，仍是全军都有。

`drawings` 每张画一项：`lines`（笔画坐标）、`read`（识别成哪种兵，-1 是没认出）、`used`（实际出的兵）、`tries`（同一张画提交了几次）、`ms`（从落笔到提交）、`error`、`color`、`frame`。

练习页的画存在单独的 `practice` 表，每张完成的画一行，不算比赛，也不进 `matches` 视图。它比比赛里的画多一个 `meant`，就是玩家本来要画的兵，所以能直接算认对的比例。

| 内容 | 字段 |
| --- | --- |
| 要画的和认成的 | `meant`、`read`（-1 是没认出）、`uncertain`、`error` |
| 过程 | `tries`（停顿后看了几次）、`ms`（从落笔到出结果，中途离开过就为空）、`guide`（纸上有没有虚线示例） |
| 画 | `lines`（笔画坐标） |
| 设备 | `pen`、`view_w/h` |
| 识别代码 | `reader`，和 `rulesets.params` 里的 `readerCode` 相同 |
| 来源 | `player_id`、`site`。不记 IP 和位置 |

不记录：浏览器指纹、完整的 User-Agent、Teach 里的示例、`?samples=1` 的画图本。

## 人人对战怎么对成一场

两个浏览器各交一份。房间码和回合相同、位置不同、结束时间相差 10 分钟以内的，归到同一个 `match_id`。两份都原样保留，由 `matches` 视图比较：

- `agreed`：都打完，胜负、血量和帧数一致
- `partial`：至少一方中途离开，采用打完那一方的结果
- `conflict`：都打完但对不上，`winner` 为空，分析时应排除
- `single`：只收到一份。人机对战总是这样

## 分析用的查询

用 `npx wrangler@4 d1 execute stickman --remote --command "..."` 运行。

```sql
-- 各参数版本、各难度下，人对 AI 的胜率和时长
SELECT ruleset, difficulty, COUNT(*) AS n, ROUND(AVG(winner = 0), 2) AS win_rate, ROUND(AVG(frames) / 60) AS seconds
FROM matches WHERE mode = 'solo' AND finished GROUP BY ruleset, difficulty;

-- 每种兵画多久、要提交几次。-1 是最后也没被接受的画
SELECT json_extract(d.value, '$.used') AS kind, COUNT(*) AS n,
  ROUND(AVG(json_extract(d.value, '$.ms')) / 1000.0, 1) AS draw_seconds,
  ROUND(AVG(json_extract(d.value, '$.tries')), 1) AS tries
FROM reports, json_each(drawings) d GROUP BY kind;

-- 每种兵平均活多久
WITH e AS (
  SELECT r.id, json_extract(t.value, '$[0]') AS f, json_extract(t.value, '$[1]') AS what,
    json_extract(t.value, '$[3]') AS kind, json_extract(t.value, '$[4]') AS unit
  FROM reports r, json_each(r.timeline) t WHERE r.ended = 'finished'
)
SELECT a.kind, COUNT(*) AS n, ROUND(AVG(l.f - a.f) / 60.0, 1) AS life_seconds, SUM(l.f IS NULL) AS survived
FROM e a LEFT JOIN e l ON l.id = a.id AND l.unit = a.unit AND l.what = 'lost'
WHERE a.what = 'recruit' GROUP BY a.kind;
```

```sql
-- 练习：各版本识别代码下，每种兵认对的比例和画的时间
SELECT reader, meant, COUNT(*) AS n, ROUND(AVG(read = meant), 2) AS right_rate, SUM(read = -1) AS not_read,
  ROUND(AVG(CASE WHEN read = meant THEN ms END) / 1000.0, 1) AS seconds
FROM practice GROUP BY reader, meant;
```

兵种编号：0 Stickman、1 Spearman、2 Swordsman、3 Shieldmaid、4 Archer、5 Legionary、6 Hoplite。人人对战有两份报告，按 `reports` 统计时要避免重复计数。

## 能信到什么程度

- **IP 和位置**由 Worker 从连接上读取，网页说了不算，接口也从不返回。但它不等于身份：同一家庭、学校或手机网络的人会共用 IP，VPN 会换掉 IP 和位置。所以适合当线索，不适合单凭 IP 封人。
- **位置是估算。** Cloudflare 自己说明 IP 定位只是估计，不保证准确，字段也可能为空。经纬度只存到 0.1 度。
- **比赛内容可以伪造。** 战斗在浏览器里算，懂技术的人能直接提交一份假报告。用来调参数问题不大，用来排名不行。做地区榜单前，要先有服务器能核实的结果，比如只计入 `agreed` 的人人对战，或由服务器重放人机对战（AI 和战斗没有随机数，理论上可以重放）。
- **随机编号跟着浏览器走。** 清除网站数据或换设备就会变成新玩家。
- **限流挡不住决心刷量的人。** 每个玩家每 24 小时最多 200 份比赛、2000 张练习的画，每个 IP 每分钟 60 次请求，但计数是近似的。额度用完时只是记录暂停，游戏照常能玩，没送出的记录会留在浏览器里等下次。

## 免费计划够用多久

2026 年 12 月的免费额度是 D1 每天写 10 万行、每库 500 MB，Worker 每天 10 万次请求。一份报告约写 8 行（表加索引，以及日后清除 IP），每天大约能存 1.2 万份。先到顶的多半是空间：按每份 20 到 50 KB 估计，500 MB 能放 1 万到 2.5 万份。快满时可以删掉旧画：

```sql
UPDATE reports SET drawings = '[]' WHERE received_at < (unixepoch() - 90 * 86400) * 1000;
```

联机状态不适合放进 D1：现有代码每次收到回复后隔 180 毫秒再问一次，一局最长 210 秒，两个人最多约 2300 次请求，每天 10 万次只够约 43 局。以后要自己做联机服务器，适合用 Durable Objects 加 WebSocket，对局结束再写 D1。

来源：[D1 限制](https://developers.cloudflare.com/d1/platform/limits/)、[D1 价格](https://developers.cloudflare.com/d1/platform/pricing/)、[Workers 限制](https://developers.cloudflare.com/workers/platform/limits/)、[请求的地理字段](https://developers.cloudflare.com/workers/runtime-apis/request/)、[IP 定位](https://developers.cloudflare.com/support/network/configuring-ip-geolocation/)、[Durable Objects 价格](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## 以后的功能

- **按位置匹配玩家：** 读 `country`、`latitude`、`longitude`，不要读 `ip`。
- **地区榜单：** 按 `country`、`region` 汇总，到时加索引。

加功能时新增 `server/migrations/0003_*.sql`，不要改已经执行过的迁移文件。

## 本地测试

```sh
npx wrangler@4 d1 migrations apply stickman --local
npx wrangler@4 dev --test-scheduled
# 另开一个终端
node --test server/test/api.test.mjs
```
