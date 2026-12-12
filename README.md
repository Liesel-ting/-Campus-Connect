# 校讯通 · Campus Connect

校讯通是一个面向在校大学生的活动发现与日程管理网页。它把校园通知和校外竞赛放到同一个活动库，按学生的专业、兴趣与职业方向生成个性化推荐。

## 功能

- 浏览校内活动和校外竞赛，查看报名时间、活动地点和官方通知。
- 保存个人档案后生成推荐。打开首页时，活动库有更新就会重新生成推荐。
- 接入 DeepSeek 后，可为推荐活动排序、补充主题标签并生成推荐理由。
- 收藏感兴趣的活动，把活动加入近期日程，或在日程详情中取消日程。

档案、收藏、日程和最近一次推荐保存在当前浏览器。推荐结果展示在网页上。参赛资格与报名以主办方通知为准。

## 本地运行

安装 Node.js 22.13 或更新版本，推荐使用 Node.js 24 LTS。项目使用 Node 内置模块，无需安装 npm 依赖。

```bash
node server.js
```

访问 [http://127.0.0.1:3210/](http://127.0.0.1:3210/)。Windows 也可以双击 `start.bat`。首次运行会创建本地 `data/` 目录，并使用内置演示活动。打开「个人档案」，填好后保存即可查看演示推荐。

## 接入 DeepSeek

1. 复制 `config.example.json`，把副本命名为 `config.json`。
2. 在 `config.json` 的 `llm.apiKey` 中填入自己的 DeepSeek API Key。
3. 在网页打开「个人档案」并重新保存，触发推荐。

未填写密钥时使用本地模拟推荐。开启 DeepSeek 后，Node 后端向模型服务发送当前推荐所需的档案字段、候选活动和反馈。可使用演示档案试用。提交到 GitHub 时保留空密钥的 `config.example.json`。

## 接入真实活动库

如已有项目配套的活动采集 SQLite 库，可在本地新建 `data/connect-catalog.json`，将 `sqlitePath` 指向数据库文件。也可以通过环境变量 `CAMPUS_SQLITE_PATH` 指定路径。用 `CAMPUS_DATA_MODE=demo` 可临时切回演示数据。

```json
{
  "sqlitePath": "./campus-auto.sqlite3"
}
```

上面的相对路径以项目根目录为基准。网页只读加载已发布的活动，支持珠海科技学院主站、校团委、教务处、就业网，以及牛客和 AtCoder 的活动记录。需要配套采集任务向数据库持续写入新活动。只有演示数据的读者也可以直接运行页面。

## 目录结构

- `public/` 包含网页、样式与交互。
- `server.js` 启动本地服务并提供网页与接口。
- `connect-catalog.js` 读取活动库，`connect-data.js` 提供内置演示活动。
- `connect-api.js` 处理模拟推荐与 DeepSeek 推荐。
- `config.example.json` 是可提交的配置模板，`start.bat` 是 Windows 启动脚本。
