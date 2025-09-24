# NBA2K队友搜索器 - 聊天服务API文档

## 概述

本文档描述了NBA2K队友搜索器聊天服务的所有API接口，包括RESTful API和WebSocket事件。

**基础URL**: `https://api.nba2k-teammates.com`  
**WebSocket URL**: `wss://api.nba2k-teammates.com/socket.io`

## 认证

所有需要认证的API都使用JWT Bearer Token认证：

```
Authorization: Bearer <your_jwt_token>
```

## 错误响应格式

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "错误描述",
    "details": "详细错误信息（可选）"
  },
  "timestamp": "2024-01-01T00:00:00.000Z",
  "requestId": "req_123456789"
}
```

## RESTful API

### 1. 用户管理

#### 1.1 获取当前用户信息

```http
GET /api/users/me
```

**Headers:**
- `Authorization: Bearer <token>`

**响应:**
```json
{
  "success": true,
  "data": {
    "id": "user_123",
    "username": "player123",
    "email": "player@example.com",
    "profile": {
      "nickname": "篮球高手",
      "avatar": "https://example.com/avatar.jpg",
      "level": 85,
      "position": "PG",
      "playStyle": "全能型"
    },
    "stats": {
      "gamesPlayed": 150,
      "winRate": 0.68,
      "averageScore": 18.5
    },
    "preferences": {
      "gameMode": ["MyCareer", "Park"],
      "skillLevel": "高级",
      "region": "华北"
    },
    "createdAt": "2024-01-01T00:00:00.000Z",
    "lastActive": "2024-01-01T12:00:00.000Z"
  }
}
```

#### 1.2 更新用户资料

```http
PUT /api/users/me
```

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: application/json`

**请求体:**
```json
{
  "profile": {
    "nickname": "新昵称",
    "avatar": "https://example.com/new-avatar.jpg",
    "level": 86,
    "position": "SG"
  },
  "preferences": {
    "gameMode": ["Park", "Rec"],
    "skillLevel": "专家",
    "region": "华南"
  }
}
```

**响应:**
```json
{
  "success": true,
  "data": {
    "id": "user_123",
    "username": "player123",
    // ... 更新后的用户信息
  }
}
```

#### 1.3 获取用户统计信息

```http
GET /api/users/me/stats
```

**Headers:**
- `Authorization: Bearer <token>`

**查询参数:**
- `period` (可选): `day|week|month|year|all` (默认: `all`)
- `gameMode` (可选): 游戏模式筛选

**响应:**
```json
{
  "success": true,
  "data": {
    "period": "month",
    "stats": {
      "gamesPlayed": 45,
      "wins": 32,
      "losses": 13,
      "winRate": 0.71,
      "averageScore": 19.2,
      "totalPlayTime": 3600,
      "matchesFound": 78,
      "matchSuccessRate": 0.85
    },
    "trends": {
      "winRateChange": 0.05,
      "scoreChange": 1.3,
      "activityChange": 0.12
    }
  }
}
```

### 2. 房间管理

#### 2.1 创建房间

