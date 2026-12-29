#!/bin/bash
set -euo pipefail

bsw_path=""
kms="${1:?Cần tham số KmsOn hoặc KmsOff}"

mkdir -p dist
echo "OTA giả lập, kms=${kms}, bsw=${bsw_path}" > dist/ota_package.txt
