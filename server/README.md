# 比赛记录和联机房间：Cloudflare Worker + D1 + Durable Objects

一个 Worker 做三件事：`/v1/` 下面是接口，写入 D1；`/v1/rooms` 是联机房间，每个房间是一个 Durable Object；其他地址是游戏网页，直接当静态文件提供。

```
stickman.kapy.bar、stick-man.filda.workers.dev ── Worker stick-man ─┬─ 游戏文件
                                                                    └─ /v1/ ── server/src/index.js ─┬─ D1
                                                                                                    └─ 联机房间 server/src/room.js
toktokfly.github.io ── recorder.js ── 调用 https://stickman.kapy.bar/v1/
stick-man-fork.filda.workers.dev ── Worker stick-man-fork（测试站，代码和 D1 都一样）
```

`recorder.js` 只旁观，不改变战斗。

战斗规则只有一份，在根目录的 `battle.js`：网页用它跑人机对战，联机房间用它跑人人对战。改数值只改这里，部署后两边一起变。金币模式 `economy/` 有自己的一份。

## 地图

`battle.js` 里的 `maps` 每张地图一项。第一张是原来的玩法，没写地图的旧记录和旧网页都算它。

| 设置 | 含义 |
| --- | --- |
| `id` | 存进比赛记录和排行榜的编号，小写字母、数字和 `-`，定了就不要改，也不要删掉有人玩过的地图 |
| `name`、`about` | 给玩家看的英文名字和一句说明 |
| `troops` | 能出哪些兵。AI 只用凑得齐的打法，所以每张地图至少要留一套，有测试检查 |
| `castle`、`repair` | 城堡最多多少血，每秒回多少 |
| `razing` | 某个兵种打城堡的倍数，例如 `{0:.6}` 是 Stickman 只打出 60%。`{}` 是都不变 |
| `prep` | 准备时间最多几秒。战斗总是从第 1800 帧开始，所以超过 30 秒的准备从负的帧数开始 |
| `roads` | 几条路，现在支持 1 或 2 |
| `sight` | 有云时，自己的兵和城堡能看多远（战场长 16）。`null` 是没有云 |
| `ink` | 墨水：`start` 开局几份，`every` 几秒回一份，`most` 最多存几份，出一个兵用一份。AI 的墨水一样多，但在这种地图上最快就是 Steady，再快的档不显示。`null` 是不限 |

兵种数值、伤害、阵型、塔和时间，所有地图共用。新地图要别的不一样的规则时，加一个设置，并给已有的每张地图写上现在的值。改完用旧的和新的 `battle.js` 跑同样的随机对战，确认老地图没变。

- **选地图：** 地图多于一张时，点 Single player 先看到每张地图的图片卡片，点一下就进去；联机由开房的人在 Multiplayer 页面点卡片选，整个房间不变，加入的人自动用同一张。图片是用战场自己的画法现画的，新地图不用另外做图。只有一张时都不显示。
- **旧网页：** 网页连房间时会报上自己认得的地图。房间用的地图它不认得，就请玩家刷新网页，不占座位。
- **自动换新版：** `fresh.js` 在主菜单出现、或回到停在主菜单的网页时，用 ETag 比一比有没有新文件，有就重新载入。最多一分钟查一次，同一个新版只载入一次，嵌在别的网站里时不查。画好的开局军队会清空。
- **记录：** 参数里的 `map` 是那一局的地图设置，例如 `json_extract(s.params, '$.map.id')`。没有这一项的是有地图以前的比赛，算第一张。
- **Two Roads：** 上下两条路，兵只打同一条路上的敌人，两条路共用一座塔。云整场都在，只看得到自己的兵和城堡附近。准备阶段不回墨水，双方都用完就提前开战。
- **画的时候：** 在空白纸上快速往上或往下划一笔是换路，之后的兵都走这条路，直到下次换。墨水不够时画好的兵离开画纸，在下面排队（最多 3 个，多画的换掉最后一个，点一下可以撤掉），有墨水就自己上场。
- **联机的云：** 房间不把云里的兵、对方的兵数和阵型发给网页，所以改网页也看不到。改 `room.js` 的 `picture` 时要留意这一点。
- **排行榜：** 每张地图各有各的榜，靠 `scores.realm` 分开：第一张是 `live`，其他是 `live/地图编号`，测试站是 `网站/地图编号`。不用改表。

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

