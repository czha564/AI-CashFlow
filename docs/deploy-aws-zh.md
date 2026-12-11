# AWS 部署（EC2 + Docker Compose）

适用于当前仓库（已提供 `docker-compose.yml`、`backend/Dockerfile`、`frontend/Dockerfile`）的最省事上线方式。

## 一、你需要准备什么

- 一台 **EC2（Ubuntu 22.04 LTS 推荐）**
- 安全组入站放行：
  - **80/tcp**（必须）
  - **443/tcp**（可选：HTTPS）
  - **22/tcp**（仅你的公网 IP）
- 一个可用的 Supabase 项目 + Google Gemini API Key（写进 `backend/.env`）

## 二、在 EC2 上执行（复制粘贴即可）

### 1）安装 Docker / Git

```bash
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker
docker compose version
```

### 2）拉取代码

```bash
git clone <你的仓库地址>
cd AICashFlow
```

### 3）配置后端环境变量

```bash
cp backend/env.example backend/.env
nano backend/.env
```

至少填写/确认：

- `NODE_ENV=production`
- `PORT=3001`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`（以及需要的话 `SUPABASE_SERVICE_ROLE_KEY`）
- `GEMINI_API_KEY`

> 如果你们用到 S3 上传：推荐给 EC2 绑定 **IAM Role**（不要在 `.env` 写死 access key），并配置 `AWS_REGION`、`S3_BUCKET_NAME` 等。

### 4）启动（构建并后台运行）

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f --tail=200
```

访问：

- `http://<EC2 公网IP>/`

## 三、部署后还能改代码吗？怎么更新？

可以。常用更新流程（在 EC2 上）：

```bash
cd AICashFlow
git pull
docker compose up -d --build
docker image prune -f
```

## 五、（可选）GitHub 自动部署：merge 到 main 自动发布

本仓库已添加 GitHub Actions：`.github/workflows/deploy-ec2.yml`  
效果：**当你把分支 merge 进 `main`（产生 push）时，会自动 SSH 到 EC2 执行部署命令**。

### 1）EC2 侧准备（只做一次）

在 EC2 上创建一个专门的部署用户（也可以直接用 `ubuntu`，但更推荐独立用户）：

```bash
sudo adduser deploy --disabled-password --gecos ""
sudo usermod -aG docker deploy
sudo mkdir -p /home/deploy/.ssh
sudo chmod 700 /home/deploy/.ssh
sudo touch /home/deploy/.ssh/authorized_keys
sudo chmod 600 /home/deploy/.ssh/authorized_keys
sudo chown -R deploy:deploy /home/deploy/.ssh
```

把 **GitHub Actions 用的 SSH 公钥**追加到：

- `/home/deploy/.ssh/authorized_keys`

并确保你的项目目录（例如 `/home/deploy/AICashFlow`）存在且 `deploy` 用户可读写：

```bash
sudo chown -R deploy:deploy /home/deploy/AICashFlow
```

### 2）GitHub Secrets（仓库 Settings → Secrets and variables → Actions）

新增以下 Secrets：

- `EC2_HOST`：EC2 公网 IP 或域名（例如 `1.2.3.4`）
- `EC2_USER`：SSH 用户名（例如 `deploy` 或 `ubuntu`）
- `EC2_SSH_KEY`：**私钥全文**（OpenSSH 格式，含 `-----BEGIN ...` 到 `-----END ...`）
- `EC2_APP_DIR`：服务器上的项目目录（例如 `/home/deploy/AICashFlow`）
- （可选）`EC2_PORT`：SSH 端口，默认 22

### 3）部署触发方式

- **自动**：merge 到 `main`（push 到 main）自动触发
- **手动**：GitHub → Actions → 选择 “Deploy to EC2 (Docker Compose)” → Run workflow

## 四、排错清单（最常见）

- 页面能开但 API 失败：
  - 确认 `backend/.env` 配好（Supabase/Gemini）
  - 看后端日志：`docker compose logs -f backend --tail=200`
- 容器起不来：
  - `docker compose ps`
  - `docker compose logs -f --tail=200`

