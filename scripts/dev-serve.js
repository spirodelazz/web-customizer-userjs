#!/usr/bin/env node
// 本地静态服务：仅服务 dev-loaders/ 目录，用于首次安装开发加载器；安装完成后不需要保持运行。
"use strict";

var http = require("http");
var fs = require("fs");
var path = require("path");

var LOADER_DIR = path.join(path.resolve(__dirname, ".."), "dev-loaders");
var BASE_PATH = "/dev-loaders/";
var HOST = process.env.DEV_SERVE_HOST || "127.0.0.1";
var PORT = Number(process.env.DEV_SERVE_PORT || process.env.PORT || 8799);
var MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".md": "text/plain; charset=utf-8"
};

function send(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text);
}

var server = http.createServer(function (req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    send(res, 405, "Method Not Allowed");
    return;
  }
  var pathname = "/";
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://" + HOST).pathname);
  } catch (e) {
    send(res, 400, "Bad Request");
    return;
  }
  if (pathname === "/" || pathname === "/dev-loaders") {
    res.writeHead(302, { Location: BASE_PATH });
    res.end();
    return;
  }
  if (pathname.indexOf(BASE_PATH) !== 0) {
    send(res, 404, "Not Found");
    return;
  }
  var relative = pathname.slice(BASE_PATH.length);
  var filePath = path.resolve(LOADER_DIR, relative);
  if (filePath !== LOADER_DIR && filePath.indexOf(LOADER_DIR + path.sep) !== 0) {
    send(res, 403, "Forbidden");
    return;
  }
  fs.stat(filePath, function (err, stat) {
    if (err) {
      send(res, 404, "Not Found");
      return;
    }
    if (stat.isDirectory()) {
      if (!pathname.endsWith("/")) {
        res.writeHead(302, { Location: pathname + "/" });
        res.end();
        return;
      }
      filePath = path.join(filePath, "index.html");
      try {
        stat = fs.statSync(filePath);
      } catch (e2) {
        send(res, 404, "Not Found");
        return;
      }
    }
    if (!stat.isFile()) {
      send(res, 404, "Not Found");
      return;
    }
    var ext = path.extname(filePath).toLowerCase();
    var headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": stat.size,
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "Access-Control-Allow-Origin": "*"
    };
    res.writeHead(200, headers);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
});

server.on("error", function (err) {
  if (err && err.code === "EADDRINUSE") {
    console.error("端口 " + PORT + " 已被占用，请设置 DEV_SERVE_PORT 后重试。");
  } else {
    console.error(err && err.message ? err.message : String(err));
  }
  process.exitCode = 1;
});

if (!fs.existsSync(LOADER_DIR)) {
  console.error("找不到开发加载器目录：" + LOADER_DIR + "（请先运行 npm run dev:loaders）");
  process.exit(1);
}

server.listen(PORT, HOST, function () {
  console.log("开发加载器安装页：http://" + HOST + ":" + PORT + "/dev-loaders/");
  console.log("首次安装完成后按 Ctrl+C 停止此服务；日常更新不需要它运行。");
});