排行榜用的 `names` 和 `scores` 表在 `0003_scores.sql` 里，也一样。没建它们之前，比赛照常保存，但那段时间的比赛不会上榜。

**部署会覆盖什么。** 部署用 `wrangler.jsonc` 替换 Worker 的代码、文件、绑定和普通变量，后台里手动加的变量和绑定会消失，加密的 secret 会保留。配置里没有写 `routes`，所以后台设的自定义域名 `stickman.kapy.bar` 不受影响。

**出了问题怎么退回。** 在后台打开 `stick-man` 的 **Deployments**，在上一个版本右边的菜单里选 **Rollback**，或者运行 `npx wrangler@4 rollback`。退回不会改动 D1 里的数据。之后还要撤销仓库里的合并，否则下次自动部署又会换上新版本。

**有一条线退不过去：第一次带联机房间的部署。** Cloudflare 不允许退回到加入 Durable Object 类（这里是 `Room`）之前的版本，也会拒绝部署没有这个类的代码。所以不要撤销加入 `server/src/room.js` 的那次合并，也不要从 `wrangler.jsonc` 里删掉 `exports` 和 `durable_objects`。要停用联机，改网页就行，房间的代码留着不用也不花钱。

`wrangler.jsonc` 里的三个设置：

- `ALLOWED_ORIGINS`：允许调用接口的网页。用逗号隔开，要带 `https://`，结尾不带斜杠。游戏换域名时，这里和 `recorder.js` 开头的 `homes` 都要改。
- `LIVE_SITES`：共用正式排行榜的网站。其他网站（比如测试站）各有自己的榜，互不影响。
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

**参数版本是自动的。** 网页把兵种数值、伤害表、阵型、AI 速度等，加上战斗代码和识别代码的摘要一起交上来。任何一项改了，就会成为一个新的 `ruleset`，不用手动改版本号。摘要按整段脚本算，所以只改这段里的说明文字也会产生新版本，但不会漏掉藏在函数里的倍率。联机房间用的是同一份 `battle.js`。

`timeline` 是一个数组，每项开头是帧号（每秒 60 帧）和事件名：

```
[帧, "recruit", 位, 兵种, 编号]      出兵。有两条路的地图多一项：走哪条，0 是上路，1 是下路
[帧, "lost", 位, 兵种, 编号]         阵亡，编号对应出兵时的编号
[帧, "formation", 位, 阵型]          有两条路时每条路各有阵型，下路的多一项 1
[帧, "order", 位, "charge" | "retreat" | "hold"]
[帧, "hammer", 位]                   使用 Hammer & Anvil
[帧, "mine", 位, 等级]               经济模式升级金矿
[帧, "state", [血0, 血1], [各兵种数0, 各兵种数1], [金0, 金1]]   每 2 秒一次，金币只在经济模式有
```

有云的联机比赛里，网页只知道自己看见的，所以记录里对方的兵和阵亡可能不全，以对方那一份为准。人机的记录是全的。提前开战时，帧号直接跳到 1620（倒数 3 秒），所以有墨水的地图 `seconds` 会比 `frames` 除以 60 短。

玩家战斗中只画图，冲锋和阵型由游戏自动下令，所以人这一方的 `order` 和 `formation` 不是玩家的选择。参数里有 `autoOrders` 的是这种比赛，没有的是以前有按钮时的比赛：

```sql
SELECT m.*, json_extract(s.params, '$.autoOrders') IS NOT NULL AS auto_orders
FROM matches m JOIN rulesets s ON s.hash = m.ruleset;
```

参数里的 `bonus` 为 `members` 时，阵型的攻击、减伤和射程只给组成阵型的兵种，速度给全军；没有这一项的是以前全军都有加成时的比赛。联机搬进自己的房间以前，人人对战由外部服务器结算，全军都有加成，不管参数里怎么写。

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

玩家名字存在 `names` 表，见下面的排行榜一节。

不记录：浏览器指纹、完整的 User-Agent、Teach 里的示例、`?samples=1` 的画图本。

## 联机房间

一个房间是一个 Durable Object，名字就是 6 位房间号，代码在 `server/src/room.js`。战斗在房间里跑，用的是和人机对战同一份 `battle.js`，冲锋和阵型由房间给两边自动下令。网页只告诉房间“出哪种兵”，画留在自己这边。刷新网页回来后，自己先前的兵会显示成标准样子，那之前的画也不在比赛记录里。

