# NBA2K队友搜索器

一款专为NBA2K玩家设计的组队微信小程序，帮助玩家快速找到合适的队友进行游戏。项目采用现代化微服务架构，提供稳定可靠的游戏社交体验。

## 🏀 项目特色

- **智能匹配**：基于位置、风格、声望等多维度智能匹配队友
- **多模式支持**：支持Park 3v3、Rec 5v5、Pro-Am等多种游戏模式
- **实时聊天**：基于WebSocket的实时消息系统，支持文字、语音、图片
- **房间管理**：创建和管理游戏房间，支持房间设置和成员管理
- **暗色主题**：专为游戏玩家设计的暗色系UI界面
- **微服务架构**：高可用、可扩展的后端架构，支持水平扩展
- **完整监控**：集成Prometheus和Grafana监控系统
- **自动化部署**：支持Docker容器化部署和CI/CD流程

## 🎮 支持的游戏模式

### Park模式 (3v3)
- 街头篮球风格
- 快节奏对战
- 位置：PG、SG、SF/PF、C

### Rec Center (5v5)
- 标准篮球规则
- 团队协作重要
- 位置：PG、SG、SF、PF、C

### Pro-Am (5v5)
- 竞技模式
- 固定队伍
- 高水平对战

## 🛠️ 技术栈

### 前端
- 微信小程序原生开发
- JavaScript ES6+
- WXML + WXSS

### 后端
- Node.js + Express
- MongoDB + Redis
- Socket.io (WebSocket)
- JWT 身份认证

### 部署
- Docker + Docker Compose
- Nginx 反向代理
- PM2 进程管理

## 📦 项目结构

```
nba2k-teammates-searcher/
├── api-gateway/          # API网关服务
├── user-service/         # 用户服务
├── matching-service/     # 匹配服务
├── chat-service/         # 聊天服务
├── notification-service/ # 推送服务
├── miniprogram/         # 微信小程序前端
├── scripts/             # 部署脚本
├── docs/               # 文档
├── docker-compose.yml  # Docker编排文件
├── package.json        # 项目配置
└── README.md          # 项目说明
```

## 🚀 快速开始

### 环境要求
- Node.js >= 18.0.0
- MongoDB >= 6.0
- Redis >= 7.0
- Docker & Docker Compose (可选)

### 1. 克隆项目
```bash
git clone https://github.com/your-username/nba2k-teammates-searcher.git
cd nba2k-teammates-searcher
```

### 2. 环境配置
```bash
# 复制环境变量文件
cp .env.example .env

# 编辑环境变量
vim .env
```

### 3. 使用Docker启动（推荐）
```bash
# 启动所有服务
docker-compose up -d

# 查看服务状态
docker-compose ps

# 查看日志
docker-compose logs -f
```

### 4. 本地开发启动
```bash
# 安装依赖
npm run install:all

# 启动MongoDB和Redis
# 请确保本地已安装并启动这些服务

# 启动各个服务
npm run dev:gateway    # API网关 (端口3000)
npm run dev:user       # 用户服务 (端口3001)
npm run dev:matching   # 匹配服务 (端口3002)
npm run dev:chat       # 聊天服务 (端口3003)
npm run dev:notification # 推送服务 (端口3004)
```

### 5. 微信小程序开发
```bash
# 使用微信开发者工具打开 miniprogram 目录
# 配置小程序AppID
# 修改 miniprogram/config/index.js 中的API地址
```

## 🔧 开发指南

### API文档
启动服务后访问：
- API网关: http://localhost:3000/api-docs
- 用户服务: http://localhost:3001/api-docs
- 匹配服务: http://localhost:3002/api-docs
- 聊天服务: http://localhost:3003/api-docs

### 数据库管理
- MongoDB管理: http://localhost:8081
- Redis管理: http://localhost:8082

### 主要API端点

#### 用户认证
```
POST /api/user/login          # 微信登录
POST /api/user/refresh        # 刷新Token
GET  /api/user/profile        # 获取个人信息
PUT  /api/user/profile        # 更新个人信息
```

#### 组队匹配
```
POST /api/match/request       # 发布组队需求
GET  /api/match/requests      # 获取组队列表
POST /api/match/find          # 手动匹配
POST /api/match/confirm       # 确认匹配
```

#### 实时聊天
```
WebSocket: ws://localhost:3003/socket.io
Events: join_room, send_message, typing
```

## 🧪 测试

```bash
# 运行所有测试
npm test

# 运行特定服务测试
cd user-service && npm test
cd matching-service && npm test
```

## 📊 监控

### 应用监控
- 性能指标：响应时间、吞吐量、错误率
- 业务指标：匹配成功率、用户活跃度
- 系统指标：CPU、内存、磁盘使用率

### 日志查看
```bash
# Docker环境
docker-compose logs -f [service-name]

# 本地环境
tail -f logs/app.log
```

## 🔒 安全

- JWT Token认证
- 请求限流 (100次/分钟)
- 输入参数验证
- HTTPS/WSS加密传输
- 敏感数据加密存储

## 📱 小程序功能

### 主要页面
1. **首页** - 快速匹配入口
2. **发布** - 发布组队需求
3. **匹配** - 浏览可用队伍
4. **聊天** - 实时沟通
5. **个人** - 个人资料管理

### 核心功能
- 微信一键登录
- 个人游戏资料设置
- 智能队友推荐
- 实时匹配通知
- 队伍聊天室
- 历史记录查看

## 🚀 部署

### 生产环境部署
```bash
# 构建生产镜像
docker-compose -f docker-compose.prod.yml build

# 启动生产服务
docker-compose -f docker-compose.prod.yml up -d

# 数据库迁移
npm run migrate

# 健康检查
curl http://localhost:3000/health
```

### 小程序发布
1. 使用微信开发者工具打包
2. 提交审核
3. 发布上线

## 🤝 贡献

1. Fork 项目
2. 创建功能分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 打开 Pull Request

## 📄 许可证

本项目采用 MIT 许可证 - 查看 [LICENSE](LICENSE) 文件了解详情

## 📞 联系我们

- 项目主页: https://github.com/your-username/nba2k-teammates-searcher
- 问题反馈: https://github.com/your-username/nba2k-teammates-searcher/issues
- 邮箱: your-email@example.com

## 🙏 致谢

- NBA2K 游戏社区
- 微信小程序开发团队
- 所有贡献者和测试用户

---

**让我们一起在NBA2K的世界里找到最佳队友！🏀**