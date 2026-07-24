// PM2 进程配置。服务器上用 `pm2 start ecosystem.config.cjs` 启动。
// 用 .cjs 后缀：项目是 ESM(package.json "type":"module"),PM2 配置需 CommonJS。
module.exports = {
  apps: [
    {
      name: 'shuxiang',
      script: 'server/index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      // .env 由 server/index.js 自己用 process.loadEnvFile 读取，这里不重复注入。
      env: {
        NODE_ENV: 'production',
      },
      max_memory_restart: '512M', // 超内存自动重启，防泄漏拖垮机器
      autorestart: true,
      // 日志落地到 server/data/（已 gitignore，不会误提交）
      out_file: 'server/data/pm2-out.log',
      error_file: 'server/data/pm2-error.log',
      merge_logs: true,
      time: true, // 日志加时间戳
    },
  ],
}