网页用 WebSocket 连着房间，开战后房间每 0.15 秒把战场发给两边一次。有些网络（比如学校的过滤网关）不放行 WebSocket，网页连不上两次后就改成每秒问几次，同一个地址、普通请求。

| 发生了什么 | 会怎样 |
| --- | --- |
| 断网、切到别的应用、刷新网页 | 战斗继续，1 分钟内回来就接着打，没送到的那个兵会补送 |
| 走开超过 1 分钟 | 房间关闭，两边都算中途离开 |
| 点 Leave room | 开打前客人离开会空出位置，其他情况房间关闭 |
| 还没开打，30 分钟没有动静 | 房间关闭 |
| 开战中部署了新版本 | 房间最多等 5 分钟再换代码，一局最长 3 分半。万一中途重启，从最近一次存档（不超过 5 秒前）接着打 |

- **存什么：** 房间只存当前这局和每回合的结果，不进 D1。关闭后结果留 24 小时，给晚到的比赛记录核对，然后全部删掉。没打完过一局的房间立刻删掉。
- **陌生人：** 房间号约有 10 亿种，每个 IP 每分钟最多创建、加入或重连 40 次。满两人后别人进不来。座位凭网页自己生成的随机钥匙认人，钥匙不会给对方看到。
- **正式站和测试站：** 每个 Worker 有自己的一套房间，互相看不到。`toktokfly.github.io` 上的游戏用正式站的房间。
- **用量：** 一局最长 210 秒，算 27 GB-s。免费计划每天有 13,000 GB-s，约够 480 局，另外每天 10 万次请求和 10 万行写入也差不多够这么多。用完后当天开不了房间，不会扣钱，人机对战不受影响，UTC 零点恢复。付费计划每月含 40 万 GB-s，约 1.4 万局，超出后每百万 GB-s 12.5 美元，约合每 1000 局 0.34 美元。等人的房间会休眠，不算时间。走普通请求的玩家每人每局约 900 次请求，所以全是这种玩家时，免费计划每天只够约 50 局。

## 人人对战怎么对成一场

两个浏览器各交一份。房间码和回合相同、位置不同、结束时间相差 10 分钟以内的，归到同一个 `match_id`。两份都原样保留，由 `matches` 视图比较：

- `agreed`：都打完，胜负、血量和帧数一致
- `partial`：至少一方中途离开，采用打完那一方的结果
- `conflict`：都打完但对不上，`winner` 为空，分析时应排除
- `single`：只收到一份。人机对战总是这样

## 排行榜

每张地图两个榜：人机（`solo`）和联机（`duel`）。金币模式不上榜。

- **谁能上榜：** 摧毁了对方城堡的一局。时间到才赢、输了、平局和中途离开都不算。联机要两边都交上记录并且一致，还要和房间自己记下的结果一致，杀敌数也以房间为准。同一个浏览器自己打自己不算。
- **怎么排：** 杀敌多的在前；一样多，开战后用时短的在前；再一样，先打出来的在前。每人只占一个位置，用自己最好的一局；本地榜用在这个城市里最好的一局，所以出门打出更好的成绩也不会从家里的榜上消失。
- **本地还是全网：** 同一个城市有 3 个人以上（含 3 个，包括自己）就排本地，否则排全网。城市是打那一局时 Cloudflare 按连接估算的。
- **新纪录：** 只有超过榜上所有人和自己以前的成绩，并且榜上还有别人时才显示。

规则都在 `server/src/scores.js` 开头的 `ranking` 里。`scores` 表存了每一局的杀敌数和用时，所以换规则不用重打。

**换排名规则。** 改 `ranking`，部署，再运行一次下面的语句重选每个人的最好成绩，`ORDER BY` 要和 `ranking.order` 一致：

```sql
UPDATE scores SET best = (report_id = (
  SELECT s.report_id FROM scores s
  WHERE s.player_id = scores.player_id AND s.realm = scores.realm AND s.board = scores.board AND s.counted = 1
  ORDER BY s.kills DESC, s.frames, s.ended_at LIMIT 1)),
best_local = (report_id = (
  SELECT s.report_id FROM scores s
  WHERE s.player_id = scores.player_id AND s.realm = scores.realm AND s.board = scores.board AND s.counted = 1
    AND s.country IS scores.country AND s.region IS scores.region AND s.city IS scores.city
  ORDER BY s.kills DESC, s.frames, s.ended_at LIMIT 1));
```

**名字。** 最长 32 个字母或 16 个汉字，不能有网址、`@`、超过 4 个数字和 `server/src/names.js` 里的词。词表挡不住所有难听的名字。看到了就这样去掉，那个人的成绩还在，只是不显示名字：