```http
POST /api/rooms
```

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: application/json`

**请求体:**
```json
{
  "name": "寻找PG队友",
  "description": "需要一个控卫，一起打Park",
  "gameMode": "Park",
  "maxMembers": 5,
  "requirements": {
    "minLevel": 80,
    "positions": ["PG"],
    "skillLevel": "中级",
    "region": "华北"
  },
  "settings": {
    "isPrivate": false,
    "password": "",
    "autoMatch": true,
    "language": "zh-CN"
  }
}
```

**响应:**
```json
{
  "success": true,
  "data": {
    "id": "room_123",
    "name": "寻找PG队友",
    "description": "需要一个控卫，一起打Park",
    "gameMode": "Park",
    "maxMembers": 5,
    "currentMembers": 1,
    "owner": {
      "id": "user_123",
      "username": "player123",
      "profile": {
        "nickname": "篮球高手",
        "avatar": "https://example.com/avatar.jpg"
      }
    },
    "members": [
      {
        "id": "user_123",
        "username": "player123",
        "profile": {
          "nickname": "篮球高手",
          "avatar": "https://example.com/avatar.jpg",
          "level": 85,
          "position": "SF"
        },
        "joinedAt": "2024-01-01T12:00:00.000Z",
        "role": "owner"
      }
    ],
    "requirements": {
      "minLevel": 80,
      "positions": ["PG"],
      "skillLevel": "中级",
      "region": "华北"
    },
    "settings": {
      "isPrivate": false,
      "autoMatch": true,
      "language": "zh-CN"
    },
    "status": "waiting",
    "createdAt": "2024-01-01T12:00:00.000Z",
    "updatedAt": "2024-01-01T12:00:00.000Z"
  }
}
```

#### 2.2 获取房间列表

```http
GET /api/rooms
```

**查询参数:**
- `page` (可选): 页码 (默认: 1)
- `limit` (可选): 每页数量 (默认: 20, 最大: 100)
- `gameMode` (可选): 游戏模式筛选
- `region` (可选): 地区筛选
- `skillLevel` (可选): 技能等级筛选
- `hasSlots` (可选): 是否有空位 (true/false)
- `sort` (可选): 排序方式 (`created|updated|members`) (默认: `updated`)
- `order` (可选): 排序顺序 (`asc|desc`) (默认: `desc`)

**响应:**
```json
{
  "success": true,
  "data": {
    "rooms": [
      {
        "id": "room_123",
        "name": "寻找PG队友",
        "gameMode": "Park",
        "currentMembers": 3,
        "maxMembers": 5,
        "owner": {
          "id": "user_123",
          "profile": {
            "nickname": "篮球高手",
            "avatar": "https://example.com/avatar.jpg"
          }
        },
        "requirements": {
          "minLevel": 80,
          "positions": ["PG"],
          "skillLevel": "中级"
        },
        "status": "waiting",
        "createdAt": "2024-01-01T12:00:00.000Z",
        "updatedAt": "2024-01-01T12:30:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 45,
      "pages": 3,
      "hasNext": true,
      "hasPrev": false
    },
    "filters": {
      "gameMode": "Park",
      "region": "华北",
      "skillLevel": "中级"
    }
  }
}
```

#### 2.3 获取房间详情

```http
GET /api/rooms/:roomId
```

**Headers:**
- `Authorization: Bearer <token>` (可选，但推荐)

**响应:**
```json
{
  "success": true,
  "data": {
    "id": "room_123",
    "name": "寻找PG队友",
    "description": "需要一个控卫，一起打Park",
    "gameMode": "Park",
    "maxMembers": 5,
    "currentMembers": 3,
    "owner": {
      "id": "user_123",
      "username": "player123",
      "profile": {
        "nickname": "篮球高手",
        "avatar": "https://example.com/avatar.jpg",
        "level": 85,
        "position": "SF"
      }
    },
    "members": [
      {
        "id": "user_123",
        "username": "player123",
        "profile": {
          "nickname": "篮球高手",
          "avatar": "https://example.com/avatar.jpg",
          "level": 85,
          "position": "SF"
        },
        "joinedAt": "2024-01-01T12:00:00.000Z",
        "role": "owner"
      },
      {
        "id": "user_456",
        "username": "player456",
        "profile": {
          "nickname": "投篮机器",
          "avatar": "https://example.com/avatar2.jpg",
          "level": 82,
          "position": "SG"
        },
        "joinedAt": "2024-01-01T12:15:00.000Z",
        "role": "member"
      }
    ],
    "requirements": {
      "minLevel": 80,
      "positions": ["PG"],
      "skillLevel": "中级",
      "region": "华北"
    },
    "settings": {
      "isPrivate": false,
      "autoMatch": true,
      "language": "zh-CN"
    },
    "status": "waiting",
    "createdAt": "2024-01-01T12:00:00.000Z",
    "updatedAt": "2024-01-01T12:15:00.000Z"
  }
}
```

#### 2.4 加入房间

```http
POST /api/rooms/:roomId/join
```

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: application/json`

**请求体:**
```json
{
  "password": "房间密码（如果是私有房间）"
}
```

**响应:**
```json
{
  "success": true,
  "data": {
    "message": "成功加入房间",
    "room": {
      "id": "room_123",
      "name": "寻找PG队友",
      "currentMembers": 4,
      "maxMembers": 5
    },
    "member": {
      "id": "user_789",
      "username": "player789",
      "profile": {
        "nickname": "控卫大师",
        "avatar": "https://example.com/avatar3.jpg",
        "level": 83,
        "position": "PG"
      },
      "joinedAt": "2024-01-01T12:30:00.000Z",
      "role": "member"
    }
  }
}
```

#### 2.5 离开房间

```http
POST /api/rooms/:roomId/leave
```

**Headers:**
- `Authorization: Bearer <token>`

**响应:**
```json
{
  "success": true,
  "data": {
    "message": "成功离开房间",
    "roomId": "room_123"
  }
}
```

#### 2.6 更新房间设置

```http
PUT /api/rooms/:roomId
```

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: application/json`

**请求体:**
```json
{
  "name": "新房间名称",
  "description": "新描述",
  "requirements": {
    "minLevel": 85,
    "positions": ["PG", "SG"],
    "skillLevel": "高级"
  },
  "settings": {
    "isPrivate": true,
    "password": "newpassword",
    "autoMatch": false
  }
}
```

**响应:**
```json
{
  "success": true,
  "data": {
    "id": "room_123",
    "name": "新房间名称",
    // ... 更新后的房间信息
  }
}
```

#### 2.7 删除房间

```http
DELETE /api/rooms/:roomId
```

**Headers:**
- `Authorization: Bearer <token>`

**响应:**
```json
{
  "success": true,
  "data": {
    "message": "房间已删除",
    "roomId": "room_123"
  }
}
```

### 3. 消息管理

#### 3.1 获取房间消息历史

```http
GET /api/rooms/:roomId/messages
```

**Headers:**
- `Authorization: Bearer <token>`

**查询参数:**
- `page` (可选): 页码 (默认: 1)
- `limit` (可选): 每页数量 (默认: 50, 最大: 100)
- `before` (可选): 获取指定时间之前的消息 (ISO 8601格式)
- `after` (可选): 获取指定时间之后的消息 (ISO 8601格式)
- `type` (可选): 消息类型筛选 (`text|image|file|system`)

**响应:**
```json
{
  "success": true,
  "data": {
    "messages": [
      {
        "id": "msg_123",
        "type": "text",
        "content": "大家好，我是新来的PG",
        "sender": {
          "id": "user_789",
          "username": "player789",
          "profile": {
            "nickname": "控卫大师",
            "avatar": "https://example.com/avatar3.jpg"
          }
        },
        "roomId": "room_123",
        "timestamp": "2024-01-01T12:35:00.000Z",
        "edited": false,
        "reactions": [
          {
            "emoji": "👍",
            "count": 2,
            "users": ["user_123", "user_456"]
          }
        ]
      },
      {
        "id": "msg_124",
        "type": "system",
        "content": "user_789 加入了房间",
        "roomId": "room_123",
        "timestamp": "2024-01-01T12:30:00.000Z",
        "metadata": {
          "action": "user_joined",
          "userId": "user_789"
        }
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 50,
      "total": 125,
      "pages": 3,
      "hasNext": true,
      "hasPrev": false
    }
  }
}
```

#### 3.2 发送消息

```http
POST /api/rooms/:roomId/messages
```

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: application/json`

**请求体:**
```json
{
  "type": "text",
  "content": "大家准备好了吗？",
  "replyTo": "msg_123"
}
```

**响应:**
```json
{
  "success": true,
  "data": {
    "id": "msg_125",
    "type": "text",
    "content": "大家准备好了吗？",
    "sender": {
      "id": "user_123",
      "username": "player123",
      "profile": {
        "nickname": "篮球高手",
        "avatar": "https://example.com/avatar.jpg"
      }
    },
    "roomId": "room_123",
    "timestamp": "2024-01-01T12:40:00.000Z",
    "replyTo": {
      "id": "msg_123",
      "content": "大家好，我是新来的PG",
      "sender": {
        "nickname": "控卫大师"
      }
    },
    "edited": false,
    "reactions": []
  }
}
```

#### 3.3 编辑消息

```http
PUT /api/messages/:messageId
```

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: application/json`

**请求体:**
```json
{
  "content": "修改后的消息内容"
}
```

**响应:**
```json
{
  "success": true,
  "data": {
    "id": "msg_125",
    "type": "text",
    "content": "修改后的消息内容",
    "sender": {
      "id": "user_123",
      "username": "player123",
      "profile": {
        "nickname": "篮球高手",
        "avatar": "https://example.com/avatar.jpg"
      }
    },
    "roomId": "room_123",
    "timestamp": "2024-01-01T12:40:00.000Z",
    "editedAt": "2024-01-01T12:45:00.000Z",
    "edited": true
  }
}
```

#### 3.4 删除消息

```http
DELETE /api/messages/:messageId
```

**Headers:**
- `Authorization: Bearer <token>`

**响应:**
```json
{
  "success": true,
  "data": {
    "message": "消息已删除",
    "messageId": "msg_125"
  }
}
```

#### 3.5 添加消息反应

```http
POST /api/messages/:messageId/reactions
```

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: application/json`

**请求体:**
```json
{
  "emoji": "👍"
}
```

**响应:**
```json
{
  "success": true,
  "data": {
    "messageId": "msg_123",
    "reaction": {
      "emoji": "👍",
      "count": 3,
      "users": ["user_123", "user_456", "user_789"]
    }
  }
}
```

### 4. 文件上传

#### 4.1 上传文件

```http
POST /api/upload
```

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: multipart/form-data`

**请求体:**
- `file`: 文件数据
- `type`: 文件类型 (`avatar|image|document`)
- `roomId`: 房间ID（如果是房间内的文件）

**响应:**
```json
{
  "success": true,
  "data": {
    "id": "file_123",
    "filename": "screenshot.jpg",
    "originalName": "我的游戏截图.jpg",
    "mimeType": "image/jpeg",
    "size": 1024000,
    "url": "https://cdn.nba2k-teammates.com/uploads/file_123.jpg",
    "thumbnailUrl": "https://cdn.nba2k-teammates.com/uploads/thumbs/file_123.jpg",
    "uploadedBy": "user_123",
    "uploadedAt": "2024-01-01T12:50:00.000Z"
  }
}
```

### 5. 系统信息

#### 5.1 获取服务状态

```http
GET /api/health
```

**响应:**
```json
{
  "success": true,
  "data": {
    "status": "healthy",
    "timestamp": "2024-01-01T12:00:00.000Z",
    "version": "1.0.0",
    "uptime": 3600,
    "services": {
      "database": "connected",
      "redis": "connected",
      "storage": "available"
    },
    "stats": {
      "activeUsers": 1250,
      "activeRooms": 85,
      "totalMessages": 15420
    }
  }
}
```

## WebSocket 事件

### 连接

```javascript
const socket = io('wss://api.nba2k-teammates.com', {
  auth: {
    token: 'your_jwt_token'
  }
});
```

### 客户端发送事件

#### 1. 加入房间

```javascript
socket.emit('join_room', {
  roomId: 'room_123'
});
```

#### 2. 离开房间

```javascript
socket.emit('leave_room', {
  roomId: 'room_123'
});
```

#### 3. 发送消息

```javascript
socket.emit('send_message', {
  roomId: 'room_123',
  type: 'text',
  content: '大家好！',
  replyTo: 'msg_123' // 可选
});
```

#### 4. 开始输入

```javascript
socket.emit('typing_start', {
  roomId: 'room_123'
});
```

#### 5. 停止输入

```javascript
socket.emit('typing_stop', {
  roomId: 'room_123'
});
```

#### 6. 更新用户状态

```javascript
socket.emit('update_status', {
  status: 'online', // online, away, busy, offline
  gameStatus: 'in_game' // in_game, in_menu, idle
});
```

### 服务端发送事件

#### 1. 连接成功

```javascript
socket.on('connected', (data) => {
  console.log('连接成功:', data);
  // data: { userId: 'user_123', sessionId: 'session_456' }
});
```

#### 2. 新消息

```javascript
socket.on('new_message', (message) => {
  console.log('收到新消息:', message);
  // message: { id, type, content, sender, roomId, timestamp, ... }
});
```

#### 3. 消息更新

```javascript
socket.on('message_updated', (message) => {
  console.log('消息已更新:', message);
});
```

#### 4. 消息删除

```javascript
socket.on('message_deleted', (data) => {
  console.log('消息已删除:', data);
  // data: { messageId: 'msg_123', roomId: 'room_123' }
});
```

#### 5. 用户加入房间

```javascript
socket.on('user_joined', (data) => {
  console.log('用户加入房间:', data);
  // data: { user: {...}, roomId: 'room_123' }
});
```

#### 6. 用户离开房间

```javascript
socket.on('user_left', (data) => {
  console.log('用户离开房间:', data);
  // data: { userId: 'user_456', roomId: 'room_123' }
});
```

#### 7. 房间更新

```javascript
socket.on('room_updated', (room) => {
  console.log('房间信息更新:', room);
});
```

#### 8. 用户正在输入

```javascript
socket.on('user_typing', (data) => {
  console.log('用户正在输入:', data);
  // data: { userId: 'user_456', roomId: 'room_123', username: 'player456' }
});
```

#### 9. 用户停止输入

```javascript
socket.on('user_stopped_typing', (data) => {
  console.log('用户停止输入:', data);
  // data: { userId: 'user_456', roomId: 'room_123' }
});
```

#### 10. 用户状态更新

```javascript
socket.on('user_status_updated', (data) => {
  console.log('用户状态更新:', data);
  // data: { userId: 'user_456', status: 'online', gameStatus: 'in_game' }
});
```

#### 11. 错误事件

```javascript
socket.on('error', (error) => {
  console.error('WebSocket错误:', error);
  // error: { code: 'ERROR_CODE', message: '错误描述' }
});
```

#### 12. 系统通知

```javascript
socket.on('system_notification', (notification) => {
  console.log('系统通知:', notification);
  // notification: { type: 'info|warning|error', message: '通知内容' }
});
```

## 错误代码

### 通用错误

- `INVALID_REQUEST`: 请求格式错误
- `UNAUTHORIZED`: 未授权访问
- `FORBIDDEN`: 权限不足
- `NOT_FOUND`: 资源不存在
- `RATE_LIMITED`: 请求频率超限
- `INTERNAL_ERROR`: 服务器内部错误

### 用户相关错误

- `USER_NOT_FOUND`: 用户不存在
- `USER_ALREADY_EXISTS`: 用户已存在
- `INVALID_CREDENTIALS`: 凭据无效
- `PROFILE_UPDATE_FAILED`: 资料更新失败

### 房间相关错误

- `ROOM_NOT_FOUND`: 房间不存在
- `ROOM_FULL`: 房间已满
- `ROOM_PRIVATE`: 私有房间需要密码
- `INVALID_PASSWORD`: 房间密码错误
- `NOT_ROOM_MEMBER`: 不是房间成员
- `NOT_ROOM_OWNER`: 不是房间所有者
- `REQUIREMENTS_NOT_MET`: 不满足房间要求

### 消息相关错误

- `MESSAGE_NOT_FOUND`: 消息不存在
- `MESSAGE_TOO_LONG`: 消息过长
- `INVALID_MESSAGE_TYPE`: 无效的消息类型
- `EDIT_TIME_EXPIRED`: 编辑时间已过期
- `DELETE_PERMISSION_DENIED`: 无删除权限

### 文件相关错误

- `FILE_TOO_LARGE`: 文件过大
- `INVALID_FILE_TYPE`: 无效的文件类型
- `UPLOAD_FAILED`: 上传失败
- `FILE_NOT_FOUND`: 文件不存在

## 速率限制

| 端点类型 | 限制 | 时间窗口 |
|---------|------|----------|
| 认证相关 | 5次 | 1分钟 |
| 消息发送 | 30次 | 1分钟 |
| 房间操作 | 10次 | 1分钟 |
| 文件上传 | 5次 | 1分钟 |
| 其他API | 100次 | 1分钟 |

## SDK示例

### JavaScript/Node.js

```javascript
const NBA2KTeammatesAPI = require('@nba2k-teammates/api-client');

const client = new NBA2KTeammatesAPI({
  baseURL: 'https://api.nba2k-teammates.com',
  token: 'your_jwt_token'
});

// 获取房间列表
const rooms = await client.rooms.list({
  gameMode: 'Park',
  hasSlots: true
});

// 创建房间
const room = await client.rooms.create({
  name: '寻找队友',
  gameMode: 'Park',
  maxMembers: 5
});

// 连接WebSocket
const socket = client.connect();
socket.on('new_message', (message) => {
  console.log('新消息:', message);
});
```

### Python

```python
from nba2k_teammates import NBA2KTeammatesAPI

client = NBA2KTeammatesAPI(
    base_url='https://api.nba2k-teammates.com',
    token='your_jwt_token'
)

# 获取房间列表
rooms = client.rooms.list(game_mode='Park', has_slots=True)

# 创建房间
room = client.rooms.create({
    'name': '寻找队友',
    'gameMode': 'Park',
    'maxMembers': 5
})
```

## 更新日志

### v1.0.0 (2024-01-01)
- 初始版本发布
- 支持用户管理、房间管理、消息系统
- WebSocket实时通信
- 文件上传功能

---

如有疑问或需要技术支持，请联系：
- 邮箱: api-support@nba2k-teammates.com
- 文档: https://docs.nba2k-teammates.com
- GitHub: https://github.com/nba2k-teammates/chat-service