@echo off
chcp 65001 >nul
echo ========================================
echo NBA2K队友搜索器 - 自动化环境配置脚本
echo ========================================
echo.

:: 检查管理员权限
net session >nul 2>&1
if %errorLevel% == 0 (
    echo [✓] 管理员权限检查通过
) else (
    echo [✗] 需要管理员权限运行此脚本
    echo 请右键点击脚本，选择"以管理员身份运行"
    pause
    exit /b 1
)

echo.
echo 正在检查系统环境...
echo.

:: 检查Node.js
node --version >nul 2>&1
if %errorLevel% == 0 (
    echo [✓] Node.js 已安装
    node --version
) else (
    echo [!] Node.js 未安装，正在下载安装...
    echo 请访问 https://nodejs.org/zh-cn/ 下载并安装 Node.js LTS 版本
    echo 安装完成后重新运行此脚本
    pause
    exit /b 1
)

:: 检查npm
npm --version >nul 2>&1
if %errorLevel% == 0 (
    echo [✓] npm 已安装
    npm --version
) else (
    echo [✗] npm 未安装，请重新安装 Node.js
    pause
    exit /b 1
)

:: 检查Docker
docker --version >nul 2>&1
if %errorLevel% == 0 (
    echo [✓] Docker 已安装
    docker --version
) else (
    echo [!] Docker 未安装，正在提供安装指引...
    echo 请访问 https://www.docker.com/products/docker-desktop/ 下载并安装 Docker Desktop
    echo 安装完成后重新运行此脚本
    pause
    exit /b 1
)

:: 检查Docker Compose
docker-compose --version >nul 2>&1
if %errorLevel% == 0 (
    echo [✓] Docker Compose 已安装
    docker-compose --version
) else (
    echo [!] Docker Compose 未安装，请确保 Docker Desktop 正确安装
    pause
    exit /b 1
)

echo.
echo ========================================
echo 开始安装项目依赖...
echo ========================================
echo.

:: 安装根目录依赖
echo [1/4] 安装根目录依赖...
npm install
if %errorLevel% neq 0 (
    echo [✗] 根目录依赖安装失败
    pause
    exit /b 1
)

:: 安装用户服务依赖
echo [2/4] 安装用户服务依赖...
cd user-service
npm install
if %errorLevel% neq 0 (
    echo [✗] 用户服务依赖安装失败
    cd ..
    pause
    exit /b 1
)
cd ..

:: 安装匹配服务依赖
echo [3/4] 安装匹配服务依赖...
cd matching-service
npm install
if %errorLevel% neq 0 (
    echo [✗] 匹配服务依赖安装失败
    cd ..
    pause
    exit /b 1
)
cd ..

:: 安装聊天服务依赖
echo [4/4] 安装聊天服务依赖...
cd chat-service
npm install
if %errorLevel% neq 0 (
    echo [✗] 聊天服务依赖安装失败
    cd ..
    pause
    exit /b 1
)
cd ..

echo.
echo ========================================
echo 创建环境配置文件...
echo ========================================
echo.

:: 创建根目录.env文件
if not exist .env (
    echo 创建根目录 .env 文件...
    copy .env.example .env >nul
    echo [✓] 根目录 .env 文件已创建
) else (
    echo [✓] 根目录 .env 文件已存在
)

:: 创建各服务的.env文件
for %%d in (user-service matching-service chat-service) do (
    if not exist %%d\.env (
        echo 创建 %%d .env 文件...
        copy %%d\.env.example %%d\.env >nul
        echo [✓] %%d .env 文件已创建
    ) else (
        echo [✓] %%d .env 文件已存在
    )
)

echo.
echo ========================================
echo 启动数据库服务...
echo ========================================
echo.

:: 启动MongoDB和Redis
echo 启动 MongoDB 和 Redis 服务...
docker-compose up -d mongo redis
if %errorLevel% neq 0 (
    echo [✗] 数据库服务启动失败
    pause
    exit /b 1
)

:: 等待数据库启动
echo 等待数据库服务启动完成...
timeout /t 10 /nobreak >nul

echo [✓] 数据库服务启动成功

echo.
echo ========================================
echo 环境配置完成！
echo ========================================
echo.
echo 接下来您需要：
echo.
echo 1. 配置环境变量：
echo    - 编辑 .env 文件，填入实际的配置值
echo    - 配置微信小程序 AppID 和 AppSecret
echo    - 配置 JWT 密钥和数据库连接信息
echo.
echo 2. 启动开发服务：
echo    npm run dev:user      # 用户服务 (端口3001)
echo    npm run dev:matching  # 匹配服务 (端口3002)
echo    npm run dev:chat      # 聊天服务 (端口3003)
echo.
echo 3. 或使用 Docker 启动所有服务：
echo    docker-compose up -d
echo.
echo 4. 微信小程序开发：
echo    - 使用微信开发者工具打开 miniprogram 目录
echo    - 配置 AppID 和服务器域名
echo.
echo 详细配置说明请查看：docs/TODO_LIST.md
echo.
pause