```sql
UPDATE names SET name = NULL WHERE name = '要去掉的名字';
```

加上 `listed = 0` 就整个人都不上榜。玩家也可以自己在排行榜页面选择不上榜。

**去掉一局可疑的成绩：** 先 `UPDATE scores SET counted = 0, best = 0, best_local = 0 WHERE report_id = '…'`，再运行上面重选最好成绩的语句。

| 接口 | 用途 |
| --- | --- |
| `GET /v1/place` | 访问者自己的国家、地区和城市，用来起默认名字 |
| `PUT /v1/name` | `{name, listed}`，两项都可以省略。名字不合适时回 422 |
| `GET /v1/scores/<比赛编号>` | 自己这一局的名次、前后各两名、离前一名差多少 |
| `GET /v1/boards/<solo 或 duel>/<city 或 world>?map=<地图编号>` | 一张地图的前 20 名和自己的名次，不写地图就是第一张 |

接口只返回名字、杀敌数、用时、难度和名次，不返回编号、IP 或别人的城市。

战绩图片和短视频全部在玩家的浏览器里做（`film.js`），不经过服务器。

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
- **比赛内容可以伪造。** 战斗在浏览器里算，懂技术的人能直接提交一份假报告。排行榜只查数字对不对得上：用时不能比真实时间快，敌军数量不能超过 AI 的出兵速度（改 `aiPaces` 时 `scores.js` 里的 `paces` 也要改，有测试会提醒），每个兵都要有一张画，同一个兵不能死两次。这能挡住随手改数字的人，挡不住照着规则编一整场的人。记录里有每个兵的出场时间和阵型，真出现可疑的第一名时，可以用同一版战斗代码在本地重放核对（AI 出什么兵是随机的，要按记录里的来）。
- **联机的胜负伪造不了，画可以。** 战斗在房间里算，网页交上来的结果和房间不一致就不上榜。但房间只收到“出哪种兵”，看不到画，所以有人可以写程序直接出兵，只是不能快过平均每秒一个。一个人用两台设备自己打自己也挡不住。
- **随机编号跟着浏览器走。** 清除网站数据或换设备就会变成新玩家。
- **限流挡不住决心刷量的人。** 每个玩家每 24 小时最多 200 份比赛、2000 张练习的画，每个 IP 每分钟 60 次请求，但计数是近似的。额度用完时只是记录暂停，游戏照常能玩，没送出的记录会留在浏览器里等下次。

## 免费计划够用多久

2026 年 12 月的免费额度是 D1 每天写 10 万行、每库 500 MB，Worker 每天 10 万次请求。一份报告约写 8 行（表加索引，以及日后清除 IP），每天大约能存 1.2 万份。先到顶的多半是空间：按每份 20 到 50 KB 估计，500 MB 能放 1 万到 2.5 万份。快满时可以删掉旧画：

```sql
UPDATE reports SET drawings = '[]' WHERE received_at < (unixepoch() - 90 * 86400) * 1000;
```

联机的用量见上面“联机房间”一节。

来源：[D1 限制](https://developers.cloudflare.com/d1/platform/limits/)、[D1 价格](https://developers.cloudflare.com/d1/platform/pricing/)、[Workers 限制](https://developers.cloudflare.com/workers/platform/limits/)、[请求的地理字段](https://developers.cloudflare.com/workers/runtime-apis/request/)、[IP 定位](https://developers.cloudflare.com/support/network/configuring-ip-geolocation/)、[Durable Objects 价格](https://developers.cloudflare.com/durable-objects/platform/pricing/)、[退回的限制](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)、[代码更新时的房间](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/)

## 以后的功能

- **按位置匹配玩家：** 读 `country`、`latitude`、`longitude`，不要读 `ip`。

加功能时新增 `server/migrations/0004_*.sql`，不要改已经执行过的迁移文件。

## 本地测试

```sh
npx wrangler@4 d1 migrations apply stickman --local
npx wrangler@4 dev --test-scheduled --var ROOM_SPEED:20
# 另开一个终端
node --test server/test/maps.test.mjs server/test/archer.test.mjs   # 这两个不用开 Worker
node --test server/test/api.test.mjs
node --test server/test/rooms.test.mjs
```

`ROOM_SPEED` 让联机战斗快 20 倍，只在测试时用，不要写进 `wrangler.jsonc`。
