#!/usr/bin/env bash
# Pull ShopAgent infra images via mirrors (for CN network).
set -euo pipefail

HUAWEI=swr.cn-north-4.myhuaweicloud.com/ddn-k8s/docker.io
DAO=docker.m.daocloud.io

pull_tag() {
  local src="$1" dst="$2"
  echo "==> $src -> $dst"
  docker pull "$src"
  docker tag "$src" "$dst"
}

pull_tag "${DAO}/library/mysql:5.7" mysql:5.7
pull_tag "${DAO}/library/redis:7-alpine" redis:7-alpine
pull_tag "${HUAWEI}/bitnami/kafka:3.7.1" bitnami/kafka:3.7.1

echo "Images ready."
