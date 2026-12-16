# Muse Dash（干净版）

一个个人生活看板：任务三视图（清单 / 看板 / 分类）、倒数日、天气动画与七日预报、月/周/日历（农历、节日、调休）、影视片单与评分，外加一个可以养鱼的水族馆小游戏。

这是从作者自用的动态版整理出的**干净版代码包**：界面与交互代码保留，数据全部换成虚构示例。

## 隐私说明

本仓库**不含任何真实个人数据**：没有真实姓名、邮箱、电话、银行卡信息、地址、医院或考试信息、真实任务/日程/记账金额，也没有定位坐标。页面里的数据都是编造的示例（见 `sample-data.json` 和 `index.html` 里的 `dash-data` JSON）。标题中的「甜筒」是作者的公开昵称。

原版内嵌的 31 张 Unsplash 风景壁纸已移除以减小体积，壁纸数组留空，来源链接保留在 `index.html` 的注释里，可自行填回图片 URL 或 data URI；为空时页面用纯色背景。

## 如何本地打开

直接用浏览器打开 `index.html` 即可，不需要服务器。天气会尝试从 Open-Meteo 拉取示例城市坐标的预报，拉不到就用内嵌的示例预报。

水族馆在 `aquarium/index.html`，同样直接打开；存档存在浏览器 localStorage 里，初始为空档。

## 改数据

- Dash 的数据在 `index.html` 里 `<script type="application/json" id="dash-data">` 那块 JSON，字段结构见 `sample-data.json`。任务 status 取 `needs_you / in_progress / watching / waiting / done`。
- 城市与天气坐标在页面代码里搜 `示例城市` 和 `latitude=` 修改。

## 数据层说明

作者自用的是服务端动态版：任务状态、设置、日程、片单、农场/水族馆存档和记账都存在服务端数据库里，由定时任务每日刷新天气、日程和片单，记账每晚汇总银行短信。本仓库只含前端与规格说明，动态版的接口与数据表见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，那是规格说明，不是可直接运行的后端代码。
